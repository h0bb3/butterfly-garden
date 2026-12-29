// ===== Shared library: bind group 0 + lighting / wind / fog / hashing helpers. =====
// Bind group 0 is set once by the engine for the main pass (and a twin for the static shadow pass).
// Modules must NOT rebind group 0; use groups 1..3 for their own resources.

struct Globals {
  viewProj: mat4x4f,
  invViewProj: mat4x4f,
  view: mat4x4f,
  proj: mat4x4f,
  shadowVP: mat4x4f,     // world -> static sun shadow map clip space
  prevViewProj: mat4x4f,
  camPos: vec4f,         // xyz = eye, w = time (s)
  camRight: vec4f,       // xyz, w = dt (s)
  camUp: vec4f,          // xyz, w = frame index
  camFwd: vec4f,         // xyz, w = tan(fovY / 2)
  sunDir: vec4f,         // xyz = unit vector TOWARD the sun
  sunColor: vec4f,       // rgb = sun irradiance / PI at the ground (multiply by albedo * N.L), w = exposure
  wind: vec4f,           // xy = unit wind direction in XZ, z = strength m/s (0 in the shadow pass), w = gust travel speed m/s
  screen: vec4f,         // width, height, 1/width, 1/height (pixels)
  misc: vec4f,           // x = radians per pixel, y = playable radius, z = butterfly-sense intensity (0 off, 1 by day, a little less by night, when the eye is wide open),
                         // w = the night's extra ultraviolet 0..1 (0 by day and with the senses off)
  gshadow: vec4f,        // ground shadow map: xy = centre (world xz), z = 1/length (along shadow), w = 1/width
  fog: vec4f,            // x = density at base height, y = height falloff 1/m, z = base height, w = max opacity
  night: vec4f,          // rgb = what is left of the sky's light (1 by day), w = night 0..1
};

@group(0) @binding(0) var<uniform> G: Globals;
@group(0) @binding(1) var shadowTex: texture_depth_2d;        // static 4096^2 sun shadow map (oak + rocks)
@group(0) @binding(2) var shadowSamp: sampler_comparison;     // compare 'less', linear
@group(0) @binding(3) var heightTex: texture_2d<f32>;         // r = height, g = grass factor, b = flower mask, a = variation
@group(0) @binding(4) var sampRepeat: sampler;                // linear, mip-linear, repeat
@group(0) @binding(5) var noiseTex: texture_2d<f32>;          // tiling 512^2 rgba noise (see noisegen.wgsl)
@group(0) @binding(6) var skyTex: texture_2d<f32>;            // baked atmosphere radiance (lat-long), no sun disc, no clouds
@group(0) @binding(7) var sampClamp: sampler;                 // linear, mip-linear, clamp
@group(0) @binding(8) var irrTex: texture_2d<f32>;            // baked sky+ground irradiance / PI by normal
@group(0) @binding(9) var cloudShadowTex: texture_2d<f32>;    // r = sun transmittance through clouds over [-512,512]^2 at ground level
@group(0) @binding(10) var noise3Tex: texture_3d<f32>;        // tiling 64^3 rgba noise
@group(0) @binding(11) var gshadowTex: texture_2d<f32>;       // baked soft ground shadow: r = sun visibility, g = blocker distance / 64 m
@group(0) @binding(12) var perchTex: texture_2d<f32>;         // per 2 m flower cell: the nearest flower a butterfly can land on (perch_bake.wgsl)

const PI = 3.141592653589793;
const TAU = 6.283185307179586;
const HM_HALF = 256.0;
const SHADOW_RES = 4096.0;

// (saturate() is a WGSL builtin for scalars and vectors)
fn luma(c: vec3f) -> f32 { return dot(c, vec3f(0.2126, 0.7152, 0.0722)); }

// ---- hashing ----
fn pcg(v: u32) -> u32 {
  let s = v * 747796405u + 2891336453u;
  let w = ((s >> ((s >> 28u) + 4u)) ^ s) * 277803737u;
  return (w >> 22u) ^ w;
}
fn rnd(v: u32) -> f32 { return f32(pcg(v) >> 8u) * (1.0 / 16777216.0); }                 // [0,1)
fn rnd2(v: u32) -> vec2f { let a = pcg(v); let b = pcg(a + 0x9e3779b9u); return vec2f(f32(a >> 8u), f32(b >> 8u)) * (1.0 / 16777216.0); }
fn rnd3(v: u32) -> vec3f { let a = pcg(v); let b = pcg(a + 0x9e3779b9u); let c = pcg(b + 0x7f4a7c15u); return vec3f(f32(a >> 8u), f32(b >> 8u), f32(c >> 8u)) * (1.0 / 16777216.0); }
fn hash12(p: vec2f) -> f32 { var q = fract(vec3f(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
fn hash22(p: vec2f) -> vec2f { var q = fract(vec3f(p.xyx) * vec3f(0.1031, 0.1030, 0.0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
// Interleaved gradient noise: stable screen-space dither value in [0,1) for a pixel coordinate.
fn ign(p: vec2f) -> f32 { return fract(52.9829189 * fract(dot(p, vec2f(0.06711056, 0.00583715)))); }

// ---- terrain ----
fn terrainData(xz: vec2f) -> vec4f { return textureSampleLevel(heightTex, sampClamp, xz * (0.5 / HM_HALF) + 0.5, 0.0); }
fn terrainH(xz: vec2f) -> f32 { return terrainData(xz).r; }
fn terrainNormal(xz: vec2f) -> vec3f {
  let e = 0.5;
  let a = terrainH(xz - vec2f(e, 0.0)); let b = terrainH(xz + vec2f(e, 0.0));
  let c = terrainH(xz - vec2f(0.0, e)); let d = terrainH(xz + vec2f(0.0, e));
  return normalize(vec3f(a - b, 2.0 * e, c - d));
}

// Mean height (m) of the grass canopy for a terrainData() sample: 0 where bare, ~0.45 in the oak's shade,
// up to ~1.0 in lush open meadow. Grass blades vary around it; flower heads sit at or just above it.
fn meadowHeight(d: vec4f) -> f32 { return saturate(d.g * 2.5) * (0.30 + 0.38 * d.g + 0.36 * d.a); }

// ---- wind ----
// Detail fetches use a blurred mip: at gust speed the finest octaves would sweep past a point 10-25 times a second
// and make everything twitch. Mip 3.5 keeps them to slow, rolling motion.
const WIND_LOD = 3.5;
// Travelling gust field, 0 .. ~1.4 (dimensionless). Cheap: two noise fetches. Scale your sway by G.wind.z.
fn gustAt(xz: vec2f) -> f32 {
  let t = G.camPos.w;
  let q = xz - G.wind.xy * (t * G.wind.w);
  let a = textureSampleLevel(noiseTex, sampRepeat, q * 0.0062, 1.0).r;
  let b = textureSampleLevel(noiseTex, sampRepeat, q * 0.031 + vec2f(0.37, 0.11), WIND_LOD).g;
  return saturate(a * 1.9 - 0.45) * (0.5 + b);
}
// Wind velocity (m/s) at a world position: mean flow + gusts + lateral meander + a little lift.
// The same field bends vegetation and carries every particle, so use it for anything the air should move.
fn windAt(p: vec3f) -> vec3f {
  let t = G.camPos.w;
  let d = G.wind.xy;
  let q = p.xz - d * (t * G.wind.w);
  let a = textureSampleLevel(noiseTex, sampRepeat, q * 0.0062, 1.0).r;
  let n = textureSampleLevel(noiseTex, sampRepeat, q * 0.031 + vec2f(0.37, 0.11), WIND_LOD);
  let gust = saturate(a * 1.9 - 0.45) * (0.5 + n.g);
  let side = vec2f(-d.y, d.x) * ((n.r - 0.5) * 1.6);   // r: the broadest detail channel
  let hv = (d * (0.4 + 1.2 * gust) + side * (0.25 + 0.6 * gust)) * G.wind.z;
  return vec3f(hv.x, (n.b - 0.55) * 0.3 * G.wind.z, hv.y);
}

// ---- sun shadows ----
// (a) Static shadow map with 3x3 PCF. Use for the tree, rocks and anything high above the ground.
//     `nrm` = receiver normal (for normal-offset bias). Returns 1 = lit.
fn shadowMap(wp: vec3f, nrm: vec3f) -> f32 {
  let c = G.shadowVP * vec4f(wp + nrm * 0.035, 1.0);
  let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998 || c.z >= 1.0) { return 1.0; }
  var s = 0.0;
  let ts = 1.25 / SHADOW_RES;
  for (var j = -1; j <= 1; j++) { for (var i = -1; i <= 1; i++) {
    s += textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(f32(i), f32(j)) * ts, c.z - 0.00022);
  } }
  return s / 9.0;
}
// (b) Baked, contact-hardening soft shadow projected on the ground. One or two bilinear fetches, noise-free,
//     with wind-driven dapple motion for light that passed through the canopy. Use for everything near the ground
//     (grass, flowers, terrain, insects, particles): the point is slid along the sun ray down to the ground first.
//     `hAbove` = height of wp above the terrain (pass 0 for points on the ground).
fn shadowGroundH(wp: vec3f, hAbove: f32) -> f32 {
  let pg = wp.xz - G.sunDir.xz * (max(hAbove, 0.0) / G.sunDir.y);
  let ax = normalize(-G.sunDir.xz);
  let r = pg - G.gshadow.xy;
  var uv = vec2f(dot(r, ax) * G.gshadow.z, dot(r, vec2f(-ax.y, ax.x)) * G.gshadow.w) + 0.5;
  let e = min(min(uv.x, uv.y), min(1.0 - uv.x, 1.0 - uv.y));
  if (e <= 0.0) { return 1.0; }
  let dist = distance(wp, G.camPos.xyz);
  let lod = clamp(log2(dist * G.misc.x * 60.0), 0.0, 6.0);
  let bd = textureSampleLevel(gshadowTex, sampClamp, uv, lod + 1.0).g * 64.0;
  let wob = textureSampleLevel(noiseTex, sampRepeat, pg * 0.11 + G.camPos.w * vec2f(0.21, 0.16), 0.0).rg - 0.5;
  uv += wob * (bd * 0.02 * (G.wind.z / 3.0)) * G.gshadow.zw;
  let s = textureSampleLevel(gshadowTex, sampClamp, uv, lod).r;
  return mix(1.0, s, saturate(e * 40.0));
}
fn shadowGround(wp: vec3f) -> f32 { return shadowGroundH(wp, wp.y - terrainH(wp.xz)); }
// Moving cloud shadows (sun transmittance through the cloud layer), 0.25 .. 1.
fn cloudShadow(wp: vec3f) -> f32 { return textureSampleLevel(cloudShadowTex, sampClamp, wp.xz * (1.0 / 1024.0) + 0.5, 0.0).r; }

// ---- sky / ambient / fog ----
fn skyUV(d: vec3f) -> vec2f {
  let e = asin(clamp(d.y, -1.0, 1.0)) * (2.0 / PI);
  return vec2f(atan2(d.z, d.x) / TAU + 0.5, clamp(0.5 + 0.5 * sign(e) * sqrt(abs(e)), 0.004, 0.996));
}
// Atmosphere radiance in direction d (no sun disc, no clouds).
fn skyColor(d: vec3f) -> vec3f { return skyDay(d) * G.night.rgb; }
// Diffuse ambient (sky + ground bounce) for a surface normal. Multiply by albedo (and your AO).
fn ambientIrr(n: vec3f) -> vec3f {
  return ambientDay(n) * (G.night.rgb * (1.0 + 1.3 * G.night.w));      // (by night a little more than the sky gives: the eye has adapted)
}
// The same two as they are by day, whatever the hour: for what is computed over many frames and must not change
// while the night falls (the cloud domes; the sky then dims them by what is left of the light).
fn skyDay(d: vec3f) -> vec3f { return textureSampleLevel(skyTex, sampRepeat, skyUV(d), 0.0).rgb; }
fn ambientDay(n: vec3f) -> vec3f {
  return textureSampleLevel(irrTex, sampRepeat, vec2f(atan2(n.z, n.x) / TAU + 0.5, clamp(n.y * 0.5 + 0.5, 0.04, 0.96)), 0.0).rgb;
}
// Aerial perspective + low golden haze. Call last on every lit surface colour.
fn fogTransmittance(wp: vec3f) -> f32 {
  let v = wp - G.camPos.xyz;
  let d = length(v);
  let k = G.fog.y * v.y;
  let integ = select((1.0 - exp(-k)) / k, 1.0 - 0.5 * k, abs(k) < 1e-3);
  let od = G.fog.x * exp(-G.fog.y * max(G.camPos.y - G.fog.z, -8.0)) * d * integ;
  return max(exp(-od), 1.0 - G.fog.w);
}
fn applyFog(col: vec3f, wp: vec3f) -> vec3f {
  let T = fogTransmittance(wp);
  let dir = normalize(wp - G.camPos.xyz);
  let fc = skyColor(normalize(vec3f(dir.x, max(dir.y, 0.0) * 0.4 + 0.035, dir.z)));
  return col * T + fc * (1.0 - T);
}

// ---- cloud dome mapping (hemi-octahedral, reaches ~5 deg below the horizon) ----
const DOME_SCALE = 0.93;
fn domeUV(d: vec3f) -> vec2f {
  let p = d.xz / (abs(d.x) + abs(d.z) + d.y);
  return vec2f(p.x + p.y, p.x - p.y) * (0.5 * DOME_SCALE) + 0.5;
}
fn domeDir(uv: vec2f) -> vec3f {
  let e = (uv - 0.5) * (2.0 / DOME_SCALE);
  let t = vec2f(e.x + e.y, e.x - e.y) * 0.5;
  return normalize(vec3f(t.x, 1.0 - abs(t.x) - abs(t.y), t.y));
}

// ---- coverage ----
// Colour + which of the four MSAA samples a fragment covers, from its opacity `a`. (Alpha-to-coverage leaves that to the
// GPU: AMD's dithers it over 2x2 pixels, which puts a screen-door pattern on everything thin.)
// `r` = a random number 0..1 of the object: it rounds the coverage up or down and picks the samples, so that thin things
// behind each other do not all cover the same ones. 0.5 for a plain outline.
struct Cov { @location(0) c: vec4f, @builtin(sample_mask) m: u32 };
fn cover(c: vec3f, a: f32, r: f32) -> Cov {
  let q = ((1u << u32(saturate(a) * 4.0 + min(r, 0.999))) - 1u) << (u32(r * 64.0) & 3u);
  let s = (q | (q >> 4u)) & 15u;
  return Cov(vec4f(c, 1.0), (s & 1u) | ((s & 2u) << 2u) | ((s & 12u) >> 1u));     // (in the order 0, 3, 1, 2: opposite corners first)
}

// ---- night ----
// By night the sun is the moon (G.sunColor is its light then) and the sky's light is nearly gone (G.night.rgb), so
// what a butterfly sees beyond our light comes forward: whatever reflects ultraviolet glows (G.misc.w).
// The glow of a surface that reflects ultraviolet by a (0..1): violet, and nothing by day.
fn uvGlow(a: f32) -> vec3f { return vec3f(0.36, 0.1, 1.0) * (a * G.misc.w); }
// Stars and a pale band of them, for view direction d (radiance; nothing by day). Fragment stage only.
fn stars(d: vec3f) -> vec3f {
  let uv = domeUV(normalize(vec3f(d.x, max(d.y, 0.0), d.z))) * 170.0;
  let fw = fwidth(uv);
  if (G.night.w <= 0.0) { return vec3f(0.0); }
  let aa = max(0.5 * (fw.x + fw.y), 1e-4);                           // a pixel, in cells
  let c = floor(uv);
  let h = hash22(c);
  let k = hash22(c + vec2f(71.3, 13.7));
  let band = exp(-30.0 * pow(dot(d, vec3f(0.49, 0.34, -0.8)), 2.0));  // the band lies across the sky
  let r = max(0.03, 0.8 * aa);                                       // a star is never smaller than a pixel: dimmer instead
  let cov = saturate((r - distance(uv, c + 0.2 + 0.6 * h)) / aa + 0.5) * (0.0009 / (r * r));
  let b = (16.0 * pow(k.x, 10.0) + 0.55 * k.x * k.x * k.x * step(0.6 - 0.45 * band, k.y)) * (0.8 + 0.2 * sin(G.camPos.w * (2.0 + 5.0 * k.y) + k.x * 40.0));
  let milk = band * (0.6 + 0.8 * textureSampleLevel(noiseTex, sampRepeat, uv * 0.011, 1.0).g) * 0.012;
  return (mix(vec3f(1.0, 0.86, 0.7), vec3f(0.72, 0.84, 1.0), k.y) * (b * cov) + vec3f(0.55, 0.6, 0.9) * milk)
         * (smoothstep(0.0, 0.14, d.y) * smoothstep(0.45, 1.0, G.night.w));
}

// ---- flower species (shared so petals, scent particles and UV guides agree) ----
const SPECIES_N = 6u;
// Which species dominates at a meadow position (patchy, with some mixing via `r` in [0,1)).
fn speciesAt(xz: vec2f, r: f32) -> u32 {
  let n = textureSampleLevel(noiseTex, sampRepeat, xz * 0.0041 + vec2f(0.63, 0.19), 0.0);
  let base = fract(n.r * 2.7 + n.g * 1.9);
  return u32(fract(base + select(0.0, r, r > 0.72)) * f32(SPECIES_N)) % SPECIES_N;
}
// Petal colour (linear albedo).
fn speciesColor(s: u32) -> vec3f {
  switch s {
    case 0u { return vec3f(0.86, 0.07, 0.03); }   // poppy scarlet
    case 1u { return vec3f(0.10, 0.17, 0.80); }   // cornflower blue
    case 2u { return vec3f(0.90, 0.88, 0.80); }   // ox-eye daisy white
    case 3u { return vec3f(0.95, 0.62, 0.03); }   // buttercup gold
    case 4u { return vec3f(0.50, 0.09, 0.62); }   // foxglove violet
    default { return vec3f(0.12, 0.75, 0.80); }   // moon-bell cyan (the fantasy one: faintly luminous)
  }
}
// Hue of the scent that a species gives off, as the butterfly "sees" smell (emissive tint, roughly unit brightness).
fn scentColor(s: u32) -> vec3f {
  switch s {
    case 0u { return vec3f(1.0, 0.38, 0.16); }
    case 1u { return vec3f(0.35, 0.55, 1.0); }
    case 2u { return vec3f(1.0, 0.93, 0.72); }
    case 3u { return vec3f(1.0, 0.78, 0.18); }
    case 4u { return vec3f(0.85, 0.35, 1.0); }
    default { return vec3f(0.30, 1.0, 0.92); }
  }
}
