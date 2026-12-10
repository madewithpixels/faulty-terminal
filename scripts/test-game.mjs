/* Rules tests for the game simulation: node scripts/test-game.mjs */
import assert from 'node:assert/strict';
import { createGame, stepGame, addEnemy, addHole, resizeGame, HOLE_MAX_MASS } from '../src/game/sim.js';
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
  addEnemy(g, 'null', 180, 75, 0).vx = 0;
  g.enemies[0].vy = 0;
  run(g, 1, { ...idle, fx: 1 });
  assert.equal(g.enemies.length, 0);
  assert.equal(g.score, 100);
});

await test('a fork splits in two', () => {
  const g = quiet();
  addEnemy(g, 'fork', 170, 75, 0).hp = 1;
  run(g, 0.45, { ...idle, fx: 1 });
  assert.ok(g.score >= 150);
});

await test('a black hole pulls the player and can be outrun', () => {
  const g = quiet();
  g.player.inv = 0;
  addHole(g, 150, 75).warm = 0;
  const x = g.player.x;
  run(g, 0.3);
  assert.ok(g.player.x > x, 'pulled towards it');
  const y = g.player.x;
  run(g, 0.5, { ...idle, mx: -1 });
  assert.ok(g.player.x < y, 'full stick escapes');
});

await test('a black hole bends shots', () => {
  const g = quiet();
  addHole(g, 150, 100).warm = 0;
  run(g, 0.2, { ...idle, fx: 1 });
  assert.ok(g.shots.some((s) => s.vy > 5));
});

await test('a black hole swallows enemies, grows, then bursts', () => {
  const g = quiet();
  g.player.inv = 1e9;
  const hole = addHole(g, 60, 40);
  hole.warm = 0;
  for (let i = 0; i < HOLE_MAX_MASS; i++) { addEnemy(g, 'null', 62, 40, 0); run(g, 1 / 30); }
  assert.equal(g.holes.length, 0, 'burst');
  assert.equal(g.enemies.length, 10, 'spills dead pixels');
  assert.equal(g.score, 0);
});

await test('sustained fire destroys a black hole', () => {
  const g = quiet();
  g.player.inv = 1e9;
  addHole(g, 175, 75).warm = 0;
  for (let i = 0; i < 300 && g.holes.length; i++) { g.player.x = 120; g.player.y = 75; run(g, 1 / 60, { ...idle, fx: 1 }); }
  assert.equal(g.holes.length, 0);
  assert.equal(g.score, 1000);
});

await test('a bomb clears the screen and is used up', () => {
  const g = quiet();
  for (const [x, y] of [[10, 10], [230, 140], [20, 130]]) addEnemy(g, 'null', x, y, 0);
  stepGame(g, 1 / 60, { ...idle, bomb: true });
  run(g, 1.5);
  assert.equal(g.bombs, 2);
  assert.equal(g.enemies.length, 0);
});

await test('three hits end the game', () => {
  const g = quiet();
  for (let i = 0; i < 3; i++) {
    g.player.inv = 0; g.player.dead = 0;
    addEnemy(g, 'null', g.player.x, g.player.y, 0);
    run(g, 0.1);
  }
  assert.equal(g.lives, 0);
  assert.equal(g.over, true);
});

await test('ten minutes of chaotic play stays sane, in both orientations', () => {
  for (const [w, h] of [[100, 216], [255, 159]]) {
    const g = createGame(w, h, seeded(w));
    let t = 0;
    for (let i = 0; i < 36000; i++) {
      t += 1 / 60;
      g.lives = 3;
      stepGame(g, 1 / 60, { mx: Math.cos(t), my: Math.sin(t * 1.3), fx: Math.cos(t * 3), fy: Math.sin(t * 3), bomb: i % 1200 === 0 });
      g.events.length = 0;
      if (i === 18000) resizeGame(g, h, w);
    }
    for (const o of [g.player, ...g.enemies, ...g.shots, ...g.holes]) assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y));
    assert.ok(g.enemies.length < 90 && g.holes.length <= 3 && g.parts.length <= 420, `${g.enemies.length} ${g.holes.length}`);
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
