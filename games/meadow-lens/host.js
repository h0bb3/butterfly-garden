// Engine host for Meadow Lens:
// First import MUST be nogpu.js so browsers without WebGPU cleanly show the fallback card instead of crashing.
// Reuses all core Butterfly Meadow scene modules + supports desktop/mobile/no-WebGPU detection,
// dynamic telephoto FOV, smooth night/UV transitions, synchronized shutter capture + mid-game device-lost recovery.
import '../../src/core/nogpu.js';
import { mul, invert, perspRevZ, frustumPlanes, aabbVisible, DEG } from '../../src/core/math.js';
import { WORLD, SUN_DIR, ROCKS, createTerrainData } from '../../src/core/world.js';
import { shader, createNoise } from '../../src/core/gpu.js';
import { createSky } from '../../src/core/sky.js';
import { createShadows, SHADOW_FORMAT } from '../../src/core/shadow.js';
import { createPost } from '../../src/core/post.js';
import { createPerchMap } from '../../src/core/perch.js';

export const HDR = 'rgba16float', DEPTH = 'depth32float', SAMPLES = 4;
const DEFAULT_FOVY = 42 * DEG, NEAR = 0.04, TU = GPUTextureUsage, BU = GPUBufferUsage, SS = GPUShaderStage;

export async function startLensHost(factories, createGame) {
  const Q = new URLSearchParams(location.search);
  const canvas = document.getElementById('c');
  const msg = document.getElementById('m');
  const startBtn = document.getElementById('startBtn');
  const BG = window.BG = { ready: false, error: null };
  let stopped = false;

  const showFallback = (reason, isPhone = false) => {
    if (!isPhone && !BG.error && window.gcEvent) window.gcEvent('meadow-lens-error', reason);     // how many cannot run it (a phone is told it needs keys)
    BG.error = reason;
    stopped = true;
    const ov = document.getElementById('o');
    if (ov) { ov.classList.remove('gone'); ov.classList.add('fallback'); }
    const hud = document.getElementById('hud');
    if (hud) hud.classList.add('hidden');
    const j = document.getElementById('journal');
    if (j) j.classList.remove('open');
    const lb = document.getElementById('lightbox');
    if (lb) lb.classList.remove('open');
    if (document.pointerLockElement) document.exitPointerLock();
    if (msg) {
      msg.innerHTML = `${reason} <a href="../../" style="color:#f5d380;text-underline-offset:4px;margin-left:8px">Back to Butterfly Meadow &rarr;</a>`;
      msg.style.color = '#f5d380';
    }
    if (startBtn) {
      startBtn.textContent = isPhone ? 'Desktop Only — Back to Meadow' : 'Back to Butterfly Meadow';
      startBtn.disabled = false;
      startBtn.onclick = () => { location.href = '../../'; };
    }
  };

  // Whatever fails while the meadow is set up (a shader, a buffer, a module), the page says so and links back,
  // instead of standing at "waking the meadow" for ever (entry.js calls this when startLensHost rejects).
  BG.fail = e => { console.warn(e); if (!BG.error) showFallback('Meadow Lens could not start in this browser.'); };

  // Detect phones & touch-only tablets cleanly (desktop keyboard + mouse required)
  const isPhone = !Q.has('capture') && (matchMedia('(pointer: coarse) and (hover: none)').matches || window.innerWidth < 640);
  if (isPhone) {
    return showFallback('Meadow Lens is built for desktop keyboard & mouse (Chrome or Edge with WebGPU).', true);
  }

  let adapter = null, opened;
  try {
    if (!navigator.gpu) return showFallback('Meadow Lens requires WebGPU — please open it in desktop Chrome or Edge.');
    for (let i = 0; i < 8 && !adapter; i++) {
      adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
      if (!adapter) await new Promise(r => setTimeout(r, 200));
    }
    if (!adapter) return showFallback('No WebGPU graphics adapter was available in this browser.');
    opened = await adapter.requestDevice({ requiredFeatures: adapter.features.has('timestamp-query') ? ['timestamp-query'] : [] });
  } catch (e) {
    console.warn(e);
    return showFallback('WebGPU could not start in this browser.');
  }

  const device = opened, queue = device.queue;
  device.addEventListener('uncapturederror', e => { console.error('GPU: ' + e.error.message); });
  device.lost.then(i => showFallback('GPU device lost: ' + i.message));
  const context = canvas.getContext('webgpu');
  const format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: 'opaque' });

  const G = new Float32Array(144), GS = new Float32Array(144);
  const VP = G.subarray(0, 16), IVP = G.subarray(16, 32), VIEW = G.subarray(32, 48), PROJ = G.subarray(48, 64);
  const cam = new Float64Array(8);
  const NS = new Float64Array([0, 0]);
  const SSF = new Float64Array([0, 0]);
  const NV = new Float64Array([0.025, 0.048, 0.12, 0.02, 0.04, 0.1, 2.6, 0.85, 2.0]);

  const ctx = {
    device, queue, canvas, context, format, HDR, DEPTH, SAMPLES, SHADOW_FORMAT,
    world: WORLD, sunDir: SUN_DIR, rocks: ROCKS,
    tex: {},
    width: 0, height: 0, fovY: DEFAULT_FOVY, near: NEAR,
    time: 14, dt: 1 / 60, frame: 0,
    exposure: 1, bloom: 0.07, sense: 0,
    G, cam,
    camPos: G.subarray(96, 99), camRight: G.subarray(100, 103), camUp: G.subarray(104, 107), camFwd: G.subarray(108, 111),
    planes: new Float32Array(20),
    visible(x0, y0, z0, x1, y1, z1) { return aabbVisible(ctx.planes, x0, y0, z0, x1, y1, z1); },
    heightAt: null,
    hdrMSView: null, depthMSView: null,
    timeScale: 1.0,
    nightVal: () => NS[0],
    senseVal: () => SSF[0],
    setNightTarget(v, now) { NS[1] = v ? 1 : 0; if (now) NS[0] = NS[1]; },       // (now: at once, without the dusk)
    setSenseTarget(v, now) { SSF[1] = v ? 1 : 0; if (now) SSF[0] = SSF[1]; },
    setFov(fovRad) {
      ctx.fovY = fovRad;
      const th = Math.tan(fovRad * 0.5);
      G[111] = th;
      if (ctx.height > 0) {
        G[128] = 2 * th / ctx.height;
        perspRevZ(PROJ, fovRad, ctx.width / ctx.height, NEAR);
      }
    },
    captureNext: null,
  };

  const noise = createNoise(device);
  ctx.tex.noise2 = noise.noise2; ctx.tex.noise3 = noise.noise3;
  const terr = createTerrainData();
  const heightAt = ctx.heightAt = terr.heightAt;
  ctx.heightField = terr.hf;
  ctx.tex.height = device.createTexture({ size: [WORLD.HM_N, WORLD.HM_N], format: 'rgba16float', usage: TU.TEXTURE_BINDING | TU.COPY_DST });
  queue.writeTexture({ texture: ctx.tex.height }, terr.half, { bytesPerRow: WORLD.HM_N * 8, rowsPerImage: WORLD.HM_N }, [WORLD.HM_N, WORLD.HM_N]);

  ctx.sampRepeat = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat', addressModeW: 'repeat', maxAnisotropy: 8 });
  ctx.sampClamp = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear' });
  ctx.sampCompare = device.createSampler({ minFilter: 'linear', magFilter: 'linear', compare: 'less' });

  const sky = createSky(ctx);
  const shadows = createShadows(ctx);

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
  ctx.tex.perch = createPerchMap(ctx, mkBG0(gBuf, ctx.tex.shadow, ctx.tex.gshadow, white));
  ctx.bg0 = mkBG0(gBuf, ctx.tex.shadow, ctx.tex.gshadow, ctx.tex.perch);
  ctx.bg0Shadow = mkBG0(gsBuf, dummyDepth, white, ctx.tex.perch);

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

  const SUN0 = new Float64Array(ctx.sunColor);
  G.set(ctx.shadowVP, 64);
  G[111] = Math.tan(ctx.fovY * 0.5);
  G.set(SUN_DIR, 112);
  G.set(ctx.sunColor, 116); G[119] = 1;
  const wl = Math.hypot(0.86, 0.5);
  G[120] = 0.86 / wl; G[121] = 0.5 / wl; G[122] = 3.2; G[123] = 7.0;
  G[129] = WORLD.R; G[130] = 0;
  G.set(ctx.gshadowParams, 132);
  G[136] = 0.0016; G[137] = 0.045; G[138] = 0; G[139] = 0.94;
  G[140] = G[141] = G[142] = 1;
  queue.writeBuffer(gBuf, 560, G, 140, 4);

  const fixedW = +Q.get('w') || 0, fixedH = +Q.get('h') || 0;
  let hdrMS = null, depthMS = null, post = null, resizeDirty = true;
  const mainDesc = {
    colorAttachments: [{ view: null, clearValue: { r: 0, g: 0, b: 0, a: 1 }, loadOp: 'clear', storeOp: 'store' }],
    depthStencilAttachment: { view: null, depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
  };
  let modules = [], upd = [], comp = [], draws = [], trans = [], vols = [], resizers = [], skyDrawer = sky;

  function resize() {
    resizeDirty = false;
    const w = fixedW || Math.max(16, Math.min(4096, Math.round(canvas.clientWidth * devicePixelRatio)));
    const h = fixedH || Math.max(16, Math.min(2304, Math.round(canvas.clientHeight * devicePixelRatio)));
    if (w === ctx.width && h === ctx.height) return;
    ctx.width = canvas.width = w; ctx.height = canvas.height = h;
    if (hdrMS) { hdrMS.destroy(); depthMS.destroy(); }
    hdrMS = device.createTexture({ size: [w, h], sampleCount: SAMPLES, format: HDR, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    depthMS = device.createTexture({ size: [w, h], sampleCount: SAMPLES, format: DEPTH, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    ctx.hdrMSView = mainDesc.colorAttachments[0].view = hdrMS.createView();
    ctx.depthMSView = mainDesc.depthStencilAttachment.view = depthMS.createView();
    const th = Math.tan(ctx.fovY * 0.5);
    G[124] = w; G[125] = h; G[126] = 1 / w; G[127] = 1 / h; G[128] = 2 * th / h;
    perspRevZ(PROJ, ctx.fovY, w / h, NEAR);
    for (const m of resizers) m.resize(ctx);
    post.resize();
  }
  addEventListener('resize', () => { resizeDirty = true; });

  function setCamera() {
    const x = cam[0], y = cam[1], z = cam[2];
    const cp = Math.cos(cam[4]), sp = Math.sin(cam[4]), cy = Math.cos(cam[3]), sy = Math.sin(cam[3]);
    const fx = cp * sy, fy = sp, fz = -cp * cy, ux = -sy * sp, uy = cp, uz = cy * sp;
    G.copyWithin(80, 0, 16);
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
    const sn = SSF[0];
    ctx.sense = sn;
    G[116] = SUN0[0] * (1 + (NV[0] - 1) * ns); G[117] = SUN0[1] * (1 + (NV[1] - 1) * ns); G[118] = SUN0[2] * (1 + (NV[2] - 1) * ns);
    G[140] = 1 + (NV[3] - 1) * ns; G[141] = 1 + (NV[4] - 1) * ns; G[142] = 1 + (NV[5] - 1) * ns; G[143] = ns;
    G[130] = sn * (1 + (NV[7] - 1) * ns); G[131] = sn * (0.28 + 0.72 * ns);
    G[119] = ctx.exposure * (1 + (NV[6] - 1) * ns);
    frustumPlanes(ctx.planes, VP);
  }

  function prepare() {
    setCamera();
    post.update();
    for (let i = 0; i < upd.length; i++) upd[i].update(ctx);
  }

  const cmds = [null];
  function frame(full, doCapture = false) {
    queue.writeBuffer(gBuf, 0, G);
    post.upload();
    const enc = device.createCommandEncoder();
    for (let i = 0; i < comp.length; i++) comp[i].compute(enc, ctx);
    if (full) {
      const pass = enc.beginRenderPass(mainDesc);
      pass.setBindGroup(0, ctx.bg0);
      for (let i = 0; i < draws.length; i++) draws[i].draw(pass, ctx);
      skyDrawer.drawSky(pass, ctx);
      for (let i = 0; i < trans.length; i++) trans[i].drawTransparent(pass, ctx);
      pass.end();
      ctx._capturing = !!doCapture;
      for (let i = 0; i < vols.length; i++) vols[i].volumetric(enc, ctx);
      ctx._capturing = false;
      if (doCapture && ctx.verifier) ctx.verifier.encodeCapture(enc);
      post.run(enc, context.getCurrentTexture().createView(), null);
    }
    cmds[0] = enc.finish();
    queue.submit(cmds);
    cmds[0] = null;
    if (full && ctx.verifier) ctx.verifier.afterSubmit();
    ctx.frame++;
  }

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
  GS.set(G); GS.set(ctx.shadowVP, 0); GS[122] = 0; GS[99] = 0; GS[96] = 0; GS[97] = 8; GS[98] = 0;
  GS[124] = 4096; GS[125] = 4096; GS[126] = GS[127] = 1 / 4096; GS[128] = 1e-5;
  queue.writeBuffer(gsBuf, 0, GS);
  await shadows.render(modules);

  // Initial scenic view overlooking golden wildflowers & the Ancient Oak
  cam[0] = 22; cam[2] = 30; cam[1] = heightAt(22, 30) + 1.8;
  cam[3] = Math.atan2(-22, 30); cam[4] = 0.08;
  setCamera();
  queue.writeBuffer(gBuf, 0, G);
  // One warm render + initial depth verify so startup knows exact perched butterfly positions immediately
  prepare(); frame(true);
  await queue.onSubmittedWorkDone();
  if (ctx.verifier) await ctx.verifier.verifyNow();

  const game = await createGame(ctx);
  BG.game = game;
  BG.cam = cam;
  BG.heightAt = heightAt;
  BG.info = { modules: modules.map(m => m.name) };

  BG.shot = async (o = {}) => {
    if (resizeDirty) resize();
    if (o.night != null) NS[0] = NS[1] = +o.night;
    if (o.sense != null) SSF[0] = SSF[1] = +o.sense;
    if (o.fovDeg != null) ctx.setFov(o.fovDeg * DEG);
    if (o.cam) { cam[0] = o.cam[0]; cam[1] = o.cam[1]; cam[2] = o.cam[2]; cam[3] = o.cam[3] * DEG; cam[4] = o.cam[4] * DEG; }
    const t = o.time ?? ctx.time;
    const warm = o.warm ?? 18;
    ctx.dt = 1 / 60;
    ctx.time = t - warm / 60;
    for (let i = 0; i < warm; i++) { ctx.time += 1 / 60; prepare(); frame(false); }
    ctx.time = t;
    prepare(); frame(true);
    const url = canvas.toDataURL('image/png');
    await queue.onSubmittedWorkDone();
    if (ctx.verifier) await ctx.verifier.verifyNow();
    game.drawOverlay();
    return url;
  };

  let last = performance.now();
  const paused = Q.has('capture');
  function loop(now) {
    if (stopped) return;
    requestAnimationFrame(loop);
    if (paused) return;
    if (resizeDirty) resize();
    const rawDt = (now - last) * 0.001;
    last = now;
    const rdt = Math.min(0.05, Math.max(0.001, rawDt));
    const nd = NS[1] - NS[0], nm = rdt / NV[8];
    NS[0] += nd > nm ? nm : nd < -nm ? -nm : nd;
    const sd = SSF[1] - SSF[0], sm = rdt / 0.4;
    SSF[0] += sd > sm ? sm : sd < -sm ? -sm : sd;
    ctx.dt = rdt * ctx.timeScale; ctx.realDt = rdt;
    ctx.time += ctx.dt;
    game.tick(rdt);
    prepare();
    const doCap = !!ctx.captureNext;
    frame(true, doCap);
    if (doCap) {
      const cb = ctx.captureNext;
      ctx.captureNext = null;
      cb(canvas);
    }
    game.drawOverlay();
  }

  if (BG.error) return;
  BG.ready = true;
  if (game.onReady) game.onReady();
  if (!paused && !stopped) requestAnimationFrame(loop);
}
