#!/usr/bin/env python
"""Build a meadow game into one self-contained HTML file, without touching the meadow's own sources.

  python games/meadowkit/build.py games/wishing-proto-a            -> games/wishing-proto-a/index.html
  python games/meadowkit/build.py games/wishing-proto-a --dev      (readable, WGSL line numbers)

A game folder holds entry.js and page.html (the page, with __JS__ where the script goes).
The shaders are the meadow's (src/shaders), copied to build/_<game>/shaders, with
  * the kit's own files (games/meadowkit/shaders/*.wgsl) and the game's (<game>/shaders/*.wgsl) added, and
  * the PATCHES below applied: small anchored replacements that give a game a say in what grows where.
A patch whose anchor is gone stops the build: the meadow's shader has changed there, and the patch has to follow.
"""
import argparse, pathlib, re, shutil, sys

KIT = pathlib.Path(__file__).resolve().parent
ROOT = KIT.parent.parent
sys.path.insert(0, str(ROOT / "tools"))
import build as B  # noqa: E402

# (file, anchor (regex), replacement). Each anchor has to match exactly once.
PATCHES = [
    # the game's uniforms ride at the end of the globals: 4 free vec4f, and a home for each of the 40 butterflies
    ("common.inc.wgsl", r"(  night: vec4f,[^\n]*\n)\};",
     r"\1  game: array<vec4f, 4>,   // [0]: x = strength of the far flower tint, y = bees out, z = dragonflies out, w = overlay fade; [1]: x = the overlay's corner radius\n"
     r"  homes: array<vec4f, 40>, // per butterfly: xy = home (world xz), z = reach (m), w = 1 if it is out\n};"),
    # the species of a plant is the game's where it has sown: a code in the low bits of the material map's alpha
    # (alpha = (variation in 32 steps + code / 8) / 32; code 0 = wild, as the meadow has it)
    ("common.inc.wgsl", r"fn speciesAt\(xz: vec2f, r: f32\) -> u32 \{\n",
     "fn sownAt(xz: vec2f) -> u32 {\n"
     "  let tc = vec2i(clamp(xz * 2.0 + 512.0, vec2f(0.0), vec2f(1023.0)));\n"
     "  return u32(fract(textureLoad(heightTex, tc, 0).a * 32.0) * 8.0 + 0.5) & 7u;\n"
     "}\n"
     "fn speciesAt(xz: vec2f, r: f32) -> u32 {\n"
     "  let sown = sownAt(xz);\n"
     "  if (sown > 0u) { return sown - 1u; }\n"),
    # butterflies: at home where the game says, and out of the world until it lets them out
    ("fauna.inc.wgsl", r"(  if \(i < 5u\) \{ home = [^\n]*\n)",
     r"\1  if (i >= 5u) { home = G.homes[i].xy; reach = G.homes[i].z; }\n"),
    ("fauna.inc.wgsl", r"(fn butterflyPath\(i: u32, t: f32\) -> BPath \{\n)",
     r"\1  if (G.homes[i].w < 0.5) { return BPath(vec3f(0.0, -500.0, 0.0), 0.0, vec2f(1.0, 0.0)); }\n"),
    # bees and dragonflies: only as many as the game has let out; the others fly a kilometre under the ground
    # (not by a size of zero: the body's width is divided by it)
    ("fauna.wgsl", r"  return Cr\(frame\(p, vec3f\(hv\.f\.x \* cos\(pitch\)",
     "  return Cr(frame(p - vec3f(0.0, 1000.0 * step(G.game[0].y, f32(i) + 0.5), 0.0), vec3f(hv.f.x * cos(pitch)"),
    ("fauna.wgsl", r"  return Cr\(frame\(p, vec3f\(hv\.f\.x, -0\.15",
     "  return Cr(frame(p - vec3f(0.0, 1000.0 * step(G.game[0].z, f32(i) + 0.5), 0.0), vec3f(hv.f.x, -0.15"),
    # a butterfly that is not out leaves no scent trail either: its particles rest (key 0 = not drawn), without the
    # birth and catch-up that a key of 0 would otherwise ask for every frame
    ("particles.wgsl", r"(  let b = j / select\(2u \* KP, KQ, loose\);\n)",
     r"\1  if (G.homes[b].w < 0.5) { p.key = 0u; return p; }\n"),
    # seen from above, what is sown has to read as colour: the ground's far flower tint, in the sown species' colour
    ("ground.wgsl", r"grass \+= flowerTint\(ns, sw\) \* \(d\.b \* FLOWER_FAR\);",
     "{ let sown = sownAt(xz);\n"
     "      if (sown > 0u) { grass = mix(grass, speciesColor(sown - 1u) * 0.5, saturate(d.b * G.game[0].x)); }\n"
     "      else { grass += flowerTint(ns, sw) * (d.b * FLOWER_FAR); } }"),
]


def prepare_shaders(game, tmp):
    sh = tmp / "shaders"
    if sh.exists():
        shutil.rmtree(sh)
    sh.mkdir(parents=True)
    for f in (ROOT / "src" / "shaders").glob("*.wgsl"):
        shutil.copy(f, sh / f.name)
    for d in (KIT / "shaders", game / "shaders"):
        if d.is_dir():
            for f in d.glob("*.wgsl"):
                shutil.copy(f, sh / f.name)
    for name, anchor, repl in PATCHES:
        f = sh / name
        txt = f.read_text(encoding="utf-8")
        new, n = re.subn(anchor, repl, txt)
        if n != 1:
            sys.exit(f"[game build] patch of {name} matched {n} times, not once: {anchor!r}")
        f.write_text(new, encoding="utf-8")
    return sh


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("game", help="the game's folder, e.g. games/wishing-proto-a")
    ap.add_argument("--dev", action="store_true")
    a = ap.parse_args()
    game = (ROOT / a.game).resolve()
    tmp = ROOT / "build" / ("_" + game.name)
    B.SH = prepare_shaders(game, tmp)
    B.HTML = (game / "page.html").read_text(encoding="utf-8")
    rel = game.relative_to(ROOT).as_posix()
    sys.argv = ["build.py", "--entry", f"{rel}/entry.js", "--out", f"{rel}/index.html"] + (["--dev"] if a.dev else [])
    B.main()


if __name__ == "__main__":
    main()
