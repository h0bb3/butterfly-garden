// Meadow Lens flowers module: renders the exact Butterfly Meadow wildflowers (via src/shaders/flowers.wgsl)
// AND exposes drawId(pass, bgOcc) rendering ONLY flower heads (LODs 0..3, 0..16m) into the 320x200 hardware ID buffer!
import { shader, bufferFrom } from '../../src/core/gpu.js';
import { flowers, lens_flowers_id } from '@shaders';

const NC = 176, HALF = 176, THIN0 = 16, MARGIN = 1.1;
const D0 = 1.4, D1 = 4, D2 = 9, D3 = 16;
const LODS = [
  { LV: 0, NS: 16, NL: 8, NU: 24, NV: 16, DLO: 0, DHI: D0, MLO: 0.9, FAR: 0 },
  { LV: 0, NS: 8, NL: 4, NU: 12, NV: 8, DLO: D0, DHI: D1, MLO: 2.8, FAR: 0 },
  { LV: 1, NS: 4, NL: 2, NU: 6, NV: 4, DLO: D1, DHI: D2, MLO: 6.5, FAR: 0 },
  { LV: 2, NS: 2, NL: 0, NU: 3, NV: 2, DLO: D2, DHI: D3, MLO: D3 * 0.68, FAR: 1 },
  { LV: 3, DLO: D3, DHI: 48 },
  { LV: 4, DLO: 48, DHI: 1e9 },
];

function plantIndices({ NS, NL, NU, NV }) {
  const I = [];
  const grid = (base, nu, nv) => {
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = base + j * (nu + 1) + i, c = a + nu + 1;
      I.push(a, a + 1, c, a + 1, c + 1, c);
    }
  };
  grid(0, 1, NS);
  let b = 2 * (NS + 1);
  for (let l = 0; l < 3; l++, b += 3 * (NL + 1)) grid(b, 2, NL);
  const headOff = I.length;
  for (let p = 0; p < 12; p++, b += (NU + 1) * (NV + 1)) grid(b, NU, NV);
  return { idx: new Uint16Array(I), headOff };
}

export async function createLensFlowers(ctx) {
  const { device } = ctx, TU = GPUTextureUsage, BU = GPUBufferUsage;
  const mod = shader(device, flowers, 'flowers');
  const idMod = shader(device, lens_flowers_id, 'lens_flowers_id');

  const cellTex = device.createTexture({ size: [NC, NC], format: 'r8unorm', usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING | TU.COPY_SRC });
  const bake = await device.createRenderPipelineAsync({
    layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0] }),
    vertex: { module: mod, entryPoint: 'vsBake' }, fragment: { module: mod, entryPoint: 'fsBake', targets: [{ format: 'r8unorm' }] },
  });
  const rb = device.createBuffer({ size: 256 * NC, usage: BU.COPY_DST | BU.MAP_READ });
  const enc = device.createCommandEncoder();
  const bp = enc.beginRenderPass({ colorAttachments: [{ view: cellTex.createView(), loadOp: 'clear', storeOp: 'store' }] });
  bp.setPipeline(bake); bp.setBindGroup(0, ctx.bg0); bp.draw(3); bp.end();
  enc.copyTextureToBuffer({ texture: cellTex }, { buffer: rb, bytesPerRow: 256 }, [NC, NC]);
  device.queue.submit([enc.finish()]);
  await rb.mapAsync(GPUMapMode.READ);
  const px = new Uint8Array(rb.getMappedRange());

  const hf = ctx.heightField, HN = ctx.world.HM_N, HH = ctx.world.HM_HALF;
  const NF = [], Y0 = [], Y1 = [];
  for (let lv = 0; lv < 5; lv++) {
    const n = NC >> lv, f = NF[lv] = new Float32Array(n * n), a = Y0[lv] = new Float32Array(n * n), b = Y1[lv] = new Float32Array(n * n);
    for (let k = 0; k < n * n; k++) {
      const ix = k % n, iz = k / n | 0;
      if (lv) {
        const m = n * 2, q = iz * 2 * m + ix * 2, F = NF[lv - 1], A = Y0[lv - 1], B = Y1[lv - 1];
        f[k] = Math.max(F[q], F[q + 1], F[q + m], F[q + m + 1]);
        a[k] = Math.min(A[q], A[q + 1], A[q + m], A[q + m + 1]);
        b[k] = Math.max(B[q], B[q + 1], B[q + m], B[q + m + 1]);
      } else {
        const e = px[iz * 256 + ix] / 255, i0 = (ix * 2 - HALF + HH) * 2 - 1, j0 = (iz * 2 - HALF + HH) * 2 - 1;
        let lo = 1e9, hi = -1e9;
        for (let j = 0; j < 6; j++) for (let i = 0; i < 6; i++) { const h = hf[(j0 + j) * HN + i0 + i]; if (h < lo) lo = h; if (h > hi) hi = h; }
        f[k] = e * e * 64; a[k] = lo; b[k] = hi;
      }
    }
  }
  rb.unmap(); rb.destroy();

  const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX, texture: {} }] });
  const bg = device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: cellTex.createView() }] });
  const bglOcc = ctx.bglIdOcc || (ctx.bglIdOcc = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth', multisampled: true } }],
  }));
  const idLayout = device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bgl, bglOcc] });

  const NL = LODS.length, FARL = 4;
  const built = LODS.slice(0, FARL).map(plantIndices);
  const ibs = built.map(a => bufferFrom(device, a.idx, BU.INDEX));
  const IC = new Int32Array(built.map(a => a.idx.length));
  const HOFF = new Int32Array(built.map(a => a.headOff));

  const pipes = await Promise.all(LODS.map((constants, i) => ctx.mainPipeline(i < FARL
    ? { label: 'flowers' + i, module: mod, layouts: [bgl], constants }
    : { label: 'flowers-far', module: mod, vs: 'vsFar', fs: 'fsFar', layouts: [bgl], topology: 'triangle-strip', constants })));

  const mkIdPipe = (constants, i, checkOcc) => device.createRenderPipelineAsync({
    label: `flowers-id-${i}-${checkOcc}`,
    layout: idLayout,
    vertex: { module: idMod, entryPoint: 'vsHeadId', constants },
    fragment: { module: idMod, entryPoint: 'fsHeadId', constants: { CHECK_OCC: checkOcc }, targets: [{ format: 'r32uint' }, { format: 'r16uint' }] },
    primitive: { topology: 'triangle-list', cullMode: 'none' },
    depthStencil: { format: ctx.DEPTH, depthWriteEnabled: true, depthCompare: 'greater-equal' },
  });
  const [idPipes, idRawPipes] = await Promise.all([
    Promise.all(LODS.slice(0, FARL).map((c, i) => mkIdPipe(c, i, 1))),
    Promise.all(LODS.slice(0, FARL).map((c, i) => mkIdPipe(c, i, 0))),
  ]);

  const DL = LODS.map(() => new Int32Array(512)), CNT = new Int32Array(NL);
  const LV = new Int32Array(LODS.map(l => l.LV)), LO = new Float64Array(LODS.map(l => l.DLO)), HI = new Float64Array(LODS.map(l => l.DHI));

  const api = {
    name: 'flowers',
    update(ctx) {
      const P = ctx.planes, cp = ctx.camPos, cx = cp[0], cy = cp[1], cz = cp[2];
      for (let l = 0; l < NL; l++) {
        const lv = LV[l], n = NC >> lv, s = 2 << lv, lo = LO[l], hi = HI[l], F = NF[lv], A = Y0[lv], B = Y1[lv], D = DL[l], sh = 6 + 2 * lv;
        const r = hi < 200 ? hi : 400;
        let ia = Math.floor((cx - r + HALF) / s), ib = Math.floor((cx + r + HALF) / s), ja = Math.floor((cz - r + HALF) / s), jb = Math.floor((cz + r + HALF) / s), c = 0;
        if (ia < 0) ia = 0; if (ja < 0) ja = 0; if (ib > n - 1) ib = n - 1; if (jb > n - 1) jb = n - 1;
        for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
          const k = j * n + i, nf = F[k];
          if (nf === 0) continue;
          const x0 = i * s - HALF, x1 = x0 + s, z0 = j * s - HALF, z1 = z0 + s, y0 = A[k] + 0.3, y1 = B[k] + 1.2;
          const ex = cx < x0 ? x0 - cx : cx > x1 ? cx - x1 : 0, ey = cy < y0 ? y0 - cy : cy > y1 ? cy - y1 : 0, ez = cz < z0 ? z0 - cz : cz > z1 ? cz - z1 : 0;
          const dmin = Math.sqrt(ex * ex + ey * ey + ez * ez);
          if (dmin >= hi) continue;
          const fx = cx - x0 > x1 - cx ? cx - x0 : x1 - cx, fy = cy - y0 > y1 - cy ? cy - y0 : y1 - cy, fz = cz - z0 > z1 - cz ? cz - z0 : z1 - cz;
          if (fx * fx + fy * fy + fz * fz < lo * lo) continue;
          let vis = 1;
          for (let p = 0; p < 20; p += 4) {
            const a = P[p], b = P[p + 1], d = P[p + 2];
            if (a * (a > 0 ? x1 + MARGIN : x0 - MARGIN) + b * (b > 0 ? y1 + 0.9 : y0 - 0.4) + d * (d > 0 ? z1 + MARGIN : z0 - MARGIN) + P[p + 3] < 0) { vis = 0; break; }
          }
          if (vis === 0) continue;
          const full = Math.ceil(nf), dd = dmin > lo ? dmin : lo;
          let cnt = full;
          if (dd > THIN0) { cnt = Math.ceil((nf > 1 ? nf : 1) * 1.43 * THIN0 / dd) + 1; if (cnt > full) cnt = full; }
          D[c] = k << sh; D[c + 1] = cnt << (2 * lv); c += 2;
        }
        CNT[l] = c;
      }
    },
    draw(pass) {
      pass.setBindGroup(1, bg);
      for (let l = 0; l < NL; l++) {
        const n = CNT[l], D = DL[l];
        if (n === 0) continue;
        pass.setPipeline(pipes[l]);
        if (l < FARL) {
          const ic = IC[l];
          pass.setIndexBuffer(ibs[l], 'uint16');
          for (let i = 0; i < n; i += 2) pass.drawIndexed(ic, D[i + 1], 0, 0, D[i]);
        } else for (let i = 0; i < n; i += 2) pass.draw(4, D[i + 1], 0, D[i]);
      }
    },
    // Renders ONLY flower head petals/bells (LODs 0..3, 0..16m) into the 384x240 hardware ID buffer!
    drawId(pass, bgOcc, checkOcc = 1) {
      pass.setBindGroup(1, bg);
      pass.setBindGroup(2, bgOcc);
      const list = checkOcc ? idPipes : idRawPipes;
      for (let l = 0; l < FARL; l++) {
        const n = CNT[l], D = DL[l];
        if (n === 0) continue;
        const off = HOFF[l], count = IC[l] - off;
        pass.setPipeline(list[l]);
        pass.setIndexBuffer(ibs[l], 'uint16');
        for (let i = 0; i < n; i += 2) pass.drawIndexed(count, D[i + 1], off, 0, D[i]);
      }
    },
  };
  ctx.lensFlowers = api;
  return api;
}
