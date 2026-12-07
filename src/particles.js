// Sense particles: scent plumes, pheromone trails, the oak's breath, pollen and seeds.
// Everything is simulated and drawn on the GPU (see shaders/particles.wgsl); there is no per-frame CPU work.
import { shader } from './core/gpu.js';
import { particles } from '@shaders';

const N = 404608, GROUPS = N / 64;   // particle count = I_END in particles.wgsl

export async function createParticles(ctx) {
  const { device } = ctx;
  const buf = device.createBuffer({ size: N * 32, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const layout = (binding, visibility, type) => device.createBindGroupLayout({ entries: [{ binding, visibility, buffer: { type } }] });
  const group = (layout, binding) => device.createBindGroup({ layout, entries: [{ binding, resource: { buffer: buf } }] });
  const simL = layout(0, GPUShaderStage.COMPUTE, 'storage'), drawL = layout(1, GPUShaderStage.VERTEX, 'read-only-storage');
  const simG = group(simL, 0), drawG = group(drawL, 1);
  // what stands in the wind (obstacles() in the shader): the oak's trunk, from its foot up, and the boulders as spheres
  // (xyz, radius)
  const rocks = ctx.rocks.map(r => `vec4f(${r[0].toFixed(3)},${(ctx.heightAt(r[0], r[1]) + 0.25 * r[2]).toFixed(3)},${r[1].toFixed(3)},${(r[2] * 1.08 + 0.1).toFixed(3)})`);
  const module = shader(device, `const OAK_Y=${ctx.heightAt(0, 0).toFixed(3)};const ROCKN=${rocks.length};const ROCKS=array<vec4f,${rocks.length}>(${rocks.join(',')});
` + particles, 'particles');
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const [sim, pipe] = await Promise.all([
    device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, simL] }), compute: { module, entryPoint: 'cs' } }),
    ctx.mainPipeline({ label: 'particles', module, layouts: [drawL], topology: 'triangle-strip', depthWrite: false, blend: { color: over, alpha: over } }),
  ]);
  // Tooling (checks): every particle as the simulation has it now -> Float32Array, 8 per particle:
  // x, y, z, age / life, velocity xyz, key (bits). The layers are index ranges: see the shader.
  if (window.BG) window.BG.particles = async () => {
    const rb = device.createBuffer({ size: N * 32, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    enc.copyBufferToBuffer(buf, 0, rb, 0, N * 32);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(rb.getMappedRange()).slice();
    rb.unmap(); rb.destroy();
    return out;
  };
  return {
    name: 'particles',
    compute(enc) {
      const p = enc.beginComputePass();
      p.setPipeline(sim); p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, simG); p.dispatchWorkgroups(GROUPS); p.end();
    },
    drawTransparent(pass) { pass.setPipeline(pipe); pass.setBindGroup(1, drawG); pass.draw(4, N); },
  };
}
