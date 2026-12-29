#!/usr/bin/env python
"""Vertical (9:16) social reel rendered frame-by-frame from the engine (deterministic, no screen recording).

  python tools/reel.py meadow.html --sheet build/reel_sheet.png          storyboard: a portrait frame every 2 s of the flight
  python tools/reel.py meadow.html --out assets/reel.mp4 --seg 2:9 --seg 20:27 ...   render segments (flight seconds) + titles

A segment is "t0:t1[:slow]" (flight seconds of the scripted path) or "bf:i:t0:t1[:slow]": a chase camera that follows
butterfly i (shaders/fauna.inc.wgsl) from behind over simulation seconds t0..t1 (tools/js/chase.js).

Each segment is rendered at --fps with motion slowed by --slow (simulation and camera time both scaled), segments are
joined with cross-fades, and an opening title and closing URL card are drawn with ffmpeg.
The soundtrack is the scene's own procedural audio (src/audio.js) rendered offline along the same camera path
(at normal speed, the ambience is not slowed); --mute leaves it out.
"""
import argparse, base64, io, json, pathlib, subprocess, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from gpulock import gpu_lock  # noqa: E402
from browser import block_analytics, chrome  # noqa: E402
from capture import CHROME_ARGS  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402
from PIL import Image  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
W, H = 1080, 1920
FONT = "C\\:/Windows/Fonts/georgiai.ttf"
FONT2 = "C\\:/Windows/Fonts/segoeui.ttf"


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("html")
    ap.add_argument("--sheet")
    ap.add_argument("--out")
    ap.add_argument("--seg", action="append", default=[], help="t0:t1 in flight seconds")
    ap.add_argument("--fps", type=int, default=30)
    ap.add_argument("--slow", type=float, default=0.6, help="playback speed factor of the flight (0.6 = slow motion)")
    ap.add_argument("--fade", type=float, default=0.8)
    ap.add_argument("--gentle", action="store_true", help="lower peak load: 2 encoder threads, a faster x264 preset and a short pause after every frame")
    ap.add_argument("--mute", action="store_true", help="no soundtrack")
    ap.add_argument("--reuse", action="store_true", help="reuse already rendered segment files")
    a = ap.parse_args()
    thr = ["-threads", "2"] if a.gentle else []
    html = (ROOT / a.html).resolve()
    tmp = ROOT / "build" / "reel"
    tmp.mkdir(parents=True, exist_ok=True)
    with gpu_lock(), sync_playwright() as p, chrome(p, CHROME_ARGS) as b:
        page = b.new_page(viewport={"width": W, "height": H}, device_scale_factor=1)
        block_analytics(page.context)
        page.on("console", lambda m: m.type == "error" and print("[console.error]", m.text, file=sys.stderr))
        page.goto(html.as_uri() + f"?capture=1&w={W}&h={H}")
        page.wait_for_function("window.BG && (BG.ready || BG.error)", timeout=180000)
        shot = lambda o: page.evaluate("o => BG.shot(o)", o)  # noqa: E731
        if a.sheet:
            th = []
            for t in range(0, 60, 2):
                th.append(Image.open(io.BytesIO(base64.b64decode(shot({"flight": t, "time": t, "warm": 60}).split(",", 1)[1]))).convert("RGB").resize((216, 384)))
            if page.evaluate("BG.error"):          # the GPU was lost: the frames are black
                sys.exit(f"no sheet: {page.evaluate('BG.error')}")
            s = Image.new("RGB", (216 * 10 + 18, 384 * 3 + 4), (0, 0, 0))
            for i, im in enumerate(th):
                s.paste(im, ((i % 10) * 218, (i // 10) * 386))
            s.save(ROOT / a.sheet)
            print("sheet", a.sheet, "(frame i = flight second 2*i, row-major)")
        page.add_script_tag(path=str(ROOT / "tools" / "js" / "chase.js"))

        def parse(sg):
            v = sg.split(":")
            bf = v[0] == "bf"
            if bf:
                v = v[1:]
            i = int(v.pop(0)) if bf else -1
            return {"bf": i, "t0": float(v[0]), "t1": float(v[1]), "slow": float(v[2]) if len(v) > 2 else a.slow}

        def view(g, t):  # shot options for simulation second t of segment g
            if g["bf"] < 0:
                return {"flight": t, "time": t}
            return {"cam": page.evaluate("a => __chase.cam(a[0], a[1])", [g["bf"], t]), "time": t}

        segs = [parse(sg) for sg in a.seg]
        parts = []
        for k, g in enumerate(segs):
            t0, t1, slow = g["t0"], g["t1"], g["slow"]
            n = int(round((t1 - t0) / slow * a.fps))
            dt = slow / a.fps
            f = tmp / f"seg{k}.mp4"
            if a.reuse and f.exists():
                parts.append((f, n / a.fps)); continue
            part = tmp / f"seg{k}.part.mp4"              # it gets its name when it is whole: --reuse takes what has the name
            ff = subprocess.Popen(["ffmpeg", "-y", "-loglevel", "error", "-f", "image2pipe", "-framerate", str(a.fps), "-c:v", "mjpeg", "-i", "-",
                                   "-c:v", "libx264", "-crf", "12", "-preset", "veryfast" if a.gentle else "medium", *thr, "-pix_fmt", "yuv420p", str(part)], stdin=subprocess.PIPE)
            t_start = time.time()
            try:
                for i in range(n):
                    t = t0 + i * dt
                    o = {**view(g, t), "dt": dt, "type": "image/jpeg", "quality": 0.95}
                    if i:
                        o["keep"] = True
                    ff.stdin.write(base64.b64decode(shot(o).split(",", 1)[1]))
                    if a.gentle:
                        time.sleep(0.12)
            finally:
                try:
                    ff.stdin.close()
                finally:
                    code = ff.wait()
            lost = page.evaluate("BG.error")     # set when the GPU is lost, also in the middle: the frames are black then
            if code or lost:
                sys.exit(f"segment {k} failed: " + (lost or f"ffmpeg ended with code {code}"))
            part.replace(f)
            parts.append((f, n / a.fps))
            print(f"segment {k} {a.seg[k]}: {n} frames in {time.time() - t_start:.0f}s")
        wav = None
        if parts and not a.mute:
            # reel timeline -> (segment, flight second), sampled every 0.1 s; the later segment wins in a cross-fade
            starts, off = [], 0.0
            for k, (_, d) in enumerate(parts):
                starts.append(off); off += d - a.fade
            total = off + a.fade
            path = []
            for i in range(int(total / 0.1) + 1):
                tau = i * 0.1
                k = max(j for j in range(len(starts)) if starts[j] <= tau)
                g = segs[k]
                t = g["t0"] + (tau - starts[k]) * g["slow"]
                v = view(g, t)
                x, y, z = v["cam"][:3] if "cam" in v else page.evaluate("t => BG.flightPos(t)", t)
                path.append([x, y, z, t])
            t_start = time.time()
            wav = tmp / "audio.wav"
            wav.write_bytes(base64.b64decode(page.evaluate("p => BG.audioRender(p)", path)))
            print(f"soundtrack {total:.1f}s in {time.time() - t_start:.0f}s")
    if not a.out or not parts:
        return
    # cross-fade the segments, then titles
    inputs, chain, last, off = [], [], "0:v", parts[0][1]
    for f, _ in parts:
        inputs += ["-i", str(f)]
    for k in range(1, len(parts)):
        o = f"x{k}"
        chain.append(f"[{last}][{k}:v]xfade=transition=fade:duration={a.fade}:offset={off - a.fade:.3f}[{o}]")
        last, off = o, off - a.fade + parts[k][1]
    total = off
    title = (f"drawtext=fontfile='{FONT}':text='Butterfly Meadow':fontsize=118:fontcolor=white:x=(w-text_w)/2:y=h*0.17:"
             f"shadowcolor=black@0.55:shadowx=0:shadowy=3:alpha='if(lt(t,0.6),0,if(lt(t,1.4),(t-0.6)/0.8,if(lt(t,3.6),1,if(lt(t,4.4),(4.4-t)/0.8,0))))',"
             f"drawtext=fontfile='{FONT2}':text='THROUGH THE SENSES OF A BUTTERFLY':fontsize=34:fontcolor=white:borderw=2:bordercolor=black@0.45:x=(w-text_w)/2:y=h*0.17+150:"
             f"shadowcolor=black@0.6:shadowx=0:shadowy=2:alpha='if(lt(t,1.0),0,if(lt(t,1.8),(t-1.0)/0.8,if(lt(t,3.6),1,if(lt(t,4.4),(4.4-t)/0.8,0))))',"
             f"drawtext=fontfile='{FONT}':text='Fly it in your browser':fontsize=72:fontcolor=white:box=1:boxcolor=black@0.38:boxborderw=28:x=(w-text_w)/2:y=h*0.40:"
             f"shadowcolor=black@0.6:shadowx=0:shadowy=3:alpha='if(lt(t,{total - 3.4:.2f}),0,min(1,(t-{total - 3.4:.2f})/0.7))',"
             f"drawtext=fontfile='{FONT2}':text='h0bb3.github.io/butterfly-garden':fontsize=40:fontcolor=0xffd98a:box=1:boxcolor=black@0.38:boxborderw=20:x=(w-text_w)/2:y=h*0.40+110:"
             f"shadowcolor=black@0.6:shadowx=0:shadowy=2:alpha='if(lt(t,{total - 3.0:.2f}),0,min(1,(t-{total - 3.0:.2f})/0.7))',"
             f"fade=t=in:st=0:d=0.6,fade=t=out:st={total - 0.6:.2f}:d=0.6")
    graph = ";".join(chain + [f"[{last}]{title}[v]"])
    out = (ROOT / a.out)
    out.parent.mkdir(parents=True, exist_ok=True)
    audio = []
    if wav:
        inputs += ["-i", str(wav)]
        graph += f";[{len(parts)}:a]atrim=0:{total:.3f},loudnorm=I=-16:TP=-1.5:LRA=11,afade=t=in:st=0:d=1.2,afade=t=out:st={total - 1.2:.2f}:d=1.2[a]"
        audio = ["-map", "[a]", "-c:a", "aac", "-b:a", "192k"]
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *inputs, "-filter_complex", graph, "-map", "[v]", *audio, "-c:v", "libx264", "-profile:v", "high",
                    "-level", "4.1", "-crf", "23", "-maxrate", "4M", "-bufsize", "8M", "-preset", "slow", *thr, "-pix_fmt", "yuv420p", "-movflags", "+faststart",
                    "-r", str(a.fps), str(out)], check=True)
    print(f"reel {out}  {total:.1f}s  {out.stat().st_size / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
