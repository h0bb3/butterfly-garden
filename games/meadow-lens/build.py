#!/usr/bin/env python3
"""Build games/meadow-lens/index.html as a single self-contained WebGPU HTML file.
Reuses src/shaders/*.wgsl + games/meadow-lens/shaders/*.wgsl via tools/wgslmin.py and esbuild 0.25.0.
Zero external network fetches; completely anonymous UI.
"""
import argparse, gzip, os, pathlib, re, shutil, subprocess, sys, time

GAME_DIR = pathlib.Path(__file__).resolve().parent
ROOT = GAME_DIR.parent.parent
SRC_SH = ROOT / "src" / "shaders"
GAME_SH = GAME_DIR / "shaders"

sys.path.insert(0, str(ROOT / "tools"))
import wgslmin  # noqa: E402

INC = re.compile(r'^[ \t]*#include\s+"([^"]+)"[ \t]*$', re.M)


def find_esbuild():
    name = "esbuild.exe" if os.name == "nt" else "esbuild"
    candidates = [
        ROOT / "tools" / "bin" / name,
        ROOT.parent / "butterfly-garden" / "tools" / "bin" / name,
    ]
    for p in candidates:
        if p.is_file():
            return str(p)
    found = shutil.which("esbuild")
    if found:
        return found
    sys.exit("[build] esbuild not found")


def esc(code):
    return code.replace("\\", "\\\\").replace("`", "\\`").replace("${", "\\${")


def ident(name):
    return re.sub(r"\W", "_", name.replace(".inc.wgsl", "").replace(".wgsl", ""))


def gen_shaders(dev, out_file):
    files = sorted(SRC_SH.glob("*.wgsl")) + sorted(GAME_SH.glob("*.wgsl"))
    raw = {f.name: f.read_text(encoding="utf-8") for f in files}
    deps = {k: INC.findall(v) for k, v in raw.items()}

    def load_dev(name, seen):
        if name in seen:
            return ""
        seen.add(name)
        if name not in raw:
            raise FileNotFoundError(f"shader include not found: {name}")
        return INC.sub(lambda m: load_dev(m.group(1), seen), raw[name])

    lines = []
    if dev:
        for name in sorted(raw):
            if name.endswith(".inc.wgsl"):
                continue
            code = load_dev(name, set())
            lines.append(f"export const {ident(name)} = `{esc(code)}`;")
    else:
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

        progs = {k: closure(k, []) for k in sorted(raw) if not k.endswith(".inc.wgsl")}
        mini = wgslmin.minify_set(body, progs, rename=True)
        for d in sorted({d for c in progs.values() for d in c[:-1]}):
            lines.append(f"const _{ident(d)} = `{esc(mini[d])}`;")
        for k, c in progs.items():
            parts = [f"_{ident(d)}" for d in c[:-1]] + [f"`{esc(mini[k])}`"]
            lines.append(f"export const {ident(k)} = " + " + ".join(parts) + ";")
    out_file.write_text("\n".join(lines) + "\n", encoding="utf-8")


HTML = """<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>Meadow Lens — Butterfly Meadow</title>
<link rel="icon" href="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'><circle cx='16' cy='16' r='13' fill='%23121814' stroke='%23f0c96f' stroke-width='2.5'/><circle cx='16' cy='16' r='5' fill='none' stroke='%23f0c96f' stroke-width='2'/></svg>">
<link rel="canonical" href="https://h0bb3.github.io/butterfly-garden/games/meadow-lens/">
<script>window.gcEvent=function(p,t){var f=function(){try{var g=window.goatcounter;return g&&g.count?(g.count({path:p,title:t||p,event:true}),1):0}catch(e){return 1}};if(!f()&&document.readyState!=='complete')addEventListener('load',f,{once:true})}</script><script data-goatcounter="https://h0bb3.goatcounter.com/count" async src="https://gc.zgo.at/count.js"></script>
<style>
*{box-sizing:border-box;user-select:none}
html,body{margin:0;height:100%;background:#090c08;overflow:hidden;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#f5efdf}
#c{position:fixed;inset:0;width:100vw;height:100vh;display:block;outline:0}
#vf{position:fixed;inset:0;width:100vw;height:100vh;pointer-events:none;z-index:2}
#flash{position:fixed;inset:0;background:#fff8e6;opacity:0;pointer-events:none;z-index:8;transition:opacity 180ms ease-out}
#o{position:fixed;inset:0;z-index:10;display:flex;align-items:center;justify-content:center;background:radial-gradient(ellipse at center,rgba(10,14,10,.34),rgba(6,9,7,.78));transition:opacity .45s;padding:24px}
#o.gone{opacity:0;pointer-events:none}
.card{max-width:610px;width:100%;background:rgba(14,18,15,.86);backdrop-filter:blur(14px);border:1px solid rgba(243,207,122,.26);border-radius:16px;padding:28px 32px;box-shadow:0 24px 70px rgba(0,0,0,.62)}
.eyebrow{font-size:11px;letter-spacing:.22em;text-transform:uppercase;color:#e6c273;margin-bottom:6px;font-weight:600}
h1{margin:0 0 8px;font:italic 400 44px/1.08 Georgia,serif;color:#fbf5e6}
.lead{margin:0 0 16px;font-size:15px;line-height:1.55;color:#dfd7c5}
.bestline{display:none;margin:0 0 14px;padding:8px 12px;border-radius:8px;background:rgba(243,207,122,.11);border:1px solid rgba(243,207,122,.28);color:#f7dfa0;font:600 12px/1.3 ui-monospace,monospace}
#o.fallback .kgrid{display:none}
.kgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:7px 14px;margin:0 0 20px;padding:13px 15px;background:rgba(0,0,0,.32);border-radius:10px;border:1px solid rgba(255,255,255,.08);font-size:12px;color:#d8d0be}
.krow{display:flex;align-items:center;gap:6px;flex-wrap:wrap;line-height:1.35}
@media (max-width:640px){.card{padding:20px 18px}h1{font-size:34px}.kgrid{grid-template-columns:1fr}}
kbd{display:inline-block;padding:2px 6px;border-radius:5px;background:rgba(243,207,122,.16);border:1px solid rgba(243,207,122,.38);color:#f9e2a4;font:600 11px/1.3 ui-monospace,monospace;white-space:nowrap}
.btn{display:inline-flex;align-items:center;justify-content:center;gap:8px;padding:12px 24px;border-radius:10px;border:1px solid #f0c96f;background:linear-gradient(180deg,#e9c162,#c89635);color:#171207;font:700 14px/1 system-ui,sans-serif;letter-spacing:.03em;cursor:pointer;transition:transform .12s,filter .12s}
.btn:hover{filter:brightness(1.08);transform:translateY(-1px)}
.btn.sec{background:rgba(255,255,255,.08);border-color:rgba(255,255,255,.22);color:#f5efdf}
.btn:disabled{opacity:.5;cursor:wait}
.status{margin-top:12px;font-size:13px;color:#c7bfa9}
#hud{position:fixed;inset:0;pointer-events:none;z-index:4;transition:opacity .25s}
#hud.hidden{opacity:0}
#hud.focusing .top-left,#hud.focusing .top-right{opacity:.16}
.compass-wrap{position:fixed;top:12px;left:50%;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:3px}
.compass{width:300px;height:24px;background:rgba(10,14,11,.52);backdrop-filter:blur(6px);border:1px solid rgba(243,207,122,.2);border-radius:999px;overflow:hidden}
.compass-inner{position:relative;width:100%;height:100%;font:600 10px/24px ui-monospace,monospace;color:#d8ceb8}
.compass-dist{font:600 9.5px/1 ui-monospace,monospace;color:rgba(246,217,138,.76);text-shadow:0 1px 3px rgba(0,0,0,.85)}
.top-left{position:fixed;top:12px;left:14px;max-width:360px;background:rgba(10,14,11,.56);backdrop-filter:blur(8px);border:1px solid rgba(243,207,122,.2);border-radius:10px;padding:7px 12px;pointer-events:auto;transition:opacity .22s}
.tl-row{display:flex;align-items:center;gap:8px;font-size:12px;line-height:1.3;color:#ede6d5}
.tl-badge{font:700 10px/1 ui-monospace,monospace;padding:3px 6px;border-radius:5px;background:rgba(243,207,122,.18);color:#f6d580;white-space:nowrap}
.a-next span{opacity:.78}
.achips{display:flex;flex-wrap:wrap;gap:4px;margin-top:6px}
.achip{font:600 9.5px/1.15 ui-monospace,monospace;padding:2px 6px;border-radius:99px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#d8d0be}
.achip.done{background:rgba(122,216,143,.2);border-color:rgba(122,216,143,.55);color:#9ff2b2;text-decoration:line-through}
.alist-drop{display:none;margin-top:8px;padding-top:8px;border-top:1px solid rgba(255,255,255,.1)}
.top-left:hover .alist-drop{display:block}
.alist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:5px;font-size:12px;line-height:1.3}
.alist li{display:flex;align-items:flex-start;gap:7px;color:#e8e0cf}
.alist li.done{color:#8ad49a;text-decoration:line-through;opacity:.75}
.adesc{opacity:.74;font-size:11px}
.adot{width:13px;height:13px;border-radius:50%;border:1.5px solid rgba(243,207,122,.55);flex:0 0 13px;margin-top:1px;display:grid;place-items:center;font-size:9px;color:#101b12}
.alist li.done .adot{background:#7ad88f;border-color:#7ad88f}
.top-right{position:fixed;top:12px;right:14px;display:flex;flex-direction:column;align-items:flex-end;gap:6px;transition:opacity .22s}
.statbar{display:flex;gap:14px;align-items:center;background:rgba(10,14,11,.56);backdrop-filter:blur(8px);border:1px solid rgba(243,207,122,.2);border-radius:10px;padding:6px 12px;font:600 11px/1.15 ui-monospace,monospace}
.statbar .val{font-size:15px;color:#f7d582;display:block;margin-top:2px}
.statbar .lbl{font-size:9px;letter-spacing:.12em;text-transform:uppercase;color:#b8b09c}
.pills{display:flex;gap:5px;pointer-events:auto}
.pill{padding:5px 8px;border-radius:999px;background:rgba(10,14,11,.62);border:1px solid rgba(255,255,255,.16);color:#dcd4c2;font:600 10.5px/1 ui-monospace,monospace;cursor:pointer}
.pill.on{background:rgba(243,207,122,.2);border-color:#f3cf7a;color:#fce6aa}
.pill.uv{background:rgba(130,86,255,.28);border-color:#b28dff;color:#e5d8ff}
.pill.shoot{background:rgba(243,207,122,.24);border-color:#f3cf7a;color:#fff2c6}
.bot-bar{position:fixed;bottom:12px;left:50%;transform:translateX(-50%);display:flex;align-items:center;gap:12px;background:rgba(10,14,11,.62);backdrop-filter:blur(8px);border:1px solid rgba(243,207,122,.2);border-radius:999px;padding:6px 16px;font:600 11.5px/1 ui-monospace,monospace;color:#e5dcc6;white-space:nowrap}
.ztrack{width:84px;height:4px;border-radius:99px;background:rgba(255,255,255,.14);position:relative;overflow:hidden}
.zfill{position:absolute;left:0;top:0;bottom:0;background:linear-gradient(90deg,#e7be62,#fff0c0)}
.breath{width:52px;height:4px;border-radius:99px;background:rgba(255,255,255,.14);overflow:hidden}
.bfill{height:100%;background:#79e0c3}
#lockState{color:#c9c0ac;max-width:340px;overflow:hidden;text-overflow:ellipsis}
#lockState.ok{color:#9ff2b2}
#lockState.warn{color:#ff9b8c}
#helpPop{position:fixed;right:14px;top:88px;width:296px;background:rgba(12,16,13,.92);backdrop-filter:blur(12px);border:1px solid rgba(243,207,122,.26);border-radius:10px;padding:12px 14px;font-size:11.5px;line-height:1.55;color:#dfd7c5;display:none;pointer-events:auto;z-index:7}
#helpPop.open{display:block}
#polaroid{position:fixed;right:14px;bottom:52px;width:224px;background:#faf5e8;color:#1b1a16;border-radius:7px;padding:7px 7px 9px;box-shadow:0 16px 42px rgba(0,0,0,.62);transform:translateY(24px) rotate(1.2deg);opacity:0;pointer-events:none;transition:transform .24s cubic-bezier(.2,.9,.2,1),opacity .24s;z-index:6}
#polaroid.show{transform:translateY(0) rotate(-.8deg);opacity:1}
#polaroid img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:4px;display:block;background:#111}
.phead{display:flex;justify-content:space-between;align-items:baseline;margin-top:7px}
.psub{font:700 13.5px/1.2 Georgia,serif;color:#191713}
.pgrade{font:800 15px/1 ui-monospace,monospace;padding:2px 7px;border-radius:5px;background:#1c1912;color:#f5ce70}
.pgrade.sp{background:#5228a8;color:#fff}
.pgrade.dup{background:#665d4f;color:#eee}
.pbreak{margin-top:6px;display:flex;flex-wrap:wrap;gap:4px;font:600 10px/1.2 ui-monospace,monospace}
.ptag{background:#ebe2cd;color:#3d372b;padding:2px 5px;border-radius:4px}
.ptag.hi{background:#e7cf8f;color:#2c2106}
.ptag.warn{background:#f3d2cc;color:#6c1e16}
#toast{position:fixed;bottom:54px;left:50%;transform:translateX(-50%) translateY(8px);max-width:560px;text-align:center;background:rgba(20,34,22,.92);border:1px solid #8ae09c;color:#eaffef;padding:7px 16px;border-radius:999px;font:600 12px/1.25 system-ui,sans-serif;opacity:0;pointer-events:none;transition:all .24s;z-index:9;box-shadow:0 10px 26px rgba(0,0,0,.45)}
#toast.show{opacity:1;transform:translateX(-50%) translateY(0)}
#toast.warn{background:rgba(48,20,16,.94);border-color:#ff8472;color:#ffeae6}
#journal{position:fixed;inset:0;z-index:12;background:rgba(10,12,10,.9);backdrop-filter:blur(16px);display:none;flex-direction:column;padding:22px 28px;overflow:auto}
#journal.open{display:flex}
.jtop{display:flex;justify-content:space-between;align-items:center;border-bottom:1px solid rgba(243,207,122,.24);padding-bottom:14px;margin-bottom:18px;gap:14px;flex-wrap:wrap}
.jtop h2{margin:0;font:italic 400 30px/1.1 Georgia,serif;color:#fbf4e2}
.jsum{display:flex;gap:20px;font:600 12px/1.2 ui-monospace,monospace;color:#d6ceba}
.jsum b{display:block;font-size:19px;color:#f4cc72;margin-top:2px}
.jbody{display:grid;grid-template-columns:345px 1fr;gap:22px;flex:1;min-height:0}
.jcover{background:rgba(255,255,255,.04);border:1px solid rgba(243,207,122,.2);border-radius:12px;padding:15px;display:flex;flex-direction:column;gap:9px}
.jcover img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:7px;background:#0e120e;cursor:zoom-in}
#lightbox{position:fixed;inset:0;z-index:20;background:rgba(6,8,7,.92);backdrop-filter:blur(10px);display:none;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:24px;cursor:zoom-out}
#lightbox.open{display:flex}
#lightbox img{width:min(92vw,1280px,128vh);height:auto;max-height:80vh;border-radius:10px;box-shadow:0 24px 70px rgba(0,0,0,.75);border:1px solid rgba(243,207,122,.3)}
#lightbox .lbcap{font:600 13px/1.3 ui-monospace,monospace;color:#f5e8c8}
.jgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(198px,1fr));gap:13px;align-content:start}
.jshot{background:#f7f1e2;color:#1b1914;border-radius:7px;padding:7px 7px 10px;box-shadow:0 8px 22px rgba(0,0,0,.35);cursor:pointer;transition:transform .14s,box-shadow .14s;border:2px solid transparent}
.jshot:hover{transform:translateY(-2px)}
.jshot.active{border-color:#f3cf7a;box-shadow:0 0 0 2px rgba(243,207,122,.4),0 10px 26px rgba(0,0,0,.48)}
.jranksub{font:500 11.5px/1.3 ui-monospace,monospace;color:#bfb6a0;margin-top:4px}
.jshot img{width:100%;aspect-ratio:16/10;object-fit:cover;border-radius:4px;display:block}
.jshot .meta{display:flex;justify-content:space-between;align-items:center;margin-top:6px;font:700 12px/1.2 Georgia,serif}
.jshot .sc{font:700 11px/1 ui-monospace,monospace;color:#5a4618}
.jguide-bar{display:flex;flex-wrap:wrap;gap:5px;margin-top:10px;padding-top:10px;border-top:1px solid rgba(243,207,122,.16)}
.gchip{font:600 10px/1.15 ui-monospace,monospace;padding:3px 7px;border-radius:99px;border:1px dashed rgba(255,255,255,.16);color:#8d8676;background:rgba(255,255,255,.02)}
.gchip.got{border-style:solid;border-color:rgba(243,207,122,.5);background:rgba(243,207,122,.16);color:#fbe5a8}
</style>
</head>
<body>
<canvas id="c" tabindex="0"></canvas>
<canvas id="vf"></canvas>
<div id="flash"></div>

<div id="o">
  <div class="card">
    <div class="eyebrow">Butterfly Meadow</div>
    <h1>Meadow Lens</h1>
    <p class="lead">Stalk living butterflies, dragonflies, fork-tailed kites, barn swallows and glowing Moon-Bells with a telephoto macro camera. Crouch close so you don't startle perched butterflies, hold your breath to steady the lens, and fill a 12-shot Field Journal roll.</p>
    <div id="titleBest" class="bestline"></div>
    <div class="kgrid">
      <div class="krow"><kbd>W A S D</kbd> Walk · <kbd>C</kbd> Crouch</div>
      <div class="krow"><kbd>Drag / Arrows</kbd> Aim · <kbd>L</kbd> Lock mouse</div>
      <div class="krow"><kbd>Scroll / 1–4</kbd> Zoom 28–180 mm</div>
      <div class="krow"><kbd>Right Click / B</kbd> Breath slow-mo</div>
      <div class="krow"><kbd>Click / Space</kbd> Shoot · <kbd>T</kbd> Cycle</div>
      <div class="krow"><kbd>F</kbd> UV · <kbd>N</kbd> Night · <kbd>R</kbd> Ping</div>
      <div class="krow"><kbd>Q</kbd> Up · <kbd>E</kbd> Down · <kbd>Shift</kbd> Sprint</div>
      <div class="krow"><kbd>G</kbd> Contact sheet · <kbd>M</kbd> Sound · <kbd>, .</kbd> Volume</div>
    </div>
    <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap">
      <button id="startBtn" class="btn" disabled>Waking the meadow…</button>
      <a href="../../" style="color:#d6ccb5;font-size:13px;text-underline-offset:4px;margin-left:auto">Back to Meadow</a>
    </div>
    <div id="m" class="status">Initializing WebGPU meadow &amp; optical rangefinder…</div>
  </div>
</div>

<div id="hud" class="hidden">
  <div class="compass-wrap">
    <div class="compass"><div class="compass-inner" id="compass"></div></div>
    <div class="compass-dist" id="compassDist"></div>
  </div>

  <div class="top-left" id="assignBox" title="Hover for the assignments in full (with the mouse locked: press G)">
    <div class="tl-row">
      <span class="tl-badge" id="acnt">0/6</span>
      <span class="a-next" id="aNext"></span>
    </div>
    <div class="achips" id="aChips"></div>
    <div class="alist-drop"><ul class="alist" id="alistFull"></ul></div>
  </div>

  <div class="top-right">
    <div class="statbar">
      <div><span class="lbl">Film</span><span class="val" id="filmVal">12/12</span></div>
      <div><span class="lbl">Score</span><span class="val" id="scoreVal">0</span></div>
      <div><span class="lbl">Species</span><span class="val" id="spVal">0</span></div>
    </div>
    <div class="pills">
      <button class="pill shoot" id="pSnap" title="Fire Shutter (Click / Space)">SHOOT</button>
      <button class="pill" id="pUv" title="UV & Scent Lens (F)">F·UV</button>
      <button class="pill" id="pNight" title="Day / Night (N)">N·DAY</button>
      <button class="pill" id="pPing" title="Sense Ping (R)">R·PING</button>
      <button class="pill" id="pJour" title="Contact Sheet (G)">G·ROLL</button>
      <button class="pill on" id="pMute" title="Sound on or off (M) · softer , · louder .">M·SOUND</button>
      <button class="pill" id="pHelp" title="Controls">?</button>
    </div>
  </div>

  <div id="helpPop">
    <b style="color:#f5d380">Controls</b><br>
    <b>WASD</b> Walk · <b>C</b> Crouch stealth · <b>Shift</b> Sprint (spooks butterflies!)<br>
    <b>Drag / Arrows</b> Aim · <b>L</b> Mouse lock · <b>Q</b> eye up · <b>E</b> eye down<br>
    <b>Scroll / 1–4 / Z X</b> Zoom 28–180 mm · <b>T</b> Cycle subject<br>
    <b>Right-Click / B</b> Hold breath (+120 steady + slow-mo)<br>
    <b>Click / Space</b> Shoot · <b>F</b> UV · <b>N</b> Night · <b>R</b> Ping · <b>G</b> Journal<br>
    <b>M</b> Sound on or off · <b>,</b> softer · <b>.</b> louder<br>
    <hr style="border:0;border-top:1px solid rgba(255,255,255,.12);margin:7px 0">
    <b style="color:#f5d380">Compass &amp; Scoring</b><br>
    <span style="color:#ffd866">● Gold</span> Perched · <span style="color:#58a6ff;text-shadow:0 0 2px #ffd866">● Blue</span> Morpho · <span style="color:#4ef3ff">◆ Cyan</span> Moon-Bell · <span style="color:#ff9b42">☀</span> Sun · <span style="color:#ff9d5c">● Orange</span> about to fly<br>
    A ping (R) adds <span style="color:#a6ea6c">▪</span> bees and hoverflies and <span style="color:#5fe0d0">▮</span> dragonflies, which never perch.<br>
    White ring = species needed · Dim = already on roll. <b>S / S+</b> requires clear, centered wildlife framing (crouch close + hold breath). Retakes score the <b>Upgrade +N</b>; a second individual of a species pays <b>×0.7</b>, a third <b>×0.5</b>, any more <b>×0.35</b>: a new species is worth more than another Morpho.
  </div>

  <div class="bot-bar">
    <span id="focalLbl">85mm</span>
    <div class="ztrack"><div class="zfill" id="zfill" style="width:27%"></div></div>
    <span id="stanceLbl">STAND</span>
    <span style="opacity:.35">|</span>
    <span>BREATH</span>
    <div class="breath"><div class="bfill" id="bfill" style="width:100%"></div></div>
    <span style="opacity:.35">|</span>
    <span id="lockState">SCANNING…</span>
  </div>
</div>

<div id="polaroid">
  <img id="pImg" alt="">
  <div class="phead"><span class="psub" id="pSub"></span><span class="pgrade" id="pGrade"></span></div>
  <div class="pbreak" id="pBreak"></div>
</div>

<div id="toast"></div>

<div id="journal">
  <div class="jtop">
    <div>
      <div class="eyebrow" id="jGuide">Field Guide: 0 / 20 Species</div>
      <h2 id="jTitle">Field Journal</h2>
      <div class="jranksub" id="jRankSub"></div>
    </div>
    <div class="jsum">
      <div>Roll Score<b id="jScore">0</b></div>
      <div>Best Roll<b id="jBest">0</b></div>
      <div>Assignments<b id="jAss">0 / 6</b></div>
      <div>Rank<b id="jRank">—</b></div>
    </div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">
      <button class="btn sec" id="jPinBtn">Hide Subject Pin</button>
      <button class="btn sec" id="jSaveBtn" style="display:none">Save Photo</button>
      <button class="btn sec" id="jResume">Back to Meadow</button>
      <button class="btn" id="jReset">Load New Roll</button>
    </div>
  </div>
  <div class="jbody">
    <div class="jcover">
      <div class="eyebrow">Selected / Best Cover Shot</div>
      <img id="jcImg" alt="" style="display:none">
      <div style="display:flex;justify-content:space-between;align-items:baseline">
        <strong id="jcTitle" style="font:700 17px/1.2 Georgia,serif">No photographs yet</strong>
        <span id="jcPts" style="font:700 14px/1 ui-monospace,monospace;color:#f5ce70"></span>
      </div>
      <div id="jcMeta" style="font:600 11px/1.2 ui-monospace,monospace;color:#bfb7a2"></div>
      <div id="jcTags" class="pbreak"></div>
      <ul class="alist" id="jAlist" style="margin-top:8px"></ul>
    </div>
    <div style="display:flex;flex-direction:column;gap:14px">
      <div class="jgrid" id="jGrid"></div>
      <div class="jguide-bar" id="jGuideChips"></div>
    </div>
  </div>
</div>

<div id="lightbox" title="Click or press Esc to close">
  <img id="lbImg" alt="">
  <div class="lbcap" id="lbCap"></div>
</div>

<script>__JS__</script>
</body>
</html>
"""


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dev", action="store_true")
    ap.add_argument("--out", default=str(GAME_DIR / "index.html"))
    a = ap.parse_args()

    out = pathlib.Path(a.out).resolve()
    tmp = ROOT / "build" / "_meadow_lens"
    tmp.mkdir(parents=True, exist_ok=True)
    gen = tmp / "shaders.gen.js"
    js = tmp / "app.js"
    t0 = time.time()
    gen_shaders(a.dev, gen)
    cmd = [
        find_esbuild(), str(GAME_DIR / "entry.js"),
        "--bundle", "--format=iife", "--target=es2022",
        f"--alias:@shaders={gen}",
        f"--outfile={js}",
        f"--define:DEV={'true' if a.dev else 'false'}",
        "--log-level=warning", "--charset=utf8",
    ]
    if not a.dev:
        cmd += ["--minify", "--legal-comments=none"]
    r = subprocess.run(cmd, capture_output=True, text=True)
    if r.returncode != 0:
        print(r.stdout + r.stderr, file=sys.stderr)
        sys.exit(1)
    if r.stderr.strip():
        print(r.stderr, file=sys.stderr)
    code = js.read_text(encoding="utf-8").replace("</script", "<\\/script")
    html = HTML.replace("__JS__", code)
    if not a.dev:
        html = re.sub(r">\s*\n\s*<", "><", html)
    data = html.encode("utf-8")
    out.write_bytes(data)
    print(f"[meadow-lens] {out.relative_to(ROOT)}  {len(data):,} bytes  (gzip {len(gzip.compress(data, 9)):,})  {time.time() - t0:.2f}s")


if __name__ == "__main__":
    main()
