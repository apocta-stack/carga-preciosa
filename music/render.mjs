// Plays the three songs into music/instrumental/*.m4a. `npm run music` (needs ffmpeg).
// Run it only after changing a tune or an instrument: the finished files are kept in the project.
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import * as B from './band.mjs';
import { SONGS } from './songs.mjs';
const { SR, Track } = B;

const STEP = [0, 2, 4, 5, 7, 9, 11];
const pitch = (tok, key) => {
  const m = /^(b?)([1-7])([,']*)$/.exec(tok);
  if (!m) throw new Error(`bad note "${tok}"`);
  return key + STEP[m[2] - 1] - (m[1] ? 1 : 0) + [...m[3]].reduce((a, c) => a + (c === "'" ? 12 : -12), 0);
};
/** "5/1 r/.5 | ..." -> notes in beats, with every bar checked. */
function tune(str, key, meter, bars, where) {
  const out = [];
  const list = str.split('|');
  if (list.length !== bars) throw new Error(`${where}: ${list.length} bars, chords have ${bars}`);
  list.forEach((bar, i) => {
    let b = 0;
    for (const tok of bar.trim().split(/\s+/)) {
      const [n, d] = tok.split('/');
      if (n !== 'r') out.push({ b: i * meter + b, d: +d, m: pitch(n, key) });
      b += +d;
    }
    if (Math.abs(b - meter) > 1e-6) throw new Error(`${where} bar ${i + 1}: ${b} beats, not ${meter}`);
  });
  return out;
}
const CHORD = { I: [0, 4, 7], I7: [0, 4, 7, 10], IV: [5, 9, 12], V: [7, 11, 14, 17] };
/** The harmony below a tune note: the nearest chord tone at least a third down (how norteño duets sit). */
function below(m, key, chord) {
  for (let d = 3; d <= 9; d++) if (CHORD[chord].some((c) => (m - d - key - c + 120) % 12 === 0)) return m - d;
  return m - 12;
}

export { tune, CHORD };
export function play(id) {
  const S = SONGS[id], { meter, key } = S, beat = 60 / S.bpm;
  B.reseed({ up: 11, down: 23, back: 37 }[id]);
  const bars = S.form.reduce((n, f) => n + (f === 'end' ? 2 : S[f].chords.split(' ').length), 0);
  const total = bars * meter * beat + 2.4;
  const tr = Object.fromEntries(['acc', 'acc2', 'sax', 'sax2', 'bajo', 'bass', 'kick', 'snare', 'hat'].map((k) => [k, new Track(total)]));
  const saxNotes = [], sax2Notes = [];
  // bass and bajo sexto sit where the instruments really sit
  const low = (pc, lo) => { let m = pc % 12; while (m < lo) m += 12; return m; };
  const voicing = (root, chord) => {
    const set = CHORD[chord].map((c) => (key + c) % 12), out = [];
    for (let m = 52; m <= 74 && out.length < 5; m++) if (set.includes(m % 12) && (!out.length || m - out[out.length - 1] >= 3)) out.push(m);
    return out;
  };
  let bar0 = 0;
  const log = [];
  S.form.forEach((name, fi) => {
    const t0 = 0.12 + bar0 * meter * beat;
    if (name === 'end') {
      // tan-tan: dominant, tonic, done
      for (const [k, ch] of [[0, 'V'], [1, 'I']]) {
        const t = t0 + k * beat, root = key + CHORD[ch][0], ring = k ? 0.9 : beat * 0.55, v = voicing(root, ch);
        B.bajoStrum(tr.bajo, t, v, 1, ring);
        B.bass(tr.bass, t, low(root, 28), 1, ring);
        B.kick(tr.kick, t, 1);
        B.snare(tr.snare, t, 1);
        for (const m of [ch === 'I' ? key + 24 : key + 23, ch === 'I' ? key + 16 : key + 17]) B.accordion(tr.acc, t, k ? 0.55 : beat * 0.5, m, 1);
        saxNotes.push({ t, d: k ? 0.5 : beat * 0.45, m: ch === 'I' ? key + 12 : key + 11, v: 0.9 });
        if (k) B.crash(tr.hat, t, 0.8);
      }
      return;
    }
    const sec = S[name], chords = sec.chords.split(' '), n = chords.length;
    log.push([name, t0]);
    const chordAt = (b) => chords[Math.min(n - 1, Math.floor(b / meter + 1e-6))];
    const at = (b) => t0 + b * beat;
    const accKey = key >= 65 ? key : key + 12;
    if (sec.acc) {
      const lead = !sec.sax || name === 'verse2';
      for (const N of tune(sec.acc, accKey, meter, n, `${id}.${name}.acc`)) {
        const strong = N.b % meter === 0 ? 1 : N.b % 1 === 0 ? 0.92 : 0.82;
        const v = strong * (lead ? 1 : 0.86);
        // a grace note into some of the long ones
        if (N.d >= 1 && lead && (N.b / meter) % 2 === 0) B.accordion(tr.acc, at(N.b) - 0.045, 0.05, N.m - 1, v * 0.6);
        B.accordion(tr.acc, at(N.b), N.d * beat * (N.d < 0.5 ? 0.82 : 0.93), N.m, v);
        B.accordion(tr.acc2, at(N.b), N.d * beat * (N.d < 0.5 ? 0.8 : 0.92), below(N.m, accKey, chordAt(N.b)), v * 0.74);
      }
    }
    if (sec.sax) {
      const back = name === 'verse2';
      for (const N of tune(sec.sax, key, meter, n, `${id}.${name}.sax`)) {
        const d = N.d * beat * (N.d >= 2 ? 0.9 : 0.985);
        saxNotes.push({ t: at(N.b) + 0.006, d, m: N.m, v: back ? 0.5 : N.b % meter === 0 ? 1 : 0.92 });
        if (sec.both) {
          // the chorus: second voice below, accordion holding the tune on top
          sax2Notes.push({ t: at(N.b) + 0.012, d, m: below(N.m, key, chordAt(N.b)), v: 0.72 });
          B.accordion(tr.acc, at(N.b), N.d * beat * 0.93, N.m + (key >= 65 ? 0 : 12), 0.7);
        }
      }
    }
    // the rhythm section
    const full = name === 'chorus' || name === 'intro';
    chords.forEach((ch, i) => {
      const t = at(i * meter), rootPc = key + CHORD[ch][0], root = low(rootPc, 31), fifth = low(rootPc + 7, 28), v = voicing(rootPc, ch);
      const next = chords[i + 1], turn = i % 8 === 7, lastBar = i === n - 1;
      const nextRoot = next && low(key + CHORD[next][0], 31);
      if (meter === 3) {
        B.bass(tr.bass, t, i % 2 && next === ch ? fifth : root, 1, beat * 1.7);
        if (next && next !== ch && i % 2) {
          // walk up or down into the new chord
          const dirn = nextRoot > root ? -1 : 1;
          B.bass(tr.bass, t + 2 * beat, nextRoot + dirn * 2, 0.8, beat * 0.8);
        }
        B.bajoStrum(tr.bajo, t + beat, v.slice(-4), 0.95, beat * 0.42);
        B.bajoStrum(tr.bajo, t + 2 * beat, v.slice(-4), 0.82, beat * 0.34, true);
        B.kick(tr.kick, t, 0.95);
        for (const b of [1, 2]) (full ? B.snare : B.rim)(full ? tr.snare : tr.snare, t + b * beat, full ? (b === 1 ? 0.62 : 0.52) : 0.8);
        for (const b of [0, 1, 2]) B.hat(tr.hat, t + b * beat, b ? 0.75 : 0.5);
      } else {
        B.bass(tr.bass, t, root, 1, beat * 0.62);
        if (next && next !== ch) {
          const dirn = nextRoot > root ? -1 : 1;
          B.bass(tr.bass, t + beat, nextRoot + dirn * 3, 0.85, beat * 0.4);
          B.bass(tr.bass, t + 1.5 * beat, nextRoot + dirn * (dirn < 0 ? 1 : 2), 0.8, beat * 0.4);
        } else B.bass(tr.bass, t + beat, fifth, 0.92, beat * 0.62);
        for (const b of [0.5, 1.5]) {
          B.bajoStrum(tr.bajo, t + b * beat, v.slice(-4), b < 1 ? 0.95 : 0.88, beat * 0.2, b > 1);
          (full ? B.snare : B.rim)(tr.snare, t + b * beat, full ? 0.6 : 0.85);
          B.hat(tr.hat, t + b * beat, 0.8);
        }
        for (const b of [0, 1]) {
          B.kick(tr.kick, t + b * beat, b ? 0.85 : 0.95);
          B.hat(tr.hat, t + b * beat, 0.42);
        }
      }
      // redoble: the snare announces the next part
      if (lastBar || (turn && full)) {
        const from = meter === 3 ? 1 : 0.5, step = meter === 3 ? 1 / 3 : 0.25;
        for (let b = from; b < meter - 1e-6; b += step) B.snare(tr.snare, t + b * beat, 0.35 + (0.5 * (b - from)) / (meter - from), 1.7);
      }
      if (i === 0 && fi) B.crash(tr.hat, t, 0.55);
    });
    // bajo sexto run under the first bar of each verse
    if (name === 'verse' || name === 'verse2') [0, 4, 7].forEach((c, k) => B.bajoNote(tr.bajo, t0 + ((k * meter) / 3) * beat, low(key + c, 43), 0.7, beat * 0.6));
    bar0 += n;
  });
  B.sax(tr.sax, saxNotes);
  B.sax(tr.sax2, sax2Notes);
  B.filterTrack(tr.bajo, B.biquad('hp', 130, 0.7), B.biquad('pk', 240, 1.1, 3), B.biquad('pk', 2900, 0.8, 4));
  B.filterTrack(tr.bass, B.biquad('hp', 38, 0.7), B.biquad('pk', 780, 0.9, 3));
  B.filterTrack(tr.sax, B.biquad('hp', 150, 0.7));

  /* ---- the desk ---- */
  const MIX = { acc: [1.1, -0.2, 0.3], acc2: [0.9, -0.32, 0.28], sax: [0.84, 0.2, 0.32], sax2: [0.6, 0.36, 0.3], bajo: [2.3, 0.4, 0.14], bass: [0.5, 0, 0.02], kick: [0.55, 0, 0.05], snare: [1.9, 0.06, 0.2], hat: [1.5, -0.4, 0.08] };
  const n = tr.acc.n, L = new Float32Array(n), R = new Float32Array(n), send = new Track(total);
  for (const [k, [g, pan, wet]] of Object.entries(MIX)) {
    const a = ((pan + 1) * Math.PI) / 4, l = g * Math.cos(a) * 1.2, r = g * Math.sin(a) * 1.2, d = tr[k].d;
    for (let i = 0; i < n; i++) {
      L[i] += d[i] * l;
      R[i] += d[i] * r;
      send.d[i] += d[i] * g * wet;
    }
  }
  const [wl, wr] = B.hall(send);
  // glue: a slow, shallow compressor, then a soft ceiling
  let env = 0;
  for (let i = 0; i < n; i++) {
    let l = L[i] + wl[i] * 0.5, r = R[i] + wr[i] * 0.5;
    const p = Math.max(Math.abs(l), Math.abs(r));
    env += (p > env ? 0.004 : 0.00012) * (p - env);
    const g = env > 0.35 ? (0.35 / env) ** 0.45 : 1;
    L[i] = l * g;
    R[i] = r * g;
  }
  return { L, R, tr, total, log, beat };
}

function wav(L, R) {
  const n = L.length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4);
    b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4);
  }
  return b;
}
export function loudness(file) {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const tail = r.slice(r.lastIndexOf('Summary'));
  return { lufs: +/I:\s+(-?[\d.]+)/.exec(tail)[1], peak: +/Peak:\s+(-?[\d.]+)/.exec(tail)[1], lra: +/LRA:\s+(-?[\d.]+)/.exec(tail)[1] };
}

if (process.argv[1].endsWith('render.mjs')) {
  mkdirSync('music/instrumental', { recursive: true });
  mkdirSync('shots', { recursive: true });
  for (const id of Object.keys(SONGS)) {
    const t = Date.now(), s = play(id), tmp = `shots/${id}.wav`;
    let pk = 0;
    for (let i = 0; i < s.L.length; i++) pk = Math.max(pk, Math.abs(s.L[i]), Math.abs(s.R[i]));
    const scale = (k) => { for (let i = 0; i < s.L.length; i++) { s.L[i] = Math.tanh(s.L[i] * k * 1.05) / 1.05; s.R[i] = Math.tanh(s.R[i] * k * 1.05) / 1.05; } };
    scale(0.8 / pk);
    writeFileSync(tmp, wav(s.L, s.R));
    const a = loudness(tmp), db = Math.min(-16.5 - a.lufs, -1.2 - a.peak);
    const out = `music/instrumental/${id}.m4a`;
    spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-af', `volume=${db.toFixed(2)}dB`, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', out]);
    const b = loudness(out);
    rmSync(tmp);
    console.log(`${SONGS[id].title}: ${s.total.toFixed(1)} s, ${b.lufs} LUFS, peak ${b.peak} dB, range ${b.lra} (made in ${((Date.now() - t) / 1000).toFixed(1)} s)`);
  }
}
