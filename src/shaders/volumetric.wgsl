// VOLUMETRIC LIGHT SHAFTS: sunlight single-scattered in a thin golden haze that pools under and behind the oak.
//   bake (first frame)   the 4096^2 sun shadow map is reduced to two small prefiltered maps:
//                        gap = fraction of sun rays that pass the whole tree, with a mip chain (a shaft is extruded
//                              along the sun ray, so its cross-section is this 2D map: one trilinear fetch at the mip
//                              of the wanted penumbra is an alias-free soft shadow test, crisp below the leaves and
//                              widening with distance);
//                        occ = statistics of the occluder depths (where along the ray the shade begins) and the
//                              occlusion blurred over metres (where the haze pools).
//   march (half res)     per pixel: view ray clipped to the shadow-map box and the scene depth, 12-56 samples of
//                        density * visibility; the ray start is jittered with a 4x4 pattern that is static on screen.
//   blur (half res)      depth-aware de-interleave: a 4x4 box where the samples of a ray lie far apart across the
//                        shafts, narrowing to a 3x3 tent where they do not (looking along the shafts).
//   upsample (full res)  depth-aware 2x2 interpolation evaluated for each of the 4 MSAA depth samples.
// Depth awareness everywhere works on the marched length L: weights compare L, and a neighbour's result is rescaled by
// the ratio of the lengths (a thin blade in front of the haze gets none of the haze behind it).
#include "common.inc.wgsl"
// prepended by volumetric.js: TN, ON = sizes of the gap and occ maps, Z0, Z1 = depth range of the medium in shadow clip space

@group(1) @binding(0) var depthTex: texture_depth_multisampled_2d;   // scene depth (reversed-Z)
@group(1) @binding(1) var srcTex: texture_2d<f32>;                   // previous pass: r = sun in-scatter, g = glow, b = 1 - transmittance, a = L
@group(1) @binding(2) var gapTex: texture_2d<f32>;                   // r = sun transmission through the whole tree
@group(1) @binding(3) var occTex: texture_2d<f32>;                   // r = occluded fraction n, g = n * mean depth, b = n * mean depth^2, a = shade

const NEAR = 0.04;
const MAXSTEPS = 56;
const LAT = 0.98;        // lateral bound of the medium in shadow clip space (1 = edge of the shadow map)
const TOP = 36.0;        // ceiling of the medium (world y)
const ZC = 0.49545;      // shadow clip depth of the oak (centre of the shadow box) ...
const ZK = 9.1667;       // ... and clip depth -> units of 24 m around it
const PEN = 0.011;       // penumbra width per metre behind the leaves (a little wider than the real sun's 0.0093)

// ---------- init ----------
@vertex fn vsBake(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32((i << 1u) & 2u) * 2.0 - 1.0, f32(i & 2u) * 2.0 - 1.0, 0.0, 1.0);
}
// gap map: 1 where the shadow map is empty (one bilinear PCF tap = the 2x2 texels under this one)
@fragment fn fsGap(@builtin(position) p: vec4f) -> @location(0) vec4f {
  return vec4f(textureSampleCompareLevel(shadowTex, shadowSamp, p.xy / TN, 0.9999));
}
// occ map: moments of the occluder depths in this texel's column, and the occlusion blurred with a 5 m gaussian
@fragment fn fsOcc(@builtin(position) p: vec4f) -> @location(0) vec4f {
  let k = i32(SHADOW_RES / ON);
  var s = vec3f(0.0);
  for (var j = 0; j < k; j++) { for (var i = 0; i < k; i++) {
    let z = (textureLoad(shadowTex, vec2i(p.xy) * k + vec2i(i, j), 0) - ZC) * ZK;
    if (z < 2.0) { s += vec3f(1.0, z, z * z); }
  } }
  var g = vec2f(0.0);
  for (var j = -7; j <= 7; j++) { for (var i = -7; i <= 7; i++) {
    let o = vec2f(f32(i), f32(j));
    g += vec2f(1.0 - textureSampleLevel(gapTex, sampClamp, p.xy / ON + o / 32.0, 6.0).r, 1.0) * exp(-dot(o, o) / 22.0);
  } }
  return vec4f(s / f32(k * k), g.x / g.y);
}

// ---------- shared ----------
struct VOut { @builtin(position) pos: vec4f, @location(0) @interpolate(flat) sun: vec3f, @location(1) @interpolate(flat) amb: vec3f };
// Proxy: the far faces of the medium's bounding box, so pixels that cannot see it cost nothing.
@vertex fn vsBox(@location(0) p: vec3f) -> VOut {
  var o: VOut;
  o.pos = G.viewProj * vec4f(p, 1.0);
  // sunlight on the haze: the sun's hue pushed to a saturated amber, so that shafts read gold over green grass and
  // blue sky (the gain is art-directed: far more light than so thin a haze would scatter); cool sky light in the shade
  let s = G.sunColor.rgb / G.sunColor.r;
  o.sun = s * s * (G.sunColor.r * cloudShadow(vec3f(0.0)));
  o.amb = mix(ambientIrr(vec3f(0.0, 1.0, 0.0)), vec3f(0.3), 0.35);
  return o;
}

// View ray through screen position uv (0..1, y down), parametrised by view depth (d has a forward component of 1) and
// clipped to the medium: t0 .. t1. lo + ld * t is the same ray in shadow clip space.
struct Ray { d: vec3f, lo: vec3f, ld: vec3f, t0: f32, t1: f32 };
fn viewRay(uv: vec2f) -> Ray {
  var r: Ray;
  let n = (uv * 2.0 - 1.0) * vec2f(G.screen.x * G.screen.w, -1.0) * G.camFwd.w;
  r.d = G.camFwd.xyz + G.camRight.xyz * n.x + G.camUp.xyz * n.y;
  r.lo = (G.shadowVP * vec4f(G.camPos.xyz, 1.0)).xyz;
  let ld = (G.shadowVP * vec4f(r.d, 0.0)).xyz;
  r.ld = ld;
  let inv = 1.0 / select(ld, vec3f(1e-9), abs(ld) < vec3f(1e-9));
  let a = (vec3f(-LAT, -LAT, Z0) - r.lo) * inv;
  let b = (vec3f(LAT, LAT, Z1) - r.lo) * inv;
  let mn = min(a, b); let mx = max(a, b);
  let c = (TOP - G.camPos.y) / select(r.d.y, 1e-9, abs(r.d.y) < 1e-9);
  r.t0 = max(max(max(mn.x, mn.y), max(mn.z, 0.0)), select(-1e9, c, r.d.y < 0.0));
  r.t1 = min(min(min(mx.x, mx.y), mx.z), select(1e9, c, r.d.y > 0.0));
  return r;
}
fn viewZ(depth: f32) -> f32 { return NEAR / max(depth, 1e-6); }
// Number of samples for a marched length L (view depth) of a ray with |d| = len: at most ~0.8 m apart.
fn stepsFor(L: f32, len: f32) -> i32 { return clamp(i32(L * len * 1.25) + 1, 12, MAXSTEPS); }

// ---------- 1. ray march (half resolution) ----------
@fragment fn fsMarch(in: VOut) -> @location(0) vec4f {
  let hp = vec2i(in.pos.xy);
  let fp = hp * 2;
  let m = vec2i(G.screen.xy) - 1;
  // one depth sample from each of the 4 pixels under this one; odd pixels march to the nearest, even to the farthest,
  // so both sides of every depth edge exist in any 2x2 neighbourhood
  let d0 = textureLoad(depthTex, min(fp, m), 0);
  let d1 = textureLoad(depthTex, min(fp + vec2i(1, 0), m), 1);
  let d2 = textureLoad(depthTex, min(fp + vec2i(0, 1), m), 2);
  let d3 = textureLoad(depthTex, min(fp + vec2i(1, 1), m), 3);
  let odd = (hp.x + hp.y) & 1;
  let depth = select(min(min(d0, d1), min(d2, d3)), max(max(d0, d1), max(d2, d3)), odd == 1);
  let r = viewRay(in.pos.xy * 2.0 * G.screen.zw);
  let L = min(r.t1, viewZ(depth)) - r.t0;
  if (L <= 0.0) { return vec4f(0.0); }
  // 4x4 jitter, ordered so that every 3x3 tent and every 4x4 box of pixels holds an even spread of ray offsets
  var J = array<f32, 16>(0.0, 4.0, 2.0, 6.0, 12.0, 8.0, 14.0, 10.0, 3.0, 7.0, 1.0, 5.0, 15.0, 11.0, 13.0, 9.0);
  let len = length(r.d);
  let steps = stepsFor(L, len);
  let dt = L / f32(steps);
  let t = r.t0 + dt * (J[(hp.x & 3) + (hp.y & 3) * 4] + 0.5) / 16.0;
  var p = G.camPos.xyz + r.d * t; let dp = r.d * dt;
  var lp = r.lo + r.ld * t; let dlp = r.ld * dt;
  // height above the ground, linear along the ray between the terrain under its two ends
  let pe = G.camPos.xyz + r.d * (r.t0 + L);
  let g0 = terrainH((pe - r.d * L).xz);
  let dg = (terrainH(pe.xz) - g0) / L;
  var h = p.y - g0 - dg * (t - r.t0); let dh = dp.y - dg * dt;
  // height profile = ground mist + a taller soft column; the exponentials advance by a constant factor per step
  var e1 = exp(-0.4 * h); let q1 = exp(-0.4 * dh);
  var e2 = exp(-0.11 * h); let q2 = exp(-0.11 * dh);
  // smallest footprint of a shadow lookup (m): 1.5 half-res pixels wide and 1/8 of the step across the shafts
  var wp = t * len * G.misc.x * 3.0; let dwp = dt * len * G.misc.x * 3.0;
  let ws = length(dlp.xy) * 3.0;
  var tm = t * len; let dtm = dt * len;
  // slow wisps: three noise fields cross-fade into each other while drifting downwind
  let tw = G.camPos.w;
  let drift = vec3f(G.wind.x, 0.12, G.wind.y) * (tw * 0.022);
  let wk = 0.5 + 0.5 * sin(tw * 0.11 + vec3f(0.0, 2.094, 4.189));
  var S = vec2f(0.0); var tau = 0.0;
  for (var i = 0; i < steps; i++) {
    // envelope: fades to nothing toward every face of the shadow-map box and right in front of the eye (no film over
    // near leaves), thins out away from the oak
    let env = (1.0 - smoothstep(0.4, 0.94, dot(lp.xy, lp.xy))) * saturate((lp.z - Z0) * 25.0) * saturate((Z1 - lp.z) * 8.0)
            * smoothstep(0.5, 9.0, tm) * (0.6 * e1 + e2) / (1.0 + dot(p.xz, p.xz) * (1.0 / 1800.0));
    if (env > 0.002) {
      let uv = lp.xy * vec2f(0.5, -0.5) + 0.5;
      let oc = textureSampleLevel(occTex, sampClamp, uv, 1.5);
      let n = max(oc.r, 1e-4);
      let mu = oc.g / n;
      // depth behind the mean occluder (units of 24 m); the shade sets in as a ramp across the spread of the depths
      let zr = (lp.z - ZC) * ZK - mu;
      let on = saturate(zr / (3.46 * sqrt(max(oc.b / n - mu * mu, 0.0)) + 0.12) + 0.5);
      let dz = max(zr, 0.0) * 24.0;
      let shade = oc.a * on;
      var vis = 1.0;
      if (on > 0.0) {      // (in front of the leaves all is lit)
        // the shafts sway with the leaves exactly as the baked ground shadow does (shadowGroundH): the same noise, looked
        // up where this sun ray lands, displaces the shadow test in proportion to the distance from the canopy
        let wob = textureSampleLevel(noiseTex, sampRepeat, (p.xz - G.sunDir.xz * (h / G.sunDir.y)) * 0.11 + tw * vec2f(0.21, 0.16), 0.0).rg - 0.5;
        let o = vec2f(wob.y, -wob.x * G.sunDir.y) * (dz * G.wind.z * (0.02 / 144.0));
        let w = max(max(PEN * dz + 0.03, wp), ws);
        vis = 1.0 - (1.0 - textureSampleLevel(gapTex, sampClamp, uv + o, log2(w * (TN / 48.0))).r) * on;
      }
      let nz = dot(textureSampleLevel(noise3Tex, sampRepeat, p * vec3f(0.043, 0.075, 0.043) - drift, 0.0).rgb, wk) * (1.0 / 1.5);
      // density: the haze hangs in the still air of the shade; the lit air around it stays almost clear
      let rho = env * (0.25 + 1.9 * smoothstep(0.36, 0.64, nz)) * (0.16 + shade * shade * 1.7);
      S += rho * vec2f(vis, 1.0 - shade); tau += rho;
    }
    p += dp; lp += dlp; h += dh; e1 *= q1; e2 *= q2; wp += dwp; tm += dtm;
  }
  // phase: Henyey-Greenstein forward lobe (g = 0.7, peak clamped 14 degrees off the sun) plus an isotropic part
  // (seen from above the haze would lie like a pool of sand around the oak: from up there it is thin)
  S *= mix(1.0, 0.3, smoothstep(3.0, 11.0, G.camPos.y - terrainH(G.camPos.xz)) * smoothstep(0.08, -0.1, r.d.y / len));
  let c = min(dot(r.d, G.sunDir.xyz) / len, 0.97);
  let ph = 0.51 / pow(1.49 - 1.4 * c, 1.5) + 1.6;
  // ... and from across the meadow it must not stand around the oak like a dome
  let away = mix(1.0, mix(0.75, 0.42, G.night.w), smoothstep(22.0, 60.0, length(G.camPos.xz)));
  S *= away;
  let A = 1.0 - exp(-tau * dtm * 0.012 * away);
  // the eye sees the scattering points through, on average, about half of the haze
  return vec4f(S * (dtm * vec2f(ph, 1.0) * (1.0 - 0.5 * A)), A, L);
}

// ---------- 2. de-interleave (half resolution) ----------
@fragment fn fsBlur(in: VOut) -> @location(0) vec4f {
  let p = vec2i(in.pos.xy);
  let m = vec2i(textureDimensions(srcTex)) - 1;
  let c = textureLoad(srcTex, p, 0);
  if (c.w <= 0.0) { return vec4f(0.0); }
  // how far apart, in shadow footprints, the samples of this ray lie across the shafts: beyond ~1 the 16 offsets of a
  // 4x4 block are needed, below it a 3x3 tent (4 offsets) is enough and keeps the shafts crisp
  let r = viewRay(in.pos.xy * 2.0 * G.screen.zw);
  let len = length(r.d);
  let k = smoothstep(0.25, 0.75, length(r.ld.xy) * c.w / f32(stepsFor(c.w, len)) / ((r.t0 + 0.5 * c.w) * len * G.misc.x));
  var acc = vec3f(0.0); var ws = 0.0;
  for (var j = -2; j <= 2; j++) { for (var i = -2; i <= 2; i++) {
    let s = textureLoad(srcTex, clamp(p + vec2i(i, j), vec2i(0), m), 0);
    let rel = (c.w - s.w) / (max(c.w, s.w) + 0.05);
    let a = vec2f(abs(vec2i(i, j)));
    let wt = max(2.0 - a, vec2f(0.0)) * 2.0 * step(a, vec2f(1.0));
    let wb = 2.0 - floor(a * 0.5);
    let w = mix(wt.x * wt.y, wb.x * wb.y, k) * exp(-16.0 * rel * rel);
    ws += w;
    acc += s.xyz * (w * min(c.w / max(s.w, 1e-4), 1.5));
  } }
  return vec4f(acc / ws, c.w);
}

// ---------- 3. upsample (full resolution) ----------
@fragment fn fsUp(in: VOut) -> @location(0) vec4f {
  let r = viewRay(in.pos.xy * G.screen.zw);
  let span = r.t1 - r.t0;
  if (span <= 0.0) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let q = in.pos.xy * 0.5 - 0.5;
  let b = vec2i(floor(q)); let f = fract(q);
  let m = vec2i(textureDimensions(srcTex)) - 1;
  let c0 = textureLoad(srcTex, clamp(b, vec2i(0), m), 0);
  let c1 = textureLoad(srcTex, clamp(b + vec2i(1, 0), vec2i(0), m), 0);
  let c2 = textureLoad(srcTex, clamp(b + vec2i(0, 1), vec2i(0), m), 0);
  let c3 = textureLoad(srcTex, clamp(b + vec2i(1, 1), vec2i(0), m), 0);
  let bw = vec4f((1.0 - f.x) * (1.0 - f.y), f.x * (1.0 - f.y), (1.0 - f.x) * f.y, f.x * f.y);
  let Lj = vec4f(c0.w, c1.w, c2.w, c3.w);
  if (all(Lj <= vec4f(0.0))) { return vec4f(0.0, 0.0, 0.0, 1.0); }
  let M = mat4x3f(c0.xyz, c1.xyz, c2.xyz, c3.xyz);
  var acc = vec3f(0.0);
  let px = vec2i(in.pos.xy);
  for (var i = 0; i < 4; i++) {
    let Li = clamp(viewZ(textureLoad(depthTex, px, i)) - r.t0, 0.0, span);
    let rel = (Li - Lj) / (max(vec4f(Li), Lj) + 0.05);
    let w = bw * (exp(-16.0 * rel * rel) + 1e-4);
    acc += M * (w * min(Li / max(Lj, vec4f(1e-4)), vec4f(1.5))) / dot(w, vec4f(1.0));
  }
  acc *= 0.25;
  // gold shafts + their soft warm glow in the air around them + cool sky light, behind the global fog between the eye
  // and the volume; the haze itself dims what lies behind it only slightly
  let fogT = fogTransmittance(G.camPos.xyz + r.d * r.t0);
  return vec4f((in.sun * (acc.x * 0.016 + acc.y * 0.003) + in.amb * acc.z * 0.5) * fogT, 1.0 - 0.5 * acc.z);
}
