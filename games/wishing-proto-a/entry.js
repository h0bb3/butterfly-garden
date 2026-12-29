// WISHING MEADOW, prototype A: sow wildflower plots on a hexagonal board around the oak; visitors have wishes
// (a drift of foxgloves, poppies beside cornflowers ...) and move in when one comes true. Five days, a score.
import { start } from '../meadowkit/engine.js';
import { makeGarden, SPECIES, SP_RGB, SP_CSS } from '../meadowkit/garden.js';
import { makeOrbit } from '../meadowkit/orbit.js';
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
const garden = makeGarden({ size: 5.5, rMin: 9, rMax: 50 });
const orbit = makeOrbit({ x: 0, z: 10, dist: 40, yaw: 0.5 });
const { n, NB, CX, CZ, species } = garden;
const DAYS = 5, BASE_SEEDS = 6;
const rnd = k => Math.floor(Math.random() * k);
const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = rnd(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };

// ---- wishes: each returns [have, need, plot it is about] for the board as it is ----
const sp = c => species[c] - 1;
function drifts(s) {            // -> [size, a plot of it] of the largest drift of species s
  const seen = new Uint8Array(n); let best = [0, -1];
  for (let c = 0; c < n; c++) if (!seen[c] && sp(c) === s) {
    const st = [c]; seen[c] = 1; let k = 0;
    while (st.length) { const a = st.pop(); k++; for (let i = 0; i < 6; i++) { const b = NB[a * 6 + i]; if (b >= 0 && !seen[b] && sp(b) === s) { seen[b] = 1; st.push(b); } } }
    if (k > best[0]) best = [k, c];
  }
  return best;
}
const W = {
  drift: (s, k) => ({ text: `a drift of ${k} ${SPECIES[s]} plots, touching`, sp: [s], test: () => { const d = drifts(s); return [d[0], k, d[1]]; } }),
  beside: (a, b, k) => ({ text: `${k} ${SPECIES[a]} plots, each beside ${SPECIES[b]}s`, sp: [a, b], test: () => {
    let h = 0, at = -1;
    for (let c = 0; c < n; c++) if (sp(c) === a) for (let i = 0; i < 6; i++) { const q = NB[c * 6 + i]; if (q >= 0 && sp(q) === b) { h++; at = c; break; } }
    return [h, k, at];
  } }),
  rainbow: k => ({ text: `one plot with ${k} different flowers around it`, sp: [], test: () => {
    let best = 0, at = -1;
    for (let c = 0; c < n; c++) if (species[c]) { let m = 0; for (let i = 0; i < 6; i++) { const q = NB[c * 6 + i]; if (q >= 0 && species[q] && species[q] !== species[c]) m |= 1 << species[q]; }
      let v = 0; for (; m; m >>= 1) v += m & 1; if (v > best) { best = v; at = c; } }
    return [best, k, at];
  } }),
  zone: (s, zone, k) => ({ zone, text: `${k} ${SPECIES[s]} plots ${zone === 'oak' ? 'in the shade of the oak' : 'at the far edge of the meadow'}`, sp: [s], test: () => {
    let h = 0, at = -1;
    for (let c = 0; c < n; c++) if (sp(c) === s) { const r = Math.hypot(CX[c], CZ[c]); if (zone === 'oak' ? r < 17 : r > 40) { h++; at = c; } }
    return [h, k, at];
  } }),
  all: k => ({ text: `${k} different flowers growing in the meadow`, sp: [], test: () => { let m = 0, at = -1; for (let c = 0; c < n; c++) if (species[c]) { m |= 1 << species[c]; at = c; } let v = 0; for (; m; m >>= 1) v += m & 1; return [v, k, at]; } }),
};
// visitors: bf = butterfly species of the meadow (0 monarch, 1 morpho, 2 swallowtail, 3 brimstone, 4 peacock)
const pick = (...a) => a[rnd(a.length)];
const VISITORS = [
  { name: 'Bumblebees', icon: '🐝', wish: () => W.drift(4, 3), bees: 35, pts: 20 },
  { name: 'Honeybees', icon: '🐝', wish: () => W.drift(pick(2, 3), 4), bees: 35, pts: 25 },
  { name: 'Hoverflies', icon: '🪰', wish: () => W.beside(2, 3, 2), bees: 30, pts: 15 },
  { name: 'Peacock butterflies', icon: '🦋', wish: () => W.beside(0, 1, 3), bf: 4, pts: 25 },
  { name: 'Brimstones', icon: '🦋', wish: () => W.drift(3, 3), bf: 3, pts: 20 },
  { name: 'Swallowtails', icon: '🦋', wish: () => W.rainbow(3), bf: 2, pts: 25 },
  { name: 'Monarchs', icon: '🦋', wish: () => W.drift(0, 4), bf: 0, pts: 25 },
  { name: 'Moon morphos', icon: '🦋', wish: () => W.zone(5, 'oak', 2), bf: 1, pts: 30 },
  { name: 'Dragonflies', icon: '🪲', wish: () => W.zone(1, 'edge', 3), dragons: 8, pts: 20 },
  { name: 'Orange tips', icon: '🦋', wish: () => W.beside(4, 2, 2), bf: 3, pts: 20 },
  { name: 'Painted ladies', icon: '🦋', wish: () => W.all(5), bf: 0, pts: 25 },
  { name: 'Blue morphos', icon: '🦋', wish: () => W.drift(1, 4), bf: 1, pts: 25 },
];
const BAG = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5];

const S = { phase: 'load', day: 1, seeds: 0, score: 0, hand: [], sel: 0, bag: [], deck: [], open: [], residents: 0, planted: 0, best: +(localStorage.getItem('wm-a-best') || 0) };
const T = new Float64Array(4);        // 0 night clock, 1 toast clock
let ctxRef = null, bfNext = [0, 0, 0, 0, 0];

// A seed packet: often one that an open wish asks for, else the next from a shuffled bag.
function draw() {
  const want = (S.open || []).flatMap(o => o ? o.w.sp : []);
  if (want.length && Math.random() < 0.5) return want[rnd(want.length)];
  if (!S.bag.length) S.bag = shuffle(BAG.slice());
  return S.bag.pop();
}
function nextWish() {
  const v = S.deck.pop();
  if (!v) return null;
  return { v, w: v.wish(), have: 0, need: 1, done: false };
}
function newGame() {
  for (let c = 0; c < n; c++) garden.set(c, 0, 0);
  garden.paintAll(0);
  Object.assign(S, { phase: 'play', day: 1, seeds: BASE_SEEDS, score: 0, sel: 0, bag: [], residents: 0, planted: 0 });
  S.deck = shuffle(VISITORS.slice());
  S.open = [nextWish(), nextWish(), nextWish()];
  S.hand = [draw(), draw(), draw()];
  bfNext = [0, 0, 0, 0, 0];
  const c = ctxRef; c.homes.fill(0); c.GX[1] = 0; c.GX[2] = 0; c.NS[1] = 0; c.sense = 0; c.TI[c.MODE] = 0;
  orbit.reset(); orbit.locked = false; document.body.classList.remove('tour');
  $('o').className = 'off';
  check(); hud(); overlay();
}
function toast(s) { $('toast').innerHTML = s; $('toast').style.opacity = 1; T[1] = 3.2; }
function arrive(o, at) {
  const c = ctxRef, v = o.v;
  if (v.bees) c.GX[1] = Math.min(120, c.GX[1] + v.bees);
  if (v.dragons) c.GX[2] = 8;
  if (v.bf != null) for (let k = 0; k < 3; k++) {            // three of its kind come to live at the plot that did it
    const i = 5 + v.bf + 5 * (bfNext[v.bf]++ % 7), h = c.homes, a = Math.random() * 6.28;
    h[i * 4] = CX[at] + Math.cos(a) * 3; h[i * 4 + 1] = CZ[at] + Math.sin(a) * 3; h[i * 4 + 2] = 5 + 3 * Math.random(); h[i * 4 + 3] = 1;
  }
  S.residents++; S.score += v.pts;
  if (S.residents === 6) for (let i = 0; i < 5; i++) c.homes[i * 4 + 3] = 1;     // the oak's own circle of butterflies
  toast(`${v.icon} ${v.name} have moved in <small>+${v.pts}</small>`);
}
function check() {
  let again = true;
  while (again) {
    again = false;
    for (let i = 0; i < S.open.length; i++) {
      const o = S.open[i];
      if (!o) continue;
      const [have, need, at] = o.w.test();
      o.have = Math.min(have, need); o.need = need;
      if (have >= need) { arrive(o, at); S.open[i] = nextWish(); again = true; }
    }
  }
}
function sowAt(c) {
  if (S.phase !== 'play' || c < 0 || species[c] || S.seeds <= 0) return;
  const s = S.hand[S.sel];
  garden.sow(c, s);
  let pts = 1;
  for (let i = 0; i < 6; i++) { const q = NB[c * 6 + i]; if (q >= 0 && sp(q) === s) pts++; }
  S.score += pts; S.planted++; S.seeds--;
  S.hand[S.sel] = draw();
  check();
  if (S.seeds <= 0) { S.phase = 'night'; T[0] = 0; ctxRef.NS[1] = 1; ctxRef.sense = 1; }
  hud(); overlay();
}
function hud() {
  $('top').innerHTML = `<span>Day <i>${Math.min(S.day, DAYS)}</i> of ${DAYS}</span><span>Seeds today <i>${S.seeds}</i></span><span>Visitors <i>${S.residents}</i></span><span>Score <i>${S.score}</i></span>`;
  $('wishes').innerHTML = S.open.filter(Boolean).map(o => `<div class="wish"><em>${o.have} / ${o.need}</em><u>${o.v.icon} ${o.v.name}</u><small>wish for ${o.w.text}</small></div>`).join('') || '<div class="wish done">Every wish has come true.</div>';
  $('hand').innerHTML = S.hand.map((s, i) => `<div class="pk${i === S.sel ? ' sel' : ''}" data-i="${i}"><div style="background:${SP_CSS[s]}"></div>${SPECIES[s]}<br><small>${i + 1}</small></div>`).join('');
}
// overlay: 0 = the plot under the mouse, then the board
function overlay() {
  let k = 1;
  const oak = S.open.some(o => o && o.w.zone === 'oak'), edge = S.open.some(o => o && o.w.zone === 'edge');
  for (let c = 0; c < n; c++) {
    if (species[c]) { const col = SP_RGB[species[c] - 1]; garden.hex(k++, c, 0.94, col[0] + 0.15, col[1] + 0.15, col[2] + 0.15, 0.6); garden.hex(k++, c, 0, col[0], col[1], col[2], 0.1, 0.93); }
    else {
      const r = Math.hypot(CX[c], CZ[c]), hint = (oak && r < 17) || (edge && r > 40);        // where an open wish wants its flowers
      if (hint) garden.hex(k++, c, 0.94, 1, 0.82, 0.4, S.phase === 'play' ? 0.5 : 0); else garden.hex(k++, c, 0.97, 1, 0.95, 0.8, S.phase === 'play' ? 0.16 : 0);
    }
  }
  garden.ovCount[0] = k;
}
function endGame() {
  S.phase = 'end';
  const best = Math.max(S.best, S.score); localStorage.setItem('wm-a-best', best);
  const rank = S.score >= 330 ? 'Meadow whisperer' : S.score >= 240 ? 'Master gardener' : S.score >= 150 ? 'Gardener' : 'Seedling';
  $('m').innerHTML = `<p>Five days on, <i>${S.residents}</i> of 12 visitors live in your meadow, among ${S.planted} plots of flowers.</p><p style="font-size:30px">${S.score} points · ${rank}</p><p>${S.score > S.best ? 'A new best!' : 'Your best: ' + best}</p>`;
  S.best = best;
  $('menu').innerHTML = '<button id="again">Sow another meadow</button><button id="tour">Fly through this one</button>';
  $('again').onclick = newGame;
  $('tour').onclick = () => { $('o').className = 'off'; document.body.classList.add('tour'); ctxRef.TI[ctxRef.MODE] = 3; ctxRef.sense = 1; garden.ovCount[0] = 0; toast('click to come back'); };
  $('o').className = ''; overlay();
}

const rules = async ctx => ({
  name: 'rules', order: 96,
  update(ctx) {
    if (ctx.warm) return;
    const h = garden.hover[0];
    if (S.phase === 'play' && h >= 0) {
      const col = SP_RGB[S.hand[S.sel]];
      if (species[h]) garden.hex(0, h, 0.86, 1, 1, 1, 0.5); else garden.hex(0, h, 0, col[0], col[1], col[2], 0.45 + 0.12 * Math.sin(ctx.time * 5));
    } else garden.hex(0, 0, 0, 0, 0, 0, 0);
    if (T[1] > 0) { T[1] -= ctx.dt; if (T[1] <= 0) $('toast').style.opacity = 0; }
    if (S.phase === 'night') {
      const t0 = T[0]; T[0] += ctx.dt;
      if (t0 < 3.2 && T[0] >= 3.2) {
        let m = 0; for (let c = 0; c < n; c++) if (sp(c) === 5) m++;
        if (m) { S.score += 3 * m; toast(`🌙 ${m} moon-bell plot${m > 1 ? 's' : ''} glow${m > 1 ? '' : 's'} <small>+${3 * m}</small>`); } else toast('🌙 night falls');
        hud();
      }
      if (t0 < 7 && T[0] >= 7) { ctx.NS[1] = 0; ctx.sense = 0; }
      if (T[0] >= 9) {
        S.day++;
        if (S.day > DAYS) endGame();
        else { S.phase = 'play'; S.seeds = BASE_SEEDS + S.residents; toast(`Day ${S.day}: ${BASE_SEEDS} seeds${S.residents ? ' + ' + S.residents + ' from your visitors' : ''}`); hud(); overlay(); }
      }
    }
  },
});

function ready(ctx) {
  ctxRef = ctx;
  ctx.GX[0] = 2.5;
  garden.paintAll(0);
  garden.listen(ctx.canvas); orbit.listen(ctx.canvas);
  ctx.canvas.addEventListener('click', e => { if (S.phase === 'end' && ctx.TI[ctx.MODE] === 3) { ctx.TI[ctx.MODE] = 0; $('o').className = ''; document.body.classList.remove('tour'); return; } sowAt(garden.pickAt(e)); });
  $('hand').addEventListener('click', e => { const p = e.target.closest('.pk'); if (p) { S.sel = +p.dataset.i; hud(); } });
  addEventListener('keydown', e => {
    if (e.code === 'Digit1' || e.code === 'Digit2' || e.code === 'Digit3') { S.sel = +e.code.slice(5) - 1; hud(); }
    if (e.code === 'KeyN' && S.phase === 'play') { ctx.NS[1] = ctx.NS[1] > 0.5 ? 0 : 1; ctx.sense = ctx.NS[1]; }
    if (e.code === 'KeyV') ctx.sense = ctx.sense > 0.5 ? 0 : 1;
  });
  S.phase = 'menu';
  $('m').innerHTML = `<p>The meadow is green and quiet. <b style="display:inline;font-size:inherit">Sow wildflowers</b> and it fills with life: every visitor has a wish, and moves in when it comes true.</p>
    <p>Each morning brings ${BASE_SEEDS} seeds, and one more for every visitor that lives here. After five days the meadow is scored.</p>
    <p><kbd>1</kbd> <kbd>2</kbd> <kbd>3</kbd> choose a seed packet · <kbd>click</kbd> a plot to sow · <kbd>WASD</kbd> move · <kbd>wheel</kbd> zoom · <kbd>Q</kbd> <kbd>E</kbd> turn</p>
    <p style="opacity:.8">Plots score 1, plus 1 for every neighbour of the same flower. Moon-bells score 3 every night. Golden plots are where an open wish wants its flowers.</p>`;
  $('menu').innerHTML = '<button id="go">Begin</button>';
  $('go').onclick = newGame;
  window.GAME = { S, garden, orbit, sowAt, newGame, endGame, check, hud,
    wishes(names) { S.open = names.map(nm => { const v = VISITORS.find(x => x.name === nm); return { v, w: v.wish(), have: 0, need: 1 }; }); S.deck = S.deck.filter(v => !names.includes(v.name)); check(); hud(); } };
}

start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio, garden.module, rules],
  { name: 'wishing-a', control: orbit.control, terrain: garden.terrain, ready });
