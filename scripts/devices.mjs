// Gamepad and phone checks: node scripts/devices.mjs
// One part only: node scripts/devices.mjs pad | landscape | portrait | unfolded | unfolded-tall
// The gamepad is simulated at the browser API; the phone uses real touch events.
import { chromium, devices } from 'playwright-core';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5206 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
const only = process.argv[2];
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
/** Wait in the game's own time: on a slow machine it runs slower than the clock. */
const played = async (p, secs) => { const t = await p.evaluate(() => window.__GAME__.game.round.time); await p.waitForFunction((t) => window.__GAME__.game.round.time > t, t + secs, { timeout: 30000 }).catch(() => {}); };
const driving = async (p) => { await p.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 40000 }); await seated(p); };

/* ---- gamepad ---- */
if (!only || only === 'pad') {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  await ctx.addInitScript(() => {
    const pad = (window.PAD = { connected: true, mapping: 'standard', index: 0, id: 'test pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) });
    navigator.getGamepads = () => [pad];
  });
  const page = await open(ctx, '?seed=7');
  const set = (i, v) => page.evaluate(([i, v]) => Object.assign(window.PAD.buttons[i], { pressed: v > 0.5, value: v }), [i, v]);
  const tap = async (i) => { await set(i, 1); await page.waitForTimeout(150); await set(i, 0); await page.waitForTimeout(150); };
  await set(4, 1); // any button wakes the controller
  await page.waitForFunction(() => window.__GAME__.game.input.padActive, null, { timeout: 5000 });
  await set(4, 0);
  await page.waitForFunction(() => document.activeElement.id, null, { timeout: 3000 }).catch(() => {});
  check('pad: something is always selected', (await page.evaluate(() => document.activeElement.id)) === 'goUp');
  await tap(13);
  check('pad: d-pad moves between the start buttons', (await page.evaluate(() => document.activeElement.id)) === 'goDown', await page.evaluate(() => document.activeElement.id));
  await tap(0);
  await driving(page);
  check('pad: A starts the chosen direction', (await snap(page)).direction === 'down');
  await set(7, 1);
  await played(page, 1.4);
  const a = await snap(page);
  check('pad: right trigger drives', a.speed > 2, a.speed.toFixed(1) + ' m/s');
  await set(7, 0);
  await set(6, 1);
  await played(page, 0.8);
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
  await page.waitForTimeout(100);
  for (let i = 0; i < 6 && !(await page.evaluate(() => document.activeElement.type === 'range')); i++) await tap(13);
  const vol = () => page.evaluate(() => [document.activeElement.id, +document.activeElement.value]);
  const v0 = await vol();
  await tap(14);
  const v1 = await vol();
  check('pad: left turns the music down', v0[0] === 'volMusic' && v1[0] === 'volMusic' && v1[1] < v0[1], `${v0} to ${v1}`);
  await tap(15);
  await tap(1);
  check('pad: B leaves the pause menu', (await snap(page)).state === 'driving');
  const horn = () => page.evaluate(() => { const g = window.__GAME__.game; if (!g.honks) { g.honks = 0; const h = g.audio.horn; g.audio.horn = function (...a) { g.honks++; return h.apply(this, a); }; } return g.honks; });
  await horn();
  await tap(1);
  check('pad: B is the horn while driving', (await horn()) === 1);
  // a second controller that is touched takes over from one lying on the table
  await page.evaluate(() => { const p2 = (window.PAD2 = { ...window.PAD, index: 1, axes: [0, 0], buttons: window.PAD.buttons.map(() => ({ pressed: false, value: 0 })) }); navigator.getGamepads = () => [window.PAD, p2].map((p) => (p.connected ? p : null)); Object.assign(p2.buttons[7], { pressed: true, value: 1 }); });
  await page.waitForTimeout(300);
  check('pad: another controller takes over when touched', await page.evaluate(() => window.__GAME__.game.input.padId === 1 && window.__GAME__.game.input.state.throttle > 0.5));
  await page.evaluate(() => { window.PAD.connected = window.PAD2.connected = false; });
  await page.waitForFunction(() => window.__GAME__.game.state === 'paused', null, { timeout: 5000 }).catch(() => {});
  check('pad: a controller that goes to sleep pauses the drive', (await snap(page)).state === 'paused' && (await page.textContent('#pauseWhy')).includes('controller'));
  await page.evaluate(() => { window.PAD.connected = true; });
  await tap(0);
  check('pad: waking it carries on', (await snap(page)).state === 'driving');
  // pedals or a flight stick whose lever rests at -1 must not steer, or shut the real controller out
  const at = (over) => page.evaluate((over) => { window.PAD.axes = [0, 0]; window.PAD.buttons.forEach((b) => Object.assign(b, { pressed: false, value: 0 })); const sim = { connected: true, mapping: '', index: 3, id: 'sim pedals', axes: [-1, -1], buttons: [{ pressed: false, value: 0 }] }; navigator.getGamepads = () => (over ? [sim, window.PAD] : [sim]); }, over);
  await at(true);
  await set(7, 1);
  await page.waitForTimeout(300);
  const st = () => page.evaluate(() => ({ ...window.__GAME__.game.input.state }));
  const s1 = await st();
  await set(7, 0);
  await at(false);
  await page.waitForTimeout(600);
  const s2 = await st();
  check('pad: sim pedals resting at -1 change nothing', s1.throttle > 0.5 && s1.steer === 0 && s2.steer === 0, JSON.stringify([s1, s2]));
  await page.evaluate(() => { navigator.getGamepads = () => { throw new DOMException('no', 'SecurityError'); }; });
  await page.waitForTimeout(300);
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  check('pad: a page that forbids controllers still runs', await page.evaluate(() => ['paused', 'driving'].includes(window.__GAME__.game.state)));
  if ((await snap(page)).state === 'driving') await page.keyboard.press('Escape');
  await page.waitForSelector('#pause:not([hidden])');
  await page.click('#resume');
  await page.keyboard.down('KeyW');
  await page.keyboard.press('ArrowUp');
  await page.waitForTimeout(100);
  check('keys: two keys for the gas do not cancel each other', await page.evaluate(() => window.__GAME__.game.input.held.size === 1));
  await page.keyboard.up('KeyW');
  await page.keyboard.press('Escape');
  await page.click('#optPrint');
  check('print effect can be switched off', await page.evaluate(() => window.__GAME__.game.print.mat.uniforms.amount.value === 0 && JSON.parse(localStorage['carga-preciosa.v1']).print === false));
  await page.screenshot({ path: 'shots/dev-pause.png' });
  await ctx.close();
}
/* ---- phone, both ways up ---- */
// the unfolded iPhone Duo's size is worked out from its 2670 x 1878 pixels at 3x
const duo = (width, height) => ({ ...devices['iPhone 13'], viewport: { width, height }, screen: { width, height } });
for (const [name, dev] of [['landscape', 'iPhone 13 landscape'], ['portrait', 'iPhone 13'], ['unfolded', duo(890, 626)], ['unfolded-tall', duo(626, 890)]]) {
  if (only && only !== name) continue;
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
  await played(page, 1.2);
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
    document.getElementById('rescue').hidden = false; // normally only there when it is needed
    const v = [...document.querySelectorAll('#touch button')].map((b) => b.getBoundingClientRect());
    return v.filter((r) => r.left < 0 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1 || Math.min(r.width, r.height) < 43).length;
  });
  check(`${name}: every button on screen and at least 43 px`, over === 0, over + ' bad');
  // a palm that joins the thumb on a pedal, and leaves again, changes nothing
  const palm = { x: gas.x + 8, y: gas.y + 14, id: 7 };
  const send = (type, touchPoints) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  await send('touchStart', [gas]);
  await send('touchStart', [gas, palm]);
  await send('touchEnd', [gas]);
  await page.waitForTimeout(80);
  const kept = await page.evaluate(() => window.__GAME__.game.input.touch.has('up'));
  await send('touchEnd', []);
  await page.waitForTimeout(80);
  check(`${name}: a palm on the pedal does not let go of the gas`, kept && !(await page.evaluate(() => window.__GAME__.game.input.touch.has('up'))));
  // the wheel: sliding a little turns a little, the hub is the horn, letting go straightens
  const wh = await page.locator('#wheel').boundingBox();
  const slide = async (type, f) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: wh.x + wh.width * f, y: wh.y + wh.height * 0.5, id: 3 }] }); await page.evaluate(() => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)))); await page.waitForTimeout(60); }; // moves arrive with the next frame
  const turn = () => page.evaluate(() => window.__GAME__.game.input.turn);
  await slide('touchStart', 0.8);
  const far = await turn();
  await slide('touchMove', 0.6);
  const near = await turn();
  await slide('touchMove', 0.2);
  const other = await turn();
  await slide('touchEnd');
  const straight = await page.waitForFunction(() => window.__GAME__.game.input.turn === 0, null, { timeout: 3000 }).then(() => true, () => false);
  check(`${name}: sliding on the wheel steers by how far`, far < -0.99 && near < -0.3 && near > -0.75 && other > 0.9 && straight, [far, near, other].map((n) => n.toFixed(2)).join(' ') + (straight ? '' : ' and stayed turned'));
  await page.evaluate(() => { const g = window.__GAME__.game; g.honks = 0; g.audio.horn = () => g.honks++; });
  const on = (f, id) => ({ x: wh.x + wh.width * f, y: wh.y + wh.height * 0.5, id });
  await send('touchStart', [on(0.2, 11)]);
  await send('touchStart', [on(0.2, 11), on(0.8, 12)]);
  await page.waitForTimeout(80);
  const both = await turn();
  await send('touchEnd', [on(0.2, 11)]); // the list names the finger that leaves
  await page.waitForTimeout(80);
  const second = await turn();
  await send('touchEnd', []);
  check(`${name}: the thumb that stays on the wheel keeps steering`, both < -0.9 && second < -0.9, `${both} ${second}`);
  await slide('touchStart', 0.52);
  const hub = await turn();
  await slide('touchEnd');
  await page.waitForTimeout(200);
  check(`${name}: the middle of the wheel is the horn`, hub === 0 && (await page.evaluate(() => window.__GAME__.game.honks)) === 1);
  // Rescue is only on the screen when it can be used
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [gas] });
  await page.waitForTimeout(1200);
  const moving = (await page.locator('#rescue').isVisible()) ? (await snap(page)).speed : 0;
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.evaluate(() => { const g = window.__GAME__.game; g.input.touch.add('brake'); g.round.truck.body.velocity.setZero(); });
  const shown = await page.waitForFunction(() => { window.__GAME__.game.round.truck.body.velocity.setZero(); return !document.getElementById('rescue').hidden; }, null, { timeout: 15000 }).then(() => true, () => false);
  await page.screenshot({ path: `shots/dev-${name}-rescue.png` });
  check(`${name}: Rescue shows only when standing still`, moving < 2 && shown, `shown while driving ${moving.toFixed(1)} m/s, shown standing ${shown}`);
  await page.evaluate(() => window.__GAME__.game.input.touch.clear());
  // a controller takes the drawn controls away, a finger brings them back
  await page.evaluate(() => window.__GAME__.game.input.use('pad'));
  const drawn = (state) => page.locator('#touch').waitFor({ state, timeout: 5000 }).then(() => true, () => false); // however slowly this machine draws
  const gone = await drawn('hidden');
  await page.touchscreen.tap(wh.x + wh.width / 2, wh.y - 20);
  check(`${name}: a controller hides the drawn controls and a tap brings them back`, gone && (await drawn('visible')));
  await page.keyboard.press('KeyH');
  await page.waitForTimeout(300);
  check(`${name}: a real keyboard brings the key hints`, !(await page.locator('#touch').isVisible()) && !(await page.evaluate(() => document.body.classList.contains('touching'))));
  await page.touchscreen.tap(wh.x + wh.width / 2, wh.y - 20);
  await page.waitForTimeout(400);
  const settings = () => page.evaluate(() => JSON.stringify([...document.querySelectorAll('#pause input')].map((i) => [i.checked, i.value])));
  const set0 = await settings();
  const ps = await at('pause');
  await send('touchStart', [{ ...ps, id: 21 }]);
  await page.waitForTimeout(90);
  await send('touchEnd', []);
  await page.waitForFunction(() => window.__GAME__.game.state === 'paused', null, { timeout: 8000 }).catch(() => {}); // however slowly this machine draws
  await page.waitForTimeout(400);
  const set1 = await settings();
  check(`${name}: tapping Pause presses nothing on the card`, set1 === set0 && (await snap(page)).state === 'paused', set1 === set0 ? '' : `${set0} -> ${set1}`);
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
