/* Paints the game state as lit dots of the terminal. All shapes are original.
   Nothing is left behind from the last frame: the buffer is cleared first. */
const TAU = Math.PI * 2;

export function drawGame(d, g, pal, t, calm) {
  const hues = [pal.raspberry, pal.coral, pal.teal, pal.white];

  for (const q of g.parts) {
    const k = Math.min(1, q.life / (q.max * 0.6));
    const c = hues[q.hue];
    d.plot(q.x, q.y, c, (q.debris ? 0.85 : 1) * k);
  }

  for (const r of g.rings) {
    const fade = 1 - r.r / r.max;
    d.circle(r.x, r.y, r.r, r.harm ? pal.white : pal.teal, 0.25 + fade * 0.7);
    if (r.harm) d.circle(r.x, r.y, Math.max(0, r.r - 3), pal.coral, fade * 0.6);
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
      case 'drift': {          // four-armed pinwheel
        for (let k = 0; k < 4; k++) {
          const an = e.spin * 1.5 + (k * TAU) / 4, r = 3.4 * grow;
          const ex = x + Math.cos(an) * r, ey = y + Math.sin(an) * r;
          d.line(x, y, ex, ey, f(pal.lilac), a);
          d.plot(ex + Math.cos(an + 1.6) * 1.4, ey + Math.sin(an + 1.6) * 1.4, f(pal.lilac), a);
        }
        break;
      }
      case 'seek': {           // breathing diamond
        const r = (3.4 + Math.sin(e.age * 6) * 0.6) * grow;
        d.poly(x, y, r, 4, 0, f(pal.coral), a);
        d.plot(x, y, f(pal.white), a);
        break;
      }
      case 'dodge': {          // box with a cross
        const r = 3.8 * grow;
        d.poly(x, y, r, 4, Math.PI / 4, f(pal.teal), a);
        const s = r * 0.45;
        d.line(x - s, y - s, x + s, y + s, f(pal.teal), a);
        d.line(x - s, y + s, x + s, y - s, f(pal.teal), a);
        break;
      }
      case 'split': {          // two counter-turning squares
        const r = 4.2 * grow;
        d.poly(x, y, r, 4, e.spin, f(pal.raspberry), a);
        d.poly(x, y, r * 0.5, 4, -e.spin * 1.7, f(pal.coral), a);
        break;
      }
      case 'shard':
        d.poly(x, y, 2.4 * grow, 3, e.spin * 3, f(pal.raspberry), a);
        break;
      case 'bounce': {         // chevron along its line of travel
        const m = Math.hypot(e.vx, e.vy) || 1, ux = e.vx / m, uy = e.vy / m;
        const tx = x + ux * 3.4, ty = y + uy * 3.4;
        d.line(tx, ty, x - ux * 2.4 - uy * 2.8, y - uy * 2.4 + ux * 2.8, f(pal.coral), a);
        d.line(tx, ty, x - ux * 2.4 + uy * 2.8, y - uy * 2.4 - ux * 2.8, f(pal.coral), a);
        d.line(tx, ty, x - ux * 1.5, y - uy * 1.5, f(pal.white), a * 0.8);
        break;
      }
      case 'worm': {
        e.tail.forEach((s, i) => {
          const k = 1 - i / e.tail.length;
          d.plot(s.x, s.y, i % 3 ? pal.teal : pal.coral, a * (0.45 + k * 0.55));
        });
        d.poly(x, y, 2.8 * grow, 4, 0, f(pal.teal), a);
        d.plot(x, y, f(pal.raspberry), a);
        break;
      }
      case 'spark': {
        const on = calm || Math.sin(t * 30 + e.clock * 5) > -0.3;
        d.plot(x, y, pal.white, a);
        d.plot(x + 1, y, on ? pal.coral : pal.white, a * 0.8);
        d.plot(x, y + 1, on ? pal.coral : pal.white, a * 0.8);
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
