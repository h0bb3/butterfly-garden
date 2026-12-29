// GPU Subject Verifier for Meadow Lens:
// Runs csVerify right after the main render pass against the live MSAA hardware depth buffer (ctx.depthMSView),
// producing 100% pixel-honest screen coordinates, apparent pixel diameter, and unoccluded visibility for all 128 subjects.
import { shader } from '../../src/core/gpu.js';
import { lens_verify } from '@shaders';

export const N_VER = 128;
const BFLY_NAMES = ['Monarch', 'Blue Morpho', 'Swallowtail', 'Brimstone', 'Peacock'];
const BFLY_PTS = [220, 330, 280, 165, 240];
const DRAG_NAMES = ['Azure Dragonfly', 'Emerald Dragonfly', 'Crimson Dragonfly'];
const FLOWER_NAMES = ['Poppy Drift', 'Cornflower Patch', 'Ox-Eye Daisies', 'Buttercup Meadow', 'Foxglove Spire', 'Rare Moon-Bell'];

export async function createVerifier(ctx) {
  const { device, queue } = ctx;
  const mod = shader(device, lens_verify, 'lens_verify');

  // 26 static slots (indices 94..119):
  //   94: Ancient Meadow Oak
  //   95..102: 8 genuinely scarce Rare Moon-Bell sanctuaries (spaced >= 18m apart across meadow)
  //  103..119: 17 lush wildflower patch centers
  const staticPts = new Float32Array(26 * 4);
  const staticBuf = device.createBuffer({ size: staticPts.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const outBuf = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  const rbLiveA = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const rbLiveB = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  const rbSnap = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });

  const bglVerify = device.createBindGroupLayout({
    entries: [
      { binding: 0, visibility: GPUShaderStage.COMPUTE, buffer: {} },
      { binding: 1, visibility: GPUShaderStage.COMPUTE, texture: { sampleType: 'depth', multisampled: true } },
      { binding: 2, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'read-only-storage' } },
      { binding: 3, visibility: GPUShaderStage.COMPUTE, buffer: { type: 'storage' } },
    ],
  });

  const [verifyPipe, floraPipe] = await Promise.all([
    device.createComputePipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bglVerify] }),
      compute: { module: mod, entryPoint: 'csVerify' },
    }),
    device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0] }),
      vertex: { module: mod, entryPoint: 'vsFlora' },
      fragment: { module: mod, entryPoint: 'fsFlora', targets: [{ format: 'rgba32float' }] },
    }),
  ]);

  // Build metadata for all 128 subject slots
  const subjects = [];
  for (let i = 0; i < 40; i++) {
    const sp = i % 5;
    const isWhite = sp === 3 && ((i / 5 | 0) & 1) === 0;
    const name = isWhite ? 'Small White' : BFLY_NAMES[sp];
    subjects.push({
      slot: i, id: 'bf_' + i, kind: 'butterfly', sp, speciesKey: name,
      name, basePts: isWhite ? 150 : BFLY_PTS[sp],
      uvReactive: sp === 1 || sp === 2 || sp === 4 || !isWhite,
      x: 0, y: 0, z: 0, state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 8; i++) {
    const name = DRAG_NAMES[i % 3];
    subjects.push({
      slot: 40 + i, id: 'dr_' + i, kind: 'dragonfly', sp: i % 3, speciesKey: name,
      name, basePts: 300, uvReactive: false,
      x: 0, y: 0, z: 0, state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 22; i++) {
    const sw = i >= 16;
    const name = sw ? 'Barn Swallow' : 'Fork-tailed Kite';
    subjects.push({
      slot: 48 + i, id: 'bd_' + i, kind: sw ? 'swallow' : 'kite', sp: sw ? 1 : 0, speciesKey: name,
      name, basePts: sw ? 260 : 280, uvReactive: false,
      x: 0, y: 0, z: 0, state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 24; i++) {
    const hov = ((i * 5) % 3) === 2;
    const name = hov ? 'Hoverfly' : 'Bumblebee';
    subjects.push({
      slot: 70 + i, id: 'be_' + i, kind: 'bee', sp: hov ? 1 : 0, speciesKey: name,
      name, basePts: hov ? 155 : 150, uvReactive: false,
      x: 0, y: 0, z: 0, state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }

  // Startup flora scan (64 x 64) using exact cellPeak(tc)
  const oakY = ctx.heightAt(0, 0) + 8.5;
  staticPts[0] = 0; staticPts[1] = oakY; staticPts[2] = 0; staticPts[3] = 12.5;
  subjects.push({
    slot: 94, id: 'oak', kind: 'landmark', sp: 0, speciesKey: 'Ancient Meadow Oak',
    name: 'Ancient Meadow Oak', basePts: 190, uvReactive: false,
    x: 0, y: oakY, z: 0, state: 1, sx: -1, sy: -1, px: 0, vis: 0,
  });

  const moonBells = [], patches = [];
  {
    const W = 64, H = 64;
    const fTex = device.createTexture({ size: [W, H], format: 'rgba32float', usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC });
    const fBuf = device.createBuffer({ size: W * H * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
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
      const w = arr[k * 4 + 3];
      if (w < 0) continue;
      const x = arr[k * 4], y = arr[k * 4 + 1], z = arr[k * 4 + 2];
      const r2 = x * x + z * z;
      if (r2 < 64 || r2 > 76 * 76) continue;
      if (w >= 14.5) {
        moonBells.push({ x, y, z, r2 });
      } else {
        const sp = Math.floor(w) % 5;
        patches.push({ x, y, z, sp, r2 });
      }
    }
  }
  // Pick 8 well-separated iconic Moon-Bell sanctuaries (spaced >= 18m so Moon-Bells feel genuinely scarce & special!)
  moonBells.sort((a, b) => a.r2 - b.r2);
  const rareBells = [];
  for (const m of moonBells) {
    if (rareBells.every(o => (o.x - m.x) ** 2 + (o.z - m.z) ** 2 >= 18 * 18)) {
      rareBells.push(m);
      if (rareBells.length >= 8) break;
    }
  }
  // Pick 17 diverse flower patches spaced >= 14m apart
  patches.sort((a, b) => a.r2 - b.r2);
  const keptPatches = [];
  for (const p of patches) {
    if (keptPatches.every(o => (o.x - p.x) ** 2 + (o.z - p.z) ** 2 >= 14 * 14)) {
      keptPatches.push(p);
      if (keptPatches.length >= 17) break;
    }
  }

  for (let i = 0; i < 8; i++) {
    const m = rareBells[i];
    const si = 1 + i;
    if (m) {
      staticPts[si * 4] = m.x; staticPts[si * 4 + 1] = m.y; staticPts[si * 4 + 2] = m.z; staticPts[si * 4 + 3] = 0.28;
    }
    subjects.push({
      slot: 95 + i, id: 'mb_' + i, kind: 'moonbell', sp: 5, speciesKey: 'Rare Moon-Bell',
      name: 'Rare Moon-Bell', basePts: 340, uvReactive: true,
      x: m ? m.x : 0, y: m ? m.y : -100, z: m ? m.z : 0, state: m ? 1 : 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 17; i++) {
    const p = keptPatches[i];
    const si = 9 + i;
    const sp = p ? p.sp : 0;
    if (p) {
      staticPts[si * 4] = p.x; staticPts[si * 4 + 1] = p.y; staticPts[si * 4 + 2] = p.z; staticPts[si * 4 + 3] = 0.65;
    }
    const name = FLOWER_NAMES[sp];
    subjects.push({
      slot: 103 + i, id: 'fl_' + i, kind: 'flower', sp, speciesKey: name,
      name, basePts: sp === 4 ? 190 : 140, uvReactive: true,
      x: p ? p.x : 0, y: p ? p.y : -100, z: p ? p.z : 0, state: p ? 1 : 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  // 8 dynamic nearby Moon-Bell slots (120..127) — guarantees ANY close Moon-Bell anywhere in the meadow is detected!
  for (let i = 0; i < 8; i++) {
    subjects.push({
      slot: 120 + i, id: 'mb_loc_' + i, kind: 'moonbell', sp: 5, speciesKey: 'Rare Moon-Bell',
      name: 'Rare Moon-Bell', basePts: 340, uvReactive: true,
      x: 0, y: -100, z: 0, state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  queue.writeBuffer(staticBuf, 0, staticPts);

  let bgVerify = null;
  function rebuildBG() {
    if (!ctx.depthMSView || !ctx.spookBuf) return;
    bgVerify = device.createBindGroup({
      layout: bglVerify,
      entries: [
        { binding: 0, resource: { buffer: ctx.spookBuf } },
        { binding: 1, resource: ctx.depthMSView },
        { binding: 2, resource: { buffer: staticBuf } },
        { binding: 3, resource: { buffer: outBuf } },
      ],
    });
  }

  function applyArr(arr) {
    for (let i = 0; i < N_VER; i++) {
      const s = subjects[i], o = i * 8;
      s.x = arr[o]; s.y = arr[o + 1]; s.z = arr[o + 2]; s.state = arr[o + 3];
      s.sx = arr[o + 4]; s.sy = arr[o + 5]; s.px = arr[o + 6]; s.vis = arr[o + 7];
    }
  }

  let liveBusy = false, useA = true, lastLiveT = -99;
  let snapPendingCb = null, snapMapped = false;

  const api = {
    name: 'lens_verify',
    order: 95,
    subjects,
    rareBells,
    requestSnapVerify(cb) { snapPendingCb = cb; },
    resize() { rebuildBG(); },
    volumetric(enc) {
      if (!bgVerify) rebuildBG();
      if (!bgVerify) return;
      const wantSnap = snapPendingCb !== null && !snapMapped;
      const wantLive = !wantSnap && !liveBusy && Math.abs(ctx.time - lastLiveT) >= 0.09;
      if (!wantSnap && !wantLive) return;

      const cp = enc.beginComputePass();
      cp.setPipeline(verifyPipe);
      cp.setBindGroup(0, ctx.bg0);
      cp.setBindGroup(1, bgVerify);
      cp.dispatchWorkgroups(2); // 2 * 64 = 128 threads
      cp.end();

      if (wantSnap) {
        enc.copyBufferToBuffer(outBuf, 0, rbSnap, 0, N_VER * 2 * 16);
        snapMapped = true;
      } else if (wantLive) {
        const rb = useA ? rbLiveA : rbLiveB;
        useA = !useA;
        liveBusy = true;
        lastLiveT = ctx.time;
        enc.copyBufferToBuffer(outBuf, 0, rb, 0, N_VER * 2 * 16);
        api._pendingLive = rb;
      }
    },
    afterSubmit() {
      if (snapMapped && snapPendingCb) {
        const cb = snapPendingCb;
        snapPendingCb = null;
        rbSnap.mapAsync(GPUMapMode.READ).then(() => {
          const copy = new Float32Array(rbSnap.getMappedRange()).slice();
          rbSnap.unmap();
          snapMapped = false;
          applyArr(copy);
          cb(subjects);
        }).catch(() => { snapMapped = false; });
      }
      if (api._pendingLive) {
        const rb = api._pendingLive;
        api._pendingLive = null;
        rb.mapAsync(GPUMapMode.READ).then(() => {
          applyArr(new Float32Array(rb.getMappedRange()));
          rb.unmap();
          liveBusy = false;
        }).catch(() => { liveBusy = false; });
      }
    },
    // Synchronous GPU verification for deterministic startup/capture
    async verifyNow(encOptional) {
      if (!bgVerify) rebuildBG();
      if (!bgVerify) return subjects;
      const tmp = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
      const enc = encOptional || device.createCommandEncoder();
      const cp = enc.beginComputePass();
      cp.setPipeline(verifyPipe); cp.setBindGroup(0, ctx.bg0); cp.setBindGroup(1, bgVerify);
      cp.dispatchWorkgroups(2); cp.end();
      enc.copyBufferToBuffer(outBuf, 0, tmp, 0, N_VER * 2 * 16);
      if (!encOptional) queue.submit([enc.finish()]);
      await tmp.mapAsync(GPUMapMode.READ);
      applyArr(new Float32Array(tmp.getMappedRange()));
      tmp.unmap(); tmp.destroy();
      return subjects;
    },
  };
  ctx.verifier = api;
  return api;
}
