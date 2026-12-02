// Init-time atmosphere bake (the sun never moves, so the sky is a static lookup).
// JS prepends:  const SUN = vec3f(..);  const I0 = vec3f(..);  const MIE = f32;
// Passes: fsMS (multiple-scattering LUT over altitude) -> fsSky (sky radiance, lat-long) -> fsIrr (irradiance / PI by normal)
#include "fsq.inc.wgsl"
@group(0) @binding(0) var srcTex: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;

const PI = 3.141592653589793;
const RG = 6360.0;   // km
const RT = 6460.0;
const BR = vec3f(5.802e-3, 13.558e-3, 33.1e-3);
const BMS = 3.996e-3;
const BME = 4.44e-3;
const BO = vec3f(0.65e-3, 1.881e-3, 0.085e-3);
const GALB = vec3f(0.10, 0.17, 0.05);
const MIE_TINT = vec3f(1.0, 0.84, 0.62);   // art direction: golden forward-scatter haze around the sun

fn dens(h: f32) -> vec3f { return vec3f(exp(-h / 8.0), exp(-h / 1.2) * MIE, max(0.0, 1.0 - abs(h - 25.0) / 15.0)); }
fn sphere(o: vec3f, d: vec3f, r: f32) -> vec2f {
  let b = dot(o, d); let q = b * b - (dot(o, o) - r * r);
  if (q < 0.0) { return vec2f(-1.0); }
  let s = sqrt(q);
  return vec2f(-b - s, -b + s);
}
fn sunT(p: vec3f) -> vec3f {
  if (sphere(p, SUN, RG).x > 0.0) { return vec3f(0.0); }
  let tm = sphere(p, SUN, RT).y;
  var od = vec3f(0.0);
  for (var i = 0; i < 32; i++) {
    let u = (f32(i) + 0.5) / 32.0;
    od += dens(length(p + SUN * (tm * u * u)) - RG) * (2.0 * tm * u / 32.0);
  }
  return exp(-(BR * od.x + vec3f(BME) * od.y + BO * od.z));
}
fn phaseR(c: f32) -> f32 { return 3.0 / (16.0 * PI) * (1.0 + c * c); }
fn phaseM(c: f32) -> f32 {
  let g = 0.8; let g2 = g * g;
  return 3.0 / (8.0 * PI) * ((1.0 - g2) * (1.0 + c * c)) / ((2.0 + g2) * pow(1.0 + g2 - 2.0 * g * c, 1.5));
}

@fragment fn fsMS(in: FSQ) -> @location(0) vec4f {
  let h = 100.0 * in.uv.x * in.uv.x;
  let o = vec3f(0.0, RG + max(h, 0.002), 0.0);
  var L2 = vec3f(0.0); var F = vec3f(0.0);
  for (var k = 0; k < 64; k++) {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / 64.0;
    let r = sqrt(1.0 - z * z); let a = f32(k) * 2.39996323;
    let d = vec3f(r * cos(a), z, r * sin(a));
    let tg = sphere(o, d, RG);
    var tm = sphere(o, d, RT).y;
    let hit = tg.x > 0.0;
    if (hit) { tm = tg.x; }
    var T = vec3f(1.0);
    for (var i = 0; i < 24; i++) {
      let u = (f32(i) + 0.5) / 24.0;
      let p = o + d * (tm * u * u); let dt = 2.0 * tm * u / 24.0;
      let dn = dens(length(p) - RG);
      let ss = BR * dn.x + vec3f(BMS * dn.y);
      let e = BR * dn.x + vec3f(BME * dn.y) + BO * dn.z;
      let Ts = exp(-e * dt);
      let w = T * (1.0 - Ts) / max(e, vec3f(1e-9));
      L2 += w * ss * sunT(p) / (4.0 * PI);
      F += w * ss;
      T *= Ts;
    }
    if (hit) { let p = o + d * tm; let n = normalize(p); L2 += T * GALB / PI * max(dot(n, SUN), 0.0) * sunT(p + n * 0.002); }
  }
  return vec4f((L2 / 64.0) / (vec3f(1.0) - F / 64.0), 1.0);
}

fn skyDir(uv: vec2f) -> vec3f {
  let az = (uv.x - 0.5) * 2.0 * PI;
  let s = uv.y * 2.0 - 1.0;
  let el = sign(s) * s * s * (PI * 0.5);
  return vec3f(cos(az) * cos(el), sin(el), sin(az) * cos(el));
}

@fragment fn fsSky(in: FSQ) -> @location(0) vec4f {
  let d = skyDir(in.uv);
  let o = vec3f(0.0, RG + 0.25, 0.0);
  let tg = sphere(o, d, RG);
  var tm = sphere(o, d, RT).y;
  let hit = tg.x > 0.0;
  if (hit) { tm = tg.x; }
  let c = dot(d, SUN);
  var T = vec3f(1.0); var L = vec3f(0.0);
  for (var i = 0; i < 64; i++) {
    let u = (f32(i) + 0.5) / 64.0;
    let p = o + d * (tm * u * u); let dt = 2.0 * tm * u / 64.0;
    let h = length(p) - RG;
    let dn = dens(h);
    let sR = BR * dn.x; let sM = BMS * dn.y;
    let e = sR + vec3f(BME * dn.y) + BO * dn.z;
    let ms = textureSampleLevel(srcTex, smp, vec2f(clamp(sqrt(max(h, 0.0) / 100.0), 0.016, 0.984), 0.5), 0.0).rgb;
    let S = (sR * phaseR(c) + MIE_TINT * (sM * phaseM(c))) * sunT(p) + (sR + vec3f(sM)) * ms;
    let Ts = exp(-e * dt);
    L += T * S * (1.0 - Ts) / max(e, vec3f(1e-9));
    T *= Ts;
  }
  if (hit) { let p = o + d * tm; let n = normalize(p); L += T * GALB / PI * (max(dot(n, SUN), 0.0) * sunT(p + n * 0.002) + 0.2); }
  return vec4f(L * I0, 1.0);
}

@fragment fn fsIrr(in: FSQ) -> @location(0) vec4f {
  let az = (in.uv.x - 0.5) * 2.0 * PI;
  let y = clamp(in.uv.y * 2.0 - 1.0, -1.0, 1.0);
  let rr = sqrt(1.0 - y * y);
  let n = vec3f(cos(az) * rr, y, sin(az) * rr);
  var E = vec3f(0.0);
  const NS = 1024;
  for (var k = 0; k < NS; k++) {
    let z = 1.0 - (2.0 * f32(k) + 1.0) / f32(NS);
    let r = sqrt(1.0 - z * z); let a = f32(k) * 2.39996323;
    let w = vec3f(r * cos(a), z, r * sin(a));
    let ev = asin(w.y) * (2.0 / PI);
    let uv = vec2f(atan2(w.z, w.x) / (2.0 * PI) + 0.5, clamp(0.5 + 0.5 * sign(ev) * sqrt(abs(ev)), 0.004, 0.996));
    E += textureSampleLevel(srcTex, smp, uv, 0.0).rgb * max(dot(n, w), 0.0);
  }
  return vec4f(E * (4.0 / f32(NS)), 1.0);
}
