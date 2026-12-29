#!/usr/bin/env python
"""Render the blind critic's review package from a built page (GPU-accelerated Chrome, 2560x1440).

  python tools/review.py meadow.html --out review/round1 [--query night] [--parts poses,bursts,story,motion] [--video 30]

Writes into --out:
  poseN.png / poseN_view.png / poseN_crop0..3.png   the six fixed camera poses (full, 1280x720 overview, 1:1 quadrants)
  burstKK_tTT_view.png                               overview of a moment of the scripted fly-through
  burstKK_tTT_<region>.png                           2x2 sheet: the same 640x360 native-resolution region in 4 CONSECUTIVE
                                                     frames (1/60 s apart), reading order left-to-right, top-to-bottom
  story_NN.png                                       storyboard sheets: one frame every 2 s of the 60 s fly-through (3x3 per sheet)
  motion_tTT.png                                     4x3 sheet of 12 frames 0.1 s apart (continuity / popping over ~1 s)
  flythrough.mp4                                     (--video FPS) the whole fly-through encoded with ffmpeg
"""
import argparse, base64, concurrent.futures, io, pathlib, subprocess, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from capture import CHROME_ARGS, save  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
BURSTS = [4, 11, 17, 23, 29, 36, 44, 52]
REGIONS = {"centre": (960, 540), "low": (600, 1040), "upright": (1740, 120)}
MOTION = [12, 27, 41]
PARTS = ("poses", "bursts", "story", "motion")


def img(url):
    return Image.open(io.BytesIO(base64.b64decode(url.split(",", 1)[1]))).convert("RGB")


def burst(urls, stem):
    fr = [img(u) for u in urls]
    fr[0].resize((1280, 720), Image.LANCZOS).save(stem.with_name(stem.name + "_view.png"))
    for name, (x, y) in REGIONS.items():
        sheet = Image.new("RGB", (1280 + 6, 720 + 6), (255, 0, 255))
        for j, f in enumerate(fr):
            sheet.paste(f.crop((x, y, x + 640, y + 360)), ((j % 2) * 646, (j // 2) * 366))
        sheet.save(stem.with_name(f"{stem.name}_{name}.png"))


def grid(urls, path, cols, rows, size, gap):
    w, h = size
    sheet = Image.new("RGB", (w * cols + gap * (cols - 1), h * rows + gap * (rows - 1)), (0, 0, 0))
    for j, u in enumerate(urls):
        sheet.paste(img(u).resize(size, Image.LANCZOS), ((j % cols) * (w + gap), (j // cols) * (h + gap)))
    sheet.save(path)


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("html")
    ap.add_argument("--out", required=True)
    ap.add_argument("--query", default="", help="extra URL query, e.g. 'night'")
    ap.add_argument("--parts", default=",".join(PARTS), help="comma separated: " + ", ".join(PARTS))
    ap.add_argument("--video", type=int, default=0, help="also encode the full fly-through at this frame rate")
    ap.add_argument("--video-size", default="1920x1080")
    ap.add_argument("--only-video", action="store_true")
    a = ap.parse_args()
    parts = () if a.only_video else a.parts.split(",")
    if set(parts) - set(PARTS):
        ap.error("--parts: " + ", ".join(PARTS))
    html = (ROOT / a.html).resolve() if not pathlib.Path(a.html).is_absolute() else pathlib.Path(a.html)
    out = (ROOT / a.out).resolve()
    out.mkdir(parents=True, exist_ok=True)
    W, H = 2560, 1440
    # the pictures are cut and saved by other threads while the GPU goes on with the next one
    with concurrent.futures.ThreadPoolExecutor(6) as pool, gpu_lock(), sync_playwright() as p, chrome(p, CHROME_ARGS) as b:
        page = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        block_analytics(page.context)
        errors = collect_errors(page)
        page.goto(html.as_uri() + f"?capture=1&w={W}&h={H}" + ("&" + a.query if a.query else ""))
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=180000)
        shot = lambda o: page.evaluate("o => BG.shot(o)", o)  # noqa: E731
        t0, jobs = time.time(), []
        if "poses" in parts:
            for i in range(6):
                jobs.append(pool.submit(save, shot({"pose": i}), out / f"pose{i}.png", True, "1280x720"))
            print(f"[review] poses {time.time() - t0:.0f}s", flush=True)
        if "bursts" in parts:
            for k, t in enumerate(BURSTS):
                fr = [shot({"flight": t + j / 60, "time": t + j / 60, "dt": 1 / 60, **({"keep": True} if j else {})}) for j in range(4)]
                jobs.append(pool.submit(burst, fr, out / f"burst{k:02d}_t{t:02d}"))
            print(f"[review] bursts {time.time() - t0:.0f}s", flush=True)
        if "story" in parts:
            fr = [shot({"flight": t, "time": t, "warm": 60}) for t in range(0, 60, 2)]
            for s in range(0, len(fr), 9):
                jobs.append(pool.submit(grid, fr[s:s + 9], out / f"story_{s // 9:02d}.png", 3, 3, (853, 480), 4))
            print(f"[review] storyboard {time.time() - t0:.0f}s", flush=True)
        if "motion" in parts:
            for t in MOTION:
                fr = [shot({"flight": t + j * 0.1, "time": t + j * 0.1, "dt": 0.1, **({"keep": True} if j else {})}) for j in range(12)]
                jobs.append(pool.submit(grid, fr, out / f"motion_t{t:02d}.png", 4, 3, (640, 360), 3))
            print(f"[review] motion {time.time() - t0:.0f}s", flush=True)
        if a.video:
            fps = a.video
            ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(fps), "-c:v", "mjpeg", "-i", "-",
                                   "-vf", f"scale={a.video_size.replace('x', ':')}:flags=lanczos", "-c:v", "libx264", "-crf", "16", "-preset", "slow",
                                   "-pix_fmt", "yuv420p", str(out / "flythrough.mp4")], stdin=subprocess.PIPE)
            try:
                n = 60 * fps
                for k in range(n):
                    t = k / fps
                    o = {"flight": t, "time": t, "dt": 1 / fps, "type": "image/jpeg", "quality": 0.95}
                    if k:
                        o["keep"] = True
                    ff.stdin.write(base64.b64decode(shot(o).split(",", 1)[1]))
                    if k % 30 == 0:
                        print(f"[review] video {k}/{n}  {time.time() - t0:.0f}s", flush=True)
            finally:
                try:
                    ff.stdin.close()
                finally:
                    code = ff.wait()
            if code:
                errors.append(f"ffmpeg ended with code {code}: flythrough.mp4 is not whole")
        err = page.evaluate("BG.error")          # set when the GPU is lost, also in the middle: the pictures are black then
        if err:
            errors.append(err)
        for j in jobs:
            j.result()
    for e in errors:
        print(f"[review] error: {e}", file=sys.stderr)
    print(f"[review] wrote {out}  ({time.time() - t0:.0f}s)  errors={len(errors)}")
    sys.exit(2 if errors else 0)


if __name__ == "__main__":
    main()
