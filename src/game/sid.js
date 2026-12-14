/* The in-game music: an original looping tune, played by a small three-voice
   synth in the manner of the C64's SID chip. Pulse, saw, triangle and noise
   oscillators, envelopes and a resonant filter. Drums share the bass voice,
   and chords are fast arpeggios stepped at the PAL frame rate (50 Hz).

   songEngine() is self-contained on purpose: the game turns its source into
   an AudioWorklet, and scripts/render-music.mjs runs it in Node to write an
   audio file. It must not reference anything outside itself. */
export function songEngine(sr) {
  /* ---------- notes ---------- */
  const PC = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
  const midi = (s) => { const m = /^([A-G]#?)(\d)$/.exec(s); return PC[m[1]] + (Number(m[2]) + 1) * 12; };
  const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);

  /* ---------- timing ---------- */
  const TICK = sr / 50;            // one PAL frame
  const SPEED = 5;                 // frames per sixteenth: 150 bpm
  const BAR = 16;

  /* ---------- harmony (E minor, with a major V and a flat II for bite) ---------- */
  const CHORD = {
    Em: [4, [0, 3, 7]], C: [0, [0, 4, 7]], D: [2, [0, 4, 7]], B: [11, [0, 4, 7]],
    Am: [9, [0, 3, 7]], F: [5, [0, 4, 7]], G: [7, [0, 4, 7]], Bm: [11, [0, 3, 7]],
  };
  const P1 = ['Em', 'Em', 'C', 'C', 'D', 'D', 'B', 'B'];
  const P2 = ['Am', 'Am', 'Em', 'Em', 'F', 'F', 'B', 'B'];
  const PB = ['Em', 'Em', 'C', 'B'];

  /* ---------- melodies: note:sixteenths, ~ slides in, * trills, r rests ---------- */
  const M1 = [
    'E4:4 G4:2 B4:2 A4:2 G4:2 F#4:2 G4:2',
    'E4:6 D4:2 E4:4 B3:4',
    'C4:4 E4:2 G4:2 C5:6 B4:2',
    'A4:2 G4:2 E4:4 *G4:8',
    'F#4:4 A4:2 D5:2 C5:2 A4:2 F#4:2 A4:2',
    'D5:6 E5:2 ~F#5:4 D5:4',
    'D#5:4 B4:2 F#4:2 A4:4 B4:4',
    '*B4:12 A4:2 ~B4:2',
  ];
  const M2 = [
    'A4:2 C5:2 E5:4 D5:2 C5:2 B4:2 C5:2',
    'A4:8 E5:4 ~A5:4',
    'G5:4 F#5:2 E5:2 B4:4 E5:4',
    'D5:2 E5:2 G5:4 *E5:8',
    'F5:4 E5:2 C5:2 A4:4 C5:2 F5:2',
    'E5:4 C5:4 *A4:8',
    'D#5:2 F#5:2 B5:4 A5:2 F#5:2 D#5:2 F#5:2',
    'B4:4 D#5:4 F#5:4 ~B5:4',
  ];
  const MB = ['*E5:16', '~G5:16', 'E5:8 C5:8', '*D#5:16'];
  const up = (bars) => bars.map((b) => b.replace(/([A-G]#?)(\d)/g, (_, n, o) => n + (Number(o) + 1)));

  /* Sections; the tune loops back to the first one after the intro. */
  const SECTIONS = [
    { prog: ['Em', 'Em', 'Em', 'Em'], drums: 'intro', arp: false, lead: null, sweep: 'open' },
    { prog: P1, drums: 'full', arp: true, lead: null },
    { prog: P1, drums: 'full', arp: true, lead: M1 },
    { prog: P2, drums: 'full', arp: true, lead: M2 },
    { prog: PB, drums: 'break', arp: 'pad', lead: MB, sweep: 'break' },
    { prog: P1, drums: 'full', arp: true, lead: up(M1).map((b, i) => (i === 7 ? '*B5:12 A5:2 ~B5:2' : b)) },
  ];

  /* ---------- build the timeline: one event list per voice ---------- */
  const v1 = new Map(), v2 = new Map(), v3 = new Map();   // step -> event
  const barChord = [], barSweep = [], barDrums = [];
  let step = 0, loopStart = 0;
  SECTIONS.forEach((sec, si) => {
    if (si === 1) loopStart = step;
    sec.prog.forEach((name, bi) => {
      const [root, tri] = CHORD[name];
      const last = bi === sec.prog.length - 1;
      barChord.push(name); barSweep.push([sec.sweep || '', bi / sec.prog.length]); barDrums.push(sec.drums);
      const base = step;
      // voice 1: octave-jumping bass with the drums cut into it
      const bassRoot = 36 + root;
      const shape = [0, 0, 12, 0, 0, 12, 0, 12, 0, 0, 12, 0, 7, 12, 0, 12];
      for (let s = 0; s < BAR; s++) {
        let drum = null;
        if (sec.drums === 'intro') drum = s % 8 === 0 ? 'kick' : null;
        else if (sec.drums === 'break') drum = s === 0 ? 'kick' : (last && s >= 8 && s % 2 === 0) ? 'snare' : null;
        else {
          drum = s === 0 || s === 8 || s === 10 ? 'kick' : s === 4 || s === 12 ? 'snare' : s === 14 ? 'hat' : null;
          if (last && s >= 12) drum = 'snare';                    // a roll into the next section
        }
        if (drum) v1.set(base + s, { drum });
        else if (sec.drums !== 'break' || s % 4 === 0) v1.set(base + s, { note: bassRoot + shape[s], len: 1, inst: 'bass' });
      }
      // voice 2: the chord as a 50 Hz arpeggio
      if (sec.arp === 'pad') v2.set(base, { chord: tri.map((x) => x + 60 + root - (root > 7 ? 12 : 0)), len: BAR, inst: 'pad' });
      else if (sec.arp) {
        for (let s = 0; s < BAR; s += 2) v2.set(base + s, { chord: tri.map((x) => x + 60 + root - (root > 7 ? 12 : 0)).concat(s % 4 ? [] : [72 + root - (root > 7 ? 12 : 0)]), len: 2, inst: 'arp' });
      }
      // voice 3: the lead
      if (sec.lead) {
        let at = base;
        for (const tok of sec.lead[bi].split(' ')) {
          const [n, d] = tok.split(':');
          const len = Number(d);
          if (n !== 'r') {
            const slide = n[0] === '~', trill = n[0] === '*';
            v3.set(at, { note: midi(n.replace(/^[~*]/, '')), len, inst: 'lead', slide, trill });
          }
          at += len;
        }
        if (at - base !== BAR) throw new Error('bar length ' + (at - base) + ' in section ' + si + ' bar ' + bi);
      }
      step += BAR;
    });
  });
  const songSteps = step;

  /* ---------- instruments ---------- */
  const INST = {
    bass: { wave: 'pulse', pw: 0.32, pwm: 0.1, a: 0.001, d: 0.09, s: 0.5, r: 0.03, vol: 0.62, filter: true },
    arp: { wave: 'pulse', pw: 0.45, pwm: 0.18, a: 0.001, d: 0.16, s: 0.22, r: 0.04, vol: 0.3 },
    pad: { wave: 'pulse', pw: 0.5, pwm: 0.3, a: 0.4, d: 0.5, s: 0.6, r: 0.6, vol: 0.28 },
    lead: { wave: 'pulse', pw: 0.18, pwm: 0.16, a: 0.003, d: 0.25, s: 0.72, r: 0.09, vol: 0.4 },
  };
  /* drums: a short programme per frame, in the Hubbard manner (noise crack, then a falling pulse) */
  const DRUM = {
    kick: { vol: 0.9, frames: [['noise', 3000], ['pulse', 190], ['pulse', 130], ['pulse', 92], ['tri', 70], ['tri', 58], ['tri', 50]], decay: 0.11 },
    snare: { vol: 0.65, frames: [['noise', 9000], ['pulse', 300], ['noise', 6000], ['noise', 5200], ['noise', 4400], ['noise', 3800], ['noise', 3200]], decay: 0.12 },
    hat: { vol: 0.28, frames: [['noise', 14000], ['noise', 12000]], decay: 0.03 },
  };

  /* ---------- voices ---------- */
  const voice = () => ({
    phase: 0, freq: 0, target: 0, wave: 'pulse', pw: 0.5, inst: null, vol: 0,
    env: 0, stage: 'off', a: 0.01, d: 0.1, s: 0.5, r: 0.05,
    note: 0, chord: null, len: 0, age: 0, trill: false, drum: null, filter: false, noise: 1, lfsr: 0x7ffff8,
  });
  const V = [voice(), voice(), voice()];

  function noteOn(v, ev) {
    v.age = 0; v.len = ev.len * SPEED; v.drum = null;
    if (ev.drum) {
      const d = DRUM[ev.drum];
      v.drum = d; v.vol = d.vol; v.filter = false;
      v.a = 0.0005; v.d = d.decay; v.s = 0; v.r = 0.02; v.stage = 'a'; v.env = 0;
      v.len = d.frames.length;
      return;
    }
    const ins = INST[ev.inst];
    v.inst = ins; v.wave = ins.wave; v.vol = ins.vol; v.filter = !!ins.filter;
    v.a = ins.a; v.d = ins.d; v.s = ins.s; v.r = ins.r;
    v.chord = ev.chord || null;
    v.trill = !!ev.trill;
    v.note = ev.note || 0;
    if (!ev.slide || !v.freq) v.freq = hz(v.chord ? v.chord[0] : v.note);
    v.target = hz(v.chord ? v.chord[0] : v.note);
    v.slide = !!ev.slide;
    if (!(ev.slide && v.stage !== 'off' && v.stage !== 'r')) { v.stage = 'a'; if (!ev.slide) v.env = Math.min(v.env, 0.15); }
  }

  /* once per frame: arpeggios, vibrato, slides, pulse-width sweeps, drum programmes */
  let frame = 0;
  function perFrame(v, vi) {
    v.age++;
    if (v.drum) {
      const f = v.drum.frames[Math.min(v.age - 1, v.drum.frames.length - 1)];
      v.wave = f[0]; v.freq = f[1]; v.pw = 0.5;
      if (v.age >= v.drum.frames.length) v.stage = 'r';
      return;
    }
    if (!v.inst) return;
    const ins = v.inst;
    v.pw = ins.pw + ins.pwm * Math.sin(frame * 0.07 + vi * 2);
    if (v.chord) {
      v.freq = hz(v.chord[v.age % v.chord.length]);
      if (v.age >= v.len - 1 && v.stage !== 'r' && v.stage !== 'off') v.stage = 'r';
      return;
    }
    let m = v.note;
    if (vi === 2) {
      if (v.age === 1 && !v.slide) m += 12;                               // a bright first frame
      if (v.trill && v.age > 2 && v.age < 14) m += (v.age >> 1) % 2 ? 2 : 0;  // a quick turn
      const late = Math.max(0, v.age - 12);                               // vibrato, delayed
      m += Math.sin(v.age * 0.9) * Math.min(1, late / 10) * 0.32;
    }
    v.target = hz(m);
    if (v.slide) v.freq += (v.target - v.freq) * 0.35; else v.freq = v.target;
    if (v.age >= v.len - 1 && v.stage !== 'r' && v.stage !== 'off') v.stage = 'r';   // gate off a frame early
  }

  /* ---------- filter (state variable, low-pass) on voice 1 ---------- */
  let lp = 0, bp = 0, cutoff = 900, fc = 0.1;
  const res = 0.55;
  function cutoffFor(stepIndex) {
    const bar = Math.floor(stepIndex / BAR), [kind, k] = barSweep[bar] || ['', 0];
    const within = (stepIndex % BAR) / BAR / 4;
    if (kind === 'open') return 220 + Math.pow(k + within, 2) * 2400;
    if (kind === 'break') return 400 + Math.sin((k + within) * Math.PI) * 2600;
    return 1100 + 500 * Math.sin(stepIndex * 0.06);
  }

  /* ---------- echo on the lead ---------- */
  const echoLen = Math.round(SPEED * TICK * 3);
  const echo = new Float32Array(echoLen);
  let echoAt = 0;

  /* ---------- oscillators (band-limited enough to stay clean) ---------- */
  const blep = (t, dt) => {
    if (t < dt) { t /= dt; return t + t - t * t - 1; }
    if (t > 1 - dt) { t = (t - 1) / dt; return t * t + t + t + 1; }
    return 0;
  };
  function sample(v) {
    const dt = v.freq / sr;
    v.phase += dt;
    if (v.phase >= 1) {
      v.phase -= 1;
      // a 23-bit noise register, clocked by the oscillator like the real chip
      const bit = ((v.lfsr >> 22) ^ (v.lfsr >> 17)) & 1;
      v.lfsr = ((v.lfsr << 1) | bit) & 0x7fffff;
      v.noise = ((v.lfsr >> 11) & 0xff) / 127.5 - 1;
    }
    const p = v.phase;
    switch (v.wave) {
      case 'pulse': {
        let y = p < v.pw ? 1 : -1;
        y += blep(p, dt);
        let q = p - v.pw; if (q < 0) q += 1;
        y -= blep(q, dt);
        return y * 0.8;
      }
      case 'saw': return (2 * p - 1 - blep(p, dt)) * 0.8;
      case 'tri': return (p < 0.5 ? 4 * p - 1 : 3 - 4 * p);
      default: return v.noise;
    }
  }
  function envelope(v) {
    switch (v.stage) {
      case 'a': v.env += 1 / (v.a * sr); if (v.env >= 1) { v.env = 1; v.stage = 'd'; } break;
      case 'd': v.env += (v.s - v.env) * (1 - Math.exp(-1 / (v.d * sr / 4))); break;
      case 'r': v.env *= Math.exp(-1 / (v.r * sr / 4)); if (v.env < 1e-4) { v.env = 0; v.stage = 'off'; } break;
      default: v.env = 0;
    }
    return v.env;
  }

  /* ---------- the player ---------- */
  let tickLeft = 0, tick = 0, pos = -1;
  function nextFrame() {
    if (tick % SPEED === 0) {
      pos++;
      if (pos >= songSteps) pos = loopStart;
      [v1, v2, v3].forEach((events, i) => { const ev = events.get(pos); if (ev) noteOn(V[i], ev); });
      cutoff = cutoffFor(pos);
      fc = 2 * Math.sin(Math.PI * Math.min(cutoff, sr / 7) / sr);
    }
    tick++; frame++;
    V.forEach(perFrame);
  }

  let master = 0.5;
  return {
    loopStart: loopStart * SPEED * TICK / sr,
    length: songSteps * SPEED * TICK / sr,
    setVolume(v) { master = v; },
    /** fill two channels with n samples */
    fill(L, R, n, offset = 0) {
      for (let i = 0; i < n; i++) {
        if (tickLeft <= 0) { nextFrame(); tickLeft += TICK; }
        tickLeft--;
        let filtered = 0, dry = 0, lead = 0;
        for (let k = 0; k < 3; k++) {
          const v = V[k];
          const e = envelope(v);
          if (!e) continue;
          const y = sample(v) * e * v.vol;
          if (v.filter) filtered += y; else if (k === 2) lead += y; else dry += y;
        }
        // Chamberlin state-variable filter
        const hp = filtered - lp - (1 - res) * 2 * bp;
        bp += fc * hp; lp += fc * bp;
        const e = echo[echoAt];
        echo[echoAt] = lead + e * 0.32;
        echoAt = (echoAt + 1) % echoLen;
        const mid = lp * 1.1 + dry + lead;
        const outL = Math.tanh((mid + e * 0.22) * master * 1.2);
        const outR = Math.tanh((mid + e * 0.34) * master * 1.2);
        L[offset + i] = outL; R[offset + i] = outR;
      }
    },
  };
}
