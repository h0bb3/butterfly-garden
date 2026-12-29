// Backdrop: far hills and mountains (polar mesh), the forest (instanced puff-crown trees) and the init-time bake of the
// forest light map (landTex, see ground.inc.wgsl). BK_SUN (unit vector toward the sun) is prepended by backdrop.js.
#include "common.inc.wgsl"
#include "fsq.inc.wgsl"
#include "ground.inc.wgsl"

// ---------------------------------------------------------------- far terrain
struct FOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f };

fn farY(p: vec2f, sp: f32) -> f32 { let h = landH(p, sp); return h + canopyH(p, h, sp); }
@vertex fn vsFar(@location(0) p: vec2f) -> FOut {
  let r = length(p);
  let sp = mix(4.0, max(r * (0.012 + 0.034 * smoothstep(430.0, 3000.0, r)), 3.2), smoothstep(256.0, 300.0, r));
  let e = max(sp, 3.2);
  var o: FOut;
  o.n = normalize(vec3f(farY(p - vec2f(e, 0.0), sp) - farY(p + vec2f(e, 0.0), sp), 2.0 * e, farY(p - vec2f(0.0, e), sp) - farY(p + vec2f(0.0, e), sp)));
  // sunk a little under the ground module's outer ring where the two overlap
  o.wp = vec3f(p.x, farY(p, sp) - 0.5 * (1.0 - smoothstep(244.0, 256.0, r)), p.y);
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}
fn relief(t: vec4f) -> f32 { return abs(t.g - 0.5) * 240.0 + t.r * 130.0; }
@fragment fn fsFar(in: FOut) -> @location(0) vec4f {
  let wp = in.wp; let xz = wp.xz;
  let dpx = dpdx(wp); let dpy = dpdy(wp);
  let fw = max(length(dpx.xz), length(dpy.xz));
  let far = canopyK(xz, wp.y - 15.0);
  let c = textureSampleBias(noiseTex, sampRepeat, xz / 96.0, 1.0);    // crowns: cells 12 m
  let c2 = textureSampleBias(noiseTex, sampRepeat, xz / 21.0 + 0.4, 1.0);   // leaf clumps: cells 2.6 m
  let t = textureSampleBias(noiseTex, sampRepeat, xz / 2300.0, 2.0);  // mountain relief: gullies and spurs
  // per-pixel relief on top of the mesh (surface-gradient bump mapping; dissolves with the noise mips at distance)
  let h = far * (c.b * 18.0 + c2.b * 1.5);
  var ng = normalize(in.n);
  // the mountains' relief is differenced on the ground, not on the screen: per 2x2 pixels their snow line came out in steps
  let mk = smoothstep(900.0, 2600.0, length(xz));
  if (mk > 0.0) {
    let e = max(fw * 3.0, 18.0); let gx = dpx.xz * (4.0 / 2300.0); let gy = dpy.xz * (4.0 / 2300.0);
    let a = relief(textureSampleGrad(noiseTex, sampRepeat, (xz - vec2f(e, 0.0)) / 2300.0, gx, gy)) - relief(textureSampleGrad(noiseTex, sampRepeat, (xz + vec2f(e, 0.0)) / 2300.0, gx, gy));
    let b = relief(textureSampleGrad(noiseTex, sampRepeat, (xz - vec2f(0.0, e)) / 2300.0, gx, gy)) - relief(textureSampleGrad(noiseTex, sampRepeat, (xz + vec2f(0.0, e)) / 2300.0, gx, gy));
    ng = normalize(ng + vec3f(a, 0.0, b) * (mk * ng.y / (2.0 * e)));
  }
  let r1 = cross(dpy, ng); let r2 = cross(ng, dpx);
  let det = dot(dpx, r1);
  let face = smoothstep(0.06, 0.32, abs(dot(ng, normalize(G.camPos.xyz - wp))));     // no bump where the surface is seen edge-on: there the derivatives jump from quad to quad
  let n = normalize(abs(det) * ng - sign(det) * face * (dpdx(h) * r1 + dpdy(h) * r2));
  let leaf = mix(vec3f(0.028, 0.068, 0.014), vec3f(0.055, 0.10, 0.02), c.g) * mix(vec3f(1.0), vec3f(1.5, 1.1, 0.5), smoothstep(0.6, 0.8, t.a) * 0.5)
           * (0.7 + 0.8 * c.r) * (0.7 + 0.5 * smoothstep(0.35, 0.7, c2.b));
  let cao = mix(1.0, (0.2 + 0.8 * smoothstep(0.35, 0.8, c.b)) * (0.7 + 0.3 * c2.b), far);
  return vec4f(aerial(landLit(wp, n, fw, far, leaf, cao), wp), 1.0);
}

// ---------------------------------------------------------------- trees
// Mesh vertex: position (unit tree: trunk base at 0, top near y = 1), normal, sun visibility for the four baked
// rotations, (occlusion, bark flag, puff id). Instance: a = (x, y, z, shadow-horizon height), b = (width, height, yaw, seed).
struct TIn {
  @location(0) p: vec3f, @location(1) n: vec4f, @location(2) vis: vec4f, @location(3) m: vec4f,
  @location(4) a: vec4f, @location(5) b: vec4f,
};
struct TOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
  @location(1) rp: vec3f,                        // rest position: noise is anchored here so it does not swim in the wind
  @location(2) n: vec3f,
  @location(3) rad: vec3f,                       // direction from the crown centre
  @location(4) l: vec4f,                         // sun visibility, occlusion, bark flag, puff id
  @location(5) @interpolate(flat) seed: u32,
};

@vertex fn vsTree(v: TIn) -> TOut {
  let q = floor(v.b.z / 1.5707963 + 0.5);                       // nearest baked quarter turn
  let c = cos(v.b.z); let s = sin(v.b.z);
  let sc = vec3f(v.b.x, v.b.y, v.b.x);
  let l = v.p * sc;
  let r = vec3f(l.x * c + l.z * s, l.y, l.z * c - l.x * s);
  var o: TOut;
  o.rp = v.a.xyz + r;
  o.rad = vec3f(r.x, (l.y - 0.6 * sc.y) * 1.3, r.z);
  let nn = v.n.xyz / sc;
  o.n = vec3f(nn.x * c + nn.z * s, nn.y, nn.z * c - nn.x * s);
  // sway: the whole tree leans with the gusts, every puff nods a little on its own
  let wv = windAt(v.a.xyz);
  let y = max(v.p.y, 0.0);
  let ph = G.camPos.w * (0.9 + 0.5 * v.m.z) + v.m.z * 40.0 + v.a.x;
  o.wp = o.rp + vec3f(wv.x, 0.0, wv.z) * (0.0045 * v.b.y * y * y) + vec3f(sin(ph), 0.3 * cos(ph * 1.3), cos(ph * 0.8)) * (0.012 * length(wv.xz) * y * (1.0 - v.m.y));
  let k = u32(q) & 3u;
  o.l = vec4f(v.vis[k] * smoothstep(-2.5, 2.5, o.rp.y - v.a.w), v.m.x, v.m.y, v.m.z);
  o.seed = u32(v.b.w);
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}

@fragment fn fsTree(in: TOut) -> Cov {
  let V3 = G.camPos.xyz - in.wp; let dist = length(V3); let V = V3 / dist;
  let ng = normalize(in.n);
  let dx = dpdx(in.rp); let dy = dpdy(in.rp);
  // noise projected along the dominant axis of the puff normal (explicit gradients: no seams where the axis switches)
  let ax = abs(ng);
  var uv = in.rp.xy; var ux = dx.xy; var uy = dy.xy;
  if (ax.x > ax.z) { uv = in.rp.zy; ux = dx.zy; uy = dy.zy; }
  if (ax.y > max(ax.x, ax.z)) { uv = in.rp.xz; ux = dx.xz; uy = dy.xz; }
  let n1 = textureSampleGrad(noiseTex, sampRepeat, uv / 13.0, ux / 13.0, uy / 13.0);                 // clumps: r 3.2 m, b cells 1.6 m, a 0.4 m
  let n2 = textureSampleGrad(noiseTex, sampRepeat, uv / 3.9 + (n1.rg - 0.5) * 0.4, ux / 3.9, uy / 3.9);   // leaves: cells 49 cm, grain 12 cm (warped by the clumps: no visible tiling)
  let bark = in.l.z;
  let rim = dot(ng, V);
  // leafy silhouette: the puff's edge is eaten away by the clump / leaf noise (not the core puff, so crowns stay opaque)
  let e = n1.b * 0.45 + n2.b * 0.3 + n2.g * 0.25;
  let thr = (0.16 + 0.6 * smoothstep(0.75, 0.4, e)) * (1.0 - bark) * step(0.05, in.l.w);
  let av = rim - thr;
  let alpha = saturate(av / max(fwidth(av), 1e-4) + 0.5);
  if (alpha < 0.02) { discard; }

  let h = rnd3(in.seed >> 3u);
  let kind = in.seed & 7u;                       // 0 round, 1 wide, 2 tall, 3 conifer, 4 shrub
  var alb = mix(vec3f(0.028, 0.068, 0.014), vec3f(0.055, 0.10, 0.02), h.x);
  if (kind == 2u) { alb = mix(vec3f(0.05, 0.09, 0.02), vec3f(0.085, 0.12, 0.028), h.x); }
  if (kind == 3u) { alb = mix(vec3f(0.012, 0.04, 0.018), vec3f(0.022, 0.056, 0.022), h.x); }
  if (h.y > 0.965 && kind < 3u) { alb = mix(vec3f(0.12, 0.09, 0.02), vec3f(0.095, 0.042, 0.02), step(0.985, h.y)); }   // the odd golden / copper crown
  let leafy = smoothstep(0.34, 0.66, n2.b * 0.45 + n2.a * 0.35 + n1.a * 0.2);        // leaf clusters against the gaps between them
  alb *= (0.55 + 0.7 * n1.r) * (0.55 + 0.65 * leafy) * (0.8 + 0.4 * n2.a);
  let L = G.sunDir.xyz;
  let nl = normalize(ng * 0.6 + normalize(in.rad) * 1.2 + (n2.rga - 0.5) * 1.4);
  var col: vec3f;
  let sun = G.sunColor.rgb * (in.l.x * mix(cloudShadow(in.wp), 1.0, smoothstep(380.0, 500.0, max(abs(in.wp.x), abs(in.wp.z)))));
  if (bark > 0.5) {
    let b = vec3f(0.04, 0.032, 0.025) * (0.6 + 0.8 * n2.r);
    col = b * (sun * max(dot(ng, L), 0.0) + ambientIrr(ng) * in.l.y);
  } else {
    let ndl = dot(nl, L);
    let ao = in.l.y * (0.35 + 0.65 * smoothstep(0.3, 0.75, e));
    // light through the leaves when looking toward the sun: glowing rims on back-lit crowns
    let back = pow(saturate(dot(-V, L)), 2.0) * pow(1.0 - saturate(rim), 1.5) * 2.2;
    col = alb * (sun * (saturate(ndl * 0.6 + 0.4) * (0.5 + 0.5 * leafy) + back * vec3f(1.6, 1.7, 0.4)) + ambientIrr(nl) * ao);
  }
  return cover(aerial(col, in.wp), alpha, 0.5);
}

// ---------------------------------------------------------------- init-time bake of the forest light map
// Pass 1 (r16float): canopy-top height = ground (+ far canopy), then every tree splatted as a dome with blend "max".
@fragment fn fsHc(in: FSQ) -> @location(0) vec4f {
  let xz = (in.uv - 0.5) * 1280.0;
  let h = landH(xz, 1.25);
  return vec4f(h + canopyH(xz, h, 3.2), 0.0, 0.0, 1.0);
}
struct SOut { @builtin(position) pos: vec4f, @location(0) q: vec2f, @location(1) h: vec2f };
@vertex fn vsSplat(@location(0) a: vec4f, @location(1) b: vec4f, @builtin(vertex_index) vi: u32) -> SOut {
  let q = vec2f(f32(vi & 1u), f32(vi >> 1u)) * 2.0 - 1.0;
  let p = a.xz + q * b.x * 0.5;
  return SOut(vec4f(p.x / 640.0, -p.y / 640.0, 0.0, 1.0), q, vec2f(a.y, b.y));
}
@fragment fn fsSplat(in: SOut) -> @location(0) vec4f {
  let d = dot(in.q, in.q);
  if (d > 1.0) { discard; }
  return vec4f(in.h.x + in.h.y * (1.0 - 0.45 * d), 0.0, 0.0, 1.0);
}
// Pass 2 (rg16float): sweep toward the sun. r = max over distance of (canopy top - distance * tan(elevation)), skipping
// the first metres so a crown does not shade itself (that part is baked per vertex); g = canopy height above ground.
@fragment fn fsS(in: FSQ) -> @location(0) vec4f {
  let xz = (in.uv - 0.5) * 1280.0;
  let dir = normalize(BK_SUN.xz);
  let tn = BK_SUN.y / length(BK_SUN.xz);
  var s = -1000.0; var d = 7.0;
  for (var i = 0; i < 96; i++) {
    s = max(s, textureSampleLevel(landTex, sampClamp, (xz + dir * d) / 1280.0 + 0.5, 0.0).r - d * tn);
    d *= 1.046;
  }
  return vec4f(s, textureSampleLevel(landTex, sampClamp, in.uv, 0.0).r - landH(xz, 1.25), 0.0, 1.0);
}
// Instance fix-up: ground height under every tree, then the shadow-horizon height at its position.
struct Inst { a: vec4f, b: vec4f };
@group(2) @binding(0) var<storage, read_write> inst: array<Inst>;
@compute @workgroup_size(64) fn csY(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < arrayLength(&inst)) { inst[id.x].a.y = landH(inst[id.x].a.xz, 4.0) - 0.3; }
}
@compute @workgroup_size(64) fn csS(@builtin(global_invocation_id) id: vec3u) {
  if (id.x < arrayLength(&inst)) { inst[id.x].a.w = textureSampleLevel(landTex, sampClamp, inst[id.x].a.xz / 1280.0 + 0.5, 0.0).r; }
}
