import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createExample } from './example.js';
import { createParticles } from './particles.js';

start([createTerrain, createExample, createParticles]);
