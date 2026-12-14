// Renders the in-game tune to a WAV: the intro, then the loop twice.
// node scripts/render-music.mjs out.wav [loops]
import { writeFileSync } from 'node:fs';
import { songEngine } from '../src/game/sid.js';

const sr = 44100, out = process.argv[2] || 'music.wav', loops = Number(process.argv[3] || 2);
const song = songEngine(sr);
song.setVolume(0.55);
const seconds = song.loopStart + (song.length - song.loopStart) * loops;
const n = Math.round(seconds * sr);
const L = new Float32Array(n), R = new Float32Array(n);
for (let i = 0; i < n; i += 4096) song.fill(L, R, Math.min(4096, n - i), i);
const buf = Buffer.alloc(44 + n * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVEfmt ', 8);
buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22); buf.writeUInt32LE(sr, 24);
buf.writeUInt32LE(sr * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 4, 40);
let peak = 0;
for (let i = 0; i < n; i++) {
  peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]));
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
}
writeFileSync(out, buf);
console.log(`${out}: ${seconds.toFixed(1)} s (intro ${song.loopStart.toFixed(1)} s, loop ${(song.length - song.loopStart).toFixed(1)} s), peak ${peak.toFixed(2)}`);
