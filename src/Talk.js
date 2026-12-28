import { SURF, CONFIG } from './config.js';
import { STATE } from './Passengers.js';
import { TALKS, SOLO, ROAD, ABOUT_ADULTS, clipId } from './script.js';
import { CLIPS } from './voices.js';

/**
 * Who speaks, and when. One voice at a time, with real silences in between: the joke needs room.
 *   speak()  one line now (a yelp, a grumble, a nun)
 *   start()  a small conversation between people who are really on board, and the driver
 * Every line leaves as one 'say' event; the interface draws the bubble and the sound plays the voice.
 */
const RIDING = (p) => p.state === STATE.RIDING || p.state === STATE.SLIPPING || p.state === STATE.LEAVING;
const whereIs = (p) => (RIDING(p) && p.state !== STATE.LEAVING ? p.body.position : p.rig.parts.head.position);

/** How long the recording is, or a fair guess when there is none. */
export const spoken = (who, es) => CLIPS[clipId(who, es)]?.[2] ?? 0.6 + es.length * 0.062;
/** How long a bubble must stay up: slower than most people read both languages, and longer than the voice. */
export const shown = (es, en, secs) => Math.max(CONFIG.talk.READ_BASE + (es.length + en.length) * CONFIG.talk.READ_PER_LETTER, secs + CONFIG.talk.AFTER_VOICE);

/** What went wrong just now is worth interrupting a silence for: these happen once or twice a drive. */
const RARE = new Set(['moto', 'nunhit', 'donkeyhit', 'crash', 'air', 'tilt', 'recover', 'fast', 'downhill', 'horn', 'cheer', 'reverse', 'bridgefast']);

/** The same words are the same joke, wherever in the script they stand. */
const words = (talk) => talk.map((l) => l[1]).join(' / ');
/** What a driver still says with nobody in the back. */
const TO_NOBODY = new Set(['empty', 'recover', 'crash', 'moto', 'arrive', 'chase']);
const LATE = new Set(['¡Ya casi llegábamos!']);
const CHILD = new Set(['kid', 'kid2', 'mother']);

export class Talk {
  constructor(round) {
    this.r = round;
    this.heard = round.evening?.heard ?? new Map(); // how often each line was said tonight: the unheard ones go first
    this.rng = round.rng;
    this.queue = []; // the rest of the conversation that is going on
    this.wait = []; // single lines looking for a gap
    this.busy = 0; // seconds until the current voice is done
    this.quiet = 0; // no new conversation before this runs out
    this.next = 9;
    this.din = 0;
    this.used = new Set();
    this.lastLine = {};
    this.idle = 0;
    this.fastT = 0;
    this.tilted = false;
    this.wasBridge = false;
    this.wasHairpin = false;
    const cabP = { x: 0, y: 0, z: 0 };
    const t = round.truck;
    this.cab = () => {
      const b = t.body.position;
      cabP.x = b.x + t.fwd.x * 0.9 + t.up.x * 0.5;
      cabP.y = b.y + t.fwd.y * 0.9 + t.up.y * 0.5;
      cabP.z = b.z + t.fwd.z * 0.9 + t.up.z * 0.5;
      return cabP;
    };

    const b = round.bus;
    b.on('fall', ({ p }) => {
      if (CHILD.has(p.type)) {
        this.childT = 6;
        if (this.queue.some((l) => ABOUT_ADULTS.has(l.es))) this.queue.length = 0;
      }
      // several people can leave at once, but only one of them gets the microphone
      if (this.yelpT > 0 || (this.din > 0.62 && this.rng.chance(0.6))) return b.emit('cry', { p, kind: 'fall', pos: p.body.position });
      this.yelpT = 1.1;
      this.solo(p, 'yelp', { force: true, yell: true });
      this.start('fall', 2.6, 0.6);
    });
    b.on('wobble', ({ p }) => this.r.truck.absSpeed > CONFIG.talk.STILL && (this.solo(p, 'wobble', { chance: 0.4 }) || b.emit('cry', { p, kind: 'uy', pos: p.body.position })));
    b.on('gotup', ({ p }) => this.solo(p, 'grumble', { chance: 0.7, patience: 2.5, delay: 0.1 }));
    b.on('speak', ({ p, kind }) => this.solo(p, kind, { patience: kind === 'shout' ? 0 : 1.6 }));
    b.on('road', (o) => this.road(o));
    b.on('back', () => this.start('back', 1.6, 0.35));
    b.on('chase', () => this.start('chase', 1.2, 0.4));
    b.on('downpour', () => this.start('rain', 1.2, 1));
    b.on('land', ({ air }) => air > 0.45 && this.start('air', 0.4, 0.6));
    b.on('bottom', () => this.start('air', 0.5, 0.6));
    b.on('recover', () => this.start('recover', 0.8, 1));
    b.on('bus', () => this.start('bus', 1.4, 1));
    b.on('empty', () => this.start('empty', 0.5, 1, true));
    b.on('meet', ({ kind, delay = 0.2, chance = 0.75 }) => this.start(kind, delay, chance));
    b.on('impact', ({ dv }) => dv > 2.6 && this.start('crash', 0.5, 0.6));
    b.on('animal', ({ kind, how }) => kind === 'donkey' && (how === 'hit' || how === 'bump') && this.start('donkeyhit', 1.6, 0.7));
    b.on('bowled', ({ kind }) => kind === 'nun' && this.start('nunhit', 1.4, 1));
    b.on('motocrash', () => this.start('moto', 4.2, 0.7));
    // one honk is a warning, three are an opinion
    b.on('horn', () => {
      const H = CONFIG.horn;
      this.honks = (this.honks || []).filter((t) => round.truck.time - t < H.PATIENCE);
      this.honks.push(round.truck.time);
      if (this.honks.length < H.NUISANCE) return;
      this.honks = [];
      this.start('horn', 0.3, 1);
    });
    // three good moves in a row: even the back has to admit it
    b.on('style', ({ chain }) => chain === CONFIG.talk.CHEER && this.start('cheer', 0.7, 0.9));
    b.on('rockfall', () => this.start('rockfall', 0, 0.9));
    b.on('finish', (res) => res.arrived && this.start('arrive', 0.9, 1, true));
    this.yelpT = 0;
    this.childT = 0; // seconds during which nobody calls whoever fell unimportant
  }

  /* ---------- single lines ---------- */
  pick(key, list, at = 0) {
    let l = list.length > 1 ? list.filter((x) => x !== this.lastLine[key]) : list;
    const times = (x) => this.heard.get(x[at]) || 0;
    const least = Math.min(...l.map(times));
    l = l.filter((x) => times(x) === least);
    return (this.lastLine[key] = this.rng.pick(l));
  }
  /** Lines and whole conversations are remembered by their Spanish. */
  count(said) {
    this.heard.set(said, (this.heard.get(said) || 0) + 1);
  }
  /** Something a rider shouts on their own. */
  solo(p, kind, opts = {}) {
    if (opts.chance && !this.rng.chance(opts.chance)) return false;
    if (this.din > 0.62 && !opts.force) return false; // everybody has been shouting: leave a breath
    const lines = SOLO[p.type]?.[kind];
    if (!lines) return false;
    // "we were almost there" is only true near the end
    const fit = lines.filter((l) => !LATE.has(l[0]) || this.r.progress > 0.7);
    if (!fit.length) return false;
    const line = this.pick(p.type + kind, fit);
    return this.speak(p.type, line, { p, pos: () => whereIs(p), ...opts });
  }
  /** Someone met on the way. */
  road({ who, kind, pos, ...opts }) {
    const lines = ROAD[who]?.[kind];
    if (lines) this.speak(who, this.pick(who + kind, lines), { pos, ...opts });
  }
  /** Say one line. `force` cuts in on whoever is talking; `patience` waits that long for a gap. */
  speak(who, said, { p = null, pos, force = false, yell = false, patience = 0, delay = 0, loud = 1, side = false } = {}) {
    const [es, en] = said;
    if (side) {
      // a loudspeaker does not wait its turn, and nobody waits for a loudspeaker
      const secs = spoken(who, es);
      this.r.bus.emit('say', { who, p, es, en, secs, life: shown(es, en, secs), pos, yell, loud });
      return true;
    }
    if (force) {
      this.queue.length = 0;
      this.quiet = Math.max(this.quiet, 0);
    } else if (this.busy > 0 || delay > 0 || (this.queue.length && this.gap <= 0)) {
      if (!patience) return false;
      this.wait.push({ who, line: said, opts: { p, pos, yell, loud }, t: delay, left: patience + delay });
      return true;
    }
    this.count(es);
    const secs = spoken(who, es);
    this.busy = secs + CONFIG.talk.BETWEEN;
    this.r.bus.emit('say', { who, p, es, en, secs, life: shown(es, en, secs), pos, yell, loud, cut: force });
    return true;
  }

  /* ---------- conversations ---------- */
  /** Give the parts to people who are on board. A missing role means the talk cannot happen. */
  cast(talk) {
    const here = this.r.passengers.list.filter((p) => p.state === STATE.RIDING || p.state === STATE.LEAVING);
    if (!here.length && !TO_NOBODY.has(this.casting)) return null; // no speeches to an empty truck
    const out = [];
    const parts = {};
    for (const [who, es, en] of talk) {
      if (who === 'driver') {
        out.push({ who, es, en, p: null });
        continue;
      }
      if (!parts[who]) {
        const taken = Object.values(parts);
        const options = here.filter((p) => who.split('|').includes(p.type) && !taken.includes(p));
        if (!options.length) return null;
        parts[who] = this.rng.pick(options);
      }
      out.push({ who: parts[who].type, es, en, p: parts[who] });
    }
    return out;
  }

  start(kind, delay = 0, chance = 1, always = false) {
    const { r } = this;
    const rare = RARE.has(kind);
    if (!always && !rare && this.din > 0.62) return;
    if (!always && (!r.started || r.finished || (this.quiet > 0 && !rare))) return;
    if (this.queue.length || !this.rng.chance(chance)) return;
    const all = TALKS[kind];
    const fresh = all.filter((t) => !this.used.has(words(t)));
    let pool = this.rng.shuffle(fresh.length ? fresh : kind === 'calm' || rare ? [] : all.slice());
    if (kind === 'fall' && this.childT > 0) pool = pool.filter((t) => !t.some((l) => ABOUT_ADULTS.has(l[1])));
    // when it goes wrong, the nun has first refusal
    if (['crash', 'fast', 'tilt', 'air', 'mudhole', 'arrive'].includes(kind) && this.rng.chance(0.6)) pool.sort((a, b) => +b.some((l) => l[0] === 'nun') - +a.some((l) => l[0] === 'nun'));
    pool.sort((a, b) => (this.heard.get(words(a)) || 0) - (this.heard.get(words(b)) || 0));
    this.casting = kind;
    for (const talk of pool) {
      const lines = this.cast(talk);
      if (!lines) continue;
      this.used.add(words(talk));
      if (talk.length > 1) this.count(words(talk)); // a single line is counted when it is said
      this.queue = lines;
      this.about = kind;
      this.gap = delay;
      this.quiet = 99; // set properly when the last line has been said
      return;
    }
  }

  step(dt) {
    const { r } = this;
    this.busy -= dt;
    // how much of the last quarter of a minute has been talk
    this.din += ((this.busy > 0 ? 1 : 0) - this.din) * (dt / 14);
    this.quiet -= dt;
    this.yelpT -= dt;
    this.childT -= dt;
    for (const w of this.wait) {
      w.t -= dt;
      w.left -= dt;
      if (w.t <= 0 && this.busy <= 0) {
        w.left = -1;
        this.speak(w.who, w.line, { ...w.opts, force: false });
      }
    }
    if (this.wait.length) this.wait = this.wait.filter((w) => w.left > 0);

    // nobody left to run: the shout after them has missed its moment
    if (this.queue.length && this.about === 'chase' && !r.passengers.running.length) this.queue.length = 0;
    if (this.queue.length) {
      this.gap -= dt;
      if (this.gap <= 0 && this.busy <= 0) {
        this.about = ''; // once it has begun, it is told to the end
        const l = this.queue.shift();
        // whoever has left the truck has also left the conversation
        if (l.p && !RIDING(l.p)) this.queue.length = 0;
        else {
          const rest = this.queue;
          this.queue = [];
          this.speak(l.who, [l.es, l.en], { p: l.p, pos: l.p ? () => (RIDING(l.p) ? whereIs(l.p) : null) : this.cab });
          this.queue = rest;
        }
        if (!this.queue.length) {
          this.quiet = Math.max(0, this.busy) + CONFIG.talk.QUIET;
          this.next = this.rng.range(CONFIG.talk.SMALL_TALK_MIN, CONFIG.talk.SMALL_TALK_MAX);
        }
      }
    } else if (this.quiet > 20) this.quiet = CONFIG.talk.QUIET; // the talk was cut off
    if (!r.started || r.finished) return;

    const { truck: t, road, dir } = r;
    const near = !!road.bridgeAt(r.s + dir * 8, 1);
    if (near && !this.wasBridge) t.absSpeed > CONFIG.talk.BRIDGE_FAST ? this.start('bridgefast', 0, 0.9) : this.start('bridge', 0, 0.7);
    this.wasBridge = near;
    const i = Math.max(0, Math.min(road.n - 1, Math.round(r.s + dir * 13)));
    const bend = road.kind[i] === 'h';
    if (bend && !this.wasHairpin && t.absSpeed > 5) this.start('hairpin', 0, 0.45);
    this.wasHairpin = bend;
    if (t.surface === SURF.mudhole && this.last !== SURF.mudhole) this.start('mudhole', 0.6, 0.6);
    this.last = t.surface;
    if (t.up.y < 0.84) this.tilted = true;
    else if (this.tilted && t.up.y > 0.95) {
      this.tilted = false;
      this.start('tilt', 0.4);
    }
    this.fastT = t.absSpeed > CONFIG.talk.FAST ? this.fastT + dt : 0;
    if (this.fastT > 1.2) {
      this.fastT = -9;
      this.start(r.dir < 0 && this.rng.chance(0.5) ? 'downhill' : 'fast', 0, 0.8);
    }
    this.backT = t.speed < -1.2 ? (this.backT || 0) + dt : Math.min(0, this.backT || 0);
    if (this.backT > 1.3) {
      this.backT = -25;
      this.start('reverse');
    }
    // from fast to nothing: somebody has an opinion about that
    this.top = Math.max(t.absSpeed, (this.top || 0) - dt * CONFIG.talk.BRAKE);
    if (this.top - t.absSpeed > 4.5 && t.braking && r.style.t - r.style.hit.t > 2) {
      this.top = 0;
      this.start('brake', 0.7, 0.55);
    }
    this.waitT = t.absSpeed < 1 && r.passengers.running.length ? (this.waitT || 0) + dt : 0;
    if (this.waitT > 2.2) {
      this.waitT = -30;
      this.start('waiting', 0, 0.8);
    }
    this.idle = t.absSpeed < 0.4 ? this.idle + dt : 0;
    if (this.idle > 6) {
      this.idle = -14;
      this.start('idle');
    }
    if (!this.left && r.time > 1.5) {
      this.left = true;
      this.start('leave', 0, 0.85);
    }
    // small talk only when nobody is busy surviving
    this.next -= dt;
    if (this.next < 0 && r.passengers.stress < 0.45) this.start('calm');
  }
}
