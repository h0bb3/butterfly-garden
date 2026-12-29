#!/usr/bin/env python
"""Play a page of the meadow by hand from a shell, one step at a time: for agents that judge or criticise a game.

  python tools/play.py serve https://…/games/x/ --out /tmp/x &        (a headless Chrome with the GPU; stays until `stop`)
  python tools/play.py "click 720 450; hold w 1.5; shot"              (-> the path of a picture of what the player sees now)
  python tools/play.py "drag 300,600 700,400 900,380 0.8"             (hold the left button along the points for 0.8 s)
  python tools/play.py "burst 6 0.25"                                 (six frames 0.25 s apart on one sheet: to see motion)
  python tools/play.py stop

Between two calls the page stands still: its clock, its animation frames, its timers and its sound are frozen, so that
a player who needs half a minute to think plays the same game as one who needs none.  `live on` lets it run on.
Each call ends with a picture unless it took one itself.  Commands, separated by `;` or line breaks:

  goto URL · wait S · shot [NAME] · burst N DT [NAME] · text (what is written on the page) · errors · size WxH
  fps [S]  (how many frames the page draws per second on this machine, measured over S seconds)
  key K [K…] (press and let go: w, Space, Enter, Escape, ArrowLeft, Shift, 1 …) · down K · up K · hold K[+K…] S · type TEXT
  move X Y · click X Y [right|middle] · mdown [X Y] [BUTTON] · mup [BUTTON] · drag X,Y X,Y [X,Y…] [S] [BUTTON] · wheel DY [X Y]
  look DX DY [S]  (turn the view as a locked mouse would: mousemove events with movementX/Y; a page that asks for
                   pointer lock gets it at once, see LOCK below)
  rec NAME · recstop  (a film of what follows, without the frozen waits: NAME.mp4 in --out)
  live on|off · stop

Two games at once need two ports: --port N for serve and for every call.
"""
import argparse, base64, http.server, io, pathlib, subprocess, sys, time, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))

# Runs before the page's own scripts.  A clock that can stand still: performance.now, Date.now, the time handed to
# animation frames, timers and the AudioContexts.  And LOCK: requestPointerLock succeeds without a browser prompt.
INIT = r"""
(() => {
  if (window.__play) return;
  const rnow = performance.now.bind(performance), RD = Date;
  const rraf = window.requestAnimationFrame.bind(window), rcaf = window.cancelAnimationFrame.bind(window);
  const rst = window.setTimeout.bind(window), rct = window.clearTimeout.bind(window);
  let off = 0, at = null, next = 1 << 30, tid = 1 << 29, lastTs = 0, locked = null;
  const live = new Map(), held = new Map(), timers = new Map(), ctxs = new Set(), anims = new Set();
  const lost = () => off + (at === null ? 0 : rnow() - at);
  const now = () => rnow() - lost();
  performance.now = now;

  // Date: Date.now() and new Date() follow the page's clock; Date(…) with arguments is the real one
  function PlayDate(...a) {
    if (!new.target) return new PlayDate().toString();
    return Reflect.construct(RD, a.length ? a : [RD.now() - lost()], new.target);
  }
  Object.setPrototypeOf(PlayDate, RD);
  PlayDate.prototype = RD.prototype;
  PlayDate.now = () => Math.round(RD.now() - lost());
  window.Date = PlayDate;
  const stamp = Object.getOwnPropertyDescriptor(Event.prototype, 'timeStamp').get;
  Object.defineProperty(Event.prototype, 'timeStamp', { get() { return stamp.call(this) - off; }, configurable: true });

  // animation frames: none while the clock stands; the time they are handed always runs forwards
  const arm = (id, cb) => live.set(id, rraf(ts => {
    live.delete(id);
    if (at !== null) { held.set(id, cb); return; }
    lastTs = Math.max(lastTs + 1, ts - off);    // the frame after a freeze may carry an older time: never a step of zero or less
    cb(lastTs);
  }));
  window.requestAnimationFrame = cb => { const id = next++; arm(id, cb); return id; };
  window.cancelAnimationFrame = id => { if (live.has(id)) { rcaf(live.get(id)); live.delete(id); } held.delete(id); };

  // timers: each has a due time on the page's clock and is armed again with what is left of it
  const armTimer = id => { const t = timers.get(id); t.nat = rst(() => fire(id), Math.max(0, t.due - now())); };
  const fire = id => {
    const t = timers.get(id);
    if (!t || at !== null) return;
    if (t.every === null) timers.delete(id); else { t.due = now() + t.every; armTimer(id); }
    if (typeof t.cb === 'function') t.cb(...t.args); else new Function(String(t.cb))();
  };
  const timer = (cb, ms, args, every) => {
    const id = tid++;
    timers.set(id, { cb, args, due: now() + (+ms || 0), every, nat: 0 });
    if (at === null) armTimer(id);
    return id;
  };
  window.setTimeout = (cb, ms, ...a) => timer(cb, ms, a, null);
  window.setInterval = (cb, ms, ...a) => timer(cb, ms, a, Math.max(+ms || 0, 4));
  window.clearTimeout = window.clearInterval = id => { const t = timers.get(id); if (t) { rct(t.nat); timers.delete(id); } else rct(id); };

  // sound: a context runs when the page wants it to and the clock runs
  for (const name of ['AudioContext', 'webkitAudioContext']) {
    const C = window[name];
    if (!C) continue;
    window[name] = class extends C {
      constructor(...a) { super(...a); this.__want = true; ctxs.add(this); if (at !== null) C.prototype.suspend.call(this); }
      suspend() { this.__want = false; return C.prototype.suspend.call(this); }
      resume() { this.__want = true; return at === null ? C.prototype.resume.call(this) : Promise.resolve(); }
    };
    window[name].__real = C;
  }
  const real = c => (window.AudioContext && window.AudioContext.__real || window.webkitAudioContext.__real).prototype;

  // LOCK: pointer lock without the browser's prompt
  const changed = () => rst(() => document.dispatchEvent(new Event('pointerlockchange', { bubbles: true })), 0);
  Element.prototype.requestPointerLock = function () { locked = this; changed(); return Promise.resolve(); };
  document.exitPointerLock = () => { if (locked) { locked = null; changed(); } };
  Object.defineProperty(Document.prototype, 'pointerLockElement', { get: () => locked, configurable: true });

  window.__play = {
    pause() {
      if (at !== null) return;
      at = rnow();
      for (const t of timers.values()) rct(t.nat);
      for (const c of ctxs) if (c.state !== 'closed') real(c).suspend.call(c);
      for (const an of document.getAnimations()) if (an.playState === 'running') { an.pause(); anims.add(an); }
    },
    resume() {
      if (at === null) return;
      off += rnow() - at; at = null;
      for (const c of ctxs) if (c.state !== 'closed' && c.__want) real(c).resume.call(c);
      for (const an of anims) an.play();
      anims.clear();
      const waiting = [...held];
      held.clear();
      for (const [id, cb] of waiting) arm(id, cb);
      for (const id of timers.keys()) armTimer(id);
    },
    look(dx, dy) {
      const el = locked || document.querySelector('canvas') || document.body;
      const r = el.getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      for (const type of ['pointermove', 'mousemove'])
        el.dispatchEvent(new (type[0] === 'p' ? PointerEvent : MouseEvent)(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, movementX: dx, movementY: dy }));
    },
    unlock() { document.exitPointerLock(); },
  };
})();
"""


class Session:
    def __init__(self, a):
        from browser import block_analytics, chrome, collect_errors
        from playwright.sync_api import sync_playwright
        self.out = pathlib.Path(a.out).resolve()
        self.out.mkdir(parents=True, exist_ok=True)
        self.pw = sync_playwright().start()
        self.cm = chrome(self.pw, args=["--force-color-profile=srgb", "--autoplay-policy=no-user-gesture-required"])
        self.browser = self.cm.__enter__()
        w, h = (int(v) for v in a.size.lower().split("x"))
        self.ctx = self.browser.new_context(viewport={"width": w, "height": h})
        block_analytics(self.ctx)
        self.ctx.add_init_script(INIT)
        self.page = self.ctx.new_page()
        self.errors = collect_errors(self.page)
        self.live, self.n, self.rec, self.stopping = a.live, 0, None, False
        self.page.goto(a.url, wait_until="load")
        self.page.wait_for_timeout(1500)
        self.freeze()

    # -- the clock
    def freeze(self):
        if not self.live:
            self._all("pause")

    def thaw(self):
        self._all("resume")

    def _all(self, what):
        for f in self.page.frames:
            try:
                f.evaluate(f"window.__play && window.__play.{what}()")
            except Exception:
                pass

    def until(self, t):
        """Wait until time.monotonic() is t, letting the page's events through."""
        left = t - time.monotonic()
        if left > 0:
            self.page.wait_for_timeout(left * 1000)

    # -- pictures
    def shot(self, name=None):
        self.n += 1
        path = self.out / f"{self.n:03d}{'-' + name if name else ''}.jpg"
        path.write_bytes(self.page.screenshot(type="jpeg", quality=82))
        return str(path)

    def burst(self, n, dt, name=None):
        from PIL import Image
        frames, times, t0 = [], [], time.monotonic()
        for i in range(n):
            self.until(t0 + i * dt)
            times.append(time.monotonic())
            frames.append(Image.open(io.BytesIO(self.page.screenshot(type="jpeg", quality=80))).convert("RGB"))
        cols = 3 if n > 4 else 2 if n > 1 else 1
        fw = 640
        fh = round(frames[0].height * fw / frames[0].width)
        sheet = Image.new("RGB", (cols * fw, -(-n // cols) * fh))
        for i, f in enumerate(frames):
            sheet.paste(f.resize((fw, fh), Image.LANCZOS), ((i % cols) * fw, (i // cols) * fh))
        self.n += 1
        path = self.out / f"{self.n:03d}{'-' + name if name else ''}-burst.jpg"
        sheet.save(path, quality=84)
        apart = (times[-1] - times[0]) / (n - 1) if n > 1 else 0
        return f"{path}  ({n} frames {apart:.2f} s apart, left to right, top to bottom)"

    # -- film: Chrome's own screencast, with the frozen waits cut out
    def rec_start(self, name):
        self.rec_stop()
        d = self.out / f"{name}.frames"
        d.mkdir(exist_ok=True)
        for old in d.iterdir():
            old.unlink()
        cdp = self.ctx.new_cdp_session(self.page)
        rec = self.rec = {"name": name, "dir": d, "cdp": cdp, "frames": [], "gone": 0.0, "since": None}

        def frame(ev):
            cdp.send("Page.screencastFrameAck", {"sessionId": ev["sessionId"]})
            if rec["since"] is not None:
                return
            p = d / f"{len(rec['frames']):06d}.jpg"
            p.write_bytes(base64.b64decode(ev["data"]))
            rec["frames"].append((p, time.time() - rec["gone"]))

        cdp.on("Page.screencastFrame", frame)
        cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 85, "everyNthFrame": 2})
        return f"recording {name}"

    def rec_stop(self):
        rec, self.rec = self.rec, None
        if not rec:
            return "not recording"
        rec["cdp"].send("Page.stopScreencast")
        fr = rec["frames"]
        if len(fr) < 2:
            return "no frames"
        lst = rec["dir"] / "list.txt"
        with open(lst, "w") as f:
            for (p, t), (_, t2) in zip(fr, fr[1:] + [(None, fr[-1][1] + 0.05)]):
                f.write(f"file {p.name}\nduration {max(t2 - t, 0.001):.4f}\n")
        mp4 = self.out / f"{rec['name']}.mp4"
        r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", lst.name, "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2",
                            "-c:v", "libx264", "-crf", "24", "-pix_fmt", "yuv420p", str(mp4)], capture_output=True, text=True, cwd=rec["dir"])
        if r.returncode:
            return "ffmpeg failed: " + r.stderr.strip()[-300:]
        for old in rec["dir"].iterdir():
            old.unlink()
        rec["dir"].rmdir()
        return f"{mp4}  ({fr[-1][1] - fr[0][1]:.1f} s, {len(fr)} frames)"

    # -- one call
    def run(self, script):
        out, pictured, c = [], False, ""
        cmds = [c.strip() for line in script.splitlines() for c in line.split(";") if c.strip()]
        if self.rec and self.rec["since"] is not None:
            self.rec["gone"] += time.time() - self.rec["since"]
            self.rec["since"] = None
        self.thaw()
        try:
            for c in cmds:
                if c == "stop":
                    self.stopping = True
                    out.append("stopped")
                    break
                r = self.one(c)
                if c.split()[0] in ("shot", "burst"):
                    pictured = True
                if r:
                    out.append(r)
        except Exception as e:
            out.append(f"error in «{c}»: {str(e).splitlines()[0] or type(e).__name__}  (the rest of the call was not run)")
        self.freeze()
        if self.rec and not self.live:
            self.rec["since"] = time.time()
        if not pictured and not self.stopping:
            out.append(self.shot())
        return "\n".join(out)

    def one(self, c):
        p, m, k = self.page, self.page.mouse, self.page.keyboard
        op, *a = c.split()
        if op == "goto":
            self.errors.clear()
            p.goto(a[0], wait_until="load")
            p.wait_for_timeout(1500)
        elif op == "wait":
            p.wait_for_timeout(float(a[0]) * 1000)
        elif op == "shot":
            return self.shot(a[0] if a else None)
        elif op == "burst":
            return self.burst(int(a[0]), float(a[1]), a[2] if len(a) > 2 else None)
        elif op == "text":
            return "\n".join(f.evaluate("document.body ? document.body.innerText : ''") for f in p.frames)[:4000] or "(no text)"
        elif op == "errors":
            return "\n".join(self.errors[-20:]) or "no errors"
        elif op == "fps":
            ms = (float(a[0]) if a else 2.0) * 1000
            n = p.evaluate("ms => new Promise(done => { let n = 0; const t0 = performance.now(); const f = () => { n++; const t = performance.now() - t0;"
                           " if (t < ms) requestAnimationFrame(f); else done(n * 1000 / t); }; requestAnimationFrame(f); })", ms)
            return f"{n:.0f} frames per second"
        elif op == "size":
            w, h = (int(v) for v in a[0].lower().split("x"))
            p.set_viewport_size({"width": w, "height": h})
        elif op == "key":
            for key in a:
                k.press(key, delay=60)
                if key == "Escape":         # a real Escape lets go of the pointer lock
                    p.evaluate("window.__play && window.__play.unlock()")
        elif op == "down":
            k.down(a[0])
        elif op == "up":
            k.up(a[0])
        elif op == "hold":
            keys, secs = a[0].split("+"), float(a[1])
            try:
                for key in keys:
                    k.down(key)
                p.wait_for_timeout(secs * 1000)
            finally:
                for key in reversed(keys):
                    k.up(key)
        elif op == "type":
            k.type(c.split(None, 1)[1], delay=40)
        elif op == "move":
            m.move(float(a[0]), float(a[1]), steps=8)
        elif op == "click":
            x, y, button = float(a[0]), float(a[1]), a[2] if len(a) > 2 else "left"
            m.move(x, y, steps=4)
            m.click(x, y, button=button, delay=60)
        elif op == "mdown":
            if len(a) >= 2 and a[0][0].isdigit():
                m.move(float(a[0]), float(a[1]), steps=4)
                a = a[2:]
            m.down(button=a[0] if a else "left")
        elif op == "mup":
            m.up(button=a[0] if a else "left")
        elif op == "drag":
            pts = [tuple(float(v) for v in t.split(",")) for t in a if "," in t]
            rest = [t for t in a if "," not in t]
            secs = next((float(t) for t in rest if t[0].isdigit()), 0.5)
            button = next((t for t in rest if t in ("left", "right", "middle")), "left")
            if len(pts) < 2:
                raise ValueError("drag needs at least two points, as X,Y X,Y")
            per = max(2, round(secs * 30 / (len(pts) - 1)))
            path = [(x0 + (x1 - x0) * i / per, y0 + (y1 - y0) * i / per) for (x0, y0), (x1, y1) in zip(pts, pts[1:]) for i in range(1, per + 1)]
            m.move(*pts[0], steps=4)
            m.down(button=button)
            try:
                t0 = time.monotonic()
                for i, xy in enumerate(path, 1):
                    m.move(*xy)
                    self.until(t0 + secs * i / len(path))
            finally:
                m.up(button=button)
        elif op == "wheel":
            dy = float(a[0])
            if len(a) > 2:
                m.move(float(a[1]), float(a[2]))
            m.wheel(0, dy)
        elif op == "look":
            dx, dy, secs = float(a[0]), float(a[1]), float(a[2]) if len(a) > 2 else 0.3
            n, sx, sy, t0 = max(1, round(secs * 30)), 0, 0, time.monotonic()
            for i in range(1, n + 1):       # whole pixels, as a mouse gives them: the page sees exactly dx, dy in sum
                ix, iy = round(dx * i / n) - sx, round(dy * i / n) - sy
                sx, sy = sx + ix, sy + iy
                if ix or iy:
                    p.evaluate(f"window.__play.look({ix}, {iy})")
                self.until(t0 + secs * i / n)
        elif op == "rec":
            return self.rec_start(a[0])
        elif op == "recstop":
            return self.rec_stop()
        elif op == "live":
            self.live = a[0] == "on"
        else:
            return f"unknown command «{op}»: see python tools/play.py --help"

    def close(self):
        try:
            self.rec_stop()
        finally:
            try:
                self.cm.__exit__(None, None, None)
            finally:
                self.pw.stop()


def serve(a):
    class H(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            body = s.run(self.rfile.read(int(self.headers.get("content-length", 0))).decode())
            try:
                self.send_response(200)
                self.end_headers()
                self.wfile.write(body.encode())
            except OSError:
                pass                                # the one who asked has gone; the game goes on

        def log_message(self, *_):
            pass

    try:
        srv = http.server.HTTPServer(("127.0.0.1", a.port), H)      # before Chrome: a taken port costs nothing
    except OSError as e:
        sys.exit(f"port {a.port} is taken ({e}): another game is being played there. Use --port with another number, for serve and for every call.")
    s = Session(a)
    print(f"playing {a.url} on port {a.port}; first picture: {s.shot('start')}", flush=True)
    try:
        while not s.stopping:
            srv.handle_request()
    finally:
        srv.server_close()
        s.close()


def main():
    if len(sys.argv) > 1 and sys.argv[1] == "serve":
        ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
        ap.add_argument("serve")
        ap.add_argument("url")
        ap.add_argument("--out", default="play-out", help="where the pictures and films go")
        ap.add_argument("--size", default="1440x900")
        ap.add_argument("--port", type=int, default=8791)
        ap.add_argument("--live", action="store_true", help="do not freeze the page between calls")
        return serve(ap.parse_args())
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("script", help='commands, e.g. "hold w 1; shot"')
    ap.add_argument("--port", type=int, default=8791)
    a = ap.parse_args()
    try:
        print(urllib.request.urlopen(urllib.request.Request(f"http://127.0.0.1:{a.port}/", data=a.script.encode()), timeout=600).read().decode())
    except OSError as e:
        sys.exit(f"no game is being played on port {a.port} (start one with `python tools/play.py serve URL &`): {e}")


if __name__ == "__main__":
    main()
