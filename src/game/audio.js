/* All sound is synthesised: no files. */
import { songEngine } from './sid.js';

// The tune runs in an AudioWorklet built from songEngine's own source.
const WORKLET = `const songEngine = ${songEngine.toString()};
class FtgMusic extends AudioWorkletProcessor {
  constructor() { super(); this.song = songEngine(sampleRate); this.song.setVolume(0.55); }
  process(inputs, outputs) { const o = outputs[0]; this.song.fill(o[0], o[1] || o[0], o[0].length); return true; }
}
registerProcessor('ftg-music', FtgMusic);`;

export function createAudio(ctx, muted) {
  let out = null, noise = null, hum = null, last = {}, tune = null;
  if (ctx) {
    out = ctx.createGain();
    out.gain.value = muted ? 0 : 0.5;
    out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const ch = noise.getChannelData(0);
    for (let i = 0; i < ch.length; i++) ch[i] = Math.random() * 2 - 1;
  }

  function env(gain, t, dur) {
    const g = ctx.createGain();
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    g.connect(out);
    return g;
  }
  function tone(type, f0, f1, dur, gain, delay = 0) {
    const t = ctx.currentTime + delay, o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    o.connect(env(gain, t, dur));
    o.start(t); o.stop(t + dur);
  }
  function hiss(f0, f1, dur, gain) {
    const t = ctx.currentTime, s = ctx.createBufferSource(), f = ctx.createBiquadFilter();
    s.buffer = noise;
    f.type = 'lowpass';
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + dur);
    s.connect(f); f.connect(env(gain, t, dur));
    s.start(t, Math.random() * 0.5); s.stop(t + dur);
  }

  const SOUNDS = {
    shot:     [0.08, () => tone('square', 880, 220, 0.05, 0.045)],
    hit:      [0.04, () => tone('triangle', 420, 300, 0.05, 0.12)],
    kill:     [0.04, () => { hiss(2600, 200, 0.18, 0.22); tone('square', 300, 60, 0.14, 0.08); }],
    spawn:    [0.12, () => tone('sine', 220, 440, 0.12, 0.07)],
    jump:     [0.1, () => tone('sawtooth', 1200, 90, 0.1, 0.06)],
    hole:     [0.5, () => tone('sine', 160, 40, 1.2, 0.35)],
    swallow:  [0.08, () => tone('sine', 300, 70, 0.22, 0.2)],
    holeHit:  [0.07, () => tone('triangle', 140, 90, 0.08, 0.18)],
    holeKill: [0.2, () => { hiss(4000, 120, 0.6, 0.4); tone('square', 90, 700, 0.35, 0.12); }],
    burst:    [0.2, () => { hiss(900, 4000, 0.5, 0.3); tone('sawtooth', 400, 50, 0.7, 0.16); }],
    bomb:     [0.2, () => { hiss(6000, 100, 0.9, 0.45); tone('sine', 120, 30, 0.9, 0.4); }],
    death:    [0.3, () => { hiss(1800, 80, 0.8, 0.35); [523, 392, 262, 131].forEach((f, i) => tone('square', f, f * 0.7, 0.14, 0.09, i * 0.11)); }],
    life:     [0.3, () => [523, 659, 784, 1047].forEach((f, i) => tone('square', f, f, 0.09, 0.08, i * 0.07))],
    start:    [0.3, () => [262, 392, 523].forEach((f, i) => tone('square', f, f, 0.1, 0.08, i * 0.08))],
    tick:     [0.03, () => tone('square', 660, 660, 0.03, 0.06)],
    merge:    [0.3, () => { tone('sine', 90, 25, 1.4, 0.45); hiss(300, 3000, 0.8, 0.25); }],
    respawn:  [0.3, () => [392, 523, 659].forEach((f, i) => tone('triangle', f, f, 0.12, 0.08, i * 0.06))],
    bombUp:   [0.3, () => [659, 784].forEach((f, i) => tone('square', f, f, 0.08, 0.07, i * 0.07))],
    shieldHit: [0.1, () => { hiss(3000, 300, 0.25, 0.25); tone('triangle', 700, 200, 0.2, 0.14); }],
    shieldUp: [0.2, () => [523, 784].forEach((f, i) => tone('triangle', f, f, 0.1, 0.08, i * 0.06))],
    power:    [0.2, () => [392, 523, 784].forEach((f, i) => tone('square', f, f, 0.07, 0.07, i * 0.05))],
    pickup:   [0.05, () => tone('square', 880, 1320, 0.06, 0.06)],
    fooled:   [0.15, () => tone('sine', 500, 250, 0.2, 0.06)],
    chargeFull: [0.5, () => [659, 880, 1175].forEach((f, i) => tone('triangle', f, f, 0.12, 0.09, i * 0.08))],
    bossWarn: [0.9, () => { for (let i = 0; i < 4; i++) tone('sawtooth', 300, 520, 0.28, 0.14, i * 0.3); }],
    bossDown: [1, () => { hiss(6000, 200, 1.2, 0.5); tone('sine', 220, 40, 1.2, 0.45); tone('square', 660, 1320, 0.6, 0.1, 0.2); }],
    bossFire: [0.12, () => { tone('square', 180, 120, 0.08, 0.05); }],
    gravOn:   [0.5, () => { tone('sawtooth', 880, 220, 0.5, 0.12); hiss(5000, 800, 0.6, 0.12); }],
    gravOff:  [0.4, () => { tone('triangle', 220, 660, 0.35, 0.12); }],
    gravBlast: [0.4, () => { hiss(6000, 600, 0.35, 0.22); tone('square', 330, 110, 0.3, 0.1); }],
    catch:    [0.06, () => { tone('triangle', 900, 1200, 0.05, 0.06); }],
    wave:     [1, () => tone('sawtooth', 110, 220, 0.5, 0.05)],
  };

  return {
    resume() { if (ctx && ctx.state === 'suspended') ctx.resume(); },
    play(name) {
      const s = SOUNDS[name];
      if (!ctx || !s || muted || ctx.state !== 'running') return;
      if (ctx.currentTime - (last[name] || -9) < s[0]) return;     // no machine-gun stacking
      last[name] = ctx.currentTime;
      s[1]();
    },
    /** Low drone that swells while a black hole is open. */
    drone(level) {
      if (!ctx) return;
      if (!hum) {
        if (!level) return;
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'triangle'; o.frequency.value = 46; g.gain.value = 0;
        o.connect(g); g.connect(out); o.start();
        hum = { o, g };
      }
      hum.g.gain.setTargetAtTime(Math.min(0.2, level), ctx.currentTime, 0.2);
    },
    /** The music: 0 silent … 1 full. Starts the tune on first use; it then runs on, looping. */
    music(level) {
      if (!ctx || !ctx.audioWorklet || typeof AudioWorkletNode === 'undefined') return;
      if (!tune) {
        if (!level) return;
        const g = ctx.createGain();
        g.gain.value = 0;
        g.connect(out);
        tune = { g, node: null };
        const url = URL.createObjectURL(new Blob([WORKLET], { type: 'text/javascript' }));
        ctx.audioWorklet.addModule(url).then(() => {
          URL.revokeObjectURL(url);
          if (ctx.state === 'closed') return;
          tune.node = new AudioWorkletNode(ctx, 'ftg-music', { numberOfInputs: 0, outputChannelCount: [2] });
          tune.node.connect(g);
        }).catch(() => {});
      }
      tune.g.gain.setTargetAtTime(level * 0.75, ctx.currentTime, 0.25);
    },
    setMuted(m) { muted = m; if (out) out.gain.value = m ? 0 : 0.5; },
    get muted() { return muted; },
    destroy() { if (ctx) ctx.close().catch(() => {}); },
  };
}
