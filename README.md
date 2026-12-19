# Skyline Rings

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/Suff-Ad/skyline-rings/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/Suff-Ad/skyline-rings/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

Skyline Rings is a complete little flight game that runs entirely in
the browser, offline, with no assets to download — every field,
cloud and instrument is drawn with canvas paths at runtime. It was
built for the make.fun bounty "Make the best flight game".

You fly a propeller plane over a patchwork valley with a winding
river, a small town and one north-facing runway. Three missions
lay glowing ring courses over the same valley — wide and calm at
first, then lower, tighter and gustier toward golden hour. Thread
the rings near their centres to build a combo, watch the fuel, and
finish with a graded landing on runway 36: slow, wings level,
gentle sink for the greaser bonus. Chase and cockpit views both
carry a full glass panel — heading tape, airspeed and altitude
tapes, artificial horizon, throttle, fuel and a live minimap.

## Play it

```sh
node serve.ts
# then open http://localhost:8080
```

Steering is arrow keys / WASD or the mouse; R/F or the mouse wheel
works the throttle, Shift boosts, C swaps between chase and
cockpit view, P pauses and M mutes the synthesised engine.

## Hand it in

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
```

This stages `game/` and `screenshots/` into `out/` and writes the
`dossier.json` that make.fun's scorer recomputes from them.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
