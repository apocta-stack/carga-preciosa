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
    let near = 99;
    const dec = 1.7 + (1 - this.skill) * 3; // how hard this driver is willing to brake
    const allow = (vEnd, dist) => Math.sqrt(vEnd * vEnd + 2 * dec * Math.max(0, dist));
    const slow = 3.6 + (1 - this.skill) * 9;
    let vObs = 99;
    for (const it of this.r.obstacles.items) {
      let is = it.s;
      let il = it.lat;
      if (it.kind === 'boulder') {
        const q = road.project(it.body.position.x, it.body.position.z);
        is = q.s;
        il = q.lat;
      }
      const a = (is - s) * dir;
      if (!(a > -4 && a < 36)) continue;
      const hw = road.hw[clamp(Math.round(is), 0, n - 1)];
      let to = null;
      if (it.kind === 'log') to = it.tip > 0 ? hw - 1.35 : -(hw - 1.35);
      else if (it.kind === 'donkey' && it.mode === 'stand') to = il > 0 ? -(hw - 1.1) : hw - 1.1;
      else if ((it.kind === 'cart' || it.kind === 'boulder') && Math.abs(il) < hw + 0.4) to = il > 0 ? Math.max(-(hw - 1.1), il - 2.3) : Math.min(hw - 1.1, il + 2.3);
      if (to === null) continue;
      vObs = Math.min(vObs, allow(slow, a - 7));
      if (a < near && a < 24) {
        near = a;
        lat = to;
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
    const latG = 2.6 + (1 - this.skill) * 5;
    let v = Math.min(8 + (1 - this.skill) * 10, vObs);
    for (let i = 0; i < 36; i += 2) {
      const q = clamp(Math.round(s + dir * i), 0, n - 1);
      v = Math.min(v, allow(Math.sqrt(latG / Math.max(0.012, Math.abs(road.curv[q]))), i - 3));
      if (road.bridgeAt(q, 3)) v = Math.min(v, allow(4.6 + (1 - this.skill) * 6, i - 2));
    }
    const o = this.out;
    if (this.r.needHelp && this.r.stuckT > 4) this.r.recover();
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
