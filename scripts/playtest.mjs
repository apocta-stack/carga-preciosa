// Plays the game in a real browser with real key presses and mouse clicks: start, drive, pause,
// win, play again, lose, drive back, start screen.   usage: node scripts/playtest.mjs [seed=100] [shots]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const seed = +(process.argv[2] ?? '100').replace('seed=', '');
const server = await createServer({ server: { port: 5198, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
const errors = [];
let stalls = 0; // a fall photo is read back from the graphics card: the browser remarks on it, so it is counted and shown, not failed
page.on('console', (m) => {
  if (/GPU stall due to ReadPixels/.test(m.text())) stalls++;
  else if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 200));
});
page.on('pageerror', (e) => errors.push(e.message));
let bad = 0;
const check = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra === '' ? '' : '   ' + extra}`);
};
const snap = () => page.evaluate(() => window.__GAME__.snapshot());
const shot = (n) => page.screenshot({ path: `shots/play-${n}.png` });
const wait = (ms) => page.waitForTimeout(ms);
/** Everybody climbs on first; run that part at once so the pedals can be tested. */
const seated = (p) => p.evaluate(() => {
  const { round } = window.__GAME__.game;
  for (let i = 0; i < 3000 && round.boarding?.active; i++) round.step(1 / 120, { steer: 0, throttle: 0, handbrake: false });
});
const driving = async () => { await page.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 20000 }); await seated(page); };
const kb = page.keyboard;

/** Turns the frames by hand on a machine without a graphics card; says whether it does. */
async function byHand() {
  // Nobody can steer at 5 pictures a second. Without a graphics card the frames are turned by hand, 30 a second and undrawn.
  // Counted here: right after a new start the game's own figures are still empty.
  const fps = await page.evaluate(() => new Promise((done) => {
    let n = 0;
    const t = performance.now();
    const next = () => (performance.now() - t < 2000 ? (n++, requestAnimationFrame(next)) : done((n * 1000) / (performance.now() - t)));
    requestAnimationFrame(next);
  }));
  const slow = fps < 12;
  if (slow) {
    console.log('      (slow machine: frames turned by hand, picture speed not judged)');
    await page.evaluate(() => {
      const g = window.__GAME__.game;
      cancelAnimationFrame(g.raf);
      const { render } = g.renderer;
      const { noAdapt } = g;
      g.renderer.render = () => {};
      g.noAdapt = true;
      let now = (g.last = performance.now());
      window.turn = () => g.frame((now += 1000 / 30));
      window.letGo = () => {
        g.renderer.render = render;
        g.noAdapt = noAdapt;
        g.run();
      };
    });
  }
  return slow;
}

/** Taps keys the way a person would to follow a line; returns when the end screen shows. */
async function keyboardDrive(skill, limit) {
  const down = new Set();
  const set = async (k, on) => {
    if (on === down.has(k)) return;
    on ? down.add(k) : down.delete(k);
    await (on ? kb.down(k) : kb.up(k));
  };
  const t0 = Date.now();
  // the game's own clock: a machine that draws 4 pictures a second also plays slower
  const clock = () => page.evaluate(() => window.__GAME__.game.time);
  const c0 = await clock();
  const slow = await byHand();
  let worst = 0;
  let log = 0;
  while ((await clock()) - c0 < limit && Date.now() - t0 < limit * 4000) {
    const a = await page.evaluate((sk) => {
      const g = window.__GAME__;
      return { ...g.advice(sk), end: !!g.game.endShown, state: g.game.state, p95: g.game.stats().p95, help: g.game.round.needHelp };
    }, skill);
    if (a.end) break;
    if (!slow) worst = Math.max(worst, a.p95);
    if (process.env.TRACE && Date.now() - log > 1000) {
      log = Date.now();
      const q = await snap();
      console.log(`  s${q.s.toFixed(0)} lat${q.lat.toFixed(1)} v${q.speed.toFixed(1)} up${q.up.toFixed(2)} aboard${q.aboard} want ${a.want.steer.toFixed(2)} have ${a.have.steer.toFixed(2)} surf${q.surface}`);
    }
    if (a.state === 'driving') {
      const d = a.want.steer - a.have.steer;
      await set('KeyA', d > 0.18);
      await set('KeyD', d < -0.18);
      await set('KeyW', a.want.throttle > 0.12);
      await set('KeyS', a.want.throttle < -0.2);
    }
    await (slow ? page.evaluate(() => window.turn()) : wait(33));
  }
  for (const k of down) await kb.up(k);
  if (slow) await page.evaluate(() => window.letGo());
  return { secs: (Date.now() - t0) / 1000, worst };
}

await page.goto(`${base}?seed=${seed}`);
await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 30000 });
await wait(1500);
check('start screen offers both directions', (await page.isVisible('#goUp')) && (await page.isVisible('#goDown')));
check('no sound before the first click', (await snap()).audio === null);
await shot('1-start');

/* ---- controls ---- */
await page.click('#goUp');
await driving();
let a = await snap();
check('click starts the uphill drive', a.direction === 'up' && a.aboard === a.total, `${a.aboard} aboard, need ${a.target}`);
check('6 to 10 passengers', a.total >= 6 && a.total <= 10);
/** Wait in the game's own time: a slow machine falls behind the clock. */
async function played(secs) {
  const t = await page.evaluate(() => window.__GAME__.game.time);
  await page.waitForFunction((t) => window.__GAME__.game.time > t, t + secs, { timeout: 60000 });
}
await kb.down('ArrowUp');
await played(1.6);
let b = await snap();
check('arrow up drives forward', b.speed > 2.5, `${(b.speed * 3.6).toFixed(0)} km/h`);
check('audio is running', b.audio?.state === 'running');
const yaw = (q) => Math.atan2(-q.facing[0], -q.facing[2]);
const turn = (p, q) => Math.atan2(Math.sin(yaw(q) - yaw(p)), Math.cos(yaw(q) - yaw(p)));
await kb.down('KeyA');
await played(0.45);
await kb.up('KeyA');
let c = await snap();
check('A steers left', turn(b, c) > 0.03, turn(b, c).toFixed(2));
await kb.down('KeyD');
await played(0.9);
await kb.up('KeyD');
let d = await snap();
check('D steers right', turn(c, d) < -0.03, turn(c, d).toFixed(2));
await kb.up('ArrowUp');
await kb.down('Space');
const braked = await page.evaluate(() => window.__GAME__.game.time); // game seconds: a slow machine falls behind the clock
await page.waitForFunction((t) => window.__GAME__.game.time > t + 1.5, braked, { timeout: 20000 });
await kb.up('Space');
let e = await snap();
check('space slows the truck', Math.abs(e.speed) < Math.abs(d.speed) * 0.6, `${(d.speed * 3.6).toFixed(0)} to ${(e.speed * 3.6).toFixed(0)} km/h`);
await kb.press('KeyH');
await wait(200);
check('H sounds the horn', ((await snap()).audio.counts.horn || 0) > 0);
await kb.press('KeyM');
await wait(100);
check('M mutes', await page.evaluate(() => window.__GAME__.game.audio.muted));
await kb.press('KeyM');

/* ---- pause, lost focus ---- */
await kb.down('KeyW');
await wait(300);
await kb.press('Escape');
await wait(200);
const p1 = await snap();
await wait(500);
const p2 = await snap();
check('Escape pauses', p1.state === 'paused' && p1.s === p2.s);
await shot('2-pause');
await kb.up('KeyW');
await kb.press('Enter');
await wait(250);
check('Enter on "Keep driving" resumes', (await snap()).state === 'driving');
await kb.down('KeyW');
await wait(150);
await page.evaluate(() => window.dispatchEvent(new Event('blur')));
await wait(400);
check('losing focus lets go of the pedals', (await page.evaluate(() => window.__GAME__.game.input.state.throttle)) === 0);
check('losing focus pauses', (await snap()).state === 'paused');
await kb.up('KeyW');

/* ---- win ---- */
await page.waitForSelector('#quit', { state: 'visible', timeout: 5000 }); // the tests above left the truck in a ditch: start again
await page.click('#quit');
await wait(300);
await page.click('#goUp');
await driving();
let r = await keyboardDrive(0.9, 230);
let w = await snap();
check('keyboard drive reaches Cabañas and wins', !!w.result?.win, `${JSON.stringify(w.result)} need ${w.target}, ${r.secs.toFixed(0)} s, worst p95 frame ${r.worst.toFixed(1)} ms`);
await wait(500);
await shot('3-win');
check('best score saved', w.best.up === w.result?.delivered && w.best.up > 0, `best ${w.best.up}`);
check('after a win "Drive back" has the focus', await page.evaluate(() => document.activeElement?.id === 'swap'));
await kb.press('Enter');
await driving();
const n = await snap();
check('Enter drives back at once, everyone aboard', n.direction === 'down' && n.aboard === n.total && n.progress < 0.05, n.direction);

/* ---- lose: full throttle, no respect ---- */
await page.evaluate(() => (window.__GAME__.game.fixedSeed = null));
await kb.down('KeyW');
let lost = null;
const t0 = Date.now();
const clock = () => page.evaluate(() => window.__GAME__.game.time);
const c0 = await clock();
let k = 0;
const slowly = await byHand();
while ((await clock()) - c0 < 300 && Date.now() - t0 < 600000) {
  const key = k++ % 2 ? 'KeyA' : 'KeyD';
  await kb.down(key);
  await (slowly ? page.evaluate(() => { for (let i = 0; i < 20; i++) window.turn(); }) : wait(650));
  await kb.up(key);
  const q = await snap();
  if (k === 6) await shot('4-chaos');
  if (q.needHelp) await kb.press('KeyR'); // a maniac still reads the prompt
  if (process.env.TRACE && k % 8 === 0) console.log(`  maniac ${((Date.now() - t0) / 1000).toFixed(0)}s s${q.s?.toFixed?.(0)} v${q.speed.toFixed(1)} aboard${q.aboard} running${q.running} help${q.needHelp}`);
  if (q.endShown) {
    lost = q;
    break;
  }
}
await kb.up('KeyW');
if (slowly) await page.evaluate(() => window.letGo());
check('driving like a maniac loses the run', !!lost && !lost.result.win, lost ? `${lost.aboard} of ${lost.total} aboard after ${((Date.now() - t0) / 1000).toFixed(0)} s` : 'never ended');
await wait(400);
await shot('5-lose');
check('after losing, the same road has the focus', await page.evaluate(() => document.activeElement?.id === 'again'));
await page.click('#swap');
await driving();
const dn = await snap();
check('after losing, "New road" keeps the direction', dn.direction === 'down' && dn.aboard === dn.total);
check('sounds were made on the way', dn.audio.counts.thud > 0 && dn.audio.counts['yelp-fall'] > 0, JSON.stringify(dn.audio.counts));
await kb.press('Escape');
await wait(150);
await page.click('#quit');
await wait(600);
check('start screen shows the best score', (await page.textContent('#bestUp')).includes(String(w.best.up)), await page.textContent('#bestUp'));
await page.reload();
await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 30000 });
check('best score survives a reload', (await page.textContent('#bestUp')).includes(String(w.best.up)));
check('no errors or warnings in the console', !errors.length, errors.slice(0, 4).join(' | '));

if (stalls) console.log(`      (${stalls} remarks from the browser about reading pictures back: look for a hitch at a fall on a real screen)`);
await browser.close();
await server.close();
console.log(bad ? `\n${bad} playtest checks FAILED` : '\nAll playtest checks passed');
process.exit(bad ? 1 : 0);
