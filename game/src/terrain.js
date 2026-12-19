// The valley itself.
//
// Ground height, the river and road ribbons, field colours, and
// the seeded builders for the town, clouds, trees, farms,
// turbines, traffic and each mission's ring course. Everything
// here is a pure function of position or seed, shared by the
// flight model's crash checks and by the painter.

import { FIELD_COLOURS, WORLD } from './config.js';
import { clamp, hashCell, makeRng, noise1 } from './random.js';

/** Centre line of the river at depth z — it meanders down the east side. */
export function riverCenterAt(z) {
  return 210
    + Math.sin(z * .0011) * 190
    + (noise1(z * .0006, 7) - .5) * 260;
}

/** Half the width of the river ribbon, in metres. */
export const RIVER_HALF_WIDTH = 34;

/** Centre line of the valley road at depth z, west of the river. */
export function roadCenterAt(z) {
  return -120
    + Math.sin(z * .0007 + 1.3) * 120
    + (noise1(z * .0005, 11) - .5) * 140;
}

/** Half the width of the road ribbon, in metres. */
export const ROAD_HALF_WIDTH = 9;

/**
 * Height of the ground at (x, z), in metres. The floor stays flat
 * around the runway and the river; east and west the hills rise
 * in smooth shoulders, and the far north climbs higher so the
 * horizon reads as mountains.
 */
export function groundHeightAt(x, z) {
  const beyond = Math.max(0, Math.abs(x) - WORLD.hillStart) / 1400;
  // A saturating shoulder whose ridge wanders with depth, so the
  // skyline never looks like one straight ramp.
  const shoulder = WORLD.hillMaxHeight * (1 - Math.exp(-beyond * 1.7));
  const ridge = .6 + .72 * noise1(z * .0016 + (x >= 0 ? 40 : 0), 3);
  const undulation =
    (noise1(z * .002 + Math.abs(x) * .0006, 5) - .5)
    * 30
    * Math.min(1, beyond + .1);
  const northLift =
    clamp((z - 2600) / 2400, 0, 1) * 55 * Math.min(1, Math.abs(x) / 900);
  return Math.max(0, shoulder * ridge + undulation + northLift);
}

/** Edge length of one farmland cell; the painter draws a quad per cell. */
export const FIELD_CELL = 150;

/** Palette colour for the field cell containing (x, z). */
export function fieldColourAt(x, z) {
  const col = Math.floor(x / FIELD_CELL);
  const row = Math.floor(z / FIELD_CELL);
  const pick = Math.floor(hashCell(col, row) * FIELD_COLOURS.length);
  return FIELD_COLOURS[pick];
}

/** Whether (x, z) sits on the runway strip, optionally with margin. */
export function onRunway(x, z, margin = 0) {
  const strip = WORLD.runway;
  const across = Math.abs(x - strip.x) <= strip.width / 2 + margin;
  const along = z >= strip.z - margin && z <= strip.z + strip.length + margin;
  return across && along;
}

/**
 * The town east of the river: boxes with footprints, heights and
 * roof tints, laid out deterministically from the seed. Buildings
 * near the centre grow taller, and the river stays clear.
 */
export function buildTown(seed) {
  const rnd = makeRng(seed * 31 + 7);
  const buildings = [];
  const { x: cx, z: cz, radius: townRadius } = WORLD.town;
  for (let attempt = 0; attempt < 26; attempt++) {
    const angle = rnd() * Math.PI * 2;
    const dist = Math.sqrt(rnd()) * townRadius;
    const bx = cx + Math.cos(angle) * dist;
    const bz = cz + Math.sin(angle) * dist * 1.4;
    if (Math.abs(bx - riverCenterAt(bz)) < RIVER_HALF_WIDTH + 26) continue;
    const downtown = dist < townRadius * .35;
    buildings.push({
      x: bx, z: bz,
      w: 22 + rnd() * 30,
      d: 22 + rnd() * 30,
      h: downtown ? 42 + rnd() * 55 : 12 + rnd() * 22,
      tint: rnd(),
    });
  }
  return buildings;
}

/** Cumulus clouds at flying altitude, scattered over the valley. */
export function buildClouds(seed) {
  const rnd = makeRng(seed * 17 + 3);
  const clouds = [];
  for (let i = 0; i < 40; i++) {
    clouds.push({
      x: (rnd() - .5) * 3600,
      z: rnd() * 7000 - 400,
      alt: 270 + rnd() * 240,
      size: 55 + rnd() * 105,
      puffs: 4 + Math.floor(rnd() * 3),
      seed: rnd() * 100,
    });
  }
  return clouds;
}

/**
 * One mission's ring course. Rings march north up the valley,
 * swinging sideways and up and down so the pilot has to work both
 * throttle and bank. Mission 2 hugs the river; mission 3 pushes
 * out into the hill shoulders.
 */
export function buildCourse(mission, seed) {
  const rnd = makeRng(seed * 101 + mission.id * 13);
  const rings = [];
  let ringX = WORLD.runway.x + 40;
  let ringZ = WORLD.runway.z + 520;
  let ringAlt = 110;
  for (let i = 0; i < mission.ringCount; i++) {
    ringZ += 330 + rnd() * 190;
    const lateral =
      mission.id === 2 ? riverCenterAt(ringZ) : (rnd() - .5) * 780;
    ringX = clamp(lateral + (rnd() - .5) * 120, -560, 560);
    if (mission.id === 3) ringX = clamp(ringX * 1.25, -760, 760);
    const [altLow, altHigh] = mission.ringAltitude;
    ringAlt = clamp(ringAlt + (rnd() - .5) * 90, altLow, altHigh);
    rings.push({
      x: ringX, z: ringZ, alt: ringAlt,
      radius: mission.ringRadius,
      passed: false, missed: false,
    });
  }
  return rings;
}

/**
 * Pines and oaks over the valley floor and lower slopes, kept off
 * the runway, river, road and town. About a third grow round oak
 * canopies so the woods never read as a single repeated stamp.
 */
export function buildTrees(seed) {
  const rnd = makeRng(seed * 53 + 9);
  const trees = [];
  for (let attempt = 0; attempt < 420 && trees.length < 300; attempt++) {
    const tx = (rnd() - .5) * 2600;
    const tz = rnd() * 5200 - 200;
    if (onRunway(tx, tz, 60)) continue;
    if (Math.abs(tx - riverCenterAt(tz)) < RIVER_HALF_WIDTH + 14) continue;
    if (Math.abs(tx - roadCenterAt(tz)) < ROAD_HALF_WIDTH + 12) continue;
    const townGap = Math.hypot(tx - WORLD.town.x, tz - WORLD.town.z);
    if (townGap < WORLD.town.radius * .8) continue;
    trees.push({
      x: tx, z: tz,
      size: 7 + rnd() * 7,
      tint: rnd(),
      oak: rnd() < .34,
    });
  }
  return trees;
}

/**
 * Farmsteads among the fields — red barn, silo and hay bales on a
 * dirt apron. They double as landmarks a pilot can navigate by.
 */
export function buildFarms(seed) {
  const rnd = makeRng(seed * 41 + 23);
  const farms = [];
  for (let attempt = 0; attempt < 60 && farms.length < 13; attempt++) {
    const fx = (rnd() - .5) * 1900;
    const fz = rnd() * 4600 + 100;
    if (onRunway(fx, fz, 120)) continue;
    if (Math.abs(fx - riverCenterAt(fz)) < RIVER_HALF_WIDTH + 60) continue;
    if (Math.abs(fx - roadCenterAt(fz)) < ROAD_HALF_WIDTH + 40) continue;
    const townGap = Math.hypot(fx - WORLD.town.x, fz - WORLD.town.z);
    if (townGap < WORLD.town.radius + 90) continue;
    farms.push({
      x: fx, z: fz,
      angle: rnd() * Math.PI,
      tint: rnd(),
    });
  }
  return farms;
}

/** Three wind turbines turning on the eastern and western shoulders. */
export function buildTurbines(seed) {
  const rnd = makeRng(seed * 29 + 3);
  return [
    { x: -1080, z: 1750, phase: rnd() * 6.28 },
    { x: 1150, z: 2600, phase: rnd() * 6.28 },
    { x: -1240, z: 3400, phase: rnd() * 6.28 },
  ];
}

/** Two friendly traffic planes circling the valley, and a bird flock. */
export function buildTraffic(seed) {
  const rnd = makeRng(seed * 7 + 5);
  return {
    planes: [
      {
        cx: -320, cz: 2100, radius: 420, alt: 190,
        speed: .16, phase: rnd() * 6.28, colour: '#e8b13c',
      },
      {
        cx: 260, cz: 3300, radius: 520, alt: 250,
        speed: -.12, phase: rnd() * 6.28, colour: '#d8574a',
      },
    ],
    birds: Array.from({ length: 7 }, (_, i) => ({
      offset: i * 14,
      phase: rnd() * 6.28,
      alt: 80 + rnd() * 40,
    })),
  };
}
