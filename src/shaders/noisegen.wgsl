// Init-time generation of the shared tiling noise textures.
//
// noiseTex  (2D, 512^2, rgba8, mipped, REPEAT):
//   r = Perlin fbm, base period 4 per tile  (broad, soft)
//   g = Perlin fbm, base period 8 per tile
//   b = cellular (1 - Worley F1) fbm, base period 8   (blobby cells, bright centres)
//   a = Perlin fbm, base period 32 per tile (fine grain)
//   all channels are centred around 0.5 with roughly +-0.35 swing (b is 0..1 skewed bright).
// noise3Tex (3D, 64^3, rgba8, REPEAT):
//   rgb = three independent Perlin fbm fields (period 4) -> use (rgb - 0.5) as a smooth vector field
//   a   = cellular (1 - Worley) fbm, period 4
@group(0) @binding(0) var out2: texture_storage_2d<rgba8unorm, write>;
@group(0) @binding(1) var out3: texture_storage_3d<rgba8unorm, write>;

const TAU = 6.283185307179586;

fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn h3(p: vec3i, seed: u32) -> u32 {
  return pcg(pcg(pcg(u32(p.x) + seed * 0x9e3779b9u) + u32(p.y)) + u32(p.z));
}
fn grad3(h: u32) -> vec3f {
  let a = f32(h & 0xffffu) * (TAU / 65536.0);
  let z = f32((h >> 16u) & 0xffffu) * (2.0 / 65535.0) - 1.0;
  let r = sqrt(max(1.0 - z * z, 0.0));
  return vec3f(r * cos(a), r * sin(a), z);
}
fn perlin(p: vec3f, period: i32, seed: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  let u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  var res = 0.0;
  for (var c = 0; c < 8; c++) {
    let o = vec3i(c & 1, (c >> 1) & 1, (c >> 2) & 1);
    let ci = (i + o) % vec3i(period);
    let w = mix(1.0 - u, u, vec3f(o));
    res += dot(grad3(h3(ci, seed)), f - vec3f(o)) * w.x * w.y * w.z;
  }
  return res;
}
fn pfbm(p: vec3f, period: i32, oct: i32, seed: u32) -> f32 {
  var a = 0.5; var s = 0.0; var q = p; var per = period;
  for (var i = 0; i < oct; i++) {
    s += a * perlin(q, per, seed + u32(i) * 17u);
    a *= 0.5; q *= 2.0; per *= 2;
  }
  return s;
}
fn worley(p: vec3f, period: i32, seed: u32) -> f32 {
  let i = vec3i(floor(p));
  let f = fract(p);
  var d = 9.0;
  for (var z = -1; z <= 1; z++) { for (var y = -1; y <= 1; y++) { for (var x = -1; x <= 1; x++) {
    let o = vec3i(x, y, z);
    let ci = ((i + o) % vec3i(period) + vec3i(period)) % vec3i(period);
    let h = h3(ci, seed);
    let pt = vec3f(f32(h & 1023u), f32((h >> 10u) & 1023u), f32((h >> 20u) & 1023u)) / 1023.0;
    let r = vec3f(o) + pt - f;
    d = min(d, dot(r, r));
  } } }
  return sqrt(d);
}
fn wfbm(p: vec3f, period: i32, seed: u32) -> f32 {
  let a = 1.0 - min(worley(p, period, seed), 1.0);
  let b = 1.0 - min(worley(p * 2.0, period * 2, seed + 5u), 1.0);
  let c = 1.0 - min(worley(p * 4.0, period * 4, seed + 9u), 1.0);
  return a * 0.625 + b * 0.25 + c * 0.125;
}

@compute @workgroup_size(8, 8)
fn gen2(@builtin(global_invocation_id) id: vec3u) {
  let uv = (vec2f(id.xy) + 0.5) / 512.0;
  let r = 0.5 + 0.85 * pfbm(vec3f(uv * 4.0, 0.37), 4, 6, 1u);
  let g = 0.5 + 0.85 * pfbm(vec3f(uv * 8.0, 1.71), 8, 5, 2u);
  // 2D cellular: keep z fixed mid-cell so cells tile in xy
  let b = wfbm(vec3f(uv * 8.0, 0.5), 8, 3u);
  let a = 0.5 + 0.85 * pfbm(vec3f(uv * 32.0, 2.29), 32, 3, 4u);
  textureStore(out2, vec2i(id.xy), vec4f(r, g, b, a));
}

@compute @workgroup_size(4, 4, 4)
fn gen3(@builtin(global_invocation_id) id: vec3u) {
  let p = (vec3f(id) + 0.5) / 64.0 * 4.0;
  let r = 0.5 + 0.85 * pfbm(p, 4, 3, 11u);
  let g = 0.5 + 0.85 * pfbm(p + 0.5, 4, 3, 12u);
  let b = 0.5 + 0.85 * pfbm(p + 0.25, 4, 3, 13u);
  let a = wfbm(p, 4, 14u);
  textureStore(out3, vec3i(id), vec4f(r, g, b, a));
}
