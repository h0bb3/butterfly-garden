// Head-only hardware ID-buffer shader for Meadow Lens flowers (LODs 0..3, 0..16m).
// Matches src/shaders/flowers.wgsl geometry, near-eye ducking, and petal silhouette alpha 1-to-1,
// writing ONLY flower head petals/bells (never stems or leaves!) into the 384x240 r32uint ID buffer.
#include "common.inc.wgsl"
#include "flora.inc.wgsl"

@group(1) @binding(0) var cellTex: texture_2d<f32>;
@group(2) @binding(0) var idDepthMS: texture_depth_multisampled_2d;

override CHECK_OCC: u32 = 1u;
override LV: u32 = 0u;
override NS: u32 = 8u;
override NL: u32 = 4u;
override NU: u32 = 12u;
override NV: u32 = 8u;
override DLO: f32 = 0.0;
override DHI: f32 = 3.5;
override MLO: f32 = 2.4;
override FAR: f32 = 0.0;

const THIN0 = 16.0;
const SPIKE = 19.0;

struct VO {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) uv: vec4f,
  @location(2) q: vec4f,
  @location(3) @interpolate(flat) id: vec3u,
  @location(4) @interpolate(flat) f: vec4f,
  @location(5) @interpolate(flat) rr: vec4f,
  @location(6) @interpolate(flat) pp: vec4f,
};

struct Inst {
  seed: u32, sp: u32, base: vec3f, h: f32, bd: vec2f, bend: f32,
  R: f32, sc: f32, fade: f32, d: f32, mh: f32, w: f32, r: vec4f, s: vec3f,
};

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
  let dh = distance(xz, G.camPos.xz);
  let nr = max(nFull, 1.0) * 1.43 * THIN0;
  if (f32(slot) >= nFull || dh >= DHI || f32(slot) * dh >= nr) { return o; }
  o.seed = plantSeed(tc, slot);
  let td = terrainData(xz);
  if (!plantGrows(o.seed, nFull, xz, td)) { return o; }
  o.mh = canopyOf(td);
  o.base = vec3f(xz.x, td.r, xz.y);
  o.d = distance(o.base + vec3f(0.0, 1.15 * o.mh, 0.0), G.camPos.xyz);
  if (o.d < DLO || o.d >= DHI) { return o; }
  o.r = plantR(o.seed);
  o.s = plantS(o.seed);
  o.sp = plantSpecies(o.seed, xz);
  if (plantRare(o.sp, o.s)) { return o; }
  o.h = stemLength(o.mh, o.sp, o.r);
  let c = 1.43 * THIN0 / o.d;
  o.fade = saturate((c - (f32(slot) + hc.x) * (1.43 * THIN0) / nr) / (0.3 * c));
  let fe = select(1.0 - pow(max(1.0 - 0.7 * c, 0.0), 2.0) / (0.6 * c), 0.85 * c, c < 1.0);
  o.sc = sqrt(o.fade / fe) * (1.0 + 0.45 * smoothstep(25.0, 110.0, o.d));
  o.R = headUnit(o.sp, o.r) * o.sc;
  let b = stemBend(o.base, o.sp, o.r);
  o.w = b.z; o.bend = bendAngle(b); o.bd = normalize(b.xy);
  if (o.sp >= 4u && o.d < 4.0) {
    var n = 9.0;
    for (var i = 1; i < 6; i++) { n = min(n, distance(stemArc(o.base, o.bd, o.bend, o.h, 0.2 * f32(i)).p, G.camPos.xyz)); }
    let k = smoothstep(0.3, 1.0, n);
    o.h *= mix(0.35, 1.0, k); o.R *= mix(0.6, 1.0, k);
  }
  return o;
}

fn stemAt(I: Inst, s: f32) -> St { return stemArc(I.base, I.bd, I.bend, I.h, s); }
fn frameUp(n: vec3f) -> mat3x3f {
  let k = 1.0 / (1.0 + n.y);
  return mat3x3f(vec3f(1.0 - n.x * n.x * k, -n.x, -n.x * n.z * k), n, vec3f(-n.x * n.z * k, -n.z, 1.0 - n.z * n.z * k));
}
struct Head { o: vec3f, F: mat3x3f, c: vec3f };
fn headOf(I: Inst) -> Head {
  let H = headAt(stemAt(I, select(1.0, NECK, SP_TILT[I.sp] > 0.0)), I.sp, I.h, I.s.z);
  return Head(H.o, frameUp(H.A), H.c);
}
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
  let cr = cross(V, ax); let sl = length(cr);
  let e1 = select(G.camRight.xyz, cr / max(sl, 1e-4), sl > 1e-3);
  let h2 = sqrt(ha * ha * sl * sl + re * re * (1.0 - sl * sl));
  let px = I.d * G.misc.x;
  let w1 = max(re, 0.8 * px); let w2 = max(h2, 0.8 * px);
  return Ell(c, e1 * w1, cross(e1, V) * w2, re * h2 / (w1 * w2));
}
fn blob(sp: u32, seed: u32, b: u32) -> vec4f {
  let hx = rnd(seed + b * 7919u + 11u) - 0.5;
  if (sp == 4u) {
    let k = 1.0 - pow(1.0 - f32(b) / 11.0, 1.25);
    let s = 1.0 - 0.68 * smoothstep(0.35, 1.0, k);
    return vec4f(hx * 0.9, 2.0 * k - 1.0, 0.55 * s, 0.14 * s);
  }
  if (sp == 5u) { return vec4f(hx * 1.0, 0.5 - 0.42 * f32(b), 0.5, 0.5); }
  return vec4f(0.0, 0.0, 1.0, 1.0);
}

struct Pa {
  mt: u32, o: vec3f, F: mat3x3f, R: f32, phi: f32, hw: f32, a: vec4f, y0: f32,
  bell: f32, curl: f32, tws: f32, ruf: f32, vb: f32, nf: f32, sn: vec2f, fb: u32, fr: f32, k: f32, h: vec3f,
};
fn prof(p: Pa, v: f32) -> vec2f {
  if (p.bell > 0.0) {
    let v2 = v * v;
    return vec2f(p.a.x + p.a.y * smoothstep(p.y0, p.y0 + p.bell, v) + p.a.z * v2 * v2 * v2, p.a.w * v);
  }
  let d = p.a.y - p.a.x; let th = p.a.x + d * v;
  return vec2f(p.a.w + p.a.z * (cos(p.a.x) - cos(th)) / d, p.y0 + p.a.z * (sin(th) - sin(p.a.x)) / d);
}
fn nearK(p: vec3f) -> f32 { return smoothstep(0.03, 0.5, distance(p, G.camPos.xyz)); }

fn patchOf(I: Inst, H: Head, j: u32) -> Pa {
  var p: Pa;
  p.o = H.o; p.F = H.F; p.R = I.R; p.hw = PI; p.nf = 0.2; p.fr = 1.0;
  p.h = rnd3(I.seed + j * 7919u + 11u);
  let fj = f32(j); let tw = I.s.y * TAU; let op = I.s.x * 0.45;
  switch I.sp {
    case 0u {
      let n = 4u + u32(I.r.y * 2.99); let fn_ = f32(n);
      p.sn = vec2f(fj, fn_ + 2.0);
      if (j < n) {
        p.k = f32(j & 1u); p.mt = 2u; p.phi = tw + TAU * fj / fn_ + (p.h.x - 0.5) * 0.3; p.hw = 4.6 / fn_;
        p.a = vec4f(0.65 - 0.3 * p.k, 1.7 - 0.4 * p.k + (p.h.y - 0.5) * 0.4 - op, 1.0 - 0.12 * p.k, 0.05);
        p.y0 = 0.03 * p.k; p.ruf = 0.075; p.tws = 0.1;
      } else if (j == 6u) { p.mt = 3u; p.a = vec4f(1.5708, 3.6, 0.4, 0.0); p.y0 = 0.33; p.sn.x = fn_; p.nf = 0.6; }
      else if (j == 7u) { p.mt = 4u; p.a = vec4f(0.6, 1.1, 0.33, 0.1); p.y0 = 0.05; p.sn.x = fn_ + 1.0; }
    }
    case 1u {
      p.sn = vec2f(fj, 12.0);
      if (j < 9u) {
        p.mt = 5u; p.phi = tw + TAU * fj / 9.0 + (p.h.x - 0.5) * 0.3; p.hw = 0.44;
        p.a = vec4f(0.45 + (p.h.z - 0.5) * 0.2, 1.3 + (p.h.y - 0.5) * 0.5 - op * 0.6, 1.0 + 0.2 * p.h.z, 0.13);
        p.y0 = 0.12; p.curl = 0.75; p.tws = 0.07;
      } else if (j < 11u) {
        p.k = fj - 9.0; p.mt = 6u; p.a = vec4f(0.12 + 0.3 * p.k, 0.3 + 0.45 * p.k, 0.62 - 0.1 * p.k, 0.03 + 0.07 * p.k); p.y0 = 0.12;
      } else if (j == 11u) { p.mt = 7u; p.a = vec4f(1.5708, -0.3, 0.74, 0.03); p.y0 = -0.3; p.nf = 0.5; }
    }
    case 2u {
      p.sn = vec2f(fj, 10.0);
      if (j < 8u) {
        p.k = f32(j & 1u); p.mt = 8u; p.phi = tw + TAU * fj / 8.0; p.hw = 0.3927;
        p.a = vec4f(1.25 + (p.h.x - 0.5) * 0.2 + 0.08 * p.k, 1.75 + (p.h.y - 0.5) * 0.4 - op, 0.8, 0.22);
        p.y0 = 0.03 + 0.035 * p.k;
      } else if (j == 8u) { p.mt = 9u; p.a = vec4f(1.5708, 2.7, 0.36, 0.0); p.y0 = 0.21; p.nf = 2.6; }
      else if (j == 9u) { p.mt = 10u; p.a = vec4f(1.5708, 0.7, 0.34, 0.03); p.y0 = -0.11; }
    }
    case 3u {
      p.sn = vec2f(fj, 8.0);
      if (j < 5u) {
        p.mt = 11u; p.phi = tw + TAU * fj / 5.0 + (p.h.x - 0.5) * 0.15; p.hw = 0.8;
        p.a = vec4f(0.5, 1.4 + (p.h.y - 0.5) * 0.3 - op * 1.2, 1.15, 0.08);
        p.tws = 0.12; p.curl = -0.1;
      } else if (j == 5u) { p.mt = 12u; p.a = vec4f(0.5, 1.0, 0.45, 0.1); p.y0 = 0.03; }
      else if (j == 6u) { p.mt = 13u; p.a = vec4f(1.5708, 3.3, 0.36, 0.0); p.y0 = 0.3; p.nf = 1.6; }
      else if (j == 7u) { p.mt = 10u; p.a = vec4f(1.5708, 0.9, 0.36, 0.04); p.y0 = -0.08; }
    }
    case 4u {
      p.sn = vec2f(0.0, 1.0); p.fb = j;
      let k = 1.0 - pow(1.0 - fj / 11.0, 1.25);
      let st = stemAt(I, 1.0 - (1.0 - k) * min(SPIKE * I.R / (I.sc * I.h), 0.62));
      let az = tw + (p.h.x - 0.5) * 4.0;
      let hz = vec3f(cos(az), 0.0, sin(az));
      let od = normalize(hz - st.t * dot(hz, st.t));
      let A = normalize(od - st.t * (mix(0.95, -0.7, smoothstep(0.3, 1.0, k)) + (p.h.y - 0.5) * 0.3));
      let b2 = normalize(cross(od, st.t));
      p.F = mat3x3f(cross(A, b2), A, b2);
      p.R = I.R * (1.1 - 0.8 * smoothstep(0.35, 1.0, k));
      p.o = st.p + od * (0.1 * p.R);
      p.k = smoothstep(0.6, 0.8, k);
      p.mt = 14u; p.bell = 0.36; p.phi = 0.0; p.nf = 0.5;
      p.a = vec4f(0.26, 0.62, mix(0.26, -0.8, p.k), 3.4 - 0.9 * p.k); p.y0 = 0.02; p.vb = 0.14 * (1.0 - p.k);
    }
    default {
      let nb = 3u + u32(I.r.y * 1.99);
      let jb = j % 6u; let fb = f32(jb);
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
  if (I.sp >= 4u) { p.R *= nearK(p.o); }
  return p;
}

fn snap(i: u32, n: u32, m: f32) -> f32 { return (f32(i) - f32(i & 1u) * m) / f32(n); }

@vertex fn vsHeadId(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> VO {
  var o: VO;
  o.pos = vec4f(0.0, 0.0, 2.0, 1.0);
  let I = inst(ii);
  if (I.fade <= 0.0) { return o; }
  let nStem = 2u * (NS + 1u); let nLeaf = 3u * (NL + 1u); let nPat = (NU + 1u) * (NV + 1u);
  if (vi < nStem + 3u * nLeaf) { return o; }
  let m = saturate((I.d - MLO) / (DHI - MLO));
  let gm = select(m, 0.0, FAR > 0.5);
  let fm = select(0.0, m, FAR > 0.5);
  let H = headOf(I);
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
  let n0 = normalize(dc.x * P.F[1] - dc.y * er);
  let wv = u * 4.3 + P.h.z * TAU;
  let tr = sin(G.camPos.w * 9.0 + u * 2.0 + P.h.x * 40.0) * 0.006 * I.w * step(0.01, P.ruf + P.tws);
  let disp = (P.curl * u * u + P.tws * u) * v + (P.ruf * (sin(wv) + 0.45 * sin(2.6 * wv + 1.3)) + tr) * v * v;
  var wp = P.o + (er * c.x + P.F[1] * c.y + n0 * disp) * P.R;
  o.id = vec3u(P.mt, I.sp, I.seed);
  o.rr = I.r;
  o.f = vec4f(0.0, 1.0, I.d, I.mh);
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
  o.wp = wp;
  o.pos = G.viewProj * vec4f(wp, 1.0);
  return o;
}

struct IdOut { @location(0) id: u32, @location(1) distCm: u32 };
fn edge(d: f32, w: f32) -> f32 { return saturate(d / max(w, 1e-5) + 0.5); }
fn tri(x: f32) -> f32 { return abs(fract(x) - 0.5) * 2.0; }
fn sq(x: f32) -> f32 { return x * x; }

fn idOccPass(pos: vec4f) -> bool {
  if (CHECK_OCC == 0u) { return true; }
  let scale = G.screen.xy / vec2f(384.0, 240.0);
  let base = pos.xy * scale;
  let maxP = vec2i(i32(G.screen.x) - 1, i32(G.screen.y) - 1);
  let zLim = pos.z * 1.005;
  var passCnt = 0u;
  let offs = array<vec2f, 4>(vec2f(-0.9, -0.9), vec2f(0.9, -0.9), vec2f(-0.9, 0.9), vec2f(0.9, 0.9));
  for (var k = 0u; k < 4u; k++) {
    let p = clamp(vec2i(base + offs[k]), vec2i(0), maxP);
    if (textureLoad(idDepthMS, p, 0) <= zLim) { passCnt += 1u; }
    if (textureLoad(idDepthMS, p, 2) <= zLim) { passCnt += 1u; }
  }
  return passCnt >= 4u;
}

@fragment fn fsHeadId(in: VO) -> IdOut {
  let mt = in.id.x;
  if (mt < 2u) { discard; }
  let fw = fwidth(in.uv.xy);
  let u = in.uv.x; let v = in.uv.y; let au = abs(u);
  var a = 1.0;
  switch mt {
    case 2u { a = edge(1.0 - 0.24 * au * au * au - v, fw.y + fw.x * 0.4); }
    case 5u {
      let wd = mix(0.14, 1.0, smoothstep(0.2, 0.8, v));
      let lobe = tri(u * 2.0 + 0.5);
      a = edge(wd - au, fw.x) * edge(1.0 - 0.42 * pow(1.0 - lobe, 1.5) - v, fw.y + fw.x * 0.85);
    }
    case 8u {
      let rc = (u * 0.5 + 0.5) * 3.0;
      let rx = fract(rc) - 0.5;
      let hr = hash12(vec2f(floor(rc) + in.pp.x * 91.0, in.pp.y * 57.0));
      let pitch = max(in.q.w, 0.05) * 0.2618;
      let len = 0.8 + 0.2 * hr;
      let w = 0.09 * sqrt(saturate((len - v) / 0.2));
      a = edge(w - abs(rx) * pitch, fw.x * 1.5 * pitch + fw.y * 0.25) * edge(len - v, fw.y);
    }
    case 10u { a = edge(1.0 - 0.3 * (1.0 - tri(u * 4.0)) - v, fw.y + fw.x); }
    case 11u { a = edge(1.0 - 0.3 * au * au * au - v, fw.y + fw.x * 0.5); }
    case 14u { a = edge(1.0 - 0.05 * (1.0 - tri(u * 2.5)) * (1.0 - in.pp.z) - v, fw.y + fw.x * 0.3); }
    case 16u { a = edge(1.0 - 0.13 * sq(1.0 - tri(u * 3.0)) - v, fw.y + fw.x * 0.5); }
    default { a = 1.0; }
  }
  if (a < 0.08 || !idOccPass(in.pos)) { discard; }
  let fid = 0x01000000u | (in.id.y << 21u) | (in.id.z & 0x1FFFFFu);
  let distCm = u32(clamp(distance(in.wp, G.camPos.xyz) * 100.0, 1.0, 65535.0));
  return IdOut(fid, distCm);
}
