// Init-time bake of the soft ground shadow map: percentage-closer soft shadows (blocker search + variable penumbra)
// evaluated once per ground texel against the static sun shadow map. r = sun visibility, g = blocker distance / 64 m.
#include "fsq.inc.wgsl"
struct U {
  shadowVP: mat4x4f,
  a: vec4f,   // xy = region centre (world xz), z = length along the shadow direction, w = width
  b: vec4f,   // xy = shadow direction in xz (unit), z = light depth range (m), w = shadow map world size (m)
  c: vec4f,   // x = tan of the (art-directed) sun angular radius, y = shadow map resolution, zw = target size
};
@group(0) @binding(0) var<uniform> u: U;
@group(0) @binding(1) var shadowTex: texture_depth_2d;
@group(0) @binding(2) var cmp: sampler_comparison;
@group(0) @binding(3) var heightTex: texture_2d<f32>;
@group(0) @binding(4) var smp: sampler;

fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }
fn vogel(i: i32, n: i32, rot: f32) -> vec2f {
  let r = sqrt((f32(i) + 0.5) / f32(n));
  let a = f32(i) * 2.39996323 + rot;
  return vec2f(cos(a), sin(a)) * r;
}

@fragment fn fs(in: FSQ) -> @location(0) vec4f {
  let ax = u.b.xy;
  let q = (in.uv - 0.5) * u.a.zw;
  let xz = u.a.xy + ax * q.x + vec2f(-ax.y, ax.x) * q.y;
  let h = textureSampleLevel(heightTex, smp, xz * (0.5 / 256.0) + 0.5, 0.0).r;
  let c = u.shadowVP * vec4f(xz.x, h + 0.01, xz.y, 1.0);
  let suv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  if (suv.x <= 0.0 || suv.x >= 1.0 || suv.y <= 0.0 || suv.y >= 1.0) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  let z = c.z - 0.00004;   // the ground is not a caster, so the bias can be tiny (keeps root/rock contact shadows)
  let rot = ign(in.pos.xy) * 6.2831853;
  let res = u.c.y;
  // blocker search over the widest possible penumbra
  let searchR = 0.55 / u.b.w;
  var bs = 0.0; var bn = 0.0;
  for (var i = 0; i < 32; i++) {
    let p = suv + vogel(i, 32, rot) * searchR;
    let d = textureLoad(shadowTex, vec2i(clamp(p, vec2f(0.0), vec2f(0.9999)) * res), 0);
    if (d < z) { bs += d; bn += 1.0; }
  }
  if (bn < 0.5) { return vec4f(1.0, 0.0, 0.0, 1.0); }
  let bd = max((z - bs / bn) * u.b.z, 0.0);
  let pr = clamp(bd * u.c.x, 0.012, 0.55) / u.b.w;
  var lit = 0.0;
  for (var i = 0; i < 64; i++) {
    lit += textureSampleCompareLevel(shadowTex, cmp, suv + vogel(i, 64, rot + 1.7) * pr, z);
  }
  return vec4f(lit / 64.0, saturate(bd / 64.0), 0.0, 1.0);
}
