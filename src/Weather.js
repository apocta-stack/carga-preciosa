import { CONFIG } from './config.js';
import { Rng, damp, clamp } from './util.js';

/** Rain is a number from 0 to 1. Wetness follows it slowly and is what the tyres feel. */
export class Weather {
  constructor({ seed, bus, fixed }) {
    const W = CONFIG.weather;
    this.rng = new Rng(seed + 313);
    this.bus = bus;
    this.fixed = fixed; // test scenes can pin the weather
    this.rain = fixed ?? 0;
    this.target = fixed ?? 0;
    this.wetness = fixed ?? 0;
    this.flash = 0;
    this.next = this.rng.range(W.FIRST_RAIN_MIN, W.FIRST_RAIN_MAX);
    if (new Rng(seed + 77).chance(W.DRY)) this.next = Infinity; // some days stay fine
    this.thunder = 4;
    this.t = 0;
  }

  step(dt) {
    this.t += dt;
    const rng = this.rng;
    if (this.fixed === undefined) {
      this.next -= dt;
      if (this.next <= 0) {
        const before = this.target;
        if (this.target < 0.15) {
          // either a drizzle or the sky simply falls down
          this.target = rng.chance(CONFIG.weather.SPIKE_CHANCE) ? rng.range(0.8, 1) : rng.range(0.3, 0.55);
          this.next = rng.range(12, 24);
        } else if (this.target < 0.7 && rng.chance(0.5)) {
          this.target = 1;
          this.next = rng.range(9, 16);
        } else {
          this.target = rng.chance(0.6) ? 0 : rng.range(0.15, 0.3);
          this.next = rng.range(12, 26);
        }
        if (this.target > 0.75 && before < 0.75) this.bus.emit('downpour', {});
        else if (this.target < 0.1 && before > 0.1) this.bus.emit('clearing', {});
      }
    }
    this.rain = damp(this.rain, this.target, this.target > this.rain ? 0.8 : 0.4, dt);
    this.wetness = damp(this.wetness, clamp(this.rain * 1.25, 0, 1), this.rain > this.wetness ? 0.5 : 0.06, dt);
    this.flash = Math.max(0, this.flash - dt * 3.2);
    if (this.rain > 0.7) {
      this.thunder -= dt;
      if (this.thunder < 0) {
        this.thunder = rng.range(5, 13);
        this.flash = 1;
        this.bus.emit('thunder', { delay: rng.range(0.25, 1.3) });
      }
    }
  }
}
