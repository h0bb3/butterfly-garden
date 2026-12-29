// The game's PERCH MAP (the meadow's is perch_bake.wgsl): baked again whenever flowers come or go.
// A cell's slot count is the flowers' own: the peak of what CAN grow there (peakTex, baked once while the material map
// holds the game's potential), not of what grows there now, so a perch names exactly the plant the flowers draw.
#include "common.inc.wgsl"
#include "flora.inc.wgsl"

@group(1) @binding(0) var inTex: texture_2d<f32>;

@vertex fn vs(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fsPeak(@builtin(position) fc: vec4f) -> @location(0) vec4f { return vec4f(cellPeak(vec2u(fc.xy))); }
// inTex = the peaks. Per cell: the first of its plants that has a head to stand on, as slot / 255; 1 = none.
@fragment fn fsSlot(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let tc = vec2u(fc.xy);
  let nFull = cellSlots(textureLoad(inTex, tc, 0).r);
  for (var s = 0u; s < 64u; s++) {
    if (perchable(tc, s, nFull)) { return vec4f(f32(s) / 255.0); }
  }
  return vec4f(1.0);
}
// inTex = the slots. Per cell: the nearest cell within PERCH_REACH that has one (as perch_bake.wgsl).
@fragment fn fsNear(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let tc = vec2i(fc.xy);
  var best = vec4f(1.0, 0.0, 0.0, 1.0);
  var bd = 1e9;
  for (var dz = -PERCH_REACH; dz <= PERCH_REACH; dz++) { for (var dx = -PERCH_REACH; dx <= PERCH_REACH; dx++) {
    let q = tc + vec2i(dx, dz);
    if (q.x < 0 || q.y < 0 || q.x >= i32(NC) || q.y >= i32(NC)) { continue; }
    let s = textureLoad(inTex, q, 0).r;
    let d = f32(dx * dx + dz * dz);
    if (s < 0.99 && d < bd) { bd = d; best = vec4f(s, f32(dx + PERCH_REACH) / 255.0, f32(dz + PERCH_REACH) / 255.0, 1.0); }
  } }
  return best;
}
