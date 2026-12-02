// FAUNA: butterflies, bees / hoverflies, dragonflies, gnats and birds. Everything is analytic in the vertex stage
// (shaders/fauna.wgsl): no buffers and no per-frame CPU work, just a handful of instanced draws.
// The instance counts mirror the constants at the top of the shader.
import { shader } from './core/gpu.js';
import { fauna } from '@shaders';

export async function createFauna(ctx) {
  const module = shader(ctx.device, fauna, 'fauna');
  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const glassy = { blend: { color: over, alpha: over }, depthWrite: false };
  const mk = (vs, fs, o) => ctx.mainPipeline({ label: 'fauna-' + fs, module, vs, fs, ...o });
  const [wing, tube, bird, glass, gnat] = await Promise.all([
    mk('vsWing', 'fsWing', { a2c: true }), mk('vsTube', 'fsTube', { a2c: true }), mk('vsBird', 'fsBird', { a2c: true }),
    mk('vsGlass', 'fsGlass', glassy), mk('vsGnat', 'fsGnat', glassy),
  ]);
  return {
    name: 'fauna',
    draw(pass) {
      pass.setPipeline(wing); pass.draw(120, 80);          // 40 butterflies x 2 wing pairs
      pass.setPipeline(tube);
      pass.draw(960, 40); pass.draw(960, 40, 0, 1024);     // butterfly bodies + their fur halo (instance + 1024)
      pass.draw(600, 120, 0, 40); pass.draw(600, 120, 0, 1064); // bees + fur
      pass.draw(768, 8, 0, 160);                           // dragonflies
      pass.draw(192, 80, 0, 168);                          // two antennae per butterfly
      pass.setPipeline(bird); pass.draw(390, 22);          // 16 kites + 6 swallows
    },
    drawTransparent(pass) {
      pass.setPipeline(glass); pass.draw(6, 400);          // 8 dragonflies x 4 wings x 5 ghosts, 120 x 2 bee wing fans
      pass.setPipeline(gnat); pass.draw(6, 1200);
    },
  };
}
