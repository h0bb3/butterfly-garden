// Perch map: for every 2 m flower cell, the nearest flower a butterfly can land on (shaders/perch_bake.wgsl).
// Baked once at start-up, with the same placement code that draws the flowers (shaders/flora.inc.wgsl).
// `bg0` is a bind group 0 without the map (the bake does not read it); the result becomes its binding 12.
import { shader } from './gpu.js';
import { perch_bake } from '@shaders';

const NC = 176;     // keep in sync with flora.inc.wgsl

export function createPerchMap(ctx, bg0) {
  const { device } = ctx, TU = GPUTextureUsage;
  const mod = shader(device, perch_bake, 'perch_bake');
  const tex = () => device.createTexture({ size: [NC, NC], format: 'rgba8unorm', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  const slots = tex(), map = tex();
  const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] });
  const pipe = (fs, layouts) => device.createRenderPipeline({
    layout: device.createPipelineLayout({ bindGroupLayouts: layouts }),
    vertex: { module: mod, entryPoint: 'vs' }, fragment: { module: mod, entryPoint: fs, targets: [{ format: 'rgba8unorm' }] },
  });
  const enc = device.createCommandEncoder();
  const run = (p, dst, bg) => {
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: dst.createView(), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(p); pass.setBindGroup(0, bg0); if (bg) pass.setBindGroup(1, bg);
    pass.draw(3); pass.end();
  };
  run(pipe('fsSlot', [ctx.bgl0]), slots);
  run(pipe('fsNear', [ctx.bgl0, bgl]), map, device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: slots.createView() }] }));
  device.queue.submit([enc.finish()]);
  return map;
}
