// Small WebGPU helpers shared by the core and all modules.
import { noisegen, blit } from '@shaders';

// Create a shader module and surface compile errors on the console (the capture tool prints them).
export function shader(device, code, label) {
  const m = device.createShaderModule({ code, label });
  m.getCompilationInfo().then(info => {
    for (const x of info.messages) {
      if (x.type === 'error') console.error('WGSL ' + label + ':' + x.lineNum + ':' + x.linePos + ' ' + x.message + '\n    ' + (code.split('\n')[x.lineNum - 1] || '').trim());
    }
  });
  return m;
}

const TU = GPUTextureUsage, BU = GPUBufferUsage;

// Static GPU buffer from a typed array (init time only).
export function bufferFrom(device, data, usage) {
  const b = device.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage: usage | BU.COPY_DST, mappedAtCreation: true });
  new data.constructor(b.getMappedRange(0, data.byteLength)).set(data);
  b.unmap();
  return b;
}

const blitCache = new Map();
// Fill mip levels 1..n of a filterable 2D texture by repeated bilinear downsampling (init time only).
export function genMips(device, tex) {
  let p = blitCache.get(tex.format);
  if (!p) {
    const m = shader(device, blit, 'blit');
    p = device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vsFSQ' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: tex.format }] } });
    blitCache.set(tex.format, p);
  }
  const samp = device.createSampler({ minFilter: 'linear', magFilter: 'linear' });
  const enc = device.createCommandEncoder();
  for (let l = 1; l < tex.mipLevelCount; l++) {
    const bg = device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: tex.createView({ baseMipLevel: l - 1, mipLevelCount: 1 }) }, { binding: 1, resource: samp }] });
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: tex.createView({ baseMipLevel: l, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(p); pass.setBindGroup(0, bg); pass.draw(3); pass.end();
  }
  device.queue.submit([enc.finish()]);
}

// Tiling procedural noise textures (see src/shaders/noisegen.wgsl for channel contents).
export function createNoise(device) {
  const N2 = 512, N3 = 64;
  const m = shader(device, noisegen, 'noisegen');
  const t2 = device.createTexture({ size: [N2, N2], format: 'rgba8unorm', mipLevelCount: 10, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
  const t3 = device.createTexture({ size: [N3, N3, N3], dimension: '3d', format: 'rgba8unorm', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });
  const p2 = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'gen2' } });
  const p3 = device.createComputePipeline({ layout: 'auto', compute: { module: m, entryPoint: 'gen3' } });
  const enc = device.createCommandEncoder();
  const c = enc.beginComputePass();
  c.setPipeline(p2);
  c.setBindGroup(0, device.createBindGroup({ layout: p2.getBindGroupLayout(0), entries: [{ binding: 0, resource: t2.createView({ baseMipLevel: 0, mipLevelCount: 1 }) }] }));
  c.dispatchWorkgroups(N2 / 8, N2 / 8);
  c.setPipeline(p3);
  c.setBindGroup(0, device.createBindGroup({ layout: p3.getBindGroupLayout(0), entries: [{ binding: 1, resource: t3.createView() }] }));
  c.dispatchWorkgroups(N3 / 4, N3 / 4, N3 / 4);
  c.end();
  device.queue.submit([enc.finish()]);
  genMips(device, t2);
  return { noise2: t2, noise3: t3 };
}
