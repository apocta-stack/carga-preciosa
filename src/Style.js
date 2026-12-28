import { CONFIG } from './config.js';
import { clamp } from './util.js';

/**
 * Watches the driving. Good moves earn applause, each worth more than the last until somebody falls out;
 * and every fall gets its reason, so the next drive can be better.
 */
const HALF = { x: 0.98, z: 2.6 };
const SIZE = { donkey: 0.55, cow: 0.6, moto: 0.45, cart: 1, bananas: 1.25, boulder: 0.6, log: 0.3, nun: 0.3, pedestrian: 0.3, cowman: 0.3 };
export const MOVES = {
  close: ['¡Uy, casi!', 'Close!'],
  bridge: ['¡Puente limpio!', 'Clean bridge!'],
  bend: ['¡Qué curva!', 'Lovely bend!'],
  jump: ['¡Volamos!', 'Everybody landed!'],
  scoop: ['¡Al vuelo!', 'Rolling pick-up!'],
  shortcut: ['¡Atajo!', 'Shortcut!'],
};

export class Style {
  constructor(round) {
    this.r = round;
    this.points = 0;
    this.chain = 0;
    this.best = 0; // longest chain
    this.near = new Map();
    this.hit = { t: -9 };
    this.landed = { t: -9 };
    this.fell = -9;
    this.t = 0;
    this.pending = [];
    const { bus } = round;
    bus.on('impact', (e) => e.dv > 0.8 && (this.hit = { t: this.t, dv: e.dv, what: e.body?.matter || (e.group ? 'thing' : '') }));
    bus.on('land', ({ air }) => {
      if (air < 0.2) return;
      this.landed = { t: this.t };
      if (air > CONFIG.style.AIR) this.pending.push({ at: this.t + 1.6, from: this.t, kind: 'jump' });
    });
    bus.on('slip', ({ p }) => (p.cause = this.cause()));
    bus.on('fall', ({ p }) => {
      p.cause ||= this.cause();
      this.fell = this.t;
      if (this.chain > 1) bus.emit('chainbreak', { chain: this.chain });
      this.chain = 0;
    });
    // once per person: nobody gets applause for losing the same uncle again and again
    bus.on('back', ({ p }) => {
      if (round.truck.absSpeed < CONFIG.style.SCOOP_SPEED || p.scooped) return;
      p.scooped = true;
      this.award('scoop');
    });
    bus.on('shortcut', () => this.award('shortcut'));
    bus.on('recover', () => {
      this.bridge = this.bend = null;
      this.pending = [];
      this.near.clear();
      this.quietT = this.t + 1;
    });
  }

  /** Why somebody is losing their feet right now, in a few plain words. */
  cause() {
    const { truck, road, s } = this.r;
    const kmh = Math.round(truck.absSpeed * 3.6);
    if (truck.up.y < 0.5) return road.bridgeAt(s, 4) ? 'Off the bridge' : 'Rolled over';
    if (this.t - this.hit.t < 1.5) return { tree: 'Hit a tree', house: 'Hit a wall', stone: 'Hit a rock', animal: 'Hit an animal', moto: 'Hit a motorbike', wood: 'Hit a log' }[this.hit.what] || 'Hit something';
    if (this.t - this.landed.t < 1.2) return `Jumped at ${Math.max(kmh, Math.round((this.fast || 0) * 3.6))} km/h`;
    const { side = 0, along = 0, jolt = 0 } = this.felt || {};
    if (jolt > 1 && jolt > side * 2.2) return `Bumps at ${kmh} km/h`;
    if (along > side && along > 0.4) return truck.braking ? 'Braked too hard' : 'Shook the truck';
    return `Bend at ${kmh} km/h`;
  }

  award(kind) {
    const S = CONFIG.style;
    if (this.r.finished || this.t < (this.quietT || 0)) return;
    this.chain = Math.min(S.CHAIN, this.chain + 1);
    this.best = Math.max(this.best, this.chain);
    const n = S[kind.toUpperCase()] * this.chain;
    this.points += n;
    this.r.bus.emit('style', { kind, n, chain: this.chain, total: this.points });
  }

  step(dt) {
    const { r } = this;
    const { truck, road } = r;
    const S = CONFIG.style;
    this.t += dt;
    const sp = truck.absSpeed;
    this.fast = Math.max(sp, (this.fast || 0) - dt * 6);
    // what the people in the back feel, as a slow average of the worst of it
    const one = r.passengers.list.find((p) => p.prevV);
    if (one) {
      const k = Math.exp(-dt / 0.5);
      const f = (this.felt ||= { side: 0, along: 0, jolt: 0 });
      f.side = Math.max(f.side * k, Math.abs(one.lean[0]));
      f.along = Math.max(f.along * k, Math.abs(one.lean[1]));
      f.jolt = Math.max(f.jolt * k, one.jolt || 0);
    }
    if (r.finished || !r.started || r.boarding?.active) return;

    for (let i = this.pending.length - 1; i >= 0; i--) {
      const q = this.pending[i];
      if (this.t < q.at) continue;
      this.pending.splice(i, 1);
      if (this.fell < q.from && this.hit.t < q.from && truck.up.y > 0.7) this.award(q.kind);
    }

    // a whole bridge without losing anybody
    const b = road.bridgeAt(r.s, 1);
    if (b && !this.bridge && !(this.crossed ||= new Set()).has(b)) this.bridge = { b, from: this.t, side: Math.sign(r.s - b.s) };
    if (!b && this.bridge) {
      const q = this.bridge;
      this.bridge = null;
      if (Math.sign(r.s - q.b.s) !== q.side) {
        this.crossed.add(q.b);
        if (this.fell < q.from && r.passengers.aboard > 0) this.award('bridge');
      }
    }

    // a tight bend taken with some speed and everybody still standing
    const hp = Math.abs(road.curv[clamp(Math.round(r.s), 0, road.n - 1)]);
    if (hp > S.BEND_CURVE && r.onRoad) {
      this.bend ||= { from: this.t, min: sp, s: r.s };
      this.bend.min = Math.min(this.bend.min, sp);
      this.bend.out = 0;
    } else if (this.bend && (this.bend.out = (this.bend.out || 0) + dt) > 0.7) {
      const q = this.bend;
      this.bend = null;
      if (Math.abs(r.s - q.s) > S.BEND_LONG && q.min > S.BEND_SPEED && this.fell < q.from && this.hit.t < q.from && r.passengers.aboard > 0) this.award('bend');
    }

    // things that were nearly hit
    const p = truck.body.position;
    const f = truck.fwd;
    const R = truck.right;
    for (const o of r.obstacles.items) {
      const size = SIZE[o.kind];
      if (!size) continue;
      const c = o.body?.position && !(o.body.position.y < -400) ? o.body.position : o.pos || o;
      if (!c?.x) continue; // not on the road yet
      const dx = c.x - p.x;
      const dz = c.z - p.z;
      if (dx * dx + dz * dz > 49) {
        const n = this.near.get(o);
        if (n && !n.done) {
          n.done = true;
          if (n.gap < S.GAP && n.v > S.CLOSE_SPEED && this.hit.t < n.t - 1 && this.fell < n.t - 1 && !n.touched) this.award('close');
          this.near.set(o, { done: true, away: this.t });
        }
        continue;
      }
      const x = Math.abs(dx * R.x + dz * R.z) - HALF.x - size;
      const z = Math.abs(dx * f.x + dz * f.z) - HALF.z - size;
      const gap = x > 0 && z > 0 ? Math.hypot(x, z) : Math.max(x, z);
      const n = this.near.get(o);
      if (n?.done && this.t - n.away < 8) continue;
      if (!n || n.done) this.near.set(o, { gap, v: sp, t: this.t });
      else if (gap < n.gap) Object.assign(n, { gap, v: Math.max(sp, 0), t: this.t });
      if (this.t - this.hit.t < 0.3) this.near.get(o).touched = true;
    }
  }
}
export const cheer = (chain) => clamp(0.35 + chain * 0.13, 0, 1);
