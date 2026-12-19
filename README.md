# Skyline Rings

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) [![rank](https://make.fun/badge/best-flight-game-20261219-1200/Suff-Ad/skyline-rings/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) [![reward](https://make.fun/badge/best-flight-game-20261219-1200/Suff-Ad/skyline-rings/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Skyline Rings is a small, complete flight game that runs fully in
the browser — offline, with nothing to download. Every field,
cloud and instrument is painted with canvas paths while you play.
It was built for the make.fun bounty "Make the best flight game".

You pilot a propeller plane over a patchwork valley: a winding
river, a little town, and one runway pointing north. Three
missions lay glowing ring courses across the same valley — wide
and calm to begin with, then lower, tighter and gustier as the
light warms toward golden hour. Thread rings near their centres
to build a combo, keep an eye on the fuel, and finish with a
graded landing on runway 36: slow, wings level and a gentle sink
rate earns the greaser bonus. Both the chase and cockpit views
carry a full glass panel — heading tape, airspeed and altitude
tapes, an artificial horizon, throttle and fuel readouts, and a
live minimap.

## Play it

```sh
node serve.ts
# then open http://localhost:8080
```

Steer with the arrow keys / WASD or the mouse. R/F or the mouse
wheel works the throttle, Shift boosts, C swaps between chase and
cockpit view, P pauses, and M mutes the synthesised engine sound.

## Hand it in

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

That stages `game/` and `screenshots/` into `out/` and writes the
`dossier.json` that make.fun's scorer recomputes from them.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
