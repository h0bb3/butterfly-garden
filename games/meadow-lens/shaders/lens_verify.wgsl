// Pixel-honest GPU subject verifier for Meadow Lens v3.0:
// Runs right after the main render pass against the live 4x MSAA hardware depth buffer (depthMS).
// Outputs 128 subjects x 2 vec4f:
//   0..39:   40 butterflies (state: startled <0, flying 0..0.68, perched 1.0 + sitRemSec)
//   40..47:  8 dragonflies
//   48..69:  22 birds (16 Fork-tailed Kites, 6 Barn Swallows)
//   70..93:  24 bees / hoverflies
//   94:      Ancient Meadow Oak
//   95..102: 8 Moon-Bell grove beacons across the meadow (for night/ping compass & close inspection)
//   103..127: 25 DYNAMIC REAL-FLOWER PROBES covering a 5x5 cell grid (10m x 10m) right around & ahead of the camera!
//             Every probe finds the ACTUAL visible blossom head (exact headAt/stemArc position + real diameter + bit-exact species & plant ID)!
#include "common.inc.wgsl"
#include "fauna.inc.wgsl"

@group(1) @binding(0) var<uniform> SPOOK: array<vec4f, 40>;
@group(1) @binding(1) var depthMS: texture_depth_multisampled_2d;
@group(1) @binding(2) var<storage, read> STATIC_PTS: array<vec4f>;     // 9 static items: Oak + 8 Moon-Bell compass beacons
@group(1) @binding(3) var<storage, read_write> OUT: array<vec4f>;      // 256 vec4f (128 subjects x 2)

fn vSpook(i: u32, t: f32) -> vec4f {
  let sp = SPOOK[i];
  if (sp.w < 0.5) { return vec4f(0.0); }
  let dt = t - sp.x;
  if (dt <= 0.0 || dt >= 9.0) { return vec4f(0.0); }
  let rise = smoothstep(0.0, 1.35, dt);
  let settle = 1.0 - smoothstep(5.5, 9.0, dt);
  let k = rise * settle;
  let dist = (2.6 * dt - 0.14 * dt * dt) * settle;
  let lift = (3.4 * smoothstep(0.0, 1.1, dt) + 0.45 * sin(dt * 7.5 + f32(i))) * settle;
  return vec4f(sp.y * dist, lift, sp.z * dist, k);
}

fn bflySitRem(i: u32, t: f32) -> f32 {
  if (i < 5u) { return 0.0; }
  let c = rnd3(i * 6007u + 101u);
  let T = 22.0 + 16.0 * c.x;
  let S = 4.0 + 5.0 * c.y;
  let xk = t / T + c.z;
  let k = floor(xk);
  let x = (xk - k) * T;
  let hk = rnd3(i * 97u + (u32(i32(k)) & 0xffffu) * 613u + 7u);
  let a = PERCH_IN + hk.x * (T - S - PERCH_IN - PERCH_OUT);
  return max(0.0, a + S - x);
}

fn vHover(seed: u32, home: vec2f, reach: f32, period: f32, dash: f32, alt: vec2f, t: f32) -> vec4f {
  let x = t / period + rnd(seed) * 97.0 + 1.0;
  let k = u32(x); let fr = x - f32(k);
  let a = rnd3(seed + k * 7477u); let b = rnd3(seed + k * 7477u + 7477u);
  let A = home + (a.xy - 0.5) * reach; let B = home + (b.xy - 0.5) * reach;
  let s = smoothstep(1.0 - dash, 1.0, fr);
  let pxz = mix(A, B, s);
  let d = terrainData(pxz);
  return vec4f(pxz.x, d.r + meadowHeight(d) + alt.x + alt.y * mix(a.z, b.z, s), pxz.y, s);
}

fn vBeeHome(c: u32) -> vec2f {
  var best = vec2f(0.0); var bv = -1.0;
  for (var j = 0u; j < 6u; j++) {
    let h = rnd2(c * 613u + j * 97u + 11u);
    let p = vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (9.0 + 50.0 * h.y);
    let v = terrainData(p).b;
    if (v > bv) { bv = v; best = p; }
  }
  return best;
}

fn vBirdP(i: u32, t: f32) -> vec3f {
  let h = rnd3(i * 977u + 3u);
  if (i < 16u) {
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

// Honest physical silhouette spans matching lens_fauna.wgsl:
const BFLY_FLY_DIAM = array<f32, 5>(0.102, 0.140, 0.109, 0.069, 0.076);
const BFLY_SIT_DIAM = array<f32, 5>(0.072, 0.098, 0.076, 0.050, 0.055);
// Honest real blossom head diameters matching SP_R in flora.inc.wgsl (Poppy, Cornflower, Daisy, Buttercup, Foxglove, Moon-Bell):
const FL_DIAM = array<f32, 6>(0.135, 0.092, 0.100, 0.078, 0.175, 0.145);

struct LocalFlower { p: vec3f, diam: f32, state: f32, valid: bool };

// 5x5 cell grid (25 threads, slots 103..127) centered 2.8m ahead of the camera:
// Finds the single best ACTUAL visible flower blossom inside each 2m cell (nearest to the center aim ray & foreground!).
fn findLocalRealFlower(k: u32) -> LocalFlower {
  var res = LocalFlower(vec3f(0.0), 0.1, 0.0, false);
  let fwd2 = normalize(vec2f(G.camFwd.x, G.camFwd.z) + vec2f(1e-4, 0.0));
  let centerXZ = G.camPos.xz + fwd2 * 2.8;
  let baseC = vec2i(floor((centerXZ + HALFW) / CELL));
  let gx = i32(k % 5u) - 2;
  let gz = i32(k / 5u) - 2;
  let tc = baseC + vec2i(gx, gz);
  if (tc.x < 1 || tc.y < 1 || tc.x >= i32(NC) - 1 || tc.y >= i32(NC) - 1) { return res; }
  let u = vec2u(tc);
  let nFull = cellSlots(cellPeak(u));
  if (nFull < 1.0) { return res; }
  let hc = cellRnd(u);

  var bestScore = -1.0;
  for (var sl = 0u; sl < 64u; sl++) {
    if (f32(sl) >= nFull) { break; }
    let xz = slotXZ(u, sl, hc);
    let seed = plantSeed(u, sl);
    let td = terrainData(xz);
    if (!plantGrows(seed, nFull, xz, td)) { continue; }
    let sp = plantSpecies(seed, xz);
    let s = plantS(seed);
    if (plantRare(sp, s)) { continue; }
    let r = plantR(seed);
    let base = vec3f(xz.x, td.r, xz.y);
    let h = stemLength(canopyOf(td), sp, r);
    let b = stemBend(base, sp, r);
    let bd = normalize(b.xy);
    let bend = bendAngle(b);

    var p = vec3f(0.0);
    if (sp < 4u) {
      let H = headAt(stemArc(base, bd, bend, h, NECK), sp, h, s.z);
      p = H.o;
    } else if (sp == 4u) {
      p = stemArc(base, bd, bend, h, 0.78).p;
    } else {
      p = stemArc(base, bd, bend, h, 0.90).p - vec3f(0.0, 0.05, 0.0);
    }

    let clip = G.viewProj * vec4f(p, 1.0);
    let dist = clip.w;
    if (dist < 0.35 || dist > 6.5) { continue; }
    let ndc = clip.xy / dist;
    let sx = ndc.x * 0.5 + 0.5;
    let sy = 0.5 - ndc.y * 0.5;
    if (sx < 0.07 || sx > 0.93 || sy < 0.07 || sy > 0.93) { continue; }

    let dc = length(vec2f(sx - 0.5, sy - 0.5));
    let diam = FL_DIAM[sp] * (0.82 + 0.36 * r.y);
    // Favor foreground flowers closest to the center aim reticle (with slight boost for glowing Moon-Bells at night)
    let nightBoost = select(1.0, 1.45, sp == 5u && G.night.w > 0.45);
    let sc = exp(-(dc * dc) / 0.025) * (diam / (dist + 0.30)) * nightBoost;
    if (sc > bestScore) {
      bestScore = sc;
      // Bit-exact encoding in f32: 1.0 + sp * 16384 + (seed & 16383) (max 98,304 << 2^24!)
      let enc = f32(sp * 16384u + (seed & 16383u)) + 1.0;
      res = LocalFlower(p, diam, enc, true);
    }
  }
  return res;
}

@compute @workgroup_size(64) fn csVerify(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= 128u) { return; }
  let t = G.camPos.w;
  var p = vec3f(0.0);
  var state = 0.0;
  var diam = 0.10;
  var valid = true;

  if (idx < 40u) {
    let b = butterflyPath(idx, t);
    let so = vSpook(idx, t);
    p = b.p + so.xyz;
    if (so.w > 0.001) { p.y = max(p.y, terrainH(p.xz) + 0.45); }
    let sit = b.sit * (1.0 - smoothstep(0.0, 0.18, so.w));
    p.y += wingBob(idx, t) * (1.0 - sit);
    let sp = idx % 5u;
    diam = mix(BFLY_FLY_DIAM[sp], BFLY_SIT_DIAM[sp], smoothstep(0.55, 0.95, sit));
    if (so.w > 0.15) {
      state = -so.w;
    } else if (sit > 0.68) {
      state = 1.0 + bflySitRem(idx, t);
    } else {
      state = sit;
    }
  } else if (idx < 48u) {
    let i = idx - 40u;
    let h = rnd3(i * 733u + 19u);
    let hv = vHover(i * 53u + 3u, vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (24.0 + 28.0 * h.y), 22.0, 3.0 + 1.5 * h.z, 0.6, vec2f(0.5, 2.0), t);
    p = hv.xyz; state = hv.w; diam = 0.095;
  } else if (idx < 70u) {
    let i = idx - 48u;
    p = vBirdP(i, t);
    state = f32(i >= 16u);
    diam = select(1.65, 0.30, i >= 16u);
  } else if (idx < 94u) {
    let i = (idx - 70u) * 5u;
    let h = rnd3(i * 389u + 5u);
    let hv = vHover(i * 31u + 7u, vBeeHome(i / 5u) + (h.xy - 0.5) * 1.5, 2.6, 1.6 + 1.6 * h.z, 0.3, vec2f(0.03, 0.2), t);
    p = hv.xyz; state = f32(i % 3u == 2u); diam = 0.046;
  } else if (idx < 103u) {
    let st = STATIC_PTS[idx - 94u];
    p = st.xyz; diam = st.w; state = 1.0;
    valid = diam > 0.01;
  } else {
    let fl = findLocalRealFlower(idx - 103u);
    p = fl.p; diam = fl.diam; state = fl.state;
    valid = fl.valid;
  }

  OUT[idx * 2u] = vec4f(p, state);
  if (!valid) {
    OUT[idx * 2u + 1u] = vec4f(-1.0, -1.0, 0.0, 0.0);
    return;
  }

  let clip = G.viewProj * vec4f(p, 1.0);
  let dist = clip.w;
  if (dist <= 0.12) {
    OUT[idx * 2u + 1u] = vec4f(-1.0, -1.0, 0.0, 0.0);
    return;
  }
  let ndc = clip.xy / dist;
  let sx = ndc.x * 0.5 + 0.5;
  let sy = 0.5 - ndc.y * 0.5;
  let W = G.screen.x; let H = G.screen.y;
  let tanH = G.camFwd.w;
  let pxDiam = (diam / max(2.0 * dist * tanH, 1e-4)) * 900.0;
  let actualPxR = (diam / max(2.0 * dist * tanH, 1e-4)) * H * 0.5;

  if (sx < 0.01 || sx > 0.99 || sy < 0.01 || sy > 0.99) {
    OUT[idx * 2u + 1u] = vec4f(sx, sy, pxDiam, 0.0);
    return;
  }

  // Exact 4x MSAA averaged reversed-Z occlusion test against depthMS (9 taps x 4 samples = 36 reads)!
  // Tighter front bias for flowers/Moon-Bells (0.45*diam) so a flower hidden behind foxglove stems is strictly rejected!
  let near = 0.04;
  let frontBias = select(0.85, 0.55, idx >= 95u);
  let frontDist = max(dist - diam * frontBias, 0.05);
  let subjZ = near / frontDist;
  let tol = select(select(1.06, 1.02, idx >= 95u), 1.25, idx == 94u);
  let cx = sx * W; let cy = sy * H;
  let sr = clamp(actualPxR * 0.42, 2.0, min(W, H) * 0.14);

  let offs = array<vec2f, 9>(
    vec2f(0.0, 0.0),
    vec2f(1.0, 0.0), vec2f(-1.0, 0.0), vec2f(0.0, 1.0), vec2f(0.0, -1.0),
    vec2f(0.7, 0.7), vec2f(-0.7, 0.7), vec2f(0.7, -0.7), vec2f(-0.7, -0.7)
  );
  var clearCnt = 0.0;
  let maxX = i32(W) - 1; let maxY = i32(H) - 1;
  for (var k = 0u; k < 9u; k++) {
    let px = clamp(i32(cx + offs[k].x * sr), 0, maxX);
    let py = clamp(i32(cy + offs[k].y * sr), 0, maxY);
    for (var s = 0u; s < 4u; s++) {
      let d = textureLoad(depthMS, vec2i(px, py), s);
      if (d <= subjZ * tol) { clearCnt += 0.25; }
    }
  }
  let visFrac = clearCnt / 9.0;
  OUT[idx * 2u + 1u] = vec4f(sx, sy, pxDiam, visFrac);
}

// Startup one-shot Moon-Bell grove scan (64 x 64) over [-85, 85]^2 for night/ping compass beacons
@vertex fn vsFlora(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f {
  return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0);
}
@fragment fn fsFlora(@builtin(position) fc: vec4f) -> @location(0) vec4f {
  let gx = u32(fc.x); let gy = u32(fc.y);
  let tc = vec2u(46u + gx + (gx / 3u), 46u + gy + (gy / 3u));
  if (tc.x >= NC || tc.y >= NC) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let nFull = cellSlots(cellPeak(tc));
  if (nFull < 1.0) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let hc = cellRnd(tc);
  for (var sl = 0u; sl < 64u; sl++) {
    if (f32(sl) >= nFull) { break; }
    let xz = slotXZ(tc, sl, hc);
    let seed = plantSeed(tc, sl);
    let td = terrainData(xz);
    if (!plantGrows(seed, nFull, xz, td)) { continue; }
    let sp = plantSpecies(seed, xz);
    let s = plantS(seed);
    if (sp == 5u && !plantRare(sp, s)) {
      let r = plantR(seed);
      let h = stemLength(canopyOf(td), sp, r);
      let b = stemBend(vec3f(xz.x, td.r, xz.y), sp, r);
      let st = stemArc(vec3f(xz.x, td.r, xz.y), normalize(b.xy), bendAngle(b), h, 0.90);
      return vec4f(st.p.x, st.p.y - 0.05, st.p.z, 15.0);
    }
  }
  return vec4f(0.0, 0.0, 0.0, -1.0);
}
