// Meadow Lens — Pixel-Honest Wildlife Photography Safari.
// Core guarantees:
//   1. Viewfinder-to-Shutter Parity: clicking scores the exact locked subject, framing, breath, crouch & lighting shown.
//   2. Real 3D Blossom Probes matching flowers.wgsl near-eye ducking + 2 species/cell + telephoto deep-ray probe.
//   3. 4x MSAA depth occlusion + wing-slab pixel presence test + 11–19s perches + simulation-time spook flights.
//   4. Wildlife-First Economy with apples-to-apples upgrades & repeat-species payout consistency.
import { DEG } from '../../src/core/math.js';
import { WORLD, ROCKS, SUN_DIR } from '../../src/core/world.js';
import { N_FAUNA, BEACON_START, BEACON_END } from './verifier.js';
import { createCameraFoley } from './foley.js';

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
// What a tier is called, the same word on the HUD, on the photograph and in an assignment.
const closeUp = p => p.isMacro || p.isPortrait;
const ASSIGNMENT_SLOTS = [
  [
    { id: 'stealth', title: 'Stealth Perch', desc: 'Crouch (C) within 4 m of a perched butterfly, in natural light',
      check: s => s.counts && !s.uvOn && s.crouch && s.primary && s.primary.kind === 'butterfly' && s.perched && s.primary.dist <= 4.0 && !s.primary.isDistant },
    { id: 'steady', title: 'Steady Masterpiece', desc: 'Grade S or S+ on a creature while holding your breath (Right Click / B)',
      check: s => s.counts && s.steadyBreath && (s.grade === 'S' || s.grade === 'S+') },
    { id: 'macro', title: 'Intimate Macro', desc: 'A living butterfly at Macro: so close that it fills the frame',
      check: s => s.counts && s.primary && s.primary.kind === 'butterfly' && s.primary.isMacro },
  ],
  [
    { id: 'morpho', title: 'Electric Morpho', desc: 'Portrait (or closer) of a Blue Morpho',
      check: s => s.counts && s.primary && s.primary.name === 'Blue Morpho' && closeUp(s.primary) },
    { id: 'swallowtail', title: 'Royal Swallowtail', desc: 'Portrait (or closer) of a Swallowtail',
      check: s => s.counts && s.primary && s.primary.name === 'Swallowtail' && closeUp(s.primary) },
    { id: 'peacock', title: 'Painted Wings', desc: 'Portrait (or closer) of a Peacock or a Monarch',
      check: s => s.counts && s.primary && (s.primary.name === 'Peacock' || s.primary.name === 'Monarch') && closeUp(s.primary) },
  ],
  [
    { id: 'uv_bloom', title: 'Ultraviolet Bloom', desc: 'Close-Up (or closer) of a wildflower or Moon-Bell through the UV Lens (F)',
      check: s => s.counts && s.uvOn && s.primary && (s.primary.kind === 'flower' || s.primary.kind === 'moonbell') && closeUp(s.primary) },
    { id: 'uv_wing', title: 'Ultraviolet Wings', desc: 'Portrait (or closer) of a butterfly through the UV Lens (F)',
      check: s => s.counts && s.uvOn && s.primary && s.primary.kind === 'butterfly' && s.primary.uvReactive && closeUp(s.primary) },
    { id: 'foxglove_uv', title: 'Foxglove & UV', desc: 'Close-Up (or closer) of a Foxglove or Poppy through the UV Lens (F)',
      check: s => s.counts && s.uvOn && s.primary && (s.primary.name === 'Foxglove' || s.primary.name === 'Poppy') && closeUp(s.primary) },
  ],
  [
    { id: 'night', title: 'Nocturne Lantern', desc: 'At Night (N): Close-Up of a glowing Moon-Bell, or Portrait of a butterfly through the UV Lens (F)',
      check: s => s.counts && s.isNight && s.primary && closeUp(s.primary) && (s.primary.kind === 'moonbell' || (s.primary.kind === 'butterfly' && s.uvOn)) },
    { id: 'midnight', title: 'Midnight Mood', desc: 'Any photograph at Night (N) worth 220 points: the moonlit sky will do',
      check: s => s.counts && s.photoPts >= 220 && s.isNight },
    { id: 'night_wing', title: 'Moth-Hour Butterfly', desc: 'A butterfly at Night through the UV Lens (N + F), Mid-Shot or closer',
      check: s => s.counts && s.isNight && s.uvOn && s.primary && s.primary.kind === 'butterfly' && !s.primary.isDistant },
  ],
  [
    { id: 'sky', title: 'Winged Hunter', desc: 'A Dragonfly, Barn Swallow or Fork-tailed Kite: any shot the lens can lock',
      check: s => s.counts && s.primary && (s.primary.kind === 'dragonfly' || s.primary.kind === 'swallow' || s.primary.kind === 'kite') },
    { id: 'motion', title: 'Wings in Motion', desc: 'A butterfly, bee or dragonfly on the wing, Mid-Shot or closer',
      check: s => s.counts && s.primary && ((s.primary.kind === 'butterfly' && !s.perched) || s.primary.kind === 'dragonfly' || s.primary.kind === 'bee') && !s.primary.isDistant },
    { id: 'pollinator', title: 'Meadow Pollinator', desc: 'Portrait (or closer) of a Bumblebee, Hoverfly, Brimstone or Small White',
      check: s => s.counts && s.primary && (s.primary.kind === 'bee' || s.primary.name === 'Brimstone' || s.primary.name === 'Small White') && closeUp(s.primary) },
  ],
  [
    { id: 'gold', title: 'Golden Silhouette', desc: 'A creature or the Ancient Oak against the afternoon sun (☀ in the readout), natural light, 400 points',
      check: s => s.counts && s.photoPts >= 400 && s.backlight && !s.isNight && !s.uvOn && s.primary && s.primary.kind !== 'flower' && s.primary.kind !== 'moonbell' && !s.primary.isDistant },
    { id: 'oak', title: 'Ancient Meadow Oak', desc: 'The whole Ancient Oak by day: Full Oak or Grand Canopy',
      check: s => s.counts && !s.isNight && s.primary && s.primary.id === 'oak' && closeUp(s.primary) },
    { id: 'thirds', title: 'Rule of Thirds', desc: 'Portrait (or closer) of a creature on a Rule-of-Thirds point, 700 points',
      check: s => s.counts && s.photoPts >= 700 && s.primary && s.primary.kind !== 'flower' && s.primary.kind !== 'moonbell' && s.primary.kind !== 'landmark' && s.primary.compThird && closeUp(s.primary) },
  ],
];

// The oak's three tiers, by the same names everywhere.
const oakTier = p => p.isMacro ? 'Grand Canopy' : p.isPortrait ? 'Full Oak' : 'Distant Oak';
// The name of the tier of a photograph: what the HUD, the card and an assignment call it.
function tierName(p) {
  if (p.kind === 'landmark') return oakTier(p);
  const flora = p.kind === 'flower' || p.kind === 'moonbell';
  return p.isFullMacro ? 'Full Macro' : p.isMacro ? 'Macro' : p.isPortrait ? (flora ? 'Close-Up' : 'Portrait') : p.isMid ? 'Mid-Shot' : 'Distant';
}
// Another individual of a species already on the roll pays less each time: exploring beats farming one kind.
const repeatMult = n => n <= 0 ? 1 : n === 1 ? 0.7 : n === 2 ? 0.5 : 0.35;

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
  // What the picture shows, not what the key says: the UV lens takes 0.4 s to turn in, and a shot in between is a natural one.
  const uvLive = () => ctx.senseVal() > 0.8;
  let shutterCd = 0, polaroidTimer = 0, focusAfterShot = false, toastTimer = 0, toastPrio = 0, spookMsgTimer = 0;
  let lastLockId = null, liveStickyId = null, manualTargetId = null, manualTargetTimer = 0;
  let lastHudEval = null, lastHudState = null, journalTimer = 0, saveBtnTimer = 0, lightboxOpen = false;
  function snapshotHudState() {
    return {
      focusing: focusing && breath > 0.04,
      crouch: lowCrouch(),
      uvOn: uvLive(),
      nightVal: ctx.nightVal(),
      focal,
      camPitch: ctx.cam[4],
    };
  }
  let lastCompassT = -1, lastCompassHtml = '', lastDistTxt = '';
  const prevPerched = new Uint8Array(40);
  let vigCacheW = 0, vigCacheH = 0, vigCacheA = -1, vigGrad = null;
  let moveSpeed = 0;
  ctx.setFov(focalToFov(focal));       // (the title is seen through the lens it starts with: no jump at the first frame)

  // Per-roll state
  let rollCounter = 0;
  let countedAgain = false;
  let activeAssignments = pickAssignments(0);
  let shots = [], totalScore = 0, bestRollShot = 0, selectedShotIdx = -1;
  const doneMap = new Set();
  const seenSpecies = new Set();
  const bestById = new Map();          // id -> best intrinsic photoPts
  const bestGradeById = new Map();     // id -> highest grade rank achieved (never drops on upgrade!)
  const paidSpecies = new Set();       // species that have had their New Species bonus (a Distant shot counts the species, and leaves the bonus)
  const multById = new Map();          // id -> what this individual pays (1, 0.7, 0.5, 0.35: fixed when it is first photographed)
  const closeBySpecies = new Map();    // speciesKey -> how many individuals of it are on the roll
  const held = new Map();              // id -> [size, when, visible share, when]: a tier holds for a moment, it does not flicker with the wingbeat
  let armTime = 0;                     // the lens reads nothing older than this (a new roll, a new place)
  let lastMiss = null;                 // what was near the reticle and could not be locked, and why

  // Stealth alert & simulation-time spook state for the 40 butterflies (immune to breath slow-mo teleport!)
  const alertLvl = new Float32Array(40);
  const spookStart = new Float64Array(40);
  spookStart.fill(-100);
  let maxAlert = 0, alertTarget = null;

  // Eye height: a stance (crouched 0.95 m, standing 1.52 m) plus a trim of my own (Q up, E down) that stays until the
  // stance changes.  Crouching counts as stealth only when the eye really is low.
  let altOffset = 1.52, trim = 0;
  const stanceH = () => crouch ? 0.95 : 1.52;
  const lowCrouch = () => crouch && altOffset < 1.3;
  // When I crouch or stand with a subject locked, the lens stays on the point it was aimed at.
  const aimPt = new Float64Array(3);
  let aimHold = 0, aimPitch0 = 0, aimId = null, aimGrace = 0, awayId = null, awayT = 0, awaySeen = 0, looks = 0, lookAt = -1;      // (looks: how many new pictures of the live view have been judged; a slow machine has few a second)
  // A hand-held lens is never quite still: about a pixel and a half on the screen whatever the zoom, less crouched,
  // nothing while I hold my breath.  It is laid over the aim each frame and taken off again: it never moves the aim itself.
  let swayYaw = 0, swayPitch = 0, swayGain = 0, swayT = 0;
  let groundY = 0, groundSnap = true, stride = 0, wasFocus = false, lastFocal = 85;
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
    $('pUv').textContent = uvOn ? (uvLive() ? 'F·UV ON' : 'F·UV…') : 'F·UV';
    $('pUv').className = uvOn ? 'pill uv' : 'pill';
    const nv = ctx.nightVal();
    const nLbl = nv >= 0.55 ? 'N·NIGHT' : (nightOn && nv > 0.02) ? 'N·DUSK…' : (!nightOn && nv > 0.02) ? 'N·DAWN…' : 'N·DAY';
    if (nLbl !== lastNightLabel) {
      lastNightLabel = nLbl;
      $('pNight').textContent = nLbl;
      $('pNight').className = nv >= 0.55 ? 'pill on' : 'pill';
    }
    $('pMute').textContent = foley.isMuted() ? 'M·MUTE' : foley.volume() === 1 ? 'M·SOUND' : `M·SOUND ${Math.round(foley.volume() * 100)}%`;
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
  function toggleUV() { uvOn = !uvOn; ctx.setSenseTarget(uvOn ? 1 : 0); foley.lens(uvOn); updatePills(); }
  function toggleNight() { nightOn = !nightOn; ctx.setNightTarget(nightOn ? 1 : 0); foley.dusk(nightOn); updatePills(); }
  // Which way something lies from where I look: ahead, to the left or right, behind.
  function arrowTo(x, z) {
    const yawDeg = ((ctx.cam[3] / DEG) % 360 + 360) % 360;
    let d = (Math.atan2(x - ctx.cam[0], -(z - ctx.cam[2])) / DEG + 360) % 360 - yawDeg;
    while (d > 180) d -= 360; while (d < -180) d += 360;
    return Math.abs(d) < 25 ? '↑' : Math.abs(d) > 150 ? '↓' : d < 0 ? '←' : '→';
  }
  // The nearest of the animals from slot a to b (bees, hoverflies, dragonflies: they never perch, so the compass
  // has no dot for them until I ping).  want: only a species not yet on the roll.
  function nearestOf(a, b, want) {
    let best = null, bd = 1e9;
    for (let i = a; i < b; i++) {
      const o = verifier.subjects[i];
      if (want && seenSpecies.has(o.speciesKey)) continue;
      const d = Math.hypot(o.x - ctx.cam[0], o.z - ctx.cam[2]);
      if (d < bd) { bd = d; best = o; }
    }
    return best ? { o: best, d: bd } : null;
  }
  function triggerPing() {
    pingTimer = 5.0;
    pingCount++;
    foley.ping();
    if (pingCount === 1) {
      showToast('Compass: Gold ● Perched · Blue ● Morpho · Cyan ◆ Moon-Bell · Green ▪ Bees · Teal ▮ Dragonfly · Larger = Closer', false, 1);
    } else {
      let perchedNear = 0;
      for (let i = 0; i < 40; i++) {
        const b = verifier.subjects[i];
        if (b.state >= 1.0 && Math.hypot(b.x - ctx.cam[0], b.z - ctx.cam[2]) < 48) perchedNear++;
      }
      const bee = nearestOf(70, 190, true) || nearestOf(70, 190, false), dr = nearestOf(40, 48, true) || nearestOf(40, 48, false);
      const more = (bee ? ` · ${bee.o.name} ${bee.d.toFixed(0)}m ${arrowTo(bee.o.x, bee.o.z)}` : '') + (dr ? ` · ${dr.o.name} ${dr.d.toFixed(0)}m ${arrowTo(dr.o.x, dr.o.z)}` : '');
      showToast(`Ping — ${perchedNear} perched ${perchedNear === 1 ? 'butterfly' : 'butterflies'} within 48m${more}`, false, 1);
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
    awayId = null; aimId = null;          // (what was about to take the lock, or was held through a crouch, does not wait in the journal)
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
    const cy = Math.max(ctx.heightAt(cx, cz) + 1.52, target.y + 0.32);
    ctx.cam[0] = cx; ctx.cam[1] = cy; ctx.cam[2] = cz;
    altOffset = cy - ctx.heightAt(cx, cz); trim = altOffset - 1.52; groundSnap = true;
    swayYaw = swayPitch = 0; aimHold = 0; aimId = null;
    armTime = ctx.time;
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
    try { foley.newRoll(); } catch (_) { /* silent */ }
    activeAssignments = pickAssignments(rollCounter);
    shots = [];
    totalScore = 0;
    bestRollShot = 0;
    selectedShotIdx = -1;
    doneMap.clear();
    seenSpecies.clear();
    bestById.clear();
    bestGradeById.clear();
    paidSpecies.clear(); multById.clear(); closeBySpecies.clear(); held.clear(); lastMiss = null;
    keys.fill(0); dragging = false; ctx.cam[5] = 0; ctx.cam[7] = 0; moveSpeed = 0; stride = 0;
    pingTimer = 0; shutterCd = 0; spookMsgTimer = 0; clearToast();
    alertLvl.fill(0);
    spookStart.fill(-100);
    for (let i = 0; i < 40; i++) { ctx.spookData[i * 4] = -100; ctx.spookData[i * 4 + 3] = 0; }
    ctx.markSpookDirty();
    crouch = false; focusing = false; breath = 1;
    uvOn = false; ctx.setSenseTarget(0, true); nightOn = false; ctx.setNightTarget(0, true); updatePills();       // every roll begins by day, in natural light (at once: no dusk left over from the last roll)
    manualTargetId = null; manualTargetTimer = 0; liveStickyId = null; lastHudEval = null; lastHudState = null;
    prevPerched.fill(0);
    polaroidTimer = 0;
    $('polaroid').classList.remove('show');
    focal = targetFocal = lastFocal = 105;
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
    const useCrouch = stateSnap ? stateSnap.crouch : lowCrouch();
    const useBreath = stateSnap ? stateSnap.focusing : (focusing && breath > 0.04);
    const useUv = stateSnap ? stateSnap.uvOn : uvLive();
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
      else items.push({ label: primary.kind === 'kite' || primary.kind === 'swallow' ? 'Distant — Zoom In or Wait for a Closer Pass' : 'Distant — Move Closer', pts: 0, warn: true });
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

    const isNewSp = !paidSpecies.has(primary.speciesKey);
    const newSpPts = (isNewSp && !primary.isDistant) ? (!isWildlife ? 55 : primary.isMid ? 90 : 150) : 0;

    // Intrinsic quality score (WITHOUT one-time New Species bonus!) so retaking the same subject compares apples-to-apples!
    let intrinsicTotal = 0;
    for (const it of items) intrinsicTotal += it.pts;

    // Honest obstruction penalty: clearly blocked behind grass/petals (vis < 0.72) reduces quality transparently!
    const obstructed = !isLandmark && primary.vis < 0.72;
    if (obstructed) {
      intrinsicTotal = Math.round(intrinsicTotal * 0.72);
      items.push({ label: `Partly Hidden: ${Math.round(primary.vis * 100)}% visible (×0.72 = ${intrinsicTotal})`, pts: 0, warn: true });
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
    // What this individual pays: all of it for the first of its species, less for each further one (fixed when it is first photographed).
    const mult = multById.has(primary.id) ? multById.get(primary.id) : repeatMult(closeBySpecies.get(primary.speciesKey) || 0);
    const paid = Math.round(intrinsicTotal * mult);
    let finalScore = paid + newSpPts;
    let photoPts = finalScore;
    let gradeIdx = scoreToGradeIdx(photoPts);
    let finalGrade = GRADE_LIST[gradeIdx];
    let finalTags = mult < 1 ? [...items, { label: `Repeat Species (×${mult} = ${paid})` }] : items;
    let status = mult < 1 ? 'repeat_sp' : 'fresh';
    let upgradeDelta = 0;

    if (prevIntrinsic > 0) {
      if (intrinsicTotal > prevIntrinsic + 15) {
        // A better photograph of one already on the roll pays the difference (of what each was paid, rounded alike).
        upgradeDelta = paid - Math.round(prevIntrinsic * mult) + newSpPts;
        finalScore = upgradeDelta;
        status = 'upgrade';
        const prevG = bestGradeById.get(primary.id) || 0;         // (an upgrade never lowers the letter)
        gradeIdx = Math.max(prevG, gradeIdx);
        finalGrade = GRADE_LIST[gradeIdx];
        finalTags = [
          { label: `Shot Upgrade +${upgradeDelta} (${intrinsicTotal} vs ${prevIntrinsic}${mult < 1 ? ' ×' + mult : ''})`, hi: true },
          ...items,
        ];
      } else {
        finalScore = 0;
        photoPts = 0;
        finalGrade = 'DUP';
        status = 'dup';
        finalTags = [
          { label: `Already on the Roll (0 pts · an Upgrade needs ${prevIntrinsic + 16}+, this is ${intrinsicTotal})`, warn: true },
          { label: 'Beat its framing or stealth for an Upgrade, or find a new subject' },
        ];
      }
    }

    return { intrinsicTotal, photoPts, gradeIdx, finalScore, finalGrade, finalTags, status, upgradeDelta, obstructed, stealthStalk, steadyBreath, isNewSp, mult };
  }

  function vistaInfo(isNight, useUv, backlight, camPitch, nightVal = ctx.nightVal()) {
    const deepNight = nightVal >= 0.85;
    const lookingAtSky = camPitch > 0.18;
    // Letters follow the exact point bands (<320 = C, >=320 = B) so grades never contradict scores!
    if (deepNight && lookingAtSky) return { key: 'vista_sky', title: 'Moonlit Sky', score: 260, grade: 'C', tags: [{ label: 'Moonlit Sky +180', hi: true }, { label: 'Starlit Mood +80', hi: true }] };
    if (deepNight && useUv) return { key: 'vista_uv', title: 'UV Nocturne Vista', score: 260, grade: 'C', tags: [{ label: 'UV Nocturne +180', hi: true }, { label: 'Ultraviolet Mood +80', hi: true }] };
    if (!isNight && backlight) return { key: 'vista_gold', title: 'Golden Meadow Vista', score: 220, grade: 'C', tags: [{ label: 'Meadow Vista +130' }, { label: 'Golden Light +90', hi: true }] };
    return { key: isNight ? 'vista_night' : 'vista_day', title: isNight ? 'Nocturne Meadow' : 'Meadow Vista', score: 80, grade: 'C', tags: [{ label: `${isNight ? 'Nocturne Meadow' : 'Meadow Vista'} +80` }, { label: 'Tip: Lock a wildlife or flower subject', warn: true }] };
  }

  // ---- HARDWARE ID-BUFFER SUBJECT EVALUATION (100% VISIBLE PIXELS ONLY!) ----
  function evaluateSubjects(items, liveMode = false, snap = null) {
    const fx = snap ? snap.camFwd[0] : ctx.camFwd[0];
    const fy = snap ? snap.camFwd[1] : ctx.camFwd[1];
    const fz = snap ? snap.camFwd[2] : ctx.camFwd[2];
    const camPitch = snap ? snap.camPitch : ctx.cam[4];
    const useUv = snap ? snap.uvOn : uvLive();
    const sunDot = fx * SUN_DIR[0] + fy * SUN_DIR[1] + fz * SUN_DIR[2];
    const backlight = sunDot > 0.48 && camPitch > -0.22;
    const isNight = (snap ? snap.nightVal : ctx.nightVal()) > 0.55;
    const activeManualId = snap ? snap.manualTargetId : (manualTargetTimer > 0 ? manualTargetId : null);
    const activeStickyId = snap ? snap.stickyId : (liveMode ? liveStickyId : null);
    const candidates = [];
    // The lens reads nothing from before a new roll or a new place (the readback is a frame or two behind).
    if (liveMode && verifier.idTime <= armTime) items = [];
    // What is near the reticle and is no subject, and why: the readout says it instead of calling the frame a vista.
    let miss = null, missW = 2.0;
    const reject = (s2, why) => { if (s2.retW > missW) { missW = s2.retW; miss = { name: s2.name, why }; } };
    const nowS = performance.now() * 0.001;

    const vpW = (snap ? snap.vpW : ctx.width) || 1440, vpH = (snap ? snap.vpH : ctx.height) || 900;
    const aspect = vpW / vpH;
    const cropXPad = aspect > 1.6 ? (1 - 1.6 / aspect) * 0.5 : 0;
    const cropYPad = aspect < 1.6 ? (1 - aspect / 1.6) * 0.5 : 0;
    const cwNorm = 1 - cropXPad * 2, chNorm = 1 - cropYPad * 2;

    for (let i = 0; i < items.length; i++) {
      const s = items[i];
      if (!s || s.visPx <= 0) continue;
      const sx = s.sx, sy = s.sy, dist = s.dist;
      // A tier holds for a moment: the size and the visible share I go by are the largest of the last third of a
      // second (wings beat, a blade of grass sways), so the grade does not flicker, and the shutter gets what I see.
      let px = s.px, vis = s.vis;
      if (liveMode) {
        // (a peak stands for a third of a second from when it was seen, then the size and the share are what they are:
        // a subject that shrinks or comes back is judged anew)
        let h = held.get(s.id);
        if (!h) held.set(s.id, h = [px, nowS, vis, nowS]);
        if (px >= h[0] || nowS - h[1] > 0.33) { h[0] = px; h[1] = nowS; } else px = h[0];
        if (vis >= h[2] || nowS - h[3] > 0.33) { h[2] = vis; h[3] = nowS; } else vis = h[2];
      }

      const minVis = s.kind === 'landmark' ? 0.22 : (s.kind === 'flower' || s.kind === 'moonbell') ? 0.42 : 0.34;
      if (vis < minVis) { reject(s, `mostly hidden (${Math.round(vis * 100)}% visible)`); continue; }

      const maxD = s.kind === 'butterfly' || s.kind === 'dragonfly' ? 18 : s.kind === 'swallow' ? 32 : s.kind === 'bee' ? 8 : s.kind === 'moonbell' ? 11 : s.kind === 'flower' ? 10.5 : s.kind === 'landmark' ? 95 : 1e9;
      const minPx = s.kind === 'butterfly' ? 34 : s.kind === 'dragonfly' || s.kind === 'swallow' ? 30 : s.kind === 'kite' ? 22 : s.kind === 'bee' ? 28 : s.kind === 'moonbell' ? 38 : s.kind === 'flower' ? 40 : 140;
      if (dist > maxD) { reject(s, `too far for the lens (${dist.toFixed(0)}m): within ${maxD}m`); continue; }
      if (px < minPx) { reject(s, s.kind === 'kite' || s.kind === 'swallow' ? 'too small: zoom in, or wait for a closer pass' : 'too small: move closer or zoom in'); continue; }
      if (s.kind === 'landmark' && dist < 14.0) continue;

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
      if (isFlora && (dc > 0.38 || (clipped && s.retW < 3.0)) && s.id !== activeManualId) { if (dc <= 0.38) reject(s, 'cut off by the edge of the frame'); continue; }

      const isFullMacro = s.kind === 'landmark' ? false : isFlora ? px >= 240 : px >= 195;
      const isMacro = s.kind === 'landmark' ? px >= 270 : isFlora ? px >= 160 : px >= 115;
      const isPortrait = !isMacro && (s.kind === 'landmark' ? px >= 170 : isFlora ? px >= 80 : px >= 68);
      const isMid = !isMacro && !isPortrait && (s.kind === 'landmark' ? px >= 140 : isFlora ? px >= 52 : px >= 42);
      const isDistant = !isMacro && !isPortrait && !isMid;

      // Perched: from the moment it has settled until it has left the flower (one rule for the compass, the star, the
      // assignments and the pay; the shader counts the seconds it will stay, from 1 upwards).
      const perched = s.kind === 'butterfly' && s.state >= 1.0;
      const sitRem = perched ? Math.max(0, s.state - 1.0) : 0;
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
      // What is on the roll already stands back, animal or flower: it takes the lock only when I aim at it, or with T.
      const dupRank = bestById.has(s.id) ? 0.30 : 1.0;
      const baseRank = (s.retW + 0.08 * Math.sqrt(s.visPx)) * kindBoost * (0.45 + 0.55 * vis) * clipRank * dupRank;
      const heroRank = baseRank * stickyBonus;

      candidates.push({
        ref: s.ref, id: s.id, name: s.name, kind: s.kind, speciesKey: s.speciesKey, uvReactive: s.uvReactive,
        sx, sy, px, boxPx: s.boxPx || px, vis, dist, dc, dThird, compThird, clipped, retW: s.retW,
        isFullMacro, isMacro, isPortrait, isMid, isDistant,
        perched, sitRem, landing, startled, baseRank, heroRank,
      });
    }

    candidates.sort((a, b) => b.heroRank - a.heroRank);

    // What T steps through: everything near the reticle, from left to right in the picture, so that the order stays
    // the same through a round of presses (it used to follow the pixel count, which changes with every wingbeat).
    const canLockTarget = c => c.retW >= 2.0 && c.dc <= 0.42;       // (as far from the middle as the lens locks by itself)
    const lockAll = candidates.filter(canLockTarget), lockable = lockAll.slice(0, 8);          // (the eight that rank highest: an animal is never left out for the flowers around it)
    if (activeManualId && !lockable.some(c => c.id === activeManualId)) { const m = lockAll.find(c => c.id === activeManualId); if (m) lockable[lockable.length - 1] = m; }
    lockable.sort((a, b) => a.sx - b.sx || (a.id < b.id ? -1 : 1));

    // The lock is taken by what I aim at: the best candidate within the middle of the frame, not one off in a corner.
    let primary = candidates.find(c => c.dc <= 0.42) || null;
    // ... and it is kept: the subject I have stays mine while it is near the reticle, until another sits in the very
    // middle while mine has drifted off (I have aimed at the other), or mine is on the roll and a fresh one is as near.
    const mine = activeStickyId && candidates.find(c => c.id === activeStickyId);
    const fresh = liveMode && verifier.idTime !== lookAt;          // (a look is a new picture from the lens: the same one judged twice is one look)
    if (fresh) { looks++; lookAt = verifier.idTime; }
    if (mine && primary && primary.id !== mine.id && mine.retW >= 2.0 && mine.dc <= 0.34) {
      // I have aimed at the other: it sits in the very middle and mine has drifted off; or it is at least as near the
      // middle as mine and plainly the subject (an animal before a bloom, or three times the weight: a butterfly on the
      // flower I had locked).  One that is on the roll never takes the lock from a fresh one.
      const flora = c => c.kind === 'flower' || c.kind === 'moonbell';
      const plainly = (flora(mine) && !flora(primary) && primary.kind !== 'landmark') || primary.heroRank > 3 * mine.heroRank;
      // An animal in the middle part of the frame takes the lock from a bloom, also one that is on the roll (it can be
      // bettered, and it is what I am looking at), unless the bloom is plainly nearer the middle: I aim at the bloom.
      const creature = flora(mine) && !flora(primary) && primary.kind !== 'landmark' && primary.dc < 0.3 && primary.dc <= mine.dc + 0.12;
      let aimedAway = creature || (!(bestById.has(primary.id) && !bestById.has(mine.id))
        && ((primary.dc < 0.07 && mine.dc > 0.14) || (primary.dc < 0.12 && primary.dc <= mine.dc + 0.02 && plainly)));
      if (liveMode && !fresh) aimedAway = false;
      else if (liveMode) {      // (it has to stay so for a third of a second, look after look without a break: one that flies across does not take the lock)
        if (aimedAway) { if (awayId !== primary.id || awaySeen !== looks - 1) { awayId = primary.id; awayT = nowS; } awaySeen = looks; aimedAway = nowS - awayT > 0.3; } else awayId = null;
      }
      const staleMine = bestById.has(mine.id) && !bestById.has(primary.id) && primary.dc <= mine.dc + 0.05;
      if (!aimedAway && !staleMine) primary = mine;
    }
    // Crouching or standing up, the lens is held on what it had: the lock is its own again as soon as it is seen
    // (the grass hides it for a moment on the way down, and a flower in the middle is not what I went down for).
    if (liveMode && aimId) {
      const had = candidates.find(c => c.id === aimId && c.retW >= 2.0 && c.dc <= 0.42);
      if (had && !(primary && bestById.has(had.id) && !bestById.has(primary.id))) primary = had;       // (not one on the roll before a fresh one)
    }
    if (activeManualId) {       // T: my own choice stands for as long as it stays near the reticle
      const picked = lockable.find(c => c.id === activeManualId);
      if (picked) {
        primary = picked;
        if (!snap) manualTargetTimer = 0.8;
      }
    }

    if (liveMode) liveStickyId = primary ? primary.id : null;
    const extras = primary
      ? candidates.filter(x => x.id !== primary.id && x.kind !== 'landmark' && x.kind !== 'flower' && x.kind !== 'moonbell' && x.px >= 40 && x.vis >= 0.4)
      : [];
    const est = primary ? computeItemizedScore(primary, extras, backlight, isNight, snap) : null;
    if (liveMode) {
      lastMiss = primary ? null : miss;
      if (held.size > 400) for (const [k, h] of held) if (nowS - h[1] > 2) held.delete(k);
    }
    return { primary, extras, candidates: candidates.slice(0, 8), lockable: lockable.slice(0, 8), backlight, isNight, est, miss: primary ? null : miss };
  }

  function cycleTarget() {
    if (!started || journalOpen) return;
    const evalRes = evaluateSubjects(verifier.liveItems, true);
    const pool = evalRes.lockable;
    if (pool.length === 0) {
      showToast('No subjects near the reticle — pan or press R to ping wildlife', false, 1);
      return;
    }
    const curId = evalRes.primary ? evalRes.primary.id : null;
    if (pool.length === 1 && pool[0].id === curId) {
      showToast(evalRes.miss ? `Only the ${pool[0].name} can be locked here — the ${evalRes.miss.name} is ${evalRes.miss.why}` : `Only the ${pool[0].name} is near the reticle — pan or zoom out for more`, false, 1);
      return;
    }
    const idx = pool.findIndex(c => c.id === curId);
    const next = pool[(idx + 1) % pool.length];
    manualTargetId = next.id; aimId = null;
    manualTargetTimer = 0.8;
    liveStickyId = next.id;
    lastHudEval = evaluateSubjects(verifier.liveItems, true);
    lastHudState = snapshotHudState();
    if (lastHudEval.primary && lastHudEval.primary.id === next.id) {
      foley.focusBeep();
      showToast(`Locked: ${next.name} (${next.dist.toFixed(1)}m) — ${pool.length > 1 ? `${(idx + 1) % pool.length + 1} of ${pool.length} here, left to right` : 'the only one here'}`, false, 1);
    }
  }

  // A photograph is kept at 1280 x 800 (it was 640 x 400: the lightbox and a saved file showed every pixel).
  const PW = 1280, PH = 800, PS = PW / 640;
  const rawCanvas = document.createElement('canvas');
  rawCanvas.width = PW; rawCanvas.height = PH;
  const rawCtx = rawCanvas.getContext('2d');
  const pinCanvas = document.createElement('canvas');
  pinCanvas.width = PW; pinCanvas.height = PH;
  const pinCtx = pinCanvas.getContext('2d');

  function captureRawFrame(glCanvas) {
    const sw = glCanvas.width, sh = glCanvas.height;
    const targetAspect = 16 / 10;
    let cw = sw, ch = sh, ox = 0, oy = 0;
    if (sw / sh > targetAspect) { cw = sh * targetAspect; ox = (sw - cw) * 0.5; }
    else { ch = sw / targetAspect; oy = (sh - ch) * 0.5; }
    rawCtx.clearRect(0, 0, PW, PH);
    rawCtx.fillStyle = '#090c08';
    rawCtx.fillRect(0, 0, PW, PH);
    rawCtx.imageSmoothingQuality = 'high';
    rawCtx.drawImage(glCanvas, ox, oy, cw, ch, 0, 0, PW, PH);
    return { imgRaw: rawCanvas.toDataURL('image/jpeg', 0.86), sw, sh, cw, ch, ox, oy };
  }

  function renderPinnedFromRaw(cap, primary) {
    pinCtx.clearRect(0, 0, PW, PH);
    pinCtx.drawImage(rawCanvas, 0, 0);
    if (primary) {
      const { sw, sh, cw, ch, ox, oy } = cap;
      const pxX = ((primary.sx * sw - ox) / cw) * PW;
      const pxY = ((primary.sy * sh - oy) / ch) * PH;
      const rad = Math.max(18 * PS, Math.min(130 * PS, ((primary.boxPx || primary.px) / 900) * (sh / ch) * PH * 0.56));
      if (pxX > 8 && pxX < PW - 8 && pxY > 8 && pxY < PH - 8) {
        pinCtx.save();
        pinCtx.strokeStyle = 'rgba(0,0,0,0.58)';
        pinCtx.lineWidth = 4.5 * PS;
        pinCtx.beginPath(); pinCtx.arc(pxX, pxY, rad, 0, Math.PI * 2); pinCtx.stroke();
        pinCtx.strokeStyle = primary.perched ? '#ffd966' : primary.kind === 'moonbell' ? '#66f4ff' : '#8ef5a8';
        pinCtx.lineWidth = 2.2 * PS;
        pinCtx.setLineDash([7 * PS, 4 * PS]);
        pinCtx.beginPath(); pinCtx.arc(pxX, pxY, rad, 0, Math.PI * 2); pinCtx.stroke();
        pinCtx.setLineDash([]);
        const lbl = primary.name.toUpperCase();
        pinCtx.font = `700 ${11 * PS}px ui-monospace, monospace`;
        const tw = pinCtx.measureText(lbl).width + 12 * PS;
        const ty = pxY - rad - 8 * PS < 22 * PS ? Math.min(PH - 8 * PS, pxY + rad + 18 * PS) : pxY - rad - 8 * PS;
        const tx = Math.max(tw * 0.5 + 6 * PS, Math.min(PW - 6 * PS - tw * 0.5, pxX));
        pinCtx.fillStyle = 'rgba(10,14,11,0.84)';
        pinCtx.fillRect(tx - tw * 0.5, ty - 14 * PS, tw, 17 * PS);
        pinCtx.fillStyle = '#fff8e2';
        pinCtx.textAlign = 'center';
        pinCtx.fillText(lbl, tx, ty - 2 * PS);
        pinCtx.restore();
      }
    }
    return pinCanvas.toDataURL('image/jpeg', 0.86);
  }

  function renderPolaroidPair(glCanvas, primary) {
    const cap = captureRawFrame(glCanvas);
    return { imgRaw: cap.imgRaw, imgPinned: renderPinnedFromRaw(cap, primary) };
  }

  function gradeShot(evalRes, imgRaw, imgPinned, frozen) {
    const { primary, backlight, isNight, est } = evalRes;
    const useUv = frozen ? frozen.uvOn : uvLive();
    const useCrouch = frozen ? frozen.crouch : lowCrouch();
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
        tags = [{ label: 'Scenery Already on the Roll (0 pts)', warn: true }, { label: 'Lock a butterfly, bird, or bloom for points' }];
      }
    } else {
      title = primary.name;
      perched = primary.perched;
      steadyBreath = est.steadyBreath;
      metaLine = `${Math.round(useFocal)}mm · ${primary.dist.toFixed(1)}m · ${tierName(primary)} · ${Math.round(primary.vis * 100)}% visible`;
      score = est.finalScore;
      photoPts = est.photoPts;
      isUpgrade = est.status === 'upgrade';
      grade = est.finalGrade;
      tags = est.finalTags;

      if (est.status !== 'dup') {
        bestById.set(primary.id, est.intrinsicTotal);
        bestGradeById.set(primary.id, Math.max(bestGradeById.get(primary.id) || 0, est.gradeIdx));
        // Every animal and flower the lens could name counts as a species seen, a Distant one too (and is ticked in
        // the Field Guide); the New Species bonus waits for a shot that is closer than Distant.
        if (!multById.has(primary.id)) {      // (its share is fixed now, and it counts for the next one of its species: two shot from afar and then both close do not both pay in full)
          multById.set(primary.id, est.mult);
          closeBySpecies.set(primary.speciesKey, (closeBySpecies.get(primary.speciesKey) || 0) + 1);
        }
        if (!primary.isDistant) paidSpecies.add(primary.speciesKey);
        seenSpecies.add(primary.speciesKey);
        if (ALL_SPECIES.includes(primary.speciesKey) && !save.guide.includes(primary.speciesKey)) save.guide.push(primary.speciesKey);
      }
    }

    const record = {
      title, score, photoPts, isUpgrade, grade, tags, metaLine, imgRaw, imgPinned,
      primary, perched, crouch: useCrouch, steadyBreath, backlight, isNight, uvOn: useUv, focal: Math.round(useFocal),
      counts: score > 0 || !!(primary && est && est.status === 'dup'),        // (for an assignment: a subject that is on the roll already pays nothing, but the photograph is still one of it on the wing, or by night)
    };

    shots.push(record);
    totalScore += score;
    if (photoPts > bestRollShot) bestRollShot = photoPts;
    if (photoPts > save.bestShot) save.bestShot = photoPts;
    if (totalScore > save.bestRoll) save.bestRoll = totalScore;
    if (shots.length === FILM_SIZE) { save.rolls++; try { foley.rewind(); } catch (_) { /* silent */ } }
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
      showToast(primary ? `The ${primary.name} is on the roll already (0 pts) — find a new subject, or beat that photograph` : 'That scenery is on the roll already (0 pts) — lock a butterfly, a bird or a bloom', true, 2);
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
  const TR = new Float64Array(7); let trackId = null;      // the animal the bracket follows: where it was, how fast it goes, when
  function takePhoto() {
    if (!started || journalOpen || shutterCd > 0 || snapInFlight || verifier.isCaptureBusy()) return;
    if (shots.length >= FILM_SIZE) { openJournal(true); return; }
    if (verifier.idTime <= armTime && ctx.time - armTime < 1.2) return;       // (a new roll, a new place: the lens has not read it yet)
    shutterCd = 0.42;
    snapInFlight = true;
    try { foley.shutter(shots.length === FILM_SIZE - 1); } catch (_) { /* a camera without sound still takes the picture */ }      // (the last frame is not wound on: the film runs back once it is on the roll)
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
    const jam = e => {            // whatever goes wrong, the shutter is free again and the frame is not used up
      snapInFlight = false;
      if (e) console.warn(e);
      if (shotRoll === rollCounter && !(window.BG && window.BG.error)) showToast('The shutter jammed: that frame was not exposed. Shoot again.', true, 2);
    };
    // Synchronized shutter-frame capture: canvas JPEG + capture-frame pin refinement (never changes frozen HUD verdict!)
    ctx.captureNext = (glCanvas) => {
      let cap;
      try {
        cap = captureRawFrame(glCanvas);
      } catch (e) {
        verifier.readCapture().catch(() => {});         // (the readback that was asked for is let go of)
        jam(e); return;
      }
      verifier.readCapture().then(exactSubjects => {
        snapInFlight = false;
        if (shotRoll !== rollCounter || (window.BG && window.BG.error)) return;
        const ev = frozenEval;
        let pinTarget = frozenEval.primary;
        if (pinTarget) {
          const match = exactSubjects && exactSubjects.find(s => s && s.id === pinTarget.id && s.visPx > 0);
          if (match) pinTarget = { ...pinTarget, sx: match.sx, sy: match.sy, boxPx: match.boxPx || pinTarget.boxPx };
          else {
            // The subject left the frame between my press and the exposure (a fast pan, a bird): the photograph does
            // not show what the readout promised, so the frame is not used: no pin over empty sky, no other subject
            // scored in its place.
            showToast(`The ${frozenEval.primary.name} left the frame before the shutter closed: that frame is not used. Shoot again.`, true, 2.5);
            return;
          }
        }
        const imgPinned = renderPinnedFromRaw(cap, pinTarget);
        gradeShot(ev, cap.imgRaw, imgPinned, frozen);
      }).catch(jam);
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
      // The pixels the lens read are a frame or two old.  For what flies, the bracket is drawn where the animal is
      // now: its place in the world (a newer reading than the pixels), moved on by its own speed, seen through the
      // camera as it stands this frame.  So the bracket stays on a bird I pan with, and does not trail it.
      let x = primary.sx * W, y = primary.sy * H;
      const o = primary.ref, flies = primary.kind !== 'landmark' && primary.kind !== 'flower' && primary.kind !== 'moonbell' && !primary.perched;
      if (flies && o && o.x !== undefined) {
        if (trackId !== primary.id) { trackId = primary.id; TR[6] = -1; TR[3] = TR[4] = TR[5] = 0; }
        const ts = verifier.sampleTime;
        if (TR[6] < 0) { TR[0] = o.x; TR[1] = o.y; TR[2] = o.z; TR[6] = ts; }
        else if (ts > TR[6] + 1e-4) {
          const k = 1 / (ts - TR[6]);
          TR[3] = (o.x - TR[0]) * k; TR[4] = (o.y - TR[1]) * k; TR[5] = (o.z - TR[2]) * k;
          TR[0] = o.x; TR[1] = o.y; TR[2] = o.z; TR[6] = ts;
        }
        const lag = Math.max(0, Math.min(0.12, ctx.time - TR[6]));
        const wx = o.x + TR[3] * lag, wy = o.y + TR[4] * lag, wz = o.z + TR[5] * lag, VP = ctx.G;
        const cw = VP[3] * wx + VP[7] * wy + VP[11] * wz + VP[15];
        if (cw > 0.05) {
          const nx = ((VP[0] * wx + VP[4] * wy + VP[8] * wz + VP[12]) / cw) * 0.5 + 0.5, ny = 0.5 - ((VP[1] * wx + VP[5] * wy + VP[9] * wz + VP[13]) / cw) * 0.5;
          if (Math.abs(nx - primary.sx) < 0.25 && Math.abs(ny - primary.sy) < 0.25) { x = nx * W; y = ny * H; }
        }
      } else trackId = null;
      const box = Math.max(28, Math.min(340, ((primary.boxPx || primary.px) / 900) * H * 1.08));
      const half = box * 0.5;
      const est = evalRes.est;
      const isDup = est && est.status === 'dup';
      const isUp = est && est.status === 'upgrade';
      const isObs = est && est.obstructed;
      const leavingSoon = primary.perched && primary.sitRem < 3.0;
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
        const frac = Math.max(0, Math.min(1, primary.sitRem / 3.0));
        v2.fillStyle = 'rgba(255,165,68,0.88)';
        v2.fillRect(x - half, y + half + 3, box * frac, 2.5);
      }

      const isFlora = primary.kind === 'flower' || primary.kind === 'moonbell';
      void isFlora;
      const tier = isDup ? 'ON ROLL (0 PTS)'
        : isUp ? `UPGRADE +${est.upgradeDelta}`
        : primary.clipped ? 'EDGE CLIPPED'
        : isObs ? `PARTLY HIDDEN · ${Math.round(primary.vis * 100)}% VISIBLE`
        : tierName(primary).toUpperCase();
      const gradeHint = (!isDup && est) ? ` · ${est.finalGrade}` : '';
      const altHint = evalRes.lockable.length >= 2 ? ' · [T]' : '';
      // (that it is about to fly is said whatever else there is to say)
      const tag = `▶ ${primary.name.toUpperCase()} · ${tier}${gradeHint} · ${primary.dist.toFixed(1)}m${leavingSoon ? ` · LEAVES IN ${Math.max(1, Math.ceil(primary.sitRem))}s` : ''}${altHint}`;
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
            ? (lowCrouch() ? 'TOO CLOSE — BACK UP!' : 'SPOOKING! CROUCH (C)')
            : (lowCrouch() ? 'ALERT — KEEP 1.6m' : 'ALERT — SLOW DOWN');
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
      const isOak = primary.kind === 'landmark', isFlora = primary.kind === 'flower' || primary.kind === 'moonbell';
      const atMaxZoom = focal >= FOCAL_MAX - 5;
      const g = est.finalGrade, tn = tierName(primary).toUpperCase();
      let hint = `${g} · ${tn}`;
      if (est.status === 'dup') hint = 'ON THE ROLL ALREADY (0 PTS)';
      else if (est.status === 'upgrade') hint = `UPGRADE +${est.upgradeDelta} (${g})`;
      else if (primary.clipped) hint = primary.dc < 0.3 && primary.boxPx > 500 ? `${g} · TOO BIG FOR THE FRAME: BACK UP OR ZOOM OUT` : `${g} · CUT BY THE EDGE: AIM AT IT`;
      else if (est.obstructed) hint = `${g} · PARTLY HIDDEN (${Math.round(primary.vis * 100)}% VISIBLE)`;
      else if (isOak) hint = primary.isMacro ? `${g} · ${tn}` : primary.isPortrait ? `${g} · ${tn} · CLOSER FOR THE GRAND CANOPY` : `${g} · ${tn} · CLOSER OR ZOOM IN FOR THE FULL OAK`;
      else if (primary.isDistant || primary.isMid) {
        // what would make it a tier better: zoom while there is zoom left; then wait (a bird) or go closer (the rest)
        const next = primary.isDistant ? 'A MID-SHOT' : isFlora ? 'A CLOSE-UP' : 'A PORTRAIT';
        if (isAerial) hint = atMaxZoom ? `${g} · ${tn} · WAIT FOR A CLOSER PASS` : `${g} · ${tn} · ZOOM IN`;
        else if (isFlyingInsect) hint = atMaxZoom ? `${g} · ${tn} · FOLLOW IT CLOSER` : `${g} · ${tn} · ZOOM IN OR FOLLOW IT`;
        else if (isFlora) hint = `${g} · ${tn} · CLOSER FOR ${next}`;
        else hint = `${g} · ${tn} · ${lowCrouch() ? 'CREEP' : 'CROUCH'} CLOSER FOR ${next}`;
      } else if (est.status === 'repeat_sp') hint = `${g} · ${tn} (REPEAT SPECIES ×${est.mult})`;
      lockTxt = `${primary.name.toUpperCase()}${primary.perched ? ' ★' : ''}${evalRes.backlight && !evalRes.isNight ? ' ☀' : ''} · ${hint}`;
      lockCls = (est.status === 'dup' || primary.clipped || est.obstructed) ? 'warn' : (primary.isMacro || primary.isPortrait || est.status === 'upgrade') ? 'ok' : '';
    } else {
      // Nothing is locked.  Say why, if something is near the reticle; else what a shot of the scenery would be worth.
      const vi = vistaInfo(evalRes.isNight, uvLive(), evalRes.backlight, ctx.cam[4], lastHudState.nightVal);
      const worth = bestById.has(vi.key) ? 'SCENERY ALREADY ON THE ROLL (0 PTS)' : `SCENERY: ${vi.title.toUpperCase()} (${vi.score} PTS)`;
      if (evalRes.miss) {
        lockTxt = `NO LOCK · ${evalRes.miss.name.toUpperCase()}: ${evalRes.miss.why.toUpperCase()}`;
        lockCls = 'warn';
      } else {
        lockTxt = `NO SUBJECT · ${worth}${evalRes.backlight && !evalRes.isNight ? ' ☀' : ''}`;
        lockCls = bestById.has(vi.key) ? 'warn' : '';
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
      let nearestPerched = 999, nearVertHint = '', nearDirHint = '', nearStay = 0, nearCost = 1e9;
      const pace = lowCrouch() ? 3.5 : 5.2;
      for (let i = 0; i < 40; i++) {
        const b = verifier.subjects[i];
        const isP = b.state >= 1.0;
        if (!isP && pingTimer <= 0) continue;
        const dx = b.x - ctx.cam[0], dz = b.z - ctx.cam[2], dist = Math.hypot(dx, dz);
        const ang = (Math.atan2(dx, -dz) / DEG + 360) % 360;
        const d = rel(ang);
        const alreadyOnRoll = bestById.has(b.id);
        const isNeededSp = !seenSpecies.has(b.speciesKey);
        // the nearest worth going to: one that will still be there when I arrive, with a few seconds to frame it
        // (one that will have flown counts as 30 m farther off)
        const stay = isP ? Math.max(0, b.state - 1.0) : 0, cost = dist + (stay < dist / pace + 3 ? 30 : 0);
        if (isP && !alreadyOnRoll && cost < nearCost) {
          nearCost = cost; nearestPerched = dist; nearStay = stay;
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
        const col = isP && stay < 3 ? '#ff9d5c' : isMorpho ? '#58a6ff' : isP ? '#ffd866' : '#e6dcc2';      // (orange: about to fly)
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
      if (pingTimer > 0) {      // a ping also shows what never perches: bees and hoverflies (green), dragonflies (teal)
        for (let i = 40; i < 190; i++) {
          if (i >= 48 && i < 70) continue;
          const m = verifier.subjects[i];
          const dx = m.x - ctx.cam[0], dz = m.z - ctx.cam[2], dist = Math.hypot(dx, dz), maxR = i < 48 ? 60 : 32;
          if (dist > maxR) continue;
          const d = rel((Math.atan2(dx, -dz) / DEG + 360) % 360);
          if (Math.abs(d) > 85) continue;
          const pct = 50 + (d / 85) * 47, nearF = Math.max(0, 1 - dist / maxR), need = !seenSpecies.has(m.speciesKey);
          ch += i < 48
            ? `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;width:3px;height:${Math.round(6 + nearF * 5)}px;opacity:${(0.4 + nearF * 0.6).toFixed(2)};background:#5fe0d0;transform:translate(-50%,-50%)"></span>`
            : `<span style="position:absolute;left:${pct.toFixed(1)}%;top:50%;width:${need ? 4 : 3}px;height:${need ? 4 : 3}px;opacity:${(0.25 + nearF * (need ? 0.75 : 0.4)).toFixed(2)};background:#a6ea6c;transform:translate(-50%,-50%)"></span>`;
        }
      }
      if (ch !== lastCompassHtml) { lastCompassHtml = ch; $('compass').innerHTML = ch; }
      const stayTxt = nearStay < nearestPerched / pace + 3 ? ` · flies in ${Math.max(1, Math.round(nearStay))}s` : ` · stays ${Math.round(nearStay)}s`;
      const dTxt = pingTimer > 0
        ? '<span style="color:#ffd866">●</span> Perched · <span style="color:#58a6ff">●</span> Morpho · <span style="color:#4ef3ff">◆</span> Moon-Bell · <span style="color:#a6ea6c">▪</span> Bees · <span style="color:#5fe0d0">▮</span> Dragonfly'
        : (nearestPerched < 60 ? `Nearest perched ${nearestPerched.toFixed(0)}m${nearDirHint}${stayTxt}${nearVertHint}` : '');
      if (dTxt !== lastDistTxt) { lastDistTxt = dTxt; const ndEl = $('compassDist'); if (ndEl) ndEl.innerHTML = dTxt; }
    }
  }

  // ---- STEALTH & MOVEMENT SIMULATION TICK ----
  function tick(dt) {
    ctx.cam[3] -= swayYaw; ctx.cam[4] -= swayPitch; swayYaw = swayPitch = 0;      // the lens's sway of the last frame comes off the aim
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
    foley.zoom(started && !journalOpen ? Math.log2(focal / lastFocal) / Math.max(dt, 1e-3) : 0);       // the zoom ring's motor, while it turns
    lastFocal = focal;

    const wantFocus = started && !journalOpen && focusing && breath > 0.04;
    if (wantFocus) {
      breath = Math.max(0, breath - dt / 3.2);
      ctx.timeScale = 0.22;
    } else {
      breath = Math.min(1, breath + dt / 6.0);
      // (while I read the journal the meadow all but stands still: no butterfly leaves behind my back)
      ctx.timeScale = journalOpen ? 0.02 : 1.0;
      if (breath <= 0.04) focusing = false;
    }
    if (wantFocus !== wasFocus) { wasFocus = wantFocus; if (started) foley.breath(wantFocus ? 1 : 0); }

    $('focalLbl').textContent = `${Math.round(focal)}mm`;
    $('zfill').style.width = `${(((focal - FOCAL_MIN) / (FOCAL_MAX - FOCAL_MIN)) * 100).toFixed(1)}%`;
    $('bfill').style.width = `${(breath * 100).toFixed(1)}%`;
    $('bfill').style.background = breath < 0.25 ? '#ff9d5c' : '#79e0c3';
    $('stanceLbl').textContent = altOffset > 3.2 ? `AIR ${altOffset.toFixed(0)}m` : lowCrouch() ? 'CROUCH' : crouch ? `CROUCH +${(altOffset - 0.95).toFixed(1)}m` : Math.abs(trim) > 0.08 ? `STAND ${trim > 0 ? '+' : '−'}${Math.abs(trim).toFixed(1)}m` : 'STAND';
    $('hud').classList.toggle('focusing', wantFocus);

    // Only gently drift camera on title screen — NEVER drift framing while inspecting the Contact Sheet!
    if (!started) { ctx.cam[3] += dt * 0.03; return; }
    if (journalOpen) return;

    const lookScale = Math.tan(ctx.fovY * 0.5) / Math.tan(50 * DEG * 0.5);
    const arrowSpeed = 1.35 * lookScale;
    if (keys[9]) { aimHold = 0; aimId = null; ctx.cam[3] -= arrowSpeed * dt; }
    if (keys[10]) { aimHold = 0; aimId = null; ctx.cam[3] += arrowSpeed * dt; }
    if (keys[7]) { aimHold = 0; aimId = null; ctx.cam[4] = Math.min(1.35, ctx.cam[4] + arrowSpeed * 0.8 * dt); }
    if (keys[8]) { aimHold = 0; aimId = null; ctx.cam[4] = Math.max(-1.25, ctx.cam[4] - arrowSpeed * 0.8 * dt); }

    const cy = Math.cos(ctx.cam[3]), sy = Math.sin(ctx.cam[3]);
    const fwd = keys[0] - keys[1], str = keys[3] - keys[2];
    let dx = sy * fwd + cy * str, dz = -cy * fwd + sy * str;
    const len = Math.hypot(dx, dz);
    const sprinting = keys[6] === 1 && !crouch;
    const baseSpd = crouch ? 3.5 : sprinting ? 10.0 : 5.2;
    const spd = len > 1e-4 ? baseSpd / len : 0;
    // I come to a stop sooner than I get going, and each step is taken at the mean of the speed before and after it
    // (so that how far I coast does not depend on the frame rate).
    const k = 1 - Math.exp(-dt * (len > 1e-4 ? 9 : 16));
    const vx0 = ctx.cam[5], vz0 = ctx.cam[7];
    ctx.cam[5] += (dx * spd - ctx.cam[5]) * k;
    ctx.cam[7] += (dz * spd - ctx.cam[7]) * k;
    ctx.cam[0] += (vx0 + ctx.cam[5]) * 0.5 * dt;
    ctx.cam[2] += (vz0 + ctx.cam[7]) * 0.5 * dt;

    // Q lifts the eye and E lowers it, from where the stance puts it; the trim stays until I crouch or stand.
    const air = trim > 1.5 ? 5.5 : 2.4;
    if (keys[4]) trim = Math.min(26 - stanceH(), trim + dt * air);
    if (keys[5]) trim = Math.max(0.55 - stanceH(), trim - dt * air);
    const goalAlt = Math.max(0.55, Math.min(26, stanceH() + trim));
    altOffset += (goalAlt - altOffset) * (1 - Math.exp(-dt * 8));

    let x = ctx.cam[0], z = ctx.cam[2], hit = false;
    const xm = x, zm = z;
    const r = Math.hypot(x, z);
    if (r > WORLD.R - 4) { x *= (WORLD.R - 4) / r; z *= (WORLD.R - 4) / r; hit = true; }
    if (r < WORLD.TRUNK_R + 0.3 && altOffset < 4.5) {
      if (r < 1e-3) { x = WORLD.TRUNK_R + 0.3; z = 0; }
      else { x *= (WORLD.TRUNK_R + 0.3) / r; z *= (WORLD.TRUNK_R + 0.3) / r; }
      hit = true;
    }
    for (let i = 0; i < ROCKS.length; i++) {
      const R = ROCKS[i], rx = x - R[0], rz = z - R[1], d = Math.hypot(rx, rz), minD = R[2] + 0.45;
      if (d < minD && altOffset < R[2] + 0.5) { if (d < 1e-3) x = R[0] + minD; else { const s = minD / d; x = R[0] + rx * s; z = R[1] + rz * s; } hit = true; }
    }
    ctx.cam[0] = x; ctx.cam[2] = z;
    // Against the trunk, a boulder or the meadow's edge I slide along it: the speed into it is taken away, the rest is
    // kept.  (Being put outside it is a change of place, not a speed: coming down into the trunk from above used to
    // throw me out of it at a hundred metres a second.)
    if (hit) {
      const cx = x - xm, cz = z - zm, cl = Math.hypot(cx, cz);
      if (cl > 1e-6) { const vn = (ctx.cam[5] * cx + ctx.cam[7] * cz) / cl; if (vn < 0) { ctx.cam[5] -= vn * cx / cl; ctx.cam[7] -= vn * cz / cl; } }
    }
    moveSpeed = Math.hypot(ctx.cam[5], ctx.cam[7]);

    // The eye rides over the ground's small bumps instead of following each one (and never comes nearer to it than 0.45 m).
    const gy = ctx.heightAt(x, z);
    if (groundSnap) { groundY = gy; groundSnap = false; } else groundY += (gy - groundY) * (1 - Math.exp(-dt * 10));
    const eye = Math.max(groundY + altOffset, gy + 0.45);

    // The hand-held sway: its strength eases from one state to the next, and it is drawn in pixels of the picture,
    // so a long lens does not swing the frame about (it used to move the aim itself, by up to 150 pixels at 180 mm).
    swayT += dt;
    const swayWant = wantFocus ? 0 : (lowCrouch() ? 0.45 : 1) * (moveSpeed > 0.6 ? 1.6 : 1);
    swayGain += (swayWant - swayGain) * (1 - Math.exp(-dt * 3));
    const pxRad = 2 * Math.tan(ctx.fovY * 0.5) / Math.max(ctx.height, 1), amp = 1.5 * pxRad * swayGain;
    swayYaw = (Math.sin(swayT * 0.83) + 0.5 * Math.sin(swayT * 1.37 + 1)) * amp * 0.67;
    swayPitch = (Math.sin(swayT * 0.61 + 2) + 0.5 * Math.sin(swayT * 1.13)) * amp * 0.67;
    ctx.cam[1] = eye + Math.sin(swayT * 1.1) * 0.0025 * swayGain * Math.min(1, 50 / focal);       // (less with a long lens: close to a subject a millimetre is pixels)

    // Crouching or standing with a subject locked: the lens stays on the point it was aimed at while the eye moves.
    if (aimId && (keys[4] || keys[5])) aimId = null;          // (Q and E are my own hand on the height: nothing is held for me)
    if (aimId && Math.abs(goalAlt - altOffset) < 0.004) { aimGrace -= dt; if (aimGrace <= 0) aimId = null; }      // (the lock is held for it until the eye has settled, and a moment more)
    if (aimHold > 0) {
      aimHold -= dt;
      const hd = Math.hypot(aimPt[0] - x, aimPt[2] - z);
      if (keys[4] || keys[5] || hd < 0.5 || Math.abs(goalAlt - altOffset) < 0.004) aimHold = 0;
      else {
        const want = Math.atan2(aimPt[1] - ctx.cam[1], hd);
        ctx.cam[4] = Math.max(-1.25, Math.min(1.35, Math.max(aimPitch0 - 0.3, Math.min(aimPitch0 + 0.3, want))));
      }
    }
    ctx.cam[3] += swayYaw; ctx.cam[4] += swayPitch;

    // Steps through the grass, by the ground I cover.
    if (altOffset < 2.2) {
      stride += moveSpeed * dt;
      const lenS = lowCrouch() ? 0.6 : sprinting ? 1.25 : 0.8;
      if (stride >= lenS) { stride -= lenS; foley.step(lowCrouch(), sprinting); }
      if (moveSpeed < 0.3) stride = Math.min(stride, lenS * 0.6);
    }

    // ---- REAL WILDLIFE STEALTH & SPOOKING (simulation-time spook window -> ZERO breath-hold teleport!) ----
    maxAlert = 0; alertTarget = null;
    const low = lowCrouch(), dangerR = sprinting ? 7.8 : low ? 1.55 : 4.8;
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
        const rate = (1 - d / dangerR) * (sprinting ? 2.8 : low ? 0.85 : 1.75) * (0.50 + moveSpeed * 0.25);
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
            if (low) {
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
    if (e.code === 'KeyM' && !e.repeat) { foley.setMuted(!foley.isMuted()); updatePills(); setTimeout(foley.applyVolume, 0); return; }
    // , and . : softer, louder (the whole page: the camera and the meadow)
    if ((e.code === 'Comma' || e.code === 'Period') && !e.ctrlKey && !e.metaKey && !e.altKey) {
      const v = foley.setVolume(e.code === 'Period' ? 1 : -1);
      updatePills();
      if (started && !journalOpen) showToast(foley.isMuted() ? `Sound is off (M turns it on) · level ${Math.round(v * 100)}%` : `Volume ${Math.round(v * 100)}%`, false, 1);
      return;
    }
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
          if (Math.abs(trim) < 1.5) trim = 0;              // (a small trim belongs to the stance I leave; high in the air it stays)
          foley.rustle(crouch);
          // keep the lens on what it is aimed at: the point at the subject's distance, straight ahead
          // (an animal I am stalking, a few metres off and in the middle, whether the lock is on it or on the bloom
          // beside it: every time, so that C does the same thing every time.  A flower at my feet threw the view into the sky.)
          const stalked = c => c && c.kind !== 'flower' && c.kind !== 'moonbell' && c.kind !== 'landmark' && c.dist < 14 && c.dist >= 2 && c.dc <= 0.3;
          const p = lastHudEval && (stalked(lastHudEval.primary) ? lastHudEval.primary : lastHudEval.candidates.filter(stalked).sort((a, b) => a.dc - b.dc)[0]);
          if (p && moveSpeed < 2.5) {
            const f = ctx.camFwd;
            aimPt[0] = ctx.cam[0] + f[0] * p.dist; aimPt[1] = ctx.cam[1] + f[1] * p.dist; aimPt[2] = ctx.cam[2] + f[2] * p.dist;
            aimHold = 1.2; aimPitch0 = ctx.cam[4]; aimId = p.id; aimGrace = 0.4;
          } else { aimHold = 0; aimId = null; }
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
    // Smooth trackpad & mouse-wheel zoom proportional to deltaY (a wheel that counts in lines or pages gives the same turn as one in pixels)
    const d = Math.max(-120, Math.min(120, e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 120 : 1)));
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
      if (e.movementX || e.movementY) { aimHold = 0; aimId = null; }
      ctx.cam[3] += e.movementX * sens;
      ctx.cam[4] = Math.max(-1.25, Math.min(1.35, ctx.cam[4] - e.movementY * sens));
    } else if (dragging) {
      let dx = e.clientX - lastMX, dy = e.clientY - lastMY;
      lastMX = e.clientX; lastMY = e.clientY;
      // A press that moves no more than 5 pixels is a click: it fires the shutter and does not nudge the aim.
      if (!dragMoved) { if (Math.hypot(e.clientX - downMX, e.clientY - downMY) > 5) { dragMoved = true; dx = e.clientX - downMX; dy = e.clientY - downMY; } else return; }
      aimHold = 0; aimId = null;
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
    btn.textContent = 'Download asked ✓';
    saveBtnTimer = setTimeout(() => { btn.textContent = 'Save Photo'; saveBtnTimer = 0; }, 1600);
    showToast(`Download asked for: ${fname}`, false, 2);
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
      fov: () => ctx.fovY,
      setCrouch(v) { crouch = !!v; trim = 0; },
      foley, shoot: takePhoto, state: () => ({ time: ctx.time, last: shots.length ? { title: shots[shots.length - 1].title, score: shots[shots.length - 1].score, distant: !!(shots[shots.length - 1].primary && shots[shots.length - 1].primary.isDistant) } : null, shots: shots.length, score: totalScore, night: nightOn, uv: uvOn, altOffset, trim, crouch, low: lowCrouch(), swayGain, swayYaw, swayPitch, focal, seen: [...seenSpecies], paid: [...paidSpecies], manualTargetId, sticky: liveStickyId, miss: lastMiss }),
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
        altOffset = cy - gy; trim = altOffset - stanceH(); groundSnap = true; swayYaw = swayPitch = 0; aimHold = 0;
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
