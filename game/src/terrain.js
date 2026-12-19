// The valley itself.
//
// Ground height, the river and road ribbons, field colours, and the
// seeded builders for the town, clouds, trees, farms, turbines,
// traffic and each mission's ring course. Everything here is a pure
// function of position or seed, shared by the flight model's crash
// checks and by the painter.

import { FIELD_COLOURS, WORLD } from './config.js';
import { clamp, hashCell, makeRng, noise1 } from './random.js';

/** Centre line of the river at depth z — it meanders down the east side. */
export function riverCenterAt(depth) {
  return (
    210 +
    Math.sin(depth * 0.0011) * 190 +
    (noise1(depth * 0.0006, 7) - 0.5) * 260
  );
}

/** Half the width of the river ribbon, in metres. */
export const RIVER_HALF_WIDTH = 34;

/** Centre line of the valley road at depth z, west of the river. */
export function roadCenterAt(depth) {
  return (
    -120 +
    Math.sin(depth * 0.0007 + 1.3) * 120 +
    (noise1(depth * 0.0005, 11) - 0.5) * 140
  );
}

/** Half the width of the road ribbon, in metres. */
export const ROAD_HALF_WIDTH = 9;

/**
 * Height of the ground at (x, z), in metres. The floor stays flat
 * around the runway and the river; east and west the hills rise in
 * smooth shoulders, and the far north climbs higher so the horizon
 * reads as mountains.
 */
export function groundHeightAt(x, z) {
  const beyond = Math.max(0, Math.abs(x) - WORLD.hillStart) / 1400;
  // A saturating shoulder whose ridge wanders with depth, so the
  // skyline never looks like one straight ramp.
  const shoulderRise = WORLD.hillMaxHeight * (1 - Math.exp(-beyond * 1.7));
  const ridgeFactor = 0.6 + 0.72 * noise1(z * 0.0016 + (x >= 0 ? 40 : 0), 3);
  const undulation =
    (noise1(z * 0.002 + Math.abs(x) * 0.0006, 5) - 0.5) *
    30 *
    Math.min(1, beyond + 0.1);
  const northernLift =
    clamp((z - 2600) / 2400, 0, 1) * 55 * Math.min(1, Math.abs(x) / 900);
  return Math.max(0, shoulderRise * ridgeFactor + undulation + northernLift);
}

/** Edge length of one farmland cell; the painter draws a quad per cell. */
export const FIELD_CELL = 150;

/** Palette colour for the field cell containing (x, z). */
export function fieldColourAt(x, z) {
  const colIndex = Math.floor(x / FIELD_CELL);
  const rowIndex = Math.floor(z / FIELD_CELL);
  const choice = Math.floor(hashCell(colIndex, rowIndex) * FIELD_COLOURS.length);
  return FIELD_COLOURS[choice];
}

/** Whether (x, z) sits on the runway strip, optionally with margin. */
export function onRunway(x, z, margin = 0) {
  const strip = WORLD.runway;
  const withinWidth = Math.abs(x - strip.x) <= strip.width / 2 + margin;
  const withinLength = z >= strip.z - margin && z <= strip.z + strip.length + margin;
  return withinWidth && withinLength;
}

/**
 * The town east of the river: boxes with footprints, heights and
 * roof tints, laid out deterministically from the seed. Buildings
 * near the centre grow taller, and the river stays clear.
 */
export function buildTown(seedValue) {
  const stream = makeRng(seedValue * 31 + 7);
  const townBuildings = [];
  const { x: centreX, z: centreZ, radius: townRadius } = WORLD.town;
  for (let attempt = 0; attempt < 26; attempt += 1) {
    const bearing = stream() * Math.PI * 2;
    const distance = Math.sqrt(stream()) * townRadius;
    const buildingX = centreX + Math.cos(bearing) * distance;
    const buildingZ = centreZ + Math.sin(bearing) * distance * 1.4;
    if (Math.abs(buildingX - riverCenterAt(buildingZ)) < RIVER_HALF_WIDTH + 26) {
      continue;
    }
    const downtown = distance < townRadius * 0.35;
    townBuildings.push({
      x: buildingX,
      z: buildingZ,
      w: 22 + stream() * 30,
      d: 22 + stream() * 30,
      h: downtown ? 42 + stream() * 55 : 12 + stream() * 22,
      tint: stream(),
    });
  }
  return townBuildings;
}

/** Cumulus clouds at flying altitude, scattered over the valley. */
export function buildClouds(seedValue) {
  const stream = makeRng(seedValue * 17 + 3);
  const cloudList = [];
  for (let n = 0; n < 40; n += 1) {
    cloudList.push({
      x: (stream() - 0.5) * 3600,
      z: stream() * 7000 - 400,
      alt: 270 + stream() * 240,
      size: 55 + stream() * 105,
      puffs: 4 + Math.floor(stream() * 3),
      seed: stream() * 100,
    });
  }
  return cloudList;
}

/**
 * One mission's ring course. Rings march north up the valley,
 * swinging sideways and up and down so the pilot has to work both
 * throttle and bank. Mission 2 hugs the river; mission 3 pushes
 * out into the hill shoulders.
 */
export function buildCourse(mission, seedValue) {
  const stream = makeRng(seedValue * 101 + mission.id * 13);
  const courseRings = [];
  let ringX = WORLD.runway.x + 40;
  let ringZ = WORLD.runway.z + 520;
  let ringAlt = 110;
  for (let n = 0; n < mission.ringCount; n += 1) {
    ringZ += 330 + stream() * 190;
    const lateralTarget =
      mission.id === 2 ? riverCenterAt(ringZ) : (stream() - 0.5) * 780;
    ringX = clamp(lateralTarget + (stream() - 0.5) * 120, -560, 560);
    if (mission.id === 3) ringX = clamp(ringX * 1.25, -760, 760);
    const [altLow, altHigh] = mission.ringAltitude;
    ringAlt = clamp(ringAlt + (stream() - 0.5) * 90, altLow, altHigh);
    courseRings.push({
      x: ringX,
      z: ringZ,
      alt: ringAlt,
      radius: mission.ringRadius,
      passed: false,
      missed: false,
    });
  }
  return courseRings;
}

/**
 * Pines and oaks over the valley floor and lower slopes, kept off
 * the runway, river, road and town. About a third grow round oak
 * canopies so the woods never read as a single repeated stamp.
 */
export function buildTrees(seedValue) {
  const stream = makeRng(seedValue * 53 + 9);
  const treeList = [];
  for (let attempt = 0; attempt < 420 && treeList.length < 300; attempt += 1) {
    const treeX = (stream() - 0.5) * 2600;
    const treeZ = stream() * 5200 - 200;
    if (onRunway(treeX, treeZ, 60)) continue;
    if (Math.abs(treeX - riverCenterAt(treeZ)) < RIVER_HALF_WIDTH + 14) continue;
    if (Math.abs(treeX - roadCenterAt(treeZ)) < ROAD_HALF_WIDTH + 12) continue;
    const townGap = Math.hypot(treeX - WORLD.town.x, treeZ - WORLD.town.z);
    if (townGap < WORLD.town.radius * 0.8) continue;
    treeList.push({
      x: treeX,
      z: treeZ,
      size: 7 + stream() * 7,
      tint: stream(),
      oak: stream() < 0.34,
    });
  }
  return treeList;
}

/**
 * Farmsteads among the fields — red barn, silo and hay bales on a
 * dirt apron. They double as landmarks a pilot can navigate by.
 */
export function buildFarms(seedValue) {
  const stream = makeRng(seedValue * 41 + 23);
  const farmList = [];
  for (let attempt = 0; attempt < 60 && farmList.length < 13; attempt += 1) {
    const farmX = (stream() - 0.5) * 1900;
    const farmZ = stream() * 4600 + 100;
    if (onRunway(farmX, farmZ, 120)) continue;
    if (Math.abs(farmX - riverCenterAt(farmZ)) < RIVER_HALF_WIDTH + 60) continue;
    if (Math.abs(farmX - roadCenterAt(farmZ)) < ROAD_HALF_WIDTH + 40) continue;
    const townGap = Math.hypot(farmX - WORLD.town.x, farmZ - WORLD.town.z);
    if (townGap < WORLD.town.radius + 90) continue;
    farmList.push({
      x: farmX,
      z: farmZ,
      angle: stream() * Math.PI,
      tint: stream(),
    });
  }
  return farmList;
}

/** Three wind turbines turning on the eastern and western shoulders. */
export function buildTurbines(seedValue) {
  const stream = makeRng(seedValue * 29 + 3);
  return [
    { x: -1080, z: 1750, phase: stream() * 6.28 },
    { x: 1150, z: 2600, phase: stream() * 6.28 },
    { x: -1240, z: 3400, phase: stream() * 6.28 },
  ];
}

/** Two friendly traffic planes circling the valley, and a bird flock. */
export function buildTraffic(seedValue) {
  const stream = makeRng(seedValue * 7 + 5);
  return {
    planes: [
      {
        cx: -320,
        cz: 2100,
        radius: 420,
        alt: 190,
        speed: 0.16,
        phase: stream() * 6.28,
        colour: '#e8b13c',
      },
      {
        cx: 260,
        cz: 3300,
        radius: 520,
        alt: 250,
        speed: -0.12,
        phase: stream() * 6.28,
        colour: '#d8574a',
      },
    ],
    birds: Array.from({ length: 7 }, (_, idx) => ({
      offset: idx * 14,
      phase: stream() * 6.28,
      alt: 80 + stream() * 40,
    })),
  };
}
