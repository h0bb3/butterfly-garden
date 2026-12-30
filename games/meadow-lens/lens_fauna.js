// Meadow Lens custom fauna module: draws all 190 butterflies, bees, dragonflies, gnats, and birds
// with per-butterfly stealth startle/spook physics AND exact 320x200 hardware ID-buffer passes (occluded & raw).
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

  const bglOcc = ctx.bglIdOcc || (ctx.bglIdOcc = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth', multisampled: true } }],
  }));

  const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
  const glassy = { blend: { color: over, alpha: over }, depthWrite: false };
  const mk = (vs, fs, o) => ctx.mainPipeline({ label: 'lfauna-' + fs, module, vs, fs, layouts: [bgl], ...o });
  const idLayout = device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bgl, bglOcc] });
  const mkId = (vs, fs, checkOcc) => device.createRenderPipelineAsync({
    label: `lfauna-id-${fs}-${checkOcc}`,
    layout: idLayout,
    vertex: { module, entryPoint: vs },
    fragment: {
      module, entryPoint: fs, constants: { CHECK_OCC: checkOcc },
      targets: [{ format: 'r32uint' }, { format: 'r16uint' }],
    },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: ctx.DEPTH, depthWriteEnabled: true, depthCompare: 'greater-equal' },
  });

  const [
    wing, tube, bird, glass, gnat,
    wingIdV, tubeIdV, birdIdV, glassIdV,
    wingIdR, tubeIdR, birdIdR, glassIdR,
  ] = await Promise.all([
    mk('vsWing', 'fsWing'), mk('vsTube', 'fsTube'), mk('vsBird', 'fsBird'),
    mk('vsGlass', 'fsGlass', glassy), mk('vsGnat', 'fsGnat', glassy),
    mkId('vsWing', 'fsWingId', 1), mkId('vsTube', 'fsTubeId', 1), mkId('vsBird', 'fsBirdId', 1), mkId('vsGlass', 'fsGlassId', 1),
    mkId('vsWing', 'fsWingId', 0), mkId('vsTube', 'fsTubeId', 0), mkId('vsBird', 'fsBirdId', 0), mkId('vsGlass', 'fsGlassId', 0),
  ]);

  let dirty = true;
  ctx.spookData = spookData;
  ctx.spookBuf = spookBuf;
  ctx.markSpookDirty = () => { dirty = true; };

  const mod = {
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
    drawId(pass, bgOcc, checkOcc) {
      pass.setBindGroup(1, bg);
      pass.setBindGroup(2, bgOcc);
      pass.setPipeline(checkOcc ? wingIdV : wingIdR); pass.draw(120, 80);
      pass.setPipeline(checkOcc ? tubeIdV : tubeIdR);
      pass.draw(960, 40);
      pass.draw(600, 120, 0, 40);
      pass.draw(768, 8, 0, 160);
      pass.draw(192, 80, 0, 168);
      pass.setPipeline(checkOcc ? birdIdV : birdIdR); pass.draw(390, 22);
      pass.setPipeline(checkOcc ? glassIdV : glassIdR); pass.draw(6, 400);
    },
  };
  ctx.lensFauna = mod;
  return mod;
}
