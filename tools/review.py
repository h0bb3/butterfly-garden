#!/usr/bin/env python
"""Render the blind critic's review package from a built page (GPU-accelerated Chrome, 2560x1440).

  python tools/review.py index.html --out review/round1 [--video 30]

Writes into --out:
  poseN.png / poseN_view.png / poseN_crop0..3.png   the six fixed camera poses (full, 1280x720 overview, 1:1 quadrants)
  burstKK_tTT_view.png                               overview of a moment of the scripted fly-through
  burstKK_tTT_<region>.png                           2x2 sheet: the same 640x360 native-resolution region in 4 CONSECUTIVE
                                                     frames (1/60 s apart), reading order left-to-right, top-to-bottom
  story_NN.png                                       storyboard sheets: one frame every 2 s of the 60 s fly-through (3x3 per sheet)
  motion_tTT.png                                     4x3 sheet of 12 frames 0.1 s apart (continuity / popping over ~1 s)
  flythrough.mp4                                     (--video FPS) the whole fly-through encoded with ffmpeg
"""
import argparse, base64, io, pathlib, subprocess, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gpulock import gpu_lock, touch  # noqa: E402
from capture import CHROME_ARGS, save  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
BURSTS = [4, 11, 17, 23, 29, 36, 44, 52]
REGIONS = {"centre": (960, 540), "low": (600, 1040), "upright": (1740, 120)}
MOTION = [12, 27, 41]


def img(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("html")
    ap.add_argument("--out", required=True)
    ap.add_argument("--video", type=int, default=0, help="also encode the full fly-through at this frame rate")
    ap.add_argument("--video-size", default="1920x1080")
    ap.add_argument("--only-video", action="store_true")
    a = ap.parse_args()
    html = (ROOT / a.html).resolve() if not pathlib.Path(a.html).is_absolute() else pathlib.Path(a.html)
    out = (ROOT / a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    W, H = 2560, 1440
    errors = []
    with gpu_lock(), sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True, args=CHROME_ARGS)
        page = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        page.on("console", lambda m: m.type == "error" and (errors.append(m.text), print(f"[console.error] {m.text}", file=sys.stderr)))
        page.goto(html.as_uri() + f"?capture=1&w={W}&h={H}")
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=180000)
        shot = lambda o: page.evaluate("o => BG.shot(o)", o)  # noqa: E731
        t0 = time.time()
        if not a.only_video:
            for i in range(6):
                save(shot({"pose": i}), out / f"pose{i}.png", crops=True, view="1280x720")
                touch()
            print(f"[review] poses done {time.time() - t0:.0f}s")
            for k, t in enumerate(BURSTS):
                fr = []
                for j in range(4):
                    o = {"flight": t + j / 60, "time": t + j / 60, "dt": 1 / 60}
                    if j:
                        o["keep"] = True
                    fr.append(img(shot(o)))
                touch()
                fr[0].resize((1280, 720), Image.LANCZOS).save(out / f"burst{k:02d}_t{t:02d}_view.png")
                for name, (x, y) in REGIONS.items():
                    sheet = Image.new("RGB", (1280 + 6, 720 + 6), (255, 0, 255))
                    for j, f in enumerate(fr):
                        sheet.paste(f.crop((x, y, x + 640, y + 360)), ((j % 2) * 646, (j // 2) * 366))
                    sheet.save(out / f"burst{k:02d}_t{t:02d}_{name}.png")
            print(f"[review] bursts done {time.time() - t0:.0f}s")
            thumbs = []
            for t in range(0, 60, 2):
                thumbs.append(img(shot({"flight": t, "time": t, "warm": 60})).resize((853, 480), Image.LANCZOS))
                touch()
            for s in range(0, len(thumbs), 9):
                sheet = Image.new("RGB", (853 * 3 + 8, 480 * 3 + 8), (0, 0, 0))
                for j, th in enumerate(thumbs[s:s + 9]):
                    sheet.paste(th, ((j % 3) * 857, (j // 3) * 484))
                sheet.save(out / f"story_{s // 9:02d}.png")
            for t in MOTION:
                fr = []
                for j in range(12):
                    tt = t + j * 0.1
                    fr.append(img(shot({"flight": tt, "time": tt, "dt": 0.1, **({"keep": True} if j else {})})).resize((640, 360), Image.LANCZOS))
                touch()
                sheet = Image.new("RGB", (640 * 4 + 9, 360 * 3 + 6), (0, 0, 0))
                for j, f in enumerate(fr):
                    sheet.paste(f, ((j % 4) * 643, (j // 4) * 363))
                sheet.save(out / f"motion_t{t:02d}.png")
            print(f"[review] storyboard + motion done {time.time() - t0:.0f}s")
        if a.video:
            fps = a.video
            ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                                   "-vf", f"scale={a.video_size.replace('x', ':')}:flags=lanczos", "-c:v", "libx264", "-crf", "16", "-preset", "slow",
                                   "-pix_fmt", "yuv420p", str(out / "flythrough.mp4")], stdin=subprocess.PIPE)
            n = 60 * fps
            for k in range(n):
                t = k / fps
                o = {"flight": t, "time": t, "dt": 1 / fps, "type": "image/jpeg", "quality": 0.95}
                if k:
                    o["keep"] = True
                ff.stdin.write(base64.b64decode(shot(o).split(",", 1)[1]))
                if k % 30 == 0:
                    touch()
                    print(f"[review] video {k}/{n}  {time.time() - t0:.0f}s", flush=True)
            ff.stdin.close()
            ff.wait()
        b.close()
    print(f"[review] wrote {out}  ({time.time() - t0:.0f}s)  errors={len(errors)}")
    sys.exit(2 if errors else 0)


if __name__ == "__main__":
    main()
