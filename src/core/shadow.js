// Static sun shadows. The sun never moves, so:
//  1. a 4096^2 depth map of the oak + rocks (rest pose, no wind) is rendered once at start-up;
//  2. a soft, contact-hardening ground shadow texture is baked from it (PCSS, many taps, init only).
// Per-frame cost: zero passes; receivers do 1-2 bilinear fetches (ground) or 3x3 PCF (tree/rocks).
import { shader, genMips } from './gpu.js';
import { lookAt, ortho, mul } from './math.js';
import { SUN_DIR } from './world.js';
import { gshadow_bake } from '@shaders';

const TU = GPUTextureUsage;
export const SHADOW_N = 4096, SHADOW_FORMAT = 'depth32float';
const HALF = 24, DEPTH_NEAR = 1, DEPTH_FAR = 221;          // ortho box: 48 m across, centred on the oak
const GS_W = 4096, GS_H = 2048, GS_LEN = 96, GS_WIDTH = 48; // ground shadow region, long axis along the shadow

export function createShadows(ctx) {
  const { device } = ctx;
  const tex = device.createTexture({ size: [SHADOW_N, SHADOW_N], format: SHADOW_FORMAT, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  const gtex = device.createTexture({ size: [GS_W, GS_H], format: 'rgba8unorm', mipLevelCount: 7, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  ctx.tex.shadow = tex; ctx.tex.gshadow = gtex;

  // light matrices
  const V = new Float32Array(16), P = new Float32Array(16), VP = new Float32Array(16);
  const cx = 0, cy = 11, cz = 0, D = 110;
  lookAt(V, cx + SUN_DIR[0] * D, cy + SUN_DIR[1] * D, cz + SUN_DIR[2] * D, cx, cy, cz, 0, 1, 0);
  ortho(P, -HALF, HALF, -HALF, HALF, DEPTH_NEAR, DEPTH_FAR);
  mul(VP, P, V);
  ctx.shadowVP = VP;
  // ground shadow region: starts 20 m sunward of the trunk and runs 76 m down-sun
  const al = Math.hypot(SUN_DIR[0], SUN_DIR[2]), ax = -SUN_DIR[0] / al, az = -SUN_DIR[2] / al;
  const gcx = ax * (GS_LEN / 2 - 20), gcz = az * (GS_LEN / 2 - 20);
  ctx.gshadowParams = [gcx, gcz, 1 / GS_LEN, 1 / GS_WIDTH];

  const passDesc = { colorAttachments: [], depthStencilAttachment: { view: tex.createView(), depthClearValue: 1, depthLoadOp: 'clear', depthStoreOp: 'store' } };

  return {
    // Render the static shadow map from every module's drawShadow(pass), then bake the ground shadow.
    async render(modules) {
      let enc = device.createCommandEncoder();
      const pass = enc.beginRenderPass(passDesc);
      pass.setBindGroup(0, ctx.bg0Shadow);
      for (const m of modules) if (m.drawShadow) m.drawShadow(pass, ctx);
      pass.end();
      device.queue.submit([enc.finish()]);

      const m = shader(device, gshadow_bake, 'gshadow_bake');
      const p = await device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m, entryPoint: 'vsFSQ' }, fragment: { module: m, entryPoint: 'fs', targets: [{ format: 'rgba8unorm' }] } });
      const u = new Float32Array(28);
      u.set(VP, 0);
      u.set([gcx, gcz, GS_LEN, GS_WIDTH, ax, az, DEPTH_FAR - DEPTH_NEAR, HALF * 2, 0.0105, SHADOW_N, GS_W, GS_H], 16);
      const ub = device.createBuffer({ size: u.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(ub, 0, u);
      const bg = device.createBindGroup({ layout: p.getBindGroupLayout(0), entries: [
        { binding: 0, resource: { buffer: ub } }, { binding: 1, resource: tex.createView() }, { binding: 2, resource: ctx.sampCompare },
        { binding: 3, resource: ctx.tex.height.createView() }, { binding: 4, resource: ctx.sampClamp }] });
      const view = gtex.createView({ baseMipLevel: 0, mipLevelCount: 1 });
      // split into bands so no single submit runs long on slow GPUs
      const BANDS = 8;
      for (let i = 0; i < BANDS; i++) {
        enc = device.createCommandEncoder();
        const bp = enc.beginRenderPass({ colorAttachments: [{ view, loadOp: i ? 'load' : 'clear', clearValue: [1, 0, 0, 1], storeOp: 'store' }] });
        bp.setPipeline(p); bp.setBindGroup(0, bg);
        bp.setScissorRect(0, i * GS_H / BANDS, GS_W, GS_H / BANDS);
        bp.draw(3); bp.end();
        device.queue.submit([enc.finish()]);
        await device.queue.onSubmittedWorkDone();
      }
      genMips(device, gtex);
    },
  };
}
