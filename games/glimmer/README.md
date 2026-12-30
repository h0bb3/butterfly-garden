# Glimmer

A game in the night meadow: you are a firefly and learn the others' language of flashes. Pairs talk in a pool of
light (one calls, the other answers); every colour answers in its own way, new every night. Watch a pair, work out
how the answer follows from the call (or flash the pair a call of your own and see what comes back), then answer
the ones that call alone and they fly with you. When no one calls
alone any more, the old one under the oak wakes and asks in every tongue. Keyboard and mouse; a phone or a browser
without WebGPU gets a message and a link back to the meadow.

    python tools/build.py --entry games/glimmer/main.js --shaders games/glimmer/shaders --html games/glimmer/page.html --out games/glimmer/index.html
    python games/glimmer/check.py            # the logic of 6000 nights; the sounds; three nights played from the title to dawn; no WebGPU; a phone
    python games/glimmer/soundcheck.py       # every sound rendered offline and measured (--wav DIR to listen, --board FILE for a page of buttons)
    python games/glimmer/check.py --live     # the published page: the same bytes, and it plays
    python games/glimmer/alloc.py games/glimmer/index.html    # bytes allocated per frame by the game's own code (budget 8)

`main.js` is the game, `kit.js` input, flight and sound, `glow.js` with `shaders/nk_glow.wgsl` the lights (additive
sprites, and lights that brighten what the depth buffer shows), `page.html` the page around the canvas.

## Facts

- The game hooks into the meadow's engine with `start(factories, game)`: `game.control(cam, ctx)` runs every frame
  and 5000 times in the engine's warm-up (every third of its 15000 steps: the clock runs three times as fast as the
  calls there, so the night takes its own step from its clock and not `ctx.dt`). During the warm-up `rehearse()`
  plays two nights (a first one and a later one: watching pairs, right and wrong answers, one that flies off, looking
  away, a pause, the old one lost and the old one won in its own tongue), so that V8 has seen every branch before the
  first real frame. A branch that is first taken in play throws the optimized code away and every number is boxed
  for seconds, if the branch calls something, reads an array or computes; one that only picks a constant is harmless.
  When you add a branch to `control` or `flyStep`, let `rehearse()` take it, or write it without a branch (as the
  flight does for held keys: the warm-up holds none). `python games/glimmer/check.py --cover` (best on a `--dev`
  build) lists the code a play ran and the warm-up did not; what is left there is live-only or a constant.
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
- A call is written in the box only from the second time a lone one flashes it whole while I listen; an answer given
  before that is "read off the light" (+40, what a wrong answer costs). A colour answered rightly before its pair was read, and never wrongly,
  is "worked out unseen" (+60). From the second night the layout is turned about the oak (`TURN`).
- P pauses (so does losing the pointer lock): the night's clock stands still (`GT[10]` is how far it lags the
  engine's), the tones on their way are cut off (`hush`) and the rest of a call sounds on from where it stood.
- `?seed=N` gives the same night again.
- A call of my own: flashes given while no lone one listens and I read a pair are a question to that pair (`GS[23]`,
  `ask()`). Its caller waits, the answerer answers by the pair's tongue (`ASK`, `PEND` = 4), and the notebook keeps it
  as "you asked" (kind 3) if I watched. The pair stays dark for the very call a lone one of its colour waits with:
  that answer is the player's to work out. One flash, or more than five, is no call. While one that waits listens
  (within reach and in view), flashes are its answer and never a question: the notebook says so instead of asking for
  a call. What I watched of the answer is counted from when the answer begins; after dawn nothing is asked or written.
- From the third night the old one's own tongue is two of the night's three plain tongues in a row (`CAND`: five
  to choose from once the violet one is taken out), no longer always the violet one turned round. It mutters a call
  and its answer that no other candidate explains (`mutter()`, two if one does not do), and the call it then asks is
  answered differently in every other candidate (`apart()`); both go through every call there is (14 of four
  flashes, 30 of five), and `logic.test.mjs` requires both of every one of 3000 third nights.
- The plain tongues answered rightly are kept across nights and visits (`glimmer.tongues` in localStorage, bits 1 to
  7) and shown on the title and at dawn: seven to learn.
- The flight's floor is soft (`flyStep` in `kit.js`): the height I may not go under is the ground under me and a
  little ahead, smoothed twice, plus 1.05 m; I sink toward it no faster than five times my height over it a second,
  and what the floor rises is added to my height while I am within 0.7 m of it. Clamping the camera to the terrain
  under it (as before) threw it up and down at every tussock: 327 m/s² at touchdown and 25 in a steady skim, measured
  in a simulation of the flight over the real terrain; now 27 and 5, the same at 20 and at 144 frames a second.
  The speed the floor does not allow is not kept (Q lifts at once), `land()` puts the floor where a new night sets me
  down, and under the soft floor there is a hard one 0.45 m over the ground.
- A full notebook is taller than a small window: it is cut at the window's height, turns by itself to the colour that
  matters now (the one that listens, or the pair I read), and the mouse wheel turns it.
- The sound (`kit.js`): every flash is a struck bell in its colour's voice (a `PeriodicWave` each; violet is amber's
  and blue's voices at once, the old one has an octave below), placed by where the firefly is (pan, duller and more in
  the echo the farther off), through the meadow's own master gain. `sting(kind)` is what happens (a join, a wrong
  answer, one that flies off, the old one waking, dawn), `hum()` the chord of those that fly with me. M is the meadow's
  own switch; `-` and `+` set the level of the whole page (`glimmer.vol`). Nobody on the team can hear:
  `soundcheck.py` plays each sound into an `OfflineAudioContext` and measures peak, loudness, clicks (what is left
  above 10 kHz, where no note is), tails, and that two colours do not sound alike; `check.py` runs it. A pause and a
  new night close the two ways into the echo over a few milliseconds (at once is a click) and open two new ones; a
  firefly that goes dark in the middle of its call is stilled (`still()`); the echo of what was heard rings out.
