/* The springy grid: a coarse mesh of nodes, each pulled back to rest and
   towards its neighbours. The shader reads the offsets from a small texture. */
export const SPACING = 6;
export const RANGE = 16;                    // largest offset, in dots

export function createWarp(w, h, strength = 1) {
  const cols = Math.ceil(w / SPACING) + 1, rows = Math.ceil(h / SPACING) + 1, n = cols * rows;
  const dx = new Float32Array(n), dy = new Float32Array(n), vx = new Float32Array(n), vy = new Float32Array(n);
  const dark = new Float32Array(n);          // dead patches under black holes
  const data = new Uint8Array(n * 4);

  function each(x, y, radius, fn) {
    const c0 = Math.max(0, Math.floor((x - radius) / SPACING)), c1 = Math.min(cols - 1, Math.ceil((x + radius) / SPACING));
    const r0 = Math.max(0, Math.floor((y - radius) / SPACING)), r1 = Math.min(rows - 1, Math.ceil((y + radius) / SPACING));
    for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) {
      const px = c * SPACING - x, py = r * SPACING - y, d = Math.hypot(px, py);
      if (d < radius) fn(r * cols + c, d ? px / d : 0, d ? py / d : 0, d);
    }
  }

  return {
    cols, rows, data,
    /** Positive pushes outwards, negative pulls in. */
    impulse(x, y, radius, force) {
      each(x, y, radius, (i, ux, uy, d) => {
        const f = force * strength * (1 - d / radius);
        vx[i] += ux * f; vy[i] += uy * f;
      });
    },
    /** A thin expanding band, for bombs and bursts. */
    ring(x, y, radius, force) {
      each(x, y, radius + 8, (i, ux, uy, d) => {
        const k = 1 - Math.abs(d - radius) / 8;
        if (k > 0) { vx[i] += ux * force * k * strength; vy[i] += uy * force * k * strength; }
      });
    },
    /** Switches the grid off around a point, until the next pack(). */
    darken(x, y, radius) {
      each(x, y, radius, (i, ux, uy, d) => { dark[i] = Math.max(dark[i], Math.min(1, (1 - d / radius) * 2)); });
    },
    step(dt) {
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        const l = c > 0 ? i - 1 : i, rt = c < cols - 1 ? i + 1 : i, u = r > 0 ? i - cols : i, d = r < rows - 1 ? i + cols : i;
        vx[i] += ((dx[l] + dx[rt] + dx[u] + dx[d] - 4 * dx[i]) * 90 - dx[i] * 38 - vx[i] * 3.6) * dt;
        vy[i] += ((dy[l] + dy[rt] + dy[u] + dy[d] - 4 * dy[i]) * 90 - dy[i] * 38 - vy[i] * 3.6) * dt;
      }
      for (let i = 0; i < n; i++) {
        dx[i] = Math.max(-RANGE, Math.min(RANGE, dx[i] + vx[i] * dt));
        dy[i] = Math.max(-RANGE, Math.min(RANGE, dy[i] + vy[i] * dt));
      }
    },
    pack() {
      for (let i = 0; i < n; i++) {
        data[i * 4] = Math.round(128 + (dx[i] / RANGE) * 127);
        data[i * 4 + 1] = Math.round(128 + (dy[i] / RANGE) * 127);
        data[i * 4 + 2] = Math.round(dark[i] * 255);
        data[i * 4 + 3] = 255;
      }
      dark.fill(0);
      return data;
    },
    energy() { let e = 0; for (let i = 0; i < n; i++) e += Math.abs(dx[i]) + Math.abs(dy[i]); return e / n; },
  };
}
