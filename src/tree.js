// THE HERO OAK. Everything is grown on the CPU at init from a seeded RNG:
//   * skeleton: guided recursive growth (art-directed limbs, light competition in an occupancy grid, crown envelope);
//   * wood: generalized cylinders; the trunk is the radial height field of the SMOOTH UNION of the trunk body with the
//     starts of every root and limb, so buttresses and branch collars blend into it without tube intersections;
//   * roots: tubes that snake over the terrain, dive, fork and steer around the boulders;
//   * leaves: instanced cards in per-limb chunks, shuffled so that any prefix of a chunk is a uniform thinning (LOD).
import { bufferFrom, genMips, shader } from './core/gpu.js';
import { tree } from '@shaders';

const { sin, cos, sqrt, min, max, abs, exp, PI, floor, atan2, pow, round, ceil } = Math;
const LOD0 = 26;                       // must match tree.wgsl
const GX = 40, GY = 26;                // 1 m light / occupancy grid: x,z in [-20,20), height in [0,26)

export async function createTree(ctx) {
  const { device } = ctx, HT = ctx.heightAt, Y0 = HT(0, 0), SUN = ctx.sunDir;
  let seed = 11;
  const R = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const RS = () => R() * 2 - 1;
  const sm = (a, b, x) => { x = min(1, max(0, (x - a) / (b - a))); return x * x * (3 - 2 * x); };
  const nrm = v => { const l = 1 / sqrt(v[0] * v[0] + v[1] * v[1] + v[2] * v[2] + 1e-12); v[0] *= l; v[1] *= l; v[2] *= l; return v; };
  const gi = (x, h, z) => floor(x + 20) + GX * (floor(z + 20) + GX * max(0, min(GY - 1, floor(h))));

  // ================= skeleton =================
  // node = [x, y, z, radius, sway0, sway1, sway2]; branch = { N, lvl, st (node spacing), p0, p1 (sway phases), ci (chunk), jr }
  // Levels: 0 limb, 1 bough, 2 branch (guided recursive growth inside the limb's crown blob), then 3 spray + 4 twigs,
  // which are built backwards from evenly spread targets in the outer shell of the blobs (so the foliage is even).
  const BR = [], BL = [];
  const SEG = [42, 14, 6, 3, 1], SIDES = [16, 8, 5, 3, 3], NC = [12, 7], TS = [0.22, 0.2], GN = [0, 0.2, 0.24], UP = [0, 0.085, 0.07];
  const inside = (x, h, z) => (x * x + z * z) / 270 + (h - 8.5) ** 2 / (h > 8.5 ? 150 : 40) < 1;
  // Each limb carries a few crown blobs [cx, cy, cz, rh, rv, phase]: lumpy ellipsoids whose union its boughs fill.
  // blob1 = normalized radius in one blob (1 = surface), blobQ = the same for a limb's union.
  const blobQ = (x, y, z, bl) => { let q = 9; for (const b of bl) q = min(q, blob1(x, y, z, b)); return q; };
  const blob1 = (x, y, z, b) => {
    const dx = x - b[0], dz = z - b[2], dy = (y - b[1]) / b[4], p = b[5];
    return sqrt((dx * dx + dz * dz) / (b[3] * b[3]) + dy * dy) * (1 + 0.2 * sin(x * 0.9 + p) * sin(z * 0.8 + p * 2) + 0.15 * sin(y * 1.2 + x * 0.6 + p * 3) + 0.08 * sin(x * 1.9 - p) * sin(z * 2.1 + y));
  };

  function grow(x, y, z, d, r0, len, lvl, w0, p0, w1, p1, w2, ci, jr, bl, pr) {
    const n = SEG[lvl], st = len / n, N = [];
    let az = atan2(d[2], d[0]), cv = 0, i = 0, was = false;
    for (; i <= n; i++) {
      const t = i / n, s = t * len;
      N.push(x, y, z, r0 * (lvl ? 1 - 0.8 * t : 1 - 0.95 * pow(t, 1.3)),
        lvl ? w0 : 0.011 * len * pow(t, 1.7),
        lvl > 1 ? w1 + 0.008 * s : lvl ? 0.012 * len * pow(t, 1.5) : 0,
        lvl > 1 ? w2 + 0.3 * s : 0);
      if (i === n) break;
      if (lvl) {
        const g = GN[lvl], e = R() < 0.14 ? 2.6 : 1;                 // gnarl, with the occasional elbow
        d[0] += RS() * g * e; d[1] += RS() * g * 0.6 * e + UP[lvl]; d[2] += RS() * g * e;
        if (y - Y0 < 2.2) d[1] += 0.3;
      } else {
        cv = cv * 0.6 + RS() * 0.035; if (R() < 0.07) cv += RS() * 0.3;
        az += cv;
        let el = pr[1] + (pr[0] - pr[1]) * (1 - sm(0, 0.5, t)) - pr[2] * sm(0.3, 0.6, t) * (1 - sm(0.62, 0.9, t)) + pr[3] * sm(0.72, 1, t) + RS() * 0.06;
        if (y - Y0 < 2.7) el = max(el, 0.2);
        d = [cos(el) * cos(az), sin(el), cos(el) * sin(az)];
      }
      nrm(d);
      x += d[0] * st; y += d[1] * st; z += d[2] * st;
      if (lvl) {
        const q = blobQ(x, y, z, bl), ins = q < 0.93;
        if (!inside(x, y - Y0, z) || (was && !ins) || (q > 1.25 && i > 2)) break;
        was = ins;
      }
    }
    const m = N.length / 7 - 1, la = m * st;
    if (m < 1) return;
    if (lvl) { const k = min(1, la / (32 * N[3])); for (let i = 0; i <= m; i++) N[i * 7 + 3] = r0 * k * (1 - (m < n ? 0.9 : 0.8) * i / m); }   // cut short by the crown's edge: a twig that tapers all the way, not a horn
    BR.push({ N, lvl, st, p0, p1, ci, jr });
    if (lvl > 1) return;
    if (!lvl) BL[ci] = bl = pr[4].map(s => { const k = round(m * s[0]) * 7, a = R() * 7; return [N[k] + cos(a) * s[4], N[k + 1] + s[1], N[k + 2] + sin(a) * s[4], s[2], s[3], R() * 6]; });
    for (let k = 0, nc = NC[lvl]; k <= nc; k++) {
      const last = k === nc;
      const t = last ? 0.985 : TS[lvl] + (0.95 - TS[lvl]) * (k + R() * 0.7) / nc;
      const f = t * m, j = min(m - 1, floor(f)), u = f - j, a = j * 7, c = a + 7;
      const L = q => N[a + q] + (N[c + q] - N[a + q]) * u;
      const px = L(0), py = L(1), pz = L(2);
      if (lvl && !last && blobQ(px, py, pz, bl) > 1) continue;
      const ax = nrm([N[c] - N[a], N[c + 1] - N[a + 1], N[c + 2] - N[a + 2]]);
      const sx = nrm([ax[2] + 1e-4, 0, -ax[0]]);
      const sy = [ax[1] * sx[2] - ax[2] * sx[1], ax[2] * sx[0] - ax[0] * sx[2], ax[0] * sx[1] - ax[1] * sx[0]];   // the "upper" perpendicular
      const ph = k * 2.4 + RS() * 0.5, th = last ? 0.2 * R() : 0.6 + 0.55 * R(), cp = cos(ph) * sin(th), ct = cos(th);
      let sp = sin(ph) * sin(th);
      if (sp < -0.25 && R() < 0.75) sp = -sp;                        // shoots prefer the upper side of a limb
      const cd = [ax[0] * ct + sx[0] * cp + sy[0] * sp, ax[1] * ct + sx[1] * cp + sy[1] * sp, ax[2] * ct + sx[2] * cp + sy[2] * sp];
      if (!lvl && !last) cd[1] = abs(cd[1]) * 0.5 + 0.22;              // boughs rise from the limb into its crown blob
      nrm(cd);
      const cl = last ? la * 0.42 * (0.85 + 0.3 * R()) : lvl ? la * 0.45 * (1.15 - 0.7 * t) * (0.65 + 0.6 * R()) : 4.5 + 4 * R();
      const cr = L(3) * (last ? 0.9 : 0.42 + 0.2 * R());
      grow(px + cd[0] * cr * 0.3, py + cd[1] * cr * 0.3, pz + cd[2] * cr * 0.3, cd, cr, cl, lvl + 1,
        L(4), p0, lvl ? L(5) : 0, lvl ? p1 : floor(R() * 256) / 255, L(6), ci, L(3), bl);
    }
  }

  // The scaffold: a twisting leader, three ascending limbs, four long low limbs.
  // pr = [start elevation, later elevation, droop, upturn at the tip, blobs: [position along the limb, lift, rh, rv, sideways]]
  const LX = 0.045, LZ = -0.03, lean = h => h * sm(0.3, 3, h);   // the trunk leans a little above the root flare
  const limb = (az, h, r, len, pr, ci) => grow(LX * lean(h) + cos(az) * 0.42, Y0 + h, LZ * lean(h) + sin(az) * 0.42, [cos(az), 1, sin(az)], r, len, 0, 0, floor(R() * 256) / 255, 0, 0, 0, ci, 0, 0, pr);
  limb(R() * 6, 3.2, 0.6, 12.5, [1.5, 1.05, 0, 0.15, [[0.45, 0.5, 4.6, 3.6, 3.2], [0.62, 1, 4.8, 3.8, 3.4], [0.92, 1.3, 5.6, 4.4, 0.5]]], 0);
  const A0 = 0.9, LIMBS = [];
  for (let i = 0; i < 7; i++) LIMBS.push([A0 + i * 2 * PI / 7 + RS() * 0.22, R(), R(), R(), R(), R()]);
  for (let i = 1; i < 7; i += 2) { const l = LIMBS[i], len = 10.5 + 2 * l[3]; limb(l[0], 3.7 + 0.5 * l[1], 0.38 + 0.08 * l[2], len, [0.95 + 0.2 * l[4], 0.4 + 0.2 * l[5], 0.05, 0.3, [[0.5, 1.5, 0.42 * len, 3.7, 1], [0.9, 1.2, 0.38 * len, 3.6, 0.5]]], i + 1); }
  for (let i = 0; i < 7; i += 2) { const l = LIMBS[i], len = 12.5 + 2.5 * l[3]; limb(l[0], 2.9 + 0.5 * l[1], 0.44 + 0.1 * l[2], len, [0.5 + 0.2 * l[4], 0.06 + 0.1 * l[5], 0.16 + 0.1 * l[1], 0.45 + 0.25 * l[2], [[0.42, 2.4, 0.3 * len, 2.8, 1], [0.8, 1.6, 0.36 * len, 3.3, 0.5]]], i + 1); }

  // ---- foliage shell: sprays and twigs grown backwards from targets ----
  {
    const S = 0.52, nb = BR.length;
    for (let ci = 0; ci < BL.length; ci++) {
      const bl = BL[ci], G = new Map();
      for (const b of bl) { const X = b[3] * 1.3, Yr = b[4] * 1.3; for (let x = b[0] - X; x < b[0] + X; x += S) for (let y = b[1] - Yr * 0.5; y < b[1] + Yr; y += S) for (let z = b[2] - X; z < b[2] + X; z += S) {
        const px = x + R() * S, py = y + R() * S, pz = z + R() * S, q = blob1(px, py, pz, b);
        if (q > 1 || q < 0.72 || q > blobQ(px, py, pz, bl) || (py - b[1]) / b[4] < -0.42 + 0.25 * sin(px * 0.7 + pz * 0.9) || !inside(px, py - Y0, pz) || py - Y0 < 2.4) continue;
        if (sin(px * 0.55 + b[5]) * sin(py * 0.6 + 1) * sin(pz * 0.5 + b[5] * 2) > 0.42) continue;      // sky holes
        let bur = false;
        for (let o = 0; o < BL.length; o++) if (o !== ci && blobQ(px, py, pz, BL[o]) < 0.74) bur = true;   // buried inside a neighbour
        if (bur) continue;
        const key = floor(px / 1.3) + 64 * floor(py / 1.3) + 4096 * floor(pz / 1.3);
        if (!G.has(key)) G.set(key, []);
        G.get(key).push(px, py, pz);
      } }
      for (const T of G.values()) {
        const nt = T.length / 3;
        let cx = 0, cy = 0, cz = 0, best = 1e9, bb = null, bk = 0;
        for (let k = 0; k < T.length; k += 3) { cx += T[k] / nt; cy += T[k + 1] / nt; cz += T[k + 2] / nt; }
        for (let i = 0; i < nb; i++) {                               // nearest node of this limb's wood
          const B = BR[i], N = B.N;
          if (B.ci !== ci) continue;
          for (let k = B.lvl ? 0 : 14 * 7; k < N.length; k += 7) { const d = (N[k] - cx) ** 2 + (N[k + 1] - cy + 0.4) ** 2 + (N[k + 2] - cz) ** 2; if (d < best) { best = d; bb = B; bk = k; } }
        }
        if (best > 12) continue;
        const A = bb.N, ar = A[bk + 3], ex = cx - A[bk], ey = cy - A[bk + 1], ez = cz - A[bk + 2], el = sqrt(ex * ex + ey * ey + ez * ez) + 1e-6;
        const sx0 = A[bk] + ex / el * ar * 0.7, sy0 = A[bk + 1] + ey / el * ar * 0.7, sz0 = A[bk + 2] + ez / el * ar * 0.7;
        const r3 = min(ar * 0.8, 0.011 + 0.003 * nt), N3 = [], w2 = A[bk + 6];
        for (let k = 0; k <= 3; k++) {
          const t = k / 3 * 0.82, ar2 = sin(t * 3.8) * el * 0.14;
          N3.push(sx0 + (cx - sx0) * t + (k ? RS() * (0.05 + 0.08 * el) : 0), sy0 + (cy - sy0) * t + ar2, sz0 + (cz - sz0) * t + (k ? RS() * (0.05 + 0.08 * el) : 0), r3 * (1 - 0.18 * k), A[bk + 4], A[bk + 5], w2 + 0.1 * el * k);
        }
        BR.push({ N: N3, lvl: 3, st: el * 0.27, p0: bb.p0, p1: bb.p1, ci, jr: 0 });
        for (let k = 0; k < nt; k++) {
          const f = 1 + 2 * (k + R()) / nt, j = min(2, floor(f)) * 7, u = f - j / 7, L = q => N3[j + q] + (N3[j + 7 + q] - N3[j + q]) * u;
          const tx = T[k * 3], ty = T[k * 3 + 1], tz = T[k * 3 + 2], x = L(0), y = L(1), z = L(2), tl = sqrt((tx - x) ** 2 + (ty - y) ** 2 + (tz - z) ** 2);
          BR.push({ N: [x, y, z, 0.007, L(4), L(5), L(6), tx, ty, tz, 0.0035, L(4), L(5), L(6) + 0.3 * tl], lvl: 4, st: tl, p0: bb.p0, p1: bb.p1, ci, jr: 0 });
        }
      }
    }
  }

  // ---- roots: [x, y, z, r, 0, 0, 0] nodes. A main root starts high inside the trunk wall, runs down it as a buttress
  // (so it emerges tangentially), then snakes over the terrain, weaving in and out of the soil, forking, and diving.
  const ROCK = ctx.rocks, RST = 0.12;
  const butt = rho => 0.1 * pow(1.05 / max(rho - 0.75, 0.05), 1.2);       // height of a buttress axis above the soil
  function root(x, z, hd, r0, L, main, gen, e0) {
    const N = [], ph = R() * 9;
    let cv = 0, fk = main ? 4 + R() : 0.7 + R() * L * 0.4;
    for (let s = 0; s < L; s += RST) {
      const rho = sqrt(x * x + z * z), f = s / L, hb = main ? butt(rho) : 0;
      const r = (main ? r0 * (0.25 + 0.75 * sm(0.75, 1.25, rho)) * (0.6 * exp(-max(rho - 1.2, 0) / 1.5) + 0.4 * pow(1 - f, 1.2)) : r0 * pow(1 - f, 0.8) * (0.5 + 0.5 * sm(0, 0.4, s)))
        * (1 + 0.16 * sin(s * 2.9 + ph) + 0.1 * sin(s * 6.1 + ph * 2)) + 0.02;
      let e = -0.1 + 0.75 * (1 - sm(1.8, 4.2, rho)) + 0.8 * sin(s * 1.5 + ph) * sin(s * 0.63 + ph * 2);
      if (!main) e = e0 + (e - e0) * sm(0.2, 1.2, s);
      N.push(x, HT(x, z) + e * r + hb - 0.2 * sm(L - 1.3, L - 0.25, s), z, r, 0, 0, 0);
      const free = sm(1.5, 2.6, rho), st = main ? RST / sqrt(1 + ((butt(rho + 0.02) - hb) / 0.02) ** 2) : RST;
      cv = cv * 0.86 + RS() * 0.085 * free; hd += cv;
      let da = atan2(z, x) - hd; da -= 2 * PI * round(da / (2 * PI));
      hd += da * 0.035 * free;                                       // drift back toward the radial direction
      for (const k of ROCK) {                                        // steer around the boulders
        const dx = k[0] - x, dz = k[1] - z, dist = sqrt(dx * dx + dz * dz), cl = k[2] + 0.4 + r;
        if (dist < cl + 0.9 && cos(hd) * dx + sin(hd) * dz > 0) hd += (cos(hd) * dz - sin(hd) * dx > 0 ? -1 : 1) * 0.3 * (1 - max(0, dist - cl) / 0.9);
      }
      x += cos(hd) * st; z += sin(hd) * st;
      if (gen < 2 && s > fk && L - s > 0.9) {
        const sg = R() < 0.5 ? -1 : 1;
        fk = s + 1 + 1.6 * R();
        root(x, z, hd + sg * (0.4 + 0.5 * R()), r * 0.78, (L - s) * (0.55 + 0.35 * R()) + 0.5, 0, gen + 1, e - 0.25);
        hd -= sg * 0.2;
      }
    }
    BR.push({ N, lvl: main ? 0 : 1, st: RST, p0: 0, p1: 0, ci: -1, jr: 0, root: 1 });
  }
  for (let i = 0; i < 8; i++) { const a = 0.35 + i * 2 * PI / 8 + RS() * 0.3; root(cos(a) * 0.84, sin(a) * 0.84, a, 0.27 + 0.2 * R(), 6 + 3.4 * R(), 1, 0, 0); }

  // ================= trunk: smooth union of body + root / limb starts =================
  const SK = 0.3, CH = [];
  for (let i = 0; i < BR.length; i++) {
    const b = BR[i], N = b.N;
    if (b.lvl) continue;
    const c = [];
    let bx = 0, by = 0, bz = 0, br = 0;
    // A root is fatter in the union than its own tube until it has left the flare: there the trunk mesh IS the root
    // (buttress with fillets), and the tube surfaces further out. A limb is thinner: only its collar comes from the trunk.
    for (let k = 0, s = 0; k < N.length && s <= 4; k += 14, s += 2 * b.st) c.push(N[k], N[k + 1], N[k + 2], b.root ? N[k + 3] * (1.18 - 0.33 * sm(1.6, 3, s)) * (1 - sm(2.8, 4, s)) - 0.015 * sm(1.6, 3, s) : N[k + 3] * (1 - sm(1.1, 2.3, s)) - 0.02);
    for (let k = 0; k < c.length; k += 4) { bx += c[k] * 4 / c.length; by += c[k + 1] * 4 / c.length; bz += c[k + 2] * 4 / c.length; }
    for (let k = 0; k < c.length; k += 4) br = max(br, sqrt((c[k] - bx) ** 2 + (c[k + 1] - by) ** 2 + (c[k + 2] - bz) ** 2) + c[k + 3] + SK);
    CH.push({ c, x: bx, y: by, z: bz, r2: br * br });
  }
  const trunkR = (th, h) => (1.06 + 0.34 * exp(-max(h, -0.7) / 0.4) + 0.2 * sm(2.2, 3.6, h))
    * (h > 3.7 ? sqrt(max(1 - ((h - 3.7) / 1.25) ** 2, 0)) : 1)
    * (1 + 0.035 * cos(4 * th + 1.3 + 0.5 * h) + 0.03 * cos(7 * th - 0.35 * h) + 0.16 * exp(-((th - 2.2) ** 2 * 2.5 + (h - 1.7) ** 2 * 3.5)));
  const body = (x, y, z) => { const h = y - Y0, px = x - LX * lean(h), pz = z - LZ * lean(h); return sqrt(px * px + pz * pz) - trunkR(atan2(pz, px), h); };
  const F = (x, y, z) => {
    let d = body(x, y, z);
    for (const C of CH) {
      const ex = x - C.x, ey = y - C.y, ez = z - C.z;
      if (ex * ex + ey * ey + ez * ez > C.r2) continue;
      const c = C.c;
      let dc = 9;
      for (let i = 0; i + 7 < c.length; i += 4) {
        const ax = c[i], ay = c[i + 1], az = c[i + 2], bx = c[i + 4] - ax, by = c[i + 5] - ay, bz = c[i + 6] - az;
        const t = min(1, max(0, ((x - ax) * bx + (y - ay) * by + (z - az) * bz) / (bx * bx + by * by + bz * bz)));
        const qx = x - ax - bx * t, qy = y - ay - by * t, qz = z - az - bz * t;
        dc = min(dc, sqrt(qx * qx + qy * qy + qz * qz) - c[i + 3] - (c[i + 7] - c[i + 3]) * t);
      }
      const hh = max(SK - abs(d - dc), 0) / SK;
      d = min(d, dc) - hh * hh * SK * 0.25;
    }
    return d;
  };

  // ================= wood mesh =================
  // vertex = pos3, normal3, uv2, [radius, ao, junction, sway2], [sway0, phase0, sway1, phase1]
  const MAXV = 300000, VB = new Float32Array(MAXV * 16), IB = new Uint32Array(MAXV * 6);
  let nv = 0, ni = 0;
  const quad = (A, B) => { IB[ni++] = A; IB[ni++] = A + 1; IB[ni++] = B; IB[ni++] = A + 1; IB[ni++] = B + 1; IB[ni++] = B; };

  // trunk
  {
    const NA = 168, TK = 10, hs = [], TH = new Float32Array(NA + 1);
    for (let h = -0.9; h < 4.93; h += 0.04 + 0.05 * sm(0.9, 1.7, h) * (1 - sm(2.3, 2.9, h)) + 0.02 * sm(2.3, 2.9, h)) hs.push(h);
    hs.push(4.93);
    const trace = (th, h) => {
      const c = cos(th), s = sin(th);
      let rho = 3.6;
      for (let k = 0; k < 60; k++) { const d = F(LX * lean(h) + c * rho, Y0 + h, LZ * lean(h) + s * rho); if (d < 0.002) break; rho -= d; }
      return max(rho, 0.01);
    };
    // column angles: equal arc length along the contour just above the ground, so buttress flanks get enough columns
    {
      const M = 720, cum = new Float32Array(M + 1);
      let px = 0, pz = 0;
      for (let i = 0; i <= M; i++) {
        const th = i / M * 2 * PI, rho = trace(th, 0.3), x = cos(th) * rho, z = sin(th) * rho;
        if (i) cum[i] = cum[i - 1] + sqrt((x - px) ** 2 + (z - pz) ** 2) + 0.012;
        px = x; pz = z;
      }
      for (let j = 0, i = 0; j <= NA; j++) { const t = j / NA * cum[M]; while (i < M - 1 && cum[i + 1] < t) i++; TH[j] = (i + (t - cum[i]) / (cum[i + 1] - cum[i])) / M * 2 * PI; }
    }
    const v0 = nv, W = NA + 1;
    for (let i = 0; i < hs.length; i++) {
      const h = hs[i];
      let per = 0;
      for (let j = 0; j <= NA; j++) {
        const th = TH[j], rho = trace(th, h), o = nv++ * 16, x = LX * lean(h) + cos(th) * rho, y = Y0 + h, z = LZ * lean(h) + sin(th) * rho, e = 0.012;
        const n = nrm([F(x + e, y, z) - F(x - e, y, z), F(x, y + e, z) - F(x, y - e, z), F(x, y, z + e) - F(x, y, z - e)]);
        VB[o] = x; VB[o + 1] = y; VB[o + 2] = z; VB[o + 3] = n[0]; VB[o + 4] = n[1]; VB[o + 5] = n[2];
        if (j) per += sqrt((x - VB[o - 16]) ** 2 + (z - VB[o - 14]) ** 2);
        VB[o + 6] = per;
        const bd = max(body(x, y, z), 0);
        VB[o + 7] = (5 - h + bd) / 1.44;                             // along: down the trunk, then out along the buttress
        VB[o + 8] = 1; VB[o + 9] = 1; VB[o + 10] = max(0.3 * sm(0.05, 0.5, bd), sm(3.8, 4.5, h));     // (the crotch between the limbs: moss)
      }
      for (let j = 0; j <= NA; j++) VB[(nv - W + j) * 16 + 6] *= TK / per;
      if (i) for (let j = 0; j < NA; j++) quad(nv - W + j, nv - 2 * W + j);
    }
    // u follows each ring's arc length; relax it along the columns so the bark does not shear where the contour changes
    for (let k = 0; k < 12; k++) for (let i = v0 + W; i < nv - W; i++) VB[i * 16 + 6] = 0.25 * (VB[(i - W) * 16 + 6] + VB[(i + W) * 16 + 6]) + 0.5 * VB[i * 16 + 6];
  }

  // tubes
  function tube(b) {
    // a branch widens into a collar where it leaves its parent: four short steps in place of the first one, or the rings would miss it
    const S = [];
    let N = b.N;
    if (b.jr && b.lvl < 3) {
      N = [];
      for (let k = 0; k < 4; k++) { const u = k * k / 16; S.push(u * b.st); for (let q = 0; q < 7; q++) N.push(b.N[q] + (b.N[7 + q] - b.N[q]) * u); }
      N.push(...b.N.slice(7));
    }
    const m = N.length / 7, lv = b.lvl, f0 = S.length ? 3 : 0;
    for (let i = S.length; i < m; i++) S.push((i - f0) * b.st);
    const sd = b.root ? (N[3] > 0.25 ? 12 : 8) : SIDES[lv], W = sd + 1, v0 = nv, i0 = ni;
    let rm = N[3];
    if (b.root) for (let i = 10; i < N.length; i += 7) rm = max(rm, N[i]);         // (a root is thickest where it leaves the trunk, not at its hidden start)
    const K = max(1, round(rm * 8.7)), l1 = R() * 6, l2 = R() * 6, lump = b.root ? 0.15 : lv < 2 ? 0.07 : 0;
    let fx = 0.31, fy = 0.2, fz = 0.93, v = R() * 7;
    for (let i = 0; i < m; i++) {
      const a = i * 7, p = max(0, a - 7), q = min(m * 7 - 7, a + 7);
      let tx = N[q] - N[p], ty = N[q + 1] - N[p + 1], tz = N[q + 2] - N[p + 2];
      const tl = 1 / sqrt(tx * tx + ty * ty + tz * tz); tx *= tl; ty *= tl; tz *= tl;
      const dn = fx * tx + fy * ty + fz * tz; fx -= tx * dn; fy -= ty * dn; fz -= tz * dn;
      const fl = 1 / sqrt(fx * fx + fy * fy + fz * fz); fx *= fl; fy *= fl; fz *= fl;
      const bx = ty * fz - tz * fy, by = tz * fx - tx * fz, bz = tx * fy - ty * fx;
      const r = max(N[a + 3], 0.003), s = S[i], col = b.jr ? 1 + min(0.7, max(0, 0.95 * b.jr / r - 1)) * exp(-s / (0.6 * b.jr)) : 1;
      const jn = b.jr ? exp(-s / b.jr) : 0;
      for (let j = 0; j <= sd; j++) {
        const an = j / sd * 2 * PI, c = cos(an), sn = sin(an), o = nv++ * 16;
        const rr = r * col * (1 + lump * sin(2 * an + l1 + v * 2) + lump * 0.65 * sin(3 * an + l2 - v * 1.3));
        const ux = fx * c + bx * sn, uy = fy * c + by * sn, uz = fz * c + bz * sn;
        VB[o] = N[a] + ux * rr; VB[o + 1] = N[a + 1] + uy * rr; VB[o + 2] = N[a + 2] + uz * rr;
        if (lv > 2) { VB[o + 3] = ux; VB[o + 4] = uy; VB[o + 5] = uz; }
        VB[o + 6] = j / sd * K; VB[o + 7] = v;
        VB[o + 8] = rr; VB[o + 9] = 1 - 0.5 * jn; VB[o + 10] = jn; VB[o + 11] = N[a + 6];
        VB[o + 12] = N[a + 4]; VB[o + 13] = b.p0; VB[o + 14] = N[a + 5]; VB[o + 15] = b.p1;
      }
      if (i) for (let j = 0; j < sd; j++) quad(nv - 2 * W + j, nv - W + j);
      if (i < m - 1) v += (S[i + 1] - s) * K / (4 * PI * r);
    }
    if (lv > 2) return;
    for (let i = i0; i < ni; i += 3) {                               // smooth normals from the faces
      const A = IB[i] * 16, B = IB[i + 1] * 16, C = IB[i + 2] * 16;
      const ax = VB[B] - VB[A], ay = VB[B + 1] - VB[A + 1], az = VB[B + 2] - VB[A + 2], bx = VB[C] - VB[A], by = VB[C + 1] - VB[A + 1], bz = VB[C + 2] - VB[A + 2];
      const nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx;
      for (const o of [A, B, C]) { VB[o + 3] += nx; VB[o + 4] += ny; VB[o + 5] += nz; }
    }
    for (let i = v0; i < nv; i += W) for (let k = 3; k < 6; k++) VB[i * 16 + k] = VB[(i + sd) * 16 + k] += VB[i * 16 + k];   // close the seam
    for (let i = v0; i < nv; i++) { const o = i * 16, l = 1 / sqrt(VB[o + 3] ** 2 + VB[o + 4] ** 2 + VB[o + 5] ** 2 + 1e-20); VB[o + 3] *= l; VB[o + 4] *= l; VB[o + 5] *= l; }
  }
  const nTrunkV = nv;
  for (const b of BR) tube(b);
  // roots and limb bases fade into the trunk: junction factor from the distance to the trunk body
  for (let i = nTrunkV; i < nv; i++) { const o = i * 16; if (VB[o + 1] < Y0 + 6.5) VB[o + 10] = max(VB[o + 10], 1 - sm(0.02, 0.5, body(VB[o], VB[o + 1], VB[o + 2]))); }

  // ================= leaves =================
  const TW = BR.filter(b => b.lvl > 1 && !b.root && b.N.length > 7);
  const MAXL = 450000, per = 425000 / TW.reduce((s, b) => s + (b.lvl > 3 ? 1 : 0.35), 0);
  const LS = new Float32Array(MAXL * 16), NCH = 8, CN = new Int32Array(NCH), CF = new Int32Array(NCH), LD = new Float32Array(GX * GX * GY);
  const CB = new Float32Array(NCH * 6);
  for (let i = 0; i < NCH; i++) { CB[i * 6] = CB[i * 6 + 1] = CB[i * 6 + 2] = 1e9; CB[i * 6 + 3] = CB[i * 6 + 4] = CB[i * 6 + 5] = -1e9; }
  let nl = 0;
  for (const b of TW) {
    const N = b.N, m = N.length / 7 - 1, bls = BL[b.ci], cnt = round(per * (b.lvl > 3 ? 1 : 0.35) * (0.7 + 0.6 * R())), hue = RS();
    for (let k = 0; k < cnt && nl < MAXL; k++) {
      const t = b.lvl > 3 ? R() : 0.3 + 0.7 * R();
      const f = t * m, j = min(m - 1, floor(f)), u = f - j, a = j * 7, c = a + 7;
      const L = q => N[a + q] + (N[c + q] - N[a + q]) * u;
      const ax = nrm([N[c] - N[a], N[c + 1] - N[a + 1], N[c + 2] - N[a + 2]]);
      const sx = nrm([ax[2] + 1e-4, 0, -ax[0]]);
      const sy = [ax[1] * sx[2] - ax[2] * sx[1], ax[2] * sx[0] - ax[0] * sx[2], ax[0] * sx[1] - ax[1] * sx[0]];
      const ph = k * 2.4 + R(), th = 1.3 - 0.9 * t * t + RS() * 0.3, cp = cos(ph), sp = sin(ph), ct = cos(th), st = sin(th);
      const rd = [sx[0] * cp + sy[0] * sp, sx[1] * cp + sy[1] * sp, sx[2] * cp + sy[2] * sp];
      const d = nrm([ax[0] * ct + rd[0] * st, ax[1] * ct + rd[1] * st - 0.3, ax[2] * ct + rd[2] * st]);
      const px = L(0) + rd[0] * L(3), py = L(1) + rd[1] * L(3), pz = L(2) + rd[2] * L(3);
      // blade faces up and out of the crown, perpendicular to the leaf axis
      let bl = bls[0];
      for (const q of bls) if (blob1(px, py, pz, q) < blob1(px, py, pz, bl)) bl = q;
      const o = nrm([px - bl[0], (py - bl[1]) * 1.4, pz - bl[2]]);
      const U = [o[0] * 0.9 + RS() * 0.55, 0.3 + o[1] * 0.9 + RS() * 0.55, o[2] * 0.9 + RS() * 0.55];
      const dt = U[0] * d[0] + U[1] * d[1] + U[2] * d[2];
      const n = nrm([U[0] - d[0] * dt + 1e-3, U[1] - d[1] * dt + 2e-3, U[2] - d[2] * dt - 1e-3]);
      const size = 0.13 + 0.07 * R(), q = nl++ * 16, ci = b.ci, cb = ci * 6;
      LS[q] = px; LS[q + 1] = py; LS[q + 2] = pz; LS[q + 3] = n[0]; LS[q + 4] = n[1]; LS[q + 5] = n[2];
      LS[q + 6] = d[0]; LS[q + 7] = d[1]; LS[q + 8] = d[2]; LS[q + 9] = size;
      LS[q + 10] = L(4); LS[q + 11] = L(5); LS[q + 12] = L(6); LS[q + 13] = round(b.p0 * 255) + round(b.p1 * 255) * 256; LS[q + 14] = hue * 0.65 + RS() * 0.35; LS[q + 15] = ci;
      CN[ci]++;
      const cx = px + d[0] * size * 0.5, cy = py + d[1] * size * 0.5, cz = pz + d[2] * size * 0.5;
      LD[gi(cx, cy - Y0, cz)] += 0.33 * size * size;
      CB[cb] = min(CB[cb], cx - 0.8); CB[cb + 1] = min(CB[cb + 1], cy - 0.8); CB[cb + 2] = min(CB[cb + 2], cz - 0.8);
      CB[cb + 3] = max(CB[cb + 3], cx + 0.8); CB[cb + 4] = max(CB[cb + 4], cy + 0.8); CB[cb + 5] = max(CB[cb + 5], cz + 0.8);
    }
  }

  // ---- light fields from the leaf density: sky visibility (ambient occlusion) and transmittance toward the sun ----
  const SKY = new Float32Array(LD.length), SUNT = new Float32Array(LD.length);
  const ray = (x, y, z, dx, dy, dz) => {
    let t = 0;
    for (let k = 0; k < 22; k++) {
      const X = floor(x + dx * k), Y = floor(y + dy * k), Z = floor(z + dz * k);
      if (X < 0 || X >= GX || Y < 0 || Y >= GY || Z < 0 || Z >= GX) break;
      t += LD[X + GX * (Z + GX * Y)] * (k ? 1 : 0.5);
    }
    return t;
  };
  for (let y = 0, i = 0; y < GY; y++) for (let z = 0; z < GX; z++) for (let x = 0; x < GX; x++, i++) {
    const X = x + 0.5, Y = y + 0.5, Z = z + 0.5;
    const v = (dx, dz) => exp(-0.5 * ray(X, Y, Z, dx, dz ? 0.7 : dx ? 0.7 : 1, dz));
    SKY[i] = 0.4 * v(0, 0) + 0.15 * (v(0.7, 0) + v(-0.7, 0) + v(0, 0.7) + v(0, -0.7));
    SUNT[i] = exp(-0.28 * ray(X, Y, Z, SUN[0], SUN[1], SUN[2]));
  }
  const samp = (A, x, y, z) => {
    let fx = min(GX - 1.001, max(0, x + 19.5)), fy = min(GY - 1.001, max(0, y - Y0 - 0.5)), fz = min(GX - 1.001, max(0, z + 19.5));
    const ix = floor(fx), iy = floor(fy), iz = floor(fz), i = ix + GX * (iz + GX * iy), S = GX * GX;
    fx -= ix; fy -= iy; fz -= iz;
    const l = o => A[i + o] + (A[i + o + 1] - A[i + o]) * fx;
    const a = l(0) + (l(GX) - l(0)) * fz, b = l(S) + (l(S + GX) - l(S)) * fz;
    return a + (b - a) * fy;
  };
  for (let i = 0; i < nv; i++) { const o = i * 16, k = 0.3 + 0.25 * sm(3, 7, VB[o + 1] - Y0); VB[o + 9] *= 1 - k + k * samp(SKY, VB[o], VB[o + 1], VB[o + 2]); }

  // ---- pack the instances: chunk by limb, shuffle inside each chunk; rank = position in the shuffle ----
  const LB = new ArrayBuffer(nl * 32), LF = new Float32Array(LB), L8 = new Int8Array(LB), LU = new Uint8Array(LB), L16 = new Uint16Array(LB);
  const ord = new Uint32Array(nl), fill = new Int32Array(NCH);
  for (let i = 1; i < NCH; i++) CF[i] = CF[i - 1] + CN[i - 1];
  for (let i = 0; i < nl; i++) { const c = LS[i * 16 + 15]; ord[CF[c] + fill[c]++] = i; }
  for (let c = 0; c < NCH; c++) for (let i = CN[c] - 1; i > 0; i--) { const j = floor(R() * (i + 1)), a = CF[c] + i, b = CF[c] + j, t = ord[a]; ord[a] = ord[b]; ord[b] = t; }
  for (let i = 0; i < nl; i++) {
    const q = ord[i] * 16, o = i * 32, c = LS[q + 15], x = LS[q], y = LS[q + 1], z = LS[q + 2], pp = LS[q + 13];
    LF[i * 8] = x; LF[i * 8 + 1] = y; LF[i * 8 + 2] = z;
    for (let k = 0; k < 3; k++) { L8[o + 12 + k] = round(LS[q + 3 + k] * 127); L8[o + 16 + k] = round(LS[q + 6 + k] * 127); }
    L8[o + 15] = round(max(-1, min(1, LS[q + 14])) * 127); L8[o + 19] = round(RS() * 127);
    L16[i * 16 + 10] = (i - CF[c] + 0.5) / CN[c] * 65535; L16[i * 16 + 11] = LS[q + 9] * 4 * 65535;
    LU[o + 24] = (0.16 + 0.84 * samp(SKY, x, y, z)) * 255; LU[o + 25] = samp(SUNT, x, y, z) * 255; LU[o + 26] = min(255, LS[q + 12] * 127); LU[o + 27] = R() * 256;
    LU[o + 28] = min(255, LS[q + 10] * 510); LU[o + 29] = min(255, LS[q + 11] * 510); LU[o + 30] = pp & 255; LU[o + 31] = pp >> 8;
  }

  // ================= GPU resources =================
  const BU = GPUBufferUsage, TU = GPUTextureUsage;
  const vb = bufferFrom(device, VB.subarray(0, nv * 16), BU.VERTEX), ib = bufferFrom(device, IB.subarray(0, ni), BU.INDEX), lb = bufferFrom(device, LU, BU.VERTEX);
  const mod = shader(device, tree, 'tree');
  const barkTex = device.createTexture({ size: [1024, 1024], format: 'rgba8unorm', mipLevelCount: 11, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] });
  const bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: barkTex.createView() }] });
  const F32 = 'float32x', at = (shaderLocation, offset, format) => ({ shaderLocation, offset, format });
  const woodBuf = [{ arrayStride: 64, attributes: [at(0, 0, F32 + 3), at(1, 12, F32 + 3), at(2, 24, F32 + 2), at(3, 32, F32 + 4), at(4, 48, F32 + 4)] }];
  const leafBuf = [{ arrayStride: 32, stepMode: 'instance', attributes: [at(0, 0, F32 + 3), at(1, 12, 'snorm8x4'), at(2, 16, 'snorm8x4'), at(3, 20, 'unorm16x2'), at(4, 24, 'unorm8x4'), at(5, 28, 'unorm8x4')] }];
  const constants = { Y0 };
  const [pBake, pW, pL, sW, sL] = await Promise.all([
    device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0] }), vertex: { module: mod, entryPoint: 'vsFSQ' }, fragment: { module: mod, entryPoint: 'fsBake', targets: [{ format: 'rgba8unorm' }] } }),
    ctx.mainPipeline({ label: 'tree-wood', module: mod, vs: 'vsWood', fs: 'fsWood', buffers: woodBuf, layouts: [bgl], cull: 'back', constants }),
    ctx.mainPipeline({ label: 'tree-leaf', module: mod, vs: 'vsLeaf', fs: 'fsLeaf', buffers: leafBuf, topology: 'triangle-strip', constants }),
    ctx.shadowPipeline({ label: 'tree-wood-shadow', module: mod, vs: 'vsWood', buffers: woodBuf, cull: 'back', constants }),
    ctx.shadowPipeline({ label: 'tree-leaf-shadow', module: mod, vs: 'vsLeaf', fs: 'fsLeafShadow', buffers: leafBuf, topology: 'triangle-strip', constants }),
  ]);
  {
    const enc = device.createCommandEncoder();
    const p = enc.beginRenderPass({ colorAttachments: [{ view: barkTex.createView({ baseMipLevel: 0, mipLevelCount: 1 }), loadOp: 'clear', storeOp: 'store' }] });
    p.setPipeline(pBake); p.setBindGroup(0, ctx.bg0); p.draw(3); p.end();
    device.queue.submit([enc.finish()]);
    genMips(device, barkTex);
  }
  if (DEV) globalThis.BRANCHES = BR;
  if (DEV) console.warn(`tree: Y0 ${Y0.toFixed(2)}, ${BR.length} branches [${[0, 1, 2, 3, 4].map(l => BR.filter(b => b.lvl === l).length)}], ${ni / 3 | 0} wood tris, ${nl} leaves [${Array.from(CN)}]`);

  const DC = new Int32Array(NCH);
  return {
    name: 'tree', order: 40,
    update(c) {
      const P = c.planes, cx = c.camPos[0], cy = c.camPos[1], cz = c.camPos[2];
      for (let i = 0; i < NCH; i++) {
        const o = i * 6, x0 = CB[o], y0 = CB[o + 1], z0 = CB[o + 2], x1 = CB[o + 3], y1 = CB[o + 4], z1 = CB[o + 5];
        let vis = 1;
        for (let k = 0; k < 20; k += 4) { const a = P[k], b = P[k + 1], d = P[k + 2]; if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? y1 : y0) + d * (d > 0 ? z1 : z0) + P[k + 3] < 0) vis = 0; }
        const dx = cx < x0 ? x0 - cx : cx > x1 ? cx - x1 : 0, dy = cy < y0 ? y0 - cy : cy > y1 ? cy - y1 : 0, dz = cz < z0 ? z0 - cz : cz > z1 ? cz - z1 : 0;
        const s = Math.sqrt(dx * dx + dy * dy + dz * dz) / LOD0;
        DC[i] = vis ? Math.min(CN[i], Math.ceil(CN[i] * (s > 1 ? 1.3 / (s * Math.sqrt(s)) : 1))) : 0;
      }
    },
    draw(pass) {
      pass.setPipeline(pW); pass.setBindGroup(1, bg); pass.setVertexBuffer(0, vb); pass.setIndexBuffer(ib, 'uint32'); pass.drawIndexed(ni);
      pass.setPipeline(pL); pass.setVertexBuffer(0, lb);
      for (let i = 0; i < NCH; i++) if (DC[i]) pass.draw(6, DC[i], 0, CF[i]);
    },
    drawShadow(pass) {
      pass.setPipeline(sW); pass.setVertexBuffer(0, vb); pass.setIndexBuffer(ib, 'uint32'); pass.drawIndexed(ni);
      pass.setPipeline(sL); pass.setVertexBuffer(0, lb); pass.draw(6, nl);
    },
  };
}
