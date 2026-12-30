// node games/glimmer/logic.test.mjs : the tongues of 3000 nights. The examples of every pair single out its rule, no answer
// is longer than twelve flashes or the call itself, no two lonely fireflies of a kind call alike, and a violet call shows
// which of the two tongues comes first.
import fs from 'fs';
const src = fs.readFileSync('games/glimmer/main.js', 'utf8');
const a = src.indexOf('const Q = new URLSearchParams'), b = src.indexOf('const game = {');
const body = src.slice(a, b);
const { rng } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync('games/glimmer/kit.js', 'utf8').match(/export function rng[\s\S]*?\n}/)[0]));
let bad = 0, maxLen = 0, soft = 0, open = 0, sorted = 0; const hist = {};
for (let seed = 1; seed <= 6000; seed++) {
  const night = seed > 3000 ? 2 : 0;                 // the second half as third nights: the green ones have a tongue too, the old one its own
  const f = new Function('location', 'rng', 'ROCKS', 'el', 'show', 'text', 'html', 'clock', 'tone', 'performance', 'document', 'hush',
    body + '; NIGHT[0] = ' + night + '; reset({ heightAt: () => 0 }); return { RULE, EX, CB, CL, ROLE, SPC, PLACES, rule, R2, NP, CALLER, LONELY, RULE_TEXT, elderCall, GS, newCall, reset, NIGHT, PREV };');
  const g = f({ search: '?seed=' + seed }, rng, [], () => ({ style: {} }), () => {}, () => {}, () => {}, () => '', () => {}, { now: () => 0 }, {}, () => {});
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
  { const k = g.RULE[3] - 10; if (g.RULE[4] !== 10 + (k & 7) * 8 + (k >> 3) || g.RULE[4] === g.RULE[3]) { bad++; if (bad < 8) console.log('seed', seed, 'the old one\'s own tongue is not the violet one turned round', g.RULE[3], g.RULE[4]); } }
  for (let st = 0; st < (night ? 4 : 3); st++) { g.GS[4] = st; g.elderCall(g.NP - 1); if (st >= 2) { const k = g.RULE[3] - 10, sw = 10 + (k & 7) * 8 + (k >> 3); if (ans(g.RULE[3], g.CB[g.NP - 1], g.CL[g.NP - 1]) === ans(sw, g.CB[g.NP - 1], g.CL[g.NP - 1])) { bad++; if (bad < 8) console.log('seed', seed, 'the old one, call', st, ': both orders answer alike'); } } g.rule(g.RULE[g.SPC[g.NP - 1]], g.CB[g.NP - 1], g.CL[g.NP - 1]); maxLen = Math.max(maxLen, g.R2[1]); if (g.R2[1] > 12) { bad++; console.log("elder answer too long", seed); } }
}
// night after night, as the game goes on (a new seed and one night more each time): none of the plain tongues of the night before
for (let seed = 1; seed <= 601; seed++) {
  const first = seed === 601 ? 1248979 : seed;       // (a seed whose fourth night once repeated a tongue)
  const f = new Function('location', 'rng', 'ROCKS', 'el', 'show', 'text', 'html', 'clock', 'tone', 'performance', 'document', 'hush',
    body + '; NIGHT[0] = 0; reset({ heightAt: () => 0 }); return { RULE, reset, NIGHT, SEED };');
  const g = f({ search: '?seed=' + first }, rng, [], () => ({ style: {} }), () => {}, () => {}, () => {}, () => '', () => {}, { now: () => 0 }, {}, () => {});
  for (let n = 1; n < 7; n++) {
    const before = [g.RULE[0], g.RULE[1], g.RULE[2]];
    g.SEED[0] = (Math.imul(g.SEED[0], 1664525) + 1013904223) >>> 0; g.NIGHT[0] = n; g.reset({ heightAt: () => 0 });
    const now = n >= 2 ? [g.RULE[0], g.RULE[1], g.RULE[2]] : [g.RULE[1], g.RULE[2]];
    for (const r of now) if (r && before.includes(r)) { bad++; if (bad < 8) console.log('seed', first, 'night', n + 1, 'a tongue of the night before:', before, '->', now); }
    if (new Set(now).size !== now.length) { bad++; console.log('seed', first, 'two colours with one tongue'); }
  }
}
console.log('violet pairs whose examples fit another two tongues:', open, ' examples that are sorted calls:', sorted);
if (open > 60 || sorted > 60) bad++;       // (allowed for one night in a hundred: the choice gives way after 200 and 400 tries)
console.log('nights 6000, problems', bad,  'longest answer', maxLen, 'rule pairs', Object.keys(hist).length);
if (bad) process.exitCode = 1;
