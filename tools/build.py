#!/usr/bin/env python
"""Build a single self-contained HTML file from src/.

  python tools/build.py                        -> meadow.html (minified, entry src/entry.js)
  python tools/build.py --dev --entry src/dev_base.js --out build/base.html
  python tools/build.py --entry games/x/main.js --shaders games/x/shaders --html games/x/page.html --out games/x/index.html

A game (games/<name>/) has shaders of its own in a folder given with --shaders: they join the programs of src/shaders,
may #include its files, and are exported the same way.  --html is its page: a file with __JS__ where the script goes.

WGSL lives in src/shaders/*.wgsl.  `#include "x.inc.wgsl"` is resolved here (once per program).
Every non-.inc file becomes a named export of the virtual module '@shaders'
(file grass.wgsl -> `import { grass } from '@shaders'`).  Unused exports are tree-shaken.
"""
import argparse, gzip, os, pathlib, re, shutil, subprocess, sys, time

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import wgslmin  # noqa: E402

ROOT = pathlib.Path(__file__).resolve().parent.parent
SRC = ROOT / "src"
SH = SRC / "shaders"


def find_esbuild():
    """tools/bin/esbuild.exe on Windows, tools/bin/esbuild elsewhere; else whatever esbuild is on PATH."""
    local = ROOT / "tools" / "bin" / ("esbuild.exe" if os.name == "nt" else "esbuild")
    found = str(local) if local.is_file() else shutil.which("esbuild")
    if not found:
        sys.exit(f"[build] esbuild not found: put it at {local} (see README, One-time setup) or on PATH")
    return found


HTML = """<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Butterfly Meadow</title><meta name="description" content="Fly through a golden-hour fantasy meadow as a butterfly, in real time: WebGPU, fully procedural, one file."><link rel="canonical" href="https://h0bb3.github.io/butterfly-garden/meadow.html"><meta property="og:type" content="website"><meta property="og:site_name" content="Butterfly Meadow"><meta property="og:url" content="https://h0bb3.github.io/butterfly-garden/meadow.html"><meta property="og:title" content="Butterfly Meadow: fly it"><meta property="og:description" content="A real-time fantasy meadow, seen through the senses of a butterfly. WebGPU, fully procedural."><meta property="og:image" content="https://h0bb3.github.io/butterfly-garden/assets/hero.jpg"><meta name="twitter:card" content="summary_large_image">
<script>window.gcEvent=function(p,t){var f=function(){try{var g=window.goatcounter;return g&&g.count?(g.count({path:p,title:t||p,event:true}),1):0}catch(e){return 1}};if(!f()&&document.readyState!=='complete')addEventListener('load',f,{once:true})}</script><script data-goatcounter="https://h0bb3.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
<style>html,body{margin:0;height:100%;background:#0b0f0a;overflow:hidden}canvas{width:100vw;height:100vh;display:block;outline:0}#o{position:fixed;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;color:#f6efdc;font:300 15px/1.7 Georgia,serif;letter-spacing:.08em;text-align:center;pointer-events:none;transition:opacity .9s;text-shadow:0 1px 14px #000c}#o b{font:italic 400 46px/1.2 Georgia,serif;letter-spacing:.02em;display:block;margin-bottom:.35em}#m.no{padding:0 24px}.nx{display:flex;flex-wrap:wrap;justify-content:center;gap:4px 28px;padding:14px 24px 0;pointer-events:auto}.nx a{padding:10px 0;color:#f3cf7a;text-underline-offset:5px}#h{position:fixed;left:10px;top:8px;color:#fffd;font:12px/1.45 monospace;white-space:pre;pointer-events:none;text-shadow:0 0 4px #000}</style></head>
<body><canvas id="c" tabindex="0"></canvas><div id="o"><b>Butterfly Meadow</b><span id="m">waking the meadow&hellip;</span></div><div id="h"></div>
<script>__JS__</script></body></html>
"""


EXTRA = []      # more shader folders (--shaders); a file there hides one of the same name in src/shaders


def shader_files():
    """name -> path of every WGSL file, sorted by name."""
    found = {f.name: f for d in [SH, *EXTRA] for f in sorted(d.glob("*.wgsl"))}
    return dict(sorted(found.items()))


def load_wgsl(name, seen):
    if name in seen:
        return ""
    seen.add(name)
    path = shader_files().get(name)
    if not path:
        raise FileNotFoundError(f"shader include not found: {name}")
    txt = path.read_text(encoding="utf-8")
    return re.sub(r'^[ \t]*#include\s+"([^"]+)"[ \t]*$', lambda m: load_wgsl(m.group(1), seen), txt, flags=re.M)


def minify_wgsl(src):
    src = re.sub(r"/\*.*?\*/", " ", src, flags=re.S)
    src = re.sub(r"//[^\n]*", "", src)
    src = re.sub(r"\s+", " ", src).strip()
    # drop spaces around punctuation, but never glue two identical operator chars together (a - -b, a + +b, ...)
    out = []
    punct = set("{}()[];,:=+-*/<>!&|^%?@.")
    i, n = 0, len(src)
    while i < n:
        ch = src[i]
        if ch == " ":
            prev = out[-1] if out else ""
            nxt = src[i + 1] if i + 1 < n else ""
            if (prev in punct or nxt in punct) and not (prev == nxt and prev in "+-&|<>=") and not (prev == "." or nxt == "."):
                i += 1
                continue
            # keep space between '-' and a following digit/ident when previous is an operator: harmless either way
        out.append(ch)
        i += 1
    return "".join(out)


INC = re.compile(r'^[ \t]*#include\s+"([^"]+)"[ \t]*$', re.M)


def esc(code):
    return code.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")


def ident(name):
    return re.sub(r"\W", "_", name.replace(".inc.wgsl", "").replace(".wgsl", ""))


def part(name):
    """The constant a shared file becomes. A program that another one includes (a game builds on fauna.wgsl) gets a
    name of its own: fauna.inc.wgsl is _fauna already."""
    return "_" + ident(name) + ("" if name.endswith(".inc.wgsl") else "_")


def gen_shaders(dev, out_file, rename=True):
    """Dev: every program fully expanded and readable.
    Release: each file is minified once with ONE global rename map; include files become shared string constants that
    the programs concatenate (module-scope WGSL declarations are order independent, so includes are simply prepended)."""
    files = list(shader_files().values())
    lines = []
    if dev:
        for f in files:
            if f.name.endswith(".inc.wgsl"):
                continue
            try:
                code = load_wgsl(f.name, set())
            except Exception as e:  # another module's work-in-progress shader must not break this build
                print(f"[build] WARNING {f.name}: {e}", file=sys.stderr)
                code = f"// build error: {e}"
            lines.append(f"export const {ident(f.name)} = `{esc(code)}`;")
    else:
        raw = {f.name: f.read_text(encoding="utf-8") for f in files}
        deps = {k: INC.findall(v) for k, v in raw.items()}
        body = {k: INC.sub("", v) for k, v in raw.items()}

        def closure(name, seen):
            for d in deps.get(name, []):
                if d not in raw:
                    raise FileNotFoundError(f"shader include not found: {d}")
                if d not in seen:
                    closure(d, seen)
            if name not in seen:
                seen.append(name)
            return seen
        progs = {}
        for k in raw:
            if not k.endswith(".inc.wgsl"):
                try:
                    progs[k] = closure(k, [])
                except Exception as e:
                    print(f"[build] WARNING {k}: {e}", file=sys.stderr)
        mini = wgslmin.minify_set(body, progs, rename=rename)
        for d in sorted({d for c in progs.values() for d in c[:-1]}):
            lines.append(f"const {part(d)} = `{esc(mini[d])}`;")
        for k, c in progs.items():
            lines.append(f"export const {ident(k)} = " + " + ".join([part(d) for d in c[:-1]] + [f"`{esc(mini[k])}`"]) + ";")
    out_file.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--entry", default="src/entry.js")
    ap.add_argument("--out", default="meadow.html")
    ap.add_argument("--dev", action="store_true", help="no minification, readable WGSL line numbers")
    ap.add_argument("--no-rename", action="store_true", help="minify WGSL without renaming identifiers")
    ap.add_argument("--shaders", action="append", default=[], help="a further folder of WGSL files (a game's own)")
    ap.add_argument("--html", help="the page to put the script in, at __JS__ (default: the meadow's)")
    a = ap.parse_args()
    EXTRA.extend((ROOT / d).resolve() for d in a.shaders)
    page = (ROOT / a.html).read_text(encoding="utf-8") if a.html else HTML

    out = (ROOT / a.out).resolve()
    out.parent.mkdir(parents=True, exist_ok=True)
    # (a game's page is games/<name>/index.html: the folder's name keeps two games built at once apart)
    tmp = ROOT / "build" / ("_" + (out.parent.name + "_" if out.stem == "index" else "") + out.stem)
    tmp.mkdir(parents=True, exist_ok=True)
    gen = tmp / "shaders.gen.js"
    js = tmp / "app.js"
    t0 = time.time()
    gen_shaders(a.dev, gen, not a.no_rename)
    cmd = [find_esbuild(), str((ROOT / a.entry).resolve()), "--bundle", "--format=iife", "--target=es2022",
           f"--alias:@shaders={gen}", f"--outfile={js}", f"--define:DEV={'true' if a.dev else 'false'}",
           "--log-level=warning", "--charset=utf8"]
    if not a.dev:
        cmd += ["--minify", "--legal-comments=none"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout + r.stderr, file=sys.stderr)
        sys.exit(1)
    if r.stderr.strip():
        print(r.stderr, file=sys.stderr)
    code = js.read_text(encoding="utf-8").replace("</script", "<\\/script")
    html = page.replace("__JS__", code)
    if not a.dev:
        html = re.sub(r">\s*\n\s*<", "><", html)
    data = html.encode("utf-8")
    out.write_bytes(data)
    print(f"[build] {out.relative_to(ROOT)}  {len(data):,} bytes  (gzip {len(gzip.compress(data, 9)):,})  {'dev' if a.dev else 'min'}  {time.time() - t0:.2f}s")


if __name__ == "__main__":
    main()
