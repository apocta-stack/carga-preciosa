import * as THREE from 'three';
import { CONFIG } from './config.js';
import { clamp, damp, disposeTree, lerp, seeThrough } from './util.js';
import { Round } from './Round.js';
import { World } from './World.js';
import { Effects } from './Effects.js';
import { CameraRig } from './CameraRig.js';
import { Autopilot } from './Autopilot.js';
import { STATE } from './Passengers.js';

/**
 * Owns the screen: renderer, lights, the fixed-step clock and the state machine
 *   title -> loading -> driving <-> paused -> ended -> loading ...
 */
const SAVE = 'carga-preciosa.v1';
const CLEAR = { fog: new THREE.Color('#e6ddc4'), top: new THREE.Color('#8fb9c4'), low: new THREE.Color('#f2e4c6'), sun: 3.5, hemi: 1.35 };
const STORM = { fog: new THREE.Color('#8b9ca0'), top: new THREE.Color('#5a6b75'), low: new THREE.Color('#9fb0b2'), sun: 0.75, hemi: 1.75 };

export class GameLoop {
  constructor({ canvas, ui, audio, input }) {
    this.ui = ui;
    this.audio = audio;
    this.input = input;
    this.state = 'title';
    this.save = this._load();

    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' }));
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NeutralToneMapping;
    r.toneMappingExposure = 1.0;
    r.autoClear = false;
    r.info.autoReset = false;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.FogExp2(CLEAR.fog.clone(), CONFIG.weather.FOG_CLEAR);
    this.camera = new THREE.PerspectiveCamera(CONFIG.camera.FOV, 1, 0.5, 900);
    this.tumbleCam = new THREE.PerspectiveCamera(38, 1.35, 0.3, 260);
    this.scene.add(this.camera);

    this.hemi = new THREE.HemisphereLight('#cfdcf2', '#a08a86', CLEAR.hemi);
    this.sun = new THREE.DirectionalLight('#ffe2b4', CLEAR.sun);
    const S = this.sun.shadow;
    this.sun.castShadow = true;
    S.mapSize.set(2048, 2048);
    S.camera.left = S.camera.bottom = -34;
    S.camera.right = S.camera.top = 34;
    S.camera.near = 5;
    S.camera.far = 140;
    S.bias = -0.0006;
    S.normalBias = 0.05;
    S.radius = 2.5;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: { top: { value: CLEAR.top.clone() }, low: { value: CLEAR.low.clone() } },
      vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 low; varying vec3 d; void main(){ float h = clamp(normalize(d).y * 1.9 + 0.05, 0.0, 1.0); gl_FragColor = vec4(mix(low, top, pow(h, 0.7)), 1.0);\n#include <colorspace_fragment>\n}',
    });
    this.sky = new THREE.Mesh(new THREE.SphereGeometry(700, 24, 12), this.skyMat);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    this._reflections();
    this.fx = new Effects(this.scene);
    this.rig = new CameraRig(this.camera);
    this.rig.reduced = this.save.lessShake ?? matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.acc = 0;
    this.alpha = 0;
    this.time = 0;
    this.slow = 1;
    this.scale = 1;
    this.frames = [];
    this.quality = 1;
    this.tumble = { p: null, t: 0, pos: new THREE.Vector3(), look: new THREE.Vector3() };
    this.flashEl = document.getElementById('flash');
    this.pip = document.getElementById('tumble');
    addEventListener('resize', () => this.resize());
    this.resize();
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && this.state === 'driving') this.pause();
    });
  }

  /** Sky and a ring of pines, baked once, for the streams and puddles to reflect. */
  _reflections() {
    const s = new THREE.Scene();
    s.add(this.sky.clone());
    const dark = new THREE.MeshBasicMaterial({ color: '#4d6f5c' });
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * Math.PI * 2;
      const c = new THREE.Mesh(new THREE.ConeGeometry(5, 26 + (i % 5) * 5, 6), dark);
      c.position.set(Math.cos(a) * 60, 6, Math.sin(a) * 60);
      s.add(c);
    }
    const gen = new THREE.PMREMGenerator(this.renderer);
    this.reflection = gen.fromScene(s, 0, 1, 900).texture;
    gen.dispose();
  }

  /* ---------- saved scores and settings ---------- */
  _load() {
    try {
      return { up: 0, down: 0, runs: 0, ...JSON.parse(localStorage.getItem(SAVE) || '{}') };
    } catch {
      return { up: 0, down: 0, runs: 0 };
    }
  }
  persist() {
    try {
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
    this.camera.aspect = w / h;
    // tall phones: widen the lens so the road ahead still fits
    this.camera.fov = CONFIG.camera.FOV * (w < h ? 1.35 : 1);
    this.camera.updateProjectionMatrix();
    const pw = Math.round(clamp(w * 0.23, 150, 340));
    this.pipSize = { w: pw, h: Math.round(pw / 1.35) };
    this.pip.style.width = pw + 8 + 'px';
    this.pip.style.height = this.pipSize.h + 8 + 'px';
  }

  /* ---------- rounds ---------- */
  _build(opts) {
    if (this.round) {
      this.scene.remove(this.round.group, this.world.group);
      this.world.dispose();
      disposeTree(this.round.group);
    }
    const t0 = performance.now();
    this.round = new Round(opts);
    const t1 = performance.now();
    this.world = new World(this.round);
    this.world.water.envMap = this.world.puddle.envMap = this.reflection;
    this.scene.add(this.round.group, this.world.group);
    this.buildMs = { physics: Math.round(t1 - t0), world: Math.round(performance.now() - t1) };
    this.fx.attach(this.round);
    this.rig.attach(this.round);
    this.acc = 0;
    this.slow = 1;
    this.scale = 1;
    this.tumble.p = null;
    this.pip.hidden = true;
    this.cheer = 0;
    this.endT = 0;
    this.bot = null;
    this.round.bus.on('fall', ({ p }) => {
      this.tumble.p = p;
      this.tumble.t = 0;
      this.input.rumble(0.7, 160);
    });
    this.round.bus.on('impact', ({ v }) => this.input.rumble(clamp(v / 9, 0.1, 1), 90));
    this.round.bus.on('thunder', () => (this.flash = 0.32));
    this.round.bus.on('finish', (res) => this._finish(res));
    // settle the suspension before anyone sees it
    for (let i = 0; i < 50; i++) this.round.world.step && this.round.step(CONFIG.world.FIXED_DT, { steer: 0, throttle: 0, handbrake: false });
    this.round.started = false;
    this.round.time = 0;
    this._draw(0);
    this.renderer.compile(this.scene, this.camera);
  }

  /** The title screen: a careless bot drives behind the menu. */
  title(opts = {}) {
    this.state = 'title';
    this.input.driving = false;
    this._build({ seed: 4242 + this.save.runs * 13, direction: this.save.runs % 2 ? 'down' : 'up', weather: 0, obstacles: { donkey: 2, pedestrian: 5 }, ...opts });
    this.bot = new Autopilot(this.round, 0.93);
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
      requestAnimationFrame(() => {
        const seed = opts.seed ?? this.fixedSeed ?? Math.floor(Math.random() * 1e9);
        this._build({ seed, direction, ...opts });
        this.save.runs++;
        this.persist();
        this.audio.attach(this.round);
        this.audio.playSong(direction);
        this.ui.attach(this.round);
        this.ui.show(null);
        this.ui.hud(true);
        this.input.clear();
        this.input.driving = true;
        this.input.take();
        this.last = performance.now();
        this.state = 'driving';
        this.ui.toast(direction === 'up' ? 'All the way up to Cabañas' : 'All the way down to Marcala', 2.2);
      }),
    );
  }

  pause() {
    if (this.state !== 'driving') return;
    this.state = 'paused';
    this.input.clear();
    this.input.driving = false;
    this.audio.pause(true);
    this.ui.show('pause');
    document.getElementById('resume').focus();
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
    this.input.driving = false;
    this.input.clear();
    this.endT = 0;
    this.ui.help(false);
    const d = this.round.direction;
    this.newBest = res.arrived && res.delivered > (this.save[d] || 0);
    if (this.newBest) {
      this.save[d] = res.delivered;
      this.persist();
    }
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
    this.frames.push(raw * 1000);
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
    if (this.state === 'driving') this.ui.help(this.round.needHelp, this.round.truck.up.y < 0.35);
    if (this.state === 'ended') {
      this.endT += dt;
      if (this.endT > (this.round.result.arrived ? 1.7 : 2.6) && !this.endShown) {
        this.endShown = true;
        this.pip.hidden = true;
        this.ui.hud(false);
        this.ui.end(this.round.result, this.round, this.newBest);
      }
    } else this.endShown = false;
  }

  _action(a) {
    if (a === 'mute') {
      this.audio.setMuted(!this.audio.muted);
      this.ui.toast(this.audio.muted ? 'Sound off' : 'Sound on', 1.1);
    } else if (this.state === 'driving') {
      if (a === 'horn') {
        this.audio.horn();
        this.round.obstacles.horn();
      } else if (a === 'recover') this.round.recover();
      else if (a === 'pause') this.pause();
    } else if (this.state === 'paused') {
      if (a === 'pause' || a === 'confirm') this.resume();
    } else if (this.state === 'ended') {
      if (a === 'confirm' && this.endShown) this.start(this.round.direction);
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
    this.rig.update(dt, this.alpha, title ? { orbit: Math.sin(this.time * 0.11) * 0.7 + 0.35, close: 0.42 } : { close: this.state === 'ended' ? 0.45 : 0, orbit: this.state === 'ended' ? Math.min(0.6, this.endT * 0.12) : 0 });
    camera.updateMatrixWorld();
    // a hen has opinions about bumps
    const hen = t.mesh.hen;
    const jig = clamp(Math.abs(t.body.velocity.y) * 0.16, 0, 0.3);
    hen.position.y = 1.2 + Math.abs(Math.sin(this.time * 17)) * jig;
    hen.rotation.y = Math.sin(this.time * 0.8) * 0.7;
    hen.rotation.x = Math.max(0, Math.sin(this.time * 2.1)) * 0.25;

    /* weather on screen */
    const k = clamp(round.weather.rain, 0, 1);
    const mixc = (out, a, b) => out.copy(a).lerp(b, k);
    mixc(scene.fog.color, CLEAR.fog, STORM.fog);
    scene.fog.density = lerp(CONFIG.weather.FOG_CLEAR, CONFIG.weather.FOG_STORM, k);
    mixc(this.skyMat.uniforms.top.value, CLEAR.top, STORM.top);
    mixc(this.skyMat.uniforms.low.value, CLEAR.low, STORM.low);
    this.sun.intensity = lerp(CLEAR.sun, STORM.sun, k);
    this.hemi.intensity = lerp(CLEAR.hemi, STORM.hemi, k);
    this.flash = Math.max(0, (this.flash || 0) - dt * 1.1);
    this.flashEl.style.opacity = this.rig.reduced ? 0 : this.flash.toFixed(3);

    // shadows follow the truck, moved in whole texels so edges do not crawl
    const f = this.rig.focus;
    const tex = 68 / 2048;
    const sx = Math.round(f.x / tex) * tex;
    const sz = Math.round(f.z / tex) * tex;
    this.sun.target.position.set(sx, f.y, sz);
    this.sun.position.set(sx - 44, f.y + 42, sz - 16); // late afternoon: long shadows
    this.sky.position.copy(camera.position);
    this.fx.update(dt, camera, f, round.weather.rain, this.quality);

    const r = this.renderer;
    r.info.reset();
    r.setScissorTest(false);
    r.setViewport(0, 0, this.w, this.h);
    r.clear();
    seeThrough.uTruck.value.set(t.mesh.root.position.x, t.mesh.root.position.y + 0.9, t.mesh.root.position.z).applyMatrix4(camera.matrixWorldInverse);
    r.render(scene, camera);
    this.mainInfo = { calls: r.info.render.calls, triangles: r.info.render.triangles };
    this._drawTumble(dt);
  }

  /** Picture-in-picture replaying the latest person to leave, live. */
  _drawTumble(dt) {
    const T = this.tumble;
    const p = T.p;
    const show = p && T.t < 5.2 && (this.state === 'driving' || (this.state === 'ended' && !this.endShown));
    if (this.pip.hidden === !!show) this.pip.hidden = !show;
    if (!show) return;
    T.t += dt;
    const g = p.rig.parts.torso.position;
    if (T.t <= dt * 1.5 || T.p !== T.prev) {
      T.prev = p;
      document.getElementById('tumbleName').textContent = p.rig.def.label;
      const v = this.round.truck.body.velocity;
      const l = Math.hypot(v.x, v.z) || 1;
      T.side = new THREE.Vector3(-v.z / l, 0, v.x / l).multiplyScalar(4.6);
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
    const y = this.h - box.bottom + 4;
    r.setViewport(x, y, this.pipSize.w, this.pipSize.h);
    r.setScissor(x, y, this.pipSize.w, this.pipSize.h);
    r.setScissorTest(true);
    r.clearDepth();
    const auto = r.shadowMap.autoUpdate;
    r.shadowMap.autoUpdate = false;
    const rain = this.fx.rain.visible;
    this.fx.rain.visible = false;
    this.sky.position.copy(c.position);
    r.render(this.scene, c);
    this.fx.rain.visible = rain;
    r.shadowMap.autoUpdate = auto;
    r.setScissorTest(false);
  }

  /** Drop resolution one notch at a time if the machine is struggling. */
  _adapt() {
    this.adaptT = (this.adaptT || 0) + 1;
    if (this.adaptT < 240 || this.noAdapt) return;
    this.adaptT = 0;
    const s = this.stats();
    if (s.avg > 21 && this.quality > 0.5) this.quality = Math.max(0.5, this.quality - 0.2);
    else return;
    this.resize();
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
      result: r.result && { arrived: r.result.arrived, delivered: r.result.delivered, win: r.result.win },
      endShown: !!this.endShown,
      best: { up: this.save.up, down: this.save.down },
      frame: this.stats(),
      render: this.mainInfo,
      memory: { ...this.renderer.info.memory },
      buildMs: this.buildMs,
      quality: this.quality,
      audio: this.audio.ctx ? { state: this.audio.ctx.state, level: this.audio.level(), counts: this.audio.count, songs: this.audio.songInfo } : null,
    };
  }
}
