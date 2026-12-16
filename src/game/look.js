/* How the game looks, as numbers the tuning panel can move. Kept apart from the
   rules (sim.js) so the two can be tuned separately. */
export const LOOK_DEFAULTS = Object.freeze({
  heartInGrid: 0,        // 1: the heart is lit dots in the glyph grid. 0: it floats over the glass
  heartSat: 2.5,        // colour push on the heart, so it stands out (1 = the brand colours as they are)
  heartScale: 1.05,      // dots per heart pixel
  clear: 0,           // how much of the field is knocked back around the heart, enemies, pickups and the beam
  clearRadius: 0,        // in cells
  keyline: 0.45,         // dark outline round enemies, pickups and the heart (0 = none)
  objectSat: 2.45,       // colour push on enemies and pickups
  holeGlitch: 0.7,       // torn rows in the field round a black hole
  holePixel: 8,          // chunkiness of the bend round a hole (steps per cell; 0 = smooth)
  holeDark: 2.4,         // how deep the well is
  holeRing: 2,         // brightness of the photon ring
  holeMeter: 0,          // the ring of decoded letters that widens as a hole fills (0 = off)
  gaugeSize: 1.25,       // the shield and charge rings round the heart (1 = the first, small version)
  hudSize: 6,            // screen pixels per dot of the score panel
  filter: 0,             // console palette on the game's own dots: 0 off, 1 Atari 2600, 2 Commodore 64, 3 ZX Spectrum
});
export const LOOK = { ...LOOK_DEFAULTS };

/** terminal settings the game applies to its field when it opens, and the panel moves live */
export const FIELD_DEFAULTS = Object.freeze({
  mwpDensity: 0,      // how many glyphs decode into M, W, P (fewer = calmer, so play reads)
  mwpGlitch: 0,
  glitchAmount: 0,
  flickerAmount: 0.9,
  brandMode: 2,          // 0 = one colour field; 1 to 3 cycle the brand colours
  brandStrength: 0.18,
  curvature: 0,          // the glass bend (the page's own is 0.2; it squashes the dots at the edges into lines)
});
export const FIELD = { ...FIELD_DEFAULTS };

export const resetLook = () => { Object.assign(LOOK, LOOK_DEFAULTS); Object.assign(FIELD, FIELD_DEFAULTS); };

const KEY = 'ft-game-look';
export function loadLook() {
  try { const s = JSON.parse(localStorage.getItem(KEY) || '{}'); Object.assign(LOOK, s.look || {}); Object.assign(FIELD, s.field || {}); } catch (_) { /* none */ }
}
export function saveLook() {
  try { localStorage.setItem(KEY, JSON.stringify({ look: LOOK, field: FIELD })); } catch (_) { /* blocked */ }
}

/** push a colour away from (k > 1) or towards (k < 1) its own grey */
export const sat = (c, k) => {
  const l = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
  return [0, 1, 2].map((i) => Math.max(0, Math.min(255, Math.round(l + (c[i] - l) * k))));
};

/* The consoles' own colours (approximate), for the console filter. */
const PALETTES = {
  1: [[0, 0, 0], [68, 68, 68], [111, 111, 111], [170, 170, 170], [236, 236, 236], [144, 72, 0], [181, 83, 40], [213, 118, 0], [236, 200, 120], [160, 26, 26], [200, 72, 72], [228, 110, 110],
    [88, 0, 120], [142, 60, 150], [0, 0, 136], [48, 48, 196], [100, 100, 236], [0, 88, 120], [52, 136, 184], [0, 100, 0], [60, 150, 60], [110, 200, 110], [118, 120, 0], [180, 190, 40]],
  2: [[0, 0, 0], [255, 255, 255], [136, 57, 50], [103, 182, 189], [139, 63, 150], [85, 160, 73], [64, 49, 141], [191, 206, 114], [139, 84, 41], [87, 66, 0], [184, 105, 98], [80, 80, 80], [120, 120, 120],
    [148, 224, 137], [120, 105, 196], [159, 159, 159]],
  3: [[0, 0, 0], [0, 0, 215], [215, 0, 0], [215, 0, 215], [0, 215, 0], [0, 215, 215], [215, 215, 0], [215, 215, 215],
    [0, 0, 255], [255, 0, 0], [255, 0, 255], [0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 255, 255]],
};
export const FILTER_NAMES = ['off', 'Atari 2600', 'Commodore 64', 'ZX Spectrum 48K'];

/** a function that snaps an [r, g, b] to the nearest colour of the chosen console, or null for off */
export function snapper(kind) {
  const pal = PALETTES[Math.round(kind)];
  if (!pal) return null;
  const cache = new Map();
  return (r, g, b) => {
    const key = (r << 16) | (g << 8) | b;
    let hit = cache.get(key);
    if (hit) return hit;
    let best = pal[0], bd = 1e9;
    for (const c of pal) {
      const d = (c[0] - r) ** 2 + (c[1] - g) ** 2 + (c[2] - b) ** 2;
      if (d < bd) { bd = d; best = c; }
    }
    cache.set(key, best);
    return best;
  };
}
