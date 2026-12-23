import * as THREE from 'three';
import { CONFIG, SURF, SURFACE_NAMES } from './config.js';
import { clamp } from './util.js';
import { STATE } from './Passengers.js';

const $ = (id) => document.getElementById(id);
const V = new THREE.Vector3();
const NAMES = { up: ['Marcala', 'Cabañas'], down: ['Cabañas', 'Marcala'] };

const WIN_TITLES = ['¡Llegamos!', '¡Servidos!', '¡Qué chofer!'];
const LOSE_TITLES = ['Casi, casi', 'Llegó medio pueblo', 'Hubo derrames'];
const ALL_GONE = ['Se vació la paila', 'Carga perdida'];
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

export class UI {
  constructor() {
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
  }
  hud(on) {
    $('hud').hidden = !on;
  }

  best(scores) {
    const t = (d) => (scores[d] ? `Best: ${scores[d]} delivered${scores.stars?.[d] ? ' ' + '★'.repeat(scores.stars[d]) : ''}` : 'No deliveries yet');
    $('bestUp').textContent = t('up');
    $('bestDown').textContent = t('down');
  }

  attach(round) {
    this.round = round;
    const [a, b] = NAMES[round.direction];
    $('destName').textContent = b;
    $('routeA').textContent = a;
    $('routeB').textContent = b;
    $('need').textContent = `Need ${round.target} in ${b}`;
    const pips = $('pips');
    pips.textContent = '';
    this.pips = round.passengers.list.map((p, i) => {
      const e = document.createElement('i');
      e.style.setProperty('--c', p.rig.def.color);
      if (i === round.target - 1) e.className = 'mark';
      pips.append(e);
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
      $('tumbleWhy').textContent = p.type === 'mother' ? why.replace(/^gets/, 'get').replace(/^is /, 'are ').replace(/^has /, 'have ') : why;
      if (left === round.target - 1) this.tip(`Below ${round.target}. Slow down and let them climb back in`, 3, true, () => round.passengers.aboard < round.target);
    });
    bus.on('say', ({ who, es, en, pos, life, yell }) => this.say(es, pos, life, yell, en, who === 'driver' ? 'driver' : ''));
    bus.on('chase', () => {
      if (!this.taught) this.tip('Slow down! They each get one second chance', 3, true, () => round.passengers.running.length > 0);
      if (!this.demo) this.taught = true;
    });
    bus.on('back', () => this.set('need', ''));
    bus.on('bus', () => this.tip('The bus just passed you. It has seats.', 2.6));
    bus.on('empty', () => this.tip('Everybody is out. Wait for them!', 3, true, () => !round.passengers.aboard));
    bus.on('caught', ({ p }) => this.say('¡Uf!', () => (p.state === STATE.RIDING ? p.body.position : null), 0.9));
    bus.on('animal', ({ pos, text }) => text && this.say(text, () => pos, 1.9, false, '', 'beast'));
    bus.on('downpour', () => this.tip('¡Aguacero! The road just got slippery', 2.4));
    bus.on('rockfall', () => this.tip('¡Derrumbe! Rocks on the road', 1.8));
    bus.on('shortcut', ({ metres }) => this.tip(`¡Atajo! Skipped ${metres} m of road`, 2.4));
    bus.on('recover', () => this.tip('Everybody pushed. Nobody is happy.', 2));
  }

  /** Messages about the drive: silent while the bot drives behind the menu. */
  tip(text, secs, rule = false, still) {
    if (!this.demo) this.toast(text, secs, rule, still);
  }
  /** One at a time, each long enough to read. Rules of the game wait their turn; chatter is dropped. */
  toast(text, secs = 2, rule = true, still = () => true) {
    if (this.toastT > 0.2) {
      if (rule && text !== $('toast').textContent && this.queue.length < 2 && !this.queue.some((q) => q[0] === text)) this.queue.push([text, secs, true, still]);
      return;
    }
    const t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    this.toastT = Math.max(secs, 1 + text.split(' ').length * 0.3);
    this._clear();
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
    $('toast').classList.remove('on');
    for (const b of this.bubbles) b.el.remove();
    this.bubbles = [];
  }

  say(text, where, life = 1.4, yell = false, sub = '', kind = '') {
    if (this.demo) return; // nobody talks behind the menu
    if (this.bubbles.some((b) => b.text === text)) return; // one person saying it is enough
    if (this.bubbles.length > 2) {
      // make room: a short noise goes before a sentence somebody may still be reading
      const i = Math.max(0, this.bubbles.findIndex((b) => !b.sub));
      this.bubbles.splice(i, 1)[0].el.remove();
    }
    const el = document.createElement('div');
    el.className = `bubble ${yell ? 'yell' : ''} ${kind}`;
    el.textContent = text;
    if (sub) {
      const e = document.createElement('small');
      e.textContent = sub;
      el.append(e);
    }
    el.style.opacity = 0;
    this.root.append(el);
    this.bubbles.push({ text, sub, el, where, life, t: 0, w: el.offsetWidth, h: el.offsetHeight });
  }

  set(id, text) {
    if (this.last[id] !== text) {
      this.last[id] = text;
      $(id).textContent = text;
    }
  }

  update(dt, camera, w, h) {
    // no room for both: the message waits until the replay is over
    const wait = h < CONFIG.controls.CRAMPED && w > h && !$('tumble').hidden;
    $('toast').classList.toggle('wait', wait);
    if (this.toastT > 0 && !wait && (this.toastT -= dt) <= 0) {
      $('toast').classList.remove('on');
      const next = (this.queue || []).findIndex((q) => q[3]()); // skip advice that has gone stale
      if (next >= 0) this.toast(...this.queue.splice(0, next + 1).pop());
      else this.queue = [];
    }
    const placed = [];
    // bubbles keep clear of the message box and the replay picture
    if (!(this.hudT > 0)) {
      this.hudT = 1; // these hardly ever move
      this.fixed = [...document.querySelectorAll('#hud .count, #hud .dest')].map((e) => e.getBoundingClientRect()).filter((q) => q.width).map((q) => ({ x: q.left + q.width / 2, y: q.top, w: q.width, h: q.height }));
      const q = $('touch').querySelector('.small').getBoundingClientRect(); // the drawn controls, when they are there
      this.floor = q.height ? q.top - 10 : h - 14;
    }
    this.hudT -= dt;
    placed.push(...this.fixed);
    for (const id of ['toast', 'tumble']) {
      const e = $(id);
      if (id === 'toast' ? this.toastT > 0 : !e.hidden) {
        const q = e.getBoundingClientRect();
        if (q.width) placed.push({ x: q.left + q.width / 2, y: q.top, w: q.width, h: q.height });
      }
    }
    // what people on the truck say goes above all their heads, so nobody is covered
    const tb = this.round?.truck.body.position;
    let crown = 0;
    if (tb) {
      V.set(tb.x, tb.y + 2.5, tb.z).project(camera);
      crown = (-V.y * 0.5 + 0.5) * h;
    }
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
      const x = clamp(lost ? w * 0.42 : (V.x * 0.5 + 0.5) * w, b.w / 2 + 8, w - b.w / 2 - 8);
      if (lost !== b.lost) b.el.classList.toggle('lost', (b.lost = lost));
      let y = lost ? this.floor - b.h : clamp((-V.y * 0.5 + 0.5) * h - b.h - 8, 90, low);
      if (!lost && b.sub && tb && Math.hypot(b.p.x - tb.x, b.p.z - tb.z) < 3.6) y = clamp(Math.min(y, crown - b.h - 6), 90, low);
      // the nearest free spot above or below whatever else is in that column
      const col = placed.filter((o) => Math.abs(o.x - x) < (o.w + b.w) / 2 + 4);
      const free = (at) => at >= 6 && at + b.h <= h - 6 && col.every((o) => at >= o.y + o.h + 4 || at + b.h <= o.y - 4);
      if (!free(y)) {
        const spots = col.flatMap((o) => [o.y - b.h - 8, o.y + o.h + 8]).filter(free);
        const now = b.sy ?? y; // stay on the side it is already on
        if (spots.length) y = spots.reduce((m, c) => (Math.abs(c - now) < Math.abs(m - now) ? c : m));
      }
      // glide instead of jumping about, so the words can be read
      b.sx = b.sx === undefined ? x : b.sx + (x - b.sx) * Math.min(1, dt * 12);
      b.sy = b.sy === undefined ? y : b.sy + (y - b.sy) * Math.min(1, dt * 12);
      placed.push({ x, y, w: b.w, h: b.h });
      const pop = Math.min(1, b.t * 9);
      const s = pop < 1 ? 0.6 + pop * 0.5 : 1;
      b.el.style.opacity = b.t > b.life - 0.2 ? (b.life - b.t) * 5 : 1;
      b.el.style.transform = `translate(${(b.sx - b.w / 2).toFixed(1)}px,${b.sy.toFixed(1)}px) scale(${s.toFixed(2)})`;
    }
    this.bubbles = this.bubbles.filter((b) => !b.dead);

    const r = this.round;
    if (!r || $('hud').hidden) return;
    const n = r.passengers.aboard;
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
    const chasers = r.passengers.running.filter((p) => p.run.d < 45);
    const chasing = chasers.length;
    const label = this.last.chase + $('chase').hidden;
    $('chase').hidden = !chasing;
    if (chasing) {
      const near = Math.min(...chasers.map((p) => (p.state === STATE.CLIMBING ? 0 : p.run.d)));
      const slow = r.truck.absSpeed < CONFIG.chase.BOARD_SPEED;
      this.set('chase', !slow ? `${chasing} running behind you. Slow down!` : near < 4 ? 'Climbing back in…' : `${chasing} running, ${Math.round(near / 5) * 5 || 5} m back. Wait!`);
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
    $('revs').setAttribute('d', `M${q(0.62)} A80 80 0 0 0 ${q(e)}`.replace('A80 80 0 0 0', 'A80 80 0 0 1'));
    const s = r.truck.surface;
    if (this.last.surf !== s) {
      this.last.surf = s;
      const S = CONFIG.surfaces[SURFACE_NAMES[s]];
      $('surface').querySelector('span').textContent = S.label;
      $('surface').querySelector('i').style.background = S.color;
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
    if (!(b?.tagName === 'BUTTON' || b?.type === 'checkbox') || !b.offsetParent || !b.closest('.screen')) return false;
    b.click();
    return true;
  }

  help(on, flipped, pad) {
    const h = $('help');
    h.hidden = !on;
    if (!on) return;
    const key = pad ? '<i class="face f3"></i>' : '<kbd>R</kbd>';
    const html = !pad && document.body.classList.contains('touching') ? 'Stuck? Tap <b>Rescue</b>' : `${flipped ? 'Upside down. ' : 'Stuck? '}${key} back on the road`;
    if (html !== this.last.help) h.innerHTML = this.last.help = html;
  }
  rescue(on) {
    $('rescue').hidden = !on;
  }

  end(res, round, isBest) {
    const [a, b] = NAMES[round.direction];
    const pick = (l) => l[(round.seed + res.aboard) % l.length];
    $('endRoute').textContent = `${a} → ${b}, ${Math.round(round.road.climb)} m of ${round.dir > 0 ? 'climbing' : 'falling'}`;
    $('endTitle').textContent = !res.arrived ? pick(ALL_GONE) : res.win ? (res.aboard === res.total ? '¡Llegaron todos!' : pick(WIN_TITLES)) : pick(LOSE_TITLES);
    $('endScore').textContent = res.delivered;
    $('endOf').textContent = `of ${res.total} delivered. Needed ${res.target}.`;
    $('endLine').textContent = !res.arrived
      ? 'The truck is empty. Technically it handles much better now.'
      : isBest
        ? 'New best delivery on this road!'
        : res.aboard === res.total && !res.saved
          ? 'Not one person fell out. Nobody will believe you.'
          : res.win
            ? 'Enough people arrived to call it a bus service.'
            : `${res.target - res.aboard} more and it would have counted.`;
    const st = $('endStars');
    st.textContent = '';
    ['Enough arrived', 'Everybody arrived', 'Beat the bus'].forEach((t, i) => {
      const li = document.createElement('li');
      li.className = res.stars[i] ? 'got' : '';
      li.textContent = t;
      st.append(li);
    });
    const ul = $('endFallen');
    ul.textContent = '';
    const fallen = res.fallen.slice().sort((x, y) => x.fallTime - y.fallTime);
    const zoom = +getComputedStyle(document.querySelector('#end .card')).zoom || 1; // larger on a television
    const room = innerHeight / zoom < 820 ? 3 : 5; // the buttons must stay on the screen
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
    $('endStats').textContent = `${m}:${String(s).padStart(2, '0')} on the road, top speed ${Math.round(res.topSpeed * 3.6)} km/h${res.maxAir > 0.3 ? `, ${res.maxAir.toFixed(1)} s in the air` : ''}${res.saved ? `, ${res.saved} climbed back in` : ''}${res.recoveries ? `, pushed out ${res.recoveries}×` : ''}`;
    $('swap').textContent = `Drive back to ${a}`;
    this.show('end');
    $('again').focus({ preventScroll: true });
  }
}
