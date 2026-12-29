// GAME OVERLAY: hexagons laid on the meadow (outlines and fills of plots), drawn over everything as part of the interface.
// The mouse picks against the same triangles (pick() in garden.js): change the corners or the lift in both.
// One instance per hexagon: a = (centre x, centre z, radius, inner radius as a fraction: 0 = filled), col = premultiplied rgba.
#include "common.inc.wgsl"

struct OV { @builtin(position) pos: vec4f, @location(0) col: vec4f, @location(1) e: f32 };

@vertex fn vs(@builtin(vertex_index) vi: u32, @location(0) a: vec4f, @location(1) col: vec4f) -> OV {
  let seg = vi / 6u; let k = vi % 6u;
  let ci = (0x19488u >> (k * 3u)) & 7u;          // corners of a quad as two triangles: 0 1 2, 2 1 3 (3 bits each)
  let side = ci >> 1u; let outer = f32(ci & 1u);
  let ang = (f32(seg + side) * 60.0 + 30.0) * (PI / 180.0);
  let xz = a.xy + vec2f(cos(ang), sin(ang)) * (a.z * mix(a.w, 1.0, outer));
  var o: OV;
  o.pos = G.viewProj * vec4f(xz.x, terrainH(xz) + 0.5, xz.y, 1.0);
  o.col = col * (select(G.game[0].w, 1.0, a.w <= 0.0 && col.a > 0.3) * (1.0 - 0.7 * G.night.w));   // dimmer by night, when the eye is wide open (the plot under the mouse stays as it is)
  o.e = outer;
  return o;
}
@fragment fn fs(in: OV) -> @location(0) vec4f { return in.col; }
