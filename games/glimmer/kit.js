// NIGHT KIT: keys and mouse, the flight of a small glowing thing, the sound, and the page's texts.
import { WORLD, ROCKS } from '../../src/core/world.js';

const $ = id => document.getElementById(id);

// ---------------- input ----------------
// HELD: 0 forward, 1 back, 2 left, 3 right, 4 up, 5 down, 6 fast, 7-10 look left / right / up / down (arrow keys)
export const HELD = new Uint8Array(12);
export const EVQ = new Int32Array(64), EVN = new Int32Array(1);    // actions pressed since the last frame, in order
export const MOUSE = new Float64Array(2);                          // mouse travel since the last frame (px), while locked
const MOVE = { KeyW: 0, KeyS: 1, KeyA: 2, KeyD: 3, KeyQ: 4, KeyE: 5, ShiftLeft: 6, ShiftRight: 6, ArrowLeft: 7, ArrowRight: 8, ArrowUp: 9, ArrowDown: 10 };
let locked = false, onLock = () => {};
export const isLocked = () => locked;
// actions: { KeyJ: 1, ... } key code -> a small integer put in EVQ when the key goes down; mouse: [left, right] the same for the buttons
export function setupInput(canvas, actions, mouse, lockChanged) {
  onLock = lockChanged || onLock;
  addEventListener('keydown', e => {
    const m = MOVE[e.code];
    if (m !== undefined) { HELD[m] = 1; e.preventDefault(); return; }
    const a = actions[e.code];
    if (a !== undefined) { if (!e.repeat && EVN[0] < 64) EVQ[EVN[0]++] = a; e.preventDefault(); }
  });
  addEventListener('keyup', e => { const m = MOVE[e.code]; if (m !== undefined) HELD[m] = 0; });
  addEventListener('blur', () => { HELD.fill(0); EVN[0] = 0; MOUSE[0] = MOUSE[1] = 0; });
  addEventListener('contextmenu', e => e.preventDefault());
  // the meadow sets its own loudness when M turns the sound on: mine is set again after it, and when the sound first runs
  addEventListener('keydown', e => { if (e.code === 'KeyM') setTimeout(setVolume, 0, 0); });
  const first = () => { let n = 0; const iv = setInterval(() => { if (ready() || ++n > 50) clearInterval(iv); }, 100); removeEventListener('keydown', first); removeEventListener('mousedown', first); };
  addEventListener('keydown', first); addEventListener('mousedown', first);
  canvas.addEventListener('mousedown', e => {
    if (!locked) { if (e.button === 0) canvas.requestPointerLock(); return; }
    if ((e.button === 0 || e.button === 2) && EVN[0] < 64) EVQ[EVN[0]++] = mouse[e.button === 2 ? 1 : 0];
  });
  document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; MOUSE[0] = MOUSE[1] = 0; if (!locked) { HELD.fill(0); EVN[0] = 0; } onLock(locked); });
  document.addEventListener('mousemove', e => { if (locked) { MOUSE[0] += e.movementX; MOUSE[1] += e.movementY; } });
}

// ---------------- flight ----------------
// The free flight of the meadow (engine.js: fly, constrain) with the game's own speeds, and the arrow keys to look.
// cam: x, y, z, yaw, pitch, vx, vy, vz. SPD: slow, fast (m/s).
export const SPD = new Float64Array([4.2, 11]);
const RK = new Float64Array(ROCKS.length * 4);
let hf = null, groundY0 = 0;
const HN = WORLD.HM_N, HCELL = 2 * WORLD.HM_HALF / HN;
export const HQ = new Float64Array(3);        // ground height at (HQ[0], HQ[1]) -> HQ[2]
export function ground() {
  let fx = (HQ[0] + WORLD.HM_HALF) / HCELL - 0.5, fz = (HQ[1] + WORLD.HM_HALF) / HCELL - 0.5;
  fx = fx < 0 ? 0 : fx > HN - 1.001 ? HN - 1.001 : fx; fz = fz < 0 ? 0 : fz > HN - 1.001 ? HN - 1.001 : fz;
  const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * HN + ix;
  const a = hf[k], b = hf[k + 1], c = hf[k + HN], d = hf[k + HN + 1];
  HQ[2] = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
}
export function setupFlight(ctx) {
  hf = ctx.heightField; groundY0 = ctx.heightAt(0, 0);
  for (let i = 0; i < ROCKS.length; i++) { const R = ROCKS[i]; RK[i * 4] = R[0]; RK[i * 4 + 1] = ctx.heightAt(R[0], R[1]) + R[2] * 0.25; RK[i * 4 + 2] = R[1]; RK[i * 4 + 3] = R[2] * 1.08 + 0.1; }
}
export function hold(cam) { MOUSE[0] = 0; MOUSE[1] = 0; cam[5] = 0; cam[6] = 0; cam[7] = 0; }     // a pause: no travel, no turning
// The floor of the flight.  The ground is a map of half-metre facets, and a camera pressed against it at speed took a
// small jolt at every edge of one (its height changed speed there at once), and a larger one where a dive met the
// ground.  So the floor is the ground passed through two soft steps (FLR[0], FLR[1]: it bends where the ground has an
// edge), taken a little ahead of me so that I rise before the slope does, and sinking I slow down as it comes near.
const CLEAR = 1.05, FLR = new Float64Array(2);
export function land(cam) { HQ[0] = cam[0]; HQ[1] = cam[2]; ground(); FLR[0] = HQ[2] + CLEAR; FLR[1] = FLR[0]; }      // set down somewhere: the floor is the ground there
export function flyStep(cam, ctx, frozen) {      // (ctx, not its dt: a number handed to a call is boxed, one object a frame)
  const dt = ctx.dt;
  let yaw = cam[3] + MOUSE[0] * 0.0021 + (HELD[8] - HELD[7]) * 1.7 * dt, pitch = cam[4] - MOUSE[1] * 0.0021 + (HELD[9] - HELD[10]) * 1.3 * dt;
  MOUSE[0] = 0; MOUSE[1] = 0;
  pitch = pitch > 1.5 ? 1.5 : pitch < -1.5 ? -1.5 : pitch;
  cam[3] = yaw; cam[4] = pitch;
  const cp = Math.cos(pitch), sp = Math.sin(pitch), cy = Math.cos(yaw), sy = Math.sin(yaw);
  const f = frozen ? 0 : HELD[0] - HELD[1], s = frozen ? 0 : HELD[3] - HELD[2], u = frozen ? 0 : HELD[4] - HELD[5];
  const dx = cp * sy * f + cy * s, dy = sp * f + u, dz = -cp * cy * f + sy * s;
  const l = Math.sqrt(dx * dx + dy * dy + dz * dz), v = SPD[HELD[6] ? 1 : 0] / (l > 1 ? l : 1);       // (no branch for standing still or for Shift: the warm-up holds no key, and a load V8 has not seen there throws the code away at the first key press)
  const k = 1 - Math.exp(-dt * 6);
  cam[5] += (dx * v - cam[5]) * k; cam[6] += (dy * v - cam[6]) * k; cam[7] += (dz * v - cam[7]) * k;
  const over = cam[1] - FLR[1], sink = -(over > 0 ? over : 0) * 5 - 0.02;      // the fastest I may sink, so near the floor
  const lift = over > 0.7 ? 0 : over < 0 ? 1 : (1 - over / 0.7) * (1 - over / 0.7), f0 = FLR[1];     // and how much of the floor's rise I take with me, so near it
  cam[6] = cam[6] > sink ? cam[6] : sink;       // (the speed I am not allowed is not kept either: Q lifts me at once, and one that waits does not take me for flying)
  let x = cam[0] + cam[5] * dt, y = cam[1] + cam[6] * dt, z = cam[2] + cam[7] * dt;
  let r = Math.sqrt(x * x + z * z);
  if (r > WORLD.R) { x *= WORLD.R / r; z *= WORLD.R / r; r = WORLD.R; }
  // out of the oak's wood: wider than the meadow's own cylinder at the roots (where the trunk flares) and all the way up to the limbs
  const up = y - groundY0, keep = up < WORLD.TRUNK_H + 5 ? WORLD.TRUNK_R + 0.3 + 0.7 * Math.max(0, Math.min(1, (2.6 - up) * 0.7)) : 0;
  if (r < keep) {
    if (r < 1e-3) { x = keep; z = 0; } else { x *= keep / r; z *= keep / r; }
  }
  for (let i = 0; i < RK.length; i += 4) {
    const ex = x - RK[i], ey = y - RK[i + 1], ez = z - RK[i + 2], rr = RK[i + 3], d = Math.sqrt(ex * ex + ey * ey + ez * ez);
    if (d < rr && d > 1e-4) { const q = rr / d; x = RK[i] + ex * q; y = RK[i + 1] + ey * q; z = RK[i + 2] + ez * q; }
  }
  HQ[0] = x + cam[5] * 0.14; HQ[1] = z + cam[7] * 0.14; ground();
  const ahead = HQ[2];
  HQ[0] = x; HQ[1] = z; ground();
  const raw = (HQ[2] > ahead ? HQ[2] : ahead) + CLEAR, kf = 1 - Math.exp(-dt * 14);
  const far = raw - FLR[1], jump = far > 1.5 || far < -1.5 ? 1 : 0;      // set down somewhere else (a new night, the rehearsal): the floor is there at once
  FLR[0] += (raw - FLR[0]) * (jump ? 1 : kf); FLR[1] += (FLR[0] - FLR[1]) * (jump ? 1 : kf);
  const floor = FLR[1], rise = jump || floor < f0 ? 0 : (floor - f0) * lift;       // over the grass: level flight follows the ground
  y += rise;
  const hard = HQ[2] + 0.45;                      // (the soft floor lags the ground a little: never into it)
  y = y < floor ? floor : y;
  cam[0] = x; cam[2] = z; cam[1] = y < hard ? hard : y > WORLD.MAX_ALT ? WORLD.MAX_ALT : y;
}

// ---------------- sound ----------------
// Everything the game sounds goes into the meadow's own AudioContext (src/audio.js builds it on the first key or
// click), after its wind and crickets, so M mutes it too.  No sound files: every voice is a few oscillators.
//   phrase()  what a firefly flashes, as small bells: a long flash is its note, a short one a fifth above, each
//             colour with a voice of its own (green a struck bar that soon softens, amber a reed that holds, blue a
//             low bell with a partial that is no harmonic; violet sounds as amber and blue together, which is what
//             it says); far away it is duller, nearer the middle, and more of it is the air around it
//   sting()   what happens: a right answer, a wrong one, one that flies off, the old one waking, dawn
//   hum()     those that fly with me hum their notes, softly: the more of them, the fuller the chord
// A pause cuts the two ways into the echo (bus, send) off for good, with the tones that were already on their way,
// and what sounds after it goes two new ways: nothing is heard that the frozen night has not shown yet.
let AC = null, MASTER = null, OFFLINE = 0, rev = null, bus = null, send = null, wet = null, humG = null, noise = null, muted = 0, lastG = null;
const WAVE = [], HUMS = [], SAID = [];           // SAID[who]: the way out of what firefly who is flashing now (still() closes it)
export const QUIET = new Uint8Array(1);            // 1: nothing sounds (while the warm-up rehearses the game)
export const FL = new Float64Array([0.15, 0.52, 0.21]);     // a short flash, a long one, the dark between two (s): the game's own
export const HZ = new Float64Array([660, 495, 392, 587, 330]);   // the note of each colour, and of the old one
export const VOL = new Float64Array([1]);          // how loud the whole page is (0.25 to 1.5), kept for the next visit
try { const v = +localStorage.getItem('glimmer.vol'); if (v >= 0.25 && v <= 1.5) VOL[0] = v; } catch (e) { /* no storage: as loud as it comes */ }
const TIMBRE = [                                   // the harmonics of each voice
  [1, 0.3, 0.06, 0.02],                            // 0 green: a bar of glass
  [1, 0.4, 0.2, 0.08, 0.03],                       // 1 amber: warm, a reed
  [1, 0.06, 0.02],                                 // 2 blue: nearly pure
  [1, 0, 0.33, 0, 0.12],                           // 3 hollow (a wrong answer)
  [1, 0.4, 0.15, 0.12, 0.04],                      // 4 the old one: a deep bell
  [1, 0.3, 0.12],                                  // 5 my own light
  [1, 0.06, 0.02],                                 // 6 pure (sparks, the octave under the old one)
];
// How each voice is struck and held: its attack (s); the strike, a partial at so many times the note, its share and
// how soon it is gone (s); what a long flash sinks to and how fast (s); how loud a short one is.
const VOICE = [
  [0.008, 3, 0.3, 0.02, 0.45, 0.09, 1],            // green: struck, and soon softer
  [0.014, 4, 0.1, 0.02, 0.7, 0.12, 1],             // amber: it holds
  [0.01, 2.76, 0.22, 0.2, 0.7, 0.12, 0.85],        // blue: a bell, its odd partial rings on
  [0.016, 4, 0, 0.02, 0.7, 0.12, 1],
  [0.02, 2.76, 0.1, 0.3, 0.7, 0.12, 1],            // the old one: a larger bell
  [0.012, 4, 0.2, 0.022, 0.7, 0.12, 1],
  [0.012, 4, 0.2, 0.022, 0.7, 0.12, 1],
];
function lanes() {
  bus = AC.createGain(); bus.gain.value = muted ? 0 : 1; bus.connect(MASTER);
  send = AC.createGain(); send.gain.value = muted ? 0 : 1; send.connect(rev);
}
// the context to sound in (a test hands over an OfflineAudioContext and listens to what comes out)
export function into(ac, master, offline) {
  AC = ac; MASTER = master; OFFLINE = offline ? 1 : 0; HUMS.length = 0; WAVE.length = 0; SAID.length = 0;
  for (const h of TIMBRE) WAVE.push(ac.createPeriodicWave(new Float32Array(h.length + 1), new Float32Array([0, ...h])));
  // the air around them: a second of diffuse night, darker than what goes into it (its own noise, the same every time)
  rev = ac.createGain();
  const lp = ac.createBiquadFilter(); lp.frequency.value = 2600;
  const sr = ac.sampleRate, nr = Math.ceil(sr * 1.1), ir = ac.createBuffer(2, nr, sr), amp = 1 / Math.sqrt(0.08 * sr);
  let z = 12345;
  for (let c = 0; c < 2; c++) {
    const h = ir.getChannelData(c);
    for (let i = Math.ceil(sr * 0.012); i < nr; i++) { z = (Math.imul(z, 1664525) + 1013904223) >>> 0; h[i] = (z / 2147483648 - 1) * amp * Math.exp(-(i / sr - 0.012) / 0.16); }
  }
  const cv = ac.createConvolver(); cv.normalize = false; cv.buffer = ir;
  wet = ac.createGain(); wet.gain.value = muted ? 0 : 0.6;
  rev.connect(lp).connect(cv).connect(wet);
  wet.connect(master);
  humG = ac.createGain(); humG.gain.value = muted ? 0 : 1; humG.connect(master);
  const n = ac.sampleRate, nb = ac.createBuffer(1, n, n), d = nb.getChannelData(0);     // a second of noise, for the rush of one that joins
  for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
  noise = nb;
  lanes();
  if (!offline) setVolume(0);
}
function ready() {
  if (AC) return OFFLINE === 1 || AC.state === 'running';
  const a = window.BG && BG.audio && BG.audio();
  if (!a || !a.ac || a.ac.state !== 'running') return false;
  into(a.ac, a.master, 0);
  return true;
}
export function hush(on) {
  muted = on ? 1 : 0;
  if (!bus) return;
  const now = AC.currentTime, b = bus, s = send;
  wet.gain.setTargetAtTime(on ? 0 : 0.6, now, 0.012);        // (the echo that is still ringing is not heard either)
  humG.gain.setTargetAtTime(on ? 0 : 1, now, 0.05);
  // the two ways in are closed over a few milliseconds (at once would be a click), with what was on its way; what sounds after goes two new ways
  b.gain.setTargetAtTime(0, now, 0.008); s.gain.setTargetAtTime(0, now, 0.008);
  if (!OFFLINE) setTimeout(() => { b.disconnect(); s.disconnect(); }, 400);
  lanes();
  SAID.length = 0;
}
export function still(who) {                      // firefly who goes dark in the middle of its call: what is left of it is not heard
  const g = SAID[who];
  if (!g) return;
  g.gain.setTargetAtTime(0, AC.currentTime, 0.015); SAID[who] = null;
}
// louder, softer (step +1, -1), or as it is (0): the whole page's sound, the meadow's too
export function setVolume(step) {
  if (step) { VOL[0] = Math.max(0.25, Math.min(1.5, Math.round((VOL[0] + step * 0.25) * 4) / 4)); try { localStorage.setItem('glimmer.vol', String(VOL[0])); } catch (e) { /* for this visit */ } }
  const a = window.BG && BG.audio && BG.audio();
  if (a && a.ac && a.on) a.master.gain.setTargetAtTime(1.5 * VOL[0], a.ac.currentTime, 0.15);
  return a && a.ac ? (a.on ? 1 : 0) : -1;
}
// one flash as a bell: struck (a high partial that is soon gone), then the note
function bell(dest, t, f, d, gain, timbre, long, strike) {
  const V = VOICE[timbre], a = V[0], o = AC.createOscillator(), g = AC.createGain(), G = g.gain;
  if (!long) gain *= V[6];
  o.setPeriodicWave(WAVE[timbre]); o.frequency.setValueAtTime(f, t);
  G.setValueAtTime(0, t); G.linearRampToValueAtTime(gain, t + a);
  if (long) { G.setTargetAtTime(gain * V[4], t + a, V[5]); G.setTargetAtTime(0, t + (d > 0.064 ? d - 0.05 : a + 0.002), 0.045); }       // a long one holds, and ends with the light (the rest of one, after a pause: never before it has begun)
  else G.setTargetAtTime(0, t + a + 0.023, 0.055 + d * 0.1);                                                      // a short one is plucked
  o.connect(g).connect(dest); o.start(t); o.stop(t + d + 0.6);
  const pg = gain * V[2] * (strike === undefined ? 1 : strike);
  if (pg > 0 && f * V[1] < 7000) {
    const p = AC.createOscillator(), q = AC.createGain();
    p.frequency.setValueAtTime(f * V[1], t); q.gain.setValueAtTime(0, t); q.gain.linearRampToValueAtTime(pg, t + 0.004); q.gain.setTargetAtTime(0, t + 0.006, V[3]);
    p.connect(q).connect(dest); p.start(t); p.stop(t + 0.1 + V[3] * 7);
  }
}
function voiceBell(dest, t, f, d, gain, sp, long) {
  if (sp === 3) {                                  // violet: amber's voice and blue's, the second a breath after the first (two that speak as one)
    bell(dest, t, f * HZ[1] / HZ[3], d, gain * 0.52, 1, long); bell(dest, t + 0.022, f * HZ[2] / HZ[3], d, gain * 0.5, 2, long);
  } else {
    bell(dest, t, f, d, gain, sp, long);
    if (sp === 4) bell(dest, t, f * 0.5, d, gain * 0.55, 6, long, 0);       // the old one: an octave below as well
  }
}
// where a sound comes from: the farther off (dist in metres), the duller, the nearer the middle (pan -1 to 1), and the
// more of it is the air around it and the less the thing itself
function place(pan, dist) {
  const far = Math.min(1, dist / 25), k = pan * (1 - 0.4 * far);
  const lp = AC.createBiquadFilter(), p = new StereoPannerNode(AC, { pan: k < -1 ? -1 : k > 1 ? 1 : k }), w = AC.createGain(), dry = AC.createGain();
  lp.frequency.value = Math.max(800, 7500 / (1 + dist / 9)); lp.Q.value = 0.4;
  w.gain.value = 0.4 + 0.6 * far; dry.gain.value = 1 - 0.4 * far;
  const out = AC.createGain();
  lp.connect(p); p.connect(out); out.connect(dry).connect(bus); out.connect(w); w.connect(send); lastG = out;
  return lp;
}
// The flashes of a pattern (first flash in bit 0, 1 = long) in the voice of colour sp, from so many seconds into it
// (after a pause: the rest).  sp 5 is my own light.
export function phrase(sp, bits, len, from, gain, pan, dist, who) {
  if (QUIET[0] || !ready()) return;
  const dest = place(pan, dist), t0 = AC.currentTime + 0.005, hz = sp === 5 ? 440 : HZ[sp];
  if (who >= 0) SAID[who] = lastG;
  let s = 0;
  for (let k = 0; k < len; k++) {
    const L = (bits >> k) & 1, d = FL[L], f = L ? hz : hz * 1.5;
    if (s >= from) voiceBell(dest, t0 + s - from, f, d, gain, sp, L);
    else if (s + d > from + 0.03) voiceBell(dest, t0, f, s + d - from, gain, sp, L);
    s += d + FL[2];
  }
}
// What happens.  0 it joins me (sp its colour)  1 a wrong answer  2 it flies off  3 the old one wakes  4 dawn
// 5 a grey dawn  6 the old one changes its tongue  7 a new night  8 counted extra (read off the light, worked out unseen)
export function sting(kind, sp, pan) {
  if (QUIET[0] || !ready()) return;
  const t = AC.currentTime + 0.01, hz = HZ[sp];
  if (kind === 0) {                                // its own note, the fifth, the sixth and the ninth above, and sparks
    const dest = place(pan, 2);
    for (let k = 0; k < 4; k++) voiceBell(dest, t + 0.1 + k * 0.09, hz * [1, 1.5, 1.6875, 2.25][k], 0.22, [0.1, 0.09, 0.08, 0.06][k], sp, 0);
    for (let k = 0; k < 3; k++) bell(place(k === 1 ? 0.7 : -0.7 + k * 0.5, 6), t + 0.5 + k * 0.08, hz * [3, 4, 4.5][k], 0.15, 0.022, 6, 0, 0);     // sparks
    const n = AC.createBufferSource(), f = AC.createBiquadFilter(), g = AC.createGain();      // and the rush of its flight to me
    n.buffer = noise; f.type = 'bandpass'; f.Q.value = 1.4; f.frequency.setValueAtTime(500, t); f.frequency.exponentialRampToValueAtTime(2600, t + 0.55);
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.04, t + 0.25); g.gain.linearRampToValueAtTime(0, t + 0.7);
    n.connect(f).connect(g).connect(dest); n.start(t); n.stop(t + 0.8);
  } else if (kind === 1) {                         // two hollow notes, the second a little under the first: its light goes out
    const dest = place(pan, 14);
    bell(dest, t + 0.12, 311.1, 0.3, 0.12, 3, 1); bell(dest, t + 0.42, 293.7, 0.42, 0.12, 3, 1);
  } else if (kind === 2) {                         // it blinks away into the night: its own short flashes, sooner and fainter each, farther and farther off
    let at = t + 0.5;
    for (let k = 0; k < 5; k++) {
      voiceBell(place(pan + (pan < 0 ? -0.08 : 0.08) * k, 10 + k * 9), at, hz * (k & 1 ? 1 : 1.5), 0.15, 0.11 * Math.pow(0.62, k), sp, 0);
      at += 0.28 - k * 0.04;
    }
  } else if (kind === 3) {                         // a gong under the oak: partials that are not a chord, the high ones gone first
    const dest = place(pan, 22);
    for (let k = 0; k < 5; k++) {
      const o = AC.createOscillator(), g = AC.createGain();
      o.frequency.setValueAtTime(165 * [1, 1.47, 2.11, 2.89, 4.3][k], t); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.14 * [1, 0.45, 0.4, 0.28, 0.12][k], t + 0.04); g.gain.setTargetAtTime(0, t + 0.07, [1.6, 1.2, 0.9, 0.6, 0.3][k]);
      o.connect(g).connect(dest); o.start(t); o.stop(t + 7.5);
    }
  } else if (kind === 4) {                         // dawn: a chord that rises slowly out of nothing (E G B E D)
    const dest = place(0, 12), notes = [164.8, 196, 246.9, 329.6, 587.3];
    for (let k = 0; k < notes.length; k++) {
      const o = AC.createOscillator(), g = AC.createGain(), a = t + 0.3 + k * 0.5;
      o.setPeriodicWave(WAVE[2]); o.frequency.setValueAtTime(notes[k], a); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(0.05, a + 1.4); g.gain.setTargetAtTime(0, a + 3.2, 1.3);
      o.connect(g).connect(dest); o.start(a); o.stop(a + 9);
    }
  } else if (kind === 5) {                         // a grey dawn: two notes that sink, each with its octave (a small speaker has no more of it)
    const dest = place(0, 12);
    for (let k = 0; k < 4; k++) {
      const o = AC.createOscillator(), g = AC.createGain(), a = t + 0.3 + (k >> 1) * 0.9;
      o.setPeriodicWave(WAVE[k & 1 ? 5 : 2]); o.frequency.setValueAtTime((k >> 1 ? 174.6 : 196) * (k & 1 ? 2 : 1), a); g.gain.setValueAtTime(0, a); g.gain.linearRampToValueAtTime(k & 1 ? 0.028 : 0.075, a + 1.4); g.gain.setTargetAtTime(0, a + 3.2, 1.3);
      o.connect(g).connect(dest); o.start(a); o.stop(a + 9);
    }
  } else if (kind === 6) {                         // the old one turns to another tongue: its own note, twice, low
    const dest = place(pan, 10);
    bell(dest, t + 0.9, 165, 0.3, 0.1, 4, 1); bell(dest, t + 1.25, 220, 0.5, 0.1, 4, 1);
  } else if (kind === 7) {                         // a new night
    const dest = place(0, 12);
    bell(dest, t + 0.1, 329.6, 0.4, 0.07, 6, 1); bell(dest, t + 0.45, 493.9, 0.6, 0.07, 6, 1);
  } else if (kind === 8) {                         // that counted extra: three small bells, high but round
    for (let k = 0; k < 3; k++) bell(place(-0.5 + k * 0.5, 4), t + 0.62 + k * 0.07, [880, 1108.7, 1318.5][k], 0.2, 0.04, 5, 0, 0);
  }
}
// Those that fly with me hum: n0..n3 of green, amber, blue and violet (0: silent), an octave under their notes (blue, the lowest, at its own).
export function hum(n0, n1, n2, n3) {
  if (QUIET[0] || !ready()) return;
  if (!HUMS.length && n0 + n1 + n2 + n3 === 0) return;      // (no one to hum yet: nothing is started)
  if (!HUMS.length) {
    const lp = AC.createBiquadFilter(), tr = AC.createGain(), lfo = AC.createOscillator(), ld = AC.createGain();
    lp.frequency.value = 1100; tr.gain.value = 0.8; lfo.frequency.value = 0.13; ld.gain.value = 0.2;       // it breathes
    lfo.connect(ld).connect(tr.gain); lfo.start(); lp.connect(tr).connect(humG); tr.connect(rev);
    const sway = AC.createOscillator(), sd = AC.createGain(); sway.frequency.value = 0.071; sd.gain.value = 320; sway.connect(sd).connect(lp.frequency); sway.start();      // and it opens and closes, slowly
    for (let sp = 0; sp < 4; sp++) {
      const g = AC.createGain(); g.gain.value = 0; g.connect(lp);
      for (const cents of [-5, 5]) { const o = AC.createOscillator(); o.setPeriodicWave(WAVE[2]); o.frequency.value = HZ[sp] * (sp === 2 ? 1 : 0.5); o.detune.value = cents; o.connect(g); o.start(); }
      HUMS.push(g);
    }
  }
  const n = [n0, n1, n2, n3];
  for (let sp = 0; sp < 4; sp++) HUMS[sp].gain.setTargetAtTime(0.006 * Math.sqrt(n[sp]), AC.currentTime, n[sp] ? 1.2 : 2.5);
}

// ---------------- the page ----------------
export const el = $;
export function show(id, on) { const e = $(id); if (e) e.style.display = on ? '' : 'none'; }
export function text(id, s) { const e = $(id); if (e && e.textContent !== s) e.textContent = s; }
export function html(id, s) { const e = $(id); if (e) e.innerHTML = s; }
export const clock = s => { s = Math.max(0, s | 0); return (s / 60 | 0) + ':' + String(s % 60).padStart(2, '0'); };

// A small random generator with a seed (?seed=), so a run can be played again as it was.
export function rng(seed) {
  let s = (Math.imul(seed ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;      // seeds 1, 2, 3 ... must not give nights that are alike
  for (let i = 0; i < 8; i++) { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; }
  return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
}
