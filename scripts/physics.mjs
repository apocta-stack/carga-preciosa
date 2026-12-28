// Real-world checks on the truck, on a flat test yard: node scripts/physics.mjs  (exit 1 if any fails)
import * as CANNON from 'cannon-es';
import { Truck } from '../src/Truck.js';
import { Bus } from '../src/util.js';
import { Round } from '../src/Round.js';
import { CONFIG, SURF, GROUP } from '../src/config.js';
import * as SCRIPT from '../src/script.js';
const T = CONFIG.truck;
const G = CONFIG.world.GRAVITY;
const dt = CONFIG.world.FIXED_DT;
let bad = 0;
const check = (name, v, lo, hi, unit = '') => {
  const ok = v >= lo && v <= hi;
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}: ${v.toFixed(2)}${unit}   (expected ${lo.toFixed(2)} to ${hi.toFixed(2)})`);
};
const IDLE = { steer: 0, throttle: 0, handbrake: false };

function yard(type) {
  const world = new CANNON.World({ gravity: new CANNON.Vec3(0, -G, 0) });
  const ground = new CANNON.Body({ mass: 0 });
  ground.addShape(new CANNON.Plane());
  ground.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
  ground.collisionFilterGroup = GROUP.GROUND;
  for (const s of ground.shapes) s.collisionFilterGroup = GROUP.GROUND;
  world.addBody(ground);
  const road = { surfaceAt: () => ({ type }), bumpAt: () => 0, bridgeAt: () => null, heightAt: () => 0 };
  const truck = new Truck({ world, road, bus: new Bus(), materials: {}, env: { wetness: 0 } });
  truck.place(0, 0.7, 0, 0);
  const step = (input) => {
    truck.preStep(dt, input);
    world.step(dt);
    truck._axes();
  };
  for (let i = 0; i < 360; i++) step(IDLE);
  return { truck, step };
}
const launch = (t, v) => t.body.velocity.set(t.fwd.x * v, 0, t.fwd.z * v);

// 1. gravity: a truck in the air falls like anything else
{
  const { truck, step } = yard(SURF.dirt);
  truck.place(0, 12, 0, 0);
  const y0 = truck.body.position.y;
  for (let i = 0; i < 120; i++) step(IDLE);
  check('falls in one second', y0 - truck.body.position.y, 4.7, 5.05, ' m');
}
// 2. suspension: rests on its springs, and bounces at a real pickup's rate
{
  const { truck, step } = yard(SURF.dirt);
  const load = truck.wheels.reduce((a, w) => a + w.load, 0);
  check('wheels carry the truck weight', load / (T.MASS * G), 0.97, 1.03, ' x weight');
  check('spring sag at rest', truck.wheels.reduce((a, w) => a + w.x, 0) / 4, 0.08, 0.18, ' m');
  truck.body.position.y -= 0.1;
  const rest = truck.body.position.y + 0.1;
  let last = -1;
  const cross = [];
  for (let i = 0; i < 300; i++) {
    step(IDLE);
    const s = Math.sign(truck.body.position.y - rest);
    if (s && s !== last) cross.push((i * dt)), (last = s);
  }
  if (cross.length > 1) check('body bounce rate', 0.5 / (cross[1] - cross[0]), 0.9, 2.4, ' Hz');
}
// 3. braking distance follows friction: v squared / (2 mu g)
for (const n of ['packed', 'dirt', 'rock', 'wetrock', 'mud']) {
  const { truck, step } = yard(SURF[n]);
  launch(truck, 12);
  truck.speed = 12;
  const z0 = truck.body.position.z;
  let i = 0;
  let dive = 0;
  while (truck.speed > 0.3 && i++ < 1500) {
    step({ steer: 0, throttle: -1, handbrake: false });
    dive = Math.min(dive, truck.fwd.y);
  }
  const mu = Math.min(CONFIG.surfaces[n].grip, T.BRAKE_FORCE / (T.MASS * G));
  // friction plus the surface's own drag: dv/dt = -(mu g + c v), integrated
  const c = (4 * (CONFIG.surfaces[n].drag + 4)) / T.MASS;
  const a = mu * G;
  const ideal = 12 / c - (a / (c * c)) * Math.log(1 + (c * 12) / a);
  check(`stops from 43 km/h on ${n}`, Math.abs(truck.body.position.z - z0), ideal * 0.72, ideal * 1.3, ' m');
  if (n === 'dirt') check('nose dives under braking', Math.asin(-dive) * 57.3, 0.8, 7, ' deg');
}
// 4. cornering: cannot beat friction, leans outward, does not roll over on flat dirt
for (const n of ['dirt', 'mud']) {
  const { truck, step } = yard(SURF[n]);
  launch(truck, 11);
  let peak = 0;
  let run = 0;
  let lean = 0;
  let k = 0;
  let inner = 0;
  let outer = 0;
  for (let i = 0; i < 260; i++) {
    const y0 = Math.atan2(truck.body.velocity.x, truck.body.velocity.z);
    const v = Math.hypot(truck.body.velocity.x, truck.body.velocity.z);
    step({ steer: 1, throttle: n === 'mud' ? 0 : 0.5, handbrake: false }); // power eats sideways grip in mud
    let d = Math.atan2(truck.body.velocity.x, truck.body.velocity.z) - y0;
    if (d > Math.PI) d -= 2 * Math.PI;
    if (d < -Math.PI) d += 2 * Math.PI;
    // grip in g, averaged over about a quarter of a second
    run += ((Math.abs(d) / dt) * v - run) * (dt / 0.25);
    peak = Math.max(peak, run);
    if (i > 90) {
      lean += truck.right.y;
      inner += truck.wheels[0].load + truck.wheels[2].load;
      outer += truck.wheels[1].load + truck.wheels[3].load;
      k++;
    }
  }
  const gee = peak / G;
  check(`cornering grip on ${n}`, gee, CONFIG.surfaces[n].grip * 0.6, CONFIG.surfaces[n].grip * 1.03, ' g');
  check(`body leans outward on ${n}`, (-lean / k) * 57.3, n === 'dirt' ? 1.5 : 0.3, 12, ' deg');
  check(`outside tyres carry more on ${n}`, outer / inner, 1.15, 12, ' x');
  check(`still upright after cornering on ${n}`, truck.up.y, 0.95, 1);
}
// 5. people have weight: the loaded truck sits lower than the empty one
{
  const sag = (total) => {
    const r = new Round({ seed: 5, direction: 'up', total, weather: 0, obstacles: {} });
    for (let i = 0; i < 360; i++) r.step(dt, IDLE);
    const mass = r.passengers.list.reduce((a, p) => a + (p.body?.mass || 0), 0);
    return { x: r.truck.wheels.reduce((a, w) => a + w.x, 0) / 4, mass };
  };
  const a = sag(1);
  const b = sag(10);
  const want = ((b.mass - a.mass) * G) / 4 / T.SUSP_K;
  check(`${Math.round(b.mass - a.mass)} kg of extra passengers press the springs`, (b.x - a.x) * 100, want * 60, want * 140, ' cm');
}
// 6. momentum: hitting a donkey nudges a truck, it does not stop it like a wall
{
  const r0 = new Round({ seed: 5, direction: 'up', total: 6, weather: 0, obstacles: { donkey: 1 } });
  const d0 = r0.obstacles.items.find((i) => i.kind === 'donkey');
  const r = new Round({ seed: 5, direction: 'up', total: 6, weather: 0, obstacles: { donkey: 1 }, startS: d0.s - 9 });
  const d = r.obstacles.items.find((i) => i.kind === 'donkey');
  d.lat = 0;
  let hit = null;
  r.bus.on('impact', (e) => (hit = hit || e));
  for (let i = 0; i < 120; i++) r.step(dt, IDLE);
  r.truck.body.velocity.set(r.truck.fwd.x * 8, 0, r.truck.fwd.z * 8);
  let before = 8;
  let after = 0;
  let k = 0;
  const v = []; // the hill and the mud slow it down too: that part is not the donkey's
  for (let i = 0; i < 400 && k < 12; i++) {
    if (!hit) v.push((before = r.truck.absSpeed));
    r.step(dt, IDLE);
    if (hit) k++;
    after = r.truck.absSpeed;
  }
  const m = CONFIG.mass.DONKEY;
  check('truck reaches the donkey', hit ? 1 : 0, 1, 1);
  const hill = v[Math.max(0, v.length - 13)] - before;
  console.log(`      (${before.toFixed(2)} m/s at the donkey, the road alone takes ${hill.toFixed(2)} m/s in the same time)`);
  check('speed lost hitting a donkey', before - after - hill, 0.1, ((before * m) / (m + T.MASS)) * 1.7, ' m/s');
  for (const it of new Round({ seed: 9, direction: 'down' }).obstacles.items) if (it.body && ['donkey', 'cart', 'moto'].includes(it.kind) && !(it.body.mass > 0)) check(`${it.kind} has real weight`, 0, 1, 1);
}
// 7. rescue always puts the truck down level, on clear road, with nobody thrown out by it
{
  let worstUp = 1;
  let lost = 0;
  let n = 0;
  for (let seed = 1; seed <= 8; seed++) {
    const r = new Round({ seed, direction: seed % 2 ? 'up' : 'down', weather: 0 });
    for (let i = 0; i < 60; i++) r.step(dt, IDLE);
    for (const f of [0.2, 0.45, 0.7]) {
      const s = r.startS + r.dir * f * Math.abs(r.finishS - r.startS);
      r.obstacles.items.filter((o) => o.kind === 'rockfall' && o.trigger).forEach((o) => (o.trigger = false));
      r.safeS = s;
      r.passengers.list.forEach((p) => (p.stability = 1));
      const before = r.passengers.aboard;
      r.recover();
      for (let i = 0; i < 240; i++) r.step(dt, IDLE);
      worstUp = Math.min(worstUp, r.truck.up.y);
      lost += before - r.passengers.aboard;
      n++;
    }
  }
  check(`truck level after ${n} rescues`, worstUp, 0.93, 1);
  check('people lost by being rescued', lost, 0, 0);
}
// 8. the jokes about what just went wrong are really told, and a rollover is nobody's fault
{
  const ROADS = 12;
  const after = (what, cause, secs = 9) => {
    const { TALKS } = SCRIPT;
    const lines = new Set(TALKS[what].flat().map((l) => l[1]));
    let told = 0;
    for (let seed = 1; seed <= ROADS; seed++) {
      const r = new Round({ seed, direction: 'up', weather: 0, obstacles: { moto: 1, nun: 1 }, nun: false });
      r.started = true;
      r.talk.left = true;
      let hit = false;
      r.bus.on('say', ({ es }) => (hit ||= lines.has(es)));
      for (let i = 0; i < 30; i++) r.step(dt, IDLE);
      cause(r);
      for (let i = 0; i < secs * 120 && !hit; i++) r.step(dt, IDLE);
      told += hit;
    }
    return told;
  };
  check('hitting a motorcycle: jokes told in 12 crashes', after('moto', (r) => {
    const it = r.obstacles.items.find((o) => o.kind === 'moto');
    it.hitV = 6;
    r.obstacles._crashMoto(it);
  }), 4, ROADS);
  check('bowling over the nun: jokes told in 12', after('nunhit', (r) => r.obstacles._bowlOver(r.obstacles.items.find((o) => o.kind === 'nun'))), 8, ROADS);
  check('a hard bump: jokes told in 12', after('air', (r) => r.bus.emit('bottom', {})), 3, ROADS);

  const r = new Round({ seed: 3, direction: 'down', weather: 0, obstacles: {} });
  r.started = true;
  let flew = 0;
  r.bus.on('land', ({ air }) => (flew = Math.max(flew, air)));
  r.truck.body.position.y += 1.2;
  r.truck.body.quaternion.setFromEuler(0, 0, 3);
  for (let i = 0; i < 260; i++) r.step(dt, IDLE);
  const out = r.passengers.list.filter((p) => p.falls);
  check('people out after a rollover', out.length, 3, 10);
  check('of those, held against the driver', out.filter((p) => p.falls > (p.pardon || 0)).length, 0, 1);
  check('time in the air while lying on the roof', flew, 0, 0.45, ' s');
}

// 9. whoever falls off a bridge climbs back up and gets in, from the planks and from the river
{
  const HOLD = { steer: 0, throttle: 0, handbrake: true };
  let bridges = 0;
  let thrown = 0;
  let back = 0;
  let sank = 0;
  let jerk = 0;
  for (let i = 0; i < 6; i++) {
    const at = { seed: 29200 + i * 41, direction: i % 2 ? 'down' : 'up', obstacles: {}, weather: 0 };
    for (const b of new Round(at).road.bridges) {
      const r = new Round(at);
      const c = r.road.pointAt(b.s + r.dir * 2, 0);
      r.truck.place(c.x, c.y + 0.85, c.z, c.heading + (r.dir > 0 ? Math.PI : 0), 0);
      r.safeS = r.s = b.s + r.dir * 2;
      const P = r.passengers;
      P.reseat();
      r.started = true;
      if (r.boarding) r.boarding.active = false;
      for (let k = 0; k < 240; k++) r.step(dt, HOLD);
      const out = P.list.filter((p) => p.state === 'riding').slice(0, 4);
      // one off each side, two over the tailgate onto the planks
      out.forEach((p, j) => {
        const v = p.body.velocity.clone();
        const [way, k] = [[r.truck.right, 3], [r.truck.right, -3], [r.truck.fwd, -2.5], [r.truck.fwd, -3.5]][j];
        v.x += way.x * k;
        v.z += way.z * k;
        v.y += 2.5;
        P._fall(p, v);
      });
      const was = new Map();
      for (let k = 0; k < 25 * 120; k++) {
        r.step(dt, HOLD);
        for (const p of out) {
          if (p.state === 'getup' && !p.seen) {
            p.seen = true;
            const q = p.rag.bodies.torso.position;
            const e = r.road.project(q.x, q.z);
            const deck = r.road.pointAt(e.s).y;
            if (r.road.bridgeAt(e.s) && Math.abs(e.lat) < 1.6 && q.y > deck && p.standPos.y < deck) sank++;
          }
          if (p.state === 'running') {
            if (was.has(p)) jerk = Math.max(jerk, Math.abs(p.run.pos.y - was.get(p)) / dt);
            was.set(p, p.run.pos.y);
          } else was.delete(p);
        }
      }
      bridges++;
      thrown += out.length;
      back += out.filter((p) => p.state === 'riding').length;
    }
  }
  check(`thrown off on ${bridges} bridges, ${thrown} people: climbed back in`, back, thrown, thrown);
  check('people who sank through the planks while getting up', sank, 0, 0);
  check('fastest anybody came up out of the river', jerk, 1, CONFIG.chase.SCRAMBLE + 0.1, ' m/s');
}

// 10. what is shouted fits what happened
{
  const r = new Round({ seed: 5, direction: 'up', weather: 0, obstacles: {}, nun: false });
  r.started = true;
  r.talk.left = true;
  const chase = new Set(SCRIPT.TALKS.chase.flat().map((l) => l[1]));
  const said = [];
  r.bus.on('say', ({ es }) => said.push(es));
  let rude = 0;
  let late = 0;
  const wait = (secs) => { for (let i = 0; i < secs * 120; i++) r.talk.step(dt); };
  const kid = { type: 'kid', state: 'ragdoll', body: r.truck.body, rig: r.passengers.list[0].rig };
  for (let i = 0; i < 40; i++) {
    said.length = 0;
    r.talk.quiet = r.talk.busy = r.talk.din = 0;
    r.talk.next = 99;
    r.bus.emit('fall', { p: kid });
    wait(9);
    rude += said.some((l) => l === '¡Nadie importante!' || l === 'Uno que me debía pisto.');
    // a chase that is over before the driver has drawn breath
    said.length = 0;
    r.talk.quiet = r.talk.busy = r.talk.din = 0;
    r.bus.emit('chase', {});
    wait(4);
    late += said.some((l) => chase.has(l)); // other small talk may fill the silence
  }
  // told once is a joke, told twice in half a minute is a broken record
  said.length = 0;
  for (let i = 0; i < 6; i++) {
    r.talk.quiet = r.talk.busy = r.talk.din = 0;
    r.talk.start('downhill');
    wait(7);
  }
  const bajada = said.filter((l) => SCRIPT.TALKS.downhill.some((t) => t[0][1] === l));
  check('downhill jokes repeated in six fast stretches', bajada.length - new Set(bajada).size, 0, 0);
  check('children called unimportant, 40 falls', rude, 0, 0);
  check('"somebody is running after us" with nobody running, 40 times', late, 0, 0);
}
{
  // a dive that throws everybody out is quick, but never perfect, even with all of them back in
  const drive = (falls) => {
    const r = new Round({ seed: 1595, direction: 'down' });
    if (falls) r.bus.emit('fall', { p: r.passengers.list[0], pos: r.truck.body.position, left: 0 });
    r.time = r.par * 0.5;
    for (const p of r.passengers.list) p.state = 'riding';
    r._finish(true);
    return +r.result.perfect;
  };
  check('perfect when nobody fell and it was fast', drive(false), 1, 1);
  check('perfect after somebody fell out', drive(true), 0, 0);
}
{
  // a phone held upright is narrow: the whole truck stays in the picture, and so does the road ahead
  const THREE = await import('three');
  const { CameraRig } = await import('../src/CameraRig.js');
  const { Autopilot } = await import('../src/Autopilot.js');
  const v = new THREE.Vector3();
  let all = 0;
  let cut = 0;
  let blind = 0;
  for (const [seed, direction] of [[8147, 'up'], [8147, 'down'], [4012, 'down']]) {
    const r = new Round({ seed, direction });
    if (r.boarding) r.boarding.active = false;
    r.started = true;
    const cam = new THREE.PerspectiveCamera(CONFIG.camera.FOV * CONFIG.camera.FOV_TALL, 390 / 844, 0.5, 900);
    const rig = new CameraRig(cam);
    rig.attach(r);
    r.passengers.reseat();
    const bot = new Autopilot(r, 0.85);
    for (let i = 0; i < 60 * 90 && !r.finished; i++) {
      const o = bot.update(1 / 60) || bot.out;
      r.step(1 / 120, o);
      r.step(1 / 120, o);
      rig.update(1 / 60, 1, {});
      if (i % 6) continue;
      cam.updateMatrixWorld();
      const { body: { position: b }, right: R, fwd: F } = r.truck;
      all++;
      cut += [[1.1, 2.5], [-1.1, 2.5], [1.1, -2.5], [-1.1, -2.5]].some(([x, z]) => Math.abs(v.set(b.x + R.x * x + F.x * z, b.y + 0.6, b.z + R.z * x + F.z * z).project(cam).x) > 1);
      const q = r.road.pointAt(Math.max(0, Math.min(r.road.n - 1, r.s + r.dir * 16)), 0);
      blind += Math.abs(v.set(q.x, r.road.heightAt(q.x, q.z), q.z).project(cam).x) > 1;
    }
  }
  check('upright phone: truck partly off the screen', (100 * cut) / all, 0, 0.5, ' %');
  check('upright phone: road 16 m ahead off the screen', (100 * blind) / all, 0, 4, ' %');
}
console.log(bad ? `\n${bad} physics checks FAILED` : '\nAll physics checks passed');
process.exit(bad ? 1 : 0);
