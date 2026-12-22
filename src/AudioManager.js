import * as THREE from 'three';
import { SURF, GROUP } from './config.js';
import { clamp } from './util.js';
import { loadSong, nextSong, voice, trumpet } from './music.js';

/**
 * All sound is synthesised with the Web Audio API; there are no audio files.
 * Loops (engine, tyres, mud, rain) run all the time and only their volume moves.
 * One-shots (thuds, yelps, creaks...) are built on demand and panned by where they happen.
 */
const V = new THREE.Vector3();

export class AudioManager {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.vol = { music: 0.75, sfx: 0.7 };
    this.songs = {};
    this.lastAt = {};
    this.count = {};
  }

  /** Must be called from a click or key press. Safe to call again. */
  start() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));
    this.master = ctx.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    const lim = ctx.createDynamicsCompressor();
    lim.threshold.value = -9;
    lim.knee.value = 6;
    lim.ratio.value = 12;
    lim.attack.value = 0.003;
    lim.release.value = 0.16;
    this.meter = ctx.createAnalyser();
    this.meter.fftSize = 2048;
    this.master.connect(lim).connect(this.meter).connect(ctx.destination);
    this.sfx = ctx.createGain();
    this.sfx.gain.value = this.vol.sfx;
    this.sfx.connect(this.master);
    this.music = ctx.createGain();
    this.music.gain.value = this.vol.music;
    this.duck = ctx.createGain();
    this.music.connect(this.duck).connect(this.master);

    const n = ctx.sampleRate * 2;
    const buf = (this.noise = ctx.createBuffer(1, n, ctx.sampleRate));
    const d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this._loops();
    if (this.wantSong) this.playSong(this.wantSong);
  }

  _noise(out, rate = 1) {
    const s = this.ctx.createBufferSource();
    s.buffer = this.noise;
    s.loop = true;
    s.playbackRate.value = rate;
    s.connect(out);
    s.start(0, Math.random() * 1.5);
    return s;
  }
  _filter(type, freq, q = 0.7) {
    const b = this.ctx.createBiquadFilter();
    b.type = type;
    b.frequency.value = freq;
    b.Q.value = q;
    return b;
  }
  _gain(v, out) {
    const g = this.ctx.createGain();
    g.gain.value = v;
    if (out) g.connect(out);
    return g;
  }

  _loops() {
    const ctx = this.ctx;
    this.loop = this._gain(0, this.sfx); // everything the truck does continuously
    // engine: two rough oscillators through a soft clipper, chopped by the firing rhythm
    const E = (this.engine = {});
    E.out = this._gain(0, this.loop);
    const shape = ctx.createWaveShaper();
    const c = new Float32Array(257);
    for (let i = 0; i < 257; i++) c[i] = Math.tanh(((i - 128) / 128) * 2.6);
    shape.curve = c;
    E.lp = this._filter('lowpass', 420, 1.1);
    const pre = this._gain(0.6);
    pre.connect(shape).connect(E.lp).connect(E.out);
    E.a = ctx.createOscillator();
    E.a.type = 'sawtooth';
    E.b = ctx.createOscillator();
    E.b.type = 'square';
    const chop = this._gain(0.62, pre);
    E.a.connect(chop);
    E.b.connect(this._gain(0.55, chop));
    E.lfo = ctx.createOscillator();
    E.lfo.type = 'triangle';
    E.lfoG = this._gain(0.4);
    E.lfo.connect(E.lfoG).connect(chop.gain);
    E.nf = this._filter('bandpass', 700, 0.9);
    E.ng = this._gain(0.05, E.out);
    this._noise(E.nf);
    E.nf.connect(E.ng);
    for (const o of [E.a, E.b, E.lfo]) o.start();

    const loop = (type, freq, q, rate = 1) => {
      const g = this._gain(0, this.loop);
      const b = this._filter(type, freq, q);
      this._noise(b, rate);
      b.connect(g);
      return { g, b };
    };
    this.gravel = loop('bandpass', 900, 0.6);
    this.mud = loop('bandpass', 420, 2.6, 0.6);
    this.mudLfo = ctx.createOscillator();
    this.mudLfo.type = 'triangle';
    this.mudLfoG = this._gain(260, this.mud.b.frequency);
    this.mudLfo.connect(this.mudLfoG);
    this.mudLfo.start();
    this.skid = loop('bandpass', 1500, 1.6, 0.8);
    this.rainA = loop('highpass', 2600, 0.4);
    this.rainB = loop('lowpass', 420, 0.4, 0.5);
    this.rattle = loop('bandpass', 3100, 5);
  }

  attach(round) {
    const b = round.bus;
    b.on('impact', ({ v, pos, group }) => this.impact(v, pos, group === GROUP.PROP));
    b.on('land', ({ air }) => this.impact(2.5 + air * 6, round.truck.body.position, false));
    b.on('creak', ({ v }) => this.creak(v, round.truck.body.position));
    b.on('thud', ({ v, pos, baby, head, count, surface }) => this.thud(v, pos, { baby, head, count, wood: surface === GROUP.BRIDGE }));
    b.on('slip', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'short'));
    b.on('wobble', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'uy'));
    b.on('caught', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'phew'));
    b.on('fall', ({ p, pos }) => {
      this.yelp(p.type, p.rig.def.voice, pos, 'fall');
      this.whistle(pos);
      if (p.type === 'mother') setTimeout(() => this.baby(pos), 650);
    });
    b.on('say', ({ p, pos }) => pos() && this.yelp(p.type, p.rig.def.voice, pos(), 'chat'));
    b.on('back', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'phew'));
    b.on('gotup', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'grumble'));
    b.on('shout', ({ pos, voice: v }) => this.yelp('walker', v || 1, pos, 'short'));
    b.on('donkey', ({ pos, quiet }) => this.bray(pos, quiet));
    b.on('beep', ({ pos }) => this.beep(pos));
    b.on('motocrash', ({ pos }) => {
      this.impact(6, pos, true);
      this.yelp('man', 0.8, pos, 'fall');
    });
    b.on('rockfall', ({ pos }) => this.rumble(pos));
    b.on('thunder', ({ delay }) => this.thunder(delay));
    b.on('recover', () => this.heave());
    b.on('finish', (r) => this.finale(r));
  }

  /* ---------- helpers for one-shots ---------- */
  _ok(name, gap, max = 5) {
    if (!this.ctx || this.ctx.state !== 'running') return false;
    const t = this.ctx.currentTime;
    if (t - (this.lastAt[name] ?? -9) < gap) return false;
    this.lastAt[name] = t;
    this.count[name] = (this.count[name] || 0) + 1;
    return max > 0;
  }
  /** A gain node placed left/right and near/far by world position. */
  _at(pos, vol) {
    const p = this.ctx.createStereoPanner();
    let g = vol;
    if (pos && this.camera) {
      V.set(pos.x, pos.y, pos.z).project(this.camera);
      p.pan.value = clamp(V.x * 0.7, -0.85, 0.85);
      const c = this.camera.position;
      const d = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z);
      g *= clamp(1.25 - (d - 26) / 60, 0.12, 1.1);
    }
    p.connect(this.sfx);
    return this._gain(g, p);
  }
  _hit(out, t, { type = 'lowpass', freq, to, q = 1, gain, decay, src = 'noise', tone }) {
    const ctx = this.ctx;
    const g = this._gain(0, out);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + decay);
    if (src === 'noise') {
      const f = this._filter(type, freq, q);
      if (to) f.frequency.exponentialRampToValueAtTime(to, t + decay);
      f.connect(g);
      const s = ctx.createBufferSource();
      s.buffer = this.noise;
      s.connect(f);
      s.start(t, Math.random() * 1.4, decay + 0.05);
    } else {
      const o = ctx.createOscillator();
      o.type = tone || 'sine';
      o.frequency.setValueAtTime(freq, t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + decay);
      o.connect(g);
      o.start(t);
      o.stop(t + decay + 0.05);
    }
  }

  impact(v, pos, stone) {
    if (!this._ok('impact', 0.07)) return;
    const t = this.ctx.currentTime;
    const k = clamp(v / 7, 0.12, 1);
    const out = this._at(pos, 0.75 * k);
    this._hit(out, t, { src: 'osc', freq: 120, to: 42, gain: 0.9, decay: 0.2 });
    this._hit(out, t, { freq: stone ? 2600 : 900, to: 240, gain: 0.8, decay: 0.14 });
    // loose panels ringing
    for (const [f, d] of [[533, 0.22], [871, 0.17], [1290, 0.12]]) this._hit(out, t + 0.012, { src: 'osc', tone: 'triangle', freq: f * (0.95 + Math.random() * 0.1), gain: 0.16, decay: d });
  }

  thud(v, pos, { baby, head, count, wood }) {
    if (!this._ok('thud', 0.05)) return;
    const t = this.ctx.currentTime;
    const k = clamp(v / 6, 0.15, 1);
    const out = this._at(pos, 0.8 * k);
    if (baby) {
      // babies bounce
      this._hit(out, t, { src: 'osc', freq: 260, to: 540, gain: 0.7, decay: 0.16 });
      return;
    }
    this._hit(out, t, { src: 'osc', freq: 165, to: 52, gain: 1, decay: 0.13 });
    this._hit(out, t, { freq: 700, to: 180, gain: 0.55, decay: 0.09 });
    if (head) this._hit(out, t, { src: 'osc', tone: 'triangle', freq: wood ? 900 : 720, to: 560, gain: 0.42, decay: 0.07 });
    if (count <= 3 && v > 3.4) {
      // cartoon spring on a proper landing
      const o = this.ctx.createOscillator();
      const l = this.ctx.createOscillator();
      const lg = this._gain(70);
      const g = this._gain(0, out);
      o.type = 'triangle';
      o.frequency.setValueAtTime(210, t);
      o.frequency.linearRampToValueAtTime(330, t + 0.38);
      l.frequency.setValueAtTime(23, t);
      l.frequency.linearRampToValueAtTime(11, t + 0.4);
      l.connect(lg).connect(o.frequency);
      g.gain.setValueAtTime(0.22, t + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      o.connect(g);
      for (const x of [o, l]) {
        x.start(t);
        x.stop(t + 0.45);
      }
    }
  }

  whistle(pos) {
    if (!this._ok('whistle', 0.5)) return;
    const t = this.ctx.currentTime + 0.12;
    const o = this.ctx.createOscillator();
    const g = this._gain(0, this._at(pos, 0.13));
    o.frequency.setValueAtTime(1500, t);
    o.frequency.exponentialRampToValueAtTime(420, t + 0.62);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(1, t + 0.05);
    g.gain.linearRampToValueAtTime(0, t + 0.64);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.7);
  }

  yelp(type, pitch, pos, kind) {
    const gap = { fall: 0.06, short: 0.12, uy: 0.5, phew: 0.4, grumble: 0.5, chat: 0.5 }[kind];
    if (!this._ok('yelp-' + kind, gap)) return;
    const t = this.ctx.currentTime + (kind === 'fall' ? 0.02 : 0);
    const b = 205 * pitch * (0.94 + Math.random() * 0.12);
    const size = clamp(0.86 + (pitch - 0.7) * 0.22, 0.82, 1.2);
    const out = this._at(pos, { fall: 0.95, short: 0.6, uy: 0.34, phew: 0.28, grumble: 0.42, chat: 0.24 }[kind]);
    const r = Math.random();
    const V2 = (o) => voice(this.ctx, out, t, { size, gain: 0.55, ...o });
    if (kind === 'fall') {
      if (r < 0.4) V2({ path: [[0, b * 1.1], [0.1, b * 2.1], [0.34, b * 1.9], [0.95, b * 0.8]], vowels: [[0, 'a'], [0.4, 'a'], [0.62, 'i'], [0.95, 'i']], vib: b * 0.1 });
      else if (r < 0.7) V2({ path: [[0, b * 1.5], [0.12, b * 1.9], [0.95, b * 0.75]], vowels: [[0, 'u'], [0.1, 'o'], [0.9, 'o']], vib: b * 0.13 });
      else V2({ path: [[0, b * 1.3], [0.08, b * 2], [0.2, b * 1.4], [0.28, b * 2.2], [0.42, b * 1.5], [0.5, b * 2.3], [1, b * 0.9]], vowels: [[0, 'a'], [0.18, 'i'], [0.26, 'a'], [0.4, 'i'], [0.5, 'a'], [0.95, 'i']] });
    } else if (kind === 'short') V2({ path: [[0, b * 1.2], [0.07, b * 1.95], [0.3, b * 1.1]], vowels: [[0, 'a'], [0.12, 'a'], [0.28, 'i']] });
    else if (kind === 'uy') V2({ path: [[0, b], [0.1, b * 1.5], [0.27, b * 1.2]], vowels: [[0, 'u'], [0.12, 'u'], [0.26, 'i']] });
    else if (kind === 'phew') V2({ path: [[0, b * 1.2], [0.3, b * 0.75]], vowels: [[0, 'u'], [0.3, 'u']] });
    else {
      // indignant muttering with no actual words in it
      const path = [[0, b]];
      const vw = [[0, 'a']];
      const L = ['a', 'e', 'i', 'o', 'u'];
      const n = 5 + ((Math.random() * 4) | 0);
      for (let i = 1; i <= n; i++) {
        path.push([i * 0.115, b * (0.85 + Math.random() * 0.7)]);
        vw.push([i * 0.115 - 0.03, L[(Math.random() * 5) | 0]]);
      }
      V2({ path, vowels: vw, gain: 0.45 });
    }
  }

  baby(pos) {
    if (!this._ok('baby', 1.5)) return;
    const out = this._at(pos, 0.55);
    for (let i = 0; i < 3; i++) {
      voice(this.ctx, out, this.ctx.currentTime + i * 0.62, { size: 1.35, gain: 0.5, path: [[0, 430], [0.09, 640], [0.3, 590], [0.5, 400]], vowels: [[0, 'u'], [0.08, 'a'], [0.4, 'a'], [0.5, 'e']], vib: 26, rough: 0.7 });
    }
  }

  bray(pos, quiet) {
    if (!this._ok('bray', 1.2)) return;
    const out = this._at(pos, quiet ? 0.2 : 0.7);
    const t = this.ctx.currentTime;
    for (let i = 0; i < (quiet ? 1 : 3); i++) {
      voice(this.ctx, out, t + i * 0.62, { size: 0.8, gain: 0.45, path: [[0, 520], [0.26, 720]], vowels: [[0, 'i'], [0.26, 'i']], vib: 60, rough: 1 });
      voice(this.ctx, out, t + i * 0.62 + 0.29, { size: 0.66, gain: 0.55, path: [[0, 260], [0.27, 150]], vowels: [[0, 'a'], [0.27, 'o']], vib: 30, rough: 1 });
    }
  }

  horn() {
    if (!this._ok('horn', 0.25)) return;
    // two flat horns that have never agreed on a note
    const t = this.ctx.currentTime;
    for (const [dt, d] of [[0, 0.13], [0.19, 0.34]]) {
      for (const [f, a] of [[349, 0.24], [430, 0.2], [698, 0.05]]) {
        const o = this.ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(f * 0.93, t + dt);
        o.frequency.linearRampToValueAtTime(f, t + dt + 0.05);
        const lp = this._filter('lowpass', 2100, 2);
        const g = this._gain(0, this.sfx);
        g.gain.setValueAtTime(0, t + dt);
        g.gain.linearRampToValueAtTime(a * 0.8, t + dt + 0.012);
        g.gain.setValueAtTime(a * 0.8, t + dt + d - 0.03);
        g.gain.linearRampToValueAtTime(0, t + dt + d);
        o.connect(lp).connect(g);
        o.start(t + dt);
        o.stop(t + dt + d + 0.02);
      }
    }
  }

  beep(pos) {
    if (!this._ok('beep', 0.4)) return;
    const t = this.ctx.currentTime;
    const out = this._at(pos, 0.3);
    for (const dt of [0, 0.15]) this._hit(out, t + dt, { src: 'osc', tone: 'square', freq: 910, to: 880, gain: 0.5, decay: 0.12 });
  }

  creak(v, pos) {
    if (!this._ok('creak', 0.1)) return;
    const t = this.ctx.currentTime;
    const k = clamp(v / 2, 0.15, 1);
    const out = this._at(pos, 0.6 * k);
    // hollow plank knock, then a dry squeak
    this._hit(out, t, { src: 'osc', tone: 'triangle', freq: 190 + Math.random() * 90, to: 120, gain: 0.95, decay: 0.12 });
    this._hit(out, t, { type: 'bandpass', freq: 1100, q: 3, gain: 0.6, decay: 0.05 });
    if (Math.random() < 0.6) {
      const o = this.ctx.createOscillator();
      o.type = 'sawtooth';
      const f = 260 + Math.random() * 240;
      o.frequency.setValueAtTime(f, t + 0.05);
      o.frequency.linearRampToValueAtTime(f * (1.25 + Math.random() * 0.5), t + 0.3);
      const b = this._filter('bandpass', f * 3.2, 7);
      const g = this._gain(0, out);
      g.gain.setValueAtTime(0, t + 0.05);
      g.gain.linearRampToValueAtTime(0.4, t + 0.12);
      g.gain.linearRampToValueAtTime(0, t + 0.32);
      o.connect(b).connect(g);
      o.start(t + 0.05);
      o.stop(t + 0.35);
    }
  }

  rumble(pos) {
    if (!this._ok('rumble', 1)) return;
    const t = this.ctx.currentTime;
    const out = this._at(pos, 0.9);
    this._hit(out, t, { freq: 240, to: 60, gain: 1, decay: 1.9 });
    for (let i = 0; i < 9; i++) this._hit(out, t + 0.1 + i * 0.13 + Math.random() * 0.08, { freq: 1500, to: 200, gain: 0.45, decay: 0.12 });
  }

  thunder(delay) {
    if (!this._ok('thunder', 2)) return;
    const t = this.ctx.currentTime + delay;
    this._hit(this.sfx, t, { freq: 900, to: 45, gain: 0.55, decay: 2.8 });
    this._hit(this.sfx, t + 0.25, { freq: 190, to: 38, gain: 0.7, decay: 3.4 });
  }

  heave() {
    for (const p of [0.7, 1, 1.4]) {
      this.lastAt['yelp-uy'] = -9;
      this.yelp('man', p, null, 'uy');
    }
  }

  finale(r) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.duck.gain.setTargetAtTime(0.16, t, 0.12);
    const seq = r.win
      ? [[74, 0.14], [74, 0.14], [74, 0.14], [78, 0.3], [74, 0.16], [78, 0.16], [81, 0.85]]
      : r.arrived
        ? [[69, 0.28], [66, 0.28], [67, 0.28], [62, 0.8]]
        : [[66, 0.42], [65, 0.42], [64, 0.42], [63, 1.2]];
    let at = t + 0.18;
    const out = this._gain(1.15, this.sfx);
    for (const [m, d] of seq) {
      trumpet(this.ctx, out, at, m, d, 1, -0.2);
      trumpet(this.ctx, out, at + 0.008, m - (r.win ? 4 : 3), d, 0.75, 0.25);
      at += d;
    }
    if (r.win) for (const [i, p] of [0.8, 1.2, 1.6].entries()) setTimeout(() => {
      this.lastAt['yelp-fall'] = -9;
      voice(this.ctx, this._at(null, 0.4), this.ctx.currentTime, { path: [[0, 210 * p], [0.12, 420 * p], [0.3, 340 * p], [0.42, 440 * p], [0.9, 240 * p]], vowels: [[0, 'a'], [0.3, 'i'], [0.42, 'a'], [0.8, 'u']], gain: 0.45, vib: 12 });
    }, 900 + i * 160);
    this.duck.gain.setTargetAtTime(0.75, at + 1, 0.8);
  }

  /* ---------- music ---------- */
  /** Start the music for a drive. A new run in the same direction lets the band play on. */
  async playSong(direction) {
    this.wantSong = direction;
    if (!this.ctx) return;
    this.duck.gain.setTargetAtTime(1, this.ctx.currentTime, 0.2);
    if (this.playing === direction) return;
    this.playing = direction;
    await this._song(direction, direction);
  }
  async _song(direction, id) {
    let buf;
    try {
      buf = await (this.songs[id] = this.songs[id] || loadSong(this.ctx, id));
    } catch (e) {
      console.warn('No music:', e.message); // the drive goes on without the band
      delete this.songs[id];
      return;
    }
    if (this.playing !== direction) return;
    const t = this.ctx.currentTime;
    const old = this.song;
    if (old) {
      old.s.onended = null;
      old.g.gain.setTargetAtTime(0, t, 0.15);
      old.s.stop(t + 1);
    }
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    const g = this._gain(1, this.music);
    s.connect(g);
    s.onended = () => {
      if (this.song?.s === s) this.song = null;
      if (this.playing === direction) this._song(direction, nextSong(direction, id));
    };
    s.start(t + 0.05);
    this.song = { s, g, id };
  }

  setVolume(which, v) {
    this.vol[which] = v;
    if (this.ctx) this[which].gain.setTargetAtTime(v, this.ctx.currentTime, 0.03);
  }
  setMuted(m) {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.9, this.ctx.currentTime, 0.02);
  }
  pause(on) {
    if (!this.ctx) return;
    if (on) this.ctx.suspend().catch(() => {});
    else this.ctx.resume().catch(() => {});
  }

  /** Root-mean-square level leaving the speakers right now, 0..1. */
  level() {
    if (!this.ctx) return 0;
    const a = this._buf || (this._buf = new Float32Array(this.meter.fftSize));
    this.meter.getFloatTimeDomainData(a);
    let s = 0;
    for (const v of a) s += v * v;
    return Math.sqrt(s / a.length);
  }

  update(round, camera, running) {
    if (!this.ctx || !round) return;
    this.camera = camera;
    const t = this.ctx.currentTime;
    const set = (param, v, k = 0.05) => param.setTargetAtTime(v, t, k);
    const tr = round.truck;
    const on = running ? 1 : 0;
    set(this.loop.gain, on, 0.1);
    const E = this.engine;
    const hz = 26 + tr.rpm * 92;
    set(E.a.frequency, hz, 0.04);
    set(E.b.frequency, hz * 0.503, 0.04);
    set(E.lfo.frequency, hz * 0.25 + 3, 0.05);
    set(E.lfoG.gain, 0.42 - tr.rpm * 0.2);
    const load = Math.abs(tr.throttle);
    set(E.lp.frequency, 260 + tr.rpm * 850 + load * 420);
    set(E.out.gain, 0.17 + load * 0.13 + tr.rpm * 0.05);
    set(E.ng.gain, 0.04 + load * 0.1);

    const sp = tr.absSpeed;
    const g = tr.grounded ? 1 : 0;
    const s = tr.surface;
    const rough = { [SURF.rock]: 1, [SURF.wetrock]: 0.65, [SURF.dirt]: 0.55, [SURF.packed]: 0.5, [SURF.grass]: 0.5, [SURF.plank]: 0.15 }[s] ?? 0.12;
    set(this.gravel.g.gain, g * clamp(sp / 13, 0, 1) * rough * 0.33);
    set(this.gravel.b.frequency, 500 + sp * 55);
    const muddy = s === SURF.mud || s === SURF.mudhole;
    set(this.mud.g.gain, g * (muddy ? clamp(sp / 5, 0, 1) * 0.65 + tr.wheelspin * 0.6 : 0));
    set(this.mudLfo.frequency, 2.5 + sp * 0.8 + tr.wheelspin * 9);
    set(this.skid.g.gain, g * clamp(tr.skid - 0.12, 0, 1) * (muddy ? 0.12 : 0.42) * clamp(sp / 4, 0, 1));
    const rain = round.weather.rain;
    set(this.rainA.g.gain, rain * 0.075, 0.3);
    set(this.rainB.g.gain, rain * 0.22, 0.3);
    const shake = Math.abs(tr.body.velocity.y - (this._vy ?? 0));
    this._vy = tr.body.velocity.y;
    set(this.rattle.g.gain, clamp(shake * 0.8 - 0.05, 0, 0.35) * g, 0.02);
  }
}
