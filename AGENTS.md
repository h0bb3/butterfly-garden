# Notes for agents

Butterfly Meadow is Tobias Olsson's own public project. `README.md` has the status, the build, the tools and the code map; read it first.

## Facts

- `index.html` is written by hand. `meadow.html` is built: change `src/` or the HTML template in `tools/build.py`, run the build and commit the result with the source.
- Use esbuild 0.25.0 (README, One-time setup). On Linux it gives the same bytes as on Windows; to be sure of your setup, build before you change anything and check that `git diff` is empty.
- The size of `meadow.html` is written in `index.html` (description, JSON-LD and the stat) and in `README.md`, in KB of 1024 bytes. Update them when it changes.
- `src/core/nogpu.js` stays the first import of `engine.js`. Without it a browser that lacks WebGPU stops at "waking the meadow…" with a ReferenceError and never shows the fallback.
- To test without WebGPU, open the page over plain http on a host name that is not localhost (Chrome: `--host-resolver-rules="MAP meadow.test 127.0.0.1"`). There `navigator.gpu` and the `GPU*` constants are really gone. Overriding `navigator.gpu` alone leaves the constants and hides the error above.
- The landing page asks for no animation frames while the hero is out of view or the tab is hidden. Keep it so.
- The links on the landing page that lead into the meadow or to the film have a `data-goatcounter-click` label starting with `landing: `. The meadow page sends events with `gcEvent`. Block `gc.zgo.at` and `goatcounter.com` in tests.
- To show that a change leaves the scene alone, open the old and the new page with `?capture` and compare the hashes of `BG.shot({pose: 0, night: 0})` and `night: 1`: they are identical from run to run. Without `?capture` the frames played before the shot make them differ.
- `tools/check.py` runs all the checks (README, Tools). Before a push: `python tools/check.py`; after the deploy: `python tools/check.py --live`. If the scene is meant to look different, `--base none`.
- On Linux a headless Chrome needs `--use-angle=vulkan` and the feature `Vulkan` to reach the GPU. Without them WebGPU runs on SwiftShader (the CPU) without a word: other pixels, very slow. `LINUX_GPU` in `tools/browser.py` has the flags; every tool that starts a headless Chrome for the scene uses them.
- Measure a change of speed against the old page back to back, several times in alternating order, and a fresh page each time: two pages open at once slow each other down, and other programs share the GPU (on a machine that also runs a language model the same scene took twice as long). `tools/bench.py --modules` and `--passes` show where the time goes; the last table is in the README. The same module measured once each in two runs has differed by 2 ms, and a laptop at its power limit changes its clock with the load, so look at the frame rate too: only repeated, interleaved runs of old and new tell a gain of a few per cent.
- With NVIDIA on Linux a headless Chrome loses the GPU device at the first canvas it hands over (Dawn: "Requested allocation size is smaller than the image requires"). `tools/bench.py` therefore draws to a texture of its own when there is no window. `tools/check.py` and `tools/capture.py` read the canvas and need another GPU there.
- Most of the grass's cost is in drawing its blades (thin triangles, 4 samples), not in computing them: rejecting blades earlier in the vertex shader or shading far ones less gave nothing measurable.
- Never use alpha-to-coverage: how the samples are spread is up to the GPU, and AMD dithers them over 2×2 pixels, which looks like a screen door on every thin thing. The shaders write their own `sample_mask` with `cover()`.
- The scripted flight (`src/core/world.js`) keeps clear of the oak's wood and leaves. After a change of the path or of the oak (also of a taper or a wobble: the random numbers then fall differently and other twigs grow), run `python tools/flightcheck.py` and look at the flight between 20 and 38 s: it has gone straight through a limb once and through the leaves once.
- The frame loop goes on after the GPU is lost, over a black canvas. A check has to look at `BG.error` at the end, not only at `BG.ready` and the frame counter.
- A heap profile books the browser's WebGPU objects (16 bytes per encoder, pass, view, command buffer) on the function that made the call. Bytes on a `compute()` or `volumetric()` hook are therefore not proof of an allocation in our code; `tools/alloccheck.py` replaces the calls with stubs to tell.
- The warm-up in `engine.js` has to pass every branch of the per-frame arithmetic, also the rare ones (bumping into the trunk, a boulder, the edge). The first time V8 takes a branch it has not seen it drops the optimized code, and every number is boxed until it has optimized again.
- Without a click or key press there is no AudioContext, and only `mix()` of `src/audio.js` runs (so that the warm-up reaches it); `play()` and the notes need a gesture. A check of the sound has to press a key.
- The rendered soundtrack (`BG.audioRender`) differs from run to run in the same page, also with a fixed `Math.random`. Compare the AudioParam calls instead, as `check.py` does.
- An agent plays a game with `tools/play.py` (README, Tools): between its calls the page stands still. That holds for a game whose clock is `performance.now()`, `Date.now()`, the time of an animation frame, a timer or an AudioContext; a game that counts frames instead runs on through the judge's thinking.
- `making-of/` is the log of how the games were made, kept for a film. It is public: nothing private goes in it, no picture or voice of a person, no link that is not public already, no path of a machine. Pictures as JPEG of at most 1440 pixels across, clips at 960 across and about a megabyte.
- A jury that scores prototypes gets them as copies under `preview/jury-<letter>/`, with nothing on the page that says who built it.
- A game lives in `games/<name>/`, sources and built `index.html` together, and builds on the meadow without changing it: `start(factories, game)` hands it the camera (the contract is in the header of `src/core/engine.js`), and `tools/build.py --entry games/<name>/main.js --shaders games/<name>/shaders --html games/<name>/page.html --out games/<name>/index.html` builds its page. A shader of its own may `#include "fauna.wgsl"` to draw the meadow's butterflies and birds where the game puts them (`games/kaleidoscope/shaders/flight.wgsl`, `hunt.wgsl`).
- `games/kaleidoscope/play.py <page> --query demo --out <folder> [--video clip.mp4]` flies that game in a headless Chrome and saves pictures or a film; `?demo` lets the game fly itself, `?demo&brave` without hiding from the kites.
- A frame can come with `ctx.dt` = 0. Dividing by it in a game's rules gave every kite a NaN bank, and a bird with a NaN in its frame is not drawn at all, without any error: the kites of Kaleidoscope were invisible through its whole prototype. Floor the step before dividing by it.
- In WGSL `pow(x, 2.0)` of a negative x is NaN, which is a black pixel after the tone map; an interpolated value can be slightly negative at a quad's edge under MSAA. Clamp first, or multiply.
- A third-person camera sits where a line of followers would fly, and a hunter that strikes the last of them strikes behind the camera. What follows the player has to be around it with the camera drawn back (`P[28]` in `games/kaleidoscope/flight.js`), and what threatens it has to come round to the front first.

## Publishing

- The one who does the work also publishes it, without asking for each step: build, test at 390×844 and 1440×900 with and without WebGPU, have the change reviewed, then push to `main`.
- GitHub Pages deploys `main` by itself. Afterwards check that https://h0bb3.github.io/butterfly-garden/ and `meadow.html` serve the new bytes and work.
- Deleting things, rewriting history and changing this section need Tobias's yes.
