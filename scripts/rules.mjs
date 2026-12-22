// Small rules that are easy to break: node scripts/rules.mjs
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5209 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, d); };
const errs = [];
const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
const open = async (q = '') => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + q);
  await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 40000 });
  return page;
};
/** Everybody climbs on first; run that part at once so the pedals can be tested. */
const seated = (p) => p.evaluate(() => {
  const { round } = window.__GAME__.game;
  for (let i = 0; i < 3000 && round.boarding?.active; i++) round.step(1 / 120, { steer: 0, throttle: 0, handbrake: false });
});
const state = (p) => p.evaluate(() => window.__GAME__.game.state);
const go = async (p, id) => { await p.click(id); await p.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 40000 }); };
const finish = (p, n, climbing = 0) => p.evaluate(([n, climbing]) => {
  const { round } = window.__GAME__.game;
  round.target = 5;
  const was = round.passengers.list.map((r) => r.state);
  round.passengers.list.forEach((r, i) => { if (i >= n) r.state = i < n + climbing ? 'climbing' : 'running'; });
  round._finish(true);
  round.passengers.list.forEach((r, i) => (r.state = was[i])); // only the counting is under test
  return round.result;
}, [n, climbing]);

const page = await open('?seed=7');
await page.keyboard.press('Enter');
await page.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 40000 });
check('starting with Enter turns sound on', (await page.evaluate(() => window.__GAME__.game.audio.ctx?.state)) === 'running');
check('the behind-the-menu drive leaves the first tip unused', !(await page.evaluate(() => window.__GAME__.game.ui.taught)));
await seated(page);

await page.keyboard.down('KeyW');
await page.waitForTimeout(2200);
const s0 = await page.evaluate(() => window.__GAME__.game.round.recoveries);
await page.keyboard.press('KeyR');
await page.waitForTimeout(200);
check('R does nothing at speed', (await page.evaluate(() => window.__GAME__.game.round.recoveries)) === s0);
await page.keyboard.down('Meta');
await page.waitForTimeout(100);
check('Cmd lets go of the gas', (await page.evaluate(() => window.__GAME__.game.input.held.size)) === 0);
await page.keyboard.up('Meta');
await page.keyboard.up('KeyW');

await page.evaluate(() => window.dispatchEvent(new Event('blur')));
check('clicking another window pauses', (await state(page)) === 'paused');
await page.click('#resume');

const lost = await finish(page, 3);
check('arriving with too few is not a best', !lost.win && !(await page.evaluate(() => window.__GAME__.game.newBest)));
await page.waitForFunction(() => window.__GAME__.game.endShown, null, { timeout: 8000, polling: 16 });
await page.keyboard.press('Space');
await page.waitForTimeout(400);
check('a late handbrake tap does not skip the results', (await state(page)) === 'ended');
await page.waitForTimeout(700);
await page.keyboard.press('Space');
await page.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 40000 }).catch(() => {});
check('Space then plays again', (await state(page)) === 'driving');
await seated(page);

const climb = await finish(page, 4, 1);
check('climbing in at the gate counts', climb.win && climb.aboard === 5, `${climb.aboard} aboard`);
for (const [w, h] of [[1280, 720], [1440, 900], [1024, 640]]) {
  await page.setViewportSize({ width: w, height: h });
  const low = await page.evaluate(() => {
    const { game } = window.__GAME__;
    const { round } = game;
    const list = round.passengers.list.slice();
    game.ui.end({ ...round.result, win: false, aboard: 0, delivered: 0, saved: 9, recoveries: 2, maxAir: 1.2, stars: [false, false, false], fallen: list.map((p, i) => Object.assign(p, { fallTime: i })) }, round, false);
    const b = [...document.querySelectorAll('.screen:not([hidden]) button')].map((x) => x.getBoundingClientRect().bottom);
    const said = [...document.querySelectorAll('#endFallen li span:last-child')].map((x) => x.textContent);
    return { gap: innerHeight - Math.max(...b), twice: said.length - new Set(said).size, n: b.length };
  });
  check(`worst results card fits ${w} x ${h}`, low.gap >= 4 && !low.twice, `${low.n} buttons, ${Math.round(low.gap)} px to spare`);
  if (h === 720) await page.screenshot({ path: 'shots/card-worst.png' });
}
await page.setViewportSize({ width: 1280, height: 720 });
const twins = await page.evaluate(async () => {
  const { Round } = await import('/src/Round.js');
  let bad = 0;
  for (let s = 1; s <= 25; s++) { const n = new Round({ seed: s, direction: 'up' }).passengers.list.map((p) => p.name); bad += n.length - new Set(n).size; }
  return bad;
});
check('nobody shares a name in 25 truckloads', twins === 0, `${twins} repeats`);
const other = await open('?seed=8');
await page.evaluate(() => { const { game } = window.__GAME__; game.save.up = 9; game.persist(); });
// browsers hand saved data from tab to tab with a short delay
await other.waitForFunction(() => JSON.parse(localStorage['carga-preciosa.v1']).up === 9, null, { timeout: 5000 }).catch(() => {});
await other.evaluate(() => window.__GAME__.game.persist());
check('a second tab cannot erase a best', (await other.evaluate(() => JSON.parse(localStorage['carga-preciosa.v1']).up)) === 9);
await other.evaluate(() => { const g = window.__GAME__.game; g.frames.length = 0; g.last = performance.now() - 5000; });
await other.waitForTimeout(300);
check('one long pause does not lower the picture quality', await other.evaluate(() => Math.max(...window.__GAME__.game.frames) < 250));
check('no errors', !errs.length, errs.slice(0, 2).join(' | '));
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
