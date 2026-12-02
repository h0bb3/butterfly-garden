#include "fsq.inc.wgsl"
@group(0) @binding(0) var src: texture_2d<f32>;
@group(0) @binding(1) var smp: sampler;
@fragment fn fs(in: FSQ) -> @location(0) vec4f {
  return textureSampleLevel(src, smp, in.uv, 0.0);
}
