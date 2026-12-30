# Meadow Lens

A wildlife and botanical photography expedition set inside Butterfly Meadow. Stalk perched butterflies with crouch
stealth, tune a 28–180 mm telephoto lens, hold Focus Breath to slow time, switch between day, night, and UV
pollinator vision, complete rotating 12-exposure Field Assignments, and review your Contact Sheet with toggleable
Subject Pins. Built for desktop keyboard and mouse; phones and browsers without WebGPU receive a fallback card with
a link back to the meadow.

    python3 games/meadow-lens/build.py

`entry.js` boots the scene modules into `host.js` (dynamic telephoto FOV, smooth night/UV transitions, synchronized
shutter capture, desktop/no-WebGPU fallback, and mid-game device-lost recovery). `lens_fauna.js` and
`shaders/lens_fauna.wgsl` run the meadow fauna with simulation-time spook responses and generous 11–19 s perch
schedules. `verifier.js` and `shaders/lens_verify.wgsl` sample the live 4× MSAA depth buffer on the GPU to confirm
screen position, pixel diameter, clearance, and wing-slab presence for all 94 living creatures, nearby wildflowers,
rare Moon-Bells, and the Ancient Oak. `game.js` handles the Leica-style optical viewfinder, wildlife-first scoring,
Polaroid breakdown, Contact Sheet, and Field Guide persistence.

## Facts

- `host.js` keeps `../../src/core/nogpu.js` as its very first import so browsers without WebGPU show the fallback
  card cleanly instead of throwing a `ReferenceError` on `GPU*` constants.
- `shaders/lens_verify.wgsl` reproduces `flowers.wgsl`'s near-eye ducking for tall flowers (`sp >= 4u`, `< 4 m`) so
  ducks never register as phantom Moon-Bells in empty air, while keeping short ground blooms (`sp < 4u`) lockable
  down to `0.35 m`.
- Butterfly visibility uses a 13-tap 4× MSAA depth-slab test centered on the exact rendered wing centroid (`lens_fauna.wgsl` `L * k` and `rest` angle) so momentarily folded wings stay lockable (`>= 0.44`) when otherwise unobstructed while edge-on or occluded subjects drop into `Partly Hidden (×0.72)`. Solid-winged birds (Barn Swallows and Fork-tailed Kites) also require rendered slab hits so bare sky cannot score as wildlife; dragonflies and bees (whose wings are transparent and write no depth) use exact `bee()`/`dragon()` offsets with front-clearance checks.
- Shutter captures run `verifier.encodeCapture(enc)` inside the exact WebGPU command encoder of the captured frame (`host.js`), copying the canvas synchronously and awaiting that frame's depth-verified subject positions before placing the Polaroid Subject Pin — eliminating frame-lag drift on fast swallows and rising butterflies.
- `shaders/lens_verify.wgsl` marches 12 zoom-scaled camera-aligned ray cells plus a 3×3 foreground reticle super-probe (testing both tip and mid-arch Moon-Bells) so the bloom under the center reticle always takes priority over distant neighbors.
- Spook windows are tracked in simulation time (`ctx.time`, 9 s window) rather than wall-clock seconds so holding
  Focus Breath (`timeScale = 0.22`) never causes a fleeing butterfly to teleport back onto its flower.
- Viewfinder framing restricts candidate locks to the 16:10 Polaroid crop box (`sx` padded on ultrawide, `sy` inside
  `[0.09, 0.86]`) so subjects tucked behind the compass or bottom HUD bar are never scored silently.
- `bestById` stores intrinsic shot quality without the one-time `New Species +150` bonus so a genuinely better retake
  always triggers a `Shot Upgrade (+delta)` instead of being blocked as `DUP 0`.
