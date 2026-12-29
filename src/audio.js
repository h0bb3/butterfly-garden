// AUDIO: procedural ambience with Web Audio, no sound files. Wind in the grass, rustling oak leaves, crickets,
// a passing bee and songbirds. Browsers only allow sound after a user gesture, so it starts on the first click, tap
// or key press; M (or the Sound button on touch screens) mutes it and the choice is remembered.
// Every node is built once. Per frame there is only a cheap throttled update that moves AudioParams, and the birds
// and the bee are scheduled ahead as parameter automation, never as new nodes.
import { WORLD } from './core/world.js';

const OAK = [0, 9, 0];          // canopy centre of the oak (m)

export function createAudio(ctx) {
  const Q = new URLSearchParams(location.search);
  const LIVE = !Q.has('capture') && !Q.has('bench') && !!window.AudioContext;
  const TOUCH = matchMedia('(pointer: coarse)').matches;
  let on = localStorage.getItem('bm-sound') !== '0';
  let ac = null, master, windLo, windLoF, grass, grassF, leaves, air, crick, crickets = [], bee, beeP, beeF, birds = [];
  let btn = null;
  const rnd = (a, b) => a + Math.random() * (b - a);

  function noiseBuffer(sec, pink) {
    const n = ac.sampleRate * sec | 0, b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = b.getChannelData(c);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.random() * 2 - 1;
        if (!pink) { d[i] = w; continue; }
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      }
      // crossfade the loop point so the loop never clicks
      const f = 2048;
      for (let i = 0; i < f; i++) { const k = i / f; d[i] = d[i] * k + d[n - f + i] * (1 - k); }
    }
    return b;
  }
  const src = buf => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.loopEnd = buf.duration - 2048 / ac.sampleRate; s.start(0, Math.random() * buf.duration * 0.5); return s; };
  const filt = (type, f, q) => { const n = ac.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q ?? 0.7; return n; };
  const gain = v => { const g = ac.createGain(); g.gain.value = v; return g; };
  const osc = (type, f) => { const o = ac.createOscillator(); o.type = type; o.frequency.value = f; o.start(); return o; };

  function build(context) {
    ac = context || new AudioContext({ latencyHint: 'playback' });
    master = gain(0);
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3;
    master.connect(comp).connect(ac.destination);
    const pink = noiseBuffer(6, true), white = noiseBuffer(3, false);

    // open air: a diffuse reverb from a generated impulse (decaying noise that darkens as it fades), so birds
    // and the bee sound like they are out in the meadow and not in a tin can
    const room = ac.createConvolver(), irN = ac.sampleRate * 1.8 | 0, ir = ac.createBuffer(2, irN, ac.sampleRate);
    for (let c = 0; c < 2; c++) {
      const d = ir.getChannelData(c); let lp = 0;
      for (let i = 0; i < irN; i++) { const k = i / irN, a = 0.6 - 0.55 * k; lp += (Math.random() * 2 - 1 - lp) * a; d[i] = lp * Math.pow(1 - k, 3) * (i < 300 ? i / 300 : 1); }
    }
    room.buffer = ir;
    const wet = gain(0.55); room.connect(wet).connect(master);

    // wind: a low roar that grows with height and speed, and the hiss of grass blades near the ground
    windLoF = filt('lowpass', 380, 0.5); windLo = gain(0);
    src(pink).connect(windLoF).connect(windLo).connect(master);
    grassF = filt('bandpass', 2200, 0.45); grass = gain(0);
    const gsrc = src(pink), hs = filt('highshelf', 5000); hs.gain.value = -8;
    gsrc.connect(grassF).connect(hs).connect(grass).connect(master);
    // high air: the soft shimmer on top of the wind that rises with each gust
    const asrc = src(pink), ahp = filt('highpass', 3200, 0.5), alp = filt('lowpass', 5200, 0.7); air = gain(0);
    asrc.connect(ahp).connect(alp).connect(air).connect(master);

    // oak leaves: bright noise chopped by a fast random envelope (slow noise at audio rate on the gain) = rattling
    const lsrc = src(white), lhp = filt('highpass', 2400), lbp = filt('peaking', 6000, 0.8); lbp.gain.value = 5;
    const chop = gain(0), lfo = src(white), llp = filt('lowpass', 22, 0.9), ldepth = gain(5.5);
    lfo.connect(llp).connect(ldepth).connect(chop.gain);
    leaves = gain(0);
    lsrc.connect(lhp).connect(lbp).connect(chop).connect(leaves).connect(master);

    // crickets: a tone near 4.5 kHz with a little rasp, sounded in chirps of 2-5 soft pulses (scheduled in chirp())
    crick = gain(0); crick.connect(master); crick.connect(room);
    const cw = ac.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, 0.18, 0.05]));
    for (const [f, pan, d] of [[4420, -0.65, 0.3], [4710, 0.5, 0.7], [4150, 0.1, 0.9], [4930, 0.8, 0.5]]) {
      const c = osc('sine', f), g = gain(0), lp = filt('lowpass', 9000 - 4000 * d, 0.5), p = new StereoPannerNode(ac, { pan }), v = gain(1 - 0.6 * d);
      c.setPeriodicWave(cw);
      c.connect(g).connect(lp).connect(v).connect(p); p.connect(crick);
      NEXT[crickets.length] = rnd(0.5, 3);
      crickets.push({ c, g, f, per: rnd(0.45, 0.85), n: 3 + (Math.random() * 2 | 0) });
    }

    // a bee: two detuned buzzes through a lowpass, flown past now and then
    const b1 = osc('sawtooth', 182), b2 = osc('sawtooth', 186.5), bv = osc('sine', 5.3), bvg = gain(4);
    bv.connect(bvg); bvg.connect(b1.frequency); bvg.connect(b2.frequency);
    beeF = filt('lowpass', 700, 2.5); bee = gain(0); beeP = new StereoPannerNode(ac);
    b1.connect(beeF); b2.connect(beeF); beeF.connect(bee).connect(beeP); beeP.connect(master); beeP.connect(room);

    // songbirds: a near-pure tone with faint harmonics, plus a narrow band of breath noise that follows its pitch,
    // with a slow shallow vibrato; songs are scheduled as gliding frequency and soft gain automation
    const wave = ac.createPeriodicWave(new Float32Array([0, 0, 0, 0]), new Float32Array([0, 1, 0.09, 0.025]));
    for (let i = 0; i < 3; i++) {
      const o = osc('sine', 3000), vib = osc('sine', 12), vg = gain(0), g = gain(0), p = new StereoPannerNode(ac), lp = filt('lowpass', 7000, 0.5);
      o.setPeriodicWave(wave);
      const br = src(white), bf = filt('bandpass', 3000, 9), bg = gain(0.5);
      vib.connect(vg).connect(o.frequency);
      br.connect(bf).connect(bg).connect(g);
      o.connect(g).connect(lp).connect(p); p.connect(master); p.connect(room);
      NEXT[4 + i] = 2 + i * 3.5 + rnd(0, 3);
      birds.push({ o, bf, vib, vg, g, p, lp });
    }
    master.gain.setTargetAtTime(on ? 1.5 : 0, ac.currentTime, 1.2);
  }

  // one phrase of song, starting at t0; returns its length (s)
  function sing(b, t0) {
    const { o, bf, vg, g, vib, p, lp } = b, F = o.frequency, B = bf.frequency, A = g.gain;
    const kind = Math.random(), dist = rnd(0, 1);
    p.pan.setValueAtTime(rnd(-0.9, 0.9), t0);
    lp.frequency.setValueAtTime(7500 - 4500 * dist, t0);
    const vol = 0.11 * (1 - 0.7 * dist);
    let t = t0;
    // a note glides (curved, not linear) from f0 to f1 and swells in and out; vd = vibrato depth as a fraction of f
    const note = (f0, f1, d, v, vd, vr) => {
      F.setTargetAtTime(f0, t, 0.003); F.setTargetAtTime(f1, t + d * 0.15, d * 0.35);
      B.setTargetAtTime(f0, t, 0.003); B.setTargetAtTime(f1, t + d * 0.15, d * 0.35);
      vib.frequency.setValueAtTime(vr, t); vg.gain.setTargetAtTime(vd * f0, t, 0.01);
      A.setTargetAtTime(v, t, d * 0.12); A.setTargetAtTime(0, t + d * 0.55, d * 0.16);
      t += d;
    };
    if (kind < 0.4) {                       // warble: a run of short sweeping notes
      const n = 5 + (Math.random() * 6 | 0), base = rnd(2600, 3800);
      for (let i = 0; i < n; i++) { const f = base * rnd(0.75, 1.35); note(f, f * rnd(0.8, 1.3), rnd(0.07, 0.15), vol * rnd(0.6, 1), rnd(0, 0.012), rnd(9, 18)); t += rnd(0.01, 0.06); }
    } else if (kind < 0.7) {                // trill: one note repeated fast, rising or falling
      const n = 8 + (Math.random() * 10 | 0), f = rnd(3800, 5600), dir = rnd(0.97, 1.03);
      for (let i = 0; i < n; i++) { const fi = f * Math.pow(dir, i); note(fi * 1.12, fi * 0.9, 0.045, vol * 0.8, 0, 10); t += 0.02; }
    } else {                                // fluted call: two or three mellow slurred notes, blackbird-like
      const n = 2 + (Math.random() * 2 | 0), base = rnd(1700, 2500);
      for (let i = 0; i < n; i++) { const f = base * rnd(0.85, 1.25); note(f, f * rnd(0.9, 1.15), rnd(0.2, 0.36), vol * 1.2, rnd(0.004, 0.01), rnd(5, 7)); t += rnd(0.04, 0.12); }
    }
    return t - t0;
  }

  // one chirp: n pulses, each a short swell with a slight pitch drop; rhythm and pulse count drift like a live insect
  function chirp(k, t0) {
    const n = k.n + (Math.random() < 0.25 ? (Math.random() < 0.5 ? -1 : 1) : 0), A = k.g.gain, F = k.c.frequency;
    let t = t0;
    for (let i = 0; i < n; i++) {
      const pd = rnd(0.014, 0.02), f = k.f * rnd(0.995, 1.005);
      F.setValueAtTime(f * 1.01, t); F.linearRampToValueAtTime(f * 0.985, t + pd);
      A.setTargetAtTime(rnd(0.7, 1) * (i === 0 ? 0.7 : 1), t, 0.003); A.setTargetAtTime(0, t + pd * 0.6, 0.004);
      t += pd + rnd(0.012, 0.018);
    }
    return t - t0;
  }

  function flyBee(t0) {
    const d = rnd(2.5, 5), side = Math.random() < 0.5 ? -1 : 1;
    beeP.pan.setValueAtTime(-0.9 * side, t0); beeP.pan.linearRampToValueAtTime(0.9 * side, t0 + d);
    const A = bee.gain, pk = rnd(0.025, 0.06);
    A.setValueAtTime(0, t0); A.linearRampToValueAtTime(pk, t0 + d * 0.5); A.linearRampToValueAtTime(0, t0 + d);
    beeF.frequency.setValueAtTime(450, t0); beeF.frequency.linearRampToValueAtTime(950, t0 + d * 0.5); beeF.frequency.linearRampToValueAtTime(450, t0 + d);
  }

  function setOn(v) {
    on = v; localStorage.setItem('bm-sound', v ? '1' : '0');
    if (btn) btn.classList.toggle('on', v);
    if (ac) master.gain.setTargetAtTime(v ? 1.5 : 0, ac.currentTime, 0.25);
  }
  const wake = () => {
    if (!ac) { build(); T[0] = 0.1; }   // the first mix at once
    if (ac.state === 'suspended' && !document.hidden) ac.resume();
  };
  // The mix, every 0.1 s. All its arithmetic is in mix(), on typed arrays: the engine's warm-up runs it through
  // update() thousands of times before there is any sound, so V8 has optimized it and no number is boxed. play() then
  // hands the results to Web Audio, where each value passed to an AudioParam is one small number object: that, and the
  // notes scheduled ahead, is all the sound allocates.
  // T: 0 since the last mix (s), 1 audio time of the last mix (s), 2 camera speed, smoothed (m/s), 3 audio time now (s)
  const T = new Float64Array([0, -0.1, 0, 0]), P0 = new Float64Array(3);   // P0: the camera at the last mix
  const M = new Float64Array(8);        // out of mix(): the seven AudioParam targets in the order of play(), and how low the camera is
  const NEXT = new Float64Array(8), DUE = new Uint8Array(8);   // when crickets 0-3, birds 4-6 and the bee (7) sound next (s), and whose turn it is
  const hf = ctx.heightField, HN = WORLD.HM_N, HCELL = 2 * WORLD.HM_HALF / HN;
  function mix(c) {
    const x = c.camPos[0], y = c.camPos[1], z = c.camPos[2], t = c.time, now = T[3], dtu = now - T[1];
    T[1] = now;
    // camera speed (m/s), smoothed; ignore jumps (pose changes, the flight path looping)
    const dx = x - P0[0], dy = y - P0[1], dz = z - P0[2];
    let v = Math.sqrt(dx * dx + dy * dy + dz * dz) / (dtu > 0.05 ? dtu : 0.1);   // (0 while there is no sound: a step of 0.1 s)
    if (v > 40) v = 0;
    const spd = T[2] + (v - T[2]) * 0.35; T[2] = spd; P0[0] = x; P0[1] = y; P0[2] = z;
    // gusts: slow overlapping swells (not tied to the GPU field, but at its pace)
    let gust = 0.55 + 0.25 * Math.sin(t * 0.23) + 0.15 * Math.sin(t * 0.61 + 1.3) + 0.08 * Math.sin(t * 1.37 + 0.4);
    if (gust < 0.15) gust = 0.15;
    // ctx.heightAt(x, z), written inline: a call with float arguments boxes them whenever V8 does not inline it
    let fx = (x + WORLD.HM_HALF) / HCELL - 0.5, fz = (z + WORLD.HM_HALF) / HCELL - 0.5;
    fx = fx < 0 ? 0 : fx > HN - 1.001 ? HN - 1.001 : fx; fz = fz < 0 ? 0 : fz > HN - 1.001 ? HN - 1.001 : fz;
    const ix = fx | 0, iz = fz | 0, tx = fx - ix, tz = fz - iz, i0 = iz * HN + ix;
    const a = hf[i0], b = hf[i0 + 1], d = hf[i0 + HN], e = hf[i0 + HN + 1];
    let h = y - (a + (b - a) * tx + (d - a) * tz + (a - b - d + e) * tx * tz); if (h < 0) h = 0;
    const low = h < 1 ? 1 : h > 8 ? 0 : 1 - (h - 1) / 7;           // 1 down in the grass, 0 high above it
    const s = spd > 12 ? 1 : spd / 12;
    M[0] = (0.22 + 0.35 * (1 - low)) * gust + 0.35 * s;
    M[1] = 260 + 300 * gust + 900 * s;
    M[2] = (0.05 + 0.32 * low) * gust * gust;
    M[3] = 1500 + 1400 * gust;
    M[4] = (0.09 + 0.1 * low) * gust * gust + 0.07 * s;
    const ox = x - OAK[0], oy = y - OAK[1], oz = z - OAK[2], od = Math.sqrt(ox * ox + oy * oy + oz * oz);
    const near = od < 10 ? 1 : od > 55 ? 0 : 1 - (od - 10) / 45;
    M[5] = near * near * (0.03 + 0.1 * gust);
    M[6] = (0.0015 + 0.006 * low) * (1 + 2.2 * c.G[143]);   // by night the crickets have the meadow; the birds and the bee sleep
    M[7] = low;
    for (let i = 0; i < 8; i++) DUE[i] = now >= NEXT[i] - (i < 4 ? 0.25 : i < 7 ? 0.3 : 0) ? 1 : 0;
  }
  // Is it time for the next mix? Runs every frame, on the frame's own clock: asking the AudioContext for its time makes a number each time.
  const due = c => { const d = T[0] + c.dt; T[0] = d < 0.1 ? d : d < 0.2 ? d - 0.1 : 0; return d >= 0.1; };
  function play(now) {
    const k = 0.35;                                                   // smoothing time constant (s)
    windLo.gain.setTargetAtTime(M[0], now, k);
    windLoF.frequency.setTargetAtTime(M[1], now, k);
    grass.gain.setTargetAtTime(M[2], now, k);
    grassF.frequency.setTargetAtTime(M[3], now, k);
    air.gain.setTargetAtTime(M[4], now, k);
    leaves.gain.setTargetAtTime(M[5], now, k);
    crick.gain.setTargetAtTime(M[6], now, 0.8);
    for (let i = 0; i < 4; i++) {
      if (!DUE[i]) continue;
      const k = crickets[i], t0 = Math.max(now + 0.03, NEXT[i]);
      chirp(k, t0);
      NEXT[i] = t0 + k.per * rnd(0.9, 1.12) + (Math.random() < 0.06 ? rnd(2, 7) : 0);   // now and then it pauses
    }
    for (let i = 4; i < 7; i++) {
      if (DUE[i]) NEXT[i] = ctx.G[143] > 0.5 ? now + rnd(2, 6) : now + 0.3 + sing(birds[i - 4], Math.max(now + 0.05, NEXT[i])) + rnd(2, 9);
    }
    if (DUE[7]) { if (NEXT[7] > 0 && ctx.G[143] < 0.5) flyBee(now + 0.05); NEXT[7] = now + rnd(10, 25) * (1.6 - 0.6 * M[7]); }
  }

  // tooling (tools/reel.py): render the soundtrack offline. path = [x, y, z, simTime] every 0.1 s; returns a 16-bit
  // stereo WAV as base64. Same graph and same update as live, just faster than real time.
  if (window.BG) BG.audioRender = async (path, rate = 48000) => {
    const dur = path.length * 0.1 + 0.5;
    crickets = []; birds = []; NEXT[7] = 0; T[2] = 0; P0.set(path[0].slice(0, 3));
    build(new OfflineAudioContext(2, Math.ceil(dur * rate), rate));
    master.gain.cancelScheduledValues(0); master.gain.value = 1.5;
    const c = { G: ctx.G, camPos: new Float64Array(3), time: 0 };
    for (let i = 0; i < path.length; i++) { c.camPos.set(path[i].slice(0, 3)); c.time = path[i][3]; T[1] = T[3] = i * 0.1; mix(c); play(i * 0.1); }
    const buf = await ac.startRendering(), n = buf.length, L = buf.getChannelData(0), R = buf.getChannelData(1);
    const wav = new DataView(new ArrayBuffer(44 + n * 4)), str = (o, s) => { for (let i = 0; i < s.length; i++) wav.setUint8(o + i, s.charCodeAt(i)); };
    str(0, 'RIFF'); wav.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true);
    wav.setUint16(22, 2, true); wav.setUint32(24, rate, true); wav.setUint32(28, rate * 4, true); wav.setUint16(32, 4, true); wav.setUint16(34, 16, true);
    str(36, 'data'); wav.setUint32(40, n * 4, true);
    for (let i = 0; i < n; i++) {
      wav.setInt16(44 + i * 4, Math.max(-1, Math.min(1, L[i])) * 32767, true);
      wav.setInt16(46 + i * 4, Math.max(-1, Math.min(1, R[i])) * 32767, true);
    }
    const u8 = new Uint8Array(wav.buffer); let bin = '';
    for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
    ac = null;
    return btoa(bin);
  };
  if (!LIVE) return null;

  for (const ev of ['pointerdown', 'pointerup', 'keydown', 'touchend']) addEventListener(ev, wake, { capture: true, passive: true });
  addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) setOn(!on); });
  document.addEventListener('visibilitychange', () => { if (!ac) return; if (document.hidden) ac.suspend(); else ac.resume(); });
  if (TOUCH) {
    btn = document.createElement('div');
    btn.className = 'tb ts' + (on ? ' on' : '');
    btn.textContent = 'Sound';
    btn.style.cssText = 'position:fixed;z-index:5;left:max(12px,env(safe-area-inset-left));top:max(12px,env(safe-area-inset-top));display:grid;place-items:center;height:36px;padding:0 14px;border-radius:18px;background:#0006;border:1.5px solid #fff5;color:#fff;font:600 13px system-ui,sans-serif;touch-action:none';
    btn.addEventListener('click', () => { wake(); setOn(!on); btn.style.background = on ? '#f3cf7acc' : '#0006'; btn.style.color = on ? '#1d1405' : '#fff'; });
    if (on) { btn.style.background = '#f3cf7acc'; btn.style.color = '#1d1405'; }
    document.body.appendChild(btn);
  }

  window.BG && (BG.audio = () => ({ ac, master, on }));   // tooling: level checks
  return {
    name: 'audio',
    update(c) {
      const off = ac === null || !window.BG.ready;      // no sound yet, or the engine is still warming up
      if (!off && ac.state !== 'running') return;
      if (!due(c)) return;
      if (off) { mix(c); T[1] = -0.1; T[2] = 0; return; }   // only so that V8 has mix() optimized when the sound starts; nothing of it is kept
      if (T[1] < 0) P0.set(c.camPos);                   // the first mix: at rest where the camera is
      const now = T[3] = ac.currentTime;
      mix(c);
      play(now);
    },
  };
}
