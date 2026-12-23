import * as CANNON from 'cannon-es';
import { CONFIG, SURF, GROUP } from './config.js';
import { Rng, clamp, lerp, smooth, noise2, fbm, setFilter } from './util.js';

const SHOULDER = CONFIG.road.SHOULDER;

/**
 * Builds one mountain and one road. Arc length `s` always runs Marcala (s = 0, bottom) to Cabañas
 * (s = length, top); driving downhill just travels s backwards, so the towns can never swap places.
 *
 * Map axes: +z is up the mountain, +y is up. "lat" is metres to the right of the uphill direction.
 */
const E = 1; // terrain grid spacing, metres
const MARGIN = 46;

function blur(arr, win) {
  const n = arr.length;
  const out = new Float32Array(n);
  let acc = 0;
  const pre = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) {
    acc += arr[i];
    pre[i + 1] = acc;
  }
  for (let i = 0; i < n; i++) {
    const a = Math.max(0, i - win);
    const b = Math.min(n, i + win + 1);
    out[i] = (pre[b] - pre[a]) / (b - a);
  }
  return out;
}

export class RoadGenerator {
  constructor(seed = 1, options = {}) {
    this.seed = seed >>> 0;
    this.options = options;
    let ok = false;
    for (let attempt = 0; attempt < 120 && !ok; attempt++) {
      this.rng = new Rng(this.seed + attempt * 7919);
      ok = this._layout();
      this.attempts = attempt + 1;
    }
    if (!ok) throw new Error(`No valid road for seed ${this.seed}`);
    this._bridges();
    this._heights();
    this._surfaces();
    this._mudholes();
    this._terrain();
    this._stones();
  }

  /* ---------- 1. centre line ---------- */
  _layout() {
    const R = CONFIG.road;
    const rng = this.rng;
    const heading = [];
    const kind = []; // t town, l leg, h hairpin, c connector
    const pushTurn = (from, to, radius, k) => {
      const len = Math.max(6, Math.round(Math.abs(to - from) * radius));
      for (let i = 0; i < len; i++) {
        heading.push(lerp(from, to, (i + 0.5) / len));
        kind.push(k);
      }
    };
    const town = R.TOWN_RUN;
    for (let i = 0; i < town; i++) {
      heading.push(0);
      kind.push('t');
    }
    this.marcalaGate = town - 4;
    for (let i = 0; i < 10; i++) {
      heading.push(0);
      kind.push('c');
    }

    const nLegs = this.options.legs ?? rng.int(R.LEGS_MIN, R.LEGS_MAX);
    let sgn = rng.sign();
    let cur = 0;
    let x = 0;
    this.legs = [];
    for (let l = 0; l < nLegs; l++) {
      const base = sgn * rng.range(1.36, 1.46); // 78 to 84 degrees off straight-up
      const radius = l === 0 ? rng.range(13, 17) : rng.range(R.HAIRPIN_R_MIN, R.HAIRPIN_R_MAX);
      const before = heading.length;
      pushTurn(cur, base, radius, l === 0 ? 'c' : 'h');
      for (let i = before; i < heading.length; i++) x += Math.sin(heading[i]);
      const goal = sgn * rng.range(R.LEG_X_MIN, R.LEG_X_MAX);
      const len = Math.round(clamp(Math.abs(goal - x) / Math.sin(Math.abs(base)), 44, 125));
      const waves = rng.range(0.8, 1.9);
      const amp = rng.range(0.1, 0.36) * rng.sign();
      const from = heading.length;
      for (let i = 0; i < len; i++) {
        const u = (i + 0.5) / len;
        const h = base + amp * Math.sin(Math.PI * 2 * waves * u) * Math.sin(Math.PI * u);
        heading.push(h);
        kind.push('l');
        x += Math.sin(h);
      }
      this.legs.push({ from, to: heading.length, grade: rng.range(R.GRADE_MIN, R.GRADE_MAX) });
      cur = base;
      sgn = -sgn;
    }
    pushTurn(cur, 0, rng.range(12, 16), 'c');
    for (let i = 0; i < 12; i++) {
      heading.push(0);
      kind.push('c');
    }
    const gate = heading.length + 4;
    for (let i = 0; i < town; i++) {
      heading.push(0);
      kind.push('t');
    }
    this.cabanasGate = gate;

    const n = heading.length;
    const h = blur(blur(heading, 3), 2);
    const px = new Float32Array(n);
    const pz = new Float32Array(n);
    for (let i = 1; i < n; i++) {
      px[i] = px[i - 1] + Math.sin(h[i - 1]);
      pz[i] = pz[i - 1] + Math.cos(h[i - 1]);
    }
    // two pieces of road may never crowd each other
    for (let i = 0; i < n; i += 3) {
      for (let j = i + 42; j < n; j += 3) {
        const dx = px[i] - px[j];
        const dz = pz[i] - pz[j];
        if (dx * dx + dz * dz < 17 * 17) return false;
      }
    }
    this.n = n;
    this.length = n - 1;
    this.px = px;
    this.pz = pz;
    this.heading = h;
    this.kind = kind;
    this.curv = new Float32Array(n);
    for (let i = 1; i < n - 1; i++) this.curv[i] = (h[i + 1] - h[i - 1]) / 2;
    this.curv = blur(this.curv, 2);
    return true;
  }

  /* ---------- 2. bridges, then the height of every metre ---------- */
  _bridges() {
    const rng = this.rng;
    const want = this.options.bridges ?? rng.int(CONFIG.road.BRIDGES_MIN, CONFIG.road.BRIDGES_MAX);
    const cands = [];
    for (const leg of this.legs) {
      for (let s = leg.from + 20; s < leg.to - 20; s += 2) {
        let worst = 0;
        for (let k = -9; k <= 9; k++) worst = Math.max(worst, Math.abs(this.curv[s + k]));
        if (worst > 0.02) continue;
        // the ravine needs room before the next traverse
        let room = 99;
        for (let j = 0; j < this.n; j += 3) {
          if (Math.abs(j - s) < 45) continue;
          room = Math.min(room, Math.hypot(this.px[j] - this.px[s], this.pz[j] - this.pz[s]));
        }
        if (room > 24) cands.push(s);
      }
    }
    this.bridges = [];
    for (const s of rng.shuffle(cands)) {
      if (this.bridges.length >= want) break;
      if (this.bridges.every((b) => Math.abs(b.s - s) > 90)) {
        this.bridges.push({ s, len: rng.range(7.5, 10.5), depth: rng.range(3.4, 4.8) });
      }
    }
    this.bridges.sort((a, b) => a.s - b.s);
  }

  _heights() {
    const n = this.n;
    const rng = this.rng;
    const g = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = this.kind[i];
      g[i] = k === 't' ? 0 : k === 'h' ? CONFIG.road.HAIRPIN_GRADE : 0.06;
    }
    for (const leg of this.legs) {
      const steep = rng.range(0.015, 0.045);
      const at = rng.range(0.25, 0.75);
      for (let i = leg.from; i < leg.to; i++) {
        const u = (i - leg.from) / (leg.to - leg.from);
        g[i] = leg.grade + steep * Math.exp(-(((u - at) / 0.14) ** 2)) + 0.018 * noise2(i * 0.06, 3, this.seed);
      }
    }
    for (const b of this.bridges) {
      for (let k = -14; k <= 14; k++) g[b.s + k] = lerp(0.03, g[b.s + k], smooth(8, 14, Math.abs(k)));
    }
    const gs = blur(blur(g, 6), 4);
    this.grade = gs;
    this.py = new Float32Array(n);
    for (let i = 1; i < n; i++) this.py[i] = this.py[i - 1] + Math.max(0, gs[i - 1]);
    this.climb = this.py[n - 1];
    // straight decks
    for (const b of this.bridges) {
      const a = Math.floor(b.s - 8);
      const z = Math.ceil(b.s + 8);
      const ya = this.py[a];
      const yb = this.py[z];
      for (let i = a; i <= z; i++) this.py[i] = lerp(ya, yb, (i - a) / (z - a));
      b.y = this.py[b.s];
    }

    const R = CONFIG.road;
    const w = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = this.kind[i];
      const base = lerp(R.HALF_WIDTH_MIN, R.HALF_WIDTH_MAX, 0.5 + 0.5 * noise2(i * 0.035, 9, this.seed));
      w[i] = k === 't' ? 5 : k === 'h' ? 4.5 : base;
    }
    this.hw = blur(blur(w, 5), 3);
    for (const b of this.bridges) {
      for (let k = -16; k <= 16; k++) {
        const t = smooth(b.len / 2, 15, Math.abs(k));
        this.hw[b.s + k] = lerp(2.5, this.hw[b.s + k], t);
      }
    }
  }

  /* ---------- 3. what the road is made of ---------- */
  _surfaces() {
    const n = this.n;
    const rng = this.rng;
    this.surf = new Uint8Array(n).fill(SURF.dirt);
    let i = CONFIG.road.TOWN_RUN + 6;
    let prev = SURF.dirt;
    const end = n - CONFIG.road.TOWN_RUN - 6;
    this.runs = [];
    let first = true;
    while (i < end) {
      const len = rng.int(22, 46);
      let t = SURF.dirt;
      if (!first) {
        do {
          const r = rng.next();
          t = r < 0.36 ? SURF.dirt : r < 0.62 ? SURF.mud : r < 0.86 ? SURF.rock : SURF.wetrock;
        } while (t === prev);
      }
      first = false;
      const to = Math.min(end, i + (t === SURF.mud ? Math.round(len * CONFIG.road.MUD_LENGTH) : len));
      this.surf.fill(t, i, to);
      this.runs.push({ from: i, to, type: t });
      prev = t;
      i = to;
    }
    for (let k = 0; k < n; k++) if (this.kind[k] === 't') this.surf[k] = SURF.packed;
    // streams keep the rock around bridges wet
    for (const b of this.bridges) {
      for (let k = -14; k <= 14; k++) if (Math.abs(k) > b.len / 2) this.surf[b.s + k] = SURF.wetrock;
    }
  }

  _mudholes() {
    const rng = this.rng;
    const [a, b] = CONFIG.events.MUDHOLES;
    const want = rng.int(a, b);
    this.mudholes = [];
    for (let tries = 0; tries < 80 && this.mudholes.length < want; tries++) {
      const s = rng.int(CONFIG.road.TOWN_RUN + 30, this.n - CONFIG.road.TOWN_RUN - 30);
      if (this.kind[s] !== 'l') continue;
      if (this.bridges.some((br) => Math.abs(br.s - s) < 22)) continue;
      if (this.mudholes.some((m) => Math.abs(m.s - s) < 34)) continue;
      const lat = rng.range(-0.45, 0.45) * this.hw[s];
      const p = this.pointAt(s, lat);
      this.mudholes.push({ s, lat, r: rng.range(1.5, 2.3), depth: rng.range(0.14, 0.24), x: p.x, z: p.z });
    }
  }

  /* ---------- 4. the mountain itself ---------- */
  _terrain() {
    const { n, px, pz, py, seed } = this;
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (let i = 0; i < n; i++) {
      x0 = Math.min(x0, px[i]);
      x1 = Math.max(x1, px[i]);
      z0 = Math.min(z0, pz[i]);
      z1 = Math.max(z1, pz[i]);
    }
    x0 = Math.floor(x0 - MARGIN);
    x1 = Math.ceil(x1 + MARGIN);
    z0 = Math.floor(z0 - MARGIN);
    z1 = Math.ceil(z1 + MARGIN);
    this.bounds = { x0, x1, z0, z1 };
    const nx = Math.round((x1 - x0) / E) + 1;
    const nz = Math.round((z1 - z0) / E) + 1;
    this.nx = nx;
    this.nz = nz;

    // average climb of the mountain face as a function of z
    const bins = 40;
    const sum = new Float64Array(bins);
    const cnt = new Float64Array(bins);
    const zr0 = pz[0];
    const zr1 = pz[n - 1];
    for (let i = 0; i < n; i++) {
      const b = clamp(Math.floor(((pz[i] - zr0) / (zr1 - zr0)) * bins), 0, bins - 1);
      sum[b] += py[i];
      cnt[b]++;
    }
    let tr = new Float32Array(bins);
    let last = 0;
    for (let b = 0; b < bins; b++) {
      if (cnt[b]) last = sum[b] / cnt[b];
      tr[b] = last;
    }
    tr = blur(tr, 2);
    this.trend = (z) => {
      const u = ((z - zr0) / (zr1 - zr0)) * bins - 0.5;
      if (u <= 0) return tr[0] + (z - zr0) * 0.05;
      if (u >= bins - 1) return tr[bins - 1] + Math.max(0, z - zr1) * 0.16;
      const i = Math.floor(u);
      return lerp(tr[i], tr[i + 1], u - i);
    };

    const step = 3;
    const m = Math.floor((n - 1) / step) + 1;
    const sx = new Float32Array(m);
    const sz = new Float32Array(m);
    const sr = new Float32Array(m);
    for (let k = 0; k < m; k++) {
      const i = Math.min(n - 1, k * step);
      sx[k] = px[i];
      sz[k] = pz[i];
      sr[k] = py[i] - this.trend(pz[i]);
    }

    // The blend between traverses is smooth, so it is solved on a 4 m grid and interpolated.
    const C = 4;
    const cnx = Math.ceil((x1 - x0) / C) + 2;
    const cnz = Math.ceil((z1 - z0) / C) + 2;
    const cr = new Float32Array(cnx * cnz);
    const ck = new Int16Array(cnx * cnz);
    for (let j = 0; j < cnz; j++) {
      for (let i = 0; i < cnx; i++) {
        const x = x0 + i * C;
        const z = z0 + j * C;
        let ws = 0;
        let hs = 0;
        let best = 1e9;
        let bk = 0;
        for (let k = 0; k < m; k++) {
          const dx = x - sx[k];
          const dz = z - sz[k];
          const d2 = dx * dx + dz * dz + 0.5;
          const w = 1 / (d2 * d2);
          ws += w;
          hs += w * sr[k];
          if (d2 < best) {
            best = d2;
            bk = k;
          }
        }
        cr[j * cnx + i] = hs / ws;
        ck[j * cnx + i] = bk;
      }
    }
    const coarse = (x, z) => {
      const fx = (x - x0) / C;
      const fz = (z - z0) / C;
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      const u = fx - i;
      const v = fz - j;
      const id = j * cnx + i;
      const val = lerp(lerp(cr[id], cr[id + 1], u), lerp(cr[id + cnx], cr[id + cnx + 1], u), v);
      let best = 1e9;
      let bk = 0;
      for (const q of [id, id + 1, id + cnx, id + cnx + 1]) {
        const k = ck[q];
        const d = (x - sx[k]) ** 2 + (z - sz[k]) ** 2;
        if (d < best) {
          best = d;
          bk = k;
        }
      }
      return [val, bk];
    };

    const H = (this.H = new Float32Array(nx * nz));
    const near = (this.near = new Int16Array(nx * nz));
    const dist = (this.dist = new Float32Array(nx * nz));
    for (let iz = 0; iz < nz; iz++) {
      const z = z0 + iz * E;
      const tz = this.trend(z);
      for (let ix = 0; ix < nx; ix++) {
        const x = x0 + ix * E;
        const [hill0, bk] = coarse(x, z);
        const pr = this._projectFrom(x, z, Math.min(n - 1, bk * step), 7);
        const id = iz * nx + ix;
        const d = Math.abs(pr.lat);
        near[id] = Math.round(pr.s);
        dist[id] = pr.over > 0.5 ? Math.hypot(d, pr.over) : d;
        const hw = this.hw[near[id]];
        const far = smooth(hw + 2, 34, dist[id]);
        let hill = tz + hill0;
        hill += fbm(x * 0.055, z * 0.055, seed, 3) * 4.2 * far;
        hill += fbm(x * 0.017, z * 0.017, seed + 5, 2) * 26 * smooth(26, 70, dist[id]);
        const roadY = this._roadY(pr.s, pr.lat);
        // a graded dirt road leaves a ridge of loose earth along each edge; past it the hill falls away
        H[id] = lerp(roadY, hill, smooth(hw + SHOULDER, hw + SHOULDER + 6.5, dist[id]));
        const e = Math.abs(dist[id] - (hw + 1.15)) / 1.05;
        if (e < 1) H[id] += CONFIG.road.BERM_HEIGHT * (1 - e * e) * this._bermAt(pr.s);
      }
    }

    // ravines under the bridges
    for (const b of this.bridges) {
      const hx = Math.sin(this.heading[b.s]);
      const hz = Math.cos(this.heading[b.s]);
      const cx = px[b.s];
      const cz = pz[b.s];
      const rad = 22;
      for (let iz = Math.floor(cz - rad - z0); iz <= cz + rad - z0; iz++) {
        for (let ix = Math.floor(cx - rad - x0); ix <= cx + rad - x0; ix++) {
          if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
          const dx = x0 + ix * E - cx;
          const dz = z0 + iz * E - cz;
          const along = dx * hx + dz * hz + 0.8 * Math.sin((dx * hz - dz * hx) * 0.25);
          const across = dx * hz - dz * hx;
          const f = 1 - smooth(b.len / 2 - 2.1, b.len / 2 + 0.1, Math.abs(along));
          const f2 = 1 - smooth(10, 20, Math.abs(across));
          const id = iz * nx + ix;
          const bottom = Math.min(H[id], b.y - b.depth);
          H[id] = lerp(H[id], bottom, f * f2);
        }
      }
    }
    for (const mh of this.mudholes) {
      for (let iz = Math.floor(mh.z - 4 - z0); iz <= mh.z + 4 - z0; iz++) {
        for (let ix = Math.floor(mh.x - 4 - x0); ix <= mh.x + 4 - x0; ix++) {
          if (ix < 0 || iz < 0 || ix >= nx || iz >= nz) continue;
          const d = Math.hypot(x0 + ix * E - mh.x, z0 + iz * E - mh.z);
          H[iz * nx + ix] -= mh.depth * (1 - smooth(mh.r * 0.5, mh.r * 1.15, d));
        }
      }
    }
  }

  // height of the driving surface at (s, lat), including washboard and rut undulation
  /** 0 in the towns and at bridge mouths, 1 everywhere else, with the odd washed-out gap. */
  _bermAt(s) {
    const T = CONFIG.road.TOWN_RUN;
    let k = smooth(T, T + 8, s) * (1 - smooth(this.n - T - 8, this.n - T, s));
    for (const b of this.bridges) k = Math.min(k, smooth(b.len / 2 + 1.5, b.len / 2 + 5, Math.abs(s - b.s)));
    return k * clamp(1.15 + 1.1 * noise2(s * 0.06, 3.3, this.seed + 21), 0.35, 1);
  }

  _roadY(s, lat) {
    const i = clamp(Math.floor(s), 0, this.n - 2);
    const y = lerp(this.py[i], this.py[i + 1], clamp(s - i, 0, 1));
    const t = this.surf[i];
    const amp = t === SURF.packed ? 0.03 : t === SURF.rock ? 0.14 : t === SURF.mud ? 0.12 : t === SURF.wetrock ? 0.09 : 0.075;
    let quiet = 1;
    for (const b of this.bridges) quiet = Math.min(quiet, smooth(b.len / 2 + 1, b.len / 2 + 7, Math.abs(s - b.s)));
    return y + quiet * amp * noise2(s * 0.27, lat * 0.45 + 40, this.seed + 77) - quiet * 0.012 * lat * lat * 0.4;
  }

  // embedded stones and branches: the wheels feel them as sharp little domes
  _stones() {
    const rng = this.rng;
    this.stones = [];
    this.stoneMap = new Map();
    for (let s = CONFIG.road.TOWN_RUN + 8; s < this.n - CONFIG.road.TOWN_RUN - 8; s++) {
      if (this.bridges.some((b) => Math.abs(b.s - s) < b.len / 2 + 2.5)) continue;
      const t = this.surf[s];
      const p = t === SURF.rock ? 0.75 : t === SURF.wetrock ? 0.42 : t === SURF.dirt ? 0.12 : 0.05;
      if (!rng.chance(p)) continue;
      const big = rng.chance(t === SURF.rock ? 0.16 : 0.07);
      const lat = rng.range(-0.95, 0.95) * this.hw[s];
      const pt = this.pointAt(s + rng.next() - 0.5, lat);
      const st = {
        x: pt.x,
        z: pt.z,
        r: big ? rng.range(0.32, 0.5) : rng.range(0.16, 0.32),
        h: big ? rng.range(0.13, 0.2) : rng.range(0.05, 0.11),
        rot: rng.range(0, 6),
        wet: t === SURF.wetrock,
      };
      this.addStone(st);
    }
  }
  addStone(st) {
    st.y = this.heightAt(st.x, st.z);
    this.stones.push(st);
    const kx = Math.floor(st.x / 2);
    const kz = Math.floor(st.z / 2);
    const key = kx * 10007 + kz;
    if (!this.stoneMap.has(key)) this.stoneMap.set(key, []);
    this.stoneMap.get(key).push(st);
  }

  /** Extra height a wheel feels at (x, z): stones plus surface texture. */
  bumpAt(x, z, amp) {
    let h = amp * noise2(x * 1.9, z * 1.9, this.seed + 301);
    const kx = Math.floor(x / 2);
    const kz = Math.floor(z / 2);
    let top = 0;
    for (let i = -1; i <= 1; i++) {
      for (let j = -1; j <= 1; j++) {
        const l = this.stoneMap.get((kx + i) * 10007 + kz + j);
        if (!l) continue;
        for (const st of l) {
          const d = Math.hypot(x - st.x, z - st.z) / (st.r + 0.12);
          if (d < 1) top = Math.max(top, st.h * Math.sqrt(1 - d * d));
        }
      }
    }
    return h + top;
  }

  /* ---------- queries ---------- */
  _projectFrom(x, z, i0, win) {
    const { n, px, pz } = this;
    let best = 1e9;
    let bi = i0;
    const a = Math.max(0, i0 - win);
    const b = Math.min(n - 1, i0 + win);
    for (let i = a; i <= b; i++) {
      const d = (x - px[i]) ** 2 + (z - pz[i]) ** 2;
      if (d < best) {
        best = d;
        bi = i;
      }
    }
    const h = this.heading[bi];
    const hx = Math.sin(h);
    const hz = Math.cos(h);
    const dx = x - px[bi];
    const dz = z - pz[bi];
    const along = dx * hx + dz * hz;
    const s = bi + along;
    const sc = clamp(s, 0, n - 1);
    // lat > 0 is to the right when looking up the road
    return { s: sc, lat: dx * -hz + dz * hx, over: Math.abs(s - sc), i: bi };
  }
  project(x, z) {
    const { x0, z0 } = this.bounds;
    const ix = clamp(Math.round((x - x0) / E), 0, this.nx - 1);
    const iz = clamp(Math.round((z - z0) / E), 0, this.nz - 1);
    return this._projectFrom(x, z, this.near[iz * this.nx + ix], 5);
  }

  /** World point at arc length s, lat metres to the right of someone looking up the road. */
  pointAt(s, lat = 0) {
    const i = clamp(Math.floor(s), 0, this.n - 2);
    const f = clamp(s - i, 0, 1);
    const h = lerp(this.heading[i], this.heading[i + 1], f);
    const hx = Math.sin(h);
    const hz = Math.cos(h);
    return {
      x: lerp(this.px[i], this.px[i + 1], f) - hz * lat,
      z: lerp(this.pz[i], this.pz[i + 1], f) + hx * lat,
      y: lerp(this.py[i], this.py[i + 1], f),
      hx,
      hz,
      heading: h,
    };
  }

  heightAt(x, z) {
    const { x0, z0 } = this.bounds;
    const fx = clamp((x - x0) / E, 0, this.nx - 1.001);
    const fz = clamp((z - z0) / E, 0, this.nz - 1.001);
    const ix = Math.floor(fx);
    const iz = Math.floor(fz);
    const u = fx - ix;
    const v = fz - iz;
    const id = iz * this.nx + ix;
    const a = this.H[id];
    const b = this.H[id + 1];
    const c = this.H[id + this.nx];
    const d = this.H[id + this.nx + 1];
    return (a * (1 - u) + b * u) * (1 - v) + (c * (1 - u) + d * u) * v;
  }

  surfaceAt(x, z) {
    const p = this.project(x, z);
    const i = clamp(Math.round(p.s), 0, this.n - 1);
    const onRoad = Math.abs(p.lat) < this.hw[i] + 0.6;
    let type = onRoad ? this.surf[i] : SURF.grass;
    if (onRoad) for (const m of this.mudholes) if ((x - m.x) ** 2 + (z - m.z) ** 2 < m.r * m.r * 1.2) type = SURF.mudhole;
    return { type, s: p.s, lat: p.lat, onRoad, i };
  }

  bridgeAt(s, pad = 0) {
    return this.bridges.find((b) => Math.abs(b.s - s) < b.len / 2 + pad);
  }

  /** The mountain as a cannon-es body. */
  createBody(material) {
    const data = [];
    for (let i = 0; i < this.nx; i++) {
      const col = new Array(this.nz);
      for (let j = 0; j < this.nz; j++) col[j] = this.H[(this.nz - 1 - j) * this.nx + i];
      data.push(col);
    }
    // cannon-es 0.20 raycasts use the column count as the row limit too, so rays miss the far end of
    // a long map. Padding the grid until it is at least square works around that.
    while (data.length < this.nz) data.push(data[this.nx - 1]);
    const shape = new CANNON.Heightfield(data, { elementSize: E });
    const body = new CANNON.Body({ mass: 0, material });
    body.addShape(shape);
    body.position.set(this.bounds.x0, 0, this.bounds.z1);
    body.quaternion.setFromEuler(-Math.PI / 2, 0, 0);
    body.updateAABB();
    setFilter(body, GROUP.GROUND, -1);
    return body;
  }
}
