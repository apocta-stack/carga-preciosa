// The deterministic checklist. `npm run verify` (about 3 minutes) or `npm run verify -- --full` (adds the long drives).
// Exit code 0 = everything passed.
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { createServer, preview } from 'vite';
const full = process.argv.includes('--full');
mkdirSync('shots', { recursive: true });
let bad = 0;
const check = (n, ok, d = '') => { if (!ok) bad++; console.log(ok ? 'PASS ' : 'FAIL ', n, d); };
const run = (name, cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 900000 });
  const lines = (r.stdout + r.stderr).split('\n');
  check(name, r.status === 0, lines.filter((l) => /FAIL/.test(l)).slice(0, 5).join(' | ') || `${lines.filter((l) => /PASS/.test(l)).length || 'all'} ok`);
};

run('physics and rules (no browser)', 'node', ['scripts/physics.mjs']);
run('riders sway, never tremble', 'node', ['scripts/calm.mjs']);
run('production build', 'npx', ['vite', 'build']);

/* ---- every scene: loads clean, runs smooth, road is earth ---- */
const server = await createServer({ server: { port: 5207 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
const open = async (url) => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.errs = [];
  page.on('pageerror', (e) => page.errs.push(e.message));
  // "GPU stall due to ReadPixels": our own screenshots, and the game's fall photos (playtest.mjs counts those)
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && !/GPU stall due to ReadPixels/.test(m.text()) && page.errs.push(m.text().slice(0, 160)));
  await page.goto(url);
  return page;
};
for (const scene of ['town', 'town&dir=down', 'road', 'hairpin', 'bridge', 'storm', 'falling', 'chase', 'flipped', 'arrive', 'cast', 'boarding', 'meet&what=nun', 'meet&what=cows', 'meet&what=bananas']) {
  const page = await open(`${base}?scene=${scene}`);
  await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 60000 });
  await page.waitForTimeout(1500);
  const f = await page.evaluate(async () => {
    const t = [];
    let last = performance.now();
    await new Promise((done) => {
      const tick = (now) => { t.push(now - last); last = now; t.length < 91 ? requestAnimationFrame(tick) : done(); };
      requestAnimationFrame(tick);
    });
    t.shift();
    t.sort((a, b) => a - b);
    return { avg: t.reduce((a, b) => a + b) / t.length, p95: t[Math.floor(t.length * 0.95)], p99: t[Math.floor(t.length * 0.99)] };
  });
  // where is the road on screen, and what colour is it there?
  const pts = await page.evaluate(() => {
    const { game } = window.__GAME__;
    game.frozen = true;
    const { road } = game.round;
    const s0 = game.round.s;
    const out = [];
    for (let ds = -8; ds <= 24; ds += 1.5) for (const k of [-0.6, -0.3, 0, 0.3, 0.6]) {
      const s = Math.max(1, Math.min(road.n - 2, s0 + ds * game.round.dir));
      if (road.bridgeAt(s, 4)) continue;
      const p = road.pointAt(s, k * road.hw[Math.round(s)]);
      const v = game.camera.position.clone().set(p.x, p.y, p.z).project(game.camera);
      if (Math.abs(v.x) < 0.95 && Math.abs(v.y) < 0.95 && v.z < 1) out.push([Math.round((v.x * 0.5 + 0.5) * 1280), Math.round((0.5 - v.y * 0.5) * 720)]);
    }
    for (const id of ['hud', 'bubbles', 'toast']) document.getElementById(id).style.visibility = 'hidden';
    return out;
  });
  const png = (await page.screenshot({ path: `shots/scene-${scene.replace(/\W+/g, '-')}.png` })).toString('base64');
  const warm = await page.evaluate(async ({ png, pts }) => {
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + png)).blob());
    const c = new OffscreenCanvas(img.width, img.height).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const d = pts.map(([x, y]) => { const [r, , b] = c.getImageData(Math.min(x, img.width - 1), Math.min(y, img.height - 1), 1, 1).data; return r - b; }).sort((a, b) => a - b);
    return { n: d.length, median: d[d.length >> 1] };
  }, { png, pts });
  check(`scene ${scene}: no errors`, !page.errs.length, page.errs.slice(0, 2).join(' | '));
  check(`scene ${scene}: smooth`, f.avg < 20 && f.p95 < 34, `avg ${f.avg.toFixed(1)} p95 ${f.p95.toFixed(1)} p99 ${f.p99.toFixed(1)} ms`);
  check(`scene ${scene}: road is earth, never grey`, warm.n > 8 && warm.median > 35, `red minus blue ${warm.median} over ${warm.n} points`);
  await page.close();
}
/* ---- playing again and again must not pile up memory ---- */
{
  const page = await open(`${base}?scene=road`);
  await page.waitForFunction(() => window.__GAME__?.game.mainInfo, null, { timeout: 60000 });
  const r = await page.evaluate(async () => {
    const { game } = window.__GAME__;
    const out = [];
    for (let i = 0; i < 10; i++) {
      const t = performance.now();
      game._build({ seed: 500 + i, direction: i % 2 ? 'up' : 'down' });
      const ms = performance.now() - t;
      await new Promise((r) => setTimeout(r, 250));
      out.push({ ms, geo: game.renderer.info.memory.geometries, tex: game.renderer.info.memory.textures });
    }
    return { first: out[0], last: out[9], slowest: Math.max(...out.map((o) => o.ms)) };
  });
  check('ten rounds in a row: nothing piles up', r.last.geo < r.first.geo + 60 && r.last.tex < r.first.tex + 4, `${r.first.geo} -> ${r.last.geo} shapes, ${r.first.tex} -> ${r.last.tex} textures`);
  check('play again is quick', r.slowest < 1500, `slowest ${Math.round(r.slowest)} ms`);
  check('ten rounds: no errors', !page.errs.length, page.errs.slice(0, 2).join(' | '));
  await page.close();
}
await server.close();

/* ---- the built game, as a visitor gets it ---- */
const built = await preview({ preview: { port: 5208 }, logLevel: 'error' });
const page = await open(built.resolvedUrls.local[0]);
await page.waitForSelector('#goUp', { state: 'visible', timeout: 60000 });
await page.waitForTimeout(1200);
const songs = [];
page.on('response', (r) => r.url().includes('/music/') && songs.push(r.status()));
await page.click('#goDown');
await page.waitForSelector('#hud:not([hidden])', { timeout: 60000 });
await page.keyboard.down('KeyW');
// holding the gas also hurries everybody aboard
await page.waitForFunction(() => +document.getElementById('speed').textContent > 5, null, { timeout: 90000 }).catch(() => {});
await page.keyboard.up('KeyW');
check('built game starts and drives', +(await page.textContent('#speed')) > 5, (await page.textContent('#speed')) + ' km/h');
check('built game brings its music', songs.length > 0 && songs.every((s) => s < 400), songs.join(' '));
check('built game has no errors', !page.errs.length, page.errs.slice(0, 2).join(' | '));
check('built game has no developer hook', await page.evaluate(() => window.__GAME__ === undefined));
await browser.close();
await built.close();

run('loudness', 'node', ['scripts/audio.mjs']);
run('band in tune and on the chords', 'node', ['music/check.mjs']);
run('small rules', 'node', ['scripts/rules.mjs']);
run('nothing covers anything', 'node', ['scripts/layout.mjs']);
run('messages and memory', 'node', ['scripts/states.mjs']);
run('gamepad and phone', 'node', ['scripts/devices.mjs']);
if (full) {
  run('difficulty', 'node', ['scripts/balance.mjs', '6', '0.7,0.5']);
  run('whole game with real keys', 'node', ['scripts/playtest.mjs', 'seed=100']);
}
console.log(bad ? `\n${bad} checks FAILED` : '\nAll checks passed');
process.exit(bad ? 1 : 0);
