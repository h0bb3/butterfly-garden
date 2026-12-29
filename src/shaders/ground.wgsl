// Ground surface. Close up where the grass thins: soil, moss, fallen oak leaves, twigs and pebbles (procedural, per
// cell, analytically anti-aliased). Under the meadow: dark thatch. At distance: the average colour of the grass that
// covers it. Beyond the meadow edge: rough grass and forest floor (ground.inc.wgsl).
#include "common.inc.wgsl"
#include "ground.inc.wgsl"

struct Rocks { p: vec4f, r: array<vec4f, 32> };   // p = (count, lod0, lod1, -); per rock (cx, cz, 1/a, 1/b), (cos, sin, top, -)
@group(1) @binding(1) var<uniform> RK: Rocks;

const FAR_SUN = 1.0;        // response of the distant grass canopy to sunlight relative to a lambertian ground
const FLOWER_FAR = 0.022;     // how strongly flower patches tint the distant meadow

struct VOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) g: vec3f };

// Height interpolated on the lattice of the next coarser mesh level (geomorphing target).
fn hLat(xz: vec2f, s: f32) -> f32 {
  let q = xz / s; let i = floor(q); let f = q - i;
  let a = terrainH(i * s); let b = terrainH((i + vec2f(1.0, 0.0)) * s);
  let c = terrainH((i + vec2f(0.0, 1.0)) * s); let d = terrainH((i + 1.0) * s);
  return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
}

// a = (x, z, step of the next coarser level, where the morph toward it starts)
@vertex fn vs(@location(0) a: vec4f) -> VOut {
  let xz = a.xy;
  let m = max(abs(xz.x), abs(xz.y));
  var h: f32; var g = vec3f(0.0);
  if (m > 200.0) {
    h = landH(xz, 4.0);
    g = vec3f(landH(xz + vec2f(4.0, 0.0), 4.0) - landH(xz - vec2f(4.0, 0.0), 4.0),
              landH(xz + vec2f(0.0, 4.0), 4.0) - landH(xz - vec2f(0.0, 4.0), 4.0), 8.0) / 8.0;
  } else {
    h = terrainH(xz);
    let t = saturate((m - a.w) / a.z);
    if (t > 0.0) { h = mix(h, hLat(xz, a.z), t); }
  }
  var o: VOut;
  o.wp = vec3f(xz.x, h, xz.y);
  o.g = g;
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}

// ---------- scattered ground objects: one object per cell, fully inside its cell, so one evaluation per layer ----------
struct Ft { a: f32, s: f32, g: vec2f, c: vec3f };    // coverage, contact shadow around it, surface slope, colour
struct Sf { c: vec3f, g: vec2f, ao: f32, sp: f32 };  // surface under construction: albedo, slope, occlusion, gloss

fn put(s: ptr<function, Sf>, f: Ft, gloss: f32) {
  (*s).ao = mix((*s).ao * (1.0 - f.s), 1.0, f.a);
  (*s).c = mix((*s).c, f.c, f.a);
  (*s).g = mix((*s).g, f.g, f.a);
  (*s).sp = mix((*s).sp, gloss, f.a);
}
// Cell -> six 10-bit random numbers (two hash rounds) and coordinates relative to the cell centre.
struct Cell { l: vec2f, h: vec3f, k: vec3f };
fn cellAt(p: vec2f, rot: vec2f, cell: f32, seed: u32) -> Cell {
  let q = vec2f(p.x * rot.x + p.y * rot.y, p.y * rot.x - p.x * rot.y) / cell;
  let ci = floor(q);
  let x = pcg((bitcast<u32>(i32(ci.x)) * 73856093u) ^ (bitcast<u32>(i32(ci.y)) * 19349663u) ^ seed);
  let y = pcg(x ^ 0x9e3779b9u);
  let sh = vec3u(0u, 10u, 20u);
  return Cell(q - ci - 0.5, vec3f((vec3u(x) >> sh) & vec3u(1023u)) / 1023.0, vec3f((vec3u(y) >> sh) & vec3u(1023u)) / 1023.0);
}
fn toWorld(v: vec2f, rot: vec2f) -> vec2f { return vec2f(v.x * rot.x - v.y * rot.y, v.x * rot.y + v.y * rot.x); }
// Contact shadow just outside an object: l = offset from its centre (cell space), longer and darker on the side away from the sun.
fn halo(sd: f32, w: f32, l: vec2f, rot: vec2f) -> f32 {
  let side = saturate(0.5 - 0.75 * dot(toWorld(l, rot), G.sunDir.xz) / max(length(l), 1e-4));
  let t = saturate(1.0 - sd / (w * (0.4 + 1.6 * side)));
  return t * t * (0.5 + side);
}

// Fallen oak leaf: lobed outline, midrib and side veins, curled.
fn leafAt(p: vec2f, cell: f32, rot: vec2f, seed: u32, dens: f32, aa: f32) -> Ft {
  let c = cellAt(p, rot, cell, seed);
  let h = c.h; let k = c.k;
  let hl = 0.3 + 0.19 * k.x;                                   // half length in cells
  let l = c.l - (h.xy - 0.5) * (1.0 - 2.0 * hl);
  let cs = normalize(k.yz - 0.497);
  let u = dot(l, cs) / hl; let v = (l.y * cs.x - l.x * cs.y) / hl;
  let w = 0.5 * sqrt(max(1.0 - u * u, 0.0)) * (0.72 + 0.28 * u) * (0.74 + 0.26 * cos(u * 10.5 + sign(v) * 1.4 + k.z * 6.0));
  let size = hl * cell;
  let sd = (abs(v) - w) * size;
  let on = step(h.z, dens) * (1.0 - smoothstep(0.18, 0.5, aa / size));
  var o: Ft;
  o.a = saturate(0.5 - sd / aa) * on;
  o.s = halo(sd, 0.014, l, rot) * on * 0.45;
  let fine = 1.0 - smoothstep(0.03, 0.12, aa / size);
  let rib = (1.0 - smoothstep(0.0, 0.045, abs(v))) + 0.45 * (1.0 - smoothstep(0.0, 0.06, abs(fract(u * 2.8 - abs(v) * 2.4) - 0.5)));
  let tone = mix(mix(vec3f(0.15, 0.065, 0.025), vec3f(0.25, 0.17, 0.08), h.x), mix(vec3f(0.06, 0.036, 0.02), vec3f(0.27, 0.19, 0.06), k.x), k.z);
  o.c = tone * (0.55 + 0.45 * smoothstep(0.0, 0.22, w - abs(v))) * (1.0 + rib * fine * 0.45);
  o.g = toWorld(cs * ((h.y - 0.5) * 0.5) + vec2f(-cs.y, cs.x) * (v * (h.x - 0.4) * 2.4 + (k.z - 0.5) * 0.4), rot) * fine;
  return o;
}
// Pebble: a half-buried ellipsoid; nz = two noise values that roughen its outline and mottle it.
fn pebbleAt(p: vec2f, cell: f32, rot: vec2f, seed: u32, dens: f32, aa: f32, nz: vec2f) -> Ft {
  let c = cellAt(p, rot, cell, seed);
  let h = c.h; let k = c.k;
  let rr = 0.13 + 0.3 * k.x * k.x;
  let l = c.l - (h.xy - 0.5) * (1.0 - 2.0 * rr);
  let cs = normalize(k.yz - 0.497);
  let e = vec2f(dot(l, cs), l.y * cs.x - l.x * cs.y) / (rr * vec2f(1.0, 0.6 + 0.4 * k.z));
  let rho = length(e) * (1.0 + (h.x - 0.5) * e.x * e.y / (dot(e, e) + 0.15) + (nz.x - 0.5) * 0.5);   // lopsided, soil creeping over the rim
  let size = rr * cell;
  let sd = (rho - 1.0) * size * 0.8;
  let on = step(h.z, dens) * (1.0 - smoothstep(0.25, 0.7, aa / size));
  var o: Ft;
  o.a = saturate(0.5 - sd / aa) * on;
  o.s = halo(sd, 0.5 * size, l, rot) * on * 0.5;
  let z = sqrt(max(1.0 - rho * rho, 0.05));
  o.g = toWorld(-(cs * e.x + vec2f(-cs.y, cs.x) * e.y) * (min(1.0 / z, 3.0) * 0.8), rot);
  o.c = mix(mix(vec3f(0.055, 0.05, 0.044), vec3f(0.17, 0.15, 0.12), h.x * h.x), vec3f(0.11, 0.065, 0.04), step(0.8, k.z)) * (0.35 + 0.65 * z) * (0.6 + 0.8 * nz.y);
  return o;
}
// Twig / straw: a round stick between two points of the cell.
fn twigAt(p: vec2f, cell: f32, rot: vec2f, seed: u32, dens: f32, aa: f32, rad: f32, c0: vec3f, c1: vec3f) -> Ft {
  let c = cellAt(p, rot, cell, seed);
  let h = c.h; let k = c.k;
  let A = (h.xy - 0.5) * 0.84; let ba = (k.xy - 0.5) * 0.84 - A;
  let pa = c.l - A;
  let t = saturate(dot(pa, ba) / max(dot(ba, ba), 1e-4));
  let dv = pa - ba * t;
  let dn = max(length(dv), 1e-5);
  let d = dn * cell;
  let r = rad * (0.6 + 0.8 * k.z) * (1.0 - 0.5 * t);
  let on = step(h.z, dens) * saturate(2.0 * r / aa) * (1.0 - smoothstep(1.5, 4.0, aa / r));
  var o: Ft;
  o.a = saturate(0.5 + (r - d) / aa) * on;
  o.s = halo(d - r, 2.5 * r, dv, rot) * on * 0.4;
  let x = min(d / r, 1.0);
  o.g = toWorld(-dv / dn * (x / sqrt(1.2 - x * x)), rot);
  o.c = mix(c0, c1, k.z) * (0.75 + 0.5 * fract(t * 9.0 + h.z));
  return o;
}
// Clover: three round leaflets with a pale crescent.
fn cloverAt(p: vec2f, cell: f32, rot: vec2f, seed: u32, dens: f32, aa: f32) -> Ft {
  let c = cellAt(p, rot, cell, seed);
  let h = c.h; let k = c.k;
  let r = 0.11 + 0.05 * k.x;
  let l = c.l - (h.xy - 0.5) * (1.0 - 4.2 * r);
  let cs = normalize(k.yz - 0.497) * (r * 1.05);
  let q0 = l - cs;
  let q1 = l - vec2f(-0.5 * cs.x - 0.866 * cs.y, 0.866 * cs.x - 0.5 * cs.y);
  let q2 = l - vec2f(-0.5 * cs.x + 0.866 * cs.y, -0.866 * cs.x - 0.5 * cs.y);
  let d0 = dot(q0, q0); let d1 = dot(q1, q1); let d2 = dot(q2, q2);
  var q = q0;
  if (d1 < min(d0, d2)) { q = q1; } else if (d2 < d0) { q = q2; }
  q /= r;
  let rho = length(q);
  let size = r * cell;
  let on = step(h.z, dens) * (1.0 - smoothstep(0.25, 0.7, aa / size));
  var o: Ft;
  o.a = saturate(0.5 - (rho - 1.0) * size / aa) * on;
  o.s = halo((rho - 1.0) * size, 0.004, l, rot) * on * 0.4;
  o.g = toWorld(-q * 0.45, rot);
  o.c = mix(vec3f(0.018, 0.06, 0.01), vec3f(0.045, 0.115, 0.02), h.x) * (1.0 + 0.7 * (1.0 - smoothstep(0.0, 0.14, abs(rho - 0.55)))) * (0.7 + 0.3 * rho);
  return o;
}
// Jittered cells (points kept away from the cell walls, so the nearest one is among four cells):
// xy = vector to the nearest cell point, z = squared distance to it, w = cell random.
fn voro(p: vec2f) -> vec4f {
  let ip = floor(p - 0.5); let f = p - ip;
  var o = vec4f(0.0, 0.0, 9.0, 0.0);
  for (var i = 0; i < 4; i++) {
    let c = vec2f(f32(i & 1), f32(i >> 1));
    let h = hash22(ip + c);
    let r = c + 0.2 + 0.6 * h - f;
    let d = dot(r, r);
    if (d < o.z) { o = vec4f(r, d, h.x); }
  }
  return o;
}
// Distant flower tint: speciesAt() without its hard patch edges (they are blended over one pixel).
fn flowerTint(n: vec4f, w: f32) -> vec3f {
  let s = fract(n.r * 2.7 + n.g * 1.9) * 6.0;
  let i = floor(s); let f = s - i; let k = u32(i);
  let c = speciesColor(k % SPECIES_N);
  return mix(mix(c, speciesColor((k + 5u) % SPECIES_N), saturate(0.5 - f / w)), speciesColor((k + 1u) % SPECIES_N), saturate((f - 1.0) / w + 0.5));
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let wp = in.wp; let xz = wp.xz;
  let V3 = G.camPos.xyz - wp; let dist = length(V3); let V = V3 / dist;
  var fx = dpdx(xz); var fy = dpdy(xz);
  let lx = length(fx); let ly = length(fy);
  let fw = max(max(lx, ly), 1e-5);                            // pixel footprint on the ground (long axis, m)
  let aa = fw * 0.75;
  // cap the anisotropy of the noise lookups at 4 (the shared sampler would take up to 8 probes at grazing angles)
  let ka = max(fw / (4.0 * max(min(lx, ly), 1e-6)), 1.0);
  if (lx < ly) { fx *= ka; } else { fy *= ka; }
  let d = terrainData(xz);
  let rr = length(xz);
  let n1 = textureSampleGrad(noiseTex, sampRepeat, xz * 0.0105, fx * 0.0105, fy * 0.0105);                   // 24 m patches
  let ns = textureSampleLevel(noiseTex, sampRepeat, xz * 0.0041 + vec2f(0.63, 0.19), 0.0);
  let sw = max(fwidth(ns.r * 2.7 + ns.g * 1.9) * 6.0, 0.9);
  // terrain normal: per-pixel inside the height map, per-vertex in the far blend
  var sl = (vec2f(terrainH(xz + vec2f(0.5, 0.0)), terrainH(xz + vec2f(0.0, 0.5))) - d.r) * 2.0;
  sl = mix(sl, in.g.xy, in.g.z);
  let nT = normalize(vec3f(-sl.x, 1.0, -sl.y));
  let L = G.sunDir.xyz;
  // meadow -> land beyond, along the forest's edge (forestEdge() in core/world.js)
  var kL = 0.0;
  if (rr > 120.0) {
    let a = atan2(xz.y, xz.x);
    kL = smoothstep(-8.0, 12.0, rr - 157.0 - 7.0 * sin(3.0 * a + 1.0) - 5.0 * sin(7.0 * a + 2.3) - 3.0 * sin(13.0 * a) + (n1.r - 0.5) * 14.0);
  }
  var col = vec3f(0.0);
  if (kL < 1.0) {
    let sh = shadowGroundH(wp, 0.0) * cloudShadow(wp);
    // the meadow's canopy colour at distance
    var grass = mix(vec3f(0.040, 0.092, 0.017), vec3f(0.078, 0.104, 0.024), d.a) * (0.8 + 0.4 * n1.r);
    grass += flowerTint(ns, sw) * (d.b * FLOWER_FAR);
    grass *= 0.97 + 0.16 * saturate(textureSampleLevel(noiseTex, sampRepeat, (xz - G.wind.xy * (G.camPos.w * G.wind.w)) * 0.0062, 1.0).r * 1.9 - 0.45);   // gusts silvering the grass (the broad term of gustAt)
    var cover = smoothstep(0.08, 0.5, d.g);                        // grass cover
    var lodF = smoothstep(RK.p.y, RK.p.z, dist);                   // near thatch -> distant grass canopy
    var s: Sf;
    s.c = grass; s.g = vec2f(0.0); s.ao = 1.0; s.sp = 0.0;
    var rk = 9.0;
    if (lodF * cover < 0.999) {
      let df = 1.0 - smoothstep(0.004, 0.04, aa);                  // fine detail fade
      let nm = textureSampleGrad(noiseTex, sampRepeat, (xz.yx + (n1.ab - 0.5) * 7.0) * vec2f(0.057, -0.061), fx.yx * vec2f(0.057, -0.061), fy.yx * vec2f(0.057, -0.061));   // 0.5 - 4 m patches (each finer lookup is warped by the coarser one: no visible tiling)
      let n2 = textureSampleGrad(noiseTex, sampRepeat, (xz + (nm.gr - 0.5) * 1.2) * 0.43, fx * 0.43, fy * 0.43);                                        // 5 - 60 cm
      cover = smoothstep(0.08, 0.5, d.g + (nm.g - 0.5) * 0.3);
      // distance to the nearest boulder footprint
      if (rr < 16.5) {
        for (var i = 0u; i < u32(RK.p.x); i++) {
          let a = RK.r[2u * i]; let b = RK.r[2u * i + 1u];
          let v = xz - a.xy;
          rk = min(rk, (length(vec2f(dot(v, b.xy), v.y * b.x - v.x * b.y) * a.zw) - 1.0) / max(a.z, a.w));
        }
      }
      let nearRock = exp(-max(rk, 0.0) * 2.2);
      let oak = 1.0 - smoothstep(7.0, 19.0, rr + (n1.g - 0.5) * 9.0);       // under the oak's crown: litter
      // a little parallax: everything fine rides on the lumpy soil surface
      let pp = xz + V.xz / max(V.y, 0.35) * ((n2.g - 0.5) * 0.014 * df);
      let p3 = pp + (nm.rg - 0.5) * 0.45;
      let n3 = textureSampleGrad(noiseTex, sampRepeat, p3.yx * vec2f(1.9, -2.1), fx.yx * vec2f(1.9, -2.1), fy.yx * vec2f(1.9, -2.1));  // crumbs and grain
      let moss = smoothstep(0.55, 0.63, nm.r * 0.5 + nm.b * 0.3 + n2.r * 0.25 + nearRock * 0.2 + (n3.g - 0.5) * 0.14 * df - 0.03);
      let soil = mix(vec3f(0.05, 0.032, 0.02), vec3f(0.13, 0.085, 0.05), n3.r * 0.6 + n2.r * 0.4) * (0.55 + 0.6 * n3.b) * (0.8 + 0.4 * n3.a);
      let mossC = mix(vec3f(0.016, 0.045, 0.008), vec3f(0.05, 0.105, 0.016), n3.g * 0.6 + n3.a * 0.4) * (0.65 + 0.7 * n2.g);
      let thatch = mix(vec3f(0.075, 0.062, 0.027), vec3f(0.04, 0.085, 0.02), nm.a * 0.5 + n2.g * 0.5) * (0.65 + 0.7 * n3.r);
      s.c = mix(mix(soil, thatch, cover), mossC, moss * (1.0 - 0.5 * cover));
      s.g = ((n3.ga - 0.5) * 1.5 + (n2.ga - 0.5) * 0.5) * df * mix(1.0, 0.5, moss);
      s.ao = (0.78 + 0.22 * n3.b) * (0.92 + 0.16 * n2.b);
      s.sp = 0.03;
      let litter = saturate(oak * 0.8 + nearRock * 0.5) * (0.25 + 0.75 * smoothstep(0.4, 0.6, nm.g * 0.6 + n2.g * 0.4)) * (1.0 - 0.6 * cover);
      s.c = mix(s.c, vec3f(0.13, 0.085, 0.04), litter * 0.4 * smoothstep(0.012, 0.05, aa));   // the litter's average once it is sub-pixel
      if (aa < 0.06) {
        let bare = 1.0 - cover;
        if (aa < 0.005) {                            // within a couple of metres: packed crumbs of soil, the pile of the moss
          let k2 = 1.0 - smoothstep(0.0008, 0.0025, aa);         // each scale fades before it gets close to pixel size
          let km = 1.0 - smoothstep(0.002, 0.005, aa);
          let v1 = voro(pp * 85.0 + n3.rg * 4.0);    // crumbs ~12 mm
          let v2 = voro(pp.yx * 290.0 + n3.ba * 6.0);  // grains ~3.5 mm
          let k1 = km * mix(0.25 + 0.9 * n3.b, 0.2, max(moss, cover * 0.8));
          var h1 = saturate(1.0 - v1.z * 1.7); var h2 = saturate(1.0 - v2.z * 1.7);
          h1 *= h1; h2 *= h2;                        // rounded tops, slopes that ease out into the gaps
          s.g += v1.xy * (3.4 * k1 * sqrt(h1)) + v2.yx * (1.8 * k2 * sqrt(h2));
          s.c *= mix(1.0, (0.65 + 0.8 * v1.w) * (0.6 + 0.4 * h1), k1) * mix(1.0, (0.8 + 0.5 * v2.w) * (0.65 + 0.35 * h2), k2);
          s.ao *= mix(1.0, 0.7 + 0.3 * h1, k1) * mix(1.0, 0.8 + 0.2 * h2, k2);
        }
        let peb = 0.42 * bare * (1.0 - 0.7 * moss) + nearRock * 0.3;
        if (peb > 0.01) {
          put(&s, pebbleAt(pp, 0.05, vec2f(0.8, 0.6), 11u, peb, aa, n3.ar), 0.1);
          put(&s, pebbleAt(pp, 0.13, vec2f(0.28, 0.96), 12u, peb * 0.3, aa, n3.gb), 0.1);
        }
        let clo = smoothstep(0.45, 0.6, nm.a * 0.6 + n2.b * 0.4) * (0.15 + 0.35 * cover + 0.25 * moss);
        if (aa < 0.012 && clo > 0.01) { put(&s, cloverAt(pp, 0.034, vec2f(0.28, -0.96), 61u, clo, aa), 0.08); }
        if (cover > 0.01 && aa < 0.012) {            // straw of the thatch
          put(&s, twigAt(pp, 0.05, vec2f(0.6, -0.8), 41u, cover * 0.45, aa, 0.0011, vec3f(0.09, 0.07, 0.03), vec3f(0.22, 0.18, 0.08)), 0.1);
        }
        if (litter > 0.01) { put(&s, leafAt(pp, 0.115, vec2f(0.6, 0.8), 22u, litter, aa), 0.2); }
        put(&s, twigAt(pp, 0.17, vec2f(0.92, 0.392), 31u, 0.06 + litter * 0.25, aa, 0.0032, vec3f(0.05, 0.035, 0.022), vec3f(0.11, 0.08, 0.05)), 0.06);
        if (litter > 0.01) { put(&s, leafAt(pp, 0.08, vec2f(-0.5, 0.866), 23u, litter * 0.85, aa), 0.2); }
      }
      lodF *= cover;
      s.c = mix(s.c, grass, lodF);
    }
    let n = normalize(vec3f(nT.x - s.g.x, nT.y, nT.z - s.g.y) + nT * (lodF * 8.0));
    let ndl = max(dot(n, L), 0.0);
    let crown = mix(0.8, 1.0, smoothstep(3.0, 17.0, rr));          // sky hidden by the oak's crown
    let rockAo = mix(0.35, 1.0, smoothstep(-0.05, 0.4, rk));
    let sunK = mix(mix(1.0, 0.7, cover) * s.ao, FAR_SUN, lodF) * mix(0.55, 1.0, smoothstep(-0.02, 0.12, rk));
    let ao = mix(s.ao * mix(1.0, 0.85, cover), 1.0, lodF) * crown * rockAo;
    col = s.c * (G.sunColor.rgb * (ndl * sunK * sh) + ambientIrr(n) * ao);
    col += G.sunColor.rgb * (pow(max(dot(n, normalize(L + V)), 0.0), 48.0) * s.sp * sh * (1.0 - lodF) * ndl);
  }
  if (kL > 0.0) { col = mix(col, landLit(wp, nT, fw, 0.0, vec3f(0.0), 1.0), kL); }
  return vec4f(aerial(col, wp), 1.0);
}
