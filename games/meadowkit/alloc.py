#!/usr/bin/env python
"""Per-frame JavaScript allocations of a game built on the kit, measured as tools/alloccheck.py measures the meadow.

  python games/meadowkit/alloc.py games/<game>/index.html [--frames 600] [--setup "GAME.newGame()"]

The game is started with --setup (JavaScript; default: `GAME.newGame()`), the mouse is moved over the board so that
the picking runs, and the same frames are measured three times: as the page is, with the per-frame WebGPU calls
replaced by stubs (what is left is the page's own code), and the same by night.  Last the control of alloccheck.py:
one object a frame has to be seen.  Exit code 1 above --budget or if the measurement failed.
"""
import argparse, json, pathlib, sys, time

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from alloccheck import CLOCK, STUBS, per_frame, sample, show  # noqa: E402
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--frames", type=int, default=600)
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--interval", type=int, default=64)
    ap.add_argument("--setup", default="GAME.newGame()")
    ap.add_argument("--budget", type=float, default=4)
    a = ap.parse_args()
    html = (ROOT / a.html).resolve()
    w, h = (int(v) for v in a.size.lower().split("x"))
    with gpu_lock(), sync_playwright() as p, chrome(p) as b:
        ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        block_analytics(ctx)
        page = ctx.new_page()
        errors = collect_errors(page)
        page.add_init_script(CLOCK)
        cdp = ctx.new_cdp_session(page)
        page.goto(html.as_uri())
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=30000, polling=100)
        page.evaluate(a.setup)
        page.mouse.move(w * 0.55, h * 0.6)
        page.evaluate(f"allocCheck.step = {1000 / 60}")
        time.sleep(3)
        cdp.send("HeapProfiler.enable")
        got = {"all": sample(page, cdp, a.frames, a.interval, errors)}
        errors += filter(None, [page.evaluate("BG.error")])
        page.evaluate(STUBS)
        time.sleep(3)
        got["own, day"] = sample(page, cdp, a.frames, a.interval, errors)
        page.evaluate("BG.ctx.NS[1] = 1")
        time.sleep(3.5)
        got["own, night"] = sample(page, cdp, a.frames, a.interval, errors)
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
    print(json.dumps({"bytesPerFrame": round(per_frame(*got["all"]), 1), "ownDay": own["own, day"], "ownNight": own["own, night"]}))
    if errors:
        sys.exit("errors on the page: " + "; ".join(sorted(set(errors))))
    if seen < 5:
        sys.exit("the control was not seen: this measurement proves nothing")
    if max(own.values()) > a.budget:
        sys.exit(f"own allocations above the budget of {a.budget:g} B/frame")


if __name__ == "__main__":
    main()
