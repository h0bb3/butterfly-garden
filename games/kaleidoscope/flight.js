// The flight of the game: one butterfly that the player flies, seen from behind, and the butterflies the
// game moves itself. Input comes in through IN, the state is P, and what is drawn is BF (see shaders/flight.wgsl).
// Everything a frame does is arithmetic on these arrays: the rules of src/core/engine.js hold here too.
import { WORLD, ROCKS } from '../../src/core/world.js';
import { fromHalf } from '../../src/core/math.js';
import { shader } from '../../src/core/gpu.js';
import { flight } from '@shaders';

export const GAME_N = 128;                         // butterflies a game can draw; 0 is the player's
export const BF = new Float32Array(GAME_N * 16);   // per butterfly: pos xyz, wing phase | heading xyz, bank | beat, species, size, held | held angle, pixels more, set off, -
export const CNT = new Int32Array(1);              // how many of them are drawn
// IN: 0, 1 mouse movement since the last frame (px) | 2 flap | 3 dive | 4 left | 5 right | 6 up | 7 down | 8 mouse locked
//     9, 10 the free cursor, -1..1 from the middle of the window | 12 keys and buttons held now
export const IN = new Float64Array(16);
// P: 0-2 position | 3-5 heading (unit) | 6 speed | 7, 8 aim: yaw, pitch | 9 bank | 10 wing phase | 11 wing beat 0..1
//    12 angle the wings are held at | 13 height over the ground | 14 height over the grass | 15 skimming 0..1
//    16 yaw rate | 17-19 camera | 20 seconds since it bumped into something | 21 tail wind (m/s more) | 22-24 where it was a frame ago
//    25 in the grass 0/1 | 26 diving 0/1 | 27 flapping 0/1 | 28 how much farther back the camera keeps (m; the game's to set)
//    29 how far the group has gone to ground 0..1 | 30 the camera's pitch | 31 seconds since the nose was steered up or down
export const P = new Float64Array(32);
// CM, the camera's own state: 0-2 where it was to be a frame ago (x, height, z) | 3 how fast it rises (m/s) | 4 its tilt down at a
//    butterfly that is lower than it (rad) | 5 how fast that turns | 6 how far it has drawn back for the grass 0..1 | 7 the keys' turn (rad/s)
const CM = new Float64Array(12);
const T = new Float64Array(8);                     // ground(): in x, z; out ground height, top of the grass, how thick the flowers stand (0..1)
const RK = new Float64Array(ROCKS.length * 4);
let hf = null, can = null, flw = null, eye = null, groundY0 = 0;
const HN = WORLD.HM_N, HCELL = 2 * WORLD.HM_HALF / HN;

export function initFlight(ctx) {
  const half = ctx.terrain.half;
  // the ground, and on it the oak's roots as one low mound: they stand up to half a metre out of it, and one flew into them
  hf = Float32Array.from(ctx.terrain.hf);
  for (let k = 0; k < HN * HN; k++) {
    const x = ((k % HN) + 0.5) * HCELL - WORLD.HM_HALF, z = (((k / HN) | 0) + 0.5) * HCELL - WORLD.HM_HALF, r = Math.sqrt(x * x + z * z);
    if (r < 5) hf[k] += 0.62 * (1 - r / 5);
  }
  can = new Float32Array(HN * HN);                 // the grass canopy over the ground: meadowHeight() of common.inc.wgsl
  flw = new Float32Array(HN * HN);                 // the flower patches: the terrain map's own mask, the one the flowers grow by
  for (let k = 0; k < HN * HN; k++) {
    const g = fromHalf(half[k * 4 + 1]), a = fromHalf(half[k * 4 + 3]);
    can[k] = Math.min(1, Math.max(0, g * 2.5)) * (0.30 + 0.38 * g + 0.36 * a);
    flw[k] = fromHalf(half[k * 4 + 2]);
  }
  // what the camera flies over: the top of the grass, smoothed over some three metres. The grass is higher and lower from one
  // half metre to the next, and an eye that rode on that shook.
  eye = new Float32Array(HN * HN);
  const tmp = new Float32Array(HN * HN), at = i => i < 0 ? 0 : i > HN - 1 ? HN - 1 : i;
  for (let k = 0; k < HN * HN; k++) eye[k] = hf[k] + can[k];
  for (let pass = 0; pass < 4; pass++) {           // a box of five texels along x, then along z, twice
    const a = pass & 1 ? tmp : eye, b = pass & 1 ? eye : tmp;
    for (let i = 0; i < HN; i++) for (let j = 0; j < HN; j++) {
      let sum = 0;
      for (let w = -2; w < 3; w++) sum += pass & 1 ? a[at(i + w) * HN + j] : a[i * HN + at(j + w)];
      b[i * HN + j] = sum * 0.2;
    }
  }
  groundY0 = ctx.heightAt(0, 0);
  for (let i = 0; i < ROCKS.length; i++) {
    const R = ROCKS[i];
    RK[i * 4] = R[0]; RK[i * 4 + 1] = ctx.heightAt(R[0], R[1]) + R[2] * 0.25; RK[i * 4 + 2] = R[1]; RK[i * 4 + 3] = R[2] * 1.08 + 0.12;
  }
}

// T[0], T[1] = x, z  ->  T[2] = the ground there, T[3] = how high the grass stands on it
export function ground() {
  let fx = (T[0] + WORLD.HM_HALF) / HCELL - 0.5, fz = (T[1] + WORLD.HM_HALF) / HCELL - 0.5;
  fx = fx < 0 ? 0 : fx > HN - 1.001 ? HN - 1.001 : fx; fz = fz < 0 ? 0 : fz > HN - 1.001 ? HN - 1.001 : fz;
  const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * HN + ix;
  const a = hf[k], b = hf[k + 1], c = hf[k + HN], d = hf[k + HN + 1];
  T[2] = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
  const e = can[k], f = can[k + 1], g = can[k + HN], h = can[k + HN + 1];
  T[3] = e + (f - e) * tx + (g - e) * tz + (e - f - g + h) * tx * tz;
  T[4] = flw[k];
}
// T[0], T[1] = x, z  ->  T[5] = how low the camera may go there: over the top of the grass, smoothed
function lowest() {
  let fx = (T[0] + WORLD.HM_HALF) / HCELL - 0.5, fz = (T[1] + WORLD.HM_HALF) / HCELL - 0.5;
  fx = fx < 0 ? 0 : fx > HN - 1.001 ? HN - 1.001 : fx; fz = fz < 0 ? 0 : fz > HN - 1.001 ? HN - 1.001 : fz;
  const ix = fx | 0, iz = fz | 0, ux = fx - ix, uz = fz - iz, i = iz * HN + ix, a = eye[i], b = eye[i + 1], c = eye[i + HN], d = eye[i + HN + 1];
  T[5] = a + (b - a) * ux + (c - a) * uz + (a - b - c + d) * ux * uz + 0.28;
}
export { T as GQ, CM };

// Put the player at x, z, `up` metres over the ground, heading yaw (0 = toward -z), at speed s.
export function placePlayer(x, up, z, yaw, s) {
  P.fill(0);
  T[0] = x; T[1] = z; ground();
  P[0] = x; P[1] = T[2] + up; P[2] = z;
  P[3] = Math.sin(yaw); P[4] = 0; P[5] = -Math.cos(yaw); P[6] = s; P[7] = yaw; P[12] = 0.25; P[20] = 9;
  P[13] = up; P[14] = up - T[3]; IN[15] = 0;
  P[22] = x; P[23] = P[1]; P[24] = z;
  // the camera where it would have come to rest: started anywhere else it is thrown there in the first frames
  CM.fill(0); P[17] = CM[0] = T[0] = x - P[3] * 0.62; P[19] = CM[2] = T[1] = z - P[5] * 0.62; lowest();
  const free = P[1] + 0.17, u = free - T[5]; P[18] = CM[1] = T[5] + 0.5 * (u + Math.sqrt(u * u + 0.3));
  CM[4] = CM[8] = 0.42 * Math.atan2(P[18] - free, 0.62); P[30] = -CM[4];
  BF[9] = 1; BF[10] = 1.2;                         // a morpho, a large one
}

// One step of the flight (ctx.dt), then the camera into cam. `live` 0 freezes the controls (the butterfly glides on).
export function flightStep(cam, ctx, live) {
  const dt = Math.min(Math.max(IN[13] > 1 ? ctx.dt * 0.5 : ctx.dt, 1e-4), 0.05);        // (IN[13]: a slow frame is flown in two steps)
  let yaw = P[7], pitch = P[8];
  if (live > 0) {
    if (IN[8] > 0) { yaw += IN[0] * 0.0021; pitch -= IN[1] * 0.0021; if (IN[1] !== 0) P[31] = 0; }
    else if (IN[11] > 0) {                          // no mouse lock: the cursor steers by how far from the middle it is, once it has moved; a steering key takes over from it (a cursor left at the side turned along with the keys, twice as fast as they)
      const cx = IN[9], cy = IN[10], ex = Math.abs(cx) < 0.07 ? 0 : cx, ey = Math.abs(cy) < 0.07 ? 0 : cy;
      yaw += ex * Math.abs(ex) * 2.8 * dt; pitch -= ey * Math.abs(ey) * 2.2 * dt;
      if (ey !== 0) P[31] = 0;
    }
    // the keys: a tap is a small correction, a held key swings round, tighter the longer it is held; the turn itself starts and
    // ends softly, for it turns the whole picture
    IN[15] += (IN[5] - IN[4] - IN[15]) * (1 - Math.exp(-4.5 * dt));
    CM[7] += ((IN[5] - IN[4]) * (1 + 2.2 * (IN[15] * (IN[5] - IN[4]) > 0 ? IN[15] * IN[15] : 0)) - CM[7]) * (1 - Math.exp(-22 * dt));
    yaw += CM[7] * dt; pitch += (IN[6] - IN[7]) * 1.2 * dt;
    // left alone for a second, the nose comes back to level: a climb that was never ended carried players over everything
    if (IN[6] > 0 || IN[7] > 0) P[31] = 0;
    P[31] += dt;
    if (P[31] > 1) pitch *= Math.exp(-0.7 * dt);
  }
  IN[0] = 0; IN[1] = 0;
  pitch = pitch > 1.35 ? 1.35 : pitch < -1.35 ? -1.35 : pitch;
  const yr = (yaw - P[7]) / dt;
  P[16] += (yr - P[16]) * (1 - Math.exp(-8 * dt));
  P[7] = yaw; P[8] = pitch;
  const cp = Math.cos(pitch), ax = cp * Math.sin(yaw), ay = Math.sin(pitch), az = -cp * Math.cos(yaw);

  const tuck = live > 0 && IN[3] > 0 ? 1 : 0, flap = live > 0 && IN[2] > 0 && !tuck ? 1 : 0;
  P[26] = tuck; P[27] = flap;
  let hx = P[3], hy = P[4], hz = P[5], s = P[6];
  // the heading follows the aim: quickly on beating wings, lazily with the wings folded
  // (in a turn held on the keys it leans in and brakes, as a mouse player does by turning the view at once: at full speed the
  // circle was wider than the ring about a sleeper, and one flew round and round it)
  const lean = live > 0 ? IN[15] * IN[15] : 0;
  let k = 1 - Math.exp(-(tuck ? 1.5 : (flap ? 6.5 : 4.2) + 5 * lean) * dt);
  hx += (ax - hx) * k; hy += (ay - hy) * k; hz += (az - hz) * k;
  let l = Math.sqrt(hx * hx + hy * hy + hz * hz);
  if (l < 1e-6) { hx = ax; hy = ay; hz = az; l = 1; }
  hx /= l; hy /= l; hz /= l;
  if (tuck) {                                       // wings folded: it falls like a stone, and what it falls becomes speed
    const vx = hx * s, vy = hy * s - 13 * dt, vz = hz * s;
    s = Math.sqrt(vx * vx + vy * vy + vz * vz);
    hx = vx / s; hy = vy / s; hz = vz / s;
  } else s -= 9.8 * hy * dt;                        // wings out: height for speed, speed for height
  const inGrass = P[25];
  s -= (tuck ? 0.003 : flap ? 0.03 : 0.011) * s * s * dt + inGrass * 1.3 * s * dt;
  if (lean > 0.1 && s > 5.6 && !tuck) s -= (s - 5.6) * 3.4 * lean * dt;
  if (flap) { const vf = 7.4 + P[21]; if (s < vf) { s += 8.5 * (1 - 0.8 * lean) * dt; if (s > vf) s = vf; } }
  else if (P[21] > 0 && !tuck) s += P[21] * 0.8 * dt;                                    // a tail wind carries a glide too
  s = s < 1.2 ? 1.2 : s > 22 ? 22 : s;
  // near the ground a fall is caught: the lower, the slower it may sink, so that a dive ends down in the grass as on a cushion
  // (it struck the ground at 15 m/s, bounced, and lost half its speed between two frames)
  if (hy < 0) {
    const h = P[13] - 0.07, vy = -hy * s, lim = (h > 0 ? h : 0) * 8 + 0.1;
    if (vy > lim) {
      const vh = Math.sqrt(s * s - vy * vy + 1e-9), v1 = vh + (vy - lim) * 0.25, q = v1 / vh;
      const vx = hx * s * q, vz = hz * s * q;
      s = Math.sqrt(vx * vx + vz * vz + lim * lim) + 1e-9;
      hx = vx / s; hy = -lim / s; hz = vz / s;
      if (s < 1.2) s = 1.2;
    }
  }
  let x = P[0], y = P[1], z = P[2];
  P[22] = x; P[23] = y; P[24] = z;
  x += hx * s * dt; y += hy * s * dt; z += hz * s * dt;
  if (!flap && !tuck) { const slow = (4 - s) / 4; y -= (0.25 + 1.3 * (slow > 0 ? slow : 0)) * dt; }   // a glide sinks, a slow one fast

  // the world: its edge, its ceiling, the oak's trunk, the boulders, the ground
  let r = Math.sqrt(x * x + z * z);
  let bump = 0;
  IN[14] = r > 88 ? 1 : 0;                           // (for the game to say so: at the edge the butterfly is turned back, and it looked like a fault)
  if (r > 86) {
    const e = (r - 86) / 12, t = (e > 1 ? 1 : e) * 5 * dt;
    hx -= x / r * t; hz -= z / r * t;
    if (r > WORLD.R - 0.5) { x *= (WORLD.R - 0.5) / r; z *= (WORLD.R - 0.5) / r; }
  }
  if (y > 38) hy -= (y - 38) / 8 * 5 * dt;
  const kr = y > groundY0 + 8.5 ? 0 : y < groundY0 + 6.5 ? 1.8 : 0.9 * (groundY0 + 8.5 - y);       // (narrower toward the top: one that sank down on it was thrown out a metre and a half in one frame)
  if (r < kr) {
    if (r < 1e-3) { x = kr; z = 0; r = kr; }
    const nx = x / r, nz = z / r, d = hx * nx + hz * nz;
    x = nx * kr; z = nz * kr;
    if (d < 0) { hx -= d * nx; hz -= d * nz; bump = 1; }
  }
  for (let i = 0; i < RK.length; i += 4) {
    const dx = x - RK[i], dy = y - RK[i + 1], dz = z - RK[i + 2], rr = RK[i + 3], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < rr && d > 1e-4) {
      const nx = dx / d, ny = dy / d, nz = dz / d, dn = hx * nx + hy * ny + hz * nz;
      x = RK[i] + nx * rr; y = RK[i + 1] + ny * rr; z = RK[i + 2] + nz * rr;
      if (dn < 0) { hx -= dn * nx; hy -= dn * ny; hz -= dn * nz; bump = 1; }
    }
  }
  T[0] = x; T[1] = z; ground();
  // beating wings ride on the grass: they never sink into it unless the aim says so, and they always lift out of it
  const dip = T[2] + T[3] + 0.08 - y;
  if (flap && dip > 0 && T[3] > 0.12 && pitch > -0.4) {
    y += ((dip > 0.5 ? 0.5 : dip) * 7 + 0.5) * dt;
    if (hy < 0.12) hy += (0.12 - hy) * (1 - Math.exp(-9 * dt));
  }
  const floor = T[2] + 0.07;
  if (y < floor) { y = floor; if (hy < 0) hy = 0; }
  l = Math.sqrt(hx * hx + hy * hy + hz * hz);
  if (l < 1e-6) { hx = ax; hy = ay; hz = az; l = 1; }
  hx /= l; hy /= l; hz /= l;
  P[20] += dt;
  if (bump && P[20] > 0.35) { s *= 0.55; P[20] = 0; }
  P[0] = x; P[1] = y; P[2] = z; P[3] = hx; P[4] = hy; P[5] = hz; P[6] = s < 1.2 ? 1.2 : s;
  const over = y - T[2] - T[3];
  P[13] = y - T[2]; P[14] = over;
  P[25] = over < -0.06 && T[3] > 0.12 ? 1 : 0;
  P[29] += (P[25] - P[29]) * (1 - Math.exp(-5 * dt));
  const deep = T[3] > 0.12 ? (0.2 - over) * 2.2 : 0;
  // nectar: low over the flowers (their patches are the terrain map's) the butterfly drinks on the wing, and flies the faster for it a while
  const on = over < 1.8 && T[4] > 0.4 ? 1 : 0;
  P[15] += (on - P[15]) * (1 - Math.exp(-(on > 0 ? 2.5 : 0.6) * dt));

  // wings and body
  P[11] += (flap - P[11]) * (1 - Math.exp(-14 * dt));
  P[10] += dt * (44 + 26 * P[11]);
  P[12] += ((tuck ? 1.32 : 0.2 + 0.07 * Math.sin(ctx.time * 2.1)) - P[12]) * (1 - Math.exp(-11 * dt));
  const bank = P[16] * 0.32;
  P[9] += ((bank > 1.15 ? 1.15 : bank < -1.15 ? -1.15 : bank) - P[9]) * (1 - Math.exp(-9 * dt));
  const lift = 0.3 * P[11];                         // on beating wings the body hangs a little nose-up
  let bx = hx, by = hy + lift, bz = hz;
  l = Math.sqrt(bx * bx + by * by + bz * bz);
  BF[0] = x; BF[1] = y; BF[2] = z; BF[3] = P[10];
  BF[4] = bx / l; BF[5] = by / l; BF[6] = bz / l; BF[7] = P[9];
  BF[8] = P[11]; BF[11] = 1 - P[11];
  BF[12] = P[12];

  // The camera: behind and a little above, looking where the player aims; it gives way when the butterfly speeds up. It never goes
  // down into the grass: over the top of it (`eye`, smooth) its height bends off softly, and from there it looks down at the
  // butterfly, a little farther back. (It used to fall in after the butterfly, strike the floor and be thrown up again; and its
  // tilt was what was left of the way down after each frame, so that it shook with every uneven frame.)
  // All of it moves by the exact solution for the step, whatever the step is: a lag that depends on the frame's length is a shake.
  CM[6] += ((deep < 0 ? 0 : deep > 1 ? 1 : deep) - CM[6]) * (1 - Math.exp(-3 * dt));
  let D = 0.62 + P[28] + 0.8 * CM[6], H = 0.17 + 0.3 * P[28];
  // The trunk: where it would stand between them the camera draws in toward the butterfly, along its own line, so that the
  // butterfly stays in the middle (pushed aside, it lost it out of the picture). It lets go softly at the trunk's side and over it.
  const tr = groundY0 + 7.5 - P[18], rr2 = x * x + z * z, R = Math.min(1.7 * (tr < 0 ? 0 : tr > 2 ? 1 : tr * 0.5), Math.max(Math.sqrt(rr2) - 0.1, 0)), aa = ax * ax + az * az + 1e-4, xa = x * ax + z * az, h2 = rr2 - xa * xa / aa;
  let cut = 1;
  if (xa > 0 && h2 < R * R) {
    const t = (xa - Math.sqrt(aa * (R * R - h2))) / aa, m = (R - Math.sqrt(Math.max(h2, 0))) * 2.5;
    if (t < D) cut = 1 + (Math.max(t, 0.1) / D - 1) * (m > 1 ? 1 : m);
  }
  CM[9] += (cut - 1 - CM[9]) * (1 - Math.exp(-14 * dt));       // (0 = at its full distance)
  H -= 0.35 * CM[9]; D *= 1 + CM[9];
  const gx = x - ax * D, gz = z - az * D, e1 = Math.exp(-26 * dt), wx = (gx - CM[0]) / dt / 26, wz = (gz - CM[2]) / dt / 26;
  let cx = gx - wx + (P[17] - CM[0] + wx) * e1, cz = gz - wz + (P[19] - CM[2] + wz) * e1;
  CM[0] = gx; CM[2] = gz;
  // (and if the lag has let it into the wood in a quick turn: out of it, toward the butterfly)
  const rc = 0.92 * R, c2 = cx * cx + cz * cz - rc * rc;
  if (c2 < 0) {
    const ex = x - cx, ez = z - cz, A = ex * ex + ez * ez + 1e-6, B = cx * ex + cz * ez, q = Math.min((Math.sqrt(B * B - A * c2) - B) / A, 1);
    cx += ex * q; cz += ez * q;
  }
  T[0] = cx; T[1] = cz; lowest();
  const low = T[5];
  const free = y - ay * D + H, up = free - low, gy = low + 0.5 * (up + Math.sqrt(up * up + 0.3));
  const wy = (gy - CM[1]) / dt, O = 20, e2 = Math.exp(-O * dt), r0 = P[18] - CM[1] + 2 * wy / O, q0 = CM[3] - wy, m0 = (q0 + O * r0) * dt;
  let cy = gy - 2 * wy / O + (r0 + m0) * e2;
  CM[3] = wy + (q0 - O * m0) * e2; CM[1] = gy;
  P[17] = cx; P[18] = cy; P[19] = cz;
  const dev = cy - free, tl = (dev > 0 ? 0.42 : 0.12) * Math.atan2(dev, D), O2 = 9, e3 = Math.exp(-O2 * dt), wt = (tl - CM[8]) / dt, r3 = CM[4] - CM[8] + 2 * wt / O2, q3 = CM[5] - wt, m3 = (q3 + O2 * r3) * dt;
  CM[4] = tl - 2 * wt / O2 + (r3 + m3) * e3; CM[5] = wt + (q3 - O2 * m3) * e3; CM[8] = tl;
  const tilt = pitch - CM[4];                       // (straight down is as far as it goes: beyond it the picture stood on its head)
  cam[0] = cx; cam[1] = cy; cam[2] = cz; cam[3] = yaw; cam[4] = P[30] = tilt > 1.5 ? 1.5 : tilt < -1.5 ? -1.5 : tilt;
}

// For a game's warm-up: put the player where the flight takes a turn it seldom takes (the trunk, a boulder, the edge,
// the ceiling, the ground, deep in the grass, a glide on a tail wind), one place for each j.
export function warmFlight(j) {
  const c = j % 8, i = (j >> 3) % ROCKS.length * 4;
  if (c === 0) { placePlayer(0.3, 1, 0.2, j, 9); }
  else if (c === 1) { placePlayer(RK[i] + 0.1, 0.3, RK[i + 2] + 0.1, j, 9); P[1] = RK[i + 1] + 0.1; }
  else if (c === 2) { placePlayer(WORLD.R + 3, 2, 7, j, 9); }
  else if (c === 3) { placePlayer(9, 2, 7, j, 9); P[1] = 45; }
  else if (c === 4) { placePlayer(30, 2, 30, j, 9); P[1] -= 3; P[4] = -0.8; if (j & 8) { placePlayer(30, 0.08, 30, j, 1.2); P[4] = -0.99; P[3] = 0.1; P[5] = 0; } }
  else if (c === 5) { placePlayer(40, 0.05, 40, j, 3); P[8] = -0.2; IN[2] = 1; IN[3] = 0; }
  else if (c === 6) { placePlayer(40, 6, 40, j, 4); P[21] = 3; IN[2] = 0; IN[3] = 0; }
  else { placePlayer(0, 1, 0, j, 0); }
}

// The butterflies of BF, drawn with the meadow's own wings and bodies.
export async function createFlock(ctx) {
  const { device } = ctx;
  const module = shader(device, flight, 'flight');
  const bgl = device.createBindGroupLayout({ entries: [{ binding: 1, visibility: GPUShaderStage.VERTEX, buffer: {} }] });
  const buf = device.createBuffer({ size: BF.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 1, resource: { buffer: buf } }] });
  const over1 = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const [wing, tube, back, through] = await Promise.all([
    ctx.mainPipeline({ label: 'game-wing', module, vs: 'vsGWing', fs: 'fsWing', layouts: [bgl] }),
    ctx.mainPipeline({ label: 'game-tube', module, vs: 'vsGTube', fs: 'fsTube', layouts: [bgl] }),
    ctx.mainPipeline({ label: 'game-back', module, vs: 'vsBack', fs: 'fsBack', layouts: [bgl], depthWrite: false, blend: { color: over1, alpha: over1 } }),
    ctx.mainPipeline({ label: 'game-through', module, vs: 'vsThrough', fs: 'fsThrough', layouts: [bgl], depthWrite: false, depthCompare: 'less', blend: { color: over1, alpha: over1 } }),
  ]);
  return {
    name: 'flock',
    compute() { ctx.queue.writeBuffer(buf, 0, BF); },
    draw(pass) {
      const n = CNT[0];
      if (n === 0) return;
      pass.setPipeline(wing); pass.setBindGroup(1, bg); pass.draw(120, 2 * n);
      pass.setPipeline(tube); pass.draw(960, n); pass.draw(960, n, 0, 1024); pass.draw(192, 2 * n, 0, GAME_N);
    },
    drawTransparent(pass) {
      const n = CNT[0];
      if (n > 1) { pass.setPipeline(back); pass.setBindGroup(1, bg); pass.draw(6, n - 1, 0, 1); pass.setPipeline(through); pass.draw(6, n - 1, 0, 1); }
    },
  };
}

// Keys and mouse into IN. `press(code)` is told of every key or button going down ('Mouse0' ...).
export function bindInput(canvas, press) {
  // What is held, by name: two keys for the same thing (Space and the mouse button) must not let go for each other,
  // and a key let go that was never seen pressed (after a blur) must not count.
  const held = new Set(), ACT = { Space: 2, KeyW: 2, Mouse0: 2, ShiftLeft: 3, ShiftRight: 3, KeyS: 3, Mouse2: 3, KeyA: 4, ArrowLeft: 4, KeyD: 5, ArrowRight: 5, ArrowUp: 6, ArrowDown: 7 };
  const set = (code, v) => {
    if (v) held.add(code); else held.delete(code);
    IN.fill(0, 2, 8);
    for (const c of held) if (ACT[c]) IN[ACT[c]] = 1;
    IN[12] = held.size;
  };
  addEventListener('keydown', e => { if (!e.repeat) { if (ACT[e.code] > 3) IN[11] = 0; set(e.code, 1); press(e.code, e.key); } if (ACT[e.code]) e.preventDefault(); });
  addEventListener('keyup', e => { set(e.code, 0); if (ACT[e.code]) e.preventDefault(); });
  addEventListener('blur', () => { held.clear(); IN.fill(0, 0, 8); IN[15] = 0; IN[9] = IN[10] = IN[11] = 0; IN[12] = 0; });
  addEventListener('mousedown', e => { set('Mouse' + e.button, 1); press('Mouse' + e.button, ''); });
  addEventListener('mouseup', e => set('Mouse' + e.button, 0));
  addEventListener('contextmenu', e => e.preventDefault());
  addEventListener('mousemove', e => {
    if (document.pointerLockElement === canvas) { IN[0] += e.movementX; IN[1] += e.movementY; }
    else if (!e.target.closest || !e.target.closest('#vol')) IN[11] = 1;
    IN[9] = e.clientX / innerWidth * 2 - 1; IN[10] = e.clientY / innerHeight * 2 - 1;
  });
  document.addEventListener('pointerlockchange', () => { IN[8] = document.pointerLockElement === canvas ? 1 : 0; IN[11] = 0; });
}
