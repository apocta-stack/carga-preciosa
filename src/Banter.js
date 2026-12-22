import { SURF } from './config.js';
import { STATE } from './Passengers.js';

/**
 * What the passengers say when nothing (or everything) is happening. For them this is an ordinary
 * Tuesday: the joke is the truck, the road and the driver, never the people.
 *
 * A talk is a list of [who, Spanish, English]. `who` is a passenger type, or '*' for anyone else.
 */
const CALM = [
  [['dona', 'Ayer fue peor.', 'Yesterday was worse.']],
  [['farmer', 'Antes íbamos en el techo.', 'We used to ride on the roof.'], ['kid', '¿Puedo?', 'Can I?'], ['mother', 'No.', 'No.']],
  [['man', '¿Y el cinturón?', 'Where is the seat belt?'], ['*', '¿El qué?', 'The what?']],
  [['kid', '¿Ya llegamos?', 'Are we there yet?'], ['*', 'No.', 'No.']],
  [['girl', 'No hay señal.', 'No signal.'], ['boy', 'No hay camino.', 'No road, either.']],
  [['mother', 'Por fin se durmió.', 'Finally asleep.']],
  [['farmer', 'El chofer es mi primo.', 'The driver is my cousin.'], ['*', 'Ah. Con razón.', 'Ah. That explains it.']],
  [['woman', 'Cuidado con los tomates.', 'Mind the tomatoes.'], ['man', '¿Cuáles tomates?', 'What tomatoes?']],
  [['boy', 'Miren, sin manos.', 'Look, no hands.'], ['dona', 'Ya vamos a ver.', "We'll see about that."]],
  [['man', 'Primera clase va adelante.', 'First class is up front.']],
  [['dona', 'Tiene licencia, ¿verdad?', 'He has a licence, right?'], ['*', 'De pescar.', 'For fishing.']],
  [['woman', '¿Y los frenos?', 'How are the brakes?'], ['farmer', 'Son opcionales.', 'Optional.']],
  [['girl', '¿Cuántos caben?', 'How many fit in here?'], ['*', 'Uno más.', 'One more.']],
  [['kid2', 'Quiero ir al baño.', 'I need the toilet.'], ['mother', 'En Cabañas.', 'In Cabañas.']],
];
const ON = {
  fall: [
    [['*', 'Más campo.', 'More room.']],
    [['*', '¿Quién era?', 'Who was that?'], ['*', 'Debía dinero.', 'They owed me money.']],
    [['*', 'Esa no era su parada.', "That wasn't their stop."]],
    [['dona', 'No se agarró.', "Didn't hold on."]],
    [['*', 'Dejó el almuerzo.', 'They left their lunch.'], ['*', 'Mío.', 'Mine.']],
    [['kid', '¡Yo también quiero!', 'My turn!']],
    [['farmer', 'Iba sin sombrero.', 'That is what you get with no hat.']],
  ],
  bridge: [
    [['man', 'Este puente lo hizo mi tío.', 'My uncle built this bridge.'], ['*', '¿El carpintero?', 'The carpenter?'], ['man', 'El otro.', 'The other one.']],
    [['*', 'Nadie respire.', 'Nobody breathe.']],
    [['woman', 'Faltan tablas.', 'There are planks missing.'], ['farmer', 'Las importantes no.', 'Not the important ones.']],
    [['dona', 'Padre nuestro…', 'Our Father…']],
  ],
  mudhole: [
    [['girl', 'Spa gratis.', 'Free spa day.']],
    [['*', 'Yo venía de blanco.', 'I was wearing white.']],
    [['boy', 'Todo bajo control.', 'Everything under control.'], ['*', '¿De quién?', "Whose?"]],
  ],
  rain: [
    [['*', 'Cierren la ventana.', 'Close the window.'], ['*', '¿Cuál ventana?', 'What window?']],
    [['woman', 'Ya me bañé hoy.', 'I already showered today.']],
    [['farmer', 'Bueno para el café.', 'Good for the coffee.']],
  ],
  air: [
    [['kid', '¡Otra vez!', 'Again!']],
    [['*', 'Dejé el estómago atrás.', 'I left my stomach back there.']],
    [['dona', 'Eso no se hace.', 'We do not do that.']],
  ],
  tilt: [
    [['*', '¡Casi!', 'Almost!']],
    [['*', '¿Ese era el barranco?', 'Was that the cliff?'], ['*', 'No mire.', "Don't look."]],
  ],
  recover: [[['*', 'Empujen, pues.', 'Push, then.']], [['man', 'Pagué por ir, no por empujar.', 'I paid to ride, not to push.']]],
  idle: [[['*', '¿Se apagó?', 'Did it die?']], [['dona', 'Rapidito, que hay misa.', 'Hurry up, there is Mass.']]],
  bus: [[['girl', 'Ese bus lleva asientos.', 'That bus has seats.'], ['*', 'Lujos.', 'Luxury.']]],
  donkey: [[['farmer', 'Él iba primero.', 'He was here first.']]],
};

export class Banter {
  constructor(round) {
    this.r = round;
    this.rng = round.rng;
    this.queue = [];
    this.next = 5;
    this.quiet = 0;
    this.used = new Set();
    this.idle = 0;
    this.tilted = false;
    this.wasBridge = false;
    const b = round.bus;
    b.on('fall', () => this.start('fall', 1.1, 0.75));
    b.on('downpour', () => this.start('rain', 1.6, 1));
    b.on('land', ({ air }) => air > 0.4 && this.start('air', 0.5, 0.8));
    b.on('recover', () => this.start('recover', 0.8, 1));
    b.on('bus', () => this.start('bus', 1.4, 1));
    b.on('donkey', ({ quiet }) => !quiet && this.start('donkey', 1, 0.6));
  }

  riders() {
    return this.r.passengers.list.filter((p) => p.state === STATE.RIDING);
  }

  /** Cast a talk with people who are actually on board. Missing roles mean the talk cannot happen. */
  cast(talk) {
    const here = this.riders();
    const out = [];
    let last = null;
    for (const [who, es, en] of talk) {
      const options = here.filter((p) => (who === '*' ? p !== last : p.type === who));
      if (!options.length) return null;
      last = this.rng.pick(options);
      out.push({ p: last, es, en });
    }
    return out;
  }

  start(kind, delay = 0, chance = 1) {
    if (!this.r.started || this.r.finished || this.quiet > 0 || this.queue.length || !this.rng.chance(chance)) return;
    const pool = (ON[kind] || CALM).filter((t) => !this.used.has(t));
    for (const talk of this.rng.shuffle(pool.slice())) {
      const lines = this.cast(talk);
      if (!lines) continue;
      this.used.add(talk);
      let t = delay;
      for (const l of lines) {
        this.queue.push({ ...l, t });
        t += 1.25 + l.es.length * 0.02;
      }
      this.quiet = t + 1.5;
      this.next = this.rng.range(8, 13);
      return;
    }
  }

  step(dt) {
    const { r } = this;
    if (!r.started) return;
    this.quiet -= dt;
    for (const l of this.queue) {
      l.t -= dt;
      if (l.t <= 0 && l.p.state === STATE.RIDING) r.bus.emit('say', { p: l.p, es: l.es, en: l.en, life: 1.5 + l.es.length * 0.03, pos: () => (l.p.state === STATE.RIDING ? l.p.body.position : null) });
    }
    this.queue = this.queue.filter((l) => l.t > 0);
    if (r.finished) return;

    const near = !!r.road.bridgeAt(r.s + r.dir * 5, 1);
    if (near && !this.wasBridge) this.start('bridge', 0, 0.8);
    this.wasBridge = near;
    const t = r.truck;
    if (t.surface === SURF.mudhole && this.last !== SURF.mudhole) this.start('mudhole', 0.6, 0.7);
    this.last = t.surface;
    if (t.up.y < 0.84) this.tilted = true;
    else if (this.tilted && t.up.y > 0.95) {
      this.tilted = false;
      this.start('tilt', 0.4);
    }
    this.idle = t.absSpeed < 0.4 ? this.idle + dt : 0;
    if (this.idle > 6) {
      this.idle = -9;
      this.start('idle');
    }
    // small talk only when nobody is busy surviving
    this.next -= dt;
    if (this.next < 0 && r.passengers.stress < 0.45) this.start('calm');
  }
}
