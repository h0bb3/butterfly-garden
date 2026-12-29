// ECHO LIGHT, prototype B: glow-worms hide in the dark meadow. Send out a ring of light: where it passes one, it
// answers with a glint. Every kind behaves in its own way, which is for the player to find out. Fewest pulses wins.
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
import { ROCKS } from '../../src/core/world.js';
import { createGlow, SP, LT, N } from '../nightkit/glow.js';
import { HELD, EVQ, EVN, QUIET, setupInput, setupFlight, flyStep, tone, el, show, text, html, clock, rng, HQ, ground } from '../nightkit/kit.js';

const Q = new URLSearchParams(location.search);
const rand = rng(+Q.get('seed') || (Math.random() * 1e9) | 0);

const KIND = [
  { name: 'green', css: '#a6ff5c', col: [0.5, 1.0, 0.22], hz: 880, fact: 'Green glow-worms answer every ring of light that passes them.' },
  { name: 'amber', css: '#ffb23d', col: [1.0, 0.55, 0.1], hz: 660, fact: 'Amber glow-worms hide from a light that starts near them. They only answer a ring that has come a long way.' },
  { name: 'blue', css: '#6fb4ff', col: [0.28, 0.55, 1.0], hz: 1175, fact: 'Blue glow-worms bolt when something rushes at them. Drift in slowly and they stay.' },
];
const NW = 9, PER = 3, NPULSE = 3, RSPEED = 17, RMAX = 60, RMIN = 16, SHY = 22, CATCH = 1.7, PAR = 14;
const KD = new Int8Array(NW), CAUGHT = new Int8Array(NW), SEEN = new Int8Array(NW), HUSH = new Int8Array(NW);
const POS = new Float64Array(NW * 3), FOL = new Float64Array(NW * 3), GLT = new Float64Array(NW), PH = new Float64Array(NW), RUN = new Float64Array(NW * 4);   // RUN: from x, z, until, since
const PU = new Float64Array(NPULSE * 6);          // pulses: x, y, z, radius now, radius before (radius < 0: free), how far it will go
// the game: 0 started, 1 caught, 2 pulses, 3 won, 4 texts to redraw, 5 live, 6..8 caught of each kind, 9 fact shown (bits)
const GS = new Int32Array(14);                   // 11 the second the clock shows
const RH = new Int32Array(1);                    // steps of the rehearsal
const GT = new Float64Array(8);                   // 0 began, 1 won, 2 last pulse, 3 x before, 4 z before, 5 my speed, 6 the last hint, 7 now

function reset(ctx) {
  GS.fill(0); GT.fill(0); GT[2] = -9;
  for (let p = 0; p < NPULSE; p++) PU[p * 6 + 3] = -1;
  for (let i = 0; i < NW; i++) {
    KD[i] = (i / PER) | 0; CAUGHT[i] = 0; SEEN[i] = 0; HUSH[i] = 0; GLT[i] = -99; PH[i] = rand() * 6.283; RUN[i * 4 + 2] = -9;
    for (let n = 0; n < 400; n++) {            // somewhere in the meadow, not too near another, the oak, a boulder or where the game begins
      const a = rand() * 6.283, r = 14 + 58 * Math.sqrt(rand()), x = Math.cos(a) * r, z = Math.sin(a) * r;
      let ok = Math.hypot(x - 14, z - 21) > 12 + (KD[i] ? 16 : 0);
      for (let k = 0; k < i; k++) if (Math.hypot(x - POS[k * 3], z - POS[k * 3 + 2]) < 17) ok = false;
      for (const R of ROCKS) if (Math.hypot(x - R[0], z - R[1]) < R[2] + 1.5) ok = false;
      if (i === 0 && Math.hypot(x - 14, z - 21) > 30) ok = false;       // the first green one is near: the first ring finds something
      POS[i * 3] = x; POS[i * 3 + 2] = z;
      if (ok) break;
    }
    POS[i * 3 + 1] = ctx.heightAt(POS[i * 3], POS[i * 3 + 2]) + 0.35;
  }
}
function chime(i, ctx, soft) {
  const dx = POS[i * 3] - ctx.camPos[0], dz = POS[i * 3 + 2] - ctx.camPos[2], d = Math.sqrt(dx * dx + dz * dz);
  const pan = Math.max(-1, Math.min(1, (dx * ctx.camRight[0] + dz * ctx.camRight[2]) / (d + 3))), g = (soft ? 0.08 : 0.22) / (1 + d * d / 500), hz = KIND[KD[i]].hz;
  tone(hz, 0.5, g, 'sine', 0, pan); tone(hz * 1.5, 0.7, g * 0.6, 'sine', 0.09, pan);
}
function drawStat(t) {
  let s = '';
  for (let k = 0; k < 3; k++) s += `<span style="color:${KIND[k].css}">${'●'.repeat(GS[6 + k])}${'○'.repeat(PER - GS[6 + k])}</span> &nbsp;`;
  html('stat', `${s}<br>rings of light sent  ${GS[2]}  <span style="color:#9aa3b8">(★★★ up to ${PAR})</span><br>${clock(t - GT[0])}`);
}
function drawBook() {
  let s = '<h4>What you have learnt</h4>';
  for (let k = 0; k < 3; k++) if (GS[9] & (1 << k)) s += `<div class="ln" style="color:${KIND[k].css}">${KIND[k].fact}</div>`;
  if (!GS[9]) s += '<div style="color:#9aa3b8">Nothing yet. The three kinds do not behave alike: what you see one of them do is written here.</div>';
  html('book', s);
}
const STEP = [0.5, 0.625, 0.75, 1];
const hint = s => { text('top', s); GT[6] = GT[7]; };
function learn(kd) { if (!(GS[9] & (1 << kd))) { GS[9] |= 1 << kd; GS[4] |= 2; } }
function menu(body) { html('menuin', body); show('menu', true); }
function toggleBook() { if (!GS[5]) return; const b = el('book'); b.style.display = b.style.display === 'none' ? '' : 'none'; }
function again() { if (GS[5]) location.reload(); }
function endScreen() {
  if (!GS[5]) return;
  const n = GS[2], stars = n <= PAR ? 3 : n <= PAR + 9 ? 2 : 1;
  menu(`<h1>Dawn</h1><p>All nine glow-worms fly with you.</p><p style="font-size:30px;color:#f3cf7a">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</p><p>${n} ring${n === 1 ? '' : 's'} of light &nbsp;·&nbsp; ${clock(GT[1] - GT[0])}</p><p>Three stars for ${PAR} rings or fewer. Another night they hide somewhere else.</p><p class="go"><kbd>R</kbd> play another night</p>`);
}
// The engine's warm-up calls control() thousands of times before the player comes.  Then this plays whole nights by a
// script: rings from near and far, low and high, a rush at every glow-worm, a look from above, a catch.  Every branch of
// control() has to be taken here: the first time V8 meets one it has not seen it throws the optimized code away, and
// until it has optimized again every number is boxed (kilobytes of garbage a frame).
function rehearse(cam, ctx) {
  const n = RH[0]++, ph = n % 120, slot = (n / 120) | 0, i = slot % NW, mode = ((slot / NW) | 0) % 3, j = i * 3;
  if (n === 0 || (GS[3] === 2 && ph === 0)) reset(ctx);
  if (!GS[0]) EVQ[EVN[0]++] = 9;
  let put = 0;
  if (ph === 0) { cam[0] = POS[j] + (mode === 0 ? 30 : 20); cam[1] = POS[j + 1] + (mode === 2 ? 8 : 0.6); cam[2] = POS[j + 2]; EVQ[EVN[0]++] = 1; put = 1; }
  else if (ph === 70 && mode === 0) { cam[1] = POS[j + 1] + 20; EVQ[EVN[0]++] = 1; EVQ[EVN[0]++] = 4; }
  else if (ph === 90) { cam[0] = POS[j]; cam[1] = POS[j + 1] + 3.5; cam[2] = POS[j + 2]; put = 1; }
  else if (ph === 100 && mode < 2) { cam[0] = POS[j] + 9; cam[1] = POS[j + 1] + 0.5; cam[2] = POS[j + 2]; }
  else if (ph === 110 && mode === 2) { cam[0] = POS[j]; cam[1] = POS[j + 1] + 0.5; cam[2] = POS[j + 2]; put = 1; EVQ[EVN[0]++] = 8; }
  if (put) { GT[3] = cam[0]; GT[4] = cam[2]; GT[5] = 0; }
}

const game = {
  control(cam, ctx) {
    const dt = ctx.dt, t = ctx.time, live = GS[5];
    flyStep(cam, dt, live && !GS[0]);
    GT[7] = t;
    if (!live) rehearse(cam, ctx);
    const cp = Math.cos(cam[4]), fx = cp * Math.sin(cam[3]), fy = Math.sin(cam[4]), fz = -cp * Math.cos(cam[3]), rx = Math.cos(cam[3]), rz = Math.sin(cam[3]);
    const vx = cam[0] - GT[3], vz = cam[2] - GT[4];
    GT[5] += ((dt > 1e-4 ? Math.sqrt(vx * vx + vz * vz) / dt : 0) - GT[5]) * 0.2; GT[3] = cam[0]; GT[4] = cam[2];
    for (let e = 0; e < EVN[0]; e++) {
      const a = EVQ[e];
      if (!GS[0]) { if (a === 9 || a === 1) { GS[0] = 1; GT[0] = t; show('menu', false); hint('It is dark, and they are hiding. Send out a ring of light (Space).'); } continue; }
      if (a === 8) again();
      if (GS[3]) continue;
      if (a === 1 && t - GT[2] > 1.2) {                       // a ring of light
        for (let p = 0; p < NPULSE; p++) if (PU[p * 6 + 3] < 0) {
          HQ[0] = cam[0]; HQ[1] = cam[2]; ground();
          PU[p * 6] = cam[0]; PU[p * 6 + 1] = HQ[2]; PU[p * 6 + 2] = cam[2]; PU[p * 6 + 3] = 0.5; PU[p * 6 + 4] = 0;
          { const h = cam[1] - HQ[2], k = h < 2 ? 1 : h > 14 ? 0 : 1 - (h - 2) / 12; PU[p * 6 + 5] = RMIN + (RMAX - RMIN) * k; if (k < 0.6 && !(GS[10] & 1)) { GS[10] |= 1; hint('From up here the ring soon fades. It runs along the ground: send it from low down and it goes far.'); } }
          GS[2]++; GT[2] = t;
          tone(110, 0.9, 0.3, 'sine', 0, 0); tone(220, 0.5, 0.12, 'triangle', 0, 0); if (GS[2] === 1) hint('Watch where the ring passes. Something that glints wants to be found: fly to it.');
          break;
        }
      } else if (a === 4) toggleBook();
    }
    EVN[0] = 0;
    let ns = 0, nl = 0;
    // ---- the rings run out ----
    for (let p = 0; p < NPULSE; p++) {
      const o = p * 6;
      if (PU[o + 3] < 0) continue;
      PU[o + 4] = PU[o + 3]; PU[o + 3] += RSPEED * dt;
      if (PU[o + 3] > PU[o + 5]) { PU[o + 3] = -1; continue; }
      const k = 1 - PU[o + 3] / PU[o + 5], w = 10 * Math.sqrt(k) + 0.5, q = nl * 8;
      LT[q] = PU[o]; LT[q + 1] = PU[o + 1]; LT[q + 2] = PU[o + 2]; LT[q + 3] = PU[o + 3];
      LT[q + 4] = 2.4 * w; LT[q + 5] = 1.7 * w; LT[q + 6] = 0.9 * w; LT[q + 7] = 1.1 + PU[o + 3] * 0.03; nl++;
    }
    // ---- the glow-worms ----
    let fol = 0, sr = 0, sg = 0, sb = 0;
    const k4 = 1 - Math.exp(-dt * 3.5);
    for (let i = 0; i < NW; i++) {
      const j = i * 3, kd = KD[i], c = KIND[kd].col;
      if (CAUGHT[i]) {                               // it flies with me now
        const a = PH[i] + t * (1.1 + 0.2 * (i % 3)), rad = 0.5 + 0.14 * (fol % 3), ca = Math.cos(a) * rad, sa = Math.sin(a) * rad * 0.18, w = Math.sin(t * 0.8 + PH[i]) * 0.2;
        const tx = cam[0] + fx * (1.7 + w) + rx * ca, ty = cam[1] + fy * (1.7 + w) - 0.95 + sa, tz = cam[2] + fz * (1.7 + w) + rz * ca;
        FOL[j] += (tx - FOL[j]) * k4; FOL[j + 1] += (ty - FOL[j + 1]) * k4; FOL[j + 2] += (tz - FOL[j + 2]) * k4;
        const b = 0.3 + 0.1 * Math.sin(t * 3 + PH[i]), o = ns * 8;
        SP[o] = FOL[j]; SP[o + 1] = FOL[j + 1]; SP[o + 2] = FOL[j + 2]; SP[o + 3] = 0.09; SP[o + 4] = c[0] * b * 5; SP[o + 5] = c[1] * b * 5; SP[o + 6] = c[2] * b * 5; SP[o + 7] = 0; ns++;
        sr += c[0]; sg += c[1]; sb += c[2];
        fol++;
        continue;
      }
      const dx = POS[j] - cam[0], dy = POS[j + 1] - cam[1], dz = POS[j + 2] - cam[2], dd = dx * dx + dy * dy + dz * dz;
      // a ring passes it
      for (let p = 0; p < NPULSE; p++) {
        const o = p * 6;
        if (PU[o + 3] < 0) continue;
        const ex = POS[j] - PU[o], ez = POS[j + 2] - PU[o + 2], d = Math.sqrt(ex * ex + ez * ez);
        if (d > PU[o + 4] && d <= PU[o + 3]) {
          if (kd === 1 && d < SHY) { HUSH[i]++; if (SEEN[i]) { learn(1); if (HUSH[i] === 1) hint('An amber one answered here before. Now your light starts close by, and it stays dark.'); } }
          else { GLT[i] = t; SEEN[i] = 1; chime(i, ctx, 0); }
        }
      }
      // the blue ones bolt from what comes fast
      if (kd === 2 && t > RUN[i * 4 + 2] && dd < 100 && GT[5] > 6.5) {
        const d = Math.sqrt(dx * dx + dz * dz) + 1e-3, nx = POS[j] + dx / d * 13, nz = POS[j + 2] + dz / d * 13, r = Math.sqrt(nx * nx + nz * nz), s = Math.min(1, 85 / r);
        RUN[i * 4] = POS[j]; RUN[i * 4 + 1] = POS[j + 2]; RUN[i * 4 + 2] = t + 1.1; RUN[i * 4 + 3] = t;
        POS[j] = nx * s; POS[j + 2] = nz * s; HQ[0] = POS[j]; HQ[1] = POS[j + 2]; ground(); POS[j + 1] = HQ[2] + 0.35;
        GLT[i] = t + 0.6; SEEN[i] = 1; learn(2);
        tone(1400, 0.25, 0.1, 'triangle', 0, 0); tone(900, 0.3, 0.08, 'triangle', 0.12, 0); hint('Something blue darted off through the grass. You came at it fast.');
      }
      // caught?
      if (dx * dx + dz * dz < CATCH * CATCH && dy > -3.2 && dy < 1 && GS[0] && !GS[3] && t > RUN[i * 4 + 2]) {
        CAUGHT[i] = 1; GS[1]++; GS[6 + kd]++; FOL[j] = POS[j]; FOL[j + 1] = POS[j + 1]; FOL[j + 2] = POS[j + 2]; GS[4] |= 1;
        if (kd === 0 || GS[6 + kd] >= 2) learn(kd);
        for (let k = 0; k < 4; k++) tone(KIND[kd].hz * STEP[k], 0.25, 0.14, 'sine', k * 0.09, 0);
        hint(GS[1] >= NW ? 'That was the last of them.' : `Found: ${kd === 1 ? 'an' : 'a'} ${KIND[kd].name} one. It flies with you.  ${NW - GS[1]} still hide${NW - GS[1] === 1 ? 's' : ''}.`);
        if (GS[1] >= NW) { GS[3] = 1; GT[1] = t; ctx.NS[1] = 0; }
        continue;
      }
      // what is seen of it: a glint that dies down to an ember, and its dash if it bolted
      const g = t - GLT[i];
      let b = g < 0 ? 0 : g < 0.25 ? g / 0.25 : g < 14 ? Math.exp(-(g - 0.25) * 0.36) : 0;
      if (dd < 16) b = Math.max(b, 0.15);                         // close enough to see it in the grass
      const rn = t - RUN[i * 4 + 3];
      if (rn >= 0 && rn < 1.1) {                                  // sparks along its dash
        for (let s = 0; s < 6; s++) {
          const u = Math.min(1, rn / 0.6) * (s + 1) / 6, o = ns * 8, f = 1 - rn / 1.1;
          SP[o] = RUN[i * 4] + (POS[j] - RUN[i * 4]) * u; SP[o + 2] = RUN[i * 4 + 1] + (POS[j + 2] - RUN[i * 4 + 1]) * u; SP[o + 1] = POS[j + 1] + 0.3;
          SP[o + 3] = 0.14; SP[o + 4] = c[0] * 5 * f; SP[o + 5] = c[1] * 5 * f; SP[o + 6] = c[2] * 5 * f; SP[o + 7] = 0; ns++;
        }
      }
      if (b > 0.004) {
        const o = ns * 8, q = nl * 8, tw = 0.8 + 0.2 * Math.sin(t * 9 + PH[i]);
        SP[o] = POS[j]; SP[o + 1] = POS[j + 1] + 0.25; SP[o + 2] = POS[j + 2]; SP[o + 3] = 0.2 + 0.25 * b;
        SP[o + 4] = c[0] * b * 12 * tw; SP[o + 5] = c[1] * b * 12 * tw; SP[o + 6] = c[2] * b * 12 * tw; SP[o + 7] = b > 0.3 ? 1 : 0; ns++;
        if (b > 0.08 && dd > 64) {                               // a beam over it, seen from across the meadow
          const o2 = ns * 8, e = b * b;
          SP[o2] = POS[j]; SP[o2 + 1] = POS[j + 1]; SP[o2 + 2] = POS[j + 2]; SP[o2 + 3] = 9; SP[o2 + 4] = c[0] * e * 2.2; SP[o2 + 5] = c[1] * e * 2.2; SP[o2 + 6] = c[2] * e * 2.2; SP[o2 + 7] = 2; ns++;
        }
        if (nl < 22) { LT[q] = POS[j]; LT[q + 1] = POS[j + 1] + 0.4; LT[q + 2] = POS[j + 2]; LT[q + 3] = 5; LT[q + 4] = c[0] * b * 22; LT[q + 5] = c[1] * b * 14; LT[q + 6] = c[2] * b * 9; LT[q + 7] = 0; nl++; }
      }
    }
    if (fol > 0 && nl < 23) {                       // those that fly with me light the ground together
      const q = nl * 8, w = 4 / (1 + 0.25 * fol);
      LT[q] = cam[0] + fx * 2.3; LT[q + 1] = cam[1] + fy * 2.3 - 0.5; LT[q + 2] = cam[2] + fz * 2.3; LT[q + 3] = 3.4 + 0.3 * fol;
      LT[q + 4] = sr * w; LT[q + 5] = sg * w * 0.65; LT[q + 6] = sb * w * 0.4; LT[q + 7] = 0; nl++;
    }
    // my own glow, brighter for a moment when a ring leaves
    if (nl < 24) {
      const q = nl * 8, f = 2 + 14 * Math.exp(-(t - GT[2]) * 3);
      LT[q] = cam[0] + fx * 0.7; LT[q + 1] = cam[1] + fy * 0.7 - 0.2; LT[q + 2] = cam[2] + fz * 0.7; LT[q + 3] = 5; LT[q + 4] = 2.2 * f; LT[q + 5] = 1.5 * f; LT[q + 6] = 0.7 * f; LT[q + 7] = 0; nl++;
    }
    if (GS[0] && live) { N[0] = ns; N[1] = nl; } else { N[0] = 0; N[1] = 0; }
    if (GS[4] & 2) drawBook();
    const sec = (GS[3] ? GT[1] - GT[0] : t - GT[0]) | 0;            // the clock is written when its second changes, not every frame
    if (GS[4] || (GS[0] && sec !== GS[11])) { GS[11] = sec; drawStat(GS[3] ? GT[1] : t); }
    if (GS[0] && !GS[3] && GT[6] >= 0 && t - GT[6] > 9) { GT[6] = -1; text('top', ''); }
    GS[4] = 0;
    if (GS[3] === 1 && t - GT[1] > 5) { GS[3] = 2; endScreen(); }
  },
  begin(cam, ctx) {
    reset(ctx); QUIET[0] = 0; text('top', ''); document.body.classList.remove('warm');
    ctx.NS[0] = ctx.NS[1] = 1; ctx.sense = 0.25;
    cam.fill(0); cam[0] = 14; cam[2] = 21; HQ[0] = 14; HQ[1] = 21; ground(); cam[1] = HQ[2] + 2.2; cam[3] = Math.atan2(-14, 21) + 0.25; cam[4] = -0.08;
    GT[3] = cam[0]; GT[4] = cam[2];
    EVN[0] = 0; HELD.fill(0); GS[5] = 1; GS[4] = 3;
    window.BG.game = { GS, GT, KD, POS, CAUGHT, PU };      // for tooling
    el('o').style.display = 'none'; show('book', true); show('talk', false); show('keys', true);
    html('keys', '<b>W A S D</b> fly &nbsp; <b>arrows / mouse</b> look &nbsp; <b>Q E</b> up, down &nbsp; <b>Shift</b> fast<br><b>Space</b> send out a ring of light &nbsp; fly into a glint to catch it &nbsp; <b>Tab</b> notes');
    menu(`<h1>Echo Light</h1><p><i>prototype B · find what hides in the dark</i></p><p>Nine glow-worms hide in the night meadow. Send out a <b>ring of light</b>: it runs along the ground, and where it passes one of them, it answers with a glint. Fly there and it is yours.<br>But the three kinds do not behave alike. Watch what each one does, and find them all with as few rings as you can.</p>
<table><tr><td>W A S D</td><td>fly &nbsp;·&nbsp; <kbd>Q</kbd> up &nbsp;<kbd>E</kbd> down &nbsp;·&nbsp; <kbd>Shift</kbd> faster</td></tr><tr><td>mouse or arrow keys</td><td>look around</td></tr><tr><td><kbd>Space</kbd> or mouse button</td><td>send out a ring of light</td></tr><tr><td><kbd>Tab</kbd></td><td>what you have learnt &nbsp;·&nbsp; <kbd>M</kbd> sound &nbsp;·&nbsp; <kbd>R</kbd> new night</td></tr></table>
<p class="go">Click, or press <kbd>Enter</kbd>, to begin</p>`);
  },
};
setupInput(el('c'), { Space: 1, Tab: 4, KeyR: 8, Enter: 9 }, [1, 1]);
el('menu').addEventListener('click', () => { if (EVN[0] < 64) EVQ[EVN[0]++] = 9; el('c').requestPointerLock(); });
addEventListener('keydown', e => { if (e.code === 'Enter' && !document.pointerLockElement) el('c').requestPointerLock(); });
QUIET[0] = 1;
start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio, createGlow, ctx => { setupFlight(ctx); return null; }], game);
