# One prompt, one meadow: building a WebGPU world through a butterfly's eyes

*December 2026*

![The hero oak at the centre of the meadow](assets/hero.jpg)

I wanted to know how far a single, demanding prompt could get with an AI coding agent. Not a to-do app. A real-time 3D scene with a strict frame budget, no engines and no asset files. So I gave Claude Code [one long brief](PROMPT.md) and mostly stayed out of the way.

The result is **Butterfly Meadow**. You fly through a fantasy meadow as a butterfly, and you can see what a butterfly senses. It runs in the browser: **[fly it here](https://h0bb3.github.io/butterfly-garden/)** (Chrome or Edge, WebGPU required; phones work too).

## The brief

The prompt asked for a lot at once:

- **What to build:** a dense meadow with tall grass and wildflowers moving in the wind, and a single giant oak with twisted roots and sunlight coming through the leaves. Also moving clouds, a few rocks, and other life: butterflies, insects and birds.
- **The twist:** the butterfly's senses had to be *visible*. Scent, pheromones and ultraviolet vision drawn as particles that swirl in the wind.
- **Hard rules:** WebGPU, no Three.js or other engines, and everything procedural. No textures or models. One self-contained HTML file, with zero JavaScript allocations per frame.
- **A real target:** 2560×1440 on an RTX 5070 Ti, at most 11 ms average GPU time, and no frame over 16.7 ms during a scripted 60-second fly-through.
- **Verification built in:** a separate "blind critic" agent that sees only the renders, never the code. It reviews fixed camera poses and a recording until nothing worse than "minor" is left. Plus a GPU timestamp perf report.

## How it was built

Claude started with the engine core itself:

- WebGPU device setup, a 4× MSAA HDR pipeline and reversed-Z depth
- A baked atmosphere sky and a sun shadow map
- A compute-shader post chain for bloom and AgX tone mapping
- A small module contract that each scene part plugs into

Then it wrote a multi-agent workflow. Eight specialist agents each built part of the world in parallel: the tree, grass, flowers, ground, rocks, distant backdrop, clouds, light shafts, the sense particles, and the fauna. Each agent rendered its own module in headless Chrome, looked at the screenshots, and refined it.

![Grass and flowers at butterfly height](assets/grass.jpg)

The tooling was as interesting as the scene. With no Node.js on my machine, Claude used:

- **A Python build script** and a standalone esbuild binary.
- **Its own WGSL minifier**, which renames shader identifiers across all modules. The output was checked pixel-identical to the readable build.
- **Playwright scripts** for deterministic screenshots, GPU benchmarks and per-frame allocation tracing with V8's sampling heap profiler.
- **A GPU lock file**, so parallel agents didn't take turns crashing the graphics driver.

The whole scene ships as **one 213 KB HTML file** (83 KB gzipped). Every blade of grass, petal, cloud and bark ridge is generated on the GPU at load time.

![Looking up into the canopy](assets/canopy.jpg)

## The honest scorecard

I ran out of patience with the token bill before the agent ran out of ideas. So I told it to wrap up, and the verification gates were **not** all passed:

| Goal | Status |
|---|---|
| Visual quality | Looks great to me, but the blind critic loop never ran on the finished, integrated scene |
| Performance | On my GTX 1070: 17.5 ms average, 23.9 ms max. The 5070 Ti target is untested; my rough estimate is 4–5 ms there |
| Single file, procedural | ✅ 213 KB, no assets |
| Zero allocations | Almost: the engine core allocates nothing; the full scene allocates about 220 bytes per frame, mostly inside the browser's WebGPU calls |

The [README](README.md) has the exact numbers and the steps for closing the gaps.

![Twisted roots and rocks](assets/roots.jpg)

## After the build

The fun part came after. Each of these was one short request:

- **"Push it and deploy it so I can see it from the office."** It went up on GitHub Pages.
- **"Create a super nice landing page."** The scene moved to `meadow.html`, and the landing page uses screenshots rendered by the engine itself.
- **"Add mobile controls."** A virtual joystick, drag to look, buttons to rise and descend, and lower render resolution on phones.
- **"Make a stunning mobile-friendly reel."** A 1080×1920 video rendered frame by frame from the engine: deterministic, no screen recording, slowed down, with cross-fades and titles.
- **"Don't bloat the repo with the video."** It moved the reel to a GitHub release and rewrote the git history to remove it.

![The meadow from above](assets/aerial.jpg)

## What I took away

- **A demanding, measurable brief works.** Frame budgets, a file-size target and a blind critic gave the agent something real to aim at, not just "make it pretty".
- **Agents are good at building their own tools.** The minifier, benchmark harness and capture pipeline came out of the same session as the art.
- **Verification is the expensive part.** Rendering, critiquing and re-rendering at high resolution is where the tokens went. Next time I'll budget for it from the start.
- **Hardware matters.** Building for an RTX 5070 Ti on a GTX 1070 means every number is an estimate until it runs on the real target.

The code is [MIT-licensed](LICENSE), and the images and reel are [CC BY 4.0](assets/LICENSE.md). [Fly the meadow](https://h0bb3.github.io/butterfly-garden/), [watch the reel](https://github.com/h0bb3/butterfly-garden/releases/download/v1.0/reel.mp4), or [read the source](https://github.com/h0bb3/butterfly-garden).
