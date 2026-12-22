import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG, GROUP, SURF } from './config.js';
import { Rng, Model, clamp, damp, lerp, setFilter, paint, angDiff } from './util.js';
import { buildCharacter, newPose, poseRig } from './Characters.js';
import { Ragdoll } from './Passengers.js';

/**
 * Everything on the road that is not road: boulders, fallen trees, neighbours on foot, donkeys,
 * a horse cart, motorcycles, and the odd rockfall.
 * House rule: people and animals always get out of it fine. Only dignity is lost.
 */
const T1 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const E1 = new THREE.Euler();
const f = new CANNON.Vec3();

export class Obstacles {
  constructor({ world, road, dir, truck, materials, group, bus, seed, only }) {
    Object.assign(this, { world, road, dir, truck, materials, group, bus });
    this.rng = new Rng(seed + 977);
    this.items = [];
    this.time = 0;
    this.honk = 0;
    this.taken = [];
    const E = CONFIG.events;
    const count = ([a, b]) => this.rng.int(a, b);
    const want = only ?? {
      cart: count(E.CARTS),
      log: count(E.LOGS),
      rockfall: count(E.ROCKFALLS),
      donkey: count(E.DONKEYS),
      moto: count(E.MOTOS),
      boulder: count(E.BOULDERS),
      pedestrian: count(E.PEDESTRIANS),
    };
    for (const kind in want) for (let i = 0; i < want[kind]; i++) this._place(kind);
  }

  _spot(gap, { minHalfWidth = 0, straight = true, soft = false } = {}) {
    const road = this.road;
    const town = CONFIG.road.TOWN_RUN;
    for (let i = 0; i < 90; i++) {
      const s = this.rng.int(town + 34, road.n - town - 26);
      if (straight && road.kind[s] !== 'l') continue;
      if (road.hw[s] < minHalfWidth) continue;
      if (road.bridgeAt(s, 13)) continue;
      if (this.taken.some((t) => Math.abs(t.s - s) < (soft ? 9 : Math.max(gap, t.gap)))) continue;
      this.taken.push({ s, gap: soft ? 9 : gap });
      return s;
    }
    return null;
  }

  _place(kind) {
    const s = {
      cart: () => this._spot(60, { minHalfWidth: 3 }),
      log: () => this._spot(34, { minHalfWidth: 3.1 }),
      rockfall: () => this._spot(40),
      donkey: () => this._spot(30, { minHalfWidth: 3 }),
      moto: () => this._spot(26),
      boulder: () => this._spot(26, { minHalfWidth: 3 }),
      pedestrian: () => this._spot(12, { straight: false, soft: true }),
    }[kind]();
    if (s === null) return;
    this[kind](s);
  }

  // which side of the road is the mountain on?
  _uphillSide(s) {
    const a = this.road.pointAt(s, 9);
    const b = this.road.pointAt(s, -9);
    return this.road.heightAt(a.x, a.z) > this.road.heightAt(b.x, b.z) ? 1 : -1;
  }

  /* ---------- still things ---------- */
  boulder(s, latIn) {
    const rng = this.rng;
    const r = rng.range(0.42, 0.68);
    const lat = latIn ?? rng.sign() * rng.range(0.75, this.road.hw[s] - 0.5);
    const p = this.road.pointAt(s, lat);
    const it = this._boulderBody(r, p.x, this.road.heightAt(p.x, p.z) + r * 0.92, p.z);
    it.s = s;
    return it;
  }
  _boulderBody(r, x, y, z) {
    const rng = this.rng;
    const body = new CANNON.Body({ mass: 620 * r * r * r * 3, material: this.materials.boulder });
    body.addShape(new CANNON.Sphere(r));
    setFilter(body, GROUP.PROP, -1);
    body.position.set(x, y, z);
    body.previousPosition.copy(body.position);
    body.angularDamping = 0.25;
    body.allowSleep = true;
    body.sleepSpeedLimit = 0.25;
    body.sleepTimeLimit = 0.6;
    const geo = new THREE.IcosahedronGeometry(r * 1.06, 1);
    const pos = geo.attributes.position;
    const seed = rng.range(0, 99);
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const pz = pos.getZ(i);
      const k = 1 + 0.12 * Math.sin(px * 7 + seed) * Math.cos(pz * 6 - py * 5 + seed);
      pos.setXYZ(i, px * k, py * k, pz * k);
    }
    geo.computeVertexNormals();
    const mesh = new Model().add(geo, rng.pick(['#a98a66', '#96765a', '#b79a74'])).mesh();
    this.group.add(mesh);
    const it = { kind: 'boulder', body, mesh, active: false, x, z, r };
    this.items.push(it);
    return it;
  }

  /** A rock under the truck shoots out sideways instead of leaving it stranded on top. */
  _squirt(b, r) {
    const t = this.truck;
    const dx = b.position.x - t.body.position.x;
    const dy = b.position.y - t.body.position.y;
    const dz = b.position.z - t.body.position.z;
    if (dx * dx + dy * dy + dz * dz > 8 || t.up.y < 0.6) return;
    const x = dx * t.right.x + dy * t.right.y + dz * t.right.z;
    const y = dx * t.up.x + dy * t.up.y + dz * t.up.z;
    const z = dx * t.fwd.x + dy * t.fwd.y + dz * t.fwd.z;
    if (Math.abs(x) > 0.95 || Math.abs(z) > 2.5 || y > 0) return;
    const side = (x >= 0 ? 1 : -1) * (2.4 + r);
    b.wakeUp();
    b.velocity.x += (t.right.x * side - b.velocity.x) * 0.2;
    b.velocity.z += (t.right.z * side - b.velocity.z) * 0.2;
  }

  /** A log wedged under the belly stops being a jack: the truck grinds over it. */
  _rollOver(it) {
    const t = this.truck;
    if (!it.under) {
      if ((t.strain || 0) < 0.5 || !this.world.contacts.some((c) => (c.bi === it.body && c.bj === t.body) || (c.bj === it.body && c.bi === t.body))) return;
      it.under = true;
      setFilter(it.body, GROUP.PROP, ~GROUP.TRUCK);
    } else {
      it.body.pointToLocalFrame(t.body.position, this._lp || (this._lp = new CANNON.Vec3()));
      if (Math.abs(this._lp.x) < 3.4) return; // still across it
      it.under = false;
      setFilter(it.body, GROUP.PROP, -1);
    }
  }

  log(s) {
    const rng = this.rng;
    const hw = this.road.hw[s];
    const side = this._uphillSide(s);
    // fell from the uphill side, leaves a truck-and-a-bit gap on the cliff side
    const tip = -side * (hw - 3.05);
    const root = side * (hw + 3);
    const a = this.road.pointAt(s, root);
    const b = this.road.pointAt(s + rng.range(-1.2, 1.2), tip);
    const ya = this.road.heightAt(a.x, a.z) + 0.3;
    const yb = this.road.heightAt(b.x, b.z) + 0.24;
    const len = Math.hypot(a.x - b.x, a.z - b.z, ya - yb);
    const m = new Model();
    m.cyl('#7a5233', 0.2, 0.3, len, 0, 0, 0, Math.PI / 2, 0, 0, 10);
    m.cyl('#d9b27c', 0.2, 0.2, 0.02, 0, 0, len / 2 + 0.005, Math.PI / 2, 0, 0, 10);
    for (let i = 0; i < 9; i++) {
      const z = rng.range(-0.1, 0.48) * len;
      const an = rng.range(0, Math.PI * 2);
      m.cyl('#6b472c', 0.03, 0.05, 0.9, Math.cos(an) * 0.4, Math.abs(Math.sin(an)) * 0.4, z, 0, 0, an - Math.PI / 2, 6);
      m.cone(rng.pick(['#3f7d43', '#4c8f4a', '#356e3c']), 0.34, 0.8, Math.cos(an) * 0.75, Math.abs(Math.sin(an)) * 0.6 + 0.1, z, rng.range(-1, 1), 0, rng.range(-1, 1), 7);
    }
    const mesh = m.mesh();
    mesh.position.set((a.x + b.x) / 2, (ya + yb) / 2, (a.z + b.z) / 2);
    mesh.lookAt(b.x, yb, b.z);
    this.group.add(mesh);
    // heavy, but a truck can shove it aside: a jolt, never a wall
    const body = new CANNON.Body({ mass: CONFIG.mass.LOG, material: this.materials.boulder });
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.24, 0.3, len / 2)));
    body.linearDamping = 0.55;
    body.angularDamping = 0.6;
    body.allowSleep = true;
    body.sleepSpeedLimit = 0.3;
    body.sleep();
    setFilter(body, GROUP.PROP, -1);
    body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
    body.quaternion.set(mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w);
    body.updateAABB();
    this.items.push({ kind: 'log', body, mesh, active: false, x: mesh.position.x, z: mesh.position.z, s, still: true, tip, r: 0.3 });
  }

  rockfall(s) {
    this.items.push({ kind: 'rockfall', s, x: 0, z: 0, trigger: true, side: this._uphillSide(s) });
  }

  /* ---------- people ---------- */
  pedestrian(s, latIn) {
    const rng = this.rng;
    const rig = buildCharacter('walker', rng);
    this.group.add(rig.root);
    const side = rng.sign();
    this.items.push({
      kind: 'pedestrian',
      rig,
      pose: newPose(),
      s,
      side,
      lat: latIn ?? side * (this.road.hw[s] - rng.range(0.3, 1.1)),
      vs: rng.sign() * rng.range(0.8, 1.3),
      phase: rng.range(0, 6),
      hop: 0,
      yaw: 0,
      mode: 'walk',
      pos: new THREE.Vector3(),
    });
  }

  /* ---------- animals ---------- */
  donkey(s, latIn) {
    const rng = this.rng;
    const mesh = buildDonkey(rng, rng.chance(0.6));
    this.group.add(mesh.root);
    const body = this._walker(CONFIG.mass.DONKEY);
    for (const z of [-0.42, 0, 0.42]) body.addShape(new CANNON.Sphere(0.36), new CANNON.Vec3(0, 0.75, z));
    setFilter(body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
    const it = {
      kind: 'donkey',
      model: mesh,
      body,
      s,
      lat: latIn ?? rng.range(-0.9, 0.9),
      yawOff: rng.sign() * rng.range(1.1, 1.9),
      mode: 'stand',
      wait: 0,
      honks: 0,
      t: rng.range(0, 9),
      kick: 0,
      side: rng.sign(),
      active: false,
      patience: rng.int(1, 3),
    };
    body.addEventListener('collide', (e) => {
      if (e.body !== this.truck.body || it.mode === 'leave') return;
      it.mode = 'leave';
      it.kick = 1;
      it.leaveT = 0;
      this.bus.emit('donkey', { pos: body.position, text: '¡IIIH-AAAH!' });
    });
    this.items.push(it);
  }

  cart(s) {
    const mesh = buildCart(this.rng);
    this.group.add(mesh.root);
    const driver = buildCharacter('farmer', this.rng);
    this.group.add(driver.root);
    const body = this._walker(CONFIG.mass.HORSE_AND_CART);
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.62, 0.45, 0.95)), new CANNON.Vec3(0, 0.8, -0.95));
    body.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 0.95, 1.0));
    body.addShape(new CANNON.Sphere(0.4), new CANNON.Vec3(0, 0.95, 1.7));
    setFilter(body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
    const it = { kind: 'cart', model: mesh, driver, pose: newPose(), body, s, lat: 0, side: this._uphillSide(s), speed: 1.5, t: 0, grump: 0, active: false, mode: 'go' };
    body.addEventListener('collide', (e) => {
      if (e.body === this.truck.body && it.grump <= 0) {
        it.grump = 3;
        this.bus.emit('shout', { pos: body.position, text: '¡Oiga, hay fila!', voice: 0.7 });
      }
    });
    this.items.push(it);
  }

  moto(s) {
    const rng = this.rng;
    const mesh = buildMoto(rng);
    this.group.add(mesh.root);
    const rider = buildCharacter('rider', rng);
    this.group.add(rider.root);
    const body = this._walker(CONFIG.mass.MOTO_AND_RIDER);
    body.addShape(new CANNON.Sphere(0.38), new CANNON.Vec3(0, 0.55, 0.45));
    body.addShape(new CANNON.Sphere(0.38), new CANNON.Vec3(0, 0.55, -0.45));
    setFilter(body, GROUP.PROP, GROUP.TRUCK);
    const it = { kind: 'moto', model: mesh, rider, pose: newPose(), body, s, lat: rng.range(-1.2, 1.2), speed: rng.range(5.5, 8), mode: 'wait', t: rng.range(0, 9), active: false, lean: 0, beep: 0 };
    body.addEventListener('collide', (e) => {
      if (e.body === this.truck.body && it.mode === 'ride') it.crash = true;
    });
    this.items.push(it);
  }

  _crashMoto(it) {
    it.mode = 'crashed';
    it.crash = false;
    const v = it.body.velocity.clone();
    const tv = this.truck.body.velocity;
    this.world.removeBody(it.body);
    it.active = false;
    const nb = new CANNON.Body({ mass: 90, material: this.materials.boulder });
    for (const z of [0.45, 0, -0.45]) nb.addShape(new CANNON.Sphere(0.3), new CANNON.Vec3(0, 0.45, z));
    setFilter(nb, GROUP.DEBRIS, GROUP.GROUND | GROUP.BRIDGE | GROUP.TRUCK);
    nb.position.copy(it.body.position);
    nb.quaternion.copy(it.body.quaternion);
    nb.velocity.set((v.x + tv.x) * 0.5, 2.5, (v.z + tv.z) * 0.5);
    nb.angularVelocity.set(this.rng.range(-3, 3), this.rng.range(-5, 5), 4);
    nb.previousPosition.copy(nb.position);
    nb.angularDamping = 0.3;
    this.world.addBody(nb);
    it.wreck = nb;
    const up = new CANNON.Vec3(v.x * 0.5 + tv.x * 0.6, 5.2, v.z * 0.5 + tv.z * 0.6);
    it.rider.setFace(true);
    it.rag = new Ragdoll({
      world: this.world,
      material: this.materials.ragdoll,
      rig: it.rider,
      velocity: up,
      spin: new CANNON.Vec3(this.rng.range(-4, 4), 2, this.rng.range(-4, 4)),
      rng: this.rng,
      mask: GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE,
    });
    this.bus.emit('motocrash', { pos: nb.position, rag: it.rag, text: '¡Mi moto!' });
  }

  /* ---------- simulation ---------- */
  horn() {
    this.honk = 0.5;
  }

  preStep(dt, truckS) {
    this.time += dt;
    this.honk = Math.max(0, this.honk - dt);
    const tp = this.truck.body.position;
    const R2 = CONFIG.world.ACTIVE_RADIUS ** 2;
    for (const it of this.items) {
      const ahead = (it.s - truckS) * this.dir; // metres in front of the truck
      it.ahead = ahead;
      switch (it.kind) {
        case 'boulder':
        case 'log': {
          const b = it.body;
          const x = it.still ? it.x : b.position.x;
          const z = it.still ? it.z : b.position.z;
          const near = (x - tp.x) ** 2 + (z - tp.z) ** 2 < R2;
          if (near !== it.active) {
            it.active = near;
            near ? this.world.addBody(b) : this.world.removeBody(b);
          }
          if (it.kind === 'log' && it.still && near && b.sleepState === CANNON.Body.AWAKE && b.velocity.lengthSquared() > 0.5) it.still = false;
          if (near && it.kind === 'boulder') this._squirt(b, it.r);
          if (near && it.kind === 'log') this._rollOver(it);
          if (near && !it.still) {
            const h = this.road.heightAt(b.position.x, b.position.z);
            if (b.position.y < h - 0.3) b.position.y = h + it.r;
          }
          break;
        }
        case 'rockfall':
          if (it.trigger && ahead < 17 + this.truck.absSpeed * 1.1 && ahead > 4) {
            it.trigger = false;
            this._rockfall(it);
          }
          break;
        case 'pedestrian':
          this._stepPedestrian(it, dt, ahead);
          break;
        case 'donkey':
          this._stepDonkey(it, dt, ahead);
          break;
        case 'cart':
          this._stepCart(it, dt, ahead);
          break;
        case 'moto':
          this._stepMoto(it, dt, ahead);
          break;
      }
    }
  }

  _rockfall(it) {
    const n = this.rng.int(3, 4);
    for (let i = 0; i < n; i++) {
      const s = it.s + (i - 1) * 3.2;
      const lat = it.side * (this.road.hw[it.s] + this.rng.range(6, 9));
      const p = this.road.pointAt(s, lat);
      const r = this.rng.range(0.28, 0.48);
      const b = this._boulderBody(r, p.x, this.road.heightAt(p.x, p.z) + r + 0.5 + i * 0.4, p.z);
      // they come to rest on the uphill half: there is always a way past, on the side with the drop
      const q = this.road.pointAt(s, it.side * this.road.hw[it.s] * 0.45);
      b.body.velocity.set((q.x - p.x) * 0.62, 0.5, (q.z - p.z) * 0.62);
      b.fresh = true;
    }
    const p = this.road.pointAt(it.s, 0);
    this.bus.emit('rockfall', { pos: new CANNON.Vec3(p.x, p.y + 3, p.z) });
  }

  /** Something that walks or rides under its own power but has real weight when it is hit. */
  _walker(mass) {
    const b = new CANNON.Body({ mass, material: this.materials.boulder, fixedRotation: true });
    b.allowSleep = false;
    b.linearDamping = 0;
    return b;
  }

  /** If something shoved it off its path, carry on from wherever it ended up. True while it is still sliding. */
  _shoved(it, dt) {
    if (!it.active) return false;
    const b = it.body;
    // the solver changed the speed it was walking at: it has been hit, so stop resisting at once
    if (it.cv && Math.hypot(b.velocity.x - it.cv[0], b.velocity.z - it.cv[1]) > 0.35) it.slideT = 1.2;
    if (!(it.slideT > 0)) return false;
    it.slideT -= dt;
    it.cv = null;
    // hooves and tyres dig in: friction, not magic, brings it to rest
    const v = Math.hypot(b.velocity.x, b.velocity.z);
    const k = v > 0 ? Math.max(0, v - 0.6 * CONFIG.world.GRAVITY * dt) / v : 0;
    if (v < 0.4) it.slideT = 0;
    const nx = b.position.x + b.velocity.x * k * dt;
    const nz = b.position.z + b.velocity.z * k * dt;
    b.velocity.set(b.velocity.x * k, (this.road.heightAt(nx, nz) - b.position.y) / dt, b.velocity.z * k);
    const q = this.road.project(nx, nz);
    it.s = q.s;
    it.lat = q.lat;
    return true;
  }

  _follow(it, dt, x, y, z, yaw, pitch = 0) {
    const b = it.body;
    // moving by velocity lets the solver trade momentum with whatever it meets
    b.velocity.set((x - b.position.x) / dt, (y - b.position.y) / dt, (z - b.position.z) / dt);
    if (b.velocity.length() > 30) {
      b.velocity.setZero();
      b.position.set(x, y, z);
    }
    b.quaternion.setFromEuler(pitch, yaw, 0, 'YXZ');
    b.angularVelocity.setZero();
    if (!it.active) {
      b.position.set(x, y, z);
      b.previousPosition.copy(b.position);
      b.velocity.setZero();
      this.world.addBody(b);
      it.active = true;
    }
    it.cv = [b.velocity.x, b.velocity.z];
  }
  _park(it) {
    if (it.active) {
      this.world.removeBody(it.body);
      it.active = false;
    }
  }

  _stepPedestrian(it, dt, ahead) {
    if (Math.abs(ahead) > 95) return;
    const road = this.road;
    const tl = this.truckLat ?? 0;
    const closing = ahead > -2 && ahead < 6 + this.truck.absSpeed * 1.25;
    const inWay = Math.abs(it.lat - tl) < 2.1;
    if (it.mode === 'walk') {
      it.s += it.vs * dt;
      if (road.bridgeAt(it.s, 3) || road.kind[clamp(Math.round(it.s), 0, road.n - 1)] === 't') it.vs *= -1;
      if ((closing && inWay) || (this.honk > 0 && ahead > 0 && ahead < 32 && inWay)) {
        it.mode = 'dive';
        it.hop = 0;
        it.from = it.lat;
        const hw = road.hw[Math.round(it.s)];
        const sd = it.lat === 0 ? it.side : Math.sign(it.lat - tl) || it.side;
        it.to = sd * (hw + 1.3);
        this.bus.emit('shout', { pos: { x: it.pos.x, y: it.pos.y + 1, z: it.pos.z }, text: this.rng.pick(['¡Eh, tranquilo!', '¡Jesús!', '¡Ay, bruto!', '¡Despacio, pues!']), voice: this.rng.range(0.7, 1.5) });
      }
    } else if (it.mode === 'dive') {
      it.hop += dt / 0.55;
      it.lat = lerp(it.from, it.to, clamp(it.hop, 0, 1));
      if (it.hop >= 1) it.mode = 'mad';
      it.madT = 0;
    } else {
      it.madT += dt;
      if (it.madT > 6) {
        it.mode = 'walk';
        it.vs = Math.abs(it.vs) * -this.dir;
      }
    }
  }

  _stepDonkey(it, dt, ahead) {
    if (Math.abs(ahead) > 70) return this._park(it);
    const road = this.road;
    it.t += dt;
    if (this._shoved(it, dt)) return;
    const hw = road.hw[clamp(Math.round(it.s), 0, road.n - 1)];
    if (it.mode === 'stand') {
      if (this.honk > 0.48 && ahead > -2 && ahead < 28) {
        it.honks++;
        if (it.honks >= it.patience) it.mode = 'amble';
        else this.bus.emit('donkey', { pos: it.body.position, text: '...', quiet: true });
      }
      if (ahead < 10 && ahead > 0 && this.truck.absSpeed < 2) {
        it.wait += dt;
        if (it.wait > 1.6) it.mode = 'amble';
      }
    } else {
      it.leaveT = (it.leaveT || 0) + dt;
      const sp = it.mode === 'leave' ? 3.4 : 1.5;
      const goal = it.side * (hw + 2.2);
      const d = goal - it.lat;
      it.lat += clamp(d, -sp * dt, sp * dt);
      it.yawOff = damp(it.yawOff, -it.side * Math.PI * 0.5, 5, dt);
      it.moving = Math.abs(d) > 0.05;
    }
    it.kick = Math.max(0, it.kick - dt * 1.4);
    const p = road.pointAt(it.s, it.lat);
    this._follow(it, dt, p.x, road.heightAt(p.x, p.z), p.z, p.heading + it.yawOff);
  }

  _stepCart(it, dt, ahead) {
    if (ahead > 75 || ahead < -45) return this._park(it);
    const road = this.road;
    it.t += dt;
    it.grump -= dt;
    if (this._shoved(it, dt)) return void (it.v = 0);
    const i = clamp(Math.round(it.s), 0, road.n - 1);
    const stop = road.bridgeAt(it.s + this.dir * 14, 4) || road.kind[clamp(i + this.dir * 12, 0, road.n - 1)] !== 'l';
    const sp = stop ? 0 : it.grump > 0 ? 3 : it.speed;
    it.v = damp(it.v || 0, sp, 2, dt);
    it.s += this.dir * it.v * dt;
    it.lat = damp(it.lat, it.side * (road.hw[i] - 0.75), 1.2, dt);
    const p = road.pointAt(it.s, it.lat);
    const yaw = p.heading + (this.dir > 0 ? 0 : Math.PI);
    const a = road.pointAt(it.s + this.dir * 1.3, it.lat);
    const b = road.pointAt(it.s - this.dir * 1.3, it.lat);
    const pitch = -Math.atan2(road.heightAt(a.x, a.z) - road.heightAt(b.x, b.z), 2.6);
    this._follow(it, dt, p.x, road.heightAt(p.x, p.z), p.z, yaw, pitch);
  }

  _stepMoto(it, dt, ahead) {
    if (it.crash) this._crashMoto(it);
    if (it.mode === 'crashed') {
      if (it.rag && !it.rag.gone) {
        it.rag.preStep(dt, (x, z) => this.road.heightAt(x, z));
        if (it.rag.done) it.rag.remove();
      }
      if (it.wreck) {
        const h = this.road.heightAt(it.wreck.position.x, it.wreck.position.z);
        if (it.wreck.position.y < h - 0.4) it.wreck.position.y = h + 0.1;
        if (ahead < -80) {
          this.world.removeBody(it.wreck);
          it.wreck = null;
        }
      }
      return;
    }
    if (it.mode === 'wait') {
      if (ahead < 78 && ahead > 0) it.mode = 'ride';
      else return;
    }
    if (ahead < -45) return this._park(it);
    const road = this.road;
    it.t += dt;
    const i = clamp(Math.round(it.s), 0, road.n - 1);
    const hw = road.hw[i];
    const tl = this.truckLat ?? 0;
    // weaves happily, then remembers there is a truck
    let want = Math.sin(it.t * 0.9) * (hw - 1.2);
    if (ahead < 26 && ahead > -3) {
      const sd = it.lat >= tl ? 1 : -1;
      it.pick = it.pick || (tl * sd > hw - 1.9 ? -sd : sd);
      want = clamp(tl + it.pick * 2.1, -hw + 0.4, hw - 0.4);
      if (it.beep <= 0) {
        it.beep = 1.1;
        this.bus.emit('beep', { pos: it.body.position });
      }
    } else it.pick = 0;
    it.beep -= dt;
    const pl = it.lat;
    it.lat = damp(it.lat, want, 2.3, dt);
    it.lean = damp(it.lean, clamp((it.lat - pl) / dt / 4, -0.6, 0.6), 6, dt);
    const slow = road.kind[i] === 'h' ? 0.7 : 1;
    it.s -= this.dir * it.speed * slow * dt;
    if (road.kind[clamp(Math.round(it.s), 0, road.n - 1)] === 't') return this._park(it), (it.mode = 'wait'), (it.s = -999);
    const p = road.pointAt(it.s, it.lat);
    const yaw = p.heading + (this.dir > 0 ? Math.PI : 0);
    let y = road.heightAt(p.x, p.z);
    if (road.bridgeAt(it.s, 0.6)) y = p.y + 0.05;
    const a = road.pointAt(it.s - this.dir, it.lat);
    const pitch = -Math.atan2(a.y - p.y, 1);
    this._follow(it, dt, p.x, y, p.z, yaw, pitch);
  }

  /* ---------- picture ---------- */
  render(alpha, time) {
    const road = this.road;
    for (const it of this.items) {
      switch (it.kind) {
        case 'log':
        case 'boulder': {
          if (it.kind === 'log' && it.still) break;
          const b = it.body;
          if (!it.active && it.drawn) break;
          it.drawn = true;
          it.mesh.position.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha), lerp(b.previousPosition.z, b.position.z, alpha));
          it.mesh.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
          break;
        }
        case 'pedestrian': {
          const vis = Math.abs(it.ahead ?? 999) < 95;
          it.rig.root.visible = vis;
          if (!vis) break;
          const p = road.pointAt(it.s, it.lat);
          const hop = it.mode === 'dive' ? Math.sin(clamp(it.hop, 0, 1) * Math.PI) * 0.9 : 0;
          it.pos.set(p.x, road.heightAt(p.x, p.z) + it.rig.dims.stand + hop, p.z);
          const o = it.pose;
          const w = time * 7 + it.phase;
          const walk = it.mode === 'walk' ? 1 : 0;
          const st = Math.sin(w) * 0.55 * walk;
          o.hipL[0] = st;
          o.hipR[0] = -st;
          o.knL[0] = Math.max(0, -st) * 1.2;
          o.knR[0] = Math.max(0, st) * 1.2;
          o.shL[0] = -st * 0.8;
          o.shR[0] = st * 0.8;
          o.elL[0] = o.elR[0] = -0.4;
          let yaw = p.heading + (it.vs > 0 ? 0 : Math.PI);
          if (it.mode === 'dive') {
            o.shL[0] = o.shR[0] = -2.7;
            o.torso[0] = 0.6;
            yaw = p.heading + (it.to > it.from ? -1 : 1) * Math.PI * 0.5;
          } else o.torso[0] = 0;
          if (it.mode === 'mad') {
            o.shR[0] = -2.5 + Math.sin(time * 16) * 0.4;
            o.elR[0] = -0.8;
            const t = this.truck.body.position;
            yaw = Math.atan2(t.x - p.x, t.z - p.z);
          }
          it.yaw += angDiff(yaw, it.yaw) * 0.2;
          it.rig.setFace(it.mode === 'dive');
          poseRig(it.rig, it.pos, Q1.setFromEuler(E1.set(0, it.yaw, 0)), o);
          break;
        }
        case 'donkey': {
          it.model.root.visible = it.active;
          if (!it.active) break;
          syncRoot(it.model.root, it.body, alpha);
          const g = it.model;
          const w = it.moving ? Math.sin(it.t * 11) * 0.5 : 0;
          g.legs[0].rotation.x = w;
          g.legs[1].rotation.x = -w;
          g.legs[2].rotation.x = -w + it.kick * 1.4;
          g.legs[3].rotation.x = w + it.kick * 1.4;
          g.body.rotation.x = it.kick * 0.35;
          g.head.rotation.x = Math.sin(it.t * 0.9) * 0.12 - it.kick * 0.5;
          g.ears.rotation.x = Math.sin(it.t * 2.3) * 0.15;
          g.tail.rotation.z = Math.sin(it.t * 3.1) * 0.5;
          break;
        }
        case 'cart': {
          it.model.root.visible = it.active;
          it.driver.root.visible = it.active;
          if (!it.active) break;
          syncRoot(it.model.root, it.body, alpha);
          const w = it.t * 3 * (it.v || 0);
          const g = it.model;
          g.wheels.rotation.x += (it.v || 0) * 0.02;
          g.horse.legs.forEach((l, k) => (l.rotation.x = Math.sin(w + [0, 3.1, 3.1, 0][k]) * 0.4 * Math.min(1, it.v || 0)));
          g.horse.head.rotation.x = Math.sin(w * 0.5) * 0.08;
          const o = it.pose;
          o.hipL[0] = o.hipR[0] = -1.5;
          o.knL[0] = o.knR[0] = 1.4;
          o.shL[0] = o.shR[0] = -0.9;
          o.elL[0] = o.elR[0] = -0.5;
          if (it.grump > 0) o.shR[0] = -2.6 + Math.sin(time * 15) * 0.4;
          T1.set(0, 1.42, -0.35).applyQuaternion(g.root.quaternion).add(g.root.position);
          poseRig(it.driver, T1, g.root.quaternion, o);
          break;
        }
        case 'moto': {
          const on = it.active || it.mode === 'crashed';
          it.model.root.visible = on;
          it.rider.root.visible = on;
          if (!on) break;
          if (it.mode === 'crashed') {
            if (it.wreck) syncRoot(it.model.root, it.wreck, alpha);
            if (it.rag && !it.rag.gone) it.rag.render(alpha);
            break;
          }
          const r = it.model.root;
          syncRoot(r, it.body, alpha);
          r.quaternion.multiply(Q1.setFromEuler(E1.set(0, 0, it.lean * this.dir)));
          for (const wh of it.model.wheels) wh.rotation.x += it.speed * 0.05;
          const o = it.pose;
          o.torso[0] = 0.35;
          o.neck[0] = -0.3;
          o.hipL[0] = o.hipR[0] = -1.25;
          o.hipL[2] = 0.3;
          o.hipR[2] = -0.3;
          o.knL[0] = o.knR[0] = 1.5;
          o.shL[0] = o.shR[0] = -1.35;
          o.shL[2] = 0.2;
          o.shR[2] = -0.2;
          o.elL[0] = o.elR[0] = -0.25;
          T1.set(0, 1.16, -0.22).applyQuaternion(r.quaternion).add(r.position);
          poseRig(it.rider, T1, r.quaternion, o);
          break;
        }
      }
    }
  }
}

function syncRoot(root, b, alpha) {
  root.position.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha), lerp(b.previousPosition.z, b.position.z, alpha));
  root.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
}

/* ---------- models (all face +Z) ---------- */
function quadruped({ coat, dark, muzzle, long, ears }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const m = new Model();
  m.capsule(coat, 0.27, 0.62, 0, 0.88, 0, Math.PI / 2);
  m.sphere(coat, 0.27, 0, 0.92, 0.42, [0.95, 1.05, 1]);
  m.sphere(coat, 0.28, 0, 0.92, -0.42);
  m.capsule(coat, 0.13, 0.36, 0, 1.18, 0.66, 0.75);
  m.box(dark, 0.06, 0.42, 0.1, 0, 1.3, 0.55, 0.75);
  body.add(m.mesh());
  const head = new THREE.Group();
  head.position.set(0, 1.38, 0.82);
  const h = new Model();
  h.rbox(coat, 0.22, 0.25, 0.32, 0.08, 0, 0, 0.02);
  h.rbox(muzzle, 0.18, 0.18, 0.26, 0.07, 0, -0.05, 0.25);
  h.sphere('#1a1210', 0.035, 0.11, 0.05, 0.1);
  h.sphere('#1a1210', 0.035, -0.11, 0.05, 0.1);
  h.sphere('#33251f', 0.02, 0.05, -0.03, 0.375);
  h.sphere('#33251f', 0.02, -0.05, -0.03, 0.375);
  head.add(h.mesh());
  const e = new Model();
  for (const s of [-1, 1]) e.capsule(coat, 0.045, ears, s * 0.09, ears * 0.6, -0.03, -0.1, 0, s * -0.25);
  const earG = new THREE.Group();
  earG.position.set(0, 0.12, -0.05);
  earG.add(e.mesh());
  head.add(earG);
  body.add(head);
  const legs = [];
  for (const [x, z] of [
    [0.15, 0.42],
    [-0.15, 0.42],
    [0.15, -0.44],
    [-0.15, -0.44],
  ]) {
    const g = new THREE.Group();
    g.position.set(x, 0.78, z);
    const l = new Model();
    l.capsule(coat, 0.075, 0.5, 0, -0.34, 0);
    l.cyl(dark, 0.075, 0.085, 0.12, 0, -0.72, 0);
    g.add(l.mesh());
    root.add(g);
    legs.push(g);
  }
  const tail = new THREE.Group();
  tail.position.set(0, 1.0, -0.68);
  const t = new Model();
  t.capsule(dark, 0.035, 0.42 * long, 0, -0.24 * long, -0.04, 0.15);
  t.sphere(dark, 0.07, 0, -0.5 * long, -0.08);
  tail.add(t.mesh());
  body.add(tail);
  return { root, body, head, ears: earG, legs, tail };
}
function buildDonkey(rng, loaded) {
  const g = quadruped({ coat: rng.pick(['#9b9088', '#8d7b6a', '#a89a8c']), dark: '#4b403a', muzzle: '#e6ddd0', long: 1, ears: 0.3 });
  if (loaded) {
    const m = new Model();
    m.rbox('#c0503a', 0.6, 0.07, 0.5, 0.02, 0, 1.18, 0);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 6; i++) m.cyl('#8a5d36', 0.045, 0.045, 0.8, s * (0.36 + (i % 2) * 0.09), 0.9 + Math.floor(i / 2) * 0.09, 0, Math.PI / 2, 0, 0, 7);
    }
    g.body.add(m.mesh());
  }
  return g;
}
function buildCart(rng) {
  const root = new THREE.Group();
  const horse = quadruped({ coat: '#7a4a2c', dark: '#2b1a12', muzzle: '#5d3822', long: 1.4, ears: 0.12 });
  horse.root.position.set(0, 0.12, 1.35);
  horse.root.scale.setScalar(1.12);
  root.add(horse.root);
  const m = new Model();
  m.box('#a8743f', 1.15, 0.08, 1.9, 0, 0.78, -0.95);
  for (const s of [-1, 1]) {
    m.box('#c2473a', 0.06, 0.34, 1.9, s * 0.56, 0.98, -0.95);
    m.box('#8a5a31', 0.06, 0.07, 1.9, s * 0.42, 0.85, 0.9);
  }
  m.box('#c2473a', 1.15, 0.34, 0.06, 0, 0.98, -1.88);
  m.box('#8a5a31', 1.1, 0.07, 0.3, 0, 1.18, -0.3);
  for (let i = 0; i < 6; i++) m.capsule(rng.pick(['#d9c49a', '#cbb386', '#e2d0a8']), 0.2, 0.3, -0.3 + (i % 3) * 0.3, 1.02 + Math.floor(i / 3) * 0.28, -1.3 + rng.range(-0.1, 0.1), Math.PI / 2, 0, rng.range(-0.2, 0.2));
  root.add(m.mesh());
  const wheels = new THREE.Group();
  wheels.position.set(0, 0.5, -0.95);
  const w = new Model();
  for (const s of [-1, 1]) {
    w.add(new THREE.TorusGeometry(0.46, 0.045, 6, 20), '#6b4526', s * 0.68, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) w.box('#8a5a31', 0.04, 0.9, 0.05, s * 0.68, 0, 0, (i * Math.PI) / 4);
  }
  w.cyl('#444', 0.04, 0.04, 1.4, 0, 0, 0, 0, 0, Math.PI / 2);
  wheels.add(w.mesh());
  root.add(wheels);
  return { root, horse, wheels };
}
function buildMoto(rng) {
  const root = new THREE.Group();
  const c = rng.pick(['#d6362b', '#2c6fc2', '#e39a1f', '#2f9b57']);
  const m = new Model();
  m.rbox(c, 0.22, 0.24, 0.5, 0.08, 0, 0.82, 0.18, 0.15);
  m.rbox('#2a2422', 0.24, 0.1, 0.6, 0.04, 0, 0.86, -0.32);
  m.rbox('#77777a', 0.24, 0.28, 0.34, 0.05, 0, 0.5, 0.02);
  m.cyl('#bcbcc0', 0.03, 0.03, 0.75, 0.12, 0.62, 0.62, -0.42);
  m.cyl('#bcbcc0', 0.03, 0.03, 0.75, -0.12, 0.62, 0.62, -0.42);
  m.cyl('#333', 0.025, 0.025, 0.72, 0, 1.04, 0.42, 0, 0, Math.PI / 2);
  m.sphere('#fff3c4', 0.1, 0, 0.92, 0.56);
  m.box(c, 0.16, 0.03, 0.42, 0, 0.7, 0.74, 0.2);
  m.cyl('#9a9a9c', 0.05, 0.06, 0.6, -0.17, 0.42, -0.4, Math.PI / 2 - 0.12);
  root.add(m.mesh());
  const wheels = [];
  for (const z of [0.72, -0.62]) {
    const w = new Model();
    w.add(new THREE.TorusGeometry(0.3, 0.075, 8, 20), '#222', 0, 0, 0, 0, Math.PI / 2);
    w.cyl('#aaa', 0.05, 0.05, 0.16, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) w.box('#999', 0.02, 0.56, 0.02, 0, 0, 0, (i * Math.PI) / 3);
    const g = new THREE.Group();
    g.position.set(0, 0.36, z);
    g.add(w.mesh());
    root.add(g);
    wheels.push(g);
  }
  return { root, wheels };
}
export { quadruped, SURF, f, paint };
