// Free camera: node scripts/look.mjs "<query>|out.png|dx,dy,dz|tx,ty,tz|fov" (offsets from truck, metres, truck-aligned)
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
const server = await createServer({ server: { port: 5199, strictPort: false }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio'] });
for (const j of process.argv.slice(2)) {
  const [q, out, off = '6,4,-6', tgt = '0,1,0.5', fov = '40'] = j.split('|');
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('pageerror', (e) => console.log(q, 'PAGEERROR', e.stack.slice(0, 600)));
  await page.goto(base + q);
  await page.waitForFunction(() => window.__GAME__?.game.round && window.__GAME__.game.mainInfo, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  await page.evaluate(({ off, tgt, fov }) => {
    const g = window.__GAME__.game;
    cancelAnimationFrame(g.raf);
    g.rig.update = () => {
      const o = g.round.truck.mesh.root;
      const a = o.localToWorld(o.position.clone().set(...off));
      const b = o.localToWorld(o.position.clone().set(...tgt));
      g.camera.position.copy(a);
      g.camera.fov = fov;
      g.camera.updateProjectionMatrix();
      g.camera.lookAt(b);
    };
    document.getElementById('hud').hidden = true;
    const loop = () => { g._draw(0); requestAnimationFrame(loop); };
    loop();
  }, { off: off.split(',').map(Number), tgt: tgt.split(',').map(Number), fov: +fov });
  await page.waitForTimeout(250);
  await page.screenshot({ path: out });
  await page.close();
}
await browser.close(); await server.close(); process.exit(0);
