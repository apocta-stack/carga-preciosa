import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG, SURF, SURFACE_NAMES, GROUP } from './config.js';
import { clamp, damp, lerp, Model, paint } from './util.js';
import { toon, glsl } from './toon.js';

/**
 * The pickup. Forward is -Z, right is +X, origin is the centre of mass.
 * The chassis is one cannon-es rigid body. Each wheel is a cannon-es ray cast with a spring,
 * a damper and a tyre that runs out of grip depending on what it is standing on.
 */
export const BED = { x: 0.84, zFront: -0.28, zBack: 2.3, floor: 0.16, rail: 0.46 };
const WHEEL_R = 0.42;

const v1 = new CANNON.Vec3();
const v2 = new CANNON.Vec3();
const v3 = new CANNON.Vec3();
const ray0 = new CANNON.Vec3();
const ray1 = new CANNON.Vec3();
const force = new CANNON.Vec3();
const rel = new CANNON.Vec3();

// what scrapes the mountain first: nose, tail and belly (x, y, z, radius); the belly is high enough to back off the edge of the road
const SCRAPE = [-1, 1].flatMap((sx) => [[sx * 0.72, 0.02, -2.38, 0.24], [sx * 0.74, 0.02, 2.3, 0.24], [sx * 0.76, 0.14, -0.1, 0.22]]);
const NOSE = new CANNON.Vec3(0, -0.2, -2.55);

export class Truck {
  constructor({ world, road, bus, materials, env }) {
    this.world = world;
    this.road = road;
    this.bus = bus;
    this.env = env; // { wetness }
    const T = CONFIG.truck;

    const body = (this.body = new CANNON.Body({ mass: T.MASS, material: materials.truck }));
    const box = (w, h, d, x, y, z) => {
      const s = new CANNON.Box(new CANNON.Vec3(w / 2, h / 2, d / 2));
      s.collisionFilterGroup = GROUP.TRUCK;
      s.collisionFilterMask = GROUP.RIDER | GROUP.RAGDOLL | GROUP.PROP | GROUP.DEBRIS;
      body.addShape(s, new CANNON.Vec3(x, y, z));
    };
    const midZ = (BED.zFront + BED.zBack) / 2;
    const lenZ = BED.zBack - BED.zFront;
    box(1.9, 0.3, lenZ + 0.1, 0, BED.floor - 0.15, midZ); // bed floor
    box(0.22, BED.rail, lenZ, BED.x + 0.11, BED.floor + BED.rail / 2, midZ); // side rails
    box(0.22, BED.rail, lenZ, -BED.x - 0.11, BED.floor + BED.rail / 2, midZ);
    box(1.9, BED.rail, 0.2, 0, BED.floor + BED.rail / 2, BED.zBack + 0.1); // tailgate
    box(1.84, 1.28, 1.18, 0, 0.5, -0.87); // cab
    box(1.84, 0.62, 1.1, 0, 0.15, -1.98); // hood
    // the bumper: only for things on the road, so rocks and bikes are pushed ahead instead of swallowed
    const bump = new CANNON.Box(new CANNON.Vec3(0.92, 0.2, 0.1));
    bump.collisionFilterGroup = GROUP.TRUCK;
    bump.collisionFilterMask = GROUP.PROP;
    body.addShape(bump, new CANNON.Vec3(0, -0.24, -2.5));
    // the parts of the truck that scrape the mountain
    const ball = (r, x, y, z) => {
      const s = new CANNON.Sphere(r);
      s.collisionFilterGroup = GROUP.TRUCK;
      s.collisionFilterMask = GROUP.GROUND | GROUP.BRIDGE;
      body.addShape(s, new CANNON.Vec3(x, y, z));
    };
    for (const [x, y, z, r] of SCRAPE) ball(r, x, y, z);
    for (const sx of [-1, 1]) {
      ball(0.2, sx * 0.66, 0.96, -0.5);
      ball(0.2, sx * 0.66, 0.96, -1.2);
      ball(0.14, sx * 0.9, 0.5, 2.2);
      ball(0.14, sx * 0.9, 0.5, 0.9);
    }
    body.collisionFilterGroup = GROUP.TRUCK;
    body.collisionFilterMask =
      GROUP.GROUND | GROUP.BRIDGE | GROUP.RIDER | GROUP.RAGDOLL | GROUP.PROP | GROUP.DEBRIS;
    body.linearDamping = 0.01;
    body.angularDamping = 0.18;
    body.allowSleep = false;
    // hand-set inertia: cannon's bounding-box estimate makes the truck too lazy to roll
    const m = T.MASS;
    body.inertia.set(m * 1.75, m * 1.95, m * 0.42);
    body.invInertia.set(1 / body.inertia.x, 1 / body.inertia.y, 1 / body.inertia.z);
    body.updateInertiaWorld(true);
    world.addBody(body);

    this.lastHit = 0;
    body.addEventListener('collide', (e) => {
      const g = e.body.collisionFilterGroup;
      if (g & (GROUP.RIDER | GROUP.DEBRIS)) return;
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v > 1.1 && this.time - this.lastHit > 0.12) {
        this.lastHit = this.time;
        // how much of that the truck itself feels depends on what it hit: a moto barely, a boulder a lot
        const heavy = e.body.type === CANNON.Body.DYNAMIC ? e.body.mass / (e.body.mass + T.MASS) : 1;
        const c = e.contact;
        const [me, r] = c.bi === body ? [c.bi, c.ri] : [c.bj, c.rj];
        bus.emit('impact', { v, dv: v * heavy, group: g, body: e.body, pos: body.position, at: { x: me.position.x + r.x, y: me.position.y + r.y, z: me.position.z + r.z } });
      }
    });

    this.wheels = [];
    for (const [x, z, front] of [
      [-0.82, -1.58, true],
      [0.82, -1.58, true],
      [-0.82, 1.4, false],
      [0.82, 1.4, false],
    ]) {
      this.wheels.push({
        local: new CANNON.Vec3(x, 0.2, z),
        front,
        len: T.SUSP_REST,
        x: 0,
        grounded: false,
        spin: 0, // visual angle
        omega: 0,
        slip: 0,
        load: 0,
        surface: SURF.dirt,
        contact: new CANNON.Vec3(),
      });
    }
    this.ray = new CANNON.RaycastResult();
    this.rayOpts = { collisionFilterMask: GROUP.GROUND | GROUP.BRIDGE, skipBackfaces: true };
    this.steer = 0;
    this.throttle = 0;
    this.speed = 0; // signed, forward
    this.absSpeed = 0;
    this.up = new CANNON.Vec3(0, 1, 0);
    this.fwd = new CANNON.Vec3(0, 0, -1);
    this.right = new CANNON.Vec3(1, 0, 0);
    this.surface = SURF.packed;
    this.asked = { steer: 0, throttle: 0 };
    this.rpm = 0;
    this.time = 0;
    this.airTime = 0;
    this.grounded = 4;
    this.wheelspin = 0;
    this.skid = 0;
    this.handbrake = false;

    this.mesh = buildTruckMesh();
  }

  place(x, y, z, yaw, pitch = 0) {
    const b = this.body;
    b.position.set(x, y, z);
    b.quaternion.setFromEuler(pitch, yaw, 0, 'YXZ');
    b.velocity.setZero();
    b.angularVelocity.setZero();
    b.previousPosition.copy(b.position);
    b.previousQuaternion.copy(b.quaternion);
    b.interpolatedPosition.copy(b.position);
    this.steer = 0;
    this._axes();
  }

  _axes() {
    const q = this.body.quaternion;
    q.vmult(v1.set(0, 1, 0), this.up);
    q.vmult(v1.set(0, 0, -1), this.fwd);
    q.vmult(v1.set(1, 0, 0), this.right);
  }

  velocityAt(relPoint, out) {
    this.body.angularVelocity.cross(relPoint, out);
    return out.vadd(this.body.velocity, out);
  }

  /** How high a fallen trunk lifts a wheel at this spot. */
  _humpAt(p) {
    const H = CONFIG.obstacles.HUMP;
    const l = this.hump.body.pointToLocalFrame(p, this._hl || (this._hl = new CANNON.Vec3()));
    if (Math.abs(l.z) > this.hump.half) return 0;
    const q = this.hump.body.quaternion; // distance on the ground from the line of the trunk
    const ax = 2 * (q.x * q.z + q.w * q.y);
    const az = 1 - 2 * (q.x * q.x + q.y * q.y);
    const n = Math.hypot(ax, az) || 1;
    const d = Math.abs(((p.x - this.hump.body.position.x) * az - (p.z - this.hump.body.position.z) * ax) / n);
    return d > H.WIDE ? 0 : H.HIGH * Math.cos((d / H.WIDE) * Math.PI / 2) ** 2;
  }

  /** input: { steer -1..1 (left +), throttle -1..1, handbrake } */
  preStep(dt, input) {
    const T = CONFIG.truck;
    const b = this.body;
    this.time += dt;
    this._axes();
    const { up, fwd, right } = this;
    this.speed = b.velocity.dot(fwd);
    this.absSpeed = b.velocity.length();
    const sp = Math.abs(this.speed);

    const maxSteer = lerp(T.STEER_MAX, T.STEER_AT_SPEED, clamp(sp / T.TOP_SPEED, 0, 1) ** 0.7);
    const want = input.steer * maxSteer;
    const rate = T.STEER_RATE * maxSteer * dt * (Math.sign(want - this.steer) !== Math.sign(this.steer) ? 1.8 : 1);
    this.steer += clamp(want - this.steer, -rate, rate);
    this.throttle = damp(this.throttle, input.throttle, 9, dt);
    this.handbrake = input.handbrake;
    this.asked = input;
    const hold = input.handbrake && this.absSpeed < (this.surface === SURF.grass ? T.GRASS_HOLD : T.HANDBRAKE_HOLD);
    const slide = input.handbrake && !hold;

    // throttle, brake or reverse?
    let drive = 0;
    let brake = 0;
    if (input.throttle > 0.02) {
      if (this.speed < -0.8) brake = T.BRAKE_FORCE * input.throttle;
      else {
        const cap = Math.min(T.ENGINE_FORCE, T.ENGINE_POWER / Math.max(1, sp));
        drive = cap * input.throttle * clamp((T.TOP_SPEED - sp) / 2.5, 0, 1);
        // at full lock the driver eases off by himself, or the front wheels only plough straight on
        if (sp > 2) drive *= 1 - T.PLOUGH_EASE * clamp((Math.abs(input.steer) - 0.5) * 2, 0, 1);
      }
    } else if (input.throttle < -0.02) {
      if (this.speed > 0.8) brake = T.BRAKE_FORCE * -input.throttle;
      else drive = -T.REVERSE_FORCE * -input.throttle * clamp((T.REVERSE_SPEED - sp) / 1.2, 0, 1);
      if (this.speed < -T.REVERSE_SPEED) brake = T.BRAKE_FORCE * 0.45; // the gearbox holds it back downhill
    } else if (sp < 0.7) {
      brake = T.BRAKE_FORCE * 0.5; // the old rock-behind-the-wheel parking brake
    } else {
      brake = 420; // engine braking
    }

    const wet = this.env.wetness;
    this.nearBridge = !!this.road.bridgeAt(this.roadS ?? 0, 6);
    let grounded = 0;
    let spinSum = 0;
    let skidSum = 0;
    const counts = this._counts || (this._counts = new Uint8Array(SURFACE_NAMES.length));
    counts.fill(0);

    for (const w of this.wheels) {
      b.quaternion.vmult(w.local, rel);
      ray0.set(b.position.x + rel.x + up.x * 0.35, b.position.y + rel.y + up.y * 0.35, b.position.z + rel.z + up.z * 0.35);
      const reach = T.SUSP_REST + WHEEL_R + 0.35;
      ray1.set(ray0.x - up.x * reach, ray0.y - up.y * reach, ray0.z - up.z * reach);
      this.ray.reset();
      let hit = up.y > 0.1 && this.world.raycastClosest(ray0, ray1, this.rayOpts, this.ray);
      let gap = 0;
      if (!hit && up.y > 0.1 && this.nearBridge) {
        // a wheel is wider than a missing plank: it drops in and rests on the edges
        for (const o of [0.3, -0.3]) {
          ray0.set(ray0.x + fwd.x * o, ray0.y + fwd.y * o, ray0.z + fwd.z * o);
          ray1.set(ray1.x + fwd.x * o, ray1.y + fwd.y * o, ray1.z + fwd.z * o);
          this.ray.reset();
          hit = this.world.raycastClosest(ray0, ray1, this.rayOpts, this.ray);
          if (hit) {
            gap = 0.13;
            break;
          }
          ray0.set(ray0.x - fwd.x * o, ray0.y - fwd.y * o, ray0.z - fwd.z * o);
          ray1.set(ray1.x - fwd.x * o, ray1.y - fwd.y * o, ray1.z - fwd.z * o);
        }
      }
      w.grounded = false;
      w.load = 0;
      if (!hit) {
        w.x = 0;
        w.len = damp(w.len, T.SUSP_REST, 14, dt);
        w.slip = 0;
        w.omega = damp(w.omega, drive ? 40 * Math.sign(drive) : this.speed / WHEEL_R, 3, dt);
        w.spin += w.omega * dt;
        continue;
      }
      const hp = this.ray.hitPointWorld;
      const n = this.ray.hitNormalWorld;
      const onBridge = this.ray.body.collisionFilterGroup === GROUP.BRIDGE;
      const info = this.road.surfaceAt(hp.x, hp.z);
      const type = onBridge ? SURF.plank : info.type;
      w.surface = type;
      counts[type]++;
      const S = CONFIG.surfaces[SURFACE_NAMES[type]];
      const bump = (onBridge ? 0 : this.road.bumpAt(hp.x, hp.z, S.bump)) + (this.hump ? this._humpAt(hp) : 0);

      const dist = this.ray.distance - 0.35 - bump + gap;
      let x = T.SUSP_REST + WHEEL_R - dist;
      if (x <= 0) {
        w.x = 0;
        w.len = T.SUSP_REST;
        w.omega = damp(w.omega, this.speed / WHEEL_R, 3, dt);
        w.spin += w.omega * dt;
        continue;
      }
      grounded++;
      w.grounded = true;
      w.contact.copy(hp);
      const rate2 = clamp((x - w.x) / dt, -6, 6);
      w.x = x;
      w.len = clamp(T.SUSP_REST - x, 0.02, T.SUSP_REST);
      let N = T.SUSP_K * x + T.SUSP_C * rate2;
      if (x > 0.36) {
        N += 130000 * (x - 0.36);
        if (rate2 > 2.2 && this.time - (this.lastBottom ?? -9) > 0.8) {
          this.lastBottom = this.time;
          this.bus.emit('bottom', {});
        }
      }
      N = clamp(N, 0, 30000);
      w.load = N;

      // contact patch frame
      const cs = w.front ? Math.cos(this.steer) : 1;
      const sn = w.front ? Math.sin(this.steer) : 0;
      // forward rotated left by steer: fwd*cos - right*sin
      v1.set(fwd.x * cs - right.x * sn, fwd.y * cs - right.y * sn, fwd.z * cs - right.z * sn);
      const vn = v1.dot(n);
      v1.set(v1.x - n.x * vn, v1.y - n.y * vn, v1.z - n.z * vn);
      v1.normalize(); // rolling direction
      v1.cross(n, v2); // side direction (right)
      rel.set(hp.x - b.position.x, hp.y - b.position.y, hp.z - b.position.z);
      this.velocityAt(rel, v3);
      if (onBridge) v3.y -= this.ray.body.velocity.y;
      const vLong = v3.dot(v1);
      const vLat = v3.dot(v2);

      let mu = S.grip * (1 - CONFIG.weather.RAIN_GRIP_LOSS * wet * (type === SURF.wetrock ? 0.5 : 1));
      let muLat = mu;
      if (hold) mu = muLat = Math.max(mu, T.HOLD_GRIP); // locked wheels dig in: a parked truck stays parked, on wet grass too
      if (slide && !w.front) muLat *= T.HANDBRAKE_REAR_GRIP;

      const alpha = Math.atan2(vLat, Math.abs(vLong) + 0.9);
      let Fy = -N * muLat * Math.sin(1.35 * Math.atan(T.TIRE_STIFFNESS * alpha));
      const share = (T.MASS * 0.25) / dt;
      Fy = clamp(Fy, -Math.abs(vLat) * share * 0.6, Math.abs(vLat) * share * 0.6);

      const axle = w.front ? T.FRONT_DRIVE / 2 : (1 - T.FRONT_DRIVE) / 2;
      let Fx = drive * axle;
      let bf = brake / 4;
      if (input.handbrake && (hold || !w.front)) bf = T.BRAKE_FORCE * 0.42;
      if (!input.handbrake || hold) bf = Math.min(bf, mu * N * T.BRAKE_GRIP); // leave the tyres something to steer with
      if (bf > 0) Fx -= clamp(vLong * share * 0.6, -bf, bf);
      const demand = Math.abs(Fx) / Math.max(1, mu * N);
      const drag = S.drag * (1 + CONFIG.weather.RAIN_MUD_DRAG * wet) + 4;
      const limit = mu * N;
      const mag = Math.hypot(Fx, Fy);
      if (mag > limit) {
        Fx *= limit / mag;
        Fy *= limit / mag;
      }
      Fx -= clamp(drag * vLong, -Math.abs(vLong) * share * 0.4, Math.abs(vLong) * share * 0.4);

      const spinning = drive !== 0 && demand > 1 ? clamp(demand - 1, 0, 1.5) : 0;
      w.slip = Math.max(spinning, clamp((Math.abs(vLat) - 1.2) / 4, 0, 1), input.handbrake && !w.front ? clamp(Math.abs(vLong) / 8, 0, 1) : 0);
      spinSum += spinning;
      skidSum += w.slip;
      const targetOmega = input.handbrake && !w.front ? 0 : vLong / WHEEL_R + spinning * 26 * Math.sign(drive);
      w.omega = damp(w.omega, targetOmega, 14, dt);
      w.spin += w.omega * dt;

      // suspension pushes along the ground normal, tyres push along the ground
      force.set(n.x * N, n.y * N, n.z * N);
      b.applyForce(force, rel);
      if (onBridge) {
        const pb = this.ray.body;
        pb.applyForce(v3.set(-force.x, -force.y, -force.z), v2.set(hp.x - pb.position.x, 0, hp.z - pb.position.z));
        v1.cross(n, v2);
      }
      force.set(v1.x * Fx + v2.x * Fy, v1.y * Fx + v2.y * Fy, v1.z * Fx + v2.z * Fy);
      const lift = (1 - T.ROLL_INFLUENCE) * WHEEL_R * 1.4;
      rel.set(rel.x + up.x * lift, rel.y + up.y * lift, rel.z + up.z * lift);
      b.applyForce(force, rel);
    }

    this.braking = grounded > 0 && (brake > 0 || input.handbrake);
    this.airTime = grounded === 0 && up.y > 0.5 ? this.airTime + dt : 0; // lying on its roof is not flying
    if (grounded > 0 && this.grounded === 0 && this.lastAir > 0.18) this.bus.emit('land', { air: this.lastAir });
    if (grounded === 0) this.lastAir = this.airTime;
    this.grounded = grounded;
    this.wheelspin = damp(this.wheelspin, spinSum / 4, 8, dt);
    this.skid = damp(this.skid, skidSum / 4, 8, dt);
    if (grounded) {
      let bi = 0;
      for (let i = 1; i < counts.length; i++) if (counts[i] > counts[bi]) bi = i;
      if (counts[SURF.mudhole]) bi = SURF.mudhole;
      this.surface = bi;
    }
    // in the air it turns to meet the ground it will land on, instead of tipping onto its nose
    if (grounded === 0 && up.y > 0.4 && !this.nearBridge && this.airTime > 0) {
      const A = T.AIR;
      const at = (t) => this.road.heightAt(b.position.x + b.velocity.x * t, b.position.z + b.velocity.z * t);
      const run = Math.hypot(b.velocity.x, b.velocity.z) * 0.2;
      const along = Math.sign(b.velocity.dot(fwd)) || 1;
      const want = run > 0.3 ? clamp(Math.atan2(at(A.AHEAD + 0.1) - at(A.AHEAD - 0.1), run) * along, -0.6, 0.6) : 0;
      const turn = T.MASS * 2.3 * (A.LEVEL * (want - Math.asin(clamp(fwd.y, -1, 1))) - A.CALM * b.angularVelocity.dot(right));
      b.torque.x += right.x * turn;
      b.torque.y += right.y * turn;
      b.torque.z += right.z * turn;
    }
    // the ground rises just ahead of the nose: it rides up over it, like a ski, instead of into it
    const K = T.SKI;
    if (b.velocity.dot(fwd) > K.FROM && up.y > 0.6 && !this.nearBridge) {
      b.quaternion.vmult(NOSE, rel);
      const x = b.position.x + rel.x;
      const z = b.position.z + rel.z;
      const run = Math.hypot(b.velocity.x, b.velocity.z) * K.AHEAD;
      const ground = this.road.heightAt(x + b.velocity.x * K.AHEAD, z + b.velocity.z * K.AHEAD);
      const deep = ground + K.CLEAR - (b.position.y + rel.y + b.velocity.y * K.AHEAD);
      if (deep > 0 && ground - this.road.heightAt(x, z) < run * K.STEEPEST) b.applyForce(force.set(0, T.MASS * K.LIFT * Math.min(deep, K.MOST), 0), rel);
    }
    // wedged somewhere with the pedal down: it rocks, grunts and works itself free toward the road
    const push = Math.abs(input.throttle) > 0.4 && sp < 0.9 && up.y > 0.6 && !input.handbrake;
    this.strain = clamp((this.strain || 0) + (push ? dt : -dt * 1.4), 0, 1.4);
    const help = clamp((this.strain - 0.5) / 0.7, 0, 1);
    if (help > 0 && Math.abs(input.throttle) > 0.1) {
      const F = T.UNSTICK_FORCE * help * Math.sign(input.throttle);
      const lat = this.roadLat || 0;
      const c = this.road.pointAt(this.roadS, 0);
      const e = this.road.pointAt(this.roadS, 1);
      const S = -clamp(lat / 3, -1, 1) * T.UNSTICK_FORCE * 0.8 * help;
      b.applyForce(force.set(fwd.x * F + (e.x - c.x) * S, fwd.y * F + T.MASS * 3 * help, fwd.z * F + (e.z - c.z) * S));
      // nose or tail dug into a slope: the earth holds it from both sides, so it heaves itself out
      if (b.world.contacts.some((c) => (c.bi === b && c.bj.collisionFilterGroup === GROUP.GROUND) || (c.bj === b && c.bi.collisionFilterGroup === GROUP.GROUND))) {
        b.position.y += T.HEAVE * help * dt;
        b.velocity.y = Math.max(b.velocity.y, 0);
        this.dug = 1;
      }
    }
    // out of the hole, not onto its side: for a second it is kept from rolling
    if (this.dug > 0) {
      this.dug -= dt;
      const roll = (up.x * fwd.z - up.z * fwd.x) * T.STEADY * T.MASS - b.angularVelocity.dot(fwd) * T.STEADY_CALM * T.MASS;
      b.torque.x += fwd.x * roll;
      b.torque.y += fwd.y * roll;
      b.torque.z += fwd.z * roll;
    }
    // the log along the edge of a bridge rubs each wheel back toward the planks
    this.rubbing = 0;
    const B = CONFIG.bridge;
    const bridge = this.nearBridge && up.y > 0.6 && this.road.bridgeAt(this.roadS ?? 0, B.KERB_REACH);
    if (bridge) {
      const c = this.road.pointAt(this.roadS, 0);
      const e = this.road.pointAt(this.roadS, 1);
      const ox = e.x - c.x; // across the road
      const oz = e.z - c.z;
      const ax = Math.sin(c.heading); // along it
      const az = Math.cos(c.heading);
      for (const w of this.wheels) {
        b.quaternion.vmult(w.local, rel);
        const lat = (this.roadLat || 0) + rel.x * ox + rel.z * oz;
        const before = Math.abs(this.roadS + rel.x * ax + rel.z * az - bridge.s) - bridge.len / 2;
        if (before > B.KERB_REACH) continue;
        const pen = Math.abs(lat) + 0.13 - (B.HALF_WIDTH - B.KERB_IN + Math.max(0, before) * B.KERB_FLARE);
        if (pen <= 0 || pen > B.KERB_OVER) continue;
        const side = Math.sign(lat);
        this.velocityAt(rel, v3);
        const out = (v3.x * ox + v3.z * oz) * side;
        const F = -side * clamp(pen * B.KERB_K + out * B.KERB_C, 0, B.KERB_MAX);
        rel.y = 0; // low on the wheel, but it must not trip the truck
        b.applyForce(force.set(ox * F, 0, oz * F), rel);
        this.rubbing = Math.max(this.rubbing, clamp(pen / 0.15, 0, 1));
      }
    }
    // air drag
    const ad = 0.9 * this.absSpeed;
    b.applyForce(force.set(-b.velocity.x * ad, -b.velocity.y * ad, -b.velocity.z * ad));

    // rpm for the audio: three tired gears
    const gearSpan = 6.2;
    const inGear = (sp % gearSpan) / gearSpan;
    const gear = Math.min(2, Math.floor(sp / gearSpan));
    const base = sp < 0.5 ? 0.12 : 0.28 + inGear * 0.5 - gear * 0.03;
    const targetRpm = clamp(base + Math.abs(this.throttle) * 0.2 + this.wheelspin * 0.5, 0.1, 1.1);
    this.rpm = damp(this.rpm, targetRpm, 7, dt);
  }

  /** Move the visible truck between the last two physics steps. */
  render(alpha) {
    const b = this.body;
    const m = this.mesh.root;
    m.position.set(
      lerp(b.previousPosition.x, b.position.x, alpha),
      lerp(b.previousPosition.y, b.position.y, alpha),
      lerp(b.previousPosition.z, b.position.z, alpha),
    );
    m.quaternion.set(b.previousQuaternion.x, b.previousQuaternion.y, b.previousQuaternion.z, b.previousQuaternion.w);
    qb.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    m.quaternion.slerp(qb, alpha);
    this.wheels.forEach((w, i) => {
      const g = this.mesh.wheels[i];
      g.position.set(w.local.x, w.local.y - w.len, w.local.z);
      g.rotation.set(0, w.front ? this.steer : 0, 0);
      g.children[0].rotation.x = -w.spin;
    });
    this.mesh.steering.rotation.z = this.steer * 3;
  }
}
const qb = new THREE.Quaternion();

/* ---------- the model: a tired old pickup, built from code ---------- */
const PAINT = { BLUE: '#5dbbd8', BLUE_D: '#479fc6', WHITE: '#fbf3dc' };
const DARK = '#2d2742';
const CHROME = '#b9cdf0';
const WOOD = '#d79a5e';
const WOOD_D = '#a9683f';
const LAMP = '#fff7c4';

// Forty years of paint: rust eats up from the sills, and the bottom never quite gets washed.
const truckPaint = toon({
  vertexColors: true,
  noise: true,
  albedo: /* glsl */ `
    float isPaint = step(0.14, diffuseColor.b) * step(0.2, diffuseColor.g);
    float n = vn(vec2(vO.z * 5.0 + vO.x * 2.0, vO.y * 9.0)) * 0.62 + vn(vec2(vO.z * 15.0, vO.y * 17.0 + vO.x * 9.0)) * 0.38;
    float at = 0.6 + vO.y * 0.34;
    vec3 rust = n > at + 0.09 ? ${glsl('#a5452c')} : ${glsl('#d8713c')};
    diffuseColor.rgb = mix(diffuseColor.rgb, rust, isPaint * step(at, n));
    float dirt = step(vO.y + (n - 0.5) * 0.5, -0.02);
    diffuseColor.rgb = mix(diffuseColor.rgb, ${glsl('#c08a5c')}, dirt * 0.55);
  `,
});

/** The hero truck, or with other paint and signs, somebody else's. */
export function buildTruckMesh({ BLUE, BLUE_D, WHITE, sign, motto } = { ...PAINT, sign: 'CARGA PRECIOSA', motto: 'Dios es mi copiloto' }) {
  const root = new THREE.Group();
  const m = new Model();
  const S = 4; // smoothness of the rounded panels
  // frame
  m.box(DARK, 1.1, 0.16, 4.5, 0, -0.06, 0);
  m.box(DARK, 1.5, 0.14, 0.14, 0, -0.2, -1.58);
  m.box(DARK, 1.5, 0.14, 0.14, 0, -0.2, 1.4);
  // long round nose between two fat fenders
  m.rbox(BLUE, 1.2, 0.62, 1.42, 0.26, 0, 0.27, -1.9, 0.03, 0, 0, S);
  m.sphere(BLUE, 1, 0, 0.4, -1.85, [0.5, 0.24, 0.72], 20);
  m.rbox(BLUE_D, 0.07, 0.05, 1.3, 0.02, 0, 0.635, -1.85, 0.03);
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) m.box(DARK, 0.02, 0.035, 0.24, s * 0.605, 0.44 - i * 0.07, -1.62 + i * 0.02, 0.1); // louvres
    const f = s < 0 ? BLUE : WHITE; // one fender came off a different truck
    m.sphere(f, 1, s * 0.76, 0.12, -1.66, [0.25, 0.37, 0.74], 22);
    m.sphere(f, 1, s * 0.74, 0.2, -2.08, [0.22, 0.24, 0.4], 18);
    m.cyl(CHROME, 0.175, 0.15, 0.1, s * 0.73, 0.27, -2.43, Math.PI / 2, 0, 0, 20);
    m.sphere(LAMP, 0.15, s * 0.73, 0.27, -2.45, [1, 1, 0.55], 16);
    m.rbox(BLUE_D, 0.3, 0.07, 1.35, 0.03, s * 0.86, -0.18, -0.55); // running board
  }
  // grille: five bars, one missing
  m.rbox(DARK, 1.0, 0.44, 0.1, 0.05, 0, 0.12, -2.56);
  for (const y of [-0.05, 0.05, 0.25]) m.rbox(CHROME, 0.98, 0.055, 0.1, 0.02, 0, y, -2.6);
  m.rbox(CHROME, 0.5, 0.055, 0.1, 0.02, -0.24, 0.15, -2.6);
  m.rbox(CHROME, 1.9, 0.2, 0.16, 0.07, 0, -0.17, -2.66, 0, 0, 0.03, S);
  // cab with a round roof
  m.rbox(BLUE, 1.74, 0.66, 1.24, 0.17, 0, 0.27, -0.87, 0, 0, 0, S);
  m.rbox(WHITE, 1.62, 0.24, 1.18, 0.11, 0, 1.12, -0.83, 0, 0, 0, S);
  m.rbox(BLUE, 1.6, 0.16, 1.14, 0.07, 0, 1.02, -0.83, 0, 0, 0, S);
  for (const s of [-1, 1]) {
    m.rbox(BLUE, 0.1, 0.62, 0.1, 0.03, s * 0.75, 0.8, -1.36, 0.22);
    m.rbox(BLUE, 0.1, 0.56, 0.16, 0.04, s * 0.76, 0.8, -0.34);
    m.rbox(s > 0 ? '#ffce5c' : BLUE_D, 0.05, 0.5, 0.82, 0.02, s * 0.868, 0.3, -0.86); // the yellow door is a replacement
    for (const z of [-1.28, -0.44]) m.box(DARK, 0.02, 0.5, 0.018, s * 0.886, 0.3, z);
    m.box(DARK, 0.02, 0.018, 0.84, s * 0.886, 0.06, -0.86);
    m.rbox(CHROME, 0.05, 0.04, 0.17, 0.01, s * 0.91, 0.42, -0.58);
    m.rbox(CHROME, 0.05, 0.2, 0.15, 0.02, s * 1.06, 0.72, -1.3);
    m.box(DARK, 0.22, 0.03, 0.03, s * 0.95, 0.62, -1.3);
  }
  m.box(BLUE, 0.05, 0.56, 0.06, 0, 0.84, -1.37, 0.22); // split windscreen
  m.box(BLUE, 1.52, 0.07, 0.1, 0, 0.6, -1.44);
  // seat, driver silhouette is a separate mesh
  m.box('#7a4b38', 1.4, 0.5, 0.16, 0, 0.62, -0.42);
  // bed
  m.box(BLUE_D, 1.86, 0.1, 2.62, 0, BED.floor - 0.06, 1.01);
  for (let i = -4; i <= 4; i++) m.box(i % 2 ? WOOD : WOOD_D, 0.17, 0.03, 2.5, i * 0.185, BED.floor + 0.005, 1.01);
  for (const s of [-1, 1]) {
    m.rbox(BLUE, 0.1, 0.34, 2.62, 0.03, s * 0.92, BED.floor + 0.13, 1.01);
    for (const z of [-0.18, 0.6, 1.4, 2.2]) m.box(WOOD_D, 0.07, 0.5, 0.08, s * 0.92, BED.floor + 0.27, z);
    m.box(WOOD, 0.045, 0.12, 2.56, s * 0.93, BED.floor + 0.44, 1.01, 0.008 * s);
    // rear wheel arch
    m.sphere(BLUE, 1, s * 0.93, 0.02, 1.4, [0.17, 0.42, 0.66], 22);
    m.box(DARK, 0.3, 0.32, 0.03, s * 0.82, -0.16, 1.98); // mud flaps
  }
  m.box(BLUE, 1.86, 0.36, 0.08, 0, BED.floor + 0.13, 2.32); // tailgate
  m.box(WOOD, 1.86, 0.1, 0.05, 0, BED.floor + 0.44, 2.32);
  m.box('#b3261e', 0.14, 0.14, 0.04, -0.84, 0.12, 2.37);
  m.box('#b3261e', 0.14, 0.14, 0.04, 0.84, 0.12, 2.37);
  m.rbox(CHROME, 1.8, 0.12, 0.1, 0.04, 0, -0.1, 2.42, 0, 0, -0.03);
  m.cyl('#555', 0.045, 0.045, 0.5, 0.6, -0.22, 2.3, Math.PI / 2);
  const body = m.mesh(truckPaint);
  root.add(body);

  // glass
  const glass = toon({ color: '#5fe3e6', transparent: true, opacity: 0.55, side: THREE.DoubleSide, bands: [-0.9, 0.2] });
  glass.userData.own = true;
  const wind = new THREE.Mesh(new THREE.PlaneGeometry(1.46, 0.52), glass);
  wind.position.set(0, 0.85, -1.36);
  wind.rotation.set(0.22, Math.PI, 0, 'YXZ');
  root.add(wind);
  const back = new THREE.Mesh(new THREE.PlaneGeometry(1.44, 0.46), glass);
  back.position.set(0, 0.86, -0.29);
  root.add(back);

  // driver: calm, moustache, seen it all
  const d = new Model();
  d.sphere('#b07a50', 0.17, -0.38, 0.86, -0.74);
  d.rbox('#f0e6cf', 0.44, 0.4, 0.26, 0.1, -0.38, 0.5, -0.72);
  d.cyl('#e5cf94', 0.29, 0.29, 0.03, -0.38, 0.97, -0.74, 0, 0, 0, 18);
  d.cyl('#e5cf94', 0.12, 0.16, 0.15, -0.38, 1.04, -0.74);
  d.box('#2b1a12', 0.16, 0.04, 0.05, -0.38, 0.8, -0.9);
  root.add(d.mesh());
  const st = new Model();
  st.add(new THREE.TorusGeometry(0.16, 0.022, 6, 18), DARK);
  st.box(DARK, 0.3, 0.03, 0.02, 0, 0, 0);
  const steering = new THREE.Group();
  steering.add(st.mesh(paint, false));
  steering.position.set(-0.38, 0.62, -1.12);
  root.add(steering);

  // the hen on the roof: the only passenger who has never fallen
  const h = new Model();
  h.sphere('#c65b2e', 0.15, 0, 0.14, 0, [0.85, 0.85, 1.15]);
  h.sphere('#c65b2e', 0.085, 0, 0.3, 0.13);
  h.cone('#8e3b1c', 0.09, 0.24, 0, 0.26, -0.17, -0.9);
  h.box('#d8231f', 0.025, 0.07, 0.09, 0, 0.395, 0.12);
  h.cone('#eab23a', 0.03, 0.07, 0, 0.3, 0.235, Math.PI / 2);
  h.sphere('#111', 0.014, 0.06, 0.32, 0.185);
  h.sphere('#111', 0.014, -0.06, 0.32, 0.185);
  const hen = new THREE.Group();
  hen.add(h.mesh());
  hen.position.set(0.42, 1.2, -0.72);
  root.add(hen);

  // wheels
  const wheels = [];
  const wm = new Model();
  wm.cyl('#352e4a', WHEEL_R, WHEEL_R, 0.27, 0, 0, 0, 0, 0, Math.PI / 2, 22);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    wm.box('#262038', 0.28, 0.05, 0.09, 0, Math.sin(a) * WHEEL_R, Math.cos(a) * WHEEL_R, -a);
  }
  wm.cyl(CHROME, 0.21, 0.21, 0.285, 0, 0, 0, 0, 0, Math.PI / 2, 16);
  wm.cyl('#e8f0ff', 0.09, 0.09, 0.3, 0, 0, 0, 0, 0, Math.PI / 2, 10);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    wm.box('#7f93c4', 0.29, 0.05, 0.05, 0, Math.sin(a) * 0.15, Math.cos(a) * 0.15);
  }
  const geo = wm.geometry();
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group();
    const mesh = new THREE.Mesh(geo, paint);
    mesh.castShadow = true;
    g.add(mesh);
    root.add(g);
    wheels.push(g);
  }

  if (typeof document !== 'undefined') {
    root.add(signPlane(sign, 1.6, 0.27, '#fff3d0', null, 0, BED.floor + 0.14, 2.372, 0, 'Shrikhand'));
    const top = signPlane(motto, 1.4, 0.13, '#f7e9b8', null, 0, 1.055, -1.405, Math.PI, 'Shrikhand');
    root.add(top);
  }
  return { root, wheels, steering, hen, body };
}

export function signPlane(text, w, h, color, bg, x, y, z, ry = 0, font = 'Barlow Condensed', weight = 700, see = false) {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = Math.round((1024 * h) / w);
  const g = c.getContext('2d');
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = color;
    g.lineWidth = c.height * 0.05;
    g.strokeRect(c.height * 0.08, c.height * 0.08, c.width - c.height * 0.16, c.height * 0.84);
  }
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  let size = c.height * 0.74;
  do {
    g.font = `${font === 'Shrikhand' ? 400 : weight} ${size}px "${font}", Georgia, serif`;
    size *= 0.95;
  } while (g.measureText(text).width > c.width * 0.92);
  g.fillText(text, c.width / 2, c.height * 0.54);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const mat = toon({ map: t, see, transparent: !bg, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  mat.userData.own = true;
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
  m.position.set(x, y, z);
  m.rotation.y = ry;
  return m;
}
