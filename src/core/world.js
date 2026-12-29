// World constants + CPU-side terrain (the single source of truth for the height / material map).
import { toHalf, fromHalf, DEG } from './math.js';

export const WORLD = {
  R: 100,          // playable radius: the camera cannot leave this circle (metres, XZ)
  MEADOW_R: 150,   // grass / flowers thin out and stop here; forest + hills beyond
  HM_HALF: 256,    // height/material map covers [-256, 256]^2 in XZ
  HM_N: 1024,      // ... at 0.5 m per texel
  MAX_ALT: 55,     // camera ceiling (m above y = 0)
  MIN_CLEAR: 0.12, // camera floor above terrain
  TRUNK_R: 1.5,    // camera keep-out cylinder around the oak trunk (the trunk itself is ~1.1 m radius at chest height)
  TRUNK_H: 4.0,
};

// Unit vector pointing TOWARD the sun: late golden afternoon, 21 deg above the horizon, in the -X/-Z quadrant.
const SUN_EL = 21 * DEG, SUN_AZ = 209.7 * DEG; // azimuth measured from +Z toward +X
export const SUN_DIR = [Math.sin(SUN_AZ) * Math.cos(SUN_EL), Math.sin(SUN_EL), Math.cos(SUN_AZ) * Math.cos(SUN_EL)];

// Boulders near the oak: [x, z, radius, seed]. Shared by the material map (clearings) and the rocks module (geometry).
// All within 16 m of the trunk so they fall inside the static shadow map.
export const ROCKS = [
  [4.7, 2.3, 1.3, 1], [6.1, 3.5, 0.72, 2], [3.5, 4.0, 0.5, 3], [-5.6, -1.4, 0.95, 4], [-6.8, -0.1, 0.46, 5],
  [1.6, -6.6, 1.05, 6], [-2.6, 7.0, 0.62, 7], [9.6, -4.1, 0.85, 8], [-9.2, 6.1, 1.15, 9], [12.1, 7.2, 0.55, 10], [-4.0, -7.8, 0.4, 11],
];

// ---- value noise (CPU, init only) ----
function hash2(ix, iz, s) {
  let n = Math.imul(ix, 374761393) ^ Math.imul(iz, 668265263) ^ Math.imul(s, 1442695041);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
function vnoise(x, z, s) {
  const ix = Math.floor(x), iz = Math.floor(z), fx = x - ix, fz = z - iz;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uz = fz * fz * fz * (fz * (fz * 6 - 15) + 10);
  const a = hash2(ix, iz, s), b = hash2(ix + 1, iz, s), c = hash2(ix, iz + 1, s), d = hash2(ix + 1, iz + 1, s);
  return a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz;
}
function fbm(x, z, oct, s) {
  let a = 0.5, f = 1, sum = 0, n = 0;
  for (let i = 0; i < oct; i++) { sum += a * vnoise(x * f + i * 17.3, z * f - i * 9.1, s + i); n += a; a *= 0.5; f *= 2.03; }
  return sum / n;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// The edge of the forest (m from the oak) in direction a = atan2(z, x). The meadow runs up to it: no bare ring between them.
export const forestEdge = a => 157 + 7 * Math.sin(3 * a + 1) + 5 * Math.sin(7 * a + 2.3) + 3 * Math.sin(13 * a);

function height(x, z) {
  const r = Math.hypot(x, z);
  let h = 1.5 * Math.exp(-(r * r) / (2 * 13 * 13));                  // knoll under the oak
  h += (fbm(x / 70 + 3.1, z / 70 - 1.7, 4, 11) - 0.5) * 5.0;        // rolling meadow
  h += (fbm(x / 17, z / 17, 3, 23) - 0.5) * 0.7;
  h += (fbm(x / 3.1, z / 3.1, 2, 37) - 0.5) * 0.12;                 // micro bumps
  if (r > 150) {                                                     // irregular low hills around the meadow
    const o = smooth(160 + 50 * fbm(x / 90 + 7, z / 90 + 3, 2, 47), 300, r);
    h += o * (6 + 44 * fbm(x / 110, z / 110, 3, 51) * fbm(x / 45, z / 45, 2, 53));
  }
  return h;
}

// Builds the rgba16f height/material map:
//   r = terrain height (m)
//   g = grass factor 0..1  (0 = bare: under the trunk/roots, under rocks, beyond the meadow edge; reduced in the oak's shade)
//   b = flower patch mask 0..1
//   a = slow variation 0..1 (lush <-> dry tint, species mixing)
export function createTerrainData() {
  const N = WORLD.HM_N, HALF = WORLD.HM_HALF, cell = (2 * HALF) / N;
  const hf = new Float32Array(N * N), half = new Uint16Array(N * N * 4);
  for (let j = 0; j < N; j++) {
    const z = -HALF + (j + 0.5) * cell;
    for (let i = 0; i < N; i++) {
      const x = -HALF + (i + 0.5) * cell, r = Math.hypot(x, z), k = j * N + i;
      const hh = toHalf(height(x, z));
      hf[k] = fromHalf(hh);
      let g = 0, f = 0, v = 0.5;
      if (r < 175) {
        let rocks = 1;
        for (let q = 0; q < ROCKS.length; q++) { const R = ROCKS[q]; rocks *= smooth(R[2] * 0.85, R[2] * 1.55, Math.hypot(x - R[0], z - R[1])); }
        const clear = smooth(2.0, 8.0, r + (fbm(x / 4, z / 4, 3, 61) - 0.5) * 3.5);
        const shade = 0.72 + 0.28 * smooth(8, 16, r);
        const patch = 0.72 + 0.28 * smooth(0.25, 0.6, fbm(x / 9, z / 9, 3, 71));
        const edge = 1 - smooth(-6, 9, r - forestEdge(Math.atan2(z, x)) + (fbm(x / 15, z / 15, 3, 81) - 0.5) * 14);
        g = clear * shade * patch * rocks * edge;
        f = smooth(0.5, 0.66, fbm(x / 26, z / 26, 4, 91) + 0.12 * fbm(x / 6, z / 6, 2, 95)) * smooth(3.5, 9, r) * rocks * edge;
        v = fbm(x / 40, z / 40, 4, 101);
      }
      half[k * 4] = hh; half[k * 4 + 1] = toHalf(g); half[k * 4 + 2] = toHalf(f); half[k * 4 + 3] = toHalf(v);
    }
  }
  // Bilinear height lookup, identical to the GPU's filtered sample. Allocation-free.
  const heightAt = (x, z) => {
    let fx = (x + HALF) / cell - 0.5, fz = (z + HALF) / cell - 0.5;
    fx = fx < 0 ? 0 : fx > N - 1.001 ? N - 1.001 : fx; fz = fz < 0 ? 0 : fz > N - 1.001 ? N - 1.001 : fz;
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * N + ix;
    const a = hf[k], b = hf[k + 1], c = hf[k + N], d = hf[k + N + 1];
    return a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  };
  return { half, heightAt, hf };
}

// ---- fixed review poses: [eye x, eye height above ground, eye z,  look-at x, y (absolute), z,  time (s)] ----
export const POSES = [
  [34, 2.6, 46, 0, 9.5, 0, 12],        // 0 establishing: the oak against the sun, meadow in front
  [14, 0.55, 21, 0, 4.0, 0, 20],       // 1 butterfly's-eye: down in the grass and flowers, looking to the tree
  [3.2, 1.5, 6.5, -2.5, 16, -5, 28],   // 2 under the canopy looking up through the branches into the sun
  [5.6, 0.7, 6.4, 0.5, 1.6, 0.5, 36],  // 3 roots and rocks at the base of the trunk
  [-22, 1.3, -30, -40, 3, -75, 44],    // 4 toward the sun, away from the oak: flowers, butterflies, sky
  [-52, 30, 62, 0, 4, 0, 52],          // 5 high over the meadow: clouds, horizon, the whole world
];

// ---- scripted 60 s fly-through: keys every 5 s: [x, y above ground, z, look x, look y (abs), look z] ----
const FLIGHT = [
  [60, 16, 78, 0, 9, 0],
  [44, 6.0, 56, 0, 9, 0],
  [26, 1.2, 36, 2, 6, 0],
  [15, 0.6, 22, 0, 4, -2],
  [8.5, 0.8, 10, -1, 2.5, 0],
  [5.4, 1.2, 9.9, -1, 5, 0],               // (these three keep clear of the oak's wood and leaves: tools/flightcheck.py)
  [-11.2, 5.6, 13.2, -1.5, 8.5, -3],
  [-17.4, 12.9, 0.9, -32, 6, -40],
  [-20, 4.0, -24, -45, 2, -70],
  [-36, 1.0, -34, -60, 3, -40],
  [-48, 2.2, -8, -20, 6, 20],
  [-40, 14, 30, 0, 10, 0],
  [-20, 30, 62, 10, 6, -10],
];
export const FLIGHT_SECONDS = 60;
const FK = new Float64Array(FLIGHT.flat()), FN = FLIGHT.length - 1;
// Catmull-Rom through the keys. Input: out[0] = time (s). Output: out = [x, yAboveGround, z, lookX, lookY, lookZ]
// (Float64Array(6)). The time travels in the array because a float argument would be boxed on every call.
export function flightEval(out) {
  let u = out[0] / FLIGHT_SECONDS;
  u = (u < 0 ? 0 : u > 1 ? 1 : u) * FN;
  let i = u | 0;
  if (i > FN - 1) i = FN - 1;
  u -= i;
  const u2 = u * u, u3 = u2 * u;
  const ia = (i > 0 ? i - 1 : 0) * 6, ib = i * 6, ic = ib + 6, id = (i + 2 > FN ? FN : i + 2) * 6;
  for (let k = 0; k < 6; k++) {
    const a = FK[ia + k], b = FK[ib + k], c = FK[ic + k], d = FK[id + k];
    out[k] = 0.5 * (2 * b + (c - a) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (3 * b - a - 3 * c + d) * u3);
  }
}
export { DEG };
