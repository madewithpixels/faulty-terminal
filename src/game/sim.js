/* Game rules. No DOM, no WebGL: runs headless in Node for the tests.
   Units are terminal dots; positions are dots from the top-left. */
const TAU = Math.PI * 2;
export const PLAYER_SPEED = 66;
const SHOT_SPEED = 175;
const FIRE_GAP = 0.085;
export const HOLE_MAX_MASS = 8;

export const TYPES = {
  null:  { hp: 3, r: 4,   points: 100 },
  pixel: { hp: 1, r: 2.5, points: 50 },
  fork:  { hp: 2, r: 4,   points: 150 },
  prong: { hp: 1, r: 2.5, points: 75 },
  leak:  { hp: 4, r: 3,   points: 200 },
  glitch:{ hp: 2, r: 4,   points: 250 },
};

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

export function createGame(w, h, random = Math.random) {
  const g = {
    w, h, random,
    time: 0, score: 0, lives: 3, bombs: 3, kills: 0, mult: 1, over: false,
    nextLife: 25000, nextBomb: 20000,
    player: { x: w / 2, y: h / 2, vx: 0, vy: 0, r: 2.6, inv: 2, dead: 0 },
    shots: [], enemies: [], holes: [], parts: [], rings: [], events: [],
    fireCd: 0, spawnCd: 1.2, holeCd: 24,
  };
  return g;
}

export function resizeGame(g, w, h) {
  const sx = w / g.w, sy = h / g.h;
  for (const o of [g.player, ...g.shots, ...g.enemies, ...g.holes, ...g.parts, ...g.rings]) {
    o.x *= sx; o.y *= sy;
  }
  g.w = w; g.h = h;
}

const emit = (g, type, x, y, extra) => g.events.push({ type, x, y, ...extra });

function spawnPoint(g, margin, clear) {
  let best = null, bestD = -1;
  for (let i = 0; i < 12; i++) {
    const p = { x: margin + g.random() * (g.w - margin * 2), y: margin + g.random() * (g.h - margin * 2) };
    const d = dist(p, g.player);
    if (d >= clear) return p;
    if (d > bestD) { best = p; bestD = d; }
  }
  return best;
}

export function addEnemy(g, type, x, y, warmup = 0.8) {
  const t = TYPES[type];
  const a = g.random() * TAU;
  const e = { type, x, y, vx: Math.cos(a), vy: Math.sin(a), hp: t.hp, r: t.r, age: 0, warm: warmup, clock: g.random(), flash: 0 };
  g.enemies.push(e);
  if (warmup > 0) emit(g, 'spawn', x, y);
  return e;
}

export function addHole(g, x, y) {
  const hole = { x, y, hp: 24, mass: 0, r: 5, age: 0, warm: 1.4, flash: 0 };
  g.holes.push(hole);
  emit(g, 'hole', x, y);
  return hole;
}

function burst(g, x, y, kind, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = g.random() * TAU, s = speed * (0.3 + g.random() * 0.7);
    g.parts.push({ x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.3 + g.random() * 0.45, kind });
  }
  if (g.parts.length > 420) g.parts.splice(0, g.parts.length - 420);
}

function addScore(g, points) {
  g.score += points * g.mult;
  while (g.score >= g.nextLife) { g.nextLife += 25000; g.lives++; emit(g, 'life', g.player.x, g.player.y); }
  while (g.score >= g.nextBomb) { g.nextBomb += 20000; g.bombs++; }
}

function killEnemy(g, e, scored) {
  if (e.dead) return;
  e.dead = true;
  burst(g, e.x, e.y, e.type, 14, 70);
  emit(g, 'kill', e.x, e.y, { kind: e.type });
  if (!scored) return;
  addScore(g, TYPES[e.type].points);
  g.kills++;
  g.mult = Math.min(10, 1 + Math.floor(g.kills / 15));
  if (e.type === 'fork') {
    for (const side of [-1, 1]) {
      const p = addEnemy(g, 'prong', clamp(e.x + side * 5, 3, g.w - 3), e.y, 0.25);
      p.side = side;
    }
  }
  if (e.type === 'leak') {
    const n = Math.min(5, Math.max(2, Math.round(e.r / 2)));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      addEnemy(g, 'pixel', clamp(e.x + Math.cos(a) * 8, 3, g.w - 3), clamp(e.y + Math.sin(a) * 8, 3, g.h - 3), 0.5);
    }
  }
}

function killHole(g, hole, scored) {
  if (hole.dead) return;
  hole.dead = true;
  burst(g, hole.x, hole.y, 'hole', 60, 100);
  g.rings.push({ x: hole.x, y: hole.y, r: 0, max: 40, speed: 130, harm: false });
  emit(g, 'holeKill', hole.x, hole.y);
  if (scored) addScore(g, 1000 + hole.mass * 100);
}

function overfeed(g, hole) {
  hole.dead = true;
  burst(g, hole.x, hole.y, 'hole', 80, 130);
  g.rings.push({ x: hole.x, y: hole.y, r: 0, max: 60, speed: 150, harm: false });
  emit(g, 'burst', hole.x, hole.y);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU;
    addEnemy(g, 'pixel', clamp(hole.x + Math.cos(a) * 13, 3, g.w - 3), clamp(hole.y + Math.sin(a) * 13, 3, g.h - 3), 0.6);
  }
}

function die(g) {
  const p = g.player;
  g.lives--;
  g.kills = 0; g.mult = 1;
  burst(g, p.x, p.y, 'player', 70, 90);
  emit(g, 'death', p.x, p.y);
  for (const e of g.enemies) killEnemy(g, e, false);
  for (const hole of g.holes) if (dist(hole, p) < 60) killHole(g, hole, false);
  g.shots.length = 0;
  p.dead = 1.1;
  if (g.lives <= 0) { g.over = true; emit(g, 'over', p.x, p.y); }
}

function useBomb(g) {
  if (g.bombs <= 0 || g.player.dead > 0 || g.rings.some((r) => r.harm)) return;
  g.bombs--;
  g.rings.push({ x: g.player.x, y: g.player.y, r: 0, max: Math.hypot(g.w, g.h), speed: 240, harm: true, hit: new Set() });
  emit(g, 'bomb', g.player.x, g.player.y);
}

function director(g, dt) {
  const area = clamp((g.w * g.h) / 30000, 0.7, 1.35);
  g.spawnCd -= dt;
  const cap = Math.round(Math.min(46, 7 + g.time / 6) * area);
  if (g.spawnCd <= 0 && g.enemies.length < cap) {
    g.spawnCd = Math.max(0.35, 1.7 - g.time * 0.009) / area;
    const pool = ['null', 'null', 'pixel', 'pixel', 'pixel'];
    if (g.time > 15) pool.push('fork', 'fork');
    if (g.time > 35) pool.push('leak');
    if (g.time > 55) pool.push('glitch', 'glitch');
    const type = pool[Math.floor(g.random() * pool.length)];
    const at = spawnPoint(g, 6, 38);
    addEnemy(g, type, at.x, at.y);
    // now and then a whole cluster of dead pixels
    if (type === 'pixel' && g.time > 25 && g.random() < 0.14) {
      for (let i = 0; i < 5; i++) addEnemy(g, 'pixel', clamp(at.x + (g.random() - 0.5) * 18, 3, g.w - 3), clamp(at.y + (g.random() - 0.5) * 18, 3, g.h - 3));
    }
  }
  g.holeCd -= dt;
  if (g.holeCd <= 0 && g.holes.length < (g.time > 150 ? 3 : g.time > 75 ? 2 : 1)) {
    g.holeCd = Math.max(14, 30 - g.time * 0.05);
    const at = spawnPoint(g, 16, 45);
    addHole(g, at.x, at.y);
  }
}

function moveEnemy(g, e, dt) {
  const p = g.player;
  const dx = p.x - e.x, dy = p.y - e.y, d = Math.hypot(dx, dy) || 1;
  const pace = 1 + Math.min(0.6, g.time / 300);
  switch (e.type) {
    case 'null':
      e.x += e.vx * 12 * pace * dt; e.y += e.vy * 12 * pace * dt;
      break;
    case 'pixel':                       // sits, then hops one terminal cell
      e.clock += dt * pace;
      if (e.clock > 0.34) {
        e.clock = 0;
        const j = g.random() < 0.8;
        e.x += (j ? Math.sign(dx) * Math.min(6, Math.abs(dx)) : (g.random() - 0.5) * 12);
        e.y += (j ? Math.sign(dy) * Math.min(6, Math.abs(dy)) : (g.random() - 0.5) * 12);
      }
      break;
    case 'fork':
      e.x += (dx / d) * 19 * pace * dt; e.y += (dy / d) * 19 * pace * dt;
      break;
    case 'prong': {
      e.clock += dt * 6;
      const weave = Math.sin(e.clock) * 22 * (e.side || 1);
      e.x += ((dx / d) * 28 * pace - (dy / d) * weave) * dt;
      e.y += ((dy / d) * 28 * pace + (dx / d) * weave) * dt;
      break;
    }
    case 'leak':
      e.r = Math.min(10, 3 + e.age * 0.45);
      e.x += (dx / d) * 7 * dt + e.vx * 4 * dt; e.y += (dy / d) * 7 * dt + e.vy * 4 * dt;
      break;
    case 'glitch':                      // flickers as a warning, then jumps
      e.clock += dt;
      if (e.clock > 2.1) {
        e.clock = 0;
        emit(g, 'jump', e.x, e.y);
        const a = g.random() * TAU, rr = 26 + g.random() * 16;
        e.x = p.x + Math.cos(a) * rr; e.y = p.y + Math.sin(a) * rr;
        e.warm = 0.35;
      }
      e.x += (dx / d) * 15 * pace * dt;
      break;
  }
  // bounce off the walls
  if (e.x < e.r) { e.x = e.r; e.vx = Math.abs(e.vx); }
  if (e.x > g.w - e.r) { e.x = g.w - e.r; e.vx = -Math.abs(e.vx); }
  if (e.y < e.r) { e.y = e.r; e.vy = Math.abs(e.vy); }
  if (e.y > g.h - e.r) { e.y = g.h - e.r; e.vy = -Math.abs(e.vy); }
}

/** input: { mx, my, fx, fy } each -1..1, bomb: true on the frame it is pressed */
export function stepGame(g, dt, input) {
  if (g.over) { stepParts(g, dt); return; }
  g.time += dt;
  const p = g.player;

  if (p.dead > 0) {
    p.dead -= dt;
    if (p.dead <= 0) { p.dead = 0; p.inv = 2.5; p.vx = p.vy = 0; }
  } else {
    let { mx, my } = input;
    const m = Math.hypot(mx, my);
    if (m > 1) { mx /= m; my /= m; }
    const ease = 1 - Math.exp(-dt * 22);
    p.vx += (mx * PLAYER_SPEED - p.vx) * ease;
    p.vy += (my * PLAYER_SPEED - p.vy) * ease;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.inv = Math.max(0, p.inv - dt);
    if (input.bomb) useBomb(g);

    g.fireCd -= dt;
    const f = Math.hypot(input.fx, input.fy);
    if (f > 0.35 && g.fireCd <= 0) {
      g.fireCd = FIRE_GAP;
      const ux = input.fx / f, uy = input.fy / f;
      for (const s of [-1.6, 1.6]) {
        g.shots.push({ x: p.x - uy * s + ux * 4, y: p.y + ux * s + uy * 4, vx: ux * SHOT_SPEED, vy: uy * SHOT_SPEED, life: 2 });
      }
      emit(g, 'shot', p.x, p.y, { dx: ux, dy: uy });
    }
  }

  director(g, dt);

  // black holes pull everything, then eat what reaches the middle
  for (const hole of g.holes) {
    hole.age += dt;
    hole.flash = Math.max(0, hole.flash - dt);
    if (hole.warm > 0) { hole.warm -= dt; continue; }
    hole.r = 5 + hole.mass * 0.7;
    const reach = 52 + hole.mass * 3;
    const pull = (o, strength) => {
      const dx = hole.x - o.x, dy = hole.y - o.y, d = Math.hypot(dx, dy) || 1;
      if (d < reach) { const f = strength * (1 - d / reach) * dt; o.x += (dx / d) * f; o.y += (dy / d) * f; }
      return d;
    };
    if (p.dead <= 0) {
      const d = pull(p, 52);
      if (d < hole.r * 0.65 + 1 && p.inv <= 0) die(g);
    }
    for (const e of g.enemies) {
      if (e.dead || e.warm > 0) continue;
      if (pull(e, 40) < hole.r && !hole.dead) {
        e.dead = true;
        hole.mass++;
        burst(g, hole.x, hole.y, 'hole', 6, 35);
        emit(g, 'swallow', hole.x, hole.y);
        if (hole.mass >= HOLE_MAX_MASS) overfeed(g, hole);
      }
    }
    for (const s of g.shots) {
      const dx = hole.x - s.x, dy = hole.y - s.y, d = Math.hypot(dx, dy) || 1;
      if (d < reach) { const f = 420 * (1 - d / reach) * dt; s.vx += (dx / d) * f; s.vy += (dy / d) * f; }
    }
    for (const q of g.parts) pull(q, 70);
  }

  for (const s of g.shots) {
    const ox = s.x, oy = s.y;
    s.x += s.vx * dt; s.y += s.vy * dt; s.life -= dt;
    if (s.x < 0 || s.y < 0 || s.x > g.w || s.y > g.h) { s.life = 0; emit(g, 'wall', clamp(s.x, 0, g.w), clamp(s.y, 0, g.h)); continue; }
    // swept test, so fast shots do not skip small targets
    const hits = (o, r) => {
      const vx = s.x - ox, vy = s.y - oy, l = vx * vx + vy * vy;
      const t = l ? clamp(((o.x - ox) * vx + (o.y - oy) * vy) / l, 0, 1) : 0;
      return Math.hypot(o.x - ox - vx * t, o.y - oy - vy * t) < r + 0.8;
    };
    for (const e of g.enemies) {
      if (e.dead || e.warm > 0 || !hits(e, e.r)) continue;
      s.life = 0; e.hp--; e.flash = 0.09;
      if (e.hp <= 0) killEnemy(g, e, true); else emit(g, 'hit', s.x, s.y);
      break;
    }
    if (s.life <= 0) continue;
    for (const hole of g.holes) {
      if (hole.dead || hole.warm > 0 || !hits(hole, hole.r)) continue;
      s.life = 0; hole.hp--; hole.flash = 0.09;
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
    if (p.dead <= 0 && p.inv <= 0 && dist(e, p) < e.r + p.r - 1) { die(g); break; }
  }

  for (const ring of g.rings) {
    ring.r += ring.speed * dt;
    if (!ring.harm) continue;
    for (const e of g.enemies) if (!e.dead && dist(e, ring) < ring.r) killEnemy(g, e, true);
    for (const hole of g.holes) {
      if (hole.dead || ring.hit.has(hole) || dist(hole, ring) >= ring.r) continue;
      ring.hit.add(hole);
      hole.hp -= 12;
      if (hole.hp <= 0) killHole(g, hole, true);
    }
  }

  stepParts(g, dt);
  p.x = clamp(p.x, 5, g.w - 5);
  p.y = clamp(p.y, 4, g.h - 4);
  g.shots = g.shots.filter((s) => s.life > 0);
  g.enemies = g.enemies.filter((e) => !e.dead);
  g.holes = g.holes.filter((e) => !e.dead);
  g.rings = g.rings.filter((r) => r.r < r.max);
}

function stepParts(g, dt) {
  const drag = Math.exp(-dt * 3.5);
  for (const q of g.parts) { q.x += q.vx * dt; q.y += q.vy * dt; q.vx *= drag; q.vy *= drag; q.life -= dt; }
  g.parts = g.parts.filter((q) => q.life > 0);
}
