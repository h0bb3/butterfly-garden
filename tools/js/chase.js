// Chase camera for tools/reel.py: follows butterfly i of shaders/fauna.inc.wgsl (butterflyPos, ported 1:1) from behind.
// Evaluated in the page; needs BG.heightAt. window.__chase.cam(i, t) -> [x, y, z, yawDeg, pitchDeg].
(() => {
  const TAU = Math.PI * 2, D = 0.8, H = 0.32, S = 0.14;
  const pcg = v => { const s = (Math.imul(v, 747796405) + 2891336453) >>> 0; const w = Math.imul(((s >>> ((s >>> 28) + 4)) ^ s) >>> 0, 277803737) >>> 0; return ((w >>> 22) ^ w) >>> 0; };
  const rnd3 = v => { const a = pcg(v >>> 0), b = pcg((a + 0x9e3779b9) >>> 0), c = pcg((b + 0x7f4a7c15) >>> 0); return [(a >>> 8) / 16777216, (b >>> 8) / 16777216, (c >>> 8) / 16777216]; };
  const H3 = []; for (let i = 0; i < 40; i++) H3.push(rnd3(i * 7919 + 13));
  function pos(i, t) {
    const h = H3[i];
    let hx = Math.cos(h[0] * TAU) * (9 + 58 * Math.sqrt(h[1])), hz = Math.sin(h[0] * TAU) * (9 + 58 * Math.sqrt(h[1])), reach = 4.5 + 6.5 * h[2];
    if (i < 5) { hx = Math.cos(h[0] * TAU) * 3; hz = Math.sin(h[0] * TAU) * 3; reach = 7 + 2 * h[2]; }
    const tt = t * (0.22 + 0.2 * h[2]) + h[0] * 100;
    let x = hx + (Math.sin(tt * 0.63 + h[0] * 9) + 0.6 * Math.sin(tt * 1.37 + h[1] * 7)) * reach;
    let z = hz + (Math.cos(tt * 0.51 + h[1] * 5) + 0.6 * Math.sin(tt * 1.13 + h[0] * 3)) * reach;
    x += Math.sin(tt * 5.3 + h[2] * 11) * 0.4; z += Math.cos(tt * 4.7 + h[0] * 13) * 0.4;
    const lift = 0.9 + 0.55 * Math.sin(tt * 0.9 + h[1] * 17) + 0.3 * Math.sin(tt * 2.3 + h[0] * 5) + (i < 5 ? 2.5 + 2 * Math.sin(tt * 0.4) : 0);
    return [x, BG.heightAt(x, z) + Math.max(lift, 0.35), z];
  }
  // smoothed path (the camera should not copy the 0.4 m flutter): mean over +-0.35 s
  function smooth(i, t) { let x = 0, y = 0, z = 0; for (let k = -3; k <= 3; k++) { const p = pos(i, t + k * 0.12); x += p[0]; y += p[1]; z += p[2]; } return [x / 7, y / 7, z / 7]; }
  function cam(i, t) {
    const a = smooth(i, t - 0.5), b = smooth(i, t + 0.5), c = smooth(i, t);
    let dx = b[0] - a[0], dz = b[2] - a[2]; const l = Math.hypot(dx, dz) || 1; dx /= l; dz /= l;
    const ex = c[0] - dx * D - dz * S, ez = c[2] - dz * D + dx * S;
    const ey = Math.max(c[1] + H, BG.heightAt(ex, ez) + 0.75);
    const lx = c[0] + dx * 0.25, ly = c[1] - 0.05, lz = c[2] + dz * 0.25;
    const vx = lx - ex, vy = ly - ey, vz = lz - ez;
    return [ex, ey, ez, Math.atan2(vx, -vz) * 180 / Math.PI, Math.atan2(vy, Math.hypot(vx, vz)) * 180 / Math.PI];
  }
  // how good is a shot of butterfly i over [t0, t1]: other butterflies in view and close, minus trouble (trunk, canopy)
  function score(i, t0, t1) {
    let s = 0;
    for (let t = t0; t <= t1; t += 0.25) {
      const [ex, ey, ez, yw, pt] = cam(i, t), y = yw * Math.PI / 180, p = pt * Math.PI / 180;
      const fx = Math.sin(y) * Math.cos(p), fy = Math.sin(p), fz = -Math.cos(y) * Math.cos(p);
      const r = Math.hypot(ex, ez), agl = ey - BG.heightAt(ex, ez);
      if (r < 2.6 || (r < 15 && agl > 4.5) || agl > 6) return -1;
      for (let j = 0; j < 40; j++) {
        if (j === i) continue;
        const q = pos(j, t), qx = q[0] - ex, qy = q[1] - ey, qz = q[2] - ez, d = Math.hypot(qx, qy, qz);
        if (d > 7 || (qx * fx + qy * fy + qz * fz) / d < Math.cos(0.42)) continue;
        s += 1 / (0.6 + d);
      }
    }
    return s;
  }
  // two butterflies flying together: the camera sits to the side of the pair (sign picks the side), far enough to
  // frame both, and looks at their midpoint. Everything is smoothed so the camera glides rather than swings.
  function pairAt(i, j, t) {
    let mx = 0, my = 0, mz = 0, sx = 0, sz = 0, vx = 0, vz = 0, d = 0;
    for (let k = -4; k <= 4; k++) {
      const a = smooth(i, t + k * 0.15), b = smooth(j, t + k * 0.15);
      mx += a[0] + b[0]; my += a[1] + b[1]; mz += a[2] + b[2]; sx += b[0] - a[0]; sz += b[2] - a[2];
      d += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      const a2 = smooth(i, t + k * 0.15 + 0.3), b2 = smooth(j, t + k * 0.15 + 0.3);
      vx += a2[0] + b2[0] - a[0] - b[0]; vz += a2[2] + b2[2] - a[2] - b[2];
    }
    return [mx / 18, my / 18, mz / 18, sx, sz, vx, vz, d / 9];
  }
  function cam2(i, j, t, sign) {
    const [mx, my, mz, sx, sz, vx, vz, d] = pairAt(i, j, t);
    // look across the pair (perpendicular to their separation), turned a little toward their heading
    let nx = -sz, nz = sx; const nl = Math.hypot(nx, nz) || 1; nx = nx / nl * sign; nz = nz / nl * sign;
    const vl = Math.hypot(vx, vz) || 1; nx -= 0.35 * vx / vl; nz -= 0.35 * vz / vl;
    const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
    const dist = 0.9 + 1.1 * d;
    const ex = mx + nx * dist, ez = mz + nz * dist, ey = Math.max(my + 0.35, BG.heightAt(ex, ez) + 0.8);
    const lx = mx - ex, ly = my - ey, lz = mz - ez;
    return [ex, ey, ez, Math.atan2(lx, -lz) * 180 / Math.PI, Math.atan2(ly, Math.hypot(lx, lz)) * 180 / Math.PI];
  }
  window.__chase = { pos, cam, cam2, score };
})();
