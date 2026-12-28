// Nothing on the screen may cover anything else, on any size: node scripts/layout.mjs [picture-folder]
// Everything that can appear while driving is switched on at once, which is worse than any real moment.
import { chromium, devices } from 'playwright-core';
import { createServer } from 'vite';
const SIZES = [
  ['phone sideways, small', 667, 375], ['phone sideways, browser bar', 750, 342], ['phone sideways', 844, 390], ['wide phone sideways', 915, 412],
  ['phone upright, short', 360, 640], ['phone upright, small', 375, 667], ['phone upright, browser bar', 390, 664], ['phone upright', 390, 844], ['big phone upright', 430, 932],
  ['unfolded', 890, 626], ['unfolded, browser bar', 890, 560], ['unfolded upright', 626, 890], ['tablet', 1180, 820], ['tablet upright', 820, 1180],
];
const out = process.argv[2];
const server = await createServer({ server: { port: 5216 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
const { defaultBrowserType, ...phone } = devices['iPhone 13'];
const page = await (await browser.newContext(phone)).newPage();
await page.goto(server.resolvedUrls.local[0] + '?scene=road&seed=7');
await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 40000 });
await page.waitForSelector('#touch:not([hidden])');
await page.evaluate(() => { const g = window.__GAME__.game; g.frame = () => {}; g.bot = null; document.getElementById('hud').classList.remove('under-way'); });
await page.waitForTimeout(700); // the sign slides back in
let bad = 0;
for (const [name, width, height] of SIZES) {
  await page.setViewportSize({ width, height });
  await page.waitForTimeout(120);
  const hits = await page.evaluate(() => {
    const $ = (id) => document.getElementById(id);
    window.__GAME__.game.resize?.();
    for (const id of ['chase', 'tumble', 'rain', 'rescue']) $(id).hidden = false;
    $('chase').textContent = '3 running behind you. Slow down!';
    $('tumbleName').textContent = 'Karla y el bebé';
    $('tumbleWhy').textContent = 'are checking the road surface';
    $('rain').textContent = '¡Aguacero!';
    document.querySelector('#surface span').textContent = 'Off the road!';
    $('toast').classList.add('on');
    $('toast').textContent = 'Below 6. Slow down and let them climb back in';
    window.__GAME__.game.ui._clear?.();
    const hits = [];
    const cap = document.querySelector('#tumble p');
    if (cap.scrollHeight > cap.clientHeight + 1) hits.push('the words under the replay do not fit');
    const all = ['.count', '.hud-top', '.dial', '#surface', '#rain', '#chase', '#tumble', '#toast', '#wheel', '.lever', '.stop', '.gas', '#rescue', '[data-key=pause]'].map((s) => [s, document.querySelector(s).getBoundingClientRect()]);
    const cramped = innerHeight < 600 || (innerWidth < innerHeight && innerWidth < 900); // there the message waits for the replay
    all.forEach(([a, p], i) => {
      if (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1) hits.push(`${a} runs off the screen`);
      for (const [b, q] of all.slice(i + 1)) {
        const w = Math.min(p.right, q.right) - Math.max(p.left, q.left);
        const h = Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top);
        if (cramped && a === '#tumble' && b === '#toast') continue;
        if (w > 5 && h > 5) hits.push(`${a} and ${b} by ${Math.round(w)}x${Math.round(h)}`);
      }
    });
    return hits;
  });
  if (hits.length) bad++;
  console.log(hits.length ? 'FAIL' : 'PASS', `${name} ${width}x${height}`, hits.join('; '));
  if (out) await page.screenshot({ path: `${out}/lay-${width}x${height}.png` });
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
