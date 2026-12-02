// VOLUMETRIC LIGHT SHAFTS: half-res ray march through a haze under and behind the oak, lit through two small
// prefiltered maps baked from the static sun shadow map, de-interleaved and depth-aware upsampled to a full-res target
// for the post chain (see volumetric.wgsl). Per frame: three passes, no uniforms, no numeric work beyond one AABB
// frustum test.
import { shader, bufferFrom, genMips } from './core/gpu.js';
import { invert } from './core/math.js';
import { volumetric } from '@shaders';

const TU = GPUTextureUsage, HDR = 'rgba16float';
const TN = 2048, ON = 128;       // gap map (sun transmission through the tree) and occluder-depth map
const Z0 = 0.386, Z1 = 0.823;    // depth range of the medium in shadow clip space (24 m up-sun to 72 m down-sun of the oak)

export async function createVolumetric(ctx) {
  const { device } = ctx;
  const mod = shader(device, `const TN=${TN}.;const ON=${ON}.;const Z0=${Z0};const Z1=${Z1};` + volumetric, 'volumetric');
  const bgl = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: 2, texture: { sampleType: 'depth', multisampled: true } },
    { binding: 1, visibility: 2, texture: {} }, { binding: 2, visibility: 2, texture: {} }, { binding: 3, visibility: 2, texture: {} }] });
  const bglG = device.createBindGroupLayout({ entries: [{ binding: 2, visibility: 2, texture: {} }] });
  const mk = (layouts, vs, fs, format, buffers, cullMode) => device.createRenderPipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
    vertex: { module: mod, entryPoint: vs, buffers }, fragment: { module: mod, entryPoint: fs, targets: [{ format }] }, primitive: { cullMode } });
  const box = [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }], L = [ctx.bgl0, bgl];
  const [pGap, pOcc, pMarch, pBlur, pUp] = await Promise.all([
    mk([ctx.bgl0], 'vsBake', 'fsGap', 'r8unorm'), mk([ctx.bgl0, bglG], 'vsBake', 'fsOcc', HDR), mk(L, 'vsBox', 'fsMarch', HDR, box, 'back'),
    mk(L, 'vsBox', 'fsBlur', HDR, box, 'back'), mk(L, 'vsBox', 'fsUp', HDR, box, 'back')]);

  // proxy mesh: the medium's bounding box (a box in shadow clip space) in world space, and its AABB for culling
  const inv = new Float32Array(16), V = new Float32Array(108), BB = new Float32Array([1e9, 1e9, 1e9, -1e9, -1e9, -1e9]);
  invert(inv, ctx.shadowVP);
  [...'137175046062267273015054457476023031'].forEach((c, i) => {
    for (let k = 0; k < 3; k++) {
      const v = V[i * 3 + k] = inv[k] * (c & 1 ? 1 : -1) + inv[4 + k] * (c & 2 ? 1 : -1) + inv[8 + k] * (c & 4 ? Z1 : Z0) + inv[12 + k];
      BB[k] = Math.min(BB[k], v); BB[k + 3] = Math.max(BB[k + 3], v);
    }
  });
  const vb = bufferFrom(device, V, GPUBufferUsage.VERTEX);

  const map = (n, format) => device.createTexture({ size: [n, n], format, mipLevelCount: Math.log2(n) + 1, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  const gap = map(TN, 'r8unorm'), occ = map(ON, HDR), gapView = gap.createView(), occView = occ.createView();
  const att = (view, o) => ({ colorAttachments: [{ view, loadOp: 'clear', storeOp: 'store', ...o }] });
  // the shadow map exists only after every module was created: called once, on the first frame
  const bake = (tex, pipe, bg) => {
    const e = device.createCommandEncoder(), p = e.beginRenderPass(att(tex.createView({ mipLevelCount: 1 })));
    p.setPipeline(pipe); p.setBindGroup(0, ctx.bg0); if (bg) p.setBindGroup(1, bg);
    p.draw(3); p.end();
    device.queue.submit([e.finish()]);
    genMips(device, tex);
  };

  const ST = new Int32Array(3);   // 0 = maps baked, 1 = box in view, 2 = output target holds something
  let tex = [], dA, dB, dC, g1, g2;
  const run = (enc, desc, pipe, bg) => {
    const p = enc.beginRenderPass(desc);
    if (pipe) { p.setPipeline(pipe); p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, bg); p.setVertexBuffer(0, vb); p.draw(36); }
    p.end();
  };
  return {
    name: 'volumetric',
    update() {
      const P = ctx.planes;
      let v = 1;
      for (let i = 0; i < 20; i += 4) {
        const a = P[i], b = P[i + 1], c = P[i + 2];
        if (a * (a > 0 ? BB[3] : BB[0]) + b * (b > 0 ? BB[4] : BB[1]) + c * (c > 0 ? BB[5] : BB[2]) + P[i + 3] < 0) v = 0;
      }
      ST[1] = v;
    },
    compute() {
      if (ST[0]) return;
      ST[0] = 1;
      bake(gap, pGap);
      bake(occ, pOcc, device.createBindGroup({ layout: bglG, entries: [{ binding: 2, resource: gapView }] }));
    },
    volumetric(enc) {
      const v = ST[1];
      if (v) { run(enc, dA, pMarch, g1); run(enc, dB, pBlur, g2); run(enc, dC, pUp, g1); }
      else if (ST[2]) run(enc, dC);   // out of view: clear once, then skip everything
      ST[2] = v;
    },
    resize() {
      for (const t of tex) t.destroy();
      const w = ctx.width, h = ctx.height;
      const mkT = (w, h) => device.createTexture({ size: [w, h], format: HDR, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
      tex = [mkT(w + 1 >> 1, h + 1 >> 1), mkT(w + 1 >> 1, h + 1 >> 1), mkT(w, h)];
      const [a, b, c] = tex.map(t => t.createView());
      const bg = src => device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: ctx.depthMSView }, { binding: 1, resource: src }, { binding: 2, resource: gapView }, { binding: 3, resource: occView }] });
      dA = att(a); dB = att(b); dC = att(c, { clearValue: { r: 0, g: 0, b: 0, a: 1 } });
      g1 = bg(b); g2 = bg(a);
      ST[2] = 1;
      ctx.post.setVolumetricView(c);
    },
  };
}
