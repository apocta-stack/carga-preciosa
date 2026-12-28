import * as CANNON from 'cannon-es';
import { CONFIG, GROUP } from './config.js';
import { Rng, Model, bridgePaint as paint, setFilter, lerp } from './util.js';

/**
 * Plank bridges. Every plank is its own rigid body hanging on a spring, tied to its neighbours,
 * so the deck sags and wobbles under each wheel.
 */
const f = new CANNON.Vec3();
const t = new CANNON.Vec3();
const right = new CANNON.Vec3();
const up = new CANNON.Vec3();
const hor = new CANNON.Vec3();

export class Bridges {
  constructor({ world, road, material, group, bus }) {
    this.world = world;
    this.bus = bus;
    this.list = [];
    const B = CONFIG.bridge;
    const rng = new Rng(road.seed + 41);
    for (const b of road.bridges) {
      const h = road.heading[b.s];
      const hx = Math.sin(h);
      const hz = Math.cos(h);
      const span = b.len + 1.6;
      const count = Math.round(span / B.PLANK_PITCH);
      const slope = Math.atan2(road.py[Math.round(b.s + 5)] - road.py[Math.round(b.s - 5)], 10);
      const planks = [];
      const missing = rng.int(4, count - 5);
      const yaw = h; // plank local z runs along the road
      const q = new CANNON.Quaternion().setFromEuler(-slope, yaw, 0, 'YXZ');
      for (let i = 0; i < count; i++) {
        if (i === missing) continue;
        const d = (i + 0.5) * B.PLANK_PITCH - span / 2;
        const p = road.pointAt(b.s + d, 0);
        const body = new CANNON.Body({ mass: B.PLANK_MASS, material });
        const hw = B.HALF_WIDTH;
        body.addShape(new CANNON.Box(new CANNON.Vec3(hw, 0.05, B.PLANK_PITCH / 2)));
        setFilter(body, GROUP.BRIDGE, GROUP.TRUCK | GROUP.RAGDOLL | GROUP.PROP | GROUP.DEBRIS);
        body.linearFactor.set(0, 1, 0);
        body.position.set(p.x, p.y + 0.0, p.z);
        body.quaternion.copy(q);
        body.angularDamping = 0.5;
        body.allowSleep = false;
        const I = B.PLANK_MASS * 0.6;
        body.inertia.set(I, I, I);
        body.invInertia.set(1 / I, 1 / I, 1 / I);
        body.updateInertiaWorld(true); // cannon-es skips this by itself when all three axes match
        const mm = new Model();
        const tone = rng.pick(['#a9743f', '#96653a', '#b98650', '#8a5c36']);
        mm.rbox(tone, (hw + rng.range(-0.08, 0.22)) * 2, 0.09, B.PLANK_PITCH * 0.86, 0.02, rng.range(-0.08, 0.08), 0, 0, 0, rng.range(-0.03, 0.03), 0);
        for (const s of [-1, 1]) mm.cyl('#4a4a4a', 0.02, 0.02, 0.02, s * hw * 0.8, 0.05, 0, 0, 0, 0, 6);
        const mesh = mm.mesh(paint);
        group.add(mesh);
        const edge = Math.abs(d) > b.len / 2 - 0.1; // resting on the bank
        planks.push({ body, mesh, y0: p.y, home: q.clone(), edge, i });
      }
      // stringers and posts
      const mm = new Model();
      for (const s of [-1, 1]) {
        mm.cyl('#7a5230', 0.11, 0.11, span + 0.6, s * 1.0, -0.22, 0, Math.PI / 2, 0, 0, 8);
        // a kerb of halved logs, no two alike
        for (let z = -span / 2 + 0.3; z < span / 2 - 0.4; ) {
          const l = Math.min(rng.range(1.7, 2.6), span / 2 - 0.2 - z);
          mm.cyl(rng.pick(['#c08a55', '#a9743f', '#8a5f38']), 0.1, 0.12, l - 0.12, s * (B.HALF_WIDTH - 0.06 + rng.range(-0.03, 0.03)), 0.14, z + l / 2, Math.PI / 2, 0, rng.range(-0.02, 0.02), 7);
          z += l;
        }
        // two flared ones on the bank show the way in
        for (const e of [-1, 1]) {
          const from = b.len / 2 + 0.2;
          const L = B.KERB_REACH * 0.6;
          const near = road.pointAt(b.s + e * from, s * (B.HALF_WIDTH + 0.04));
          const far = road.pointAt(b.s + e * (from + L), s * (B.HALF_WIDTH + L * B.KERB_FLARE));
          const nearY = road.heightAt(near.x, near.z);
          const farY = road.heightAt(far.x, far.z);
          const long = Math.hypot(far.x - near.x, farY - nearY, far.z - near.z);
          const w = new Model();
          w.cyl('#a9743f', 0.12, 0.15, long, 0, 0, 0, Math.PI / 2, 0, 0, 7);
          for (const end of [-1, 1]) w.cyl('#e8c890', 0.11, 0.11, 0.02, 0, 0, end * (long / 2 + 0.005), Math.PI / 2, 0, 0, 7);
          const log = w.mesh(paint);
          log.position.set((near.x + far.x) / 2, (nearY + farY) / 2 + 0.1, (near.z + far.z) / 2);
          log.rotation.set(-Math.asin((farY - nearY) / long), Math.atan2(far.x - near.x, far.z - near.z), 0, 'YXZ');
          group.add(log);
        }
        for (const e of [-1, 1]) {
          mm.cyl('#8a5f38', 0.07, 0.09, 1.7, s * (B.HALF_WIDTH + 0.2), 0.35, e * (span / 2 - 0.2), 0, 0, s * -0.06, 7);
          mm.box(e > 0 ? '#c0392b' : '#e8dfc8', 0.18, 0.18, 0.18, s * (B.HALF_WIDTH + 0.23), 1.15, e * (span / 2 - 0.2));
        }
      }
      const frame = mm.mesh(paint);
      const c = road.pointAt(b.s, 0);
      frame.position.set(c.x, c.y, c.z);
      frame.quaternion.set(q.x, q.y, q.z, q.w);
      group.add(frame);
      this.list.push({ b, planks, x: c.x, z: c.z, active: false, creak: 0, count, frame, hx, hz });
    }
  }

  preStep(dt, truckPos) {
    const B = CONFIG.bridge;
    for (const br of this.list) {
      const near = (br.x - truckPos.x) ** 2 + (br.z - truckPos.z) ** 2 < 34 * 34;
      if (near !== br.active) {
        br.active = near;
        for (const p of br.planks) near ? this.world.addBody(p.body) : this.world.removeBody(p.body);
      }
      if (!near) continue;
      let motion = 0;
      const pl = br.planks;
      for (let k = 0; k < pl.length; k++) {
        const p = pl[k];
        const b = p.body;
        const off = b.position.y - p.y0;
        const stiff = p.edge ? 3.2 : 1;
        const kk = B.BOUNCE_K * stiff;
        const c = 2 * Math.sqrt(kk * B.PLANK_MASS) * B.BOUNCE_DAMPING * (p.edge ? 3 : 1);
        let fy = -kk * off - c * b.velocity.y + B.PLANK_MASS * CONFIG.world.GRAVITY;
        for (const o of [pl[k - 1], pl[k + 1]]) {
          if (o && Math.abs(o.i - p.i) === 1) fy += B.NEIGHBOUR_K * (o.body.position.y - o.y0 - off);
        }
        // cap so a hard landing cannot blow the solver up
        b.applyForce(f.set(0, Math.max(-60000, Math.min(60000, fy)), 0));
        // keep the plank level with a soft torque
        b.quaternion.vmult(t.set(1, 0, 0), right);
        p.home.vmult(t.set(1, 0, 0), hor);
        right.cross(hor, f);
        b.quaternion.vmult(t.set(0, 1, 0), up);
        p.home.vmult(t.set(0, 1, 0), hor);
        up.cross(hor, t);
        const kt = B.TWIST_K;
        const ct = 2 * Math.sqrt(B.TWIST_K * B.PLANK_MASS * 0.6) * 0.16;
        b.torque.x += (f.x + t.x) * kt - b.angularVelocity.x * ct;
        b.torque.y += (f.y + t.y) * kt - b.angularVelocity.y * ct;
        b.torque.z += (f.z + t.z) * kt - b.angularVelocity.z * ct;
        motion = Math.max(motion, Math.abs(b.velocity.y));
      }
      br.motion = motion;
      br.creak -= dt;
      if (motion > 0.35 && br.creak <= 0) {
        br.creak = 0.16 + Math.random() * 0.22;
        this.bus.emit('creak', { v: motion });
      }
    }
  }

  render(alpha) {
    for (const br of this.list) {
      if (!br.active && br.drawn) continue;
      br.drawn = true;
      for (const p of br.planks) {
        const b = p.body;
        p.mesh.position.set(b.position.x, lerp(b.previousPosition.y, b.position.y, br.active ? alpha : 1), b.position.z);
        p.mesh.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      }
    }
  }
}
