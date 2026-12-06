// Runtime sky: baked atmosphere + sun disc + cloud dome composite. Drawn as a fullscreen triangle at the far plane
// after all opaque geometry (depth test greater-equal against the cleared 0).
#include "common.inc.wgsl"
#include "fsq.inc.wgsl"

// Cloud dome (hemi-octahedral, see domeUV/domeDir in common): rgb = in-scattered cloud radiance (pre-multiplied),
// a = transmittance of whatever is behind the clouds. Cleared to (0,0,0,1) = clear sky until the clouds module fills it.
@group(1) @binding(0) var domeTex: texture_2d<f32>;

fn viewDir(uv: vec2f) -> vec3f {
  let ndc = vec2f(uv.x * 2.0 - 1.0, 1.0 - uv.y * 2.0);
  let t = G.camFwd.w;
  return normalize(G.camFwd.xyz + G.camRight.xyz * (ndc.x * t * G.screen.x * G.screen.w) + G.camUp.xyz * (ndc.y * t));
}

@fragment fn fs(in: FSQ) -> @location(0) vec4f {
  let d = viewDir(in.uv);
  var col = skyColor(d) + stars(d);
  // sun disc with a soft limb
  let c = dot(d, G.sunDir.xyz);
  let disc = smoothstep(0.99990, 0.99996, c);
  col += G.sunColor.rgb * (disc * 55.0);
  // clouds
  let k = smoothstep(-0.075, -0.03, d.y);
  if (k > 0.0) {
    let cl = textureSampleLevel(domeTex, sampClamp, domeUV(d), 0.0);
    col = mix(col, col * cl.a + cl.rgb, k);
  }
  return vec4f(col, 1.0);
}
