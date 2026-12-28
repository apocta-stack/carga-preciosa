import { clamp, damp } from './util.js';
import { CONFIG } from './config.js';

const C = CONFIG.controls;

/** Keyboard, gamepad and touch, all reduced to { steer, throttle, handbrake } plus one-shot actions. */
const DRIVE = {
  KeyW: 'up',
  ArrowUp: 'up',
  KeyS: 'down',
  ArrowDown: 'down',
  KeyA: 'left',
  ArrowLeft: 'left',
  KeyD: 'right',
  ArrowRight: 'right',
  Space: 'brake',
};
const ACTIONS = { KeyH: 'horn', KeyR: 'recover', KeyT: 'over', KeyM: 'mute', KeyP: 'pause', Escape: 'pause', Enter: 'confirm' };

export class Input {
  constructor() {
    this.held = new Set();
    this.touch = new Set();
    this.queue = [];
    this.state = { steer: 0, throttle: 0, handbrake: false };
    this.padPrev = [];
    this.device = 'keys'; // what the player used last: 'keys', 'touch' or 'pad'
    this.last = 'keys'; // and before the controller
    this.releases = [];
    this.rests = {};
    this.padId = null; // which controller is in use
    this.turn = 0; // how far the thumb has turned the wheel on the screen, -1 to 1
    this.fromPad = false; // the finger went down on the drawn wheel or pedals
    this.guard = 0; // until this time, Space and the A button do nothing in menus
    this.driving = false; // while true, driving keys never scroll or click the page
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey) {
        this.held.clear(); // a Mac never reports letting go of a key while Cmd is down
        return;
      }
      this.onGesture?.();
      const d = DRIVE[e.code];
      // the handbrake must not press "Play again" on the card that has just appeared
      // the same for Enter: a second press, or a long one, must not skip a card that only just appeared
      if (/Enter$/.test(e.code) && !this.driving && (e.repeat || performance.now() < this.guard)) return e.preventDefault();
      if (e.code === 'Space' && !this.driving && (e.repeat || performance.now() < this.guard)) {
        e.preventDefault();
        this.eatSpace = true;
        return;
      }
      if (d) {
        if (this.driving) {
          e.preventDefault();
          this.held.add(e.code);
        }
      } else if (ACTIONS[e.code] && !e.repeat) {
        // Enter on a focused button belongs to the button
        if (e.code === 'Enter' && document.activeElement?.tagName === 'BUTTON') return;
        this.queue.push(ACTIONS[e.code]);
      }
      this.use('keys');
    });
    addEventListener('keyup', (e) => {
      const d = DRIVE[e.code];
      if (e.code === 'Space' && this.eatSpace) {
        e.preventDefault();
        this.eatSpace = false;
      }
      if (d) this.held.delete(e.code);
    });
    // a finger on the screen brings the drawn controls back
    addEventListener('pointerdown', (e) => e.pointerType === 'touch' && this.use('touch'));
    // a finger still busy with the pedals must not press whatever appears under it
    addEventListener(
      'click',
      (e) => {
        const now = performance.now();
        if (!e.isTrusted || !e.detail || (!(this.fromPad && !e.target.closest?.('#touch')) && (this.device !== 'touch' || now > this.guard))) return;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
    addEventListener('pointerdown', (e) => (this.fromPad = !!e.target.closest?.('#touch')), true);
    const clear = () => this.clear();
    addEventListener('blur', clear);
    document.addEventListener('visibilitychange', () => document.hidden && clear());
  }

  use(device) {
    this.device = device;
    if (device !== 'pad') this.last = device;
  }

  clear() {
    this.held.clear();
    for (const release of this.releases) release();
    this.touch.clear();
    this.turn = 0;
    this.state.steer = 0;
    this.state.throttle = 0;
    this.state.handbrake = false;
  }

  bindTouch(root) {
    for (const el of root.querySelectorAll('[data-key]')) {
      const k = el.dataset.key;
      if (el.closest('.wheel')) continue;
      const fingers = new Set(); // a palm may rest where the thumb already is
      const on = (e) => {
        e.preventDefault();
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('on');
        fingers.add(e.pointerId);
        if (k === 'recover') this.queue.push(k);
        else if (k !== 'pause') this.touch.add(k);
      };
      const release = () => {
        fingers.clear();
        el.classList.remove('on');
        this.touch.delete(k);
      };
      const off = (e) => {
        if (!fingers.delete(e.pointerId)) return;
        // on the way up; the click that follows does not count (fromPad), however late: the card opens under this very finger
        if (k === 'pause' && e.type === 'pointerup') {
          this.queue.push(k);
        }
        if (!fingers.size) release();
      };
      el.addEventListener('pointerdown', on);
      for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(n, off);
      this.releases.push(release);
    }
    this._bindWheel(root.querySelector('.wheel'));
  }

  /** The steering wheel: touch either side, or slide across it. Further out turns more. The hub is the horn. */
  _bindWheel(wheel) {
    this.wheel = wheel;
    const fingers = new Map(); // finger -> how far it turns, or null while it is on the horn
    const show = () => {
      // the finger that arrived last steers; when it leaves, the one still there does
      const turns = [...fingers.values()].filter((v) => v !== null);
      this.turn = turns.length ? turns[turns.length - 1] : 0;
      for (const [k, on] of [['left', this.turn > 0], ['right', this.turn < 0]]) {
        wheel.classList.toggle(k, on);
        on ? this.touch.add(k) : this.touch.delete(k);
      }
      wheel.classList.toggle('honk', [...fingers.values()].includes(null));
    };
    const move = (e) => {
      if (!fingers.has(e.pointerId)) return;
      const r = wheel.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) / r.width;
      if (fingers.get(e.pointerId) === null && Math.abs(x) < 0.2) return; // still on the horn
      const far = clamp((Math.abs(x) - C.WHEEL_DEAD) / C.WHEEL_REACH, 0, 1);
      fingers.set(e.pointerId, far ? -Math.sign(x) * (C.WHEEL_MIN + (1 - C.WHEEL_MIN) * far ** C.WHEEL_CURVE) : 0);
      show();
    };
    wheel.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      wheel.setPointerCapture?.(e.pointerId);
      if (e.target.dataset?.key === 'horn') {
        fingers.set(e.pointerId, null);
        this.queue.push('horn');
        show();
      } else {
        fingers.set(e.pointerId, 0);
        move(e);
      }
    });
    wheel.addEventListener('pointermove', move);
    const off = (e) => fingers.delete(e.pointerId) && show();
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) wheel.addEventListener(n, off);
    this.releases.push(() => {
      fingers.clear();
      show();
    });
  }

  get padActive() {
    return this.device === 'pad';
  }

  /** A browser may refuse controllers outright (some embedded pages do), and may list ones nobody is holding. */
  _findPad() {
    let list = [];
    try {
      list = [...(navigator.getGamepads?.() || [])].filter((p) => p?.connected);
    } catch {
      return null;
    }
    // sim pedals and flight sticks also show up here, with their buttons anywhere: a real controller goes first
    const real = list.filter((p) => p.mapping === 'standard');
    if (real.length) list = real;
    // the others may rest at -1, so what counts is how far they have moved since they were first seen
    const rest = (p) => {
      if (p.mapping === 'standard') return 0;
      if (this.rests[p.index]?.id !== p.id) this.rests[p.index] = { id: p.id, axes: [...p.axes], buttons: p.buttons.map((b) => b.value) };
      const r = this.rests[p.index];
      // first seen with the stick already pushed: once it has been let go for a moment, that is its middle
      for (const i of [0, 1]) if (r.axes[i] && (r.still ??= [0, 0]) && (r.still[i] = Math.abs(p.axes[i]) < 0.1 ? r.still[i] + 1 : 0) > 8) r.axes[i] = 0;
      return r;
    };
    const busy = (p) => {
      const r = rest(p);
      return p.buttons.some((b, i) => (r ? Math.abs(b.value - r.buttons[i]) > 0.3 : b.pressed || b.value > 0.3)) || p.axes.slice(0, 2).some((a, i) => Math.abs(a - (r ? r.axes[i] : 0)) > 0.5);
    };
    const mine = list.find((p) => p.index === this.padId);
    if (!mine && this.padId !== null) {
      this.padId = null;
      this.padPrev = [];
      if (this.padActive) {
        this.queue.push('unplugged');
        this.device = this.last;
      }
    }
    // the one being used wins; another one takes over when it is touched and this one is not
    const next = mine && busy(mine) ? mine : list.find(busy) || mine || null;
    if (next && next.index !== this.padId) {
      this.padId = next.index;
      this.padPrev = [];
    }
    this.padRest = next ? rest(next) : 0;
    return next;
  }

  take() {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  update(dt) {
    const key = (k) => [...this.held].some((c) => DRIVE[c] === k); // two keys may mean the same thing
    const h = (k) => key(k) || this.touch.has(k);
    let steer = (key('left') ? 1 : 0) - (key('right') ? 1 : 0) || this.turn;
    let throttle = (h('up') ? 1 : 0) - (h('down') ? 1 : 0);
    let brake = h('brake');
    const p = (this.pad = this._findPad());
    if (p) {
      const r = this.padRest;
      const down = (i) => !!p.buttons[i]?.pressed;
      const axis = (i) => {
        const v = (p.axes[i] || 0) - (r ? r.axes[i] || 0 : 0);
        return Math.sign(v) * clamp((Math.abs(v) - C.STICK_DEAD) / (1 - C.STICK_DEAD), 0, 1);
      };
      const pull = (i) => p.buttons[i]?.value || (down(i) ? 1 : 0); // some triggers only say yes or no
      const ax = axis(0);
      const ay = axis(1);
      const gas = pull(7);
      const rev = pull(6);
      const dl = down(14) ? 1 : 0;
      const dr = down(15) ? 1 : 0;
      // a worn stick that leans a little must not take the wheel from a thumb or a key
      // any button at all wakes the controller and brings up its hints
      const woke = !r && !this.padActive && p.buttons.some((b) => b.pressed);
      if (woke || Math.abs(ax) > 0.3 || gas > 0.15 || rev > 0.15 || dl || dr) this.use('pad');
      if (this.padActive) {
        steer = steer || -Math.sign(ax) * Math.abs(ax) ** C.STICK_CURVE + dl - dr;
        throttle = throttle || gas - rev;
        brake = brake || down(0);
      }
      const press = (i, name) => {
        const now = down(i);
        if (now && !this.padPrev[i]) {
          this.queue.push(name);
          this.use('pad');
          this.onGesture?.();
        }
        this.padPrev[i] = now;
      };
      // off the road, the same stick and pad move between buttons and turn the volume
      const nav = down(13) || ay > 0.6 ? 'next' : down(12) || ay < -0.6 ? 'prev' : dr || ax > 0.6 ? 'more' : dl || ax < -0.6 ? 'less' : null;
      if (nav && nav !== this.padNav && !this.driving) {
        this.queue.push(nav);
        this.use('pad');
      }
      this.padNav = nav;
      if (performance.now() < this.guard) this.padPrev[0] = true;
      press(0, 'confirm');
      press(1, this.driving ? 'horn' : 'back');
      press(3, 'recover');
      press(9, 'pause');
    }
    const s = this.state;
    // keyboards are on/off: ease them a little so tapping gives small corrections
    s.steer = damp(s.steer, steer, steer === 0 ? 16 : 11, dt);
    s.throttle = damp(s.throttle, throttle, 14, dt);
    if (Math.abs(s.throttle) < 0.02) s.throttle = 0;
    if (Math.abs(s.steer) < 0.01) s.steer = 0;
    s.handbrake = !!brake;
    if (this.wheel) {
      const deg = Math.round(-s.steer * C.WHEEL_LOOK);
      if (deg !== this.deg) this.wheel.style.setProperty('--turn', `${(this.deg = deg)}deg`);
    }
    return s;
  }

  rumble(strength, ms) {
    if (!this.padActive) return;
    this.pad?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch(() => {});
  }
}
