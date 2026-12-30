#!/usr/bin/env python
"""Per-frame allocations of a night game while it is played, as tools/alloccheck.py measures them for the meadow.

  python games/glimmer/alloc.py games/glimmer/index.html --keys KeyJ,KeyK
  python games/glimmer/alloc.py games/glimmer/index.html --keys KeyJ,KeyK

The game is started (Enter), W is held and the keys are pressed in turn, one every 40 frames (a flash, an answer and a
line on the page each allocate a little: that is by the event, not by the frame; without --keys nothing is pressed and
the page's own figure has to be 0), while V8's sampling heap
profiler runs: first the page as it is, then with the per-frame WebGPU calls replaced by stubs (what is left is the
page's own code), then a control with one object per frame, which the profiler has to see.  Exit code 1 above --budget.
"""
import argparse, pathlib, sys, time

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from alloccheck import CLOCK, STUBS, per_frame, sample, show  # noqa: E402
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--query", default="seed=5")
    ap.add_argument("--keys", default="", help="key codes pressed in turn while it is measured")
    ap.add_argument("--frames", type=int, default=600)
    ap.add_argument("--budget", type=float, default=8, help="own bytes per frame allowed: a firefly that begins to flash and the clock cost about 5")
    ap.add_argument("--sound", action="store_true", help="leave the sound running")
    ap.add_argument("--settle", type=float, default=20, help="seconds of play before the measurement")
    a = ap.parse_args()
    keys = [k for k in a.keys.split(",") if k]
    with gpu_lock(), sync_playwright() as p, chrome(p, ["--mute-audio"]) as b:
        ctx = b.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        block_analytics(ctx)
        page = ctx.new_page()
        errors = collect_errors(page)
        page.add_init_script(CLOCK)
        cdp = ctx.new_cdp_session(page)
        page.goto((ROOT / a.html).resolve().as_uri() + "?" + a.query)
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=60000, polling=100)
        page.keyboard.press("Enter")
        page.keyboard.down("KeyW")
        page.evaluate(f"allocCheck.step = {1000 / 60}")
        # the keys are pressed by the page itself, from a timer set up before the measurement: no script of ours runs in it
        page.evaluate("""keys => { let n = 0; window.allocKeys = () => { if (!keys.length) return; const code = keys[n++ % keys.length];
            for (const t of ['keydown', 'keyup']) document.dispatchEvent(new KeyboardEvent(t, { code, bubbles: true })); }; }""", keys)
        if not a.sound:      # the meadow's music makes its notes as it goes (tools/alloccheck.py --sound measures that)
            page.evaluate("BG.audio && BG.audio().ac && BG.audio().ac.suspend()")
        time.sleep(a.settle)   # V8 throws optimized code away at the first key press (the browser sets up its audio classes) and needs a while
        cdp.send("HeapProfiler.enable")

        def measure(n):
            return sample_with_keys(page, cdp, n, errors, keys)
        got = {"all": measure(a.frames)}
        errors += filter(None, [page.evaluate("BG.error")])
        page.evaluate(STUBS)
        time.sleep(2)
        got["own"] = measure(a.frames)
        page.evaluate("allocCheck.control = true")
        control = sample(page, cdp, 90, 64, errors)
        errors += filter(None, [page.evaluate("BG.error")])
    got["own"][1].pop("(browser)", None)
    for k, (frames, sites) in got.items():
        show(k, frames, sites, 14)
    seen = sum(v for k, v in control[1].items() if k.startswith("allocCheckControl ")) / control[0]
    print(f"control, one object per frame: seen as {seen:.1f} B/frame")
    if errors:
        sys.exit("errors on the page: " + "; ".join(sorted(set(errors))))
    if seen < 5:
        sys.exit("the control was not seen: this measurement proves nothing")
    if per_frame(*got["own"]) > a.budget:
        sys.exit(f"own allocations above the budget of {a.budget:g} B/frame")


def sample_with_keys(page, cdp, n, errors, keys):
    """As sample(), with the page pressing its keys every 40 frames (an interval set and cleared outside the profile)."""
    page.evaluate("window.allocTimer = setInterval(window.allocKeys, 660)")
    try:
        return sample(page, cdp, n, 64, errors)
    finally:
        page.evaluate("clearInterval(window.allocTimer)")


if __name__ == "__main__":
    main()
