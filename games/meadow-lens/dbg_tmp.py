"""Debug: what the lens says for each kite aimed at, and at a crouch with a butterfly locked.  Run from the repo root."""
import sys, pathlib, http.server, threading, json
ROOT = pathlib.Path('.').resolve()
sys.path.insert(0, str(ROOT / "tools")); sys.path.insert(0, str(ROOT / "games/meadow-lens"))
from browser import block_analytics, chrome, collect_errors
from gpulock import gpu_lock
from playwright.sync_api import sync_playwright
import check as C
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 8953), lambda *x: C.Quiet(*x, directory=str(ROOT)))
threading.Thread(target=srv.serve_forever, daemon=True).start()
LIVE = "id => { const it = BG.game._debug.verifier.liveItems.find(s => s && s.id === id); return it ? { px: +it.px.toFixed(1), vis: +it.vis.toFixed(2), visPx: it.visPx, retW: +it.retW.toFixed(2), dist: +it.dist.toFixed(1), sx: +it.sx.toFixed(2), sy: +it.sy.toFixed(2) } : null; }"
CANDS = "() => { const e = BG.game._debug.evaluateNow(); return { primary: e.primary && [e.primary.id, +e.primary.dc.toFixed(2), +e.primary.px.toFixed(0), +e.primary.vis.toFixed(2)], miss: e.miss, cands: e.candidates.map(c => [c.id, +c.dc.toFixed(2), +c.px.toFixed(0), +c.vis.toFixed(2), +c.heroRank.toFixed(1)]) }; }"
with gpu_lock(), sync_playwright() as p, chrome(p, ["--mute-audio"]) as b:
    ctx = b.new_context(viewport={"width": 1440, "height": 900}); block_analytics(ctx)
    page = ctx.new_page(); errors = collect_errors(page)
    page.goto("http://localhost:8953/games/meadow-lens/")
    page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=180000)
    g = page.evaluate
    page.keyboard.press("Enter")
    page.wait_for_function("BG.game._debug && BG.game._debug.state().time > 0", timeout=30000)
    g(C.SIM, 1.5)
    print("== crouch")
    perched = g("BG.game._debug.verifier.subjects.slice(5, 40).filter(b => b.state >= 10).sort((a, b) => b.state - a.state).map(b => b.slot)")
    for i in perched[:3]:
        g("i => { const d = BG.game._debug; d.setCrouch(false); d.aimAt(b => b.slot === i, 3.2); d.setFocal(105); }", i)
        g(C.SIM, 0.7)
        r = g(C.FOLLOW, [i, 20, 105, f"bf_{i}"])
        print("standing", i, json.dumps(r["lock"]), g(LIVE, f"bf_{i}"), json.dumps(g(CANDS)))
        page.keyboard.press("KeyC")
        for k in range(5):
            g(C.SIM, 0.25)
            print("  crouching", round(g("BG.game._debug.state().altOffset"), 2), g(LIVE, f"bf_{i}"), json.dumps(g(CANDS)))
        page.keyboard.press("KeyC")
        C.settle(page, "a => Math.abs(a - 1.52) < 0.02")
    print("== kites")
    g("BG.game._debug.aimAt(b => b.slot === 5, 30)")
    g(C.SIM, 0.5)
    for i in range(48, 64):
        r = g(C.FOLLOW, [i, 14, 180, f"bd_{i - 48}"])
        print(i, round(r["dist"]), json.dumps(r["lock"]), r["miss"], g(LIVE, f"bd_{i - 48}"))
    print("== photograph the nearest kite")
    near = g("(() => { const d = BG.game._debug; let b = -1, bd = 1e9; for (let i = 48; i < 64; i++) { const o = d.verifier.subjects[i], q = Math.hypot(o.x - BG.cam[0], o.y - BG.cam[1], o.z - BG.cam[2]); if (q < bd) { bd = q; b = i; } } return b; })()")
    print(near, json.dumps(g(C.SHOOT, [near, 180, f"bd_{near - 48}"])), json.dumps(g("BG.game._debug.state().last")), g("BG.game._debug.state().seen"))
    print("errors", errors)
srv.shutdown()
