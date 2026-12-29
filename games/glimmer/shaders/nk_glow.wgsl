// NIGHT KIT: glowing sprites (fireflies, glints) and small lights that fall on whatever the scene has drawn.
// The lights need nothing from the scene's own shaders: after the main pass each one is drawn over the picture, reads
// the depth of every MSAA sample, finds where in the world that sample lies and brightens what is there
// (dst * (1 + light)). What the moon already lit a little is lit more, in the light's own colour.
#include "common.inc.wgsl"

struct Sprite { p: vec4f, c: vec4f };     // p: xyz, halo radius (m)   c: rgb (HDR), shape (0 soft dot, 1 with rays, 2 a beam standing on xyz, p.w its height)
struct Light { p: vec4f, c: vec4f };      // p: xyz, reach (m)         c: rgb, kind: 0 a point, > 0 a ring on the ground of that width (m), p.w its radius
@group(1) @binding(0) var<storage, read> SP: array<Sprite>;
@group(1) @binding(1) var<storage, read> LT: array<Light>;
@group(1) @binding(2) var depthTex: texture_depth_multisampled_2d;

struct VG { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) col: vec4f };
@vertex fn vsGlow(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VG {
  let s = SP[ii];
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let d = distance(s.p.xyz, G.camPos.xyz);
  var o: VG;
  if (s.c.a > 1.5) {                                 // a beam: a thin upright card
    let w = max(0.03 * s.p.w, d * G.misc.x * 1.5);
    o.pos = G.viewProj * vec4f(s.p.xyz + normalize(vec3f(G.camRight.x, 0.0, G.camRight.z)) * (q.x * w) + vec3f(0.0, (q.y * 0.5 + 0.5) * s.p.w, 0.0), 1.0);
    o.uv = q; o.col = s.c;
    return o;
  }
  let r = max(s.p.w, d * G.misc.x * 2.2);            // never smaller than a couple of pixels: dimmer instead
  let k = s.p.w / r;
  o.pos = G.viewProj * vec4f(s.p.xyz + (G.camRight.xyz * q.x + G.camUp.xyz * q.y) * r, 1.0);
  o.uv = q;
  o.col = vec4f(s.c.rgb * mix(k, 1.0, 0.35) , s.c.a);   // far lights keep more than their area: a firefly is seen across a meadow
  return o;
}
@fragment fn fsGlow(v: VG) -> @location(0) vec4f {
  if (v.col.a > 1.5) { let y = v.uv.y * 0.5 + 0.5; return vec4f(v.col.rgb * (exp(-v.uv.x * v.uv.x * 7.0) * (1.0 - y) * (1.0 - y) * smoothstep(0.0, 0.04, y)), 0.0); }
  let d2 = dot(v.uv, v.uv);
  let halo = exp(-d2 * 5.0) * saturate(1.0 - d2);
  let core = exp(-d2 * 60.0);
  let ray = v.col.a * exp(-abs(v.uv.x * v.uv.y) * 90.0) * saturate(1.0 - d2) * 0.5;
  return vec4f(v.col.rgb * (0.22 * halo + 1.6 * core + ray), 0.0);
}

struct VL { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) li: u32 };
@vertex fn vsLight(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VL {
  let L = LT[ii];
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  var o: VL;
  o.li = ii;
  let reach = select(L.p.w, L.p.w + 2.0 * L.c.a, L.c.a > 0.0);
  let d = distance(L.p.xyz, G.camPos.xyz);
  if (d < reach * 1.6) { o.pos = vec4f(q, 0.5, 1.0); return o; }        // the eye is in the light, or nearly: all of the screen
  let c = G.viewProj * vec4f(L.p.xyz + (G.camRight.xyz * q.x + G.camUp.xyz * q.y) * (reach * 1.35), 1.0);
  o.pos = vec4f(c.xy / c.w, 0.5, 1.0) * select(1.0, -1.0, c.w <= 0.0);
  if (c.w <= 0.0) { o.pos = vec4f(2.0, 2.0, 0.5, 1.0); }               // behind the eye and out of reach: nothing
  return o;
}
@fragment fn fsLight(@builtin(position) fp: vec4f, @builtin(sample_index) si: u32, @location(0) @interpolate(flat) li: u32) -> @location(0) vec4f {
  let z = textureLoad(depthTex, vec2i(fp.xy), si);
  if (z <= 0.0) { discard; }                                            // the sky
  let h = G.invViewProj * vec4f(fp.x * G.screen.z * 2.0 - 1.0, 1.0 - fp.y * G.screen.w * 2.0, z, 1.0);
  let wp = h.xyz / h.w;
  let L = LT[li];
  var f = 0.0;
  if (L.c.a > 0.0) {                                                    // a ring running over the ground
    let r = distance(wp.xz, L.p.xz);
    let x = (r - L.p.w) / L.c.a;
    f = exp(-x * x * 2.5) + 0.25 * exp(-max(-x, 0.0) * 0.9) * step(x, 0.0);     // the front, and a wake that fades behind it
    f *= exp(-max(wp.y - L.p.y - 2.5, 0.0) * 0.5);                      // near the ground only
  } else {
    let d = distance(wp, L.p.xyz) / L.p.w;
    f = saturate(1.0 - d * d); f = f * f / (1.0 + 7.0 * d * d);
  }
  return vec4f(L.c.rgb * (f * G.night.w * G.night.w), 1.0);          // (by day there is light enough)
}
