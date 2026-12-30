// Meadow Lens — Pixel-Honest Wildlife Photography Safari.
// Core guarantees:
//   1. Viewfinder-to-Shutter Parity: clicking scores the exact locked subject, framing, breath, crouch & lighting shown.
//   2. Real 3D Blossom Probes matching flowers.wgsl near-eye ducking + 2 species/cell + telephoto deep-ray probe.
//   3. 4x MSAA depth occlusion + wing-slab pixel presence test + 11–19s perches + simulation-time spook flights.
//   4. Wildlife-First Economy with apples-to-apples upgrades & repeat-species payout consistency.
import { DEG } from '../../src/core/math.js';
import { WORLD, ROCKS, SUN_DIR } from '../../src/core/world.js';
import { N_FAUNA, BEACON_START, BEACON_END } from './verifier.js';

const FILM_SIZE = 12;
const FOCAL_MIN = 28, FOCAL_MAX = 180;
const focalToFov = mm => 2 * Math.atan(14 / mm);
const SAVE_KEY = 'meadow-lens-save-v2';

const ALL_SPECIES = [
  'Monarch', 'Blue Morpho', 'Swallowtail', 'Peacock', 'Brimstone', 'Small White',
  'Azure Dragonfly', 'Emerald Dragonfly', 'Crimson Dragonfly',
  'Fork-tailed Kite', 'Barn Swallow', 'Bumblebee', 'Hoverfly',
  'Poppy', 'Cornflower', 'Ox-Eye Daisy', 'Buttercup', 'Foxglove', 'Moon-Bell',
  'Ancient Meadow Oak',
];

// 3 full distinct sets across 6 slots -> ZERO repeated assignments between Roll 1, Roll 2, and Roll 3!
const ASSIGNMENT_SLOTS = [
  [
    { id: 'stealth', title: 'Stealth Perch', desc: 'Crouch (C) within 4 m of a perched butterfly (Natural)',
      check: s => s.score > 0 && !s.uvOn && s.crouch && s.primary && s.primary.kind === 'butterfly' && s.perched && s.primary.dist <= 4.0 && !s.primary.isDistant },
    { id: 'steady', title: 'Steady Masterpiece', desc: 'Earn S or S+ on a creature while holding Breath (RMB / B)',
      check: s => s.score > 0 && s.steadyBreath && (s.grade === 'S' || s.grade === 'S+') },
    { id: 'macro', title: 'Intimate Macro', desc: 'Macro Fill (115px+) on any living butterfly',
      check: s => s.score > 0 && s.primary && s.primary.kind === 'butterfly' && s.primary.isMacro },
  ],
  [
    { id: 'morpho', title: 'Electric Morpho', desc: 'Portrait or Macro of a Blue Morpho (68px+)',
      check: s => s.score > 0 && s.primary && s.primary.name === 'Blue Morpho' && s.primary.px >= 68 },
    { id: 'swallowtail', title: 'Royal Swallowtail', desc: 'Portrait or Macro of a Swallowtail (68px+)',
      check: s => s.score > 0 && s.primary && s.primary.name === 'Swallowtail' && s.primary.px >= 68 },
    { id: 'peacock', title: 'Painted Wings', desc: 'Portrait or Macro of a Peacock or Monarch (68px+)',
      check: s => s.score > 0 && s.primary && (s.primary.name === 'Peacock' || s.primary.name === 'Monarch') && s.primary.px >= 68 },
  ],
  [
    { id: 'uv_bloom', title: 'Ultraviolet Bloom', desc: 'Wildflower or Moon-Bell close-up with UV Lens (F, 70px+)',
      check: s => s.score > 0 && s.uvOn && s.primary && (s.primary.kind === 'flower' || s.primary.kind === 'moonbell') && s.primary.px >= 70 },
    { id: 'uv_wing', title: 'Ultraviolet Wings', desc: 'UV-reactive butterfly portrait with UV Lens (F, 72px+)',
      check: s => s.score > 0 && s.uvOn && s.primary && s.primary.kind === 'butterfly' && s.primary.uvReactive && s.primary.px >= 72 },
    { id: 'foxglove_uv', title: 'Foxglove & UV', desc: 'Close-up Foxglove or Poppy with UV Lens (F, 75px+)',
      check: s => s.score > 0 && s.uvOn && s.primary && (s.primary.name === 'Foxglove' || s.primary.name === 'Poppy') && s.primary.px >= 75 },
  ],
  [
    { id: 'night', title: 'Nocturne Lantern', desc: 'Glowing Moon-Bell or UV butterfly at Night (N, 70px+)',
      check: s => s.score > 0 && s.isNight && s.primary && s.primary.px >= 70 && (s.primary.kind === 'moonbell' || (s.primary.kind === 'butterfly' && s.uvOn)) },
    { id: 'midnight', title: 'Midnight Mood', desc: 'Moonlit Sky or glowing Night portrait (N, 220+ pts)',
      check: s => s.score > 0 && s.photoPts >= 220 && s.isNight },
    { id: 'night_wing', title: 'Moth-Hour Butterfly', desc: 'Butterfly photographed at Night with UV Lens (N + F)',
      check: s => s.score > 0 && s.isNight && s.uvOn && s.primary && s.primary.kind === 'butterfly' && !s.primary.isDistant },
  ],
  [
    { id: 'sky', title: 'Winged Hunter', desc: 'Clear shot of Dragonfly, Barn Swallow, or Fork-tailed Kite (32px+)',
      check: s => s.score > 0 && s.primary && (s.primary.kind === 'dragonfly' || s.primary.kind === 'swallow' || s.primary.kind === 'kite') && s.primary.px >= 32 },
    { id: 'motion', title: 'Wings in Motion', desc: 'Flying butterfly, bee, or dragonfly mid-air (55px+)',
      check: s => s.score > 0 && s.primary && ((s.primary.kind === 'butterfly' && !s.perched) || s.primary.kind === 'dragonfly' || s.primary.kind === 'bee') && s.primary.px >= 55 },
    { id: 'pollinator', title: 'Meadow Pollinator', desc: 'Brimstone, Small White, Bumblebee, or Hoverfly portrait (65px+)',
      check: s => s.score > 0 && s.primary && (s.primary.kind === 'bee' || s.primary.name === 'Brimstone' || s.primary.name === 'Small White') && s.primary.px >= 65 },
  ],
  [
    { id: 'gold', title: 'Golden Silhouette', desc: 'Backlit creature or Ancient Oak facing afternoon Sun (☀, Natural)',
      check: s => s.score > 0 && s.photoPts >= 400 && s.backlight && !s.isNight && !s.uvOn && s.primary && s.primary.kind !== 'flower' && s.primary.kind !== 'moonbell' && s.primary.px >= 40 },
    { id: 'oak', title: 'Ancient Meadow Oak', desc: 'Sunlit portrait of the Ancient Oak (170px+, Day)',
      check: s => s.score > 0 && !s.isNight && s.primary && s.primary.id === 'oak' && s.primary.px >= 170 },
    { id: 'thirds', title: 'Rule of Thirds', desc: 'Creature portrait framed on a Rule-of-Thirds point (700+ pts)',
      check: s => s.score > 0 && s.photoPts >= 700 && s.primary && s.primary.kind !== 'flower' && s.primary.kind !== 'moonbell' && s.primary.kind !== 'landmark' && s.primary.compThird && (s.primary.isMacro || s.primary.isPortrait) },
  ],
];

function pickAssignments(rollIdx) {
  return ASSIGNMENT_SLOTS.map(slot => slot[rollIdx % slot.length]);
}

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
  let crouch = false, focusing = false, breath = 1.0, pingTimer = 0, pingCount = 0;
  let uvOn = false, nightOn = false, helpOpen = false;
  let shutterCd = 0, polaroidTimer = 0, focusAfterShot = false, toastTimer = 0, toastPrio = 0, spookMsgTimer = 0;
  let lastLockId = null, liveStickyId = null, manualTargetId = null, manualTargetTimer = 0;
  let lastHudEval = null, lastHudState = null, journalTimer = 0, saveBtnTimer = 0, lightboxOpen = false;
  function snapshotHudState() {
    return {
      focusing: focusing && breath > 0.04,
      crouch,
      uvOn,
      nightVal: ctx.nightVal(),
      focal,
      camPitch: ctx.cam[4],
    };
  }
  let lastCompassT = -1, lastCompassHtml = '', lastDistTxt = '';
  const prevPerched = new Uint8Array(40);
  let vigCacheW = 0, vigCacheH = 0, vigCacheA = -1, vigGrad = null;
  let moveSpeed = 0;

  // Per-roll state
  let rollCounter = 0;
  let countedAgain = false;
  let activeAssignments = pickAssignments(0);
  let shots = [], totalScore = 0, bestRollShot = 0, selectedShotIdx = -1;
  const doneMap = new Set();
  const seenSpecies = new Set();
  const bestById = new Map();          // id -> best intrinsic photoPts
  const bestGradeById = new Map();     // id -> highest grade rank achieved (never drops on upgrade!)
  const firstIndBySpecies = new Map(); // speciesKey -> id of first individual scored (for consistent x0.70 upgrade payout!)

  // Stealth alert & simulation-time spook state for the 40 butterflies (immune to breath slow-mo teleport!)
  const alertLvl = new Float32Array(40);
  const spookStart = new Float64Array(40);
  spookStart.fill(-100);
  let maxAlert = 0, alertTarget = null;

  // Flower-level crouch (0.95m), standing (1.52m) + smooth crouch pitch auto-compensation!
  let altOffset = 1.48, targetAlt = 1.48;
  let crouchCompDist = 0, crouchCompTimer = 0;
  const keys = new Uint8Array(12);
  let dragging = false, dragMoved = false, downMX = 0, downMY = 0, lastMX = 0, lastMY = 0;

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
    const fullHtml = activeAssignments.map(a => {
      const done = doneMap.has(a.id);
      return `<li class="${done ? 'done' : ''}"><span class="adot">${done ? '✓' : ''}</span><span><b>${a.title}</b><br><span class="adesc">${a.desc}</span></span></li>`;
    }).join('');
    $('alistFull').innerHTML = fullHtml;
    $('jAlist').innerHTML = fullHtml;
    $('acnt').textContent = `${doneMap.size}/${activeAssignments.length}`;
    $('jAss').textContent = `${doneMap.size} / ${activeAssignments.length}`;

    const next = activeAssignments.find(a => !doneMap.has(a.id));
    $('aNext').innerHTML = next
      ? `<b>${next.title}</b> — <span>${next.desc}</span>`
      : `<b style="color:#8ae09c">All 6 Assignments Complete!</b> — <span>Chase S+ wildlife portraits</span>`;
    const chips = $('aChips');
    if (chips) {
      chips.innerHTML = activeAssignments.map(a => {
        const done = doneMap.has(a.id);
        return `<span class="achip${done ? ' done' : ''}" title="${a.desc}">${done ? '✓' : '○'} ${a.title}</span>`;
      }).join('');
    }
  }
  renderAssignments();

  function showToast(txt, warn = false, prio = 1) {
    if (toastTimer > 0 && prio < toastPrio) return;
    const el = $('toast');
    el.textContent = txt;
    el.classList.remove('warn', 'show');
    if (warn) el.classList.add('warn');
    el.classList.add('show');
    toastTimer = prio >= 3 ? 3.4 : warn ? 2.2 : 2.1;
    toastPrio = prio;
  }
  function clearToast() {
    const el = $('toast');
    el.classList.remove('show', 'warn');
    toastTimer = 0; toastPrio = 0;
  }

  let lastNightLabel = '';
  function updatePills() {
    $('pUv').textContent = uvOn ? 'F·UV ON' : 'F·UV';
    $('pUv').className = uvOn ? 'pill uv' : 'pill';
    const nv = ctx.nightVal();
    const nLbl = nv >= 0.55 ? 'N·NIGHT' : (nightOn && nv > 0.02) ? 'N·DUSK…' : (!nightOn && nv > 0.02) ? 'N·DAWN…' : 'N·DAY';
    if (nLbl !== lastNightLabel) {
      lastNightLabel = nLbl;
      $('pNight').textContent = nLbl;
      $('pNight').className = nv >= 0.55 ? 'pill on' : 'pill';
    }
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
    pingTimer = 5.0;
    pingCount++;
    foley.ping();
    if (pingCount === 1) {
      showToast('Compass: Gold ● Perched · Blue ● Morpho · Cyan ◆ Moon-Bell · Larger = Closer', false, 1);
    } else {
      let perchedNear = 0;
      for (let i = 0; i < 40; i++) {
        const b = verifier.subjects[i];
        if (b.state >= 1.0 && Math.hypot(b.x - ctx.cam[0], b.z - ctx.cam[2]) < 48) perchedNear++;
      }
      showToast(`Sense Ping — ${perchedNear} perched ${perchedNear === 1 ? 'butterfly' : 'butterflies'} nearby`, false, 1);
    }
  }

  function computeRankInfo() {
    if (!shots.length) return { label: '—', detail: 'Take exposures to earn an Expedition Rank' };
    const sp = seenSpecies.size, as = doneMap.size, sc = totalScore;
    if (as >= 6 && sp >= 8 && sc >= 8200) {
      return { label: 'S+ MASTER NATURALIST', detail: `Earned with ${as}/6 assignments · ${sp} species · ${sc.toLocaleString()} pts` };
    }
    if (as >= 5 && sp >= 6 && sc >= 5800) {
      return { label: 'S FIELD PHOTOGRAPHER', detail: `Rank S (${as}/6 tasks, ${sp} species, ${sc.toLocaleString()} pts) · Next S+: 6/6 tasks, 8+ species, 8,200+ pts` };
    }
    if (as >= 3 && sp >= 4 && sc >= 4000) {
      return { label: 'A WILDLIFE SCOUT', detail: `Rank A (${as}/6 tasks, ${sp} species, ${sc.toLocaleString()} pts) · Next S: 5+ tasks, 6+ species, 5,800+ pts` };
    }
    if (sp >= 2 && sc >= 1800) {
      return { label: 'B MEADOW EXPLORER', detail: `Rank B (${sp} species, ${sc.toLocaleString()} pts) · Next A: 3+ tasks, 4+ species, 4,000+ pts` };
    }
    return { label: 'C APPRENTICE', detail: `Rank C (${as}/6 tasks, ${sp} species) · Next B: 2+ species & 1,800+ pts` };
  }

  function openLightbox(open) {
    lightboxOpen = !!open;
    const lb = $('lightbox');
    if (!lb) return;
    if (lightboxOpen) {
      const s = shots[selectedShotIdx];
      if (!s) { lightboxOpen = false; return; }
      $('lbImg').src = showPins ? s.imgPinned : s.imgRaw;
      $('lbCap').textContent = `#${selectedShotIdx + 1} ${s.title} [${s.grade}] · ${s.metaLine}`;
    }
    lb.classList.toggle('open', lightboxOpen);
  }

  function openJournal(open) {
    if (open && window.BG && window.BG.error) return;
    if (journalTimer) { clearTimeout(journalTimer); journalTimer = 0; }
    if (!open && lightboxOpen) openLightbox(false);
    journalOpen = open;
    $('journal').classList.toggle('open', open);
    if (open) {
      polaroidTimer = 0;
      $('polaroid').classList.remove('show');
      if (document.pointerLockElement) document.exitPointerLock();
      buildContactSheet();
    }
  }

  function positionNearButterfly(seedOffset = 0) {
    // Pick a calm perched butterfly with >= 9s remaining sit time (state >= 10.0) on our 11-19s perch schedule!
    const calm = [], anyPerched = [];
    for (let i = 5; i < 40; i++) {
      const b = verifier.subjects[i];
      const r = Math.hypot(b.x, b.z);
      if (b.state >= 1.0 && r > 9 && r < 56) {
        anyPerched.push(b);
        if (b.state >= 10.0) calm.push(b);
      }
    }
    const pool = calm.length ? calm : anyPerched;
    const target = pool.length ? pool[seedOffset % pool.length] : verifier.subjects[5 + (seedOffset % 30)];
    if (!target) return;
    const ang = Math.atan2(target.z, target.x) + 2.5;
    // Spawn just outside the 4.8m upright scare radius with a clean sightline for an immediate tense stalk!
    const dist = 4.95;
    const cx = target.x + Math.cos(ang) * dist, cz = target.z + Math.sin(ang) * dist;
    const cy = Math.max(ctx.heightAt(cx, cz) + 1.38, target.y + 0.32);
    ctx.cam[0] = cx; ctx.cam[1] = cy; ctx.cam[2] = cz;
    altOffset = targetAlt = cy - ctx.heightAt(cx, cz);
    const dx = target.x - cx, dy = target.y - cy, dz = target.z - cz;
    ctx.cam[3] = Math.atan2(dx, -dz);
    ctx.cam[4] = Math.atan2(dy, Math.hypot(dx, dz));
  }

  function resetRoll() {
    if (journalTimer) { clearTimeout(journalTimer); journalTimer = 0; }
    ctx.captureNext = null;
    snapInFlight = false;
    // Counted with the page's GoatCounter: the first new roll loaded after one that has photos on it
    if (shots.length && !countedAgain && window.gcEvent) { countedAgain = true; window.gcEvent('meadow-lens-again'); }
    rollCounter++;
    activeAssignments = pickAssignments(rollCounter);
    shots = [];
    totalScore = 0;
    bestRollShot = 0;
    selectedShotIdx = -1;
    doneMap.clear();
    seenSpecies.clear();
    bestById.clear();
    bestGradeById.clear();
    firstIndBySpecies.clear();
    alertLvl.fill(0);
    spookStart.fill(-100);
    for (let i = 0; i < 40; i++) { ctx.spookData[i * 4] = -100; ctx.spookData[i * 4 + 3] = 0; }
    ctx.markSpookDirty();
    crouch = false; focusing = false; breath = 1; crouchCompTimer = 0;
    uvOn = false; ctx.setSenseTarget(0); updatePills();
    manualTargetId = null; manualTargetTimer = 0; liveStickyId = null; lastHudEval = null; lastHudState = null;
    prevPerched.fill(0);
    polaroidTimer = 0;
    $('polaroid').classList.remove('show');
    focal = targetFocal = 105;
    ctx.setFov(focalToFov(focal));
    positionNearButterfly(rollCounter);
    renderAssignments();
    updateStats();
    openJournal(false);
    showToast(`Roll #${rollCounter + 1} loaded — fresh assignments active!`, false, 2);
  }

  function buildContactSheet(preserveSelection = false) {
    const rk = computeRankInfo();
    $('jScore').textContent = totalScore.toLocaleString();
    $('jBest').textContent = `${save.bestRoll.toLocaleString()} pts`;
    $('jRank').textContent = rk.label;
    $('jRankSub').textContent = rk.detail;
    $('jTitle').textContent = shots.length >= FILM_SIZE
      ? `Roll #${rollCounter + 1} Complete — Contact Sheet`
      : `Field Journal — Roll #${rollCounter + 1} (${shots.length} / ${FILM_SIZE})`;
    $('jGuide').textContent = `Field Guide: ${save.guide.length} / ${ALL_SPECIES.length} Species`;
    $('jPinBtn').textContent = showPins ? 'Hide Subject Pin' : 'Show Subject Pin';
    const chipsEl = $('jGuideChips');
    if (chipsEl) {
      chipsEl.innerHTML = ALL_SPECIES.map(sp => {
        const got = save.guide.includes(sp);
        return `<span class="gchip${got ? ' got' : ''}">${got ? '✓' : '○'} ${sp}</span>`;
      }).join('');
    }

    if (!preserveSelection || selectedShotIdx < 0 || selectedShotIdx >= shots.length) {
      let bestIdx = -1;
      for (let i = 0; i < shots.length; i++) {
        // Pick highest intrinsic photo quality (`photoPts`) as Best Cover Shot (so an S+ upgrade wins cover!)
        if (bestIdx < 0 || (shots[i].photoPts || shots[i].score) > (shots[bestIdx].photoPts || shots[bestIdx].score)) bestIdx = i;
      }
      selectedShotIdx = bestIdx;
    }

    const grid = $('jGrid');
    grid.innerHTML = '';
    const cards = [];

    const showCover = idx => {
      selectedShotIdx = idx;
      cards.forEach((c, ci) => c.classList.toggle('active', ci === idx));
      const s = shots[idx];
      if (!s) return;
      const im = $('jcImg');
      im.style.display = 'block';
      im.src = showPins ? s.imgPinned : s.imgRaw;
      const sb = $('jSaveBtn');
      if (sb) sb.style.display = 'inline-block';
      $('jcTitle').textContent = `#${idx + 1} ${s.title}  [${s.grade}]`;
      $('jcPts').textContent = s.isUpgrade ? `${s.photoPts} pts (+${s.score})` : `${s.score} pts`;
      $('jcMeta').textContent = s.metaLine;
      $('jcTags').innerHTML = s.tags.map(t => `<span class="ptag ${t.hi ? 'hi' : t.warn ? 'warn' : ''}">${t.label}</span>`).join('');
    };

    shots.forEach((s, i) => {
      const card = document.createElement('div');
      card.className = 'jshot' + (i === selectedShotIdx ? ' active' : '');
      const scLbl = s.isUpgrade ? `${s.grade} · +${s.score}` : `${s.grade} · ${s.score}`;
      card.innerHTML = `<img src="${showPins ? s.imgPinned : s.imgRaw}" alt=""><div class="meta"><span>#${i + 1} ${s.title}</span><span class="sc">${scLbl}</span></div>`;
      card.addEventListener('click', () => showCover(i));
      cards.push(card);
      grid.appendChild(card);
    });

    if (selectedShotIdx >= 0 && shots[selectedShotIdx]) {
      showCover(selectedShotIdx);
    } else {
      const im = $('jcImg');
      im.style.display = 'none';
      im.removeAttribute('src');
      const sb = $('jSaveBtn');
      if (sb) sb.style.display = 'none';
      $('jcTitle').textContent = 'No photographs taken yet';
      $('jcPts').textContent = '';
      $('jcMeta').textContent = '';
      $('jcTags').innerHTML = '';
    }
  }

  // ---- EXACT-SUM WILDLIFE-FIRST SCORE ENGINE ----
  // Living wildlife earns S (800+) & S+ (1,050+); ordinary flowers earn 200-340 (B) so Night+UV flower spam NEVER beats stalking!
  function computeItemizedScore(primary, extras, backlight, isNight, stateSnap = null) {
    const useCrouch = stateSnap ? stateSnap.crouch : crouch;
    const useBreath = stateSnap ? stateSnap.focusing : (focusing && breath > 0.04);
    const useUv = stateSnap ? stateSnap.uvOn : uvOn;
    const items = [];
    const s = primary.ref;
    const isWildlife = primary.kind !== 'flower' && primary.kind !== 'moonbell' && primary.kind !== 'landmark';
    const isLandmark = primary.kind === 'landmark';
    const isMoonBell = primary.kind === 'moonbell';
    const tierMult = (primary.isMacro || primary.isPortrait) ? 1.0 : primary.isMid ? 0.65 : 0.45;
    const baseVal = Math.round(s.basePts * tierMult);
    items.push({ label: `${primary.name} +${baseVal}`, pts: baseVal, hi: isWildlife && s.basePts >= 235 && tierMult === 1 });

    if (isLandmark) {
      if (primary.isMacro) items.push({ label: 'Grand Canopy +120', pts: 120, hi: true });
      else if (primary.isPortrait) items.push({ label: 'Full Oak +75', pts: 75 });
      else items.push({ label: 'Distant Oak +30', pts: 30 });
    } else if (!isWildlife) {
      if (primary.isFullMacro) items.push({ label: `Full Macro +${isMoonBell ? 120 : 90}`, pts: isMoonBell ? 120 : 90, hi: true });
      else if (primary.isMacro) items.push({ label: `Macro Fill +${isMoonBell ? 95 : 65}`, pts: isMoonBell ? 95 : 65, hi: true });
      else if (primary.isPortrait) items.push({ label: `Clean Close-Up +${isMoonBell ? 60 : 40}`, pts: isMoonBell ? 60 : 40 });
      else if (primary.isMid) items.push({ label: 'Mid-Shot +20', pts: 20 });
      else items.push({ label: 'Distant — Move Closer', pts: 0, warn: true });
    } else {
      if (primary.isFullMacro) items.push({ label: 'Frame-Filling Macro +270', pts: 270, hi: true });
      else if (primary.isMacro) items.push({ label: 'Macro Fill +200', pts: 200, hi: true });
      else if (primary.isPortrait) items.push({ label: 'Clean Portrait +120', pts: 120 });
      else if (primary.isMid) items.push({ label: 'Mid-Shot +45', pts: 45 });
      else items.push({ label: 'Distant — Move Closer', pts: 0, warn: true });
    }

    if (primary.clipped) items.push({ label: 'Edge Clipped', pts: 0, warn: true });
    else if (primary.compThird) {
      const cp = !isWildlife ? 55 : primary.isDistant ? 40 : primary.isMid ? 90 : 150;
      items.push({ label: `Rule of Thirds +${cp}`, pts: cp, hi: !primary.isDistant });
    } else if (primary.dc < 0.075) {
      const cp = !isWildlife ? 45 : primary.isDistant ? 30 : primary.isMid ? 80 : 120;
      items.push({ label: `Centered Frame +${cp}`, pts: cp, hi: !primary.isDistant });
    } else if (primary.dc < 0.28) {
      const cp = !isWildlife ? 20 : primary.isDistant ? 20 : 50;
      items.push({ label: `Balanced Frame +${cp}`, pts: cp });
    }

    if (primary.perched) {
      const p = primary.isDistant ? 50 : primary.isMid ? 110 : 200;
      items.push({ label: `Perched +${p}`, pts: p, hi: primary.isMacro || primary.isPortrait });
    } else if (primary.landing) {
      const p = primary.isDistant ? 30 : primary.isMid ? 70 : 120;
      items.push({ label: `Landing +${p}`, pts: p, hi: primary.isMacro || primary.isPortrait });
    } else if (primary.startled) {
      items.push({ label: 'Startled Flight', pts: 0, warn: true });
    }

    // Stealth Crouch rewards ANY clear crouched approach within 4.0m of a perched butterfly (no hidden Mid cutoff!)
    const stealthStalk = primary.kind === 'butterfly' && primary.perched && useCrouch && primary.dist <= 4.0 && !primary.isDistant;
    if (stealthStalk) items.push({ label: 'Stealth Crouch +200', pts: 200, hi: true });

    const steadyBreath = useBreath && !primary.isDistant;
    if (steadyBreath) {
      const bp = !isWildlife ? 40 : primary.isMid ? 60 : 120;
      items.push({ label: `Steady Breath +${bp}`, pts: bp, hi: true });
    }

    if (backlight && !isNight && !primary.isDistant) {
      const gp = isLandmark ? 110 : !isWildlife ? 40 : primary.isMid ? 65 : 140;
      items.push({ label: `Golden Backlight +${gp}`, pts: gp, hi: true });
    }
    if (useUv && primary.uvReactive && (primary.isMacro || primary.isPortrait)) {
      const up = isWildlife ? 150 : 75;
      items.push({ label: `UV Spectrum +${up}`, pts: up, hi: true });
    }
    // Nocturne Glow ONLY for truly bioluminescent Moon-Bells or UV-illuminated butterflies (NOT ordinary night wildflowers!)
    if (isNight && (isMoonBell || (isWildlife && useUv && primary.uvReactive)) && (primary.isMacro || primary.isPortrait)) {
      const np = isMoonBell ? 135 : 190;
      items.push({ label: `Nocturne Glow +${np}`, pts: np, hi: true });
    }

    const coCount = Math.min(2, extras.length);
    if (coCount > 0 && isWildlife && (primary.isMacro || primary.isPortrait)) {
      const cb = coCount * 100;
      items.push({ label: `+${coCount} Co-Subject +${cb}`, pts: cb, hi: true });
    }

    const isNewSp = !seenSpecies.has(primary.speciesKey);
    const newSpPts = (isNewSp && !primary.isDistant) ? (!isWildlife ? 55 : primary.isMid ? 90 : 150) : 0;

    // Intrinsic quality score (WITHOUT one-time New Species bonus!) so retaking the same subject compares apples-to-apples!
    let intrinsicTotal = 0;
    for (const it of items) intrinsicTotal += it.pts;

    // Honest obstruction penalty: clearly blocked behind grass/petals (vis < 0.72) reduces quality transparently!
    const obstructed = !isLandmark && primary.vis < 0.72;
    if (obstructed) {
      intrinsicTotal = Math.round(intrinsicTotal * 0.72);
      items.push({ label: `Partly Hidden (×0.72 = ${intrinsicTotal})`, pts: 0, warn: true });
    }
    if (primary.clipped) {
      intrinsicTotal = Math.round(intrinsicTotal * 0.55);
      const ci = items.find(it => it.label === 'Edge Clipped');
      if (ci) ci.label = `Edge Clipped (×0.55 = ${intrinsicTotal})`;
    }

    const totalWithNew = intrinsicTotal + newSpPts;
    if (newSpPts > 0) {
      items.push({ label: `New Species +${newSpPts}`, pts: newSpPts, hi: true });
    }

    const wellComposed = !primary.clipped && (primary.compThird || primary.dc < 0.14);
    const GRADE_LIST = ['C', 'B', 'A', 'S', 'S+'];
    const scoreToGradeIdx = sc => {
      if (sc >= 1050 && !obstructed && wellComposed) return 4;
      if (sc >= 800 && !obstructed) return 3;
      if (sc >= 560) return 2;
      if (sc >= 320) return 1;
      return 0;
    };

    const prevIntrinsic = bestById.get(primary.id) || 0;
    const isRepeatInd = firstIndBySpecies.has(primary.speciesKey) && firstIndBySpecies.get(primary.speciesKey) !== primary.id;
    let finalScore = totalWithNew;
    let photoPts = totalWithNew;
    let gradeIdx = scoreToGradeIdx(totalWithNew);
    let finalGrade = GRADE_LIST[gradeIdx];
    let finalTags = items;
    let status = 'fresh';
    let upgradeDelta = 0;

    if (prevIntrinsic > 0) {
      if (intrinsicTotal > prevIntrinsic + 15) {
        // Consistent x0.70 scaling when upgrading a repeat-species individual so bad first shots never outpay good ones!
        const rawDelta = intrinsicTotal - prevIntrinsic;
        upgradeDelta = (isRepeatInd ? Math.round(rawDelta * 0.70) : rawDelta) + newSpPts;
        finalScore = upgradeDelta;
        photoPts = isRepeatInd ? Math.round(intrinsicTotal * 0.70) : totalWithNew;
        status = 'upgrade';
        // Never downgrade a letter grade on an Upgrade; grade repeat-species upgrades on discounted photoPts!
        const prevG = bestGradeById.get(primary.id) || 0;
        gradeIdx = Math.max(prevG, scoreToGradeIdx(photoPts));
        finalGrade = GRADE_LIST[gradeIdx];
        const dispNew = isRepeatInd ? intrinsicTotal : totalWithNew;
        finalTags = [
          { label: `Shot Upgrade +${upgradeDelta} (${dispNew} vs ${prevIntrinsic}${isRepeatInd ? ' ×0.70' : ''})`, hi: true },
          ...items,
        ];
      } else {
        finalScore = 0;
        photoPts = 0;
        finalGrade = 'DUP';
        status = 'dup';
        finalTags = [
          { label: `Duplicate Subject (0 pts · Need >${prevIntrinsic} base)`, warn: true },
          { label: 'Beat previous framing/stealth for an Upgrade, or find a new subject' },
        ];
      }
    } else if (!isNewSp) {
      finalScore = Math.round(intrinsicTotal * 0.70);
      photoPts = finalScore;
      gradeIdx = scoreToGradeIdx(finalScore);
      finalGrade = GRADE_LIST[gradeIdx];
      status = 'repeat_sp';
      finalTags = [...items, { label: `Repeat Species (×0.70 = ${finalScore})` }];
    }

    return { intrinsicTotal, photoPts, gradeIdx, finalScore, finalGrade, finalTags, status, upgradeDelta, obstructed, stealthStalk, steadyBreath, isNewSp };
  }

  function vistaInfo(isNight, useUv, backlight, camPitch, nightVal = ctx.nightVal()) {
    const deepNight = nightVal >= 0.85;
    const lookingAtSky = camPitch > 0.18;
    // Letters follow the exact point bands (<320 = C, >=320 = B) so grades never contradict scores!
    if (deepNight && lookingAtSky) return { key: 'vista_sky', title: 'Moonlit Sky', score: 260, grade: 'C', tags: [{ label: 'Moonlit Sky +180', hi: true }, { label: 'Starlit Mood +80', hi: true }] };
    if (deepNight && useUv) return { key: 'vista_uv', title: 'UV Nocturne Vista', score: 260, grade: 'C', tags: [{ label: 'UV Nocturne +180', hi: true }, { label: 'Ultraviolet Mood +80', hi: true }] };
    if (!isNight && backlight) return { key: 'vista_gold', title: 'Golden Meadow Vista', score: 220, grade: 'C', tags: [{ label: 'Meadow Vista +130' }, { label: 'Golden Light +90', hi: true }] };
    return { key: 'vista_day', title: isNight ? 'Nocturne Meadow' : 'Meadow Vista', score: 80, grade: 'C', tags: [{ label: `${isNight ? 'Nocturne Meadow' : 'Meadow Vista'} +80` }, { label: 'Tip: Lock a wildlife or flower subject', warn: true }] };
  }

  // ---- HARDWARE ID-BUFFER SUBJECT EVALUATION (100% VISIBLE PIXELS ONLY!) ----
  function evaluateSubjects(items, liveMode = false, snap = null) {
    const fx = snap ? snap.camFwd[0] : ctx.camFwd[0];
    const fy = snap ? snap.camFwd[1] : ctx.camFwd[1];
    const fz = snap ? snap.camFwd[2] : ctx.camFwd[2];
    const camPitch = snap ? snap.camPitch : ctx.cam[4];
    const useUv = snap ? snap.uvOn : uvOn;
    const sunDot = fx * SUN_DIR[0] + fy * SUN_DIR[1] + fz * SUN_DIR[2];
    const backlight = sunDot > 0.48 && camPitch > -0.22;
    const isNight = (snap ? snap.nightVal : ctx.nightVal()) > 0.55;
    const activeManualId = snap ? snap.manualTargetId : (manualTargetTimer > 0 ? manualTargetId : null);
    const activeStickyId = snap ? snap.stickyId : (liveMode ? liveStickyId : null);
    const candidates = [];

    const vpW = (snap ? snap.vpW : ctx.width) || 1440, vpH = (snap ? snap.vpH : ctx.height) || 900;
    const aspect = vpW / vpH;
    const cropXPad = aspect > 1.6 ? (1 - 1.6 / aspect) * 0.5 : 0;
    const cropYPad = aspect < 1.6 ? (1 - aspect / 1.6) * 0.5 : 0;
    const cwNorm = 1 - cropXPad * 2, chNorm = 1 - cropYPad * 2;

    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (!s || s.visPx <= 0) continue;
      const sx = s.sx, sy = s.sy, px = s.px, dist = s.dist;

      const minVis = s.kind === 'landmark' ? 0.22 : (s.kind === 'flower' || s.kind === 'moonbell') ? 0.42 : 0.34;
      if (s.vis < minVis) continue;

      if (s.kind === 'butterfly' && (dist > 18.0 || px < 34)) continue;
      if (s.kind === 'dragonfly' && (dist > 18.0 || px < 30)) continue;
      if (s.kind === 'swallow' && (dist > 32.0 || px < 30)) continue;
      if (s.kind === 'kite' && (dist > 220.0 || px < 32)) continue;
      if (s.kind === 'bee' && (dist > 8.0 || px < 28)) continue;
      if (s.kind === 'moonbell' && (dist > 11.0 || px < 38)) continue;
      if (s.kind === 'flower' && (dist > 10.5 || px < 40)) continue;
      if (s.kind === 'landmark' && (dist < 14.0 || dist > 95.0 || px < 140)) continue;

      const fxN = (sx - cropXPad) / cwNorm, fyN = (sy - cropYPad) / chNorm;
      const dc = Math.hypot(fxN - 0.5, fyN - 0.5);
      const dThird = Math.min(
        Math.hypot(fxN - 0.333, fyN - 0.333), Math.hypot(fxN - 0.667, fyN - 0.333),
        Math.hypot(fxN - 0.333, fyN - 0.667), Math.hypot(fxN - 0.667, fyN - 0.667)
      );
      const compThird = dThird < 0.095;
      const edgeX = Math.min(fxN, 1 - fxN);
      const edgeY = Math.min(fyN, 1 - fyN);
      const margin = Math.min(edgeX, edgeY);
      const clipped = s.edgeTouch || margin < 0.065;

      const isFlora = s.kind === 'flower' || s.kind === 'moonbell';
      // Drop tiny flybys grazing an extreme corner (both edges!) and un-aimed corner/edge-clipped flowers
      if (edgeX < 0.08 && edgeY < 0.12 && px < 110 && s.id !== activeManualId) continue;
      if (isFlora && (dc > 0.38 || (clipped && s.retW < 3.0)) && s.id !== activeManualId) continue;

      const isFullMacro = s.kind === 'landmark' ? false : isFlora ? px >= 240 : px >= 195;
      const isMacro = s.kind === 'landmark' ? px >= 270 : isFlora ? px >= 160 : px >= 115;
      const isPortrait = !isMacro && (s.kind === 'landmark' ? px >= 185 : isFlora ? px >= 80 : px >= 68);
      const isMid = !isMacro && !isPortrait && (s.kind === 'landmark' ? px >= 140 : isFlora ? px >= 52 : px >= 42);
      const isDistant = !isMacro && !isPortrait && !isMid;

      const perched = s.kind === 'butterfly' && s.state >= 1.25;
      const sitRem = s.kind === 'butterfly' && s.state >= 1.0 ? Math.max(0, s.state - 1.0) : 0;
      const startled = s.kind === 'butterfly' && s.state < -0.1;
      const prevSt = s.prevState ?? 0;
      const landing = s.kind === 'butterfly' && !perched && !startled && s.state > 0.22 && s.state < 1.0 && prevSt < 1.0 && s.state > prevSt;

      // Pixel-true ranking: reticle-weighted visible pixels (retW), living wildlife strongly prioritized over flowers, fresh over DUP 0!
      let kindBoost = 1.0;
      if (!isFlora && s.kind !== 'landmark') {
        kindBoost = isNight ? 14.0 : 28.0;
      } else if (s.kind === 'moonbell') {
        kindBoost = isNight ? 2.4 : (useUv ? 1.2 : 1.0);
      } else if (s.kind === 'landmark') {
        kindBoost = 1.1;
      }
      // Sticky hysteresis only applies while subject remains genuinely near the reticle (prevents edge-hijack on fast swings!)
      const stickyBonus = ((liveMode || snap) && s.id === activeStickyId && s.retW >= 8.0 && dc <= 0.22) ? 1.35 : 1.0;
      const clipRank = clipped ? 0.65 : 1.0;
      // Independent of activeManualId so lockable baseRank ordering stays 100% stable during T-cycling!
      const dupRank = (isFlora && bestById.has(s.id)) ? 0.30 : 1.0;
      const baseRank = (s.retW + 0.08 * Math.sqrt(s.visPx)) * kindBoost * (0.45 + 0.55 * s.vis) * clipRank * dupRank;
      const heroRank = baseRank * stickyBonus;

      candidates.push({
        ref: s.ref, id: s.id, name: s.name, kind: s.kind, speciesKey: s.speciesKey, uvReactive: s.uvReactive,
        sx, sy, px, boxPx: s.boxPx || px, vis: s.vis, dist, dc, dThird, compThird, clipped, retW: s.retW,
        isFullMacro, isMacro, isPortrait, isMid, isDistant,
        perched, sitRem, landing, startled, baseRank, heroRank,
      });
    }

    candidates.sort((a, b) => b.heroRank - a.heroRank);

    // Single shared lockability predicate & stable baseRank order so T cycles through ALL subjects near reticle without ping-pong!
    const canLockTarget = c => c.retW >= 2.0 && c.dc <= 0.32;
    const lockable = candidates.filter(canLockTarget).sort((a, b) => b.baseRank - a.baseRank);

    let primary = candidates[0] || null;
    if (activeManualId) {
      const picked = lockable.find(c => c.id === activeManualId);
      if (picked) {
        primary = picked;
      } else if (!snap) {
        manualTargetId = null;
        manualTargetTimer = 0;
        if (toastPrio <= 1) clearToast();
      }
    }

    if (liveMode) liveStickyId = primary ? primary.id : null;
    const extras = primary
      ? candidates.filter(x => x.id !== primary.id && x.kind !== 'landmark' && x.kind !== 'flower' && x.kind !== 'moonbell' && x.px >= 40 && x.vis >= 0.4)
      : [];
    const est = primary ? computeItemizedScore(primary, extras, backlight, isNight, snap) : null;
    return { primary, extras, candidates: candidates.slice(0, 8), lockable: lockable.slice(0, 8), backlight, isNight, est };
  }

  function cycleTarget() {
    if (!started || journalOpen) return;
    const evalRes = evaluateSubjects(verifier.liveItems, true);
    const pool = evalRes.lockable;
    if (pool.length === 0) {
      showToast('No subjects near the reticle — pan or press R to ping wildlife', false, 1);
      return;
    }
    if (pool.length === 1) {
      showToast('Only one subject near the reticle — pan slightly or zoom out', false, 1);
      return;
    }
    const curId = evalRes.primary ? evalRes.primary.id : null;
    const idx = pool.findIndex(c => c.id === curId);
    const next = pool[(idx + 1) % pool.length];
    manualTargetId = next.id;
    manualTargetTimer = 4.5;
    liveStickyId = next.id;
    lastHudEval = evaluateSubjects(verifier.liveItems, true);
    lastHudState = snapshotHudState();
    if (lastHudEval.primary && lastHudEval.primary.id === next.id) {
      foley.focusBeep();
      showToast(`Target Locked: ${next.name} (${next.dist.toFixed(1)}m)`, false, 1);
    }
  }

  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = 640; rawCanvas.height = 400;
  const rawCtx = rawCanvas.getContext('2d');
  const pinCanvas = document.createElement('canvas');
  pinCanvas.width = 640; pinCanvas.height = 400;
  const pinCtx = pinCanvas.getContext('2d');

  function captureRawFrame(glCanvas) {
    const sw = glCanvas.width, sh = glCanvas.height;
    const targetAspect = 16 / 10;
    let cw = sw, ch = sh, ox = 0, oy = 0;
    if (sw / sh > targetAspect) { cw = sh * targetAspect; ox = (sw - cw) * 0.5; }
    else { ch = sw / targetAspect; oy = (sh - ch) * 0.5; }
    rawCtx.clearRect(0, 0, 640, 400);
    rawCtx.fillStyle = '#090c08';
    rawCtx.fillRect(0, 0, 640, 400);
    rawCtx.drawImage(glCanvas, ox, oy, cw, ch, 0, 0, 640, 400);
    return { imgRaw: rawCanvas.toDataURL('image/jpeg', 0.88), sw, sh, cw, ch, ox, oy };
  }

  function renderPinnedFromRaw(cap, primary) {
    pinCtx.clearRect(0, 0, 640, 400);
    pinCtx.drawImage(rawCanvas, 0, 0);
    if (primary) {
      const { sw, sh, cw, ch, ox, oy } = cap;
      const pxX = ((primary.sx * sw - ox) / cw) * 640;
      const pxY = ((primary.sy * sh - oy) / ch) * 400;
      const rad = Math.max(18, Math.min(130, ((primary.boxPx || primary.px) / 900) * (sh / ch) * 400 * 0.56));
      if (pxX > 8 && pxX < 632 && pxY > 8 && pxY < 392) {
        pinCtx.save();
        pinCtx.strokeStyle = 'rgba(0,0,0,0.58)';
        pinCtx.lineWidth = 4.5;
        pinCtx.beginPath(); pinCtx.arc(pxX, pxY, rad, 0, Math.PI * 2); pinCtx.stroke();
        pinCtx.strokeStyle = primary.perched ? '#ffd966' : primary.kind === 'moonbell' ? '#66f4ff' : '#8ef5a8';
        pinCtx.lineWidth = 2.2;
        pinCtx.setLineDash([7, 4]);
        pinCtx.beginPath(); pinCtx.arc(pxX, pxY, rad, 0, Math.PI * 2); pinCtx.stroke();
        pinCtx.setLineDash([]);
        const lbl = primary.name.toUpperCase();
        pinCtx.font = '700 11px ui-monospace, monospace';
        const tw = pinCtx.measureText(lbl).width + 12;
        const ty = pxY - rad - 8 < 22 ? Math.min(392, pxY + rad + 18) : pxY - rad - 8;
        const tx = Math.max(tw * 0.5 + 6, Math.min(634 - tw * 0.5, pxX));
        pinCtx.fillStyle = 'rgba(10,14,11,0.84)';
        pinCtx.fillRect(tx - tw * 0.5, ty - 14, tw, 17);
        pinCtx.fillStyle = '#fff8e2';
        pinCtx.textAlign = 'center';
        pinCtx.fillText(lbl, tx, ty - 2);
        pinCtx.restore();
      }
    }
    return pinCanvas.toDataURL('image/jpeg', 0.88);
  }

  function renderPolaroidPair(glCanvas, primary) {
    const cap = captureRawFrame(glCanvas);
    return { imgRaw: cap.imgRaw, imgPinned: renderPinnedFromRaw(cap, primary) };
  }

  function gradeShot(evalRes, imgRaw, imgPinned, frozen) {
    const { primary, backlight, isNight, est } = evalRes;
    const useUv = frozen ? frozen.uvOn : uvOn;
    const useCrouch = frozen ? frozen.crouch : crouch;
    const useFocal = frozen ? frozen.focal : focal;
    const usePitch = frozen ? frozen.camPitch : ctx.cam[4];
    let tags = [];
    let score = 0;
    let photoPts = 0;
    let isUpgrade = false;
    let grade = 'C';
    let title = 'Meadow Vista';
    let perched = false;
    let steadyBreath = frozen ? frozen.focusing : (focusing && breath > 0.04);
    let metaLine = `${Math.round(useFocal)}mm · ${useUv ? 'UV Lens' : 'Natural'} · ${isNight ? 'Night' : 'Day'}`;

    if (!primary) {
      const vi = vistaInfo(isNight, useUv, backlight, usePitch, frozen ? frozen.nightVal : ctx.nightVal());
      title = vi.title;
      if (!bestById.has(vi.key)) {
        score = photoPts = vi.score;
        grade = vi.grade;
        tags = vi.tags;
        bestById.set(vi.key, score);
      } else {
        score = photoPts = 0;
        grade = 'DUP';
        tags = [{ label: 'Repeat Vista (0 pts)', warn: true }, { label: 'Lock a butterfly, bird, or bloom for points' }];
      }
    } else {
      title = primary.name;
      perched = primary.perched;
      steadyBreath = est.steadyBreath;
      metaLine = `${Math.round(useFocal)}mm · ${primary.dist.toFixed(1)}m · ${Math.round(primary.px)}px · ${Math.round(primary.vis * 100)}% clear`;
      score = est.finalScore;
      photoPts = est.photoPts;
      isUpgrade = est.status === 'upgrade';
      grade = est.finalGrade;
      tags = est.finalTags;

      if (est.status !== 'dup') {
        bestById.set(primary.id, est.intrinsicTotal);
        bestGradeById.set(primary.id, Math.max(bestGradeById.get(primary.id) || 0, est.gradeIdx));
        if (!firstIndBySpecies.has(primary.speciesKey)) firstIndBySpecies.set(primary.speciesKey, primary.id);
        if (est.isNewSp && !primary.isDistant) {
          seenSpecies.add(primary.speciesKey);
          if (ALL_SPECIES.includes(primary.speciesKey) && !save.guide.includes(primary.speciesKey)) {
            save.guide.push(primary.speciesKey);
          }
        }
      }
    }

    const record = {
      title, score, photoPts, isUpgrade, grade, tags, metaLine, imgRaw, imgPinned,
      primary, perched, crouch: useCrouch, steadyBreath, backlight, isNight, uvOn: useUv, focal: Math.round(useFocal),
    };

    shots.push(record);
    totalScore += score;
    if (photoPts > bestRollShot) bestRollShot = photoPts;
    if (photoPts > save.bestShot) save.bestShot = photoPts;
    if (totalScore > save.bestRoll) save.bestRoll = totalScore;
    if (shots.length === FILM_SIZE) save.rolls++;
    persistSave(save);
    syncTitleBest();
    updateStats();

    // Invalidate cached HUD eval immediately after roll state mutates so next shot never reuses stale pre-shot scores
    lastHudEval = null;
    lastHudState = null;

    if (score > 0) clearToast();

    const newlyDone = [];
    for (const a of activeAssignments) {
      if (!doneMap.has(a.id) && a.check(record)) {
        doneMap.add(a.id);
        newlyDone.push(a);
      }
    }
    if (newlyDone.length > 0) {
      renderAssignments();
      foley.chime(true);
      const names = newlyDone.map(a => a.title).join(' & ');
      showToast(
        newlyDone.length === 1
          ? `Assignment Complete: ${names}! (${doneMap.size}/${activeAssignments.length})`
          : `${newlyDone.length} Assignments Complete: ${names}! (${doneMap.size}/${activeAssignments.length})`,
        false, 3
      );
    } else if (score === 0) {
      showToast('Duplicate (0 pts) — stalk a new subject or improve your framing!', true, 2);
    } else if (grade === 'S+' || grade === 'S') {
      foley.chime(false);
    }

    if (journalOpen) {
      buildContactSheet(true);
    } else {
      $('pImg').src = imgPinned;
      $('pSub').textContent = isUpgrade ? `${title} · ${photoPts} (+${score})` : `${title} · ${score}`;
      const pg = $('pGrade');
      pg.textContent = grade;
      pg.className = grade === 'S+' ? 'pgrade sp' : score === 0 ? 'pgrade dup' : 'pgrade';
      $('pBreak').innerHTML = tags.map(t => `<span class="ptag ${t.hi ? 'hi' : t.warn ? 'warn' : ''}">${t.label}</span>`).join('');
      $('polaroid').classList.add('show');
      polaroidTimer = 1.95;
      focusAfterShot = false;
    }

    if (shots.length >= FILM_SIZE && !journalOpen) {
      if (journalTimer) clearTimeout(journalTimer);
      journalTimer = setTimeout(() => { journalTimer = 0; openJournal(true); }, 1600);
    }
    return record;
  }

  let snapInFlight = false;
  function takePhoto() {
    if (!started || journalOpen || shutterCd > 0 || snapInFlight || verifier.isCaptureBusy()) return;
    if (shots.length >= FILM_SIZE) { openJournal(true); return; }
    shutterCd = 0.42;
    snapInFlight = true;
    foley.shutter();
    const fl = $('flash');
    fl.style.transition = 'none'; fl.style.opacity = '0.45';
    requestAnimationFrame(() => { fl.style.transition = 'opacity 180ms ease-out'; fl.style.opacity = '0'; });

    const shotRoll = rollCounter;
    // Freeze the EXACT subject, grade, score, visibility, and tags displayed by the HUD at the moment of click!
    const hudEval = lastHudEval || evaluateSubjects(verifier.liveItems, true);
    const hudState = lastHudState || snapshotHudState();
    const frozenEval = {
      primary: hudEval.primary ? { ...hudEval.primary } : null,
      extras: hudEval.extras,
      backlight: hudEval.backlight,
      isNight: hudEval.isNight,
      est: hudEval.est ? { ...hudEval.est, finalTags: hudEval.est.finalTags.map(t => ({ ...t })) } : null,
    };
    const frozen = { ...hudState };
    // Synchronized shutter-frame capture: canvas JPEG + capture-frame pin refinement (never changes frozen HUD verdict!)
    ctx.captureNext = (glCanvas) => {
      const cap = captureRawFrame(glCanvas);
      verifier.readCapture().then(exactSubjects => {
        snapInFlight = false;
        if (shotRoll !== rollCounter || (window.BG && window.BG.error)) return;
        let pinTarget = frozenEval.primary;
        if (pinTarget && exactSubjects && exactSubjects.length) {
          const match = exactSubjects.find(s => s && s.id === pinTarget.id && s.visPx > 0);
          if (match) pinTarget = { ...pinTarget, sx: match.sx, sy: match.sy, boxPx: match.boxPx || pinTarget.boxPx };
        }
        const imgPinned = renderPinnedFromRaw(cap, pinTarget);
        gradeShot(frozenEval, cap.imgRaw, imgPinned, frozen);
      }).catch(() => { snapInFlight = false; });
    };
  }

  // ---- CLEAN LEICA-INSPIRED OPTICAL VIEWFINDER OVERLAY ----
  function drawOverlay() {
    const W = vf.clientWidth || window.innerWidth, H = vf.clientHeight || window.innerHeight;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const pw = Math.round(W * dpr), ph = Math.round(H * dpr);
    if (vf.width !== pw || vf.height !== ph) { vf.width = pw; vf.height = ph; vigCacheW = 0; }
    v2.setTransform(dpr, 0, 0, dpr, 0, 0);
    v2.clearRect(0, 0, W, H);
    if (!started || journalOpen) return;

    const evalRes = evaluateSubjects(verifier.liveItems, true);
    lastHudEval = evalRes;
    lastHudState = snapshotHudState();
    const primary = evalRes.primary;
    const zoomFrac = (focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN);

    // Notify clearly when ANY nearby perched butterfly (< 7m) finishes feeding naturally (vs startled!)
    for (let i = 0; i < 40; i++) {
      const b = verifier.subjects[i];
      const nowP = b.state >= 1.0 ? 1 : 0;
      if (prevPerched[i] && !nowP && b.state >= 0 && b.state < 0.9 && spookMsgTimer <= 0) {
        const d = Math.hypot(b.x - ctx.cam[0], b.z - ctx.cam[2]);
        if (d < 7.0) {
          showToast(`${b.name} finished feeding and took flight — follow it or press R!`, false, 1);
        }
      }
      prevPerched[i] = nowP;
    }

    // Cached radial lens vignette (recreated only when size or alpha meaningfully changes!)
    const vigA = Math.round((0.12 + zoomFrac * 0.14 + (focusing ? 0.15 : 0)) * 50) / 50;
    if (vigCacheW !== W || vigCacheH !== H || vigCacheA !== vigA) {
      vigCacheW = W; vigCacheH = H; vigCacheA = vigA;
      vigGrad = v2.createRadialGradient(W * 0.5, H * 0.5, Math.min(W, H) * 0.36, W * 0.5, H * 0.5, Math.hypot(W, H) * 0.56);
      vigGrad.addColorStop(0, 'rgba(0,0,0,0)');
      vigGrad.addColorStop(1, `rgba(4,7,5,${vigA.toFixed(2)})`);
    }
    v2.fillStyle = vigGrad;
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

    // Minimal center spot-metering circle
    const cr = focusing ? 14 : 9;
    v2.strokeStyle = primary ? 'rgba(248,218,125,0.72)' : 'rgba(255,255,255,0.28)';
    v2.lineWidth = 1.1;
    v2.beginPath();
    v2.arc(W * 0.5, H * 0.5, cr, 0, Math.PI * 2);
    v2.stroke();

    // Faint secondary bracket if another T-lockable subject is near the reticle
    const sec = evalRes.lockable.find(c => !primary || c.id !== primary.id);
    if (sec) {
      const sx2 = sec.sx * W, sy2 = sec.sy * H;
      const h2 = Math.max(12, Math.min(48, ((sec.boxPx || sec.px) / 900) * H * 0.55));
      v2.strokeStyle = 'rgba(245,236,210,0.26)';
      v2.lineWidth = 1.1;
      v2.beginPath();
      v2.moveTo(sx2 - h2, sy2 - h2 + 6); v2.lineTo(sx2 - h2, sy2 - h2); v2.lineTo(sx2 - h2 + 6, sy2 - h2);
      v2.moveTo(sx2 + h2 - 6, sy2 + h2); v2.lineTo(sx2 + h2, sy2 + h2); v2.lineTo(sx2 + h2, sy2 + h2 - 6);
      v2.stroke();
    }

    // Draw ONE unambiguous PRIMARY LOCK FRAME (grows cleanly up to 340px on true close-ups, label ALWAYS outside wings!)
    if (primary) {
      const x = primary.sx * W, y = primary.sy * H;
      const box = Math.max(28, Math.min(340, ((primary.boxPx || primary.px) / 900) * H * 1.08));
      const half = box * 0.5;
      const est = evalRes.est;
      const isDup = est && est.status === 'dup';
      const isUp = est && est.status === 'upgrade';
      const isObs = est && est.obstructed;
      const leavingSoon = primary.perched && primary.sitRem > 0 && primary.sitRem < 2.2;
      const col = isDup ? '#c8bca0'
        : primary.clipped ? '#ff8b78'
        : isObs ? '#f0b868'
        : isUp ? '#8ef5a8'
        : leavingSoon ? '#ffad54'
        : primary.isMacro ? '#8ef5a8'
        : primary.perched ? '#ffd866'
        : primary.kind === 'moonbell' ? '#6bf5ff'
        : primary.isDistant ? '#d8b080'
        : '#f4ecd6';

      v2.strokeStyle = col;
      v2.lineWidth = primary.isMacro || primary.isPortrait ? 2.0 : 1.5;
      const b = Math.min(18, half * 0.38);
      v2.beginPath();
      v2.moveTo(x - half, y - half + b); v2.lineTo(x - half, y - half); v2.lineTo(x - half + b, y - half);
      v2.moveTo(x + half - b, y - half); v2.lineTo(x + half, y - half); v2.lineTo(x + half, y - half + b);
      v2.moveTo(x - half, y + half - b); v2.lineTo(x - half, y + half); v2.lineTo(x - half + b, y + half);
      v2.moveTo(x + half - b, y + half); v2.lineTo(x + half, y + half); v2.lineTo(x + half, y + half - b);
      v2.stroke();

      if (leavingSoon) {
        const frac = Math.max(0, Math.min(1, primary.sitRem / 2.2));
        v2.fillStyle = 'rgba(255,165,68,0.88)';
        v2.fillRect(x - half, y + half + 3, box * frac, 2.5);
      }

      const isFlora = primary.kind === 'flower' || primary.kind === 'moonbell';
      const tier = isDup ? 'ON ROLL (0 PTS)'
        : isUp ? `UPGRADE +${est.upgradeDelta}`
        : primary.clipped ? 'EDGE CLIPPED'
        : isObs ? `PARTLY HIDDEN · ${Math.round(primary.vis * 100)}% CLEAR`
        : leavingSoon ? `LEAVING ${Math.ceil(primary.sitRem)}s!`
        : primary.kind === 'landmark' ? (primary.isMacro ? 'CANOPY' : 'OAK')
        : primary.isMacro ? 'MACRO'
        : primary.isPortrait ? (isFlora ? 'CLOSE-UP' : 'PORTRAIT')
        : primary.isMid ? 'MID'
        : 'DISTANT';
      const gradeHint = (!isDup && est) ? ` · ${est.finalGrade}` : '';
      const altHint = evalRes.lockable.length >= 2 ? ' · [T]' : '';
      const tag = `▶ ${primary.name.toUpperCase()} · ${tier}${gradeHint} · ${primary.dist.toFixed(1)}m${altHint}`;
      v2.font = '600 11px ui-monospace, monospace';
      const tw = v2.measureText(tag).width + 12;
      const tx = Math.max(tw * 0.5 + 12, Math.min(W - tw * 0.5 - 12, x));
      // Keep label cleanly OUTSIDE the subject box (above, or below if near top HUD!)
      const aboveY = y - half - 10;
      const belowY = y + half + 22;
      const ty = aboveY >= 96 ? aboveY : (belowY <= H - 62 ? belowY : 102);
      v2.fillStyle = 'rgba(10,14,11,0.82)';
      v2.fillRect(tx - tw * 0.5, ty - 15, tw, 18);
      v2.fillStyle = col;
      v2.textAlign = 'center';
      v2.fillText(tag, tx, ty - 2);
    }

    // Stealth Alert Ring around any nearby perched butterfly getting nervous
    if (alertTarget && maxAlert > 0.12) {
      const VP = ctx.G;
      const acx = VP[0] * alertTarget.x + VP[4] * alertTarget.y + VP[8] * alertTarget.z + VP[12];
      const acy = VP[1] * alertTarget.x + VP[5] * alertTarget.y + VP[9] * alertTarget.z + VP[13];
      const acw = VP[3] * alertTarget.x + VP[7] * alertTarget.y + VP[11] * alertTarget.z + VP[15];
      if (acw > 0.15) {
        const asx = (acx / acw) * 0.5 + 0.5, asy = 0.5 - (acy / acw) * 0.5;
        if (asx > 0.05 && asx < 0.95 && asy > 0.05 && asy < 0.95) {
          const ax = asx * W, ay = asy * H, ar = 26;
          v2.beginPath();
          v2.arc(ax, ay, ar, -Math.PI * 0.5, -Math.PI * 0.5 + Math.PI * 2 * maxAlert);
          v2.strokeStyle = maxAlert > 0.65 ? '#ff6454' : '#ffd058';
          v2.lineWidth = 3;
          v2.stroke();
          v2.font = '700 10px ui-monospace, monospace';
          v2.fillStyle = maxAlert > 0.65 ? '#ff8a7d' : '#ffe085';
          v2.textAlign = 'center';
          const alertMsg = maxAlert > 0.65
            ? (crouch ? 'TOO CLOSE — BACK UP!' : 'SPOOKING! CROUCH (C)')
            : (crouch ? 'ALERT — KEEP 1.6m' : 'ALERT — SLOW DOWN');
          v2.fillText(alertMsg, ax, ay + ar + 26);
        }
      }
    }

    if (focusing && primary && primary.perched && lastLockId !== primary.id) {
      lastLockId = primary.id;
      foley.focusBeep();
    } else if (!focusing) {
      lastLockId = null;
    }

    // Qualitative live lock readout in bottom strip (context-aware hints, edge-clip warning, repeat-vista warning!)
    let lockTxt = '';
    let lockCls = '';
    if (primary && evalRes.est) {
      const est = evalRes.est;
      const isAerial = primary.kind === 'kite' || primary.kind === 'swallow';
      const isFlyingInsect = primary.kind === 'dragonfly' || primary.kind === 'bee' || (primary.kind === 'butterfly' && !primary.perched);
      const isFlora = primary.kind === 'flower' || primary.kind === 'moonbell' || primary.kind === 'landmark';
      const atMaxZoom = focal >= FOCAL_MAX - 5;
      let hint = est.finalGrade;
      if (est.status === 'dup') hint = 'DUP (0 PTS)';
      else if (est.status === 'upgrade') hint = `UPGRADE +${est.upgradeDelta} (${est.finalGrade})`;
      else if (primary.clipped) hint = `${est.finalGrade} · CENTER TO AVOID CLIP`;
      else if (est.obstructed) hint = `${est.finalGrade} · PARTLY HIDDEN (${Math.round(primary.vis * 100)}% CLEAR)`;
      else if (primary.isDistant) {
        hint = (isAerial && !atMaxZoom) ? `${est.finalGrade} · ZOOM IN` : `${est.finalGrade} · MOVE CLOSER`;
      } else if (primary.isMid) {
        if (isAerial) hint = atMaxZoom ? `${est.finalGrade} · WAIT FOR CLOSER PASS` : `${est.finalGrade} · ZOOM IN`;
        else if (isFlyingInsect) hint = atMaxZoom ? `${est.finalGrade} · TRACK CLOSER` : `${est.finalGrade} · ZOOM OR TRACK CLOSER`;
        else if (isFlora) hint = `${est.finalGrade} · CLOSER FOR MACRO`;
        else hint = crouch ? `${est.finalGrade} · CREEP CLOSER FOR S` : `${est.finalGrade} · CROUCH CLOSER FOR S`;
      } else {
        const tl = primary.kind === 'landmark' ? 'CANOPY' : primary.isMacro ? 'MACRO' : isFlora ? 'CLOSE-UP' : 'PORTRAIT';
        hint = `${est.finalGrade} · ${tl}${est.status === 'repeat_sp' ? ' (×0.7)' : ''}`;
      }
      lockTxt = `${primary.name.toUpperCase()}${primary.perched ? ' ★' : ''}${evalRes.backlight && !evalRes.isNight ? ' ☀' : ''} · ${hint}`;
      lockCls = (est.status === 'dup' || primary.clipped || est.obstructed) ? 'warn' : (primary.isMacro || primary.isPortrait || est.status === 'upgrade') ? 'ok' : '';
    } else {
      const vi = vistaInfo(evalRes.isNight, uvOn, evalRes.backlight, ctx.cam[4], lastHudState.nightVal);
      if (bestById.has(vi.key)) {
        lockTxt = 'REPEAT VISTA (0 PTS) — LOCK A SUBJECT';
        lockCls = 'warn';
      } else {
        lockTxt = `${vi.title.toUpperCase()}${evalRes.backlight && !evalRes.isNight ? ' ☀' : ''} · READY`;
        lockCls = '';
      }
    }
    const lEl = $('lockState');
    lEl.textContent = lockTxt;
    lEl.className = lockCls;

    // Throttle compass DOM rebuild to ~10 Hz (and only write when changed) to cut per-frame GC allocations!
    const nowMs = performance.now();
    if (nowMs - lastCompassT >= 95) {
      lastCompassT = nowMs;
      const yawDeg = ((ctx.cam[3] / DEG) % 360 + 360) % 360;
      const rel = deg => { let d = deg - yawDeg; while (d > 180) d -= 360; while (d < -180) d += 360; return d; };
      const dirs = [['N', 0], ['E', 90], ['S', 180], ['W', 270]];
      let ch = '';
      for (const [lbl, deg] of dirs) {
        const d = rel(deg);
        if (Math.abs(d) > 85) continue;
        const pct = 50 + (d / 85) * 47;
        ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;transform:translateX(-50%);opacity:.82">${lbl}</span>`;
      }
      const sd = rel(SUN_AZ_DEG);
      if (Math.abs(sd) <= 85) {
        const pct = 50 + (sd / 85) * 47;
        ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;transform:translate(-50%,-50%);padding:1px 4px;border-radius:99px;background:${evalRes.isNight ? 'rgba(130,175,255,.22)' : 'rgba(255,148,54,.24)'};color:${evalRes.isNight ? '#b8d8ff' : '#ff9b42'};font-size:11px;line-height:1">${evalRes.isNight ? '☾' : '☀'}</span>`;
      }
      let nearestPerched = 999, nearVertHint = '', nearDirHint = '';
      for (let i = 0; i < 40; i++) {
        const b = verifier.subjects[i];
        const isP = b.state >= 1.0;
        if (!isP && pingTimer <= 0) continue;
        const dx = b.x - ctx.cam[0], dz = b.z - ctx.cam[2], dist = Math.hypot(dx, dz);
        const ang = (Math.atan2(dx, -dz) / DEG + 360) % 360;
        const d = rel(ang);
        const alreadyOnRoll = bestById.has(b.id);
        const isNeededSp = !seenSpecies.has(b.speciesKey);
        if (isP && !alreadyOnRoll && dist < nearestPerched) {
          nearestPerched = dist;
          nearVertHint = '';
          nearDirHint = Math.abs(d) < 22 ? ' ↑' : d < 0 ? ' ←' : ' →';
          if (dist < 6.0 && Math.abs(d) < 48) {
            const dy = b.y - ctx.cam[1];
            const pitchTo = Math.atan2(dy, Math.max(0.2, dist));
            const dp = pitchTo - ctx.cam[4];
            if (dp > 0.22) nearVertHint = ' · LOOK UP ▲';
            else if (dp < -0.22) nearVertHint = ' · LOOK DOWN ▼';
          }
        }
        const maxR = pingTimer > 0 ? 48 : 24;
        if (dist > maxR || Math.abs(d) > 85) continue;
        const pct = 50 + (d / 85) * 47;
        const nearF = Math.max(0, 1 - dist / maxR);
        // Perched Blue Morphos keep electric blue fill with a gold halo so they're ALWAYS recognizable!
        const isMorpho = b.sp === 1;
        const col = isMorpho ? '#58a6ff' : isP ? '#ffd866' : '#e6dcc2';
        const sz = Math.round((isP ? 4.5 : 3.2) + nearF * (isP ? 4.5 : 2.8));
        const op = alreadyOnRoll ? '0.26' : (0.42 + nearF * 0.58).toFixed(2);
        const ring = (!alreadyOnRoll && isP && isMorpho) ? ';box-shadow:0 0 0 1.8px #ffd866'
          : (!alreadyOnRoll && isP && isNeededSp) ? ';box-shadow:0 0 0 1.5px #fff' : '';
        ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;width:${sz}px;height:${sz}px;opacity:${op};border-radius:50%;background:${col}${ring};transform:translate(-50%,-50%)"></span>`;
      }
      if (pingTimer > 0 || evalRes.isNight) {
        for (let i = BEACON_START; i <= BEACON_END; i++) {
          const m = verifier.subjects[i];
          if (m.state < 0.5) continue;
          const dx = m.x - ctx.cam[0], dz = m.z - ctx.cam[2], dist = Math.hypot(dx, dz);
          if (dist > 55) continue;
          const ang = (Math.atan2(dx, -dz) / DEG + 360) % 360;
          const d = rel(ang);
          if (Math.abs(d) > 85) continue;
          const pct = 50 + (d / 85) * 47;
          const nearF = Math.max(0, 1 - dist / 55);
          const sz = Math.round(4 + nearF * 3.5);
          ch += `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;width:${sz}px;height:${sz}px;opacity:${(0.45 + nearF * 0.55).toFixed(2)};background:#4ef3ff;transform:translate(-50%,-50%) rotate(45deg)"></span>`;
        }
      }
      if (ch !== lastCompassHtml) { lastCompassHtml = ch; $('compass').innerHTML = ch; }
      const dTxt = pingTimer > 0
        ? '<span style="color:#ffd866">●</span> Perched · <span style="color:#58a6ff">●</span> Morpho · <span style="color:#4ef3ff">◆</span> Moon-Bell'
        : (nearestPerched < 60 ? `Nearest perched ${nearestPerched.toFixed(0)}m${nearDirHint}${nearVertHint}` : '');
      if (dTxt !== lastDistTxt) { lastDistTxt = dTxt; const ndEl = $('compassDist'); if (ndEl) ndEl.innerHTML = dTxt; }
    }
  }

  // ---- STEALTH & MOVEMENT SIMULATION TICK ----
  function tick(dt) {
    if (shutterCd > 0) shutterCd -= dt;
    if (pingTimer > 0) pingTimer -= dt;
    if (spookMsgTimer > 0) spookMsgTimer -= dt;
    if (manualTargetTimer > 0) { manualTargetTimer -= dt; if (manualTargetTimer <= 0) manualTargetId = null; }
    if (toastTimer > 0) {
      toastTimer -= dt;
      if (toastTimer <= 0) { $('toast').classList.remove('show', 'warn'); toastPrio = 0; }
    }
    if (polaroidTimer > 0) {
      polaroidTimer -= dt;
      // Dismiss Polaroid snappily ONLY on a NEW Focus Breath press after the shot, or when jogging away!
      if (polaroidTimer <= 0 || (focusAfterShot && focusing) || (polaroidTimer < 1.1 && moveSpeed > 2.2)) {
        polaroidTimer = 0;
        $('polaroid').classList.remove('show');
      }
    }

    updatePills();
    focal += (targetFocal - focal) * (1 - Math.exp(-dt * 12));
    ctx.setFov(focalToFov(focal));

    const wantFocus = started && !journalOpen && focusing && breath > 0.04;
    if (wantFocus) {
      breath = Math.max(0, breath - dt / 3.2);
      ctx.timeScale = 0.22;
    } else {
      breath = Math.min(1, breath + dt / 6.0);
      ctx.timeScale = 1.0;
      if (breath <= 0.04) focusing = false;
    }

    $('focalLbl').textContent = `${Math.round(focal)}mm`;
    $('zfill').style.width = `${(((focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN)) * 100).toFixed(1)}%`;
    $('bfill').style.width = `${(breath * 100).toFixed(1)}%`;
    $('bfill').style.background = breath < 0.25 ? '#ff9d5c' : '#79e0c3';
    $('stanceLbl').textContent = altOffset > 3.2 ? `AIR ${altOffset.toFixed(0)}m` : crouch ? 'CROUCH' : 'STAND';
    $('hud').classList.toggle('focusing', wantFocus);

    // Only gently drift camera on title screen — NEVER drift framing while inspecting the Contact Sheet!
    if (!started) { ctx.cam[3] += dt * 0.03; return; }
    if (journalOpen) return;

    const lookScale = Math.tan(ctx.fovY * 0.5) / Math.tan(50 * DEG * 0.5);
    const arrowSpeed = 1.35 * lookScale;
    if (keys[9]) ctx.cam[3] -= arrowSpeed * dt;
    if (keys[10]) ctx.cam[3] += arrowSpeed * dt;
    if (keys[7]) { crouchCompTimer = 0; ctx.cam[4] = Math.min(1.35, ctx.cam[4] + arrowSpeed * 0.8 * dt); }
    if (keys[8]) { crouchCompTimer = 0; ctx.cam[4] = Math.max(-1.25, ctx.cam[4] - arrowSpeed * 0.8 * dt); }

    const cy = Math.cos(ctx.cam[3]), sy = Math.sin(ctx.cam[3]);
    const fwd = keys[0] - keys[1], str = keys[3] - keys[2];
    let dx = sy * fwd + cy * str, dz = -cy * fwd + sy * str;
    const len = Math.hypot(dx, dz);
    const sprinting = keys[6] === 1 && !crouch;
    const baseSpd = crouch ? 3.5 : sprinting ? 10.0 : 5.2;
    const spd = len > 1e-4 ? baseSpd / len : 0;
    const k = 1 - Math.exp(-dt * 9);
    ctx.cam[5] += (dx * spd - ctx.cam[5]) * k;
    ctx.cam[7] += (dz * spd - ctx.cam[7]) * k;
    ctx.cam[0] += ctx.cam[5] * dt;
    ctx.cam[2] += ctx.cam[7] * dt;
    moveSpeed = Math.hypot(ctx.cam[5], ctx.cam[7]);

    if (keys[4]) targetAlt = Math.min(26, targetAlt + dt * 5.5);
    if (keys[5]) targetAlt = Math.max(0.55, targetAlt - dt * 5.5);
    const goalAlt = keys[4] || keys[5] ? targetAlt : (crouch ? 0.95 : Math.max(1.52, targetAlt));
    if (crouch && !keys[4]) targetAlt = 0.95;
    const prevAlt = altOffset;
    altOffset += (goalAlt - altOffset) * (1 - Math.exp(-dt * 8));
    if (crouchCompTimer > 0) {
      crouchCompTimer -= dt;
      const dAlt = altOffset - prevAlt;
      if (Math.abs(dAlt) > 1e-5 && crouchCompDist > 0.8) {
        ctx.cam[4] = Math.max(-1.25, Math.min(1.35, ctx.cam[4] - dAlt / Math.max(2.2, crouchCompDist)));
      }
    }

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

    const zoomSway = Math.max(0, (focal - 55) / 125);
    const swayAmp = (wantFocus ? 0.0008 : crouch ? 0.0032 : 0.011) * (1 + zoomSway * 1.5);
    const gy = ctx.heightAt(x, z);
    ctx.cam[1] = gy + altOffset + Math.sin(ctx.time * 1.8) * swayAmp;
    if (!wantFocus && zoomSway > 0.2) {
      ctx.cam[3] += Math.cos(ctx.time * 1.35) * swayAmp * 0.022 * dt * 60;
      ctx.cam[4] += Math.sin(ctx.time * 1.75) * swayAmp * 0.016 * dt * 60;
    }

    // ---- REAL WILDLIFE STEALTH & SPOOKING (simulation-time spook window -> ZERO breath-hold teleport!) ----
    maxAlert = 0; alertTarget = null;
    const dangerR = sprinting ? 7.8 : crouch ? 1.55 : 4.8;
    let spookChanged = false;
    for (let i = 0; i < 40; i++) {
      if (ctx.spookData[i * 4 + 3] > 0.5) {
        if (ctx.time - spookStart[i] >= 9.0) {
          ctx.spookData[i * 4 + 3] = 0;
          spookStart[i] = -100;
          spookChanged = true;
        }
        continue;
      }
      const b = verifier.subjects[i];
      if (b.state < 0.45) { alertLvl[i] = Math.max(0, alertLvl[i] - dt * 1.2); continue; }
      const d = Math.hypot(b.x - x, b.y - ctx.cam[1], b.z - z);
      if (d < dangerR && (moveSpeed > 0.45 || d < dangerR * 0.72)) {
        const rate = (1 - d / dangerR) * (sprinting ? 2.8 : crouch ? 0.85 : 1.75) * (0.50 + moveSpeed * 0.25);
        alertLvl[i] = Math.min(1, alertLvl[i] + rate * dt);
        if (alertLvl[i] >= 1.0) {
          alertLvl[i] = 0;
          spookStart[i] = ctx.time;
          const fx = b.x - x, fz = b.z - z, fl = Math.max(0.01, Math.hypot(fx, fz));
          ctx.spookData[i * 4] = ctx.time;
          ctx.spookData[i * 4 + 1] = fx / fl;
          ctx.spookData[i * 4 + 2] = fz / fl;
          ctx.spookData[i * 4 + 3] = 1.0;
          spookChanged = true;
          foley.flutter();
          if (spookMsgTimer <= 0) {
            spookMsgTimer = 3.5;
            if (crouch) {
              showToast(`Spooked ${b.name}! Too close (< 1.5m) even crouched — back up (S) and keep 1.6–3.5m.`, true, 2);
            } else {
              const cause = sprinting ? 'Sprinting scared it'
                : moveSpeed > 0.35 ? 'Walking upright within 4.8m scared it'
                : 'Standing upright within 4.8m scared it';
              showToast(`Spooked ${b.name}! ${cause} — crouch (C) and keep 1.6–3.5m.`, true, 2);
            }
          }
        }
      } else {
        alertLvl[i] = Math.max(0, alertLvl[i] - dt * 0.75);
      }
      if (alertLvl[i] > maxAlert) { maxAlert = alertLvl[i]; alertTarget = b; }
    }
    if (spookChanged) ctx.markSpookDirty();
  }

  // ---- INPUTS ----
  addEventListener('keydown', e => {
    if (window.BG && window.BG.error) return;
    // Always keep M mute synced with src/audio.js (even with modifiers or on the title screen)!
    if (e.code === 'KeyM' && !e.repeat) { foley.setMuted(!foley.isMuted()); updatePills(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (!started) {
      if ((e.code === 'Space' || e.code === 'Enter') && !e.repeat) { e.preventDefault(); startGame(); }
      return;
    }
    // While Contact Sheet is open, Esc closes Lightbox first, then Journal!
    if (journalOpen) {
      if (e.code === 'Escape') {
        if (lightboxOpen) openLightbox(false);
        else openJournal(false);
      } else if (e.code === 'KeyG' && !e.repeat) {
        openJournal(false);
      }
      return;
    }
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
      case 'KeyC':
        if (!e.repeat) {
          crouch = !crouch;
          if (!crouch && targetAlt < 1.45) targetAlt = 1.52;
          const p = lastHudEval && lastHudEval.primary;
          if (p && p.dist < 14) { crouchCompDist = p.dist; crouchCompTimer = 0.55; }
        }
        break;
      case 'KeyF': case 'KeyV': if (!e.repeat) toggleUV(); break;
      case 'KeyN': if (!e.repeat) toggleNight(); break;
      case 'KeyR': if (!e.repeat) triggerPing(); break;
      case 'KeyT': if (!e.repeat) cycleTarget(); break;
      case 'KeyG': case 'Tab': if (!e.repeat) { e.preventDefault(); openJournal(true); } break;
      case 'KeyB': if (!e.repeat && breath > 0.08) { if (!focusing) focusAfterShot = true; focusing = true; } break;
      case 'Digit1': setFocal(28); break;
      case 'Digit2': setFocal(50); break;
      case 'Digit3': setFocal(105); break;
      case 'Digit4': setFocal(180); break;
      case 'BracketLeft': case 'Minus': case 'KeyZ': setFocal(targetFocal * 0.8); break;
      case 'BracketRight': case 'Equal': case 'KeyX': setFocal(targetFocal * 1.25); break;
      case 'KeyL':
        if (!e.repeat) {
          if (document.pointerLockElement === ctx.canvas) document.exitPointerLock();
          else Promise.resolve(ctx.canvas.requestPointerLock && ctx.canvas.requestPointerLock()).catch(() => {});
        }
        break;
      case 'Space': case 'Enter':
        e.preventDefault();
        if (!e.repeat) takePhoto();
        break;
      case 'Escape': if (helpOpen) { helpOpen = false; $('helpPop').classList.remove('open'); } break;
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
    // Smooth trackpad & mouse-wheel zoom proportional to deltaY
    const d = Math.max(-120, Math.min(120, e.deltaY));
    setFocal(targetFocal * Math.pow(1.0016, -d));
  }, { passive: false });

  ctx.canvas.addEventListener('contextmenu', e => e.preventDefault());
  ctx.canvas.addEventListener('mousedown', e => {
    if (!started || journalOpen) return;
    if (e.button === 2) { if (breath > 0.08) { if (!focusing) focusAfterShot = true; focusing = true; } return; }
    if (e.button === 0) {
      if (document.pointerLockElement === ctx.canvas) takePhoto();
      else { dragging = true; dragMoved = false; downMX = lastMX = e.clientX; downMY = lastMY = e.clientY; }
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
      crouchCompTimer = 0;
      ctx.cam[3] += e.movementX * sens;
      ctx.cam[4] = Math.max(-1.25, Math.min(1.35, ctx.cam[4] - e.movementY * sens));
    } else if (dragging) {
      crouchCompTimer = 0;
      const dx = e.clientX - lastMX, dy = e.clientY - lastMY;
      // Compare total displacement from mousedown so slow smooth drags NEVER fire the shutter!
      if (Math.hypot(e.clientX - downMX, e.clientY - downMY) > 5) dragMoved = true;
      lastMX = e.clientX; lastMY = e.clientY;
      ctx.cam[3] += dx * sens * 1.65;
      ctx.cam[4] = Math.max(-1.25, Math.min(1.35, ctx.cam[4] - dy * sens * 1.65));
    }
  });

  function startGame() {
    if (started || (window.BG && window.BG.error)) return;
    started = true;
    if (window.gcEvent) window.gcEvent('meadow-lens-play');
    $('o').classList.add('gone');
    $('hud').classList.remove('hidden');
    positionNearButterfly(0);
    focal = targetFocal = 105;
    ctx.setFov(focalToFov(focal));
    $('focalLbl').textContent = '105mm';
    $('zfill').style.width = `${(((focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN)) * 100).toFixed(1)}%`;
  }

  const bindBtn = (id, fn) => $(id).addEventListener('click', e => { fn(); e.currentTarget.blur(); });
  bindBtn('startBtn', startGame);
  bindBtn('pSnap', takePhoto);
  bindBtn('pUv', toggleUV);
  bindBtn('pNight', toggleNight);
  bindBtn('pPing', triggerPing);
  bindBtn('pJour', () => openJournal(true));
  bindBtn('pMute', () => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyM' })));
  bindBtn('pHelp', () => { helpOpen = !helpOpen; $('helpPop').classList.toggle('open', helpOpen); });
  $('jResume').addEventListener('click', () => openJournal(false));
  $('jReset').addEventListener('click', resetRoll);
  $('jPinBtn').addEventListener('click', () => { showPins = !showPins; buildContactSheet(true); });
  $('jcImg').addEventListener('click', () => openLightbox(true));
  $('lightbox').addEventListener('click', () => openLightbox(false));
  $('jSaveBtn').addEventListener('click', () => {
    const s = shots[selectedShotIdx];
    if (!s) return;
    const slug = s.title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    const fname = `meadow-lens-r${rollCounter + 1}-${selectedShotIdx + 1}-${slug}.jpg`;
    const a = document.createElement('a');
    a.href = showPins ? s.imgPinned : s.imgRaw;
    a.download = fname;
    document.body.appendChild(a);
    a.click();
    a.remove();
    const btn = $('jSaveBtn');
    if (saveBtnTimer) clearTimeout(saveBtnTimer);
    btn.textContent = 'Saved ✓';
    saveBtnTimer = setTimeout(() => { btn.textContent = 'Save Photo'; saveBtnTimer = 0; }, 1600);
    showToast(`Saved ${fname}`, false, 2);
  });

  return {
    tick,
    drawOverlay,
    onReady() {
      const b = $('startBtn');
      b.disabled = false;
      b.textContent = 'Begin Field Expedition';
      $('m').textContent = `Ready · 190 living creatures & real blossoming wildflowers across the meadow.`;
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
        const a = Math.atan2(t.z, t.x) + 2.5;
        const cx = t.x + Math.cos(a) * dist, cz = t.z + Math.sin(a) * dist;
        const gy = ctx.heightAt(cx, cz);
        const cy = crouch ? gy + 0.95 : Math.max(gy + 1.52, t.y + altBias);
        ctx.cam[0] = cx; ctx.cam[1] = cy; ctx.cam[2] = cz;
        altOffset = targetAlt = cy - gy;
        const dx = t.x - cx, dy = t.y - cy, dz = t.z - cz;
        ctx.cam[3] = Math.atan2(dx, -dz);
        ctx.cam[4] = Math.atan2(dy, Math.hypot(dx, dz));
        return t;
      },
      snapSync(imgDataUrl) {
        const evalRes = evaluateSubjects(verifier.liveItems, false);
        if (imgDataUrl) {
          return new Promise(res => {
            const im = new Image();
            im.onload = () => {
              const { imgRaw, imgPinned } = renderPolaroidPair(im, evalRes.primary);
              res(gradeShot(evalRes, imgRaw, imgPinned, null));
            };
            im.src = imgDataUrl;
          });
        }
        const { imgRaw, imgPinned } = renderPolaroidPair(ctx.canvas, evalRes.primary);
        return gradeShot(evalRes, imgRaw, imgPinned, null);
      },
      openJournal,
      resetRoll,
      cycleTarget,
      evaluateNow: () => evaluateSubjects(verifier.liveItems, true),
      verifier,
    },
  };
}
