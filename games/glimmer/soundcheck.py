#!/usr/bin/env python
"""Listen to Glimmer's sounds without ears: render each of them offline and measure it.

  python games/glimmer/soundcheck.py                 a table: peak, loudness, where its weight lies, how it begins and ends
  python games/glimmer/soundcheck.py --wav build/snd  the same, and each sound as a WAV file to listen to
  python games/glimmer/soundcheck.py --board preview/glimmer-r2/sounds.html   a page with a button for every sound

The sounds are the game's own code (kit.js: phrase, sting, hum), bundled alone and played into an OfflineAudioContext
in a headless Chrome that needs no GPU.  What is checked (exit code 1 otherwise): nothing clips or comes near it (the
meadow's master gain of 1.5 and its compressor come after); nothing begins or ends with a click (next to
nothing of it lies above 10 kHz, where no note is); nothing is left sounding (the last tenth of a second is
silent, the hum apart); a far firefly is softer and duller than a near one; the colours can be told apart (the
same call lies at other pitches in each); what flies with you hums well under a call beside you.
"""
import argparse, base64, json, pathlib, struct, subprocess, sys

import numpy as np

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import chrome  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

RATE = 48000
# name, seconds, what to call (KIT is the bundled kit.js; bits: first flash in bit 0, 1 = long)
SOUNDS = [
    ("green call, beside you", 3.6, "KIT.phrase(0, 0b0110, 4, 0, 0.2 / (1 + 9 / 60), 0, 3)"),
    ("amber call, beside you", 3.6, "KIT.phrase(1, 0b0110, 4, 0, 0.2 / (1 + 9 / 60), 0, 3)"),
    ("blue call, beside you", 3.6, "KIT.phrase(2, 0b0110, 4, 0, 0.2 / (1 + 9 / 60), 0, 3)"),
    ("violet call, beside you", 3.6, "KIT.phrase(3, 0b0110, 4, 0, 0.2 / (1 + 9 / 60), 0, 3)"),
    ("the old one's call, 6 m", 4.2, "KIT.phrase(4, 0b01101, 5, 0, 0.2 / (1 + 36 / 60), 0, 6)"),
    ("green call, 25 m off to the left", 3.6, "KIT.phrase(0, 0b0110, 4, 0, 0.2 / (1 + 625 / 60), -0.8, 25)"),
    ("my own flashes: short, long", 2.4, "KIT.phrase(5, 0b10, 2, 0, 0.13, 0, 0)"),
    ("it joins me (amber)", 3.0, "KIT.sting(0, 1, 0.3)"),
    ("a wrong answer", 2.4, "KIT.sting(1, 1, 0)"),
    ("it flies off (blue)", 3.6, "KIT.sting(2, 2, -0.4)"),
    ("the old one wakes", 8.0, "KIT.sting(3, 4, 0.2)"),
    ("dawn", 11.0, "KIT.sting(4, 0, 0)"),
    ("a grey dawn", 12.0, "KIT.sting(5, 0, 0)"),
    ("the old one changes its tongue", 3.6, "KIT.sting(6, 4, 0)"),
    ("a new night", 2.6, "KIT.sting(7, 0, 0)"),
    ("that counted extra", 2.0, "KIT.sting(8, 2, 0)"),
    ("seven fly with me: their hum", 8.0, "KIT.hum(1, 2, 2, 2)"),
]
# what a pause and a firefly that goes dark do to a call that is sounding (measured, not on the page of buttons); ac is the context
CUTS = [
    ("a call cut by a pause, its rest after", 4.0, "KIT.phrase(1, 0b0110, 4, 0, 0.17, 0, 3, 7); ac.suspend(0.42).then(() => { KIT.hush(1); ac.resume(); }); ac.suspend(1.0).then(() => { KIT.hush(0); KIT.phrase(1, 0b0110, 4, 0.42, 0.17, 0, 3, 7); ac.resume(); });"),
    ("the last 50 ms of a long flash", 3.0, "KIT.phrase(1, 0b0110, 4, 0.83, 0.17, 0, 3, 7)"),
    ("a call stilled in the middle", 3.0, "KIT.phrase(2, 0b0110, 4, 0, 0.17, 0, 3, 7); ac.suspend(0.5).then(() => { KIT.still(7); ac.resume(); });"),
    ("a new night in the middle of a call", 3.0, "KIT.phrase(0, 0b0110, 4, 0, 0.17, 0, 3, 7); ac.suspend(0.5).then(() => { KIT.hush(0); ac.resume(); });"),
]
PAGE = """<!doctype html><meta charset=utf-8><title>Glimmer: its sounds</title>
<style>body{margin:0;background:#070a14;color:#f1ecdc;font:15px/1.5 Georgia,serif}main{max-width:720px;margin:0 auto;padding:28px 18px 60px}
h1{font:italic 400 38px/1.1 Georgia,serif;margin:0 0 6px}p{color:#cfd6e6}button{display:block;width:100%;margin:8px 0;padding:12px 16px;text-align:left;
font:15px system-ui,sans-serif;color:#f1ecdc;background:#141a2c;border:1px solid #fff3;border-radius:10px;cursor:pointer}button:hover{background:#1d2540}
button:active{background:#2a3560}small{color:#9aa3b8}</style>
<main><h1>Glimmer: its sounds</h1><p>Every sound of the game, as the game makes it (no sound files: a few oscillators each). In the game the meadow's
night is under them: wind in the grass and crickets.</p><div id=b></div><p><small>A call is short and long flashes; a long flash is the colour's note,
a short one a fifth above it. Violet sounds as amber and blue together.</small></p></main>
<script>__KIT__</script><script>
let ac = null;
const SOUNDS = __SOUNDS__;
function go(code) {
  if (!ac) { ac = new AudioContext(); const m = ac.createGain(); m.gain.value = 1.5; const c = ac.createDynamicsCompressor(); c.threshold.value = -18; c.ratio.value = 3; m.connect(c).connect(ac.destination); KIT.into(ac, m, 1); }
  ac.resume().then(() => { new Function(code)(); if (/hum/.test(code)) setTimeout(() => KIT.hum(0, 0, 0, 0), 6000); });
}
for (const [name, , code] of SOUNDS) { const b = document.createElement('button'); b.textContent = name; b.onclick = () => go(code); document.getElementById('b').appendChild(b); }
</script>"""


def bundle():
    exe = ROOT / "tools/bin/esbuild"
    out = ROOT / "build/glimmer-kit.js"
    out.parent.mkdir(exist_ok=True)
    subprocess.run([str(exe) if exe.exists() else "esbuild", str(ROOT / "games/glimmer/kit.js"), "--bundle", "--minify", "--format=iife", "--global-name=KIT", f"--outfile={out}", "--log-level=warning"], check=True)
    return out.read_text()


def render(page, secs, code):
    """-> the two channels of what `code` sounds like, as float arrays."""
    b64 = page.evaluate("""async ([secs, code, rate]) => {
        const ac = new OfflineAudioContext(2, Math.ceil(secs * rate), rate), m = ac.createGain();
        m.connect(ac.destination); KIT.into(ac, m, 1);
        new Function('ac', code)(ac);
        const buf = await ac.startRendering(), n = buf.length, out = new Float32Array(n * 2);
        out.set(buf.getChannelData(0)); out.set(buf.getChannelData(1), n);
        const u8 = new Uint8Array(out.buffer); let s = '';
        for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
        return btoa(s);
    }""", [secs, code, RATE])
    a = np.frombuffer(base64.b64decode(b64), dtype=np.float32)
    return a[: len(a) // 2], a[len(a) // 2:]


def measure(L, R):
    mono = (L + R) * 0.5
    peak = float(max(np.abs(L).max(), np.abs(R).max()))
    on = np.abs(mono) > peak * 0.05
    rms = float(np.sqrt(np.mean(mono[on] ** 2))) if on.any() else 0.0
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono)))) ** 2
    freq = np.fft.rfftfreq(len(mono), 1 / RATE)
    centroid = float((spec * freq).sum() / max(spec.sum(), 1e-20))
    # a click is a sound that starts or stops at once, and that is heard far above every note here (the highest is
    # under 7 kHz): what is left of the sound above 10 kHz, at its largest
    cut = mono.copy()
    cut[-2400:] *= np.linspace(1, 0, 2400)          # (where the rendering ends is no click: the hum is cut off there)
    X = np.fft.rfft(cut)
    X[np.fft.rfftfreq(len(mono), 1 / RATE) < 10000] = 0
    step = float(np.abs(np.fft.irfft(X, len(mono))).max())
    tail = float(np.abs(mono[-RATE // 10:]).max())
    bright = float(spec[freq > 2000].sum() / max(spec.sum(), 1e-20))
    band = np.add.reduceat(spec, np.searchsorted(freq, 55 * 2 ** (np.arange(0, 86) / 12)))      # by semitone, from 55 Hz
    side = float(np.sqrt(np.mean((L - R) ** 2)) / max(np.sqrt(np.mean((L + R) ** 2)), 1e-9))
    return dict(peak=peak, rms=rms, centroid=centroid, step=step, tail=tail, width=side, bright=bright, band=band / max(np.linalg.norm(band), 1e-20))


def wav(path, L, R):
    d = np.clip(np.stack([L, R], 1) * 1.5, -1, 1)          # the meadow's master gain
    pcm = (d * 32767).astype("<i2").tobytes()
    path.write_bytes(b"RIFF" + struct.pack("<I", 36 + len(pcm)) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 2, RATE, RATE * 4, 4, 16) + b"data" + struct.pack("<I", len(pcm)) + pcm)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--wav", help="a folder for a WAV file of each sound")
    ap.add_argument("--board", help="write a page with a button for every sound there")
    a = ap.parse_args()
    kit = bundle()
    if a.board:
        out = ROOT / a.board
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(PAGE.replace("__KIT__", kit).replace("__SOUNDS__", json.dumps(SOUNDS)))
        print(f"wrote {a.board} ({out.stat().st_size:,} bytes)")
    fails, got = [], {}
    with sync_playwright() as p, chrome(p, ["--mute-audio"], gpu=False) as b:
        page = b.new_page()
        page.set_content("<script>" + kit + "</script>")
        print(f"{'':36}{'peak':>7}{'loud':>7}{'weight at':>11}{'>2 kHz':>8}{'click':>8}{'tail':>8}{'width':>7}")
        for name, secs, code in SOUNDS:
            L, R = render(page, secs, code)
            m = got[name] = measure(L, R)
            print(f"{name:36}{m['peak']:7.3f}{m['rms']:7.3f}{m['centroid']:9.0f} Hz{m['bright']:8.3f}{m['step'] / max(m['peak'], 1e-9):8.3f}{m['tail']:8.4f}{m['width']:7.2f}")
            if a.wav:
                d = ROOT / a.wav
                d.mkdir(parents=True, exist_ok=True)
                wav(d / (name.replace(" ", "-").replace(",", "").replace(":", "").replace("'", "") + ".wav"), L, R)
            if m["peak"] > 0.45:
                fails.append(f"{name}: peak {m['peak']:.2f}, too near clipping once the master gain is on it")
            if m["peak"] < 0.004:
                fails.append(f"{name}: silent")
            if m["step"] > 0.02 * m["peak"]:
                fails.append(f"{name}: a click (above 10 kHz, where no note is, there is {m['step'] / m['peak']:.3f} of the peak)")
            if m["tail"] > 0.003 and "hum" not in name:
                fails.append(f"{name}: still sounding at the end ({m['tail']:.4f})")
        for name, secs, code in CUTS:
            L, R = render(page, secs, code)
            m, mono = measure(L, R), (L + R) * 0.5
            quiet = float(np.abs(mono[int(0.62 * RATE):int(0.98 * RATE)]).max())          # (0.1 s after the cut, and its echo with it)
            print(f"{name:36}{m['peak']:7.3f}{m['rms']:7.3f}{m['centroid']:9.0f} Hz{m['bright']:8.3f}{m['step'] / max(m['peak'], 1e-9):8.3f}{m['tail']:8.4f}{quiet:7.4f} after the cut" if "last" not in name else f"{name:36}{m['peak']:7.3f}{m['rms']:7.3f}{m['centroid']:9.0f} Hz{m['bright']:8.3f}{m['step'] / max(m['peak'], 1e-9):8.3f}{m['tail']:8.4f}")
            if m["step"] > 0.02 * m["peak"]:
                fails.append(f"{name}: a click (above 10 kHz there is {m['step'] / m['peak']:.3f} of the peak)")
            # (a pause silences the echo too; a firefly gone dark and a new night leave the echo of what was heard to ring out)
            if "last" not in name and quiet > (0.004 if "pause" in name else 0.3 * m["peak"]):
                fails.append(f"{name}: still heard after it was cut ({quiet:.4f})")
            if m["tail"] > 0.003:
                fails.append(f"{name}: still sounding at the end ({m['tail']:.4f})")
            if float(np.abs(mono[: int(0.4 * RATE)]).max()) < 0.03:
                fails.append(f"{name}: nothing sounds before the cut")
            if "pause" in name and float(np.abs(mono[int(1.05 * RATE):int(2.0 * RATE)]).max()) < 0.03:
                fails.append(f"{name}: the rest of the call does not sound after the pause")
    near, far = got["green call, beside you"], got["green call, 25 m off to the left"]
    if not (far["rms"] < near["rms"] * 0.35 and far["bright"] < near["bright"] * 0.7):
        fails.append("a far call is not softer and duller than a near one")
    cols = ("green", "amber", "blue", "violet")
    for i, c in enumerate(cols):          # the same call in two colours: how alike is where its sound lies, semitone by semitone?
        for d in cols[i + 1:]:
            same = float(got[f"{c} call, beside you"]["band"] @ got[f"{d} call, beside you"]["band"])
            if same > 0.8:
                fails.append(f"{c} and {d} sound too much alike ({same:.2f})")
    hum = got["seven fly with me: their hum"]
    if hum["rms"] > near["rms"] * 0.5:
        fails.append(f"the hum ({hum['rms']:.3f}) is not well under a call beside you ({near['rms']:.3f})")
    print("\n" + ("all passed" if not fails else f"{len(fails)} FAILED:\n  " + "\n  ".join(fails)))
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
