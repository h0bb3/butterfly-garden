#!/usr/bin/env python
"""What the three games tell GoatCounter, checked without telling it anything.

  python tools/countcheck.py            the built pages in games/, served from this folder
  python tools/countcheck.py --live     the published pages: the same bytes as here, and they count from there
  python tools/countcheck.py --only glimmer

count.js is replaced by a stub that notes what the page hands it, and every request to GoatCounter itself is aborted.
What is checked for each game: its page carries the landing page's tag, once; a visit is one page view; the first round
begun is one "<game>-play"; a round played to its end and begun again is one "<game>-again", and a third round adds
nothing; without WebGPU (plain http on a host that is not localhost) the page sends one "<game>-error" with its message
and nothing under the meadow's name, and still shows its way back when the script is blocked or count() throws; a phone,
which is only told that the game needs keys, sends no event, and neither does Kaleidoscope flying itself (?demo).
Exit code 1 if anything fails.  The parts with WebGPU are skipped where there is no GPU.
"""
import argparse, json, pathlib, re, sys, time, urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
from browser import BLOCK, chrome, collect_errors  # noqa: E402
from check import has_gpu, serve  # noqa: E402
from gpulock import gpu_lock  # noqa: E402
from playwright.sync_api import sync_playwright  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
LIVE = "https://h0bb3.github.io/butterfly-garden/"
GAMES = ("glimmer", "kaleidoscope", "meadow-lens")
TAG = re.compile(r'<script data-goatcounter="[^"]*"[^>]*></script>')
READY = "window.BG && (BG.ready || BG.error)"
# what count.js does that matters here: one page view when it has loaded, and goatcounter.count() for the events
STUB = """window.GC = [{path: location.pathname, event: false}];
window.goatcounter = {count: v => window.GC.push({path: v.path, title: v.title, event: !!v.event})};"""
# count.js reads localStorage; where the browser refuses that, count() throws
THROWS = "window.goatcounter = {count() { throw new DOMException('The operation is insecure.', 'SecurityError'); }};"
fails = []


def ok(cond, what, detail=""):
    print(("  ok    " if cond else "  FAIL  ") + what + (f"   {detail}" if detail and not cond else ""), flush=True)
    if not cond:
        fails.append(what)


def open_page(b, url, w=1440, h=900, phone=False, stub=STUB):
    """stub: what stands in for count.js; None: the script is blocked, as an ad blocker does."""
    ctx = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=1, has_touch=phone, is_mobile=phone)
    ctx.route(lambda u: any(x in u for x in BLOCK), lambda r: r.abort())
    if stub:
        ctx.route("https://gc.zgo.at/count.js", lambda r: r.fulfill(content_type="application/javascript", body=stub))      # (the last route added is asked first)
    page = ctx.new_page()
    errors = collect_errors(page)
    page.goto(url)
    return page, errors


def sent(page):
    """-> the names of the events so far, and the number of page views."""
    got = json.loads(page.evaluate("JSON.stringify(window.GC || null)"))
    if got is None:
        return None, 0
    return [g["path"] for g in got if g["event"]], sum(not g["event"] for g in got)


def settle(page, s=0.4):
    page.wait_for_timeout(int(s * 1000))


# ---- a round begun, ended and begun again, in each game's own way; each -> what to wait for before looking ----
def glimmer(page):
    yield lambda: page.keyboard.press("Enter"), "BG.game.GS[0] === 1"
    # dawn at once: the result is shown five seconds after the night's end
    yield lambda: page.evaluate("BG.game.GS[5] = 1; BG.game.GT[2] = BG.game.now() - 6"), "BG.game.GS[5] === 2"
    yield lambda: page.keyboard.press("Enter"), "BG.game.GS[16] === 1 && BG.game.GS[5] === 0"
    yield lambda: page.evaluate("BG.game.GS[5] = 1; BG.game.GT[2] = BG.game.now() - 6"), "BG.game.GS[5] === 2"
    yield lambda: page.keyboard.press("Enter"), "BG.game.GS[16] === 2 && BG.game.GS[5] === 0"


def kaleidoscope(page):
    night = lambda: page.evaluate("GAME.S[1] = 0.3")      # the day's last third of a second
    again = lambda: (page.wait_for_function("GAME.S[10] > 1.3"), page.keyboard.press("Enter"))     # (the end screen takes no key at first)
    yield lambda: page.keyboard.press("Enter"), "GAME.S[0] === 1"
    yield night, "GAME.S[0] === 2"
    yield again, "GAME.S[0] === 1"
    yield night, "GAME.S[0] === 2"
    yield again, "GAME.S[0] === 1"


def meadow_lens(page):
    def photo():      # one photo on the roll, seen in the journal
        page.evaluate("BG.game._debug.snapSync()")
        page.evaluate("BG.game._debug.openJournal(true)")
    one = "/\\(1 \\/ 12\\)/.test(document.getElementById('jTitle').textContent)"
    loaded = "document.getElementById('toast').textContent.startsWith('Roll #%d loaded')"
    yield lambda: page.click("#startBtn"), "!document.getElementById('hud').classList.contains('hidden')"
    yield photo, one
    yield lambda: page.click("#jReset"), loaded % 2
    yield photo, one
    yield lambda: page.click("#jReset"), loaded % 3


PLAY = {"glimmer": glimmer, "kaleidoscope": kaleidoscope, "meadow-lens": meadow_lens}


def play(b, name, url):
    page, errors = open_page(b, url)
    page.wait_for_function(READY, timeout=120000)
    ok(page.evaluate("BG.ready && !BG.error"), f"{name}: ready", page.evaluate("BG.error"))
    settle(page, 1)
    ok(sent(page) == ([], 1), f"{name}: a visit is one page view and no event", sent(page))
    want = [[f"{name}-play"], [f"{name}-play"], [f"{name}-play", f"{name}-again"], [f"{name}-play", f"{name}-again"], [f"{name}-play", f"{name}-again"]]
    what = ["the first round begun is one play", "its end adds nothing", "the second round begun is one again", "its end adds nothing", "a third round adds nothing"]
    for (act, until), w, text in zip(PLAY[name](page), want, what):
        act()
        try:
            page.wait_for_function(until, timeout=30000)
        except Exception as e:
            ok(False, f"{name}: {text}", f"never came: {until} ({str(e).splitlines()[0]})")
            break
        settle(page)
        ok(sent(page)[0] == w, f"{name}: {text}", sent(page))
    if name == "meadow-lens":       # a new roll over an empty one is no second round
        page.context.close()
        page, errors = open_page(b, url)
        page.wait_for_function(READY, timeout=120000)
        page.click("#startBtn")
        page.evaluate("BG.game._debug.openJournal(true)")
        page.click("#jReset")
        settle(page)
        ok(sent(page)[0] == [f"{name}-play"], f"{name}: a new roll with no photo on the old one is no again", sent(page))
    ok(sent(page)[1] == 1, f"{name}: still one page view")
    ok(not page.evaluate("BG.error") and not errors, f"{name}: no errors", [page.evaluate("BG.error"), errors])
    page.context.close()
    if name == "kaleidoscope":      # the game flying itself is nobody's round
        page, errors = open_page(b, url + "?demo")
        page.wait_for_function("window.GAME && GAME.S[0] === 1", timeout=120000)
        settle(page)
        ok(sent(page) == ([], 1), f"{name}: ?demo begins by itself and sends no event", sent(page))
        page.context.close()
    # a narrow window with WebGPU: the game, or its word that it needs a wider one, and nothing counted but the visit
    page, errors = open_page(b, url, 390, 844)
    page.wait_for_function(READY, timeout=120000)
    settle(page, 1)
    ok(sent(page) == ([], 1) and not errors, f"{name}: at 390x844 one page view, no event and no errors", [sent(page), errors])
    page.context.close()


def nogpu(b, name, site, w, h):
    page, errors = open_page(b, f"{site}games/{name}/", w, h)
    page.wait_for_function("window.BG && BG.error", timeout=20000)
    page.wait_for_function("document.readyState === 'complete'")
    settle(page)
    names, views = sent(page)
    got = json.loads(page.evaluate("JSON.stringify(window.GC)"))
    ok(not page.evaluate("!!navigator.gpu") and not errors, f"{name}: {w}x{h} without WebGPU, no errors", errors)
    if name == "meadow-lens" and w < 640:      # (it takes a narrow window for a phone)
        ok(names == [] and views == 1, f"{name}: {w}x{h} is told it needs a desktop: one page view and no event", got)
    else:
        ok(names == [f"{name}-error"] and views == 1, f"{name}: {w}x{h} without WebGPU one page view and one {name}-error", got)
        ok(any(g["event"] and g["title"] == page.evaluate("BG.error") for g in got), f"{name}: the event says what the page says", got)
    page.context.close()


def unsent(b, name, site):
    """The page's way back is there whatever becomes of the counting: its script blocked, or a count() that throws."""
    for stub, how in ((None, "the script blocked"), (THROWS, "a count() that throws")):
        page, errors = open_page(b, f"{site}games/{name}/", stub=stub)
        page.wait_for_function("window.BG && BG.error", timeout=20000)
        page.wait_for_function("document.readyState === 'complete'")
        settle(page)
        text = page.inner_text("#o")
        back = page.evaluate("""(() => { const a = document.querySelector('#o a[href="../../"]'), r = a && a.getBoundingClientRect();
            return !!a && document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === a; })()""")
        ok("WebGPU" in text and back and not errors, f"{name}: with {how} the page still says what it needs and leads back", [text[:120], back, errors])
        page.context.close()


def phone(b, name, site):
    page, _ = open_page(b, f"{site}games/{name}/", 390, 844, phone=True)
    page.wait_for_selector('a[href="../../"]', timeout=20000)
    page.wait_for_function("document.readyState === 'complete'")
    settle(page)
    ok(sent(page) == ([], 1), f"{name}: a phone is one page view and no event", sent(page))
    page.context.close()


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--live", action="store_true")
    ap.add_argument("--only", default="")
    a = ap.parse_args()
    games = [g for g in GAMES if not a.only or g in a.only.split(",")]
    tag = TAG.findall((ROOT / "index.html").read_text(encoding="utf-8"))
    ok(len(tag) == 1, "the landing page has one GoatCounter tag", tag)
    for g in games:
        data = (ROOT / "games" / g / "index.html").read_bytes()
        ok(TAG.findall(data.decode("utf-8")) == tag, f"{g}: the page carries the landing page's tag, once")
        if a.live:
            with urllib.request.urlopen(f"{LIVE}games/{g}/?{time.time():.0f}", timeout=30) as r:
                ok(r.read() == data, f"{g}: the published page is the one here")
    skipped = ""
    with gpu_lock(), serve(ROOT) as port:
        gpu = has_gpu()       # (a browser of its own: before the one here is started)
        with sync_playwright() as p:
            if gpu:
                with chrome(p) as b:
                    for g in games:
                        play(b, g, f"{LIVE}games/{g}/" if a.live else f"http://127.0.0.1:{port}/games/{g}/")
            else:
                skipped = "   skipped: the rounds (no GPU)"
            # WebGPU is really gone only on plain http and a host that is not localhost (AGENTS.md)
            with chrome(p, ["--host-resolver-rules=MAP meadow.test 127.0.0.1"], gpu=False) as b:
                for g in games:
                    for w, h in ((1440, 900), (390, 844)):
                        nogpu(b, g, f"http://meadow.test:{port}/", w, h)
                    unsent(b, g, f"http://meadow.test:{port}/")
                    phone(b, g, f"http://meadow.test:{port}/")
    print(("\nall passed" if not fails else f"\n{len(fails)} FAILED: " + "; ".join(fails)) + skipped)
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
