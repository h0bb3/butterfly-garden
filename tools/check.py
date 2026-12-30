#!/usr/bin/env python
"""Every automatic check of the site in one command, headless, in about two minutes.  Exit code 0 only if all passed.

  python tools/check.py                    the working tree, scene compared with origin/main
  python tools/check.py --base HEAD~3      ... with another commit
  python tools/check.py --base none        the scene is meant to look different: do not compare
  python tools/check.py --live             the published site: the same bytes as here, and it works from there
  python tools/check.py --only landing,nogpu

Parts (run side by side, each in its own process; at most two use the GPU at once):
  build     meadow.html is what src/ builds to; its size is right in index.html and README.md
  landing   index.html at 320, 390 and 1440 px: no errors, no sideways scroll, no animation frames while the hero is out of view
  nogpu     both pages in a browser without WebGPU: a message and links that can be clicked, never stuck at "waking the meadow"
  play      meadow.html with WebGPU at 1440 and as a phone at 390: starts, flies, ?fly and ?night, F / V / N light the touch buttons;
            a key press while it loads does not start the sound too early
  pixels    BG.shot({pose: 0}) by day and by night gives the same image as --base, rendered here on the same machine
  sound     the soundtrack makes the same Web Audio calls as --base (its rendering differs from run to run, the calls do not)
  alloc     no JavaScript allocations per frame from the page's own code (tools/alloccheck.py)
  allocsound   the same with the sound running: at most SOUND_BUDGET
  games     what the three games tell GoatCounter (tools/countcheck.py): a visit, a round begun, a round begun again
From play on they need a GPU, and are reported as skipped where there is none.  Screenshots go to shots/check/.
"""
import argparse, concurrent.futures, contextlib, functools, hashlib, http.server, os, pathlib, re, subprocess, sys, threading, time, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import block_analytics, chrome, collect_errors  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
WORK, SHOTS = ROOT / "build" / "check", ROOT / "shots" / "check"
LIVE = "https://h0bb3.github.io/butterfly-garden/"
SOUND_BUDGET = 160      # B/frame: the numbers handed to AudioParams 10 times a second, and the notes the birds and crickets happen to sing
READY = "window.BG && (BG.ready || BG.error)"
failed = False


def ok(cond, what, detail=""):
    global failed
    failed |= not cond
    print(("  ok    " if cond else "  FAIL  ") + what + (f"   {detail}" if detail and not cond else ""), flush=True)


@contextlib.contextmanager
def serve(folder):
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(folder)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    try:
        yield srv.server_port
    finally:
        srv.shutdown()
        srv.server_close()


def open_page(b, url, w, h, phone=False, init=None):
    """-> page, list of its errors (what the blocked analytics cause is left out)."""
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, has_touch=phone, is_mobile=phone)
    block_analytics(ctx)
    page = ctx.new_page()
    errors = collect_errors(page)
    if init:
        page.add_init_script(init)
    page.goto(url)
    return page, errors


# ---------------- the parts; each gets the folder with the two pages and the address they are opened from ----------------
def build(folder, url, base):
    out = WORK / "meadow.html"
    subprocess.run([sys.executable, str(ROOT / "tools" / "build.py"), "--out", str(out.relative_to(ROOT))], check=True, stdout=subprocess.DEVNULL)
    data = (folder / "meadow.html").read_bytes()
    ok(out.read_bytes() == data, "meadow.html is what src/ builds to", "run tools/build.py and commit meadow.html")
    if url == LIVE:
        ok((folder / "index.html").read_bytes() == (ROOT / "index.html").read_bytes(), "the published index.html is the one here")
    kb = str(round(len(data) / 1024))
    for name, n in (("index.html", 3), ("README.md", 1)):
        said = re.findall(r"(\d+)(?: |&nbsp;)KB", (ROOT / name).read_text(encoding="utf-8"))
        ok(len(said) >= n and set(said) == {kb}, f"{name} says {kb} KB", f"it says {said}")


def landing(folder, url, base):
    count = "window.rafs = 0; { const o = window.requestAnimationFrame; window.requestAnimationFrame = f => { rafs++; return o(f); }; }"
    with sync_playwright() as p, chrome(p, gpu=False) as b:
        for w, h in ((320, 568), (390, 844), (1440, 900)):
            page, errors = open_page(b, url + "index.html", w, h, init=count)

            def frames():
                page.wait_for_timeout(300)
                n = page.evaluate("rafs")
                page.wait_for_timeout(700)
                return page.evaluate("rafs") - n
            wide = page.evaluate("[document.documentElement.scrollWidth, document.documentElement.clientWidth, document.body.scrollWidth]")
            ok(wide[0] <= wide[1] and wide[2] <= wide[1], f"{w} px: no sideways scroll", wide)
            shown = frames()
            page.evaluate("document.querySelector('.stats').scrollIntoView({behavior: 'instant', block: 'center'})")
            out = frames()
            page.wait_for_timeout(1300)     # the cards fade in
            page.screenshot(path=str(SHOTS / f"stats-{w}.png"))
            page.evaluate("scrollTo({top: 0, behavior: 'instant'})")
            back = frames()
            page.evaluate("Object.defineProperty(document, 'hidden', {value: true}); document.dispatchEvent(new Event('visibilitychange'))")
            hidden = frames()
            ok(shown > 5 and back > 5 and out == 0 and hidden == 0, f"{w} px: animation frames only while the hero shows", [shown, out, back, hidden])
            page.screenshot(path=str(SHOTS / f"landing-{w}.png"))
            ok(not errors, f"{w} px: no errors", errors)
            page.context.close()


def nogpu(folder, url, base):
    # WebGPU is really gone only on plain http and a host that is not localhost (AGENTS.md)
    with serve(folder) as port, sync_playwright() as p, chrome(p, ["--host-resolver-rules=MAP meadow.test 127.0.0.1"], gpu=False) as b:
        site = f"http://meadow.test:{port}/"
        for w, h in ((390, 844), (1440, 900)):
            page, errors = open_page(b, site + "meadow.html", w, h)
            page.wait_for_selector(".nx a", timeout=15000)
            ok(page.evaluate("!navigator.gpu && typeof GPUAdapter === 'undefined'"), f"{w} px: this browser has no WebGPU")
            text = page.inner_text("#m")
            ok("needs WebGPU" in text and "waking" not in text, f"{w} px: the meadow says what it needs", text)
            links = page.evaluate("""[...document.querySelectorAll('.nx a')].map(a => { const r = a.getBoundingClientRect();
                return [a.getAttribute('href'), document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === a]; })""")
            ok(sorted(links) == [["./", True], ["https://youtube.com/shorts/vNM59NTJwj4", True]], f"{w} px: both links can be clicked", links)
            ok(not errors, f"{w} px: no errors", errors)
            page.screenshot(path=str(SHOTS / f"nogpu-{w}.png"))
            page.click('.nx a[href="./"]')
            page.wait_for_selector(".nogpu .film", timeout=15000)
            ok(page.is_visible(".film") and not page.is_visible(".direct"), f"{w} px: ./ leads to the landing page, which offers the film")
            page.context.close()


def play(folder, url, base):
    with sync_playwright() as p, chrome(p) as b:
        page, errors = open_page(b, url + "meadow.html?fly&night", 1440, 900)
        page.wait_for_function(READY, timeout=60000)
        ok(page.evaluate("BG.ready"), "1440 px: ready", page.evaluate("BG.error"))
        look = "[BG.frameCount(), BG.cam[0], BG.cam[2]]"
        a = page.evaluate(look)
        page.wait_for_timeout(2000)
        z = page.evaluate(look)
        ok(z[0] - a[0] > 10 and abs(z[1] - a[1]) + abs(z[2] - a[2]) > 0.5, "1440 px: ?fly flies by itself", [a, z])
        page.screenshot(path=str(SHOTS / "meadow-1440.png"))
        alive(page, errors, "1440 px")
        page.context.close()

        # keys pressed while it loads wake the sound; the engine's warm-up must not play into it
        page, errors = open_page(b, url + "meadow.html", 640, 360, init="""window.early = 0; window.late = []; { const o = AudioParam.prototype.setTargetAtTime;
            AudioParam.prototype.setTargetAtTime = function (...a) { window.BG && BG.ready ? late.push(a[0]) : early++; return o.apply(this, a); }; }
            // the audio clock 3 s ahead, as on a slow machine: a speed left over from the warm-up then shows (over 40 m/s counts as a jump)
            { const c = BaseAudioContext.prototype, d = Object.getOwnPropertyDescriptor(c, 'currentTime'); Object.defineProperty(c, 'currentTime', { get() { return d.get.call(this) + 3; } }); }""")
        end = time.time() + 30
        while not page.evaluate(READY) and time.time() < end:
            page.keyboard.press("x")
        page.wait_for_timeout(1500)
        early, late = page.evaluate("[early, late]")
        # one call as the sound is built, so it did wake early; then nothing until the page is ready
        ok(early == 1 and len(late) > 50, "a key press while it loads: silent until it is ready, then sound", [early, len(late)])
        # of the mix, the second value is the pitch of the wind, 260 + 300 x gust + 900 x speed / 12 m/s, and the fourth 1500 + 1400 x gust
        ok(len(late) > 3 and abs(late[1] - (260 + 300 * (late[3] - 1500) / 1400)) < 0.01, "a key press while it loads: the sound starts at rest", late[:4])
        alive(page, errors, "a key press while it loads")
        page.context.close()

        page, errors = open_page(b, url + "meadow.html?fly&night", 390, 844, phone=True)
        page.wait_for_function(READY, timeout=60000)
        lit = lambda: page.evaluate("['bf', 'bv', 'bn'].map(i => document.getElementById(i).classList.contains('on') ? i[1] : '-').join('')")
        got = [lit()]
        for k in "fvnfvn":
            page.keyboard.press(k)
            got.append(lit())
        for i in ("#bf", "#bv", "#bn"):
            page.tap(i)
            got.append(lit())
        page.keyboard.press("f")
        got.append(lit())
        want = ["fvn", "-vn", "--n", "---", "f--", "fv-", "fvn", "-vn", "--n", "---", "f--"]
        ok(got == want, "390 px: keys and taps light the same buttons; ?fly and ?night start lit", got)
        page.keyboard.press("v")
        page.wait_for_timeout(500)
        page.screenshot(path=str(SHOTS / "meadow-390.png"))
        alive(page, errors, "390 px")
        page.context.close()


def alive(page, errors, what):
    """The frame loop goes on after the GPU is lost, over a black canvas: BG.error tells."""
    page.wait_for_timeout(300)
    err = page.evaluate("BG.error")
    ok(page.evaluate("BG.ready") and not err and not errors, f"{what}: runs, no errors", [err, *errors])


def both(js, folder, base, w=1280, h=720):
    """Evaluate js in the ?capture page of the base and of the page under test -> the two results."""
    res = []
    with serve(ROOT) as port, sync_playwright() as p, chrome(p) as b:
        base = pathlib.Path(base)
        for f in (base, folder / "meadow.html"):
            page, errors = open_page(b, f"http://127.0.0.1:{port}/{f.relative_to(ROOT).as_posix()}?capture&w={w}&h={h}", w, h)
            page.wait_for_function(READY, timeout=60000)
            res.append(page.evaluate(js))
            alive(page, errors, "the base" if f == base else "this page")
            page.context.close()
    return res


def pixels(folder, url, base):
    old, new = both("async () => [await BG.shot({pose: 0, night: 0}), await BG.shot({pose: 0, night: 1})]", folder, base)
    for i, when in enumerate(("day", "night")):
        a, z = (hashlib.sha256(x[i].encode()).hexdigest()[:16] for x in (old, new))
        ok(a == z and len(new[i]) > 100000, f"pose 0 by {when} is the same image ({z})", f"it was {a}")
    ok(new[0] != new[1], "night is not day")


def sound(folder, url, base):
    old, new = both("""async () => {
      let s = 12345; Math.random = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
      const calls = [], A = AudioParam.prototype;
      for (const m of ['setTargetAtTime', 'setValueAtTime', 'linearRampToValueAtTime']) { const o = A[m]; A[m] = function (...a) { calls.push(m + a); return o.apply(this, a); }; }
      const path = []; for (let i = 0; i < 900; i++) path.push([...BG.flightPos(i / 15), i / 10]);
      await BG.audioRender(path, 8000);
      return calls; }""", folder, base, 320, 240)
    ok(old == new and len(new) > 5000, f"90 s of flight give the same {len(new)} Web Audio calls", f"{len(old)} before, {sum(a != z for a, z in zip(old, new))} differ")


def alloc(folder, url, base, *more):   # its result is the exit code of tools/alloccheck.py
    r = subprocess.run([sys.executable, str(ROOT / "tools" / "alloccheck.py"), str(folder / "meadow.html"), *more], capture_output=True, text=True)
    got = re.findall(r'^\{"bytesPerFrame".*$', r.stdout, re.M)
    ok(r.returncode == 0, ("with sound: " if more else "the scene: ") + (got[0] if got else "no result"), r.stdout + r.stderr)


def games(folder, url, base):   # its result is the exit code of tools/countcheck.py
    r = subprocess.run([sys.executable, str(ROOT / "tools" / "countcheck.py"), *(["--live"] if url == LIVE else [])], capture_output=True, text=True)
    bad = [x for x in (r.stdout + r.stderr).splitlines() if "FAIL" in x or "Error" in x]
    ok(r.returncode == 0, "the three games count a visit, a round begun and a round begun again (tools/countcheck.py)", "\n".join(bad) or r.stdout + r.stderr)


PARTS = {"build": build, "landing": landing, "nogpu": nogpu, "play": play, "pixels": pixels, "sound": sound, "alloc": alloc,
         "allocsound": lambda *a: alloc(*a, "--sound", "--budget", str(SOUND_BUDGET)), "games": games}
GPU = ("alloc", "allocsound", "pixels", "play", "sound", "games")


def has_gpu():
    with serve(ROOT) as port, sync_playwright() as p, chrome(p) as b:
        page = b.new_page()
        page.goto(f"http://127.0.0.1:{port}/assets/hero.jpg")
        arch = page.evaluate("navigator.gpu ? navigator.gpu.requestAdapter().then(a => a && a.info.vendor + ' ' + a.info.architecture) : null")
    print(f"GPU: {arch}")
    return bool(arch) and "swiftshader" not in arch


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--base", default="origin/main")
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--only", default="")
    ap.add_argument("--part", help=argparse.SUPPRESS)
    ap.add_argument("--folder", help=argparse.SUPPRESS)
    ap.add_argument("--url", help=argparse.SUPPRESS)
    a = ap.parse_args()
    if a.part:       # one part, in its own process
        PARTS[a.part](pathlib.Path(a.folder), a.url, a.base)
        sys.exit(1 if failed else 0)

    t0 = time.time()
    only = [x for x in a.only.split(",") if x]
    if set(only) - set(PARTS):
        ap.error(f"--only: the parts are {', '.join(PARTS)}")
    todo, skipped = [x for x in PARTS if not only or x in only], []

    with gpu_lock():      # from here on: the files the parts share are written under the lock too
        for d in (WORK, SHOTS):
            d.mkdir(parents=True, exist_ok=True)
        folder, url = ROOT, ROOT.as_uri() + "/"
        if a.live:
            folder, url = WORK / "live", LIVE
            folder.mkdir(exist_ok=True)
            for name in ("index.html", "meadow.html"):
                with urllib.request.urlopen(f"{LIVE}{name}?{time.time():.0f}", timeout=30) as r:
                    (folder / name).write_bytes(r.read())
        base = "none"
        if a.base != "none":
            base = WORK / "base.html"
            base.write_bytes(subprocess.run(["git", "show", f"{a.base}:meadow.html"], cwd=ROOT, check=True, capture_output=True).stdout)
        else:
            skipped += [x for x in ("pixels", "sound") if x in todo]

        def run(part):
            cmd = [sys.executable, __file__, "--part", part, "--folder", str(folder), "--url", url, "--base", str(base)]
            t = time.time()
            r = subprocess.run(cmd, capture_output=True, text=True, env={**os.environ, "BG_GPU_LOCK": "held"})
            print(f"{part}  ({time.time() - t:.0f} s)\n{r.stdout}{r.stderr}", end="", flush=True)
            return r.returncode == 0

        if set(todo) & set(GPU) and not has_gpu():
            skipped += [x for x in GPU if x in todo]
        todo = [x for x in todo if x not in skipped]
        with concurrent.futures.ThreadPoolExecutor(3) as cpu, concurrent.futures.ThreadPoolExecutor(2) as gpu:
            jobs = {x: (gpu if x in GPU else cpu).submit(run, x) for x in sorted(todo, key=lambda x: GPU.index(x) if x in GPU else -1)}
        bad = [x for x, j in jobs.items() if not j.result()]
    print(f"\n{'FAILED: ' + ', '.join(bad) if bad else 'all passed'}" + (f"   skipped: {', '.join(dict.fromkeys(skipped))}" if skipped else "") + f"   {time.time() - t0:.0f} s")
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
