// Sense particles: scent plumes, pheromone trails, the oak's breath, pollen and seeds.
// Everything is simulated and drawn on the GPU (see shaders/particles.wgsl); there is no per-frame CPU work.
import { shader } from './core/gpu.js';
import { particles } from '@shaders';

const N = 404608, GROUPS = N / 64;   // particle count = I_END in particles.wgsl

export async function createParticles(ctx) {
  const { device } = ctx;
  const buf = device.createBuffer({ size: N * 32, usage: GPUBufferUsage.STORAGE });
  const layout = (binding, visibility, type) => device.createBindGroupLayout({ entries: [{ binding, visibility, buffer: { type } }] });
  const group = (layout, binding) => device.createBindGroup({ layout, entries: [{ binding, resource: { buffer: buf } }] });
  const simL = layout(0, GPUShaderStage.COMPUTE, 'storage'), drawL = layout(1, GPUShaderStage.VERTEX, 'read-only-storage');
  const simG = group(simL, 0), drawG = group(drawL, 1);
  const module = shader(device, particles, 'particles');
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const [sim, pipe] = await Promise.all([
    device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, simL] }), compute: { module, entryPoint: 'cs' } }),
    ctx.mainPipeline({ label: 'particles', module, layouts: [drawL], topology: 'triangle-strip', depthWrite: false, blend: { color: over, alpha: over } }),
  ]);
  return {
    name: 'particles',
    compute(enc) {
      const p = enc.beginComputePass();
      p.setPipeline(sim); p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, simG); p.dispatchWorkgroups(GROUPS); p.end();
    },
    drawTransparent(pass) { pass.setPipeline(pipe); pass.setBindGroup(1, drawG); pass.draw(4, N); },
  };
}
