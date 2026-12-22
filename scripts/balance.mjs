// Drives many roads headless with a careful, a normal and a reckless bot, and prints the numbers.
// usage: node scripts/balance.mjs [seeds=6] [skills=0.95,0.7,0.35] [trace]
import { Round } from '../src/Round.js';
import { Autopilot } from '../src/Autopilot.js';
import { CONFIG, SURFACE_NAMES } from '../src/config.js';

const seeds = +(process.argv[2] ?? 6);
const skills = (process.argv[3] ?? '0.95,0.7,0.35').split(',').map(Number);
const trace = process.argv[4] === 'trace';
const dt = CONFIG.world.FIXED_DT;

for (const skill of skills) {
  let wins = 0;
  let runs = 0;
  let sumA = 0;
  let sumT = 0;
  let sumTime = 0;
  let worst = 0;
  for (let i = 0; i < seeds; i++) {
    for (const direction of ['up', 'down']) {
      const r = new Round({ seed: 100 + i * 37, direction });
      const bot = new Autopilot(r, skill);
      const falls = [];
      r.bus.on('fall', ({ p }) => falls.push(`${p.type}@${Math.round(r.s)}/${SURFACE_NAMES[r.truck.surface]}/${r.truck.absSpeed.toFixed(0)}`));
      let slips = 0;
      let saves = 0;
      r.bus.on('slip', () => slips++);
      r.bus.on('caught', () => saves++);
      const t0 = performance.now();
      let steps = 0;
      let flips = 0;
      r.bus.on('recover', () => flips++);
      while (!r.finished && steps < 240 / dt) {
        r.step(dt, bot.update(dt));
        steps++;
        if (trace && steps % 120 === 0) {
          const b = r.truck.body;
          console.log(`t${(steps * dt).toFixed(0)} s${r.s.toFixed(0)} lat${r.lat.toFixed(1)} v${r.truck.speed.toFixed(1)} up${r.truck.up.y.toFixed(2)} g${r.truck.grounded} ${SURFACE_NAMES[r.truck.surface]} h${(b.position.y - r.road.heightAt(b.position.x, b.position.z)).toFixed(2)} aboard${r.passengers.aboard} minStab${Math.min(...r.passengers.list.map((p) => p.stability)).toFixed(2)} rain${r.weather.rain.toFixed(1)}`);
        }
      }
      const ms = (performance.now() - t0) / steps;
      worst = Math.max(worst, ms);
      runs++;
      const res = r.result ?? { win: false, aboard: r.passengers.aboard, arrived: false };
      if (res.win) wins++;
      sumA += res.aboard;
      sumT += r.total;
      sumTime += steps * dt;
      console.log(`skill ${skill} seed ${r.seed} ${direction.padEnd(4)} ${res.arrived ? 'arrived' : 'NO     '} ${res.aboard}/${r.total} target ${r.target} ${res.win ? 'WIN ' : 'lose'} ${(steps * dt).toFixed(0)}s top ${r.topSpeed.toFixed(1)} slips ${slips} caught ${saves} climbed back ${r.saved} rescues ${flips} ${ms.toFixed(2)}ms/step`);
      if (trace) console.log('   ', falls.join(' '));
    }
  }
  console.log(`== skill ${skill}: wins ${wins}/${runs}, kept ${sumA}/${sumT}, avg ${(sumTime / runs).toFixed(0)}s, slowest ${worst.toFixed(2)}ms/step\n`);
}
