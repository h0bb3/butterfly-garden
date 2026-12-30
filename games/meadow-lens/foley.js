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
  let motor = null, motorG = null, lastBeep = -9, lastFlutter = -9, lastPing = -9, chimes = 0, foot = 1;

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
  // noise through a band-pass (from f0 to f1 over its length), `len` seconds long, with a soft start and end;
  // `top`: nothing above that (a band-pass alone lets a good deal of hiss through)
  function hiss(t, len, f0, f1, q, peak, a, dest, top) {
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(), G = g.gain;
    s.buffer = noise; s.loop = true;
    f.type = 'bandpass'; f.Q.value = q; f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + len);
    G.setValueAtTime(0, t); G.linearRampToValueAtTime(peak, t + a); G.setTargetAtTime(0, t + a + len * 0.35, len * 0.2);
    let last = s.connect(f);
    if (top) { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = top; lp.Q.value = 0.7; last = last.connect(lp); }
    last.connect(g).connect(dest || out); s.start(t, Math.random() * 0.8); s.stop(t + a + len * 1.8);
    return g;
  }
  // the thin whine of a very small motor (from f0 to f1 over its length): heard under the teeth, hardly by itself
  function whine(t, len, f0, f1, peak, dest) {
    const o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(), G = g.gain;
    o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, t); o.frequency.linearRampToValueAtTime(f1, t + len);
    f.type = 'bandpass'; f.Q.value = 3; f.frequency.value = (f0 + f1) * 1.5;
    G.setValueAtTime(0, t); G.linearRampToValueAtTime(peak, t + 0.05); G.setValueAtTime(peak, t + len - 0.05); G.linearRampToValueAtTime(0, t + len);
    o.connect(f).connect(g).connect(dest || out); o.start(t); o.stop(t + len + 0.05);
  }

  // Small teeth: nine as the film is wound on a frame, 56 that run faster and faster (33 a second to 50) as it runs back.
  let reel = null;                  // the film running back: one way out, so that a new roll can still it
  function teeth(t1, n, dest) {
    const w = ac.createGain(), back = n > 9;
    let at = t1;
    for (let k = 0; k < n; k++) {
      hiss(at, 0.01, 2400 + (k % 3) * 400, 1900, 2.2, back ? 0.0225 : 0.052, 0.002, w);
      at += back ? 0.03 - k * 0.00018 : 0.019;
    }
    w.connect(dest || out);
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

    // The shutter: the mirror's slap and the curtain, two soft dry bursts 36 ms apart, with the camera's body under
    // them (a short low knock); then the film is wound on, a quick run of small teeth. `last`: the roll is full, and
    // the film runs back into its can: teeth that run faster and faster over the rub of the film and a thin motor,
    // until its end snaps free.
    shutter(last) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      hiss(t, 0.03, 2100, 1500, 1.1, 0.14, 0.002);
      hiss(t + 0.036, 0.04, 1700, 1100, 1.1, 0.115, 0.002);
      hiss(t, 0.035, 360, 300, 2, 0.2, 0.003); hiss(t + 0.036, 0.035, 340, 280, 2, 0.15, 0.003);
      const o = tone(t, 180, 'triangle', 0.003, 0.06, 0.004, 0.012);
      o.frequency.exponentialRampToValueAtTime(95, t + 0.04);
      if (!last) teeth(t + 0.11, 9);
    },
    // The roll is full (the last frame is on it): the film runs back.
    rewind() {
      const c = ensure(); if (!c) return;
      const t1 = c.currentTime + 0.3, r = c.createGain();
      r.connect(out); reel = r;
      teeth(t1, 56, r);
      hiss(t1, 1.4, 1900, 3000, 2, 0.008, 0.2, r);
      whine(t1, 1.42, 700, 820, 0.0055, r);
      hiss(t1 + 1.46, 0.008, 3600, 3000, 3, 0.11, 0.001, r); tone(t1 + 1.46, 190, 'sine', 0.003, 0.04, 0.006, 0.014, r);        // the end of the film snaps free
    },
    // A new roll is loaded: whatever is left of the old one running back is stilled.
    newRoll() { if (reel && ac) { reel.gain.setTargetAtTime(0, ac.currentTime, 0.02); reel = null; } },
    // The lens has found its subject: two soft high notes.
    focusBeep() {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      if (t - lastBeep < 0.3) return;
      lastBeep = t;
      tone(t, 1174.7, 'sine', 0.006, 0.03, 0.02, 0.02);
      tone(t + 0.07, 1568, 'sine', 0.006, 0.025, 0.03, 0.03);
    },
    // A butterfly takes fright: a few fast wingbeats that fade as it goes.
    flutter() {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      if (t - lastFlutter < 0.35) return;
      lastFlutter = t;
      for (let k = 0; k < 7; k++) hiss(t + k * 0.043 + Math.random() * 0.008, 0.03, 3300 - k * 110, 2600, 0.8, 0.04 * Math.exp(-k * 0.3) * (0.7 + Math.random() * 0.6), 0.01);
    },
    // A reward: 2 an assignment done (four notes rising), 1 a fine photograph (two).  Each time from another note
    // of the scale, so that a run of good shots is not the same jingle over and over.
    chime(big) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.05, root = [523.25, 587.33, 659.25, 783.99, 880][chimes++ % 5];
      const steps = big ? [1, 1.5, 5 / 3, 2.5] : [1, 1.5];           // (the fifth, the sixth and the third above the octave: open, not a doorbell)
      steps.forEach((m, k) => {
        tone(t + k * 0.085, root * m, 'sine', 0.012, k === 3 ? 0.04 : 0.055, 0.03, 0.16);
        tone(t + k * 0.085, root * m * 2, 'sine', 0.008, k === 3 ? 0.006 : 0.012, 0.01, 0.07);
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
    // The zoom ring's motor: heard only while the focal length changes (rate: octaves a second, either way).  Small
    // teeth, 45 a second, over the rub of the barrel: a loop of one second that runs a little faster with the ring.
    zoom(rate) {
      const r = Math.min(1, Math.abs(rate) / 1.6);
      if (!motor) {
        if (r < 0.02) return;
        const c = ensure(); if (!c) return;
        const n = c.sampleRate, gear = c.createBuffer(1, n, n), d = gear.getChannelData(0), src = noise.getChannelData(0);
        for (let i = 0; i < n; i++) {
          const ph = (i * 45 / n) % 1 * (n / 45) / n;          // seconds since the last tooth
          d[i] = src[i] * (0.3 + 0.8 * Math.exp(-ph / 0.004));
        }
        const f = c.createBiquadFilter(), lp = c.createBiquadFilter();
        motor = c.createBufferSource(); motorG = c.createGain(); motorG.gain.value = 0;
        motor.buffer = gear; motor.loop = true;
        f.type = 'bandpass'; f.Q.value = 1; f.frequency.value = 1300; lp.type = 'lowpass'; lp.frequency.value = 2400;
        motor.connect(f).connect(lp).connect(motorG).connect(out); motor.start();
      }
      const now = ac.currentTime;
      motorG.gain.cancelScheduledValues(now + 0.001);
      motorG.gain.setTargetAtTime(muted ? 0 : r * 0.03, now, 0.04);
      motorG.gain.setTargetAtTime(0, now + 1.5, 0.05);          // (if nobody tells it again, a page that has stopped: it runs down by itself)
      motor.playbackRate.setTargetAtTime(0.85 + r * 0.25, now, 0.06);
    },
    // Cloth as I crouch (down) or stand up: three soft low rubs that overlap, falling as I go down and rising as I
    // get up, and two blades of grass brushed by.
    rustle(down) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      for (let k = 0; k < 3; k++) {
        const f = [1300, 900, 500][down ? k : 2 - k];
        hiss(t + k * 0.075 + Math.random() * 0.02, 0.15, f * 1.15, f * 0.85, 1.2, 0.05 - k * 0.006, 0.035, null, f * 1.7);
      }
      for (let k = 0; k < 2; k++) { const f = 2500 + Math.random() * 1500; hiss(t + 0.06 + k * 0.11 + Math.random() * 0.04, 0.05, f, f * 0.8, 1.2, 0.0085, 0.02); }
    },
    // I draw breath and hold it (1); I let it out (0).  Air through an open mouth: two narrow bands, the mouth's own
    // (the upper one rises as I breathe in and sinks as I breathe out), not a hiss.
    breath(hold) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004, len = hold ? 0.45 : 0.7;
      hiss(t, len, hold ? 520 : 480, hold ? 480 : 440, 3.2, 0.027, 0.12, null, 3200);
      hiss(t, len, hold ? 1450 : 1750, hold ? 1750 : 1350, 3.5, 0.016, 0.12, null, 3200);
    },
    // The UV filter turned onto the lens (1) or off it (0): the thread's catch, and glass against metal, damped.
    lens(on) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004;
      hiss(t, 0.008, 3500, 3200, 4, 0.1, 0.001); hiss(t, 0.016, 900, 800, 2.5, 0.045, 0.002);
      tone(t + 0.01, on ? 880 : 659.3, 'sine', 0.004, 0.018, 0.008, 0.028);
      tone(t + 0.01, on ? 2217.5 : 1661.2, 'sine', 0.003, 0.005, 0.004, 0.03);
    },
    // Dusk falls (1): two soft low notes, the second below the first.  Day returns (0): the same, upwards.
    dusk(night) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.01, a = night ? 293.7 : 220, b = night ? 220 : 329.6;
      tone(t, a, 'sine', 0.12, 0.04, 0.2, 0.4); tone(t, a * 2, 'sine', 0.12, 0.008, 0.1, 0.25);
      tone(t + 0.5, b, 'sine', 0.12, 0.04, 0.3, 0.6); tone(t + 0.5, b * 1.5, 'sine', 0.15, 0.01, 0.2, 0.5);
    },
    // A step through the grass: blades brushed aside (a few small rustles, never twice alike, over a soft swish),
    // then the sole on the earth.  Softer crouched (the blades only), longer at a run; left foot and right.
    step(crouched, sprinting) {
      const c = ensure(); if (!c) return;
      const t = c.currentTime + 0.004, lvl = crouched ? 0.022 : sprinting ? 0.034 : 0.026;
      foot = -foot;
      let dest = out;
      if (c.createStereoPanner) { dest = c.createStereoPanner(); dest.pan.value = foot * 0.18; dest.connect(out); }
      const n = crouched ? 3 : sprinting ? 6 : 4, span = sprinting ? 0.32 : 0.24;
      for (let k = 0; k < n; k++) {
        const f = crouched ? 2400 + Math.random() * 1400 : 1500 + Math.random() * 2500;
        hiss(t + span * (k + Math.random() * 0.7) / n, 0.04 + Math.random() * 0.03, f, f * 0.75, 1.1, lvl * (0.7 + Math.random() * 0.6), 0.012, dest);
      }
      hiss(t, span * 0.8, 1400, 900, 0.7, lvl * (crouched ? 0.3 : 0.5), 0.02, dest);
      if (!crouched) {
        const o = tone(t + span * 0.45, 95, 'sine', 0.008, lvl * (sprinting ? 1.5 : 1.1), 0.012, 0.02, dest);
        o.frequency.exponentialRampToValueAtTime(55, t + span * 0.45 + 0.045);
      }
    },
  };
  // No sound is worth a photograph: whatever goes wrong in one of these is swallowed here.
  for (const k of Object.keys(api)) {
    const f = api[k];
    if (typeof f === 'function') api[k] = (...a) => { try { return f(...a); } catch (e) { return undefined; } };
  }
  return api;
}
