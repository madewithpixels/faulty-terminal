/* Game rules. No DOM, no WebGL: runs headless in Node for the tests.
   Units are terminal dots (five to a cell); positions are dots from the top-left.
   The cast is original; the behaviours follow the arena-shooter classics:
   drifters wander, seekers home, dodgers sidestep your fire, splitters break
   into orbiting shards, bouncers ricochet, worms trail invulnerable tails, and
   black holes drift, pull, orbit each other and merge. */
const TAU = Math.PI * 2;
export const PLAYER_SPEED = 82;
const SHOT_SPEED = 210;
const FIRE_GAP = 0.08;
export const HOLE_MAX_MASS = 14;
const HOLE_G = 2600;           // gravity between black holes
const DEBRIS_G = 5200;         // gravity on loose dots

export const TYPES = {
  drift:  { hp: 1, r: 4.2, points: 25 },
  seek:   { hp: 1, r: 4.2, points: 50 },
  dodge:  { hp: 1, r: 4.5, points: 100 },
  split:  { hp: 1, r: 5,   points: 100 },
  shard:  { hp: 1, r: 3,   points: 50 },
  bounce: { hp: 1, r: 4,   points: 50 },
  worm:   { hp: 4, r: 3.8, points: 150 },
  spark:  { hp: 1, r: 2,   points: 10 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function createGame(w, h, random = Math.random) {
  return {
    w, h, random,
    time: 0, score: 0, lives: 3, bombs: 3, kills: 0, mult: 1, over: false,
    nextLife: 50000, nextBomb: 40000,
    player: { x: w / 2, y: h / 2, vx: 0, vy: 0, r: 3, inv: 2, dead: 0, aimX: 0, aimY: 1, angle: Math.PI / 2 },
    shots: [], enemies: [], holes: [], parts: [], rings: [], events: [],
    fireCd: 0, spawnCd: 1.2, holeCd: 22, waveCd: 9,
  };
}

export function resizeGame(g, w, h) {
  const sx = w / g.w, sy = h / g.h;
  for (const o of [g.player, ...g.shots, ...g.enemies, ...g.holes, ...g.parts, ...g.rings]) {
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
  const hole = { x, y, vx: vx || Math.cos(a) * 5, vy: vy || Math.sin(a) * 5, hp: 22, mass: 0, r: 4.5, age: 0, warm: 1.4, flash: 0, spin: g.random() * TAU };
  g.holes.push(hole);
  emit(g, 'hole', x, y);
  return hole;
}

const holeR = (h) => 4.5 + Math.sqrt(h.mass) * 1.6;
const holeM = (h) => 3 + h.mass;

/** loose dots; hue: 0 raspberry 1 coral 2 teal 3 white */
function burst(g, x, y, hue, n, speed, life = 0.55) {
  for (let i = 0; i < n; i++) {
    const a = g.random() * TAU, s = speed * (0.25 + g.random() * 0.75);
    g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: life * (0.5 + g.random() * 0.7), max: life, hue: typeof hue === 'function' ? hue(i) : hue });
  }
  if (g.parts.length > 900) g.parts.splice(0, g.parts.length - 900);
}

const HUE = { drift: 3, seek: 1, dodge: 2, split: 0, shard: 0, bounce: 1, worm: 2, spark: 3 };

function addScore(g, points) {
  g.score += points * g.mult;
  while (g.score >= g.nextLife) { g.nextLife += 50000; g.lives++; emit(g, 'life', g.player.x, g.player.y); }
  while (g.score >= g.nextBomb) { g.nextBomb += 40000; g.bombs++; emit(g, 'bombUp', g.player.x, g.player.y); }
}

function killEnemy(g, e, scored) {
  if (e.dead) return;
  e.dead = true;
  burst(g, e.x, e.y, HUE[e.type], e.type === 'spark' ? 6 : 16, 75);
  if (e.tail) for (let i = 0; i < e.tail.length; i += 2) burst(g, e.tail[i].x, e.tail[i].y, 2, 2, 40);
  emit(g, 'kill', e.x, e.y, { kind: e.type });
  if (!scored) return;
  addScore(g, TYPES[e.type].points);
  g.kills++;
  g.mult = Math.min(10, 1 + Math.floor(g.kills / 25));
  if (e.type === 'split') {
    for (let i = 0; i < 3; i++) {
      const s = addEnemy(g, 'shard', e.x, e.y, 0.15);
      s.clock = (i / 3) * TAU; s.cx = e.x; s.cy = e.y;
    }
  }
}

function killHole(g, hole, scored) {
  if (hole.dead) return;
  hole.dead = true;
  burst(g, hole.x, hole.y, (i) => i % 4, 90, 120, 0.9);
  g.rings.push({ x: hole.x, y: hole.y, r: 0, max: 50, speed: 140, harm: false });
  emit(g, 'holeKill', hole.x, hole.y, { mass: hole.mass });
  if (scored) addScore(g, 1000 + hole.mass * 150);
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

function die(g) {
  const p = g.player;
  g.lives--;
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
  p.dead = 0; p.inv = 2.2; p.vx = p.vy = 0; p.angle = Math.PI / 2;
  p.x = g.w / 2; p.y = g.h / 2;
  g.spawnCd = 1.2; g.waveCd = Math.max(g.waveCd, 5);
  emit(g, 'respawn', p.x, p.y);
}

function useBomb(g) {
  if (g.bombs <= 0 || g.player.dead > 0 || g.rings.some((r) => r.harm)) return;
  g.bombs--;
  g.rings.push({ x: g.player.x, y: g.player.y, r: 0, max: Math.hypot(g.w, g.h), speed: 260, harm: true, hit: new Set() });
  emit(g, 'bomb', g.player.x, g.player.y);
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
  if (g.player.dead > 0) return;
  const area = clamp((g.w * g.h) / 50000, 0.6, 1.3);
  const t = g.time;
  const cap = Math.round(Math.min(90, 10 + t / 3) * area);
  g.spawnCd -= dt;
  if (g.spawnCd <= 0 && g.enemies.length < cap) {
    g.spawnCd = Math.max(0.3, 1.5 - t * 0.008) / area;
    const pool = ['drift', 'drift', 'seek', 'seek', 'seek'];
    if (t > 12) pool.push('dodge', 'dodge');
    if (t > 22) pool.push('split');
    if (t > 50) pool.push('worm');
    const type = pool[Math.floor(g.random() * pool.length)];
    const n = type === 'worm' ? 1 : 1 + Math.floor(g.random() * Math.min(4, 1 + t / 30));
    const at = spawnPoint(g, 8, 45);
    for (let i = 0; i < n; i++) addEnemy(g, type, clamp(at.x + (g.random() - 0.5) * 14, 4, g.w - 4), clamp(at.y + (g.random() - 0.5) * 14, 4, g.h - 4));
  }
  g.waveCd -= dt;
  if (g.waveCd <= 0 && g.enemies.length < cap) {
    g.waveCd = Math.max(6, 16 - t * 0.04);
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
    g.holeCd = Math.max(12, 26 - t * 0.04);
    const other = g.holes.find((h) => h.warm <= 0);
    if (other && g.random() < 0.65) {
      // a partner, thrown into orbit around the first
      const a = g.random() * TAU, d = 30 + g.random() * 14;
      const x = clamp(other.x + Math.cos(a) * d, 12, g.w - 12), y = clamp(other.y + Math.sin(a) * d, 12, g.h - 12);
      const dd = Math.hypot(x - other.x, y - other.y) || 1, v = Math.sqrt((HOLE_G * (holeM(other) + 3)) / dd) * 0.75;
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
  const pace = 1 + Math.min(0.7, g.time / 260);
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
    case 'dodge': {          // homes in, sidesteps shots on their way to it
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
    const f = HOLE_G / d2;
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
      if (d < h.r * 0.7 + 1 && p.inv <= 0) die(g);
    }
    for (const e of g.enemies) {
      if (e.dead || e.warm > 0) continue;
      if (pull(e, 45) < h.r && !h.dead) {
        e.dead = true;
        h.mass++; h.flash = 0.12;
        burst(g, h.x, h.y, HUE[e.type], 8, 30);
        emit(g, 'swallow', h.x, h.y);
        if (h.mass >= HOLE_MAX_MASS) overfeed(g, h);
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
      const a = g.random() * TAU, r = h.r * 2 + g.random() * (reach * 0.55), v = Math.sqrt((DEBRIS_G * holeM(h) / 3) / r) * (0.85 + g.random() * 0.3);
      g.parts.push({ x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, vx: h.vx - Math.sin(a) * v, vy: h.vy + Math.cos(a) * v,
        life: 2.4, max: 2.4, hue: g.random() < 0.15 ? 3 : Math.floor(g.random() * 3), debris: true });
    }
  }
}

/** input: { mx, my, fx, fy } each -1..1, bomb: true on the frame it is pressed */
export function stepGame(g, dt, input) {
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
    p.vx += (mx * PLAYER_SPEED - p.vx) * ease;
    p.vy += (my * PLAYER_SPEED - p.vy) * ease;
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
      g.fireCd = FIRE_GAP;
      const ux = p.aimX, uy = p.aimY;
      // out of the point of the heart
      for (const s of [-1.3, 1.3]) {
        g.shots.push({ x: p.x - uy * s + ux * 5, y: p.y + ux * s + uy * 5, vx: ux * SHOT_SPEED, vy: uy * SHOT_SPEED, life: 2 });
      }
      emit(g, 'shot', p.x, p.y, { dx: ux, dy: uy });
    }
  }

  director(g, dt);
  stepHoles(g, dt);

  for (const s of g.shots) {
    const ox = s.x, oy = s.y;
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (s.x < 0 || s.y < 0 || s.x > g.w || s.y > g.h) { s.life = 0; emit(g, 'wall', clamp(s.x, 0, g.w), clamp(s.y, 0, g.h)); continue; }
    const hits = (o, r) => {          // swept, so fast shots do not skip small targets
      const vx = s.x - ox, vy = s.y - oy, l = vx * vx + vy * vy;
      const t = l ? clamp(((o.x - ox) * vx + (o.y - oy) * vy) / l, 0, 1) : 0;
      return Math.hypot(o.x - ox - vx * t, o.y - oy - vy * t) < r + 0.8;
    };
    for (const e of g.enemies) {
      if (e.dead || e.warm > 0 || !hits(e, e.r)) continue;
      s.life = 0; e.hp--; e.flash = 0.08;
      if (e.hp <= 0) killEnemy(g, e, true); else emit(g, 'hit', s.x, s.y);
      break;
    }
    if (s.life <= 0) continue;
    for (const hole of g.holes) {
      if (hole.dead || hole.warm > 0 || !hits(hole, hole.r)) continue;
      s.life = 0; hole.hp--; hole.flash = 0.08;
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
    if (hit) { die(g); break; }
  }

  for (const r of g.rings) {
    r.r += r.speed * dt;
    if (!r.harm) continue;
    for (const e of g.enemies) if (!e.dead && dist(e, r) < r.r) killEnemy(g, e, true);
    for (const hole of g.holes) {
      if (hole.dead || r.hit.has(hole) || dist(hole, r) >= r.r) continue;
      r.hit.add(hole);
      hole.hp -= 14;
      if (hole.hp <= 0) killHole(g, hole, true);
    }
  }

  stepParts(g, dt);
  p.x = clamp(p.x, 4, g.w - 4);
  p.y = clamp(p.y, 4, g.h - 4);
  g.shots = g.shots.filter((s) => s.life > 0);
  g.enemies = g.enemies.filter((e) => !e.dead);
  g.holes = g.holes.filter((e) => !e.dead);
  g.rings = g.rings.filter((r) => r.r < r.max);
}

function stepParts(g, dt) {
  const drag = Math.exp(-dt * 3.2);
  const holes = g.holes.filter((h) => !h.dead && h.warm <= 0);
  for (const q of g.parts) {
    // every loose dot feels the black holes, so bursts get whipped round them
    for (const h of holes) {
      const dx = h.x - q.x, dy = h.y - q.y, d2 = dx * dx + dy * dy + 4, d = Math.sqrt(d2);
      if (d < h.r * 0.8) { q.life = 0; break; }
      const f = (DEBRIS_G * holeM(h) / 3) / d2 * dt;
      q.vx += (dx / d) * f; q.vy += (dy / d) * f;
    }
    q.x += q.vx * dt; q.y += q.vy * dt;
    if (!q.debris) { q.vx *= drag; q.vy *= drag; } else { q.vx *= 0.999; q.vy *= 0.999; }
    q.life -= dt;
  }
  g.parts = g.parts.filter((q) => q.life > 0 && q.x > -20 && q.y > -20 && q.x < g.w + 20 && q.y < g.h + 20);
}
