// Backdrop: the forest around the meadow (instanced trees whose crowns are clusters of leafy "puffs" with baked
// self-shadowing), the far hills and mountains (polar mesh), and the forest light map that shades them and the ground
// module's outer ring (baked once on the GPU: canopy heights -> sweep toward the sun).
import { bufferFrom, shader } from './core/gpu.js';
import { forestEdge } from './core/world.js';
import { ico, vnoise } from './rocks.js';
import { backdrop } from '@shaders';

const BU = GPUBufferUsage, TU = GPUTextureUsage, SS = GPUShaderStage, NS = 8, LAND_N = 1024, NA = 512, NW = 16;   // NW: wedges of the far land
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lcg = s => () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;

// ---- forest layout: shrubs along the edge, detailed trees in the front rows, simpler and larger ones behind ----
// kinds: 0 round, 1 wide, 2 tall, 3 conifer, 4 shrub. meshes: 0-3 detailed kinds, 4 shrub, 5 round / 6 tall / 7 conifer (coarse).
function forest() {
  const rnd = lcg(4711), T = [];
  const scan = (cell, rmax, f) => {
    const n = Math.ceil(rmax / cell);
    for (let j = -n; j < n; j++) for (let i = -n; i < n; i++) {
      const x = (i + rnd()) * cell, z = (j + rnd()) * cell, r = Math.hypot(x, z), u = rnd(), v = rnd(), w = rnd();
      if (r < rmax && r > 140) f(x, z, r, r - forestEdge(Math.atan2(z, x)), u, v, w);
    }
  };
  const add = (x, z, r, kind, mesh, sy, sxz, u) => T.push({
    x, z, r, mesh, sy, sxz, seed: T.length * 8 + kind,
    yaw: ((u * 4 | 0) + (u * 40 % 1 - 0.5) * 0.4) * Math.PI / 2,           // a baked quarter turn +- 18 degrees
    sec: Math.floor((Math.atan2(z, x) / 6.2831853 + 0.5) * NS) % NS,
  });
  const tree = (x, z, r, u, v, w, h, hi) => {
    const p = Math.sin(x * 0.023 + 1.3) * Math.sin(z * 0.019 + 0.4) + (u - 0.5) * 0.7;
    const kind = p > 0.5 && v < 0.75 ? 3 : p < -0.55 && w < 0.5 ? 2 : u * 9 % 1 > 0.5 ? 1 : 0;   // (spires stand in loose groups of all heights, not in a row)
    if (kind > 1) h *= 0.68 + 0.5 * (u * 23 % 1);
    add(x, z, r, kind, hi ? kind : [5, 5, 6, 7][kind], h, h * [0.72, 0.9, 0.62, 0.6][kind] * (0.85 + 0.3 * w) * (kind === 1 && !hi ? 1.2 : 1), u * 7 % 1);
  };
  scan(5.3, 185, (x, z, r, e, u, v, w) => { if (e > -5 && e < 15 && u < 0.8) add(x, z, r, 4, 4, 2.6 + 3 * v + 0.1 * e, 4 + 3.6 * w, u * 7 % 1); });
  scan(9.5, 215, (x, z, r, e, u, v, w) => { if (e > 14 && e < 46 && u < 0.9) add(x, z, r, 4, 4, 4 + 3.5 * v, 6.5 + 4.5 * w, u * 7 % 1); });   // undergrowth deeper in: closes the view between the trunks
  scan(7.5, 200, (x, z, r, e, u, v, w) => { if (e > 3 && e < 26 && u < 0.5) tree(x, z, r, u * 2, v, w, 5.5 + 4 * v, 0); });   // young trees filling the understorey
  scan(8.6, 200, (x, z, r, e, u, v, w) => { if (e > 0 && e < 26) tree(x, z, r, u, v, w, 12 + 7 * v + 0.15 * e, e < 9); });
  scan(13.5, 262, (x, z, r, e, u, v, w) => { if (e >= 26) tree(x, z, r, u, v, w, 18 + 9 * v, 0); });
  scan(16, 345, (x, z, r, e, u, v, w) => { if (r >= 262 && w > smooth(262, 345, r) * 0.9) tree(x, z, r, u, v, w, 21 + 9 * v, 0); });
  const ord = [1, 2, 3, 4, 0, 5, 6, 7];             // draw order of the meshes: front rows first
  return T.sort((a, b) => ord[a.mesh] - ord[b.mesh] || a.sec - b.sec || a.r - b.r);
}

// ---- tree meshes: puffs (displaced icospheres) + trunk, with per-vertex sky occlusion and sun transmittance ----
function treeMeshes(sun) {
  const S = ico(1), chunks = [], idx = [], M = [];
  let nv = 0;
  for (const [kind, lvl] of [[0, 2], [1, 2], [2, 2], [3, 2], [4, 1], [0, 1], [2, 1], [3, 1]]) {   // lvl 2 = detailed (more puffs)
    const rnd = lcg(kind * 31 + 5), puffs = [];
    const [cy, ex, ey, ez, sq] = [[0.58, 0.44, 0.34, 0.44, 0.85], [0.62, 0.56, 0.27, 0.5, 0.72], [0.55, 0.24, 0.42, 0.24, 1.25], 0, [0.4, 0.5, 0.3, 0.5, 0.8]][kind] || [];
    if (kind === 3) {                                // conifer: stacked cone tiers
      for (let k = 0; k < 7; k++) { const R = 0.34 * (1 - k / 7.4) + 0.03; puffs.push([(rnd() - 0.5) * 0.03, 0.17 + 0.125 * k, (rnd() - 0.5) * 0.03, R, 0.13, R, 1]); }
      puffs.push([0, 0.97, 0, 0.05, 0.1, 0.05, 0]);
    } else {                                         // broadleaf: a core, limbs on a golden-angle spiral, a cluster of puffs on each
      puffs.push([0, cy, 0, ex * 0.66, ey * 0.72, ez * 0.66, 0]);
      const hi = lvl > 1 && kind < 4, m = hi ? 8 : kind < 4 ? 6 : 4;
      for (let i = 0; i < m; i++) {
        const y = 0.95 - 1.45 * (i + 0.5) / m, q = Math.sqrt(1 - y * y), a = i * 2.4 + rnd() * 0.8;
        const bx = q * Math.cos(a) * ex * 0.7, by = cy + y * ey * 0.7, bz = q * Math.sin(a) * ez * 0.7;
        for (let j = hi ? 3 : 1; j--;) {
          const r = hi ? 0.115 + 0.07 * rnd() : 0.23 + 0.07 * rnd(), o = hi ? 0.2 : 0;
          puffs.push([bx + (rnd() - 0.5) * o * (1 + ex), by + (rnd() - 0.5) * o, bz + (rnd() - 0.5) * o * (1 + ez), r, r * sq, r, 0]);
        }
      }
    }
    // transmittance of sunlight / skylight through the crown along a ray
    const tr = (ox, oy, oz, dx, dy, dz) => {
      let len = 0;
      for (const p of puffs) {
        const k = p[6] ? 0.6 : 1, ax = (ox - p[0]) / (p[3] * k), ay = (oy - p[1]) / p[4], az = (oz - p[2]) / (p[5] * k), bx = dx / (p[3] * k), by = dy / p[4], bz = dz / (p[5] * k);
        const a = bx * bx + by * by + bz * bz, b = ax * bx + ay * by + az * bz, q = b * b - a * (ax * ax + ay * ay + az * az - 1);
        if (q > 0) { const s = Math.sqrt(q), t0 = Math.max((-b - s) / a, 0), t1 = (-b + s) / a; if (t1 > t0) len += t1 - t0; }
      }
      return Math.exp(-len * 7);
    };
    const P = [], N = [], X = [], first = idx.length;   // positions, normals, (puff id, bark)
    const mesh = (pos, tris, id, bark) => {
      const b = P.length / 3, nn = new Float32Array(pos.length);
      for (let i = 0; i < tris.length; i += 3) {
        const a = tris[i] * 3, c = tris[i + 1] * 3, d = tris[i + 2] * 3;
        const ux = pos[c] - pos[a], uy = pos[c + 1] - pos[a + 1], uz = pos[c + 2] - pos[a + 2], vx = pos[d] - pos[a], vy = pos[d + 1] - pos[a + 1], vz = pos[d + 2] - pos[a + 2];
        const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
        for (const k of [a, c, d]) { nn[k] += nx; nn[k + 1] += ny; nn[k + 2] += nz; }
        idx.push(b + tris[i], b + tris[i + 1], b + tris[i + 2]);
      }
      for (let i = 0; i < pos.length; i += 3) {
        const l = Math.hypot(nn[i], nn[i + 1], nn[i + 2]) || 1;
        P.push(pos[i], pos[i + 1], pos[i + 2]); N.push(nn[i] / l, nn[i + 1] / l, nn[i + 2] / l); X.push(id, bark);
      }
    };
    puffs.forEach((p, pi) => {
      const pos = [], L = 1;
      for (let i = 0; i < S.cnt[L]; i++) {
        const dx = S.P[i * 3], dy = S.P[i * 3 + 1], dz = S.P[i * 3 + 2], w = p[6] ? 0.55 - 0.45 * dy : 1;
        const f = 1 + 0.34 * (vnoise(dx * 2.4 + pi * 7.1, dy * 2.4 + kind * 3.7, dz * 2.4, 9) - 0.5);
        pos.push(p[0] + dx * p[3] * w * f, p[1] + dy * p[4] * f - (p[6] ? 0.05 * (dx * dx + dz * dz) : 0), p[2] + dz * p[5] * w * f);
      }
      mesh(pos, S.tri[L], pi ? 0.1 + 0.9 * ((pi * 0.618) % 1) : 0, 0);   // id 0 = the core, which is never eroded
    });
    if (kind < 4) {                                  // trunk: tapered hexagonal column up into the crown
      const pos = [], tris = [], h = kind === 3 ? 0.9 : cy, ra = kind === 3 ? 0.022 : 0.034;
      for (let j = 0; j < 2; j++) for (let i = 0; i < 6; i++) { const a = i * 1.0472, r = j ? ra * 0.5 : ra; pos.push(Math.cos(a) * r, j ? h : -0.06, Math.sin(a) * r); }
      for (let i = 0; i < 6; i++) { const b = (i + 1) % 6; tris.push(i, i + 6, b, b, i + 6, b + 6); }
      mesh(pos, tris, 0, 1);
    }
    // pack: position f32x3 | normal snorm8x4 | sun visibility for 4 quarter turns unorm8x4 | (occlusion, bark, puff id, -) unorm8x4
    const cnt = P.length / 3, buf = new ArrayBuffer(cnt * 24), F = new Float32Array(buf), B = new Uint8Array(buf), SB = new Int8Array(buf);
    for (let i = 0; i < cnt; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2], nx = N[i * 3], ny = N[i * 3 + 1], nz = N[i * 3 + 2], o = i * 24;
      const ox = x + nx * 0.03, oy = y + ny * 0.03, oz = z + nz * 0.03;
      F.set([x, y, z], i * 6);
      SB[o + 12] = nx * 127; SB[o + 13] = ny * 127; SB[o + 14] = nz * 127;
      for (let k = 0; k < 4; k++) {                  // the sun in object space for a tree turned by k quarter turns
        const c = Math.cos(k * Math.PI / 2), s = Math.sin(k * Math.PI / 2);
        let dx = (sun[0] * c - sun[2] * s) / 0.75, dy = sun[1], dz = (sun[0] * s + sun[2] * c) / 0.75;
        const l = Math.hypot(dx, dy, dz);
        B[o + 16 + k] = 255 * tr(ox, oy, oz, dx / l, dy / l, dz / l);
      }
      let ao = 0, wt = 0;
      for (let k = 0; k < 9; k++) {
        const a = k * 2.4, e = k ? (k & 1 ? 0.75 : 0.2) : 1.5708, dx = Math.cos(a) * Math.cos(e), dy = Math.sin(e), dz = Math.sin(a) * Math.cos(e);
        const w = Math.max(0.15, dx * nx + dy * ny + dz * nz);
        ao += w * tr(ox, oy, oz, dx, dy, dz); wt += w;
      }
      B[o + 20] = 255 * (0.2 + 0.8 * ao / wt); B[o + 21] = 255 * X[i * 2 + 1]; B[o + 22] = 255 * X[i * 2];
    }
    chunks.push(B); M.push([idx.length - first, first, nv]); nv += cnt;
  }
  const V = new Uint8Array(nv * 24);
  let o = 0;
  for (const c of chunks) { V.set(c, o); o += c.length; }
  return { V, I: new Uint16Array(idx), M };
}

// Forest light map + instances, memoised on ctx: the ground module binds the same texture.
export function createLand(ctx) {
  if (ctx._land) return ctx._land;
  const { device } = ctx;
  const mod = shader(device, `const BK_SUN = vec3f(${ctx.sunDir.map(v => v.toFixed(6))});\n` + backdrop, 'backdrop');
  const F = forest(), n = F.length, inst = new Float32Array(n * 8);
  F.forEach((t, i) => inst.set([t.x, 0, t.z, 0, t.sxz, t.sy, t.yaw, t.seed], i * 8));
  const instBuf = bufferFrom(device, inst, BU.VERTEX | BU.STORAGE);
  const layout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.FRAGMENT | SS.COMPUTE, texture: {} }] });
  const instLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: SS.COMPUTE, buffer: { type: 'storage' } }] });
  const mk = format => device.createTexture({ size: [LAND_N, LAND_N], format, usage: TU.RENDER_ATTACHMENT | TU.TEXTURE_BINDING });
  const hc = mk('r16float'), tex = mk('rg16float');
  const bgOf = t => device.createBindGroup({ layout, entries: [{ binding: 0, resource: t.createView() }] });
  const bgHc = bgOf(hc), bg = bgOf(tex);
  const bgInst = device.createBindGroup({ layout: instLayout, entries: [{ binding: 0, resource: { buffer: instBuf } }] });
  const plR = device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, layout] });
  const plC = device.createPipelineLayout({ bindGroupLayouts: [ctx.bgl0, layout, instLayout] });
  const max = { operation: 'max', srcFactor: 'one', dstFactor: 'one' };
  const rp = (vs, fs, format, buffers, blend) => device.createRenderPipeline({
    layout: plR, vertex: { module: mod, entryPoint: vs, buffers }, fragment: { module: mod, entryPoint: fs, targets: [{ format, blend }] }, primitive: { topology: 'triangle-strip' } });
  const enc = device.createCommandEncoder();
  const fix = entry => {
    const p = enc.beginComputePass();
    p.setPipeline(device.createComputePipeline({ layout: plC, compute: { module: mod, entryPoint: entry } }));
    p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, bgHc); p.setBindGroup(2, bgInst);
    p.dispatchWorkgroups(Math.ceil(n / 64)); p.end();
  };
  const draw = (target, group, f) => {
    const p = enc.beginRenderPass({ colorAttachments: [{ view: target.createView(), loadOp: 'clear', storeOp: 'store' }] });
    p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, group); f(p); p.end();
  };
  fix('csY');
  draw(hc, bg, p => {
    p.setPipeline(rp('vsFSQ', 'fsHc', 'r16float')); p.draw(3);
    p.setPipeline(rp('vsSplat', 'fsSplat', 'r16float', [{ arrayStride: 32, stepMode: 'instance', attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x4' }, { shaderLocation: 1, offset: 16, format: 'float32x4' }] }], { color: max, alpha: max }));
    p.setVertexBuffer(0, instBuf); p.draw(4, n);
  });
  draw(tex, bgHc, p => { p.setPipeline(rp('vsFSQ', 'fsS', 'rg16float')); p.draw(3); });
  device.queue.submit([enc.finish()]);
  // second submit: the fix-up reads the finished light map
  const enc2 = device.createCommandEncoder(), p = enc2.beginComputePass();
  p.setPipeline(device.createComputePipeline({ layout: plC, compute: { module: mod, entryPoint: 'csS' } }));
  p.setBindGroup(0, ctx.bg0); p.setBindGroup(1, bg); p.setBindGroup(2, bgInst);
  p.dispatchWorkgroups(Math.ceil(n / 64)); p.end();
  device.queue.submit([enc2.finish()]);
  return ctx._land = { view: tex.createView(), layout, bg, instBuf, mod, F };
}

export async function createBackdrop(ctx) {
  const { device } = ctx, land = createLand(ctx), F = land.F, T = treeMeshes(ctx.sunDir);
  const vbT = bufferFrom(device, T.V, BU.VERTEX), ibT = bufferFrom(device, T.I, BU.INDEX);
  // draw groups: runs of instances sharing mesh and sector -> [index count, instances, first index, base vertex, first instance, sector]
  const G = [], SB = new Float32Array(NS * 4);
  for (let s = 0; s < NS; s++) SB.set([1e9, 1e9, -1e9, -1e9], s * 4);
  F.forEach((t, i) => {
    const g = G[G.length - 1], m = T.M[t.mesh], o = t.sec * 4;
    if (g && g[2] === m[1] && g[5] === t.sec) g[1]++; else G.push([m[0], 1, m[1], m[2], i, t.sec]);
    SB[o] = Math.min(SB[o], t.x - t.sxz); SB[o + 1] = Math.min(SB[o + 1], t.z - t.sxz);
    SB[o + 2] = Math.max(SB[o + 2], t.x + t.sxz); SB[o + 3] = Math.max(SB[o + 3], t.z + t.sxz);
  });
  const GI = new Int32Array(G.flat()), NG = G.length, VIS = new Int32Array(NS), P = ctx.planes;
  if (DEV) console.log(`backdrop: ${F.length} trees in ${NG} draw groups, ${G.reduce((a, g) => a + g[0] * g[1], 0) / 3} tree triangles`);
  // far terrain: polar grid, rings growing with distance
  const R = [], FV = [], FI = [];
  for (let r = 236; r < 16000; r = r < 430 ? r + 3.2 : r * (1.012 + 0.034 * smooth(430, 3000, r))) R.push(r);
  for (const r of R) for (let a = 0; a < NA; a++) FV.push(r * Math.cos(a / NA * 6.2831853), r * Math.sin(a / NA * 6.2831853));
  // the triangles wedge by wedge, so that only the wedges in view are drawn
  for (let q = 0; q < NW; q++) for (let k = 0; k < R.length - 1; k++) for (let a = q * NA / NW; a < (q + 1) * NA / NW; a++) {
    const v = k * NA + a, w = k * NA + (a + 1) % NA;
    FI.push(v, w, v + NA, v + NA, w, w + NA);
  }
  // WP: six points per wedge whose hull, from HP[i] to HP[i + 1] in height, holds all of it (bounds of farH() + canopyH())
  const WP = new Float32Array(NW * 12), HP = new Float32Array([-100, 200, -200, 2600, -250, 2600]), WV = new Int32Array(NW);
  for (let q = 0; q < NW; q++) [236, 1500, 16400].forEach((r, i) => {
    for (let e = 0; e < 2; e++) {
      const t = (q + e) % NW / NW * 6.2831853, l = i ? r / Math.cos(Math.PI / NW) : r;
      WP[q * 12 + i * 4 + e * 2] = l * Math.cos(t); WP[q * 12 + i * 4 + e * 2 + 1] = l * Math.sin(t);
    }
  });
  const vbF = bufferFrom(device, new Float32Array(FV), BU.VERTEX), ibF = bufferFrom(device, new Uint32Array(FI), BU.INDEX), nWedge = FI.length / NW;
  const [pTree, pFar] = await Promise.all([
    ctx.mainPipeline({
      label: 'trees', module: land.mod, vs: 'vsTree', fs: 'fsTree', layouts: [land.layout], cull: 'back',
      buffers: [
        { arrayStride: 24, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x3' }, { shaderLocation: 1, offset: 12, format: 'snorm8x4' }, { shaderLocation: 2, offset: 16, format: 'unorm8x4' }, { shaderLocation: 3, offset: 20, format: 'unorm8x4' }] },
        { arrayStride: 32, stepMode: 'instance', attributes: [{ shaderLocation: 4, offset: 0, format: 'float32x4' }, { shaderLocation: 5, offset: 16, format: 'float32x4' }] }],
    }),
    ctx.mainPipeline({ label: 'far', module: land.mod, vs: 'vsFar', fs: 'fsFar', layouts: [land.layout], cull: 'back', buffers: [{ arrayStride: 8, attributes: [{ shaderLocation: 0, offset: 0, format: 'float32x2' }] }] }),
  ]);
  return {
    name: 'backdrop',
    order: 85,
    update() {                                       // which forest sectors and which wedges of the far land are in view
      for (let s = 0; s < NS; s++) {
        const x0 = SB[s * 4], z0 = SB[s * 4 + 1], x1 = SB[s * 4 + 2], z1 = SB[s * 4 + 3];
        let v = 1;
        for (let k = 0; k < 20; k += 4) {
          const a = P[k], b = P[k + 1], c = P[k + 2];
          if (a * (a > 0 ? x1 : x0) + b * (b > 0 ? 120 : -20) + c * (c > 0 ? z1 : z0) + P[k + 3] < 0) v = 0;
        }
        VIS[s] = v;
      }
      for (let q = 0; q < NW; q++) {
        let v = 1;
        for (let k = 0; k < 20; k += 4) {
          const a = P[k], b = P[k + 1], c = P[k + 2], d = P[k + 3] + 0.1;      // (0.1: room for rounding)
          let out = 1;
          for (let i = 0; i < 3; i++) {
            const o = q * 12 + i * 4, h = d + b * HP[b > 0 ? i * 2 + 1 : i * 2];
            if (a * WP[o] + c * WP[o + 1] + h >= 0 || a * WP[o + 2] + c * WP[o + 3] + h >= 0) out = 0;
          }
          if (out) v = 0;
        }
        WV[q] = v;
      }
    },
    draw(pass) {
      pass.setBindGroup(1, land.bg);
      pass.setPipeline(pTree); pass.setVertexBuffer(0, vbT); pass.setVertexBuffer(1, land.instBuf); pass.setIndexBuffer(ibT, 'uint16');
      for (let o = 0; o < NG * 6; o += 6) if (VIS[GI[o + 5]]) pass.drawIndexed(GI[o], GI[o + 1], GI[o + 2], GI[o + 3], GI[o + 4]);
      pass.setPipeline(pFar); pass.setVertexBuffer(0, vbF); pass.setIndexBuffer(ibF, 'uint32');
      for (let q = 0; q < NW; q++) if (WV[q]) pass.drawIndexed(nWedge, 1, q * nWedge);
    },
  };
}
