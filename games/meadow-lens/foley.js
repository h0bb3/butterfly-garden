// CAMERA FOLEY: every sound Meadow Lens makes itself, from a few oscillators and one second of noise.
// They go through the meadow's own sound (src/audio.js: one AudioContext, one master gain, its compressor), so that M
// silences all of it at once, also what is still ringing, and the volume is one setting for the whole page.  If the
// meadow's sound is not there (it could not start), the camera makes a context of its own.
// Nothing starts at full level: every sound has an attack of a few milliseconds and fades out, so nothing clicks.
// games/meadow-lens/soundcheck.py renders each sound offline and measures it (peak, clicks, tails).
const VOL_KEY = 'meadow-lens-vol';

export function createCameraFoley() {
  let ac = null, out = null, shared = false, offline = false, noise = null;
  let muted = false, vol = 1;
  try {
    muted = localStorage.getItem('bm-sound') === '0';
    const v = parseFloat(localStorage.getItem(VOL_KEY));
    if (v >= 0.25 && v <= 1.5) vol = v;
  } catch (_) { /* a browser that keeps nothing: sound on, at its usual level */ }
  let motor = null, motorG = null, motorF = null, lastBeep = -9, lastFlutter = -9, lastPing = -9, chimes = 0, foot = 1;

  function wire() {
    const n = ac.sampleRate, d = (noise = ac.createBuffer(1, n, n)).getChannelData(0);
    let s = 22222;
    for (let i = 0; i < n; i++) { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; d[i] = s / 2147483648 - 1; }
    motor = null;
  }
  function applyVolume() {
    const a = window.BG && window.BG.audio && window.BG.audio();
    if (a && a.ac && (shared || !ac)) { if (a.on) a.master.gain.setTargetAtTime(1.5 * vol, a.ac.currentTime, 0.15); }     // (the meadow's master, also before my first sound)
    else if (!shared && ac && !offline) out.gain.setTargetAtTime(muted ? 0 : 1.5 * vol, ac.currentTime, 0.05);
  }
  function ensure() {
    if (offline) return ac;
    if (muted) return null;
    if (!ac) {
      const a = window.BG && window.BG.audio && window.BG.audio();
      if (a && a.ac) { ac = a.ac; out = a.master; shared = true; }
      else {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        try { ac = new AC(); } catch (_) { return null; }
        const c = ac.createDynamicsCompressor();
        c.threshold.value = -18; c.ratio.value = 3;
        out = ac.createGain(); out.connect(c).connect(ac.destination);
      }
      wire(); applyVolume();
    }
    if (ac.state === 'suspended') { ac.resume(); return null; }      // (the sound of this moment is skipped, not played late)
    return ac;
  }
  // a gain that rises in `a` seconds to `peak`, holds for `hold`, and dies away with time constant `tau`
  function env(t, a, peak, hold, tau) {
    const g = ac.createGain(), G = g.gain;
    G.setValueAtTime(0, t); G.linearRampToValueAtTime(peak, t + a); G.setTargetAtTime(0, t + a + hold, tau);
    return g;
  }
  function tone(t, hz, type, a, peak, hold, tau, dest) {
    const o = ac.createOscillator(), g = env(t, a, peak, hold, tau);
    o.type = type; o.frequency.setValueAtTime(hz, t);
    o.connect(g).connect(dest || out); o.start(t); o.stop(t + a + hold + tau * 7);
    return o;
  }
  // noise through a band-pass (from f0 to f1 over its length), `len` seconds long, with a soft start and end
  function hiss(t, len, f0, f1, q, peak, a, dest) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), G = g.gain;
    s.buffer = noise; s.loop = true;
    f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + len);
    G.setValueAtTime(0, t); G.linearRampToValueAtTime(peak, t + a); G.setTargetAtTime(0, t + a + len * 0.35, len * 0.2);
    s.connect(f).connect(g).connect(dest || out); s.start(t, Math.random() * 0.8); s.stop(t + a + len * 1.8);
    return g;
  }

  const api = {
    isMuted: () => muted,
    setMuted(v) { muted = !!v; applyVolume(); },
    volume: () => vol,
    // louder or softer by a quarter (step +1, -1), or as it is (0): the whole page's sound, the meadow's too
    setVolume(step) {
      if (step) {
        vol = Math.max(0.25, Math.min(1.5, Math.round((vol + step * 0.25) * 4) / 4));
        try { localStorage.setItem(VOL_KEY, String(vol)); } catch (_) { /* for this visit */ }
      }
      applyVolume();
      return vol;
    },
    applyVolume,
    // for a rendering offline (soundcheck.py)
    into(context, dest) { ac = context; out = dest; offline = true; shared = false; wire(); },

    // The shutter: the mirror's slap and the curtain, two soft dry bursts 36 ms apart over a small thump; then the
    // film is wound on. `last`: the roll is full, and the film runs back into its can.
    shutter(last) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      hiss(t, 0.03, 2100, 1500, 1.1, 0.16, 0.002);
      hiss(t + 0.036, 0.04, 1700, 1100, 1.1, 0.13, 0.002);
      const o = tone(t, 120, 'sine', 0.003, 0.085, 0.01, 0.022);
      o.frequency.exponentialRampToValueAtTime(58, t + 0.07);
      // winding on: a ratchet of small teeth
      const w = c.createGain(), W = w.gain, n = last ? 44 : 7, t1 = t + (last ? 0.5 : 0.11), gap = last ? 0.03 : 0.024;
      W.setValueAtTime(1, t1);
      for (let k = 0; k < n; k++) hiss(t1 + k * gap * (last ? 1 - k * 0.006 : 1), 0.012, 2600 + (k % 3) * 300, 2000, 2.2, last ? 0.03 : 0.035, 0.002, w);
      w.connect(out);
      if (last) { hiss(t1, 1.35, 500, 1100, 1.5, 0.028, 0.2); tone(t1 + 1.42, 180, 'sine', 0.003, 0.07, 0.01, 0.03); }
    },
    // The lens has found its subject: two soft high notes.
    focusBeep() {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      if (t - lastBeep < 0.3) return;
      lastBeep = t;
      tone(t, 1174.7, 'sine', 0.006, 0.03, 0.02, 0.02);
      tone(t + 0.07, 1568, 'sine', 0.006, 0.03, 0.03, 0.03);
    },
    // A butterfly takes fright: a few fast wingbeats that fade as it goes.
    flutter() {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      if (t - lastFlutter < 0.35) return;
      lastFlutter = t;
      for (let k = 0; k < 7; k++) hiss(t + k * 0.043, 0.03, 900 - k * 40, 620, 1.3, 0.1 * Math.exp(-k * 0.3), 0.006);
    },
    // A reward: 2 an assignment done (four notes rising), 1 a fine photograph (two).  Each time from another note
    // of the scale, so that a run of good shots is not the same jingle over and over.
    chime(big) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.05, root = [523.25, 587.33, 659.25, 783.99, 880][chimes++ % 5];
      const steps = big ? [1, 1.25, 1.5, 2] : [1, 1.5];
      steps.forEach((m, k) => {
        tone(t + k * 0.085, root * m, 'sine', 0.012, 0.055, 0.03, 0.16);
        tone(t + k * 0.085, root * m * 2, 'sine', 0.008, 0.012, 0.01, 0.07);
      });
    },
    // The sense ping: a soft rising call.
    ping() {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      if (t - lastPing < 0.4) return;
      lastPing = t;
      const o = tone(t, 620, 'sine', 0.012, 0.045, 0.1, 0.07);
      o.frequency.exponentialRampToValueAtTime(930, t + 0.2);
      const e = tone(t + 0.24, 930, 'sine', 0.02, 0.012, 0.05, 0.12);        // and its echo
      e.frequency.setValueAtTime(930, t + 0.24);
    },
    // The zoom ring's motor: heard only while the focal length changes (rate: octaves a second, either way).
    zoom(rate) {
      const r = Math.min(1, Math.abs(rate) / 1.6);
      if (!motor) {
        if (r < 0.02) return;
        const c = ensure(); if (!c) return;
        motor = c.createBufferSource(); motorF = c.createBiquadFilter(); motorG = c.createGain();
        motor.buffer = noise; motor.loop = true;
        motorF.type = 'bandpass'; motorF.Q.value = 5; motorF.frequency.value = 520;
        motorG.gain.value = 0;
        motor.connect(motorF).connect(motorG).connect(out); motor.start();
      }
      const now = ac.currentTime;
      motorG.gain.setTargetAtTime(muted ? 0 : r * 0.05, now, 0.04);
      motorF.frequency.setTargetAtTime(480 + r * 320, now, 0.05);
    },
    // Cloth and grass as I crouch (down) or stand up.
    rustle(down) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      hiss(t, 0.26, down ? 2400 : 1300, down ? 1200 : 2400, 0.8, 0.045, 0.05);
      hiss(t + 0.09, 0.16, 3600, 2800, 1.2, 0.02, 0.04);
    },
    // I draw breath and hold it (1); I let it out (0).
    breath(hold) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      if (hold) hiss(t, 0.45, 900, 1700, 1.6, 0.03, 0.16);
      else hiss(t, 0.7, 1500, 700, 1.4, 0.035, 0.12);
    },
    // The UV filter turned onto the lens (1) or off it (0): glass against metal.
    lens(on) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      hiss(t, 0.02, 3200, 2400, 2, 0.04, 0.002);
      tone(t + 0.012, on ? 2093 : 1568, 'sine', 0.004, 0.022, 0.01, 0.05);
      tone(t + 0.012, on ? 3136 : 2093, 'sine', 0.004, 0.008, 0.01, 0.03);
    },
    // Dusk falls (1): two soft low notes, the second below the first.  Day returns (0): the same, upwards.
    dusk(night) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.01, a = night ? 293.7 : 220, b = night ? 220 : 329.6;
      tone(t, a, 'sine', 0.12, 0.04, 0.2, 0.4); tone(t, a * 2, 'sine', 0.12, 0.008, 0.1, 0.25);
      tone(t + 0.5, b, 'sine', 0.12, 0.04, 0.3, 0.6); tone(t + 0.5, b * 1.5, 'sine', 0.15, 0.01, 0.2, 0.5);
    },
    // A step through the grass: softer crouched, firmer at a run; left foot and right.
    step(crouched, sprinting) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004, lvl = crouched ? 0.014 : sprinting ? 0.04 : 0.026;
      foot = -foot;
      let dest = out;
      if (c.createStereoPanner) { dest = c.createStereoPanner(); dest.pan.value = foot * 0.18; dest.connect(out); }
      const f = 1900 * (0.85 + Math.random() * 0.3);
      hiss(t, crouched ? 0.16 : 0.11, f, f * 0.6, 0.7, lvl, 0.012, dest);
      if (!crouched) tone(t, 82 + Math.random() * 14, 'sine', 0.006, lvl * 0.9, 0.01, 0.025, dest);       // the foot itself
    },
  };
  // No sound is worth a photograph: whatever goes wrong in one of these is swallowed here.
  for (const k of Object.keys(api)) {
    const f = api[k];
    if (typeof f === 'function') api[k] = (...a) => { try { return f(...a); } catch (e) { return undefined; } };
  }
  return api;
}
