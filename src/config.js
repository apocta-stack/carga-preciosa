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
    REVERSE_FORCE: 5500,
    TOP_SPEED: 17.5, // m/s (63 km/h) - old truck
    BRAKE_FORCE: 13500,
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
    dirt: { label: 'Dry dirt', grip: 0.74, drag: 14, bump: 0.018, color: '#c99665' },
    mud: { label: 'Deep mud', grip: 0.36, drag: 165, bump: 0.02, color: '#78533a' },
    rock: { label: 'Loose rock', grip: 0.6, drag: 28, bump: 0.05, color: '#bd946b' },
    wetrock: { label: 'Wet rock', grip: 0.45, drag: 16, bump: 0.035, color: '#8a6247' },
    plank: { label: 'Planks (?)', grip: 0.66, drag: 10, bump: 0.012, color: '#a98158' },
    grass: { label: 'Off the road!', grip: 0.52, drag: 60, bump: 0.05, color: '#95a765' },
    packed: { label: 'Packed dirt', grip: 0.8, drag: 8, bump: 0.012, color: '#d3ab7a' },
    mudhole: { label: 'MUD HOLE', grip: 0.32, drag: 330, bump: 0.03, color: '#573a28' },
  },

  weather: {
    RAIN_GRIP_LOSS: 0.28, // grip lost at full wetness
    RAIN_MUD_DRAG: 0.25,
    FIRST_RAIN_MIN: 14,
    FIRST_RAIN_MAX: 40,
    SPIKE_CHANCE: 0.55,
    FOG_CLEAR: 0.0034,
    FOG_STORM: 0.0105,
  },

  passengers: {
    TOTAL_MIN: 8,
    TOTAL_MAX: 10,
    TARGET_MIN: 4,
    TARGET_MAX: 8,
    GRIP_STRENGTH: 0.95, // sideways force (in g) a calm passenger can hold
    GRIP_K: 190, // spring that keeps feet where they were planted
    GRIP_C: 20,
    SLIP_GRIP: 0.1, // share of grip left once they lose it
    BALANCE_K: 460, // how firmly they stay upright
    BALANCE_C: 30,
    TILT_THRESHOLD: 0.44, // sideways g before they start to lose stability
    TILT_DRAIN: 1.7, // stability lost per second per g above the threshold
    JOLT_THRESHOLD: 1.15, // vertical g (away from 1 g) that starts to hurt
    JOLT_DRAIN: 1.5,
    AIR_DRAIN: 0.7, // per second while the bed drops away under their feet
    RECOVERY: 0.22, // stability regained per second when calm
    MAX_DRAIN: 1.1, // most stability anyone can lose per second, however wild the ride
    HIT_DRAIN: 0.055, // stability lost per m/s of speed the truck suddenly loses (above 1.2 m/s)
    STAGGER: 0.42, // seconds between one person losing their grip and the next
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
    GETUP_AFTER: 1.1,
    MAX_TIME: 9,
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
    HORSE_AND_CART: 620,
    MOTO_AND_RIDER: 170,
  },

  events: {
    PEDESTRIANS: [3, 6],
    DONKEYS: [1, 3],
    MOTOS: [2, 3],
    CARTS: [0, 1],
    BOULDERS: [3, 5],
    LOGS: [1, 2],
    ROCKFALLS: [1, 2],
    MUDHOLES: [3, 6],
  },

  camera: {
    DISTANCE: 24,
    HEIGHT: 17,
    LOOK_AHEAD: 3.6,
    FOV: 25, // a long lens from far away reads almost isometric
    ANGLE: 0.4, // three-quarter view: how far round to the side the camera sits (radians)
    YAW_LAG: 2.1,
    SHAKE: 0.55,
  },
};

export const SURFACE_NAMES = ['dirt', 'mud', 'rock', 'wetrock', 'plank', 'grass', 'packed', 'mudhole'];
export const SURF = Object.fromEntries(SURFACE_NAMES.map((n, i) => [n, i]));

export const GROUP = { GROUND: 1, TRUCK: 2, RIDER: 4, RAGDOLL: 8, PROP: 16, BRIDGE: 32, DEBRIS: 64 };
