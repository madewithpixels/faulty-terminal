/* Keyboard (WASD + arrows), two floating touch sticks, and gamepad. */
const MOVE = { KeyW: [0, -1], KeyA: [-1, 0], KeyS: [0, 1], KeyD: [1, 0] };
const FIRE = { ArrowUp: [0, -1], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowRight: [1, 0] };
const STICK = 46;       // px of thumb travel for full speed
const DEAD = 0.18;

export function createInput(root, onAction) {
  const held = new Set();
  const sticks = { move: null, fire: null };
  let padPrev = [];
  let bomb = false, charge = false;

  const knob = (cls) => {
    const base = document.createElement('div');
    base.className = 'ftg-stick ' + cls;
    base.appendChild(document.createElement('i'));
    base.hidden = true;
    root.appendChild(base);
    return base;
  };
  const view = { move: knob('ftg-move'), fire: knob('ftg-fire') };

  function paint(side) {
    const s = sticks[side], el = view[side];
    el.hidden = !s;
    if (!s) return;
    el.style.transform = `translate(${s.ox}px, ${s.oy}px)`;
    el.firstChild.style.transform = `translate(${s.x * STICK}px, ${s.y * STICK}px)`;
  }

  function keydown(e) {
    // keep keys away from the page (and the debug panel's backtick) while playing
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Tab') return;
    if ((e.code === 'Enter' || e.code === 'Space') && e.target && e.target.tagName === 'BUTTON') return;
    e.preventDefault();
    held.add(e.code);
    if (e.repeat && !/^(Arrow|Key[WASD])/.test(e.code)) return;
    if (e.code === 'Escape') onAction('quit');
    else if (e.code === 'KeyP') onAction('pause');
    else if (e.code === 'KeyM') onAction('mute');
    else if (e.code === 'Space') { bomb = true; onAction('confirm'); }
    else if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') charge = true;
    else if (e.code === 'Enter' || e.code === 'NumpadEnter') onAction('confirm');
    else {
      const v = MOVE[e.code] || FIRE[e.code];
      if (v) onAction(v[1] < 0 ? 'up' : v[1] > 0 ? 'down' : v[0] < 0 ? 'left' : 'right');
    }
  }
  const keyup = (e) => { held.delete(e.code); e.stopPropagation(); };

  function local(e) {
    const r = root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top, w: r.width };
  }
  function down(e) {
    if (e.target.closest('button')) return;
    e.preventDefault();
    onAction('tap', e);
    if (e.pointerType === 'mouse' || root.dataset.state !== 'play') return;
    const p = local(e);
    const side = p.x < p.w / 2 ? 'move' : 'fire';
    if (sticks[side]) return;
    sticks[side] = { id: e.pointerId, ox: p.x, oy: p.y, x: 0, y: 0 };
    try { root.setPointerCapture(e.pointerId); } catch (_) { /* synthetic events */ }
    paint(side);
  }
  function move(e) {
    for (const side of ['move', 'fire']) {
      const s = sticks[side];
      if (!s || s.id !== e.pointerId) continue;
      e.preventDefault();
      const p = local(e);
      let dx = p.x - s.ox, dy = p.y - s.oy;
      const d = Math.hypot(dx, dy);
      if (d > STICK) {            // the base trails the thumb, so reversing is quick
        s.ox += dx * (1 - STICK / d); s.oy += dy * (1 - STICK / d);
        dx *= STICK / d; dy *= STICK / d;
      }
      s.x = dx / STICK; s.y = dy / STICK;
      paint(side);
    }
  }
  function up(e) {
    for (const side of ['move', 'fire']) if (sticks[side] && sticks[side].id === e.pointerId) { sticks[side] = null; paint(side); }
  }
  function reset() { held.clear(); sticks.move = sticks.fire = null; bomb = false; paint('move'); paint('fire'); charge = false; }

  addEventListener('keydown', keydown, true);
  addEventListener('keyup', keyup, true);
  root.addEventListener('pointerdown', down);
  root.addEventListener('pointermove', move);
  root.addEventListener('pointerup', up);
  root.addEventListener('pointercancel', up);

  function pad() {
    const list = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of list) if (p && p.connected) return p;
    return null;
  }
  function radial(x, y) {
    const d = Math.hypot(x, y);
    if (d < DEAD) return [0, 0];
    const k = Math.min(1, (d - DEAD) / (0.92 - DEAD)) / d;
    return [x * k, y * k];
  }

  return {
    reset,
    pressBomb() { bomb = true; },
    pressCharge() { charge = true; },
    /** Gamepad buttons only raise events when polled, once per frame. */
    poll() {
      const p = pad();
      if (!p) { padPrev = []; return; }
      const now = p.buttons.map((b) => b.pressed);
      const hit = (i) => now[i] && !padPrev[i];
      if (hit(0)) onAction('confirm');
      if (hit(9)) onAction('pause');
      if (hit(8)) onAction('quit');
      if (hit(4) || hit(5) || hit(6) || hit(7)) bomb = true;
      if (hit(1)) charge = true;
      if (hit(12)) onAction('up');
      if (hit(13)) onAction('down');
      if (hit(14)) onAction('left');
      if (hit(15)) onAction('right');
      const ay = p.axes[1] || 0, ax = p.axes[0] || 0;
      for (const [name, on] of [['up', ay < -0.6], ['down', ay > 0.6], ['left', ax < -0.6], ['right', ax > 0.6]]) {
        const key = 'axis-' + name;
        if (on && !padPrev[key]) onAction(name);
        now[key] = on;
      }
      padPrev = now;
    },
    read() {
      let mx = 0, my = 0, fx = 0, fy = 0;
      for (const code of held) {
        if (MOVE[code]) { mx += MOVE[code][0]; my += MOVE[code][1]; }
        if (FIRE[code]) { fx += FIRE[code][0]; fy += FIRE[code][1]; }
      }
      if (sticks.move) [mx, my] = radial(sticks.move.x, sticks.move.y);
      if (sticks.fire) [fx, fy] = radial(sticks.fire.x, sticks.fire.y);
      const p = pad();
      if (p) {
        const [lx, ly] = radial(p.axes[0] || 0, p.axes[1] || 0), [rx, ry] = radial(p.axes[2] || 0, p.axes[3] || 0);
        if (lx || ly) { mx = lx; my = ly; }
        if (rx || ry) { fx = rx; fy = ry; }
      }
      const out = { mx, my, fx, fy, bomb, charge };
      bomb = false; charge = false;
      return out;
    },
    destroy() {
      removeEventListener('keydown', keydown, true);
      removeEventListener('keyup', keyup, true);
      view.move.remove(); view.fire.remove();
    },
  };
}
