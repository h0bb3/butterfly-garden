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
import { shader } from '../../src/core/gpu.js';
import { rings, hunt } from '@shaders';
import { createSoundscape, I } from './sound.js';
import { P, IN, BF, CNT, GQ, CM, ground, initFlight, placePlayer, flightStep, warmFlight, createFlock, bindInput } from './flight.js';

const $ = id => document.getElementById(id);
const AHEAD = 24, ABOVE = 7;                      // where a kite hangs before it stoops: in front of the group and over it (m)
const DAY = 180, DUSK = 55, GOAL = 20, KAL = 45, NF = 40, NS = 20, NC = 5, NH = 3, RING_N = 8;
const HOME = [6.5, 2.6, 5.2, 2.6];                // home: a ring of light under the oak's crown (x, over the ground, z, radius)
const SPEC = [0, 2, 3, 4];
const FL = new Float64Array(NF * 8);              // followers: pos xyz, heading xyz, wing phase, species
const SL = new Float64Array(NS * 5);              // sleepers: pos xyz, species, asleep 0/1; four to a cluster
const CL = new Float64Array(NC * 2);              // the clusters: x, z
const CW = new Float64Array(NC);                  // when one of each was last woken: it wakes the others, who then need less of a hit (flown past by two metres, a group cost a whole lap)
// kites: 0-2 pos | 3-5 heading | 6 state (0 circling, 3 marking its prey, 1 stooping, 2 pulling out) | 7 timer | 8 speed
//        9 wing phase | 10 bank | 11 circle angle | 12 seconds in this state | 13 seconds it has hung in front | 14 seconds its prey has been out of sight
const HK = new Float64Array(NH * 16);
const HU = new Float32Array(4 * 16), SU = new Float32Array(32 * 4), RU = new Float32Array(RING_N * 12), MU = new Float32Array(4 * 8), LU = new Float32Array(4 * 4);
const PJ = new Float64Array(4);
// S: 0 state (0 title, 1 flying, 2 over, 3 paused) | 1 daylight (s) | 2 score | 3 followers | 4 brought home | 5 biggest group
//    6 warm-up 0/1 | 7 lost to the kites | 8 seconds since the last homecoming | 9 how scattered the group is 0..1
//    10 seconds since the state changed | 11 seconds flown | 12 sheltered 0/1 | 13 a kite: 0 none, 1 marking, 2 stooping
//    14 its index | 15 seconds since a kite took one | 16-18 where | 19 seconds the line in the middle still shows | 20 and the kites' line
//    21 the warm-up's step counter | 22 frames that run whatever step mode says | 23 this frame's step (s)
//    24 seconds since the nectar's note | 25 on nectar 0/1 | 26 seconds until a kite may mark again | 27 a kite is at it 0/1
//    28 seconds since the edge was told | 29 how many are drawn at the oak | 30 the kites' boldness was told 0/1 | 31 the swarm at the oak in bloom 0..1 (45 are home)
const S = new Float64Array(40);
const SHOWN = new Int32Array(8).fill(-1);
const PB = new Float64Array(5), PAL = new Float64Array([1, 0.5, 0.12, 0.3, 0.55, 1, 1, 0.85, 0.25, 1, 0.4, 0.7, 0.55, 1, 0.65]);      // the five small rings about the ring home: how lit each is; their colours
const NHOME = 48, HM = new Float64Array(NHOME * 5);    // those at home, as many as are drawn about the oak: when each sets off for it (S[11]), its species, where it was then
// What happened this frame, for events() to tell: the rules only note it. A text or a note in the rules themselves would be
// a branch the warm-up never takes, and the first time V8 meets one it drops the optimized code: every number is boxed then.
// EV: 0 how many | 1.. codes: 1 woke one, 2 a group came home, 3 and the goal was reached, 4 a kite marks, 5 it stoops,
//     6 it took one, 7 it gave up, 8 it missed, 9 night fell, 10 nectar, 11 a kite hangs, 12 the edge, 13 a further goal reached, 14 dusk, 15 a wish granted.  EA: a number with each (the group's size, the kite, sheltered)
const EV = new Int32Array(20), EA = new Float64Array(16);
function ev(code, a) { const n = EV[0]; if (n < 15) { EV[1 + n] = code; EA[n] = a; EV[0] = n + 1; } }
// The oak wishes for something, another thing each round and a new one when it is granted: points, and light. What has been granted
// is remembered (MASK), and the oak asks first for what it has never had: a fourth round is not the third again.
// W: 0 the wish | 1 how far it has come | 2 kites shaken off by this group | 3 seconds on nectar | 4 how many granted this round | 5 seconds until the next is told | 6 the next place in 8.. | 8-15 when the last eight were woken
//    16 those granted this round, as bits | 17 a kite was at the group as the frame began 0/1 | 18 the daylight as the frame began. W[0] is -1 when nothing is left to wish for
const W = new Float64Array(20), KIN = new Int32Array(8);
const WISHES = [[12, 'twelve home in one group'], [1, 'five or more home with a kite at your heels'], [8, 'eight woken within twenty seconds'], [3, 'three kites shaken off by one group'], [8, 'eight home in one group when the light is going'],
  [20, 'twenty home in one group'], [12, 'three of each of the four kinds in one group'], [5, 'five orange monarchs in one group'], [8, 'eight seconds on nectar with five behind you'], [25, 'twenty-five home and not one lost']];
const NEED = new Float64Array(WISHES.map(w => w[0]));
let MASK = 0, GRANTED = [];
const WVP = new Float32Array(144);                // the warm-up's stand-in for the globals: a view that turns
const snd = createSoundscape();
let canvas, hud, ov, msg, extra, flash, warn, again = 0, roundSeed = 7, ROUNDS = 0, BEST = 1000000000, BESTS = '', everLocked = false, C = null, homeY = 0, baseY = 0;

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
  CL[c * 2] = x; CL[c * 2 + 1] = z; CW[c] = -99;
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
// The next wish: one never granted, if there is one; never one granted this round, nor one that can no longer be had or is had already
// (with wishes that came again, or were granted as they were made, the light never ended).
function wish() {
  const nf = S[3] | 0, done = W[16] | 0;
  KIN.fill(0);
  for (let i = 0; i < nf; i++) KIN[FL[i * 8 + 7] | 0]++;
  let no = done;
  if (S[7] > 0 || S[4] >= 25) no |= 1 << 9;
  if (KIN[0] >= 5) no |= 1 << 7;
  if (KIN[0] >= 3 && KIN[2] >= 3 && KIN[3] >= 3 && KIN[4] >= 3) no |= 1 << 6;
  let from = no | MASK, n = 0;
  for (let i = 0; i < 10; i++) if (!(from >> i & 1)) n++;
  if (n === 0) { from = no; for (let i = 0; i < 10; i++) if (!(from >> i & 1)) n++; }
  W[1] = W[2] = W[3] = 0; W.fill(-99, 8, 16);            // what was done before it was asked for does not count
  W[0] = -1;
  let k = rnd() * n | 0;
  for (let i = 0; i < 10; i++) if (!(from >> i & 1)) { if (k === 0) W[0] = i; k--; }
}
function reset() {
  seed = roundSeed;
  const a0 = roundSeed === 7 ? 0.915 : rnd() * 6.2832, x0 = Math.cos(a0) * 32.8, z0 = Math.sin(a0) * 32.8;      // somewhere around the oak, the oak in the corner of the eye
  placePlayer(x0, 2.2, z0, Math.atan2(-x0, z0) + 0.9, 6);
  const warm = S[6];                              // (the warm-up's flag outlives a reset: once it did not, and nothing was warmed at all)
  S.fill(0, 1); S[6] = warm; S[1] = DAY; S[8] = 9; S[15] = 9;
  SHOWN.fill(-1); HM.fill(0); PB.fill(0);
  W.fill(0);
  CL.fill(1e4); wish();
  cluster(0, 1, P[0] + P[3] * 17, P[2] + P[5] * 17);                    // the first four straight ahead
  for (let c = 1; c < NC; c++) cluster(c, 0, 0, 0);
  for (let i = 0; i < NH; i++) { const o = i * 16; HK.fill(0, o, o + 16); HK[o + 1] = baseY + 16; HK[o + 7] = 16 + 9 * i; HK[o + 8] = 9; HK[o + 11] = i * 2.1; HK[o + 3] = 1; HK[o] = Math.cos(i * 2.1) * 30; HK[o + 2] = Math.sin(i * 2.1) * 30; }
}

// ---- sound: what the soundscape (sound.js) is told of the game, some fifteen times a second ----
function sense(ctx) {
  const st = S[0], flown = st === 1 || st === 3 ? 1 : 0, G = ctx.G;
  I[0] = st; I[1] = S[3]; I[2] = S[4]; I[3] = S[1]; I[5] = S[12]; I[6] = P[25]; I[7] = P[6]; I[8] = flown ? P[13] : 5; I[9] = P[11]; I[10] = P[26]; I[11] = P[15];
  I[12] = G[143]; I[13] = G[96]; I[14] = G[98]; I[15] = Math.atan2(G[108], -G[110]); I[19] = G[97];
  let k = S[14] * 16, best = 1e9;
  if (S[13] === 0) for (let i = 0; i < NH; i++) { const dx = HK[i * 16] - G[96], dz = HK[i * 16 + 2] - G[98], d = dx * dx + dz * dz; if (d < best) { best = d; k = i * 16; } }
  I[4] = S[13] > 1 ? 3 : S[13] > 0 ? (HK[k + 13] > 0 ? 2 : 1) : 0;
  I[16] = HK[k]; I[17] = HK[k + 1]; I[18] = HK[k + 2];
  best = 1e9; I[22] = 0;
  for (let i = 0; i < NS; i++) {
    const o = i * 5, dx = SL[o] - P[0], dz = SL[o + 2] - P[2], d = dx * dx + dz * dz;
    if (SL[o + 4] > 0 && d < best) { best = d; I[20] = SL[o]; I[21] = SL[o + 2]; I[22] = 1; }
  }
}
async function createSound() {
  await snd.prepare();
  return { name: 'sound', update(c) { if (snd.due(c)) { sense(c); if (!S[6]) snd.tick(); } } };
}
// the loudspeaker in the corner, and M, - and + on the keys: how loud it is, remembered
let vol = null, dim = 0;
function showVolume(flash) {
  vol.classList.toggle('off', !snd.on); $('vr').value = Math.round(snd.volume * 100);
  $('mu').setAttribute('aria-pressed', snd.on ? 'false' : 'true');
  if (flash) { vol.classList.add('lit'); clearTimeout(dim); dim = setTimeout(() => vol.classList.remove('lit'), 1600); }
}
function bindVolume() {
  vol = $('vol'); vol.hidden = false;
  // a click here is not a click to fly, and the keys a control uses are its own while it has the focus; all other keys work as ever
  vol.addEventListener('mousedown', e => e.stopPropagation());
  const own = e => { if (e.target.id === 'vr' ? /^(Arrow|Home|End|Page)/.test(e.code) : e.code === 'Space' || e.code === 'Enter') e.stopPropagation(); };
  vol.addEventListener('keydown', e => { if (e.target.id === 'vr' && (e.code === 'Escape' || e.code === 'Enter')) { e.target.blur(); e.stopPropagation(); } else own(e); });       // (a key let go is told to the flight in any case: held when the focus came here, it would stick)
  $('mu').addEventListener('click', e => { snd.mute(); snd.wake(); showVolume(1); if (e.detail) e.currentTarget.blur(); });
  $('vr').addEventListener('input', e => { snd.turn(e.target.value / 100); snd.wake(); showVolume(1); });
  $('vr').addEventListener('pointerdown', e => e.target.setPointerCapture(e.pointerId));
  $('vr').addEventListener('lostpointercapture', e => e.target.blur());     // (wherever the mouse is let go; by the mouse only: from the keys the slider keeps the focus)
  document.addEventListener('visibilitychange', () => snd.sleep(document.hidden));
  showVolume(0);
}
// a line in the middle of the screen, and above it one about the kites (`kite`)
// (a line of its own for the kites: one line for both, and the warning ate "10 home +5,500")
function say(text, color, kite) {
  const el = kite ? warn : flash;
  el.textContent = text; el.style.color = color || '#fff8e6'; el.style.opacity = 1;
  if (!kite) flash.style.fontSize = '';
  if (kite) S[20] = 2.4; else S[19] = 2.2;
}
function rules(ctx) {
  // (a frame can come with dt = 0: dividing by it made every kite's bank NaN, and a bird with a NaN in its frame is not drawn at all)
  // The step is the flight's own, with its ceiling: on a slow frame both lose the same time.
  const dt = Math.min(Math.max(IN[13] > 1 ? ctx.dt * 0.5 : ctx.dt, 1e-4), 0.05), x = P[0], z = P[2];
  S[1] -= dt; S[8] += dt; S[11] += dt; S[15] += dt; S[9] *= Math.exp(-1.4 * dt);
  if (S[4] >= 110 && S[3] === 0 && S[1] > 12 && (W[0] < 0 || (W[0] === 4 && W[5] <= 0 && S[1] > DUSK - 18))) S[1] -= 8 * dt;       // all are home and the oak has no wish left: now the night may come (or the evening, if that is what the last wish waits for)
  const n = 1 - S[1] / DUSK;
  ctx.NS[1] = n < 0 ? 0 : n > 1 ? 1 : Math.sqrt(n);          // (the root: the sky has to turn while there is still time to see it and fly home)
  // in the grass or under the oak's crown no kite can see the butterflies
  const rr = Math.sqrt(x * x + z * z);
  // (a group takes its time to get down, the longer the bigger it is: S[32] is how long the leader has been in cover.
  // Going to ground was one button that cost nothing, whatever one led)
  const cov = P[25] > 0 || (rr < 9 && P[13] < 6) ? 1 : 0;
  S[32] = cov > 0 ? S[32] + dt : 0;
  S[12] = cov > 0 && S[32] >= 0.05 * S[3] ? 1 : 0;

  S[23] = dt;                                     // (the parts read the step from here: a number handed to a function that V8 has not inlined is boxed)
  W[17] = S[27]; W[18] = S[1];
  flockStep(ctx);
  kiteStep(ctx);
  wishStep();
  if (S[1] <= 0) ev(9, 0);
  drawStep(ctx);
}
const ALL = () => (W[16] | MASK) === 1023;
function wishStep() {
  const dt = S[23], nf = S[3] | 0, n = EV[0];
  let home = 0;
  if (W[5] > 0) { W[5] -= dt; if (W[5] <= 0) wish(); return; }          // (what was done before it was asked for does not count, not in this frame either)
  const w = W[0] | 0;
  if (w < 0) { if (nf === 0 && (W[16] | (S[7] > 0 || S[4] >= 25 ? 512 : 0)) !== 1023) wish(); return; }      // (what the group in the air had already can be asked for when it is home)
  if (w === 9 && S[7] > 0) { wish(); return; }          // one is lost: it wishes for something else
  for (let j = 0; j < n; j++) {
    const c = EV[1 + j];
    if (c === 1) { const k = 8 + (W[6] | 0); W[k] = S[11]; W[6] = k === 15 ? 0 : k - 7; }
    else if (c === 2 || c === 3 || c === 13) { home = EA[j]; W[2] = 0; }
    else if (c === 6) W[2] = 0;
    else if (c === 7 || c === 8) W[2] += 1;
  }
  W[3] = P[15] > 0.5 && nf >= 5 ? W[3] + dt : W[3] > dt ? W[3] - 0.5 * dt : 0;       // (a gap between two flowers takes a little back, not all)
  let g = 0;
  if (w === 0 || w === 5) g = home > nf ? home : nf;
  else if (w === 1) g = home >= 5 && W[17] > 0 ? 1 : 0;         // (home, they are out of the kite's sight in the same frame: asked as it began)
  else if (w === 2) { for (let k = 8; k < 16; k++) if (S[11] - W[k] < 20) g++; }
  else if (w === 3) g = W[2];
  else if (w === 4) g = W[18] < DUSK - 18 ? (home > nf ? home : nf) : 0;
  else if (w === 6 || w === 7) {
    KIN.fill(0);
    for (let i = 0; i < nf; i++) KIN[FL[i * 8 + 7] | 0]++;
    if (w === 7) g = KIN[0]; else { g = (KIN[0] > 3 ? 3 : KIN[0]) + (KIN[2] > 3 ? 3 : KIN[2]) + (KIN[3] > 3 ? 3 : KIN[3]) + (KIN[4] > 3 ? 3 : KIN[4]); }
  } else if (w === 8) g = W[3];
  else g = S[4];
  W[1] = g;
  // (those that are to come home are granted at home; the rest where they happen)
  const at = w === 0 || w === 5 ? home : w === 4 ? (g > 0 ? home : 0) : g;
  if (at >= NEED[w] && S[1] > 0) {
    W[4] += 1; W[5] = 4; W[16] = W[16] | 1 << w; S[2] += 5000 * W[4]; const li = W[4] < 5 ? 12 - 2 * W[4] : 2; S[1] = S[1] + li > DAY ? DAY : S[1] + li;      // (light, less for each: with ten seconds every time a good player's night never came)
    ev(15, w);
  }
}
// (The rules in three parts: V8 optimizes a function of this size sooner, and a turn it has not seen costs one part.)
function flockStep(ctx) {
  const dt = S[23], t = ctx.time, x = P[0], y = P[1], z = P[2];
  // wake a sleeper by flying through its column of light, at any height up to 6 m (4.1 m from it are enough, a metre more than its ring shows)
  let nf = S[3] | 0;
  for (let i = 0; i < NS; i++) {
    const o = i * 5, dx = SL[o] - x, dy = SL[o + 1] - y, dz = SL[o + 2] - z;
    if (SL[o + 4] > 0 && dx * dx + dz * dz < (S[11] - CW[i >> 2] < 4 ? 42 : 17) && dy > -6 && dy < 1 && nf < NF) {
      const f = nf * 8, c = (i >> 2) * 20;
      FL[f] = SL[o]; FL[f + 1] = SL[o + 1]; FL[f + 2] = SL[o + 2]; FL[f + 3] = P[3]; FL[f + 4] = 0; FL[f + 5] = P[5]; FL[f + 6] = i * 1.7; FL[f + 7] = SL[o + 3];
      nf++; S[3] = nf; SL[o + 4] = 0; CW[i >> 2] = S[11];
      if (SL[c + 4] + SL[c + 9] + SL[c + 14] + SL[c + 19] === 0) cluster(i >> 2, 0, 0, 0);     // all four awake: four more fall asleep elsewhere
      ev(1, nf);
    }
  }
  // the followers: a loose cloud around and behind the player, the newest outermost; the camera draws back to keep
  // them in view, and the more they are the more wind they make together
  const hx = P[3], hy = P[4], hz = P[5], hl = Math.sqrt(hx * hx + hz * hz) + 1e-6, rx = -hz / hl, rz = hx / hl;
  const ux = -hy * hx / hl, uy = hl, uz = -hy * hz / hl;
  const back = nf > 0 ? 0.3 + 0.33 * Math.sqrt(nf) : 0, wide = 1 + 2.2 * S[9];
  const mx = x - P[22], my = y - P[23], mz = z - P[24];         // the leader's own step: the group goes with it, and is seen (it trailed behind the camera)
  P[28] += (back - P[28]) * (1 - Math.exp(-2 * dt));
  P[21] = (nf > 0 ? (nf > 12 ? 3.6 : 0.6 + 0.25 * nf) : 0) + 2.8 * P[15];
  S[24] += dt; S[28] += dt;
  S[31] += ((S[4] >= 45 ? 1 : 0) - S[31]) * (1 - Math.exp(-0.8 * dt));
  if (IN[14] > 0 && S[28] > 14) { S[28] = 0; ev(12, 0); }
  if (P[15] > 0.5 && S[25] < 1) { S[25] = 1; if (S[24] > 5) { S[24] = 0; ev(10, 0); } } else if (P[15] < 0.25) S[25] = 0;
  for (let i = 0; i < nf; i++) {
    const f = i * 8, w = t * 2.3 + i * 2.4, a = i * 2.39996 + 0.6 * Math.sin(t * 0.7 + i), rad = 0.21 * Math.sqrt(i + 1.5) * wide, bk = 0.1 + 0.06 * Math.sqrt(i + 1);
    // beside the leader and over it, where they show against the far meadow and the sky (below it they flew in the grass, unseen);
    // when the leader goes to ground (P[29]) they close in around it
    const sa = Math.sin(a), ox = Math.cos(a) * rad * (1.25 - 0.5 * P[29]) + Math.sin(w) * 0.07, oy = rad * (0.6 * sa * P[29] + (0.75 * (sa < 0 ? -sa : sa) + 0.12) * (1 - P[29])) + Math.sin(w * 1.31) * 0.07;
    const tx = x - hx * bk + rx * ox + ux * oy, ty = y - hy * bk + uy * oy, tz = z - hz * bk + rz * ox + uz * oy;
    const k = 1 - Math.exp(-(7.5 - (i % 3)) * dt);
    const px = FL[f] + mx * 0.94, py = FL[f + 1] + my * 0.94, pz = FL[f + 2] + mz * 0.94;
    const nx = px + (tx - px) * k, ny = py + (ty - py) * k, nz = pz + (tz - pz) * k;
    const dx = nx - FL[f], dy = ny - FL[f + 1], dz = nz - FL[f + 2];
    const l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l > 1e-5) { const q = 1 - Math.exp(-10 * dt); FL[f + 3] += (dx / l - FL[f + 3]) * q; FL[f + 4] += (dy / l - FL[f + 4]) * q; FL[f + 5] += (dz / l - FL[f + 5]) * q; }
    FL[f] = nx; FL[f + 1] = ny; FL[f + 2] = nz; FL[f + 6] += dt * (58 + (i % 5) * 4);
  }
  // home: into the ring of light under the oak with a group
  {
    const dx = x - HOME[0], dz = z - HOME[2];
    if (dx * dx + dz * dz < 56.25 && P[13] < 8.6 && nf > 0) {          // the circle of light on the ground about the ring (SU's last place): home is just what is drawn
      const pts = nf * (nf + 1) * 50, was = S[4], next = was < GOAL ? GOAL : was < KAL ? KAL : was < 75 ? 75 : was < 110 ? 110 : 1e9;
      // they fly on from where they are into the swarm about the oak, one after the other: the leader sees them stream past
      for (let i = 0; i < nf; i++) { const h = ((S[4] + i | 0) % NHOME) * 5, f = i * 8; HM[h] = S[11] + i * 0.03; HM[h + 1] = FL[f + 7]; HM[h + 2] = FL[f]; HM[h + 3] = FL[f + 1]; HM[h + 4] = FL[f + 2]; }
      // what comes home holds the night back: a second for each, half of that when the oak is full, and at last none: a night comes
      S[1] += nf * (was < KAL ? 1 : was < 110 ? 0.5 : 0); if (S[1] > DAY) S[1] = DAY;
      S[2] += pts; S[4] += nf; if (nf > S[5]) S[5] = nf;
      S[29] = S[4] < NHOME ? S[4] : NHOME;
      ev(S[4] < next ? 2 : next === GOAL && S[4] < KAL ? 3 : 13, nf);
      S[3] = 0; nf = 0; S[8] = 0;
    }
  }
}
function kiteStep(ctx) {
  const dt = S[23], t = ctx.time, x = P[0], y = P[1], z = P[2], hx = P[3], hz = P[5], hl = Math.sqrt(hx * hx + hz * hz) + 1e-6;
  let nf = S[3] | 0;
  // the kites: they circle, one marks the group (it comes round in front of it and calls), then it stoops at the last
  // in line. A butterfly alone is not worth a kite's while.
  S[13] = 0;
  if (S[26] > 0) S[26] -= dt;
  const busy = S[27];                             // a kite was at it in the last frame
  // as the light goes they grow bold: they come oftener, hang a shorter while, and wait longer over a group gone to ground
  const bold = S[1] > 90 ? 0 : S[1] < 20 ? 1 : (90 - S[1]) * 0.0142857;
  if (S[1] < DUSK - 18 && S[30] < 1) { S[30] = 1; ev(14, 0); }       // (said when the sky shows it)
  S[27] = 0;
  const wave = 1 + (S[11] > 45 || nf >= 8 ? 1 : 0) + (S[11] > 100 || nf >= 16 ? 1 : 0);
  const L = ctx.sunDir, lx = L[0] / L[1] * 0.5, lz = L[2] / L[1] * 0.5;
  for (let i = 0; i < NH; i++) {
    const o = i * 16;
    let px = HK[o], py = HK[o + 1], pz = HK[o + 2], dx = HK[o + 3], dy = HK[o + 4], dz = HK[o + 5], st = HK[o + 6], sp = HK[o + 8];
    const f = (nf - 1) * 8, gx = nf > 0 ? FL[f] : x, gy = nf > 0 ? FL[f + 1] : y, gz = nf > 0 ? FL[f + 2] : z;
    let wx = 0, wy = 0, wz = 0, turn = 1.2;
    if (st !== 3 || S[12] < 1) HK[o + 12] += dt;      // (over a group gone to ground its patience is HK[14]: counted here too, it dived at once when they rose)
    if (st === 0) {                               // circling over the meadow, low enough to be seen
      HK[o + 11] += dt * 0.22;
      const a = HK[o + 11], cr = 30 + 6 * i;
      wx = Math.cos(a) * cr - px; wy = baseY + 15 + 2.5 * i - py; wz = Math.sin(a) * cr - pz;
      sp += (9 - sp) * (1 - Math.exp(-dt));
      if (nf > 0) HK[o + 7] -= dt * (1 + 0.05 * nf);        // a big group draws them sooner
      // one at a time, and a breath between them: a warning every other second was noise
      if (HK[o + 7] <= 0 && i < wave && nf > 1 && !S[12] && S[11] > 8 && S[1] > 3 && S[26] <= 0 && busy < 1 && S[27] < 1) { st = 3; S[27] = 1; HK[o + 12] = HK[o + 13] = HK[o + 14] = HK[o + 15] = 0; S[34] = rnd(); S[34] = S[34] * S[34] * 2.5; ev(4, i); }
    } else if (st === 3) {                        // marking: round to the front of the group and above it, where it is seen; it hangs there a moment, then stoops
      let mx = x + hx / hl * AHEAD, mz = z + hz / hl * AHEAD;
      const mr = Math.sqrt(mx * mx + mz * mz);
      if (mr < 14) { const k = 14 / (mr + 1e-3); mx = mr > 0.5 ? mx * k : 14; mz = mr > 0.5 ? mz * k : 0; }       // beside the oak, never in its crown: there nobody would see it
      wx = mx - px; wy = y + ABOVE - py; wz = mz - pz;
      const d = Math.sqrt(wx * wx + wy * wy + wz * wz);
      sp += ((d < 5 ? P[6] + d : 27) - sp) * (1 - Math.exp(-2.5 * dt));
      turn = 3;
      if (S[13] < 1) { S[13] = 1; S[14] = i; }
      // it hangs there: the moment to go to ground. Over a group already down its time does not run: it waits (it used to
      // call a dive at a group it could not see, and break it off the next frame without a word)
      if (d < 5) { HK[o + 13] += dt * (1 - S[12]); if (HK[o + 15] < 1 && S[12] < 1) { HK[o + 15] = 1; ev(11, i); } }
      HK[o + 14] = S[12] ? HK[o + 14] + dt : 0;
      if (nf === 0 || HK[o + 14] > 0.8 + 1.2 * bold + 0.09 * nf + S[34]) {         // nothing to take, or the group has gone to ground and stayed there (the longer, the bigger it is; and some kites are more patient than others, S[34]): it gives up
        st = 2; HK[o + 7] = 8 + 5 * rnd(); S[26] = (6 + 3 * rnd()) * (1 - 0.55 * bold);
        if (nf > 0) ev(7, 0);
      } else if (S[12] < 1 && (HK[o + 13] > 1.1 - 0.4 * bold || HK[o + 12] > 6)) {      // (never at a group it cannot see: over one it waits, and gives up)
        // it tips over and comes down at the last in line: turned at it from the first frame (it flew ahead of the
        // group, its back to it, and a dive that began so was counted as having passed its prey at once)
        const ax = gx - px, ay = gy - py, az = gz - pz, al = Math.sqrt(ax * ax + ay * ay + az * az) + 1e-6;
        dx = ax / al; dy = ay / al; dz = az / al;
        st = 1; HK[o + 12] = 0; ev(5, i);
      }
    } else if (st === 1) {                        // the stoop: wings swept, straight at its prey
      const ax = gx - px, ay = gy - py, az = gz - pz, d = Math.sqrt(ax * ax + ay * ay + az * az);
      // it aims where its prey will be, and follows a turn: one that flies on in the open is taken (it missed half of those
      // who flew on, low over the flowers or in a curve, and nobody could tell why). Only the grass and the oak shake it off.
      const tg = d / (sp + P[6]), lead = (tg > 1.2 ? 1.2 : tg) * P[6];
      wx = ax + P[3] * lead; wy = ay + P[4] * lead; wz = az + P[5] * lead;
      sp += (21 - sp) * (1 - Math.exp(-1.6 * dt));
      turn = d < 3 ? 2.2 : 5;
      S[13] = 2; S[14] = i;
      GQ[0] = px; GQ[1] = pz; ground();
      if (S[12] || nf === 0) {                    // gone to ground: it sees nothing to take (asked first: the grass is safe)
        st = 2; HK[o + 7] = 8 + 5 * rnd(); S[26] = 6 + 3 * rnd();
        if (nf > 0) ev(8, 1);
      } else if (d < 1.1 + sp * dt * 0.6) {       // it took the last in line (the reach grows with the step: a slow frame must not let it pass through)
        S[16] = gx; S[17] = gy; S[18] = gz; S[15] = 0; S[9] = 1;
        // it takes one, and the fright scatters one in five of the rest for good: the bigger the group, the more a strike costs
        const fled = (nf - 1) * 0.2 | 0;             // (times 0.2, not divided by 5: with groups of six in the warm-up V8 took the division for one of whole numbers)
        nf -= 1 + fled; S[3] = nf; S[7] += 1 + fled;
        ev(6, fled);
        st = 2; HK[o + 7] = 9 + 5 * rnd(); S[26] = (6 + 3 * rnd()) * (1 - 0.55 * bold);
      } else if ((dx * ax + dy * ay + dz * az < 0 && d > 2.5) || py < GQ[2] + 0.1) {       // past it, or on the ground: a miss
        st = 2; HK[o + 7] = 8 + 5 * rnd(); S[26] = 6 + 3 * rnd();
        if (d < 7) ev(8, 0);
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
    if (st === 1 || st === 3) S[27] = 1;
    const rear = st === 3 ? (HK[o + 13] > 0.4 ? 1 : HK[o + 13] * 2.5) : 0, ry = dy + 2.2 * rear, rl = Math.sqrt(dx * dx + ry * ry + dz * dz) + 1e-6;
    HU[u + 4] = dx / rl; HU[u + 5] = ry / rl; HU[u + 6] = dz / rl; HU[u + 7] = HK[o + 10];
    HU[u + 8] = 1.25; HU[u + 9] = st === 1 ? 0 : st === 2 ? 1 : rear > 0 ? 0.6 + 0.4 * rear : 0.25 + 0.25 * Math.sin(t * 0.7 + i);
    // its shadow on the grass, where the sun's ray through it comes down (steeper than the evening sun, to keep it near)
    GQ[0] = px; GQ[1] = pz; ground();
    const h = py - GQ[2] - GQ[3], sx = px - lx * h, sz = pz - lz * h;
    GQ[0] = sx; GQ[1] = sz; ground();
    HU[u + 10] = h > 40 ? 0.2 : 0.72 - 0.013 * h;
    HU[u + 12] = sx; HU[u + 13] = GQ[2] + GQ[3] + 0.1; HU[u + 14] = sz; HU[u + 15] = 2.2 + 0.06 * (h > 0 ? h : 0);
  }
}
// About the ring home a small ring lights for every nine that are home, five when 45 are: what has been brought together
// is seen from across the meadow, and in the dark. They face the eye (P[17..19]); HR: the time, the night 0..1, how far
// each eases this frame.
const HR = new Float64Array(4);
function homeRings() {
  const nx = P[17] - HOME[0], ny = P[18] - homeY, nz = P[19] - HOME[2], nl = Math.sqrt(nx * nx + ny * ny + nz * nz) + 1e-6, hl = Math.sqrt(nx * nx + nz * nz) + 1e-6;
  const tx = -nz / hl, tz = nx / hl, bx = -tz * ny / nl, by = (tz * nx - tx * nz) / nl, bz = tx * ny / nl;
  const t = HR[0], night = HR[1], k = HR[2], R = HOME[3] * (1.3 + 0.25 * S[31]);
  for (let j = 0; j < 5; j++) {
    const o = (3 + j) * 12, a = t * 0.35 + j * 1.2566, ca = Math.cos(a) * R, sa = Math.sin(a) * R;
    PB[j] += ((S[4] >= 9 * (j + 1) ? 1 : 0) - PB[j]) * k;
    RU[o] = HOME[0] + tx * ca + bx * sa; RU[o + 1] = homeY + by * sa; RU[o + 2] = HOME[2] + tz * ca + bz * sa; RU[o + 3] = HOME[3] * 0.3;
    RU[o + 4] = nx / nl; RU[o + 5] = ny / nl; RU[o + 6] = nz / nl;
    RU[o + 7] = PB[j] * (1.1 + 0.3 * Math.sin(t * 2 + j)) * (1.5 - 0.7 * night);
    RU[o + 8] = PAL[j * 3]; RU[o + 9] = PAL[j * 3 + 1]; RU[o + 10] = PAL[j * 3 + 2]; RU[o + 11] = t + j;
  }
  // the ring home itself, when the round is over (drawStep draws it while it is flown)
  if (S[0] === 2) { RU[4] = nx / nl; RU[5] = ny / nl; RU[6] = nz / nl; RU[7] = 0.9; RU[11] = t; }
}

function drawStep(ctx) {
  const t = ctx.time, x = P[0], y = P[1], z = P[2], nf = S[3] | 0;
  // what is drawn: the followers and the sleepers after the player, the columns of light, the ring home and the bursts
  let b = 16, ns = 0;
  for (let i = 0; i < nf; i++, b += 16) {
    const f = i * 8;
    BF[b] = FL[f]; BF[b + 1] = FL[f + 1]; BF[b + 2] = FL[f + 2]; BF[b + 3] = FL[f + 6];
    const l = Math.sqrt(FL[f + 3] * FL[f + 3] + FL[f + 4] * FL[f + 4] + FL[f + 5] * FL[f + 5]) + 1e-6;
    BF[b + 4] = FL[f + 3] / l; BF[b + 5] = FL[f + 4] / l + 0.3; BF[b + 6] = FL[f + 5] / l; BF[b + 7] = 0;
    BF[b + 8] = 1; BF[b + 9] = FL[f + 7]; BF[b + 10] = 1.8; BF[b + 11] = 0; BF[b + 12] = 0; BF[b + 13] = 5; BF[b + 14] = 1;      // (larger than life and set off from the flowers: one has to see the swarm one leads)
  }
  SU[124] = HOME[0]; SU[126] = HOME[2]; SU[127] = nf > 0 ? 1 : 0.3;
  for (let i = 0; i < NS; i++) {
    const o = i * 5, a = i * 2.39;
    SU[i * 4] = SL[o]; SU[i * 4 + 1] = SL[o + 1]; SU[i * 4 + 2] = SL[o + 2]; SU[i * 4 + 3] = SL[o + 4] > 0 ? (nf < NF ? 1 : 0.2) : 0;
    SU[i * 4 + 3] += 2 * SL[o + 3];               // (its kind with it: the column has its colour)
    if (SL[o + 4] <= 0) continue;
    BF[b] = SL[o]; BF[b + 1] = SL[o + 1]; BF[b + 2] = SL[o + 2]; BF[b + 3] = 0;
    BF[b + 4] = Math.cos(a) * 0.98; BF[b + 5] = 0.2; BF[b + 6] = Math.sin(a) * 0.98; BF[b + 7] = 0;
    const open = Math.sin(t * 1.1 + i * 2.2);
    BF[b + 8] = 0; BF[b + 9] = SL[o + 3]; BF[b + 10] = 1.15; BF[b + 11] = 1; BF[b + 12] = 1.46 - 1.0 * (open > 0.5 ? (open - 0.5) * 2 : 0); BF[b + 13] = 0; BF[b + 14] = 0;
    b += 16; ns++;
  }
  // those at home fly about the oak: the swarm that has been brought together is there to see, and it grows
  const nh = S[29] | 0, bloom = 1 + 0.45 * S[31], ehl = Math.sqrt(P[3] * P[3] + P[5] * P[5]) + 1e-6, erx = -P[5] / ehl, erz = P[3] / ehl;
  for (let i = 0; i < nh; i++, b += 16) {
    // a wide carousel about the ring, from the grass to under the boughs, big enough to be seen from the meadow; each one
    // comes into it from where it was when the leader came home
    // each one comes home in two moves: first out in front of the leader, where it sees them all (the homecoming used to be over
    // behind its back), a few seconds on its way with it, then round and back to the oak
    const h = i * 5, age = S[11] - HM[h], g = age < 0 ? 0 : age > 0.7 ? 1 : age * 1.4286, e1 = 1 - (1 - g) * (1 - g), g2 = age < 2.8 ? 0 : age > 5 ? 1 : (age - 2.8) * 0.4545, e = g2 * g2 * (3 - 2 * g2), dir = i & 1 ? 1 : -1;
    const fa = 0.9 + 0.3 * (i % 7), fs = ((i * 5) % 9 - 4) * 0.24, fu = 0.05 + 0.17 * ((i * 3) % 5) + 0.08 * Math.sin(t * 1.7 + i);      // (close: a butterfly five metres off is a speck)
    const qx = x + P[3] * fa + erx * fs, qy = y + P[4] * fa + fu, qz = z + P[5] * fa + erz * fs;
    const sx = HM[h + 2] + (qx - HM[h + 2]) * e1, sy = HM[h + 3] + (qy - HM[h + 3]) * e1, sz = HM[h + 4] + (qz - HM[h + 4]) * e1;
    const a = dir * t * (0.5 + 0.05 * (i % 5)) + i * 2.4, R = (1.6 + 0.9 * (i * 5 % 7)) * bloom;
    const hh = (0.6 + 0.65 * (i * 3 % 7)) * bloom + 0.4 * Math.sin(t * 0.9 + i), ca = Math.cos(a), sa = Math.sin(a);
    BF[b] = sx + (HOME[0] + ca * R - sx) * e; BF[b + 1] = sy + (homeY + hh - sy) * e; BF[b + 2] = sz + (HOME[2] + sa * R - sz) * e; BF[b + 3] = t * (56 + i % 7) + i;
    BF[b + 4] = P[3] + (-sa * dir - P[3]) * e + 0.013; BF[b + 5] = 0.25; BF[b + 6] = P[5] + (ca * dir - P[5]) * e + 0.007; BF[b + 7] = 0.3 * dir * e;      // (a little off: the two headings do not meet at straight up)
    BF[b + 8] = 1; BF[b + 9] = HM[h + 1]; BF[b + 10] = 1.5; BF[b + 11] = 0; BF[b + 12] = 0; BF[b + 13] = 7; BF[b + 14] = 0.6;      // (drawn no smaller than a fleck of colour: the swarm is seen from across the meadow)
  }
  CNT[0] = 1 + nf + ns + nh;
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
  HR[0] = t; HR[1] = night; HR[2] = 1 - Math.exp(-1.5 * S[23]);
  homeRings();
  // a glow on the grass that hides the leader and the last in line
  LU[0] = x; LU[1] = y; LU[2] = z; LU[3] = 0.55;
  { const f = (nf - 1) * 8; LU[4] = nf > 0 ? FL[f] : 0; LU[5] = nf > 0 ? FL[f + 1] : 0; LU[6] = nf > 0 ? FL[f + 2] : 0; LU[7] = nf > 0 ? 0.5 : 0; }
  const G = ctx.G;                                // (read it in the warm-up too: a load V8 has not seen run is a turn it has not seen)
  signs(S[6] && S[21] & 1 ? WVP : G);
}

// Where AR[0..2] is on the screen -> PJ: 0, 1 the place (-1..1; pushed far out along its direction when it is behind) | 2 in view 0/1
const AR = new Float64Array(8);                   // what sign() and proj() are handed: 0-2 a place | 3 opacity | 4 size
function proj(G) {
  const x = AR[0], y = AR[1], z = AR[2];
  const cx = G[0] * x + G[4] * y + G[8] * z + G[12], cy = G[1] * x + G[5] * y + G[9] * z + G[13], cw = G[3] * x + G[7] * y + G[11] * z + G[15];
  if (cw > 0.05) { PJ[0] = cx / cw; PJ[1] = cy / cw; PJ[2] = PJ[0] > -0.93 && PJ[0] < 0.93 && PJ[1] > -0.9 && PJ[1] < 0.8 ? 1 : 0; }
  else { PJ[0] = cx * 20; PJ[1] = cy * 20; PJ[2] = 0; }             // behind: out along its direction
}
// One sign into MU for the place in AR: on the thing itself while it is in view (if `onIt`), else at the screen's edge, pointing to it.
function sign(slot, kind, G, onIt) {
  const o = slot * 8;
  proj(G);
  if (PJ[2] > 0) {
    MU[o] = PJ[0]; MU[o + 1] = PJ[1]; MU[o + 2] = AR[4]; MU[o + 3] = onIt > 0 ? kind : 0; MU[o + 4] = 0; MU[o + 5] = AR[3]; MU[o + 6] = 0;
    return;
  }
  // At the edge, out along its direction. But beside or behind, how far round it is tells more: the farther round, the lower it
  // stands at the side, and straight behind it is at the foot (it told which side, but not how far to turn). Between the two it glides.
  const dx = AR[0] - P[17], dz = AR[2] - P[19], c = Math.cos(P[7]), n = Math.sin(P[7]), e = Math.atan2(dx * c + dz * n, dx * n - dz * c), a = e < 0 ? -e : e;
  const ax = PJ[0] < 0 ? -PJ[0] : PJ[0], ay = PJ[1] < 0 ? -PJ[1] : PJ[1], sx = 0.88 / (ax + 1e-6), sy = (PJ[1] > 0 ? 0.66 : 0.76) / (ay + 1e-6), k = sx < sy ? sx : sy;
  const u = a < 0.6 ? 0 : (a - 0.6) * 0.3935, w = u > 0.72 ? 1 - (u - 0.72) * 3.57 : 1, side = e < 0 ? -1 : 1, q = a < 0.6 ? 0 : a > 1.1 ? 1 : (a - 0.6) * 2;
  const px = PJ[0] * k, py = PJ[1] * k, an = Math.atan2(-PJ[0] * G[124] * G[127], PJ[1]);
  MU[o] = px + (side * 0.88 * w - px) * q; MU[o + 1] = py + (0.22 - 0.987 * (u > 0.8 ? 0.8 : u) - py) * q; MU[o + 2] = kind === 2 ? 0.105 : 0.095; MU[o + 3] = kind;
  MU[o + 4] = an + (side * -1.5708 * (1 + (u > 0.35 ? (u - 0.35) * 1.4 : 0)) - an) * q; MU[o + 5] = AR[3]; MU[o + 6] = 1;
}
function signs(G) {
  const nf = S[3], t = C.time;
  // home, while a group follows
  if (nf > 0) { AR[0] = HOME[0]; AR[1] = homeY; AR[2] = HOME[2]; AR[3] = 0.95; AR[4] = 0.05; sign(0, 1, G, 0); } else MU[3] = 0;
  // the kite that is after the group: a frame around it in view, its wings at the edge when it is not
  if (S[13] > 0) {
    const o = S[14] * 16;
    AR[0] = HK[o]; AR[1] = HK[o + 1]; AR[2] = HK[o + 2]; AR[3] = S[13] > 1 ? 0.75 + 0.25 * Math.sin(t * 18) : 0.9; AR[4] = 0.09;
    sign(1, 2, G, 1);
  } else MU[11] = 0;
  // the nearest sleeper, when none is in view
  let near = -1, best = 1e9, seen = 0;
  for (let i = 0; i < NS; i++) {
    const o = i * 5;
    if (SL[o + 4] <= 0) continue;
    const dx = SL[o] - P[0], dz = SL[o + 2] - P[2], d = dx * dx + dz * dz;
    if (d < best) { best = d; near = o; }
    if (d < 3600) { AR[0] = SL[o]; AR[1] = SL[o + 1] + 1; AR[2] = SL[o + 2]; proj(G); if (PJ[2] > 0) seen = 1; }
  }
  if (near >= 0 && !seen && nf < NF) { AR[0] = SL[near]; AR[1] = SL[near + 1] + 1; AR[2] = SL[near + 2]; AR[3] = 0.8; AR[4] = 0.05; sign(2, 3, G, 0); } else MU[19] = 0;
  // at the edge they move apart: three signs in one place were one blot, just when they were needed
  for (let a = 0; a < 2; a++) for (let c = a + 1; c < 3; c++) {
    const p = a * 8, q = c * 8;
    if (MU[p + 3] > 0 && MU[q + 3] > 0 && MU[p + 6] > 0 && MU[q + 6] > 0) {
      const ex = MU[q] - MU[p], ey = MU[q + 1] - MU[p + 1];
      if (ex < 0.13 && ex > -0.13 && ey < 0.2 && ey > -0.2) { const s = c - a;
        if (MU[q] > 0.8 || MU[q] < -0.8) { MU[q + 1] = Math.max(MU[p + 1] - 0.2 * s, -0.78); MU[p + 1] = MU[q + 1] + 0.2 * s; }
        else { MU[q] = Math.min(MU[p] + 0.14 * s, 0.84); MU[p] = MU[q] - 0.14 * s; }
      }
    }
  }
}

// Tell what the rules noted: the texts and the notes. (Not in the warm-up: nothing is said or played then.)
const rank = n => n >= 110 ? 'the whole meadow' : n >= 75 ? 'a sky of wings' : n >= KAL ? 'a kaleidoscope' : n >= GOAL ? 'a swarm' : n >= 8 ? 'a flutter' : 'a few';
const goal = n => n < GOAL ? GOAL : n < KAL ? KAL : n < 75 ? 75 : n < 110 ? 110 : 0;
function events() {
  const n = EV[0];
  if (n === 0) return;                            // (whole numbers only on a quiet frame: this function is seldom optimized, and reading a fraction would box it)
  EV[0] = 0;
  if (S[6]) return;
  let homed = 0;
  for (let j = 0; j < n; j++) {
    const c = EV[1 + j], a = EA[j];
    if (c === 4 || c === 5 || c === 11) { const o = a * 16; I[16] = HK[o]; I[17] = HK[o + 1]; I[18] = HK[o + 2]; }       // (the kite that calls is not always the nearest)
    snd.hit(c, a);
    if (c === 1) say(a + (a === 1 ? ' butterfly follows you' : ' butterflies follow you'));
    else if (c === 2 || c === 3 || c === 13) {
      warn.style.opacity = 0; homed = 1;
      // the number first, always: the biggest homecoming once showed none
      say(a + ' home  +' + (a * (a + 1) * 50).toLocaleString('en') + (c === 2 ? '' : '  ·  ' + rank(S[4]) + '!' + (goal(S[4]) ? '  now for ' + goal(S[4]) : '')), '#ffe9a8');
      flash.style.fontSize = c === 13 ? '54px' : '42px'; S[19] = c === 13 ? 6 : c === 3 ? 4.5 : 3;
    }
    else if (c === 15) {
      MASK |= 1 << a; GRANTED.push(WISHES[a][1]);
      if (!DEMO) try { localStorage.setItem('bm-kaleidoscope-wishes', MASK); } catch (e) {}
      // (with a homecoming in the same moment the line about it stays, and this one goes above it)
      say('the oak has its wish: +' + (5000 * W[4]).toLocaleString('en') + ' and more light', '#d8f0a8', S[13] > 0 && !homed ? 0 : 1); if (S[13] > 0 && !homed) S[19] = 4; else S[20] = 4;       // (nor over a kite's warning)
    }
    else if (c === 14) say('the light is going: the kites grow bold', '#ffc08a', 1);
    else if (c === 4) say('a kite has seen you', '#ffc08a', 1);
    else if (c === 5) say('it dives!', '#ff8a70', 1);
    else if (c === 6) { flash.style.opacity = 0; say(a > 0 ? 'a kite took one, and ' + a + ' fled in fright' : 'a kite took one', '#ff9d8a', 1); }
    else if (c === 11) say('it hangs over you: into the grass!', '#ffae8a', 1);
    else if (c === 12) say('the meadow ends here');
    else if (c === 7) say('it lost sight of you: fly on!', '#cfe8ff', 1);
    else if (c === 8) say(a ? 'it lost sight of you: fly on!' : 'you turned inside its dive: it missed', '#cfe8ff', 1);
    else if (c === 9) over();
  }
}

const noFocus = () => { if (vol.contains(document.activeElement)) document.activeElement.blur(); };       // (Enter on the end screen is for the next round, not for the sound's button)
function over() {
  S[0] = 2; S[10] = 0; noFocus();
  const home = S[4], pts = Math.round(S[2]);
  let was = 0;
  try { was = +localStorage.getItem('bm-kaleidoscope') || 0; } catch (e) {}
  const best = DEMO ? was : Math.max(was, pts);   // (the game flying itself does not set the player's best)
  if (!DEMO && best > was) try { localStorage.setItem('bm-kaleidoscope', best); } catch (e) {}     // (a full or closed store must not keep the end screen away)
  everLocked = false;                             // (the lock's end is told later, when the next round may have begun: it paused that)
  if (document.pointerLockElement) document.exitPointerLock();
  hud.style.opacity = 0; hud.style.visibility = 'hidden'; C.sense = 1;
  const name = rank(home), known = WISHES.filter((_, i) => MASK >> i & 1).length;
  msg.innerHTML = `Night has fallen. ${S[3] > 0 ? 'The ' + S[3] + ' still with you are lost in the dark.' : home >= GOAL ? (S[7] > 0 ? 'The swarm is home.' : 'They are home, every one.') : ''}<br><i style="font-size:30px">${home}</i> ${home === 1 ? 'butterfly' : 'butterflies'} brought home${home > 0 ? ': ' + name : ''}${goal(home) ? ' (' + goal(home) + ' make ' + rank(goal(home)) + ')' : ''}<br>${pts.toLocaleString('en')} points${pts > was && was > 0 && !DEMO ? ', a new best' : ' &middot; best ' + best.toLocaleString('en')} &middot; biggest group brought home ${S[5]} &middot; ${S[7]} taken or scared off by the kites<br>${GRANTED.length ? 'the oak was granted: ' + GRANTED.join(', ') : 'the oak ' + (W[0] < 0 ? (ALL() ? 'has all it wished for' : 'asked for no more') : 'still wishes for ' + WISHES[W[0]][1])} &middot; ${known} of its ${WISHES.length} wishes granted so far`;
  extra.innerHTML = '<div class="go">click, or press Enter, to fly again</div><div style="font-size:13px;opacity:.8">next time the sleepers lie somewhere else</div>';
  ov.style.opacity = 1; ov.style.visibility = '';
  if (DEMO) again = setTimeout(go, 6000);
}

function orbit(cam, ctx) {
  // round the oak; when the round is over nearer, and looking up into the crown, so that the rings lit at its foot
  // stand under the words
  const end = S[0] === 2 ? 1 : 0, rad = 38 - 9 * end;
  const a = ctx.time * 0.06 + 0.9, x = Math.cos(a) * rad, z = Math.sin(a) * rad;
  GQ[0] = x; GQ[1] = z; ground();
  const y = GQ[2] + 4.5, dx = -x, dy = 9 + 5.5 * end - y, dz = -z;
  if (end > 0) { P[17] = x; P[18] = y; P[19] = z; HR[0] = ctx.time; HR[1] = 1; HR[2] = 0.03; homeRings(); }
  cam[0] = x; cam[1] = y; cam[2] = z; cam[3] = Math.atan2(dx, -dz); cam[4] = Math.atan2(dy, Math.sqrt(dx * dx + dz * dz));
}

function showHud(ctx) {
  const sc = Math.round(S[2]), bar = Math.round(Math.max(0, S[1]) / DAY * 300), nf = S[3], low = P[25] > 0 ? 1 : 0, st = S[13] > 0 && !low && S[12] ? 7 : S[13] > 1 ? 3 : S[13] > 0 ? (S[12] ? 5 : S[32] > 0 ? 6 : 2) : low && S[12] ? 1 : low && S[32] > 0 ? 4 : 0;       // (7: under the oak, on the wing, and out of its sight)
  if (sc !== SHOWN[0] || S[4] !== SHOWN[2]) { SHOWN[0] = sc; SHOWN[2] = S[4]; $('sc').textContent = S[4] + (goal(S[4]) ? ' / ' + goal(S[4]) : ''); $('scl').textContent = (S[4] >= GOAL ? 'home, ' + rank(S[4]) + '  ·  ' : 'home  ·  ') + sc.toLocaleString('en') + ' points' + (sc > BEST ? '  ·  a new best!' : BESTS); }
  if (nf * 8 + st !== SHOWN[1]) {
    // what decides whether butterflies are lost is said in the middle of the screen too, not only under the count
    const was = SHOWN[1] & 7;
    if (nf > 0) {                                 // (not on the frame a group comes home under a kite: nobody is left to hide)
      if (st === 5 && was !== 5) { say('hidden: stay down till it goes', '#bfe6a8', 1); S[20] = 10; }
      else if (st === 6 && was !== 6) say('your group is getting down…', '#ffc08a', 1);
      else if (st === 2 && (was === 5 || was === 6 || was === 7)) say('it sees you again!', '#ffc08a', 1);
      else if (st === 7 && was !== 7) say('the oak hides you: into the ring!', '#bfe6a8', 1);
    }
    SHOWN[1] = nf * 8 + st; $('ch').textContent = nf;
    $('chn').textContent = nf === 0 ? 'with you' : st === 7 ? 'the oak hides you' : st === 3 ? 'a kite is diving!' : st === 2 ? 'a kite has seen you' : st === 5 ? 'hidden: stay down till it goes' : st === 6 ? 'your group is getting down…' : (st === 1 ? 'hidden  ·  ' : st === 4 ? 'getting down  ·  ' : '') + 'worth ' + (nf * (nf + 1) * 50).toLocaleString('en') + ' at the oak';
    $('chn').style.color = st === 3 ? '#ff8a70' : st === 2 || st === 6 ? '#ffc08a' : st === 1 || st === 5 || st === 7 ? '#bfe6a8' : '';
  }
  const wn = W[0] | 0, wp = W[5] > 0 ? 62 : wn < 0 ? 63 : W[1] < 61 ? W[1] | 0 : 61;
  if (wn * 64 + wp !== SHOWN[6]) {
    SHOWN[6] = wn * 64 + wp;
    $('wish').textContent = wp === 62 ? 'the oak has its wish' : wp === 63 ? (ALL() ? 'the oak has all it wished for' : 'the oak asks for no more') : 'the oak wishes: ' + WISHES[wn][1] + (NEED[wn] > 1 && wp > 0 ? '  (' + Math.min(wp, NEED[wn]) + ' of ' + NEED[wn] + ')' : '');
    $('wish').style.color = wp > 61 ? '#d8f0a8' : '';
  }
  if (bar !== SHOWN[3]) { SHOWN[3] = bar; $('barf').style.transform = 'scaleX(' + bar / 300 + ')'; $('barl').textContent = S[1] < 32 ? 'night is coming' : 'daylight'; }
  const keys = S[11] < (ROUNDS > 1 ? 8 : 25) || ROUNDS < 2 && S[4] === 0 && S[11] < 60 ? 1 : 0;       // the keys' line goes when they are known: it lay where the followers fly
  if (keys !== SHOWN[5]) { SHOWN[5] = keys; $('keys').style.opacity = keys; }
  const nec = P[15] > 0.5 ? 1 : 0;
  if (nec !== SHOWN[4]) { SHOWN[4] = nec; $('nec').style.opacity = nec; }
  if (S[19] > 0) { S[19] -= ctx.dt; if (S[19] <= 0) flash.style.opacity = 0; }
  if (S[20] > 0) { S[20] -= ctx.dt; if (S[20] <= 0) warn.style.opacity = 0; }
}

const Q = new URLSearchParams(location.search), DEMO = Q.has('demo'), STEP = Q.has('step') && !DEMO, BRAVE = Q.has('brave');
// ?demo: this flies instead of the player (and the warm-up flies with it: it takes every turn the rules have).
function bot(ctx) {
  const dt = ctx.dt;
  let tx = 0, ty = 0, tz = 0;
  if (S[3] >= 7 || (S[3] > 0 && S[1] < 22)) { tx = HOME[0]; ty = homeY; tz = HOME[2]; }
  else {
    let best = 1e9;
    for (let i = 0; i < NS; i++) {
      const o = i * 5, ex = SL[o] - P[0], ez = SL[o + 2] - P[2], d = ex * ex + ez * ez;
      if (SL[o + 4] > 0 && d < best) { best = d; tx = SL[o]; ty = SL[o + 1] + 0.5; tz = SL[o + 2]; }
    }
  }
  const dx = tx - P[0], dy = ty - P[1], dz = tz - P[2], dh = Math.sqrt(dx * dx + dz * dz);
  const yaw = Math.atan2(dx, -dz);
  let pitch = Math.atan2(dy, dh + 0.5), hide = 0;
  if (P[13] < 0.4 && pitch < 0.15) pitch = 0.25;
  if (S[13] > 0 && S[3] > 0 && dh > 9 && !BRAVE) { hide = 1; pitch = P[14] > -0.1 ? -0.6 : 0; }      // a kite: down into the grass
  let e = yaw - P[7]; e = Math.atan2(Math.sin(e), Math.cos(e));
  const m = 4 * dt;
  const ep = pitch - P[8];
  P[7] += e > m ? m : e < -m ? -m : e; P[8] += ep > m ? m : ep < -m ? -m : ep;
  IN[3] = (hide && P[14] > -0.1) || (dy < -4 && dh < -dy * 2) ? 1 : 0;
  IN[2] = !IN[3] && !hide && (P[6] < 7 || dy > 0.2) ? 1 : 0;
}

// The warm-up's rare moments, one after the other: each sets the game up so that the next frames take a turn that a
// flight by bot or by chance would seldom take. (V8 must have seen every one before the first real frame.)
function herd(n) {                                // n followers, where the player is
  for (let i = 0; i < n; i++) { const f = i * 8; FL[f] = P[0]; FL[f + 1] = P[1]; FL[f + 2] = P[2]; FL[f + 3] = P[3]; FL[f + 4] = 0; FL[f + 5] = P[5]; FL[f + 6] = i; FL[f + 7] = SPEC[i & 3]; }
  S[3] = n;
}
function stage(j) {
  const c = j % 15, f = 5 * 8;
  if (c & 1) { warmFlight(j >> 1); return; }      // every other one is the flight's own
  if (c === 0) { S[19] = S[20] = 0.05; let o = 0; for (let i = 0; i < NS; i++) if (SL[i * 5 + 4] > 0) o = i * 5; placePlayer(SL[o], 0.5, SL[o + 2], j, 6); if (j % 60 === 0) { P[0] = P[2] = 20; for (let i = 0; i < 6; i++) cluster(1, 0, 0, 0); placePlayer(SL[o], 0.5, SL[o + 2], j, 6); } }          // onto a sleeper
  else if (c === 2) { placePlayer(HOME[0], HOME[1], HOME[2], j, 6); herd(5 + j % 9); S[4] = [15, 40, 70, 105, 115, 3][(j / 15 | 0) % 6]; S[27] = 1; HK[6] = 3; }                                                            // home with a group
  else if (c === 4) { placePlayer(j & 16 ? 40 : 17, 3, j & 16 ? 40 : 3, j, 6); herd(6); HK[6] = HK[22] = HK[38] = 0; HK[7] = 0; S[26] = S[27] = 0; S[11] = 20; }                                                              // a kite marks
  else if (c === 6) { const g = (2 + j % 17) * 8; placePlayer(40, 3, 40, j, 6); herd(3 + j % 17); HK[6] = 1; HK[0] = FL[g]; HK[1] = FL[g + 1] + 0.3; HK[2] = FL[g + 2]; HK[3] = 0; HK[4] = -1; HK[5] = 0; }     // it takes one
  else if (c === 8) { placePlayer(40, 0.1, 40, j, 2); herd(6); S[32] = 1; HK[6] = j & 16 ? 1 : 3; HK[14] = 6; HK[0] = P[0] + 4; HK[1] = P[1] + 2; HK[2] = P[2]; }                    // it loses a group gone to ground
  else if (c === 10) { placePlayer(40, 3, 40, j, 6); herd(6); HK[6] = 1; HK[0] = P[0] + 5; HK[1] = P[1] + 1; HK[2] = P[2]; HK[3] = 1; HK[4] = 0; HK[5] = 0; }                // it overshoots
  else if (c === 12) { placePlayer(40, 3, 40, j, 6); herd(j & 16 ? NF : 6); HK[6] = 3; HK[12] = HK[14] = HK[15] = 0; HK[13] = j & 32 ? 1.09 : 0.45; HK[0] = P[0] + P[3] * AHEAD; HK[1] = P[1] + ABOVE; HK[2] = P[2] + P[5] * AHEAD; if (j & 64) { placePlayer(-AHEAD, 3, 0, 1.5708, 6); herd(6); HK[0] = 14; HK[1] = 50; HK[2] = 0; HK[13] = 0; } }  // it hangs, then stoops; and a full group
  else if (j & 16) { placePlayer(-7.6, 2, -4, j, 6); herd(6); S[32] = 2; HK[6] = 3; HK[14] = 0; HK[0] = -7.6; HK[1] = 12; HK[2] = 8; }          // under the oak, a kite about
  else { S[1] = 0.001; SL[4] = SL[9] = SL[14] = 0; SL[19] = 1; placePlayer(SL[15], 0.5, SL[17], j, 6); S[3] = 0; }                                // night falls; the last of a cluster wakes
}
function warmView(n) {                            // a view from behind the player that turns: what is on the screen, off it and behind it
  const a = n * 0.37, cx = P[17], cy = P[18], cz = P[19], rx = Math.cos(a), rz = Math.sin(a), fx = rz, fz = -rx, f = 1.66;
  WVP[0] = rx * f * 0.625; WVP[8] = rz * f * 0.625; WVP[12] = -(cx * rx + cz * rz) * f * 0.625;
  WVP[5] = f; WVP[13] = -cy * f;
  WVP[3] = fx; WVP[11] = fz; WVP[15] = -(cx * fx + cz * fz);
  WVP[124] = 1440; WVP[127] = 1 / 900;
}

// The warm-up's part of a frame: the bot flies, now and then chance does, and stage() sets up what is rare.
function warm(cam, ctx) {
  const n = S[21]++;
  if ((n >> 8) & 1) { IN[2] = (n >> 4) & 1; IN[3] = (n >> 6) & 1; IN[4] = (n >> 5) & 1; IN[8] = (n >> 7) & 1; IN[6] = (n >> 9) & 1; IN[7] = (n >> 10) & 1; IN[0] = (n % 13) - 6; IN[1] = (n % 7) - 3; IN[11] = (n >> 3) & 1; IN[9] = (n % 11) / 5 - 1; IN[10] = (n % 9) / 4 - 1; }
  else { IN[4] = IN[8] = IN[6] = IN[7] = IN[0] = IN[1] = IN[9] = IN[10] = IN[11] = 0; bot(ctx); }
  if (n % 53 === 0) { P[8] = n & 64 ? 1.5 : -1.5; P[6] = n & 32 ? 30 : 0.5; P[16] = n & 128 ? 5 : -5; if (n & 1) CM[4] = CM[8] = n & 64 ? -0.4 : 0.4; }       // the limits: pitch, speed, bank
  if (n % 59 === 0) P[31] = 2;                    // the nose left alone (stage() puts the player anew before a second has passed)
  if (n % 7 === 3) ctx.dt = 0.08;                 // and a slow frame, flown in two steps
  if (n % 61 === 0) S[22] = 2;                    // and a round's first frames
  if (n % 67 === 0) { S[29] = 6; for (let k = 0; k < 6; k++) HM[k * 5] = S[11] + 1 - k * 1.3; }      // and some at home: one yet to set off, some on their way, some there
  if (n % 71 === 0) { S[4] = n & 1 ? 46 : 3; BEST = n & 2 ? 1 : 1000000000; }         // and the swarm at the oak in bloom, and not
  if (n % 41 === 40) stage(n / 41 | 0);
  W[0] = n === 1967 ? 4 : n % 41 === 40 && n & 1 ? 1 : n % 11 - 1; if (n % 41 > 38) W[5] = n & 64 || n === 1967 ? 0 : 0.01; if (n % 73 === 0) W[16] = 0; MASK = n & 128 ? 1023 : 0; ROUNDS = n >> 8 & 3; if (n % 83 === 0) { S[4] = 0; S[11] = 30; }      // each wish in turn, granted, and a new one
  if (n % 187 === 0) { S[4] = 115; S[3] = 0; W[0] = -1; }     // and all home, no wish left
  warmView(n);
  if (S[1] <= 0) S[1] = DAY;
  if (n > 1200 && n < 2600) S[1] = DUSK * (n & 64 ? 0.8 : 0.2);         // and a long dusk: the light between day and night
  S[0] = n % 97 === 0 ? 0 : n % 97 === 1 ? 3 : n % 97 === 2 ? 2 : 1;                       // the title's camera, the pause and the end's camera, once in a while
}
function hold(cam) { cam[0] = P[17]; cam[1] = P[18]; cam[2] = P[19]; cam[3] = P[7]; cam[4] = P[30]; IN[0] = IN[1] = 0; }

const game = {
  control(cam, ctx) {                             // (the warm-up goes the same way as the game: what it has not run, V8 has not seen)
    S[10] += ctx.dt;
    if (S[6]) warm(cam, ctx);
    const st = S[0];
    if (S[22] > 0) S[22]--;
    if (st === 1 && (!STEP || IN[12] > 0 || S[6] || S[22] > 0)) {
      if (DEMO) bot(ctx);
      // A slow frame is flown in two steps: the flight's step has a ceiling of 1/20 s, and with one step a frame the
      // game ran in slow motion below 20 frames a second (the engine's own ceiling is 1/10 s).
      const n = ctx.dt > 0.05 ? 2 : 1;
      IN[13] = n;                                 // (told through IN: a fraction written to ctx or handed over as an argument is boxed)
      for (let k = 0; k < n && S[0] === 1; k++) { flightStep(cam, ctx, 1); rules(ctx); events(); }      // (night can fall in the first of the two)
      showHud(ctx);
    }
    else if (st === 1 || st === 3) hold(cam);     // paused, or ?step with no key held: time stands still
    else orbit(cam, ctx);
  },
  begin(cam, ctx) {
    S[6] = 0; MASK = ROUNDS = 0; IN.fill(0); EV[0] = 0; ctx.NS[0] = ctx.NS[1] = 0;
    reset(); S[0] = 0; CNT[0] = 0; flash.style.opacity = 0; flash.textContent = ''; warn.style.opacity = 0; warn.textContent = ''; ctx.sense = 1;
    showHud(ctx); hud.style.visibility = 'hidden';          // (the warm-up's numbers are not on the page, not even unseen)
    $('nm').textContent = 'Kaleidoscope';
    msg.innerHTML = `Butterflies sleep in the meadow. Wake them, and lead them home to the oak before night: ${GOAL} make a swarm. Each one that comes home holds the night back a little.`;
    extra.innerHTML = `<table><tr><td>Space &middot; left button</td><td>beat your wings: fly on, climb, rise out of the grass</td></tr><tr><td>let go</td><td>glide</td></tr><tr><td>Shift &middot; right button</td><td>fold your wings and dive, into the grass</td></tr><tr><td>mouse &middot; A D &middot; arrows</td><td>steer</td></tr><tr><td>low over the flowers</td><td>nectar: you fly faster</td></tr></table>
<div class="lg"><span><svg viewBox="-10 -10 20 20"><path d="M0-9Q1.5-1.5 9 0Q1.5 1.5 0 9Q-1.5 1.5-9 0Q-1.5-1.5 0-9Z" fill="#fff1c4"/></svg>a sleeper: fly through its column of light and it follows you</span>
<span><svg viewBox="-10 -10 20 20"><circle r="6" fill="none" stroke="#ffc04d" stroke-width="2.6"/></svg>home: the ring of light under the oak. A big group counts for far more than two small ones; the oak has a wish, too: it stands in the upper left corner</span>
<span><svg viewBox="-10 -10 20 20"><path d="M-8 2L0-4L8 2" fill="none" stroke="#ff4b2e" stroke-width="2.8"/></svg>a kite. It comes round in front of you, calls, and dives at the last in your line: fly on in the open and it takes one, and frightens more away the bigger your group. Hide in the grass, or under the oak, and stay down: a big group takes longer to hide</span></div>
<div class="go">click, or press Enter, to fly</div>`;
    ov.style.opacity = 1; ov.style.visibility = '';
    if (DEMO) go();
  },
};
function go() {
  if (S[0] === 0 || S[0] === 2) {
    if (S[0] === 2 && S[10] < 0.9) return;          // (what was held as night fell must not begin the next round)
    ROUNDS++;
    // counted with the page's GoatCounter: the first round begun, and the second (not the game flying itself)
    if (!DEMO && ROUNDS < 3 && window.gcEvent) window.gcEvent(ROUNDS < 2 ? 'kaleidoscope-play' : 'kaleidoscope-again');
    // the best so far stands beside the points: something to beat, also after 45 (none yet: a number no round reaches)
    let was = 0;
    try { was = DEMO ? 0 : +localStorage.getItem('bm-kaleidoscope') | 0; } catch (e) {}
    BEST = was > 0 ? was : 1000000000; BESTS = was > 0 ? '  ·  best ' + was.toLocaleString('en') : '';
    roundSeed = Q.has('seed') ? +Q.get('seed') | 0 : DEMO ? 7 : (Math.random() * 2147483647) | 0;       // another meadow each round (the demo's is always the same)
    try { MASK = DEMO ? 0 : +localStorage.getItem('bm-kaleidoscope-wishes') | 0; } catch (e) {}
    GRANTED = [];
    reset(); C.NS[0] = C.NS[1] = 0; flash.style.opacity = 0; warn.style.opacity = 0;     // a new day: not the night and the last words of the round before
    if (!DEMO) snd.wake();                        // (go() by the demo's timer is no gesture: the first key or click makes the sound)
    snd.hit(20, 0);
    S[22] = 2;                                    // (in step mode too the first frames run: what is drawn and written is the new round's)
  }
  clearTimeout(again);
  noFocus();       // (the arrow keys are for steering again)
  S[0] = 1; S[10] = 0; IN[11] = 0;
  $('keys').innerHTML = (STEP ? 'step mode: time moves only while a key is held (hold G to let it pass) &nbsp;·&nbsp; ' : DEMO ? 'demo: the game is flying itself &nbsp;·&nbsp; ' : '') + '<b>Space</b> beat wings &nbsp;·&nbsp; <b>let go</b> glide &nbsp;·&nbsp; <b>Shift</b> dive into the grass &nbsp;·&nbsp; <b>mouse, A D, arrows</b> steer &nbsp;·&nbsp; <b>P</b> pause &nbsp;·&nbsp; <b>M</b> sound &nbsp;·&nbsp; <b>&minus; +</b> volume';
  ov.style.opacity = 0; ov.style.visibility = 'hidden'; hud.style.opacity = 1; hud.style.visibility = 'visible'; C.sense = 0.4;
  const p = canvas.requestPointerLock && canvas.requestPointerLock();
  if (p && p.catch) p.catch(() => {});
}

async function createGame(ctx) {
  const { device } = ctx;
  C = ctx; canvas = ctx.canvas; hud = $('hud'); ov = $('o'); msg = $('m'); extra = $('x'); flash = $('flash'); warn = $('warn');
  $('hl').innerHTML = '<span class="n" id="sc">0</span><span id="scl">home</span><span id="wish"></span>'; $('hr').innerHTML = '<span class="n" id="ch">0</span><span id="chn">with you</span>';
  initFlight(ctx);
  // (a fraction now, before the warm-up: the first fraction stored in a field that has held whole numbers changes ctx's
  // shape, and V8 then drops every optimized function that reads ctx: the whole frame, as the game begins)
  ctx.sense = 0.4;
  baseY = ctx.heightAt(0, 0);
  homeY = ctx.heightAt(HOME[0], HOME[2]) + HOME[1];
  S[6] = 1; reset();
  const pause = () => { noFocus(); msg.innerHTML = 'paused'; extra.innerHTML = '<div class="go">click, or press P or Enter, to fly on</div>'; ov.style.opacity = 1; ov.style.visibility = ''; };
  bindVolume();
  bindInput(canvas, (code, key) => {
    if (S[6] || !window.BG.ready) return;
    if (code === 'KeyM') { snd.mute(); snd.wake(); showVolume(1); return; }
    snd.wake();
    if (key === '-' || key === '+' || key === '=') { snd.turn(snd.volume + (key === '-' ? -0.1 : 0.1)); snd.wake(); showVolume(1); return; }
    if (key === 'Enter' && S[0] === 2) S[10] = 9;    // (Enter is no key of the flight: it always means this)
    if (code === 'Mouse0' || key === 'Enter' || (code === 'Space' && S[0] !== 1)) { if (S[0] !== 1) go(); }
    else if (code === 'KeyP' && S[0] === 1) { S[0] = 3; everLocked = false; if (document.pointerLockElement) document.exitPointerLock(); pause(); }
    else if (code === 'KeyP' && S[0] === 3) go();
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
    ctx.mainPipeline({ label: 'kite', module: mod, vs: 'vsGBird', fs: 'fsKite', layouts: [bgl] }),
    ctx.mainPipeline({ label: 'kite-shadow', module: mod, vs: 'vsShade', fs: 'fsShade', layouts: [bgl], ...mul }),
    ctx.mainPipeline({ label: 'spark', module: mod, vs: 'vsSpark', fs: 'fsSpark', layouts: [bgl], ...glow }),
    ctx.mainPipeline({ label: 'hidden', module: mod, vs: 'vsHalo', fs: 'fsHalo', layouts: [bgl], ...glow, depthCompare: 'less' }),
    ctx.mainPipeline({ label: 'signs', module: mod, vs: 'vsMark', fs: 'fsMark', layouts: [bgl], ...onTop }),
    ctx.mainPipeline({ label: 'rings', module: rmod, layouts: [rbgl], ...glow }),
  ]);
  window.BG.soundRender = snd.render;             // tooling: see sound.js
  window.GAME = { S, W, P, IN, FL, SL, HK, HU, MU, HM, BF, HOME, homeY, go, reset, snd, fn: { flightStep, rules, flockStep, kiteStep, drawStep, signs, showHud, sense, control: game.control } };
  return {
    name: 'kaleidoscope',
    compute() { const q = ctx.queue; q.writeBuffer(hb, 0, HU); q.writeBuffer(sb, 0, SU); q.writeBuffer(rb, 0, RU); q.writeBuffer(mb, 0, MU); q.writeBuffer(lb, 0, LU); },
    draw(pass) { if (S[0] === 0) return; pass.setPipeline(bird); pass.setBindGroup(1, bg); pass.draw(390, NH); },
    drawTransparent(pass) {
      if (S[0] === 0) return;
      pass.setBindGroup(1, bg);
      pass.setPipeline(shade); pass.draw(6, NH);
      pass.setPipeline(spark); pass.draw(6, 32 + NS + 64);       // the columns, after the buffer's 32 places their feet, and the circle that is home
      pass.setPipeline(halo); pass.draw(6, 2);
      pass.setPipeline(ring); pass.setBindGroup(1, rbg); pass.draw(6, RING_N * 2);
      if (S[0] !== 2) { pass.setPipeline(mark); pass.setBindGroup(1, bg); pass.draw(6, 3); }
    },
  };
}

// A phone has no keys to fly with: say so and lead back, before the meadow is woken for nothing.
if (matchMedia('(hover: none) and (pointer: coarse)').matches && !Q.has('desktop')) {
  const m = $('m');
  $('nm').textContent = 'Kaleidoscope';
  m.className = 'no'; m.textContent = 'This game is flown with a keyboard and a mouse. Come back on a computer.';
  m.insertAdjacentHTML('afterend', '<nav class="nx"><a href="../../">Back to the meadow</a></nav>');
} else start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createSound, createFlock, createGame], game);
