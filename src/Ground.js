import * as THREE from 'three';
import { SURF } from './config.js';
import { clamp, noise2 } from './util.js';
import { glsl, toon } from './toon.js';

/**
 * The ground is drawn by formula, not from a picture, so every edge stays sharp at any zoom.
 * A small map (one point per metre) tells the shader how far it is from the road and what the road is made of.
 *
 * House rule: every road surface is earth, mud, natural stone or planks. Nothing here may read as pavement.
 */
const TURF = /* glsl */ `
// meadow: flat patches of green and straw whose borders are cut like grass blades
vec3 turf(vec2 p, float px, float far){
  float near = 1.0 - smoothstep(0.03, 0.12, px);
  float teeth = (h21(floor(vec2(p.x * 7.0 + p.y * 1.3, p.y * 1.4))) - 0.5) * 0.13 * near;
  float n = vn(p * 0.045) * 0.68 + vn(p * 0.17 + 9.0) * 0.32 + teeth * 0.45;
  float dry = vn(p * 0.026 + 31.0) + (vn(p * 0.33) - 0.5) * 0.09 + teeth * 0.28;
  vec3 c = ${glsl('#45ab62')};
  c = mix(c, ${glsl('#6cc253')}, step(0.36, n));
  c = mix(c, ${glsl('#9ed452')}, step(0.55, n));
  c = mix(c, ${glsl('#e9d96a')}, step(0.68, dry));
  c = mix(c, ${glsl('#f7cf6b')}, step(0.79, dry));
  // farm plots on the slopes further out: straight borders and ploughed rows
  if (far > 0.0) {
    vec4 f = cells(p * 0.046 + 4.0);
    float on = step(0.42, f.y) * step(0.5, far);
    float a = floor(f.z * 6.0) * 0.52;
    float row = abs(fract(dot(p, vec2(cos(a), sin(a))) * 0.62) - 0.5);
    vec3 crop = f.z < 0.3 ? ${glsl('#f9d679')} : f.z < 0.52 ? ${glsl('#f2b95a')} : f.z < 0.76 ? ${glsl('#b4d75c')} : ${glsl('#59b064')};
    crop *= mix(1.0, 0.86, step(row, 0.1) * (1.0 - smoothstep(0.15, 0.6, px)));
    c = mix(c, crop, on);
    c = mix(c, ${glsl('#4f9a55')}, on * (1.0 - smoothstep(0.012, 0.02, f.x)));
  }
  // single blades: long, tapering, leaning a different way in every patch
  float lean = (h21(floor(p * 0.16 + (vn(p * 0.3) - 0.5) * 0.8)) - 0.5) * 1.5 + 0.5;
  vec2 r = vec2(p.x * cos(lean) - p.y * sin(lean), p.x * sin(lean) + p.y * cos(lean)) * vec2(5.2, 0.78);
  r.y += h21(vec2(floor(r.x), 3.0)) * 7.0;
  vec2 g = floor(r), k = fract(r);
  float h = h21(g);
  float mark = step(0.68, h) * step(abs(k.x - 0.5), 0.24 * (1.0 - k.y)) * step(0.12, k.y) * step(k.y, 0.5 + 0.45 * h21(g + 5.0)) * near;
  c = mix(c, c * (h > 0.85 ? vec3(1.28, 1.2, 1.05) : vec3(0.7, 0.86, 0.87)), mark);
  return c;
}
`;

const ROAD = /* glsl */ `
uniform sampler2D uField, uKind; uniform vec4 uBox; uniform vec4 uHoles[8];
vec3 road(vec2 p, float px, float lat, float e, vec4 kind){
  float near = 1.0 - smoothstep(0.03, 0.11, px);
  float jag = (vn(p * 1.4) - 0.5) * 0.7 + (vn(p * 5.0) - 0.5) * 0.25;
  float mud = step(0.5, kind.r + jag), rock = step(0.5, kind.g + jag), wet = step(0.5, kind.b + jag), town = step(0.5, kind.a);
  vec3 c = ${glsl('#eab171')};
  c = mix(c, ${glsl('#f3c485')}, town);
  c = mix(c, ${glsl('#e3b27a')}, rock);
  c = mix(c, ${glsl('#c07f50')}, wet);
  c = mix(c, ${glsl('#99603a')}, mud);
  // sun-baked patches, a shade up or down, with straight broken edges
  vec4 a = cells(p * 0.52);
  float ea = smoothstep(0.0, px * 0.8, a.x);
  c *= mix(1.0, a.y < 0.2 ? 0.86 : a.y > 0.88 ? 1.1 : 1.0, ea);
  vec4 b = cells(p * 1.55 + 7.0);
  float eb = smoothstep(0.0, px * 2.2, b.x) * near;
  c = mix(c, c * (b.y < 0.5 ? vec3(0.84, 0.8, 0.8) : vec3(1.1, 1.08, 0.98)), eb * step(b.z, 0.17));
  // short dry scratches left by last week's water: loose strokes, never a closed shape
  float dry = (1.0 - mud) * (1.0 - wet);
  vec2 q = vec2(p.x * 0.5 + p.y * 0.3, p.y * 1.5 - p.x * 0.7) + vn(p * 0.7) * 1.4;
  vec2 qi = floor(q), qf = fract(q);
  float scratch = step(0.9, h21(qi)) * step(abs(qf.y - 0.5), 0.045) * step(abs(qf.x - 0.5), 0.34) * near * dry;
  c = mix(c, c * vec3(0.72, 0.58, 0.56), scratch);
  // two ruts, broken up, and a paler crown between them
  float rut = abs(abs(lat) - 0.86 + (vn(p * 0.5) - 0.5) * 0.3);
  float width = mix(0.2, 0.33, mud) + (b.y - 0.5) * 0.16;
  c = mix(c, c * mix(vec3(0.82, 0.75, 0.74), vec3(0.6, 0.55, 0.56), mud), step(rut, width) * step(b.z, mix(0.78, 0.97, mud)));
  // little stones gather in drifts, thick on rocky stretches
  vec4 s = cells(p * 2.9 + 3.0);
  float drift = smoothstep(0.42, 0.75, vn(p * 0.55 + 12.0));
  float many = mix(0.12, 0.75, max(rock, wet)) * drift * near * (1.0 - mud * 0.8);
  float size = 0.12 + 0.2 * fract(s.z * 7.0);
  float stone = step(s.y, many) * step(s.w, size);
  vec3 pebble = s.z < 0.4 ? ${glsl('#fbdba4')} : s.z < 0.75 ? ${glsl('#c98d5a')} : ${glsl('#f0b98a')};
  c = mix(c, c * vec3(0.7, 0.62, 0.66), step(s.y, many) * step(s.w, size + 0.05));
  c = mix(c, pebble, stone);
  // mud keeps a few wet glints
  c = mix(c, ${glsl('#d9b48a')}, mud * near * step(s.y, 0.13) * step(abs(fract(p.y * 2.3 + p.x) - 0.5), 0.1) * step(s.w, 0.34));
  // rain gathers in round shallow puddles with a dark wet edge
  vec4 pc = cells(p * vec2(0.62, 0.8) + 5.0);
  float rim = pc.w + (vn(p * 2.2 + 9.0) - 0.5) * 0.24;
  float some = step(pc.y, uWet * 0.17) * (1.0 - town) * near * step(0.25, uWet);
  float full = 0.2 + 0.3 * uWet;
  c *= mix(vec3(1.0), vec3(1.0, 0.7, 0.5), uWet); // wet earth goes dark and red, never grey
  c = mix(c, c * vec3(0.72, 0.68, 0.74), some * step(rim, full + 0.06));
  // few pools, but clearly water: a piece of sky with a soft moving glint
  c = mix(c, ${glsl('#6faeb0')}, some * step(rim, full));
  float swell = fract(p.y * 1.3 + p.x * 0.4 + (vn(p * 1.3 + uTime * 0.3) - 0.5) * 0.7) - 0.5;
  c = mix(c, ${glsl('#a5cfca')}, some * step(rim, full * 0.84) * step(abs(swell), 0.06) * step(0.42, vn(p * 1.9 + 3.0)));
  return c;
}
`;

const PAINT = /* glsl */ `
  vec2 p = vW.xz;
  float px = max(max(abs(dFdx(p.x)), abs(dFdy(p.x))), max(abs(dFdx(p.y)), abs(dFdy(p.y))));
  vec2 uv = (p - uBox.xy + 0.5) / uBox.zw;
  vec4 F = texture2D(uField, uv);
  vec4 K = texture2D(uKind, uv);
  float e = F.r, lat = F.g, far = F.b;
  float steep = 1.0 - inverseTransformDirection(normalize(vNormal), viewMatrix).y;
  float blade = h21(floor(vec2(p.x * 6.0 + p.y * 1.7, p.y * 1.6)));
  vec3 c = turf(p, px, far);
  // cut banks: bare red earth in bands
  float bank = steep + (vn(p * 0.9) - 0.5) * 0.12 - smoothstep(4.0, 12.0, e) * 0.3;
  if (bank > 0.13) {
    float band = fract(vW.y * 0.95 + vn(p * 0.35) * 0.9);
    vec3 red = band < 0.5 ? ${glsl('#d97f47')} : band < 0.82 ? ${glsl('#e79a58')} : ${glsl('#b8613b')};
    vec4 r = cells(vec2(p.x + p.y, vW.y * 1.6) * 0.8);
    c = red * (r.y < 0.22 ? 0.88 : 1.0);
  }
  // the verge: loose earth breaking up into grass
  vec4 v = cells(p * 1.9 + 21.0);
  float loose = 1.0 - smoothstep(0.3, 2.5, e);
  if (v.y < loose * 0.7 - 0.06 + (blade - 0.5) * 0.16) c = v.z < 0.5 ? ${glsl('#eab878')} : ${glsl('#dba263')};
  float rim = e + (vn(p * 1.1) - 0.5) * 0.55 + (blade - 0.5) * 0.24;
  c = mix(c, ${glsl('#ffe3a8')}, step(rim, 0.42));
  if (rim < 0.02) c = road(p, px, lat, e, K);
  // mud holes: thick glossy sludge in a dark ring, one thin glint of sky
  for (int i = 0; i < 8; i++) {
    vec4 h = uHoles[i];
    vec2 d = p - h.xy; float l = length(d);
    if (l < h.z * 1.7) {
      float an = atan(d.y, d.x);
      float q = l / (h.z * (1.0 + 0.13 * sin(an * 3.0 + h.x) + 0.08 * sin(an * 5.0 + h.y) + 0.05 * sin(an * 11.0)));
      q -= uWet * 0.06;
      if (q < 1.3) c = ${glsl('#7a4426')};
      if (q < 1.08) c = ${glsl('#5a301d')};
      if (q < 0.8) {
        float cloud = vn(d * 0.8 + h.xy) + 0.18 * sin(d.x * 2.0 + uTime * 0.7);
        c = cloud > 0.8 ? ${glsl('#d9cfa6')} : cloud > 0.56 ? ${glsl('#8a5230')} : cloud > 0.3 ? ${glsl('#6f3f25')} : ${glsl('#5f3520')};
      }
      if (q >= 0.8 && q < 0.86) c = ${glsl('#3b1f16')};
    }
  }
  diffuseColor.rgb = c;
`;

/** Material for the drivable mountain. */
export function groundMaterial(road, noTown) {
  const { nx, nz, bounds: b } = road;
  const T = THREE.DataUtils.toHalfFloat;
  const field = new Uint16Array(nx * nz * 4);
  const kind = new Uint8Array(nx * nz * 4);
  for (let id = 0; id < nx * nz; id++) {
    const i = road.near[id];
    const x = b.x0 + (id % nx);
    const z = b.z0 + Math.floor(id / nx);
    const e = road.dist[id] - road.hw[i];
    const h = road.heading[i];
    const lat = (x - road.px[i]) * -Math.cos(h) + (z - road.pz[i]) * Math.sin(h);
    // no road paint down in a gully: only the planks cross it
    const gully = road.bridges.some((g) => Math.abs((x - road.px[g.s]) * Math.sin(road.heading[g.s]) + (z - road.pz[g.s]) * Math.cos(road.heading[g.s])) < g.len / 2 - 0.2 && Math.hypot(x - road.px[g.s], z - road.pz[g.s]) < 20);
    field[id * 4] = T(clamp(gully ? Math.max(e, 6) : e, -9, 60));
    field[id * 4 + 1] = T(clamp(lat, -40, 40));
    // farm plots keep clear of the road and the towns
    field[id * 4 + 2] = T(noTown(x, z) ? clamp((e - 7) / 3 + noise2(x * 0.2, z * 0.2, 3), 0, 1) : 0);
    field[id * 4 + 3] = T(0);
    const t = road.surf[i];
    kind[id * 4] = t === SURF.mud ? 255 : 0;
    kind[id * 4 + 1] = t === SURF.rock ? 255 : 0;
    kind[id * 4 + 2] = t === SURF.wetrock ? 255 : 0;
    kind[id * 4 + 3] = t === SURF.packed ? 255 : 0;
  }
  const tex = (data, type) => {
    const t = new THREE.DataTexture(data, nx, nz, THREE.RGBAFormat, type);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    return t;
  };
  const holes = Array.from({ length: 8 }, (_, i) => {
    const m = road.mudholes[i];
    return m ? new THREE.Vector4(m.x, m.z, m.r, 0) : new THREE.Vector4(1e6, 1e6, 0.1, 0);
  });
  const uField = tex(field, THREE.HalfFloatType);
  const uKind = tex(kind, THREE.UnsignedByteType);
  const mat = toon({
    clouds: true,
    bands: [0.12, 0.3],
    noise: true,
    pars: TURF + ROAD,
    albedo: PAINT,
    uniforms: { uField: { value: uField }, uKind: { value: uKind }, uBox: { value: new THREE.Vector4(b.x0, b.z0, nx, nz) }, uHoles: { value: holes } },
  });
  mat.userData.own = true;
  mat.addEventListener('dispose', () => {
    uField.dispose();
    uKind.dispose();
  });
  return mat;
}

/** Same meadow and plots for the hills that are only scenery. */
export const hillsMaterial = toon({
  clouds: true,
  bands: [0.12, 0.34],
  noise: true,
  pars: TURF,
  albedo: /* glsl */ `
    vec2 p = vW.xz;
    float px = max(max(abs(dFdx(p.x)), abs(dFdy(p.x))), max(abs(dFdx(p.y)), abs(dFdy(p.y))));
    diffuseColor.rgb = turf(p, px, 1.0);
  `,
});

/** Streams: flat bright water, darker runs that slide downhill, and a torn white edge. */
export const waterMaterial = toon({
  bands: [-0.5, -0.4],
  noise: true,
  albedo: /* glsl */ `
    vec2 w = vec2(vUv.y * 5.2, vUv.x * 34.0);
    vec3 c = mix(${glsl('#3fb6d3')}, ${glsl('#a58a5e')}, uWet * 0.55);
    float a = vn(vec2(w.x * 1.7, w.y * 0.4 - uTime * 1.1));
    c = mix(c, c * vec3(0.55, 0.76, 0.9), step(0.6, a));
    c = mix(c, ${glsl('#8fe3dc')}, step(0.66, vn(vec2(w.x * 2.6 + 9.0, w.y * 0.5 - uTime * 1.6))));
    float bank = abs(vUv.y - 0.5) * 2.0 + (vn(vec2(w.y * 1.6 - uTime * 0.8, w.x)) - 0.5) * 0.22;
    c = mix(c, ${glsl('#f7fff0')}, step(0.86, bank));
    diffuseColor.rgb = c;
  `,
});
waterMaterial.defines = { USE_UV: '' };
