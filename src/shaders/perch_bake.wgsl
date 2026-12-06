// PERCH MAP: for every 2 m flower cell, the nearest flower a butterfly can land on. Baked once at start-up
// (core/perch.js) into perchTex of bind group 0, so a butterfly finds its flower with one texel fetch.
#include "common.inc.wgsl"
#include "flora.inc.wgsl"

@group(1) @binding(0) var slotTex: texture_2d<f32>;   // pass 2 reads what pass 1 wrote

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
// Pass 1, per cell: the first of its plants that has a head to stand on, as slot / 255; 1 = none.
// (The first: plants are thinned out with distance from the last slot down, so this one is there longest.)
@fragment fn fsSlot(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let tc = vec2u(fc.xy);
  let nFull = cellSlots(cellPeak(tc));
  for (var s = 0u; s < 64u; s++) {
    if (perchable(tc, s, nFull)) { return vec4f(f32(s) / 255.0); }
  }
  return vec4f(1.0);
}
// Pass 2, per cell: the nearest cell within PERCH_REACH that has one. r = its slot / 255 (1 = none),
// gb = (its offset in cells + PERCH_REACH) / 255.
@fragment fn fsNear(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let tc = vec2i(fc.xy);
  var best = vec4f(1.0, 0.0, 0.0, 1.0);
  var bd = 1e9;
  for (var dz = -PERCH_REACH; dz <= PERCH_REACH; dz++) { for (var dx = -PERCH_REACH; dx <= PERCH_REACH; dx++) {
    let q = tc + vec2i(dx, dz);
    if (q.x < 0 || q.y < 0 || q.x >= i32(NC) || q.y >= i32(NC)) { continue; }
    let s = textureLoad(slotTex, q, 0).r;
    let d = f32(dx * dx + dz * dz);
    if (s < 0.99 && d < bd) { bd = d; best = vec4f(s, f32(dx + PERCH_REACH) / 255.0, f32(dz + PERCH_REACH) / 255.0, 1.0); }
  } }
  return best;
}
