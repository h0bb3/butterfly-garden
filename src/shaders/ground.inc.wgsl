// ===== Land outside the meadow, shared by ground.wgsl and backdrop.wgsl: far height field, forest light map, shading =====
// landTex covers [-640, 640]^2 and is baked once by backdrop.js:
//   r = shadow-horizon height: a point lower than this is shaded from the sun by forest / hills further sunward
//   g = canopy height above the ground (0 in the open)
@group(1) @binding(0) var landTex: texture_2d<f32>;

// Noise with an explicit, spacing-driven mip (sp = sample spacing in metres) so vertex and fragment lookups stay stable.
fn nzL(p: vec2f, f: f32, sp: f32) -> vec4f { return textureSampleLevel(noiseTex, sampRepeat, p * f, log2(max(sp * f * 512.0, 1.0))); }

// Procedural terrain beyond the height map: rolling forested hills, then a ring of mountains several km out.
fn farH(p: vec2f, sp: f32) -> f32 {
  let r = length(p);
  let a = nzL(p + vec2f(700.0, 2100.0), 1.0 / 3200.0, sp).r;
  let b = nzL(p, 1.0 / 700.0, sp).g;
  var h = 6.0 + 40.0 * smoothstep(256.0, 2500.0, r) + (a - 0.42) * (30.0 + 150.0 * smoothstep(250.0, 1600.0, r)) + (b - 0.5) * 14.0;
  let env = smoothstep(1500.0, 5200.0, r);
  if (env > 0.0) {
    let m = nzL(p + vec2f(5000.0, 0.0), 1.0 / 26000.0, sp);
    let d = nzL(p, 1.0 / 6100.0, sp).g;
    let q = saturate(1.0 - abs(m.r - 0.5) * 3.2);
    h += env * (160.0 + (q * q * 950.0 + (1.0 - abs(d - 0.5) * 3.0) * 170.0 * (0.3 + q)) * (0.3 + 1.4 * m.g));
  }
  return h;
}
// The height map inside, the procedural land outside, blended over the outer 50 m of the map.
fn landH(xz: vec2f, sp: f32) -> f32 {
  let w = smoothstep(200.0, 252.0, max(abs(xz.x), abs(xz.y)));
  var h = 0.0;
  if (w < 1.0) { h = terrainH(xz); }
  if (w > 0.0) { h = mix(h, farH(xz, sp), w); }
  return h;
}
// Far forest as a height field: canopy thickness above the ground h. The mesh carries the broad lumps (groups of
// crowns); the single crowns are shaded per pixel in backdrop.wgsl. Instanced trees stand in front of it, out to ~345 m.
fn canopyK(p: vec2f, h: f32) -> f32 { return smoothstep(262.0, 335.0, length(p)) * (1.0 - smoothstep(380.0, 600.0, h)); }
fn canopyH(p: vec2f, h: f32, sp: f32) -> f32 {
  let k = canopyK(p, h);
  if (k <= 0.0) { return 0.0; }
  let c = nzL(p, 1.0 / 190.0, sp);
  return k * (13.0 + 10.0 * c.b + 12.0 * (c.r - 0.5));
}
fn landMap(xz: vec2f) -> vec3f {       // xy = landTex, z = 1 inside the map (fades at its border)
  let uv = xz / 1280.0 + 0.5;
  return vec3f(textureSampleLevel(landTex, sampClamp, uv, 0.0).rg, saturate((0.5 - max(abs(uv.x - 0.5), abs(uv.y - 0.5))) * 16.0));
}

// Lit colour (before fog) of everything outside the meadow: rough grass, forest floor, far canopy, alpine slopes.
// fw = pixel footprint on the surface (m), n = surface normal, far / leaf / cao = far-canopy weight, albedo, occlusion.
fn landLit(wp: vec3f, n: vec3f, fw: f32, far: f32, leaf: vec3f, cao: f32) -> vec3f {
  let xz = wp.xz;
  let lm = landMap(xz);
  let c = nzL(xz, 1.0 / 96.0, fw);
  let v = nzL(xz, 1.0 / 900.0, fw);
  let under = smoothstep(0.5, 4.0, lm.y) * lm.z * (1.0 - far);
  // albedo
  let grass = mix(vec3f(0.040, 0.082, 0.018), vec3f(0.105, 0.105, 0.034), smoothstep(0.35, 0.7, v.g)) * (0.75 + 0.5 * c.r);
  var alb = mix(mix(grass, vec3f(0.016, 0.024, 0.009), under), leaf, far);
  let slope = (1.0 - n.y) * (1.0 - far);
  let high = smoothstep(380.0, 600.0, wp.y + (v.r - 0.5) * 160.0);
  let rock = mix(vec3f(0.09, 0.085, 0.085), vec3f(0.20, 0.18, 0.15), v.a);
  alb = mix(alb, mix(vec3f(0.085, 0.10, 0.035), rock, smoothstep(0.03, 0.5, slope + (v.a - 0.5) * 0.2)), high);
  alb = mix(alb, vec3f(0.72, 0.76, 0.84), smoothstep(780.0, 1080.0, wp.y + (v.g - 0.5) * 320.0) * smoothstep(0.85, 0.2, slope));
  // light
  let ndl = dot(n, G.sunDir.xyz);
  let s = wp.y - lm.x;
  let vis = mix(1.0, mix(smoothstep(-2.5, 2.5, s), 0.25 + 0.75 * smoothstep(-6.0, 1.0, s), far), lm.z) * (1.0 - 0.92 * under)
          * mix(cloudShadow(wp), 1.0, smoothstep(380.0, 500.0, max(abs(xz.x), abs(xz.y))));
  let dif = mix(max(ndl, 0.0), saturate(ndl * 0.6 + 0.4), far * (1.0 - high));
  return alb * (G.sunColor.rgb * (dif * vis) + ambientIrr(n) * (mix(1.0, 0.4, under) * cao));
}

// Aerial perspective for the far layers (blue distance on top of the low haze), then the shared fog. Call last.
fn aerial(col: vec3f, wp: vec3f) -> vec3f {
  let v = wp - G.camPos.xyz; let d = length(v);
  var c = col;
  if (d > 300.0) { c = mix(c, skyColor(normalize(vec3f(v.x, max(v.y, 0.0) + 0.05 * d, v.z))), 1.0 - exp((300.0 - d) * 0.00022)); }
  return applyFog(c, wp);
}
