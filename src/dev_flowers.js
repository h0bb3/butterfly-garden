// Dev entry for the flowers module: foundation + the stand-in tree (real shadows) + flowers on bare ground.
// ?spec=N plants a specimen table (two rows of the six species, 0.6 m apart, around x=-20, z=-36) for portraits.
import { start } from './core/engine.js';
import { createTerrain } from './core/terrain.js';
import { createExample } from './example.js';
import { createFlowers } from './flowers.js';

const spec = new URLSearchParams(location.search).get('spec');
if (spec) {
  const orig = GPUDevice.prototype.createShaderModule;
  GPUDevice.prototype.createShaderModule = function (d) {
    if (d.label === 'flowers') d = { ...d, code: d.code.replace('fn inst(', 'fn inst0(')
      .replace('let o = floor(fc.xy) * CELL - HALFW;', 'let o = floor(fc.xy) * CELL - HALFW;\n  if (all(abs(fc.xy - vec2f(78.0, 70.0)) < vec2f(1.1))) { return vec4f(0.3); }') + `
fn inst(ii: u32) -> Inst {
  let sub = ii & ((1u << (2u * LV)) - 1u);
  let slot = (ii >> (2u * LV)) & 63u;
  let bc = ii >> (2u * LV + 6u);
  let nb = NC >> LV;
  let tc = vec2u(((bc % nb) << LV) | (sub & ((1u << LV) - 1u)), ((bc / nb) << LV) | (sub >> LV));
  if (tc.x < 77u || tc.x > 78u || tc.y < 69u || tc.y > 70u) { return inst0(ii); }
  var o: Inst;
  if (slot >= 3u) { return o; }
  let row = tc.y - 69u;
  o.sp = (tc.x - 77u) * 3u + slot;
  o.seed = pcg(o.sp * 13u + row * 78u + 7u + ${+spec}u);
  let xz = vec2f(-20.0, -36.0) + vec2f(f32(o.sp) - 2.5, f32(row) - 0.5) * 0.6;
  o.mh = 0.6;
  o.base = vec3f(xz.x, terrainH(xz), xz.y);
  o.d = distance(o.base + vec3f(0.0, 1.15 * o.mh, 0.0), G.camPos.xyz);
  if (o.d < DLO || o.d >= DHI) { return o; }
  o.r = vec4f(rnd3(o.seed + 2u), rnd(o.seed + 3u));
  o.s = rnd3(o.seed + 5u);
  o.h = select(0.7, 1.0, o.sp >= 4u);
  o.fade = 1.0; o.sc = 1.0;
  o.R = SP_R[o.sp];
  let w = windAt(o.base).xz * f32(row);
  let la = o.r.z * TAU;
  let b2 = vec2f(cos(la), sin(la)) * (SP_LEAN[o.sp] * (0.5 + 0.5 * o.r.w)) * max(f32(row), select(0.0, 1.0, o.sp == 5u)) + w * SP_FLEX[o.sp];
  o.w = length(w);
  o.bend = clamp(length(b2), 0.02, 1.9);
  o.bd = normalize(b2 + vec2f(1e-4, 0.0));
  return o;
}`};
    return orig.call(this, d);
  };
}
start([createTerrain, createExample, ctx => { window.CTX = ctx; return createFlowers(ctx); }]);
