/* Game rules. No DOM, no WebGL: runs headless in Node for the tests.
   Units are terminal dots (five to a cell); positions are dots from the top-left.
   The cast is original; the behaviours follow the arena-shooter classics:
   drifters wander, seekers home, dodgers sidestep your fire, splitters break
   into orbiting shards, bouncers ricochet, worms trail invulnerable tails, and
   black holes drift, pull, orbit each other and merge. */
const TAU = Math.PI * 2;
/** Every number worth tuning lives here, so the debug panel can move them live. */
export const DEFAULTS = Object.freeze({
  playerSpeed: 82, shotSpeed: 210, fireGap: 0.08,
  startLives: 1, startBombs: 2, bombSpeed: 260,
  bombMax: 3,              // the most bombs you can hold; a pickup beyond that turns into points
  bombMercy: 60,           // seconds at zero bombs before the next kill drops one (0 = never)
  enemySpeed: 1.2,           // multiplies every enemy's pace
  spawnCap: 10,            // enemies allowed at the start (the cap grows with time)
  spawnRate: 1,            // single spawns per second, relative
  waveRate: 1,             // formations, relative
  holeRate: 2,             // black hole arrivals, relative
  holeG: 2600,             // gravity between black holes
  debrisG: 5200,           // gravity on loose dots
  holeHp: 22, holeMaxMass: 30,
  shieldMax: 3,            // segments per life
  shieldGrace: 1.4,        // seconds of safety after a segment goes
  shieldPush: 38,          // enemies this close pop when a segment goes
  pickupChance: 0.04,      // chance a kill drops a shield (lives, bombs and power are earned by score, below)
  lifeDropEvery: 1000000,  // score between extra-life pickups
  bombDropEvery: 150000,   // score between bomb pickups
  powerDropEvery: 250000,  // score between cannon power pickups
  pickupLife: 5,           // seconds before it fades
  pickupMagnet: 20,        // how near the heart draws it in
  powerMax: 3,             // cannon levels
  pierceBase: 0,           // enemies a shot passes through with no power
  piercePerPower: 1,       // ...and each power level adds this many
  spreadMax: 0.05,         // widest barrel angle at full power, radians (the original was 0.32)
  fireGapMax: 0.8,         // fire gap multiplier at full power (lower = faster)
  dazeTime: 1,           // how long a fooled hider stays fooled
  dazeAlign: 0.5,          // how directly away from a hider you must fire (1 = exactly away)
  dazeRange: 95,           // how far away the trick works
  holeDrain: 0.5,         // swallowed enemies a shot takes back out of a black hole
  holeBonusMult: 0.25,     // bonus per swallowed enemy, on top of the base (x1 + mass x this)
  waveBase: 16,            // debris released when a hole is destroyed...
  wavePerMass: 3.5,          // ...plus this many per swallowed enemy
  chargePerKill: 0.01,     // charge meter from an ordinary kill
  chargePerSpark: 0.035,   // charge meter from killing a piece of released debris
  gravTime: 14,            // seconds anti-gravity mode lasts on a full meter (it drains as it runs)
  gravMin: 0.5,            // the meter you need to switch it on (a part-full meter gives a shorter spell)
  gravHard: 1.6,           // enemies are this many times tougher while it is on
  gravSpeed: 1.35,         // ...and this much faster
  gravShrapnel: 4,         // pieces of shrapnel a kill throws while it is on
  gravCatch: 24,           // how near the heart catches a piece into orbit
  gravPull: 170,           // how hard the heart draws loose shrapnel in
  gravBlast: 210,          // speed of shrapnel let go with the bomb button
  gravPoints: 100,         // points per caught piece when you stand down
  gravShieldNeed: 12,      // pieces caught for standing down to also give a shield segment
  gravMaxShrap: 48,        // most pieces in the air at once
  bossEvery: 300000,       // score between boss fights (0 = none)
  bossWarn: 2.5,           // seconds of warning while it slides in
  bossHp: 1,               // toughness of its armour, eyes and core (x)
  bossPoints: 5000,        // reward for the kill (x the boss number)
  bossBombDmg: 2,          // damage a bomb ring does to each pixel it crosses
  bulletSpeed: 1,          // speed of everything it fires (x)
  bulletHit: 1.6,          // how close a bullet must come to the heart's centre to hurt
  burstScale: 2,           // how many dots a kill throws
  burstSpeed: 1.25,        // how fast they fly
  burstLife: 1.5,          // how long they last
  debrisSwirl: 1,          // sideways pull that lets loose dots circle a black hole instead of dropping in
  debrisLinger: 0.35,      // how slowly dots in orbit fade (1 = as fast as anywhere else)
  holeFling: 1.2,          // extra dots a hole spits out when it is shot
});
export const TUNE = { ...DEFAULTS };
export const resetTune = () => Object.assign(TUNE, DEFAULTS);
/** Switches for combat testing. Kept outside the game so they survive a restart. */
export const DEBUG = { god: false, noSpawn: false, freeze: false };

export const TYPES = {
  drift:  { hp: 1, r: 4.2, points: 25 },
  seek:   { hp: 1, r: 4.2, points: 50 },
  dodge:  { hp: 1, r: 4.5, points: 100 },
  split:  { hp: 1, r: 5,   points: 100 },
  shard:  { hp: 1, r: 3,   points: 50 },
  bounce: { hp: 1, r: 4,   points: 50 },
  worm:   { hp: 4, r: 3.8, points: 150 },
  spark:  { hp: 1, r: 2,   points: 10 },
  dasher: { hp: 1, r: 4,   points: 75 },     // stops, aims, then charges in a line
  mine:   { hp: 1, r: 4,   points: 75 },     // sits still; shot, it throws sparks
  brute:  { hp: 6, r: 6.5, points: 250 },    // slow and heavy
};
export const PICKUPS = ['shield', 'power', 'bomb', 'life'];

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function createGame(w, h, random = Math.random) {
  return {
    w, h, random,
    time: 0, score: 0, lives: TUNE.startLives, bombs: TUNE.startBombs, kills: 0, mult: 1, over: false,
    nextLifeDrop: TUNE.lifeDropEvery, nextBombDrop: TUNE.bombDropEvery, nextPowerDrop: TUNE.powerDropEvery, owed: [],
    player: { x: w / 2, y: h / 2, vx: 0, vy: 0, r: 3, inv: 2, dead: 0, aimX: 0, aimY: 1, angle: Math.PI / 2, shield: TUNE.shieldMax, power: 0, lastFire: -9 },
    shots: [], enemies: [], holes: [], parts: [], rings: [], pickups: [], events: [], charge: 0, gravT: 0, shrap: [], bullets: [], boss: null, bossN: 0, nextBoss: TUNE.bossEvery || Infinity,
    fireCd: 0, spawnCd: 1.2, holeCd: 22, waveCd: 9,
  };
}

export function resizeGame(g, w, h) {
  const sx = w / g.w, sy = h / g.h;
  if (g.boss) { g.boss.x *= sx; g.boss.homeY *= sy; g.boss.y *= sy; }
  for (const o of [g.player, ...g.shots, ...g.enemies, ...g.holes, ...g.parts, ...g.rings, ...g.pickups, ...g.bullets]) {
    o.x *= sx; o.y *= sy;
    if (o.tail) for (const t of o.tail) { t.x *= sx; t.y *= sy; }
  }
  g.w = w; g.h = h;
}

const emit = (g, type, x, y, extra) => g.events.push({ type, x, y, ...extra });

function spawnPoint(g, margin, clear) {
  let best = null, bestD = -1;
  for (let i = 0; i < 14; i++) {
    const p = { x: margin + g.random() * (g.w - margin * 2), y: margin + g.random() * (g.h - margin * 2) };
    const d = dist(p, g.player);
    if (d >= clear) return p;
    if (d > bestD) { best = p; bestD = d; }
  }
  return best;
}

export function addEnemy(g, type, x, y, warmup = 0.75) {
  const t = TYPES[type];
  const a = g.random() * TAU;
  const e = { type, x, y, vx: Math.cos(a), vy: Math.sin(a), hp: t.hp, r: t.r, age: 0, warm: warmup,
    clock: g.random() * TAU, spin: g.random() * TAU, flash: 0, dodge: 0 };
  if (type === 'worm') e.tail = Array.from({ length: 16 }, () => ({ x, y }));
  g.enemies.push(e);
  if (warmup > 0) emit(g, 'spawn', x, y, { kind: type });
  return e;
}

export function addHole(g, x, y, vx = 0, vy = 0) {
  const a = g.random() * TAU;
  const hole = { x, y, vx: vx || Math.cos(a) * 5, vy: vy || Math.sin(a) * 5, hp: TUNE.holeHp, mass: 0, r: 4.5, age: 0, warm: 1.4, flash: 0, spin: g.random() * TAU };
  g.holes.push(hole);
  emit(g, 'hole', x, y);
  return hole;
}

const holeR = (h) => 4.5 + Math.sqrt(h.mass) * 1.6;
const holeM = (h) => 3 + h.mass;

/** loose dots; hue: 0 raspberry 1 coral 2 teal 3 white */
function burst(g, x, y, hue, n, speed, life = 0.55) {
  n = Math.round(n * TUNE.burstScale); speed *= TUNE.burstSpeed; life *= TUNE.burstLife;
  for (let i = 0; i < n; i++) {
    const a = g.random() * TAU, s = speed * (0.25 + g.random() * 0.75);
    g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.5 + g.random() * 0.7), max: life, hue: typeof hue === 'function' ? hue(i) : hue });
  }
  if (g.parts.length > 2600) g.parts.splice(0, g.parts.length - 2600);
}

const HUE = { drift: 3, seek: 1, dodge: 2, split: 0, shard: 0, bounce: 1, worm: 2, spark: 3, dasher: 1, mine: 3, brute: 0 };

function addScore(g, points) {
  g.score += points * g.mult;
  // lives, bombs and cannon power are earned by score only: the next ordinary kill after each milestone drops one
  while (g.score >= g.nextBombDrop) { g.nextBombDrop += TUNE.bombDropEvery; g.owed.push('bomb'); }
  while (g.score >= g.nextLifeDrop) { g.nextLifeDrop += TUNE.lifeDropEvery; g.owed.push('life'); }
  while (g.score >= g.nextPowerDrop) { g.nextPowerDrop += TUNE.powerDropEvery; g.owed.push('power'); }
}

function killEnemy(g, e, scored) {
  if (e.dead) return;
  e.dead = true;
  burst(g, e.x, e.y, HUE[e.type], e.type === 'spark' ? 6 : 16, 75);
  if (e.tail) for (let i = 0; i < e.tail.length; i += 2) burst(g, e.tail[i].x, e.tail[i].y, 2, 2, 40);
  emit(g, 'kill', e.x, e.y, { kind: e.type });
  if (!scored) return;
  if (g.gravT > 0 && e.type !== 'spark' && e.type !== 'shard') spawnShrap(g, e.x, e.y, TUNE.gravShrapnel + (e.type === 'brute' ? 4 : 0));
  if (e.type === 'mine') {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + 0.4, sp = addEnemy(g, 'spark', e.x + Math.cos(a) * 3, e.y + Math.sin(a) * 3, 0);
      sp.vx = Math.cos(a) * 85; sp.vy = Math.sin(a) * 85;
    }
  }
  if (g.gravT <= 0 && g.charge < 1) {
    g.charge = Math.min(1, g.charge + (e.wave ? TUNE.chargePerSpark : TUNE.chargePerKill));
    if (g.charge >= 1) emit(g, 'chargeFull', g.player.x, g.player.y);
  }
  addScore(g, TYPES[e.type].points);
  if (e.type !== 'spark' && e.type !== 'shard') {
    const dry = g.bombs === 0 && TUNE.bombMercy > 0 && g.time - (g.bombClock || 0) > TUNE.bombMercy && !g.owed.includes('bomb') && !g.pickups.some((q) => q.type === 'bomb');
    if (dry) { addPickup(g, 'bomb', e.x, e.y); g.bombClock = g.time; }
    else if (g.owed.length) addPickup(g, g.owed.shift(), e.x, e.y);
    else if (g.random() < TUNE.pickupChance) addPickup(g, 'shield', e.x, e.y);
  }
  g.kills++;
  g.mult = Math.min(10, 1 + Math.floor(g.kills / 25));
  if (e.type === 'split') {
    for (let i = 0; i < 3; i++) {
      const s = addEnemy(g, 'shard', e.x, e.y, 0.15);
      s.clock = (i / 3) * TAU; s.cx = e.x; s.cy = e.y;
    }
  }
}

export function addPickup(g, type, x, y) {
  const a = g.random() * TAU;
  const q = { type, x, y, vx: Math.cos(a) * 14, vy: Math.sin(a) * 14, life: TUNE.pickupLife, age: 0 };
  g.pickups.push(q);
  emit(g, 'drop', x, y, { kind: type });
  return q;
}

function collect(g, q) {
  const p = g.player;
  q.life = 0;
  if (q.type === 'shield') { if (p.shield < TUNE.shieldMax) { p.shield++; emit(g, 'shieldUp', p.x, p.y); } else addScore(g, 250); }
  else if (q.type === 'power') { if (p.power < TUNE.powerMax) { p.power++; emit(g, 'power', p.x, p.y); } else addScore(g, 250); }
  else if (q.type === 'bomb') { if (g.bombs < TUNE.bombMax) { g.bombs++; g.bombClock = g.time; emit(g, 'bombUp', p.x, p.y); } else addScore(g, 250); }
  else if (q.type === 'life') { g.lives = Math.min(9, g.lives + 1); emit(g, 'life', p.x, p.y); }
  emit(g, 'pickup', q.x, q.y, { kind: q.type });
}

function stepPickups(g, dt) {
  const p = g.player;
  for (const q of g.pickups) {
    q.age += dt; q.life -= dt;
    q.x += q.vx * dt; q.y += q.vy * dt;
    q.vx *= Math.exp(-dt * 1.2); q.vy *= Math.exp(-dt * 1.2);
    if (q.x < 3 || q.x > g.w - 3) { q.vx *= -1; q.x = clamp(q.x, 3, g.w - 3); }
    if (q.y < 3 || q.y > g.h - 3) { q.vy *= -1; q.y = clamp(q.y, 3, g.h - 3); }
    for (const h of g.holes) {            // black holes eat what you were hoping for
      if (h.dead || h.warm > 0) continue;
      const dx = h.x - q.x, dy = h.y - q.y, d = Math.hypot(dx, dy) || 1, reach = 55 + h.mass * 4;
      if (d < h.r) { q.life = 0; break; }
      if (d < reach) { const f = 40 * (1 - d / reach) * dt; q.x += (dx / d) * f; q.y += (dy / d) * f; }
    }
    if (q.life <= 0 || p.dead > 0) continue;
    const d = dist(q, p);
    if (d < p.r + 4) collect(g, q);
    else if (d < TUNE.pickupMagnet) { const f = 70 * dt; q.x += ((p.x - q.x) / d) * f; q.y += ((p.y - q.y) / d) * f; }
  }
}

function killHole(g, hole, scored) {
  if (hole.dead) return;
  hole.dead = true;
  burst(g, hole.x, hole.y, (i) => i % 4, 90, 120, 0.9);
  g.rings.push({ x: hole.x, y: hole.y, r: 0, max: 50, speed: 140, harm: false });
  emit(g, 'holeKill', hole.x, hole.y, { mass: hole.mass });
  if (!scored) return;
  // the payoff for lasting it out: a bonus that grows with what it swallowed, and the debris it releases as it implodes
  addScore(g, Math.round((1000 + hole.mass * 150) * (1 + hole.mass * TUNE.holeBonusMult)));
  const n = TUNE.waveBase + Math.round(hole.mass * TUNE.wavePerMass);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + g.random() * 0.3, s = addEnemy(g, 'spark', hole.x + Math.cos(a) * 4, hole.y + Math.sin(a) * 4, 0);
    s.vx = Math.cos(a) * 95; s.vy = Math.sin(a) * 95; s.wave = true;
  }
  emit(g, 'wave', hole.x, hole.y, { kind: 'implosion' });
}

function overfeed(g, hole) {
  hole.dead = true;
  burst(g, hole.x, hole.y, (i) => i % 4, 120, 150, 1);
  g.rings.push({ x: hole.x, y: hole.y, r: 0, max: 70, speed: 160, harm: false });
  emit(g, 'burst', hole.x, hole.y);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU, s = addEnemy(g, 'spark', hole.x + Math.cos(a) * 4, hole.y + Math.sin(a) * 4, 0);
    s.vx = Math.cos(a) * 90; s.vy = Math.sin(a) * 90;
  }
}

/** A hit. A shield segment takes it if there is one; otherwise a life goes. */
function hurt(g) {
  const p = g.player;
  if (DEBUG.god || p.dead > 0) return;
  if (p.shield <= 0) return die(g);
  p.shield--;
  p.inv = TUNE.shieldGrace;
  for (const e of g.enemies) if (!e.dead && dist(e, p) < TUNE.shieldPush) killEnemy(g, e, false);
  g.rings.push({ x: p.x, y: p.y, r: 0, max: TUNE.shieldPush + 8, speed: 150, harm: false });
  burst(g, p.x, p.y, 2, 14, 70, 0.5);
  emit(g, 'shieldHit', p.x, p.y, { left: p.shield });
}

function die(g) {
  const p = g.player;
  g.lives--;
  g.gravT = 0; g.shrap = []; g.bullets = []; g.charge *= 0.5;
  p.power = Math.max(0, p.power - 1);
  g.kills = 0; g.mult = 1;
  // the heart comes apart into its own colours
  burst(g, p.x, p.y, (i) => i % 3, 90, 110, 1.1);
  emit(g, 'death', p.x, p.y);
  for (const e of g.enemies) killEnemy(g, e, false);
  for (const hole of g.holes) if (dist(hole, p) < 45) killHole(g, hole, false);
  g.shots.length = 0;
  p.dead = 3;             // until respawn(), or three seconds without one
  p.vx = p.vy = 0;
  if (g.lives <= 0) { g.over = true; emit(g, 'over', p.x, p.y); }
}

/** Bring the player back in the middle (called when the heart has re-formed). */
export function respawn(g) {
  const p = g.player;
  if (g.over || p.dead <= 0) return;
  p.dead = 0; p.inv = 2.2; p.vx = p.vy = 0; p.angle = Math.PI / 2; p.shield = TUNE.shieldMax;
  p.x = g.w / 2; p.y = g.h / 2;
  g.spawnCd = 1.2; g.waveCd = Math.max(g.waveCd, 5);
  emit(g, 'respawn', p.x, p.y);
}

function useBomb(g) {
  if (g.gravT > 0 && g.shrap.some((s) => s.orbit)) { releaseShrap(g); return; }       // the shrapnel is the ammunition: no bomb is spent
  if (g.bombs <= 0 || g.player.dead > 0 || g.rings.some((r) => r.harm)) return;
  g.bombs--; g.bombClock = g.time;
  g.rings.push({ x: g.player.x, y: g.player.y, r: 0, max: Math.hypot(g.w, g.h), speed: TUNE.bombSpeed, harm: true, hit: new Set() });
  g.bullets = [];
  emit(g, 'bomb', g.player.x, g.player.y);
}

/* ---- the boss: a big pixel invader made of cells that you chip away, firing patterns of slow bullets ---- */
// x body (1 hit), a armour, E eye (it fires from these), C core. Lose the core, or nearly everything, and it falls.
export const BOSS_ART = [
  '...x.......x...',
  '....x.....x....',
  '..xaxxxxxxxax..',
  '.xxxxxxxxxxxxx.',
  'xxxExxxxxxxExxx',
  'xaxxxxxCxxxxxax',
  'x.xxxxxxxxxxx.x',
  'x.x.xxxxxxx.x.x',
  '...xx.....xx...',
];
const BOSS_HP = { x: 1, a: 3, E: 4, C: 8 };
const BOSS_PTS = { x: 20, a: 60, E: 150, C: 0 };

export function spawnBoss(g) {
  if (g.boss) return;
  const n = ++g.bossN, scale = (1 + (n - 1) * 0.6) * TUNE.bossHp;
  const ps = clamp(g.w / 42, 2.6, 5), cols = BOSS_ART[0].length, rows = BOSS_ART.length;
  const cells = [], grid = new Array(cols * rows).fill(null);
  BOSS_ART.forEach((row, j) => [...row].forEach((ch, i) => {
    if (ch === '.') return;
    const c = { i, j, ch, hp: Math.max(1, Math.ceil(BOSS_HP[ch] * (ch === 'x' ? 1 : scale))), flash: 0 };
    cells.push(c); grid[j * cols + i] = c;
  }));
  for (const e of g.enemies) killEnemy(g, e, false);          // a clean stage
  for (const h of g.holes) killHole(g, h, false);
  g.boss = { n, ps, cols, rows, cells, grid, total: cells.length, x: g.w / 2, y: -rows * ps, homeY: rows * ps / 2 + 12, warm: TUNE.bossWarn, t: 0,
    spin: 0, cdAim: 1.2, cdRing: 3.2, cdSpiral: 0, cdRain: 0, phase: 1, shake: 0 };
  emit(g, 'bossWarn', g.w / 2, g.h / 2);
}

export const cellWorld = (b, c) => ({ x: b.x + (c.i + 0.5 - b.cols / 2) * b.ps, y: b.y + (c.j + 0.5 - b.rows / 2) * b.ps });
const cellAt = (b, x, y) => {
  const i = Math.floor((x - b.x) / b.ps + b.cols / 2), j = Math.floor((y - b.y) / b.ps + b.rows / 2);
  return i < 0 || j < 0 || i >= b.cols || j >= b.rows ? null : b.grid[j * b.cols + i];
};

function removeCell(g, c, scored) {
  const b = g.boss, w = cellWorld(b, c);
  b.grid[c.j * b.cols + c.i] = null;
  b.cells.splice(b.cells.indexOf(c), 1);
  burst(g, w.x, w.y, c.ch === 'E' ? 3 : c.ch === 'C' ? 0 : c.ch === 'a' ? 2 : 1, c.ch === 'x' ? 5 : 9, 60, 0.7);
  if (scored) { addScore(g, BOSS_PTS[c.ch]); if (g.gravT <= 0 && g.charge < 1) g.charge = Math.min(1, g.charge + TUNE.chargePerKill * 0.6); }
  emit(g, 'kill', w.x, w.y, { kind: 'chip' });
}

/** pixels no longer joined to the core fall away */
function dropOrphans(g) {
  const b = g.boss, core = b.cells.find((c) => c.ch === 'C');
  const seed = core || b.cells[0];
  if (!seed) return;
  const seen = new Set([seed]), stack = [seed];
  while (stack.length) {
    const c = stack.pop();
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const i = c.i + di, j = c.j + dj;
      if (i < 0 || j < 0 || i >= b.cols || j >= b.rows) continue;
      const nb = b.grid[j * b.cols + i];
      if (nb && !seen.has(nb)) { seen.add(nb); stack.push(nb); }
    }
  }
  for (const c of [...b.cells]) if (!seen.has(c)) removeCell(g, c, true);
}

function damageCell(g, c, dmg) {
  const b = g.boss;
  c.hp -= dmg; c.flash = 0.08;
  if (c.hp > 0) return 1;
  removeCell(g, c, true);
  if (c.ch === 'C' || b.cells.length < b.total * 0.08) return killBoss(g), 2;
  dropOrphans(g);
  if (b.cells.length < b.total * 0.08) killBoss(g);
  return 2;
}

/** 0 nothing there, 1 a pixel took a hit, 2 a pixel broke */
function chipBoss(g, x, y, dmg) {
  const b = g.boss;
  if (!b || b.warm > 0) return 0;
  const c = cellAt(b, x, y);
  if (!c) return 0;
  const r = damageCell(g, c, dmg);
  if (r === 1) emit(g, 'hit', x, y);
  return r;
}

function killBoss(g) {
  const b = g.boss;
  if (!b) return;
  for (const c of [...b.cells]) removeCell(g, c, false);
  addScore(g, TUNE.bossPoints * b.n);
  g.boss = null; g.bullets = [];
  g.charge = 1;
  g.nextBoss = g.score + TUNE.bossEvery;
  for (const [k, type] of ['life', 'bomb', 'shield'].entries()) {
    const q = addPickup(g, type, b.x + (k - 1) * 12, b.y + 4);
    if (q) { q.life = TUNE.pickupLife * 2; }
  }
  burst(g, b.x, b.y, (i) => i % 4, 160, 140, 1.1);
  emit(g, 'bossDown', b.x, b.y);
}

function fire(g, x, y, ang, speed, hue = 1) {
  if (g.bullets.length >= 420) return;
  const s = speed * TUNE.bulletSpeed;
  g.bullets.push({ x, y, vx: Math.cos(ang) * s, vy: Math.sin(ang) * s, life: 14, hue });
}

function stepBoss(g, dt) {
  const b = g.boss;
  if (!b) return;
  for (const c of b.cells) if (c.flash > 0) c.flash -= dt;
  b.t += dt;
  const p = g.player, W = b.cols * b.ps, H = b.rows * b.ps;
  if (b.warm > 0) {                                  // sliding in, untouchable and silent
    b.warm -= dt;
    const k = 1 - clamp(b.warm / TUNE.bossWarn, 0, 1), e = k * k * (3 - 2 * k);
    b.x = g.w / 2; b.y = -H / 2 + (b.homeY + H / 2) * e;
    return;
  }
  const frac = b.cells.length / b.total;
  b.phase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
  const L = 1 + (b.n - 1) * 0.35, amp = Math.max(0, (g.w - W) / 2 - 6);
  b.x = g.w / 2 + Math.sin(b.t * (0.5 + b.phase * 0.18)) * amp;
  b.y = b.homeY + (b.phase - 1) * 5 + Math.sin(b.t * 1.3) * 2.5;
  // the body hurts to touch
  if (p.dead <= 0 && p.inv <= 0 && cellAt(b, p.x, p.y)) hurt(g);
  if (p.dead > 0) return;
  const eyes = b.cells.filter((c) => c.ch === 'E').map((c) => cellWorld(b, c));
  const core = b.cells.find((c) => c.ch === 'C'), mid = core ? cellWorld(b, core) : { x: b.x, y: b.y };
  if (!eyes.length) eyes.push(mid);

  b.cdAim -= dt;                                       // aimed fans from the eyes
  if (b.cdAim <= 0) {
    b.cdAim = 2.1 - b.phase * 0.35;
    const count = 3 + (b.phase > 1 ? 2 : 0) + Math.floor(L - 1);
    for (const e of eyes) {
      const base = Math.atan2(p.y - e.y, p.x - e.x);
      for (let k = 0; k < count; k++) fire(g, e.x, e.y, base + (k - (count - 1) / 2) * 0.17, 44 + b.phase * 8, 3);
    }
    emit(g, 'bossFire', mid.x, mid.y);
  }
  b.cdRing -= dt;                                      // rings with a gap you can slip through
  if (b.cdRing <= 0) {
    b.cdRing = 4.4 - b.phase * 0.55;
    const n = Math.round((14 + b.phase * 6) * L), gapA = g.random() * TAU, off = g.random() * TAU;
    for (let k = 0; k < n; k++) {
      const a = off + (k / n) * TAU;
      if (Math.abs(Math.atan2(Math.sin(a - gapA), Math.cos(a - gapA))) < 0.42) continue;
      fire(g, mid.x, mid.y, a, 32 + b.phase * 4, 1);
    }
    emit(g, 'bossFire', mid.x, mid.y);
  }
  if (b.phase >= 2) {                                  // spirals
    b.spin += dt * (1.5 + b.phase * 0.5);
    b.cdSpiral -= dt;
    while (b.cdSpiral <= 0) {
      b.cdSpiral += b.phase === 2 ? 0.12 : 0.085;
      const arms = b.phase === 2 ? 2 : 3;
      for (let k = 0; k < arms; k++) fire(g, mid.x, mid.y, b.spin + (k * TAU) / arms, 38, 0);
    }
  }
  if (b.phase >= 3) {                                  // a curtain from the top edge
    b.cdRain -= dt;
    while (b.cdRain <= 0) { b.cdRain += 0.16 / L; fire(g, 3 + g.random() * (g.w - 6), 0, Math.PI / 2, 38, 2); }
  }
}

function stepBullets(g, dt) {
  if (!g.bullets.length) return;
  const p = g.player, hitR = TUNE.bulletHit;
  for (const q of g.bullets) {
    q.x += q.vx * dt; q.y += q.vy * dt; q.life -= dt;
    if (q.x < -4 || q.y < -4 || q.x > g.w + 4 || q.y > g.h + 4) q.life = 0;
    if (q.life <= 0 || p.dead > 0) continue;
    const d = Math.hypot(q.x - p.x, q.y - p.y);
    if (g.gravT > 0 && d < TUNE.gravCatch * 0.8 && g.shrap.length < TUNE.gravMaxShrap) {      // anti-gravity eats bullets into the orbit
      q.life = 0;
      g.shrap.push({ x: q.x, y: q.y, vx: 0, vy: 0, life: 7, hue: q.hue, orbit: true, a: Math.atan2(q.y - p.y, q.x - p.x), r: d, rt: 10 + (g.shrap.length % 4) * 3.5, w: 3.2 });
      emit(g, 'catch', q.x, q.y);
    } else if (p.inv <= 0 && d < hitR) { q.life = 0; hurt(g); }
  }
  g.bullets = g.bullets.filter((q) => q.life > 0);
}

/* ---- the director: single spawns plus formations ---- */
function edgeLine(g, type, n) {
  const side = Math.floor(g.random() * 4), m = 6;
  for (let i = 0; i < n; i++) {
    const k = (i + 0.5) / n;
    const x = side < 2 ? m + k * (g.w - m * 2) : side === 2 ? m : g.w - m;
    const y = side < 2 ? (side === 0 ? m : g.h - m) : m + k * (g.h - m * 2);
    const e = addEnemy(g, type, x, y, 0.9);
    e.vx = side === 2 ? 1 : side === 3 ? -1 : 0; e.vy = side === 0 ? 1 : side === 1 ? -1 : 0;
  }
}
function corners(g, type, n) {
  const m = 8;
  for (const [cx, cy] of [[m, m], [g.w - m, m], [m, g.h - m], [g.w - m, g.h - m]]) {
    if (Math.hypot(cx - g.player.x, cy - g.player.y) < 40) continue;
    for (let i = 0; i < n; i++) addEnemy(g, type, cx + (g.random() - 0.5) * 10, cy + (g.random() - 0.5) * 10, 0.9);
  }
}
function ring(g, type, n, radius) {
  const p = g.player;
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    addEnemy(g, type, clamp(p.x + Math.cos(a) * radius, 4, g.w - 4), clamp(p.y + Math.sin(a) * radius, 4, g.h - 4), 1.2);
  }
}

function director(g, dt) {
  if (g.player.dead > 0 || DEBUG.noSpawn) return;
  if (!g.boss && TUNE.bossEvery > 0 && g.score >= g.nextBoss) spawnBoss(g);
  if (g.boss) {              // during a boss fight the field is nearly empty: a little fodder, no holes, no formations
    g.spawnCd -= dt;
    if (g.spawnCd <= 0 && g.enemies.length < 5) {
      g.spawnCd = 2.4;
      const at = spawnPoint(g, 8, 45);
      addEnemy(g, g.random() < 0.5 ? 'drift' : 'seek', at.x, at.y);
    }
    return;
  }
  const area = clamp((g.w * g.h) / 50000, 0.6, 1.3);
  const t = g.time;
  const cap = Math.round(Math.min(90, TUNE.spawnCap + t / 3) * area);
  g.spawnCd -= dt;
  if (g.spawnCd <= 0 && g.enemies.length < cap) {
    g.spawnCd = Math.max(0.3, 1.5 - t * 0.008) / area / TUNE.spawnRate;
    const pool = ['drift', 'drift', 'seek', 'seek', 'seek'];
    if (t > 12) pool.push('dodge', 'dodge');
    if (t > 22) pool.push('split');
    if (t > 35) pool.push('dasher');
    if (t > 45) pool.push('mine');
    if (t > 50) pool.push('worm');
    if (t > 65) pool.push('brute');
    const type = pool[Math.floor(g.random() * pool.length)];
    const n = type === 'worm' || type === 'brute' || type === 'mine' ? 1 : 1 + Math.floor(g.random() * Math.min(4, 1 + t / 30));
    const at = spawnPoint(g, 8, 45);
    for (let i = 0; i < n; i++) addEnemy(g, type, clamp(at.x + (g.random() - 0.5) * 14, 4, g.w - 4), clamp(at.y + (g.random() - 0.5) * 14, 4, g.h - 4));
  }
  g.waveCd -= dt;
  if (g.waveCd <= 0 && g.enemies.length < cap) {
    g.waveCd = Math.max(6, 16 - t * 0.04) / TUNE.waveRate;
    const waves = ['corners'];
    if (t > 25) waves.push('ring');
    if (t > 70) waves.push('swarm');
    const w = waves[Math.floor(g.random() * waves.length)];
    const k = Math.min(1, t / 180);
    if (w === 'corners') corners(g, g.random() < 0.5 ? 'seek' : 'drift', 3 + Math.round(k * 4));
    else if (w === 'ring') ring(g, g.random() < 0.6 ? 'drift' : 'seek', 10 + Math.round(k * 10), 52);
    else { const at = spawnPoint(g, 12, 70); for (let i = 0; i < 10 + k * 8; i++) addEnemy(g, g.random() < 0.5 ? 'dodge' : 'seek', at.x + (g.random() - 0.5) * 20, at.y + (g.random() - 0.5) * 20); }
    emit(g, 'wave', g.w / 2, g.h / 2, { kind: w });
  }
  g.holeCd -= dt;
  const most = t > 140 ? 3 : t > 70 ? 2 : 1;
  if (g.holeCd <= 0 && g.holes.length < most) {
    g.holeCd = Math.max(12, 26 - t * 0.04) / TUNE.holeRate;
    const other = g.holes.find((h) => h.warm <= 0);
    if (other && g.random() < 0.65) {
      // a partner, thrown into orbit around the first
      const a = g.random() * TAU, d = 30 + g.random() * 14;
      const x = clamp(other.x + Math.cos(a) * d, 12, g.w - 12), y = clamp(other.y + Math.sin(a) * d, 12, g.h - 12);
      const dd = Math.hypot(x - other.x, y - other.y) || 1, v = Math.sqrt((TUNE.holeG * (holeM(other) + 3)) / dd) * 0.75;
      addHole(g, x, y, other.vx - ((y - other.y) / dd) * v, other.vy + ((x - other.x) / dd) * v);
    } else {
      const at = spawnPoint(g, 18, 50);
      addHole(g, at.x, at.y);
    }
  }
}

function moveEnemy(g, e, dt) {
  const p = g.player;
  const tx = p.dead > 0 ? g.w / 2 : p.x, ty = p.dead > 0 ? g.h / 2 : p.y;
  const dx = tx - e.x, dy = ty - e.y, d = Math.hypot(dx, dy) || 1;
  const ux = dx / d, uy = dy / d;
  const pace = (1 + Math.min(0.7, g.time / 260)) * TUNE.enemySpeed * (g.gravT > 0 ? TUNE.gravSpeed : 1);
  e.spin += dt * 3;
  switch (e.type) {
    case 'drift': {          // wanders on slow curves, spinning
      e.clock += (g.random() - 0.5) * 6 * dt;
      const a = Math.atan2(e.vy, e.vx) + Math.sin(e.clock) * 1.6 * dt;
      e.vx = Math.cos(a); e.vy = Math.sin(a);
      e.x += e.vx * 16 * pace * dt; e.y += e.vy * 16 * pace * dt;
      break;
    }
    case 'seek': {           // homes in, breathing
      const s = (22 + Math.sin(e.age * 5) * 4) * pace;
      e.vx += (ux - e.vx) * Math.min(1, dt * 4); e.vy += (uy - e.vy) * Math.min(1, dt * 4);
      e.x += e.vx * s * dt; e.y += e.vy * s * dt;
      break;
    }
    case 'dodge': {          // homes in, sidesteps shots on their way to it; fire away from it and it is fooled
      if (e.daze > 0) e.daze -= dt;
      else if (p.dead <= 0 && g.time - p.lastFire < 0.2 && d < TUNE.dazeRange && p.aimX * ux + p.aimY * uy > TUNE.dazeAlign) {
        e.daze = TUNE.dazeTime; e.dodge = 0;
        emit(g, 'fooled', e.x, e.y);
      }
      if (e.daze > 0) {      // looking the wrong way: slow and wobbling, no sidestep
        e.x += (ux * 9 + Math.cos(e.age * 14) * 14) * dt; e.y += (uy * 9 + Math.sin(e.age * 11) * 14) * dt;
        break;
      }
      let threat = null;
      for (const s of g.shots) {
        const sx = e.x - s.x, sy = e.y - s.y, sd = Math.hypot(sx, sy);
        if (sd > 30) continue;
        const sv = Math.hypot(s.vx, s.vy) || 1;
        if ((sx * s.vx + sy * s.vy) / (sd * sv) > 0.8) { threat = s; break; }
      }
      if (threat && e.dodge <= 0) {
        const sv = Math.hypot(threat.vx, threat.vy) || 1, side = (e.x - threat.x) * -threat.vy + (e.y - threat.y) * threat.vx > 0 ? 1 : -1;
        e.dvx = (-threat.vy / sv) * side; e.dvy = (threat.vx / sv) * side; e.dodge = 0.22;
      }
      if (e.dodge > 0) { e.dodge -= dt; e.x += e.dvx * 95 * dt; e.y += e.dvy * 95 * dt; }
      else { e.x += ux * 24 * pace * dt; e.y += uy * 24 * pace * dt; }
      break;
    }
    case 'split':
      e.x += (ux * 20 + Math.cos(e.age * 2) * 8) * pace * dt; e.y += (uy * 20 + Math.sin(e.age * 2.4) * 8) * pace * dt;
      break;
    case 'shard': {          // circles a centre that homes in
      e.cx = (e.cx ?? e.x) + ux * 30 * pace * dt; e.cy = (e.cy ?? e.y) + uy * 30 * pace * dt;
      e.clock += dt * 7;
      const r = Math.min(7, 2 + e.age * 12);
      e.x = e.cx + Math.cos(e.clock) * r; e.y = e.cy + Math.sin(e.clock) * r;
      break;
    }
    case 'bounce': {         // straight lines, off the walls
      if (!e.vx && !e.vy) { e.vx = 1; }
      const m = Math.hypot(e.vx, e.vy) || 1;
      e.x += (e.vx / m) * 44 * pace * dt; e.y += (e.vy / m) * 44 * pace * dt;
      break;
    }
    case 'worm': {           // slithers after you; the tail follows the head
      e.clock += dt * 5;
      const a = Math.atan2(uy, ux) + Math.sin(e.clock) * 0.9;
      e.x += Math.cos(a) * 26 * pace * dt; e.y += Math.sin(a) * 26 * pace * dt;
      let lx = e.x, ly = e.y;
      for (const t of e.tail) {
        const ox = t.x - lx, oy = t.y - ly, od = Math.hypot(ox, oy);
        if (od > 2.2) { t.x = lx + (ox / od) * 2.2; t.y = ly + (oy / od) * 2.2; }
        lx = t.x; ly = t.y;
      }
      break;
    }
    case 'dasher': {         // creeps, stops and aims (a line shows it), then charges
      e.clock += dt;
      if (e.mode === undefined) { e.mode = 0; e.t = 1.4 + g.random() * 1.2; }
      e.t -= dt;
      if (e.mode === 0) { e.x += ux * 13 * pace * dt; e.y += uy * 13 * pace * dt; if (e.t <= 0) { e.mode = 1; e.t = 0.6; } }
      else if (e.mode === 1) { e.dx = ux; e.dy = uy; if (e.t <= 0) { e.mode = 2; e.t = 0.5; } }
      else { e.x += e.dx * 150 * dt; e.y += e.dy * 150 * dt; if (e.t <= 0) { e.mode = 0; e.t = 1.6 + g.random() * 1.2; } }
      break;
    }
    case 'mine':
      e.x += Math.cos(e.clock) * 2 * dt; e.y += Math.sin(e.clock * 0.8) * 2 * dt;
      break;
    case 'brute':
      e.vx += (ux - e.vx) * Math.min(1, dt * 1.5); e.vy += (uy - e.vy) * Math.min(1, dt * 1.5);
      e.x += e.vx * 12 * pace * dt; e.y += e.vy * 12 * pace * dt;
      break;
    case 'spark': {          // fast, jittery homing
      e.vx += (ux * 70 - e.vx) * dt * 2.5 + (g.random() - 0.5) * 120 * dt;
      e.vy += (uy * 70 - e.vy) * dt * 2.5 + (g.random() - 0.5) * 120 * dt;
      e.x += e.vx * dt; e.y += e.vy * dt;
      break;
    }
  }
  if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx); }
  if (e.x > g.w - e.r) { e.x = g.w - e.r; e.vx = -Math.abs(e.vx); }
  if (e.y < e.r) { e.y = e.r; e.vy = Math.abs(e.vy); }
  if (e.y > g.h - e.r) { e.y = g.h - e.r; e.vy = -Math.abs(e.vy); }
  if (e.type === 'shard') { e.cx = clamp(e.cx, 4, g.w - 4); e.cy = clamp(e.cy, 4, g.h - 4); }
}

function stepHoles(g, dt) {
  const p = g.player;
  const live = g.holes.filter((h) => !h.dead && h.warm <= 0);
  // pairs attract; close pairs merge
  for (let i = 0; i < live.length; i++) for (let j = i + 1; j < live.length; j++) {
    const a = live[i], b = live[j];
    if (a.dead || b.dead) continue;
    const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy + 30, d = Math.sqrt(d2);
    if (d < (holeR(a) + holeR(b)) * 0.75) {
      const ma = holeM(a), mb = holeM(b), m = ma + mb;
      a.x = (a.x * ma + b.x * mb) / m; a.y = (a.y * ma + b.y * mb) / m;
      a.vx = (a.vx * ma + b.vx * mb) / m; a.vy = (a.vy * ma + b.vy * mb) / m;
      a.mass += b.mass + 3; a.hp = Math.min(70, a.hp + b.hp); a.flash = 0.3;
      b.dead = true;
      burst(g, a.x, a.y, (k) => k % 4, 50, 90, 0.8);
      g.rings.push({ x: a.x, y: a.y, r: 0, max: 60, speed: 120, harm: false });
      emit(g, 'merge', a.x, a.y);
      continue;
    }
    const f = TUNE.holeG / d2;
    a.vx += (dx / d) * f * holeM(b) * dt; a.vy += (dy / d) * f * holeM(b) * dt;
    b.vx -= (dx / d) * f * holeM(a) * dt; b.vy -= (dy / d) * f * holeM(a) * dt;
  }
  for (const h of g.holes) {
    h.age += dt;
    h.flash = Math.max(0, h.flash - dt);
    h.spin += dt * (1.2 + h.mass * 0.15);
    if (h.dead) continue;
    if (h.warm > 0) { h.warm -= dt; continue; }
    h.r = holeR(h);
    // drift, gently slowed, off the walls
    const sp = Math.hypot(h.vx, h.vy), cap = 40;
    if (sp > cap) { h.vx *= cap / sp; h.vy *= cap / sp; }
    h.vx *= Math.exp(-dt * 0.08); h.vy *= Math.exp(-dt * 0.08);
    h.x += h.vx * dt; h.y += h.vy * dt;
    const m = h.r + 4;
    if (h.x < m) { h.x = m; h.vx = Math.abs(h.vx); }
    if (h.x > g.w - m) { h.x = g.w - m; h.vx = -Math.abs(h.vx); }
    if (h.y < m) { h.y = m; h.vy = Math.abs(h.vy); }
    if (h.y > g.h - m) { h.y = g.h - m; h.vy = -Math.abs(h.vy); }

    const reach = 55 + h.mass * 4;
    const pull = (o, strength) => {
      const dx = h.x - o.x, dy = h.y - o.y, d = Math.hypot(dx, dy) || 1;
      if (d < reach) { const f = strength * (1 - d / reach) * dt; o.x += (dx / d) * f; o.y += (dy / d) * f; }
      return d;
    };
    if (p.dead <= 0) {
      const d = pull(p, 46 + h.mass * 1.5);
      if (d < h.r * 0.7 + 1 && p.inv <= 0) hurt(g);
    }
    for (const e of g.enemies) {
      if (e.dead || e.warm > 0) continue;
      if (pull(e, 45) < h.r && !h.dead) {
        e.dead = true;
        h.mass++; h.flash = 0.12;
        burst(g, h.x, h.y, HUE[e.type], 8, 30);
        emit(g, 'swallow', h.x, h.y);
        if (h.mass >= TUNE.holeMaxMass) overfeed(g, h);
      }
    }
    for (const s of g.shots) {
      const dx = h.x - s.x, dy = h.y - s.y, d = Math.hypot(dx, dy) || 1;
      if (d < reach) { const f = 520 * (1 - d / reach) * dt; s.vx += (dx / d) * f; s.vy += (dy / d) * f; }
    }
    // a steady stream of dots thrown into orbit, spiralling down the drain
    h.feed = (h.feed || 0) + dt * (26 + h.mass * 3);
    while (h.feed >= 1 && g.parts.length < 900) {
      h.feed--;
      const a = g.random() * TAU, r = h.r * 2 + g.random() * (reach * 0.55), v = Math.sqrt((TUNE.debrisG * holeM(h) / 3) / r) * (0.85 + g.random() * 0.3);
      g.parts.push({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, vx: h.vx - Math.sin(a) * v, vy: h.vy + Math.cos(a) * v,
        life: 2.4, max: 2.4, hue: g.random() < 0.15 ? 3 : Math.floor(g.random() * 3), debris: true });
    }
  }
}

/* ---- anti-gravity mode: tougher, faster enemies that throw shrapnel, which the heart catches in orbit ---- */
const orbiting = (g) => g.shrap.reduce((n, s) => n + (s.orbit ? 1 : 0), 0);

function startGrav(g) {
  const p = g.player;
  g.gravT = TUNE.gravTime * g.charge;
  emit(g, 'gravOn', p.x, p.y);
}

/** Stand down: what is in orbit is banked for points, and enough of it mends a shield segment. */
function endGrav(g) {
  const p = g.player, n = orbiting(g);
  g.gravT = 0; g.charge = 0;
  g.shrap = [];
  if (n) {
    addScore(g, n * TUNE.gravPoints);
    if (n >= TUNE.gravShieldNeed) { if (p.shield < TUNE.shieldMax) { p.shield++; emit(g, 'shieldUp', p.x, p.y); } else addScore(g, 500); }
  }
  emit(g, 'gravOff', p.x, p.y, { n });
}

function stepGrav(g, dt) {
  g.gravT -= dt;
  g.charge = Math.max(0, g.gravT / TUNE.gravTime);
  if (g.gravT <= 0) endGrav(g);
}

function spawnShrap(g, x, y, n) {
  for (let i = 0; i < n; i++) {
    const a = g.random() * TAU, s = 30 + g.random() * 50;
    g.shrap.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 7, hue: Math.floor(g.random() * 4), orbit: false, a: 0, r: 0, w: 0 });
  }
  if (g.shrap.length > TUNE.gravMaxShrap) {                // the oldest loose pieces give way
    let extra = g.shrap.length - TUNE.gravMaxShrap;
    g.shrap = g.shrap.filter((s) => { if (extra > 0 && !s.orbit) { extra--; return false; } return true; });
  }
}

function stepShrap(g, dt) {
  if (!g.shrap.length) return;
  const p = g.player, alive = p.dead <= 0 && g.gravT > 0;
  let slot = 0;
  for (const s of g.shrap) {
    if (s.orbit) {
      s.a += s.w * dt;
      s.r += (s.rt - s.r) * Math.min(1, dt * 6);
      s.x = p.x + Math.cos(s.a) * s.r; s.y = p.y + Math.sin(s.a) * s.r;
      slot++;
      continue;
    }
    s.life -= dt;
    const dx = p.x - s.x, dy = p.y - s.y, d = Math.hypot(dx, dy) || 1;
    if (alive) { const f = TUNE.gravPull * dt * (0.4 + Math.min(1.6, 60 / d)); s.vx += (dx / d) * f; s.vy += (dy / d) * f; }
    const drag = Math.exp(-dt * 1.6); s.vx *= drag; s.vy *= drag;
    s.x += s.vx * dt; s.y += s.vy * dt;
    if (alive && d < TUNE.gravCatch) {                      // caught: it joins the ring round the heart
      s.orbit = true; s.a = Math.atan2(s.y - p.y, s.x - p.x); s.r = d;
      s.rt = 10 + (slot++ % 4) * 3.5; s.w = (3.2 - (s.rt - 10) * 0.12) * (s.hue % 2 ? 1 : 1);
      emit(g, 'catch', s.x, s.y);
    }
  }
  g.shrap = g.shrap.filter((s) => s.orbit || s.life > 0);
}

/** the bomb button while shrapnel circles the heart: every piece flies outwards like a small smart bomb */
function releaseShrap(g) {
  const p = g.player;
  for (const s of g.shrap) {
    if (!s.orbit) continue;
    const a = Math.atan2(s.y - p.y, s.x - p.x);
    g.shots.push({ x: s.x, y: s.y, vx: Math.cos(a) * TUNE.gravBlast, vy: Math.sin(a) * TUNE.gravBlast, life: 1.5, pierce: 2, hit: [], blast: true });
  }
  g.shrap = g.shrap.filter((s) => !s.orbit);
  emit(g, 'gravBlast', p.x, p.y);
}

/** [sideways offset, turn in radians] for each barrel at a power level */
export function cannons(power, spread = TUNE.spreadMax) {
  if (power <= 0) return [[-1.3, 0], [1.3, 0]];
  const out = [[-2.2, 0], [0, 0], [2.2, 0]];
  if (power >= 2) out.push([-2.2, -spread / 2], [2.2, spread / 2]);
  if (power >= 3) out.push([-2.2, -spread], [2.2, spread]);
  return out;
}
/** enemies a shot at this power level passes through before it stops */
export const pierceFor = (power) => Math.max(0, Math.round(TUNE.pierceBase + power * TUNE.piercePerPower));

/** input: { mx, my, fx, fy } each -1..1, bomb: true on the frame it is pressed */
export function stepGame(g, dt, input) {
  if (DEBUG.freeze) return;
  if (g.over) { stepParts(g, dt); return; }
  g.time += dt;
  const p = g.player;

  if (p.dead > 0) {
    p.dead -= dt;
    if (p.dead <= 0) { p.dead = 0.001; respawn(g); }
  } else {
    let { mx, my } = input;
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    const ease = 1 - Math.exp(-dt * 20);
    p.vx += (mx * TUNE.playerSpeed - p.vx) * ease;
    p.vy += (my * TUNE.playerSpeed - p.vy) * ease;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.inv = Math.max(0, p.inv - dt);
    if (input.bomb) useBomb(g);

    g.fireCd -= dt;
    const f = Math.hypot(input.fx, input.fy);
    if (f > 0.35) { p.aimX = input.fx / f; p.aimY = input.fy / f; }
    // the heart turns its point (the cannon) to where it fires, or else where it is going
    const want = f > 0.35 ? Math.atan2(p.aimY, p.aimX) : m > 0.2 ? Math.atan2(my, mx) : p.angle;
    let turn = want - p.angle;
    turn = Math.atan2(Math.sin(turn), Math.cos(turn));
    p.angle += turn * Math.min(1, dt * (f > 0.35 ? 22 : 9));
    if (f > 0.35 && g.fireCd <= 0) {
      g.fireCd = TUNE.fireGap * (p.power >= TUNE.powerMax ? TUNE.fireGapMax : 1);
      p.lastFire = g.time;
      const ux = p.aimX, uy = p.aimY;
      // out of the point of the heart; each power level adds barrels
      for (const [s, turn] of cannons(p.power)) {
        const c = Math.cos(turn), sn = Math.sin(turn), vx = ux * c - uy * sn, vy = ux * sn + uy * c;
        g.shots.push({ x: p.x - uy * s + ux * 5, y: p.y + ux * s + uy * 5, vx: vx * TUNE.shotSpeed, vy: vy * TUNE.shotSpeed, life: 2, pierce: pierceFor(p.power), hit: [] });
      }
      emit(g, 'shot', p.x, p.y, { dx: ux, dy: uy });
    }
  }

  if (p.dead <= 0) {
    if (input.charge) { if (g.gravT > 0) endGrav(g); else if (g.charge >= TUNE.gravMin) startGrav(g); }
    if (g.gravT > 0) stepGrav(g, dt);
  }

  director(g, dt);
  stepHoles(g, dt);
  stepShrap(g, dt);
  stepBoss(g, dt);
  stepBullets(g, dt);

  for (const s of g.shots) {
    if (!s.hit) { s.hit = []; s.pierce = s.pierce || 0; }
    const ox = s.x, oy = s.y;
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (s.x < 0 || s.y < 0 || s.x > g.w || s.y > g.h) { s.life = 0; emit(g, 'wall', clamp(s.x, 0, g.w), clamp(s.y, 0, g.h)); continue; }
    const hits = (o, r) => {          // swept, so fast shots do not skip small targets
      const vx = s.x - ox, vy = s.y - oy, l = vx * vx + vy * vy;
      const t = l ? clamp(((o.x - ox) * vx + (o.y - oy) * vy) / l, 0, 1) : 0;
      return Math.hypot(o.x - ox - vx * t, o.y - oy - vy * t) < r + 0.8;
    };
    if (g.boss && s.life > 0) {
      for (const t of [0.34, 0.67, 1]) {
        const r = chipBoss(g, ox + (s.x - ox) * t, oy + (s.y - oy) * t, g.gravT > 0 ? 1 / TUNE.gravHard : 1);
        if (!r) continue;
        if (r === 2 && s.pierce > 0) { s.pierce--; continue; }       // power punches clean through what it breaks
        s.life = 0; break;
      }
      if (s.life <= 0) continue;
    }
    for (const e of g.enemies) {
      if (e.dead || e.warm > 0 || s.hit.includes(e) || !hits(e, e.r)) continue;
      e.hp -= g.gravT > 0 ? 1 / TUNE.gravHard : 1; e.flash = 0.08;
      if (e.hp <= 0) killEnemy(g, e, true); else emit(g, 'hit', s.x, s.y);
      if (s.pierce > 0 && e.hp <= 0) { s.pierce--; s.hit.push(e); continue; }   // power punches clean through what it kills
      s.life = 0;
      break;
    }
    if (s.life <= 0) continue;
    for (const hole of g.holes) {
      if (hole.dead || hole.warm > 0 || !hits(hole, hole.r)) continue;
      s.life = 0; hole.hp--; hole.flash = 0.08;
      hole.mass = Math.max(0, hole.mass - TUNE.holeDrain);     // shooting it lets some out, which buys it time
      burst(g, s.x, s.y, (i) => i % 4, 3, 60, 0.6 * TUNE.holeFling);
      emit(g, 'holeHit', s.x, s.y);
      if (hole.hp <= 0) killHole(g, hole, true);
      break;
    }
  }

  for (const e of g.enemies) {
    if (e.dead) continue;
    e.age += dt;
    e.flash = Math.max(0, e.flash - dt);
    if (e.warm > 0) { e.warm -= dt; continue; }
    moveEnemy(g, e, dt);
    if (p.dead > 0 || p.inv > 0) continue;
    let hit = dist(e, p) < e.r + p.r - 0.8;
    if (!hit && e.tail) hit = e.tail.some((t) => dist(t, p) < p.r + 1);
    if (hit) { hurt(g); break; }
  }

  for (const r of g.rings) {
    r.r += r.speed * dt;
    if (!r.harm) continue;
    for (const e of g.enemies) if (!e.dead && dist(e, r) < r.r) killEnemy(g, e, true);
    const bb = g.boss;
    if (bb && bb.warm <= 0) for (const c of [...bb.cells]) {
      if (!g.boss) break;
      if (r.hit.has(c) || !bb.cells.includes(c)) continue;
      const w = cellWorld(bb, c);
      if (Math.hypot(w.x - r.x, w.y - r.y) < r.r) { r.hit.add(c); damageCell(g, c, TUNE.bossBombDmg); }
    }
    for (const hole of g.holes) {
      if (hole.dead || r.hit.has(hole) || dist(hole, r) >= r.r) continue;
      r.hit.add(hole);
      hole.hp -= 14;
      if (hole.hp <= 0) killHole(g, hole, true);
    }
  }

  stepPickups(g, dt);
  stepParts(g, dt);
  p.x = clamp(p.x, 4, g.w - 4);
  p.y = clamp(p.y, 4, g.h - 4);
  g.shots = g.shots.filter((s) => s.life > 0);
  g.enemies = g.enemies.filter((e) => !e.dead);
  g.holes = g.holes.filter((e) => !e.dead);
  g.rings = g.rings.filter((r) => r.r < r.max);
  g.pickups = g.pickups.filter((q) => q.life > 0);
}

function stepParts(g, dt) {
  const drag = Math.exp(-dt * 3.2);
  const holes = g.holes.filter((h) => !h.dead && h.warm <= 0);
  for (const q of g.parts) {
    // every loose dot feels the black holes, so bursts get whipped round them
    let orbit = false;
    for (const h of holes) {
      const dx = h.x - q.x, dy = h.y - q.y, d2 = dx * dx + dy * dy + 4, d = Math.sqrt(d2);
      if (d < h.r * 0.8) { q.life = 0; break; }
      const f = (TUNE.debrisG * holeM(h) / 3) / d2 * dt;
      q.vx += (dx / d) * f; q.vy += (dy / d) * f;
      const reach = 55 + h.mass * 4;
      if (d < reach && !q.debris) {
        // caught: swung round sideways rather than dropped straight in, and slow to fade
        orbit = true;
        const side = (q.side || (q.side = (dx * q.vy - dy * q.vx) >= 0 ? 1 : -1));
        const swirl = TUNE.debrisSwirl * (TUNE.debrisG * holeM(h) / 3) / d2 * 0.9 * dt;
        q.vx += (-dy / d) * side * swirl; q.vy += (dx / d) * side * swirl;
      }
    }
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (!q.debris && !orbit) { q.vx *= drag; q.vy *= drag; } else { q.vx *= 0.999; q.vy *= 0.999; }
    q.life -= dt * (orbit ? TUNE.debrisLinger : 1);
  }
  g.parts = g.parts.filter((q) => q.life > 0 && q.x > -20 && q.y > -20 && q.x < g.w + 20 && q.y < g.h + 20);
}

/* ---- combat testing helpers (used by the debug panel and the tests) ---- */
/** Drop n of a type (or 'hole') in an arc ahead of the heart. */
export function debugSpawn(g, what, n = 1) {
  const p = g.player;
  for (let i = 0; i < n; i++) {
    const a = Math.atan2(p.aimY, p.aimX) + (g.random() - 0.5) * 1.4, d = 45 + g.random() * 25;
    const x = clamp(p.x + Math.cos(a) * d, 8, g.w - 8), y = clamp(p.y + Math.sin(a) * d, 8, g.h - 8);
    if (what === 'boss') spawnBoss(g); else if (what === 'hole') addHole(g, x, y); else if (PICKUPS.includes(what)) addPickup(g, what, x, y); else addEnemy(g, what, x, y, 0.4);
  }
}

/** Remove every enemy and black hole without scoring. */
export function debugClear(g) {
  g.pickups.length = 0; g.bullets = []; g.boss = null;
  for (const e of g.enemies) killEnemy(g, e, false);
  for (const h of g.holes) killHole(g, h, false);
}
