#!/usr/bin/env python
"""Performance measurement with GPU timestamp queries, on the real GPU (Windows and Linux; it refuses to measure SwiftShader).

  python tools/bench.py build/x.html                    quick: GPU ms at the 6 review poses + 3 flight points (about 20 s)
  python tools/bench.py meadow.html --passes            the same views: GPU ms of every pass of the frame
  python tools/bench.py --modules                       what each module costs: alone on the foundation, and what the whole
                                                        scene saves without it (a few minutes); writes modules.json and modules.md
  python tools/bench.py meadow.html --flight            the full scripted 60 s fly-through in real time (headed window; headless
                                                        where there is no display), writes frame log CSV + JSON summary
All reports go to --out (default build/bench).

All numbers are for 2560x1440 unless --size is given. Uses the lock of this checkout (build/.gpu.lock) so results are not
disturbed by its other capture/bench jobs. Other programs on the GPU still disturb them: compare numbers of one run, not of two days.
"""
import argparse, json, os, pathlib, statistics, subprocess, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import Error as PlaywrightError, sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
MODULES = ["tree", "grass", "flowers", "ground", "rocks", "backdrop", "clouds", "volumetric", "particles", "fauna"]

# steady-state GPU time at fixed views: `rounds` times `frames` frames per view through the normal frame loop
QUICK_JS = """async ([frames, rounds]) => {
  const res = [];
  const views = [...Array(6).keys()].map(i => ({pose: i})).concat([{flight: 14}, {flight: 27}, {flight: 47}]);
  // once the GPU is lost its timestamps never come: stop then, instead of waiting for them for ever
  let n = -1, since = 0;
  const lost = new Promise((_, no) => setInterval(() => {
    if (BG.frameCount() !== n) { n = BG.frameCount(); since = performance.now(); }
    if (BG.error) no(new Error(BG.error)); else if (performance.now() - since > 60000) no(new Error('no new frame for 60 s'));
  }, 500));
  const go = p => Promise.race([p, lost]);
  for (const v of views) {
    await go(BG.shot({...v, warm: 30, type: 'image/jpeg', quality: 0.1}));
    const r = [];
    for (let i = 0; i < rounds; i++) r.push(await go(BG.gpuTime(frames)));
    const o = {view: v.pose != null ? 'pose' + v.pose : 'flight@' + v.flight, rounds: r};
    // the passes afterwards: their timestamps take the place of the page's own, and cost a little themselves
    if (window.PASSES) { PASSES.on = 1; await go(BG.gpuTime(frames)); PASSES.on = 0; o.passes = await go(PASSES.read(frames)); }
    res.push(o);
  }
  return res;
}"""

# The last pass draws to a texture of our own instead of the canvas. The work is the same, no compositor takes part, and
# it runs where Chrome cannot hand a canvas over: with NVIDIA on Linux the device is lost at the first one (Dawn's
# ImportMemory: "Requested allocation size is smaller than the image requires"). A screen also holds the page back when the
# GPU cannot keep up; without one the queue would grow without end, so a new frame waits until at most two are under way.
OFFSCREEN_JS = """(() => {
  const C = GPUCanvasContext.prototype, conf = C.configure;
  let cfg = null, tex = null, busy = 0;
  const raf = window.requestAnimationFrame.bind(window), next = cb => raf(t => busy > 1 ? next(cb) : cb(t));
  window.requestAnimationFrame = next;
  C.configure = function (c) { cfg = c; return conf.call(this, c); };
  C.getCurrentTexture = function () {
    const { width: w, height: h } = this.canvas;
    if (!tex || tex.width !== w || tex.height !== h) tex = cfg.device.createTexture({ size: [w, h], format: cfg.format, usage: GPUTextureUsage.RENDER_ATTACHMENT });
    busy++; queueMicrotask(() => cfg.device.queue.onSubmittedWorkDone().then(() => busy--));     // (after this frame's submit)
    return tex;
  };
  HTMLCanvasElement.prototype.toDataURL = () => '';
})()"""

# --passes: a pair of timestamps around every pass of the frame, put there from outside, so the page itself needs no code
# for it. A pass is named after the entry point of its first pipeline (the main pass: "main").
PASSES_JS = """(() => {
  const entry = new WeakMap(), D = GPUDevice.prototype, E = GPUCommandEncoder.prototype, MAX = 32;
  const P = window.PASSES = { on: 0, frames: [], dev: null, qs: null, buf: null };
  for (const k of ['createRenderPipeline', 'createComputePipeline']) for (const s of ['', 'Async']) {
    const f = D[k + s];
    D[k + s] = function (d) {
      const name = (d.fragment || d.compute || d.vertex).entryPoint, r = f.call(this, d);
      P.dev = this;
      if (s) return r.then(p => (entry.set(p, name), p));
      entry.set(r, name);
      return r;
    };
  }
  const now = new WeakMap(), of = new WeakMap();        // encoder -> names of its passes; pass -> [names, index]
  for (const [k, C] of [['beginRenderPass', GPURenderPassEncoder], ['beginComputePass', GPUComputePassEncoder]]) {
    const f = E[k], g = C.prototype.setPipeline;
    E[k] = function (d) {
      const names = now.get(this) || [], i = names.length;
      if (!P.on || (d && d.timestampWrites && k === 'beginComputePass') || i >= MAX) return f.call(this, d);
      P.qs ||= P.dev.createQuerySet({ type: 'timestamp', count: MAX * 2 });
      P.buf ||= P.dev.createBuffer({ size: MAX * 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC });
      const p = f.call(this, { ...d, timestampWrites: { querySet: P.qs, beginningOfPassWriteIndex: i * 2, endOfPassWriteIndex: i * 2 + 1 } });
      names.push(d && d.depthStencilAttachment ? 'main' : null);
      now.set(this, names); of.set(p, [names, i]);
      return p;
    };
    C.prototype.setPipeline = function (p) {
      const o = of.get(this);
      if (o) o[0][o[1]] ??= entry.get(p) || '?';
      return g.call(this, p);
    };
  }
  const fin = E.finish;
  E.finish = function (d) {
    const names = now.get(this);
    if (names) {
      const n = names.length * 16, b = P.dev.createBuffer({ size: n, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
      this.resolveQuerySet(P.qs, 0, names.length * 2, P.buf, 0);
      this.copyBufferToBuffer(P.buf, 0, b, 0, n);
      P.frames.push([names, b]);
    }
    return fin.call(this, d);
  };
  P.read = async n => {                                 // the last n frames (gpuTime plays some before them to warm up)
    const ms = {};
    for (const [i, [names, b]] of P.frames.splice(0).reverse().entries()) {
      if (i >= n) { b.destroy(); continue; }
      await b.mapAsync(GPUMapMode.READ);
      const t = new BigUint64Array(b.getMappedRange());
      names.forEach((s, i) => (ms[s || 'clear'] ||= []).push(Number(t[i * 2 + 1] - t[i * 2]) * 1e-6));
      b.destroy();
    }
    for (const k in ms) { const a = ms[k].sort((x, y) => x - y); ms[k] = (a[a.length >> 1] + a[a.length - 1 >> 1]) / 2; }     // the median
    return ms;
  };
})()"""


def gpu_name(b):
    """-> 'amd rdna-3'. Asked before the scene is loaded: on SwiftShader (the processor) that alone takes minutes."""
    page = b.new_page()
    page.goto((ROOT / "LICENSE").as_uri())       # (navigator.gpu needs a page of its own, about:blank has none)
    ad = page.evaluate("""navigator.gpu ? navigator.gpu.requestAdapter({powerPreference: 'high-performance'}).then(a => a &&
      ({vendor: a.info.vendor, arch: a.info.architecture, what: a.info.description, ts: a.features.has('timestamp-query')})) : null""")
    page.close()
    if not ad:
        sys.exit("[bench] no WebGPU adapter in this Chrome")
    if "swiftshader" in json.dumps(ad).lower():
        sys.exit("[bench] WebGPU runs on SwiftShader (the processor), not on the GPU: nothing to measure")
    name = " ".join(x for x in (ad["vendor"], ad["arch"], ad["what"]) if x) or "unknown GPU"
    if not ad["ts"]:
        sys.exit(f"[bench] no timestamp queries on {name}")
    return name


def ready(page, errors):
    """Wait until the scene runs; stop at the first error (a GPU lost while the scene is built leaves the page waiting)."""
    t0 = time.time()
    while not page.evaluate("!!(window.BG && (BG.ready || BG.error))"):
        if errors or time.time() - t0 > 120:
            sys.exit(f"[bench] the page does not start: {errors[0] if errors else 'not ready after 120 s'}")
        page.wait_for_timeout(100)
    if page.evaluate("BG.error"):
        sys.exit(f"[bench] the page does not start: {page.evaluate('BG.error')}")


def finish(page, errors):
    """The frame loop goes on after the GPU is lost, over a black canvas: look at the end, not only at the start."""
    err = page.evaluate("window.BG && BG.error")
    if err or errors:
        sys.exit(f"[bench] the measurement failed: {err or errors[0]}")


def quick(b, html, w, h, frames, rounds=1, passes=False):
    """-> [{view, avg, max[, passes]}]. With several rounds avg is the median of theirs, so that a burst
    of work from another program does not count."""
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    try:
        block_analytics(ctx)
        page = ctx.new_page()
        errors = collect_errors(page)
        page.add_init_script(OFFSCREEN_JS)
        if passes:
            page.add_init_script(PASSES_JS)
        page.goto(html.as_uri() + f"?capture=1&w={w}&h={h}")
        ready(page, errors)
        try:
            res = page.evaluate(QUICK_JS, [frames, rounds])
        except PlaywrightError as e:
            sys.exit(f"[bench] the measurement failed: {errors[0] if errors else e.message}")
        finish(page, errors)
    finally:
        ctx.close()
    for r in res:
        rs = r.pop("rounds")
        r["avg"], r["max"] = round(statistics.median(x["avg"] for x in rs), 3), max(x["max"] for x in rs)
    return res


def mean(res, key="avg"):
    return sum(r[key] for r in res) / len(res)


def show_quick(gpu, res, w, h, frames):
    print(f"GPU frame time (ms) at {w}x{h}, {frames} frames per view  [timestamp queries, {gpu}]")
    for r in res:
        print(f"  {r['view']:<12} avg {r['avg']:7.2f}   max {r['max']:7.2f}")
    print(f"  {'mean':<12} avg {mean(res):7.2f}")


def show_passes(res):
    names = sorted({k for r in res for k in r["passes"]}, key=lambda k: -sum(r["passes"].get(k, 0) for r in res))
    print(f"\n{'pass (ms)':<14}" + "".join(f"{r['view']:>10}" for r in res) + f"{'mean':>10}")
    for k in names:
        v = [r["passes"].get(k, 0) for r in res]
        print(f"{k:<14}" + "".join(f"{x:10.2f}" for x in v) + f"{sum(v) / len(v):10.2f}")


def module_pages(folder, only):
    """Build the pages of --modules -> {name: path}: base, the whole scene (all), and per module +m (base and m) and -m (all but m).
    ground takes the place of the foundation's plain terrain, so +ground has no terrain and -ground gets it back."""
    folder.mkdir(parents=True, exist_ok=True)
    fn = lambda m: "create" + m.capitalize()  # noqa: E731
    src = os.path.relpath(ROOT / "src", folder).replace(os.sep, "/")

    def entry(mods):
        mods = (["terrain"] if "ground" not in mods else []) + mods
        return "\n".join([f"import {{ start }} from '{src}/core/engine.js';"]
                         + [f"import {{ {fn(m)} }} from '{src}/{'core/' if m == 'terrain' else ''}{m}.js';" for m in mods]
                         + [f"start([{', '.join(fn(m) for m in mods)}]);", ""])
    # the order in which the scene itself draws them
    scene = sorted(MODULES, key=(ROOT / "src/entry.js").read_text(encoding="utf-8").index)
    sets = {"base": [], "all": scene}
    for m in only:
        sets["+" + m] = [m]
        sets["-" + m] = [x for x in scene if x != m]
    pages = {}
    for name, mods in sets.items():
        stem = name.replace("+", "with_").replace("-", "without_")
        js, pages[name] = folder / f"{stem}.js", folder / f"{stem}.html"
        js.write_text(entry(mods), encoding="utf-8")
        r = subprocess.run([sys.executable, str(ROOT / "tools/build.py"), "--entry", str(js), "--out", str(pages[name])], capture_output=True, text=True)
        if r.returncode:
            sys.exit(f"[bench] {name} does not build:\n{r.stdout}{r.stderr}")
    return pages


def modules(b, gpu, out, only, w, h, frames, rounds):
    pages = module_pages(ROOT / "build/bench/modules", only)       # (build.py wants its pages inside the repository)
    # the whole scene is measured first, in the middle and last: how far the three lie apart is the noise of the rest
    order = [n for n in pages if n != "all"]
    order = ["all"] + order[:len(order) // 2] + ["all"] + order[len(order) // 2:] + ["all"]
    got = {}
    for i, n in enumerate(order):
        t0 = time.time()
        res = quick(b, pages[n], w, h, frames, rounds)
        got.setdefault(n, []).append(res)
        print(f"[{i + 1}/{len(order)}] {n:<12} {mean(res):6.2f} ms   ({time.time() - t0:.0f} s)", file=sys.stderr, flush=True)
    # per view the median of the runs of a page, and the mean of the views: one and the same baseline for all columns
    view = {n: [statistics.median(r[i]["avg"] for r in rs) for i in range(len(rs[0]))] for n, rs in got.items()}
    avg = {n: statistics.mean(v) for n, v in view.items()}
    alls = [mean(r) for r in got["all"]]
    noise = max(alls) - min(alls)
    top = lambda n: max(x["max"] for r in got[n] for x in r)  # noqa: E731
    worst = lambda m: max((a - c, r["view"]) for a, c, r in zip(view["all"], view["-" + m], got["all"][0]))  # noqa: E731
    rows = sorted(({"module": m, "alone": avg["+" + m], "aloneMax": top("+" + m), "overBase": avg["+" + m] - avg["base"],
                    "sceneWithout": avg["-" + m], "saves": avg["all"] - avg["-" + m], "savesMost": worst(m)} for m in only),
                  key=lambda r: -r["saves"])
    f = lambda x: f"{x:.2f}"  # noqa: E731
    md = [f"GPU ms per frame, {gpu}, {w}×{h}, mean of nine views ({rounds} × {frames} frames each). The whole scene: {f(avg['all'])} "
          f"(max {f(top('all'))}); the foundation alone (sky, plain terrain, post): {f(avg['base'])} (max {f(top('base'))}). "
          f"Three runs of the whole scene lie {f(noise)} apart; a page measured once can be further off.", "",
          "| module | the scene saves without it | at most, in view | alone on the foundation: avg | max | over the foundation |", "|---|---|---|---|---|---|"]
    md += [f"| `{r['module']}` | {f(r['saves'])} | {f(r['savesMost'][0])} ({r['savesMost'][1]}) | {f(r['alone'])} | {f(r['aloneMax'])} | {f(r['overBase'])} |" for r in rows]
    text = "\n".join(md) + "\n"
    (out / "modules.md").write_text(text, encoding="utf-8")
    (out / "modules.json").write_text(json.dumps({"gpu": gpu, "size": [w, h], "frames": frames, "rounds": rounds, "all": avg["all"], "base": avg["base"],
                                                  "noise": noise, "modules": rows, "views": got}, indent=1), encoding="utf-8")
    print(text)


def flight(b, html, w, h, out, gc, mode):
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
    block_analytics(ctx)
    page = ctx.new_page()
    errors = collect_errors(page)
    if mode.startswith("headless"):
        page.add_init_script(OFFSCREEN_JS)
    page.goto(html.as_uri() + f"?bench=1&log=1&w={w}&h={h}")
    page.bring_to_front()
    ready(page, errors)
    events = []
    if gc:
        # V8 garbage collections on the page's main thread during the run, via tracing
        cdp = ctx.new_cdp_session(page)
        cdp.on("Tracing.dataCollected", lambda ev: events.extend(
            e for e in ev.get("value", []) if e.get("name") in ("MinorGC", "MajorGC", "FireAnimationFrame", "thread_name")))
        cdp.send("Tracing.start", {"categories": "devtools.timeline,v8,__metadata", "transferMode": "ReportEvents"})
    t0 = time.time()
    while not page.evaluate("!!(BG.benchResult || BG.error)"):
        if time.time() - t0 > 200:
            print("timeout", file=sys.stderr)
            sys.exit(3)
        time.sleep(2.0)
    if gc:
        fin = []
        cdp.on("Tracing.tracingComplete", lambda ev: fin.append(1))
        cdp.send("Tracing.end")
        t1 = time.time()
        while not fin and time.time() - t1 < 30:
            page.wait_for_timeout(200)
    finish(page, errors)
    r = page.evaluate("BG.benchResult")
    info = page.evaluate("BG.info")
    heap = page.evaluate("performance.memory ? performance.memory.usedJSHeapSize : 0")
    glog, flog = r.pop("gpuLog", None) or [], r.pop("frameLog", None) or []
    with open(out / "flight_frames.csv", "w") as f:
        print("frame,gpu_ms,frame_interval_ms", file=f)
        for i in range(len(flog)):
            print(f"{i},{glog[i] if i < len(glog) and glog[i] is not None else ''},{flog[i]}", file=f)
    if gc:
        # the page's main thread = the thread that fires animation frames
        raf = [e for e in events if e.get("name") == "FireAnimationFrame"]
        key = max(((e["pid"], e["tid"]) for e in raf), key=lambda k: sum(1 for e in raf if (e["pid"], e["tid"]) == k)) if raf else None
        ts = sorted(e["ts"] for e in raf if (e["pid"], e["tid"]) == key) if key else []
        # about the measured 60 s: the last 61.5 s of animation frames. The end is noticed 0 to 2 s late, so the window may
        # reach 1.5 s into the frames before the flight, or miss its first 0.5 s and hold up to 2 s after it
        lo, hi = (ts[-1] - 61.5e6, ts[-1]) if ts else (0, 0)
        gcs = [e for e in events if e.get("name") in ("MinorGC", "MajorGC") and e.get("ph") == "X" and (e["pid"], e["tid"]) == key and lo <= e["ts"] <= hi]
        r["gc"] = {"minor": sum(1 for g in gcs if g["name"] == "MinorGC"), "major": sum(1 for g in gcs if g["name"] == "MajorGC"),
                   "maxPauseMs": round(max([g.get("dur", 0) for g in gcs], default=0) / 1000, 3),
                   "totalPauseMs": round(sum(g.get("dur", 0) for g in gcs) / 1000, 3)}
    r["info"] = info
    r["mode"] = mode + (" +gc-trace" if gc else "")
    r["jsHeapBytes"] = heap
    (out / "flight.json").write_text(json.dumps(r, indent=1))
    print(json.dumps(r, indent=1))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("html", nargs="?", default="meadow.html")
    ap.add_argument("--flight", action="store_true", help="run the real-time 60 s scripted fly-through")
    ap.add_argument("--modules", action="store_true", help="what each module costs (builds its own pages from src/)")
    ap.add_argument("--only", default=",".join(MODULES), help="--modules: only these, comma separated")
    ap.add_argument("--passes", action="store_true", help="quick mode: also GPU ms per pass")
    ap.add_argument("--size", default="2560x1440")
    ap.add_argument("--out", default="build/bench")
    ap.add_argument("--frames", type=int, help="frames per view (quick mode: 40; --modules: 12 in each round)")
    ap.add_argument("--rounds", type=int, default=3, help="--modules: rounds per view; the median counts")
    ap.add_argument("--headless", action="store_true", help="flight mode: run headless instead of in a real window")
    ap.add_argument("--novsync", action="store_true", help="flight mode: uncap the frame rate (measures throughput, not pacing)")
    ap.add_argument("--gc", action="store_true", help="flight mode: also trace V8 garbage collections on the page main thread (adds tracing overhead; use a separate run for timings)")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve()
    w, h = (int(v) for v in a.size.lower().split("x"))
    out = (ROOT / a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    only = a.only.split(",")
    if set(only) - set(MODULES):
        ap.error("--only takes " + ", ".join(MODULES))

    args, headless = [], True
    if a.flight:
        headless = a.headless or (sys.platform.startswith("linux") and not (os.environ.get("DISPLAY") or os.environ.get("WAYLAND_DISPLAY")))
        args = [f"--window-size={w + 16},{h + 140}", "--window-position=0,0"]
        if a.novsync:
            args += ["--disable-gpu-vsync", "--disable-frame-rate-limit"]
    with gpu_lock(), sync_playwright() as p, chrome(p, args, headless=headless) as b:
        gpu = gpu_name(b)
        print(f"GPU: {gpu}", file=sys.stderr, flush=True)
        if a.flight:
            flight(b, html, w, h, out, a.gc, ("headless" if headless else "headed") + (" novsync" if a.novsync else " vsync"))
        elif a.modules:
            modules(b, gpu, out, only, w, h, a.frames or 12, a.rounds)
        else:
            frames = a.frames or 40
            res = quick(b, html, w, h, frames, passes=a.passes)
            show_quick(gpu, res, w, h, frames)
            if a.passes:
                show_passes(res)
            (out / "quick.json").write_text(json.dumps(res, indent=1))


if __name__ == "__main__":
    main()
