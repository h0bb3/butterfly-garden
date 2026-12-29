// FLOWERS: six procedural wildflower species and the butterfly's ultraviolet vision (nectar guides).
// No per-instance data: every plant is derived from (cell, slot) packed into instance_index. The CPU culls cells
// and chooses instance counts; density, species, shape, wind and LOD are all evaluated here.
#include "common.inc.wgsl"
#include "flora.inc.wgsl"

@group(1) @binding(0) var cellTex: texture_2d<f32>;   // per 2 m cell: sqrt(peak density / DMAXT)

// One pipeline per LOD (see flowers.js): cell level of its draws, grid resolution, distance band, morph start.
override LV: u32 = 0u;      // a draw covers (1 << LV)^2 cells: instance_index = base cell << (6 + 2 LV) | slot << 2 LV | sub cell
override NS: u32 = 8u;      // stem segments
override NL: u32 = 4u;      // leaf segments
override NU: u32 = 12u;     // head patch grid, across
override NV: u32 = 8u;      // head patch grid, along
override DLO: f32 = 0.0;    // plants outside [DLO, DHI) belong to another LOD
override DHI: f32 = 3.5;
override MLO: f32 = 2.4;
override FAR: f32 = 0.0;    // 1: this LOD flattens into the far sprite instead of snapping to a coarser grid

// (the cells, their slots and the stems are in flora.inc.wgsl)
const THIN0 = 16.0;         // full density up to here (m); beyond, fewer plants with larger heads

struct VO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) n: vec3f,
  @location(2) uv: vec4f,                        // patch u (-1..1), v (0..1), noise coordinates
  @location(3) q: vec4f,                         // far-sprite disc coordinates, height above ground, radius from the axis
  @location(4) @interpolate(flat) id: vec3u,     // material, species, plant seed
  @location(5) @interpolate(flat) f: vec4f,      // far morph, alpha scale, camera distance, canopy height
  @location(6) @interpolate(flat) rr: vec4f,     // plant randoms
  @location(7) @interpolate(flat) pp: vec4f,     // patch randoms (xy), patch parameter, far-sprite alpha
  @location(8) @interpolate(flat) ax: vec3f,     // patch axis
  @location(9) @interpolate(flat) hx: vec3f,     // head axis
};

// ------------------------------------------------------------------------------------------------ placement
@vertex fn vsBake(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fsBake(@builtin(position) fc: vec4f) -> @location(0) vec4f { return vec4f(cellPeak(vec2u(fc.xy))); }

struct Inst {
  seed: u32, sp: u32,
  base: vec3f,      // root on the ground
  h: f32,           // stem length
  bd: vec2f,        // bend direction (unit, xz)
  bend: f32,        // total bend angle at the tip
  R: f32,           // head unit (m), including the distance scale-up and the thinning fade
  sc: f32,          // that scale factor alone
  fade: f32,        // thinning fade 0..1 (0 = no plant)
  d: f32,           // camera distance of the rest-pose head
  mh: f32,          // grass canopy height
  w: f32,           // wind speed here (m/s)
  r: vec4f,         // plant randoms
  s: vec3f,         // more of them
};

// per species (more in flora.inc.wgsl): stem radius (m), leaf (length factor, width / length)
const SP_STEM = array<f32, 6>(0.002, 0.0016, 0.0016, 0.0013, 0.0036, 0.0018);
const SP_LEAF = array<vec2f, 6>(vec2f(1.0, 0.3), vec2f(1.0, 0.11), vec2f(0.8, 0.28), vec2f(0.8, 0.5), vec2f(2.2, 0.38), vec2f(1.3, 0.15));
const SP_SERR = array<f32, 6>(0.5, 0.0, 0.3, 0.55, 0.1, 0.0);      // how deeply the leaf margin is cut

// Plant `slot` (0..63) of the cell that instance index ii addresses: ii = base << (6 + 2 LV) | slot << 2 LV | sub.
fn inst(ii: u32) -> Inst {
  var o: Inst;
  let sub = ii & ((1u << (2u * LV)) - 1u);
  let slot = (ii >> (2u * LV)) & 63u;
  let bc = ii >> (2u * LV + 6u);
  let nb = NC >> LV;
  let tc = vec2u(((bc % nb) << LV) | (sub & ((1u << LV) - 1u)), ((bc / nb) << LV) | (sub >> LV));
  let nFull = cellSlots(textureLoad(cellTex, tc, 0).r);
  let hc = cellRnd(tc);
  let xz = slotXZ(tc, slot, hc);
  // cheap rejections first (most slots of a far draw end here): beyond the cell's slot count, beyond the LOD band,
  // or thinned out even at the horizontal distance
  let dh = distance(xz, G.camPos.xz);
  let nr = max(nFull, 1.0) * 1.43 * THIN0;
  if (f32(slot) >= nFull || dh >= DHI || f32(slot) * dh >= nr) { return o; }
  o.seed = plantSeed(tc, slot);
  let td = terrainData(xz);
  if (!plantGrows(o.seed, nFull, xz, td)) { return o; }
  // LOD band test on the rest-pose head, before the costlier parts
  o.mh = canopyOf(td);
  o.base = vec3f(xz.x, td.r, xz.y);
  o.d = distance(o.base + vec3f(0.0, 1.15 * o.mh, 0.0), G.camPos.xyz);
  if (o.d < DLO || o.d >= DHI) { return o; }
  o.r = plantR(o.seed);
  o.s = plantS(o.seed);
  o.sp = plantSpecies(o.seed, xz);
  if (plantRare(o.sp, o.s)) { return o; }
  o.h = stemLength(o.mh, o.sp, o.r);
  // distance thinning: plants whose rank exceeds c fade out (shrinking), the survivors grow to keep the colour coverage
  let c = 1.43 * THIN0 / o.d;
  o.fade = saturate((c - (f32(slot) + hc.x) * (1.43 * THIN0) / nr) / (0.3 * c));
  let fe = select(1.0 - pow(max(1.0 - 0.7 * c, 0.0), 2.0) / (0.6 * c), 0.85 * c, c < 1.0);
  o.sc = sqrt(o.fade / fe) * (1.0 + 0.45 * smoothstep(25.0, 110.0, o.d));     // ... and then some, so drifts read from afar
  o.R = headUnit(o.sp, o.r) * o.sc;
  // stem: static lean + wind bend + a little flutter
  let b = stemBend(o.base, o.sp, o.r);
  o.w = b.z;
  o.bend = bendAngle(b);
  o.bd = normalize(b.xy);
  // a tall plant right at the eye ducks out of the way: its stem would cut the view in two
  if (o.sp >= 4u && o.d < 4.0) {
    var n = 9.0;
    for (var i = 1; i < 6; i++) { n = min(n, distance(stemArc(o.base, o.bd, o.bend, o.h, 0.2 * f32(i)).p, G.camPos.xyz)); }
    let k = smoothstep(0.3, 1.0, n);
    o.h *= mix(0.35, 1.0, k); o.R *= mix(0.6, 1.0, k);
  }
  return o;
}

// The stem (a circular arc of constant length): position and tangent at arc fraction s.
fn stemAt(I: Inst, s: f32) -> St { return stemArc(I.base, I.bd, I.bend, I.h, s); }

// Orthonormal frame (b1, n, b2) that varies smoothly with n (minimal rotation from +Y; needs n.y > -1).
fn frameUp(n: vec3f) -> mat3x3f {
  let k = 1.0 / (1.0 + n.y);
  return mat3x3f(vec3f(1.0 - n.x * n.x * k, -n.x, -n.x * n.z * k), n, vec3f(-n.x * n.z * k, -n.z, 1.0 - n.z * n.z * k));
}

// Head (see headAt in flora.inc.wgsl): origin, frame around its axis, the control point of its neck.
struct Head { o: vec3f, F: mat3x3f, c: vec3f };
fn headOf(I: Inst) -> Head {
  let H = headAt(stemAt(I, select(1.0, NECK, SP_TILT[I.sp] > 0.0)), I.sp, I.h, I.s.z);
  return Head(H.o, frameUp(H.A), H.c);
}

const SPIKE = 19.0;        // foxglove: length of the spike in head units (it is never more than 0.62 of the stem)

// Far representation: a sprite spanned by the screen-space ellipse of a spheroid around the head (or around the
// whole foxglove spike / moon-bell cluster), painted with one or more discs (see blob()).
struct Ell { c: vec3f, e1: vec3f, e2: vec3f, a: f32 };
fn ellOf(I: Inst, H: Head) -> Ell {
  var c = H.o + H.F[1] * (0.2 * I.R); var ax = H.F[1]; var ha = 0.5 * I.R; var re = 0.95 * I.R;
  if (I.sp == 4u) {
    let span = min(SPIKE * I.R / (I.sc * I.h), 0.62);
    let st = stemAt(I, 1.0 - 0.5 * span);
    c = st.p; ax = st.t; ha = 0.5 * span * I.h; re = 2.0 * I.R;
  }
  if (I.sp == 5u) { c = H.o - vec3f(0.0, 1.8 * I.R, 0.0); ax = vec3f(0.0, 1.0, 0.0); ha = 2.0 * I.R; re = 2.0 * I.R; }
  let V = normalize(c - G.camPos.xyz);
  let cr = cross(V, ax);
  let sl = length(cr);
  let e1 = select(G.camRight.xyz, cr / max(sl, 1e-4), sl > 1e-3);
  let h2 = sqrt(ha * ha * sl * sl + re * re * (1.0 - sl * sl));
  let px = I.d * G.misc.x;
  let w1 = max(re, 0.8 * px); let w2 = max(h2, 0.8 * px);
  return Ell(c, e1 * w1, cross(e1, V) * w2, re * h2 / (w1 * w2));
}
// Disc b of a plant's far model, in the unit square of its sprite: xy = centre, zw = radii. A single head is one
// disc; a foxglove is a column of twelve bells; a moon-bell is three or four dots.
fn blob(sp: u32, seed: u32, b: u32) -> vec4f {
  let hx = rnd(seed + b * 7919u + 11u) - 0.5;      // (the patch random that also turns the bell around its stem)
  if (sp == 4u) {
    let k = 1.0 - pow(1.0 - f32(b) / 11.0, 1.25);
    let s = 1.0 - 0.68 * smoothstep(0.35, 1.0, k);
    return vec4f(hx * 0.9, 2.0 * k - 1.0, 0.55 * s, 0.14 * s);
  }
  if (sp == 5u) { return vec4f(hx * 1.0, 0.5 - 0.42 * f32(b), 0.5, 0.5); }
  return vec4f(0.0, 0.0, 1.0, 1.0);
}

// ------------------------------------------------------------------------------------------------ head patches
// A head is up to 12 patches. A patch is a sector (half-width hw around azimuth phi) of a surface of revolution
// about the axis F[1]; its meridian is either an arc whose tangent turns from angle a.x to a.y (measured from the
// axis) over the length a.z starting at radius a.w, or a bell (neck a.x, belly a.y, lip flare a.z, length a.w).
struct Pa {
  mt: u32,          // material (0 = unused patch)
  o: vec3f, F: mat3x3f, R: f32,
  phi: f32, hw: f32,
  a: vec4f, y0: f32,
  bell: f32,        // > 0: bell profile whose belly swells over v = [y0, y0 + bell]
  curl: f32,        // cross curvature: edges lift along the normal
  tws: f32,         // pinwheel twist so neighbouring petals overlap instead of intersecting
  ruf: f32,         // ruffled rim
  vb: f32,          // bell: longer lower lip
  nf: f32,          // noise frequency
  sn: vec2f,        // far model: this patch becomes sector sn.x of sn.y ...
  fb: u32,          // ... of disc fb ...
  fr: f32,          // ... scaled by fr
  k: f32,           // material parameter
  h: vec3f,         // patch randoms
};

fn prof(p: Pa, v: f32) -> vec2f {
  if (p.bell > 0.0) {
    let v2 = v * v;
    return vec2f(p.a.x + p.a.y * smoothstep(p.y0, p.y0 + p.bell, v) + p.a.z * v2 * v2 * v2, p.a.w * v);
  }
  let d = p.a.y - p.a.x;
  let th = p.a.x + d * v;
  return vec2f(p.a.w + p.a.z * (cos(p.a.x) - cos(th)) / d, p.y0 + p.a.z * (sin(th) - sin(p.a.x)) / d);
}

// What hangs right in front of the eye shrinks away, stem and bells together.
fn nearK(p: vec3f) -> f32 { return smoothstep(0.03, 0.5, distance(p, G.camPos.xyz)); }

fn patchOf(I: Inst, H: Head, j: u32) -> Pa {
  var p: Pa;
  p.o = H.o; p.F = H.F; p.R = I.R; p.hw = PI; p.nf = 0.2; p.fr = 1.0;
  p.h = rnd3(I.seed + j * 7919u + 11u);
  let fj = f32(j);
  let tw = I.s.y * TAU;
  let op = I.s.x * 0.45;             // how far this flower has closed up
  switch I.sp {
    case 0u {   // ---- poppy: 4-6 silky petals in two whorls, a capsule and a crown of stamens
      let n = 4u + u32(I.r.y * 2.99);
      let fn_ = f32(n);
      p.sn = vec2f(fj, fn_ + 2.0);
      if (j < n) {
        p.k = f32(j & 1u);           // inner whorl
        p.mt = 2u; p.phi = tw + TAU * fj / fn_ + (p.h.x - 0.5) * 0.3; p.hw = 4.6 / fn_;
        p.a = vec4f(0.65 - 0.3 * p.k, 1.7 - 0.4 * p.k + (p.h.y - 0.5) * 0.4 - op, 1.0 - 0.12 * p.k, 0.05);
        p.y0 = 0.03 * p.k; p.ruf = 0.075; p.tws = 0.1;
      } else if (j == 6u) { p.mt = 3u; p.a = vec4f(1.5708, 3.6, 0.4, 0.0); p.y0 = 0.33; p.sn.x = fn_; p.nf = 0.6; }
      else if (j == 7u) { p.mt = 4u; p.a = vec4f(0.6, 1.1, 0.33, 0.1); p.y0 = 0.05; p.sn.x = fn_ + 1.0; }
    }
    case 1u {   // ---- cornflower: 9 flared, fringed outer florets, a tuft of inner florets, a scaly involucre
      p.sn = vec2f(fj, 12.0);
      if (j < 9u) {
        p.mt = 5u; p.phi = tw + TAU * fj / 9.0 + (p.h.x - 0.5) * 0.3; p.hw = 0.44;
        p.a = vec4f(0.45 + (p.h.z - 0.5) * 0.2, 1.3 + (p.h.y - 0.5) * 0.5 - op * 0.6, 1.0 + 0.2 * p.h.z, 0.13);
        p.y0 = 0.12; p.curl = 0.75; p.tws = 0.07;
      } else if (j < 11u) {
        p.k = fj - 9.0;
        p.mt = 6u; p.a = vec4f(0.12 + 0.3 * p.k, 0.3 + 0.45 * p.k, 0.62 - 0.1 * p.k, 0.03 + 0.07 * p.k); p.y0 = 0.12;
      } else if (j == 11u) { p.mt = 7u; p.a = vec4f(1.5708, -0.3, 0.74, 0.03); p.y0 = -0.3; p.nf = 0.5; }
    }
    case 2u {   // ---- ox-eye daisy: 8 patches of 3 rays in two layers, a domed disc, a green involucre
      p.sn = vec2f(fj, 10.0);
      if (j < 8u) {
        p.k = f32(j & 1u);
        p.mt = 8u; p.phi = tw + TAU * fj / 8.0; p.hw = 0.3927;
        p.a = vec4f(1.25 + (p.h.x - 0.5) * 0.2 + 0.08 * p.k, 1.75 + (p.h.y - 0.5) * 0.4 - op, 0.8, 0.22);
        p.y0 = 0.03 + 0.035 * p.k;
      } else if (j == 8u) { p.mt = 9u; p.a = vec4f(1.5708, 2.7, 0.36, 0.0); p.y0 = 0.21; p.nf = 2.6; }
      else if (j == 9u) { p.mt = 10u; p.a = vec4f(1.5708, 0.7, 0.34, 0.03); p.y0 = -0.11; }
    }
    case 3u {   // ---- buttercup: five glossy, overlapping petals in a cup
      p.sn = vec2f(fj, 8.0);
      if (j < 5u) {
        p.mt = 11u; p.phi = tw + TAU * fj / 5.0 + (p.h.x - 0.5) * 0.15; p.hw = 0.8;
        p.a = vec4f(0.5, 1.4 + (p.h.y - 0.5) * 0.3 - op * 1.2, 1.15, 0.08);
        p.tws = 0.12; p.curl = -0.1;
      } else if (j == 5u) { p.mt = 12u; p.a = vec4f(0.5, 1.0, 0.45, 0.1); p.y0 = 0.03; }
      else if (j == 6u) { p.mt = 13u; p.a = vec4f(1.5708, 3.3, 0.36, 0.0); p.y0 = 0.3; p.nf = 1.6; }
      else if (j == 7u) { p.mt = 10u; p.a = vec4f(1.5708, 0.9, 0.36, 0.04); p.y0 = -0.08; }
    }
    case 4u {   // ---- foxglove: a one-sided spike of hanging, spotted bells grading into buds
      p.sn = vec2f(0.0, 1.0); p.fb = j;
      let k = 1.0 - pow(1.0 - fj / 11.0, 1.25);     // closer together toward the tip
      let st = stemAt(I, 1.0 - (1.0 - k) * min(SPIKE * I.R / (I.sc * I.h), 0.62));     // a spike as long as its bells are large
      let az = tw + (p.h.x - 0.5) * 4.0;
      let hz = vec3f(cos(az), 0.0, sin(az));
      let od = normalize(hz - st.t * dot(hz, st.t));
      let A = normalize(od - st.t * (mix(0.95, -0.7, smoothstep(0.3, 1.0, k)) + (p.h.y - 0.5) * 0.3));
      let b2 = normalize(cross(od, st.t));
      p.F = mat3x3f(cross(A, b2), A, b2);
      p.R = I.R * (1.1 - 0.8 * smoothstep(0.35, 1.0, k));
      p.o = st.p + od * (0.1 * p.R);
      p.k = smoothstep(0.6, 0.8, k);      // 0 = open bell .. 1 = bud
      p.mt = 14u; p.bell = 0.36; p.phi = 0.0; p.nf = 0.5;
      p.a = vec4f(0.26, 0.62, mix(0.26, -0.8, p.k), 3.4 - 0.9 * p.k); p.y0 = 0.02; p.vb = 0.14 * (1.0 - p.k);
    }
    default {   // ---- moon-bell: nodding, translucent bells with a glowing heart on an arching stem
      let nb = 3u + u32(I.r.y * 1.99);
      let jb = j % 6u;
      let fb = f32(jb);
      p.sn = vec2f(0.0, 1.0); p.fb = jb; p.fr = select(0.3, 1.0, j < 6u);
      if (jb < nb) {
        let hb = rnd3(I.seed + jb * 7919u + 11u);
        let st = stemAt(I, 1.0 - 0.12 * fb);
        let A = normalize(vec3f(0.0, -1.0, 0.0) + vec3f(I.bd.x, 0.0, I.bd.y) * (0.06 * I.w) + (hb - 0.5) * 0.3);
        let f = frameUp(-A);
        p.F = mat3x3f(f[0], A, -f[2]); p.o = st.p; p.R = I.R * (1.0 - 0.1 * fb); p.nf = 0.5;
        if (j < 6u) { p.mt = 16u; p.bell = 0.3; p.a = vec4f(0.04, 0.8, 0.5, 3.2); p.y0 = 0.2; }
        else { p.mt = 17u; p.a = vec4f(1.5708, 4.7124, 0.66, 0.0); p.y0 = 2.5; }
      }
    }
  }
  if (I.sp >= 4u) { p.R *= nearK(p.o); }     // (not what a butterfly stands on: perchTop knows the full size)
  return p;
}

// ------------------------------------------------------------------------------------------------ vertex
// Grid coordinate of vertex i of n; odd vertices slide onto their even neighbour as m -> 1, which turns the grid
// into the next LOD's grid without a pop.
fn snap(i: u32, n: u32, m: f32) -> f32 { return (f32(i) - f32(i & 1u) * m) / f32(n); }

@vertex fn vs(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  o.pos = vec4f(0.0, 0.0, 2.0, 1.0);
  let I = inst(ii);
  if (I.fade <= 0.0) { return o; }
  let m = saturate((I.d - MLO) / (DHI - MLO));
  let gm = select(m, 0.0, FAR > 0.5);        // grid morph
  let fm = select(0.0, m, FAR > 0.5);        // morph into the far sprite
  let px = I.d * G.misc.x;                   // metres per pixel at this plant
  let nStem = 2u * (NS + 1u); let nLeaf = 3u * (NL + 1u); let nPat = (NU + 1u) * (NV + 1u);
  let H = headOf(I);
  o.id = vec3u(0u, I.sp, I.seed);
  o.rr = I.r;
  o.f = vec4f(0.0, 1.0, I.d, I.mh);
  o.ax = vec3f(0.0, 1.0, 0.0);
  o.hx = H.F[1];
  var wp: vec3f; var n: vec3f;
  if (vi < nStem) {
    // ---- stem: camera-facing ribbon, at least ~1.2 px wide (alpha makes up for the widening)
    let s = snap(vi >> 1u, NS, gm);
    let side = f32(vi & 1u) * 2.0 - 1.0;
    var st = stemAt(I, min(s, NECK));
    if (s > NECK && SP_TILT[I.sp] > 0.0) {
      let t = (s - NECK) / (1.0 - NECK);
      st = St(mix(mix(st.p, H.c, t), mix(H.c, H.o, t), t), normalize(mix(H.c - st.p, H.o - H.c, t)));
    } else { st = stemAt(I, s); }
    let w0 = SP_STEM[I.sp] * (1.0 - select(0.45 * s, 0.35 * s + 0.35 * smoothstep(0.6, 1.0, s), I.sp == 4u)) * (0.6 + 0.7 * I.h) * select(1.0, nearK(st.p), I.sp >= 4u);
    let wr = max(w0, select(0.6, 0.8, I.sp == 5u) * px);
    n = normalize(cross(st.t, st.p - G.camPos.xyz));
    wp = st.p + n * (side * wr);
    o.uv = vec4f(side, s, s * I.h * 3.0, I.r.x * 9.0);
    o.f.y = min(w0 / wr * mix(select(1.8, 3.0, I.sp == 5u), 1.0, smoothstep(8.0, 30.0, I.d)), 1.0) * I.fade * (1.0 - fm);
  } else if (vi < nStem + 3u * nLeaf) {
    // ---- leaves: arching blades with a folded midrib
    let li = vi - nStem; let l = li / nLeaf; let lv = li % nLeaf;
    let hl = rnd3(I.seed + 31u * (l + 1u));
    let t = snap(lv / 3u, NL, gm);
    let u = f32(lv % 3u) - 1.0;
    let st = stemAt(I, 0.06 + 0.16 * f32(l) + 0.08 * hl.x);
    let az = I.s.y * TAU + f32(l) * 2.4 + hl.y;
    let od = vec3f(cos(az), 0.0, sin(az));
    let len = (0.05 + 0.05 * hl.z) * (0.6 + I.h) * SP_LEAF[I.sp].x * I.fade * (1.0 - smoothstep(5.5, 9.0, I.d));   // lost in the grass further out
    let e0 = 1.0 - 0.3 * hl.x; let de = 1.2 + 0.03 * I.w;
    let el = e0 - de * t;
    let tg = od * cos(el) + vec3f(0.0, sin(el), 0.0);
    let sd = vec3f(-od.z, 0.0, od.x);
    let up = cross(sd, tg);
    let w = len * SP_LEAF[I.sp].y;
    wp = st.p + (od * (sin(e0) - sin(el)) + vec3f(0.0, cos(el) - cos(e0), 0.0)) * (len / de) + sd * (u * w) + up * (abs(u) * w * 0.3);
    n = normalize(up - sd * (u * 0.3));
    o.id.x = 1u;
    o.uv = vec4f(u, t, vec2f(u * w, t * len) * 6.0 + hl.xy * 9.0);
  } else {
    // ---- head patches
    let pi = vi - nStem - 3u * nLeaf; let j = pi / nPat; let pv = pi % nPat;
    let P = patchOf(I, H, j);
    if (P.mt == 0u) { return o; }
    let u = snap(pv % (NU + 1u), NU, gm) * 2.0 - 1.0;
    let v = snap(pv / (NU + 1u), NV, gm);
    var c = prof(P, v);
    let dc = prof(P, v + 0.02) - prof(P, v - 0.02);
    c.y *= 1.0 + P.vb * v * cos(u * PI);
    let phi = P.phi + u * P.hw;
    let er = P.F[0] * cos(phi) + P.F[2] * sin(phi);
    let tp = P.F[2] * cos(phi) - P.F[0] * sin(phi);
    let n0 = normalize(dc.x * P.F[1] - dc.y * er);
    // cross curl, pinwheel twist, ruffle and a wind tremble, all along the surface normal
    let wv = u * 4.3 + P.h.z * TAU;
    let tr = sin(G.camPos.w * 9.0 + u * 2.0 + P.h.x * 40.0) * 0.006 * I.w * step(0.01, P.ruf + P.tws);
    let disp = (P.curl * u * u + P.tws * u) * v + (P.ruf * (sin(wv) + 0.45 * sin(2.6 * wv + 1.3)) + tr) * v * v;
    let dd = (2.0 * P.curl * u + P.tws) * v + P.ruf * 4.3 * (cos(wv) + 1.17 * cos(2.6 * wv + 1.3)) * v * v;
    n = normalize(n0 - tp * (dd / max(c.x * P.hw, 0.08)));
    wp = P.o + (er * c.x + P.F[1] * c.y + n0 * disp) * P.R;
    o.id.x = P.mt;
    o.ax = P.F[1];
    o.pp = vec4f(P.h.xy, P.k, 1.0);
    o.q = vec4f(0.0, 0.0, 0.0, c.x);
    let planar = P.bell == 0.0 && P.hw > 3.0;
    o.uv = vec4f(u, v, select(vec2f(u * P.hw * (0.3 + c.x), v), select(vec2f(u, v * 0.7), vec2f(cos(phi), sin(phi)) * c.x, planar), P.hw > 3.0) * P.nf + P.h.xy * 13.0);
    if (FAR > 0.5) {
      let E = ellOf(I, H);
      let B = blob(I.sp, I.seed, P.fb);
      let sa = TAU * (P.sn.x + 0.5 + 0.5 * u) / P.sn.y;
      let q = B.xy + vec2f(cos(sa), sin(sa)) * B.zw * (v * 1.12 * P.fr);
      wp = mix(wp, E.c + E.e1 * q.x + E.e2 * q.y, fm);
      o.q = vec4f(q, 0.0, c.x);
      o.pp.w = E.a;
      o.f.x = fm;
    }
  }
  o.wp = wp; o.n = n;
  o.q.z = wp.y - I.base.y;
  o.pos = G.viewProj * vec4f(wp, 1.0);
  return o;
}

@vertex fn vsFar(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  o.pos = vec4f(0.0, 0.0, 2.0, 1.0);
  let I = inst(ii);
  if (I.fade <= 0.0) { return o; }
  let H = headOf(I);
  let E = ellOf(I, H);
  let q = (vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0) * 1.15;
  o.wp = E.c + E.e1 * q.x + E.e2 * q.y;
  o.q = vec4f(q, o.wp.y - I.base.y, 0.0);
  o.id = vec3u(0u, I.sp, I.seed);
  o.rr = I.r;
  o.f = vec4f(1.0, 1.0, I.d, I.mh);
  o.pp = vec4f(0.0, 0.0, 0.0, E.a);
  o.hx = H.F[1];
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}

// ------------------------------------------------------------------------------------------------ shading
fn edge(d: f32, w: f32) -> f32 { return saturate(d / max(w, 1e-5) + 0.5); }      // d: signed distance, w: its pixel footprint
fn moonK() -> f32 { return mix(0.3, 1.0, G.night.w); }                           // the moon-bell's own light: faint by day
fn tri(x: f32) -> f32 { return abs(fract(x) - 0.5) * 2.0; }                      // 1 at integers, 0 half-way
fn sq(x: f32) -> f32 { return x * x; }
// a line of half-width w at x = 0 that widens (and dims) instead of aliasing when w is below the pixel footprint f
fn band(x: f32, w: f32, f: f32) -> f32 { let ww = max(w, 1.3 * f); return exp(-sq(x / ww)) * (w / ww); }
// fades a periodic pattern of angular frequency k out before it reaches the pixel grid
fn lf(k: f32, f: f32) -> f32 { return saturate(1.5 - 0.6 * k * f); }
// ultraviolet as the butterfly sees it: deep violet rising to electric blue-white
fn guide(i: f32) -> vec3f { return (vec3f(0.2, 0.07, 1.0) + vec3f(0.4, 0.65, 0.3) * saturate(i - 0.7)) * i; }

// Petal albedo: the shared species hue, deepened so that sunlit petals stay saturated after tone mapping.
fn petalCol(sp: u32, r: vec4f) -> vec3f {
  let c = pow(speciesColor(sp), vec3f(1.25));
  switch sp {
    case 0u { return c * mix(vec3f(0.42), vec3f(0.5, 1.2, 0.4), r.x * 0.6); }      // scarlet .. orange-red
    case 1u { return c * mix(vec3f(0.55), vec3f(1.3, 0.4, 0.55), r.x * 0.6); }     // blue .. violet-blue
    case 2u { return c * 0.92; }
    case 3u { return c * mix(vec3f(0.66), vec3f(0.7, 0.85, 1.5), r.x * 0.6); }     // gold .. lemon
    case 4u { return c * mix(vec3f(0.85), vec3f(1.25, 1.3, 0.5), r.x * 0.7); }     // violet .. rose
    default { return c * 0.75; }
  }
}

// Ring of filaments on a cone: x = coverage, y = anther mask. wa = anther half-width (in filament spacings).
fn comb(u: f32, v: f32, n: f32, wa: f32, fw: vec2f, seed: f32) -> vec2f {
  let c = (u * 0.5 + 0.5) * n;
  let x = abs(fract(c) - 0.5);
  let len = 0.7 + 0.3 * hash12(vec2f(floor(c), seed));
  let an = smoothstep(len - 0.26, len - 0.16, v) * (1.0 - smoothstep(len - 0.06, len, v));
  let fc = fw.x * n * 0.5;
  let al = edge(mix(0.12, wa, an) - x, fc) * edge(len - v, fw.y);
  return vec2f(mix(al, 0.4 * step(v, 0.92), saturate(fc * 1.5 - 0.4)), an);
}

// The far look of a plant: its discs (see blob()) with petal-lobed rims, in the species' colour with an averaged
// lighting and a steady glowing core each. farShape: a = coverage, rho = radius within the nearest disc bi,
// w = pixel footprint in that disc's units (fq = pixel footprint of q).
struct Far { a: f32, rho: f32, w: f32, bi: u32 };
const SP_LOBE = array<vec2f, 4>(vec2f(4.0, 0.22), vec2f(9.0, 0.4), vec2f(24.0, 0.25), vec2f(5.0, 0.22));    // lobes, depth
fn farShape(sp: u32, seed: u32, r: vec4f, q: vec2f, fq: vec2f) -> Far {
  var o: Far;
  o.rho = 9.0;
  let n = select(1u, select(3u + u32(r.y * 1.99), 12u, sp == 4u), sp >= 4u);
  for (var b = 0u; b < n; b++) {
    let B = blob(sp, seed, b);
    let d = length((q - B.xy) / B.zw);
    if (d < o.rho) { o.rho = d; o.w = max(fq.x / B.z, fq.y / B.w); o.bi = b; }
  }
  if (sp < 4u) {
    // petals: a lobed rim while the lobes are wide enough to resolve
    let nl = SP_LOBE[sp].x + select(0.0, floor(r.y * 2.99), sp == 0u);
    let lobe = tri(atan2(q.y, q.x) * nl / TAU + f32(seed & 255u) / 256.0);
    o.rho /= 1.0 - SP_LOBE[sp].y * (1.0 - lobe * lobe) * saturate(3.0 / (nl * o.w) - 1.0);
    o.a = edge(1.0 - o.rho, o.w);
  } else {
    // discs too small to resolve melt into one soft ellipse of the same mean coverage
    let melt = saturate(o.w * 1.5 - 0.5);
    o.a = mix(edge(1.0 - o.rho, o.w), edge(1.0 - length(vec2f(q.x / select(1.0, 0.8 - 0.45 * q.y, sp == 4u), q.y)), max(fq.x, fq.y)) * 0.5, melt);
    o.rho = mix(o.rho, length(q), melt);
  }
  return o;
}
// (not fogged; amb = ambient light on the head)
fn farShade(sp: u32, seed: u32, r: vec4f, F: Far, sun: vec3f, amb: vec3f, A: vec3f, V: vec3f, d: f32) -> vec3f {
  let rho = F.rho; let bi = F.bi; let w = F.w;
  let L = G.sunDir.xyz;
  var pc = petalCol(sp, r);
  // centre of the open flower, seen when it faces us
  let ctr = (1.0 - smoothstep(0.25, 0.45, rho)) * saturate(dot(A, V) * 1.5);
  switch sp {
    case 0u { pc = mix(pc, vec3f(0.02, 0.012, 0.02), ctr); }
    case 1u { pc = mix(pc, vec3f(0.12, 0.03, 0.26), ctr); }
    case 2u { pc = mix(pc, vec3f(0.7, 0.42, 0.02), ctr); }
    case 3u { pc = mix(pc, vec3f(0.5, 0.42, 0.03), ctr * 0.6); }
    default {}
  }
  if (sp == 4u) { pc = mix(pc * (1.0 + 0.6 * rnd(seed + bi)), vec3f(0.1, 0.16, 0.05), smoothstep(7.0, 10.0, f32(bi)) * 0.7); }   // buds
  pc *= 1.0 - 0.3 * rho * rho;                                           // rounded
  let ndl = dot(A, L);
  var col = pc * (sun * (0.16 + 0.26 * max(ndl, 0.0) + 0.24 * max(-ndl, 0.0)) + amb * 0.75);
  col += uvGlow(max(pc.r, max(pc.g, pc.b)) * (0.04 + 0.96 * smoothstep(0.2, 0.8, rho)) * 0.28);     // by night (see fs)
  if (sp == 5u) { col += vec3f(0.08, 0.8, 1.0) * (2.0 * exp(-rho * rho * 3.0) * moonK()); }
  // the nectar beacon: a small core, never narrower than a pixel so that it cannot sparkle
  // The nectar beacon: a core that is never narrower than a pixel (so it cannot sparkle) and dims as it widens
  // (so the petal colour still reads). A few plants are far stronger beacons than the rest - those carry across
  // the meadow - and each breathes slowly at its own pace.
  let k = min(select(14.0, 4.0, sp >= 4u), 0.8 / (w * w));
  let e = k / 14.0;
  let bc = (0.5 * e + 8.0 * pow(rnd(seed + 9u), 6.0) * sqrt(e)) * (0.8 + 0.2 * sin(G.camPos.w * (1.2 + r.x) + r.z * 50.0)) * saturate(0.6 + dot(A, V)) * select(1.0, 0.4, sp == 4u);
  // seen from above and afar a flower stands down among the blades, not on top of them
  col *= 1.0 - mix(0.4, 0.6, G.night.w) * smoothstep(0.15, 0.6, V.y) * smoothstep(20.0, 60.0, d);
  return col + guide(bc * exp(-rho * rho * k)) * (G.misc.z * (1.0 - 0.6 * smoothstep(0.15, 0.6, V.y) * smoothstep(20.0, 60.0, d)));
}

@fragment fn fsFar(in: VO) -> Cov {
  let F = farShape(in.id.y, in.id.z, in.rr, in.q.xy, fwidth(in.q.xy));
  // (from the air a flower is half hidden among the blades: a hint of colour, not a dot)
  let a = F.a * in.pp.w * (1.0 - 0.45 * smoothstep(0.1, 0.45, (G.camPos.y - in.wp.y) / in.f.z) * smoothstep(25.0, 70.0, in.f.z));
  if (a < 0.02) { discard; }
  // (lighting per fragment: in the vertex stage it would also be paid by every culled slot)
  let sun = G.sunColor.rgb * (shadowGroundH(in.wp, in.q.z) * cloudShadow(in.wp));
  let amb = ambientIrr(normalize(in.hx + vec3f(0.0, 0.6, 0.0)));
  return cover(applyFog(farShade(in.id.y, in.id.z, in.rr, F, sun, amb, in.hx, normalize(G.camPos.xyz - in.wp), in.f.z), in.wp), a, in.rr.x);
}

@fragment fn fs(in: VO, @builtin(front_facing) ff: bool) -> Cov {
  let fw = fwidth(in.uv.xy);
  let fq = fwidth(in.q.xy);
  let nz = textureSample(noiseTex, sampRepeat, in.uv.zw);
  let mt = in.id.x; let sp = in.id.y;
  let u = in.uv.x; let v = in.uv.y; let au = abs(u);
  let m = in.f.x;
  let V = normalize(G.camPos.xyz - in.wp);
  let inner = ff;                                  // we see the side the patch normal points to (inside of a cup)
  let fi = f32(inner);
  var N = normalize(in.n) * select(-1.0, 1.0, ff);
  let pc = petalCol(sp, in.rr);
  let time = G.camPos.w;
  let ringv = 1.0 - fract(time * 0.1 + in.rr.z * 9.0);       // a ring that keeps converging on the nectar
  let ring = sin(ringv * PI);
  let green = mix(vec3f(0.022, 0.055, 0.01), vec3f(0.05, 0.1, 0.02), nz.g);

  var alb = green;
  var tr = vec3f(0.0);            // colour of light passing through the tissue
  var em = vec3f(0.0);
  var gloss = vec2f(0.0, 40.0);   // highlight strength, exponent
  var a = 1.0; var ao = 1.0; var sheen = 0.0; var bump = 0.0; var su = 0.0; var cup = 0.0; var gi = 0.0;
  switch mt {
    case 0u {   // stem: ribbon shaded as a cylinder
      let uc = clamp(u, -1.0, 1.0);      // (at an edge the pixel's centre lies outside the ribbon)
      N = normalize(normalize(in.n) * (uc * 0.9) + V * sqrt(1.0 - uc * uc * 0.81));
      alb = green * select(vec3f(1.0), vec3f(0.5, 1.0, 1.3), sp == 5u);
      if (sp == 5u) { em = vec3f(0.004, 0.03, 0.036) * moonK(); }      // lit by its bells
      a = in.f.y;
    }
    case 1u {   // leaf: lance-shaped blade, toothed or lobed by species, midrib and side veins
      let cut = SP_SERR[sp] * (1.0 - tri(v * (3.0 + 4.0 * step(SP_SERR[sp], 0.4)) + in.rr.x));
      a = edge(pow(sin(PI * pow(v, 0.7)), 0.8) * (1.0 - cut) - au, fw.x + fw.y * 0.4);
      let rib = max(1.0 - smoothstep(0.0, 0.1 + fw.x, au), 0.5 * pow(tri(v * 7.0 - au * 1.3), 10.0) * lf(44.0, fw.y));
      alb = green * (1.0 + 0.7 * rib);
      tr = alb * vec3f(1.2, 1.5, 0.4) * 0.7;
      bump = 0.3;
    }
    case 2u {   // poppy petal: crinkled silk with a black blotch at the base
      let rim = (nz.a - 0.5) * 0.16 + 0.03 * sin(u * 19.0 + in.pp.x * 30.0);
      a = edge(1.0 - 0.24 * au * au * au + rim * (1.0 - smoothstep(0.6, 1.0, au)) - v, fw.y + fw.x * 0.4);
      let blot = (1.0 - smoothstep(0.37, 0.5, v + (nz.g - 0.5) * 0.16 + 0.1 * au * au));
      let pl = u * 31.0 + nz.r * 14.0 + nz.g * 9.0;       // irregular radial pleats
      let lp = lf(31.0, fw.x) * (0.4 + 0.6 * nz.b);
      su = 0.3 * cos(pl) * lp * (0.4 + 0.6 * v);
      alb = pc * (1.0 + 0.07 * sin(pl) * lp) * (0.75 + 0.5 * nz.g) * select(vec3f(0.85, 1.3, 1.3), vec3f(1.0), inner);
      alb = mix(alb, vec3f(0.01, 0.003, 0.012), blot);
      ao = (0.5 + 0.5 * smoothstep(0.0, 0.55, v)) * (1.0 - 0.45 * (1.0 - in.pp.z) * smoothstep(0.2, 0.55, au) * fi);
      tr = alb * vec3f(1.1, 0.3, 0.2);
      sheen = 0.3 * (1.0 - blot); gloss = vec2f(0.16 * (1.0 - blot), 14.0); bump = 0.3; cup = 1.0;
      gi = (0.9 * band(v - 0.53, 0.028, fw.y) + 0.6 * band(v - ringv, 0.035, fw.y) * ring
          + 0.45 * pow(tri(u * 3.0), 24.0) * lf(19.0, fw.x) * (1.0 - smoothstep(0.53, 0.9, v))) * smoothstep(0.42, 0.52, v) + 0.08 * blot;
    }
    case 3u {   // poppy capsule with its stigma rays
      let top = (1.0 - smoothstep(0.36, 0.5, v));
      alb = mix(vec3f(0.06, 0.1, 0.03), mix(vec3f(0.22, 0.24, 0.07), vec3f(0.04, 0.008, 0.05), pow(tri(u * 5.0), 2.0) * lf(31.0, fw.x)), top);
      gi = top * 0.12;
    }
    case 4u {   // poppy stamens
      let cb = comb(u, v, 60.0, 0.36, fw, in.pp.x * 9.0);
      a = cb.x;
      alb = mix(vec3f(0.02, 0.006, 0.035), vec3f(0.1, 0.09, 0.07), cb.y);
      gi = cb.y * 0.15;
    }
    case 5u {   // cornflower outer floret: a narrow tube flaring into five pointed lobes
      let wd = mix(0.14, 1.0, smoothstep(0.2, 0.8, v));
      let lobe = tri(u * 2.0 + 0.5);                         // 1 on a lobe's midline, 0 in the notch (four lobes)
      a = edge(wd - au, fw.x) * edge(1.0 - 0.42 * pow(1.0 - lobe, 1.5) - v, fw.y + fw.x * 0.85);
      let mid = pow(lobe, 10.0) * lf(13.0, fw.x);
      su = -0.6 * sin(u * 12.566) * lf(13.0, fw.x) * v;      // each lobe is a little channel
      alb = mix(vec3f(0.16, 0.13, 0.42), pc, smoothstep(0.08, 0.5, v)) * (1.0 - 0.3 * mid) * (0.75 + 0.5 * nz.g) * select(0.75, 1.0, inner);
      ao = (0.5 + 0.5 * smoothstep(0.1, 0.6, v)) * (1.0 - 0.35 * (1.0 - smoothstep(-0.5, -0.2, u)) * fi);
      tr = alb * vec3f(0.4, 0.6, 1.3);
      sheen = 0.2; bump = 0.2;
      gi = 0.6 * mid * smoothstep(0.25, 0.9, v) + 0.7 * band(v - ringv, 0.05, fw.y) * ring;
    }
    case 6u {   // cornflower inner florets
      let cb = comb(u, v, 20.0 + 9.0 * in.pp.z, 0.22, fw, in.pp.x * 9.0);
      a = cb.x;
      alb = mix(vec3f(0.05, 0.01, 0.16), vec3f(0.22, 0.07, 0.34), cb.y);
      tr = alb * 0.4;
      gi = cb.y * 0.5;
    }
    case 7u {   // cornflower involucre: overlapping bracts with dark fringes
      let row = floor(v * 6.0);
      let sx = fract(u * 5.0 + 0.5 * row) - 0.5;
      let e = fract(v * 6.0) + sx * sx * 2.2;
      alb = mix(green * (0.8 + 0.5 * e), vec3f(0.03, 0.02, 0.01), 0.7 * smoothstep(0.75, 0.95, e) * lf(38.0, fw.y) * lf(31.0, fw.x));
      bump = 0.3;
    }
    case 8u {   // daisy rays: three straps per patch, each with its own length, a notched tip and fine grooves
      let rc = (u * 0.5 + 0.5) * 3.0;
      let rx = fract(rc) - 0.5;
      let hr = hash12(vec2f(floor(rc) + in.pp.x * 91.0, in.pp.y * 57.0));
      let pitch = max(in.q.w, 0.05) * 0.2618;                 // metric width of one ray's sector here
      let len = 0.8 + 0.2 * hr;
      let tip = saturate((len - v) / 0.2);
      let w = 0.09 * sqrt(tip);
      let lat = abs(rx) * pitch;
      a = edge(w - lat, fw.x * 1.5 * pitch + fw.y * 0.25) * edge(len - 0.03 * (1.0 - smoothstep(0.0, 0.035, lat)) - v, fw.y);
      let lg = lf(40.0, fw.x);
      su = (0.5 * sin(rx * 26.0) + 1.4 * rx) * lg;            // two grooves on a gently arched strap
      alb = pc * (0.82 + 0.18 * hr) * mix(vec3f(0.75, 0.85, 0.45), vec3f(1.0), smoothstep(0.0, 0.3, v)) * select(vec3f(0.8, 0.78, 0.76), vec3f(1.0), inner);
      ao = (0.5 + 0.5 * smoothstep(0.0, 0.6 * w + 1e-4, w - lat)) * (0.6 + 0.4 * smoothstep(0.0, 0.3, v)) * (1.0 - 0.3 * (1.0 - in.pp.z) * fi);
      tr = alb * 0.5;
      sheen = 0.12; bump = 0.1;
      gi = (1.0 - smoothstep(0.1, 0.55, v)) * (0.35 + 0.6 * band(rx, 0.07, fw.x * 1.5)) + 0.6 * band(v - ringv, 0.05, fw.y) * ring;
    }
    case 9u {   // daisy disc: packed florets, the outer ones open
      // florets on crossing spirals (13 one way, 21 the other), buds at the centre, open and pollen-bright at the rim
      let cell = fract(vec2f(6.5 * u + 3.3 * v, 10.5 * u - 2.4 * v)) - 0.5;
      let fl = mix(0.55, (1.0 - smoothstep(0.15, 0.5, length(cell))), lf(66.0, fw.x) * lf(21.0, fw.y)) * (0.7 + 0.3 * nz.b);
      alb = mix(vec3f(0.2, 0.1, 0.004), vec3f(0.8, 0.5, 0.02), fl) * mix(vec3f(0.5, 0.65, 0.2), vec3f(1.0), smoothstep(0.05, 0.5, v));
      ao = 0.4 + 0.6 * fl;
      bump = 0.5;
      gi = 0.25 * fl * smoothstep(0.2, 0.6, v) + 0.6 * band(v - ringv, 0.07, fw.y) * ring;
    }
    case 10u {  // green cup of sepals under a head
      a = edge(1.0 - 0.3 * (1.0 - tri(u * 4.0)) - v, fw.y + fw.x);
      alb = green * 1.1;
      tr = alb * 0.4;
    }
    case 11u {  // buttercup petal: lacquered yellow
      a = edge(1.0 - 0.3 * au * au * au - v, fw.y + fw.x * 0.5);
      alb = mix(vec3f(0.5, 0.2, 0.005), pc, smoothstep(0.05, 0.45, v)) * (1.0 - 0.1 * sin(u * 23.0 + nz.r * 4.0) * lf(23.0, fw.x)) * (0.85 + 0.3 * nz.g);
      alb = select(alb * vec3f(0.7, 0.8, 0.5), alb, inner);
      ao = (0.55 + 0.45 * smoothstep(0.0, 0.5, v)) * (1.0 - 0.4 * (1.0 - smoothstep(-0.57, -0.25, u)) * fi);
      tr = alb * vec3f(0.8, 0.6, 0.15);
      sheen = 0.25; gloss = vec2f(0.7 * fi * saturate(1.5 - in.f.z * 0.2), 60.0); bump = 0.08; cup = 1.0;
      gi = 0.9 * band(v - 0.5, 0.03, fw.y) + 0.6 * band(v - ringv, 0.035, fw.y) * ring + 0.4 * pow(tri(u * 2.5), 12.0) * lf(16.0, fw.x) * (1.0 - smoothstep(0.1, 0.5, v));
    }
    case 12u {  // buttercup stamens
      let cb = comb(u, v, 30.0, 0.36, fw, in.pp.x * 9.0);
      a = cb.x;
      alb = mix(vec3f(0.2, 0.24, 0.03), vec3f(0.65, 0.4, 0.02), cb.y);
      gi = cb.y * 0.15;
    }
    case 13u {  // buttercup carpels
      alb = vec3f(0.16, 0.24, 0.03) * (0.5 + 0.8 * nz.b);
      bump = 0.6;
      gi = 0.12;
    }
    case 14u {  // foxglove bell (bud at the top of the spike): spotted throat
      let bud = in.pp.z;
      a = edge(1.0 - 0.05 * (1.0 - tri(u * 2.5)) * (1.0 - bud) - v, fw.y + fw.x * 0.3);
      let sc = vec2f(u * 8.0, v * 7.0 + in.pp.x * 7.0);
      let o = hash22(floor(sc) + in.pp.y * 31.0);
      let dd = length(fract(sc) - 0.5 - (o - 0.5) * 0.3) / (0.32 + 0.25 * o.x);     // (halo and all inside its cell)
      let zone = (1.0 - smoothstep(0.2, 0.42, au)) * smoothstep(0.25, 0.45, v) * (1.0 - bud) * lf(25.0, fw.x + fw.y);
      let spot = (1.0 - smoothstep(0.24, 0.34, dd)) * zone;
      let halo = (1.0 - smoothstep(0.4, 0.62, dd)) * zone;
      // outside: deeper at the neck, mottled, with faint ribs running to the lip
      let rib = pow(tri(u * 5.0 + nz.r * 0.6), 5.0) * lf(31.0, fw.x);
      let outer = mix(pc * mix(vec3f(0.45, 0.3, 0.55), vec3f(0.95), smoothstep(0.05, 0.9, v)) * (0.7 + 0.6 * nz.g) * (1.0 - 0.22 * rib), vec3f(0.085, 0.17, 0.03), bud * 0.96);
      let throat = mix(mix(pc * 1.2 + 0.05, vec3f(0.7, 0.6, 0.66), saturate(zone * 0.5 + halo)), vec3f(0.07, 0.005, 0.06), spot);
      alb = mix(select(outer, mix(throat, outer, bud), inner), green, (1.0 - smoothstep(0.06, 0.1 + 0.25 * bud, v)));
      // bells on the far side of the spike stand in its shade
      ao = select(1.0, 0.45 + 0.55 * smoothstep(0.3, 1.0, v), inner) * (0.45 + 0.55 * smoothstep(-0.7, 0.2, dot(in.ax, G.sunDir.xyz)));
      tr = outer * vec3f(1.1, 0.5, 1.0) * (1.0 - 0.7 * spot) * 0.8;
      sheen = 0.3; bump = 0.25; cup = 1.0;
      su = 0.25 * (rib - 0.3);
      gi = (spot * 1.3 + 0.2 * zone + 0.5 * band(v - ringv, 0.05, fw.y) * ring * (1.0 - bud)) * (0.25 + 0.75 * fi);
    }
    case 16u {  // moon-bell: thin glassy bell lit from within, on a hair-fine pedicel
      let ped = 1.0 - smoothstep(0.26, 0.3, v - 0.12 * pow(tri(u * 2.5), 2.0));      // (and a five-toothed calyx)
      a = edge(1.0 - 0.13 * sq(1.0 - tri(u * 3.0)) - v, fw.y + fw.x * 0.5);
      let vein = pow(tri(u * 6.0), 4.0) * lf(38.0, fw.x);
      alb = mix(pc * mix(vec3f(0.42, 0.3, 0.55), vec3f(0.5), smoothstep(0.2, 0.9, v)) * (0.75 + 0.5 * nz.g) * (1.0 - 0.25 * vein), green * vec3f(0.6, 1.0, 0.9), ped);
      tr = pc * 0.8 * (1.0 - ped);
      let breath = 0.85 + 0.15 * sin(time * 1.3 + in.rr.z * 40.0);
      let glow = (0.5 + 1.5 * exp(-sq((v - 0.7) / 0.2)) + 1.0 * smoothstep(0.8, 1.0, v)) * select(1.0, 1.5, inner) * (0.7 + 0.3 * vein);
      em = vec3f(0.06, 0.75, 1.0) * (glow * breath * (1.0 - ped) * moonK());
      sheen = 0.6; gloss = vec2f(0.8, 60.0); cup = 0.6;
      gi = (1.0 - ped) * (vein * smoothstep(0.3, 1.0, v) * moonK() * 0.7 + 0.7 * band(v - ringv, 0.05, fw.y) * ring);
    }
    default {   // moon-bell heart
      alb = vec3f(0.5);
      em = vec3f(0.5, 1.0, 1.0) * (7.0 * moonK());
    }
  }
  if (mt == 2u || mt == 5u || mt == 8u || mt == 11u) { gi *= 0.2 + 0.8 * fi; }      // guides are painted on the inside
  if (mt == 9u && !inner) { gi = 0.0; alb = green; }                                // (the disc seen from below)
  var F: Far;
  if (m > 0.0) { F = farShape(sp, in.id.z, in.rr, in.q.xy, fq); a = mix(a, F.a * in.pp.w, m); }
  if (a < 0.02) { discard; }

  // ---- lighting: thin, translucent tissue
  let T1 = normalize(cross(in.ax, N) + vec3f(1e-4, 0.0, 0.0));      // tangent around the patch axis
  N = normalize(N + T1 * su + (nz.rgb - 0.5) * bump);
  let L = G.sunDir.xyz;
  let sun = G.sunColor.rgb * (shadowGroundH(in.wp, in.q.z) * cloudShadow(in.wp));
  let ndl = dot(N, L);
  // inside a cup the sun only reaches what the opposite wall does not hide
  let cv = mix(1.0, saturate(v * 1.6 + dot(in.ax, L) * 1.5 + 0.15), cup);
  let vf = select(1.0, cv, inner);
  let vb = select(cv, 1.0, inner);
  ao *= mix(0.4, 1.0, smoothstep(0.0, in.f.w, in.q.z));
  let amb = ambientIrr(N) * ao;
  // transmitted light deepens toward grazing view (a longer path through the tissue): that rounds a back-lit bell
  let ndv = saturate(dot(N, V));
  var col = alb * (sun * (max(ndl, 0.0) * vf * (0.4 + 0.6 * ao)) + amb)
          + tr * (sun * ((max(-ndl, 0.0) * vb + 0.25 * (1.0 - vf)) * (0.45 + 0.55 * ndv) * (0.5 + 0.5 * ao)) + ambientIrr(-N) * (0.5 * ao));
  let fres = pow(1.0 - ndv, 4.0);
  col += (sun * (saturate(ndl + 0.3) * vf) + amb) * mix(vec3f(1.0), alb / max(max(alb.r, alb.g), max(alb.b, 0.02)), 0.8) * (sheen * fres);    // velvet: a tinted sheen
  col += sun * (gloss.x * vf * pow(saturate(dot(N, normalize(L + V))), gloss.y));
  col += em + guide(gi) * (2.0 * G.misc.z * (0.8 + 0.2 * sin(time * 1.7 + in.rr.z * 50.0)));
  // by night: petals reflect ultraviolet toward their tips and swallow it at the heart (the bull's eye a pollinator
  // steers by); leaves and stems are dark in it
  if (mt >= 2u) { col += uvGlow(max(alb.r, max(alb.g, alb.b)) * (0.04 + 0.96 * smoothstep(0.25, 0.85, v)) * (0.3 + 0.7 * ao) * select(0.3, 0.55, mt == 14u)); }
  if (m > 0.0) { col = mix(col, farShade(sp, in.id.z, in.rr, F, sun, ambientIrr(normalize(in.hx + vec3f(0.0, 0.6, 0.0))), in.hx, V, in.f.z), m); }
  return cover(applyFog(col, in.wp), a, in.rr.x);
}
