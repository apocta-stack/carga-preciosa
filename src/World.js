import * as THREE from 'three';
import { Rng, Model, clamp, lerp, smooth, fbm, paint, sceneryPaint, disposeTree } from './util.js';
import { CONFIG } from './config.js';
import { look } from './toon.js';
import { groundMaterial, hillsMaterial, waterMaterial } from './Ground.js';
import * as F from './Flora.js';
import { house, church, goods } from './Town.js';
import { signPlane } from './Truck.js';
import { buildBus } from './Fauna.js';
import { buildCharacter, newPose, poseRig } from './Characters.js';

/** Everything you look at but do not drive: ground, trees, streams, two towns. */
const T = new THREE.Matrix4();
const T2 = new THREE.Matrix4();
const T3 = new THREE.Matrix4();

export class World {
  constructor(round) {
    this.road = round.road;
    this.round = round;
    this.group = new THREE.Group();
    this.rng = new Rng(this.road.seed + 99);
    this._terrain();
    this._skirt();
    this._plants();
    this._stones();
    this._streams();
    this._towns();
    this._signs();
    this._poles();
  }

  dispose() {
    disposeTree(this.group);
  }

  /* ---------- ground ---------- */
  _terrain() {
    const r = this.road;
    const { nx, nz, H, bounds } = r;
    const pos = new Float32Array(nx * nz * 3);
    const uv = new Float32Array(nx * nz * 2);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const id = j * nx + i;
        pos[id * 3] = bounds.x0 + i;
        pos[id * 3 + 1] = H[id];
        pos[id * 3 + 2] = bounds.z0 + j;
        uv[id * 2] = i / (nx - 1);
        uv[id * 2 + 1] = j / (nz - 1);
      }
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let j = 0; j < nz - 1; j++) {
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        // same diagonal as the cannon-es heightfield, so wheels never float
        idx[k++] = a;
        idx[k++] = a + nx;
        idx[k++] = a + nx + 1;
        idx[k++] = a;
        idx[k++] = a + nx + 1;
        idx[k++] = a + 1;
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    const towns = [r.pointAt(24), r.pointAt(r.n - 25)];
    this.groundMat = groundMaterial(r, (x, z) => towns.every((t) => Math.hypot(x - t.x, z - t.z) > 46));
    const m = new THREE.Mesh(g, this.groundMat);
    m.receiveShadow = true;
    this.group.add(m);
  }

  /** Low-detail hills beyond the playable mountain so the world never ends in a cliff. */
  _skirt() {
    const r = this.road;
    const { x0, x1, z0, z1 } = r.bounds;
    const R = 420;
    const step = 14;
    const cols = Math.ceil((x1 - x0 + 2 * R) / step);
    const rows = Math.ceil((z1 - z0 + 2 * R) / step);
    const pos = [];
    const idx = [];
    for (let j = 0; j <= rows; j++) {
      for (let i = 0; i <= cols; i++) {
        const x = x0 - R + i * step;
        const z = z0 - R + j * step;
        const cx = clamp(x, x0 + 1, x1 - 1);
        const cz = clamp(z, z0 + 1, z1 - 1);
        const out = Math.hypot(x - cx, z - cz);
        const edge = r.heightAt(cx, cz);
        const far = smooth(10, 160, out);
        const hills = fbm(x * 0.008, z * 0.008, r.seed + 3, 3) * 85 + 14 + (z > z1 ? (z - z1) * 0.28 : z < z0 ? (z - z0) * 0.16 : 0);
        const inside = x > x0 && x < x1 && z > z0 && z < z1;
        const y = inside ? edge - 16 : edge - 1.6 * (1 - far) + hills * far + fbm(x * 0.05, z * 0.05, r.seed + 9, 2) * 5 * smooth(2, 30, out);
        pos.push(x, y, z);
        if (i < cols && j < rows) {
          const a = j * (cols + 1) + i;
          idx.push(a, a + cols + 1, a + cols + 2, a, a + cols + 2, a + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.group.add(new THREE.Mesh(g, hillsMaterial));
  }

  /* ---------- plants: instanced in 48 m tiles so off-screen tiles cost nothing ---------- */
  _instances(geo, list, { shadow = true, tint = 0.12, mat = sceneryPaint, sy, sink = 0.08 } = {}) {
    if (!list.length) return;
    const cells = new Map();
    for (const it of list) {
      const k = `${Math.floor(it.x / 48)},${Math.floor(it.z / 48)}`;
      if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(it);
    }
    const M = new THREE.Matrix4();
    const Q = new THREE.Quaternion();
    const E = new THREE.Euler();
    const P = new THREE.Vector3();
    const S = new THREE.Vector3();
    const C = new THREE.Color();
    for (const items of cells.values()) {
      const m = new THREE.InstancedMesh(geo, mat, items.length);
      items.forEach((it, i) => {
        P.set(it.x, it.y - sink, it.z);
        Q.setFromEuler(E.set(it.tx || 0, it.r || 0, it.tz || 0, 'YXZ'));
        S.set(it.sx ?? it.s, it.sy ?? (sy ? it.s * sy : it.s), it.sz ?? it.s);
        m.setMatrixAt(i, M.compose(P, Q, S));
        if (it.keep) it.keep.push([m, i]); // so that it can be knocked away later
        const v = 1 + this.rng.range(-tint, tint);
        m.setColorAt(i, C.setRGB(v * (1 + this.rng.range(-tint, tint) * 0.5), v, v * 0.96));
      });
      m.castShadow = shadow;
      m.receiveShadow = true;
      m.computeBoundingSphere();
      this.group.add(m);
    }
  }

  _plants() {
    const sc = this.round.scatter;
    // each kind comes in a few cuts so no two neighbours match
    const kinds = (list, geos, opts) => geos.forEach((g, i) => this._instances(g, list.filter((_, k) => k % geos.length === i), { mat: F.leaf, ...opts }));
    kinds(sc.pine, [F.pine(1), F.pine(2, { tall: 8.2, wide: 1.35, tiers: 9, from: 2.6 }), F.pine(3, { tall: 5.2, wide: 1.75, tiers: 7, from: 0.7 })]);
    kinds(sc.broad, [F.broadleaf(4), F.broadleaf(5)]);
    kinds(sc.banana, [F.banana(6), F.banana(7)]);
    kinds(sc.coffee, [F.coffee(8), F.coffee(9)]);
    kinds(sc.bush, [F.bush(10), F.bush(11), F.bougainvillea(12), F.bush(13)]);
    kinds(sc.agave, [F.agave(14)]);
    const flat = { shadow: false, mat: F.grass, tint: 0.06, sink: 0 };
    kinds(sc.tuft, [F.tuft(15, F.GREEN), F.tuft(16, F.GREEN, { high: 0.32, spread: 0.46 }), F.tuft(17, F.GREEN, { blades: 11, high: 0.55 })], flat);
    kinds(sc.straw, [F.tuft(18, F.STRAW, { high: 0.56 }), F.tuft(19, F.STRAW, { blades: 18, high: 0.42, spread: 0.48 })], flat);
    kinds(sc.flower, [F.flowers(20), F.flowers(21), F.flowers(23), F.flowers(26)], flat);

    const rock = new Model();
    rock.add(new THREE.DodecahedronGeometry(0.6, 0), '#c9a98a', 0, 0.2, 0, 0, 0, 0, [1.1, 0.75, 0.9]);
    this._instances(rock.faceted(0.86, 1.1), sc.rock);

    // plank fences: two rails nailed to posts by somebody in a hurry
    const post = new Model();
    post.box('#b98a63', 0.13, 1.35, 0.13, 0, 0.5, 0, 0.02, 0, 0.05);
    post.box('#dcb283', 0.135, 0.05, 0.135, 0, 1.18, 0, 0.02, 0, 0.05);
    this._instances(post.geometry(), sc.fence.map((p) => ({ ...p, r: p.x, s: 1, keep: (p.parts = []) })));
    const rails = [];
    for (const p of sc.fence) {
      const q = p.prev;
      if (!q) continue;
      const len = Math.hypot(p.x - q.x, p.z - q.z);
      for (const h of [0.45, 0.88]) {
        const tilt = this.rng.range(-0.06, 0.06);
        rails.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 + h, z: (p.z + q.z) / 2, r: Math.atan2(p.x - q.x, p.z - q.z), tx: -Math.atan2(p.y - q.y, len) + tilt, keep: (p.rails ||= []), s: 1, sz: len + 0.35 });
      }
    }
    const rail = new Model();
    rail.box('#cf9d6e', 0.05, 0.15, 1, 0, 0, 0);
    rail.box('#a8744f', 0.055, 0.02, 0.96, 0, -0.03, 0);
    this._instances(rail.geometry(), rails, { sink: 0 });
    const gone = new THREE.Matrix4().makeScale(0, 0, 0);
    this.bowed = new Map();
    this.round.bus.on('bow', (e) => this._bow(e));
    this.round.bus.on('fence', ({ parts }) => {
      for (const [m, i] of parts.flat()) {
        m.setMatrixAt(i, gone);
        m.instanceMatrix.needsUpdate = true;
      }
    });
  }

  /** Leaning telephone poles all the way up, three wires each, none of them tight. */
  _poles() {
    const m = new Model();
    const wires = new Model(); // apart, without shadows: a hair of shade across the road only flickers
    for (const p of this.round.scatter.pole) {
      m.cyl('#a56a4c', 0.085, 0.13, 8.2, p.x, p.y + 3.7, p.z, p.tx, 0, p.tz, 7);
      m.cyl('#6fae7a', 0.125, 0.135, 0.9, p.x, p.y + 0.4, p.z, p.tx, 0, p.tz, 7); // moss
      const top = (u) => new THREE.Vector3(p.x + Math.cos(p.yaw) * u - p.tz * 7.3, p.y + 7.35, p.z - Math.sin(p.yaw) * u + p.tx * 7.3);
      const c = top(0);
      m.box('#8a5540', 1.7, 0.12, 0.1, c.x, c.y, c.z, 0, p.yaw, 0.04);
      for (const u of [-0.72, 0, 0.72]) {
        const a = top(u);
        m.cyl('#8fe0d8', 0.045, 0.06, 0.16, a.x, a.y + 0.14, a.z, 0, 0, 0, 6);
        if (!p.prev) continue;
        const b = p.prev.top(u);
        const N = 9;
        const sag = 1.1 + u * 0.35 + (p.x % 1) * 0.4;
        let last = null;
        for (let i = 0; i <= N; i++) {
          const t = i / N;
          const v = new THREE.Vector3(lerp(b.x, a.x, t), lerp(b.y, a.y, t) + 0.2 - Math.sin(t * Math.PI) * sag, lerp(b.z, a.z, t));
          if (last) {
            const len = v.distanceTo(last);
            const mid = v.clone().add(last).multiplyScalar(0.5);
            wires.add(new THREE.BoxGeometry(0.035, 0.035, len).rotateX(-Math.asin((v.y - last.y) / len)), '#4a4468', mid.x, mid.y, mid.z, 0, Math.atan2(v.x - last.x, v.z - last.z), 0);
          }
          last = v;
        }
      }
      p.top = top;
    }
    if (m.parts.length) this.group.add(m.mesh(sceneryPaint));
    if (wires.parts.length) this.group.add(wires.mesh(sceneryPaint, false));
  }

  _stones() {
    const g = new Model();
    g.add(new THREE.IcosahedronGeometry(1, 0), '#f0cd9c', 0, 0, 0);
    const wet = new Model();
    wet.add(new THREE.IcosahedronGeometry(1, 0), '#b07a55', 0, 0, 0);
    const conv = (st) => ({ x: st.x, y: st.y, z: st.z, r: st.rot, s: st.r, sx: st.r, sz: st.r * 0.85, sy: st.h * 1.15 });
    this._instances(g.geometry(), this.road.stones.filter((s) => !s.wet).map(conv), { sink: 0 });
    this._instances(wet.geometry(), this.road.stones.filter((s) => s.wet).map(conv), { sink: 0 });
  }

  _streams() {
    const r = this.road;
    for (const b of r.bridges) {
      const c = r.pointAt(b.s, 0);
      const geo = new THREE.PlaneGeometry(34, 5.2, 20, 1);
      // the water follows the gully floor downhill instead of lying flat across it
      const gp = geo.attributes.position;
      for (let i = 0; i < gp.count; i++) {
        const u = gp.getX(i);
        const v = gp.getY(i);
        const mx = c.x - c.hz * u;
        const mz = c.z + c.hx * u;
        const wide = v * (0.85 + 0.15 * Math.sin(u * 0.9 + c.x));
        gp.setXYZ(i, mx + c.hx * wide, r.heightAt(mx, mz) + 0.42, mz + c.hz * wide);
      }
      geo.computeVertexNormals();
      if (geo.attributes.normal.getY(0) < 0) {
        const ix = geo.index.array;
        for (let i = 0; i < ix.length; i += 3) [ix[i], ix[i + 1]] = [ix[i + 1], ix[i]];
        geo.computeVertexNormals();
      }
      const m = new THREE.Mesh(geo, waterMaterial);
      m.receiveShadow = true;
      this.group.add(m);
      const rocks = [];
      for (let i = 0; i < 16; i++) {
        const side = this.rng.range(-15, 15);
        const al = this.rng.sign() * this.rng.range(0.5, 2.6);
        const x = c.x - c.hz * side + c.hx * al;
        const z = c.z + c.hx * side + c.hz * al;
        rocks.push({ x, y: r.heightAt(x, z) + 0.25, z, r: this.rng.range(0, 6), s: this.rng.range(0.3, 0.8) });
      }
      const g = new Model();
      g.add(new THREE.DodecahedronGeometry(0.7, 0), '#d3b596', 0, 0, 0, 0, 0, 0, [1, 0.7, 0.9]);
      this._instances(g.geometry(), rocks);
    }
  }

  /* ---------- towns ---------- */
  _towns() {
    this.crowd = [];
    for (const t of this.round.scatter.houses) {
      const m = new Model();
      for (const h of t.list) house(m, h, this.rng, t.name !== 'Marcala');
      church(m, t.church, this.rng);
      for (const g of t.goods) goods(m, g, t.name, this.rng);
      const up = t.name === 'Marcala' ? 1 : -1;
      const gate = up > 0 ? this.road.marcalaGate : this.road.cabanasGate;
      this._bunting(m, up > 0 ? 8 : this.road.n - 1 - 40, up > 0 ? 40 : this.road.n - 9);
      this.group.add(m.mesh(sceneryPaint));
      for (const h of t.list) {
        if (!h.shop) continue;
        const s = signPlane(t.name === 'Marcala' ? 'CAFÉ MARCALA' : 'PULPERÍA LUPITA', 2.8, 0.5, '#fff4d6', '#9c2f22', 0, 0, 0);
        s.position.set(h.x + Math.sin(h.yaw) * -(h.d / 2 + 0.12), h.y + 2.35, h.z + Math.cos(h.yaw) * -(h.d / 2 + 0.12));
        s.rotation.y = h.yaw + Math.PI;
        this.group.add(s);
      }
      this._arch(gate, t.name);
      // the welcome committee
      const n = 5;
      for (let i = 0; i < n; i++) {
        const s = up > 0 ? 10 + i * 6.3 : this.road.n - 12 - i * 6.3;
        const side = i % 2 ? 1 : -1;
        const p = this.road.pointAt(s, side * (this.road.hw[clamp(Math.round(s), 0, this.road.n - 1)] + 0.75));
        const rig = buildCharacter(i === 2 ? 'dona' : i === 3 ? 'kid' : 'walker', this.rng);
        this.group.add(rig.root);
        const y = this.road.heightAt(p.x, p.z);
        this.crowd.push({ rig, pos: new THREE.Vector3(p.x, y + rig.dims.stand, p.z), yaw: p.heading + (side > 0 ? 1 : -1) * Math.PI * 0.5, pose: newPose(), ph: i * 1.7, s });
      }
    }
  }

  _bunting(m, a, b) {
    const r = this.road;
    const colors = ['#e4405f', '#f7c32e', '#2ba6a0', '#f28c28', '#7b4fa3', '#4caf50'];
    let k = 0;
    for (let s = a; s <= b; s += 8) {
      const L = r.pointAt(s, 5.6);
      const R = r.pointAt(s, -5.6);
      const y = r.heightAt(L.x, L.z) + 3.6;
      const n = 14;
      for (let i = 0; i < n; i++) {
        const t = (i + 0.5) / n;
        const sag = Math.sin(t * Math.PI) * 0.75;
        const x = lerp(L.x, R.x, t);
        const z = lerp(L.z, R.z, t);
        m.box(colors[k++ % colors.length], 0.46, 0.4, 0.02, x, y - sag, z, 0, L.heading, 0);
        m.box('#efe6d2', 0.82, 0.02, 0.02, x, y - sag + 0.22, z, 0, L.heading, (t - 0.5) * 0.35);
      }
      for (const p of [L, R]) m.cyl('#7a5a3c', 0.05, 0.06, 3.9, p.x, y - 1.85, p.z, 0, 0, 0, 6);
    }
  }

  _arch(s, name) {
    const r = this.road;
    const p = r.pointAt(s, 0);
    const hw = r.hw[Math.round(s)] + 0.9;
    const g = new THREE.Group();
    const m = new Model();
    for (const sd of [-1, 1]) {
      m.rbox('#f2ead8', 0.8, 4.6, 0.8, 0.05, sd * hw, 2.0, 0);
      m.rbox('#c8482f', 0.95, 0.9, 0.95, 0.05, sd * hw, 0.1, 0);
      m.rbox('#c8482f', 1.0, 0.18, 1.0, 0.04, sd * hw, 4.35, 0);
      m.cone('#b5562f', 0.75, 0.6, sd * hw, 4.75, 0, 0, Math.PI / 4, 0, 4);
    }
    m.rbox('#f2ead8', hw * 2 + 0.6, 1.0, 0.5, 0.06, 0, 4.55, 0);
    m.rbox('#c8482f', hw * 2 + 0.9, 0.14, 0.66, 0.04, 0, 5.1, 0);
    g.add(m.mesh(sceneryPaint));
    const inward = name === 'Marcala' ? 1 : -1; // the side that faces the mountain greets, the side that faces the town says goodbye
    for (const f of [1, -1]) {
      const t = signPlane(f === inward ? `Bienvenidos a ${name}` : 'Feliz viaje', hw * 2, 0.86, '#8f2a1c', null, 0, 4.56, f * 0.262, f > 0 ? 0 : Math.PI, 'Shrikhand', 700, true); // dissolves with the board it is painted on
      g.add(t);
    }
    g.position.set(p.x, r.heightAt(p.x, p.z), p.z);
    g.rotation.y = p.heading;
    this.group.add(g);
  }

  /* ---------- hand-painted road signs, all of them unhelpful ---------- */
  _signs() {
    const r = this.road;
    const dir = this.round.dir;
    const put = (s, lines, color = '#f3c623', ink = '#231a12') => {
      if (s < 58 || s > r.n - 58) return;
      const i = Math.round(s);
      const side = -dir; // right-hand side of the driver is dir * right-of-uphill; keep signs on the left
      const p = r.pointAt(s, side * (r.hw[i] + 1.3));
      const g = new THREE.Group();
      const m = new Model();
      m.cyl('#8a6a48', 0.06, 0.07, 2.3, 0, 0.9, 0, 0, 0, 0, 6);
      m.rbox(color, 2.3, 0.44 * lines.length + 0.2, 0.07, 0.03, 0, 1.95, 0.06);
      g.add(m.mesh(sceneryPaint));
      lines.forEach((t, k) => g.add(signPlane(t, 2.15, 0.42, ink, null, 0, 1.95 + ((lines.length - 1) / 2 - k) * 0.43, 0.102, 0, 'Barlow Condensed', 700, true)));
      g.position.set(p.x, r.heightAt(p.x, p.z), p.z);
      g.rotation.y = p.heading + (dir > 0 ? Math.PI : 0) + side * dir * 0.18;
      g.rotation.z = 0.05;
      this.group.add(g);
    };
    r.bridges.forEach((b, i) => put(b.s - dir * (b.len / 2 + 9), [['PUENTE', '(más o menos)'], ['MÁXIMO', '1 PERSONA'], ['PUENTE NUEVO', '(1974)']][i % 3]));
    const hair = [];
    for (let i = 1; i < r.n; i++) if (r.kind[i] === 'h' && r.kind[i - 1] !== 'h') hair.push(i);
    const jokes = [['CURVA', 'PELIGROSA'], ['OTRA CURVA'], ['DIOS', 'LO GUÍE'], ['AGÁRRENSE', 'BIEN'], ['CURVA. SÍ.', 'OTRA MÁS.']];
    hair.forEach((h, i) => i < jokes.length && !r.bridgeAt(h - dir * 9, 14) && put(h - dir * 9, jokes[i], i % 2 ? '#f6f0dd' : '#f3c623'));
  }

  /** A tree that lets the truck by lies down in front of it, thin, and springs up again behind it. */
  _bow({ tree, down, x, z }) {
    if (!tree.keep?.length) return;
    let b = this.bowed.get(tree);
    if (!b) {
      if (!down) return;
      b = { at: 0, v: 0, was: tree.keep.map(([m, i]) => { const M = new THREE.Matrix4(); m.getMatrixAt(i, M); return M; }) };
      this.bowed.set(tree, b);
    }
    b.down = down;
    if (!down) return;
    const l = Math.hypot(x, z) || 1;
    b.axis = new THREE.Vector3(z / l, 0, -x / l);
    const { road } = this.round;
    const climb = Math.atan2(road.heightAt(tree.x + (x / l) * 3, tree.z + (z / l) * 3) - tree.y, 3);
    b.far = clamp(Math.PI / 2 - climb - 0.1, 0.4, 1.9);
  }
  _bowTrees(dt) {
    const B = CONFIG.scenery.BOW;
    for (const [tree, b] of this.bowed) {
      // a spring, in small steps so that a slow frame can't make it jump
      for (let left = dt; left > 0; left -= 1 / 120) {
        const h = Math.min(left, 1 / 120);
        const w = b.down ? B.DOWN : B.UP;
        b.v += ((b.down ? 1 : 0) - b.at) * w * w * h - 2 * (b.down ? 1 : B.DAMP) * w * b.v * h;
        b.at += b.v * h;
      }
      const done = !b.down && Math.abs(b.at) < 0.004 && Math.abs(b.v) < 0.02;
      const thin = 1 - B.THIN * clamp(b.at, 0, 1);
      T.makeTranslation(tree.x, tree.y, tree.z).multiply(T2.makeRotationAxis(b.axis, done ? 0 : b.at * b.far)).multiply(T2.makeTranslation(-tree.x, -tree.y, -tree.z));
      tree.keep.forEach(([m, i], k) => {
        T2.copy(b.was[k]);
        if (!done) T2.premultiply(T).multiply(T3.makeScale(thin, 1, thin));
        m.setMatrixAt(i, T2);
        m.instanceMatrix.needsUpdate = true;
      });
      if (done) this.bowed.delete(tree);
    }
  }

  /* ---------- per frame ---------- */
  update(time, wet, truckS) {
    if (this.bowed.size) this._bowTrees(clamp(time - (this.drawn ?? time), 0, 0.1));
    this.drawn = time;
    look.uTime.value = time;
    look.uWet.value = wet;
    if (this.round.busIn && !this.bus) {
      const b = this.round.busIn;
      this.bus = buildBus();
      this.bus.position.set(b.x, b.y, b.z);
      this.bus.rotation.y = b.yaw;
      this.group.add(this.bus);
    }
    for (const c of this.crowd) {
      const near = Math.abs(c.s - truckS) < 75;
      c.rig.root.visible = near;
      if (!near) continue;
      const o = c.pose;
      const w = Math.sin(time * 8 + c.ph);
      o.shR[0] = -2.7 + w * 0.25;
      o.shR[2] = -0.25 + w * 0.35;
      o.shL[2] = 0.2;
      o.drop = -Math.max(0, Math.sin(time * 5 + c.ph)) * 0.07;
      poseRig(c.rig, c.pos, Q.setFromEuler(E.set(0, c.yaw, 0)), o);
    }
  }
}
const Q = new THREE.Quaternion();
const E = new THREE.Euler();
