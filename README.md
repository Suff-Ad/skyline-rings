# Skyline Rings

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Suff-Ad/skyline-rings/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Suff-Ad/skyline-rings/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A small propeller plane, a patchwork valley, and a string of rings
hanging over the fields. **Skyline Rings** is a pseudo-3D flight
game that runs entirely in the browser: thread the gates, watch
the fuel gauge, and bring the plane home to runway 36 for a graded
touchdown.

## Flying

Three sorties share the same valley. *Valley Circuit* is a gentle
eight-ring tour; *River Run* tightens to ten gates along the river
bends with a crosswind; *Canyon Rush* squeezes twelve small rings
into the golden-hour hills. Rings pay a base score plus a centre
bonus — threading them through the middle builds a combo worth up
to ×6, while a sloppy pass or a miss resets it. After the last
gate, land on the strip: slow, wings level and a gentle sink earn
the "greaser" bonus, and the PAPI lights beside the touchdown
point tell you whether you are on the glide slope.

The valley is alive while you fly: a meandering river, a road with
headlit traffic, a little town, farmsteads with silos and hay
bales, wind turbines on the rim, other aircraft crossing your
path, and cloud shadows sliding over the fields. Stalls, fuel
starvation and hillsides all end sorties early, so the debrief
screen breaks down exactly where every point came from.

## Controls

| Input | Action |
| --- | --- |
| Arrow keys / WASD | Steer (mouse also steers) |
| R / F or mouse wheel | Throttle |
| Shift | Boost |
| C | Toggle chase / cockpit view |
| P | Pause |
| M | Mute |
| Enter | Start / confirm |

## Running it

The game is plain ES modules on a 1280×720 canvas — no build step,
no external assets. Serve the `game/` folder with any static file
server and open `index.html`:

```sh
python3 -m http.server 8901 --directory game
# then visit http://localhost:8901/
```

Staged screenshot scenes live at `?shot=cover`, `?shot=cockpit`,
`?shot=landing` and `?shot=canyon` (append `&seed=11` for the
canonical course). Everything is deterministic: the same seed
always lays out the same rings, traffic and weather.

## Layout

- `game/src/config.js` — flight envelope, scoring, missions, palettes
- `game/src/flight.js` — the flight model and scoring rules
- `game/src/terrain.js` — valley geography and scenery inventories
- `game/src/render.js` — the painter's-algorithm scene renderer
- `game/src/hud.js` — glass-cockpit instruments and warnings
- `game/src/plane.js` — the player's aircraft and cockpit interior
- `game/src/screens.js` — title, briefing, debrief, pause, help
- `game/src/effects.js` — particles, shockwaves, screen shake
- `game/src/audio.js` — synthesized engine and event sounds
- `game/src/input.js` — keyboard, mouse and wheel controls
- `game/src/shots.js` — staged scenes for the entry screenshots
- `game/src/main.js` — game loop and screen state machine

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
