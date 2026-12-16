/* What the game paints into the terminal, at the resolution of the glyphs'
   own dots: five dots to a cell each way. Each dot has a colour and an
   opacity. From the dots comes a per-cell layer: a glow on the glass, and how
   much of the field shows through (text and headings knock the field out). */
const F = {
  A: '00100 01010 11111 10001 10001', B: '11110 10001 11110 10001 11110', C: '01111 10000 10000 10000 01111',
  D: '11110 10001 10001 10001 11110', E: '11111 10000 11110 10000 11111', F: '11111 10000 11110 10000 10000',
  G: '01111 10000 10011 10001 01111', H: '10001 10001 11111 10001 10001', I: '11111 00100 00100 00100 11111',
  J: '00111 00010 00010 10010 01100', K: '10010 10100 11000 10100 10010', L: '10000 10000 10000 10000 11111',
  M: '10001 11011 10101 10001 10001', N: '10001 11001 10101 10011 10001', O: '01110 10001 10001 10001 01110',
  P: '11110 10001 11110 10000 10000', Q: '01110 10001 10101 10010 01101', R: '11110 10001 11110 10010 10001',
  S: '01111 10000 01110 00001 11110', T: '11111 00100 00100 00100 00100', U: '10001 10001 10001 10001 01110',
  V: '10001 10001 10001 01010 00100', W: '10001 10001 10101 11011 10001', X: '10001 01010 00100 01010 10001',
  Y: '10001 01010 00100 00100 00100', Z: '11111 00010 00100 01000 11111',
  0: '01110 10011 10101 11001 01110', 1: '00100 01100 00100 00100 01110', 2: '11110 00001 01110 10000 11111',
  3: '11110 00001 01110 00001 11110', 4: '10010 10010 11111 00010 00010', 5: '11111 10000 11110 00001 11110',
  6: '01110 10000 11110 10001 01110', 7: '11111 00010 00100 01000 01000', 8: '01110 10001 01110 10001 01110',
  9: '01110 10001 01111 00001 01110',
  '+': '00000 00100 01110 00100 00000', '-': '00000 00000 01110 00000 00000', '.': '00000 00000 00000 00000 00100',
  ':': '00000 00100 00000 00100 00000', '/': '00001 00010 00100 01000 10000', '*': '00000 01010 00100 01010 00000',
  '^': '00100 01010 10001 00000 00000', '_': '00000 00000 10001 01010 00100', '!': '00100 00100 00100 00000 00100',
};
export const CHARS = Object.keys(F).join('');
export const FONT = {};
for (const k of CHARS) FONT[k] = F[k].split(' ').map((r) => [...r].map(Number));

/* the madewithpixels heart, 9×7, from the terminal's own masks (FaultyTerminal.heartMasks):
   per row [a, b], code = bit a + 2 × bit b: 1 raspberry, 2 teal, 3 coral */
const MASKS = [[6, 192], [95, 496], [95, 500], [95, 500], [30, 244], [24, 56], [0, 32]];
export function heartRows(masks = MASKS) {
  return masks.map(([a, b]) => Array.from({ length: 9 }, (_, col) => '.rtc'[((a >> col) & 1) + 2 * ((b >> col) & 1)]).join(''));
}
export let HEART = heartRows();
export function useHeart(masks) { if (masks && masks.length === 7) HEART = heartRows(masks); }

export function createDots(cols, rows, oy) {
  const W = cols * 5, H = rows * 5;
  const data = new Uint8Array(W * H * 4);
  const quiet = new Uint8Array(W * H);      // dots that cast no glow
  const ink = new Uint8Array(W * H);        // outline dots (so an outline is not outlined again)
  const glyphs = new Uint8Array(W * H * 4);  // text: drawn in the glyph area of each cell, like the field's own characters
  const cells = new Uint8Array(cols * rows * 4);
  const keep = new Float32Array(cols * rows);
  const glow = new Float32Array(cols * rows * 3);
  const blur = new Float32Array(cols * rows * 3);

  /** a lit dot at texel (x, y); brighter wins */
  function put(x, y, c, a, noGlow = 0) {
    if (x < 0 || y < 0 || x >= W || y >= H || a <= 0.01) return;
    const i = (y * W + x) * 4;
    const v = Math.min(255, Math.round(a * 255));
    if (data[i + 3] >= v) return;
    data[i] = c[0]; data[i + 1] = c[1]; data[i + 2] = c[2]; data[i + 3] = v;
    quiet[y * W + x] = noGlow;
  }
  /** a dot at a point in the world (dots from the top-left of the screen) */
  const plot = (x, y, c, a = 1) => put(Math.round(x), Math.round(y + oy), c, a);
  const cellKeep = (col, row, k) => {
    if (col < 0 || row < 0 || col >= cols || row >= rows) return;
    keep[row * cols + col] = Math.min(keep[row * cols + col], k);
  };

  const api = {
    cols, rows, W, H, oy, data, glyphs, cells, plot, put,
    clear() { data.fill(0); glyphs.fill(0); quiet.fill(0); ink.fill(0); keep.fill(1); },
    line(x0, y0, x1, y1, c, a) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= n; i++) plot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, a);
    },
    /** outline of a regular polygon (or circle with many sides) */
    poly(x, y, r, sides, turn, c, a) {
      let px = x + Math.cos(turn) * r, py = y + Math.sin(turn) * r;
      for (let i = 1; i <= sides; i++) {
        const t = turn + (i / sides) * Math.PI * 2, nx = x + Math.cos(t) * r, ny = y + Math.sin(t) * r;
        api.line(px, py, nx, ny, c, a);
        px = nx; py = ny;
      }
    },
    /** a filled regular polygon */
    fill(x, y, r, sides, turn, c, a) {
      const pts = Array.from({ length: sides }, (_, i) => [x + Math.cos(turn + (i / sides) * Math.PI * 2) * r, y + Math.sin(turn + (i / sides) * Math.PI * 2) * r]);
      for (let py = Math.floor(y - r); py <= Math.ceil(y + r); py++) for (let px = Math.floor(x - r); px <= Math.ceil(x + r); px++) {
        let inside = false;
        for (let i = 0, j = sides - 1; i < sides; j = i++) {
          const [xi, yi] = pts[i], [xj, yj] = pts[j];
          if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
        }
        if (inside) plot(px, py, c, a);
      }
      api.poly(x, y, r, sides, turn, c, a);
    },
    circle(x, y, r, c, a) { api.poly(x, y, r, Math.max(8, Math.round(r * 2.4)), 0, c, a); },
    /** the heart, one dot per pixel, centred */
    heart(x, y, pal, a = 1) {
      const left = Math.round(x - 4), top = Math.round(y - 3 + oy);
      HEART.forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch !== '.') put(left + i, top + j, ch === 'r' ? pal.raspberry : ch === 't' ? pal.teal : pal.coral, a, 1);
      }));
    },
    /** the heart, turned to face angle (its point is straight down at PI / 2), one heart pixel = scale dots */
    heartAt(x, y, angle, scale, pal, sat, a = 1) {
      const turn = angle - Math.PI / 2, cs = Math.cos(turn), sn = Math.sin(turn), half = Math.ceil(5.5 * scale);
      const cols = { r: sat(pal.raspberry), t: sat(pal.teal), c: sat(pal.coral) };
      const cx = Math.round(x), cy = Math.round(y);
      for (let py = -half; py <= half; py++) for (let px = -half; px <= half; px++) {
        const vx = cx + px - x, vy = cy + py - y;
        const i = Math.round((vx * cs + vy * sn) / scale + 4), j = Math.round((-vx * sn + vy * cs) / scale + 3);
        if (i < 0 || i > 8 || j < 0 || j > 6) continue;
        const ch = HEART[j][i];
        if (ch !== '.') plot(cx + px, cy + py, cols[ch], a);
      }
    },
    /** a one-dot outline in colour c round whatever is lit inside the box (world dots), where nothing is lit yet */
    outline(x0, y0, x1, y1, c, a) {
      const X0 = Math.max(1, Math.floor(x0)), X1 = Math.min(W - 2, Math.ceil(x1)), Y0 = Math.max(1, Math.floor(y0 + oy)), Y1 = Math.min(H - 2, Math.ceil(y1 + oy));
      const lit = (x, y) => data[(y * W + x) * 4 + 3] > 0 && !ink[y * W + x];
      const todo = [];
      for (let y = Y0; y <= Y1; y++) for (let x = X0; x <= X1; x++) {
        if (data[(y * W + x) * 4 + 3] > 0) continue;
        if (lit(x - 1, y) || lit(x + 1, y) || lit(x, y - 1) || lit(x, y + 1)) todo.push(x, y);
      }
      for (let k = 0; k < todo.length; k += 2) { put(todo[k], todo[k + 1], c, a, 1); ink[todo[k + 1] * W + todo[k]] = 1; }
    },
    /** snap every lit dot to a console palette: fn(r, g, b) returns the nearest [r, g, b] */
    recolour(fn) {
      for (const buf of [data, glyphs]) for (let i = 0; i < buf.length; i += 4) {
        if (!buf[i + 3]) continue;
        const c = fn(buf[i], buf[i + 1], buf[i + 2]);
        buf[i] = c[0]; buf[i + 1] = c[1]; buf[i + 2] = c[2];
      }
    },
    /** terminal text: one character per cell, on a cleared cell; col/row are cells */
    text(str, col, row, c, a = 1) {
      for (const ch of String(str).toUpperCase()) {
        const glyph = FONT[ch];
        cellKeep(col, row, 0);
        if (glyph && col >= 0 && row >= 0 && col < cols && row < rows) glyph.forEach((r, j) => r.forEach((on, i) => {
          if (!on) return;
          const k = ((row * 5 + j) * W + col * 5 + i) * 4;
          glyphs[k] = c[0]; glyphs[k + 1] = c[1]; glyphs[k + 2] = c[2]; glyphs[k + 3] = Math.round(a * 255);
        }));
        col++;
      }
    },
    /** a heading one cell per font pixel, each cell decoding an M, W or P in
        its brand colour, as the heart does when it forms on the home page */
    big(str, col, row, pal, t = 0, hue = 0) {
      const brand = [['M', pal.raspberry], ['W', pal.coral], ['P', pal.teal]];
      let letterNo = hue;
      for (const ch of String(str).toUpperCase()) {
        const glyph = FONT[ch];
        if (glyph) glyph.forEach((r, j) => r.forEach((on, i) => {
          if (!on) return;
          const cx = col + i, cy = row + j, h = ((cx * 73856093) ^ (cy * 19349663)) >>> 0;
          // solid pixels, like the heart once it has formed; a few cells are still decoding
          const decoding = (h % 9) === 0 && Math.floor(t * 1.3 + (h % 5)) % 3 === 0;
          const c = brand[letterNo % 3][1];
          for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) cellKeep(cx + dx, cy + dy, 0.25);
          cellKeep(cx, cy, 0);
          if (decoding) FONT[brand[h % 3][0]].forEach((rr, y) => rr.forEach((o, x) => { if (o) put(cx * 5 + x, cy * 5 + y, c, 1, 1); }));
          else for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) put(cx * 5 + x, cy * 5 + y, c, 1, 1);
        }));
        col += 6; letterNo++;
      }
    },
    /** a block of cells with the field knocked back */
    shade(col, row, w, h, k) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) cellKeep(col + i, row + j, k); },
    /** per cell: glow (the dots' light, blurred across neighbours) and field keep */
    finish(gain = 1) {
      glow.fill(0);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, a = data[i + 3];
        if (!a || quiet[y * W + x]) continue;
        const ci = (((y / 5) | 0) * cols + ((x / 5) | 0)) * 3, w = a / (255 * 25);
        glow[ci] += data[i] * w; glow[ci + 1] += data[i + 1] * w; glow[ci + 2] += data[i + 2] * w;
      }
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
        let s0 = 0, s1 = 0, s2 = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const rr = r + dy, cc = c + dx;
          if (rr < 0 || cc < 0 || rr >= rows || cc >= cols) continue;
          const w = dx || dy ? (dx && dy ? 0.05 : 0.12) : 1, j = (rr * cols + cc) * 3;
          s0 += glow[j] * w; s1 += glow[j + 1] * w; s2 += glow[j + 2] * w;
        }
        const j = (r * cols + c) * 3;
        blur[j] = s0; blur[j + 1] = s1; blur[j + 2] = s2;
      }
      for (let i = 0; i < cols * rows; i++) {
        cells[i * 4] = Math.min(255, blur[i * 3] * gain);
        cells[i * 4 + 1] = Math.min(255, blur[i * 3 + 1] * gain);
        cells[i * 4 + 2] = Math.min(255, blur[i * 3 + 2] * gain);
        cells[i * 4 + 3] = Math.round(keep[i] * 255);
      }
    },
  };
  api.clear();
  return api;
}
