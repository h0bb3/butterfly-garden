// Init-time bake of the cloud field (runs once, well under a second):
//   genNoise / mipNoise   64^3 tiling Worley detail noise with a mip chain (r, g, b, a = puffs at 4, 8, 16, 2 cells per tile)
//   vsSlice + fsShape     256x256x32 rg8 shape volume, r = signed distance-like field of the un-eroded cumulus surface
//   edtX, edtY, fsDist    ... g = distance to the nearest cloudy voxel (separable Euclidean distance transform)
//   fsMip                 its mip chain (box filter)
//   bakeLight             256x256x32 rgba16f light volume: density integrals toward the sun (r), straight up (g), down (b), * ODS;
//                         a = mean shape field of the surrounding ~400 m (tells tiny clouds, drawn as thin wisps, from real ones)
#include "clouds_field.inc.wgsl"

@group(0) @binding(0) var noise2: texture_2d<f32>;       // engine noiseTex
@group(0) @binding(1) var noise3: texture_3d<f32>;       // engine noise3Tex
@group(0) @binding(2) var smpR: sampler;                 // linear, repeat
@group(0) @binding(3) var srcD: texture_3d<f32>;         // shape volume (or its previous mip)
@group(0) @binding(4) var smpV: sampler;                 // linear, repeat u/v, clamp w
@group(0) @binding(5) var srcF: texture_3d<f32>;         // r32float scratch (previous distance-transform pass)
@group(0) @binding(6) var dstF: texture_storage_3d<r32float, write>;
@group(0) @binding(7) var dstL: texture_storage_3d<rgba16float, write>;
@group(0) @binding(8) var dstN: texture_storage_3d<rgba8unorm, write>;
@group(0) @binding(9) var srcN: texture_3d<f32>;

const TAU = 6.283185307179586;

// ---------------- detail noise ----------------
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
// 1 at a feature point falling to 0 one cell away: tiling inverted Worley F1 ("puffs").
fn puff(p: vec3f, per: i32, seed: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  var d = 9.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z);
    let c = vec3u(((i + o) % per + per) % per);
    let h = pcg(c.x + pcg(c.y + pcg(c.z + seed)));
    let r = vec3f(o) + vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0 - f;
    d = min(d, dot(r, r));
  } } }
  return 1.0 - min(sqrt(d), 1.0);
}
@compute @workgroup_size(4, 4, 4)
fn genNoise(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / 64.0;
  textureStore(dstN, id, vec4f(puff(p * 4.0, 4, 1u), puff(p * 8.0, 8, 2u), puff(p * 16.0, 16, 3u), puff(p * 2.0, 2, 4u)));
}
@compute @workgroup_size(4, 4, 4)
fn mipNoise(@builtin(global_invocation_id) id: vec3u) {
  if (any(id >= textureDimensions(dstN))) { return; }
  var s = vec4f(0.0);
  for (var k = 0u; k < 8u; k++) { s += textureLoad(srcN, id * 2u + vec3u(k & 1u, (k >> 1u) & 1u, k >> 2u), 0); }
  textureStore(dstN, id, s * 0.125);
}

// ---------------- shape volume ----------------
const N = vec3f(256.0, 256.0, 32.0);
const VX = CL / 256.0;      // voxel size (m)
const VZ = CTH / 32.0;
const BASE = 0.05;          // condensation level as a fraction of the layer
const E300 = 120.0;         // erosion depth of the 300 m puffs
const GATE = 0.945;          // position of the small clouds in the sun lane

// Cumulus bodies without their flat base: an implicit field (> 0 inside, roughly metres).
// q = field position / CL (tiles), hn = height fraction in the layer.
fn shape(q0: vec2f, hn: f32) -> f32 {
  // the heaps lean, bulge and overhang: without this every footprint would be drawn straight up into a column
  let wv = textureSampleLevel(noise3, smpR, vec3f(q0 * CL, hn * CTH * 1.3) / 3000.0 + vec3f(0.31, 0.62, 0.57), 0.0).rgb - 0.5;
  let q = q0 + wv.xy * (900.0 / CL);
  let n1 = textureSampleLevel(noise2, smpR, q, 0.0);                           // r: 6 km weather, g: 3 km
  let n2 = textureSampleLevel(noise2, smpR, q * 2.0 + vec2f(0.37, 0.71), 0.0); // b: 1.5 km convection cells
  let n4 = textureSampleLevel(noise2, smpR, q * 4.0 + vec2f(0.13, 0.29), 0.0); // b: 750 m turrets
  // clear lane along the wind through the meadow's sun ray (keeps the sun on the oak), gently meandering ...
  let bd = (fract(q.y + 0.5) - 0.5) * CL + 330.0 * sin(q.x * TAU * 3.0 + 1.0);
  let lane = smoothstep(150.0, 1000.0, abs(bd) + (n1.a + n4.g - 1.0) * 900.0 * smoothstep(250.0, 800.0, abs(bd)));   // (its edge is ragged)
  let w = smoothstep(0.3, 0.7, n1.r);                                          // 0 = fair, 1 = towering cluster
  let cell = n2.b * 0.8 + n4.b * 0.2 + (n1.g - 0.5) * 0.25;
  // ~ metres inside the cloud footprint
  var sdh = (cell - mix(0.64, 0.34, w) - (1.0 - lane) * 0.45) * 2400.0;
  // ... except for one small cumulus every 4 km of lane: its shadow crosses the meadow now and then
  // (GATE is tuned so that the first one arrives after about two minutes)
  sdh = max(sdh, 270.0 + (n4.b - 0.5) * 160.0 - length(vec2f((fract(q.x * 6.0 + GATE) - 0.5) * (CL / 6.0), bd + (n1.a - 0.5) * 200.0)));
  // heap profile: steep rim, rounded top, height growing with the footprint; taller turrets in the clusters
  let dome = select(sdh, sqrt(max(sdh, 0.0) * 700.0) * mix(0.8, 2.3, w * w) * (0.6 + 0.4 * smoothstep(0.2, 0.8, n4.b)), sdh > 0.0);
  let hb = (hn - BASE) * CTH;                                                  // metres above the cloud base
  var f = dome - hb;
  // billows: puffy 3D cells pushing the surface in and out, growing with height
  let P = vec3f(q * CL, hn * CTH);
  let b1 = textureSampleLevel(noise3, smpR, P / 2400.0, 0.0).a;
  let up = saturate(hb / 400.0);
  f += (b1 * (2.0 - b1) - 0.55) * 520.0 * (0.25 + 0.75 * up);
  // largest octave of the detail erosion (the finer ones are applied by the march)
  return f - E300 * saturate((hb + 60.0) / 150.0) * (1.0 - textureSampleLevel(srcN, smpR, P / 600.0, 0.0).a);
}
// ... divided by its gradient length (a first-order distance to the surface, metres), then cut by the flat base
// 48 m under the condensation level and by the top of the layer
fn shapeN(q: vec2f, hn: f32) -> f32 {
  var f = shape(q, hn);
  if (abs(f) < 1500.0) {
    let ex = 0.5 / 256.0; let ez = 0.5 / 32.0;
    let g = vec3f(shape(q + vec2f(ex, 0.0), hn) - f, shape(q + vec2f(0.0, ex), hn) - f, (shape(q, hn + ez) - f) * (VX / VZ)) / (0.5 * VX);
    f /= max(length(g), 0.6);
  }
  return min(f, min(hn - BASE + 48.0 / CTH, 0.97 - hn) * CTH);
}

struct VO { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) z: u32 };
@vertex fn vsSlice(@builtin(vertex_index) i: u32, @builtin(instance_index) z: u32) -> VO {
  return VO(vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0), z);
}
@fragment fn fsShape(in: VO) -> @location(0) vec4f {
  return vec4f((shapeN(in.pos.xy / 256.0, (f32(in.z) + 0.5) / 32.0) - FLO) / FSPAN, 0.0, 0.0, 0.0);
}
@fragment fn fsMip(in: VO) -> @location(0) vec4f {
  return textureSampleLevel(srcD, smpV, vec3f(in.pos.xy, f32(in.z) + 0.5) * 2.0 / vec3f(textureDimensions(srcD)), 0.0);
}

// ---- distance to the nearest voxel that may contain cloud: x pass, y pass, z pass (written to the g channel) ----
const ER = 26;              // search radius (voxels) = DMAX
const OCC = (-85.0 - FLO) / FSPAN;
@compute @workgroup_size(4, 4, 4)
fn edtX(@builtin(global_invocation_id) id: vec3u) {
  var best = 1e3;
  for (var k = -ER; k <= ER; k++) {
    if (textureLoad(srcD, vec3i((i32(id.x) + k + 256) % 256, vec2i(id.yz)), 0).r > OCC) { best = min(best, abs(f32(k))); }
  }
  textureStore(dstF, id, vec4f(best));
}
@compute @workgroup_size(4, 4, 4)
fn edtY(@builtin(global_invocation_id) id: vec3u) {
  var best = 1e6;
  for (var k = -ER; k <= ER; k++) {
    let dx = textureLoad(srcF, vec3i(i32(id.x), (i32(id.y) + k + 256) % 256, i32(id.z)), 0).r;
    best = min(best, dx * dx + f32(k * k));
  }
  textureStore(dstF, id, vec4f(best));
}
@fragment fn fsDist(in: VO) -> @location(0) vec4f {
  var d2 = 1e12;
  for (var z = 0; z < 32; z++) {
    let dz = f32(z - i32(in.z)) * VZ;
    d2 = min(d2, textureLoad(srcF, vec3i(vec2i(in.pos.xy), z), 0).r * VX * VX + dz * dz);
  }
  return vec4f(0.0, sqrt(d2) / DMAX, 0.0, 0.0);
}

// ---------------- light volume ----------------
fn dAt(p: vec3f, lod: f32) -> f32 {
  let hn = p.z / CTH;
  return densProxy(textureSampleLevel(srcD, smpV, vec3f(p.xy / CL, hn), lod).r * FSPAN + FLO, hn);
}
@compute @workgroup_size(4, 4, 4)
fn bakeLight(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / N * vec3f(CL, CL, CTH);
  var sun = 0.0; var s = 0.0; var st = 50.0;
  for (var i = 0; i < 40; i++) {
    let q = p + SF * (s + 0.5 * st);
    if (q.z >= CTH) { break; }
    sun += dAt(q, max(log2(st / 100.0), 0.0)) * st;
    s += st; st *= 1.085;
  }
  var up = 0.0; var dn = 0.0;
  let su = (CTH - p.z) / 12.0; let sd = p.z / 8.0;
  for (var i = 0; i < 12; i++) { up += dAt(p + vec3f(0.0, 0.0, (f32(i) + 0.5) * su), 0.0) * su; }
  for (var i = 0; i < 8; i++) { dn += dAt(p - vec3f(0.0, 0.0, (f32(i) + 0.5) * sd), 0.0) * sd; }
  textureStore(dstL, id, vec4f(sun * ODS, up * ODS, dn * ODS, textureSampleLevel(srcD, smpV, (vec3f(id) + 0.5) / N, 2.0).r * FSPAN + FLO));
}
