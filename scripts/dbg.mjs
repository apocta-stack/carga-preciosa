import { Round } from '../src/Round.js';
const r = new Round({ seed: 7, direction: 'up', weather: 0 });
r.safeS = 122; r.recover();
const b = r.truck.body;
for (let i = 0; i < 14; i++) {
  r.step(1 / 120, { steer: 0, throttle: 0, handbrake: false });
  const c = r.world.contacts.filter((c) => c.bi === b || c.bj === b).map((c) => { const o = c.bi === b ? c.bj : c.bi; const it = r.obstacles.items.find((q) => q.body === o); return `${it ? it.kind : r.props.some((p) => p.body === o) ? 'prop' : r.passengers.list.some((p) => p.body === o) ? 'rider' : 'other'} g${o.collisionFilterGroup} m${o.mass}`; });
  console.log(i, 'vy', b.velocity.y.toFixed(2), 'susp', r.truck.wheels.map((w) => (w.compression ?? w.len ?? w.x ?? 0).toFixed?.(2)).join(' '), [...new Set(c)].join('; '));
}
console.log(Object.keys(r.truck.wheels[0]));
