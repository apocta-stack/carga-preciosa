import * as THREE from 'three';
import { CONFIG, SURF, SURFACE_NAMES } from './config.js';
import { Rng, Model, clamp, lerp, smooth, noise2, fbm, paint, sceneryPaint, disposeTree } from './util.js';
import { signPlane } from './Truck.js';
import { buildCharacter, newPose, poseRig } from './Characters.js';

/** Everything you look at but do not drive: ground, trees, streams, two towns. */
const PX = 8; // texture pixels per metre

const rgb = (hex) => {
  const c = parseInt(hex.slice(1), 16);
  return [(c >> 16) & 255, (c >> 8) & 255, c & 255];
};
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const css = (c, a = 1) => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

const GRASS_LOW = rgb('#a3b162');
const GRASS_HIGH = rgb('#789a63');
const GRASS_DRY = rgb('#cdb977');
const EARTH = rgb('#b98058');
const EARTH_DARK = rgb('#8a5a42');
const ROCKY = rgb('#a88a68');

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
    this._puddles();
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
    const tex = new THREE.CanvasTexture(this._paintGround(g.attributes.normal));
    tex.flipY = false;
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    this.groundMat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.96 });
    this.groundMat.userData.own = true;
    const m = new THREE.Mesh(g, this.groundMat);
    m.receiveShadow = true;
    this.group.add(m);
  }

  _paintGround(normals) {
    const r = this.road;
    const { nx, nz, bounds, seed } = r;
    const rng = this.rng;
    // broad colours, one pixel per metre, then enlarged
    const small = document.createElement('canvas');
    small.width = nx;
    small.height = nz;
    const sg = small.getContext('2d');
    const img = sg.createImageData(nx, nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const id = j * nx + i;
        const x = bounds.x0 + i;
        const z = bounds.z0 + j;
        const high = clamp((z - bounds.z0) / (bounds.z1 - bounds.z0), 0, 1);
        const n = fbm(x * 0.045, z * 0.045, seed + 21, 3);
        let c = mix(GRASS_LOW, GRASS_HIGH, clamp(high * 0.8 + n * 0.9 + 0.1, 0, 1));
        c = mix(c, GRASS_DRY, clamp(fbm(x * 0.03 + 9, z * 0.03, seed + 31, 2) * 1.5 - 0.12, 0, 0.65));
        const d = r.dist[id] - r.hw[r.near[id]];
        const steep = 1 - normals.getY(id);
        // cut banks beside the road show the red earth
        const bank = smooth(0.1, 0.27, steep) * (1 - smooth(5, 10, d));
        c = mix(c, mix(EARTH, EARTH_DARK, clamp(n + 0.4, 0, 1)), bank * 0.92);
        c = mix(c, ROCKY, smooth(0.3, 0.5, steep) * 0.7);
        c = mix(c, EARTH, (1 - smooth(0.2, 2.6, d)) * 0.55);
        const v = 1 + noise2(x * 0.6, z * 0.6, seed + 51) * 0.055;
        img.data[id * 4] = c[0] * v;
        img.data[id * 4 + 1] = c[1] * v;
        img.data[id * 4 + 2] = c[2] * v;
        img.data[id * 4 + 3] = 255;
      }
    }
    sg.putImageData(img, 0, 0);
    const cv = document.createElement('canvas');
    cv.width = Math.min(4096, (nx - 1) * PX);
    cv.height = Math.min(4096, (nz - 1) * PX);
    const g = cv.getContext('2d');
    const kx = cv.width / (nx - 1);
    const kz = cv.height / (nz - 1);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0.5, 0.5, nx - 1, nz - 1, 0, 0, cv.width, cv.height);
    g.scale(kx, kz);
    g.translate(-bounds.x0, -bounds.z0); // now drawing in metres

    // grass strokes
    const tones = ['#b9c27a', '#6f8f58', '#94a860', '#d8c98a', '#5f8257'];
    for (let i = 0; i < 26000; i++) {
      const x = rng.range(bounds.x0, bounds.x1);
      const z = rng.range(bounds.z0, bounds.z1);
      g.globalAlpha = rng.range(0.12, 0.38);
      g.fillStyle = tones[(rng.next() * tones.length) | 0];
      const w = rng.range(0.1, 0.45);
      g.beginPath();
      g.ellipse(x, z, w, w * rng.range(0.3, 0.8), rng.range(0, 3), 0, 6.3);
      g.fill();
    }
    // big loose brush strokes, then soft shade where plants and houses meet the ground
    for (let i = 0; i < 1500; i++) {
      g.globalAlpha = rng.range(0.05, 0.13);
      g.fillStyle = tones[(rng.next() * tones.length) | 0];
      const w = rng.range(1.2, 4.2);
      g.beginPath();
      g.ellipse(rng.range(bounds.x0, bounds.x1), rng.range(bounds.z0, bounds.z1), w, w * rng.range(0.22, 0.5), rng.range(0, 3), 0, 6.3);
      g.fill();
    }
    const sc = this.round.scatter;
    g.fillStyle = '#3d4a48';
    for (const [list, rad] of [[sc.pine, 1.7], [sc.broad, 1.7], [sc.banana, 1.1], [sc.coffee, 0.75], [sc.bush, 0.95], [sc.rock, 0.85], [sc.agave, 0.6]]) {
      for (const p of list) {
        const R = rad * 1.25 * (p.s || 1);
        const gr = g.createRadialGradient(p.x, p.z, 0, p.x, p.z, R);
        gr.addColorStop(0, 'rgba(58,72,66,0.5)');
        gr.addColorStop(0.45, 'rgba(58,72,66,0.3)');
        gr.addColorStop(1, 'rgba(58,72,66,0)');
        g.fillStyle = gr;
        g.fillRect(p.x - R, p.z - R, R * 2, R * 2);
      }
    }
    g.globalAlpha = 1;

    /* the road */
    const n = r.n;
    const colorAt = (i) => rgb(CONFIG.surfaces[SURFACE_NAMES[r.surf[i]]].color);
    const smoothCol = [];
    for (let i = 0; i < n; i++) {
      let c = [0, 0, 0];
      let w = 0;
      for (let q = -3; q <= 3; q++) {
        const t = clamp(i + q, 0, n - 1);
        const cc = colorAt(t);
        c = [c[0] + cc[0], c[1] + cc[1], c[2] + cc[2]];
        w++;
      }
      const v = 0.94 + 0.09 * noise2(i * 0.13, 3, seed + 61);
      smoothCol.push([(c[0] / w) * v, (c[1] / w) * v, (c[2] / w) * v]);
    }
    const strip = (latA, latB, style, wob = 0, sd = 0) => {
      for (let i = 0; i < n - 1; i++) {
        const st = style(i);
        if (!st) continue;
        const w0 = wob * noise2(i * 0.6, sd, seed + 5);
        const w1 = wob * noise2((i + 1.15) * 0.6, sd, seed + 5);
        const a = r.pointAt(i, latA(i) + w0);
        const b = r.pointAt(i, latB(i) + w0);
        const c = r.pointAt(i + 1.15, latB(Math.min(n - 1, i + 1)) + w1);
        const d = r.pointAt(i + 1.15, latA(Math.min(n - 1, i + 1)) + w1);
        g.fillStyle = st;
        g.beginPath();
        g.moveTo(a.x, a.z);
        g.lineTo(b.x, b.z);
        g.lineTo(c.x, c.z);
        g.lineTo(d.x, d.z);
        g.fill();
      }
    };
    const hw = (i) => r.hw[i];
    const inRavine = (i) => r.bridges.some((b) => Math.abs(b.s - i) < b.len / 2 - 0.4);
    strip((i) => -hw(i) - 0.55, (i) => hw(i) + 0.55, (i) => (inRavine(i) ? null : css(mix(smoothCol[i], EARTH_DARK, 0.35), 0.75)), 0.35, 1);
    strip((i) => -hw(i) - 0.05, (i) => hw(i) + 0.05, (i) => (inRavine(i) ? null : css(smoothCol[i])), 0.25, 2);
    // loose earth thrown up along both edges, broken where the grass has taken over
    for (const sd of [-1, 1]) {
      const crumb = (i) => clamp(noise2(i * 0.17, sd * 5, seed + 71) + 0.45, 0, 1) * 0.6 * r._bermAt(i);
      strip((i) => sd * (hw(i) + 0.5) - 0.0, (i) => sd * (hw(i) + 1.75), (i) => (inRavine(i) ? null : css(mix(smoothCol[i], EARTH, 0.5), crumb(i))), 0.45, 6 + sd);
      strip((i) => sd * (hw(i) + 0.95), (i) => sd * (hw(i) + 1.3), (i) => (inRavine(i) ? null : css(mix(smoothCol[i], [255, 222, 165], 0.35), crumb(i) * 0.8)), 0.4, 6 + sd);
    }
    // light crown, dark wheel tracks
    strip(() => -0.42, () => 0.42, (i) => (inRavine(i) ? null : css(mix(smoothCol[i], [255, 226, 170], 0.3), 0.55)), 0.2, 3);
    for (const sd of [-1, 1]) {
      strip(() => sd * 0.85 - 0.3, () => sd * 0.85 + 0.3, (i) => (inRavine(i) ? null : css(mix(smoothCol[i], [52, 28, 14], 0.36), r.surf[i] === SURF.mud ? 0.85 : 0.5)), 0.22, 3);
      strip(() => sd * 0.85 - 0.12, () => sd * 0.85 + 0.12, (i) => (r.surf[i] === SURF.mud && !inRavine(i) ? 'rgba(45,24,12,0.55)' : null), 0.22, 3);
    }
    // a few tufts that survive in the middle
    for (let i = 60; i < n - 60; i++) {
      if (r.surf[i] !== SURF.dirt || inRavine(i) || !rng.chance(0.4)) continue;
      const p = r.pointAt(i + rng.next(), rng.range(-0.3, 0.3));
      g.globalAlpha = 0.6;
      g.fillStyle = rng.pick(tones);
      g.beginPath();
      g.ellipse(p.x, p.z, rng.range(0.08, 0.24), rng.range(0.05, 0.14), rng.range(0, 3), 0, 6.3);
      g.fill();
    }
    g.globalAlpha = 1;
    // speckle by surface
    for (let i = 0; i < n; i++) {
      if (inRavine(i)) continue;
      const t = r.surf[i];
      const stony = t === SURF.rock || t === SURF.wetrock;
      const count = t === SURF.packed ? 14 : stony ? 12 : t === SURF.mud ? 13 : 11;
      for (let q = 0; q < count; q++) {
        const p = r.pointAt(i + rng.next(), rng.range(-1, 1) * (hw(i) + 0.2));
        const s = rng.range(0.04, t === SURF.mud ? 0.42 : 0.17);
        if (t === SURF.rock) g.fillStyle = rng.pick(['#d6a873', '#9a6a40', '#c9965f', '#8a5a36']);
        else if (t === SURF.wetrock) g.fillStyle = rng.pick(['#5f3a21', '#9a6841', '#6d4427', '#4f2f1b']);
        else if (t === SURF.mud) g.fillStyle = rng.pick(['#4b2c17', '#5d381f', '#7d5230', '#3e2412']);
        else g.fillStyle = rng.pick(['#e2ac6b', '#a86c36', '#b87f47', '#d99c58']);
        g.globalAlpha = rng.range(0.3, 0.85);
        g.beginPath();
        g.ellipse(p.x, p.z, s, s * rng.range(0.5, 0.95), rng.range(0, 3), 0, 6.3);
        g.fill();
      }
      // natural stones half buried in the earth: separate, angular, never a slab
      if (stony) {
        const tones = t === SURF.rock ? ['#cbb394', '#b79a78', '#dcc8a8', '#a08262'] : ['#8f7660', '#a48a70', '#77604c'];
        for (let q = 0; q < (t === SURF.rock ? 7 : 5); q++) {
          const p = r.pointAt(i + rng.next(), rng.range(-1, 1) * (hw(i) + 0.3));
          const s = rng.range(0.07, 0.27);
          const a0 = rng.range(0, 6.3);
          const pts = Array.from({ length: 6 }, (_, e) => [a0 + (e / 6) * 6.283, s * rng.range(0.65, 1.1)]);
          for (const [dx, col, al] of [[0.05, '#4f2f1b', 0.55], [0, rng.pick(tones), 0.95]]) {
            g.globalAlpha = al;
            g.fillStyle = col;
            g.beginPath();
            for (const [an, rr] of pts) g.lineTo(p.x + dx + Math.cos(an) * rr, p.z + dx + Math.sin(an) * rr * 0.8);
            g.fill();
          }
        }
      }
    }
    // mud holes
    for (const m of r.mudholes) {
      for (const [k, col, a] of [
        [1.35, '#7a4a28', 0.6],
        [1.12, '#55321b', 0.95],
        [0.86, '#3c220f', 1],
      ]) {
        g.globalAlpha = a;
        g.fillStyle = col;
        g.beginPath();
        for (let q = 0; q <= 22; q++) {
          const an = (q / 22) * Math.PI * 2;
          const rr = m.r * k * (1 + 0.14 * Math.sin(an * 3 + m.x) + 0.08 * Math.sin(an * 5 + m.z));
          g.lineTo(m.x + Math.cos(an) * rr, m.z + Math.sin(an) * rr);
        }
        g.fill();
      }
    }
    g.globalAlpha = 1;
    return cv;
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
    const col = [];
    const idx = [];
    const c = new THREE.Color();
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
        const t = clamp(0.5 + fbm(x * 0.02, z * 0.02, 5, 2), 0, 1);
        const g = mix(mix(GRASS_LOW, GRASS_HIGH, 0.6), rgb('#64886a'), t);
        c.setRGB(g[0] / 255, g[1] / 255, g[2] / 255, THREE.SRGBColorSpace);
        col.push(c.r, c.g, c.b);
        if (i < cols && j < rows) {
          const a = j * (cols + 1) + i;
          idx.push(a, a + cols + 1, a + cols + 2, a, a + cols + 2, a + 1);
        }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    this.group.add(new THREE.Mesh(g, paint));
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
        Q.setFromEuler(E.set(it.tx || 0, it.r || 0, it.tz || 0));
        S.set(it.sx ?? it.s, it.sy ?? (sy ? it.s * sy : it.s), it.sz ?? it.s);
        m.setMatrixAt(i, M.compose(P, Q, S));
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
    const pine = new Model();
    pine.cyl('#8b5a3a', 0.1, 0.2, 3.4, 0, 1.6, 0, 0, 0, 0, 7);
    pine.cone('#46755f', 1.45, 2.1, 0, 3.1, 0, 0.05, 0, 0, 8);
    pine.cone('#548468', 1.15, 1.9, 0.05, 4.3, 0, -0.04, 0.5, 0, 8);
    pine.cone('#6a9670', 0.8, 1.7, 0, 5.4, 0.03, 0, 1, 0.04, 8);
    this._instances(pine.faceted(), sc.pine);

    const broad = new Model();
    broad.cyl('#7b5537', 0.13, 0.22, 2.2, 0, 1.0, 0, 0, 0, 0.05, 7);
    broad.add(new THREE.IcosahedronGeometry(1.35, 1), '#7f9f57', 0, 3.0, 0, 0, 0, 0, [1, 0.82, 1]);
    broad.add(new THREE.IcosahedronGeometry(0.95, 1), '#97b065', 0.85, 3.5, 0.3, 0, 1, 0, [1, 0.85, 1]);
    broad.add(new THREE.IcosahedronGeometry(0.9, 1), '#6c8f52', -0.8, 3.3, -0.4, 0, 2, 0, [1, 0.85, 1]);
    this._instances(broad.faceted(), sc.broad);

    const banana = new Model();
    banana.cyl('#9aa65a', 0.09, 0.16, 1.7, 0, 0.8, 0, 0, 0, 0.06, 7);
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      banana.add(new THREE.SphereGeometry(0.5, 7, 4), i % 2 ? '#79b84a' : '#62a540', Math.cos(a) * 0.72, 1.95 + (i % 3) * 0.12, Math.sin(a) * 0.72, 0, -a, -0.35, [1.7, 0.1, 0.42]);
    }
    this._instances(banana.faceted(), sc.banana);

    const coffee = new Model();
    coffee.cone('#4a7d58', 0.55, 1.15, 0, 0.62, 0, 0, 0, 0, 8);
    coffee.add(new THREE.IcosahedronGeometry(0.42, 0), '#5c9063', 0, 0.55, 0);
    for (let i = 0; i < 9; i++) coffee.sphere('#d8332a', 0.055, Math.cos(i * 2.4) * 0.44, 0.35 + (i % 4) * 0.17, Math.sin(i * 2.4) * 0.44, 1, 5);
    this._instances(coffee.faceted(), sc.coffee);

    const bush = new Model();
    bush.add(new THREE.IcosahedronGeometry(0.6, 1), '#77985a', 0, 0.35, 0, 0, 0, 0, [1.1, 0.8, 1]);
    bush.add(new THREE.IcosahedronGeometry(0.4, 1), '#93ab66', 0.45, 0.3, 0.2);
    this._instances(bush.faceted(), sc.bush);

    const agave = new Model();
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      agave.cone(i % 2 ? '#7fb09a' : '#6a9d8a', 0.09, 0.95, Math.cos(a) * 0.3, 0.38, Math.sin(a) * 0.3, Math.sin(a) * 0.75, 0, -Math.cos(a) * 0.75, 5);
    }
    this._instances(agave.faceted(), sc.agave);

    const tuft = new Model();
    for (let i = 0; i < 5; i++) tuft.cone(i % 2 ? '#c0c57e' : '#98ad66', 0.05, 0.42, Math.cos(i * 1.3) * 0.12, 0.2, Math.sin(i * 1.3) * 0.12, Math.sin(i * 1.3) * 0.35, 0, -Math.cos(i * 1.3) * 0.35, 4);
    this._instances(tuft.faceted(0.8, 1.1), sc.tuft, { shadow: false });

    const flower = new Model();
    for (let i = 0; i < 5; i++) {
      const x = Math.cos(i * 2.1) * 0.24;
      const z = Math.sin(i * 2.1) * 0.24;
      flower.cyl('#5d9a45', 0.015, 0.015, 0.3, x, 0.14, z, 0, 0, 0, 4);
      flower.sphere(['#f2c230', '#e8548a', '#fff4dc', '#f08a2e', '#e8548a'][i], 0.075, x, 0.32, z, [1, 0.6, 1], 6);
    }
    this._instances(flower.geometry(), sc.flower, { shadow: false });

    const rock = new Model();
    rock.add(new THREE.DodecahedronGeometry(0.6, 0), '#a39a8b', 0, 0.2, 0, 0, 0, 0, [1.1, 0.75, 0.9]);
    this._instances(rock.faceted(0.8, 1.1), sc.rock);

    // stick fences with two wires
    const post = new Model();
    post.cyl('#8a6a48', 0.045, 0.06, 1.25, 0, 0.55, 0, 0, 0, 0.05, 5);
    this._instances(post.geometry(), sc.fence.map((p) => ({ ...p, r: p.x, s: 1 })));
    const wires = [];
    for (const p of sc.fence) {
      if (!p.prev) continue;
      const q = p.prev;
      const len = Math.hypot(p.x - q.x, p.z - q.z);
      for (const h of [0.55, 0.95]) {
        wires.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 + h, z: (p.z + q.z) / 2, r: Math.atan2(p.x - q.x, p.z - q.z), tx: 0, s: 1, sz: len });
      }
    }
    const wire = new Model();
    wire.box('#5b5048', 0.018, 0.018, 1, 0, 0, 0);
    this._instances(wire.geometry(), wires, { shadow: false, sink: 0 });
  }

  _stones() {
    const g = new Model();
    g.add(new THREE.IcosahedronGeometry(1, 0), '#c4ab8c', 0, 0, 0);
    const wet = new Model();
    wet.add(new THREE.IcosahedronGeometry(1, 0), '#86705d', 0, 0, 0);
    const conv = (st) => ({ x: st.x, y: st.y, z: st.z, r: st.rot, s: st.r, sx: st.r, sz: st.r * 0.85, sy: st.h * 1.15 });
    this._instances(g.geometry(), this.road.stones.filter((s) => !s.wet).map(conv), { sink: 0 });
    this._instances(wet.geometry(), this.road.stones.filter((s) => s.wet).map(conv), { sink: 0 });
  }

  _streams() {
    const r = this.road;
    this.water = new THREE.MeshStandardMaterial({ color: '#2f6f6c', roughness: 0.1, metalness: 0.1, envMapIntensity: 0.75, transparent: true, opacity: 0.9 });
    this.water.userData.own = true;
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
      const m = new THREE.Mesh(geo, this.water);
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
      g.add(new THREE.DodecahedronGeometry(0.7, 0), '#8e979b', 0, 0, 0, 0, 0, 0, [1, 0.7, 0.9]);
      this._instances(g.geometry(), rocks);
    }
  }

  _puddles() {
    this.puddle = new THREE.MeshStandardMaterial({ color: '#7d583a', metalness: 0.85, roughness: 0.16, vertexColors: true, transparent: true, opacity: 0.8, depthWrite: false }); // brown metal = muddy tint on the reflection
    this.puddle.userData.own = true;
    for (const m of this.road.mudholes) {
      // same wobbly outline as the painted hole, melting into the mud at the rim
      const N = 44;
      const pos = [0, 0, 0];
      const col = [1, 1, 1, 0.95];
      const ix = [];
      for (const [k, a] of [[0.55, 0.9], [0.84, 0]]) {
        for (let q = 0; q < N; q++) {
          const an = (q / N) * Math.PI * 2;
          const rr = m.r * k * (1 + 0.14 * Math.sin(an * 3 + m.x) + 0.08 * Math.sin(an * 5 + m.z));
          pos.push(Math.cos(an) * rr, 0, Math.sin(an) * rr);
          col.push(1, 1, 1, a);
        }
      }
      for (let q = 0; q < N; q++) {
        const p = (q + 1) % N;
        ix.push(0, 1 + p, 1 + q, 1 + q, 1 + p, 1 + N + q, 1 + p, 1 + N + p, 1 + N + q);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 4));
      geo.setIndex(ix);
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, this.puddle);
      const y = this.road.heightAt(m.x, m.z);
      mesh.position.set(m.x, y + m.depth * 0.3 + 0.03, m.z);
      // lie along the slope
      const e = 1;
      const nx = this.road.heightAt(m.x - e, m.z) - this.road.heightAt(m.x + e, m.z);
      const nz = this.road.heightAt(m.x, m.z - e) - this.road.heightAt(m.x, m.z + e);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(nx, 2 * e, nz).normalize());
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }

  /* ---------- towns ---------- */
  _towns() {
    this.crowd = [];
    for (const t of this.round.scatter.houses) {
      const m = new Model();
      for (const h of t.list) house(m, h, this.rng);
      church(m, t.church);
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
    for (const f of [1, -1]) {
      const t = signPlane(`Bienvenidos a ${name}`, hw * 2, 0.86, '#8f2a1c', null, 0, 4.56, f * 0.262, f > 0 ? 0 : Math.PI, 'Shrikhand');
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
      lines.forEach((t, k) => g.add(signPlane(t, 2.15, 0.42, ink, null, 0, 1.95 + ((lines.length - 1) / 2 - k) * 0.43, 0.102)));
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

  /* ---------- per frame ---------- */
  update(time, wet, truckS) {
    const g = this.groundMat;
    const k = 1 - wet * 0.3;
    g.color.setRGB(k, k * 0.985, k * 0.97);
    g.roughness = 0.96 - wet * 0.42;
    this.puddle.opacity = 0.62 + wet * 0.3;
    this.water.color.setHSL(0.47 - wet * 0.38, 0.36, 0.2 - wet * 0.02);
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

/* ---------- buildings, added straight into a shared model ---------- */
const WALLS = ['#f2e6c9', '#e9c46a', '#e07a5f', '#81b29a', '#6fa8c9', '#f4a7a0', '#d9a4d0', '#f7f2e4'];
const BANDS = ['#b0432e', '#2f6f73', '#3d5a80', '#8a4b2a', '#5b7a3d'];

function local(o) {
  const c = Math.cos(o.yaw);
  const s = Math.sin(o.yaw);
  return (x, z) => [o.x + x * c + z * s, o.z - x * s + z * c];
}
function house(m, h, rng) {
  // local -z faces the street
  const at = local(h);
  const box = (col, w, hh, d, x, y, z, rx = 0, rz = 0, r = 0.03) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.BoxGeometry(w, hh, d), col, px, h.y + y, pz, 0, h.yaw, 0);
  };
  const wall = WALLS[(h.color * WALLS.length) | 0];
  const band = BANDS[(h.roof * BANDS.length) | 0];
  box(wall, h.w, h.h + 1.2, h.d, 0, h.h / 2 - 0.6, 0);
  box(band, h.w + 0.06, 0.75, h.d + 0.06, 0, 0.25, 0);
  // gable ends
  const rise = 1.15;
  const tri = new THREE.Shape([new THREE.Vector2(-h.d / 2, 0), new THREE.Vector2(h.d / 2, 0), new THREE.Vector2(0, rise)]);
  const gable = new THREE.ExtrudeGeometry(tri, { depth: h.w - 0.1, bevelEnabled: false });
  gable.translate(0, 0, -(h.w - 0.1) / 2);
  gable.rotateY(Math.PI / 2);
  m.add(gable, wall, h.x, h.y + h.h, h.z, 0, h.yaw, 0);
  // tiled roof: two slabs plus rows of round tiles
  const slope = Math.atan2(rise, h.d / 2);
  const L = Math.hypot(rise, h.d / 2) + 0.55;
  const tile = rng.pick(['#c05a36', '#b9502f', '#cc6a40']);
  const M = new THREE.Matrix4();
  for (const sd of [-1, 1]) {
    const piece = (geo, col, x, off) => {
      // x across the house, length runs down the slope
      const g = geo.clone();
      g.applyMatrix4(M.makeRotationX(sd * slope));
      const cy = h.h + rise - Math.sin(slope) * (L / 2) + 0.06 + off;
      const cz = sd * Math.cos(slope) * (L / 2);
      const [px, pz] = at(x, cz);
      m.add(g, col, px, h.y + cy, pz, 0, h.yaw, 0);
    };
    piece(new THREE.BoxGeometry(h.w + 0.7, 0.1, L), '#9d4327', 0, 0);
    const n = Math.floor((h.w + 0.6) / 0.42);
    for (let i = 0; i < n; i++) {
      const c = new THREE.CylinderGeometry(0.16, 0.16, L, 6);
      c.rotateX(Math.PI / 2);
      piece(c, i % 3 === 0 ? '#d4764a' : tile, (i - (n - 1) / 2) * 0.42, 0.07);
    }
  }
  box('#a94a2c', h.w + 0.75, 0.2, 0.3, 0, h.h + rise + 0.12, 0);
  // door and windows on the street side
  const front = -h.d / 2 - 0.03;
  const dx = rng.range(-0.8, 0.8);
  box(band, 1.15, 2.2, 0.08, dx, 1.05, front);
  box('#5a3a24', 0.95, 2.0, 0.1, dx, 1.0, front - 0.02);
  for (const wx of [-h.w * 0.34, h.w * 0.34]) {
    if (Math.abs(wx - dx) < 1.2) continue;
    box('#fff8e8', 1.0, 1.1, 0.08, wx, 1.65, front);
    box('#3a4c55', 0.8, 0.9, 0.1, wx, 1.65, front - 0.02);
    box(band, 0.06, 0.9, 0.12, wx, 1.65, front - 0.03);
    box('#c86b3e', 0.95, 0.22, 0.26, wx, 1.0, front - 0.13);
    for (let i = -1; i <= 1; i++) {
      const [px, pz] = at(wx + i * 0.28, front - 0.15);
      m.sphere(rng.pick(['#e8457a', '#f7c32e', '#ff7a4d']), 0.13, px, h.y + 1.2, pz, 1, 6);
    }
  }
}
function church(m, c) {
  const at = local(c);
  const box = (col, w, hh, d, x, y, z) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.BoxGeometry(w, hh, d), col, px, c.y + y, pz, 0, c.yaw, 0);
  };
  const cyl = (col, r1, r2, hh, x, y, z, seg = 14) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.CylinderGeometry(r1, r2, hh, seg), col, px, c.y + y, pz, 0, c.yaw, 0);
  };
  const W = '#f8f3e6';
  const A = '#d99a3a';
  // +z faces the street
  box(W, 7, 7.5, 9, 0, 2.7, -3);
  box('#b9502f', 7.6, 0.3, 9.4, 0, 6.5, -3);
  box(W, 5.4, 8.6, 0.7, 0, 3.3, 1.6);
  cyl(W, 2.1, 2.1, 0.7, 0, 7.6, 1.6);
  for (const s of [-1, 1]) {
    box(W, 2.1, 10.5, 2.1, s * 3.6, 4.2, 1.4);
    box(A, 2.3, 0.22, 2.3, s * 3.6, 5.4, 1.4);
    box(A, 2.3, 0.22, 2.3, s * 3.6, 9.4, 1.4);
    box('#4a3a30', 0.9, 1.5, 2.16, s * 3.6, 7.6, 1.4);
    cyl('#c8923a', 0.32, 0.45, 0.6, s * 3.6, 7.5, 1.4, 10);
    const [px, pz] = at(s * 3.6, 1.4);
    m.sphere('#b9502f', 1.05, px, c.y + 9.6, pz, [1, 1.05, 1], 14);
    box(A, 0.09, 0.9, 0.09, s * 3.6, 11.1, 1.4);
    box(A, 0.45, 0.09, 0.09, s * 3.6, 11.2, 1.4);
  }
  box(A, 5.6, 0.22, 0.9, 0, 5.4, 1.6);
  box('#6b4427', 1.9, 3.1, 0.2, 0, 1.5, 2.0);
  box(A, 2.3, 0.25, 0.3, 0, 3.2, 2.0);
  cyl('#3d6f8a', 0.75, 0.75, 0.12, 0, 0, 0, 16);
  box('#3d6f8a', 1.1, 1.1, 0.14, 0, 4.4, 1.97);
  box(W, 0.12, 1.1, 0.18, 0, 4.4, 1.97);
  box(W, 1.1, 0.12, 0.18, 0, 4.4, 1.97);
  for (let i = 0; i < 3; i++) box('#cdbfa4', 4 - i * 0.6, 0.18, 1.6 - i * 0.4, 0, 0.1 + i * 0.18, 2.8 - i * 0.2);
}
