import * as THREE from 'three';
import { CONFIG } from './config.js';
import { angDiff, clamp, damp, lerp } from './util.js';
import { BED } from './Truck.js';
import { newPose, poseRig } from './Characters.js';

/**
 * Whoever falls off gets up, complains, and runs after the truck. Drive slowly enough and they climb
 * back in. Runners are simple walkers on the hillside, not rigid bodies: they always reach the road.
 */
const UP = new THREE.Vector3(0, 1, 0);
const q = new THREE.Quaternion();
const v = new THREE.Vector3();

export class Chase {
  constructor(passengers) {
    this.P = passengers;
    this.shoutT = 0;
    // a horn means "come on!": whoever is running finds new strength
    passengers.bus.on('horn', () => {
      const H = CONFIG.horn;
      for (const p of passengers.running) {
        p.run.sprint = H.RUNNERS;
        if (!p.run.cheered) p.run.wind += H.SECOND_WIND;
        p.run.cheered = true;
      }
    });
  }

  say(p, kind) {
    this.P.bus.emit('speak', { p, kind });
  }

  /** Where runners head for: just behind the tailgate. */
  tail(out) {
    const b = this.P.truck.body;
    out.set(0, 0, BED.zBack + 0.75).applyQuaternion(q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
    return out.set(out.x + b.position.x, out.y + b.position.y, out.z + b.position.z);
  }

  /** What a runner makes for: the planks of a bridge, not the river under them. */
  floor(x, z) {
    if (this.below) return this.P.groundAt(x, z); // the truck lies under the bridge: down they go
    return this.P.deckAt(x, z) ?? this.P.groundAt(x, z);
  }

  begin(p) {
    const C = CONFIG.chase;
    const type = CONFIG.chase.SPEED[p.type] ?? 5.2;
    p.run = { pos: p.standPos.clone(), yaw: p.standYaw, t: 0, wind: this.P.rng.range(C.STAMINA_MIN, C.STAMINA_MAX), speed: type, v: 0, step: this.P.rng.range(0, 6), shout: this.P.rng.range(0, 0.8) };
    p.run.pos.y -= p.rig.dims.stand;
  }

  /** Returns 'climb', 'quit' or nothing. */
  run(p, dt) {
    const C = CONFIG.chase;
    const C2 = CONFIG.horn;
    const r = p.run;
    const { truck } = this.P;
    this.tail(v);
    this.below = v.y < (this.P.deckAt(v.x, v.z) ?? -99) - 1.2;
    const dx = v.x - r.pos.x;
    const dz = v.z - r.pos.z;
    const d = Math.hypot(dx, dz);
    r.d = d;
    r.t += truck.absSpeed < C.BOARD_SPEED ? dt * C.REST_WIND : dt;
    const h0 = this.floor(r.pos.x, r.pos.z);
    const ux = dx / (d || 1);
    const uz = dz / (d || 1);
    const grade = this.floor(r.pos.x + ux * 0.6, r.pos.z + uz * 0.6) - h0;
    // the further behind, the harder they try
    r.sprint = Math.max(0, (r.sprint || 0) - dt);
    const want = d < 0.7 ? truck.absSpeed : r.speed * (r.sprint > 0 ? C2.SPRINT : 1) * (d > 16 ? 1.35 : 1) * clamp(1.05 - Math.max(0, grade) * 0.8, 0.45, 1.05);
    r.v = damp(r.v, want, 5, dt);
    // out of the river first, hand over hand up the side of the bridge; then along it
    const go = h0 - r.pos.y > 0.8 ? 0 : Math.min(d, r.v * dt);
    r.pos.x += ux * go;
    r.pos.z += uz * go;
    if (d > 1.4) this.P._hopAside(r.pos, dt);
    r.pos.y = Math.min(damp(r.pos.y, this.floor(r.pos.x, r.pos.z), 22, dt), r.pos.y + C.SCRAMBLE * dt);
    if (d > 0.4) r.yaw += angDiff(Math.atan2(dx, dz), r.yaw) * (1 - Math.exp(-10 * dt));
    r.step += r.v * dt * 2.6;
    r.shout -= dt;
    this.shoutT -= dt;
    if (r.shout < 0 && this.shoutT < 0 && d < 34) {
      r.shout = this.P.rng.range(4, 7);
      this.shoutT = 1.8;
      this.say(p, 'shout');
    }
    if (d < C.REACH && Math.abs(v.y - r.pos.y) < 2.2 && truck.absSpeed < C.BOARD_SPEED && truck.up.y > C.UPRIGHT) {
      r.from = r.pos.clone();
      r.from.y += p.rig.dims.stand;
      r.climb = 0;
      return 'climb';
    }
    if (r.t > r.wind || d > C.GIVE_UP_DISTANCE) {
      p.standPos.set(r.pos.x, this.floor(r.pos.x, r.pos.z), r.pos.z); // never halfway up a bridge
      p.standPos.y += p.rig.dims.stand;
      p.standYaw = r.yaw;
      if (d < 40) this.say(p, 'quit');
      return 'quit';
    }
    return null;
  }

  /** Parting words. */
  quit(p) {
    if (this.P.truck.body.position.distanceTo(p.standPos) < 45) this.say(p, 'quit');
  }

  /** Over the tailgate, elbows first. Returns true once they are in. */
  climb(p, dt) {
    p.run.climb += dt / CONFIG.chase.CLIMB_TIME;
    return p.run.climb >= 1;
  }
  back(p) {
    this.say(p, 'back');
  }

  pose(p, time) {
    const r = p.run;
    const o = newPose();
    const w = Math.sin(r.step);
    if (r.climb >= 0) {
      const k = clamp(r.climb, 0, 1);
      const b = this.P.truck.body;
      v.set(p.home.x, p.home.y + p.rig.dims.stand, p.home.z).applyQuaternion(q.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w));
      v.set(v.x + b.position.x, v.y + b.position.y, v.z + b.position.z);
      v.lerpVectors(r.from, v, k);
      v.y += Math.sin(k * Math.PI) * 0.75;
      o.torso[0] = 1.1 * Math.sin(k * Math.PI);
      o.shL[0] = o.shR[0] = -2.4 + k * 1.8;
      o.hipL[0] = -1.2 * Math.sin(k * Math.PI);
      o.knL[0] = 1.5 * Math.sin(k * Math.PI);
    } else {
      v.copy(r.pos);
      v.y += p.rig.dims.stand;
      const amp = clamp(r.v / 4, 0.15, 1);
      o.hipL[0] = -0.25 + w * 0.95 * amp;
      o.hipR[0] = -0.25 - w * 0.95 * amp;
      o.knL[0] = 0.35 + Math.max(0, w) * 1.2 * amp;
      o.knR[0] = 0.35 + Math.max(0, -w) * 1.2 * amp;
      o.torso[0] = 0.2 + amp * 0.12;
      o.neck[0] = -0.25;
      // one arm pumps, the other flags the truck down
      o.shL[0] = -w * 1.1 * amp;
      o.elL[0] = -1.3;
      o.shR[0] = -2.7 + Math.sin(time * 14 + p.phase) * 0.35;
      o.shR[2] = -0.25;
      o.elR[0] = -0.4;
      if (r.calm) {
        o.torso[0] = 0.06;
        o.neck[0] = 0;
        o.shR[0] = w * 0.8 * amp;
        o.shR[2] = -0.12;
        o.elL[0] = o.elR[0] = -0.35;
      }
      if (r.wave > 0) {
        // both arms up: they made it, and they can hardly believe it
        const up = Math.sin(time * 9 + p.phase) * 0.3;
        o.shL[0] = lerp(o.shL[0], -2.7 + up, r.wave);
        o.shR[0] = lerp(o.shR[0], -2.7 - up, r.wave);
        o.shL[2] = lerp(0, 0.35, r.wave);
        o.shR[2] = lerp(o.shR[2], -0.35, r.wave);
        o.elL[0] = o.elR[0] = lerp(-0.35, -0.25, r.wave);
        o.hipL[0] = o.hipR[0] = -0.12;
        o.knL[0] = o.knR[0] = 0.24;
      }
      if (p.type === 'mother') {
        o.shL[0] = o.shR[0] = -0.75;
        o.elL[0] = o.elR[0] = -1.35;
      }
      o.drop = r.wave > 0 ? -Math.abs(Math.sin(time * (p.rig.dims.sc < 0.85 ? 7 : 5) + p.phase)) * (p.rig.dims.sc < 0.85 ? 0.2 : 0.07) * r.wave : -Math.abs(Math.cos(r.step)) * 0.07 * amp;
    }
    q.setFromAxisAngle(UP, r.yaw);
    poseRig(p.rig, v, q, o);
  }
}
