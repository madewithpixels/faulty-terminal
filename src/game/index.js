/* Hidden twin-stick shooter for faulty-terminal. Built to its own file and
   fetched only when the launcher asks for it.

   The conceit: the game is a level deeper inside the terminal. The page dives
   into the glass, the heart forms out of the glyph field and lifts off it (the
   home page's resolve), and that heart is your ship. Everything else is lit
   dots of the terminal's own glyph grid. */
import { createGame, resizeGame, stepGame, respawn, TUNE } from './sim.js';
import { createWarp } from './warp.js';
import { FONT, createDots, HEART, useHeart } from './dots.js';
import { createLayer, fieldOptions } from './field.js';
import { drawGame } from './draw.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { createDebug, debugAllowed } from './debug.js';
import { LOOK, FIELD, sat, snapper, loadLook } from './look.js';
import { createLocalScores, qualifies, SIZE } from './scores.js';
import css from './game.css';

const STEP = 1 / 60;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const DIVE_MS = 750;

const hex = (v, fallback) => {
  let s = String(v || '').trim().replace('#', '');
  if (s.length === 3) s = s.split('').map((c) => c + c).join('');
  if (!/^[0-9a-f]{6}$/i.test(s)) s = fallback.replace('#', '');
  return [0, 2, 4].map((i) => parseInt(s.slice(i, i + 2), 16));
};

function palette() {
  const css = getComputedStyle(document.documentElement);
  const v = (name, fallback) => hex(css.getPropertyValue(name), fallback);
  return {
    raspberry: v('--raspberry', '#E84F5C'),
    coral: v('--coral', '#F28745'),
    teal: v('--teal', '#3DC096'),
    white: [240, 248, 245],
    lilac: [176, 204, 222],
  };
}

let current = null;

/** options: host (element to fill), audioContext, scores, onClose, allowSoftware, origin {x, y} (where the dive aims) */
export function open(options = {}) {
  if (current) return current;
  const TITLE = String(options.title || (window.FaultyTerminalConfig || {}).gameTitle || '');   // the name is still to be decided
  const NAME = TITLE || 'A present';
  const host = options.host || document.body.appendChild(document.createElement('div'));
  host.className = 'ftg-root';
  host.textContent = '';
  host.removeAttribute('style');
  host.tabIndex = -1;
  host.setAttribute('role', 'application');
  host.setAttribute('aria-label', NAME + ': a twin-stick shooter. Escape quits.');
  const style = document.createElement('style');
  style.textContent = css;
  host.appendChild(style);

  const el = (tag, cls, text, label, parent = host) => {
    const n = document.createElement(tag);
    n.className = cls;
    if (text) n.textContent = text;
    if (label) n.setAttribute('aria-label', label);
    if (tag === 'button') n.type = 'button';
    parent.appendChild(n);
    return n;
  };

  const calm = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
  const coarse = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches);

  const screen = el('div', 'ftg-field');
  // the ship: the madewithpixels heart, 9×7 pixels, laid out like the site's .mwp-logo
  const ship = el('div', 'ftg-ship');
  ship.setAttribute('aria-hidden', 'true');
  if (window.FaultyTerminal) useHeart(window.FaultyTerminal.heartMasks);   // the terminal's own heart, pixel for pixel
  HEART.forEach((row) => [...row].forEach((ch) => el('i', ch === '.' ? '' : 'ftg-' + ch, '', '', ship)));
  const live = el('div', 'ftg-live');
  live.setAttribute('aria-live', 'polite');
  const probe = el('div', 'ftg-probe');
  const bar = el('div', 'ftg-bar');
  const button = (parent, cls, text, label, fn) => {
    const b = el('button', cls, text, label, parent);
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

  /* ---- the dive: the page falls away into the glass, and comes back on the way out ---- */
  const dived = [];
  function dive() {
    const o = options.origin || { x: innerWidth / 2, y: innerHeight / 2 };
    for (const n of document.body.children) {
      if (n === host || /^(SCRIPT|STYLE|LINK|TEMPLATE)$/.test(n.tagName)) continue;
      const r = n.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      dived.push({ n, s: n.getAttribute('style') });
      n.style.transformOrigin = `${o.x - r.left}px ${o.y - r.top}px`;
      n.style.transition = calm ? `opacity ${DIVE_MS}ms ease` : `transform ${DIVE_MS}ms cubic-bezier(.55,0,.85,.35), opacity ${DIVE_MS}ms ease-in`;
    }
    host.getBoundingClientRect();
    for (const { n } of dived) { if (!calm) n.style.transform = 'scale(7)'; n.style.opacity = '0'; }
  }
  function surface(done) {
    for (const { n } of dived) {
      n.style.transition = calm ? 'opacity 400ms ease' : 'transform 520ms cubic-bezier(.2,.7,.3,1), opacity 420ms ease-out';
      n.style.transform = ''; n.style.opacity = '';
    }
    setTimeout(() => {
      for (const { n, s } of dived) { if (s == null) n.removeAttribute('style'); else n.setAttribute('style', s); }
      done();
    }, 540);
  }

  let closing = false;
  function close() {
    if (!current || closing) return;
    closing = true;
    cancelAnimationFrame(raf);
    removeEventListener('resize', onResize);
    document.removeEventListener('visibilitychange', onHide);
    document.removeEventListener('fullscreenchange', onFullscreen);
    removeEventListener('blur', onBlur);
    if (input) input.destroy();
    if (debug) debug.destroy();
    audio.destroy();
    if (document.fullscreenElement === host) document.exitFullscreen().catch(() => {});
    if (options.onClose) options.onClose();      // the page terminals wake up as we surface
    // one movement out: the game's terminal falls away into the distance while the page comes back up through the glass
    host.classList.add('ftg-out');
    surface(() => {
      if (term) term.destroy();
      host.remove();
      current = null;
      document.documentElement.style.overflow = prevOverflow;
      if (prevFocus && prevFocus.focus) prevFocus.focus({ preventScroll: true });
    });
  }

  let raf = 0, input = null, debug = null, onHide = null, onFullscreen = null, onBlur = null, onResize = null, term = null;
  current = { close };

  // the page's own terminal settings, so the game is the page's terminal, a level down
  const FT = window.FaultyTerminal;
  const pageInst = FT && (FT.instances.find((i) => !i.static) || FT.instances[0]);
  const page = (pageInst && pageInst.opts) || (FT && FT.defaults) || {};
  const pageCell = (pageInst && pageInst.cellSize) || 0;
  const cellPx = Math.max(12, pageCell || Math.min(24, Math.max(14, Math.min(innerWidth, innerHeight) / 32)));
  const layer = createLayer();
  if (FT && FT.mount) {
    try { term = FT.mount(screen, fieldOptions(page, { cellPx, coarse, allowSoftware: options.allowSoftware, layer, heart: ship })); }
    catch (e) { console.error('[ft-game]', e); }
  }

  if (!term || term.static) {
    host.classList.add('ftg-in');
    const msg = el('p', 'ftg-msg', 'This one needs graphics hardware, and this browser is not offering it. Press Escape or ✕ to go back.');
    msg.setAttribute('role', 'alert');
    ship.hidden = true;
    const esc = (e) => { if (e.key === 'Escape') close(); };
    host.addEventListener('keydown', esc);
    host.focus({ preventScroll: true });
    return current;
  }

  const pal = palette();
  const scores = options.scores || createLocalScores();
  const lift = term.liftTimeline;
  // the field the game plays on: calmer than the page's, one colour, fewer decoding glyphs
  if (debugAllowed()) loadLook();
  if (term.setParam) for (const [k, v] of Object.entries(FIELD)) term.setParam(k, v);

  // grid: gx × gy cells on screen (fractional), NX × NY whole cells in the buffers
  let gx = 0, gy = 0, NX = 0, NY = 0, oy = 0, dots = null, warp = null, game = null, safe = { t: 0, l: 0, r: 0, b: 0 };
  let state = 'dive', since = 0, clock = 0, acc = 0, last = 0, next = 'title', lifting = false;
  let table = [], placed = -1, initials = [0, 0, 0], slot = 0, saving = false, lastScore = 0;
  const shipPos = { x: 0, y: 0 };

  const say = (t) => { live.textContent = t; };
  const pauseBtn = button(bar, 'ftg-btn', '❚❚', 'Pause', () => act('pause'));
  const muteBtn = button(bar, 'ftg-btn', '', 'Sound', () => act('mute'));
  bar.insertBefore(pauseBtn, quitBtn);
  bar.insertBefore(muteBtn, quitBtn);
  const bombBtn = button(host, 'ftg-btn ftg-bomb', 'BOMB', 'Drop a bomb', () => input.pressBomb());
  bombBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.pressBomb(); });
  const chargeBtn = button(host, 'ftg-btn ftg-charge', 'GRAV', 'Switch anti-gravity mode on or off', () => input.pressCharge());
  chargeBtn.addEventListener('pointerdown', (e) => { e.preventDefault(); input.pressCharge(); });

  const paintMute = () => { muteBtn.textContent = audio.muted ? '♪̸' : '♪'; muteBtn.setAttribute('aria-pressed', String(audio.muted)); };
  paintMute();

  // how loud the tune sits under each screen
  const MUSIC = { intro: 0.55, title: 0.55, play: 1, pause: 0.2, over: 0.4, entry: 0.4, table: 0.5 };
  function setState(s) {
    state = s; since = 0;
    audio.music(MUSIC[s] ?? 0.5);
    host.dataset.state = s;
    bombBtn.hidden = chargeBtn.hidden = !(s === 'play' && coarse);
    pauseBtn.hidden = !(s === 'play' || s === 'pause');
    input.reset();
  }

  /* ---- the heart ---- */
  const toScreen = (x, y) => term.toScreen(x / 5, gy - y / 5);
  let kick = 0, shipAt = null;
  /** angle: where the heart's point faces (radians, screen); its natural point is straight down */
  function placeShip(x, y, angle = Math.PI / 2, scale = 1) {
    const [sx, sy] = toScreen(x, y);
    const w = ship.offsetWidth, h = ship.offsetHeight;
    const bx = -Math.cos(angle) * kick, by = -Math.sin(angle) * kick;     // recoil, away from the point
    ship.style.transform = `translate(${(sx - w / 2 + bx).toFixed(1)}px, ${(sy - h / 2 + by).toFixed(1)}px) rotate(${(angle - Math.PI / 2).toFixed(3)}rad) scale(${scale.toFixed(3)})`;
    shipAt = [sx, sy, w];
  }
  // a heartbeat: two quick beats, then a rest
  const beat = (t) => { const k = t % 1.1; return calm ? 0 : Math.max(0, Math.sin(Math.min(1, k / 0.14) * Math.PI)) * 0.07 + Math.max(0, Math.sin(Math.min(1, Math.max(0, k - 0.2) / 0.14) * Math.PI)) * 0.05; };
  /** The heart forms in the glyph field mid-screen, lifts off the glass and lands. */
  function formHeart(speed, then) {
    lifting = true;
    shipPos.x = gx * 2.5; shipPos.y = gy * 2.5;
    ship.style.opacity = '';
    placeShip(shipPos.x, shipPos.y);
    const done = () => { if (!current || closing) return; lifting = false; ship.style.visibility = ''; then(); };
    if (!lift) { done(); return; }
    lift.setSpeed(speed);
    lift.relayout();
    lift.play().then(done);
  }

  function intro(after) {
    next = after;
    setState('intro');
    formHeart(after === 'title' ? 1 : 1.5, () => {
      if (next === 'play') start(); else { setState('title'); say(NAME + '. Press Enter or tap to start. Escape quits.'); }
    });
  }

  function start() {
    game = createGame(gx * 5, gy * 5);
    warp = createWarp(gx * 5, gy * 5, calm ? 0.35 : 1);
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

  /* ---- layout, in buffer cells (row 0 at the top) ---- */
  const mid = () => Math.floor(NY - gy / 2);
  const centreCol = (len) => Math.floor((gx - len) / 2);
  const centred = (str, row, c, a) => dots.text(str, centreCol(str.length), row, c, a);
  const bigFits = (str, pad = 4) => str.length * 6 - 1 + pad <= gx;
  const bigCentred = (str, row) => dots.big(str, centreCol(str.length * 6 - 1), row, pal, clock);
  function slotCols() {
    const x0 = centreCol(19);
    return [x0, x0 + 7, x0 + 14];
  }

  function tapCell(e) {
    const r = screen.getBoundingClientRect();
    const [cx, cy] = term.toCell(e.clientX - r.left, e.clientY - r.top);
    return { col: Math.floor(cx), row: Math.floor(NY - cy) };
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
      if (state === 'play') { setState('pause'); audio.drone(0); if (lifting) lift.pause(); say('Paused'); }
      else if (state === 'pause') { setState('play'); if (lifting) lift.resume(); }
      return;
    }
    const go = name === 'confirm' || name === 'tap';
    if (state === 'title' && go && since > 0.2) return start();
    if (state === 'pause' && go) { setState('play'); if (lifting) lift.resume(); return; }
    if (state === 'over' && go && since > 1.2) {
      if (qualifies(table, lastScore)) { initials = [0, 0, 0]; slot = 0; setState('entry'); say('Enter your initials. Up and down change a letter, left and right move.'); }
      else { placed = -1; setState('table'); }
      return;
    }
    if (state === 'table' && go && since > 0.8) return intro('play');
    if (state === 'entry' && since > 0.3) {
      if (name === 'up') turn(1);
      else if (name === 'down') turn(-1);
      else if (name === 'left') slot = Math.max(0, slot - 1);
      else if (name === 'right') slot = Math.min(2, slot + 1);
      else if (name === 'confirm') { if (slot < 2) slot++; else saveInitials(); }
      else if (name === 'tap') {
        const p = tapCell(e), m = mid(), hit = slotCols().findIndex((c) => p.col >= c - 1 && p.col <= c + 5);
        if (hit >= 0 && p.row >= m - 6 && p.row <= m + 4) { slot = hit; turn(p.row <= m - 1 ? 1 : -1); }
        else if (p.row >= m + 5 && p.row <= m + 8) saveInitials();
      }
    }
  }

  // the score panel is drawn in the same pixel font and heart as the grid, on its own canvas over the glass,
  // so the curvature and the field never shrink or smear it
  const hudEl = el('canvas', 'ftg-hud');
  hudEl.hidden = true;
  const hudCtx = hudEl.getContext('2d');
  let hudKey = '';
  function hud(on) {
    hudEl.hidden = !on;
    if (!on) { hudKey = ''; return; }
    const px = Math.max(2, Math.round(LOOK.hudSize));    // CSS pixels per font dot
    const caught = game.gravT > 0 ? game.shrap.reduce((n, s) => n + (s.orbit ? 1 : 0), 0) : -1;
    const key = [game.score, game.mult, game.lives, game.bombs, game.player.power, caught, px, devicePixelRatio].join();
    if (key === hudKey) return;
    hudKey = key;
    const W = 62, H = 45, d = Math.max(1, Math.round(devicePixelRatio || 1)), k = px * d;
    hudEl.width = W * k; hudEl.height = H * k;
    hudEl.style.width = W * px + 'px'; hudEl.style.height = H * px + 'px';
    hudEl.setAttribute('aria-label', `Score ${game.score}, multiplier ${game.mult}, ${game.lives} lives, ${game.bombs} bombs, cannon power ${game.player.power}`);
    const c = hudCtx;
    c.imageSmoothingEnabled = false;
    c.clearRect(0, 0, hudEl.width, hudEl.height);
    const dot = (x, y, col) => { c.fillStyle = `rgb(${col[0]},${col[1]},${col[2]})`; c.fillRect(x * k, y * k, k - Math.max(1, d), k - Math.max(1, d)); };
    const text = (str, x, y, col) => {
      for (const ch of str) {
        const g = FONT[ch];
        if (g) g.forEach((row, yy) => row.forEach((o, xx) => { if (o) dot(x + xx, y + yy, col); }));
        x += 6;
      }
    };
    text(String(game.score), 0, 0, pal.white);
    text('X' + game.mult, 0, 7, pal.coral);
    const cols = { r: pal.raspberry, t: pal.teal, c: pal.coral };
    for (let n = 0; n < Math.min(game.lives, 6); n++) {
      HEART.forEach((row, yy) => [...row].forEach((ch, xx) => { if (ch !== '.') dot(n * 11 + xx, 14 + yy, cols[ch]); }));
    }
    if (game.bombs) text('+'.repeat(Math.min(game.bombs, 9)), 0, 23, pal.coral);
    if (game.player.power) text('^'.repeat(game.player.power), 0, 30, pal.teal);
    if (caught >= 0) text('*' + caught + (caught >= TUNE.gravShieldNeed ? '!' : ''), 0, 37, caught >= TUNE.gravShieldNeed ? pal.white : pal.teal);
  }

  function screens() {
    const m = mid(), blink = calm || Math.floor(clock * 2) % 2 === 0;
    if (state === 'title') {
      const keys = coarse ? ['LEFT SIDE MOVES', 'RIGHT SIDE FIRES'] : ['WASD MOVE', 'ARROWS FIRE', 'SPACE BOMB', 'SHIFT ANTI-GRAV'];
      const gift = gx >= 34 ? ['A PRESENT FOR GETTING IN TOUCH'] : ['A PRESENT FOR', 'GETTING IN TOUCH'];
      const short = gy < 26;
      if (TITLE) { if (bigFits(TITLE) && !short) bigCentred(TITLE, m - 10); else centred(TITLE, m - 4, pal.white); }
      // a blank row between lines, so the characters never touch
      let r = m + 3;
      for (const line of gift) { centred(line, r, pal.white); r += 2; }
      if (!short) for (const line of keys) { centred(line, r, pal.coral); r += 2; }
      if (blink) centred(coarse ? 'TAP TO START' : 'PRESS ENTER', r + 1, pal.teal);
    } else if (state === 'pause') {
      if (bigFits('PAUSED')) bigCentred('PAUSED', m - 7); else centred('PAUSED', m - 2, pal.white);
      centred(coarse ? 'TAP TO RESUME' : 'ENTER TO RESUME', m + 1, pal.white);
    } else if (state === 'over') {
      if (bigFits('OVER', 2) && gy >= 22) { bigCentred('GAME', m - 12); bigCentred('OVER', m - 6); }
      else centred('GAME OVER', m - 2, pal.white);
      centred(String(lastScore), m + 2, pal.white);
      if (since > 1.2 && blink) centred(coarse ? 'TAP TO GO ON' : 'PRESS ENTER', m + 4, pal.teal);
    } else if (state === 'entry') {
      const compact = gy < 24;
      if (compact) centred(lastScore + ' YOUR INITIALS', m - 6, pal.teal);
      else { centred(String(lastScore), m - 10, pal.white); centred('YOUR INITIALS', m - 8, pal.teal); }
      slotCols().forEach((c, i) => {
        const on = i === slot;
        dots.big(LETTERS[initials[i]], c, m - 3, pal, clock, i);
        if (on) { if (!compact) dots.text('^', c + 2, m - 5, pal.coral); dots.text('_', c + 2, m + 3, pal.coral); }
      });
      centred('SAVE', m + 6, pal.white);
    } else if (state === 'table') {
      const top = Math.max(2, m - SIZE - 1), gap = gy >= SIZE * 2 + 8 ? 2 : 1;
      centred('HIGH SCORES', top, pal.white);
      if (!table.length) centred('NONE YET', top + 2, pal.teal);
      table.slice(0, SIZE).forEach((e, i) => {
        centred(`${i + 1} ${e.name} ${String(e.score).padStart(7, ' ')}`, top + 2 + i * gap, i === placed ? pal.white : pal.teal);
      });
      if (since > 0.8 && blink) centred(coarse ? 'TAP TO PLAY' : 'ENTER TO PLAY', top + 3 + SIZE * gap, pal.coral);
    }
  }

  function react() {
    for (const ev of game.events) {
      const { x, y } = ev;
      audio.play(ev.type);
      if (ev.type === 'shot') { warp.impulse(x + ev.dx * 6, y + ev.dy * 6, 8, 7); kick = 2.2; }
      else if (ev.type === 'wall') warp.impulse(x, y, 10, 18);
      else if (ev.type === 'hit' || ev.type === 'holeHit') warp.impulse(x, y, 10, 14);
      else if (ev.type === 'kill') warp.impulse(x, y, 22, 60);
      else if (ev.type === 'spawn') warp.impulse(x, y, 12, -14);
      else if (ev.type === 'holeKill' || ev.type === 'burst') { warp.impulse(x, y, 70, 170); say(ev.type === 'burst' ? 'Black hole burst' : 'Black hole destroyed'); }
      else if (ev.type === 'merge') { warp.impulse(x, y, 80, -200); say('Two black holes merged'); }
      else if (ev.type === 'death') {
        warp.impulse(x, y, 70, 160);
        ship.style.visibility = 'hidden';
        say(game.over ? 'Game over' : `Lost a life. ${game.lives} left.`);
        if (navigator.vibrate) navigator.vibrate(120);
        if (!game.over) {
          game.player.dead = 99;              // until the heart has formed again
          setTimeout(() => { if (current && game && !game.over) formHeart(1.7, () => respawn(game)); }, 900);
        }
      }
      else if (ev.type === 'shieldHit') { warp.impulse(x, y, 60, 150); say(`Shield hit. ${ev.left} left.`); if (navigator.vibrate) navigator.vibrate(40); }
      else if (ev.type === 'shieldUp') say('Shield segment restored');
      else if (ev.type === 'chargeFull') say('Anti-gravity ready');
      else if (ev.type === 'gravOn') { warp.impulse(x, y, 60, 90); say('Anti-gravity on'); }
      else if (ev.type === 'gravOff') { warp.impulse(x, y, 50, -70); say('Anti-gravity off'); }
      else if (ev.type === 'gravBlast') { warp.impulse(x, y, 70, 140); }
      else if (ev.type === 'bossWarn') { warp.impulse(game.w / 2, game.h / 2, 90, 60); say('Warning. A boss is coming.'); }
      else if (ev.type === 'bossDown') { warp.impulse(x, y, 90, 220); say('Boss destroyed'); }
      else if (ev.type === 'power') say('Cannon power up');
      else if (ev.type === 'pickup') warp.impulse(x, y, 14, 30);
      else if (ev.type === 'fooled') warp.impulse(x, y, 10, -10);
      else if (ev.type === 'bomb') warp.impulse(x, y, 34, 100);
      else if (ev.type === 'hole') say('A black hole is opening');
    }
    game.events.length = 0;
  }

  function tick() {
    clock += STEP; since += STEP;
    if (state === 'pause') return;
    if (state === 'play') {
      stepGame(game, STEP, lifting ? { mx: 0, my: 0, fx: 0, fy: 0 } : input.read());
      react();
      let drone = 0;
      for (const h of game.holes) {
        if (h.warm > 0) continue;
        warp.impulse(h.x, h.y, 40 + h.mass * 3, -(9 + h.mass * 0.8));
        drone += 0.08 + h.mass * 0.012;
      }
      if (game.gravT > 0) {      // anti-gravity: the glass lifts round the heart
        const bp = game.player;
        warp.impulse(bp.x, bp.y, 34, -5);
      }
      for (const r of game.rings) warp.ring(r.x, r.y, r.r, r.harm ? 12 : 7);
      // everything that moves leans on the glyph grid
      for (const e of game.enemies) if (e.warm <= 0) warp.impulse(e.x, e.y, 10, 2.4);
      const p = game.player;
      if (p.dead <= 0) warp.impulse(p.x, p.y, 16, 2 + Math.hypot(p.vx, p.vy) * 0.05);
      audio.drone(drone);
      if (coarse) chargeBtn.style.opacity = game.charge >= 1 ? '' : '0.4';
      if (game.over) gameOver();
    } else if (game && game.over) {
      stepGame(game, STEP, { mx: 0, my: 0, fx: 0, fy: 0 });
      audio.drone(0);
    }
    if (warp) warp.step(STEP);
  }

  let heartDrawn = false, snapKind = -1, snap = null;
  /** the heart as lit dots in the glyph grid, with the glass knocked back round it and a dark outline */
  function drawHeart(x, y, angle, scale, a) {
    const k = LOOK.heartScale * scale, R = 5.5 * k + 2;
    dots.heartAt(x, y, angle, k, pal, (c) => sat(c, LOOK.heartSat), a);
    if (LOOK.clear > 0) {
      const c = Math.floor(x / 5), r = Math.floor((y + oy) / 5), n = LOOK.clearRadius + 1;
      dots.shade(c - n, r - n, n * 2 + 1, n * 2 + 1, 1 - LOOK.clear);
    }
    if (LOOK.keyline > 0) dots.outline(x - R, y - R, x + R, y + R, [7, 15, 19], LOOK.keyline);
    heartDrawn = true;
  }

  function paint() {
    dots.clear();
    heartDrawn = false;
    const gridHeart = LOOK.heartInGrid >= 0.5;
    const showGame = game && (state === 'play' || state === 'pause' || (state === 'over' && since < 2));
    if (showGame) drawGame(dots, game, pal, clock, calm);
    hud(!!showGame);
    screens();
    const holes = showGame ? game.holes.map((h) => [h.x / 5, gy - h.y / 5,
      (h.warm > 0 ? (1 - h.warm / 1.4) * 0.5 : Math.min(1.3, 0.6 + h.mass * 0.05)) * (1 + h.flash * 3) * (calm ? 0.6 : 1), h.r / 5]) : [];

    // the heart: lit dots in the grid, or (look setting) floating over the glass
    const p = game && game.player;
    if (state === 'play' || state === 'pause') {
      if (p.dead <= 0 && !lifting) {
        shipPos.x = p.x; shipPos.y = p.y;
        kick *= 0.7;
        const blink = p.inv > 0 && Math.floor(clock * 5) % 2;
        placeShip(p.x, p.y, p.angle, 1 + beat(clock) * 0.4);
        if (gridHeart) { ship.style.visibility = 'hidden'; drawHeart(p.x, p.y, p.angle, 1 + beat(clock) * 0.4, blink ? 0.35 : 1); }
        else { ship.style.visibility = ''; ship.style.opacity = blink ? '0.35' : ''; }
      }
    } else if (!lifting && (state === 'title' || state === 'intro')) {
      // idle: the heart breathes where it landed
      placeShip(shipPos.x, shipPos.y, Math.PI / 2, 1 + beat(clock));
      if (gridHeart) { ship.style.visibility = 'hidden'; drawHeart(shipPos.x, shipPos.y, Math.PI / 2, 1 + beat(clock), 1); }
      else ship.style.visibility = '';
    } else if (!lifting) ship.style.visibility = 'hidden';
    const heartLive = gridHeart ? heartDrawn : ship.style.visibility !== 'hidden';

    ship.style.setProperty('--ftg-key', String(LOOK.keyline));
    layer.set({ dots, warp, grid: [gx, gy], holes, field: state === 'play' ? 0.7 : 1,
      look: [LOOK.holePixel, LOOK.holeGlitch * (calm ? 0.3 : 1), LOOK.holeDark, LOOK.holeRing] });

    if (LOOK.filter !== snapKind) { snapKind = LOOK.filter; snap = snapper(snapKind); }
    if (snap) dots.recolour(snap);
    dots.finish(0.7);

    // the terminal's own cursor effect follows the heart
    if (shipAt && !lifting && heartLive) term.pointer(shipAt[0], shipAt[1]);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    const dt = last ? Math.min(0.1, (now - last) / 1000) : STEP;
    last = now;
    input.poll();
    if (!current || closing || state === 'dive') return;
    checkGrid();
    acc += dt;
    if (acc < STEP * 0.5) return;          // 120 Hz screens still step at 60
    let n = 0;
    while (acc >= STEP * 0.5 && n < 5) { tick(); acc -= STEP; n++; }
    paint();
  }

  function checkGrid() {
    const [x, y] = term.cellGrid();
    const cs = getComputedStyle(probe), px = host.clientWidth / Math.max(1, x);
    safe = { t: parseFloat(cs.paddingTop) / px || 0, r: parseFloat(cs.paddingRight) / px || 0, b: parseFloat(cs.paddingBottom) / px || 0, l: parseFloat(cs.paddingLeft) / px || 0 };
    if (Math.abs(x - gx) < 0.01 && Math.abs(y - gy) < 0.01 && dots) return;
    const old = [gx, gy];
    gx = x; gy = y; NX = Math.ceil(gx); NY = Math.ceil(gy); oy = (NY - gy) * 5;
    dots = createDots(NX, NY, oy);
    warp = createWarp(gx * 5, gy * 5, calm ? 0.35 : 1);
    if (game) resizeGame(game, gx * 5, gy * 5);
    if (old[0]) { shipPos.x *= gx / old[0]; shipPos.y *= gy / old[1]; } else { shipPos.x = gx * 2.5; shipPos.y = gy * 2.5; }
    if (input) input.reset();
  }

  // the heart's pixel size has nothing to do with the cells
  const shipPx = Math.max(3, Math.min(7, Math.round(cellPx * 0.22)));
  ship.style.setProperty('--px', shipPx + 'px');

  if (debugAllowed()) debug = createDebug(host, () => game, () => term);     // backtick opens the tuning panel; made first so its keys get ahead of the game's
  input = createInput(host, act);
  host.dataset.state = 'dive';
  bombBtn.hidden = true; chargeBtn.hidden = true; pauseBtn.hidden = true;
  // the deeper terminal shows its field from the first frame of the dive (the lift would otherwise hold it back)
  if (term.setFieldProgress) term.setFieldProgress(1);
  scores.list().then((l) => { table = l; });

  onHide = () => { if (document.hidden) { if (state === 'play') act('pause'); audio.drone(0); } last = 0; };
  onBlur = () => { input.reset(); if (state === 'play') act('pause'); };
  onFullscreen = () => { if (!document.fullscreenElement && state === 'play') act('pause'); };
  onResize = () => { if (state === 'title' && !lifting) { shipPos.x = gx * 2.5; shipPos.y = gy * 2.5; } };
  addEventListener('resize', onResize);
  addEventListener('blur', onBlur);
  document.addEventListener('visibilitychange', onHide);
  document.addEventListener('fullscreenchange', onFullscreen);
  screen.addEventListener('webglcontextlost', () => close(), true);
  host.addEventListener('contextmenu', (e) => e.preventDefault());

  host.focus({ preventScroll: true });
  raf = requestAnimationFrame(frame);
  ship.style.visibility = 'hidden';
  // one movement in: the page falls past into the glass while the deeper terminal rises to meet it from the same point
  const o = options.origin || { x: innerWidth / 2, y: innerHeight / 2 };
  host.style.setProperty('--ftg-ox', o.x + 'px');
  host.style.setProperty('--ftg-oy', o.y + 'px');
  host.style.setProperty('--ftg-dive', DIVE_MS + 'ms');
  if (calm) host.classList.add('ftg-calm');
  dive();
  requestAnimationFrame(() => requestAnimationFrame(() => host.classList.add('ftg-in')));
  setTimeout(() => {
    if (!current || closing) return;
    checkGrid();
    intro('title');
  }, calm ? 300 : DIVE_MS + 40);
  say(NAME + ' is starting.');

  Object.defineProperties(current, Object.getOwnPropertyDescriptors({
    get state() { return state; },
    get game() { return game; },
    get warp() { return warp; },
    get lifting() { return lifting; },
    get size() { return { gx, gy, NX, NY, cellPx }; },
    get field() { return term; },
  }));
  return current;
}

window.FaultyTerminalGame = { open, close: () => current && current.close() };
