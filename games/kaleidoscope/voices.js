// The sounds of Kaleidoscope, made by arithmetic when the page loads: no sound files. Each is a mono Float32Array at RATE,
// in several versions, so that nothing is heard twice in the same way; sound.js plays and mixes them.
// makeVoices() is a generator: it hands over one sound at a time, so that the page can draw a breath between them.
export const RATE = 32000;
const TAU = 6.283185307, R1 = 1 / RATE;

let seed = 1;
const rand = () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const rnd = (a, b) => a + rand() * (b - a), int = (a, b) => a + (rand() * (b - a + 1) | 0);
const make = sec => new Float32Array(Math.ceil(sec * RATE));

// ---- building blocks ----
// A whistled note from t (s): it glides f0 -> f1, swells and dies away. o: h2, h3 the harmonics, br breath, vd, vr vibrato (depth
// as a part of the pitch, rate), at, re attack and release as parts of its length, bow how late the glide comes (1 = evenly)
function whistle(out, t, f0, f1, dur, amp, o = {}) {
  const n0 = t * RATE | 0, n = Math.min(out.length - n0, dur * RATE | 0), at = o.at ?? 0.18, re = o.re ?? 0.45, h2 = o.h2 ?? 0.08, h3 = o.h3 ?? 0.02, br = o.br ?? 0.03, vd = o.vd ?? 0, vr = o.vr ?? 6, bow = o.bow ?? 1;
  let ph = rand() * TAU, lp = 0, bp = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n, f = (f0 + (f1 - f0) * (bow === 1 ? u : Math.pow(u, bow))) * (vd > 0 ? 1 + vd * Math.sin(TAU * vr * i * R1) : 1);
    ph += TAU * f * R1;
    const a = u < at ? u / at : u > 1 - re ? (1 - u) / re : 1, e = a * a * (3 - 2 * a) * amp;
    let v = Math.sin(ph) + h2 * Math.sin(2 * ph + 0.4) + h3 * Math.sin(3 * ph + 1);
    if (br > 0) { const k = TAU * f * R1; bp += k * (rand() * 2 - 1 - lp - 0.12 * bp); lp += k * bp; v += br * bp * 3; }
    out[n0 + i] += v * e;
  }
}
// noise through a band (f, q: a state-variable filter), shaped by env(u)
function hush(out, t, dur, amp, f, q, env) {
  const n0 = t * RATE | 0, n = Math.min(out.length - n0, dur * RATE | 0), damp = 1 / q;
  const k = 2 * Math.sin(Math.PI * Math.min(0.24, f * R1));
  let lp = 0, bp = 0;
  for (let i = 0; i < n; i++) {
    const u = i / n;
    lp += k * bp; bp += k * (rand() * 2 - 1 - lp - damp * bp);
    out[n0 + i] += bp * env(u) * amp * damp;
  }
}
const swell = p => u => Math.pow(Math.sin(Math.PI * Math.pow(u, p)), 2), fall = k => u => (u < 0.01 ? u * 100 : 1) * Math.exp(-k * u) * (1 - u);
function loud(b, peak) { let m = 1e-9; for (let i = 0; i < b.length; i++) { const a = Math.abs(b[i]); if (a > m) m = a; } const k = peak / m; for (let i = 0; i < b.length; i++) b[i] *= k; return b; }
// the last `sec` of a sound laid over its beginning: it goes round without a seam (and is so much shorter)
function round(b, sec) {
  const f = sec * RATE | 0, n = b.length - f, o = b.slice(0, n);
  for (let i = 0; i < f; i++) { const k = i / f; o[i] = b[i] * Math.sqrt(k) + b[n + i] * Math.sqrt(1 - k); }
  return o;
}

// ---- things that ring: partials [ratio, level, seconds to fade to a third] ----
function ring(f, sec, parts, click) {
  const b = make(sec);
  for (const [r, a, d] of parts) {
    const w = TAU * f * r * R1, dec = Math.exp(-1 / (d * RATE)), p = rand() * 0.6;
    let e = a;
    for (let i = 0; i < b.length; i++) { b[i] += Math.sin(w * i + p) * e * (i < 90 ? i / 90 : 1); e *= dec; }
  }
  if (click) hush(b, 0, 0.02, click, 3200, 1.2, fall(5));
  for (let i = 0, n = RATE * 0.05 | 0; i < n; i++) b[b.length - 1 - i] *= i / n;
  return loud(b, 0.8);
}
function harp(f, sec) {                            // a plucked string (Karplus and Strong), softly plucked
  const b = make(sec), N = RATE / f, n = N | 0, line = new Float32Array(n + 2);
  let s = 0, last = 0;
  for (let i = 0; i < n; i++) { s += (rand() * 2 - 1 - s) * 0.35; line[i] = s; }
  const fr = N - n;
  for (let i = 0, p = 0; i < b.length; i++) {
    const q = p + 1 >= n ? 0 : p + 1, v = line[p] * (1 - fr) + line[q] * fr;
    b[i] = v; line[p] = (v * 0.52 + last * 0.48) * 0.9985; last = v; p = q;
  }
  for (let i = 0, e = RATE * 0.2 | 0; i < e; i++) b[b.length - 1 - i] *= i / e;
  return loud(b, 0.8);
}

// ---- wings, grass, blows ----
// a butterfly's wings: soft puffs of air, low in the middle (higher and sharper, and a swarm is a frying pan) (BEAT: one beat, the stroke down and the lighter one up)
const BEAT = new Float32Array(512).map((_, i) => i < 300 ? Math.pow(Math.sin(Math.PI * i / 300), 2) : 0.3 * Math.pow(Math.sin(Math.PI * (i - 300) / 212), 2));
function wings(sec, rate, shape) {
  const b = make(sec), damp = 0.9; let lp = 0, bp = 0, ph = rand(), k0 = 0;
  let inc = 0, sh = 0;
  for (let i = 0; i < b.length; i++) {
    if ((i & 63) === 0) { const u = i / b.length; inc = rate * (1 + 0.12 * Math.sin(u * 9 + rate)) * R1; sh = shape(u); }
    ph += inc; if (ph >= 1) ph--;
    const beat = BEAT[ph * 512 | 0];
    k0 = TAU * (300 + 520 * beat) * R1;
    lp += k0 * bp; bp += k0 * (rand() * 2 - 1 - lp - damp * bp);
    b[i] = bp * beat * sh;
  }
  return b;
}
// stems and blades brushed aside: many small dry ticks in a breath of air
function rustle(sec, ticks, body, shape) {
  const b = make(sec), n = b.length;
  hush(b, 0, sec, body, rnd(1100, 1900), 0.8, u => shape(u));
  for (let i = 0; i < ticks * sec; i++) {
    const u = rand(), t = u * sec * 0.96, f = rnd(1700, 4300), a = shape(u) * Math.pow(rand(), 3) * 1.6, d = rnd(0.003, 0.011) * RATE, o = t * RATE | 0, w = TAU * f * R1, k = Math.exp(-1 / d);
    let e = a;
    for (let j = 0, m = Math.min(n - o, d * 4 | 0); j < m; j++) { b[o + j] += (0.6 * (rand() - 0.5) + 0.6 * Math.sin(w * j)) * e * (j < 24 ? j / 24 : 1); e *= k; }
  }
  return b;
}
function blow(f0, f1, dur, noise) {                // a soft low blow: a thud with some air in it
  const b = make(dur + 0.05); let ph = 0;
  for (let i = 0; i < dur * RATE; i++) { const u = i / (dur * RATE); ph += TAU * (f1 + (f0 - f1) * Math.exp(-7 * u)) * R1; b[i] = Math.sin(ph) * Math.min(1, i / 60) * Math.exp(-5 * u) * (1 - u); }
  if (noise) hush(b, 0, dur, noise, 700, 0.7, fall(12));
  return b;
}

// ---- the birds ----
const BIRDS = {
  lark() {                                         // a skylark high over the meadow: it never seems to breathe
    const b = make(8); let t = 0.1;
    while (t < 7.6) {
      const syl = [], n = int(1, 4), rep = int(2, 6);
      for (let i = 0; i < n; i++) { const f = rnd(2700, 5600); syl.push([f, f * rnd(0.72, 1.35), rnd(0.03, 0.085), rnd(0.35, 1)]); }
      for (let r = 0; r < rep && t < 7.6; r++) for (const [f0, f1, d, a] of syl) { whistle(b, t, f0, f1, d, a * Math.min(1, t, (8 - t) * 2), { at: 0.3, br: 0.02 }); t += d + rnd(0.006, 0.02); }
      t += rnd(0.01, 0.06);
    }
    return b;
  },
  blackbird() {                                    // a few slow flutes, then a hurried whisper
    const b = make(3.2), base = rnd(1650, 2150); let t = 0.05;
    for (let i = 0, n = int(3, 5); i < n; i++) { const f = base * [1, 1.122, 1.26, 1.335, 1.498, 0.89][int(0, 5)], d = rnd(0.13, 0.34); whistle(b, t, f, f * rnd(0.9, 1.14), d, rnd(0.7, 1), { vd: rnd(0, 0.012), vr: rnd(5, 8), h2: 0.1, br: 0.04, bow: rnd(0.6, 2) }); t += d + rnd(0.02, 0.09); }
    for (let i = 0, n = int(4, 9); i < n && t < 3; i++) { const f = rnd(3600, 6400), d = rnd(0.03, 0.07); whistle(b, t, f, f * rnd(0.7, 1.4), d, 0.22, { h3: 0.1, br: 0.15 }); t += d + rnd(0.005, 0.03); }
    return b;
  },
  tit() {                                          // a great tit: tea-cher, tea-cher, tea-cher
    const n = int(3, 6), b = make(n * 0.36 + 0.3), hi = rnd(4700, 5400), lo = hi * rnd(0.72, 0.8), d = rnd(0.3, 0.35);
    for (let i = 0; i < n; i++) { const a = 0.75 + 0.25 * Math.sin(i * 1.3); whistle(b, 0.03 + i * d, hi, hi * 0.98, d * 0.32, a, { at: 0.12, h2: 0.12 }); whistle(b, 0.03 + (i + 0.42) * d, lo * 1.02, lo, d * 0.44, a * 0.9, { at: 0.1, h2: 0.12 }); }
    return b;
  },
  chiff() {                                        // a chiffchaff counting, and never getting it right
    const n = int(7, 12), b = make(n * 0.29 + 0.3); let t = 0.03;
    for (let i = 0; i < n; i++) { const up = rand() < 0.5, f = up ? rnd(4300, 4500) : rnd(3500, 3700); whistle(b, t, f * 1.35, f, 0.085, rnd(0.7, 1), { at: 0.08, re: 0.6, bow: 0.4, br: 0.05 }); t += rnd(0.24, 0.3); }
    return b;
  },
  hammer() {                                       // a yellowhammer: a little bit of bread and no cheeeese
    const n = int(7, 10), b = make(n * 0.12 + 1.3), f = rnd(4700, 5200); let t = 0.03;
    for (let i = 0; i < n; i++) { whistle(b, t, f * 1.1, f * 0.93, 0.06, 0.35 + 0.6 * i / n, { h2: 0.14, br: 0.12 }); t += 0.115 - 0.002 * i; }
    whistle(b, t + 0.03, f * 1.16, f * 1.12, 0.11, 0.7); whistle(b, t + 0.17, f * 0.86, f * 0.82, 0.75, 0.8, { at: 0.06, re: 0.6, br: 0.12 });
    return b;
  },
  cuckoo() {                                       // far off, and in tune with everything else (e and c)
    const n = int(3, 5), b = make(n * 1.25 + 0.5);
    for (let i = 0; i < n; i++) { const t = 0.05 + i * 1.25 + rnd(-0.03, 0.03); whistle(b, t, 668, 659, 0.2, 0.9, { h2: 0.2, h3: 0.08, br: 0.1, at: 0.15 }); whistle(b, t + 0.36, 526, 520, 0.34, 1, { h2: 0.2, h3: 0.08, br: 0.1, at: 0.12 }); }
    return b;
  },
  pigeon() {                                       // a wood pigeon in the trees: coo COOO coo, coo-coo
    const b = make(4.6), f = rnd(400, 440); let t = 0.05;
    for (let r = 0; r < 2; r++) { for (const [d, a, g, up] of [[0.2, 0.6, 0.09, 1], [0.52, 1, 0.12, 1.07], [0.42, 0.8, 0.2, 1], [0.2, 0.6, 0.06, 0.97], [0.24, 0.6, 0.12, 0.95]]) { whistle(b, t, f * up * 0.95, f * up, d, a, { h2: 0.3, h3: 0.08, br: 0.25, at: 0.3, vd: 0.02, vr: 24 }); t += d + g; } }
    return b;
  },
  nightingale() {                                  // at dusk: one long note swelling, over and over, then a burst
    const b = make(4.2), f = rnd(1900, 2700); let t = 0.05;
    if (rand() < 0.55) for (let i = 0, n = int(4, 7); i < n; i++) { whistle(b, t, f * 1.03, f, 0.24, (i + 1) / n, { at: 0.5, h2: 0.05 }); t += 0.31; }
    else for (let i = 0, n = int(3, 5); i < n; i++) { const d = rnd(0.09, 0.2), g = f * rnd(0.8, 1.5); whistle(b, t, g, g * rnd(0.8, 1.2), d, 0.8); t += d + 0.05; }
    const kind = int(0, 2), g = rnd(2100, 4200);
    for (let i = 0, n = int(8, 18); i < n && t < 4; i++) {
      if (kind === 0) { whistle(b, t, g * 0.6, g, 0.045, 0.9, { h2: 0.25, h3: 0.1 }); t += 0.062; }
      else if (kind === 1) { whistle(b, t, g * 1.4, g * 0.8, 0.05, 0.8); t += 0.075; }
      else { whistle(b, t, g, g * 1.02, 0.03, 0.8); whistle(b, t + 0.035, g * 1.3, g * 1.28, 0.03, 0.6); t += 0.085; }
    }
    return b;
  },
  owl() {                                          // a tawny owl, when the light has gone
    const b = make(4.4), f = rnd(760, 830), o = { h2: 0.12, h3: 0.04, br: 0.12 };
    whistle(b, 0.05, f * 0.96, f, 0.75, 0.9, { ...o, at: 0.3 });
    whistle(b, 2.1, f * 0.95, f * 0.97, 0.14, 0.5, o); whistle(b, 2.36, f * 0.97, f * 0.97, 0.12, 0.5, o);
    whistle(b, 2.6, f, f * 0.93, 1.5, 1, { ...o, vd: 0.02, vr: 13, at: 0.12, re: 0.7 });
    return b;
  },
  alarm() {                                        // what small birds call when a bird of prey is over them: thin, high, from nowhere
    const b = make(1.5); let t = 0.02;
    for (let i = 0, n = int(2, 3); i < n; i++) { const d = rnd(0.28, 0.42); whistle(b, t, 7100, 6700, d, 0.9 - 0.2 * i, { at: 0.35, br: 0.05, h2: 0 }); t += d + rnd(0.05, 0.16); }
    return b;
  },
};

// ---- the kite ----
function mew(kind) {                               // a red kite's call: up, a long fall, and a quaver at the end of it
  const dur = kind === 3 ? 0.8 : rnd(1.15, 1.6), b = make(dur + 0.1), top = rnd(2050, 2350), low = rnd(1220, 1400), qr = rnd(8, 11), twice = kind === 1 ? 1 : 0;
  let ph = 0, lp = 0, bp = 0; const n = dur * RATE | 0;
  for (let i = 0; i < n; i++) {
    const u0 = i / n, u = twice ? (u0 < 0.36 ? u0 / 0.36 * 0.5 : (u0 - 0.36) / 0.64) : u0, f = u < 0.13 ? low * 1.2 + (top - low * 1.2) * Math.sin(u / 0.13 * 1.5708) : top + (low - top) * Math.pow((u - 0.13) / 0.87, 0.75);
    const tail = u > 0.45 && kind !== 3 ? (u - 0.45) / 0.55 : 0, q = Math.sin(TAU * qr * i * R1), fq = f * (1 + 0.028 * tail * q);
    ph += TAU * fq * R1;
    const k = TAU * fq * R1; bp += k * (rand() * 2 - 1 - lp - 0.2 * bp); lp += k * bp;
    const a = Math.min(1, u * 14) * Math.min(1, (1 - u0) * 4) * (twice && u0 < 0.36 ? 0.7 * Math.min(1, (0.36 - u0) * 16) : 1) * (1 - 0.2 * tail * (0.5 - 0.5 * q));
    b[i] = a * (Math.sin(ph) + 0.12 * Math.sin(2 * ph + 0.3) + 0.1 * bp);
  }
  return b;
}
function whump() {                                 // one slow stroke of big wings, right above
  const b = make(0.6); hush(b, 0, 0.42, 1, rnd(150, 190), 1.1, swell(0.62)); hush(b, 0.05, 0.4, 0.22, 420, 0.8, swell(0.5));
  let ph = 0; for (let i = 0, n = 0.36 * RATE | 0; i < n; i++) { const u = i / n; ph += TAU * (92 - 30 * u) * R1; b[i] += 0.5 * Math.sin(ph) * Math.pow(Math.sin(Math.PI * Math.sqrt(u)), 2); }
  return b;
}
function snap() {                                  // it has one: dry, close, and over at once
  const b = make(0.3); hush(b, 0, 0.03, 1.6, 2300, 1.4, fall(4)); hush(b, 0.028, 0.05, 1.1, 1300, 1.6, fall(5)); const t = blow(210, 60, 0.22, 0); for (let i = 0; i < t.length; i++) b[i] += t[i] * 0.55; return b;
}
function sigh() {                                  // it goes: the air it leaves behind, sinking
  const b = make(1.3); let lp = 0, bp = 0; const n = b.length;
  for (let i = 0; i < n; i++) { const u = i / n, k = TAU * (1150 - 700 * Math.sqrt(u)) * R1; lp += k * bp; bp += k * (rand() * 2 - 1 - lp - 0.28 * bp); b[i] = bp * Math.pow(Math.sin(Math.PI * Math.pow(u, 0.45)), 2); }
  return b;
}

// ---- small life ----
function hopper() {                                // a grasshopper in the sun: a dry ticking that runs together and stops
  const sec = rnd(1.4, 2.6), b = make(sec), pr = rnd(13, 19), f = rnd(7200, 9000);
  hush(b, 0, sec, 1, f, 2.2, u => { const t = u * sec, w = t * pr - Math.floor(t * pr); return Math.min(1, u * 1.8) * Math.min(1, (1 - u) * 9) * (w < 0.62 ? Math.sin(Math.PI * w / 0.62) * (0.6 + 0.4 * Math.sin(TAU * 62 * t)) : 0); });
  return b;
}
function cricket(f) {                              // four chirps of a field cricket, each three or four soft pulses
  const b = make(2.6); let t = 0.02;
  while (t < 2.3) { for (let i = 0, n = int(3, 4); i < n; i++) { whistle(b, t, f * 1.01, f * 0.985, 0.017, i ? 1 : 0.7, { h2: 0.18, h3: 0.05, br: 0 }); t += 0.032; } t += rnd(0.42, 0.62); }
  return b;
}
function bee() {                                   // a bumblebee going by
  const sec = rnd(2.6, 4), b = make(sec), f0 = rnd(150, 205), near = rnd(0.35, 0.65); let ph = 0, l1 = 0, b1 = 0;
  for (let i = 0; i < b.length; i++) {
    const u = i / b.length, d = (u - near) * 5, a = 1 / (1 + d * d * 2.2), f = f0 * (1 - 0.045 * Math.tanh(d * 1.6)) * (1 + 0.012 * Math.sin(u * 31) + 0.008 * Math.sin(u * 83));
    ph += f * R1; const w = ph - Math.floor(ph), s = (w < 0.36 ? Math.sin(Math.PI * w / 0.36) : -0.32) + 0.12 * (rand() - 0.5);
    const k = TAU * (420 + 700 * a) * R1; l1 += k * b1; b1 += k * (s - l1 - 0.7 * b1);
    b[i] = l1 * a * Math.min(1, u * 8, (1 - u) * 8);
  }
  return b;
}
function heart() { const b = make(0.5); for (const [t, f, a] of [[0, 62, 1], [0.17, 52, 0.7]]) { const n0 = t * RATE | 0; let ph = 0; for (let i = 0; i < 0.16 * RATE; i++) { const u = i / (0.16 * RATE); ph += TAU * (f + 45 * Math.exp(-14 * u)) * R1; b[n0 + i] += (Math.sin(ph) + 0.3 * Math.sin(2 * ph)) * a * Math.min(1, i / 120) * Math.exp(-5 * u) * (1 - u); } } return b; }
// warm voices without words on c and g, going round without a seam: every partial fits the six seconds a whole number of times
function choir(freqs) {
  const S = 6, b = make(S);
  for (const f of freqs) for (let v = 0; v < 3; v++) for (let h = 1; h < 9; h++) {
    const F = f * h * (1 + (v - 1) * 0.0035), form = Math.exp(-Math.pow((F - 620) / 330, 2)) + 0.5 * Math.exp(-Math.pow((F - 1080) / 260, 2)) + 0.12, w = TAU * Math.round(F * S) / S * R1, p = rand() * TAU, a = form / Math.pow(h, 0.9);
    const c = 2 * Math.cos(w); let y0 = a * Math.sin(p - w), y1 = a * Math.sin(p);         // (a sine by recurrence: ten times as fast)
    for (let i = 0; i < b.length; i++) { b[i] += y1; const y = c * y1 - y0; y0 = y1; y1 = y; }
  }
  return b;
}
// one voice of the swarm's chord, on c: two reeds a hair apart, flickering as wings do. It goes round, too.
function voice(flick) {
  const S = 6, b = make(S), fit = f => TAU * Math.round(f * S) / S * R1;
  for (const [f, a] of [[261.63, 0.5], [262.4, 0.5], [523.25, 0.11], [525, 0.1], [784.9, 0.07], [1046.5, 0.02]]) { const w = fit(f), p = rand() * TAU, c = 2 * Math.cos(w); let y0 = a * Math.sin(p - w), y1 = a * Math.sin(p); for (let i = 0; i < b.length; i++) { b[i] += y1; const y = c * y1 - y0; y0 = y1; y1 = y; } }
  const w1 = fit(flick), w2 = fit(0.5);
  for (let i = 0; i < b.length; i++) b[i] *= 0.7 + 0.3 * Math.sin(w1 * i) * (0.7 + 0.3 * Math.sin(w2 * i));
  return b;
}
function pink(sec) {
  const b = make(sec + 0.5); let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
  for (let i = 0; i < b.length; i++) {
    const w = rand() * 2 - 1;
    b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
    b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
    b[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
  }
  return round(b, 0.5);
}
// the air of the place: a few late echoes from the forest's edge, then a tail that darkens. One for each ear.
function space() {
  const b = make(2.6); let lp = 0;
  for (let i = 0; i < b.length; i++) { const u = i / b.length, k = 0.55 - 0.5 * u; lp += (rand() * 2 - 1 - lp) * k; b[i] = lp * Math.pow(1 - u, 3.2) * Math.min(1, i / 700) * 0.5; }
  for (let e = 0; e < 7; e++) { const o = rnd(0.02, 0.42) * RATE | 0, a = rnd(0.25, 0.7) * Math.exp(-o / RATE * 3); for (let j = 0; j < 200; j++) b[o + j] += (rand() * 2 - 1) * a * Math.exp(-j / 45); }
  return b;
}

// -> yields [name, Float32Array], or null to draw a breath; several with one name are versions of one sound
export function* makeVoices() {
  seed = 20261230;
  for (let i = 0; i < 2; i++) yield ['air', pink(5 + i)];
  for (let i = 0; i < 2; i++) yield ['space', space()];
  const C5 = 523.2511;
  for (let i = 0; i < 2; i++) yield ['kalimba', ring(C5, 1.7, [[1, 1, 0.42], [2.002, 0.1, 0.3], [3.01, 0.05, 0.2], [5.42 + 0.05 * i, 0.12, 0.07], [8.95, 0.05, 0.03]], 0.12)];
  for (let i = 0; i < 2; i++) yield ['glass', ring(C5, 2.6, [[1, 1, 0.8], [1.003, 0.4, 0.9], [2.756, 0.28, 0.4], [5.404, 0.14, 0.2], [8.93, 0.06, 0.09]], 0.03)];
  for (let i = 0; i < 2; i++) yield ['drop', ring(C5, 0.7, [[1, 1, 0.11], [1.005, 0.3, 0.16], [2, 0.1 + 0.05 * i, 0.05]])];       // nectar: a dewdrop
  for (let i = 0; i < 2; i++) yield ['wood', ring(C5 / 2, 1.3, [[1, 1, 0.34], [0.5, 0.35, 0.4], [2.01, 0.16, 0.16], [3.93, 0.22, 0.06], [9.2 + 0.2 * i, 0.07, 0.02]], 0.3)];      // the oak's own voice
  for (let i = 0; i < 2; i++) yield ['harp', harp(C5 / 2, 2.6)];
  yield ['bell', ring(C5 / 2, 5, [[0.5, 0.55, 2], [1, 1, 1.5], [1.004, 0.3, 1.6], [1.5, 0.22, 0.9], [2, 0.42, 0.9], [2.52, 0.16, 0.5], [3.01, 0.13, 0.35], [4.16, 0.09, 0.2], [5.4, 0.05, 0.1]], 0.05)];
  yield ['choir', loud(choir([130.8128, 195.9977, 261.6256, 391.9954]), 0.6)];
  for (const f of [5.5, 7.2]) yield ['voice', loud(voice(f), 0.75)];
  for (let i = 0; i < 6; i++) yield ['flutter', loud(wings(rnd(0.28, 0.6), rnd(15, 24), swell(rnd(0.5, 0.8))), 0.7)];
  yield ['wing', loud(round(wings(2.4, 9, () => 1), 0.15), 0.7)];
  const some = [];                                 // the wings of a few, and of many: nine butterflies, over and over, each time from another moment
  for (let i = 0; i < 9; i++) { const p = rnd(0.3, 1), s = rnd(0.6, 2); some.push(wings(4.6, rnd(9, 15), u => p * (0.55 + 0.45 * Math.sin(u * TAU * s + i)))); yield null; }
  for (const n of [5, 27]) {
    const b = make(4.6);
    for (let i = 0; i < n; i++) { const w = some[i % 9], o = rand() * w.length | 0; for (let j = 0; j < b.length; j++) b[j] += w[(j + o) % w.length]; }
    yield ['swarm', loud(round(b, 0.6), 0.6)];
  }
  for (let i = 0; i < 8; i++) yield ['rustle', loud(rustle(rnd(0.22, 0.55), rnd(260, 700), 0.35, swell(rnd(0.45, 0.9))), 0.7)];
  yield ['brush', loud(round(rustle(4.5, 420, 0.4, u => 0.6 + 0.4 * Math.sin(u * 40) * Math.sin(u * 23)), 0.5), 0.6)];
  for (let i = 0; i < 3; i++) {
    const b = make(0.9), t = blow(rnd(150, 190), rnd(42, 52), 0.34, 0.8), w = wings(0.8, rnd(19, 25), fall(3.5));
    b.set(t); for (let j = 0; j < w.length; j++) b[j + 1200] += w[j] * 1.3;
    yield ['strike', loud(b, 0.85)];
  }
  for (let i = 0; i < 2; i++) yield ['thud', loud(blow(rnd(95, 120), rnd(40, 48), 0.3, 0.35), 0.8)];
  yield ['heart', loud(heart(), 0.8)];
  for (let i = 0; i < 4; i++) yield ['mew', loud(mew(i), 0.7)];
  for (let i = 0; i < 3; i++) yield ['whump', loud(whump(), 0.7)];
  yield ['snap', loud(snap(), 0.8)];
  for (let i = 0; i < 3; i++) yield ['sigh', loud(sigh(), 0.7)];
  for (const [name, n] of [['lark', 3], ['blackbird', 6], ['tit', 3], ['chiff', 3], ['hammer', 3], ['cuckoo', 2], ['pigeon', 2], ['nightingale', 5], ['owl', 2], ['alarm', 3]]) for (let i = 0; i < n; i++) yield [name, loud(BIRDS[name](), 0.7)];
  for (let i = 0; i < 4; i++) yield ['hopper', loud(hopper(), 0.6)];
  for (let i = 0; i < 4; i++) yield ['cricket', loud(cricket([4420, 4710, 4150, 4930][i]), 0.6)];
  for (let i = 0; i < 4; i++) yield ['bee', loud(bee(), 0.6)];
}
