// Joins the finished clips into public/voices.mp3 and writes src/voices.js. node scripts/pack-voices.mjs [clip folder]
import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { allLines } from '../src/script.js';

const root = new URL('..', import.meta.url);
const dir = process.argv[2] || fileURLToPath(new URL('voices/clips', root));
const speech = Object.values(allLines()).flat().map((l) => l.id);
const sfx = readdirSync(dir).filter((f) => f.startsWith('sfx-') && f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort();

const parts = [], rows = [], missing = [];
let at = 0;
for (const id of [...speech, ...sfx]) {
  let buf;
  try { buf = readFileSync(`${dir}/${id}.mp3`); } catch { missing.push(id); continue; }
  // length as decoded: 32 kHz mono float, 4 bytes a sample
  const pcm = execFileSync('ffmpeg', ['-v', 'error', '-i', `${dir}/${id}.mp3`, '-ac', '1', '-ar', '32000', '-f', 'f32le', '-'], { maxBuffer: 1 << 26 });
  rows.push(`  '${id}': [${at}, ${buf.length}, ${+(pcm.length / 128000).toFixed(3)}],`);
  parts.push(buf);
  at += buf.length;
}
if (missing.length) console.warn(`no clip for ${missing.length} line(s):`, missing.join(', '));

mkdirSync(new URL('public/', root), { recursive: true });
writeFileSync(new URL('public/voices.mp3', root), Buffer.concat(parts));
writeFileSync(new URL('src/voices.js', root), `/** Made by scripts/pack-voices.mjs: where each clip sits in public/voices.mp3, [byte offset, byte length, seconds]. */
export const CLIPS = {
${rows.join('\n')}
};
`);
console.log(`${rows.length} clips, ${(at / 1e6).toFixed(2)} MB`);
