import { clamp, angDiff } from './util.js';

/**
 * A bot that drives with the same three controls the player has. Used by the title screen and by
 * the automated playtests. `skill` 0 = maniac, 1 = grandmother.
 */
export class Autopilot {
  constructor(round, skill = 0.7) {
    this.r = round;
    this.skill = skill;
    this.back = 0;
    this.stuck = 0;
    this.out = { steer: 0, throttle: 0, handbrake: false };
  }

  update(dt) {
    const { truck, road, dir } = this.r;
    const b = truck.body;
    const sp = truck.speed;
    const s = this.r.s;
    const n = road.n;
    // pick a line around anything solid
    let lat = 0;
    let caution = 1;
    for (const it of this.r.obstacles.items) {
      const a = (it.s - s) * dir;
      if (!(a > -4 && a < 24)) continue;
      const hw = road.hw[clamp(Math.round(it.s), 0, n - 1)];
      if (it.kind === 'log') lat = it.tip > 0 ? hw - 1.35 : -(hw - 1.35);
      else if (it.kind === 'donkey' && it.mode === 'stand') {
        lat = it.lat > 0 ? -(hw - 1.1) : hw - 1.1;
        if (a < 14) caution = 0.45;
      } else if (it.kind === 'cart' || it.kind === 'boulder') {
        const l = it.kind === 'cart' ? it.lat : road.project(it.body.position.x, it.body.position.z).lat;
        if (Math.abs(l) < hw + 0.4) lat = l > 0 ? Math.max(-(hw - 1.1), l - 2.3) : Math.min(hw - 1.1, l + 2.3);
        if (a < 12) caution = 0.6;
      }
    }
    const look = clamp(4.5 + Math.abs(sp) * 0.55, 5, 13);
    const ts = clamp(s + dir * look, 0, n - 1);
    const nearBridge = road.bridgeAt(ts, 7) || road.bridgeAt(s, 5);
    if (nearBridge) lat = 0;
    const t = road.pointAt(ts, lat);
    const want = Math.atan2(-(t.x - b.position.x), -(t.z - b.position.z));
    const yaw = Math.atan2(-truck.fwd.x, -truck.fwd.z);
    const err = angDiff(want, yaw);
    let k = 0;
    for (let i = 2; i < 24; i += 2) {
      const c = Math.abs(road.curv[clamp(Math.round(s + dir * i), 0, n - 1)]);
      k = Math.max(k, c * (i < 14 ? 1 : 0.75));
    }
    const latG = 3 + (1 - this.skill) * 5;
    let v = Math.min(8 + (1 - this.skill) * 10, Math.sqrt(latG / Math.max(0.012, k)));
    if (nearBridge) v = Math.min(v, 5 + (1 - this.skill) * 6);
    v *= caution;
    const o = this.out;
    this.stuck = Math.abs(sp) < 0.4 && this.r.started ? this.stuck + dt : 0;
    if (this.stuck > 1.4) {
      this.back = 1.5;
      this.stuck = 0;
    }
    if (this.back > 0) {
      this.back -= dt;
      o.throttle = -1;
      o.steer = clamp(-err * 2, -1, 1);
      o.handbrake = false;
      return o;
    }
    o.steer = clamp(err * 2.3, -1, 1);
    o.throttle = clamp((v - sp) * 0.7, -1, 1);
    if (o.throttle < 0 && o.throttle > -0.12) o.throttle = 0;
    o.handbrake = false;
    return o;
  }
}
