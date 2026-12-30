# Glimmer

A game in the night meadow: you are a firefly and learn the others' language of flashes. Pairs talk in a pool of
light (one calls, the other answers); every colour answers in its own way, new every night. Watch a pair, work out
how the answer follows from the call, then answer the ones that call alone and they fly with you. When no one calls
alone any more, the old one under the oak wakes and asks in every tongue. Keyboard and mouse; a phone or a browser
without WebGPU gets a message and a link back to the meadow.

    python tools/build.py --entry games/glimmer/main.js --shaders games/glimmer/shaders --html games/glimmer/page.html --out games/glimmer/index.html
    python games/glimmer/check.py            # the logic of 6000 nights; three nights played from the title to dawn; no WebGPU; a phone
    python games/glimmer/check.py --live     # the published page: the same bytes, and it plays
    python games/glimmer/alloc.py games/glimmer/index.html    # bytes allocated per frame by the game's own code (budget 8)

`main.js` is the game, `kit.js` input, flight and tones, `glow.js` with `shaders/nk_glow.wgsl` the lights (additive
sprites, and lights that brighten what the depth buffer shows), `page.html` the page around the canvas.

## Facts

- The game hooks into the meadow's engine with `start(factories, game)`: `game.control(cam, ctx)` runs every frame
  and 15000 times in the engine's warm-up. During the warm-up `rehearse()` plays whole nights (watching pairs, right
  and wrong answers, one that flies off, the old one, a lost night, a restart, the later nights), so that V8 has
  seen every branch before the first real frame. A branch that is first taken in play throws the optimized code
  away and every number is boxed for seconds: when you add a branch to `control`, let `rehearse()` take it.
- A number handed to a function that is not inlined, or returned from one, is boxed (12 to 16 bytes a call). Per-frame
  code hands over `ctx` or typed arrays instead (`DUR`, `R2`, `GS`, `GT`), and writes the page only when something
  changed (`GS[8]`), the clock once a second.
- The state is in typed arrays (`GS` whole numbers, `GT` times; the comments at their declaration list every slot).
  `window.BG.game` shows them to the check; `BG.game.answer(i)` is the right answer for firefly `i`.
- The tongues: `rule(k, bits, len)`; amber and blue get one plain rule each (never one of the night before), violet
  both in an order that changes; from the second night the old one ends with the violet way turned round, from the
  third the green ones have a rule too. `logic.test.mjs` checks that the three examples of a pair single out its rule
  and that every violet call shows the order.
- An answer is for the firefly that listened (within 10 m and in view) at its first flash; it is lost if that one
  loses sight of me (14 m) before the answer is given.
- `?seed=N` gives the same night again.
