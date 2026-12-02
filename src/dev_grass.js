import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createExample } from './example.js';
import { createGrass } from './grass.js';

start([createTerrain, createExample, createGrass]);
