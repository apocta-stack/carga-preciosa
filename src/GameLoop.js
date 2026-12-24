import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, disposeTree, lerp, seeThrough } from './util.js';
import { Round } from './Round.js';
import { World } from './World.js';
import { Effects } from './Effects.js';
import { CameraRig } from './CameraRig.js';
import { Autopilot } from './Autopilot.js';
import { STATE } from './Passengers.js';
import { Print, setLight } from './toon.js';
import { Sky } from './Sky.js';

/**
 * Owns the screen: renderer, lights, the fixed-step clock and the state machine
 *   title -> loading -> driving <-> paused -> ended -> loading ...
 */
const SAVE = 'carga-preciosa.v1';
const FOG = [new THREE.Color('#bdeed8'), new THREE.Color('#93b0b3')];

export class GameLoop {
  constructor({ canvas, ui, audio, input }) {
    this.ui = ui;
    this.audio = audio;
    this.input = input;
    this.state = 'title';
    this.save = this._load();

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.BasicShadowMap;
    r.toneMapping = THREE.NoToneMapping; // colours reach the screen exactly as chosen
    this.print = new Print(r);
    this.setPrint(this.save.print ?? true);
    r.autoClear = false;
    r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(FOG[0].clone(), CONFIG.weather.FOG_CLEAR);
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.FOV, 1, 0.5, 900);
    this.tumbleCam = new THREE.PerspectiveCamera(38, 1.35, 0.3, 260);
    this.scene.add(this.camera);

    this.sun = new THREE.DirectionalLight('#ffffff', 1); // only says where light falls; toon.js decides its colour
    const S = this.sun.shadow;
    this.sun.castShadow = true;
    S.mapSize.set(2048, 2048);
    S.camera.left = S.camera.bottom = -34;
    S.camera.right = S.camera.top = 34;
    S.camera.near = 5;
    S.camera.far = 140;
    S.bias = -0.0008;
    S.normalBias = 0.045;
    this.scene.add(this.sun, this.sun.target);

    this.sky = new Sky();
    this.scene.add(this.sky.group);
    this.fx = new Effects(this.scene);
    this.rig = new CameraRig(this.camera);
    this.rig.reduced = this.save.lessShake ?? matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.acc = 0;
    this.alpha = 0;
    this.time = 0;
    this.slow = 1;
    this.scale = 1;
    this.frames = [];
    this.evening = { heard: new Map(), specials: {} }; // what this player has already met since opening the page
    this.quality = 1;
    this.tumble = { p: null, t: 0, pos: new THREE.Vector3(), look: new THREE.Vector3() };
    this.flashEl = document.getElementById('flash');
    this.pip = document.getElementById('tumble');
    addEventListener('resize', () => this.resize());
    this.resize();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        this.pause();
        this.audio.pause(true);
      } else if (this.state !== 'paused') this.audio.pause(false);
    });
    addEventListener('blur', () => this.pause());
    // browsers only allow sound that starts inside a real key press or click
    this.input.onGesture = () => this.state !== 'paused' && this.audio.start();
    addEventListener('pointerdown', () => {
      this.input.onGesture();
      if (this.state === 'ended' && this.endT > CONFIG.ending.SKIP) this.hasty = true; // a tap brings the results at once
    });
  }

  /** Paper grain and slightly misprinted colours, or a clean picture. */
  setPrint(on) {
    this.print.mat.uniforms.amount.value = on ? 1 : 0;
  }

  /* ---------- saved scores and settings ---------- */
  _load() {
    let kept = {};
    try {
      kept = JSON.parse(localStorage.getItem(SAVE) || '{}');
    } catch {
      /* blocked or damaged: start fresh */
    }
    if (!kept || typeof kept !== 'object' || Array.isArray(kept)) kept = {};
    // whatever was in there, only numbers that make sense come out
    const num = (v, max) => clamp(Math.floor(+v) || 0, 0, max);
    const pair = (o, max) => ({ up: num(o?.up, max), down: num(o?.down, max) });
    const out = { ...kept, ...pair(kept, CONFIG.passengers.TOTAL_MAX), runs: num(kept.runs, 1e9), stars: pair(kept.stars, 3), level: pair(kept.level, CONFIG.passengers.TARGET_LEVELS) };
    for (const k of ['music', 'sfx']) if (!(typeof kept[k] === 'number' && kept[k] >= 0 && kept[k] <= 1)) delete out[k];
    for (const k of ['lessShake', 'print']) if (typeof kept[k] !== 'boolean') delete out[k];
    return out;
  }
  /** Can this browser remember anything? */
  _stored() {
    try {
      return !!localStorage.getItem(SAVE);
    } catch {
      return false;
    }
  }
  persist(finished = false) {
    try {
      // another tab may have done better since this one was opened
      const kept = this._load();
      if (!finished && this._stored()) this.save.level = kept.level;
      for (const d of ['up', 'down']) {
        this.save[d] = Math.max(this.save[d] || 0, kept[d] || 0);
        this.save.stars[d] = Math.max(this.save.stars[d], kept.stars[d]);
      }
      localStorage.setItem(SAVE, JSON.stringify(this.save));
    } catch {
      /* private mode: scores last until the tab closes */
    }
  }

  resize() {
    const w = innerWidth;
    const h = innerHeight;
    this.w = w;
    this.h = h;
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2) * this.quality);
    this.renderer.setSize(w, h, false);
    const pr = this.renderer.getPixelRatio();
    this.print.resize(w * pr, h * pr);
    this.camera.aspect = w / h;
    // tall phones: widen the lens so the road ahead still fits
    this.camera.fov = CONFIG.camera.FOV * (w < h ? 1.35 : 1);
    this.camera.updateProjectionMatrix();
    const R = CONFIG.controls.REPLAY;
    const tv = this.input.padActive && w >= 1500 && h >= 800; // a controller and a big screen: seen from a sofa
    const pw = Math.round(clamp(w * R.WIDTH, R.MIN, h < CONFIG.controls.CRAMPED ? Math.max(R.MIN, h * 0.42) : h < 700 ? h * 0.3 : tv ? R.TV : R.MAX));
    const font = clamp(pw * 0.07, 15, tv ? 31 : 22);
    this.pipCap = Math.round(font * 2.3 + 5); // the white strip under the picture, two lines
    this.pip.style.setProperty('--cap', this.pipCap + 'px');
    this.pip.style.fontSize = font + 'px';
    this.pipSize = { w: pw, h: Math.round(pw / 1.35) };
    this.pip.style.width = pw + 8 + 'px';
    this.pip.style.height = this.pipSize.h + 8 + this.pipCap + 'px';
  }

  /* ---------- rounds ---------- */
  _build(opts) {
    const old = this.round && { round: this.round, world: this.world };
    if (old) this.scene.remove(old.round.group, old.world.group);
    const t0 = performance.now();
    this.round = new Round(opts);
    const t1 = performance.now();
    this.world = new World(this.round);
    this.scene.add(this.round.group, this.world.group);
    this.buildMs = { physics: Math.round(t1 - t0), world: Math.round(performance.now() - t1) };
    this.fx.attach(this.round);
    this.rig.attach(this.round);
    this.acc = 0;
    this.slow = 1;
    this.scale = 1;
    this.tumble.p = this.tumble.next = null;
    this.pip.hidden = true;
    this.cheer = 0;
    this.endT = 0;
    this.bot = null;
    this.round.bus.on('fall', ({ p }) => {
      // long enough to see what happened, then the latest one
      if (this.tumble.p && this.tumble.t < CONFIG.controls.REPLAY_HOLD) this.tumble.next = p;
      else this._film(p);
      this._rumble(0.7, 160);
    });
    this.round.bus.on('impact', ({ v }) => this._rumble(clamp(v / 9, 0.1, 1), 90));
    this.round.bus.on('thunder', () => (this.flash = 0.32));
    this.round.bus.on('finish', (res) => this._finish(res));
    // settle the suspension before anyone sees it
    for (let i = 0; i < 50; i++) this.round.world.step && this.round.step(CONFIG.world.FIXED_DT, { steer: 0, throttle: 0, handbrake: false });
    this.round.started = false;
    this.round.time = 0;
    this._draw(0);
    this.renderer.compile(this.scene, this.camera);
    // only now: the new world shares the old one's shaders, so they never have to be rebuilt
    if (old) {
      old.world.dispose();
      disposeTree(old.round.group);
    }
  }

  _film(p) {
    Object.assign(this.tumble, { p, t: 0, next: null });
  }

  /** The bot behind the menu shakes nobody's hands. */
  _rumble(strength, ms) {
    if (this.state === 'driving' || this.state === 'ended') this.input.rumble(strength, ms);
  }

  /** The title screen: a careless bot drives behind the menu. */
  title(opts = {}) {
    this.state = 'title';
    this.input.driving = false;
    this.ui.hushAll();
    this.audio.hush();
    this._build({ seed: 4242 + this.save.runs * 13, direction: 'up', startS: 62, weather: 0, obstacles: { donkey: 2, pedestrian: 5 }, ...opts });
    this.round.passengers.faceFront();
    this.bot = new Autopilot(this.round, 0.93);
    this.ui.demo = true;
    this.ui.attach(this.round);
    this.ui.hud(false);
    this.ui.best(this.save);
    this.ui.show('start');
  }

  start(direction, opts = {}) {
    if (this.state === 'loading') return;
    this.state = 'loading';
    this.audio.start();
    this.ui.show('loading');
    this.ui.hud(false);
    this.input.take();
    // two frames so the loading screen paints before the generator blocks
    requestAnimationFrame(() =>
      requestAnimationFrame(async () => {
        const seed = opts.seed ?? this.fixedSeed ?? Math.floor(Math.random() * 1e9);
        this._build({ seed, direction, level: this.save.level?.[direction] || 0, evening: this.evening, ...opts });
        // the opening shout is worth a short wait on a slow connection
        await Promise.race([this.audio.clips?.ready, new Promise((f) => setTimeout(f, 3500))]);
        const boarding = !opts.startS;
        if (boarding) this.round.board();
        this.save.runs++;
        this.persist();
        this.audio.attach(this.round);
        this.audio.playSong(direction);
        this.ui.demo = false;
        this.ui.attach(this.round);
        this.ui.show(null);
        this.ui.hud(true);
        this.input.clear();
        this.input.driving = true;
        this.input.take();
        this.last = performance.now();
        this.state = 'driving';
        const job = () => this.ui.toast(`${this.round.total} in the back. Get at least ${this.round.target} to ${direction === 'up' ? 'Cabañas' : 'Marcala'}`, 3.4);
        this.board = boarding ? 1 : 0;
        if (boarding) {
          this.round.bus.on('boarded', job);
          this.ui.toast('Everybody is climbing on. Gas hurries them up', 3.2);
        } else job();
      }),
    );
  }

  pause(why = 'Everyone is stretching their legs.') {
    if (this.state !== 'driving') return;
    this.state = 'paused';
    this.input.clear();
    this.input.driving = false;
    this.audio.pause(true);
    this.ui.set('pauseWhy', why);
    this.ui.show('pause');
    document.getElementById('resume').focus({ focusVisible: this.input.padActive });
  }
  resume() {
    if (this.state !== 'paused') return;
    this.state = 'driving';
    this.audio.pause(false);
    this.ui.show(null);
    document.activeElement?.blur();
    this.input.driving = true;
    this.input.take();
  }
  quit() {
    this.audio.pause(false);
    this.title();
  }

  _finish(res) {
    if (this.state === 'title') return;
    this.state = 'ended';
    this.hasty = false;
    const L = (this.save.level = this._stored() ? this._load().level : this.save.level); // another tab may have moved it
    L[this.round.direction] = clamp(L[this.round.direction] + (res.win ? 1 : -1), 0, CONFIG.passengers.TARGET_LEVELS);
    this.input.driving = false;
    this.input.clear();
    this.endT = 0;
    this.ui.help(false);
    const d = this.round.direction;
    this.newBest = res.win && res.delivered > (this.save[d] || 0);
    const stars = res.stars.filter(Boolean).length;
    if (this.newBest) this.save[d] = res.delivered;
    this.save.stars[d] = Math.max(this.save.stars[d], stars);
    this.persist(true);
    if (!res.arrived) this.slow = 0.35;
  }

  /* ---------- the clock ---------- */
  run() {
    this.last = performance.now();
    const tick = (now) => {
      this.raf = requestAnimationFrame(tick);
      this.frame(now);
    };
    this.raf = requestAnimationFrame(tick);
  }

  frame(now) {
    const raw = (now - this.last) / 1000;
    this.last = now;
    const dt = clamp(raw, 0, 0.1);
    if (this.state === 'loading') return;
    if (raw < 0.25) this.frames.push(raw * 1000); // coming back to the tab is not a slow machine
    if (this.frames.length > 240) this.frames.shift();
    this._adapt();

    for (const a of this.input.take()) this._action(a);
    const input = this.input.update(dt);
    if (this.state !== 'paused') {
      this.time += dt;
      this._simulate(dt, input);
    }
    this._draw(this.state === 'paused' ? 0 : dt);
    this.audio.update(this.round, this.camera, this.state === 'driving' || this.state === 'ended');
    this.ui.update(this.state === 'paused' ? 0 : dt, this.camera, this.w, this.h);
    if (this.state === 'driving') {
      this.ui.help(this.round.needHelp, this.round.truck.up.y < 0.35, this.input.padActive);
      // some browsers only start sound from a key, a click or a tap, never from a controller
      this.muteT = this.input.padActive && this.audio.ctx && this.audio.ctx.state !== 'running' ? (this.muteT || 0) + dt : 0;
      if (this.muteT > 1.5 && !this.askedSound) {
        this.askedSound = true;
        this.ui.toast('Click, tap or press a key once for sound', 5);
      }
      // Rescue works when stuck or standing still, so that is when it shows
      this.stoodT = this.round.truck.absSpeed < 1.5 && this.round.started && !this.round.boarding?.active ? (this.stoodT || 0) + dt : 0;
      this.ui.rescue(this.round.needHelp || this.stoodT > CONFIG.controls.RESCUE_AFTER, this.round.needHelp, this.round.truck.up.y < 0.35);
    }
    if (this.state === 'ended') {
      this.endT += dt;
      const E = CONFIG.ending;
      if (this.endT > E.SLOW) this.slow = 1; // or the last words crawl behind their own voice
      // the last word stays until it has been read, not only until it has been said
      const talking = this.round.talk.queue.length > 0 || this.round.talk.busy > 0 || this.ui.bubbles.some((b) => b.sub);
      const due = this.endT > (this.round.result.win ? E.WIN : E.LOSE) && (!talking || this.endT > E.LONGEST);
      if ((due || (this.hasty && this.endT > E.SKIP)) && !this.endShown) {
        this.endShown = true;
        this.input.guard = performance.now() + 700;
        this.pip.hidden = true;
        this.ui.hushAll();
        this.ui.hud(false);
        this.ui.end(this.round.result, this.round, this.newBest, this.input.padActive);
      }
    } else this.endShown = false;
  }

  _action(a) {
    if (a === 'next' || a === 'prev') return this.ui.move(a === 'next' ? 1 : -1);
    if (a === 'more' || a === 'less') return this.ui.nudge(a === 'more' ? 1 : -1);
    if (a === 'unplugged') {
      if (this.state === 'driving') this.pause('The controller went to sleep. Wake it, or use the keys.');
      return;
    }
    if (a === 'back') {
      if (this.state === 'paused') this.resume();
      return;
    }
    // a button that has the focus wins (gamepad A does what Enter does)
    if (a === 'confirm' && this.ui.press()) return;
    if (a === 'mute') {
      this.audio.setMuted(!this.audio.muted);
      this.ui.toast(this.audio.muted ? 'Sound off' : 'Sound on', 1.1);
    } else if (this.state === 'driving') {
      if (a === 'horn') {
        this.audio.horn();
        this.round.obstacles.horn();
      } else if (a === 'recover') {
        if (this.time - (this.pushedAt ?? -9) < CONFIG.controls.RESCUE_AGAIN) return;
        if (this.round.needHelp || this.round.truck.absSpeed < 2) {
          this.pushedAt = this.time;
          this.stoodT = 0;
          this.round.recover();
        } else this.ui.toast('Stop first, then get pushed out', 1.6);
      }
      else if (a === 'pause') this.pause();
    } else if (this.state === 'paused') {
      if (a === 'pause' || a === 'confirm') this.resume();
    } else if (this.state === 'ended') {
      if (a === 'confirm' && !this.endShown) this.hasty = this.endT > CONFIG.ending.SKIP;
      else if (a === 'confirm') this.start(this.round.direction);
    } else if (this.state === 'title' && a === 'confirm') this.start('up');
  }

  _simulate(dt, input) {
    const h = CONFIG.world.FIXED_DT;
    this.scale = damp(this.scale, this.slow, 8, dt);
    this.acc += dt * this.scale;
    let n = 0;
    while (this.acc >= h) {
      this.acc -= h;
      if (++n > CONFIG.world.MAX_SUBSTEPS * 2) {
        this.acc = 0; // the machine cannot keep up: slow down instead of spiralling
        break;
      }
      this.round.step(h, this._controls(input, h));
    }
    this.alpha = this.acc / h;
    if (this.state === 'title' && (this.round.finished || this.round.time > 75)) this.title();
  }

  _controls(input, h) {
    if (this.bot && !this.round.finished) return this.bot.update(h);
    if (this.round.finished) {
      // roll to a gentle stop in the plaza
      const v = this.round.truck.speed;
      if (!this.bot) this.bot = new Autopilot(this.round, 0.95);
      const o = this.bot.update(h);
      return { steer: this.round.result?.arrived ? o.steer : 0, throttle: v > 1.2 ? -0.32 : 0, handbrake: false };
    }
    return input;
  }

  _draw(dt) {
    const { round, camera, scene } = this;
    const t = round.truck;
    if (this.state === 'ended' && round.result?.win) this.cheer = damp(this.cheer, 1, 5, dt);
    round.passengers.setCheer(this.cheer);
    round.render(this.alpha, this.time, dt);
    this.world.update(this.time, round.weather.wetness, round.s);
    const title = this.state === 'title';
    // while people climb on, look at them; then swing round to the road
    this.board = damp(this.board || 0, round.boarding?.active && !title ? 1 : 0, 2.6, dt);
    this.rig.update(dt, this.alpha, this.board > 0.01 ? { close: 0.62 * this.board, orbit: 0.6 * this.board } : title ? { orbit: 2.2 + Math.sin(this.time * 0.13) * 0.4, close: 0.3, low: 1, tall: this.w < this.h } : { close: this.state === 'ended' ? 0.45 : 0, orbit: this.state === 'ended' ? Math.min(0.6, this.endT * 0.12) : 0 });
    // the title camera sits low in the trees: skip whatever is right against the lens
    const near = title ? 5 : 0.5;
    if (camera.near !== near) {
      camera.near = near;
      camera.updateProjectionMatrix();
    }
    // the results card sits on the right, or below on an upright screen: slide the plaza and its cheering crowd clear of it
    const wide = this.w > this.h;
    const S = CONFIG.camera.SLIDE;
    this.aside = this.state === 'ended' ? damp(this.aside || 0, this.endShown ? 1 : 0, 3, dt) : 0;
    const dx = title && wide && this.h < 520 ? S.TITLE : wide ? S.WIDE * this.aside : 0;
    const dy = wide ? 0 : S.TALL * this.aside;
    if (dx > 0.002 || dy > 0.002) camera.setViewOffset(this.w, this.h, this.w * dx, this.h * dy, this.w, this.h);
    else if (camera.view?.enabled) camera.clearViewOffset();
    camera.updateMatrixWorld();
    // a hen has opinions about bumps
    const hen = t.mesh.hen;
    const jig = clamp(Math.abs(t.body.velocity.y) * 0.16, 0, 0.3);
    hen.position.y = 1.2 + Math.abs(Math.sin(this.time * 17)) * jig;
    hen.rotation.y = Math.sin(this.time * 0.8) * 0.7;
    hen.rotation.x = Math.max(0, Math.sin(this.time * 2.1)) * 0.25;

    /* weather on screen */
    const k = clamp(round.weather.rain, 0, 1);
    scene.fog.color.copy(FOG[0]).lerp(FOG[1], k);
    scene.fog.density = lerp(CONFIG.weather.FOG_CLEAR, CONFIG.weather.FOG_STORM, k);
    this.sky.set(k);
    setLight(k);
    this.flash = Math.max(0, (this.flash || 0) - dt * 1.1);
    this.flashEl.style.opacity = this.rig.reduced ? 0 : this.flash.toFixed(3);

    // shadows follow the truck, moved in whole texels so edges do not crawl
    const f = this.rig.focus;
    const tex = 68 / 2048;
    const sx = Math.round(f.x / tex) * tex;
    const sz = Math.round(f.z / tex) * tex;
    this.sun.target.position.set(sx, f.y, sz);
    this.sun.position.set(sx - 44, f.y + 42, sz - 16); // late afternoon: long shadows
    this.sky.update(dt, camera.position);
    this.fx.update(dt, camera, f, round.weather.rain, this.quality);

    const r = this.renderer;
    r.info.reset();
    this.print.begin();
    r.clear();
    seeThrough.uTruck.value.set(t.mesh.root.position.x, t.mesh.root.position.y + 0.9, t.mesh.root.position.z).applyMatrix4(camera.matrixWorldInverse);
    r.render(scene, camera);
    this.mainInfo = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    this._drawTumble(dt);
    this.print.end();
  }

  /** Picture-in-picture replaying the latest person to leave, live. */
  _drawTumble(dt) {
    const T = this.tumble;
    if (this.ui.urgent) T.p = T.next = null; // the advice took its place, and by the time that is read this is old news
    if (T.next && T.t >= CONFIG.controls.REPLAY_HOLD) this._film(T.next);
    const p = T.p;
    const show = p && T.t < 5.2 && (this.state === 'driving' || (this.state === 'ended' && !this.endShown));
    if (this.pip.hidden === !!show) this.pip.hidden = !show;
    if (!show) return;
    T.t += dt;
    const g = p.rig.parts.torso.position;
    if (T.t <= dt * 1.5 || T.p !== T.prev) {
      T.prev = p;
      document.getElementById('tumbleName').textContent = p.name;
      document.getElementById('tumbleWhy').textContent = p.exit || '';
      const v = this.round.truck.body.velocity;
      const l = Math.hypot(v.x, v.z) || 1;
      T.side = new THREE.Vector3(-v.z / l, 0, v.x / l).multiplyScalar(4.6);
      // from the side they left by, not through the truck
      const at = this.round.truck.body.position;
      if ((g.x - at.x) * T.side.x + (g.z - at.z) * T.side.z < 0) T.side.negate();
      T.look.copy(g);
      T.pos.copy(g).add(T.side);
      T.pos.y += 2;
    }
    T.look.lerp(g, 1 - Math.exp(-9 * dt));
    const tx = g.x + T.side.x;
    const tz = g.z + T.side.z;
    const k = 1 - Math.exp(-2.6 * dt);
    T.pos.x += (tx - T.pos.x) * k;
    T.pos.z += (tz - T.pos.z) * k;
    const floor = this.round.road.heightAt(T.pos.x, T.pos.z) + 1.1;
    T.pos.y += (Math.max(floor, g.y + 1.7) - T.pos.y) * k;
    T.pos.y = Math.max(T.pos.y, floor);
    const c = this.tumbleCam;
    c.position.copy(T.pos);
    c.lookAt(T.look);
    c.updateMatrixWorld();
    seeThrough.uTruck.value.copy(g).applyMatrix4(c.matrixWorldInverse);
    const r = this.renderer;
    const box = this.pip.getBoundingClientRect();
    const x = box.left + 4;
    const y = this.h - box.bottom + 4 + this.pipCap;
    const T2 = this.print.target;
    const pr = r.getPixelRatio();
    T2.viewport.set(x * pr, y * pr, this.pipSize.w * pr, this.pipSize.h * pr);
    T2.scissor.copy(T2.viewport);
    T2.scissorTest = true;
    r.setRenderTarget(T2);
    r.clearDepth();
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const rain = this.fx.rain.visible;
    this.fx.rain.visible = false;
    this.sky.group.position.copy(c.position);
    r.render(this.scene, c);
    this.fx.rain.visible = rain;
    r.shadowMap.autoUpdate = auto;
  }

  /** Drop resolution one notch at a time if the machine is struggling. */
  _adapt() {
    this.adaptT = (this.adaptT || 0) + 1;
    const Q = CONFIG.quality;
    if (this.adaptT < Q.CHECK || this.noAdapt) return;
    this.adaptT = 0;
    const { avg } = this.stats();
    const was = this.quality;
    if (this.before && avg > this.before * Q.HELPED) {
      if (++this.tries < Q.TRIES && this.quality > Q.MIN) this.quality = Math.max(Q.MIN, this.quality - Q.STEP); // one step may not reach the next beat of the screen
      else {
        // no faster: this screen simply shows fewer pictures (30 a second to save power), so give the sharpness back
        this.quality = this.higher;
        this.enough = avg * Q.WORSE;
        this.before = 0;
      }
    } else {
      this.before = 0;
      if (avg > (this.enough || Q.SLOW) && this.quality > Q.MIN) {
        this.before = avg;
        this.tries = 0;
        this.higher = this.quality;
        this.quality = Math.max(Q.MIN, this.quality - Q.STEP);
      } else if (avg < Q.FAST && this.quality < 1 && (this.climbs = this.climbs || 0) < Q.CLIMBS) {
        this.climbs++;
        this.quality = Math.min(1, this.quality + Q.STEP);
      }
    }
    if (this.quality !== was) this.resize();
  }
  stats() {
    const a = this.frames.slice(-90).sort((x, y) => x - y);
    if (!a.length) return { avg: 0, p95: 0, p99: 0 };
    const q = (p) => a[Math.min(a.length - 1, Math.floor(p * a.length))];
    return { avg: a.reduce((x, y) => x + y, 0) / a.length, p95: q(0.95), p99: q(0.99) };
  }

  /** Everything a test needs to know, as plain data. */
  snapshot() {
    const r = this.round;
    const b = r.truck.body.position;
    const count = {};
    for (const s of Object.values(STATE)) count[s] = r.passengers.list.filter((p) => p.state === s).length;
    return {
      state: this.state,
      direction: r.direction,
      seed: r.seed,
      s: r.s,
      progress: r.progress,
      lat: r.lat,
      speed: r.truck.speed,
      up: r.truck.up.y,
      truck: [b.x, b.y, b.z],
      facing: [r.truck.fwd.x, r.truck.fwd.y, r.truck.fwd.z],
      aboard: r.passengers.aboard,
      total: r.total,
      target: r.target,
      riders: count,
      surface: r.truck.surface,
      rain: r.weather.rain,
      running: r.passengers.running.length,
      needHelp: r.needHelp,
      result: r.result && { stars: r.result.stars, saved: r.result.saved, arrived: r.result.arrived, delivered: r.result.delivered, win: r.result.win },
      endShown: !!this.endShown,
      best: { up: this.save.up, down: this.save.down },
      frame: this.stats(),
      render: this.mainInfo,
      memory: { ...this.renderer.info.memory },
      buildMs: this.buildMs,
      quality: this.quality,
      audio: this.audio.ctx ? { state: this.audio.ctx.state, level: this.audio.level(), counts: this.audio.count, song: this.audio.song?.id } : null,
    };
  }
}
