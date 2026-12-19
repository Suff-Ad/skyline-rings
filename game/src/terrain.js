// The valley itself: where the ground rises, where the river bends,
// and every fixed thing the pilot can see or hit.
//
// Nothing here draws. This module answers geography questions and
// manufactures the scenery inventories (course, town, farms, trees,
// turbines, clouds, traffic) from the sortie seed, so the flight
// model and the painters agree about the world without sharing a
// stored map. Each inventory is a plain array of descriptors; the
// renderer walks those tables and never invents positions of its own.

import { WORLD } from './config.js';
import { clamp, makeRng, noise1 } from './random.js';

/** Width of the river ribbon and of the valley road, in metres. */
export const RIVER_WIDTH = 54;
export const ROAD_WIDTH = 27;

/** Z of the touchdown aiming point, a little past the threshold. */
export const TOUCHDOWN_Z = WORLD.runway.z + 84;

/**
 * Centreline of the river at a given z. Two slow bends stacked: a
 * broad sine sweep plus a value-noise wander, both gentle enough
 * that the ribbon never kinks.
 */
export function riverXAt(z) {
  const sweep = Math.sin(z * 0.00042 + 0.7) * 150;
  const wander = (noise1(z * 0.00031, 41) - 0.5) * 430;
  return sweep + wander;
}

/** Centreline of the east-side road; straighter than the river. */
export function roadXAt(z) {
  const drift = Math.sin(z * 0.00055 + 1.9) * 120;
  const wander = (noise1(z * 0.0007, 77) - 0.5) * 150;
  return 470 + drift + wander;
}

/**
 * Height of the ground at (x, z). The valley floor is flat at zero;
 * past the hill line the slopes climb toward the rim, modulated by
 * noise so the skyline rolls instead of stepping.
 */
export function groundHeightAt(x, z) {
  const out = Math.abs(x) - WORLD.hillStart;
  if (out <= 0) return 0;
  const t = clamp(out / 700, 0, 1);
  const smooth = t * t * (3 - 2 * t);
  const roll = 0.55 + 0.45 * noise1(z * 0.0016 + Math.sign(x) * 3.1, 23);
  return WORLD.hillMaxHeight * smooth * roll;
}

/** True when (x, z) lies on the runway surface. */
export function onRunway(x, z) {
  const r = WORLD.runway;
  return Math.abs(x - r.x) <= r.width / 2 && z >= r.z && z <= r.z + r.length;
}

// ---------------------------------------------------------------------
// The ring course. One recipe drives all three missions: gates march
// north at a per-mission spacing, their lateral place blends the
// river centreline with a smooth noise curve plus a pinch of jitter,
// and their altitude rides a second noise curve inside the mission's
// altitude band. The tuning table below is the whole difficulty
// story — later missions fly closer gates, tighter to the river,
// with bigger lateral swings.
// ---------------------------------------------------------------------

// gapAt/gapCut shorten one gap mid-course: the River Run course
// squeezes the gate after the third ring closer, so the pilot
// arrives still settling out of the previous turn.
const COURSE_TUNING = [
  {
    spacing: 570, firstZ: 920, riverBlend: 0.34, swing: 68,
    jitter: 16, altSwing: 31, curveRate: 0.62, gapAt: -1, gapCut: 0,
  },
  {
    spacing: 518, firstZ: 1240, riverBlend: 0.95, swing: 124,
    jitter: 17, altSwing: 24, curveRate: 0.64, gapAt: 3, gapCut: 320,
  },
  {
    spacing: 497, firstZ: 920, riverBlend: 0.52, swing: 198,
    jitter: 36, altSwing: 34, curveRate: 0.62, gapAt: -1, gapCut: 0,
  },
];

export function buildCourse(mission, seed) {
  const tune = COURSE_TUNING[mission.id - 1] || COURSE_TUNING[0];
  const rng = makeRng(seed * 131 + mission.id * 1009 + 17);
  const [altLo, altHi] = mission.ringAltitude;
  const altMid = (altLo + altHi) / 2;
  const gates = [];
  for (let i = 0; i < mission.ringCount; i += 1) {
    const z = tune.firstZ + i * tune.spacing - (i > tune.gapAt ? tune.gapCut : 0);
    const curve = (noise1(i * tune.curveRate + seed * 0.013, 84 + mission.id * 7) - 0.5) * 2;
    const x = clamp(
      riverXAt(z) * tune.riverBlend + curve * tune.swing + (rng() - 0.5) * tune.jitter,
      -640,
      640,
    );
    const altCurve = (noise1(i * 0.5 + seed * 0.007, 49 + mission.id) - 0.5) * 2;
    const alt = clamp(
      altMid + altCurve * tune.altSwing + (rng() - 0.5) * 9,
      altLo + 4,
      altHi - 4,
    );
    gates.push({
      x, z, alt,
      radius: mission.ringRadius,
      passed: false,
      missed: false,
    });
  }
  return gates;
}

// ---------------------------------------------------------------------
// Scenery inventories. Every builder seeds its own generator lane so
// adding a tree never reshuffles the town.
// ---------------------------------------------------------------------

const WALL_TONES = ['#e8dcc4', '#d9c9a8', '#cfd6d2', '#e3b7a0', '#c9d4e2', '#efe3c8'];
const ROOF_TONES = ['#8a4a3a', '#6e5548', '#7a3f34', '#5d6b74', '#93523f'];

/** The little town east of the strip: a loose grid of roofed blocks. */
export function buildTown(seed) {
  const rng = makeRng(seed * 17 + 503);
  const { x: cx, z: cz } = WORLD.town;
  const blocks = [];
  for (let gx = -2; gx <= 2; gx += 1) {
    for (let gz = -2; gz <= 2; gz += 1) {
      if (gx === 0 && gz === 0) continue; // the square stays open
      if (rng() < 0.16) continue; // a few lots never got built on
      blocks.push({
        x: cx + gx * 80 + (rng() - 0.5) * 18,
        z: cz + gz * 80 + (rng() - 0.5) * 18,
        w: 26 + rng() * 22,
        d: 26 + rng() * 22,
        h: 10 + rng() * 19,
        wall: WALL_TONES[Math.floor(rng() * WALL_TONES.length)],
        roof: ROOF_TONES[Math.floor(rng() * ROOF_TONES.length)],
      });
    }
  }
  return blocks;
}

const BARN_TONES = ['#b0402f', '#a83a2c', '#c0523a', '#9c4633'];

/** Thirteen farmsteads scattered over the patchwork. */
export function buildFarms(seed) {
  const rng = makeRng(seed * 29 + 911);
  const farms = [];
  for (let i = 0; i < 13; i += 1) {
    let x = (rng() < 0.5 ? -1 : 1) * (190 + rng() * 520);
    const z = 180 + rng() * 5300;
    if (Math.abs(x - WORLD.runway.x) < 110 && z < 1250) x += 200;
    farms.push({
      x,
      z,
      rot: (rng() - 0.5) * 0.7,
      scale: 0.8 + rng() * 0.55,
      barn: BARN_TONES[Math.floor(rng() * BARN_TONES.length)],
      silo: rng() < 0.72,
      bales: 2 + Math.floor(rng() * 3),
      baleSeed: Math.floor(rng() * 1e6),
    });
  }
  return farms;
}

/** Three wind turbines standing on the rim shoulders. */
export function buildTurbines(seed) {
  const rng = makeRng(seed * 7 + 313);
  const anchors = [
    { x: -790, z: 2650 },
    { x: 815, z: 3450 },
    { x: -835, z: 4650 },
  ];
  return anchors.map((a) => ({
    x: a.x + (rng() - 0.5) * 60,
    z: a.z + (rng() - 0.5) * 120,
    h: 44 + rng() * 8,
    phase: rng() * Math.PI * 2,
    spin: 1.05 + rng() * 0.5,
  }));
}

/** Pines and oaks: a valley scatter plus a fringe on the slopes. */
export function buildTrees(seed) {
  const rng = makeRng(seed * 43 + 197);
  const trees = [];
  const place = (x, z) => {
    if (onRunway(x, z)) return;
    if (Math.hypot(x - WORLD.town.x, z - WORLD.town.z) < 190) return;
    if (Math.abs(x - riverXAt(z)) < RIVER_WIDTH * 0.75) return;
    trees.push({
      x,
      z,
      kind: rng() < 0.55 ? 'pine' : 'oak',
      s: 0.7 + rng() * 0.95,
      tone: rng(),
    });
  };
  for (let i = 0; i < 270; i += 1) {
    place((rng() - 0.5) * 1560, -120 + rng() * 6900);
  }
  for (let i = 0; i < 46; i += 1) {
    const side = rng() < 0.5 ? -1 : 1;
    place(side * (865 + rng() * 330), rng() * 6800);
  }
  return trees;
}

/** Drifting cloud banks; the renderer shades the ground beneath. */
export function buildClouds(seed) {
  const rng = makeRng(seed * 53 + 641);
  const clouds = [];
  for (let i = 0; i < 26; i += 1) {
    clouds.push({
      x: (rng() - 0.5) * 2700,
      z: rng() * 7200 - 200,
      alt: 215 + rng() * 165,
      s: 62 + rng() * 125,
      puffs: 3 + Math.floor(rng() * 3),
      drift: rng() * Math.PI * 2,
    });
  }
  return clouds;
}

const TRAFFIC_LANES = [
  { x: -500, z: 2426, alt: 140, heading: -1.35, speed: 42, colour: '#d84f35' },
  { x: 520, z: 3250, alt: 192, heading: -2.15, speed: 38, colour: '#2f7fd0' },
  { x: -240, z: 4650, alt: 132, heading: 0.72, speed: 46, colour: '#e0a52e' },
];

/** Other aircraft crossing the valley on fixed lanes. */
export function buildTraffic(seed) {
  const rng = makeRng(seed * 61 + 271);
  return TRAFFIC_LANES.map((lane) => ({
    x: lane.x + (rng() - 0.5) * 160,
    z: lane.z + (rng() - 0.5) * 220,
    alt: lane.alt + (rng() - 0.5) * 24,
    heading: lane.heading + (rng() - 0.5) * 0.16,
    speed: lane.speed,
    colour: lane.colour,
    phase: rng(),
  }));
}

/**
 * Where a traffic plane is at time t: it shuttles along its lane,
 * wrapping over a fixed span so the valley never empties.
 */
export function trafficPosition(plane, t) {
  const span = 2800;
  const travelled = ((t * plane.speed + plane.phase * span) % span) - span / 2;
  return {
    x: plane.x + Math.sin(plane.heading) * travelled,
    z: plane.z + Math.cos(plane.heading) * travelled,
    alt: plane.alt + Math.sin(t * 0.4 + plane.phase * 9) * 3,
  };
}
