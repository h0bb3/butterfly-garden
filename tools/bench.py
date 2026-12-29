#!/usr/bin/env python
"""Performance measurement with GPU timestamp queries.

  python tools/bench.py build/x.html                    quick: GPU ms at the 6 review poses + 3 flight points (about 20 s)
  python tools/bench.py index.html --flight             the full scripted 60 s fly-through in real time (headed window),
                                                        writes frame log CSV + JSON summary to --out (default build/bench)

All numbers are for 2560x1440 unless --size is given. Uses a machine-wide lock so results are not disturbed by
other capture/bench jobs.
"""
import argparse, json, pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import LINUX_GPU  # noqa: E402
from gpulock import gpu_lock, touch  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARGS = ["--enable-unsafe-webgpu", "--enable-features=WebGPUDeveloperFeatures", "--ignore-gpu-blocklist",
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
        "--force-device-scale-factor=1"] + LINUX_GPU

QUICK_JS = """async (frames) => {
  // steady-state GPU time at fixed views: render `frames` frames per view through the normal frame loop
  const res = [];
  const views = [...Array(6).keys()].map(i => ({pose: i})).concat([{flight: 14}, {flight: 27}, {flight: 47}]);
  for (const v of views) {
    await BG.shot({...v, warm: 30, type: 'image/jpeg', quality: 0.1});
    const r = await BG.gpuTime(frames);
    res.push({view: v.pose != null ? 'pose' + v.pose : 'flight@' + v.flight, ...r});
  }
  return res;
}"""


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("html")
    ap.add_argument("--flight", action="store_true", help="run the real-time 60 s scripted fly-through")
    ap.add_argument("--size", default="2560x1440")
    ap.add_argument("--out", default="build/bench")
    ap.add_argument("--frames", type=int, default=40, help="frames per view in quick mode")
    ap.add_argument("--headless", action="store_true", help="flight mode: run headless instead of in a real window")
    ap.add_argument("--novsync", action="store_true", help="flight mode: uncap the frame rate (measures throughput, not pacing)")
    ap.add_argument("--gc", action="store_true", help="flight mode: also trace V8 garbage collections on the page main thread (adds tracing overhead; use a separate run for timings)")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve() if not pathlib.Path(a.html).is_absolute() else pathlib.Path(a.html)
    w, h = (int(v) for v in a.size.lower().split("x"))
    out = (ROOT / a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)

    with gpu_lock(), sync_playwright() as p:
        if not a.flight:
            b = p.chromium.launch(channel="chrome", headless=True, args=ARGS)
            page = b.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
            page.on("console", lambda m: m.type == "error" and print(f"[console.error] {m.text}", file=sys.stderr))
            page.goto(html.as_uri() + f"?capture=1&w={w}&h={h}")
            page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)
            res = page.evaluate(QUICK_JS, a.frames)
            touch()
            b.close()
            print(f"GPU frame time (ms) at {w}x{h}, {a.frames} frames per view  [timestamp queries]")
            tot = 0
            for r in res:
                print(f"  {r['view']:<12} avg {r['avg']:7.2f}   max {r['max']:7.2f}")
                tot += r["avg"]
            print(f"  {'mean':<12} avg {tot / len(res):7.2f}")
            (out / "quick.json").write_text(json.dumps(res, indent=1))
            return

        args = list(ARGS)
        if a.novsync:
            args += ["--disable-gpu-vsync", "--disable-frame-rate-limit"]
        b = p.chromium.launch(channel="chrome", headless=a.headless, args=args + [f"--window-size={w + 16},{h + 140}", "--window-position=0,0"])
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and print(f"[console.error] {m.text}", file=sys.stderr))
        cdp = ctx.new_cdp_session(page)
        events = []
        if a.gc:
            # V8 garbage collections on the page's main thread during the run, via tracing
            cdp.on("Tracing.dataCollected", lambda ev: events.extend(
                e for e in ev.get("value", []) if e.get("name") in ("MinorGC", "MajorGC", "FireAnimationFrame", "thread_name")))
            cdp.send("Tracing.start", {"categories": "devtools.timeline,v8,__metadata", "transferMode": "ReportEvents"})
        page.goto(html.as_uri() + f"?bench=1&log=1&w={w}&h={h}")
        page.bring_to_front()
        t0 = time.time()
        while True:
            time.sleep(2.0)
            touch()
            done = page.evaluate("window.BG && (BG.benchResult ? 1 : BG.error ? 2 : 0)")
            if done:
                break
            if time.time() - t0 > 200:
                print("timeout", file=sys.stderr)
                sys.exit(3)
        if a.gc:
            fin = []
            cdp.on("Tracing.tracingComplete", lambda ev: fin.append(1))
            cdp.send("Tracing.end")
            t1 = time.time()
            while not fin and time.time() - t1 < 30:
                page.wait_for_timeout(200)
        r = page.evaluate("BG.benchResult")
        info = page.evaluate("BG.info")
        heap = page.evaluate("performance.memory ? performance.memory.usedJSHeapSize : 0")
        b.close()
    glog, flog = r.pop("gpuLog", None) or [], r.pop("frameLog", None) or []
    with open(out / "flight_frames.csv", "w") as f:
        print("frame,gpu_ms,frame_interval_ms", file=f)
        for i in range(len(flog)):
            print(f"{i},{glog[i] if i < len(glog) and glog[i] is not None else ''},{flog[i]}", file=f)
    if a.gc:
        # the page's main thread = the thread that fires animation frames
        raf = [e for e in events if e.get("name") == "FireAnimationFrame"]
        key = max(((e["pid"], e["tid"]) for e in raf), key=lambda k: sum(1 for e in raf if (e["pid"], e["tid"]) == k)) if raf else None
        ts = sorted(e["ts"] for e in raf if (e["pid"], e["tid"]) == key) if key else []
        # only collections inside the measured 60 s window (the last 60 s of animation frames before the end)
        lo, hi = (ts[-1] - 61.5e6, ts[-1]) if ts else (0, 0)
        gcs = [e for e in events if e.get("name") in ("MinorGC", "MajorGC") and e.get("ph") == "X" and (e["pid"], e["tid"]) == key and lo <= e["ts"] <= hi]
        r["gc"] = {"minor": sum(1 for g in gcs if g["name"] == "MinorGC"), "major": sum(1 for g in gcs if g["name"] == "MajorGC"),
                   "maxPauseMs": round(max([g.get("dur", 0) for g in gcs], default=0) / 1000, 3),
                   "totalPauseMs": round(sum(g.get("dur", 0) for g in gcs) / 1000, 3)}
    r["info"] = info
    r["mode"] = ("headless" if a.headless else "headed") + (" novsync" if a.novsync else " vsync") + (" +gc-trace" if a.gc else "")
    r["jsHeapBytes"] = heap
    (out / "flight.json").write_text(json.dumps(r, indent=1))
    print(json.dumps(r, indent=1))


if __name__ == "__main__":
    main()
