# Meadow Lens

A wildlife and botanical photography expedition set inside Butterfly Meadow. Stalk perched butterflies with crouch
stealth, tune a 28–180 mm telephoto lens, hold Focus Breath to slow time, switch between day, night, and UV
pollinator vision, complete rotating 12-exposure Field Assignments, and review your Contact Sheet with toggleable
Subject Pins. Built for desktop keyboard and mouse; phones and browsers without WebGPU receive a fallback card with
a link back to the meadow.

    python3 games/meadow-lens/build.py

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
