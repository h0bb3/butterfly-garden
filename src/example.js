// EXAMPLE MODULE (template + shadow test, not part of the final scene): a trunk-like cylinder and a blob of leaf cards.
// Shows the module contract: static buffers at init, pipelines via ctx.mainPipeline/ctx.shadowPipeline, no per-frame allocation.
import { bufferFrom } from './core/gpu.js';
import { example } from '@shaders';

export async function createExample(ctx) {
  const { device } = ctx;
  // --- trunk: cylinder as position+normal triangles ---
  const V = [], seg = 24, R = 1.1, H = 7;
  for (let i = 0; i < seg; i++) {
    const a0 = i / seg * 6.2831853, a1 = (i + 1) / seg * 6.2831853;
    const c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
    const q = [[c0, 0, s0], [c1, H, s1], [c1, 0, s1], [c0, 0, s0], [c0, H, s0], [c1, H, s1]];
    for (const [c, y, s] of q) V.push(c * R, y, s * R, c, 0, s);
  }
  const vb = bufferFrom(device, new Float32Array(V), GPUBufferUsage.VERTEX);
  const meshVerts = V.length / 6;
  // --- leaves: instance = xyz + seed ---
  const N = 9000, I = new Float32Array(N * 4);
  let s = 12345; const rand = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let i = 0; i < N; i++) {
    let x, y, z;
    do { x = rand() * 2 - 1; y = rand() * 2 - 1; z = rand() * 2 - 1; } while (x * x + y * y + z * z > 1);
    I[i * 4] = x * 8.5; I[i * 4 + 1] = 11 + y * 5; I[i * 4 + 2] = z * 8.5; I[i * 4 + 3] = i;
  }
  const ib = bufferFrom(device, I, GPUBufferUsage.VERTEX);

  const meshLayout = [{ arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }] }];
  const leafLayout = [{ arrayStride: 16, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }] }];
  const [pMesh, pLeaf, sMesh, sLeaf] = await Promise.all([
    ctx.mainPipeline({ label: 'ex-mesh', code: example, vs: 'vsMesh', fs: 'fsMesh', buffers: meshLayout, cull: 'back' }),
    ctx.mainPipeline({ label: 'ex-leaf', code: example, vs: 'vsLeaf', fs: 'fsLeaf', buffers: leafLayout, topology: 'triangle-strip', a2c: true }),
    ctx.shadowPipeline({ label: 'ex-mesh-shadow', code: example, vs: 'vsMesh', buffers: meshLayout }),
    ctx.shadowPipeline({ label: 'ex-leaf-shadow', code: example, vs: 'vsLeaf', fs: 'fsLeafShadow', buffers: leafLayout, topology: 'triangle-strip' }),
  ]);
  const drawAll = (pass, pm, pl) => {
    pass.setPipeline(pm); pass.setVertexBuffer(0, vb); pass.draw(meshVerts);
    pass.setPipeline(pl); pass.setVertexBuffer(0, ib); pass.draw(4, N);
  };
  return {
    name: 'example',
    draw(pass) { drawAll(pass, pMesh, pLeaf); },
    drawShadow(pass) { drawAll(pass, sMesh, sLeaf); },
  };
}
