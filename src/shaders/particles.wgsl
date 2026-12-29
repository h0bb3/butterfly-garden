// SENSE PARTICLES: what a butterfly smells, made visible, plus drifting pollen and seeds.
// One storage buffer, simulated in place by a compute pass and drawn as instanced screen-space capsules.
//   scent       threads of scent streaming downwind from flower clumps, each with a sheath of loose sparkling motes:
//               a near cascade of fine braided threads around the viewer, a far cascade of long thick ones over the
//               whole meadow
//   pheromones  a double helix shed by every butterfly
//   the oak     slow green-gold streamers and motes sinking out of the crown
//   pollen, seeds   sunlit dust and dandelion seeds around the viewer (always on)
// Scent threads and pheromone strands are rings of particles emitted at a steady rate, so neighbours in the buffer
// are neighbours in space and each instance draws the ribbon segment to the next particle; everything else is a
// streak sprite. Ages are analytic (fract(time / life + phase)). A particle whose life wrapped, whose source tile
// moved or whose clock jumped is re-seeded at its source and integrated forward to its age, so the system is in
// steady state from the first frame and after any camera cut. No CPU work, no uniforms of its own.
#include "common.inc.wgsl"
#include "fauna.inc.wgsl"

struct Particle { pos: vec3f, u: f32, vel: vec3f, key: u32 };   // u = age / life; key = layer specific, 0 = never simulated
@group(1) @binding(0) var<storage, read_write> PS: array<Particle>;
@group(1) @binding(1) var<storage, read> PR: array<Particle>;

// ---- layers, as index ranges of the buffer (particles.js: N = I_END) ----
const KA = 192u; const EA = 684u;          // near scent: particles per thread, threads (three per flower clump)
const KM = 128u;                           // loose motes per near thread
const KB = 64u; const EB = 2048u;          // far scent (two threads per clump)
const KP = 256u; const KQ = 128u;          // pheromone: particles per strand (two strands per butterfly), loose sparkles
const I_Q = KA * EA;                       // motes
const I_F = I_Q + KM * EA;                 // far threads
const I_P = I_F + KB * EB;                 // pheromones
const I_PQ = I_P + KP * 2u * BUTTERFLY_N;  // pheromone sparkles
const I_O = I_PQ + KQ * BUTTERFLY_N;       // oak
const KO = 128u; const EO = 64u;           // oak: particles per streamer, streamers
const I_OQ = I_O + KO * EO;                // oak motes
const I_M = I_OQ + 4096u;                  // pollen
const I_S = I_M + 16384u;                  // seeds
const I_END = I_S + 384u;
// scent sources live on world-anchored tiles that wrap around a point ahead of the camera: tile size, look-ahead (m)
const LA = 56.0; const DA = 10.0;
const LB = 220.0; const DB = 45.0;

// ================================================================ simulation
// Curl of the noise3 rgb potential: a divergence-free swirl field (raw magnitude ~0.1).
fn curl(q: vec3f) -> vec3f {
  let e = 1.0 / 48.0;
  let a = textureSampleLevel(noise3Tex, sampRepeat, q, 0.0).rgb;
  let x = textureSampleLevel(noise3Tex, sampRepeat, q + vec3f(e, 0.0, 0.0), 0.0).rgb - a;
  let y = textureSampleLevel(noise3Tex, sampRepeat, q + vec3f(0.0, e, 0.0), 0.0).rgb - a;
  let z = textureSampleLevel(noise3Tex, sampRepeat, q + vec3f(0.0, 0.0, e), 0.0).rgb - a;
  return vec3f(y.z - z.y, z.x - x.z, x.y - y.x);
}
// windAt() of common.inc.wgsl as it was `back` seconds ago, minus its fine grain: the same gust fronts that bend the
// grass, but smooth enough that a thread of tracers released into it stays a clean line.
fn breeze(p: vec3f, back: f32) -> vec3f {
  let d = G.wind.xy;
  let q = p.xz - d * ((G.camPos.w - back) * G.wind.w);
  let a = textureSampleLevel(noiseTex, sampRepeat, q * 0.0062, 2.0).r;
  let n = textureSampleLevel(noiseTex, sampRepeat, q * 0.031 + vec2f(0.37, 0.11), 4.5);
  let gust = saturate(a * 1.9 - 0.45) * (0.5 + n.g);
  let hv = (d * (0.4 + 1.2 * gust) + vec2f(-d.y, d.x) * ((n.r - 0.5) * 1.6 * (0.25 + 0.6 * gust))) * G.wind.z;
  return vec3f(hv.x, (n.b - 0.55) * 0.3 * G.wind.z, hv.y);
}
// What stands in the wind: the oak's trunk (its foot at height OAK_Y) and the boulders around it (ROCKS: centre and
// radius; both prepended by JS).
// The air that meets one is turned along it, as in the potential flow about a cylinder or a sphere, which has no flow
// into the surface. Behind it nothing draws the air back together: there lies the wake. The trunk's is made here:
// slower air, eddies shed from alternate sides that travel down it (a thread drawn into it swings from side to side),
// and a finer turbulence.
// vin = the air without them, wind = the wind there without its eddies, adv = how far the shed eddies have travelled.
const WAKE_L = 11.0;      // the distance between two eddies shed from the same side of the trunk (m)
fn trunkR(hh: f32) -> f32 { return 1.45 + 0.7 * exp(-max(hh, 0.0) / 0.6); }     // with its root flare, hh above its foot
fn trunkK(hh: f32) -> f32 { return 1.0 - smoothstep(4.2, 6.0, hh); }            // it ends where the limbs leave it
// v turned along a round thing: n = the way out of it, s = (R / r)^e (1 at the surface), e = 2 for a cylinder (v and n
// level), 3 for a sphere.
fn around(v: vec3f, n: vec3f, s: f32, e: f32) -> vec3f {
  let vn = dot(v, n);
  let front = 1.0 - smoothstep(0.0, 0.6, vn / max(length(v), 1e-4));      // not in its lee
  return v + (v - e * vn * n) * (s * front / (e - 1.0));
}
fn obstacles(p: vec3f, vin: vec3f, wind: vec2f, adv: f32) -> vec3f {
  var v = vin;
  let r2 = dot(p.xz, p.xz);
  if (r2 > 3600.0) { return v; }
  let hh = p.y - OAK_Y;
  let kt = trunkK(hh);
  if (kt > 0.0) {
    let R = trunkR(hh); let r = sqrt(r2);
    let n = p.xz / max(r, 1e-3);
    var hv = v.xz;
    let U = length(wind);
    if (U > 1e-3) {
      let D = wind / U;
      let x = dot(p.xz, D); let y = dot(p.xz, vec2f(-D.y, D.x));          // down the wake, across it
      let b = 0.9 * R + 0.14 * x;                                         // its half width
      let E = kt * smoothstep(0.3 * R, 2.0 * R, x) * exp(-x / 24.0 - y * y / (b * b));
      if (E > 0.003) {
        let ph = TAU * (x - adv) / WAKE_L;
        hv = hv * (1.0 - 0.5 * E) + (vec2f(-D.y, D.x) * cos(ph) + D * (WAKE_L * y / (PI * b * b) * sin(ph))) * (0.7 * U * E);
        let tb = curl(p / 11.0 + vec3f(0.0, adv * 0.012, 0.0)) * (4.5 * U * E);
        hv += tb.xz; v.y += 0.6 * tb.y;
      }
    }
    hv = around(vec3f(hv.x, 0.0, hv.y), vec3f(n.x, 0.0, n.y), kt * R * R / max(r2, R * R), 2.0).xz + n * (max(R - r, 0.0) * 3.0 * kt);
    v = vec3f(hv.x, v.y, hv.y);
  }
  if (r2 < 400.0) {
    for (var k = 0; k < ROCKN; k++) {
      let c = ROCKS[k];
      let d = p - c.xyz; let dd = dot(d, d);
      if (dd < 9.0 * c.w * c.w) {
        let r = sqrt(dd); let n = d / max(r, 1e-3);
        v = around(v, n, pow(c.w / max(r, c.w), 3.0), 3.0) + n * (max(c.w - r, 0.0) * 3.0);
      }
    }
  }
  return v;
}
// No step ends inside the trunk or a boulder (a thread catching up on its history takes long steps).
fn clearOf(pin: vec3f) -> vec3f {
  var p = pin;
  let r2 = dot(p.xz, p.xz);
  if (r2 > 400.0) { return p; }
  let hh = p.y - OAK_Y;
  let R = (trunkR(hh) - 0.25) * trunkK(hh);
  if (r2 < R * R) { let k = R / max(sqrt(r2), 1e-3); p = vec3f(p.x * k, p.y, p.z * k); }
  for (var k = 0; k < ROCKN; k++) {
    let c = ROCKS[k];
    let d = p - c.xyz; let dd = dot(d, d); let R = 0.92 * c.w;
    if (dd < R * R) { p = c.xyz + d * (R / max(sqrt(dd), 1e-3)); }
  }
  return p;
}
// Air velocity at p, `back` seconds ago (xyz), and how hard it blows there as a fraction of the mean wind (w: about
// 0.4 in a lull, 1.6 and more in a gust). It is the wind scaled by wf, which does not come from quite the same side
// everywhere (over a hundred metres or so it veers, slowly), plus eddies of two sizes as strong as the gusts, and all
// of it turned aside by what stands in it. The eddies drift far slower than the air, so a thread released into them
// traces a smooth, slowly waving streamline.
fn air(p: vec3f, back: f32, wf: f32, big: f32, small: f32) -> vec4f {
  var w = breeze(p, back);
  let t = G.camPos.w - back;
  let q = p - vec3f(G.wind.x, 0.0, G.wind.y) * (G.wind.z * 0.1 * t);
  let va = (textureSampleLevel(noiseTex, sampRepeat, q.xz / 380.0 + vec2f(0.21, 0.63 + t * 0.0015), 2.0).r - 0.5) * 2.2;
  let cv = cos(va); let sv = sin(va);
  w = vec3f(w.x * cv - w.z * sv, w.y, w.x * sv + w.z * cv);
  let g = length(w.xz) / max(G.wind.z, 0.01);
  // what the air carries barely drifts in a lull (there the eddies have it, and it curls) and is swept along in a gust
  w *= wf * (0.45 + 0.4 * g);
  var v = w + curl(q / 28.0 + vec3f(0.0, t * 0.006, 0.0)) * (big * g);
  if (small > 0.0) { v += curl(q / 6.5 + vec3f(0.3, t * 0.02, 0.7)) * (small * g); }
  return vec4f(obstacles(p, v, w.xz, 0.26 * G.wind.z * t), g);
}
// Slow cells of rising (1) and sinking (0) air, some tens of metres across, drifting with the eddies.
fn cells(p: vec2f, t: f32) -> f32 {
  return textureSampleLevel(noiseTex, sampRepeat, (p - G.wind.xy * (G.wind.z * 0.1 * t)) / 320.0 + vec2f(0.77 + t * 0.003, 0.13), 2.0).g;
}
// Length of the next integration step when `back` seconds remain: a plain frame step, or, while catching up, a step
// to the next line of a fixed time grid (so neighbours on a thread integrate the same history and stay in line).
fn stepLen(back: f32, grid: f32) -> f32 {
  let ta = G.camPos.w - back;
  return min(back, max((floor(ta / grid) + 1.0) * grid - ta, 0.02));
}
// True when the stored age fraction `was` does not lead to `u` by one time step (first frame, time jump) or the
// life just wrapped.
fn reborn(u: f32, was: f32, T: f32) -> bool {
  var du = u - was;
  if (du < 0.0) { du += 1.0; }
  return u < was || abs(du - G.camRight.w / T) > 0.05 / T;
}

struct Thread { far: bool, mote: bool, e: u32, b: u32, k: u32, K: u32, T: f32, ph: f32, g: vec2f, base: vec2f, L: f32, D: f32 };
fn thread(i: u32) -> Thread {
  var th: Thread;
  th.far = i >= I_F;
  th.mote = i >= I_Q && !th.far;
  th.K = select(select(KA, KM, th.mote), KB, th.far);
  let j = i - select(select(0u, I_Q, th.mote), I_F, th.far);
  th.k = j % th.K;
  th.e = j / th.K + select(0u, 8192u, th.far);
  th.b = th.e / select(3u, 2u, th.far);
  th.L = select(LA, LB, th.far);
  th.D = select(DA, DB, th.far);
  let h = rnd2(th.b * 2u + 77u);
  th.g = floor((G.camPos.xz + G.camFwd.xz * th.D) / th.L - h + 0.5);
  th.base = (h + th.g) * th.L;
  th.T = select(13.0, 22.0, th.far) * (0.85 + 0.3 * rnd(th.b + 9001u));
  th.ph = (f32(th.k) + rnd(th.e * 3u + select(5u, 6u, th.mote))) / f32(th.K);
  return th;
}

fn scent(i: u32, pin: Particle) -> Particle {
  var p = pin;
  let th = thread(i);
  let code = (u32(i32(th.g.x) + 512) << 10u) | u32(i32(th.g.y) + 512);
  let u = fract(G.camPos.w / th.T + th.ph);
  var back = G.camRight.w; var grid = 1e9; var q = p.pos; var key = p.key;
  if ((key & 0xfffffu) != code || reborn(u, p.u, th.T)) {
    // find flowers near the tile point (all particles of a clump agree), then catch up `age` seconds of drift
    var o = th.base; var m = terrainData(o).b;
    for (var c = 1u; c < 8u && m < 0.5; c++) {
      let o2 = th.base + (rnd2(th.b * 8u + c) - 0.5) * select(22.0, 48.0, th.far);
      let m2 = terrainData(o2).b;
      if (m2 > m) { o = o2; m = m2; }
    }
    o += (rnd2(th.e * 5u + 3u) - 0.5) * select(0.25, 3.0, th.far);
    let td = terrainData(o);
    // the flower head sways, so the threads of a clump leave it twisted around each other like a rope
    let a = (G.camPos.w - u * th.T) * (0.7 + rnd(th.b + 41u)) * select(1.0, 0.35, th.far) + f32(th.e) * 2.1;
    q = vec3f(o.x, td.r + meadowHeight(td) * 1.1, o.y) + vec3f(-G.wind.y * cos(a), sin(a), G.wind.x * cos(a)) * select(0.07, 0.4, th.far);
    key = code | (u32(smoothstep(0.1, 0.5, m) * 255.0) << 20u) | (speciesAt(o, rnd(th.e + 31u)) << 28u);
    back = u * th.T;
    grid = select(0.1, 0.2, th.far);
  }
  let lift = 0.15 + select(1.0, 0.8, th.far) * rnd(th.b + 3u) + 0.2 * rnd(th.e + 5u);
  var own = (rnd3(th.e * 3u + 1u) - 0.5) * 0.06;
  if (th.mote) { own += (rnd3(i * 3u + 2u) - 0.5) * 0.14; }
  var v = vec3f(0.0);
  for (var s = 0; s < 160 && back > 1e-6; s++) {
    let h = stepLen(back, grid);
    let td = terrainData(q.xz);
    let top = td.r + meadowHeight(td);
    // the air is slow in the grass and faster above it
    let A = air(q, back - 0.5 * h, mix(0.22, 0.6, saturate((q.y - top) / 4.0)), select(4.5, 4.0, th.far), select(select(0.8, 1.6, th.mote), 0.0, th.far));
    v = A.xyz + own;
    // How high the thread is drawn. Where the air rises it stands metres above the grass, elsewhere it stays low; a
    // gust presses it down and in the lull after it lifts again, so the threads heave as the gust fronts pass.
    let rise = lift * (0.2 + select(3.4, 3.8, th.far) * smoothstep(0.42, 0.7, cells(q.xz, G.camPos.w - back))) / (0.45 + A.w * A.w);
    v.y = v.y * select(1.0, 0.5, th.far) + select(0.3, 0.0, th.far) * exp(-0.5 * (u * th.T - back)) + (top + rise - q.y) * select(0.25, 0.3, th.far);
    q = clearOf(q + v * h);
    q.y = max(q.y, td.r + 0.05);
    back -= h;
  }
  p.pos = q; p.u = u; p.vel = v; p.key = key;
  return p;
}

// A butterfly's path without its wing-beat bob (see fauna.inc.wgsl), so its trail is a smooth helix.
fn flight(b: u32, t: f32) -> vec3f { return butterflyPath(b, t).p; }
fn phero(i: u32, pin: Particle) -> Particle {
  var p = pin;
  let loose = i >= I_PQ;
  let j = i - select(I_P, I_PQ, loose);
  let K = select(KP, KQ, loose);
  let b = j / select(2u * KP, KQ, loose);
  let T = 6.5;
  let u = fract(G.camPos.w / T + (f32(j % K) + rnd(b + select(71u, 72u, loose))) / f32(K));
  var back = G.camRight.w; var grid = 1e9; var q = p.pos; var v = p.vel;
  if (p.key == 0u || reborn(u, p.u, T)) {
    let tb = G.camPos.w - u * T;
    let bp = flight(b, tb);
    let bv = (bp - flight(b, tb - 0.08)) * 12.5;
    let ax = normalize(bv + vec3f(1e-3, 0.0, 0.0));
    let n1 = normalize(cross(ax, vec3f(0.0, 1.0, 0.0)) + vec3f(0.0, 0.0, 1e-3));
    let ang = tb * 6.0 + f32((j / KP) & 1u) * PI + rnd(b) * TAU;
    var out = n1 * cos(ang) + cross(ax, n1) * sin(ang);
    if (loose) { out = rnd3(i * 3u + 2u) * 2.4 - 1.2; }
    q = bp + out * 0.05;
    v = bv * 0.3 + out * 0.13;
    back = u * T;
    grid = 0.1;
  }
  for (var s = 0; s < 160 && back > 1e-6; s++) {
    let h = stepLen(back, grid);
    let td = terrainData(q.xz);
    let a = air(q, back - 0.5 * h, mix(0.26, 0.5, saturate((q.y - td.r - meadowHeight(td)) / 2.0)), 1.6, 0.5).xyz;
    v = mix(a, v, exp(-2.5 * h));       // shed with the butterfly's momentum, then taken by the air
    q = clearOf(q + v * h);
    q.y = max(q.y, td.r + 0.05);
    back -= h;
  }
  p.pos = q; p.u = u; p.vel = v; p.key = 1u;
  return p;
}

fn oak(i: u32, pin: Particle) -> Particle {
  var p = pin;
  let loose = i >= I_OQ;
  let e = (i - I_O) / KO;                      // streamer (a ring of particles, like a scent thread)
  let T = 16.0 * (0.8 + 0.4 * rnd(select(e + 77u, i, loose)));
  let x = G.camPos.w / T + select((f32((i - I_O) % KO) + rnd(e + 3u)) / f32(KO), rnd(i * 7u + 3u), loose);
  let u = fract(x);
  var back = G.camRight.w; var grid = 1e9; var q = p.pos;
  if (p.key == 0u || reborn(u, p.u, T)) {
    // streamers hang from fixed points of the crown, motes fall from a new one every life
    let r = rnd3(select(e * 31u + 5u, i * 5u + u32(floor(x)) * 7919u, loose));
    let a = r.x * TAU; let y = r.y * 2.0 - 1.0;
    q = vec3f(0.0, terrainH(vec2f(0.0)) + 13.0, 0.0) + vec3f(cos(a) * sqrt(1.0 - y * y) * 14.0, y * 5.0, sin(a) * sqrt(1.0 - y * y) * 14.0) * pow(r.z, 0.33);
    back = u * T;
    grid = select(0.1, 0.8, loose);
  }
  var v = vec3f(0.0);
  for (var s = 0; s < 200 && back > 1e-6; s++) {
    let h = stepLen(back, grid);
    v = air(q, back - 0.5 * h, 0.3, 2.0, 0.8).xyz;
    v.y -= 0.32;
    q = clearOf(q + v * h);
    back -= h;
  }
  let hg = q.y - terrainH(q.xz);
  p.pos = q; p.u = u; p.vel = v;
  p.key = bitcast<u32>(1.0 + smoothstep(0.1, 0.9, hg) * (0.3 + shadowGroundH(q, hg) * cloudShadow(q)));
  return p;
}

// pollen and seeds: no life cycle, just a box of air that follows the camera and wraps
// (pollen fills the first metres above the ground under the camera, seeds float at any height around it)
fn boxHalf(i: u32) -> vec3f { return select(vec3f(8.0, 2.2, 8.0), vec3f(26.0, 9.0, 26.0), i >= I_S); }
fn boxMid(i: u32) -> vec3f {
  return vec3f(G.camPos.x, select(terrainH(G.camPos.xz) + 2.2, G.camPos.y + 4.0, i >= I_S), G.camPos.z);
}
fn drift(i: u32, pin: Particle) -> Particle {
  var p = pin;
  let half = boxHalf(i); let c = boxMid(i);
  if (p.key == 0u) { p.pos = c + (rnd3(i) * 2.0 - 1.0) * half; }
  let h = p.pos.y - terrainH(p.pos.xz);
  var v = air(p.pos, 0.0, select(mix(0.12, 0.5, saturate(h / 4.0)), mix(0.2, 1.0, saturate(h / 6.0)), i >= I_S), 1.6, 1.0).xyz;
  v.y -= select(0.03, 0.14, i >= I_S);
  p.pos = clearOf(p.pos + v * G.camRight.w);
  let r = (p.pos - c) / (2.0 * half);
  p.pos = c + (r - floor(r + 0.5)) * 2.0 * half;
  p.vel = v;
  p.key = bitcast<u32>(1.0 + shadowGroundH(p.pos, h) * cloudShadow(p.pos));
  return p;
}

@compute @workgroup_size(64) fn cs(@builtin(global_invocation_id) id: vec3u) {
  let i = id.x;
  if (i >= I_END) { return; }
  let p = PS[i];
  if (i < I_P) { PS[i] = scent(i, p); }
  else if (i < I_O) { PS[i] = phero(i, p); }
  else if (i < I_M) { PS[i] = oak(i, p); }
  else { PS[i] = drift(i, p); }
}

// ================================================================ rendering
struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) @interpolate(linear) uv: vec3f,   // x = pixels along the segment from A, y = -1..1 across, z = quad width / core width
  @location(1) col: vec4f,                       // premultiplied radiance, opacity (0 = purely additive)
  @location(2) @interpolate(flat) seg: vec4f,    // x = length px, yz = quad half-width px at A and B, w = 0 ribbon, 1 sprite, 2 seed
  @location(3) @interpolate(flat) mote: vec2f,   // sparkle gain at A and B (seeds: x = tilt)
};

// One end of a scent ribbon: x = intensity, y = radius (m), z = sparkle. The thread twists, and breaks up into wisps
// as it ages (the patterns are tied to the particles, so they travel with the flow).
fn scentEnd(i: u32, k: u32, P: Particle, th: Thread, se: f32) -> vec3f {
  let u = P.u; let x = f32(k) * select(1.0, 2.5, th.far);
  let v = P.pos - G.camPos.xyz;
  let dist = length(v);
  // near threads hand over to far ones with distance; where the view grazes their layer the far ones pile up, so
  // there they are spread into broad faint bands
  let graze = select(1.0, 4.0 - 3.0 * smoothstep(0.01, 0.06, abs(v.y) / dist), th.far);
  let lod = select(1.0 - smoothstep(24.0, 46.0, dist), smoothstep(14.0, 40.0, dist), th.far) / graze;
  let n = 0.5 + 0.5 * sin(x * 0.31 + se * 40.0) * sin(x * 0.113 + se * 17.0) + mix(0.15, 0.5, u) * sin(x * 0.87 + se * 71.0);
  let a = mix(-0.2, 0.65, u);
  let wide = 0.3 + 1.4 * pow(0.5 + 0.5 * sin(x * 0.19 + se * 9.0), 1.5);
  let h = rnd(i * 13u + 7u);
  return vec3f(smoothstep(0.0, 0.03, u) * pow(1.0 - u, 1.5) * smoothstep(a - 0.2, a + 0.2, n) * (0.6 + 0.6 * n) * lod * pow(wide, -0.6),
               select(mix(0.004, 0.008, u), mix(0.03, 0.06, sqrt(u)), th.far) * wide * graze,
               10.0 * pow(h, 12.0) * (0.6 + 0.4 * sin(G.camPos.w * (1.5 + 3.0 * h) + h * 400.0)));
}
// Where a ribbon is drawn at particle k of its ring (b = the ring's first particle): the average of five neighbours.
// The eddies fold a thread into corners that its straight segments would show.
fn ribbonPos(b: u32, k: u32, K: u32, reach: f32) -> vec3f {
  let p = PR[b + k]; let y1 = PR[b + (k + K - 1u) % K]; let y2 = PR[b + (k + K - 2u) % K];
  let o1 = PR[b + (k + 1u) % K]; let o2 = PR[b + (k + 2u) % K];
  if (y2.u > p.u || o2.u < p.u || distance(y2.pos, o2.pos) > 4.0 * reach) { return p.pos; }     // (the ring's seam, a torn thread)
  return (6.0 * p.pos + 4.0 * (y1.pos + o1.pos) + y2.pos + o2.pos) / 16.0;
}
// Threads pressed against the trunk would wind it in glowing bands, and threads on the ground run through the roots: they fade there.
fn offBark(p: vec3f) -> f32 {
  let r2 = dot(p.xz, p.xz);
  if (r2 > 36.0) { return 1.0; }
  let hh = p.y - OAK_Y;
  return mix(1.0, smoothstep(0.1, 1.2, sqrt(r2) - trunkR(hh) + 0.25), trunkK(hh)) * mix(smoothstep(0.1, 0.6, p.y - terrainH(p.xz)), 1.0, smoothstep(16.0, 36.0, r2));
}
fn px(c: vec4f) -> vec2f { return c.xy / c.w * 0.5 * G.screen.xy; }

@vertex fn vs(@builtin(instance_index) i: u32, @builtin(vertex_index) vi: u32) -> VOut {
  var o: VOut;
  o.pos = vec4f(0.0, 0.0, 0.0, 1.0);          // culled: all four corners coincide
  let A = PR[i];
  if (A.key == 0u || (i < I_M && G.misc.z == 0.0)) { return o; }     // (the senses are off)
  let t = G.camPos.w;
  let h = rnd3(i * 7u + 3u);
  let tw = 0.6 + 0.4 * sin(t * (2.0 + 4.0 * h.z) + h.x * 40.0);
  let dist = distance(A.pos, G.camPos.xyz);
  var pa = A.pos; var pb = A.pos;
  var ca = vec4f(0.0); var cb = vec4f(0.0);
  var ra = 0.01; var rb = 0.01; var ma = 0.0; var mb = 0.0;
  var kind = 1.0; var tail = 0.0; var near = 0.1; var glow = 2.0;
  var reach = 1.0;                             // ribbons: the length of a segment (m) past which it thins out to nothing
  if (i < I_P) {                               // ---- scent
    let th = thread(i);
    let r = (th.base - G.camPos.xz - G.camFwd.xz * th.D) * (2.0 / th.L);
    let f = (1.0 - smoothstep(0.1, 0.8, dot(r * r, r * r))) * f32((A.key >> 20u) & 255u) / 255.0 * (0.35 + 0.65 * rnd(th.e + 17u)) * G.misc.z;
    var col = pow(scentColor((A.key >> 28u) & 7u), vec3f(1.5));
    col *= f * 0.6 / (0.2 + luma(col));              // deeper hues, evened out so that no species outshines the rest
    if (th.mote) {                             // loose motes around the thread
      ra = 0.003 + 0.005 * h.y;
      tail = 0.03;
      ca = vec4f(col * (5.0 * smoothstep(0.0, 0.05, A.u) * pow(1.0 - A.u, 1.2) * (1.0 - smoothstep(24.0, 46.0, dist)) * tw * (0.3 + h.x)), 0.0);
    } else {                                   // ribbon: this particle -> the next older one on its thread
      let k = (th.k + 1u) % th.K;
      let j = i - th.k + k;
      let B = PR[j];
      if (B.u < A.u) { return o; }
      reach = select(0.5, 1.3, th.far);
      pa = ribbonPos(i - th.k, th.k, th.K, reach); pb = ribbonPos(i - th.k, k, th.K, reach);
      kind = 0.0;
      let se = rnd(th.e + 23u);
      let ea = scentEnd(i, th.k, A, th, se); let eb = scentEnd(j, k, B, th, se);
      let c4 = vec4f(col * select(2.0, 1.5, th.far), 0.35 * f);
      glow = select(2.0, 0.0, th.far);
      ca = c4 * ea.x; cb = c4 * eb.x;
      ra = ea.y; rb = eb.y; ma = ea.z; mb = eb.z;
    }
  } else if (i < I_O) {                        // ---- pheromones
    let col = mix(vec3f(1.0, 0.1, 0.55), vec3f(0.45, 0.2, 1.0), select(f32(((i - I_P) / KP) & 1u), h.x, i >= I_PQ)) * (G.misc.z * (1.0 - 0.6 * smoothstep(25.0, 90.0, dist)));
    if (i >= I_PQ) {                           // loose sparkles
      ra = 0.003 + 0.003 * h.y;
      tail = 0.02;
      ca = vec4f(col * (5.0 * smoothstep(0.0, 0.03, A.u) * pow(1.0 - A.u, 1.5) * tw), 0.0);
    } else {                                   // helix ribbon, pulsing along its length
      let k = (i - I_P) % KP;
      let j = i - k + (k + 1u) % KP;
      let B = PR[j];
      if (B.u < A.u) { return o; }
      reach = 0.7;
      pa = ribbonPos(i - k, k, KP, reach); pb = ribbonPos(i - k, (k + 1u) % KP, KP, reach);
      kind = 0.0;
      let hb = rnd3(j * 7u + 3u);
      ca = vec4f(col * (1.6 * smoothstep(0.015, 0.09, A.u) * pow(1.0 - A.u, 1.7) * (0.3 + 0.7 * pow(0.5 + 0.5 * sin(f32(k) * 0.4 + f32(i / KP)), 2.0))), 0.0);
      cb = vec4f(col * (1.6 * smoothstep(0.015, 0.09, B.u) * pow(1.0 - B.u, 1.7) * (0.3 + 0.7 * pow(0.5 + 0.5 * sin(f32(k + 1u) * 0.4 + f32(i / KP)), 2.0))), 0.0);
      ra = mix(0.004, 0.016, A.u); rb = mix(0.004, 0.016, B.u);
      ma = (2.0 + 14.0 * pow(h.y, 4.0)) * tw;
      mb = (2.0 + 14.0 * pow(hb.y, 4.0)) * (0.6 + 0.4 * sin(t * (2.0 + 4.0 * hb.z) + hb.x * 40.0));
    }
  } else {
    let light = bitcast<f32>(A.key) - 1.0;
    if (i < I_M) {                             // ---- oak: brighter where the sun reaches through the crown
      let col = mix(vec3f(0.5, 1.0, 0.22), vec3f(1.0, 0.8, 0.25), rnd((i - I_O) / KO + select(0u, i, i >= I_OQ))) * G.misc.z;
      if (i < I_OQ) {                          // streamers
        let k = (i - I_O) % KO;
        let j = i - k + (k + 1u) % KO;
        let B = PR[j];
        if (B.u < A.u) { return o; }
        pa = ribbonPos(i - k, k, KO, reach); pb = ribbonPos(i - k, (k + 1u) % KO, KO, reach);
        kind = 0.0;
        ca = vec4f(col * (0.7 * light * smoothstep(0.0, 0.05, A.u) * pow(1.0 - A.u, 1.2)), 0.0);
        cb = vec4f(col * (0.7 * (bitcast<f32>(B.key) - 1.0) * smoothstep(0.0, 0.05, B.u) * pow(1.0 - B.u, 1.2)), 0.0);
        ra = mix(0.006, 0.025, A.u); rb = mix(0.006, 0.025, B.u);
      } else {                                 // motes
        ra = 0.01 + 0.012 * h.y;
        tail = 0.06;
        ca = vec4f(col * (1.5 * light * smoothstep(0.0, 0.1, A.u) * (1.0 - smoothstep(0.75, 1.0, A.u)) * tw * tw), 0.0);
      }
    } else {                                   // ---- pollen, seeds
      let r = abs(A.pos - boxMid(i)) / boxHalf(i);
      let f = 1.0 - smoothstep(0.6, 0.97, max(r.x, max(r.y, r.z)));
      let mu = max(dot(A.pos - G.camPos.xyz, G.sunDir.xyz) / dist, 0.0);   // 1 = looking into the sun
      let sun = G.sunColor.rgb * (light * (0.1 + 0.3 * mu * mu + 3.0 * pow(mu, 16.0)));
      glow = 0.0;
      if (i < I_S) {
        ra = 0.0012 + 0.0014 * h.y;
        tail = 0.005;
        near = 0.3;
        ca = vec4f((sun + ambientIrr(vec3f(0.0, 1.0, 0.0)) * 0.03 + uvGlow(0.1)) * (f * tw), 0.0);      // (pollen glows in ultraviolet)
      } else {
        kind = 2.0;
        ra = 0.024;
        ca = vec4f(G.sunColor.rgb * (light * (0.3 + 0.25 * mu * mu + 1.2 * pow(mu, 8.0))) + ambientIrr(vec3f(0.0, 1.0, 0.0)) * 0.8, 0.7) * (f * (0.35 + 0.65 * smoothstep(8.0, 3.0, dist)));
        ma = 0.5 * sin(t * 0.8 + h.x * 40.0) + clamp(dot(A.vel, G.camRight.xyz) * 0.3, -0.6, 0.6);
      }
    }
  }
  if (kind > 0.5) { pa -= A.vel * tail; pb += A.vel * tail; rb = ra; cb = ca; }
  // project both ends; cores narrower than ~1.5 px are widened and dimmed instead, big ones get a soft halo
  let a4 = G.viewProj * vec4f(pa, 1.0); let b4 = G.viewProj * vec4f(pb, 1.0);
  if (min(a4.w, b4.w) < 0.08) { return o; }
  let sa = px(a4);
  var d = px(b4) - sa;
  let l0 = length(d);
  d = select(vec2f(1.0, 0.0), d / l0, l0 > 1e-3);
  let ha0 = ra / (a4.w * G.misc.x); let hb0 = rb / (b4.w * G.misc.x);
  let ha = max(ha0, 1.4); let hb = max(hb0, 1.4);
  var ga = ha0 / ha * fogTransmittance(pa) * smoothstep(near, 3.5 * near + 0.1, a4.w);
  var gb = hb0 / hb * fogTransmittance(pb) * smoothstep(near, 3.5 * near + 0.1, b4.w);
  if (kind > 0.5) { ga *= (ha0 + 0.5 * l0) / (ha + 0.5 * l0); gb = ga; }
  else { ga *= 1.0 - 0.75 * smoothstep(2.5, 14.0, ha0); gb *= 1.0 - 0.75 * smoothstep(2.5, 14.0, hb0); }   // ribbons right at the eye thin to a veil
  // (a thread caught on the trunk or torn apart by an eddy is drawn out thin: it fades instead of spanning the gap)
  if (kind < 0.5) { let whole = 1.0 - smoothstep(reach, 2.0 * reach, distance(pa, pb)); ga *= whole * offBark(pa); gb *= whole * offBark(pb); }
  ca *= ga; cb *= gb;
  if (max(max(ca.r, max(ca.g, ca.b)), max(cb.r, max(cb.g, cb.b))) < 2e-4) { return o; }
  let wa = 1.0 + glow * smoothstep(0.2, 1.4, ha0); let wb = 1.0 + glow * smoothstep(0.2, 1.4, hb0);
  let e = f32(vi & 1u); let s = f32(vi >> 1u) * 2.0 - 1.0;
  let c4 = mix(a4, b4, e);
  let P = mix(sa - d * (ha * wa), sa + d * (l0 + hb * wb), e) + vec2f(-d.y, d.x) * (s * mix(ha * wa, hb * wb, e));
  o.pos = vec4f(P * 2.0 * G.screen.zw * c4.w, c4.z, c4.w);
  o.uv = vec3f(mix(-ha * wa, l0 + hb * wb, e), s, mix(wa, wb, e));
  o.col = mix(ca, cb, e);
  o.seg = vec4f(l0, ha * wa, hb * wb, kind);
  o.mote = vec2f(ma * smoothstep(1.6, 4.0, ha0), mb * smoothstep(1.6, 4.0, hb0));
  return o;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let y = in.uv.y; let L = in.seg.x; let w = in.uv.z;
  var k: f32;
  if (in.seg.w < 0.5) {
    // ribbon segment: the box [A, B] smoothed along its length, so consecutive segments add up to a seamless line;
    // a sharp core with sparkles at the particles, inside a faint halo
    let za = in.uv.x / in.seg.y; let zb = (in.uv.x - L) / in.seg.z;
    let c = saturate(1.0 - y * y * w * w);
    let ma = saturate(1.0 - 2.0 * w * w * (za * za + y * y)); let mb = saturate(1.0 - 2.0 * w * w * (zb * zb + y * y));
    let g = 1.0 - y * y;
    k = (smoothstep(-1.0, 1.0, za) - smoothstep(-1.0, 1.0, zb)) * (c * c * (1.0 + in.mote.x * ma * ma + in.mote.y * mb * mb) + 0.1 * (w - 1.0) * g * g * g);
  } else {
    let x = (2.0 * in.uv.x - L) / (2.0 * in.seg.y + L);
    let r2 = x * x + y * y;
    if (r2 >= 1.0) { discard; }
    let c = saturate(1.0 - r2 * w * w); let g = 1.0 - r2;
    k = c * c + 0.1 * (w - 1.0) * g * g * g;
    if (in.seg.w > 1.5) {
      // dandelion seed: a parachute of hairs on a stalk, the seed hanging below; hairs thinner than a pixel are
      // widened and dimmed, so a distant seed melts into a soft tuft
      let cs = cos(in.mote.x); let sn = sin(in.mote.x);
      let s = vec2f(cs * x - sn * y, sn * x + cs * y);
      let q = (s - vec2f(0.0, 0.15)) / 0.8;
      let r = length(q);
      let a = atan2(q.x, q.y);
      let lw = max(0.012, 0.7 / in.seg.y);
      let thin = min(1.0, 0.03 / lw);
      let n = a * (12.0 / PI) + 0.5;
      let len = 0.74 + 0.26 * sin(floor(n) * 2.4);
      let d = (fract(n) - 0.5) * (PI / 12.0) * r * 0.8 / lw;
      let hair = (exp(-d * d) * thin * smoothstep(0.02, 0.12, r) * smoothstep(len, len - 0.08, r) + 0.12 * saturate(1.0 - r * r)) * smoothstep(1.9, 1.5, abs(a));
      let stalk = exp(-s.x * s.x / (lw * lw)) * thin * step(s.y, 0.15) * smoothstep(-0.85, -0.75, s.y);
      let body = smoothstep(1.0, 0.5, s.x * s.x / 0.002 + (s.y + 0.8) * (s.y + 0.8) / 0.012);
      k = saturate(hair + stalk + exp(-r * r * 60.0) + body);
      return in.col * vec4f(vec3f(k * (1.0 - 0.7 * body)), k);
    }
  }
  return in.col * k;
}
