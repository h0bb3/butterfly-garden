// The butterflies the game moves itself: the player's and whatever follows it. They are the meadow's butterflies
// (fauna.wgsl: the same wings, bodies and painting), but each one's pose comes from a uniform that the game fills.
#include "fauna.wgsl"

const GAME_N = 128u;
struct GameB {
  pos: vec4f,     // xyz, w = wing phase (rad)
  fwd: vec4f,     // xyz = the body's heading (unit), w = bank (rad, positive = leaning right)
  par: vec4f,     // x = wing beat 0..1, y = species, z = size (x the species' own), w = wings held 0..1 ...
  ext: vec4f,     // x = ... at this angle (rad), y = pixels added to the smallest size it is drawn at, zw free
};
@group(1) @binding(1) var<uniform> GB: array<GameB, GAME_N>;

fn gameB(i: u32) -> Bf {
  let u = GB[i];
  let sp = u32(u.par.y);
  let L = WSIZE[sp] * u.par.z;
  var p = u.pos.xyz;
  p.y -= stroke(u.pos.w) * 0.16 * L * u.par.x;                          // the body bobs against the wing stroke
  let k = max(1.0, (2.4 + u.ext.y) * G.misc.x * distance(p, G.camPos.xyz) / L);      // never smaller than a few pixels; those at home (ext.y) than a fleck
  // (magnified so, the meadow's butterflies are thinned to keep their weight in the picture; those at home stay whole: they are there to be seen)
  return Bf(frame(p, u.fwd.xyz, u.fwd.w), L * k, mix(pow(k, -0.7), 1.0, 0.85 * saturate(u.ext.y * 0.14)), u.pos.w, u.par.x, sp, u.par.w, u.ext.x);
}

@vertex fn vsGWing(@builtin(vertex_index) vi: u32, @builtin(instance_index) ii: u32) -> WOut {
  let i = ii >> 1u; let side = f32(ii & 1u) * 2.0 - 1.0;
  let b = gameB(i);
  let g = grid(vi, 5u, 4u);
  let q = vec2f(g.x * 0.96, mix(select(-0.72, -0.98, b.sp == 2u), 0.7, g.y));
  let p = wingP(b, q, side);
  var o: WOut;
  o.wp = p;
  o.t = wingP(b, q + vec2f(0.02, 0.0), side) - p;
  o.n = side * cross(o.t, wingP(b, q + vec2f(0.0, 0.02), side) - p);
  // those at home are lit as in full sun, and a little more, also in the oak's shade
  o.q = q; o.lit = vec3f(mix(sunVis(b.fr.p), 1.7, saturate(GB[i].ext.y * 0.14)), b.k, side); o.id = vec2u(b.sp, i);
  o.pos = G.viewProj * vec4f(p, 1.0);
  return o;
}

// Instances: 0 .. GAME_N-1 bodies, then two antennae per butterfly; + 1024 for the fur halo (as vsTube).
@vertex fn vsGTube(@builtin(vertex_index) vi: u32, @builtin(instance_index) inst: u32) -> TOut {
  let ii = inst & 1023u; let halo = inst >> 10u;
  var kind = 3u; let side = f32(ii & 1u) * 2.0 - 1.0; var nx = 4u; var ny = 8u; var rmax = 0.0035; var fur = 0.0;
  let b = gameB(select(ii, (ii - GAME_N) >> 1u, ii >= GAME_N));
  let fr = b.fr; let S = b.L; var cov = b.k; let vr = b.sp;
  if (ii < GAME_N) { kind = 0u; rmax = 0.068; nx = 10u; ny = 16u; fur = 0.02; }
  let g = grid(vi, nx, ny);
  let c0 = spine(kind, side, g.y); let ca = spine(kind, side, max(g.y - 0.01, 0.0)); let cb = spine(kind, side, min(g.y + 0.01, 1.0));     // (inside 0..1: the antenna's club is a pow, and below 0 that has no value)
  let T = normalize(cb.xyz - ca.xyz);
  let B1 = normalize(cross(T, vec3f(1.0, 0.0, 0.0)));
  let B2 = cross(B1, T);
  let ring = B1 * cos(g.x * TAU) + B2 * sin(g.x * TAU);
  let px = G.misc.x * distance(fr.p, G.camPos.xyz);
  let fat = max(1.0, 0.6 * px / (rmax * S));
  if (halo == 1u) { cov *= saturate(fur * S / px - 0.5); }
  var o: TOut;
  if (kind == 0u) { fur *= smoothstep(0.42, 0.5, g.y); }
  o.wp = fr.p + toWorld(fr, c0.xyz + ring * (c0.w * fat + f32(halo) * fur * smoothstep(0.0, 0.15, c0.w / rmax))) * S;
  o.n = toWorld(fr, ring - T * ((cb.w - ca.w) / distance(cb.xyz, ca.xyz)));
  o.uv = g.yx; o.lit = vec2f(sunVis(fr.p), cov / fat); o.id = vec3u(kind, vr, halo);
  o.pos = select(G.viewProj * vec4f(o.wp, 1.0), vec4f(2.0, 2.0, 2.0, 1.0), halo == 1u && cov < 0.02);
  return o;
}
