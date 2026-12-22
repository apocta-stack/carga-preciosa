// Quick look: node scripts/shot.mjs "<query>" out.png [waitMs] [w] [h]
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const jobs = process.argv.slice(2);
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
for (const j of jobs) {
  const [q, out, wait = '900', w = '1280', h = '720'] = j.split('|');
  const page = await browser.newPage({ viewport: { width: +w, height: +h } });
  const seen = new Set();
  page.on('console', (m) => {
    const t = m.text().slice(0, 500);
    if (['error', 'warning'].includes(m.type()) && !seen.has(t)) console.log(q, m.type(), t);
    seen.add(t);
  });
  page.on('pageerror', (e) => console.log(q, 'PAGEERROR', e.stack.slice(0, 600)));
  await page.goto(base + q);
  try {
    await page.waitForFunction(() => window.__GAME__?.game.round && window.__GAME__.game.mainInfo, null, { timeout: 30000 });
    await page.waitForTimeout(+wait);
    const s = await page.evaluate(() => window.__GAME__.snapshot());
    console.log(q, 'fps', (1000 / s.frame.avg).toFixed(0), 'p95', s.frame.p95.toFixed(1), JSON.stringify(s.render), 'build', JSON.stringify(s.buildMs), 'aboard', s.aboard + '/' + s.total, 'v', s.speed.toFixed(1));
  } catch (e) { console.log(q, 'FAILED', e.message.slice(0, 200)); }
  await page.screenshot({ path: out });
  await page.close();
}
await browser.close();
await server.close();
process.exit(0);
