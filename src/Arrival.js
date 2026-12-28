import * as THREE from 'three';
import { CONFIG } from './config.js';
import { BED } from './Truck.js';
import { STATE } from './Passengers.js';
import { angDiff, damp } from './util.js';

/** The end of the line: the truck stops in the square, and everybody who made it climbs down and waves (or does not). */
const v = new THREE.Vector3();
const q = new THREE.Quaternion();

export class Arrival {
  constructor(round) {
    this.r = round;
    this.t = 0;
    this.still = 0;
    this.happy = round.result.win;
    // whoever stands nearest the tailgate goes first
    this.people = round.passengers.list.filter((p) => p.state === STATE.RIDING).sort((a, b) => b.home.z - a.home.z);
    this.off = 0;
  }

  _spot(x, z, out) {
    const b = this.r.truck.body;
    out.set(x, 0, z).applyQuaternion(q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
    out.x += b.position.x;
    out.z += b.position.z;
    out.y = this.r.road.heightAt(out.x, out.z);
    return out;
  }

  step(dt) {
    const { r } = this;
    const A = CONFIG.arrival;
    this.t += dt;
    this.still = r.truck.absSpeed < A.SPEED ? this.still + dt : 0;
    if (!this.stopped && this.still > A.PAUSE) {
      this.stopped = true;
      this.next = 0;
    }
    if (!this.stopped) return;
    this.next -= dt;
    if (this.next <= 0 && this.off < this.people.length) {
      const p = this.people[this.off];
      this.next = A.EVERY;
      if (p.state === STATE.RIDING) this._leave(p, this.off);
      this.off++;
    }
    for (const p of this.people) if (p.state === STATE.LEAVING) this._walk(p, dt);
  }

  _leave(p, i) {
    this.r.world.removeBody(p.body);
    p.state = STATE.LEAVING;
    const at = this._spot(i % 2 ? 0.35 : -0.35, BED.zBack + 0.95, new THREE.Vector3());
    const row = i >> 1;
    const to = this._spot((i % 2 ? 1 : -1) * (1.5 + row * 0.5), BED.zBack + 1 + row * 0.35 - (i % 4 > 1 ? 0.7 : 0), new THREE.Vector3());
    const from = at.clone();
    from.y += p.rig.dims.stand;
    const f = this.r.truck.fwd;
    // towards whoever is watching: the camera stands behind the truck
    p.run = { pos: at, to, from, climb: 1, yaw: Math.atan2(f.x, f.z), front: Math.atan2(-f.x, -f.z) + this.r.dir * 0.4, step: i * 1.7, v: 0, calm: true };
    this.r.bus.emit('climb', { p, pos: at });
  }

  _walk(p, dt) {
    const g = p.run;
    const A = CONFIG.arrival;
    if (g.climb >= 0) {
      g.climb -= dt / A.CLIMB_TIME;
      if (g.climb <= 0) {
        g.climb = undefined;
        g.pos.copy(g.from).y -= p.rig.dims.stand;
      }
      return;
    }
    const dx = g.to.x - g.pos.x;
    const dz = g.to.z - g.pos.z;
    const d = Math.hypot(dx, dz);
    const there = d < 0.12;
    g.v = damp(g.v, there ? 0 : A.WALK, 8, dt);
    if (!there) {
      const go = Math.min(d, g.v * dt);
      g.pos.x += (dx / d) * go;
      g.pos.z += (dz / d) * go;
    }
    g.pos.y = this.r.road.heightAt(g.pos.x, g.pos.z);
    g.step += g.v * dt * 3;
    g.yaw += angDiff(there ? g.front : Math.atan2(dx, dz), g.yaw) * (1 - Math.exp(-7 * dt));
    if (there && this.happy) g.wave = Math.min(1, (g.wave || 0) + dt * 3);
  }
}
