#!/usr/bin/env python
"""Check the game Glimmer: its puzzle logic, and the page played from the title to dawn and into a second night.

  python games/glimmer/check.py            the built games/glimmer/index.html, served from this folder
  python games/glimmer/check.py --live     the published page: the same bytes as here, and it plays from there

What is checked: logic.test.mjs (3000 nights); at 1440x900 and 390x844 the page gets ready without an error, shows the
title, starts on Enter; a night is played through the page's own state (window.BG.game): a pair is watched and lands in
the notebook, three wrong answers make a firefly fly off, right answers make the others follow, the old one answers and
the result is shown with its score; Enter starts another night with everything reset; an answer begun for one firefly
is not counted against another; a call of my own flashed at a pair is answered and written down; a pair looked at
from too far off is said to be; the volume keys; flying low and fast the camera is not thrown about by the ground;
the second and third nights (the old one's own tongue, the green ones' new one); the sounds (soundcheck.py);
without WebGPU (plain http on a host that is not localhost) and on a phone the page
says so and links back to the meadow.  Exit code 1 if anything fails.
"""
import argparse, hashlib, http.server, json, pathlib, subprocess, sys, threading, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import BLOCK, block_analytics, chrome  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

LIVE = "https://h0bb3.github.io/butterfly-garden/games/glimmer/"
PORT = 8947
fails = []


def ok(cond, what):
    print(("  ok    " if cond else "  FAIL  ") + what)
    if not cond:
        fails.append(what)


class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


def start(page, url, errors):
    page.on("pageerror", lambda e: errors.append(str(e)))
    # (the page's GoatCounter is blocked here: that its script does not load is no error of the game)
    page.on("console", lambda m: m.type == "error" and not any(x in m.location.get("url", "") for x in BLOCK) and errors.append(m.text))
    page.goto(url)
    page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)


def wait(page, s):
    """Let the engine's clock run s seconds (it stands still when the tab draws no frames)."""
    page.wait_for_function("t => BG.game.tick() >= t", arg=page.evaluate("BG.game.tick()") + s, timeout=120000)


def beside(page, i, dx=3.5):
    page.evaluate("""([i, dx]) => { const g = BG.game; BG.cam[0] = g.POS[i * 3] - dx; BG.cam[2] = g.POS[i * 3 + 2]; BG.cam[1] = g.POS[i * 3 + 1] + 0.3; BG.cam[3] = Math.PI / 2; BG.cam[4] = 0; }""", [i, dx])


def answer(page, i, wrong=False, leave=None):
    beside(page, i)
    wait(page, 1.0)
    bits, n = page.evaluate("i => BG.game.answer(i)", i)
    if wrong:
        bits ^= 1
    for k in range(n):
        page.keyboard.press("KeyK" if (bits >> k) & 1 else "KeyJ")
        wait(page, 0.2)
        if leave is not None and k == 0:
            beside(page, leave)
    wait(page, 2.4)


def low_flight(page):
    """Fly 5 s at full speed with the nose down, away from the oak -> the largest vertical acceleration of the camera (m/s²)."""
    page.evaluate("(() => { const r = Math.hypot(BG.cam[0], BG.cam[2]) || 1; BG.cam[0] = 30 * BG.cam[0] / r; BG.cam[2] = 30 * BG.cam[2] / r; BG.cam[1] += 6; BG.cam[3] = Math.atan2(-BG.cam[2], -BG.cam[0]) + Math.PI / 2 + 0.9; BG.cam[4] = -0.5; })()")
    page.evaluate("window.lowTrace = []; (function f() { lowTrace.push(BG.game.tick(), BG.cam[1]); if (lowTrace.length < 4000 && !window.lowStop) requestAnimationFrame(f); })()")
    page.keyboard.down("Shift")
    page.keyboard.down("KeyW")
    wait(page, 5)
    page.keyboard.up("KeyW")
    page.keyboard.up("Shift")
    tr = page.evaluate("(window.lowStop = 1, lowTrace)")
    pts = [(tr[i], tr[i + 1]) for i in range(0, len(tr), 2)]
    pts = [p for k, p in enumerate(pts) if k == 0 or p[0] > pts[k - 1][0] + 1e-4]
    if len(pts) < 30:
        return 999.0                                # (too few frames to say anything)
    worst = 0.0
    for a, b, c in zip(pts, pts[1:], pts[2:]):
        v1, v2 = (b[1] - a[1]) / (b[0] - a[0]), (c[1] - b[1]) / (c[0] - b[0])
        worst = max(worst, abs(v2 - v1) / ((c[0] - a[0]) / 2))
    return worst


def play(page, name):
    g = lambda js: page.evaluate(js)  # noqa: E731
    ok(g("document.getElementById('menu').style.display !== 'none' && /Glimmer/.test(document.getElementById('menuin').textContent)"), f"{name}: the title is shown, with how to play")
    page.keyboard.press("Enter")
    wait(page, 0.5)
    ok(g("BG.game.GS[0] === 1 && document.getElementById('menu').style.display === 'none'"), f"{name}: Enter starts the night")
    # a pause: nothing moves, the night's clock stands still, an answer I had begun waits with me
    wait(page, 1.2)
    page.keyboard.down("KeyW")
    wait(page, 0.6)
    page.keyboard.press("KeyJ")
    wait(page, 0.2)
    page.keyboard.press("KeyP")
    wait(page, 0.3)
    snap = "JSON.stringify([BG.game.GT[7], BG.game.GS[6], BG.game.GS[2], BG.game.LOG.length, BG.game.GS[4], [...BG.cam].slice(0, 5)])"
    c0 = g(snap)
    wait(page, 4)
    ok("Paused" in g("document.getElementById('menuin').textContent") and g(snap) == c0 and g("BG.game.GS[6]") == 1, f"{name}: P pauses: I stand still, the clock too, and the answer I had begun waits")
    page.keyboard.up("KeyW")
    page.keyboard.press("KeyP")
    wait(page, 0.5)
    ok(g("document.getElementById('menu').style.display === 'none'") and g("BG.game.GS[6]") == 1, f"{name}: P again, and the night goes on where it was")
    wait(page, 1.5)
    ok(g("BG.game.GS[6]") == 0 and g("BG.game.GS[2]") == 0, f"{name}: the flash nobody saw is not a wrong answer")
    role = g("[...BG.game.ROLE]")
    lonely = [i for i, r in enumerate(role) if r == 2]
    callers = [i for i, r in enumerate(role) if r == 0]
    elder = role.index(4)
    # watch the green pair from four metres
    page.evaluate("i => { const g = BG.game; BG.cam[0] = g.POS[i * 3]; BG.cam[2] = g.POS[i * 3 + 2] + 4; BG.cam[1] = g.POS[i * 3 + 1] + 0.3; BG.cam[3] = 0; BG.cam[4] = 0; }", callers[0] + 1)
    wait(page, 9)
    ok(g("BG.game.LOG.some(e => e[0] === 0 && e[5] === 0)"), f"{name}: a pair that is watched lands in the notebook")
    # a call of my own, flashed at the pair: the one that answers answers it by the pair's tongue, and the notebook has it
    asked = g("(() => { const g = BG.game; for (let b = 0; b < 8; b++) { let free = true; for (let i = 0; i < g.ROLE.length; i++) if (g.ROLE[i] === 2 && g.SPC[i] === 0 && g.CL[i] === 3 && g.CB[i] === b) free = false; if (free) return b; } return 0; })()")
    for k in range(3):
        page.keyboard.press("KeyK" if (asked >> k) & 1 else "KeyJ")
        wait(page, 0.25)
    wait(page, 9)
    want = page.evaluate("b => { const g = BG.game; g.rule(g.RULE[0], b, 3); return [g.R2[0], g.R2[1]]; }", asked)
    got = g("BG.game.LOG.filter(e => e[5] === 3).map(e => [e[0], e[1], e[2], e[3], e[4]])")
    ok(got == [[0, asked, 3] + want], f"{name}: a call of my own, flashed at the pair, is answered in its tongue and written down ({got})")
    ok("you asked" in g("document.getElementById('book').textContent"), f"{name}: the notebook shows it as mine")
    one = g("BG.game.LOG.length")
    page.keyboard.press("KeyJ")
    wait(page, 3.5)
    ok(g("BG.game.LOG.length") == one and "no call" in g("document.getElementById('top').textContent"), f"{name}: one flash is no call, and the game says so")
    # from 24 m, looking straight at a pair I have not read: the box says it is too far off
    far = page.evaluate("""i => { const g = BG.game, x = g.HOME[i * 3], y = g.HOME[i * 3 + 1], z = g.HOME[i * 3 + 2];
      for (let k = 0; k < 16; k++) { const a = k * Math.PI / 8, cx = x + 24 * Math.sin(a), cz = z + 24 * Math.cos(a); let free = true;
        for (let o = 0; o < g.ROLE.length; o++) { const d = Math.hypot(g.HOME[o * 3] - cx, g.HOME[o * 3 + 2] - cz); if ((g.ROLE[o] === 0 && d < 17) || (g.ROLE[o] === 2 && d < 13) || (g.ROLE[o] === 4 && d < 20)) free = false; }
        if (free) { BG.cam[0] = cx; BG.cam[2] = cz; BG.cam[1] = y + 0.3; BG.cam[3] = Math.atan2(x - cx, cz - z); BG.cam[4] = 0; BG.cam[5] = BG.cam[6] = BG.cam[7] = 0; return k; } }
      return -1; }""", callers[1])
    wait(page, 1.2)
    seen = g("[BG.game.GS[29], BG.game.GS[19], BG.game.GS[26], [...BG.game.NW]]")
    ok(far >= 0 and seen[0] == g(f"BG.game.SPC[{callers[1]}]") + 1 and "too far off" in g("document.getElementById('book').textContent") and "too far off" in g("document.getElementById('lcall').textContent"), f"{name}: a pair looked at from 24 m is said to be too far off to read, in the box and in the notebook" + ("" if far >= 0 and seen[0] else f" (place {far}, state {seen})"))
    # the volume keys
    page.keyboard.press("Minus")
    wait(page, 0.3)
    ok(g("localStorage.getItem('glimmer.vol')") == "0.75" and "75" in g("document.getElementById('top').textContent"), f"{name}: - turns the sound down a step, and it is kept")
    page.keyboard.press("Equal")
    wait(page, 0.3)
    ok(g("localStorage.getItem('glimmer.vol')") == "1", f"{name}: + turns it up again")
    # flying low and fast over the meadow: the camera rides the ground, it is not thrown about by it
    acc = low_flight(page)
    ok(acc < 60, f"{name}: skimming the grass at full speed, the camera's up-and-down is at most {acc:.0f} m/s² (it was over 300: the ground threw it)")
    # from 50 m above, nothing is read
    n0 = g("BG.game.LOG.length")
    page.evaluate("i => { const g = BG.game; BG.cam[0] = g.POS[i * 3]; BG.cam[2] = g.POS[i * 3 + 2] + 4; BG.cam[1] = g.POS[i * 3 + 1] + 50; BG.cam[3] = 0; BG.cam[4] = 0; }", callers[1] + 1)
    wait(page, 9)
    ok(g("BG.game.LOG.length") == n0, f"{name}: a pair far below is not read")
    # an answer begun for one and ended beside another counts against neither
    answer(page, lonely[1], leave=lonely[3])
    ok(g("BG.game.GS[2]") == 0 and g("BG.game.GS[1]") == 0, f"{name}: an answer I fly away from is not counted against another firefly")
    for _ in range(3):
        answer(page, lonely[0], wrong=True)
    ok(g(f"BG.game.ROLE[{lonely[0]}]") == 5 and g("BG.game.GS[2]") == 3, f"{name}: three wrong answers and it flies off")
    for i in lonely[1:]:
        answer(page, i)
    ok(g("BG.game.GS[1]") == len(lonely) - 1, f"{name}: right answers make the others follow ({g('BG.game.GS[1]')} of {len(lonely)})")
    wait(page, 3)
    for _ in range(3):
        answer(page, elder)
    ok(g("BG.game.GS[13]") == 1, f"{name}: the old one answers after its three calls")
    wait(page, 6.5)
    text = g("document.getElementById('menuin').textContent")
    ok("Dawn" in text and "points" in text and "another night" in text, f"{name}: the result is shown, with points and a way on")
    ok(g("JSON.parse(localStorage.getItem('glimmer.best')).score > 0"), f"{name}: the best night is kept")
    page.keyboard.press("Enter")
    wait(page, 1.2)
    ok(g("BG.game.GS[0] === 1 && BG.game.GS[1] === 0 && BG.game.GS[2] === 0 && BG.game.LOG.length === 0 && BG.game.GS[16] === 1 && document.getElementById('clk').textContent < '0:03'"), f"{name}: Enter starts another night, with everything reset")
    ok(g("[...BG.game.ROLE].filter(r => r === 2).length") == len(lonely), f"{name}: all of them call alone again")
    # the second night: the old one ends in a tongue of its own; the third: the green ones have changed theirs
    for night in (2, 3):
        back = "(i => { const g = BG.game; BG.cam[0] = g.POS[i * 3] + 3.5; BG.cam[2] = g.POS[i * 3 + 2]; BG.cam[1] = g.POS[i * 3 + 1] + 0.3; BG.cam[3] = Math.PI / 2; BG.cam[4] = 1.4; })"   # beside it, looking up at the sky
        page.evaluate(back, lonely[0])
        wait(page, 1.0)
        page.keyboard.press("KeyJ")
        wait(page, 2.0)
        ok(g("BG.game.GS[2]") == 0 and "Turn to it" in g("document.getElementById('top').textContent"), f"{name}: night {night}: a flash with my back to it is not an answer")
        for i in lonely:
            answer(page, i)
        ok(g("BG.game.GS[1]") == len(lonely) and g("BG.game.GS[22]") == (3 if night == 2 else 4), f"{name}: night {night}: all follow, every tongue worked out unseen ({g('BG.game.GS[22]')})")
        wait(page, 3)
        for _ in range(3):
            answer(page, elder)
        ok(g("BG.game.GS[5]") == 0 and g("BG.game.GS[4]") == 3 and g("BG.game.SPC[%d]" % elder) == 4, f"{name}: night {night}: after three calls the old one asks in its own tongue")
        violet = page.evaluate("i => { const g = BG.game, k = g.RULE[3] - 10; g.rule(10 + (k & 7) * 8 + (k >> 3), g.CB[i], g.CL[i]); return [g.R2[0], g.R2[1]]; }", elder)
        if night == 3:      # from the third night its own tongue is any two of tonight's three plain ones, and it mutters what tells which
            own = g("BG.game.RULE[4] - 10")
            plain = g("[BG.game.RULE[0], BG.game.RULE[1], BG.game.RULE[2]]")
            ok((own >> 3) in plain and (own & 7) in plain and (own >> 3) != (own & 7) and own + 10 != g("BG.game.RULE[3]"), f"{name}: night 3: the old one's own tongue is two of tonight's three plain ones, one after the other ({own >> 3} then {own & 7} of {plain})")
            said = g("BG.game.LOG.filter(e => e[0] === 4 && e[5] === 0).length")
            ok(said >= 1 and "tongue of its own" in g("document.getElementById('top').textContent"), f"{name}: night 3: it mutters {said} call{'s' if said != 1 else ''} with the answer, and the notebook has {'them' if said != 1 else 'it'}")
        mine, vio = g("BG.game.answer(%d)" % elder), page.evaluate("i => { const g = BG.game; g.rule(g.RULE[3], g.CB[i], g.CL[i]); return [g.R2[0], g.R2[1]]; }", elder)
        ok((night == 3 or violet == mine) and mine != vio, f"{name}: night {night}: its answer is " + ("the violet way turned round, and not the violet way" if night == 2 else "not the violet way: the call tells its own tongue from the violet one"))
        answer(page, elder)
        wait(page, 6.5)
        text = g("document.getElementById('menuin').textContent")
        ok("Dawn" in text and "+400" in text and "unseen" in text, f"{name}: night {night}: the old one's four calls answered, dawn")
        ok("tongues you have learnt" in text and g("+localStorage.getItem('glimmer.tongues')") > 0, f"{name}: night {night}: the tongues learnt are counted, and kept ({bin(g('+localStorage.getItem(\"glimmer.tongues\")')).count('1')} of 7)")
        if night == 3:
            ok("the green ones answered with" in text, f"{name}: night 3: the green ones had a tongue of their own")
        page.keyboard.press("Enter")
        wait(page, 1.2)


def uncovered(cdp, warm, played):
    """Print what the play ran of the functions the warm-up called every step, and the warm-up never did."""
    def chars(fn, size):          # per character: how often it ran (inner ranges come after the outer ones)
        c = [0] * size
        for r in fn["ranges"]:
            c[r["startOffset"]:r["endOffset"]] = [r["count"]] * (r["endOffset"] - r["startOffset"])
        return c
    print("ran in the play, never in the warm-up")
    n = 0
    for sc in played:
        before = next((x for x in warm if x["scriptId"] == sc["scriptId"]), None)
        if not before:
            continue
        src = cdp.send("Debugger.getScriptSource", {"scriptId": sc["scriptId"]})["scriptSource"]
        old = {(f["ranges"][0]["startOffset"], f["ranges"][0]["endOffset"]): f for f in before["functions"]}
        for f in sc["functions"]:
            lo, hi = f["ranges"][0]["startOffset"], f["ranges"][0]["endOffset"]
            g = old.get((lo, hi))
            if not g or g["ranges"][0]["count"] < 1000 or hi - lo == len(src):
                continue
            was, now = chars(g, len(src)), chars(f, len(src))
            inner = [(k["ranges"][0]["startOffset"], k["ranges"][0]["endOffset"]) for k in sc["functions"] if lo < k["ranges"][0]["startOffset"] and k["ranges"][0]["endOffset"] <= hi]
            i = lo
            while i < hi:
                if now[i] > 0 and was[i] == 0 and not any(x <= i < y for x, y in inner):
                    j = i
                    while j < hi and now[j] > 0 and was[j] == 0:
                        j += 1
                    if src[i:j].strip(" \n;{}()"):
                        n += 1
                        print(f"  {f['functionName'] or '(anonymous)'} +{i - lo}: {' '.join(src[i:j].split())[:230]}")
                    i = j
                else:
                    i += 1
    print(f"  {n} piece{'s' if n != 1 else ''}")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--cover", action="store_true", help="list the code of the per-frame functions that the play ran and the warm-up's rehearsal did not (best with a --dev build): V8 throws optimized code away at such a branch")
    a = ap.parse_args()
    print("logic")
    r = subprocess.run(["node", str(ROOT / "games/glimmer/logic.test.mjs")], capture_output=True, text=True)
    ok(r.returncode == 0, (r.stdout.strip().splitlines() or [r.stderr.strip()])[-1])
    print("sound")
    r = subprocess.run([sys.executable, str(ROOT / "games/glimmer/soundcheck.py")], capture_output=True, text=True)
    ok(r.returncode == 0, "the game's sounds, rendered and measured: " + (r.stdout.strip().splitlines() or [r.stderr.strip()[-200:]])[-1])
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", PORT), lambda *x: Quiet(*x, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    base = LIVE if a.live else f"http://localhost:{PORT}/games/glimmer/"
    try:
        if a.live:
            print("live")
            req = urllib.request.Request(LIVE + "?" + hashlib.sha1(str(id(a)).encode()).hexdigest()[:8], headers={"User-Agent": "check"})
            got = urllib.request.urlopen(req, timeout=30).read()
            ok(got == (ROOT / "games/glimmer/index.html").read_bytes(), f"the published page has the bytes of games/glimmer/index.html ({len(got):,})")
        with gpu_lock(), sync_playwright() as p, chrome(p, ["--mute-audio", "--host-resolver-rules=MAP meadow.test 127.0.0.1"]) as b:
            for w, h in ((1440, 900), (390, 844)):
                name = f"{w}x{h}"
                print(name)
                ctx = b.new_context(viewport={"width": w, "height": h})
                block_analytics(ctx)
                page, errors = ctx.new_page(), []
                cdp = None
                if a.cover and w == 1440:
                    cdp = ctx.new_cdp_session(page)
                    cdp.send("Profiler.enable")
                    cdp.send("Debugger.enable")
                    cdp.send("Profiler.startPreciseCoverage", {"callCount": True, "detailed": True})
                start(page, base + "?seed=11", errors)
                ok(page.evaluate("BG.ready && !BG.error"), f"{name}: ready")
                if w == 1440:
                    warm = cdp.send("Profiler.takePreciseCoverage")["result"] if cdp else None
                    play(page, name)
                    if cdp:
                        uncovered(cdp, warm, cdp.send("Profiler.takePreciseCoverage")["result"])
                else:
                    page.keyboard.press("Enter")
                    wait(page, 2)
                    ok(page.evaluate("BG.game.GS[0] === 1"), f"{name}: Enter starts the night")
                    box = page.evaluate("(() => { const r = document.getElementById('book').getBoundingClientRect(), s = document.getElementById('stat').getBoundingClientRect(); return [r.left, r.right, s.right, innerWidth]; })()")
                    ok(box[1] <= box[3] + 1 and box[0] >= 0, f"{name}: the notebook is inside the window")
                ok(page.evaluate("BG.error") is None and not errors, f"{name}: runs, no errors" + ("" if not errors else ": " + "; ".join(sorted(set(errors)))[:300]))
                ctx.close()
            print("without WebGPU, and on a phone")
            if not a.live:
                ctx = b.new_context(viewport={"width": 1440, "height": 900})
                block_analytics(ctx)
                page = ctx.new_page()
                page.goto(f"http://meadow.test:{PORT}/games/glimmer/")
                page.wait_for_selector('#o a[href="../../"]', timeout=20000)
                ok(not page.evaluate("!!navigator.gpu") and "WebGPU" in page.inner_text("#o"), "without WebGPU the page says so")
                page.click('#o a[href="../../"]')
                page.wait_for_load_state()
                ok("Butterfly Meadow" in page.title(), "and its link leads back to the meadow")
                ctx.close()
            ctx = b.new_context(viewport={"width": 390, "height": 844}, is_mobile=True, has_touch=True)
            block_analytics(ctx)
            page = ctx.new_page()
            page.goto(base)
            page.wait_for_selector('#o a[href="../../"]', timeout=20000)
            ok("keyboard" in page.inner_text("#o") and not page.evaluate("!!window.BG"), "a phone is told that the game needs a keyboard, and the meadow is not woken")
            page.click('#o a[href="../../"]')
            page.wait_for_load_state()
            ok("Butterfly Meadow" in page.title(), "and its link leads back to the meadow")
            ctx.close()
    finally:
        srv.shutdown()
    print("\nall passed" if not fails else f"\n{len(fails)} FAILED: " + "; ".join(fails))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
