import * as THREE from 'three';
import { Rng } from './util.js';
import { toon } from './toon.js';

/**
 * Plants cut from flat shards. The normals are not the shards' own: they point the way the whole
 * plant bulges, so a hundred loose leaves still light up as one rounded shape.
 */
export const leaf = toon({ clouds: true, vertexColors: true, side: THREE.DoubleSide, round: true, see: true, bands: [-0.05, 0.5], sway: 0.008 });
export const grass = toon({ clouds: true, vertexColors: true, side: THREE.DoubleSide, round: true, bands: [-0.5, -0.4], sway: 0.09 });

const c = new THREE.Color();
const V = (x, y, z) => new THREE.Vector3(x, y, z);

export class Shards {
  constructor(seed) {
    this.rng = new Rng(seed);
    this.p = [];
    this.n = [];
    this.c = [];
  }
  tri(a, b, d, n, hex, k = 1) {
    c.set(hex);
    for (const v of [a, b, d]) {
      this.p.push(v.x, v.y, v.z);
      this.n.push(n.x, n.y, n.z);
      this.c.push(c.r * k, c.g * k, c.b * k);
    }
  }
  /** A four-sided leaf: pointed at both ends, widest a little before the middle. */
  kite(from, to, width, side, n, hex) {
    const mid = from.clone().lerp(to, 0.45);
    const l = mid.clone().addScaledVector(side, width);
    const r = mid.clone().addScaledVector(side, -width);
    this.tri(from, l, to, n, hex);
    this.tri(from, to, r, n, hex);
  }
  /** Tapered four-sided stick. */
  stick(from, to, r0, r1, hex) {
    const d = to.clone().sub(from).normalize();
    const u = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0).cross(d).normalize();
    const w = d.clone().cross(u);
    const at = (o, r, i) => o.clone().addScaledVector(u, Math.cos(i * 1.5708) * r).addScaledVector(w, Math.sin(i * 1.5708) * r);
    for (let i = 0; i < 4; i++) {
      const n = u.clone().multiplyScalar(Math.cos((i + 0.5) * 1.5708)).addScaledVector(w, Math.sin((i + 0.5) * 1.5708));
      const [a, b, e, f] = [at(from, r0, i), at(from, r0, i + 1), at(to, r1, i), at(to, r1, i + 1)];
      this.tri(a, b, f, n, hex);
      this.tri(a, f, e, n, hex);
    }
  }
  /** A cloud of leaves over an egg shape. */
  crown(o, r, count, size, tones, flowers) {
    const R = this.rng;
    // dark heart so the sky does not show through
    const core = new THREE.IcosahedronGeometry(1, 0).attributes.position;
    for (let i = 0; i < core.count; i += 3) {
      const v = [0, 1, 2].map((q) => V(core.getX(i + q) * r.x * 0.8, core.getY(i + q) * r.y * 0.8, core.getZ(i + q) * r.z * 0.8));
      this.tri(v[0].clone().add(o), v[1].clone().add(o), v[2].clone().add(o), v[0].clone().add(v[1]).add(v[2]).normalize(), tones[0], 0.8);
    }
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 1.75;
      const a = i * 2.39996 + R.range(-0.3, 0.3);
      const h = Math.sqrt(Math.max(0, 1 - y * y));
      const n = V(Math.cos(a) * h, y, Math.sin(a) * h);
      const at = V(n.x * r.x, n.y * r.y, n.z * r.z).multiplyScalar(R.range(0.86, 1.08)).add(o);
      // leaves lie on the surface but every one is knocked askew
      const t = V(R.range(-1, 1), R.range(-1, 1), R.range(-1, 1)).cross(n).normalize().addScaledVector(n, R.range(-0.25, 0.55)).normalize();
      const s = n.clone().cross(t).normalize();
      const bloom = flowers && R.chance(flowers.share);
      const L = size * R.range(0.7, 1.3) * (bloom ? flowers.size ?? 0.7 : 1);
      this.kite(at.clone().addScaledVector(t, -L * 0.5), at.clone().addScaledVector(t, L * 0.5), L * 0.26, s, n, bloom ? R.pick(flowers.tones) : tones[Math.min(tones.length - 1, Math.floor(((y + 0.75) / 1.75) * tones.length + R.range(-0.7, 0.7)) || 0)] || tones[0]);
    }
    return this;
  }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    return g;
  }
}

const PINE = ['#17605a', '#1d7062', '#258068', '#2f9070', '#175650'];
/** Ocote pine: ragged drooping skirts, bare broken tip. */
export function pine(seed, { tall = 6.4, wide = 1.6, tiers = 8, from = 1.1 } = {}) {
  const S = new Shards(seed);
  const R = S.rng;
  S.stick(V(0, -0.3, 0), V(R.range(-0.1, 0.1), tall, R.range(-0.1, 0.1)), 0.17, 0.035, '#a5674a');
  for (let t = 0; t < tiers; t++) {
    const u = t / (tiers - 1);
    const y = from + (tall * 0.95 - from) * u;
    const r = wide * (1 - u) ** 0.8 + 0.16;
    const count = Math.round(12 - u * 6);
    const off = R.range(0, 6);
    for (let i = 0; i < count; i++) {
      const a = off + (i / count) * Math.PI * 2 + R.range(-0.2, 0.2);
      const L = r * R.range(0.6, 1.25);
      const d = V(Math.cos(a), 0, Math.sin(a));
      const side = V(-d.z, 0, d.x);
      const root = V(0, y + 0.16, 0);
      const tip = d.clone().multiplyScalar(L).add(V(0, y - L * R.range(0.34, 0.62), 0));
      const n = d.clone().multiplyScalar(0.75).add(V(0, 0.66, 0)).normalize();
      const tone = R.pick(PINE);
      S.kite(root, tip, L * 0.15, side, n, tone);
      // torn fingers along each bough
      for (const sd of [-1, 1, -1, 1]) {
        const b = root.clone().lerp(tip, R.range(0.3, 0.78));
        const e = b.clone().addScaledVector(side, sd * L * R.range(0.2, 0.36)).addScaledVector(d, L * 0.16).add(V(0, -L * 0.26, 0));
        S.kite(b, e, L * 0.07, d, n, tone);
      }
    }
  }
  return S.done();
}

const LEAF = ['#2b7f55', '#3a9a57', '#55b355', '#86cb52', '#bfe05c'];
export function broadleaf(seed) {
  const S = new Shards(seed);
  const R = S.rng;
  S.stick(V(0, -0.3, 0), V(0.05, 1.9, 0), 0.2, 0.13, '#8d5c43');
  S.stick(V(0.03, 1.5, 0), V(0.8, 3.0, 0.3), 0.1, 0.05, '#8d5c43');
  S.stick(V(0.03, 1.4, 0), V(-0.7, 2.8, -0.3), 0.1, 0.05, '#8d5c43');
  S.crown(V(0, 3.1, 0), V(1.35, 1.05, 1.35), 74, 0.72, LEAF);
  S.crown(V(0.95, 3.5 + R.range(-0.1, 0.2), 0.4), V(0.9, 0.72, 0.9), 40, 0.62, LEAF);
  S.crown(V(-0.85, 3.25, -0.5), V(0.85, 0.7, 0.85), 36, 0.62, LEAF);
  return S.done();
}
export const bush = (seed) => new Shards(seed).crown(V(0, 0.38, 0), V(0.68, 0.5, 0.62), 34, 0.46, LEAF).crown(V(0.55, 0.28, 0.25), V(0.42, 0.34, 0.4), 18, 0.38, LEAF).done();
/** Bougainvillea: every wall and fence post in these hills seems to have one. */
export const bougainvillea = (seed) =>
  new Shards(seed)
    .crown(V(0, 0.5, 0), V(0.8, 0.62, 0.72), 90, 0.4, LEAF.slice(0, 3), { share: 0.6, size: 0.62, tones: ['#f0436b', '#e02c62', '#ff6d7d', '#ff8e5e'] })
    .done();
export const coffee = (seed) => new Shards(seed).crown(V(0, 0.68, 0), V(0.5, 0.66, 0.5), 34, 0.4, ['#1f6b4e', '#2c8156', '#3d9a5c'], { share: 0.3, size: 0.32, tones: ['#ee3a34', '#f4593f'] }).done();

export function banana(seed) {
  const S = new Shards(seed);
  const R = S.rng;
  S.stick(V(0, -0.2, 0), V(0.05, 1.7, 0), 0.15, 0.09, '#b7bd63');
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4 + R.range(-0.2, 0.2);
    const d = V(Math.cos(a), 0, Math.sin(a));
    const side = V(-d.z, 0, d.x);
    const L = R.range(1.1, 1.6);
    const up = R.range(0.45, 1.0);
    const knee = d.clone().multiplyScalar(L * 0.55).add(V(0, 1.7 + up, 0));
    const tip = d.clone().multiplyScalar(L * 1.15).add(V(0, 1.6 + up * 0.3, 0));
    const n = d.clone().multiplyScalar(0.4).add(V(0, 0.9, 0)).normalize();
    const tone = R.pick(['#5fbf48', '#86d14e', '#3fa552', '#b2dd58']);
    S.kite(V(0, 1.65, 0), knee, 0.16, side, n, tone);
    S.kite(knee.clone().lerp(V(0, 1.65, 0), 0.35), tip, 0.24, side, n, tone);
  }
  return S.done();
}
export function agave(seed) {
  const S = new Shards(seed);
  for (let i = 0; i < 15; i++) {
    const a = i * 2.4;
    const lean = 0.35 + (i / 15) * 0.75;
    const d = V(Math.cos(a) * lean, 1 - lean * 0.6, Math.sin(a) * lean).normalize();
    S.kite(V(0, 0, 0), d.clone().multiplyScalar(0.95), 0.085, V(-Math.sin(a), 0, Math.cos(a)), d.clone().add(V(0, 0.4, 0)).normalize(), i % 3 ? '#5fb7a0' : '#8fd6b4');
  }
  return S.done();
}

/** Upright blades. The lighting treats them as ground, so they never go black from one side. */
export function tuft(seed, tones, { blades = 15, high = 0.44, spread = 0.36 } = {}) {
  const S = new Shards(seed);
  const R = S.rng;
  const up = V(0, 1, 0);
  for (let i = 0; i < blades; i++) {
    const a = R.range(0, 6.28);
    const r = Math.sqrt(R.next()) * spread;
    const o = V(Math.cos(a) * r, -0.05, Math.sin(a) * r);
    const h = high * R.range(0.55, 1.15);
    const b = R.range(0, Math.PI);
    const w = V(Math.cos(b) * 0.017, 0, Math.sin(b) * 0.017);
    const t = o.clone().add(V(Math.cos(a) * h * 0.2, h, Math.sin(a) * h * 0.2));
    const tone = R.pick(tones);
    S.tri(o.clone().add(w), o.clone().sub(w), t.clone().addScaledVector(w, 0.7), up, tone);
    S.tri(o.clone().sub(w), t.clone().addScaledVector(w, -0.5), t.clone().addScaledVector(w, 0.7), up, tone);
  }
  return S.done();
}
export const GREEN = ['#4db45c', '#79ca52', '#a8dc55', '#36a066'];
export const STRAW = ['#f7d768', '#ffe88f', '#e8bd52', '#c9d85c'];

export function flowers(seed) {
  const S = new Shards(seed);
  const R = S.rng;
  const up = V(0, 1, 0);
  const tone = R.pick([['#fffbe8', '#ffffff'], ['#ff5c62', '#ff8a5c'], ['#ffd63f', '#fff07a'], ['#f56fa6', '#ffa0c0']]);
  for (let i = 0; i < 9; i++) {
    const x = R.range(-0.32, 0.32);
    const z = R.range(-0.32, 0.32);
    const h = R.range(0.2, 0.42);
    S.stick(V(x, -0.05, z), V(x, h, z), 0.012, 0.012, '#3f9f58');
    const s = R.range(0.06, 0.1);
    const t = R.pick(tone);
    S.tri(V(x - s, h, z - s), V(x + s, h, z - s), V(x + s, h + 0.03, z + s), up, t);
    S.tri(V(x - s, h, z - s), V(x + s, h + 0.03, z + s), V(x - s, h, z + s), up, t);
  }
  return S.done();
}
