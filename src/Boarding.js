import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BED } from './Truck.js';
import { STATE } from './Passengers.js';
import { BOARDING } from './script.js';
import { angDiff, damp } from './util.js';

/**
 * Before the engine takes the strain: a few people are still climbing on while the driver yells.
 * Touching the gas makes everybody climb twice as fast; the scene itself always plays.
 */
const v = new THREE.Vector3();
const q = new THREE.Quaternion();

export class Boarding {
  constructor(round, brief = false) {
    this.r = round;
    this.t = 0;
    this.active = true;
    this.hurried = false;
    const P = round.passengers;
    const B = CONFIG.boarding;
    const rng = round.rng;
    // one of each kind who has something to say, the nun first; a different few every time
    const talkers = rng.shuffle(P.list.filter((p, i, l) => BOARDING[p.type] && l.findIndex((o) => o.type === p.type) === i));
    this.people = talkers.sort((a, b) => (b.type === 'nun') - (a.type === 'nun')).slice(0, brief ? 1 : B.CLIMBERS);
    this.people.forEach((p, i) => {
      round.world.removeBody(p.body);
      p.state = STATE.BOARDING;
      const at = this._spot(i % 2 ? 1.1 : -0.9, BED.zBack + 1.6 + i * 1.0, new THREE.Vector3());
      p.run = { pos: at, yaw: this._yaw(), step: rng.range(0, 6), v: 0, calm: true, start: brief ? 0.15 : 1.7 + i * B.EVERY };
      p.standYaw = p.run.yaw;
    });
    const say = (l, t, pos, p) => ({ who: l[0], line: l.slice(1), t, pos, p });
    const cab = round.talk.cab;
    const head = (p) => () => (p.state === STATE.RIDING ? p.body.position : p.rig.parts.head.position);
    this.cues = [say(round.talk.pick('hurry', [BOARDING.call, ...BOARDING.hurry], 1), 0.35, cab)];
    this.people.forEach((p, i) => {
      // the second time in one evening somebody climbs on, they have something else to say
      const times = (x) => round.talk.heard.get(x[1]) || 0;
      const l = [BOARDING[p.type], ...(BOARDING.again[p.type] || [])].sort((x, y) => times(x) - times(y))[0];
      if (l && !brief && (i < 2 || p.type === 'nun')) this.cues.push(say(l, p.run.start + 0.9, head(p), p));
    });
    this.go = say(round.talk.pick('go', BOARDING.go, 1), 0, cab);
    if (brief) this.cues.length = 0;
    this.end = Math.max(...this.people.map((p) => p.run.start), 0) + (brief ? 1.9 : 2.6);
    this.cranked = false;
  }

  _spot(x, z, out) {
    const b = this.r.truck.body;
    out.set(x, 0, z).applyQuaternion(q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
    out.x += b.position.x;
    out.z += b.position.z;
    out.y = this.r.road.heightAt(out.x, out.z);
    return out;
  }
  _yaw() {
    const f = this.r.truck.fwd;
    return Math.atan2(f.x, f.z);
  }

  /** The player is on the gas already: everybody moves twice as fast, and only the best line stays. */
  hurry() {
    if (this.hurried) return;
    this.hurried = true;
    const first = this.cues.find((c) => c.who !== 'driver');
    this.cues = this.cues.filter((c) => c.done || c.who === 'driver' || c === first);
  }
  _climb(p) {
    const r = p.run;
    r.from = r.pos.clone();
    r.from.y += p.rig.dims.stand;
    r.climb = 0;
    this.r.bus.emit('climb', { p, pos: r.pos });
  }

  step(dt) {
    const { r } = this;
    const P = r.passengers;
    if (this.hurried) dt *= 1.9;
    this.t += dt;
    // an old engine needs a run-up
    if (!this.cranked && this.t > this.end - (this.hurried ? 3.6 : 2.4)) {
      this.cranked = true;
      r.bus.emit('crank', {});
    }
    for (const c of this.cues) {
      if (c.t > this.t || c.done) continue;
      // wait for whoever is talking, but not for ever
      c.done = r.talk.speak(c.who, c.line, { p: c.p, pos: c.pos });
      if (!c.done && this.t > c.t + 5) c.done = true;
    }
    let left = 0;
    for (const p of this.people) {
      if (p.state !== STATE.BOARDING) continue;
      left++;
      const g = p.run;
      if (g.climb >= 0) {
        g.climb += dt / CONFIG.boarding.CLIMB_TIME;
        if (g.climb < 1) continue;
        r.world.addBody(p.body);
        P._seat(p);
        p.state = STATE.RIDING;
        p.stability = 1;
        p.run = null;
        r.bus.emit('aboard', { p, pos: p.body.position });
        continue;
      }
      if (this.t < g.start) continue;
      this._spot(0, BED.zBack + 0.55, v);
      const dx = v.x - g.pos.x;
      const dz = v.z - g.pos.z;
      const d = Math.hypot(dx, dz);
      g.v = damp(g.v, CONFIG.boarding.WALK, 8, dt);
      const go = Math.min(d, g.v * dt);
      g.pos.x += (dx / (d || 1)) * go;
      g.pos.z += (dz / (d || 1)) * go;
      g.pos.y = r.road.heightAt(g.pos.x, g.pos.z);
      g.step += g.v * dt * 3;
      g.yaw += angDiff(d > 0.3 ? Math.atan2(dx, dz) : this._yaw(), g.yaw) * (1 - Math.exp(-9 * dt));
      if (d < 0.12) this._climb(p);
    }
    if (left) return;
    if (this.t < this.end) return;
    this.active = false;
    r.bus.emit('boarded', {});
    r.talk.speak(this.go.who, this.go.line, { pos: this.go.pos, force: true });
  }
}
