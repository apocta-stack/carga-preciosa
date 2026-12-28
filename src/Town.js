import * as THREE from 'three';
import { Shards } from './Flora.js';

/** Buildings: coloured plaster falling off adobe brick, and roofs where no two tiles agree. */
// Marcala: warm walls under clay tiles. Cabañas, up in the pines: cool walls under wooden shingles with moss on them.
const LOW = {
  walls: ['#f7dc8c', '#f2895a', '#f7a58f', '#f6efd6', '#e8c15a', '#f4b86a', '#ee9a77'],
  trim: ['#c9402f', '#1f7a78', '#a34c2a', '#c9402f', '#2f8055'],
  tiles: ['#d9583a', '#c84a35', '#e87046', '#f08d52', '#b33f38', '#d9583a', '#c84a35', '#8f9a45', '#5f8f5a'],
  under: '#7e3a30',
};
const HIGH = {
  walls: ['#6fb6d6', '#7fc4a0', '#f1f2e4', '#8fb8e0', '#9fce9c', '#c4dfe0', '#f1f2e4'],
  trim: ['#2f5f9a', '#1f7a78', '#34598a', '#7a4630', '#2f8055'],
  tiles: ['#96603f', '#83503a', '#a9724a', '#744536', '#b98558', '#8a5a40', '#6f8a52', '#83503a'],
  under: '#55332a',
};
const BRICK = ['#c4583a', '#b04a35', '#d56d45'];
const M = new THREE.Matrix4();

const local = (o) => {
  const c = Math.cos(o.yaw);
  const s = Math.sin(o.yaw);
  return (x, z) => [o.x + x * c + z * s, o.z - x * s + z * c];
};

/** Bare brick showing through a wall that faces local -z (f = -1) or +z (f = 1). */
function peel(box, rng, x0, x1, y0, y1, face, f) {
  const cx = rng.range(x0, x1);
  const cy = rng.range(y0, y1);
  const rows = rng.int(3, 6);
  for (let r = 0; r < rows; r++) {
    const w = 0.34 * rng.int(1, 4) * (1 - Math.abs(r / rows - 0.45));
    if (w < 0.2) continue;
    const y = cy + (r - rows / 2) * 0.17;
    if (y > y1 + 0.3 || y < 0.1) continue;
    const at = cx + (r % 2) * 0.12;
    const n = Math.max(1, Math.round(w / 0.3));
    box('#7e3a30', n * 0.32 + 0.05, 0.18, 0.03, at, y, face + f * 0.012);
    for (let i = 0; i < n; i++) box(rng.pick(BRICK), 0.27, 0.13, 0.03, at + (i - (n - 1) / 2) * 0.32, y, face + f * 0.03);
  }
}

function roof(m, h, at, rng, rise, base, { tiles: TILES, under } = LOW) {
  const slope = Math.atan2(rise, h.d / 2);
  const L = Math.hypot(rise, h.d / 2) + 0.5;
  const W = h.w + 0.7;
  for (const sd of [-1, 1]) {
    const piece = (geo, col, x, along, off, twist = 0) => {
      const g = geo.clone();
      if (twist) g.applyMatrix4(M.makeRotationY(twist));
      g.applyMatrix4(M.makeRotationX(sd * slope));
      const y = base + rise - Math.sin(slope) * along + Math.cos(slope) * off;
      const z = sd * (Math.cos(slope) * along + Math.sin(slope) * off);
      const [px, pz] = at(x, z);
      m.add(g, col, px, h.y + y, pz, 0, h.yaw, 0);
    };
    piece(new THREE.BoxGeometry(W, 0.08, L), under, 0, L / 2, 0.02);
    const cols = Math.round(W / 0.4);
    const rows = Math.round(L / 0.44);
    const tile = new THREE.BoxGeometry(0.37, 0.07, 0.5);
    for (let r = 0; r < rows; r++)
      for (let c = 0; c < cols; c++) {
        if (rng.chance(0.03)) continue; // one or two always blow off
        piece(tile, rng.pick(TILES), (c - (cols - 1) / 2) * (W / cols) + (r % 2 ? 0.05 : -0.05), (r + 0.5) * (L / rows), 0.09 + (rows - r) * 0.004 + rng.range(0, 0.03), rng.range(-0.09, 0.09));
      }
  }
  const n = Math.round(W / 0.5);
  for (let i = 0; i < n; i++) {
    const [px, pz] = at((i - (n - 1) / 2) * (W / n), 0);
    m.add(new THREE.BoxGeometry(0.46, 0.16, 0.32), rng.pick(TILES), px, h.y + base + rise + 0.14, pz, 0, h.yaw + rng.range(-0.06, 0.06), 0);
  }
}

export function house(m, h, rng, high = false) {
  // local -z faces the street
  const at = local(h);
  const box = (col, w, hh, d, x, y, z) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.BoxGeometry(w, hh, d), col, px, h.y + y, pz, 0, h.yaw, 0);
  };
  const S = high ? HIGH : LOW;
  const wall = S.walls[(h.color * S.walls.length) | 0];
  const trim = S.trim[(h.roof * S.trim.length) | 0];
  box(wall, h.w, h.h + 1.2, h.d, 0, h.h / 2 - 0.6, 0);
  box(trim, h.w + 0.06, 0.7, h.d + 0.06, 0, 0.2, 0);
  const rise = 1.2;
  const tri = new THREE.Shape([new THREE.Vector2(-h.d / 2, 0), new THREE.Vector2(h.d / 2, 0), new THREE.Vector2(0, rise)]);
  const gable = new THREE.ExtrudeGeometry(tri, { depth: h.w - 0.1, bevelEnabled: false });
  gable.translate(0, 0, -(h.w - 0.1) / 2);
  gable.rotateY(Math.PI / 2);
  m.add(gable, wall, h.x, h.y + h.h, h.z, 0, h.yaw, 0);
  roof(m, h, at, rng, rise, h.h, S);
  // rafters poking out under the eaves
  for (let i = 0; i < 7; i++) for (const sd of [-1, 1]) box('#8a4a36', 0.1, 0.1, 0.5, (i / 6 - 0.5) * (h.w - 0.4), h.h - 0.06, sd * (h.d / 2 + 0.18));

  const front = -h.d / 2 - 0.03;
  const dx = rng.range(-0.7, 0.7);
  box('#fbf2d4', 1.3, 2.25, 0.06, dx, 1.08, front);
  box(trim, 1.02, 2.05, 0.1, dx, 1.0, front - 0.02);
  for (const [px, py] of [[-0.23, 0.55], [0.23, 0.55], [-0.23, 1.45], [0.23, 1.45]]) box('#203a44', 0.3, 0.66, 0.02, dx + px, py, front - 0.078);
  for (const [px, py] of [[-0.23, 0.55], [0.23, 0.55], [-0.23, 1.45], [0.23, 1.45]]) box(trim, 0.22, 0.56, 0.03, dx + px, py, front - 0.085);
  box('#ffd75e', 0.08, 0.08, 0.05, dx + 0.4, 1.0, front - 0.09);
  for (let i = 0; i < 2; i++) box('#d6a878', 1.5 - i * 0.3, 0.14, 0.7 - i * 0.25, dx, 0.02 + i * 0.13, front - 0.3 + i * 0.1);

  for (const wx of [-h.w * 0.35, h.w * 0.35]) {
    if (Math.abs(wx - dx) < 1.25) {
      peel(box, rng, wx - 0.2, wx + 0.2, 0.9, 2.1, front + 0.03, -1);
      continue;
    }
    box('#fbf2d4', 1.02, 1.14, 0.06, wx, 1.65, front);
    box('#22505c', 0.84, 0.94, 0.08, wx, 1.65, front - 0.01);
    box('#ffe07a', 0.34, 0.4, 0.09, wx - 0.2, 1.42, front - 0.012); // somebody is home
    for (const s of [-1, 1]) {
      box(trim, 0.4, 1.08, 0.07, wx + s * 0.72, 1.65, front - 0.03);
      for (let k = 0; k < 5; k++) box('#203a44', 0.3, 0.035, 0.08, wx + s * 0.72, 1.27 + k * 0.19, front - 0.034);
    }
    box('#fbf2d4', 0.05, 0.94, 0.1, wx, 1.65, front - 0.02);
    box('#c86b3e', 1.0, 0.2, 0.26, wx, 1.0, front - 0.15);
    const [px, pz] = at(wx, front - 0.17);
    const pot = new Shards(rng.int(1, 9999)).crown(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.48, 0.17, 0.16), 26, 0.2, ['#2b8a58', '#4cb155'], { share: 0.55, tones: ['#ff4f5e', '#ffd23f', '#ff7f9f'] }).done();
    m.add(pot, null, px, h.y + 1.2, pz, 0, h.yaw, 0);
  }
  peel(box, rng, -h.w * 0.42, h.w * 0.42, 0.75, 0.95, front + 0.03, -1);
  peel(box, rng, -h.w * 0.42, h.w * 0.42, 2.3, h.h - 0.35, front + 0.03, -1);
  peel(box, rng, -h.w * 0.4, h.w * 0.4, 1.1, h.h - 0.5, h.d / 2, 1);
  // house number, painted by a cousin
  box('#fbf2d4', 0.3, 0.3, 0.04, dx + 0.85, 2.15, front);
  box('#f2643d', 0.2, 0.2, 0.05, dx + 0.85, 2.15, front - 0.005);
  // a vine that has decided to own one corner
  if (rng.chance(0.55)) {
    const s = rng.sign();
    const [px, pz] = at(s * (h.w / 2 - 0.1), front);
    const v = new Shards(rng.int(1, 9999)).crown(new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.5, 1.4, 0.3), 60, 0.36, ['#1f7a55', '#3aa35a', '#7cc653'], { share: 0.25, tones: ['#f0436b', '#ff7a5e'] }).done();
    m.add(v, null, px, h.y + 1.3, pz, 0, h.yaw, 0);
  }
}

export function church(m, c, rng) {
  const at = local(c);
  const box = (col, w, hh, d, x, y, z) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.BoxGeometry(w, hh, d), col, px, c.y + y, pz, 0, c.yaw, 0);
  };
  const cyl = (col, r1, r2, hh, x, y, z, seg = 14) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.CylinderGeometry(r1, r2, hh, seg), col, px, c.y + y, pz, 0, c.yaw, 0);
  };
  const W = '#fdf3d6';
  const A = '#f2b441';
  // +z faces the street
  box(W, 7, 7.5, 9, 0, 2.7, -3);
  const [rx, rz] = at(0, -3);
  const nave = { x: rx, z: rz, y: c.y, w: 9.2, d: 7.2, yaw: c.yaw + Math.PI / 2 };
  roof(m, nave, local(nave), rng, 1.5, 6.4);
  box(W, 5.4, 8.6, 0.7, 0, 3.3, 1.6);
  cyl(W, 2.1, 2.1, 0.7, 0, 7.6, 1.6);
  for (const s of [-1, 1]) {
    box(W, 2.1, 10.5, 2.1, s * 3.6, 4.2, 1.4);
    box(A, 2.3, 0.22, 2.3, s * 3.6, 5.4, 1.4);
    box(A, 2.3, 0.22, 2.3, s * 3.6, 9.4, 1.4);
    box('#3d3550', 0.9, 1.5, 2.16, s * 3.6, 7.6, 1.4);
    cyl('#e0a03a', 0.32, 0.45, 0.6, s * 3.6, 7.5, 1.4, 10);
    const [px, pz] = at(s * 3.6, 1.4);
    m.sphere('#d9583a', 1.05, px, c.y + 9.6, pz, [1, 1.05, 1], 14);
    box(A, 0.09, 0.9, 0.09, s * 3.6, 11.1, 1.4);
    box(A, 0.45, 0.09, 0.09, s * 3.6, 11.2, 1.4);
    peel(box, rng, s * 3.6 - 0.4, s * 3.6 + 0.4, 1, 3.8, 2.45, 1);
  }
  peel(box, rng, -1.8, -1.4, 1.4, 3, 1.95, 1);
  peel(box, rng, 1.5, 1.9, 2.4, 6.4, 1.95, 1);
  box(A, 5.6, 0.22, 0.9, 0, 5.4, 1.6);
  box('#8a4a36', 1.9, 3.1, 0.2, 0, 1.5, 2.0);
  box('#5f3029', 0.06, 3.1, 0.24, 0, 1.5, 2.0);
  box(A, 2.3, 0.25, 0.3, 0, 3.2, 2.0);
  box('#3f9bc4', 1.1, 1.1, 0.14, 0, 4.4, 1.97);
  box(W, 0.12, 1.1, 0.18, 0, 4.4, 1.97);
  box(W, 1.1, 0.12, 0.18, 0, 4.4, 1.97);
  for (let i = 0; i < 3; i++) box('#e6c08e', 4 - i * 0.6, 0.18, 1.6 - i * 0.4, 0, 0.1 + i * 0.18, 2.8 - i * 0.2);
}

const SACK = ['#d9b27c', '#cfa36a', '#e2c08e'];

/** What the town lives on. Marcala: sacks of coffee, and beans drying on woven mats. Cabañas: pine, stacked and split. */
export function goods(m, g, town, rng) {
  const cos = Math.cos(g.yaw);
  const sin = Math.sin(g.yaw);
  const at = (x, z) => [g.x + x * cos + z * sin, g.z - x * sin + z * cos];
  const sack = (x, y, z, r = 0) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.SphereGeometry(0.34, 9, 7), rng.pick(SACK), px, g.y + y, pz, 0, g.yaw + r + rng.range(-0.2, 0.2), 0, [1.25, 0.62, 0.8]);
    const [kx, kz] = at(x + 0.42 * Math.cos(r), z - 0.42 * Math.sin(r));
    m.add(new THREE.SphereGeometry(0.09, 6, 5), '#a8743f', kx, g.y + y + 0.05, kz);
  };
  const log = (x, y, z, r, len) => {
    const [px, pz] = at(x, z);
    m.add(new THREE.CylinderGeometry(r, r, len, 9), '#8f5a35', px, g.y + y, pz, Math.PI / 2, 0, -g.yaw);
    for (const e of [-1, 1]) {
      const [ex, ez] = at(x, z + e * (len / 2 + 0.005));
      m.add(new THREE.CylinderGeometry(r * 0.84, r * 0.84, 0.03, 9), '#f0c98c', ex, g.y + y, ez, Math.PI / 2, 0, -g.yaw);
    }
  };
  if (town === 'Marcala') {
    if (g.kind === 'small') {
      for (const [x, y, z] of [[0, 0.2, -0.45], [0, 0.2, 0.4], [0, 0.56, 0]]) sack(x, y, z, Math.PI / 2);
      return;
    }
    // red cherries, then gold parchment: how far along each mat is
    [['#b8432f', '#8e2f27'], ['#c98a3e', '#b0702c'], ['#ecd08c', '#d9b566']].forEach(([a, b], i) => {
      const z = (i - 1) * 1.55;
      const [px, pz] = at(-0.2 * g.side, z);
      m.box('#c9a566', 2.5, 0.05, 1.35, px, g.y + 0.09, pz, 0, g.yaw, 0);
      for (let k = 0; k < 6; k++) {
        const [qx, qz] = at(-0.2 * g.side + (k - 2.5) * 0.38, z);
        m.box(k % 2 ? a : b, 0.38, 0.07, 1.12, qx, g.y + 0.12, qz, 0, g.yaw, 0);
      }
    });
    for (const [x, y, z] of [[1.7, 0.2, -1], [1.7, 0.2, -0.15], [1.7, 0.2, 0.7], [1.7, 0.56, -0.55], [1.7, 0.56, 0.3], [1.7, 0.9, -0.1]]) sack(x * g.side, y, z, Math.PI / 2);
    // the rake, left where somebody was told lunch was ready
    const [rx, rz] = at(-0.6 * g.side, 0.75);
    m.cyl('#8a5a36', 0.03, 0.03, 1.9, rx, g.y + 0.2, rz, Math.PI / 2, 0, g.yaw + 0.6, 6);
    return;
  }
  if (g.kind === 'small') {
    for (let i = 0; i < 4; i++) for (let k = 0; k < 4 - (i >> 1); k++) log(0, 0.1 + i * 0.19, (k - (3 - (i >> 1)) / 2) * 0.2, 0.1, 0.5);
    return;
  }
  for (let row = 0; row < 3; row++) for (let k = 0; k < 4 - row; k++) log((k - (3 - row) / 2) * 0.62, 0.3 + row * 0.53, rng.range(-0.12, 0.12), rng.range(0.28, 0.31), 3.1);
  for (const x of [-1.35, 1.35]) for (const z of [-1, 1]) {
    const [px, pz] = at(x, z);
    m.cyl('#6d4428', 0.06, 0.07, 1.1, px, g.y + 0.5, pz, 0, 0, 0, 6);
  }
  // the block, the axe, and the chips nobody sweeps
  const [bx, bz] = at(-2 * g.side, 0.9);
  m.cyl('#a06a40', 0.3, 0.34, 0.5, bx, g.y + 0.25, bz, 0, 0, 0, 10);
  m.cyl('#f0c98c', 0.27, 0.27, 0.03, bx, g.y + 0.51, bz, 0, 0, 0, 10);
  m.cyl('#d8a865', 0.025, 0.03, 0.75, bx + 0.12, g.y + 0.82, bz, 0, 0, -0.5, 6);
  m.box('#8b93a8', 0.24, 0.12, 0.04, bx - 0.02, g.y + 0.56, bz, 0, 0, -0.5);
  for (let i = 0; i < 9; i++) {
    const [cx, cz] = at(-2 * g.side + rng.range(-0.8, 0.8), 0.9 + rng.range(-0.8, 0.8));
    m.box('#f0c98c', 0.16, 0.03, 0.07, cx, g.y + 0.06, cz, 0, rng.range(0, 6), 0);
  }
}
