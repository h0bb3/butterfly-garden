// Meadow Lens v1.0 — Entry point reusing Butterfly Meadow's scene modules + custom spook-capable fauna & GPU depth verifier.
import { startLensHost } from './host.js';
import { createGround } from '../../src/ground.js';
import { createRocks } from '../../src/rocks.js';
import { createBackdrop } from '../../src/backdrop.js';
import { createTree } from '../../src/tree.js';
import { createGrass } from '../../src/grass.js';
import { createLensFlowers } from './lens_flowers.js';
import { createClouds } from '../../src/clouds.js';
import { createVolumetric } from '../../src/volumetric.js';
import { createParticles } from '../../src/particles.js';
import { createAudio } from '../../src/audio.js';
import { createLensFauna } from './lens_fauna.js';
import { createVerifier } from './verifier.js';
import { createMeadowLensGame } from './game.js';

// The meadow's sound is the one module the game can do without: where it cannot start (a browser set to keep nothing
// refuses localStorage, which it reads), the game runs silent instead of not at all.
// And it keeps the clock of the room, not of the meadow: holding my breath and the journal slow the meadow down, and
// the crickets (which are mixed by ctx.dt) would thin out with it.
const quietAudio = async ctx => {
  let a;
  try { a = await createAudio(ctx); } catch (e) { console.warn(e); return null; }
  if (a && a.update) {
    const update = a.update;
    a.update = c => { const d = c.dt; c.dt = c.realDt > 0 ? c.realDt : d; try { update(c); } finally { c.dt = d; } };
  }
  return a;
};

startLensHost(
  [
    createGround, createRocks, createBackdrop, createTree, createGrass, createLensFlowers,
    createLensFauna, createClouds, createVolumetric, createParticles, quietAudio, createVerifier,
  ],
  createMeadowLensGame
).catch(e => { if (window.BG && window.BG.fail) window.BG.fail(e); else console.error(e); });
