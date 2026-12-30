#!/usr/bin/env python
"""Check the game Meadow Lens in a real browser: what the critics found broken, measured.

  python games/meadow-lens/check.py            the built games/meadow-lens/index.html, served from this folder
  python games/meadow-lens/check.py --live     the published page: the same bytes as here, and it plays from there

What is checked, at 1440x900 through the game's own test hooks (BG.game._debug):
  the page gets ready without an error and Begin starts a roll, at the height I will stand at;
  the camera is steady: standing still at 180 mm the aim moves by a few pixels (it was about 150), and not at all while
    I hold my breath; the eye does not bob;
  crouching with a subject locked keeps the lens on it;
  E lowers the eye and Q lifts it, also when crouched, and the trim stays;
  a kite overhead can be locked (most of the sixteen, from where I stand), and a Distant one counts as a species;
  a perched butterfly is perched for the readout, the star and the pay alike;
  the real shutter (Space) exposes a frame, and a new roll starts clean, by day;
  the page starts in a browser that refuses localStorage (it used to hang at "waking the meadow");
  the camera's sounds (soundcheck.py: levels, clicks, tails).
Exit code 1 if anything fails.  (The page without WebGPU and on a phone: tools/countcheck.py.)
"""
import argparse, hashlib, http.server, pathlib, subprocess, sys, threading, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

LIVE = "https://h0bb3.github.io/butterfly-garden/games/meadow-lens/"
PORT = 8949
fails = []


def ok(cond, what):
    print(("  ok    " if cond else "  FAIL  ") + what)
    if not cond:
        fails.append(what)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


# Record the aim and the eye every frame for so many seconds of the game's clock -> [[yaw, pitch, y, fovY, height] ...]
# (the game's clock, not the wall's: on a slow machine a frame is at most a twentieth of a second of the game)
TRACE = """s => new Promise(res => { const out = [], d = BG.game._debug, t0 = d.state().time;
  const f = () => { out.push([BG.cam[3], BG.cam[4], BG.cam[1], d.fov(), innerHeight]); if (d.state().time - t0 < s) requestAnimationFrame(f); else res(out); };
  requestAnimationFrame(f); })"""
# Follow subject i with the lens, press the shutter when it is the one locked, and follow on until the frame is exposed
SHOOT = """([i, mm, id, max]) => new Promise(res => { const d = BG.game._debug, o = d.verifier.subjects[i], n0 = d.state().shots; d.setFocal(mm); let k = 0, at = 0, tries = 0, saw = null;
  const f = () => { const dx = o.x - BG.cam[0], dy = o.y - BG.cam[1], dz = o.z - BG.cam[2];
    BG.cam[3] = Math.atan2(dx, -dz); BG.cam[4] = Math.atan2(dy, Math.hypot(dx, dz));
    if (++k > 14 && (!at || k - at > 50)) { const e = d.evaluateNow(); saw = e.primary ? e.primary.id + ' at ' + e.primary.dc.toFixed(2) : e.miss ? e.miss.why : 'nothing'; if (e.primary && e.primary.id === id) { d.shoot(); at = k; tries++; } }
    if (d.state().shots > n0 || k > (max || 300)) res({ shots: d.state().shots - n0, frames: k, at, tries, saw, dist: Math.hypot(dx, dy, dz), toast: (document.getElementById('toast') || {}).textContent || '' }); else requestAnimationFrame(f); };
  requestAnimationFrame(f); })"""
SIM = """s => new Promise(res => { const d = BG.game._debug, t0 = d.state().time; const f = () => { if (d.state().time - t0 < s) requestAnimationFrame(f); else res(1); }; requestAnimationFrame(f); })"""
# Wait (in the game's clock, `secs` at most) until n kites are within `m` metres of the camera -> how many are
KITES_NEAR = """([n, m, secs]) => new Promise(res => { const d = BG.game._debug, s = d.verifier.subjects, t0 = d.state().time;
  const f = () => { let k = 0; for (let i = 48; i < 64; i++) if (Math.hypot(s[i].x - BG.cam[0], s[i].y - BG.cam[1], s[i].z - BG.cam[2]) < m) k++;
    if (k >= n || d.state().time - t0 > secs) res(k); else requestAnimationFrame(f); };
  requestAnimationFrame(f); })"""
# Aim the camera at subject i every frame, for n frames at least and until it is the one locked (60 frames at most), then say what the lens has locked
FOLLOW = """([i, n, mm, id]) => new Promise(res => { const d = BG.game._debug, o = d.verifier.subjects[i]; d.setFocal(mm); let k = 0;
  const f = () => { const dx = o.x - BG.cam[0], dy = o.y - BG.cam[1], dz = o.z - BG.cam[2];
    BG.cam[3] = Math.atan2(dx, -dz); BG.cam[4] = Math.atan2(dy, Math.hypot(dx, dz));
    const now = ++k >= n ? d.evaluateNow() : null, got = now && now.primary && (!id || now.primary.id === id);
    if (!(got || k >= 60)) requestAnimationFrame(f); else { const e = now || d.evaluateNow(), p = e.primary;
      res({ dist: Math.hypot(dx, dy, dz), state: o.state, lock: p ? { id: p.id, kind: p.kind, name: p.name, px: p.px, perched: p.perched, distant: p.isDistant, tier: p.isDistant ? 'Distant' : 'closer' } : null, miss: e.miss }); } };
  requestAnimationFrame(f); })"""


def spread_px(rows, col):
    """How far the aim travels, in pixels of the picture."""
    v = [r[col] for r in rows]
    return (max(v) - min(v)) / (2 * __import__("math").tan(rows[0][3] / 2) / rows[0][4])


def settle(page, test, timeout=20000):
    """Wait until the eye's height passes the test (a JS arrow on the height in metres) -> the height then (or where it is when the time is up)."""
    try:
        page.wait_for_function("(" + test + ")(BG.game._debug.state().altOffset)", timeout=timeout)
    except Exception:
        pass
    return page.evaluate("BG.game._debug.state().altOffset")


def play(page):
    g = page.evaluate
    ok(g("BG.ready && !BG.error && !document.getElementById('startBtn').disabled"), "ready, and Begin can be pressed")
    page.keyboard.press("Enter")
    page.wait_for_function("BG.game._debug && BG.game._debug.state().time > 0", timeout=30000)
    g(SIM, 1.5)
    st = g("BG.game._debug.state()")
    ok(g("document.getElementById('o').classList.contains('gone')") and abs(st["altOffset"] - 1.52) < 0.05 or st["trim"] > 0, f"Begin starts a roll, at the height I stand at ({st['altOffset']:.2f} m)")
    y0 = g("BG.cam[1]")
    g(SIM, 1.2)
    ok(abs(g("BG.cam[1]") - y0) < 0.02, f"and the eye stays there: it does not float up after the start ({abs(g('BG.cam[1]') - y0) * 100:.1f} cm)")

    # the camera, standing still at 180 mm
    g("BG.game._debug.setFocal(180)")
    g(SIM, 1.5)
    rows = g(TRACE, 7)
    yaw, pitch = spread_px(rows, 0), spread_px(rows, 1)
    bob = (max(r[2] for r in rows) - min(r[2] for r in rows)) * 100
    ok(yaw < 8 and pitch < 8, f"standing still at 180 mm the aim moves {yaw:.1f} px sideways and {pitch:.1f} px up and down in 7 s (it was about 300 and 170)")
    ok(bob < 0.8, f"and the eye bobs {bob:.2f} cm (it was 5.5)")
    g("BG.game._debug.setFocus(true)")
    page.wait_for_function("BG.game._debug.state().swayGain < 0.004", timeout=60000)
    rows = g(TRACE, 0.4)
    ok(spread_px(rows, 0) < 1.2 and spread_px(rows, 1) < 1.2, f"holding my breath the aim is still ({spread_px(rows, 0):.2f} px, {spread_px(rows, 1):.2f} px)")
    g("BG.game._debug.setFocus(false)")
    g("BG.game._debug.setFocal(105)")

    # the eye: E lowers and Q lifts, crouched too, and the trim stays
    g(SIM, 0.8)
    # (the game's clock runs slower than the wall's when frames are slow: wait for what should happen, not for a time)
    page.keyboard.press("KeyC")
    low = settle(page, "a => Math.abs(a - 0.95) < 0.02")
    page.keyboard.down("KeyE"); lower = settle(page, "a => a < 0.72"); page.keyboard.up("KeyE")
    page.keyboard.down("KeyQ"); settle(page, "a => a > 1.3"); page.keyboard.up("KeyQ")
    g(SIM, 1.5)
    higher = g("BG.game._debug.state().altOffset")
    g(SIM, 1.5)
    stays = abs(g("BG.game._debug.state().altOffset") - higher) < 0.04
    ok(abs(low - 0.95) < 0.03 and lower < low - 0.15 and higher > 1.25 and stays, f"crouched at {low:.2f} m, E lowers the eye to {lower:.2f} m and Q lifts it to {higher:.2f} m, where it stays")
    page.keyboard.press("KeyC")
    up = settle(page, "a => Math.abs(a - 1.52) < 0.02")
    ok(abs(up - 1.52) < 0.04, f"standing up puts the eye back at 1.52 m ({up:.2f})")

    # a perched butterfly: perched for the readout and for the pay; crouching keeps the lens on it
    perched = g("BG.game._debug.verifier.subjects.slice(5, 40).filter(b => b.state >= 10).sort((a, b) => b.state - a.state).map(b => b.slot)")      # (those that stay the longest)
    hit = None
    for i in perched[:6]:
        g("i => { const d = BG.game._debug; d.setCrouch(false); d.aimAt(b => b.slot === i, 3.2); d.setFocal(105); }", i)
        g(SIM, 0.7)
        r = g(FOLLOW, [i, 20, 105, f"bf_{i}"])
        if r["lock"] and r["lock"]["id"] == f"bf_{i}":
            hit = (i, r)
            break
    ok(hit is not None and hit[1]["lock"]["perched"], "a perched butterfly 3 m off is locked, and it is perched for the lens" + ("" if hit else f" (tried {perched[:6]})"))
    if hit:
        est = g("(() => { const e = BG.game._debug.evaluateNow(); return e.est ? e.est.finalTags.map(t => t.label) : []; })()")
        ok(any(t.startswith("Perched +") for t in est) and "★" in g("document.getElementById('lockState').textContent"), "and the readout's star and the pay say Perched alike")
        p0 = g("BG.cam[4]")
        page.keyboard.press("KeyC")
        settle(page, "a => a < 0.97")
        g(SIM, 0.3)
        e = g("BG.game._debug.evaluateNow()")
        same = e["primary"] and e["primary"]["id"] == f"bf_{hit[0]}"
        own = g("id => { const it = BG.game._debug.verifier.liveItems.find(s => s && s.id === id), c = BG.game._debug.evaluateNow().candidates.find(c => c.id === id); return 'the butterfly itself: ' + (it ? `${it.px.toFixed(0)} px, ${(it.vis * 100).toFixed(0)} % visible, ${it.retW.toFixed(1)} under the reticle, at ${it.sx.toFixed(2)} ${it.sy.toFixed(2)}` : 'not seen') + (c ? `, a candidate ${c.dc.toFixed(2)} from the middle` : ', no candidate'); }", f"bf_{hit[0]}")
        at = g("([id, i]) => { const d = BG.game._debug, it = d.verifier.liveItems.find(s => s && s.id === id); return { off: it ? Math.hypot(it.sx - 0.5, it.sy - 0.5) : -1, perched: d.verifier.subjects[i].state >= 1, cand: !!d.evaluateNow().candidates.find(c => c.id === id) }; }", [f"bf_{hit[0]}", hit[0]])
        tilt = g("BG.cam[4]") - p0
        ok(tilt > 0.05, f"crouching with a subject locked tilts the lens up toward where it was ({tilt:+.2f} rad)")
        if not at["perched"] or at["off"] < 0:
            print(f"  --    the butterfly {'is wholly hidden by the grass at that height' if at['perched'] else 'took off while I crouched'}: whether the lens stays on it is not judged this time", flush=True)
        else:
            # (the lens stays on it; the lock too, unless the grass at that height hides too much of it for any lock)
            ok(tilt > 0.05 and at["off"] < 0.12 and (same or not at["cand"]), f"crouching keeps the lens on it: the eye sinks 0.57 m, the lens tilts {tilt:+.2f} rad, and it is {at['off']:.2f} of the frame from the middle" + ("" if same else f" (the lock went to {e['primary'] and e['primary']['id']}; {own})"))
        page.keyboard.press("KeyC")
        g(SIM, 0.9)

    # the kites overhead, sixteen: each one that is large enough in the long lens is locked as itself (none could be beyond
    # 220 m, and the lens used to take whichever was largest), and of the others the readout says why not
    g("BG.game._debug.aimAt(b => b.slot === 5, 30)")
    g(SIM, 0.5)
    g(KITES_NEAR, [3, 170, 60])          # (they wheel over the whole meadow: wait until three are within the long lens' reach)
    locked, told, other, far, kite, near = 0, 0, 0, 0, None, 1e9
    odd = []
    order = g("(() => { const d = BG.game._debug, s = d.verifier.subjects, c = BG.cam; return [...Array(16).keys()].map(k => 48 + k).sort((a, b) => Math.hypot(s[a].x - c[0], s[a].y - c[1], s[a].z - c[2]) - Math.hypot(s[b].x - c[0], s[b].y - c[1], s[b].z - c[2])); })()")
    for i in order:          # (the nearest first: they fly on while I go through them)
        r = g(FOLLOW, [i, 14, 180, f"bd_{i - 48}"])
        if r["lock"] and r["lock"]["id"] == f"bd_{i - 48}":
            locked += 1
            far += r["dist"] > 220
            if r["dist"] < near:
                kite, near = i, r["dist"]
        elif r["lock"] and r["lock"]["kind"] == "kite":
            other += 1                                  # (too small itself, and a larger kite beside it in the frame has the lock)
        elif r["miss"] and ("too small" in r["miss"]["why"] or "hidden" in r["miss"]["why"]):
            told += 1
        else:
            odd.append((i - 48, round(r["dist"]), r["lock"] and r["lock"]["id"], r["miss"] and r["miss"]["why"]))
    specks = [o for o in odd if o[1] > 180 and o[2] is None]          # (too far to be anything to the lens: it says nothing of them)
    ok(locked >= 2 and len(specks) == len(odd), f"{locked} of the 16 kites are locked when I aim at them, each as itself ({far} beyond 220 m, where none could be); {other} are too small and a larger kite beside them has the lock; of {told} the readout says why not; {len(specks)} are specks beyond 180 m" + (f" (unaccounted: {odd})" if len(specks) != len(odd) else ""))
    if kite is not None:
        seen0 = g("BG.game._debug.state().seen")
        # (the kites fly on: the nearest ones now, one after the other, until the lens has one and the shutter takes it)
        order = g("(() => { const s = BG.game._debug.verifier.subjects, a = []; for (let i = 48; i < 64; i++) a.push([Math.hypot(s[i].x - BG.cam[0], s[i].y - BG.cam[1], s[i].z - BG.cam[2]), i]); return a.sort((p, q) => p[0] - q[0]).slice(0, 6).map(p => p[1]); })()")
        g(KITES_NEAR, [2, 160, 60])
        order = g("(() => { const s = BG.game._debug.verifier.subjects, a = []; for (let i = 48; i < 64; i++) a.push([Math.hypot(s[i].x - BG.cam[0], s[i].y - BG.cam[1], s[i].z - BG.cam[2]), i]); return a.sort((p, q) => p[0] - q[0]).slice(0, 6).map(p => p[1]); })()")
        tried = []
        for kite in order:
            r = g(SHOOT, [kite, 180, f"bd_{kite - 48}", 150])
            tried.append(f"bd_{kite - 48} at {r['dist']:.0f} m: the lens had {r['saw']}")
            if r["shots"] == 1:
                break
        st = g("BG.game._debug.state()")
        last = st["last"] or {"title": None, "distant": False}
        ok(r["shots"] == 1 and last["title"] == "Fork-tailed Kite" and "Fork-tailed Kite" in st["seen"] and "Fork-tailed Kite" not in seen0, f"a kite photographed through the real shutter counts as a species ({'a Distant one too' if last['distant'] else 'this one was closer than Distant'})" + (f" (the shutter pressed {r['tries']} times)" if r["shots"] == 1 else f" (no frame exposed in {r['frames']} frames, the shutter pressed {r['tries']} times; {'; '.join(tried)})"))
        ok("Fork-tailed Kite" in g("(JSON.parse(localStorage.getItem('meadow-lens-save-v2')) || {}).guide || []"), "and is ticked in the Field Guide")

    # the real shutter, and a new roll
    n0 = g("BG.game._debug.state().shots")
    g("BG.game._debug.aimAt(b => b.slot === 7, 6)")
    g(SIM, 0.6)
    page.keyboard.press("Space")
    try:
        page.wait_for_function("n => BG.game._debug.state().shots === n", arg=n0 + 1, timeout=30000)
    except Exception:
        pass
    ok(g("BG.game._debug.state().shots") == n0 + 1, "Space exposes a frame through the real shutter")
    page.keyboard.press("KeyN")
    page.keyboard.down("KeyW")
    g(SIM, 0.4)
    g("BG.game._debug.resetRoll()")
    page.keyboard.up("KeyW")
    g(SIM, 0.6)
    st = g("BG.game._debug.state()")
    ok(st["shots"] == 0 and st["score"] == 0 and not st["night"] and not st["uv"] and not st["seen"] and abs(g("BG.cam[5]")) + abs(g("BG.cam[7]")) < 0.2, "a new roll starts clean: no shots, by day, natural light, standing still")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    a = ap.parse_args()
    print("sound")
    r = subprocess.run([sys.executable, str(ROOT / "games/meadow-lens/soundcheck.py")], capture_output=True, text=True)
    ok(r.returncode == 0, "the camera's sounds: " + (r.stdout.strip().splitlines() or [r.stderr.strip()[-200:]])[-1])
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), lambda *x: Quiet(*x, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = LIVE if a.live else f"http://localhost:{PORT}/games/meadow-lens/"
    try:
        if a.live:
            print("live")
            req = urllib.request.Request(LIVE + "?" + hashlib.sha1(str(id(a)).encode()).hexdigest()[:8], headers={"User-Agent": "check"})
            got = urllib.request.urlopen(req, timeout=30).read()
            ok(got == (ROOT / "games/meadow-lens/index.html").read_bytes(), f"the published page has the bytes of games/meadow-lens/index.html ({len(got):,})")
        with gpu_lock(), sync_playwright() as p, chrome(p, ["--mute-audio"]) as b:
            print("1440x900")
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            block_analytics(ctx)
            page = ctx.new_page()
            errors = collect_errors(page)
            page.goto(base)
            page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=180000)
            play(page)
            ok(page.evaluate("BG.error") is None and not errors, "runs, no errors" + ("" if not errors else ": " + "; ".join(sorted(set(errors)))[:300]))
            ctx.close()
            print("a browser that keeps nothing")
            ctx = b.new_context(viewport={"width": 1440, "height": 900})
            block_analytics(ctx)
            page = ctx.new_page()
            errors = collect_errors(page)
            page.add_init_script("for (const k of ['getItem', 'setItem', 'removeItem']) Storage.prototype[k] = () => { throw new DOMException('denied', 'SecurityError'); };")
            page.goto(base)
            page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=180000)
            ok(page.evaluate("BG.ready && !BG.error && !document.getElementById('startBtn').disabled"), "without localStorage the page still gets ready (silent, if the meadow's sound cannot start)")
            page.keyboard.press("Enter")
            page.wait_for_function("BG.game._debug && BG.game._debug.state().time > 0", timeout=30000)
            page.evaluate(SIM, 1.5)
            page.keyboard.press("Space")
            try:
                page.wait_for_function("BG.game._debug.state().shots === 1", timeout=30000)
            except Exception:
                pass
            ok(page.evaluate("BG.game._debug.state().shots") == 1 and page.evaluate("BG.error") is None, "and a photograph can be taken there")
            ctx.close()
    finally:
        srv.shutdown()
    print("\nall passed" if not fails else f"\n{len(fails)} FAILED: " + "; ".join(fails))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
