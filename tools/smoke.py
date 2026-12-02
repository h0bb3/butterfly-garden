#!/usr/bin/env python
"""Smoke test the way a user opens the page: a normal (headed) Chrome window, file:// URL, default flags.
Checks that it starts, renders on screen through the real compositor, and that the auto-flight runs.

  python tools/smoke.py index.html [--out shots/smoke]
"""
import argparse, pathlib, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--out", default="shots/smoke")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve()
    out = (ROOT / a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    errors = []
    with gpu_lock(), sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=False, args=["--window-size=1600,900", "--window-position=40,40"])
        page = b.new_page(no_viewport=True)
        page.on("console", lambda m: m.type == "error" and (errors.append(m.text), print("[console.error]", m.text, file=sys.stderr)))
        page.on("pageerror", lambda e: (errors.append(str(e)), print("[pageerror]", e, file=sys.stderr)))
        t0 = time.time()
        page.goto(html.as_uri() + "?fly=1&hud=1")
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)
        print(f"ready in {time.time() - t0:.1f}s  error={page.evaluate('BG.error')}  info={page.evaluate('JSON.stringify(BG.info)')}")
        page.wait_for_timeout(4000)
        page.screenshot(path=str(out / "window.png"))
        print("hud:", page.evaluate("document.getElementById('h').textContent").replace("\n", " | "))
        print("canvas:", page.evaluate("[c.width, c.height, devicePixelRatio]".replace("c.", "document.getElementById('c').")))
        b.close()
    sys.exit(2 if errors else 0)


if __name__ == "__main__":
    main()
