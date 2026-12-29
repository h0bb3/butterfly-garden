#!/usr/bin/env python
"""Find per-frame JavaScript allocations, and tell the page's own from the browser's.

  python tools/alloccheck.py meadow.html              the scene: the scripted flight, no sound
  python tools/alloccheck.py meadow.html --sound      free flight with the sound running (it starts on a key press)

V8's sampling heap profiler counts allocations, also of objects already collected; the figures are its estimates (a few
per cent off).  It books what a WebGPU call creates on the function that made the call, so a profile alone cannot tell
whose the bytes are.  Therefore the same frames are measured with and without the browser's part:

  all          the page as it is
  own, day     the per-frame WebGPU calls replaced by stubs that create nothing: what is left is the page's own code
  own, night   the same by night

Each covers the whole 60 s flight in 600 frames: the page's clock goes 0.1 s per frame (with --sound 1/60 s,
and each covers the same 360 frames of free flight, into the oak and past it).  Last a control: one object is added to every frame, and the profiler has to see
it.  Exit code 1 if either own figure is above --budget, or if the measurement itself failed: an error on the page, a
frame loop that stands still, a control that was not seen.  Use a --dev build to read the function names.
"""
import argparse, collections, json, pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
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
# The page has one animation loop.  This passes it a clock that goes a fixed step per frame (ms; 0: real time), however long
# the frame took, so that every measurement flies the same way, and holds the control.
CLOCK = """{ let loop = null, held = [null]; const ask = window.requestAnimationFrame.bind(window), set = window.allocCheck = { step: 0, control: false };
  let now = 0;
  const allocCheckControl = () => { held[0] = { a: held.length }; };
  const allocCheckClock = t => { if (set.control) allocCheckControl(); now = set.step ? now + set.step : t; loop(now); };
  window.requestAnimationFrame = f => { loop = f; return ask(allocCheckClock); }; }"""


def sample(page, cdp, frames, interval, errors):
    """-> frames, {site: bytes} over at least that many frames; the browser's own, outside any script, is under "(browser)"."""
    f0 = page.evaluate("BG.frameCount()")
    cdp.send("HeapProfiler.startSampling", {"samplingInterval": interval, "includeObjectsCollectedByMajorGC": True, "includeObjectsCollectedByMinorGC": True})
    last, start, moved = f0, time.time(), time.time()
    while last - f0 < frames:
        time.sleep(min(3, max(0.5, (frames - last + f0) / 60)))
        now = page.evaluate("BG.frameCount()")
        if now > last:
            moved = time.time()
        if time.time() - moved > 3 or time.time() - start > 60:
            sys.exit(f"the frame loop stands still or is far too slow: {now - f0} of {frames} frames came. " + "; ".join(sorted(set(errors))))
        last = now
    prof = cdp.send("HeapProfiler.stopSampling")["profile"]
    frames = page.evaluate("BG.frameCount()") - f0
    sites = collections.Counter()

    def walk(n, stack):
        cf = n["callFrame"]
        name = cf.get("functionName") or "(anonymous)"
        if len(stack) == 1 and not cf.get("url") and name != "allocCheckClock" and (name == "(anonymous)" or not name.startswith("(")):
            return      # Playwright's own scripts: the questions asked above
        if n.get("selfSize") and name != "allocCheckClock":
            if name.startswith("(") and name != "(anonymous)":   # (IDLE_EXTERNAL), (program), ...: no script on the stack
                sites["(browser)"] += n["selfSize"]
            else:
                where = f"{cf.get('lineNumber', 0) + 1}:{cf.get('columnNumber', 0) + 1}" if cf.get("url") else "built-in"
                sites[f"{name}  [{where}]   <- " + " <- ".join(stack[-3:][::-1])] += n["selfSize"]
        for c in n.get("children", []):
            walk(c, stack + [name])
    walk(prof["head"], [])
    return frames, sites


def per_frame(frames, sites):
    return sum(sites.values()) / frames


def show(title, frames, sites, n=12):
    print(f"{title}: {per_frame(frames, sites):,.1f} B/frame ({frames} frames)")
    for k, v in sites.most_common(n):
        print(f"  {v / frames:9.1f} B/frame   {k}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--frames", type=int, help="length of each measurement (default 600, with --sound 360)")
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--interval", type=int, default=64, help="sampling interval in bytes")
    ap.add_argument("--sound", action="store_true")
    ap.add_argument("--budget", type=float, default=4, help="own bytes per frame allowed (one boxed number a frame is 12)")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve()
    w, h = (int(v) for v in a.size.lower().split("x"))
    n = a.frames or (360 if a.sound else 600)
    with gpu_lock(), sync_playwright() as p, chrome(p) as b:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        block_analytics(ctx)
        page = ctx.new_page()
        errors = collect_errors(page)
        page.add_init_script(CLOCK)
        cdp = ctx.new_cdp_session(page)
        page.goto(html.as_uri() + f"?w={w}&h={h}" + ("" if a.sound else "&fly"))   # the flight without timing instrumentation
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=30000, polling=100)   # (polling by animation frame would take the loop's place in CLOCK)
        if a.sound:
            page.keyboard.down("ShiftLeft")       # fast, and straight into the oak
            page.keyboard.down("KeyW")
            page.wait_for_function("BG.audio().ac && BG.audio().ac.state === 'running'", timeout=10000, polling=100)
        page.evaluate(f"allocCheck.step = {1000 / 60 if a.sound else 100}")
        time.sleep(3)  # let the frame loop itself tier up
        cdp.send("HeapProfiler.enable")

        def measure():
            if a.sound:     # the same way each time: low over the grass into the oak's trunk, around it and out over the meadow
                page.evaluate("BG.cam.set([0.3, BG.heightAt(0, 9) + 1, 9, 0, 0, 0, 0, 0])")
            return sample(page, cdp, n, a.interval, errors)
        got = {"all": measure()}
        errors += filter(None, [page.evaluate("BG.error")])
        page.evaluate(STUBS)
        time.sleep(3)
        got["own, day"] = measure()
        page.keyboard.press("n")
        if not a.sound:
            page.evaluate("BG.audio && BG.audio().ac && BG.audio().ac.suspend()")      # the key press woke it
        time.sleep(3.5)       # night falls in 3 s
        got["own, night"] = measure()
        page.evaluate("allocCheck.control = true")
        control = sample(page, cdp, 90, a.interval, errors)
        errors += filter(None, [page.evaluate("BG.error")])
    for k, (frames, sites) in got.items():
        if k != "all":
            sites.pop("(browser)", None)
        show(k, frames, sites)
    seen = sum(v for k, v in control[1].items() if k.startswith("allocCheckControl ")) / control[0]
    print(f"control, one object per frame: seen as {seen:.1f} B/frame")
    own = {k: round(per_frame(*v), 1) for k, v in got.items() if k != "all"}
    print(json.dumps({"bytesPerFrame": round(per_frame(*got["all"]), 1), "ownDay": own["own, day"], "ownNight": own["own, night"], "frames": got["all"][0]}))
    if errors:
        sys.exit("errors on the page: " + "; ".join(sorted(set(errors))))
    if seen < 5:
        sys.exit("the control was not seen: this measurement proves nothing")
    if max(own.values()) > a.budget:
        sys.exit(f"own allocations above the budget of {a.budget:g} B/frame")


if __name__ == "__main__":
    main()
