# Butterfly Meadow

A real-time WebGPU fantasy meadow seen through the senses of a butterfly. It has a giant oak, grass and wildflowers moving in the wind, volumetric clouds and light shafts. The butterfly's senses of smell, pheromones and ultraviolet vision appear as glowing particles and patterns. Butterflies land on the flowers now and then, and the afternoon can be turned into a moonlit night in which whatever reflects ultraviolet glows. No engines, no asset files: everything is procedural and ships as one self-contained `meadow.html` (the site root `index.html` is a landing page that launches it).

**Live:** https://h0bb3.github.io/butterfly-garden/ (landing page) · straight into the scene: https://h0bb3.github.io/butterfly-garden/meadow.html (Chrome or Edge, WebGPU required)

**Three games in the meadow** (each a single file, built on the scene without changing it; keyboard and mouse, no phones; sources and built page in `games/<name>/`):
[Glimmer](https://h0bb3.github.io/butterfly-garden/games/glimmer/), a puzzle by night: learn the fireflies' language of flashes ·
[Meadow Lens](https://h0bb3.github.io/butterfly-garden/games/meadow-lens/), a photo safari with a long lens ·
[Kaleidoscope](https://h0bb3.github.io/butterfly-garden/games/kaleidoscope/), a flight with a swarm of butterflies, under the hunting kites.
They were chosen from ten prototypes built in one evening, on the scores of a blind jury of three AI models and a rule against two of the same kind; how it went is in [making-of/](making-of/README.md).

| Key | Action |
|---|---|
| Click | Lock the mouse and fly |
| WASD, mouse | Move and look |
| Q / E | Up / down |
| Shift | Fly faster |
| F | Automatic flight along the scripted path |
| V | Toggle the butterfly senses |
| N | Night / day: moonlight and stars, and more of the ultraviolet a butterfly sees (petals and wings glow) |
| M | Sound on / off (procedural Web Audio ambience; starts on the first click or tap) |
| B | 60 s benchmark (GPU ms average / p99 / max shown at the end) |
| Touch | Left stick flies (push past the rim to speed up), drag looks, ▲ ▼ rise / descend, buttons for guided flight, senses, night and sound |

Vertical reel with sound: [watch on YouTube](https://youtube.com/shorts/vNM59NTJwj4), rendered with `tools/reel.py` (videos are kept out of git; the first, silent cut is still on the [v1.0 release](https://github.com/h0bb3/butterfly-garden/releases/tag/v1.0)). The original prompt is in [PROMPT.md](PROMPT.md).

URL options: `?hud` shows fps and GPU time, `?bench` starts the benchmark, `?fly` starts the automatic flight, `?night` starts at night.

---

## Status (parked 2026-12-02; butterflies that land and the night added 2026-12-06; visual critique 2026-12-29)

All ten scene modules are built and integrated, and the page is deployed. Of three goals that were open in the original brief, the second is **not verified yet**:

1. **Blind visual critic gate: run on the whole scene, day and night; no critical or major finding is left, some moderate ones are** (2026-12-29). Four rounds of `tools/review.py` pictures, each judged by fresh agents of another model family that saw nothing but the images. Their scores went from 5.5 to 7.2 of 10 by day and from 4.5 to 7.5 by night.
   - Fixed: the flight went through a limb of the oak; chopped and thorn-like branches; pitch-black leaves in the shade; a smooth green disc with a haze puddle seen from above; stair-stepped snow on the mountains; a screen-door pattern on thin things (alpha-to-coverage); boulders, foxgloves and moon-bells close up; scent threads that wound the trunk; the oak's butterflies flew through limbs and boulders.
   - Left, rated moderate: the far flowers are still flat sprites at 1:1 and the 3D grass ends before the horizon; close oak leaves are flat cards; the root flare is smoother than the trunk; sunlit boulders are blotchy; some clouds have odd shapes (box, open ring), and tiny crumbs float at their edges; the oak's secondary branches stand rather upright; a pheromone trail can fold into a sharp corner.
   - Cost: +1 to 3 % GPU time in the same views (`tools/bench.py`, nine views, mean 10.6 → 11.3 ms; most of that is one flight view that used to stare into the limb); the page is four kilobytes larger.
2. **Performance gate: unverified on the target hardware.** The target is an RTX 5070 Ti at 2560×1440 with at most 11 ms average and no frame over 16.7 ms. The dev machine has a GTX 1070, where the 60 s fly-through measured 17.45 ms average, 23.57 ms p99 and 23.91 ms max GPU time; the full result is in `tools/workflows/last_flight_bench.json`. The 5070 Ti is very roughly 3.5–4× faster (about 4.5–5 ms average), but that is an estimate. To measure: open the page on the target machine and press B.
3. **Zero per-frame JS allocations: met for the scene; the sound still makes a few** (2026-12-29, `tools/alloccheck.py`, Chrome 159, Linux; estimates of a sampling profiler). Bytes per frame:

   | | before | now |
   |---|---|---|
   | the page's own code, the whole guided flight, by day and by night | 0 | 0 |
   | the page's own code, the same free flight into the oak, with the sound running | 261–576 | 67–124 |
   | the browser's own WebGPU objects | about 225 | about 225 |

   The browser makes a 16-byte object for every encoder, pass, texture view and command buffer; that is what earlier notes here blamed on `src/volumetric.js`, which opens three passes a frame and allocates nothing itself. The real allocations were in two places that a guided flight without a key press never shows: the sound's mix (`src/audio.js`), and `constrain()` in `src/core/engine.js`, which V8 ran unoptimized for seconds after the camera first bumped into something. What is left are numbers handed to Web Audio, which takes them no other way: the seven values of the mix, 10 times a second (about 20 bytes per frame), and the notes of the birds and crickets as they are scheduled. The HUD (`?hud`, H) and the benchmark allocate too; they are tools.

Added on 2026-12-06 (checked on the dev machine only: GTX 1070, Chrome; not on the target hardware and not on a real phone):

- **Butterflies land on flowers.** A butterfly's path is still a pure function of time (`butterflyPath` in `src/shaders/fauna.inc.wgsl`): every 22–38 s its wandering flight slows to a stop, it goes to the nearest poppy, cornflower, daisy or buttercup, sits there for 4–9 s with its wings shut (opening them now and then) and flies on. Which flower is nearest comes from a 176×176 perch map baked at start-up (`src/core/perch.js`), and where that flower's head is right now from the same placement code that draws it (`src/shaders/flora.inc.wgsl`). Where no such flower is near, the butterfly hovers instead; the five around the oak stay in the air. About 7 of the 40 sit at any moment.
- **Night (N).** The sun becomes the moon where it stands, so every baked shadow holds. The sky's light sinks to a deep blue, stars and the moon's face appear, the exposure opens up, and petals, wings and pollen that reflect ultraviolet glow violet (`uvGlow` in `common.inc.wgsl`; nothing by day or with the senses off). By night the crickets take over from the birds. The levels are in `NV` in `src/core/engine.js`.
- GPU time at the nine `tools/bench.py` views is unchanged within the noise (16.95 ms average before; 16.91 and 17.10 ms in two runs after; by night the same as by day), and so are the per-frame allocations (231 bytes per frame before; 232 and 227 in two runs after).

Added on 2026-12-07 (same caveat: dev machine only):

- **The air the trails ride on** (`air()` in `src/shaders/particles.wgsl`, shared by scent, pheromones, the oak's streamers, pollen and seeds). It goes around the oak's trunk and the boulders instead of through them, and the trunk sheds a wake: slower air, eddies from alternate sides that travel down it, a finer turbulence. The wind veers slowly from place to place, what it carries barely drifts in a lull and is swept along in a gust, and the scent threads no longer lie in one flat layer over the grass: where the air rises they stand metres up, a gust presses them down, and they lift again in the lull after it. A ribbon segment that gets stretched (a thread caught on the trunk) fades out instead of spanning the gap. The oak's five butterflies now circle its trunk on a wavering ring instead of flying through it.
- Checked with a read-back of the simulated particles (`BG.particles()`): at six moments around the oak, no particle inside the trunk or a boulder and no drawn ribbon segment through the trunk (before: 37 particles in the trunk and 36 segments through it at one moment). The scent threads' height above the ground went from 1.1–2.1 m (10th–90th percentile) to about 0.8–2.6 m with tops at 3–4.5 m, and they stray two to three times as far from a straight line. Cost: about +0.2 ms GPU at the nine `tools/bench.py` views (16.95 → 17.16 ms average).

## What each module costs

Measured on 2026-12-29 with `tools/bench.py --modules`: GPU ms per frame on an NVIDIA RTX 4050 Laptop (Linux, Chrome 159), 2560×1440, mean of the nine views, before and after the two changes below.

| module | the scene saves without it: before | after | at most, in view (after) | alone, over the foundation (after) |
|---|---|---|---|---|
| `grass` | 7.1 | 7.1 | 12.2 (pose 0) | 7.5 |
| `tree` | 3.4 | 3.7 | 7.6 (pose 2) | 3.5 |
| `volumetric` | 3.1 | 2.9 | 5.2 (flight 14 s) | 2.2 |
| `clouds` | 4.5 | 2.7 | 3.6 (pose 1) | 2.4 |
| `backdrop` | 1.9 | 1.6 | 2.8 (pose 5) | 2.1 |
| `particles` | 1.0 | 1.1 | 2.4 (pose 1) | 0.9 |
| `flowers` | 0.5 | 0.7 | 1.5 (flight 47 s) | 0.6 |
| `fauna` | 0.2 | 0.2 | 0.8 (flight 14 s) | 0.2 |
| `ground` | 0.4 | 0.0 | 0.3 (pose 2) | 0.7 |
| `rocks` | 1.9 | −0.1 | 0.2 (pose 1) | 0.3 |
| **the whole scene** | **22.3** | **21.8** | | the foundation (sky, plain terrain, post): 1.4 |

**Read it with care:** the three runs of the whole scene lay 0.3 ms apart before and 0.2 after, but every other page is measured once. `clouds` and `rocks` were not changed, and still their figures differ by 2 ms between the two columns. The grass comes first in both; the order below it is not certain, and only the last row says anything about the gain.

By pass (`--passes`): the main pass 14.8, the cloud march 2.8, the light shafts 2.4 (march 1.8, upsampling 0.5, blur 0.2), the MSAA resolve with the bloom 1.1, the tone map 0.2, the particle simulation 0.2. (Measured before the haze was made cheaper.)

- Two changes came out of it, both with the same pixels (`tools/check.py`, and 40 random views by day and night): the far land is drawn in 16 wedges, and only those in view (−1.5 %), and the march through the haze skips two texture lookups per step in front of the leaves (that pass −9 %).
- The 60 s flight on the same GPU, three times before and three after, interleaved: mean 23.9 → 23.6 ms, 40.3 → 41.6 frames per second. The laptop ran at its power limit of about 30 W, where the clock follows the load; that may be why the frame rate gained more than the ms.
- An AMD integrated GPU (RDNA 3, shared with another program at the time) also puts the grass, the tree and the clouds first. The gain was within the noise there (−0.6 %).
- 4.2 ms go when the grass's blades are computed but not drawn, so most of its cost is in drawing them (rasterization, shading and what they hide, together). Leaving out part of the shading of far grass gave nothing measurable.
- Tried, the same pixels but no measurable gain, and left out: rejecting thinned-out blades, hidden leaves and faint particles earlier in the vertex shader, not drawing the oak's wood when it is out of view, and skipping the gloss of far grass.

## Next steps, in order

1. **Make the meadow cheaper to rasterize** if the target-hardware numbers fail: the grass, then the oak and the clouds (see *What each module costs*). What was left to gain without changing a pixel is small, so this is visual work.
2. **After a larger visual change, run the visual critic loop again:**
   - `python tools/review.py meadow.html --out review/roundN/day`, and `--query night --out review/roundN/night`. It renders the six fixed poses, consecutive-frame bursts, storyboards and motion sheets; `--video 30` adds an mp4.
   - Give the folder to a fresh agent that sees only the images, together with the round before. The critic prompt is `criticPrompt()` in `tools/workflows/build-meadow-modules.js`.
   - The list of what is left is under Status, 1.
3. **Rebuild, check, commit and push:** `python tools/build.py` → `meadow.html`, `python tools/check.py`, then commit and push. If the size changes (241 KB now), update the stat on the landing page too. GitHub Pages redeploys from `main` automatically.

---

## Working on it

### One-time setup (no Node needed)

Windows:

```bash
python -m venv .venv
.venv/Scripts/python.exe -m pip install playwright pillow numpy   # Playwright drives the installed Chrome (channel "chrome")
# esbuild standalone binary -> tools/bin/esbuild.exe (gitignored)
mkdir -p tools/bin && curl -sSL https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.25.0.tgz | tar -xz -C tools/bin --strip-components=1 package/esbuild.exe
```

Linux: the same esbuild version, as `tools/bin/esbuild`. With it the build is byte-identical to the one from Windows. Without a file in `tools/bin`, an `esbuild` on `PATH` is used.

```bash
mkdir -p tools/bin && curl -sSL https://registry.npmjs.org/@esbuild/linux-x64/-/linux-x64-0.25.0.tgz | tar -xz -C tools/bin --strip-components=2 package/bin/esbuild
python3 tools/build.py
```

`tools/check.py`, `alloccheck.py`, `capture.py`, `review.py`, `bench.py` and `flightcheck.py` also run on Linux, with an installed Chrome or Chromium (or `CHROME=/path/to/it`):

```bash
python3 -m venv .venv && .venv/bin/python -m pip install playwright numpy pillow
.venv/bin/python tools/check.py
```

ffmpeg is needed only for video: `tools/review.py --video`, `tools/capture.py --video` and `tools/reel.py`.

### Build

```bash
.venv/Scripts/python.exe tools/build.py                       # release: minified -> meadow.html (prints size)
.venv/Scripts/python.exe tools/build.py --dev --entry src/entry.js --out build/full_dev.html   # readable build
.venv/Scripts/python.exe tools/build.py --dev --entry src/dev_tree.js --out build/tree.html    # one module in isolation
```

The release build minifies WGSL and renames its identifiers with `tools/wgslmin.py`. The output is verified pixel-identical to the dev build.

### Tools (all render with the real GPU in Chrome; serialised by `build/.gpu.lock`)

| Tool | Purpose |
|---|---|
| `tools/capture.py <page> --out shots/x --pose all --crops --view 1280x720` | Deterministic screenshots: 6 fixed poses, `--cam "x,y,z,yaw,pitch"`, or `--flight t0:t1:fps` sequences; `--query night` for the night |
| `tools/bench.py <page> [--passes]` | Quick GPU ms at 9 views via timestamp queries; `--passes` adds the time of every pass |
| `tools/bench.py --modules [--only grass,tree]` | What each module costs, alone and in the whole scene (6–10 minutes); writes `build/bench/modules.md` and `.json` |
| `tools/bench.py <page> --flight [--gc]` | The real-time 60 s scripted fly-through: average / p99 / max GPU and frame time, CSV log, optional GC trace |
| `tools/check.py` | Every automatic check in one command, headless, about two minutes: build, landing page, both pages without WebGPU, the meadow with it, the same pixels and sound as `origin/main`, allocations, what the games count. `--live` checks the published site |
| `tools/countcheck.py [--live]` | What the three games tell GoatCounter (a visit, the first round, the second, a browser without WebGPU), with a stub in place of its script: nothing is sent |
| `tools/alloccheck.py <page> [--sound]` | Per-frame JS allocation sites (V8 sampling heap profiler), the page's own apart from the browser's |
| `tools/review.py <page> --out review/N [--query night] [--video 30]` | The blind critic's review package |
| `tools/flightcheck.py` | How close the scripted flight comes to the oak's wood and leaves; run it after a change of either |
| `tools/smoke.py <page>` | Opens the page the way a user does (headed Chrome, `file://`) |
| `tools/play.py serve <url> &`, then `tools/play.py "click 720 450; hold w 1.5"` | Plays a page step by step from a shell and gives a picture after each step, for agents that judge or criticise a game. The page's clock, animation frames, timers and sound stand still between the steps; `rec` films what is played |

### Code map

- `index.html` + `assets/`: hand-written landing page (screenshots exported from `tools/capture.py` renders). Not generated by the build.
- `src/core/touch.js`: on-screen touch controls (phones/tablets render at about 1.25 device pixels per CSS pixel; override with `?scale=`).
- `src/core/engine.js`: device setup, globals (bind group 0), frame loop, camera and world bounds, benchmark, capture API (`window.BG`). **Its header comment is the module contract and the zero-allocation rules.**
- `src/core/nogpu.js`: lets the page load far enough in a browser without WebGPU to show its message and links.
- `src/core/world.js`: world constants, sun direction, rock positions, terrain height/material map, the six review poses and the scripted 60 s flight path.
- `src/core/{sky,shadow,post,gpu,math,terrain}.js`:
  - `sky.js`: baked atmosphere
  - `shadow.js`: static sun shadow map and baked soft ground shadow
  - `post.js`: compute-based MSAA resolve, bloom, AgX tone map
  - `gpu.js`: helpers and noise textures
  - `math.js`: matrices
  - `terrain.js`: fallback ground
- **Modules** (`src/<name>.js` + `src/shaders/<name>*.wgsl`): `tree`, `grass`, `flowers`, `ground`, `rocks`, `backdrop`, `clouds`, `volumetric`, `particles`, `fauna`. They are wired together in `src/entry.js`; each has a `src/dev_<name>.js` entry for working on it alone.
- `src/shaders/common.inc.wgsl`: the shared shader library (globals, wind field, shadows, sky and fog, night, flower species). `#include` is resolved by the build.
- `src/shaders/flora.inc.wgsl`: where every flower stands and how its stem bends, shared by the flowers (which draw them) and the butterflies (which land on them). `src/shaders/fauna.inc.wgsl`: where every butterfly is at any time, shared by the butterflies and their pheromone trails.
- `src/core/perch.js` + `src/shaders/perch_bake.wgsl`: the perch map (bind group 0, binding 12): per 2 m flower cell, the nearest flower a butterfly can land on.
- `tools/js/chase.js`: the chase camera of `tools/reel.py`. It asks the shader where the butterflies are (`BG.butterflyTrack`), so it follows them through a landing too.
- `tools/workflows/build-meadow-modules.js`: the multi-agent workflow that built the modules. It contains the full per-module design briefs and the blind-critic prompt. Run a subset with `args: {keys: ["tree", ...]}`.

### Dev machine notes

This was built on a GTX 1070 / 4-core i5 / Windows 10 / Chrome 158. Workflow agents are capped at 2 concurrent per workflow there, so run several workflows side by side for wide fan-outs.

## License

- **Code** (everything except `assets/`): [MIT](LICENSE) © 2026 Tobias Olsson
- **Media** (`assets/` screenshots and the reel): [CC BY 4.0](assets/LICENSE.md) © 2026 Tobias Olsson
