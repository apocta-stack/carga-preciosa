/**
 * Four sung rancheras with original words, made for this game with Suno (lyrics and styles in
 * music/suno-songs.md). Each direction opens with its own song, then plays through the rest. This file
 * also holds the trumpet for the arrival fanfare and the voice behind every yelp.
 */
const ORDER = { up: ['chela', 'troca', 'llegaron', 'frenos'], down: ['frenos', 'llegaron', 'troca', 'chela'] };
/** The song a drive opens with. */
export const firstSong = (direction) => (ORDER[direction] || ORDER.up)[0];
/** What to play after `song` on a drive going `direction`. */
export const nextSong = (direction, song) => {
  const l = ORDER[direction] || ORDER.up;
  return l[(l.indexOf(song) + 1) % l.length];
};
export async function loadSong(ctx, id) {
  const r = await fetch(window.SONGS?.[id] || `${import.meta.env.BASE_URL}music/${id}.mp3`);
  if (!r.ok) throw new Error(`song ${id}: ${r.status}`);
  return ctx.decodeAudioData(await r.arrayBuffer());
}

const f = (m) => 440 * 2 ** ((m - 69) / 12);

function env(ctx, out, t, a, peak, d, sus, dur, r) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(peak, t + a);
  g.gain.setTargetAtTime(peak * sus, t + a, d);
  g.gain.setTargetAtTime(0.0001, t + Math.max(a, dur), r);
  g.connect(out);
  return g;
}
function osc(ctx, type, freq, t, end, out, det = 0) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  o.detune.value = det;
  o.connect(out);
  o.start(t);
  o.stop(end);
  return o;
}

export function trumpet(ctx, out, t, midi, dur, vel = 1, pan = 0) {
  const p = ctx.createStereoPanner();
  p.pan.value = pan;
  p.connect(out);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 1.4;
  const fr = f(midi);
  lp.frequency.setValueAtTime(fr * 1.5, t);
  lp.frequency.linearRampToValueAtTime(fr * 5.2, t + 0.045);
  lp.frequency.setTargetAtTime(fr * 3.4, t + 0.06, 0.12);
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 1300;
  body.gain.value = 6;
  body.Q.value = 0.8;
  const g = env(ctx, p, t, 0.022, 0.15 * vel, 0.12, 0.78, dur * 0.88, 0.035);
  lp.connect(body).connect(g);
  const end = t + dur + 0.3;
  const a = osc(ctx, 'sawtooth', fr, t, end, lp);
  a.frequency.setValueAtTime(fr * 0.975, t);
  a.frequency.linearRampToValueAtTime(fr, t + 0.04);
  if (dur > 0.45) {
    const v = ctx.createOscillator();
    v.frequency.value = 5.6;
    const vg = ctx.createGain();
    vg.gain.setValueAtTime(0, t);
    vg.gain.setTargetAtTime(fr * 0.011, t + 0.22, 0.12);
    v.connect(vg).connect(a.frequency);
    v.start(t);
    v.stop(end);
  }
}
/** A formant voice: every yelp in the game. */
const VOWELS = { a: [800, 1250, 2700], e: [480, 1900, 2600], i: [320, 2350, 3000], o: [480, 850, 2550], u: [340, 720, 2400] };
export function voice(ctx, out, t, { path, vowels, gain = 0.5, size = 1, rough = 0, vib = 0 }) {
  // path: [[time, hz], ...]   vowels: [[time, 'a'], ...]
  const end = t + path[path.length - 1][0];
  const src = ctx.createGain();
  const o = ctx.createOscillator();
  o.type = 'sawtooth';
  o.frequency.setValueAtTime(path[0][1], t);
  for (const [dt, hz] of path.slice(1)) o.frequency.exponentialRampToValueAtTime(Math.max(40, hz), t + dt);
  o.connect(src);
  o.start(t);
  o.stop(end + 0.1);
  if (vib) {
    const l = ctx.createOscillator();
    l.frequency.value = 7 + rough * 12;
    const lg = ctx.createGain();
    lg.gain.value = vib;
    l.connect(lg).connect(o.frequency);
    l.start(t);
    l.stop(end + 0.1);
  }
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(gain, t + 0.025);
  g.gain.setValueAtTime(gain, Math.max(t + 0.03, end - 0.09));
  g.gain.linearRampToValueAtTime(0.0001, end + 0.05);
  g.connect(out);
  [1, 0.6, 0.28].forEach((amp, k) => {
    const b = ctx.createBiquadFilter();
    b.type = 'bandpass';
    b.Q.value = [5, 9, 11][k];
    b.frequency.setValueAtTime(VOWELS[vowels[0][1]][k] * size, t);
    for (const [dt, v] of vowels.slice(1)) b.frequency.linearRampToValueAtTime(VOWELS[v][k] * size, t + dt);
    const bg = ctx.createGain();
    bg.gain.value = amp * 1.8;
    src.connect(b).connect(bg).connect(g);
  });
}
