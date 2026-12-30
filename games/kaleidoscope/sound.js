// The soundscape of Kaleidoscope: one AudioContext, the sounds of voices.js, and a mix that follows the game.
//
//   the place      wind that comes from one side and goes to the other, the grass, the oak's leaves, a bee, grasshoppers, and birds that
//                  each sit somewhere (the oak, the forest's edge, the sky), so that they move round you as you turn
//   the swarm      its wings, few and many, and a chord: each butterfly that joins adds a voice to it, each one lost takes one away
//   the notes      what one wakes plays a phrase in the chord of the moment, on glass and strings; home answers in wood, with as many notes as
//                  came, and only a swarm has the strings on top. Each thing has a voice of its own: a listener has to tell them apart unseen
//   the danger     when a kite marks the group the birds fall silent, but for one alarm; then its call, slow wings overhead, the rush of its dive
//   the grass      down in it the world goes dull and far away, and the stems and one's own heart are close
//
// The game writes what it knows into I (sense() in main.js) and calls hit() when something happens. Everything here is a function
// of I, the events and chance, so the same track of both can be rendered offline (BG.soundRender), to be measured or listened to.
import { makeVoices, RATE } from './voices.js';

// I: 0 state of the game (0 title, 1 flown, 2 over, 3 paused) | 1 followers | 2 home | 3 daylight left (s) | 4 a kite: 0 none, 1 marks, 2 hangs, 3 dives
//    5 hidden 0/1 | 6 in the grass 0/1 | 7 speed (m/s) | 8 height over the ground | 9 wings beating 0..1 | 10 wings folded 0/1 | 11 nectar 0..1
//    12 night 0..1 | 13-15 the camera: x, z, yaw | 16-18 the kite that hunts, or the nearest: x, y, z | 19 the camera's height
//    20, 21 the nearest sleeper: x, z | 22 1 if there is one
export const I = new Float64Array(24);

// The chords, as semitones over c: by day bright and open, by dusk darker. The wind of the harmony changes every 13 to 18 seconds.
const DAY = [[0, 4, 7, 14], [9, 12, 16, 19], [5, 9, 12, 19], [7, 12, 14, 19], [4, 7, 11, 14], [2, 5, 9, 16]];
const EVE = [[9, 12, 16, 23], [5, 9, 12, 16], [2, 5, 9, 12], [4, 7, 11, 14], [0, 4, 7, 11]];
const PHRASES = [[0, 1, 2, 4], [0, 2, 1, 3], [2, 1, 3, 4], [0, 3, 2, 4], [1, 2, 4, 5], [3, 2, 1, 4], [0, 2, 4, 3]];
const THEME = [[0, 0], [2, 0.2], [4, 0.4], [3, 0.7], [5, 0.9], [7, 1.25]];       // the homecoming's tune: rungs of the chord's ladder, and when
const VOICES = [1, 2, 3, 5, 7, 10, 13, 17, 22, 28];      // the swarm's chord: so many followers bring in each voice
// The singers: sound, where it sits (x, y, z), how loud, seconds between songs (least, most), and when it sings: 1 by day, 2 at dusk, 4 in the dark
const SINGERS = [
  ['lark', 20, 45, -30, 0.5, 18, 40, 1], ['blackbird', 3, 9, -3, 0.62, 12, 26, 3], ['tit', -30, 7, -48, 0.42, 18, 42, 1], ['chiff', -80, 9, 40, 0.5, 24, 55, 1],
  ['hammer', 62, 3, 34, 0.5, 20, 46, 1], ['cuckoo', 30, 12, -140, 0.95, 38, 75, 1], ['pigeon', -60, 12, -110, 0.8, 24, 55, 3], ['nightingale', -48, 4, 30, 0.5, 9, 20, 2],
  ['owl', -20, 14, 120, 1, 16, 34, 4],
];

const FEAR = [0, 0.55, 0.9, 1], BELLS = [30, 20, 10];

export function createSoundscape() {
  const bank = {}, LAST = {};
  let ac = null, N = null, volume = 0.8, on = true, ready = false;
  try { on = localStorage.getItem('bm-sound') !== '0'; const v = parseFloat(localStorage.getItem('bm-volume')); if (v >= 0 && v <= 1) volume = v; } catch (e) {}

  const rnd = (a, b) => a + Math.random() * (b - a);
  const gain = v => { const g = ac.createGain(); g.gain.value = v; return g; };
  // (once a block of 128 samples is often enough for these: moved sample by sample, as is the rule, the filters cost most of the sound)
  const slow = p => { p.automationRate = 'k-rate'; return p; };
  const filt = (type, f, q) => { const n = ac.createBiquadFilter(); for (const p of [n.frequency, n.Q, n.gain, n.detune]) slow(p); n.type = type; n.frequency.value = Math.min(f, top()); n.Q.value = q ?? 0.7; return n; };
  const top = () => ac.sampleRate * 0.48;         // (a headset's telephone line runs at 16 kHz)
  const pan = p => { const n = new StereoPannerNode(ac, { pan: p }); slow(n.pan); return n; };
  const hz = semi => Math.pow(2, semi / 12);

  // The sounds are made while the page loads, one at a time with a breath between them.
  async function prepare() {
    const gate = new MessageChannel(), breath = () => new Promise(r => { gate.port1.onmessage = r; gate.port2.postMessage(0); });      // (a timer is held back to one a second in a tab that is not in front)
    let t = performance.now();
    for (const v of makeVoices()) {
      if (v) { const b = new AudioBuffer({ length: v[1].length, numberOfChannels: 1, sampleRate: RATE }); b.copyToChannel(v[1], 0); (bank[v[0]] ||= []).push(b); }
      if (performance.now() - t > 12) { await breath(); t = performance.now(); }
    }
    gate.port1.close(); ready = true;
  }
  // another version than the last time
  function pick(name) {
    const a = bank[name], n = a.length;
    if (n === 1) return a[0];
    let i = Math.random() * n | 0;
    if (i === LAST[name]) i = (i + 1 + (Math.random() * (n - 1) | 0)) % n;
    LAST[name] = i;
    return a[i];
  }
  // One sound, once. o: g level, rate, pan, lp the darkness of distance (Hz), rv how much of it the air gives back, to the bus it goes
  // to, spread (a little chance in level and pitch unless 0), cut: ends it after so many seconds
  function play(name, t, o = {}) {
    const s = ac.createBufferSource(), sp = o.spread ?? 1, g = gain((o.g ?? 1) * (1 + 0.16 * sp * (Math.random() * 2 - 1)));
    s.buffer = typeof name === 'string' ? pick(name) : name;
    s.playbackRate.value = (o.rate ?? 1) * (1 + 0.03 * sp * (Math.random() * 2 - 1));
    let n = s;
    if (o.lp) n = n.connect(filt('lowpass', o.lp, 0.5));
    n = n.connect(g).connect(pan(Math.max(-1, Math.min(1, o.pan ?? 0))));
    n.connect(o.to || N.near);
    const rg = o.rv ? n.connect(gain(o.rv)) : null; if (rg) rg.connect(o.to === N.birds ? N.birdsW : N.room);
    s.onended = () => { n.disconnect(); if (rg) rg.disconnect(); };
    if (o.cut) { g.gain.setValueAtTime(g.gain.value, t + o.cut * 0.4); g.gain.exponentialRampToValueAtTime(0.001, t + o.cut); }
    s.start(t); if (o.cut) s.stop(t + o.cut + 0.05);
    if (o.keep) o.keep.push([s, g]);
  }
  function loop(name, i, to, rate = 1) { const s = ac.createBufferSource(); s.buffer = bank[name][i]; s.loop = true; s.playbackRate.value = rate; s.connect(to); s.start(0, Math.random() * s.buffer.duration); return s; }

  function build(context) {
    ac = context || new AudioContext({ latencyHint: 'interactive' });
    N = {};
    // the way out: world (all that is far) goes through a filter that closes down in the grass; near does not
    N.master = gain(0);
    const lim = ac.createDynamicsCompressor(); lim.threshold.value = -9; lim.knee.value = 8; lim.ratio.value = 9; lim.attack.value = 0.004; lim.release.value = 0.22;
    N.master.connect(lim).connect(ac.destination);
    N.all = filt('lowpass', 16000, 0.4); N.all.connect(N.master);           // (closes when the game is paused)
    N.worldF = filt('lowpass', 15000, 0.5); N.world = gain(1); N.world.connect(N.worldF);
    N.near = gain(1); N.near.connect(N.all);
    // what matters is heard because the rest gives way for a moment: duck()
    N.worldD = gain(1); N.musicD = gain(1); N.musicF = filt('lowpass', 15000, 0.4);
    N.birds = gain(1); N.birds.connect(N.world); N.birdsW = gain(1);
    N.worldF.connect(N.worldD).connect(N.all); N.music = gain(1); N.music.connect(N.musicF).connect(N.musicD).connect(N.all);
    N.room = ac.createConvolver(); N.room.normalize = true;
    const ir = new AudioBuffer({ length: bank.space[0].length, numberOfChannels: 2, sampleRate: RATE });
    ir.copyToChannel(bank.space[0].getChannelData(0), 0); ir.copyToChannel(bank.space[1].getChannelData(0), 1);
    N.room.buffer = resample(ir);
    N.roomG = gain(0.9); N.roomF = filt('lowpass', 15000, 0.4); N.roomD = gain(1); N.room.connect(N.roomG).connect(N.roomF).connect(N.roomD).connect(N.all); N.birdsW.connect(N.room);      // (what the air gives back goes dull and gives way with the rest)

    // wind: two airs, one for each ear, and a gust reaches one ear before the other
    N.wind = []; N.hiss = [];
    for (let i = 0; i < 2; i++) {
      const lp = filt('lowpass', 380, 0.4), g = gain(0), p = pan(i ? 0.75 : -0.75), a = loop('air', i, lp, i ? 0.94 : 1); lp.connect(g).connect(p).connect(N.world);
      const bp = filt('bandpass', 1300, 0.5), g2 = gain(0), p2 = pan(i ? 0.6 : -0.6); a.connect(bp); bp.connect(g2).connect(p2).connect(N.world);
      N.wind.push([lp, g]); N.hiss.push([bp, g2]);
    }
    // the oak: its leaves
    const lf = filt('highpass', 1600, 0.4), lt = filt('lowpass', 5200, 0.5); N.leaves = gain(0); N.leavesP = pan(0); loop('brush', 0, lf, 0.8); lf.connect(lt).connect(N.leaves).connect(N.leavesP).connect(N.world);
    // one's own flight: the rush of air, and the wings
    N.rushF = filt('bandpass', 600, 0.6); N.rush = gain(0); loop('air', 1, N.rushF, 1.1); N.rushF.connect(N.rush).connect(N.near);
    const wf = filt('lowpass', 1000, 0.5); N.wing = gain(0); N.wingS = loop('wing', 0, wf); wf.connect(N.wing).connect(N.near);
    N.brush = gain(0); const bf = filt('highpass', 1500, 0.5); loop('brush', 0, bf, 1.05); bf.connect(N.brush).connect(N.near);
    // the swarm: the wings of a few and of many, and its chord. Each voice flickers at its own pace, as wings do.
    N.few = gain(0); N.many = gain(0); const sf = filt('lowpass', 1300, 0.5); loop('swarm', 0, N.few); loop('swarm', 1, N.many); N.few.connect(sf); N.many.connect(sf); sf.connect(N.near);
    N.voices = VOICES.map((_, i) => {
      const g = gain(0), p = pan((i & 1 ? 1 : -1) * (0.15 + 0.075 * i)), v = loop('voice', i & 1, g);
      g.connect(p).connect(N.music); p.connect(N.room);
      return { f: v.playbackRate, g: g.gain };
    });
    // the oak as home: voices without words, from where it stands
    N.home = gain(0); N.homeF = filt('lowpass', 700, 0.5); N.homeP = pan(0); loop('choir', 0, N.homeF); N.homeF.connect(N.home).connect(N.homeP).connect(N.music); N.homeP.connect(N.room);
    // the shelter: a low warm hum, down among the stems
    N.shelter = gain(0); const hf = filt('lowpass', 240, 0.6); loop('choir', 0, hf, 0.5); hf.connect(N.shelter).connect(N.near);
    // the danger: two low strings a half tone apart, beating; and the air round a bird that falls
    N.dread = gain(0); N.dreadF = filt('lowpass', 180, 1.2);
    for (const [f, a] of [[65.41, 0.5], [69.3, 0.42], [98, 0.2]]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.connect(gain(a)).connect(N.dreadF); o.start(); }
    N.dreadF.connect(N.dread).connect(N.music);
    N.stoopF = filt('bandpass', 700, 3); N.stoop = gain(0); N.stoopP = pan(0); loop('air', 0, N.stoopF, 1.5); N.stoopF.connect(N.stoop).connect(N.stoopP).connect(N.near); N.stoopP.connect(N.room);
    chord(0, true);
    for (let i = 5; i < 10; i++) T[i] = rnd(1, 5); T[7] = rnd(14, 34);   // (not everything at once in the first moment)
    N.master.gain.setTargetAtTime(level(), ac.currentTime, 0.08);
  }
  // (the convolver takes only an impulse of the context's own rate)
  function resample(b) {
    if (b.sampleRate === ac.sampleRate) return b;
    const k = RATE / ac.sampleRate, n = b.length / k | 0, o = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate: ac.sampleRate });
    for (let c = 0; c < 2; c++) { const a = b.getChannelData(c), d = o.getChannelData(c); for (let i = 0; i < n; i++) { const x = i * k, j = x | 0; d[i] = a[j] + ((a[j + 1] || 0) - a[j]) * (x - j); } }
    return o;
  }
  // Each holds the bus down to its own level for its own time; where they meet, the deepest counts. (The last one asked for used
  // to decide alone: nectar lifted the silence after a loss, and a light one stretched a deep one.)
  const duck = (n, v, t, sec) => {
    const h = n.holds = (n.holds || []).filter(x => x[1] > t - 2), g = n.gain; h.push([t, t + sec, v]);
    let now = 1;
    g.cancelScheduledValues(t);
    for (const b of [t, ...h.flatMap(x => [x[0], x[1]]).filter(x => x > t).sort((p, q) => p - q)]) {
      const w = h.reduce((m, x) => x[0] <= b && b < x[1] ? Math.min(m, x[2]) : m, 1);
      if (w !== now || b === t) g.setTargetAtTime(w, b, w < now ? 0.02 : 0.25);
      now = w;
    }
  };
  const level = () => on ? 1.2 * volume * volume : 0;

  const NIGHT = [];

  // ---- the harmony ----
  let now = DAY[0], LADDER = [0, 2, 4, 7], prev = -1, nextChord = 15;
  function chord(t, first) {
    const set = I[12] > 0.45 ? EVE : DAY;
    let i = first ? 0 : Math.random() * set.length | 0; if (i === prev) i = (i + 1) % set.length; prev = i;
    now = set[i]; LADDER = now.map(x => x % 12).sort((a, b) => a - b); nextChord = t + rnd(13, 18);
    N.voices.forEach((v, k) => { v.f.setTargetAtTime(hz(now[k % 4] + 12 * (k >> 2) - (k === 0 ? 12 : 0) - (k > 7 ? 12 : 0)), t + 0.12 * k, first ? 0.001 : 0.35); });
  }
  // the ladder of the chord's notes, up and up: rung 0 is its lowest over c5
  const rung = k => { const n = LADDER.length, o = Math.floor(k / n); return hz(LADDER[((k % n) + n) % n] + 12 * o); };

  // ---- the mix, 15 times a second: where everything is, and how loud ----
  const T = new Float64Array(24);                 // 0 time of the last mix | 1 threat, eased | 2 hidden, eased | 3 the next heartbeat | 4 the next brush of a stem | 5 the next bee | 6 the next hopper | 7 the next far kite | 8 the next call of a sleeper | 9 the next cricket | 10 brightness after a homecoming | 11 the daylight at the last mix | 12 in the grass at the last mix | 13 the kite's distance at the last mix | 14 speed at the last mix | 15 until when a loss is mourned: nothing glad before then | 16 the next stroke of the wings overhead | 17 when a kite last called | 18 how many were woken of late | 19 when the last was | 20 when the next may sound
  const NEXT = SINGERS.map(s => rnd(0.5, s[5] * 0.8));
  let phrase = PHRASES[0], step = 9, lastWake = -99, base = 0, timbre = 'kalimba', songs = 0;
  const HEAR = { pan: 0, dist: 0, back: 0 };
  function hear(x, z, y = 2) {                    // from which side, how far, and is it behind
    const dx = x - I[13], dz = z - I[14], dy = y - I[19], h = Math.sqrt(dx * dx + dz * dz) + 1e-3, c = Math.cos(I[15]), s = Math.sin(I[15]);
    const near = Math.min(1, h / 4);
    HEAR.pan = (dx * c + dz * s) / h * 0.85 * near; HEAR.back = Math.max(0, -(dx * s - dz * c) / h) * near; HEAR.dist = Math.sqrt(h * h + dy * dy);
    return HEAR;
  }
  const far = (d, ref) => ref / (ref + d), dull = d => 1000 + 6500 * Math.exp(-d / 42);
  const to = (p, v, t, k = 0.12) => p.setTargetAtTime(v, t, k);

  function tick(t) {
    const dt = Math.min(0.3, Math.max(0.001, t - T[0])); T[0] = t;
    const st = I[0], flown = st === 1, nf = flown ? I[1] : 0, threat = flown && nf > 0 ? I[4] : 0, hid = flown ? I[5] : 0, grass = flown ? I[6] : 0, night = I[12], v = flown ? I[7] : 2.5, low = Math.max(0, 1 - I[8] / 9);
    T[1] += (FEAR[threat | 0] - T[1]) * (1 - Math.exp(-dt / (threat ? 0.35 : 0.9)));
    T[2] += ((grass || hid) - T[2]) * (1 - Math.exp(-dt / 0.16));
    T[10] *= Math.exp(-dt / 3);
    const dread = T[1], under = T[2];
    if (t > nextChord) chord(t);

    // the place
    for (let i = 0; i < 2; i++) {
      const g = t - 0.9 * i, gust = Math.max(0.12, 0.5 + 0.27 * Math.sin(g * 0.21) + 0.17 * Math.sin(g * 0.57 + 1.3) + 0.12 * Math.sin(g * 1.31 + 0.4) * Math.sin(g * 0.13));
      to(N.wind[i][1].gain, (0.11 + 0.17 * (1 - low)) * gust * (1 - 0.65 * night), t, 0.3); to(N.wind[i][0].frequency, 190 + 260 * gust, t, 0.3);
      to(N.hiss[i][1].gain, (0.012 + 0.05 * low) * gust * gust * (1 - 0.65 * night), t, 0.3); to(N.hiss[i][0].frequency, 900 + 900 * gust, t, 0.3);
      if (i) { const o = hear(0, 0, 9); to(N.leaves.gain, 0.2 * far(o.dist, 9) * (0.3 + gust) + 0.12 * T[10], t, 0.3); to(N.leavesP.pan, o.pan, t); }
    }
    to(N.worldF.frequency, Math.min(top(), 15000 * Math.pow(0.055, under)), t, 0.09); to(N.world.gain, (1 - 0.3 * under) * (1 - 0.25 * dread), t, 0.15);
    for (const b of [N.birds, N.birdsW]) to(b.gain, (st === 2 ? 0.8 : 1) * (1 - 0.94 * dread), t, dread > 0.2 ? 0.25 : 1.2);
    to(N.roomF.frequency, Math.min(top(), 15000 * Math.pow(0.1, under)), t, 0.1);
    to(N.musicF.frequency, Math.min(top(), 15000 * Math.pow(0.12, under)), t, 0.1); to(N.shelter.gain, 0.2 * under * (1 - 0.5 * dread), t, 0.25);
    // one's own flight
    const s = Math.min(1, v / 16);
    to(N.rush.gain, 0.15 * s * s * (1 - 0.7 * under) + (I[10] && !under ? 0.04 : 0), t, 0.1); to(N.rushF.frequency, 260 + 700 * s * s, t, 0.1);
    to(N.wing.gain, flown ? 0.1 * I[9] * (1 - 0.85 * under) : 0, t, 0.05); to(N.wingS.playbackRate, 0.85 + 0.025 * v + 0.05 * Math.sin(t * 0.9), t, 0.1);
    to(N.brush.gain, under * Math.min(0.16, Math.max(0, 0.02 * v - 0.02)), t, 0.08);
    // the swarm
    to(N.few.gain, 0.042 * Math.min(1, nf / 4) * (1 - 0.85 * under), t, 0.25); to(N.many.gain, 0.075 * Math.min(1, Math.max(0, nf - 5) / 22) * (1 - 0.85 * under), t, 0.3);
    for (let i = 0; i < VOICES.length; i++) to(N.voices[i].g, nf >= VOICES[i] ? 0.034 * Math.pow(0.93, i) * (1 - 0.45 * dread) * (1 - 0.35 * under) : 0, t, nf >= VOICES[i] ? 0.4 : 0.12);
    const oak = hear(6.5, 5.2, 3);
    to(N.home.gain, (flown ? (nf > 0 ? 0.15 : 0.05) * far(oak.dist, 14) * (1 + 0.18 * Math.min(5, I[2] / 9)) * (1 - 0.5 * dread) : 0.03) + 0.2 * T[10], t, 0.4); to(N.homeP.pan, oak.pan, t); to(N.homeF.frequency, 480 + 260 * Math.min(5, I[2] / 9) + 1300 * T[10], t, 0.4);

    // the danger: how near the kite is decides how it sounds
    const k = hear(I[16], I[18], I[17]), kd = k.dist, kp = k.pan, close = (T[13] - kd) / dt; T[13] = kd;
    to(N.dread.gain, 0.2 * dread * dread * (1 - 0.35 * under), t, 0.2); to(N.dreadF.frequency, 120 + 330 * dread * (threat === 3 ? 1.5 : 1), t, 0.2);
    const dive = threat === 3 || (flown && T[1] > 0.3 && kd < 14 && !threat) ? 1 : 0;
    to(N.stoop.gain, dive * 0.62 * far(kd, 5) * (1 - 0.3 * under), t, 0.06); to(N.stoopF.frequency, Math.max(250, Math.min(3000, (360 + 1000 * far(kd, 7)) * (1 + Math.max(-20, Math.min(30, close)) / 90))), t, 0.06); to(N.stoopP.pan, kp, t, 0.05);
    if (dread > 0.12 && t >= T[3]) {              // the heart: faster as it comes, and closer down in the grass
      play('heart', t + 0.01, { g: (0.16 + 0.42 * dread) * (0.75 + 0.55 * under), rate: 0.95 + 0.15 * dread });
      T[3] = t + (hid ? 0.86 : 1.02 - 0.5 * dread) * rnd(0.97, 1.03);
    }

    if (threat === 2 && t >= T[16]) {             // it hangs over them: its wings, slow, and two notes that rub
      const q = 1 - Math.min(1, (t - T[17]) / 6);
      play('whump', t + 0.01, { lp: under > 0.5 ? 1000 : 6000, g: 0.62, pan: kp * 0.5, rate: rnd(0.92, 1.06), rv: 0.25 }); play('wood', t + 0.02, { to: N.music, g: 0.2, rate: hz(-13), pan: kp * 0.4, rv: 0.5 }); play('wood', t + 0.03, { to: N.music, g: 0.17, rate: hz(-12), pan: -kp * 0.4, rv: 0.5 });
      T[16] = t + 0.42 + 0.3 * q;
    }

    // what happens now and then
    for (let i = 0; i < SINGERS.length; i++) {
      if (t < NEXT[i]) continue;
      const [name, x, y, z, g, a, b, when] = SINGERS[i], part = night < 0.18 ? 1 : night < 0.75 ? 2 : 4;
      NEXT[i] = t + rnd(a, b);
      if (!(when & part) || dread > 0.1 || (st === 2 && name !== 'owl')) continue;          // (at night only the owl)
      if (t < songs && name !== 'lark') { NEXT[i] = t + rnd(3, 9); continue; }       // one, then a silence, then another: without the silences it was a clockwork
      const wander = name === 'lark' ? t * 0.03 : 0, h = hear(x * Math.cos(wander) - z * Math.sin(wander) + rnd(-6, 6), x * Math.sin(wander) + z * Math.cos(wander) + rnd(-6, 6), y);
      play(name, t + 0.03, { g: g * 0.62 * (name === 'owl' ? 1.7 : 1 - 0.85 * night) * far(h.dist, 34) * (1 - 0.25 * h.back), pan: h.pan, lp: dull(h.dist) * (1 - 0.35 * h.back), rv: 0.5 + h.dist / 90, to: N.birds });
      songs = t + rnd(3.5, 7);
    }
    if (t >= T[6]) { T[6] = t + rnd(1.5, 6); if (night < 0.55 && low > 0.4 && dread < 0.3) play('hopper', t + 0.02, { g: 0.03 * low, pan: rnd(-0.9, 0.9), rate: rnd(0.9, 1.1), to: N.world }); }
    if (t >= T[5]) { T[5] = t + (I[11] > 0.5 ? rnd(1.6, 4) : rnd(8, 20)); if (night < 0.5 && low > 0.3) { const p = rnd(-0.9, 0.9); play('bee', t + 0.02, { g: I[11] > 0.5 ? 0.2 : 0.1, pan: p, rate: rnd(0.9, 1.15), rv: 0.1, to: N.world }); } }
    if (t >= T[9]) { T[9] = t + rnd(1, 2.2); if (night > 0.12) play('cricket', t + 0.02, { g: 0.1 * Math.sqrt(night) * rnd(0.4, 1), pan: rnd(-0.95, 0.95), lp: rnd(4500, 7000), rv: 0.2, to: N.world }); }
    if (t >= T[7]) { T[7] = t + rnd(24, 48); if (flown && !threat && t > 4 && night < 0.8) play('mew', t + 0.02, { g: 0.08 * far(kd, 25), rate: rnd(0.8, 0.9), pan: kp, lp: dull(kd), rv: 1.1, to: N.world }); }       // a kite far off: they are there
    // stems against the wings, down in the grass: the faster, the more
    if (under > 0.5 && t >= T[4]) { play('rustle', t + 0.01, { lp: 3600, g: Math.min(0.12, 0.03 + 0.01 * v), pan: rnd(-0.8, 0.8), rate: rnd(0.8, 1.25) }); T[4] = t + rnd(0.6, 1.5) / Math.max(0.8, v * 0.55); }
    if (flown && grass !== T[12]) {               // into the grass, and out of it
      const h = Math.min(1, T[14] / 13);
      if (grass) { play('rustle', t + 0.01, { g: 0.1 + 0.1 * h, lp: 3400, rate: rnd(0.75, 0.95), pan: -0.25 }); play('rustle', t + 0.05, { g: 0.08 + 0.08 * h, lp: 3400, rate: rnd(0.9, 1.15), pan: 0.3 }); play('thud', t + 0.03, { g: 0.1 + 0.25 * h }); }
      else { play('rustle', t + 0.01, { g: 0.07, lp: 4000, rate: rnd(1.1, 1.35) }); play('flutter', t + 0.02, { g: 0.26 }); }
    }
    T[12] = flown ? grass : 0; T[14] = Math.max(v, T[14] * 0.8);
    // the nearest sleeper calls: a small glass note from where it sleeps
    if (t >= T[8]) {
      T[8] = t + rnd(1.7, 3.1);
      if (flown && I[22] && dread < 0.4 && nf < 40) { const h = hear(I[20], I[21], I[19]); if (h.dist < 45) { const g = 0.085 * far(h.dist, 9), k = 4 + (Math.random() * 4 | 0); play('glass', t + 0.02, { to: N.music, g, rate: rung(k), pan: h.pan * 1.1, rv: 0.9, cut: 1.2 }); play('glass', t + 0.02 + rnd(0.13, 0.2), { to: N.music, g: g * 0.6, rate: rung(k + 1), pan: h.pan * 1.1, rv: 0.9, cut: 1.2 }); } }
    }
    // the last of the light is counted: a bell at 30, 20 and 10 seconds
    if (flown) for (const q of BELLS) if (T[11] > q && I[3] <= q) { play('bell', t + 0.01, { g: 0.3 + (30 - q) * 0.008, rate: 0.75, rv: 0.8, to: N.music }); if (q < 30) play('bell', t + 0.55, { g: 0.2, rate: 0.75, rv: 0.8, to: N.music }); }
    T[11] = I[3];
    to(N.all.frequency, st === 3 ? 480 : Math.min(top(), 16000), t, 0.15);
    to(N.master.gain, level() * (st === 3 ? 0.4 : 1), t, 0.12);
  }

  // ---- what happens: the game's events (codes of main.js) ----
  function hit(code, a, t) {
    if (t < T[15] && (code === 1 || code === 2 || code === 3 || code === 10 || code === 13 || code === 15)) t = T[15];        // (first the loss, then what is glad)
    const sideK = () => { const h = hear(I[16], I[18], I[17]); return { pan: h.pan, d: h.dist }; };
    if (code === 1) {                             // one more follows: the next note of a phrase, higher the more they are
      if (t - lastWake > 5 || step > 3) { let p = PHRASES[Math.random() * PHRASES.length | 0]; if (p === phrase) p = PHRASES[(PHRASES.indexOf(p) + 1) % PHRASES.length]; phrase = p; step = 0; const m = ['kalimba', 'harp', 'glass'].filter(x => x !== timbre); timbre = m[Math.random() * m.length | 0]; }
      lastWake = t; base = Math.min(3, a / 5 | 0);
      if (t < T[20]) t = T[20]; T[20] = t + 0.09;      // (a whole cluster wakes in one frame: one note after the other)
      T[18] = t - T[19] < 0.6 ? Math.min(6, T[18] + 1) : 0; T[19] = t;         // (many at once: each softer, and the high ones rounder)
      const many = (a < 3 ? 1.3 : 1) / Math.sqrt(1 + 0.5 * T[18]), lp = a > 8 ? 5200 : 9000; duck(N.worldD, 0.7, t, 0.3);
      const r = rung(phrase[step] + base), low = timbre === 'harp' ? 2 : 1, p = rnd(-0.45, 0.45);
      play(timbre, t, { lp, g: (timbre === 'harp' ? 0.36 : 0.29) * many, rate: r * low, pan: p, rv: 0.5, to: N.music, spread: 0.12 });
      play('kalimba', t + rnd(0.16, 0.22), { g: 0.07 * many, rate: rung(phrase[step] + base + 2), pan: -p, rv: 0.8, to: N.music, spread: 0.12 });
      if (step === 3) [1, 3, 5].forEach((k, i) => play('harp', t + 0.09 * (i + 1), { lp, g: 0.17 * many, rate: 2 * rung(base + k), pan: 0.3 * (i - 1), rv: 0.7, to: N.music, spread: 0.12 }));     // the fourth of a phrase brings it home
      play('flutter', t + 0.03, { g: 0.15 * many, pan: p, rate: rnd(0.9, 1.25), rv: 0.15 });
      step++;
    } else if (code === 2 || code === 3 || code === 13) {      // home: as many notes as came, up the chord, across the meadow; a big group is a wave
      const n = Math.min(a, 24), big = Math.min(1, a / 16);
      T[10] = Math.max(T[10], 0.25 + 0.75 * big);
      duck(N.worldD, 0.5, t, 0.8 + big);
      // the oak answers in wood, low and warm, and its leaves stir; the wings come to rest, slower and slower
      const root = rung(0) > 1.3 ? 0.5 : 1;
      play('wood', t, { g: 0.62, rate: rung(0) * root * 0.5, rv: 0.4, to: N.music, spread: 0 }); play('bell', t, { g: 0.04 + 0.12 * big, rate: rung(0) * root * 0.5, rv: 0.9, to: N.music, spread: 0 });
      play('rustle', t + 0.1, { g: 0.05, lp: 2000, rate: 0.6, rv: 0.4 }); play('rustle', t + 0.45, { g: 0.035, lp: 1800, rate: 0.55, pan: 0.3, rv: 0.4 });
      let u = t + 0.05;
      for (let i = 0; i < n; i++) {
        const up = Math.floor(i * (a > 10 ? 8 / n : 0.75)) + (i % 3 === 2 ? 1 : 0), p = -0.6 + 1.2 * (i + 0.5) / n;
        play('wood', u, { g: 0.36 / Math.sqrt(1 + n / 9), rate: rung(up) * root, pan: p, rv: 0.5, to: N.music, spread: 0.12 });
        if (a >= 12 && i % 2 === 0) play(i % 4 ? 'glass' : 'harp', u + 0.03, { lp: 6000, g: i % 4 ? 0.09 : 0.18, rate: rung(up) * (i % 4 ? 1 : 2), pan: p, rv: 0.7, to: N.music, spread: 0.12 });
        u += (n > 10 ? 0.055 : 0.1) * rnd(0.85, 1.2);
      }
      for (let i = 0, w = t + 0.1; i < 5; i++) { play('flutter', w, { g: 0.3 * Math.pow(0.72, i), pan: rnd(-0.5, 0.5), rate: 1.05 - 0.12 * i, rv: 0.2 }); w += 0.16 + 0.09 * i; }
      if (code !== 2 || a >= 12) for (const [k, w] of code === 13 ? [...THEME, [6, 1.7], [7, 1.9], [9, 2.3], [11, 2.8]] : THEME) {        // the tune, when it is a swarm
        const at = u + 0.12 + w * 1.05;
        play('harp', at, { g: 0.32, rate: 2 * rung(k), rv: 0.8, pan: -0.15, to: N.music, spread: 0 }); play('glass', at, { g: 0.15, rate: rung(k), rv: 0.9, pan: 0.2, to: N.music, spread: 0 });
        if (code === 13) play('kalimba', at + 0.02, { g: 0.15, rate: rung(k + 2), rv: 0.7, pan: 0.45, to: N.music, spread: 0 });
      }
      if (code === 13) { T[10] = 1.6; for (let i = 0; i < 3; i++) play('bell', u + 0.1 + i * 1.3, { g: 0.22, rate: [0.5, 0.75, 1][i], rv: 1, to: N.music, spread: 0 }); }
    } else if (code === 4) {                      // a kite marks them: one small bird's alarm, then its own call from where it is; called just now, it calls short and low
      const k = sideK(), again = t - T[17] < 16 && T[17] > 0; T[17] = t; T[16] = 0; duck(N.musicD, 0.45, t, 1.3);       // (it is heard because the music gives way, not because it screams)
      play('alarm', t, { to: N.world, g: 0.07, pan: rnd(-0.7, 0.7), lp: 7600, rv: 0.7 });
      play('mew', t + 0.32, { to: N.world, rate: again ? rnd(0.8, 0.9) : rnd(0.92, 1.1), g: (again ? 0.45 : 1) * (0.1 + 0.11 * far(k.d, 25)), pan: k.pan, lp: Math.min(2500, dull(k.d * 0.5)), rv: 2.6, cut: again ? 0.8 : 0 });
    } else if (code === 11) { T[16] = 0; T[17] = Math.max(T[17], t); duck(N.worldD, 0.45, t, 1.2); }        // it hangs over them: tick() beats its wings
    else if (code === 5) {                        // it dives
      const k = sideK(); duck(N.musicD, 0.55, t, 0.5); play('mew', t, { to: N.world, g: 0.26, rate: 1.12, pan: k.pan, lp: 3200, rv: 0.7, cut: 0.6 }); play('thud', t, { g: 0.42, rate: 0.7 });
    } else if (code === 6) {                      // it took one, and others fled: all is still for a breath, but for a snap and two notes that sink
      T[1] = 0.4; T[15] = t + 1.35; duck(N.musicD, 0.1, t, 1.1); duck(N.worldD, 0.2, t, 1.1); duck(N.roomD, 0.25, t, 1.1); to(N.stoop.gain, 0, t, 0.03);
      play('snap', t, { g: 0.6, lp: 3000, spread: 0.3 }); play('strike', t + 0.02, { g: 0.7, lp: 2200 });
      for (const [k, w, g] of [[3, 0.2, 0.5], [0, 0.62, 0.55]]) play('harp', t + w, { g, rate: hz(k + 2), pan: 0.1, rv: 0.6, spread: 0, cut: 0.95 });
      for (let i = 0; i < Math.min(4, a); i++) play('flutter', t + 0.08 + i * rnd(0.06, 0.12), { g: 0.4, pan: rnd(-0.9, 0.9), rate: rnd(1.2, 1.5), rv: 0.3 });
    } else if (code === 7 || code === 8) {        // it lost them, or missed: two soft notes from far off, two low ones that rise, and the oak hums
      const k = sideK(); if (code === 8) play('rustle', t, { g: 0.2, lp: 3000, rate: 0.7, rv: 0.2 });
      play('leave', t + 0.1, { to: N.world, g: 0.06, pan: k.pan, lp: 1900, rv: 2 }); play('wood', t + 0.25, { g: 0.24, rate: rung(0) * 0.5, rv: 0.7, to: N.music, spread: 0 }); play('wood', t + 0.55, { g: 0.24, rate: rung(1) * 0.5, rv: 0.8, to: N.music, spread: 0 }); T[10] = Math.max(T[10], 0.35);
    } else if (code === 10) {                     // nectar: two dewdrops, of the chord, and a bee
      const k = 1 + (Math.random() * 3 | 0), w = rnd(0.13, 0.19); duck(N.worldD, 0.6, t, 0.5);
      play('drop', t, { to: N.music, g: 0.4, rate: rung(k), pan: 0.15, rv: 0.5, spread: 0.2 }); play('drop', t + w, { to: N.music, g: 0.46, rate: rung(k + 1 + (Math.random() * 2 | 0)), pan: -0.15, rv: 0.6, spread: 0.2 });
      T[5] = Math.min(T[5], t + 0.5);
    } else if (code === 12) play('thud', t, { g: 0.4, rate: 0.6, rv: 0.5 });
    else if (code === 15) [0, 3, 2, 5, 7].forEach((k, i) => { play('glass', t + 0.5 + i * 0.16, { g: 0.16, rate: rung(k + 2), pan: 0.4 - 0.2 * i, rv: 0.9, to: N.music, spread: 0 }); play('harp', t + 0.5 + i * 0.16, { g: 0.2, rate: 2 * rung(k), pan: 0.2 * i - 0.4, rv: 0.7, to: N.music, spread: 0 }); });     // the oak has its wish
    else if (code === 14) { duck(N.worldD, 0.5, t + 0.5, 2); play('bell', t + 0.5, { to: N.music, g: 0.42, rate: 0.75, rv: 1 }); play('bell', t + 1.35, { to: N.music, g: 0.42, rate: 0.5, rv: 1 }); NEXT[7] = t + 5; }
    else if (code === 9) {                        // night: the same tune, slow, and whole only if the swarm is home
      const whole = I[2] >= 20, keep = NIGHT; keep.length = 0;
      (whole ? THEME : THEME.slice(0, 4)).forEach(([k, w]) => { play('harp', t + 0.3 + w * 2, { keep, g: 0.3, rate: rung(k), rv: 1, to: N.music, spread: 0 }); if (whole) play('glass', t + 0.3 + w * 2, { keep, g: 0.12, rate: rung(k + 2), rv: 1, pan: 0.3, to: N.music, spread: 0 }); });
      play('bell', t, { keep, g: 0.36, rate: 0.5, rv: 1, to: N.music }); play('bell', t + 3.6, { keep, g: 0.26, rate: whole ? 0.75 : 0.5, rv: 1, to: N.music });
      NEXT[8] = t + 5.5;           // (the owl)
    } else if (code === 20) {
      for (const [s, g] of NIGHT) { g.gain.setTargetAtTime(0, t, 0.08); s.stop(t + 0.5); } NIGHT.length = 0;       // (the last night's tune does not play on into the morning)
      [0, 2, 4, 6].forEach((k, i) => play(i & 1 ? 'kalimba' : 'harp', t + i * 0.09, { g: 0.24, rate: rung(k) * (i & 1 ? 1 : 2), pan: 0.3 * (i - 1.5), rv: 0.7, to: N.music, spread: 0.12 })); play('flutter', t, { g: 0.4 }); }      // a round begins
  }

  const save = () => { try { localStorage.setItem('bm-sound', on ? '1' : '0'); localStorage.setItem('bm-volume', volume.toFixed(2)); } catch (e) {} if (ac) N.master.gain.setTargetAtTime(level(), ac.currentTime, 0.05); };
  let waking = 0;
  const E = new Float64Array(2), rec = { on: false, track: [], hits: [] };
  return {
    prepare,
    // (no sound is no reason not to fly: a browser that gives none, or not yet, throws or refuses here. Safari has a third state, 'interrupted')
    wake() {
      if (!ready || !on || !window.AudioContext || document.hidden) return;
      try { if (!ac) { build(); T[0] = 0; } if (ac.state !== 'running') { T[11] = 0; waking = performance.now() + 1500; ac.resume().then(() => { waking = 0; }, () => { waking = 0; }); } } catch (e) { if (ac) ac.close().catch(() => {}); ac = null; ready = false; }
    },
    sleep(v) { if (!v && on) { waking = performance.now() + 1500; T[11] = 0; } if (ac) (v ? ac.suspend() : on ? ac.resume() : Promise.resolve()).catch(() => {}); },
    // (Firefox and Safari need a moment to start: what is asked for in that moment is played when they have)
    hit(code, a) { if (rec.on) rec.hits.push([rec.track.length, code, a]); if (ac && (ac.state === 'running' || performance.now() < waking)) hit(code, a, ac.currentTime + 0.01); },
    due(c) { E[0] += c.dt; if (E[0] < 0.066) return false; E[0] = E[0] < 0.132 ? E[0] - 0.066 : 0; return true; },
    tick() { if (rec.on) rec.track.push(Array.from(I)); if (ac && ac.state === 'running') tick(ac.currentTime); },
    get on() { return on; }, get volume() { return volume; },
    mute() { on = !on; if (on && volume === 0) volume = 0.8; save(); },
    turn(v) { if (!(v >= -1)) return; volume = Math.max(0, Math.min(1, Math.round(v * 100) / 100)); on = volume > 0; save(); },
    state: () => [ac ? ac.state : 'none', ac ? N.master.gain.value : -1], rec,
    // tooling: a track of I (one row every `step` s) and the events of it ([row, code, number]) -> 16-bit stereo WAV, base64
    async render(track, hits, step = 1 / 15, rate = 44100) {
      const keep = [ac, N, I.slice()], was2 = [T.slice(), NEXT.slice(), nextChord, lastWake, songs]; T.fill(0); lastWake = -99; for (let i = 0; i < NEXT.length; i++) NEXT[i] = rnd(0.5, SINGERS[i][5] * 0.8); songs = 0;
      const was = [on, volume]; on = true; volume = 0.8;
      build(new OfflineAudioContext(2, Math.ceil((track.length * step + 3) * rate), rate));
      let h = 0; for (let i = 0; i < track.length; i++) { I.set(track[i]); tick(i * step); while (h < hits.length && hits[h][0] <= i) { hit(hits[h][1], hits[h][2], i * step + 0.005); h++; } }
      const b = await ac.startRendering(), n = b.length, L = b.getChannelData(0), R = b.getChannelData(1), o = new Int16Array(n * 2);
      let peak = 0; for (let i = 0; i < n; i++) { const l = L[i], r = R[i]; peak = Math.max(peak, Math.abs(l), Math.abs(r)); o[i * 2] = Math.max(-1, Math.min(1, l)) * 32767; o[i * 2 + 1] = Math.max(-1, Math.min(1, r)) * 32767; }
      [ac, N] = keep; I.set(keep[2]); T.set(was2[0]); for (let i = 0; i < NEXT.length; i++) NEXT[i] = was2[1][i]; [, , nextChord, lastWake, songs] = was2; [on, volume] = was;
      const u = new Uint8Array(o.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
      return { pcm: btoa(s), rate, peak };
    },
  };
}
