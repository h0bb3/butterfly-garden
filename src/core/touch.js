// Touch controls (phones / tablets): left virtual joystick = fly, drag anywhere else = look,
// right-side buttons = rise / descend, small top buttons = guided flight, senses and night.
// Writes the same state the keyboard does: keys[4]/keys[5] (up/down), keys[6] (boost), JOY = analog strafe/forward.
// Returns a function that lights the buttons of what is on; the engine calls it after every change, also one from a key.
export function setupTouch({ cam, keys, JOY, onActivity, toggleFly, toggleSense, toggleNight, flying, sensing, night }) {
  const css = document.createElement('style');
  css.textContent = `#tc{position:fixed;inset:0;pointer-events:none;user-select:none;-webkit-user-select:none;font:600 13px system-ui,sans-serif;color:#fff}
#tc *{pointer-events:auto;touch-action:none;-webkit-tap-highlight-color:transparent}
#js{position:absolute;left:max(22px,env(safe-area-inset-left));bottom:max(26px,env(safe-area-inset-bottom));width:136px;height:136px;border-radius:50%;background:radial-gradient(circle,#fff1 0,#fff2 70%,#fff4 71%,#0000 73%);border:1.5px solid #fff5}
#kn{position:absolute;left:43px;top:43px;width:50px;height:50px;border-radius:50%;background:radial-gradient(circle at 40% 35%,#fffc,#f3cf7a99);box-shadow:0 0 18px #f3cf7a88;pointer-events:none}
.tb{position:absolute;display:grid;place-items:center;width:62px;height:62px;border-radius:50%;background:#0006;border:1.5px solid #fff5;backdrop-filter:blur(4px);font-size:22px}
.tb.on{background:#f3cf7acc;border-color:#f3cf7a;color:#1d1405}
.ts{width:auto;height:36px;padding:0 14px;border-radius:18px;font-size:13px;top:max(12px,env(safe-area-inset-top))}
canvas{touch-action:none}`;
  document.head.appendChild(css);
  const ui = document.createElement('div');
  ui.id = 'tc';
  ui.innerHTML = '<div id="js"><div id="kn"></div></div>' +
    '<div class="tb" id="bu" style="right:max(24px,env(safe-area-inset-right));bottom:118px">▲</div>' +
    '<div class="tb" id="bd" style="right:max(24px,env(safe-area-inset-right));bottom:max(30px,env(safe-area-inset-bottom))">▼</div>' +
    '<div class="tb ts" id="bf" style="right:max(12px,env(safe-area-inset-right))">Guided flight</div>' +
    '<div class="tb ts on" id="bv" style="right:calc(max(12px,env(safe-area-inset-right)) + 128px)">Senses</div>' +
    '<div class="tb ts" id="bn" style="right:max(12px,env(safe-area-inset-right));top:calc(max(12px,env(safe-area-inset-top)) + 46px)">Night</div>';
  document.body.appendChild(ui);
  const $ = id => document.getElementById(id);
  const js = $('js'), kn = $('kn'), R = 52;

  // joystick
  let jid = -1, jx = 0, jy = 0;
  const jmove = e => {
    let dx = e.clientX - jx, dy = e.clientY - jy;
    const l = Math.sqrt(dx * dx + dy * dy);
    if (l > R) { dx *= R / l; dy *= R / l; }
    kn.style.transform = `translate(${dx}px,${dy}px)`;
    JOY[0] = dx / R; JOY[1] = -dy / R;
    keys[6] = l > R * 1.35 ? 1 : 0;                  // push past the rim to speed up
  };
  js.addEventListener('pointerdown', e => {
    e.preventDefault(); onActivity();
    jid = e.pointerId; try { js.setPointerCapture(jid); } catch (_) {}
    const r = js.getBoundingClientRect(); jx = r.left + r.width / 2; jy = r.top + r.height / 2;
    jmove(e);
  });
  js.addEventListener('pointermove', e => { if (e.pointerId === jid) jmove(e); });
  const jend = e => { if (e.pointerId !== jid) return; jid = -1; JOY[0] = JOY[1] = 0; keys[6] = 0; kn.style.transform = ''; };
  js.addEventListener('pointerup', jend); js.addEventListener('pointercancel', jend);

  // hold buttons: rise / descend
  const hold = (el, k) => {
    el.addEventListener('pointerdown', e => { e.preventDefault(); onActivity(); try { el.setPointerCapture(e.pointerId); } catch (_) {} keys[k] = 1; el.classList.add('on'); });
    const up = () => { keys[k] = 0; el.classList.remove('on'); };
    el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  };
  hold($('bu'), 4); hold($('bd'), 5);
  $('bf').addEventListener('click', toggleFly);
  $('bv').addEventListener('click', toggleSense);
  $('bn').addEventListener('click', toggleNight);

  // look: drag on the scene (any number of fingers; the first one on the canvas steers)
  let lid = -1, lx = 0, ly = 0;
  const cv = document.getElementById('c');
  cv.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' || lid !== -1) return;
    onActivity(); lid = e.pointerId; lx = e.clientX; ly = e.clientY; try { cv.setPointerCapture(lid); } catch (_) {}
  });
  cv.addEventListener('pointermove', e => {
    if (e.pointerId !== lid) return;
    cam[3] += (e.clientX - lx) * 0.0055;
    const p = cam[4] - (e.clientY - ly) * 0.0055;
    cam[4] = p > 1.5 ? 1.5 : p < -1.5 ? -1.5 : p;
    lx = e.clientX; ly = e.clientY;
  });
  const lend = e => { if (e.pointerId === lid) lid = -1; };
  cv.addEventListener('pointerup', lend); cv.addEventListener('pointercancel', lend);
  document.addEventListener('contextmenu', e => e.preventDefault());

  const bf = $('bf'), bv = $('bv'), bn = $('bn');
  return () => { bf.classList.toggle('on', flying()); bv.classList.toggle('on', sensing()); bn.classList.toggle('on', night()); };
}
