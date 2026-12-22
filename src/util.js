import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const smooth = (a, b, v) => {
  const t = clamp((v - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};
export const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));
export const angDiff = (a, b) => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

export class Rng {
  constructor(seed) {
    this.s = seed >>> 0 || 1;
  }
  next() {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a, b) {
    return a + (b - a) * this.next();
  }
  int(a, b) {
    return Math.floor(this.range(a, b + 1));
  }
  sign() {
    return this.next() < 0.5 ? -1 : 1;
  }
  chance(p) {
    return this.next() < p;
  }
  pick(arr) {
    return arr[Math.floor(this.next() * arr.length)];
  }
  shuffle(arr) {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }
}

export function hash2(ix, iz, seed) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iz, 668265263) + Math.imul(seed, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function noise2(x, z, seed) {
  const ix = Math.floor(x);
  const iz = Math.floor(z);
  const fx = x - ix;
  const fz = z - iz;
  const u = fx * fx * (3 - 2 * fx);
  const v = fz * fz * (3 - 2 * fz);
  const a = hash2(ix, iz, seed);
  const b = hash2(ix + 1, iz, seed);
  const c = hash2(ix, iz + 1, seed);
  const d = hash2(ix + 1, iz + 1, seed);
  return (a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v) * 2 - 1;
}
export function fbm(x, z, seed, oct = 3) {
  let s = 0;
  let a = 0.5;
  for (let i = 0; i < oct; i++) {
    s += noise2(x, z, seed + i * 17) * a;
    x *= 2.03;
    z *= 2.03;
    a *= 0.5;
  }
  return s;
}

// Tiny event bus shared by physics, UI, effects and audio.
export class Bus {
  constructor() {
    this.map = new Map();
  }
  on(name, fn) {
    if (!this.map.has(name)) this.map.set(name, []);
    this.map.get(name).push(fn);
  }
  emit(name, data) {
    const l = this.map.get(name);
    if (l) for (const fn of l) fn(data);
  }
}

export function setFilter(body, group, mask) {
  body.collisionFilterGroup = group;
  body.collisionFilterMask = mask;
  for (const s of body.shapes) {
    s.collisionFilterGroup = group;
    s.collisionFilterMask = mask;
  }
}

/* ---------- code-built models: coloured primitives merged into one mesh ---------- */
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export class Model {
  constructor() {
    this.parts = [];
  }
  add(geo, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
    g.morphAttributes = {};
    if (Array.isArray(s)) _s.set(s[0], s[1], s[2]);
    else _s.setScalar(s);
    _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(rx, ry, rz)), _s);
    g.applyMatrix4(_m);
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    _c.set(color);
    for (let i = 0; i < n; i++) {
      col[i * 3] = _c.r;
      col[i * 3 + 1] = _c.g;
      col[i * 3 + 2] = _c.b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.parts.push(g);
    return this;
  }
  box(color, w, h, d, x, y, z, rx, ry, rz) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, x, y, z, rx, ry, rz);
  }
  rbox(color, w, h, d, r, x, y, z, rx, ry, rz) {
    return this.add(new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w / 2.01, h / 2.01, d / 2.01)), color, x, y, z, rx, ry, rz);
  }
  sphere(color, r, x, y, z, s = 1, seg = 14) {
    return this.add(new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)), color, x, y, z, 0, 0, 0, s);
  }
  cyl(color, r1, r2, h, x, y, z, rx, ry, rz, seg = 12) {
    return this.add(new THREE.CylinderGeometry(r1, r2, h, seg), color, x, y, z, rx, ry, rz);
  }
  cone(color, r, h, x, y, z, rx, ry, rz, seg = 10) {
    return this.add(new THREE.ConeGeometry(r, h, seg), color, x, y, z, rx, ry, rz);
  }
  capsule(color, r, len, x, y, z, rx, ry, rz) {
    return this.add(new THREE.CapsuleGeometry(r, len, 4, 10), color, x, y, z, rx, ry, rz);
  }
  geometry() {
    return mergeGeometries(this.parts, false);
  }
  /** Low-poly look: flat facets, painted dark and cool at the foot, light and warm at the crown. */
  faceted(low = 0.62, high = 1.16) {
    const g = this.geometry();
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const p = g.attributes.position;
    const c = g.attributes.color;
    for (let i = 0; i < p.count; i++) {
      const t = (p.getY(i) - min.y) / (max.y - min.y || 1);
      const k = lerp(low, high, t);
      c.setXYZ(i, c.getX(i) * k * lerp(0.93, 1.05, t), c.getY(i) * k, c.getZ(i) * k * lerp(1.14, 0.9, t));
    }
    return g;
  }
  mesh(material = paint, shadow = true) {
    const m = new THREE.Mesh(this.geometry(), material);
    m.castShadow = shadow;
    m.receiveShadow = true;
    return m;
  }
}

export const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });

// Scenery between the camera and the truck dissolves so the bed is never hidden.
export const seeThrough = { uTruck: { value: new THREE.Vector3(0, 0, -10) } };
export const sceneryPaint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 });
export function addSeeThrough(mat) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTruck = seeThrough.uTruck;
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uTruck;')
      .replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          vec3 vp = -vViewPosition;
          if (vp.z > uTruck.z + 1.2) {
            vec2 a = vp.xy / -vp.z;
            vec2 b = uTruck.xy / -uTruck.z;
            float d = length(a - b);
            float keep = smoothstep(0.075, 0.155, d);
            float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
            if (n >= keep) discard;
          }
        }`,
      );
  };
  return mat;
}
addSeeThrough(sceneryPaint);

export function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
    if (o.material && o.material.userData?.own) {
      if (o.material.map) o.material.map.dispose();
      o.material.dispose();
    }
  });
}
