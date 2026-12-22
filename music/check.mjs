// Is the band in tune, in range, in balance and on the chords? node music/check.mjs
import * as B from './band.mjs';
import { CHORD, play, tune } from './render.mjs';
import { SONGS } from './songs.mjs';
let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, d); };
const { SR, Track, hz } = B;
/** Exact pitch near a target: strongest correlation of a stretch with itself, a few cycles later. */
function cents(d, from, midi) {
  const P = SR / hz(midi), k = 8, W = 6000;
  const score = (lag) => {
    let s = 0, a = 0, b = 0;
    const li = Math.floor(lag), fr = lag - li;
    for (let i = from; i < from + W; i++) { const y = d[i + li] * (1 - fr) + d[i + li + 1] * fr; s += d[i] * y; a += d[i] * d[i]; b += y * y; }
    return s / Math.sqrt(a * b);
  };
  let best = -2, at = 0;
  for (let c = -45; c <= 45; c += 1) { const v = score((P * k) / 2 ** (c / 1200)); if (v > best) (best = v), (at = c); }
  return at;
}
const tests = {
  accordion: [[60, 67, 74, 81, 86], (t, m) => B.accordion(t, 0.05, 1, m, 1), 12],
  sax: [[55, 62, 69, 76], (t, m) => B.sax(t, [{ t: 0.05, d: 1, m, v: 1 }]), 12],
  'bajo sexto': [[52, 57, 62, 67, 72], (t, m) => B.bajoNote(t, 0.05, m, 1, 1), 12],
  bass: [[28, 33, 38, 43], (t, m) => B.bass(t, 0.05, m, 1, 1), 12],
};
for (const [name, [notes, fn, tol]] of Object.entries(tests)) {
  const c = notes.map((m) => { const t = new Track(1.6); fn(t, m); return cents(t.d, Math.round(0.16 * SR), m); });
  check(`${name} is in tune`, Math.max(...c.map(Math.abs)) <= tol, c.join(' ') + ' cents');
}
const rms = (d) => { let s = 0, n = 0; for (const v of d) if (Math.abs(v) > 1e-5) { s += v * v; n++; } return 10 * Math.log10(s / Math.max(1, n)); };
for (const id of Object.keys(SONGS)) {
  const s = play(id);
  // energy per octave of the finished mix
  const bands = [[40, 90], [90, 180], [180, 360], [360, 720], [720, 1440], [1440, 2880], [2880, 5760], [5760, 12000]].map(([a, b]) => {
    const h = B.biquad('hp', a), l = B.biquad('lp', b), h2 = B.biquad('hp', a), l2 = B.biquad('lp', b);
    let e = 0;
    for (let i = 0; i < s.L.length; i++) { const v = l2(h2(l(h((s.L[i] + s.R[i]) / 2)))); e += v * v; }
    return 10 * Math.log10(e / s.L.length);
  });
  const top = Math.max(...bands);
  console.log(`  ${SONGS[id].title}: octaves 40 Hz up: ${bands.map((b) => (b - top).toFixed(0)).join(' ')} dB`);
  console.log(`  stems: ${Object.entries(s.tr).map(([k, t]) => `${k} ${rms(t.d).toFixed(0)}`).join(', ')}`);
}
// long notes on the beat must belong to the chord; the odd leaning note is style
for (const [id, S] of Object.entries(SONGS)) for (const part of ['intro', 'verse', 'verse2', 'chorus']) for (const who of ['acc', 'sax']) {
  if (!S[part][who]) continue;
  const ch = S[part].chords.split(' ');
  const off = tune(S[part][who], S.key, S.meter, ch.length, id).filter((N) => N.d >= 1 && N.b % 1 === 0 && !CHORD[ch[Math.floor(N.b / S.meter)]].some((c) => (N.m - S.key - c + 120) % 12 === 0));
  check(`${id} ${part} ${who}: long notes fit`, off.filter((N) => N.d >= 1.5).length === 0, off.map((N) => `bar ${Math.floor(N.b / S.meter) + 1} beat ${(N.b % S.meter) + 1} (${N.d})`).join(', '));
}
process.exit(bad ? 1 : 0);
