# Carga Preciosa

One old pickup, one bad road, everybody standing in the back. Drive between **Marcala** (always the bottom) and **Cabañas** (always the top) and arrive with enough people still aboard.

## Run it

```bash
npm install && npm run dev
```

Open the address it prints (normally http://localhost:5188).

## Controls

| | Keyboard | Gamepad | Phone |
|---|---|---|---|
| Drive, brake, reverse | W / S or up / down | triggers | Gas / Brake |
| Steer | A / D or left / right | left stick | left / right |
| Handbrake | Space | A | |
| Horn (clears people and donkeys) | H | B | Horn |
| Back on the road (when stuck or stopped; costs balance) | R | Y | Rescue |
| Mute | M | | |
| Pause | Esc or P | Start | Pause |

## How a run works

- Everyone has balance. Hard turns, sudden stops, big bumps and air time drain it; smooth driving restores it. At zero they slide, then fall.
- Whoever falls dusts themselves off and runs after the truck. Slow below about 16 km/h and they climb back in, **once each**.
- Three stars: enough arrived, everybody arrived, beat the bus (the small bus on the route bar).
- Best "passengers delivered" is saved in the browser, per direction.

## Tuning (`src/config.js`)

Change a number, save, and the page reloads. Then run `npm run balance`.

| To make it... | Change | Now |
|---|---|---|
| easier to keep people in | `passengers.GRIP_STRENGTH` up | 0.95 |
| more forgiving in corners | `passengers.TILT_THRESHOLD` up, `TILT_DRAIN` down | 0.44 / 1.7 |
| more forgiving over bumps | `passengers.JOLT_THRESHOLD` up, `JOLT_DRAIN` down | 1.15 / 1.5 |
| lose people one by one, not all at once | `passengers.STAGGER` up | 0.42 s |
| **ragdoll sooner or later** | `passengers.MAX_DRAIN` (most balance lost per second), `SLIP_SAVE_TIME` | 1.1 / 1.25 s |
| fly further | `ragdoll.LAUNCH_BOOST`, `SPIN`, `BOUNCE` | 1.3 / 5.5 / 0.42 |
| **slipperier mud** | `surfaces.mud.grip` down | 0.36 |
| stickier mud | `surfaces.mud.drag` up | 165 |
| **bouncier bridges** | `bridge.BOUNCE_K` down, `BOUNCE_DAMPING` down | 52000 / 0.1 |
| tippier truck | `truck.ROLL_INFLUENCE` towards 1 | 0.85 |
| calmer steering | `truck.STEER_RATE`, `STEER_AT_SPEED` down | 3.2 / 0.17 |
| more second chances | `chase.SECOND_CHANCES` | 1 |
| a faster bus (harder third star) | `score.BUS_SPEED` | 6.1 m/s |
| more traffic, rocks, mud holes | `events` | |
| longer drives | `road.LEGS_MIN / LEGS_MAX` | 4 / 5 |

A truckload is 8 to 10, not 6 to 10: with every passenger type always aboard, 8 is the smallest group.

## Music

Three original norteño rancheras, about 90 to 100 seconds each, played one after another: *Camino a Cabañas* (waltz, starts the climb), *Agárrense, Muchachos* (fast corrido, starts the descent) and *El Último Paga la Gasolina* (easy polka).

- The tunes are plain text in `music/songs.mjs`; the instruments are modelled in `music/band.mjs`; the balance is the `MIX` line in `music/render.mjs`.
- After changing any of them, run `npm run music` (needs ffmpeg). It rewrites `public/music/*.m4a` and checks tuning and harmony.
- To use a recording of your own instead, replace one of those three files and keep its name.

## Checks

| Command | What it proves | Time |
|---|---|---|
| `npm run verify` | physics, build, 11 scenes (errors, frame timing, earth-coloured road), memory, loudness, gamepad, phone | ~4 min |
| `npm run verify -- --full` | the above, plus difficulty and a whole game played with real key presses | ~10 min |
| `npm run balance` | how often a careful, average and reckless driver wins | |
| `npm run playtest` | start, drive, win, save, lose, restart, with real keys | ~3 min |

`node scripts/sheet.mjs 31 up 0.6` drives a whole run and saves it as one contact sheet in `shots/`.

Checks need Google Chrome installed. Scenes for looking at one thing: `?scene=town|road|hairpin|bridge|storm|falling|chase|ending|flipped|arrive|cast`, with optional `&seed=12` and `&dir=down` (dev server only).

## Where things are

| File | Job |
|---|---|
| `src/Truck.js` | suspension, tyres, engine, getting unstuck |
| `src/Passengers.js`, `Characters.js`, `Chase.js` | riding, slipping, ragdolls, running back |
| `src/RoadGenerator.js`, `Bridges.js`, `Obstacles.js`, `Weather.js` | a new mountain every run |
| `src/AudioManager.js`, `music.js` | every sound effect, and the playlist |
| `music/` | the songs and the band that plays them |
| `src/GameLoop.js`, `Round.js` | the loop; the rules of one run |
| `src/World.js`, `Ground.js`, `Flora.js`, `Town.js`, `Sky.js`, `toon.js` | the look |

Design and rules: `docs/`.
