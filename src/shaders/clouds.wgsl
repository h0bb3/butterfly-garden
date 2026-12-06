// Cloud dome march. Every frame 1/16 of a 2048^2 hemi-octahedral dome (sixteen 8-row stripes, 262144 rays) is marched
// from a fixed origin on the meadow through the baked cumulus field; 16 frames complete one time-coherent snapshot.
// (Stripes instead of a 4x4 texel interleave: contiguous writes and coherent fetches make the pass ~2x cheaper.)
// Output: rgb = cloud radiance (premultiplied by opacity, aerial perspective included), a = transmittance of what is behind.
#include "common.inc.wgsl"
#include "clouds_field.inc.wgsl"

struct CU {
  off: vec4f,     // x = field drift (m along a) at the snapshot time, y = snapshot time (s), z = drift now (shadow pass)
  sun: vec4f,     // rgb = sunlight at the cloud layer (irradiance / PI)
  ph: vec4u,      // x = which of the 16 stripe sets this frame marches
};
@group(1) @binding(0) var<uniform> U: CU;
@group(1) @binding(1) var volD: texture_3d<f32>;   // shape: r = field, g = skip distance (rg8, mips)
@group(1) @binding(2) var volL: texture_3d<f32>;   // light: density integrals toward the sun / up / down, mean field of the surroundings
@group(1) @binding(3) var volN: texture_3d<f32>;   // detail puffs at 4, 8, 16, 2 cells per tile (mips)
@group(1) @binding(4) var smpV: sampler;           // linear, repeat u/v, clamp w
@group(1) @binding(5) var dome: texture_storage_2d<rgba16float, write>;

const SUNW = vec3f(WD.x * SF.x, SF.z, WD.y * SF.x);   // world-space direction to the sun
const SUVW = SF / vec3f(CL, CL, CTH);                 // ... per metre in volume coordinates
const REK = 6360.0;                                   // planet radius (km): the layer is a spherical shell
const TMAX = 120.0;                                   // km
const HAZE = 2.2;                                     // aerial perspective strength (1 = physical clear air)
const DT1 = 600.0;                                    // detail tile sizes (m); must divide CL
const DT2 = 120.0;
const W1 = vec4f(0.34, 0.2, 0.13, 0.0);               // erosion weights of the 150 / 75 / 37 m puffs (sum with W2 = 1)
const W2 = vec4f(0.1, 0.07, 0.04, 0.12);              // ... 30 / 15 / 7.5 / 60 m
const DL = 70.0;                                      // reach of the local (detail) self-shadow sample (m)
const BR = vec3f(5.8e-3, 13.6e-3, 33.1e-3);           // Rayleigh extinction per km (BM = Mie, prepended by JS)

fn shellT(mu: f32, h: f32) -> f32 { let c = 2.0 * REK * h + h * h; return c / (REK * mu + sqrt(REK * REK * mu * mu + c)); }
fn altAt(mu: f32, t: f32) -> f32 { let c = 2.0 * REK * mu * t + t * t; return c / (sqrt(REK * REK + c) + REK); }
fn hg(c: f32, g: f32) -> f32 { let g2 = g * g; return (1.0 - g2) / (4.0 * PI * pow(1.0 + g2 - 2.0 * g * c, 1.5)); }

@compute @workgroup_size(8, 8)
fn march(@builtin(global_invocation_id) id: vec3u) {
  let px = vec2i(id.xy + vec2u(0u, (id.y >> 3u) * 120u + U.ph.x * 8u));
  let d = domeDir((vec2f(px) + 0.5) / 2048.0);
  let mu = d.y;
  var L = vec3f(0.0); var A = 0.0; var T = 1.0;
  let t0 = shellT(max(mu, 0.0), CH0 * 0.001);
  if (mu > 0.0 && t0 < TMAX) {
    let t1 = min(shellT(mu, CH1 * 0.001), TMAX);
    let sky = skyDay(d);                                  // (the domes hold the day's light: see skyDay)
    let cs = dot(d, SUNW);
    let phase = PI * mix(hg(cs, 0.72), hg(cs, -0.25), 0.3);
    let ambT = ambientDay(vec3f(0.0, 1.0, 0.0));
    let ambB = ambT * 0.4 + U.sun.rgb * 0.03;
    var t = t0;
    for (var i = 0; i < 1200; i++) {
      if (t >= t1 || T < 0.01) { break; }
      let h = altAt(mu, t);
      let hn = (h * 1000.0 - CH0) / CTH;
      let F = toField(d.xz * (t * 1000.0)) - vec2f(U.off.x, 0.0);
      let uvw = vec3f(F / CL, hn);
      let ds = max(5.0, t * 1.5);                            // in-cloud step (m)
      let lod = max(log2(ds / 94.0), 0.0);
      let v = textureSampleLevel(volD, smpV, uvw, lod).rg;
      let f = v.r * FSPAN + FLO;
      let smin = ds * 0.15;                  // the floor grows so that grazing rays still get through
      var st = max(max(v.g * DMAX - 130.0, -0.4 * f), smin);
      if (f > 0.0) {
        let pn = vec3f(F, hn * CTH - U.off.y * 1.5);
        let l1 = max(log2(ds / (DT1 / 64.0)) - 1.5, 0.0);
        let er = erosion(hn);
        let e1 = 1.0 - dot(textureSampleLevel(volN, sampRepeat, pn / DT1, l1), W1);
        var fd = f - er * (e1 - 0.33);                           // upper bound: the fine puffs can add back at most 0.33
        var p2 = 0.0;
        if (fd > 0.0) {
          p2 = dot(textureSampleLevel(volN, sampRepeat, pn / DT2, max(log2(ds / (DT2 / 64.0)) - 1.5, 0.0)), W2);
          fd = f - er * (e1 - p2);
        }
        st = max(-0.25 * fd, smin);
        if (fd > 0.0) {
          st = max(ds, smin);
          // sunlight: optical depth = eroded detail over the next DL metres toward the sun (two samples) + baked far field beyond
          let us = uvw + SUVW * DL;
          let ea = 1.0 - dot(textureSampleLevel(volN, sampRepeat, (pn + SF * (0.3 * DL)) / DT1, l1), W1);
          let eb = 1.0 - dot(textureSampleLevel(volN, sampRepeat, (pn + SF * DL) / DT1, l1), W1);
          let fb = textureSampleLevel(volD, smpV, us, lod).r * FSPAN + FLO;
          let da = densOf(mix(f, fb, 0.3) - er * (ea - p2), hn);
          let db = densOf(fb - er * (eb - p2), us.z);
          let lv = textureSampleLevel(volL, smpV, us, 0.0);
          // far away the density ramp widens to the texel footprint (anti-aliased silhouettes); tiny clouds are thin wisps, not solid blobs
          let dens = densOf(fd * min(RAMP / (0.45 * ds), 1.0), hn) * (0.1 + 0.9 * smoothstep(-100.0, -40.0, lv.w));
          let od = SIGMA * (DL * (0.15 * dens + 0.5 * da + 0.35 * db) + 0.45 * lv.x / ODS);
          let cr = mix(1.1, 0.6, saturate(1.6 * (e1 - p2) - 0.45));    // creases between the puffs are occluded
          let sunL = U.sun.rgb * (cr * (phase * exp(-od) + 0.75 * exp(-0.45 * od) + 0.1 * exp(-0.09 * od)));
          let amb = cr * (ambT * (1.2 * exp(-0.15 * lv.y * (SIGMA / ODS))) + ambB * exp(-0.15 * lv.z * (SIGMA / ODS)));
          let a = 1.0 - exp(-dens * SIGMA * st);
          // aerial perspective: with distance the cloud takes on the atmosphere colour (per channel), then dissolves
          let rr = h / 8.0; let rm = h / 1.2;
          let Tc = exp(-(BR * ((1.0 - exp(-rr)) / rr) + BM * ((1.0 - exp(-rm)) / rm)) * (HAZE * t));
          let w = T * a * (1.0 - smoothstep(60.0, TMAX, t));
          L += w * mix(sky, sunL + amb, Tc);
          A += w;
          T *= 1.0 - a;
        }
      }
      t += st * 0.001;
    }
  }
  if (T < 0.01) { L /= 1.0 - T; A /= 1.0 - T; }             // the march stopped at 99 % opacity: call it opaque
  textureStore(dome, px, vec4f(L, 1.0 - A));
}
