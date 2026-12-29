#!/usr/bin/env python
"""Find per-frame JavaScript allocations, and tell the page's own from the browser's.

  python tools/alloccheck.py meadow.html              the scene: the scripted flight, no sound
  python tools/alloccheck.py meadow.html --sound      free flight with the sound running (it starts on a key press)

V8's sampling heap profiler counts every allocation, also of objects already collected, and prints the sites with bytes
per frame.  It books what a WebGPU call creates on the function that made the call, so a profile alone cannot tell
whose the bytes are.  Therefore two measurements in the same page:

  all   the page as it is
  own   the per-frame WebGPU calls replaced by stubs that create nothing: what is left is the page's own code
        (and the number requestAnimationFrame passes, which is the browser's and is left out)

"own" is sampled twice and the lower total counts: V8's one-off work when it optimizes a function again falls in one of
them, what happens every frame in both.  Last a control: one object per frame is added, and the profiler has to see it.
Exit code 1 if own is above --budget.  Use a --dev build to read the function names.
"""
import argparse, collections, json, pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import block_analytics, chrome  # noqa: E402
from gpulock import gpu_lock, touch  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
STUBS = """() => {
  const no = () => {}, pass = { setPipeline: no, setBindGroup: no, setVertexBuffer: no, setIndexBuffer: no, draw: no, drawIndexed: no, dispatchWorkgroups: no, end: no };
  const view = {}, tex = { createView: () => view }, cmd = {};
  const enc = { beginRenderPass: () => pass, beginComputePass: () => pass, finish: () => cmd, resolveQuerySet: no, copyBufferToBuffer: no };
  GPUDevice.prototype.createCommandEncoder = () => enc;
  GPUCanvasContext.prototype.getCurrentTexture = () => tex;
  GPUQueue.prototype.submit = GPUQueue.prototype.writeBuffer = no;
}"""
CONTROL = "() => { const a = [null]; const f = t => { requestAnimationFrame(f); a[0] = { t }; }; f(0); }"


def sample(page, cdp, seconds, interval):
    """-> frames, {site: bytes}; the browser's own allocations outside any script are under "(browser)"."""
    f0 = page.evaluate("BG.frameCount()")
    cdp.send("HeapProfiler.startSampling", {"samplingInterval": interval, "includeObjectsCollectedByMajorGC": True, "includeObjectsCollectedByMinorGC": True})
    time.sleep(seconds)
    touch()
    prof = cdp.send("HeapProfiler.stopSampling")["profile"]
    sites = collections.Counter()

    def walk(n, stack):
        cf = n["callFrame"]
        name = cf.get("functionName") or "(anonymous)"
        if n.get("selfSize"):
            if name.startswith("(") and name != "(anonymous)":   # (IDLE_EXTERNAL), (program), ...: no script on the stack
                sites["(browser)"] += n["selfSize"]
            else:
                where = f"{cf.get('lineNumber', 0) + 1}:{cf.get('columnNumber', 0) + 1}" if cf.get("url") else "built-in"
                sites[f"{name}  [{where}]   <- " + " <- ".join(stack[-3:][::-1])] += n["selfSize"]
        for c in n.get("children", []):
            walk(c, stack + [name])
    walk(prof["head"], [])
    return max(1, page.evaluate("BG.frameCount()") - f0), sites


def show(title, frames, sites, n=12):
    print(f"{title}: {sum(sites.values()) / frames:,.1f} B/frame ({frames} frames)")
    for k, v in sites.most_common(n):
        print(f"  {v / frames:9.1f} B/frame   {k}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--seconds", type=float, default=6, help="length of each of the measurements")
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--interval", type=int, default=64, help="sampling interval in bytes")
    ap.add_argument("--sound", action="store_true")
    ap.add_argument("--budget", type=float, default=4, help="own bytes per frame allowed (one boxed number a frame is 12)")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve()
    w, h = (int(v) for v in a.size.lower().split("x"))
    with gpu_lock(), sync_playwright() as p, chrome(p) as b:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        block_analytics(ctx)
        page = ctx.new_page()
        page.on("pageerror", lambda e: print(f"[pageerror] {e}", file=sys.stderr))
        cdp = ctx.new_cdp_session(page)
        page.goto(html.as_uri() + f"?w={w}&h={h}" + ("" if a.sound else "&fly"))   # the flight without timing instrumentation
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)
        if page.evaluate("BG.error"):
            sys.exit("the meadow did not start: " + page.evaluate("BG.error"))
        if a.sound:
            page.keyboard.down("KeyW")
            page.wait_for_function("BG.audio().ac && BG.audio().ac.state === 'running'", timeout=10000)
        time.sleep(3)  # let the frame loop itself tier up
        cdp.send("HeapProfiler.enable")
        n_all, all_ = sample(page, cdp, a.seconds, a.interval)
        page.evaluate(STUBS)
        time.sleep(4)
        own = []
        for _ in range(2):
            n, s = sample(page, cdp, a.seconds, a.interval)
            s.pop("(browser)", None)
            own.append((n, s))
        page.evaluate(CONTROL)
        n_c, c = sample(page, cdp, 2, a.interval)
    c.pop("(browser)", None)
    n_own, own = min(own, key=lambda x: sum(x[1].values()) / x[0])
    total, mine, control = (sum(s.values()) / n for n, s in ((n_all, all_), (n_own, own), (n_c, c)))
    show("all", n_all, all_)
    show("own", n_own, own)
    print(f"control (own + one object per frame): {control:.1f} B/frame")
    print(json.dumps({"bytesPerFrame": round(total, 1), "ownBytesPerFrame": round(mine, 1), "frames": n_all}))
    if control < mine + 6 and not a.sound:
        sys.exit("the control object was not seen: this measurement proves nothing")
    if mine > a.budget:
        sys.exit(f"own allocations above the budget of {a.budget:g} B/frame")


if __name__ == "__main__":
    main()
