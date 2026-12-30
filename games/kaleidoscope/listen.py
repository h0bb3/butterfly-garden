#!/usr/bin/env python
"""Render the sound of a whole round of Kaleidoscope to a file, without playing it: to measure it, look at it or listen to it.

  python games/kaleidoscope/listen.py --out build/sound --seed 7            the game flying itself, 180 s of the round
  python games/kaleidoscope/listen.py --out build/sound --brave             ... without hiding from the kites (strikes)
  python games/kaleidoscope/listen.py --out build/sound --staged            the big moments one after the other, 70 s

Writes round.wav and events.txt (what happened when).  The rules are run in a loop in the page (three minutes in a second or two),
what the soundscape is told of them is recorded, and the same graph renders it offline.  Prints the loudness if ffmpeg is there.
"""
import argparse, base64, json, pathlib, re, shutil, subprocess, sys, wave

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

NAMES = {1: "one more follows", 2: "home", 3: "home: a swarm", 4: "a kite marks", 5: "it dives", 6: "it took one", 7: "it gave up", 8: "it missed", 9: "night", 10: "nectar", 11: "it hangs", 12: "the edge", 13: "home: a kaleidoscope", 14: "the light is going", 15: "the oak has its wish", 20: "a round begins"}

RUN = r"""
({ seconds, staged }) => {
  const { S, P, IN, FL, HK, snd, fn } = GAME, cam = new Float64Array(8), G = new Float32Array(144), sun = [-0.462, 0.358, -0.811];
  const ctx = { dt: 1 / 60, time: 0, NS: new Float64Array(2), G, sunDir: sun, sense: 0.4 };
  const herd = n => { for (let i = S[3] | 0; i < n; i++) { const f = i * 8; FL[f] = P[0]; FL[f + 1] = P[1]; FL[f + 2] = P[2]; FL[f + 3] = P[3]; FL[f + 5] = P[5]; FL[f + 6] = i; FL[f + 7] = [0, 2, 3, 4][i & 3]; } S[3] = n; };
  const home = () => { P[0] = GAME.HOME[0] - 14; P[2] = GAME.HOME[2] + 9; P[1] = GAME.homeY + 1; P[7] = Math.atan2(14, 9); };
  const ACT = staged ? [[12, () => { herd(9); }], [16, home], [24, () => herd(22)], [27, home], [36, () => { S[4] = 44; herd(16); }], [39, home], [52, () => { S[1] = 34; }], [57, () => { S[3] = 0; S[1] = 9; }]] : [];
  GAME.go(); snd.rec.on = true; snd.rec.track.length = snd.rec.hits.length = 0; snd.hit(20, 0);
  let k = 0;
  for (let i = 0; i < seconds * 60 && S[0] === 1; i++) {
    ctx.time += ctx.dt;
    if (k < ACT.length && ctx.time >= ACT[k][0]) ACT[k++][1]();
    fn.control(cam, ctx);
    ctx.NS[0] += (ctx.NS[1] - ctx.NS[0]) * (1 - Math.exp(-1.5 * ctx.dt)); G[143] = ctx.NS[0];
    G[96] = cam[0]; G[97] = cam[1]; G[98] = cam[2]; const cp = Math.cos(cam[4]); G[108] = cp * Math.sin(cam[3]); G[109] = Math.sin(cam[4]); G[110] = -cp * Math.cos(cam[3]); G[100] = Math.cos(cam[3]); G[102] = Math.sin(cam[3]);
    if (snd.due(ctx)) { fn.sense(ctx); snd.tick(); }
  }
  for (let i = 0; i < 90; i++) { ctx.time += 1 / 15; fn.sense(ctx); snd.tick(); }
  snd.rec.on = false;
  return { n: snd.rec.track.length, hits: snd.rec.hits, home: S[4], lost: S[7], step: ctx.time / snd.rec.track.length };
}
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--page", default="games/kaleidoscope/index.html")
    ap.add_argument("--out", required=True)
    ap.add_argument("--seed", type=int, default=7)
    ap.add_argument("--seconds", type=float, default=182)
    ap.add_argument("--brave", action="store_true")
    ap.add_argument("--staged", action="store_true")
    a = ap.parse_args()
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as p, chrome(p) as browser:
        ctx = browser.new_context(viewport={"width": 640, "height": 400}); block_analytics(ctx)
        page = ctx.new_page(); errors = collect_errors(page)
        with gpu_lock():                          # (after loading it draws nothing: ?capture)
            page.goto((ROOT / a.page).as_uri() + f"?capture&demo&seed={a.seed}" + ("&brave" if a.brave else ""))
            page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=45000, polling=200)
        r = page.evaluate(RUN, {"seconds": 72 if a.staged else a.seconds, "staged": a.staged})
        w = page.evaluate("async step => BG.soundRender(GAME.snd.rec.track, GAME.snd.rec.hits, step)", r["step"])
    with wave.open(str(out / "round.wav"), "wb") as f:
        f.setnchannels(2); f.setsampwidth(2); f.setframerate(w["rate"]); f.writeframes(base64.b64decode(w["pcm"]))
    lines = [f"{h[0] * r['step']:6.1f} s  {NAMES.get(h[1], h[1])}" + (f"  ({h[2]:.0f})" if h[1] in (1, 2, 3, 6, 13) else "") for h in r["hits"]]
    (out / "events.txt").write_text("\n".join(lines) + "\n")
    print(f"{r['n'] * r['step']:.0f} s, {len(lines)} events, {r['home']:.0f} home, {r['lost']:.0f} lost; peak {w['peak']:.2f}")
    if shutil.which("ffmpeg"):
        e = subprocess.run(["ffmpeg", "-hide_banner", "-nostats", "-i", str(out / "round.wav"), "-af", "ebur128=peak=true", "-f", "null", "-"], capture_output=True, text=True).stderr
        print("  ".join(re.findall(r"(?:I|LRA|Peak):\s+-?[\d.]+ \w+", e[e.rfind("Summary"):])))
    for e in errors:
        print("[error]", e[:500], file=sys.stderr)
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
