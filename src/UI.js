import * as THREE from 'three';
import { CONFIG, SURF, SURFACE_NAMES } from './config.js';
import { clamp } from './util.js';
import { STATE } from './Passengers.js';
import { MOVES } from './Style.js';
import { LICENCES, RIVALS, clock, licence, roadKey, roadName, todaysRoad } from './Roads.js';

const $ = (id) => document.getElementById(id);
const V = new THREE.Vector3();
const NAMES = { up: ['Marcala', 'Cabañas'], down: ['Cabañas', 'Marcala'] };

const WIN_TITLES = [['¡Llegamos!', 'We made it!'], ['¡Servidos!', 'Delivered, more or less!'], ['¡Qué chofer!', 'What a driver!']];
const LOSE_TITLES = [['Casi, casi', 'Almost, almost'], ['Llegaron algunos', 'Some of them made it'], ['Hubo derrames', 'There were spills']];
const WINS = [
  'Enough people arrived to call it a bus service.',
  'The hen gives it two out of five.',
  'They are already discussing who drives next time.',
  'The brakes would like to be mentioned.',
  'Legally, this was a drive.',
  'Everyone who arrived has arrived.',
];
const EMPTY = [
  'The truck is empty. Technically it handles much better now.',
  'The hen is still on the roof. The hen has standards.',
  'Plenty of room in the back now.',
  'The truck arrived in spirit.',
  'The driver would like to say it was the road.',
];
const ALL_GONE = [['Se vació la paila', 'The back is empty'], ['Carga perdida', 'Cargo lost']];
const PLACES = [
  'is walking. Says it is faster.',
  'got a ride on the donkey.',
  'is fine. The hat is not.',
  'wants the fare back.',
  'has told the whole village.',
  'landed in a coffee bush.',
  'would do it again.',
  'is praying for you.',
  'found a shortcut.',
  'is already at the pulpería.',
];

// the joke is on the ride, not the rider
const EXITS = ['gets off here', 'found the emergency exit', 'is checking the road surface', 'is testing gravity', 'took the scenic route', 'left without paying', 'has changed plans', 'is now on foot', 'wanted some fresh air', 'is exploring the area'];

// whoever is next to beat on this road
const W2 = '<circle cx="8" cy="14" r="3.2" fill="#2a2440"/><circle cx="24" cy="14" r="3.2" fill="#2a2440"/>';
const PACE = {
  bus: document.getElementById('routeBus')?.innerHTML,
  bananas: `<svg viewBox="0 0 32 18"><path d="M2 5 q2 -7 7 -4 q4 -4 7 2z" fill="#ffd43a" stroke="#2a2440" stroke-width="1.6"/><path d="M1 5 h15 v-2 q0 -2 2 -2 h5 l4 5 h2 q2 0 2 2 v6 h-30z" fill="#c8402f" stroke="#2a2440" stroke-width="2" stroke-linejoin="round"/>${W2}</svg>`,
  moto: '<svg viewBox="0 0 32 20"><circle cx="8" cy="15" r="4" fill="none" stroke="#2a2440" stroke-width="2.6"/><circle cx="24" cy="15" r="4" fill="none" stroke="#2a2440" stroke-width="2.6"/><path d="M8 15 L13 9 H21 L24 15 M20 9 L22 5 h3" fill="none" stroke="#d6362b" stroke-width="3" stroke-linejoin="round"/><circle cx="16" cy="2.6" r="2.6" fill="#2a2440"/><path d="M15 5 L13 10 h4 l3 -4z" fill="#ffd657" stroke="#2a2440" stroke-width="1"/></svg>',
  you: `<svg viewBox="0 0 32 18" opacity=".6"><path d="M1 5 h15 v-2 q0 -2 2 -2 h5 l4 5 h2 q2 0 2 2 v6 h-30z" fill="#fffbe9" stroke="#2a2440" stroke-width="2" stroke-dasharray="3 2"/>${W2}</svg>`,
};
const dialAngle = (kmh) => ((clamp(kmh, 0, 74) / 70) * 270 - 135) * (Math.PI / 180);

const STAR = '<svg viewBox="0 0 40 40" aria-hidden="true"><path d="M20 3 L25 14.6 L37.6 15.7 L28 24 L31 36.3 L20 29.7 L9 36.3 L12 24 L2.4 15.7 L15 14.6z"/></svg>';

const bare = (s) => s.toLowerCase().replace(/[^a-záéíóúñ]/g, '');
// people met on the way, for when their bubble cannot be next to them
const SPEAKERS = { driver: 'The driver', nun: 'The nun', vendor: 'The banana man', cowman: 'The farmer', biker: 'The biker', carter: 'The man with the cart', walkerM: 'The man walking', walkerF: 'The woman walking' };

export class UI {
  constructor() {
    for (const e of document.querySelectorAll('input[type=range]')) e.addEventListener('input', () => this._fill(e));
    this.bubbles = [];
    this.root = $('bubbles');
    this.toastT = 0;
    this.last = {};
    // the speedometer face: 0 to 70 over three quarters of a turn
    const NS = 'http://www.w3.org/2000/svg';
    for (let v = 0; v <= 70; v += 5) {
      const a = dialAngle(v);
      const big = v % 10 === 0;
      const at = (r) => [100 + Math.sin(a) * r, 100 - Math.cos(a) * r];
      const l = document.createElementNS(NS, 'path');
      l.setAttribute('d', `M${at(88)} L${at(big ? 72 : 80)}`);
      l.setAttribute('stroke', v >= 55 ? '#ff7a5c' : '#fffbe9');
      l.setAttribute('stroke-width', big ? 5 : 3);
      $('ticks').append(l);
      if (v % 20 || !v) continue;
      const t = document.createElementNS(NS, 'text');
      const [x, y] = at(57);
      t.setAttribute('x', x);
      t.setAttribute('y', y + 7);
      t.textContent = v;
      $('ticks').append(t);
    }
  }

  show(name) {
    for (const s of ['start', 'loading', 'pause', 'end', 'roads']) $(s).hidden = s !== name;
    $('photo').hidden = true;
    if (name === 'pause') $('pauseKeys').innerHTML = [...document.querySelectorAll('#start .keys')].map((e) => e.outerHTML).join('');
    if (name === 'pause') document.querySelectorAll('input[type=range]').forEach(this._fill);
  }
  /** The painted part of a slider. */
  _fill(e) {
    e.style.setProperty('--v', `${((e.value - e.min) / (e.max - e.min)) * 100}%`);
  }
  hud(on) {
    $('hud').hidden = !on;
  }

  best(scores) {
    const t = (d) => (scores[d] ? `Best: ${scores[d]}${scores.stars?.[d] ? ' ' + '★'.repeat(scores.stars[d]) : ''}` : '');
    $('bestUp').textContent = t('up');
    $('bestDown').textContent = t('down');
    const { road, direction } = todaysRoad();
    const known = scores.roads?.[roadKey(road, direction)];
    $('todayName').textContent = `${roadName(road).es}, ${direction}${known ? ` ${'★'.repeat(known.s)}${known.t ? ' ' + clock(known.t) : ''}` : ''}`;
    const n = Object.keys(scores.roads || {}).length;
    $('roadsHint').textContent = n ? licence(scores.points).en : 'or type a number';
  }

  /** The list of roads driven, newest first, and the licence. */
  roads(save) {
    const L = licence(save.points);
    $('licence').textContent = `${L.en}. ${save.points} ${save.points === 1 ? 'star' : 'stars'}${L.next ? `, ${L.next - save.points} more for: ${LICENCES[L.i + 1][2].toLowerCase()}.` : '. There is nothing above that.'}`;
    $('licenceFill').style.width = `${L.next ? (100 * (save.points - L.from)) / (L.next - L.from) : 100}%`;
    const ul = $('roadList');
    ul.textContent = '';
    for (const [k, r] of Object.entries(save.roads).reverse()) {
      const road = parseInt(k, 10);
      const dir = k.endsWith('u') ? 'up' : 'down';
      const b = Object.assign(document.createElement('button'), { type: 'button' });
      b.dataset.road = road;
      b.dataset.dir = dir;
      const cell = (cls, text) => b.append(Object.assign(document.createElement('span'), { className: cls, textContent: text }));
      cell('no', road);
      cell('nm', roadName(road).es);
      cell('to', dir === 'up' ? 'up to Cabañas' : 'down to Marcala');
      cell('st', '★'.repeat(r.s));
      b.lastChild.append(Object.assign(document.createElement('i'), { textContent: '★'.repeat(3 - r.s) }));
      if (r.p) Object.assign(b.lastChild, { title: '¡Perfecto!', className: 'st perfect' });
      cell('tm', r.t ? `${r.n} of ${r.of}, ${clock(r.t)}` : r.n ? `${r.n} of ${r.of}` : 'not yet');
      const rival = RIVALS[r.b - 1]; // the fastest one left behind on this road
      if (rival) {
        const e = Object.assign(document.createElement('span'), { className: 'rv', innerHTML: PACE[rival.id], title: `Faster than ${rival.en}` });
        b.querySelector('.tm').prepend(e);
      }
      const li = document.createElement('li');
      li.append(b);
      ul.append(li);
    }
    if (!ul.children.length) ul.append(Object.assign(document.createElement('li'), { className: 'none', textContent: 'Every road you drive is kept here, with your best people and time.' }));
    $('roadAsk').textContent = 'Got a road number from somebody?';
    this.show('roads');
    (ul.querySelector('button') || $('roadsBack')).focus({ preventScroll: true });
  }

  /** Which road this is, said while people are still climbing on. */
  road(n, direction, known, pace) {
    this.where = { n, name: roadName(n) };
    $('routeBus').innerHTML = PACE[pace.id];
    this.pace = pace;
    this.oldSplits = known?.q;
    const best = known?.t ? ` Your best: ${known.n} of ${known.of} in ${clock(known.t)}.` : '';
    this.toast(`${this.where.name.es}, road ${n}.${best || ` ${this.where.name.en}, they call it.`}`, 3.4);
  }

  /* ---------- photos of the falls ---------- */
  bindPhotos() {
    $('endPhotos').onclick = (e) => {
      const b = e.target.closest('button');
      if (b) this._enlarge(+b.dataset.i);
    };
    $('photoNext').onclick = () => this._enlarge((this.at + 1) % this.album.length);
    $('photoClose').onclick = () => {
      $('photo').hidden = true;
      $('again').focus({ preventScroll: true });
    };
    $('photo').onclick = (e) => e.target.id === 'photo' && $('photoClose').click();
    $('photoSave').onclick = () => {
      const a = document.createElement('a');
      a.href = $('photoPic').src;
      a.download = 'carga-preciosa.jpg';
      a.click();
      $('photoSave').textContent = 'Saved';
    };
    $('photoShare').onclick = () => navigator.share({ files: [this.shot], text: `Carga Preciosa, road ${this.where?.n}${this.boast ? `: ${this.boast}. Beat that` : ''}` }).catch(() => {});
  }
  /** The print you would keep: picture, name, what happened. */
  _enlarge(i) {
    this.at = i;
    const { pic, name, why, cause } = this.album[i];
    const many = this.album.length > 1;
    const was = document.activeElement === $('photoNext');
    $('photoNext').hidden = !many;
    $('photoNext').textContent = `Next (${i + 1} of ${this.album.length})`;
    $('photoSave').textContent = 'Save picture';
    const c = document.createElement('canvas');
    const W = 900;
    const h = Math.round(((W - 64) * pic.height) / pic.width);
    c.width = W;
    c.height = h + 200;
    const g = c.getContext('2d');
    g.fillStyle = '#fffbe9';
    g.fillRect(0, 0, W, c.height);
    g.imageSmoothingQuality = 'high';
    g.drawImage(pic, 32, 32, W - 64, h);
    g.textAlign = 'left';
    g.fillStyle = '#2a2440';
    const line = (text, font, size, y) => {
      do g.font = `${font.replace('$', size)}`;
      while (g.measureText(text).width > W - 64 && (size -= 2) > 14);
      g.fillText(text, 32, y);
    };
    line(`${name} ${why}`, '700 $px "Barlow Condensed", sans-serif', 50, h + 92);
    g.fillStyle = '#9a5a3a';
    line(`${cause ? cause + '. ' : ''}${this.where?.name.es || ''}, road ${this.where?.n || ''}${this.boast ? `: ${this.boast}` : ''}`, '600 $px "Barlow Condensed", sans-serif', 32, h + 136);
    g.fillStyle = '#ee5b3a';
    line('Carga Preciosa', '400 $px Shrikhand, serif', 34, h + 182);
    $('photoPic').src = c.toDataURL('image/jpeg', 0.9);
    $('photoPic').alt = `${name} ${why}`;
    $('photo').hidden = false;
    $('photoShare').hidden = true;
    c.toBlob((b) => {
      this.shot = b && new File([b], 'carga-preciosa.jpg', { type: 'image/jpeg' });
      try {
        $('photoShare').hidden = !(this.shot && navigator.canShare?.({ files: [this.shot] }));
      } catch {
        /* no sharing here */
      }
    }, 'image/jpeg', 0.9);
    $(was ? 'photoNext' : 'photoSave').focus({ preventScroll: true });
  }

  attach(round) {
    this.splits = []; // when this drive passed each quarter of the road
    this.gapT = 0;
    $('gap').classList.remove('on');
    this.round = round;
    const b = NAMES[round.direction][1];
    $('destName').textContent = b;
    $('need').textContent = `Need ${round.target} in ${b}`;
    const pips = $('pips');
    pips.textContent = '';
    this.pips = round.passengers.list.map((p, i) => {
      const e = document.createElement('i');
      e.style.setProperty('--c', p.rig.def.color);
      pips.append(e);
      if (i === round.target - 1) pips.append(document.createElement('b')); // how many have to arrive
      return e;
    });
    for (const x of this.bubbles) x.el.remove();
    this.bubbles = [];
    this.last = {};
    this.hopeless = false;
    this.poured = 0;
    this.exits = 0;
    this.queue = [];
    this.toastT = 0; // nothing said on the last road matters on this one
    $('toast').classList.remove('on');
    $('tumble').hidden = true;
    $('help').hidden = true;
    const bus = round.bus;
    bus.on('quit', ({ p }) => {
      if (this.demo || round.finished) return;
      this.last.gone = 0; // redraw the marks
      if (round.passengers.reachable >= round.target) this.tip(`${p.name} ${p.type === 'mother' ? 'have' : 'has'} had enough, and will walk`, 2.4);
    });
    bus.on('fall', ({ p }) => {
      const c = $('count');
      c.classList.remove('bump');
      void c.offsetWidth;
      c.classList.add('bump');
      const left = round.passengers.aboard;
      const why = EXITS[(round.seed + this.exits++ * 3) % EXITS.length]; // every caption once before any comes back
      // two people, plural verb
      p.exit = p.type === 'mother' ? why.replace(/^gets/, 'get').replace(/^is /, 'are ').replace(/^has /, 'have ') : why;
      if (left === round.target - 1 && round.passengers.reachable >= round.target && round.truck.up.y > 0.5) {
        this.tip(() => `Below ${round.target}. ${verb()} and let them climb back in`, 3, true, () => round.passengers.aboard < round.target && round.passengers.reachable >= round.target);
      }
    });
    bus.on('say', ({ who, p, es, en, pos, life, yell }) => this.say(es, pos, life, yell, en, who === 'driver' ? 'driver' : '', p?.name || SPEAKERS[who]));
    const verb = () => (round.truck.absSpeed < CONFIG.chase.BOARD_SPEED ? 'Wait' : 'Slow down'); // nobody slows down a parked truck
    bus.on('chase', () => {
      if (!this.taught) this.tip(() => round.truck.absSpeed < CONFIG.chase.BOARD_SPEED ? 'Wait for them! Everybody forgives you twice' : 'Slow down! They will run after you, but not all day', 3, true, () => round.passengers.running.length > 0);
      if (!this.demo) this.taught = true;
    });
    bus.on('back', () => this.set('need', ''));
    bus.on('impact', ({ dv }) => dv > CONFIG.controls.HUSH && (this.moveT = Math.min(this.moveT || 0, 0.01))); // no applause over a crash
    bus.on('bus', () => this.tip({ bus: 'The bus just passed you. It has seats.', bananas: 'The banana truck would be ahead of you by now', moto: 'The motorbike would be ahead of you by now', you: 'You were faster last time' }[this.pace?.id || 'bus'], 2.6));
    const claps = $('claps');
    claps.hidden = true;
    bus.on('style', ({ kind, n, chain, total }) => {
      if (this.demo) return;
      const [es, en] = MOVES[kind];
      const m = $('move');
      m.firstChild.textContent = es;
      m.lastChild.textContent = `${en} +${n}${chain > 1 ? `, ×${chain}` : ''}`;
      m.className = '';
      void m.offsetWidth;
      m.className = 'on';
      this.moveT = 1.7;
      claps.hidden = false;
      claps.textContent = `Applause ${total.toLocaleString('en')}${round.style.chain > 1 ? `  ×${round.style.chain}` : ''}`;
    });
    bus.on('chainbreak', () => (claps.textContent = `Applause ${round.style.points.toLocaleString('en')}`));
    bus.on('wobble', () => {
      // not while something comes the other way: the words would lie on it. The next wobble will do
      const ahead = (o) => ['bananas', 'moto', 'cart'].includes(o.kind) && (o.s - round.s) * round.dir > 0 && Math.abs(o.s - round.s) < CONFIG.obstacles.BUSY_AHEAD;
      if (this.demo || this.taughtHold || round.obstacles.items.some(ahead)) return;
      this.taughtHold = true;
      this.tip('Watch the arc under the speed: that is how well they are holding on', 3.4, true);
    });
    bus.on('empty', () => round.passengers.hopeful && this.tip('Everybody is out. Wait for them!', 3, true, () => !round.passengers.aboard));
    bus.on('caught', ({ p }) => this.say('¡Uf!', () => (p.state === STATE.RIDING ? p.body.position : null), 0.9));
    bus.on('animal', ({ pos, text }) => text && this.say(text, () => pos, 1.9, false, '', 'beast'));
    bus.on('downpour', () => this.poured++ || this.tip('¡Aguacero! Slippery now', 1.6));
    bus.on('rockfall', () => this.tip('¡Derrumbe! Rocks on the road', 1.8));
    bus.on('shortcut', ({ metres }) => this.tip(`¡Atajo! Skipped ${metres} m of road`, 2.4));
    bus.on('recover', ({ lost }) => {
      this.toastT = 0; // what was said before the push is old news
      this.queue.length = 0;
      if (lost > CONFIG.controls.TELL_LOST) {
        this.tip(this.toldBack ? 'Back to where you left the road' : 'Back to where you left the road. A shortcut counts once you are on the road again', this.toldBack ? 1.6 : 3);
        this.toldBack = true;
      }
      else this.tip(round.passengers.aboard ? `Everybody pushed. Nobody is happy. ${CONFIG.score.RESCUE_COST} seconds lost` : 'You pushed. Nobody saw it.', 2);
    });
  }

  /** Messages about the drive: silent while the bot drives behind the menu, and once the drive is decided. */
  tip(text, secs, rule = false, still = () => true) {
    const r = this.round;
    if (!this.demo && !r.finished) this.toast(text, secs, rule, () => !r.finished && still());
  }
  /**
   * One at a time, each long enough to read. Rules of the game wait their turn; chatter is dropped.
   * The text may be a function: advice depends on what the truck is doing by the time it is read.
   */
  toast(text, secs = 2, rule = true, still = () => true) {
    if (this.toastT > 0.2) {
      const same = (a) => a === text || String(a) === String(text);
      if (rule && !same(this.words) && this.queue.length < 2 && !this.queue.some((q) => same(q[0]))) this.queue.push([text, secs, true, still]);
      return;
    }
    this.still = still;
    this.rule = rule;
    this.waited = 0;
    this.words = text;
    this.toastT = Math.max(secs, 1 + this._write().split(' ').length * 0.3);
    this._clear();
  }
  _write() {
    const t = $('toast');
    const text = (this.wrote = typeof this.words === 'function' ? this.words() : this.words);
    t.textContent = text;
    t.classList.add('on');
    // the board is as wide as the words on it, also when they need two lines
    t.style.width = '';
    const words = document.createRange();
    words.selectNodeContents(t);
    const lines = [...words.getClientRects()].map((q) => q.width);
    const pad = getComputedStyle(t);
    // in letter sizes, so that it still fits after turning the phone
    if (lines.length > 1) t.style.width = `calc(${(Math.max(...lines) / parseFloat(pad.fontSize) + 0.15).toFixed(2)}em + ${pad.paddingLeft} + ${pad.paddingRight})`;
    return text;
  }
  /** The message box steps down when the yellow label needs the room. */
  _clear() {
    const t = $('toast');
    t.style.marginTop = '';
    if ($('chase').hidden) return;
    const a = $('chase').getBoundingClientRect();
    const b = t.getBoundingClientRect();
    if (a.width && b.left < a.right + 8 && b.right > a.left - 8 && b.top < a.bottom + 20 && b.bottom > a.top - 8) t.style.marginTop = `${Math.round(a.bottom - b.top + 24)}px`;
  }
  /** The drive is over: nothing left hanging in the air. */
  hushAll() {
    this.queue = [];
    this.toastT = 0;
    this.urgent = false;
    $('toast').classList.remove('on');
    for (const b of this.bubbles) b.el.remove();
    this.bubbles = [];
  }

  say(text, where, life = 1.4, yell = false, sub = '', kind = '', name = '') {
    if (this.demo) return; // nobody talks behind the menu
    if (this.bubbles.some((b) => b.text === text)) return; // one person saying it is enough
    const most = CONFIG.controls.BUBBLES[innerHeight < 520 ? 0 : document.body.classList.contains('touching') ? 1 : 2];
    if (!sub && this.bubbles.length >= most && this.bubbles.every((b) => b.sub)) return; // a grunt never cuts off a sentence
    while (this.bubbles.length >= most) {
      // make room: a short noise goes before a sentence somebody may still be reading
      const i = Math.max(0, this.bubbles.findIndex((b) => !b.sub));
      this.bubbles.splice(i, 1)[0].el.remove();
    }
    const el = document.createElement('div');
    el.className = `bubble ${yell ? 'yell' : ''} ${kind}`;
    el.textContent = text;
    if (name) el.dataset.name = name;
    if (sub && bare(sub) !== bare(text)) {
      // nobody needs "¡Nooo!" translated
      const e = document.createElement('small');
      e.textContent = sub;
      el.append(e);
    }
    el.style.opacity = 0;
    this.root.append(el);
    this.bubbles.push({ text, sub, tag: name ? 16 : 0, el, where, life, t: 0, w: el.offsetWidth, h: el.offsetHeight });
  }

  set(id, text) {
    if (this.last[id] !== text) {
      this.last[id] = text;
      $(id).textContent = text;
    }
  }

  update(dt, camera, w, h) {
    // no room for both: the message waits until the replay is over
    const wait = (h < CONFIG.controls.CRAMPED || (w < h && w < 900)) && !$('tumble').hidden;
    $('toast').classList.toggle('wait', wait);
    // advice is shown while it helps: the replay makes room for it, and it leaves as soon as it is no longer true
    if (this.toastT > 0) {
      this.waited += dt;
      if (this.toastT > 0.05 && !this.still()) this.toastT = dt || 1e-6;
      else if (typeof this.words === 'function' && this.words() !== this.wrote) {
        this._write(); // the driver just did as told: say what comes next, once
        this.words = this.wrote;
        this.toastT = Math.max(this.toastT, 2);
        this._clear();
      }
      if (wait && this.rule && this.waited > CONFIG.controls.TIP_WAIT) this.urgent = true;
    } else this.urgent = false;
    if (this.toastT > 0 && (!wait || !this.still()) && (this.toastT -= dt) <= 0) {
      $('toast').classList.remove('on');
      const next = (this.queue || []).findIndex((q) => q[3]()); // skip advice that has gone stale
      if (next >= 0) this.toast(...this.queue.splice(0, next + 1).pop());
      else this.queue = [];
    }
    const placed = [];
    // bubbles keep clear of the message box and the replay picture
    if (!(this.hudT > 0)) {
      this.hudT = 1; // these hardly ever move
      this.fixed = [...document.querySelectorAll('#hud .count, #hud .hud-top, #hud .dash, #hud .surface, #hud .rain, #touch .wheel, #touch .pedals, #touch [data-key=pause], #end .card')].map((e) => e.getBoundingClientRect()).filter((q) => q.width).map((q) => ({ x: q.left + q.width / 2, y: q.top - 8, w: q.width + 16, h: q.height + 16 }));
      const q = $('touch').querySelector('.small').getBoundingClientRect(); // the drawn controls, when they are there
      this.floor = q.height ? q.top - 10 : h - 14;
    }
    this.hudT -= dt;
    placed.push(...this.fixed);
    for (const id of ['toast', 'tumble', 'chase', 'rescue', 'help']) {
      const e = $(id);
      if (id === 'toast' ? this.toastT > 0 && !wait : !e.hidden) {
        const q = e.getBoundingClientRect();
        if (q.width) placed.push({ x: q.left + q.width / 2, y: q.top, w: q.width, h: q.height });
      }
    }
    // nobody's face is ever covered: everyone on the truck together, and each runner, is a place to keep clear
    const seen = (p, up) => (V.set(p.x, p.y + up, p.z).project(camera), V.z < 1 && { x: (V.x * 0.5 + 0.5) * w, y: (-V.y * 0.5 + 0.5) * h });
    const crew = [];
    for (const p of this.round?.passengers.list || []) {
      const riding = p.state === STATE.RIDING || p.state === STATE.SLIPPING;
      if (!riding && p.state !== STATE.RUNNING) continue;
      const head = seen(p.rig.parts.head.position, 0.3);
      if (!head || head.y < 0 || head.y > h) continue;
      const feet = seen(p.rig.parts.torso.position, -0.3);
      if (riding) crew.push(head, feet);
      else placed.push({ x: head.x, y: head.y - 4, w: 34, h: Math.max(30, feet.y - head.y) });
    }
    // nor is the road ahead: whoever drives fast needs to see the next bend more than the next joke
    const R = this.round;
    if (R?.truck.absSpeed > CONFIG.controls.CLEAR_VIEW) {
      for (const m of [9, 15, 22]) {
        const s = R.s + R.dir * m;
        if (s < 1 || s > R.road.n - 2) continue;
        const q = seen(R.road.pointAt(s, 0), 0.4);
        if (q && q.y > 0 && q.y < h) placed.push({ x: q.x, y: q.y - 34, w: Math.min(190, w * 0.3), h: 60 });
      }
    }
    // least of all the thing about to be hit, or the start of a bridge
    if (R && !R.finished) {
      const T = R.truck.body.position;
      const f = R.truck.fwd;
      const keep = (c, r) => {
        const d = (c.x - T.x) * f.x + (c.z - T.z) * f.z;
        if (d < 2 || d > CONFIG.controls.SEE_AHEAD || Math.abs((c.x - T.x) * f.z - (c.z - T.z) * f.x) > 9) return;
        const q = seen(c, 0.5);
        if (q && q.x > 0 && q.x < w && q.y > 0 && q.y < h) placed.push({ x: q.x, y: q.y - r, w: r * 2.4, h: r * 2 });
      };
      for (const it of R.obstacles.items) {
        if (it.active !== false && it.body?.position && it.body.world) keep(it.body.position, 34);
        else if (it.kind === 'log' && it.x !== undefined) keep({ x: it.x, y: R.road.heightAt(it.x, it.z), z: it.z }, 40);
      }
      for (const o of R.scatter.rock) if (o.verge) keep(o, 26);
      for (const m of R.road.mudholes) keep({ x: m.x, y: R.road.heightAt(m.x, m.z), z: m.z }, 36);
      for (const b of R.road.bridges) keep(R.road.pointAt(b.s - (R.dir * b.len) / 2, 0), 44);
    }
    if (this.moveT > 0.2 && this.moveAt) placed.push({ x: this.moveAt[0], y: this.moveAt[1] - 4, w: 290, h: 72 }); // the applause
    let crown = h;
    if (crew.length) {
      const xs = crew.map((q) => q.x);
      crown = Math.min(...crew.map((q) => q.y)) - 6;
      placed.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: crown, w: Math.max(...xs) - Math.min(...xs) + 24, h: Math.max(...crew.map((q) => q.y)) - crown });
    }
    // looking back at the runners puts the truck where the message was: then the message goes to the bottom, until it has been read
    const box = $('toast');
    if (!(this.toastT > 0)) this.low = false;
    else if (!this.low && crew.length && w > h) {
      const q = box.getBoundingClientRect();
      const xs = crew.map((c) => c.x);
      this.low = q.bottom + 8 > crown - 14 && q.top < crown + 60 && q.left < Math.max(...xs) + 20 && q.right > Math.min(...xs) - 20;
    }
    box.classList.toggle('low', !!this.low);
    const tb = this.round?.truck.body.position;
    // the newest words sit closest to the people; what was said before moves up, so an answer is read after its question
    for (const b of this.bubbles.slice().reverse()) {
      b.t += dt;
      const p = b.where();
      if (p) b.p = { x: p.x, y: p.y, z: p.z };
      if (!b.p || b.t > b.life) {
        b.el.remove();
        b.dead = true;
        continue;
      }
      V.set(b.p.x, b.p.y + 0.75, b.p.z).project(camera);
      // somebody left behind still gets heard: at the bottom edge, away from the people in the truck
      const lost = V.z > 1 || V.y < -1.02;
      if (lost && !b.sub) {
        b.el.style.opacity = 0;
        continue;
      }
      const low = h - Math.min(230, h * 0.36);
      const side = (at) => clamp(at, b.w / 2 + 8, w - b.w / 2 - 8);
      let x = side(lost ? w * 0.42 : (V.x * 0.5 + 0.5) * w);
      let y = lost ? this.floor - b.h : clamp((-V.y * 0.5 + 0.5) * h - b.h - 8, 8, low);
      if (!lost && tb && Math.hypot(b.p.x - tb.x, b.p.z - tb.z) < 3.6) y = clamp(crown - b.h - 8, 8, low);
      // the nearest free spot: above or below whatever is in the way, or else beside it
      const col = (at) => placed.filter((o) => Math.abs(o.x - at) < (o.w + b.w) / 2 + 4);
      const free = (at, near) => at - b.tag >= 6 && at + b.h <= h - 6 && near.every((o) => at - b.tag >= o.y + o.h + 4 || at + b.h <= o.y - 4);
      if (!free(y, col(x))) {
        const now = { x: b.tx ?? x, y: b.ty ?? y }; // stay where it already is, if that still works
        const spots = [];
        for (const at of new Set([x, now.x, ...col(x).flatMap((o) => [side(o.x - (o.w + b.w) / 2 - 8), side(o.x + (o.w + b.w) / 2 + 8)])])) {
          const near = col(at);
          for (const top of [y, now.y, ...near.flatMap((o) => [o.y - b.h - 8, o.y + o.h + 8 + b.tag])]) if (free(top, near)) spots.push({ x: at, y: top, far: Math.hypot((at - now.x) * 0.8, top - now.y) + Math.hypot((at - x) * 0.8, top - y) });
        }
        if (!spots.length || (!b.sub && Math.min(...spots.map((q) => q.far)) > 420)) {
          b.el.style.opacity = 0; // no room for it anywhere
          continue;
        }
        ({ x, y } = spots.reduce((m, c) => (c.far < m.far ? c : m)));
      }
      b.tx = x;
      b.ty = y;
      // small moves glide, big ones fade out and in at the new place, so the words can always be read
      b.sx ??= x;
      b.sy ??= y;
      if (!(b.hop > 0) && Math.hypot(x - b.sx, y - b.sy) > 60) b.hop = 0.24;
      if (b.hop > 0) {
        if (b.hop > 0.12 && b.hop - dt <= 0.12) [b.sx, b.sy] = [x, y];
        b.hop -= dt;
      } else {
        b.sx += (x - b.sx) * Math.min(1, dt * 12);
        b.sy += (y - b.sy) * Math.min(1, dt * 12);
      }
      placed.push({ x, y: y - b.tag, w: b.w, h: b.h + b.tag });
      // the tail points at whoever is talking; too far away for that, and the bubble says the name instead
      const sx = (V.x * 0.5 + 0.5) * w;
      const sy = (-V.y * 0.5 + 0.5) * h;
      const left = b.sx - b.w / 2;
      const over = sy < b.sy + b.h / 2;
      const off = Math.hypot(sx - clamp(sx, left, left + b.w), over ? Math.max(0, b.sy - sy) : Math.max(0, sy - b.sy - b.h));
      const far = lost || off > CONFIG.controls.TAIL;
      if (b.far !== far) b.el.classList.toggle('far', (b.far = far));
      if (b.over !== over) b.el.classList.toggle('over', (b.over = over));
      const tail = Math.round(clamp(sx - left, 18, b.w - 18));
      if (b.tail !== tail) b.el.style.setProperty('--tail', (b.tail = tail) + 'px');
      const pop = Math.min(1, b.t * 9);
      const s = pop < 1 ? 0.6 + pop * 0.5 : 1;
      b.el.style.opacity = (b.t > b.life - 0.2 ? (b.life - b.t) * 5 : 1) * (b.hop > 0 ? Math.abs(b.hop - 0.12) / 0.12 : 1);
      b.el.style.transform = `translate(${(b.sx - b.w / 2).toFixed(1)}px,${b.sy.toFixed(1)}px) scale(${s.toFixed(2)})`;
    }
    this.bubbles = this.bubbles.filter((b) => !b.dead);

    const r = this.round;
    if (!r || $('hud').hidden) return;
    const n = r.finished ? r.result.aboard : r.passengers.aboard; // what counted, whatever happens in the square
    this.set('aboard', String(n));
    $('count').classList.toggle('ok', n >= r.target);
    $('count').classList.toggle('short', n < r.target && !r.boarding?.active);
    // pips fill from the left with people still aboard so the target line always reads
    const list = r.passengers.list;
    const on = list.filter((p) => p.state === STATE.RIDING || p.state === STATE.SLIPPING);
    this.pips.forEach((e, i) => {
      const p = on[i];
      e.classList.toggle('out', !p);
      e.classList.toggle('home', !p && i >= r.passengers.reachable); // gone home: nobody to wait for
      e.classList.toggle('wob', !!p && p.stability < 0.4);
      if (p) e.style.setProperty('--c', p.rig.def.color);
    });
    const chasers = r.finished ? [] : r.passengers.running.filter((p) => p.run.d < 45);
    const chasing = chasers.length;
    const label = this.last.chase + $('chase').hidden;
    $('chase').hidden = !chasing;
    if (chasing) {
      const near = Math.min(...chasers.map((p) => (p.state === STATE.CLIMBING ? 0 : p.run.d)));
      const slow = r.truck.absSpeed < CONFIG.chase.BOARD_SPEED;
      this.set('chase', !slow ? `${chasing} running behind you${this.hopeless ? '' : '. Slow down!'}` : near < 4 ? (r.truck.up.y <= CONFIG.chase.UPRIGHT ? 'Nobody can climb in like this' : 'Climbing back in…') : `${chasing} running, ${Math.round(near / 5) * 5 || 5} m away${this.hopeless ? '' : '. Wait!'}`);
    }
    if (label !== this.last.chase + $('chase').hidden) this._clear();
    // no pretending: once too many have gone home, say so, and let the player enjoy the rest
    if (!this.hopeless && !r.finished && r.passengers.reachable < r.target) {
      this.hopeless = true;
      this.tip(['Too many went home. Finish with style, or press T to start over', 'Too many went home. Finish with style!'][document.body.matches('.touching, .on-pad') ? 1 : 0], 4, true, () => r.passengers.aboard > 0);
    }
    this.set('need', this.hopeless ? 'Too few left' : `Need ${r.target} in ${NAMES[r.direction][1]}`);
    $('hud').classList.toggle('there', !!r.result?.arrived); // the dial has nothing more to say
    $('hud').classList.toggle('under-way', r.time > 5 && !r.finished); // by now everybody knows where this goes
    $('routeBus').style.left = (r.busProgress * 100).toFixed(1) + '%';
    this.set('speed', (r.truck.speed < -0.8 ? 'R ' : '') + Math.round(r.truck.absSpeed * 3.6));
    // an old needle: it swings, it overshoots, it trembles with the engine
    const goal = dialAngle(r.truck.absSpeed * 3.6);
    this.nv = (this.nv || 0) + ((goal - (this.na ?? goal)) * 130 - (this.nv || 0) * 13) * Math.min(dt, 0.03);
    this.na = (this.na ?? goal) + this.nv * Math.min(dt, 0.03);
    $('needle').setAttribute('transform', `rotate(${((this.na + Math.sin(performance.now() * 0.05) * 0.008 * r.truck.rpm) * 57.296).toFixed(2)} 100 100)`);
    // the arc: how well the shakiest of them is still holding on
    this.hold = (this.hold ?? 1) + ((r.passengers.aboard ? 1 - r.passengers.stress : 0) - (this.hold ?? 1)) * Math.min(1, dt * 7);
    const e = 0.72 * (1 - clamp(this.hold, 0.02, 1) * 2);
    const q = (a) => `${(100 + Math.sin(Math.PI + a) * 80).toFixed(1)} ${(100 - Math.cos(Math.PI + a) * 80).toFixed(1)}`;
    $('revs').setAttribute('d', `M${q(0.72)} A80 80 0 0 0 ${q(e)}`);
    const alarm = this.hold < 0.32 && r.passengers.aboard > 0; // red, fat and beating: ease off now
    $('revs').setAttribute('stroke', this.hold > 0.62 ? '#8fd66b' : alarm ? '#ff5a3c' : '#ffd657');
    $('revs').setAttribute('stroke-width', alarm ? (10 + Math.sin(performance.now() * 0.018) * 3).toFixed(1) : this.hold > 0.62 ? 5 : 7);
    if (this.moveT > 0) {
      // behind the truck, where there is nothing left to see
      this.moveT -= dt;
      V.set(r.truck.body.position.x, r.truck.body.position.y, r.truck.body.position.z).project(camera);
      const tag = w > h && $('surface').getBoundingClientRect();
      const x = (V.x * 0.5 + 0.5) * w;
      this.moveAt = [tag?.width && tag.top > h / 2 ? Math.min(x, tag.left - $('move').scrollWidth / 2 - 90) : x, Math.min(h - 70, (-V.y * 0.5 + 0.5) * h + h * 0.15)];
      // on a phone the pause button and the lever stand down there: between them
      if (this.floor < h - 20 && w > h && this.moveAt[1] > this.floor - 66) this.moveAt[0] = w * 0.485;
      $('move').style.translate = `${this.moveAt[0].toFixed(0)}px ${this.moveAt[1].toFixed(0)}px`; // not transform: the pop would scale that as well
      if (this.moveT <= 0) $('move').className = '';
    }
    // full gas and full lock in deep mud: the front wheels only push it aside. Said twice, then it is their own business
    const T = r.truck;
    const sunk = (T.surface === SURF.mud || T.surface === SURF.mudhole) && T.absSpeed > 3 && Math.abs(T.asked.steer) > CONFIG.controls.PLOUGH.STEER && T.asked.throttle > 0.5;
    this.plough = sunk ? (this.plough || 0) + dt : 0;
    const next = r.road.surfaceAt(T.body.position.x + T.fwd.x * 6, T.body.position.z + T.fwd.z * 6).type; // no advice on the way out of it
    if (this.plough > CONFIG.controls.PLOUGH.FOR && (next === SURF.mud || next === SURF.mudhole) && (this.ploughed || 0) < 2 && !(this.ploughWait > r.time)) {
      this.ploughed = (this.ploughed || 0) + 1;
      this.ploughWait = r.time + 20;
      this.tip('The front wheels are ploughing. Less gas, and it turns', 2.8);
    }
    const s = r.truck.surface;
    const wet = r.weather.rain > 0.12 || r.weather.wetness > CONFIG.weather.LOOKS_WET; // the road stays wet after the rain
    if (this.last.surf !== s || this.last.wet !== wet) {
      this.last.surf = s;
      this.last.wet = wet;
      const S = CONFIG.surfaces[SURFACE_NAMES[s]];
      $('surface').querySelector('span').textContent = (wet && S.wet) || S.label;
      const dot = $('surface').querySelector('i');
      dot.style.backgroundColor = (wet && S.wetColor) || S.color;
      dot.classList.toggle('stones', s === SURF.rock);
      $('surface').classList.toggle('warn', [SURF.mud, SURF.mudhole, SURF.wetrock, SURF.plank, SURF.grass].includes(s));
    }
    const rain = r.weather.rain;
    $('rain').hidden = rain < 0.12;
    this.set('rain', rain > 0.7 ? '¡Aguacero!' : 'Rain');
    const pr = (r.progress * 100).toFixed(1) + '%';
    if (this.last.pr !== pr) {
      this.last.pr = pr;
      $('routeFill').style.width = pr;
      $('routeTruck').style.left = pr;
    }
    // at every quarter of the road: how this compares with your own best
    if (this.gapT > 0 && (this.gapT -= dt) <= 0) $('gap').classList.remove('on');
    const marks = CONFIG.score.QUARTERS;
    if (this.splits.length < marks.length && r.progress >= marks[this.splits.length] && !r.finished && !this.demo) {
      const old = this.oldSplits?.[this.splits.length];
      this.splits.push(+r.time.toFixed(1));
      if (old) {
        const d = r.time - old;
        const g = $('gap');
        g.textContent = `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(1)} s`;
        g.classList.toggle('behind', d > 0);
        g.classList.add('on');
        this.gapT = 3;
      }
    }
  }

  /** Gamepad: step through the buttons of whatever screen is open. */
  move(d) {
    const all = [...document.querySelectorAll('.screen:not([hidden]) :is(button, input)')].filter((b) => b.offsetParent);
    if (!all.length) return;
    const i = all.indexOf(document.activeElement);
    all[i < 0 ? 0 : (i + d + all.length) % all.length].focus({ focusVisible: true });
  }
  /** Left and right turn a volume; anywhere else they move along like up and down. */
  nudge(d) {
    const el = document.activeElement;
    if (el?.type !== 'range' || !el.offsetParent) return this.move(d);
    d > 0 ? el.stepUp(2) : el.stepDown(2);
    el.dispatchEvent(new Event('input'));
  }
  press() {
    const b = document.activeElement;
    if (!(b?.tagName === 'BUTTON' || b?.tagName === 'INPUT') || !b.offsetParent || !b.closest('.screen')) return false;
    if (b.type !== 'range') b.click(); // a volume is turned, not pressed
    return true;
  }

  help(on, flipped, pad) {
    const h = $('help');
    // with drawn controls the Rescue board itself is the message
    const drawn = !pad && document.body.classList.contains('touching');
    h.hidden = !on || drawn;
    if (h.hidden) return;
    const key = pad ? '<i class="face f3"></i>' : '<kbd>R</kbd>';
    const html = `${flipped ? 'Upside down.' : 'Stuck?'} ${key} to get rescued`;
    if (html !== this.last.help) h.innerHTML = this.last.help = html;
  }
  rescue(on, stuck, flipped) {
    this.set('rescueWhy', flipped ? 'Flipped!' : 'Stuck?');
    $('rescue').hidden = !on;
    $('rescue').classList.toggle('ask', !!stuck);
  }

  end(res, round, isBest, pad, drive, album = []) {
    this.boast = res.win ? `${res.delivered} of ${res.total} in ${clock(res.time)}` : ''; // on the pictures of this drive
    const [a, b] = NAMES[round.direction];
    const pick = (l) => l[(round.seed + res.aboard) % l.length];
    $('endRoute').textContent = drive ? `${roadName(drive.road).es}, road ${drive.road}, ${round.dir > 0 ? 'up' : 'down'}` : `${a} to ${b}`;
    const rec = res.record;
    const alone = res.arrived && !res.aboard;
    const dive = res.win && res.fell && res.aboard === res.total && res.beat >= CONFIG.score.PERFECT_BEATS; // perfect but for the falls
    const [title, english] = !res.arrived || alone ? pick(ALL_GONE) : res.win ? (res.aboard === res.total ? ['¡Llegaron todos!', 'Everybody made it!'] : pick(WIN_TITLES)) : pick(LOSE_TITLES);
    $('endTitle').textContent = title;
    $('endEnglish').textContent = english;
    $('endScore').textContent = res.delivered;
    $('endOf').textContent = `of ${res.total} delivered. Needed ${res.target}.`;
    $('endLine').textContent = !res.arrived
      ? EMPTY[(this.empties = (this.empties ?? round.seed) + 1) % EMPTY.length]
      : alone
        ? 'The truck arrived. Nobody else did.'
      : rec?.promoted
        ? `New licence! ${rec.licence.en}.${dive ? ' For a ¡PERFECTO! nobody may fall out.' : rec.faster ? ` ${clock(rec.old.t)} before, ${clock(rec.time)} now.` : ''}`
      : dive
        ? `Everybody, and fast! For a ¡PERFECTO! they also have to stay in the truck.`
      : rec?.faster
        ? `Your fastest on this road: ${clock(rec.old.t)} before, ${clock(rec.time)} now.`
      : res.perfect
        ? `Not one person fell out, and faster than ${RIVALS[CONFIG.score.PERFECT_BEATS - 1].en}. Nobody will believe you.`
      : res.win && res.aboard === res.total
        ? `Everybody! ${res.fell ? 'Keep them all in and beat' : 'Do it faster than'} ${RIVALS[CONFIG.score.PERFECT_BEATS - 1].en} for a ¡PERFECTO!`
      : isBest
        ? 'New best delivery this way!'
          : res.win
            ? WINS[(this.wins = (this.wins ?? round.seed) + 1) % WINS.length]
            : `${res.target - res.aboard === 1 ? 'One' : res.target - res.aboard} more and it would have counted.`;
    $('endStamp').textContent = res.perfect ? '¡PERFECTO!' : res.win ? 'ENTREGADO' : 'INCOMPLETO';
    $('end').classList.toggle('won', !!res.win);
    $('end').classList.toggle('perfect', !!res.perfect);
    const st = $('endStars');
    st.textContent = '';
    ['Enough arrived', 'Everybody arrived', 'Beat the\u00a0bus'].forEach((t, i) => {
      const li = document.createElement('li');
      li.className = res.stars[i] ? 'got' : '';
      li.innerHTML = STAR;
      li.append(Object.assign(document.createElement('span'), { textContent: t }));
      st.append(li);
    });
    // the times to beat, slowest first
    const tl = $('endTimes');
    tl.textContent = '';
    if (res.arrived) {
      // a neck-and-neck finish: tenths, or nobody would see who won
      const tie = RIVALS.findIndex((r) => clock(res.par * r.at) === clock(res.time));
      const fine = (t) => `${clock(t)}.${Math.floor((t * 10) % 10)}`;
      for (const [i, r] of RIVALS.entries()) {
        const li = document.createElement('li');
        li.className = res.beat > i ? 'got' : '';
        li.innerHTML = PACE[r.id];
        li.append(Object.assign(document.createElement('span'), { textContent: (i === tie ? fine : clock)(res.par * r.at) }));
        li.title = r.en;
        tl.append(li);
      }
      const li = Object.assign(document.createElement('li'), { className: 'you' });
      li.innerHTML = `You <b>${(tie < 0 ? clock : fine)(res.time)}</b>`;
      tl.prepend(li);
    }
    tl.hidden = !res.arrived;
    // the album: who left, and why
    // a browser short of graphics memory may have thrown a picture away: nobody needs an empty frame
    album = album.filter((q) => !q.pic.getContext || q.pic.getContext('2d').getImageData(q.pic.width >> 1, q.pic.height >> 1, 1, 1).data[3]);
    album.sort((x, y) => (y.wow || 0) - (x.wow || 0)); // the best falls first
    this.album = album;
    const ph = $('endPhotos');
    ph.textContent = '';
    const fits = matchMedia('(orientation: landscape) and (max-height: 640px)').matches ? 2 : 3;
    album.slice(0, fits).forEach((q, k) => {
      const n = document.createElement('button');
      n.type = 'button';
      n.dataset.i = k;
      n.setAttribute('aria-label', `${q.name}: ${q.cause}`);
      const pic = document.createElement('canvas');
      pic.width = 264;
      pic.height = 198;
      pic.getContext('2d', { willReadFrequently: true }).drawImage(q.pic, 0, 0, 264, 198); // kept in ordinary memory
      n.append(pic, Object.assign(document.createElement('span'), { textContent: k === fits - 1 && album.length > fits ? `${album.length - k} more` : q.cause || q.name }));
      ph.append(n);
    });
    ph.hidden = !album.length;
    const ul = $('endFallen');
    ul.textContent = '';
    const fallen = res.fallen.slice().sort((x, y) => x.fallTime - y.fallTime);
    const zoom = +getComputedStyle(document.querySelector('#end .card')).zoom || 1; // larger on a television
    const room = innerHeight < 520 || (innerWidth < 520 && innerHeight < 900) ? 1 : innerHeight / zoom < 820 || innerWidth < innerHeight ? 3 : 5; // the buttons must stay on the screen
    fallen.slice(0, room).forEach((p, i) => {
      const li = document.createElement('li');
      const n = document.createElement('span');
      n.textContent = p.name;
      const w = document.createElement('span');
      const spots = PLACES.filter((l) => (!/hat/.test(l) || p.type === 'farmer') && ![...ul.querySelectorAll('span:last-child')].some((e) => e.textContent === l));
      w.textContent = p.chasing ? 'is still running.' : p.type === 'mother' ? 'are fine. The baby loved it.' : spots[(round.seed + i * 3) % spots.length];
      li.append(n, w);
      ul.append(li);
    });
    if (fallen.length > room) {
      const li = document.createElement('li');
      li.textContent = `and ${fallen.length - room} more, all walking`;
      ul.append(li);
    }
    ul.hidden = !fallen.length || !!album.length; // the photos say it better
    const m = Math.floor(res.time / 60);
    const s = Math.floor(res.time % 60);
    $('endStats').textContent = `${Math.round(round.road.climb)} m ${round.dir > 0 ? 'up' : 'down'} in ${m}:${String(s).padStart(2, '0')}, top speed ${Math.round(res.topSpeed * 3.6)} km/h${res.maxAir > 0.3 ? `, ${res.maxAir.toFixed(1)} s in the air` : ''}${res.saved ? `, ${res.saved} climbed back in` : ''}${res.recoveries ? `, pushed out ${res.recoveries}×` : ''}.${res.applause ? ` Applause ${res.applause.toLocaleString('en')}${rec?.loudest ? ', your most here' : ''}.` : ''}`;
    $('endClap').textContent = res.applause ? `Applause ${res.applause.toLocaleString('en')}${rec?.loudest ? ', your most here' : ''}.` : '';
    $('swap').textContent = res.win ? 'Drive back' : 'New road';
    $('fresh').hidden = !res.win;
    // delivered: on to the next. Not delivered: the same road owes you one.
    $('again').classList.toggle('main', !res.win);
    $('swap').classList.toggle('main', !!res.win);
    this.hudT = 0; // the card is in the way of the bubbles now
    this.show('end');
    $('end').scrollTop = $('end').firstElementChild.scrollTop = 0; // the title first, also after somebody scrolled down
    $(res.win ? 'swap' : 'again').focus({ preventScroll: true, focusVisible: !!pad });
  }
}
