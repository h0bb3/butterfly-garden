// Chase camera for tools/reel.py: follows butterfly i from behind.
// Where the butterflies are is asked of the shader itself (BG.butterflyTrack: shaders/fauna.inc.wgsl, landings and
// all), a stretch of time at a go. Evaluated in the page; needs BG.heightAt.
// await window.__chase.cam(i, t) -> [x, y, z, yawDeg, pitchDeg].
(() => {
  const D = 0.8, H = 0.32, S = 0.14, DT = 0.05, NB = 40;
  let T0 = 0, N = 0, TR = null;
  // have the stretch t0..t1 at hand (with what the smoothing reaches for around it)
  async function ready(t0, t1) {
    if (TR && t0 - 3 >= T0 && t1 + 3 <= T0 + (N - 2) * DT) return;
    T0 = t0 - 3; N = Math.ceil(Math.max(t1 - t0 + 6, 46) / DT / 16) * 16;
    TR = await BG.butterflyTrack(T0, DT, N);
  }
  function pos(i, t) {
    let f = (t - T0) / DT; f = f < 0 ? 0 : f > N - 1.001 ? N - 1.001 : f;
    const k = f | 0, u = f - k, a = (i * N + k) * 4, b = a + 4;
    return [TR[a] + (TR[b] - TR[a]) * u, TR[a + 1] + (TR[b + 1] - TR[a + 1]) * u, TR[a + 2] + (TR[b + 2] - TR[a + 2]) * u];
  }
  // smoothed path (the camera should not copy the 0.4 m flutter): mean over +-0.35 s
  function smooth(i, t) { let x = 0, y = 0, z = 0; for (let k = -3; k <= 3; k++) { const p = pos(i, t + k * 0.12); x += p[0]; y += p[1]; z += p[2]; } return [x / 7, y / 7, z / 7]; }
  const HD = [1, 0];      // the heading the camera follows
  function cam(i, t) {
    const a = smooth(i, t - 0.5), b = smooth(i, t + 0.5), c = smooth(i, t);
    // (on a flower it goes nowhere: the camera keeps the way it came, turning to a new one as the butterfly picks up speed)
    const mx = b[0] - a[0], mz = b[2] - a[2], ml = Math.hypot(mx, mz), k = Math.min(1, ml / 0.6);
    if (ml > 1e-6) { HD[0] += (mx / ml - HD[0]) * k; HD[1] += (mz / ml - HD[1]) * k; }
    const l = Math.hypot(HD[0], HD[1]) || 1; HD[0] /= l; HD[1] /= l;
    const dx = HD[0], dz = HD[1];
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
  window.__chase = {
    ready, pos,
    cam: async (i, t) => { await ready(t, t); return cam(i, t); },
    cam2: async (i, j, t, sign) => { await ready(t, t); return cam2(i, j, t, sign); },
    score: async (i, t0, t1) => { await ready(t0, t1); return score(i, t0, t1); },
  };
})();
