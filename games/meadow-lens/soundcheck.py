#!/usr/bin/env python
"""Listen to Meadow Lens's sounds without ears: render each of them offline and measure it.

  python games/meadow-lens/soundcheck.py                    a table: peak, loudness, where its weight lies, clicks, tail
  python games/meadow-lens/soundcheck.py --wav build/snd-lens  the same, and each sound as a WAV file
  python games/meadow-lens/soundcheck.py --board preview/meadow-lens-r2/sounds.html   a page with a button for every sound

The sounds are the game's own code (foley.js), bundled alone and played into an OfflineAudioContext in a headless
Chrome that needs no GPU.  The measuring is that of games/glimmer/soundcheck.py.  What is checked (exit code 1
otherwise): nothing comes near clipping (the meadow's master gain of 1.5 comes after); nothing clicks (next to nothing
of a sound lies above 12 kHz... except the dry ones that are meant to: the shutter and the ratchet are noise, and are
held to a level instead); nothing is left sounding; the shutter is the loudest thing the camera does, and a step, the
zoom motor and a breath are far under it.
"""
import argparse, base64, json, pathlib, subprocess, sys

import numpy as np

HERE = pathlib.Path(__file__).resolve().parent
ROOT = HERE.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
sys.path.insert(0, str(ROOT / "games/glimmer"))
from browser import chrome  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from soundcheck import RATE, measure, wav  # noqa: E402

# name, seconds, what to call (F is the camera's foley), noise (a dry sound of noise: no click test)
SOUNDS = [
    ("the shutter, and the film wound on", 1.2, "F.shutter(false)", True),
    ("the last frame: the film runs back", 3.4, "F.shutter(true); F.rewind()", True),
    ("the lens has its subject", 0.8, "F.focusBeep()", False),
    ("a butterfly takes fright", 1.2, "F.flutter()", True),
    ("an assignment done", 2.2, "F.chime(true)", False),
    ("a fine photograph", 1.8, "F.chime(false)", False),
    ("the sense ping", 1.6, "F.ping()", False),
    ("the zoom ring turns", 1.6, "F.zoom(1.6); setTimeout(() => F.zoom(0), 0)", True),
    ("I crouch", 1.0, "F.rustle(true)", True),
    ("I stand up", 1.0, "F.rustle(false)", True),
    ("I hold my breath", 1.6, "F.breath(1)", True),
    ("I let it out", 2.2, "F.breath(0)", True),
    ("the UV filter on", 0.6, "F.lens(true)", True),
    ("the UV filter off", 0.6, "F.lens(false)", True),
    ("dusk falls", 5.0, "F.dusk(true)", False),
    ("day returns", 5.0, "F.dusk(false)", False),
    ("a step, walking", 0.7, "F.step(false, false)", True),
    ("a step, crouched", 0.9, "F.step(true, false)", True),
    ("a step, at a run", 0.7, "F.step(false, true)", True),
]
PAGE = """<!doctype html><meta charset=utf-8><title>Meadow Lens: its sounds</title>
<style>body{margin:0;background:#0b0f0c;color:#f1ecdc;font:15px/1.5 Georgia,serif}main{max-width:720px;margin:0 auto;padding:28px 18px 60px}
h1{font:italic 400 38px/1.1 Georgia,serif;margin:0 0 6px}p{color:#cfd6c6}button{display:block;width:100%;margin:8px 0;padding:12px 16px;text-align:left;
font:15px system-ui,sans-serif;color:#f1ecdc;background:#18201a;border:1px solid #fff3;border-radius:10px;cursor:pointer}button:hover{background:#223026}
button:active{background:#2f4434}small{color:#9aa898}</style>
<main><h1>Meadow Lens: its sounds</h1><p>Every sound the camera makes, as the game makes it (no sound files: noise and a few oscillators). In the game
the meadow's own sound is under them: wind in the grass, birds, crickets at night.</p><div id=b></div>
<p><small>The zoom motor is heard for as long as the lens turns; here it runs for a second.</small></p></main>
<script>__KIT__</script><script>
let ac = null, F = null;
const SOUNDS = __SOUNDS__;
function go(code) {
  if (!ac) { ac = new AudioContext(); const m = ac.createGain(); m.gain.value = 1.5; const c = ac.createDynamicsCompressor(); c.threshold.value = -18; c.ratio.value = 3; m.connect(c).connect(ac.destination); F = KIT.createCameraFoley(); F.into(ac, m); }
  ac.resume().then(() => { if (/zoom/.test(code)) { F.zoom(1.6); setTimeout(() => F.zoom(0), 1000); } else new Function('F', code)(F); });
}
for (const [name, , code] of SOUNDS) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => go(code); document.getElementById('b').appendChild(b); }
</script>"""


def bundle():
    exe = ROOT / "tools/bin/esbuild"
    out = ROOT / "build/lens-foley.js"
    out.parent.mkdir(exist_ok=True)
    subprocess.run([str(exe) if exe.exists() else "esbuild", str(HERE / "foley.js"), "--bundle", "--minify", "--format=iife", "--global-name=KIT", f"--outfile={out}", "--log-level=warning"], check=True)
    return out.read_text()


def render(page, secs, code):
    b64 = page.evaluate("""async ([secs, code, rate]) => {
        const ac = new OfflineAudioContext(2, Math.ceil(secs * rate), rate), m = ac.createGain();
        m.connect(ac.destination);
        const F = KIT.createCameraFoley(); F.into(ac, m);
        if (/zoom/.test(code)) { F.zoom(1.6); ac.suspend(1.0).then(() => { F.zoom(0); ac.resume(); }); } else new Function('F', code)(F);
        const buf = await ac.startRendering(), n = buf.length, out = new Float32Array(n * 2);
        out.set(buf.getChannelData(0)); out.set(buf.getChannelData(1), n);
        const u8 = new Uint8Array(out.buffer); let s = '';
        for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(s);
    }""", [secs, code, RATE])
    a = np.frombuffer(base64.b64decode(b64), dtype=np.float32)
    return a[: len(a) // 2], a[len(a) // 2:]


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wav", help="a folder for a WAV file of each sound")
    ap.add_argument("--board", help="write a page with a button for every sound there")
    a = ap.parse_args()
    kit = bundle()
    if a.board:
        out = ROOT / a.board
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(PAGE.replace("__KIT__", kit).replace("__SOUNDS__", json.dumps([s[:3] for s in SOUNDS])))
        print(f"wrote {a.board} ({out.stat().st_size:,} bytes)")
    fails, got = [], {}
    with sync_playwright() as p, chrome(p, ["--mute-audio"], gpu=False) as b:
        page = b.new_page()
        page.set_content("<script>" + kit + "</script>")
        print(f"{'':38}{'peak':>7}{'loud':>7}{'weight at':>11}{'click':>8}{'tail':>8}{'begins':>8}")
        for name, secs, code, dry in SOUNDS:
            L, R = render(page, secs, code)
            m = got[name] = measure(L, R)
            mono = (L + R) * 0.5
            first = float(np.abs(mono[: RATE // 1000 * 6]).max())          # how loud it is within its first 6 ms: an attack, not a step
            print(f"{name:38}{m['peak']:7.3f}{m['rms']:7.3f}{m['centroid']:9.0f} Hz{m['step'] / max(m['peak'], 1e-9):8.3f}{m['tail']:8.4f}{first / max(m['peak'], 1e-9):8.2f}")
            if a.wav:
                d = ROOT / a.wav
                d.mkdir(parents=True, exist_ok=True)
                wav(d / (name.replace(" ", "-").replace(",", "").replace(":", "") + ".wav"), L, R)
            if m["peak"] > 0.3:
                fails.append(f"{name}: peak {m['peak']:.2f}, too loud once the master gain is on it")
            if m["peak"] < 0.004:
                fails.append(f"{name}: silent")
            if not dry and m["step"] > 0.02 * m["peak"]:
                fails.append(f"{name}: a click (above 10 kHz, where no note is, there is {m['step'] / m['peak']:.3f} of the peak)")
            if float(np.abs(mono[:48]).max()) > 0.25 * m["peak"]:
                fails.append(f"{name}: begins at once, at {float(np.abs(mono[:48]).max()) / m['peak']:.2f} of its peak within a millisecond")
            if m["tail"] > 0.003:
                fails.append(f"{name}: still sounding at the end ({m['tail']:.4f})")
    sh = got["the shutter, and the film wound on"]["peak"]
    for quiet in ("a step, walking", "a step, crouched", "the zoom ring turns", "I hold my breath", "I let it out", "the lens has its subject"):
        if got[quiet]["peak"] > 0.5 * sh:
            fails.append(f"{quiet} ({got[quiet]['peak']:.3f}) is not well under the shutter ({sh:.3f})")
    if got["a step, crouched"]["rms"] >= got["a step, walking"]["rms"]:
        fails.append("a crouched step is not softer than a walking one")
    print("\n" + ("all passed" if not fails else f"{len(fails)} FAILED:\n  " + "\n  ".join(fails)))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
