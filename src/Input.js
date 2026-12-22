import { damp } from './util.js';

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
    const clear = () => this.clear();
    addEventListener('blur', clear);
    document.addEventListener('visibilitychange', () => document.hidden && clear());
  }

  clear() {
    this.held.clear();
    this.touch.clear();
    this.state.steer = 0;
    this.state.throttle = 0;
    this.state.handbrake = false;
  }

  bindTouch(root) {
    for (const el of root.querySelectorAll('[data-key]')) {
      const k = el.dataset.key;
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
  }

  take() {
    const q = this.queue;
    this.queue = [];
    return q;
  }

  update(dt) {
    const h = (k) => this.held.has(k) || this.touch.has(k);
    let steer = (h('left') ? 1 : 0) - (h('right') ? 1 : 0);
    let throttle = (h('up') ? 1 : 0) - (h('down') ? 1 : 0);
    let brake = h('brake');
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    for (const p of pads) {
      if (!p || !p.connected) continue;
      const x = Math.abs(p.axes[0]) > 0.14 ? p.axes[0] : 0;
      const gas = p.buttons[7]?.value || 0;
      const rev = p.buttons[6]?.value || 0;
      const dl = p.buttons[14]?.pressed ? 1 : 0;
      const dr = p.buttons[15]?.pressed ? 1 : 0;
      if (x || gas > 0.05 || rev > 0.05 || dl || dr) this.padActive = true;
      if (this.padActive) {
        steer = steer || -Math.sign(x) * Math.abs(x) ** 1.4 + dl - dr;
        throttle = throttle || gas - rev;
        brake = brake || p.buttons[0]?.pressed;
      }
      const press = (i, name) => {
        const now = !!p.buttons[i]?.pressed;
        if (now && !this.padPrev[i]) {
          this.queue.push(name);
          this.padActive = true;
        }
        this.padPrev[i] = now;
      };
      // off the road, the same stick and pad move between buttons
      const nav = p.buttons[13]?.pressed || p.buttons[15]?.pressed || p.axes[1] > 0.6 || p.axes[0] > 0.6 ? 1 : p.buttons[12]?.pressed || p.buttons[14]?.pressed || p.axes[1] < -0.6 || p.axes[0] < -0.6 ? -1 : 0;
      if (nav && nav !== this.padNav && !this.driving) {
        this.queue.push(nav > 0 ? 'next' : 'prev');
        this.padActive = true;
      }
      this.padNav = nav;
      if (performance.now() < this.guard) this.padPrev[0] = true;
      press(0, 'confirm');
      press(1, 'horn');
      press(3, 'recover');
      press(9, 'pause');
      break;
    }
    const s = this.state;
    // keyboards are on/off: ease them a little so tapping gives small corrections
    s.steer = damp(s.steer, steer, steer === 0 ? 16 : 11, dt);
    s.throttle = damp(s.throttle, throttle, 14, dt);
    if (Math.abs(s.throttle) < 0.02) s.throttle = 0;
    if (Math.abs(s.steer) < 0.01) s.steer = 0;
    s.handbrake = !!brake;
    return s;
  }

  rumble(strength, ms) {
    if (!this.padActive || !navigator.getGamepads) return;
    for (const p of navigator.getGamepads()) p?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
  }
}
