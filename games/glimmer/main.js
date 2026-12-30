// GLIMMER: the fireflies of the meadow talk in flashes. Watch two of them, work out how the one
// answers the other, and answer a lonely one the same way: it joins you. When all have, the old one in the oak asks.
import { start } from '../../src/core/engine.js';
import { ROCKS } from '../../src/core/world.js';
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
import { createGlow, SP, LT, N } from './glow.js';
import { HELD, EVQ, EVN, hold, hush, still, land, setupInput, QUIET, setupFlight, flyStep, phrase, sting, hum, setVolume, into, FL, HZ, VOL, el, show, text, html, clock, rng, HQ, ground } from './kit.js';

const Q = new URLSearchParams(location.search);
const SEED = new Uint32Array(1);                 // tonight's seed: ?seed= gives the first night, every night after follows from it
SEED[0] = +Q.get('seed') || (Math.random() * 4e9) >>> 0;
let rand = rng(SEED[0]);

// ---- the language: a pattern is up to 12 flashes, short (0) or long (1), first flash in bit 0 ----
const SHORT = 0.15, LONG = 0.52, GAP = 0.21, MAXA = 12;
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
const RULE_TEXT = ['the same back', 'the call backwards', 'short for long and long for short', 'every flash twice', 'the short flashes first, then the long', 'the first flash moved to the end', 'the call and one long flash more', 'the call without its first flash'];
const DUR = new Float64Array(1);                 // out of durOf(): how long a pattern takes (a number returned from a call would be boxed)
function durOf(bits, len) { let d = 0; for (let i = 0; i < len; i++) d += ((bits >> i) & 1 ? LONG : SHORT) + GAP; DUR[0] = d; }
function pattern(len, k) {          // a random call that the rule k changes, and that is not one flash over and over
  for (;;) {
    const b = (rand() * (1 << len)) | 0;
    rule(k, b, len);
    if ((k === 0 || R2[1] !== len || R2[0] !== b) && b !== 0 && b !== (1 << len) - 1) return b;
  }
}
function mixed(bits, len) {         // short and long both ways in it: only such a call tells "backwards" from "the longs first"
  let up = 0, down = 0;
  for (let k = 1; k < len; k++) { const a = (bits >> (k - 1)) & 1, b = (bits >> k) & 1; if (a < b) up = 1; else if (a > b) down = 1; }
  return up && down;
}
function alike(a, b) {              // do two tongues give the same answer to every call there is?
  for (let len = 3; len <= 5; len++) for (let bits = 0; bits < 1 << len; bits++) {
    rule(a, bits, len); const o = R2[0], n = R2[1]; rule(b, bits, len);
    if (o !== R2[0] || n !== R2[1]) return false;
  }
  return true;
}
// Every night amber and blue each speak one plain tongue, and violet does what the one does and then what the other does:
// which of them first changes from night to night, and its calls are such that the order shows.
// The two are chosen so that their sum is no plain tongue itself and not the same in the other order.
const RULE = new Int32Array(5);
// What the old one's own tongue could be: two of tonight's plain tongues, one after the other (amber and blue; from
// the third night, when the green ones have a tongue too, any two of the three).  OWN[0]: those of them that are
// another tongue than the one it speaks (bits): the call it mutters, and the one it asks, tell it from all of these.
const CAND = new Int32Array(6), NC = new Int32Array(1), OWN = new Int32Array(1);
function apart(k, bits, len) {      // which of them answer this call otherwise than tongue k does (bits)
  rule(k, bits, len); const o = R2[0], l = R2[1]; let m = 0;
  for (let q = 0; q < NC[0]; q++) { rule(CAND[q], bits, len); if (R2[0] !== o || R2[1] !== l) m |= 1 << q; }
  return m;
}
const NIGHT = new Int32Array(1);  // which night this is (0 the first): from the second the old one ends in a tongue of its own (the
                                 // violet way, the other way round), from the third the green ones change their tongue too
const TICK = new Float64Array(1);  // the engine's clock, which a pause does not stop (for the check)
const PAUSE = new Uint8Array(1);  // 1: the night waits (P, or the mouse was let go with Esc): I do not move and its clock stands still
const PREV = new Int8Array(3);   // the plain tongues of the night before (amber, blue, green): a new night has none of them
function fits(a, b, g, first, strict) {   // may tonight's tongues be a (amber), b (blue), g (green, if it has one) and violet = first a (or b), then the other?
  const ab = first ? 10 + a * 8 + b : 10 + b * 8 + a, ba = first ? 10 + b * 8 + a : 10 + a * 8 + b, green = NIGHT[0] >= 2;
  if (a === b || (green && (g === a || g === b)) || alike(ab, ba)) return false;
  for (let q = 0; q < strict; q++) if (a === PREV[q] || b === PREV[q] || (green && g === PREV[q])) return false;
  for (let o = 0; o < 8; o++) if (alike(ab, o) || alike(ba, o)) return false;
  RULE[0] = green ? g : 0; RULE[1] = a; RULE[2] = b; RULE[3] = ab; RULE[4] = ba;
  return true;
}
function tongues() {
  let ok = false;
  for (let n = 0; n < 60 && !ok; n++) ok = fits(1 + ((rand() * 7) | 0), 1 + ((rand() * 7) | 0), 1 + ((rand() * 7) | 0), rand() < 0.5, 3);
  // few sets are left when three tongues are barred: go through them all, then bar only amber's and blue's of last night, then none
  for (let strict = 3; strict >= 0 && !ok; strict = strict === 3 ? 2 : strict === 2 ? 0 : -1) {
    const o = (rand() * 98) | 0;
    for (let n = 0; n < 686 && !ok; n++) { const k = (n + o * 7) % 686; ok = fits(1 + (k % 7), 1 + (((k / 7) | 0) % 7), 1 + (((k / 49) | 0) % 7), k >= 343, strict); }
  }
  PREV[0] = RULE[1]; PREV[1] = RULE[2]; PREV[2] = RULE[0];
  const a = RULE[1], b = RULE[2], g = RULE[0];
  CAND[0] = RULE[3]; CAND[1] = 10 + ((RULE[3] - 10) & 7) * 8 + ((RULE[3] - 10) >> 3); NC[0] = 2;      // the violet tongue, and it turned round
  if (g) {      // the third night and after: the old one's own tongue is one of five (not the violet one), and no plain tongue in other words
    CAND[2] = 10 + g * 8 + a; CAND[3] = 10 + a * 8 + g; CAND[4] = 10 + g * 8 + b; CAND[5] = 10 + b * 8 + g; NC[0] = 6;
    const o = (rand() * 5) | 0;
    for (let n = 0; n < 5; n++) {
      const k = CAND[1 + (o + n) % 5];
      let fit = !alike(k, RULE[3]) && !alike(k, 10 + ((k - 10) & 7) * 8 + ((k - 10) >> 3));
      for (let q = 0; q < 8 && fit; q++) if (alike(k, q)) fit = false;
      if (fit) { RULE[4] = k; break; }
    }
  }
  OWN[0] = 0;
  for (let q = 0; q < NC[0]; q++) if (!alike(CAND[q], RULE[4])) OWN[0] |= 1 << q;
}

// ---- the fireflies ----
const SPECIES = [
  { name: 'green', css: '#a6ff5c', col: [0.5, 1.0, 0.22], hz: 660 },
  { name: 'amber', css: '#ffb23d', col: [1.0, 0.55, 0.1], hz: 495 },
  { name: 'blue', css: '#6fb4ff', col: [0.28, 0.55, 1.0], hz: 392 },
  { name: 'violet', css: '#cf9bff', col: [0.72, 0.38, 1.0], hz: 587 },
  { name: 'the old one', css: '#fff3c4', col: [1.0, 0.9, 0.7], hz: 330 },
];
const OLD = 4;
const NF = 20, CALLER = 0, ANSWERER = 1, LONELY = 2, FOLLOWER = 3, ELDER = 4, GONE = 5;
const WT = new Float64Array(NF), XS = new Float64Array(NF), XE = new Float64Array(NF);   // a caller: seconds of its exchange I watched, when it began, when its answer's last flash ends
const SEEN = new Uint8Array(NF), SHOWN = new Uint8Array(NF);   // one that waits: whole calls it flashed while I listened; flashes of its call the box has written
const PEND = new Uint8Array(NF);                 // an answerer: 1 + the example it is flashing the answer of (4: the answer to a call of mine)
const ASK = new Int32Array(3);                   // a call of my own to a pair: its bits, its length, the pair's caller
const MCOL = new Int8Array(NF);                  // the colour it sparkles in after a right answer (the old one has changed its tongue by then)
const READ = new Uint8Array(NF);                 // a caller: I read its pair now (within 12 m of the two, and looking at them)
const UE = new Float64Array(NF);                // when the flashes a firefly is in the middle of end
const ROLE = new Int8Array(NF), SPC = new Int8Array(NF), MATE = new Int8Array(NF), EXI = new Int8Array(NF), MOOD = new Int8Array(NF), WRONG = new Int8Array(NF), NEAR = new Int8Array(NF);
const HOME = new Float64Array(NF * 3), POS = new Float64Array(NF * 3), PH = new Float64Array(NF), NEXT = new Float64Array(NF), UT = new Float64Array(NF), MT = new Float64Array(NF);
const UB = new Int32Array(NF), UL = new Int32Array(NF), CB = new Int32Array(NF), CL = new Int32Array(NF), EX = new Int32Array(NF * 6);
// The green ones live where the night begins.  The three glades further out are dealt to amber, blue and violet anew
// every night.  [glade, role, x, height above the ground, z]
const PLACES = [
  [0, CALLER, 10.2, 0.9, 16.4], [0, ANSWERER, 11.5, 1.1, 15.5], [0, LONELY, 3.2, 1.0, 21.5],
  [1, CALLER, 11.4, 1.3, -2.4], [1, ANSWERER, 12.4, 1.6, -3.7], [1, LONELY, 22.0, 1.0, 5.0], [1, LONELY, -7.9, 1.2, -2.9],
  [2, CALLER, -20.0, 1.2, -26.0], [2, ANSWERER, -18.8, 1.0, -27.2], [2, LONELY, -31.0, 1.1, -11.5], [2, LONELY, -13.0, 1.3, -39.0],
  [3, CALLER, 33.0, 1.2, -9.0], [3, ANSWERER, 34.3, 1.4, -10.1], [3, LONELY, 45.0, 1.1, 6.0], [3, LONELY, 27.0, 1.3, -25.0],
  [OLD, ELDER, 3.4, 3.3, 6.6],
];
const NP = PLACES.length, TOTAL = PLACES.filter(p => p[1] === LONELY).length, DEAL = new Int8Array([0, 1, 2, 3, OLD]);
// the game: 0 started, 1 followers, 2 wrong answers, 3 the one that listens (-1 none), 4 the old one's stage, 5 over (1 dawn comes, 2 the result
// is shown), 6 the answer's length, 7 the answer's bits, 8 texts to redraw (bits: 1 the box, 2 the notebook, 4 the count), 9 live, 10 the nearest that waits, 11 the second on the
// clock, 12 flown off, 13 the old one answered, 14 tongues I have watched (bits), 15 hints given (bits), 16 nights played,
// 19 the pair I am at (0 none, 1 + its colour: I read it, 5 + its colour: too far or not looking), 20 one that waits is within reach
// but out of the picture (0, or 3 to 7: where), 21 the tongues I answered right before I had watched them (bits), 22 how many of them,
// 25 calls I answered right before the box had written them (SHOWN, SEEN: the box writes a call from its second time on),
// 27 the tongues I have answered wrong in (bits),
// 26 what the box says when no one listens (0 nothing, 3 to 7 one waits here but out of the picture: above, below, behind, right, left; 10 + colour: I read
// that pair, 20 + colour: that pair is near but I do not read it, 30 + colour: I look at that pair from too far off, 40 one waits close by (16 m) and
// straight ahead, 43 to 47 close by and out of the picture),
// 23 the flashes I am giving are a call of my own for a pair (1 + its caller; 0: an answer), 24 such a call waits for its answer (1: the pair ends what
// it was saying first, 2: the one that answers is about to, or does), 28 the caller of the pair I read (-1 none), 29 a pair in the middle of the
// picture but too far off to read (1 + its colour),
// 18 the line at the top is the one about the nearest that waits (kept up to date), 17 the one my answer is for: the one that listened at its first flash (-4 to be found this frame, -3 nobody listened, -2 I left its
// sight before the answer was done, -1 no answer begun)
const GS = new Int32Array(32);
// 0 when the night began, 1 the last flash of my answer, 2 when it was over, 3 my own flash began, 4 its length, 5 the last hint,
// 6 how far the nearest that waits is, 7 now
const GT = new Float64Array(12);
const RH = new Int32Array(6);          // the rehearsal: steps, the answer it gives (bits, length), the one it speaks to, nights
const TURN = new Float64Array(3);      // tonight's layout: cos and sin of its turn about the oak, and -1 if mirrored
const NW = new Uint8Array(5);          // how many exchanges of each colour's pair the notebook has (a pair has three)
const LOG = [];                        // the notebook: [species, call bits, call length, answer bits, answer length, 0 watched / 1 mine, right / 2 mine, wrong]

function ordered(bits, len) {    // does the violet answer to this call show which tongue comes first?
  const k = RULE[3] - 10;
  rule(RULE[3], bits, len); const b = R2[0], l = R2[1];
  rule(10 + (k & 7) * 8 + (k >> 3), bits, len);
  return b !== R2[0] || l !== R2[1];
}
function newCall(i) {            // a call of its own: no other of its kind has it, and the pair it could learn from does not use it
  const sp = SPC[i];
  for (let n = 0; n < 200; n++) {
    CL[i] = 3 + (rand() < 0.6); CB[i] = pattern(CL[i], RULE[sp]);
    let fresh = sp !== 3 || ordered(CB[i], CL[i]);
    for (let k = 0; k < NP; k++) {
      if (k === i || SPC[k] !== sp) continue;
      if (ROLE[k] === CALLER) { for (let e = 0; e < 3; e++) if (EX[k * 6 + e * 2] === CB[i] && EX[k * 6 + e * 2 + 1] === CL[i]) fresh = false; }
      else if (CB[k] === CB[i] && CL[k] === CL[i]) fresh = false;
    }
    if (fresh) break;
  }
  NEXT[i] = 1 + rand() * 4;
}
// The old one's own tongue: it mutters a call and its answer (two, if one does not do), which no other tongue it could be explains.
function mutter() {
  let need = OWN[0], said = 0, first = -1;
  for (let e = 0; e < 2 && (need || !said); e++) {
    let bb = -1, bm = 0, bc = -1;
    const o = (rand() * 16) | 0;
    for (let n = 0; n < 16; n++) {                 // every call of four flashes there is, from a random one on: the one that rules out the most
      const b = (o + n) & 15;
      if (b === 0 || b === 15 || b === first) continue;
      rule(RULE[4], b, 4);
      if ((R2[1] === 4 && R2[0] === b) || R2[1] > MAXA) continue;
      const m = apart(RULE[4], b, 4) & need;
      let c = 0; for (let q = 0; q < 6; q++) c += (m >> q) & 1;
      if (c > bc) { bc = c; bb = b; bm = m; }
    }
    if (bb < 0 || (said && !bc)) break;
    rule(RULE[4], bb, 4); note(OLD, bb, 4, R2[0], R2[1], 0); need &= ~bm; first = bb; said++;
  }
  return said;
}
function elderCall(i) {          // the old one speaks the tongues in turn: amber, blue, a long call in violet, and from the second night its own
  const sp = 1 + GS[4], len = sp >= 3 ? 5 : 4, all = 1 << len, o = (rand() * all) | 0;
  SPC[i] = sp; CL[i] = len;
  // (a violet call shows the order of its two tongues; one in its own tongue is answered otherwise in every other tongue it could be.
  // Every call there is is gone through, from a random one on; only if none does that, any call the tongue changes)
  for (let pass = 0; pass < 2; pass++) for (let n = 0; n < all; n++) {
    const b = (o + n) % all;
    if (b === 0 || b === all - 1) continue;
    rule(RULE[sp], b, len);
    if ((R2[1] === len && R2[0] === b) || R2[1] > MAXA) continue;
    if (pass === 0 && sp >= 3 && !(sp === 3 ? ordered(b, len) : apart(RULE[4], b, len) === OWN[0])) continue;
    CB[i] = b; return;
  }
  CB[i] = pattern(len, RULE[sp]);
}
// A new night: new tongues, the glades dealt anew, everyone back where it lives.
function reset(ctx) {
  rand = rng(SEED[0]);
  tongues();
  { const a = (rand() * 3) | 0, b = (rand() * 2) | 0, pool = [1, 2, 3]; DEAL[1] = pool.splice(a, 1)[0]; DEAL[2] = pool.splice(b, 1)[0]; DEAL[3] = pool[0]; }
  // the first night the fireflies live where they were laid out; later nights the whole layout is turned about the oak
  // (and mirrored), wherever no boulder is in the way
  TURN[0] = 1; TURN[1] = 0; TURN[2] = 1;
  const first = (rand() * 22) | 0;
  if (NIGHT[0] > 0) for (let n = 0; n < 22; n++) {      // (eleven turns of 30 degrees, plain or mirrored: each one is tried, from a random one on)
    const q = (first + n) % 22, a = ((1 + (q >> 1)) * Math.PI) / 6, ca = Math.cos(a), sa = Math.sin(a), mir = q & 1 ? -1 : 1;
    let free = true;
    for (const p of PLACES) for (const r of ROCKS) { const dx = (p[2] * ca - p[4] * sa) * mir - r[0], dz = p[2] * sa + p[4] * ca - r[1]; if (dx * dx + dz * dz < (r[2] + 1.2) * (r[2] + 1.2)) free = false; }
    if (free) { TURN[0] = ca; TURN[1] = sa; TURN[2] = mir; break; }
  }
  const nights = GS[16];
  GS.fill(0); GS[3] = -1; GS[10] = -1; GS[11] = -1; GS[17] = -1; GS[28] = -1; GS[16] = nights; hum(0, 0, 0, 0); GS[14] = RULE[0] === 0 ? 1 : 0; PAUSE[0] = 0; hush(0); GT.fill(0); GT[3] = -9; LOG.length = 0; NW.fill(0);
  for (let i = 0; i < NP; i++) { CB[i] = 0; CL[i] = 0; SPC[i] = DEAL[PLACES[i][0]]; ROLE[i] = PLACES[i][1]; }
  for (let pass = 0; pass < 2; pass++) for (let i = 0; i < NP; i++) {
    const p = PLACES[i], sp = SPC[i];
    if ((p[1] === LONELY) !== (pass === 1)) continue;
    MOOD[i] = 0; WRONG[i] = 0; NEAR[i] = 0; PEND[i] = 0; READ[i] = 0; SEEN[i] = NIGHT[0] === 0 && sp === 0 ? 1 : 0; SHOWN[i] = 0; WT[i] = 0; XS[i] = 0; XE[i] = -9; UE[i] = -9; UT[i] = -9; MT[i] = -9; UL[i] = 0; PH[i] = rand() * 6.283; EXI[i] = 0;
    HOME[i * 3] = (p[2] * TURN[0] - p[4] * TURN[1]) * TURN[2]; HOME[i * 3 + 2] = p[2] * TURN[1] + p[4] * TURN[0]; HOME[i * 3 + 1] = ctx.heightAt(HOME[i * 3], HOME[i * 3 + 2]) + p[3];
    POS[i * 3] = HOME[i * 3]; POS[i * 3 + 1] = HOME[i * 3 + 1]; POS[i * 3 + 2] = HOME[i * 3 + 2];
    NEXT[i] = 1e9;
    if (p[1] === CALLER) {
      MATE[i] = i + 1; NEXT[i] = 1.5 + rand() * 2;
      // three calls whose answers no other plain tongue would give, and for violet no other two tongues in a row either
      // (unless they are the same tongue in other words); the two calls of four flashes are mixed ones, so that a
      // tongue nobody speaks ("the longs first") does not fit them as well
      for (let n = 0; n < 600; n++) {
        for (let k = 0; k < 3; k++) { const l = 3 + (k > 0); EX[i * 6 + k * 2] = pattern(l, RULE[sp]); EX[i * 6 + k * 2 + 1] = l; }
        let clear = EX[i * 6 + 2] !== EX[i * 6 + 4] && (n >= 400 || (mixed(EX[i * 6 + 2], 4) && mixed(EX[i * 6 + 4], 4)));
        for (let q = 0; q < (RULE[sp] >= 10 ? 72 : 8) && clear; q++) {
          const o = q < 8 ? q : 10 + (q - 8);
          if (o === RULE[sp] || (o >= 10 && ((o - 10) >> 3 === 0 || ((o - 10) & 7) === 0 || (o - 10) >> 3 === ((o - 10) & 7)))) continue;
          let same = true;
          for (let k = 0; k < 3; k++) { rule(RULE[sp], EX[i * 6 + k * 2], EX[i * 6 + k * 2 + 1]); const b = R2[0], l = R2[1]; rule(o, EX[i * 6 + k * 2], EX[i * 6 + k * 2 + 1]); if (b !== R2[0] || l !== R2[1]) same = false; }
          if (same && (o < 10 || n < 200 || o === 10 + ((RULE[sp] - 10) & 7) * 8 + ((RULE[sp] - 10) >> 3)) && !alike(o, RULE[sp])) clear = false;
        }
        if (clear) break;
      }
    } else if (p[1] === LONELY) newCall(i);
  }
  const t0 = ctx.time || 0;                        // (the first calls are so long after the night begins, not after the page did: or a later night begins with all of them at once)
  for (let i = 0; i < NP; i++) if (NEXT[i] < 1e8) NEXT[i] += t0;
}

// ---- the page ----
const glyphs = (bits, len) => { let s = ''; for (let i = 0; i < len; i++) s += (bits >> i) & 1 ? '<u class="l"></u>' : '<u class="s"></u>'; return s; };
function say(i, bits, len, ctx) {            // firefly i begins to flash a pattern, and is heard
  UB[i] = bits; UL[i] = len; UT[i] = GT[7]; durOf(bits, len); UE[i] = GT[7] + DUR[0];
  voice(i, ctx, 0);
}
function voice(i, ctx, from) {               // what firefly i is flashing, as sound, from so many seconds into it (after a pause: the rest)
  const dx = POS[i * 3] - ctx.camPos[0], dy = POS[i * 3 + 1] - ctx.camPos[1], dz = POS[i * 3 + 2] - ctx.camPos[2], d = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (d > 45) return;
  phrase(ROLE[i] === ELDER ? OLD : SPC[i], UB[i], UL[i], from, 0.2 / (1 + d * d / 60), Math.max(-1, Math.min(1, (dx * ctx.camRight[0] + dz * ctx.camRight[2]) / (d + 2))), d, i);
}
function sound(kind, i, ctx) {               // something happened at firefly i (kit.js, sting)
  const dx = POS[i * 3] - ctx.camPos[0], dz = POS[i * 3 + 2] - ctx.camPos[2];
  sting(kind, ROLE[i] === ELDER ? OLD : SPC[i], Math.max(-1, Math.min(1, (dx * ctx.camRight[0] + dz * ctx.camRight[2]) / (Math.sqrt(dx * dx + dz * dz) + 2))));
}
function humNow() {                          // those that fly with me hum, each colour its note
  let a = 0, b = 0, c = 0, d = 0;
  for (let i = 0; i < NP; i++) if (ROLE[i] === FOLLOWER) { const sp = SPC[i]; if (sp === 0) a++; else if (sp === 1) b++; else if (sp === 2) c++; else d++; }
  hum(a, b, c, d);
}
function note(sp, cb, cl, ab, al, kind) {
  for (let n = 0; n < LOG.length; n++) {
    const e = LOG[n];
    if (e[0] === sp && e[1] === cb && e[2] === cl && e[3] === ab && e[4] === al && e[5] === kind) { if (kind === 0) return; LOG.splice(n, 1); break; }
  }
  LOG.push([sp, cb, cl, ab, al, kind]); GS[8] |= 3;
  if (kind === 0) NW[sp]++;
}
const BOOKAT = new Int32Array([-1]);      // the colour the notebook was turned to last
function drawBook() {
  let s = '<h4>Notebook</h4>';
  const w = GS[19];
  // (as the box: the pair I read; then a pair I look at from too far off; then one that is near.  While one that waits
  // listens, my flashes are its answer, and the notebook does not ask me to flash at the pair)
  if (w > 0 && w < 5) s += `<div class="lis" style="color:${SPECIES[w - 1].css}">&#9679; ${NW[w - 1] < 3 ? (GS[3] >= 0 ? `the ${SPECIES[w - 1].name} pair talks beside you (your flashes go to the one that waits)` : `listening to the ${SPECIES[w - 1].name} pair`) : GS[3] >= 0 ? `the ${SPECIES[w - 1].name} pair says the same three (your flashes now go to the one that waits)` : `the ${SPECIES[w - 1].name} pair says the same three: ask them one of your own`}</div>`;
  else if (GS[29]) s += `<div class="to">&#9675; the ${SPECIES[GS[29] - 1].name} pair is too far off to read: fly closer</div>`;
  else if (w > 4 && GS[3] < 0) s += `<div class="to">&#9675; the ${SPECIES[w - 5].name} pair is near: look at them</div>`;
  // the colour that matters now (the one that listens, or the pair I read) is written first, whole; the others after it
  const f = GS[3] >= 0 ? SPC[GS[3]] : w > 0 && w < 5 ? w - 1 : GS[29] ? GS[29] - 1 : w > 4 ? w - 5 : -1;
  for (let q = f >= 0 ? -1 : 0; q < 5; q++) {
    const sp = q < 0 ? f : q;
    if (q >= 0 && sp === f) continue;
    const seen = LOG.filter(e => e[0] === sp && e[5] === 0), asked = LOG.filter(e => e[0] === sp && e[5] === 3).slice(-2), mine = LOG.filter(e => e[0] === sp && e[5] === 1).slice(-2), miss = LOG.filter(e => e[0] === sp && e[5] === 2).slice(-2);      // (my two last right and wrong answers: both are needed to reason from)
    const lines = seen.concat(asked, mine, miss);
    if (!lines.length) continue;
    s += `<div class="sp" id="bk${sp}" style="color:${SPECIES[sp].css}">${SPECIES[sp].name}</div>`;
    for (const e of lines) s += `<div class="ln" style="color:${SPECIES[sp].css}"><span class="g m">${glyphs(e[1], e[2])}</span><span class="to">${e[5] === 3 ? 'you asked' : e[5] ? 'you' : 'answer'} &rarr;</span><span class="g m" style="color:${e[5] === 2 ? '#ff6a5a' : e[5] === 1 ? '#fff3c4' : SPECIES[sp].css}">${glyphs(e[3], e[4])}</span>${e[5] === 2 ? ' ✗' : e[5] === 1 ? ' ✓' : ''}</div>`;
  }
  if (LOG.length === 0 && !w && !GS[29]) s += '<div class="to">Fly close to two fireflies that talk in a pool of light, and look at them. What they say is written here.</div>';
  html('book', s);
  // a full notebook is taller than the page: when the colour that matters changes it is turned back to its top, and the wheel turns it
  const b = el('book');
  b.classList.toggle('more', b.scrollHeight > b.clientHeight + 2);
  if (f !== BOOKAT[0]) b.scrollTop = 0;
  BOOKAT[0] = f;
}
const WHERE = ['', '', '', 'above you', 'below you', 'behind you', 'to your right', 'to your left'];
function drawTalk() {
  const tg = GS[3];
  const st = GS[26];
  show('rcall', tg >= 0 || st > 0); show('rans', GS[6] > 0);
  if (tg < 0 && st > 0) {
    html('gcall', '');
    text('lcall', st < 8 ? `one waits right here, ${WHERE[st]}: turn to it`
      : st >= 40 ? `${GS[10] >= 0 && ROLE[GS[10]] === ELDER ? 'the old one' : 'one'} waits close by, ${st > 40 ? WHERE[st - 40] : 'straight ahead'}: fly nearer`
      : st >= 30 ? `the ${SPECIES[st - 30].name} pair is too far off to read: fly closer`
      : st >= 20 ? `the ${SPECIES[st - 20].name} pair is near: look at them`
      : NW[st - 10] >= 3 ? `the ${SPECIES[st - 10].name} pair: you have its three. Flash them a call of your own` : `you read the ${SPECIES[st - 10].name} pair`);
  }
  if (tg >= 0) { const sp = SPC[tg]; el('gcall').style.color = SPECIES[sp].css; html('gcall', glyphs(CB[tg], SHOWN[tg]) + (SHOWN[tg] < CL[tg] ? `<span class="wt">${SHOWN[tg] ? '&hellip;' : 'watch its light'}</span>` : '')); text('lcall', ROLE[tg] === ELDER ? (sp === OLD ? 'the old one, in its own tongue' : 'the old one, in ' + SPECIES[sp].name) : 'it calls'); }
  if (GS[6] > 0) { html('gans', glyphs(GS[7], GS[6])); text('lans', GS[23] ? 'you ask' : 'you answer'); }
}
function drawStat() {
  let s = '';
  for (let i = 0; i < NP; i++) if (PLACES[i][1] === LONELY) s += `<b style="color:${ROLE[i] === GONE ? '#555c6b' : SPECIES[SPC[i]].css}">${ROLE[i] === FOLLOWER ? '●' : ROLE[i] === GONE ? '×' : '○'}</b>`;
  html('stat', `<span class="dots">${s}</span>with you  ${GS[1]} / ${TOTAL}\nwrong answers  ${GS[2]}   <span class="st">${stars(starsNow())}</span>`);
}
function hint(s) { text('top', s); GT[5] = GT[7]; GS[18] = 0; }
function once(bit, s) { if (!(GS[15] & (1 << bit))) { GS[15] |= 1 << bit; hint(s); } }
function menu(body) { html('menuin', body); show('menu', true); }
// Counted with the page's GoatCounter: the first night begun, and the first "another night".  Never in the rehearsal.
function tally(what) { if (GS[9] && window.gcEvent) window.gcEvent(what); }
function pause() {
  if (!GS[0] || GS[5] || PAUSE[0]) return;
  PAUSE[0] = 1; HELD.fill(0); hush(1);
  if (GS[9]) menu('<h1>Paused</h1><p>The night waits for you.</p><p class="go">Click, or press <kbd>Enter</kbd> or <kbd>P</kbd>, to go on</p>');
}
function loud(step) {                        // - and +: softer, louder
  if (!GS[9]) return;
  const on = setVolume(step);
  hint(on < 0 ? 'The sound starts with your first key or click.' : on ? `Sound ${Math.round(VOL[0] * 100)} %` : `Sound is off (M turns it on). Its level is ${Math.round(VOL[0] * 100)} %.`);
}
// A call of my own, flashed at the pair I was reading: the one that answers answers it, in the pair's tongue.  Not the
// call one of their kind is waiting to have answered: that one is mine to work out.
function ask(c) {
  const sp = SPC[c], name = SPECIES[sp].name;
  if (GS[5]) return;
  if (GS[6] < 2) { hint(`One flash is no call. The ${name} pair answers a call of two to five flashes.`); return; }
  if (GS[6] > 5) { hint(`That is too long a call for the ${name} pair: five flashes at most.`); return; }
  if (!READ[c]) { hint(`The ${name} pair did not see the end of that: keep them in sight while you flash.`); return; }
  if (GS[24]) { hint('They have not answered your last call yet.'); return; }
  for (let i = 0; i < NP; i++) if ((ROLE[i] === LONELY || ROLE[i] === ELDER) && SPC[i] === sp && CB[i] === GS[7] && CL[i] === GS[6]) {
    hint(`The ${name} pair stays dark. That is the very call one of their kind is waiting to have answered: that one is yours to work out. Ask them another.`); return;
  }
  ASK[0] = GS[7]; ASK[1] = GS[6]; ASK[2] = c; GS[24] = 1;
}
// The keys: all of them until the first one flies with me, then only those I use all night (H: all of them again),
// so that they do not lie over the ones that fly with me.
const KEYS = new Int8Array([-1]);
function keysNow(small) {
  if (!GS[9] || KEYS[0] === small) return;
  KEYS[0] = small;
  html('keys', small ? '<b>J</b> short &nbsp; <b>K</b> long &nbsp; <b>Tab</b> notebook &nbsp; <b>H</b> all keys'
    : '<b>W A S D</b> fly &nbsp; <b>arrows / mouse</b> look &nbsp; <b>Q E</b> up, down &nbsp; <b>Shift</b> fast<br><b>J</b> short flash &nbsp; <b>K</b> long flash &nbsp; (then wait a second) &nbsp; <b>Tab</b> notebook &nbsp; <b>P</b> pause &nbsp; <b>M</b> sound &nbsp; <b>&minus; +</b> volume &nbsp; <b>H</b> fewer keys');
}
function toggleBook() { if (!GS[9]) return; const b = el('book'); b.style.display = b.style.display === 'none' ? '' : 'none'; BOOKAT[0] = -2; GS[8] |= 2; }      // (opened again, it turns to what matters now)
const BEST = { score: 0, stars: 0, time: 0 };
try {
  const b = JSON.parse(localStorage.getItem('glimmer.best') || '{}');
  if (b && Number.isFinite(b.score) && b.score > 0 && Number.isFinite(b.time) && b.time >= 0) { BEST.score = Math.round(b.score); BEST.time = Math.round(b.time); BEST.stars = Math.max(0, Math.min(3, b.stars | 0)); }
} catch (e) { /* no storage, or something else's: the best is kept for this visit only */ }
const stars = n => '★'.repeat(n) + '☆'.repeat(3 - n);
// the stars of a night that is over, or those still within reach
function starsNow() { const n = GS[1], m = GS[2] - GS[30]; return GS[5] ? (GS[13] && n === TOTAL && m === 0 ? 3 : GS[13] && n >= TOTAL - 2 ? 2 : n > 0 ? 1 : 0) : m === 0 && GS[12] === 0 ? 3 : GS[12] <= 2 ? 2 : 1; }
// The plain tongues I have answered a lone one in, over all my nights (bits 1 to 7), kept like the best night.
const KNOWN = new Int32Array(1);
try { KNOWN[0] = (+localStorage.getItem('glimmer.tongues') | 0) & 254; } catch (e) { /* kept for this visit only */ }
const knownCount = () => { let n = 0; for (let k = 1; k < 8; k++) n += (KNOWN[0] >> k) & 1; return n; };
const knownLine = () => KNOWN[0] ? `<p class="sm">Tongues you have learnt: <b>${knownCount()} of 7</b></p>` : '';
const bestLine = () => BEST.score > 0 ? `<p class="best">Your best night: ${stars(BEST.stars)} &nbsp; ${BEST.score} points &nbsp;·&nbsp; ${clock(BEST.time)}</p>` : '';
function title() {
  menu(`<h1>Glimmer</h1><p><i>the fireflies' language</i></p>
<p>You are a firefly, and it is night. The others talk in flashes, short and long: one calls, another answers, and <b>every colour answers in its own way</b>.</p>
<ol><li><b>Watch a pair</b> talk in its pool of light, and work out how the answer follows from the call. Or <b>ask them</b>: flash a call of your own, and the pair answers it.</li><li><b>Find one that calls alone</b>, under a thread of light. Its call is in its light, short flashes and long: flash it the answer that call asks for, and it will fly with you.</li><li>When no one calls alone any more, <b>the old one under the oak</b> wakes and asks in every tongue.</li></ol>
<table><tr><td>W A S D</td><td>fly &nbsp;·&nbsp; <kbd>Q</kbd> up &nbsp;<kbd>E</kbd> down &nbsp;·&nbsp; <kbd>Shift</kbd> faster</td></tr><tr><td>mouse or arrow keys</td><td>look around</td></tr><tr><td><kbd>J</kbd> or left button</td><td>a short flash</td></tr><tr><td><kbd>K</kbd> or right button</td><td>a long flash &nbsp;·&nbsp; wait a second and your answer is given</td></tr><tr><td><kbd>Tab</kbd> &nbsp;<kbd>P</kbd></td><td>notebook &nbsp;·&nbsp; pause</td></tr><tr><td><kbd>M</kbd> &nbsp;<kbd>&minus;</kbd> <kbd>+</kbd></td><td>sound on or off &nbsp;·&nbsp; softer, louder</td></tr></table>
<p class="sm">A call you miss is written down the second time. Read it off the light, or answer a colour before you have watched its pair, and it counts extra.<br>Three wrong answers and a firefly flies off. Every night the tongues are new, and later nights ask more.<br>★★★ all seven and the old one, without a wrong answer (each new tongue you work out unseen, at the first try, makes one good) &nbsp;·&nbsp; ★★ the old one, and five of them.</p>${bestLine()}${knownLine()}
<p class="go">Click, or press <kbd>Enter</kbd>, to begin</p>`);
}
function endScreen() {
  if (!GS[9]) return;
  const secs = (GT[2] - GT[0]) | 0, won = GS[13], n = GS[1], m = GS[2], swift = won ? Math.max(0, 240 - (secs >> 1)) : 0;
  const bold = GS[22] * 60, eye = GS[25] * 40, old = won ? (NIGHT[0] >= 1 ? 400 : 300) : 0, score = Math.max(0, n * 100 + old - m * 40 + swift + bold + eye), st = starsNow();
  const better = st > BEST.stars || (st === BEST.stars && score > BEST.score);      // (the best night is the one with most stars, then most points: a clean, harder night is not beaten by an easy one that paid more)
  if (better) { BEST.score = score; BEST.stars = st; BEST.time = secs; try { localStorage.setItem('glimmer.best', JSON.stringify(BEST)); } catch (e) { /* kept for this visit */ } }
  const a = RULE[1], b = RULE[2], had = KNOWN[0];
  let vio = GS[4] >= 3 ? 1 : 0;                      // the violet tongue is told only to one who has answered in it
  for (let i = 0; i < NP; i++) if (ROLE[i] === FOLLOWER) { if (SPC[i] === 3) vio = 1; else if (RULE[SPC[i]] > 0) KNOWN[0] |= 1 << RULE[SPC[i]]; }
  if (KNOWN[0] !== had) { try { localStorage.setItem('glimmer.tongues', String(KNOWN[0])); } catch (e) { /* kept for this visit */ } }
  let book = '';
  for (let k = 1; k < 8; k++) book += `<span class="${(KNOWN[0] >> k) & 1 ? ((had >> k) & 1 ? 'kn' : 'kn new') : 'un'}">${(KNOWN[0] >> k) & 1 ? RULE_TEXT[k] : '?'}</span>`;
  menu(`<h1>${won ? 'Dawn' : 'A grey dawn'}</h1><p>${won ? 'The old one answered you, and the night is over.' : n ? 'The old one fell silent. Its last word is for another night.' : 'The meadow went quiet: no one was left to speak to.'}</p>
<p class="stars">${stars(st)}</p><p><b>${score} points</b>${better ? ' &nbsp;·&nbsp; <span class="new">your best night</span>' : ''}</p>
<table><tr><td>${n} of ${TOTAL} fireflies</td><td>+${n * 100}</td></tr><tr><td>the old one's answer</td><td>${won ? '+' + old : '0'}</td></tr><tr><td>${m} wrong answer${m === 1 ? '' : 's'}</td><td>${m ? '&minus;' + m * 40 : '0'}</td></tr><tr><td>a swift night (${clock(secs)})</td><td>+${swift}</td></tr>${bold ? `<tr><td>${GS[22]} tongue${GS[22] === 1 ? '' : 's'} worked out unseen</td><td>+${bold}</td></tr>` : ''}${eye ? `<tr><td>${GS[25]} call${GS[25] === 1 ? '' : 's'} read off the light</td><td>+${eye}</td></tr>` : ''}</table>
<p class="sm">${RULE[0] ? `Tonight the green ones answered with <i>${RULE_TEXT[RULE[0]]}</i>, the` : 'Tonight the'} ${SPECIES[1].name} ones answered with <i>${RULE_TEXT[a]}</i>, the ${SPECIES[2].name} ones with <i>${RULE_TEXT[b]}</i>,<br>${vio ? `and the ${SPECIES[3].name} ones with both, one after the other, which you found: first <i>${RULE_TEXT[(RULE[3] - 10) >> 3]}</i>, then <i>${RULE_TEXT[(RULE[3] - 10) & 7]}</i>.` : `The ${SPECIES[3].name} ones kept their secret.`}${won && NIGHT[0] >= 1 ? ` The old one's own tongue: <i>${RULE_TEXT[(RULE[4] - 10) >> 3]}</i>, then <i>${RULE_TEXT[(RULE[4] - 10) & 7]}</i>.` : ''} ${NIGHT[0] === 0 ? 'Tomorrow they speak differently, and the old one asks one thing more.' : NIGHT[0] === 1 ? 'Tomorrow not even the green ones will be the same.' : 'Every night from here on is like this one: all tongues new, the old one\'s own a new riddle, and your best night to beat.'}</p>
<p class="sm">The tongues you have learnt, of the seven there are: <b>${knownCount()}</b>${knownCount() === 7 ? ' &nbsp;·&nbsp; you speak every tongue of the meadow' : ''}<br><span class="tg">${book}</span></p>${better ? '' : bestLine()}
<p class="go">Press <kbd>Enter</kbd> or <kbd>R</kbd> for another night</p>`);
}
// Another night, without loading the page again.
function again(cam, ctx) {
  if (!GS[9]) return;
  SEED[0] = (Math.imul(SEED[0], 1664525) + 1013904223) >>> 0;
  const n = GS[16] + 1;
  if (n === 1) tally('glimmer-again');
  NIGHT[0] = n; reset(ctx); sting(7, 0, 0); GS[16] = n; GS[9] = 1; GS[0] = 1; GS[8] = 7; GT[0] = ctx.time; GT[7] = ctx.time;      // (reset() has set the waited time to nought: the night's clock is the engine's again)
  place(cam); ctx.NS[1] = 1; if (ctx.NS[0] < 0.75) ctx.NS[0] = 0.75; show('menu', false); text('top', '');
  N[0] = 0; N[1] = 0; drawStat(); drawBook(); drawTalk(); text('clk', '0:00');       // nothing of the night before is left for a frame
  hint(n >= 2 ? 'A new night. Tonight even the green ones have changed their tongue, and the old one\'s own will be made of any two you hear.' : 'A new night, and new tongues. The green ones still answer as they always did. The old one, they say, will end in a tongue of its own.');
}
function place(cam) {
  const x = (19 * TURN[0] - 30 * TURN[1]) * TURN[2], z = 19 * TURN[1] + 30 * TURN[0];        // before the green pair, the oak behind it
  cam.fill(0); cam[0] = x; cam[2] = z; HQ[0] = x; HQ[1] = z; ground(); cam[1] = HQ[2] + 1.3; cam[3] = Math.atan2(-x, z) + 0.12 * TURN[2]; cam[4] = 0.04;
  land(cam);
}

// The engine's warm-up calls control() five thousand times before the player comes (every third of its steps, so
// that the clock runs three times as fast as the calls: about 59 ms a call).  Then this plays nights by a script, in
// rounds of eight parts of 75 calls: three parts it watches a pair talk, one it does what a player should not (leaves in
// the middle of an answer, arrives in one, looks away from the one beside it), and four it answers the first one that
// waits.  The first night is a first night and the old one gets wrong answers; the second is a later night, played
// to the old one's own tongue and to dawn.  Every branch of control() that calls something or computes has to be
// taken here: the first time V8 meets one it has not seen it throws the optimized code away, and until it has
// optimized again every number is boxed.  `python games/glimmer/check.py --cover` lists what a play ran and this did not.
function rehearse(cam, ctx) {
  const n = RH[0]++, ph = n % 75, slot = (n / 75) | 0, part = slot % 8, round = (slot / 8) | 0;
  if (n === 0 || (GS[5] === 2 && ph === 0)) { SEED[0] = (SEED[0] + 1) >>> 0; NIGHT[0] = (3 - RH[4] % 3) % 3; reset(ctx); GT[7] = ctx.time; RH[4]++; RH[5] = round; }
  if (!GS[0]) EVQ[EVN[0]++] = 9;
  if (GS[5] === 2 || (GS[5] === 1 && ph % 25 === 5)) EVQ[EVN[0]++] = 8;       // Enter at the result (again() does nothing in a rehearsal), and too early
  if (part < 3) {                                   // watch a pair: first from too far to read it, then from three metres
    let c = -1, k = RH[4] & 1 ? round % 4 : 0;       // (the first night each pair in turn, the second the green pair until the notebook has all it says)
    for (let i = 0; i < NP; i++) if (ROLE[i] === CALLER && k-- === 0) c = i;
    if (c >= 0) {
      const j = (c + 1) * 3; cam[0] = HOME[j]; cam[1] = HOME[j + 1]; cam[2] = HOME[j + 2] + (part === 0 && ph < 20 ? 16 : part === 2 && ph >= 55 ? 24 : 3); cam[3] = part === 1 && ph < 25 ? 3.1 : 0; cam[4] = 0;
      // a call of my own for the pair: three flashes; or one (no call); or the call one of their kind waits with (they stay dark)
      if (part === 0 && ph >= 24 && ph < 34 && ph % 2 === 0) {
        const k = (ph - 24) >> 1, v = round % 3;
        let w = -1;
        for (let i = 0; i < NP; i++) if (ROLE[i] === LONELY && SPC[i] === SPC[c]) w = i;
        if (v === 0 || w < 0) { if (k < 3) EVQ[EVN[0]++] = 1 + (k & 1); }
        else if (v === 1) { if (k < 1) EVQ[EVN[0]++] = 1; }
        else if (k < CL[w]) EVQ[EVN[0]++] = 1 + ((CB[w] >> k) & 1);
      }
    }
  } else if (part === 3) {                          // I leave in the middle of an answer; or arrive in it; or am beside one and look everywhere else; or am high over the oak
    let w = -1;
    for (let i = NP - 1; i >= 0; i--) if (ROLE[i] === LONELY) w = i;
    const v = (round + 1) % 4, near = w >= 0 && (v === 1 ? ph < 15 : v === 2 ? ph >= 15 : v === 3);
    if (near) {
      cam[0] = HOME[w * 3] + 1.5; cam[1] = HOME[w * 3 + 1] + 0.2; cam[2] = HOME[w * 3 + 2];
      cam[3] = v !== 3 ? -1.57 : ph < 12 ? 1.57 : ph < 24 ? 0 : ph < 36 ? 3.14 : -1.57; cam[4] = v !== 3 || ph < 48 ? 0 : ph < 60 ? 1.4 : -1.4;
    } else if (w >= 0 && ph >= 50) { cam[0] = HOME[w * 3] + 13; cam[1] = HOME[w * 3 + 1] + 0.2; cam[2] = HOME[w * 3 + 2]; cam[3] = -1.57; cam[4] = 0; }   // close by, not near enough
    else { HQ[0] = 0; HQ[1] = 0; ground(); cam[0] = 0; cam[1] = HQ[2] + 60; cam[2] = 0; }
    if (ph === 3) { EVQ[EVN[0]++] = 4; EVQ[EVN[0]++] = 4; EVQ[EVN[0]++] = 6; EVQ[EVN[0]++] = 7; }
    if (ph === 10) EVQ[EVN[0]++] = 1;
    if (ph === 40 || ph === 43) EVQ[EVN[0]++] = 5;     // a pause, and on again
  } else {                                          // beside the first one that waits
    if (ph === 0) {
      RH[3] = -1;
      for (let i = NP - 1; i >= 0; i--) if (ROLE[i] === LONELY || (ROLE[i] === ELDER && GS[10] === i)) RH[3] = i;
    }
    const i = RH[3];
    if (i >= 0) {       // wrong: once a round, thrice in a night's first round (so that one flies off); the old one gets nothing but wrong answers the first night
      const j = i * 3, wrong = ROLE[i] === ELDER ? RH[4] & 1 : part === 4 || (round === RH[5] && part < 7);
      cam[0] = HOME[j] + 1.5; cam[1] = HOME[j + 1] + 0.2; cam[2] = HOME[j + 2]; cam[3] = -1.57; cam[4] = 0;
      if (ph === 10) { rule(RULE[SPC[i]], CB[i], CL[i]); RH[1] = wrong ? R2[0] ^ 1 : R2[0]; RH[2] = R2[1]; }
      if (ph >= 10 && ph % 2 === 0 && (ph - 10) >> 1 < RH[2]) EVQ[EVN[0]++] = 1 + ((RH[1] >> ((ph - 10) >> 1)) & 1);
    }
  }
}

const game = {
  // every frame, and thousands of times in the engine's warm-up (GS[9] is 0 then: rehearse() plays, nothing is heard)
  control(cam, ctx) {
    const live = GS[9];
    TICK[0] = ctx.time;
    if (PAUSE[0]) {                                   // the night waits: its clock stands still (GT[10] is how long it has waited), nothing moves
      if (!live) rehearse(cam, ctx);
      GT[10] = ctx.time - GT[7]; hold(cam);
      for (let e = 0; e < EVN[0]; e++) if (EVQ[e] === 9 || EVQ[e] === 1 || EVQ[e] === 5) {
        PAUSE[0] = 0; hush(0); if (live) show('menu', false);
        for (let i = 0; i < NP; i++) if (UT[i] > 0 && GT[7] < UE[i]) voice(i, ctx, GT[7] - UT[i]);     // what was being flashed sounds on from where it stood
        break;
      }
      EVN[0] = 0;
      return;
    }
    // (the flight step comes before the rehearsal: in the warm-up the engine has just put the camera into the trunk, a boulder or
    // beyond the edge, and flyStep() has to meet each of them there, or it is thrown away the first time the player bumps into one)
    flyStep(cam, ctx, (!GS[0] || GS[5] === 2) && live);
    if (!live) rehearse(cam, ctx);
    // the night's clock, and its step: ctx.dt in play; in the warm-up control() is called every third step only, and the clock runs on between.
    // (Read after the rehearsal, which may have begun a new night: the step of that frame is then nought, not what the old night's clock says.)
    const t = ctx.time - GT[10], dt = t - GT[7] > 0.1 ? 0.1 : t - GT[7];
    GT[7] = t;
    const cp = Math.cos(cam[4]), fx = cp * Math.sin(cam[3]), fy = Math.sin(cam[4]), fz = -cp * Math.cos(cam[3]);
    const rx = Math.cos(cam[3]), rz = Math.sin(cam[3]), ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;      // right, up
    const th = 0.65, ta = th * ctx.width / ctx.height;     // the picture's half height and half width at one metre (62 degrees, and a little more: a glow is wide)
    // ---- what was pressed ----
    for (let e = 0; e < EVN[0]; e++) {
      const a = EVQ[e];
      if (!GS[0]) { if (a === 9 || a === 1) { GS[0] = 1; GT[0] = t; tally('glimmer-play'); show('menu', false); hint('Two green lights blink at each other in a pool of light, straight ahead. Fly close and watch them talk.'); break; } continue; }
      if (GS[5]) { if ((a === 8 || a === 9) && GS[5] === 2) { again(cam, ctx); EVN[0] = 0; return; } continue; }
      if (a === 5) { pause(); break; }
      if ((a === 1 || a === 2) && GS[6] < MAXA) {             // a flash of my own: short, long
        if (GS[6] === 0) GS[17] = -4;
        GS[7] |= (a - 1) << GS[6]; GS[6]++; GT[1] = t; GT[3] = t; GT[4] = a === 2 ? LONG : SHORT; GS[8] |= 1;
        phrase(5, a - 1, 1, 0, 0.13, 0, 0);
      } else if (a === 4) toggleBook();
      else if (a === 6 || a === 7) loud(a === 7 ? 1 : -1);
    }
    EVN[0] = 0;
    // ---- who listens: the nearest one that waits, within ten metres (the old one only when no other is left) ----
    let tg = -1, best = 1e9, left = 0;
    for (let i = 0; i < NP; i++) if (ROLE[i] === LONELY) left++;
    for (let i = 0; i < NP; i++) {
      if (ROLE[i] !== LONELY && !(ROLE[i] === ELDER && left === 0 && GS[1] > 0 && !GS[5])) continue;
      const dx = HOME[i * 3] - cam[0], dy = HOME[i * 3 + 1] - cam[1], dz = HOME[i * 3 + 2] - cam[2], d = dx * dx + dz * dz + 0.25 * dy * dy;   // (to where it lives, not where it sways: nothing flickers at the edge of a range)
      if (d < best) { best = d; tg = i; }
    }
    GT[6] = Math.sqrt(best); GS[10] = tg;
    if (best > 256) tg = -1;
    let behind = 0, close = -1;                       // where it is when it is within reach but out of the picture; and when it is close by (16 m) but not within reach
    if (tg >= 0) {                                    // ... and that I look at: it answers the light it sees
      const dx = POS[tg * 3] - cam[0], dy = POS[tg * 3 + 1] - cam[1], dz = POS[tg * 3 + 2] - cam[2];
      const zc = dx * fx + dy * fy + dz * fz;
      const xc = dx * rx + dz * rz, yc = dx * ux + dy * uy + dz * uz;
      // in the picture (0), or out of it: above (3), below, behind, right, left (7), by the edge of the picture it is beyond
      const where = zc > 0.1 && Math.abs(xc) < zc * ta && Math.abs(yc) < zc * th ? 0 : zc < 0 && Math.abs(xc) < -zc && Math.abs(yc) < -zc ? 5 : Math.abs(yc) * ta > Math.abs(xc) * th ? (yc > 0 ? 3 : 4) : xc > 0 ? 6 : 7;
      const reach = best > 100 ? 0 : 1;
      close = reach ? -1 : where; behind = reach ? where : 0;
      tg = reach && !where ? tg : -1;
    }
    GS[20] = behind;
    if (GS[17] === -4) {                              // flashes begun in this frame are an answer for the one that listens now; if none does, a call of my own for the pair I read
      GS[17] = tg >= 0 ? tg : -3; GS[23] = tg < 0 && GS[28] >= 0 ? GS[28] + 1 : 0;
    }
    if (GS[17] >= 0) {                                // while I answer it listens, as long as it can see me (14 m): once out of its sight, the answer is lost
      const i = GS[17], dx = HOME[i * 3] - cam[0], dy = HOME[i * 3 + 1] - cam[1], dz = HOME[i * 3 + 2] - cam[2];
      if (dx * dx + dz * dz + 0.25 * dy * dy < 196 && (ROLE[i] === LONELY || (ROLE[i] === ELDER && left === 0 && GS[1] > 0 && !GS[5]))) tg = i; else GS[17] = -2;
    }
    if (tg !== GS[3]) {
      GS[3] = tg; GT[8] = t; GT[9] = -9; GS[8] |= 3;
      if (tg >= 0) {
        if (NEXT[tg] < 1e8) NEXT[tg] = Math.max(Math.max(t + 0.9, UE[tg] + 1.2), MT[tg] + 2.5);      // (a dark beat after what it was flashing before I came)
      }
    }
    if (tg >= 0) {      // its first call for me waits until I have slowed down beside it (four seconds at most): the first flash is not gone before I look
      const v2 = cam[5] * cam[5] + cam[6] * cam[6] + cam[7] * cam[7];
      const wait = (v2 > 6 ? 0.5 : 0) * (UT[tg] < GT[8] ? 1 : 0) * (MT[tg] < GT[8] ? 1 : 0);     // (not after an answer of mine; no && here: the warm-up never flies, and what it has not computed throws the code away)
      NEXT[tg] = Math.max(NEXT[tg], Math.min(t + wait, GT[8] + 4));
    }
    // what the box says when no one listens: the pair I read; a pair I look at from too far off; the one that waits here, or close by; a pair that is near
    const rd = GS[19] > 0 && GS[19] < 5 ? GS[19] : 0, done = rd ? (NW[rd - 1] >= 3 ? 1 : 0) : 0;      // (a pair that has said its three does not speak over one that waits right behind me)
    const st = tg >= 0 || GS[5] ? 0 : rd && !(done && behind) ? 9 + rd : behind ? behind : GS[29] ? 29 + GS[29] : close >= 0 ? 40 + close : GS[19] > 4 ? 15 + GS[19] : 0;
    if (st !== GS[26]) { GS[26] = st; GS[8] |= 1; }
    if (tg >= 0) {                                    // its call is in its light; what the box writes of it
      if (UT[tg] > GT[8] - 0.2 && UT[tg] !== GT[9]) {     // a call begun while I listened, and not yet counted
        if (t >= UE[tg] - GAP) { GT[9] = UT[tg]; if (SEEN[tg] < 200) SEEN[tg]++; }      // flashed to its end: one more whole call
        else if (SEEN[tg] >= 1 && SHOWN[tg] < CL[tg]) {                // from the second on it is written, flash by flash
          const u0 = t - UT[tg];
          let k = 0, s0 = 0;
          for (; k < CL[tg]; k++) { if (u0 < s0) break; s0 += ((CB[tg] >> k) & 1 ? LONG : SHORT) + GAP; }
          if (k > SHOWN[tg]) { SHOWN[tg] = k; GS[8] |= 1; }
        }
      }
    }
    // ---- my answer is given when I have been dark for a second ----
    if (GS[6] > 0 && t - GT[1] > 1.0) {
      if (GS[17] === -2) hint('You flew off before your answer was done: it did not see the end of it.');
      else if (GS[17] === -3 && GS[23] > 0) ask(GS[23] - 1);
      else if (GS[17] === -3) hint(tg >= 0 ? 'It did not see the beginning of that: you were too far away, or not turned to it yet. Flash your answer again, from the start.' : GS[20] ? 'It did not see that: it was out of your sight. Turn to it, then flash your answer.' : GS[10] >= 0 ? `No one that waits is near enough to see that. The nearest is ${GT[6] | 0} m away.` : 'No one is left to see that.');
      else {
        const sp = SPC[tg]; rule(RULE[sp], CB[tg], CL[tg]);
        const right = R2[0] === GS[7] && R2[1] === GS[6];
        note(sp, CB[tg], CL[tg], GS[7], GS[6], right ? 1 : 2);
        MOOD[tg] = right ? 2 : 1; MCOL[tg] = sp; MT[tg] = t; NEXT[tg] = t + (right ? 2.5 : 2.8); UT[tg] = -9; still(tg);     // (it sparkles for 1.6 s, or is dark for 1.4, and then waits a little: the call begins in the dark)
        const eye = right && SHOWN[tg] < CL[tg] ? 'Read off its light. ' : '';       // the box never had it all
        if (eye) GS[25]++;
        if (!right) { GS[27] |= 1 << sp; if (SEEN[tg] < 1) SEEN[tg] = 1; }
        if (right) {
          sound(0, tg, ctx);
          if (eye) sting(8, sp, 0);
          if (ROLE[tg] === ELDER) {
            GS[4]++;
            if (GS[4] >= (NIGHT[0] >= 1 ? 4 : 3)) { GS[5] = 1; GS[13] = 1; GS[8] |= 4; GT[2] = t; ctx.NS[1] = 0; hum(0, 0, 0, 0); sting(4, 0, 0); hint(eye + 'The old one answers. Dawn is coming.'); }
            else {
              // (it sparkles in the tongue it was answered in, is dark for a while, and only then asks in the next: its joy is not taken for a call)
              elderCall(tg); SEEN[tg] = 0; SHOWN[tg] = 0; GT[9] = -9; NEXT[tg] = t + 3.4;
              sound(6, tg, ctx);
              const said = GS[4] === 3 ? mutter() : 0;        // its own tongue: it mutters a call and its answer (two, if one does not settle it), and then it asks
              hint(eye + (GS[4] === 3 ? `The old one ends in a tongue of its own, made of what you have heard tonight. It mutters ${said > 1 ? 'two calls and their answers' : 'one call and its answer'}: your notebook has them.` : GS[4] === 2 ? 'The old one changes its tongue once more: violet, and a long call.' : 'The old one changes its tongue.'));
            }
          } else {
            ROLE[tg] = FOLLOWER; GS[1]++; left--;
            const unseen = !(GS[14] & (1 << sp)) && !(GS[27] & (1 << sp)) ? 1 : 0;
            const st0 = starsNow();                               // a tongue worked out unseen makes good one wrong answer, and that can light a star again
            if (unseen) { GS[21] |= 1 << sp; GS[22]++; if (GS[2] > GS[30]) GS[30]++; if (!eye) sting(8, sp, 0); }
            const relit = starsNow() > st0 ? 1 : 0;
            if (GS[1] === 1) keysNow(1);
            GS[14] |= 1 << sp;
            humNow();
            if (left === 0) { hint(eye + 'No one calls alone any more. Something bright has woken under the oak.'); for (let i = 0; i < NP; i++) if (ROLE[i] === ELDER) { elderCall(i); NEXT[i] = t + 3; sound(3, i, ctx); } }
            else if (GS[1] === 1 && NIGHT[0] === 0) hint(eye + 'It flies with you now. The other colours answer in other ways: watch a pair of that colour first. And from here on a call is in the light alone: only the second time is it written down for you.');
            else if (unseen) hint(`${eye}It flies with you, and you never watched the ${SPECIES[sp].name} ones talk: worked out unseen${relit ? ', and a star is lit again' : ''}. ${left} still call${left === 1 ? 's' : ''} alone.`);
            else hint(`${eye}It flies with you. ${left} still call${left === 1 ? 's' : ''} alone in the dark.`);
          }
        } else {
          GS[2]++; WRONG[tg]++;
          sound(1, tg, ctx);
          if (WRONG[tg] < 3) hint(WRONG[tg] === 2 ? 'Wrong again, and it turns dark. One more wrong answer and it will fly off.' : (GS[2] - GS[30] === 1 ? 'It turns dark for a moment: that was not its answer, and one of your three stars goes out (a tongue worked out unseen lights it again). It will call again.' : 'It turns dark for a moment: that was not its answer. It will call again.'));
          else if (ROLE[tg] === ELDER) { GS[5] = 1; GS[8] |= 4; GT[2] = t; ctx.NS[1] = 0; NEXT[tg] = 1e9; hum(0, 0, 0, 0); sting(5, 0, 0); hint('The old one falls silent. Dawn comes without its answer.'); }
          else {
            sound(2, tg, ctx);
            ROLE[tg] = GONE; GS[12]++; left--; MT[tg] = t; NEXT[tg] = 1e9;
            if (left === 0 && GS[1] === 0) { GS[5] = 1; GS[8] |= 4; GT[2] = t; ctx.NS[1] = 0; sting(5, 0, 0); hint('Three wrong answers: it has flown off. No one is left to speak to.'); }
            else if (left === 0) { hint('Three wrong answers: it has flown off. But something bright has woken under the oak.'); for (let i = 0; i < NP; i++) if (ROLE[i] === ELDER) { elderCall(i); NEXT[i] = t + 3; sound(3, i, ctx); } }
            else hint('Three wrong answers: it has flown off into the night.');
          }
        }
      }
      GS[6] = 0; GS[7] = 0; GS[17] = -1; GS[23] = 0; GS[8] |= 7;
    }
    // ---- the fireflies ----
    let ns = 0, nl = 0, fol = 0, sr = 0, sg = 0, sb = 0, ws = 0, rp = -1, fp = 0, fo = 9;
    const k4 = 1 - Math.exp(-dt * 3.5);
    for (let i = 0; i < NP; i++) {
      const j = i * 3, role = ROLE[i], sp = SPC[i];
      if (role === FOLLOWER) {                       // low before me, out of the way of what I look at
        const a = PH[i] + t * (1.1 + 0.2 * (i % 3)), rad = 0.5 + 0.14 * (fol % 3), ca = Math.cos(a) * rad, sa = Math.sin(a) * rad * 0.2, w = Math.sin(t * 0.8 + PH[i]) * 0.2;
        const tx = cam[0] + fx * (1.7 + w) + rx * ca, ty = cam[1] + fy * (1.7 + w) - 0.95 + sa, tz = cam[2] + fz * (1.7 + w) + rz * ca;
        POS[j] += (tx - POS[j]) * k4; POS[j + 1] += (ty - POS[j + 1]) * k4; POS[j + 2] += (tz - POS[j + 2]) * k4;
        fol++;
      } else if (role === GONE) {                    // up and away
        const g = t - MT[i];
        if (g > 6) continue;
        POS[j] = HOME[j] + Math.sin(g * 2 + PH[i]) * g * 0.4; POS[j + 1] = HOME[j + 1] + g * g * 0.9; POS[j + 2] = HOME[j + 2] + Math.cos(g * 2 + PH[i]) * g * 0.4;
      } else {
        POS[j] = HOME[j] + Math.sin(t * 0.7 + PH[i]) * 0.3; POS[j + 1] = HOME[j + 1] + Math.sin(t * 1.1 + PH[i] * 2) * 0.16; POS[j + 2] = HOME[j + 2] + Math.cos(t * 0.6 + PH[i] * 3) * 0.3;
      }
      const dx = POS[j] - cam[0], dz = POS[j + 2] - cam[2], dd = dx * dx + dz * dz;
      if (role === CALLER) {                         // a pair starts to talk when I arrive, and says so when I am too far to read it
        const hx = HOME[j] - cam[0], hy = HOME[j + 1] - cam[1], hz = HOME[j + 2] - cam[2], near = hx * hx + hy * hy + hz * hz < 196 ? 1 : 0;
        if (near && !NEAR[i]) { if (NEXT[i] < 1e8 && NEXT[i] > t + 0.7 && NEXT[MATE[i]] > 1e8) NEXT[i] = Math.max(t + 0.7, Math.max(UE[i], UE[MATE[i]]) + 0.5); if (GS[0] && NIGHT[0] === 0 && !(GS[14] & (1 << sp))) once(8 + sp, `Two ${SPECIES[sp].name} ones talk here. Fly close and look at them, and your notebook reads what they say.`); }
        NEAR[i] = near;
        const m = MATE[i] * 3, mx = (HOME[j] + HOME[m]) * 0.5 - cam[0], my = (HOME[j + 1] + HOME[m + 1]) * 0.5 - cam[1], mz = (HOME[j + 2] + HOME[m + 2]) * 0.5 - cam[2];
        const zc = mx * fx + my * fy + mz * fz;
        READ[i] = near && zc > 0.1 && Math.abs(mx * rx + mz * rz) < zc * ta && Math.abs(mx * ux + my * uy + mz * uz) < zc * th ? 1 : 0;
        const ov = (t < XE[i] ? t : XE[i]) - (t - dt > XS[i] ? t - dt : XS[i]);
        if (ov > 0) WT[i] += READ[i] * ov;            // how long of this exchange I have watched
        if (near && (READ[i] || (ws === 0 && NW[sp] < 3))) ws = 5 + sp - 4 * READ[i];      // (a pair I have all of does not ask to be looked at)
        rp = READ[i] ? i : rp;
        // a pair in the middle of the picture, within 34 m, that I have not all of: too far off to be read, and the box says so
        const mid = zc > 14 && zc < 34 && Math.abs(mx * rx + mz * rz) < zc * ta * 0.5 && Math.abs(mx * ux + my * uy + mz * uz) < zc * th * 0.5 ? 1 : 0;
        const ox = (mx * rx + mz * rz) / zc, oy = (mx * ux + my * uy + mz * uz) / zc, off = ox * ox + oy * oy;
        if (mid && !near && NW[sp] < 3 && off < fo) { fo = off; fp = 1 + sp; }
        // a call of my own: when the pair has ended what it was saying, the one that answers answers me
        if (GS[24] === 1 && GS[5]) GS[24] = 0;        // (the night is over: the question is dropped)
        if (GS[24] === 1 && ASK[2] === i && t > UE[i] + 0.25 && t > UE[MATE[i]] + 0.25 && NEXT[MATE[i]] > 1e8 && PEND[MATE[i]] === 0) { GS[24] = 2; NEXT[MATE[i]] = t + 0.3; XS[i] = t; XE[i] = t + 30; WT[i] = 0; }
      }
      if (t >= NEXT[i]) {
        if (role === CALLER) {
          const k = EXI[i] % 3, b = EX[i * 6 + k * 2], l = EX[i * 6 + k * 2 + 1], m = MATE[i];
          if ((GS[24] && ASK[2] === i) || (GS[23] === i + 1 && GS[6] > 0)) NEXT[i] = t + 0.6;       // it lets me ask, and the other answer me
          else {
            say(i, b, l, ctx); rule(RULE[sp], b, l);
            durOf(b, l); NEXT[m] = t + DUR[0] + 0.4; durOf(R2[0], R2[1]); NEXT[i] = NEXT[m] + DUR[0] + 0.8; EXI[i] = (k + 1) % 3;
            XS[i] = t; XE[i] = NEXT[m] + DUR[0] - GAP; WT[i] = 0;
          }
        } else if (role === ANSWERER) {
          const c = i - 1, mine = GS[24] === 2 && ASK[2] === c ? 1 : 0, k = (EXI[c] + 2) % 3, b = mine ? ASK[0] : EX[c * 6 + k * 2], l = mine ? ASK[1] : EX[c * 6 + k * 2 + 1];
          rule(RULE[sp], b, l); say(i, R2[0], R2[1], ctx); NEXT[i] = 1e9;
          PEND[i] = mine ? 4 : 1 + k; XE[c] = UE[i] - GAP;
          XS[c] = mine ? t : XS[c]; WT[c] = mine ? 0 : WT[c];       // (the answer to my own call: watched from here, not from when I asked)
        }
      }
      if (PEND[i] === 4 && t >= UE[i] - GAP) {        // the answer to a call of my own is over: if I watched it, it is in the notebook; the pair talks on
        const c = i - 1;
        PEND[i] = 0; GS[24] = 0; NEXT[c] = t + 1.3;
        if (GS[0] && !GS[5] && WT[c] > 0.6 * (XE[c] - XS[c])) {
          rule(RULE[sp], ASK[0], ASK[1]); note(sp, ASK[0], ASK[1], R2[0], R2[1], 3); GS[14] |= 1 << sp;
          once(20, 'It answered your own call, and your notebook has that too. Ask a pair whatever tells you how its tongue goes.');
        } else if (GS[0] && !GS[5]) hint('The pair answered your call, but you were not looking at them: nothing was written.');
      }
      if (PEND[i] && t >= UE[i] - GAP) {              // the answer's last flash is over: if I watched most of the exchange, it is in the notebook now
        const c = i - 1, k = PEND[i] - 1, b = EX[c * 6 + k * 2], l = EX[c * 6 + k * 2 + 1];
        PEND[i] = 0;
        if (GS[0] && !GS[5] && WT[c] > 0.6 * (XE[c] - XS[c])) {          // (not once the night is over: its last words stand)
          rule(RULE[sp], b, l); note(sp, b, l, R2[0], R2[1], 0); GS[14] |= 1 << sp;
            if (sp === 0 && GS[1] > 0) { /* the green one has been answered already */ }
            else if (sp === 0) once(0, 'One calls, the other answers, and your notebook keeps it. Now find a green one that calls alone, under a thread of light, and give it its answer: J short, K long.');
            else if (NW[sp] >= 3) once(12 + sp, `That is all the ${SPECIES[sp].name} pair says by itself: the same three calls, over and over. If they do not settle it, flash the pair a call of your own.`);
            else once(4 + sp, `Your notebook has ${sp === 1 ? 'an' : 'a'} ${SPECIES[sp].name} call and its answer. Watch a few, or flash the pair a call of your own (J short, K long) and see what comes back. Then answer ${sp === 1 ? 'an' : 'a'} ${SPECIES[sp].name} one that calls alone.`);
        }
      }
      if (t >= NEXT[i]) {
        if (role === LONELY || (role === ELDER && GS[10] === i)) {
          if (i === GS[3] && GS[6] > 0) NEXT[i] = t + 0.5;            // it lets me finish
          else { MOOD[i] = 0; say(i, CB[i], CL[i], ctx); durOf(CB[i], CL[i]); NEXT[i] = t + DUR[0] + 3.0; }
        }
      }
      // how bright it is now: the flash it is in the middle of
      let f = 0;
      const u0 = t - UT[i];
      if (u0 >= 0 && u0 < 9) {
        let s = 0;
        for (let k = 0; k < UL[i]; k++) {
          const d = (UB[i] >> k) & 1 ? LONG : SHORT;
          if (u0 < s + d) { const u = u0 - s; f = u < 0 ? 0 : u < 0.03 ? u / 0.03 : u > d - 0.05 ? (d - u) / 0.05 : 1; break; }
          s += d + GAP;
        }
      }
      let base = (role === LONELY || role === CALLER || role === ANSWERER ? 0.13 : 0.06) + 0.03 * Math.sin(t * 2 + PH[i]);
      const mt = t - MT[i];
      if (MOOD[i] === 1 && mt < 1.4) { f = 0; base = 0.004; }                                    // wrong: it goes dark
      else if (MOOD[i] === 2 && mt < 1.6) f = 0.6 + 0.4 * Math.sin(mt * 30);                    // right: it sparkles
      if (role === FOLLOWER) base = 0.22 + 0.1 * Math.sin(t * 3 + PH[i]);
      if (role === GONE) base = 0.3 * Math.max(0, 1 - mt / 6);
      const awake = role === ELDER && GS[10] === i ? 1 : 0;
      if (role === ELDER) base = GS[5] ? 0.3 : awake ? 0.1 : 0.03;       // (awake it glows low between its flashes, so that they stand out against the sky)
      const c = SPECIES[role === ELDER && !awake ? OLD : MOOD[i] === 2 && mt < 1.6 ? MCOL[i] : sp].col, b = base + f, big = role === ELDER ? 2.2 : 1, o = ns * 8;
      if (role === FOLLOWER) {
        SP[o] = POS[j]; SP[o + 1] = POS[j + 1]; SP[o + 2] = POS[j + 2]; SP[o + 3] = 0.09; SP[o + 4] = c[0] * b * 5; SP[o + 5] = c[1] * b * 5; SP[o + 6] = c[2] * b * 5; SP[o + 7] = 0; ns++;
        sr += c[0]; sg += c[1]; sb += c[2];
        continue;
      }
      SP[o] = POS[j]; SP[o + 1] = POS[j + 1]; SP[o + 2] = POS[j + 2]; SP[o + 3] = 0.26 * big * (0.7 + 0.5 * f);
      SP[o + 4] = c[0] * b * 9; SP[o + 5] = c[1] * b * 9; SP[o + 6] = c[2] * b * 9; SP[o + 7] = f > 0.5 || role === ELDER ? 1 : 0; ns++;
      if (role === LONELY) {                         // a thread of light over one that waits: faint until I have watched its tongue, bright in its flashes
        const o2 = ns * 8, known = GS[14] & (1 << sp) ? 1 : 0.3, e = (0.22 + 1.5 * f) * known;
        SP[o2] = POS[j]; SP[o2 + 1] = POS[j + 1]; SP[o2 + 2] = POS[j + 2]; SP[o2 + 3] = 5.5; SP[o2 + 4] = c[0] * e; SP[o2 + 5] = c[1] * e; SP[o2 + 6] = c[2] * e; SP[o2 + 7] = 2; ns++;
      }
      if (role === CALLER && nl < 20) {              // a pair talks inside a ring of light on the grass, brighter while one of them flashes
        const q = nl * 8, m = MATE[i] * 3, um = t - UT[MATE[i]], lit = (u0 >= 0 && u0 < 4) || (um >= 0 && um < 4) ? 1 : 0, w = 0.5 + 0.12 * Math.sin(t * 1.3 + PH[i]) + 0.5 * lit;
        LT[q] = (POS[j] + POS[m]) * 0.5; LT[q + 1] = (HOME[j + 1] + HOME[m + 1]) * 0.5 - 1; LT[q + 2] = (POS[j + 2] + POS[m + 2]) * 0.5; LT[q + 3] = 2.6;
        LT[q + 4] = c[0] * w * 4.5; LT[q + 5] = c[1] * w * 4.5; LT[q + 6] = c[2] * w * 4.5; LT[q + 7] = 0.4; nl++;
        const far = Math.sqrt(dd) * 0.09, e = 0.34 * w * Math.min(1, Math.max(0.3, far)), o3 = ns * 8;              // and a glow over it, to be seen from down in the grass
        SP[o3] = LT[q]; SP[o3 + 1] = LT[q + 1] + 1.6; SP[o3 + 2] = LT[q + 2]; SP[o3 + 3] = 3.4; SP[o3 + 4] = c[0] * e; SP[o3 + 5] = c[1] * e; SP[o3 + 6] = c[2] * e; SP[o3 + 7] = 0; ns++;
      }
      if (awake && nl < 21) {                        // the old one, awake, stands in a wide ring of its own under the oak (a thread would be cut by the leaves)
        const q = nl * 8, w = 0.4 + 0.1 * Math.sin(t * 1.1) + 1.4 * f;      // (the ring flares with every flash)
        LT[q] = POS[j]; LT[q + 1] = HOME[j + 1] - 3.3; LT[q + 2] = POS[j + 2]; LT[q + 3] = 4.2;
        LT[q + 4] = c[0] * w * 4.5; LT[q + 5] = c[1] * w * 4.5; LT[q + 6] = c[2] * w * 4.5; LT[q + 7] = 0.5; nl++;
      }
      if (b > 0.12 && nl < 22) {
        const q = nl * 8, w = 11 * b * big;
        LT[q] = POS[j]; LT[q + 1] = POS[j + 1]; LT[q + 2] = POS[j + 2]; LT[q + 3] = 5.5 * big;
        LT[q + 4] = c[0] * w * 2.2; LT[q + 5] = c[1] * w * 1.3; LT[q + 6] = c[2] * w * 0.8; LT[q + 7] = 0; nl++;
      }
    }
    if (fol > 0 && nl < 23) {                       // those that fly with me light the ground together
      const q = nl * 8, w = 5 / (1 + 0.25 * fol);
      LT[q] = cam[0] + fx * 2.3; LT[q + 1] = cam[1] + fy * 2.3 - 0.5; LT[q + 2] = cam[2] + fz * 2.3; LT[q + 3] = 3.4 + 0.3 * fol;
      LT[q + 4] = sr * w * 2.2; LT[q + 5] = sg * w * 1.3; LT[q + 6] = sb * w * 0.8; LT[q + 7] = 0; nl++;
    }
    // my own light
    if (t - GT[3] < GT[4] && nl < 24) {
      const q = nl * 8, o = ns * 8;
      LT[q] = cam[0] + fx * 0.6; LT[q + 1] = cam[1] + fy * 0.6 - 0.1; LT[q + 2] = cam[2] + fz * 0.6; LT[q + 3] = 7;
      LT[q + 4] = 26; LT[q + 5] = 14; LT[q + 6] = 5; LT[q + 7] = 0; nl++;
      SP[o] = cam[0] + fx * 0.9; SP[o + 1] = cam[1] + fy * 0.9 - 0.32; SP[o + 2] = cam[2] + fz * 0.9; SP[o + 3] = 0.2; SP[o + 4] = 9; SP[o + 5] = 7.5; SP[o + 6] = 4; SP[o + 7] = 1; ns++;
    }
    if (ws !== GS[19]) { GS[19] = ws; GS[8] |= 2; }
    if (fp !== GS[29]) { GS[29] = fp; GS[8] |= 3; }
    GS[28] = rp;
    const lit = GS[0] && live ? 1 : 0;                 // (no branch around the stores: the warm-up never is live)
    N[0] = ns * lit; N[1] = nl * lit;
    // ---- the page ----
    if (GS[8] & 1) drawTalk();
    if (GS[8] & 2) drawBook();
    const sec = (t - GT[0]) | 0;                    // the clock is written when its second changes, not every frame
    if (GS[8] & 4) drawStat();
    if (GS[0] && !GS[5] && sec !== GS[11]) {
      GS[11] = sec; text('clk', clock(sec));
      if (GT[5] >= 0 && t - GT[5] > 14) { GT[5] = -1; GS[18] = 1; }
      if (GS[18]) { text('top', GS[3] >= 0 ? '' : GS[20] ? `One that waits is right beside you, ${WHERE[GS[20]]}. Turn to it, so that it sees your light.` : GS[10] < 0 ? '' : ROLE[GS[10]] === ELDER ? `The old one waits under the oak, in its ring of light, ${GT[6] | 0} m away.` : `The nearest one that waits is ${GT[6] | 0} m away, under its thread of light.`); }
    }
    GS[8] = 0;
    if (GS[5] === 1 && t - GT[2] > 5) { GS[5] = 2; endScreen(); }
  },
  begin(cam, ctx) {
    SEED[0] = +Q.get('seed') || (Math.random() * 4e9) >>> 0;
    PREV.fill(0); NIGHT[0] = 0; reset(ctx); QUIET[0] = 0; text('top', ''); document.body.classList.remove('warm');
    ctx.NS[0] = ctx.NS[1] = 1; ctx.sense = 0.09;        // (the meadow's scent trails, faint: by night they are violet, the colour of a firefly)
    place(cam);
    EVN[0] = 0; HELD.fill(0); GS[9] = 1; GS[8] = 7;
    window.BG.game = { GS, GT, ROLE, SPC, POS, HOME, CB, CL, RULE, LOG, SEED, NW, ASK, EX, rule, R2, sound: { into, phrase, sting, hum, QUIET }, fn: { control: game.control, flyStep, rehearse }, now: () => GT[7], tick: () => TICK[0], answer(i) { rule(RULE[SPC[i]], CB[i], CL[i]); return [R2[0], R2[1]]; } };      // for tooling
    el('o').style.display = 'none'; show('book', true); show('keys', true); drawStat(); text('clk', '0:00');
    keysNow(NIGHT[0] > 0 ? 1 : 0);
    title();
  },
};
if (matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) {      // a phone: say so, and do not wake the meadow
  el('m').innerHTML = 'Glimmer is played with a keyboard and a mouse.<br><a href="../../" style="color:#f3cf7a;pointer-events:auto">Back to the meadow</a>';
} else {
  FL[0] = SHORT; FL[1] = LONG; FL[2] = GAP; for (let i = 0; i < 5; i++) HZ[i] = SPECIES[i].hz;
  setupInput(el('c'), { KeyJ: 1, KeyK: 2, Tab: 4, KeyP: 5, Minus: 6, NumpadSubtract: 6, Equal: 7, NumpadAdd: 7, KeyR: 8, Enter: 9 }, [1, 2], locked => { if (!locked && GS[9]) pause(); });
  el('menu').addEventListener('click', () => { if (EVN[0] < 64) EVQ[EVN[0]++] = 9; el('c').requestPointerLock(); });
  addEventListener('keydown', e => { if (e.code === 'Enter' && !document.pointerLockElement) el('c').requestPointerLock(); });
  addEventListener('wheel', e => { el('book').scrollTop += e.deltaMode ? e.deltaY * 18 : e.deltaY; }, { passive: true });      // a full notebook is turned with the wheel
  addEventListener('keydown', e => {             // H: all the keys, or the few; M is the meadow's own switch, and the page says what it did
    if (e.repeat || !GS[9]) return;
    if (e.code === 'KeyH') keysNow(KEYS[0] ? 0 : 1);
    if (e.code === 'KeyM') setTimeout(() => { const on = setVolume(0); if (on >= 0) hint(on ? 'Sound on.' : 'Sound off (M turns it on again).'); }, 60);
  });
  QUIET[0] = 1;
  start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles,
    ctx => { try { return createAudio(ctx); } catch (e) { return null; } },      // (a browser that refuses localStorage throws there: the night is silent then, and the page starts)
    createGlow, ctx => { setupFlight(ctx); ctx.sense = 0.09; return null; }], game);
}
