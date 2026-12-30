// GPU Subject Verifier for Meadow Lens:
// Runs csVerify every frame (3-buffer ring!) against the live 4x MSAA hardware depth buffer (ctx.depthMSView).
// Slots 0..93: living fauna; 94: Ancient Oak; 95..102: 8 Moon-Bell compass beacons;
// Slots 103..127: 25 dynamic REAL flower blossoms (exact heads, ducking, & unique plant IDs!).
import { shader } from '../../src/core/gpu.js';
import { lens_verify } from '@shaders';

export const N_VER = 128;
const BFLY_NAMES = ['Monarch', 'Blue Morpho', 'Swallowtail', 'Brimstone', 'Peacock'];
const BFLY_PTS = [220, 300, 260, 175, 235];
const BFLY_FLY_DIAM = [0.102, 0.140, 0.109, 0.069, 0.076];
const BFLY_SIT_DIAM = [0.072, 0.098, 0.076, 0.050, 0.055];
const DRAG_NAMES = ['Azure Dragonfly', 'Emerald Dragonfly', 'Crimson Dragonfly'];
const FLOWER_NAMES = ['Poppy', 'Cornflower', 'Ox-Eye Daisy', 'Buttercup', 'Foxglove', 'Moon-Bell'];
const FLOWER_PTS = [60, 60, 60, 60, 75, 95];
const FLOWER_DIAMS = [0.135, 0.092, 0.100, 0.078, 0.175, 0.145];

export async function createVerifier(ctx) {
  const { device, queue } = ctx;
  const mod = shader(device, lens_verify, 'lens_verify');

  // 9 static slots (indices 94..102): Ancient Meadow Oak + 8 Moon-Bell grove beacons
  const staticPts = new Float32Array(9 * 4);
  const staticBuf = device.createBuffer({ size: staticPts.byteLength, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST });
  const outBuf = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC });
  // 3-buffer ring for zero-skip per-frame live verification + dedicated capture-frame readback buffer
  const rbRing = [0, 1, 2].map(() => ({
    buf: device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }),
    busy: false,
    ts: 0,
  }));
  const captureBuf = device.createBuffer({ size: N_VER * 2 * 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ });
  let captureBusy = false;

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

  const subjects = [];
  for (let i = 0; i < 40; i++) {
    const sp = i % 5;
    const isWhite = sp === 3 && ((i / 5 | 0) & 1) === 0;
    const name = isWhite ? 'Small White' : BFLY_NAMES[sp];
    subjects.push({
      slot: i, id: 'bf_' + i, kind: 'butterfly', sp, speciesKey: name,
      name, basePts: isWhite ? 160 : BFLY_PTS[sp],
      diamFly: BFLY_FLY_DIAM[sp], diamSit: BFLY_SIT_DIAM[sp], diam: BFLY_FLY_DIAM[sp],
      uvReactive: sp === 1 || sp === 2 || sp === 4 || !isWhite,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 8; i++) {
    const name = DRAG_NAMES[i % 3];
    subjects.push({
      slot: 40 + i, id: 'dr_' + i, kind: 'dragonfly', sp: i % 3, speciesKey: name,
      name, basePts: 290, diam: 0.095, uvReactive: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 22; i++) {
    const sw = i >= 16;
    const name = sw ? 'Barn Swallow' : 'Fork-tailed Kite';
    subjects.push({
      slot: 48 + i, id: 'bd_' + i, kind: sw ? 'swallow' : 'kite', sp: sw ? 1 : 0, speciesKey: name,
      name, basePts: sw ? 270 : 250, diam: sw ? 0.30 : 1.65, uvReactive: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  for (let i = 0; i < 24; i++) {
    const hov = ((i * 5) % 3) === 2;
    const name = hov ? 'Hoverfly' : 'Bumblebee';
    subjects.push({
      slot: 70 + i, id: 'be_' + i, kind: 'bee', sp: hov ? 1 : 0, speciesKey: name,
      name, basePts: hov ? 175 : 170, diam: 0.046, uvReactive: false,
      x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0,
      state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }

  const oakY = ctx.heightAt(0, 0) + 8.5;
  staticPts[0] = 0; staticPts[1] = oakY; staticPts[2] = 0; staticPts[3] = 12.5;
  subjects.push({
    slot: 94, id: 'oak', kind: 'landmark', sp: 0, speciesKey: 'Ancient Meadow Oak',
    name: 'Ancient Meadow Oak', basePts: 140, diam: 12.5, uvReactive: false,
    x: 0, y: oakY, z: 0, vx: 0, vy: 0, vz: 0,
    state: 1, sx: -1, sy: -1, px: 0, vis: 0,
  });

  // One-shot Moon-Bell grove scan for compass beacons
  const moonBells = [];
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
    const m = bellGroves[i];
    const si = 1 + i;
    if (m) {
      staticPts[si * 4] = m.x; staticPts[si * 4 + 1] = m.y; staticPts[si * 4 + 2] = m.z; staticPts[si * 4 + 3] = 0.145;
    }
    subjects.push({
      slot: 95 + i, id: 'mb_' + i, kind: 'moonbell', sp: 5, speciesKey: 'Moon-Bell',
      name: 'Moon-Bell', basePts: 95, diam: 0.145, uvReactive: true,
      x: m ? m.x : 0, y: m ? m.y : -100, z: m ? m.z : 0, vx: 0, vy: 0, vz: 0,
      state: m ? 1 : 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  // 25 dynamic real-flower probe slots (103..127)
  for (let i = 0; i < 25; i++) {
    subjects.push({
      slot: 103 + i, id: 'fl_dyn_' + i, kind: 'flower', sp: 0, speciesKey: 'Poppy',
      name: 'Poppy', basePts: 60, diam: 0.12, uvReactive: true,
      x: 0, y: -100, z: 0, vx: 0, vy: 0, vz: 0,
      state: 0, sx: -1, sy: -1, px: 0, vis: 0,
    });
  }
  queue.writeBuffer(staticBuf, 0, staticPts);

  const captureSubjects = subjects.map(s => ({ ...s }));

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

  function applyInto(target, arr, tStamp, updateVel) {
    const dt = tStamp - sampleTime;
    const canVel = updateVel && dt > 0.004 && dt < 0.6;
    for (let i = 0; i < N_VER; i++) {
      const s = target[i], o = i * 8;
      const nx = arr[o], ny = arr[o + 1], nz = arr[o + 2], nst = arr[o + 3];
      if (canVel && i < 94) {
        const vx = (nx - s.x) / dt, vy = (ny - s.y) / dt, vz = (nz - s.z) / dt;
        if (vx * vx + vy * vy + vz * vz < 900) {
          s.vx = s.vx * 0.25 + vx * 0.75;
          s.vy = s.vy * 0.25 + vy * 0.75;
          s.vz = s.vz * 0.25 + vz * 0.75;
        } else {
          s.vx = s.vy = s.vz = 0;
        }
      } else if (updateVel) {
        s.vx = s.vy = s.vz = 0;
      }
      s.prevState = updateVel ? s.state : subjects[i].prevState;
      s.x = nx; s.y = ny; s.z = nz; s.state = nst;
      if (s.kind === 'butterfly') {
        s.diam = nst >= 1.0 ? s.diamSit : s.diamFly;
      } else if (i >= 103) {
        if (nst >= 1.0) {
          const enc = Math.round(nst - 1.0);
          const sp = Math.min(5, Math.max(0, Math.floor(enc / 16384)));
          const uid = enc % 16384;
          s.sp = sp;
          s.kind = sp === 5 ? 'moonbell' : 'flower';
          s.name = FLOWER_NAMES[sp];
          s.speciesKey = FLOWER_NAMES[sp];
          s.basePts = FLOWER_PTS[sp];
          // Recover exact real plant diameter (incl. size variation & near-eye ducking) from GPU pxDiam for HUD/capture parity!
          const pxD = arr[o + 6];
          const cw = ctx.G[3] * nx + ctx.G[7] * ny + ctx.G[11] * nz + ctx.G[15];
          const tanH = Math.max(ctx.G[111], 1e-4);
          const rawD = (pxD > 1 && cw > 0.12) ? (pxD / 900) * (2 * cw * tanH) : FLOWER_DIAMS[sp];
          s.diam = Math.max(FLOWER_DIAMS[sp] * 0.45, Math.min(FLOWER_DIAMS[sp] * 1.22, rawD));
          s.id = `fl_${sp}_${uid}`;
        } else {
          s.state = 0;
        }
      }
      s.sx = arr[o + 4]; s.sy = arr[o + 5]; s.px = arr[o + 6]; s.vis = arr[o + 7];
    }
  }

  let sampleTime = ctx.time;
  function applyArr(arr, tStamp) {
    applyInto(subjects, arr, tStamp, true);
    sampleTime = tStamp;
    api.sampleTime = tStamp;
  }

  let ringIdx = 0;
  let pendingLiveSlot = null;

  const api = {
    name: 'lens_verify',
    order: 95,
    subjects,
    bellGroves,
    sampleTime: ctx.time,
    resize() { rebuildBG(); },
    volumetric(enc) {
      if (!bgVerify) rebuildBG();
      if (!bgVerify) return;
      let freeSlot = null;
      for (let k = 0; k < 3; k++) {
        const cand = rbRing[(ringIdx + k) % 3];
        if (!cand.busy) { freeSlot = cand; ringIdx = (ringIdx + k + 1) % 3; break; }
      }
      if (!freeSlot) return;

      const cp = enc.beginComputePass();
      cp.setPipeline(verifyPipe);
      cp.setBindGroup(0, ctx.bg0);
      cp.setBindGroup(1, bgVerify);
      cp.dispatchWorkgroups(2);
      cp.end();

      freeSlot.busy = true;
      freeSlot.ts = ctx.time;
      enc.copyBufferToBuffer(outBuf, 0, freeSlot.buf, 0, N_VER * 2 * 16);
      pendingLiveSlot = freeSlot;
    },
    afterSubmit() {
      if (pendingLiveSlot) {
        const slot = pendingLiveSlot;
        pendingLiveSlot = null;
        slot.buf.mapAsync(GPUMapMode.READ).then(() => {
          if (slot.ts >= sampleTime - 0.001) {
            applyArr(new Float32Array(slot.buf.getMappedRange()), slot.ts);
          }
          slot.buf.unmap();
          slot.busy = false;
        }).catch(() => { slot.busy = false; });
      }
    },
    // Synchronized shutter-frame GPU verification: runs in the EXACT command encoder of the captured canvas!
    encodeCapture(enc) {
      if (!bgVerify) rebuildBG();
      if (!bgVerify || captureBusy) return false;
      const cp = enc.beginComputePass();
      cp.setPipeline(verifyPipe);
      cp.setBindGroup(0, ctx.bg0);
      cp.setBindGroup(1, bgVerify);
      cp.dispatchWorkgroups(2);
      cp.end();
      captureBusy = true;
      enc.copyBufferToBuffer(outBuf, 0, captureBuf, 0, N_VER * 2 * 16);
      return true;
    },
    async readCapture() {
      if (!captureBusy) throw new Error('No pending capture');
      try {
        await captureBuf.mapAsync(GPUMapMode.READ);
        applyInto(captureSubjects, new Float32Array(captureBuf.getMappedRange()), ctx.time, false);
        captureBuf.unmap();
        captureBusy = false;
        return captureSubjects;
      } catch (e) {
        captureBusy = false;
        throw e;
      }
    },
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
      applyArr(new Float32Array(tmp.getMappedRange()), ctx.time);
      tmp.unmap(); tmp.destroy();
      return subjects;
    },
  };
  ctx.verifier = api;
  return api;
}
