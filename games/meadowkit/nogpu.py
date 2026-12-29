#!/usr/bin/env python
"""Open built game pages in a Chrome without WebGPU and check that they say so instead of hanging.

  python games/meadowkit/nogpu.py games/wishing-proto-a/index.html [more pages]

The page is served over plain http on a host name that is not localhost: there navigator.gpu and the GPU* constants are
really gone (AGENTS.md).  Exit code 2 if a page throws, or does not show its message.
"""
import functools, http.server, pathlib, sys, threading

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    bad = 0
    try:
        with sync_playwright() as p, chrome(p, ["--host-resolver-rules=MAP meadow.test 127.0.0.1"], gpu=False) as browser:
            for rel in sys.argv[1:]:
                page = browser.new_page(viewport={"width": 1440, "height": 900})
                block_analytics(page.context)
                errors = collect_errors(page)
                page.goto(f"http://meadow.test:{srv.server_port}/{rel}")
                page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=20000)
                msg = page.evaluate("[!!navigator.gpu, BG.error, document.getElementById('m').textContent]")
                ok = not msg[0] and msg[1] and "WebGPU" in msg[2] and not errors
                print(("ok  " if ok else "BAD ") + rel, msg, errors)
                bad += not ok
                page.close()
    finally:
        srv.shutdown()
    sys.exit(2 if bad else 0)


if __name__ == "__main__":
    main()
