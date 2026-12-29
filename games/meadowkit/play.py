#!/usr/bin/env python
"""Drive a built game page in headless Chrome with the real GPU and run a little script against it.

  python games/meadowkit/play.py games/wishing-proto-a/index.html script.py [--size 1600x900]

The script is Python, run with `page` (Playwright), `shot(name)` (a screenshot of the whole page into --out) and
`wait(seconds)` in scope. Console errors are printed; exit code 2 if there were any.
"""
import argparse, pathlib, sys, time

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html"); ap.add_argument("script"); ap.add_argument("--size", default="1600x900")
    ap.add_argument("--out", default="build/play"); ap.add_argument("--query", default="")
    a = ap.parse_args()
    w, h = (int(v) for v in a.size.split("x"))
    out = (ROOT / a.out); out.mkdir(parents=True, exist_ok=True)
    with gpu_lock(), sync_playwright() as p, chrome(p, ["--force-color-profile=srgb"]) as browser:
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)
        block_analytics(page.context)
        errors = collect_errors(page)
        page.goto((ROOT / a.html).resolve().as_uri() + ("?" + a.query if a.query else ""))
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)
        def shot(name): page.screenshot(path=str(out / f"{name}.png")); print("shot", out / f"{name}.png")
        def wait(s): page.wait_for_timeout(int(s * 1000))
        exec(pathlib.Path(a.script).read_text(), {"page": page, "shot": shot, "wait": wait, "time": time})
        err = page.evaluate("BG.error")
        if err: errors.append("BG.error: " + err)
    for e in errors: print("[error]", e, file=sys.stderr)
    sys.exit(2 if errors else 0)


if __name__ == "__main__":
    main()
