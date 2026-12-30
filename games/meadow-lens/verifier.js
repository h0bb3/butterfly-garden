// Hardware ID-Buffer Verifier for Meadow Lens:
// Renders all 190 living fauna AND all nearby flower heads into a 384x240 r32uint+r16uint ID+Distance buffer
// tested directly against the real 4x MSAA full-res scene depth buffer (ctx.depthMSView), plus an unoccluded
// fauna ID pass for exact clearance = visiblePixels / rawPixels.
// Zero heuristic guessing: a subject can ONLY lock or score if its actual rendered pixels are visible on screen!
import { shader } from '../../src/core/gpu.js';
import { lens_verify } from '@shaders';

export const ID_W = 384, ID_H = 240;
export const N_FAUNA = 190;
export const OAK_SLOT = 190;
export const BEACON_START = 191;
export const BEACON_END = 198;
const N_META = 199;
const META_BYTES = N_META * 2 * 16;          // 6,368 bytes
const VIS_BYTES = ID_W * ID_H * 4;           // 368,640 bytes (bytesPerRow = 1536 = 6*256)
const DIST_BYTES = ID_W * ID_H * 2;          // 184,320 bytes (bytesPerRow = 768 = 3*256)
const RAW_BYTES = ID_W * ID_H * 4;           // 368,640 bytes

const BFLY_NAMES = ['Monarch', 'Blue Morpho', 'Swallowtail', 'Brimstone', 'Peacock'];
const BFLY_PTS = [220, 300, 260, 175, 235];
const DRAG_NAMES = ['Azure Dragonfly', 'Emerald Dragonfly', 'Crimson Dragonfly'];
const FLOWER_NAMES = ['Poppy', 'Cornflower', 'Ox-Eye Daisy', 'Buttercup', 'Foxglove', 'Moon-Bell'];
const FLOWER_PTS = [60, 60, 60, 60, 75, 95];

export async function createVerifier(ctx) {
  const { device, queue } = ctx;
  const TU = GPUTextureUsage, BU = GPUBufferUsage;
  const mod = shader(device, lens_verify, 'lens_verify');

  // Hardware 384x240 ID-buffer render targets (zero row padding: 1536 = 6*256, 768 = 3*256!)
  const idVisTex = device.createTexture({ size: [ID_W, ID_H], format: 'r32uint', usage: TU.RENDER_ATTACHMENT | TU.COPY_SRC });
  const idDistTex = device.createTexture({ size: [ID_W, ID_H], format: 'r16uint', usage: TU.RENDER_ATTACHMENT | TU.COPY_SRC });
  const idRawTex = device.createTexture({ size: [ID_W, ID_H], format: 'r32uint', usage: TU.RENDER_ATTACHMENT | TU.COPY_SRC });
  const idRawFlTex = device.createTexture({ size: [ID_W, ID_H], format: 'r32uint', usage: TU.RENDER_ATTACHMENT | TU.COPY_SRC });
  const idRawDistTex = device.createTexture({ size: [ID_W, ID_H], format: 'r16uint', usage: TU.RENDER_ATTACHMENT });
  const idDepthTex = device.createTexture({ size: [ID_W, ID_H], format: ctx.DEPTH, usage: TU.RENDER_ATTACHMENT });

  const visPassDesc = {
    colorAttachments: [
      { view: idVisTex.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
      { view: idDistTex.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
    ],
    depthStencilAttachment: { view: idDepthTex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
  };
  const rawPassDesc = {
    colorAttachments: [
      { view: idRawTex.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
      { view: idRawDistTex.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
    ],
    depthStencilAttachment: { view: idDepthTex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
  };
  const rawFlPassDesc = {
    colorAttachments: [
      { view: idRawFlTex.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
      { view: idRawDistTex.createView(), clearValue: { r: 0, g: 0, b: 0, a: 0 }, loadOp: 'clear', storeOp: 'store' },
    ],
    depthStencilAttachment: { view: idDepthTex.createView(), depthClearValue: 0, depthLoadOp: 'clear', depthStoreOp: 'store' },
  };

  // Analytical metadata buffers (190 fauna + Oak + 8 Moon-Bell beacons)
  const staticPts = new Float32Array(9 * 4);
  const staticBuf = device.createBuffer({ size: staticPts.byteLength, usage: BU.STORAGE | BU.COPY_DST });
  const outBuf = device.createBuffer({ size: META_BYTES, usage: BU.STORAGE | BU.COPY_SRC });

  const mkReadSlot = () => ({
    metaBuf: device.createBuffer({ size: META_BYTES, usage: BU.COPY_DST | BU.MAP_READ }),
    visBuf: device.createBuffer({ size: VIS_BYTES, usage: BU.COPY_DST | BU.MAP_READ }),
    distBuf: device.createBuffer({ size: DIST_BYTES, usage: BU.COPY_DST | BU.MAP_READ }),
    rawBuf: device.createBuffer({ size: RAW_BYTES, usage: BU.COPY_DST | BU.MAP_READ }),
    rawFlBuf: device.createBuffer({ size: RAW_BYTES, usage: BU.COPY_DST | BU.MAP_READ }),
    busy: false,
    hasId: false,
    ts: 0,
    vpW: 1440,
    vpH: 900,
  });
  const liveRing = [mkReadSlot(), mkReadSlot(), mkReadSlot()];
  const capSlot = mkReadSlot();

  const bglMeta = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'depth', multisampled: true } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });
  const bglOcc = ctx.bglIdOcc || (ctx.bglIdOcc = device.createBindGroupLayout({
    entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: 'depth', multisampled: true } }],
  }));

  const [metaPipe, floraPipe] = await Promise.all([
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bglMeta] }),
      compute: { module: mod, entryPoint: 'csVerify' },
    }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0] }),
      vertex: { module: mod, entryPoint: 'vsFlora' },
      fragment: { module: mod, entryPoint: 'fsFlora', targets: [{ format: 'rgba32float' }] },
    }),
  ]);

  // Subject metadata table (0..189 fauna, 190 Oak, 191..198 Moon-Bell beacons)
  const subjects = [];
  for (let i = 0; i < 40; i++) {
    const sp = i % 5;
    const isWhite = sp === 3 && ((i / 5 | 0) & 1) === 0;
    const name = isWhite ? 'Small White' : BFLY_NAMES[sp];
    subjects.push({
      slot: i, id: 'bf_' + i, kind: 'butterfly', sp, speciesKey: name,
      name, basePts: isWhite ? 160 : BFLY_PTS[sp],
      uvReactive: sp === 1 || sp === 2 || sp === 4 || !isWhite,
      x: 0, y: 0, z: 0, state: 0, prevState: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 8; i++) {
    const name = DRAG_NAMES[i % 3];
    subjects.push({
      slot: 40 + i, id: 'dr_' + i, kind: 'dragonfly', sp: i % 3, speciesKey: name,
      name, basePts: 290, uvReactive: false,
      x: 0, y: 0, z: 0, state: 0, prevState: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 22; i++) {
    const sw = i >= 16;
    const name = sw ? 'Barn Swallow' : 'Fork-tailed Kite';
    subjects.push({
      slot: 48 + i, id: 'bd_' + i, kind: sw ? 'swallow' : 'kite', sp: sw ? 1 : 0, speciesKey: name,
      name, basePts: sw ? 270 : 250, uvReactive: false,
      x: 0, y: 0, z: 0, state: 0, prevState: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 120; i++) {
    const hov = (i % 3) === 2;
    const name = hov ? 'Hoverfly' : 'Bumblebee';
    subjects.push({
      slot: 70 + i, id: 'be_' + i, kind: 'bee', sp: hov ? 1 : 0, speciesKey: name,
      name, basePts: hov ? 175 : 170, uvReactive: false,
      x: 0, y: 0, z: 0, state: 0, prevState: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  const oakY = ctx.heightAt(0, 0) + 8.5;
  staticPts[0] = 0; staticPts[1] = oakY; staticPts[2] = 0; staticPts[3] = 12.5;
  subjects.push({
    slot: OAK_SLOT, id: 'oak', kind: 'landmark', sp: 0, speciesKey: 'Ancient Meadow Oak',
    name: 'Ancient Meadow Oak', basePts: 140, uvReactive: false,
    x: 0, y: oakY, z: 0, state: 1, prevState: 1, sx: -1, sy: -1, px: 0, vis: 0,
  });

  // One-shot startup Moon-Bell grove scan for compass beacons
  const moonBells = [];
  {
    const W = 64, H = 64;
    const fTex = device.createTexture({ size: [W, H], format: 'rgba32float', usage: TU.RENDER_ATTACHMENT | TU.COPY_SRC });
    const fBuf = device.createBuffer({ size: W * H * 16, usage: BU.COPY_DST | BU.MAP_READ });
    const enc = device.createCommandEncoder();
    const pass = enc.beginRenderPass({ colorAttachments: [{ view: fTex.createView(), loadOp: 'clear', storeOp: 'store' }] });
    pass.setPipeline(floraPipe); pass.setBindGroup(0, ctx.bg0);
    pass.draw(3); pass.end();
    enc.copyTextureToBuffer({ texture: fTex }, { buffer: fBuf, bytesPerRow: W * 16 }, [W, H]);
    queue.submit([enc.finish()]);
    await fBuf.mapAsync(GPUMapMode.READ);
    const arr = new Float32Array(fBuf.getMappedRange()).slice();
    fBuf.unmap(); fBuf.destroy(); fTex.destroy();
    for (let k = 0; k < W * H; k++) {
      if (arr[k * 4 + 3] < 14.5) continue;
      const x = arr[k * 4], y = arr[k * 4 + 1], z = arr[k * 4 + 2];
      const r2 = x * x + z * z;
      if (r2 >= 64 && r2 <= 76 * 76) moonBells.push({ x, y, z, r2 });
    }
  }
  moonBells.sort((a, b) => a.r2 - b.r2);
  const bellGroves = [];
  for (const m of moonBells) {
    if (bellGroves.every(o => (o.x - m.x) ** 2 + (o.z - m.z) ** 2 >= 18 * 18)) {
      bellGroves.push(m);
      if (bellGroves.length >= 8) break;
    }
  }
  for (let i = 0; i < 8; i++) {
    const m = bellGroves[i], si = 1 + i;
    if (m) {
      staticPts[si * 4] = m.x; staticPts[si * 4 + 1] = m.y; staticPts[si * 4 + 2] = m.z; staticPts[si * 4 + 3] = 0.145;
    }
    subjects.push({
      slot: BEACON_START + i, id: 'mb_' + i, kind: 'moonbell', sp: 5, speciesKey: 'Moon-Bell',
      name: 'Moon-Bell', basePts: 95, uvReactive: true,
      x: m ? m.x : 0, y: m ? m.y : -100, z: m ? m.z : 0, state: m ? 1 : 0, prevState: m ? 1 : 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  queue.writeBuffer(staticBuf, 0, staticPts);

  let bgMeta = null, bgOcc = null;
  function rebuildBG() {
    if (!ctx.depthMSView || !ctx.spookBuf) return;
    bgMeta = device.createBindGroup({
      layout: bglMeta,
      entries: [
        { binding: 0, resource: { buffer: ctx.spookBuf } },
        { binding: 1, resource: ctx.depthMSView },
        { binding: 2, resource: { buffer: staticBuf } },
        { binding: 3, resource: { buffer: outBuf } },
      ],
    });
    bgOcc = device.createBindGroup({
      layout: bglOcc,
      entries: [{ binding: 0, resource: ctx.depthMSView }],
    });
  }

  // Zero-allocation pre-allocated pixel-reducer workspaces
  const fVisPx = new Uint32Array(N_FAUNA + 1);
  const fRawPx = new Uint32Array(N_FAUNA + 1);
  const fRetW = new Float32Array(N_FAUNA + 1);
  const fSumX = new Float32Array(N_FAUNA + 1);
  const fSumY = new Float32Array(N_FAUNA + 1);
  const fSumD = new Float32Array(N_FAUNA + 1);
  const fMinX = new Uint16Array(N_FAUNA + 1);
  const fMaxX = new Uint16Array(N_FAUNA + 1);
  const fMinY = new Uint16Array(N_FAUNA + 1);
  const fMaxY = new Uint16Array(N_FAUNA + 1);

  const HSIZE = 2048, HMASK = HSIZE - 1;
  const hKey = new Uint32Array(HSIZE);
  const hVisPx = new Uint32Array(HSIZE);
  const hRawPx = new Uint32Array(HSIZE);
  const hRetW = new Float32Array(HSIZE);
  const hSumX = new Float32Array(HSIZE);
  const hSumY = new Float32Array(HSIZE);
  const hSumD = new Float32Array(HSIZE);
  const hMinX = new Uint16Array(HSIZE);
  const hMaxX = new Uint16Array(HSIZE);
  const hMinY = new Uint16Array(HSIZE);
  const hMaxY = new Uint16Array(HSIZE);
  const hUsed = new Uint16Array(HSIZE);
  let hUsedCnt = 0;

  const rxLut = new Float32Array(ID_W);
  const ryLut = new Float32Array(ID_H);
  let lutW = 0, lutH = 0, minIX = 8, maxIX = ID_W - 9, minIY = 22, maxIY = 206;

  function ensureLuts(vpW, vpH) {
    if (lutW === vpW && lutH === vpH) return;
    lutW = vpW; lutH = vpH;
    const aspect = vpW / vpH;
    const cropXPad = aspect > 1.6 ? (1 - 1.6 / aspect) * 0.5 : 0;
    const cropYPad = aspect < 1.6 ? (1 - aspect / 1.6) * 0.5 : 0;
    const cw = 1 - cropXPad * 2, ch = 1 - cropYPad * 2;
    minIX = Math.max(4, Math.floor((cropXPad + 0.015) * ID_W));
    maxIX = Math.min(ID_W - 5, Math.ceil((1 - cropXPad - 0.015) * ID_W));
    minIY = Math.max(20, Math.floor((Math.max(0.085, cropYPad + 0.02)) * ID_H));
    maxIY = Math.min(208, Math.ceil((Math.min(0.865, 1 - cropYPad - 0.02)) * ID_H));
    for (let x = 0; x < ID_W; x++) {
      const u = ((x + 0.5) / ID_W - cropXPad) / cw - 0.5;
      rxLut[x] = Math.exp(-(u * u) / (0.15 * 0.15));
    }
    for (let y = 0; y < ID_H; y++) {
      const v = ((y + 0.5) / ID_H - cropYPad) / ch - 0.5;
      ryLut[y] = Math.exp(-(v * v) / (0.15 * 0.15));
    }
  }

  function applyMeta(arr, updateLive) {
    for (let i = 0; i < N_META; i++) {
      const s = subjects[i], o = i * 8;
      if (updateLive) {
        s.prevState = s.state;
        s.x = arr[o]; s.y = arr[o + 1]; s.z = arr[o + 2]; s.state = arr[o + 3];
        if (i === OAK_SLOT) {
          s.sx = arr[o + 4]; s.sy = arr[o + 5]; s.px = arr[o + 6]; s.vis = arr[o + 7];
        }
      }
    }
  }

  function reduceIdFrame(idVis, idDist, idRaw, idRawFl, metaArr, vpW, vpH) {
    ensureLuts(vpW, vpH);
    fVisPx.fill(0); fRawPx.fill(0); fRetW.fill(0); fSumX.fill(0); fSumY.fill(0); fSumD.fill(0);
    fMinX.fill(ID_W); fMaxX.fill(0); fMinY.fill(ID_H); fMaxY.fill(0);
    for (let i = 0; i < hUsedCnt; i++) { const u = hUsed[i]; hKey[u] = 0; hRawPx[u] = 0; }
    hUsedCnt = 0;

    for (let y = minIY; y <= maxIY; y++) {
      const row = y * ID_W;
      const rwy = ryLut[y];
      for (let x = minIX; x <= maxIX; x++) {
        const k = row + x;
        const id = idVis[k];
        if (id === 0) continue;
        const rw = rxLut[x] * rwy;
        const dcm = idDist[k];
        if (id <= N_FAUNA) {
          fVisPx[id]++;
          fRetW[id] += rw;
          fSumX[id] += x;
          fSumY[id] += y;
          fSumD[id] += dcm;
          if (x < fMinX[id]) fMinX[id] = x;
          if (x > fMaxX[id]) fMaxX[id] = x;
          if (y < fMinY[id]) fMinY[id] = y;
          if (y > fMaxY[id]) fMaxY[id] = y;
        } else if (id >= 0x01000000) {
          let slot = ((Math.imul(id, 2654435761) >>> 21) & HMASK);
          for (let p = 0; p < 32; p++) {
            const cur = hKey[slot];
            if (cur === id) {
              hVisPx[slot]++;
              hRetW[slot] += rw;
              hSumX[slot] += x;
              hSumY[slot] += y;
              hSumD[slot] += dcm;
              if (x < hMinX[slot]) hMinX[slot] = x;
              if (x > hMaxX[slot]) hMaxX[slot] = x;
              if (y < hMinY[slot]) hMinY[slot] = y;
              if (y > hMaxY[slot]) hMaxY[slot] = y;
              break;
            }
            if (cur === 0) {
              hKey[slot] = id;
              hVisPx[slot] = 1;
              hRetW[slot] = rw;
              hSumX[slot] = x;
              hSumY[slot] = y;
              hSumD[slot] = dcm;
              hMinX[slot] = hMaxX[slot] = x;
              hMinY[slot] = hMaxY[slot] = y;
              hUsed[hUsedCnt++] = slot;
              break;
            }
            slot = (slot + 1) & HMASK;
          }
        }
      }
    }

    for (let y = minIY; y <= maxIY; y++) {
      const row = y * ID_W;
      for (let x = minIX; x <= maxIX; x++) {
        const k = row + x;
        const id = idRaw[k];
        if (id > 0 && id <= N_FAUNA) fRawPx[id]++;
        const fid = idRawFl[k];
        if (fid >= 0x01000000) {
          let slot = ((Math.imul(fid, 2654435761) >>> 21) & HMASK);
          for (let p = 0; p < 32; p++) {
            const cur = hKey[slot];
            if (cur === fid) { hRawPx[slot]++; break; }
            if (cur === 0) break;
            slot = (slot + 1) & HMASK;
          }
        }
      }
    }

    const aspect = vpW / vpH;
    const areaScale = aspect * (900 * 900 / (ID_W * ID_H)); // 14.0625 at 16:10 (1440x900)
    const items = [];

    // 1. Living Fauna (1..190) — strictly from actual visible pixels!
    for (let id = 1; id <= N_FAUNA; id++) {
      const vp = fVisPx[id];
      if (vp < 8) continue;
      const s = subjects[id - 1];
      const rp = Math.max(vp, fRawPx[id]);
      const vis = Math.min(1.0, vp / rp);
      const px = Math.sqrt((vp * areaScale) / 0.45);
      const sx = (fSumX[id] / vp + 0.5) / ID_W;
      const sy = (fSumY[id] / vp + 0.5) / ID_H;
      const bw = (fMaxX[id] - fMinX[id] + 1) * (900 / ID_H) * (aspect / 1.6);
      const bh = (fMaxY[id] - fMinY[id] + 1) * (900 / ID_H);
      const boxPx = Math.max(bw, bh, px);
      const dist = (fSumD[id] / vp) * 0.01;
      const edgeTouch = (fMinX[id] <= minIX + 3 || fMaxX[id] >= maxIX - 3 || fMinY[id] <= minIY + 2 || fMaxY[id] >= maxIY - 2);
      const mo = (id - 1) * 8;
      const state = metaArr ? metaArr[mo + 3] : s.state;
      items.push({
        ref: s, id: s.id, name: s.name, kind: s.kind, sp: s.sp, speciesKey: s.speciesKey,
        basePts: s.basePts, uvReactive: s.uvReactive,
        sx, sy, px, boxPx, vis, dist, retW: fRetW[id], visPx: vp, rawPx: rp, edgeTouch,
        state, prevState: s.prevState,
      });
    }

    // 2. Real Flowers & Moon-Bells (>= 0x01000000) — strictly from actual visible petal pixels!
    for (let i = 0; i < hUsedCnt; i++) {
      const slot = hUsed[i];
      const vp = hVisPx[slot];
      if (vp < 30) continue;
      const fid = hKey[slot];
      const sp = (fid >>> 21) & 7;
      if (sp > 5) continue;
      const uid = fid & 0x1FFFFF;
      const dist = (hSumD[slot] / vp) * 0.01;
      if (dist > 11.0) continue;
      const px = Math.sqrt((vp * areaScale) / 0.50);
      const sx = (hSumX[slot] / vp + 0.5) / ID_W;
      const sy = (hSumY[slot] / vp + 0.5) / ID_H;
      const bw = (hMaxX[slot] - hMinX[slot] + 1) * (900 / ID_H) * (aspect / 1.6);
      const bh = (hMaxY[slot] - hMinY[slot] + 1) * (900 / ID_H);
      const boxPx = Math.max(bw, bh, px);
      const rp = Math.max(vp, hRawPx[slot]);
      // Exact pixel-true clearance: visible petal pixels / unoccluded petal pixels (zero bbox distortion on arching Moon-Bells!)
      const vis = Math.min(1.0, vp / rp);
      const edgeTouch = (hMinX[slot] <= minIX + 3 || hMaxX[slot] >= maxIX - 3 || hMinY[slot] <= minIY + 2 || hMaxY[slot] >= maxIY - 2);
      const name = FLOWER_NAMES[sp];
      const kind = sp === 5 ? 'moonbell' : 'flower';
      const idStr = `fl_${sp}_${uid}`;
      items.push({
        ref: { basePts: FLOWER_PTS[sp] }, id: idStr, name, kind, sp, speciesKey: name,
        basePts: FLOWER_PTS[sp], uvReactive: true,
        sx, sy, px, boxPx, vis, dist, retW: hRetW[slot], visPx: vp, rawPx: rp, edgeTouch,
        state: 1, prevState: 1,
      });
    }

    // 3. Ancient Meadow Oak (slot 190)
    const oo = OAK_SLOT * 8;
    const osx = metaArr ? metaArr[oo + 4] : subjects[OAK_SLOT].sx;
    const osy = metaArr ? metaArr[oo + 5] : subjects[OAK_SLOT].sy;
    const opx = metaArr ? metaArr[oo + 6] : subjects[OAK_SLOT].px;
    const ovis = metaArr ? metaArr[oo + 7] : subjects[OAK_SLOT].vis;
    if (ovis >= 0.22 && opx >= 140 && osx > 0.06 && osx < 0.94 && osy > 0.09 && osy < 0.86) {
      const oak = subjects[OAK_SLOT];
      const ox = metaArr ? metaArr[oo] : oak.x;
      const oy = metaArr ? metaArr[oo + 1] : oak.y;
      const oz = metaArr ? metaArr[oo + 2] : oak.z;
      const dist = Math.hypot(ox - ctx.cam[0], oy - ctx.cam[1], oz - ctx.cam[2]);
      if (dist >= 14.0 && dist <= 95.0) {
        const dc = Math.hypot(osx - 0.5, osy - 0.5);
        items.push({
          ref: oak, id: 'oak', name: oak.name, kind: 'landmark', sp: 0, speciesKey: oak.speciesKey,
          basePts: oak.basePts, uvReactive: false,
          sx: osx, sy: osy, px: opx, boxPx: opx, vis: ovis, dist,
          retW: Math.exp(-(dc * dc) / (0.18 * 0.18)) * 60, visPx: 400, rawPx: 400, edgeTouch: false,
          state: 1, prevState: 1,
        });
      }
    }

    return items;
  }

  function encodeMetaAndId(enc, slot, runId) {
    const cp = enc.beginComputePass();
    cp.setPipeline(metaPipe);
    cp.setBindGroup(0, ctx.bg0);
    cp.setBindGroup(1, bgMeta);
    cp.dispatchWorkgroups(4);
    cp.end();
    enc.copyBufferToBuffer(outBuf, 0, slot.metaBuf, 0, META_BYTES);

    slot.hasId = false;
    if (runId && ctx.lensFauna && ctx.lensFlowers && bgOcc) {
      // Pass 1: Occluded ID + Distance (all 190 fauna + all nearby flower heads tested against real 4x MSAA depthMS!)
      const pVis = enc.beginRenderPass(visPassDesc);
      pVis.setBindGroup(0, ctx.bg0);
      ctx.lensFauna.drawId(pVis, bgOcc, 1);
      ctx.lensFlowers.drawId(pVis, bgOcc, 1);
      pVis.end();

      // Pass 2: Unoccluded Fauna ID (exact expected pixel area for fauna clearance = visPx / rawPx!)
      const pRaw = enc.beginRenderPass(rawPassDesc);
      pRaw.setBindGroup(0, ctx.bg0);
      ctx.lensFauna.drawId(pRaw, bgOcc, 0);
      pRaw.end();

      // Pass 3: Unoccluded Flower Head ID (exact expected pixel area for flower/Moon-Bell clearance!)
      const pRawFl = enc.beginRenderPass(rawFlPassDesc);
      pRawFl.setBindGroup(0, ctx.bg0);
      ctx.lensFlowers.drawId(pRawFl, bgOcc, 0);
      pRawFl.end();

      enc.copyTextureToBuffer({ texture: idVisTex }, { buffer: slot.visBuf, bytesPerRow: ID_W * 4 }, [ID_W, ID_H]);
      enc.copyTextureToBuffer({ texture: idDistTex }, { buffer: slot.distBuf, bytesPerRow: ID_W * 2 }, [ID_W, ID_H]);
      enc.copyTextureToBuffer({ texture: idRawTex }, { buffer: slot.rawBuf, bytesPerRow: ID_W * 4 }, [ID_W, ID_H]);
      enc.copyTextureToBuffer({ texture: idRawFlTex }, { buffer: slot.rawFlBuf, bytesPerRow: ID_W * 4 }, [ID_W, ID_H]);
      slot.hasId = true;
    }
    slot.vpW = ctx.width || 1440;
    slot.vpH = ctx.height || 900;
    slot.ts = ctx.time;
    slot.busy = true;
  }

  let ringIdx = 0, pendingLive = null, liveIdTick = 0, sampleTime = ctx.time, idTime = ctx.time;
  let liveItems = [];

  const api = {
    name: 'lens_verify',
    order: 95,
    subjects,
    bellGroves,
    sampleTime: ctx.time,      // when the places and states (the metadata) were read
    idTime: ctx.time,          // when the pixels (liveItems) were
    get liveItems() { return liveItems; },
    isCaptureBusy() { return capSlot.busy; },
    resize() { rebuildBG(); },
    volumetric(enc) {
      if (ctx._capturing) return;
      if (!bgMeta) rebuildBG();
      if (!bgMeta) return;
      let free = null;
      for (let k = 0; k < 3; k++) {
        const c = liveRing[(ringIdx + k) % 3];
        if (!c.busy) { free = c; ringIdx = (ringIdx + k + 1) % 3; break; }
      }
      if (!free) return;
      const runId = (liveIdTick++ & 1) === 0;
      encodeMetaAndId(enc, free, runId);
      pendingLive = free;
    },
    afterSubmit() {
      if (!pendingLive) return;
      const slot = pendingLive;
      pendingLive = null;
      const maps = slot.hasId
        ? [slot.metaBuf.mapAsync(GPUMapMode.READ), slot.visBuf.mapAsync(GPUMapMode.READ), slot.distBuf.mapAsync(GPUMapMode.READ), slot.rawBuf.mapAsync(GPUMapMode.READ), slot.rawFlBuf.mapAsync(GPUMapMode.READ)]
        : [slot.metaBuf.mapAsync(GPUMapMode.READ)];
      Promise.all(maps).then(() => {
        const metaArr = new Float32Array(slot.metaBuf.getMappedRange());
        // The metadata and the pixels each keep a clock of their own: a newer reply with metadata only used to make
        // an older reply's pixels count as stale, and they were thrown away.
        if (slot.ts >= sampleTime - 0.001) {
          applyMeta(metaArr, true);
          sampleTime = slot.ts;
          api.sampleTime = slot.ts;
        }
        if (slot.hasId && slot.ts >= idTime - 0.001) {
          const idVis = new Uint32Array(slot.visBuf.getMappedRange());
          const idDist = new Uint16Array(slot.distBuf.getMappedRange());
          const idRaw = new Uint32Array(slot.rawBuf.getMappedRange());
          const idRawFl = new Uint32Array(slot.rawFlBuf.getMappedRange());
          liveItems = reduceIdFrame(idVis, idDist, idRaw, idRawFl, metaArr, slot.vpW, slot.vpH);
          idTime = slot.ts;
          api.idTime = slot.ts;
        }
        slot.metaBuf.unmap();
        if (slot.hasId) { slot.visBuf.unmap(); slot.distBuf.unmap(); slot.rawBuf.unmap(); slot.rawFlBuf.unmap(); }
        slot.busy = false;
      }).catch(() => {
        try { slot.metaBuf.unmap(); } catch (_) {}
        if (slot.hasId) {
          try { slot.visBuf.unmap(); } catch (_) {}
          try { slot.distBuf.unmap(); } catch (_) {}
          try { slot.rawBuf.unmap(); } catch (_) {}
          try { slot.rawFlBuf.unmap(); } catch (_) {}
        }
        slot.busy = false;
      });
    },
    encodeCapture(enc) {
      if (!bgMeta) rebuildBG();
      if (!bgMeta || capSlot.busy) return false;
      encodeMetaAndId(enc, capSlot, true);
      return true;
    },
    async readCapture() {
      if (!capSlot.busy) throw new Error('No pending capture');
      try {
        await Promise.all([
          capSlot.metaBuf.mapAsync(GPUMapMode.READ),
          capSlot.visBuf.mapAsync(GPUMapMode.READ),
          capSlot.distBuf.mapAsync(GPUMapMode.READ),
          capSlot.rawBuf.mapAsync(GPUMapMode.READ),
          capSlot.rawFlBuf.mapAsync(GPUMapMode.READ),
        ]);
        const metaArr = new Float32Array(capSlot.metaBuf.getMappedRange());
        const idVis = new Uint32Array(capSlot.visBuf.getMappedRange());
        const idDist = new Uint16Array(capSlot.distBuf.getMappedRange());
        const idRaw = new Uint32Array(capSlot.rawBuf.getMappedRange());
        const idRawFl = new Uint32Array(capSlot.rawFlBuf.getMappedRange());
        const items = reduceIdFrame(idVis, idDist, idRaw, idRawFl, metaArr, capSlot.vpW, capSlot.vpH);
        capSlot.metaBuf.unmap(); capSlot.visBuf.unmap(); capSlot.distBuf.unmap(); capSlot.rawBuf.unmap(); capSlot.rawFlBuf.unmap();
        capSlot.busy = false;
        return items;
      } catch (e) {
        try { capSlot.metaBuf.unmap(); } catch (_) {}
        try { capSlot.visBuf.unmap(); } catch (_) {}
        try { capSlot.distBuf.unmap(); } catch (_) {}
        try { capSlot.rawBuf.unmap(); } catch (_) {}
        try { capSlot.rawFlBuf.unmap(); } catch (_) {}
        capSlot.busy = false;
        throw e;
      }
    },
    async verifyNow(encOptional) {
      if (!bgMeta) rebuildBG();
      if (!bgMeta) return liveItems;
      const tmp = mkReadSlot();
      const enc = encOptional || device.createCommandEncoder();
      encodeMetaAndId(enc, tmp, true);
      if (!encOptional) queue.submit([enc.finish()]);
      await Promise.all([
        tmp.metaBuf.mapAsync(GPUMapMode.READ),
        tmp.visBuf.mapAsync(GPUMapMode.READ),
        tmp.distBuf.mapAsync(GPUMapMode.READ),
        tmp.rawBuf.mapAsync(GPUMapMode.READ),
        tmp.rawFlBuf.mapAsync(GPUMapMode.READ),
      ]);
      const metaArr = new Float32Array(tmp.metaBuf.getMappedRange());
      applyMeta(metaArr, true);
      liveItems = reduceIdFrame(
        new Uint32Array(tmp.visBuf.getMappedRange()),
        new Uint16Array(tmp.distBuf.getMappedRange()),
        new Uint32Array(tmp.rawBuf.getMappedRange()),
        new Uint32Array(tmp.rawFlBuf.getMappedRange()),
        metaArr, tmp.vpW, tmp.vpH
      );
      tmp.metaBuf.unmap(); tmp.visBuf.unmap(); tmp.distBuf.unmap(); tmp.rawBuf.unmap(); tmp.rawFlBuf.unmap();
      tmp.metaBuf.destroy(); tmp.visBuf.destroy(); tmp.distBuf.destroy(); tmp.rawBuf.destroy(); tmp.rawFlBuf.destroy();
      return liveItems;
    },
  };
  ctx.verifier = api;
  return api;
}
