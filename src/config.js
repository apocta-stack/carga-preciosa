// Every number worth tuning lives here. README.md explains what each group does to the feel.
// Units: metres, seconds, kilograms, newtons, radians. "g" values are multiples of gravity.

export const CONFIG = {
  world: {
    GRAVITY: 9.82,
    FIXED_DT: 1 / 120,
    MAX_SUBSTEPS: 8,
    SOLVER_ITERATIONS: 12,
    ACTIVE_RADIUS: 42, // physics props further than this from the truck are parked
  },

  road: {
    MUD_LENGTH: 0.6, // stretches of mud are this much shorter than the others: a struggle, not a wait
    LEGS_MIN: 4, // traverses across the mountain face (each ends in a switchback)
    LEGS_MAX: 5,
    LEG_X_MIN: 34, // how far left/right a traverse swings
    LEG_X_MAX: 62,
    HAIRPIN_R_MIN: 9,
    HAIRPIN_R_MAX: 12.5,
    GRADE_MIN: 0.07,
    GRADE_MAX: 0.135,
    HAIRPIN_GRADE: 0.05,
    HALF_WIDTH_MIN: 3.1,
    HALF_WIDTH_MAX: 4.3,
    SHOULDER: 1.7, // flat-ish metres beyond the edge before the hillside falls away
    BERM_HEIGHT: 0.42, // ridge of loose earth along the edge: catches a slow slide, not a fast one
    BRIDGES_MIN: 2,
    BRIDGES_MAX: 3,
    TOWN_RUN: 48, // metres of town street before each arch
  },

  truck: {
    MASS: 1500,
    ENGINE_FORCE: 9800,
    ENGINE_POWER: 82000,
    REVERSE_FORCE: 6500,
    REVERSE_SPEED: 3.6, // m/s: reversing faster than this feels like falling
    TOP_SPEED: 17.5, // m/s (63 km/h) - old truck
    BRAKE_FORCE: 13500,
    BRAKE_GRIP: 0.8, // most of the grip the foot brake may use, so the truck still steers while it slows down
    UNSTICK_FORCE: 11000, // N of help when the wheels spin and nothing moves (ramps up over a second)
    HANDBRAKE_REAR_GRIP: 0.45,
    FRONT_DRIVE: 0.35, // share of engine force on the front axle
    STEER_MAX: 0.56,
    STEER_AT_SPEED: 0.17,
    STEER_RATE: 3.2,
    SUSP_K: 31000,
    SUSP_C: 2700,
    SUSP_REST: 0.5,
    TIRE_STIFFNESS: 7.5,
    ROLL_INFLUENCE: 0.85, // 1 = tyre forces act at the ground (tippy), 0 = at the axle height
  },

  // grip = friction coefficient, drag = N per (m/s) per wheel, bump = metres of small-scale roughness
  surfaces: {
// Rule: no road is ever paved. Every surface is earth, mud, natural stone or planks, so no grey bases.
    dirt: { label: 'Dry dirt', wet: 'Wet dirt', wetColor: '#b07a4c', grip: 0.74, drag: 14, bump: 0.018, color: '#eab171' },
    mud: { label: 'Deep mud', grip: 0.36, drag: 165, bump: 0.02, color: '#99603a' },
    rock: { label: 'Loose rock', grip: 0.6, drag: 28, bump: 0.05, color: '#e3b27a' },
    wetrock: { label: 'Wet rock', grip: 0.45, drag: 16, bump: 0.035, color: '#c07f50' },
    plank: { label: 'Planks (?)', grip: 0.66, drag: 10, bump: 0.012, color: '#c98f58' },
    grass: { label: 'Off the road!', grip: 0.52, drag: 60, bump: 0.05, color: '#79ca52' },
    packed: { label: 'Packed dirt', wet: 'Wet dirt', wetColor: '#b07a4c', grip: 0.8, drag: 8, bump: 0.012, color: '#f3c485' },
    mudhole: { label: 'Mud hole!', grip: 0.32, drag: 330, bump: 0.03, color: '#5a301d' },
  },

  weather: {
    RAIN_GRIP_LOSS: 0.28, // grip lost at full wetness
    RAIN_MUD_DRAG: 0.25,
    FIRST_RAIN_MIN: 14,
    FIRST_RAIN_MAX: 40,
    SPIKE_CHANCE: 0.55,
    FOG_CLEAR: 0.0019,
    FOG_STORM: 0.0105,
  },

  passengers: {
    TOTAL_MIN: 8,
    TOTAL_MAX: 10,
    NUN_CHANCE: 0.45, // some days Sor Caridad needs a lift
    TARGET_MIN: 4,
    TARGET_MAX: 8,
    TARGET_LEVELS: 5, // each win on a road asks for one person more next time, up to this many; each loss for one less
    GRIP_STRENGTH: 0.95, // sideways force (in g) a calm passenger can hold
    GRIP_K: 190, // spring that keeps feet where they were planted
    GRIP_C: 20,
    SLIP_GRIP: 0.1, // share of grip left once they lose it
    BALANCE_K: 460, // how firmly they stay upright
    BALANCE_C: 30,
    TILT_THRESHOLD: 0.44, // sideways g before they start to lose stability
    TILT_DRAIN: 1.28, // stability lost per second per g above the threshold
    JOLT_THRESHOLD: 1.15, // vertical g (away from 1 g) that starts to hurt
    JOLT_DRAIN: 1.5,
    AIR_DRAIN: 0.7, // per second while the bed drops away under their feet
    RECOVERY: 0.22, // stability regained per second when calm
    MAX_DRAIN: 1.1, // most stability anyone can lose per second, however wild the ride
    HIT_DRAIN: 0.055, // stability lost per m/s of speed the truck suddenly loses (above 1.2 m/s)
    STAGGER: 0.8, // seconds between one person losing their grip and the next
    HUDDLE: 0.12, // stability everyone else gains by grabbing each other when someone goes
    SLIP_POP_UP: 2.7, // hop when grip breaks (m/s)
    SLIP_POP_OUT: 2.1,
    SLIP_SAVE_TIME: 1.25, // still in the bed after this long = they caught themselves
    SLIP_SAVE_STABILITY: 0.42,
    RECOVER_COST: 0.5, // stability everyone loses when the truck is put back on the road
  },

  ragdoll: {
    LAUNCH_BOOST: 1.3,
    SPIN: 5.5,
    FLAIL_TORQUE: 2.6,
    FLAIL_TIME: 2.4,
    BOUNCE: 0.42,
    FRICTION: 0.32,
    LINEAR_DAMPING: 0.04,
    ANGULAR_DAMPING: 0.12,
    SETTLE_SPEED: 0.6,
    GETUP_AFTER: 0.6,
    MAX_TIME: 6.5,
  },

  // whoever falls off runs after the truck; drive slowly and they climb back in
  chase: {
    SPEED: { dona: 6.6, farmer: 5, boy: 6, girl: 5.8, man: 5.6, woman: 5.4, mother: 5.4, kid: 5.8, kid2: 5.6, nun: 6.2 }, // m/s. Nobody outruns Doña Tencha.
    PARDONS: 1, // so often everybody lets it go; after that a rollover counts like any other fall
    PARDON_TILT: 0.42, // falls with the truck leaning further than this (1 = upright, 0 = on its side)...
    PARDON_SPEED: 2, // ...or slower than this are nobody's fault, and do not use up a second chance
    SECOND_CHANCES: 2, // how many times each rider will climb back in before they have had enough
    COMPLAIN_TIME: 1.2, // shake a fist first
    STAMINA_MIN: 17, // seconds of running before they give up
    STAMINA_MAX: 25,
    GIVE_UP_DISTANCE: 85,
    SCRAMBLE: 6, // m/s: how fast they come up the side of a bridge from the river
    REACH: 1.7, // metres from the tailgate
    BOARD_SPEED: 4.6, // m/s: slower than this and they can jump in
    CLIMB_TIME: 0.6,
    STABILITY: 0.6, // how steady they are once back in
    EMPTY_TIME: 16, // seconds an empty truck may wait before the run is over
  },

  // after the finish line: the last words are said before the results card covers them (seconds)
  ending: { WIN: 3.2, LOSE: 2.6, LONGEST: 9, SKIP: 1.8, SLOW: 1.2 }, // seconds in the square before the results; LONGEST = when somebody is still talking, SLOW = slow motion after losing everybody

  score: {
    BUS_SPEED: 5.4, // m/s: average speed of the bus you are racing (sets the third star)
  },

  bridge: {
    BOUNCE_K: 52000, // lower = saggier planks
    BOUNCE_DAMPING: 0.1, // lower = keeps wobbling
    NEIGHBOUR_K: 34000,
    TWIST_K: 42000, // lower = planks tip more under one wheel
    HALF_WIDTH: 1.75,
    PLANK_PITCH: 0.44,
    PLANK_MASS: 45,
  },

  // kilograms: what the truck feels when it hits them
  mass: {
    DONKEY: 180,
    COW: 460,
    BANANA_TRUCK: 1500,
    HORSE_AND_CART: 620,
    MOTO_AND_RIDER: 170,
    LOG: 380,
  },

  // how busy the road is. Hazards make the driving; "specials" make the stories, and only a few
  // of them turn up on any one drive, far apart, never two at once.
  events: {
    PEDESTRIANS: [1, 3],
    MOTOS: [1, 2],
    BOULDERS: [3, 4],
    LOGS: [1, 2],
    ROCKFALLS: [1, 2],
    MUDHOLES: [3, 6],
    SPECIALS: [2, 4], // how many different ones per drive
    SPECIAL_GAP: 85, // metres between one special and the next
    AGAIN: 0.15, // how likely one is to be back on the very next drive (1 = like any other)
    // chance weights: the higher, the more often it is one of the few
    WEIGHTS: { donkey: 1.3, hens: 1.3, cows: 1, iguana: 0.9, cart: 0.7, nun: 0.9, bananas: 0.9 },
  },

  // speech: one voice at a time
  talk: {
    READ_BASE: 1.3, // seconds a bubble stays up, before counting letters
    READ_PER_LETTER: 0.052,
    AFTER_VOICE: 1.3, // and never less than this after the voice has finished
    BETWEEN: 0.3, // pause between two speakers
    QUIET: 5, // silence after every conversation
    SMALL_TALK_MIN: 11, // seconds before anyone starts chatting again
    SMALL_TALK_MAX: 19,
    FAST: 10.5, // m/s at which people start to object
  },

  // before leaving: people climb on. Touching the gas hurries them up.
  boarding: {
    CLIMBERS: 4,
    WALK: 2.1, // m/s
    CLIMB_TIME: 1.0,
    EVERY: 1.6, // seconds between one climber and the next
  },

  // lowering the picture's sharpness when the machine cannot keep up (milliseconds per frame)
  quality: {
    CHECK: 240, // frames between two looks
    SLOW: 21,
    FAST: 17.5,
    HELPED: 0.9, // a step down must bring the time below this share, or it is undone
    TRIES: 2, // steps down tried before giving up on it
    WORSE: 1.4, // and is only tried again when things get this much slower
    STEP: 0.2,
    MIN: 0.5,
    CLIMBS: 2, // steps back up per page
  },

  controls: {
    WHEEL_DEAD: 0.03, // thumb this close to the wheel's middle steers straight (share of its width)
    WHEEL_REACH: 0.27, // and this much further out is full lock
    WHEEL_MIN: 0.3, // the least a touch on either side turns
    WHEEL_CURVE: 1, // above 1 is gentler near the middle
    WHEEL_LOOK: 74, // degrees the drawn wheel turns at full lock
    STICK_DEAD: 0.14, // a controller stick closer to the middle than this counts as let go
    STICK_CURVE: 1.4,
    CRAMPED: 600, // sideways phones lower than this show the replay and the message box one after the other
    TIP_WAIT: 2.4, // seconds a message waits for the replay on a small screen, then the replay makes room
    REPLAY_HOLD: 1.5, // seconds each picture of a fall stays before the next one may take its place
    BUBBLES: [1, 2, 3], // most speech bubbles at once: low screens, other touch screens, computers
    REPLAY: { WIDTH: 0.23, MIN: 150, MAX: 340, TV: 460 }, // the picture of whoever fell: share of the screen width, then limits in pixels
    TAIL: 110, // pixels: a speech bubble further than this from its speaker says who is talking
    RESCUE_AGAIN: 2, // seconds before the next push out: nervous thumbs tap twice
    RESCUE_AFTER: 1.5, // seconds standing still before the Rescue sign appears
  },

  camera: {
    DISTANCE: 24,
    HEIGHT: 17,
    LOOK_AHEAD: 3.6,
    FOV: 25, // a long lens from far away reads almost isometric
    ANGLE: 0.4, // three-quarter view: how far round to the side the camera sits (radians)
    YAW_LAG: 2.1,
    SHAKE: 0.55,
    SLIDE: { TITLE: 0.15, WIDE: 0.2, TALL: 0.2 }, // how far the picture moves out from under the menu and the results card (share of the screen)
  },
};

export const SURFACE_NAMES = ['dirt', 'mud', 'rock', 'wetrock', 'plank', 'grass', 'packed', 'mudhole'];
export const SURF = Object.fromEntries(SURFACE_NAMES.map((n, i) => [n, i]));

export const GROUP = { GROUND: 1, TRUCK: 2, RIDER: 4, RAGDOLL: 8, PROP: 16, BRIDGE: 32, DEBRIS: 64 };
