import * as THREE from 'three';
import { Model } from './util.js';
import { buildTruckMesh, signPlane } from './Truck.js';

/** Code-made animals and traffic for the roadside. Everything faces +Z and stands on y = 0. */
const group = (m, x = 0, y = 0, z = 0) => {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  g.add(m.mesh());
  return g;
};

/** { root, body, head, ears, legs, tail }: the same parts for a donkey, a horse and a cow, so they move alike. */
export function quadruped({ coat, dark, muzzle, long, ears }) {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const m = new Model();
  m.capsule(coat, 0.27, 0.62, 0, 0.88, 0, Math.PI / 2);
  m.sphere(coat, 0.27, 0, 0.92, 0.42, [0.95, 1.05, 1]);
  m.sphere(coat, 0.28, 0, 0.92, -0.42);
  m.capsule(coat, 0.13, 0.36, 0, 1.18, 0.66, 0.75);
  m.box(dark, 0.06, 0.42, 0.1, 0, 1.3, 0.55, 0.75);
  body.add(m.mesh());
  const h = new Model();
  h.rbox(coat, 0.22, 0.25, 0.32, 0.08, 0, 0, 0.02);
  h.rbox(muzzle, 0.18, 0.18, 0.26, 0.07, 0, -0.05, 0.25);
  for (const s of [-1, 1]) {
    h.sphere('#fffaf0', 0.05, s * 0.095, 0.07, 0.1, [0.6, 1.1, 1], 10);
    h.sphere('#1a1210', 0.032, s * 0.118, 0.07, 0.115, 1, 8);
    h.sphere('#33251f', 0.02, s * 0.05, -0.03, 0.375);
  }
  const head = group(h, 0, 1.38, 0.82);
  const e = new Model();
  for (const s of [-1, 1]) e.capsule(coat, 0.045, ears, s * 0.09, ears * 0.6, -0.03, -0.1, 0, s * -0.25);
  const earG = group(e, 0, 0.12, -0.05);
  head.add(earG);
  body.add(head);
  const legs = [];
  for (const [x, z] of [[0.15, 0.42], [-0.15, 0.42], [0.15, -0.44], [-0.15, -0.44]]) {
    const l = new Model();
    l.capsule(coat, 0.075, 0.5, 0, -0.34, 0);
    l.cyl(dark, 0.075, 0.085, 0.12, 0, -0.72, 0);
    const g = group(l, x, 0.78, z);
    root.add(g);
    legs.push(g);
  }
  const t = new Model();
  t.capsule(dark, 0.035, 0.42 * long, 0, -0.24 * long, -0.04, 0.15);
  t.sphere(dark, 0.07, 0, -0.5 * long, -0.08);
  const tail = group(t, 0, 1.0, -0.68);
  body.add(tail);
  return { root, body, head, ears: earG, legs, tail };
}

export function buildDonkey(rng, loaded) {
  const g = quadruped({ coat: rng.pick(['#9b9088', '#8d7b6a', '#a89a8c']), dark: '#4b403a', muzzle: '#e6ddd0', long: 1, ears: 0.3 });
  if (loaded) {
    const m = new Model();
    m.rbox('#c0503a', 0.6, 0.07, 0.5, 0.02, 0, 1.18, 0);
    for (const s of [-1, 1]) for (let i = 0; i < 6; i++) m.cyl('#8a5d36', 0.045, 0.045, 0.8, s * (0.36 + (i % 2) * 0.09), 0.9 + Math.floor(i / 2) * 0.09, 0, Math.PI / 2, 0, 0, 7);
    g.load = m.mesh();
    g.body.add(g.load);
  }
  return g;
}

/** Big, patched, unhurried. */
export function buildCow(rng) {
  const [coat, patch] = rng.pick([['#fbf3e2', '#5a3a2a'], ['#fbf3e2', '#33293d'], ['#c9794a', '#fbf3e2'], ['#e3c39a', '#fbf3e2']]);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const m = new Model();
  m.capsule(coat, 0.44, 0.95, 0, 1.12, 0, Math.PI / 2);
  m.sphere(coat, 0.44, 0, 1.14, 0.55, [0.92, 1.05, 0.95], 16);
  m.sphere(coat, 0.45, 0, 1.16, -0.6, [0.95, 1.02, 0.9], 16);
  for (const [x, y, z, r] of [[0.3, 1.25, 0.25, 0.27], [-0.32, 1.12, -0.2, 0.3], [0.27, 1.05, -0.62, 0.25], [-0.25, 1.35, 0.55, 0.2], [0, 1.5, -0.25, 0.2]]) m.sphere(patch, r, x, y, z, [0.75, 0.9, 1.1], 14);
  m.sphere('#f0a8a0', 0.18, 0, 0.72, -0.42, [1, 0.75, 1.1], 12);
  for (const s of [-1, 1]) for (const z of [-0.5, -0.36]) m.cyl('#e58f8a', 0.025, 0.02, 0.09, s * 0.07, 0.57, z, 0, 0, 0, 7);
  m.capsule(coat, 0.2, 0.34, 0, 1.32, 0.98, 1.0);
  body.add(m.mesh());
  const h = new Model();
  h.rbox(coat, 0.3, 0.34, 0.42, 0.11, 0, 0, 0.02);
  h.rbox('#f0b8a8', 0.27, 0.22, 0.2, 0.09, 0, -0.1, 0.27);
  h.sphere(patch, 0.13, 0.08, 0.08, 0.1, [1, 1, 1], 10);
  for (const s of [-1, 1]) {
    h.sphere('#fffaf0', 0.062, s * 0.135, 0.07, 0.13, [0.6, 1.1, 1], 10);
    h.sphere('#1a1210', 0.04, s * 0.165, 0.065, 0.15, 1, 8);
    h.sphere('#8c4a44', 0.026, s * 0.065, -0.07, 0.37, 1, 6);
    h.cone('#efe3c4', 0.045, 0.22, s * 0.15, 0.24, -0.08, -0.15, 0, s * -0.6);
  }
  const head = group(h, 0, 1.5, 1.26);
  const e = new Model();
  for (const s of [-1, 1]) e.capsule(coat, 0.05, 0.14, s * 0.24, 0, 0, 0, 0, s * -1.3);
  const ears = group(e, 0, 0.1, -0.06);
  head.add(ears);
  // the bell: heard before she is seen
  const b = new Model();
  b.cyl('#e9b83c', 0.05, 0.085, 0.12, 0, 0, 0, 0, 0, 0, 10);
  b.box('#8a3a2a', 0.3, 0.05, 0.05, 0, 0.08, 0);
  const bell = group(b, 0, 1.12, 1.12);
  body.add(head, bell);
  const legs = [];
  for (const [x, z] of [[0.22, 0.58], [-0.22, 0.58], [0.22, -0.62], [-0.22, -0.62]]) {
    const l = new Model();
    l.capsule(coat, 0.105, 0.56, 0, -0.38, 0);
    l.cyl('#4b3a34', 0.1, 0.115, 0.14, 0, -0.8, 0);
    const g = group(l, x, 0.87, z);
    root.add(g);
    legs.push(g);
  }
  const t = new Model();
  t.capsule(coat, 0.035, 0.6, 0, -0.32, -0.05, 0.12);
  t.sphere(patch, 0.09, 0, -0.68, -0.1, [0.8, 1.3, 0.8]);
  const tail = group(t, 0, 1.35, -1.0);
  body.add(tail);
  return { root, body, head, ears, legs, tail };
}

/** Hen or rooster: { root, body, head, wings, legs }. */
export function buildHen(rng, rooster = false) {
  const coat = rooster ? '#b8402a' : rng.pick(['#c65b2e', '#fbf3e2', '#8a5638', '#e0a85c']);
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const k = rooster ? 1.9 : 1.5;
  root.scale.setScalar(k);
  const m = new Model();
  m.sphere(coat, 0.16, 0, 0.27, 0, [0.85, 0.88, 1.2], 14);
  if (rooster) {
    for (const [c, x, a] of [['#1f6f5c', 0, -0.4], ['#23436b', 0.05, -0.15], ['#23436b', -0.05, -0.15], ['#1f6f5c', 0, 0.15]]) m.capsule(c, 0.035, 0.24, x, 0.43 + a * 0.1, -0.24 - a * 0.1, -0.7 + a);
  } else m.cone(coat, 0.1, 0.24, 0, 0.36, -0.18, -0.9);
  body.add(m.mesh());
  const h = new Model();
  h.capsule(rooster ? '#e3933a' : coat, 0.06, 0.1, 0, 0.02, 0, 0.25);
  h.sphere(rooster ? '#e3933a' : coat, 0.085, 0, 0.13, 0.04, 1, 12);
  const comb = rooster ? 1.7 : 1;
  h.rbox('#d8231f', 0.03, 0.07 * comb, 0.1 * comb, 0.01, 0, 0.2 + 0.02 * comb, 0.04);
  h.sphere('#d8231f', 0.032 * comb, 0, 0.055, 0.115, [0.6, 1.3, 0.8], 8);
  h.cone('#eab23a', 0.032, 0.09, 0, 0.125, 0.15, Math.PI / 2);
  for (const s of [-1, 1]) {
    h.sphere('#fffaf0', 0.027, s * 0.063, 0.15, 0.075, 1, 8);
    h.sphere('#1a1210', 0.016, s * 0.08, 0.15, 0.088, 1, 6);
  }
  const head = group(h, 0, 0.36, 0.14);
  body.add(head);
  const wings = [-1, 1].map((s) => {
    const w = new Model();
    w.sphere(rooster ? '#8c2f22' : coat, 0.11, s * 0.05, -0.05, -0.02, [0.35, 0.8, 1.15], 10);
    const g = group(w, s * 0.12, 0.33, 0);
    body.add(g);
    return g;
  });
  const legs = [-1, 1].map((s) => {
    const l = new Model();
    l.cyl('#eab23a', 0.014, 0.014, 0.16, 0, -0.08, 0, 0, 0, 0, 6);
    l.box('#eab23a', 0.07, 0.015, 0.09, 0, -0.155, 0.025);
    const g = group(l, s * 0.06, 0.16, 0);
    root.add(g);
    return g;
  });
  return { root, body, head, wings, legs };
}

/** { root, body, head, legs, tail[] }: long, green and in no hurry until it is. */
export function buildIguana() {
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  root.scale.setScalar(1.9);
  const c = '#6fae3e';
  const d = '#3f7d43';
  const m = new Model();
  m.sphere(c, 0.15, 0, 0.16, 0, [0.85, 0.62, 1.9], 14);
  m.sphere('#c9d86a', 0.13, 0, 0.12, 0, [0.8, 0.5, 1.8], 12);
  for (let i = 0; i < 9; i++) m.cone(i % 2 ? '#e2703a' : d, 0.03, 0.11 - Math.abs(i - 3) * 0.008, 0, 0.29 - Math.abs(i - 4) * 0.012, 0.24 - i * 0.06, -0.35, 0, 0, 5);
  body.add(m.mesh());
  const h = new Model();
  h.rbox(c, 0.15, 0.12, 0.22, 0.05, 0, 0.02, 0.06);
  h.sphere('#c9d86a', 0.07, 0, -0.07, 0.02, [0.45, 1.2, 0.9], 10);
  for (const s of [-1, 1]) {
    h.sphere('#ffe07a', 0.036, s * 0.07, 0.065, 0.06, 1, 10);
    h.sphere('#1a1210', 0.02, s * 0.093, 0.068, 0.07, 1, 6);
  }
  const head = group(h, 0, 0.22, 0.3);
  body.add(head);
  const legs = [];
  for (const [x, z] of [[1, 0.17], [-1, 0.17], [1, -0.17], [-1, -0.17]]) {
    const l = new Model();
    l.capsule(d, 0.032, 0.13, x * 0.07, -0.02, 0, 0, 0, x * 1.1);
    l.box(d, 0.08, 0.02, 0.11, x * 0.14, -0.1, 0.03);
    const g = group(l, x * 0.09, 0.12, z);
    root.add(g);
    legs.push(g);
  }
  // the tail bends in three pieces
  const tail = [];
  let parent = body;
  let z = -0.25;
  for (let i = 0; i < 4; i++) {
    const t = new Model();
    t.capsule(i % 2 ? d : c, 0.06 - i * 0.013, 0.16, 0, 0, -0.1, Math.PI / 2);
    const g = group(t, 0, i ? 0 : 0.14, z);
    parent.add(g);
    tail.push(g);
    parent = g;
    z = -0.2;
  }
  return { root, body, head, legs, tail };
}

export function buildCart(rng) {
  const root = new THREE.Group();
  const horse = quadruped({ coat: '#7a4a2c', dark: '#2b1a12', muzzle: '#5d3822', long: 1.4, ears: 0.12 });
  horse.root.position.set(0, 0.12, 1.35);
  horse.root.scale.setScalar(1.12);
  root.add(horse.root);
  const m = new Model();
  m.box('#a8743f', 1.15, 0.08, 1.9, 0, 0.78, -0.95);
  for (const s of [-1, 1]) {
    m.box('#c2473a', 0.06, 0.34, 1.9, s * 0.56, 0.98, -0.95);
    m.box('#8a5a31', 0.06, 0.07, 1.9, s * 0.42, 0.85, 0.9);
  }
  m.box('#c2473a', 1.15, 0.34, 0.06, 0, 0.98, -1.88);
  m.box('#8a5a31', 1.1, 0.07, 0.3, 0, 1.18, -0.3);
  for (let i = 0; i < 6; i++) m.capsule(rng.pick(['#d9c49a', '#cbb386', '#e2d0a8']), 0.2, 0.3, -0.3 + (i % 3) * 0.3, 1.02 + Math.floor(i / 3) * 0.28, -1.3 + rng.range(-0.1, 0.1), Math.PI / 2, 0, rng.range(-0.2, 0.2));
  root.add(m.mesh());
  const w = new Model();
  for (const s of [-1, 1]) {
    w.add(new THREE.TorusGeometry(0.46, 0.045, 6, 20), '#6b4526', s * 0.68, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 4; i++) w.box('#8a5a31', 0.04, 0.9, 0.05, s * 0.68, 0, 0, (i * Math.PI) / 4);
  }
  w.cyl('#444', 0.04, 0.04, 1.4, 0, 0, 0, 0, 0, Math.PI / 2);
  const wheels = group(w, 0, 0.5, -0.95);
  root.add(wheels);
  return { root, horse, wheels };
}

export function buildMoto(rng) {
  const root = new THREE.Group();
  const c = rng.pick(['#d6362b', '#2c6fc2', '#e39a1f', '#2f9b57']);
  const m = new Model();
  m.rbox(c, 0.22, 0.24, 0.5, 0.08, 0, 0.82, 0.18, 0.15);
  m.rbox('#2a2422', 0.24, 0.1, 0.6, 0.04, 0, 0.86, -0.32);
  m.rbox('#77777a', 0.24, 0.28, 0.34, 0.05, 0, 0.5, 0.02);
  m.cyl('#bcbcc0', 0.03, 0.03, 0.75, 0.12, 0.62, 0.62, -0.42);
  m.cyl('#bcbcc0', 0.03, 0.03, 0.75, -0.12, 0.62, 0.62, -0.42);
  m.cyl('#333', 0.025, 0.025, 0.72, 0, 1.04, 0.42, 0, 0, Math.PI / 2);
  m.sphere('#fff3c4', 0.1, 0, 0.92, 0.56);
  m.box(c, 0.16, 0.03, 0.42, 0, 0.7, 0.74, 0.2);
  m.cyl('#9a9a9c', 0.05, 0.06, 0.6, -0.17, 0.42, -0.4, Math.PI / 2 - 0.12);
  root.add(m.mesh());
  const wheels = [];
  for (const z of [0.72, -0.62]) {
    const w = new Model();
    w.add(new THREE.TorusGeometry(0.3, 0.075, 8, 20), '#222', 0, 0, 0, 0, Math.PI / 2);
    w.cyl('#aaa', 0.05, 0.05, 0.16, 0, 0, 0, 0, 0, Math.PI / 2);
    for (let i = 0; i < 3; i++) w.box('#999', 0.02, 0.56, 0.02, 0, 0, 0, (i * Math.PI) / 3);
    const g = group(w, 0, 0.36, z);
    root.add(g);
    wheels.push(g);
  }
  return { root, wheels };
}

/** One hand of bananas: used in the pile and for the ones that get away. */
const hand = (m, rng, x, y, z, ry, tilt = 0) => {
  for (let i = 0; i < 5; i++) {
    const a = ry + (i - 2) * 0.27;
    m.capsule(i % 2 ? '#ffd43a' : '#f2bd1f', 0.052, 0.2, x + Math.sin(a) * 0.13, y - 0.02 + Math.abs(i - 2) * 0.015, z + Math.cos(a) * 0.13, 1.15 + tilt, a, 0);
  }
  m.sphere('#7d8a2c', 0.055, x, y + 0.08, z, 1, 6);
};
export function buildBananas(rng) {
  const m = new Model();
  hand(m, rng, 0, 0, 0, 0);
  return m.mesh();
}

/** A pickup buried in bananas. The vendor sits on top; Obstacles poses him. */
export function buildBananaTruck(rng) {
  const t = buildTruckMesh({ BLUE: '#4fb38a', BLUE_D: '#3a9573', WHITE: '#ffe9a8', sign: 'BANANAS', motto: 'Rey del Guineo' });
  const root = new THREE.Group();
  // the hero truck drives towards -Z with its origin at the centre of mass; everyone here faces +Z from the ground
  t.root.rotation.y = Math.PI;
  t.root.position.y = 0.72;
  t.hen.visible = false;
  t.wheels.forEach((w, i) => w.position.set([-0.82, 0.82, -0.82, 0.82][i], -0.3, [-1.58, -1.58, 1.4, 1.4][i]));
  root.add(t.root);
  const pile = new Model();
  pile.sphere('#5d9a3c', 1, 0, 0.16, 1.0, [0.84, 0.5, 1.22], 14);
  const at = [];
  for (let ring = 0; ring < 4; ring++) {
    const n = [11, 9, 6, 2][ring];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + ring * 0.4 + rng.range(-0.1, 0.1);
      const r = [0.98, 0.76, 0.48, 0.16][ring];
      at.push([Math.sin(a) * 0.8 * r, 0.42 + ring * 0.13, 1.0 + Math.cos(a) * 1.18 * r, a]);
    }
  }
  for (const [x, y, z, a] of at) hand(pile, rng, x, y, z, a);
  const load = pile.mesh();
  t.root.add(load);
  // a striped sunshade nobody asked for
  return { root, wheels: t.wheels, load, seat: new THREE.Vector3(0, 1.98, -1.0) };
}

/** The scheduled bus: it left when you did, and here it stands. Faces +Z from the ground. */
export function buildBus() {
  const m = new Model();
  const RED = '#d8452f', CREAM = '#fbeecb', TEAL = '#2f8f8a', DARK = '#2a2440', GLASS = '#35566b';
  const L = 6.6, W = 2.2;
  m.rbox(CREAM, W, 1.5, L - 1.1, 0.16, 0, 1.75, -0.45); // the box people sit in
  m.rbox(RED, W + 0.04, 0.62, L - 1.1, 0.08, 0, 0.98, -0.45);
  m.rbox(TEAL, W + 0.06, 0.14, L - 1.14, 0.03, 0, 1.34, -0.45);
  m.rbox(RED, W - 0.3, 0.74, 1.35, 0.16, 0, 1.0, L / 2 - 0.55); // the long nose
  m.rbox(CREAM, W - 0.2, 0.12, L - 1.3, 0.05, 0, 2.54, -0.45);
  for (const x of [-1, 1]) {
    for (let i = 0; i < 6; i++) m.rbox(GLASS, 0.05, 0.62, 0.66, 0.04, x * (W / 2 + 0.005), 1.92, 1.62 - i * 0.82);
    m.rbox(TEAL, 0.32, 0.24, 1.0, 0.1, x * (W / 2 - 0.22), 0.86, L / 2 - 0.7); // mudguards
    m.sphere('#fff3c4', 0.14, x * 0.68, 1.06, L / 2 + 0.12, [1, 1, 0.5]);
    for (const z of [L / 2 - 0.75, -L / 2 + 1.15]) {
      m.cyl(DARK, 0.45, 0.45, 0.3, x * (W / 2 - 0.12), 0.45, z, 0, 0, Math.PI / 2, 16);
      m.cyl('#e9dcc0', 0.2, 0.2, 0.32, x * (W / 2 - 0.12), 0.45, z, 0, 0, Math.PI / 2, 10);
    }
  }
  m.rbox(GLASS, W - 0.35, 0.66, 0.05, 0.04, 0, 1.98, L / 2 - 1.0);
  m.rbox(GLASS, W - 0.7, 0.55, 0.05, 0.04, 0, 1.95, -L / 2 + 0.09);
  m.rbox('#c9c2b0', 1.0, 0.42, 0.06, 0.03, 0, 0.98, L / 2 + 0.13); // grille
  for (const z of [L / 2 + 0.2, -L / 2 - 0.02]) m.rbox('#d9d2bf', W, 0.16, 0.14, 0.05, 0, 0.56, z);
  // the roof rack, with half a market on it
  for (const x of [-0.9, 0.9]) m.rbox(DARK, 0.05, 0.05, 4.4, 0.01, x, 2.84, -0.7);
  for (const z of [-2.9, -1.4, 0.1, 1.5]) m.rbox(DARK, 1.85, 0.05, 0.05, 0.01, 0, 2.84, z);
  m.rbox('#e0b33c', 0.8, 0.5, 0.7, 0.12, -0.4, 2.9, -2.2, 0, 0.2);
  m.rbox('#7a4fa3', 0.7, 0.42, 0.9, 0.14, 0.42, 2.86, -1.6, 0, -0.15);
  m.rbox('#4f9a55', 0.9, 0.36, 0.6, 0.12, -0.3, 2.84, -0.7, 0, 0.4);
  m.sphere('#d98a4a', 0.34, 0.45, 2.94, -0.4, [1.2, 0.8, 1]);
  const g = new THREE.Group();
  g.add(m.mesh());
  g.add(signPlane('EL PUNTUAL', 1.7, 0.3, '#fff3d0', '#8f2a1c', 0, 2.4, L / 2 - 0.96, 0, 'Shrikhand'));
  g.add(signPlane('EL PUNTUAL', 1.7, 0.3, '#8f2a1c', null, 0, 1.42, -L / 2 + 0.07, Math.PI, 'Shrikhand'));
  return g;
}
