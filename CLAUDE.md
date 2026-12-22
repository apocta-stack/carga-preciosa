# Carga Preciosa

Feel brief and the two goals: `docs/DESIGN.md`. Check new work against them.

## Hard rules
- **The road is never paved.** No concrete or grey road anywhere, towns included.
- Marcala is always the bottom, Cabañas always the top.
- The joke is the ride and the driver, never the passengers. Nobody gets hurt.
- Truckful is a style reference only: never copy its assets, characters, names or levels.
- Three.js, cannon-es, Vite, Web Audio. No other runtime libraries. All art made in code. Songs come from Suno, speech and some effects from ElevenLabs (`docs/ASSETS.md`).
- No new paid generation without Andrew's yes. No real person's voice, no imitation of a real artist or song.
- Never "too much" at once: a few surprises per drive, one voice at a time.
- Never animate with `time * speed` when `speed` changes: add up `dt * speed` instead (the v1.4.2 trembling bug; `scripts/calm.mjs` guards it).
- This repository is public: no private paths, names of clients, emails or keys in it.
- Every tunable number lives in `src/config.js`.
- Check `docs/SCOPE.md` before adding a feature.

## Commands
`npm run dev` | `npm run verify` | `npm run verify -- --full` | `npm run balance` | `npm run playtest` | `npm run single` (offline file) | `npm run music` (old instrumentals)

## Working here
- Never call a change done without the `verification` skill (`.claude/skills/verification`).
- Commit at every gate and tag it (v0.7, v0.8...). Never overwrite a build Andrew liked.
- Bugs go in `docs/BUGS.md`, one line each, newest first, written as what was seen.
- Two failed fixes: roll back.
- End each session with a short playtest checklist and ask how it felt.

## How it fits together
- Metres; y up; +z uphill; `lat` = metres right of uphill; `s` = distance along the road (0 = Marcala); `dir` +1 up, -1 down. The truck faces -Z.
- Physics runs at a fixed 1/120 s; pictures are interpolated between steps.
- `Round.js` and everything it uses run without a browser, which is how `physics` and `balance` test it.
- A new world is built before the old one is thrown away, so shaders are shared.
- Dev server only: `window.__GAME__` and `?scene=`.

## Tools to use
Toolkit checked: 2026-12-22, toolkit commit 5eb3882.
Built with: three.js, cannon-es, Vite, playwright-core with installed Chrome, ffmpeg for loudness. No MCP server or key is needed.

## GameDev Craft: specialist game checklists (standing rule, Andrew Dec 18, 2026)

The 19 `gamedev-craft-*` skills are installed for every session on the Mac mini (ndragun92/gamedev-craft at commit 70bd3e4, MIT). Use them on every build of this game:
- **Each system you build or fix:** first load the matching skill as its checklist: `-controls`, `-movement`, `-character-animation`, `-feedback` (hits, juice), `-visual-readability` (HUD, contrast, what the player must see), `-audio`, `-level-design`, `-encounters`, `-loot`, `-onboarding` (the first minute), `-loading`, `-recovery` (saves, errors, reconnects), `-coop` (multiplayer), `-frame-pacing` (stutter, performance).
- **At every gate or milestone, and before calling a slice done:** run `gamedev-craft-audit` (read-only). Its one next task becomes the next one-system prompt; the audit alone never authorizes changes.
- **Playtests:** `gamedev-craft-playtesting` alongside the playtest checklist and BUGS.md. **Scoping a slice:** `gamedev-craft-vertical-slice`. **Before a release or store submission:** `gamedev-craft-shipping`. **`gamedev-craft-director`:** only when Andrew asks for a full milestone run.
- Our game-build-method leads where they differ (design doc, scope, gates, don't-change lists, roll back after two failed fixes). Name the GameDev Craft skill used in each change report.
