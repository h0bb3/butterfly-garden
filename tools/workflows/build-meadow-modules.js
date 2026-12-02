export const meta = {
  name: 'build-meadow-modules',
  description: 'Eight specialist agents build the Butterfly Meadow subsystems in parallel; each module is blind-critiqued from renders and refined',
  phases: [
    { title: 'Build', detail: 'one specialist per subsystem, iterating on its own renders' },
    { title: 'Critique', detail: 'blind visual critic per module (renders only)' },
    { title: 'Refine', detail: 'fix every defect above minor, re-verify' },
  ],
}

const SHARED = [
'You are one of eight specialist graphics engineers building BUTTERFLY MEADOW in parallel: a real-time WebGPU fantasy meadow that the user explores as a butterfly with a free-flying camera. It ships as ONE self-contained index.html: no engines or libraries (no Three.js/Babylon), no texture or model files - everything procedural. Priorities, in this order when they conflict: (1) visual quality, (2) stable frame pacing, (3) small bundle size. A separate blind art critic will judge renders of your module at 2560x1440 (full frames and 1:1 crops, plus consecutive frames for shimmer / aliasing / popping / banding), so it must be beautiful and stable from 10 cm to 150 m away.',
'',
'PROJECT ROOT: E:\\projects\\new_coding\\github\\butterfly-garden (Windows). Run every command from the root. Python is .venv/Scripts/python.exe (use the Bash tool) - it has Playwright, Pillow, NumPy. There is no Node.',
'',
'READ THESE FIRST (they are short and they are the contract):',
' 1. src/core/engine.js - the header comment is the module contract and the zero-allocation rules; then the ctx fields and ctx.mainPipeline / ctx.shadowPipeline.',
' 2. src/shaders/common.inc.wgsl - bind group 0 and the shared library: Globals G, hashing, terrainData/terrainH/meadowHeight, windAt/gustAt, shadowMap/shadowGroundH/cloudShadow, skyColor/ambientIrr/applyFog, domeUV/domeDir, speciesAt/speciesColor/scentColor. src/shaders/noisegen.wgsl documents the noise texture channels. src/shaders/fauna.inc.wgsl has butterflyPos().',
' 3. src/example.js + src/shaders/example.wgsl + src/dev_example.js - a complete minimal module (static mesh + instanced alpha-to-coverage cards, main pass + shadow pass). Copy its structure.',
' 4. src/core/world.js - WORLD constants, SUN_DIR, ROCKS, the height/material map, the six review POSES and the scripted flight path.',
' 5. The docstrings of tools/build.py, tools/capture.py, tools/bench.py, tools/alloccheck.py.',
'',
'WORLD AND ART DIRECTION',
' - Metres, Y up, right-handed. A single enormous ancient oak stands at the origin on a low knoll (trunk base at y = terrainH(0,0)). Meadow out to r = 150 m, camera confined to r <= 100 m and altitude <= 55 m, low hills and forest beyond.',
' - Late golden afternoon: the sun is 21 degrees above the horizon toward (-X,-Z) (G.sunDir), warm sunlight (G.sunColor is roughly (4.0, 3.0, 1.8) before N.L), blue sky ambient (ambientIrr), soft golden haze toward the sun (applyFog). Wind blows toward (+0.86, +0.5) in XZ at about 3.2 m/s with travelling gusts.',
' - Scale: the viewer is a butterfly. Grass is 0.4-1.0 m tall (meadowHeight), blades 6-10 mm wide; flower heads sit at or above the grass tips. Close-ups at 10-50 cm are normal.',
' - Look: lush, luminous, painterly-real fantasy - richer than life but with physically grounded light: glowing back-lit foliage, deep soft shadows, warm rims, cool shade. No cartoon outlines, no flat unlit colour, no plastic. Think of the best nature cinematography with a hint of magic.',
' - Butterfly senses are part of the image and scale with G.misc.z (0..1, the user can toggle it): smell = luminous scent plumes riding the wind; pheromones = glowing trails behind other butterflies; vision = ultraviolet nectar-guide patterns glowing on flowers.',
'',
'RENDERING CONVENTIONS (hard requirements)',
' - Main pass = 4x MSAA, rgba16float scene-linear HDR, depth32float REVERSED-Z (near plane 0.04 m -> depth 1, infinity -> 0, depthCompare greater). Always create pipelines with ctx.mainPipeline (group 0 = engine globals; your own bind group layouts go in layouts: [...] as groups 1..3). Pipeline-overridable WGSL constants can be passed with constants: {...}.',
' - Cut-out foliage uses alpha-to-coverage (a2c: true) with alpha sharpened by fwidth as in example.wgsl. No alpha blending for foliage, no stipple/dither transparency.',
' - Lighting recipe: col = albedo * (G.sunColor.rgb * NdotL * shadow * cloudShadow(wp) + ambientIrr(n) * ao) + translucency/specular terms; then applyFog(col, wp) LAST. Do not tone map (AgX + bloom happen in post, exposure 1). Vegetation albedo is dark (0.03-0.2 linear). Emissive glows of 2-20 bloom nicely.',
' - Shadows: receivers near the ground use shadowGroundH(wp, heightAboveTerrain) (baked contact-hardening soft shadow, two fetches, includes wind-driven dapple motion); the tree, rocks and anything elevated use shadowMap(wp, n). Only the tree and rocks cast: implement drawShadow with ctx.shadowPipeline; in that pass G.viewProj is the light matrix, G.wind.z = 0, G.camPos = (0,8,0), G.misc.x is tiny - so reuse your vertex code and multiply every wind displacement by G.wind.z. The shadow map is a 48 m box centred on the oak.',
' - Temporal stability is judged strictly. Keep thin geometry at least ~1.2 px wide: widen with distance (a pixel at distance d is d * G.misc.x metres wide) and compensate coverage through alpha / density; make every LOD transition continuous (scale or fade, never pop, never screen-door dither); sample noise in fragment shaders with mips (noiseTex has a full mip chain) or explicit LOD; fade fine normal detail and specular sparkle with distance; no per-frame random numbers (stable hashes only; ign() only for static patterns).',
' - WGSL gotchas: textureSample (implicit derivatives) must be called in uniform control flow - before any discard / early return and outside branches - otherwise use textureSampleLevel; vertex and compute stages must use textureSampleLevel. saturate() is a builtin. Abstract literals convert, but typed i32/u32/f32 values never mix implicitly.',
' - ZERO PER-FRAME JS ALLOCATIONS: the rules in the engine header are mandatory and non-obvious - floating-point math in once-per-frame code allocates heap numbers until V8 optimises it, so ALL per-frame math goes in update(ctx) (which the engine JIT-warms), and compute/draw hooks contain only WebGPU calls with handles and small integers read from Int32Array/Uint32Array; every integer passed to WebGPU, including firstInstance, must be below 2^30. Verify with tools/alloccheck.py: the foundation alone shows ~310 bytes/frame attributed to run and frame (browser-created WebGPU handle objects, unavoidable). Your module must not add any line that points into your own functions.',
' - Performance is measured on THIS machine (GTX 1070) at 2560x1440: .venv/Scripts/python.exe tools/bench.py build/<key>.html prints GPU ms for 9 views. Baselines: build/base.html (sky + terrain + post) = 1.30 ms mean; build/example.html (plus the stand-in tree) = 1.57 ms mean. Your budget is the mean ADDED by your module; no single view may exceed 1.6x the budget. The shipping target GPU is roughly 4x faster, so the budget is a hard ceiling, not a goal to fill - but do spend it on visible quality.',
' - Bundle size is priority 3: write compact code, generate geometry procedurally, no big literal tables, no dead code or debug leftovers in the final files.',
'',
'FILE OWNERSHIP (other agents are editing the same tree right now)',
' - Create and modify ONLY the files listed under YOUR FILES. Never edit src/core/*, src/shaders/common.inc.wgsl or any other existing shader, other modules files, or tools/*. If the core lacks something, work around it inside your module and list it under coreRequests in your report.',
' - Each src/shaders/<name>.wgsl (not *.inc.wgsl) becomes a named export of the virtual module @shaders (import { grass } from "@shaders"). Start programs with: #include "common.inc.wgsl". You may add your own *.inc.wgsl files, prefixed with your module key.',
'',
'HOW TO WORK',
' - Build:   .venv/Scripts/python.exe tools/build.py --dev --entry src/dev_<key>.js --out build/<key>.html',
' - Capture: .venv/Scripts/python.exe tools/capture.py build/<key>.html --out shots/<key> --pose 0,1,3 --view 1280x720',
'            .venv/Scripts/python.exe tools/capture.py build/<key>.html --out shots/<key> --cam "x,y,z,yawDeg,pitchDeg" --name close1 --crops --view 1280x720 [--time 20]',
'   Then LOOK at the PNGs with the Read tool: <name>_view.png is the whole frame downscaled, <name>_cropN.png are its four quadrants at native resolution (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right). Shader compile errors and GPU validation errors are printed by the capture tool (exit code 2).',
'   --cam: yaw 0 looks toward -Z, positive yaw turns right (toward +X); pitch positive looks up; y is ABSOLUTE world height (terrain near the oak is around y = 1 to 2.5). The sun is at yaw about 210 deg, so e.g. --cam "20,4,35,-30,5" looks at the oak with the sun behind it, and --cam "-20,4,-35,150,0" looks at it front-lit.',
' - Iterate visually MANY times: render, look hard at the full frame and the 1:1 crops, fix, repeat. Judge near (0.1-2 m), mid (10-30 m) and far (80-150 m), toward the sun (back-lit) and away from it (front-lit), and from above (pitch -30..-70 at y 20-50). Check motion with consecutive frames: --out shots/<key>/seq --flight 21:21.07:60 --crops (4 frames 1/60 s apart) and compare the same crop across frames for popping, crawling and shimmer. Be your own harshest critic: good enough is not the bar - a viewer should say it is beautiful.',
' - GPU tools are serialised across all agents by a lock: run them in the foreground, one at a time, never in the background. Do not run bench.py --flight (it opens a window for 70 s and blocks everyone); quick mode only.',
' - Your dev entry src/dev_<key>.js starts the engine with the core terrain, the example stand-in tree (createExample - it gives you real shadows to look at) unless your brief says otherwise, and your module.',
'',
'FINISHING (do all of it)',
' 1. The final build of build/<key>.html must run with no console errors (capture exit code 0).',
' 2. Run tools/bench.py and tools/alloccheck.py on it and note the numbers.',
' 3. Render the review set for the blind critic into shots/review/<key>/ (delete older PNGs there first):',
'      tools/capture.py build/<key>.html --out shots/review/<key> --pose all --crops --view 1280x720',
'      plus 4 to 8 extra --cam views of your own (--name descriptive_name --crops --view 1280x720) covering near / mid / far, your hero angles AND your worst cases',
'      tools/capture.py build/<key>.html --out shots/review/<key>/seq --flight 21:21.07:60 --crops   (choose a flight time where your module is prominent; the flight keys are in world.js)',
' 4. Return the structured report. Be factual: measured numbers and real known issues - the report feeds integration, it is not a sales pitch.',
].join('\n')

const MODULES = [
  {
    key: 'grass', budget: 11,
    subject: 'the grass of the meadow (blades, seed heads, density, wind bending, lighting, distance behaviour)',
    ignore: 'the blob-shaped stand-in tree, the plain ground texture, the empty sky, missing flowers',
    brief: [
'YOUR MODULE: GRASS - the meadow itself. It dominates almost every frame, and the butterfly flies through it.',
'YOUR FILES: src/grass.js (export async function createGrass(ctx)), src/shaders/grass.wgsl (+ optional src/shaders/grass_*.inc.wgsl), src/dev_grass.js.',
'BUDGET: 11 ms mean added on the GTX 1070 at 2560x1440 (the largest budget in the project).',
'',
'GOAL: a dense, lush meadow of tall grass swaying in the wind, convincing from 10 cm to 150 m.',
'REQUIRED DESIGN (deviate only if you have something measurably better):',
' - Blades are real geometry generated in the vertex shader (triangle strips; Bezier-curved, tapered to a point, slightly folded along the midrib and twisted), instanced with NO per-instance buffers: derive everything from instance_index. Tile scheme: 4 m base tiles covering the meadow (r <= ~165 m); blade k of tile T sits at an R2 low-discrepancy position inside the tile (so drawing only the first N blades of a tile still covers it uniformly) and all other attributes come from hashes of (T, k). Encode (tile, blade) in instance_index through firstInstance (keep it below 2^30; select LOD variants with separate pipelines / override constants rather than high bits).',
' - CPU side: update(ctx) culls tiles against ctx.planes and picks per-tile instance counts and geometric LOD into Int32Array draw lists; draw(pass) only issues the draws. Group distant tiles (e.g. 16 m groups that interleave their sub-tiles so the prefix property still holds, with blade identity unchanged) to keep draw calls below ~250. Precompute per-tile height bounds at init (ctx.heightAt).',
' - Density about 800-1200 blades per square metre next to the camera, thinning smoothly with distance (roughly proportional to 1/d^2 beyond 8-10 m) while the surviving blades widen so coverage and a >= 1.2 px width are preserved; blades close to their cut-off index shrink smoothly to nothing (no popping when the camera moves). Geometric LOD about 7 segments near, 3-4 mid, 1-2 far, switched per tile only where the difference is sub-pixel. Aim for <= ~700k blades drawn in typical views.',
' - Use terrainData(): g = grass factor (density and height; no grass where it is 0: under the oak, under rocks, beyond the meadow edge), a = variation. meadowHeight(d) is the mean blade height. Variety matters: clumping, several blade types (fine fescue, broader blades, tall stalks with feathery seed heads / plumes that catch the low sun), colour variation from deep green to dry straw tips, per-clump tint from noise, occasional bent or broken blades.',
' - Wind: bend with windAt()/gustAt() so visible waves roll across the meadow, plus per-blade flutter; bending must preserve blade length (rotate/shear the Bezier control points, do not just translate tips).',
' - Shading: two-sided; normal rounded across the blade width; strong transmitted light when back-lit (the sun is low - looking toward it the meadow must glow yellow-green with bright rims, looking away it is richer and darker with soft sheen); gentle anisotropic specular at grazing angles that fades with distance; ambient occlusion darkening toward the base and inside dense areas; shadowGroundH (pass the height above ground you already know), cloudShadow, ambientIrr, applyFog.',
' - Far field (> 80 m): must be completely stable - converge to a smooth average colour that matches the terrain underneath (the ground module will match the average grass colour; report your average lit albedo in integrationNotes), fade normal variation and specular.',
' - Near field: when the camera sits inside the grass, blades pass within centimetres of the lens; they must still look good (smooth curvature, soft translucency, no faceting, no z-fighting with the ground, bases meet the terrain).',
' - No drawShadow (grass does not cast into the static map).',
'Dev entry: core terrain + createExample + your module. Typical checks: pose 1 (inside the grass), pose 0 and 4 (mid distance, back-lit / front-lit), pose 5 (aerial: the whole meadow must read as continuous grass with no tile borders, LOD rings or bald distance band).',
    ].join('\n'),
  },
  {
    key: 'flowers', budget: 3,
    subject: 'the wildflowers (stems, leaves, petals, six species, their glowing ultraviolet nectar-guide patterns, patches of colour across the meadow)',
    ignore: 'the blob-shaped stand-in tree, the plain ground, the missing grass (flowers stand on bare ground here; in the final scene 0.4-1 m grass surrounds their stems), the empty sky',
    brief: [
'YOUR MODULE: FLOWERS - colourful wildflowers and the butterfly VISION sense (ultraviolet nectar guides).',
'YOUR FILES: src/flowers.js (export async function createFlowers(ctx)), src/shaders/flowers.wgsl (+ optional flowers_*.inc.wgsl), src/dev_flowers.js.',
'BUDGET: 3 ms mean added.',
'',
'GOAL: drifts of wildflowers through the meadow that are gorgeous in a 20 cm close-up (the butterfly lands on them) and read as patches of colour from 100 m.',
' - Six species, chosen with speciesAt(xz, r) and coloured from speciesColor(s): 0 poppy (4-6 broad, crinkled, silky scarlet petals, dark centre with stamens), 1 cornflower (fringed, tubular blue florets), 2 ox-eye daisy (white rays around a domed golden disc), 3 buttercup (glossy five-petal cup), 4 foxglove (a tall spike of hanging spotted bells), 5 moon-bell (the fantasy species: nodding translucent cyan bells with a soft bioluminescent glow, emissive about 2-4).',
' - Placement: flowers grow where terrainData().b (flower mask) is above 0, density proportional to the mask (about 6-14 per square metre inside patches next to the camera), plus sparse strays elsewhere in the meadow where terrainData().g > 0.3 (about 0.2 per square metre). Use a tile scheme driven by instance_index and hashes with NO per-instance buffers (tiles culled in update(ctx), draws issued in draw(); firstInstance below 2^30), with continuous distance thinning (R2 sequence prefix + shrink near the cut-off) as density falls with distance.',
' - Geometry: curved thin stems, a few leaves, and heads with real petal geometry up close (build unit meshes per species on the CPU at init and instance them, or build them procedurally in the vertex shader); cheaper representations at distance down to soft discs / camera-facing sprites >= 1.5 px with alpha-compensated brightness beyond ~40 m. Every transition continuous. Heads sit at meadowHeight(terrainData) x 0.9-1.35 above the ground so they float at or above the grass tips; slightly larger than life (heads 4-12 cm) for readability. Petals need thickness cues: curvature, cupping, overlap, slight irregularity - never flat plus-shaped crosses.',
' - Wind: stems bend with windAt() consistently with the grass (length preserving), heads nod.',
' - Shading: petals are thin and translucent (they glow when back-lit by the low sun), velvet/silk sheen, subtle veins and colour gradients toward the centre, darker stems and leaves; shadowGroundH, cloudShadow, ambientIrr, applyFog.',
' - BUTTERFLY VISION (required, scaled by G.misc.z): every flower carries an ultraviolet nectar guide that humans cannot see - bullseye rings and radial streaks converging on the nectar, in a UV hue (violet / electric blue-white, with a per-species pattern), softly pulsing, emissive HDR so it blooms. Clearly visible and magical but elegant, not a neon mess; the petal colour must still read. At distance each flower keeps a small steady glowing core so patches twinkle as beacons across the meadow (stable - no flicker or sub-pixel sparkle). With G.misc.z = 0 the flowers look natural.',
'Dev entry: core terrain + createExample + your module (no grass in your build: judge the flowers on bare ground, but remember stems will be half hidden by grass in the final scene, so heads and upper stems matter most). Find flower patches with a high aerial capture first (e.g. --cam "0,50,60,0,-55"), then go close.',
    ].join('\n'),
  },
  {
    key: 'tree', budget: 5,
    subject: 'the hero oak tree (trunk, bark, limbs, twisted roots, leaves, crown shape, light through the leaves)',
    ignore: 'the plain ground, missing grass/flowers/rocks, the empty sky',
    brief: [
'YOUR MODULE: THE HERO OAK - the centrepiece of the whole scene.',
'YOUR FILES: src/tree.js (export async function createTree(ctx)), src/shaders/tree.wgsl (+ optional tree_*.inc.wgsl), src/dev_tree.js.',
'BUDGET: 5 ms mean added (worst view, inside the crown, <= 8 ms).',
'',
'GOAL: one enormous, ancient, characterful English oak at the origin - the kind of tree people travel to see.',
' - Form: massive short trunk (about 1.1 m radius at chest height flaring to about 1.9 m at the base), first fork at 3-4 m, heavy limbs that spread wide and nearly horizontal with elbow bends and a slight droop then upturn at the tips, gnarled and twisting; crown radius about 15-17 m, total height about 19-22 m. Everything MUST fit inside the shadow box: |x| < 20, |z| < 20, height above the base < 23 m. The crown needs structure: branch-following leaf masses, layered clusters, sky holes, depth - not a ball or a lollipop.',
' - Twisted roots: thick surface roots radiating 4-7 m from the trunk, snaking, forking, diving into and re-emerging from the soil, merging with the trunk flare organically (no visible tube intersections or seams: build the flare and roots as one coherent generalized-cylinder system with generous smooth blending and continuous bark shading). Keep clear of the boulders in ctx.rocks ([x, z, radius, seed]) or wrap around them. Root tops must sit on the terrain (ctx.heightAt).',
' - Generation: on the CPU at init with a deterministic seeded RNG (space colonisation or a guided recursive growth - your choice), generalized cylinders with ring vertex counts scaled by radius, proper branch junction geometry (child branches emerge from within the parent with a collar), at most about 250k triangles of wood. Thin twigs carry the leaves.',
' - Bark: procedural in the fragment shader - deep furrowed ridges that follow the limb direction, plates and cracks, moss and lichen on upper and shaded sides, darker crevice AO, AO at junctions and where roots meet soil; it must hold up from 20 cm (use branch-space coordinates along/around the limb passed from the vertex shader; normal perturbation from noiseTex/noise3Tex with mips).',
' - Leaves: 250k-450k instanced leaf cards (static instance buffer built at init; quad or folded quad from vertex_index) with a procedural lobed oak-leaf silhouette plus midrib and veins in the fragment shader, alpha-to-coverage, two-sided lighting with strong subsurface transmission (the low sun shining THROUGH the leaves must glow gold-green and is the money shot), colour variation per leaf and per cluster, precomputed depth-in-crown ambient occlusion per leaf, self-shadowing via shadowMap(). Leaves cluster on twigs near branch ends, oriented plausibly (roughly facing outward/up with variation). Distance LOD: draw a prefix of a shuffled leaf buffer and enlarge the remaining leaves continuously so far views are cheap and shimmer-free (compute the count in update(ctx); the count passed to draw must be an integer below 2^30).',
' - Wind: limbs sway slowly and hierarchically (amplitude grows along each branch, phase from windAt/gustAt), leaves flutter; every displacement multiplied by G.wind.z so the shadow pass (wind 0) renders the rest pose. drawShadow renders wood and leaves (alpha-tested) into the static map.',
' - Hero views to nail: pose 0 (far, back-lit: a grand silhouette with glowing translucent rim leaves and light breaking through gaps), pose 2 (under the crown looking up into the sun through layers of leaves and branches), pose 3 (roots and bark close-up), and flying among the branches (leaf close-ups at 20-50 cm must look like real oak leaves, not green confetti).',
' - The camera cannot enter the trunk (cylinder r = 1.5 m up to 4 m) but flies freely among the limbs.',
'Dev entry: core terrain + your module only (do NOT include createExample).',
    ].join('\n'),
  },
  {
    key: 'ground', budget: 2.5,
    subject: 'the ground surface near the oak (soil, moss, leaf litter), the boulders, and the distant backdrop (forest edge, hills, far mountains, horizon)',
    ignore: 'the blob-shaped stand-in tree, missing grass and flowers, the empty sky',
    brief: [
'YOUR MODULE: GROUND, ROCKS AND BACKDROP.',
'YOUR FILES: src/ground.js (export async function createGround(ctx) - a full replacement for src/core/terrain.js, which you copy and improve rather than edit), src/shaders/ground.wgsl, src/rocks.js (createRocks), src/shaders/rocks.wgsl, src/backdrop.js (createBackdrop), src/shaders/backdrop.wgsl, src/dev_ground.js.',
'BUDGET: 2.5 ms mean added for all three together (measured against build/example.html minus the core terrain it replaces).',
'',
'1. ROCKS: ctx.rocks lists the boulders [x, z, radius, seed] near the oak. Weathered boulders half sunk into the ground (not spheres): CPU-generated at init (subdivided, displaced, irregular with a few flat fracture faces and rounded edges; a couple of smaller stones nestled against the big ones), procedural shading (triplanar noise: strata, cracks, mineral speckle, colour variation; moss and grass-green on the tops and shaded north sides; pale lichen patches; darker damp band at the base), contact ambient occlusion where rock meets soil, receive shadowMap(), cast via drawShadow. They must hold up from 20 cm.',
'2. GROUND MATERIAL: where the grass thins (under the oak: terrainData().g low) the ground is visible - rich dark soil, moss, a litter of fallen oak leaves and twigs, scattered pebbles, clover-like micro-detail; convincing from 15 cm (procedural detail with real shading: normal perturbation, AO, a little parallax-like depth). Under dense grass it is dark soil/thatch (it will be mostly hidden). At distance it must match the average colour of the grass that covers it (lit albedo roughly (0.05, 0.10, 0.02) x lighting, tune later) so the grass LOD fade is seamless, and be perfectly stable (mipped / explicit-LOD noise; no shimmer). Keep the mesh layout of core terrain (fine 0.5 m inner grid + coarse ring), order: 90.',
'3. BACKDROP: beyond the meadow the world must feel complete from every allowed camera position (up to 55 m altitude at r <= 100 m): a forest edge on the surrounding hills from about r = 150 m (instanced stylised-realistic tree crowns with trunks: varied species, sizes and tints, well shaded with soft self-shadowing and sun rim / back-light glow, about 800-2000 instances, larger and denser with distance into a continuous canopy), then layered far hills and blue mountains fading into the haze out to several km. The square edge of the terrain mesh (+-256 m) and any bare horizon line must never be visible. The hills between r = 150 and 256 m come from the height map (terrainH) - shade them as rough grass and forest floor, not bare brown. Use applyFog for aerial perspective; distant layers should be soft, luminous and stable (no shimmer on the tree line when the camera moves).',
'Dev entry: createGround + createRocks + createBackdrop + createExample (no core terrain). Check pose 3 (rocks and soil close-up), pose 0/4 (horizon behind the oak and with the sun behind you), pose 5 and other high views in all directions (e.g. --cam "0,55,0,<yaw>,-12" for yaw 0, 90, 180, 270) for holes in the backdrop.',
    ].join('\n'),
  },
  {
    key: 'clouds', budget: 1.5,
    subject: 'the sky: volumetric clouds, their lighting and motion, the sun and its glow, the horizon haze',
    ignore: 'the blob-shaped stand-in tree, the plain ground, the bare hills',
    brief: [
'YOUR MODULE: CLOUDS - realistic volumetric clouds drifting across the sky, plus their shadows on the meadow.',
'YOUR FILES: src/clouds.js (export async function createClouds(ctx)), src/shaders/clouds.wgsl, src/shaders/clouds_sky.wgsl and other src/shaders/clouds_*.wgsl, src/dev_clouds.js.',
'BUDGET: 1.5 ms mean added.',
'',
'ARCHITECTURE (required): the world is only 100 m wide while clouds are kilometres away, so there is no parallax worth simulating. Raymarch the clouds from a fixed origin into the cloud dome texture ctx.tex.dome (2048x2048 rgba16float, hemi-octahedral mapping: domeDir(uv) / domeUV(dir) in common.inc.wgsl, reaching ~5 degrees below the horizon; rgb = in-scattered cloud radiance (premultiplied), a = transmittance of the sky behind) and TIME-SLICE it: every frame a compute pass refreshes 1/16 of the texels (a 4x4 interleaved pattern stepped by an integer frame counter kept in an Int32Array - one dispatch of 512x512 invocations writing with textureStore), so each texel is at most 16 frames old. Evaluate every texel at the current time so motion stays smooth; clouds move slowly, so the interleave is invisible. This affords a high-quality march (64-128 primary steps, 6-8 light steps). The capture tool runs 150 simulation-only steps before each screenshot, so the dome is fully converged there.',
' - Provide drawSky(pass, ctx) (see the module contract) with your own sky shader: copy src/shaders/sky.wgsl to src/shaders/clouds_sky.wgsl and improve the composite - e.g. bicubic / Catmull-Rom dome filtering, the sun disc and a refined glare, a silver lining term - while keeping the baked atmosphere (skyColor). Pipeline: ctx.mainPipeline({ vs: "vsFSQ", depthWrite: false, depthCompare: "greater-equal", ... }) exactly like src/core/sky.js.',
' - Cloud model: Schneider / Hillaire style - tiling Perlin-Worley base shape + higher-frequency Worley detail erosion (generate your own 3D noise textures at init with compute, e.g. 128^3 and 32^3 rgba8unorm; init cost well under a second), a weather/coverage field, height gradients for cumulus (flat-ish bases around 1.2-1.6 km, cauliflower tops to 3-4 km), Beer-Lambert with powder term, multiple-scattering octave approximation, dual-lobe Henyey-Greenstein phase (silver lining toward the sun), ambient light from the sky above and the ground below. Lit by the low warm sun: golden-white sunward faces, cool blue-grey shaded sides and bases, bright rims near the sun. Add a thin high cirrus / altocumulus layer for depth. Fair-weather coverage about 35-50% with a few big towers and plenty of blue; keep the sun itself unobstructed most of the time as seen from the meadow (it must light the oak) - bias the weather field accordingly.',
' - Aerial perspective: clouds toward the horizon fade into the atmosphere colour (skyColor(dir)) with distance; curvature of the cloud layer over the horizon (march against spherical shells) so the far cloud deck recedes convincingly.',
' - Motion: the cloud field drifts with a high-altitude wind (visible but slow), tops evolve slightly.',
' - Cloud shadows: keep ctx.tex.cloudShadow updated (256x256 rgba8unorm, r = sun transmittance at a ground point, covering world xz in [-512, 512]^2 with uv = xz / 1024 + 0.5; time-sliced too) by marching from the ground toward the sun through the same density field, clamped to >= ~0.3 so shadowed meadow is dimmed, not black. Shadows should drift across the meadow now and then.',
' - Quality bar: looks like photographed cumulus - crisp billowing tops, soft bases, real depth and self-shadowing; no blobby metaballs, no noise speckle, no visible tiling, no pixelation or interleave pattern at 2560x1440 (a dome texel is about 0.07 degrees, a screen pixel about 0.043), no banding in soft gradients, no seam at the horizon.',
'Dev entry: core terrain + createExample + your module. Check poses 0, 4, 5, plus views straight up, toward the sun, away from it, and along the horizon in every direction; and render the same view at --time 20, 60, 200 to confirm variety and that the sun stays mostly clear.',
    ].join('\n'),
  },
  {
    key: 'volumetric', budget: 3,
    subject: 'the volumetric light: sun shafts (god rays) streaming through the tree canopy and the golden haze under and around the tree',
    ignore: 'the blob-shaped stand-in tree itself (the real oak replaces it later), the plain ground, the empty sky',
    brief: [
'YOUR MODULE: VOLUMETRIC LIGHT SHAFTS - the sun shining through the branches and leaves, as visible beams in the air.',
'YOUR FILES: src/volumetric.js (export async function createVolumetric(ctx)), src/shaders/volumetric.wgsl (+ optional volumetric_*.inc.wgsl), src/dev_volumetric.js.',
'BUDGET: 3 ms mean added.',
'',
'DESIGN (required):',
' - True volumetric shafts, not a screen-space radial blur: for every pixel march the view ray through a local golden haze and sample the static sun shadow map at each step (G.shadowVP; textureSampleCompareLevel on shadowTex or textureLoad for a hard test), so beams are correct in 3D from any angle - from afar, from inside the crown, and when the sun is off-screen. Restrict the march to the shadow-map volume (intersect the ray with the light-space box: 48 m x 48 m cross-section around the oak, see src/core/shadow.js for the matrices) and to the scene depth (ctx.depthMSView is a texture_depth_multisampled_2d; read sample 0; reversed-Z infinite projection: view distance along the camera forward axis = near / depth with near = 0.04; depth 0 = sky).',
' - Hooks: volumetric(enc, ctx) renders your passes after the main pass; hand the result to the post chain with ctx.post.setVolumetricView(view) (see src/core/post.js: the resolve does col = col * vol.a + vol.rgb with a bilinear fetch at uv, rgb = in-scattered light, a = transmittance). Render the march at half resolution (rgba16float), then do your own depth-aware (bilateral) upsample into a full-resolution rgba16float target and give THAT view to the post chain. Implement resize(ctx) for the targets and call setVolumetricView from it.',
' - Noise handling without temporal accumulation: jitter the ray start per pixel with a 4x4 interleaved pattern that is static in screen space, then remove the pattern exactly with a matching 4x4 depth-aware blur before / during the upsample. 24-32 steps. The result must be noise-free AND free of temporal crawl when the camera moves.',
' - Medium: thin haze that is denser near the ground and under the canopy (height falloff), with slight slow wispiness from noise3Tex drifting with the wind (explicit LOD), Henyey-Greenstein forward scattering (g about 0.7, plus a small isotropic part) so the beams blaze when looking toward the sun and stay subtle otherwise; light colour = G.sunColor x cloudShadow at the oak; a little ambient in-scatter from skyColor so shadowed air is not black. Tasteful: clearly visible separate shafts and dappled light volumes under the tree, never a fog soup - the scene must keep its contrast and the oak its dark backlit silhouette.',
' - No halos or leaks at depth discontinuities (thin foreground blades against bright shafts), no half-resolution blockiness, no banding (use 16f targets; the final pass dithers), no hard cut at the edge of the shadow-map volume (fade the medium out toward the box faces).',
'Dev entry: core terrain + createExample + your module (the example blob tree is your shadow caster; the real oak is being built in parallel with a more open, layered crown, so make shaft contrast robust to both dense and porous canopies). Hero checks: pose 0 (shafts fanning out of the back-lit crown toward the camera), pose 2 (from underneath, looking up into the sun), pose 1, and a side view such as --cam "30,6,-8,-75,2" where beams are seen crossing the frame; also a view far from the tree looking away from it (the effect must vanish cleanly).',
    ].join('\n'),
  },
  {
    key: 'particles', budget: 3,
    subject: 'the butterfly-sense particles: glowing scent plumes rising from flower patches and streaming on the wind, pheromone trails of (invisible here) butterflies, the faint aura of the oak, and drifting sunlit pollen/seeds',
    ignore: 'the blob-shaped stand-in tree, the plain ground, missing grass and flowers (scent rises from where flower patches will be), missing butterflies (their pheromone trails are still drawn), the empty sky',
    brief: [
'YOUR MODULE: SENSE PARTICLES - the butterfly SMELL and PHEROMONE senses made visible, plus drifting pollen. This is the signature effect of the piece: "the senses of the butterfly are physically seen on screen - particles moving and swirling, affected by the wind".',
'YOUR FILES: src/particles.js (export async function createParticles(ctx)), src/shaders/particles.wgsl (+ optional particles_*.inc.wgsl / extra particles_*.wgsl programs), src/dev_particles.js.',
'BUDGET: 3 ms mean added (simulation + rendering).',
'',
'DESIGN:',
' - A GPU particle system: compute-shader simulation (compute(enc, ctx)) over a storage buffer, rendered in drawTransparent(pass, ctx) as instanced camera-facing quads built from vertex_index, HDR additive or premultiplied blending (blend state passed to ctx.mainPipeline, depthWrite: false; particles are depth-tested against the MSAA scene). Group 0 is visible to compute, so windAt(), terrainData(), noise3Tex etc. work there; use your own bind group layouts for the particle buffers.',
' - Advection: the shared wind field windAt(p) (the same one that bends the grass - particles must visibly ride the gusts) plus curl-like turbulence from noise3Tex (rgb - 0.5 as a vector field at two scales, scrolling with time) so the streams curl into eddies and filaments; gentle buoyancy; stay above the terrain. Frame-rate independent (dt = G.camRight.w, time = G.camPos.w). Respawn with stable hashes of particle index + per-particle generation counter (no Math.random, no per-frame CPU work).',
' - Start in a steady state: screenshots are taken after only ~2.5 s of pre-roll, so initialise ages and positions as if the system had been running (e.g. advance spawn positions analytically along the mean wind by their age).',
' - Layers (1-3 scale with the sense intensity G.misc.z; 4 is always on):',
'   1. SCENT PLUMES (smell): flowers exhale luminous scent. Spawn at random points where terrainData().b (flower mask) is high, at flower-head height (terrainH + meadowHeight x ~1.1), coloured by scentColor(speciesAt(xz, r)). The particles rise a little, then stream downwind in coherent ribbons and filaments, braid and swirl, thin out and fade over 8-15 s. It should read as flowing rivers of coloured scent that a butterfly could follow upwind to the nectar: many small soft motes and short velocity-aligned streaks forming silky strands - never big blobs or a uniform fog. Concentrate particles where the viewer is (spawn preferentially within ~45 m of the camera, with fade-in/out so nothing pops as the camera moves), roughly 150k-300k particles in total.',
'   2. PHEROMONE TRAILS: every butterfly i < BUTTERFLY_N at butterflyPos(i, time) (include fauna.inc.wgsl) sheds a glowing helical trail - rose-magenta with violet sparkle - that lingers about 6 s, spreads and drifts with the wind.',
'   3. THE OAK: a slow, faint green-gold exhalation sinking and drifting from the crown (around y = 8-18 m above the origin, radius ~14 m) - sparse.',
'   4. POLLEN AND SEEDS: sunlit motes and a few dandelion-like seeds drifting everywhere near the camera, lit by G.sunColor x shadowGroundH x cloudShadow so they sparkle inside sunbeams and vanish in the shade.',
' - Rendering: soft round sprites (gaussian falloff), stretched along screen-space velocity; clamp sprite size to >= 1.5 px and compensate brightness so nothing flickers at sub-pixel size; fade out within ~0.4 m of the camera (no giant sprites in the face), fade with fogTransmittance(wp); emissive HDR 1-8 so bloom makes them glow; slight twinkle is fine but must be smooth in time. Balance: the senses are clearly visible and magical from pose 1 and pose 4 yet the meadow remains readable - a veil of flowing light, not a snowstorm.',
'Dev entry: core terrain + createExample + your module. Check poses 1, 4, 0, 5 and close views inside a flower patch looking across the wind (find patches via terrain flower mask: capture from above first). Check motion with the --flight sequence: streams must flow smoothly, no popping.',
    ].join('\n'),
  },
  {
    key: 'fauna', budget: 1,
    subject: 'the animals: butterflies (wings, patterns, flapping poses), other insects (bees, dragonflies, gnat swarms), and birds in the sky',
    ignore: 'the blob-shaped stand-in tree, the plain ground, missing grass and flowers, the empty sky',
    brief: [
'YOUR MODULE: FAUNA - other butterflies, insects and birds that make the meadow alive.',
'YOUR FILES: src/fauna.js (export async function createFauna(ctx)), src/shaders/fauna.wgsl (+ optional fauna_*.wgsl; do NOT edit src/shaders/fauna.inc.wgsl), src/dev_fauna.js.',
'BUDGET: 1 ms mean added.',
'',
' - BUTTERFLIES: BUTTERFLY_N (40) butterflies at butterflyPos(i, t) from fauna.inc.wgsl (do not change that function: the particle module sheds pheromone trails from exactly these positions), heading along butterflyVel with banking. Each has a body (head, thorax, abdomen, antennae) and four wings that flap at about 8-12 Hz with irregular glide pauses, wing-fold at the top of the stroke, body bobbing in counter-phase. Procedural wing art in the fragment shader with real silhouettes (scalloped edges, tails for swallowtails) via alpha-to-coverage: several species - a monarch-like orange with black veins and white-dotted borders, an iridescent blue morpho whose colour shifts with view angle, a yellow swallowtail with tails, a small white/brimstone, a peacock with eyespots - translucent when back-lit, with a fine scale sheen. They must be lovely at 20 cm (the camera can pass that close) and read as fluttering flecks of colour at 60 m (>= 1.5 px clamp with alpha compensation; no popping).',
' - OTHER INSECTS: bumblebees / hoverflies working the flower patches (terrainData().b high: small fuzzy striped bodies, blurred wing discs, hover-and-dart motion); a few dragonflies patrolling 1-3 m above the grass (long segmented body, four glassy wings with bright specular flashes, sudden direction changes); a dancing cloud of gnats / midges under the edge of the oak crown, back-lit by the low sun as tiny bright specks.',
' - BIRDS: a loose flock of 10-20 wheeling high above the meadow (60-150 m up, well inside the visible sky) and a few swallows skimming low over the grass in long arcs; elegant flapping / gliding silhouettes with proper shading (dark against the sky, warm rim on the sunward side), never popping, anti-aliased when tiny.',
' - Everything is analytic in the vertex shader from time (G.camPos.w): instanced draws with NO per-frame CPU work and no per-instance buffers that need updating (static init-time buffers are fine). Lighting through the shared functions (shadowGroundH for low fliers, cloudShadow, ambientIrr, applyFog).',
'Dev entry: core terrain + createExample + your module. To inspect butterflies up close you need their positions: compute butterflyPos on the CPU in a throwaway script or temporarily place a showcase row of butterflies near a known camera; remove any debug aid before finishing. Check wing poses across several times, close and far, front-lit and back-lit, and the birds against the sky (pose 5, pose 4, and looking up).',
    ].join('\n'),
  },
]

const REPORT = {
  type: 'object',
  properties: {
    module: { type: 'string' },
    files: { type: 'array', items: { type: 'string' } },
    exportNames: { type: 'array', items: { type: 'string' } },
    hooks: { type: 'array', items: { type: 'string' } },
    gpuMsMeanAdded: { type: 'number' },
    gpuMsWorstAdded: { type: 'number' },
    allocBytesPerFrameOwn: { type: 'number' },
    summary: { type: 'string' },
    knownIssues: { type: 'array', items: { type: 'string' } },
    coreRequests: { type: 'array', items: { type: 'string' } },
    integrationNotes: { type: 'string' },
  },
  required: ['module', 'files', 'exportNames', 'hooks', 'gpuMsMeanAdded', 'gpuMsWorstAdded', 'allocBytesPerFrameOwn', 'summary', 'knownIssues', 'coreRequests', 'integrationNotes'],
}

const CRITIQUE = {
  type: 'object',
  properties: {
    defects: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          severity: { type: 'string', enum: ['critical', 'major', 'moderate', 'minor'] },
          where: { type: 'string' },
          description: { type: 'string' },
          suggestion: { type: 'string' },
        },
        required: ['severity', 'where', 'description', 'suggestion'],
      },
    },
    strengths: { type: 'array', items: { type: 'string' } },
    overall: { type: 'string' },
    score: { type: 'number' },
  },
  required: ['defects', 'strengths', 'overall', 'score'],
}

const buildPrompt = m => SHARED + '\n\n=====================================================================\n' + m.brief +
  '\n\nYour module key is "' + m.key + '" (dev entry src/dev_' + m.key + '.js, page build/' + m.key + '.html, review set shots/review/' + m.key + '/).'

const criticPrompt = m => [
  'You are a demanding art director and real-time graphics QA lead reviewing ONE subsystem of a real-time WebGPU nature scene ("Butterfly Meadow": a fantasy meadow experienced as a butterfly, golden late afternoon, a giant oak at the centre, the sun low in the sky).',
  'You are BLIND to the implementation. You may ONLY look at rendered images inside E:\\projects\\new_coding\\github\\butterfly-garden\\shots\\review\\' + m.key + ' (use Glob with pattern shots/review/' + m.key + '/**/*.png from that project root to list them, and Read to view them). Do NOT read source code, shaders, tools, reports or any non-image file, do not look in other folders, and do not run any commands.',
  '',
  'SUBJECT UNDER REVIEW: ' + m.subject + '.',
  'Everything else in these frames is a placeholder or absent (' + m.ignore + '). Do not report defects about those.',
  '',
  'Image naming: <name>_view.png = the whole 2560x1440 frame downscaled to 1280x720; <name>_crop0..3.png = its four quadrants at native 1:1 resolution (0 top-left, 1 top-right, 2 bottom-left, 3 bottom-right) - use these for pixel-level judgement; <name>.png = the full-resolution frame (very large, usually skip it). pose0..pose5 are fixed review cameras (0 establishing shot toward the oak against the sun; 1 low in the grass looking to the oak; 2 under the canopy looking up into the sun; 3 roots and rocks at the trunk; 4 sun at our back over the meadow; 5 high aerial). Other names are views chosen by the developer. The seq folder holds 4 consecutive frames (1/60 s apart) of a moving camera with crops: compare the same crop index across consecutive frames to find shimmer, crawling edges, popping and flicker (small coherent motion from the moving camera and wind is expected).',
  '',
  'Judge against the best real-time nature rendering in shipped top-tier games and against a real photograph of the subject: shape and silhouette realism, material and lighting richness (translucency, shadowing, ambient occlusion, colour variation), density and composition, close-up detail, distance behaviour, aliasing, moire, banding, noise, repetition / tiling, popping and LOD seams, floating or intersecting geometry, exposure and colour balance - and simply whether it is beautiful. Look at EVERY _view image and at the crops of each (at least two crops per view; all crops for the important ones and for seq).',
  '',
  'Return prioritised, concrete defects. Severity: critical = broken, ugly or a glaring artifact; major = clearly visible flaw an ordinary viewer would notice; moderate = noticeable on inspection and lowers quality; minor = nitpick. For each defect give: where (image file and region), what is wrong, and a concrete suggestion of what it should look like instead. Do not pad with praise and do not invent problems you cannot actually see; list what is genuinely excellent under strengths. Give an overall 0-10 score for the visual quality of the subject (7 = solid shipped-game quality, 9 = showcase).',
].join('\n')

const fixPrompt = (m, rep, crit) => SHARED + '\n\n=====================================================================\n' + m.brief +
  '\n\nYour module key is "' + m.key + '" (dev entry src/dev_' + m.key + '.js, page build/' + m.key + '.html, review set shots/review/' + m.key + '/).' +
  '\n\n=====================================================================\nSITUATION: you are taking over this module from a colleague who has delivered a first complete version (the files exist; read them all carefully first, then build and look at the current renders yourself). Their report:\n' + JSON.stringify(rep, null, 1) +
  '\n\nA blind art critic who saw only the renders in shots/review/' + m.key + '/ scored it ' + crit.score + '/10 and reported:\n' + JSON.stringify(crit, null, 1) +
  '\n\nYOUR JOB: raise the visual quality. Fix every critical, major and moderate defect (and the cheap minor ones) at its root, verifying each fix by re-rendering the affected views and looking at them at 1:1; also fix anything else you notice that falls short of the brief. Do not regress the performance budget, the zero-allocation rules, file ownership or bundle compactness. If a critic point is wrong or concerns a placeholder / another module, do not "fix" it - explain it under knownIssues. Then redo all FINISHING steps (final build, bench, alloccheck, a fresh review set in shots/review/' + m.key + '/) and return the report for the final state of the module.'

// args: { keys: [...] } selects which modules this run builds (several runs execute side by side).
const KEYS = args && args.keys
const SELECTED = KEYS ? MODULES.filter(m => KEYS.includes(m.key)) : MODULES
log('modules in this run: ' + SELECTED.map(m => m.key).join(', '))
const results = await pipeline(
  SELECTED,
  m => agent(buildPrompt(m), { label: 'build:' + m.key, phase: 'Build', schema: REPORT }),
  (rep, m) => {
    if (!rep) return null
    return agent(criticPrompt(m), { label: 'critic:' + m.key, phase: 'Critique', schema: CRITIQUE }).then(crit => ({ rep, crit }))
  },
  (x, m) => {
    if (!x) return null
    if (!x.crit) return { key: m.key, build: x.rep, critique: null, final: x.rep, refined: false }
    const serious = x.crit.defects.filter(d => d.severity !== 'minor')
    log(m.key + ': critic score ' + x.crit.score + ', ' + serious.length + ' defects above minor')
    if (!serious.length) return { key: m.key, build: x.rep, critique: x.crit, final: x.rep, refined: false }
    return agent(fixPrompt(m, x.rep, x.crit), { label: 'refine:' + m.key, phase: 'Refine', schema: REPORT })
      .then(fin => ({ key: m.key, build: x.rep, critique: x.crit, final: fin || x.rep, refined: !!fin }))
  },
)
return results.map((r, i) => r || { key: SELECTED[i].key, failed: true })
