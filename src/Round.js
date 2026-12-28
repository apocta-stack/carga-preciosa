import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG, GROUP } from './config.js';
import { lerp, Bus, Rng, clamp, setFilter } from './util.js';
import { RoadGenerator } from './RoadGenerator.js';
import { Truck } from './Truck.js';
import { Passengers, STATE } from './Passengers.js';
import { Bridges } from './Bridges.js';
import { Obstacles } from './Obstacles.js';
import { Weather } from './Weather.js';
import { scatter } from './Scatter.js';
import { Talk } from './Talk.js';
import { Style } from './Style.js';
import { Arrival } from './Arrival.js';
import { beaten } from './Roads.js';
import { Boarding } from './Boarding.js';

const IDLE = { steer: 0, throttle: 0, handbrake: true };

/**
 * One complete drive: the physics world and everything in it. Knows nothing about the screen,
 * so the same class runs in the browser and in the headless checks (npm run verify).
 */
export class Round {
  constructor({ seed, direction = 'up', total, legs, bridges, obstacles, weather, startS, nun, level, evening } = {}) {
    this.evening = evening; // what this player has met before: see GameLoop
    this.seed = seed >>> 0;
    this.direction = direction;
    this.dir = direction === 'up' ? 1 : -1;
    this.bus = new Bus();
    this.group = new THREE.Group();
    this.rng = new Rng(this.seed + 11);
    this.hour = new Rng(this.seed + 53).pick(CONFIG.world.HOURS); // the light this road always has
    const W = CONFIG.world;

    const world = (this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -W.GRAVITY, 0) }));
    world.allowSleep = true;
    world.solver.iterations = W.SOLVER_ITERATIONS;
    world.solver.tolerance = 1e-4;
    world.broadphase = new CANNON.NaiveBroadphase();
    const mat = (this.materials = {});
    for (const n of ['ground', 'truck', 'rider', 'ragdoll', 'baby', 'boulder', 'rooted', 'bridge']) mat[n] = new CANNON.Material(n);
    const pair = (a, b, friction, restitution) => world.addContactMaterial(new CANNON.ContactMaterial(mat[a], mat[b], { friction, restitution }));
    const R = CONFIG.ragdoll;
    world.defaultContactMaterial.friction = 0.3;
    world.defaultContactMaterial.restitution = 0.05;
    pair('truck', 'rider', 0.04, 0);
    pair('rider', 'rider', 0.02, 0);
    pair('truck', 'ground', 0.32, 0.05);
    this.scrape = world.contactmaterials[world.contactmaterials.length - 1];
    pair('truck', 'bridge', 0.4, 0.05);
    pair('truck', 'boulder', 0.25, 0.05);
    pair('truck', 'rooted', 0.03, 0.05); // a trunk along the flank lets the truck slide past instead of holding it
    pair('ragdoll', 'rooted', 0.2, 0.5);
    pair('ragdoll', 'ground', R.FRICTION, R.BOUNCE);
    pair('ragdoll', 'bridge', R.FRICTION, R.BOUNCE);
    pair('ragdoll', 'boulder', 0.2, 0.5);
    pair('ragdoll', 'truck', 0.2, 0.3);
    pair('baby', 'ground', 0.3, 0.62);
    pair('baby', 'bridge', 0.3, 0.62);
    pair('boulder', 'ground', 0.7, 0.22);

    this.road = new RoadGenerator(this.seed, { legs, bridges });
    world.addBody(this.road.createBody(mat.ground));
    this.scatter = scatter(this.road);
    this._propBodies();

    this.weather = new Weather({ seed: this.seed, bus: this.bus, fixed: weather });
    this.truck = new Truck({ world, road: this.road, bus: this.bus, materials: mat, env: this.weather });
    this.group.add(this.truck.mesh.root);
    this.bridges = new Bridges({ world, road: this.road, material: mat.bridge, group: this.group, bus: this.bus });

    const n = this.road.n;
    this.startS = startS ?? (this.dir > 0 ? 24 : n - 1 - 24);
    this.finishS = this.dir > 0 ? this.road.cabanasGate : this.road.marcalaGate;
    this.safeS = this.startS;
    this._placeTruck(this.startS);

    const P = CONFIG.passengers;
    this.passengers = new Passengers({ world, road: this.road, truck: this.truck, materials: mat, group: this.group, bus: this.bus, rng: this.rng, total, nun });
    this.obstacles = new Obstacles({ world, road: this.road, dir: this.dir, truck: this.truck, materials: mat, group: this.group, bus: this.bus, seed: this.seed, only: obstacles, nunAboard: this.passengers.list.some((p) => p.type === 'nun') });
    this.passengers.crowd = this.obstacles.items;
    this.total = this.passengers.total;
    // still a throw of the dice, but within reach: the better you know this road, the more people it asks for
    const dice = this.rng.int(P.TARGET_MIN, P.TARGET_MAX);
    this.target = clamp(level === undefined ? dice : P.TARGET_MIN + Math.min(level, P.TARGET_LEVELS) + (dice % 2), 1, Math.max(1, this.total - (level > 3 ? 1 : 2)));

    this.time = 0; // driving time, starts with the first touch of the throttle
    this.started = false;
    this.s = this.startS;
    this.lat = 0;
    this.finished = false;
    this.result = null;
    this.flipT = 0;
    this.offT = 0;
    this.stuckT = 0;
    this.struggle = { t: 0, tried: 0, x: 0, z: 0 };
    this.recoveries = 0;
    this.topSpeed = 0;
    this.maxAir = 0;
    this.par = Math.abs(this.finishS - this.startS) / CONFIG.score.BUS_SPEED; // seconds the bus takes
    this.emptyT = 0;
    this.waitedT = 0;
    this.saved = 0;
    this.fell = 0; // how many times somebody landed on the road
    this.bus.on('fall', () => this.fell++);
    this.bus.on('back', () => this.saved++);
    this.style = new Style(this);
    this.talk = new Talk(this);
    this.bus.on('land', ({ air }) => (this.maxAir = Math.max(this.maxAir, air)));
  }

  _propBodies() {
    // trees and roadside rocks exist in the physics world only near the action
    this.props = this.scatter.solids.map((o) => ({ ...o, body: null }));
    this.propGrid = new Map();
    for (const p of this.props) {
      const k = `${Math.floor(p.x / 20)},${Math.floor(p.z / 20)}`;
      if (!this.propGrid.has(k)) this.propGrid.set(k, []);
      this.propGrid.get(k).push(p);
    }
    this.liveProps = new Set();
    this.push = 1; // the way the driver last tried to go
    this.propT = 0;
  }
  _updateProps() {
    const want = new Set();
    const around = (x, z, r) => {
      for (let i = Math.floor((x - r) / 20); i <= Math.floor((x + r) / 20); i++) {
        for (let j = Math.floor((z - r) / 20); j <= Math.floor((z + r) / 20); j++) {
          for (const p of this.propGrid.get(`${i},${j}`) || []) if ((p.x - x) ** 2 + (p.z - z) ** 2 < r * r) want.add(p);
        }
      }
    };
    const t = this.truck.body.position;
    around(t.x, t.z, 9);
    for (const p of this.passengers.list) if (p.state === STATE.RAGDOLL) around(p.rag.bodies.torso.position.x, p.rag.bodies.torso.position.z, 7);
    for (const p of this.liveProps) {
      if (!want.has(p)) {
        this.world.removeBody(p.body);
        this.liveProps.delete(p);
      }
    }
    for (const p of want) {
      if (this.liveProps.has(p)) continue;
      if (!p.body) {
        p.body = new CANNON.Body({ mass: 0, material: this.materials.rooted });
        if (p.h) p.body.addShape(new CANNON.Box(new CANNON.Vec3(p.r, p.h / 2, p.r)), new CANNON.Vec3(0, p.h / 2, 0));
        else p.body.addShape(new CANNON.Sphere(p.r));
        p.body.matter = p.what || (p.goods ? 'goods' : p.r > 1 ? 'house' : p.pole ? 'pole' : p.h ? 'tree' : 'stone');
        p.body.position.set(p.x, p.y, p.z);
        setFilter(p.body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
      }
      this.world.addBody(p.body);
      this.liveProps.add(p);
    }
  }

  /** Fences are for goats. A truck goes through, and pays with a little speed. */
  _fences() {
    const { truck } = this;
    const b = truck.body;
    if (truck.absSpeed < 0.6) return;
    const f = truck.fwd;
    const r = truck.right;
    for (const p of this.scatter.fence) {
      if (p.down && (!p.prev || p.open)) continue;
      const q = p.prev || p;
      const mx = (p.x + q.x) / 2 - b.position.x;
      const mz = (p.z + q.z) / 2 - b.position.z;
      if (mx * mx + mz * mz > 30) continue;
      const inside = (x, z) => Math.abs((x - b.position.x) * r.x + (z - b.position.z) * r.z) < 1.02 && Math.abs((x - b.position.x) * f.x + (z - b.position.z) * f.z) < 2.55;
      const parts = [];
      if (!p.down && inside(p.x, p.z)) {
        p.down = true;
        parts.push(p.parts || []);
        const next = this.scatter.fence.find((n) => n.prev === p);
        if (next && !next.open) {
          next.open = true;
          parts.push(next.rails || []);
        }
      }
      if (p.prev && !p.open && (p.down || [0.2, 0.4, 0.6, 0.8].some((k) => inside(lerp(p.x, q.x, k), lerp(p.z, q.z, k))))) {
        p.open = true;
        parts.push(p.rails || []);
      }
      if (!parts.length) continue;
      b.velocity.x *= CONFIG.truck.FENCE;
      b.velocity.z *= CONFIG.truck.FENCE;
      this.bus.emit('fence', { parts, pos: { x: p.x, y: p.y + 0.7, z: p.z }, v: truck.absSpeed });
    }
  }

  /** Banana plants go down under the truck. */
  _snapPlants() {
    const { truck } = this;
    const b = truck.body;
    if (truck.absSpeed < 0.3) return;
    const f = truck.fwd;
    const r = truck.right;
    for (const p of this.scatter.banana) {
      if (p.down) continue;
      const x = p.x - b.position.x;
      const z = p.z - b.position.z;
      if (x * x + z * z > 9 || Math.abs(p.y - b.position.y) > 2.5) continue;
      if (Math.abs(x * r.x + z * r.z) > 1.05 || Math.abs(x * f.x + z * f.z) > 2.5) continue;
      p.down = true;
      b.velocity.x *= CONFIG.obstacles.PLANT;
      b.velocity.z *= CONFIG.obstacles.PLANT;
      this.bus.emit('fence', { parts: [p.keep], pos: { x: p.x, y: p.y + 0.9, z: p.z }, v: truck.absSpeed, leaf: true });
    }
  }

  /** Is a tree or a post touching the truck in the way it wants to go, or along its side? */
  _heldBy(throttle) {
    const { truck } = this;
    const b = truck.body;
    return this.world.contacts.some((c) => {
      const o = c.bi === b ? c.bj : c.bj === b ? c.bi : null;
      if (!o || o.material !== this.materials.rooted) return false;
      const at = c.bi === b ? c.ri : c.rj;
      return (at.x * truck.fwd.x + at.y * truck.fwd.y + at.z * truck.fwd.z) * Math.sign(throttle) > -1.2;
    });
  }

  /** A trunk that ended up under the truck, not in front of it, must not hold it for ever. */
  _unwedge() {
    const { truck } = this;
    const b = truck.body;
    // held in front and behind: gas and reverse both tried, and still here
    const boxed = this.struggle.tried === 3 && this.struggle.t > CONFIG.truck.BOXED && (truck.strain || 0) > 0.9;
    for (const p of this.liveProps) {
      if (p.r > 1 || p.what === 'gate') continue;
      const x = p.x - b.position.x;
      const z = p.z - b.position.z;
      const u = Math.abs(x * truck.right.x + z * truck.right.z);
      const v = Math.abs(x * truck.fwd.x + z * truck.fwd.z);
      if (p.loose ? u > 1.6 || v > 3.1 : ((truck.strain || 0) > 0.9 || this.stuckT > 1) && truck.absSpeed < 0.6 && u < 1.15 + p.r && v < (boxed && !p.pole ? 2.7 + p.r : 2.45)) {
        p.loose = !p.loose;
        // it goes over the way the truck pushes, and comes back up when the truck has passed (World.js draws it)
        if (p.tree) this.bus.emit('bow', { tree: p.tree, down: p.loose, x: truck.fwd.x * this.push, z: truck.fwd.z * this.push });
        setFilter(p.body, GROUP.PROP, p.loose ? GROUP.RAGDOLL : GROUP.TRUCK | GROUP.RAGDOLL);
      }
    }
  }

  _placeTruck(s) {
    const p = this.road.pointAt(s, 0);
    const yaw = p.heading + (this.dir > 0 ? Math.PI : 0);
    const a = this.road.pointAt(s + this.dir * 1.6, 0);
    const b = this.road.pointAt(s - this.dir * 1.6, 0);
    const pitch = Math.atan2(this.road.heightAt(a.x, a.z) - this.road.heightAt(b.x, b.z), 3.2);
    const y = (this.road.heightAt(a.x, a.z) + this.road.heightAt(b.x, b.z)) / 2;
    this.truck.place(p.x, y + 0.72, p.z, yaw, pitch);
  }

  /** The first piece of road at or behind `s` with nothing on it: no bridge, mud hole, rock or animal. */
  _clearSpot(s) {
    const { road } = this;
    // animals and carts live at a road position; their bodies are parked elsewhere until the truck is near
    const at = (o) => {
      const b = o.wreck || o.loose || (o.kind === 'boulder' || (o.kind === 'log' && !o.still) ? o.body : null);
      if (b) return b.position;
      return o.kind === 'log' ? o : road.pointAt(clamp(o.s, 0, road.n - 1), o.lat);
    };
    const solid = this.obstacles.items.filter((o) => !['pedestrian', 'rockfall', 'nun', 'cowman', 'hen', 'rooster', 'iguana'].includes(o.kind) && !(o.kind === 'moto' && o.mode !== 'crashed'));
    const clear = (q) => {
      const p = road.pointAt(q, 0);
      if (road.bridgeAt(q, 4.5)) return false;
      // and room to get going: not nose to nose with the thing that just stopped you
      if (solid.some((o) => { const c = at(o); const d = road.project(c.x, c.z); return (d.s - q) * this.dir > 0 && (d.s - q) * this.dir < CONFIG.controls.RESCUE_CLEAR && Math.abs(d.lat) < 2.6; })) return false;
      if (road.mudholes.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < m.r + 3)) return false;
      return !solid.some((o) => { const c = at(o); return Math.hypot(c.x - p.x, c.z - p.z) < 5 || (o.kind === 'log' && Math.abs(o.s - q) < 5); });
    };
    // a mud hole whose middle is behind you has been dealt with: no second helping
    const hole = road.mudholes.find((m) => (s - m.s) * this.dir > -1 && (s - m.s) * this.dir < m.r + 4);
    if (hole) {
      const past = clamp(hole.s + this.dir * (hole.r + 4), 12, road.n - 13);
      if (clear(past)) return past;
    }
    for (let k = 0; k < 30; k++) {
      const q = clamp(s - this.dir * k * 2, 12, road.n - 13);
      if (clear(q)) return q;
      // a few metres on is fairer than a long way back
      const on = clamp(s + this.dir * k * 2, 12, road.n - 13);
      if (k * 2 <= CONFIG.controls.RESCUE_AHEAD && clear(on)) return on;
    }
    return clamp(s, 12, road.n - 13);
  }

  /** Put the truck back on the road. Everyone aboard loses their footing a bit. */
  recover() {
    if (this.finished || this.boarding?.active) return;
    const s = this._clearSpot(this.safeS - this.dir * 3);
    const lost = (this.s - s) * this.dir;
    this._placeTruck(s);
    this.safeS = s;
    this.s = s;
    this.passengers.reseat();
    this.flipT = 0;
    this.offT = 0;
    this.stuckT = 0;
    this.struggle.t = 0;
    this.struggle.tried = 0;
    this.recoveries++;
    if (this.started) this.time += CONFIG.score.RESCUE_COST;
    this.bus.emit('recover', { lost });
  }

  /** The scheduled bus left at the same moment, and it has seats. (Or whoever is next to beat here: see GameLoop.) */
  get busProgress() {
    return clamp(this.time / (this.pace?.secs ?? this.par), 0, 1);
  }

  get progress() {
    // off the road it counts from where the road was left: that is also where a rescue leads
    return clamp(((this.onRoad || this.finished ? this.s : this.safeS) - this.startS) / (this.finishS - this.startS), 0, 1);
  }

  /** Hold the truck while the last few people climb on. */
  board(brief = false) {
    this.boarding = new Boarding(this, brief);
  }

  step(dt, input) {
    const { truck, road } = this;
    if (this.boarding?.active) {
      if (Math.abs(input.throttle) > 0.05 || input.handbrake) this.boarding.hurry();
      this.boarding.step(dt);
      input = IDLE;
    }
    if (!this.started && input !== IDLE && (Math.abs(input.throttle) > 0.05 || input.handbrake)) this.started = true;
    if (this.started && !this.finished) this.time += dt;
    this.weather.step(dt);
    this.propT -= dt;
    if (this.propT <= 0) {
      this.propT = 0.1;
      this._updateProps();
      this._unwedge();
    }
    if (!this.onRoad) {
      this._fences();
      this._snapPlants();
    }
    // upright, the body slides along a bank instead of hanging on it; on its side it digs in
    this.scrape.friction = truck.up.y > 0.6 ? 0.03 : 0.32;
    this.obstacles.truckLat = this.lat;
    truck.roadS = this.s;
    truck.roadLat = this.lat;
    truck.preStep(dt, input);
    this.bridges.preStep(dt, truck.body.position);
    this.passengers.preStep(dt);
    this.obstacles.preStep(dt, this.s);
    this.world.step(dt);
    this.passengers.postStep(dt);
    this.arrival?.step(dt);
    this.style.step(dt);
    this.talk.step(dt);

    const b = truck.body;
    const p = road.project(b.position.x, b.position.z);
    this.lat = p.lat;
    const hw = road.hw[clamp(Math.round(p.s), 0, road.n - 1)];
    const onRoad = Math.abs(p.lat) < hw + 0.5 && Math.abs(b.position.y - road.pointAt(p.s).y) < 2.2;
    if (onRoad) {
      const jump = (p.s - this.safeS) * this.dir;
      if (truck.grounded >= 3 && truck.up.y > 0.75) {
        if (jump > 45 && !this.finished) this.bus.emit('shortcut', { metres: Math.round(jump) });
        if (jump > 0) this.safeS = p.s;
      }
    }
    this.s = p.s;
    this.onRoad = onRoad;
    if (this.started) this.topSpeed = Math.max(this.topSpeed, truck.absSpeed);

    if (this.finished) return;
    // rescue logic
    const floor = road.heightAt(b.position.x, b.position.z);
    if (b.position.y < floor - 1.5) b.position.y = floor + 1;
    this.flipT = truck.up.y < 0.35 ? this.flipT + dt : 0;
    // hanging off a bridge or lying under it counts as off the road, even right in the middle of it
    const deck = road.bridgeAt(p.s, 1);
    this.hung = truck.up.y < 0.75 || (!!deck && (truck.grounded < 2 || b.position.y < road.pointAt(p.s).y - 0.6));
    // (sliding slowly down a bank on its side or its nose is no driving either; crawling along it on its wheels is)
    const slow = truck.absSpeed < (this.hung && truck.grounded < 3 ? 3 : 1.2);
    if (!this.hung && this.passengers.coming) this.offT = 0; // parked beside the road for somebody who is running: not stuck
    else if ((!onRoad || this.hung) && slow) this.offT = Math.min(this.offT + dt * (this.hung || Math.abs(input.throttle) > 0.1 ? 1 : CONFIG.controls.PARKED), 1.6);
    else this.offT = this.hung ? Math.max(0, this.offT - dt) : 0;
    this.stuckT = Math.abs(input.throttle) > 0.4 && truck.absSpeed < 0.5 ? this.stuckT + dt : 0;
    if (Math.abs(input.throttle) > 0.1) this.push = Math.sign(input.throttle);
    // shuffling back and forth without getting anywhere counts as stuck too
    const sg = this.struggle;
    if (Math.hypot(b.position.x - sg.x, b.position.z - sg.z) > 4.5) Object.assign(sg, { t: 0, tried: 0, x: b.position.x, z: b.position.z });
    else if (Math.abs(input.throttle) > 0.4) {
      sg.t += dt;
      // only a trunk that really holds that end counts
      const way = input.throttle > 0 ? 1 : 2;
      if (truck.absSpeed < 0.6 && !(sg.tried & way) && this._heldBy(input.throttle)) sg.tried |= way;
    }
    const need = this.flipT > 0.8 || (truck.absSpeed < CONFIG.obstacles.SCARY + 1 && (this.offT > 1.2 || this.stuckT > 2.5 || sg.t > 7));
    if (need !== this.needHelp) {
      this.needHelp = need;
      this.bus.emit('help', { need });
    }
    if (this.flipT > 2.6) this.recover(); // beside the road is a fine place to wait for people: there, only the player decides

    if ((this.s - this.finishS) * this.dir >= 0 && onRoad) this._finish(true);
    else {
      const { passengers } = this;
      this.emptyT = passengers.aboard === 0 ? this.emptyT + dt : 0;
      // standing still for people who are on their way, as the game asks: that time does not count
      if (!this.emptyT) this.waitedT = 0;
      else if (truck.absSpeed < CONFIG.chase.BOARD_SPEED && passengers.running.length) this.waitedT = Math.min(this.waitedT + dt, CONFIG.chase.EMPTY_WAIT);
      if (this.emptyT > 0 && this.emptyT <= dt) this.bus.emit('empty', {});
      if (this.emptyT > 0.4 && (!passengers.hopeful || (this.emptyT - this.waitedT > CONFIG.chase.EMPTY_TIME && !passengers.running.some((p) => p.run.climb >= 0)))) this._finish(false);
    }
    if (!this.busIn && this.time > this.par && Math.abs(this.finishS - this.s) > CONFIG.arrival.BUS_SEEN) this._parkBus();
    if (!this.busPassed && this.started && this.busProgress > this.progress + 0.02 && this.time > 6) {
      this.busPassed = true;
      this.bus.emit('bus', {});
    }
  }

  /** The bus was faster: it stands in the square, as buses do. */
  _parkBus() {
    const A = CONFIG.arrival;
    const p = this.road.pointAt(this.finishS + this.dir * A.BUS_AT, A.BUS_LAT);
    const yaw = p.heading + (this.dir > 0 ? 0 : Math.PI);
    const y = this.road.heightAt(p.x, p.z);
    this.busIn = { x: p.x, y, z: p.z, yaw };
    const b = new CANNON.Body({ mass: 0, material: this.materials.boulder });
    b.addShape(new CANNON.Box(new CANNON.Vec3(1.1, 1.3, 3.4)), new CANNON.Vec3(0, 1.4, 0));
    b.matter = 'bus';
    b.position.set(p.x, y, p.z);
    b.quaternion.setFromEuler(0, yaw, 0);
    setFilter(b, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
    this.world.addBody(b);
  }

  _finish(arrived) {
    this.finished = true;
    this.passengers.over = true;
    // someone halfway over the tailgate at the gate has arrived
    for (const p of this.passengers.list) p.chasing = p.state === STATE.RUNNING; // for the results card
    const isIn = (p) => [STATE.RIDING, STATE.SLIPPING, STATE.CLIMBING].includes(p.state);
    const aboard = this.passengers.list.filter(isIn).length;
    this.result = {
      arrived,
      delivered: arrived ? aboard : 0,
      aboard,
      total: this.total,
      target: this.target,
      win: arrived && aboard >= this.target,
      time: this.time,
      par: this.par,
      beat: arrived && aboard >= this.target ? beaten(this.time, this.par) : 0,
      // diving down the mountain and picking everybody up again is quick, not perfect
      perfect: arrived && !this.fell && aboard === this.passengers.total && beaten(this.time, this.par) >= CONFIG.score.PERFECT_BEATS,
      stars: arrived && aboard >= this.target ? [true, aboard === this.total, this.time <= this.par] : [false, false, false],
      saved: this.saved,
      fell: this.fell,
      recoveries: this.recoveries,
      topSpeed: this.topSpeed,
      maxAir: this.maxAir,
      applause: this.style.points,
      chain: this.style.best,
      fallen: this.passengers.list.filter((p) => !isIn(p)),
    };
    if (arrived) this.arrival = new Arrival(this);
    this.bus.emit('finish', this.result);
  }

  render(alpha, time, dt) {
    this.truck.render(alpha);
    this.bridges.render(alpha);
    this.passengers.render(alpha, time, dt);
    this.obstacles.render(alpha, time);
  }
}
