/* What the player is told and what is remembered, on a clock this script turns by hand (so it is quick and exact).
   Usage: node scripts/states.mjs */
import { chromium } from 'playwright-core';
import { createServer } from 'vite';

const server = await createServer({ server: { port: +(process.env.PORT || 5297), strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', args: ['--enable-unsafe-swiftshader', '--mute-audio'] });
let bad = 0;
const check = (name, ok, extra = '') => {
  if (!ok) bad++;
  console.log(ok ? 'PASS' : 'FAIL', name, extra);
};
const KEY = 'carga-preciosa.v1';
const errs = [];
const open = async (opts, save, pad) => {
  const ctx = await browser.newContext(opts);
  await ctx.addInitScript(([k, v, pad]) => {
    if (v && !localStorage.getItem(k)) localStorage.setItem(k, v);
    if (pad) {
      window.PAD = { connected: true, mapping: 'standard', index: 0, id: 'test pad', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
      navigator.getGamepads = () => [window.PAD];
    }
  }, [KEY, save, pad]);
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errs.push(e.message));
  await page.goto(base + '?seed=7');
  await page.waitForFunction(() => window.__GAME__?.game.mainInfo && !document.getElementById('start').hidden, null, { timeout: 60000 });
  await page.evaluate(() => {
    const g = window.__GAME__.game;
    cancelAnimationFrame(g.raf);
    g.renderer.render = () => {}; // the pictures are checked elsewhere
    g.noAdapt = true;
    let now = performance.now();
    g.last = now;
    window.go = (secs, each) => {
      for (let i = 0; i < Math.round(secs * 60); i++) {
        g.frame((now += 1000 / 60));
        each?.();
      }
    };
    window.drive = async (dir = 'up') => {
      g.start(dir);
      while (g.state !== 'driving') {
        await new Promise((r) => setTimeout(r, 30));
        g.frame((now += 16));
      }
      if (g.round.boarding) go(12);
    };
    window.fall = (n) => {
      const P = g.round.passengers;
      const riding = P.list[0].state;
      P.list.filter((p) => p.state === riding).slice(0, n).forEach((p) => P._fall(p, p.body.velocity.clone()));
    };
  });
  return page;
};
const PHONE = { viewport: { width: 390, height: 664 }, hasTouch: true, isMobile: true };

{
  const page = await open(PHONE);
  const seen = await page.evaluate(async () => {
    await drive();
    const g = __GAME__.game;
    const t = document.getElementById('toast');
    const log = [];
    fall(20);
    let s = 0;
    go(14, () => {
      s += 1 / 60;
      const on = t.classList.contains('on') && !t.classList.contains('wait');
      const text = on ? t.textContent : '';
      if (text !== log.at(-1)?.text) log.push({ s: +s.toFixed(1), text, aboard: g.round.passengers.aboard, running: g.round.passengers.running.length, target: g.round.target });
    });
    return log;
  });
  const first = seen.find((e) => /wait|climb/i.test(e.text));
  check('advice after a fall shows on a phone while it still helps', first && first.s < 4 && first.aboard < first.target, JSON.stringify(seen));
  check('no such advice appears once enough people are back', !seen.some((e) => (/climb/i.test(e.text) && e.aboard >= e.target) || (/wait for/i.test(e.text) && !e.running)), JSON.stringify(seen));

  const pushes = await page.evaluate(() => {
    const g = __GAME__.game;
    let n = 0;
    const real = g.round.recover;
    g.round.recover = function () { n++; return real.call(this); };
    go(3);
    for (let i = 0; i < 3; i++) {
      g.input.queue.push('recover');
      go(0.15);
    }
    return n;
  });
  check('three quick taps on Rescue are one rescue', pushes === 1, String(pushes));

  const q = await page.evaluate(() => {
    const g = __GAME__.game;
    g.noAdapt = false;
    const feed = (n, ms) => { for (let i = 0; i < n; i++) { g.frames.push(typeof ms === 'function' ? ms() : ms); if (g.frames.length > 240) g.frames.shift(); g._adapt(); } };
    const out = {};
    feed(2000, 33.3); // shows 30 pictures a second, whatever the sharpness
    out.capped = g.quality;
    Object.assign(g, { quality: 1, before: 0, enough: 0, climbs: 0, adaptT: 0 });
    feed(2000, () => 12 + 30 * g.quality ** 2); // really too slow
    out.slow = +g.quality.toFixed(2);
    feed(600, 12);
    out.after = +g.quality.toFixed(2);
    g.noAdapt = true;
    return out;
  });
  check('a screen that shows 30 pictures a second stays sharp', q.capped === 1, JSON.stringify(q));
  check('a slow machine gets a lighter picture, and it comes back', q.slow < 1 && q.after > q.slow, JSON.stringify(q));
  await page.context().close();
}
{
  const page = await open({ viewport: { width: 1280, height: 720 } });
  await page.evaluate(async () => {
    await drive();
    __GAME__.game.round._finish(true);
    go(8);
  });
  const up = await page.evaluate(() => __GAME__.game.endShown);
  await page.keyboard.press('Enter');
  const kept = await page.evaluate(() => __GAME__.game.state);
  await page.waitForTimeout(800);
  await page.keyboard.press('Enter');
  const next = await page.evaluate(() => __GAME__.game.state);
  check('Enter pressed too early does not skip the results, a later one plays again', up && kept === 'ended' && next !== 'ended', `${up} ${kept} ${next}`);
  await page.context().close();
}
{
  const page = await open({ viewport: { width: 1280, height: 720 } }, null, true);
  await page.mouse.click(640, 5);
  await page.evaluate(() => drive());
  const ring = await page.evaluate(() => {
    PAD.buttons[9].pressed = true;
    PAD.buttons[9].value = 1;
    go(0.1);
    return [document.activeElement.id, document.activeElement.matches(':focus-visible')];
  });
  check('mouse first, then a controller: the selected button is marked', ring[0] === 'resume' && ring[1], String(ring));
  await page.context().close();
}
for (const junk of ['{"level":{"up":"x"}}', '{"music":"loud"}', '{"stars":{"up":-1,"down":99}}', '{"up":"many","level":7,"stars":null,"print":"no"}', '[1]', 'null', 'oops']) {
  const page = await open({ viewport: { width: 900, height: 600 } }, junk);
  const n = await page.evaluate(async () => {
    await drive();
    go(0.5);
    return [document.querySelector('.count').innerText.replace(/\s+/g, ' '), __GAME__.game.round.target];
  });
  check(`a damaged save still plays: ${junk}`, Number.isFinite(n[1]) && !/NaN|undefined/.test(n[0]), n.join(' | '));
  await page.context().close();
}
{
  const page = await open({ viewport: { width: 900, height: 600 } }, '{"level":{"up":1,"down":2}}');
  const kept = await page.evaluate(async (KEY) => {
    const g = __GAME__.game;
    await drive('up');
    localStorage.setItem(KEY, JSON.stringify({ ...JSON.parse(localStorage.getItem(KEY)), level: { up: 3, down: 0 } })); // another tab
    g.persist();
    const a = JSON.parse(localStorage.getItem(KEY)).level;
    g.round._finish(false);
    return [a, JSON.parse(localStorage.getItem(KEY)).level];
  }, KEY);
  check('two tabs do not undo each other', JSON.stringify(kept) === '[{"up":3,"down":0},{"up":2,"down":0}]', JSON.stringify(kept));
  await page.context().close();
}
check('no errors', !errs.length, errs.slice(0, 3).join(' | '));
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
