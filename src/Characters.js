import * as THREE from 'three';
import { Model, paint } from './util.js';

/**
 * Code-built people. Every body part is its own mesh hanging directly off one container, and
 * poseRig() places the parts with simple forward kinematics. That way the same meshes serve for
 * standing in the bed, for the ragdoll, and for standing back up afterwards.
 *
 * A character faces +Z. Origin is the middle of the torso.
 */
export const PARTS = ['torso', 'head', 'armUL', 'armLL', 'armUR', 'armLR', 'legUL', 'legLL', 'legUR', 'legLR'];

const SKIN = ['#e3b087', '#d59b6c', '#c78a5b', '#b87a4f', '#a4673f'];

// scale = height, head = extra head size, grip = how well they hold on
export const CAST = {
  dona: { label: 'Doña Tencha', role: 'the doña', scale: 0.86, head: 1.12, mass: 58, grip: 1.12, voice: 1.25, icon: '👵', color: '#7b3f73' },
  farmer: { label: 'Don Chepe', role: 'the farmer', scale: 0.95, head: 1.05, mass: 66, grip: 1.08, voice: 0.72, icon: '👨‍🌾', color: '#c9a45a' },
  boy: { label: 'Kevin', role: 'the teenager', scale: 0.94, head: 1.1, mass: 55, grip: 0.92, voice: 1.0, icon: '👦', color: '#d64b3a' },
  girl: { label: 'Yessenia', role: 'the teenager', scale: 0.9, head: 1.12, mass: 50, grip: 0.96, voice: 1.5, icon: '👧', color: '#f08bb0' },
  man: { label: 'Wilmer', role: 'the guy in the jersey', scale: 1.02, head: 1.0, mass: 82, grip: 1.0, voice: 0.62, icon: '👨', color: '#2f6fb7' },
  woman: { label: 'Reina', role: 'the lady with the shopping', scale: 0.96, head: 1.05, mass: 64, grip: 1.0, voice: 1.35, icon: '👩', color: '#e8a33d' },
  mother: { label: 'Karla y el bebé', role: 'mother and baby', scale: 0.95, head: 1.05, mass: 62, grip: 1.05, voice: 1.4, icon: '👩‍🍼', color: '#4fa08b' },
  kid: { label: 'Dieguito', role: 'the kid', scale: 0.66, head: 1.42, mass: 30, grip: 0.86, voice: 1.9, icon: '🧒', color: '#59b04a' },
  kid2: { label: 'Lupita', role: 'the kid', scale: 0.62, head: 1.46, mass: 28, grip: 0.86, voice: 2.05, icon: '👧', color: '#f2c230' },
  nun: { label: 'Sor Caridad', role: 'the nun', scale: 0.94, head: 1.08, mass: 60, grip: 1.1, voice: 1.2, icon: '✝️', color: '#4a4468' },
  baby: { label: 'El bebé', role: 'the baby', scale: 0.4, head: 1.7, mass: 9, grip: 1, voice: 2.4, icon: '👶', color: '#f6e7c8' },
};

export const dimsFor = (scale, head) => ({
  sc: scale,
  torsoH: 0.5 * scale,
  shoulderX: 0.225 * scale,
  shoulderY: 0.2 * scale,
  hipX: 0.1 * scale,
  hipY: -0.24 * scale,
  neckY: 0.27 * scale,
  arm: 0.25 * scale,
  leg: 0.3 * scale,
  headR: 0.215 * scale * head,
  stand: 0.24 * scale + 0.6 * scale + 0.045 * scale, // torso centre above the soles
});

export function buildCharacter(type, rng) {
  const def = CAST[type];
  const d = dimsFor(def.scale, def.head);
  const s = def.scale;
  const skin = rng.pick(SKIN);
  const root = new THREE.Group();
  const parts = {};
  const M = {};
  for (const p of PARTS) M[p] = new Model();

  const look = LOOKS[type](rng);
  const baby = type === 'baby';

  /* torso */
  const T = M.torso;
  if (look.skirt) {
    T.cyl(look.top, 0.17 * s, 0.2 * s, 0.42 * s, 0, 0.05 * s, 0, 0, 0, 0, 14);
    T.sphere(look.top, 0.19 * s, 0, 0.2 * s, 0, [1.18, 0.62, 0.85]);
    T.cyl(look.skirt, 0.18 * s, 0.33 * s, 0.42 * s, 0, -0.32 * s, 0, 0, 0, 0, 16);
    if (look.apron) T.rbox(look.apron, 0.3 * s, 0.4 * s, 0.03 * s, 0.01, 0, -0.27 * s, 0.25 * s, -0.33);
  } else if (baby) {
    T.capsule(look.top, 0.2 * s, 0.2 * s, 0, 0, 0);
    T.rbox('#a9cfe6', 0.44 * s, 0.1 * s, 0.44 * s, 0.03, 0, -0.05 * s, 0);
  } else {
    T.rbox(look.top, 0.42 * s, 0.5 * s, 0.27 * s, 0.1 * s, 0, 0.03 * s, 0);
    T.rbox(look.pants, 0.36 * s, 0.18 * s, 0.25 * s, 0.07 * s, 0, -0.25 * s, 0);
    if (look.belly) T.sphere(look.top, 0.19 * s, 0, -0.05 * s, 0.07 * s, [1.05, 0.95, 0.9]);
    if (look.belt) T.box(look.belt, 0.37 * s, 0.045 * s, 0.26 * s, 0, -0.18 * s, 0);
  }
  if (look.torso) look.torso(T, s);
  T.cyl(skin, 0.06 * s, 0.065 * s, 0.1 * s, 0, 0.29 * s, 0);

  /* head */
  const r = d.headR;
  const hy = r * 0.92;
  const H = M.head;
  H.sphere(skin, r, 0, hy, 0, [0.95, 1, 0.95], 18);
  H.sphere(skin, r * 0.16, 0, hy - r * 0.05, r * 0.95, [0.9, 0.8, 1]); // nose
  H.sphere(skin, r * 0.2, r * 0.93, hy, 0, [0.5, 1, 0.8]);
  H.sphere(skin, r * 0.2, -r * 0.93, hy, 0, [0.5, 1, 0.8]);
  look.hair(H, r, hy, s);

  /* limbs */
  const sleeve = look.sleeve || look.top;
  for (const side of ['L', 'R']) {
    M['armU' + side].capsule(sleeve, 0.062 * s, d.arm * 0.7, 0, 0, 0);
    M['armL' + side].capsule(look.longSleeve ? sleeve : skin, 0.05 * s, d.arm * 0.62, 0, 0, 0);
    M['armL' + side].sphere(skin, 0.07 * s, 0, -d.arm * 0.56, 0);
    const legC = look.bareLegs ? skin : look.pants || skin;
    M['legU' + side].capsule(legC, 0.08 * s, d.leg * 0.68, 0, 0, 0);
    M['legL' + side].capsule(look.shorts ? skin : legC, 0.065 * s, d.leg * 0.7, 0, 0, 0);
    if (!baby) M['legL' + side].rbox(look.shoes, 0.12 * s, 0.09 * s, 0.24 * s, 0.03, 0, -d.leg * 0.5, 0.045 * s);
  }
  if (look.bag) look.bag(M.armLR, s, d);

  for (const p of PARTS) {
    const g = new THREE.Group();
    g.add(M[p].mesh(paint));
    root.add(g);
    parts[p] = g;
  }

  /* faces: calm, and not calm at all */
  const eyes = new Model();
  const eye = (m, k, pupil) => {
    for (const sx of [-1, 1]) {
      m.sphere('#fffaf0', r * 0.2 * k, sx * r * 0.36, hy + r * 0.16, r * 0.8, [1, 1.15, 0.6], 10);
      m.sphere('#1d1410', r * pupil, sx * r * 0.36, hy + r * 0.15, r * 0.8 + r * 0.13 * k, [1, 1, 0.5], 8);
    }
  };
  eye(eyes, 1, 0.11);
  const brow = look.brow || '#2b1a12';
  const calmTilt = look.serious ? 0.32 : -0.08;
  for (const sx of [-1, 1]) eyes.rbox(brow, r * 0.34, r * 0.07, r * 0.08, 0.004, sx * r * 0.37, hy + r * 0.46, r * 0.84, 0, 0, sx * calmTilt);
  eyes.rbox('#6d2b22', r * (look.serious ? 0.3 : 0.4), r * 0.07, r * 0.06, 0.004, 0, hy - r * 0.42, r * 0.86, 0, 0, 0);
  if (look.moustache) eyes.rbox(look.moustache, r * 0.62, r * 0.15, r * 0.14, 0.01, 0, hy - r * 0.25, r * 0.93);
  const scared = new Model();
  eye(scared, 1.5, 0.08);
  for (const sx of [-1, 1]) scared.rbox(brow, r * 0.34, r * 0.07, r * 0.08, 0.004, sx * r * 0.4, hy + r * 0.66, r * 0.72, 0, 0, sx * -0.4);
  scared.sphere('#4a1512', r * 0.27, 0, hy - r * 0.46, r * 0.74, [1, 1.25, 0.6], 12);
  scared.sphere('#d86a63', r * 0.15, 0, hy - r * 0.6, r * 0.83, [1, 0.7, 0.5], 8);
  if (look.moustache) scared.rbox(look.moustache, r * 0.62, r * 0.13, r * 0.14, 0.01, 0, hy - r * 0.17, r * 0.95);
  const calmMesh = eyes.mesh(paint, false);
  const scaredMesh = scared.mesh(paint, false);
  scaredMesh.visible = false;
  parts.head.add(calmMesh, scaredMesh);

  /* the hat is separate so it can leave first */
  let hat = null;
  if (look.hat) {
    const hm = new Model();
    look.hat(hm, r);
    hat = hm.mesh(paint);
    hat.position.set(0, hy + r * 0.62, -r * 0.05);
    parts.head.add(hat);
  }

  return {
    type,
    def,
    dims: d,
    root,
    parts,
    hat,
    setFace(isScared) {
      calmMesh.visible = !isScared;
      scaredMesh.visible = isScared;
    },
  };
}

/* ---------- wardrobe ---------- */
const bun = (color) => (H, r, hy) => {
  H.sphere(color, r * 1.04, 0, hy + r * 0.12, -r * 0.13, [1, 0.98, 0.98], 16);
  H.sphere(color, r * 0.42, 0, hy + r * 0.75, -r * 0.75);
};
const longHair = (color, bow) => (H, r, hy) => {
  H.sphere(color, r * 1.05, 0, hy + r * 0.12, -r * 0.14, [1, 0.98, 0.98], 16);
  H.capsule(color, r * 0.4, r * 1.0, 0, hy - r * 0.5, -r * 0.82, 0.15);
  if (bow) {
    H.cone(bow, r * 0.22, r * 0.4, r * 0.26, hy + r * 0.35, -r * 1.02, 0, 0, Math.PI / 2);
    H.cone(bow, r * 0.22, r * 0.4, -r * 0.26, hy + r * 0.35, -r * 1.02, 0, 0, -Math.PI / 2);
  }
};
const shortHair = (color) => (H, r, hy) => {
  H.sphere(color, r * 1.03, 0, hy + r * 0.16, -r * 0.12, [1, 0.96, 0.98], 16);
};
const strawHat = (tone, band) => (m, r) => {
  m.cyl(tone, r * 1.95, r * 1.85, r * 0.09, 0, 0, 0, 0, 0, 0, 22);
  m.cyl(tone, r * 0.78, r * 1.02, r * 0.72, 0, r * 0.36, 0, 0, 0, 0, 18);
  m.cyl(band, r * 1.0, r * 1.05, r * 0.16, 0, r * 0.12, 0, 0, 0, 0, 18);
};
const cap = (c1, c2) => (m, r) => {
  m.sphere(c1, r * 1.05, 0, r * 0.12, 0, [1, 0.62, 1.03], 14); // flat enough to read as a hat once it flies off
  m.rbox(c2, r * 1.2, r * 0.1, r * 0.95, 0.01, 0, -r * 0.12, r * 1.15, 0.12);
  m.sphere(c2, r * 0.12, 0, r * 0.76, 0);
};

const LOOKS = {
  dona: () => ({
    top: '#7b3f73',
    skirt: '#46345a',
    apron: '#efe3cf',
    longSleeve: true,
    shoes: '#2e2422',
    serious: true,
    brow: '#8c8c8c',
    hair: bun('#c9c7c4'),
    torso: (T, s) => {
      // the shawl
      T.sphere('#c23b4e', 0.25 * s, 0, 0.14 * s, 0, [1.12, 0.85, 0.86], 14);
      T.cone('#c23b4e', 0.17 * s, 0.34 * s, 0, -0.06 * s, 0.13 * s, Math.PI - 0.15);
      T.box('#f2d39b', 0.02 * s, 0.26 * s, 0.02 * s, 0.05 * s, 0.03 * s, 0.24 * s, 0, 0, 0.3);
      T.box('#f2d39b', 0.02 * s, 0.26 * s, 0.02 * s, -0.05 * s, 0.03 * s, 0.24 * s, 0, 0, -0.3);
    },
    bag: (A, s, d) => A.rbox('#d9762b', 0.2 * s, 0.22 * s, 0.09 * s, 0.03, 0, -d.arm * 0.5 - 0.17 * s, 0),
  }),
  farmer: () => ({
    top: '#d8cba6',
    pants: '#6a6f52',
    longSleeve: true,
    shoes: '#5a3b26',
    belt: '#4a2f1e',
    brow: '#d8d4cc',
    moustache: '#dcd8d0',
    hair: shortHair('#d0ccc4'),
    hat: strawHat('#e6c983', '#7a4a2a'),
    torso: (T, s) => T.box('#8f8a68', 0.13 * s, 0.13 * s, 0.02 * s, 0.1 * s, 0.1 * s, 0.135 * s), // patched pocket
  }),
  boy: () => ({
    top: '#d64b3a',
    sleeve: '#d64b3a',
    pants: '#39506b',
    shoes: '#f1f1ee',
    hair: shortHair('#1d1512'),
    hat: cap('#e8452f', '#fff3d6'),
    torso: (T, s) => T.box('#f6f0e2', 0.24 * s, 0.09 * s, 0.02 * s, 0, 0.08 * s, 0.135 * s),
  }),
  girl: () => ({
    top: '#f08bb0',
    pants: '#4f6f9c',
    shoes: '#ffffff',
    hair: longHair('#2a1a14', '#f7d046'),
    torso: (T, s) => {
      T.sphere('#ffffff', 0.05 * s, 0, 0.09 * s, 0.125 * s, [1, 1, 0.4]);
      T.rbox('#6c4fa0', 0.3 * s, 0.34 * s, 0.13 * s, 0.05, 0, 0.05 * s, -0.19 * s); // backpack
    },
  }),
  man: () => ({
    top: '#2f6fb7',
    sleeve: '#ffffff',
    pants: '#35353b',
    shoes: '#3b2a20',
    belt: '#1d1512',
    belly: true,
    moustache: '#1f1410',
    hair: shortHair('#1f1410'),
    torso: (T, s) => {
      T.box('#ffffff', 0.4 * s, 0.05 * s, 0.02 * s, 0, 0.13 * s, 0.137 * s);
      T.box('#ffffff', 0.4 * s, 0.05 * s, 0.02 * s, 0, 0.13 * s, -0.137 * s);
    },
  }),
  woman: () => ({
    top: '#e8a33d',
    skirt: '#b24a3a',
    shoes: '#3a2a22',
    hair: longHair('#33201a'),
    torso: (T, s) => T.cyl('#fff2cf', 0.2 * s, 0.2 * s, 0.03 * s, 0, 0.17 * s, 0, 0, 0, 0, 14),
    bag: (A, s, d) => {
      A.rbox('#3f8f5a', 0.24 * s, 0.26 * s, 0.12 * s, 0.03, 0, -d.arm * 0.5 - 0.2 * s, 0);
      A.sphere('#e34f2f', 0.06 * s, 0.05 * s, -d.arm * 0.5 - 0.06 * s, 0);
      A.sphere('#f0c02c', 0.06 * s, -0.05 * s, -d.arm * 0.5 - 0.06 * s, 0.01);
    },
  }),
  mother: () => ({
    top: '#4fa08b',
    skirt: '#2f5f66',
    shoes: '#3a2a22',
    hair: longHair('#241611'),
    torso: (T, s) => T.box('#f2d8a8', 0.09 * s, 0.6 * s, 0.03 * s, 0, 0.03 * s, 0.15 * s, 0, 0, 0.7),
  }),
  kid: () => ({
    top: '#59b04a',
    pants: '#3d5a8a',
    shorts: true,
    shoes: '#c23b2e',
    hair: shortHair('#1d1512'),
    torso: (T, s) => T.box('#f7e27a', 0.43 * s, 0.07 * s, 0.28 * s, 0, 0.02 * s, 0),
  }),
  kid2: () => ({
    top: '#f2c230',
    skirt: '#e2703a',
    bareLegs: true,
    shoes: '#7a3b2a',
    hair: (H, r, hy) => {
      H.sphere('#231510', r * 1.04, 0, hy + r * 0.14, -r * 0.12, [1, 0.97, 0.98], 16);
      for (const sx of [-1, 1]) {
        H.sphere('#231510', r * 0.36, sx * r * 1.02, hy + r * 0.45, -r * 0.25);
        H.sphere('#e34a6a', r * 0.14, sx * r * 0.86, hy + r * 0.4, -r * 0.2);
      }
    },
  }),
  nun: () => ({
    top: '#3a3556',
    skirt: '#332e4c',
    longSleeve: true,
    shoes: '#221d2e',
    serious: true,
    // white wimple round the face, dark veil over it
    hair: (H, r, hy) => {
      H.sphere('#fbf6ea', r * 1.07, 0, hy + r * 0.06, -r * 0.16, [1.02, 1.04, 0.98], 16);
      H.sphere('#332e4c', r * 1.15, 0, hy + r * 0.2, -r * 0.3, [1.02, 1.0, 0.95], 16);
      H.cyl('#332e4c', r * 0.95, r * 1.35, r * 1.5, 0, hy - r * 0.75, -r * 0.62, 0.16, 0, 0, 14);
      H.cyl('#fbf6ea', r * 1.37, r * 1.42, r * 0.17, 0, hy - r * 1.5, -r * 0.74, 0.16, 0, 0, 14);
      H.sphere('#fbf6ea', r * 1.13, 0, hy + r * 0.32, -r * 0.18, [1.03, 0.98, 0.9], 16);
    },
    torso: (T, s) => {
      T.sphere('#fbf6ea', 0.2 * s, 0, 0.2 * s, 0.01 * s, [1.12, 0.5, 0.92], 14);
      T.box('#e9b83c', 0.025 * s, 0.13 * s, 0.02 * s, 0, 0.02 * s, 0.2 * s);
      T.box('#e9b83c', 0.08 * s, 0.025 * s, 0.02 * s, 0, 0.045 * s, 0.2 * s);
      for (let i = 0; i < 7; i++) T.sphere('#7a4a2c', 0.014 * s, 0.16 * s, -0.1 * s - i * 0.034 * s, 0.17 * s + i * 0.012 * s, 1, 6);
    },
  }),
  baby: () => ({
    top: '#f6e7c8',
    pants: '#f6e7c8',
    shoes: '#ffffff',
    hair: (H, r, hy) => {
      H.sphere('#a9cfe6', r * 1.05, 0, hy + r * 0.12, -r * 0.14, [1, 0.98, 0.95], 14);
      H.sphere('#ffffff', r * 0.2, 0, hy + r * 1.15, -r * 0.1);
    },
  }),
  // roadside extras
  walker: (rng) => ({
    top: rng.pick(['#e2725b', '#3e8ec4', '#f0b541', '#7a9e4d', '#c65b8e']),
    pants: rng.pick(['#4a4f63', '#6b5a42', '#374a3c']),
    shoes: '#3a2a22',
    hair: rng.chance(0.5) ? shortHair('#201512') : longHair('#2a1a14'),
    hat: rng.chance(0.55) ? strawHat('#ead19a', '#a33a2a') : null,
    torso: rng.chance(0.4) ? (T, s) => T.rbox('#b48a55', 0.36 * s, 0.42 * s, 0.24 * s, 0.09, 0, 0.12 * s, -0.24 * s) : null,
  }),
  cowman: () => ({
    top: '#e9e2cf',
    pants: '#3f5a86',
    longSleeve: true,
    shoes: '#4a2f1e',
    belt: '#2b1a12',
    moustache: '#2b1a12',
    hair: shortHair('#2b1a12'),
    hat: strawHat('#f3e6c0', '#2f6f58'),
    torso: (T, s) => T.box('#c9402f', 0.24 * s, 0.07 * s, 0.29 * s, 0, 0.24 * s, 0),
  }),
  vendor: () => ({
    top: '#f28c28',
    sleeve: '#fff3d6',
    pants: '#5a6a8a',
    shoes: '#3a2a22',
    belly: true,
    moustache: '#1f1410',
    hair: shortHair('#1f1410'),
    hat: strawHat('#ffe08a', '#2f8055'),
    bag: (A, s, d) => {
      // the loudspeaker
      A.cyl('#fbf3dc', 0.13 * s, 0.045 * s, 0.26 * s, 0, -d.arm * 0.62, 0.17 * s, Math.PI / 2, 0, 0, 16);
      A.cyl('#c9402f', 0.142 * s, 0.13 * s, 0.03 * s, 0, -d.arm * 0.62, 0.31 * s, Math.PI / 2, 0, 0, 16);
      A.box('#2d2742', 0.04 * s, 0.1 * s, 0.05 * s, 0, -d.arm * 0.62 - 0.07 * s, 0.09 * s);
    },
  }),
  rider: () => ({
    top: '#3b3b44',
    pants: '#5a6a8a',
    longSleeve: true,
    shoes: '#222',
    hair: shortHair('#1d1512'),
    hat: (m, r) => {
      m.sphere('#e8452e', r * 1.12, 0, -r * 0.3, 0, [1, 1, 1.05], 14);
      m.rbox('#222831', r * 1.5, r * 0.4, r * 0.3, 0.02, 0, -r * 0.35, r * 0.92);
    },
  }),
};
/** When two of a kind ride together, the second one is somebody else. */
export const NAMESAKES = { farmer: 'Don Toño', boy: 'Brayan', girl: 'Dayana', man: 'Nelson', woman: 'Suyapa', kid: 'Toñito', kid2: 'Rosita' };
CAST.walker = { label: 'Vecino', role: 'a neighbour', scale: 0.96, head: 1.05, mass: 65, grip: 1, voice: 0.9, icon: '🚶', color: '#888' };
CAST.cowman = { label: 'Don Lencho', role: 'the man with the cows', scale: 0.98, head: 1.04, mass: 70, grip: 1, voice: 0.75, icon: '🐄', color: '#888' };
CAST.vendor = { label: 'El de las bananas', role: 'the banana man', scale: 0.98, head: 1.05, mass: 78, grip: 1, voice: 0.7, icon: '🍌', color: '#888' };
CAST.rider = { label: 'El de la moto', role: 'the motorcyclist', scale: 0.96, head: 1.05, mass: 70, grip: 1, voice: 0.8, icon: '🏍️', color: '#888' };

/* ---------- forward kinematics ---------- */
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _e = new THREE.Euler();
const _v = new THREE.Vector3();
const _j = new THREE.Vector3();
const _tq = new THREE.Quaternion();
const _tp = new THREE.Vector3();

export const newPose = () => ({
  drop: 0,
  torso: [0, 0, 0],
  neck: [0, 0, 0],
  shL: [0, 0, 0.12],
  elL: [0, 0, 0],
  shR: [0, 0, -0.12],
  elR: [0, 0, 0],
  hipL: [0, 0, 0],
  knL: [0, 0, 0],
  hipR: [0, 0, 0],
  knR: [0, 0, 0],
});

/** Place every part. `out(name, position, quaternion)` lets callers redirect the result. */
export function poseRig(rig, pos, quat, pose, out) {
  const { dims: d, parts } = rig;
  const put =
    out ||
    ((name, p, q) => {
      parts[name].position.copy(p);
      parts[name].quaternion.copy(q);
    });
  _tq.copy(quat).multiply(_q.setFromEuler(_e.set(pose.torso[0], pose.torso[1], pose.torso[2])));
  _tp.copy(pos).add(_v.set(0, -pose.drop, 0).applyQuaternion(quat));
  put('torso', _tp, _tq);
  _q.copy(_tq).multiply(_q2.setFromEuler(_e.set(pose.neck[0], pose.neck[1], pose.neck[2])));
  _j.set(0, d.neckY, 0).applyQuaternion(_tq).add(_tp);
  put('head', _j, _q);
  const limb = (side, up, lo, ax, ay, len, a, b, base) => {
    _j.set(side * ax, ay, 0).applyQuaternion(_tq).add(_tp);
    _q.copy(base ? quat : _tq).multiply(_q2.setFromEuler(_e.set(a[0], a[1], a[2])));
    _v.set(0, -len / 2, 0).applyQuaternion(_q);
    _p1.copy(_j).add(_v);
    put(up, _p1, _q);
    _j.add(_v).add(_v);
    _q.multiply(_q2.setFromEuler(_e.set(b[0], b[1], b[2])));
    _v.set(0, -len / 2, 0).applyQuaternion(_q);
    _p1.copy(_j).add(_v);
    put(lo, _p1, _q);
  };
  // character faces +Z, so its left hand is on +X
  limb(1, 'armUL', 'armLL', d.shoulderX, d.shoulderY, d.arm, pose.shL, pose.elL, false);
  limb(-1, 'armUR', 'armLR', d.shoulderX, d.shoulderY, d.arm, pose.shR, pose.elR, false);
  limb(1, 'legUL', 'legLL', d.hipX, d.hipY, d.leg, pose.hipL, pose.knL, true);
  limb(-1, 'legUR', 'legLR', d.hipX, d.hipY, d.leg, pose.hipR, pose.knR, true);
}
const _p1 = new THREE.Vector3();
