import * as THREE from 'three';
import { CONFIG } from './config.js';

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
  uAhead: { value: new THREE.Vector3(0, 0, -10) }, // the road in front of it: the window reaches from one to the other
  uCloud: { value: 1 }, // big slow cloud shadows on the land, never on the truck or its people
  uLow: { value: 0 }, // height of the truck: ground far below it sinks into teal haze
  uBeam: { value: new THREE.Vector4(0, 0, 0, 1) }, // headlights: where from (xz), which way (xz)
  uBeamK: { value: 0 },
  uUnder: { value: 0 }, // 1 while the truck is under a bridge: then the planks open a window too
  uHole: { value: 1 }, // how big the window onto the truck is: in the square, everybody should be seen
};
/** Three times of day; a road always keeps its own. */
export const HOURS = {
  noon: { sun: [1.06, 1.01, 0.9], shade: [0.27, 0.34, 0.56], lift: [0.012, 0.03, 0.19], lit: 1 },
  morning: { sun: [1.0, 1.03, 0.98], shade: [0.22, 0.38, 0.55], lift: [0.012, 0.05, 0.16], lit: 1 },
  gold: { sun: [1.12, 0.93, 0.66], shade: [0.34, 0.29, 0.55], lift: [0.04, 0.02, 0.17], lit: 1 },
};
export const RAIN = { sun: [0.66, 0.78, 0.86], shade: [0.2, 0.31, 0.5], lift: [0.01, 0.03, 0.08], lit: 0.75 };
export function setLight(k, hour = 'noon') {
  const DAY = HOURS[hour];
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

/** Shade of the clouds: one soft-cornered shape sliding over the land. */
const CLOUDS = `
float ch(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float cn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ch(i), ch(i + vec2(1, 0)), f.x), mix(ch(i + vec2(0, 1)), ch(i + vec2(1, 1)), f.x), f.y); }
`;
const REAL = `
uniform vec3 uSunC, uShadeC, uLiftC, uTruck, uAhead; uniform float uLit, uTime, uWet, uCloud, uLow, uBeamK, uHole, uUnder; uniform vec4 uBeam; uniform vec2 uBands;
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
 * clouds cloud shadows drift over it
 * bands  the two sun angles where light steps up
 * see    dissolve when standing between the camera and the truck ('under': only while the truck is under a bridge)
 * round  use the normals exactly as modelled on both sides (for leaves made of flat cards)
 * sway   metres the top moves in the wind
 * pars / albedo  extra GLSL; albedo edits diffuseColor.rgb. vW = world position, vO = model position
 */
export function toon({ clouds = false, bands = [0.04, 0.42], see = false, round = false, sway = 0, pars = '', albedo = '', alpha = '', uniforms = {}, noise = false, ...rest } = {}) {
  const mat = new THREE.MeshLambertMaterial(rest);
  const key = JSON.stringify([clouds, see, round, sway, pars, albedo, alpha, noise]);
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
      .replace('#include <lights_lambert_pars_fragment>', `${REAL}\n${clouds ? CLOUDS : ''}\n${noise ? NOISE : ''}\n${pars}`)
      .replace('#include <alphatest_fragment>', `${albedo ? `{ ${albedo} }` : ''}\n#include <alphatest_fragment>`)
      .replace(
        'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;',
        `float lit = clamp(reflectedLight.directDiffuse.r, 0.0, 1.0) * uLit, cloud = 0.0;
        ${
          clouds
            ? `{ vec2 cp = vW.xz * 0.034 + uTime * vec2(0.03, 0.017) + vW.y * 0.03;
          float cl = cn(cp) * 0.72 + cn(cp * 3.1) * 0.2 + cn(cp * 11.0) * 0.08;
          cloud = uCloud * smoothstep(0.66, 0.672, cl); }`
            : ''
        }
        vec3 flatC = diffuseColor.rgb;
        vec3 shadeC = flatC * uShadeC + uLiftC * (0.12 + dot(flatC, vec3(0.3, 0.59, 0.11)));
        vec3 outgoingLight = mix(shadeC, flatC * uSunC, lit) + totalEmissiveRadiance;
        // under a cloud earth stays brown and only the green goes cool: a grey road would read as pavement
        outgoingLight *= mix(vec3(1.0), mix(vec3(0.6, 0.79, 0.84), vec3(0.83, 0.75, 0.68), smoothstep(0.0, 0.12, flatC.r - flatC.g)), cloud);
        // the valley below: five flat steps of haze
        outgoingLight = mix(outgoingLight, vec3(0.28, 0.62, 0.66), 0.75 * floor(clamp((uLow - vW.y - 3.0) / 22.0, 0.0, 1.0) * 5.0) / 5.0);
        if (uBeamK > 0.0) { vec2 d = vW.xz - uBeam.xy; float a = dot(d, uBeam.zw); float s = abs(dot(d, vec2(-uBeam.w, uBeam.z)));
          float k = 0.34 * smoothstep(0.0, 1.0, a) * (1.0 - smoothstep(3.0, 17.0, a)) * (1.0 - smoothstep(0.62, 1.0, s / (0.8 + a * 0.27)));
          outgoingLight = mix(outgoingLight, diffuseColor.rgb * vec3(1.35, 1.28, 1.05), k * uBeamK); }
        ${alpha}`,
      );
    if (round) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(vNormal);');
    if (see) {
      f = f.replace(
        '#include <clipping_planes_fragment>',
        `#include <clipping_planes_fragment>
        {
          vec3 vp = -vViewPosition;
          vec2 wA = uTruck.xy / -uTruck.z, wB = uAhead.xy / -uAhead.z - wA, wP = vp.xy / -vp.z - wA;
          float wT = clamp(dot(wP, wB) / max(dot(wB, wB), 1e-5), 0.0, 1.0);
          if (${see === 'under' ? 'uUnder > 0.01 && ' : ''}vp.z > mix(uTruck.z, uAhead.z, wT) + 1.2) {
            float d = length(wP - wB * wT) * mix(1.0, ${CONFIG.camera.WINDOW_AHEAD.toFixed(2)}, wT);
            float n = fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))));
            float hole = uHole${see === 'under' ? ' * uUnder' : ''};
            if (n >= smoothstep(0.075 * hole, 0.155 * hole, d)) discard;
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
