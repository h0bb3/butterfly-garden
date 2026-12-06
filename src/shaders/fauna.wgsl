// FAUNA - butterflies, bumblebees / hoverflies, dragonflies, gnats and birds.
// No buffers at all: geometry comes from vertex_index, identity from instance_index, and every pose is an analytic
// function of time evaluated in the vertex stage. Instance counts are mirrored in fauna.js.
#include "common.inc.wgsl"
#include "fauna.inc.wgsl"

const N_BEE = 120u;
const N_DRAG = 8u;
const N_FLOCK = 16u;                       // soaring birds; the remaining bird instances are swallows
const T_DRAG = BUTTERFLY_N + N_BEE;        // tube instances: butterflies, bees, dragonflies, then two antennae per butterfly
const T_ANT = T_DRAG + N_DRAG;

// ---- tooling: where the butterflies are over a stretch of time (BG.butterflyTrack in fauna.js) ----
struct TrackU { t0: f32, dt: f32 };
@group(1) @binding(0) var<uniform> TR: TrackU;
@vertex fn vsTrack(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
// column = time index, row = butterfly: xyz = where it is, w = landed 0..1
@fragment fn fsTrack(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let b = butterflyPath(u32(fc.y), TR.t0 + floor(fc.x) * TR.dt);
  return vec4f(b.p, b.sit);
}

// ===================================================== shared =====================================================
struct Fr { p: vec3f, f: vec3f, r: vec3f, u: vec3f };      // origin, forward, right, up
// Frame at p heading along fwd, rolled by bank (rad, positive = leaning to the right).
fn frame(p: vec3f, fwd: vec3f, bank: f32) -> Fr {
  let f = normalize(fwd);
  let r = normalize(cross(f, vec3f(0.0, 1.0, 0.0)));
  let u = cross(r, f) * cos(bank) + r * sin(bank);
  return Fr(p, f, cross(f, u), u);
}
fn toWorld(b: Fr, l: vec3f) -> vec3f { return b.r * l.x + b.u * l.y + b.f * l.z; }   // local (right, up, forward) -> world

// vertex_index -> (x, y) in [0,1]^2 on an nx * ny grid of quads (triangle list, 6 vertices per quad).
fn grid(vi: u32, nx: u32, ny: u32) -> vec2f {
  let c = vi / 6u; let k = vi % 6u;
  return (vec2f(f32(c % nx), f32(c / nx)) + vec2f(f32(k == 1u || k >= 4u), f32(k == 2u || k == 3u || k == 5u))) / vec2f(f32(nx), f32(ny));
}

// Sun visibility for a small flier (vertex stage): the baked soft ground shadow low over the meadow, the shadow map
// higher up inside its box (under and around the oak), times the cloud shadow.
fn sunVis(wp: vec3f) -> f32 {
  let h = wp.y - terrainH(wp.xz);
  let c = G.shadowVP * vec4f(wp, 1.0);
  let k = saturate((1.0 - max(abs(c.x), abs(c.y))) * 12.0) * smoothstep(1.5, 3.0, h) * step(c.z, 1.0);
  let m = textureSampleCompareLevel(shadowTex, shadowSamp, vec2f(c.x, -c.y) * 0.5 + 0.5, c.z - 0.0003);   // one tap: a creature is a point
  return mix(shadowGroundH(wp, h), m, k) * cloudShadow(wp);
}

fn aaStep(e: f32, x: f32, w: f32) -> f32 { return saturate((x - e) / w + 0.5); }                 // anti-aliased step(e, x)
// Box-filtered coverage of a line of half-width hw at distance d, pixel size aa.
fn band(d: f32, hw: f32, aa: f32) -> f32 { let h = 0.5 * aa; return (clamp(d + hw, -h, h) - clamp(d - hw, -h, h)) / aa; }
fn disc(d: f32, rad: f32, aa: f32) -> f32 { return saturate((rad - d) / aa + 0.5) * saturate(2.0 * rad / aa); }
fn ell(u: f32, c: f32, h: f32, r: f32) -> f32 { let x = (u - c) / h; return r * sqrt(max(1.0 - x * x, 0.0)); }

// Hover-and-dart flight (bees, dragonflies): dwell at a waypoint around `home`, then a quick eased dash to the next.
struct Hv { p: vec3f, f: vec2f, s: f32 };                   // position, heading (xz), dash progress 0..1
fn hover(seed: u32, home: vec2f, reach: f32, period: f32, dash: f32, alt: vec2f) -> Hv {
  let x = G.camPos.w / period + rnd(seed) * 97.0 + 1.0;
  let k = u32(x); let fr = x - f32(k);
  let a = rnd3(seed + k * 7477u); let b = rnd3(seed + k * 7477u + 7477u); let z = rnd3(seed + k * 7477u - 7477u);
  let A = home + (a.xy - 0.5) * reach; let B = home + (b.xy - 0.5) * reach; let Z = home + (z.xy - 0.5) * reach;
  let s = smoothstep(1.0 - dash, 1.0, fr);
  let pxz = mix(A, B, s);
  let d = terrainData(pxz);
  let hd = normalize(mix(normalize(A - Z), normalize(B - A), smoothstep(0.2, 0.6, fr / (1.0 - dash))) + vec2f(0.003, 0.001));
  return Hv(vec3f(pxz.x, d.r + meadowHeight(d) + alt.x + alt.y * mix(a.z, b.z, s), pxz.y), hd, s);
}

// =================================================== butterflies ==================================================
// species: 0 monarch, 1 morpho, 2 swallowtail, 3 white / brimstone, 4 peacock
const WSIZE = array<f32, 5>(0.062, 0.085, 0.066, 0.042, 0.046);    // forewing length (m) = the butterfly unit
const FORE = array<vec3f, 5>(vec3f(0.58, 1.5, 0.03), vec3f(0.70, 1.15, 0.04), vec3f(0.60, 1.4, 0.03), vec3f(0.66, 1.3, 0.0), vec3f(0.62, 1.5, 0.07));   // tornus radius, outer-margin exponent, scallop
const HIND = array<vec3f, 5>(vec3f(0.70, 0.05, 0.0), vec3f(0.80, 0.07, 0.0), vec3f(0.66, 0.11, 0.3), vec3f(0.70, 0.0, 0.0), vec3f(0.68, 0.09, 0.0));     // radius, scallop, tail length

struct Bf { fr: Fr, L: f32, k: f32, ph: f32, g: f32, sp: u32, sit: f32, rest: f32 };   // frame, unit (x far magnification), coverage, wing phase, flap gate, species, settled on a flower 0..1, wing angle there
fn stroke(ph: f32) -> f32 { let s = sin(ph); return s + 0.25 * (1.0 - s * s); }   // -1 bottom .. 1 top, lingering at the top
fn bfly(i: u32) -> Bf {
  let t = G.camPos.w;
  let h = rnd3(i * 131u + 71u);
  let B = butterflyPath(i, t);
  var p = B.p + vec3f(0.0, wingBob(i, t) * (1.0 - B.sit), 0.0);
  let pa = butterflyPos(i, t - 0.1); let pb = butterflyPos(i, t + 0.1);
  let sit = smoothstep(0.8, 1.0, B.sit);                              // settled: wings still, body level
  let v = (pb - pa) * 5.0;
  let acc = (pa + pb - 2.0 * p) * 100.0;
  let sp = i % 5u;
  let L = WSIZE[sp] * (0.9 + 0.2 * h.z);
  let ph = t * (50.0 + 25.0 * h.x) + h.y * 40.0;                      // 8 - 12 Hz
  var g = smoothstep(-1.05, -0.65, sin(t * (0.9 + h.y) + h.z * 40.0) + 0.7 * sin(t * (2.3 + h.x) + h.y * 20.0));   // 0 while gliding
  g = mix(g, 1.0, smoothstep(0.0, 0.2, B.sit)) * (1.0 - sit);         // it beats its wings all the way down to a flower
  let hf = v.xz + vec2f(cos(h.x * TAU), sin(h.x * TAU)) * 0.05;
  let hd = normalize(mix(normalize(hf), B.hd, smoothstep(0.55, 1.0, B.sit)) + vec2f(1e-4, 0.0));
  let pitch = mix(0.3 + 0.5 * atan2(v.y, length(v.xz) + 0.5) + 0.15 * cos(ph) * g, 0.2, sit);
  let bank = clamp(dot(acc.xz, vec2f(-hd.y, hd.x)) * 0.12, -0.7, 0.7) * (1.0 - sit);
  p.y -= stroke(ph) * 0.16 * L * g;                                   // the body bobs against the wing stroke
  let k = max(1.0, 2.4 * G.misc.x * distance(p, G.camPos.xyz) / L);   // far away: never smaller than a few pixels, thinner coverage instead
  p.y += 0.085 * L * k * sit;                                         // it stands on the flower: the body just clear of it
  // on a flower the wings are held shut over the back, opening now and then to the sun
  let rest = 1.46 - 1.05 * smoothstep(0.5, 0.95, sin(t * 1.1 + h.y * 40.0)) + 0.025 * sin(t * 6.0 + h.x * 30.0);
  return Bf(frame(p, vec3f(hd.x * cos(pitch), sin(pitch), hd.y * cos(pitch)), bank), L * k, pow(k, -0.7), ph, g, sp, sit, rest);
}
// Wing surface: q = wing-plane position (x = span, y = toward the head; unit = forewing length), side = -1 left, +1 right.
fn wingP(b: Bf, q: vec2f, side: f32) -> vec3f {
  let a = mix(mix(0.5, 0.35 + 1.05 * stroke(b.ph - 0.35 * q.x * q.x - 0.45 * max(0.1 - q.y, 0.0)), b.g), b.rest, b.sit);   // tips and hindwings lag
  return b.fr.p + toWorld(b.fr, vec3f(side * (0.04 + q.x * cos(a)), 0.035 + q.x * sin(a), q.y + 0.02)) * b.L;
}

struct WOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) q: vec2f,
  @location(3) lit: vec3f,                          // sun visibility, coverage, side
  @location(4) @interpolate(flat) id: vec2u,        // species, butterfly index
  @location(5) t: vec3f,                            // world direction of +q.x
};
@vertex fn vsWing(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WOut {
  let i = ii >> 1u; let side = f32(ii & 1u) * 2.0 - 1.0;
  let b = bfly(i);
  let g = grid(vi, 5u, 4u);
  let q = vec2f(g.x * 0.96, mix(select(-0.72, -0.98, b.sp == 2u), 0.7, g.y));
  let p = wingP(b, q, side);
  var o: WOut;
  o.wp = p;
  o.t = wingP(b, q + vec2f(0.02, 0.0), side) - p;
  o.n = side * cross(o.t, wingP(b, q + vec2f(0.0, 0.02), side) - p);
  o.q = q; o.lit = vec3f(sunVis(b.fr.p), b.k, side); o.id = vec2u(b.sp, i);
  o.pos = G.viewProj * vec4f(p, 1.0);
  return o;
}

fn dots(x: f32, w: f32, y: f32, rad: f32, aa: f32) -> f32 { return disc(length(vec2f((fract(x) - 0.5) * w, y)), rad, aa); }   // a row of dots, one per cell of width w

struct Art { c: vec3f, m: f32, uv: f32, b: f32 };   // albedo, iridescence, ultraviolet signal, pleat slope
// Wing painting. s / rho = fan coordinates (rho = 1 on the outer margin), R = margin radius, r = distance from the root,
// span = fan angle (rad), q = wing-plane position, aa = pixel size; all lengths in forewing lengths.
fn wingArt(sp: u32, vr: u32, fore: bool, top: bool, s: f32, rho: f32, R: f32, r: f32, span: f32, q: vec2f, aa: f32) -> Art {
  let v = fract(s * 8.0);                             // eight vein cells across the fan
  let arc = span * r * 0.125;                         // width of a cell here
  let cr = select(0.42, 0.5, fore) * (1.0 - pow(abs((s - 0.6) / 0.3), 3.0));       // discal cell: the veins start from its rim
  let vd = select(min((0.5 - abs(v - 0.5)) * arc, (rho - cr) * R), (cr - rho) * R, rho < cr);   // distance to the nearest vein
  let ar = aa / R;                                    // pixel size in rho
  var c: vec3f; var m = 0.0; var uv = 0.0;
  switch sp {
    case 0u {                                         // monarch: orange cells, black veins and borders with white dots
      var blk = max(band(vd, 0.005 + 0.011 * rho, aa), aaStep(0.80 + 0.025 * cos(TAU * v), rho, ar + 0.01));
      var wht = max(dots(v * 2.0, arc * 0.5, (rho - 0.865) * R, 0.017, aa), dots(v * 2.0, arc * 0.5, (rho - 0.95) * R, 0.011, aa));
      c = mix(vec3f(0.88, 0.38, 0.025), vec3f(0.74, 0.14, 0.01), smoothstep(0.1, 0.8, rho));
      if (!top) { c = c * 0.75 + vec3f(0.2, 0.13, 0.06); }
      if (fore) {                                     // dark apex with pale spots
        let ap = aaStep(0.60, s, 0.06) * aaStep(0.52, rho, 0.06);
        blk = max(blk, ap);
        wht = max(wht, ap * dots(v, arc, (rho - 0.66) * R, 0.026, aa));
      }
      c = mix(mix(c, vec3f(0.012), blk), vec3f(0.9, 0.88, 0.8), wht);
      uv = wht;
    }
    case 1u {                                         // morpho: structural blue above, brown with eye-spots below
      if (top) {
        let brd = aaStep(0.93 - select(0.0, 0.30 * smoothstep(0.45, 1.0, s), fore), rho, ar + 0.03);
        let wht = dots(v, arc, (rho - 0.955) * R, 0.012, aa) * brd;
        m = (1.0 - brd) * (1.0 - 0.5 * band(vd, 0.004, aa)) * smoothstep(0.03, 0.18, rho);
        c = mix(vec3f(0.004, 0.008, 0.03), vec3f(0.8), wht);
        uv = wht;
      } else {
        c = vec3f(0.15, 0.085, 0.04) * (0.8 + 0.3 * sin(rho * 30.0 + 4.0 * sin(s * 25.0)) * saturate(1.0 - ar * 12.0));
        let on = step(1.0, s * 8.0) * step(s * 8.0, 6.0);
        let d = length(vec2f((v - 0.5) * arc, (rho - 0.64) * R));
        c = mix(c, vec3f(0.75, 0.55, 0.12), disc(d, 0.42 * arc, aa) * on);
        c = mix(c, vec3f(0.01), disc(d, 0.3 * arc, aa) * on);
        c = mix(c, vec3f(0.9), disc(d, 0.09 * arc, aa) * on);
      }
    }
    case 2u {                                         // swallowtail: yellow with tiger stripes, blue and red on the hindwing
      let gr = vec3f(0.93, 0.70, 0.07);
      let vein = band(vd, 0.005 + 0.01 * rho, aa);
      var blk = max(max(vein, aaStep(0.72 + 0.02 * cos(TAU * v), rho, ar + 0.01)), 1.0 - aaStep(0.13, rho, 0.05));
      let lun = dots(v, arc, (rho - 0.87) * R, 0.3 * arc, aa) * step(rho, 1.0);
      if (fore) {
        let sd = abs(fract(q.x * 4.6 + 0.25) - 0.5) / 4.6;      // stripes run back from the leading edge
        blk = max(blk, band(sd, 0.034 * smoothstep(0.05, 0.75, s), aa) * step(q.x, 0.6));
      } else {
        blk = max(blk, 1.0 - aaStep(0.1, s, 0.04));
      }
      c = mix(mix(gr, vec3f(0.012), blk), gr, lun);
      if (!fore) {
        let blue = aaStep(0.74, rho, ar + 0.02) * (1.0 - aaStep(0.83, rho, ar + 0.02)) * (1.0 - vein);
        let red = disc(length(vec2f((s - 0.1) * span * r, (rho - 0.80) * R)), 0.045, aa + 0.01);
        c = mix(mix(c, vec3f(0.05, 0.2, 0.85), blue * 0.85), vec3f(0.85, 0.16, 0.02), red);
        uv = blue;
      }
      if (!top) { c = c * 0.8 + vec3f(0.1, 0.085, 0.04); }
    }
    case 3u {
      let vein = band(vd, 0.004, aa);
      if ((vr & 1u) == 0u) {                          // small white: black tips and spots
        c = select(vec3f(0.74, 0.72, 0.38), vec3f(0.78, 0.78, 0.70), top || fore);
        c = mix(c, vec3f(0.2), 0.7 * (1.0 - smoothstep(0.0, 0.3, rho)));
        c *= 1.0 - 0.3 * vein;
        if (fore) {
          let k = max(aaStep(0.72, s, 0.08) * aaStep(0.78, rho, 0.06), max(disc(distance(q, vec2f(0.50, 0.33)), 0.045, aa + 0.01), disc(distance(q, vec2f(0.43, 0.12)), 0.04, aa + 0.01)));
          c = mix(c, vec3f(0.03), k * select(0.5, 1.0, top));
        }
      } else {                                        // brimstone: lemon with an orange spot
        let spot = disc(distance(q, select(vec2f(0.38, -0.25), vec2f(0.45, 0.32), fore)), 0.028, aa + 0.008);
        c = mix(vec3f(0.74, 0.70, 0.04), vec3f(0.50, 0.62, 0.06), rho * rho) * (1.0 - 0.25 * vein);
        c = mix(c, vec3f(0.85, 0.25, 0.02), spot);
        uv = spot;
      }
    }
    default {                                         // peacock: rust red with four big eye-spots, near-black below
      if (top) {
        c = vec3f(0.34, 0.035, 0.018) * (1.15 - 0.5 * rho);
        c = mix(c, vec3f(0.04, 0.03, 0.025), max(aaStep(0.86, rho, ar + 0.03), 1.0 - aaStep(0.2, rho, 0.12)));
        c *= 1.0 - 0.5 * band(vd, 0.005, aa);
        let w = aa + 0.012;                           // soft-edged rings
        if (fore) {
          let bars = aaStep(0.84, s, 0.03) * (1.0 - aaStep(0.72, rho, 0.03));
          c = mix(c, mix(vec3f(0.012), vec3f(0.85, 0.7, 0.3), aaStep(0.5, fract(rho * 3.6), 0.12)), bars);
          let e = q - vec2f(0.59, 0.31); let d = length(e);
          let blue = aaStep(0.0, e.x + e.y, 0.06);
          c = mix(c, vec3f(0.012), disc(d, 0.13, w));
          c = mix(c, mix(vec3f(0.9, 0.72, 0.3), vec3f(0.3, 0.38, 0.9), blue), disc(d, 0.10, w));
          c = mix(c, vec3f(0.24, 0.02, 0.02), disc(d, 0.06, w * 2.0));
          uv = (disc(d, 0.10, w) - disc(d, 0.06, w * 2.0)) * blue;
        } else {
          let e = q - vec2f(0.385, -0.25); let d = length(e);
          let blue = disc(length(e - vec2f(0.012, -0.01)), 0.045, w * 2.0);
          c = mix(c, vec3f(0.75, 0.68, 0.5), disc(d, 0.115, w));
          c = mix(c, vec3f(0.012), disc(d, 0.09, w));
          c = mix(c, vec3f(0.25, 0.36, 0.9), blue);
          uv = blue;
        }
      } else {
        c = vec3f(0.028, 0.02, 0.016) * (0.7 + 0.5 * sin(rho * 46.0 + 5.0 * sin(s * 31.0)) * saturate(1.0 - ar * 18.0));
      }
    }
  }
  return Art(c, m, uv, (1.0 - 2.0 * v) * saturate(1.0 - 3.0 * aa / arc) * smoothstep(cr, cr + 0.08, rho));
}

@fragment fn fsWing(in: WOut) -> @location(0) vec4f {
  let q = in.q; let sp = in.id.x;
  let nz = textureSample(noiseTex, sampRepeat, q * 2.3);              // a = powdery scales, r = blotchy pigment (mip-faded)
  let aa = max(length(fwidth(q)) * 0.7, 1e-5);
  // outlines: two fans around the wing roots, forewing and hindwing
  let F = FORE[sp]; let Hd = HIND[sp];
  let df = q - vec2f(0.0, 0.12); let dh = q - vec2f(0.0, 0.03);
  let rf = length(df); let rh = length(dh);
  let sf = saturate((atan2(df.y, df.x) + 0.62) / 1.18); let sh = saturate((atan2(dh.y, dh.x) + 1.5) / 1.95);
  let Rf = mix(F.x, 1.0, pow(sf, F.y)) * (1.0 - F.z * sin(PI * fract(sf * 8.0)));
  let Rh = Hd.x * (1.0 - 0.9 * (sh - 0.45) * (sh - 0.45)) * (1.0 - Hd.y * sin(PI * fract(sh * 8.0)));
  let tl = (sh - 0.25) / 0.036;
  let gf = rf - Rf * (1.0 - pow(sf, 30.0)) * (1.0 - pow(1.0 - sf, 20.0));
  let gh = rh - Rh * (1.0 - pow(sh, 16.0)) * (1.0 - pow(1.0 - sh, 16.0)) - Hd.z * exp(-tl * tl * tl * tl);
  let g = min(gf, gh);
  let alpha = saturate(0.5 - g / max(fwidth(g), 1e-6)) * in.lit.y;
  if (alpha < 0.02) { discard; }

  let V = normalize(G.camPos.xyz - in.wp);
  let n0 = normalize(in.n);
  let top = dot(n0, V) > 0.0;                                         // looking at the upper side
  let fore = select(gh >= 0.0, gf < 0.0, top);                        // the forewing overlaps from above, the hindwing from below
  var P: Art; var d = dh;
  if (fore) { P = wingArt(sp, in.id.y / 5u, true, top, sf, rf / Rf, Rf, rf, 1.18, q, aa); d = df; }
  else { P = wingArt(sp, in.id.y / 5u, false, top, sh, rh / Rh, Rh, rh, 1.95, q, aa); }
  let ao = select(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.08, select(gh, gf, top)), fore != top);   // shaded by the wing on top
  let alb = P.c * (0.8 + 0.22 * nz.a + 0.2 * nz.r) * ao * (0.45 + 0.55 * aaStep(0.006, -g, aa))        // dark rim,
            * (0.6 + 0.4 * smoothstep(0.03, 0.3, length(d)));                                       // dusky base

  // pleated membrane: the cells between the veins tilt alternately
  let tx = normalize(in.t - n0 * dot(in.t, n0));
  let sl = 0.2 * P.b * vec2f(-d.y, d.x) / max(length(d), 1e-3);
  var n = normalize(n0 - tx * (sl.x * in.lit.z) - cross(n0, tx) * (sl.y * in.lit.z));
  n = select(-n, n, top);
  let L = G.sunDir.xyz; let nl = dot(n, L);
  let H = normalize(L + V); let nh = saturate(dot(n, H)); let nv = saturate(dot(n, V));
  let sun = G.sunColor.rgb * in.lit.x;
  let amb = ambientIrr(n);
  var col = alb * (sun * max(nl, 0.0) + amb);
  col += alb * sqrt(alb) * 0.9 * (sun * max(-nl, 0.0) + ambientIrr(-n) * 0.4);            // light through the wing
  col += sun * max(nl, 0.0) * pow(nh, 14.0) * 0.16 * (0.4 + nz.a) * (0.25 + alb);          // sheen of the scales
  // morpho: structural colour, electric blue face-on, violet at grazing angles, flashing cyan toward the highlight
  let ir = mix(mix(vec3f(0.05, 0.0, 0.45), vec3f(0.0, 0.2, 1.0), nv * nv), vec3f(0.0, 0.6, 1.0), 0.7 * pow(nh, 10.0));
  col += P.m * ir * (sun * (0.35 * max(nl, 0.0) + 1.3 * pow(nh, 8.0) * step(0.0, nl)) + amb);
  col += vec3f(0.45, 0.2, 1.0) * (P.uv * G.misc.z * 1.2);                                  // ultraviolet signals (butterfly vision)
  col += uvGlow((luma(alb) * 0.5 + 0.012) * (0.5 + 0.5 * nz.a)) + P.m * ir * (0.25 * G.misc.w);   // by night the scales that reflect ultraviolet show
  return vec4f(applyFog(col, in.wp), alpha);
}

// ============================================ bees, hoverflies, dragonflies =======================================
struct Cr { fr: Fr, S: f32, ph: f32, vr: u32 };            // frame, body length, wing phase, variant
fn beeHome(c: u32) -> vec2f {                               // a flower patch: the best of a few random candidates
  var best = vec2f(0.0); var bv = -1.0;
  for (var j = 0u; j < 6u; j++) {
    let h = rnd2(c * 613u + j * 97u + 11u);
    let p = vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (9.0 + 50.0 * h.y);
    let v = terrainData(p).b;
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}
fn bee(i: u32) -> Cr {                                      // five to a patch; every third one is a hoverfly
  let t = G.camPos.w;
  let h = rnd3(i * 389u + 5u);
  let hv = hover(i * 31u + 7u, beeHome(i / 5u) + (h.xy - 0.5) * 1.5, 2.6, 1.6 + 1.6 * h.z, 0.3, vec2f(0.03, 0.2));
  let m = sin(PI * hv.s);
  let p = hv.p + vec3f(0.0, 0.1 * m, 0.0) + 0.012 * vec3f(sin(t * 9.0 + h.x * 30.0), sin(t * 13.0 + h.y * 30.0), cos(t * 11.0 + h.z * 30.0));
  let pitch = mix(0.6, 0.15, m);
  let vr = u32(i % 3u == 2u);
  return Cr(frame(p, vec3f(hv.f.x * cos(pitch), sin(pitch), hv.f.y * cos(pitch)), 0.0), mix(0.027, 0.016, f32(vr)) * (0.85 + 0.3 * h.x), 0.0, vr);
}
fn dragon(i: u32) -> Cr {
  let t = G.camPos.w;
  let h = rnd3(i * 733u + 19u);
  let hv = hover(i * 53u + 3u, vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (24.0 + 28.0 * h.y), 22.0, 3.0 + 1.5 * h.z, 0.6, vec2f(0.5, 2.0));
  let p = hv.p + 0.015 * vec3f(sin(t * 5.0 + h.x * 30.0), sin(t * 7.0 + h.y * 30.0), cos(t * 6.0 + h.z * 30.0));
  return Cr(frame(p, vec3f(hv.f.x, -0.15 * sin(PI * hv.s), hv.f.y), 0.0), 0.085 * (0.9 + 0.2 * h.y), t * 150.0 + h.z * 9.0, i % 3u);
}

// Body centre line (right, up, forward) and radius at u (0 = tail .. 1 = head), in creature units.
fn spine(kind: u32, side: f32, u: f32) -> vec4f {
  switch kind {
    case 0u {                                               // butterfly (unit = forewing length): abdomen, thorax, head
      let d = max(0.42 - u, 0.0);
      return vec4f(0.0, -0.6 * d * d, (u - 0.63) * 0.6 + 0.07, max(max(ell(u, 0.23, 0.24, 0.04), ell(u, 0.63, 0.2, 0.068)), ell(u, 0.91, 0.09, 0.048)));
    }
    case 1u {                                               // bee (unit = body length): abdomen curled under, round thorax
      let d = max(0.5 - u, 0.0);
      return vec4f(0.0, -0.9 * d * d, u - 0.6, max(max(ell(u, 0.27, 0.28, 0.23), ell(u, 0.66, 0.2, 0.22)), ell(u, 0.9, 0.1, 0.14)));
    }
    case 2u {                                               // dragonfly: needle abdomen, deep thorax, big head
      let x = (u - 0.36) / 0.37; let k = (u - 0.1) / 0.07;
      return vec4f(0.0, 0.012 * smoothstep(0.7, 0.8, u) * (1.0 - smoothstep(0.88, 0.93, u)), u - 0.8,
                   max(max((0.015 + 0.004 * exp(-k * k)) * pow(max(1.0 - x * x, 0.0), 0.25) + 0.0015 * abs(sin(u * 42.4)), ell(u, 0.82, 0.1, 0.06)), ell(u, 0.955, 0.047, 0.05)));
    }
    default {                                               // butterfly antenna with a clubbed tip
      return vec4f(side * (0.022 + 0.12 * u + 0.05 * u * u), 0.045 + 0.2 * u - 0.08 * u * u, 0.245 + 0.34 * u,
                   (0.0035 + 0.007 * smoothstep(0.75, 0.9, u)) * (1.0 - pow(u, 12.0)));
    }
  }
}

fn aspect(kind: u32, u: f32) -> vec2f {                       // cross-section (width, height): a dragonfly's wide head and deep thorax
  if (kind != 2u) { return vec2f(1.0); }
  let h = smoothstep(0.895, 0.92, u); let t = smoothstep(0.7, 0.75, u) * (1.0 - h);
  return vec2f(1.0 + 0.35 * h - 0.1 * t, 1.0 + 0.25 * t);
}

struct TOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,                           // u along the body, angle around it (0 and 1 = back, 0.5 = belly)
  @location(3) lit: vec2f,                          // sun visibility, coverage
  @location(4) @interpolate(flat) id: vec3u,        // kind (0 butterfly, 1 bee, 2 dragonfly, 3 antenna), variant, 1 = fur halo
};
// Instances: butterflies, bees, dragonflies, then two antennae per butterfly. The same index + 1024 draws the fur halo:
// a slightly larger shell that is only visible near its silhouette and gives furry bodies a soft outline.
@vertex fn vsTube(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> TOut {
  let ii = inst & 1023u; let halo = inst >> 10u;
  var kind = 3u; var side = f32(ii & 1u) * 2.0 - 1.0; var nx = 4u; var ny = 8u; var rmax = 0.0035; var fur = 0.0;
  var fr: Fr; var S: f32; var cov = 1.0; var vr = 0u;
  if (ii < BUTTERFLY_N || ii >= T_ANT) {
    let b = bfly(select(ii, (ii - T_ANT) >> 1u, ii >= T_ANT));
    fr = b.fr; S = b.L; cov = b.k; vr = b.sp;
    if (ii < T_ANT) { kind = 0u; rmax = 0.068; nx = 10u; ny = 16u; fur = 0.02; }
  } else if (ii < T_DRAG) {
    let c = bee(ii - BUTTERFLY_N);
    fr = c.fr; S = c.S; vr = c.vr; kind = 1u; rmax = 0.23; nx = 10u; ny = 10u; fur = 0.06 * f32(1u - vr);
  } else {
    let c = dragon(ii - T_DRAG);
    fr = c.fr; S = c.S; vr = c.vr; kind = 2u; rmax = 0.02; nx = 8u; ny = 16u;
  }
  let g = grid(vi, nx, ny);
  let c0 = spine(kind, side, g.y); let ca = spine(kind, side, g.y - 0.01); let cb = spine(kind, side, g.y + 0.01);
  let T = normalize(cb.xyz - ca.xyz);
  let B1 = normalize(cross(T, vec3f(1.0, 0.0, 0.0)));
  let e = aspect(kind, g.y);
  let B2 = cross(B1, T);
  let ring = B1 * (cos(g.x * TAU) * e.y) + B2 * (sin(g.x * TAU) * e.x);
  // keep thin bodies at least ~1.2 px wide and thin out their coverage instead
  let px = G.misc.x * distance(fr.p, G.camPos.xyz);
  let fat = max(1.0, 0.6 * px / (rmax * S));
  if (halo == 1u) { cov *= saturate(fur * S / px - 0.5); }               // no halo once the fur is thinner than a pixel
  var o: TOut;
  if (kind == 0u) { fur *= smoothstep(0.42, 0.5, g.y); }                 // a butterfly's abdomen is smooth
  o.wp = fr.p + toWorld(fr, c0.xyz + ring * (c0.w * fat + f32(halo) * fur * smoothstep(0.0, 0.15, c0.w / rmax))) * S;
  o.n = toWorld(fr, B1 * (cos(g.x * TAU) / e.y) + B2 * (sin(g.x * TAU) / e.x) - T * ((cb.w - ca.w) / distance(cb.xyz, ca.xyz)));
  o.uv = g.yx; o.lit = vec2f(sunVis(fr.p), cov / fat); o.id = vec3u(kind, vr, halo);
  o.pos = select(G.viewProj * vec4f(o.wp, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), halo == 1u && cov < 0.02);
  return o;
}

const BODY = array<vec3f, 5>(vec3f(0.02), vec3f(0.07, 0.05, 0.04), vec3f(0.42, 0.3, 0.04), vec3f(0.3, 0.3, 0.27), vec3f(0.14, 0.06, 0.03));
const DRAGC = array<vec3f, 3>(vec3f(0.02, 0.25, 0.75), vec3f(0.03, 0.42, 0.12), vec3f(0.62, 0.05, 0.02));
@fragment fn fsTube(in: TOut) -> @location(0) vec4f {
  let kind = in.id.x; let vr = in.id.y;
  let u = in.uv.x; let a = abs(in.uv.y * 2.0 - 1.0);                  // a: 1 on the back, 0 on the belly
  let nz4 = textureSample(noiseTex, sampRepeat, in.uv * vec2f(3.0, 2.0)); let nz = nz4.a;
  let hair = textureSample(noiseTex, sampRepeat, in.uv * vec2f(1.2, 2.0)).a;
  let aa = max(fwidth(u), 1e-5);
  let uu = u + (nz - 0.5) * 0.05;                                      // ragged, hairy band edges
  var alb = vec3f(0.012); var fuzz = vec3f(0.0); var gloss = 0.0;
  switch kind {
    case 0u {                                               // butterfly: furry, tinted by species
      let t = BODY[vr];
      alb = t * (0.65 + 0.35 * aaStep(0.5, fract(uu * 9.0), aa * 9.0 + 0.3)) * mix(1.0, 0.25, f32(vr == 2u) * aaStep(0.72, a, 0.1));
      if (vr == 0u) { alb = mix(alb, vec3f(0.8), disc(length(fract(vec2f(u * 14.0, in.uv.y * 8.0)) - 0.5), 0.2, aa * 14.0) * step(0.45, u)); }
      fuzz = t * 0.6 + 0.02;
      gloss = aaStep(0.87, u, 0.02) * (1.0 - aaStep(0.28, abs(a - 0.5), 0.1));         // eyes
      alb = mix(alb, vec3f(0.05, 0.025, 0.015), gloss);
    }
    case 1u {
      if (vr == 0u) {                                       // bumblebee: black, golden collar and belt, pale tail
        let gold = max(aaStep(0.72, uu, 0.03) * (1.0 - aaStep(0.84, uu, 0.03)), aaStep(0.27, uu, 0.03) * (1.0 - aaStep(0.40, uu, 0.03)));
        alb = mix(mix(vec3f(0.012), vec3f(0.75, 0.42, 0.03), gold), vec3f(0.65, 0.62, 0.52), 1.0 - aaStep(0.13, uu, 0.03));
        fuzz = alb * 0.7 + 0.03;
      } else {                                              // hoverfly: glossy, wasp-banded abdomen, big russet eyes
        alb = mix(vec3f(0.012), vec3f(0.8, 0.5, 0.03), aaStep(0.5, fract(uu * 11.0), aa * 11.0 + 0.1) * step(u, 0.5));
        alb = mix(alb, vec3f(0.16, 0.045, 0.03), aaStep(0.84, u, 0.02));
        alb += vec3f(0.1, 0.075, 0.03) * step(0.5, u) * step(u, 0.84);
        gloss = 0.6;
      }
    }
    case 2u {                                               // dragonfly: enamelled, ringed abdomen, jewel eyes
      let t = DRAGC[vr];
      let sg = fract(u * 13.5);
      let abd = 1.0 - aaStep(0.74, u, 0.01);
      alb = mix(t, vec3f(0.3, 0.28, 0.14), smoothstep(0.35, 0.05, a));                                  // pale belly
      alb = mix(alb, t * 0.25 + vec3f(0.4, 0.38, 0.12), abd * disc(length(vec2f((sg - 0.3) * 0.5, a - 0.55)), 0.13, aa * 13.5));   // flank spots
      alb = mix(alb, vec3f(0.01), max(abd * band((0.5 - abs(sg - 0.5)) / 13.5, 0.004, aa), aaStep(0.86, a, 0.08) * 0.85));   // joints, dark back
      alb = mix(alb, mix(t * 0.35, vec3f(0.3, 0.33, 0.1), 0.7 * band(abs(fract(u * 11.0 + a * 1.3) - 0.5), 0.1, aa * 11.0)), 1.0 - abd);   // striped thorax
      alb = mix(alb, mix(vec3f(0.03, 0.26, 0.2), vec3f(0.22, 0.05, 0.02), smoothstep(0.35, 0.8, a)), aaStep(0.905, u, 0.006));   // eyes
      gloss = 1.0;
    }
    default {}
  }
  alb *= 0.8 + 0.4 * nz;
  let V = normalize(G.camPos.xyz - in.wp);
  let L = G.sunDir.xyz;
  let sun = G.sunColor.rgb * in.lit.x;
  let back = pow(saturate(-dot(V, L)), 3.0);
  if (in.id.z == 1u) {                                      // fur halo: tufts fading out toward the silhouette
    let nh = saturate(dot(normalize(in.n), V));
    let al = in.lit.y * smoothstep(0.02, 0.4, nh) * (1.0 - smoothstep(0.5, 0.68, nh)) * aaStep(0.5, hair, 0.2);
    if (al < 0.02) { discard; }
    return vec4f(applyFog((alb + fuzz * 0.5) * (sun * (0.5 + 2.0 * back) + ambientIrr(-V)), in.wp), al);
  }
  let n = normalize(in.n + (nz4.rgb - 0.5) * (1.0 - gloss) * 0.8);                        // fur roughens the shading
  let nv = saturate(dot(n, V));
  let amb = ambientIrr(n);
  var col = alb * (sun * saturate(dot(n, L) * 0.75 + 0.25) + amb);
  col += fuzz * pow(1.0 - nv, 3.0) * (sun * (0.25 + 2.0 * back) + amb);                   // hair halo, bright when back-lit
  col += gloss * (sun * pow(saturate(dot(n, normalize(L + V))), 60.0) * 1.5 + skyColor(reflect(-V, n)) * (0.04 + 0.5 * pow(1.0 - nv, 4.0)));
  return vec4f(applyFog(col, in.wp), in.lit.y);
}

// Glassy wings (transparent pass, premultiplied): dragonfly wings (five motion-blur ghosts each) and the blurred wing
// fans of bees and hoverflies.
struct GOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) lit: vec2f,                          // sun visibility, weight
  @location(4) @interpolate(flat) kind: u32,
};
@vertex fn vsGlass(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> GOut {
  let g = grid(vi, 1u, 1u);
  let side = f32(ii & 1u) * 2.0 - 1.0;
  var o: GOut;
  var c: Cr; var l: vec3f; var nl: vec3f; var w = 1.0; var size: f32;
  if (ii < N_DRAG * 20u) {
    c = dragon(ii / 20u);
    let hind = f32((ii >> 1u) & 1u);
    let ph = c.ph - f32((ii >> 2u) % 5u) * G.camRight.w * 30.0 + hind * 2.2;     // ghosts spread over the frame time
    let a = 0.12 + 0.5 * sin(ph);
    let sp = normalize(vec3f(side * cos(a), sin(a), 0.14 - 0.3 * hind));
    let c0 = normalize(vec3f(0.0, 0.0, 1.0) - sp * sp.z);
    let n0 = cross(c0, sp) * side;
    let ch = c0 * cos(0.4 * cos(ph)) + n0 * sin(0.4 * cos(ph));                    // the wing twists through the stroke
    l = vec3f(side * 0.035, 0.06, 0.06 - 0.075 * hind) + sp * (g.x * (0.6 - 0.03 * hind)) + ch * ((g.y - 0.5) * (0.17 + 0.04 * hind));
    nl = cross(ch, sp) * side;
    w = 0.2; size = 0.08;
    o.kind = 0u;
  } else {
    c = bee((ii - N_DRAG * 20u) >> 1u);
    let ax = normalize(vec3f(side, 0.5, -0.2));
    let ay = normalize(vec3f(0.0, 0.3, 1.0) - ax * dot(ax, vec3f(0.0, 0.3, 1.0)));
    l = vec3f(side * 0.14, 0.2, 0.08) + (ax * g.x + ay * (g.y * 2.0 - 1.0)) * 0.8;
    nl = cross(ay, ax) * side;
    size = 0.5;
    o.kind = 1u;
  }
  o.wp = c.fr.p + toWorld(c.fr, l) * c.S;
  o.n = toWorld(c.fr, nl);
  o.uv = vec2f(g.x, g.y * 2.0 - 1.0);
  o.lit = vec2f(sunVis(c.fr.p), w * saturate(size * c.S / (G.misc.x * distance(o.wp, G.camPos.xyz)) - 0.3));   // fade out below a pixel
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}

@fragment fn fsGlass(in: GOut) -> @location(0) vec4f {
  let x = in.uv.x; let y = in.uv.y;
  let nz = textureSample(noiseTex, sampRepeat, in.uv * vec2f(0.6, 0.15)).rg - 0.5;
  let aa = fwidth(in.uv);
  var am = 0.0; var av = 0.0;                                           // membrane and vein opacity
  if (in.kind == 0u) {
    let hw = 1.28 * pow(max(x, 1e-4), 0.35) * pow(max(1.0 - x, 0.0), 0.3);   // half chord: narrow root, blunt tip
    let e = saturate((hw - abs(y)) / aa.y + 0.5);
    let yy = y / max(hw, 1e-3);
    let cx = x * 30.0 + 0.5 * floor(yy * 3.0 + 3.0);                    // brick-like net of cells between the long veins
    let net = max(band(0.5 - abs(fract(cx) - 0.5), 0.07, aa.x * 30.0), band(0.5 - abs(fract(yy * 3.0) - 0.5), 0.05, aa.y * 3.0 / max(hw, 0.05)));
    let front = aaStep(0.86, yy, 0.03);                                 // stiff leading edge
    let stigma = aaStep(0.82, x, 0.01) * (1.0 - aaStep(0.9, x, 0.01)) * aaStep(0.55, yy, 0.05);
    av = e * saturate(net * 0.6 + front + stigma);
    am = e * 0.07;
  } else {
    let r = length(in.uv); let th = abs(atan2(y, x)) / 0.95;
    am = 0.07 * smoothstep(1.0, 0.7, r) * smoothstep(0.03, 0.3, r) * smoothstep(1.0, 0.55, th) * (1.0 + 1.2 * smoothstep(0.3, 0.8, th));
  }
  let V = normalize(G.camPos.xyz - in.wp);
  var n = normalize(normalize(in.n) + vec3f(nz.x, 0.0, nz.y) * 0.3);
  n *= sign(dot(n, V));
  let L = G.sunDir.xyz;
  let nv = saturate(dot(n, V));
  let sun = G.sunColor.rgb * in.lit.x;
  let fres = 0.03 + 0.5 * pow(1.0 - nv, 4.0);
  let film = 0.8 + 0.2 * cos(TAU * (nv * 1.5 + vec3f(0.0, 0.33, 0.67)));               // thin-film tint
  let H = normalize(L + V);
  let spec = sun * (pow(saturate(dot(n, H)), 200.0) * 5.0 + pow(saturate(dot(-n, normalize(L - V * 0.999))), 60.0) * 0.3);   // glint + glow of the sun through the wing
  let lit = sun * (0.3 + 0.4 * abs(dot(n, L))) + ambientIrr(n);
  let cover = saturate(am + av);
  var pm = vec3f(0.5, 0.46, 0.38) * lit * am + vec3f(0.03, 0.02, 0.015) * lit * av + (skyColor(reflect(-V, n)) * fres * film + spec) * saturate((am + av) * 8.0);
  pm = pm * fogTransmittance(in.wp) + applyFog(vec3f(0.0), in.wp) * cover;
  return vec4f(pm, cover) * in.lit.y;
}

// ====================================================== gnats =====================================================
// Three dancing swarms under the sunward edge of the oak crown, glittering where the low sun reaches them.
fn gnatP(ii: u32, t: f32) -> vec3f {
  let h = rnd3(ii * 1973u + 9u); let w = 0.7 + 1.3 * rnd3(ii * 811u + 77u);
  let sw = f32(ii % 3u);
  let ang = (sw - 1.0) * 0.8 + 0.15;
  let s = normalize(G.sunDir.xz);
  let c = vec2f(s.x * cos(ang) - s.y * sin(ang), s.x * sin(ang) + s.y * cos(ang)) * (10.5 + 1.2 * sw);
  var p = vec3f(c.x, terrainH(c) + 2.5 + 0.45 * sw, c.y);
  p += windAt(p) * vec3f(0.1, 0.05, 0.1);                               // the whole swarm leans with the gusts
  p += (h - 0.5) * vec3f(1.5, 1.9, 1.5) * (0.3 + 0.7 * h.z);
  return p + vec3f(sin(t * w.x + h.x * TAU) + 0.5 * sin(t * w.y * 2.3 + h.y * TAU),
                   sin(t * w.y * 1.7 + h.z * TAU) + 0.6 * sin(t * w.z * 3.1 + h.x * 40.0),
                   sin(t * w.z + h.y * 19.0) + 0.5 * sin(t * w.x * 2.1 + h.z * 30.0)) * vec3f(0.3, 0.4, 0.3) * (0.4 + 0.6 * h.y);
}
struct NOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec4f };
@vertex fn vsGnat(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> NOut {
  let t = G.camPos.w;
  let p = gnatP(ii, t);
  let view = normalize(p - G.camPos.xyz);
  let dv = p - gnatP(ii, t - 0.5 * G.camRight.w);                       // motion while the shutter is open -> a short streak
  var ax = dv - view * dot(dv, view);
  let al = length(ax);
  ax = select(G.camUp.xyz, ax / max(al, 1e-6), al > 1e-5);
  let hs = max(0.004, 0.8 * G.misc.x * distance(p, G.camPos.xyz));      // at least ~1.6 px across
  let k = 0.004 / hs;
  let g = grid(vi, 1u, 1u) * 2.0 - 1.0;
  let fwd = pow(saturate(dot(view, G.sunDir.xyz) * 0.5 + 0.5), 5.0);    // wings scatter the sun forward
  let lum = G.sunColor.rgb * (sunVis(p) * (0.05 + 4.0 * fwd) * (0.7 + 0.3 * sin(t * 31.0 + f32(ii)))) + ambientIrr(vec3f(0.0, 1.0, 0.0)) * 0.08;
  var o: NOut;
  o.uv = g;
  o.col = vec4f(applyFog(lum, p) * pow(k, 1.3), 0.7 * k * k) * (hs / (hs + 0.5 * al));
  o.pos = G.viewProj * vec4f(p - 0.5 * dv + ax * (g.y * (hs + 0.5 * al)) + cross(view, ax) * (g.x * hs), 1.0);
  return o;
}
@fragment fn fsGnat(in: NOut) -> @location(0) vec4f {
  return in.col * smoothstep(1.0, 0.25, length(in.uv));
}

// ====================================================== birds =====================================================
// 0 .. N_FLOCK-1: great fork-tailed kites wheeling high over the sunward meadow; the rest: swallows skimming the grass.
struct Bd { fr: Fr, S: f32, ph: f32, g: f32, sw: f32 };     // frame, half wingspan, wing phase, flap gate, 1 = swallow
fn birdP(i: u32, t: f32) -> vec3f {
  let h = rnd3(i * 977u + 3u);
  if (i < N_FLOCK) {                                        // each circles the slowly roaming centre of the flock
    let ca = 1.13 - t * 0.055;
    let rad = 15.0 + 28.0 * h.z;
    let a = t * 8.5 / rad + h.y * TAU;
    return vec3f(-94.0 + 60.0 * cos(ca) + rad * cos(a), 64.0 + 32.0 * h.x + 4.0 * sin(t * 0.07 + h.z * 20.0), -111.0 + 60.0 * sin(ca) + rad * sin(a));
  }
  let a = (f32(i & 1u) * 2.0 - 1.0) * t * (0.2 + 0.05 * h.x) + h.y * TAU;
  let p = (48.0 + 20.0 * sin(a * 2.0 + h.x * 7.0) + 8.0 * sin(a * 5.0 + h.z * 5.0)) * vec2f(cos(a), sin(a));
  let d = terrainData(p);
  return vec3f(p.x, d.r + meadowHeight(d) + 0.5 + 0.7 * (1.0 + sin(a * 9.0 + h.z * 9.0)), p.y);
}
fn bird(i: u32) -> Bd {
  let t = G.camPos.w; let h = rnd3(i * 977u + 3u);
  let p = birdP(i, t); let a = birdP(i, t - 0.15); let b = birdP(i, t + 0.15);
  let f = normalize(b - a);
  let lat = dot((a + b - 2.0 * p).xz, normalize(vec2f(-f.z, f.x))) / 0.0225;
  let sw = f32(i >= N_FLOCK);
  let e = sin(t * mix(0.31, 1.3, sw) + h.x * 50.0) + sin(t * mix(0.53, 2.9, sw) + h.z * 30.0);
  return Bd(frame(p, f, atan(lat / 9.8) * mix(2.5, 1.2, sw)), mix(1.25, 0.165, sw) * (0.88 + 0.24 * h.y), t * mix(15.0, 50.0, sw) + h.y * 60.0,
            smoothstep(mix(0.9, -0.3, sw), mix(1.2, 0.1, sw), e), sw);
}

struct BOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) lit: vec3f,                          // sun visibility, coverage, local up component of the normal
  @location(4) @interpolate(flat) id: vec2u,        // part (0 body, 1 wing, 2 tail), 1 = swallow
};
@vertex fn vsBird(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BOut {
  let b = bird(ii); let sw = b.sw;
  let px = G.misc.x * distance(b.fr.p, G.camPos.xyz) / b.S;            // pixel size in bird units (half span = 1)
  let Lb = mix(0.46, 0.8, sw); let Rb = mix(0.062, 0.1, sw);           // body length and radius
  var l: vec3f; var nl = vec3f(0.0, 1.0, 0.0); var uv: vec2f; var cov = 1.0; var part = 0u;
  if (vi < 288u) {                                                     // body: breast and head
    let g = grid(vi, 6u, 8u);
    let u = g.y;
    let r0 = max(ell(u, 0.42, 0.42, Rb), ell(u, 0.85, 0.15, Rb * 0.66));
    let r1 = max(ell(u + 0.02, 0.42, 0.42, Rb), ell(u + 0.02, 0.85, 0.15, Rb * 0.66));
    let fat = max(1.0, 0.65 * px / Rb);
    let ring = vec3f(sin(g.x * TAU), cos(g.x * TAU), 0.0);
    l = vec3f(0.0, 0.0, (u - 0.62) * Lb) + ring * (r0 * fat);
    nl = normalize(ring - vec3f(0.0, 0.0, (r1 - r0) / (0.02 * Lb)));
    uv = vec2f(u, g.x); cov = 1.0 / fat;
  } else if (vi < 384u) {                                              // wings: arm and hand, the hand folding back on the upstroke
    part = 1u;
    let w = vi - 288u; let side = f32(w / 48u) * 2.0 - 1.0;
    let g = grid(w % 48u, 8u, 1u);
    let x = g.x; let xw = x - 0.42;
    let up = max(cos(b.ph), 0.0) * b.g;
    let a1 = mix(0.08, 0.1 + 0.55 * sin(b.ph), b.g);
    let a2 = a1 + mix(0.14, 0.45 * sin(b.ph - 1.0) - 0.5 * up, b.g);
    let xi = min(x, 0.42); let xo = max(xw, 0.0) * (1.0 - 0.3 * up);
    let ang = mix(a1, a2, smoothstep(0.32, 0.52, x));
    let le = mix(0.2 - 0.43 * sqrt(xw * xw + 0.004), 0.14 + 0.1 * x - 0.5 * x * x, sw) - 0.6 * xo * up - 0.12 * xo * sw * (1.0 - b.g);
    let ch = mix(0.3 * (1.0 - 0.4 * x) * sqrt(1.0 - pow(x, 8.0)), 0.26 * pow(1.0 - x, 0.55), sw);
    let che = max(ch, 1.3 * px);
    l = vec3f(side * (0.04 + cos(a1) * xi + cos(a2) * xo), 0.02 + sin(a1) * xi + sin(a2) * xo, le - 0.5 * ch + (0.5 - g.y) * che);
    nl = vec3f(-side * sin(ang), cos(ang), 0.0);
    uv = vec2f(x, g.y); cov = ch / che;
  } else {                                                             // tail
    part = 2u;
    let g = grid(vi - 384u, 1u, 1u);
    let x = g.x * 2.0 - 1.0;
    let hw = mix(Rb * 0.8, mix(0.11, 0.3, sw), g.y);
    let hwe = max(hw, 0.65 * px);
    l = vec3f(x * hwe, 0.0, -0.5 * Lb - g.y * mix(0.46, 0.8, sw));
    uv = vec2f(x, g.y); cov = hw / hwe;
  }
  var o: BOut;
  o.wp = b.fr.p + toWorld(b.fr, l) * b.S;
  o.n = toWorld(b.fr, nl);
  o.uv = uv; o.lit = vec3f(sunVis(b.fr.p), cov, nl.y); o.id = vec2u(part, u32(sw));
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}
@fragment fn fsBird(in: BOut) -> @location(0) vec4f {
  let part = in.id.x; let sw = in.id.y == 1u;
  let x = in.uv.x; let c = in.uv.y;
  // feathered outlines: spread primaries at a kite's wing tip, forked tail
  let fing = abs(sin(c * 14.1)) + 0.3 - 1.1 * smoothstep(0.7, 1.0, x);
  let fork = select(0.72 + 0.28 * abs(x), 0.3 + 0.7 * pow(abs(x), 2.5), sw) - c;
  let alpha = in.lit.y * select(1.0, saturate(fing / max(fwidth(fing), 1e-5) + 0.5), part == 1u && !sw)
            * select(1.0, saturate(fork / max(fwidth(fork), 1e-5) + 0.5), part == 2u);
  if (alpha < 0.02) { discard; }
  let V = normalize(G.camPos.xyz - in.wp);
  var n = normalize(in.n);
  var under = in.lit.z < 0.0;
  if (part != 0u) { under = dot(n, V) < 0.0; n = select(n, -n, under); }
  var alb: vec3f; var thin = 0.0;
  if (sw) {                                                            // swallow: blue-black above, cream below, russet throat
    alb = select(vec3f(0.012, 0.02, 0.05), mix(vec3f(0.5, 0.42, 0.33), vec3f(0.03), f32(part != 0u) * aaStep(0.4, c, 0.1)), under);
    if (part == 0u) { alb = mix(alb, vec3f(0.2, 0.05, 0.025), aaStep(0.78, x, 0.04) * f32(under)); }
    thin = f32(part != 0u) * 0.25;
  } else {                                                             // kite: dark rufous, pale panels under the hands, grey head
    alb = select(vec3f(0.07, 0.045, 0.03), vec3f(0.09, 0.045, 0.022), under);
    if (part == 1u) {
      alb = mix(alb, vec3f(0.2, 0.18, 0.15), f32(under) * aaStep(0.5, x, 0.1) * (1.0 - aaStep(0.84, x, 0.08)) * aaStep(0.25, c, 0.2));
      alb = mix(alb, vec3f(0.02), aaStep(0.84, x, 0.08));
      thin = 0.22 * c;
    }
    if (part == 2u) { alb = vec3f(0.13, 0.06, 0.03); thin = 0.25; }
    if (part == 0u) { alb = mix(alb, vec3f(0.2, 0.19, 0.17), aaStep(0.74, x, 0.06)); }
  }
  let L = G.sunDir.xyz; let nl = dot(n, L);
  let sun = G.sunColor.rgb * in.lit.x;
  var col = alb * (sun * max(nl, 0.0) + ambientIrr(n)) + alb * sun * (max(-nl, 0.0) * thin);   // sun glowing through the feathers
  if (sw && !under) { col += sun * vec3f(0.3, 0.5, 1.0) * (pow(saturate(dot(n, normalize(L + V))), 40.0) * 0.06); }   // blue gloss
  return vec4f(applyFog(col, in.wp), alpha);
}
