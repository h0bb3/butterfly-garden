import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createTree } from './tree.js';

start([createTerrain, createTree]);
