// Post chain: tone-aware MSAA resolve (+ volumetric composite) -> bloom pyramid -> tone map / grade / dither.
// Resolve and bloom run as dispatches inside ONE compute pass (fewer per-frame WebGPU pass objects than a chain of
// render passes); only the final tone map is a render pass, because it writes the swap chain.
#include "fsq.inc.wgsl"

@group(0) @binding(0) var msTex: texture_multisampled_2d<f32>;   // HDR scene, 4x MSAA
@group(0) @binding(1) var volTex: texture_2d<f32>;                // rgb = in-scattered light, a = transmittance
@group(0) @binding(2) var smp: sampler;                           // linear clamp
@group(0) @binding(3) var srcTex: texture_2d<f32>;                // generic source for bloom / final
@group(0) @binding(4) var bloomTex: texture_2d<f32>;
@group(0) @binding(5) var addTex: texture_2d<f32>;                // upsample: the downsampled level of the same size
struct PostU { a: vec4f };                                        // x = exposure, y = bloom strength, z = night 0..1, w = sense intensity
@group(0) @binding(6) var<uniform> pu: PostU;
@group(0) @binding(7) var dstTex: texture_storage_2d<rgba16float, write>;

fn maxc(c: vec3f) -> f32 { return max(c.r, max(c.g, c.b)); }
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

// ---- 1. resolve: average the 4 samples in a tone-mapped space so HDR edges (sun, sparkles) stay anti-aliased ----
@compute @workgroup_size(8, 8) fn csResolve(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dstTex);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  let p = vec2i(id.xy);
  var sum = vec3f(0.0); var ws = 0.0;
  for (var i = 0; i < 4; i++) {
    let c = textureLoad(msTex, p, i).rgb;
    let w = 1.0 / (1.0 + maxc(c));
    sum += c * w; ws += w;
  }
  var col = sum / ws;
  // volumetric composite (the volumetrics module supplies a full-resolution, already depth-aware-upsampled texture)
  let vol = textureSampleLevel(volTex, smp, (vec2f(id.xy) + 0.5) / vec2f(dim), 0.0);
  col = col * vol.a + vol.rgb;
  textureStore(dstTex, p, vec4f(col, 1.0));
}

// ---- 2. bloom ----
fn tap(uv: vec2f) -> vec3f { return textureSampleLevel(srcTex, smp, uv, 0.0).rgb; }
fn karis(c: vec3f) -> f32 { return 1.0 / (1.0 + maxc(c)); }
// 13-tap downsample (Jimenez). The first level uses Karis-weighted partial averages to suppress fireflies / flicker.
fn down13(uv: vec2f, first: bool) -> vec3f {
  let t = 1.0 / vec2f(textureDimensions(srcTex));
  let a = tap(uv + t * vec2f(-2.0, -2.0)); let b = tap(uv + t * vec2f(0.0, -2.0)); let c = tap(uv + t * vec2f(2.0, -2.0));
  let d = tap(uv + t * vec2f(-2.0, 0.0)); let e = tap(uv); let f = tap(uv + t * vec2f(2.0, 0.0));
  let g = tap(uv + t * vec2f(-2.0, 2.0)); let h = tap(uv + t * vec2f(0.0, 2.0)); let i = tap(uv + t * vec2f(2.0, 2.0));
  let j = tap(uv + t * vec2f(-1.0, -1.0)); let k = tap(uv + t * vec2f(1.0, -1.0));
  let l = tap(uv + t * vec2f(-1.0, 1.0)); let m = tap(uv + t * vec2f(1.0, 1.0));
  if (first) {
    let g0 = (j + k + l + m) * 0.25; let g1 = (a + b + d + e) * 0.25; let g2 = (b + c + e + f) * 0.25;
    let g3 = (d + e + g + h) * 0.25; let g4 = (e + f + h + i) * 0.25;
    let w0 = karis(g0) * 0.5; let w1 = karis(g1) * 0.125; let w2 = karis(g2) * 0.125; let w3 = karis(g3) * 0.125; let w4 = karis(g4) * 0.125;
    return max((g0 * w0 + g1 * w1 + g2 * w2 + g3 * w3 + g4 * w4) / (w0 + w1 + w2 + w3 + w4), vec3f(0.0));
  }
  return e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
}
@compute @workgroup_size(8, 8) fn csDownFirst(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dstTex);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  textureStore(dstTex, vec2i(id.xy), vec4f(down13((vec2f(id.xy) + 0.5) / vec2f(dim), true), 1.0));
}
@compute @workgroup_size(8, 8) fn csDown(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dstTex);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  textureStore(dstTex, vec2i(id.xy), vec4f(down13((vec2f(id.xy) + 0.5) / vec2f(dim), false), 1.0));
}
// 3x3 tent upsample of the smaller accumulated level, added to the downsampled level of this size.
@compute @workgroup_size(8, 8) fn csUp(@builtin(global_invocation_id) id: vec3u) {
  let dim = textureDimensions(dstTex);
  if (id.x >= dim.x || id.y >= dim.y) { return; }
  let uv = (vec2f(id.xy) + 0.5) / vec2f(dim);
  let t = 1.0 / vec2f(textureDimensions(srcTex));
  var s = tap(uv) * 4.0;
  s += (tap(uv + t * vec2f(-1.0, 0.0)) + tap(uv + t * vec2f(1.0, 0.0)) + tap(uv + t * vec2f(0.0, -1.0)) + tap(uv + t * vec2f(0.0, 1.0))) * 2.0;
  s += tap(uv + t * vec2f(-1.0, -1.0)) + tap(uv + t * vec2f(1.0, -1.0)) + tap(uv + t * vec2f(-1.0, 1.0)) + tap(uv + t * vec2f(1.0, 1.0));
  textureStore(dstTex, vec2i(id.xy), vec4f(s * (1.0 / 16.0) + textureLoad(addTex, vec2i(id.xy), 0).rgb, 1.0));
}

// ---- 3. final: bloom, AgX tone map (punchy look), vignette, dither ----
fn agx(c: vec3f) -> vec3f {
  let m1 = mat3x3f(0.842479062253094, 0.0423282422610123, 0.0423756549057051,
                   0.0784335999999992, 0.878468636469772, 0.0784336,
                   0.0792237451477643, 0.0791661274605434, 0.879142973793104);
  let m2 = mat3x3f(1.19687900512017, -0.0528968517574562, -0.0529716355144438,
                   -0.0980208811401368, 1.15190312990417, -0.0980434501171241,
                   -0.0990297440797205, -0.0989611768448433, 1.15107367264116);
  var v = m1 * max(c, vec3f(0.0));
  v = (clamp(log2(max(v, vec3f(1e-10))), vec3f(-12.47393), vec3f(4.026069)) + 12.47393) / 16.5;
  let x2 = v * v; let x4 = x2 * x2;
  v = 15.5 * x4 * x2 - 40.14 * x4 * v + 31.96 * x4 - 6.868 * x2 * v + 0.4298 * x2 + 0.1191 * v - 0.00232;
  // look: slope / power / saturation
  v = pow(max(v, vec3f(0.0)), vec3f(1.28));
  let l = dot(v, vec3f(0.2126, 0.7152, 0.0722));
  v = l + 1.32 * (v - l);
  return clamp(m2 * v, vec3f(0.0), vec3f(1.0));
}
@fragment fn fsFinal(in: FSQ) -> @location(0) vec4f {
  let hdr = textureSampleLevel(srcTex, smp, in.uv, 0.0).rgb;
  let bloom = textureSampleLevel(bloomTex, smp, in.uv, 0.0).rgb * (1.0 / 6.0);
  var c = mix(hdr, bloom, pu.a.y) * pu.a.x;
  // gentle vignette
  let q = in.uv - 0.5;
  c *= 1.0 - 0.38 * smoothstep(0.25, 1.0, dot(q, q) * 2.2);
  // by night the eye sees with its rods: what is dim loses its colour to a silvery blue and does not sink into black
  // (the glow of petals, wings and trails is bright enough to keep its own)
  let l = dot(c, vec3f(0.18, 0.62, 0.2));
  c = mix(c, vec3f(0.55, 1.0, 1.75) * (l * (1.3 + 2.4 * exp(-l * 40.0)) + 0.0002), pu.a.z * 0.55 * exp(-l * 14.0));
  c = agx(c);
  // triangular-PDF dither, +-1 LSB, static in screen space (kills banding in sky gradients without shimmer)
  let n = ign(in.pos.xy) + ign(in.pos.xy + vec2f(47.0, 17.0)) - 1.0;
  return vec4f(c + n / 255.0, 1.0);
}
