#!/usr/bin/env python
"""Open a game prototype in a headless Chrome with the real GPU, start it, let a bot fly it and save screenshots.

  python games/action-lib/play.py build/proto-a.html --bot games/action-proto-a/bot.js --out /tmp/x --seconds 20 --every 2
  ... --video /tmp/x/clip.mp4   records the page (Chrome's screencast, encoded by ffmpeg) for the whole run

The bot is a script that defines window.BOT(): it is called before every frame and flies through GAME.IN / GAME.P.
"""
import argparse, base64, pathlib, shutil, subprocess, sys, time

ROOT = pathlib.Path(__file__).resolve().parent.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("html")
    ap.add_argument("--bot")
    ap.add_argument("--out", required=True)
    ap.add_argument("--seconds", type=float, default=15)
    ap.add_argument("--every", type=float, default=3, help="a screenshot every so many seconds")
    ap.add_argument("--size", default="1440x900")
    ap.add_argument("--video")
    ap.add_argument("--title", action="store_true", help="also a screenshot of the title screen")
    ap.add_argument("--js", help="script to run once the game has started")
    ap.add_argument("--query", default="")
    a = ap.parse_args()
    out = pathlib.Path(a.out); out.mkdir(parents=True, exist_ok=True)
    w, h = (int(v) for v in a.size.split("x"))
    with gpu_lock(), sync_playwright() as p, chrome(p, ["--force-color-profile=srgb", "--autoplay-policy=no-user-gesture-required"]) as browser:
        ctx = browser.new_context(viewport={"width": w, "height": h}, device_scale_factor=1)
        block_analytics(ctx)
        page = ctx.new_page()
        errors = collect_errors(page)
        page.on("console", lambda m: m.type == "error" and print("[console.error]", m.text[:900], file=sys.stderr, flush=True))
        page.on("pageerror", lambda e: print("[pageerror]", str(e)[:900], file=sys.stderr, flush=True))
        page.goto((ROOT / a.html).as_uri() + ("?" + a.query if a.query else ""))
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=60000)
        info = page.evaluate("JSON.stringify(BG.info || BG.error)")
        print("ready:", info)
        time.sleep(1.0)
        if a.title:
            page.screenshot(path=str(out / "title.png"))
        if a.bot:
            page.add_script_tag(content=pathlib.Path(a.bot).read_text())
            page.evaluate("(() => { const f = () => { requestAnimationFrame(f); try { window.BOT && BOT(); } catch (e) { console.error('bot: ' + e); } }; f(); })()")
        if "demo" not in a.query:
            page.mouse.move(w / 2, h / 2)
            page.mouse.click(w / 2, h / 2)
        if a.js:
            page.evaluate(pathlib.Path(a.js).read_text())
        frames = []
        if a.video:
            (out / "_video").mkdir(exist_ok=True)
            cdp = ctx.new_cdp_session(page)

            def on_frame(f):
                path = out / "_video" / f"{len(frames):05d}.jpg"
                path.write_bytes(base64.b64decode(f["data"]))
                frames.append((path, f["metadata"]["timestamp"]))
                cdp.send("Page.screencastFrameAck", {"sessionId": f["sessionId"]})
            cdp.on("Page.screencastFrame", on_frame)
            cdp.send("Page.startScreencast", {"format": "jpeg", "quality": 88, "maxWidth": w, "maxHeight": h, "everyNthFrame": 1})
        t0 = time.time(); n = 0; f0 = page.evaluate("BG.frameCount()")
        if a.video:                                # one wait: a call into the page while frames arrive can deadlock with their acknowledgements
            page.wait_for_timeout(a.seconds * 1000)
        while time.time() - t0 < a.seconds:
            page.wait_for_timeout(a.every * 1000)        # (not time.sleep: the screencast's frames come in through Playwright's loop)
            if not a.video:
                page.screenshot(path=str(out / f"play{n:02d}.png")); n += 1
            print(f"{time.time() - t0:5.1f}s", page.evaluate("JSON.stringify({S: Array.from(GAME.S, x => +x.toFixed(2)), p: Array.from(GAME.P.subarray(0, 7), x => +x.toFixed(1)), alt: +GAME.P[13].toFixed(2)})"))
        f1 = page.evaluate("BG.frameCount()")
        print(f"fps {(f1 - f0) / (time.time() - t0):.1f}  error: {page.evaluate('BG.error')}")
        if not a.video:
            page.screenshot(path=str(out / "end.png"))
        if a.video:
            cdp.send("Page.stopScreencast")
        ctx.close()
        if a.video and len(frames) > 2:
            lst = out / "_video" / "list.txt"
            lines = []
            for (path, t), (_, t1) in zip(frames, frames[1:] + [(None, frames[-1][1] + 0.04)]):
                lines += [f"file '{path}'", f"duration {max(t1 - t, 0.001):.4f}"]
            lst.write_text("\n".join(lines) + "\n")
            r = subprocess.run(["ffmpeg", "-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", str(lst), "-vf", "fps=30,scale=trunc(iw/2)*2:trunc(ih/2)*2",
                                "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "24", "-movflags", "+faststart", a.video])
            if r.returncode:
                sys.exit("ffmpeg failed")
            print(f"video: {len(frames)} frames in {frames[-1][1] - frames[0][1]:.1f} s -> {a.video}")
            shutil.rmtree(out / "_video")
        for e in errors:
            print("[error]", e[:600], file=sys.stderr)
        sys.exit(2 if errors else 0)


if __name__ == "__main__":
    main()
