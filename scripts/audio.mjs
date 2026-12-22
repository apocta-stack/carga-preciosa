// Records what the game really plays and measures it: node scripts/audio.mjs
// Prints loudness (LUFS), true peak and silence for the music, the effects and the full mix.
import { chromium } from 'playwright-core';
import { createServer } from 'vite';
import { writeFileSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
mkdirSync('shots', { recursive: true });
const server = await createServer({ server: { port: 5205 }, logLevel: 'error' });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--use-angle=metal', '--enable-gpu', '--mute-audio', '--autoplay-policy=no-user-gesture-required'] });
let bad = 0;
async function record(name, query, secs, vol, song) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  await page.goto(base + query);
  await page.waitForFunction(() => window.__GAME__?.game.round, null, { timeout: 30000 });
  const b64 = await page.evaluate(async ({ secs, vol, song }) => {
    const a = window.__GAME__.game.audio;
    a.start();
    if (song) await a.playSong(song);
    a.setVolume('music', vol.music ?? a.vol.music);
    a.setVolume('sfx', vol.sfx ?? a.vol.sfx);
    const rate = a.ctx.sampleRate;
    const sp = a.ctx.createScriptProcessor(4096, 2, 2);
    const chunks = [];
    await new Promise((r) => setTimeout(r, 1200));
    a.meter.connect(sp).connect(a.ctx.destination);
    sp.onaudioprocess = (e) => chunks.push([e.inputBuffer.getChannelData(0).slice(), e.inputBuffer.getChannelData(1).slice()]);
    await new Promise((r) => setTimeout(r, secs * 1000));
    sp.disconnect();
    const n = chunks.length * 4096;
    const out = new DataView(new ArrayBuffer(44 + n * 4));
    const str = (o, s) => [...s].forEach((c, i) => out.setUint8(o + i, c.charCodeAt(0)));
    str(0, 'RIFF'); out.setUint32(4, 36 + n * 4, true); str(8, 'WAVEfmt '); out.setUint32(16, 16, true);
    out.setUint16(20, 1, true); out.setUint16(22, 2, true); out.setUint32(24, rate, true); out.setUint32(28, rate * 4, true);
    out.setUint16(32, 4, true); out.setUint16(34, 16, true); str(36, 'data'); out.setUint32(40, n * 4, true);
    let o = 44;
    for (const [l, r] of chunks) for (let i = 0; i < 4096; i++) for (const ch of [l, r]) { out.setInt16(o, Math.max(-1, Math.min(1, ch[i])) * 32767, true); o += 2; }
    let s = '';
    const u = new Uint8Array(out.buffer);
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768));
    return btoa(s);
  }, { secs, vol, song });
  await page.close();
  const file = `shots/audio-${name}.wav`;
  writeFileSync(file, Buffer.from(b64, 'base64'));
  const log = spawnSync('ffmpeg', ['-hide_banner', '-nostats', '-i', file, '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
  const sum = log.slice(log.lastIndexOf('Summary:'));
  return { I: +/I:\s+(-?[\d.]+)/.exec(sum)[1], LRA: +/LRA:\s+(-?[\d.]+)/.exec(sum)[1], peak: +/Peak:\s+(-?[\d.]+)/.exec(sum)[1] };
}
const check = (n, ok, d) => { if (!ok) bad++; console.log(ok ? 'PASS' : 'FAIL', n, d); };
const show = (m) => `${m.I} LUFS, peak ${m.peak} dB, range ${m.LRA}`;
const up = await record('song-up', '?scene=town&seed=7', 14, { sfx: 0 }, 'up');
const down = await record('song-down', '?scene=town&seed=7&dir=down', 14, { sfx: 0 }, 'down');
const back = await record('song-back', '?scene=town&seed=7', 14, { sfx: 0 }, 'back');
const fx = await record('effects', '?scene=road&seed=7', 14, { music: 0 });
const mix = await record('mix', '?scene=road&seed=7', 14, {});
const chaos = await record('chaos', '?scene=falling&seed=7', 8, {});
check('all three songs play', Math.min(up.I, down.I, back.I) > -40, `up ${show(up)} | down ${show(down)} | back ${show(back)}`);
check('songs match within 2 LU', Math.max(up.I, down.I, back.I) - Math.min(up.I, down.I, back.I) <= 2, [up.I, down.I, back.I].join(' '));
check('effects are heard', fx.I > -40, show(fx));
check('music and effects sit within 9 LU of each other', Math.abs(up.I - fx.I) <= 9, (up.I - fx.I).toFixed(1));
check('driving mix is between -24 and -12 LUFS', mix.I > -24 && mix.I < -12, show(mix));
check('nothing clips, even in a crash', Math.max(mix.peak, chaos.peak, up.peak) < -0.3, `mix ${mix.peak}, chaos ${show(chaos)}`);
{
  const page = await browser.newPage();
  await page.goto(base + '?scene=town&seed=7');
  await page.waitForFunction(() => window.__GAME__?.game.round, null, { timeout: 30000 });
  const list = await page.evaluate(async () => {
    const a = window.__GAME__.game.audio;
    a.start();
    await a.playSong('up');
    const seen = [a.song.id];
    for (let i = 0; i < 3; i++) {
      const was = a.song;
      was.s.stop(); // as if the song had reached its end
      for (let k = 0; k < 80 && (!a.song || a.song === was); k++) await new Promise((r) => setTimeout(r, 50));
      seen.push(a.song?.id);
    }
    return seen;
  });
  check('when a song ends the next one starts', list.join() === 'up,back,down,up', list.join(' > '));
}
await browser.close();
await server.close();
process.exit(bad ? 1 : 0);
