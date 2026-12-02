// Fullscreen triangle. uv (0,0) = top-left. Clip z = 0 (the far plane in our reversed-Z convention).
struct FSQ {
  @builtin(position) pos: vec4f,
  @location(0) uv: vec2f,
};
@vertex fn vsFSQ(@builtin(vertex_index) i: u32) -> FSQ {
  let p = vec2f(f32((i << 1u) & 2u), f32(i & 2u));
  return FSQ(vec4f(p * 2.0 - 1.0, 0.0, 1.0), vec2f(p.x, 1.0 - p.y));
}
