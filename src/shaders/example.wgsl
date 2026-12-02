// EXAMPLE MODULE SHADER (template + shadow test). A lit mesh and instanced alpha-to-coverage leaf cards.
#include "common.inc.wgsl"

// ---------- mesh (static vertex buffer: position, normal) ----------
struct MOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f };
@vertex fn vsMesh(@location(0) p: vec3f, @location(1) n: vec3f) -> MOut {
  var o: MOut;
  o.wp = p + vec3f(0.0, terrainH(vec2f(0.0)), 0.0);
  o.n = n;
  o.pos = G.viewProj * vec4f(o.wp, 1.0);   // in the shadow pass G.viewProj is the light matrix, so the same VS serves both
  return o;
}
@fragment fn fsMesh(in: MOut) -> @location(0) vec4f {
  let n = normalize(in.n);
  let alb = vec3f(0.16, 0.11, 0.07);
  let sun = max(dot(n, G.sunDir.xyz), 0.0) * shadowMap(in.wp, n) * cloudShadow(in.wp);
  let col = alb * (G.sunColor.rgb * sun + ambientIrr(n));
  return vec4f(applyFog(col, in.wp), 1.0);
}

// ---------- instanced leaf cards (instance buffer: xyz + seed), quad built from vertex_index ----------
struct LOut { @builtin(position) pos: vec4f, @location(0) wp: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) tint: f32 };
fn leaf(inst: vec4f, vi: u32) -> LOut {
  let r = rnd3(u32(inst.w));
  // random orientation
  let az = r.x * TAU; let el = (r.y - 0.5) * 2.2;
  let n = vec3f(cos(az) * cos(el), sin(el), sin(az) * cos(el));
  let t = normalize(cross(n, vec3f(0.31, 0.9, 0.29)));
  let b = cross(n, t);
  let q = vec2f(f32(vi & 1u), f32((vi >> 1u) & 1u)) * 2.0 - 1.0;
  var p = inst.xyz + vec3f(0.0, terrainH(vec2f(0.0)), 0.0);
  // wind: whole-card sway + flutter, scaled by G.wind.z so the shadow pass (wind 0) renders the rest pose
  let w = windAt(p);
  p += w * 0.05 + (t * q.x + b * q.y) * 0.35 + n * sin(G.camPos.w * 5.0 + r.z * 40.0) * 0.02 * G.wind.z * q.x;
  var o: LOut;
  o.wp = p; o.n = n; o.uv = q; o.tint = r.z;
  o.pos = G.viewProj * vec4f(p, 1.0);
  return o;
}
@vertex fn vsLeaf(@location(0) inst: vec4f, @builtin(vertex_index) vi: u32) -> LOut { return leaf(inst, vi); }
@fragment fn fsLeaf(in: LOut, @builtin(front_facing) ff: bool) -> @location(0) vec4f {
  // soft-edged disc; alpha-to-coverage turns alpha into MSAA coverage. Sharpen alpha with fwidth for a ~1px edge.
  let d = length(in.uv);
  let a = saturate((0.95 - d) / max(fwidth(d), 1e-4) + 0.5);
  if (a < 0.02) { discard; }
  var n = normalize(in.n);
  if (!ff) { n = -n; }
  let L = G.sunDir.xyz;
  let sh = shadowMap(in.wp, n) * cloudShadow(in.wp);
  let alb = mix(vec3f(0.05, 0.14, 0.02), vec3f(0.12, 0.2, 0.03), in.tint);
  let front = max(dot(n, L), 0.0);
  let back = max(dot(-n, L), 0.0) * 0.7;                    // light transmitted through the leaf
  let col = alb * (G.sunColor.rgb * sh * front + ambientIrr(n)) + alb * vec3f(1.3, 1.5, 0.4) * G.sunColor.rgb * sh * back;
  return vec4f(applyFog(col, in.wp), a);
}
// shadow pass: alpha-tested
@fragment fn fsLeafShadow(in: LOut) { if (length(in.uv) > 0.95) { discard; } }
