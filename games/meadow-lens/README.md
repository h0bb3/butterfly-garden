# Meadow Lens

A wildlife and botanical photography expedition set inside Butterfly Meadow. Stalk perched butterflies with crouch
stealth, tune a 28–180 mm telephoto lens, hold Focus Breath to slow time, switch between day, night, and UV
pollinator vision, complete rotating 12-exposure Field Assignments, and review your Contact Sheet with toggleable
Subject Pins. Built for desktop keyboard and mouse; phones and browsers without WebGPU receive a fallback card with
a link back to the meadow.

    python3 games/meadow-lens/build.py
    python games/meadow-lens/check.py        # the camera's steadiness, kites, species, the shutter, a browser that keeps nothing; the sounds
    python games/meadow-lens/soundcheck.py   # every sound rendered offline and measured (--wav DIR, --board FILE)

`entry.js` boots the scene modules into `host.js` (dynamic telephoto FOV, smooth night/UV transitions, synchronized
shutter capture, desktop/no-WebGPU fallback, and mid-game device-lost recovery). `lens_fauna.js` / `shaders/lens_fauna.wgsl` render all 190 meadow creatures with simulation-time spook responses and
generous 11–19 s perch schedules, while `lens_flowers.js` / `shaders/lens_flowers_id.wgsl` render the exact meadow
wildflowers plus a head-only ID pass. `verifier.js` renders a `384×240` `r32uint` + `r16uint` hardware ID and
distance buffer directly against the real 4× MSAA full-res scene depth buffer (`depthMS`), plus raw fauna and flower
ID passes (for clearance against grass, stems, terrain, and cross-class occlusion). Subject identity, screen centroid,
pixel size, and clearance (`visiblePixels / rawPixels`) come directly from the rendered visible pixels — zero visible
pixels means `Meadow Vista`. `game.js` handles the Leica-style optical viewfinder, wildlife-first scoring, Polaroid breakdown, Contact Sheet with click-to-enlarge
lightbox and photo export, and Field Guide persistence.

## Facts

- `host.js` keeps `../../src/core/nogpu.js` as its very first import so browsers without WebGPU show the fallback
  card cleanly instead of throwing a `ReferenceError` on `GPU*` constants.
- Every living creature (`id 1..190`: 40 butterflies, 8 dragonflies, 22 birds, all 120 bees/hoverflies) and every
  flower head within 16 m (`id 0x01000000 | (sp << 21) | (seed & 0x1fffff)`, excluding stems and leaves) renders into
  the `384×240` hardware ID buffer using the exact same vertex geometry and silhouette alpha discards as the main
  scene, tested per pixel against `depthMS`.
- Shutter captures run `verifier.encodeCapture(enc)` inside the exact WebGPU command encoder of the captured frame
  (`host.js`), copying the canvas synchronously and awaiting that frame's hardware ID buffer before placing the
  Polaroid Subject Pin — eliminating frame-lag drift on fast swallows and guaranteeing pixel-to-pin honesty.
- Spook windows are tracked in simulation time (`ctx.time`, 9 s window) rather than wall-clock seconds so holding
  Focus Breath (`timeScale = 0.22`) never causes a fleeing butterfly to teleport back onto its flower.
- The ID reducer only counts pixels inside the HUD-safe 16:10 Polaroid crop box (`sy` in `[0.085, 0.865]`, `sx`
  padded on ultrawide) so subjects tucked behind the compass or bottom HUD bar are never scored silently.
- `bestById` stores intrinsic shot quality without the one-time `New Species +150` bonus so a genuinely better retake
  always triggers a `Shot Upgrade (+delta)` instead of being blocked as `DUP 0`.
- The hand-held sway is laid over the aim each frame and taken off again at the start of the next tick (`swayYaw`,
  `swayPitch` in `game.js`); it is sized in pixels of the picture (about 1.5 at any focal length) and its strength
  eases between standing, crouching and holding breath. Before, two sine waves were added to the aim itself every
  frame: at 180 mm that swung the frame by about 300 pixels sideways, and the eye bobbed 5.5 cm. `check.py` measures
  both.
- Eye height is a stance (0.95 m crouched, 1.52 m standing) plus a trim (`Q` up, `E` down) that stays until the stance
  changes. Stealth counts only when the eye really is low (`lowCrouch()`: crouched and under 1.3 m).
- Crouching or standing with a subject locked keeps the lens on the point it was aimed at (`aimPt`, the point at the
  subject's distance straight ahead), by the exact angle, until the eye has settled or the mouse moves.
- The lock is taken by what is aimed at (within 0.42 of the frame from the middle) and kept (`liveStickyId`) until
  another subject has sat in the very middle for a third of a second while the locked one has drifted off (one that
  flies across does not take the lock, and one on the roll never takes it from a fresh one), or the locked one is on
  the roll and a fresh one is as near. T steps through what is near the reticle from left to right, and the choice stands while it
  stays there. What is on the roll already ranks at 0.3, animals as well as flowers.
- A tier holds for a third of a second (`held`: the largest size lately; what is hidden is judged as it is now), so
  a grade does not flicker with the wingbeat; the shutter scores what the readout showed.
- A species counts (the counter, the Field Guide) as soon as the lens can name it, at any tier; the New Species bonus
  waits for a shot closer than Distant (`paidSpecies`). Further individuals of a species pay ×0.7, ×0.5, ×0.35
  (`repeatMult`, fixed per individual when it is first photographed, at any distance: that photograph also counts
  it for the next one's share).
- `perched` is `state >= 1` everywhere: compass, star, assignments and pay. (The pay used to ask for 1.25, so the last
  quarter second on the flower showed a star and paid nothing.)
- If the locked subject is not in the exposed frame (a fast pan between the press and the exposure), the frame is
  not used and the game says so: no pin over empty sky, and no other subject scored in its place.
- The verifier keeps one clock for the metadata (`sampleTime`) and one for the pixels (`idTime`); the game reads no
  pixels older than a new roll or a new place (`armTime`).
- `foley.js` is every sound the camera makes, from oscillators and one second of noise: the shutter (two dry
  bursts over a short low knock, the camera's body), the film wound on (a quick run of small teeth) and running back
  after the last frame (teeth from 33 to 50 a second over the rub of the film and a thin motor, until its end snaps
  free), focus, wings, rewards, ping, the zoom ring (45 teeth a second over the barrel's friction, a loop that runs a
  little faster with the ring), cloth (low rubs and two blades of grass), breath (two bands, the mouth's own
  formants, not a hiss), the UV filter, dusk, and steps by the ground covered (a few small rustles, never twice
  alike, over a swish, then the sole on the earth). No sound of a motor has a note in it: two soft oscillators a
  fifth apart were heard as a flute, and a rising pair as a flying saucer. They go through the meadow's master gain,
  so `M` silences all of it and `,` `.` set one level for the page (`meadow-lens-vol`). `soundcheck.py` measures
  each; `check.py` runs it; a model that can hear judged them (`making-of/critique/sound-r1.md` and after).
- The lock is kept look by look, not second by second: another subject takes it only after it has been the one aimed
  at in every new picture from the lens for a third of a second (`looks`, `fresh`: the same picture judged twice is
  one look), so a slow machine with four frames a second still lets the lock move, and one glimpse does not. An
  animal in the middle part of the frame (within 0.3 of it) takes the lock from a bloom, also an animal that is on
  the roll, unless the bloom is plainly nearer the middle. T steps through the eight that rank highest near the
  reticle, from left to right.
- C (crouch, stand) holds the lens on an animal that is being stalked: 2 to 14 m off, within 0.3 of the middle, the
  locked one or the nearest to the middle, and by 0.3 rad at most (`aimPt`, `aimId`); the lock is its own again as
  soon as the grass lets it be seen, until the eye has settled. Nothing is held on a bloom or on something nearer:
  a critic's view went into the sky for the flower at their feet. Q, E, the arrows, the mouse, T and the journal
  let go of it.
- An assignment looks at what the photograph shows (`counts`): one of a subject that is on the roll already pays
  nothing, but can still be the butterfly on the wing or the bloom by night that was asked for. An assignment that
  asks for points still needs them.
- The film runs back when the twelfth photograph is on the roll (`foley.rewind()`), not at the press; a new roll
  stills what is left of it. The zoom motor runs down by itself if nobody tells it again for 1.5 s (a page that
  has stopped).
- Against the trunk, a boulder or the edge I am put outside it and only the speed into it is taken away (being put
  outside is not a speed: coming down into the trunk from above used to leave me with 96 m/s).
- The meadow's sound is mixed on the room's clock (`ctx.realDt`, in `entry.js`): holding my breath and the journal
  slow the meadow (`ctx.timeScale`), not the crickets.
- `entry.js` lets the game start without the meadow's sound (a browser that refuses `localStorage` threw there, and
  the page stood at "waking the meadow"), and any other failure of the start shows the fallback (`BG.fail`).
- Photographs are kept at 1280 × 800 (pin and label drawn at that size).
