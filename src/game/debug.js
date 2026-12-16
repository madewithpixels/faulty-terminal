/* Combat-test panel for the game. Not part of play: it only exists when asked for
   (FaultyTerminalConfig.gameDebug, ?ftgdebug in the address, or localStorage
   'ft-game-debug' = '1'), and then opens with the backtick key (Escape closes it).
   Sections are plain data, so the look-and-feel tuning can add its own later. */
import { TUNE, DEFAULTS, DEBUG, TYPES, PICKUPS, resetTune, debugSpawn, debugClear } from './sim.js';
import { LOOK, LOOK_DEFAULTS, FIELD, FIELD_DEFAULTS, FILTER_NAMES, resetLook, saveLook } from './look.js';

const KEY = 'ft-game-tune';

export function debugAllowed() {
  try {
    if ((window.FaultyTerminalConfig || {}).gameDebug) return true;
    if (/[?&]ftgdebug\b/.test(location.search)) return true;
    return localStorage.getItem('ft-game-debug') === '1';
  } catch (_) { return false; }
}

/* [key, label, min, max, step] */
const RULES = [
  ['Player', [
    ['playerSpeed', 'move speed', 30, 160, 1],
    ['shotSpeed', 'shot speed', 100, 400, 5],
    ['fireGap', 'seconds between shots', 0.03, 0.3, 0.005],
    ['startLives', 'lives (new game)', 1, 9, 1],
    ['startBombs', 'bombs (new game)', 0, 9, 1],
    ['bombMax', 'most bombs you can hold', 1, 9, 1],
    ['bombMercy', 'seconds dry before a bomb is dropped (0 = off)', 0, 180, 5],
    ['bombSpeed', 'bomb ring speed', 100, 600, 10],
  ]],
  ['Shield, pickups, hiders', [
    ['shieldMax', 'shield segments per life', 0, 3, 1],
    ['shieldGrace', 'grace after a hit (s)', 0.3, 3, 0.1],
    ['shieldPush', 'pop radius when hit', 0, 80, 1],
    ['pickupChance', 'shield drop chance per kill', 0, 1, 0.01],
    ['bombDropEvery', 'points between bomb pickups', 25000, 2000000, 25000],
    ['lifeDropEvery', 'points between extra-life pickups', 100000, 3000000, 50000],
    ['powerDropEvery', 'points between power pickups', 50000, 1000000, 25000],
    ['pickupLife', 'pickup lifetime (s)', 2, 30, 1],
    ['pickupMagnet', 'pickup magnet radius', 0, 60, 1],
    ['powerMax', 'cannon levels', 0, 3, 1],
    ['pierceBase', 'shot punches through (no power)', 0, 6, 1],
    ['piercePerPower', 'extra punch-through per power level', 0, 4, 1],
    ['spreadMax', 'bullet spread at full power (rad, 0 = parallel)', 0, 0.2, 0.0025],
    ['fireGapMax', 'fire gap at full power (x)', 0.4, 1.2, 0.05],
    ['dazeTime', 'fooled hider (s)', 0.2, 4, 0.1],
    ['dazeAlign', 'aim-away needed (1 = exact)', 0.1, 1, 0.05],
    ['dazeRange', 'hider trick range', 20, 160, 5],
  ]],
  ['Pressure', [
    ['enemySpeed', 'enemy pace', 0.4, 2.5, 0.05],
    ['spawnCap', 'opening enemy cap', 2, 60, 1],
    ['spawnRate', 'spawn rate', 0.2, 4, 0.05],
    ['waveRate', 'formation rate', 0.2, 4, 0.05],
    ['holeRate', 'black hole rate', 0.2, 4, 0.05],
  ]],
  ['Black holes', [
    ['holeHp', 'hit points', 4, 70, 1],
    ['holeMaxMass', 'swallows before it bursts', 4, 40, 1],
    ['holeG', 'gravity between holes', 0, 8000, 100],
    ['debrisG', 'gravity on loose dots', 0, 12000, 200],
    ['holeDrain', 'mass a shot takes out', 0, 2, 0.05],
    ['holeBonusMult', 'bonus per swallowed', 0, 2, 0.05],
    ['waveBase', 'implosion debris (base)', 0, 30, 1],
    ['wavePerMass', 'implosion debris per swallowed', 0, 6, 0.5],
    ['debrisSwirl', 'dots circle a hole (sideways pull)', 0, 3, 0.1],
    ['debrisLinger', 'dots in orbit fade slowly (1 = normal)', 0.05, 1, 0.05],
    ['holeFling', 'dots thrown when a hole is shot', 0, 4, 0.1],
  ]],
  ['Explosions', [
    ['burstScale', 'dots per kill (x)', 0.5, 5, 0.1],
    ['burstSpeed', 'dot speed (x)', 0.5, 3, 0.05],
    ['burstLife', 'dot lifetime (x)', 0.5, 4, 0.1],
  ]],
  ['Boss', [
    ['bossEvery', 'points between bosses (0 = none)', 0, 1500000, 25000],
    ['bossWarn', 'warning (s)', 1, 6, 0.5],
    ['bossHp', 'toughness of armour, eyes, core (x)', 0.3, 4, 0.1],
    ['bulletSpeed', 'bullet speed (x)', 0.4, 2.5, 0.05],
    ['bulletHit', 'how close a bullet must be to hurt', 0.6, 4, 0.1],
    ['bossBombDmg', 'bomb damage per pixel', 1, 8, 1],
    ['bossPoints', 'kill reward (x boss number)', 0, 20000, 500],
  ]],
  ['Anti-gravity mode', [
    ['chargePerKill', 'meter per kill', 0, 0.05, 0.001],
    ['chargePerSpark', 'charge per released debris', 0, 0.2, 0.005],
    ['gravTime', 'length on a full meter (s)', 4, 40, 1],
    ['gravMin', 'meter needed to switch on', 0.1, 1, 0.05],
    ['gravHard', 'enemy toughness (x)', 1, 3, 0.1],
    ['gravSpeed', 'enemy speed (x)', 1, 2, 0.05],
    ['gravShrapnel', 'shrapnel per kill', 0, 12, 1],
    ['gravCatch', 'catch radius', 8, 50, 1],
    ['gravPull', 'pull on loose shrapnel', 40, 400, 10],
    ['gravBlast', 'shrapnel blast speed', 80, 400, 10],
    ['gravPoints', 'points per caught piece', 0, 500, 10],
    ['gravShieldNeed', 'pieces for a shield segment', 1, 40, 1],
    ['gravMaxShrap', 'most pieces at once', 8, 120, 2],
  ]],
];

/* the look, as above: [key, label, min, max, step] */
const LOOK_ROWS = [
  ['Look: heart and objects', [
    ['heartInGrid', 'heart in the grid (1) or over glass (0)', 0, 1, 1],
    ['heartSat', 'heart saturation', 0.6, 2.5, 0.05],
    ['heartScale', 'heart size (dots per pixel)', 0.8, 2.5, 0.05],
    ['objectSat', 'enemy and pickup saturation', 0.6, 2.5, 0.05],
    ['clear', 'glass cleared round objects', 0, 1, 0.05],
    ['clearRadius', 'clear radius (cells)', 0, 3, 1],
    ['keyline', 'dark outline', 0, 1, 0.05],
    ['gaugeSize', 'shield and charge rings size', 0.8, 2.5, 0.05],
    ['hudSize', 'score panel size (pixels per dot)', 2, 12, 1],
  ]],
  ['Look: black holes', [
    ['holePixel', 'bend chunkiness (steps per cell, 0 = smooth)', 0, 8, 1],
    ['holeGlitch', 'torn rows and rim glitch', 0, 1.5, 0.05],
    ['holeDark', 'depth of the well', 0, 3, 0.1],
    ['holeRing', 'photon ring brightness', 0, 3, 0.1],
    ['holeMeter', 'collapse-meter letters (0 = off)', 0, 1, 1],
  ]],
];
const FIELD_ROWS = ['Look: the field (the terminal itself)', [
  ['mwpDensity', 'decoding glyphs (M, W, P)', 0, 0.6, 0.01],
  ['mwpGlitch', 'decode glitch', 0, 1, 0.05],
  ['glitchAmount', 'field glitch', 0, 2, 0.05],
  ['flickerAmount', 'field flicker', 0, 3, 0.05],
  ['brandMode', 'colour cycling (0 = one colour)', 0, 3, 1],
  ['brandStrength', 'colour cycling strength', 0, 1, 0.01],
  ['curvature', 'glass curvature (0 = flat)', 0, 0.5, 0.01],
]];

const CSS = `
.ftg-dbg{position:absolute;z-index:6;right:10px;top:calc(60px + env(safe-area-inset-top));width:262px;max-height:calc(100% - 80px);overflow:auto;
  padding:8px 10px 10px;background:rgba(8,18,22,.94);border:1px solid #366777;border-radius:6px;color:#e9f4f0;font:11px/1.45 ui-monospace,Menlo,Consolas,monospace;
  user-select:text;-webkit-user-select:text;touch-action:auto;cursor:default}
.ftg-dbg[hidden]{display:none}
.ftg-dbg h4{margin:10px 0 4px;font:inherit;font-weight:700;color:#3dc096;letter-spacing:.06em;text-transform:uppercase}
.ftg-dbg h4:first-child{margin-top:0}
.ftg-dbg .row{display:grid;grid-template-columns:1fr 54px;gap:2px 6px;align-items:center;margin:2px 0}
.ftg-dbg .row input[type=range]{grid-column:1 / 3;width:100%;margin:0;accent-color:#f28745}
.ftg-dbg .row output{text-align:right;color:#f28745}
.ftg-dbg .btns{display:flex;flex-wrap:wrap;gap:4px}
.ftg-dbg button{margin:0;padding:3px 7px;min-width:0;width:auto;height:auto;border:1px solid #366777;border-radius:4px;background:#13262c;color:#e9f4f0;font:inherit;cursor:pointer;letter-spacing:normal;text-transform:none}
.ftg-dbg button:hover{border-color:#3dc096}
.ftg-dbg button[aria-pressed=true]{background:#3dc096;color:#06120f;border-color:#3dc096}
.ftg-dbg label{display:flex;gap:6px;align-items:center}
`;

export function createDebug(host, game, getTerm = () => null) {
  const root = document.createElement('div');
  root.className = 'ftg-dbg';
  root.hidden = true;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Game tuning panel');
  const style = document.createElement('style');
  style.textContent = CSS;
  root.appendChild(style);

  // saved tuning from the last session
  try { Object.assign(TUNE, JSON.parse(localStorage.getItem(KEY) || '{}')); } catch (_) { /* none */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(TUNE)); } catch (_) { /* blocked */ } };

  const add = (tag, parent, text, cls) => {
    const n = document.createElement(tag);
    if (text) n.textContent = text;
    if (cls) n.className = cls;
    parent.appendChild(n);
    return n;
  };
  const btn = (parent, text, fn, toggle) => {
    const b = add('button', parent, text);
    b.type = 'button';
    b.addEventListener('click', () => {
      fn(b);
      if (toggle) b.setAttribute('aria-pressed', String(toggle()));
    });
    return b;
  };

  const sliders = [];
  const slider = (parent, store, key, label, min, max, step, onChange) => {
    const row = add('div', parent, '', 'row');
    add('span', row, label);
    const out = add('output', row);
    const input = add('input', row);
    input.type = 'range'; input.min = min; input.max = max; input.step = step;
    const paint = () => { input.value = store[key]; out.textContent = +(+store[key]).toFixed(3); };
    input.addEventListener('input', () => { store[key] = +input.value; out.textContent = +(+input.value).toFixed(3); if (onChange) onChange(); });
    paint();
    sliders.push(paint);
  };

  // run
  add('h4', root, 'Run');
  const run = add('div', root, '', 'btns');
  btn(run, 'god mode', () => { DEBUG.god = !DEBUG.god; }, () => DEBUG.god);
  btn(run, 'pause spawns', () => { DEBUG.noSpawn = !DEBUG.noSpawn; }, () => DEBUG.noSpawn);
  btn(run, 'freeze', () => { DEBUG.freeze = !DEBUG.freeze; }, () => DEBUG.freeze);
  btn(run, '+life', () => { const g = game(); if (g) g.lives++; });
  btn(run, 'full charge', () => { const g = game(); if (g) g.charge = 1; });
  btn(run, '+bomb', () => { const g = game(); if (g) g.bombs++; });
  btn(run, '+30s', () => { const g = game(); if (g) g.time += 30; });
  btn(run, 'clear', () => { const g = game(); if (g) debugClear(g); });

  // spawn
  add('h4', root, 'Spawn');
  const sp = add('div', root, '', 'btns');
  for (const type of Object.keys(TYPES)) {
    if (type === 'shard') continue;
    btn(sp, type, () => { const g = game(); if (g) debugSpawn(g, type, 1); });
  }
  btn(sp, 'hole', () => { const g = game(); if (g) debugSpawn(g, 'hole', 1); });
  btn(sp, 'boss', () => { const g = game(); if (g) debugSpawn(g, 'boss', 1); });
  for (const pk of PICKUPS) btn(sp, pk, () => { const g = game(); if (g) debugSpawn(g, pk, 1); });
  add('div', root, 'click = 1 · shift-click = 5').style.opacity = '.55';
  sp.addEventListener('click', (e) => {
    const g = game();
    if (!e.shiftKey || !g || e.target.tagName !== 'BUTTON') return;
    debugSpawn(g, e.target.textContent, 4);        // the plain click already added one
  });

  // rules
  for (const [title, rows] of RULES) {
    add('h4', root, title);
    for (const [key, label, min, max, step] of rows) slider(root, TUNE, key, label, min, max, step, save);
  }

  // enemy stats
  add('h4', root, 'Enemies (hit points)');
  for (const type of Object.keys(TYPES)) if (type !== 'spark') slider(root, TYPES[type], 'hp', type, 1, 12, 1);

  // the look: numbers the shader and the drawing read every frame; field settings go to the terminal itself
  for (const [title, rows] of LOOK_ROWS) {
    add('h4', root, title);
    for (const [key, label, min, max, step] of rows) slider(root, LOOK, key, label, min, max, step, saveLook);
  }
  add('h4', root, 'Console filter');
  {
    const row = add('div', root, '', 'row');
    add('span', row, 'palette for the game\'s own dots');
    const sel = add('select', row);
    sel.style.gridColumn = '1 / 3';
    FILTER_NAMES.forEach((n, i) => { const o = add('option', sel, n); o.value = i; });
    sel.value = LOOK.filter;
    sel.addEventListener('change', () => { LOOK.filter = +sel.value; saveLook(); });
    sliders.push(() => { sel.value = LOOK.filter; });
  }
  add('h4', root, FIELD_ROWS[0]);
  for (const [key, label, min, max, step] of FIELD_ROWS[1]) {
    slider(root, FIELD, key, label, min, max, step, () => { const t = getTerm(); if (t && t.setParam) t.setParam(key, FIELD[key]); saveLook(); });
  }

  // output
  add('h4', root, 'Settings');
  const out = add('div', root, '', 'btns');
  btn(out, 'reset', () => {
    resetTune(); save(); resetLook(); saveLook(); sliders.forEach((p) => p());
    const t = getTerm(); if (t && t.setParam) for (const [k, v] of Object.entries(FIELD)) t.setParam(k, v);
  });
  btn(out, 'copy changes', (b) => {
    const changed = {};
    for (const k of Object.keys(DEFAULTS)) if (TUNE[k] !== DEFAULTS[k]) changed[k] = TUNE[k];
    const look = {}, field = {};
    for (const k of Object.keys(LOOK_DEFAULTS)) if (LOOK[k] !== LOOK_DEFAULTS[k]) look[k] = LOOK[k];
    for (const k of Object.keys(FIELD_DEFAULTS)) if (FIELD[k] !== FIELD_DEFAULTS[k]) field[k] = FIELD[k];
    if (Object.keys(look).length) changed.look = look;
    if (Object.keys(field).length) changed.field = field;
    const text = JSON.stringify(changed, null, 2);
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(() => { b.textContent = 'copied'; setTimeout(() => { b.textContent = 'copy changes'; }, 1200); }).catch(() => {});
    console.info('[ft-game] tuning changes', changed);
  });

  host.appendChild(root);

  // keep the panel's clicks and keys away from the game's own input
  for (const type of ['pointerdown', 'pointermove', 'pointerup', 'keyup', 'contextmenu']) root.addEventListener(type, (e) => e.stopPropagation());
  root.addEventListener('contextmenu', (e) => e.stopPropagation(), true);
  root.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.code === 'Backquote' || e.code === 'Escape') { e.preventDefault(); toggle(false); host.focus({ preventScroll: true }); }
  });

  function toggle(on = root.hidden) {
    root.hidden = !on;
    if (on) sliders.forEach((p) => p());
  }
  // the game's own key handler listens on the window and swallows every key, so this must sit
  // on the window too, and be added before it (createDebug runs ahead of createInput)
  const onKey = (e) => {
    const close = e.code === 'Escape' && !root.hidden;
    if ((e.code !== 'Backquote' && !close) || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); e.stopImmediatePropagation();
    toggle(close ? false : root.hidden);
    if (close) host.focus({ preventScroll: true });
  };
  addEventListener('keydown', onKey, true);

  return {
    toggle,
    destroy() { removeEventListener('keydown', onKey, true); root.remove(); DEBUG.god = DEBUG.noSpawn = DEBUG.freeze = false; },
  };
}
