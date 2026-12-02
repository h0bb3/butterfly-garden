// Terrain mesh: a fine 0.5 m grid over the inner meadow (matches the height map texel for texel) and a coarse
// 4 m ring out to the edge of the height map. Vertices carry only (x, z, drop); height comes from the height map.
import { bufferFrom } from './gpu.js';
import { terrain } from '@shaders';

function grid(x0, x1, step, holeHalf, drop, V, I) {
  const n = Math.round((x1 - x0) / step), base = V.length / 3;
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) V.push(x0 + i * step, x0 + j * step, drop);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const cx = x0 + (i + 0.5) * step, cz = x0 + (j + 0.5) * step;
    if (Math.max(Math.abs(cx), Math.abs(cz)) < holeHalf) continue;
    const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    I.push(a, c, b, b, c, d);
  }
}

export async function createTerrain(ctx) {
  const { device } = ctx;
  const V = [], I = [];
  grid(-64, 64, 0.5, 0, 0, V, I);
  grid(-256, 256, 4, 60, 0.04, V, I);   // overlaps the fine grid by 4 m, sunk 4 cm to hide the seam
  const vb = bufferFrom(device, new Float32Array(V), GPUBufferUsage.VERTEX);
  const ib = bufferFrom(device, new Uint32Array(I), GPUBufferUsage.INDEX);
  const count = I.length;
  const pipeline = await ctx.mainPipeline({
    label: 'terrain', code: terrain, cull: 'back',
    buffers: [{ arrayStride: 12, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }] }],
  });
  return {
    name: 'terrain',
    order: 90, // drawn after vegetation so most of it is rejected by the depth test
    draw(pass) {
      pass.setPipeline(pipeline); pass.setVertexBuffer(0, vb); pass.setIndexBuffer(ib, 'uint32');
      pass.drawIndexed(count);
    },
  };
}
