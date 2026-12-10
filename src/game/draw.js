/* Paints the game state as lit dots of the terminal. All shapes are original.
   Nothing is left behind from the last frame: the buffer is cleared first. */
const TAU = Math.PI * 2;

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
    const fed = h.mass / 14;
    const rim = h.flash > 0 ? pal.white : pal.coral.map((v, i) => v + (pal.raspberry[i] - v) * fed);
    // broken event horizon, spinning faster as it feeds
    const n = Math.round(h.r * 7);
    for (let i = 0; i < n; i++) {
      if ((i * 5 / n) % 1 > 0.7) continue;
      const a = (i / n) * TAU + h.spin;
      d.plot(h.x + Math.cos(a) * (h.r + 0.6), h.y + Math.sin(a) * (h.r + 0.6), rim, 0.95);
    }
  }

  for (const e of g.enemies) {
    const warm = e.warm > 0;
    const a = warm ? 0.25 + 0.35 * (Math.sin(t * 40 + e.clock) > 0 ? 1 : 0) : 1;
    const grow = (warm ? 1 + e.warm * 1.6 : 1) * 1.35;
    const f = (c) => (e.flash > 0 ? pal.white : c);
    const x = e.x, y = e.y;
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
      case 'bounce': {         // (no longer spawned)
        d.fill(x, y, 3 * grow, 3, Math.atan2(e.vy, e.vx), f(pal.coral), a);
        break;
      }
    }
  }

  for (const s of g.shots) {
    const m = Math.hypot(s.vx, s.vy) || 1, ux = s.vx / m, uy = s.vy / m;
    d.plot(s.x, s.y, pal.white, 1);
    d.plot(s.x - ux, s.y - uy, pal.white, 0.9);
    d.plot(s.x - ux * 2, s.y - uy * 2, pal.coral, 0.55);
  }
}
