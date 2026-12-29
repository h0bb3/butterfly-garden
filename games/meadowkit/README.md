# meadowkit: what a meadow game is built on

Two prototypes share this kit (`games/wishing-proto-a`, `games/meadowyear-proto-b`). Nothing under `src/` or `tools/` is
changed by it: `meadow.html` builds to the same bytes.

    python games/meadowkit/build.py games/wishing-proto-a        # -> games/wishing-proto-a/index.html
    python games/meadowkit/play.py games/wishing-proto-a/index.html script.py   # drive it in headless Chrome, real GPU

## Facts

- `engine.js` is a copy of `src/core/engine.js` with hooks for a game: `start(factories, { name, control(cam, ctx),
  terrain(terr), ready(ctx) })`. The meadow's own keys, pointer lock, touch controls and texts are gone; `ctx.keys`,
  `ctx.cam`, `ctx.NS` (night now / target), `ctx.TI[ctx.MODE]` (3 = the scripted flight) are the game's handles.
  The globals are 176 floats longer: `ctx.GX` (`G.game`, 4 vec4f) and `ctx.homes` (`G.homes`, a vec4f per butterfly).
  The action game's branch has the same idea as a hook in the shared engine (`start(factories, game)`); the finished
  game should move to that and drop this copy.
- `build.py` copies `src/shaders` to `build/_<game>/shaders` and applies small anchored patches (`PATCHES`): the species
  of a plant, the butterflies' homes, how many bees and dragonflies are out, the far flower tint. A patch whose anchor
  no longer matches stops the build.
- The meadow's flowers are placed by the shaders from the material map (`heightTex`: b = flower mask, a = variation).
  `garden.js` writes into that map: b = the density of a plot, and the species as a code in the low bits of a
  (`a = (variation in 32 steps + code / 8) / 32`, read with `textureLoad` in `sownAt()`).
- The flowers module bakes how many plants a 2 m cell can hold once, at start-up. So `garden.terrain()` first fills the
  board with the *potential* (b = 1), the modules are created, and only then `paintAll()` writes what really grows.
  A plant that the mask lets through later is one of those the bake allowed for; without this nothing sown would show.
- The perch map (where a butterfly can land) is the game's: `gperch.wgsl` bakes it again after flowers come or go,
  with the slot counts of the potential (its own copy of the flowers' bake), so a butterfly lands on a plant that is drawn.
- During the engine's JIT warm-up `ctx.warm` is set, and during a capture (`BG.shot`) `ctx.hold`: the game's clocks stand
  still then. In the warm-up its arithmetic runs all the same, on values it puts back (`orbit.js`, plot `n` of the garden).
- The overlay (`overlay.wgsl`) is drawn with depth test `always`: it is interface, not scenery. It fades with the zoom
  (`G.game[0].w`, set by `orbit.js`) and by night.
- A click may arrive before the frame that follows its `mousemove`: take the plot from `garden.pickAt(event)`, not from
  `garden.hover`.
- `python games/meadowkit/alloc.py games/<game>/index.html` measures the garbage per frame as `tools/alloccheck.py`
  does for the meadow (use a `--dev` build to read the names). Two things made 60 B a frame and are gone: a call with
  float arguments (`garden.hex()`, `ctx.heightAt()`) boxes them, so per-frame code writes `garden.ov` itself and asks
  the height with `ctx.HQ` and `ctx.hq()`; and an `update()` that returns at once during the warm-up is not optimized
  when the game begins, so its arithmetic runs in the warm-up too and only its clocks wait for `!ctx.warm`.
- `python games/meadowkit/nogpu.py games/<game>/index.html` opens the page without WebGPU (plain http on a host that is
  not localhost) and checks that the fallback message shows.
