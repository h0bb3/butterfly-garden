// FAUNA: butterflies, bees / hoverflies, dragonflies, gnats and birds. Everything is analytic in the vertex stage
// (shaders/fauna.wgsl): no buffers and no per-frame CPU work, just a handful of instanced draws.
// The instance counts mirror the constants at the top of the shader.
import { shader } from './core/gpu.js';
import { fauna } from '@shaders';

export async function createFauna(ctx) {
  const module = shader(ctx.device, fauna, 'fauna');
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const glassy = { blend: { color: over, alpha: over }, depthWrite: false };
  const mk = (vs, fs, o) => ctx.mainPipeline({ label: 'fauna-' + fs, module, vs, fs, ...o });
  const [wing, tube, bird, glass, gnat] = await Promise.all([
    mk('vsWing', 'fsWing', { a2c: true }), mk('vsTube', 'fsTube', { a2c: true }), mk('vsBird', 'fsBird', { a2c: true }),
    mk('vsGlass', 'fsGlass', glassy), mk('vsGnat', 'fsGnat', glassy),
  ]);
  // Tooling (the reel's chase camera, checks): where every butterfly is at n times from t0 on, dt apart, exactly as
  // the shader has it. -> Float32Array, [x, y, z, landed 0..1] of butterfly i at time index k at (i * n + k) * 4.
  if (window.BG) window.BG.butterflyTrack = async (t0, dt, count) => {
    const { device } = ctx, n = Math.ceil(count / 16) * 16, NB = 40;
    const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, buffer: {} }] });
    const pipe = device.createRenderPipeline({
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bgl] }),
      vertex: { module, entryPoint: 'vsTrack' }, fragment: { module, entryPoint: 'fsTrack', targets: [{ format: 'rgba32float' }] },
    });
    const u = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
    device.queue.writeBuffer(u, 0, new Float32Array([t0, dt, 0, 0]));
    const tex = device.createTexture({ size: [n, NB], format: 'rgba32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const rb = device.createBuffer({ size: n * 16 * NB, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView(), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(pipe); pass.setBindGroup(0, ctx.bg0);
    pass.setBindGroup(1, device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: u } }] }));
    pass.draw(3); pass.end();
    enc.copyTextureToBuffer({ texture: tex }, { buffer: rb, bytesPerRow: n * 16 }, [n, NB]);
    device.queue.submit([enc.finish()]);
    await rb.mapAsync(GPUMapMode.READ);
    const out = new Float32Array(rb.getMappedRange()).slice();
    rb.unmap(); rb.destroy(); tex.destroy(); u.destroy();
    return out;
  };
  return {
    name: 'fauna',
    draw(pass) {
      pass.setPipeline(wing); pass.draw(120, 80);          // 40 butterflies x 2 wing pairs
      pass.setPipeline(tube);
      pass.draw(960, 40); pass.draw(960, 40, 0, 1024);     // butterfly bodies + their fur halo (instance + 1024)
      pass.draw(600, 120, 0, 40); pass.draw(600, 120, 0, 1064); // bees + fur
      pass.draw(768, 8, 0, 160);                           // dragonflies
      pass.draw(192, 80, 0, 168);                          // two antennae per butterfly
      pass.setPipeline(bird); pass.draw(390, 22);          // 16 kites + 6 swallows
    },
    drawTransparent(pass) {
      pass.setPipeline(glass); pass.draw(6, 400);          // 8 dragonflies x 4 wings x 5 ghosts, 120 x 2 bee wing fans
      pass.setPipeline(gnat); pass.draw(6, 1200);
    },
  };
}
