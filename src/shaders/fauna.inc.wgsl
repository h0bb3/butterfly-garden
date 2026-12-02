// Shared, purely analytic creature paths (requires common.inc.wgsl).
// The fauna module draws the butterflies here; the particle module sheds pheromone trails from the same positions.
const BUTTERFLY_N = 40u;

// World position of butterfly i at time t. Erratic, fluttering wander around a home patch; a few circle the oak.
fn butterflyPos(i: u32, t: f32) -> vec3f {
  let h = rnd3(i * 7919u + 13u);
  var home = vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (9.0 + 58.0 * sqrt(h.y));
  var reach = 4.5 + 6.5 * h.z;
  if (i < 5u) { home = vec2f(cos(h.x * TAU), sin(h.x * TAU)) * 3.0; reach = 7.0 + 2.0 * h.z; }
  let tt = t * (0.22 + 0.2 * h.z) + h.x * 100.0;
  var p = home + vec2f(sin(tt * 0.63 + h.x * 9.0) + 0.6 * sin(tt * 1.37 + h.y * 7.0),
                       cos(tt * 0.51 + h.y * 5.0) + 0.6 * sin(tt * 1.13 + h.x * 3.0)) * reach;
  p += vec2f(sin(tt * 5.3 + h.z * 11.0), cos(tt * 4.7 + h.x * 13.0)) * 0.4;
  let lift = 0.9 + 0.55 * sin(tt * 0.9 + h.y * 17.0) + 0.3 * sin(tt * 2.3 + h.x * 5.0) + select(0.0, 2.5 + 2.0 * sin(tt * 0.4), i < 5u);
  let y = terrainH(p) + max(lift, 0.35) + 0.06 * sin(t * 21.0 + h.x * 40.0);
  return vec3f(p.x, y, p.y);
}
// Velocity by central difference (m/s).
fn butterflyVel(i: u32, t: f32) -> vec3f { return (butterflyPos(i, t + 0.04) - butterflyPos(i, t - 0.04)) * 12.5; }
