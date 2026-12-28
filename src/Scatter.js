import { CONFIG } from './config.js';
import { Rng, fbm, clamp } from './util.js';

/** Decides where every tree, bush, rock, fence and house goes. Pure data, no drawing. */
export function scatter(road) {
  const rng = new Rng(road.seed + 555);
  const { x0, x1, z0, z1 } = road.bounds;
  const out = { pine: [], broad: [], banana: [], coffee: [], bush: [], agave: [], tuft: [], straw: [], pole: [], rock: [], flower: [], fence: [], houses: [], solids: [] };
  const n = road.n;
  const townA = { x: road.px[24], z: road.pz[24] };
  const townB = { x: road.px[n - 25], z: road.pz[n - 25] };
  const inTown = (x, z, r = 40) => Math.hypot(x - townA.x, z - townA.z) < r || Math.hypot(x - townB.x, z - townB.z) < r;
  const info = (x, z) => {
    const p = road.project(x, z);
    const i = clamp(Math.round(p.s), 0, n - 1);
    return { d: Math.hypot(p.lat, p.over) - road.hw[i], s: p.s, lat: p.lat };
  };
  const ravine = (x, z) => road.bridges.some((b) => Math.hypot(x - road.px[b.s], z - road.pz[b.s]) < 11);

  const area = (x1 - x0) * (z1 - z0);
  const tries = Math.round(area / 21);
  for (let i = 0; i < tries; i++) {
    const x = rng.range(x0 + 2, x1 - 2);
    const z = rng.range(z0 + 2, z1 - 2);
    const q = info(x, z);
    if (q.d < 1.6 || ravine(x, z)) continue;
    const t = inTown(x, z);
    const y = road.heightAt(x, z);
    const grove = fbm(x * 0.03, z * 0.03, road.seed + 71, 2);
    const it = { x, y, z, r: rng.range(0, Math.PI * 2), s: rng.range(0.78, 1.3) };
    if (q.d > 3.6 && !t && rng.chance(0.34 + grove * 0.9)) {
      const high = clamp((z - z0) / (z1 - z0), 0, 1);
      const roll = rng.next();
      if (roll < 0.35 + high * 0.55) {
        out.pine.push(it);
        it.keep = [];
        out.solids.push({ x, y: y - 0.3, z, r: 0.2 * it.s, h: 5, tree: it });
      } else if (roll < 0.86) {
        out.broad.push(it);
        it.keep = [];
        out.solids.push({ x, y: y - 0.3, z, r: 0.22 * it.s, h: 3.4, tree: it });
      } else {
        out.banana.push(it);
        it.keep = []; // all leaf and water: it snaps instead of stopping a truck
      }
    } else {
      const roll = rng.next();
      if (roll < 0.2) out.bush.push(it);
      else if (roll < 0.29) out.agave.push(it);
      else if (roll < 0.36) {
        it.s *= 0.9;
        it.verge = q.d < 3; // close enough to the road to be driven into
        out.rock.push(it);
        if (q.d > 2) out.solids.push({ x, y: y + 0.1, z, r: 0.5 * it.s });
      } else if (roll < 0.52) out.flower.push(it);
      else (fbm(x * 0.026, z * 0.026, road.seed + 3, 2) > 0.08 ? out.straw : out.tuft).push(it);
    }
  }

  // long grass in clumps, thickest along the verges the truck actually passes
  for (let k = 0; k < 6500; k++) {
    const i = rng.int(2, n - 3);
    const lat = rng.sign() * (road.hw[i] + 0.5 + rng.next() ** 2.2 * 17);
    const p = road.pointAt(i + rng.next(), lat);
    if (p.x < x0 + 1 || p.x > x1 - 1 || p.z < z0 + 1 || p.z > z1 - 1) continue;
    const q = road.project(p.x, p.z);
    if (Math.abs(q.lat) < road.hw[clamp(Math.round(q.s), 0, n - 1)] + 0.45) continue;
    (fbm(p.x * 0.026, p.z * 0.026, road.seed + 3, 2) > 0.08 ? out.straw : out.tuft).push({ x: p.x, y: road.heightAt(p.x, p.z), z: p.z, r: rng.range(0, 6.3), s: rng.range(0.8, 1.7) });
  }

  // coffee rows on a couple of slopes: this is coffee country
  for (let k = 0; k < 5; k++) {
    const s = rng.int(CONFIG.road.TOWN_RUN + 40, n - CONFIG.road.TOWN_RUN - 40);
    const side = rng.sign();
    const c = road.pointAt(s, side * 15);
    for (let r = -2; r <= 2; r++) {
      for (let a = -7; a <= 7; a++) {
        const x = c.x + c.hx * a * 1.5 - c.hz * r * 2.1;
        const z = c.z + c.hz * a * 1.5 + c.hx * r * 2.1;
        const q = info(x, z);
        if (q.d < 2.6 || ravine(x, z) || inTown(x, z)) continue;
        if (x < x0 + 2 || x > x1 - 2 || z < z0 + 2 || z > z1 - 2) continue;
        out.coffee.push({ x, y: road.heightAt(x, z), z, r: rng.range(0, 6), s: rng.range(0.85, 1.1) });
      }
    }
  }

  // stick-and-wire fences on the outside of some stretches
  for (let k = 0; k < 11; k++) {
    const from = rng.int(CONFIG.road.TOWN_RUN + 12, n - CONFIG.road.TOWN_RUN - 40);
    const side = rng.sign();
    let last = null;
    for (let s = from; s < from + 26; s += 2.6) {
      if (road.bridgeAt(s, 9)) {
        last = null;
        continue;
      }
      const lat = side * (road.hw[Math.round(s)] + 1.35);
      const p = road.pointAt(s, lat);
      const post = { x: p.x, y: road.heightAt(p.x, p.z), z: p.z, prev: last };
      if (info(p.x, p.z).d < 0.9) {
        last = null;
        continue;
      }
      out.fence.push(post);
      last = post;
    }
  }

  // telephone poles: one line, mostly on the outside of the road, giving up at each bridge
  let last = null;
  let side = rng.sign();
  for (let s = CONFIG.road.TOWN_RUN + 4; s < n - CONFIG.road.TOWN_RUN - 4; s += 25) {
    let q = null;
    for (const sd of [side, -side]) {
      const p = road.pointAt(s, sd * (road.hw[s] + CONFIG.road.POLES));
      if (!ravine(p.x, p.z) && info(p.x, p.z).d > 2 && p.x > x0 + 2 && p.x < x1 - 2) {
        q = { x: p.x, y: road.heightAt(p.x, p.z), z: p.z, yaw: p.heading, tx: rng.range(-0.05, 0.05), tz: rng.range(-0.06, 0.06) };
        side = sd;
        break;
      }
    }
    if (!q) continue;
    q.prev = last && Math.hypot(last.x - q.x, last.z - q.z) < 40 ? last : null;
    out.pole.push(q);
    out.solids.push({ x: q.x, y: q.y - 0.3, z: q.z, r: 0.14, h: 6, pole: true });
    last = q;
  }

  // towns: two rows of houses facing the street, a church at the closed end
  const town = (sFrom, sTo, churchS, dirIn, name) => {
    const list = [];
    for (const side of [-1, 1]) {
      let s = sFrom + 4;
      while (s < sTo - 2) {
        const w = rng.range(5.2, 7.6);
        const p = road.pointAt(s + w / 2, side * (5 + 2.2 + 2.6));
        if (s + w > sTo + 1) break;
        list.push({ x: p.x, z: p.z, y: road.heightAt(p.x, p.z), w, d: rng.range(4.6, 6), h: rng.range(2.7, 3.3), yaw: p.heading - side * Math.PI * 0.5, color: rng.next(), roof: rng.next(), side, shop: false });
        s += w + rng.range(0.5, 1.6);
      }
    }
    const c = road.pointAt(churchS, 0);
    const back = dirIn > 0 ? -1 : 1;
    const cx = c.x + c.hx * back * 13;
    const cz = c.z + c.hz * back * 13;
    out.houses.push({ name, list, church: { x: cx, z: cz, y: road.heightAt(cx, cz), yaw: c.heading + (dirIn > 0 ? 0 : Math.PI) } });
    if (list.length > 2) list[1].shop = true;
  };
  town(6, CONFIG.road.TOWN_RUN - 6, 0, 1, 'Marcala');
  town(n - CONFIG.road.TOWN_RUN + 6, n - 6, n - 1, -1, 'Cabañas');
  for (const t of out.houses) {
    for (const h of t.list) out.solids.push({ x: h.x, y: h.y, z: h.z, r: 2.7, h: 3 });
    out.solids.push({ x: t.church.x, y: t.church.y, z: t.church.z, r: 3.6, h: 7 });
    // the arch stands on two solid posts
    const at = Math.round(t.name === 'Marcala' ? road.marcalaGate : road.cabanasGate);
    for (const side of [-1, 1]) {
      const p = road.pointAt(at, side * (road.hw[at] + 0.9));
      out.solids.push({ x: p.x, y: road.heightAt(p.x, p.z), z: p.z, r: 0.38, h: 4.4, what: 'gate' });
    }
    // what each town lives on, stacked where people pass: coffee at the bottom, pine at the top
    const low = t.name === 'Marcala';
    const free = (q, r) => out.solids.every((o) => Math.hypot(o.x - q.x, o.z - q.z) > o.r + r);
    t.goods = [];
    const put = (kind, s, lat, r, solid) => {
      const p = road.pointAt(s, lat);
      const q = { kind, x: p.x, z: p.z, y: road.heightAt(p.x, p.z), yaw: p.heading, seed: rng.next(), side: Math.sign(lat) };
      const steep = Math.max(...[[r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => Math.abs(road.heightAt(p.x + a, p.z + b) - q.y)));
      if (!free(q, r) || steep > 0.5) return false;
      t.goods.push(q);
      if (solid) out.solids.push({ x: q.x, y: q.y, z: q.z, r: solid, h: 1.2, goods: true });
      return true;
    };
    const gate = low ? road.marcalaGate : road.cabanasGate;
    const out_ = low ? 1 : -1; // away from the houses
    for (const side of [-1, 1]) {
      // by the walls
      let n = 0;
      for (let k = 0; k < 9 && n < 2; k++) if (put('small', gate - out_ * rng.range(6, 30), side * rng.range(6.2, 6.6), 0.45, 0.5)) n++;
      // the big one, just outside the arch
      for (let k = 0; k < 14; k++) if (put('big', gate + out_ * rng.range(5, 22), side * (road.hw[Math.round(gate)] + rng.range(3, 5)), 2, 1.5)) break;
    }
  }
  return out;
}
