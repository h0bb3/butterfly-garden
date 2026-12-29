// Engine: device setup, shared resources (bind group 0), frame loop, free camera, scripted flight, benchmark, capture API.
//
// MODULE CONTRACT ------------------------------------------------------------------------------------------------
// A module is `async function create(ctx) -> { name, order?, ...hooks }`. All hooks are optional.
//
//   update(ctx)              Per-frame CPU work: PURE NUMERIC CODE on preallocated typed arrays (culling, LOD, filling
//                            uniform arrays). NO WebGPU calls here. The engine calls it thousands of times at start-up
//                            to JIT-warm it, so it must be cheap, idempotent and depend only on ctx (camera, time).
//   compute(enc, ctx)        Before the main pass: queue.writeBuffer of your preallocated arrays, compute passes,
//                            off-screen passes (simulation, cloud dome slices, ...).
//   drawShadow(pass, ctx)    Static sun shadow map, depth only, rendered ONCE at start-up in rest pose (G.wind.z = 0).
//   draw(pass, ctx)          Main HDR pass: opaque + cut-out geometry (cover() in common.inc.wgsl). 4x MSAA, rgba16float, reversed-Z depth32float.
//   drawSky(pass, ctx)       Optional replacement for the core sky draw (fullscreen triangle at the far plane, depth
//                            'greater-equal', no depth write). At most one module may provide it (the clouds module).
//   drawTransparent(pass, ctx)  Same pass, after opaque + sky: blended geometry (particles); no depth write.
//   volumetric(enc, ctx)     After the main pass, before the resolve (may read ctx.depthMSView).
//   resize(ctx)              Called once after creation and whenever ctx.width/height change.
//
// ZERO-ALLOCATION RULES (the frame loop must not create garbage):
//   * never create arrays/objects/closures/strings/typed-array views per frame; preallocate at init and mutate.
//   * compute/draw/drawTransparent/volumetric run once per frame and stay un-optimized for a long time, where ANY
//     floating-point arithmetic or Float32Array/Float64Array read allocates a heap number. Keep them to WebGPU calls
//     with handles and small integers (< 2^30, e.g. read from Int32Array/Uint32Array). Do the math in update().
//   * in update(): no Math.hypot (use Math.sqrt), no helper calls that pass/return floats through non-trivial
//     functions, keep state in typed arrays (not in closure `let` doubles). The warm-up has to pass every branch
//     that does arithmetic: one it never took makes V8 drop the optimized code when it is first taken.
//   Check with:  python tools/alloccheck.py build/<your>.html   ("own" has to be 0)
//
// A GAME (games/<name>/) passes a second argument to start(): `game`, an object with
//   control(cam, ctx)   every interactive frame in place of the meadow's free flight: reads the game's own input, moves
//                        its world and writes the camera into cam (Float64Array: x, y, z, yaw, pitch). It is part of the
//                        warmed-up per-frame arithmetic, so the rules for update() hold. ctx.dt is the step.
//   begin(cam, ctx)     once, after the warm-up (which has called control thousands of times): put everything in order.
// With a game the engine binds no keys, mouse or touch of its own and writes no text; the page is the game's.
// ctx.NS (Float64Array: night now 0..1, where it is going) and ctx.terrain ({ half, hf, heightAt }) are there for it.
//
// Lower `order` draws first (default 50; terrain is 90 so it is mostly depth-rejected).
// Group 0 is bound by the engine; never rebind it. Build pipelines with ctx.mainPipeline / ctx.shadowPipeline.
// ----------------------------------------------------------------------------------------------------------------
import './nogpu.js';
import { mul, invert, perspRevZ, frustumPlanes, aabbVisible, DEG } from './math.js';
import { WORLD, SUN_DIR, ROCKS, POSES, FLIGHT_SECONDS, flightEval, createTerrainData } from './world.js';
import { shader, createNoise } from './gpu.js';
import { createSky } from './sky.js';
import { createShadows, SHADOW_FORMAT } from './shadow.js';
import { createPost } from './post.js';
import { createPerchMap } from './perch.js';
import { setupTouch } from './touch.js';

export const HDR = 'rgba16float', DEPTH = 'depth32float', SAMPLES = 4;
const FOVY = 62 * DEG, NEAR = 0.04, TU = GPUTextureUsage, BU = GPUBufferUsage, SS = GPUShaderStage;
const $ = id => document.getElementById(id);

export async function start(factories, game) {
  const Q = new URLSearchParams(location.search);
  const canvas = $('c'), msg = $('m'), ov = $('o'), hud = $('h');
  const BG = window.BG = { ready: false, error: null, benchResult: null };
  const fail = s => { msg.textContent = s; BG.error = s; if (window.gcEvent) gcEvent('meadow-error', s); };   // analytics: how many cannot run it
  // the scene cannot run here at all: say so, and lead on to what does work (the overlay itself lets clicks through, .nx does not)
  const unsupported = s => {
    fail(s); msg.className = 'no';
    msg.insertAdjacentHTML('afterend', '<nav class="nx"><a href="https://youtube.com/shorts/vNM59NTJwj4">Watch the 40-second film</a><a href="' + (game ? '../../' : './') + '">About the meadow, with pictures</a></nav>');   // a game's page lies two folders down
    msg.parentNode.querySelectorAll('.nx a').forEach((a, i) => a.addEventListener('click', () => window.gcEvent && gcEvent('meadow-fallback', i ? 'landing page' : 'film')));
  };
  let adapter = null, opened;
  try {
    if (!navigator.gpu) return unsupported('This scene needs WebGPU. Please open it in a recent Chrome or Edge.');
    for (let i = 0; i < 8 && !adapter; i++) {
      adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) await new Promise(r => setTimeout(r, 200));
    }
    if (!adapter) return unsupported('No WebGPU adapter available.');
    opened = await adapter.requestDevice({ requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [] });
  } catch (e) {
    console.warn(e);
    return unsupported('WebGPU could not start in this browser.');
  }
  const device = opened, hasTS = adapter.features.has('timestamp-query');
  device.addEventListener('uncapturederror', e => { console.error('GPU: ' + e.error.message); });
  device.lost.then(i => fail('GPU device lost: ' + i.message));
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });
  const queue = device.queue;

  // ---------------- shared state ----------------
  const G = new Float32Array(144), GS = new Float32Array(144);
  const VP = G.subarray(0, 16), IVP = G.subarray(16, 32), VIEW = G.subarray(32, 48), PROJ = G.subarray(48, 64);
  const ctx = {
    device, queue, canvas, context, format, HDR, DEPTH, SAMPLES, SHADOW_FORMAT,
    world: WORLD, sunDir: SUN_DIR, rocks: ROCKS,
    tex: {},                       // noise2, noise3, height, sky, irr, dome, cloudShadow, shadow, gshadow, perch
    width: 0, height: 0, fovY: FOVY, near: NEAR,
    time: 0, dt: 0, frame: 0,      // simulation clock (s), last step (s), frame counter
    exposure: 1, bloom: 0.07, sense: 1,   // by day; by night the engine opens the eye up (G[119]) and the senses (G[130], G[131])
    G,                             // the Globals uniform as floats (read-only for modules)
    camPos: G.subarray(96, 99), camRight: G.subarray(100, 103), camUp: G.subarray(104, 107), camFwd: G.subarray(108, 111),
    planes: new Float32Array(20),  // frustum planes of the current camera (5 x [nx, ny, nz, d], inside = positive)
    // frustum test for a world-space AABB (allocation-free once optimized; for hot loops inline the test over ctx.planes)
    visible(x0, y0, z0, x1, y1, z1) { return aabbVisible(ctx.planes, x0, y0, z0, x1, y1, z1); },
    heightAt: null,                // (x, z) -> terrain height, identical to the GPU height map
    hdrMSView: null, depthMSView: null,
  };

  // noise + terrain
  const noise = createNoise(device);
  ctx.tex.noise2 = noise.noise2; ctx.tex.noise3 = noise.noise3;
  const terr = createTerrainData();
  const heightAt = ctx.heightAt = terr.heightAt;
  ctx.terrain = terr;
  ctx.heightField = terr.hf;      // Float32Array(HM_N^2) of heights, row-major in z, for allocation-free per-frame lookups
  ctx.tex.height = device.createTexture({ size: [WORLD.HM_N, WORLD.HM_N], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  queue.writeTexture({ texture: ctx.tex.height }, terr.half, { bytesPerRow: WORLD.HM_N * 8, rowsPerImage: WORLD.HM_N }, [WORLD.HM_N, WORLD.HM_N]);

  ctx.sampRepeat = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', maxAnisotropy: 8 });
  ctx.sampClamp = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
  ctx.sampCompare = device.createSampler({ minFilter: 'linear', magFilter: 'linear', compare: 'less' });

  const sky = createSky(ctx);
  const shadows = createShadows(ctx);

  // ---------------- bind group 0 ----------------
  const vis = SS.VERTEX | SS.FRAGMENT | SS.COMPUTE;
  const bgl0 = ctx.bgl0 = device.createBindGroupLayout({ label: 'globals', entries: [
    { binding: 0, visibility: vis, buffer: {} },
    { binding: 1, visibility: vis, texture: { sampleType: 'depth' } },
    { binding: 2, visibility: vis, sampler: { type: 'comparison' } },
    { binding: 3, visibility: vis, texture: {} },
    { binding: 4, visibility: vis, sampler: {} },
    { binding: 5, visibility: vis, texture: {} },
    { binding: 6, visibility: vis, texture: {} },
    { binding: 7, visibility: vis, sampler: {} },
    { binding: 8, visibility: vis, texture: {} },
    { binding: 9, visibility: vis, texture: {} },
    { binding: 10, visibility: vis, texture: { viewDimension: '3d' } },
    { binding: 11, visibility: vis, texture: {} },
    { binding: 12, visibility: vis, texture: {} },
  ] });
  const gBuf = device.createBuffer({ size: G.byteLength, usage: BU.UNIFORM | BU.COPY_DST });
  const gsBuf = device.createBuffer({ size: G.byteLength, usage: BU.UNIFORM | BU.COPY_DST });
  const dummyDepth = device.createTexture({ size: [1, 1], format: SHADOW_FORMAT, usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
  const white = device.createTexture({ size: [1, 1], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  queue.writeTexture({ texture: white }, new Uint8Array([255, 0, 0, 255]), {}, [1, 1]);
  const mkBG0 = (buf, shadowTex, gshadowTex, perchTex) => device.createBindGroup({ layout: bgl0, entries: [
    { binding: 0, resource: { buffer: buf } }, { binding: 1, resource: shadowTex.createView() }, { binding: 2, resource: ctx.sampCompare },
    { binding: 3, resource: ctx.tex.height.createView() }, { binding: 4, resource: ctx.sampRepeat }, { binding: 5, resource: ctx.tex.noise2.createView() },
    { binding: 6, resource: ctx.tex.sky.createView() }, { binding: 7, resource: ctx.sampClamp }, { binding: 8, resource: ctx.tex.irr.createView() },
    { binding: 9, resource: ctx.tex.cloudShadow.createView() }, { binding: 10, resource: ctx.tex.noise3.createView() }, { binding: 11, resource: gshadowTex.createView() },
    { binding: 12, resource: perchTex.createView() }] });
  // the perch map is baked with a bind group 0 that does not have it yet
  ctx.tex.perch = createPerchMap(ctx, mkBG0(gBuf, ctx.tex.shadow, ctx.tex.gshadow, white));
  ctx.bg0 = mkBG0(gBuf, ctx.tex.shadow, ctx.tex.gshadow, ctx.tex.perch);
  ctx.bg0Shadow = mkBG0(gsBuf, dummyDepth, white, ctx.tex.perch);   // twin used while the shadow map itself is being rendered

  // ---------------- pipeline helpers ----------------
  // Main pass pipeline. Pass `code` (WGSL source) or a prebuilt `module`. Entry points default to vs / fs.
  //   blend: GPUBlendState for transparents. Foliage returns cover(..): never alpha-to-coverage, which some GPUs dither.
  ctx.mainPipeline = ({ label, code, module, vs = 'vs', fs = 'fs', buffers = [], layouts = [], topology = 'triangle-list', stripIndexFormat, cull = 'none', blend, depthWrite = true, depthCompare = 'greater', constants }) => {
    const mod = module || shader(device, code, label);
    return device.createRenderPipelineAsync({
      label, layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0, ...layouts] }),
      vertex: { module: mod, entryPoint: vs, buffers, constants },
      fragment: { module: mod, entryPoint: fs, constants, targets: [blend ? { format: HDR, blend } : { format: HDR }] },
      primitive: { topology, cullMode: cull, stripIndexFormat },
      depthStencil: { format: DEPTH, depthWriteEnabled: depthWrite, depthCompare },
      multisample: { count: SAMPLES },
    });
  };
  // Shadow-map pipeline (depth only, standard Z: compare 'less'). Give `fs` only if you need alpha-test `discard`.
  ctx.shadowPipeline = ({ label, code, module, vs = 'vsShadow', fs, buffers = [], layouts = [], topology = 'triangle-list', stripIndexFormat, cull = 'none', constants }) => {
    const mod = module || shader(device, code, label);
    return device.createRenderPipelineAsync({
      label, layout: device.createPipelineLayout({ bindGroupLayouts: [bgl0, ...layouts] }),
      vertex: { module: mod, entryPoint: vs, buffers, constants },
      fragment: fs ? { module: mod, entryPoint: fs, constants, targets: [] } : undefined,
      primitive: { topology, cullMode: cull, stripIndexFormat },
      depthStencil: { format: SHADOW_FORMAT, depthWriteEnabled: true, depthCompare: 'less', depthBias: 2, depthBiasSlopeScale: 2.5 },
    });
  };

  // ---------------- static globals ----------------
  const tanHalf = Math.tan(FOVY / 2);
  G.set(ctx.shadowVP, 64);
  G[111] = tanHalf;
  G.set(SUN_DIR, 112);
  G.set(ctx.sunColor, 116); G[119] = 1;
  const wl = Math.hypot(0.86, 0.5);
  G[120] = 0.86 / wl; G[121] = 0.5 / wl; G[122] = 3.2; G[123] = 7.0;   // wind dir, strength, gust travel speed
  G[129] = WORLD.R; G[130] = 1;
  G.set(ctx.gshadowParams, 132);
  G[136] = 0.0016; G[137] = 0.045; G[138] = 0; G[139] = 0.94;          // fog
  G[140] = G[141] = G[142] = 1;                                        // the sky's light: all of it, by day
  queue.writeBuffer(gBuf, 560, G, 140, 4);                             // (what is baked at start-up reads the sky through it)

  // ---------------- render targets ----------------
  const fixedW = +Q.get('w') || 0, fixedH = +Q.get('h') || 0, TOUCH = matchMedia('(pointer: coarse)').matches && !Q.has('capture'),
    scale = +Q.get('scale') || (TOUCH ? Math.min(1, 1.25 / devicePixelRatio) : 1);
  let hdrMS = null, depthMS = null, post = null, resizeDirty = true;
  const mainDesc = {
    colorAttachments: [{ view: null, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
    depthStencilAttachment: { view: null, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
  };
  let modules = [], upd = [], comp = [], draws = [], trans = [], vols = [], resizers = [], skyDrawer = sky;
  function resize() {
    resizeDirty = false;
    const w = fixedW || Math.max(16, Math.min(4096, Math.round(canvas.clientWidth * devicePixelRatio * scale)));
    const h = fixedH || Math.max(16, Math.min(2304, Math.round(canvas.clientHeight * devicePixelRatio * scale)));
    if (w === ctx.width && h === ctx.height) return;
    ctx.width = canvas.width = w; ctx.height = canvas.height = h;
    if (hdrMS) { hdrMS.destroy(); depthMS.destroy(); }
    hdrMS = device.createTexture({ size: [w, h], sampleCount: SAMPLES, format: HDR, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    depthMS = device.createTexture({ size: [w, h], sampleCount: SAMPLES, format: DEPTH, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    ctx.hdrMSView = mainDesc.colorAttachments[0].view = hdrMS.createView();
    ctx.depthMSView = mainDesc.depthStencilAttachment.view = depthMS.createView();
    G[124] = w; G[125] = h; G[126] = 1 / w; G[127] = 1 / h; G[128] = 2 * tanHalf / h;
    perspRevZ(PROJ, FOVY, w / h, NEAR);
    for (const m of resizers) m.resize(ctx);
    post.resize();
  }
  addEventListener('resize', () => { resizeDirty = true; });

  // ---------------- numeric state (typed arrays only: no boxed doubles in closures) ----------------
  const cam = new Float64Array(8);            // x, y, z, yaw, pitch, vx, vy, vz
  const keys = new Uint8Array(8);             // W S A D Q(up) E(down) Shift
  const F6 = new Float64Array(6);
  const JOY = new Float64Array(2);           // touch joystick: strafe, forward (-1..1)
  // Night (N). The sun becomes the moon where it stands, so every shadow holds; the sky's light sinks to a deep
  // blue; the eye opens up; and what a butterfly sees beyond our light comes forward (see "night" in common.inc.wgsl).
  // NV: the moon's light and the sky's as fractions of the day's (rgb each), exposure x, senses x, seconds to turn.
  // (The senses are turned down a little as the eye opens up: on the screen they are about twice as bright as by day.)
  const NV = new Float64Array([0.025, 0.048, 0.12, 0.02, 0.04, 0.1, 2.6, 0.8, 3]);
  const SUN0 = new Float64Array(ctx.sunColor);
  const NS = ctx.NS = new Float64Array(2);    // night now 0..1, and where it is going
  const RK = new Float64Array(ROCKS.length * 4);   // rock keep-out spheres: x, y, z, r
  for (let i = 0; i < ROCKS.length; i++) { const R = ROCKS[i]; RK[i * 4] = R[0]; RK[i * 4 + 1] = heightAt(R[0], R[1]) + R[2] * 0.25; RK[i * 4 + 2] = R[1]; RK[i * 4 + 3] = R[2] * 1.08 + 0.1; }
  const groundY0 = heightAt(0, 0);
  const S = new Float64Array(8);              // 0 last rAF time, 1 bench start, 2 hud accum ms, 3 hud frames, 4 last gpu ms, 5 raw frame ms, 6 dt, 7 flight time
  const TI = new Int32Array(12);              // 0 cur ts buffer, 1 slot, 2 pending maps, 3 logged frames, 4 untimed, 5 timing on,
                                              // 6 logging, 7 finishing, 8 flush request, 9 this frame logged, 10 mode
  const MODE = 10;                            // TI[MODE]: 0 interactive, 1 benchmark, 2 externally stepped (capture), 3 auto-fly
  const TSB = 64, NB = 4, BENCH_MAX = 1 << 16, WARM = 3;
  const gpuMs = new Float32Array(BENCH_MAX), frameMs = new Float32Array(BENCH_MAX);

  function setCamera() {
    const x = cam[0], y = cam[1], z = cam[2];
    const cp = Math.cos(cam[4]), sp = Math.sin(cam[4]), cy = Math.cos(cam[3]), sy = Math.sin(cam[3]);
    const fx = cp * sy, fy = sp, fz = -cp * cy, ux = -sy * sp, uy = cp, uz = cy * sp;
    G.copyWithin(80, 0, 16);
    // view matrix written inline: a call with float arguments would box each one whenever V8 does not inline it
    VIEW[0] = cy; VIEW[1] = ux; VIEW[2] = -fx; VIEW[3] = 0;
    VIEW[4] = 0; VIEW[5] = uy; VIEW[6] = -fy; VIEW[7] = 0;
    VIEW[8] = sy; VIEW[9] = uz; VIEW[10] = -fz; VIEW[11] = 0;
    VIEW[12] = -(cy * x + sy * z); VIEW[13] = -(ux * x + uy * y + uz * z); VIEW[14] = fx * x + fy * y + fz * z; VIEW[15] = 1;
    mul(VP, PROJ, VIEW); invert(IVP, VP);
    G[96] = x; G[97] = y; G[98] = z; G[99] = ctx.time;
    G[100] = cy; G[101] = 0; G[102] = sy; G[103] = ctx.dt;
    G[104] = ux; G[105] = uy; G[106] = uz; G[107] = ctx.frame;
    G[108] = fx; G[109] = fy; G[110] = fz;
    const nn = NS[0], ns = nn * nn * (3 - 2 * nn);
    G[116] = SUN0[0] * (1 + (NV[0] - 1) * ns); G[117] = SUN0[1] * (1 + (NV[1] - 1) * ns); G[118] = SUN0[2] * (1 + (NV[2] - 1) * ns);
    G[140] = 1 + (NV[3] - 1) * ns; G[141] = 1 + (NV[4] - 1) * ns; G[142] = 1 + (NV[5] - 1) * ns; G[143] = ns;
    G[130] = ctx.sense * (1 + (NV[7] - 1) * ns); G[131] = ctx.sense * ns; G[119] = ctx.exposure * (1 + (NV[6] - 1) * ns);
    frustumPlanes(ctx.planes, VP);
  }
  // Terrain height at (HQ[0], HQ[1]) -> HQ[2]. Float-argument-free twin of ctx.heightAt for per-frame code.
  const HQ = new Float64Array(3), hf = terr.hf, HN = WORLD.HM_N, HCELL = 2 * WORLD.HM_HALF / HN;
  function hq() {
    let fx = (HQ[0] + WORLD.HM_HALF) / HCELL - 0.5, fz = (HQ[1] + WORLD.HM_HALF) / HCELL - 0.5;
    fx = fx < 0 ? 0 : fx > HN - 1.001 ? HN - 1.001 : fx; fz = fz < 0 ? 0 : fz > HN - 1.001 ? HN - 1.001 : fz;
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * HN + ix;
    const a = hf[k], b = hf[k + 1], c = hf[k + HN], d = hf[k + HN + 1];
    HQ[2] = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  }
  function constrain() {
    let x = cam[0], y = cam[1], z = cam[2];
    let r = Math.sqrt(x * x + z * z);
    if (r > WORLD.R) { x *= WORLD.R / r; z *= WORLD.R / r; r = WORLD.R; }
    if (r < WORLD.TRUNK_R && y < groundY0 + WORLD.TRUNK_H) {       // keep out of the trunk
      if (r < 1e-3) { x = WORLD.TRUNK_R; z = 0; } else { x *= WORLD.TRUNK_R / r; z *= WORLD.TRUNK_R / r; }
    }
    for (let i = 0; i < RK.length; i += 4) {                        // ... and out of the boulders
      const dx = x - RK[i], dy = y - RK[i + 1], dz = z - RK[i + 2], rr = RK[i + 3], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (d < rr && d > 1e-4) { const s = rr / d; x = RK[i] + dx * s; y = RK[i + 1] + dy * s; z = RK[i + 2] + dz * s; }
    }
    HQ[0] = x; HQ[1] = z; hq();
    const floor = HQ[2] + WORLD.MIN_CLEAR;
    cam[0] = x; cam[2] = z; cam[1] = y < floor ? floor : y > WORLD.MAX_ALT ? WORLD.MAX_ALT : y;
  }
  function fly() {                       // dt in S[6]
    const dt = S[6];
    const cp = Math.cos(cam[4]), sp = Math.sin(cam[4]), cy = Math.cos(cam[3]), sy = Math.sin(cam[3]);
    const f = keys[0] - keys[1] + JOY[1], s = keys[3] - keys[2] + JOY[0], u = keys[4] - keys[5];
    const dx = cp * sy * f + cy * s, dy = sp * f + u, dz = -cp * cy * f + sy * s;
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz), v = l > 1e-6 ? (keys[6] ? 13 : 3.2) / (l > 1 ? l : 1) : 0;
    const k = 1 - Math.exp(-dt * 7);
    cam[5] += (dx * v - cam[5]) * k; cam[6] += (dy * v - cam[6]) * k; cam[7] += (dz * v - cam[7]) * k;
    cam[0] += cam[5] * dt; cam[1] += cam[6] * dt; cam[2] += cam[7] * dt;
    constrain();
  }
  // Aim the camera: eye = F6[0..2] (F6[1] = height above ground), target = F6[3..5].
  function lookF6() {
    HQ[0] = F6[0]; HQ[1] = F6[2]; hq();
    const x = F6[0], y = HQ[2] + F6[1], z = F6[2], dx = F6[3] - x, dy = F6[4] - y, dz = F6[5] - z;
    cam[0] = x; cam[1] = y; cam[2] = z; cam[3] = Math.atan2(dx, -dz); cam[4] = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz));
  }
  function setPose(i) { const p = POSES[i]; for (let k = 0; k < 6; k++) F6[k] = p[k]; lookF6(); }
  function flightCam() { F6[0] = S[7]; flightEval(F6); lookF6(); }   // flight time in S[7]

  // All per-frame numeric work. Pure CPU: no WebGPU calls. JIT-warmed at start-up.
  function prepare() {
    setCamera();
    post.update();
    for (let i = 0; i < upd.length; i++) upd[i].update(ctx);
  }
  function step(now) {
    const raw = now - S[0];
    S[0] = now; S[5] = raw;
    let dt = raw * 0.001;
    if (dt > 0.1) dt = 0.1; else if (dt < 0) dt = 0;
    ctx.dt = dt;
    ctx.time += dt;
    const nd = NS[1] - NS[0], nm = dt / NV[8];
    NS[0] += nd > nm ? nm : nd < -nm ? -nm : nd;
    TI[9] = 0;
    if (TI[MODE] === 1) {
      const ft = (now - S[1]) * 0.001 - WARM;
      S[7] = ft > 0 ? ft : 0;
      flightCam();
      if (ft >= 0 && ft < FLIGHT_SECONDS) {
        if (TI[6]) frameMs[TI[3] - 1] = raw; else { TI[6] = 1; TI[8] = 1; }
        TI[9] = 1;
      } else if (ft >= FLIGHT_SECONDS && TI[6]) { frameMs[TI[3] - 1] = raw; TI[6] = 0; TI[7] = 1; TI[8] = 1; }
    } else if (TI[MODE] === 3) {                 // auto-fly: loop the scripted path, no timing
      S[7] = ctx.time % FLIGHT_SECONDS;
      flightCam();
    } else if (game) game.control(cam, ctx);
    else { S[6] = dt; fly(); }
    prepare();
  }

  let flown = 0, nights = 0, showState = () => {};   // showState: light the touch buttons that are on, after any change, from a finger or a key
  const flew = how => { if (!flown && window.gcEvent) gcEvent('meadow-fly', how); flown = 1; };
  const toggleNight = () => { NS[1] = NS[1] > 0.5 ? 0 : 1; if (NS[1] && !nights && window.gcEvent) gcEvent('meadow-night'); nights = 1; showState(); };
  const toggleSense = () => { ctx.sense = ctx.sense > 0.5 ? 0 : 1; showState(); };
  const onKey = (e, v) => {
    if (game) return;
    switch (e.code) {
      case 'KeyW': case 'ArrowUp': keys[0] = v; break;
      case 'KeyS': case 'ArrowDown': keys[1] = v; break;
      case 'KeyA': case 'ArrowLeft': keys[2] = v; break;
      case 'KeyD': case 'ArrowRight': keys[3] = v; break;
      case 'KeyQ': keys[4] = v; break;
      case 'KeyE': keys[5] = v; break;
      case 'ShiftLeft': case 'ShiftRight': keys[6] = v; break;
      case 'KeyB': if (v && (TI[MODE] === 0 || TI[MODE] === 3)) startBench(); return;
      case 'KeyF': if (v && TI[MODE] !== 1) { flew('guided flight (F)'); TI[MODE] = TI[MODE] === 3 ? 0 : 3; if (document.pointerLockElement) document.exitPointerLock(); cam[4] = Math.max(-1.5, Math.min(1.5, cam[4])); showState(); } return;
      case 'KeyV': if (v) toggleSense(); return;
      case 'KeyN': if (v && !e.repeat) toggleNight(); return;
      case 'KeyH': if (v) { hudOn = !hudOn; hud.textContent = ''; TI[5] = hudOn && hasTS ? 1 : 0; } return;
      default: return;
    }
    e.preventDefault();
  };
  addEventListener('keydown', e => onKey(e, 1));
  addEventListener('keyup', e => onKey(e, 0));
  addEventListener('blur', () => keys.fill(0));
  canvas.addEventListener('click', () => { if (TOUCH || game) return; flew('mouse'); if (TI[MODE] === 3) TI[MODE] = 0; if (TI[MODE] === 0) canvas.requestPointerLock(); });
  if (TOUCH && !game) showState = setupTouch({
    cam, keys, JOY, toggleSense, toggleNight,
    onActivity() { flew('touch'); ov.style.opacity = 0; if (TI[MODE] === 3) { TI[MODE] = 0; showState(); } },
    toggleFly() { flew('touch, guided flight'); if (TI[MODE] !== 1) TI[MODE] = TI[MODE] === 3 ? 0 : 3; ov.style.opacity = 0; showState(); },
    flying: () => TI[MODE] === 3, sensing: () => ctx.sense > 0.5, night: () => NS[1] > 0.5,
  });
  document.addEventListener('pointerlockchange', () => { if (!game) ov.style.opacity = document.pointerLockElement === canvas ? 0 : 1; });
  document.addEventListener('mousemove', e => {
    if (document.pointerLockElement !== canvas || game) return;
    cam[3] += e.movementX * 0.0021;
    const p = cam[4] - e.movementY * 0.0021;
    cam[4] = p > 1.5 ? 1.5 : p < -1.5 ? -1.5 : p;
  });

  // ---------------- GPU timing (benchmark / HUD only) ----------------
  const tsRead = [], tsOnMap = [], tsBusy = new Uint8Array(NB), tsBase = new Int32Array(NB), tsCount = new Int32Array(NB);
  let qs = null, tsResolve = null;
  const tsBegin = { timestampWrites: { querySet: null, beginningOfPassWriteIndex: 0 } };
  if (hasTS) {
    qs = device.createQuerySet({ type: 'timestamp', count: 2 });
    tsBegin.timestampWrites.querySet = qs;
    tsResolve = device.createBuffer({ size: 16, usage: BU.QUERY_RESOLVE | BU.COPY_SRC });
    for (let i = 0; i < NB; i++) {
      tsRead.push(device.createBuffer({ size: TSB * 16, usage: BU.MAP_READ | BU.COPY_DST }));
      tsOnMap.push(() => {
        const n = tsCount[i], a = new Uint32Array(tsRead[i].getMappedRange(0, n * 16));
        for (let k = 0; k < n; k++) {
          const ms = ((a[k * 4 + 3] - a[k * 4 + 1]) * 4294967296 + (a[k * 4 + 2] - a[k * 4])) * 1e-6;
          if (tsBase[i] >= 0) gpuMs[tsBase[i] + k] = ms;
          S[4] = ms;
        }
        tsRead[i].unmap(); tsBusy[i] = 0; TI[2]--;
      });
    }
  }
  function tsFlush() {
    const c = TI[0];
    if (!TI[1]) return;
    tsCount[c] = TI[1]; tsBusy[c] = 1; TI[2]++; TI[1] = 0;
    tsRead[c].mapAsync(GPUMapMode.READ).then(tsOnMap[c]);
    TI[0] = (c + 1) % NB;
  }

  // ---------------- frame: WebGPU calls only (integers and handles; no float math in here) ----------------
  const cmds = [null];
  function frame(full) {
    if (TI[8]) { TI[8] = 0; tsFlush(); }
    queue.writeBuffer(gBuf, 0, G);
    post.upload();
    const enc = device.createCommandEncoder();
    const timed = full && TI[5] === 1 && tsBusy[TI[0]] === 0;
    if (timed) enc.beginComputePass(tsBegin).end();
    for (let i = 0; i < comp.length; i++) comp[i].compute(enc, ctx);
    if (full) {
      const pass = enc.beginRenderPass(mainDesc);
      pass.setBindGroup(0, ctx.bg0);
      for (let i = 0; i < draws.length; i++) draws[i].draw(pass, ctx);
      skyDrawer.drawSky(pass, ctx);
      for (let i = 0; i < trans.length; i++) trans[i].drawTransparent(pass, ctx);
      pass.end();
      for (let i = 0; i < vols.length; i++) vols[i].volumetric(enc, ctx);
      post.run(enc, context.getCurrentTexture().createView(), timed ? qs : null);
      if (timed) {
        enc.resolveQuerySet(qs, 0, 2, tsResolve, 0);
        enc.copyBufferToBuffer(tsResolve, 0, tsRead[TI[0]], TI[1] * 16, 16);
      }
    }
    cmds[0] = enc.finish();
    queue.submit(cmds);
    cmds[0] = null;
    if (timed) { if (TI[1] === 0) tsBase[TI[0]] = TI[9] ? TI[3] : -1; TI[1]++; if (TI[1] === TSB) tsFlush(); }
    else if (TI[9]) TI[4]++;
    if (TI[9] && TI[3] < BENCH_MAX - 1) TI[3]++;
    ctx.frame++;
  }

  // ---------------- benchmark: the scripted 60 s fly-through in real time ----------------
  let hudOn = Q.has('hud');
  function startBench() {
    if (document.pointerLockElement) document.exitPointerLock();
    TI[MODE] = 1; TI[3] = 0; TI[4] = 0; TI[5] = hasTS ? 1 : 0; TI[6] = 0; TI[7] = 0; TI[8] = 1;
    S[1] = performance.now(); ctx.time = 0; BG.benchResult = null;
    gpuMs.fill(NaN);
    ov.style.opacity = 0;
    showState();
  }
  function stats(a, n) {
    const v = Array.from(a.subarray(0, n)).filter(x => x === x).sort((p, q) => p - q), m = v.length;
    if (!m) return null;
    const q = p => +v[Math.min(m - 1, Math.floor(p * m))].toFixed(3);
    return { n: m, avg: +(v.reduce((s, x) => s + x, 0) / m).toFixed(3), p50: q(0.5), p95: q(0.95), p99: q(0.99), max: +v[m - 1].toFixed(3) };
  }
  function finishBench() {
    const n = TI[3];
    const r = BG.benchResult = {
      width: ctx.width, height: ctx.height, seconds: FLIGHT_SECONDS, frames: n, fps: +(n / FLIGHT_SECONDS).toFixed(1),
      gpuMs: stats(gpuMs, n), frameMs: stats(frameMs, n), untimedFrames: TI[4],
      adapter: adapter.info ? (adapter.info.vendor + ' ' + adapter.info.architecture + ' ' + (adapter.info.description || '')).trim() : '',
      gpuLog: Q.has('log') ? Array.from(gpuMs.subarray(0, n), x => +x.toFixed(3)) : undefined,
      frameLog: Q.has('log') ? Array.from(frameMs.subarray(0, n), x => +x.toFixed(3)) : undefined,
    };
    TI[MODE] = 0; TI[5] = hudOn && hasTS ? 1 : 0;
    const g = r.gpuMs, f = r.frameMs;
    msg.textContent = `fly-through ${r.width}x${r.height} · ${r.fps} fps · GPU ms avg ${g ? g.avg : 'n/a'} / p99 ${g ? g.p99 : 'n/a'} / max ${g ? g.max : 'n/a'} · frame ms avg ${f.avg} / p99 ${f.p99} / max ${f.max}`;
    ov.style.opacity = 1;
    console.log('BENCH ' + JSON.stringify({ ...r, gpuLog: undefined, frameLog: undefined }));
    if (window.gcEvent) gcEvent('meadow-bench', `${r.adapter} · ${r.width}x${r.height} · GPU avg ${g ? g.avg : 'n/a'} ms · p99 ${g ? g.p99 : 'n/a'} · ${r.fps} fps`);
  }
  function showHud() {
    S[2] += S[5]; S[3]++;
    if (S[2] > 500) {
      hud.textContent = (1000 * S[3] / S[2]).toFixed(0) + ' fps  ' + (S[2] / S[3]).toFixed(2) + ' ms' + (TI[5] ? '  gpu ' + S[4].toFixed(2) + ' ms' : '') + '\n' + ctx.width + 'x' + ctx.height +
        '  pos ' + cam[0].toFixed(1) + ' ' + cam[1].toFixed(1) + ' ' + cam[2].toFixed(1) + '  yaw ' + (cam[3] / DEG).toFixed(0) + ' pitch ' + (cam[4] / DEG).toFixed(0);
      S[2] = 0; S[3] = 0;
    }
  }
  function tick(now) {
    requestAnimationFrame(tick);
    if (TI[MODE] === 2) return;
    if (resizeDirty) resize();
    step(now);
    frame(true);
    if (TI[7] === 1 && TI[2] === 0 && TI[8] === 0) { TI[7] = 0; finishBench(); }
    if (hudOn) showHud();
  }

  // ---------------- init ----------------
  post = await createPost(ctx);
  ctx.post = post;
  resize();
  await sky.init();
  modules = (await Promise.all(factories.map(f => f(ctx)))).filter(Boolean);
  modules.sort((a, b) => (a.order ?? 50) - (b.order ?? 50));
  for (const m of modules) {
    if (m.update) upd.push(m); if (m.compute) comp.push(m); if (m.draw) draws.push(m);
    if (m.drawTransparent) trans.push(m); if (m.volumetric) vols.push(m); if (m.resize) { resizers.push(m); m.resize(ctx); }
    if (m.drawSky) skyDrawer = m;
  }
  // static shadow map: same globals but light view-projection, no wind, time 0, "camera" at the oak
  GS.set(G); GS.set(ctx.shadowVP, 0); GS[122] = 0; GS[99] = 0; GS[96] = 0; GS[97] = 8; GS[98] = 0;
  GS[124] = 4096; GS[125] = 4096; GS[126] = GS[127] = 1 / 4096; GS[128] = 1e-5;
  queue.writeBuffer(gsBuf, 0, GS);
  await shadows.render(modules);

  // JIT warm-up: run the numeric per-frame path until V8 has optimized it, so real frames never box a double.
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < 2500; i++) {
      const k = round * 2500 + i;
      TI[MODE] = k % 3 === 2 ? 3 : k % 3; S[1] = 0;
      keys[0] = k & 2; keys[3] = (k >> 2) & 1; keys[4] = (k >> 3) & 1; keys[6] = (k >> 4) & 1;
      TI[6] = (k >> 5) & 1; TI[3] = 1;
      if (k % 6 === 0) {                 // fly into everything there is to fly into: a branch V8 has not seen throws the optimized code away
        const at = k / 6 % 5, j = (k / 30 | 0) % ROCKS.length * 4;
        cam[0] = at === 0 ? 0 : at === 1 ? 0.4 : at === 2 ? RK[j] + 0.1 : at === 3 ? WORLD.R + 3 : 9; cam[2] = at === 0 ? 0 : at === 2 ? RK[j + 2] + 0.1 : 7 * (at === 3);
        cam[1] = at === 2 ? RK[j + 1] + 0.1 : at === 4 ? WORLD.MAX_ALT + 5 : groundY0 + 1;
      }
      step(S[0] + 16.6 + (k % 7));
      if (k % 3 === 0) { cam[3] += 0.01; cam[4] = Math.sin(k * 0.01) * 0.6; }
    }
    await new Promise(r => setTimeout(r, 0));
  }
  keys.fill(0); cam.fill(0); S.fill(0); TI.fill(0); ctx.time = 0; ctx.dt = 0; frameMs.fill(0);
  NS[0] = NS[1] = Q.has('night') ? 1 : 0;
  TI[MODE] = Q.has('capture') ? 2 : Q.has('fly') ? 3 : 0;
  showState();

  setPose(0);
  if (Q.has('pose')) setPose(+Q.get('pose') || 0);
  setCamera(); queue.writeBuffer(gBuf, 0, G);     // the globals are there before the first frame (tooling may ask a shader something)
  TI[5] = hudOn && hasTS ? 1 : 0;
  if (game) game.begin(cam, ctx);
  else msg.textContent = TOUCH ? 'left stick to fly  ·  drag to look  ·  ▲ ▼ rise / descend  ·  push the stick past its rim to speed up' : 'click to fly  ·  WASD move  ·  mouse look  ·  Q / E up / down  ·  Shift accelerate  ·  F auto-flight  ·  V senses  ·  N night  ·  M sound  ·  B benchmark';

  // ---------------- capture / automation API (tooling; allocation rules do not apply) ----------------
  BG.info = { adapter: adapter.info ? { vendor: adapter.info.vendor, architecture: adapter.info.architecture, description: adapter.info.description } : null, timestampQuery: hasTS, modules: modules.map(m => m.name) };
  // Renders one deterministic frame and returns it as a data URL.
  //   o.pose: index into POSES | o.cam: [x, y, z, yawDeg, pitchDeg] | o.flight: seconds along the scripted path
  //   o.time: simulation time (default: pose time) | o.warm: sim-only steps of 1/60 s run before the frame (default 150)
  //   o.keep: continue from the current simulation state, advancing by o.dt (default 1/60) - for frame sequences
  //   o.night: 0 = day, 1 = night (stays until it is given again)
  BG.shot = async (o = {}) => {
    TI[MODE] = 2;
    if (o.night != null) NS[0] = NS[1] = +o.night;
    showState();
    if (resizeDirty) resize();
    let t = o.time;
    if (o.pose != null) { setPose(o.pose); if (t == null) t = POSES[o.pose][6]; }
    if (o.cam) { cam[0] = o.cam[0]; cam[1] = o.cam[1]; cam[2] = o.cam[2]; cam[3] = o.cam[3] * DEG; cam[4] = o.cam[4] * DEG; }
    if (o.flight != null) { S[7] = o.flight; flightCam(); if (t == null) t = o.flight; }
    if (t == null) t = ctx.time;
    const dt = o.dt || 1 / 60;
    ctx.dt = dt;
    if (!o.keep) {
      const warm = o.warm ?? 150;
      ctx.time = t - warm * dt;
      for (let i = 0; i < warm; i++) { ctx.time += dt; prepare(); frame(false); if ((i & 31) === 31) await queue.onSubmittedWorkDone(); }
      ctx.time = t; prepare(); frame(true);
      await queue.onSubmittedWorkDone();
    }
    ctx.time = t; prepare(); frame(true);
    return canvas.toDataURL(o.type || 'image/png', o.quality);
  };
  // Steady-state GPU time (ms, timestamp queries) of n frames at the current view.
  BG.gpuTime = async (n = 40) => {
    if (!hasTS) return { avg: NaN, max: NaN };
    TI[MODE] = 2; TI[5] = 1;
    showState();
    let sum = 0, max = 0, cnt = 0;
    for (let i = 0; i < n + 6; i++) {
      ctx.time += 1 / 60; ctx.dt = 1 / 60;
      prepare(); frame(true); tsFlush();
      await queue.onSubmittedWorkDone();
      while (TI[2]) await new Promise(r => setTimeout(r, 0));
      if (i >= 6) { sum += S[4]; cnt++; if (S[4] > max) max = S[4]; }
    }
    TI[5] = 0;
    return { avg: +(sum / cnt).toFixed(3), max: +max.toFixed(3) };
  };
  BG.bench = startBench;
  BG.frameCount = () => ctx.frame;
  BG.cam = cam;
  BG.heightAt = heightAt;
  BG.flightPos = t => { S[7] = t; flightCam(); return [cam[0], cam[1], cam[2]]; };   // camera position along the scripted path
  BG.ready = true;

  if (TI[MODE] !== 2) {
    S[0] = performance.now();
    requestAnimationFrame(tick);
    if (Q.has('bench')) startBench();
  }
}
