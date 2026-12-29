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
    for (let c = 0; c < n; c++) if (species[c]) { let m = 0; for (let i = 0; i < 6; i++) { const q = NB[c * 6 + i]; if (q >= 0 && species[q]) m |= 1 << species[q]; }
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
// icons, drawn here (an emoji font is not everywhere)
const svg = s => `<svg viewBox="0 0 24 24" width="20" height="20" style="vertical-align:-4px;margin-right:6px">${s}</svg>`;
const BF_CSS = ['#f08a2c', '#4aa8ff', '#f4dc55', '#e6f08c', '#c9553a'];
const ICON = {
  bf: k => svg(`<path d="M12 12C8 1 0 4 3 11c1 3 5 3 9 1-4 2-8 4-6 8 2 3 5-2 6-8zm0 0c4-11 12-8 9-1-1 3-5 3-9 1 4 2 8 4 6 8-2 3-5-2-6-8z" fill="${BF_CSS[k]}"/><path d="M12 6v13" stroke="#201a10" stroke-width="1.4"/>`),
  bee: svg('<ellipse cx="8.5" cy="7.5" rx="4.5" ry="2.6" fill="#fff9"/><ellipse cx="15.5" cy="7.5" rx="4.5" ry="2.6" fill="#fff9"/><ellipse cx="12" cy="14" rx="7.5" ry="5.2" fill="#f2c230"/><path d="M8.5 9.6v8.8M12 8.8v10.4M15.5 9.6v8.8" stroke="#2a2110" stroke-width="1.7"/>'),
  dragon: svg('<path d="M12 3v18" stroke="#57d6c8" stroke-width="2.2" stroke-linecap="round"/><path d="M12 8C7 4 2 5 2 7s6 3 10 1c4 2 10 1 10-1s-5-3-10 1zm0 3c-4-2-8-1-8 1s5 2 8-1c3 3 8 3 8 1s-4-3-8-1z" fill="#bfeee8c0"/>'),
};
const icon = v => v.bf != null ? ICON.bf(v.bf) : v.dragons ? ICON.dragon : ICON.bee;
const dot = s => `<b style="display:inline-block;width:10px;height:10px;border-radius:50%;background:${SP_CSS[s]};margin:0 3px 0 1px"></b>`;
// visitors: bf = butterfly species of the meadow (0 monarch, 1 morpho, 2 swallowtail, 3 brimstone, 4 peacock)
const pick = (...a) => a[rnd(a.length)];
const VISITORS = [
  { name: 'Bumblebees', wish: () => W.drift(4, 3), bees: 35, pts: 20 },
  { name: 'Honeybees', wish: () => W.drift(pick(2, 3), 4), bees: 35, pts: 25 },
  { name: 'Hoverflies', wish: () => W.beside(2, 3, 2), bees: 30, pts: 15 },
  { name: 'Peacock butterflies', wish: () => W.beside(0, 1, 3), bf: 4, pts: 25 },
  { name: 'Brimstones', wish: () => W.drift(3, 3), bf: 3, pts: 20 },
  { name: 'Swallowtails', wish: () => W.rainbow(3), bf: 2, pts: 25 },
  { name: 'Monarchs', wish: () => W.drift(0, 4), bf: 0, pts: 25 },
  { name: 'Moon morphos', wish: () => W.zone(5, 'oak', 2), bf: 1, pts: 30 },
  { name: 'Dragonflies', wish: () => W.zone(1, 'edge', 3), dragons: 8, pts: 20 },
  { name: 'Orange tips', wish: () => W.beside(4, 2, 2), bf: 3, pts: 20 },
  { name: 'Painted ladies', wish: () => W.all(5), bf: 0, pts: 25 },
  { name: 'Blue morphos', wish: () => W.drift(1, 4), bf: 1, pts: 25 },
];
const BAG = [0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 5, 5];

// the best score: kept if the browser lets us (a page without storage plays all the same)
const kept = k => { try { return +(localStorage.getItem(k) || 0) || 0; } catch { return 0; } };
const keep = (k, v) => { try { localStorage.setItem(k, v); } catch { /* no storage here */ } };
const S = { phase: 'load', day: 1, seeds: 0, score: 0, hand: [], sel: 0, bag: [], deck: [], open: [], residents: 0, planted: 0, best: kept('wm-a-best') };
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
  c.canvas.focus();              // (not the button just pressed: Enter or Space would press it again)
  veil(false);
  check(); hud(); overlay();
}
// the veil over the scene (menu, end): gone, its buttons cannot be reached, not with the keyboard either
const veil = on => { const o = $('o'); o.className = on ? '' : 'off'; o.inert = !on; };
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
  toast(`${icon(v)}${v.name} have moved in <small>+${v.pts}</small>`);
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
  if (S.phase === 'play' && c >= 0 && species[c]) toast(`${SPECIES[species[c] - 1]} already grows there: pick an empty plot`);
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
  $('top').innerHTML = `<span>Day <i>${Math.min(S.day, DAYS)}</i> of ${DAYS}</span><span>${S.phase === 'night' ? 'Night <small>(click to hurry the dawn)</small>' : 'Seeds today <i>' + S.seeds + '</i>'}</span><span>Visitors <i>${S.residents}</i></span><span>Score <i>${S.score}</i></span>`;
  $('wishes').innerHTML = S.open.filter(Boolean).map(o => `<div class="wish"><em>${o.have} / ${o.need}</em><u>${icon(o.v)}${o.v.name}</u><small>${o.w.sp.map(dot).join('')} wish for ${o.w.text}</small></div>`).join('') || '<div class="wish done">Every wish has come true.</div>';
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
  const best = Math.max(S.best, S.score); keep('wm-a-best', best);
  const rank = S.score >= 400 ? 'Meadow whisperer' : S.score >= 260 ? 'Master gardener' : S.score >= 150 ? 'Gardener' : 'Seedling';
  $('m').innerHTML = `<p>Five days on, <i>${S.residents}</i> of 12 visitors live in your meadow, among ${S.planted} plots of flowers.</p><p style="font-size:30px">${S.score} points · ${rank}</p><p>${S.score > S.best ? 'A new best!' : 'Your best: ' + best}</p>`;
  S.best = best;
  $('menu').innerHTML = '<button id="again">Sow another meadow</button><button id="tour">Fly through this one</button>';
  $('again').onclick = newGame;
  $('tour').onclick = () => { veil(false); document.body.classList.add('tour'); ctxRef.TI[ctxRef.MODE] = 3; ctxRef.sense = 1; garden.ovCount[0] = 0; toast('click to come back'); };
  veil(true); overlay();
}

const rules = async ctx => ({
  name: 'rules', order: 96,
  update(ctx) {
    const h = garden.hover[0], O = garden.ov;          // the plot under the mouse: written here, a call would box the floats
    if ((S.phase === 'play' && h >= 0) || ctx.warm) {             // (the warm-up passes here too: the menu's first frame clears it)
      const col = SP_RGB[S.hand[S.sel] || 0], c = h < 0 ? 0 : h, taken = species[c] !== 0, a = taken ? 0.5 : 0.45 + 0.12 * Math.sin(ctx.time * 5);
      O[0] = CX[c]; O[1] = CZ[c]; O[2] = garden.size * 0.96; O[3] = taken ? 0.86 : 0;
      O[4] = taken ? a : col[0] * a; O[5] = taken ? a : col[1] * a; O[6] = taken ? a : col[2] * a; O[7] = a;
    } else { O[4] = 0; O[5] = 0; O[6] = 0; O[7] = 0; }
    if (ctx.warm || ctx.hold) return;
    if (T[1] > 0) { T[1] -= ctx.dt; if (T[1] <= 0) $('toast').style.opacity = 0; }
    if (S.phase === 'night') {
      const t0 = T[0]; T[0] += ctx.dt;
      if (t0 < 3.2 && T[0] >= 3.2) {
        let m = 0; for (let c = 0; c < n; c++) if (sp(c) === 5) m++;
        if (m) { S.score += 3 * m; toast(`Night: ${m} moon-bell plot${m > 1 ? 's' : ''} glow${m > 1 ? '' : 's'} <small>+${3 * m}</small>`); } else toast('Night falls over the meadow');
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
  ctx.canvas.addEventListener('click', e => { if (S.phase === 'end' && ctx.TI[ctx.MODE] === 3) { ctx.TI[ctx.MODE] = 0; veil(true); document.body.classList.remove('tour'); return; } if (S.phase === 'night' && T[0] > 0.5 && T[0] < 3.2) T[0] = 3.19; else if (S.phase === 'night' && T[0] > 3.5 && T[0] < 8.9) { T[0] = 8.9; ctx.NS[1] = 0; ctx.sense = 0; } else sowAt(garden.pickAt(e)); });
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

start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio, garden.module, garden.overlayModule, rules],
  { name: 'wishing-a', control: orbit.control, terrain: garden.terrain, ready });
