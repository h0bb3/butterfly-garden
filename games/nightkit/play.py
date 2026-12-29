#!/usr/bin/env python
"""Play a night game in a headless Chrome with the real GPU, one command at a time, and look at what it shows.

  python games/nightkit/play.py serve games/x/index.html [--port 8765] [--size 1280x720] [--query seed=3]
  python games/nightkit/play.py do "press Enter; hold KeyW 2; turn 40 0; wait 1; shot a"     (talks to the server)
  python games/nightkit/play.py stop

Commands (separated by ;):
  press <Key>            a key press (KeyJ, Enter, Tab ...)
  hold <Key> <seconds>   hold a key (KeyW, ShiftLeft+KeyW ...)
  turn <yawDeg> <pitchDeg>   turn the view by so much (as the mouse would)
  wait <seconds>
  shot <name>            a screenshot -> the folder given with --out (default: the scratch folder), printed as a path
  eval <javascript>      evaluate in the page and print the result (takes the rest of the line: put it on a line of its own)
  text                   what the page says right now (its visible text)
The game runs on in real time between commands, as it does for a player.
"""
import argparse, json, os, pathlib, sys, time, urllib.request
from http.server import BaseHTTPRequestHandler, HTTPServer

ROOT = pathlib.Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "tools"))


def serve(a):
    from browser import block_analytics, chrome, collect_errors
    from playwright.sync_api import sync_playwright
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    w, h = (int(v) for v in a.size.split("x"))
    with sync_playwright() as p, chrome(p, ["--autoplay-policy=no-user-gesture-required"] + (["--mute-audio"] if not a.sound else [])) as b:
        ctx = b.new_context(viewport={"width": w, "height": h})
        block_analytics(ctx)
        page = ctx.new_page()
        errors = collect_errors(page)
        page.goto((ROOT / a.html).resolve().as_uri() + ("?" + a.query if a.query else ""))
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=90000)
        print("ready", page.evaluate("BG.error"), flush=True)

        def run(cmds):
            res = []
            lines = []
            for ln in cmds.split("\n"):        # eval takes the rest of its line; the other commands may share one, with ; between
                ln = ln.strip()
                lines += [ln] if ln.startswith("eval ") else [c.strip() for c in ln.split(";")]
            for c in [c for c in lines if c]:
                op, _, rest = c.partition(" ")
                arg = rest.split()
                if op == "press":
                    page.keyboard.press(arg[0])
                elif op == "hold":
                    ks = arg[0].split("+")
                    for k in ks: page.keyboard.down(k)
                    page.wait_for_timeout(float(arg[1]) * 1000)
                    for k in ks: page.keyboard.up(k)
                elif op == "turn":
                    page.evaluate(f"BG.cam[3] += {float(arg[0])} * Math.PI / 180; BG.cam[4] = Math.max(-1.5, Math.min(1.5, BG.cam[4] + {float(arg[1])} * Math.PI / 180))")
                elif op == "wait":
                    page.wait_for_timeout(float(arg[0]) * 1000)
                elif op == "shot":
                    f = out / f"{arg[0]}.png"
                    page.screenshot(path=str(f))
                    res.append(str(f))
                elif op == "eval":
                    res.append(json.dumps(page.evaluate(rest)))
                elif op == "text":
                    res.append(page.evaluate("[...document.querySelectorAll('.hud, #menu')].filter(e => getComputedStyle(e).display !== 'none' && e.innerText.trim()).map(e => e.id + ': ' + e.innerText.trim()).join('\\n')"))
                else:
                    res.append(f"unknown command: {op}")
            if errors:
                res.append("PAGE ERRORS: " + " | ".join(errors[-5:])); errors.clear()
            return "\n".join(res)

        class H(BaseHTTPRequestHandler):
            def do_POST(self):
                body = self.rfile.read(int(self.headers.get("Content-Length", 0))).decode()
                if body == "__stop__":
                    self.send_response(200); self.end_headers(); self.wfile.write(b"bye"); self.server.stop = True; return
                try:
                    r = run(body)
                except Exception as e:      # noqa: BLE001
                    r = f"ERROR {e}"
                self.send_response(200); self.end_headers(); self.wfile.write(r.encode())

            def log_message(self, *x):
                pass
        srv = HTTPServer(("127.0.0.1", a.port), H); srv.stop = False; srv.timeout = 0.2
        t0 = time.time()
        while not srv.stop and time.time() - t0 < a.life:
            srv.handle_request()
            page.wait_for_timeout(10)       # lets the page's own events through


def send(port, body):
    r = urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{port}/", data=body.encode(), method="POST"), timeout=600)
    print(r.read().decode())


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("what", choices=["serve", "do", "stop"])
    ap.add_argument("arg", nargs="?")
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--size", default="1280x720")
    ap.add_argument("--query", default="")
    ap.add_argument("--out", default=os.environ.get("PLAY_OUT", "/tmp/play"))
    ap.add_argument("--life", type=float, default=3600, help="the server ends by itself after this many seconds")
    ap.add_argument("--sound", action="store_true")
    a = ap.parse_args()
    if a.what == "serve":
        a.html = a.arg; serve(a)
    elif a.what == "do":
        send(a.port, a.arg)
    else:
        send(a.port, "__stop__")


if __name__ == "__main__":
    main()
