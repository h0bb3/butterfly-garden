// Meadow Lens v1.0 — Pixel-Honest Wildlife Photography Safari.
// Core pillars built from jury feedback:
//   1. True GPU depth-verified subject lock: what is locked in the viewfinder BEFORE shutter IS what gets scored.
//   2. Circled subject pin drawn directly on the Polaroid (and toggleable on Contact Sheet) for total transparency.
//   3. Strict pixel-size & line-of-sight grading + duplicate/spam prevention + multi-criteria expedition rank.
//   4. Real butterfly stealth & spooking: walking upright or sprinting close startles butterflies off flowers; crouching & breath-hold matter.
//   5. Uncluttered Leica-inspired optical HUD, Sun/Moon compass, persistent localStorage Best & Species Codex, unified M mute.
import { DEG } from '../../src/core/math.js';
import { WORLD, ROCKS, SUN_DIR } from '../../src/core/world.js';

const FILM_SIZE = 12;
const FOCAL_MIN = 28, FOCAL_MAX = 240;
const focalToFov = mm => 2 * Math.atan(14 / mm);
const SAVE_KEY = 'meadow-lens-save-v1';

const ALL_SPECIES = [
  'Monarch', 'Blue Morpho', 'Swallowtail', 'Peacock', 'Brimstone', 'Small White',
  'Azure Dragonfly', 'Emerald Dragonfly', 'Crimson Dragonfly',
  'Fork-tailed Kite', 'Barn Swallow', 'Rare Moon-Bell',
];

const ASSIGNMENTS = [
  { id: 'perch', title: 'Perch Portrait', desc: 'Butterfly perched on a flower (unstartled, 500+ pts)',
    check: s => s.primary && s.primary.kind === 'butterfly' && s.perched && s.primary.px >= 58 && s.score >= 500 },
  { id: 'morpho', title: 'Electric Morpho', desc: 'Close-up portrait of a Blue Morpho (75px+)',
    check: s => s.primary && s.primary.name === 'Blue Morpho' && s.primary.px >= 75 },
  { id: 'uv', title: 'Ultraviolet Secrets', desc: 'Butterfly or flower close-up with UV Lens (F)',
    check: s => s.uvOn && s.primary && s.primary.uvReactive && s.primary.px >= 60 && s.score >= 420 },
  { id: 'night', title: 'Nocturne Glow', desc: 'Rare Moon-Bell or UV butterfly at Night (N)',
    check: s => s.isNight && s.primary && s.primary.px >= 55 && (s.primary.kind === 'moonbell' || (s.primary.kind === 'butterfly' && s.uvOn)) },
  { id: 'sky', title: 'Winged Hunter', desc: 'Clear shot of Dragonfly, Barn Swallow, or Kite',
    check: s => s.primary && (s.primary.kind === 'dragonfly' || s.primary.kind === 'swallow' || s.primary.kind === 'kite') && s.primary.px >= 34 },
  { id: 'gold', title: 'Golden Silhouette', desc: 'Subject or Oak facing the afternoon Sun (☀ BACKLIT)',
    check: s => s.backlight && !s.isNight && s.primary && s.score >= 340 },
];

function loadSave() {
  try {
    const raw = JSON.parse(localStorage.getItem(SAVE_KEY) || '{}');
    return {
      bestRoll: Number(raw.bestRoll) || 0,
      bestShot: Number(raw.bestShot) || 0,
      rolls: Number(raw.rolls) || 0,
      guide: Array.isArray(raw.guide) ? raw.guide : [],
    };
  } catch (_) {
    return { bestRoll: 0, bestShot: 0, rolls: 0, guide: [] };
  }
}
function persistSave(sv) {
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(sv)); } catch (_) {}
}

function createCameraFoley() {
  let ac = null;
  let muted = localStorage.getItem('bm-sound') === '0';
  const ensure = () => {
    if (muted || !window.AudioContext) return null;
    if (!ac) ac = new AudioContext();
    if (ac.state === 'suspended') ac.resume();
    return ac;
  };
  return {
    isMuted: () => muted,
    setMuted(v) { muted = !!v; },
    shutter() {
      const c = ensure(); if (!c) return;
      const now = c.currentTime;
      const n = Math.floor(c.sampleRate * 0.085), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const t = i / c.sampleRate;
        d[i] = (Math.random() * 2 - 1) * (Math.exp(-t * 165) * 0.9 + (t > 0.036 ? Math.exp(-(t - 0.036) * 200) * 0.72 : 0));
      }
      const s = c.createBufferSource(); s.buffer = buf;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1850; f.Q.value = 1.25;
      const g = c.createGain(); g.gain.setValueAtTime(0.42, now);
      s.connect(f).connect(g).connect(c.destination); s.start(now);
      const o = c.createOscillator(), og = c.createGain();
      o.type = 'triangle'; o.frequency.setValueAtTime(145, now); o.frequency.exponentialRampToValueAtTime(46, now + 0.045);
      og.gain.setValueAtTime(0.24, now); og.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      o.connect(og).connect(c.destination); o.start(now); o.stop(now + 0.055);
    },
    focusBeep() {
      const c = ensure(); if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(1760, now); o.frequency.setValueAtTime(2217, now + 0.038);
      g.gain.setValueAtTime(0.045, now); g.gain.exponentialRampToValueAtTime(0.0005, now + 0.085);
      o.connect(g).connect(c.destination); o.start(now); o.stop(now + 0.09);
    },
    flutter() {
      const c = ensure(); if (!c) return;
      const now = c.currentTime;
      const n = Math.floor(c.sampleRate * 0.24), buf = c.createBuffer(1, n, c.sampleRate), d = buf.getChannelData(0);
      for (let i = 0; i < n; i++) {
        const t = i / c.sampleRate;
        const beat = 0.5 + 0.5 * Math.sin(t * 95);
        d[i] = (Math.random() * 2 - 1) * beat * Math.exp(-t * 8) * 0.45;
      }
      const s = c.createBufferSource(); s.buffer = buf;
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 950; f.Q.value = 1.4;
      const g = c.createGain(); g.gain.setValueAtTime(0.32, now);
      s.connect(f).connect(g).connect(c.destination); s.start(now);
    },
    chime(big) {
      const c = ensure(); if (!c) return;
      const now = c.currentTime;
      const notes = big ? [523.25, 659.25, 783.99, 1046.5] : [587.33, 880];
      notes.forEach((hz, idx) => {
        const o = c.createOscillator(), g = c.createGain(), t = now + idx * 0.072;
        o.type = 'sine'; o.frequency.value = hz;
        g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.10, t + 0.014);
        g.gain.exponentialRampToValueAtTime(0.0005, t + 0.42);
        o.connect(g).connect(c.destination); o.start(t); o.stop(t + 0.45);
      });
    },
    ping() {
      const c = ensure(); if (!c) return;
      const now = c.currentTime;
      const o = c.createOscillator(), g = c.createGain();
      o.type = 'sine'; o.frequency.setValueAtTime(640, now); o.frequency.exponentialRampToValueAtTime(980, now + 0.18);
      g.gain.setValueAtTime(0.055, now); g.gain.exponentialRampToValueAtTime(0.0005, now + 0.26);
      o.connect(g).connect(c.destination); o.start(now); o.stop(now + 0.28);
    },
  };
}

export async function createMeadowLensGame(ctx) {
  const verifier = ctx.verifier;
  const foley = createCameraFoley();
  const save = loadSave();

  const vf = document.getElementById('vf');
  const v2 = vf.getContext('2d');
  const $ = id => document.getElementById(id);

  // Camera & gameplay state
  let started = false, journalOpen = false, showPins = true;
  let focal = 85, targetFocal = 85;
  let crouch = false, focusing = false, breath = 1.0, pingTimer = 0;
  let uvOn = false, nightOn = false, helpOpen = false;
  let shutterCd = 0, polaroidTimer = 0, toastTimer = 0, spookMsgTimer = 0;
  let lastLockId = null, moveSpeed = 0;

  // Per-roll state
  let shots = [], totalScore = 0, bestRollShot = 0;
  const doneMap = new Set();
  const seenSpecies = new Set();      // species photographed on this roll
  const bestById = new Map();         // subjectId -> highest score on this roll (prevents duplicate spam!)

  // Stealth alert state for the 40 butterflies (0..1; hits 1 -> butterfly startles off flower!)
  const alertLvl = new Float32Array(40);
  const spookCd = new Float32Array(40);
  let maxAlert = 0, alertTarget = null;

  // Elevation & input
  let altOffset = 1.35, targetAlt = 1.35;
  const keys = new Uint8Array(12); // W S A D Q E Shift Up Down Left Right
  let dragging = false, dragMoved = false, lastMX = 0, lastMY = 0;

  const SUN_AZ_DEG = ((Math.atan2(SUN_DIR[0], -SUN_DIR[2]) / DEG) % 360 + 360) % 360;

  function syncTitleBest() {
    const el = $('titleBest');
    if (!el) return;
    if (save.bestRoll > 0) {
      el.textContent = `Personal Best: ${save.bestRoll.toLocaleString()} pts · Top Shot: ${save.bestShot.toLocaleString()} · Field Guide: ${save.guide.length}/${ALL_SPECIES.length}`;
      el.style.display = 'block';
    } else {
      el.style.display = 'none';
    }
  }
  syncTitleBest();

  function renderAssignments() {
    const fullHtml = ASSIGNMENTS.map(a => {
      const done = doneMap.has(a.id);
      return `<li class="${done ? 'done' : ''}"><span class="adot">${done ? '✓' : ''}</span><span><b>${a.title}</b><br><span class="adesc">${a.desc}</span></span></li>`;
    }).join('');
    $('alistFull').innerHTML = fullHtml;
    $('jAlist').innerHTML = fullHtml;
    $('acnt').textContent = `${doneMap.size}/${ASSIGNMENTS.length}`;
    $('jAss').textContent = `${doneMap.size} / ${ASSIGNMENTS.length}`;

    // Compact view shows ONLY the next unfinished assignment so the meadow stays wide open!
    const next = ASSIGNMENTS.find(a => !doneMap.has(a.id));
    $('aNext').innerHTML = next
      ? `<b>${next.title}</b> — <span>${next.desc}</span>`
      : `<b style="color:#8ae09c">All 6 Assignments Complete!</b> — <span>Chase S+ shots</span>`;
  }
  renderAssignments();

  function showToast(txt, warn = false) {
    const el = $('toast');
    el.textContent = txt;
    el.className = warn ? 'show warn' : 'show';
    toastTimer = warn ? 2.6 : 3.2;
  }

  function updatePills() {
    $('pUv').textContent = uvOn ? 'F·UV ON' : 'F·UV';
    $('pUv').className = uvOn ? 'pill uv' : 'pill';
    $('pNight').textContent = nightOn ? 'N·NIGHT' : 'N·DAY';
    $('pNight').className = nightOn ? 'pill on' : 'pill';
    $('pMute').textContent = foley.isMuted() ? 'M·MUTE' : 'M·SFX';
    $('pMute').className = foley.isMuted() ? 'pill' : 'pill on';
  }
  updatePills();

  function updateStats() {
    $('filmVal').textContent = `${Math.max(0, FILM_SIZE - shots.length)}/${FILM_SIZE}`;
    $('scoreVal').textContent = totalScore.toLocaleString();
    $('spVal').textContent = `${seenSpecies.size}`;
  }
  updateStats();

  function setFocal(mm) {
    targetFocal = Math.max(FOCAL_MIN, Math.min(FOCAL_MAX, mm));
  }
  function toggleUV() { uvOn = !uvOn; ctx.setSenseTarget(uvOn ? 1 : 0); updatePills(); }
  function toggleNight() { nightOn = !nightOn; ctx.setNightTarget(nightOn ? 1 : 0); updatePills(); }
  function triggerPing() {
    pingTimer = 4.5;
    foley.ping();
    showToast('Sense Ping — perched butterflies (gold) & rare Moon-Bells (cyan) on compass');
  }

  function computeRank() {
    if (!shots.length) return '—';
    const sp = seenSpecies.size, as = doneMap.size;
    if (as >= 5 && sp >= 5 && totalScore >= 5800) return 'S+ MASTER NATURALIST';
    if (as >= 4 && sp >= 4 && totalScore >= 4200) return 'S FIELD PHOTOGRAPHER';
    if ((as >= 3 && sp >= 3) || (sp >= 3 && totalScore >= 2800)) return 'A WILDLIFE SCOUT';
    if (sp >= 2 && totalScore >= 1400) return 'B MEADOW EXPLORER';
    return 'C APPRENTICE';
  }

  function openJournal(open) {
    journalOpen = open;
    $('journal').classList.toggle('open', open);
    if (open) {
      if (document.pointerLockElement) document.exitPointerLock();
      buildContactSheet();
    }
  }

  function positionNearButterfly(seedOffset = 0) {
    // Pick a calm perched butterfly (or lively nearby butterfly) with a clean sightline
    const cands = [];
    for (let i = 5; i < 40; i++) {
      const b = verifier.subjects[i];
      const r = Math.hypot(b.x, b.z);
      if (b.state > 0.62 && r > 9 && r < 56) cands.push(b);
    }
    const target = cands.length ? cands[seedOffset % cands.length] : verifier.subjects[5 + (seedOffset % 30)];
    if (!target) return;
    const ang = Math.atan2(target.z, target.x) + 0.35;
    const dist = 2.75;
    const cx = target.x + Math.cos(ang) * dist, cz = target.z + Math.sin(ang) * dist;
    const cy = Math.max(ctx.heightAt(cx, cz) + 0.85, target.y + 0.22);
    ctx.cam[0] = cx; ctx.cam[1] = cy; ctx.cam[2] = cz;
    altOffset = targetAlt = cy - ctx.heightAt(cx, cz);
    const dx = target.x - cx, dy = target.y - cy, dz = target.z - cz;
    ctx.cam[3] = Math.atan2(dx, -dz);
    ctx.cam[4] = Math.atan2(dy, Math.hypot(dx, dz));
  }

  let rollCounter = 0;
  function resetRoll() {
    rollCounter++;
    shots = [];
    totalScore = 0;
    bestRollShot = 0;
    doneMap.clear();
    seenSpecies.clear();
    bestById.clear();
    alertLvl.fill(0);
    spookCd.fill(0);
    for (let i = 0; i < 40; i++) { ctx.spookData[i * 4] = -100; ctx.spookData[i * 4 + 3] = 0; }
    ctx.markSpookDirty();
    crouch = false; focusing = false; breath = 1;
    focal = targetFocal = 85;
    ctx.setFov(focalToFov(focal));
    positionNearButterfly(rollCounter);
    renderAssignments();
    updateStats();
    openJournal(false);
    showToast('Fresh 12-exposure roll loaded — good hunting!');
  }

  function buildContactSheet() {
    $('jScore').textContent = totalScore.toLocaleString();
    $('jBest').textContent = `${save.bestRoll.toLocaleString()} pts`;
    $('jRank').textContent = computeRank();
    $('jTitle').textContent = shots.length >= FILM_SIZE
      ? 'Expedition Complete — Contact Sheet'
      : `Field Journal (${shots.length} / ${FILM_SIZE} Exposures)`;
    $('jGuide').textContent = `Field Guide: ${save.guide.length} / ${ALL_SPECIES.length} Species`;
    $('jPinBtn').textContent = showPins ? 'Hide Subject Pin' : 'Show Subject Pin';

    const grid = $('jGrid');
    grid.innerHTML = '';
    let topShot = null;
    for (const s of shots) if (!topShot || s.score > topShot.score) topShot = s;

    const showCover = s => {
      if (!s) return;
      $('jcImg').src = showPins ? s.imgPinned : s.imgRaw;
      $('jcTitle').textContent = `${s.title}  [${s.grade}]`;
      $('jcPts').textContent = `${s.score} pts`;
      $('jcMeta').textContent = s.metaLine;
      $('jcTags').innerHTML = s.tags.map(t => `<span class="ptag ${t.hi ? 'hi' : t.warn ? 'warn' : ''}">${t.label}</span>`).join('');
    };
    if (topShot) showCover(topShot);
    else {
      $('jcImg').removeAttribute('src');
      $('jcTitle').textContent = 'No photographs taken yet';
      $('jcPts').textContent = '';
      $('jcMeta').textContent = '';
      $('jcTags').innerHTML = '';
    }
    shots.forEach((s, i) => {
      const card = document.createElement('div');
      card.className = 'jshot';
      card.innerHTML = `<img src="${showPins ? s.imgPinned : s.imgRaw}" alt=""><div class="meta"><span>#${i + 1} ${s.title}</span><span class="sc">${s.grade} · ${s.score}</span></div>`;
      card.addEventListener('click', () => showCover(s));
      grid.appendChild(card);
    });
  }

  // ---- PIXEL-HONEST SUBJECT EVALUATION (used BOTH live in viewfinder AND on exact GPU-verified shutter frame!) ----
  function evaluateSubjects(list) {
    const fx = ctx.camFwd[0], fy = ctx.camFwd[1], fz = ctx.camFwd[2];
    const sunDot = fx * SUN_DIR[0] + fy * SUN_DIR[1] + fz * SUN_DIR[2];
    const backlight = sunDot > 0.48; // clearly facing toward low afternoon sun!
    const isNight = ctx.nightVal() > 0.55;
    const candidates = [];

    for (let i = 0; i < list.length; i++) {
      const s = list[i];
      if (s.sx < 0.06 || s.sx > 0.94 || s.sy < 0.07 || s.sy > 0.93) continue;
      // Strict hardware depth visibility check!
      const minVis = s.kind === 'landmark' ? 0.22 : 0.34;
      if (s.vis < minVis) continue;

      const dist = Math.hypot(s.x - ctx.cam[0], s.y - ctx.cam[1], s.z - ctx.cam[2]);
      // Strict distance & real pixel-size gates — NO invisible specks or 40m Moon-Bells stealing Oak portraits!
      if (s.kind === 'moonbell' && (dist > 10.5 || s.px < 46)) continue;
      if (s.kind === 'flower' && (dist > 11.0 || s.px < 65)) continue;
      if (s.kind === 'landmark' && (dist < 13.0 || dist > 115.0 || s.px < 110)) continue;
      if (s.kind === 'butterfly' && (dist > 28.0 || s.px < 26)) continue;
      if (s.kind === 'bee' && (dist > 12.0 || s.px < 24)) continue;
      if (s.kind === 'dragonfly' && (dist > 34.0 || s.px < 26)) continue;
      if (s.kind === 'swallow' && (dist > 75.0 || s.px < 24)) continue;
      if (s.kind === 'kite' && (dist > 210.0 || s.px < 28)) continue;

      // Deduplicate nearby Moon-Bell slots (static + dynamic local)
      if (s.kind === 'moonbell' && candidates.some(c => c.kind === 'moonbell' && Math.hypot(c.sx - s.sx, c.sy - s.sy) < 0.14)) continue;

      const dc = Math.hypot(s.sx - 0.5, s.sy - 0.5);
      const dThird = Math.min(
        Math.hypot(s.sx - 0.333, s.sy - 0.333), Math.hypot(s.sx - 0.667, s.sy - 0.333),
        Math.hypot(s.sx - 0.333, s.sy - 0.667), Math.hypot(s.sx - 0.667, s.sy - 0.667)
      );
      const compThird = dThird < 0.10;
      const compScore = Math.max(0, 1 - Math.min(dc * 1.85, dThird * 3.6));
      const margin = Math.min(s.sx, 1 - s.sx, s.sy, 1 - s.sy);
      const unclipped = margin > 0.11;

      // Honest size tier (normalized to 900p height)
      const isMacro = s.kind !== 'landmark' && s.px >= 115 && s.px <= 460;
      const isClean = s.px >= 58;
      const fillFrac = s.kind === 'landmark'
        ? Math.min(1, s.px / 340)
        : s.px < 125 ? Math.max(0.15, (s.px - 20) / 105) : s.px > 480 ? Math.max(0.45, 1 - (s.px - 480) / 420) : 1.0;

      const perched = s.kind === 'butterfly' && s.state > 0.68;
      const startled = s.kind === 'butterfly' && s.state < -0.1;
      const landing = s.kind === 'butterfly' && !perched && !startled && s.state > 0.18;

      let pts = s.basePts;
      pts += Math.round(250 * fillFrac * (0.5 + 0.5 * s.vis));
      pts += Math.round((compThird ? 170 : 125) * compScore) * (unclipped ? 1 : 0.6);
      if (perched) pts += 250;
      else if (landing) pts += 160;
      if (perched && crouch && dist < 2.6) pts += 140; // Intimate Stealth Stalk bonus!
      if (focal >= 130 && isClean && s.kind !== 'landmark') pts += 100;
      if (backlight && !isNight) pts += 155;
      if (uvOn && s.uvReactive && isClean) pts += 170;
      if (isNight && (s.kind === 'moonbell' || (uvOn && s.uvReactive)) && isClean) pts += 190;

      // Hero selection weight: strongly rewards ACTUALLY PROMINENT, CENTERED, UNOCCLUDED subjects!
      // Prevents a tiny 30px insect at the margin from hijacking a huge centered Oak or Moon-Bell portrait!
      const centerWeight = Math.max(0.2, 1.0 - dc * 1.45);
      const sizeWeight = Math.min(1.6, Math.sqrt(s.px / 65));
      const livingBoost = (s.kind === 'butterfly' || s.kind === 'dragonfly' || s.kind === 'moonbell' || s.kind === 'kite' || s.kind === 'swallow') ? 1.25 : 1.0;
      const heroRank = pts * centerWeight * sizeWeight * s.vis * livingBoost;

      candidates.push({
        ref: s, id: s.id, name: s.name, kind: s.kind, speciesKey: s.speciesKey, uvReactive: s.uvReactive,
        sx: s.sx, sy: s.sy, px: s.px, vis: s.vis, dist,
        fillFrac, isMacro, isClean, compThird, unclipped, perched, landing, startled,
        pts: Math.round(pts), heroRank,
      });
    }
    candidates.sort((a, b) => b.heroRank - a.heroRank);
    return { primary: candidates[0] || null, subjects: candidates.slice(0, 5), backlight, isNight };
  }

  // Create BOTH clean raw Polaroid AND annotated Polaroid with crisp gold subject circle pin!
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = 640; rawCanvas.height = 400;
  const rawCtx = rawCanvas.getContext('2d');
  const pinCanvas = document.createElement('canvas');
  pinCanvas.width = 640; pinCanvas.height = 400;
  const pinCtx = pinCanvas.getContext('2d');

  function renderPolaroidPair(glCanvas, primary) {
    const sw = glCanvas.width, sh = glCanvas.height;
    const targetAspect = 16 / 10;
    let cw = sw, ch = sh, ox = 0, oy = 0;
    if (sw / sh > targetAspect) { cw = sh * targetAspect; ox = (sw - cw) * 0.5; }
    else { ch = sw / targetAspect; oy = (sh - ch) * 0.5; }

    rawCtx.clearRect(0, 0, 640, 400);
    rawCtx.fillStyle = '#090c08';
    rawCtx.fillRect(0, 0, 640, 400);
    rawCtx.drawImage(glCanvas, ox, oy, cw, ch, 0, 0, 640, 400);
    const imgRaw = rawCanvas.toDataURL('image/jpeg', 0.88);

    pinCtx.clearRect(0, 0, 640, 400);
    pinCtx.drawImage(rawCanvas, 0, 0);
    if (primary) {
      // Map full-viewport normalized (sx, sy) into the 16:10 cropped Polaroid coordinates!
      const pxX = ((primary.sx * sw - ox) / cw) * 640;
      const pxY = ((primary.sy * sh - oy) / ch) * 400;
      const rad = Math.max(18, Math.min(130, (primary.px / 900) * (sh / ch) * 400 * 0.62));
      if (pxX > 8 && pxX < 632 && pxY > 8 && pxY < 392) {
        pinCtx.save();
        pinCtx.strokeStyle = 'rgba(0,0,0,0.55)';
        pinCtx.lineWidth = 4.5;
        pinCtx.beginPath(); pinCtx.arc(pxX, pxY, rad, 0, Math.PI * 2); pinCtx.stroke();
        pinCtx.strokeStyle = primary.perched ? '#ffd966' : primary.kind === 'moonbell' ? '#66f4ff' : '#8ef5a8';
        pinCtx.lineWidth = 2.2;
        pinCtx.setLineDash([7, 4]);
        pinCtx.beginPath(); pinCtx.arc(pxX, pxY, rad, 0, Math.PI * 2); pinCtx.stroke();
        pinCtx.setLineDash([]);
        // Crisp caption tag right above the circle
        const lbl = primary.name.toUpperCase();
        pinCtx.font = '700 11px ui-monospace, monospace';
        const tw = pinCtx.measureText(lbl).width + 12;
        const ty = Math.max(20, pxY - rad - 8);
        const tx = Math.max(tw * 0.5 + 6, Math.min(634 - tw * 0.5, pxX));
        pinCtx.fillStyle = 'rgba(10,14,11,0.82)';
        pinCtx.fillRect(tx - tw * 0.5, ty - 14, tw, 17);
        pinCtx.fillStyle = '#fff8e2';
        pinCtx.textAlign = 'center';
        pinCtx.fillText(lbl, tx, ty - 2);
        pinCtx.restore();
      }
    }
    return { imgRaw, imgPinned: pinCanvas.toDataURL('image/jpeg', 0.88) };
  }

  function gradeShot(evalRes, imgRaw, imgPinned) {
    const { primary, subjects, backlight, isNight } = evalRes;
    const tags = [];
    let score = 0;
    let title = 'Meadow Vista';
    let perched = false;
    let metaLine = `${Math.round(focal)}mm · ${uvOn ? 'UV Lens' : 'Natural'} · ${isNight ? 'Night' : 'Day'}`;

    if (!primary) {
      const lookingAtSky = ctx.cam[4] > 0.08;
      title = isNight ? (lookingAtSky ? 'Moonlit Sky' : 'Nocturne Meadow') : 'Meadow Vista';
      const dupVista = bestById.get('vista') || 0;
      score = dupVista > 0 ? 40 : 90 + (backlight && !isNight ? 70 : 0) + (isNight && lookingAtSky ? 60 : 0);
      bestById.set('vista', Math.max(dupVista, score));
      tags.push({ label: dupVista > 0 ? 'Repeat Vista +40' : `${title} +90`, warn: dupVista > 0 });
      if (backlight && !isNight && dupVista === 0) tags.push({ label: 'Golden Light +70', hi: true });
      if (isNight && lookingAtSky && dupVista === 0) tags.push({ label: 'Starlit Sky +60', hi: true });
      tags.push({ label: 'Tip: Lock a Subject', warn: true });
    } else {
      title = primary.name;
      perched = primary.perched;
      metaLine = `${Math.round(focal)}mm · ${primary.dist.toFixed(1)}m · ${Math.round(primary.px)}px · ${Math.round(primary.vis * 100)}% clear`;

      let rawPts = primary.pts;
      tags.push({ label: `${primary.name} +${primary.ref.basePts}`, hi: primary.ref.basePts >= 280 });
      if (primary.perched) tags.push({ label: 'PERCHED +250', hi: true });
      else if (primary.landing) tags.push({ label: 'Landing +160', hi: true });
      else if (primary.startled) tags.push({ label: 'Startled Flight', warn: true });

      if (primary.perched && crouch && primary.dist < 2.6) tags.push({ label: 'Stealth Stalk +140', hi: true });
      if (primary.isMacro) tags.push({ label: 'Crisp Macro Fill', hi: true });
      else if (primary.isClean) tags.push({ label: 'Clean Portrait' });
      else tags.push({ label: 'Distant — Zoom In', warn: true });

      if (primary.compThird) tags.push({ label: 'Rule of Thirds +170', hi: true });
      if (backlight && !isNight) tags.push({ label: 'Golden Backlight +155', hi: true });
      if (uvOn && primary.uvReactive && primary.isClean) tags.push({ label: 'UV Spectrum +170', hi: true });
      if (isNight && (primary.kind === 'moonbell' || (uvOn && primary.uvReactive)) && primary.isClean) tags.push({ label: 'Nocturne Glow +190', hi: true });

      // Co-subject bonus (only clearly visible, unoccluded living co-subjects!)
      const extras = subjects.slice(1).filter(x => x.kind !== 'landmark' && x.kind !== 'flower' && x.px >= 34 && x.vis >= 0.4);
      if (extras.length > 0) {
        const b = Math.min(240, extras.length * 120);
        rawPts += b;
        tags.push({ label: `+${extras.length} Co-Subject +${b}`, hi: true });
      }

      // New Species / Repeat Species / Exact Duplicate Individual rules (zero Oak-spam exploits!)
      const prevInd = bestById.get(primary.id) || 0;
      const isNewSp = !seenSpecies.has(primary.speciesKey);
      if (prevInd > 0) {
        // Exact same individual butterfly or the Oak photographed again!
        if (rawPts > prevInd + 60) {
          score = rawPts - prevInd;
          bestById.set(primary.id, rawPts);
          tags.push({ label: `Shot Upgrade +${score}`, hi: true });
        } else {
          score = 0;
          tags.push({ label: 'Duplicate Subject (0 pts)', warn: true });
        }
      } else {
        bestById.set(primary.id, rawPts);
        if (isNewSp) {
          seenSpecies.add(primary.speciesKey);
          const nb = 150;
          score = rawPts + nb;
          tags.push({ label: `NEW SPECIES +${nb}`, hi: true });
          // Persist newly discovered species in all-time Field Guide
          if (ALL_SPECIES.includes(primary.speciesKey) && !save.guide.includes(primary.speciesKey)) {
            save.guide.push(primary.speciesKey);
          }
        } else {
          // Different individual of a species already on roll
          score = Math.round(rawPts * 0.65);
          tags.push({ label: 'Repeat Species (×0.65)' });
        }
      }
    }

    const grade = score >= 1020 ? 'S+' : score >= 780 ? 'S' : score >= 520 ? 'A' : score >= 280 ? 'B' : 'C';
    const record = {
      title, score, grade, tags, metaLine, imgRaw, imgPinned,
      primary, perched, backlight, isNight, uvOn, focal: Math.round(focal),
    };

    shots.push(record);
    totalScore += score;
    if (score > bestRollShot) bestRollShot = score;
    if (score > save.bestShot) save.bestShot = score;
    if (totalScore > save.bestRoll) save.bestRoll = totalScore;
    if (shots.length === FILM_SIZE) save.rolls++;
    persistSave(save);
    syncTitleBest();
    updateStats();

    let newlyDone = null;
    for (const a of ASSIGNMENTS) {
      if (!doneMap.has(a.id) && a.check(record)) {
        doneMap.add(a.id);
        newlyDone = a;
      }
    }
    if (newlyDone) {
      renderAssignments();
      foley.chime(true);
      showToast(`Assignment Complete: ${newlyDone.title}! (${doneMap.size}/${ASSIGNMENTS.length})`);
    } else if (score === 0) {
      showToast('Duplicate subject — stalk a new butterfly or species for points!', true);
    } else if (grade === 'S+' || grade === 'S') {
      foley.chime(false);
    }

    // Slide in annotated Polaroid card showing the exact circled subject!
    $('pImg').src = imgPinned;
    $('pSub').textContent = `${title} · ${score}`;
    const pg = $('pGrade');
    pg.textContent = grade;
    pg.className = grade === 'S+' ? 'pgrade sp' : score === 0 ? 'pgrade dup' : 'pgrade';
    $('pBreak').innerHTML = tags.slice(0, 4).map(t => `<span class="ptag ${t.hi ? 'hi' : t.warn ? 'warn' : ''}">${t.label}</span>`).join('');
    $('polaroid').classList.add('show');
    polaroidTimer = 4.2;

    if (shots.length >= FILM_SIZE) {
      setTimeout(() => openJournal(true), 1700);
    }
    return record;
  }

  let snapInFlight = false;
  function takePhoto() {
    if (!started || journalOpen || shutterCd > 0 || snapInFlight) return;
    if (shots.length >= FILM_SIZE) { openJournal(true); return; }
    shutterCd = 0.42;
    snapInFlight = true;
    foley.shutter();
    const fl = $('flash');
    fl.style.transition = 'none'; fl.style.opacity = '0.45';
    requestAnimationFrame(() => { fl.style.transition = 'opacity 180ms ease-out'; fl.style.opacity = '0'; });

    // SYNCHRONIZED FRAME CAPTURE + GPU HARDWARE-DEPTH VERIFY on the EXACT SAME FRAME!
    let capturedCanvasCopy = null;
    let verifiedSubjects = null;
    const finishIfReady = () => {
      if (!capturedCanvasCopy || !verifiedSubjects) return;
      snapInFlight = false;
      const evalRes = evaluateSubjects(verifiedSubjects);
      const { imgRaw, imgPinned } = renderPolaroidPair(capturedCanvasCopy, evalRes.primary);
      gradeShot(evalRes, imgRaw, imgPinned);
    };

    const freezeBuf = document.createElement('canvas');
    ctx.captureNext = (glCanvas) => {
      freezeBuf.width = glCanvas.width; freezeBuf.height = glCanvas.height;
      freezeBuf.getContext('2d').drawImage(glCanvas, 0, 0);
      capturedCanvasCopy = freezeBuf;
      finishIfReady();
    };
    verifier.requestSnapVerify(subs => {
      verifiedSubjects = subs;
      finishIfReady();
    });
  }

  // ---- CLEAN LEICA-INSPIRED OPTICAL VIEWFINDER OVERLAY ----
  function drawOverlay() {
    const W = vf.clientWidth || window.innerWidth, H = vf.clientHeight || window.innerHeight;
    if (vf.width !== W || vf.height !== H) { vf.width = W; vf.height = H; }
    v2.clearRect(0, 0, W, H);
    if (!started || journalOpen) return;

    const evalRes = evaluateSubjects(verifier.subjects);
    const primary = evalRes.primary;
    const zoomFrac = (focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN);

    // Subtle optical lens vignette
    const vigA = 0.12 + zoomFrac * 0.14 + (focusing ? 0.15 : 0);
    const grad = v2.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.56);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(4,7,5,${vigA.toFixed(3)})`);
    v2.fillStyle = grad;
    v2.fillRect(0, 0, W, H);

    // Clean 16:10 photographic frame corners
    const pad = focusing ? 40 : 52;
    let fw = W - pad * 2, fh = H - pad * 2;
    if (fw / fh > 1.6) fw = fh * 1.6; else fh = fw / 1.6;
    const fx0 = (W - fw) * 0.5, fy0 = (H - fh) * 0.5;
    const L = focusing ? 24 : 16;
    v2.strokeStyle = focusing ? 'rgba(248,220,136,0.82)' : 'rgba(248,242,226,0.34)';
    v2.lineWidth = focusing ? 1.6 : 1.1;
    v2.beginPath();
    v2.moveTo(fx0, fy0 + L); v2.lineTo(fx0, fy0); v2.lineTo(fx0 + L, fy0);
    v2.moveTo(fx0 + fw - L, fy0); v2.lineTo(fx0 + fw, fy0); v2.lineTo(fx0 + fw, fy0 + L);
    v2.moveTo(fx0, fy0 + fh - L); v2.lineTo(fx0, fy0 + fh); v2.lineTo(fx0 + L, fy0 + fh);
    v2.moveTo(fx0 + fw - L, fy0 + fh); v2.lineTo(fx0 + fw, fy0 + fh); v2.lineTo(fx0 + fw, fy0 + fh - L);
    v2.stroke();

    // Hairline rule-of-thirds ONLY during Focus Breath
    if (focusing) {
      v2.strokeStyle = 'rgba(248,242,226,0.14)';
      v2.lineWidth = 1;
      v2.beginPath();
      v2.moveTo(fx0 + fw / 3, fy0); v2.lineTo(fx0 + fw / 3, fy0 + fh);
      v2.moveTo(fx0 + fw * 2 / 3, fy0); v2.lineTo(fx0 + fw * 2 / 3, fy0 + fh);
      v2.moveTo(fx0, fy0 + fh / 3); v2.lineTo(fx0 + fw, fy0 + fh / 3);
      v2.moveTo(fx0, fy0 + fh * 2 / 3); v2.lineTo(fx0 + fw, fy0 + fh * 2 / 3);
      v2.stroke();
    }

    // Minimal center rangefinder reticle
    const cr = focusing ? 14 : 9;
    v2.strokeStyle = primary ? 'rgba(248,218,125,0.72)' : 'rgba(255,255,255,0.28)';
    v2.lineWidth = 1.1;
    v2.beginPath();
    v2.arc(W * 0.5, H * 0.5, cr, 0, Math.PI * 2);
    v2.stroke();

    // Draw ONE unambiguous PRIMARY LOCK FRAME so the player ALWAYS knows what will be graded BEFORE pressing shutter!
    if (primary) {
      const x = primary.sx * W, y = primary.sy * H;
      const box = Math.max(28, Math.min(220, (primary.px / 900) * H * 1.15));
      const half = box * 0.5;
      const isDup = (bestById.get(primary.id) || 0) > 0;
      const col = isDup ? '#c8bca0' : primary.perched ? '#ffd866' : primary.kind === 'moonbell' ? '#6bf5ff' : primary.isMacro ? '#8ef5a8' : '#f4ecd6';
      v2.strokeStyle = col;
      v2.lineWidth = 1.8;
      const b = Math.min(14, half * 0.42);
      v2.beginPath();
      v2.moveTo(x - half, y - half + b); v2.lineTo(x - half, y - half); v2.lineTo(x - half + b, y - half);
      v2.moveTo(x + half - b, y - half); v2.lineTo(x + half, y - half); v2.lineTo(x + half, y - half + b);
      v2.moveTo(x - half, y + half - b); v2.lineTo(x - half, y + half); v2.lineTo(x - half + b, y + half);
      v2.moveTo(x + half - b, y + half); v2.lineTo(x + half, y + half); v2.lineTo(x + half, y + half - b);
      v2.stroke();

      const qual = isDup ? 'ON ROLL' : primary.perched ? 'PERCHED' : primary.isMacro ? 'MACRO' : primary.isClean ? 'CLEAR' : 'ZOOM IN';
      const tag = `▶ ${primary.name.toUpperCase()} · ${qual} · ${primary.dist.toFixed(1)}m`;
      v2.font = '600 11px ui-monospace, monospace';
      const tw = v2.measureText(tag).width + 12;
      const tx = Math.max(tw * 0.5 + 12, Math.min(W - tw * 0.5 - 12, x));
      const ty = Math.max(66, y - half - 8);
      v2.fillStyle = 'rgba(10,14,11,0.78)';
      v2.fillRect(tx - tw * 0.5, ty - 15, tw, 18);
      v2.fillStyle = col;
      v2.textAlign = 'center';
      v2.fillText(tag, tx, ty - 2);
    }

    // Stealth Alert Ring around any nearby perched butterfly getting nervous!
    if (alertTarget && maxAlert > 0.12 && alertTarget.sx > 0.05 && alertTarget.sx < 0.95 && alertTarget.sy > 0.05 && alertTarget.sy < 0.95) {
      const ax = alertTarget.sx * W, ay = alertTarget.sy * H;
      const ar = 26;
      v2.beginPath();
      v2.arc(ax, ay, ar, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * maxAlert);
      v2.strokeStyle = maxAlert > 0.65 ? '#ff6454' : '#ffd058';
      v2.lineWidth = 3;
      v2.stroke();
      v2.font = '700 10px ui-monospace, monospace';
      v2.fillStyle = maxAlert > 0.65 ? '#ff8a7d' : '#ffe085';
      v2.textAlign = 'center';
      v2.fillText(maxAlert > 0.65 ? 'SPOOKING! CROUCH (C)' : 'ALERT — SLOW DOWN', ax, ay + ar + 14);
    }

    if (focusing && primary && primary.perched && lastLockId !== primary.id) {
      lastLockId = primary.id;
      foley.focusBeep();
    } else if (!focusing) {
      lastLockId = null;
    }

    // Live primary lock readout inside bottom optical strip (ZERO floating clutter!)
    const lockTxt = primary
      ? `${primary.name.toUpperCase()}${primary.perched ? ' ★PERCHED' : ''}${evalRes.backlight && !evalRes.isNight ? ' ☀BACKLIT' : ''}${!primary.isClean ? ' (ZOOM IN)' : ''}`
      : (evalRes.backlight && !evalRes.isNight ? 'VISTA · ☀BACKLIT' : 'NO LOCK — SCAN OR PING (R)');
    const lEl = $('lockState');
    lEl.textContent = lockTxt;
    lEl.className = primary && primary.isClean ? 'ok' : '';

    // Minimal Top Compass with Sun/Moon direction + nearby perched butterflies + pinged Moon-Bells
    const yawDeg = ((ctx.cam[3] / DEG) % 360 + 360) % 360;
    const rel = deg => { let d = deg - yawDeg; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
    const dirs = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];
    let ch = '';
    for (const [lbl, deg] of dirs) {
      const d = rel(deg);
      if (Math.abs(d) > 85) continue;
      const pct = 50 + (d / 85) * 47;
      ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;transform:translateX(-50%);opacity:.85">${lbl}</span>`;
    }
    // Sun / Moon icon right on the compass so Golden Silhouette direction is ALWAYS crystal clear!
    const sd = rel(SUN_AZ_DEG);
    if (Math.abs(sd) <= 85) {
      const pct = 50 + (sd / 85) * 47;
      ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;transform:translateX(-50%);color:${nightOn ? '#b9d4ff' : '#ffd966'};font-size:13px">${nightOn ? '☾' : '☀'}</span>`;
    }
    for (let i = 0; i < 40; i++) {
      const b = verifier.subjects[i];
      if (b.state < 0.65 && pingTimer <= 0) continue;
      const dx = b.x - ctx.cam[0], dz = b.z - ctx.cam[2], dist = Math.hypot(dx, dz);
      if (dist > (pingTimer > 0 ? 52 : 24)) continue;
      const ang = (Math.atan2(dx, -dz) / DEG + 360) % 360;
      const d = rel(ang);
      if (Math.abs(d) > 85) continue;
      const pct = 50 + (d / 85) * 47;
      const col = b.state > 0.65 ? '#ffd866' : b.sp === 1 ? '#58a6ff' : '#d6c89c';
      const sz = b.state > 0.65 ? 6 : 4;
      ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;width:${sz}px;height:${sz}px;border-radius:50%;background:${col};transform:translate(-50%,-50%)"></span>`;
    }
    if (pingTimer > 0 || nightOn) {
      for (let i = 95; i < 103; i++) {
        const m = verifier.subjects[i];
        if (m.state < 0.5) continue;
        const dx = m.x - ctx.cam[0], dz = m.z - ctx.cam[2], dist = Math.hypot(dx, dz);
        if (dist > 60) continue;
        const ang = (Math.atan2(dx, -dz) / DEG + 360) % 360;
        const d = rel(ang);
        if (Math.abs(d) > 85) continue;
        const pct = 50 + (d / 85) * 47;
        ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;width:5px;height:5px;background:#4ef3ff;transform:translate(-50%,-50%) rotate(45deg)"></span>`;
      }
    }
    $('compass').innerHTML = ch;
  }

  // ---- STEALTH & MOVEMENT SIMULATION TICK ----
  function tick(dt) {
    if (shutterCd > 0) shutterCd -= dt;
    if (pingTimer > 0) pingTimer -= dt;
    if (spookMsgTimer > 0) spookMsgTimer -= dt;
    if (toastTimer > 0) { toastTimer -= dt; if (toastTimer <= 0) $('toast').classList.remove('show'); }
    if (polaroidTimer > 0) { polaroidTimer -= dt; if (polaroidTimer <= 0) $('polaroid').classList.remove('show'); }

    focal += (targetFocal - focal) * (1 - Math.exp(-dt * 12));
    ctx.setFov(focalToFov(focal));

    const wantFocus = started && !journalOpen && focusing && breath > 0.04;
    if (wantFocus) {
      breath = Math.max(0, breath - dt / 4.0);
      ctx.timeScale = 0.28;
    } else {
      breath = Math.min(1, breath + dt / 4.0);
      ctx.timeScale = 1.0;
      if (breath <= 0.04) focusing = false;
    }

    $('focalLbl').textContent = `${Math.round(focal)}mm`;
    $('zfill').style.width = `${(((focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN)) * 100).toFixed(1)}%`;
    $('bfill').style.width = `${(breath * 100).toFixed(1)}%`;
    $('stanceLbl').textContent = altOffset > 3.2 ? `AIR ${altOffset.toFixed(0)}m` : crouch ? 'CROUCH' : 'STAND';
    $('hud').classList.toggle('focusing', wantFocus);

    if (!started || journalOpen) {
      ctx.cam[3] += dt * 0.03;
      return;
    }

    const lookScale = Math.tan(ctx.fovY * 0.5) / Math.tan(50 * DEG * 0.5);
    const arrowSpeed = 1.35 * lookScale;
    if (keys[9]) ctx.cam[3] -= arrowSpeed * dt;
    if (keys[10]) ctx.cam[3] += arrowSpeed * dt;
    if (keys[7]) ctx.cam[4] = Math.min(1.35, ctx.cam[4] + arrowSpeed * 0.8 * dt);
    if (keys[8]) ctx.cam[4] = Math.max(-1.25, ctx.cam[4] - arrowSpeed * 0.8 * dt);

    const cy = Math.cos(ctx.cam[3]), sy = Math.sin(ctx.cam[3]);
    const fwd = keys[0] - keys[1], str = keys[3] - keys[2];
    let dx = sy * fwd + cy * str, dz = -cy * fwd + sy * str;
    const len = Math.hypot(dx, dz);
    const sprinting = keys[6] === 1 && !crouch;
    const baseSpd = crouch ? 2.1 : sprinting ? 9.8 : 4.5;
    const spd = len > 1e-4 ? baseSpd / len : 0;
    const k = 1 - Math.exp(-dt * 9);
    ctx.cam[5] += (dx * spd - ctx.cam[5]) * k;
    ctx.cam[7] += (dz * spd - ctx.cam[7]) * k;
    ctx.cam[0] += ctx.cam[5] * dt;
    ctx.cam[2] += ctx.cam[7] * dt;
    moveSpeed = Math.hypot(ctx.cam[5], ctx.cam[7]);

    if (keys[4]) targetAlt = Math.min(26, targetAlt + dt * 5.5);
    if (keys[5]) targetAlt = Math.max(0.42, targetAlt - dt * 5.5);
    const goalAlt = keys[4] || keys[5] ? targetAlt : (crouch ? 0.60 : Math.max(1.45, targetAlt));
    if (crouch && !keys[4]) targetAlt = 0.60;
    altOffset += (goalAlt - altOffset) * (1 - Math.exp(-dt * 8));

    let x = ctx.cam[0], z = ctx.cam[2];
    const r = Math.hypot(x, z);
    if (r > WORLD.R - 4) { x *= (WORLD.R - 4) / r; z *= (WORLD.R - 4) / r; }
    if (r < WORLD.TRUNK_R + 0.3 && altOffset < 4.5) {
      const rr = Math.max(r, 0.01);
      x *= (WORLD.TRUNK_R + 0.3) / rr; z *= (WORLD.TRUNK_R + 0.3) / rr;
    }
    for (let i = 0; i < ROCKS.length; i++) {
      const R = ROCKS[i], rx = x - R[0], rz = z - R[1], d = Math.hypot(rx, rz), minD = R[2] + 0.45;
      if (d < minD && altOffset < R[2] + 0.5) { const s = minD / Math.max(d, 0.01); x = R[0] + rx * s; z = R[1] + rz * s; }
    }
    ctx.cam[0] = x; ctx.cam[2] = z;

    // Realistic telephoto handheld sway: stronger at 200mm standing; calmed dramatically by Crouch (C) or Focus Breath (RMB/B)!
    const zoomSway = Math.max(0, (focal - 60) / 180);
    const swayAmp = (wantFocus ? 0.001 : crouch ? 0.004 : 0.012) * (1 + zoomSway * 1.6);
    const gy = ctx.heightAt(x, z);
    ctx.cam[1] = gy + altOffset + Math.sin(ctx.time * 1.8) * swayAmp;
    if (!wantFocus && zoomSway > 0.2) {
      ctx.cam[3] += Math.cos(ctx.time * 1.35) * swayAmp * 0.025 * dt * 60;
      ctx.cam[4] += Math.sin(ctx.time * 1.75) * swayAmp * 0.018 * dt * 60;
    }

    // ---- REAL WILDLIFE STEALTH & SPOOKING ----
    // Standing or sprinting too close to a perched butterfly builds alert -> spooks it off the flower in 3D!
    maxAlert = 0; alertTarget = null;
    const dangerR = sprinting ? 7.2 : crouch ? 1.55 : 4.2;
    let spookChanged = false;
    for (let i = 0; i < 40; i++) {
      if (spookCd[i] > 0) {
        spookCd[i] -= dt;
        if (spookCd[i] <= 0 && ctx.spookData[i * 4 + 3] > 0.5) {
          ctx.spookData[i * 4 + 3] = 0;
          spookChanged = true;
        }
        continue;
      }
      const b = verifier.subjects[i];
      if (b.state < 0.45) { alertLvl[i] = Math.max(0, alertLvl[i] - dt * 1.2); continue; }
      const d = Math.hypot(b.x - x, b.y - ctx.cam[1], b.z - z);
      // Moving noisily inside danger radius spikes alert; standing totally still or crouching outside 1.55m keeps calm!
      if (d < dangerR && (moveSpeed > 0.6 || d < dangerR * 0.55)) {
        const rate = (1 - d / dangerR) * (sprinting ? 2.6 : crouch ? 0.55 : 1.35) * (0.45 + moveSpeed * 0.25);
        alertLvl[i] = Math.min(1, alertLvl[i] + rate * dt);
        if (alertLvl[i] >= 1.0) {
          alertLvl[i] = 0;
          spookCd[i] = 9.2;
          const fx = b.x - x, fz = b.z - z, fl = Math.max(0.01, Math.hypot(fx, fz));
          ctx.spookData[i * 4] = ctx.time;
          ctx.spookData[i * 4 + 1] = fx / fl;
          ctx.spookData[i * 4 + 2] = fz / fl;
          ctx.spookData[i * 4 + 3] = 1.0;
          spookChanged = true;
          foley.flutter();
          if (spookMsgTimer <= 0) {
            spookMsgTimer = 3.5;
            showToast(`Startled ${b.name}! Press C to crouch or zoom in from farther away.`, true);
          }
        }
      } else {
        alertLvl[i] = Math.max(0, alertLvl[i] - dt * 0.7);
      }
      if (alertLvl[i] > maxAlert) { maxAlert = alertLvl[i]; alertTarget = b; }
    }
    if (spookChanged) ctx.markSpookDirty();
  }

  // ---- INPUTS ----
  addEventListener('keydown', e => {
    if (!started && (e.code === 'Space' || e.code === 'Enter')) { startGame(); return; }
    switch (e.code) {
      case 'KeyW': keys[0] = 1; break;
      case 'KeyS': keys[1] = 1; break;
      case 'KeyA': keys[2] = 1; break;
      case 'KeyD': keys[3] = 1; break;
      case 'KeyQ': keys[4] = 1; break;
      case 'KeyE': keys[5] = 1; break;
      case 'ShiftLeft': case 'ShiftRight': keys[6] = 1; break;
      case 'ArrowUp': keys[7] = 1; e.preventDefault(); break;
      case 'ArrowDown': keys[8] = 1; e.preventDefault(); break;
      case 'ArrowLeft': keys[9] = 1; e.preventDefault(); break;
      case 'ArrowRight': keys[10] = 1; e.preventDefault(); break;
      case 'KeyC': case 'ControlLeft': if (!e.repeat) { crouch = !crouch; if (!crouch && targetAlt < 1.35) targetAlt = 1.45; } break;
      case 'KeyF': case 'KeyV': if (!e.repeat) toggleUV(); break;
      case 'KeyN': if (!e.repeat) toggleNight(); break;
      case 'KeyR': if (!e.repeat) triggerPing(); break;
      case 'KeyM': if (!e.repeat) { foley.setMuted(!foley.isMuted()); updatePills(); } break;
      case 'KeyG': case 'Tab': if (!e.repeat) { e.preventDefault(); if (started) openJournal(!journalOpen); } break;
      case 'KeyB': focusing = true; break;
      case 'Digit1': setFocal(28); break;
      case 'Digit2': setFocal(50); break;
      case 'Digit3': setFocal(105); break;
      case 'Digit4': setFocal(220); break;
      case 'BracketLeft': case 'Minus': case 'KeyZ': setFocal(targetFocal * 0.8); break;
      case 'BracketRight': case 'Equal': case 'KeyX': setFocal(targetFocal * 1.25); break;
      case 'KeyL':
        if (!e.repeat && started && !journalOpen) {
          if (document.pointerLockElement === ctx.canvas) document.exitPointerLock();
          else Promise.resolve(ctx.canvas.requestPointerLock && ctx.canvas.requestPointerLock()).catch(() => {});
        }
        break;
      case 'Space': case 'Enter': if (!e.repeat) { e.preventDefault(); takePhoto(); } break;
      case 'Escape': if (journalOpen) openJournal(false); else if (helpOpen) { helpOpen = false; $('helpPop').classList.remove('open'); } break;
    }
  });
  addEventListener('keyup', e => {
    switch (e.code) {
      case 'KeyW': keys[0] = 0; break;
      case 'KeyS': keys[1] = 0; break;
      case 'KeyA': keys[2] = 0; break;
      case 'KeyD': keys[3] = 0; break;
      case 'KeyQ': keys[4] = 0; break;
      case 'KeyE': keys[5] = 0; break;
      case 'ShiftLeft': case 'ShiftRight': keys[6] = 0; break;
      case 'ArrowUp': keys[7] = 0; break;
      case 'ArrowDown': keys[8] = 0; break;
      case 'ArrowLeft': keys[9] = 0; break;
      case 'ArrowRight': keys[10] = 0; break;
      case 'KeyB': focusing = false; break;
    }
  });
  addEventListener('blur', () => { keys.fill(0); focusing = false; dragging = false; });

  addEventListener('wheel', e => {
    if (!started || journalOpen) return;
    e.preventDefault();
    setFocal(targetFocal * (e.deltaY < 0 ? 1.18 : 0.85));
  }, { passive: false });

  ctx.canvas.addEventListener('contextmenu', e => e.preventDefault());
  ctx.canvas.addEventListener('mousedown', e => {
    if (!started || journalOpen) return;
    if (e.button === 2) { focusing = true; return; }
    if (e.button === 0) {
      if (document.pointerLockElement === ctx.canvas) takePhoto();
      else { dragging = true; dragMoved = false; lastMX = e.clientX; lastMY = e.clientY; }
    }
  });
  addEventListener('mouseup', e => {
    if (e.button === 2) focusing = false;
    if (e.button === 0 && dragging) {
      dragging = false;
      if (!dragMoved && started && !journalOpen && document.pointerLockElement !== ctx.canvas) takePhoto();
    }
  });
  document.addEventListener('mousemove', e => {
    if (!started || journalOpen) return;
    const sens = 0.0021 * (Math.tan(ctx.fovY * 0.5) / Math.tan(50 * DEG * 0.5));
    if (document.pointerLockElement === ctx.canvas || (!dragging && !e.isTrusted && (e.movementX || e.movementY))) {
      ctx.cam[3] += e.movementX * sens;
      ctx.cam[4] = Math.max(-1.25, Math.min(1.35, ctx.cam[4] - e.movementY * sens));
    } else if (dragging) {
      const dx = e.clientX - lastMX, dy = e.clientY - lastMY;
      if (Math.hypot(dx, dy) > 4) dragMoved = true;
      lastMX = e.clientX; lastMY = e.clientY;
      ctx.cam[3] += dx * sens * 1.65;
      ctx.cam[4] = Math.max(-1.25, Math.min(1.35, ctx.cam[4] - dy * sens * 1.65));
    }
  });

  function startGame() {
    if (started) return;
    started = true;
    $('o').classList.add('gone');
    $('hud').classList.remove('hidden');
    positionNearButterfly(0);
    focal = targetFocal = 85;
    ctx.setFov(focalToFov(focal));
    $('focalLbl').textContent = '85mm';
    $('zfill').style.width = `${(((focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN)) * 100).toFixed(1)}%`;
  }

  $('startBtn').addEventListener('click', startGame);
  $('pSnap').addEventListener('click', takePhoto);
  $('pUv').addEventListener('click', toggleUV);
  $('pNight').addEventListener('click', toggleNight);
  $('pPing').addEventListener('click', triggerPing);
  $('pJour').addEventListener('click', () => openJournal(true));
  $('pMute').addEventListener('click', () => {
    // Dispatch real KeyM so src/audio.js ambient soundtrack AND camera foley stay 100% synced!
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' }));
  });
  $('pHelp').addEventListener('click', () => { helpOpen = !helpOpen; $('helpPop').classList.toggle('open', helpOpen); });
  $('jResume').addEventListener('click', () => openJournal(false));
  $('jReset').addEventListener('click', resetRoll);
  $('jPinBtn').addEventListener('click', () => { showPins = !showPins; buildContactSheet(); });

  return {
    tick,
    drawOverlay,
    onReady() {
      const b = $('startBtn');
      b.disabled = false;
      b.textContent = 'Begin Field Expedition';
      $('m').textContent = `Ready · 94 living creatures & ${verifier.rareBells.length} rare Moon-Bell sanctuaries across the meadow.`;
    },
    _debug: {
      startGame,
      setFocal(mm) {
        focal = targetFocal = mm;
        ctx.setFov(focalToFov(mm));
        $('focalLbl').textContent = `${Math.round(focal)}mm`;
        $('zfill').style.width = `${(((focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN)) * 100).toFixed(1)}%`;
      },
      setFocus(v) { focusing = !!v; },
      setCrouch(v) { crouch = !!v; },
      setUV(v) { uvOn = !!v; ctx.setSenseTarget(uvOn ? 1 : 0); updatePills(); },
      setNight(v) { nightOn = !!v; ctx.setNightTarget(nightOn ? 1 : 0); updatePills(); },
      aimAt(filterFn, dist = 2.0, altBias = 0.16) {
        const t = verifier.subjects.find(filterFn);
        if (!t) return null;
        const a = Math.atan2(t.z, t.x) + 0.35;
        const cx = t.x + Math.cos(a) * dist, cz = t.z + Math.sin(a) * dist;
        const cy = Math.max(ctx.heightAt(cx, cz) + 0.45, t.y + altBias);
        ctx.cam[0] = cx; ctx.cam[1] = cy; ctx.cam[2] = cz;
        const dx = t.x - cx, dy = t.y - cy, dz = t.z - cz;
        ctx.cam[3] = Math.atan2(dx, -dz);
        ctx.cam[4] = Math.atan2(dy, Math.hypot(dx, dz));
        return t;
      },
      snapSync(imgDataUrl) {
        const evalRes = evaluateSubjects(verifier.subjects);
        if (imgDataUrl) {
          return new Promise(res => {
            const im = new Image();
            im.onload = () => {
              const { imgRaw, imgPinned } = renderPolaroidPair(im, evalRes.primary);
              res(gradeShot(evalRes, imgRaw, imgPinned));
            };
            im.src = imgDataUrl;
          });
        }
        const { imgRaw, imgPinned } = renderPolaroidPair(ctx.canvas, evalRes.primary);
        return gradeShot(evalRes, imgRaw, imgPinned);
      },
      openJournal,
      evaluateNow: () => evaluateSubjects(verifier.subjects),
      verifier,
    },
  };
}
