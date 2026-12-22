// One HTML file with the whole game inside, for playing offline: npm run single  (run after a build)
import { existsSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
const b64 = (f) => readFileSync(f).toString('base64');
const assets = readdirSync('dist/assets');
let html = readFileSync('dist/index.html', 'utf8');
const css = assets.filter((f) => f.endsWith('.css')).map((f) => readFileSync(`dist/assets/${f}`, 'utf8')).join('')
  .replace(/url\(["']?[^)"']*?([^/)"']+\.(woff2?))["']?\)/g, (_, f, t) => `url(data:font/${t};base64,${b64(`dist/assets/${f}`)})`);
const js = readFileSync('dist/' + html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1], 'utf8');
const songs = readdirSync('dist/music').filter((f) => f.endsWith('.mp3')).map((f) => `${f.slice(0, -4)}:"data:audio/mpeg;base64,${b64(`dist/music/${f}`)}"`);
const voices = existsSync('dist/voices.mp3') ? `window.VOICES="data:audio/mpeg;base64,${b64('dist/voices.mp3')}";` : '';
html = html.replace(/\s*<script type="module"[^>]*><\/script>/g, '').replace(/\s*<link rel="(stylesheet|modulepreload)"[^>]*>/g, '')
  .replace('</head>', () => `<style>${css.replaceAll('</', '<\\/')}</style></head>`)
  .replace('</body>', () => `<script>window.SONGS={${songs.join()}};${voices}</script><script type="module">${js.replaceAll('</script', '<\\/script')}</script></body>`);
const { version } = JSON.parse(readFileSync('package.json', 'utf8'));
const out = `Carga Preciosa v${version.replace(/\.0$/, '')}.html`;
writeFileSync(out, html);
console.log(out, Math.round(html.length / 1024), 'KB');
