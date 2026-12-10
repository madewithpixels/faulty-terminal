/* The game lives inside the terminal: this splices it into the real
   faulty-terminal shader. Game objects are lit dots of the glyph grid itself;
   text knocks cells out of the field; a spring mesh and up to four black
   holes bend, swirl and swallow the glyph field. */
import { SPACING, RANGE } from './warp.js';

const DECL = `uniform sampler2D uDots, uGlyphs, uCells, uWarp;
uniform vec2 uDotN, uCellN, uGridN, uMeshN;
uniform float uField;
uniform vec4 uShip;
uniform vec4 uHole0, uHole1, uHole2, uHole3;
`;

const BEND = `vec2 gGrid = uGridMul * 15.0;
vec2 gc0 = p * gGrid;
vec2 gc = gc0;
float gDark = 0.0; vec3 gRing = vec3(0.0);
{
vec2 gw = vec2(gc0.x * 5.0, (uGridN.y - gc0.y) * 5.0);
vec2 gOff = (texture2D(uWarp, (gw / ${SPACING.toFixed(1)} + 0.5) / uMeshN).rg * 255.0 - 128.0) / 127.0 * ${RANGE.toFixed(1)};
gc += vec2(-gOff.x, gOff.y) / 5.0;
}
// a black hole: the field is dragged in towards it and wound round it
#define FT_HOLE(h) if(h.z > 0.0){ \
vec2 d = gc0 - h.xy; float r = length(d) + 0.0001, R = h.w; \
float fall = exp(-r * r / (R * R * 22.0)); \
float pull = h.z * fall * R * R * 2.4 / (r * r * 0.55 + R * R * 0.45); \
float ang = h.z * fall * (2.2 * R / (r + R * 0.3) + iTime * 2.4 * R * R / (r * r * 0.5 + R * R)); \
float cs = cos(ang), sn = sin(ang); \
gc += vec2(d.x * cs - d.y * sn, d.x * sn + d.y * cs) * (1.0 + pull) - d; \
gDark = max(gDark, (1.0 - smoothstep(R * 0.8, R * 1.12, r)) * min(1.0, h.z * 1.5)); \
float band = (r - R * 1.3) / (R * 0.35); \
gRing += brandColor(atan(d.y, d.x) * 0.477 + iTime * (1.5 + h.z)) * exp(-band * band) * h.z * 0.55; }
FT_HOLE(uHole0)
FT_HOLE(uHole1)
FT_HOLE(uHole2)
FT_HOLE(uHole3)
p = gc / gGrid;
`;

const LAYER = `{
vec2 k = floor(gc0);
vec2 cellAt = vec2(k.x, uCellN.y - 1.0 - k.y);
float keepF = texture2D(uCells, (cellAt + 0.5) / uCellN).a;
col = mix(uBgColor, col, uField * keepF);
col = mix(col, vec3(0.012, 0.018, 0.022), gDark);
col = 1.0 - (1.0 - col) * (1.0 - clamp(gRing, 0.0, 1.0));
// the ship's shadow: a defined dark disc in the glass under the heart, softer beyond
if(uShip.w > 0.0){
float sr = length((gc0 - uShip.xy) * vec2(1.0, 1.0)), SR = uShip.z;
float core = 1.0 - smoothstep(SR * 0.9, SR, sr);
float skirt = 1.0 - smoothstep(SR, SR * 1.6, sr);
col = mix(col, vec3(0.03, 0.06, 0.07), uShip.w * max(core * 0.55, skirt * 0.22));
}
// game dots sit on their own even lattice, five to a cell, gaps between them
vec2 dl = gc0 * 5.0;
vec2 di = floor(dl), df = fract(dl);
vec4 dt = texture2D(uDots, (vec2(di.x, uCellN.y * 5.0 - 1.0 - di.y) + 0.5) / uDotN);
if(dt.a > 0.004){
float inside = step(0.09, df.x) * step(df.x, 0.91) * step(0.09, df.y) * step(df.y, 0.91);
float b = 0.72 + 0.4 * (1.0 - df.y);
col = mix(col, min(dt.rgb * b, 1.0), dt.a * mix(0.28, 1.0, inside));
}
// text: in the glyph area of each cell, dot for dot like the field's characters
vec2 pp = fract(gc0) * uDigitSize;
if(pp.x <= 1.0 && pp.y <= 1.0 && cellAt.x >= 0.0 && cellAt.y >= 0.0){
vec2 d5 = vec2(floor(pp.x * 5.0), floor((1.0 - pp.y) * 5.0));
vec4 gt = texture2D(uGlyphs, (cellAt * 5.0 + d5 + 0.5) / uDotN);
if(gt.a > 0.004){
float yy = fract((1.0 - pp.y) * 5.0);
col = mix(col, min(gt.rgb * (0.7 + 0.45 * yy), 1.0), gt.a);
}
}
}
`;

export function createLayer() {
  let frameData = null, textures = null;
  const tex = (gl, Texture, filter, image, width, height) => new Texture(gl, {
    image, width, height, generateMipmaps: false, flipY: false, premultiplyAlpha: false,
    minFilter: gl[filter], magFilter: gl[filter],
  });
  const holes = [0, 1, 2, 3].map(() => new Float32Array(4));

  return {
    /** { dots, warp, grid: [gx, gy], field, holes: [[cx, cy, strength, radius] in cells] } */
    set(next) { frameData = next; },
    fragment(src, splice) {
      let s = splice(src, 'uniform float uMwpGlitch;\n', 'uniform float uMwpGlitch;\n' + DECL);
      s = splice(s, 'vec2 p = uv * uScale;\n', 'vec2 p = uv * uScale;\n' + BEND);
      return splice(s, 'if(uVignette > 0.001){\nvec2 vq', LAYER + 'if(uVignette > 0.001){\nvec2 vq');
    },
    uniforms(gl, { Texture }) {
      textures = {
        dots: tex(gl, Texture, 'NEAREST', new Uint8Array(4), 1, 1),
        glyphs: tex(gl, Texture, 'NEAREST', new Uint8Array(4), 1, 1),
        cells: tex(gl, Texture, 'LINEAR', new Uint8Array([0, 0, 0, 255]), 1, 1),
        warp: tex(gl, Texture, 'LINEAR', new Uint8Array([128, 128, 0, 255]), 1, 1),
      };
      return {
        uDots: { value: textures.dots }, uGlyphs: { value: textures.glyphs }, uCells: { value: textures.cells }, uWarp: { value: textures.warp },
        uDotN: { value: new Float32Array([1, 1]) }, uCellN: { value: new Float32Array([1, 1]) },
        uGridN: { value: new Float32Array([1, 1]) }, uMeshN: { value: new Float32Array([1, 1]) },
        uField: { value: 1 }, uShip: { value: new Float32Array(4) }, uHole0: { value: holes[0] }, uHole1: { value: holes[1] }, uHole2: { value: holes[2] }, uHole3: { value: holes[3] },
      };
    },
    frame(program) {
      if (!frameData) return;
      const u = program.uniforms, { dots, warp, grid, field } = frameData;
      Object.assign(textures.dots, { image: dots.data, width: dots.W, height: dots.H, needsUpdate: true });
      Object.assign(textures.glyphs, { image: dots.glyphs, width: dots.W, height: dots.H, needsUpdate: true });
      Object.assign(textures.cells, { image: dots.cells, width: dots.cols, height: dots.rows, needsUpdate: true });
      Object.assign(textures.warp, { image: warp.pack(), width: warp.cols, height: warp.rows, needsUpdate: true });
      u.uDotN.value[0] = dots.W; u.uDotN.value[1] = dots.H;
      u.uCellN.value[0] = dots.cols; u.uCellN.value[1] = dots.rows;
      u.uGridN.value[0] = grid[0]; u.uGridN.value[1] = grid[1];
      u.uMeshN.value[0] = warp.cols; u.uMeshN.value[1] = warp.rows;
      u.uField.value = field;
      u.uShip.value.set(frameData.ship || [0, 0, 0, 0]);
      holes.forEach((h, i) => { const v = (frameData.holes || [])[i]; if (v) h.set(v); else h.fill(0); });
    },
  };
}

/** The page terminal's own settings, adjusted for playing on. */
export function fieldOptions(page, { cellPx, coarse, allowSoftware, layer, heart }) {
  return Object.assign({}, page, {
    layer, cellPx,
    // the heart forms in the field and lifts off the glass, as on the home page
    logoLift: heart, logoOrigin: 'target', logoResolve: false, gridLock: '',
    // the field is already up when the heart forms (it arrived with the dive), and the glass keeps the page's curve
    lift: { logoOrigin: 'target', logoFieldMs: 1, logoCurveRamp: false },
    reveal: 'instant', ripple: true, pageLoadAnimation: false, deferLoop: false, warmStart: false, rippleOriginSelector: '',
    // the cursor effect follows the ship (index.js drives it); no afterglow, no colour fringe: nothing smears
    maskText: '', overscan: false, tiltReact: false, mouseReact: true, pause: false,
    phosphorOn: false, chromaticAberration: 0,
    dpr: Math.min(window.devicePixelRatio || 1, 1.5), maxPixels: 1600000,
    targetFPS: 60, autoTune: true, fpsLow: 45, renderScaleMin: coarse ? 0.55 : 0.65, renderScaleMax: 1,
    softwareFallback: !allowSoftware, debugPanel: false,
  });
}
