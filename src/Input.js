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
const ACTIONS = { KeyH: 'horn', KeyR: 'recover', KeyM: 'mute', KeyP: 'pause', Escape: 'pause', Enter: 'confirm' };

export class Input {
  constructor() {
    this.held = new Set();
    this.touch = new Set();
    this.queue = [];
    this.state = { steer: 0, throttle: 0, handbrake: false };
    this.padPrev = [];
    this.padActive = false;
    this.padId = null; // which controller is in use
    this.turn = 0; // how far the thumb has turned the wheel on the screen, -1 to 1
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
      if (e.code === 'Space' && !this.driving && (e.repeat || performance.now() < this.guard)) {
        e.preventDefault();
        this.eatSpace = true;
        return;
      }
      if (d) {
        if (this.driving) {
          e.preventDefault();
          this.held.add(d);
        }
      } else if (ACTIONS[e.code] && !e.repeat) {
        // Enter on a focused button belongs to the button
        if (e.code === 'Enter' && document.activeElement?.tagName === 'BUTTON') return;
        this.queue.push(ACTIONS[e.code]);
      }
      this.padActive = false;
    });
    addEventListener('keyup', (e) => {
      const d = DRIVE[e.code];
      if (e.code === 'Space' && this.eatSpace) {
        e.preventDefault();
        this.eatSpace = false;
      }
      if (d) this.held.delete(d);
    });
    // a finger on the screen brings the drawn controls back
    addEventListener('pointerdown', (e) => e.pointerType === 'touch' && (this.padActive = false));
    const clear = () => this.clear();
    addEventListener('blur', clear);
    document.addEventListener('visibilitychange', () => document.hidden && clear());
  }

  clear() {
    this.held.clear();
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
      const on = (e) => {
        e.preventDefault();
        el.setPointerCapture?.(e.pointerId);
        el.classList.add('on');
        if (['horn', 'recover', 'pause'].includes(k)) this.queue.push(k);
        else this.touch.add(k);
      };
      const off = () => {
        el.classList.remove('on');
        this.touch.delete(k);
      };
      el.addEventListener('pointerdown', on);
      el.addEventListener('pointerup', off);
      el.addEventListener('pointercancel', off);
      el.addEventListener('lostpointercapture', off);
    }
    this._bindWheel(root.querySelector('.wheel'));
  }

  /** The steering wheel: touch either side, or slide across it. Further out turns more. The hub is the horn. */
  _bindWheel(wheel) {
    this.wheel = wheel;
    let id = null;
    let honk = 0;
    const set = (x) => {
      this.turn = x;
      for (const [k, on] of [['left', x > 0], ['right', x < 0]]) {
        wheel.classList.toggle(k, on);
        on ? this.touch.add(k) : this.touch.delete(k);
      }
    };
    const move = (e) => {
      if (e.pointerId !== id) return;
      const r = wheel.getBoundingClientRect();
      const x = (e.clientX - r.left - r.width / 2) / r.width;
      if (honk && Math.abs(x) < 0.2) return; // still on the horn
      honk = 0;
      const far = clamp((Math.abs(x) - C.WHEEL_DEAD) / C.WHEEL_REACH, 0, 1);
      set(far ? -Math.sign(x) * (C.WHEEL_MIN + (1 - C.WHEEL_MIN) * far ** C.WHEEL_CURVE) : 0);
    };
    wheel.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      if (id !== null) return;
      id = e.pointerId;
      wheel.setPointerCapture?.(id);
      if (e.target.dataset?.key === 'horn') {
        honk = 1;
        this.queue.push('horn');
        wheel.classList.add('honk');
      } else move(e);
    });
    wheel.addEventListener('pointermove', move);
    const off = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      honk = 0;
      wheel.classList.remove('honk');
      set(0);
    };
    for (const n of ['pointerup', 'pointercancel', 'lostpointercapture']) wheel.addEventListener(n, off);
  }

  /** A browser may refuse controllers outright (some embedded pages do), and may list ones nobody is holding. */
  _pad() {
    let list = [];
    try {
      list = [...(navigator.getGamepads?.() || [])].filter((p) => p?.connected);
    } catch {
      return null;
    }
    const busy = (p) => p.buttons.some((b) => b.pressed || b.value > 0.3) || p.axes.slice(0, 2).some((a) => Math.abs(a) > 0.5);
    const mine = list.find((p) => p.index === this.padId);
    if (!mine && this.padId !== null) {
      this.padId = null;
      this.padPrev = [];
      if (this.padActive) this.queue.push('unplugged');
      this.padActive = false;
    }
    // the one being used wins; another one takes over when it is touched and this one is not
    const next = mine && busy(mine) ? mine : list.find(busy) || mine || null;
    if (next && next.index !== this.padId) {
      this.padId = next.index;
      this.padPrev = [];
    }
    return next;
  }

  take() {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  update(dt) {
    const h = (k) => this.held.has(k) || this.touch.has(k);
    let steer = (this.held.has('left') ? 1 : 0) - (this.held.has('right') ? 1 : 0) || this.turn;
    let throttle = (h('up') ? 1 : 0) - (h('down') ? 1 : 0);
    let brake = h('brake');
    const p = this._pad();
    if (p) {
      const down = (i) => !!p.buttons[i]?.pressed;
      const x = Math.abs(p.axes[0]) > C.STICK_DEAD ? p.axes[0] : 0;
      const gas = p.buttons[7]?.value || 0;
      const rev = p.buttons[6]?.value || 0;
      const dl = down(14) ? 1 : 0;
      const dr = down(15) ? 1 : 0;
      if (x || gas > 0.05 || rev > 0.05 || dl || dr) this.padActive = true;
      if (this.padActive) {
        steer = steer || -Math.sign(x) * Math.abs(x) ** C.STICK_CURVE + dl - dr;
        throttle = throttle || gas - rev;
        brake = brake || down(0);
      }
      const press = (i, name) => {
        const now = down(i);
        if (now && !this.padPrev[i]) {
          this.queue.push(name);
          this.padActive = true;
          this.onGesture?.();
        }
        this.padPrev[i] = now;
      };
      // off the road, the same stick and pad move between buttons and turn the volume
      const [ax, ay] = p.axes;
      const nav = down(13) || ay > 0.6 ? 'next' : down(12) || ay < -0.6 ? 'prev' : dr || ax > 0.6 ? 'more' : dl || ax < -0.6 ? 'less' : null;
      if (nav && nav !== this.padNav && !this.driving) {
        this.queue.push(nav);
        this.padActive = true;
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
    this._pad()?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 })?.catch(() => {});
  }
}
