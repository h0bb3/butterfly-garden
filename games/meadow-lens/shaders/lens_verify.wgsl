// Pixel-honest GPU subject verifier for Meadow Lens:
// Runs right after the main render pass using the EXACT rendered hardware depth buffer (depthMS)
// and exact spooked creature positions at G.camPos.w!
// Outputs 128 subjects x 2 vec4f:
//   [i*2+0]: worldPos.xyz, state (butterflies: sit 0..1, startled: -1; birds: 0 kite / 1 swallow; moonbell: 1)
//   [i*2+1]: screenX (0..1), screenY (0..1), apparentPxDiam (at 900p equiv), unoccludedVisFrac (0..1)
#include "common.inc.wgsl"
#include "fauna.inc.wgsl"

@group(1) @binding(0) var<uniform> SPOOK: array<vec4f, 40>;
@group(1) @binding(1) var depthMS: texture_depth_multisampled_2d;
@group(1) @binding(2) var<storage, read> STATIC_PTS: array<vec4f>;     // 26 static items: [x, y, z, diam]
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

const BFLY_DIAM = array<f32, 5>(0.13, 0.175, 0.14, 0.092, 0.105);

// Dynamic Moon-Bell lookup in a 2 m cell right in front of the camera (threads 120..127 -> 8 nearby cells!)
fn findLocalMoonBell(slotIdx: u32) -> vec4f {
  let fwd = normalize(vec2f(G.camFwd.x, G.camFwd.z) + vec2f(1e-4, 0.0));
  let rt = vec2f(-fwd.y, fwd.x);
  // 8 offsets spanning 1.8m..8.5m ahead and -3m..+3m across
  let row = f32(slotIdx / 2u);
  let col = select(-1.0, 1.0, (slotIdx & 1u) == 1u);
  let probe = G.camPos.xz + fwd * (2.2 + row * 2.1) + rt * (col * (0.9 + row * 0.65));
  let tc = vec2i(floor((probe + HALFW) / CELL));
  if (tc.x < 1 || tc.y < 1 || tc.x >= i32(NC) - 1 || tc.y >= i32(NC) - 1) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let u = vec2u(tc);
  let nFull = cellSlots(cellPeak(u));
  if (nFull < 1.0) { return vec4f(0.0, 0.0, 0.0, -1.0); }
  let hc = cellRnd(u);
  for (var sl = 0u; sl < 64u; sl++) {
    if (f32(sl) >= nFull) { break; }
    let xz = slotXZ(u, sl, hc);
    let seed = plantSeed(u, sl);
    let td = terrainData(xz);
    if (!plantGrows(seed, nFull, xz, td)) { continue; }
    let sp = plantSpecies(seed, xz);
    let s = plantS(seed);
    if (sp == 5u && !plantRare(sp, s)) {
      let r = plantR(seed);
      let h = stemLength(canopyOf(td), sp, r);
      let b = stemBend(vec3f(xz.x, td.r, xz.y), sp, r);
      let st = stemArc(vec3f(xz.x, td.r, xz.y), normalize(b.xy), bendAngle(b), h, 0.90);
      return vec4f(st.p.x, st.p.y - 0.04, st.p.z, 1.0);
    }
  }
  return vec4f(0.0, 0.0, 0.0, -1.0);
}

@compute @workgroup_size(64) fn csVerify(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= 128u) { return; }
  let t = G.camPos.w;
  var p = vec3f(0.0);
  var state = 0.0;
  var diam = 0.14;
  var valid = true;

  if (idx < 40u) {
    let b = butterflyPath(idx, t);
    let so = vSpook(idx, t);
    p = b.p + so.xyz;
    if (so.w > 0.001) { p.y = max(p.y, terrainH(p.xz) + 0.45); }
    let sit = b.sit * (1.0 - smoothstep(0.0, 0.18, so.w));
    p.y += wingBob(idx, t) * (1.0 - sit);
    state = select(sit, -so.w, so.w > 0.15);   // negative means startled/fleeing!
    diam = BFLY_DIAM[idx % 5u];
  } else if (idx < 48u) {
    let i = idx - 40u;
    let h = rnd3(i * 733u + 19u);
    let hv = vHover(i * 53u + 3u, vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (24.0 + 28.0 * h.y), 22.0, 3.0 + 1.5 * h.z, 0.6, vec2f(0.5, 2.0), t);
    p = hv.xyz; state = hv.w; diam = 0.13;
  } else if (idx < 70u) {
    let i = idx - 48u;
    p = vBirdP(i, t);
    state = f32(i >= 16u);
    diam = select(2.1, 0.34, i >= 16u);
  } else if (idx < 94u) {
    let i = (idx - 70u) * 5u;
    let h = rnd3(i * 389u + 5u);
    let hv = vHover(i * 31u + 7u, vBeeHome(i / 5u) + (h.xy - 0.5) * 1.5, 2.6, 1.6 + 1.6 * h.z, 0.3, vec2f(0.03, 0.2), t);
    p = hv.xyz; state = f32(i % 3u == 2u); diam = 0.055;
  } else if (idx < 120u) {
    let st = STATIC_PTS[idx - 94u];
    p = st.xyz; diam = st.w; state = 1.0;
    valid = diam > 0.01;
  } else {
    let mb = findLocalMoonBell(idx - 120u);
    p = mb.xyz; diam = 0.26; state = 1.0;
    valid = mb.w > 0.5;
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
  // Apparent diameter normalized to 900px vertical resolution (consistent across 720p/900p/1440p!)
  let pxDiam = (diam / max(2.0 * dist * tanH, 1e-4)) * 900.0;
  let actualPxR = (diam / max(2.0 * dist * tanH, 1e-4)) * H * 0.5;

  if (sx < 0.01 || sx > 0.99 || sy < 0.01 || sy > 0.99) {
    OUT[idx * 2u + 1u] = vec4f(sx, sy, pxDiam, 0.0);
    return;
  }

  // Exact hardware reversed-Z occlusion test against depthMS (9 taps across the subject's screen footprint)!
  // Reversed-Z: ndc.z = near / dist (near = 0.04). Closer surfaces have LARGER depth.
  // A sample is unoccluded if hardware depth <= frontSurfaceZ (meaning nothing stands in front of the subject).
  let near = 0.04;
  let frontDist = max(dist - diam * 0.95, 0.06);
  let subjZ = near / frontDist;
  let tol = select(1.08, 1.25, idx == 94u); // slightly generous for the giant Oak canopy's own outer leaves
  let cx = sx * W; let cy = sy * H;
  let sr = clamp(actualPxR * 0.45, 2.0, min(W, H) * 0.14);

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
    let d = textureLoad(depthMS, vec2i(px, py), 0);
    if (d <= subjZ * tol) { clearCnt += 1.0; }
  }
  let visFrac = clearCnt / 9.0;
  OUT[idx * 2u + 1u] = vec4f(sx, sy, pxDiam, visFrac);
}

// Startup one-shot flora scan (64 x 64) over [-85, 85]^2 using exact cellPeak(tc)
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
      return vec4f(st.p.x, st.p.y - 0.04, st.p.z, 15.0);
    }
  }
  let center = (vec2f(tc) + 0.5) * CELL - HALFW;
  let ctd = terrainData(center);
  let dens = density(center, ctd);
  if (dens > 7.5) {
    let sp = speciesAt(center, 0.15);
    if (sp < 5u) {
      return vec4f(center.x, ctd.r + canopyOf(ctd) * 1.02, center.y, f32(sp) + min(dens / 16.0, 0.99));
    }
  }
  return vec4f(0.0, 0.0, 0.0, -1.0);
}
