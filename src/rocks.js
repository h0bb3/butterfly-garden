// Weathered boulders near the oak: displaced icospheres with fracture facets, generated on the CPU at init and baked
// into world space. Nested LODs (a coarser level reuses the first vertices of the fine one, so switching never pops).
import { bufferFrom } from './core/gpu.js';
import { rocks } from '@shaders';

// Icosphere with nested levels: level L uses the first cnt[L] vertices of P and the index list tri[L].
export function ico(levels) {
  const t = (1 + 5 ** 0.5) / 2, P = [];
  const put = (x, y, z) => { const l = Math.hypot(x, y, z); P.push(x / l, y / l, z / l); return P.length / 3 - 1; };
  const A = [-1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, 0, 0, -1, t, 0, 1, t, 0, -1, -t, 0, 1, -t, t, 0, -1, t, 0, 1, -t, 0, -1, -t, 0, 1];
  for (let i = 0; i < 36; i += 3) put(A[i], A[i + 1], A[i + 2]);
  let F = [...'0b505101707a0ab1595b4ba2a7671839434232636838949524b62a867981'].map(c => parseInt(c, 36));
  const tri = [F], cnt = [12];
  for (let l = 0; l < levels; l++) {
    const m = new Map(), N = [];
    const mid = (a, b) => {
      const k = a < b ? a * 65536 + b : b * 65536 + a;
      let i = m.get(k);
      if (i === undefined) m.set(k, i = put(P[a * 3] + P[b * 3], P[a * 3 + 1] + P[b * 3 + 1], P[a * 3 + 2] + P[b * 3 + 2]));
      return i;
    };
    for (let i = 0; i < F.length; i += 3) {
      const a = F[i], b = F[i + 1], c = F[i + 2], ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      N.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
    }
    tri.push(F = N); cnt.push(P.length / 3);
  }
  return { P, tri, cnt };
}

// ---- value noise (init only) ----
const h3 = (x, y, z, s) => {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177) ^ Math.imul(s, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
};
export function vnoise(x, y, z, s) {
  const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z);
  let fx = x - ix, fy = y - iy, fz = z - iz;
  fx *= fx * (3 - 2 * fx); fy *= fy * (3 - 2 * fy); fz *= fz * (3 - 2 * fz);
  const L = (a, b, t) => a + (b - a) * t;
  return L(L(L(h3(ix, iy, iz, s), h3(ix + 1, iy, iz, s), fx), L(h3(ix, iy + 1, iz, s), h3(ix + 1, iy + 1, iz, s), fx), fy),
    L(L(h3(ix, iy, iz + 1, s), h3(ix + 1, iy, iz + 1, s), fx), L(h3(ix, iy + 1, iz + 1, s), h3(ix + 1, iy + 1, iz + 1, s), fx), fy), fz);
}
function fbm(x, y, z, o, s) {
  let a = 0.5, f = 1, v = 0, n = 0;
  for (let i = 0; i < o; i++) { v += a * vnoise(x * f + i * 7.1, y * f - i * 3.3, z * f + i * 5.7, s + i); n += a; a *= 0.5; f *= 2.07; }
  return v / n;
}
const smin = (a, b, k) => { const h = Math.max(k - Math.abs(a - b), 0) / k; return Math.min(a, b) - h * h * k * 0.25; };

// All rock geometry, memoised on ctx (the ground module needs the footprints for contact shading).
//   V: vertices (pos3, normal3, cavity, height above terrain), I: indices, R: per rock [first, count, firstLo, countLo],
//   B: bounding spheres (x, y, z, r), F: footprint ellipses (cx, cz, 1/a, 1/b, cos, sin, top, 1 = boulder / 0 = small stone)
export function rockData(ctx) {
  if (ctx._rocks) return ctx._rocks;
  const S = ico(6), hAt = ctx.heightAt, list = [];
  for (const [x, z, R, seed] of ctx.rocks) {
    list.push([x, z, R, seed, R > 1 ? 6 : R > 0.52 ? 5 : 4, 0.1, 1]);
    if (R < 0.6) continue;
    // smaller stones nestled against the boulder (inside its camera keep-out sphere), and low cobbles a little further out
    for (let k = 0, n = R > 1 ? 3 : 2; k < n; k++) {
      const a = h3(seed, k, 1, 5) * 6.2832, r = R * (0.13 + 0.08 * h3(seed, k, 2, 5));
      list.push([x + Math.cos(a) * R * 0.93, z + Math.sin(a) * R * 0.93, r, seed * 16 + k, 3, 0.2, 1.15]);
    }
    const a = h3(seed, 9, 1, 5) * 6.2832, d = R * (1.3 + 0.35 * h3(seed, 9, 3, 5));
    list.push([x + Math.cos(a) * d, z + Math.sin(a) * d, 0.11 + 0.06 * h3(seed, 9, 2, 5), seed * 16 + 9, 2, -0.12, 0.8]);
  }
  let nv = 0, ni = 0;
  for (const r of list) { nv += S.cnt[r[4]]; ni += S.tri[r[4]].length + S.tri[Math.max(r[4] - 2, 1)].length; }
  const V = new Float32Array(nv * 8), I = new Uint32Array(ni), n = list.length;
  const R = new Int32Array(n * 4), B = new Float32Array(n * 4), F = new Float32Array(n * 8);
  let vo = 0, io = 0;
  list.forEach(([x, z, rad, seed, lvl, sink, squash], q) => {
    let s = seed * 7919 + 13;
    const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
    const PL = [];
    for (let i = 7 + (rnd() * 4 | 0); i--;) {          // fracture planes: steep sides and slanted tops
      const a = rnd() * 6.2832, y = rnd() * 1.3 - 0.3, l = Math.hypot(1, y);
      PL.push(Math.cos(a) / l, y / l, Math.sin(a) / l, 0.45 + 0.4 * rnd());
    }
    const sx = 0.86 + 0.14 * rnd(), sy = squash * (0.62 + 0.3 * rnd()), sz = 0.7 + 0.22 * rnd(), yaw = rnd() * 6.2832;
    const cy = Math.cos(yaw), sn = Math.sin(yaw), ox = rnd() * 50, oy = rnd() * 50, y0 = hAt(x, z) + rad * sink;
    const cnt = S.cnt[lvl], P = S.P;
    let mx = 0, mz = 0, sxx = 0, szz = 0, sxz = 0, m = 0, top = 0;
    for (let i = 0; i < cnt; i++) {
      const dx = P[i * 3], dy = P[i * 3 + 1], dz = P[i * 3 + 2];
      let r = 1 + 0.36 * (fbm(dx * 1.2 + ox, dy * 1.2 + oy, dz * 1.2, 3, seed) - 0.5);
      for (let k = 0; k < PL.length; k += 4) { const c = dx * PL[k] + dy * PL[k + 1] + dz * PL[k + 2]; if (c > 0.05) r = smin(r, PL[k + 3] / c, 0.06); }
      const px = dx * r, py = dy * r, pz = dz * r;
      const det = fbm(px * 3.3 + ox, py * 3.3, pz * 3.3 + oy, 4, seed + 1) - 0.5;
      const fis = Math.max(0, 1 - Math.abs(fbm(px * 1.7, py * 1.7 + ox, pz * 1.7 + oy, 3, seed + 2) - 0.5) * 14);   // fissures along a noise iso-surface
      const bed = py * 5.5 + det * 2.5, f = bed - Math.floor(bed);                                                   // bedding ledges
      r += det * 0.085 - fis * fis * 0.045 + 0.022 * (Math.min(f * 5, 1) - 0.5) + 0.03 * (fbm(px * 8.1, py * 8.1 + oy, pz * 8.1 + ox, 2, seed + 3) - 0.5);
      const lx = dx * r * sx * rad, lz = dz * r * sz * rad, o = (vo + i) * 8;
      const wx = V[o] = x + lx * cy + lz * sn, wy = V[o + 1] = y0 + dy * r * sy * rad, wz = V[o + 2] = z - lx * sn + lz * cy;
      V[o + 6] = Math.min(1, Math.max(0, 0.5 + det * 2.2 - fis * 0.6));
      const ha = V[o + 7] = wy - hAt(wx, wz);
      if (ha > top) top = ha;
      if (Math.abs(ha) < 0.1 * rad + 0.03) { mx += wx; mz += wz; sxx += wx * wx; szz += wz * wz; sxz += wx * wz; m++; }
    }
    // smooth normals from the finest level
    const T = S.tri[lvl], lo = S.tri[Math.max(lvl - 2, 1)];
    for (let i = 0; i < T.length; i += 3) {
      const a = (vo + T[i]) * 8, b = (vo + T[i + 1]) * 8, c = (vo + T[i + 2]) * 8;
      const ux = V[b] - V[a], uy = V[b + 1] - V[a + 1], uz = V[b + 2] - V[a + 2], vx = V[c] - V[a], vy = V[c + 1] - V[a + 1], vz = V[c + 2] - V[a + 2];
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const k of [a, b, c]) { V[k + 3] += nx; V[k + 4] += ny; V[k + 5] += nz; }
      I[io + i] = vo + T[i]; I[io + i + 1] = vo + T[i + 1]; I[io + i + 2] = vo + T[i + 2];
    }
    for (let i = 0; i < lo.length; i++) I[io + T.length + i] = vo + lo[i];
    R.set([io, T.length, io + T.length, lo.length], q * 4);
    B.set([x, y0, z, rad * 1.25], q * 4);
    // footprint ellipse where the rock meets the soil
    mx /= m; mz /= m; sxx = sxx / m - mx * mx; szz = szz / m - mz * mz; sxz = sxz / m - mx * mz;
    const th = 0.5 * Math.atan2(2 * sxz, sxx - szz), mean = (sxx + szz) / 2, dev = Math.hypot((sxx - szz) / 2, sxz);
    F.set([mx, mz, 1 / Math.sqrt(2 * (mean + dev)), 1 / Math.sqrt(2 * Math.max(mean - dev, 1e-4)), Math.cos(th), Math.sin(th), top, lvl > 3 ? 1 : 0], q * 8);
    vo += cnt; io += T.length + lo.length;
  });
  if (DEV) console.log(`rocks: ${n} stones, ${nv} vertices, ${ni / 3} triangles (both LODs)`);
  return ctx._rocks = { V, I, R, B, F, n };
}

export async function createRocks(ctx) {
  const { device } = ctx, D = rockData(ctx), { R, B, n } = D;
  const vb = bufferFrom(device, D.V, GPUBufferUsage.VERTEX), ib = bufferFrom(device, D.I, GPUBufferUsage.INDEX);
  const buffers = [{ arrayStride: 32, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'float32x3' }, { shaderLocation: 2, offset: 24, format: 'float32x2' }] }];
  const [pipe, shadow] = await Promise.all([
    ctx.mainPipeline({ label: 'rocks', code: rocks, buffers, cull: 'back' }),
    ctx.shadowPipeline({ label: 'rocks-shadow', code: rocks, vs: 'vs', buffers }),
  ]);
  const DR = new Int32Array(n * 2), P = ctx.planes, C = ctx.camPos;
  return {
    name: 'rocks',
    order: 40,
    update() {                                   // frustum culling + LOD (integers for draw())
      for (let i = 0; i < n; i++) {
        const x = B[i * 4], y = B[i * 4 + 1], z = B[i * 4 + 2], r = B[i * 4 + 3];
        let vis = 1;
        for (let k = 0; k < 20; k += 4) if (P[k] * x + P[k + 1] * y + P[k + 2] * z + P[k + 3] < -r) vis = 0;
        const dx = x - C[0], dy = y - C[1], dz = z - C[2], lo = dx * dx + dy * dy + dz * dz > r * r * 1600 ? 2 : 0;
        DR[i * 2] = vis ? R[i * 4 + 1 + lo] : 0; DR[i * 2 + 1] = R[i * 4 + lo];
      }
    },
    draw(pass) {
      pass.setPipeline(pipe); pass.setVertexBuffer(0, vb); pass.setIndexBuffer(ib, 'uint32');
      for (let i = 0; i < n; i++) if (DR[i * 2]) pass.drawIndexed(DR[i * 2], 1, DR[i * 2 + 1]);
    },
    drawShadow(pass) {
      pass.setPipeline(shadow); pass.setVertexBuffer(0, vb); pass.setIndexBuffer(ib, 'uint32');
      for (let i = 0; i < n; i++) pass.drawIndexed(R[i * 4 + 1], 1, R[i * 4]);
    },
  };
}
