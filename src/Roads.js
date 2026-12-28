/**
 * Every road has a number, and the number is the road: same bends, same bridges, same rocks, on any machine.
 * The name comes from the number too, so two people talking about "La Cuesta de la Suegra" mean the same one.
 */
export const ROADS = 9999;

const WAYS = [
  ['La Cuesta', 'Hill'],
  ['La Vuelta', 'Bend'],
  ['El Paso', 'Pass'],
  ['El Atajo', 'Shortcut'],
  ['La Loma', 'Ridge'],
  ['El Camino', 'Road'],
  ['La Ladera', 'Slope'],
];
// never a real place, and never at anybody's expense but the driver's
const OF = [
  ['del Burro', 'Donkey'],
  ['de la Suegra', 'Mother-in-law'],
  ['del Susto', 'Fright'],
  ['sin Frenos', 'No-brakes'],
  ['del Perdón', 'Forgiveness'],
  ['de la Gallina', 'Hen'],
  ['del Compadre', 'Old Friend'],
  ['de los Tomates', 'Tomato'],
  ['de la Monja', 'Nun'],
  ['del Padrenuestro', 'Say-your-prayers'],
  ['de la Paciencia', 'Patience'],
  ['del Resbalón', 'Slip'],
  ['de la Iguana', 'Iguana'],
  ['del Sombrero', 'Lost Hat'],
  ['de la Siesta', 'Nap'],
  ['del Lodo', 'Mud'],
  ['de los Primos', 'Cousins'],
  ['de la Vaca', 'Cow'],
  ['del Café', 'Coffee'],
  ['del Milagro', 'Miracle'],
  ['de la Tía', 'Aunt'],
  ['del Mango', 'Mango'],
  ['de la Prisa', 'Hurry'],
];

export const roadNumber = (n) => Math.min(ROADS, Math.max(1, Math.floor(+n) || 1));
export function roadName(n) {
  const [a, en] = WAYS[(n * 5 + (n >> 4)) % WAYS.length];
  const [b, of] = OF[(n * 7 + (n >> 3)) % OF.length];
  return { es: `${a} ${b}`, en: `${of} ${en}` };
}
export const roadKey = (n, direction) => `${n}${direction === 'up' ? 'u' : 'd'}`;

/** The same road for everybody who plays on the same day; one day up the mountain, the next day down. */
export function todaysRoad(now = new Date()) {
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 864e5);
  return { road: ((day * 2654435761) >>> 0) % ROADS + 1, direction: day % 2 ? 'down' : 'up' };
}

/** What the driver is allowed to drive. Only a title: it opens nothing. [stars needed, Spanish, English] */
export const LICENCES = [
  [0, 'de pescar', 'Fishing licence'],
  [3, 'de burro', 'Donkey licence'],
  [8, 'de bicicleta', 'Bicycle licence'],
  [15, 'de tractor', 'Tractor licence'],
  [26, 'de camión, prestada', 'Truck licence, borrowed'],
  [40, 'de camión', 'Truck licence'],
  [60, 'de bus, con asientos', 'Bus licence, with seats'],
  [90, 'del Padre Nuestro', 'Blessed by the nun'],
];
export function licence(stars) {
  let i = 0;
  while (i + 1 < LICENCES.length && stars >= LICENCES[i + 1][0]) i++;
  const [from, es, en] = LICENCES[i];
  const next = LICENCES[i + 1]?.[0] ?? null;
  return { i, es, en, from, next };
}

export const clock = (secs) => `${Math.floor(secs / 60)}:${String(Math.floor(secs % 60)).padStart(2, '0')}`;

/** Who drives this road faster than you, slowest first: a share of the time the bus needs. */
export const RIVALS = [
  { id: 'bus', en: 'the bus', at: 1 },
  { id: 'bananas', en: 'the banana truck', at: 0.87 },
  { id: 'moto', en: 'the motorbike', at: 0.76 },
];
export const beaten = (time, par) => RIVALS.filter((r) => time <= par * r.at).length;
