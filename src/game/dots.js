/* The "light buffer": one pixel per terminal dot. Fading it each frame instead
   of clearing it gives the phosphor trails. Includes a 5x5 font and sprites. */
const FONT = {
  A: '01110 10001 11111 10001 10001', B: '11110 10001 11110 10001 11110', C: '01111 10000 10000 10000 01111',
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
  ':': '00000 00100 00000 00100 00000', '/': '00001 00010 00100 01000 10000', x: '00000 01010 00100 01010 00000',
  '^': '00100 01010 10001 00000 00000', v: '00000 00000 10001 01010 00100', '!': '00100 00100 00100 00000 00100',
};
const GLYPHS = {};
for (const k in FONT) GLYPHS[k] = FONT[k].split(' ');

/* The madewithpixels pixel heart (same bitmap as heartRowMasks in the shader):
   two bit planes per row; 1 = raspberry, 2 = teal, 3 = coral. */
const HEART = [[6, 192], [95, 496], [95, 500], [95, 500], [30, 244], [24, 56], [0, 32]];

export const textWidth = (s, scale = 1) => (s.length * 6 - 1) * scale;

export function createDots(w, h) {
  const data = new Uint8Array(w * h * 4);
  for (let i = 3; i < data.length; i += 4) data[i] = 255;

  function plot(x, y, c, k = 1) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    const r = c[0] * k, g = c[1] * k, b = c[2] * k;
    if (r > data[i]) data[i] = r;
    if (g > data[i + 1]) data[i + 1] = g;
    if (b > data[i + 2]) data[i + 2] = b;
  }

  return {
    w, h, data, plot,
    fade(keep) {
      const f = Math.round(keep * 256);
      for (let i = 0; i < data.length; i += 4) {
        data[i] = (data[i] * f) >> 8;
        data[i + 1] = (data[i + 1] * f) >> 8;
        data[i + 2] = (data[i + 2] * f) >> 8;
      }
    },
    line(x0, y0, x1, y1, c, k) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= n; i++) plot(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), c, k);
    },
    circle(x, y, r, c, k) {
      const n = Math.max(8, Math.round(r * 6.5));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2;
        plot(Math.round(x + Math.cos(a) * r), Math.round(y + Math.sin(a) * r), c, k);
      }
    },
    /** Blacks out a disc, so a black hole reads as a dead patch. */
    hollow(x, y, r) {
      for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
        if (i < 0 || j < 0 || i >= w || j >= h || Math.hypot(i - x, j - y) > r) continue;
        const o = (j * w + i) * 4;
        data[o] = data[o + 1] = data[o + 2] = 0;
      }
    },
    heart(x, y, cols, scale = 1, k = 1) {
      const left = Math.round(x - 4.5 * scale), top = Math.round(y - 3.5 * scale);
      HEART.forEach(([lo, hi], row) => {
        for (let col = 0; col < 9; col++) {
          const code = ((lo >> col) & 1) + ((hi >> col) & 1) * 2;
          if (!code) continue;
          const c = code === 1 ? cols.raspberry : code === 2 ? cols.teal : cols.coral;
          for (let j = 0; j < scale; j++) for (let i = 0; i < scale; i++) plot(left + col * scale + i, top + row * scale + j, c, k);
        }
      });
    },
    text(str, x, y, c, scale = 1, k = 1) {
      x = Math.round(x); y = Math.round(y);
      for (const ch of String(str)) {
        const glyph = GLYPHS[ch] || GLYPHS[ch.toUpperCase()];
        if (glyph) glyph.forEach((row, j) => {
          for (let i = 0; i < 5; i++) if (row[i] === '1') {
            for (let b = 0; b < scale; b++) for (let a = 0; a < scale; a++) plot(x + i * scale + a, y + j * scale + b, c, k);
          }
        });
        x += 6 * scale;
      }
    },
  };
}
