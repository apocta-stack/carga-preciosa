import '@fontsource/shrikhand/latin-400.css';
import '@fontsource/shrikhand/latin-ext-400.css';
import '@fontsource/barlow-condensed/latin-600.css';
import '@fontsource/barlow-condensed/latin-700.css';
import '@fontsource/barlow-condensed/latin-800.css';
import './style.css';
import { GameLoop } from './GameLoop.js';
import { UI } from './UI.js';
import { AudioManager } from './AudioManager.js';
import { Input } from './Input.js';

const $ = (id) => document.getElementById(id);

async function boot() {
  // signs on the truck and in town are drawn with these fonts, so wait for them
  await Promise.allSettled([document.fonts.load('400 40px Shrikhand', 'Cabañas'), document.fonts.load('700 40px "Barlow Condensed"', 'ñ'), document.fonts.load('800 40px "Barlow Condensed"')]);
  const ui = new UI();
  const audio = new AudioManager();
  const input = new Input();
  const game = new GameLoop({ canvas: $('view'), ui, audio, input });

  audio.vol.music = game.save.music ?? audio.vol.music;
  audio.vol.sfx = game.save.sfx ?? audio.vol.sfx;

  $('goUp').onclick = () => game.start('up');
  $('goDown').onclick = () => game.start('down');
  $('again').onclick = () => game.start(game.round.direction);
  $('swap').onclick = () => game.start(game.round.direction === 'up' ? 'down' : 'up');
  $('menu').onclick = () => game.title();
  $('resume').onclick = () => game.resume();
  $('quit').onclick = () => game.quit();
  for (const [id, key] of [['volMusic', 'music'], ['volSfx', 'sfx']]) {
    $(id).value = audio.vol[key];
    $(id).oninput = (e) => {
      audio.setVolume(key, +e.target.value);
      game.save[key] = +e.target.value;
      game.persist();
    };
  }
  $('optShake').checked = game.rig.reduced;
  $('optShake').onchange = (e) => {
    game.rig.reduced = e.target.checked;
    game.save.lessShake = e.target.checked;
    game.persist();
  };
  $('optPrint').checked = game.save.print ?? true;
  $('optPrint').onchange = (e) => {
    game.save.print = e.target.checked;
    game.setPrint(e.target.checked);
    game.persist();
  };
  if (matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1) {
    document.body.classList.add('touching');
    input.bindTouch($('touch'));
    const sync = () => ($('touch').hidden = game.state !== 'driving');
    setInterval(sync, 200);
  }

  const params = new URLSearchParams(location.search);
  if (import.meta.env.DEV || params.has('debug')) {
    const { installScenes } = await import('./debug.js');
    if (installScenes(game, params)) return;
  }
  game.title();
  game.run();
}

boot().catch((e) => {
  console.error(e);
  const l = $('loading');
  l.hidden = false;
  $('start').hidden = true;
  $('loadingText').textContent = 'The truck will not start. This game needs a browser with WebGL 2.';
});
