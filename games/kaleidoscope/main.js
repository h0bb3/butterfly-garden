// Kaleidoscope: wake the sleeping butterflies, lead them home to the oak before night, and keep them from the
// kites. (A group of butterflies is called a kaleidoscope.) The rules are arithmetic on typed arrays, as the
// meadow's own frame is: nothing here allocates while the game is flown, except a text when something happens.
import { start } from '../../src/core/engine.js';
import { createGround } from '../../src/ground.js';
import { createRocks } from '../../src/rocks.js';
import { createBackdrop } from '../../src/backdrop.js';
import { createTree } from '../../src/tree.js';
import { createGrass } from '../../src/grass.js';
import { createFlowers } from '../../src/flowers.js';
import { createFauna } from '../../src/fauna.js';
import { createClouds } from '../../src/clouds.js';
import { createVolumetric } from '../../src/volumetric.js';
import { createParticles } from '../../src/particles.js';
import { createAudio } from '../../src/audio.js';
import { shader } from '../../src/core/gpu.js';
import { rings, hunt } from '@shaders';
import { P, IN, BF, CNT, GQ, ground, initFlight, placePlayer, flightStep, createFlock, bindInput } from './flight.js';

const $ = id => document.getElementById(id);
const DAY = 180, DUSK = 35, GOAL = 20, NF = 40, NS = 20, NC = 5, NH = 3, RING_N = 8;
const HOME = [6.5, 2.6, 5.2, 2.6];                // home: a ring of light under the oak's crown (x, over the ground, z, radius)
const SPEC = [0, 2, 3, 4];
const FL = new Float64Array(NF * 8);              // followers: pos xyz, heading xyz, wing phase, species
const SL = new Float64Array(NS * 5);              // sleepers: pos xyz, species, asleep 0/1; four to a cluster
const CL = new Float64Array(NC * 2);              // the clusters: x, z
// kites: 0-2 pos | 3-5 heading | 6 state (0 circling, 3 marking its prey, 1 stooping, 2 pulling out) | 7 timer | 8 speed
//        9 wing phase | 10 bank | 11 circle angle | 12 seconds in this state | 13 seconds it has hung in front | 14 seconds its prey has been out of sight
const HK = new Float64Array(NH * 16);
const HU = new Float32Array(4 * 16), SU = new Float32Array(32 * 4), RU = new Float32Array(RING_N * 12), MU = new Float32Array(4 * 8), LU = new Float32Array(4 * 4);
const PJ = new Float64Array(4);
// S: 0 state (0 title, 1 flying, 2 over, 3 paused) | 1 daylight (s) | 2 score | 3 followers | 4 brought home | 5 biggest group
//    6 warm-up 0/1 | 7 lost to the kites | 8 seconds since the last homecoming | 9 how scattered the group is 0..1
//    10 seconds since the state changed | 11 seconds flown | 12 sheltered 0/1 | 13 a kite: 0 none, 1 marking, 2 stooping
//    14 its index | 15 seconds since a kite took one | 16-18 where
const S = new Float64Array(24);
const SHOWN = new Int32Array(8).fill(-1);
let canvas, hud, ov, msg, extra, flash, sfx = null, out = null, flashT = 0, flashK = 0, everLocked = false, C = null, homeY = 0, baseY = 0;

let seed = 7;
const rnd = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };

// Four new sleepers close together: at fx, fz if `put`, else somewhere on the grass away from the player and the others.
function cluster(c, put, fx, fz) {
  let x = fx, z = fz;
  for (let n = 0; n < 30 && !put; n++) {
    const a = rnd() * 6.2832, r = 15 + 50 * Math.sqrt(rnd());
    x = Math.cos(a) * r; z = Math.sin(a) * r;
    const dx = x - P[0], dz = z - P[2];
    let ok = dx * dx + dz * dz > 225 ? 1 : 0;
    for (let j = 0; j < NC; j++) { const ex = CL[j * 2] - x, ez = CL[j * 2 + 1] - z; if (j !== c && ex * ex + ez * ez < 196) ok = 0; }
    if (ok) break;
  }
  CL[c * 2] = x; CL[c * 2 + 1] = z;
  for (let m = 0; m < 4; m++) {
    const o = (c * 4 + m) * 5;
    let sx = x, sz = z;
    for (let n = 0; n < 8; n++) {
      const a = rnd() * 6.2832, r = 1.2 + 3.3 * rnd();
      sx = x + Math.cos(a) * r; sz = z + Math.sin(a) * r;
      GQ[0] = sx; GQ[1] = sz; ground();
      if (GQ[3] > 0.2) break;
    }
    GQ[0] = sx; GQ[1] = sz; ground();
    SL[o] = sx; SL[o + 1] = GQ[2] + GQ[3] + 0.04; SL[o + 2] = sz; SL[o + 3] = SPEC[rnd() * 4 | 0]; SL[o + 4] = 1;
  }
}
function reset() {
  seed = 7;
  placePlayer(20, 2.2, 26, Math.atan2(-20, 26) + 0.9, 6);
  S.fill(0, 1); S[1] = DAY; S[8] = 9; S[15] = 9;
  SHOWN.fill(-1);
  CL.fill(1e4);
  cluster(0, 1, P[0] + P[3] * 17, P[2] + P[5] * 17);                    // the first four straight ahead
  for (let c = 1; c < NC; c++) cluster(c, 0, 0, 0);
  for (let i = 0; i < NH; i++) { const o = i * 16; HK.fill(0, o, o + 16); HK[o + 1] = baseY + 16; HK[o + 7] = 16 + 9 * i; HK[o + 8] = 9; HK[o + 11] = i * 2.1; HK[o + 3] = 1; HK[o] = Math.cos(i * 2.1) * 30; HK[o + 2] = Math.sin(i * 2.1) * 30; }
}

// ---- sound: the game's own few notes, beside the meadow's (M mutes both; the choice is the meadow's 'bm-sound') ----
function tone(f0, f1, dur, vol, type, delay, pan) {
  if (!sfx) return;
  const t = sfx.currentTime + (delay || 0), o = sfx.createOscillator(), g = sfx.createGain();
  o.type = type || 'sine'; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0005, t + dur);
  let n = o.connect(g);
  if (pan && sfx.createStereoPanner) { const sp = sfx.createStereoPanner(); sp.pan.value = pan; n = n.connect(sp); }
  n.connect(out); o.start(t); o.stop(t + dur + 0.05);
}
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24, 26, 28, 31];
const note = i => 523.25 * Math.pow(2, SCALE[Math.min(i, SCALE.length - 1)] / 12);
// a line in the middle of the screen; one about a kite (`kite`) is not pushed aside by one about anything else
function say(text, color, kite) {
  if (!kite && flashK && flashT > 0.5) return;
  flash.textContent = text; flash.style.color = color || '#fff8e6'; flash.style.opacity = 1; flashT = kite ? 2.4 : 1.8; flashK = kite ? 1 : 0;
}
// a kite's cry, from the side it is on: a long falling whistle when it marks its prey, two short ones when it stoops
function cry(i, stoop) {
  if (!sfx) return;
  const G = C.G, o = i * 16, side = (HK[o] - P[17]) * G[100] + (HK[o + 1] - P[18]) * G[101] + (HK[o + 2] - P[19]) * G[102];
  const pan = side > 12 ? 0.8 : side < -12 ? -0.8 : side / 15;
  if (stoop) { tone(3100, 2300, 0.16, 0.12, 'sine', 0, pan); tone(3100, 2100, 0.22, 0.12, 'sine', 0.2, pan); }
  else { tone(2500, 2900, 0.12, 0.1, 'sine', 0, pan); tone(2900, 1500, 0.75, 0.13, 'sine', 0.12, pan); tone(2940, 1520, 0.75, 0.05, 'triangle', 0.12, pan); }
}

function rules(ctx) {
  // (a frame can come with dt = 0: dividing by it made every kite's bank NaN, and a bird with a NaN in its frame is not drawn at all)
  const dt = ctx.dt > 1e-4 ? ctx.dt : 1e-4, t = ctx.time, x = P[0], y = P[1], z = P[2];
  S[1] -= dt; S[8] += dt; S[11] += dt; S[15] += dt; S[9] *= Math.exp(-1.4 * dt);
  const n = 1 - S[1] / DUSK;
  ctx.NS[1] = n < 0 ? 0 : n > 1 ? 1 : n;
  // in the grass or under the oak's crown no kite can see the butterflies
  const rr = Math.sqrt(x * x + z * z);
  S[12] = P[25] > 0 || (rr < 9 && P[13] < 6) ? 1 : 0;

  // wake a sleeper by flying through its column of light, at any height up to 4 m
  let nf = S[3] | 0;
  for (let i = 0; i < NS; i++) {
    const o = i * 5, dx = SL[o] - x, dy = SL[o + 1] - y, dz = SL[o + 2] - z;
    if (SL[o + 4] > 0 && dx * dx + dz * dz < 5.3 && dy > -4 && dy < 1 && nf < NF) {
      const f = nf * 8, c = (i >> 2) * 20;
      FL[f] = SL[o]; FL[f + 1] = SL[o + 1]; FL[f + 2] = SL[o + 2]; FL[f + 3] = P[3]; FL[f + 4] = 0; FL[f + 5] = P[5]; FL[f + 6] = i * 1.7; FL[f + 7] = SL[o + 3];
      nf++; S[3] = nf; SL[o + 4] = 0;
      if (SL[c + 4] + SL[c + 9] + SL[c + 14] + SL[c + 19] === 0) cluster(i >> 2, 0, 0, 0);     // all four awake: four more fall asleep elsewhere
      if (!S[6]) { tone(note(Math.min(nf - 1, 13)), note(Math.min(nf - 1, 13)), 0.5, 0.09, 'triangle'); say(nf + (nf === 1 ? ' butterfly follows you' : ' butterflies follow you')); }
    }
  }
  // the followers: a loose cloud around and behind the player, the newest outermost; the camera draws back to keep
  // them in view, and the more they are the more wind they make together
  const hx = P[3], hy = P[4], hz = P[5], hl = Math.sqrt(hx * hx + hz * hz) + 1e-6, rx = -hz / hl, rz = hx / hl;
  const ux = -hy * hx / hl, uy = hl, uz = -hy * hz / hl;
  const back = nf > 0 ? 0.3 + 0.33 * Math.sqrt(nf) : 0, wide = 1 + 2.2 * S[9];
  P[28] += (back - P[28]) * (1 - Math.exp(-2 * dt));
  P[21] = (nf > 0 ? (nf > 12 ? 3.6 : 0.6 + 0.25 * nf) : 0) + 1.2 * P[15];
  for (let i = 0; i < nf; i++) {
    const f = i * 8, w = t * 2.3 + i * 2.4, a = i * 2.39996 + 0.6 * Math.sin(t * 0.7 + i), rad = 0.17 * Math.sqrt(i + 1.5) * wide, bk = 0.12 + 0.07 * Math.sqrt(i + 1);
    const ox = Math.cos(a) * rad + Math.sin(w) * 0.07, oy = Math.sin(a) * rad * 0.7 + Math.sin(w * 1.31) * 0.07;
    const tx = x - hx * bk + rx * ox + ux * oy, ty = y - hy * bk + uy * oy, tz = z - hz * bk + rz * ox + uz * oy;
    const k = 1 - Math.exp(-(7.5 - (i % 3)) * dt);
    const nx = FL[f] + (tx - FL[f]) * k, ny = FL[f + 1] + (ty - FL[f + 1]) * k, nz = FL[f + 2] + (tz - FL[f + 2]) * k;
    const dx = nx - FL[f], dy = ny - FL[f + 1], dz = nz - FL[f + 2];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 1e-5) { const q = 1 - Math.exp(-10 * dt); FL[f + 3] += (dx / l - FL[f + 3]) * q; FL[f + 4] += (dy / l - FL[f + 4]) * q; FL[f + 5] += (dz / l - FL[f + 5]) * q; }
    FL[f] = nx; FL[f + 1] = ny; FL[f + 2] = nz; FL[f + 6] += dt * (58 + (i % 5) * 4);
  }
  // home: into the ring of light under the oak with a group
  {
    const dx = x - HOME[0], dy = y - homeY, dz = z - HOME[2];
    if (dx * dx + dy * dy + dz * dz < HOME[3] * HOME[3] && nf > 0) {
      const pts = nf * (nf + 1) * 50, was = S[4];
      S[2] += pts; S[4] += nf; if (nf > S[5]) S[5] = nf;
      if (!S[6]) {
        for (let i = 0; i < (nf < 10 ? nf : 10); i++) tone(note(i), note(i), 0.7, 0.08, 'triangle', i * 0.07);
        say(was < GOAL && S[4] >= GOAL ? GOAL + ' are home! Every one after counts too' : nf + ' home  +' + pts.toLocaleString('en'), '#ffe9a8');
      }
      S[3] = 0; nf = 0; S[8] = 0;
    }
  }
  // the kites: they circle, one marks the group (it comes round in front of it and calls), then it stoops at the last
  // in line. A butterfly alone is not worth a kite's while.
  S[13] = 0;
  const wave = 1 + (S[11] > 45 || nf >= 8 ? 1 : 0) + (S[11] > 100 || nf >= 16 ? 1 : 0);
  const L = ctx.sunDir, lx = L[0] / L[1] * 0.5, lz = L[2] / L[1] * 0.5;
  for (let i = 0; i < NH; i++) {
    const o = i * 16;
    let px = HK[o], py = HK[o + 1], pz = HK[o + 2], dx = HK[o + 3], dy = HK[o + 4], dz = HK[o + 5], st = HK[o + 6], sp = HK[o + 8];
    const f = (nf - 1) * 8, gx = nf > 0 ? FL[f] : x, gy = nf > 0 ? FL[f + 1] : y, gz = nf > 0 ? FL[f + 2] : z;
    let wx = 0, wy = 0, wz = 0, turn = 1.2;
    HK[o + 12] += dt;
    if (st === 0) {                               // circling over the meadow, low enough to be seen
      HK[o + 11] += dt * 0.22;
      const a = HK[o + 11], cr = 30 + 6 * i;
      wx = Math.cos(a) * cr - px; wy = baseY + 15 + 2.5 * i - py; wz = Math.sin(a) * cr - pz;
      sp += (9 - sp) * (1 - Math.exp(-dt));
      if (nf > 0) HK[o + 7] -= dt * (1 + 0.05 * nf);        // a big group draws them sooner
      if (HK[o + 7] <= 0 && i < wave && nf > 0 && !S[12] && S[11] > 8 && S[1] > 3) { st = 3; HK[o + 12] = HK[o + 13] = HK[o + 14] = 0; if (!S[6]) { cry(i, 0); say('a kite has seen you', '#ffc08a', 1); } }
    } else if (st === 3) {                        // marking: round to the front of the group and above it, where it is seen; it hangs there a moment, then stoops
      wx = x + hx / hl * 19 - px; wy = y + 5.5 - py; wz = z + hz / hl * 19 - pz;
      const d = Math.sqrt(wx * wx + wy * wy + wz * wz);
      sp += ((d < 5 ? P[6] + d : 27) - sp) * (1 - Math.exp(-2.5 * dt));
      turn = 3;
      if (S[13] < 1) { S[13] = 1; S[14] = i; }
      if (d < 5) HK[o + 13] += dt;
      HK[o + 14] = S[12] ? HK[o + 14] + dt : 0;
      if (nf === 0 || HK[o + 14] > 0.8) {         // nothing to take, or the group has gone to ground: it gives up
        st = 2; HK[o + 7] = 8 + 5 * rnd();
        if (!S[6] && nf > 0) say('it lost sight of you', '#cfe8ff', 1);
      } else if (HK[o + 13] > 0.8 || HK[o + 12] > 5) { st = 1; HK[o + 12] = 0; if (!S[6]) { cry(i, 1); say('it dives!  down into the grass', '#ff9d8a', 1); } }
    } else if (st === 1) {                        // the stoop: wings swept, straight at its prey
      wx = gx - px; wy = gy - py; wz = gz - pz;
      const d = Math.sqrt(wx * wx + wy * wy + wz * wz);
      sp += (21 - sp) * (1 - Math.exp(-1.6 * dt));
      turn = d < 6 ? 0.9 : 2.4;                   // close in it is committed: a late swerve shakes it off
      S[13] = 2; S[14] = i;
      GQ[0] = px; GQ[1] = pz; ground();
      if (d < 0.6 && nf > 0) {                    // it took the last in line
        S[16] = gx; S[17] = gy; S[18] = gz; S[15] = 0; S[9] = 1;
        nf--; S[3] = nf; S[7]++;
        if (!S[6]) { tone(300, 90, 0.25, 0.16, 'sawtooth'); say('a kite took one', '#ff9d8a', 1); }
        st = 2; HK[o + 7] = 9 + 5 * rnd();
      } else if (S[12] || nf === 0 || (dx * wx + dy * wy + dz * wz < 0 && d > 2) || py < GQ[2] + GQ[3] + 0.25) {
        st = 2; HK[o + 7] = 8 + 5 * rnd();
        if (!S[6] && d < 7 && nf > 0) say(S[12] ? 'it lost sight of you' : 'it missed', '#cfe8ff', 1);
      }
    } else {                                      // pulling out, back up
      wx = dx; wy = 0.9; wz = dz;
      sp += (11 - sp) * (1 - Math.exp(-1.2 * dt));
      turn = 2.2;
      if (py > baseY + 13) st = 0;
    }
    let l = Math.sqrt(wx * wx + wy * wy + wz * wz);
    if (l > 1e-4) {
      const k = 1 - Math.exp(-turn * dt), ox = dx, oz = dz;
      dx += (wx / l - dx) * k; dy += (wy / l - dy) * k; dz += (wz / l - dz) * k;
      l = Math.sqrt(dx * dx + dy * dy + dz * dz); dx /= l; dy /= l; dz /= l;
      const bank = (ox * dz - oz * dx) / dt * 0.5;
      HK[o + 10] += ((bank > 1 ? 1 : bank < -1 ? -1 : bank) - HK[o + 10]) * (1 - Math.exp(-4 * dt));
    }
    px += dx * sp * dt; py += dy * sp * dt; pz += dz * sp * dt;
    HK[o] = px; HK[o + 1] = py; HK[o + 2] = pz; HK[o + 3] = dx; HK[o + 4] = dy; HK[o + 5] = dz; HK[o + 6] = st; HK[o + 8] = sp; HK[o + 9] += dt * 14;
    const u = i * 16;
    HU[u] = px; HU[u + 1] = py; HU[u + 2] = pz; HU[u + 3] = HK[o + 9];
    // hanging in front of the group it rears up against the wind, wings spread and beating: its whole shape shows
    const rear = st === 3 ? (HK[o + 13] > 0.4 ? 1 : HK[o + 13] * 2.5) : 0, ry = dy + 2.2 * rear, rl = Math.sqrt(dx * dx + ry * ry + dz * dz);
    HU[u + 4] = dx / rl; HU[u + 5] = ry / rl; HU[u + 6] = dz / rl; HU[u + 7] = HK[o + 10];
    HU[u + 8] = 1.25; HU[u + 9] = st === 1 ? 0 : st === 2 ? 1 : rear > 0 ? 0.6 + 0.4 * rear : 0.25 + 0.25 * Math.sin(t * 0.7 + i);
    // its shadow on the grass, where the sun's ray through it comes down (steeper than the evening sun, to keep it near)
    GQ[0] = px; GQ[1] = pz; ground();
    const h = py - GQ[2] - GQ[3], sx = px - lx * h, sz = pz - lz * h;
    GQ[0] = sx; GQ[1] = sz; ground();
    HU[u + 10] = h > 40 ? 0.2 : 0.72 - 0.013 * h;
    HU[u + 12] = sx; HU[u + 13] = GQ[2] + GQ[3] + 0.1; HU[u + 14] = sz; HU[u + 15] = 2.2 + 0.06 * (h > 0 ? h : 0);
  }
  if (S[1] <= 0 && !S[6]) over();

  // what is drawn: the followers and the sleepers after the player, the columns of light, the ring home and the bursts
  let b = 16, ns = 0;
  for (let i = 0; i < nf; i++, b += 16) {
    const f = i * 8;
    BF[b] = FL[f]; BF[b + 1] = FL[f + 1]; BF[b + 2] = FL[f + 2]; BF[b + 3] = FL[f + 6];
    const l = Math.sqrt(FL[f + 3] * FL[f + 3] + FL[f + 4] * FL[f + 4] + FL[f + 5] * FL[f + 5]) + 1e-6;
    BF[b + 4] = FL[f + 3] / l; BF[b + 5] = FL[f + 4] / l + 0.3; BF[b + 6] = FL[f + 5] / l; BF[b + 7] = 0;
    BF[b + 8] = 1; BF[b + 9] = FL[f + 7]; BF[b + 10] = 1; BF[b + 11] = 0; BF[b + 12] = 0;
  }
  for (let i = 0; i < NS; i++) {
    const o = i * 5, a = i * 2.39;
    SU[i * 4] = SL[o]; SU[i * 4 + 1] = SL[o + 1]; SU[i * 4 + 2] = SL[o + 2]; SU[i * 4 + 3] = SL[o + 4] > 0 ? (nf < NF ? 1 : 0.2) : 0;
    if (SL[o + 4] <= 0) continue;
    BF[b] = SL[o]; BF[b + 1] = SL[o + 1]; BF[b + 2] = SL[o + 2]; BF[b + 3] = 0;
    BF[b + 4] = Math.cos(a) * 0.98; BF[b + 5] = 0.2; BF[b + 6] = Math.sin(a) * 0.98; BF[b + 7] = 0;
    const open = Math.sin(t * 1.1 + i * 2.2);
    BF[b + 8] = 0; BF[b + 9] = SL[o + 3]; BF[b + 10] = 1.15; BF[b + 11] = 1; BF[b + 12] = 1.46 - 1.0 * (open > 0.5 ? (open - 0.5) * 2 : 0);
    b += 16; ns++;
  }
  CNT[0] = 1 + nf + ns;
  const night = ctx.NS[0];
  for (let j = 0; j < 3; j++) {
    // 0 the ring home | 1 the burst when a group comes home | 2 the burst where a kite took one
    const o = j * 12, cx = j === 2 ? S[16] : HOME[0], cy = j === 2 ? S[17] : homeY, cz = j === 2 ? S[18] : HOME[2], age = j === 2 ? S[15] : S[8];
    RU[o] = cx; RU[o + 1] = cy; RU[o + 2] = cz; RU[o + 3] = j === 0 ? HOME[3] : j === 1 ? HOME[3] * (1 + age * 2.5) : 0.3 + age * 3;
    const nx = P[17] - cx, ny = P[18] - cy, nz = P[19] - cz, nl = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6;
    RU[o + 4] = nx / nl; RU[o + 5] = ny / nl; RU[o + 6] = nz / nl;      // it faces the eye: a place to reach, from any side
    RU[o + 7] = (j === 0 ? (nf > 0 ? 1.3 + 0.35 * Math.sin(t * 5) : 0.4) : age < 0.6 ? 2.5 * (1 - age / 0.6) : 0) * (1.6 - 1.2 * night);
    RU[o + 8] = j === 2 ? 1 : 1 - 0.55 * night; RU[o + 9] = j === 2 ? 0.16 : 0.62 + 0.1 * night; RU[o + 10] = j === 2 ? 0.08 : 0.2 + 0.8 * night; RU[o + 11] = t;
  }
  // a glow on the grass that hides the leader and the last in line
  LU[0] = x; LU[1] = y; LU[2] = z; LU[3] = 0.55;
  { const f = (nf - 1) * 8; LU[4] = nf > 0 ? FL[f] : 0; LU[5] = nf > 0 ? FL[f + 1] : 0; LU[6] = nf > 0 ? FL[f + 2] : 0; LU[7] = nf > 0 ? 0.5 : 0; }
  signs(ctx, nf, t);
}

// Where x, y, z is on the screen -> PJ: 0, 1 the place (-1..1; pushed far out along its direction when it is behind) | 2 in view 0/1
function proj(G, x, y, z) {
  const cx = G[0] * x + G[4] * y + G[8] * z + G[12], cy = G[1] * x + G[5] * y + G[9] * z + G[13], cw = G[3] * x + G[7] * y + G[11] * z + G[15];
  if (cw > 0.05) { PJ[0] = cx / cw; PJ[1] = cy / cw; PJ[2] = PJ[0] > -0.93 && PJ[0] < 0.93 && PJ[1] > -0.9 && PJ[1] < 0.8 ? 1 : 0; }
  else { const l = Math.sqrt(cx * cx + cy * cy) + 1e-6; PJ[0] = cx / l * 50; PJ[1] = cy / l * 50 - 5; PJ[2] = 0; }
}
// One sign into MU: on the thing itself while it is in view (if `onIt`), else at the screen's edge, pointing to it.
function sign(slot, kind, G, x, y, z, alpha, onIt, size) {
  const o = slot * 8;
  proj(G, x, y, z);
  if (PJ[2] > 0) {
    MU[o] = PJ[0]; MU[o + 1] = PJ[1]; MU[o + 2] = size; MU[o + 3] = onIt > 0 ? kind : 0; MU[o + 4] = 0; MU[o + 5] = alpha; MU[o + 6] = 0;
    return;
  }
  const ax = PJ[0] < 0 ? -PJ[0] : PJ[0], ay = PJ[1] < 0 ? -PJ[1] : PJ[1], sx = 0.88 / (ax + 1e-6), sy = (PJ[1] > 0 ? 0.66 : 0.76) / (ay + 1e-6), k = sx < sy ? sx : sy;
  MU[o] = PJ[0] * k; MU[o + 1] = PJ[1] * k; MU[o + 2] = kind === 2 ? 0.1 : 0.075; MU[o + 3] = kind;
  MU[o + 4] = Math.atan2(-PJ[0] * G[124] * G[127], PJ[1]); MU[o + 5] = alpha; MU[o + 6] = 1;
}
function signs(ctx, nf, t) {
  const G = ctx.G;
  // home, while a group follows
  if (nf > 0) sign(0, 1, G, HOME[0], homeY, HOME[2], 0.95, 0, 0.05); else MU[3] = 0;
  // the kite that is after the group: a frame around it in view, its wings at the edge when it is not
  if (S[13] > 0) { const o = S[14] * 16; sign(1, 2, G, HK[o], HK[o + 1], HK[o + 2], S[13] > 1 ? 0.75 + 0.25 * Math.sin(t * 18) : 0.9, 1, 0.09); } else MU[11] = 0;
  // the nearest sleeper, when none is in view
  let near = -1, best = 1e9, seen = 0;
  for (let i = 0; i < NS; i++) {
    const o = i * 5;
    if (SL[o + 4] <= 0) continue;
    const dx = SL[o] - P[0], dz = SL[o + 2] - P[2], d = dx * dx + dz * dz;
    if (d < best) { best = d; near = o; }
    if (d < 3600) { proj(G, SL[o], SL[o + 1] + 1, SL[o + 2]); if (PJ[2] > 0) seen = 1; }
  }
  if (near >= 0 && !seen && nf < NF) sign(2, 3, G, SL[near], SL[near + 1] + 1, SL[near + 2], 0.8, 0, 0.05); else MU[19] = 0;
}

function over() {
  S[0] = 2; S[10] = 0;
  const home = S[4], pts = Math.round(S[2]), was = +localStorage.getItem('bm-kaleidoscope') || 0, best = Math.max(was, pts);
  localStorage.setItem('bm-kaleidoscope', best);
  if (document.pointerLockElement) document.exitPointerLock();
  hud.style.opacity = 0; C.sense = 1;
  const name = home >= 45 ? 'a kaleidoscope' : home >= GOAL ? 'a swarm' : home >= 8 ? 'a flutter' : 'a few';
  msg.innerHTML = `Night has fallen. ${home >= GOAL ? 'They are home.' : S[3] > 0 ? 'The ' + S[3] + ' still with you are lost in the dark.' : ''}<br><i style="font-size:30px">${home}</i> ${home === 1 ? 'butterfly' : 'butterflies'} brought home${home > 0 ? ': ' + name : ''}${home < GOAL ? ' (' + GOAL + ' make a swarm)' : home < 45 ? ' (45 make a kaleidoscope)' : ''}<br>${pts.toLocaleString('en')} points${pts > was && was > 0 ? ', a new best' : ' &middot; best ' + best.toLocaleString('en')} &middot; biggest group ${S[5]} &middot; ${S[7]} lost to the kites`;
  extra.innerHTML = '<div class="go">click, or press Enter, to fly again</div>';
  ov.style.opacity = 1; ov.style.visibility = '';
  if (DEMO) setTimeout(go, 6000);
}

function orbit(cam, ctx) {
  const a = ctx.time * 0.06 + 0.9, x = Math.cos(a) * 38, z = Math.sin(a) * 38;
  GQ[0] = x; GQ[1] = z; ground();
  const y = GQ[2] + 4.5, dx = -x, dy = 9 - y, dz = -z;
  cam[0] = x; cam[1] = y; cam[2] = z; cam[3] = Math.atan2(dx, -dz); cam[4] = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz));
}

function showHud(ctx) {
  const sc = Math.round(S[2]), bar = Math.round(Math.max(0, S[1]) / DAY * 300), nf = S[3], st = S[13] > 1 ? 3 : S[13] > 0 ? 2 : S[12] ? 1 : 0;
  if (sc !== SHOWN[0] || S[4] !== SHOWN[2]) { SHOWN[0] = sc; SHOWN[2] = S[4]; $('sc').textContent = S[4] + ' / ' + GOAL; $('scl').textContent = 'home  ·  ' + sc.toLocaleString('en') + ' points'; }
  if (nf * 4 + st !== SHOWN[1]) {
    SHOWN[1] = nf * 4 + st; $('ch').textContent = nf;
    $('chn').textContent = nf === 0 ? 'with you' : st === 3 ? 'a kite is diving!' : st === 2 ? 'a kite has seen you' : (st === 1 ? 'hidden  ·  ' : '') + 'worth ' + (nf * (nf + 1) * 50).toLocaleString('en') + ' at the oak';
    $('chn').style.color = st === 3 ? '#ff8a70' : st === 2 ? '#ffc08a' : st === 1 ? '#bfe6a8' : '';
  }
  if (bar !== SHOWN[3]) { SHOWN[3] = bar; $('barf').style.transform = 'scaleX(' + bar / 300 + ')'; $('barl').textContent = S[1] < DUSK ? 'night is coming' : 'daylight'; }
  if (flashT > 0) { flashT -= ctx.dt; if (flashT <= 0) flash.style.opacity = 0; }
}

const Q = new URLSearchParams(location.search), DEMO = Q.has('demo'), STEP = Q.has('step'), BRAVE = Q.has('brave');
// ?demo: this flies instead of the player (and the warm-up flies with it: it takes every turn the rules have).
function bot(dt) {
  let tx = 0, ty = 0, tz = 0;
  if (S[3] >= 7 || (S[3] > 0 && S[1] < 22)) { tx = HOME[0]; ty = homeY; tz = HOME[2]; }
  else {
    let best = 1e9;
    for (let i = 0; i < NS; i++) {
      const o = i * 5, d = Math.hypot(SL[o] - P[0], SL[o + 2] - P[2]);
      if (SL[o + 4] > 0 && d < best) { best = d; tx = SL[o]; ty = SL[o + 1] + 0.5; tz = SL[o + 2]; }
    }
  }
  const dx = tx - P[0], dy = ty - P[1], dz = tz - P[2], dh = Math.hypot(dx, dz);
  const yaw = Math.atan2(dx, -dz);
  let pitch = Math.atan2(dy, dh + 0.5), hide = 0;
  if (P[13] < 0.4 && pitch < 0.15) pitch = 0.25;
  if (S[13] > 0 && S[3] > 0 && dh > 9 && !BRAVE) { hide = 1; pitch = P[14] > -0.1 ? -0.6 : 0; }      // a kite: down into the grass
  let e = yaw - P[7]; e = Math.atan2(Math.sin(e), Math.cos(e));
  const m = 4 * dt;
  P[7] += Math.max(-m, Math.min(m, e)); P[8] += Math.max(-m, Math.min(m, pitch - P[8]));
  IN[3] = (hide && P[14] > -0.1) || (dy < -4 && dh < -dy * 2) ? 1 : 0;
  IN[2] = !IN[3] && !hide && (P[6] < 7 || dy > 0.2) ? 1 : 0;
}

const game = {
  control(cam, ctx) {
    if (S[6]) {                                   // the warm-up: fly a round with the bot, and now and then by chance
      const k = S[11] * 60 | 0;
      if ((k >> 9) & 1) { IN[2] = (k >> 4) & 1; IN[3] = (k >> 6) & 1; IN[4] = (k >> 5) & 1; IN[8] = (k >> 7) & 1; IN[0] = (k % 13) - 6; IN[1] = (k % 7) - 3; IN[9] = (k % 11) / 5 - 1; }
      else { IN[4] = IN[8] = IN[0] = IN[1] = IN[9] = 0; bot(ctx.dt); }
      if (k % 900 === 899) placePlayer(k % 1800 > 900 ? 0.5 : 60, 1, k % 2700 > 900 ? 3 : 70, k, 9);      // into the trunk, out at the edge
      if (S[1] < 5) S[1] = DAY;
      flightStep(cam, ctx, 1); rules(ctx);
      return;
    }
    S[10] += ctx.dt;
    if (S[0] === 1 && STEP && IN[12] <= 0) { cam[0] = P[17]; cam[1] = P[18]; cam[2] = P[19]; cam[3] = P[7]; cam[4] = P[30]; IN[0] = IN[1] = 0; }   // ?step: time moves only while a key is held
    else if (S[0] === 1) { if (DEMO) bot(ctx.dt); flightStep(cam, ctx, 1); rules(ctx); showHud(ctx); }
    else if (S[0] === 3) { cam[0] = P[17]; cam[1] = P[18]; cam[2] = P[19]; cam[3] = P[7]; cam[4] = P[30]; }
    else orbit(cam, ctx);
  },
  begin(cam, ctx) {
    S[6] = 0; IN.fill(0); ctx.NS[0] = ctx.NS[1] = 0;
    reset(); S[0] = 0; CNT[0] = 0;
    $('nm').textContent = 'Kaleidoscope';
    msg.innerHTML = `Butterflies sleep in the meadow. Wake them, and lead them home to the oak before night: ${GOAL} make a swarm.`;
    extra.innerHTML = `<table><tr><td>Space &middot; left button</td><td>beat your wings: fly on, climb, rise out of the grass</td></tr><tr><td>let go</td><td>glide</td></tr><tr><td>Shift &middot; right button</td><td>fold your wings and dive, into the grass</td></tr><tr><td>mouse &middot; A D &middot; arrows</td><td>steer</td></tr></table>
<div class="lg"><span><svg viewBox="-10 -10 20 20"><path d="M0-9Q1.5-1.5 9 0Q1.5 1.5 0 9Q-1.5 1.5-9 0Q-1.5-1.5 0-9Z" fill="#fff1c4"/></svg>a sleeper: fly through its column of light and it follows you</span>
<span><svg viewBox="-10 -10 20 20"><circle r="6" fill="none" stroke="#ffc04d" stroke-width="2.6"/></svg>home: the ring of light under the oak. A big group counts for far more than two small ones</span>
<span><svg viewBox="-10 -10 20 20"><path d="M-8 2L0-4L8 2" fill="none" stroke="#ff4b2e" stroke-width="2.8"/></svg>a kite. Watch for its shadow and its cry: it takes the last in line. In the grass and under the oak it cannot see you</span></div>
<div class="go">click, or press Enter, to fly</div>`;
    ov.style.opacity = 1; ov.style.visibility = '';
    if (DEMO) go();
  },
};
function sound() {                                // the game's notes: after a click or a key, as the meadow's own
  if (sfx || !window.AudioContext) return;
  sfx = new AudioContext(); out = sfx.createGain(); out.connect(sfx.destination);
  out.gain.value = localStorage.getItem('bm-sound') === '0' ? 0 : 1;
}
function go() {
  if (S[0] === 0 || S[0] === 2) { if (S[0] === 2 && S[10] < 1.2) return; reset(); }
  S[0] = 1; S[10] = 0;
  $('keys').innerHTML = (STEP ? 'step mode: time moves only while a key is held (hold G to let it pass) &nbsp;·&nbsp; ' : DEMO ? 'demo: the game is flying itself &nbsp;·&nbsp; ' : '') + '<b>Space</b> beat wings &nbsp;·&nbsp; <b>let go</b> glide &nbsp;·&nbsp; <b>Shift</b> dive into the grass &nbsp;·&nbsp; <b>mouse, A D, arrows</b> steer &nbsp;·&nbsp; <b>P</b> pause &nbsp;·&nbsp; <b>M</b> sound';
  ov.style.opacity = 0; ov.style.visibility = 'hidden'; hud.style.opacity = 1; C.sense = 0.4;
  sound();
  const p = canvas.requestPointerLock && canvas.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}

async function createGame(ctx) {
  const { device } = ctx;
  C = ctx; canvas = ctx.canvas; hud = $('hud'); ov = $('o'); msg = $('m'); extra = $('x'); flash = $('flash');
  $('hl').innerHTML = '<span class="n" id="sc">0</span><span id="scl">home</span>'; $('hr').innerHTML = '<span class="n" id="ch">0</span><span id="chn">with you</span>';
  initFlight(ctx);
  baseY = ctx.heightAt(0, 0);
  homeY = ctx.heightAt(HOME[0], HOME[2]) + HOME[1];
  S[6] = 1; reset();
  const pause = () => { msg.innerHTML = 'paused'; extra.innerHTML = '<div class="go">click, or press Enter, to fly on</div>'; ov.style.opacity = 1; ov.style.visibility = ''; };
  bindInput(canvas, code => {
    if (code === 'KeyM' && out) out.gain.value = localStorage.getItem('bm-sound') === '0' ? 0 : 1;      // the meadow's own M has just stored the choice
    if (S[6] || !window.BG.ready) return;
    if (code === 'Mouse0' || code === 'Enter' || (code === 'Space' && S[0] !== 1)) { if (S[0] !== 1) go(); }
    else if (code === 'KeyP' && S[0] === 1) { S[0] = 3; if (document.pointerLockElement) document.exitPointerLock(); pause(); }
  });
  document.addEventListener('pointerlockchange', () => {
    if (document.pointerLockElement === canvas) everLocked = true;
    else if (S[0] === 1 && everLocked) { S[0] = 3; pause(); }
  });
  const U = GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST, add = { srcFactor: 'one', dstFactor: 'one' }, glow = { depthWrite: false, blend: { color: add, alpha: add } };
  const mul = { depthWrite: false, blend: { color: { srcFactor: 'zero', dstFactor: 'src' }, alpha: { srcFactor: 'zero', dstFactor: 'one' } } };
  const over1 = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' }, onTop = { depthWrite: false, depthCompare: 'always', blend: { color: over1, alpha: over1 } };
  const mod = shader(device, hunt, 'hunt'), rmod = shader(device, rings, 'rings');
  const VS = GPUShaderStage.VERTEX;
  const bgl = device.createBindGroupLayout({ entries: [2, 3, 4, 5].map(binding => ({ binding, visibility: VS, buffer: {} })) });
  const rbgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: VS | GPUShaderStage.FRAGMENT, buffer: {} }] });
  const mk = a => device.createBuffer({ size: a.byteLength, usage: U });
  const hb = mk(HU), sb = mk(SU), rb = mk(RU), mb = mk(MU), lb = mk(LU);
  const bg = device.createBindGroup({ layout: bgl, entries: [hb, sb, mb, lb].map((buffer, i) => ({ binding: i + 2, resource: { buffer } })) });
  const rbg = device.createBindGroup({ layout: rbgl, entries: [{ binding: 0, resource: { buffer: rb } }] });
  const [bird, shade, spark, halo, mark, ring] = await Promise.all([
    ctx.mainPipeline({ label: 'kite', module: mod, vs: 'vsGBird', fs: 'fsBird', layouts: [bgl] }),
    ctx.mainPipeline({ label: 'kite-shadow', module: mod, vs: 'vsShade', fs: 'fsShade', layouts: [bgl], ...mul }),
    ctx.mainPipeline({ label: 'spark', module: mod, vs: 'vsSpark', fs: 'fsSpark', layouts: [bgl], ...glow }),
    ctx.mainPipeline({ label: 'hidden', module: mod, vs: 'vsHalo', fs: 'fsHalo', layouts: [bgl], ...glow, depthCompare: 'less' }),
    ctx.mainPipeline({ label: 'signs', module: mod, vs: 'vsMark', fs: 'fsMark', layouts: [bgl], ...onTop }),
    ctx.mainPipeline({ label: 'rings', module: rmod, layouts: [rbgl], ...glow }),
  ]);
  window.GAME = { S, P, IN, FL, SL, HK, HU, MU, HOME, homeY, go, reset };
  return {
    name: 'kaleidoscope',
    compute() { const q = ctx.queue; q.writeBuffer(hb, 0, HU); q.writeBuffer(sb, 0, SU); q.writeBuffer(rb, 0, RU); q.writeBuffer(mb, 0, MU); q.writeBuffer(lb, 0, LU); },
    draw(pass) { if (S[0] === 0) return; pass.setPipeline(bird); pass.setBindGroup(1, bg); pass.draw(390, NH); },
    drawTransparent(pass) {
      if (S[0] === 0) return;
      pass.setBindGroup(1, bg);
      pass.setPipeline(shade); pass.draw(6, NH);
      pass.setPipeline(spark); pass.draw(6, NS);
      pass.setPipeline(halo); pass.draw(6, 2);
      pass.setPipeline(ring); pass.setBindGroup(1, rbg); pass.draw(6, RING_N * 2);
      if (S[0] === 1 || S[0] === 3) { pass.setPipeline(mark); pass.setBindGroup(1, bg); pass.draw(6, 3); }
    },
  };
}

// A phone has no keys to fly with: say so and lead back, before the meadow is woken for nothing.
if (matchMedia('(hover: none) and (pointer: coarse)').matches && !Q.has('desktop')) {
  const m = $('m');
  $('nm').textContent = 'Kaleidoscope';
  m.className = 'no'; m.textContent = 'This game is flown with a keyboard and a mouse. Come back on a computer.';
  m.insertAdjacentHTML('afterend', '<nav class="nx"><a href="../../">Back to the meadow</a></nav>');
} else start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio, createFlock, createGame], game);
