// Shared, purely analytic creature paths (requires common.inc.wgsl).
// The fauna module draws the butterflies here; the particle module sheds pheromone trails from the same positions.
#include "flora.inc.wgsl"
const BUTTERFLY_N = 40u;
const PERCH_IN = 2.4;      // seconds from leaving the wandering flight to standing on the flower
const PERCH_OUT = 1.6;     // ... and from the flower back into it

// The wandering flight of butterfly i (h = its randoms) on its own clock tw: xz = position, y = height above the
// ground. Erratic, fluttering wander around a home patch; a few circle the oak, on a wavering ring about its trunk
// (never through it), now one way round and now the other.
fn wanderAt(i: u32, h: vec3f, tw: f32) -> vec3f {
  var home = vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (9.0 + 58.0 * sqrt(h.y));
  var reach = 4.5 + 6.5 * h.z;
  if (i < 5u) { home = vec2f(cos(h.x * TAU), sin(h.x * TAU)) * 3.0; reach = 7.0 + 2.0 * h.z; }
  let tt = tw * (0.22 + 0.2 * h.z) + h.x * 100.0;
  var p = home + vec2f(sin(tt * 0.63 + h.x * 9.0) + 0.6 * sin(tt * 1.37 + h.y * 7.0),
                       cos(tt * 0.51 + h.y * 5.0) + 0.6 * sin(tt * 1.13 + h.x * 3.0)) * reach;
  if (i < 5u) {
    let a = h.x * TAU + (0.45 * tt + 1.3 * sin(tt * 0.37 + h.y * 7.0) + 0.5 * sin(tt * 0.83 + h.x * 9.0)) * select(-1.0, 1.0, h.y > 0.5);
    p = vec2f(cos(a), sin(a)) * (2.6 + reach * (0.5 + 0.34 * sin(tt * 0.51 + h.y * 5.0) + 0.16 * sin(tt * 1.13 + h.x * 3.0)));
  }
  p += vec2f(sin(tt * 5.3 + h.z * 11.0), cos(tt * 4.7 + h.x * 13.0)) * 0.4;
  var lift = 0.9 + 0.55 * sin(tt * 0.9 + h.y * 17.0) + 0.3 * sin(tt * 2.3 + h.x * 5.0) + select(0.0, 1.2 + sin(tt * 0.4), i < 5u);     // (under the oak's limbs)
  if (dot(p, p) < 256.0) { lift = max(lift, 2.1 * (1.0 - smoothstep(0.0, 0.4, terrainData(p).g))); }     // over the boulders: no grass grows there
  return vec3f(p.x, max(lift, 0.35), p.y);
}

// Where butterfly i is at time t, without its wing-beat bob.
// Now and then it lands on a flower. Time is cut into cycles; in each, the wandering flight slows to a stop
// (its clock tw runs slower, then stands still), the butterfly goes to the nearest flower it can stand on (perchTex),
// sits there, and flies back to where the flight stopped while that picks up speed again. All of it is a function
// of t alone, so a trail can ask where the butterfly was. Where no such flower is near, it hovers instead; the few
// around the oak stay in the air.
struct BPath { p: vec3f, sit: f32, hd: vec2f };     // position, landed 0..1, heading while landed (unit, xz)
fn butterflyPath(i: u32, t: f32) -> BPath {
  let h = rnd3(i * 7919u + 13u);
  if (i < 5u) {
    let w = wanderAt(i, h, t);
    return BPath(vec3f(w.x, terrainH(w.xz) + w.y, w.z), 0.0, vec2f(1.0, 0.0));
  }
  let c = rnd3(i * 6007u + 101u);
  let T = 22.0 + 16.0 * c.x;                                  // a cycle (s) ...
  let S = 4.0 + 5.0 * c.y;                                    // ... of which it sits this long
  let C = T - S - 0.5 * (PERCH_IN + PERCH_OUT);               // ... and the wandering clock advances this much
  let xk = t / T + c.z;
  let k = floor(xk);
  let x = (xk - k) * T;                                       // time into the cycle
  let hk = rnd3(i * 97u + (u32(i32(k)) & 0xffffu) * 613u + 7u);
  let a = PERCH_IN + hk.x * (T - S - PERCH_IN - PERCH_OUT);   // when it lands
  let y = clamp(x - (a - PERCH_IN), 0.0, PERCH_IN);
  let z = clamp(x - a - S, 0.0, PERCH_OUT);
  let tw = k * C + min(x, a - PERCH_IN) + (y - y * y / (2.0 * PERCH_IN)) + z * z / (2.0 * PERCH_OUT) + max(x - a - S - PERCH_OUT, 0.0);
  let wn = wanderAt(i, h, tw);
  var o = BPath(vec3f(wn.x, terrainH(wn.xz) + wn.y, wn.z), 0.0, vec2f(1.0, 0.0));
  let ps = y / PERCH_IN - z / PERCH_OUT;                      // how far the flight has stopped, 0..1
  if (ps <= 0.0) { return o; }
  let w = smoothstep(0.0, 1.0, ps);
  o.p += vec3f(sin(t * 1.9 + c.x * 20.0), 0.25 * sin(t * 2.7 + c.z * 20.0), cos(t * 1.4 + c.y * 20.0)) * (0.35 * w);    // hovering
  let stop = wanderAt(i, h, k * C + a - 0.5 * PERCH_IN).xz;   // where the flight stands still
  let tc = vec2i(floor((stop + HALFW) / CELL));
  if (tc.x < 0 || tc.y < 0 || tc.x >= i32(NC) || tc.y >= i32(NC)) { return o; }
  let m = textureLoad(perchTex, tc, 0);
  if (m.r > 0.99) { return o; }
  let top = perchTop(vec2u(tc + vec2i(m.gb * 255.0 + 0.5) - PERCH_REACH), u32(m.r * 255.0 + 0.5));
  // it stands a little off the middle of the head (should two choose the same flower, they are not in one place),
  // and comes down on it from above
  let stand = top.xyz + vec3f(cos(h.y * TAU), 0.0, sin(h.y * TAU)) * (0.3 * top.w);
  o.p = mix(o.p, stand, w) + vec3f(0.0, 1.1 * w * (1.0 - w), 0.0);
  o.sit = w;
  o.hd = vec2f(cos(hk.y * TAU), sin(hk.y * TAU));
  return o;
}
fn wingBob(i: u32, t: f32) -> f32 { return 0.06 * sin(t * 21.0 + rnd3(i * 7919u + 13u).x * 40.0); }
// World position of butterfly i at time t.
fn butterflyPos(i: u32, t: f32) -> vec3f {
  let b = butterflyPath(i, t);
  return b.p + vec3f(0.0, wingBob(i, t) * (1.0 - b.sit), 0.0);
}
