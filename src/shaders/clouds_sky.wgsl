// Sky composite: baked atmosphere + per-pixel cirrus + sun disc and aureole + the cumulus dome (bicubic, drift-reprojected).
// Fullscreen triangle at the far plane after all opaque geometry (depth test greater-equal against the cleared 0).
#include "common.inc.wgsl"
#include "fsq.inc.wgsl"

struct SU {
  drift: vec4f,   // cumulus drift (world xz, m) since the snapshot of the older dome (xy) and of the newer dome (zw)
  misc: vec4f,    // x = cross-fade older -> newer, yz = cirrus drift (km, streak frame)
  lit: vec4f,     // rgb = what is left of the day's light on the cumulus (1 by day; the domes hold the day's)
};
@group(1) @binding(0) var<uniform> S: SU;
@group(1) @binding(1) var domeA: texture_2d<f32>;     // rgb = cloud radiance (premultiplied), a = transmittance of the sky behind
@group(1) @binding(2) var domeB: texture_2d<f32>;

const REK = 6360.0;
const BR = vec3f(5.8e-3, 13.6e-3, 33.1e-3);
// const BM prepended by JS

fn viewDir(uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let t = G.camFwd.w;
  return normalize(G.camFwd.xyz + G.camRight.xyz * (ndc.x * t * G.screen.x * G.screen.w) + G.camUp.xyz * (ndc.y * t));
}
fn shellT(mu: f32, h: f32) -> f32 { let c = 2.0 * REK * h + h * h; return c / (REK * mu + sqrt(REK * REK * mu * mu + c)); }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }
// Catmull-Rom reconstruction of a dome from 5 bilinear taps (corner taps dropped, weights renormalised).
fn domeCubic(t: texture_2d<f32>, uv: vec2f) -> vec4f {
  let sp = uv * 2048.0;
  let tc = floor(sp - 0.5) + 0.5;
  let f = sp - tc;
  let w0 = f * (-0.5 + f * (1.0 - 0.5 * f));
  let w12 = 1.0 + f * (0.5 - 0.5 * f);            // w1 + w2
  let w3 = f * f * (-0.5 + 0.5 * f);
  let i = 1.0 / 2048.0;
  let t0 = (tc - 1.0) * i; let t3 = (tc + 2.0) * i;
  let t12 = (tc + f * (0.5 + f * (2.0 - 1.5 * f)) / w12) * i;
  let c = textureSampleLevel(t, sampClamp, t12, 0.0);
  let r = textureSampleLevel(t, sampClamp, vec2f(t12.x, t0.y), 0.0) * (w12.x * w0.y) + textureSampleLevel(t, sampClamp, vec2f(t0.x, t12.y), 0.0) * (w0.x * w12.y)
        + c * (w12.x * w12.y)
        + textureSampleLevel(t, sampClamp, vec2f(t3.x, t12.y), 0.0) * (w3.x * w12.y) + textureSampleLevel(t, sampClamp, vec2f(t12.x, t3.y), 0.0) * (w12.x * w3.y);
  // (never far under the middle: beside a sunlit edge the filter would undershoot into a dark blue seam)
  return max(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.7 * c);
}

@fragment fn fs(in: FSQ) -> @location(0) vec4f {
  let d = viewDir(in.uv);
  let mu = max(d.y, 0.0);
  let cs = dot(d, G.sunDir.xyz);
  var col = skyColor(d) + stars(d);

  // ---- high cirrus (9 km), evaluated per pixel so it stays crisp and slides behind the cumulus ----
  let tc = shellT(mu, 9.0);
  let pc = d.xz * tc;
  let q = vec2f(pc.x * 0.819 + pc.y * 0.574, pc.y * 0.819 - pc.x * 0.574) + S.misc.yz;
  let w0 = textureSample(noiseTex, sampRepeat, q * (1.0 / 96.0));                      // r: 24 km patches
  let qs = q + (w0.gb - 0.5) * 6.0;
  let s1 = textureSampleBias(noiseTex, sampRepeat, qs * vec2f(1.0 / 48.0, 1.0 / 8.0), 1.0).g;    // long streaks
  let s2 = textureSampleBias(noiseTex, sampRepeat, qs * vec2f(1.0 / 12.0, 1.0 / 1.5), 1.5).a;    // fine fibres
  let veil = smoothstep(0.5, 0.8, w0.r);
  let cd = veil * smoothstep(0.2, 1.0, s1 * 0.8 + s2 * 0.2 + veil * 0.2);
  let rr = 9.0 / 8.0; let rm = 9.0 / 1.2;
  let Tc = exp(-(BR * ((1.0 - exp(-rr)) / rr) + BM * ((1.0 - exp(-rm)) / rm)) * tc);
  let ca = cd * 0.3;
  let cl0 = G.sunColor.rgb * vec3f(1.0, 1.1, 1.3) * (0.1 + 0.5 * hg(cs, 0.7)) + ambientIrr(vec3f(0.0, 1.0, 0.0)) * 0.5;
  col = mix(col, cl0, ca * Tc);

  // ---- sun: limb-darkened disc + tight aureole (both dimmed by cirrus, hidden by cumulus below) ----
  // By night it is the moon, where the sun stood: larger, paler than its light, and with seas.
  let nt = G.night.w;
  let th = sqrt(max(2.0 - 2.0 * cs, 0.0));                 // angle from the sun centre (rad)
  let rd = th / (0.0085 * (1.0 + 0.9 * nt));
  let disc = smoothstep(1.0, 0.86, rd) * (0.45 + 0.55 * sqrt(max(1.0 - rd * rd, 0.0)));
  var face = G.sunColor.rgb;
  if (nt > 0.0) {
    let seas = textureSampleLevel(noiseTex, sampRepeat, (d.xz - G.sunDir.xz) * 7.0 + vec2f(0.31, 0.62), 0.0).r;
    face = mix(face, vec3f(luma(face)) * vec3f(1.06, 1.0, 0.9) * (0.5 + 0.75 * seas), nt);
  }
  col += (face * (disc * 60.0) + G.sunColor.rgb * (1.6 * exp(-th * 42.0))) * (1.0 - 0.5 * ca);

  // ---- cumulus: cross-fade of the two complete dome snapshots, each shifted by the wind drift since it was
  //      taken (as if all cloud sat on a shell 2 km up); the fade hides what that approximation gets wrong ----
  let pr = d * (shellT(mu, 2.0) * 1000.0);
  let cu = max(mix(domeCubic(domeA, domeUV(normalize(pr - vec3f(S.drift.x, 0.0, S.drift.y)))),
                   domeCubic(domeB, domeUV(normalize(pr - vec3f(S.drift.z, 0.0, S.drift.w)))), S.misc.x), vec4f(0.0));
  // by night the thin edges of a cloud near the moon carry a silver lining (the domes hold the day's broader light)
  let rim = 1.0 + nt * (0.35 + 1.6 * exp(-th * 2.5) * cu.a * (1.0 - min(cu.a, 1.0)) * 4.0);
  col = col * min(cu.a, 1.0) + cu.rgb * S.lit.rgb * rim;
  return vec4f(col, 1.0);
}
