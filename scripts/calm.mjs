// People in the back must sway, never tremble: node scripts/calm.mjs   (no browser, exit 1 if it fails)
// Counts how often a shoulder changes direction, by how scared its owner is, with the page freshly opened and
// after it has been open for a while, at 60 and 120 pictures a second. The trembling of v1.0 to v1.4.1 scored 24 to 69.
import { Round } from '../src/Round.js';
import { Autopilot } from '../src/Autopilot.js';
const MOST = 5; // changes of direction per second
let bad = 0;
for (const [open, hz, seed, skill] of [[3, 60, 1200, 0.6], [200, 120, 1101, 0.35]]) {
  const r = new Round({ seed, direction: 'up', weather: 0 });
  const bot = new Autopilot(r, skill);
  const last = new Map();
  const sum = [0, 0, 0].map(() => ({ secs: 0, turns: 0 }));
  let clock = open;
  let acc = 0;
  while (!r.finished && clock < open + 60) {
    clock += 1 / hz;
    acc += 1 / hz;
    while (acc >= 1 / 120) {
      r.step(1 / 120, bot.update(1 / 120));
      acc -= 1 / 120;
    }
    r.render(acc * 120, clock, 1 / hz);
    for (const p of r.passengers.list) {
      if (p.state !== 'riding' || p.type === 'mother') {
        last.delete(p);
        continue;
      }
      const x = p.pose.shL[2];
      const was = last.get(p) || { x, d: 0 };
      const d = Math.sign(x - was.x);
      const b = sum[p.fear < 0.25 ? 0 : p.fear < 0.55 ? 1 : 2];
      b.secs += 1 / hz;
      if (d && was.d && d !== was.d) b.turns++;
      last.set(p, { x, d: d || was.d });
    }
  }
  sum.forEach((b, i) => {
    const v = b.turns / b.secs;
    const ok = b.secs > 1 && v <= MOST;
    if (!ok) bad++;
    console.log(ok ? 'PASS' : 'FAIL', `${['calm', 'nervous', 'scared'][i]} riders, page open ${open} s, ${hz} Hz: ${v.toFixed(1)} a second (at most ${MOST})`);
  });
}
process.exit(bad ? 1 : 0);
