// THE HERO OAK: bark (wood mesh), leaves (instanced folded cards) and the init-time bark texture bake.
#include "common.inc.wgsl"
#include "fsq.inc.wgsl"

@group(1) @binding(0) var barkTex: texture_2d<f32>;   // rg = tangent-space normal, b = height, a = tone variation

override Y0: f32 = 1.5;          // terrain height under the trunk
const LOD0 = 26.0;               // leaves keep their true size up to this distance (must match tree.js)
const FOLD = 0.32;               // leaf fold along the midrib (slope)

// ---------------------------------------------------------------- wind
// Hierarchical sway shared by wood and leaves. s = (limb weight, limb phase, bough weight, bough phase), w2 = twig weight.
// Returns xyz = displacement (0 in the shadow pass: G.wind.z = 0), w = gust.
fn sway(p: vec3f, s: vec4f, w2: f32) -> vec4f {
  let t = G.camPos.w;
  // the same field as gustAt(): the broad gust front moves the heavy wood, its fine ripple only twigs and leaves
  let q = p.xz - G.wind.xy * (t * G.wind.w);
  let gs = saturate(textureSampleLevel(noiseTex, sampRepeat, q * 0.0062, 1.0).r * 1.9 - 0.45);
  let g = gs * (0.5 + textureSampleLevel(noiseTex, sampRepeat, q * 0.031 + vec2f(0.37, 0.11), WIND_LOD).g);
  let wd = vec3f(G.wind.x, 0.0, G.wind.y);
  let p0 = s.y * TAU; let p1 = s.w * TAU;
  var d = (wd * (0.25 + 0.6 * gs + 0.4 * sin(t * 0.83 + p0) * (0.3 + gs)) + vec3f(0.0, 0.5, 0.0) * sin(t * 1.17 + p0 * 2.0 + 1.0) * (0.3 + 0.6 * gs)) * s.x;
  d += (wd * (0.4 * gs + sin(t * 1.9 + p1) * (0.25 + 0.6 * gs)) + vec3f(-wd.z, 0.7, wd.x) * (0.5 * sin(t * 2.6 + p1 * 3.0) * (0.25 + 0.6 * gs))) * s.z;
  let h = dot(p, vec3f(1.7, 2.3, 1.3));
  d += vec3f(sin(t * 5.1 + h), 0.7 * sin(t * 6.3 + h * 1.3), cos(t * 4.3 + h * 0.8)) * (w2 * 0.014 * (0.25 + g));
  return vec4f(d * (G.wind.z / 3.2), g);
}

fn fogOf(p: vec3f) -> vec4f {
  let T = fogTransmittance(p);
  let dir = normalize(p - G.camPos.xyz);
  return vec4f(skyColor(normalize(vec3f(dir.x, max(dir.y, 0.0) * 0.4 + 0.035, dir.z))) * (1.0 - T), T);
}

// 4-tap PCF of the static shadow map (the tree is always inside the shadow box).
fn shadow4(wp: vec3f) -> f32 {
  let c = G.shadowVP * vec4f(wp, 1.0);
  let uv = vec2f(c.x * 0.5 + 0.5, 0.5 - c.y * 0.5);
  let z = c.z - 0.00022;
  let e = 0.8 / SHADOW_RES;
  return 0.25 * (textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(-e, -e), z) + textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(e, -e), z)
    + textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(-e, e), z) + textureSampleCompareLevel(shadowTex, shadowSamp, uv + vec2f(e, e), z));
}

// ---------------------------------------------------------------- wood
struct WOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,        // rest-pose world position (shadows are looked up in the rest pose)
  @location(1) n: vec3f,
  @location(2) uv: vec2f,
  @location(3) a: vec4f,         // radius, ao, junction, coverage
  @location(4) fog: vec4f,
};

@vertex fn vsWood(@location(0) p: vec3f, @location(1) n: vec3f, @location(2) uv: vec2f, @location(3) a: vec4f, @location(4) s: vec4f) -> WOut {
  var o: WOut;
  var q = p + sway(p, s, a.w).xyz;
  // keep thin twigs at least ~1.3 px wide; the lost coverage goes into cover()
  let rw = max(a.x, 0.65 * distance(q, G.camPos.xyz) * G.misc.x);
  q += n * (rw - a.x);
  o.pos = G.viewProj * vec4f(q, 1.0);
  o.wp = p; o.n = n; o.uv = uv;
  o.a = vec4f(a.xyz, a.x / rw);
  o.fog = fogOf(q);
  return o;
}

@fragment fn fsWood(in: WOut) -> Cov {
  let N = normalize(in.n);
  let r = in.a.x;
  // cotangent frame from screen-space derivatives (u runs around the limb, v along it)
  let dp1 = dpdx(in.wp); let dp2 = dpdy(in.wp); let du1 = dpdx(in.uv); let du2 = dpdy(in.uv);
  let c1 = cross(dp2, N); let c2 = cross(N, dp1);
  var T = c1 * du1.x + c2 * du2.x; var B = c1 * du1.y + c2 * du2.y;
  let im = inverseSqrt(max(dot(T, T), dot(B, B)) + 1e-20);
  T *= im; B *= im;
  let b0 = textureSample(barkTex, sampRepeat, in.uv);
  let b1 = textureSample(barkTex, sampRepeat, in.uv * vec2f(3.0, 3.0) + vec2f(0.37, 0.61));
  let ws = textureSample(noise3Tex, sampRepeat, in.wp * 0.47);         // world-space patches: continuous across branch junctions
  let wf = textureSample(noiseTex, sampRepeat, in.wp.xz * 1.9 + in.wp.y * vec2f(0.7, 1.3));
  let rough = smoothstep(0.012, 0.2, r);                               // young wood is smooth
  let L = G.sunDir.xyz;
  let hg = in.wp.y - Y0;
  let jn = in.a.z;

  // moss: upper and shaded sides, the foot of the trunk, root crotches and branch collars
  var moss = N.y * 0.5 - dot(N.xz, L.xz) * 0.28 + (ws.r - 0.5) * 2.6 + jn * 0.4 + 0.28 * exp(-max(hg, 0.0) * 0.8) - 0.52 + (b0.b - 0.6) * 0.5;
  moss = smoothstep(0.0, 0.25, moss) * smoothstep(0.012, 0.07, r);
  // lichen: pale crusts on the ridges
  let lich = smoothstep(0.7, 0.78, ws.a * 0.7 + wf.g * 0.4 + b0.b * 0.14) * (1.0 - moss) * rough;

  let fine = 1.0 - jn * 0.5;
  let h = mix(b0.b, b0.b * (0.6 + 0.4 * b1.b) + 0.1 * b1.b, 0.7);
  var nt = (b0.rg - 0.5) * 2.6 * fine + (b1.rg - 0.5) * 1.2;
  nt *= rough * (1.0 - 0.8 * moss);
  nt += (wf.ga - 0.5) * (1.1 * moss);                                   // moss cushions
  let n = normalize(N + (T * nt.x + B * nt.y));

  let cav = smoothstep(0.05, 0.7, h);
  var alb = mix(vec3f(0.06, 0.043, 0.03), mix(vec3f(0.108, 0.082, 0.058), vec3f(0.168, 0.138, 0.108), b0.a), cav);
  alb *= 0.62 + 0.55 * b1.b + 0.35 * (wf.a - 0.5);                      // weathered, fibrous plates
  alb *= 0.75 + 0.5 * ws.g;
  alb = mix(alb, alb * vec3f(0.8, 1.0, 0.62), saturate(0.3 - dot(N.xz, L.xz) * 0.7 + (ws.b - 0.5) * 2.0) * 0.5);   // algae film on the shaded side
  alb = mix(vec3f(0.05, 0.04, 0.027), alb, 0.3 + 0.7 * rough);          // twigs: smooth olive brown
  alb = mix(alb, mix(vec3f(0.2, 0.22, 0.17), vec3f(0.3, 0.26, 0.1), smoothstep(0.55, 0.75, ws.g)) * (0.5 + 0.5 * wf.b), lich * 0.6);
  let mcol = mix(vec3f(0.024, 0.046, 0.011), vec3f(0.075, 0.105, 0.02), wf.b * wf.b) * (0.7 + 0.6 * ws.b);
  alb = mix(alb, mcol, moss);

  var ao = in.a.y * mix(1.0, 0.42 + 0.58 * cav, rough * (1.0 - moss)) * (1.0 - 0.35 * jn);
  // soil line: roots darken and pick up earth where they dive into the ground
  if (hg < 2.2) {
    let hs = in.wp.y - terrainH(in.wp.xz);
    ao *= 0.4 + 0.6 * smoothstep(-0.02, 0.35, hs);
    alb = mix(vec3f(0.085, 0.06, 0.038), alb, smoothstep(0.0, 0.08, hs + (wf.r - 0.5) * 0.06));
  }

  let ndl = max(dot(n, L), 0.0) * smoothstep(-0.1, 0.15, dot(N, L));
  let sun = G.sunColor.rgb * (ndl * shadowMap(in.wp, N) * cloudShadow(in.wp)) * (0.55 + 0.45 * cav);
  let V = normalize(G.camPos.xyz - in.wp);
  let fuzz = pow(1.0 - saturate(dot(n, V)), 3.0) * moss;                // velvety moss rim
  // the ambient light is nearly the same from all sides: let the bright side of the sky pick out the relief in the shade
  let rel = max(1.0 + 1.5 * dot(n - N, normalize(vec3f(L.x, 0.55, L.z))), 0.25);
  var col = alb * (sun * (1.0 + fuzz) + ambientIrr(n) * (ao * rel * (1.0 + 0.6 * fuzz)));
  col = col * in.fog.a + in.fog.rgb;
  return cover(col, in.a.w, 0.5);
}

// ---------------------------------------------------------------- leaves
struct LOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,                              // rest pose
  @location(1) uv: vec2f,                              // leaf space: x across (in leaf lengths), y 0 base .. 1 tip
  @location(2) @interpolate(flat) n: vec3f,
  @location(3) @interpolate(flat) t: vec3f,
  @location(4) @interpolate(flat) k: vec4f,            // ao, sun scatter, hue, seed
  @location(5) fog: vec4f,
  @location(6) sh: vec2f,                              // per-vertex sun visibility, weight of the per-pixel shadow
  @location(7) @interpolate(flat) ambT: vec3f,         // sky irradiance on the upper / lower face
  @location(8) @interpolate(flat) ambB: vec3f,
};

@vertex fn vsLeaf(@location(0) ip: vec3f, @location(1) nh: vec4f, @location(2) bv: vec4f, @location(3) rs: vec2f, @location(4) k: vec4f, @location(5) s: vec4f,
                  @builtin(vertex_index) vi: u32) -> LOut {
  var o: LOut;
  var N = normalize(nh.xyz); let B = normalize(bv.xyz); let T = normalize(cross(B, N));
  N = cross(T, B);
  let len = rs.y * 0.25;
  let c = ip + B * (len * 0.5);
  let dist = distance(c, G.camPos.xyz);
  // LOD: beyond LOD0 only a fraction 1/sc^2 of the leaves survives (by shuffled rank) and the survivors grow by sc
  let sc = max(1.0, dist / LOD0); let f = pow(sc, -1.5);
  let grow = sc * saturate((f * 1.3 - rs.x) / (0.3 * f));
  let x = f32(vi >> 1u) - 1.0; let y = f32(vi & 1u);
  let sw = sway(ip, vec4f(s.x * 0.5, s.z, s.y * 0.5, s.w), k.z * 2.0);
  // flutter: twist about the leaf axis and flap about the base, stronger in gusts, faded out with distance
  let fl = (0.2 + sw.w) * (G.wind.z / 3.2) * saturate(1.3 - dist / 14.0);
  let ph = k.w * 50.0; let t = G.camPos.w;
  let tw = sin(t * 7.3 + ph) * 0.3 * fl;
  let fp = (sin(t * 5.2 + ph * 1.7) * 0.2 - 0.1) * fl;
  let hw = 0.36 * len;
  let lp = T * (x * hw) + B * ((y - 0.5) * len) + N * (abs(x) * hw * FOLD + x * hw * tw + y * len * fp);
  let p = c + lp * grow;
  o.pos = G.viewProj * vec4f(p + sw.xyz, 1.0);
  o.wp = p;
  o.uv = vec2f(x * 0.36, y);
  // far away a card stands for a whole spray of leaves: relax its normal toward the crown's outward direction
  let out = normalize(c - vec3f(0.0, Y0 + 7.0, 0.0));
  let n = normalize(N - T * tw - B * fp + out * (1.6 * saturate((dist - 18.0) / 50.0)));
  o.n = n; o.t = T;
  o.k = vec4f(k.x, k.y, nh.w, k.w);
  o.fog = fogOf(p);
  o.sh = vec2f(shadow4(p + n * (sign(dot(n, G.sunDir.xyz)) * 0.04)), saturate(1.6 - dist / 7.0));
  o.ambT = ambientIrr(n); o.ambB = ambientIrr(-n);
  return o;
}

// Oak leaf in leaf space. Returns x = inside measure (> 0 inside, about a distance), y = vein mask.
fn oak(p: vec2f, sd: f32) -> vec2f {
  let ax = abs(p.x);
  let y = saturate(p.y);
  let nl = 3.3 + sd * 1.5;
  let ph = (y - ax * 0.7) * nl + select(0.0, 0.42, p.x > 0.0) + sd * 3.0;     // lobes (and their veins) sweep toward the tip
  let sn = abs(sin(PI * ph));
  let lobe = 1.0 - sn * sn * sn;                                              // broad round lobes, narrow round sinuses
  let env = 0.29 * pow(max(sin(PI * pow(y, 1.45)), 0.0), 0.7) * (1.0 + 0.1 * sin(sd * 40.0 + y * 9.0));
  let depth = 0.55 * smoothstep(0.0, 0.25, y) * (1.0 - smoothstep(0.82, 0.98, y));
  var d = (env * (1.0 - depth * (1.0 - lobe)) - ax) * 0.8;
  d = max(d, min(0.011 - ax, 0.12 - y));                                      // petiole
  let mid = smoothstep(0.004 + 0.014 * (1.0 - y), 0.002, ax);
  let dv = abs(fract(ph + 0.5) - 0.5) / nl;
  let lat = smoothstep(0.009, 0.002, dv) * smoothstep(0.0, 0.02, ax) * saturate(d * 14.0 + 0.2);
  return vec2f(d, max(mid, lat * 0.75));
}

@fragment fn fsLeaf(in: LOut) -> Cov {
  let tex = textureSample(noiseTex, sampRepeat, in.uv * vec2f(1.7, 1.1) + in.k.w * 7.3);
  let dx = dpdx(in.uv); let dy = dpdy(in.uv);
  let pw = abs(dx.x) + abs(dy.x) + abs(dx.y) + abs(dy.y);
  let sh0 = oak(in.uv, in.k.w);
  // Coverage of the four MSAA samples from the silhouette distance and its screen gradient: 4x supersampled edges, and
  // coverage that adds up correctly where many small leaves overlap (masks from an opacity would coincide).
  let g = vec2f(dpdx(sh0.x), dpdy(sh0.x));
  let mask = u32(sh0.x - 0.125 * g.x - 0.375 * g.y > 0.0) | (u32(sh0.x + 0.375 * g.x - 0.125 * g.y > 0.0) << 1u)
           | (u32(sh0.x - 0.375 * g.x + 0.125 * g.y > 0.0) << 2u) | (u32(sh0.x + 0.125 * g.x + 0.375 * g.y > 0.0) << 3u);
  if (mask == 0u) { discard; }
  let det = saturate(1.3 - pw * 45.0);            // fine detail fades out when the leaf gets small on screen
  let vein = sh0.y * det;
  let L = G.sunDir.xyz;
  let V = normalize(G.camPos.xyz - in.wp);
  let Bx = cross(in.n, in.t);
  // folded along the midrib, curled along the length, quilted between the veins
  let n = normalize(in.n - in.t * (sign(in.uv.x) * FOLD + (tex.g - 0.5) * 0.6 * det) + Bx * ((in.uv.y - 0.55) * 0.7 + (tex.r - 0.5) * 0.5 * det));
  let vs = sign(dot(n, V));                       // +1: looking at the upper face
  let nv = n * vs;
  let ndl = dot(nv, L);
  var sh = in.sh.x;
  if (in.sh.y > 0.0) { sh = mix(sh, shadow4(in.wp + n * (sign(dot(n, L)) * 0.04)), in.sh.y); }
  let cl = cloudShadow(in.wp);
  let sun = G.sunColor.rgb * (sh * cl);
  // pigment: deep green above, paler and greyer below; a few leaves turn toward gold
  let v = saturate(0.5 + 0.5 * in.k.z + (tex.a - 0.5) * 0.35);
  var top = mix(vec3f(0.01, 0.028, 0.008), vec3f(0.028, 0.05, 0.011), v);
  top = mix(top, vec3f(0.06, 0.05, 0.008), smoothstep(0.8, 1.0, v) * 0.7);
  top = mix(top, top * 2.2 + vec3f(0.015, 0.025, 0.004), vein * 0.8);
  top *= 0.8 + 0.3 * tex.b;
  let under = top * vec3f(1.5, 1.45, 2.1) + vec3f(0.004);
  let alb = select(under, top, vs > 0.0);
  // light that passed through the blade: saturated yellow-green, darker along the veins and thick midrib
  var tr = mix(vec3f(0.085, 0.27, 0.006), vec3f(0.26, 0.36, 0.01), v * v) * (0.7 + 0.6 * tex.b);
  tr = mix(tr, vec3f(0.5, 0.34, 0.012), smoothstep(0.8, 1.0, v) * 0.6);
  tr *= 1.0 - 0.45 * vein;
  let ambF = select(in.ambB, in.ambT, vs > 0.0); let ambK = select(in.ambT, in.ambB, vs > 0.0);
  var col = alb * sun * max(ndl, 0.0)
          + tr * sun * (max(-ndl, 0.0) * 1.5)
          + tr * G.sunColor.rgb * (cl * (in.k.y * 0.085 + 0.006))
          + alb * ambF * (0.12 + 0.88 * in.k.x) + tr * ambK * (0.11 + 0.17 * in.k.x);
  // waxy cuticle on the upper face: broad sun glint + sky sheen at grazing angles
  if (vs > 0.0) {
    let hv = normalize(L + V);
    let fr = pow(1.0 - saturate(dot(nv, V)), 5.0);
    col += sun * ((pow(saturate(dot(nv, hv)), 70.0) * 0.3 * det + 0.008) * max(ndl, 0.0)) + ambF * in.k.x * (0.008 + 0.12 * fr);
  }
  return Cov(vec4f(col * in.fog.a + in.fog.rgb, 1.0), mask);
}

@fragment fn fsLeafShadow(in: LOut) {
  if (oak(in.uv, in.k.w).x < 0.0) { discard; }
}

// ---------------------------------------------------------------- bark bake (init): tile = 0.72 m around x 1.44 m along
fn nz(p: vec2f) -> vec4f { return textureSampleLevel(noiseTex, sampRepeat, p, 0.0); }
// tiling Voronoi: x = F2 - F1 (0 on cell borders), y = cell id, z = 1 where the border runs across the limb. `k` = what a step along the limb counts for: with long
// cells, 1 would make the furrows across the limb as many times wider than the ones along it
fn vor(p: vec2f, per: vec2f, k: f32) -> vec3f {
  let i = floor(p); let f = p - i;
  var d = vec2f(9.0); var id = 0.0; var r1 = vec2f(0.0); var r2 = vec2f(0.0);
  for (var y = -1; y <= 1; y++) { for (var x = -2; x <= 2; x++) {
    let o = vec2f(f32(x), f32(y));
    let c = i + o - per * floor((i + o) / per);
    let hh = hash22(c + 17.0);
    let r = (o + hh - f) * vec2f(1.0, k);
    let dd = dot(r, r);
    if (dd < d.x) { d.y = d.x; r2 = r1; d.x = dd; r1 = r; id = hh.x; } else if (dd < d.y) { d.y = dd; r2 = r; }
  } }
  return vec3f(sqrt(d.y) - sqrt(d.x), id, abs(normalize(r2 - r1).y));
}
fn barkH(p: vec2f) -> vec2f {
  let w = nz(p + vec2f(0.21, 0.67)).rg - 0.5;
  let w2 = nz(p * vec2f(3.0, 2.0) + vec2f(0.5, 0.3)).ga - 0.5;
  let q = p + w * vec2f(0.13, 0.05) + w2 * vec2f(0.045, 0.012);
  let v1 = vor(q * vec2f(13.0, 3.0), vec2f(13.0, 3.0), 1.5);             // long plates between deep, interlacing furrows
  let wid = 0.12 + 0.22 * nz(p * vec2f(2.0, 1.0) + 0.4).r;
  var h = smoothstep(0.0, wid, v1.x);
  h = mix(h * (2.0 - h), 1.0, 0.75 * smoothstep(0.45, 0.95, v1.z));  // rounded shoulders, flat tops; the furrows run along the limb
  let v2 = vor(q * vec2f(22.0, 13.0) + 5.3, vec2f(22.0, 13.0), 1.0);     // shallow cross checks break the ridges into blocks
  h *= 0.76 + 0.24 * smoothstep(0.0, 0.16, v2.x);
  h *= 0.7 + 0.3 * v1.y;                                             // plates of different thickness
  h *= 0.85 + 0.3 * smoothstep(0.42, 0.58, nz(q * vec2f(6.0, 2.0)).r);   // flaking layers
  h += (nz(p * vec2f(14.0, 4.0)).a - 0.5) * 0.16 * h;                // fibrous grain
  return vec2f(saturate(h), fract(v1.y * 7.0 + v2.y * 0.35));
}
@fragment fn fsBake(in: FSQ) -> @location(0) vec4f {
  let e = 1.0 / 1024.0;
  let h = barkH(in.uv);
  let sx = (barkH(in.uv + vec2f(e, 0.0)).x - barkH(in.uv - vec2f(e, 0.0)).x) * 0.03 / (2.0 * e * 0.72);
  let sy = (barkH(in.uv + vec2f(0.0, e)).x - barkH(in.uv - vec2f(0.0, e)).x) * 0.03 / (2.0 * e * 1.44);
  let n = normalize(vec3f(-sx, -sy, 1.0));
  return vec4f(n.xy * 0.5 + 0.5, h.x, h.y);
}
