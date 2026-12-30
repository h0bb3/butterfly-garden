// Kaleidoscope: the kites that hunt (the meadow's bird, flown by the game) and their shadows on the grass, the columns
// of light over sleeping butterflies, the signs at the screen's edge, and the glow of a butterfly hidden in the grass.
#include "fauna.wgsl"

const HAWK_N = 4u;
const SPARK_N = 32u;
struct Hawk {
  pos: vec4f,     // xyz, w = wing phase
  fwd: vec4f,     // xyz = heading (unit), w = bank
  par: vec4f,     // x = half wingspan (m), y = wing beat 0..1, z = how dark its shadow is 0..1
  shd: vec4f,     // xyz = where its shadow falls on the grass, w = the shadow's half size (m)
};
@group(1) @binding(2) var<uniform> HK: array<Hawk, HAWK_N>;
@group(1) @binding(3) var<uniform> SK: array<vec4f, SPARK_N>;     // xyz = foot of the spark, w = brightness + 2 * the kind that sleeps there; the last: the middle of home

// vsBird of fauna.wgsl with the game's kite in place of bird(ii)
@vertex fn vsGBird(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> BOut {
  let h = HK[ii];
  // (a kite not yet set is all zeros: give it a heading and a size, so that nothing divides by 0 before it is clipped away)
  let b = Bd(frame(h.pos.xyz, select(h.fwd.xyz, vec3f(1.0, 0.0, 0.0), dot(h.fwd.xyz, h.fwd.xyz) < 1e-6), h.fwd.w), max(h.par.x, 1e-3), h.pos.w, h.par.y, 0.0);
  let sw = 0.0;
  let px = G.misc.x * distance(b.fr.p, G.camPos.xyz) / b.S;
  let Lb = 0.46; let Rb = 0.062;
  var l: vec3f; var nl = vec3f(0.0, 1.0, 0.0); var uv: vec2f; var cov = 1.0; var part = 0u;
  if (vi < 288u) {
    let g = grid(vi, 6u, 8u);
    let u = g.y;
    let r0 = max(ell(u, 0.42, 0.42, Rb), ell(u, 0.85, 0.15, Rb * 0.66));
    let r1 = max(ell(u + 0.02, 0.42, 0.42, Rb), ell(u + 0.02, 0.85, 0.15, Rb * 0.66));
    let fat = max(1.0, 0.65 * px / Rb);
    let ring = vec3f(sin(g.x * TAU), cos(g.x * TAU), 0.0);
    l = vec3f(0.0, 0.0, (u - 0.62) * Lb) + ring * (r0 * fat);
    nl = normalize(ring - vec3f(0.0, 0.0, (r1 - r0) / (0.02 * Lb)));
    uv = vec2f(u, g.x); cov = 1.0 / fat;
  } else if (vi < 384u) {
    part = 1u;
    let w = vi - 288u; let side = f32(w / 48u) * 2.0 - 1.0;
    let g = grid(w % 48u, 8u, 1u);
    let x = g.x; let xw = x - 0.42;
    let up = max(cos(b.ph), 0.0) * b.g;
    let a1 = mix(0.08, 0.1 + 0.55 * sin(b.ph), b.g);
    let a2 = a1 + mix(0.14, 0.45 * sin(b.ph - 1.0) - 0.5 * up, b.g);
    let xi = min(x, 0.42); let xo = max(xw, 0.0) * (1.0 - 0.3 * up);
    let ang = mix(a1, a2, smoothstep(0.32, 0.52, x));
    let le = 0.2 - 0.43 * sqrt(xw * xw + 0.004) - 0.6 * xo * up - 0.5 * xo * (1.0 - b.g);      // in a stoop the hands sweep back
    let ch = 0.3 * (1.0 - 0.4 * x) * sqrt(1.0 - pow(x, 8.0));
    let che = max(ch, 1.3 * px);
    l = vec3f(side * (0.04 + cos(a1) * xi + cos(a2) * xo), 0.02 + sin(a1) * xi + sin(a2) * xo, le - 0.5 * ch + (0.5 - g.y) * che);
    nl = vec3f(-side * sin(ang), cos(ang), 0.0);
    uv = vec2f(x, g.y); cov = ch / che;
  } else {
    part = 2u;
    let g = grid(vi - 384u, 1u, 1u);
    let x = g.x * 2.0 - 1.0;
    let hw = mix(Rb * 0.8, 0.11, g.y);
    let hwe = max(hw, 0.65 * px);
    l = vec3f(x * hwe, 0.0, -0.5 * Lb - g.y * 0.46);
    uv = vec2f(x, g.y); cov = hw / hwe;
  }
  var o: BOut;
  o.wp = b.fr.p + toWorld(b.fr, l) * b.S;
  o.n = toWorld(b.fr, nl);
  o.uv = uv; o.lit = vec3f(sunVis(b.fr.p), cov, nl.y); o.id = vec2u(part, u32(sw));
  o.pos = select(G.viewProj * vec4f(o.wp, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), h.par.x <= 0.0);
  return o;
}

// The kite's feathers, for when it comes close (the meadow's bird is drawn to be seen far off, and here it fills the sky):
// rows of coverts with pale fringes, the flight feathers one by one, a streaked breast and head, the vanes of the tail.
// The outline and the light are fsBird's; far away, where the pixels cannot carry the feathers, so are the colours.
@fragment fn fsKite(in: BOut) -> Cov {
  let part = in.id.x;
  let x = in.uv.x; let c = in.uv.y;
  let fing = abs(sin(c * 14.1)) + 0.3 - 1.1 * smoothstep(0.7, 1.0, x);
  let fork = 0.72 + 0.28 * abs(x) - c;
  let wx = fwidth(x); let wc = fwidth(c);                              // (before the discard: derivatives want uniform control flow)
  let alpha = in.lit.y * select(1.0, saturate(fing / max(fwidth(fing), 1e-5) + 0.5), part == 1u)
            * select(1.0, saturate(fork / max(fwidth(fork), 1e-5) + 0.5), part == 2u);
  if (alpha < 0.02) { discard; }
  let V = normalize(G.camPos.xyz - in.wp);
  var n = normalize(in.n);
  var under = in.lit.z < 0.0;
  if (part != 0u) { under = dot(n, V) < 0.0; n = select(n, -n, under); }
  var alb = select(vec3f(0.07, 0.045, 0.03), vec3f(0.09, 0.045, 0.022), under);
  var thin = 0.0;
  if (part == 1u) {
    let near = saturate(1.6 - 80.0 * wx);
    // the coverts: seven rows of small feathers, each row half a feather beside the last, dark at the root and pale at the fringe
    let r = c * 16.0;
    let sc = abs(fract(x * 38.0 + 0.5 * floor(r)) - 0.5) * 2.0;
    let fringe = smoothstep(0.3, 1.0, fract(r) + 0.5 * sc * sc - 0.2);
    let covert = mix(vec3f(0.035, 0.02, 0.012), select(vec3f(0.2, 0.1, 0.045), vec3f(0.24, 0.1, 0.04), under), fringe);
    // the flight feathers behind them: each overlaps the next, so each has a dark front edge; barred below
    let fx = fract(x * 26.0);
    let bars = select(1.0, 0.75 + 0.5 * smoothstep(-0.3, 0.3, sin(c * 46.0 + 2.0 * fx)), under);
    let quill = select(vec3f(0.045, 0.034, 0.028), vec3f(0.1, 0.085, 0.07), under) * ((0.45 + 0.55 * smoothstep(0.0, 0.3, fx)) * bars);
    alb = mix(alb, mix(covert, quill, aaStep(0.44, c + 0.02 * sin(x * 38.0 * TAU), 0.05)), near);
    alb = mix(alb, vec3f(0.26, 0.24, 0.2) * (0.7 + 0.3 * smoothstep(0.0, 0.3, fx)), f32(under) * aaStep(0.5, x, 0.1) * (1.0 - aaStep(0.84, x, 0.08)) * aaStep(0.25, c, 0.2));
    alb = mix(alb, vec3f(0.02) * (0.6 + 0.8 * smoothstep(0.0, 0.3, fx)), aaStep(0.84, x, 0.08));
    thin = 0.22 * c;
  }
  if (part == 2u) {
    // the tail: twelve feathers fanned from the root, rufous, dark towards the tips
    let near = saturate(1.6 - 30.0 * wx);
    let fx = fract(abs(x) * 6.0 + 0.5);
    alb = vec3f(0.17, 0.075, 0.03) * mix(1.0, (0.55 + 0.45 * smoothstep(0.0, 0.35, fx)) * (1.15 - 0.5 * aaStep(0.8, c / (0.72 + 0.28 * abs(x)), 0.15)), near);
    thin = 0.25;
  }
  if (part == 0u) {
    // the body: rufous and streaked dark along its length, the head pale grey and finely streaked, a dark eye and a yellow bill
    let near = saturate(1.6 - 60.0 * wc);
    let streak = smoothstep(-0.2, 0.6, sin(c * TAU * 14.0 + 2.5 * sin(x * 37.0)) * sin(x * 60.0 + 9.0 * c));
    alb = mix(alb, select(vec3f(0.1, 0.05, 0.025), vec3f(0.16, 0.07, 0.028), under) * (0.45 + 0.75 * streak), near);
    alb = mix(alb, vec3f(0.2, 0.19, 0.17) * mix(1.0, 0.6 + 0.5 * streak, near), aaStep(0.74, x, 0.06));
    alb = mix(alb, vec3f(0.3, 0.22, 0.03), aaStep(0.955, x, 0.02));
    let eye = length(vec2f((x - 0.86) * 7.0, (abs(c - 0.5) - 0.2) * 9.0));
    alb = mix(alb, vec3f(0.006), near * (1.0 - aaStep(0.28, eye, 0.1)));
  }
  let L = G.sunDir.xyz; let nl = dot(n, L);
  let sun = G.sunColor.rgb * in.lit.x;
  let col = alb * (sun * max(nl, 0.0) + ambientIrr(n)) + alb * sun * (max(-nl, 0.0) * thin);
  return cover(applyFog(col, in.wp), alpha, 0.5);
}

// A thin column of light over every sleeping butterfly, to find it by
struct SOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec3f, @location(2) foot: f32 };
// the colour of a column by day: orange for monarchs, yellow for swallowtails, white, and a red for peacocks
const KIND = array<vec3f, 5>(vec3f(1.0, 0.55, 0.14), vec3f(1.0, 0.8, 0.35), vec3f(1.0, 0.86, 0.22), vec3f(0.95, 0.95, 0.85), vec3f(1.0, 0.42, 0.36));
const SPARK_NS = 20u;
@vertex fn vsSpark(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> SOut {
  var s = SK[ii % SPARK_N];
  let k = vi % 6u;
  let c = vec2f(f32(k == 1u || k >= 4u), f32(k == 2u || k == 3u || k == 5u));
  let kind = u32(s.w * 0.5); s.w -= 2.0 * f32(kind);
  let d = distance(s.xyz, G.camPos.xyz);
  let tone = mix(KIND[min(kind, 4u)], mix(vec3f(0.55, 0.75, 1.0), KIND[min(kind, 4u)], 0.35), G.night.w);
  if (ii >= SPARK_N + SPARK_NS) {
    // home: a circle of light on the grass, 7.5 m about the ring, in 64 pieces that follow the ground
    var h: SOut;
    let m = SK[SPARK_N - 1u];
    let a = (f32(ii - SPARK_N - SPARK_NS) + c.x) * 6.2831853 / 64.0;
    let xz = m.xz + vec2f(cos(a), sin(a)) * (7.5 + (c.y - 0.5) * 1.1);
    let w = vec3f(xz.x, terrainH(xz) + 0.42, xz.y);
    h.uv = vec2f(0.0, c.y * 2.0 - 1.0); h.foot = 2.0;
    h.col = mix(vec3f(1.0, 0.8, 0.4), vec3f(0.7, 0.82, 1.0), G.night.w) * (m.w * mix(1.0, fogTransmittance(w), 0.5));
    h.pos = G.viewProj * vec4f(w, 1.0);
    return h;
  }
  if (ii >= SPARK_N) {
    // its foot: a ring of light lying on the grass, as wide as the column reaches (3.2 m from its middle). A thing of a known size
    // on the ground tells how far away it is; the column alone, drawn no thinner than a few pixels, does not.
    var f: SOut;
    let q = vec2f(c.x * 2.0 - 1.0, c.y * 2.0 - 1.0);
    let w = s.xyz + vec3f(q.x * 4.2, 0.22, q.y * 4.2);          // (wider than the ring: its glow was cut off along the edge of the square)
    f.uv = q; f.foot = 1.0;
    f.col = tone * (s.w * mix(1.0, fogTransmittance(w), 0.5));
    f.pos = select(G.viewProj * vec4f(w, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), s.w <= 0.0);
    return f;
  }
  let hs = max(0.14, 3.5 * G.misc.x * d);
  let right = normalize(cross(s.xyz - G.camPos.xyz, vec3f(0.0, 1.0, 0.0)));
  let H = 4.5 + 0.1 * d;
  let p = s.xyz + right * ((c.x * 2.0 - 1.0) * hs) + vec3f(0.0, 0.05 + c.y * H, 0.0);
  var o: SOut;
  o.uv = vec2f(c.x * 2.0 - 1.0, c.y); o.foot = 0.0;
  o.col = tone * (s.w * (0.8 + 0.3 * sin(G.camPos.w * 4.0 + f32(ii) * 2.4)) * (0.4 + 0.6 * 0.14 / hs) * mix(1.0, fogTransmittance(p), 0.5));
  o.pos = select(G.viewProj * vec4f(p, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), s.w <= 0.0 || ii >= SPARK_NS);
  return o;
}
@fragment fn fsSpark(in: SOut) -> @location(0) vec4f {
  if (in.foot > 1.5) { return vec4f(in.col * (exp(-in.uv.y * in.uv.y * 7.0) * 0.9), 0.0); }
  if (in.foot > 0.5) {
    let r = length(in.uv) * 1.2;
    let ring = exp(-(r - 0.9) * (r - 0.9) * 160.0) + 0.2 * saturate(1.0 - r / 0.9);
    return vec4f(in.col * (ring * 1.5), 0.0);
  }
  let f = saturate(1.0 - in.uv.y);          // (not pow(): at the top edge an MSAA sample lies outside, and pow of a negative number is NaN)
  let a = exp(-in.uv.x * in.uv.x * 5.0) * f * f * smoothstep(0.0, 0.04, in.uv.y);
  return vec4f(in.col * (a * 5.0), 0.0);
}

// A kite's shadow: the first you see of it. It darkens what lies under a patch on top of the grass.
struct ShOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) dark: f32 };
@vertex fn vsShade(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> ShOut {
  let h = HK[ii];
  let k = vi % 6u;
  let c = vec2f(f32(k == 1u || k >= 4u), f32(k == 2u || k == 3u || k == 5u)) * 2.0 - 1.0;
  let f = normalize(h.fwd.xz + vec2f(1e-5, 0.0)); let r = vec2f(-f.y, f.x);
  let p = h.shd.xyz + vec3f(r.x * c.x + f.x * c.y, 0.0, r.y * c.x + f.y * c.y) * h.shd.w;
  var o: ShOut;
  o.uv = c; o.dark = h.par.z * sunVis(h.shd.xyz) * (1.0 - G.night.w);
  o.pos = select(G.viewProj * vec4f(p, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), h.shd.w <= 0.0 || h.par.x <= 0.0);
  return o;
}
@fragment fn fsShade(in: ShOut) -> @location(0) vec4f {
  let wings = length(in.uv * vec2f(1.0, 3.0) + vec2f(0.0, 0.5 * abs(in.uv.x)));       // across, a little swept
  let body = length(in.uv * vec2f(4.0, 1.5));
  let a = (1.0 - smoothstep(0.5, 1.0, min(wings, body))) * in.dark;
  return vec4f(vec3f(1.0 - a), 1.0);
}

// The signs: drawn on the screen itself, at its edge when what they stand for is out of view.
struct Mark {
  a: vec4f,       // xy = where (-1..1), z = half size (of the screen's height), w = kind: 0 none, 1 home, 2 a kite, 3 a sleeper
  b: vec4f,       // x = turned (rad), y = opacity, z = 1 at the edge (it gets a tip that points on), 0 on the thing itself
};
@group(1) @binding(4) var<uniform> MK: array<Mark, 4>;
@group(1) @binding(5) var<uniform> HL: array<vec4f, 4>;          // hidden butterflies: xyz, w = brightness
struct MOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) @interpolate(flat) k: vec3f };
@vertex fn vsMark(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> MOut {
  let m = MK[ii];
  let k = vi % 6u;
  let c = vec2f(f32(k == 1u || k >= 4u), f32(k == 2u || k == 3u || k == 5u)) * 2.0 - 1.0;
  let cs = cos(m.b.x); let sn = sin(m.b.x);
  let r = vec2f(c.x * cs - c.y * sn, c.x * sn + c.y * cs);
  var o: MOut;
  o.uv = c; o.k = vec3f(m.a.w, m.b.y, m.b.z);
  o.pos = select(vec4f(m.a.xy + r * vec2f(m.a.z * G.screen.y * G.screen.z, m.a.z), 0.5, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), m.a.w <= 0.0 || m.b.y <= 0.0);
  return o;
}
@fragment fn fsMark(in: MOut) -> @location(0) vec4f {
  let p = in.uv; let kind = in.k.x; let edge = in.k.z;
  var a = 0.0; var col = vec3f(1.0);
  if (kind < 1.5) {                                   // home: the ring of light
    a = saturate((0.1 - abs(length(p) - 0.44)) * 16.0); col = vec3f(1.0, 0.72, 0.22) * 2.2;
  } else if (kind < 2.5) {                            // a kite: at the edge its wings, on the bird itself a frame around it
    let bird = saturate((0.13 - abs(p.y - 0.2 + 0.55 * abs(p.x))) * 14.0) * step(abs(p.x), 0.66);
    let frame = saturate((0.06 - abs(abs(p.x) + abs(p.y) - 0.85)) * 22.0) * step(0.3, abs(abs(p.x) - abs(p.y)));      // its four corners
    a = mix(frame, bird, edge); col = vec3f(1.0, 0.06, 0.02) * 3.2;
  } else {                                            // a sleeper: a four-pointed star
    a = saturate((0.7 - sqrt(abs(p.x)) - sqrt(abs(p.y))) * 7.0); col = vec3f(1.0, 0.93, 0.7) * 1.8;
  }
  let tip = saturate((0.17 - abs(p.x) - (p.y - 0.7) * 0.62) * 14.0) * step(0.7, p.y) * edge;
  a = max(a, tip);
  let back = saturate((0.95 - length(p)) * 3.0) * 0.5 * edge;        // a little dark behind it: the sky is bright
  return vec4f(col * (a * in.k.y), max(a, back) * in.k.y);
}

// A butterfly down in the grass: a faint glow on the grass that hides it (drawn only where something is in front)
struct HOut { @builtin(position) pos: vec4f, @location(0) uv: vec2f, @location(1) col: vec3f };
@vertex fn vsHalo(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> HOut {
  let h = HL[ii];
  let k = vi % 6u;
  let c = vec2f(f32(k == 1u || k >= 4u), f32(k == 2u || k == 3u || k == 5u)) * 2.0 - 1.0;
  let d = distance(h.xyz, G.camPos.xyz);
  let r = max(0.13, 9.0 * G.misc.x * d);
  let p = h.xyz + (G.camRight.xyz * c.x + G.camUp.xyz * c.y) * r;
  var o: HOut;
  o.uv = c; o.col = select(vec3f(1.0, 0.8, 0.4), vec3f(0.45, 0.7, 1.0), ii == 0u) * h.w;
  o.pos = select(G.viewProj * vec4f(p, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), h.w <= 0.0);
  return o;
}
@fragment fn fsHalo(in: HOut) -> @location(0) vec4f {
  let r = saturate(1.0 - length(in.uv));
  return vec4f(in.col * (r * r * 1.2), 0.0);
}
