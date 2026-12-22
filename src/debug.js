import { Autopilot } from './Autopilot.js';
import { CONFIG } from './config.js';

/**
 * Development only: window.__GAME__ and named scenes (?scene=bridge&seed=12).
 * Scenes set up a moment directly so it can be looked at or measured without playing up to it.
 */
export function installScenes(game, params) {
  const dt = CONFIG.world.FIXED_DT;
  let advisor = null;
  if (params.has('seed')) game.fixedSeed = +params.get('seed'); // same road on every start
  const api = {
    game,
    config: CONFIG,
    snapshot: () => game.snapshot(),
    /** Run the simulation without drawing. */
    fast(seconds, controls) {
      const n = Math.round(seconds / dt);
      for (let i = 0; i < n; i++) game.round.step(dt, controls || game._controls({ steer: 0, throttle: 0, handbrake: false }, dt));
      return api.snapshot();
    },
    autopilot(skill = 0.9) {
      game.bot = new Autopilot(game.round, skill);
    },
    manual() {
      game.bot = null;
    },
    freeze(on = true) {
      game.frozen = on;
    },
    draw: () => game._draw(1 / 60),
    /** What a driver of this skill would do now, plus what the keys are doing. Nothing is applied. */
    advice(skill = 0.9) {
      if (!advisor || advisor.r !== game.round) advisor = new Autopilot(game.round, skill);
      return { want: { ...advisor.update(1 / 30) }, have: { ...game.input.state } };
    },
  };
  window.__GAME__ = api;

  const name = params.get('scene');
  if (!name) return false;
  const seed = +(params.get('seed') ?? 7);
  const direction = params.get('dir') ?? 'up';
  const begin = (opts) => {
    game._build({ seed, direction, ...opts });
    game.ui.attach(game.round);
    game.ui.show(null);
    game.ui.hud(true);
    game.input.driving = true;
    game.state = 'driving';
  };
  const drive = (secs, skill = 0.9) => {
    api.autopilot(skill);
    api.fast(secs);
    game.rig.snap = true;
    game.rig.yaw = Math.atan2(-game.round.truck.fwd.x, -game.round.truck.fwd.z);
  };
  const scenes = {
    town: () => begin({ weather: 0 }),
    road: () => {
      begin({ weather: 0 });
      drive(14);
    },
    hairpin: () => {
      begin({ weather: 0, obstacles: {} });
      const r = game.round.road;
      const h = r.kind.indexOf('h');
      begin({ weather: 0, obstacles: {}, startS: h - 12 });
      drive(2.6);
    },
    bridge: () => {
      begin({ weather: 0 });
      const b = game.round.road.bridges[0];
      begin({ weather: 0, obstacles: {}, startS: b.s - 13 * (direction === 'up' ? 1 : -1) });
      drive(2.6);
    },
    storm: () => {
      begin({ weather: 1 });
      drive(16);
    },
    falling: () => {
      begin({ weather: 0, obstacles: {}, startS: 90 });
      drive(3, 0.6);
      game.round.passengers.list.slice(0, 4).forEach((p, i) => {
        p.home.x = (i % 2 ? 1 : -1) * 0.6;
        p.stability = -1;
        game.round.passengers._slip(p, { x: i % 2 ? -4 : 4, y: 0, z: 0 });
      });
      api.fast(0.55);
    },
    chase: () => {
      scenes.falling();
      for (let i = 0; i < 40 && !game.round.passengers.list.some((p) => p.run && p.run.d < 9); i++) api.fast(0.25);
      game.rig.snap = true;
    },
    ending: () => {
      begin({ weather: 0, obstacles: {} });
      const r = game.round;
      begin({ weather: 0, obstacles: {}, startS: r.finishS - r.dir * 22 });
      game.input.driving = false;
      drive(1.2);
    },
    flipped: () => {
      begin({ weather: 0, obstacles: {}, startS: 90 });
      const b = game.round.truck.body;
      b.position.y += 1;
      b.quaternion.setFromEuler(0, 0.4, 2.9);
      api.fast(1.2, { steer: 0, throttle: 0, handbrake: false });
    },
    arrive: () => {
      begin({ weather: 0, obstacles: {} });
      const r = game.round;
      begin({ weather: 0, obstacles: {}, startS: r.finishS - r.dir * 22 });
      drive(1.2);
    },
    meet: () => {
      // ?scene=meet&what=cows : drive up to one of the things that can turn up on the road
      const what = params.get('what') ?? 'donkey';
      begin({ weather: 0, obstacles: { [what]: 1 }, nun: what === 'nun' ? false : undefined });
      const it = game.round.obstacles.items[0];
      const s = Math.max(20, it.s - +(params.get('from') ?? 20) * game.round.dir);
      begin({ weather: 0, obstacles: { [what]: 1 }, startS: s, nun: what === 'nun' ? false : undefined });
      if (params.has('ram')) {
        // a driver who sees nothing: aims straight at it
        const it = game.round.obstacles.items[0];
        if ('lat' in it) it.lat = +params.get('ram');
        const blind = Object.create(game.round, { obstacles: { value: { items: [] } }, passengers: { value: { running: [] } } });
        game.bot = new Autopilot(blind, 0.7);
        if (what === 'moto') Object.defineProperty(it, 'pick', { get: () => 0.0001, set() {} });
        api.fast(+(params.get('t') ?? 0.5));
        game.rig.snap = true;
      } else drive(+(params.get('t') ?? 2), +(params.get('skill') ?? 0.4));
    },
    boarding: () => {
      begin({ weather: 0, nun: params.has('nun') || undefined });
      game.round.board();
      game.board = 1;
      const n = +(params.get('t') ?? 4) / dt;
      for (let i = 0; i < n; i++) game.round.step(dt, { steer: 0, throttle: 0, handbrake: false });
      game.rig.snap = true;
    },
    cast: () => {
      begin({ weather: 0, obstacles: {}, total: 10 });
    },
  };
  if (!scenes[name]) {
    console.warn('Unknown scene', name, Object.keys(scenes));
    return false;
  }
  scenes[name]();
  game.run();
  return true;
}
