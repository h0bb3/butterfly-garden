// Dev entry for the volumetric light shafts: core terrain + a tree + the module.
// Default tree: the dense example stand-in (hardly any gaps). ?oak: the real oak (open, layered crown).
import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createExample } from './example.js';
import { createTree } from './tree.js';
import { createVolumetric } from './volumetric.js';

start([createTerrain, new URLSearchParams(location.search).has('oak') ? createTree : createExample, createVolumetric]);
