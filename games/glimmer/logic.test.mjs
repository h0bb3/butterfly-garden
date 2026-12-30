// node games/glimmer/logic.test.mjs : the tongues of 3000 nights. The examples of every pair single out its rule, no answer
// is longer than twelve flashes or the call itself, no two lonely fireflies of a kind call alike, and a violet call shows
// which of the two tongues comes first.
import fs from 'fs';
const src = fs.readFileSync('games/glimmer/main.js', 'utf8');
const a = src.indexOf('const Q = new URLSearchParams'), b = src.indexOf('const game = {');
const body = src.slice(a, b);
const { rng } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync('games/glimmer/kit.js', 'utf8').match(/export function rng[\s\S]*?\n}/)[0]));
let bad = 0, maxLen = 0, soft = 0, open = 0, sorted = 0, ownOpen = 0, askOpen = 0, two = 0; const hist = {}, own5 = [0, 0, 0, 0, 0, 0];
for (let seed = 1; seed <= 6000; seed++) {
  const night = seed > 3000 ? 2 : 0;                 // the second half as third nights: the green ones have a tongue too, the old one its own
  const f = new Function('location', 'rng', 'ROCKS', 'el', 'show', 'text', 'html', 'clock', 'tone', 'performance', 'document', 'hush', 'hum',
    body + '; NIGHT[0] = ' + night + '; reset({ heightAt: () => 0 }); return { RULE, EX, CB, CL, ROLE, SPC, PLACES, rule, R2, NP, CALLER, LONELY, RULE_TEXT, elderCall, GS, newCall, reset, NIGHT, PREV, CAND, NC, OWN, apart, mutter, LOG, alike };');
  const g = f({ search: '?seed=' + seed }, rng, [], () => ({ style: {} }), () => {}, () => {}, () => {}, () => '', () => {}, { now: () => 0 }, {}, () => {}, () => {});
  const ans = (k, bits, len) => { g.rule(k, bits, len); return g.R2[0] + ':' + g.R2[1]; };
  hist[g.RULE[1] + ',' + g.RULE[2]] = (hist[g.RULE[1] + ',' + g.RULE[2]] || 0) + 1;
  for (let i = 0; i < g.NP; i++) {
    const sp = g.SPC[i];
    if (g.ROLE[i] === g.CALLER) {
      // which plain rules (and which pairs of them) explain all three examples?
      const fits = [];
      for (let o = 0; o < 8; o++) { let ok = true; for (let k = 0; k < 3; k++) if (ans(o, g.EX[i * 6 + k * 2], g.EX[i * 6 + k * 2 + 1]) !== ans(g.RULE[sp], g.EX[i * 6 + k * 2], g.EX[i * 6 + k * 2 + 1])) ok = false; if (ok) fits.push(o); }
      const plain = g.RULE[sp] < 10;
      // no other two tongues in a row explain a violet pair either, unless they are the same tongue in other words
      if (!plain) for (let x = 1; x < 8; x++) for (let y = 1; y < 8; y++) {
        const o = 10 + x * 8 + y;
        if (x === y || o === g.RULE[sp]) continue;
        let ok = true, twin = true;
        for (let k = 0; k < 3; k++) if (ans(o, g.EX[i * 6 + k * 2], g.EX[i * 6 + k * 2 + 1]) !== ans(g.RULE[sp], g.EX[i * 6 + k * 2], g.EX[i * 6 + k * 2 + 1])) ok = false;
        if (ok) { for (let len = 3; len <= 5 && twin; len++) for (let b = 0; b < 1 << len; b++) if (ans(o, b, len) !== ans(g.RULE[sp], b, len)) { twin = false; break; } }
        if (ok && !twin) { open++; if (open < 6) console.log('seed', seed, 'violet', g.RULE[sp], 'examples also fit', o); }
      }
      // the two examples of four flashes are mixed calls (short and long both ways), so that "backwards" is not "the longs first"
      for (let k = 1; k < 3; k++) { const b = g.EX[i * 6 + k * 2]; let up = 0, down = 0; for (let j = 1; j < 4; j++) { const p = (b >> (j - 1)) & 1, q = (b >> j) & 1; if (p < q) up = 1; if (p > q) down = 1; } if (!(up && down)) { sorted++; if (sorted < 6) console.log('seed', seed, 'species', sp, 'an example that is sorted', b.toString(2)); } }
      if (plain && (fits.length !== 1 || fits[0] !== g.RULE[sp])) { bad++; if (bad < 8) console.log('seed', seed, 'species', sp, 'rule', g.RULE[sp], 'also explained by', fits); }
      if (!plain && fits.length) { bad++; if (bad < 8) console.log('seed', seed, 'violet', g.RULE[sp], 'is the same as plain', fits); }
      for (let k = 0; k < 3; k++) { g.rule(g.RULE[sp], g.EX[i * 6 + k * 2], g.EX[i * 6 + k * 2 + 1]); maxLen = Math.max(maxLen, g.R2[1]); if (g.R2[1] < 1) { bad++; console.log('empty answer', seed); } }
    }
    if (g.ROLE[i] === g.LONELY) {
      if (sp === 3) { const k = g.RULE[3] - 10, sw = 10 + (k & 7) * 8 + (k >> 3); if (ans(g.RULE[3], g.CB[i], g.CL[i]) === ans(sw, g.CB[i], g.CL[i])) { bad++; if (bad < 8) console.log('seed', seed, 'a violet call that both orders answer alike'); } }
      g.rule(g.RULE[sp], g.CB[i], g.CL[i]); maxLen = Math.max(maxLen, g.R2[1]);
      if (g.R2[1] > 12 || g.R2[1] < 1) { bad++; console.log('answer length', g.R2[1], 'seed', seed); }
      if (g.R2[0] === g.CB[i] && g.R2[1] === g.CL[i] && sp > 0) { bad++; if (bad < 8) console.log('seed', seed, 'the answer is the call itself, species', sp, g.RULE[sp]); }
      for (let k = 0; k < i; k++) if (g.ROLE[k] === g.LONELY && g.SPC[k] === sp && g.CB[k] === g.CB[i] && g.CL[k] === g.CL[i]) { bad++; if (bad < 8) console.log('seed', seed, 'two lonely with the same call'); }
    }
  }
  // the old one's own tongue: the violet one turned round; from the third night any two of the three plain tongues in a row, but
  // not the violet one, no plain tongue in other words, and not the same in the other order
  {
    const k = g.RULE[3] - 10, own = g.RULE[4] - 10, x = own >> 3, y = own & 7, plainT = [g.RULE[1], g.RULE[2]].concat(night ? [g.RULE[0]] : []);
    if (!night && g.RULE[4] !== 10 + (k & 7) * 8 + (k >> 3)) { bad++; if (bad < 8) console.log('seed', seed, 'the old one\'s own tongue is not the violet one turned round', g.RULE[3], g.RULE[4]); }
    if (g.RULE[4] === g.RULE[3] || x === y || !plainT.includes(x) || !plainT.includes(y)) { bad++; if (bad < 8) console.log('seed', seed, 'the old one\'s own tongue is not two of tonight\'s in a row', g.RULE[4], plainT); }
    for (let o = 0; o < 8; o++) if (g.alike(g.RULE[4], o)) { bad++; if (bad < 8) console.log('seed', seed, 'the old one\'s own tongue is the plain tongue', o); }
    if (g.alike(g.RULE[4], g.RULE[3])) { bad++; if (bad < 8) console.log('seed', seed, 'the old one\'s own tongue is the violet one in other words'); }
    if (night) own5[g.CAND.indexOf(g.RULE[4])]++;
    // what it mutters tells its tongue from every other it could be; so does the call it then asks
    g.LOG.length = 0;
    const said = g.mutter(), ex = g.LOG.filter(e => e[0] === 4);
    if (said < 1 || said !== ex.length) { bad++; console.log('seed', seed, 'the old one mutters', said, ex.length); }
    if (said > 1) two++;
    for (let q = 0; q < g.NC[0]; q++) if ((g.OWN[0] >> q) & 1 && ex.every(e => ans(g.CAND[q], e[1], e[2]) === e[3] + ':' + e[4])) { ownOpen++; if (ownOpen < 6) console.log('seed', seed, 'what the old one mutters also fits', g.CAND[q], 'its tongue is', g.RULE[4]); }
    for (const e of ex) if (ans(g.RULE[4], e[1], e[2]) !== e[3] + ':' + e[4]) { bad++; console.log('seed', seed, 'the old one mutters a wrong answer'); }
  }
  for (let st = 0; st < (night ? 4 : 3); st++) {
    g.GS[4] = st; g.elderCall(g.NP - 1);
    const cb = g.CB[g.NP - 1], cl = g.CL[g.NP - 1];
    if (st === 2) { const k = g.RULE[3] - 10, sw = 10 + (k & 7) * 8 + (k >> 3); if (ans(g.RULE[3], cb, cl) === ans(sw, cb, cl)) { bad++; if (bad < 8) console.log('seed', seed, 'the old one\'s violet call does not show the order'); } }
    if (st === 3) for (let q = 0; q < g.NC[0]; q++) if ((g.OWN[0] >> q) & 1 && ans(g.CAND[q], cb, cl) === ans(g.RULE[4], cb, cl)) { askOpen++; if (askOpen < 6) console.log('seed', seed, 'the old one\'s last call is answered alike in', g.CAND[q], 'and its own', g.RULE[4]); break; }
    g.rule(g.RULE[1 + st], cb, cl); maxLen = Math.max(maxLen, g.R2[1]);
    if (g.R2[1] > 12 || g.R2[1] < 1) { bad++; console.log('the old one: answer length', g.R2[1], 'seed', seed); }
  }
}
// night after night, as the game goes on (a new seed and one night more each time): none of the plain tongues of the night before
for (let seed = 1; seed <= 601; seed++) {
  const first = seed === 601 ? 1248979 : seed;       // (a seed whose fourth night once repeated a tongue)
  const f = new Function('location', 'rng', 'ROCKS', 'el', 'show', 'text', 'html', 'clock', 'tone', 'performance', 'document', 'hush', 'hum',
    body + '; NIGHT[0] = 0; reset({ heightAt: () => 0 }); return { RULE, reset, NIGHT, SEED };');
  const g = f({ search: '?seed=' + first }, rng, [], () => ({ style: {} }), () => {}, () => {}, () => {}, () => '', () => {}, { now: () => 0 }, {}, () => {}, () => {});
  for (let n = 1; n < 7; n++) {
    const before = [g.RULE[0], g.RULE[1], g.RULE[2]];
    g.SEED[0] = (Math.imul(g.SEED[0], 1664525) + 1013904223) >>> 0; g.NIGHT[0] = n; g.reset({ heightAt: () => 0 });
    const now = n >= 2 ? [g.RULE[0], g.RULE[1], g.RULE[2]] : [g.RULE[1], g.RULE[2]];
    for (const r of now) if (r && before.includes(r)) { bad++; if (bad < 8) console.log('seed', first, 'night', n + 1, 'a tongue of the night before:', before, '->', now); }
    if (new Set(now).size !== now.length) { bad++; console.log('seed', first, 'two colours with one tongue'); }
  }
}
console.log('violet pairs whose examples fit another two tongues:', open, ' examples that are sorted calls:', sorted);
console.log('the old one\'s own tongue on third nights, by which two in a row:', own5.join(' '), ' it mutters two calls:', two, ' what it mutters fits another tongue:', ownOpen, ' its last call does not tell them apart:', askOpen);
if (open > 60 || sorted > 60 || ownOpen > 0 || askOpen > 60) bad++;       // (allowed for one night in a hundred: the choice gives way after 200 and 400 tries)
console.log('nights 6000, problems', bad,  'longest answer', maxLen, 'rule pairs', Object.keys(hist).length);
if (bad) process.exitCode = 1;
