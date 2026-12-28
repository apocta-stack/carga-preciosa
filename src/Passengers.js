import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG, GROUP } from './config.js';
import { angDiff, clamp, damp, lerp, setFilter } from './util.js';
import { BED } from './Truck.js';
import { Chase } from './Chase.js';
import { CAST, PARTS, buildCharacter, newPose, poseRig, NAMESAKES } from './Characters.js';

/**
 * RIDING    one rigid body standing on the bed, feet held by a breakable grip, upright by balance
 * SLIPPING  grip gone: they skid around the bed with their arms up, and either catch themselves or...
 * RAGDOLL   ...leave the truck: ten rigid bodies, cone joints, flailing arms
 * GETUP     dust off, stand up, shake a fist at the driver. Nobody is ever hurt.
 * BOARDING  climbing on before the truck leaves (Boarding.js)
 * RUNNING   chase the truck; CLIMBING over the tailgate if it goes slowly enough (Chase.js)
 */
const BULKY = new Set(['cow', 'donkey', 'cart', 'bananas']);
export const STATE = { RIDING: 'riding', SLIPPING: 'slipping', RAGDOLL: 'ragdoll', GETUP: 'getup', STANDING: 'standing', RUNNING: 'running', CLIMBING: 'climbing', BOARDING: 'boarding', LEAVING: 'leaving' };

const V = CANNON.Vec3;
const a1 = new V();
const a2 = new V();
const a3 = new V();
const a4 = new V();
const relV = new V();
const tq = new CANNON.Quaternion();
const cq = new CANNON.Quaternion();
const iq = new CANNON.Quaternion();
const T1 = new THREE.Vector3();
const T2 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const Q2 = new THREE.Quaternion();
const E1 = new THREE.Euler();

/* ------------------------------------------------------------------ ragdoll */
export class Ragdoll {
  constructor({ world, material, rig, velocity, spin, rng, mask, launch = 1 }) {
    this.world = world;
    this.rig = rig;
    this.rng = rng;
    this.time = 0;
    this.still = 0;
    this.bodies = {};
    this.constraints = [];
    const R = CONFIG.ragdoll;
    const d = rig.dims;
    const m = rig.def.mass;
    const share = { torso: 0.46, head: 0.1, armUL: 0.045, armLL: 0.04, armUR: 0.045, armLR: 0.04, legUL: 0.08, legLL: 0.06, legUR: 0.08, legLR: 0.05 };
    const make = (name, spheres) => {
      const part = rig.parts[name];
      const b = new CANNON.Body({ mass: Math.max(0.6, m * share[name]), material });
      for (const [r, x, y, z] of spheres) b.addShape(new CANNON.Sphere(r), new V(x, y, z));
      setFilter(b, GROUP.RAGDOLL, mask ?? GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE | GROUP.TRUCK);
      b.position.set(part.position.x, part.position.y, part.position.z);
      b.quaternion.set(part.quaternion.x, part.quaternion.y, part.quaternion.z, part.quaternion.w);
      b.previousPosition.copy(b.position);
      b.previousQuaternion.copy(b.quaternion);
      b.linearDamping = R.LINEAR_DAMPING;
      b.angularDamping = R.ANGULAR_DAMPING;
      b.allowSleep = false;
      b.velocity.copy(velocity);
      if (spin) b.angularVelocity.copy(spin);
      world.addBody(b);
      this.bodies[name] = b;
      return b;
    };
    const s = d.sc;
    make('torso', [
      [0.19 * s, 0, 0.1 * s, 0],
      [0.18 * s, 0, -0.16 * s, 0],
    ]);
    make('head', [[d.headR * 0.95, 0, d.headR * 0.92, 0]]);
    for (const side of ['L', 'R']) {
      make('armU' + side, [[0.065 * s, 0, 0, 0]]);
      make('armL' + side, [[0.07 * s, 0, -d.arm * 0.45, 0]]);
      make('legU' + side, [[0.08 * s, 0, 0, 0]]);
      make('legL' + side, [
        [0.07 * s, 0, 0, 0],
        [0.075 * s, 0, -d.leg * 0.45, 0.02],
      ]);
    }
    const joint = (A, B, pa, pb, axA, axB, angle) => {
      const a = new V(...axA);
      const b = new V(...axB);
      a.normalize();
      b.normalize();
      const c = new CANNON.ConeTwistConstraint(this.bodies[A], this.bodies[B], {
        pivotA: new V(...pa),
        pivotB: new V(...pb),
        axisA: a,
        axisB: b,
        angle,
        twistAngle: 3,
        collideConnected: false,
      });
      c.equations = c.equations.filter((e) => e !== c.twistEquation); // twist limits only add jitter
      world.addConstraint(c);
      this.constraints.push(c);
    };
    joint('torso', 'head', [0, d.neckY, 0], [0, 0, 0], [0, 1, 0], [0, 1, 0], 0.75);
    for (const [side, sx] of [
      ['L', 1],
      ['R', -1],
    ]) {
      joint('torso', 'armU' + side, [sx * d.shoulderX, d.shoulderY, 0], [0, d.arm / 2, 0], [sx, -0.25, 0.2], [0, -1, 0], 1.75);
      joint('armU' + side, 'armL' + side, [0, -d.arm / 2, 0], [0, d.arm / 2, 0], [0, -1, 0.25], [0, -1, 0], 1.7);
      joint('torso', 'legU' + side, [sx * d.hipX, d.hipY, 0], [0, d.leg / 2, 0], [sx * 0.2, -1, 0.25], [0, -1, 0], 1.25);
      joint('legU' + side, 'legL' + side, [0, -d.leg / 2, 0], [0, d.leg / 2, 0], [0, -1, -0.35], [0, -1, 0], 1.35);
    }
    this.phase = rng.range(0, 6);
    this.launch = launch;
  }

  preStep(dt, groundAt) {
    this.time += dt;
    const R = CONFIG.ragdoll;
    const s = this.rig.dims.sc;
    if (this.time < R.FLAIL_TIME) {
      const k = R.FLAIL_TORQUE * s * s * (1 - this.time / R.FLAIL_TIME);
      const w = this.time * 17 + this.phase;
      for (const [n, sg, ph] of [
        ['armUL', 1, 0],
        ['armUR', -1, 1.9],
        ['legUL', 1.5, 1],
        ['legUR', -1.5, 2.6],
      ]) {
        const b = this.bodies[n];
        b.torque.x += Math.sin(w + ph) * k * 4 * sg;
        b.torque.z += Math.cos(w * 1.13 + ph) * k * 4;
      }
    }
    let sp = 0;
    for (const n in this.bodies) {
      const b = this.bodies[n];
      const v = b.velocity.length();
      sp = Math.max(sp, v);
      if (v > 26) b.velocity.scale(26 / v, b.velocity);
      const wv = b.angularVelocity.length();
      if (wv > 34) b.angularVelocity.scale(34 / wv, b.angularVelocity);
      // nobody gets lost inside the mountain
      const h = groundAt(b.position.x, b.position.z);
      if (b.position.y < h - 0.25) {
        b.position.y = h + 0.08;
        b.velocity.y = Math.abs(b.velocity.y) * 0.3;
      }
    }
    this.speed = sp;
    this.still = sp < R.SETTLE_SPEED * 2.2 ? this.still + dt : 0;
  }

  get done() {
    return this.still > CONFIG.ragdoll.GETUP_AFTER || this.time > CONFIG.ragdoll.MAX_TIME;
  }

  render(alpha) {
    for (const n in this.bodies) {
      const b = this.bodies[n];
      const g = this.rig.parts[n];
      g.position.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha), lerp(b.previousPosition.z, b.position.z, alpha));
      Q1.set(b.previousQuaternion.x, b.previousQuaternion.y, b.previousQuaternion.z, b.previousQuaternion.w);
      Q2.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      g.quaternion.copy(Q1.slerp(Q2, alpha));
    }
  }

  remove() {
    for (const c of this.constraints) this.world.removeConstraint(c);
    for (const n in this.bodies) this.world.removeBody(this.bodies[n]);
    this.constraints = [];
    this.gone = true;
  }
}

/* --------------------------------------------------------------- passengers */
export class Passengers {
  constructor({ world, road, truck, materials, group, bus, rng, total, nun }) {
    Object.assign(this, { world, road, truck, materials, group, bus, rng });
    const P = CONFIG.passengers;
    // the whole cast always shows up; extra seats go to more kids and neighbours
    const roster = ['dona', 'farmer', 'boy', 'girl', 'man', 'woman', 'mother', 'kid'];
    const n = clamp(total ?? rng.int(P.TOTAL_MIN, P.TOTAL_MAX), 1, 10);
    if (n > 8) roster.push('kid2');
    if (n > 9) roster.push(rng.pick(['kid', 'boy', 'man']));
    // now and then a nun takes somebody's place
    if (nun ?? rng.chance(P.NUN_CHANCE)) roster[roster.indexOf(rng.pick(['boy', 'girl', 'man', 'woman']))] = 'nun';
    const order = rng.shuffle(roster).slice(0, n);
    // small ones in front of tall ones, so every face is visible from behind
    order.sort((a, b) => CAST[b].scale - CAST[a].scale + rng.range(-0.12, 0.12));

    this.list = [];
    this.debris = [];
    this.groundAt = (x, z) => road.heightAt(x, z);
    /** The planks overhead or underfoot, where there is a bridge. */
    this.deckAt = (x, z) => {
      const at = road.project(x, z);
      return road.bridgeAt(at.s) && Math.abs(at.lat) < CONFIG.bridge.HALF_WIDTH + 0.6 ? road.pointAt(at.s).y : null;
    };
    const cols = [-0.54, 0, 0.54];
    const rows = Math.ceil(n / 3);
    for (let i = 0; i < n; i++) {
      const row = Math.floor(i / 3);
      const inRow = Math.min(3, n - row * 3);
      const col = i % 3;
      const x = inRow === 3 ? cols[col] : inRow === 2 ? [-0.38, 0.38][col] : 0;
      const z = lerp(BED.zFront + 0.36, BED.zBack - 0.32, rows === 1 ? 0.5 : row / (rows - 1));
      this._add(order[i], x + rng.range(-0.05, 0.05), z + rng.range(-0.05, 0.05), i);
    }
    this.total = this.list.length;
    this.chase = new Chase(this);
    this.gaze = { p: null, t: 0 }; // everyone turns to watch whoever just left
    this.bedAcc = new V();
    this.stress = 0;
    this.stagger = 0;
    bus.on('impact', ({ dv }) => {
      if (dv < 1.2) return;
      for (const p of this.list) if (p.state === STATE.RIDING) p.stability -= Math.min(0.5, (dv - 1.2) * CONFIG.passengers.HIT_DRAIN) * rng.range(0.8, 1.2);
      // a dead stop: the truck stays, the people do not. A few of them inspect the bonnet.
      if (dv < 4.5 || this.truck.time - (this.stopT ?? -9) < 1.5) return;
      this.stopT = this.truck.time;
      const riding = rng.shuffle(this.list.filter((p) => p.state === STATE.RIDING));
      const fwd = this.truck.fwd;
      for (const p of riding.slice(0, Math.min(3, Math.floor((dv - 2.5) / 2)))) {
        p.stability = -1;
        this._slip(p, { x: rng.range(-1, 1), y: 0, z: -3 });
        p.body.velocity.y += 3.6;
        p.body.velocity.x += fwd.x * dv * 0.35;
        p.body.velocity.z += fwd.z * dv * 0.35;
      }
    });
  }

  _add(type, x, z, idx) {
    const rng = this.rng;
    const rig = buildCharacter(type, rng);
    this.group.add(rig.root);
    const d = rig.dims;
    const b = new CANNON.Body({ mass: rig.def.mass, material: this.materials.rider });
    const h = d.stand;
    b.addShape(new CANNON.Sphere(0.15), new V(0, -h + 0.15, 0));
    b.addShape(new CANNON.Sphere(0.2 * Math.max(0.85, d.sc)), new V(0, 0.02, 0));
    b.addShape(new CANNON.Sphere(d.headR * 0.8), new V(0, d.neckY + d.headR * 0.9, 0));
    setFilter(b, GROUP.RIDER, GROUP.TRUCK | GROUP.RIDER | GROUP.PROP);
    const I = rig.def.mass * 0.1 * d.sc;
    b.inertia.set(I, I, I);
    b.invInertia.set(1 / I, 1 / I, 1 / I);
    b.updateInertiaWorld(true);
    b.allowSleep = false;
    b.linearDamping = 0.02;
    b.angularDamping = 0.1;

    const face = rng.range(-0.75, 0.75) + (rng.chance(0.14) ? Math.PI : 0); // mostly watching where they came from
    const p = {
      id: idx,
      type,
      name: (this.list.some((q) => q.type === type) && NAMESAKES[type]) || rig.def.label,
      rig,
      body: b,
      state: STATE.RIDING,
      home: new V(x, BED.floor + 0.02, z), // where the feet want to be, in truck space
      anchor: new V(x, BED.floor + 0.02, z),
      face,
      grip: rig.def.grip * rng.range(0.84, 1.16),
      stability: 1,
      pose: newPose(),
      acc: new V(0, 9.8, 0),
      prevV: null,
      phase: rng.range(0, 9),
      wobbleCd: rng.range(1, 4),
      slipT: 0,
      crouch: 0,
      fear: 0,
      rag: null,
      hold: rng.chance(0.5) ? 1 : -1,
      lean: [0, 0],
    };
    if (type === 'mother') {
      p.baby = { rig: buildCharacter('baby', rng), pose: newPose(), rag: null };
      this.group.add(p.baby.rig.root);
    }
    this.world.addBody(b);
    this.list.push(p);
    this._seat(p);
  }

  /** Put a rider on their feet at their spot, moving with the truck. */
  _seat(p) {
    const tb = this.truck.body;
    const h = p.rig.dims.stand;
    p.anchor.copy(p.home);
    a1.set(p.home.x, p.home.y + h, p.home.z);
    tb.quaternion.vmult(a1, a1);
    p.body.position.set(tb.position.x + a1.x, tb.position.y + a1.y, tb.position.z + a1.z);
    tq.setFromEuler(0, p.face, 0);
    tb.quaternion.mult(tq, p.body.quaternion);
    p.body.velocity.copy(tb.velocity);
    p.body.angularVelocity.setZero();
    p.body.previousPosition.copy(p.body.position);
    p.body.previousQuaternion.copy(p.body.quaternion);
    p.prevV = null;
  }

  /** Turn round for the title screen, where the camera is in front. */
  faceFront() {
    for (const p of this.list) {
      p.face = Math.PI + clamp(p.face, -0.6, 0.6);
      this._seat(p);
    }
  }

  /** The truck was picked up and put back on the road. */
  reseat() {
    for (const p of this.list) {
      if (p.state !== STATE.RIDING && p.state !== STATE.SLIPPING) continue;
      p.state = STATE.RIDING;
      p.slipT = 0;
      this._seat(p);
      p.stability = Math.max(0.12, p.stability - CONFIG.passengers.RECOVER_COST);
    }
  }

  get aboard() {
    let n = 0;
    for (const p of this.list) if (p.state === STATE.RIDING || p.state === STATE.SLIPPING) n++;
    return n;
  }

  /** Is anybody on the way back, or about to get up and come? */
  get coming() {
    return this.list.some((p) => !p.gaveUp && !this.fedUp(p) && [STATE.RUNNING, STATE.CLIMBING, STATE.RAGDOLL, STATE.GETUP].includes(p.state));
  }
  /** Is anybody still trying to get back in? */
  get hopeful() {
    return this.list.some((p) => !p.gaveUp && !this.fedUp(p) && p.state !== STATE.RIDING && p.state !== STATE.SLIPPING);
  }
  /** Everybody who is in, or could still get in. */
  get reachable() {
    return this.list.filter((p) => p.state === STATE.RIDING || p.state === STATE.SLIPPING || p.state === STATE.BOARDING || (!p.gaveUp && !this.fedUp(p))).length;
  }
  /** One fall is an accident. Two is a pattern. */
  fedUp(p) {
    return (p.falls || 0) - (p.pardon || 0) > CONFIG.chase.SECOND_CHANCES;
  }
  get running() {
    return this.list.filter((p) => p.state === STATE.RUNNING || p.state === STATE.CLIMBING);
  }

  preStep(dt) {
    const P = CONFIG.passengers;
    this.gaze.t -= dt;
    const t = this.truck;
    const tb = t.body;
    tb.quaternion.conjugate(iq);
    let stress = 0;
    this.restT = t.absSpeed < P.SAFE_SPEED && t.up.y > 0.6 ? (this.restT || 0) + dt : 0;
    this.stagger -= dt;

    for (const p of this.list) {
      if (p.state === STATE.RAGDOLL) {
        p.rag.preStep(dt, this.groundAt);
        if (p.baby?.rag) p.baby.rag.preStep(dt, this.groundAt);
        continue;
      }
      if (p.state !== STATE.RIDING && p.state !== STATE.SLIPPING) continue;
      const b = p.body;
      const m = b.mass;
      const h = p.rig.dims.stand;

      // where is the bed under this person, and how is it moving?
      tb.quaternion.vmult(p.anchor, a1); // anchor relative to truck, world axes
      t.velocityAt(a1, a2);
      if (p.prevV) {
        const k = 1 - Math.exp(-dt / 0.055);
        p.acc.x += ((a2.x - p.prevV.x) / dt - p.acc.x) * k;
        p.acc.y += ((a2.y - p.prevV.y) / dt + CONFIG.world.GRAVITY - p.acc.y) * k;
        p.acc.z += ((a2.z - p.prevV.z) / dt - p.acc.z) * k;
        p.prevV.copy(a2);
      } else {
        p.prevV = a2.clone();
        p.acc.set(0, CONFIG.world.GRAVITY, 0);
      }
      iq.vmult(p.acc, a3); // what the passenger feels, in truck axes
      const G = CONFIG.world.GRAVITY;
      const gx = a3.x / G;
      const gy = a3.y / G;
      const gz = a3.z / G;
      const side = Math.hypot(gx, gz);
      p.lean[0] = damp(p.lean[0], clamp(gx, -1.2, 1.2), 9, dt);
      p.lean[1] = damp(p.lean[1], clamp(gz, -1.2, 1.2), 9, dt);
      p.crouch = damp(p.crouch, clamp((gy - 1) * 0.35, 0, 0.6), gy > 1.4 ? 26 : 5, dt);

      // stability is the hidden "how much longer can I hold on" meter
      let drain = 0;
      if (side > P.TILT_THRESHOLD) drain += (side - P.TILT_THRESHOLD) * P.TILT_DRAIN;
      const jolt = (p.jolt = Math.abs(gy - 1));
      if (jolt > P.JOLT_THRESHOLD) drain += (jolt - P.JOLT_THRESHOLD) * P.JOLT_DRAIN;
      if (gy < 0.25) drain += P.AIR_DRAIN;
      drain = Math.min(P.MAX_DRAIN, drain) / p.grip;
      if (p.state === STATE.RIDING) {
        p.stability = drain > 0 ? p.stability - drain * dt : Math.min(1, p.stability + P.RECOVERY * dt);
      }
      p.fear = damp(p.fear, clamp((1 - p.stability) * 1.2 + (drain > 0 ? 0.25 : 0), 0, 1), 6, dt);
      stress = Math.max(stress, 1 - p.stability);

      p.wobbleCd -= dt;
      if (p.state === STATE.RIDING && p.stability < 0.45 && p.wobbleCd < 0) {
        p.wobbleCd = this.rng.range(3.5, 8);
        this.bus.emit('wobble', { p, pos: b.position });
      }
      // the truck stopped in time: whoever was about to go grabs the rail
      if (p.state === STATE.RIDING && t.absSpeed < P.SAFE_SPEED && t.up.y > 0.6) p.stability = Math.max(p.stability, 0.15);
      if (p.state === STATE.RIDING && (p.stability <= 0 || t.up.y < 0.42)) {
        // one at a time, unless the truck is on its side
        if (this.stagger <= 0 || t.up.y < 0.42) this._slip(p, a3);
        else p.stability = 0.01;
      }

      const slipping = p.state === STATE.SLIPPING;
      const parked = this.restT > P.REST; // with nothing shaking them, both hands on the rail are enough
      const hold = slipping ? P.SLIP_GRIP : parked ? 1.25 : 0.4 + 0.6 * p.stability;

      // grip: a spring from the feet to the spot on the bed, which gives way when overloaded
      b.quaternion.vmult(a4.set(0, -h, 0), a4); // feet relative to body
      relV.set(b.position.x + a4.x - tb.position.x, b.position.y + a4.y - tb.position.y, b.position.z + a4.z - tb.position.z);
      iq.vmult(relV, a3); // feet in truck space
      const local = a3;
      let ex = p.anchor.x - local.x;
      let ez = p.anchor.z - local.z;
      b.angularVelocity.cross(a4, relV);
      relV.vadd(b.velocity, relV);
      a2.vsub(relV, relV);
      iq.vmult(relV, relV); // bed velocity minus foot velocity, truck space
      let fx = m * (P.GRIP_K * ex + P.GRIP_C * relV.x);
      let fz = m * (P.GRIP_K * ez + P.GRIP_C * relV.z);
      const maxF = m * G * P.GRIP_STRENGTH * p.grip * hold * clamp(gy, 0.15, 1.6);
      const mag = Math.hypot(fx, fz);
      if (mag > maxF) {
        fx *= maxF / mag;
        fz *= maxF / mag;
        // the feet slide: re-plant them where they are now
        const slide = 1 - Math.exp(-dt * (slipping ? 22 : 7));
        p.anchor.x += (local.x - p.anchor.x) * slide;
        p.anchor.z += (local.z - p.anchor.z) * slide;
        // shuffling feet only cost balance while something is really pulling at them: every fall has a reason you can see
        if (!slipping && drain > 0) p.stability -= dt * P.SLIDE_DRAIN;
      } else if (!slipping) {
        // shuffle back toward their own spot
        p.anchor.x = damp(p.anchor.x, p.home.x, 0.7, dt);
        p.anchor.z = damp(p.anchor.z, p.home.z, 0.7, dt);
      }
      p.anchor.x = clamp(p.anchor.x, -BED.x + 0.17, BED.x - 0.17);
      p.anchor.z = clamp(p.anchor.z, BED.zFront + 0.17, BED.zBack - 0.17);
      const onBed = local.y < BED.floor + 0.4;
      if (onBed) {
        a1.set(fx, 0, fz);
        tb.quaternion.vmult(a1, a1);
        // held partly at the hands, partly at the feet
        a2.set(a4.x * 0.35, a4.y * 0.35, a4.z * 0.35);
        b.applyForce(a1, a2);
        a2.set(b.position.x + a4.x * 0.8 - tb.position.x, b.position.y + a4.y * 0.8 - tb.position.y, b.position.z + a4.z * 0.8 - tb.position.z);
        a1.negate(a1);
        tb.applyForce(a1, a2);
      }

      // balance: a torque that keeps them upright, facing their own way
      tq.setFromEuler(clamp(-p.lean[1] * 0.28, -0.4, 0.4), 0, clamp(p.lean[0] * 0.28, -0.4, 0.4));
      tb.quaternion.mult(tq, cq);
      tq.setFromEuler(0, p.face, 0);
      cq.mult(tq, cq); // wanted orientation
      b.quaternion.conjugate(tq);
      cq.mult(tq, tq); // error
      const sgn = tq.w < 0 ? -1 : 1;
      const I = b.inertia.x;
      const bal = slipping ? 0.1 : 0.35 + 0.65 * p.stability;
      const kb = P.BALANCE_K * bal * 2 * sgn * I;
      const cb = P.BALANCE_C * (slipping ? 0.12 : 1) * I;
      b.torque.x += tq.x * kb - (b.angularVelocity.x - tb.angularVelocity.x) * cb;
      b.torque.y += tq.y * kb - (b.angularVelocity.y - tb.angularVelocity.y) * cb;
      b.torque.z += tq.z * kb - (b.angularVelocity.z - tb.angularVelocity.z) * cb;

      // still in the truck?
      relV.set(b.position.x - tb.position.x, b.position.y - tb.position.y, b.position.z - tb.position.z);
      iq.vmult(relV, relV);
      const outX = Math.abs(relV.x) > BED.x + 0.2;
      const outZ = relV.z > BED.zBack + 0.16 || (relV.z < BED.zFront - 0.25 && relV.y > 0.9);
      const lost = relV.y < BED.floor - 0.05 || relV.y > 3.4 || Math.abs(relV.x) > 2 || relV.z > 4 || relV.z < -3;
      if ((outX || outZ) && parked && !lost && !slipping) this._seat(p); // elbowed off a parked truck? No: they squeeze back in
      else if (outX || outZ || lost) {
        this._fall(p, relV);
        continue;
      }
      if (slipping) {
        p.slipT += dt;
        if (p.slipT > P.SLIP_SAVE_TIME && side < (t.absSpeed < 1 ? P.PARKED_TILT : 0.5) && t.up.y > 0.6) {
          p.state = STATE.RIDING;
          p.stability = P.SLIP_SAVE_STABILITY;
          p.anchor.set(clamp(local.x, -0.6, 0.6), p.home.y, clamp(local.z, BED.zFront + 0.25, BED.zBack - 0.25));
          this.bus.emit('caught', { p, pos: b.position });
        }
      }
    }
    this.stress = stress;

    for (const o of this.debris) {
      o.t += dt;
      const b = o.body;
      if (!b) continue;
      b.applyForce(a1.set(-b.velocity.x * 0.5, b.velocity.y < 0 ? -b.velocity.y * 0.55 : 0, -b.velocity.z * 0.5));
      const gh = this.groundAt(b.position.x, b.position.z);
      if (b.position.y < gh - 0.1) b.position.y = gh + 0.05;
      if (o.t > 14) {
        this.world.removeBody(b);
        o.body = null;
      }
    }
  }

  _slip(p, felt) {
    const P = CONFIG.passengers;
    p.state = STATE.SLIPPING;
    p.stability = 0;
    p.slipT = 0;
    this.stagger = P.STAGGER * this.rng.range(0.6, 1.5);
    for (const o of this.list) if (o !== p && o.state === STATE.RIDING) o.stability = Math.min(1, o.stability + P.HUDDLE);
    // thrown opposite to the push of the bed
    a1.set(-felt.x, 0, -felt.z);
    if (a1.length() < 0.8) a1.set(p.home.x + this.rng.range(-0.3, 0.3), 0, p.home.z > 1.2 ? 0.6 : 0.1);
    // over the nearest rail, never forward through the cab
    if (a1.z < 0) a1.z *= 0.35;
    if (Math.abs(a1.x) < 0.3) a1.x += (p.anchor.x || this.rng.range(-1, 1)) * 0.9;
    a1.normalize();
    const reach = 0.75 + Math.abs(BED.x - Math.abs(p.anchor.x)) * 0.5;
    a1.scale(P.SLIP_POP_OUT * reach, a1);
    a1.y = P.SLIP_POP_UP * (0.85 + 0.3 * this.rng.next());
    this.truck.body.quaternion.vmult(a1, a1);
    p.body.velocity.vadd(a1, p.body.velocity);
    p.body.angularVelocity.set(p.body.angularVelocity.x + a1.z * 0.9, p.body.angularVelocity.y + this.rng.range(-3, 3), p.body.angularVelocity.z - a1.x * 0.9);
    this.bus.emit('slip', { p, pos: p.body.position });
  }

  _fall(p, local) {
    const R = CONFIG.ragdoll;
    const rng = this.rng;
    const b = p.body;
    this._pose(p, 1, 0); // start the ragdoll exactly where the picture is
    p.state = STATE.RAGDOLL;
    this.world.removeBody(b);
    const vel = b.velocity.clone();
    const tv = this.truck.body.velocity;
    // exaggerate only the part of the motion that separates them from the truck
    vel.x = tv.x + (vel.x - tv.x) * R.LAUNCH_BOOST;
    vel.z = tv.z + (vel.z - tv.z) * R.LAUNCH_BOOST;
    vel.y = Math.max(vel.y + 0.8, tv.y + 1.2);
    const spin = new V(rng.range(-1, 1), rng.range(-0.6, 0.6), rng.range(-1, 1));
    spin.normalize();
    spin.scale(R.SPIN * rng.range(0.6, 1.3), spin);
    // start clear of the truck, collide with it a moment later
    const mask = GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE;
    p.rag = new Ragdoll({ world: this.world, material: this.materials.ragdoll, rig: p.rig, velocity: vel, spin, rng, mask });
    this.gaze.p = p;
    this.gaze.t = 2;
    p.falls = (p.falls || 0) + 1;
    // a truck that rolls over, or that stands still, takes everybody at once: nobody counts that one
    if (this.truck.up.y < CONFIG.chase.PARDON_TILT || this.truck.absSpeed < CONFIG.chase.PARDON_SPEED) p.pardon = Math.min((p.pardon || 0) + 1, CONFIG.chase.PARDONS);
    p.fallTime = this.truck.time;
    p.fallS = this.road.project(b.position.x, b.position.z).s;
    this._listen(p.rag, p);
    p.rig.setFace(true);
    if (p.rig.hat) this._loseHat(p, vel);
    if (p.baby) {
      const bv = vel.clone();
      bv.y += 2.4;
      bv.x += rng.range(-1, 1);
      bv.z += rng.range(-1, 1);
      p.baby.rag = new Ragdoll({ world: this.world, material: this.materials.baby, rig: p.baby.rig, velocity: bv, spin: spin.scale(-1), rng, mask });
      for (const n in p.baby.rag.bodies) p.baby.rag.bodies[n].linearDamping = 0.22;
      p.baby.rig.setFace(true);
      this._listen(p.baby.rag, p, true);
    }
    this.bus.emit('fall', { p, local: local.clone(), pos: b.position.clone(), left: this.aboard });
  }

  _listen(rag, p, baby = false) {
    for (const n of ['torso', 'head']) {
      rag.bodies[n].addEventListener('collide', (e) => {
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (v < 1.6 || rag.time - (rag.lastThud || -1) < 0.14) return;
        rag.lastThud = rag.time;
        rag.thuds = (rag.thuds || 0) + 1;
        this.bus.emit('thud', { v, p, baby, head: n === 'head', pos: rag.bodies[n].position, count: rag.thuds, surface: e.body.collisionFilterGroup });
      });
    }
  }

  _loseHat(p, vel) {
    const hat = p.rig.hat;
    p.rig.hat = null;
    const head = p.rig.parts.head;
    head.updateMatrixWorld(true);
    hat.updateMatrixWorld(true);
    hat.getWorldPosition(T1);
    hat.getWorldQuaternion(Q1);
    head.remove(hat);
    this.group.add(hat);
    const b = new CANNON.Body({ mass: 0.5, material: this.materials.ragdoll });
    b.addShape(new CANNON.Sphere(0.1));
    setFilter(b, GROUP.DEBRIS, GROUP.GROUND | GROUP.BRIDGE);
    b.position.set(T1.x, T1.y, T1.z);
    b.quaternion.set(Q1.x, Q1.y, Q1.z, Q1.w);
    b.velocity.set(vel.x * 0.75, vel.y + 4.6, vel.z * 0.75);
    b.angularVelocity.set(this.rng.range(-4, 4), 11, this.rng.range(-4, 4));
    b.angularDamping = 0.25;
    b.linearDamping = 0.12;
    b.previousPosition.copy(b.position);
    this.world.addBody(b);
    this.debris.push({ body: b, mesh: hat, t: 0 });
  }

  /** Is this point inside the truck's box, plus a margin? Leaves the sideways distance in this.sideX. */
  nearTruck(pos, pad = 0) {
    const t = this.truck;
    const dx = pos.x - t.body.position.x;
    const dy = pos.y - t.body.position.y;
    const dz = pos.z - t.body.position.z;
    this.sideX = dx * t.right.x + dy * t.right.y + dz * t.right.z;
    const y = dx * t.up.x + dy * t.up.y + dz * t.up.z;
    const z = dx * t.fwd.x + dy * t.fwd.y + dz * t.fwd.z;
    return Math.abs(this.sideX) < 1 + pad && Math.abs(z) < 2.6 + pad && y > -0.8 - pad && y < 1.3 + pad;
  }
  /** People on foot hop out of the way of the truck instead of walking through it. */
  _hopAside(pos, dt) {
    // nobody gets up inside a cow
    for (const it of this.crowd || []) {
      const b = BULKY.has(it.kind) && it.active && it.body?.position;
      if (!b) continue;
      const dx = pos.x - b.x;
      const dz = pos.z - b.z;
      const d = Math.hypot(dx, dz) || 0.01;
      if (d < 1.5 && Math.abs(pos.y - b.y) < 2.5) {
        pos.x += (dx / d) * 2.6 * dt;
        pos.z += (dz / d) * 2.6 * dt;
      }
    }
    if (this.truck.absSpeed < 1 || !this.nearTruck(pos, 0.45)) return;
    const k = (Math.sign(this.sideX) || 1) * 6 * dt;
    pos.x += this.truck.right.x * k;
    pos.z += this.truck.right.z * k;
  }

  /* ---------- after physics: get-ups, collision hand-over ---------- */
  postStep(dt) {
    const tp = this.truck.body.position;
    for (const p of this.list) {
      if (p.state === STATE.RAGDOLL) {
        if (!p.rag.touchTruck && p.rag.time > 0.35) {
          const q = p.rag.bodies.torso.position;
          // only once every arm and leg is outside, or somebody gets towed by the elbow
          let inside = false;
          for (const n in p.rag.bodies) if (this.nearTruck(p.rag.bodies[n].position, 0.3)) inside = true;
          if ((!inside && Math.hypot(q.x - tp.x, q.y - tp.y, q.z - tp.z) > 1.6) || p.rag.time > 6) {
            p.rag.touchTruck = true;
            const mask = GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE | GROUP.TRUCK;
            for (const r of [p.rag, p.baby?.rag]) if (r) for (const n in r.bodies) setFilter(r.bodies[n], GROUP.RAGDOLL, mask);
          }
        }
        if (p.rag.done && (!p.baby || p.baby.rag.done)) this._getUp(p);
      } else if (p.state === STATE.GETUP) {
        p.upT += dt;
        this._hopAside(p.standPos, dt);
        if (p.upT > 0.75) {
          p.state = STATE.STANDING;
          p.standT = 0;
          this.bus.emit('gotup', { p, pos: p.standPos });
        }
      } else if (p.state === STATE.STANDING) {
        p.standT += dt;
        this._hopAside(p.standPos, dt);
        if (!p.gaveUp && this.fedUp(p)) {
          p.gaveUp = true;
          this.chase.quit(p);
          this.bus.emit('quit', { p });
        } else if (!p.gaveUp && !this.over && p.standT > CONFIG.chase.COMPLAIN_TIME) {
          p.state = STATE.RUNNING;
          this.chase.begin(p);
          this.bus.emit('chase', { p });
        }
      } else if (p.state === STATE.RUNNING) {
        const what = this.over ? 'quit' : this.chase.run(p, dt);
        if (what === 'climb') p.state = STATE.CLIMBING;
        else if (what === 'quit') {
          if (this.over) p.standPos.copy(p.run.pos).setY(this.chase.floor(p.run.pos.x, p.run.pos.z) + p.rig.dims.stand);
          p.state = STATE.STANDING;
          p.gaveUp = true;
          p.standT = 99;
          if (!this.over) this.bus.emit('quit', { p });
        }
      } else if (p.state === STATE.CLIMBING && this.chase.climb(p, dt)) {
        this.world.addBody(p.body);
        this._seat(p);
        p.state = STATE.RIDING;
        p.stability = CONFIG.chase.STABILITY;
        p.slipT = 0;
        p.rag = null;
        p.run = null;
        this.chase.back(p);
        this.bus.emit('back', { p, pos: p.body.position });
      }
    }
  }

  _getUp(p) {
    const q = p.rag.bodies.torso.position;
    const deck = this.deckAt(q.x, q.z);
    const y = deck !== null && q.y > deck - 0.6 ? deck : this.groundAt(q.x, q.z); // on the planks, or in the river under them
    p.standPos = new THREE.Vector3(q.x, y + p.rig.dims.stand, q.z);
    const tp = this.truck.body.position;
    p.standYaw = Math.atan2(tp.x - q.x, tp.z - q.z);
    p.upT = 0;
    p.from = {};
    for (const n of PARTS) p.from[n] = { p: p.rig.parts[n].position.clone(), q: p.rig.parts[n].quaternion.clone() };
    p.rag.remove();
    if (p.baby) {
      p.baby.rag.remove();
      p.baby.from = {};
      for (const n of PARTS) p.baby.from[n] = { p: p.baby.rig.parts[n].position.clone(), q: p.baby.rig.parts[n].quaternion.clone() };
    }
    p.state = STATE.GETUP;
    p.rig.setFace(false);
  }

  /* ---------- picture ---------- */
  render(alpha, time) {
    // picture time only: stands still while the game is paused
    const dt = clamp(time - (this.lastTime ?? time), 0, 0.1);
    this.lastTime = time;
    for (const p of this.list) {
      if (p.state === STATE.RIDING || p.state === STATE.SLIPPING) this._pose(p, alpha, time, dt);
      else if (p.state === STATE.RAGDOLL) {
        p.rag.render(alpha);
        if (p.baby?.rag) p.baby.rag.render(alpha);
      } else if (p.run && (p.state === STATE.RUNNING || p.state === STATE.CLIMBING || p.state === STATE.BOARDING || p.state === STATE.LEAVING)) {
        this.chase.pose(p, time);
        p.rig.setFace(p.state === STATE.RUNNING);
        if (p.baby) this._holdBaby(p, time);
      } else this._standing(p, time);
    }
    for (const o of this.debris) {
      if (!o.body) continue;
      const b = o.body;
      o.mesh.position.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha), lerp(b.previousPosition.z, b.position.z, alpha));
      o.mesh.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
  }

  _pose(p, alpha, time, dt = 0) {
    const b = p.body;
    T1.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha), lerp(b.previousPosition.z, b.position.z, alpha));
    Q1.set(b.previousQuaternion.x, b.previousQuaternion.y, b.previousQuaternion.z, b.previousQuaternion.w);
    Q2.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    Q1.slerp(Q2, alpha);
    const o = p.pose;
    const slip = p.state === STATE.SLIPPING;
    // what shows is slower than what they feel: fear itself flickers with every stone
    p.nerve = damp(p.nerve || 0, slip ? 1 : p.fear, slip ? 9 : 2.4, dt);
    const f = p.nerve;
    // the sway keeps its own clock. Never write time * speed here: when the speed changes, the whole
    // past is rescaled with it, and the arms jump to a random place in every frame.
    p.sway = (p.sway ?? p.phase) + dt * (slip ? 12 : 2.2 + f * 4.6);
    const w = p.sway;
    const cheer = p.cheer || 0;
    const bend = 0.14 + p.crouch * 1.3 + (slip ? 0.35 : f * 0.25);
    o.drop = 0.6 * p.rig.dims.sc * (1 - Math.cos(bend));
    const sway = Math.sin(w * 0.6) * 0.04;
    // lean into the turn, in the character's own frame
    const cf = Math.cos(p.face);
    const sf = Math.sin(p.face);
    const lx = p.lean[0] * cf - p.lean[1] * sf;
    const lz = p.lean[0] * sf + p.lean[1] * cf;
    o.torso[0] = 0.08 + lz * 0.35 + p.crouch * 0.4;
    o.torso[1] = sway;
    o.torso[2] = -lx * 0.35 + sway;
    o.neck[0] = -0.1 - p.crouch * 0.3 + Math.sin(w * 0.9) * 0.05;
    o.neck[1] = Math.sin(time * 0.7 + p.phase * 3) * 0.45 * (1 - f);
    o.neck[2] = lx * 0.3;
    // everyone turns to watch whoever just left, then goes back to their own business
    const gz = this.gaze;
    p.look = damp(p.look || 0, gz.t > 0 && gz.p !== p && !slip ? 1 : 0, 7, dt);
    if (p.look > 0.01 && gz.p) {
      const g = gz.p.rig.parts.torso.position;
      T2.set(0, 0, 1).applyQuaternion(Q1);
      const turn = angDiff(Math.atan2(g.x - T1.x, g.z - T1.z), Math.atan2(T2.x, T2.z));
      o.neck[1] = lerp(o.neck[1], clamp(turn, -1.45, 1.45), p.look);
      o.torso[1] += clamp(turn, -0.6, 0.6) * p.look;
    }
    const wide = 0.09 + f * 0.2;
    o.hipL[0] = -bend;
    o.hipR[0] = -bend;
    o.hipL[2] = wide;
    o.hipR[2] = -wide;
    o.knL[0] = bend * 2;
    o.knR[0] = bend * 2;
    // arms: hang on when calm, windmill when not
    const wave = Math.sin(w * 1.4);
    const calmL = p.hold > 0 ? [-1.25, 0, 0.35] : [-0.25, 0, 0.16];
    const calmR = p.hold > 0 ? [-0.25, 0, -0.16] : [-1.25, 0, -0.35];
    const fl = clamp(f * 1.6 - 0.6 + cheer, 0, 1);
    o.shL[0] = lerp(calmL[0], slip ? -1.2 + wave * 1.3 : -0.4 + wave * 0.5, fl);
    o.shL[2] = lerp(calmL[2], 2.0 + Math.cos(w) * 0.55, fl);
    o.shR[0] = lerp(calmR[0], slip ? -1.2 - wave * 1.3 : -0.4 - wave * 0.5, fl);
    o.shR[2] = lerp(calmR[2], -2.0 - Math.cos(w * 1.1) * 0.55, fl);
    o.elL[0] = lerp(p.hold > 0 ? -0.7 : -0.35, -0.5 + wave * 0.4, fl);
    o.elR[0] = lerp(p.hold > 0 ? -0.35 : -0.7, -0.5 - wave * 0.4, fl);
    if (p.type === 'mother') {
      // both arms around the baby until the very end
      const k = slip ? 0.25 : 0;
      o.shL[0] = lerp(-0.75, o.shL[0], k);
      o.shL[2] = lerp(-0.1, o.shL[2], k);
      o.shR[0] = lerp(-0.75, o.shR[0], k);
      o.shR[2] = lerp(0.1, o.shR[2], k);
      o.elL[0] = -1.35;
      o.elR[0] = -1.35;
    }
    p.gasp = slip || cheer > 0.5 || f > (p.gasp ? 0.5 : 0.62); // no blinking between two faces
    p.rig.setFace(p.gasp);
    poseRig(p.rig, T1, Q1, o);
    if (p.baby) this._holdBaby(p, time);
  }

  _holdBaby(p, time) {
    const t = p.rig.parts.torso;
    const s = p.rig.dims.sc;
    T2.set(0.03 * s, 0.03 * s, 0.27 * s).applyQuaternion(t.quaternion).add(t.position);
    Q2.copy(t.quaternion).multiply(Q1.setFromEuler(E1.set(-0.25, Math.sin(time * 1.3) * 0.2, 0.35)));
    const o = p.baby.pose;
    const w = Math.sin(time * 5 + p.phase);
    o.shL[2] = 1.2 + w * 0.3;
    o.shR[2] = -1.2 + w * 0.3;
    o.hipL[0] = -1.1 + w * 0.15;
    o.hipR[0] = -1.1 - w * 0.15;
    o.knL[0] = 0.9;
    o.knR[0] = 0.9;
    p.baby.rig.setFace(p.fear > 0.8);
    poseRig(p.baby.rig, T2, Q2, o);
  }

  _standing(p, time) {
    const k = p.state === STATE.GETUP ? clamp(p.upT / 0.75, 0, 1) : 1;
    const e = k * k * (3 - 2 * k);
    const o = newPose();
    const mad = p.state === STATE.STANDING && p.standT < 9;
    if (mad) {
      const w = Math.sin(time * 15 + p.phase);
      o.shR[0] = -2.5 + w * 0.35;
      o.elR[0] = -0.7 + w * 0.5;
      o.shL[2] = 0.75;
      o.elL[0] = -1.5;
      o.torso[0] = 0.12 + w * 0.05;
      o.drop = Math.abs(Math.sin(time * 7)) * -0.05;
    }
    Q1.setFromEuler(E1.set(0, p.standYaw, 0));
    const from = p.from;
    poseRig(p.rig, p.standPos, Q1, o, (n, pos, q) => {
      const g = p.rig.parts[n];
      if (k >= 1) {
        g.position.copy(pos);
        g.quaternion.copy(q);
      } else {
        g.position.lerpVectors(from[n].p, pos, e);
        g.quaternion.slerpQuaternions(from[n].q, q, e);
      }
    });
    if (p.baby) {
      // the baby teleports back into its mother's arms. Do not question it.
      if (k >= 1) this._holdBaby(p, time);
      else {
        const t = p.rig.parts.torso;
        T2.set(0, 0, 0.27).applyQuaternion(t.quaternion).add(t.position);
        const f = p.baby.from;
        poseRig(p.baby.rig, T2, t.quaternion, p.baby.pose, (n, pos, q) => {
          p.baby.rig.parts[n].position.lerpVectors(f[n].p, pos, e);
          p.baby.rig.parts[n].quaternion.slerpQuaternions(f[n].q, q, e);
        });
      }
    }
  }

  setCheer(v) {
    for (const p of this.list) p.cheer = v;
  }
}
