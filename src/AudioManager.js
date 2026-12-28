import * as THREE from 'three';
import { SURF, GROUP } from './config.js';
import { clamp } from './util.js';
import { firstSong, loadSong, nextSong, voice, trumpet } from './music.js';
import { Clips } from './Clips.js';
import { clipId } from './script.js';

/**
 * Everything you hear. People and animals are recordings (Clips.js), the songs are files, and the
 * truck, the road, the weather and most bangs are synthesised on the spot.
 * Four levels, so the joke is always on top: voices > bangs > music > the truck's own noise.
 * While somebody is talking, the music and the truck step back.
 */
const V = new THREE.Vector3();
const LEVEL = { voices: 2.1, bangs: 1.6, loops: 0.62, loopsUnder: 0.33, music: 0.9, musicUnder: 0.32 };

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
      if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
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
    this.bangs = this._gain(LEVEL.bangs, this.sfx);
    this.truckBus = this._gain(LEVEL.loops, this.sfx);
    this.voices = this._filter('highpass', 120, 0.5);
    this.voices.connect(this._gain(LEVEL.voices, this.sfx));
    this.under = this._gain(LEVEL.music);
    this.clips = new Clips(ctx);
    this.live = []; // clips that move with whoever makes them
    this.tracks = new Map(); // hooves, engines: one loop per thing on the road
    this.talkEnd = 0;
    this.music = ctx.createGain();
    this.music.gain.value = this.vol.music;
    this.duck = ctx.createGain();
    this.music.connect(this.duck).connect(this.under).connect(this.master);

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
    this.loop = this._gain(0, this.truckBus); // everything the truck does continuously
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
    this.hush();
    this.crank = round.boarding ? Infinity : -9;
    const truckAt = round.truck.body.position;
    b.on('impact', (e) => this.bump(e));
    b.on('land', ({ air }) => {
      this.impact(2.5 + air * 6, truckAt, false);
      if (air > 0.35) this.hen(truckAt, true);
    });
    b.on('bottom', () => this.spring(truckAt));
    b.on('creak', ({ v }) => this.creak(v, round.truck.body.position));
    b.on('thud', ({ v, pos, baby, head, count, surface }) => this.thud(v, pos, { baby, head, count, wood: surface === GROUP.BRIDGE }));
    b.on('slip', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'short'));
    b.on('caught', ({ p, pos }) => this.yelp(p.type, p.rig.def.voice, pos, 'phew'));
    b.on('fall', ({ p, pos }) => {
      this.whistle(pos);
      if (p.type === 'mother') this.play('baby-cry', pos, 0.7, { delay: 0.9, gap: 4, other: () => this.baby(pos) });
      this.hen(truckAt);
    });
    b.on('say', (e) => this.speak(e));
    b.on('cry', ({ p, pos, kind }) => this.yelp(p.type, p.rig.def.voice, pos, kind));
    b.on('climb', ({ pos }) => this.play('climb', pos, 0.8, { gap: 0.25, other: () => this.creak(1.4, pos) }));
    b.on('back', ({ pos }) => this.play('climb', pos, 0.8, { gap: 0.25 }));
    b.on('crank', () => {
      this.crank = this.ctx ? this.ctx.currentTime : 0;
      this.play('engine-start', truckAt, 0.85);
    });
    b.on('boarded', () => this.play('tailgate', truckAt, 0.9, { other: () => this.impact(3, truckAt) }));
    b.on('animal', (e) => this.animal(e));
    b.on('flop', ({ v, pos }) => this.play('body-flop', pos, clamp(v / 6, 0.25, 0.9), { gap: 0.16, rate: 0.8 + Math.random() * 0.15, other: () => this.thud(v, pos, { count: 9 }) }));
    b.on('bowled', ({ pos }) => this.boing(pos));
    b.on('spill', ({ pos }) => this.play('bananas-spill', pos, 1));
    b.on('meet', ({ kind }) => kind === 'nun' && this.play('bell', null, 0.35, { gap: 20 }));
    b.on('bus', () => this.play('bus-pass', null, 0.75));
    b.on('beep', ({ pos }) => this.beep(pos));
    b.on('clank', ({ v, pos }) => this.clank(v, pos));
    b.on('fence', ({ v, pos, leaf }) => this.snapWood(v, pos, leaf));
    b.on('motocrash', ({ pos }) => {
      this.lastAt.impact = -9; // the bike's own noise, not the bumper's
      this.play('moto-crash', pos, 1, { other: () => this.impact(6, pos, true) });
      this.whistle(pos);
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
    p.connect(this.bangs);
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

  /* ---------- recordings ---------- */
  /** Left/right and near/far for something that keeps moving. */
  _place(o, now) {
    const pos = typeof o.pos === 'function' ? o.pos() : o.pos;
    if (!pos || !this.camera) return;
    V.set(pos.x, pos.y, pos.z).project(this.camera);
    const c = this.camera.position;
    const d = Math.hypot(pos.x - c.x, pos.y - c.y, pos.z - c.z);
    // a voice stays readable for longer than a bang does, and a loudspeaker longer still
    const k = o.voice ? clamp(1.2 - (d - 26) / (75 * o.loud), 0.4, 1.05) : clamp(1.25 - (d - 26) / 60, 0, 1.1);
    const t = this.ctx.currentTime;
    const pan = V.z > 1 ? 0 : clamp(V.x * 0.6, -0.75, 0.75);
    if (now) {
      o.p.pan.value = pan;
      o.g.gain.value = o.vol * k;
    } else {
      o.p.pan.setTargetAtTime(pan, t, 0.08);
      o.g.gain.setTargetAtTime(o.vol * k, t, 0.08);
    }
  }
  _source(buf, o, bus) {
    const s = this.ctx.createBufferSource();
    s.buffer = buf;
    s.playbackRate.value = o.rate || 1;
    s.loop = !!o.loop;
    o.p = this.ctx.createStereoPanner();
    o.g = this._gain(o.vol);
    o.s = s;
    s.connect(o.g).connect(o.p).connect(bus);
    this._place(o, true);
    this.live.push(o);
    s.onended = () => (o.over = true);
    return o;
  }
  _stop(o, fade = 0.05) {
    if (!o || o.over) return;
    o.over = true;
    if (!o.g) return; // interrupted before the clip was even decoded: it will not start
    const t = this.ctx.currentTime;
    o.g.gain.cancelScheduledValues(t);
    o.g.gain.setTargetAtTime(0, t, fade);
    if (o.s) o.s.stop(t + fade * 5);
  }
  /** One recorded effect. `other` makes a similar noise by hand if the recording is not there. */
  play(name, pos, vol = 1, { gap = 0.3, delay = 0, rate = 1, other } = {}) {
    if (!this._ok(name, gap)) return;
    const id = 'sfx-' + name;
    if (!this.clips.has(id)) return other?.();
    const at = this.ctx.currentTime + delay;
    this.clips.want(id).then((buf) => {
      if (!buf) return other?.();
      this._source(buf, { pos, vol, rate }, this.bangs).s.start(at);
    });
  }
  /** Somebody says a line. The main voice and the banana loudspeaker can overlap; nobody else can. */
  speak({ who, p, es, secs, pos, yell, loud = 1 }) {
    if (!this.ctx || this.ctx.state !== 'running') return;
    const main = who !== 'vendor';
    if (main) this._stop(this.talking);
    else if (!this.lastAt.megaphone || this.ctx.currentTime - this.lastAt.megaphone > 12) this.play('megaphone', pos(), 0.35);
    const id = clipId(who, es);
    const o = { pos, vol: main ? (yell ? 1.1 : 1) : 0.8, voice: true, loud };
    if (main) this.talking = o;
    const old = () => p && this.yelp(p.type, p.rig.def.voice, pos(), yell ? 'fall' : 'chat');
    if (!this.clips.has(id)) return old();
    this.count.voice = (this.count.voice || 0) + 1;
    if (main) this.talkEnd = this.ctx.currentTime + secs;
    this.clips.want(id).then((buf) => {
      if (o.over) return; // somebody else has already cut in
      if (!buf) return old();
      this._source(buf, o, this.voices).s.start();
    });
  }
  /** A new drive: nobody from the last one is still talking. */
  hush() {
    if (!this.ctx) return;
    for (const o of this.live) this._stop(o);
    for (const o of this.tracks.values()) this._stop(o);
    this.tracks.clear();
    this.talkEnd = 0;
  }
  /** A loop tied to a thing on the road. Call it every frame; it dies when you stop. */
  _track(key, name, pos, vol, rate = 1) {
    let o = this.tracks.get(key);
    if (!o) {
      const buf = this.clips.done.get('sfx-' + name);
      if (!buf) return;
      o = this._source(buf, { pos, vol, rate, loop: true }, this.bangs);
      o.s.start(0, Math.random() * buf.duration * 0.8);
      this.tracks.set(key, o);
    }
    o.vol = vol;
    o.seen = true;
    o.s.playbackRate.setTargetAtTime(rate, this.ctx.currentTime, 0.1);
  }

  /* ---------- animals ---------- */
  animal({ kind, how, pos, v = 3 }) {
    const at = () => pos;
    if (kind === 'donkey') {
      if (how === 'hit' || how === 'bump') {
        this.whump(v, pos);
        this.play('donkey-hit', at, how === 'hit' ? 1 : 0.8, { gap: 0.8, delay: how === 'hit' ? 0.12 : 0.05, other: () => this.bray(pos) });
      } else if (how === 'angry') this.play('donkey-bray', at, 1, { gap: 2, other: () => this.bray(pos) });
      else this.play('donkey-snort', at, 0.8, { gap: 0.6, other: () => this.bray(pos, true) });
    } else if (kind === 'cow') {
      if (how === 'hit' || how === 'bump') {
        this.whump(v + 2, pos);
        this.play('cow-hit', at, 1, { gap: 0.8, delay: 0.1, other: () => this.moo(pos) });
      } else this.play('cow-moo', at, how === 'angry' ? 1 : 0.7, { gap: 2, rate: how === 'angry' ? 1.08 : 1, other: () => this.moo(pos) });
    } else if (kind === 'hens') this.play('hens-calm', at, 0.6, { gap: 3 });
    else if (kind === 'hen') {
      this.play('hen-squawk', at, 0.9, { gap: 0.12, rate: 0.92 + Math.random() * 0.2, other: () => this.cluck(pos) });
      this.play('hens-panic', at, 0.7, { gap: 5 });
    } else if (kind === 'rooster') this.play('rooster-crow', at, 1, { gap: 2, other: () => this.cluck(pos) });
    else if (kind === 'moto') this.beep(pos);
    else if (kind === 'iguana') this.play('iguana', at, 0.9, { gap: 0.5 });
    else if (kind === 'horse') this.play('horse-whinny', at, 0.95, { gap: 2, other: () => this.bray(pos) });
  }
  /** The hen on the roof has a view on every bump. */
  hen(pos, big = false) {
    if (big) this.play('hen-squawk', pos, 0.55, { gap: 3, delay: 0.25, rate: 1.05, other: () => this.cluck(pos) });
    else this.play('hen-bok', pos, 0.4, { gap: 4, delay: 0.15, rate: 0.95 + Math.random() * 0.15, other: () => this.cluck(pos, 0.3) });
  }
  cluck(pos, vol = 0.6) {
    const out = this._at(pos, vol);
    const t = this.ctx.currentTime;
    for (let i = 0; i < 3; i++) voice(this.ctx, out, t + i * 0.13, { size: 1.5, gain: 0.4, path: [[0, 620], [0.05, 900 + i * 90], [0.1, 560]], vowels: [[0, 'o'], [0.1, 'a']], rough: 0.6 });
  }
  moo(pos) {
    voice(this.ctx, this._at(pos, 0.8), this.ctx.currentTime, { size: 0.55, gain: 0.6, path: [[0, 105], [0.3, 160], [1.1, 150], [1.5, 95]], vowels: [[0, 'u'], [0.4, 'o'], [1.4, 'u']], vib: 6, rough: 0.6 });
  }

  /* ---------- hitting things ---------- */
  /** Each thing makes its own noise; the rattling truck is only the second layer. */
  bump({ v, pos, group, body }) {
    const what = body?.matter;
    const k = clamp(v / 7, 0.25, 1);
    if (group === GROUP.RAGDOLL) return this.boing(pos, 0.5); // people bounce, they do not clang
    if (what === 'animal' || what === 'moto') return; // they speak for themselves
    if (what === 'wood') this.play('hit-wood', pos, k, { gap: 0.2, rate: 0.9 + Math.random() * 0.2 });
    else if (what === 'tree' || what === 'pole') this.play('hit-tree', pos, k, { gap: 0.2, rate: 0.9 + Math.random() * 0.2 });
    else if (what === 'stone') this.play('hit-stone', pos, k, { gap: 0.2, rate: 0.85 + Math.random() * 0.25 });
    this.impact(what ? v * 0.6 : v, pos, group === GROUP.PROP);
    if (v > 3.5) this.hen(pos, true);
  }
  /** Something big and soft against the bumper. */
  whump(v, pos) {
    const t = this.ctx?.currentTime;
    if (!this._ok('whump', 0.3)) return;
    const out = this._at(pos, clamp(0.4 + v / 9, 0.5, 1.1));
    this._hit(out, t, { src: 'osc', freq: 190, to: 60, gain: 0.9, decay: 0.16 });
    this._hit(out, t, { type: 'bandpass', freq: 620, to: 180, q: 0.8, gain: 1.1, decay: 0.15 });
  }
  boing(pos, vol = 0.8) {
    if (!this._ok('boing', 0.25)) return;
    const t = this.ctx.currentTime;
    const out = this._at(pos, vol);
    this._hit(out, t, { type: 'bandpass', freq: 800, to: 300, q: 1, gain: 0.8, decay: 0.1 });
    this._spring(out, t, 0.32);
  }
  spring(pos) {
    this.play('spring', pos, 0.6, { gap: 1.4, rate: 0.9 + Math.random() * 0.2, other: () => this._spring(this._at(pos, 0.7), this.ctx.currentTime, 0.2) });
  }
  /** A dry plank giving up. */
  snapWood(v, pos, leaf) {
    if (!this._ok('fence', 0.06)) return;
    const t = this.ctx.currentTime;
    const out = this._at(pos, clamp(v / 7, 0.3, 0.9));
    if (leaf) return this._hit(out, t, { freq: 1500, to: 260, gain: 0.8, decay: 0.16 }); // wet and leafy
    this._hit(out, t, { freq: 3400, to: 700, gain: 0.9, decay: 0.06 });
    for (const [f, d, at] of [[310, 0.09, 0], [470, 0.06, 0.02], [260, 0.12, 0.07]]) this._hit(out, t + at, { src: 'osc', tone: 'triangle', freq: f * (0.9 + Math.random() * 0.2), gain: 0.5, decay: d });
  }

  clank(v, pos) {
    if (!this._ok('clank', 0.09)) return;
    const t = this.ctx.currentTime;
    const out = this._at(pos, clamp(v / 8, 0.12, 0.6));
    for (const [f, d] of [[740, 0.16], [1210, 0.12], [2030, 0.08]]) this._hit(out, t, { src: 'osc', tone: 'triangle', freq: f * (0.93 + Math.random() * 0.14), gain: 0.35, decay: d });
    this._hit(out, t, { freq: 2400, to: 500, gain: 0.5, decay: 0.07 });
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
    // the part of a landing a phone speaker can play: a slap on dirt, or a hollow plank
    this._hit(out, t, { type: 'bandpass', freq: wood ? 760 : 1250, to: wood ? 520 : 480, q: wood ? 4 : 0.9, gain: count > 3 ? 0.45 : 1, decay: wood ? 0.13 : 0.11 });
    if (head) this._hit(out, t, { src: 'osc', tone: 'triangle', freq: wood ? 900 : 720, to: 560, gain: 0.42, decay: 0.07 });
    if (count <= 3 && v > 3.4) {
      // cartoon spring on a proper landing
      this._spring(out, t, 0.22);
    }
  }
  _spring(out, t, vol) {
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
    g.gain.setValueAtTime(vol, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
    o.connect(g);
    for (const x of [o, l]) {
      x.start(t);
      x.stop(t + 0.45);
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

  /** `far` 1 = ours; less = somebody else's, deeper and down the road. */
  horn(far = 1) {
    if (!this._ok('horn', 0.25)) return;
    // two flat horns that have never agreed on a note
    const t = this.ctx.currentTime;
    for (const [dt, d] of [[0, 0.13], [0.19, 0.34]]) {
      for (const [f0, a0] of [[349, 0.24], [430, 0.2], [698, 0.05]]) {
        const f = f0 * (far < 1 ? 0.62 : 1);
        const a = a0 * far;
        const o = this.ctx.createOscillator();
        o.type = 'square';
        o.frequency.setValueAtTime(f * 0.93, t + dt);
        o.frequency.linearRampToValueAtTime(f, t + dt + 0.05);
        const lp = this._filter('lowpass', 2100, 2);
        const g = this._gain(0, this.bangs);
        g.gain.setValueAtTime(0, t + dt);
        g.gain.linearRampToValueAtTime(a * 0.8, t + dt + 0.012);
        g.gain.setValueAtTime(a * 0.8, t + dt + d - 0.03);
        g.gain.linearRampToValueAtTime(0, t + dt + d);
        o.connect(lp).connect(g);
        o.start(t + dt);
        o.stop(t + dt + d + 0.02);
      }
    }
    // somebody always answers
    if (far === 1 && Math.random() < 0.4 && this._ok('answer', 4)) {
      const r = Math.random();
      if (r < 0.5) this.play('hen-bok', null, 0.5, { delay: 0.75, rate: 1.1 });
      else this.play('dog', null, 0.45, { delay: 0.8 });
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
    this._hit(this.bangs, t, { freq: 900, to: 45, gain: 0.55, decay: 2.8 });
    this._hit(this.bangs, t + 0.25, { freq: 190, to: 38, gain: 0.7, decay: 3.4 });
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
    this.duck.gain.setTargetAtTime(0.2, t, 0.12);
    const seq = r.win
      ? [[74, 0.14], [74, 0.14], [74, 0.14], [78, 0.3], [74, 0.16], [78, 0.16], [81, 0.85]]
      : r.arrived
        ? [[69, 0.28], [66, 0.28], [67, 0.28], [62, 0.8]]
        : [[66, 0.42], [65, 0.42], [64, 0.42], [63, 1.2]];
    let at = t + 0.18;
    const out = this._gain(1.05, this.bangs);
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
    await this._song(direction, firstSong(direction));
  }
  async _song(direction, id) {
    let buf;
    try {
      buf = await (this.songs[id] = this.songs[id] || loadSong(this.ctx, id));
    } catch (e) {
      console.warn('No music:', e.message); // the drive goes on without the band
      delete this.songs[id];
      if (this.playing === direction) this.playing = null; // the next drive tries again
      return;
    }
    if (this.playing !== direction) return;
    // a decoded song takes some 60 MB, so a phone keeps only the one that is playing
    for (const k of Object.keys(this.songs)) if (k !== id) delete this.songs[k];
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
    // make room for whoever is talking
    const talk = on && t < this.talkEnd;
    set(this.under.gain, talk ? LEVEL.musicUnder : LEVEL.music, talk ? 0.05 : 0.3);
    set(this.truckBus.gain, talk ? LEVEL.loopsUnder : LEVEL.loops, talk ? 0.05 : 0.3);
    for (const o of this.live) if (!o.over) this._place(o);
    if (this.live.length) this.live = this.live.filter((o) => !o.over);
    if (on) this._happenings(round, tr);
    for (const [k, o] of this.tracks) {
      if (!o.seen || !on) {
        this._stop(o, 0.15);
        this.tracks.delete(k);
      }
      o.seen = false;
    }
    const E = this.engine;
    const hz = 26 + tr.rpm * 92;
    set(E.a.frequency, hz, 0.04);
    set(E.b.frequency, hz * 0.503, 0.04);
    set(E.lfo.frequency, hz * 0.25 + 3, 0.05);
    set(E.lfoG.gain, 0.42 - tr.rpm * 0.2);
    const load = Math.abs(tr.throttle);
    set(E.lp.frequency, 260 + tr.rpm * 850 + load * 420);
    // silent until somebody has turned the key
    set(E.out.gain, t > this.crank + 1.5 ? 0.17 + load * 0.13 + tr.rpm * 0.05 : 0);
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

  /** Noises that come from how the truck is being driven, and from whoever is nearby. */
  _happenings(round, tr) {
    const sp = tr.absSpeed;
    const at = tr.body.position;
    const deep = tr.surface === SURF.mudhole && tr.grounded;
    if (deep && !this.wasDeep && sp > 2) this.play('splash', at, clamp(sp / 9, 0.35, 1), { gap: 1.2, rate: 0.9 + Math.random() * 0.2 });
    this.wasDeep = deep;
    // brakes that were good once
    this.brakeT = tr.braking && sp > 4 ? (this.brakeT || 0) + 1 : 0;
    if (this.brakeT === 9) this.play('brake-squeal', at, 0.45, { gap: 3.5, rate: 0.9 + Math.random() * 0.2 });
    if (tr.speed < -0.8 && tr.throttle < 0) this.play('reverse-beep', at, 0.35, { gap: 1.5 });
    const gear = Math.min(2, Math.floor(sp / 6.2));
    if (gear !== this.gear && tr.throttle > 0.3 && Math.random() < 0.3) this.play('gear-grind', at, 0.4, { gap: 7 });
    this.gear = gear;
    const calm = clamp(1 - round.weather.rain * 1.6, 0, 1);
    if (calm > 0) this._track('birds', 'birds', null, 0.1 * calm);
    for (const it of round.obstacles.items) {
      if (!it.active || Math.abs(it.ahead ?? 99) > 60) continue;
      if (it.kind === 'moto' && it.mode === 'ride') this._track(it, 'moto-engine', it.body.position, 0.55, it.ahead > 0 ? 1.12 : 0.92);
      else if (it.kind === 'cart' && it.v > 0.3) this._track(it, 'hooves', it.body.position, 0.4, it.bolt > 0 ? 1.7 : 0.8);
      else if ((it.kind === 'donkey' || it.kind === 'cow') && it.mode === 'leave' && it.moving) this._track(it, 'hooves', it.body.position, 0.45, it.kind === 'cow' ? 0.75 : 1.35);
    }
  }
}
