/* One entry per terminal cell: RGB colour plus a code in alpha.
     0 field shows through   1 lit object   2..254 quarter of a character
     255 flat fill
   Fading instead of clearing gives objects their phosphor trails. */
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
for (const k of CHARS) FONT[k] = F[k].split(' ');

/* The madewithpixels pixel heart, as in the shader, plus a small cut of it.
   r = raspberry, c = coral, t = teal. */
const BIG = ['.rr...tt.', 'rrrrcctct', 'rrcrcctct', 'rrcrcctct', '.rcrctttt', '...ccct..', '.....t...'];
const SMALL = ['.r.t.', 'rrctt', '.rct.', '..t..'];

export const textWidth = (s) => s.length * 2;
export const bigWidth = (s, scale = 1) => (s.length * 6 - 1) * scale;

export function createCells(w, h) {
  const data = new Uint8Array(w * h * 4);

  function put(x, y, r, g, b, a) {
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a;
  }
  /** A lit object cell; the brightest thing drawn there wins. */
  function plot(x, y, c, k = 1) {
    x = Math.round(x); y = Math.round(y);
    if (x < 0 || y < 0 || x >= w || y >= h) return;
    const i = (y * w + x) * 4;
    const r = c[0] * k, g = c[1] * k, b = c[2] * k;
    if (data[i + 3] === 1 && Math.max(data[i], data[i + 1], data[i + 2]) > Math.max(r, g, b)) return;
    put(x, y, r, g, b, 1);
  }
  const fill = (x, y, c) => put(Math.round(x), Math.round(y), c[0], c[1], c[2], 255);

  return {
    w, h, data, plot, fill,
    fade(keep) {
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] !== 1) { data[i + 3] = 0; continue; }
        data[i] *= keep; data[i + 1] *= keep; data[i + 2] *= keep;
        if (data[i] < 20 && data[i + 1] < 20 && data[i + 2] < 20) data[i + 3] = 0;
      }
    },
    line(x0, y0, x1, y1, c, k) {
      const n = Math.max(1, Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))));
      for (let i = 0; i <= n; i++) plot(x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n, c, k);
    },
    circle(x, y, r, c, k) {
      const n = Math.max(8, Math.round(r * 6.5));
      for (let i = 0; i < n; i++) plot(x + Math.cos((i / n) * Math.PI * 2) * r, y + Math.sin((i / n) * Math.PI * 2) * r, c, k);
    },
    disc(x, y, r, c) {
      for (let j = Math.floor(y - r); j <= y + r; j++) for (let i = Math.floor(x - r); i <= x + r; i++) {
        if (Math.hypot(i - x, j - y) <= r) fill(i, j, c);
      }
    },
    heart(x, y, cols, { small = false, k = 1 } = {}) {
      const art = small ? SMALL : BIG;
      const left = Math.round(x - art[0].length / 2), top = Math.round(y - art.length / 2);
      art.forEach((row, j) => [...row].forEach((ch, i) => {
        if (ch !== '.') plot(left + i, top + j, ch === 'r' ? cols.raspberry : ch === 't' ? cols.teal : cols.coral, k);
      }));
    },
    /** Terminal text: each character takes two cells by two. */
    text(str, x, y, c, k = 1) {
      x = Math.round(x); y = Math.round(y);
      for (const ch of String(str)) {
        const gi = CHARS.indexOf(ch.toUpperCase());
        for (let q = 0; q < 4; q++) put(x + (q % 2), y + (q >> 1), c[0] * k, c[1] * k, c[2] * k, gi < 0 ? 255 : 2 + gi * 4 + q);
        if (gi < 0) for (let q = 0; q < 4; q++) put(x + (q % 2), y + (q >> 1), c[3] || 20, c[4] || 33, c[5] || 38, 255);
        x += 2;
      }
    },
    /** A heading one cell per font pixel. With a halo it is filled solid over a
        dark surround, so it stands out of the field like the page headings. */
    big(str, x, y, c, scale = 1, halo = null, solid = !!halo) {
      x = Math.round(x); y = Math.round(y);
      if (halo) {
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (dx || dy) this.big(str, x + dx, y + dy, halo, scale, null, true);
      }
      for (const ch of String(str)) {
        const glyph = FONT[ch.toUpperCase()];
        if (glyph) glyph.forEach((row, j) => {
          for (let i = 0; i < 5; i++) if (row[i] === '1') {
            for (let b = 0; b < scale; b++) for (let a = 0; a < scale; a++) (solid ? fill : plot)(x + i * scale + a, y + j * scale + b, c);
          }
        });
        x += 6 * scale;
      }
    },
  };
}
