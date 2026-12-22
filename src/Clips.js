import { CLIPS } from './voices.js';

/**
 * The recordings: people talking and the animals and bangs that are hard to fake. They all sit in
 * one file, cut up by the index in voices.js, and are decoded only when somebody needs them.
 */
const KEEP = 48; // decoded voices held in memory; effects stay for good

// starts with the page, so the driver's first shout is ready when the first drive is
const pack = typeof window === 'undefined' ? null : fetch(window.VOICES || `${import.meta.env.BASE_URL}voices.mp3`).then((r) => {
  if (!r.ok) throw new Error(String(r.status));
  return r.arrayBuffer();
});
pack?.catch(() => {}); // reported where it is used

export class Clips {
  constructor(ctx) {
    this.ctx = ctx;
    this.done = new Map();
    this.asked = new Map();
    this.ready = this._load();
  }
  async _load() {
    try {
      this.pack = await pack;
      for (const id in CLIPS) if (id.startsWith('sfx-')) this.want(id);
    } catch (e) {
      console.warn('No recorded voices:', e.message); // the synthesised ones take over
    }
  }
  has(id) {
    return !!this.pack && !!CLIPS[id];
  }
  /** Decode a clip; resolves to its buffer, or null when it cannot be had. */
  want(id) {
    const b = this.done.get(id);
    if (b) {
      this.done.delete(id); // most recently used goes to the back
      this.done.set(id, b);
      return Promise.resolve(b);
    }
    if (!this.has(id)) return Promise.resolve(null);
    if (!this.asked.has(id)) {
      const [at, n] = CLIPS[id];
      this.asked.set(id, this.ctx.decodeAudioData(this.pack.slice(at, at + n)).then((buf) => {
        this.done.set(id, buf);
        this._trim();
        return buf;
      }, () => null).finally(() => this.asked.delete(id)));
    }
    return this.asked.get(id);
  }
  _trim() {
    let n = 0;
    for (const k of this.done.keys()) if (!k.startsWith('sfx-')) n++;
    for (const k of this.done.keys()) {
      if (n <= KEEP) return;
      if (k.startsWith('sfx-')) continue;
      this.done.delete(k);
      n--;
    }
  }
}
