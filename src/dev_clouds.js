// Clouds module dev page: foundation + stand-in tree + clouds.
import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createExample } from './example.js';
import { createClouds } from './clouds.js';

// Dev tooling only: lets a script read one slice of the cloud light volume back (sun optical depth map = cloud
// shadow footprint), to check how often the meadow is shaded. Not part of the shipped bundle.
const make = GPUDevice.prototype.createTexture, vols = [];
GPUDevice.prototype.createTexture = function (d) {
  const light = d.dimension === '3d' && d.format === 'rgba16float';
  const t = make.call(this, light ? { ...d, usage: d.usage | GPUTextureUsage.COPY_SRC } : d);
  if (light) vols.push([this, t]);
  return t;
};
window.cloudLightSlice = async z => {
  const [dev, texture] = vols[0], buffer = dev.createBuffer({ size: 256 * 256 * 8, usage: GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST });
  const enc = dev.createCommandEncoder();
  enc.copyTextureToBuffer({ texture, origin: [0, 0, z] }, { buffer, bytesPerRow: 256 * 8 }, [256, 256, 1]);
  dev.queue.submit([enc.finish()]);
  await buffer.mapAsync(GPUMapMode.READ);
  return Array.from(new Uint16Array(buffer.getMappedRange()));
};

// ... and how long the bake takes (CPU + GPU, ms).
const timed = async ctx => {
  await ctx.queue.onSubmittedWorkDone();
  const t0 = performance.now(), m = await createClouds(ctx);
  await ctx.queue.onSubmittedWorkDone();
  window.cloudInitMs = performance.now() - t0;
  return m;
};

start([createTerrain, createExample, timed]);
