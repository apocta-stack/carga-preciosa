/**
 * Two original tunes in ranchera style, written for this game and rendered once into a buffer.
 *   up:   a waltz for grinding uphill
 *   down: a polka for having no brakes
 * Notes are [midi, beats]; 0 is a rest.
 */
const f = (m) => 440 * 2 ** ((m - 69) / 12);

const WALTZ = {
  bpm: 172,
  meter: 3,
  scale: [2, 4, 6, 7, 9, 11, 1], // D major pitch classes
  sections: [
    {
      lead: 'trumpets',
      chords: ['D', 'D', 'A7', 'A7', 'A7', 'A7', 'D', 'D'],
      melody: [[78, 1], [81, 1], [78, 1], [74, 2], [76, 0.5], [78, 0.5], [79, 1], [78, 1], [76, 1], [73, 3], [76, 1], [79, 1], [76, 1], [73, 2], [74, 0.5], [76, 0.5], [78, 1], [76, 0.5], [74, 0.5], [73, 1], [74, 2], [0, 1]],
    },
    {
      lead: 'trumpets',
      chords: ['D', 'D', 'G', 'G', 'A7', 'A7', 'D', 'D'],
      melody: [[78, 1], [81, 1], [78, 1], [74, 2], [78, 0.5], [81, 0.5], [83, 1.5], [81, 0.5], [79, 1], [83, 3], [81, 1], [79, 1], [76, 1], [73, 1], [76, 1], [79, 1], [78, 1], [81, 1], [78, 1], [74, 2], [0, 1]],
    },
    {
      lead: 'accordion',
      grito: true,
      chords: ['G', 'G', 'D', 'D', 'A7', 'A7', 'D', 'D'],
      melody: [[83, 1.5], [81, 0.5], [79, 1], [83, 2], [0, 1], [81, 1.5], [79, 0.5], [78, 1], [81, 2], [0, 1], [79, 0.5], [78, 0.5], [76, 0.5], [74, 0.5], [73, 0.5], [71, 0.5], [73, 1], [76, 1], [79, 1], [78, 1], [74, 0.5], [73, 0.5], [71, 0.5], [73, 0.5], [74, 2], [0, 1]],
    },
    {
      lead: 'trumpets',
      chords: ['G', 'G', 'D', 'D', 'A7', 'A7', 'D', 'D'],
      melody: [[83, 1], [86, 1], [83, 1], [79, 2], [81, 0.5], [83, 0.5], [81, 1], [86, 1], [81, 1], [78, 3], [79, 1], [78, 1], [76, 1], [81, 1], [79, 1], [73, 1], [74, 1], [78, 1], [81, 1], [86, 1], [0, 2]],
    },
  ],
};
const POLKA = {
  bpm: 132,
  meter: 2,
  scale: [7, 9, 11, 0, 2, 4, 6], // G major
  sections: [
    {
      lead: 'accordion',
      chords: ['G', 'G', 'D7', 'D7', 'D7', 'D7', 'G', 'G'],
      melody: [[74, 0.5], [71, 0.5], [74, 0.5], [79, 0.5], [83, 1], [81, 0.5], [79, 0.5], [81, 0.5], [78, 0.5], [74, 0.5], [78, 0.5], [81, 1.5], [0, 0.5], [84, 0.5], [81, 0.5], [78, 0.5], [74, 0.5], [76, 0.5], [78, 0.5], [79, 0.5], [81, 0.5], [83, 0.5], [79, 0.5], [81, 0.5], [78, 0.5], [79, 1], [0, 1]],
    },
    {
      lead: 'trumpets',
      chords: ['G', 'G', 'D7', 'D7', 'D7', 'D7', 'G', 'G'],
      melody: [[79, 1], [83, 1], [79, 0.5], [83, 0.5], [86, 1], [84, 1], [81, 1], [78, 0.5], [81, 0.5], [84, 1], [84, 0.25], [84, 0.25], [81, 0.5], [78, 0.5], [74, 0.5], [76, 0.5], [78, 0.5], [79, 0.5], [81, 0.5], [83, 1], [81, 0.5], [78, 0.5], [79, 1], [0, 1]],
    },
    {
      lead: 'accordion',
      grito: true,
      chords: ['C', 'C', 'G', 'G', 'D7', 'D7', 'G', 'G'],
      melody: [[76, 0.5], [79, 0.5], [84, 0.5], [79, 0.5], [88, 1], [86, 0.5], [84, 0.5], [86, 0.5], [83, 0.5], [79, 0.5], [83, 0.5], [86, 1.5], [0, 0.5], [84, 0.5], [83, 0.5], [81, 0.5], [79, 0.5], [78, 0.5], [81, 0.5], [74, 1], [79, 0.5], [83, 0.5], [86, 0.5], [83, 0.5], [79, 1], [0, 1]],
    },
    {
      lead: 'trumpets',
      chords: ['C', 'C', 'G', 'G', 'D7', 'D7', 'G', 'G'],
      melody: [[84, 1.5], [83, 0.5], [84, 0.5], [86, 0.5], [88, 1], [86, 1.5], [84, 0.5], [83, 2], [81, 0.5], [81, 0.25], [81, 0.25], [83, 0.5], [84, 0.5], [86, 0.5], [84, 0.5], [81, 0.5], [78, 0.5], [79, 0.5], [78, 0.5], [79, 0.5], [83, 0.5], [79, 1], [0, 1]],
    },
  ],
};
const CHORDS = {
  D: [38, 45, [62, 66, 69, 74]],
  G: [43, 38, [62, 67, 71, 74]],
  A7: [45, 40, [61, 64, 67, 73]],
  D7: [38, 45, [60, 66, 69, 74]],
  C: [36, 43, [60, 64, 67, 72]],
};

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
function accordion(ctx, out, t, midi, dur, vel = 1) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 3400;
  const g = env(ctx, out, t, 0.03, 0.062 * vel, 0.3, 0.85, dur * 0.92, 0.03);
  lp.connect(g);
  const end = t + dur + 0.25;
  osc(ctx, 'sawtooth', f(midi), t, end, lp, -9);
  osc(ctx, 'square', f(midi), t, end, lp, 10);
  osc(ctx, 'square', f(midi - 12), t, end, lp, 0);
}
function guitarron(ctx, out, t, midi, vel = 1) {
  const g = env(ctx, out, t, 0.006, 0.5 * vel, 0.14, 0.12, 0.3, 0.09);
  const fr = f(midi);
  const end = t + 0.9;
  const o = osc(ctx, 'triangle', fr, t, end, g);
  o.frequency.setValueAtTime(fr * 1.05, t);
  o.frequency.setTargetAtTime(fr, t, 0.02);
  const g2 = ctx.createGain();
  g2.gain.value = 0.35;
  g2.connect(g);
  osc(ctx, 'triangle', fr * 2, t, end, g2);
}
function strum(ctx, out, t, notes, vel = 1, len = 0.13, up = false) {
  const bp = ctx.createBiquadFilter();
  bp.type = 'highpass';
  bp.frequency.value = 380;
  bp.connect(out);
  const order = up ? notes.slice().reverse() : notes;
  order.forEach((n, i) => {
    const s = t + i * 0.009;
    const g = env(ctx, bp, s, 0.002, 0.085 * vel, 0.045, 0.18, len, 0.035);
    osc(ctx, 'sawtooth', f(n), s, s + len + 0.3, g, i * 3);
    osc(ctx, 'triangle', f(n + 12), s, s + len + 0.3, g);
  });
}

/** A formant voice: used for the grito here and for every yelp in the game. */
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

function third(midi, scale) {
  // a diatonic third below
  let m = midi;
  let steps = 0;
  while (steps < 2) {
    m--;
    if (scale.includes(m % 12)) steps++;
  }
  return m;
}

export async function renderSong(kind, sampleRate = 44100) {
  const S = kind === 'down' ? POLKA : WALTZ;
  const beat = 60 / S.bpm;
  const bars = S.sections.reduce((n, s) => n + s.chords.length, 0);
  const len = bars * S.meter * beat;
  const tail = 1.2;
  const ctx = new OfflineAudioContext(2, Math.ceil((len + tail) * sampleRate), sampleRate);
  const master = ctx.createGain();
  master.gain.value = 0.8;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 3;
  master.connect(comp).connect(ctx.destination);
  // a small plaza echo
  const dl = ctx.createDelay(0.5);
  dl.delayTime.value = 0.11;
  const fb = ctx.createGain();
  fb.gain.value = 0.22;
  const wet = ctx.createGain();
  wet.gain.value = 0.16;
  master.connect(dl);
  dl.connect(fb).connect(dl);
  dl.connect(wet).connect(comp);

  let t0 = 0.02;
  for (const sec of S.sections) {
    let t = t0;
    for (const [m, d] of sec.melody) {
      const dur = d * beat;
      if (m) {
        if (sec.lead === 'trumpets') {
          trumpet(ctx, master, t, m, dur, 1, -0.22);
          trumpet(ctx, master, t + 0.007, third(m, S.scale), dur, 0.72, 0.25);
        } else {
          accordion(ctx, master, t, m, dur, 1.25);
          accordion(ctx, master, t, third(m, S.scale), dur, 0.85);
        }
      }
      t += dur;
    }
    sec.chords.forEach((c, i) => {
      const [root, fifth, notes] = CHORDS[c];
      const b = t0 + i * S.meter * beat;
      if (S.meter === 3) {
        guitarron(ctx, master, b, i % 2 ? fifth : root, 0.95);
        strum(ctx, master, b + beat, notes, 1);
        strum(ctx, master, b + 2 * beat, notes, 0.85, 0.1, true);
      } else {
        guitarron(ctx, master, b, root, 0.95);
        strum(ctx, master, b + 0.5 * beat, notes, 0.95, 0.09);
        guitarron(ctx, master, b + beat, fifth, 0.85);
        strum(ctx, master, b + 1.5 * beat, notes, 0.95, 0.09, true);
      }
    });
    if (sec.grito) {
      const g = t0 - beat * 0.6;
      voice(ctx, master, g, {
        path: [[0, 420], [0.12, 780], [0.32, 640], [0.4, 830], [0.62, 600], [0.7, 760], [1.15, 330]],
        vowels: [[0, 'a'], [0.3, 'i'], [0.4, 'a'], [0.6, 'i'], [0.7, 'a'], [1.1, 'u']],
        gain: 0.1,
        vib: 14,
      });
    }
    t0 += sec.chords.length * S.meter * beat;
  }
  const full = await ctx.startRendering();
  // fold the tail back onto the start so the loop has no seam
  const n = Math.round(len * sampleRate);
  const out = new AudioBuffer({ length: n, numberOfChannels: 2, sampleRate });
  for (let c = 0; c < 2; c++) {
    const src = full.getChannelData(c);
    const dst = out.getChannelData(c);
    dst.set(src.subarray(0, n));
    for (let i = n; i < src.length; i++) dst[i - n] += src[i];
  }
  // level both songs to the same loudness
  let sum = 0;
  let peak = 0;
  for (let c = 0; c < 2; c++) for (const v of out.getChannelData(c)) (sum += v * v), (peak = Math.max(peak, Math.abs(v)));
  const rms = Math.sqrt(sum / (2 * n));
  const k = Math.min(0.13 / rms, 0.97 / peak);
  for (let c = 0; c < 2; c++) {
    const d = out.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] *= k;
  }
  out.info = { seconds: len, rms: rms * k, peak: peak * k };
  return out;
}
