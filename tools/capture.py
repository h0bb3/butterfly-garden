#!/usr/bin/env python
"""Render deterministic frames of a built page in GPU-accelerated headless Chrome and save them as images.

  python tools/capture.py build/base.html --out shots/base --pose 0,1,2
  python tools/capture.py build/x.html --out shots/x --cam "12,1.2,20,-30,5" --time 20 --name close
  python tools/capture.py build/x.html --out shots/x --pose 1 --crops           (adds four 1:1 quadrant crops)
  python tools/capture.py build/x.html --out shots/x --flight 20:22:60          (frames of the scripted fly-through, t0:t1:fps)
  python tools/capture.py build/x.html --out shots/x/seq --flight 21:21.07:60 --crops   (4 consecutive frames + 1:1 crops: temporal stability check)
  python tools/capture.py build/x.html --out shots/x --flight 0:60:30 --jpg --video fly.mp4

--cam is "x,y,z,yawDeg,pitchDeg" (yaw 0 looks toward -Z, positive yaw turns right; pitch positive looks up).
Default size 2560x1440. --view WxH saves an extra downscaled copy (handy for quick looks). Console errors
(including WGSL compile errors) are printed; exit code 2 if any GPU/shader error was reported.
"""
import argparse, base64, io, pathlib, subprocess, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import LINUX_GPU  # noqa: E402
from gpulock import gpu_lock, touch  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHROME_ARGS = ["--enable-unsafe-webgpu", "--enable-features=WebGPUDeveloperFeatures", "--ignore-gpu-blocklist",
               "--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--force-color-profile=srgb"] + LINUX_GPU


def save(data_url, path, crops=False, view=None):
    raw = base64.b64decode(data_url.split(",", 1)[1])
    path.write_bytes(raw)
    if crops or view:
        im = Image.open(io.BytesIO(raw)).convert("RGB")
        w, h = im.size
        if crops:
            for i, (x, y) in enumerate([(0, 0), (w // 2, 0), (0, h // 2), (w // 2, h // 2)]):
                im.crop((x, y, x + w // 2, y + h // 2)).save(path.with_name(f"{path.stem}_crop{i}.png"))
        if view:
            vw, vh = (int(v) for v in view.lower().split("x"))
            im.resize((vw, vh), Image.LANCZOS).save(path.with_name(f"{path.stem}_view.png"))


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("html")
    ap.add_argument("--out", required=True, help="output directory")
    ap.add_argument("--pose", default=None, help="comma separated pose indices (0-5) or 'all'")
    ap.add_argument("--cam", default=None, help='"x,y,z,yawDeg,pitchDeg"')
    ap.add_argument("--time", type=float, default=None, help="simulation time in seconds")
    ap.add_argument("--warm", type=int, default=None, help="simulation-only warm-up steps before the frame (default 150)")
    ap.add_argument("--name", default=None, help="file name stem for --cam shots")
    ap.add_argument("--size", default="2560x1440")
    ap.add_argument("--crops", action="store_true", help="also save four half-size 1:1 quadrant crops")
    ap.add_argument("--view", default=None, help="also save a downscaled copy, e.g. 1280x720")
    ap.add_argument("--flight", default=None, help="t0:t1:fps frames along the scripted fly-through")
    ap.add_argument("--jpg", action="store_true", help="save flight frames as JPEG (quality 0.93)")
    ap.add_argument("--video", default=None, help="encode the flight frames to this mp4 (needs ffmpeg)")
    ap.add_argument("--headed", action="store_true")
    ap.add_argument("--query", default="", help="extra URL query, e.g. 'foo=1'")
    a = ap.parse_args()

    html = (ROOT / a.html).resolve() if not pathlib.Path(a.html).is_absolute() else pathlib.Path(a.html)
    out = (ROOT / a.out).resolve() if not pathlib.Path(a.out).is_absolute() else pathlib.Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    w, h = (int(v) for v in a.size.lower().split("x"))
    errors = []

    with gpu_lock(), sync_playwright() as p:
        browser = p.chromium.launch(channel="chrome", headless=not a.headed, args=CHROME_ARGS)
        page = browser.new_page(viewport={"width": w, "height": h}, device_scale_factor=1)

        def on_console(m):
            if m.type in ("error", "warning"):
                txt = m.text
                print(f"[console.{m.type}] {txt}", file=sys.stderr)
                if m.type == "error":
                    errors.append(txt)
        page.on("console", on_console)
        page.on("pageerror", lambda e: (errors.append(str(e)), print(f"[pageerror] {e}", file=sys.stderr)))
        q = f"?capture=1&w={w}&h={h}" + ("&" + a.query if a.query else "")
        t0 = time.time()
        page.goto(html.as_uri() + q)
        try:
            page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=120000)
        except Exception as e:
            print(f"[capture] page did not become ready: {e}", file=sys.stderr)
            browser.close()
            sys.exit(3)
        err = page.evaluate("BG.error")
        if err:
            print(f"[capture] init error: {err}", file=sys.stderr)
            browser.close()
            sys.exit(3)
        print(f"[capture] ready in {time.time() - t0:.1f}s  {page.evaluate('JSON.stringify(BG.info)')}")

        def shot(opts, path, crops=a.crops, view=a.view):
            t1 = time.time()
            url = page.evaluate("o => BG.shot(o)", opts)
            save(url, path, crops, view)
            touch()
            print(f"[capture] {path.relative_to(ROOT) if path.is_relative_to(ROOT) else path}  ({time.time() - t1:.1f}s)")

        base = {}
        if a.time is not None:
            base["time"] = a.time
        if a.warm is not None:
            base["warm"] = a.warm
        if a.pose:
            idx = range(6) if a.pose == "all" else [int(v) for v in a.pose.split(",")]
            for i in idx:
                shot({**base, "pose": i}, out / f"pose{i}.png")
        if a.cam:
            c = [float(v) for v in a.cam.split(",")]
            shot({**base, "cam": c}, out / f"{a.name or 'cam'}.png")
        if a.flight:
            t_0, t_1, fps = (float(v) for v in a.flight.split(":"))
            n = int(round((t_1 - t_0) * fps))
            ext, typ = ("jpg", "image/jpeg") if a.jpg else ("png", "image/png")
            names = []
            for k in range(n):
                t = t_0 + k / fps
                o = {"flight": t, "time": t, "dt": 1 / fps, "type": typ, "quality": 0.93}
                if k:
                    o["keep"] = True
                elif a.warm is not None:
                    o["warm"] = a.warm
                f = out / f"f{k:05d}.{ext}"
                shot(o, f)
                names.append(f)
            if a.video and names:
                vid = out / a.video
                subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(fps), "-i", str(out / f"f%05d.{ext}"),
                                "-c:v", "libx264", "-crf", "15", "-preset", "slow", "-pix_fmt", "yuv420p", str(vid)], check=True)
                print(f"[capture] video {vid}")
        browser.close()
    if errors:
        print(f"[capture] {len(errors)} error(s) reported by the page", file=sys.stderr)
        sys.exit(2)


if __name__ == "__main__":
    main()
