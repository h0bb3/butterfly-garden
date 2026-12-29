// Boulders: world-space mesh (position, normal, cavity, height above the soil) with triplanar procedural weathering.
#include "common.inc.wgsl"

struct VOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) e: vec2f };

@vertex fn vs(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) e: vec2f) -> VOut {
  return VOut(G.viewProj * vec4f(p, 1.0), p, n, e);
}

fn tri(p: vec3f, w: vec3f, s: f32) -> vec4f {
  return textureSample(noiseTex, sampRepeat, p.zy * s) * w.x + textureSample(noiseTex, sampRepeat, p.xz * s + 0.37) * w.y
       + textureSample(noiseTex, sampRepeat, p.xy * s + 0.71) * w.z;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let ng = normalize(in.n);
  let wp = in.wp;
  let V = normalize(G.camPos.xyz - wp);
  var w = pow(abs(ng), vec3f(4.0)); w /= w.x + w.y + w.z;
  let m1 = tri(wp, w, 0.43);                 // r 58 cm, g 29 cm, b cells 29 cm, a 7 cm
  let m2 = tri(wp, w, 2.7);                  // r 9 cm, g 4.6 cm, b cells 4.6 cm, a 1.2 cm
  let m3 = tri(wp, w, 11.0);                 // grain: r 2.3 cm, g 1.1 cm, a 3 mm
  let cav = in.e.x; let hA = in.e.y;
  // strata: thin beds across a tilted axis, warped by the broad noise
  let sa = dot(wp, vec3f(0.17, 0.95, 0.26)) + (m1.r - 0.5) * 0.35;
  let st = textureSample(noiseTex, sampRepeat, vec2f(sa * 1.3, sa * 0.21 + 0.4));
  let pit = smoothstep(0.42, 0.2, m2.b + (m3.r - 0.5) * 0.35);                                        // weathering pits
  let crack = (1.0 - smoothstep(0.0, 0.02, abs(m2.g - 0.5))) * smoothstep(0.6, 0.75, m1.a);   // a few hairline cracks
  // lichen crusts and moss cushions
  let up = ng.y * 0.5 + 0.5;
  let li = smoothstep(0.58, 0.68, m2.r * 0.55 + m1.b * 0.16 + m3.r * 0.22 + up * 0.06) * smoothstep(0.03, 0.2, hA);
  let north = max(dot(ng.xz, -normalize(G.sunDir.xz)), 0.0);
  let mo = smoothstep(0.50, 0.60, ng.y * 0.5 + north * 0.16 + (m1.r - 0.5) * 0.55 + (0.5 - cav) * 0.5 + (m2.b - 0.6) * 0.45 + (m2.a - 0.5) * 0.25 + (m3.r - 0.5) * 0.2 + 0.1) * (1.0 - li * 0.7);
  // bump from the height field (surface-gradient form of screen-space bump mapping: no extra fetches)
  let h = m1.a * 0.022 + m2.r * 0.009 + m2.a * 0.005 + st.g * 0.008 - crack * 0.006 - pit * 0.006 + li * (0.002 + 0.002 * m3.g) + mo * (0.012 + m2.a * 0.008 + m3.g * 0.004) + (m3.r * 0.6 + m3.a * 0.4) * 0.0035 * (1.0 - mo);
  let dpx = dpdx(wp); let dpy = dpdy(wp);
  let r1 = cross(dpy, ng); let r2 = cross(ng, dpx);
  let det = dot(dpx, r1);
  let n = normalize(abs(det) * ng - sign(det) * (dpdx(h) * r1 + dpdy(h) * r2));

  // --- albedo ---
  var alb = mix(vec3f(0.105, 0.102, 0.098), vec3f(0.19, 0.182, 0.168), m1.r * 0.6 + st.g * 0.4);
  alb = mix(alb, alb * vec3f(1.12, 0.97, 0.84), smoothstep(0.45, 0.75, m1.g) * 0.35);         // iron staining
  alb *= (0.55 + 0.45 * m2.a + 0.45 * m3.g) * (0.8 + 0.4 * m3.a) * (1.0 - 0.3 * smoothstep(0.66, 0.74, m2.r)) * (1.0 - 0.5 * crack) * (1.0 - 0.4 * pit) * (0.5 + 0.5 * smoothstep(0.1, 0.6, cav));
  alb = mix(alb, mix(vec3f(0.21, 0.225, 0.175), vec3f(0.24, 0.20, 0.09), smoothstep(0.62, 0.7, m1.a)) * (0.45 + 0.6 * m2.a + 0.4 * m3.r), li * 0.6);
  let mossC = mix(vec3f(0.045, 0.072, 0.02), vec3f(0.095, 0.14, 0.035), m2.a * 0.3 + m3.g * 0.4 + m2.r * 0.3) * (0.6 + 0.6 * m1.a);
  alb = mix(alb, mossC, mo);
  // damp, soil-stained band at the base
  let base = 1.0 - smoothstep(0.0, 0.32, hA + (m1.g - 0.5) * 0.25);
  alb = mix(alb, alb * vec3f(0.55, 0.50, 0.44), base);
  alb = mix(alb, vec3f(0.045, 0.031, 0.019) * (0.7 + 0.6 * m2.a), smoothstep(0.09, 0.0, hA + (m2.r - 0.5) * 0.08) * 0.85);

  // --- light ---
  let L = G.sunDir.xyz;
  let ao = (0.4 + 0.6 * smoothstep(0.05, 0.7, cav)) * mix(0.3, 1.0, smoothstep(-0.03, 0.45, hA)) * (1.0 - 0.4 * crack) * (1.0 - 0.3 * pit) * (1.0 - 0.25 * mo * (1.0 - smoothstep(0.5, 0.75, mo)));
  let gl = dot(ng, L);
  let sun = G.sunColor.rgb * (shadowMap(wp + ng * 0.03, ng) * cloudShadow(wp) * smoothstep(0.0, 0.28, gl));   // fade out before the shadow map's grazing-angle acne
  let ndl = max(dot(n, L), 0.0);
  var col = alb * (sun * ndl + ambientIrr(n) * ao);
  // velvet rim on moss, faint grazing sheen on bare stone
  let fz = pow(1.0 - saturate(dot(n, V)), 4.0);
  col += sun * (mossC * mo * fz * 0.9 + pow(max(dot(n, normalize(L + V)), 0.0), 24.0) * 0.03 * (1.0 - mo) * ndl);
  return vec4f(applyFog(col, wp), 1.0);
}
