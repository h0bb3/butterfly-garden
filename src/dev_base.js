// Foundation only: sky + terrain + post. Copy this file to dev_<yourmodule>.js and add your module factory.
import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';

start([createTerrain]);
