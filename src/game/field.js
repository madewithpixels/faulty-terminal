/* The game lives inside the terminal: this runs the real faulty-terminal shader
   and splices the game into it. Each terminal cell can be left to the field,
   lit as part of an object, print a character, or be filled flat. The spring
   grid bends the whole field. */
import { SPACING, RANGE } from './warp.js';
import { CHARS, FONT } from './cells.js';

/** Simulation units per terminal cell. */
export const UNIT = 1.8;

const DECL = `uniform sampler2D uCells, uWarp, uFont;
uniform vec2 uCellTex, uMeshN;
uniform float uCellRows, uField;
`;

const WARP = `vec2 gGrid = uGridMul * 15.0;
vec2 gAt = vec2(p.x * gGrid.x, uCellRows - p.y * gGrid.y) * ${UNIT.toFixed(2)};
vec2 gOff = (texture2D(uWarp, (gAt / ${SPACING.toFixed(1)} + .5) / uMeshN).rg * 255. - 128.) / 127. * ${(RANGE / UNIT).toFixed(3)};
p += vec2(-gOff.x, gOff.y) / gGrid;
`;

const LAYER = `col = mix(uBgColor, col, uField);
{
// objects bend only slightly, so what you see is what you hit
vec2 cc = (p + vec2(gOff.x, -gOff.y) * .85 / gGrid) * gGrid;
vec2 k = floor(cc); vec2 f = fract(cc);
vec2 at = vec2(k.x, floor(uCellRows - k.y - .5));
if(at.x >= 0. && at.y >= 0. && at.x < uCellTex.x && at.y < uCellTex.y){
vec4 g = texture2D(uCells, (at + .5) / uCellTex);
float code = floor(g.a * 255. + .5);
vec2 sub = vec2(f.x, 1. - f.y) * 5.;
vec2 dotAt = floor(sub);
float rows = .72 + .28 * step(.22, fract(sub.y));
if(code > 254.){
col = g.rgb * (.92 + .08 * step(.22, fract(sub.y)));
} else if(code > 1.5){
float n = code - 2.; float gi = floor(n / 4.); float q = n - gi * 4.;
vec2 fine = floor((vec2(mod(q, 2.), floor(q / 2.)) * 5. + dotAt) / 2.);
float bit = texture2D(uFont, vec2((gi * 5. + fine.x + .5) / ${(CHARS.length * 5).toFixed(1)}, (fine.y + .5) / 5.)).r;
col = mix(uBgColor * .55, g.rgb * (.82 + .18 * rows), bit);
} else if(code > .5){
float strength = max(g.r, max(g.g, g.b));
vec2 sid = k / gGrid;
float ch = hash21(sid * 71.3 + vec2(5.3, 2.7));
float letter = mwpDecodedBit(floor(hash21(sid * 3.7) * 3.), dotAt.y, dotAt.x, sid, ch, 0.);
float body = step(.05, f.x) * step(f.x, .93) * step(.05, f.y) * step(f.y, .93);
float lum = body * (.66 + .34 * letter) * rows;
vec3 hue = g.rgb / max(strength, .001);
col = mix(col, mix(uBgColor * .5, hue, lum), smoothstep(.04, .7, strength));
}
}
}
`;

export function createLayer() {
  let cells = null, warp = null, rows = 1, field = 1, textures = null;
  const data = (gl, Texture, filter, image, width, height) => new Texture(gl, {
    image, width, height, generateMipmaps: false, flipY: false, premultiplyAlpha: false,
    minFilter: gl[filter], magFilter: gl[filter],
  });

  return {
    set(next) { ({ cells, warp, rows, field } = next); },
    fragment(src, splice) {
      let s = splice(src, 'uniform float uMwpGlitch;\n', 'uniform float uMwpGlitch;\n' + DECL);
      s = splice(s, 'vec2 p = uv * uScale;\n', 'vec2 p = uv * uScale;\n' + WARP);
      return splice(s, 'if(uVignette > 0.001){\nvec2 vq', LAYER + 'if(uVignette > 0.001){\nvec2 vq');
    },
    uniforms(gl, { Texture }) {
      const atlas = new Uint8Array(CHARS.length * 5 * 5 * 4);
      [...CHARS].forEach((ch, i) => FONT[ch].forEach((row, y) => {
        for (let x = 0; x < 5; x++) atlas.fill(row[x] === '1' ? 255 : 0, (y * CHARS.length * 5 + i * 5 + x) * 4, (y * CHARS.length * 5 + i * 5 + x) * 4 + 4);
      }));
      textures = {
        cells: data(gl, Texture, 'NEAREST', new Uint8Array(4), 1, 1),
        warp: data(gl, Texture, 'LINEAR', new Uint8Array([128, 128, 128, 255]), 1, 1),
        font: data(gl, Texture, 'NEAREST', atlas, CHARS.length * 5, 5),
      };
      return {
        uCells: { value: textures.cells }, uWarp: { value: textures.warp }, uFont: { value: textures.font },
        uCellTex: { value: new Float32Array([1, 1]) }, uMeshN: { value: new Float32Array([1, 1]) },
        uCellRows: { value: 1 }, uField: { value: 1 },
      };
    },
    frame(program) {
      if (!cells) return;
      const u = program.uniforms;
      Object.assign(textures.cells, { image: cells.data, width: cells.w, height: cells.h, needsUpdate: true });
      Object.assign(textures.warp, { image: warp.pack(), width: warp.cols, height: warp.rows, needsUpdate: true });
      u.uCellTex.value[0] = cells.w; u.uCellTex.value[1] = cells.h;
      u.uMeshN.value[0] = warp.cols; u.uMeshN.value[1] = warp.rows;
      u.uCellRows.value = rows;
      u.uField.value = field;
    },
  };
}

/** The page terminal's own settings, adjusted for playing on. */
export function fieldOptions(page, { cellPx, coarse, calm, allowSoftware, layer }) {
  const atLeast = (key, floor) => Math.max(Number(page[key]) || 0, floor);
  return Object.assign({}, page, {
    // a page may keep its field faint behind copy; here the terminal is the show
    brightness: atLeast('brightness', 0.7),
    mwpColorStrength: atLeast('mwpColorStrength', 0.6),
    mwpDensity: atLeast('mwpDensity', 0.3),
    layer, cellPx, squareCells: true,
    reveal: '', ripple: true, pageLoadAnimation: false, deferLoop: false, warmStart: false, rippleOriginSelector: '',
    maskText: '', logoResolve: false, logoLift: false, gridLock: '', rippleGate: true,
    overscan: false, tiltReact: false, mouseReact: false, pause: false,
    curvature: Math.min(Number(page.curvature) || 0, calm ? 0.05 : 0.1),
    dpr: Math.min(window.devicePixelRatio || 1, 1.5), maxPixels: 1500000,
    targetFPS: 60, autoTune: true, fpsLow: 45, renderScaleMin: coarse ? 0.55 : 0.65, renderScaleMax: 1,
    chromaticAberration: coarse ? 0 : page.chromaticAberration,
    softwareFallback: !allowSoftware, debugPanel: false,
  });
}
