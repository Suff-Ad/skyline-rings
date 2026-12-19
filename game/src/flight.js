// The flight model: one little propeller plane over the valley.
//
// Throttle picks a target speed, pitch trades speed for height,
// bank turns the heading, and fuel drains with power. The valley
// pushes back through stalls, a gusting crosswind and the ground
// itself. Rings and the final landing are scored in this module;
// the painter only reads the state maintained here.

import { PLANE, SCORING, WORLD } from './config.js';
import {
  createEffects,
  spawnCrashBurst,
  spawnMissPuff,
  spawnRingBurst,
  spawnTouchdownSmoke,
  updateEffects,
} from './effects.js';
import {
  buildClouds,
  buildCourse,
  buildFarms,
  buildTown,
  buildTraffic,
  buildTrees,
  buildTurbines,
  groundHeightAt,
  onRunway,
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
const KNOTS_TO_MS = 0.5144;

/**
 * A fresh sortie: lined up northbound just short of the runway
 * threshold, at cruise altitude with the course laid out ahead.
 */
export function createFlight(mission, seedValue) {
  return {
    mission,
    seed: seedValue,
    time: 0,
    x: WORLD.runway.x,
    z: WORLD.runway.z - 60,
    alt: PLANE.startAltitude,
    heading: 0, // radians; 0 points north (+Z), positive turns east
    roll: 0,
    pitch: 0,
    speed: PLANE.startSpeed, // knots
    throttle: 0.62,
    fuel: mission.fuel,
    score: 0,
    combo: 0, // run of centred rings; each step pays a bonus
    bestCombo: 0,
    scoreParts: { base: 0, centre: 0, combo: 0, landing: 0, time: 0 },
    ringIndex: 0,
    rings: buildCourse(mission, seedValue),
    town: buildTown(seedValue),
    farms: buildFarms(seedValue),
    turbines: buildTurbines(seedValue),
    trees: buildTrees(seedValue),
    clouds: buildClouds(seedValue),
    traffic: buildTraffic(seedValue),
    fx: createEffects(seedValue),
    windPhase: seedValue * 0.7,
    stalled: false,
    engineOut: false,
    outcome: null, // null while flying, then 'crashed' or 'landed'
    crashReason: '',
    landingGrade: '',
    lastRing: null, // { points, centred, combo, at } for the HUD popup
    trail: [], // recent positions, drawn as contrails
  };
}

/** The next ring to fly through, or null when the course is done. */
export function nextRing(flight) {
  return flight.ringIndex < flight.rings.length
    ? flight.rings[flight.ringIndex]
    : null;
}

/** Whether every ring is settled and the runway is now the objective. */
export function onFinalApproach(flight) {
  return flight.ringIndex >= flight.rings.length;
}

/**
 * Advance the flight by dt seconds under `controls`
 * ({ roll: -1..1, pitch: -1..1, throttleDelta, boost }).
 * Returns an EVENT_* bitmask.
 */
export function stepFlight(flight, controls, dt) {
  if (flight.outcome) return EVENT_NONE;
  let raised = EVENT_NONE;
  flight.time += dt;

  // Bank and pitch ease toward whatever the pilot is asking for.
  const wantedRoll = clamp(controls.roll, -1, 1) * PLANE.maxRoll;
  const wantedPitch = clamp(controls.pitch, -1, 1) * PLANE.maxPitch;
  flight.roll += (wantedRoll - flight.roll) * Math.min(1, dt * 4.2);
  flight.pitch += (wantedPitch - flight.pitch) * Math.min(1, dt * 3.4);
  flight.throttle = clamp(
    flight.throttle + (controls.throttleDelta || 0) * dt,
    0,
    1,
  );

  // Fuel burn follows power; an empty tank stops the engine.
  if (flight.fuel > 0) {
    const burnRate =
      (0.16 + flight.throttle * 0.42 + (controls.boost ? 0.85 : 0)) * dt;
    flight.fuel = Math.max(0, flight.fuel - burnRate);
    if (flight.fuel === 0 && !flight.engineOut) {
      flight.engineOut = true;
      raised |= EVENT_FUEL_OUT;
    }
  }

  // Speed: the engine pulls toward its power setting while pitch
  // trades speed for height — climbing bleeds knots, diving gains.
  const powerSpeed = flight.engineOut
    ? 0
    : PLANE.minSpeed +
      flight.throttle * (PLANE.maxSpeed - PLANE.minSpeed) *
        (controls.boost ? 1.12 : 1);
  const gravityTrade = -Math.sin(flight.pitch) * 26;
  const wantedSpeed = flight.engineOut
    ? PLANE.stallSpeed + 6
    : powerSpeed + gravityTrade;
  flight.speed +=
    (clamp(wantedSpeed, 24, PLANE.maxSpeed + 14) - flight.speed) *
    Math.min(1, dt * 0.85);

  // Too slow with the nose up and the wing lets go.
  const wasStalled = flight.stalled;
  flight.stalled = flight.speed < PLANE.stallSpeed && flight.pitch > 0.08;
  if (flight.stalled && !wasStalled) raised |= EVENT_STALL;
  const flownPitch = flight.stalled
    ? Math.min(flight.pitch, -0.12)
    : flight.pitch;

  // Bank turns the heading, quicker at speed. The mission crosswind
  // gusts sideways through the whole step.
  const turnRate =
    Math.sin(flight.roll) *
    PLANE.turnRate *
    clamp(flight.speed / PLANE.cruiseSpeed, 0.45, 1.5);
  flight.heading += turnRate * dt;
  const windPush =
    flight.mission.wind *
    (0.7 + 0.5 * Math.sin(flight.time * 0.35 + flight.windPhase));

  // Move through the world.
  const velocity = flight.speed * KNOTS_TO_MS;
  const velocityX = Math.sin(flight.heading) * velocity + windPush;
  const velocityZ = Math.cos(flight.heading) * velocity;
  const beforeZ = flight.z;
  const beforeX = flight.x;
  const beforeAlt = flight.alt;
  flight.x += velocityX * dt;
  flight.z += velocityZ * dt;
  let climb = Math.sin(flownPitch) * velocity * 0.92;
  if (flight.stalled) climb -= 9;
  if (flight.engineOut) climb -= 3.2;
  if (flight.alt > PLANE.ceiling) climb -= (flight.alt - PLANE.ceiling) * 0.06;
  flight.alt += climb * dt;
  flight.climbRate = climb;

  // Contrail history, trimmed so the painter stays cheap.
  flight.trail.push({ x: flight.x, z: flight.z, alt: flight.alt, t: flight.time });
  if (flight.trail.length > 90) flight.trail.shift();

  // Rings: crossing the ring's plane inside its radius scores.
  const gate = nextRing(flight);
  if (gate) {
    const crossedPlane =
      (beforeZ - gate.z) * (flight.z - gate.z) <= 0 && beforeZ !== flight.z;
    if (crossedPlane) {
      const fraction = (gate.z - beforeZ) / (flight.z - beforeZ);
      const crossingX = beforeX + (flight.x - beforeX) * fraction;
      const crossingAlt = beforeAlt + (flight.alt - beforeAlt) * fraction;
      const offset = Math.hypot(crossingX - gate.x, crossingAlt - gate.alt);
      if (offset <= gate.radius) {
        const centredAmount = 1 - offset / gate.radius;
        // Centred passes build the combo; scraping the rim breaks it.
        if (centredAmount >= SCORING.comboCentredMin) {
          flight.combo = Math.min(SCORING.comboCap, flight.combo + 1);
        } else if (centredAmount < SCORING.comboSloppyMax) {
          flight.combo = 0;
        }
        flight.bestCombo = Math.max(flight.bestCombo, flight.combo);
        const centreBonus = Math.round(SCORING.ringCentreBonus * centredAmount);
        const comboBonus = flight.combo * SCORING.comboStep;
        const earned = SCORING.ringBase + centreBonus + comboBonus;
        flight.score += earned;
        flight.scoreParts.base += SCORING.ringBase;
        flight.scoreParts.centre += centreBonus;
        flight.scoreParts.combo += comboBonus;
        gate.passed = true;
        flight.lastRing = {
          points: earned,
          centred: centredAmount,
          combo: flight.combo,
          at: flight.time,
        };
        spawnRingBurst(flight.fx, gate, centredAmount);
        raised |= EVENT_RING;
      } else {
        gate.missed = true;
        flight.combo = 0;
        flight.lastRing = { points: 0, centred: 0, combo: 0, at: flight.time };
        spawnMissPuff(flight.fx, gate);
        raised |= EVENT_RING_MISSED;
      }
      flight.ringIndex += 1;
    }
  }

  // Ground contact: a landing on the strip, or a crash anywhere else.
  const terrainHeight = groundHeightAt(flight.x, flight.z);
  const struckBuilding = buildingAt(flight, flight.x, flight.z);
  const surfaceHeight = struckBuilding ? struckBuilding.h : terrainHeight;
  if (flight.alt <= surfaceHeight + 1.2) {
    flight.alt = surfaceHeight + 1.2;
    if (!struckBuilding && onRunway(flight.x, flight.z) && onFinalApproach(flight)) {
      raised |= judgeLanding(flight);
    } else if (
      !struckBuilding &&
      onRunway(flight.x, flight.z) &&
      flight.speed < 100 &&
      Math.abs(flight.roll) < 0.35 &&
      climb > -7
    ) {
      // A gentle touch-and-go on the strip mid-course: bounce back up.
      flight.alt = surfaceHeight + 3;
      flight.pitch = Math.max(flight.pitch, 0.05);
    } else {
      flight.outcome = 'crashed';
      flight.crashReason = struckBuilding
        ? 'You clipped a rooftop in town.'
        : flight.stalled
          ? 'The stall dropped you onto the fields.'
          : flight.engineOut
            ? 'Out of fuel, the glide ended short.'
            : terrainHeight > 24
              ? 'You flew into the hillside.'
              : 'You hit the ground too hard.';
      spawnCrashBurst(flight.fx, flight);
      raised |= EVENT_CRASH;
    }
  }

  // Flying out of the valley ends the sortie.
  if (Math.abs(flight.x) > 3200 || flight.z > 8200 || flight.z < -1400) {
    flight.outcome = 'crashed';
    flight.crashReason = 'You flew out of the valley and the sortie was called off.';
    spawnCrashBurst(flight.fx, flight);
    raised |= EVENT_CRASH;
  }

  // A stall buffets the airframe; particles decay on their own clock.
  if (flight.stalled) flight.fx.shake = Math.max(flight.fx.shake, 0.13);
  updateEffects(flight.fx, dt);
  return raised;
}

/** The town building whose footprint contains (x, z), if there is one. */
function buildingAt(flight, x, z) {
  for (const building of flight.town) {
    const insideX = Math.abs(x - building.x) <= building.w / 2;
    const insideZ = Math.abs(z - building.z) <= building.d / 2;
    if (insideX && insideZ) return building;
  }
  return null;
}

/** Grade a touchdown on the strip from speed, bank and sink rate. */
function judgeLanding(flight) {
  const silky =
    flight.speed < 78 &&
    Math.abs(flight.roll) < 0.14 &&
    flight.climbRate > -3.4;
  const acceptable =
    flight.speed < 96 &&
    Math.abs(flight.roll) < 0.3 &&
    flight.climbRate > -6;
  if (!acceptable && !silky) {
    flight.outcome = 'crashed';
    flight.crashReason =
      flight.speed >= 96
        ? 'Too fast on touchdown — the gear folded.'
        : 'A wing dropped on touchdown.';
    spawnCrashBurst(flight.fx, flight);
    return EVENT_CRASH;
  }
  flight.landingGrade = silky
    ? 'greaser'
    : flight.climbRate > -4.6
      ? 'firm'
      : 'rough';
  const timeBonus = Math.max(
    0,
    Math.round(
      (flight.mission.parSeconds - flight.time) * SCORING.timeBonusPerSecond,
    ),
  );
  flight.scoreParts.landing =
    SCORING.landingBase + SCORING.landingGradeBonus[flight.landingGrade];
  flight.scoreParts.time = timeBonus;
  flight.score += flight.scoreParts.landing + timeBonus;
  spawnTouchdownSmoke(flight.fx, flight, flight.landingGrade === 'rough');
  flight.outcome = 'landed';
  return EVENT_LANDED;
}

/** Compass heading in degrees, 0..359. */
export function headingDegrees(flight) {
  const degrees = (flight.heading * 180) / Math.PI;
  return ((degrees % 360) + 360) % 360;
}

/** Distance and relative bearing to the current objective, for the HUD. */
export function objectiveVector(flight) {
  const gate = nextRing(flight);
  const targetX = gate ? gate.x : WORLD.runway.x;
  const targetZ = gate ? gate.z : WORLD.runway.z + WORLD.runway.length / 2;
  const deltaX = targetX - flight.x;
  const deltaZ = targetZ - flight.z;
  const bearing = Math.atan2(deltaX, deltaZ);
  let relative = bearing - flight.heading;
  while (relative > Math.PI) relative -= Math.PI * 2;
  while (relative < -Math.PI) relative += Math.PI * 2;
  return {
    distance: Math.hypot(deltaX, deltaZ),
    relativeBearing: relative,
    isRunway: !gate,
  };
}
