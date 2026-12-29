// Rings of light to fly through. Additive, in the transparent pass.
#include "common.inc.wgsl"

const RING_N = 8u;
struct Ring {
  pos: vec4f,     // xyz = centre, w = radius (m)
  nrm: vec4f,     // xyz = the way through it (unit), w = brightness
  col: vec4f,     // rgb, w = seconds of the animation
};
@group(1) @binding(0) var<uniform> RG: array<Ring, RING_N>;

struct ROut {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
  @location(1) wp: vec3f,
  @location(2) @interpolate(flat) id: vec2u,     // ring, 1 = the halo that faces the eye
};
@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ROut {
  let i = ii % RING_N; let halo = ii / RING_N;
  let R = RG[i];
  let k = vi % 6u;
  let c = vec2f(f32(k == 1u || k >= 4u), f32(k == 2u || k == 3u || k == 5u)) * 2.0 - 1.0;
  var n = R.nrm.xyz; var e = 1.5;
  if (halo == 1u) { n = normalize(G.camPos.xyz - R.pos.xyz); e = 3.2; }
  let t = normalize(cross(n, vec3f(0.0, 1.0, 0.0)) + vec3f(1e-5, 0.0, 0.0));
  let b = cross(t, n);
  var o: ROut;
  o.uv = c * e;
  o.wp = R.pos.xyz + (t * c.x + b * c.y) * (e * R.pos.w);
  o.id = vec2u(i, halo);
  o.pos = select(G.viewProj * vec4f(o.wp, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), R.nrm.w <= 0.0);
  return o;
}
@fragment fn fs(in: ROut) -> @location(0) vec4f {
  let R = RG[in.id.x];
  let r = length(in.uv);
  let fw = fwidth(r);
  var v = 0.0;
  if (in.id.y == 1u) {
    v = 0.1 * exp(-r * r * 1.3);
  } else {
    let w = max(0.05, 1.2 * fw);                                  // never thinner than a pixel, far away
    let d = (r - 1.0) / w;
    let a = atan2(in.uv.y, in.uv.x);
    let t = R.col.w;
    let beads = pow(0.5 + 0.5 * sin(a * 9.0 + t * 2.4), 6.0);            // motes circling in the band
    v = exp(-d * d) * (1.3 * 0.05 / w + 2.2 * beads * 0.05 / w) + 0.22 * exp(-abs(r - 1.0) * 7.0) + 0.03 * (1.0 - smoothstep(0.0, 1.0, r));
  }
  return vec4f(R.col.rgb * (v * R.nrm.w * fogTransmittance(in.wp)), 0.0);
}
