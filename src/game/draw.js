/* Paints the game state into terminal cells. All shapes are original.
   The simulation works in units; UNIT of them make one cell. */
import { UNIT } from './field.js';

export function drawGame(d, g, cols, t, calm) {
  const white = cols.white;
  const at = (v) => v / UNIT;

  for (const q of g.parts) {
    const c = q.kind === 'pixel' || q.kind === 'player' ? cols.raspberry
      : q.kind === 'fork' || q.kind === 'prong' || q.kind === 'glitch' ? cols.coral : cols.teal;
    d.plot(at(q.x), at(q.y), c, Math.min(1, q.life * 2.4));
  }

  for (const h of g.holes) {
    const x = at(h.x), y = at(h.y), r = at(h.r);
    if (h.warm > 0) { d.circle(x, y, 2 + h.warm * 8, cols.teal, 0.7); continue; }
    d.disc(x, y, r + 0.6, cols.void);       // the dead sector
    // three arms of glyphs draining in
    for (let arm = 0; arm < 3; arm++) for (let i = 0; i < 9; i++) {
      const k = (i / 9 + t * (calm ? 0.15 : 0.45)) % 1;       // 0 outside, 1 swallowed
      const rr = r + 1 + (1 - k) * (r * 1.8 + 5);
      const a = (arm / 3) * Math.PI * 2 + k * 3.4 + t * 0.4;
      d.plot(x + Math.cos(a) * rr, y + Math.sin(a) * rr, k > 0.7 ? white : cols.teal, 0.35 + k * 0.6);
    }
    // broken rim, warming to red the closer it is to bursting
    const fed = h.mass / 8;
    const rim = h.flash > 0 ? white : cols.coral.map((v, i) => v + (cols.raspberry[i] - v) * fed);
    const n = Math.round(r * 9), turn = t * (0.6 + fed * 2.4);
    for (let i = 0; i < n; i++) {
      if ((i * 6 / n) % 1 > 0.68) continue;                   // six segments with gaps
      const a = (i / n) * Math.PI * 2 - turn;
      d.plot(x + Math.cos(a) * (r + 0.5), y + Math.sin(a) * (r + 0.5), rim);
    }
  }

  for (const e of g.enemies) {
    const x = Math.round(at(e.x)), y = Math.round(at(e.y)), flash = e.flash > 0;
    const put = (dx, dy, c, k) => d.plot(x + dx, y + dy, flash ? white : c, k);
    if (e.warm > 0) {                       // arriving: corners closing in
      const r = Math.round(at(e.r) + e.warm * 4);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) d.plot(x + sx * r, y + sy * r, white, 0.6);
      continue;
    }
    if (e.type === 'null') {                // hollow box; the slash goes as it takes hits
      for (let i = -2; i <= 2; i++) { put(i, -2, cols.teal); put(i, 2, cols.teal); put(-2, i, cols.teal); put(2, i, cols.teal); }
      if (e.hp > 1) put(0, 0, cols.teal, 0.85);
      if (e.hp > 2) { put(-1, 1, cols.teal, 0.85); put(1, -1, cols.teal, 0.85); }
    } else if (e.type === 'pixel') {        // a stuck pixel
      for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) put(i, j, cols.raspberry);
    } else if (e.type === 'fork') {
      for (const [i, j] of [[0, 2], [0, 1], [0, 0], [-1, -1], [-2, -2], [1, -1], [2, -2]]) put(i, j, cols.coral);
    } else if (e.type === 'prong') {
      for (const [i, j] of [[0, 1], [0, 0], [-1, -1], [1, -1]]) put(i, j, cols.coral);
    } else if (e.type === 'leak') {         // a growing puddle with a drip
      const r = Math.max(2, Math.round(at(e.r)));
      d.circle(x, y, r, flash ? white : cols.teal);
      for (let i = -r + 1; i < r; i += 2) put(i, (i * i + Math.floor(t * 3)) % 3, cols.teal, 0.55);
      put(0, r + 1 + (Math.floor(t * 4) % 3), cols.teal, 0.7);
    } else if (e.type === 'glitch') {       // torn scan rows
      const warn = e.clock > 1.7;
      const j = (n) => (calm ? 0 : Math.round(Math.sin(Math.floor(t * (warn ? 24 : 9)) * 7.3 + n * 2.1) * (warn ? 2 : 0.8)));
      for (let i = -2; i <= 1; i++) { put(i + j(0), -2, cols.coral); put(i + 1 + j(1), 0, cols.raspberry); put(i + j(2), 2, cols.coral); }
    }
  }

  for (const s of g.shots) {
    d.plot(at(s.x - s.vx * 0.016), at(s.y - s.vy * 0.016), white, 0.55);
    d.plot(at(s.x), at(s.y), white);
  }

  for (const r of g.rings) {
    const fade = 1 - r.r / r.max;
    d.circle(at(r.x), at(r.y), at(r.r), r.harm ? cols.coral : cols.teal, 0.3 + fade * 0.6);
    if (r.harm) d.circle(at(r.x), at(r.y), Math.max(0, at(r.r) - 2), cols.raspberry, fade * 0.7);
  }

  const p = g.player;
  if (p.dead <= 0 && !g.over) {
    // slow blink while invulnerable (2.5 Hz, under the flashing threshold)
    const k = p.inv > 0 && Math.floor(t * 5) % 2 ? 0.5 : 1;
    d.heart(at(p.x), at(p.y), cols, { small: true, k });
  }
}
