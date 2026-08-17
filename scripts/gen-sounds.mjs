// Generates local alert sounds as WAV files (no external deps). All audio is
// packaged and played locally through the offscreen document — never fetched.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(__dirname, '../public/sounds');

const SAMPLE_RATE = 44100;

/** Builds a mono 16-bit PCM WAV from a sample generator. */
function encodeWav(samples) {
  const dataLen = samples.length * 2;
  const buf = Buffer.alloc(44 + dataLen);
  buf.write('RIFF', 0);
  buf.writeUInt32LE(36 + dataLen, 4);
  buf.write('WAVE', 8);
  buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); // fmt chunk size
  buf.writeUInt16LE(1, 20); // PCM
  buf.writeUInt16LE(1, 22); // mono
  buf.writeUInt32LE(SAMPLE_RATE, 24);
  buf.writeUInt32LE(SAMPLE_RATE * 2, 28); // byte rate
  buf.writeUInt16LE(2, 32); // block align
  buf.writeUInt16LE(16, 34); // bits per sample
  buf.write('data', 36);
  buf.writeUInt32LE(dataLen, 40);
  for (let i = 0; i < samples.length; i++) {
    const v = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(v * 32767), 44 + i * 2);
  }
  return buf;
}

/** A sequence of pure tones with a short attack/decay envelope. */
function tones(segments) {
  const total = segments.reduce((n, s) => n + Math.round(s.dur * SAMPLE_RATE), 0);
  const out = new Float32Array(total);
  let offset = 0;
  for (const seg of segments) {
    const n = Math.round(seg.dur * SAMPLE_RATE);
    for (let i = 0; i < n; i++) {
      const t = i / SAMPLE_RATE;
      const attack = Math.min(1, i / (0.005 * SAMPLE_RATE));
      const release = Math.min(1, (n - i) / (0.02 * SAMPLE_RATE));
      const env = attack * release;
      out[offset + i] = Math.sin(2 * Math.PI * seg.freq * t) * env * (seg.gain ?? 0.4);
    }
    offset += n;
  }
  return out;
}

const SOUNDS = {
  chime: tones([
    { freq: 880, dur: 0.12 },
    { freq: 1174.66, dur: 0.16 },
  ]),
  ding: tones([{ freq: 1046.5, dur: 0.25 }]),
  alert: tones([
    { freq: 740, dur: 0.1 },
    { freq: 587.33, dur: 0.1 },
    { freq: 740, dur: 0.14 },
  ]),
};

mkdirSync(OUT, { recursive: true });
for (const [name, samples] of Object.entries(SOUNDS)) {
  const wav = encodeWav(samples);
  writeFileSync(resolve(OUT, `${name}.wav`), wav);
  console.log(`sounds/${name}.wav (${wav.length} bytes)`);
}
console.log('Sounds generated.');
