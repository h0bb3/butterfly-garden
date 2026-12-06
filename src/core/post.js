// Post chain: MSAA resolve (+volumetrics) and bloom pyramid as dispatches in ONE compute pass, then the final tone map
// to the swap chain. Everything (textures, views, bind groups, dispatch sizes) is built in resize(); run() creates only
// two WebGPU pass objects per frame and does integer-only work.
import { shader } from './gpu.js';
import { post } from '@shaders';

const TU = GPUTextureUsage, HDR = 'rgba16float', LEVELS = 6;

export async function createPost(ctx) {
  const { device } = ctx;
  const m = shader(device, post, 'post');
  const cp = entryPoint => device.createComputePipelineAsync({ layout: 'auto', compute: { module: m, entryPoint } });
  const [pResolve, pDownFirst, pDown, pUp, pFinal] = await Promise.all([
    cp('csResolve'), cp('csDownFirst'), cp('csDown'), cp('csUp'),
    device.createRenderPipelineAsync({ layout: 'auto', vertex: { module: m, entryPoint: 'vsFSQ' }, fragment: { module: m, entryPoint: 'fsFinal', targets: [{ format: ctx.format }] } })]);

  const U = new Float32Array(4);
  const ubuf = device.createBuffer({ size: 16, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  // default "no volumetrics" texture: zero in-scatter, full transmittance
  const volDefault = device.createTexture({ size: [1, 1], format: HDR, usage: TU.TEXTURE_BINDING | TU.RENDER_ATTACHMENT });
  { const e = device.createCommandEncoder(); e.beginRenderPass({ colorAttachments: [{ view: volDefault.createView(), clearValue: [0, 0, 0, 1], loadOp: 'clear', storeOp: 'store' }] }).end(); device.queue.submit([e.finish()]); }
  let volView = volDefault.createView();

  let hdr = null; const down = [], up = [];
  let resolveBG, finalBG;
  const downBG = [], upBG = [];
  const DX = new Int32Array(2 * (LEVELS + 1));   // dispatch counts: [full res, level 0 .. LEVELS-1] x (x, y)
  const finalDesc = { colorAttachments: [{ view: null, loadOp: 'clear', storeOp: 'store' }] };
  const tsEnd = { querySet: null, endOfPassWriteIndex: 1 };
  const bg = (p, entries) => device.createBindGroup({ layout: p.getBindGroupLayout(0), entries });
  const tex = (w, h) => device.createTexture({ size: [w, h], format: HDR, usage: TU.STORAGE_BINDING | TU.TEXTURE_BINDING });

  const api = {
    hdrView: null,
    // The volumetrics module calls this with its full-resolution (rgb in-scatter, a transmittance) target view.
    setVolumetricView(v) { volView = v || volDefault.createView(); if (hdr) api.resize(); },
    resize() {
      const w = ctx.width, h = ctx.height;
      if (hdr) { hdr.destroy(); for (const b of down) b.destroy(); for (const b of up) b.destroy(); }
      hdr = tex(w, h);
      api.hdrView = hdr.createView();
      down.length = up.length = downBG.length = upBG.length = 0;
      DX[0] = Math.ceil(w / 8); DX[1] = Math.ceil(h / 8);
      let bw = w, bh = h;
      for (let i = 0; i < LEVELS; i++) {
        bw = Math.max(1, bw >> 1); bh = Math.max(1, bh >> 1);
        down.push(tex(bw, bh));
        if (i < LEVELS - 1) up.push(tex(bw, bh));
        DX[2 + i * 2] = Math.ceil(bw / 8); DX[3 + i * 2] = Math.ceil(bh / 8);
      }
      const dv = down.map(b => b.createView()), uv = up.map(b => b.createView());
      const S = { binding: 2, resource: ctx.sampClamp };
      resolveBG = bg(pResolve, [{ binding: 0, resource: ctx.hdrMSView }, { binding: 1, resource: volView }, S, { binding: 7, resource: api.hdrView }]);
      for (let i = 0; i < LEVELS; i++) downBG.push(bg(i ? pDown : pDownFirst, [S, { binding: 3, resource: i ? dv[i - 1] : api.hdrView }, { binding: 7, resource: dv[i] }]));
      // up[i] = down[i] + tent(up[i + 1]);  the smallest level has no up texture: its source is down[LEVELS - 1]
      for (let i = LEVELS - 2; i >= 0; i--) upBG.push(bg(pUp, [S, { binding: 3, resource: i === LEVELS - 2 ? dv[LEVELS - 1] : uv[i + 1] }, { binding: 5, resource: dv[i] }, { binding: 7, resource: uv[i] }]));
      finalBG = bg(pFinal, [S, { binding: 3, resource: api.hdrView }, { binding: 4, resource: uv[0] }, { binding: 6, resource: { buffer: ubuf } }]);
    },
    // numeric (JIT-warmed). G[119]: the exposure now; G[143]: night 0..1, when what glows blooms more
    update() { const G = ctx.G; U[0] = G[119]; U[1] = ctx.bloom * (1 + 0.7 * G[143]); U[2] = ctx.time; U[3] = ctx.sense; },
    upload() { device.queue.writeBuffer(ubuf, 0, U); },
    // swapView: this frame's canvas texture view. querySet: timestamp query set or null.
    run(enc, swapView, querySet) {
      const c = enc.beginComputePass();
      c.setPipeline(pResolve); c.setBindGroup(0, resolveBG); c.dispatchWorkgroups(DX[0], DX[1]);
      c.setPipeline(pDownFirst); c.setBindGroup(0, downBG[0]); c.dispatchWorkgroups(DX[2], DX[3]);
      c.setPipeline(pDown);
      for (let i = 1; i < LEVELS; i++) { c.setBindGroup(0, downBG[i]); c.dispatchWorkgroups(DX[2 + i * 2], DX[3 + i * 2]); }
      c.setPipeline(pUp);
      for (let i = 0; i < LEVELS - 1; i++) { const l = LEVELS - 2 - i; c.setBindGroup(0, upBG[i]); c.dispatchWorkgroups(DX[2 + l * 2], DX[3 + l * 2]); }
      c.end();
      finalDesc.colorAttachments[0].view = swapView;
      if (querySet) { tsEnd.querySet = querySet; finalDesc.timestampWrites = tsEnd; } else finalDesc.timestampWrites = undefined;
      const p = enc.beginRenderPass(finalDesc);
      p.setPipeline(pFinal); p.setBindGroup(0, finalBG); p.draw(3); p.end();
    },
  };
  return api;
}
