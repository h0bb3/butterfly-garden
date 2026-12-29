// GARDEN: the layer a meadow game sows in. A hexagonal board of plots around the oak; each plot has a species and a
// density, which the garden writes into the material map (flower mask b, species code in the low bits of a), so the
// meadow's own flowers, butterflies and bees answer to it. Also: the perch map (baked again when flowers change),
// the plot under the mouse, and the hexagon overlay.
//
//   const garden = makeGarden({ size, rMin, rMax });
//   start([..., garden.module], { terrain: garden.terrain, ... })
//
// Per-frame code keeps to the engine's zero-allocation rules: numbers in typed arrays, WebGPU calls with handles.
import { toHalf, fromHalf } from '../../src/core/math.js';
import { shader } from '../../src/core/gpu.js';
import { gperch, overlay } from '@shaders';

const N = 1024, HALF = 256, TEX = 0.5;      // the material map: texels per side, half extent (m), metres per texel
const LIFT = 0.5;                           // the hexagons float this far above the ground (overlay.wgsl has the same number)
const S3 = Math.sqrt(3);
export const SPECIES = ['poppy', 'cornflower', 'daisy', 'buttercup', 'foxglove', 'moon-bell'];
export const SP_RGB = [[0.86, 0.07, 0.03], [0.10, 0.17, 0.80], [0.90, 0.88, 0.80], [0.95, 0.62, 0.03], [0.50, 0.09, 0.62], [0.12, 0.75, 0.80]];
export const SP_CSS = ['#e5402a', '#4a6cf0', '#f4f0e2', '#f6b21c', '#a44cc4', '#3fd6dc'];

export function makeGarden({ size = 5.5, rMin = 9, rMax = 52, grow = 2.5, maxOverlay = 2048 } = {}) {
  // ---- the board: pointy-top hexagons, axial coordinates ----
  const QN = 128, QO = 64, cellAt = new Int16Array(QN * QN).fill(-1);
  const cxs = [], czs = [], qs = [], rs = [];
  const lim = Math.ceil(rMax / size) + 2;
  for (let r = -lim; r <= lim; r++) for (let q = -lim; q <= lim; q++) {
    const x = size * S3 * (q + r / 2), z = size * 1.5 * r, d = Math.hypot(x, z);
    if (d < rMin || d > rMax) continue;
    cellAt[(r + QO) * QN + q + QO] = cxs.length; cxs.push(x); czs.push(z); qs.push(q); rs.push(r);
  }
  const n = cxs.length, CX = new Float32Array(cxs), CZ = new Float32Array(czs);
  const NB = new Int16Array(n * 6);
  const DQ = [1, 1, 0, -1, -1, 0], DR = [0, -1, -1, 0, 1, 1];
  for (let c = 0; c < n; c++) for (let k = 0; k < 6; k++) {
    const q = qs[c] + DQ[k] + QO, r = rs[c] + DR[k] + QO;
    NB[c * 6 + k] = q < 0 || r < 0 || q >= QN || r >= QN ? -1 : cellAt[r * QN + q];
  }
  // (each with one plot more than the board has: plot n has no texels, and the warm-up grows it)
  const species = new Uint8Array(n + 1);      // 0 = nothing sown, else species + 1
  const dens = new Float32Array(n + 1), goal = new Float32Array(n + 1);

  // the hexagons as overlay.wgsl draws them, for the mouse: per plot the height of the centre and of the six corners
  // (a fan of six triangles; the corners' heights are those at `OV_SCALE` of the radius, carried on to the full radius)
  const OV_SCALE = 0.96, HXH = new Float32Array(n * 7), CS = new Float64Array(6), SN = new Float64Array(6);
  for (let k = 0; k < 6; k++) { const a = (k * 60 + 30) * Math.PI / 180; CS[k] = Math.cos(a); SN[k] = Math.sin(a); }

  // which plot a point is in -> Q[2] (or -1); the point travels in Q[0], Q[1]
  const Q = new Float64Array(4);
  function cellOf() {
    const qf = (S3 / 3 * Q[0] - Q[1] / 3) / size, rf = Q[1] / 1.5 / size, sf = -qf - rf;
    let q = Math.round(qf), r = Math.round(rf);
    const s = Math.round(sf), dq = Math.abs(q - qf), dr = Math.abs(r - rf), ds = Math.abs(s - sf);
    if (dq > dr && dq > ds) q = -r - s; else if (dr > ds) r = -q - s;
    q += QO; r += QO;
    Q[2] = q < 0 || r < 0 || q >= QN || r >= QN ? -1 : cellAt[r * QN + q];
  }

  // ---- the material map ----
  let half = null;                             // the engine's Uint16Array(N * N * 4), rgba16float
  const texCell = new Int16Array(N * N).fill(-1), soft = new Uint8Array(N * N), aq = new Uint8Array(N * N);
  let wildB = null;                            // the meadow's own flower mask (half floats), for what lies outside the board
  const TXO = new Int32Array(n + 2);           // per plot: where its texels start in TXL
  let TXL = null;
  const HB = new Uint16Array(256), HA = new Uint16Array(256);
  for (let i = 0; i < 256; i++) { HB[i] = toHalf(i / 255); HA[i] = toHalf(((i >> 3) + (i & 7) / 8) / 32); }
  const DR4 = new Int32Array([N, N, -1, -1, 0, 0]);   // dirty rectangle of the map: x0, y0, x1, y1, perch due, overlay due
  const SS = new Float64Array(4);              // 0 seconds since the last perch bake, 1 wild flowers 0..1

  function terrain(terr) {
    half = terr.half;
    wildB = new Uint16Array(N * N);
    const count = new Int32Array(n);
    for (let k = 0; k < N * N; k++) {
      wildB[k] = half[k * 4 + 2];
      aq[k] = Math.min(31, Math.max(0, Math.floor(fromHalf(half[k * 4 + 3]) * 32)));
      half[k * 4 + 3] = HA[aq[k] * 8];        // everywhere: the low bits are the species code, and 0 is "the meadow's own"
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const x = -HALF + (i + 0.5) * TEX, z = -HALF + (j + 0.5) * TEX, k = j * N + i;
      if (x * x + z * z > (rMax + size) * (rMax + size)) continue;
      Q[0] = x; Q[1] = z; cellOf();
      const c = Q[2];
      if (c < 0) continue;
      const dx = Math.abs(x - CX[c]), dz = Math.abs(z - CZ[c]), d = Math.max(dx, dx * 0.5 + dz * S3 / 2) / (size * S3 / 2);
      const t = Math.min(1, Math.max(0, (1 - d) / 0.16));
      texCell[k] = c; soft[k] = Math.round(255 * t * t * (3 - 2 * t)); count[c]++;
      half[k * 4 + 2] = HB[255];              // the potential: flowers may come to grow anywhere on the board
    }
    for (let c = 0; c < n; c++) TXO[c + 1] = TXO[c] + count[c];
    TXO[n + 1] = TXO[n] + 1;                   // plot n, the warm-up's: one texel in the far corner of the map, where its `soft` is 0
    TXL = new Int32Array(TXO[n + 1]);
    for (let c = 0; c < n; c++) {
      const h0 = terr.heightAt(CX[c], CZ[c]); HXH[c * 7] = h0;
      for (let k = 0; k < 6; k++) HXH[c * 7 + 1 + k] = h0 + (terr.heightAt(CX[c] + CS[k] * size * OV_SCALE, CZ[c] + SN[k] * size * OV_SCALE) - h0) / OV_SCALE;
    }
    count.fill(0);
    for (let k = 0; k < N * N; k++) { const c = texCell[k]; if (c >= 0) TXL[TXO[c] + count[c]++] = k; }
  }
  // Write plot c into the map as it is now.
  function paint(c) {
    const d = dens[c], code = species[c];
    for (let t = TXO[c], e = TXO[c + 1]; t < e; t++) {
      const k = TXL[t], i = k & (N - 1), j = k >> 10;
      half[k * 4 + 2] = HB[(d * soft[k]) | 0];
      half[k * 4 + 3] = HA[aq[k] * 8 + (d > 0 ? code : 0)];
      if (i < DR4[0]) DR4[0] = i; if (i > DR4[2]) DR4[2] = i; if (j < DR4[1]) DR4[1] = j; if (j > DR4[3]) DR4[3] = j;
    }
  }
  // The whole map as it is now: the board's plots, and `wild` (0..1) of the meadow's own flowers outside it.
  function paintAll(wild) {
    SS[1] = wild;
    for (let k = 0; k < N * N; k++) if (texCell[k] < 0) half[k * 4 + 2] = wild >= 1 ? wildB[k] : toHalf(fromHalf(wildB[k]) * wild);
    for (let c = 0; c < n; c++) paint(c);
    DR4[0] = 0; DR4[1] = 0; DR4[2] = N - 1; DR4[3] = N - 1; DR4[4] = 1;
  }

  // ---- the game's verbs ----
  const api = {
    n, size, CX, CZ, NB, species, dens, goal, terrain, paintAll,
    hover: new Int32Array([-1, 0]),            // the plot under the mouse (-1 = none), and whether the mouse is over the scene
    hit: new Float32Array(3),                  // where the mouse ray meets the ground
    mouse: new Float32Array([0, 0, 0]),        // ndc x, y, inside
    ov: new Float32Array(maxOverlay * 8), ovCount: new Int32Array(1),
    growRate: 1 / grow,
    sow(c, sp, d = 1) { species[c] = sp + 1; goal[c] = d; },          // sp 0..5; it grows in by itself
    clear(c) { goal[c] = 0; if (dens[c] === 0) species[c] = 0; },     // it fades away; the species goes when it is gone
    set(c, sp, d) { species[c] = d > 0 ? sp + 1 : 0; dens[c] = goal[c] = d; paint(c); DR4[4] = 1; },
    // overlay: hexagon i at plot c, inner radius fraction (0 = filled), premultiplied colour.  Not for per-frame code:
    // a call with float arguments boxes them.  There, write the eight floats of api.ov yourself.
    hex(i, c, inner, r, g, b, a, scale = OV_SCALE) {
      const o = i * 8, O = api.ov;
      O[o] = CX[c]; O[o + 1] = CZ[c]; O[o + 2] = size * scale; O[o + 3] = inner; O[o + 4] = r * a; O[o + 5] = g * a; O[o + 6] = b * a; O[o + 7] = a;
    },
  };

  // ---- the engine module ----
  api.module = async ctx => {
    const { device, queue } = ctx, TU = GPUTextureUsage, BU = GPUBufferUsage;
    // perch map
    const pm = shader(device, gperch, 'gperch');
    const bgl = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.FRAGMENT, texture: {} }] });
    const mk = (fs, format) => device.createRenderPipelineAsync({
      layout: device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, bgl] }),
      vertex: { module: pm, entryPoint: 'vs' }, fragment: { module: pm, entryPoint: fs, targets: [{ format }] },
    });
    const tex = format => device.createTexture({ size: [176, 176], format, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
    const peak = tex('r8unorm'), slots = tex('rgba8unorm');
    const view = t => device.createBindGroup({ layout: bgl, entries: [{ binding: 0, resource: t.createView() }] });
    const [pPeak, pSlot, pNear] = await Promise.all([mk('fsPeak', 'r8unorm'), mk('fsSlot', 'rgba8unorm'), mk('fsNear', 'rgba8unorm')]);
    const bgPeak = view(peak), bgSlots = view(slots), bgNone = view(slots);
    const desc = t => ({ colorAttachments: [{ view: t.createView(), loadOp: 'clear', storeOp: 'store' }] });
    const dPeak = desc(peak), dSlot = desc(slots), dNear = desc(ctx.tex.perch);
    const run = (enc, d, p, bg) => { const pass = enc.beginRenderPass(d); pass.setPipeline(p); pass.setBindGroup(0, ctx.bg0Bake); pass.setBindGroup(1, bg); pass.draw(3); pass.end(); };
    { // the peaks: now, while the map holds the potential (the flowers module bakes its own from the same state)
      const pk = device.createTexture({ size: [176, 176], format: 'rgba8unorm', usage: TU.TEXTURE_BINDING });   // (group 1 has to hold something that is not the target)
      const enc = device.createCommandEncoder();
      run(enc, dPeak, pPeak, view(pk));
      queue.submit([enc.finish()]);
    }
    const bakePerch = enc => { run(enc, dSlot, pSlot, bgPeak); run(enc, dNear, pNear, bgSlots); };

    // overlay
    const om = shader(device, overlay, 'overlay');
    const over = { srcFactor: 'one', dstFactor: 'one-minus-src-alpha' };
    const oPipe = await ctx.mainPipeline({
      label: 'overlay', module: om, depthWrite: false, depthCompare: 'always', blend: { color: over, alpha: over },
      buffers: [{ arrayStride: 32, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }],
    });
    const oBuf = device.createBuffer({ size: api.ov.byteLength, usage: BU.VERTEX | BU.COPY_DST });

    // uploads: the dirty rectangle straight out of the engine's array
    const dst = { texture: ctx.tex.height, origin: [0, 0, 0] }, lay = { offset: 0, bytesPerRow: N * 8, rowsPerImage: N }, ext = [1, 1, 1];
    const UP = new Int32Array(7);              // x0, y0, w, h, byte offset, pending, perch bake now
    const hf = ctx.heightField;
    const tanHalf = Math.tan(ctx.fovY / 2);

    // the plot under the mouse: march the mouse ray down to the ground
    function pick() {
      const M = api.mouse, cp = ctx.camPos, R = ctx.camRight, U = ctx.camUp, F = ctx.camFwd;
      const ax = M[0] * tanHalf * ctx.width / ctx.height, ay = M[1] * tanHalf;
      let dx = F[0] + R[0] * ax + U[0] * ay, dy = F[1] + R[1] * ax + U[1] * ay, dz = F[2] + R[2] * ax + U[2] * ay;
      const dl = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);
      dx *= dl; dy *= dl; dz *= dl;
      let t = 0, found = 0, lastT = 0;
      for (let i = 0; i < 400 && t < 400; i++) {
        const x = cp[0] + dx * t, y = cp[1] + dy * t, z = cp[2] + dz * t;
        let fx = (x + HALF) / TEX - 0.5, fz = (z + HALF) / TEX - 0.5;
        fx = fx < 0 ? 0 : fx > N - 1.001 ? N - 1.001 : fx; fz = fz < 0 ? 0 : fz > N - 1.001 ? N - 1.001 : fz;
        const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, k = iz * N + ix;
        const a = hf[k], b = hf[k + 1], c = hf[k + N], d = hf[k + N + 1];
        const h = a + (b - a) * tx + (c - a) * tz + (a - b - c + d) * tx * tz;
        if (y <= h + LIFT) { found = 1; break; }       // (the plane the hexagons are drawn in: what is clicked is what is seen)
        lastT = t; t += 0.25 + (y - h - LIFT) * 0.5;
      }
      api.hover[0] = -1; api.hover[1] = M[2] > 0.5 ? 1 : 0;
      if (!found) return;
      const tm = (t + lastT) * 0.5;
      Q[0] = cp[0] + dx * tm; Q[1] = cp[2] + dz * tm; cellOf();
      const c0 = Q[2] | 0;
      if (c0 < 0) return;
      // The march says roughly where; the hexagons as they are drawn say which: the ray against the six triangles of
      // that plot and of its neighbours, the nearest hit wins. (So a click takes the plot it is seen on, also on a slope.)
      let best = -1, bt = 1e9;
      for (let m = 0; m < 7; m++) {
        const c = m === 0 ? c0 : NB[c0 * 6 + m - 1];
        if (c < 0) continue;
        const o = c * 7, hc = HXH[o], ox = cp[0] - CX[c], oy = cp[1] - hc - LIFT, oz = cp[2] - CZ[c];
        for (let k = 0; k < 6; k++) {
          const k2 = k === 5 ? 0 : k + 1;
          const e1x = CS[k] * size, e1y = HXH[o + 1 + k] - hc, e1z = SN[k] * size, e2x = CS[k2] * size, e2y = HXH[o + 1 + k2] - hc, e2z = SN[k2] * size;
          const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x, det = e1x * px + e1y * py + e1z * pz;
          if (det > -1e-9 && det < 1e-9) continue;
          const inv = 1 / det, u = (ox * px + oy * py + oz * pz) * inv;
          if (u < 0 || u > 1) continue;
          const qx = oy * e1z - oz * e1y, qy = oz * e1x - ox * e1z, qz = ox * e1y - oy * e1x, v = (dx * qx + dy * qy + dz * qz) * inv;
          if (v < 0 || u + v > 1) continue;
          const tt = (e2x * qx + e2y * qy + e2z * qz) * inv;
          if (tt > 0 && tt < bt) { bt = tt; best = c; }
        }
      }
      if (best >= 0 && M[2] > 0.5) { api.hover[0] = best; api.hit[0] = cp[0] + dx * bt; api.hit[2] = cp[2] + dz * bt; }
    }
    api.pickNow = () => { pick(); return api.hover[0]; };      // for a key press: the plot under the mouse as it is now
    api.pickAt = e => { const r = ctx.canvas.getBoundingClientRect(), M = api.mouse; M[0] = (e.clientX - r.left) / r.width * 2 - 1; M[1] = 1 - (e.clientY - r.top) / r.height * 2; M[2] = 1; pick(); return api.hover[0]; };
    return {
      name: 'garden', order: 95,
      update(ctx) {
        // growth
        // (plot n has no texels: the warm-up grows and fades it, so that the first real seed meets optimized code)
        if (!ctx.warm) goal[n] = dens[n]; else if (dens[n] === goal[n]) goal[n] = 1 - goal[n];       // (0 -> 0.4 -> 0.8 -> 1 and back: both ends)
        const step = ctx.warm ? 0.4 : ctx.dt * api.growRate;
        if (!ctx.hold) for (let c = 0; c <= n; c++) {
          const d = dens[c], g = goal[c];
          if (d === g) continue;
          let v;
          if (d < g) { v = d + step; if (v >= g) v = g; } else { v = d - step; if (v <= g) v = g; }
          if (v === g && g === 0) species[c] = 0;
          dens[c] = v; paint(c); DR4[4] = 1;            // (the perch map follows: no butterfly sits on a flower that is gone)
        }
        if (!ctx.hold) SS[0] += ctx.dt;
        UP[6] = 0;
        if (DR4[4] === 1 && SS[0] > 0.4 && !ctx.warm && !ctx.hold) { DR4[4] = 0; SS[0] = 0; UP[6] = 1; }
        UP[5] = 0;
        if (DR4[2] >= DR4[0]) {
          UP[0] = DR4[0]; UP[1] = DR4[1]; UP[2] = DR4[2] - DR4[0] + 1; UP[3] = DR4[3] - DR4[1] + 1; UP[4] = (DR4[1] * N + DR4[0]) * 8; UP[5] = 1;
          DR4[0] = N; DR4[1] = N; DR4[2] = -1; DR4[3] = -1;
        }
        pick();
      },
      compute(enc) {
        if (UP[5] === 1) {
          dst.origin[0] = UP[0]; dst.origin[1] = UP[1]; ext[0] = UP[2]; ext[1] = UP[3]; lay.offset = UP[4];
          queue.writeTexture(dst, half, lay, ext);
        }
        if (UP[6] === 1) bakePerch(enc);
        if (api.ovCount[0] > 0) queue.writeBuffer(oBuf, 0, api.ov, 0, api.ovCount[0] * 8);
      },
      drawTransparent(pass) {
        const c = api.ovCount[0];
        if (c === 0) return;
        pass.setPipeline(oPipe); pass.setVertexBuffer(0, oBuf); pass.draw(36, c);
      },
    };
  };

  // the mouse, in normalized device coordinates
  api.listen = canvas => {
    const M = api.mouse;
    canvas.addEventListener('mousemove', e => { const r = canvas.getBoundingClientRect(); M[0] = (e.clientX - r.left) / r.width * 2 - 1; M[1] = 1 - (e.clientY - r.top) / r.height * 2; M[2] = 1; });
    canvas.addEventListener('mouseleave', () => { M[2] = 0; });
  };
  return api;
}
