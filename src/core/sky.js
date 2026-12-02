// Atmosphere bake (static sun), sky draw, and the textures the clouds module renders into.
import { shader } from './gpu.js';
import { SUN_DIR } from './world.js';
import { sky_bake, sky } from '@shaders';

const TU = GPUTextureUsage;
// Solar irradiance scale at the top of the atmosphere and haze amount (Mie multiplier). Art-directed.
export const SUN_I0 = [15.5, 15.0, 14.2], MIE = 2.2, SUN_TINT = [1.1, 0.95, 0.76];
export const DOME_N = 2048, CLOUD_SHADOW_N = 256;

// Sun transmittance to the ground, mirrored from sky_bake.wgsl (CPU needs sunColor for the globals).
function sunTransmittance() {
  const RG = 6360, RT = 6460, BR = [5.802e-3, 13.558e-3, 33.1e-3], BME = 4.44e-3, BO = [0.65e-3, 1.881e-3, 0.085e-3];
  const oy = RG + 0.25, b = oy * SUN_DIR[1], tm = -b + Math.sqrt(b * b - (oy * oy - RT * RT));
  let odR = 0, odM = 0, odO = 0;
  for (let i = 0; i < 256; i++) {
    const u = (i + 0.5) / 256, t = tm * u * u, dt = 2 * tm * u / 256;
    const h = Math.hypot(SUN_DIR[0] * t, oy + SUN_DIR[1] * t, SUN_DIR[2] * t) - RG;
    odR += Math.exp(-h / 8) * dt; odM += Math.exp(-h / 1.2) * MIE * dt; odO += Math.max(0, 1 - Math.abs(h - 25) / 15) * dt;
  }
  return [0, 1, 2].map(c => Math.exp(-(BR[c] * odR + BME * odM + BO[c] * odO)));
}

export function createSky(ctx) {
  const { device } = ctx;
  const T = sunTransmittance();
  // direct sunlight at the ground (irradiance / PI), nudged warm for the golden-afternoon look
  ctx.sunColor = [SUN_I0[0] * T[0] / Math.PI * SUN_TINT[0], SUN_I0[1] * T[1] / Math.PI * SUN_TINT[1], SUN_I0[2] * T[2] / Math.PI * SUN_TINT[2]];
  if (DEV) console.log('sunColor ' + ctx.sunColor.map(v => v.toFixed(3)));

  const pre = `const SUN = vec3f(${SUN_DIR.map(v => v.toFixed(6)).join(',')});\nconst I0 = vec3f(${SUN_I0.join(',')});\nconst MIE = ${MIE.toFixed(3)};\n`;
  const m = shader(device, pre + sky_bake, 'sky_bake');
  const mk = (w, h) => device.createTexture({ size: [w, h], format: 'rgba16float', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  const msTex = mk(32, 1), skyTex = mk(512, 256), irrTex = mk(32, 16);
  const samp = device.createSampler({ minFilter: 'linear', magFilter: 'linear', addressModeU: 'repeat' });
  const enc = device.createCommandEncoder();
  const bake = (fs, dst, src) => {
    const p = device.createRenderPipeline({ layout: 'auto', vertex: { module: m, entryPoint: 'vsFSQ' }, fragment: { module: m, entryPoint: fs, targets: [{ format: 'rgba16float' }] } });
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: dst.createView(), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(p);
    if (src) pass.setBindGroup(0, device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [{ binding: 0, resource: src.createView() }, { binding: 1, resource: samp }] }));
    pass.draw(3); pass.end();
  };
  bake('fsMS', msTex, null);
  bake('fsSky', skyTex, msTex);
  bake('fsIrr', irrTex, skyTex);

  // Cloud dome + cloud shadow map: owned here, filled by the clouds module (compute or render).
  const dome = device.createTexture({ size: [DOME_N, DOME_N], format: 'rgba16float', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT | TU.COPY_DST });
  const cloudShadow = device.createTexture({ size: [CLOUD_SHADOW_N, CLOUD_SHADOW_N], format: 'rgba8unorm', usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT | TU.COPY_DST });
  enc.beginRenderPass({ colorAttachments: [{ view: dome.createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] }).end();
  enc.beginRenderPass({ colorAttachments: [{ view: cloudShadow.createView(), clearValue: [1, 1, 1, 1], loadOp: 'clear', storeOp: 'store' }] }).end();
  device.queue.submit([enc.finish()]);

  ctx.tex.sky = skyTex; ctx.tex.irr = irrTex; ctx.tex.dome = dome; ctx.tex.cloudShadow = cloudShadow;

  let pipeline, bg;
  return {
    async init() { // needs ctx.bgl0 (created after the sky textures exist)
      const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] });
      pipeline = await ctx.mainPipeline({ label: 'sky', code: sky, vs: 'vsFSQ', layouts: [bgl], depthWrite: false, depthCompare: 'greater-equal' });
      bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: dome.createView() }] });
    },
    drawSky(pass) { pass.setPipeline(pipeline); pass.setBindGroup(1, bg); pass.draw(3); },
  };
}
