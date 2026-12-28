// Every number worth tuning lives here. README.md explains what each group does to the feel.
// Units: metres, seconds, kilograms, newtons, radians. "g" values are multiples of gravity.

export const CONFIG = {
  world: {
    HOURS: ['noon', 'noon', 'morning', 'gold'], // times of day, as often as they are listed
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
    POLES: 3.3, // m from the edge of the road to the telephone poles: room for a mistake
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
    BOXED: 2.5, // s between two trees, gas and reverse both tried, before they give way
    AIR: { AHEAD: 0.35, LEVEL: 14, CALM: 6 }, // off the ground the truck turns toward the slope it will meet in so many seconds; how firmly, and how calmly
    // off the road the nose rides up a slope: from this speed (m/s), looking so far ahead (s), m above the ground, N per kg per m too deep, m at most, steepest slope
    SKI: { FROM: 3, AHEAD: 0.2, CLEAR: 0.08, LIFT: 70, MOST: 0.7, STEEPEST: 1 },
    HEAVE: 0.7, // m/s: how fast a nose dug into a slope comes up out of it, with the pedal down
    STEADY: 22, // N·m per kg: keeps it upright meanwhile
    STEADY_CALM: 2.5,
    UNSTICK_FORCE: 11000, // N of help when the wheels spin and nothing moves (ramps up over a second)
    HANDBRAKE_REAR_GRIP: 0.45,
    FENCE: 0.94, // share of its speed the truck keeps each time it breaks a piece of fence
    TRACKS: 260, // pieces of tyre track each back wheel leaves before the first one fades
    PLOUGH_EASE: 0.7, // share of the engine held back at full lock, so the front wheels turn instead of ploughing on
    HOLD_GRIP: 1, // the grip of four locked wheels when parked, whatever they stand on
    GRASS_HOLD: 7, // m/s: beside the road the handbrake stops all four wheels from this speed down: no slides into trees
    HANDBRAKE_HOLD: 3, // m/s: slower than this it stops all four wheels and holds the truck on any hill; faster, only the back ones, for slides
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
    LOOKS_WET: 0.4, // wetness above which the label under the speed says wet
    RAIN_GRIP_LOSS: 0.28, // grip lost at full wetness
    RAIN_MUD_DRAG: 0.25,
    DRY: 0.3, // share of roads where it does not rain at all
    FIRST_RAIN_MIN: 14,
    FIRST_RAIN_MAX: 40,
    SPIKE_CHANCE: 0.55,
    FOG_CLEAR: 0.0019,
    FOG_STORM: 0.0062,
  },

  scenery: {
    BOW: { DOWN: 9, UP: 6, DAMP: 0.35, THIN: 0.6 }, // a tree that lets the truck by: how fast it goes over and comes up (1/s), how much it swings after, how thin it lies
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
    TILT_DRAIN: 1.8, // stability lost per second per g above the threshold
    JOLT_THRESHOLD: 1.15, // vertical g (away from 1 g) that starts to hurt
    JOLT_DRAIN: 1.5,
    AIR_DRAIN: 0.7, // per second while the bed drops away under their feet
    RECOVERY: 0.22, // stability regained per second when calm
    SLIDE_DRAIN: 0.35, // per second while their feet slide in a bend or a jolt
    REST: 0.4, // seconds of standing still after which nobody can fall any more; a crash throws them before that
    SAFE_SPEED: 1.5, // m/s: nobody falls off a truck that has stopped
    PARKED_TILT: 0.72, // how far a parked truck may lean before people really slide off it (sideways pull, in g)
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
    UPRIGHT: 0.7, // how level the truck must stand for anybody to climb in; tilted more than this, a rescue is offered instead
    REST_WIND: 0.3, // how fast runners tire while the truck stands and waits for them
    EMPTY_WAIT: 40, // seconds more, as long as it stands still and people are running to it
    EMPTY_TIME: 16, // seconds an empty truck may wait before the run is over
  },

  // after the finish line: the last words are said before the results card covers them (seconds)
  ending: { WIN: 4.2, LOSE: 2.6, LONGEST: 9, SKIP: 1.8, SLOW: 1.2 }, // seconds in the square before the results; LONGEST = when somebody is still talking, SLOW = slow motion after losing everybody

  score: {
    ROADS_KEPT: 60, // how many roads the game remembers your best on
    TODAY_LEVEL: 2, // the road of the day asks the same of everybody: 4 people, plus this, plus a dice
    PERFECT_BEATS: 2, // rivals left behind, with nobody ever falling out, for a PERFECTO: the bus and the banana truck
    QUARTERS: [0.25, 0.5, 0.75], // of the road: where the gap to your own best is shown
    RESCUE_COST: 5, // seconds on the clock each time everybody has to push
    BUS_SPEED: 5.4, // m/s: average speed of the bus you are racing (sets the third star)
  },

  /** Applause: what each good move is worth. The next one counts double, then triple... until somebody falls out. */
  style: {
    BESIDE: 5, // m from the edge of a bridge that still count as falling off it
    HANGING: 0.6, // m from the edge where the middle of the truck means a wheel in the air: no clean bridge
    ONE_BUMP: 0.6, // seconds: whoever slips this soon after somebody else did it for the same reason
    CHAIN: 5,
    CLOSE: 50,
    BRIDGE: 100,
    BEND: 100,
    JUMP: 100,
    SCOOP: 50, // less than not losing them
    SHORTCUT: 150,
    GAP: 0.7, // metres: a near miss
    CLOSE_SPEED: 6.5, // m/s: slower than this is just parking
    AIR: 0.32, // seconds with no wheel on the ground
    SCOOP_SPEED: 1.4, // m/s: rolling, not waiting
    BEND_CURVE: 0.055, // 1/m
    BENT: 0.018, // 1/m: anything straighter than this, and it was the steering
    BEND_LONG: 10, // metres
    BEND_SPEED: 5.6, // m/s at the slowest point
  },

  bridge: {
    BOUNCE_K: 52000, // lower = saggier planks
    BOUNCE_DAMPING: 0.1, // lower = keeps wobbling
    NEIGHBOUR_K: 34000,
    TWIST_K: 42000, // lower = planks tip more under one wheel
    HALF_WIDTH: 1.75,
    PLANK_PITCH: 0.44,
    KERB_IN: 0.14, // the log along each edge sits this far in
    KERB_FLARE: 0.34, // before the planks the logs open out like a funnel: metres per metre...
    KERB_REACH: 5, // ...starting this far ahead
    KERB_K: 60000, // N per metre a wheel climbs into the log
    KERB_C: 5200, // N per m/s it takes out of the slide
    KERB_MAX: 15000, // N per wheel: turns a clumsy crossing round, not a crazy one
    KERB_OVER: 0.42, // metres: past this the wheel is over the log and gone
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

  // the horn: who hears it, and what it is good for
  /** Others on the road make room at walking pace; they never shove the truck. */
  obstacles: {
    BUSY_AHEAD: 60, // m: no advice in the middle of the screen with traffic this near
    SCARY: 3, // m/s: slower than this, people on foot do not shout at the truck
    PRAY: 24, // seconds between two prayers of the nun on the road
    PULL_OVER: 1.1, // m/s sideways
    BACK_UP: 2.4, // m/s: the banana truck, honked at nose to nose
    BACK_TIME: 3.5, // seconds
    HUMP: { HIGH: 0.3, WIDE: 0.75, PRESS: 0.09, LIES: 0.16, ROOT: 1 }, // m: a fallen trunk under the wheels
    PLANT: 0.9, // speed kept when a banana plant snaps
  },

  horn: {
    HEARD: 32, // metres ahead
    COWS_HURRY: 4, // seconds the herd trots out of the way
    COWS_ASIDE: 1.1, // metres it moves over
    RUNNERS: 4, // seconds whoever runs after the truck finds new strength...
    SPRINT: 1.3, // ...and how much faster they go
    SECOND_WIND: 5, // seconds added to their breath, once per run
    NUISANCE: 3, // honks within PATIENCE seconds before the people in the back complain
    PATIENCE: 5,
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
    CHOICE: 6, // a new road is picked out of this many: the one with the fewest specials met last time
    // chance weights: the higher, the more often it is one of the few
    WEIGHTS: { donkey: 1.3, hens: 1.3, cows: 1, iguana: 0.9, cart: 0.7, nun: 0.9, bananas: 0.9 },
  },

  // speech: one voice at a time
  talk: {
    STILL: 1, // m/s: nobody shouts about the driving below this
    READ_BASE: 1.3, // seconds a bubble stays up, before counting letters
    READ_PER_LETTER: 0.052,
    AFTER_VOICE: 1.3, // and never less than this after the voice has finished
    BETWEEN: 0.3, // pause between two speakers
    QUIET: 5, // silence after every conversation
    SMALL_TALK_MIN: 11, // seconds before anyone starts chatting again
    SMALL_TALK_MAX: 19,
    CHEER: 3, // good moves in a row before somebody says something nice
    BRIDGE_FAST: 7.5, // m/s at which a bridge deserves another conversation
    BRAKE: 5, // m/s per second: anything harder gets commented on
    FAST: 10.5, // m/s at which people start to object
  },

  // before leaving: people climb on. Touching the gas hurries them up.
  arrival: {
    BRAKE: 0.55, // how firmly the truck pulls up in the square
    STOP: 17, // m past the arch
    DECEL: 3.4, // m/s2
    ROLL: 5, // m/s: whoever crawls in rolls on at least this fast
    SPEED: 0.7, // m/s: slow enough to climb down
    PAUSE: 0.2, // seconds
    EVERY: 0.3, // seconds between one and the next
    CLIMB_TIME: 0.55,
    WALK: 2.4, // m/s
    BUS_AT: 32, // m past the arch: where the bus stands if it was faster
    BUS_LAT: 3.1, // m beside the middle of the street, on the side the results card leaves free
    BUS_SEEN: 45, // m: it only takes its place while nobody can see it do so
    BUS_LATE: 6, // seconds before the bus honks if you were faster
  },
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
    REPLAY_ROAD: 20, // m ahead: the picture of a fall keeps off the side of the screen where the road is
    REPLAY_SHOW: 5.2, // seconds the picture stays
    REPLAY_SHOW_SMALL: 3.2, // on a phone, where it covers road; the album keeps it anyway
    REPLAY_HOLD: 1.5, // seconds each picture of a fall stays before the next one may take its place
    BUBBLES: [1, 2, 3], // most speech bubbles at once: low screens, other touch screens, computers
    REPLAY: { SMALL: 128, WORDY: 175, WIDTH: 0.23, MIN: 150, MAX: 340, TV: 460, ASIDE: 0.62 }, // the picture of whoever fell: share of the screen width, then limits in pixels; ASIDE = its share when it makes way for a bend
    TAIL: 110, // pixels: a speech bubble further than this from its speaker says who is talking
    PARKED: 0.3, // how fast "Stuck?" comes up when nobody touches the gas
    RESCUE_AGAIN: 2, // seconds before the next push out: nervous thumbs tap twice
    PLOUGH: { STEER: 0.75, FOR: 0.8 }, // share of full lock and seconds before the game says why it does not turn
    TELL_LOST: 35, // m: put back further than this, the game says why
    SEE_AHEAD: 45, // m: no speech bubble covers an animal, a rock or a bridge closer than this
    HUSH: 2, // m/s lost in a crash: applause on the screen goes away
    CLEAR_VIEW: 5, // m/s: above this, speech bubbles keep off the road ahead
    SNAP_AT: 0.5, // seconds into a fall: from here on its picture is taken, as soon as they stop going up...
    SNAP_LATEST: 1.3, // ...or now at the latest
    PHOTOS: 12,
    RESCUE_CLEAR: 12, // metres of open road ahead after a rescue
    RESCUE_AHEAD: 14, // metres a rescue may put the truck further on, to spare it a long way back
    RESCUE_AFTER: 1.5, // seconds standing still before the Rescue sign appears
  },

  camera: {
    DISTANCE: 24,
    HEIGHT: 12.5, // low enough to see the valley, high enough to see into the bed
    LOOK_AHEAD: 3.6,
    CLIMB: 13, // m the camera may rise to look over a bank that hides the truck
    BLINK: 0.35, // seconds of dark while people push the truck back on the road
    SPEED_LEAD: 0.25, // metres further ahead for every m/s
    HOLE_ARRIVED: 2.4, // times wider the window through roofs once the truck stands in the square
    PEEK_AT: 20, // m ahead: the camera leans right when the road there goes under the dial or the right thumb
    PEEK: 0.5,
    PEEK_MAX: 5,
    PEEK_KEEP: 3.5, // m between the middle of the truck and the edge of the screen: it leans no further than that
    SPEED_LEAD_MAX: 3,
    WINDOW_AT: 15, // m: trees and roofs in front of the truck, and of the road this far ahead, open up
    ARCH: 38, // m from a town gate: there the opening stays over the truck alone
    WINDOW_AHEAD: 1.7, // how much narrower that opening is at its far end
    INTO_AT: 16, // m ahead: the camera turns part of the way (INTO) towards where the road is there
    INTO: 0.6,
    INTO_MAX: 0.75, // radians
    INTO_LAG: 1.8,
    INTO_TALL: { PART: 0.75, MORE: 0.2 }, // upright it cannot lean, so it turns further into the bend
    ANGLE_TALL: 0.12, // the same as ANGLE, for a phone held upright
    FOV: 25, // a long lens from far away reads almost isometric
    FOV_TALL: 1.42, // times wider on a screen that is higher than wide
    ANGLE: 0.4, // three-quarter view: how far round to the side the camera sits (radians)
    YAW_LAG: 2.1,
    SHAKE: 0.55,
    SLIDE: { TITLE: 0.15, WIDE: 0.2, TALL: 0.2 }, // how far the picture moves out from under the menu and the results card (share of the screen)
  },
};

export const SURFACE_NAMES = ['dirt', 'mud', 'rock', 'wetrock', 'plank', 'grass', 'packed', 'mudhole'];
export const SURF = Object.fromEntries(SURFACE_NAMES.map((n, i) => [n, i]));

export const GROUP = { GROUND: 1, TRUCK: 2, RIDER: 4, RAGDOLL: 8, PROP: 16, BRIDGE: 32, DEBRIS: 64 };
