/* One full-screen WebGL pass that turns the light buffer into the terminal:
   dot matrix, springy grid, drifting M/W/P glyphs, CRT curve and scanlines.
   Deliberately much lighter than the page shader, so phones keep 60 fps. */
import { SPACING, RANGE } from './warp.js';

const VERT = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';

const FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif
varying vec2 v;
uniform sampler2D uDots, uWarp;
uniform vec2 uRes, uMesh;
uniform float uTime, uCurve, uCalm;
uniform vec3 uBg, uTint;
float hash(vec2 p){ p = fract(p * vec2(.1031, .1137)); p += dot(p, p.yx + 19.19); return fract((p.x + p.y) * p.x); }
float glyph(float which, vec2 c){
  float r = c.y;
  float m = which < 1. ? (r<.5?6. : r<1.5?15. : r<2.5?11. : r<3.5?11. : 10.)
          : which < 2. ? (r<.5?20. : r<1.5?21. : r<2.5?21. : r<3.5?5. : 6.)
          :              (r<.5?6. : r<1.5?13. : r<2.5?13. : r<3.5?13. : 7.);
  return mod(floor(m / exp2(c.x) + .01), 2.);
}
float dotShape(vec2 f){
  vec2 q = abs(f - .5);
  return (1. - smoothstep(.34, .46, max(q.x, q.y))) * (.72 + .28 * (1. - f.y));
}
vec3 light(vec2 dotPos){ return texture2D(uDots, (floor(dotPos) + .5) / uRes).rgb; }
void main(){
  vec2 c = v * 2. - 1.;
  c *= 1. + uCurve * dot(c.yx * c.yx, vec2(1.));
  vec2 uv = c * .5 + .5;
  if(uv.x < 0. || uv.y < 0. || uv.x > 1. || uv.y > 1.){ gl_FragColor = vec4(uBg * .25, 1.); return; }
  vec2 D = uv * uRes;
  vec2 off = (texture2D(uWarp, (D / ${SPACING.toFixed(1)} + .5) / uMesh).rg * 255. - 128.) / 127. * ${RANGE.toFixed(1)};

  // the grid and the glyphs ride the springs
  vec2 G = D - off;
  vec2 id = floor(G);
  vec2 cell = floor(id / 6.);
  vec2 in_ = id - cell * 6.;
  float lines = max(step(in_.x, .5), step(in_.y, .5));
  float h = hash(cell + 3.7);
  float beat = floor(uTime * (.5 + h) * (1. - uCalm) + h * 31.);
  float letter = step(.9, hash(cell + beat * .17)) * glyph(floor(hash(cell + beat) * 3.), in_ - 1.) * step(.5, in_.x) * step(.5, in_.y);
  float bend = clamp(length(off) / 5., 0., 1.);
  float back = .085 + lines * (.30 + bend * .55) + letter * .34;
  vec3 col = uBg * .62 + uTint * back * dotShape(fract(G));
  col = mix(col, uBg * .14, texture2D(uWarp, (D / ${SPACING.toFixed(1)} + .5) / uMesh).b);

  // game dots bend only slightly, so what you see is what you hit
  vec2 L = D - off * .12;
  vec3 lit = light(L);
  col = mix(col, lit, clamp(max(lit.r, max(lit.g, lit.b)) * 1.6, 0., 1.) * dotShape(fract(L)));
  vec3 glow = light(L + vec2(1.4, 0.)) + light(L - vec2(1.4, 0.)) + light(L + vec2(0., 1.4)) + light(L - vec2(0., 1.4));
  col += glow * .085;

  col *= .9 + .1 * step(.5, fract(gl_FragCoord.y / 4.));
  col *= 1. + (1. - uCalm) * .05 * smoothstep(.12, 0., abs(fract(uv.y - uTime * .07) - .5));
  vec2 e = uv - .5;
  col *= 1. - dot(e, e) * .55;
  gl_FragColor = vec4(col, 1.);
}`;

export function createRenderer(canvas) {
  const gl = canvas.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  const sh = (type, src) => {
    const s = gl.createShader(type);
    gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) console.error('[ft-game]', gl.getShaderInfoLog(s));
    return s;
  };
  const prog = gl.createProgram();
  gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
  gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) return null;
  gl.useProgram(prog);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const loc = gl.getAttribLocation(prog, 'p');
  gl.enableVertexAttribArray(loc);
  gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
  const U = {};
  for (const n of ['uDots', 'uWarp', 'uRes', 'uMesh', 'uTime', 'uCurve', 'uCalm', 'uBg', 'uTint']) U[n] = gl.getUniformLocation(prog, n);

  const tex = (unit, filter) => {
    const t = gl.createTexture();
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
    return t;
  };
  tex(0, gl.NEAREST); tex(1, gl.LINEAR);
  gl.uniform1i(U.uDots, 0); gl.uniform1i(U.uWarp, 1);

  return {
    gl,
    setLook({ bg, tint, curve, calm }) {
      gl.uniform3fv(U.uBg, bg); gl.uniform3fv(U.uTint, tint);
      gl.uniform1f(U.uCurve, curve); gl.uniform1f(U.uCalm, calm ? 1 : 0);
    },
    draw(dots, warp, time) {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.activeTexture(gl.TEXTURE0);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, dots.w, dots.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, dots.data);
      gl.activeTexture(gl.TEXTURE1);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, warp.cols, warp.rows, 0, gl.RGBA, gl.UNSIGNED_BYTE, warp.pack());
      gl.uniform2f(U.uRes, dots.w, dots.h);
      gl.uniform2f(U.uMesh, warp.cols, warp.rows);
      gl.uniform1f(U.uTime, time % 1000);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    },
    destroy() { const ext = gl.getExtension('WEBGL_lose_context'); if (ext) ext.loseContext(); },
  };
}
