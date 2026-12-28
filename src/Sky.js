import * as THREE from 'three';
import { Rng } from './util.js';

/** Turquoise sky, one big flat sun, and paper-cut cumulus: all plain shapes, so they stay crisp. */
const CLEAR = { top: new THREE.Color('#35cdbd'), low: new THREE.Color('#aef0cf'), cloud: new THREE.Color('#ffffff') };
const HOUR = {
  noon: CLEAR,
  morning: { top: new THREE.Color('#5fd0d2'), low: new THREE.Color('#d9f3d6'), cloud: new THREE.Color('#fffdf2') },
  gold: { top: new THREE.Color('#4fb9bd'), low: new THREE.Color('#ffdf9c'), cloud: new THREE.Color('#ffeacb') },
};
const STORM = { top: new THREE.Color('#5d8792'), low: new THREE.Color('#9dbcb8'), cloud: new THREE.Color('#8fa6ab') };

export class Sky {
  constructor() {
    this.group = new THREE.Group();
    this.dome = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: CLEAR.top.clone() }, low: { value: CLEAR.low.clone() } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      // four flat bands, like layers of cut paper
      fragmentShader: `uniform vec3 top; uniform vec3 low; varying vec3 d;
        void main(){ vec3 n = normalize(d); float h = clamp(n.y * 3.2 + 0.06 * sin(atan(n.x, n.z) * 5.0), 0.0, 1.0);
        gl_FragColor = vec4(mix(low, top, floor(h * 4.0) / 3.0 * 0.96 + h * 0.04), 1.0);\n#include <colorspace_fragment>\n}`,
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(700, 32, 16), this.dome);
    dome.renderOrder = -10;
    this.group.add(dome);

    this.sunMat = new THREE.MeshBasicMaterial({ color: '#fff36b', fog: false, depthWrite: false });
    const sun = new THREE.Mesh(new THREE.CircleGeometry(62, 40), this.sunMat);
    // same side as the light; lower than the light really is, so the title view can see it
    sun.position.set(-540, 190, -250);
    sun.lookAt(0, 0, 0);
    sun.renderOrder = -9;
    const inner = new THREE.Mesh(new THREE.CircleGeometry(50, 40), new THREE.MeshBasicMaterial({ color: '#fffbc2', fog: false, depthWrite: false }));
    inner.position.z = 1;
    inner.renderOrder = -8;
    sun.add(inner);
    this.sun = sun;
    this.group.add(sun);

    this.cloudMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, depthWrite: false, side: THREE.DoubleSide });
    const rng = new Rng(91);
    for (let i = 0; i < 13; i++) {
      const a = (i / 13) * Math.PI * 2 + rng.range(-0.12, 0.12);
      const m = new THREE.Mesh(cloud(rng, rng.range(75, 150)), this.cloudMat);
      m.position.set(Math.sin(a) * 610, rng.range(-6, 64), Math.cos(a) * 610);
      m.lookAt(0, m.position.y, 0);
      m.renderOrder = -7 + (i % 3) * 0.1;
      this.group.add(m);
    }
    this.group.traverse((o) => (o.frustumCulled = false));
  }

  set(k, hour = 'noon') {
    const C = HOUR[hour];
    this.dome.uniforms.top.value.copy(C.top).lerp(STORM.top, k);
    this.dome.uniforms.low.value.copy(C.low).lerp(STORM.low, k);
    this.cloudMat.color.copy(C.cloud).lerp(STORM.cloud, k);
    this.sun.visible = k < 0.35;
  }

  update(dt, pos) {
    this.group.position.copy(pos);
    this.turn = (this.turn || 0) + dt * 0.0016;
    for (const c of this.group.children) if (c.material === this.cloudMat) {
      const r = 610;
      c.userData.a ??= Math.atan2(c.position.x, c.position.z);
      const a = c.userData.a + this.turn;
      c.position.set(Math.sin(a) * r, c.position.y, Math.cos(a) * r);
      c.rotation.set(0, a + Math.PI, 0);
    }
  }
}

/** A heap of circles drawn three times: cream rim, mint body, teal belly. The base is cut flat. */
function cloud(rng, w) {
  const pos = [];
  const col = [];
  const puffs = [];
  const n = 9;
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n;
    const hump = Math.sin(t * Math.PI) ** 0.7;
    puffs.push([(t - 0.5) * w * 1.7, hump * w * rng.range(0.16, 0.42), w * rng.range(0.17, 0.27) * (0.6 + hump * 0.6)]);
    if (i > 1 && i < n - 2) puffs.push([(t - 0.5) * w * 1.5 + rng.range(-9, 9), hump * w * rng.range(0.4, 0.62), w * rng.range(0.13, 0.2)]);
  }
  const c = new THREE.Color();
  for (const [hex, dx, dy, k] of [
    ['#fff6dc', 0, 0, 1],
    ['#c9ecd8', 0.06, -0.11, 0.94],
    ['#a4d6cb', 0.12, -0.3, 0.84],
  ]) {
    c.set(hex);
    for (const [x, y, r] of puffs) {
      const N = 18;
      for (let i = 0; i < N; i++) {
        const v = [[x + dx * w, y + dy * w * 0.5]];
        for (const q of [i, i + 1]) {
          const a = (q / N) * Math.PI * 2;
          v.push([x + dx * w * 0.5 + Math.cos(a) * r * k, y + dy * w * 0.5 + Math.sin(a) * r * k]);
        }
        v[0][0] = x + dx * w * 0.5;
        for (const [a, b] of v) {
          pos.push(a, Math.max(b, -w * 0.05), 0);
          col.push(c.r, c.g, c.b);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}
