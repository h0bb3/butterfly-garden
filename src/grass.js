// GRASS: the meadow. Blades are generated in the vertex shader from instance_index alone (see grass.wgsl); the CPU only
// culls a 3-level tile hierarchy (2 m tiles, 8 m and 32 m groups) and picks blade count + segment count per draw.
import { shader } from './core/gpu.js';
import { grass } from '@shaders';

const NT = 176, HALF = 176, DFULL2 = 81, MAXD = 512;
const SPLIT2 = 48 * 48, SPLIT1 = 12 * 12;   // a 32 m / 8 m group nearer than this is drawn as its 16 children
// LOD buckets in draw order (near to far): [group level, segments, morph distance]
const LODS = [[0, 16, 1.5], [0, 8, 5], [0, 4, 20], [1, 4, 20], [1, 2, 60], [2, 2, 60], [1, 1, 1e9], [2, 1, 1e9]];
// bucket for (level, distance class 0..4 = 16 / 8 / 4 / 2 / 1 segments)
const BUCKET = new Int32Array([0, 1, 2, 2, 2, 3, 3, 3, 4, 6, 5, 5, 5, 5, 7]);

export async function createGrass(ctx) {
  const mod = shader(ctx.device, grass, 'grass');
  const [shell, ...pipes] = await Promise.all([
    ctx.mainPipeline({ label: 'grass-shell', module: mod, vs: 'vsShell', fs: 'fsShell', a2c: true }),
    ...LODS.map(([LVL, NSEG, MORPH]) => ctx.mainPipeline({ label: 'grass' + LVL + '-' + NSEG, module: mod, topology: 'triangle-strip', a2c: true, constants: { LVL, NSEG, MORPH } })),
  ]);
  const NV = new Int32Array(LODS.map(l => l[1] * 2 + 2));

  // Height bounds [y0, y1] per node of the hierarchy (y0 > y1: nothing grows there).
  const NS = [NT, NT / 4, NT / 16], SZ = [2, 8, 32];
  const B = NS.map(n => new Float32Array(n * n * 2).fill(1e9));
  for (const b of B) for (let i = 1; i < b.length; i += 2) b[i] = -1e9;
  for (let z = 0; z < NT; z++) for (let x = 0; x < NT; x++) {
    const x0 = x * 2 - HALF, z0 = z * 2 - HALF;
    if (Math.hypot(Math.max(Math.abs(x0 + 1) - 1, 0), Math.max(Math.abs(z0 + 1) - 1, 0)) > 176) continue;
    let lo = 1e9, hi = -1e9;
    for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { const h = ctx.heightAt(x0 + i * 0.5, z0 + j * 0.5); lo = Math.min(lo, h); hi = Math.max(hi, h); }
    for (let l = 0; l < 3; l++) {
      const b = B[l], k = ((z >> 2 * l) * NS[l] + (x >> 2 * l)) * 2;
      b[k] = Math.min(b[k], lo - 0.1); b[k + 1] = Math.max(b[k + 1], hi + 1.9);
    }
  }
  // 32 m groups are visited in order of distance from the camera's group (front to back)
  const ord = [];
  for (let z = -10; z <= 10; z++) for (let x = -10; x <= 10; x++) ord.push([x, z]);
  const ORD = new Int8Array(ord.sort((a, b) => a[0] * a[0] + a[1] * a[1] - b[0] * b[0] - b[1] * b[1]).flat());

  const P = ctx.planes, cam = ctx.camPos;
  const cnt = new Int32Array(LODS.length), list = new Int32Array(LODS.length * MAXD * 2);
  const F = new Float64Array(1);   // squared distance to the node tested last

  // Frustum + distance test of node (gx, gz) at level lv. Integer arguments only (floats would be boxed).
  function test(lv, gx, gz) {
    const n = NS[lv], b = B[lv], i = (gz * n + gx) * 2, y0 = b[i], y1 = b[i + 1];
    if (y0 > y1) return 0;
    const s = SZ[lv], x0 = gx * s - HALF - 1.5, x1 = x0 + s + 3, z0 = gz * s - HALF - 1.5, z1 = z0 + s + 3;   // blades lean out of their tile
    for (let p = 0; p < 20; p += 4) {
      const a = P[p], e = P[p + 1], c = P[p + 2];
      if (a * (a > 0 ? x1 : x0) + e * (e > 0 ? y1 : y0) + c * (c > 0 ? z1 : z0) + P[p + 3] < 0) return 0;
    }
    const cx = cam[0], cy = cam[1], cz = cam[2];
    const dx = cx < x0 ? x0 - cx : cx > x1 ? cx - x1 : 0, dy = cy < y0 ? y0 - cy : cy > y1 ? cy - y1 : 0, dz = cz < z0 ? z0 - cz : cz > z1 ? cz - z1 : 0;
    F[0] = dx * dx + dy * dy + dz * dz;
    return 1;
  }
  // Queue node `id` of level lv: blade count from the nearest distance (the shader trims per blade), segments likewise.
  function emit(lv, id) {
    const d2 = F[0], b = BUCKET[lv * 5 + (d2 < 2.25 ? 0 : d2 < 25 ? 1 : d2 < 400 ? 2 : d2 < 3600 ? 3 : 4)], k = cnt[b];
    if (k === MAXD) return;
    let n = d2 > DFULL2 ? (Math.ceil(4096 * DFULL2 / d2) + 2) & ~1 : 4096;
    if (n > 4096) n = 4096;
    const o = (b * MAXD + k) * 2;
    list[o] = n << lv * 4; list[o + 1] = id << 12 + lv * 4;
    cnt[b] = k + 1;
  }

  return {
    name: 'grass',
    order: 60,   // after the big occluders (tree, rocks), before the terrain
    update() {
      cnt.fill(0);
      const cx = cam[0] + HALF, cz = cam[2] + HALF;
      const c2x = Math.min(10, Math.max(0, cx / 32 | 0)), c2z = Math.min(10, Math.max(0, cz / 32 | 0));
      for (let q = 0; q < ORD.length; q += 2) {
        const gx = c2x + ORD[q], gz = c2z + ORD[q + 1];
        if (gx < 0 || gx > 10 || gz < 0 || gz > 10 || !test(2, gx, gz)) continue;
        if (F[0] > SPLIT2) { emit(2, gz * 11 + gx); continue; }
        // children nearest the camera first
        const fx = cx > gx * 32 + 16 ? 3 : 0, fz = cz > gz * 32 + 16 ? 3 : 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
          const hx = gx * 4 + (fx ^ i), hz = gz * 4 + (fz ^ j);
          if (!test(1, hx, hz)) continue;
          if (F[0] > SPLIT1) { emit(1, hz * 44 + hx); continue; }
          const ex = cx > hx * 8 + 4 ? 3 : 0, ez = cz > hz * 8 + 4 ? 3 : 0;
          for (let v = 0; v < 4; v++) for (let u = 0; u < 4; u++) {
            const tx = hx * 4 + (ex ^ u), tz = hz * 4 + (ez ^ v);
            if (test(0, tx, tz)) emit(0, tz * NT + tx);
          }
        }
      }
    },
    draw(pass) {
      for (let b = 0; b < cnt.length; b++) {
        const n = cnt[b];
        if (!n) continue;
        pass.setPipeline(pipes[b]);
        const nv = NV[b];
        for (let i = b * MAXD * 2, e = i + n * 2; i < e; i += 2) pass.draw(nv, list[i], 0, list[i + 1]);
      }
      // the shell (meadow floor near, canopy far) goes last: most of it is hidden behind the blades
      pass.setPipeline(shell);
      pass.draw(NT * NT * 6);
      pass.draw(98304, 1, 0, 1);
    },
  };
}
