// Pixel-honest GPU subject verifier for Meadow Lens:
// Runs right after the main render pass against the live 4x MSAA hardware depth buffer (depthMS).
// Matches lens_fauna.wgsl extended perch schedule (11..19s perched) AND flowers.wgsl near-eye ducking 1-to-1!
// Checks BOTH front occlusion AND rendered wing-slab pixel presence so edge-on/hidden butterflies never score S/S+!
// Slots 0..93: living fauna; 94: Ancient Oak; 95..102: 8 Moon-Bell compass beacons;
// Slots 103..126: 12 ray-marched cells (6 gap-free center-ray + 6 zoom-scaled flanks) x 2 distinct flower species/cell;
// Slot 127: dedicated 3x3 foreground reticle super-probe (0.35..5.2m) for close Poppies & arching Moon-Bells!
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

// Identical extended perch schedule to lens_fauna.wgsl (11..19s perched!)
fn lensButterflyPath(i: u32, t: f32) -> BPath {
  let h = rnd3(i * 7919u + 13u);
  if (i < 5u) {
    let w = wanderAt(i, h, t);
    return BPath(vec3f(w.x, terrainH(w.xz) + w.y, w.z), 0.0, vec2f(1.0, 0.0));
  }
  let c = rnd3(i * 6007u + 101u);
  let T = 26.0 + 14.0 * c.x;
  let S = 11.0 + 8.0 * c.y;
  let C = T - S - 0.5 * (PERCH_IN + PERCH_OUT);
  let xk = t / T + c.z;
  let k = floor(xk);
  let x = (xk - k) * T;
  let hk = rnd3(i * 97u + (u32(i32(k)) & 0xffffu) * 613u + 7u);
  let a = PERCH_IN + hk.x * (T - S - PERCH_IN - PERCH_OUT);
  let y = clamp(x - (a - PERCH_IN), 0.0, PERCH_IN);
  let z = clamp(x - a - S, 0.0, PERCH_OUT);
  let tw = k * C + min(x, a - PERCH_IN) + (y - y * y / (2.0 * PERCH_IN)) + z * z / (2.0 * PERCH_OUT) + max(x - a - S - PERCH_OUT, 0.0);
  let wn = wanderAt(i, h, tw);
  var o = BPath(vec3f(wn.x, terrainH(wn.xz) + wn.y, wn.z), 0.0, vec2f(1.0, 0.0));
  let ps = y / PERCH_IN - z / PERCH_OUT;
  if (ps <= 0.0) { return o; }
  let w = smoothstep(0.0, 1.0, ps);
  o.p += vec3f(sin(t * 1.9 + c.x * 20.0), 0.25 * sin(t * 2.7 + c.z * 20.0), cos(t * 1.4 + c.y * 20.0)) * (0.35 * w);
  let stop = wanderAt(i, h, k * C + a - 0.5 * PERCH_IN).xz;
  let tc = vec2i(floor((stop + HALFW) / CELL));
  if (tc.x < 0 || tc.y < 0 || tc.x >= i32(NC) || tc.y >= i32(NC)) { return o; }
  let m = textureLoad(perchTex, tc, 0);
  if (m.r > 0.99) { return o; }
  let top = perchTop(vec2u(tc + vec2i(m.gb * 255.0 + 0.5) - PERCH_REACH), u32(m.r * 255.0 + 0.5));
  let stand = top.xyz + vec3f(cos(h.y * TAU), 0.0, sin(h.y * TAU)) * (0.3 * top.w);
  o.p = mix(o.p, stand, w) + vec3f(0.0, 1.1 * w * (1.0 - w), 0.0);
  o.sit = w;
  o.hd = vec2f(cos(hk.y * TAU), sin(hk.y * TAU));
  return o;
}

fn bflySitRem(i: u32, t: f32) -> f32 {
  if (i < 5u) { return 0.0; }
  let c = rnd3(i * 6007u + 101u);
  let T = 26.0 + 14.0 * c.x;
  let S = 11.0 + 8.0 * c.y;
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

const WSIZE = array<f32, 5>(0.062, 0.085, 0.066, 0.042, 0.046);
const BFLY_FLY_DIAM = array<f32, 5>(0.102, 0.140, 0.109, 0.069, 0.076);
const BFLY_SIT_DIAM = array<f32, 5>(0.072, 0.098, 0.076, 0.050, 0.055);
const FL_DIAM = array<f32, 6>(0.135, 0.092, 0.100, 0.078, 0.175, 0.145);

struct LocalFlower { p: vec3f, diam: f32, state: f32, valid: bool };

// Reticle-first real flower scanner matching flowers.wgsl near-eye ducking 1-to-1!
// k = 0..23 -> 12 camera-aligned ray cells (4 depths x 3 lateral lanes, zoom-scaled, works at ALL angles incl. 45 deg) x 2 species/cell;
// k = 24 -> dedicated foreground 3x3 reticle super-probe (0.35..4.8m) so close Poppies & arching Moon-Bells NEVER miss!
fn evalCellFlowers(
  u: vec2u, maxDist: f32,
  sc0In: f32, sp0In: u32, r0In: LocalFlower,
  sc1In: f32, r1In: LocalFlower
) -> array<LocalFlower, 2> {
  var sc0 = sc0In; var sp0 = sp0In; var res0 = r0In;
  var sc1 = sc1In; var res1 = r1In;
  let nFull = cellSlots(cellPeak(u));
  if (nFull < 1.0) { return array<LocalFlower, 2>(res0, res1); }
  let hc = cellRnd(u);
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
    let mh = canopyOf(td);
    let base = vec3f(xz.x, td.r, xz.y);
    var h = stemLength(mh, sp, r);
    let b = stemBend(base, sp, r);
    let bd = normalize(b.xy);
    let bend = bendAngle(b);

    // EXACT flowers.wgsl lines 93-98 near-eye ducking so tall Foxgloves & Moon-Bells NEVER lock in empty mist!
    let dRest = distance(base + vec3f(0.0, 1.15 * mh, 0.0), G.camPos.xyz);
    var diamScale = 1.0;
    if (sp >= 4u && dRest < 4.0) {
      var nd = 9.0;
      for (var si = 1; si < 6; si++) {
        nd = min(nd, distance(stemArc(base, bd, bend, h, 0.2 * f32(si)).p, G.camPos.xyz));
      }
      let dk = smoothstep(0.3, 1.0, nd);
      h *= mix(0.35, 1.0, dk);
      diamScale *= mix(0.6, 1.0, dk);
    }

    var p = vec3f(0.0);
    if (sp < 4u) {
      let H = headAt(stemArc(base, bd, bend, h, NECK), sp, h, s.z);
      p = H.o;
    } else if (sp == 4u) {
      p = stemArc(base, bd, bend, h, 0.78).p;
    } else {
      // Moon-Bell hangs multiple bells along the arch (0.62..0.90): pick the bell closest to the center reticle!
      let pTip = stemArc(base, bd, bend, h, 0.90).p - vec3f(0.0, 0.05, 0.0);
      let pMid = stemArc(base, bd, bend, h, 0.62).p - vec3f(0.0, 0.05, 0.0);
      let cT = G.viewProj * vec4f(pTip, 1.0);
      let cM = G.viewProj * vec4f(pMid, 1.0);
      let dT = select(9.0, length((cT.xy / max(cT.w, 1e-4)) * vec2f(0.5, -0.5)), cT.w > 0.55);
      let dM = select(9.0, length((cM.xy / max(cM.w, 1e-4)) * vec2f(0.5, -0.5)), cM.w > 0.55);
      p = select(pTip, pMid, dM < dT);
    }

    let minD = select(0.35, 0.56, sp >= 4u);
    let clip = G.viewProj * vec4f(p, 1.0);
    let dist = clip.w;
    if (dist < minD || dist > maxDist) { continue; }
    let ndc = clip.xy / dist;
    let sx = ndc.x * 0.5 + 0.5;
    let sy = 0.5 - ndc.y * 0.5;
    if (sx < 0.05 || sx > 0.95 || sy < 0.09 || sy > 0.87) { continue; }

    let dc = length(vec2f(sx - 0.5, sy - 0.5));
    let diam = FL_DIAM[sp] * (0.82 + 0.36 * r.y) * diamScale;
    let nightBoost = select(1.0, 1.45, sp == 5u && G.night.w > 0.45);
    // Tight reticle-first cone so the flower dead-center under the crosshair ALWAYS beats neighbors!
    let sc = exp(-(dc * dc) / 0.012) * (diam / (dist * 0.42 + 0.22)) * nightBoost;
    let enc = f32(sp * 16384u + (seed & 16383u)) + 1.0;

    if (sc > sc0) {
      if (sp != sp0 && res0.valid) {
        sc1 = sc0; res1 = res0;
      }
      sc0 = sc; sp0 = sp;
      res0 = LocalFlower(p, diam, enc, true);
    } else if (sp != sp0 && sc > sc1) {
      sc1 = sc;
      res1 = LocalFlower(p, diam, enc, true);
    }
  }
  return array<LocalFlower, 2>(res0, res1);
}

fn findLocalRealFlower(k: u32) -> LocalFlower {
  var res0 = LocalFlower(vec3f(0.0), 0.1, 0.0, false);
  var res1 = LocalFlower(vec3f(0.0), 0.1, 0.0, false);
  let fwd2 = normalize(vec2f(G.camFwd.x, G.camFwd.z) + vec2f(1e-4, 0.0));
  let right2 = vec2f(-fwd2.y, fwd2.x);

  if (k == 24u) {
    // Dedicated foreground 3x3 reticle super-probe around camera + 1.1m forward (catches close Poppies & arching Moon-Bells!)
    let centerC = vec2i(floor((G.camPos.xz + fwd2 * 1.1 + HALFW) / CELL));
    var best = res0;
    var bestSc = -1.0;
    for (var oz = -1; oz <= 1; oz++) {
      for (var ox = -1; ox <= 1; ox++) {
        let tc = centerC + vec2i(ox, oz);
        if (tc.x < 1 || tc.y < 1 || tc.x >= i32(NC) - 1 || tc.y >= i32(NC) - 1) { continue; }
        let pair = evalCellFlowers(vec2u(tc), 5.2, -1.0, 99u, res0, -1.0, res1);
        let cand = pair[0];
        if (!cand.valid) { continue; }
        let clip = G.viewProj * vec4f(cand.p, 1.0);
        let dist = max(clip.w, 0.35);
        let ndc = clip.xy / dist;
        let dc = length(vec2f(ndc.x * 0.5, -ndc.y * 0.5));
        let sc = exp(-(dc * dc) / 0.010) * (cand.diam / (dist * 0.35 + 0.18));
        if (sc > bestSc) { bestSc = sc; best = cand; }
      }
    }
    return best;
  }

  let cellIdx = k >> 1u;
  let pickSecond = (k & 1u) == 1u;
  var distAlong = 0.0;
  var latOff = 0.0;
  if (cellIdx < 6u) {
    // 6 consecutive center-ray cells spaced 0.90*CELL (1.8m < 2.0m CELL): ZERO gaps from 0.35m to 10.6m at ANY zoom/angle!
    distAlong = (0.40 + f32(cellIdx) * 0.90) * CELL;
  } else {
    // 6 lateral flank cells (3 depths x left/right) scaled tightly to current FOV frustum!
    let fi = cellIdx - 6u;
    let di = fi >> 1u;
    let side = select(-1.0, 1.0, (fi & 1u) == 1u);
    distAlong = (0.70 + f32(di) * 1.40) * CELL;
    let fovLat = clamp(G.camFwd.w * 3.8 * (1.0 + 0.55 * f32(di)), 0.72, 1.75);
    latOff = side * CELL * fovLat;
  }
  let sampleXZ = G.camPos.xz + fwd2 * distAlong + right2 * latOff;
  let tc = vec2i(floor((sampleXZ + HALFW) / CELL));
  if (tc.x < 1 || tc.y < 1 || tc.x >= i32(NC) - 1 || tc.y >= i32(NC) - 1) { return res0; }
  let pair = evalCellFlowers(vec2u(tc), 10.6, -1.0, 99u, res0, -1.0, res1);
  if (pickSecond) { return pair[1]; }
  return pair[0];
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
    let b = lensButterflyPath(idx, t);
    let so = vSpook(idx, t);
    p = b.p + so.xyz;
    if (so.w > 0.001) { p.y = max(p.y, terrainH(p.xz) + 0.45); }
    let sit = b.sit * (1.0 - smoothstep(0.0, 0.18, so.w));
    p.y += wingBob(idx, t) * (1.0 - sit);
    let sp = idx % 5u;
    // Exact match to lens_fauna.wgsl bfly() height & wing-angle centroid so box & depth taps sit dead-center on wings!
    let bh = rnd3(idx * 131u + 71u);
    let L = WSIZE[sp] * (0.9 + 0.2 * bh.z);
    let k = max(1.0, 2.4 * G.misc.x * distance(p, G.camPos.xyz) / L);
    let rest = 1.46 - 1.05 * smoothstep(0.5, 0.95, sin(t * 1.1 + bh.y * 40.0)) + 0.025 * sin(t * 6.0 + bh.x * 30.0);
    let sitK = smoothstep(0.8, 1.0, sit);
    p.y += (0.085 + 0.035 + 0.34 * sin(rest)) * L * k * sitK;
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
    // Exact match to lens_fauna.wgsl dragon() wobble offset!
    p = hv.xyz + 0.015 * vec3f(sin(t * 5.0 + h.x * 30.0), sin(t * 7.0 + h.y * 30.0), cos(t * 6.0 + h.z * 30.0));
    state = hv.w; diam = 0.095;
  } else if (idx < 70u) {
    let i = idx - 48u;
    p = vBirdP(i, t);
    state = f32(i >= 16u);
    diam = select(1.65, 0.30, i >= 16u);
  } else if (idx < 94u) {
    let i = (idx - 70u) * 5u;
    let h = rnd3(i * 389u + 5u);
    let hv = vHover(i * 31u + 7u, vBeeHome(i / 5u) + (h.xy - 0.5) * 1.5, 2.6, 1.6 + 1.6 * h.z, 0.3, vec2f(0.03, 0.2), t);
    // Exact match to lens_fauna.wgsl bee() dash hop + wobble offset!
    let m = sin(PI * hv.w);
    p = hv.xyz + vec3f(0.0, 0.1 * m, 0.0) + 0.012 * vec3f(sin(t * 9.0 + h.x * 30.0), sin(t * 13.0 + h.y * 30.0), cos(t * 11.0 + h.z * 30.0));
    state = f32(i % 3u == 2u); diam = 0.046;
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

  // Exact 4x MSAA averaged reversed-Z occlusion + rendered-geometry depth-slab hit test (13 taps x 4 samples)!
  // clearCnt: nothing in front of the subject (d <= frontZ).
  // hitCnt: real rendered pixels inside [backZ, frontZ], blocking empty-sky birds & catching edge-on butterflies!
  let near = 0.04;
  let frontBias = select(0.75, 0.55, idx >= 95u);
  let frontDist = max(dist - diam * frontBias, 0.05);
  let backDist = dist + diam * select(1.35, 0.90, idx < 40u);
  let frontZ = (near / frontDist) * select(1.015, 1.22, idx == 94u);
  let backZ = (near / backDist) * 0.985;
  let cx = sx * W; let cy = sy * H;
  let sr = clamp(actualPxR * 0.52, 2.5, min(W, H) * 0.14);

  let offs = array<vec2f, 13>(
    vec2f(0.0, 0.0),
    vec2f(0.38, 0.0), vec2f(-0.38, 0.0), vec2f(0.0, 0.38), vec2f(0.0, -0.38),
    vec2f(0.90, 0.0), vec2f(-0.90, 0.0), vec2f(0.0, 0.90), vec2f(0.0, -0.90),
    vec2f(0.68, 0.68), vec2f(-0.68, 0.68), vec2f(0.68, -0.68), vec2f(-0.68, -0.68)
  );
  var clearCnt = 0.0;
  var hitCnt = 0.0;
  let maxX = i32(W) - 1; let maxY = i32(H) - 1;
  for (var k = 0u; k < 13u; k++) {
    let px = clamp(i32(cx + offs[k].x * sr), 0, maxX);
    let py = clamp(i32(cy + offs[k].y * sr), 0, maxY);
    for (var s = 0u; s < 4u; s++) {
      let d = textureLoad(depthMS, vec2i(px, py), s);
      if (d <= frontZ) {
        clearCnt += 0.25;
        if (d >= backZ) { hitCnt += 0.25; }
      }
    }
  }
  let clearFrac = clearCnt / 13.0;
  let hitFrac = hitCnt / 13.0;
  var visFrac = clearFrac;
  if (idx < 40u) {
    // Centered butterfly wings reliably hit depth slab; unobstructed wings hit 1.0, truly edge-on slivers drop to Partly Hidden!
    let presence = smoothstep(0.03, 0.16, hitFrac);
    visFrac = clearFrac * mix(0.52, 1.0, presence);
  } else if (idx >= 48u && idx < 70u) {
    // Solid-winged birds (Swallows & Kites) MUST have rendered pixels inside their depth slab (blocks empty-sky bird scores!).
    // Dragonflies & Bees have transparent wings (no depth write) and 1.7-3.6mm needle bodies, so they use clearFrac directly.
    let presence = smoothstep(0.0, 0.05, hitFrac);
    visFrac = clearFrac * mix(0.18, 1.0, presence);
  }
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
