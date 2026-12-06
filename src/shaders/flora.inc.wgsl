// Where the wildflowers stand and how their stems bend (requires common.inc.wgsl).
// Shared by the flowers module, which draws them, by the perch bake (core/perch.js) and by the butterflies, which
// land on them (fauna.inc.wgsl): one definition, so a butterfly sits exactly where the head is drawn.
const NC = 176u;            // 2 m cells per side, covering [-176, 176]^2
const CELL = 2.0;
const HALFW = 176.0;
const DMAXT = 16.0;         // plants per m2 that the 64 slots of a cell can hold
const PERCH_REACH = 2;      // the perch map names the nearest flower to land on within this many cells

// Plants per m2: drifts inside the flower mask, broken into clumps, plus sparse strays anywhere in the grass.
fn density(xz: vec2f, td: vec4f) -> f32 {
  let c = textureSampleLevel(noiseTex, sampRepeat, xz * 0.023, 0.0).b;
  let drift = 13.0 * td.b * (0.3 + smoothstep(0.35, 0.8, c)) * smoothstep(0.1, 0.3, td.g);
  return min(max(drift, 0.2 * step(0.3, td.g)), DMAXT);
}
// A cell's entry in the flowers' cell texture: sqrt(peak density / DMAXT), in 8 bits.
fn cellPeak(tc: vec2u) -> f32 {
  let o = vec2f(tc) * CELL - HALFW;
  var m = 0.0;
  for (var j = 0; j <= 8; j++) { for (var i = 0; i <= 8; i++) {
    let p = o + vec2f(f32(i), f32(j)) * (CELL / 8.0);
    m = max(m, density(p, terrainData(p)));
  } }
  return ceil(sqrt(min(m * 1.1, DMAXT) / DMAXT) * 255.0) / 255.0;
}
// How many of a cell's 64 slots can hold a plant, from its entry e.
fn cellSlots(e: f32) -> f32 { return e * e * (DMAXT * CELL * CELL); }

// ---- a plant = (cell, slot) ----
fn cellRnd(tc: vec2u) -> vec2f { return rnd2(tc.y * NC + tc.x + 77u); }
fn slotXZ(tc: vec2u, slot: u32, hc: vec2f) -> vec2f {
  return (vec2f(tc) + fract(f32(slot) * vec2f(0.7548776662, 0.5698402910) + hc)) * CELL - HALFW;
}
fn plantSeed(tc: vec2u, slot: u32) -> u32 { return pcg((tc.y * NC + tc.x) * 64u + slot); }
// Does the slot hold a plant? (nFull = cellSlots of its cell, td = terrainData at xz)
fn plantGrows(seed: u32, nFull: f32, xz: vec2f, td: vec4f) -> bool { return rnd(seed + 1u) * nFull < density(xz, td) * (CELL * CELL); }
fn plantSpecies(seed: u32, xz: vec2f) -> u32 { return speciesAt(xz, rnd(seed + 4u)); }
// plant randoms: r = (stem length, head size, lean direction, lean amount), s = (closing, twist, head tilt direction)
fn plantR(seed: u32) -> vec4f { return vec4f(rnd3(seed + 2u), rnd(seed + 3u)); }
fn plantS(seed: u32) -> vec3f { return rnd3(seed + 5u); }
// The moon-bell is the rare one: most of its plants are left out.
fn plantRare(sp: u32, s: vec3f) -> bool { return sp == 5u && s.z > 0.55; }

// per species: head unit radius (m), stem length / canopy height, bend per m/s of wind, static lean (rad), head tilt
const SP_R = array<f32, 6>(0.062, 0.036, 0.043, 0.03, 0.021, 0.026);
const SP_H = array<f32, 6>(1.12, 1.12, 1.05, 1.0, 1.45, 1.55);
const SP_FLEX = array<f32, 6>(0.11, 0.09, 0.09, 0.1, 0.035, 0.05);
const SP_LEAN = array<f32, 6>(0.3, 0.25, 0.25, 0.3, 0.1, 1.5);
const SP_TILT = array<f32, 6>(0.55, 0.3, 0.45, 0.4, 0.0, 0.0);
const NECK = 0.88;          // single heads: the last part of the stem curves into the head's axis

fn canopyOf(td: vec4f) -> f32 { return max(meadowHeight(td), 0.3); }
fn stemLength(mh: f32, sp: u32, r: vec4f) -> f32 { return mh * SP_H[sp] * (0.84 + 0.36 * r.x); }
fn headUnit(sp: u32, r: vec4f) -> f32 { return SP_R[sp] * (0.82 + 0.36 * r.y); }
// Stem bend now: static lean + wind + a little flutter. xy = bend vector (direction, angle at the tip in rad),
// z = wind speed here (m/s).
fn stemBend(base: vec3f, sp: u32, r: vec4f) -> vec3f {
  let w = windAt(base).xz;
  let la = r.z * TAU;
  let t = G.camPos.w;
  let b = vec2f(cos(la), sin(la)) * (SP_LEAN[sp] * (0.5 + 0.5 * r.w)) + w * SP_FLEX[sp]
        + vec2f(sin(t * 2.3 + r.x * 40.0), cos(t * 1.9 + r.y * 40.0)) * (0.012 * G.wind.z);
  return vec3f(b, length(w));
}
fn bendAngle(b: vec3f) -> f32 { return clamp(length(b.xy), 0.02, 1.9); }

// The stem is a circular arc of constant length h, bent by `bend` in direction bd: position and tangent at arc fraction s.
struct St { p: vec3f, t: vec3f };
fn stemArc(base: vec3f, bd: vec2f, bend: f32, h: f32, s: f32) -> St {
  let a = bend * s;
  let k = h / bend;
  let hd = vec3f(bd.x, 0.0, bd.y);
  return St(base + hd * (k * (1.0 - cos(a))) + vec3f(0.0, k * sin(a), 0.0), hd * sin(a) + vec3f(0.0, cos(a), 0.0));
}
// Head: faces partly toward the sun, partly its own way (sz), and nods with the stem. Single heads sit on a neck that
// bends from the stem (st = the stem at NECK) into the head's axis: a quadratic Bezier with control point c.
// o = head origin, A = its axis.
struct HeadAt { o: vec3f, A: vec3f, c: vec3f };
fn headAt(st: St, sp: u32, h: f32, sz: f32) -> HeadAt {
  let ta = sz * TAU;
  let tl = (normalize(G.sunDir.xz) * 0.55 + vec2f(cos(ta), sin(ta)) * 0.6) * SP_TILT[sp];
  let A = normalize(st.t + vec3f(tl.x, 0.0, tl.y));
  let hl = select(0.0, 0.5 * (1.0 - NECK) * h, SP_TILT[sp] > 0.0);
  let c = st.p + st.t * hl;
  return HeadAt(c + A * hl, A, c);
}

// ---- perches: flowers a butterfly can stand on (the single, upward heads: poppy, cornflower, daisy, buttercup) ----
// Is slot `slot` of cell tc such a plant?
fn perchable(tc: vec2u, slot: u32, nFull: f32) -> bool {
  if (f32(slot) >= nFull) { return false; }
  let xz = slotXZ(tc, slot, cellRnd(tc));
  let seed = plantSeed(tc, slot);
  if (!plantGrows(seed, nFull, xz, terrainData(xz))) { return false; }
  return plantSpecies(seed, xz) < 4u;
}
const SP_TOP = array<f32, 4>(0.33, 0.70, 0.21, 0.30);   // where the middle of such a head ends, in head units along its axis
// The top of that plant's head now (xyz) and its head unit (w). No test that the plant is there: the perch map
// (perchTex) only names plants that are.
fn perchTop(tc: vec2u, slot: u32) -> vec4f {
  let xz = slotXZ(tc, slot, cellRnd(tc));
  let seed = plantSeed(tc, slot);
  let td = terrainData(xz);
  let sp = min(plantSpecies(seed, xz), 3u);
  let r = plantR(seed);
  let base = vec3f(xz.x, td.r, xz.y);
  let h = stemLength(canopyOf(td), sp, r);
  let b = stemBend(base, sp, r);
  let H = headAt(stemArc(base, normalize(b.xy), bendAngle(b), h, NECK), sp, h, plantS(seed).z);
  let R = headUnit(sp, r);
  return vec4f(H.o + H.A * (SP_TOP[sp] * R), R);
}
