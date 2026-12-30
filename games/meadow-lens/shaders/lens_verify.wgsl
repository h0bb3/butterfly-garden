// Analytical creature metadata & compass beacon compute shader for Meadow Lens:
// Visual subject identity, centroid, pixel size, and clearance come directly from the 384x240 hardware ID buffer
// (lens_fauna.wgsl + lens_flowers_id.wgsl). This lightweight shader ONLY provides:
// - Slots 0..189: world (x,y,z) & perch/spook state for all 190 fauna (for compass dots, stealth radius, perched/sitRem).
// - Slot 190: Ancient Meadow Oak screen projection & 13-tap depth visibility.
// - Slots 191..198: 8 Moon-Bell grove compass beacons + startup vsFlora/fsFlora grove scan.
#include "common.inc.wgsl"
#include "fauna.inc.wgsl"

@group(1) @binding(0) var<uniform> SPOOK: array<vec4f, 40>;
@group(1) @binding(1) var depthMS: texture_depth_multisampled_2d;
@group(1) @binding(2) var<storage, read> STATIC_PTS: array<vec4f>;     // 9 static items: Oak + 8 Moon-Bell compass beacons
@group(1) @binding(3) var<storage, read_write> OUT: array<vec4f>;      // 400 vec4f (200 metadata slots x 2)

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

@compute @workgroup_size(64) fn csVerify(@builtin(global_invocation_id) gid: vec3u) {
  let idx = gid.x;
  if (idx >= 199u) { return; }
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
    let bh = rnd3(idx * 131u + 71u);
    let L = WSIZE[sp] * (0.9 + 0.2 * bh.z);
    let k = max(1.0, 2.4 * G.misc.x * distance(p, G.camPos.xyz) / L);
    let rest = 1.46 - 1.05 * smoothstep(0.5, 0.95, sin(t * 1.1 + bh.y * 40.0)) + 0.025 * sin(t * 6.0 + bh.x * 30.0);
    p.y += (0.085 + 0.035 + 0.34 * sin(rest)) * L * k * smoothstep(0.8, 1.0, sit);
    if (so.w > 0.15) { state = -so.w; }
    else if (sit > 0.68) { state = 1.0 + bflySitRem(idx, t); }
    else { state = sit; }
  } else if (idx < 48u) {
    let i = idx - 40u;
    let h = rnd3(i * 733u + 19u);
    let hv = vHover(i * 53u + 3u, vec2f(cos(h.x * TAU), sin(h.x * TAU)) * (24.0 + 28.0 * h.y), 22.0, 3.0 + 1.5 * h.z, 0.6, vec2f(0.5, 2.0), t);
    p = hv.xyz + 0.015 * vec3f(sin(t * 5.0 + h.x * 30.0), sin(t * 7.0 + h.y * 30.0), cos(t * 6.0 + h.z * 30.0));
    state = hv.w;
  } else if (idx < 70u) {
    let i = idx - 48u;
    p = vBirdP(i, t);
    state = f32(i >= 16u);
  } else if (idx < 190u) {
    let i = idx - 70u;
    let h = rnd3(i * 389u + 5u);
    let hv = vHover(i * 31u + 7u, vBeeHome(i / 5u) + (h.xy - 0.5) * 1.5, 2.6, 1.6 + 1.6 * h.z, 0.3, vec2f(0.03, 0.2), t);
    let m = sin(PI * hv.w);
    p = hv.xyz + vec3f(0.0, 0.1 * m, 0.0) + 0.012 * vec3f(sin(t * 9.0 + h.x * 30.0), sin(t * 13.0 + h.y * 30.0), cos(t * 11.0 + h.z * 30.0));
    state = f32(i % 3u == 2u);
  } else {
    let st = STATIC_PTS[idx - 190u];
    p = st.xyz; diam = st.w; state = 1.0;
    valid = diam > 0.01;
  }

  OUT[idx * 2u] = vec4f(p, state);
  if (!valid || idx != 190u) {
    OUT[idx * 2u + 1u] = vec4f(-1.0, -1.0, 0.0, 0.0);
    return;
  }

  // Ancient Meadow Oak (slot 190) screen projection & 13-tap depth visibility
  let clip = G.viewProj * vec4f(p, 1.0);
  let dist = clip.w;
  if (dist <= 0.12) { OUT[idx * 2u + 1u] = vec4f(-1.0, -1.0, 0.0, 0.0); return; }
  let ndc = clip.xy / dist;
  let sx = ndc.x * 0.5 + 0.5; let sy = 0.5 - ndc.y * 0.5;
  let W = G.screen.x; let H = G.screen.y;
  let tanH = G.camFwd.w;
  let pxDiam = (diam / max(2.0 * dist * tanH, 1e-4)) * 900.0;
  if (sx < 0.01 || sx > 0.99 || sy < 0.01 || sy > 0.99) {
    OUT[idx * 2u + 1u] = vec4f(sx, sy, pxDiam, 0.0);
    return;
  }
  let frontZ = (0.04 / max(dist - diam * 0.72, 0.05)) * 1.22;
  let cx = sx * W; let cy = sy * H;
  let sr = clamp((diam / max(2.0 * dist * tanH, 1e-4)) * H * 0.25, 4.0, min(W, H) * 0.14);
  let offs = array<vec2f, 13>(
    vec2f(0.0, 0.0),
    vec2f(0.38, 0.0), vec2f(-0.38, 0.0), vec2f(0.0, 0.38), vec2f(0.0, -0.38),
    vec2f(0.90, 0.0), vec2f(-0.90, 0.0), vec2f(0.0, 0.90), vec2f(0.0, -0.90),
    vec2f(0.68, 0.68), vec2f(-0.68, 0.68), vec2f(0.68, -0.68), vec2f(-0.68, -0.68)
  );
  var clearCnt = 0.0;
  let maxX = i32(W) - 1; let maxY = i32(H) - 1;
  for (var k = 0u; k < 13u; k++) {
    let px = clamp(i32(cx + offs[k].x * sr), 0, maxX);
    let py = clamp(i32(cy + offs[k].y * sr), 0, maxY);
    for (var s = 0u; s < 4u; s++) {
      if (textureLoad(depthMS, vec2i(px, py), s) <= frontZ) { clearCnt += 0.25; }
    }
  }
  OUT[idx * 2u + 1u] = vec4f(sx, sy, pxDiam, clearCnt / 13.0);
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
