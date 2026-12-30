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

startLensHost(
  [
    createGround, createRocks, createBackdrop, createTree, createGrass, createLensFlowers,
    createLensFauna, createClouds, createVolumetric, createParticles, createAudio, createVerifier,
  ],
  createMeadowLensGame
);
