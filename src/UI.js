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
    $('tumble').hidden = true;
    $('help').hidden = true;
    const bus = round.bus;
    bus.on('fall', ({ p, text }) => {
      this.say(text, () => p.rag && !p.rag.gone && p.rag.bodies.head.position, 1.7, true);
      const c = $('count');
      c.classList.remove('bump');
      void c.offsetWidth;
      c.classList.add('bump');
      const left = round.passengers.aboard;
      const why = EXITS[(round.seed + p.id + (p.falls || 0) * 3) % EXITS.length];
      // two people, plural verb
      $('tumbleWhy').textContent = p.type === 'mother' ? why.replace(/^gets/, 'get').replace(/^is /, 'are ').replace(/^has /, 'have ') : why;
      if (left === round.target - 1) this.tip(`Below ${round.target}. Slow down and let them climb back in`, 3);
    });
    bus.on('say', ({ es, en, pos, life }) => this.say(es, pos, life + 0.4, false, en));
    bus.on('chase', () => {
      if (!this.taught) this.tip('Slow down! Everyone gets one second chance', 3);
      if (!this.demo) this.taught = true;
    });
    bus.on('back', () => this.set('need', ''));
    bus.on('bus', () => this.tip('The bus just passed you. It has seats.', 2.6));
    bus.on('empty', () => this.tip('Everybody is out. Wait for them!', 3));
    bus.on('wobble', ({ p, text }) => this.say(text, () => (p.state === STATE.RIDING ? p.body.position : null), 1.1));
    bus.on('caught', ({ p }) => this.say('¡Uf!', () => (p.state === STATE.RIDING ? p.body.position : null), 0.9));
    bus.on('gotup', ({ p, text }) => this.say(text, () => p.standPos, 2.6));
    bus.on('shout', ({ pos, text }) => this.say(text, () => pos, 1.5));
    bus.on('donkey', ({ pos, text }) => this.say(text, () => pos, 1.3));
    bus.on('motocrash', ({ rag, text }) => this.say(text, () => !rag.gone && rag.bodies.head.position, 1.8, true));
    bus.on('downpour', () => this.tip('¡Aguacero! The road just got slippery', 2.4));
    bus.on('rockfall', () => this.tip('¡Derrumbe! Rocks on the road', 1.8));
    bus.on('shortcut', ({ metres }) => this.tip(`¡Atajo! Skipped ${metres} m of road`, 2.4));
    bus.on('recover', () => this.tip('Everybody pushed. Nobody is happy.', 2));
  }

  /** Messages about the drive: silent while the bot drives behind the menu. */
  tip(text, secs) {
    if (!this.demo) this.toast(text, secs);
  }
  toast(text, secs = 2) {
    const t = $('toast');
    t.textContent = text;
    t.classList.add('on');
    this.toastT = secs;
  }

  say(text, where, life = 1.4, yell = false, sub = '') {
    if (this.bubbles.some((b) => b.text === text)) return; // one person saying it is enough
    if (this.bubbles.length > 3) this.bubbles.shift().el.remove();
    const el = document.createElement('div');
    el.className = yell ? 'bubble yell' : 'bubble';
    el.textContent = text;
    if (sub) {
      const e = document.createElement('small');
      e.textContent = sub;
      el.append(e);
    }
    el.style.opacity = 0;
    this.root.append(el);
    this.bubbles.push({ text, el, where, life, t: 0, w: el.offsetWidth, h: el.offsetHeight });
  }

  set(id, text) {
    if (this.last[id] !== text) {
      this.last[id] = text;
      $(id).textContent = text;
    }
  }

  update(dt, camera, w, h) {
    if (this.toastT > 0 && (this.toastT -= dt) <= 0) $('toast').classList.remove('on');
    const placed = [];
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
      if (V.z > 1) {
        b.el.style.opacity = 0;
        continue;
      }
      const x = clamp((V.x * 0.5 + 0.5) * w, b.w / 2 + 8, w - b.w / 2 - 8);
      let y = clamp((-V.y * 0.5 + 0.5) * h - b.h - 8, 90, h - 230);
      for (const o of placed) if (Math.abs(o.x - x) < (o.w + b.w) / 2 && Math.abs(o.y - y) < b.h) y = o.y - b.h - 3;
      placed.push({ x, y, w: b.w });
      const pop = Math.min(1, b.t * 9);
      const s = pop < 1 ? 0.6 + pop * 0.5 : 1;
      b.el.style.opacity = b.t > b.life - 0.2 ? (b.life - b.t) * 5 : 1;
      b.el.style.transform = `translate(${(x - b.w / 2).toFixed(1)}px,${y.toFixed(1)}px) scale(${s.toFixed(2)})`;
    }
    this.bubbles = this.bubbles.filter((b) => !b.dead);

    const r = this.round;
    if (!r || $('hud').hidden) return;
    const n = r.passengers.aboard;
    this.set('aboard', String(n));
    $('count').classList.toggle('ok', n >= r.target);
    $('count').classList.toggle('short', n < r.target);
    // pips fill from the left with people still aboard so the target line always reads
    const list = r.passengers.list;
    const on = list.filter((p) => p.state === STATE.RIDING || p.state === STATE.SLIPPING);
    this.pips.forEach((e, i) => {
      const p = on[i];
      e.classList.toggle('out', !p);
      e.classList.toggle('wob', !!p && p.stability < 0.4);
      if (p) e.style.setProperty('--c', p.rig.def.color);
    });
    const chasing = r.passengers.running.filter((p) => p.run.d < 45).length;
    $('chase').hidden = !chasing;
    if (chasing) this.set('chase', r.truck.absSpeed < CONFIG.chase.BOARD_SPEED ? 'Climbing back in…' : `${chasing} running behind you. Slow down!`);
    this.set('need', `Need ${r.target} in ${NAMES[r.direction][1]}`);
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
    const all = [...document.querySelectorAll('.screen:not([hidden]) button')].filter((b) => b.offsetParent);
    if (!all.length) return;
    const i = all.indexOf(document.activeElement);
    all[i < 0 ? 0 : (i + d + all.length) % all.length].focus({ focusVisible: true });
  }
  press() {
    const b = document.activeElement;
    if (b?.tagName !== 'BUTTON' || !b.offsetParent || !b.closest('.screen')) return false;
    b.click();
    return true;
  }

  help(on, flipped, pad) {
    const h = $('help');
    h.hidden = !on;
    if (on) h.innerHTML = matchMedia('(pointer: coarse)').matches ? 'Stuck? Tap <b>Rescue</b>' : `${flipped ? 'Upside down. ' : 'Stuck? '}<kbd>${pad ? 'Y' : 'R'}</kbd> back on the road`;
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
        : res.aboard === res.total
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
    const room = innerHeight < 820 ? 3 : 5; // the buttons must stay on the screen
    fallen.slice(0, room).forEach((p, i) => {
      const li = document.createElement('li');
      const n = document.createElement('span');
      n.textContent = p.name;
      const w = document.createElement('span');
      w.textContent = p.run && !p.gaveUp ? 'is still running.' : p.type === 'mother' ? 'are fine. The baby loved it.' : PLACES[(round.seed + i * 3) % PLACES.length];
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
