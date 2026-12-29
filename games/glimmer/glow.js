// NIGHT KIT: the sprites and lights of shaders/nk_glow.wgsl. A game fills SP / LT (8 floats each) and sets N[0], N[1]
// in its control(); here they are only uploaded and drawn.
import { shader } from '../../src/core/gpu.js';
import { nk_glow } from '@shaders';

export const MAXS = 1024, MAXL = 24;
export const SP = new Float32Array(MAXS * 8);   // sprites: x, y, z, halo radius, r, g, b, shape
export const LT = new Float32Array(MAXL * 8);   // lights: x, y, z, reach, r, g, b, ring width (0 = a point)
export const N = new Int32Array(2);             // how many of each are in use

export async function createGlow(ctx) {
  const { device } = ctx, BU = GPUBufferUsage;
  const module = shader(device, nk_glow, 'nk_glow');
  const sb = device.createBuffer({ size: SP.byteLength, usage: BU.STORAGE | BU.COPY_DST });
  const lb = device.createBuffer({ size: LT.byteLength, usage: BU.STORAGE | BU.COPY_DST });
  const bgl = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } },
    { binding: 1, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: { type: 'read-only-storage' } },
    { binding: 2, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth', multisampled: true } }] });
  const add = { srcFactor: 'one', dstFactor: 'one' }, lit = { srcFactor: 'dst', dstFactor: 'one' };
  const layout = device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bgl] });
  // the sprites are drawn in the main pass, where a bind group may not hold the depth it writes: a second layout without it
  const bglS = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: { type: 'read-only-storage' } }] });
  const [glow, light] = await Promise.all([
    ctx.mainPipeline({ label: 'nk-glow', module, vs: 'vsGlow', fs: 'fsGlow', layouts: [bglS], topology: 'triangle-strip', depthWrite: false, blend: { color: add, alpha: add } }),
    device.createRenderPipelineAsync({ label: 'nk-light', layout,
      vertex: { module, entryPoint: 'vsLight' }, fragment: { module, entryPoint: 'fsLight', targets: [{ format: ctx.HDR, blend: { color: lit, alpha: { srcFactor: 'zero', dstFactor: 'one' } } }] },
      primitive: { topology: 'triangle-strip' }, multisample: { count: ctx.SAMPLES } })]);
  const sg = device.createBindGroup({ layout: bglS, entries: [{ binding: 0, resource: { buffer: sb } }] });
  let lg = null;
  const desc = { colorAttachments: [{ view: null, loadOp: 'load', storeOp: 'store' }] };
  return {
    name: 'nk-glow', order: 99,
    compute() { device.queue.writeBuffer(sb, 0, SP); device.queue.writeBuffer(lb, 0, LT); },
    drawTransparent(pass) { if (N[0] > 0) { pass.setPipeline(glow); pass.setBindGroup(1, sg); pass.draw(4, N[0]); } },
    volumetric(enc) {
      if (N[1] <= 0) return;
      const p = enc.beginRenderPass(desc);
      p.setPipeline(light); p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, lg); p.draw(4, N[1]); p.end();
    },
    resize() {
      desc.colorAttachments[0].view = ctx.hdrMSView;
      lg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: sb } }, { binding: 1, resource: { buffer: lb } }, { binding: 2, resource: ctx.depthMSView }] });
    },
  };
}
