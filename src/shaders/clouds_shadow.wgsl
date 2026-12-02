// Cloud shadows on the ground: sun transmittance through the cumulus field for world xz in [-512, 512]^2,
// refreshed completely every frame at the current time (one light-volume fetch per texel).
#include "clouds_field.inc.wgsl"

struct CU { off: vec4f };   // z = field drift now (m along a)
@group(0) @binding(0) var<uniform> U: CU;
@group(0) @binding(1) var volL: texture_3d<f32>;
@group(0) @binding(2) var smpV: sampler;
@group(0) @binding(3) var dst: texture_storage_2d<rgba8unorm, write>;

@compute @workgroup_size(8, 8)
fn shadow(@builtin(global_invocation_id) id: vec3u) {
  let xz = (vec2f(id.xy) + 0.5) * 4.0 - 512.0;
  // where the sun ray of this ground point enters the bottom of the cloud layer
  let F = toField(xz) + SF.xy * (CH0 / SF.z) - vec2f(U.off.z, 0.0);
  let od = textureSampleLevel(volL, smpV, vec3f(F / CL, 0.0), 0.0).x * (SIGMA / ODS);
  textureStore(dst, vec2i(id.xy), vec4f(0.3 + 0.7 * exp(-0.35 * od)));
}
