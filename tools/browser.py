"""Start Chrome for the checks, on Windows and Linux, with the real GPU and without the analytics.

Chrome is looked up in this order: the CHROME environment variable, the installed Chrome (Playwright's channel "chrome"),
a chromium on PATH, Playwright's own Chromium.  On Linux WebGPU reaches the GPU only through Vulkan: without LINUX_GPU a
headless Chrome falls back to SwiftShader, which draws on the CPU (other pixels, ten times as slow to start), silently.
"""
import contextlib, os, shutil, sys

from playwright.sync_api import Error

BLOCK = ("gc.zgo.at", "goatcounter.com")
KEEP_AWAKE = ["--disable-background-timer-throttling", "--disable-renderer-backgrounding", "--disable-backgrounding-occluded-windows",
              "--force-device-scale-factor=1"]
# Chrome takes the last --enable-features it is given, so this can be added after a list that has one of its own
LINUX_GPU = ["--use-angle=vulkan", "--enable-features=WebGPUDeveloperFeatures,Vulkan"] if sys.platform.startswith("linux") else []
WEBGPU = ["--enable-unsafe-webgpu", "--ignore-gpu-blocklist", "--enable-features=WebGPUDeveloperFeatures", *LINUX_GPU]


def _candidates():
    if os.environ.get("CHROME"):
        yield {"executable_path": os.environ["CHROME"]}
        return
    yield {"channel": "chrome"}
    for name in ("chromium", "chromium-browser"):
        if shutil.which(name):
            yield {"executable_path": shutil.which(name)}
    yield {}


@contextlib.contextmanager
def chrome(p, args=(), gpu=True, headless=True):
    """A Chrome (headless unless told otherwise) that is closed whatever happens in the with-block."""
    args = KEEP_AWAKE + (WEBGPU if gpu else []) + list(args)
    browser, why = None, []
    for how in _candidates():
        try:
            browser = p.chromium.launch(headless=headless, args=args, **how)
            break
        except Error as e:
            why.append(f"{how or 'bundled'}: {str(e).splitlines()[0]}")
    if not browser:
        sys.exit("no Chrome found (set CHROME to its path):\n  " + "\n  ".join(why))
    try:
        yield browser
    finally:
        browser.close()


def block_analytics(ctx):
    """Abort every request to GoatCounter from the pages of this browser context."""
    ctx.route(lambda url: any(h in url for h in BLOCK), lambda r: r.abort())


def collect_errors(page):
    """-> a list that fills with the page's exceptions and console errors (GPU errors too), without what the blocked analytics cause."""
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.on("console", lambda m: m.type == "error" and not any(x in m.location.get("url", "") for x in BLOCK) and errors.append(m.text))
    return errors
