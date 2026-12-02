// Ground surface. Mostly hidden under grass; visible near the oak (shade, roots, rocks) and from high above.
#include "common.inc.wgsl"

struct VOut {
  @builtin(position) pos: vec4f,
  @location(0) wp: vec3f,
};

@vertex fn vs(@location(0) a: vec3f) -> VOut {
  var o: VOut;
  let h = terrainH(a.xy) - a.z;
  o.wp = vec3f(a.x, h, a.y);
  o.pos = G.viewProj * vec4f(o.wp, 1.0);
  return o;
}

@fragment fn fs(in: VOut) -> @location(0) vec4f {
  let xz = in.wp.xz;
  let d = terrainData(xz);
  let n = terrainNormal(xz);
  let n1 = textureSample(noiseTex, sampRepeat, xz * 0.09);
  let n2 = textureSample(noiseTex, sampRepeat, xz * 0.71);
  // soil <-> mossy turf by grass factor
  let soil = mix(vec3f(0.085, 0.058, 0.036), vec3f(0.13, 0.095, 0.06), n2.a);
  let turf = mix(vec3f(0.035, 0.085, 0.018), vec3f(0.07, 0.13, 0.025), n1.g) * (0.7 + 0.6 * d.a);
  var alb = mix(soil, turf, smoothstep(0.08, 0.55, d.g + (n2.r - 0.5) * 0.3));
  alb *= 0.75 + 0.5 * n2.g;
  let sun = max(dot(n, G.sunDir.xyz), 0.0) * shadowGroundH(in.wp, 0.0) * cloudShadow(in.wp);
  // grass above occludes the ground: darker where the meadow is dense
  let ao = mix(1.0, 0.45, d.g);
  var col = alb * (G.sunColor.rgb * sun * ao + ambientIrr(n) * ao);
  col = applyFog(col, in.wp);
  return vec4f(col, 1.0);
}
