// node games/echo-proto-b/logic.test.mjs : the hiding places of 3000 nights. Every glow-worm is in the meadow, clear of
// the boulders and the oak, at least 17 m from every other, and the first green one is within a ring's reach of the start.
import fs from 'fs';
const here = new URL('.', import.meta.url);
const src = fs.readFileSync(new URL('main.js', here), 'utf8');
const body = src.slice(src.indexOf('const Q = new URLSearchParams'), src.indexOf('function chime('));
const { rng } = await import('data:text/javascript,' + encodeURIComponent(fs.readFileSync(new URL('../nightkit/kit.js', here), 'utf8').match(/export function rng[\s\S]*?\n}/)[0]));
const { ROCKS, WORLD } = await import(new URL('../../src/core/world.js', here));
let bad = 0, nearest = 1e9, farthest = 0;
for (let seed = 1; seed <= 3000; seed++) {
  const g = new Function('location', 'rng', 'ROCKS', body + '; reset({ heightAt: () => 0 }); return { POS, KD, NW, RMAX };')({ search: '?seed=' + seed }, rng, ROCKS);
  const say = s => { bad++; if (bad < 10) console.log('seed', seed, s); };
  for (let i = 0; i < g.NW; i++) {
    const x = g.POS[i * 3], z = g.POS[i * 3 + 2], r = Math.hypot(x, z);
    if (r > WORLD.R - 5 || r < 10) say(`glow-worm ${i} is ${r.toFixed(1)} m from the oak`);
    for (const R of ROCKS) if (Math.hypot(x - R[0], z - R[1]) < R[2] + 1.5) say(`glow-worm ${i} is in a boulder`);
    for (let k = 0; k < i; k++) { const d = Math.hypot(x - g.POS[k * 3], z - g.POS[k * 3 + 2]); nearest = Math.min(nearest, d); if (d < 17) say(`glow-worms ${k} and ${i} are ${d.toFixed(1)} m apart`); }
    farthest = Math.max(farthest, Math.hypot(x - 14, z - 21));
  }
  const d0 = Math.hypot(g.POS[0] - 14, g.POS[2] - 21);
  if (d0 > 30 || d0 < 12) say(`the first green one is ${d0.toFixed(1)} m from the start`);
}
console.log('seeds 3000, problems', bad, 'nearest two', nearest.toFixed(1), 'm, farthest from the start', farthest.toFixed(1), 'm');
