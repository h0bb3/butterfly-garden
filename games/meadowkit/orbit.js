// ORBIT CAMERA for a game seen from above: it looks at a point on the meadow, from a distance, and tilts down more
// the further out it is. WASD / arrows move the point, Q / E (or dragging with the right mouse button) turn, the wheel zooms.
// control(cam, ctx) is the engine's game.control: it writes the engine's camera (x, y, z, yaw, pitch).
export function makeOrbit({ x = 0, z = 14, dist = 34, yaw = 0.6, rMax = 56, dMin = 5, dMax = 78 } = {}) {
  // goal: x, z, dist, yaw | now: x, z, dist, yaw | wheel, drag (pixels) not yet taken
  const HOME = [x, z, dist, yaw], C = new Float64Array(12);
  const reset = () => { for (let i = 0; i < 4; i++) C[i] = C[i + 4] = HOME[i]; C[8] = C[9] = 0; };
  reset();
  let dragging = false;
  const api = {
    C, reset, locked: false,
    listen(canvas) {
      canvas.addEventListener('wheel', e => { if (!api.locked) C[8] += e.deltaY; e.preventDefault(); }, { passive: false });
      canvas.addEventListener('mousedown', e => { if (e.button === 2 || e.button === 1) { dragging = true; e.preventDefault(); } });
      addEventListener('mouseup', () => { dragging = false; });
      addEventListener('mousemove', e => { if (dragging && !api.locked) C[9] += e.movementX; });
      canvas.addEventListener('contextmenu', e => e.preventDefault());
    },
    control(cam, ctx) {
      const dt = ctx.dt, K = ctx.keys;
      if (ctx.warm) {                    // the warm-up passes every branch below (the edge, both ends of the zoom), and leaves no trace
        const m = (C[10] = (C[10] + 1) % 4);
        C[0] = m === 1 ? rMax * 2 : HOME[0]; C[2] = m === 2 ? dMin * 0.5 : m === 3 ? dMax * 2 : HOME[2]; C[8] = m * 30; C[9] = m * 5;
      }
      if (!api.locked || ctx.warm) {
        const v = (4 + 0.7 * C[2]) * (K[6] ? 2 : 1) * dt, sy = Math.sin(C[7]), cy = Math.cos(C[7]);
        const f = K[0] - K[1], s = K[3] - K[2];
        C[0] += (sy * f + cy * s) * v; C[1] += (-cy * f + sy * s) * v;
        C[3] += (K[5] - K[4]) * 1.3 * dt + C[9] * 0.005;
        C[2] *= Math.exp(C[8] * 0.0012);
      }
      C[8] = 0; C[9] = 0;
      const r = Math.sqrt(C[0] * C[0] + C[1] * C[1]);
      if (r > rMax) { C[0] *= rMax / r; C[1] *= rMax / r; }
      C[2] = C[2] < dMin ? dMin : C[2] > dMax ? dMax : C[2];
      const k = 1 - Math.exp(-dt * 7);
      for (let i = 4; i < 8; i++) C[i] += (C[i - 4] - C[i]) * k;
      let t = (C[6] - dMin) / (dMax - dMin); t = t * (2 - t);
      const pitch = -(0.16 + 0.78 * t), cp = Math.cos(pitch), sp = Math.sin(pitch), sy = Math.sin(C[7]), cy = Math.cos(C[7]);
      const HQ = ctx.HQ; HQ[0] = C[4]; HQ[1] = C[5]; ctx.hq();        // (heightAt would box its floats)
      const ty = HQ[2] + 1.1;
      cam[0] = C[4] - cp * sy * C[6]; cam[1] = ty - sp * C[6]; cam[2] = C[5] + cp * cy * C[6];
      cam[3] = C[7]; cam[4] = pitch;
      t = (C[6] - 7) / 16; ctx.GX[3] = t < 0.12 ? 0.12 : t > 1 ? 1 : t;       // the overlay fades as the camera comes down into the flowers
      if (ctx.warm) reset();
    },
  };
  return api;
}
