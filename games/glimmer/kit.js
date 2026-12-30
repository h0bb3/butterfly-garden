// NIGHT KIT: what the night games share: keys and mouse, the flight of a small glowing thing, tones, and the page's texts.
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
  HQ[0] = x; HQ[1] = z; ground();
  const floor = HQ[2] + 0.95;                     // over the grass: level flight follows the ground
  cam[0] = x; cam[2] = z; cam[1] = y < floor ? floor : y > WORLD.MAX_ALT ? WORLD.MAX_ALT : y;
}

// ---------------- sound ----------------
// Tones go into the meadow's own AudioContext (src/audio.js builds it on the first key or click), so M mutes them too.
let rev = null, bus = null, send = null, wet = null, muted = 0, AC = null, MASTER = null;
export const QUIET = new Uint8Array(1);            // 1: no tone sounds (while the warm-up rehearses the game)
// The game's tones go two ways, dry (bus) and into the echo (send).  A pause cuts both off for good, with the tones that
// were already on their way, and what sounds after it goes two new ways: nothing is heard that the frozen night has
// not shown yet.
function lanes() {
  bus = AC.createGain(); bus.gain.value = muted ? 0 : 1; bus.connect(MASTER);
  send = AC.createGain(); send.gain.value = muted ? 0 : 1; send.connect(rev);
}
export function hush(on) {
  muted = on ? 1 : 0;
  if (!bus) return;
  wet.gain.value = on ? 0 : 1;          // (the echo that is still ringing is not heard either)
  if (on) { bus.gain.value = 0; send.gain.value = 0; } else lanes();
}
export function tone(freq, dur, gain, type, when, pan) {
  if (QUIET[0]) return;
  const a = window.BG && BG.audio && BG.audio();
  if (!a || !a.ac || a.ac.state !== 'running') return;
  const ac = a.ac, t = ac.currentTime + (when || 0), o = ac.createOscillator(), g = ac.createGain(), p = new StereoPannerNode(ac, { pan: pan || 0 });
  if (!rev) {             // a little air around them
    rev = ac.createDelay(0.5); rev.delayTime.value = 0.19;
    const fb = ac.createGain(); fb.gain.value = 0.32; const lp = ac.createBiquadFilter(); lp.frequency.value = 2400;
    rev.connect(lp).connect(fb).connect(rev); wet = ac.createGain(); wet.gain.value = muted ? 0 : 1; lp.connect(wet); wet.connect(a.master);
    AC = ac; MASTER = a.master; lanes();
  }
  o.type = type || 'sine'; o.frequency.setValueAtTime(freq, t);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.012); g.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.25 + 0.02);
  o.connect(g).connect(p); p.connect(bus); p.connect(send);
  o.start(t); o.stop(t + dur * 2.2 + 0.3);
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
