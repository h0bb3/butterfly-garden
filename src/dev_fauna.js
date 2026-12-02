import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createExample } from './example.js';
import { createFauna } from './fauna.js';

start([createTerrain, createExample, createFauna]);
