// The juice: particles in the world and feedback on the screen.
//
// Ring bursts, touchdown smoke and crash debris are plain particle
// records — the flight model spawns them, the painter draws them.
// Screen shake and the ring flash are small decaying values the
// main loop folds into each frame. Everything draws from a seeded
// stream, so a staged screenshot renders identically every time.

import { hashCell, makeRng } from './random.js';

/** Blank effects state for a fresh sortie. */
export function createEffects(seedValue) {
  return {
    particles: [],
    shake: 0,
    flash: 0,
    flashColour: '255,214,110',
    rng: makeRng(seedValue * 71 + 19),
  };
}

/** Add a particle, keeping the pool small enough to paint cheaply. */
function emit(effects, record) {
  if (effects.particles.length < 260) effects.particles.push(record);
}

/**
 * Threading a ring: gold and teal sparks burst outward in the
 * ring's own plane. The more centred the pass, the denser and
 * faster the burst — plus one slow shockwave so the moment reads
 * from any distance.
 */
export function spawnRingBurst(effects, gate, centredAmount) {
  const sparkCount = Math.round(26 + centredAmount * 30);
  for (let n = 0; n < sparkCount; n += 1) {
    const bearing = effects.rng() * Math.PI * 2;
    const pace = 6 + effects.rng() * (10 + centredAmount * 14);
    emit(effects, {
      kind: 'spark',
      x: gate.x + Math.cos(bearing) * gate.radius * 0.55,
      y: gate.alt + Math.sin(bearing) * gate.radius * 0.55,
      z: gate.z,
      vx: Math.cos(bearing) * pace,
      vy: Math.sin(bearing) * pace + 2,
      vz: (effects.rng() - 0.5) * 5,
      life: 0,
      ttl: 0.7 + effects.rng() * 0.8,
      size: 0.5 + effects.rng() * 0.9,
      colour: effects.rng() < 0.62 ? '255,211,94' : '125,243,200',
    });
  }
  emit(effects, {
    kind: 'wave',
    x: gate.x,
    y: gate.alt,
    z: gate.z,
    vx: 0,
    vy: 0,
    vz: 0,
    life: 0,
    ttl: 0.55,
    size: gate.radius,
    colour: '255,233,168',
  });
  effects.flash = Math.min(1, 0.35 + centredAmount * 0.5);
  effects.flashColour = '255,214,110';
}

/** Missing a ring: a dull ring of grey puffs around the rim. */
export function spawnMissPuff(effects, gate) {
  for (let n = 0; n < 10; n += 1) {
    const bearing = effects.rng() * Math.PI * 2;
    emit(effects, {
      kind: 'smoke',
      x: gate.x + Math.cos(bearing) * gate.radius * 0.8,
      y: gate.alt + Math.sin(bearing) * gate.radius * 0.8,
      z: gate.z,
      vx: Math.cos(bearing) * 3,
      vy: Math.sin(bearing) * 3 - 1,
      vz: (effects.rng() - 0.5) * 3,
      life: 0,
      ttl: 0.8 + effects.rng() * 0.6,
      size: 1.6 + effects.rng() * 1.6,
      colour: '150,155,160',
    });
  }
  effects.shake = Math.max(effects.shake, 0.22);
}

/** Wheels meeting tarmac: white smoke streaming back from the tyres. */
export function spawnTouchdownSmoke(effects, flight, roughArrival) {
  const rearward = {
    x: -Math.sin(flight.heading),
    z: -Math.cos(flight.heading),
  };
  const puffCount = roughArrival ? 26 : 15;
  for (let n = 0; n < puffCount; n += 1) {
    emit(effects, {
      kind: 'smoke',
      x: flight.x + (effects.rng() - 0.5) * 5,
      y: flight.alt + 0.6,
      z: flight.z + (effects.rng() - 0.5) * 5,
      vx: rearward.x * (4 + effects.rng() * 7),
      vy: 1 + effects.rng() * 2.4,
      vz: rearward.z * (4 + effects.rng() * 7),
      life: 0,
      ttl: 0.9 + effects.rng() * 1.1,
      size: 1.8 + effects.rng() * 2.2,
      colour: '235,238,240',
    });
  }
  effects.shake = Math.max(effects.shake, roughArrival ? 0.4 : 0.16);
}

/** Where the sortie ended: orange sparks under dark smoke. */
export function spawnCrashBurst(effects, flight) {
  for (let n = 0; n < 34; n += 1) {
    const bearing = effects.rng() * Math.PI * 2;
    const pace = 4 + effects.rng() * 16;
    const isSpark = n < 14;
    emit(effects, {
      kind: isSpark ? 'spark' : 'smoke',
      x: flight.x,
      y: flight.alt + 1,
      z: flight.z,
      vx: Math.cos(bearing) * pace,
      vy: 3 + effects.rng() * 9,
      vz: Math.sin(bearing) * pace,
      life: 0,
      ttl: 0.8 + effects.rng() * 1.4,
      size: isSpark ? 0.6 + effects.rng() : 2.4 + effects.rng() * 2.6,
      colour: isSpark ? '255,150,70' : '70,72,78',
    });
  }
  effects.shake = 1;
  effects.flash = 0.7;
  effects.flashColour = '255,120,80';
}

/** Move every particle and decay shake and flash by dt seconds. */
export function updateEffects(effects, dt) {
  for (const particle of effects.particles) {
    particle.life += dt;
    particle.x += particle.vx * dt;
    particle.y += particle.vy * dt;
    particle.z += particle.vz * dt;
    if (particle.kind === 'spark') {
      particle.vy -= 9 * dt;
      particle.vx *= 1 - dt * 1.6;
      particle.vz *= 1 - dt * 1.6;
    } else if (particle.kind === 'smoke') {
      particle.vy += 1.6 * dt;
      particle.vx *= 1 - dt * 1.1;
      particle.vz *= 1 - dt * 1.1;
    }
  }
  effects.particles = effects.particles.filter(
    (particle) => particle.life < particle.ttl,
  );
  effects.shake *= Math.exp(-dt * 5.2);
  if (effects.shake < 0.004) effects.shake = 0;
  effects.flash *= Math.exp(-dt * 4.4);
  if (effects.flash < 0.004) effects.flash = 0;
}

/**
 * Run the effects forward in whole fixed steps. Screenshot staging
 * uses this to land on an exact frozen frame.
 */
export function ageEffects(effects, seconds) {
  const stepCount = Math.round(seconds * 60);
  for (let n = 0; n < stepCount; n += 1) updateEffects(effects, 1 / 60);
}

/**
 * Camera shake for this instant. The jitter hashes the quantised
 * clock, so it feels alive in play yet repeats exactly in a staged
 * frame.
 */
export function shakeOffset(flight) {
  const effects = flight.fx;
  if (!effects || effects.shake <= 0) return { x: 0, y: 0 };
  const tick = Math.floor(flight.time * 28);
  const amplitude = effects.shake * 15;
  return {
    x: (hashCell(tick, 91) - 0.5) * 2 * amplitude,
    y: (hashCell(tick, 57) - 0.5) * 2 * amplitude,
  };
}
