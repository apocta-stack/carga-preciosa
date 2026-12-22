// A whole drive as a contact sheet: node scripts/sheet.mjs [seed] [up|down] [skill]  ->  shots/sheet-<dir>.png
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';
const [seed = '31', dir = 'up', skill = '0.6'] = process.argv.slice(2);
const server = await createServer({ server: { port: 5213 }, logLevel: 'error' });
await server.listen();
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.on('pageerror', (e) => console.log('ERROR', e.message));
await page.goto(`${server.resolvedUrls.local[0]}?seed=${seed}`);
await page.waitForSelector('#goUp', { state: 'visible' });
await page.waitForTimeout(800);
await page.click(dir === 'up' ? '#goUp' : '#goDown');
await page.waitForFunction(() => window.__GAME__.game.state === 'driving', null, { timeout: 40000 });
await page.evaluate(async (k) => { const { Autopilot } = await import('/src/Autopilot.js'); const g = window.__GAME__.game; g.bot = new Autopilot(g.round, k); }, +skill);
rmSync('shots/sheet', { recursive: true, force: true });
mkdirSync('shots/sheet', { recursive: true });
let i = 0;
for (; i < 40; i++) {
  await page.waitForTimeout(6500);
  await page.screenshot({ path: `shots/sheet/${String(i).padStart(2, '0')}.png` });
  if (await page.evaluate(() => window.__GAME__.game.endShown)) break;
}
console.log(i + 1, 'pictures', JSON.stringify(await page.evaluate(() => { const r = window.__GAME__.game.round.result; return r && { win: r.win, aboard: r.aboard, total: r.total, target: r.target, time: Math.round(r.time), saved: r.saved, stars: r.stars }; })));
await browser.close();
await server.close();
spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', 'shots/sheet/%02d.png', '-vf', `scale=640:-1,tile=4x${Math.ceil((i + 1) / 4)}`, '-frames:v', '1', `shots/sheet-${dir}.png`]);
