// Meadow Lens custom fauna module: draws all butterflies, bees, dragonflies, gnats, and birds
// with per-butterfly stealth startle/spook physics shared with lens_verify.wgsl.
import { shader } from '../../src/core/gpu.js';
import { lens_fauna } from '@shaders';

export async function createLensFauna(ctx) {
  const { device, queue } = ctx;
  const module = shader(device, lens_fauna, 'lens_fauna');

  // Shared 40 x vec4f spook uniform buffer (x=startTime, y=dirX, z=dirZ, w=active)
  const spookData = new Float32Array(40 * 4);
  for (let i = 0; i < 40; i++) spookData[i * 4] = -100;
  const spookBuf = device.createBuffer({ size: spookData.byteLength, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  queue.writeBuffer(spookBuf, 0, spookData);

  const bgl = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, buffer: {} }],
  });
  const bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: { buffer: spookBuf } }] });

  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const glassy = { blend: { color: over, alpha: over }, depthWrite: false };
  const mk = (vs, fs, o) => ctx.mainPipeline({ label: 'lfauna-' + fs, module, vs, fs, layouts: [bgl], ...o });
  const [wing, tube, bird, glass, gnat] = await Promise.all([
    mk('vsWing', 'fsWing'), mk('vsTube', 'fsTube'), mk('vsBird', 'fsBird'),
    mk('vsGlass', 'fsGlass', glassy), mk('vsGnat', 'fsGnat', glassy),
  ]);

  let dirty = true;
  ctx.spookData = spookData;
  ctx.spookBuf = spookBuf;
  ctx.markSpookDirty = () => { dirty = true; };

  return {
    name: 'lens_fauna',
    compute() {
      if (dirty) { queue.writeBuffer(spookBuf, 0, spookData); dirty = false; }
    },
    draw(pass) {
      pass.setBindGroup(1, bg);
      pass.setPipeline(wing); pass.draw(120, 80);
      pass.setPipeline(tube);
      pass.draw(960, 40); pass.draw(960, 40, 0, 1024);
      pass.draw(600, 120, 0, 40); pass.draw(600, 120, 0, 1064);
      pass.draw(768, 8, 0, 160);
      pass.draw(192, 80, 0, 168);
      pass.setPipeline(bird); pass.draw(390, 22);
    },
    drawTransparent(pass) {
      pass.setBindGroup(1, bg);
      pass.setPipeline(glass); pass.draw(6, 400);
      pass.setPipeline(gnat); pass.draw(6, 1200);
    },
  };
}
