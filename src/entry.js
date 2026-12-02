// Butterfly Meadow - final scene: every module.
import { start } from './core/engine.js';
import { createGround } from './ground.js';
import { createRocks } from './rocks.js';
import { createBackdrop } from './backdrop.js';
import { createTree } from './tree.js';
import { createGrass } from './grass.js';
import { createFlowers } from './flowers.js';
import { createFauna } from './fauna.js';
import { createClouds } from './clouds.js';
import { createVolumetric } from './volumetric.js';
import { createParticles } from './particles.js';
import { createAudio } from './audio.js';

start([createGround, createRocks, createBackdrop, createTree, createGrass, createFlowers, createFauna, createClouds, createVolumetric, createParticles, createAudio]);
