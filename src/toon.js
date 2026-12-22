import * as THREE from 'three';

/**
 * The look: flat colour, light in two or three hard steps, and shade that turns blue instead of black.
 * Every surface in the game goes through toon(), so the whole world shares one sun and one shadow colour.
 */
export const look = {
  uSunC: { value: new THREE.Vector3(1, 1, 1) }, // colour multiplied in where the sun lands
  uShadeC: { value: new THREE.Vector3(1, 1, 1) }, // ...and where it does not
  uLiftC: { value: new THREE.Vector3(0, 0, 0) }, // sky colour that spills into the shade
  uLit: { value: 1 }, // 0 = overcast, no shadows at all
  uTime: { value: 0 },
  uWet: { value: 0 },
  uTruck: { value: new THREE.Vector3(0, 0, -10) },
};
export const DAY = { sun: [1.06, 1.01, 0.9], shade: [0.27, 0.34, 0.56], lift: [0.012, 0.03, 0.19], lit: 1 };
export const RAIN = { sun: [0.62, 0.72, 0.8], shade: [0.36, 0.45, 0.58], lift: [0.012, 0.028, 0.05], lit: 0.55 };
export function setLight(k) {
  const m = (a, b) => a.map((v, i) => v + (b[i] - v) * k);
  look.uSunC.value.fromArray(m(DAY.sun, RAIN.sun));
  look.uShadeC.value.fromArray(m(DAY.shade, RAIN.shade));
  look.uLiftC.value.fromArray(m(DAY.lift, RAIN.lift));
  look.uLit.value = DAY.lit + (RAIN.lit - DAY.lit) * k;
}
setLight(0);

const col = new THREE.Color();
/** '#rrggbb' as a GLSL constant in the linear space the shader works in. */
export const glsl = (hex) => {
  col.set(hex);
  return `vec3(${col.r.toFixed(4)},${col.g.toFixed(4)},${col.b.toFixed(4)})`;
};

export const NOISE = /* glsl */ `
float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
vec2 h22(vec2 p){ float n = h21(p); return vec2(n, h21(p + n * 7.0 + 17.3)); }
float vn(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1, 0)), f.x), mix(h21(i + vec2(0, 1)), h21(i + vec2(1, 1)), f.x), f.y);
}
// straight-edged cells: x = distance to the nearest edge, yz = the cell's own random numbers, w = distance to its middle
vec4 cells(vec2 p){
  vec2 g = floor(p), f = fract(p); float a = 9.0, b = 9.0; vec2 id = vec2(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 o = vec2(float(i), float(j)); vec2 q = o + h22(g + o) * 0.9 - f; float d = dot(q, q);
    if (d < a) { b = a; a = d; id = g + o; } else if (d < b) b = d;
  }
  return vec4(sqrt(b) - sqrt(a), h22(id + 3.7), sqrt(a));
}
`;

const REAL = `
uniform vec3 uSunC, uShadeC, uLiftC, uTruck; uniform float uLit, uTime, uWet; uniform vec2 uBands;
varying vec3 vViewPosition;
varying vec3 vW; varying vec3 vO;
struct LambertMaterial { vec3 diffuseColor; float specularStrength; };
void RE_Direct_Lambert( const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {
  float n = dot( geometryNormal, directLight.direction );
  float w = min( fwidth( n ), 0.1 ) + 0.001;
  float b = 0.58 * smoothstep( uBands.x - w, uBands.x + w, n ) + 0.42 * smoothstep( uBands.y - w, uBands.y + w, n );
  reflectedLight.directDiffuse += b * directLight.color;
}
void RE_IndirectDiffuse_Lambert( const in vec3 irradiance, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in LambertMaterial material, inout ReflectedLight reflectedLight ) {}
#define RE_Direct RE_Direct_Lambert
#define RE_IndirectDiffuse RE_IndirectDiffuse_Lambert
`;

/**
 * bands  the two sun angles where light steps up
 * see    dissolve when standing between the camera and the truck
 * round  use the normals exactly as modelled on both sides (for leaves made of flat cards)
 * sway   metres the top moves in the wind
 * pars / albedo  extra GLSL; albedo edits diffuseColor.rgb. vW = world position, vO = model position
 */
export function toon({ bands = [0.04, 0.42], see = false, round = false, sway = 0, pars = '', albedo = '', alpha = '', uniforms = {}, noise = false, ...rest } = {}) {
  const mat = new THREE.MeshLambertMaterial(rest);
  const key = JSON.stringify([see, round, sway, pars, albedo, alpha, noise]);
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, look, uniforms, { uBands: { value: new THREE.Vector2(...bands) } });
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vW; varying vec3 vO; uniform float uTime;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vO = position;
        ${
          sway
            ? `#ifdef USE_INSTANCING
          vec2 root = instanceMatrix[3].xz;
          transformed.x += sin(uTime * 1.9 + root.x * 0.35 + root.y * 0.22) * position.y * ${sway.toFixed(3)};
        #endif`
            : ''
        }`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        { vec4 wp = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            wp = instanceMatrix * wp;
          #endif
          vW = (modelMatrix * wp).xyz; }`,
      );
    let f = sh.fragmentShader
      .replace('#include <lights_lambert_pars_fragment>', `${REAL}\n${noise ? NOISE : ''}\n${pars}`)
      .replace('#include <alphatest_fragment>', `${albedo ? `{ ${albedo} }` : ''}\n#include <alphatest_fragment>`)
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `float lit = clamp(reflectedLight.directDiffuse.r, 0.0, 1.0) * uLit;
        vec3 flatC = diffuseColor.rgb;
        vec3 shadeC = flatC * uShadeC + uLiftC * (0.12 + dot(flatC, vec3(0.3, 0.59, 0.11)));
        vec3 outgoingLight = mix(shadeC, flatC * uSunC, lit) + totalEmissiveRadiance;
        ${alpha}`,
      );
    if (round) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(vNormal);');
    if (see) {
      f = f.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          vec3 vp = -vViewPosition;
          if (vp.z > uTruck.z + 1.2) {
            float d = length(vp.xy / -vp.z - uTruck.xy / -uTruck.z);
            float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
            if (n >= smoothstep(0.075, 0.155, d)) discard;
          }
        }`,
      );
    }
    sh.fragmentShader = f;
  };
  return mat;
}

/** The last step before the screen: colours slip apart a little at the edges, and the ink has a grain. */
export class Print {
  constructor(renderer) {
    this.r = renderer;
    this.target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.mat = new THREE.ShaderMaterial({
      depthTest: false,
      depthWrite: false,
      uniforms: { t: { value: this.target.texture }, px: { value: new THREE.Vector2() }, amount: { value: 1 } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `
        varying vec2 u; uniform sampler2D t; uniform vec2 px; uniform float amount;
        void main(){
          vec2 c = u - 0.5;
          vec2 o = c * dot(c, c) * 0.0085 * amount;
          vec3 k = vec3(texture2D(t, u + o).r, texture2D(t, u).g, texture2D(t, u - o).b);
          // paper: a fine fixed weave, strongest in the mid tones
          vec2 g = floor(gl_FragCoord.xy / max(1.0, px.y / 900.0));
          float w = fract(sin(dot(g, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
          float l = dot(k, vec3(0.3, 0.59, 0.11));
          k *= 1.0 + w * 0.07 * amount * (1.0 - smoothstep(0.35, 1.0, l));
          gl_FragColor = vec4(max(k, 0.0), 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.scene = new THREE.Scene();
    const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat);
    q.frustumCulled = false;
    this.scene.add(q);
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  }
  resize(w, h) {
    this.w = Math.round(w);
    this.h = Math.round(h);
    this.target.setSize(this.w, this.h);
    this.mat.uniforms.px.value.set(this.w, this.h);
  }
  begin() {
    this.target.viewport.set(0, 0, this.w, this.h);
    this.target.scissorTest = false;
    this.r.setRenderTarget(this.target);
  }
  end() {
    this.r.setRenderTarget(null);
    this.r.render(this.scene, this.cam);
  }
}
