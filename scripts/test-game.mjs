/* Rules tests for the game simulation: node scripts/test-game.mjs */
import assert from 'node:assert/strict';
import { createGame, stepGame, addEnemy, addHole, resizeGame, respawn, HOLE_MAX_MASS } from '../src/game/sim.js';
import { createWarp } from '../src/game/warp.js';
import { createLocalScores, cleanName, qualifies, SIZE } from '../src/game/scores.js';

const idle = { mx: 0, my: 0, fx: 0, fy: 0 };
const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const run = (g, seconds, input = idle) => { for (let i = 0; i < seconds * 60; i++) { stepGame(g, 1 / 60, input); g.events.length = 0; } };
const quiet = () => { const g = createGame(240, 150, seeded(7)); g.spawnCd = g.holeCd = 1e9; return g; };
let n = 0;
const test = async (name, fn) => { await fn(); n++; console.log('ok', name); };

await test('shooting kills and scores', () => {
  const g = quiet();
  g.player.inv = 1e9;
  addEnemy(g, 'seek', 180, 75, 0);
  run(g, 0.6, { ...idle, fx: 1 });
  assert.equal(g.enemies.length, 0);
  assert.equal(g.score, 50);
});

await test('a splitter breaks into three shards', () => {
  const g = quiet();
  g.player.inv = 1e9;
  addEnemy(g, 'split', 170, 75, 0);
  for (let i = 0; i < 40 && !g.enemies.some((e) => e.type === 'shard'); i++) run(g, 1 / 60, { ...idle, fx: 1 });
  assert.equal(g.enemies.filter((e) => e.type === 'shard').length, 3);
  assert.equal(g.score, 100);
});

await test('a dodger sidesteps a shot coming at it', () => {
  const g = quiet();
  g.player.inv = 1e9;
  const e = addEnemy(g, 'dodge', 150, 75, 0);
  g.shots.push({ x: 126, y: 75, vx: 210, vy: 0, life: 2 });
  run(g, 0.12);
  assert.ok(Math.abs(e.y - 75) > 3, 'moved off the line of fire');
});

await test('a worm tail kills but cannot be shot', () => {
  const g = quiet();
  const w = addEnemy(g, 'worm', 200, 75, 0);
  run(g, 1);
  g.player.inv = 0;
  const t = w.tail[w.tail.length - 1];
  g.player.x = t.x; g.player.y = t.y;
  run(g, 1 / 60);
  assert.equal(g.lives, 2);
});

await test('a black hole pulls the player and can be outrun', () => {
  const g = quiet();
  g.player.inv = 0;
  const h = addHole(g, 150, 75); h.warm = 0; h.vx = h.vy = 1e-9;
  const x = g.player.x;
  run(g, 0.3);
  assert.ok(g.player.x > x, 'pulled towards it');
  const y = g.player.x;
  run(g, 0.5, { ...idle, mx: -1 });
  assert.ok(g.player.x < y, 'full stick escapes');
});

await test('a black hole bends shots', () => {
  const g = quiet();
  const h = addHole(g, 150, 100); h.warm = 0; h.vx = h.vy = 1e-9;
  run(g, 0.2, { ...idle, fx: 1 });
  assert.ok(g.shots.some((s) => s.vy > 5));
});

await test('a black hole swallows enemies, grows, then bursts into sparks', () => {
  const g = quiet();
  g.player.inv = 1e9;
  const hole = addHole(g, 60, 40);
  hole.warm = 0; hole.vx = hole.vy = 1e-9;
  for (let i = 0; i < HOLE_MAX_MASS && g.holes.length; i++) { addEnemy(g, 'drift', hole.x + 1, hole.y, 0); run(g, 1 / 30); }
  assert.equal(g.holes.length, 0, 'burst');
  assert.equal(g.enemies.filter((e) => e.type === 'spark').length, 14);
  assert.equal(g.score, 0);
});

await test('two black holes fall together and merge', () => {
  const g = quiet();
  g.player.inv = 1e9; g.player.x = 10; g.player.y = 10;
  for (const x of [100, 140]) { const h = addHole(g, x, 75, 0, 0); h.warm = 0; h.vx = h.vy = 1e-9; }
  run(g, 6);
  assert.equal(g.holes.length, 1);
  assert.ok(g.holes[0].mass >= 3);
});

await test('loose dots are thrown into orbit round a black hole', () => {
  const g = quiet();
  g.player.x = 10; g.player.y = 10;
  const h = addHole(g, 120, 75); h.warm = 0; h.vx = h.vy = 1e-9;
  run(g, 1);
  const orbit = g.parts.filter((q) => q.debris);
  assert.ok(orbit.length > 15);
  const swirl = orbit.reduce((s, q) => s + ((q.x - h.x) * q.vy - (q.y - h.y) * q.vx), 0);
  assert.ok(Math.abs(swirl) > 0, 'moving round, not just in');
});

await test('sustained fire destroys a black hole', () => {
  const g = quiet();
  g.player.inv = 1e9;
  const h = addHole(g, 175, 75); h.warm = 0;
  for (let i = 0; i < 400 && g.holes.length; i++) { h.x = 175; h.y = 75; h.vx = h.vy = 1e-9; g.player.x = 120; g.player.y = 75; run(g, 1 / 60, { ...idle, fx: 1 }); }
  assert.equal(g.holes.length, 0);
  assert.equal(g.score, 1000);
});

await test('a bomb clears the screen and is used up', () => {
  const g = quiet();
  for (const [x, y] of [[10, 10], [230, 140], [20, 130]]) addEnemy(g, 'drift', x, y, 0);
  stepGame(g, 1 / 60, { ...idle, bomb: true });
  run(g, 1.5);
  assert.equal(g.bombs, 2);
  assert.equal(g.enemies.length, 0);
});

await test('three hits end the game; a hit waits for respawn', () => {
  const g = quiet();
  g.player.inv = 0;
  addEnemy(g, 'seek', g.player.x, g.player.y, 0);
  run(g, 0.1);
  assert.equal(g.lives, 2);
  g.player.dead = 99;
  run(g, 1);
  assert.ok(g.player.dead > 0, 'still waiting');
  respawn(g);
  assert.equal(g.player.dead, 0);
  assert.equal(g.player.x, g.w / 2);
  for (let i = 0; i < 2; i++) {
    g.player.inv = 0; g.player.dead = 0;
    addEnemy(g, 'seek', g.player.x, g.player.y, 0);
    run(g, 0.1);
  }
  assert.equal(g.lives, 0);
  assert.equal(g.over, true);
});

await test('ten minutes of chaotic play stays sane, in both orientations', () => {
  for (const [w, h] of [[130, 250], [290, 180]]) {
    const g = createGame(w, h, seeded(w));
    let t = 0;
    for (let i = 0; i < 36000; i++) {
      t += 1 / 60;
      g.lives = 3;
      stepGame(g, 1 / 60, { mx: Math.cos(t), my: Math.sin(t * 1.3), fx: Math.cos(t * 3), fy: Math.sin(t * 3), bomb: i % 1200 === 0 });
      g.events.length = 0;
      if (i === 18000) resizeGame(g, h, w);
    }
    for (const o of [g.player, ...g.enemies, ...g.shots, ...g.holes, ...g.parts]) assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y));
    assert.ok(g.enemies.length <= 130 && g.holes.length <= 3 && g.parts.length <= 900, `${g.enemies.length} ${g.holes.length} ${g.parts.length}`);
    console.log(`   ${w}x${h}: score ${g.score}, ${g.enemies.length} enemies alive at the end`);
  }
});

await test('the grid springs back to rest', () => {
  const w = createWarp(240, 150);
  w.impulse(120, 75, 40, 140);
  for (let i = 0; i < 10; i++) w.step(1 / 60);
  const peak = w.energy();
  for (let i = 0; i < 600; i++) w.step(1 / 60);
  assert.ok(peak > 0.1 && w.energy() < peak / 50);
});

await test('high scores keep order, size and 3 letters', async () => {
  const mem = new Map();
  const s = createLocalScores({ getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) });
  for (let i = 1; i <= SIZE + 3; i++) await s.submit({ name: 'ab' + i, score: i * 10 });
  const list = await s.list();
  assert.equal(list.length, SIZE);
  assert.equal(list[0].score, (SIZE + 3) * 10);
  assert.ok(list.every((e) => /^[A-Z]{3}$/.test(e.name)));
  assert.equal(cleanName('a$$'), 'AAA');
  assert.equal(qualifies(list, 5), false);
  assert.equal((await s.submit({ name: 'zzz', score: 1 })).index, -1);
});

console.log(`${n} passed`);
