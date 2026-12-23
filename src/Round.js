import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { CONFIG, GROUP } from './config.js';
import { Bus, Rng, clamp, setFilter } from './util.js';
import { RoadGenerator } from './RoadGenerator.js';
import { Truck } from './Truck.js';
import { Passengers, STATE } from './Passengers.js';
import { Bridges } from './Bridges.js';
import { Obstacles } from './Obstacles.js';
import { Weather } from './Weather.js';
import { scatter } from './Scatter.js';
import { Talk } from './Talk.js';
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
    const W = CONFIG.world;

    const world = (this.world = new CANNON.World({ gravity: new CANNON.Vec3(0, -W.GRAVITY, 0) }));
    world.allowSleep = true;
    world.solver.iterations = W.SOLVER_ITERATIONS;
    world.solver.tolerance = 1e-4;
    world.broadphase = new CANNON.NaiveBroadphase();
    const mat = (this.materials = {});
    for (const n of ['ground', 'truck', 'rider', 'ragdoll', 'baby', 'boulder', 'bridge']) mat[n] = new CANNON.Material(n);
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
    this.obstacles = new Obstacles({ world, road: this.road, dir: this.dir, truck: this.truck, materials: mat, group: this.group, bus: this.bus, seed: this.seed, only: obstacles, evening, nunAboard: this.passengers.list.some((p) => p.type === 'nun') });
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
    this.struggle = { t: 0, x: 0, z: 0 };
    this.recoveries = 0;
    this.topSpeed = 0;
    this.maxAir = 0;
    this.par = Math.abs(this.finishS - this.startS) / CONFIG.score.BUS_SPEED; // seconds the bus takes
    this.emptyT = 0;
    this.saved = 0;
    this.bus.on('back', () => this.saved++);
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
        p.body = new CANNON.Body({ mass: 0, material: this.materials.boulder });
        if (p.h) p.body.addShape(new CANNON.Box(new CANNON.Vec3(p.r, p.h / 2, p.r)), new CANNON.Vec3(0, p.h / 2, 0));
        else p.body.addShape(new CANNON.Sphere(p.r));
        p.body.matter = p.r > 1 ? 'house' : p.h ? 'tree' : 'stone';
        p.body.position.set(p.x, p.y, p.z);
        setFilter(p.body, GROUP.PROP, GROUP.TRUCK | GROUP.RAGDOLL);
      }
      this.world.addBody(p.body);
      this.liveProps.add(p);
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
    for (let k = 0; k < 30; k++) {
      const q = clamp(s - this.dir * k * 2, 12, road.n - 13);
      const p = road.pointAt(q, 0);
      if (road.bridgeAt(q, 4.5)) continue;
      if (road.mudholes.some((m) => Math.hypot(m.x - p.x, m.z - p.z) < m.r + 3)) continue;
      if (solid.some((o) => { const c = at(o); return Math.hypot(c.x - p.x, c.z - p.z) < 5 || (o.kind === 'log' && Math.abs(o.s - q) < 5); })) continue;
      return q;
    }
    return clamp(s, 12, road.n - 13);
  }

  /** Put the truck back on the road. Everyone aboard loses their footing a bit. */
  recover() {
    if (this.finished || this.boarding?.active) return;
    const s = this._clearSpot(this.safeS - this.dir * 3);
    this._placeTruck(s);
    this.safeS = s;
    this.s = s;
    this.passengers.reseat();
    this.flipT = 0;
    this.offT = 0;
    this.stuckT = 0;
    this.struggle.t = 0;
    this.recoveries++;
    this.bus.emit('recover', {});
  }

  /** The scheduled bus left at the same moment, and it has seats. */
  get busProgress() {
    return clamp(this.time / this.par, 0, 1);
  }

  get progress() {
    return clamp((this.s - this.startS) / (this.finishS - this.startS), 0, 1);
  }

  /** Hold the truck while the last few people climb on. */
  board() {
    this.boarding = new Boarding(this);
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
    this.offT = !onRoad && truck.absSpeed < 1.2 ? this.offT + dt : 0;
    this.stuckT = Math.abs(input.throttle) > 0.4 && truck.absSpeed < 0.5 ? this.stuckT + dt : 0;
    // shuffling back and forth without getting anywhere counts as stuck too
    const sg = this.struggle;
    if (Math.hypot(b.position.x - sg.x, b.position.z - sg.z) > 4.5) Object.assign(sg, { t: 0, x: b.position.x, z: b.position.z });
    else if (Math.abs(input.throttle) > 0.4) sg.t += dt;
    const need = this.flipT > 0.8 || this.offT > 1.2 || this.stuckT > 2.5 || sg.t > 7;
    if (need !== this.needHelp) {
      this.needHelp = need;
      this.bus.emit('help', { need });
    }
    if (this.flipT > 2.6 || this.offT > 2.8) this.recover();

    if ((this.s - this.finishS) * this.dir >= 0 && onRoad) this._finish(true);
    else {
      const { passengers } = this;
      this.emptyT = passengers.aboard === 0 ? this.emptyT + dt : 0;
      if (this.emptyT > 0 && this.emptyT <= dt) this.bus.emit('empty', {});
      if (this.emptyT > 0.4 && (!passengers.hopeful || (this.emptyT > CONFIG.chase.EMPTY_TIME && !passengers.running.some((p) => p.run.climb >= 0)))) this._finish(false);
    }
    if (!this.busPassed && this.started && this.busProgress > this.progress + 0.02 && this.time > 6) {
      this.busPassed = true;
      this.bus.emit('bus', {});
    }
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
      stars: arrived && aboard >= this.target ? [true, aboard === this.total, this.time <= this.par] : [false, false, false],
      saved: this.saved,
      recoveries: this.recoveries,
      topSpeed: this.topSpeed,
      maxAir: this.maxAir,
      fallen: this.passengers.list.filter((p) => !isIn(p)),
    };
    this.bus.emit('finish', this.result);
  }

  render(alpha, time, dt) {
    this.truck.render(alpha);
    this.bridges.render(alpha);
    this.passengers.render(alpha, time, dt);
    this.obstacles.render(alpha, time);
  }
}
