// Dev entry for the ground / rocks / backdrop modules (with the stand-in tree for shadows).
import { start } from './core/engine.js';
import { createExample } from './example.js';
import { createGround } from './ground.js';
import { createRocks } from './rocks.js';
import { createBackdrop } from './backdrop.js';

start([createGround, createRocks, createBackdrop, createExample]);
