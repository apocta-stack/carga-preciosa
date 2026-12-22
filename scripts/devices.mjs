// Gamepad and phone checks: node scripts/devices.mjs
// The gamepad is simulated at the browser API; the phone uses real touch events.
import { chromium, devices } from 'playwright-core';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5206 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, d); };
const errs = [];
const open = async (ctx, q) => {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errs.push(m.text().slice(0, 200)));
  await page.goto(base + q);
  await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 40000 });
  return page;
};
const snap = (p) => p.evaluate(() => window.__GAME__.snapshot());
/** Everybody climbs on first; run that part at once so the pedals can be tested. */
const seated = (p) => p.evaluate(() => {
  const { round } = window.__GAME__.game;
  for (let i = 0; i < 3000 && round.boarding?.active; i++) round.step(1 / 120, { steer: 0, throttle: 0, handbrake: false });
});
const driving = async (p) => { await p.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 40000 }); await seated(p); };

/* ---- gamepad ---- */
{
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    const pad = (window.PAD = { connected: true, id: 'test pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    navigator.getGamepads = () => [pad];
  });
  const page = await open(ctx, '?seed=7');
  const set = (i, v) => page.evaluate(([i, v]) => Object.assign(window.PAD.buttons[i], { pressed: v > 0.5, value: v }), [i, v]);
  const tap = async (i) => { await set(i, 1); await page.waitForTimeout(150); await set(i, 0); await page.waitForTimeout(150); };
  await tap(13);
  await tap(13);
  check('pad: d-pad moves between the start buttons', (await page.evaluate(() => document.activeElement.id)) === 'goDown', await page.evaluate(() => document.activeElement.id));
  await tap(0);
  await driving(page);
  check('pad: A starts the chosen direction', (await snap(page)).direction === 'down');
  await set(7, 1);
  await page.waitForTimeout(1500);
  const a = await snap(page);
  check('pad: right trigger drives', a.speed > 2, a.speed.toFixed(1) + ' m/s');
  await set(7, 0);
  await set(6, 1);
  await page.waitForTimeout(900);
  const b = await snap(page);
  check('pad: left trigger brakes', b.speed < a.speed - 1, b.speed.toFixed(1) + ' m/s');
  await set(6, 0);
  await tap(9);
  check('pad: Start pauses', (await snap(page)).state === 'paused');
  await tap(0);
  check('pad: A resumes', (await snap(page)).state === 'driving');
  // steering while pausing must not walk the menu to "Start screen"
  await page.evaluate(() => (window.PAD.axes[0] = 1));
  await page.waitForTimeout(150);
  await tap(9);
  check('pad: pausing mid-corner keeps "Keep driving" selected', (await page.evaluate(() => document.activeElement.id)) === 'resume');
  await page.evaluate(() => (window.PAD.axes[0] = 0));
  await page.click('#optPrint');
  check('print effect can be switched off', await page.evaluate(() => window.__GAME__.game.print.mat.uniforms.amount.value === 0 && JSON.parse(localStorage['carga-preciosa.v1']).print === false));
  await page.screenshot({ path: 'shots/dev-pause.png' });
  await ctx.close();
}
/* ---- phone, both ways up ---- */
// the unfolded iPhone Duo's size is worked out from its 2670 x 1878 pixels at 3x
const duo = (width, height) => ({ ...devices['iPhone 13'], viewport: { width, height }, screen: { width, height } });
for (const [name, dev] of [['landscape', 'iPhone 13 landscape'], ['portrait', 'iPhone 13'], ['unfolded', duo(890, 626)], ['unfolded-tall', duo(626, 890)]]) {
  const { defaultBrowserType, ...d } = typeof dev === 'string' ? devices[dev] : dev;
  const ctx = await browser.newContext(d);
  const page = await open(ctx, '?seed=7');
  await page.screenshot({ path: `shots/dev-${name}-start.png` });
  await page.locator('#goUp').tap();
  await driving(page);
  await page.waitForSelector('#touch:not([hidden])');
  const cdp = await ctx.newCDPSession(page);
  const at = async (k) => { const r = await page.locator(`[data-key="${k}"]`).boundingBox(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; };
  const gas = { ...(await at('up')), id: 1 };
  const left = { ...(await at('left')), id: 2 };
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas] });
  await page.waitForTimeout(1300);
  const s0 = await snap(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas, left] });
  await page.waitForTimeout(350);
  const held = await page.evaluate(() => [...window.__GAME__.game.input.touch].sort().join());
  await page.screenshot({ path: `shots/dev-${name}.png` });
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(200);
  check(`${name}: Gas drives`, s0.speed > 1.5, s0.speed.toFixed(1) + ' m/s');
  check(`${name}: two thumbs at once`, held === 'left,up', held);
  check(`${name}: letting go lets go`, (await page.evaluate(() => window.__GAME__.game.input.touch.size)) === 0);
  const over = await page.evaluate(() => {
    const v = [...document.querySelectorAll('#touch button')].map((b) => b.getBoundingClientRect());
    return v.filter((r) => r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || Math.min(r.width, r.height) < 43).length;
  });
  check(`${name}: every button on screen and at least 43 px`, over === 0, over + ' bad');
  await page.locator('[data-key="pause"]').tap();
  await page.waitForTimeout(150);
  check(`${name}: Pause button works`, (await snap(page)).state === 'paused');
  await page.screenshot({ path: `shots/dev-${name}-pause.png` });
  const p2 = await open(ctx, '?scene=falling&seed=7');
  await p2.waitForTimeout(500);
  await p2.screenshot({ path: `shots/dev-${name}-fall.png` });
  const off = await p2.evaluate(() => { const r = document.getElementById('tumble').getBoundingClientRect(); return r.width > 0 && (r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1); });
  check(`${name}: tumble camera is on screen`, !off);
  await ctx.close();
}
check('no errors', !errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
