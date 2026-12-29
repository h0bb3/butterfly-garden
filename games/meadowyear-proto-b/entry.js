// A MEADOW YEAR, prototype B: a living meadow. You sow a few plots; the flowers spread by themselves, each where
// the ground suits it, and crowd each other out. Keep six species in balance from April to September: the score is
// how much blooms times how even the mix is. Real time, about four minutes.
import { start } from '../meadowkit/engine.js';
import { makeGarden, SPECIES, SP_RGB, SP_CSS } from '../meadowkit/garden.js';
import { makeOrbit } from '../meadowkit/orbit.js';
import { SUN_DIR } from '../../src/core/world.js';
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

const $ = id => document.getElementById(id);
const garden = makeGarden({ size: 3.2, rMin: 8, rMax: 56, grow: 5 });
const orbit = makeOrbit({ x: 0, z: 12, dist: 46, yaw: 0.5 });
const { n, NB, CX, CZ, species, goal, dens } = garden;
const MONTHS = ['April', 'May', 'June', 'July', 'August', 'September'], MONTH_S = 38, YEAR_S = MONTHS.length * MONTH_S;
const NIGHTS = [2 * MONTH_S - 9, 4 * MONTH_S - 9, 6 * MONTH_S - 9];          // a night at the end of spring, summer and autumn
const VIGOR = [0.75, 1.0, 1.45, 1.05, 1.0, 0.9], SPREAD = [1.7, 1.0, 0.6, 1.2, 0.9, 1.4];
const LIKES = ['open sun, anywhere: a quick pioneer that others push out', 'high, dry ground in the sun', 'almost anywhere, slowly', 'low, damp ground', 'the shade of the oak', 'the seams where different flowers meet: it spreads only by night'];
const BF = [0, 1, 3, 3, 2, 1];              // the butterfly a species brings: poppy monarch, cornflower morpho, daisy and buttercup brimstone, foxglove swallowtail, moon-bell morpho
const rnd = k => Math.floor(Math.random() * k);

// ---- the ground: what suits whom ----
const LIGHT = new Float32Array(n), DAMP = new Float32Array(n), SUIT = new Float32Array(n * 6);
function survey(ctx) {
  const al = Math.hypot(SUN_DIR[0], SUN_DIR[2]), ax = -SUN_DIR[0] / al, az = -SUN_DIR[2] / al;
  let lo = 1e9, hi = -1e9;
  for (let c = 0; c < n; c++) { const h = ctx.heightAt(CX[c], CZ[c]) - 1.5 * Math.exp(-(CX[c] ** 2 + CZ[c] ** 2) / 338); DAMP[c] = h; lo = Math.min(lo, h); hi = Math.max(hi, h); }
  for (let c = 0; c < n; c++) {
    const r = Math.hypot(CX[c], CZ[c]), t = CX[c] * ax + CZ[c] * az, l = Math.abs(CX[c] * az - CZ[c] * ax);
    const shadow = t > 0 && t < 60 ? Math.max(0, 1 - l / (7 + t * 0.12)) : 0;                    // the oak's long evening shadow
    const shade = Math.min(1, Math.max(Math.max(0, 1 - (r - 9) / 9), shadow * 0.9));
    LIGHT[c] = 1 - shade;
    const d = DAMP[c] = 1 - (DAMP[c] - lo) / (hi - lo);                                          // low ground is damp
    SUIT[c * 6] = 0.75 * LIGHT[c];
    SUIT[c * 6 + 1] = LIGHT[c] * Math.min(1, Math.max(0, (0.62 - d) / 0.3));
    SUIT[c * 6 + 2] = 0.5 + 0.1 * LIGHT[c];
    SUIT[c * 6 + 3] = (0.35 + 0.65 * LIGHT[c]) * Math.min(1, Math.max(0, (d - 0.42) / 0.3));
    SUIT[c * 6 + 4] = Math.min(1, shade * 1.25);
  }
}
function suit(s, c) {
  if (s < 5) return SUIT[c * 6 + s];
  let m = 0, v = 0;
  for (let i = 0; i < 6; i++) { const q = NB[c * 6 + i]; if (q >= 0 && species[q] && species[q] !== 6) m |= 1 << species[q]; }
  for (; m; m >>= 1) v += m & 1;
  return Math.min(1, 0.32 + 0.25 * v);
}

// the best score: kept if the browser lets us (a page without storage plays all the same)
const kept = k => { try { return +(localStorage.getItem(k) || 0) || 0; } catch { return 0; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* no storage here */ } };
const mown = new Uint8Array(n);       // plots that are fading because the player mowed them: the meadow's life leaves them alone
const S = { phase: 'load', t: 0, seeds: [0, 0, 0, 0, 0, 0], sel: 0, counts: [0, 0, 0, 0, 0, 0], score: 0, out: [0, 0, 0, 0, 0, 0], best: kept('my-b-best'), month: -1 };
const T = new Float64Array(6);        // 0 sim tick clock, 1 toast clock, 2 seed clock, 3 hud clock
let ctxRef = null, bfNext = [0, 0, 0, 0, 0];

// the veil over the scene (menu, end): gone, its buttons cannot be reached, not with the keyboard either
const veil = on => { const o = $('o'); o.className = on ? '' : 'off'; o.inert = !on; };
function toast(s) { $('toast').innerHTML = s; $('toast').style.opacity = 1; T[1] = 3.5; }
function newGame() {
  for (let c = 0; c < n; c++) garden.set(c, 0, 0);
  garden.paintAll(0);
  Object.assign(S, { paused: false, begun: false, phase: 'play', t: 0, seeds: [3, 3, 3, 3, 3, 1], sel: 0, score: 0, out: [0, 0, 0, 0, 0, 0], month: -1 });
  bfNext = [0, 0, 0, 0, 0]; mown.fill(0); T.fill(0); $('toast').style.opacity = 0;
  const c = ctxRef; c.homes.fill(0); c.GX[1] = 0; c.GX[2] = 0; c.NS[1] = 0; c.sense = 0; c.TI[c.MODE] = 0;
  orbit.reset(); orbit.locked = false; document.body.classList.remove('tour');
  c.canvas.focus();              // (not the button just pressed: Space would press it again)
  veil(false);
  tally(); hud(); overlay();
}
function tally() {
  const k = S.counts.fill(0);
  let total = 0, H = 0;
  for (let c = 0; c < n; c++) if (species[c] && goal[c] >= 0.5) { k[species[c] - 1]++; total++; }
  for (let s = 0; s < 6; s++) if (k[s]) { const p = k[s] / total; H -= p * Math.log(p); }
  S.total = total; S.even = total ? H / Math.log(6) : 0;
  S.score = Math.round(total * S.even);
}
// One step of the meadow's own life: a tenth of the plots, picked at random.
function live(night) {
  const season = S.t < 2 * MONTH_S ? 1.15 : S.t < 4 * MONTH_S ? 0.85 : 0.45;
  for (let k = 0; k < n / 10; k++) {
    const c = rnd(n), s = species[c] - 1;
    if (s < 0) { mown[c] = 0; continue; }
    if (mown[c]) continue;
    const su = suit(s, c);
    if (su < 0.3) { goal[c] -= 0.14; if (goal[c] <= 0) goal[c] = 0; continue; }
    goal[c] = Math.min(1, goal[c] + 0.1 * su);
    if (goal[c] < 0.6 || (s === 5) !== night && s === 5) continue;                 // (the moon-bell spreads only by night)
    if (Math.random() > 0.17 * SPREAD[s] * su * season * (s === 5 ? 4 : 1)) continue;
    const q = NB[c * 6 + rnd(6)];
    if (q < 0) continue;
    const t = species[q] - 1, sq = suit(s, q);
    if (t < 0) { if (sq >= 0.35) { garden.sow(q, s, 0.3); mown[q] = 0; } }
    else if (t !== s && !mown[q] && dens[q] > 0 && sq * VIGOR[s] > suit(t, q) * VIGOR[t] + 0.12) {
      goal[q] -= 0.3;
      if (goal[q] <= 0) { garden.set(q, s, 0.0); garden.sow(q, s, 0.3); mown[q] = 0; }
    }
  }
}
// Who has come: bees with the bloom, a butterfly kind with each species that holds 8 plots, dragonflies with four.
function visitors() {
  const c = ctxRef; let kinds = 0;
  c.GX[1] = Math.min(120, S.total * 0.6);
  for (let s = 0; s < 6; s++) {
    if (S.counts[s] >= 8) kinds++;
    if (S.counts[s] >= 8 && !S.out[s]) {
      S.out[s] = 1;
      const mine = []; for (let q = 0; q < n; q++) if (species[q] === s + 1) mine.push(q);
      const share = BF.indexOf(BF[s]) !== BF.lastIndexOf(BF[s]);      // two flowers share this butterfly's seven places: three each
      for (let k = 0; k < (share ? 3 : 4); k++) {
        const b = BF[s], i = 5 + b + 5 * (bfNext[b]++ % 7), at = mine[rnd(mine.length)], h = c.homes;
        h[i * 4] = CX[at]; h[i * 4 + 1] = CZ[at]; h[i * 4 + 2] = 6 + 4 * Math.random(); h[i * 4 + 3] = 1;
      }
      toast(`Butterflies have found the ${SPECIES[s]}s`);
    }
  }
  if (kinds >= 4 && !c.GX[2]) { c.GX[2] = 8; toast('Dragonflies hunt over the meadow'); }
  if (kinds >= 6 && !c.homes[3]) { for (let i = 0; i < 5; i++) c.homes[i * 4 + 3] = 1; toast('All six flowers thrive: butterflies circle the oak'); }
  S.kinds = kinds;
}
function hud() {
  const m = Math.min(MONTHS.length - 1, Math.floor(S.t / MONTH_S));
  $('top').innerHTML = `<span><i>${MONTHS[m]}</i></span><span>Bloom <i>${S.total || 0}</i> plots</span><span>Balance <i>${Math.round((S.even || 0) * 100)}%</i></span><span>Score <i>${S.score}</i></span>`;
  $('bar').firstChild.style.width = Math.min(100, S.t / YEAR_S * 100) + '%';
  const max = Math.max(12, ...S.counts);
  $('mix').innerHTML = '<h4>The meadow\'s mix</h4>' + SPECIES.map((nm, s) => `<div class="r"><b>${nm}</b><i style="width:${Math.round(S.counts[s] / max * 110)}px;background:${SP_CSS[s]}"></i><span>${S.counts[s]}</span></div>`).join('') +
    `<p><b style="color:${SP_CSS[S.sel]}">${SPECIES[S.sel]}</b> likes ${LIKES[S.sel]}. Bright plots suit it.</p>`;
  $('hand').innerHTML = SPECIES.map((nm, s) => `<div class="pk${s === S.sel ? ' sel' : ''}${S.seeds[s] ? '' : ' none'}" data-i="${s}"><div style="background:${SP_CSS[s]}"></div>${nm}<br><em>${S.seeds[s]}</em> <small>· ${s + 1}</small></div>`).join('');
}
// overlay: 0 = the plot under the mouse; then every plot: what grows there, or how well the chosen seed would do
function overlay() {
  let k = 1;
  const sel = S.sel, col = SP_RGB[sel], play = S.phase === 'play';
  for (let c = 0; c < n; c++) {
    if (species[c]) { const p = SP_RGB[species[c] - 1]; garden.hex(k++, c, 0, p[0], p[1], p[2], 0.05 + 0.15 * goal[c], 0.9); garden.hex(k++, c, 0.93, p[0] + 0.1, p[1] + 0.1, p[2] + 0.1, 0.35, 0.9); }
    else if (play) { const su = suit(sel, c); garden.hex(k++, c, 0.9, col[0] * 0.6 + 0.4, col[1] * 0.6 + 0.4, col[2] * 0.6 + 0.4, su < 0.35 ? 0.03 : 0.08 + 0.3 * su, 0.9); }
  }
  garden.ovCount[0] = k;
}
function sowAt(c) {
  if (S.phase !== 'play' || c < 0 || species[c] || S.seeds[S.sel] <= 0) return;
  garden.sow(c, S.sel, 0.6); S.seeds[S.sel]--; S.begun = true; mown[c] = 0;
  hud(); overlay();
}
function mowAt(c) { if (S.phase === 'play' && c >= 0 && species[c]) { garden.clear(c); mown[c] = species[c] ? 1 : 0; overlay(); } }
function endGame() {
  S.phase = 'end'; tally();
  const best = Math.max(S.best, S.score); keep('my-b-best', best);
  const rank = S.score >= 270 ? 'Meadow whisperer' : S.score >= 210 ? 'Master gardener' : S.score >= 150 ? 'Gardener' : 'Seedling';
  $('m').innerHTML = `<p>September. ${S.total} plots in bloom, ${S.counts.filter(v => v >= 8).length} of 6 flowers thriving, balance ${Math.round(S.even * 100)}%.</p><p style="font-size:30px">${S.score} points · ${rank}</p><p>${S.score > S.best ? 'A new best!' : 'Your best: ' + best}</p>`;
  S.best = best;
  $('menu').innerHTML = '<button id="again">Another year</button><button id="tour">Fly through this meadow</button>';
  $('again').onclick = newGame;
  $('tour').onclick = () => { veil(false); document.body.classList.add('tour'); ctxRef.TI[ctxRef.MODE] = 3; ctxRef.sense = 1; garden.ovCount[0] = 0; toast('click to come back'); };
  veil(true);
}

const rules = async () => ({
  name: 'rules', order: 96,
  update(ctx) {
    const h = garden.hover[0], dt = ctx.dt, O = garden.ov;          // the plot under the mouse: written here, a call would box the floats
    if ((S.phase === 'play' && h >= 0) || ctx.warm) {             // (the warm-up passes here too: the menu's first frame clears it)
      const col = SP_RGB[S.sel], c = h < 0 ? 0 : h, taken = species[c] !== 0, a = taken ? 0.6 : 0.5 + 0.12 * Math.sin(ctx.time * 5);
      O[0] = CX[c]; O[1] = CZ[c]; O[2] = garden.size * 0.96; O[3] = taken ? 0.8 : 0;
      O[4] = taken ? a : col[0] * a; O[5] = taken ? a : col[1] * a; O[6] = taken ? a : col[2] * a; O[7] = a;
    } else { O[4] = 0; O[5] = 0; O[6] = 0; O[7] = 0; }
    if (ctx.warm || ctx.hold) return;
    if (T[1] > 0) { T[1] -= dt; if (T[1] <= 0) $('toast').style.opacity = 0; }
    if (S.phase !== 'play' || S.paused || !S.begun) return;        // the year begins with the first plot sown
    S.t += dt;
    let night = false;
    for (const t0 of NIGHTS) if (S.t >= t0 && S.t < t0 + 8) night = true;
    if (ctx.NS[1] !== (night ? 1 : 0)) { ctx.NS[1] = night ? 1 : 0; ctx.sense = night ? 1 : 0; if (night) toast('Night: the moon-bells spread'); }
    T[0] += dt; T[2] += dt; T[3] += dt;
    if (T[0] >= 0.2) { T[0] = 0; live(night); }
    if (T[2] >= 9) {                               // pollination: a species in bloom gives a seed now and then
      T[2] = 0; tally();
      for (let s = 0; s < 6; s++) if (S.counts[s] >= 4 && S.seeds[s] < 5) S.seeds[s]++;
      for (let s = 0; s < 6; s++) if (!S.counts[s] && !S.seeds[s] && S.t > 30) S.seeds[s] = 1;      // (never stuck without a species)
    }
    if (T[3] >= 0.5) {
      T[3] = 0; tally(); visitors();
      const m = Math.floor(S.t / MONTH_S);
      if (m !== S.month && m < MONTHS.length) { S.month = m; toast(m === 0 ? 'April: sow your first plots' : MONTHS[m] + (m === 2 ? ': summer, the meadow spreads more slowly' : m === 4 ? ': autumn is coming' : '')); }
      hud(); overlay();
      if (S.t >= YEAR_S) endGame();
    }
  },
});

function ready(ctx) {
  ctxRef = ctx;
  ctx.GX[0] = 2.5;
  survey(ctx);
  garden.paintAll(0);
  garden.listen(ctx.canvas); orbit.listen(ctx.canvas);
  ctx.canvas.addEventListener('click', e => { if (S.phase === 'end' && ctx.TI[ctx.MODE] === 3) { ctx.TI[ctx.MODE] = 0; veil(true); document.body.classList.remove('tour'); return; } sowAt(garden.pickAt(e)); });
  $('hand').addEventListener('click', e => { const p = e.target.closest('.pk'); if (p) { S.sel = +p.dataset.i; hud(); overlay(); } });
  addEventListener('keydown', e => {
    if (/^Digit[1-6]$/.test(e.code)) { S.sel = +e.code.slice(5) - 1; hud(); overlay(); }
    if (e.code === 'KeyX' && !e.repeat) mowAt(garden.pickNow());
    if (e.code === 'Space' && S.phase === 'play' && !e.repeat) { S.paused = !S.paused; toast(S.paused ? 'Paused: look around, sow, mow. Space to go on' : 'On it goes'); if (S.paused) T[1] = 1e9; e.preventDefault(); }
    if (e.code === 'KeyV') ctx.sense = ctx.sense > 0.5 ? 0 : 1;
  });
  S.phase = 'menu';
  $('m').innerHTML = `<p>A year in a meadow, in four minutes. <b style="display:inline;font-size:inherit">Sow a few plots</b>; the flowers spread by themselves, each where the ground suits it, and push each other out.</p>
    <p>Keep all six in balance until September. Your score is the plots in bloom times how even the mix is; butterflies come to every flower that holds eight plots.</p>
    <p><kbd>1</kbd>–<kbd>6</kbd> choose a seed · <kbd>click</kbd> to sow · <kbd>X</kbd> mow a plot · <kbd>Space</kbd> pause the year · <kbd>WASD</kbd> move · <kbd>wheel</kbd> zoom · <kbd>Q</kbd> <kbd>E</kbd> turn</p>
    <p style="opacity:.8">The year begins when you sow your first plot. Blooming flowers give new seeds. Bright plots on the ground show where the chosen seed will thrive.</p>`;
  $('menu').innerHTML = '<button id="go">Begin</button>';
  $('go').onclick = newGame;
  window.GAME = { S, garden, orbit, sowAt, mowAt, newGame, endGame, suit, live, tally };
}

start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio, garden.module, garden.overlayModule, rules],
  { name: 'meadowyear-b', control: orbit.control, terrain: garden.terrain, ready });
