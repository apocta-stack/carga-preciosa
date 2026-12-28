import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG, GROUP } from './config.js';
import { Rng, Model, clamp, damp, lerp, setFilter, angDiff } from './util.js';
import { PARTS, buildCharacter, newPose, poseRig } from './Characters.js';
import { Ragdoll } from './Passengers.js';
import { buildBananaTruck, buildBananas, buildCart, buildCow, buildDonkey, buildHen, buildIguana, buildMoto } from './Fauna.js';

/**
 * Everything on the road that is not road: boulders, fallen trees, neighbours on foot, motorcycles,
 * rockfalls, and the "specials": donkey, cows, hens, iguana, horse cart, nun, banana truck. Only a few
 * specials turn up on any one drive (CONFIG.events.SPECIALS), far apart.
 * House rule: people and animals always get out of it fine. Only dignity is lost.
 */
const T1 = new THREE.Vector3();
const Q1 = new THREE.Quaternion();
const E1 = new THREE.Euler();
const Q2 = new THREE.Quaternion();
const V = CANNON.Vec3;

const STORY = new Set(['donkey', 'cow', 'hen', 'rooster', 'iguana', 'nun', 'cart', 'bananas']);

/** Draw a few different specials for this road, by weight. The same road always gives the same ones. */
function drawSpecials(rng, nunAboard) {
  const left = { ...CONFIG.events.WEIGHTS };
  const n = rng.int(...CONFIG.events.SPECIALS);
  if (nunAboard) delete left.nun; // one nun is plenty
  const out = {};
  for (let i = 0; i < n; i++) {
    const keys = Object.keys(left);
    let t = rng.next() * keys.reduce((a, k) => a + left[k], 0);
    const k = keys.find((x) => (t -= left[x]) <= 0) || keys[0];
    out[k] = 1;
    delete left[k];
  }
  return out;
}
const itsOwn = (seed) => new Rng(seed + 977);
/** Who to expect on a road, without building it. */
export const specialsOn = (seed, nunAboard = false) => drawSpecials(itsOwn(seed), nunAboard);

export class Obstacles {
  constructor({ world, road, dir, truck, materials, group, bus, seed, only, nunAboard }) {
    Object.assign(this, { world, road, dir, truck, materials, group, bus });
    this.rng = itsOwn(seed);
    this.items = [];
    this.time = 0;
    this.honk = 0;
    this.taken = [];
    const E = CONFIG.events;
    const count = ([a, b]) => this.rng.int(a, b);
    const want = only ?? {
      ...drawSpecials(this.rng, nunAboard),
      log: count(E.LOGS),
      rockfall: count(E.ROCKFALLS),
      moto: count(E.MOTOS),
      boulder: count(E.BOULDERS),
      pedestrian: count(E.PEDESTRIANS),
    };
    for (const kind in want) for (let i = 0; i < want[kind]; i++) this._place(kind);
  }

  _spot(gap, { minHalfWidth = 0, straight = true, soft = false, special = false } = {}) {
    const road = this.road;
    const town = CONFIG.road.TOWN_RUN;
    for (let i = 0; i < 90; i++) {
      const s = this.rng.int(town + 34, road.n - town - 26);
      if (straight && road.kind[s] !== 'l') continue;
      if (road.hw[s] < minHalfWidth) continue;
      if (road.bridgeAt(s, 13)) continue;
      // specials keep far away from each other, and a normal distance from everything else
      if (this.taken.some((t) => Math.abs(t.s - s) < (special && t.special ? CONFIG.events.SPECIAL_GAP : soft ? 9 : Math.max(gap, t.gap)))) continue;
      this.taken.push({ s, gap: soft ? 9 : gap, special });
      return s;
    }
    return null;
  }

  _place(kind) {
    const s = {
      cart: () => this._spot(32, { minHalfWidth: 3, special: true }),
      hens: () => this._spot(20, { special: true }),
      iguana: () => this._spot(20, { special: true }),
      cows: () => this._spot(24, { minHalfWidth: 3.2, special: true }),
      nun: () => this._spot(20, { special: true }),
      bananas: () => this._spot(26, { minHalfWidth: 3.2, special: true }),
      log: () => this._spot(34, { minHalfWidth: 3.1 }),
      rockfall: () => this._spot(40),
      donkey: () => this._spot(24, { minHalfWidth: 3, special: true }),
      moto: () => this._spot(26),
      boulder: () => this._spot(26, { minHalfWidth: 3 }),
      pedestrian: () => this._spot(12, { straight: false, soft: true }),
    }[kind]();
    if (s === null) return;
    this[kind](s);
  }

  /** The first time something special comes into view, the people in the back may have an opinion. */
  _meet(it, ahead, kind, dist = 26, chance) {
    if (it.met || !(ahead > 0 && ahead < dist)) return;
    it.met = true;
    this.bus.emit('meet', { kind, delay: 0.1, chance });
  }

  /** Is this point inside the truck's footprint (plus a margin)? Fills in how far off centre it is. */
  _under(x, z, pad = 0.15) {
    const t = this.truck;
    const dx = x - t.body.position.x;
    const dz = z - t.body.position.z;
    const side = dx * t.right.x + dz * t.right.z;
    const along = dx * t.fwd.x + dz * t.fwd.z;
    this.side = side;
    return Math.abs(side) < 1.02 + pad && along < 2.75 + pad && along > -2.5 - pad;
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
    body.matter = 'stone';
    const it = { kind: 'boulder', body, mesh, active: false, x, z, r };
    // knocked aside by the bumper, not herded along in front of it
    body.addEventListener('collide', (e) => {
      if (e.body !== this.truck.body || it.knocked > this.time - 1) return;
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v < 1) return;
      it.knocked = this.time;
      it.push = 1.6 + v * 0.22;
    });
    this.items.push(it);
    return it;
  }

  /** A rock under the truck shoots out sideways instead of leaving it stranded on top. */
  _squirt(b, r, it) {
    if (it?.push) {
      const t = this.truck;
      const sd = (b.position.x - t.body.position.x) * t.right.x + (b.position.z - t.body.position.z) * t.right.z >= 0 ? 1 : -1;
      b.wakeUp();
      b.velocity.x += t.right.x * sd * it.push;
      b.velocity.z += t.right.z * sd * it.push;
      it.push = 0;
    }
    const t = this.truck;
    const dx = b.position.x - t.body.position.x;
    const dy = b.position.y - t.body.position.y;
    const dz = b.position.z - t.body.position.z;
    const far = dx * dx + dy * dy + dz * dz;
    if (it?.through && far > 10) {
      it.through = false;
      setFilter(b, GROUP.PROP, -1);
    }
    if (it) it.belly = Math.max(0, (it.belly || 0) - 1 / 480);
    if (far > 8 || t.up.y < 0.6) return;
    const x = dx * t.right.x + dy * t.right.y + dz * t.right.z;
    const y = dx * t.up.x + dy * t.up.y + dz * t.up.z;
    const z = dx * t.fwd.x + dy * t.fwd.y + dz * t.fwd.z;
    if (Math.abs(x) > 0.95 || Math.abs(z) > 2.5 || y > 0) return;
    // wedged for good: let the truck grind over it instead of sitting on it
    if (it && !it.through && (it.belly += 1 / 96) > 0.45) {
      it.through = true;
      setFilter(b, GROUP.PROP, ~GROUP.TRUCK);
    }
    const side = (x >= 0 ? 1 : -1) * (2.4 + r);
    b.wakeUp();
    b.velocity.x += (t.right.x * side - b.velocity.x) * 0.2;
    b.velocity.z += (t.right.z * side - b.velocity.z) * 0.2;
  }

  /** The weight of the truck takes a trunk that was leaning on the bank down to the ground, before anybody sees it at window height. */
  _pressDown(it) {
    const b = it.body;
    const q = b.quaternion;
    const H = CONFIG.obstacles.HUMP;
    const k = 1 - Math.exp(-1 / 120 / H.PRESS);
    const A = (this._pa ||= new THREE.Vector3());
    const B = (this._pb ||= new THREE.Vector3());
    const D = (this._pd ||= new THREE.Vector3());
    const Q = (this._pq ||= new THREE.Quaternion());
    A.set(0, 0, 1).applyQuaternion(Q.set(q.x, q.y, q.z, q.w)); // along the trunk
    const l = Math.hypot(A.x, A.z) || 1;
    const p = this.truck.body.position;
    const at = clamp(((p.x - b.position.x) * A.x + (p.z - b.position.z) * A.z) / l, -it.half, it.half); // where the truck is on it
    const g = (d) => this.road.heightAt(b.position.x + (A.x / l) * d, b.position.z + (A.z / l) * d);
    const slope = (g(at + 2) - g(at - 2)) / 4;
    B.set(A.x / l, slope, A.z / l).normalize();
    D.copy(A).lerp(B, k).normalize();
    Q.setFromUnitVectors(A, D);
    const n = new THREE.Quaternion(q.x, q.y, q.z, q.w).premultiply(Q);
    q.set(n.x, n.y, n.z, n.w);
    b.position.y += (g(at) + H.LIES - slope * at - b.position.y) * k;
    b.aabbNeedsUpdate = true;
    it.pressT -= 1 / 120;
  }

  /** A log wedged under the belly stops being a jack: the truck grinds over it. */
  _rollOver(it) {
    const t = this.truck;
    if (it.pressed) {
      // it lies in the road now, half sunk in: a hard bump for every truck that comes along
      const m = it.body.pointToLocalFrame(t.body.position, this._lp || (this._lp = new CANNON.Vec3()));
      const here = Math.hypot(m.x, m.y) < 5 && Math.abs(m.z) < it.half + 3;
      if (here) t.hump = it;
      else if (t.hump === it) t.hump = null;
      if (here && it.pressT > 0) this._pressDown(it);
      return;
    }
    if ((t.strain || 0) < 0.5 || !this.world.contacts.some((c) => (c.bi === it.body && c.bj === t.body) || (c.bj === it.body && c.bi === t.body))) return;
    it.pressed = true;
    it.pressT = CONFIG.obstacles.HUMP.PRESS * 6;
    it.still = false;
    it.body.type = CANNON.Body.KINEMATIC;
    it.body.velocity.set(0, 0, 0);
    it.body.angularVelocity.set(0, 0, 0);
    setFilter(it.body, GROUP.PROP, GROUP.RAGDOLL);
  }

  log(s) {
    const rng = this.rng;
    const hw = this.road.hw[s];
    const side = this._uphillSide(s);
    // fell from the uphill side, leaves a truck-and-a-bit gap on the cliff side
    const tip = -side * (hw - 3.05);
    const root = side * (hw + CONFIG.obstacles.HUMP.ROOT); // flat on the road: further up the bank it would hang in the air
    const a = this.road.pointAt(s, root);
    const b = this.road.pointAt(s + rng.range(-1.2, 1.2), tip);
    const ya = this.road.heightAt(a.x, a.z) + 0.2;
    const yb = this.road.heightAt(b.x, b.z) + 0.2;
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
    body.matter = 'wood';
    setFilter(body, GROUP.PROP, -1);
    body.position.set(mesh.position.x, mesh.position.y, mesh.position.z);
    body.quaternion.set(mesh.quaternion.x, mesh.quaternion.y, mesh.quaternion.z, mesh.quaternion.w);
    body.updateAABB();
    this.items.push({ kind: 'log', body, mesh, active: false, x: mesh.position.x, z: mesh.position.z, s, still: true, tip, r: 0.3, half: len / 2 });
  }

  rockfall(s) {
    this.items.push({ kind: 'rockfall', s, x: 0, z: 0, trigger: true, side: this._uphillSide(s) });
  }

  /* ---------- people ---------- */
  /** Anybody on foot. `type` decides the clothes, `who` whose voice and lines they use. */
  _person(s, { type = 'walker', who, lat, speed, kind = 'pedestrian' }) {
    const rng = this.rng;
    const rig = buildCharacter(type, rng);
    this.group.add(rig.root);
    const side = rng.sign();
    const it = {
      kind,
      type,
      who: who || (rng.chance(0.5) ? 'walkerM' : 'walkerF'),
      rig,
      pose: newPose(),
      s,
      side,
      lat: lat ?? side * (this.road.hw[s] - rng.range(0.3, 1.1)),
      vs: speed,
      phase: rng.range(0, 6),
      hop: 0,
      yaw: 0,
      mode: 'walk',
      pos: new THREE.Vector3(),
    };
    it.head = () => (it.rag ? it.rag.bodies.head.position : it.rig.parts.head.position);
    this.items.push(it);
    return it;
  }
  pedestrian(s, latIn) {
    return this._person(s, { lat: latIn, speed: this.rng.sign() * this.rng.range(0.8, 1.3) });
  }
  /** Walks down the middle of her own road, praying. Has opinions about traffic. */
  nun(s) {
    const it = this._person(s, { type: 'nun', who: 'nun', kind: 'nun', lat: this.rng.range(-0.8, 0.8), speed: this.dir * 0.75 });
    it.pray = 0;
    return it;
  }
  /** What people on foot say when the truck comes too close, and when it is over. */
  /** One step sideways to `goal`, at walking pace, and not at all while the truck is standing there. */
  _pullOver(it, goal, rate, dt, half) {
    const step = clamp((goal - it.lat) * (1 - Math.exp(-rate * dt)), -CONFIG.obstacles.PULL_OVER * dt, CONFIG.obstacles.PULL_OVER * dt);
    const p = it.body.position;
    const t = this.truck;
    const dx = p.x - t.body.position.x;
    const dz = p.z - t.body.position.z;
    const side = dx * t.right.x + dz * t.right.z;
    if (it.active && Math.abs(side) < 2.35 && Math.abs(dx * t.fwd.x + dz * t.fwd.z) < 2.9 + half && Math.sign(step) !== this._latSide(it, side)) return;
    it.lat += step;
  }
  _shout(it, kind, opts = {}) {
    if (kind === 'dodge' && !opts.force && !(this.honk > 0) && this.truck.absSpeed < CONFIG.obstacles.SCARY) return; // nobody tells a crawling truck to slow down
    this.bus.emit('road', { who: it.who, kind, pos: it.head, ...opts });
  }

  /* ---------- animals ---------- */
  donkey(s, latIn) {
    const rng = this.rng;
    const mesh = buildDonkey(rng, rng.chance(0.6));
    this.group.add(mesh.root);
    const body = this._walker(CONFIG.mass.DONKEY);
    const shape = [0.42, 0, -0.42].map((z) => [0.36, 0, 0.8, z]);
    for (const [r, x, y, z] of shape) body.addShape(new CANNON.Sphere(r), new V(x, y, z));
    setFilter(body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
    const it = {
      kind: 'donkey',
      model: mesh,
      body,
      shape,
      com: 0.8,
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
    this._feelsTruck(it);
    this.items.push(it);
    return it;
  }

  /** One or two cows on the edge of the road, and the man who thinks he is leading them. */
  cows(s) {
    const rng = this.rng;
    const side = this._uphillSide(s);
    const way = rng.sign();
    const speed = way * 0.85;
    const man = this._person(s, { type: 'cowman', who: 'cowman', kind: 'cowman', lat: side * (this.road.hw[s] - 0.35), speed });
    man.side = side;
    const herd = [];
    const n = rng.chance(0.55) ? 2 : 1;
    for (let i = 0; i < n; i++) {
      const mesh = buildCow(rng);
      this.group.add(mesh.root);
      const body = this._walker(CONFIG.mass.COW);
      const shape = [0.65, 0, -0.65].map((z) => [0.48, 0, 1.0, z]);
      for (const [r, x, y, z] of shape) body.addShape(new CANNON.Sphere(r), new V(x, y, z));
      setFilter(body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
      const it = { kind: 'cow', model: mesh, body, shape, com: 1.0, s: s - way * (2.6 + i * 3.4), lat: side * (this.road.hw[s] - 0.55 - i * 0.25), side, vs: speed, yawOff: way > 0 ? 0 : Math.PI, mode: 'walk', t: rng.range(0, 9), kick: 0, active: false, man, lead: i === 0 };
      this._feelsTruck(it);
      this.items.push(it);
      herd.push(it);
    }
    man.herd = herd;
    const rope = new THREE.Line(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.LineBasicMaterial({ color: '#8a5d36' }));
    rope.frustumCulled = false;
    this.group.add(rope);
    man.rope = rope;
    return man;
  }

  /** Hens are not physics. Hens are an opinion about where to be. */
  hens(s) {
    const rng = this.rng;
    const n = rng.int(3, 4);
    const flock = { met: false };
    const lat = rng.range(-1.2, 1.2);
    for (let i = 0; i < n; i++) this._small('hen', buildHen(rng), s + rng.range(-1.5, 1.5), lat + rng.range(-1.4, 1.4), flock);
    if (rng.chance(0.6)) this._small('rooster', buildHen(rng, true), s + rng.range(-1, 1), clamp(lat + rng.range(-1, 1), -2, 2), flock);
  }
  iguana(s) {
    return this._small('iguana', buildIguana(), s, this.rng.range(-1.3, 1.3), { met: false });
  }
  _small(kind, model, s, lat, flock) {
    this.group.add(model.root);
    const p = this.road.pointAt(s, lat);
    const it = { kind, model, s, lat, flock, mode: 'peck', t: this.rng.range(0, 9), yaw: this.rng.range(0, 6.28), pos: new THREE.Vector3(p.x, this.road.heightAt(p.x, p.z), p.z), v: new THREE.Vector3(), brave: this.rng.range(0, 1), run: 0, step: 0 };
    model.root.position.copy(it.pos);
    this.items.push(it);
    return it;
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
    const it = { kind: 'cart', model: mesh, driver, pose: newPose(), body, s, lat: 0, side: this._uphillSide(s), speed: 1.5, t: 0, grump: 0, bolt: 0, active: false, mode: 'go' };
    body.addEventListener('collide', (e) => {
      if (e.body === this.truck.body && it.grump <= 0) {
        it.grump = 4;
        it.bolt = 2.4; // the horse decides to be somewhere else
        this.bus.emit('road', { who: 'carter', kind: 'hit', pos: () => driver.parts.head.position, force: true });
        this.bus.emit('animal', { kind: 'horse', pos: body.position, text: '¡IIIIH!' });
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
      if (e.body !== this.truck.body || it.mode !== 'ride') return;
      it.hitV = Math.abs(e.contact.getImpactVelocityAlongNormal());
      it.crash = true;
    });
    this.items.push(it);
  }

  /** Oncoming, buried in fruit, with a man on top who has one word and a loudspeaker. */
  bananas(s) {
    const mesh = buildBananaTruck(this.rng);
    this.group.add(mesh.root);
    const vendor = buildCharacter('vendor', this.rng);
    this.group.add(vendor.root);
    const body = this._walker(CONFIG.mass.BANANA_TRUCK);
    body.addShape(new CANNON.Box(new CANNON.Vec3(0.94, 0.55, 2.4)), new CANNON.Vec3(0, 0.95, 0));
    setFilter(body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
    const it = { kind: 'bananas', model: mesh, vendor, pose: newPose(), body, s, lat: 0, speed: 4.6, v: 0, mode: 'wait', t: 0, active: false, call: 0, calls: 0, hop: 0, spill: 0 };
    it.head = () => vendor.parts.head.position;
    body.addEventListener('collide', (e) => {
      if (e.body !== this.truck.body || it.spill > 0) return;
      const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (v < 0.8) return;
      it.spill = 6;
      it.hop = 1;
      it.hit = true;
      it.spilled = clamp(Math.round(v * 2.2), 5, 14);
    });
    this.items.push(it);
    return it;
  }
  _spillBananas(it) {
    const rng = this.rng;
    const p = it.body.position;
    this.loose = this.loose || [];
    for (let i = 0; i < it.spilled; i++) {
      const mesh = buildBananas(rng);
      mesh.scale.setScalar(1.15);
      this.group.add(mesh);
      const b = new CANNON.Body({ mass: 1.5, material: this.materials.boulder });
      b.addShape(new CANNON.Sphere(0.16));
      setFilter(b, GROUP.DEBRIS, GROUP.GROUND | GROUP.BRIDGE);
      const a = rng.range(0, 6.28);
      b.position.set(p.x + Math.sin(a) * 0.7, p.y + 1.7, p.z + Math.cos(a) * 0.9);
      b.previousPosition.copy(b.position);
      b.velocity.set(Math.sin(a) * rng.range(1, 3.4) + this.tv.x * 0.25, rng.range(1.8, 4.2), Math.cos(a) * rng.range(1, 3.4) + this.tv.z * 0.25);
      b.angularVelocity.set(rng.range(-6, 6), rng.range(-6, 6), rng.range(-6, 6));
      b.angularDamping = 0.5;
      this.world.addBody(b);
      this.loose.push({ b, mesh, t: 0 });
    }
    this.bus.emit('spill', { pos: p });
    this.bus.emit('road', { who: 'vendor', kind: 'hit', pos: it.head, force: true, yell: true });
    this.bus.emit('road', { who: 'vendor', kind: 'after', pos: it.head, patience: 5, delay: 2.6 });
  }

  /* ---------- getting hit ---------- */
  /** Remember how hard the truck hit an animal; what happens next is decided on the next step. */
  _feelsTruck(it) {
    it.body.matter = 'animal';
    it.body.addEventListener('collide', (e) => {
      if (e.body !== this.truck.body || it.loose) return;
      it.hitV = Math.max(it.hitV || 0, Math.abs(e.contact.getImpactVelocityAlongNormal()));
    });
  }

  /**
   * The truck has just hit an animal that weighs something.
   * A nudge: it staggers aside, kicks the bumper and complains.
   * A real hit: it stops being furniture and becomes a free body, thrown clear with the momentum the
   * truck really gave it, tumbling on the road until it lies still. Then it gets up, furious and fine.
   */
  _struck(it, dt) {
    const v = it.hitV;
    it.hitV = 0;
    it.kick = 1;
    const tv = this.tv;
    const sp = Math.hypot(tv.x, tv.z);
    this._under(it.body.position.x, it.body.position.z);
    const off = this.side;
    const again = it.cross > 0;
    it.cross = 1.1;
    it.side = Math.abs(off) > 0.3 ? this._latSide(it, off) : this._uphillSide(clamp(Math.round(it.s), 2, this.road.n - 3));
    if (v < 2.6 || sp < 2.2) {
      if (!again) this.bus.emit('animal', { kind: it.kind, how: 'bump', pos: it.body.position, text: it.kind === 'cow' ? '¡MUUU!' : '¡IIIH-AAAH!' });
      it.mode = 'leave';
      if (!again) it.stagger = 0.35; // one stagger per insult: after that it walks
      it.nudged ??= this.time;
      return;
    }
    // swap the walking body for a loose one that turns about its own middle
    const old = it.body;
    this._park(it);
    const heavy = CONFIG.mass.DONKEY / old.mass; // a cow flies less than a donkey
    const b = new CANNON.Body({ mass: old.mass, material: this.materials.boulder });
    for (const [r, x, y, z] of it.shape) b.addShape(new CANNON.Sphere(r * 0.86), new V(x, y - it.com, z));
    // legs, so it lies on the road and not in it
    const zs = it.shape.map((q) => q[3]);
    for (const x of [-0.17, 0.17]) for (const z of [Math.min(...zs) * 0.8, Math.max(...zs) * 0.55]) for (const y of [0.1, 0.38]) b.addShape(new CANNON.Sphere(0.09), new V(x, y - it.com, z));
    setFilter(b, GROUP.DEBRIS, GROUP.GROUND | GROUP.BRIDGE | GROUP.PROP);
    b.position.set(old.position.x, old.position.y + it.com, old.position.z);
    b.quaternion.copy(old.quaternion);
    b.previousPosition.copy(b.position);
    b.previousQuaternion.copy(b.quaternion);
    b.angularDamping = 0.35;
    b.linearDamping = 0.08;
    const fx = tv.x / sp;
    const fz = tv.z / sp;
    // out to whichever side it was already on; the bumper is low, so the legs go first
    const sd = Math.abs(off) > 0.15 ? Math.sign(off) : this.rng.sign();
    const rx = this.truck.right.x * sd;
    const rz = this.truck.right.z * sd;
    const throwK = Math.min(1, 0.55 + heavy * 0.45);
    const along = Math.min(sp * 0.86 + 0.4 + v * 0.1, 13) * throwK + sp * (1 - throwK) * 0.85;
    const across = 2.2 + v * 0.28;
    b.velocity.set(fx * along + rx * across, clamp(0.9 + v * 0.3 * throwK, 1, 3.6), fz * along + rz * across);
    const roll = clamp(v * 0.55, 1.6, 5) * (0.6 + 0.4 * heavy);
    b.angularVelocity.set(-fz * roll + fx * sd * roll * -0.5, sd * -roll * 0.7, fx * roll + fz * sd * roll * -0.5);
    this.world.addBody(b);
    it.loose = b;
    this.bus.emit('animal', { kind: it.kind, how: 'hit', v, pos: b.position, text: it.kind === 'cow' ? '¡¡MUUUU!!' : '¡¡IIIH-AAAH!!' });
    it.looseT = 0;
    it.still = 0;
    it.flops = 0;
    b.matter = 'animal';
    b.addEventListener('collide', (e) => {
      if (e.body === this.truck.body || it.looseT - (it.lastFlop ?? -1) < 0.18) return;
      const w = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (w < 1.2) return;
      it.lastFlop = it.looseT;
      b.linearDamping = 0.45; // dirt is not ice
      this.bus.emit('flop', { v: w, pos: b.position, count: ++it.flops });
    });
  }
  /**
   * Whatever has been thrown never becomes a ramp: if the truck catches up with it, it is shouldered
   * off to the side. Heavy things under a truck flip trucks, and nobody here gets run over.
   */
  _clearOfTruck(it, b) {
    const p = b.position;
    if (!this._under(p.x, p.z, 0.35)) return;
    const sd = Math.sign(this.side) || 1;
    const r = this.truck.right;
    const out = (b.velocity.x * r.x + b.velocity.z * r.z) * sd;
    const want = 4.2 + this.truck.absSpeed * 0.25;
    if (out < want) {
      const k = Math.min(1.2, want - out) * sd;
      b.velocity.x += r.x * k;
      b.velocity.z += r.z * k;
      if (b.velocity.y < 0.8) b.velocity.y += 0.25;
    }
  }

  /**
   * After a nudge: it carries on from where the bumper has put it, not from where it had planned to be,
   * and if the driver keeps leaning on it, it steps round the bumper instead of riding on it.
   */
  _stepAside(it, dt) {
    if (it.nudged === undefined || !it.active) return;
    const b = it.body;
    const at = this._under(b.position.x, b.position.z, it.kind === 'cow' ? 1.45 : 0.75); // a cow is long: its head can block what its middle does not
    if (it.cross > 0 && !it.ghost) {
      const q = this.road.project(b.position.x, b.position.z);
      it.s = q.s;
      it.lat = q.lat;
      if (at && this.time - it.nudged > 0.45) {
        it.ghost = true;
        setFilter(b, GROUP.PROP, ~GROUP.TRUCK);
      }
    }
    if (!it.ghost) return;
    if (at) {
      it.side = this._latSide(it, this.side);
      it.lat += it.side * 3.2 * dt;
      it.s += this.dir * Math.max(0, this.truck.speed) * 0.75 * dt;
    } else {
      it.ghost = false;
      it.nudged = undefined;
      setFilter(b, GROUP.PROP, -1);
    }
  }

  /** Which side of the road is the side of the truck this thing is on? */
  _latSide(it, off) {
    const p = this.road.pointAt(clamp(it.s, 0, this.road.n - 1), 1);
    const c = this.road.pointAt(clamp(it.s, 0, this.road.n - 1), 0);
    const d = (p.x - c.x) * this.truck.right.x + (p.z - c.z) * this.truck.right.z;
    return Math.sign(off * d) || 1;
  }

  /** Tumbling, then lying there thinking about it, then up. True while it is not on its feet. */
  _stepLoose(it, dt) {
    if (it.loose) {
      const b = it.loose;
      it.looseT += dt;
      this._clearOfTruck(it, b);
      const h = this.road.heightAt(b.position.x, b.position.z);
      if (b.position.y < h) {
        b.position.y = h + 0.3;
        b.velocity.y = Math.max(0, b.velocity.y);
      }
      const v = b.velocity.length();
      it.still = v < 0.7 ? it.still + dt : 0;
      if (it.still < 0.55 && it.looseT < 7) return true;
      if (v > 1.2 && it.looseT < 9) {
        b.linearDamping = b.angularDamping = 0.93; // that is enough rolling
        return true;
      }
      // up again: from wherever it lies to its own four feet
      this.world.removeBody(b);
      it.loose = null;
      it.rise = 0;
      const q = this.road.project(b.position.x, b.position.z);
      it.s = q.s;
      it.lat = q.lat;
      Q1.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
      T1.set(0, 0, 1).applyQuaternion(Q1);
      it.riseFrom = { p: new THREE.Vector3(b.position.x, b.position.y, b.position.z), q: Q1.clone() };
      const p = this.road.pointAt(clamp(it.s, 0, this.road.n - 1), it.lat);
      it.yawOff = angDiff(Math.atan2(T1.x, T1.z), p.heading);
      it.riseTo = { p: new THREE.Vector3(b.position.x, this.road.heightAt(b.position.x, b.position.z), b.position.z), q: new THREE.Quaternion().setFromEuler(E1.set(0, p.heading + it.yawOff, 0)) };
      return true;
    }
    if (it.rise === undefined) return false;
    it.rise += dt;
    if (this._under(it.riseTo.p.x, it.riseTo.p.z, it.kind === 'cow' ? 1.3 : 0.8)) {
      const k = (Math.sign(this.side) || 1) * (this.truck.absSpeed > 0.8 ? 4 : 1.4) * dt; // from under it, before it stands
      for (const q of [it.riseTo.p, it.riseFrom.p]) {
        q.x += this.truck.right.x * k;
        q.z += this.truck.right.z * k;
      }
      const q = this.road.project(it.riseTo.p.x, it.riseTo.p.z);
      it.s = q.s;
      it.lat = q.lat;
    }
    if (it.rise > 0.75 && !it.scolded) {
      it.scolded = true;
      this.bus.emit('animal', { kind: it.kind, how: 'angry', pos: it.riseTo.p, text: it.kind === 'cow' ? '¡MUUU! ¡MUUU!' : '¡IIIH! ¡AAAH!' });
    }
    if (it.rise < 2.3) return true;
    it.rise = undefined;
    it.scolded = false;
    it.mode = 'leave';
    it.side = Math.sign(it.lat) || it.side;
    // still no room: it squeezes out past the truck instead of lifting it
    if (this._under(it.riseTo.p.x, it.riseTo.p.z, it.kind === 'cow' ? 1.45 : 0.75)) {
      it.nudged = this.time;
      it.ghost = true;
      setFilter(it.body, GROUP.PROP, ~GROUP.TRUCK);
    }
    return false;
  }

  /** A person on foot who did not get out of the way in time: over the bonnet, into the bushes, up again. */
  _bowlOver(it) {
    const tv = this.tv;
    const sp = Math.hypot(tv.x, tv.z);
    const sd = Math.sign(this.side) || 1;
    const r = this.truck.right;
    const out = 1.8 + sp * 0.16;
    it.rag = new Ragdoll({
      world: this.world,
      material: this.materials.ragdoll,
      rig: it.rig,
      velocity: new V(tv.x * 0.8 + r.x * sd * out, 3 + sp * 0.14, tv.z * 0.8 + r.z * sd * out),
      spin: new V(this.rng.range(-4, 4), this.rng.range(-2, 2), this.rng.range(-4, 4)),
      rng: this.rng,
      mask: GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE,
    });
    this._listen(it.rag);
    it.mode = 'down';
    it.rig.setFace(true);
    this._shout(it, it.kind === 'nun' ? 'angry' : 'dodge', { force: true, yell: true });
    this.bus.emit('bowled', { kind: it.kind, pos: it.pos }); // after the shout, which cuts off every other plan to talk
  }
  /** Same soft thuds as the passengers make. */
  _listen(rag) {
    for (const n of ['torso', 'head']) {
      rag.bodies[n].addEventListener('collide', (e) => {
        const v = Math.abs(e.contact.getImpactVelocityAlongNormal());
        if (v < 1.6 || rag.time - (rag.lastThud || -1) < 0.14) return;
        rag.lastThud = rag.time;
        rag.thuds = (rag.thuds || 0) + 1;
        this.bus.emit('thud', { v, head: n === 'head', pos: rag.bodies[n].position, count: rag.thuds, surface: e.body.collisionFilterGroup });
      });
    }
  }
  /** Step a ragdoll belonging to somebody by the road; when it lies still they get up. True while down. */
  _stepDown(it, rig, dt) {
    if (it.rag) {
      it.rag.preStep(dt, (x, z) => this.road.heightAt(x, z));
      if (!it.rag.touch && it.rag.time > 0.4) {
        it.rag.touch = true;
        for (const n in it.rag.bodies) setFilter(it.rag.bodies[n], GROUP.RAGDOLL, GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE | GROUP.TRUCK);
      }
      if (!it.rag.done) return true;
      const q = it.rag.bodies.torso.position;
      it.up = { t: 0, pos: new THREE.Vector3(q.x, this.road.heightAt(q.x, q.z) + rig.dims.stand, q.z), from: {} };
      const t = this.truck.body.position;
      it.up.yaw = Math.atan2(t.x - q.x, t.z - q.z);
      for (const n of PARTS) it.up.from[n] = { p: rig.parts[n].position.clone(), q: rig.parts[n].quaternion.clone() };
      it.rag.remove();
      it.rag = null;
      rig.setFace(false);
      return true;
    }
    if (it.up) {
      it.up.t += dt;
      return it.up.t < 0.8;
    }
    return false;
  }
  /** Draw them getting up, then standing there with a fist in the air. */
  _poseUp(it, rig, time, mad) {
    const u = it.up;
    const k = clamp(u.t / 0.75, 0, 1);
    const e = k * k * (3 - 2 * k);
    const o = newPose();
    if (mad && k >= 1) {
      const w = Math.sin(time * 15);
      o.shR[0] = -2.5 + w * 0.35;
      o.elR[0] = -0.7 + w * 0.5;
      o.shL[2] = 0.75;
      o.elL[0] = -1.5;
    }
    Q1.setFromEuler(E1.set(0, u.yaw, 0));
    poseRig(rig, u.pos, Q1, o, (n, pos, q) => {
      const g = rig.parts[n];
      if (k >= 1) {
        g.position.copy(pos);
        g.quaternion.copy(q);
      } else {
        g.position.lerpVectors(u.from[n].p, pos, e);
        g.quaternion.slerpQuaternions(u.from[n].q, q, e);
      }
    });
  }

  _crashMoto(it) {
    it.crash = false;
    const v = it.body.velocity.clone();
    const tv = this.tv;
    const sp = Math.hypot(tv.x, tv.z);
    this._under(it.body.position.x, it.body.position.z);
    const sd = Math.sign(this.side) || this.rng.sign();
    const r = this.truck.right;
    // brushing past: wobble, swear, carry on
    if (it.hitV < 1.5 && Math.abs(this.side) > 0.8) {
      it.wobble = 1.3;
      it.pick = 0;
      this.bus.emit('beep', { pos: it.body.position });
      return;
    }
    it.mode = 'crashed';
    this.world.removeBody(it.body);
    it.active = false;
    const nb = new CANNON.Body({ mass: 95, material: this.materials.boulder });
    it.com = 0.55;
    for (const [rad, x, y, z] of [[0.3, 0, 0.36, 0.7], [0.3, 0, 0.36, -0.6], [0.22, 0, 0.85, 0.05], [0.12, 0.34, 1.0, 0.42], [0.12, -0.34, 1.0, 0.42]]) nb.addShape(new CANNON.Sphere(rad), new V(x, y - it.com, z));
    nb.matter = 'moto';
    setFilter(nb, GROUP.DEBRIS, GROUP.GROUND | GROUP.BRIDGE | GROUP.PROP);
    it.looseT = 0;
    nb.position.set(it.body.position.x, it.body.position.y + it.com, it.body.position.z);
    nb.quaternion.copy(it.body.quaternion);
    // bike and truck share their momentum; the bike has far less of it, so it goes where the truck was going
    const M = CONFIG.truck.MASS;
    const sx = (tv.x * M + v.x * 95) / (M + 95);
    const sz = (tv.z * M + v.z * 95) / (M + 95);
    const push = 2.8 + it.hitV * 0.12;
    nb.velocity.set(sx * 1.14 + r.x * sd * push, 2 + it.hitV * 0.08, sz * 1.14 + r.z * sd * push);
    nb.angularVelocity.set(this.truck.fwd.x * sd * 4, sd * -this.rng.range(3, 6), this.truck.fwd.z * sd * 4);
    nb.previousPosition.copy(nb.position);
    nb.previousQuaternion.copy(nb.quaternion);
    nb.angularDamping = 0.4;
    nb.linearDamping = 0.1;
    this.world.addBody(nb);
    it.wreck = nb;
    nb.addEventListener('collide', (e) => {
      const w = Math.abs(e.contact.getImpactVelocityAlongNormal());
      if (w < 1.4 || this.time - (it.clank ?? -1) < 0.16) return;
      it.clank = this.time;
      this.bus.emit('clank', { v: w, pos: nb.position });
    });
    // the rider keeps going up while everything else changes direction
    it.rider.setFace(true);
    it.rag = new Ragdoll({
      world: this.world,
      material: this.materials.ragdoll,
      rig: it.rider,
      velocity: new V(tv.x * 0.85 + v.x * 0.1 + r.x * sd * (3.2 + sp * 0.12), 4.2 + it.hitV * 0.14, tv.z * 0.85 + v.z * 0.1 + r.z * sd * (3.2 + sp * 0.12)),
      spin: new V(-tv.z * 0.45, sd * 2, tv.x * 0.45),
      rng: this.rng,
      mask: GROUP.GROUND | GROUP.PROP | GROUP.BRIDGE,
    });
    this._listen(it.rag);
    this.bus.emit('road', { who: 'biker', kind: 'crash', pos: () => it.rider.parts.head.position, force: true, yell: true });
    this.bus.emit('motocrash', { pos: nb.position, v: it.hitV });
  }

  /* ---------- simulation ---------- */
  horn() {
    this.honk = 0.5;
    this.honked = true; // true for exactly one step
    this.bus.emit('horn', {});
    const H = CONFIG.horn;
    for (const it of this.items) {
      const a = it.ahead ?? 999;
      if (a < -6 || a > H.HEARD) continue;
      // everybody who hears it has an opinion
      if (it.kind === 'cowman' && it.mode === 'walk') {
        if (!(it.hurry > 0)) this._shout(it, 'dodge');
        it.hurry = H.COWS_HURRY;
      } else if (it.kind === 'cow' && it.lead && !it.loose) this.bus.emit('animal', { kind: 'cow', how: 'moo', pos: it.body.position, text: '¡Muuu!' });
      else if (it.kind === 'cart' && it.active && it.bolt <= 0) {
        it.grump = 6; // grumbling, he pulls over; only a push makes the horse bolt
        if (!it.told) this.bus.emit('road', { who: 'carter', kind: 'hit', pos: () => it.driver.parts.head.position });
        it.told = true;
      } else if (it.kind === 'bananas' && it.mode !== 'wait') {
        it.call = Math.min(it.call, 0.5); // he takes it as a request
        if (a > 0 && a < 13) {
          it.back = CONFIG.obstacles.BACK_TIME;
          it.pick = this._latSide(it, (this._under(it.body.position.x, it.body.position.z), this.side));
        }
      }
      else if (it.kind === 'moto' && it.mode === 'ride' && !it.replied) {
        it.replied = true;
        this.bus.emit('animal', { kind: 'moto', how: 'honk', pos: it.rider.parts.head.position, text: '¡Pi, piii!' });
      } else if (it.kind === 'nun' && it.mode === 'walk' && !it.scolded) {
        it.scolded = true;
        this._shout(it, 'pray', { patience: 2 });
      }
    }
  }

  preStep(dt, truckS) {
    this.time += dt;
    this.honk = Math.max(0, this.honk - dt);
    // the speed the truck had before anything got in its way
    this.tv = this.tv || new V();
    const bv = this.truck.body.velocity;
    const k = bv.length() < this.tv.length() ? 1 - Math.exp(-dt / 0.05) : 1;
    this.tv.set(this.tv.x + (bv.x - this.tv.x) * k, bv.y, this.tv.z + (bv.z - this.tv.z) * k);
    if (this.loose) this._stepLooseBananas(dt);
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
          if (near && it.kind === 'boulder') this._squirt(b, it.r, it);
          if (near && it.kind === 'log') this._rollOver(it);
          if (near && !it.still && !it.pressed) {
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
        case 'nun':
        case 'cowman':
          this._stepPerson(it, dt, ahead);
          break;
        case 'hen':
        case 'rooster':
        case 'iguana':
          this._stepSmall(it, dt, ahead);
          break;
        case 'cow':
          this._stepCow(it, dt, ahead);
          break;
        case 'bananas':
          this._stepBananas(it, dt, ahead);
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
    this.honked = false;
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
    if (it.cv && Math.hypot(b.velocity.x - it.cv[0], b.velocity.z - it.cv[1]) > 0.35) it.slideT = it.kind === 'cart' ? 0.4 : 1.2;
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

  _stepPerson(it, dt, ahead) {
    if (it.mode === 'down') {
      if (this._stepDown(it, it.rig, dt)) return;
      if (!it.up.said) {
        it.up.said = true;
        this._shout(it, it.kind === 'nun' ? 'after' : 'dodge', { patience: 3 });
      }
      if (it.up.t < 7) return;
      const q = this.road.project(it.up.pos.x, it.up.pos.z);
      it.s = q.s;
      it.lat = clamp(q.lat, -this.road.hw[clamp(Math.round(q.s), 0, this.road.n - 1)] - 1.5, this.road.hw[clamp(Math.round(q.s), 0, this.road.n - 1)] + 1.5);
      it.mode = 'walk';
      it.up = null;
    }
    if (Math.abs(ahead) > 95) return;
    const road = this.road;
    const nun = it.kind === 'nun';
    const tl = this.truckLat ?? 0;
    const sp = this.truck.absSpeed;
    // the nun trusts in God for a little longer than other people do
    const closing = ahead > -2 && ahead < (nun ? 3.6 + sp * 0.5 : 5 + sp * 0.95);
    const inWay = Math.abs(it.lat - tl) < (it.kind === 'cowman' ? 1.5 : 2.1);
    if (nun) {
      this._meet(it, ahead, 'nun', 30, 0.35);
      it.pray -= dt;
      if (it.pray < 0 && ahead < 32 && ahead > 6 && it.mode === 'walk') {
        it.pray = CONFIG.obstacles.PRAY;
        this._shout(it, 'pray', { patience: 3 });
      }
    }
    // too late to argue
    if (it.pos.x && sp > 1.2 && Math.abs(ahead) < 6 && it.hop < 0.75 && this._under(it.pos.x, it.pos.z, -0.05) && Math.abs(it.pos.y - it.rig.dims.stand - this.truck.body.position.y + 0.7) < 1.6) return this._bowlOver(it);
    if (it.mode === 'walk') {
      it.s += it.vs * dt;
      const k = road.kind[clamp(Math.round(it.s), 0, road.n - 1)];
      if (it.kind !== 'cowman' && (road.bridgeAt(it.s, 3) || k === 't')) it.vs *= -1;
      if (it.kind === 'cowman') {
        const stop = road.bridgeAt(it.s + Math.sign(it.vs) * 6, 3) || k === 't' || it.herd.some((c) => c.mode !== 'walk');
        it.held = stop;
        it.hurry = Math.max(0, (it.hurry || 0) - dt);
        it.over = damp(it.over || 0, it.hurry > 0 ? CONFIG.horn.COWS_ASIDE : 0, it.hurry > 0 ? 2 : 0.5, dt);
        if (it.hurry > 0 && !stop) it.s += it.vs * dt * 0.9;
        if (stop) it.s -= it.vs * dt;
        if (!it.greeted && ahead < 16 && ahead > 0 && !inWay) {
          it.greeted = true;
          this._shout(it, this.rng.chance(0.5) ? 'pass' : 'dodge');
        }
      }
      if ((closing && inWay) || (this.honk > 0 && ahead > 0 && ahead < 32 && inWay && !nun)) {
        it.mode = 'dive';
        it.hop = 0;
        it.from = it.lat;
        const hw = road.hw[clamp(Math.round(it.s), 0, road.n - 1)];
        const sd = it.lat === 0 ? it.side : Math.sign(it.lat - tl) || it.side;
        it.to = sd * (hw + 1.3);
        if (nun) this._shout(it, 'angry', { force: true, yell: true });
        else this._shout(it, 'dodge');
      }
    } else if (it.mode === 'dive') {
      it.hop += dt / 0.55;
      it.lat = lerp(it.from, it.to, clamp(it.hop, 0, 1));
      if (it.hop >= 1) {
        it.mode = 'mad';
        if (nun) this._shout(it, 'after', { patience: 4, delay: 1.2 });
      }
      it.madT = 0;
    } else {
      it.madT += dt;
      if (it.madT > 0.5 && closing && inWay) {
        // the truck has come back for more
        it.mode = 'dive';
        it.hop = 0;
        it.from = it.lat;
        it.to = it.lat + (Math.sign(it.lat - tl) || it.side) * 2.4;
        this._shout(it, nun ? 'angry' : 'dodge');
      } else if (it.madT > (nun ? 4 : 6)) {
        it.mode = 'walk';
        it.hop = 0;
        if (it.kind !== 'cowman') it.vs = Math.abs(it.vs) * -this.dir;
      }
    }
  }

  /** Hens, the rooster and the iguana: run, flap, and always get away with it. */
  _stepSmall(it, dt, ahead) {
    if (Math.abs(ahead) > 70) return;
    const { road, truck: t } = this;
    it.t += dt;
    const p = it.pos;
    const tp = t.body.position;
    const dx = p.x - tp.x;
    const dz = p.z - tp.z;
    const d = Math.hypot(dx, dz);
    const sp = t.absSpeed;
    const ig = it.kind === 'iguana';
    if (it.kind === 'rooster' && !it.crowed && ahead < 46 && ahead > 14) {
      it.crowed = true;
      it.crowT = 1.6;
      this.bus.emit('animal', { kind: 'rooster', pos: p, text: '¡QUIQUIRIQUÍ!' });
    }
    it.crowT = Math.max(0, (it.crowT || 0) - dt);
    if (!it.flock.met && ahead > 0 && ahead < 22) {
      it.flock.met = true;
      this.bus.emit('meet', { kind: ig ? 'iguana' : 'hens', chance: 0.8 });
      if (!ig) this.bus.emit('animal', { kind: 'hens', pos: p, quiet: true });
    }
    if (it.mode === 'fly') {
      // struck, or thinks it was: straight up in a cloud of feathers
      it.v.y -= (ig ? 9.8 : 5.2) * dt;
      it.v.x *= Math.exp(-0.5 * dt);
      it.v.z *= Math.exp(-0.5 * dt);
      p.addScaledVector(it.v, dt);
      it.spin += dt * 11;
      const h = road.heightAt(p.x, p.z);
      if (p.y <= h && it.v.y < 0) {
        p.y = h;
        it.mode = 'run';
        it.run = 2.4;
        it.v.set(it.v.x, 0, it.v.z).setLength(ig ? 5.5 : 3.8);
        it.yaw = Math.atan2(it.v.x, it.v.z);
      }
      return;
    }
    // run over? No: launched
    if (sp > 1.5 && d < 4 && Math.abs(p.y - tp.y + 0.7) < 1.3 && this._under(p.x, p.z, -0.02)) {
      const sd = Math.sign(this.side) || 1;
      it.mode = 'fly';
      it.spin = 0;
      it.v.set(t.right.x * sd * 3.2 + this.tv.x * 0.45, (ig ? 4.6 : 4.4) + sp * 0.08, t.right.z * sd * 3.2 + this.tv.z * 0.45);
      this.bus.emit('animal', { kind: ig ? 'iguana' : 'hen', how: 'hit', pos: { x: p.x, y: p.y, z: p.z }, text: ig ? '¡FFFSS!' : '¡COC-COOOC!' });
      return;
    }
    const scare = (ig ? 5 : 7) + sp * 0.35 * (it.kind === 'rooster' ? 0.5 : 0.7 + it.brave * 0.5);
    if (d < scare && sp > 0.8 && ahead > -3 && it.run <= 0) {
      // away from the truck's path, more or less
      this._under(p.x, p.z);
      const sd = Math.sign(this.side) || 1;
      const a = Math.atan2(t.right.x * sd, t.right.z * sd) + this.rng.range(-0.9, 0.9);
      it.v.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(ig ? 5.2 : 3.3);
      it.run = ig ? 1.5 : this.rng.range(1, 1.9);
      if (ig && !it.hissed) {
        it.hissed = true;
        this.bus.emit('animal', { kind: 'iguana', pos: p, quiet: true });
      }
    } else if (this.honk > 0.45 && ahead > 0 && ahead < 26 && it.run <= 0) {
      const a = this.rng.range(0, 6.28);
      it.v.set(Math.sin(a), 0, Math.cos(a)).multiplyScalar(3);
      it.run = 0.9;
    }
    // a rooster that has survived the truck runs after it to have a word
    if (it.kind === 'rooster' && !it.chased && ahead < -4 && d < 14 && it.run <= 0) {
      it.chased = true;
      it.after = 3;
      this.bus.emit('animal', { kind: 'hen', pos: p, text: '¡COOOC!' });
    }
    if (it.after > 0) {
      it.after -= dt;
      it.v.set(-dx, 0, -dz).setLength(4.6);
      it.run = 0.1;
    }
    if (it.run > 0) {
      it.run -= dt;
      p.x += it.v.x * dt;
      p.z += it.v.z * dt;
      it.step += dt * 24;
      it.yaw += angDiff(Math.atan2(it.v.x, it.v.z), it.yaw) * (1 - Math.exp(-14 * dt));
      it.s = road.project(p.x, p.z).s;
    }
    p.y = road.heightAt(p.x, p.z);
  }

  _stepDonkey(it, dt, ahead) {
    it.kick = Math.max(0, it.kick - dt * 1.4);
    it.cross = Math.max(0, (it.cross || 0) - dt);
    if (this._stepLoose(it, dt)) return;
    if (it.hitV > 0 && it.active) this._struck(it, dt);
    if (it.loose) return;
    if (Math.abs(ahead) > 70) return this._park(it);
    this._meet(it, ahead, 'donkey', 20, 0.6);
    const road = this.road;
    it.t += dt;
    if (it.stagger > 0) {
      it.stagger -= dt;
      this._shoved(it, dt);
      return;
    }
    const hw = road.hw[clamp(Math.round(it.s), 0, road.n - 1)];
    if (it.mode === 'stand') {
      if (this.honked && ahead > -2 && ahead < 28) {
        it.honks++;
        it.earT = 0.8;
        const go = it.honks >= it.patience;
        if (go) it.mode = 'amble';
        this.bus.emit('animal', { kind: 'donkey', how: 'snort', pos: it.body.position, text: go ? 'Hmf.' : '...', quiet: true });
      }
      if (ahead < 10 && ahead > 0 && this.truck.absSpeed < 2) {
        it.wait += dt;
        if (it.wait > 1.6) it.mode = 'amble';
      }
    } else {
      it.leaveT = (it.leaveT || 0) + dt;
      this._stepAside(it, dt);
      const sp = it.mode === 'leave' ? 3.4 : 1.5;
      const goal = it.side * Math.max(hw + 2.2, Math.min(Math.abs(it.lat), hw + 5));
      const d = goal - it.lat;
      it.lat += clamp(d, -sp * dt, sp * dt);
      it.yawOff += angDiff(it.side * Math.PI * 0.5, it.yawOff) * (1 - Math.exp(-5 * dt));
      it.moving = Math.abs(d) > 0.05;
    }
    const p = road.pointAt(it.s, it.lat);
    this._follow(it, dt, p.x, road.heightAt(p.x, p.z), p.z, p.heading + it.yawOff);
  }

  _stepCow(it, dt, ahead) {
    it.kick = Math.max(0, it.kick - dt * 0.9);
    it.cross = Math.max(0, (it.cross || 0) - dt);
    if (this._stepLoose(it, dt)) return;
    if (it.hitV > 0 && it.active) {
      this._struck(it, dt);
      if (it.man.mode === 'walk' && !(this.time - it.man.cross < 4)) {
        it.man.cross = this.time; // once is enough
        this._shout(it.man, 'hit', { force: true });
      }
    }
    if (it.loose) return;
    if (Math.abs(ahead) > 70) return this._park(it);
    if (it.lead) this._meet(it, ahead, 'cows', 24, 0.7);
    if (it.lead && !it.mooed && ahead < 30 && ahead > 0) {
      it.mooed = true;
      this.bus.emit('animal', { kind: 'cow', how: 'moo', pos: it.body.position, text: 'Muuu.' });
    }
    it.t += dt;
    if (it.stagger > 0) {
      it.stagger -= dt;
      this._shoved(it, dt);
      return;
    }
    const road = this.road;
    const hw = road.hw[clamp(Math.round(it.s), 0, road.n - 1)];
    it.moving = false;
    if (it.mode === 'leave') {
      this._stepAside(it, dt);
      const d = it.side * Math.max(hw + 1.6, Math.min(Math.abs(it.lat), hw + 4)) - it.lat;
      it.lat += clamp(d, -1.7 * dt, 1.7 * dt);
      it.yawOff += angDiff(it.side * Math.PI * 0.5, it.yawOff) * (1 - Math.exp(-3 * dt));
      it.moving = Math.abs(d) > 0.05;
    } else if (!it.man.held && it.man.mode === 'walk') {
      it.s += it.vs * dt * (it.man.hurry > 0 ? 1.9 : 1);
      it.moving = true;
    }
    const p = road.pointAt(it.s, it.lat + (it.man.over || 0) * Math.sign(it.lat || it.side));
    this._follow(it, dt, p.x, road.heightAt(p.x, p.z), p.z, p.heading + it.yawOff);
  }

  _stepBananas(it, dt, ahead) {
    if (it.mode === 'wait') {
      if (ahead < 76 && ahead > 20) it.mode = 'go';
      else return;
    }
    if (ahead < -60 || ahead > 110) return this._park(it);
    const { road, dir } = this;
    it.t += dt;
    it.hop = Math.max(0, it.hop - dt * 1.6);
    if (it.hit) {
      it.hit = false;
      this._spillBananas(it);
    }
    it.spill -= dt;
    it.call -= dt;
    if (it.call < 0 && it.spill <= 0 && Math.abs(ahead) < 58) {
      it.call = this.rng.range(5, 8);
      if (it.calls++ < 3) this.bus.emit('road', { who: 'vendor', kind: 'call', pos: it.head, loud: 1.6, side: true });
    }
    this._meet(it, ahead, 'bananas', 22, 0.9);
    if (this._shoved(it, dt)) return void (it.v = 0);
    const i = clamp(Math.round(it.s), 0, road.n - 1);
    const hw = road.hw[i];
    const tl = this.truckLat ?? 0;
    // pulls over for the truck, on whichever side the truck is not
    if (ahead < 34 && !it.pick) it.pick = Math.abs(tl) > 0.5 ? -Math.sign(tl) : this._uphillSide(i);
    const near = ahead < 17 && ahead > -7;
    const j = clamp(Math.round(it.s - dir * 9), 0, road.n - 1);
    const block = road.bridgeAt(it.s - dir * 9, 4) || road.kind[j] === 't';
    // honked at nose to nose: he backs up to let the truck by
    it.back = Math.max(0, (it.back || 0) - dt);
    const behind = road.bridgeAt(it.s + dir * 6, 4) || it.s + dir * 8 > road.n - 4 || it.s + dir * 8 < 4;
    const nose = ahead > 0 && ahead < 5.6 && Math.abs(it.lat - tl) < 1.9; // as close as it gets: he will not push
    it.v = damp(it.v, it.back > 0 && ahead > 0 && !behind ? -CONFIG.obstacles.BACK_UP : block || nose || it.spill > 0 ? 0 : near ? 1.2 : it.speed, 2, dt);
    this._pullOver(it, (it.pick || 0) * (hw + (it.back > 0 ? 0.7 : -0.75)), 1.5, dt, 2.4);
    it.s -= dir * it.v * dt;
    const p = road.pointAt(it.s, it.lat);
    const a = road.pointAt(it.s - dir * 1.6, it.lat);
    const b = road.pointAt(it.s + dir * 1.6, it.lat);
    const ya = road.heightAt(a.x, a.z);
    const yb = road.heightAt(b.x, b.z);
    this._follow(it, dt, p.x, (ya + yb) / 2, p.z, p.heading + (dir > 0 ? Math.PI : 0), -Math.atan2(ya - yb, 3.2));
  }
  _stepLooseBananas(dt) {
    for (const o of this.loose) {
      if (!o.b) continue;
      o.t += dt;
      const h = this.road.heightAt(o.b.position.x, o.b.position.z);
      if (o.b.position.y < h) o.b.position.y = h + 0.1;
      if (o.t > 7) {
        this.world.removeBody(o.b);
        o.b = null;
      }
    }
  }

  _stepCart(it, dt, ahead) {
    if (ahead > 75 || ahead < -45) return this._park(it);
    const road = this.road;
    it.t += dt;
    it.grump -= dt;
    if (this._shoved(it, dt)) return void (it.v = 0);
    const i = clamp(Math.round(it.s), 0, road.n - 1);
    const stop = road.bridgeAt(it.s + this.dir * 14, 4) || road.kind[clamp(i + this.dir * 12, 0, road.n - 1)] !== 'l';
    it.bolt -= dt;
    const sp = stop ? 0 : it.bolt > 0 ? Math.max(6, this.truck.absSpeed + 1.5) : it.grump > 0 ? it.speed * 0.4 : it.speed;
    it.v = damp(it.v || 0, Math.min(sp, 9), it.bolt > 0 ? 5 : 2, dt);
    it.s += this.dir * it.v * dt;
    this._pullOver(it, it.side * (road.hw[i] + (it.grump > 0 ? 0.35 : -0.75)), 1.2, dt, 2); // asked by a horn, he makes room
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
      if (!this._stepDown(it, it.rider, dt) && it.up && !it.up.said) {
        it.up.said = true;
        this.bus.emit('road', { who: 'biker', kind: 'after', pos: () => it.rider.parts.head.position, patience: 4 });
      }
      if (it.wreck) {
        it.looseT += dt;
        this._clearOfTruck(it, it.wreck);
        const h = this.road.heightAt(it.wreck.position.x, it.wreck.position.z);
        if (it.wreck.position.y < h) it.wreck.position.y = h + 0.3;
        if (ahead < -80) {
          this.world.removeBody(it.wreck);
          it.wreck = null;
        }
      }
      return;
    }
    if (it.mode === 'wait') {
      if (ahead > 78 || ahead < 0) return;
      // one thing at a time: with company on the road ahead, it sets off from further up
      if (this.items.some((o) => STORY.has(o.kind) && o.ahead > -12 && o.ahead < 78)) {
        if (ahead < 62) it.s += this.dir * 60;
        if (it.s < 40 || it.s > this.road.n - 40) it.s = -999;
        return;
      }
      it.mode = 'ride';
    }
    if (ahead < -45) return this._park(it);
    const road = this.road;
    it.t += dt;
    it.wobble = Math.max(0, (it.wobble || 0) - dt);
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
    it.lean = damp(it.lean, clamp((it.lat - pl) / dt / 4, -0.6, 0.6) + Math.sin(it.t * 21) * 0.45 * it.wobble, 9, dt);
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
    for (const o of this.loose || []) {
      if (!o.b) continue;
      const b = o.b;
      o.mesh.position.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha) - 0.05, lerp(b.previousPosition.z, b.position.z, alpha));
      o.mesh.quaternion.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
    }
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
        case 'cowman':
        case 'nun':
        case 'pedestrian': {
          const vis = Math.abs(it.ahead ?? 999) < 95;
          it.rig.root.visible = vis;
          if (it.rope) this._rope(it, vis);
          if (!vis) break;
          if (it.mode === 'down') {
            if (it.rag) it.rag.render(alpha);
            else if (it.up) {
              this._poseUp(it, it.rig, time, it.up.t < 5);
              it.pos.copy(it.up.pos);
              it.yaw = it.up.yaw;
            }
            break;
          }
          const p = road.pointAt(it.s, it.lat);
          const hop = it.mode === 'dive' ? Math.sin(clamp(it.hop, 0, 1) * Math.PI) * 0.9 : 0;
          it.pos.set(p.x, road.heightAt(p.x, p.z) + it.rig.dims.stand + hop, p.z);
          const o = it.pose;
          const w = time * (it.kind === 'pedestrian' ? 7 : 5) + it.phase;
          const walk = it.mode === 'walk' && !it.held ? 1 : 0;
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
          o.neck[0] = 0;
          o.shL[2] = 0.12;
          o.shR[2] = -0.12;
          if (it.kind === 'nun' && it.mode === 'walk') {
            // hands together, eyes down, no idea there is a road here
            o.shL[0] = o.shR[0] = -0.85;
            o.shL[2] = -0.32;
            o.shR[2] = 0.32;
            o.elL[0] = o.elR[0] = -1.35;
            o.neck[0] = 0.32 + Math.sin(time * 2) * 0.05;
          }
          if (it.kind === 'cowman' && it.mode === 'walk') o.shL[0] = 0.5; // the rope hand trails behind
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
        case 'cow':
        case 'donkey': {
          const g = it.model;
          const on = it.active || !!it.loose || it.rise !== undefined;
          g.root.visible = on;
          if (!on) break;
          let flail = 0;
          if (it.loose) {
            const b = it.loose;
            syncRoot(g.root, b, alpha);
            g.root.position.add(T1.set(0, -it.com, 0).applyQuaternion(g.root.quaternion));
            flail = clamp(b.velocity.length() / 5, 0.1, 1);
          } else if (it.rise !== undefined) {
            const k = clamp((it.rise - 0.25) / 0.7, 0, 1);
            const e = k * k * (3 - 2 * k);
            g.root.quaternion.slerpQuaternions(it.riseFrom.q, it.riseTo.q, e);
            T1.set(0, -it.com, 0).applyQuaternion(it.riseFrom.q).add(it.riseFrom.p);
            g.root.position.lerpVectors(T1, it.riseTo.p, e);
          } else syncRoot(g.root, it.body, alpha);
          const cow = it.kind === 'cow';
          const w = flail ? Math.sin(time * 19) * flail : it.moving ? Math.sin(it.t * (it.mode === 'leave' ? 13 : cow ? 5 : 8)) * (cow ? 0.32 : 0.45) : 0;
          // up on its feet: a good shake from nose to tail
          const shake = it.rise > 0.95 && it.rise < 1.9 ? Math.sin(time * 34) * 0.22 : 0;
          g.legs[0].rotation.x = w - flail * 0.6;
          g.legs[1].rotation.x = -w - flail * 0.6;
          g.legs[2].rotation.x = -w + (it.loose ? flail * 0.6 : it.kick * 1.4);
          g.legs[3].rotation.x = w + (it.loose ? flail * 0.6 : it.kick * 1.4);
          g.body.rotation.x = it.loose ? 0 : it.kick * 0.3;
          g.body.rotation.z = shake * 0.5;
          g.head.rotation.x = Math.sin(it.t * 0.9) * 0.12 - (it.loose ? 0.4 : it.kick * 0.5) - (shake ? 0.3 : 0);
          g.head.rotation.z = shake * 1.6;
          g.head.rotation.y = !it.loose && !cow ? Math.sin(it.t * 0.4) * 0.25 : 0;
          g.ears.rotation.x = Math.sin(it.t * 2.3) * 0.15 - (flail ? 0.7 : 0);
          g.tail.rotation.z = Math.sin(it.t * 3.1) * 0.5 + shake * 2;
          break;
        }
        case 'hen':
        case 'rooster':
        case 'iguana':
          this._drawSmall(it, time);
          break;
        case 'bananas': {
          const on = it.active;
          it.model.root.visible = on;
          it.vendor.root.visible = on;
          if (!on) break;
          const r = it.model.root;
          syncRoot(r, it.body, alpha);
          r.position.y += Math.abs(Math.sin(it.t * 9)) * 0.02 * Math.min(1, it.v) + Math.sin(it.hop * Math.PI) * 0.12;
          for (const wh of it.model.wheels) wh.rotation.x -= it.v * 0.04;
          const o = it.pose;
          const loud = it.call > 1.4 || it.spill > 0;
          o.hipL[0] = o.hipR[0] = -1.35;
          o.hipL[2] = 0.35;
          o.hipR[2] = -0.35;
          o.knL[0] = o.knR[0] = 1.2;
          // the loudspeaker hand, and the hand that sells
          o.shR[0] = loud ? -1.75 : -1.0;
          o.shR[2] = 0.25;
          o.elR[0] = loud ? -1.0 : -0.6;
          o.shL[0] = it.spill > 0 ? -2.8 + Math.sin(time * 13) * 0.3 : -2.2 + Math.sin(time * 5) * 0.35;
          o.shL[2] = 0.4;
          o.elL[0] = -0.4;
          o.torso[0] = 0.05 + Math.sin(it.t * 4) * 0.04;
          it.vendor.setFace(it.spill > 3);
          T1.copy(it.model.seat);
          T1.y += Math.sin(it.hop * Math.PI) * 0.7;
          T1.applyQuaternion(r.quaternion).add(r.position);
          poseRig(it.vendor, T1, r.quaternion, o);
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
          g.horse.root.rotation.x = -Math.max(0, it.bolt - 1.9) * 0.8;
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
            if (it.wreck) {
              syncRoot(it.model.root, it.wreck, alpha);
              it.model.root.position.add(T1.set(0, -it.com, 0).applyQuaternion(it.model.root.quaternion));
              const sp = it.wreck.velocity.length();
              it.whirl = Math.max(sp, (it.whirl ?? 8) * 0.985); // the wheels take a while to accept it
              for (const wh of it.model.wheels) wh.rotation.x += it.whirl * 0.04;
            }
            if (it.rag) it.rag.render(alpha);
            else if (it.up) this._poseUp(it, it.rider, time, it.up.t < 12);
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

  _drawSmall(it, time) {
    const g = it.model;
    const on = Math.abs(it.ahead ?? 999) < 70;
    g.root.visible = on;
    if (!on) return;
    g.root.position.copy(it.pos);
    const running = it.run > 0;
    const fly = it.mode === 'fly';
    if (it.kind === 'iguana') {
      g.root.rotation.set(fly ? it.spin * 0.7 : 0, it.yaw, 0);
      if (fly) g.root.position.y += 0.2;
      const w = running || fly ? time * 30 : 0;
      g.legs.forEach((l, k) => (l.rotation.y = Math.sin(w + (k === 1 || k === 2 ? Math.PI : 0)) * (w ? 0.8 : 0)));
      g.tail.forEach((t, k) => (t.rotation.y = w ? Math.sin(w - k) * 0.35 : Math.sin(it.t * 0.8 + k * 0.5) * 0.13));
      g.body.rotation.x = running ? -0.12 : 0;
      // the head bob: a threat, as far as the iguana is concerned
      const bob = !running && it.ahead < 26 ? Math.max(0, Math.sin(it.t * 9)) * (Math.sin(it.t * 1.3) > 0 ? 1 : 0) : 0;
      g.head.rotation.x = -bob * 0.55;
      return;
    }
    const flap = fly || (running && Math.sin(it.t * 3) > -0.2) ? Math.sin(time * 42) * 0.9 + 0.7 : 0;
    g.wings[0].rotation.z = -flap;
    g.wings[1].rotation.z = flap;
    g.root.rotation.set(fly ? Math.sin(it.spin) * 0.5 : 0, it.yaw + (fly ? it.spin * 0.6 : 0), 0);
    if (running && flap) g.root.position.y += Math.abs(Math.sin(it.step * 0.5)) * 0.12;
    const st = running ? Math.sin(it.step) * 0.9 : 0;
    g.legs[0].rotation.x = fly ? 0.7 : st;
    g.legs[1].rotation.x = fly ? 0.9 : -st;
    const peck = !running && !fly && it.kind === 'hen' ? Math.max(0, Math.sin(it.t * 1.7)) * (0.7 + 0.3 * Math.sin(it.t * 14)) : 0;
    g.body.rotation.x = running ? 0.15 : peck * 0.55;
    g.head.rotation.x = running ? 0.1 : peck * 0.6;
    g.head.position.z = 0.14 + (running ? Math.sin(it.step * 2) * 0.03 : 0);
    if (it.crowT > 0) {
      const k = Math.min(1, it.crowT * 4, (1.6 - it.crowT) * 6);
      g.body.rotation.x = -0.45 * k;
      g.head.rotation.x = -0.5 * k + Math.sin(time * 30) * 0.05;
      g.wings[0].rotation.z = -0.5 * k;
      g.wings[1].rotation.z = 0.5 * k;
    }
  }

  /** The rope between the man and the first cow, with a bit of slack in it. */
  _rope(it, vis) {
    const c = it.herd[0];
    it.rope.visible = vis && c.active && !c.loose && c.rise === undefined && it.mode === 'walk';
    if (!it.rope.visible) return;
    const a = it.rope.geometry.attributes.position;
    const h = it.rig.parts.armLL.position;
    T1.set(0, 1.4, 1.25).applyQuaternion(c.model.root.quaternion).add(c.model.root.position);
    a.setXYZ(0, h.x, h.y - 0.1, h.z);
    a.setXYZ(1, (h.x + T1.x) / 2, (h.y + T1.y) / 2 - 0.35, (h.z + T1.z) / 2);
    a.setXYZ(2, T1.x, T1.y, T1.z);
    a.needsUpdate = true;
  }
}

function syncRoot(root, b, alpha) {
  root.position.set(lerp(b.previousPosition.x, b.position.x, alpha), lerp(b.previousPosition.y, b.position.y, alpha), lerp(b.previousPosition.z, b.position.z, alpha));
  Q2.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
  root.quaternion.copy(Q2);
}
