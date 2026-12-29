// GRASS. Every blade is a triangle strip built in the vertex shader from instance_index alone (no instance buffers):
//   * 2 m tiles; the two blades of pair j of a tile root at the j-th point of an R2 low-discrepancy sequence, so the
//     first n blades always cover the tile evenly; every other attribute is hashed from (tile, blade).
//   * blades thin out with distance (a blade near the cut-off index shrinks to nothing) while the survivors widen to
//     stay above a pixel; odd vertex rows slide onto the row below before a tile drops to half the segments (no pop).
//   * with distance the blades converge to canopyColor(), the fitted mean look of the meadow. The same function shades
//     the shell: a surface that is the shaded floor between the blade bases near the camera and rises into the canopy
//     far away, where it takes over from the thinning blades (so the meadow stays closed from the air).
#include "common.inc.wgsl"

override NSEG: u32 = 8u;     // segments per blade: 16 / 8 / 4 / 2 / 1
override LVL: u32 = 0u;      // draw granularity: 0 = one tile, 1 = 4x4 tiles, 2 = 16x16 tiles (blades interleaved over them)
override MORPH: f32 = 5.0;   // distance by which the odd vertex rows have merged (the next coarser LOD takes over there)

const TILE = 2.0;
const NT = 176u;             // tiles per side of the meadow grid
const GHALF = 176.0;
const DFULL = 9.0;           // full density (1024 blades / m^2) inside this radius, ~1/d^2 beyond
const CLUMP = 0.3;           // tuft spacing (m)
const SUNTAP = 0.6;          // how far toward the sun we look for taller grass shading this spot (m)
const TRANS = vec3f(1.6, 2.0, 0.55);   // tint of light transmitted through a blade (x albedo)
const STRAW = vec3f(0.25, 0.2, 0.085);

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) nrm: vec3f,
  @location(2) side: vec4f,   // xyz = side vector of the blade, w = across-blade coordinate -1..1
  @location(3) col: vec4f,    // rgb = albedo, a = true width in pixels
  @location(4) lit: vec4f,    // x = sun visibility, y = ambient occlusion, z = detail fade (1 near .. 0 far), w = seed-head coordinate (< 0: leaf)
  @location(5) fog: vec4f,    // rgb = in-scattered light, a = transmittance
  @location(6) far: vec4f,    // rgb = canopy colour, a = blend toward it
  @location(7) rnd: f32,      // per-blade random
};

fn lodFrac(d: f32) -> f32 { let r = DFULL / max(d, DFULL); return r * r; }

// Slow drift across the meadow, from one broad noise sample `n` = meadowNoise(xz):
//   meadowTint: x = dryness (0 lush .. 1 straw), yzw = albedo tint (species patches, vigour).
fn meadowNoise(xz: vec2f) -> vec4f { return textureSampleLevel(noiseTex, sampRepeat, xz * 0.013, 0.0); }
fn meadowTint(n: vec4f, td: vec4f) -> vec4f {
  return vec4f(saturate(td.a * 1.5 - 0.62 + (n.g - 0.5) * 0.9), mix(vec3f(1.12, 1.0, 0.8), vec3f(0.72, 0.95, 1.25), smoothstep(0.3, 0.75, n.b)) * (0.74 + 0.52 * n.r));
}
// Wind speed (m/s, horizontal) bending the grass at a point: the shared wind field plus ripples that run with the wind
// as long fronts across it.
fn grassWind(p: vec3f) -> vec2f {
  let d = G.wind.xy;
  let q = vec2f(dot(p.xz, d) - G.camPos.w * G.wind.w * 0.55, dot(p.xz, vec2f(-d.y, d.x)));
  return windAt(p).xz + d * (G.wind.z * RIPPLE * (textureSampleLevel(noiseTex, sampRepeat, q * vec2f(0.045, 0.011), WIND_LOD).g - 0.5));
}
const RIPPLE = 1.3;

// Tussocks and swells: canopy top relative to meadowHeight(), about 0.6 .. 1.1. The lookup is warped by the broad
// noise so the 21 m noise tile never repeats visibly from the air.
fn canopyRel(xz: vec2f, n: vec4f, lod: f32) -> f32 {
  let m = textureSampleLevel(noiseTex, sampRepeat, xz * 0.047 + n.rg * 0.35, lod);
  return min(0.48 + 0.56 * m.b + 0.4 * (m.r - 0.5), 1.12);
}
// Relief of the canopy under the low sun: is a point `h` above the ground exposed (1), or shaded by taller grass
// toward the sun (0)?  occ = sunOcc(): the height below which that grass shades.
fn sunOcc(xz: vec2f, n: vec4f, mh: f32, lod: f32) -> f32 { return mh * canopyRel(xz + G.sunDir.xz * SUNTAP, n, lod) * 0.92 - 0.12; }
fn relief(h: f32, occ: f32) -> f32 { return mix(0.3, 1.0, smoothstep(-0.12, 0.1, h - occ)); }

// Mean look of the meadow (blades, seed heads and the shaded floor between them) seen along -V: what the blades
// converge to with distance, and the colour of the canopy shell. The constants are fitted to renders of the real blades.
//   tint = meadowTint(), top = canopy height, occ = sunOcc(), sh = sun visibility, wave = wind speed / mean wind speed
const CSF = vec3f(0.0299, 0.0362, 0.0135); const CSFK = vec3f(2.13, 1.79, 2.16);   // sunlit part, sun behind the viewer: at the horizon, falloff looking down
const CSB = vec3f(0.0673, 0.1033, 0.0071); const CSBK = vec3f(3.2, 2.97, 2.04);   // ... looking into the sun
const CAM = vec3f(0.2369, 0.2646, 0.0577); const CAMK = vec3f(1.72, 1.31, 1.35);  // sky-lit part
const CDRY = vec3f(1.95, 1.19, 1.47);                                             // dry patches
const CRL0 = 1.04; const CRL1 = 0.46;                                             // mean relief: at the horizon, looking down
fn canopyColor(V: vec3f, tint: vec4f, top: f32, occ: f32, sh: f32, wave: f32) -> vec3f {
  let dn = clamp(V.y, 0.08, 1.0);                                // grazing .. 1 looking straight down
  let back = 0.5 + 0.5 * dot(normalize(-V.xz + 1e-4), normalize(G.sunDir.xz));   // 1 = looking toward the sun
  let sun = G.sunColor.rgb * (sh * relief(top * (1.0 - 0.3 * dn), occ) / mix(CRL0, CRL1, dn));
  let c = sun * mix(CSF * exp(-CSFK * dn), CSB * exp(-CSBK * dn), back) + ambientIrr(vec3f(0.0, 1.0, 0.0)) * CAM * exp(-CAMK * dn);
  return c * mix(vec3f(1.0), CDRY, tint.x) * tint.yzw * (0.8 + 0.2 * wave);   // gusts silver the meadow, as on the blades
}
fn canopyLod(d: f32) -> f32 { return log2(max(d * G.misc.x * 24.0, 1.0)); }

fn fogOf(wp: vec3f) -> vec4f {
  let T = fogTransmittance(wp);
  let d = normalize(wp - G.camPos.xyz);
  return vec4f(skyColor(normalize(vec3f(d.x, max(d.y, 0.0) * 0.4 + 0.035, d.z))) * (1.0 - T), T);
}

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VOut {
  var o: VOut;
  o.pos = vec4f(0.0, 0.0, 2.0, 1.0);                             // stays culled unless we reach the end
  // ---- identity: (tile, blade) from the instance index ----
  let gs = 1u << (2u * LVL);
  let gw = NT / gs;
  let sub = ii & (gs * gs - 1u);
  let k = (ii >> (4u * LVL)) & 4095u;
  let grp = ii >> (4u * LVL + 12u);
  let tx = (grp % gw) * gs + (sub & (gs - 1u));
  let tz = (grp / gw) * gs + (sub >> (2u * LVL));
  let tile = tz * NT + tx;
  let pair = tile * 2048u + (k >> 1u);                           // two blades share a root; a stalk is the pair stem + seed head
  let th = pcg(tile);
  let q = (k >> 1u) * vec2u(3242174889u, 2447445414u) + vec2u(th, pcg(th));   // R2 sequence, rotated per tile
  var xz = (vec2f(f32(tx), f32(tz)) + vec2f(q >> vec2u(8u)) * (1.0 / 16777216.0)) * TILE - GHALF;
  // ---- tufts: pull the root toward the nearest tuft centre ----
  let cp = xz / CLUMP;
  let cb = floor(cp - 0.5);
  var cd = 9.0; var cc = vec2f(0.0); var ch = vec2f(0.0);
  for (var j = 0; j < 4; j++) {
    let c = cb + vec2f(f32(j & 1), f32(j >> 1));
    let h = hash22(c);
    let e = c + 0.5 + (h - 0.5) * 0.8 - cp;
    let dd = dot(e, e);
    if (dd < cd) { cd = dd; cc = e; ch = h; }
  }
  xz += cc * (CLUMP * (0.1 + 0.36 * ch.x));
  let td = terrainData(xz);
  let root = vec3f(xz.x, td.r - 0.02, xz.y);
  let dist = distance(root, G.camPos.xyz);
  // ---- level of detail: is this blade drawn at all? ----
  let hp = rnd3(pair);
  let stalk = hp.x < 0.017 * (0.4 + 1.2 * td.a) * select(0.4, 2.4, ch.y < 0.3);
  let fr = lodFrac(dist);
  let kn = (f32(k | u32(stalk)) + 0.5) / 4096.0;
  let sc = saturate((fr - kn) / (fr * 0.3)) * saturate((td.g * 1.6 - hp.y) * 8.0);
  if (sc <= 0.0) { return o; }
  let cv = G.viewProj * vec4f(root + vec3f(0.0, 0.5, 0.0), 1.0);
  if (cv.w < -1.5 || abs(cv.x) > cv.w + 2.1 || abs(cv.y) > cv.w + 2.9) { return o; }
  // ---- blade parameters ----
  let head = stalk && (k & 1u) == 1u;
  let stem = stalk && !head;
  let id = pair * 2u + select(k & 1u, 0u, stalk);
  let r0 = rnd3(id);
  let r1 = rnd3(id ^ 0x9e3779b9u);
  let lod = canopyLod(dist);
  let mh = meadowHeight(td);
  let mn = meadowNoise(xz);
  let hc = mh * canopyRel(xz, mn, lod);
  let arch = r0.x;                                               // 0 = fine upright blade .. 1 = wide leaf arching over
  let broad = !stalk && ch.y > 0.8 && r1.z < 0.5;                // some tufts carry broad blue-green leaves
  var len = hc * mix(1.15, 0.62, arch) * (0.55 + 0.45 * r0.y * r0.y) * (0.8 + 0.4 * ch.x);
  var wid = 0.004 + 0.005 * arch + 0.002 * r1.z;
  var lean = 0.06 + 0.75 * arch * sqrt(arch);
  var bend = 0.15 + 0.4 * arch + 0.15 * r1.y;
  var flex = 0.075 - 0.03 * arch;
  if (broad) { len *= 0.85; wid *= 1.7; }
  if (stalk) { len = hc * (1.18 + 0.42 * r0.y) + 0.06; lean = 0.04 + 0.16 * r0.x; bend = 0.1 + 0.25 * r1.y; flex = 0.06; }
  else if (arch > 0.96) { lean = 0.9; bend = 0.6; }              // the odd bent, trampled blade
  if (head) { wid = 0.022 + 0.014 * r1.y; }
  if (stem) { wid = 0.0024; }
  let ne = distance(xz, G.camPos.xz) + max(G.camPos.y - root.y - len, 0.0);                            // what stands right at the eye ducks: it would cut the view in two
  len *= mix(0.4, 1.0, select(smoothstep(0.15, 0.7, ne), smoothstep(0.5, 1.4, ne), stalk));
  len *= sc;
  let ang = r1.x * TAU;
  let fdir = normalize(vec2f(cos(ang), sin(ang)) - cc * 1.6);    // rest lean: away from the tuft centre
  // ---- wind: lean the blade (length is preserved by construction) ----
  let wv = grassWind(root);
  let ws = length(wv);
  let tp = G.camPos.w * (3.0 + 3.5 * r1.y) + r1.x * 61.0;
  let wd = G.wind.xy;
  var l = fdir * lean + wv * (flex * (0.6 + 0.7 * len))
        + (vec2f(-wd.y, wd.x) * sin(tp) + wd * sin(tp * 1.37 + 2.0)) * (0.012 * ws);
  let ll0 = length(l);
  let ll = min(ll0, 0.95);
  l *= ll / max(ll0, 1e-4);
  let cy = sqrt(1.0 - ll * ll);
  // quadratic Bezier 0 -> P1 -> P2 in the vertical plane of the lean; arc length ~ len
  let b = bend * (0.3 + 1.2 * ll);
  let sN = len * 3.0 / (2.0 + 2.0 * sqrt(0.25 + b * b));
  let c3 = vec3f(l.x, cy, l.y);
  let pe = vec3f(-l.x * cy / max(ll, 1e-4), ll, -l.y * cy / max(ll, 1e-4));
  let P1 = (c3 * 0.5 + pe * b) * sN;
  let P2 = c3 * sN;
  // ---- this vertex ----
  let row = vi >> 1u;
  var lv = f32(row);
  if ((row & 1u) == 1u && NSEG > 1u) { lv -= smoothstep(0.55 * MORPH, MORPH, dist); }
  let t = lv / f32(NSEG);
  let hs = 1.0 - clamp((0.09 + 0.06 * r1.z) / len, 0.07, 0.3);    // the seed head is the top 9 - 15 cm of a stalk
  var tc = t;
  if (stalk) { tc = select(t * hs, hs + t * (1.0 - hs), head); }
  let cpos = P1 * (2.0 * tc * (1.0 - tc)) + P2 * (tc * tc);
  let T = normalize(P1 * (1.0 - 2.0 * tc) + P2 * tc);
  var prof: f32;
  if (head) { prof = (0.3 + 0.7 * smoothstep(0.0, 0.3, t)) * (1.0 - t * t); }
  else if (stem) { prof = 1.0 - 0.35 * t; }
  else { let p = saturate((1.0 - t) / 0.65); prof = p * (2.0 - p); }
  let wc = root + cpos;
  let tv = G.camPos.xyz - wc;
  let dv = length(tv);
  let px = dv * G.misc.x;                                        // size of a pixel here (m)
  wid *= smoothstep(0.02, 0.5, dv);                              // (nothing hangs like a tape right in front of the eye)
  let wtrue = select(max(wid, select(1.3, 2.4, head) * px), max(wid, 1.5 * px * smoothstep(9.0, 3.0, dv)), stem) * prof * mix(0.35, 1.0, sc);
  let hw = 0.5 * max(wtrue, 1.2 * px);
  // side vector: random facing, twisted along the blade, then turned partly toward the camera so no blade is edge-on
  let sa = (r1.z - 0.5) * 1.8;
  let s2 = vec2f(-fdir.y, fdir.x) * cos(sa) + fdir * sin(sa);
  let tw = (r0.z - 0.5) * 2.6 * tc + sin(tp * 0.83 + 1.0) * 0.1 * ws * tc;
  var S = vec3f(s2.x, 0.0, s2.y);
  S = S * cos(tw) + cross(T, S) * sin(tw);
  S = normalize(S - T * dot(S, T));
  var Pf = cross(T, tv / dv);
  let pl = length(Pf);
  let sd = select(-1.0, 1.0, dot(Pf, S) >= 0.0);
  Pf *= select(sd, 1.0, stalk) / max(pl, 1e-4);                  // (a stalk faces the eye all along: a change of side would fold it)
  let face = mix(select(0.3, 1.0, stalk), 1.0, smoothstep(4.0, 30.0, dist)) * saturate(pl * 4.0);
  let Sg = normalize(mix(S * select(1.0, sd, stalk), Pf, face));
  if (stem) { S = Sg; }
  let wp = wc + Sg * (hw * (f32(vi & 1u) * 2.0 - 1.0));
  // ---- shading inputs ----
  let hA = max(cpos.y - 0.02, 0.0);
  let top = max(hc * 0.92, 0.05);
  let depth = saturate(1.0 - hA / top);                          // 0 at the canopy top .. 1 on the ground
  let tint = meadowTint(mn, td);
  let base = mix(vec3f(0.012, 0.05, 0.012), vec3f(0.026, 0.09, 0.016), r0.z);
  let tip = mix(mix(vec3f(0.04, 0.13, 0.02), vec3f(0.075, 0.17, 0.026), r1.y), STRAW, saturate(tint.x * 1.4 + r1.y * 0.5 - 0.6));
  var alb = mix(base, tip, smoothstep(0.1, 1.0, tc) * (0.55 + 0.45 * r1.x));
  if (broad) { alb = mix(alb, vec3f(0.014, 0.065, 0.03), 0.7); }
  alb = mix(alb, STRAW * 0.8, smoothstep(0.86, 1.0, tc) * step(0.55, r1.z));   // some tips have withered
  alb = mix(alb, STRAW * (0.6 + 0.5 * r0.z), step(0.97 - 0.3 * tint.x, hp.z));   // wholly dry blades
  if (stalk) { alb = mix(vec3f(0.05, 0.12, 0.03), STRAW, saturate(tint.x * 1.2 + 0.5 * tc - 0.1)); }
  if (head) { alb = mix(vec3f(0.33, 0.25, 0.11), vec3f(0.36, 0.2, 0.15), r1.z); }
  let wave = ws / max(G.wind.z, 0.01);
  alb *= tint.yzw * ((0.85 + 0.3 * ch.y) * (0.8 + 0.2 * wave));      // gusts silver the meadow
  o.wp = wp;
  o.nrm = cross(S, T);
  o.side = vec4f(S, f32(vi & 1u) * 2.0 - 1.0);
  o.col = vec4f(alb, wtrue / px);
  let sh = shadowGroundH(wp, hA) * cloudShadow(wp);
  let occ = sunOcc(xz, mn, mh, lod);
  o.lit = vec4f(sh * exp(-depth * top * 3.8 * td.g) * relief(hA, occ),
                mix(0.8, 0.28, depth), saturate(1.4 - dist / 30.0), select(-1.0, t, head));
  o.fog = fogOf(wp);
  o.rnd = r1.x;
  // thinned-out blades show their shaded lower parts, which a dense canopy would hide: those take the canopy colour
  // first; far away the whole blade does (seed heads keep some of their own gold)
  if (fr < 1.0) {
    o.far = vec4f(canopyColor(normalize(G.camPos.xyz - root - vec3f(0.0, top, 0.0)), tint, top, occ, sh, wave),
                  max(smoothstep(30.0, 110.0, dist) * select(0.9, 0.45, head), (1.0 - sqrt(fr)) * depth * 0.9));
  }
  o.pos = G.viewProj * vec4f(wp, 1.0);
  return o;
}

@fragment fn fs(in: VOut) -> Cov {
  let V = normalize(G.camPos.xyz - in.wp);
  let L = G.sunDir.xyz;
  var N = normalize(in.nrm);
  N *= select(-1.0, 1.0, dot(N, V) >= 0.0);                      // two-sided
  let u = in.side.w;
  let au = abs(u);
  let det = in.lit.z;
  var alb = in.col.rgb;
  var alpha = saturate(in.col.a / 1.2);                          // thinner than a pixel -> coverage instead of aliasing
  let fine = saturate(in.col.a * 0.1 - 0.4);                     // blade wide enough on screen to show veins
  var tr = 1.0;
  // seed head: two rows of grains on a rachis, each carrying a long awn (pattern derivatives are taken outside the branch)
  let cw = in.lit.w * 13.0 - au * 2.8;
  let fu = max(fwidth(u), 1e-4);
  let fc = max(fwidth(cw), 1e-4);
  if (in.lit.w >= 0.0) {
    let cv = cw + step(0.0, u) * 0.5;
    let f = fract(cv) - 0.5;
    let e = length(vec2f((au - 0.26) / 0.3, f / 0.5));
    let grain = saturate((1.0 - e) / max(fu / 0.3, fc / 0.5) + 0.5);
    let awn = saturate((0.05 - abs(f - 0.1)) / fc + 0.5) * step(0.3, au) * step(au, 0.6 + 0.4 * hash12(vec2f(floor(cv), floor(in.rnd * 64.0))));
    let a = max(max(grain, awn), saturate((0.07 - au) / fu + 0.5));
    alpha *= mix(a, saturate(1.5 - 2.4 * au) * 0.75 + 0.2, saturate(fc * 1.6 - 0.3));
    alb *= mix(1.0, 0.5 + 0.7 * saturate(1.0 - e * e), grain * saturate(1.0 - fc * 2.0));
    tr = 1.5;
  } else {
    // leaf: midrib and parallel veins
    alb *= 1.0 + fine * (0.05 * cos(u * 31.0) - 0.14 * smoothstep(0.1, 0.0, au));
  }
  let n = normalize(N + normalize(in.side.xyz) * (u * 0.45 + sign(u) * 0.15 * fine));   // rounded across the width, creased at the midrib
  let ndl = dot(n, L);
  let sun = G.sunColor.rgb * in.lit.x;
  let H = normalize(L + V);
  let spec = pow(saturate(dot(n, H)), 40.0) * (0.04 + 0.96 * pow(1.0 - saturate(dot(V, H)), 5.0)) * 3.0 * saturate(ndl * 4.0);
  let R = reflect(-V, n);
  let sheen = skyColor(vec3f(R.x, abs(R.y) + 0.03, R.z)) * (0.015 + 0.15 * pow(1.0 - saturate(dot(N, V)), 5.0));
  let fwd = pow(saturate(dot(-V, L)), 3.0);                      // forward scattering when looking into the sun
  var c = alb * (sun * max(ndl, 0.0) + ambientIrr(n) * in.lit.y)
        + alb * TRANS * tr * (sun * (max(0.25 - ndl, 0.0) * 0.75 + fwd * 0.5) + ambientIrr(-n) * (0.3 * in.lit.y))
        + (sun * spec + sheen * in.lit.y) * det;
  c = mix(c, in.far.rgb, in.far.a);
  return cover(c * in.fog.a + in.fog.rgb, alpha, in.rnd);
}

// ---------------- shell ----------------
// Instance 0 = the whole meadow in 2 m cells (drawn beyond 24 m), instance 1 = 0.5 m cells around the camera, snapped
// to the height-map lattice (drawn within 30 m; it lies 4 cm above the terrain, the blades root 2 cm below it).
struct SOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) fine: f32 };

@vertex fn vsShell(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SOut {
  let fine = ii == 1u;
  let n = select(NT, 128u, fine);
  let cell = vec2f(f32((vi / 6u) % n), f32(vi / 6u / n));
  let c = vi % 6u;
  let org = select(vec2f(-GHALF), floor(G.camPos.xz * 2.0) * 0.5 - 32.0, fine);
  let sz = select(TILE, 0.5, fine);
  let xz = org + (cell + vec2f(f32((0x32u >> c) & 1u), f32((0x2cu >> c) & 1u))) * sz;
  var o: SOut;
  // skip cells entirely on the other mesh's side of the 24 - 30 m hand-over
  let hd = distance(org + (cell + 0.5) * sz, G.camPos.xz);
  if (select((hd < 22.0), (hd > 31.0), fine)) { o.pos = vec4f(0.0, 0.0, 2.0, 1.0); return o; }
  let td = terrainData(xz);
  let p = vec3f(xz.x, td.r, xz.y);
  o.wp = p + vec3f(0.0, select(0.07, 0.04, fine) + 0.45 * smoothstep(15.0, 70.0, distance(p, G.camPos.xyz)) * meadowHeight(td), 0.0);
  o.fine = f32(ii);
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}

const NMEAN = vec2f(0.48, 0.5);   // mean of noise channels b, a

@fragment fn fsShell(in: SOut) -> Cov {
  let xz = in.wp.xz;
  let td = terrainData(xz);
  let d = distance(in.wp, G.camPos.xyz);
  let hd = distance(xz, G.camPos.xz);
  // tufts (two rotated layers, so the noise tile never shows) and their sunward flanks; streaks along the wind and across
  let t0 = textureSample(noiseTex, sampRepeat, xz * 0.53).b;
  let t1 = textureSample(noiseTex, sampRepeat, (xz + G.sunDir.xz * 0.08) * 0.53).b;
  let t2 = textureSample(noiseTex, sampRepeat, vec2f(dot(xz, vec2f(0.8, 0.6)), dot(xz, vec2f(-0.6, 0.8))) * 0.37 + 0.31).b;
  let f1 = textureSample(noiseTex, sampRepeat, vec2f(dot(xz, G.wind.xy) * 0.22, dot(xz, vec2f(-G.wind.y, G.wind.x)) * 3.1)).a;
  let f2 = textureSample(noiseTex, sampRepeat, vec2f(dot(xz, vec2f(0.17, 0.98)) * 0.27, dot(xz, vec2f(-0.98, 0.17)) * 3.7) + 0.37).a;
  // tussocks a metre or two across with their shaded sides: the grain of the meadow seen from the air
  let q3 = vec2f(dot(xz, vec2f(0.34, 0.94)), dot(xz, vec2f(-0.94, 0.34))) + (f2 - 0.5) * 0.6;
  let s3 = vec2f(dot(G.sunDir.xz, vec2f(0.34, 0.94)), dot(G.sunDir.xz, vec2f(-0.94, 0.34)));
  let t3 = textureSample(noiseTex, sampRepeat, q3 * 0.093).b;
  let t4 = textureSample(noiseTex, sampRepeat, (q3 + s3 * 0.5) * 0.093).b;
  let a = smoothstep(0.2, 0.5, td.g + (f1 - 0.5) * 0.3) * select(saturate(hd - 24.0), saturate(30.0 - hd), in.fine > 0.5);
  if (a <= 0.0) { discard; }
  let sh = shadowGroundH(in.wp, 0.0) * cloudShadow(in.wp);
  let amb = ambientIrr(vec3f(0.0, 1.0, 0.0));
  let lod = canopyLod(d);
  let mh = meadowHeight(td);
  let V = normalize(G.camPos.xyz - in.wp);
  let mn = meadowNoise(xz);
  var c = canopyColor(V, meadowTint(mn, td), mh * canopyRel(xz, mn, lod) * 0.92, sunOcc(xz, mn, mh, lod), sh, length(grassWind(in.wp)) / max(G.wind.z, 0.01))
        * max(1.0 + (0.5 * (t0 + t2 - 2.0 * NMEAN.x) + t0 - t1 + 1.3 * (f1 - NMEAN.y) + 0.8 * (f2 - NMEAN.y)) * smoothstep(120.0, 50.0, d)
                  + (1.2 * (t3 - t4) + 0.6 * (t3 - NMEAN.x)) * smoothstep(12.0, 45.0, d) * smoothstep(0.02, 0.2, V.y), 0.15);
  // near the camera: the floor of the meadow, straw litter on dark soil in deep shade. The canopy colour fades in as
  // the blades in front thin out (sooner at grazing angles, where only their lit tips show).
  let litter = max(smoothstep(0.6, 0.66, f1), smoothstep(0.62, 0.68, f2));
  let floorC = mix(vec3f(0.035, 0.04, 0.02) * (0.5 + t0), vec3f(0.16, 0.13, 0.065), litter * 0.7) * (amb * 0.75 + G.sunColor.rgb * (sh * 0.03));
  c = mix(floorC, c, 1.0 - pow(min(9.0 / d, 1.0), mix(2.5, 1.15, saturate(V.y))));
  return cover(applyFog(c, in.wp), a, t0);
}
