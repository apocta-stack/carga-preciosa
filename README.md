# Carga Preciosa

One old pickup, one bad road, everybody standing in the back. Drive between **Marcala** (always the bottom) and **Cabañas** (always the top) and arrive with enough people still aboard.

![Three people leaving the truck early](docs/img/gameplay.jpg)

## Run it

```bash
npm install && npm run dev
```

Open the address it prints (normally http://localhost:5188).

`npm run single` makes `Carga Preciosa v<version>.html`: the whole game in one file that also plays offline.

## Controls

| | Keyboard | Controller (Xbox / PlayStation) | Phone or tablet |
|---|---|---|---|
| Drive | W or up | right trigger | gas pedal |
| Brake, then reverse | S or down | left trigger | brake pedal |
| Steer | A / D or left / right | left stick | turn the wheel |
| Handbrake | Space | A / Cross | pull the lever |
| Horn (clears people and donkeys) | H | B / Circle | middle of the wheel |
| Get rescued (when stuck or stopped; costs 5 seconds) | R | Y / Triangle | yellow Rescue board |
| Start this road over | T | in Pause | in Pause |
| Pause | Esc or P | Start / Options | Pause |
| Mute | M | sliders in Pause | sliders in Pause |

**With a controller:** pair it with the computer over Bluetooth (or plug it in), open the game and press any button. The drawn wheel and pedals step aside, the hints change to the controller's buttons, and the truck shakes in your hands. If the controller falls asleep, the game pauses.

**On a TV:** run the game on a computer, connect the TV by HDMI (AirPlay works, with more delay) and pair the controller with the computer. The text grows on a big screen. Browsers built into TVs are not tested.

## How a run works

- First everybody climbs on while the driver shouts. Touch the gas to hurry them up.
- Everyone has balance. Hard turns, sudden stops, big bumps and air time drain it; smooth driving restores it. At zero they slide, then fall.
- Whoever falls dusts themselves off and runs after the truck. Slow below about 16 km/h and they climb back in, up to **twice each**.
- The first drive on a road asks for 4 or 5 people. Winning asks for more next time (up to everybody but one); losing asks for fewer.
- Uphill is the way to learn. Downhill is the hard way.
- Three stars: enough arrived, everybody arrived, beat the bus (the small bus on the route bar; if it was faster, it stands in the square).
- Nobody ever falls out, and faster than the banana truck: ¡PERFECTO!
- Every road has a number and a name. The browser remembers your best on each: people, time, stars and the rivals you beat.
- Each drive picks a few surprises, never all of them: a donkey, hens, an iguana, a farmer with cows, a cart, a praying nun, a banana truck. The nun is sometimes a passenger instead.

## Tuning (`src/config.js`)

Change a number, save, and the page reloads. Then run `npm run balance`.

| To make it... | Change | Now |
|---|---|---|
| easier to keep people in | `passengers.GRIP_STRENGTH` up | 0.95 |
| more forgiving in corners | `passengers.TILT_THRESHOLD` up, `TILT_DRAIN` down | 0.44 / 1.8 |
| more forgiving over bumps | `passengers.JOLT_THRESHOLD` up, `JOLT_DRAIN` down | 1.15 / 1.5 |
| lose people one by one, not all at once | `passengers.STAGGER` up | 0.8 s |
| **ragdoll sooner or later** | `passengers.MAX_DRAIN` (most balance lost per second), `SLIP_SAVE_TIME` | 1.1 / 1.25 s |
| fly further | `ragdoll.LAUNCH_BOOST`, `SPIN`, `BOUNCE` | 1.3 / 5.5 / 0.42 |
| **slipperier mud** | `surfaces.mud.grip` down | 0.36 |
| stickier mud | `surfaces.mud.drag` up | 165 |
| **bouncier bridges** | `bridge.BOUNCE_K` down, `BOUNCE_DAMPING` down | 52000 / 0.1 |
| tippier truck | `truck.ROLL_INFLUENCE` towards 1 | 0.85 |
| calmer steering | `truck.STEER_RATE`, `STEER_AT_SPEED` down | 3.2 / 0.17 |
| more second chances | `chase.SECOND_CHANCES` | 2 |
| brakes that lock (1 or more) or steer (less) | `truck.BRAKE_GRIP` | 0.8 |
| a faster bus (harder third star) | `score.BUS_SPEED` | 5.4 m/s |
| ask for more or fewer people | `passengers.TARGET_MIN`, `TARGET_LEVELS` | 4 / 5 |
| shorter struggles in mud | `road.MUD_LENGTH` down | 0.6 |
| a longer look at each fall | `controls.REPLAY_HOLD` | 1.5 s |
| more traffic, rocks, mud holes | `events` | |
| more or fewer surprises per drive | `events.SPECIALS`, `SPECIAL_GAP` (metres between two) | 2 to 4 / 85 |
| one surprise more often than another | `events.WEIGHTS` | |
| more or less variety from drive to drive | `events.CHOICE` (1 = pure chance) | 6 |
| speech bubbles that stay longer | `talk.READ_BASE`, `READ_PER_LETTER`, `AFTER_VOICE` | 1.3 / 0.052 / 1.3 s |
| quieter passengers | `talk.QUIET`, `SMALL_TALK_MIN / MAX` up | 5 / 11 to 19 s |
| a quicker start | `boarding.CLIMBERS`, `EVERY` down | 4 / 1.6 s |
| longer drives | `road.LEGS_MIN / LEGS_MAX` | 4 / 5 |

A truckload is 8 to 10, not 6 to 10: with every passenger type always aboard, 8 is the smallest group.

## Music

Four sung rancheras with original words, made with Suno: `chela` (starts the climb), `frenos` (starts the descent), `troca` and `llegaron`. Lyrics and styles are in `music/suno-songs.md`; the order is in `src/music.js`.

- To change a song, replace its file in `public/music/` and keep the name.
- The three instrumentals of v0.9 and v1.0 are kept in `music/instrumental/`. `npm run music` renders them again from `music/songs.mjs` and `music/band.mjs` (needs ffmpeg). The game no longer plays them.

The mix is set by `LEVEL` in `src/AudioManager.js`: voices over bangs over music over the truck's own noise (since v1.4 the truck is about 11 dB quieter than in v1.0). Raise `loops` for more engine.

## Voices

Everybody speaks Spanish with English underneath. The voices are synthetic (ElevenLabs library voices); nobody real is imitated.

- Every line, in both languages, is in `src/script.js`. `node scripts/voices.mjs` lists what each voice has to say.
- One MP3 per line is in `voices/clips/`. After adding or changing one, run `node scripts/pack-voices.mjs` (needs ffmpeg): it rebuilds `public/voices.mp3` and `src/voices.js`.
- A line without a clip still shows its bubble, with a made-up yelp for sound.

## Checks

| Command | What it proves | Time |
|---|---|---|
| `npm run verify` | physics, calm riders, build, 15 scenes (errors, frame timing, earth-coloured road), memory, loudness, gamepad, phone | ~4 min |
| `npm run verify -- --full` | the above, plus difficulty and a whole game played with real key presses | ~10 min |
| `node scripts/layout.mjs` | no message covers another, or the controls, on 14 screen sizes | ~1 min |
| `node scripts/states.mjs` | advice shows while it is true, damaged saves still play, sharpness adapts and comes back | ~1 min |
| `node scripts/devices.mjs pad` | the controller, simulated (also: landscape, portrait, unfolded, unfolded-tall) | ~1 min |
| `node scripts/calm.mjs` | people in the back sway, never tremble | ~20 s |
| `npm run balance` | how often a careful, average and reckless driver wins | |
| `npm run playtest` | start, drive, win, save, lose, restart, with real keys | ~3 min |

`node scripts/sheet.mjs 31 up 0.6` drives a whole run and saves it as one contact sheet in `shots/`.

Checks need Google Chrome installed. Scenes for looking at one thing: `?scene=town|road|hairpin|bridge|storm|falling|chase|ending|flipped|arrive|cast|boarding` and `?scene=meet&what=donkey|hens|cows|iguana|nun|bananas`, with optional `&seed=12` and `&dir=down` (dev server only).

## Where things are

| File | Job |
|---|---|
| `src/Truck.js` | suspension, tyres, engine, getting unstuck |
| `src/Passengers.js`, `Characters.js`, `Chase.js` | riding, slipping, ragdolls, running back |
| `src/Boarding.js` | climbing on at the start |
| `src/Talk.js`, `script.js` | who speaks and when; every line |
| `src/RoadGenerator.js`, `Bridges.js`, `Obstacles.js`, `Fauna.js`, `Weather.js` | a new mountain every run, and who is on it |
| `src/AudioManager.js`, `Clips.js`, `music.js` | sound effects, recorded clips, the playlist |
| `music/`, `voices/clips/` | lyrics, the old instrumentals, one file per spoken line |
| `src/GameLoop.js`, `Round.js` | the loop; the rules of one run |
| `src/World.js`, `Ground.js`, `Flora.js`, `Town.js`, `Sky.js`, `toon.js` | the look |

Design and rules: `docs/`.
