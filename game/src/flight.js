// The flight model: one little propeller plane over the valley.
//
// Throttle picks a target speed, pitch trades speed for height,
// bank turns the heading, and fuel drains with power. The valley
// pushes back through stalls, a gusting crosswind and the ground
// itself. Rings and the final landing are scored in this module;
// the painter only reads the state maintained here.

import { PLANE, SCORING, WORLD } from './config.js';
import {
  createEffects, spawnCrashBurst, spawnMissPuff,
  spawnRingBurst, spawnTouchdownSmoke, updateEffects,
} from './effects.js';
import {
  buildClouds, buildCourse, buildFarms, buildTown,
  buildTraffic, buildTrees, buildTurbines,
  groundHeightAt, onRunway,
} from './terrain.js';
import { clamp } from './random.js';

// Event bits returned by stepFlight for sounds and HUD flashes.
export const EVENT_NONE = 0;
export const EVENT_RING = 1;
export const EVENT_RING_MISSED = 2;
export const EVENT_CRASH = 4;
export const EVENT_LANDED = 8;
export const EVENT_STALL = 16;
export const EVENT_FUEL_OUT = 32;

/** Knots expressed in metres per second. */
const KNOTS_TO_MS = .5144;

/**
 * A fresh sortie: lined up northbound just short of the runway
 * threshold, at cruise altitude with the course laid out ahead.
 */
export function createFlight(mission, seed) {
  return {
    mission,
    seed,
    time: 0,
    x: WORLD.runway.x,
    z: WORLD.runway.z - 60,
    alt: PLANE.startAltitude,
    heading: 0, // radians; 0 points north (+Z), positive turns east
    roll: 0, pitch: 0,
    speed: PLANE.startSpeed, // knots
    throttle: .62,
    fuel: mission.fuel,
    score: 0,
    combo: 0, // run of centred rings; each step pays a bonus
    bestCombo: 0,
    scoreParts: { base: 0, centre: 0, combo: 0, landing: 0, time: 0 },
    ringIndex: 0,
    rings: buildCourse(mission, seed),
    town: buildTown(seed),
    farms: buildFarms(seed),
    turbines: buildTurbines(seed),
    trees: buildTrees(seed),
    clouds: buildClouds(seed),
    traffic: buildTraffic(seed),
    fx: createEffects(seed),
    windPhase: seed * .7,
    stalled: false, engineOut: false,
    outcome: null, // null while flying, then 'crashed' or 'landed'
    crashReason: '', landingGrade: '',
    lastRing: null, // { points, centred, combo, at } for the HUD popup
    trail: [], // recent positions, drawn as contrails
  };
}

/** The next ring to fly through, or null when the course is done. */
export function nextRing(sim) {
  return sim.ringIndex < sim.rings.length ? sim.rings[sim.ringIndex] : null;
}

/** Whether every ring is settled and the runway is now the objective. */
export function onFinalApproach(sim) {
  return sim.ringIndex >= sim.rings.length;
}

/**
 * Advance the flight by dt seconds under `ctl`
 * ({ roll: -1..1, pitch: -1..1, throttleDelta, boost }).
 * Returns an EVENT_* bitmask.
 */
export function stepFlight(sim, ctl, dt) {
  if (sim.outcome) return EVENT_NONE;
  let events = EVENT_NONE;
  sim.time += dt;

  // Bank and pitch ease toward whatever the pilot is asking for.
  const rollTarget = clamp(ctl.roll, -1, 1) * PLANE.maxRoll;
  const pitchTarget = clamp(ctl.pitch, -1, 1) * PLANE.maxPitch;
  sim.roll += (rollTarget - sim.roll) * Math.min(1, dt * 4.2);
  sim.pitch += (pitchTarget - sim.pitch) * Math.min(1, dt * 3.4);
  sim.throttle = clamp(sim.throttle + (ctl.throttleDelta || 0) * dt, 0, 1);

  // Fuel burn follows power; an empty tank stops the engine.
  if (sim.fuel > 0) {
    const burn = (.16 + sim.throttle * .42 + (ctl.boost ? .85 : 0)) * dt;
    sim.fuel = Math.max(0, sim.fuel - burn);
    if (sim.fuel === 0 && !sim.engineOut) {
      sim.engineOut = true;
      events |= EVENT_FUEL_OUT;
    }
  }

  // Speed: the engine pulls toward its power setting while pitch
  // trades speed for height — climbing bleeds knots, diving gains.
  const powerSpeed = sim.engineOut
    ? 0
    : PLANE.minSpeed
      + sim.throttle * (PLANE.maxSpeed - PLANE.minSpeed) * (ctl.boost ? 1.12 : 1);
  const gravityTrade = -Math.sin(sim.pitch) * 26;
  const speedTarget = sim.engineOut ? PLANE.stallSpeed + 6 : powerSpeed + gravityTrade;
  sim.speed +=
    (clamp(speedTarget, 24, PLANE.maxSpeed + 14) - sim.speed) * Math.min(1, dt * .85);

  // Too slow with the nose up and the wing lets go.
  const wasStalled = sim.stalled;
  sim.stalled = sim.speed < PLANE.stallSpeed && sim.pitch > .08;
  if (sim.stalled && !wasStalled) events |= EVENT_STALL;
  const flownPitch = sim.stalled ? Math.min(sim.pitch, -.12) : sim.pitch;

  // Bank turns the heading, quicker at speed. The mission
  // crosswind gusts sideways through the whole step.
  const turnRate =
    Math.sin(sim.roll) * PLANE.turnRate * clamp(sim.speed / PLANE.cruiseSpeed, .45, 1.5);
  sim.heading += turnRate * dt;
  const windPush =
    sim.mission.wind * (.7 + .5 * Math.sin(sim.time * .35 + sim.windPhase));

  // Move through the world.
  const velocity = sim.speed * KNOTS_TO_MS;
  const velX = Math.sin(sim.heading) * velocity + windPush;
  const velZ = Math.cos(sim.heading) * velocity;
  const prevZ = sim.z;
  const prevX = sim.x;
  const prevAlt = sim.alt;
  sim.x += velX * dt;
  sim.z += velZ * dt;
  let climb = Math.sin(flownPitch) * velocity * .92;
  if (sim.stalled) climb -= 9;
  if (sim.engineOut) climb -= 3.2;
  if (sim.alt > PLANE.ceiling) climb -= (sim.alt - PLANE.ceiling) * .06;
  sim.alt += climb * dt;
  sim.climbRate = climb;

  // Contrail history, trimmed so the painter stays cheap.
  sim.trail.push({ x: sim.x, z: sim.z, alt: sim.alt, t: sim.time });
  if (sim.trail.length > 90) sim.trail.shift();

  // Rings: crossing the ring's plane inside its radius scores.
  const ring = nextRing(sim);
  if (ring) {
    const crossed = (prevZ - ring.z) * (sim.z - ring.z) <= 0 && prevZ !== sim.z;
    if (crossed) {
      const frac = (ring.z - prevZ) / (sim.z - prevZ);
      const crossX = prevX + (sim.x - prevX) * frac;
      const crossAlt = prevAlt + (sim.alt - prevAlt) * frac;
      const offset = Math.hypot(crossX - ring.x, crossAlt - ring.alt);
      if (offset <= ring.radius) {
        const centred = 1 - offset / ring.radius;
        // Centred passes build the combo; scraping the rim breaks it.
        if (centred >= SCORING.comboCentredMin) {
          sim.combo = Math.min(SCORING.comboCap, sim.combo + 1);
        } else if (centred < SCORING.comboSloppyMax) {
          sim.combo = 0;
        }
        sim.bestCombo = Math.max(sim.bestCombo, sim.combo);
        const centreBonus = Math.round(SCORING.ringCentreBonus * centred);
        const comboBonus = sim.combo * SCORING.comboStep;
        const earned = SCORING.ringBase + centreBonus + comboBonus;
        sim.score += earned;
        sim.scoreParts.base += SCORING.ringBase;
        sim.scoreParts.centre += centreBonus;
        sim.scoreParts.combo += comboBonus;
        ring.passed = true;
        sim.lastRing = {
          points: earned, centred, combo: sim.combo, at: sim.time,
        };
        spawnRingBurst(sim.fx, ring, centred);
        events |= EVENT_RING;
      } else {
        ring.missed = true;
        sim.combo = 0;
        sim.lastRing = { points: 0, centred: 0, combo: 0, at: sim.time };
        spawnMissPuff(sim.fx, ring);
        events |= EVENT_RING_MISSED;
      }
      sim.ringIndex += 1;
    }
  }

  // Ground contact: a landing on the strip, or a crash anywhere else.
  const terrainH = groundHeightAt(sim.x, sim.z);
  const hitBuilding = buildingAt(sim, sim.x, sim.z);
  const surfaceH = hitBuilding ? hitBuilding.h : terrainH;
  if (sim.alt <= surfaceH + 1.2) {
    sim.alt = surfaceH + 1.2;
    if (!hitBuilding && onRunway(sim.x, sim.z) && onFinalApproach(sim)) {
      events |= judgeLanding(sim);
    } else if (
      !hitBuilding &&
      onRunway(sim.x, sim.z) &&
      sim.speed < 100 &&
      Math.abs(sim.roll) < .35 &&
      climb > -7
    ) {
      // A gentle touch-and-go on the strip mid-course: bounce back up.
      sim.alt = surfaceH + 3;
      sim.pitch = Math.max(sim.pitch, .05);
    } else {
      sim.outcome = 'crashed';
      if (hitBuilding) sim.crashReason = 'You clipped a rooftop in town.';
      else if (sim.stalled) sim.crashReason = 'The stall dropped you onto the fields.';
      else if (sim.engineOut) sim.crashReason = 'Out of fuel, the glide ended short.';
      else if (terrainH > 24) sim.crashReason = 'You flew into the hillside.';
      else sim.crashReason = 'You hit the ground too hard.';
      spawnCrashBurst(sim.fx, sim);
      events |= EVENT_CRASH;
    }
  }

  // Flying out of the valley ends the sortie.
  if (Math.abs(sim.x) > 3200 || sim.z > 8200 || sim.z < -1400) {
    sim.outcome = 'crashed';
    sim.crashReason = 'You flew out of the valley and the sortie was called off.';
    spawnCrashBurst(sim.fx, sim);
    events |= EVENT_CRASH;
  }

  // A stall buffets the airframe; particles decay on their own clock.
  if (sim.stalled) sim.fx.shake = Math.max(sim.fx.shake, .13);
  updateEffects(sim.fx, dt);
  return events;
}

/** The town building whose footprint contains (x, z), if there is one. */
function buildingAt(sim, x, z) {
  for (const b of sim.town) {
    const insideX = Math.abs(x - b.x) <= b.w / 2;
    const insideZ = Math.abs(z - b.z) <= b.d / 2;
    if (insideX && insideZ) return b;
  }
  return null;
}

/** Grade a touchdown on the strip from speed, bank and sink rate. */
function judgeLanding(sim) {
  const silky =
    sim.speed < 78 && Math.abs(sim.roll) < .14 && sim.climbRate > -3.4;
  const acceptable =
    sim.speed < 96 && Math.abs(sim.roll) < .3 && sim.climbRate > -6;
  if (!acceptable && !silky) {
    sim.outcome = 'crashed';
    sim.crashReason =
      sim.speed >= 96
        ? 'Too fast on touchdown — the gear folded.'
        : 'A wing dropped on touchdown.';
    spawnCrashBurst(sim.fx, sim);
    return EVENT_CRASH;
  }
  if (silky) sim.landingGrade = 'greaser';
  else if (sim.climbRate > -4.6) sim.landingGrade = 'firm';
  else sim.landingGrade = 'rough';
  const timeBonus = Math.max(
    0,
    Math.round((sim.mission.parSeconds - sim.time) * SCORING.timeBonusPerSecond),
  );
  sim.scoreParts.landing =
    SCORING.landingBase + SCORING.landingGradeBonus[sim.landingGrade];
  sim.scoreParts.time = timeBonus;
  sim.score += sim.scoreParts.landing + timeBonus;
  spawnTouchdownSmoke(sim.fx, sim, sim.landingGrade === 'rough');
  sim.outcome = 'landed';
  return EVENT_LANDED;
}

/** Compass heading in degrees, 0..359. */
export function headingDegrees(sim) {
  const deg = (sim.heading * 180) / Math.PI;
  return ((deg % 360) + 360) % 360;
}

/** Distance and relative bearing to the current objective, for the HUD. */
export function objectiveVector(sim) {
  const ring = nextRing(sim);
  const targetX = ring ? ring.x : WORLD.runway.x;
  const targetZ = ring ? ring.z : WORLD.runway.z + WORLD.runway.length / 2;
  const dx = targetX - sim.x;
  const dz = targetZ - sim.z;
  const bearing = Math.atan2(dx, dz);
  let relative = bearing - sim.heading;
  while (relative > Math.PI) relative -= Math.PI * 2;
  while (relative < -Math.PI) relative += Math.PI * 2;
  return {
    distance: Math.hypot(dx, dz),
    relativeBearing: relative,
    isRunway: !ring,
  };
}
