/* Paints the game state as lit dots of the terminal. All shapes are original.
   Nothing is left behind from the last frame: the buffer is cleared first. */
import { TYPES, TUNE, cellWorld } from './sim.js';
import { LOOK, sat } from './look.js';
const TAU = Math.PI * 2;
const TYPES_HP = { get brute() { return TYPES.brute.hp; } };
const INK = [7, 15, 19];
const hash = (a, b) => { let h = (Math.imul(a | 0, 73856093) ^ Math.imul(b | 0, 19349663)) >>> 0; h ^= h >>> 13; return (Math.imul(h, 0x5bd1e995) >>> 0) / 4294967296; };

/** knock the field back round a point (cells), so the object reads against a quiet patch of glass */
function clearAround(d, x, y, cells = LOOK.clearRadius) {
  if (LOOK.clear <= 0) return;
  const c = Math.floor(x / 5), r = Math.floor((y + d.oy) / 5);
  d.shade(c - cells, r - cells, cells * 2 + 1, cells * 2 + 1, 1 - LOOK.clear);
}

export function drawGame(d, g, pal, t, calm) {
  const hues = [pal.raspberry, pal.coral, pal.teal, pal.white];

  for (const q of g.parts) {
    // crisp: full strength, then a flicker out; nothing fades into a smear
    if (!q.debris && q.life < q.max * 0.25 && Math.floor(t * 30 + q.x) % 2) continue;
    d.plot(q.x, q.y, hues[q.hue], 1);
  }

  for (const r of g.rings) {
    const fade = 1 - r.r / r.max;
    if (fade < 0.15) continue;
    d.circle(r.x, r.y, r.r, r.harm ? pal.white : pal.teal, 1);
    if (r.harm) d.circle(r.x, r.y, Math.max(0, r.r - 2), pal.coral, 1);
  }

  for (const h of g.holes) {
    if (h.warm > 0) {          // opening: a ring of dots falling inwards
      const k = h.warm / 1.4;
      d.poly(h.x, h.y, 3 + k * 16, 18, t * 3, pal.white, 0.3 + (1 - k) * 0.6);
      continue;
    }
    const fill = Math.min(1, h.mass / TUNE.holeMaxMass), fed = fill;
    const rim = h.flash > 0 ? pal.white : pal.coral.map((v, i) => v + (pal.raspberry[i] - v) * fed);
    // a torn event horizon: stepped twelve times a second, a few dots out of place, an outer spray of white and coral
    const step = Math.floor(t * 12), n = Math.round(h.r * 8), gl = LOOK.holeGlitch;
    for (let i = 0; i < n; i++) {
      if ((i * 5 / n) % 1 > 0.78) continue;
      const a = (i / n) * TAU + h.spin, jr = (hash(i, step) - 0.5) * 2.6 * gl + 0.6;
      d.plot(h.x + Math.cos(a) * (h.r + jr), h.y + Math.sin(a) * (h.r + jr), hash(i + 91, step) < 0.12 ? pal.white : rim, 0.95);
    }
    for (let i = 0; i < n; i++) {
      if (hash(i, step + 400) > 0.34 + fill * 0.3) continue;
      const a = (i / n) * TAU - h.spin * 1.7, rr = h.r + 2.4 + hash(i, step + 7) * (2 + fill * 4);
      d.plot(h.x + Math.cos(a) * rr, h.y + Math.sin(a) * rr, hash(i, step + 9) < 0.5 ? pal.coral : pal.raspberry, 0.8);
    }
    // the collapse meter: a ring of decoded letters, tilting towards you and widening as the hole fills
    if (LOOK.holeMeter > 0) {
      const glyphs = 10 + Math.round(fill * 10), rc = h.r / 5 + 1.7 + fill * 3.6, tilt = 0.28 + 0.55 * fill;
      const hot = fill > 0.85 && Math.floor(t * 8) % 2;
      for (let k = 0; k < glyphs; k++) {
        const a = (k / glyphs) * TAU + h.spin * 0.7, front = Math.sin(a) > 0;
        const col = Math.floor(h.x / 5 + Math.cos(a) * rc), row = Math.floor((h.y + d.oy) / 5 + Math.sin(a) * rc * tilt);
        const c = hot ? pal.white : [pal.raspberry, pal.coral, pal.teal][k % 3];
        d.text('MWP'[(k + step) % 3 === 0 && hash(k, step) < 0.3 ? (k + 1) % 3 : k % 3], col, row, sat(c, LOOK.objectSat), front ? 1 : 0.4);
      }
    }
  }

  for (const q of g.pickups) {
    if (q.life < 2 && Math.floor(t * 8) % 2) continue;          // blinks as it runs out
    const x = q.x, y = q.y, s = 1 + Math.sin(q.age * 6) * 0.12;
    clearAround(d, x, y, 1);
    // one language for every pickup: a ring of white dots that turns, a coloured badge inside, never a solid enemy-style body.
    // teal = keeps you alive (shield), coral = hits harder (power), raspberry = clears the screen (bomb), the heart = an extra life
    const ring = 9 * s, n = 14;
    for (let i = 0; i < n; i++) {
      const an = (i / n) * TAU + t * 1.6;
      d.plot(x + Math.cos(an) * ring, y + Math.sin(an) * ring, pal.white, i % 2 ? 0.55 : 1);
    }
    if (q.type === 'shield') {                       // a shield: hexagon outline with a bar across
      d.poly(x, y, 4.6, 6, 0, sat(pal.teal, LOOK.objectSat), 1); d.line(x - 2, y, x + 2, y, pal.white, 1);
    } else if (q.type === 'power') {                 // a pointing arrow with a line through it: it goes through things
      const c = sat(pal.coral, LOOK.objectSat);
      d.line(x, y + 4, x, y - 4, c, 1); d.line(x, y - 4, x - 3, y - 1, c, 1); d.line(x, y - 4, x + 3, y - 1, c, 1);
      d.line(x, y - 1, x, y + 4, pal.white, 1);
    } else if (q.type === 'bomb') {                  // a round bomb with spikes
      const c = sat(pal.raspberry, LOOK.objectSat);
      d.circle(x, y, 2.6, c, 1); d.plot(x, y, pal.white, 1);
      for (let k = 0; k < 8; k++) { const an = (k / 8) * TAU + t * 2; d.plot(x + Math.cos(an) * 5, y + Math.sin(an) * 5, c, 1); }
    } else d.heart(x, y, pal);
    if (LOOK.keyline > 0) d.outline(x - 11, y - 11, x + 11, y + 11, INK, LOOK.keyline);
  }

  for (const e of g.enemies) {
    const warm = e.warm > 0;
    const a = warm ? 0.25 + 0.35 * (Math.sin(t * 40 + e.clock) > 0 ? 1 : 0) : 1;
    const grow = (warm ? 1 + e.warm * 1.6 : 1) * 1.35;
    const f = (c) => (e.flash > 0 ? pal.white : sat(c, LOOK.objectSat));
    const x = e.x, y = e.y;
    if (e.type !== 'spark' && e.type !== 'shard') clearAround(d, x, y);
    switch (e.type) {
      case 'drift': {          // four thick arms, turning
        for (let k = 0; k < 4; k++) {
          const an = e.spin * 1.5 + (k * TAU) / 4, r = 3.4 * grow;
          const ex = x + Math.cos(an) * r, ey = y + Math.sin(an) * r, nx = -Math.sin(an) * 0.7, ny = Math.cos(an) * 0.7;
          d.line(x + nx, y + ny, ex + nx, ey + ny, f(pal.lilac), a);
          d.line(x - nx, y - ny, ex - nx, ey - ny, f(pal.lilac), a);
          d.plot(ex + Math.cos(an + 1.6) * 1.5, ey + Math.sin(an + 1.6) * 1.5, f(pal.lilac), a);
        }
        d.plot(x, y, f(pal.white), a);
        break;
      }
      case 'seek': {           // breathing diamond
        const r = (3.3 + Math.sin(e.age * 6) * 0.5) * grow;
        d.fill(x, y, r, 4, 0, f(pal.coral), a);
        d.plot(x, y, f(pal.white), a);
        break;
      }
      case 'dodge': {          // a square ring with a heavy core
        const r = 3.9 * grow;
        d.poly(x, y, r, 4, Math.PI / 4, f(pal.teal), a);
        d.poly(x, y, r - 1, 4, Math.PI / 4, f(pal.teal), a);
        d.fill(x, y, r * 0.4, 4, Math.PI / 4, f(pal.white), a);
        if (e.daze > 0) d.poly(x, y, r + 3, 6, t * 6, pal.white, 0.9);      // fooled
        break;
      }
      case 'split': {          // a turning block with a counter-turning heart
        const r = 4.3 * grow;
        d.fill(x, y, r, 4, e.spin, f(pal.raspberry), a);
        d.fill(x, y, r * 0.45, 4, -e.spin * 1.7, f(pal.coral), a);
        break;
      }
      case 'shard':
        d.fill(x, y, 2.6 * grow, 3, e.spin * 3, f(pal.raspberry), a);
        break;
      case 'worm': {
        e.tail.forEach((s, i) => {
          const c = i % 3 ? pal.teal : pal.coral;
          d.plot(s.x, s.y, c, a); d.plot(s.x + 1, s.y, c, a); d.plot(s.x, s.y + 1, c, a); d.plot(s.x + 1, s.y + 1, c, a);
        });
        d.fill(x, y, 3 * grow, 4, 0, f(pal.teal), a);
        d.plot(x, y, f(pal.raspberry), a);
        break;
      }
      case 'spark': {
        const on = calm || Math.sin(t * 30 + e.clock * 5) > -0.3;
        for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) d.plot(x + i, y + j, i === j && on ? pal.coral : pal.white, a);
        break;
      }
      case 'dasher': {         // an arrowhead; while it aims, a dotted line shows where it will go
        const an = e.mode === 1 || e.mode === 2 ? Math.atan2(e.dy, e.dx) : Math.atan2(e.vy, e.vx);
        d.fill(x, y, 4.2 * grow, 3, an, f(e.mode === 1 ? pal.white : pal.coral), a);
        if (e.mode === 1) for (let k = 6; k < 70; k += 4) d.plot(x + Math.cos(an) * k, y + Math.sin(an) * k, pal.white, 0.7);
        break;
      }
      case 'mine': {           // a spiked ring that blinks
        d.poly(x, y, 3.4 * grow, 8, e.spin * 0.4, f(pal.raspberry), a);
        for (let k = 0; k < 4; k++) { const an = e.spin * 0.4 + (k * TAU) / 4; d.plot(x + Math.cos(an) * 5.2, y + Math.sin(an) * 5.2, f(pal.raspberry), a); }
        d.plot(x, y, Math.floor(t * 4 + e.clock) % 2 ? pal.white : pal.coral, a);
        break;
      }
      case 'brute': {          // a heavy hexagon whose core shrinks as it takes damage
        const k = e.hp / TYPES_HP.brute;
        d.fill(x, y, 6.2 * grow, 6, e.spin * 0.2, f(pal.raspberry), a);
        d.fill(x, y, (1.4 + 3.2 * k) * grow, 6, -e.spin * 0.5, f(pal.coral), a);
        break;
      }
      case 'bounce': {         // (no longer spawned)
        d.fill(x, y, 3 * grow, 3, Math.atan2(e.vy, e.vx), f(pal.coral), a);
        break;
      }
    }
    if (LOOK.keyline > 0 && e.type !== 'spark' && !warm) { const R = e.r * 1.4 + 3; d.outline(x - R, y - R, x + R, y + R, INK, LOOK.keyline); }
  }

  // the boss: pixels you chip away. Armour teal, body coral, eyes white (they flash red just before it fires), the core raspberry.
  const bs = g.boss;
  if (bs) {
    const cx = (c) => Math.round(bs.x + (c.i - bs.cols / 2) * bs.ps), cy = (c) => Math.round(bs.y + (c.j - bs.rows / 2) * bs.ps), q = Math.max(1, Math.round(bs.ps) - 1);
    const warn = bs.warm > 0, blink = warn && Math.floor(t * 8) % 2;
    for (const c of bs.cells) {
      let col, a = 1;
      if (c.flash > 0) col = pal.white;
      else if (c.ch === 'a') { col = sat(pal.teal, LOOK.objectSat); a = 0.55 + 0.15 * Math.min(3, c.hp); }
      else if (c.ch === 'E') col = bs.cdAim < 0.35 && !warn ? pal.raspberry : pal.white;
      else if (c.ch === 'C') col = Math.floor(t * 5) % 2 ? pal.white : sat(pal.raspberry, LOOK.objectSat);
      else col = sat(c.j > 4 ? pal.raspberry : pal.coral, LOOK.objectSat);
      if (blink) a = 0.35;
      const x0 = cx(c), y0 = cy(c);
      for (let dy = 0; dy < q; dy++) for (let dx = 0; dx < q; dx++) d.plot(x0 + dx, y0 + dy, col, a);
    }
    if (LOOK.keyline > 0 && !warn) { const W = bs.cols * bs.ps / 2 + 3, H = bs.rows * bs.ps / 2 + 3; d.outline(bs.x - W, bs.y - H, bs.x + W, bs.y + H, INK, LOOK.keyline); }
    if (warn) { const txt = 'WARNING', col = Math.floor(g.w / 10 - txt.length / 2); if (Math.floor(t * 4) % 2) d.text(txt, col, Math.floor(g.h / 10), pal.raspberry); }
    else {                                           // how much is left: a bar along the top that shrinks as it is chipped away
      const full = g.w * 0.5, x0 = (g.w - full) / 2, frac = bs.cells.length / bs.total;
      d.line(x0, 2, x0 + full, 2, pal.teal, 0.25);
      d.line(x0, 2, x0 + full * frac, 2, frac < 0.34 ? pal.raspberry : pal.coral, 1);
      d.line(x0, 3, x0 + full * frac, 3, frac < 0.34 ? pal.raspberry : pal.coral, 0.6);
    }
  }
  const hueB = [pal.raspberry, pal.coral, pal.teal, pal.white];
  for (const b of g.bullets) {                       // white-hot centre, coloured cross, so they read on any field
    const c = sat(hueB[b.hue % 4], 1.6), x = Math.round(b.x), y = Math.round(b.y);
    d.plot(x, y, pal.white, 1);
    d.plot(x - 1, y, c, 1); d.plot(x + 1, y, c, 1); d.plot(x, y - 1, c, 1); d.plot(x, y + 1, c, 1);
  }

  // the gauges round the heart. Inner ring: three shield segments, bright when held, a dark empty socket when spent.
  // Outer ring: the charge meter, a faint track that fills clockwise from the top in thick coral and flashes when it is ready.
  const p = g.player;
  if (p.dead <= 0) {
    const K = LOOK.gaugeSize, teal = sat(pal.teal, LOOK.objectSat), coral = sat(pal.coral, LOOK.objectSat);
    const hurt = p.inv > 0 && p.shield < TUNE.shieldMax && p.inv > 0.6 && Math.floor(t * 20) % 2;
    const R = 10.5 * K, segs = Math.max(1, TUNE.shieldMax), span = (TAU / segs) * 0.78;
    for (let seg = 0; seg < segs; seg++) {
      const on = seg < p.shield, mid = -Math.PI / 2 + (seg * TAU) / segs + (calm ? 0 : t * 0.4);
      const n = Math.max(6, Math.round(span * R / 0.9));
      for (let k = 0; k < n; k++) {
        const an = mid + ((k / (n - 1)) - 0.5) * span, c = Math.cos(an), s2 = Math.sin(an);
        if (on) {
          d.plot(p.x + c * R, p.y + s2 * R, hurt ? pal.white : teal, 1);
          d.plot(p.x + c * (R + 1), p.y + s2 * (R + 1), hurt ? pal.white : teal, 1);
          d.plot(p.x + c * (R + 2), p.y + s2 * (R + 2), pal.white, k % 3 ? 0 : 0.7);
        } else if (k % 3 === 0) d.plot(p.x + c * (R + 0.5), p.y + s2 * (R + 0.5), teal, 0.28);       // the empty socket
      }
    }
    const full = g.charge >= 1, RC = 15.5 * K, ticks = Math.round(RC * TAU / 1.1), lit = Math.round(g.charge * ticks);
    const grav = g.gravT > 0, flash = (full && !grav && Math.floor(t * 10) % 2) || (grav && Math.floor(t * 6) % 2);
    for (let k = 0; k < ticks; k++) {
      const an = -Math.PI / 2 + (k / ticks) * TAU, c = Math.cos(an), s2 = Math.sin(an);
      if (k < lit) {
        const col = flash ? pal.white : grav ? teal : coral;
        d.plot(p.x + c * RC, p.y + s2 * RC, col, 1); d.plot(p.x + c * (RC + 1), p.y + s2 * (RC + 1), col, 1);
        if (k === lit - 1 && !full) { d.plot(p.x + c * (RC - 1), p.y + s2 * (RC - 1), pal.white, 1); d.plot(p.x + c * (RC + 2), p.y + s2 * (RC + 2), pal.white, 1); }
      } else if (k % 3 === 0) d.plot(p.x + c * (RC + 0.5), p.y + s2 * (RC + 0.5), coral, 0.3);      // the empty track
    }
    {                                                // the mark where the meter is enough to switch the mode on
      const an = -Math.PI / 2 + TUNE.gravMin * TAU, c = Math.cos(an), s2 = Math.sin(an), ready = g.charge >= TUNE.gravMin && !grav;
      for (let k = -1; k < 3; k++) d.plot(p.x + c * (RC + k), p.y + s2 * (RC + k), ready ? pal.white : coral, ready ? 1 : 0.6);
    }
    if (grav) {                                      // the orbit lane, faint, so the mode reads at a glance
      for (let k = 0; k < 40; k++) { const an = (k / 40) * TAU + t * 0.6; d.plot(p.x + Math.cos(an) * 14, p.y + Math.sin(an) * 14, teal, 0.22); }
    }
    if (full && !grav) for (let q = 0; q < 4; q++) {         // full: four marks point outwards
      const an = (q * TAU) / 4 + (calm ? 0 : t * 2), c = Math.cos(an), s2 = Math.sin(an);
      for (let k = 3; k < 6; k++) d.plot(p.x + c * (RC + k), p.y + s2 * (RC + k), flash ? coral : pal.white, 1);
    }
  }

  // anti-gravity: shrapnel in orbit round the heart (bright, with a short tail), and loose pieces still on their way in
  if (g.shrap.length) {
    const hues = [pal.raspberry, pal.coral, pal.teal, pal.white];
    for (const q of g.shrap) {
      const c = sat(hues[q.hue], LOOK.objectSat);
      if (q.orbit) {
        const tx = -Math.sin(q.a) * Math.sign(q.w || 1), ty = Math.cos(q.a) * Math.sign(q.w || 1);
        d.plot(q.x, q.y, pal.white, 1); d.plot(q.x + 1, q.y, c, 1); d.plot(q.x, q.y + 1, c, 1);
        d.plot(q.x - tx * 2, q.y - ty * 2, c, 0.8); d.plot(q.x - tx * 4, q.y - ty * 4, c, 0.4);
      } else if (q.life > 1.5 || Math.floor(t * 12) % 2) { d.plot(q.x, q.y, c, 0.9); d.plot(q.x + 1, q.y, pal.white, 0.6); }
    }
  }

  for (const s of g.shots) {
    const m = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / m, uy = s.vy / m;
    d.plot(s.x, s.y, pal.white, 1);
    d.plot(s.x - ux, s.y - uy, pal.white, 0.9);
    d.plot(s.x - ux * 2, s.y - uy * 2, pal.coral, 0.55);
    for (let k = 3; k <= 2 + Math.min(4, s.pierce || 0) * 2; k++) d.plot(s.x - ux * k, s.y - uy * k, k % 2 ? pal.coral : pal.white, 0.8);
  }
}
