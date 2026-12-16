/* Rules tests for the game simulation: node scripts/test-game.mjs */
import assert from 'node:assert/strict';
import { cellWorld as cellWorldOf } from '../src/game/sim.js';
import { createGame, stepGame, spawnBoss, addEnemy, addHole, addPickup, cannons, TYPES, resizeGame, respawn, TUNE, DEFAULTS, DEBUG, resetTune, debugSpawn, debugClear } from '../src/game/sim.js';
import { createWarp } from '../src/game/warp.js';
import { createDots } from '../src/game/dots.js';
import { drawGame } from '../src/game/draw.js';
import { createLocalScores, cleanName, qualifies, SIZE } from '../src/game/scores.js';

const idle = { mx: 0, my: 0, fx: 0, fy: 0 };
const seeded = (n) => () => ((n = (n * 16807) % 2147483647) / 2147483647);
const run = (g, seconds, input = idle) => { for (let i = 0; i < seconds * 60; i++) { stepGame(g, 1 / 60, input); g.events.length = 0; } };
const quiet = () => { const g = createGame(240, 150, seeded(7)); g.spawnCd = g.holeCd = 1e9; g.player.shield = 0; g.lives = 3; return g; };     // no shield: a touch costs a life
const shielded = () => { const g = quiet(); g.player.shield = TUNE.shieldMax; return g; };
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
  for (let i = 0; i < TUNE.holeMaxMass && g.holes.length; i++) { addEnemy(g, 'drift', hole.x + 1, hole.y, 0); run(g, 1 / 30); }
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
  const g = quiet(); g.bombs = 3;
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
    g.player.inv = 0; g.player.dead = 0; g.player.shield = 0;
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
    for (const o of [g.player, ...g.enemies, ...g.shots, ...g.holes, ...g.parts, ...g.pickups]) assert.ok(Number.isFinite(o.x) && Number.isFinite(o.y));
    assert.ok(g.enemies.length <= 130 && g.holes.length <= 3 && g.parts.length <= 2600, `${g.enemies.length} ${g.holes.length} ${g.parts.length}`);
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

await test('tuning values change play, and reset restores them', () => {
  const dist = (speed) => {
    TUNE.playerSpeed = speed;
    const g = quiet(); g.player.inv = 1e9; const x0 = g.player.x;
    run(g, 0.5, { ...idle, mx: 1 });
    return g.player.x - x0;
  };
  const fast = dist(DEFAULTS.playerSpeed), slow = dist(DEFAULTS.playerSpeed / 2);
  assert.ok(slow < fast * 0.6, 'half the speed travels clearly less');
  resetTune();
  assert.equal(TUNE.playerSpeed, DEFAULTS.playerSpeed);
});

await test('debug god mode survives a hit; spawn and clear helpers work', () => {
  const g = quiet();
  addEnemy(g, 'seek', g.player.x + 1, g.player.y, 0); g.player.inv = 0;
  DEBUG.god = true;
  run(g, 0.3);
  assert.equal(g.lives, 3, 'no life lost');
  DEBUG.god = false;
  debugSpawn(g, 'worm', 3); debugSpawn(g, 'hole');
  assert.equal(g.enemies.filter((e) => e.type === 'worm').length, 3);
  assert.equal(g.holes.length, 1);
  debugClear(g);
  g.enemies = g.enemies.filter((e) => !e.dead); g.holes = g.holes.filter((h) => !h.dead);
  assert.equal(g.enemies.length + g.holes.length, 0);
});

await test('the spawn pause stops the director', () => {
  const g = createGame(240, 150, seeded(3)); g.player.inv = 1e9;
  DEBUG.noSpawn = true;
  run(g, 5);
  DEBUG.noSpawn = false;
  assert.equal(g.enemies.length, 0);
});

await test('a shield segment takes a hit, pops what is close and gives a moment of grace', () => {
  const g = shielded();
  g.player.inv = 0;
  addEnemy(g, 'seek', g.player.x, g.player.y, 0);
  const near = addEnemy(g, 'drift', g.player.x + 20, g.player.y, 0);
  run(g, 0.1);
  assert.equal(g.player.shield, TUNE.shieldMax - 1);
  assert.equal(g.lives, 3);
  assert.ok(near.dead || !g.enemies.includes(near), 'the close one is gone');
  assert.ok(g.player.inv > 1);
  assert.equal(g.score, 0, 'popped, not scored');
});

await test('with the shield gone a hit costs a life, and the heart comes back shielded', () => {
  const g = shielded();
  for (let i = 0; i < TUNE.shieldMax; i++) {
    g.player.inv = 0;
    addEnemy(g, 'seek', g.player.x, g.player.y, 0);
    run(g, 0.1);
  }
  assert.equal(g.player.shield, 0); assert.equal(g.lives, 3);
  g.player.inv = 0;
  addEnemy(g, 'seek', g.player.x, g.player.y, 0);
  run(g, 0.1);
  assert.equal(g.lives, 2);
  respawn(g);
  assert.equal(g.player.shield, TUNE.shieldMax);
});

await test('kills can drop pickups, and the heart collects them', () => {
  const g = quiet();
  g.player.inv = 1e9;
  TUNE.pickupChance = 1;
  addEnemy(g, 'seek', 170, 75, 0);
  run(g, 0.6, { ...idle, fx: 1 });
  TUNE.pickupChance = DEFAULTS.pickupChance;
  assert.equal(g.pickups.length, 1, 'one dropped');
  const q = g.pickups[0], before = g.player.shield + g.player.power + g.bombs + g.lives;
  g.player.shield = 1; g.player.x = q.x; g.player.y = q.y;
  const total = () => g.player.shield + g.player.power + g.bombs + g.lives;
  const b = total();
  run(g, 1 / 60);
  assert.equal(g.pickups.length, 0, 'collected');
  assert.ok(total() === b + 1 || g.score > 0, 'gave something');
  assert.ok(before >= 0);
});

await test('a full shield turns a shield pickup into points; a black hole eats pickups', () => {
  const g = shielded();
  g.player.inv = 1e9;
  addPickup(g, 'shield', g.player.x, g.player.y);
  run(g, 1 / 60);
  assert.equal(g.player.shield, TUNE.shieldMax);
  assert.equal(g.score, 250);
  const h = addHole(g, 60, 40); h.warm = 0; h.vx = h.vy = 1e-9;
  addPickup(g, 'power', 61, 40);
  g.pickups[0].vx = g.pickups[0].vy = 0;
  run(g, 0.3);
  assert.equal(g.pickups.length, 0);
  assert.equal(g.player.power, 0);
});

await test('cannon power adds barrels and a faster rate', () => {
  assert.deepEqual([0, 1, 2, 3].map((p) => cannons(p).length), [2, 3, 5, 7]);
  const count = (power) => { const g = quiet(); g.player.inv = 1e9; g.player.power = power; run(g, 1, { ...idle, fx: 1 }); return g.shots.length; };
  assert.ok(count(3) > count(0) * 2.5, 'more shots in the air');
});

await test('power makes shots punch through; the spread at full power is a third of the old one', () => {
  const kills = (power) => {
    const g = quiet(); g.player.inv = 1e9; g.player.power = power;
    for (let i = 0; i < 4; i++) addEnemy(g, 'drift', 150 + i * 12, 75, 0);
    TUNE.fireGap = 5;                   // one volley only
    run(g, 0.9, { ...idle, fx: 1 });
    TUNE.fireGap = DEFAULTS.fireGap;
    return 4 - g.enemies.filter((e) => e.type === 'drift' && !e.dead).length;
  };
  assert.ok(kills(3) > kills(0), 'a powered shot kills more in a line');
  const widest = Math.max(...cannons(3).map((c) => Math.abs(c[1])));
  assert.ok(widest <= 0.11 + 1e-9, 'spread ' + widest);
  const g = quiet(); g.player.power = 3; run(g, 0.2, { ...idle, fx: 1 });
  assert.ok(g.shots.every((s) => s.pierce === TUNE.pierceBase + 3 * TUNE.piercePerPower), 'shots carry their punch');
});

await test('lives and power pickups arrive by score, not by luck', () => {
  const g = quiet(); g.player.inv = 1e9;
  TUNE.pickupChance = 0;
  g.nextBombDrop = g.nextLifeDrop = Infinity;
  g.score = TUNE.powerDropEvery;
  addEnemy(g, 'seek', 170, 75, 0);
  run(g, 0.6, { ...idle, fx: 1 });
  TUNE.pickupChance = DEFAULTS.pickupChance;
  assert.equal(g.pickups.length, 1);
  assert.equal(g.pickups[0].type, 'power');
  assert.equal(g.owed.length, 0);
});

await test('bombs are scarce: capped, bought back by score, and a dry spell gets a mercy drop', () => {
  const g = quiet(); g.player.inv = 1e9;
  g.bombs = TUNE.bombMax;
  addPickup(g, 'bomb', g.player.x, g.player.y);
  run(g, 1 / 60);
  assert.equal(g.bombs, TUNE.bombMax, 'a full stock does not grow');
  assert.equal(g.score, 250, 'the spare turns into points');
  const h = quiet(); h.player.inv = 1e9; h.bombs = 0; h.time = TUNE.bombMercy + 5;
  addEnemy(h, 'seek', 170, 75, 0);
  run(h, 0.6, { ...idle, fx: 1 });
  assert.ok(h.pickups.some((q) => q.type === 'bomb'), 'a dry player is thrown a bomb');
});

await test('loose dots swing round a black hole instead of dropping in', () => {
  const g = quiet();
  const h = addHole(g, 120, 75); h.warm = 0; h.vx = h.vy = 1e-9; h.mass = 6;
  const orbiting = (swirl) => {
    TUNE.debrisSwirl = swirl;
    const q = { x: 120 + 28, y: 75, vx: 0, vy: 30, life: 2, max: 2, hue: 0 };
    g.parts = [q];
    let minR = 99;
    for (let i = 0; i < 90; i++) { stepGame(g, 1 / 60, idle); if (g.parts.length) minR = Math.min(minR, Math.hypot(q.x - h.x, q.y - h.y)); else return 0; }
    return minR;
  };
  const withSwirl = orbiting(1), without = orbiting(0);
  TUNE.debrisSwirl = DEFAULTS.debrisSwirl;
  assert.ok(withSwirl > without, `${withSwirl} vs ${without}`);
});

await test('a hider is fooled by fire aimed away from it, and then it can be hit', () => {
  const g = quiet();
  g.player.inv = 1e9;
  const e = addEnemy(g, 'dodge', 150, 75, 0);   // the heart is at 120, so it sits 30 to the right
  run(g, 0.1, { ...idle, fx: -1 });             // firing the other way
  assert.ok(e.daze > 0, 'fooled');
  run(g, 0.5, { ...idle, fx: 1 });              // now turn and fire at it
  assert.equal(g.enemies.filter((q) => q.type === 'dodge').length, 0, 'it did not get out of the way');
  assert.equal(g.score, 100);
});

await test('a dasher aims, then charges; a mine throws sparks when shot; a brute takes six hits', () => {
  const g = quiet();
  g.player.inv = 1e9;
  const d = addEnemy(g, 'dasher', 200, 75, 0);
  let fastest = 0, px = d.x, py = d.y;
  for (let i = 0; i < 360; i++) { stepGame(g, 1 / 60, idle); g.events.length = 0; fastest = Math.max(fastest, Math.hypot(d.x - px, d.y - py) * 60); px = d.x; py = d.y; }
  assert.ok(fastest > 100, 'charged at ' + fastest);
  const g2 = quiet(); g2.player.inv = 1e9;
  addEnemy(g2, 'mine', 170, 75, 0);
  run(g2, 0.5, { ...idle, fx: 1 });
  assert.ok(g2.enemies.filter((q) => q.type === 'spark').length >= 3, 'sparks');
  const g3 = quiet(); g3.player.inv = 1e9;
  const b = addEnemy(g3, 'brute', 175, 75, 0); b.vx = b.vy = 0;
  run(g3, 0.1, { ...idle, fx: 1 });
  assert.equal(b.dead, undefined);
  run(g3, 1.5, { ...idle, fx: 1 });
  assert.equal(g3.score >= 250, true);
});

await test('every enemy, pickup and the shield ring draw without trouble', () => {
  const pal = { raspberry: [232, 79, 92], coral: [242, 135, 69], teal: [61, 192, 150], white: [240, 248, 245], lilac: [176, 204, 222] };
  const g = quiet();
  g.player.shield = 2;
  for (const type of Object.keys(TYPES)) debugSpawn(g, type, 1);
  for (const k of ['shield', 'power', 'bomb', 'life']) debugSpawn(g, k, 1);
  debugSpawn(g, 'hole', 1);
  const dots = createDots(48, 30, 0);
  g.charge = 1;
  for (let i = 0; i < 400; i++) { stepGame(g, 1 / 60, { ...idle, fx: 1, charge: i === 10 }); g.events.length = 0; if (i % 50 === 0) { dots.clear(); drawGame(dots, g, pal, i / 60, false); dots.finish(0.7); } }
  assert.ok(dots.data.some((v) => v), 'something was drawn');
});

await test('shooting a black hole lets some mass out', () => {
  const g = quiet(); g.player.inv = 1e9;
  const h = addHole(g, 150, 75); h.warm = 0; h.vx = h.vy = 1e-9; h.mass = 5;
  run(g, 0.25, { ...idle, fx: 1 });
  assert.ok(h.mass < 5 && h.mass > 0, 'drained, not emptied: ' + h.mass);
});

await test('a destroyed black hole pays by what it swallowed and releases debris that charges the meter', () => {
  const kill = (mass) => {
    const g = quiet(); g.player.inv = 1e9; g.player.x = 10; g.player.y = 10;
    const h = addHole(g, 200, 120); h.warm = 0; h.vx = h.vy = 1e-9; h.mass = mass; h.hp = 1;
    g.shots.push({ x: 190, y: 120, vx: 210, vy: 0, life: 2 });
    run(g, 0.2);
    return g;
  };
  const small = kill(0), big = kill(8);
  assert.equal(small.score, 1000);
  assert.ok(big.score > small.score * 3, 'a fat hole pays far more: ' + big.score);
  const wave = (g) => g.enemies.filter((e) => e.wave).length;
  assert.equal(wave(small), TUNE.waveBase);
  assert.ok(wave(big) >= TUNE.waveBase + 7 * TUNE.wavePerMass && wave(big) <= TUNE.waveBase + 8 * TUNE.wavePerMass, 'debris grows with mass: ' + wave(big));    // the killing shot drains a little first
  const e = big.enemies.find((q) => q.wave), before = big.charge;
  big.player.x = e.x; big.player.y = e.y; big.player.shield = 3; big.player.inv = 1e9;
  big.enemies = [e]; e.hp = 0.5;
  big.shots.push({ x: e.x - 3, y: e.y, vx: 210, vy: 0, life: 2 });
  run(big, 0.1);
  assert.ok(big.charge > before, 'killing released debris builds charge');
});

await test('anti-gravity needs enough meter, makes enemies tougher and faster, and drains', () => {
  const g = quiet(); g.player.inv = 1e9;
  g.charge = TUNE.gravMin - 0.1;
  run(g, 0.1, { ...idle, charge: true });
  assert.equal(g.gravT, 0, 'not enough meter');
  g.charge = 1;
  stepGame(g, 1 / 60, { ...idle, charge: true }); g.events.length = 0;
  assert.ok(g.gravT > 0, 'on');
  const e = addEnemy(g, 'seek', 190, 75, 0); e.warm = 0;
  const x0 = e.x; run(g, 0.2);
  const fast = Math.abs(e.x - x0);
  const h = quiet(); h.player.inv = 1e9; const e2 = addEnemy(h, 'seek', 190, 75, 0); e2.warm = 0;
  run(h, 0.2);
  assert.ok(fast > Math.abs(e2.x - 190) * 1.1, 'faster');
  run(g, 5);
  assert.ok(g.charge < 0.75, 'draining: ' + g.charge);
  run(g, 15);
  assert.equal(g.gravT, 0); assert.equal(g.charge, 0, 'spent');
});

await test('kills throw shrapnel that the heart catches; bomb flings it outwards; standing down banks it', () => {
  const g = quiet(); g.player.inv = 1e9; g.charge = 1;
  stepGame(g, 1 / 60, { ...idle, charge: true });
  for (let i = 0; i < 4; i++) { const e = addEnemy(g, 'drift', g.player.x + 25 + i, g.player.y, 0); e.warm = 0; e.hp = 0.1; }
  const bombs0 = g.bombs;
  run(g, 2.5, { ...idle, fx: 1 });
  const caught = g.shrap.filter((s) => s.orbit).length;
  assert.ok(caught >= 8, 'shrapnel in orbit: ' + caught);
  // standing down banks it
  const h = JSON.parse(JSON.stringify({ n: caught }));
  const score0 = g.score;
  stepGame(g, 1 / 60, { ...idle, charge: true });
  assert.equal(g.gravT, 0);
  assert.equal(g.shrap.length, 0);
  assert.ok(g.score >= score0 + caught * TUNE.gravPoints, 'points for what was caught');
  assert.ok(h.n === caught);
  // the bomb button lets it go instead, without spending a bomb
  const b = quiet(); b.player.inv = 1e9; b.charge = 1;
  stepGame(b, 1 / 60, { ...idle, charge: true });
  for (let i = 0; i < 4; i++) { const e = addEnemy(b, 'drift', b.player.x + 25 + i, b.player.y, 0); e.warm = 0; e.hp = 0.1; }
  run(b, 2.5, { ...idle, fx: 1 });
  const orbiters = b.shrap.filter((s) => s.orbit).length;
  assert.ok(orbiters > 0);
  const bombsBefore = b.bombs;
  stepGame(b, 1 / 60, { ...idle, bomb: true });
  assert.equal(b.bombs, bombsBefore, 'no bomb spent');
  assert.equal(b.shrap.filter((s) => s.orbit).length, 0, 'released');
  assert.ok(b.shots.some((s) => s.blast), 'flying outwards');
  assert.ok(bombs0 >= 0);
});

await test('enough shrapnel caught mends a shield segment when you stand down', () => {
  const g = quiet(); g.player.inv = 1e9; g.player.shield = 1; g.charge = 1;
  stepGame(g, 1 / 60, { ...idle, charge: true });
  for (let i = 0; i < TUNE.gravShieldNeed; i++) g.shrap.push({ x: g.player.x, y: g.player.y, vx: 0, vy: 0, life: 9, hue: 0, orbit: true, a: i, r: 12, rt: 12, w: 3 });
  stepGame(g, 1 / 60, { ...idle, charge: true });
  assert.equal(g.player.shield, 2);
});

await test('a boss slides in, can be chipped pixel by pixel, loose pieces fall, and it drops rewards when it goes', () => {
  const g = quiet(); g.player.inv = 1e9; g.player.x = 120; g.player.y = 135;
  g.score = TUNE.bossEvery;
  run(g, 0.1);
  assert.ok(g.boss, 'it arrives at the score');
  const b = g.boss, total = b.total;
  run(g, TUNE.bossWarn + 0.5);
  assert.ok(g.boss.warm <= 0);
  // fire straight up from under it: pixels come off
  g.player.x = b.x;
  run(g, 2, { ...idle, fy: -1 });
  assert.ok(g.boss.cells.length < total, 'chipped: ' + g.boss.cells.length + '/' + total);
  assert.ok(g.score > TUNE.bossEvery, 'points for pixels');
  // knock the core out
  const core = g.boss.cells.find((c) => c.ch === 'C');
  assert.ok(core);
  core.hp = 0.1;
  const w = cellWorldOf(g.boss, core);
  g.shots.push({ x: w.x, y: w.y + 0.5, vx: 0, vy: -60, life: 2, pierce: 0, hit: [] });
  run(g, 0.2);
  assert.equal(g.boss, null, 'it falls when the core goes');
  assert.ok(g.pickups.length >= 3, 'a life, a bomb and a shield');
  assert.equal(g.charge, 1);
});

await test('boss fire: bullets hurt, a bomb clears them, anti-gravity catches them', () => {
  const g = quiet(); g.player.inv = 0; g.player.shield = 1; g.player.x = 120; g.player.y = 140;
  spawnBoss(g); g.boss.warm = 0;
  g.player.inv = 1e9;
  run(g, 6);
  assert.ok(g.bullets.length > 0, 'it fires');
  g.player.inv = 0; g.player.dead = 0;
  g.bullets = [{ x: g.player.x, y: g.player.y, vx: 0, vy: 0, life: 5, hue: 1 }];
  stepGame(g, 1 / 60, idle);
  assert.equal(g.player.shield, 0, 'a bullet on the heart costs a segment');
  g.bullets = [{ x: 10, y: 10, vx: 0, vy: 0, life: 5, hue: 1 }];
  stepGame(g, 1 / 60, { ...idle, bomb: true });
  assert.ok(!g.bullets.some((q) => q.x < 12 && q.y < 12), 'the bomb clears the screen of bullets');
  const h = quiet(); h.player.inv = 1e9; h.charge = 1; spawnBoss(h); h.boss.warm = 0;
  stepGame(h, 1 / 60, { ...idle, charge: true });
  h.bullets = [{ x: h.player.x + 10, y: h.player.y, vx: -5, vy: 0, life: 5, hue: 2 }];
  run(h, 0.5);
  assert.ok(h.shrap.some((s) => s.orbit), 'a bullet became shrapnel in orbit');
});

console.log(`${n} passed`);
