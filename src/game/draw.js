/* Paints the game state into the light buffer. All shapes are original. */
const hexish = (c, k) => [c[0] * k, c[1] * k, c[2] * k];

export function drawGame(d, g, cols, t, calm) {
  const white = cols.white;

  for (const q of g.parts) {
    const c = q.kind === 'pixel' || q.kind === 'player' ? cols.raspberry
      : q.kind === 'fork' || q.kind === 'prong' || q.kind === 'glitch' ? cols.coral : cols.teal;
    d.plot(q.x, q.y, c, Math.min(1, q.life * 2.4));
  }

  for (const h of g.holes) {
    const x = Math.round(h.x), y = Math.round(h.y);
    if (h.warm > 0) { d.circle(x, y, 3 + h.warm * 14, cols.teal, 0.55); continue; }
    d.hollow(x, y, h.r + 2);
    // three arms of glyph dust draining into the dead sector
    for (let arm = 0; arm < 3; arm++) {
      for (let i = 0; i < 16; i++) {
        const k = (i / 16 + t * (calm ? 0.15 : 0.45)) % 1;              // 0 outside, 1 swallowed
        const rr = h.r + 2 + (1 - k) * (h.r * 2.2 + 8);
        const a = (arm / 3) * Math.PI * 2 + k * 3.4 + t * 0.4;
        const px = Math.round(x + Math.cos(a) * rr), py = Math.round(y + Math.sin(a) * rr);
        d.plot(px, py, k > 0.7 ? white : cols.teal, 0.3 + k * 0.6);
        if (i % 4 === 0) { d.plot(px + 1, py, cols.teal, 0.4); d.plot(px, py + 1, cols.teal, 0.4); }
      }
    }
    // broken rim, two dots thick, warming to red the closer it is to bursting
    const fed = h.mass / 8;
    const rim = h.flash > 0 ? white : cols.coral.map((v, i) => v + (cols.raspberry[i] - v) * fed);
    const n = Math.round(h.r * 8), turn = t * (0.6 + fed * 2.4);
    for (let i = 0; i < n; i++) {
      if ((i * 6 / n) % 1 > 0.68) continue;                             // six segments with gaps
      const a = (i / n) * Math.PI * 2 - turn;
      for (const [off, k] of [[0, 1], [1.2, 0.6]]) d.plot(Math.round(x + Math.cos(a) * (h.r + off)), Math.round(y + Math.sin(a) * (h.r + off)), rim, k);
    }
  }

  for (const e of g.enemies) {
    const x = Math.round(e.x), y = Math.round(e.y), flash = e.flash > 0;
    if (e.warm > 0) {                       // arriving: corner ticks closing in
      const r = Math.round(e.r + e.warm * 8);
      for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
        d.plot(x + sx * r, y + sy * r, white, 0.55); d.plot(x + sx * (r - 1), y + sy * r, white, 0.4); d.plot(x + sx * r, y + sy * (r - 1), white, 0.4);
      }
      continue;
    }
    if (e.type === 'null') {                // hollow box with a slash through it
      const c = flash ? white : cols.teal;
      d.line(x - 3, y - 3, x + 3, y - 3, c); d.line(x - 3, y + 3, x + 3, y + 3, c);
      d.line(x - 3, y - 3, x - 3, y + 3, c); d.line(x + 3, y - 3, x + 3, y + 3, c);
      if (e.hp > 1) d.line(x - 1, y + 1, x + 1, y - 1, c, 0.8);
      if (e.hp > 2) { d.plot(x - 2, y + 2, c, 0.8); d.plot(x + 2, y - 2, c, 0.8); }
    } else if (e.type === 'pixel') {        // a stuck pixel
      const c = flash ? white : cols.raspberry;
      for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) d.plot(x + i, y + j, c, i || j ? 0.9 : 0.35);
    } else if (e.type === 'fork' || e.type === 'prong') {
      const c = flash ? white : cols.coral, s = e.type === 'fork' ? 4 : 2;
      d.line(x, y + s, x, y, c); d.line(x, y, x - s, y - s, c); d.line(x, y, x + s, y - s, c);
      if (e.type === 'fork') { d.plot(x - s, y - s + 1, c); d.plot(x + s, y - s + 1, c); d.plot(x + 1, y + 2, c, 0.6); d.plot(x - 1, y + 2, c, 0.6); }
    } else if (e.type === 'leak') {         // a growing puddle with drips
      const c = flash ? white : cols.teal, r = Math.round(e.r);
      d.circle(x, y, r, c);
      for (let i = -r + 1; i < r; i += 2) d.line(x + i, y, x + i, y + ((i * i + Math.floor(t * 4)) % 4), c, 0.55);
      d.line(x - 1, y + r, x - 1, y + r + 2 + (Math.floor(t * 5) % 3), c, 0.7);
    } else if (e.type === 'glitch') {       // torn scan rows
      const warn = e.clock > 1.7;
      const c = flash ? white : cols.coral;
      const j = (n) => (calm ? 0 : Math.round(Math.sin(Math.floor(t * (warn ? 24 : 9)) * 7.3 + n * 2.1) * (warn ? 3 : 1.4)));
      d.line(x - 4 + j(0), y - 3, x + 3 + j(0), y - 3, c);
      d.line(x - 3 + j(1), y, x + 4 + j(1), y, cols.raspberry);
      d.line(x - 4 + j(2), y + 3, x + 2 + j(2), y + 3, c);
    }
  }

  for (const s of g.shots) {
    d.line(s.x, s.y, s.x - s.vx * 0.02, s.y - s.vy * 0.02, white, 0.75);
    d.plot(s.x, s.y, white);
  }

  for (const r of g.rings) {
    const fade = 1 - r.r / r.max;
    d.circle(r.x, r.y, r.r, r.harm ? cols.coral : cols.teal, 0.25 + fade * 0.6);
    if (r.harm) d.circle(r.x, r.y, Math.max(0, r.r - 3), cols.raspberry, fade * 0.7);
  }

  const p = g.player;
  if (p.dead <= 0 && !g.over) {
    // slow blink while invulnerable (2.5 Hz, under the flashing threshold)
    const dim = p.inv > 0 && Math.floor(t * 5) % 2 ? 0.45 : 1;
    d.heart(p.x, p.y, cols, 1, dim);
  }
}

export { hexish };
