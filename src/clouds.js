// Volumetric cumulus + cirrus sky and the cloud shadows on the meadow.
//  init:   bake a tiling cumulus field (shape volume + light / skip-distance volume + detail noise), see clouds_bake.wgsl
//  frame:  march 1/16 of a 2048^2 sky dome (16 stripes of 8 rows, 262144 rays) at a snapshot time held for the 16-frame cycle,
//          into the one of three domes that is NOT on screen; the sky shader cross-fades the two complete domes, each
//          shifted by the wind drift since its snapshot, so stills are time-coherent and motion is smooth at any frame rate.
//          The 256^2 cloud shadow map is refreshed completely every frame (one fetch per texel).
import { shader } from './core/gpu.js';
import { MIE } from './core/sky.js';
import { clouds, clouds_bake, clouds_shadow, clouds_sky } from '@shaders';

const TU = GPUTextureUsage, SS = GPUShaderStage;
const L = 24000, WIND = 9;          // field period (m, = CL in clouds_field.inc.wgsl), drift speed (m/s)
const CIRRUS = [0.024, 0.006];      // cirrus drift in its streak frame (km/s)

export async function createClouds(ctx) {
  const { device, queue } = ctx, sd = ctx.sunDir;
  const hl = Math.hypot(sd[0], sd[2]), wx = -sd[0] / hl, wz = -sd[2] / hl;   // the cloud wind blows straight away from the sun
  const pre = `const WD=vec2f(${wx.toFixed(6)},${wz.toFixed(6)});const SF=vec3f(${(-hl).toFixed(6)},0.,${sd[1].toFixed(6)});const BM=${(4.44e-3 * MIE).toFixed(6)};\n`;
  const tex3 = (size, format, usage, mipLevelCount = 1) => device.createTexture({ size, dimension: '3d', format, usage, mipLevelCount });
  const volD = tex3([256, 256, 32], 'rg8unorm', TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING, 5);
  const volL = tex3([256, 256, 32], 'rgba16float', TU.STORAGE_BINDING | TU.TEXTURE_BINDING);
  const volN = tex3([64, 64, 64], 'rgba8unorm', TU.STORAGE_BINDING | TU.TEXTURE_BINDING, 6);
  const tmp = [0, 1].map(() => tex3([256, 256, 32], 'r32float', TU.STORAGE_BINDING | TU.TEXTURE_BINDING));
  const domes = [ctx.tex.dome, 0, 0].map(t => (t || device.createTexture({ size: [2048, 2048], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING })).createView());
  const smpV = device.createSampler({ minFilter: 'linear', magFilter: 'linear', mipmapFilter: 'linear', addressModeU: 'repeat', addressModeV: 'repeat' });
  const mip = (t, l) => t.createView({ baseMipLevel: l, mipLevelCount: 1 });

  // ---------------- bake ----------------
  const mb = shader(device, pre + clouds_bake, 'clouds_bake');
  const cp = entryPoint => device.createComputePipelineAsync({ layout: 'auto', compute: { module: mb, entryPoint } });
  const rp = (entryPoint, writeMask = 15) => device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: mb, entryPoint: 'vsSlice' }, fragment: { module: mb, entryPoint, targets: [{ format: 'rg8unorm', writeMask }] } });
  const bglM = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: SS.COMPUTE, buffer: {} },
    { binding: 1, visibility: SS.COMPUTE, texture: { viewDimension: '3d' } },
    { binding: 2, visibility: SS.COMPUTE, texture: { viewDimension: '3d' } },
    { binding: 3, visibility: SS.COMPUTE, texture: { viewDimension: '3d' } },
    { binding: 4, visibility: SS.COMPUTE, sampler: {} },
    { binding: 5, visibility: SS.COMPUTE, storageTexture: { format: 'rgba16float' } }] });
  const bglS = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: SS.FRAGMENT, buffer: {} }, { binding: 1, visibility: SS.FRAGMENT, texture: {} }, { binding: 2, visibility: SS.FRAGMENT, texture: {} }] });
  const [pNoise, pNoiseMip, pShape, pDist, pMip, pX, pY, pLight, pMarch, pShadow, pSky] = await Promise.all([
    cp('genNoise'), cp('mipNoise'), rp('fsShape'), rp('fsDist', GPUColorWrite.GREEN), rp('fsMip'), cp('edtX'), cp('edtY'), cp('bakeLight'),
    device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bglM] }), compute: { module: shader(device, pre + clouds, 'clouds'), entryPoint: 'march' } }),
    device.createComputePipelineAsync({ layout: 'auto', compute: { module: shader(device, pre + clouds_shadow, 'clouds_shadow'), entryPoint: 'shadow' } }),
    ctx.mainPipeline({ label: 'clouds-sky', code: pre + clouds_sky, vs: 'vsFSQ', layouts: [bglS], depthWrite: false, depthCompare: 'greater-equal' }),
  ]);
  const bg = (p, e) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: e.map(([binding, resource]) => ({ binding, resource })) });
  let enc = device.createCommandEncoder();
  const run = (p, entries, x, y, z) => { const c = enc.beginComputePass(); c.setPipeline(p); c.setBindGroup(0, bg(p, entries)); c.dispatchWorkgroups(x, y, z); c.end(); };
  const slices = (p, entries, level, loadOp = 'clear') => {
    const view = mip(volD, level), b = bg(p, entries);
    for (let z = 0; z < 32 >> level; z++) {
      const r = enc.beginRenderPass({ colorAttachments: [{ view, depthSlice: z, loadOp, storeOp: 'store' }] });
      r.setPipeline(p); r.setBindGroup(0, b); r.draw(3, 1, 0, z); r.end();
    }
  };
  run(pNoise, [[8, mip(volN, 0)]], 16, 16, 16);
  for (let l = 1; l < 6; l++) run(pNoiseMip, [[8, mip(volN, l)], [9, mip(volN, l - 1)]], 16 >> l || 1, 16 >> l || 1, 16 >> l || 1);
  slices(pShape, [[0, ctx.tex.noise2.createView()], [1, ctx.tex.noise3.createView()], [2, ctx.sampRepeat], [9, volN.createView()]], 0);
  run(pX, [[3, mip(volD, 0)], [6, tmp[0].createView()]], 64, 64, 8);
  run(pY, [[5, tmp[0].createView()], [6, tmp[1].createView()]], 64, 64, 8);
  slices(pDist, [[5, tmp[1].createView()]], 0, 'load');
  for (let l = 1; l < 5; l++) slices(pMip, [[3, mip(volD, l - 1)], [4, smpV]], l);
  run(pLight, [[3, volD.createView()], [4, smpV], [7, volL.createView()]], 64, 64, 8);
  queue.submit([enc.finish()]);
  tmp[0].destroy(); tmp[1].destroy();

  // ---------------- per-frame resources ----------------
  const U = new Float32Array(12), UI = new Uint32Array(U.buffer), S = new Float32Array(12);
  const uBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const sBuf = device.createBuffer({ size: 48, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  // sunlight at cloud height: less atmosphere in the way than at the ground, so a little brighter and whiter
  U[4] = ctx.sunColor[0] * 1.08; U[5] = ctx.sunColor[1] * 1.1; U[6] = ctx.sunColor[2] * 1.2;
  const bgM = domes.map(view => device.createBindGroup({ layout: bglM, entries: [
    { binding: 0, resource: { buffer: uBuf } }, { binding: 1, resource: volD.createView() }, { binding: 2, resource: volL.createView() },
    { binding: 3, resource: volN.createView() }, { binding: 4, resource: smpV }, { binding: 5, resource: view }] }));
  const bgSh = bg(pShadow, [[0, { buffer: uBuf }], [1, volL.createView()], [2, smpV], [3, ctx.tex.cloudShadow.createView()]]);
  // while dome c is being written, the sky fades from dome c+1 (older snapshot) to dome c+2 (newer)
  const bgSky = domes.map((_, c) => device.createBindGroup({ layout: bglS, entries: [
    { binding: 0, resource: { buffer: sBuf } }, { binding: 1, resource: domes[(c + 1) % 3] }, { binding: 2, resource: domes[(c + 2) % 3] }] }));

  const st = new Int32Array(2);        // 0: frame counter 0..47 (dome being written * 16 + stripe set), 1: that dome, for drawSky
  const snap = new Float64Array(3);    // snapshot time of each dome
  const dispatch = pass => {
    const k = st[0];
    pass.setPipeline(pMarch); pass.setBindGroup(0, ctx.bg0); pass.setBindGroup(1, bgM[k >> 4]); pass.dispatchWorkgroups(256, 16);
    st[1] = k >> 4; st[0] = k === 47 ? 0 : k + 1;
  };
  const update = c => {
    const k = st[0], w = k >> 4, t = c.time, g = c.G, sun = c.sunColor;
    if ((k & 15) === 0) snap[w] = t;
    const ts = snap[w];
    U[0] = (ts * WIND) % L; U[1] = ts; U[2] = (t * WIND) % L;
    UI[8] = k & 15;
    for (let i = 0; i < 2; i++) {      // wind drift since the two snapshots on screen (clamped: time may jump in capture / benchmark)
      let dt = t - snap[(w + 1 + i) % 3];
      dt = dt > 4 ? 4 : dt < -4 ? -4 : dt;
      S[i * 2] = wx * WIND * dt; S[i * 2 + 1] = wz * WIND * dt;
    }
    S[4] = (k & 15) / 16; S[5] = (t * CIRRUS[0]) % 96; S[6] = (t * CIRRUS[1]) % 96;
    // the domes are marched in the day's light (a dome takes 16 frames: its light must not change on the way), and
    // the sky dims them by what is left of it: the moon's light, and by night a little more for what the sky gives
    const nl = 1 + 0.3 * g[143];
    S[8] = g[116] / sun[0] * nl; S[9] = g[117] / sun[1] * nl; S[10] = g[118] / sun[2] * nl;
  };
  // two complete domes before the first frame (so the sky never starts empty)
  st[0] = 16;
  for (let i = 0; i < 32; i++) {
    update(ctx);
    queue.writeBuffer(uBuf, 0, U);
    enc = device.createCommandEncoder();
    const pass = enc.beginComputePass();
    dispatch(pass);
    pass.end();
    queue.submit([enc.finish()]);
  }

  return {
    name: 'clouds',
    update,
    compute(enc) {
      queue.writeBuffer(uBuf, 0, U); queue.writeBuffer(sBuf, 0, S);
      const pass = enc.beginComputePass();
      dispatch(pass);
      pass.setPipeline(pShadow); pass.setBindGroup(0, bgSh); pass.dispatchWorkgroups(32, 32);
      pass.end();
    },
    drawSky(pass) { pass.setPipeline(pSky); pass.setBindGroup(1, bgSky[st[1]]); pass.draw(3); },
  };
}
