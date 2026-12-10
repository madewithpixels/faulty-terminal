/* Hidden twin-stick shooter for faulty-terminal. Built to its own file and
   fetched only when the launcher asks for it. */
import { createGame, resizeGame, stepGame } from './sim.js';
import { createWarp } from './warp.js';
import { createCells, textWidth, bigWidth } from './cells.js';
import { createLayer, fieldOptions, UNIT } from './field.js';
import { drawGame } from './draw.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createLocalScores, qualifies, SIZE } from './scores.js';
import css from './game.css';

const TITLE = 'SEGFAULT';
const STEP = 1 / 60;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

const hex = (v, fallback) => {
  let s = String(v || '').trim().replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) s = fallback.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};
const mix = (a, b, k) => a.map((v, i) => Math.round(v + (b[i] - v) * k));

function palette() {
  const css = getComputedStyle(document.documentElement);
  const v = (name, fallback) => hex(css.getPropertyValue(name), fallback);
  const bg = v('--slate', '#2b464e');
  return {
    raspberry: v('--raspberry', '#E84F5C'),
    coral: v('--coral', '#F28745'),
    teal: v('--teal', '#3DC096'),
    white: [233, 244, 240],
    bg,
    knock: mix(bg, [0, 0, 0], 0.45),      // the surround that lifts headings off the field
    void: mix(bg, [0, 0, 0], 0.88),       // inside a black hole
  };
}

let current = null;

/** options: host (element to fill), audioContext, scores, onClose, allowSoftware */
export function open(options = {}) {
  if (current) return current;
  const host = options.host || document.body.appendChild(document.createElement('div'));
  host.className = 'ftg-root';
  host.textContent = '';
  host.tabIndex = -1;
  host.setAttribute('role', 'application');
  host.setAttribute('aria-label', TITLE + ', a twin-stick shooter. Escape quits.');
  const style = document.createElement('style');
  style.textContent = css;
  host.appendChild(style);

  const el = (tag, cls, text, label) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    if (label) n.setAttribute('aria-label', label);
    if (tag === 'button') n.type = 'button';
    host.appendChild(n);
    return n;
  };

  const screen = el('div', 'ftg-field');
  const live = el('div', 'ftg-live');
  live.setAttribute('aria-live', 'polite');
  const probe = el('div', 'ftg-probe');
  const bar = el('div', 'ftg-bar');
  const button = (parent, cls, text, label, fn) => {
    const b = el('button', cls, text, label);
    parent.appendChild(b);
    b.addEventListener('click', (e) => { e.stopPropagation(); fn(); host.focus({ preventScroll: true }); });
    return b;
  };

  const prevFocus = document.activeElement;
  const prevOverflow = document.documentElement.style.overflow;
  document.documentElement.style.overflow = 'hidden';

  let muted = false;
  try { muted = localStorage.getItem('ft-game-muted') === '1'; } catch (_) { /* blocked */ }
  const audio = createAudio(options.audioContext, muted);
  const quitBtn = button(bar, 'ftg-btn', '✕', 'Quit game', () => close());

  function close() {
    if (!current) return;
    current = null;
    cancelAnimationFrame(raf);
    removeEventListener('resize', layout);
    document.removeEventListener('visibilitychange', onHide);
    document.removeEventListener('fullscreenchange', onFullscreen);
    removeEventListener('blur', onBlur);
    if (input) input.destroy();
    audio.destroy();
    if (term) term.destroy();
    if (document.fullscreenElement === host) document.exitFullscreen().catch(() => {});
    host.remove();
    document.documentElement.style.overflow = prevOverflow;
    if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
    if (options.onClose) options.onClose();
  }

  let raf = 0, input = null, onHide = null, onFullscreen = null, onBlur = null, layout = null, term = null;
  current = { close };

  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  const cellSize = () => Math.max(7, Math.min(12, Math.min(host.clientWidth, host.clientHeight) / 65));

  // the page's own terminal settings, so the game looks like the page it came from
  const FT = window.FaultyTerminal;
  const page = FT && ((FT.instances.find((i) => !i.static) || FT.instances[0] || {}).opts || FT.defaults);
  const layer = createLayer();
  let cellPx = cellSize();
  if (FT && FT.mount) {
    try { term = FT.mount(screen, fieldOptions(page, { cellPx, coarse, calm, allowSoftware: options.allowSoftware, layer })); }
    catch (e) { console.error('[ft-game]', e); }
  }

  if (!term || term.static) {
    const msg = el('p', 'ftg-msg', 'This one needs graphics hardware, and this browser is not offering it. Press Escape or ✕ to go back.');
    msg.setAttribute('role', 'alert');
    const esc = (e) => { if (e.key === 'Escape') close(); };
    host.addEventListener('keydown', esc);
    host.focus({ preventScroll: true });
    return current;
  }

  const cols = palette();
  const scores = options.scores || createLocalScores();

  let W = 0, H = 0, rows = 0, curve = Number(term.opts.curvature) || 0, cells = null, warp = null, game = null, safe = { t: 0, l: 0, r: 0, b: 0 };
  let state = 'title', since = 0, clock = 0, acc = 0, last = 0;
  let table = [], placed = -1, initials = [0, 0, 0], slot = 0, saving = false, lastScore = 0;

  const say = (t) => { live.textContent = t; };
  const pauseBtn = button(bar, 'ftg-btn', '❚❚', 'Pause', () => act('pause'));
  const muteBtn = button(bar, 'ftg-btn', '', 'Sound', () => act('mute'));
  bar.insertBefore(pauseBtn, quitBtn);
  bar.insertBefore(muteBtn, quitBtn);
  const bombBtn = button(host, 'ftg-btn ftg-bomb', 'BOMB', 'Drop a bomb', () => input.pressBomb());
  // pointerdown, so a bomb fires while both thumbs are on the sticks
  bombBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.pressBomb(); });

  const paintMute = () => { muteBtn.textContent = audio.muted ? '♪̸' : '♪'; muteBtn.setAttribute('aria-pressed', String(audio.muted)); };
  paintMute();

  function setState(next) {
    state = next; since = 0;
    host.dataset.state = next;
    bombBtn.hidden = !(next === 'play' && coarse);
    pauseBtn.hidden = !(next === 'play' || next === 'pause');
    // also drops a bomb queued by the key that started or resumed the game
    input.reset();
  }

  function start() {
    game = createGame(W * UNIT, H * UNIT);
    warp = createWarp(W * UNIT, H * UNIT, calm ? 0.35 : 1);
    cells.data.fill(0);
    term.retrigger();                       // the field sweeps in, as it does on the page
    audio.resume();
    audio.play('start');
    setState('play');
    say('Game started');
  }

  async function gameOver() {
    lastScore = game.score;
    setState('over');
    say('Game over. Score ' + lastScore);
    table = await scores.list();
  }

  async function saveInitials() {
    if (saving) return;
    saving = true;
    const name = initials.map((i) => LETTERS[i]).join('');
    const res = await scores.submit({ name, score: lastScore });
    saving = false;
    if (!current) return;
    table = res.list; placed = res.index;
    setState('table');
    say('High scores. ' + table.map((e, i) => `${i + 1}, ${e.name}, ${e.score}`).join('. '));
  }

  const turn = (n) => { initials[slot] = (initials[slot] + n + 26) % 26; audio.play('tick'); say(LETTERS[initials[slot]]); };

  function slotRects() {
    const w = 8, x0 = Math.round((W - w * 3 + 3) / 2), y = Math.round(H * 0.44);
    return [0, 1, 2].map((i) => ({ x: x0 + i * w, y, w }));
  }

  function tapCell(e) {         // screen point -> terminal cell, following the glass curve
    const r = host.getBoundingClientRect();
    let x = ((e.clientX - r.left) / r.width) * 2 - 1, y = ((e.clientY - r.top) / r.height) * 2 - 1;
    const k = 1 + curve * (x * x + y * y);
    return { x: ((x * k + 1) / 2) * W, y: ((y * k + 1) / 2) * rows };
  }

  function act(name, e) {
    audio.resume();
    if (name === 'quit') return close();
    if (name === 'mute') {
      audio.setMuted(!audio.muted);
      try { localStorage.setItem('ft-game-muted', audio.muted ? '1' : '0'); } catch (_) { /* blocked */ }
      return paintMute();
    }
    if (name === 'pause') {
      if (state === 'play') { setState('pause'); audio.drone(0); say('Paused'); } else if (state === 'pause') setState('play');
      return;
    }
    const tap = name === 'tap';
    if (state === 'title' && (name === 'confirm' || tap) && since > 0.2) return start();
    if (state === 'pause' && (name === 'confirm' || tap)) return setState('play');
    if (state === 'over' && (name === 'confirm' || tap) && since > 1) {
      if (qualifies(table, lastScore)) { initials = [0, 0, 0]; slot = 0; setState('entry'); say('Enter your initials. Up and down change a letter, left and right move.'); }
      else { placed = -1; setState('table'); }
      return;
    }
    if (state === 'table' && (name === 'confirm' || tap) && since > 0.8) return start();
    if (state === 'entry' && since > 0.3) {
      if (name === 'up') turn(1);
      else if (name === 'down') turn(-1);
      else if (name === 'left') slot = Math.max(0, slot - 1);
      else if (name === 'right') slot = Math.min(2, slot + 1);
      else if (name === 'confirm') { if (slot < 2) slot++; else saveInitials(); }
      else if (tap) {
        const p = tapCell(e), rects = slotRects(), y = rects[0].y;
        const hit = rects.findIndex((s) => p.x >= s.x - 1.5 && p.x < s.x + s.w - 1.5);
        if (hit >= 0 && p.y > y - 7 && p.y < y + 12) { slot = hit; turn(p.y < y + 2.5 ? 1 : -1); }
        else if (p.y >= y + 12 && p.y < y + 24) saveInitials();
      }
    }
  }

  const centred = (str, y, c, k = 1) => cells.text(str, (W - textWidth(str)) / 2, y, c, k);

  function hud() {
    const x = Math.round(4 + safe.l), y = Math.round(3 + safe.t);
    cells.text(String(game.score), x, y, cols.white);
    cells.text('*' + game.mult, x, y + 3, cols.coral);
    for (let i = 0; i < Math.min(game.lives, 6); i++) cells.heart(x + 2 + i * 6, y + 8, cols, { small: true, k: 0.85 });
    for (let i = 0; i < Math.min(game.bombs, 6); i++) cells.text('+', x + i * 3, y + 11, cols.coral);
  }

  function screens() {
    const short = rows < 62;      // a phone on its side
    const scale = !short && bigWidth(TITLE, 2) + 8 <= W ? 2 : 1;
    const mid = Math.round(rows / 2);
    if (state === 'title') {
      const keys = coarse ? ['LEFT SIDE MOVES', 'RIGHT SIDE FIRES'] : ['WASD MOVE', 'ARROWS FIRE', 'SPACE BOMB'];
      const gift = W >= textWidth('A PRESENT FOR GETTING IN TOUCH') + 6 ? ['A PRESENT FOR GETTING IN TOUCH'] : ['A PRESENT FOR', 'GETTING IN TOUCH'];
      const height = 9 + 5 * scale + 3 + gift.length * 3 + 1 + keys.length * 3 + 4;
      let y = Math.max(1, Math.round((rows - height) / 2));
      cells.heart(W / 2, y + 4, cols);
      y += 10;
      cells.big(TITLE, (W - bigWidth(TITLE, scale)) / 2, y, cols.white, scale, cols.knock);
      y += 5 * scale + 2;
      for (const line of gift) { centred(line, y, cols.teal); y += 3; }
      y += 1;
      for (const line of keys) { centred(line, y, cols.coral); y += 3; }
      centred(coarse ? 'TAP TO START' : 'PRESS ENTER', y + 1, cols.white, Math.floor(clock * 2) % 2 ? 0.55 : 1);
    } else if (state === 'pause') {
      cells.big('PAUSED', (W - bigWidth('PAUSED', scale)) / 2, mid - 8, cols.white, scale, cols.knock);
      centred(coarse ? 'TAP TO RESUME' : 'ENTER TO RESUME', mid + 5, cols.white);
    } else if (state === 'over') {
      const s = bigWidth('GAME OVER') * 2 + 6 <= W ? 2 : 1;
      cells.big('GAME OVER', (W - bigWidth('GAME OVER', s)) / 2, mid - 6 * s, cols.white, s, cols.knock);
      centred(String(lastScore), mid + 2, cols.white);
      if (since > 1) centred(coarse ? 'TAP TO GO ON' : 'PRESS ENTER', mid + 8, cols.teal);
    } else if (state === 'entry') {
      const rects = slotRects(), y = rects[0].y;
      centred(String(lastScore), y - 12, cols.white);
      centred('YOUR INITIALS', y - 8, cols.teal);
      rects.forEach((s, i) => {
        const on = i === slot;
        for (let by = y - 1; by < y + 6; by++) for (let bx = s.x - 1; bx < s.x + 6; bx++) cells.fill(bx, by, cols.void);
        cells.text('^', s.x + 1.5, y - 4, cols.coral, on ? 1 : 0.5);
        cells.big(LETTERS[initials[i]], s.x, y, on ? cols.white : cols.teal);
        cells.text('_', s.x + 1.5, y + 7, cols.coral, on ? 1 : 0.5);
        if (on) cells.line(s.x, y + 10, s.x + 4, y + 10, cols.raspberry);
      });
      centred('SAVE', y + 14, cols.white);
    } else if (state === 'table') {
      const gap = short ? 3 : 4;
      const top = Math.max(2, Math.round((rows - (SIZE + 2) * gap) / 2));
      centred('HIGH SCORES', top, cols.white);
      if (!table.length) centred('NONE YET', top + gap * 2, cols.teal);
      table.slice(0, SIZE).forEach((e, i) => {
        centred(`${i + 1}. ${e.name} ${String(e.score).padStart(7, ' ')}`, top + (i + 1) * gap + 1, i === placed ? cols.white : cols.teal);
      });
      if (since > 0.8) centred(coarse ? 'TAP TO PLAY' : 'ENTER TO PLAY', top + (SIZE + 1) * gap + 2, cols.coral);
    }
  }

  function react() {
    for (const ev of game.events) {
      const { x, y } = ev;
      audio.play(ev.type);
      if (ev.type === 'shot') warp.impulse(x + ev.dx * 5, y + ev.dy * 5, 9, 9);
      else if (ev.type === 'wall') warp.impulse(x, y, 11, 22);
      else if (ev.type === 'hit' || ev.type === 'holeHit') warp.impulse(x, y, 10, 14);
      else if (ev.type === 'kill') warp.impulse(x, y, 22, 55);
      else if (ev.type === 'spawn') warp.impulse(x, y, 14, -20);
      else if (ev.type === 'holeKill' || ev.type === 'burst') { warp.impulse(x, y, 55, 130); say(ev.type === 'burst' ? 'Black hole burst' : 'Black hole destroyed'); }
      else if (ev.type === 'death') { warp.impulse(x, y, 60, 140); say(`Lost a life. ${game.lives} left.`); if (navigator.vibrate) navigator.vibrate(120); }
      else if (ev.type === 'bomb') warp.impulse(x, y, 30, 90);
      else if (ev.type === 'hole') say('A black hole is opening');
    }
    game.events.length = 0;
  }

  function tick() {
    clock += STEP; since += STEP;
    if (state === 'pause') return;
    if (state === 'play') {
      stepGame(game, STEP, input.read());
      react();
      let drone = 0;
      for (const h of game.holes) {
        if (h.warm > 0) continue;
        warp.impulse(h.x, h.y, 34 + h.mass * 2, -(6 + h.mass));
        drone += 0.08 + h.mass * 0.015;
      }
      for (const r of game.rings) warp.ring(r.x, r.y, r.r, r.harm ? 11 : 6);
      audio.drone(drone);
      if (game.over) gameOver();
    } else if (game && game.over) {
      stepGame(game, STEP, { mx: 0, my: 0, fx: 0, fy: 0 });
      audio.drone(0);
    }
    // the idle screens get a slow ripple, so the grid is never quite still
    if (state !== 'play' && !calm && Math.floor(clock / STEP) % 150 === 0) warp.impulse(Math.random() * W * UNIT, Math.random() * H * UNIT, 30, 45);
    warp.step(STEP);
  }

  let painted = 0;
  function paint() {
    // trails decay by time, not by frame, so a slow device doesn't smear
    const now = performance.now();
    const frames = Math.min(8, Math.max(1, (now - painted) / (STEP * 1000)));
    painted = now;
    cells.fade(Math.pow(state === 'pause' ? 0.5 : calm ? 0.3 : 0.55, frames));
    if (game && (state === 'play' || state === 'pause' || (state === 'over' && since < 1))) {
      if (state !== 'pause') drawGame(cells, game, cols, clock, calm);
      hud();
    }
    screens();
    // the field is at full strength between games and steps back during one
    layer.set({ cells, warp, rows, field: state === 'play' ? 0.55 : state === 'title' || state === 'over' ? 1 : 0.7 });
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : STEP;
    last = now;
    input.poll();
    if (!current) return;
    acc += dt;
    if (acc < STEP * 0.5) return;          // 120 Hz screens still step at 60
    let n = 0;
    while (acc >= STEP * 0.5 && n < 5) { tick(); acc -= STEP; n++; }
    paint();
  }

  layout = () => {
    const cw = Math.max(1, host.clientWidth), ch = Math.max(1, host.clientHeight);
    const px = cellSize();
    if (px !== cellPx) { cellPx = px; term.setParam('cellPx', px); }
    const cs = getComputedStyle(probe);
    safe = { t: parseFloat(cs.paddingTop) / px || 0, r: parseFloat(cs.paddingRight) / px || 0, b: parseFloat(cs.paddingBottom) / px || 0, l: parseFloat(cs.paddingLeft) / px || 0 };
    rows = ch / px;
    const w = Math.floor(cw / px), h = Math.floor(rows);
    if (w === W && h === H) return;
    W = w; H = h;
    cells = createCells(W, H);
    warp = createWarp(W * UNIT, H * UNIT, calm ? 0.35 : 1);
    if (game) resizeGame(game, W * UNIT, H * UNIT);
    if (input) input.reset();
  };

  input = createInput(host, act);
  layout();
  setState('title');
  term.retrigger();
  scores.list().then((l) => { table = l; });

  onHide = () => { if (document.hidden) { if (state === 'play') act('pause'); audio.drone(0); } last = 0; };
  onBlur = () => { input.reset(); if (state === 'play') act('pause'); };
  onFullscreen = () => { if (!document.fullscreenElement && state === 'play') act('pause'); };
  addEventListener('resize', layout);
  addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onHide);
  document.addEventListener('fullscreenchange', onFullscreen);
  screen.addEventListener('webglcontextlost', () => close(), true);
  host.addEventListener('contextmenu', (e) => e.preventDefault());

  host.focus({ preventScroll: true });
  raf = requestAnimationFrame(frame);
  say(TITLE + '. Press Enter or tap to start. Escape quits.');

  Object.defineProperties(current, Object.getOwnPropertyDescriptors({
    get state() { return state; },
    get game() { return game; },
    get warp() { return warp; },
    get size() { return { w: W, h: H, cellPx, rows }; },
    get field() { return term; },
  }));
  return current;
}

window.FaultyTerminalGame = { open, close: () => current && current.close() };
