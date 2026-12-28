import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, SURF, GROUP } from './config.js';
import { Vec3 } from 'cannon-es';
import { clamp, lerp } from './util.js';
import { toon } from './toon.js';

/** Dust, mud, chips, feathers and rain. Everything is pooled: nothing is allocated while driving. */
const MAX = 520;
const M = new THREE.Matrix4();
const Q = new THREE.Quaternion();
const P = new THREE.Vector3();
const S = new THREE.Vector3();
const C = new THREE.Color();
const AX = new THREE.Vector3(0.6, 0.6, 0.53).normalize();

export class Effects {
  constructor(scene) {
    const geo = new THREE.IcosahedronGeometry(0.5, 1);
    const mat = toon({ flatShading: true });
    this.puffs = new THREE.InstancedMesh(geo, mat, MAX);
    this.puffs.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.puffs.frustumCulled = false;
    this.puffs.setColorAt(0, C.set('#fff'));
    this.puffs.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.p = Array.from({ length: MAX }, () => ({ life: 0, max: 1, pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0, grow: 0, g: 0, drag: 0, spin: 0, flat: 1, floor: -1e9 }));
    this.next = 0;
    scene.add(this.puffs);
    // dust and smoke: same pool, drawn soft and see-through so they never hide the bed
    // dust: solid little paper clouds that pop up and shrink away
    const lump = [];
    for (const [x, y, z, r] of [[0, 0, 0, 0.36], [0.3, 0.06, 0.1, 0.25], [-0.26, 0.02, 0.18, 0.27], [0.02, 0.22, -0.16, 0.26], [-0.08, -0.04, -0.3, 0.22]]) lump.push(new THREE.IcosahedronGeometry(r, 1).translate(x, y, z));
    this.soft = new THREE.InstancedMesh(mergeGeometries(lump), toon({ bands: [-0.35, 0.15] }), MAX);
    this.soft.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.soft.frustumCulled = false;
    this.soft.setColorAt(0, C.set('#fff'));
    this.soft.instanceColor.setUsage(THREE.DynamicDrawUsage);
    for (let i = 0; i < MAX; i++) {
      this.puffs.setMatrixAt(i, M.makeScale(0, 0, 0));
      this.soft.setMatrixAt(i, M);
    }
    scene.add(this.soft);

    // rain streaks live in a box that follows the camera target
    const N = (this.rainN = 1500);
    const pos = new Float32Array(N * 6);
    this.drops = new Float32Array(N * 4);
    for (let i = 0; i < N; i++) {
      this.drops[i * 4] = Math.random();
      this.drops[i * 4 + 1] = Math.random();
      this.drops[i * 4 + 2] = Math.random();
      this.drops[i * 4 + 3] = 0.8 + Math.random() * 0.5;
    }
    const rg = new THREE.BufferGeometry();
    rg.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.rainMat = new THREE.LineBasicMaterial({ color: '#d5e6ee', transparent: true, opacity: 0.45, fog: false });
    this.rain = new THREE.LineSegments(rg, this.rainMat);
    this.rain.frustumCulled = false;
    this.rain.visible = false;
    scene.add(this.rain);
    this.acc = 0;
    this.time = 0;
    this.tracks = new Tracks(scene);
  }

  spawn(x, y, z, vx, vy, vz, size, grow, life, color, { g = 0, drag = 1.5, flat = 1, floor = -1e9 } = {}) {
    const i = this.next;
    this.next = (this.next + 1) % MAX;
    const p = this.p[i];
    p.pos.set(x, y, z);
    p.vel.set(vx, vy, vz);
    p.size = size;
    p.grow = grow;
    p.life = p.max = life;
    p.g = g;
    p.drag = drag;
    p.flat = flat;
    p.floor = floor;
    p.spin = Math.random() * 6;
    // anything that grows is a cloud; anything that does not is a chunk
    const mesh = grow > 0 ? this.soft : this.puffs;
    if (p.mesh && p.mesh !== mesh) p.mesh.setMatrixAt(i, M.makeScale(0, 0, 0));
    p.mesh = mesh;
    mesh.setColorAt(i, C.set(color));
    mesh.instanceColor.needsUpdate = true;
  }

  burst(pos, n, color, { speed = 3, up = 2, size = 0.2, life = 0.8, g = 9, grow = 0, floor = -1e9, spread = 0.3, flat = 1 } = {}) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const v = speed * (0.4 + Math.random() * 0.8);
      const c = Array.isArray(color) ? color[(Math.random() * color.length) | 0] : color;
      this.spawn(pos.x + (Math.random() - 0.5) * spread, pos.y, pos.z + (Math.random() - 0.5) * spread, Math.cos(a) * v, up * (0.5 + Math.random()), Math.sin(a) * v, size * (0.6 + Math.random() * 0.8), grow, life * (0.7 + Math.random() * 0.6), c, { g, floor, flat, drag: 0.8 });
    }
  }

  /** Connect to a new round. */
  attach(round) {
    this.round = round;
    this.tracks.clear();
    for (const p of this.p) p.life = 0;
    const floorAt = (x, z) => round.road.heightAt(x, z) + 0.03;
    const bus = round.bus;
    bus.on('thud', ({ pos, v, surface }) => {
      const wood = surface === GROUP.BRIDGE;
      this.burst({ x: pos.x, y: floorAt(pos.x, pos.z) + 0.1, z: pos.z }, clamp(Math.round(v * 1.6), 3, 14), wood ? '#b98650' : ['#d9a066', '#c68b52', '#e6b980'], { speed: 1.6, up: 1.2, size: 0.26, life: 0.7, g: -0.4, grow: 0.7 });
    });
    bus.on('impact', ({ v, at: pos, group, body }) => {
      if (v < 2) return;
      const m = body?.matter;
      if (m === 'tree') this.burst({ x: pos.x, y: pos.y + 2.6, z: pos.z }, clamp(Math.round(v * 3), 8, 34), ['#3f7d43', '#6fa84a', '#8fbf4f'], { speed: 1.6, up: 0.6, size: 0.2, life: 2, g: 2.2, floor: floorAt(pos.x, pos.z), spread: 2.4, flat: 0.3 });
      const chips = { tree: ['#8a5a31', '#a8743f'], wood: ['#8a5a31', '#c08a4d'], animal: ['#d9a066', '#e6b980'], moto: ['#ffd75e', '#ff9d3a'] }[m];
      this.burst(pos, clamp(Math.round(v * 2), 4, 18), chips || (group === GROUP.PROP ? ['#a39a8b', '#7d756a'] : ['#c98a4b', '#9c5a35']), { speed: 3, up: 2.5, size: 0.14, life: 0.9, floor: floorAt(pos.x, pos.z), spread: 1.6 });
      if (v > 3.5) this.feathers(7);
    });
    bus.on('land', ({ air }) => {
      const t = round.truck;
      for (const w of t.wheels) this.burst(w.contact, 5, '#d3a36c', { speed: 2.4, up: 0.8, size: 0.3, life: 0.7, g: -0.3, grow: 1 });
      if (air > 0.35) this.feathers(9);
    });
    bus.on('fall', () => this.feathers(3));
    bus.on('fence', ({ pos, leaf }) => this.burst(pos, leaf ? 12 : 9, leaf ? ['#7cc142', '#4f9a3a', '#a8d65a'] : ['#cf9d6e', '#a8744f', '#dcb283'], { speed: 3.4, up: 3, size: 0.24, life: 1.3, floor: floorAt(pos.x, pos.z), flat: 0.35 }));
    bus.on('rockfall', ({ pos }) => this.burst(pos, 22, ['#c9a27a', '#b08963'], { speed: 3.5, up: 2, size: 0.55, life: 1.4, g: -0.2, grow: 1.4, spread: 5 }));
    bus.on('motocrash', ({ pos }) => this.burst(pos, 16, ['#d9a066', '#888', '#d6362b'], { speed: 3, up: 3, size: 0.2, life: 1 }));
    const dust = ({ pos, v = 4 }) => this.burst({ x: pos.x, y: floorAt(pos.x, pos.z) + 0.15, z: pos.z }, clamp(Math.round(v * 2.4), 6, 20), ['#d9a066', '#c68b52', '#e6b980'], { speed: 2, up: 1.3, size: 0.34, life: 0.9, g: -0.4, grow: 0.9 });
    bus.on('flop', dust);
    bus.on('bowled', dust);
    bus.on('clank', ({ v, pos }) => {
      dust({ pos, v: v * 0.6 });
      this.burst(pos, 5, ['#ffe08a', '#ff9d3a'], { speed: 4, up: 2, size: 0.08, life: 0.35, g: 6 });
    });
    bus.on('spill', ({ pos }) => this.burst({ x: pos.x, y: pos.y + 1.6, z: pos.z }, 12, ['#ffd43a', '#7d8a2c'], { speed: 3, up: 3, size: 0.16, life: 1 }));
    bus.on('animal', ({ kind, how, pos }) => {
      if (kind === 'hen' && how === 'hit') this.plumes(pos, 12, ['#c65b2e', '#fbf3e2', '#e0a85c']);
    });
    bus.on('finish', (r) => {
      if (r.win) this.party = 3.2;
    });
    this.party = 0;
  }

  plumes(p, n, colors) {
    for (let i = 0; i < n; i++) this.spawn(p.x, p.y + 0.4, p.z, (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2.4, (Math.random() - 0.5) * 3, 0.13, 0, 1.9, colors[(Math.random() * colors.length) | 0], { g: 1.3, drag: 1.8, flat: 0.25 });
  }
  feathers(n) {
    const b = this.round.truck.body;
    const u = this.round.truck.up;
    const p = { x: b.position.x + u.x * 1.4, y: b.position.y + u.y * 1.4, z: b.position.z + u.z * 1.4 };
    for (let i = 0; i < n; i++) this.spawn(p.x, p.y, p.z, b.velocity.x * 0.5 + (Math.random() - 0.5) * 3, 1.5 + Math.random() * 2, b.velocity.z * 0.5 + (Math.random() - 0.5) * 3, 0.12, 0, 1.8, Math.random() < 0.5 ? '#c65b2e' : '#f3d3a8', { g: 1.4, drag: 1.8, flat: 0.25 });
  }

  update(dt, camera, focus, rain, quality = 1) {
    this.time += dt;
    const r = this.round;
    if (r) {
      this.tracks.update(r);
      this.acc += dt * 60;
      const t = r.truck;
      while (this.acc >= 1) {
        this.acc -= 1;
        const bv = t.body.velocity;
        for (const w of t.wheels) {
          if (!w.grounded) continue;
          const c = w.contact;
          const wet = r.weather.wetness;
          const sp = t.absSpeed;
          const s = w.surface;
          const muddy = s === SURF.mud || s === SURF.mudhole;
          const digging = sp < 2.5 && w.slip > 0.35 && s !== SURF.plank && s !== SURF.wetrock; // wheels turning on the spot throw earth, wet or dry
          if ((muddy || digging) && (sp > 1.5 || w.slip > 0.2) && Math.random() < 0.16 + w.slip * 0.6) {
            const back = (1 + w.slip * 4) * (digging && t.throttle < 0 ? -1 : 1);
            this.spawn(c.x, c.y + 0.12, c.z, bv.x * 0.25 - t.fwd.x * back + (Math.random() - 0.5) * 2.2, 1.6 + Math.random() * 2 + w.slip * 2.4, bv.z * 0.25 - t.fwd.z * back + (Math.random() - 0.5) * 2.2, 0.1 + Math.random() * 0.13, 0, 0.8, Math.random() < 0.5 ? '#4b2c17' : '#6d4527', { g: 9.8, drag: 0.3, floor: c.y });
          } else if (!muddy && s !== SURF.plank && s !== SURF.wetrock && sp > 2.5 && Math.random() < (0.045 * sp * 0.5 + w.slip * 0.5) * (1 - wet)) {
            this.spawn(c.x, c.y + 0.1, c.z, bv.x * 0.12 + (Math.random() - 0.5), 0.5 + Math.random() * 0.6, bv.z * 0.12 + (Math.random() - 0.5), 0.16 + Math.random() * 0.2, 0.75, sp > 8 ? 1.25 : 0.8, s === SURF.grass ? '#d8e08a' : s === SURF.rock ? '#ffe2b4' : '#ffd79c', { g: -0.4, drag: 2 });
          } else if (wet > 0.4 && sp > 3 && Math.random() < 0.12) {
            this.spawn(c.x, c.y + 0.1, c.z, (Math.random() - 0.5) * 2, 1.4 + Math.random(), (Math.random() - 0.5) * 2, 0.08, 0, 0.45, '#c4dbe2', { g: 9.8, floor: c.y });
          }
        }
        // tired exhaust
        if (Math.random() < 0.12 + Math.max(0, t.throttle) * 0.25) {
          const q = t.body.pointToWorldFrame(EX, EO);
          this.spawn(q.x, q.y, q.z, bv.x * 0.6 - t.fwd.x * 1.2, 0.5 + Math.random() * 0.4, bv.z * 0.6 - t.fwd.z * 1.2, 0.08, 0.36, 0.6, '#b7a9c4', { g: -0.6, drag: 1.4 });
        }
        if (this.party > 0) {
          this.party -= 1 / 60;
          const b = t.body.position;
          for (let i = 0; i < 2; i++) this.spawn(b.x + (Math.random() - 0.5) * 7, b.y + 4 + Math.random() * 2, b.z + (Math.random() - 0.5) * 7, (Math.random() - 0.5) * 3, 1, (Math.random() - 0.5) * 3, 0.16, 0, 2, ['#e4405f', '#f7c32e', '#2ba6a0', '#f28c28', '#7b4fa3'][(Math.random() * 5) | 0], { g: 2.2, drag: 1.2, flat: 0.2 });
        }
      }
    }
    let used = 0;
    for (let i = 0; i < MAX; i++) {
      const p = this.p[i];
      if (p.life > 0) {
        p.life -= dt;
        p.vel.y -= p.g * dt;
        const k = Math.exp(-p.drag * dt);
        p.vel.x *= k;
        p.vel.z *= k;
        if (p.g < 3) p.vel.y *= k;
        p.pos.addScaledVector(p.vel, dt);
        if (p.pos.y < p.floor) {
          p.pos.y = p.floor;
          p.vel.set(0, 0, 0);
        }
        const t = clamp(p.life / p.max, 0, 1);
        const age = 1 - t;
        // puffs grow, then shrink away: no transparency needed
        const s = (p.size + p.grow * age) * Math.min(1, t * 2.4) * Math.min(1, age * 9 + 0.3);
        S.set(s, s * p.flat, s);
        Q.setFromAxisAngle(AX, p.spin + age * 5);
        p.mesh.setMatrixAt(i, M.compose(p.pos, Q, S));
        used = i + 1;
      } else if (p.size && p.mesh) {
        p.size = 0;
        p.mesh.setMatrixAt(i, M.makeScale(0, 0, 0));
        used = i + 1;
      }
    }
    if (used) this.puffs.instanceMatrix.needsUpdate = this.soft.instanceMatrix.needsUpdate = true;

    this.rain.visible = rain > 0.04;
    if (this.rain.visible) {
      const n = Math.floor(this.rainN * clamp(rain, 0, 1) * quality);
      const a = this.rain.geometry.attributes.position;
      const W = 34;
      const H = 22;
      const len = 0.75 + rain * 0.55;
      const wind = 3.5 * rain;
      const fall = 25;
      const cx = lerp(camera.position.x, focus.x, 0.8);
      const cz = lerp(camera.position.z, focus.z, 0.8);
      const y0 = focus.y - 5;
      const arr = a.array;
      for (let i = 0; i < n; i++) {
        const sp = this.drops[i * 4 + 3];
        const y = (((this.drops[i * 4 + 1] - (this.time * fall * sp) / H) % 1) + 1) % 1;
        const wx = this.drops[i * 4] * W + this.time * wind;
        const x = cx + ((((wx - cx) % W) + W) % W) - W / 2;
        const wz = this.drops[i * 4 + 2] * W;
        const z = cz + ((((wz - cz) % W) + W) % W) - W / 2;
        const yy = y0 + y * H;
        arr[i * 6] = x;
        arr[i * 6 + 1] = yy;
        arr[i * 6 + 2] = z;
        arr[i * 6 + 3] = x - (wind / fall) * len;
        arr[i * 6 + 4] = yy + len * sp;
        arr[i * 6 + 5] = z;
      }
      this.rain.geometry.setDrawRange(0, n * 2);
      a.needsUpdate = true;
      this.rainMat.opacity = 0.25 + rain * 0.3;
    }
  }
}
/** What the back wheels leave behind: two ribbons that forget their oldest piece. */
class Tracks {
  constructor(scene) {
    const n = (this.n = CONFIG.truck.TRACKS);
    this.pos = new Float32Array(n * 2 * 18);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.MeshBasicMaterial({ color: '#7a4a3a', transparent: true, opacity: 0.36, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.last = [null, null];
    this.i = 0;
  }
  clear() {
    this.pos.fill(0);
    this.last = [null, null];
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }
  update(r) {
    const h = (x, z) => r.road.heightAt(x, z) + 0.03;
    let new1 = false;
    for (let k = 0; k < 2; k++) {
      const w = r.truck.wheels[k + 2];
      const c = w.contact;
      if (!w.grounded || w.surface === SURF.plank || w.surface === SURF.wetrock) {
        this.last[k] = null;
        continue;
      }
      const l = this.last[k];
      if (!l) {
        this.last[k] = { x: c.x, z: c.z, a: null };
        continue;
      }
      const dx = c.x - l.x;
      const dz = c.z - l.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.3) continue;
      const wide = 0.11 + Math.min(0.13, w.slip * 0.16); // a sliding wheel smears
      const ox = (-dz / d) * wide;
      const oz = (dx / d) * wide;
      const b = [c.x + ox, h(c.x + ox, c.z + oz), c.z + oz, c.x - ox, h(c.x - ox, c.z - oz), c.z - oz];
      if (l.a && d < 3) {
        const a = l.a;
        this.pos.set([a[0], a[1], a[2], b[0], b[1], b[2], b[3], b[4], b[5], a[0], a[1], a[2], b[3], b[4], b[5], a[3], a[4], a[5]], this.i * 18);
        this.i = (this.i + 1) % (this.n * 2);
        new1 = true;
      }
      this.last[k] = { x: c.x, z: c.z, a: b };
    }
    if (new1) this.mesh.geometry.attributes.position.needsUpdate = true;
  }
}
const EX = new Vec3(0.6, -0.22, 2.55);
const EO = new Vec3();
