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

const climb = await finish(page, 4, 1);
check('climbing in at the gate counts', climb.win && climb.aboard === 5, `${climb.aboard} aboard`);
const other = await open('?seed=8');
await page.evaluate(() => { const { game } = window.__GAME__; game.save.up = 9; game.persist(); });
await other.evaluate(() => window.__GAME__.game.persist());
check('a second tab cannot erase a best', (await other.evaluate(() => JSON.parse(localStorage['carga-preciosa.v1']).up)) === 9);
await other.evaluate(() => { const g = window.__GAME__.game; g.frames.length = 0; g.last = performance.now() - 5000; });
await other.waitForTimeout(300);
check('one long pause does not lower the picture quality', await other.evaluate(() => Math.max(...window.__GAME__.game.frames) < 250));
check('no errors', !errs.length, errs.slice(0, 2).join(' | '));
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
