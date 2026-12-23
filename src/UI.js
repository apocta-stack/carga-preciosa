import * as THREE from 'three';
import { CONFIG, SURF, SURFACE_NAMES } from './config.js';
import { clamp } from './util.js';
import { STATE } from './Passengers.js';

const $ = (id) => document.getElementById(id);
const V = new THREE.Vector3();
const NAMES = { up: ['Marcala', 'Cabañas'], down: ['Cabañas', 'Marcala'] };

const WIN_TITLES = [['¡Llegamos!', 'We made it!'], ['¡Servidos!', 'Delivered, more or less!'], ['¡Qué chofer!', 'What a driver!']];
const LOSE_TITLES = [['Casi, casi', 'Almost, almost'], ['Medio pueblo', 'Half the town made it'], ['Hubo derrames', 'There were spills']];
const WINS = [
  'Enough people arrived to call it a bus service.',
  'The hen gives it two out of five.',
  'They are already discussing who drives next time.',
  'The brakes would like to be mentioned.',
  'Legally, this was a drive.',
  'Everyone who arrived has arrived.',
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
    for (const s of ['start', 'loading', 'pause', 'end']) $(s).hidden = s !== name;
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
  }

  attach(round) {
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
    this.queue = [];
    $('tumble').hidden = true;
    $('help').hidden = true;
    const bus = round.bus;
    bus.on('fall', ({ p }) => {
      const c = $('count');
      c.classList.remove('bump');
      void c.offsetWidth;
      c.classList.add('bump');
      const left = round.passengers.aboard;
      const why = EXITS[(round.seed + p.id + (p.falls || 0) * 3) % EXITS.length];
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
    bus.on('bus', () => this.tip('The bus just passed you. It has seats.', 2.6));
    bus.on('empty', () => round.passengers.hopeful && this.tip('Everybody is out. Wait for them!', 3, true, () => !round.passengers.aboard));
    bus.on('caught', ({ p }) => this.say('¡Uf!', () => (p.state === STATE.RIDING ? p.body.position : null), 0.9));
    bus.on('animal', ({ pos, text }) => text && this.say(text, () => pos, 1.9, false, '', 'beast'));
    bus.on('downpour', () => this.tip('¡Aguacero! The road just got slippery', 2.4));
    bus.on('rockfall', () => this.tip('¡Derrumbe! Rocks on the road', 1.8));
    bus.on('shortcut', ({ metres }) => this.tip(`¡Atajo! Skipped ${metres} m of road`, 2.4));
    bus.on('recover', () => this.tip('Everybody pushed. Nobody is happy.', 2));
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
    for (const id of ['toast', 'tumble', 'chase', 'rescue']) {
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
    let crown = h;
    if (crew.length) {
      const xs = crew.map((q) => q.x);
      crown = Math.min(...crew.map((q) => q.y)) - 6;
      placed.push({ x: (Math.min(...xs) + Math.max(...xs)) / 2, y: crown, w: Math.max(...xs) - Math.min(...xs) + 24, h: Math.max(...crew.map((q) => q.y)) - crown });
    }
    const tb = this.round?.truck.body.position;
    for (const b of this.bubbles) {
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
      placed.push({ x, y, w: b.w, h: b.h });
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
      this.set('chase', !slow ? `${chasing} running behind you${this.hopeless ? '' : '. Slow down!'}` : near < 4 ? 'Climbing back in…' : `${chasing} running, ${Math.round(near / 5) * 5 || 5} m back. Wait!`);
    }
    if (label !== this.last.chase + $('chase').hidden) this._clear();
    // no pretending: once too many have gone home, say so, and let the player enjoy the rest
    if (!this.hopeless && !r.finished && r.passengers.reachable < r.target) {
      this.hopeless = true;
      this.tip('Too many went home. Finish with style!', 3, true);
    }
    this.set('need', this.hopeless ? 'Too few left. Enjoy the ride' : `Need ${r.target} in ${NAMES[r.direction][1]}`);
    $('routeBus').style.left = (r.busProgress * 100).toFixed(1) + '%';
    this.set('speed', String(Math.round(r.truck.absSpeed * 3.6)));
    // an old needle: it swings, it overshoots, it trembles with the engine
    const goal = dialAngle(r.truck.absSpeed * 3.6);
    this.nv = (this.nv || 0) + ((goal - (this.na ?? goal)) * 130 - (this.nv || 0) * 13) * Math.min(dt, 0.03);
    this.na = (this.na ?? goal) + this.nv * Math.min(dt, 0.03);
    $('needle').setAttribute('transform', `rotate(${((this.na + Math.sin(performance.now() * 0.05) * 0.008 * r.truck.rpm) * 57.296).toFixed(2)} 100 100)`);
    const e = 0.62 * (1 - clamp(r.truck.rpm, 0.02, 1) * 2);
    const q = (a) => `${(100 + Math.sin(Math.PI + a) * 80).toFixed(1)} ${(100 - Math.cos(Math.PI + a) * 80).toFixed(1)}`;
    $('revs').setAttribute('d', `M${q(0.62)} A80 80 0 0 0 ${q(e)}`);
    const s = r.truck.surface;
    const wet = r.weather.rain > 0.12;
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

  end(res, round, isBest, pad) {
    const [a, b] = NAMES[round.direction];
    const pick = (l) => l[(round.seed + res.aboard) % l.length];
    $('endRoute').textContent = `${a} to ${b}`;
    const alone = res.arrived && !res.aboard;
    const [title, english] = !res.arrived || alone ? pick(ALL_GONE) : res.win ? (res.aboard === res.total ? ['¡Llegaron todos!', 'Everybody made it!'] : pick(WIN_TITLES)) : pick(LOSE_TITLES);
    $('endTitle').textContent = title;
    $('endEnglish').textContent = english;
    $('endScore').textContent = res.delivered;
    $('endOf').textContent = `of ${res.total} delivered. Needed ${res.target}.`;
    $('endLine').textContent = !res.arrived
      ? 'The truck is empty. Technically it handles much better now.'
      : alone
        ? 'The truck arrived. Nobody else did.'
      : isBest
        ? 'New best delivery on this road!'
        : res.aboard === res.total && !res.saved
          ? 'Not one person fell out. Nobody will believe you.'
          : res.win
            ? WINS[(this.wins = (this.wins ?? round.seed) + 1) % WINS.length]
            : `${res.target - res.aboard === 1 ? 'One' : res.target - res.aboard} more and it would have counted.`;
    $('endStamp').textContent = res.win ? 'ENTREGADO' : 'INCOMPLETO';
    $('end').classList.toggle('won', !!res.win);
    const st = $('endStars');
    st.textContent = '';
    ['Enough arrived', 'Everybody arrived', 'Beat the\u00a0bus'].forEach((t, i) => {
      const li = document.createElement('li');
      li.className = res.stars[i] ? 'got' : '';
      li.innerHTML = STAR;
      li.append(Object.assign(document.createElement('span'), { textContent: t }));
      st.append(li);
    });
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
      w.textContent = p.chasing ? 'is still running.' : p.type === 'mother' ? 'are fine. The baby loved it.' : PLACES[(round.seed + i * 3) % PLACES.length];
      li.append(n, w);
      ul.append(li);
    });
    if (fallen.length > room) {
      const li = document.createElement('li');
      li.textContent = `and ${fallen.length - room} more, all walking`;
      ul.append(li);
    }
    ul.hidden = !fallen.length;
    const m = Math.floor(res.time / 60);
    const s = Math.floor(res.time % 60);
    $('endStats').textContent = `${Math.round(round.road.climb)} m ${round.dir > 0 ? 'up' : 'down'} in ${m}:${String(s).padStart(2, '0')}, top speed ${Math.round(res.topSpeed * 3.6)} km/h${res.maxAir > 0.3 ? `, ${res.maxAir.toFixed(1)} s in the air` : ''}${res.saved ? `, ${res.saved} climbed back in` : ''}${res.recoveries ? `, pushed out ${res.recoveries}×` : ''}`;
    $('swap').textContent = 'Drive back';
    this.hudT = 0; // the card is in the way of the bubbles now
    this.show('end');
    $('again').focus({ preventScroll: true, focusVisible: !!pad });
  }
}
