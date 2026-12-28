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
import { roadNumber } from './Roads.js';

const $ = (id) => document.getElementById(id);

/** Nobody touches the screen while playing with a controller, so ask it not to go dark. Not every browser can. */
let lock = null;
async function stayAwake(on) {
  if (on === !!lock || !navigator.wakeLock || document.hidden) return;
  if (!on) {
    const old = lock;
    lock = null;
    old.release?.()?.catch(() => {});
    return;
  }
  lock = {}; // asked for
  try {
    const got = await navigator.wakeLock.request('screen');
    if (!lock) return got.release();
    lock = got;
    got.addEventListener('release', () => lock === got && (lock = null));
  } catch {
    // refused: do not ask again until the next drive
  }
}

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
  $('again').onclick = () => game.again();
  // delivered: the same people never come back, but the truck has to. Not delivered: another road, same way.
  $('swap').onclick = () => {
    const r = game.round;
    if (r.result?.win) game.drive(game.trip.road, r.dir > 0 ? 'down' : 'up'); // back: the same road, the other way
    else game.start(r.direction);
  };
  $('fresh').onclick = () => game.start(game.round.direction);
  $('restart').onclick = () => game.restart();
  $('goToday').onclick = () => game.today();
  $('goRoads').onclick = () => ui.roads(game.save);
  $('roadsBack').onclick = () => ui.show('start');
  $('roadList').onclick = (e) => {
    const b = e.target.closest('button');
    if (b) game.drive(+b.dataset.road, b.dataset.dir);
  };
  $('roadForm').onsubmit = (e) => {
    e.preventDefault();
    if (+$('roadNo').value >= 1) game.drive($('roadNo').value, e.submitter?.dataset.dir || 'up');
    else {
      $('roadAsk').textContent = 'Type a number from 1 to 9999 first';
      $('roadNo').focus();
    }
  };
  ui.bindPhotos();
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
  const touching = matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 1;
  input.bindTouch($('touch'));
  // whatever is in the player's hands decides which controls and hints are on the screen
  setInterval(() => {
    document.body.classList.toggle('touching', input.device === 'touch');
    if (document.body.classList.contains('on-pad') !== input.padActive) {
      document.body.classList.toggle('on-pad', input.padActive);
      game.resize(); // the pictures of falls are larger on a television
    }
    // with a controller something is always selected, so the bottom button never does a surprise
    if (input.padActive && !document.activeElement?.closest('.screen:not([hidden])')) ui.move(0);
    const drawn = game.state === 'driving' && input.device === 'touch';
    if ($('touch').hidden === drawn) ui.hudT = 0; // speech bubbles look again at what is in the way
    $('touch').hidden = !drawn;
    stayAwake(game.state === 'driving');
  }, 200);
  if (touching) input.use('touch');
  document.body.classList.toggle('touching', touching);

  const params = new URLSearchParams(location.search);
  // a link from a friend: ?road=482&to=marcala
  if (+params.get('road') >= 1) $('roadNo').value = roadNumber(params.get('road'));
  if (import.meta.env.DEV || params.has('debug')) {
    // the one-file version leaves these tools out
    const tools = await import('./debug.js').catch(() => null);
    if (tools?.installScenes(game, params)) return;
  }
  game.title();
  game.run();
  if (+params.get('road') >= 1) ui.roads(game.save);
}

boot().catch((e) => {
  console.error(e);
  const l = $('loading');
  l.hidden = false;
  $('start').hidden = true;
  $('loadingText').textContent = 'The truck will not start. This game needs a browser with WebGL 2.';
});
