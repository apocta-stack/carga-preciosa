// A small norteño band, modelled sample by sample. No recordings.
export const SR = 44100;
const TAU = Math.PI * 2;
export const hz = (m) => 440 * 2 ** ((m - 69) / 12);

let seed = 7;
export const reseed = (n) => (seed = n);
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const rand = (a, b) => a + (b - a) * rnd();
const lerp = (a, b, k) => a + (b - a) * k;
const sm = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));

export class Track {
  constructor(seconds) {
    this.n = Math.ceil(seconds * SR);
    this.d = new Float32Array(this.n);
  }
  add(i, v) {
    if (i >= 0 && i < this.n) this.d[i] += v;
  }
}

/* ---------- filters ---------- */
export function biquad(type, f, q = 0.7, db = 0) {
  const w = (TAU * f) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (db / 40);
  let b0, b1, b2, a0, a1, a2;
  if (type === 'lp') [b0, b1, b2, a0, a1, a2] = [(1 - c) / 2, 1 - c, (1 - c) / 2, 1 + al, -2 * c, 1 - al];
  else if (type === 'hp') [b0, b1, b2, a0, a1, a2] = [(1 + c) / 2, -1 - c, (1 + c) / 2, 1 + al, -2 * c, 1 - al];
  else if (type === 'bp') [b0, b1, b2, a0, a1, a2] = [al, 0, -al, 1 + al, -2 * c, 1 - al];
  else [b0, b1, b2, a0, a1, a2] = [1 + al * A, -2 * c, 1 - al * A, 1 + al / A, -2 * c, 1 - al / A];
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  return (x) => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1; x1 = x; y2 = y1; y1 = y;
    return y;
  };
}
export function filterTrack(tr, ...fs) {
  for (let i = 0; i < tr.n; i++) {
    let v = tr.d[i];
    for (const f of fs) v = f(v);
    tr.d[i] = v;
  }
  return tr;
}

/* ---------- band-limited single cycles ---------- */
const bump = (f, c, w, g) => g * Math.exp(-(((Math.log2(f / c)) / w) ** 2));
const tables = new Map();
function cycle(name, midi, shape) {
  const key = name + Math.round(midi);
  if (tables.has(key)) return tables.get(key);
  const f0 = hz(midi), N = 2048, t = new Float32Array(N + 1);
  let e = 0;
  for (let h = 1; h * f0 < 15000; h++) {
    const a = shape(h, h * f0);
    e += a * a;
    const ph = ((h * h * 0.37) % 1) * TAU; // scattered phases keep the wave from spiking
    for (let i = 0; i <= N; i++) t[i] += a * Math.sin((TAU * h * i) / N + ph);
  }
  const k = 1 / Math.sqrt(e);
  for (let i = 0; i <= N; i++) t[i] *= k;
  tables.set(key, t);
  return t;
}
const read = (t, ph) => {
  const x = (ph - Math.floor(ph)) * 2048, i = x | 0;
  return t[i] + (t[i + 1] - t[i]) * (x - i);
};

/* ---------- button accordion: pairs of steel reeds a few hertz apart ---------- */
const reedBody = (f) => 1 + bump(f, 620, 0.55, 0.5) + bump(f, 1750, 0.5, 1.3) + bump(f, 3100, 0.4, 1.1);
const reedHard = (h, f) => h ** -0.8 * reedBody(f) * (1 / (1 + (f / 5200) ** 3)) * (h % 7 === 0 ? 0.5 : 1);
const reedSoft = (h, f) => h ** -1.5 * reedBody(f) * (1 / (1 + (f / 2600) ** 2));
export function accordion(tr, t, dur, midi, vel = 1) {
  t += rand(-0.004, 0.005);
  const hard = cycle('ah', midi, reedHard), soft = cycle('as', midi, reedSoft);
  const f0 = hz(midi), beat = 1.4 + (midi - 60) * 0.045; // hertz either side: the wet, crying tuning
  const f = [f0 - beat, f0 + beat, f0 * 1.0006], amp = [0.5, 0.5, 0.24];
  const ph = [rnd(), rnd(), rnd()];
  const n0 = Math.round(t * SR), on = Math.max(0.05, dur - 0.012), rel = 0.028, n = Math.round((on + rel) * SR);
  const at = lerp(0.017, 0.009, Math.min(1, vel));
  const click = biquad('bp', 2300, 1.2);
  const wob = rand(0, TAU);
  for (let i = 0; i < n; i++) {
    const s = i / SR;
    const e = sm(s / at) * (s > on ? 1 - sm((s - on) / rel) : 1);
    const push = 0.88 + 0.26 * Math.exp(-s * 9) + 0.035 * Math.sin(s * 5.2 + wob); // a shove of the bellows on every note
    const bright = Math.min(1, sm(s / (at * 2.2)) * (0.62 + 0.36 * vel));
    let v = 0;
    for (let k = 0; k < 3; k++) {
      ph[k] += f[k] / SR;
      v += amp[k] * lerp(read(soft, ph[k]), read(hard, ph[k]), bright);
    }
    const tick = s < 0.012 ? click((rnd() * 2 - 1) * (1 - s / 0.012)) * 0.1 : 0;
    tr.add(n0 + i, (v * e * push + tick) * vel * 0.3);
  }
}

/* ---------- alto sax: one breath, connected notes ---------- */
const saxBody = (f) => 0.55 + bump(f, 520, 0.6, 0.9) + bump(f, 1250, 0.45, 0.8) + bump(f, 2700, 0.4, 0.55);
const saxLoud = (h, f) => h ** -0.95 * saxBody(f) * (1 / (1 + (f / 4300) ** 3));
const saxSoft = (h, f) => h ** -1.9 * saxBody(f) * (1 / (1 + (f / 1900) ** 2));
/** notes: [{t, d, m, v}] in time order. */
export function sax(tr, notes, level = 1) {
  const air = biquad('bp', 3300, 0.6), air2 = biquad('bp', 1400, 0.8);
  let ph = 0, prev = null;
  for (let k = 0; k < notes.length; k++) {
    const N = notes[k], next = notes[k + 1];
    const slur = prev && N.t - (prev.t + prev.d) < 0.03;
    const joins = next && next.t - (N.t + N.d) < 0.03;
    const from = slur ? prev.m : N.m - rand(0.5, 1.1);
    const glide = slur ? 0.022 : 0.055;
    const n0 = Math.round(N.t * SR), n = Math.round((N.d + (joins ? 0 : 0.05)) * SR);
    const loud = cycle('xl', N.m, saxLoud), soft = cycle('xs', N.m, saxSoft);
    const long = N.d > 0.42;
    for (let i = 0; i < n; i++) {
      const s = i / SR;
      let m = lerp(from, N.m, sm(s / glide));
      const vib = long ? sm((s - 0.2) / 0.3) : 0;
      const lfo = Math.sin(TAU * 5.1 * s);
      m += vib * 0.17 * lfo;
      const a = slur ? 0.62 + 0.38 * sm(s / 0.03) : sm(s / 0.035); // a light tongue between joined notes
      const e = a * (s > N.d ? 1 - sm((s - N.d) / 0.05) : joins ? 1 - 0.3 * sm((s - N.d + 0.02) / 0.02) : 1);
      const swell = long ? 0.9 + 0.12 * Math.sin(Math.PI * Math.min(1, s / N.d)) : 0.96;
      ph += hz(m) / SR;
      const br = Math.min(1, e * swell * (0.72 + 0.12 * vib * lfo));
      const w = rnd() * 2 - 1;
      const breath = (air(w) * 0.05 + air2(w) * 0.035) * (0.5 + 1.6 * Math.exp(-s * 26));
      const v = lerp(read(soft, ph), read(loud, ph), br);
      tr.add(n0 + i, Math.tanh((v * 0.9 + breath) * e * swell * 1.3) * 0.26 * N.v * level);
    }
    prev = N;
  }
}

/* ---------- plucked strings ---------- */
function pluck(tr, t, midi, vel, { ring, t60, bright, pick = 0.16, gain = 1, det = 0 }) {
  const f0 = hz(midi + det / 100), s = 0.5 - 0.42 * bright; // s: how much the loop filter dulls each pass
  const P = SR / f0 - s, len = Math.floor(P), frac = P - len;
  const L = len + 2, buf = new Float32Array(L);
  // the pluck: noise, softened by a softer hand, notched by where the pick sits
  let lp = 0;
  const raw = new Float32Array(len);
  const k = 0.25 + 0.6 * bright * vel;
  for (let r = 0; r < 2; r++) for (let i = 0; i < len; i++) raw[i] = lp += k * ((r ? raw[i] : rnd() * 2 - 1) - lp);
  const off = Math.max(1, Math.round(len * pick));
  let mean = 0;
  for (let i = 0; i < len; i++) mean += buf[i] = raw[i] - raw[(i + len - off) % len];
  let pk = 0;
  for (let i = 0; i < len; i++) pk = Math.max(pk, Math.abs((buf[i] -= mean / len)));
  for (let i = 0; i < len; i++) buf[i] /= pk || 1;
  const open = 10 ** (-3 / (t60 * f0)), shut = 10 ** (-3 / (0.07 * f0));
  let w = len, last = 0;
  const n0 = Math.round(t * SR), n = Math.round((ring + 0.12) * SR);
  for (let i = 0; i < n; i++) {
    const a = buf[(w - len + L * 2) % L], b = buf[(w - len - 1 + L * 2) % L];
    const x = i < len ? buf[i] : a + (b - a) * frac;
    const y = i < len ? x : ((1 - s) * x + s * last) * (i / SR > ring ? shut : open);
    last = x;
    if (i >= len) {
      buf[w % L] = y;
      w = (w + 1) % L;
    }
    tr.add(n0 + i, y * vel * gain * Math.min(1, i / 20));
  }
}
/** Bajo sexto: twelve strings in pairs, the low pairs an octave apart. */
export function bajoStrum(tr, t, notes, vel, ring, up = false) {
  const order = up ? notes.slice().reverse() : notes;
  order.forEach((m, i) => {
    const at = t + i * rand(0.006, 0.0095) + rand(0, 0.002), v = vel * rand(0.85, 1);
    pluck(tr, at, m, v, { ring, t60: 1.6, bright: 0.9, gain: 0.17, det: rand(-4, -1) });
    pluck(tr, at + 0.0012, m < 58 ? m + 12 : m, v, { ring, t60: 1.5, bright: 0.95, gain: 0.15, det: rand(1, 5) });
  });
}
export function bajoNote(tr, t, m, vel, ring) {
  pluck(tr, t, m, vel, { ring, t60: 2.4, bright: 0.85, gain: 0.3, det: -2 });
  pluck(tr, t + 0.0015, m + 12, vel, { ring, t60: 2, bright: 0.95, gain: 0.2, det: 3 });
}
export function bass(tr, t, m, vel, ring) {
  pluck(tr, t, m, vel, { ring, t60: 2.6, bright: 0.42, pick: 0.27, gain: 0.5 });
  // the pickup hears mostly the fundamental
  const n0 = Math.round(t * SR), n = Math.round((ring + 0.06) * SR), f = hz(m);
  for (let i = 0; i < n; i++) {
    const s = i / SR;
    const e = sm(s / 0.006) * Math.exp(-s * 2.2) * (s > ring ? 1 - sm((s - ring) / 0.06) : 1);
    tr.add(n0 + i, (Math.sin(TAU * f * s) + 0.3 * Math.sin(TAU * 2 * f * s + 0.5)) * e * vel * 0.34);
  }
}

/* ---------- drums ---------- */
export function kick(tr, t, vel = 1) {
  const n0 = Math.round(t * SR);
  let ph = 0;
  for (let i = 0; i < 0.26 * SR; i++) {
    const s = i / SR;
    ph += (54 + 95 * Math.exp(-s * 48)) / SR;
    tr.add(n0 + i, (Math.sin(TAU * ph) * Math.exp(-s * 15) + (rnd() - 0.5) * 0.5 * Math.exp(-s * 420)) * sm(s / 0.0015) * vel * 0.62);
  }
}
export function snare(tr, t, vel = 1, tight = 1) {
  const n0 = Math.round(t * SR), hp = biquad('hp', 1500, 0.7), pk = biquad('pk', 4200, 0.8, 5);
  for (let i = 0; i < 0.24 * SR; i++) {
    const s = i / SR;
    const shell = (Math.sin(TAU * 212 * s) + 0.6 * Math.sin(TAU * 347 * s + 1)) * Math.exp(-s * 34) * 0.42;
    const wires = pk(hp(rnd() * 2 - 1)) * (Math.exp(-s * 24 * tight) * 0.34 + Math.exp(-s * 160) * 0.3);
    tr.add(n0 + i, (shell + wires) * sm(s / 0.0008) * vel * 0.46);
  }
}
export function rim(tr, t, vel = 1) {
  const n0 = Math.round(t * SR), hp = biquad('hp', 900, 0.7);
  for (let i = 0; i < 0.07 * SR; i++) {
    const s = i / SR;
    const v = Math.sin(TAU * 1720 * s) * Math.exp(-s * 105) + 0.7 * Math.sin(TAU * 845 * s) * Math.exp(-s * 80) + hp(rnd() * 2 - 1) * Math.exp(-s * 300) * 0.8;
    tr.add(n0 + i, v * vel * 0.24);
  }
}
const METAL = [2.0, 3.01, 4.16, 5.43, 6.79, 8.21].map((r) => r * 947);
export function hat(tr, t, vel = 1, open = 0) {
  const n0 = Math.round(t * SR), hp = biquad('hp', 7200, 0.8), d = open ? 13 : 62;
  for (let i = 0; i < (open ? 0.3 : 0.09) * SR; i++) {
    const s = i / SR;
    let m = 0;
    for (const f of METAL) m += (f * s) % 1 < 0.5 ? 1 : -1;
    tr.add(n0 + i, hp(m * 0.1 + (rnd() * 2 - 1) * 0.75) * Math.exp(-s * d) * vel * 0.2);
  }
}
export function crash(tr, t, vel = 1) {
  const n0 = Math.round(t * SR), hp = biquad('hp', 3600, 0.7);
  for (let i = 0; i < 1.7 * SR; i++) {
    const s = i / SR;
    let m = 0;
    for (const f of METAL) m += (f * 0.71 * s) % 1 < 0.5 ? 1 : -1;
    tr.add(n0 + i, hp(m * 0.07 + (rnd() * 2 - 1) * 0.8) * (Math.exp(-s * 3.1) * 0.8 + Math.exp(-s * 40) * 0.5) * vel * 0.17);
  }
}

/* ---------- the room ---------- */
/** An eight-line feedback network: a dance hall with a tiled floor. Returns [left, right]. */
export function hall(send, seconds = 0.95) {
  const lens = [1423, 1637, 1811, 2069, 2297, 2473, 2719, 2939], n = send.n;
  const lines = lens.map((l) => new Float32Array(l)), idx = lens.map(() => 0), lp = lens.map(() => 0);
  const g = lens.map((l) => 10 ** ((-3 * l) / SR / seconds));
  const L = new Float32Array(n), R = new Float32Array(n), pre = Math.round(0.018 * SR), hp = biquad('hp', 240, 0.7);
  const o = new Float32Array(8);
  for (let i = 0; i < n; i++) {
    const x = hp(i >= pre ? send.d[i - pre] : 0);
    let sum = 0;
    for (let k = 0; k < 8; k++) {
      const v = lines[k][idx[k]];
      lp[k] += 0.52 * (v - lp[k]);
      sum += o[k] = lp[k] * g[k];
    }
    for (let k = 0; k < 8; k++) {
      lines[k][idx[k]] = x + o[k] - sum * 0.25;
      idx[k] = (idx[k] + 1) % lens[k];
    }
    L[i] = (o[0] - o[2] + o[4] - o[6]) * 0.5;
    R[i] = (o[1] - o[3] + o[5] - o[7]) * 0.5;
  }
  return [L, R];
}
