import { Round } from '../src/Round.js';
import { Autopilot } from '../src/Autopilot.js';
import { SURFACE_NAMES } from '../src/config.js';
// what happened just before a lot of riders went at once?
for (const [seed, direction, skill] of JSON.parse(process.argv[2])) {
  const r = new Round({ seed, direction });
  const bot = new Autopilot(r, skill);
  const hist = [], falls = [];
  r.bus.on('impact', (e) => { const it = r.obstacles.items.find((q) => q.body === e.body); const pr = r.props.find((q) => q.body === e.body); if (e.dv > 0.6) hist.push(`   HIT ${it ? it.kind : pr ? 'prop' : 'ground?' + e.group} dv${e.dv.toFixed(1)}`); });
  r.bus.on('fall', (e) => falls.push(r.time));
  console.log(`== ${seed} ${direction} ${skill}`);
  let n = 0, last = -9;
  let ps = -1, pt = 0;
  while (!r.finished && n++ < 200 * 120) {
    if (n % 600 === 0) { if (Math.abs(r.s - ps) < 3) { console.log(" STALLED t" + r.time.toFixed(0) + " needHelp " + r.needHelp + " runners " + r.passengers.running.map((p) => p.run.d.toFixed(1) + "/" + (p.run.climb ?? "-") + "/t" + p.run.t.toFixed(0)).join(" ") + " near " + r.obstacles.items.filter((i) => Math.abs(i.s - r.s) < 14).map((i) => i.kind + "@" + i.s.toFixed(0)).join(" ")); console.log(hist.slice(-3).join("\n")); if (++pt > 5) break; } ps = r.s; }
    if (n % 30 === 0) { hist.push(`   t${r.time.toFixed(2)} s${r.s.toFixed(0)} lat${r.lat.toFixed(1)}/${r.road.hw[Math.round(r.s)].toFixed(1)} v${r.truck.speed.toFixed(1)} up${r.truck.up.y.toFixed(2)} roll${r.truck.right.y.toFixed(2)} g${r.truck.grounded} ${SURFACE_NAMES[r.truck.surface]} ${r.road.kind[Math.round(r.s)]} steer${bot.out.steer.toFixed(2)} thr${bot.out.throttle.toFixed(1)} wet${r.weather.wetness.toFixed(1)} aboard${r.passengers.aboard}`); if (hist.length > 60) hist.shift(); }
    r.step(1 / 120, bot.update(1 / 120));
    const recent = falls.filter((t) => r.time - t < 1).length;
    if (recent >= 4 && r.time - last > 6) { last = r.time; console.log(` MASS FALL (${recent} in 1 s) at t${r.time.toFixed(1)}`); console.log(hist.slice(-13).join('\n')); }
  }
  console.log(` end t${r.time.toFixed(0)} aboard ${r.passengers.aboard}`);
}
