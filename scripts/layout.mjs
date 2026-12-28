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
/* ---- the results card: a won, a perfect and a lost drive, with the longest texts ---- */
await page.evaluate(() => {
  const g = window.__GAME__.game;
  for (const id of ['hud', 'touch']) document.getElementById(id).hidden = true;
  const pic = document.createElement('canvas');
  pic.width = 264;
  pic.height = 198;
  const c = pic.getContext('2d');
  c.fillStyle = '#7a4';
  c.fillRect(0, 0, 264, 198);
  window.card = (kind) => {
    const r = g.round;
    r.fell = kind === 'perfect' ? 0 : 3;
    const win = kind !== 'lost';
    const res = { arrived: true, delivered: win ? 10 : 3, aboard: win ? 10 : 3, total: 10, target: 6, win, time: win ? 71 : 99.4, // lost by a hair: tenths
      par: 99, beat: win ? 3 : 0, perfect: kind === 'perfect', stars: win ? [true, true, true] : [false, false, false], saved: 8, fell: r.fell, recoveries: 1, topSpeed: 20, maxAir: 2.2, applause: 1750, chain: 5, fallen: win ? [] : r.passengers.list.slice(0, 7), record: win && kind === 'won' ? { promoted: true, licence: { en: 'Donkey licence' }, old: {}, time: 71 } : null };
    const album = kind === 'perfect' ? [] : [1, 2, 3, 4].map(() => ({ pic, name: 'Karla y el bebé', cause: 'Off the road at 58 km/h', wow: 1 }));
    g.ui.end(res, r, false, false, { road: 3040 }, album);
    document.getElementById('endRoute').textContent = 'El Atajo del Susto, road 1595, down';
    document.getElementById('end').hidden = false;
  };
});
for (const [name, width, height, pad] of [...SIZES, ['computer, small', 1280, 720], ['computer', 1536, 864], ['television', 1920, 1080], ['controller', 1280, 720, true], ['controller, television', 1920, 1080, true]]) {
  await page.setViewportSize({ width, height });
  for (const kind of ['won', 'perfect', 'lost']) {
    await page.evaluate(([k, pad]) => {
      Object.defineProperty(window.__GAME__.game.input, 'padActive', { configurable: true, get: () => !!pad, set() {} });
      document.body.classList.toggle('on-pad', !!pad);
      window.card(k);
    }, [kind, pad]);
    await page.waitForTimeout(500);
    const hits = await page.evaluate(() => {
      const hits = [];
      const card = document.querySelector('#end .card').getBoundingClientRect();
      const words = (el) => { // where the letters are, not the box around them
        const r = document.createRange();
        r.selectNodeContents(el);
        return [...r.getClientRects()];
      };
      const over = (p, q) => Math.min(p.right, q.right) - Math.max(p.left, q.left) > 3 && Math.min(p.bottom, q.bottom) - Math.max(p.top, q.top) > 9; // a leaning stamp has an empty corner, and a line of words some air
      const stamp = document.getElementById('endStamp').getBoundingClientRect();
      for (const id of ['endRoute', 'endTitle', 'endEnglish', 'endOf', 'endStars', 'endTimes', 'endLine', 'endPhotos']) if (words(document.getElementById(id)).some((q) => over(stamp, q))) hits.push(`the stamp is on ${id}`);
      for (const b of document.querySelectorAll('#end .btn')) {
        const q = b.getBoundingClientRect();
        if (q.width && (q.right > card.right - 6 || q.left < card.left + 6)) hits.push(`"${b.textContent}" runs off the card`);
        if (q.width && q.height < 40) hits.push(`"${b.textContent}" is too low for a thumb: ${Math.round(q.height)}`);
      }
      for (const li of document.querySelectorAll('#endTimes li, #endStars li')) if (Math.max(...words(li).map((q) => q.right)) > card.right - 8) hits.push(`"${li.textContent}" runs off the card`);
      const el = document.querySelector('#end .card');
      const last = Math.max(...[...document.querySelectorAll('#end .btn')].map((b) => b.getBoundingClientRect().bottom));
      if (last > innerHeight + 1 && getComputedStyle(el).overflowY === 'visible' && getComputedStyle(document.getElementById('end')).overflowY === 'visible') hits.push('the buttons are below the screen');
      const seen = document.querySelector('#end .row').getBoundingClientRect().top;
      if (document.getElementById('endTimes').getBoundingClientRect().bottom > seen + 4) hits.push('the times are behind the buttons');
      return hits.concat(last > innerHeight + 1 ? [`(scroll ${Math.round(last - innerHeight)})`] : []);
    });
    if (pad && !(await page.evaluate(() => document.body.classList.contains('on-pad')))) hits.push('the controller mode went off again');
    const real = hits.filter((h) => h[0] !== '(');
    if (real.length) bad++;
    console.log(real.length ? 'FAIL' : 'PASS', `results card, ${kind}, ${name} ${width}x${height}`, hits.join('; '));
    if (out) await page.screenshot({ path: `${out}/card-${kind}-${width}x${height}${pad ? '-pad' : ''}.png` });
  }
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
