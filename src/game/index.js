/* Hidden twin-stick shooter for faulty-terminal. Built to its own file and
   fetched only when the launcher asks for it. */
import { createGame, resizeGame, stepGame } from './sim.js';
import { createWarp } from './warp.js';
import { createDots, textWidth } from './dots.js';
import { drawGame } from './draw.js';
import { createRenderer } from './render.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createLocalScores, qualifies, SIZE } from './scores.js';
import css from './game.css';

const TITLE = 'SEGFAULT';
const STEP = 1 / 60;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const SOFTWARE_GL = /swiftshader|llvmpipe|softpipe|software|basic render/i;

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
  const tuning = (window.FaultyTerminal && window.FaultyTerminal.tuning) || {};
  return {
    raspberry: v('--raspberry', '#E84F5C'),
    coral: v('--coral', '#F28745'),
    teal: v('--teal', '#3DC096'),
    white: [233, 244, 240],
    bg: v('--slate', '#2b464e'),
    tint: hex(tuning.tint, '#366777'),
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

  const canvas = el('canvas', 'ftg-canvas');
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

  const renderer = createRenderer(canvas);
  let software = false;
  if (renderer) {
    const gl = renderer.gl, ext = gl.getExtension('WEBGL_debug_renderer_info');
    software = SOFTWARE_GL.test(String(gl.getParameter(gl.RENDERER)) + (ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''));
  }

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
    if (renderer) renderer.destroy();
    if (document.fullscreenElement === host) document.exitFullscreen().catch(() => {});
    host.remove();
    document.documentElement.style.overflow = prevOverflow;
    if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
    if (options.onClose) options.onClose();
  }

  let raf = 0, input = null, onHide = null, onFullscreen = null, onBlur = null, layout = null;
  current = { close };

  if (!renderer || (software && !options.allowSoftware)) {
    const msg = el('p', 'ftg-msg', 'This one needs graphics hardware, and this browser is not offering it. Press Escape or ✕ to go back.');
    msg.setAttribute('role', 'alert');
    const esc = (e) => { if (e.key === 'Escape') close(); };
    host.addEventListener('keydown', esc);
    host.focus({ preventScroll: true });
    return current;
  }

  const cols = palette();
  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);
  renderer.setLook({ bg: cols.bg.map((v) => v / 255), tint: cols.tint.map((v) => v / 255), curve: calm ? 0.03 : 0.045, calm });
  const scores = options.scores || createLocalScores();

  let W = 0, H = 0, pitch = 5, dots = null, warp = null, game = null, safe = { t: 0, l: 0, r: 0, b: 0 };
  let state = 'title', since = 0, clock = 0, acc = 0, last = 0;
  let table = [], placed = -1, initials = [0, 0, 0], slot = 0, saving = false, lastScore = 0;
  let dpr = Math.min(devicePixelRatio || 1, 2), frames = 0, frameTime = 0;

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
    game = createGame(W, H);
    warp = createWarp(W, H, calm ? 0.35 : 1);
    dots.data.fill(0);
    for (let i = 3; i < dots.data.length; i += 4) dots.data[i] = 255;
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
    const w = 17, x0 = Math.round((W - w * 3) / 2), y = Math.round(H * (H < 125 ? 0.4 : 0.46));
    return [0, 1, 2].map((i) => ({ x: x0 + i * w, y, w }));
  }

  function tapDot(e) {          // screen point -> dot position, undoing the curve roughly
    const r = host.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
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
        const p = tapDot(e), rects = slotRects(), y = rects[0].y;
        const hit = rects.findIndex((s) => p.x >= s.x - 1 && p.x < s.x + s.w - 1);
        if (hit >= 0 && p.y > y - 18 && p.y < y + 30) { slot = hit; turn(p.y < y + 7 ? 1 : -1); }
        else if (p.y >= y + (H < 125 ? 27 : 34) && p.y < y + (H < 125 ? 49 : 56)) saveInitials();
      }
    }
  }

  const centred = (str, y, c, scale = 1, k = 1) => dots.text(str, (W - textWidth(str, scale)) / 2, y, c, scale, k);

  function hud() {
    const x = 6 + safe.l, y = 5 + safe.t;
    dots.text(String(game.score), x, y, cols.white, 1, 0.95);
    dots.text('x' + game.mult, x, y + 8, cols.coral, 1, 0.9);
    for (let i = 0; i < Math.min(game.lives, 6); i++) dots.heart(x + 4 + i * 11, y + 20, cols, 1, 0.8);
    for (let i = 0; i < Math.min(game.bombs, 6); i++) {
      const bx = x + 4 + i * 7, by = y + 30;
      dots.line(bx - 2, by, bx + 2, by, cols.coral); dots.line(bx, by - 2, bx, by + 2, cols.coral);
    }
  }

  function screens() {
    const big = textWidth(TITLE, 2) + 6 <= W ? 2 : 1;
    const mid = Math.round(H / 2);
    const short = H < 125;        // a phone on its side
    if (state === 'title') {
      const keys = coarse ? ['LEFT SIDE MOVES', 'RIGHT SIDE FIRES'] : ['WASD MOVE', 'ARROWS FIRE', 'SPACE BOMB'];
      const gift = W >= textWidth('A PRESENT FOR GETTING IN TOUCH') + 8 ? ['A PRESENT FOR GETTING IN TOUCH'] : ['A PRESENT FOR', 'GETTING IN TOUCH'];
      let y = short ? Math.round((H - 78) / 2) : mid - 51;
      dots.heart(W / 2, y + (short ? 4 : 11), cols, short ? 1 : 3);
      y += short ? 12 : 33;
      centred(TITLE, y, cols.white, big);
      y += short ? 15 : 18;
      for (const line of gift) { centred(line, y, cols.teal); y += 8; }
      y += short ? 3 : 6;
      for (const line of keys) { centred(line, y, cols.coral); y += 8; }
      y += short ? 4 : 14;
      centred(coarse ? 'TAP TO START' : 'PRESS ENTER', y, cols.white, 1, Math.floor(clock * 2) % 2 ? 0.55 : 1);
    } else if (state === 'pause') {
      centred('PAUSED', mid - 8, cols.white, big);
      centred(coarse ? 'TAP TO RESUME' : 'ENTER TO RESUME', mid + 10, cols.teal);
    } else if (state === 'over') {
      centred('GAME OVER', mid - 14, cols.raspberry, big);
      centred(String(lastScore), mid + 4, cols.white, big);
      if (since > 1) centred(coarse ? 'TAP TO GO ON' : 'PRESS ENTER', mid + 22, cols.teal);
    } else if (state === 'entry') {
      const rects = slotRects(), y = rects[0].y;
      centred(String(lastScore), y - (short ? 33 : 36), cols.white, big);
      centred('YOUR INITIALS', y - (short ? 20 : 22), cols.teal);
      rects.forEach((s, i) => {
        const on = i === slot;
        dots.text('^', s.x + 5, y - 9, cols.coral, 1, on ? 1 : 0.5);
        dots.text(LETTERS[initials[i]], s.x + 2, y, on ? cols.white : cols.teal, 2);
        dots.text('v', s.x + 5, y + 12, cols.coral, 1, on ? 1 : 0.5);
        if (on) dots.line(s.x + 2, y + 20, s.x + 11, y + 20, cols.raspberry);
      });
      const by = y + (short ? 32 : 40);
      centred('SAVE', by, cols.white, big);
    } else if (state === 'table') {
      const top = short ? Math.round(3 + safe.t) : Math.max(26 + safe.t, mid - 46);
      centred('HIGH SCORES', top, cols.white);
      if (!table.length) centred('NONE YET', top + 16, cols.teal);
      table.slice(0, SIZE).forEach((e, i) => {
        const row = `${i + 1}. ${e.name} ${String(e.score).padStart(7, ' ')}`;
        centred(row, top + (short ? 10 : 14) + i * 8, i === placed ? cols.white : mix(cols.teal, cols.bg, 0.1), 1);
      });
      if (since > 0.8) centred(coarse ? 'TAP TO PLAY' : 'ENTER TO PLAY', top + (short ? 12 : 22) + SIZE * 8, cols.coral);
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
    if (state !== 'play' && !calm && Math.floor(clock / STEP) % 150 === 0) warp.impulse(Math.random() * W, Math.random() * H, 30, 45);
    warp.step(STEP);
  }

  function paint() {
    dots.fade(state === 'pause' ? 0.5 : calm ? 0.35 : 0.62);
    if (game && (state === 'play' || state === 'pause' || (state === 'over' && since < 1))) {
      if (state !== 'pause') { drawGame(dots, game, cols, clock, calm); hud(); }
      else hud();
    }
    screens();
    if (game && (state === 'play' || state === 'pause')) for (const h of game.holes) if (h.warm <= 0) warp.darken(h.x, h.y, h.r * 2.1);
    renderer.draw(dots, warp, calm ? 0 : clock);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : STEP;
    last = now;
    input.poll();
    if (!current) return;
    acc += dt;
    if (acc < STEP * 0.5) return;          // 120 Hz screens still draw at 60
    let n = 0;
    while (acc >= STEP * 0.5 && n < 5) { tick(); acc -= STEP; n++; }
    paint();
    // a device that cannot hold the rate gets a lower canvas resolution, once or twice
    frames++; frameTime += dt;
    if (frameTime >= 2.5) {
      if (state === 'play' && frames / frameTime < 48 && dpr > 1) { dpr = Math.max(1, dpr - 0.5); size(); }
      frames = 0; frameTime = 0;
    }
  }

  function size() {
    canvas.width = Math.round(host.clientWidth * dpr);
    canvas.height = Math.round(host.clientHeight * dpr);
  }

  layout = () => {
    const cw = Math.max(1, host.clientWidth), ch = Math.max(1, host.clientHeight), small = Math.min(cw, ch);
    pitch = Math.max(3.6, Math.min(6, 3.9 + ((small - 390) / 510) * 1.4));
    const w = Math.round(cw / pitch), h = Math.round(ch / pitch);
    size();
    const cs = getComputedStyle(probe);
    safe = { t: parseFloat(cs.paddingTop) / pitch || 0, r: parseFloat(cs.paddingRight) / pitch || 0, b: parseFloat(cs.paddingBottom) / pitch || 0, l: parseFloat(cs.paddingLeft) / pitch || 0 };
    if (w === W && h === H) return;
    W = w; H = h;
    dots = createDots(W, H);
    warp = createWarp(W, H, calm ? 0.35 : 1);
    if (game) resizeGame(game, W, H);
    if (input) input.reset();
  };

  input = createInput(host, act);
  layout();
  setState('title');
  scores.list().then((l) => { table = l; });

  onHide = () => { if (document.hidden) { if (state === 'play') act('pause'); audio.drone(0); } last = 0; };
  onBlur = () => { input.reset(); if (state === 'play') act('pause'); };
  onFullscreen = () => { if (!document.fullscreenElement && state === 'play') act('pause'); };
  addEventListener('resize', layout);
  addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onHide);
  document.addEventListener('fullscreenchange', onFullscreen);
  canvas.addEventListener('webglcontextlost', () => close());
  host.addEventListener('contextmenu', (e) => e.preventDefault());

  host.focus({ preventScroll: true });
  raf = requestAnimationFrame(frame);
  say(TITLE + '. Press Enter or tap to start. Escape quits.');

  Object.defineProperties(current, Object.getOwnPropertyDescriptors({
    get state() { return state; },
    get game() { return game; },
    get warp() { return warp; },
    get size() { return { w: W, h: H, pitch, dpr }; },
  }));
  return current;
}

window.FaultyTerminalGame = { open, close: () => current && current.close() };
