// Ground mesh + material (replaces core/terrain.js). Three nested grids: 0.5 m to +-64 m (texel for texel with the
// height map), 1 m to +-128 m, 4 m to the edge of the height map (cut to a disc: the backdrop's polar mesh takes over). Each finer level morphs onto the lattice of the next
// one along its rim, so the levels meet without steps or cracks. Vertices carry (x, z, next step, morph start).
import { bufferFrom } from './core/gpu.js';
import { rockData } from './rocks.js';
import { createLand } from './backdrop.js';
import { ground } from '@shaders';

function grid(half, step, hole, next, morph, V, I, rmax = 1e9) {
  const n = Math.round(2 * half / step), base = V.length / 4;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) V.push(i * step - half, j * step - half, next, morph);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = (i + 0.5) * step - half, cz = (j + 0.5) * step - half;
    if (Math.max(Math.abs(cx), Math.abs(cz)) < hole || Math.hypot(cx, cz) > rmax) continue;
    const a = base + j * (n + 1) + i, c = a + n + 1;
    I.push(a, c, a + 1, a + 1, c, c + 1);
  }
}

export async function createGround(ctx) {
  const { device } = ctx, V = [], I = [];
  grid(64, 0.5, 0, 1, 62, V, I);
  grid(128, 1, 63, 4, 120, V, I);
  grid(256, 4, 124, 1, 1e9, V, I, 250);   // the backdrop's polar mesh continues from r = 236
  const vb = bufferFrom(device, new Float32Array(V), GPUBufferUsage.VERTEX);
  const ib = bufferFrom(device, new Uint32Array(I), GPUBufferUsage.INDEX);
  const count = I.length;
  // boulder footprints for contact shading; p = (count, distance where the near thatch starts / has become the far grass colour)
  const rk = rockData(ctx), U = new Float32Array(4 + 32 * 4), lod = ctx.groundLod || [8, 32];
  let nb = 0;
  for (let i = 0; i < rk.n; i++) if (rk.F[i * 8 + 7]) U.set(rk.F.subarray(i * 8, i * 8 + 8), 4 + 8 * nb++);   // the boulders proper
  U.set([nb, lod[0], lod[1], 0]);
  const land = createLand(ctx);
  const layout = device.createBindGroupLayout({ entries: [
    { binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} },
    { binding: 1, visibility: GPUShaderStage.FRAGMENT, buffer: {} }] });
  const bg = device.createBindGroup({ layout, entries: [
    { binding: 0, resource: land.view }, { binding: 1, resource: { buffer: bufferFrom(device, U, GPUBufferUsage.UNIFORM) } }] });
  const pipeline = await ctx.mainPipeline({
    label: 'ground', code: ground, cull: 'back', layouts: [layout],
    buffers: [{ arrayStride: 16, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }],
  });
  return {
    name: 'ground',
    order: 90,   // after vegetation, so most of it is rejected by the depth test
    draw(pass) {
      pass.setPipeline(pipeline); pass.setBindGroup(1, bg); pass.setVertexBuffer(0, vb); pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(count);
    },
  };
}
