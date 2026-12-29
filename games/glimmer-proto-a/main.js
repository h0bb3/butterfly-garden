// GLIMMER, prototype A: the fireflies of the meadow talk in flashes. Watch two of them, work out how the one
// answers the other, and answer a lonely one the same way: it joins you. When all have, the old one in the oak asks.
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
import { createGlow, SP, LT, N } from '../nightkit/glow.js';
import { HELD, EVQ, EVN, setupInput, QUIET, setupFlight, flyStep, tone, el, show, text, html, clock, rng, HQ, ground } from '../nightkit/kit.js';

const Q = new URLSearchParams(location.search);
const rand = rng(+Q.get('seed') || (Math.random() * 1e9) | 0);

// ---- the language: a pattern is up to 10 flashes, short (0) or long (1), first flash in bit 0 ----
const SHORT = 0.15, LONG = 0.52, GAP = 0.21;
const R2 = new Int32Array(2);                    // out of rule(): bits, length
function rule(k, bits, len) {
  if (k >= 10) { rule((k - 10) >> 3, bits, len); rule((k - 10) & 7, R2[0], R2[1]); return; }        // two rules, one after the other
  let o = 0, n = len;
  if (k === 1) { for (let i = 0; i < len; i++) o |= ((bits >> i) & 1) << (len - 1 - i); }           // backwards
  else if (k === 2) o = ~bits & ((1 << len) - 1);                                                    // short for long, long for short
  else if (k === 3) { n = len * 2; for (let i = 0; i < len; i++) o |= (((bits >> i) & 1) * 3) << (2 * i); }   // every flash twice
  else if (k === 4) { let l = 0; for (let i = 0; i < len; i++) l += (bits >> i) & 1; o = ((1 << l) - 1) << (len - l); }   // the short ones first
  else if (k === 5) o = (bits >> 1) | ((bits & 1) << (len - 1));                                     // the first flash goes last
  else if (k === 6) { o = bits | (1 << len); n = len + 1; }                                          // and one long flash more
  else if (k === 7) { o = bits >> 1; n = len - 1; }                                                  // without its first flash
  else o = bits;                                                                                     // the same
  R2[0] = o; R2[1] = n;
}
const durOf = (bits, len) => { let d = 0; for (let i = 0; i < len; i++) d += ((bits >> i) & 1 ? LONG : SHORT) + GAP; return d; };
// how bright a firefly that began to flash `bits` t seconds ago is now
function flashAt(bits, len, t) {
  if (t < 0) return 0;
  let s = 0;
  for (let i = 0; i < len; i++) {
    const d = (bits >> i) & 1 ? LONG : SHORT;
    if (t < s + d) { const u = t - s; return u < 0 ? 0 : u < 0.03 ? u / 0.03 : u > d - 0.05 ? (d - u) / 0.05 : 1; }
    s += d + GAP;
  }
  return 0;
}
function pattern(len, k) {          // a random call that the rule k changes, and that is not one flash over and over
  for (;;) {
    const b = (rand() * (1 << len)) | 0;
    rule(k, b, len);
    if ((k === 0 || R2[1] !== len || R2[0] !== b) && b !== 0 && b !== (1 << len) - 1) return b;
  }
}

// ---- the fireflies ----
const SPECIES = [
  { name: 'meadow green', css: '#a6ff5c', col: [0.5, 1.0, 0.22], hz: 660 },
  { name: 'boulder amber', css: '#ffb23d', col: [1.0, 0.55, 0.1], hz: 495 },
  { name: 'flower blue', css: '#6fb4ff', col: [0.28, 0.55, 1.0], hz: 784 },
  { name: 'far violet', css: '#cf9bff', col: [0.72, 0.38, 1.0], hz: 587 },
  { name: 'the old one', css: '#fff3c4', col: [1.0, 0.9, 0.7], hz: 330 },
];
const OLD = 4;
// every night amber and blue each speak one of the plain tongues; violet does what amber does and then what blue does
const RULE = new Int32Array(5);
function alike(a, b) {          // do two tongues give the same answer to every call there is?
  for (let len = 3; len <= 4; len++) for (let bits = 0; bits < 1 << len; bits++) {
    rule(a, bits, len); const o = R2[0], n = R2[1]; rule(b, bits, len);
    if (o !== R2[0] || n !== R2[1]) return false;
  }
  return true;
}
for (let n = 0; n < 500; n++) {  // two plain tongues whose sum is not a plain tongue itself, and not the same in the other order
  const a = 1 + ((rand() * 7) | 0), b = 1 + ((rand() * 7) | 0), ab = 10 + a * 8 + b;
  RULE[1] = a; RULE[2] = b; RULE[3] = ab;
  let ok = a !== b && !alike(ab, 10 + b * 8 + a);
  for (let o = 0; o < 8 && ok; o++) if (alike(ab, o)) ok = false;
  if (ok) break;
}
const RULE_TEXT = ['the same back', 'the call backwards', 'short for long and long for short', 'every flash twice', 'the short flashes first, then the long', 'the first flash moved to the end', 'the call and one long flash more', 'the call without its first flash'];
const NF = 20, CALLER = 0, ANSWERER = 1, LONELY = 2, FOLLOWER = 3, ELDER = 4;
const ROLE = new Int8Array(NF), SPC = new Int8Array(NF), MATE = new Int8Array(NF), EXI = new Int8Array(NF), MOOD = new Int8Array(NF);
const HOME = new Float64Array(NF * 3), POS = new Float64Array(NF * 3), PH = new Float64Array(NF), NEXT = new Float64Array(NF), UT = new Float64Array(NF), MT = new Float64Array(NF);
const UB = new Int32Array(NF), UL = new Int32Array(NF), CB = new Int32Array(NF), CL = new Int32Array(NF), EX = new Int32Array(NF * 6);
// [species, role, x, height above the ground, z]
const PLACES = [
  [0, CALLER, 10.2, 0.9, 16.4], [0, ANSWERER, 11.4, 1.1, 15.6], [0, LONELY, 4.6, 1.0, 19.5],
  [1, CALLER, 11.4, 1.3, -2.4], [1, ANSWERER, 12.2, 1.6, -3.6], [1, LONELY, 13.4, 1.0, 8.4], [1, LONELY, -7.9, 1.2, -2.9],
  [2, CALLER, -20.0, 1.2, -26.0], [2, ANSWERER, -19.0, 1.0, -27.1], [2, LONELY, -31.0, 1.1, -11.5], [2, LONELY, -13.0, 1.3, -39.0],
  [3, CALLER, 33.0, 1.2, -9.0], [3, ANSWERER, 34.2, 1.4, -10.0], [3, LONELY, 45.0, 1.1, 6.0], [3, LONELY, 27.0, 1.3, -25.0],
  [OLD, ELDER, 3.4, 3.3, 6.6],
];
const NP = PLACES.length, TOTAL = PLACES.filter(p => p[1] === LONELY).length;
// the state of the game: 0 started, 1 followers, 2 mistakes, 3 the target (-1 none), 4 the old one's stage, 5 won, 6 the answer's length, 7 the answer's bits, 8 texts to redraw (bits), 9 live
const GS = new Int32Array(12);
const GT = new Float64Array(10);       // 0 when the game began, 1 the last flash of the answer, 2 when it was won, 3 my own flash began, 4 its length, 5 the last hint, 6 how far the nearest that waits is, 7 now
const RH = new Int32Array(4);          // the rehearsal: steps, the answer it gives (bits, length), the one it speaks to
const STEP = [1, 1.25, 1.5, 2];
const LOG = [];                       // the notebook: [species, call bits, call length, answer bits, answer length, kind 0 overheard / 1 mine, right / 2 mine, wrong]

function reset(ctx) {
  GS.fill(0); GS[3] = -1; GT.fill(0); GT[3] = -9; LOG.length = 0;
  for (let i = 0; i < NP; i++) { CB[i] = 0; CL[i] = 0; SPC[i] = PLACES[i][0]; ROLE[i] = PLACES[i][1]; }
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < NP; i++) {
    const p = PLACES[i], sp = p[0];
    if ((p[1] === LONELY) !== (pass === 1)) continue;
    SPC[i] = sp; ROLE[i] = p[1]; MOOD[i] = 0; UT[i] = -9; MT[i] = -9; PH[i] = rand() * 6.283; EXI[i] = 0;
    HOME[i * 3] = p[2]; HOME[i * 3 + 1] = ctx.heightAt(p[2], p[4]) + p[3]; HOME[i * 3 + 2] = p[4];
    POS[i * 3] = HOME[i * 3]; POS[i * 3 + 1] = HOME[i * 3 + 1]; POS[i * 3 + 2] = HOME[i * 3 + 2];
    NEXT[i] = 1e9;
    if (p[1] === CALLER) {
      MATE[i] = i + 1; NEXT[i] = 1.5 + rand() * 2;
      for (let n = 0; n < 300; n++) {            // three calls whose answers no other plain tongue would give
        for (let k = 0; k < 3; k++) { const l = 3 + (k > 0); EX[i * 6 + k * 2] = pattern(l, RULE[sp]); EX[i * 6 + k * 2 + 1] = l; }
        let clear = EX[i * 6 + 2] !== EX[i * 6 + 4];
        for (let q = 0; q < 9 && clear; q++) {        // (for violet also: not the two in the other order)
          const o = q < 8 ? q : RULE[sp] >= 10 ? 10 + ((RULE[sp] - 10) & 7) * 8 + ((RULE[sp] - 10) >> 3) : RULE[sp];
          if (o === RULE[sp]) continue;
          let same = true;
          for (let k = 0; k < 3; k++) { rule(RULE[sp], EX[i * 6 + k * 2], EX[i * 6 + k * 2 + 1]); const b = R2[0], l = R2[1]; rule(o, EX[i * 6 + k * 2], EX[i * 6 + k * 2 + 1]); if (b !== R2[0] || l !== R2[1]) same = false; }
          if (same) clear = false;
        }
        if (clear) break;
      }
    } else if (p[1] === LONELY) newCall(i);
    else if (p[1] === ELDER) NEXT[i] = 1e9;
  }
}
function newCall(i) {           // a call of its own: no other of its kind has it, and the pair it could learn from has not used it
  const sp = SPC[i];
  for (let n = 0; n < 200; n++) {
    CL[i] = 3 + (rand() < 0.6); CB[i] = pattern(CL[i], RULE[sp]);
    let fresh = true;
    for (let k = 0; k < NP; k++) {
      if (k === i || PLACES[k][0] !== sp) continue;
      if (ROLE[k] === CALLER) { for (let e = 0; e < 3; e++) if (EX[k * 6 + e * 2] === CB[i] && EX[k * 6 + e * 2 + 1] === CL[i]) fresh = false; }
      else if (CB[k] === CB[i] && CL[k] === CL[i]) fresh = false;
    }
    if (fresh) break;
  }
  NEXT[i] = 1 + rand() * 4;
}
function elderCall(i) {         // the old one speaks the tongues in turn: amber, blue, violet
  const sp = 1 + GS[4];
  SPC[i] = sp; CL[i] = 4; CB[i] = pattern(4, RULE[sp]);
}
const glyphs = (bits, len, m) => { let s = ''; for (let i = 0; i < len; i++) s += (bits >> i) & 1 ? '<u class="l"></u>' : '<u class="s"></u>'; return s; };
function say(i, bits, len, t, ctx) {         // firefly i begins to flash a pattern, and is heard
  UB[i] = bits; UL[i] = len; UT[i] = t;
  const dx = POS[i * 3] - ctx.camPos[0], dy = POS[i * 3 + 1] - ctx.camPos[1], dz = POS[i * 3 + 2] - ctx.camPos[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > 45) return;
  const pan = Math.max(-1, Math.min(1, (dx * ctx.camRight[0] + dz * ctx.camRight[2]) / (d + 2))), g = 0.2 / (1 + d * d / 60), hz = SPECIES[ROLE[i] === ELDER ? OLD : SPC[i]].hz;
  let s = 0;
  for (let k = 0; k < len; k++) { const L = (bits >> k) & 1; tone(L ? hz : hz * 1.5, L ? LONG : SHORT, g, 'sine', s, pan); s += (L ? LONG : SHORT) + GAP; }
}
function note(sp, cb, cl, ab, al, kind) {
  for (const e of LOG) if (e[0] === sp && e[1] === cb && e[2] === cl && e[3] === ab && e[4] === al && e[5] === kind) return;
  LOG.push([sp, cb, cl, ab, al, kind]); GS[8] |= 2;
}
function drawBook() {
  let s = '<h4>Notebook</h4>';
  for (let sp = 0; sp < 4; sp++) {
    const lines = LOG.filter(e => e[0] === sp).slice(-5);
    if (!lines.length) continue;
    s += `<div class="sp" style="color:${SPECIES[sp].css}">${SPECIES[sp].name}</div>`;
    for (const e of lines) s += `<div class="ln" style="color:${SPECIES[sp].css}"><span class="g m">${glyphs(e[1], e[2])}</span><span style="color:#9aa3b8">${e[5] ? 'you' : 'answer'} &rarr;</span><span class="g m" style="color:${e[5] === 2 ? '#ff6a5a' : e[5] === 1 ? '#fff3c4' : SPECIES[sp].css}">${glyphs(e[3], e[4])}</span>${e[5] === 2 ? ' ✗' : e[5] === 1 ? ' ✓' : ''}</div>`;
  }
  if (LOG.length === 0) s += '<div style="color:#9aa3b8">Fly close to two fireflies that talk to each other and look at them. What you see is written here.</div>';
  html('book', s);
}
function drawTalk() {
  const tg = GS[3];
  show('rcall', tg >= 0); show('rans', GS[6] > 0);
  if (tg >= 0) { const sp = SPC[tg]; el('gcall').style.color = SPECIES[sp].css; html('gcall', glyphs(CB[tg], CL[tg])); text('lcall', ROLE[tg] === ELDER ? 'the old one, in ' + SPECIES[sp].name.split(' ')[1] : 'it calls'); }
  if (GS[6] > 0) html('gans', glyphs(GS[7], GS[6]));
}
function drawStat(t) {
  text('stat', `fireflies with you  ${GS[1]} / ${TOTAL}\nwrong answers  ${GS[2]}\n${clock(t - GT[0])}`);
}
function hint(s) { text('top', s); GT[5] = GT[7]; }
function menu(body) { html('menuin', body); show('menu', true); }
function toggleBook() { if (!GS[9]) return; const b = el('book'); b.style.display = b.style.display === 'none' ? '' : 'none'; }
function again() { if (GS[9]) location.reload(); }
function endScreen() {
  if (!GS[9]) return;
  const secs = GT[2] - GT[0], m = GS[2], stars = m === 0 ? 3 : m <= 3 ? 2 : 1;
  menu(`<h1>Dawn</h1><p>You spoke with every firefly in the meadow.</p><p style="font-size:30px;color:#f3cf7a">${'★'.repeat(stars)}${'☆'.repeat(3 - stars)}</p><p>${clock(secs)} &nbsp;·&nbsp; ${m} wrong answer${m === 1 ? '' : 's'}</p><p>Three stars for a night without a wrong answer, two for at most three.</p><p>Tonight the amber ones answered with <i>${RULE_TEXT[RULE[1]]}</i>, the blue ones with <i>${RULE_TEXT[RULE[2]]}</i>,<br>and the violet ones did both, one after the other. Another night they speak differently.</p><p class="go"><kbd>R</kbd> play another night</p>`);
}
// The engine's warm-up calls control() thousands of times before the player comes.  Then this plays whole nights by a
// script, in rounds of eight parts: three parts it watches a pair talk, one it flashes where nobody sees it, one it
// gives a wrong answer and three it gives the right one, until the old one has answered and dawn has come.  Every branch
// of control() has to be taken here: the first time V8 meets one it has not seen it throws the optimized code away, and
// until it has optimized again every number is boxed (kilobytes of garbage a frame).
function rehearse(cam, ctx) {
  const n = RH[0]++, ph = n % 150, slot = (n / 150) | 0, part = slot % 8, round = (slot / 8) | 0;
  if (n === 0 || (GS[5] === 2 && ph === 0)) reset(ctx);
  if (!GS[0]) EVQ[EVN[0]++] = 9;
  if (part < 3) {                                   // watch a pair from three metres, looking at the one that answers
    let c = -1, k = round % 4;
    for (let i = 0; i < NP; i++) if (ROLE[i] === CALLER && k-- === 0) c = i;
    if (c >= 0) { const j = (c + 1) * 3; cam[0] = HOME[j]; cam[1] = HOME[j + 1]; cam[2] = HOME[j + 2] + 3; cam[3] = 0; cam[4] = 0; }
  } else if (part === 3) {                          // high over the oak nobody sees a flash
    HQ[0] = 0; HQ[1] = 0; ground(); cam[0] = 0; cam[1] = HQ[2] + 60; cam[2] = 0;
    if (ph === 3) { EVQ[EVN[0]++] = 4; EVQ[EVN[0]++] = 4; }
    if (ph === 20) EVQ[EVN[0]++] = 1;
  } else {                                          // beside the first one that waits: a wrong answer, then right ones
    if (ph === 0) {
      RH[3] = -1;
      for (let i = NP - 1; i >= 0; i--) if (ROLE[i] === LONELY || (ROLE[i] === ELDER && GS[1] >= TOTAL && !GS[5])) RH[3] = i;
    }
    const i = RH[3];
    if (i >= 0) {
      const j = i * 3;
      cam[0] = HOME[j] + 1.5; cam[1] = HOME[j + 1] + 0.2; cam[2] = HOME[j + 2];
      if (ph === 20) { rule(RULE[SPC[i]], CB[i], CL[i]); RH[1] = part === 4 ? R2[0] ^ 1 : R2[0]; RH[2] = R2[1]; }
      if (ph >= 20 && ph % 6 === 2 && (ph - 20) / 6 < RH[2]) EVQ[EVN[0]++] = 1 + ((RH[1] >> (((ph - 20) / 6) | 0)) & 1);
    }
  }
  if (GS[5] && ph === 5) EVQ[EVN[0]++] = 8;
}

const game = {
  // every frame (and thousands of times in the engine's warm-up, when GS[9] is 0 and nothing is shown or heard)
  control(cam, ctx) {
    const dt = ctx.dt, t = ctx.time, live = GS[9];
    flyStep(cam, dt, live && !GS[0]);
    GT[7] = t;
    if (!live) rehearse(cam, ctx);
    const cp = Math.cos(cam[4]), fx = cp * Math.sin(cam[3]), fy = Math.sin(cam[4]), fz = -cp * Math.cos(cam[3]);
    const rx = Math.cos(cam[3]), rz = Math.sin(cam[3]);
    // ---- what was pressed ----
    for (let e = 0; e < EVN[0]; e++) {
      const a = EVQ[e];
      if (!GS[0]) { if (a === 9 || a === 1) { GS[0] = 1; GT[0] = t; show('menu', false); hint('Two green lights blink at each other ahead. Fly close and watch them talk.'); } continue; }
      if (GS[5]) { if (a === 8) again(); continue; }
      if ((a === 1 || a === 2) && GS[6] < 10) {               // a flash of my own: short, long
        GS[7] |= (a - 1) << GS[6]; GS[6]++; GT[1] = t; GT[3] = t; GT[4] = a === 2 ? LONG : SHORT; GS[8] |= 1;
        tone(a === 2 ? 440 : 660, a === 2 ? LONG : SHORT, 0.16, 'triangle', 0, 0);
      } else if (a === 4) toggleBook();
      else if (a === 8) again();
    }
    EVN[0] = 0;
    // ---- who listens: the nearest lonely one within 9 m (the old one only when all the others have come) ----
    let tg = -1, best = 1e9;
    for (let i = 0; i < NP; i++) {
      if (ROLE[i] !== LONELY && !(ROLE[i] === ELDER && GS[1] >= TOTAL && !GS[5])) continue;
      const dx = POS[i * 3] - cam[0], dy = POS[i * 3 + 1] - cam[1], dz = POS[i * 3 + 2] - cam[2], d = dx * dx + dz * dz + 0.25 * dy * dy;
      if (d < best) { best = d; tg = i; }
    }
    GT[6] = Math.sqrt(best); GS[10] = tg;                     // the nearest one that waits, and how far
    if (best > 100) tg = -1;                                  // it sees my flashes within ten metres
    if (tg !== GS[3]) { GS[3] = tg; GS[8] |= 1; if (tg >= 0 && NEXT[tg] > t + 1) NEXT[tg] = t + 0.6; }
    // ---- my answer is given when I have been dark for a second ----
    if (GS[6] > 0 && t - GT[1] > 1.0) {
      if (tg >= 0) {
        const sp = SPC[tg]; rule(RULE[sp], CB[tg], CL[tg]);
        const right = R2[0] === GS[7] && R2[1] === GS[6];
        note(sp, CB[tg], CL[tg], GS[7], GS[6], right ? 1 : 2);
        MOOD[tg] = right ? 2 : 1; MT[tg] = t; NEXT[tg] = t + (right ? 1.6 : 2.6);
        if (right) {
          for (let k = 0; k < 4; k++) tone(SPECIES[sp].hz * STEP[k], 0.25, 0.14, 'sine', 0.1 + k * 0.09, 0);
          if (ROLE[tg] === ELDER) {
            GS[4]++;
            if (GS[4] >= 3) { GS[5] = 1; GT[2] = t; ctx.NS[1] = 0; hint('The old one answers. Dawn is coming.'); } else { elderCall(tg); hint('The old one changes its tongue.'); }
          } else {
            ROLE[tg] = FOLLOWER; GS[1]++;
            hint(GS[1] >= TOTAL ? 'All of them fly with you. Something bright has woken under the oak.' : GS[1] === 1 ? 'It flies with you now. There are others out there, in other colours.' : `${TOTAL - GS[1]} still call out in the dark.`);
            if (GS[1] >= TOTAL) for (let i = 0; i < NP; i++) if (ROLE[i] === ELDER) { elderCall(i); NEXT[i] = t + 3; }
          }
        } else { GS[2]++; if (ROLE[tg] === ELDER) elderCall(tg); else newCall(tg); NEXT[tg] = t + 2.6; tone(196, 0.3, 0.16, 'sawtooth', 0.15, 0); tone(185, 0.4, 0.16, 'sawtooth', 0.42, 0); hint('It turns dark for a moment: that was not its answer. It thinks of another call.'); }
      } else hint(GS[10] >= 0 ? `No lonely firefly is near enough to see that. The nearest is ${GT[6] | 0} m away.` : 'No one is left to see that.');
      GS[6] = 0; GS[7] = 0; GS[8] |= 3;
    }
    // ---- the fireflies ----
    let ns = 0, nl = 0, fol = 0, sr = 0, sg = 0, sb = 0;
    const k4 = 1 - Math.exp(-dt * 3.5);
    for (let i = 0; i < NP; i++) {
      const j = i * 3, role = ROLE[i], sp = SPC[i];
      if (role === FOLLOWER) {                       // around a point a little ahead of me and below my eye
        const a = PH[i] + t * (1.1 + 0.2 * (i % 3)), rad = 0.45 + 0.16 * (fol % 3), ca = Math.cos(a) * rad, sa = Math.sin(a) * rad * 0.6, w = Math.sin(t * 0.8 + PH[i]) * 0.5;
        const tx = cam[0] + fx * (2.3 + w) + rx * ca, ty = cam[1] + fy * (2.3 + w) - 0.5 + sa, tz = cam[2] + fz * (2.3 + w) + rz * ca;
        POS[j] += (tx - POS[j]) * k4; POS[j + 1] += (ty - POS[j + 1]) * k4; POS[j + 2] += (tz - POS[j + 2]) * k4;
        fol++;
      } else {
        POS[j] = HOME[j] + Math.sin(t * 0.7 + PH[i]) * 0.3; POS[j + 1] = HOME[j + 1] + Math.sin(t * 1.1 + PH[i] * 2) * 0.16; POS[j + 2] = HOME[j + 2] + Math.cos(t * 0.6 + PH[i] * 3) * 0.3;
      }
      if (t >= NEXT[i]) {
        if (role === CALLER) {
          const k = EXI[i] % 3, b = EX[i * 6 + k * 2], l = EX[i * 6 + k * 2 + 1], m = MATE[i];
          say(i, b, l, t, ctx); rule(RULE[sp], b, l);
          NEXT[m] = t + durOf(b, l) + 0.55; NEXT[i] = NEXT[m] + durOf(R2[0], R2[1]) + 2.6; EXI[i]++;
        } else if (role === ANSWERER) {
          const c = i - 1, k = (EXI[c] + 2) % 3, b = EX[c * 6 + k * 2], l = EX[c * 6 + k * 2 + 1];
          rule(RULE[sp], b, l); say(i, R2[0], R2[1], t, ctx); NEXT[i] = 1e9;
          const dx = POS[j] - cam[0], dz = POS[j + 2] - cam[2], dd = dx * dx + dz * dz;
          if (GS[0] && dd < 81 && dx * fx + dz * fz > 0.6 * Math.sqrt(dd)) { note(sp, b, l, R2[0], R2[1], 0); if (LOG.length === 1) hint('One calls, the other answers. Your notebook keeps what you watch from close by.'); }
        } else if (role === LONELY || (role === ELDER && GS[1] >= TOTAL && !GS[5])) {
          if (i === GS[3] && GS[6] > 0) NEXT[i] = t + 0.5;            // it lets me finish
          else { MOOD[i] = 0; say(i, CB[i], CL[i], t, ctx); NEXT[i] = t + durOf(CB[i], CL[i]) + (i === GS[3] ? 4.5 : 3.2); }
        }
      }
      // how bright it is now
      let f = flashAt(UB[i], UL[i], t - UT[i]), base = (role === LONELY ? 0.13 : 0.06) + 0.03 * Math.sin(t * 2 + PH[i]);
      const mt = t - MT[i];
      if (MOOD[i] === 1 && mt < 1.2) { f = 0; base = 0.004; }                                    // wrong: it goes dark
      else if (MOOD[i] === 2 && mt < 1.6) f = 0.6 + 0.4 * Math.sin(mt * 30);                    // right: it sparkles
      if (role === FOLLOWER) base = 0.22 + 0.1 * Math.sin(t * 3 + PH[i]);
      if (role === ELDER) base = GS[1] >= TOTAL ? 0.3 : 0.03;
      const c = SPECIES[role === ELDER && GS[1] < TOTAL ? OLD : sp].col, b = base + f, big = role === ELDER ? 2.2 : 1, o = ns * 8;
      SP[o] = POS[j]; SP[o + 1] = POS[j + 1]; SP[o + 2] = POS[j + 2]; SP[o + 3] = 0.26 * big * (0.7 + 0.5 * f);
      SP[o + 4] = c[0] * b * 9; SP[o + 5] = c[1] * b * 9; SP[o + 6] = c[2] * b * 9; SP[o + 7] = f > 0.5 || role === ELDER ? 1 : 0; ns++;
      if ((role === LONELY || (role === ELDER && GS[1] >= TOTAL)) && ns < 1000) {        // a thread of light over the ones that wait: seen across the meadow
        const o2 = ns * 8, e = 0.5 + 1.6 * f;
        SP[o2] = POS[j]; SP[o2 + 1] = POS[j + 1]; SP[o2 + 2] = POS[j + 2]; SP[o2 + 3] = 7 * big; SP[o2 + 4] = c[0] * e; SP[o2 + 5] = c[1] * e; SP[o2 + 6] = c[2] * e; SP[o2 + 7] = 2; ns++;
      }
      if (role === FOLLOWER) { sr += c[0]; sg += c[1]; sb += c[2]; }
      else if (b > 0.12 && nl < 22) {
        const q = nl * 8, w = (role === FOLLOWER ? 5 : 11) * b * big;
        LT[q] = POS[j]; LT[q + 1] = POS[j + 1]; LT[q + 2] = POS[j + 2]; LT[q + 3] = (role === FOLLOWER ? 3.2 : 5.5) * big;
        LT[q + 4] = c[0] * w * 2.2; LT[q + 5] = c[1] * w * 1.3; LT[q + 6] = c[2] * w * 0.8; LT[q + 7] = 0; nl++;
      }
    }
    if (fol > 0 && nl < 23) {                       // those that fly with me light the ground together
      const q = nl * 8, w = 5 / (1 + 0.25 * fol);
      LT[q] = cam[0] + fx * 2.3; LT[q + 1] = cam[1] + fy * 2.3 - 0.5; LT[q + 2] = cam[2] + fz * 2.3; LT[q + 3] = 3.4 + 0.3 * fol;
      LT[q + 4] = sr * w * 2.2; LT[q + 5] = sg * w * 1.3; LT[q + 6] = sb * w * 0.8; LT[q + 7] = 0; nl++;
    }
    // my own light
    const mf = t - GT[3] < GT[4] ? 1 : 0;
    if (mf > 0 && nl < 24) {
      const q = nl * 8;
      LT[q] = cam[0] + fx * 0.6; LT[q + 1] = cam[1] + fy * 0.6 - 0.1; LT[q + 2] = cam[2] + fz * 0.6; LT[q + 3] = 7;
      LT[q + 4] = 26; LT[q + 5] = 14; LT[q + 6] = 5; LT[q + 7] = 0; nl++;
      const o = ns * 8;
      SP[o] = cam[0] + fx * 0.9; SP[o + 1] = cam[1] + fy * 0.9 - 0.32; SP[o + 2] = cam[2] + fz * 0.9; SP[o + 3] = 0.2; SP[o + 4] = 9; SP[o + 5] = 7.5; SP[o + 6] = 4; SP[o + 7] = 1; ns++;
    }
    if (GS[0] && live) { N[0] = ns; N[1] = nl; } else { N[0] = 0; N[1] = 0; }
    // ---- the page ----
    if (GS[8] & 1) drawTalk();
    if (GS[8] & 2) drawBook();
    const sec = (t - GT[0]) | 0;                    // the clock is written when its second changes, not every frame
    if (GS[0] && !GS[5] && (GS[8] || sec !== GS[11])) {
      GS[11] = sec; drawStat(t);
      if (GT[5] >= 0 && t - GT[5] > 9) { GT[5] = -1; text('top', GS[3] >= 0 ? '' : GS[10] >= 0 ? `The nearest lonely ${GS[1] >= TOTAL ? 'light' : 'firefly'} is ${GT[6] | 0} m away. Fly to its thread of light${GT[6] < 16 ? ', and down to it' : ''}.` : ''); }
    }
    GS[8] = 0;
    if (GS[5] === 1 && t - GT[2] > 5) { GS[5] = 2; endScreen(); }
  },
  begin(cam, ctx) {
    reset(ctx); QUIET[0] = 0; text('top', ''); document.body.classList.remove('warm');
    ctx.NS[0] = ctx.NS[1] = 1; ctx.sense = 0.35;
    cam.fill(0); cam[0] = 19; cam[2] = 30; HQ[0] = 19; HQ[1] = 30; ground(); cam[1] = HQ[2] + 1.3; cam[3] = Math.atan2(-19, 30) + 0.12; cam[4] = 0.04;
    EVN[0] = 0; HELD.fill(0); GS[9] = 1; GS[8] = 3;
    window.BG.game = { GS, GT, ROLE, SPC, POS, CB, CL, RULE, LOG, answer(i) { rule(RULE[SPC[i]], CB[i], CL[i]); return [R2[0], R2[1]]; } };      // for tooling
    el('o').style.display = 'none'; show('book', true); show('keys', true);
    html('keys', '<b>W A S D</b> fly &nbsp; <b>arrows / mouse</b> look &nbsp; <b>Q E</b> up, down &nbsp; <b>Shift</b> fast<br><b>J</b> short flash &nbsp; <b>K</b> long flash &nbsp; (then wait a second) &nbsp; <b>Tab</b> notebook');
    menu(`<h1>Glimmer</h1><p><i>prototype A · the fireflies' language</i></p><p>You are a firefly, and it is night. The others talk in flashes: one calls, another answers.<br>Watch two of them, work out <b>how the answer follows from the call</b>, and give a lonely one the answer it waits for. It will fly with you. Every colour speaks its own way.</p>
<table><tr><td>W A S D</td><td>fly &nbsp;·&nbsp; <kbd>Q</kbd> up &nbsp;<kbd>E</kbd> down &nbsp;·&nbsp; <kbd>Shift</kbd> faster</td></tr><tr><td>mouse or arrow keys</td><td>look around</td></tr><tr><td><kbd>J</kbd> or left button</td><td>a short flash</td></tr><tr><td><kbd>K</kbd> or right button</td><td>a long flash</td></tr><tr><td><kbd>Tab</kbd></td><td>notebook (it keeps what you watch from close by) &nbsp;·&nbsp; <kbd>M</kbd> sound &nbsp;·&nbsp; <kbd>R</kbd> new night</td></tr></table>
<p class="go">Click, or press <kbd>Enter</kbd>, to begin</p>`);
  },
};
setupInput(el('c'), { KeyJ: 1, KeyK: 2, Tab: 4, KeyR: 8, Enter: 9 }, [1, 2]);
el('menu').addEventListener('click', () => { if (EVN[0] < 64) EVQ[EVN[0]++] = 9; el('c').requestPointerLock(); });
addEventListener('keydown', e => { if (e.code === 'Enter' && !document.pointerLockElement) el('c').requestPointerLock(); });
QUIET[0] = 1;
start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio, createGlow, ctx => { setupFlight(ctx); return null; }], game);
