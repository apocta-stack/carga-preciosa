import * as THREE from 'three';
import { CONFIG } from './config.js';
import { angDiff, clamp, damp, lerp } from './util.js';

/**
 * High third-person camera. It follows the direction of travel lazily, so turns read as turns,
 * and always frames the whole truck bed.
 */
export class CameraRig {
  constructor(camera) {
    this.camera = camera;
    this.yaw = 0;
    this.trauma = 0;
    this.kick = new THREE.Vector3();
    this.focus = new THREE.Vector3();
    this.pos = new THREE.Vector3();
    this.zoom = 1;
    this.t = 0;
    this.reduced = false;
  }

  attach(round) {
    this.round = round;
    this.trauma = 0;
    const f = round.truck.fwd;
    this.yaw = Math.atan2(-f.x, -f.z);
    const b = round.truck.body.position;
    this.focus.set(b.x, b.y, b.z);
    this.snap = true;
    const add = (v) => (this.trauma = Math.min(1, this.trauma + v));
    round.bus.on('impact', ({ v }) => add(clamp((v - 1.5) * 0.09, 0, 0.6)));
    round.bus.on('land', ({ air }) => add(clamp(air * 0.8, 0.1, 0.6)));
    round.bus.on('fall', () => add(0.16));
    round.bus.on('rockfall', () => add(0.35));
    round.bus.on('thunder', () => add(0.12));
  }

  update(dt, alpha, { orbit = 0, close = 0, low = 0, tall = false } = {}) {
    const r = this.round;
    if (!r) return;
    this.t += dt;
    const K = CONFIG.camera;
    const t = r.truck;
    const b = t.body;
    const px = lerp(b.previousPosition.x, b.position.x, alpha);
    const py = lerp(b.previousPosition.y, b.position.y, alpha);
    const pz = lerp(b.previousPosition.z, b.position.z, alpha);

    // follow the nose, not the slide; when upside down keep the last angle
    if (t.up.y > 0.4) {
      const want = Math.atan2(-t.fwd.x, -t.fwd.z);
      const d = angDiff(want, this.yaw);
      this.yaw += d * (1 - Math.exp(-K.YAW_LAG * (0.75 + Math.min(1, Math.abs(d))) * dt));
    }
    // an upright screen is narrow: look along the road instead of across it
    // and into the bend: in a hairpin the road ahead would leave the picture at the bottom
    let into = 0;
    if (!close && !r.finished && r.onRoad) {
      const q = r.road.pointAt(clamp(r.s + r.dir * K.INTO_AT, 0, r.road.n - 1), 0);
      const off = angDiff(Math.atan2(px - q.x, pz - q.z), this.yaw);
      const most = K.INTO_MAX + (this.camera.aspect < 1 ? K.INTO_TALL.MORE : 0);
      into = clamp(off * (this.camera.aspect < 1 ? K.INTO_TALL.PART : K.INTO), -most, most);
    }
    this.into = this.snap ? into : damp(this.into || 0, into, K.INTO_LAG, dt);
    const yaw = this.yaw + this.into + (this.camera.aspect < 1 ? K.ANGLE_TALL : K.ANGLE) * (1 - close) + orbit;
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const sp = t.absSpeed;
    this.zoom = damp(this.zoom, 1 + clamp(sp / 17, 0, 1) * 0.16 - close * 0.42, 1.6, dt);
    // somebody is running after a slow truck: look back, that is where the comedy is
    const run = !close && sp < 5 && !r.finished ? r.passengers.running.filter((p) => p.run.d > 1.5 && p.run.d < 25).length : 0;
    this.back = this.snap ? 0 : damp(this.back || 0, run ? 1 : 0, run ? 2.6 : 3.2, dt);
    const lead = lerp(K.LOOK_AHEAD, -3.4, this.back) * (1 - close) + clamp(sp * K.SPEED_LEAD, 0, K.SPEED_LEAD_MAX) * (1 - close);
    // the dial and a thumb cover the bottom right: when the road goes there, look that way first
    let peek = 0;
    if (!close && !r.finished) {
      const q = r.road.pointAt(clamp(r.s + r.dir * K.PEEK_AT, 0, r.road.n - 1), 0);
      const right = (q.x - px) * -fz + (q.z - pz) * fx;
      // on a narrow screen only as far as the whole truck stays in the picture
      const c = this.camera;
      const half = Math.tan((c.fov * Math.PI) / 360) * c.aspect * Math.hypot(K.DISTANCE + K.LOOK_AHEAD, K.HEIGHT) * this.zoom;
      peek = clamp((right - 3) * K.PEEK, 0, clamp(half - K.PEEK_KEEP, 0, K.PEEK_MAX));
    }
    this.peek = this.snap ? peek : damp(this.peek || 0, peek, 1.6, dt);
    const k = this.snap ? 1 : 1 - Math.exp(-11 * dt);
    this.focus.x += (px + fx * lead - fz * this.peek - this.focus.x) * k;
    this.focus.z += (pz + fz * lead + fx * this.peek - this.focus.z) * k;
    this.focus.y += (py + 0.6 - this.focus.y) * (this.snap ? 1 : 1 - Math.exp(-7 * dt));

    const wide = 1 + this.back * 0.16;
    const dist = K.DISTANCE * this.zoom * wide;
    const height = K.HEIGHT * this.zoom * wide * (1 - close * 0.3) * (1 - low * 0.72);
    const tx = this.focus.x - fx * (dist + Math.max(lead, 0) * 0.5);
    const tz = this.focus.z - fz * (dist + Math.max(lead, 0) * 0.5);
    let ty = this.focus.y + height;
    // stay above the hillside, at the camera and all the way to the truck
    const road = r.road;
    ty = Math.max(ty, road.heightAt(tx, tz) + 3.4);
    const most = ty + K.CLIMB; // straight above the truck there is nothing left to see
    for (const h of [0.35, 0.65, 0.78, 0.88]) {
      const gx = lerp(tx, px, h);
      const gz = lerp(tz, pz, h);
      const g = road.heightAt(gx, gz) + 0.8;
      // height needed at the camera for the sight line to clear this point
      ty = Math.max(ty, Math.min(most, py + 1 + (g - py - 1) / (1 - h)));
    }
    this.pos.x += (tx - this.pos.x) * (this.snap ? 1 : 1 - Math.exp(-14 * dt));
    this.pos.z += (tz - this.pos.z) * (this.snap ? 1 : 1 - Math.exp(-14 * dt));
    this.pos.y += (ty - this.pos.y) * (this.snap ? 1 : 1 - Math.exp(-5 * dt));
    this.snap = false;

    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    const s = this.trauma * this.trauma * K.SHAKE * (this.reduced ? 0.15 : 1);
    const n = (a) => Math.sin(this.t * a) * 0.6 + Math.sin(this.t * a * 1.73 + 2) * 0.4;
    const cam = this.camera;
    cam.position.set(this.pos.x + n(41) * s, this.pos.y + n(47) * s, this.pos.z + n(37) * s);
    cam.lookAt(this.focus.x + n(33) * s * 0.4, this.focus.y + n(39) * s * 0.4 + low * (tall ? -2.2 : 2.6), this.focus.z);
    cam.rotateZ(n(29) * s * 0.03);
  }
}
