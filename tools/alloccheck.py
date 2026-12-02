#!/usr/bin/env python
"""Find per-frame JavaScript allocations.

Runs the scripted fly-through with V8's sampling heap profiler attached (every allocation counted, including
objects already collected) and prints the allocation sites with bytes per frame.

  python tools/alloccheck.py build/x.html [--seconds 15]

Goal: nothing from the page's own script in the steady state.  (WebGPU API wrapper objects such as the command
encoder / pass encoders / texture view are allocated by the browser per frame and show up as tiny native entries.)
"""
import argparse, collections, json, pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gpulock import gpu_lock, touch  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
ARGS = ["--enable-unsafe-webgpu", "--enable-features=WebGPUDeveloperFeatures", "--ignore-gpu-blocklist",
        "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
        "--force-device-scale-factor=1", "--enable-precise-memory-info"]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--seconds", type=float, default=15)
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--interval", type=int, default=128, help="sampling interval in bytes")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve() if not pathlib.Path(a.html).is_absolute() else pathlib.Path(a.html)
    w, h = (int(v) for v in a.size.lower().split("x"))
    with gpu_lock(), sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True, args=ARGS)
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        page = ctx.new_page()
        page.on("console", lambda m: m.type == "error" and print(f"[console.error] {m.text}", file=sys.stderr))
        cdp = ctx.new_cdp_session(page)
        page.goto(html.as_uri() + f"?fly=1&w={w}&h={h}")   # auto-flight: the scripted path without timing instrumentation
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)
        time.sleep(6)  # let the frame loop itself tier up
        cdp.send("HeapProfiler.enable")
        f0 = page.evaluate("BG.frameCount()")
        h0 = page.evaluate("performance.memory.usedJSHeapSize")
        cdp.send("HeapProfiler.startSampling", {"samplingInterval": a.interval, "includeObjectsCollectedByMajorGC": True, "includeObjectsCollectedByMinorGC": True})
        t0 = time.time()
        time.sleep(a.seconds)
        touch()
        prof = cdp.send("HeapProfiler.stopSampling")["profile"]
        dt = time.time() - t0
        f1 = page.evaluate("BG.frameCount()")
        h1 = page.evaluate("performance.memory.usedJSHeapSize")
        b.close()
    frames = max(1, f1 - f0)
    sites = collections.Counter()

    def walk(n, stack):
        cf = n["callFrame"]
        name = cf.get("functionName") or "(anonymous)"
        url = cf.get("url", "")
        here = f"{name}  [{pathlib.PurePosixPath(url).name if url else 'native'}:{cf.get('lineNumber', 0) + 1}]"
        if n.get("selfSize"):
            sites[here + "   <- " + " <- ".join(stack[-3:][::-1])] += n["selfSize"]
        for c in n.get("children", []):
            walk(c, stack + [name])
    walk(prof["head"], [])
    total = sum(sites.values())
    print(f"frames {frames} in {dt:.1f}s ({frames / dt:.0f} fps)   sampled allocations: {total:,} bytes  = {total / frames:,.1f} bytes/frame   (heap delta {h1 - h0:+,} bytes)")
    for k, v in sites.most_common(25):
        print(f"  {v / frames:9.1f} B/frame  {v:>10,} B   {k}")
    print(json.dumps({"bytesPerFrame": round(total / frames, 1), "frames": frames}))


if __name__ == "__main__":
    main()
