// The juice: particles in the world and feedback on the screen.
//
// Ring bursts, touchdown smoke and crash debris are plain particle
// records — the flight model spawns them, the painter draws them.
// Screen shake and the ring flash are small decaying values the
// main loop folds into each frame. Everything draws from a seeded
// stream, so a staged screenshot renders identically every time.

import { hashCell, makeRng } from './random.js';

/** Blank effects state for a fresh sortie. */
export function createEffects(seed) {
  return {
    particles: [], shake: 0, flash: 0,
    flashColour: '255,214,110',
    rng: makeRng(seed * 71 + 19),
  };
}

/** Add a particle, keeping the pool small enough to paint cheaply. */
function emit(fx, record) {
  if (fx.particles.length < 260) fx.particles.push(record);
}

/**
 * Threading a ring: gold and teal sparks burst outward in the
 * ring's own plane. The more centred the pass, the denser and
 * faster the burst — plus one slow shockwave so the moment reads
 * from any distance.
 */
export function spawnRingBurst(fx, gate, centred) {
  const sparkTotal = Math.round(26 + centred * 30);
  for (let i = 0; i < sparkTotal; i++) {
    const angle = fx.rng() * Math.PI * 2;
    const speed = 6 + fx.rng() * (10 + centred * 14);
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    emit(fx, {
      kind: 'spark',
      x: gate.x + cosA * gate.radius * .55,
      y: gate.alt + sinA * gate.radius * .55,
      z: gate.z,
      vx: cosA * speed,
      vy: sinA * speed + 2,
      vz: (fx.rng() - .5) * 5,
      life: 0,
      ttl: .7 + fx.rng() * .8,
      size: .5 + fx.rng() * .9,
      colour: fx.rng() < .62 ? '255,211,94' : '125,243,200',
    });
  }
  emit(fx, {
    kind: 'wave', x: gate.x, y: gate.alt, z: gate.z,
    vx: 0, vy: 0, vz: 0, life: 0, ttl: .55,
    size: gate.radius, colour: '255,233,168',
  });
  fx.flash = Math.min(1, .35 + centred * .5);
  fx.flashColour = '255,214,110';
}

/** Missing a ring: a dull ring of grey puffs around the rim. */
export function spawnMissPuff(fx, gate) {
  for (let i = 0; i < 10; i++) {
    const angle = fx.rng() * Math.PI * 2;
    const cosA = Math.cos(angle);
    const sinA = Math.sin(angle);
    emit(fx, {
      kind: 'smoke',
      x: gate.x + cosA * gate.radius * .8,
      y: gate.alt + sinA * gate.radius * .8,
      z: gate.z,
      vx: cosA * 3,
      vy: sinA * 3 - 1,
      vz: (fx.rng() - .5) * 3,
      life: 0,
      ttl: .8 + fx.rng() * .6,
      size: 1.6 + fx.rng() * 1.6,
      colour: '150,155,160',
    });
  }
  fx.shake = Math.max(fx.shake, .22);
}

/** Wheels meeting tarmac: white smoke streaming back from the tyres. */
export function spawnTouchdownSmoke(fx, sim, rough) {
  const backX = -Math.sin(sim.heading);
  const backZ = -Math.cos(sim.heading);
  const puffTotal = rough ? 26 : 15;
  for (let i = 0; i < puffTotal; i++) {
    emit(fx, {
      kind: 'smoke',
      x: sim.x + (fx.rng() - .5) * 5,
      y: sim.alt + .6,
      z: sim.z + (fx.rng() - .5) * 5,
      vx: backX * (4 + fx.rng() * 7),
      vy: 1 + fx.rng() * 2.4,
      vz: backZ * (4 + fx.rng() * 7),
      life: 0,
      ttl: .9 + fx.rng() * 1.1,
      size: 1.8 + fx.rng() * 2.2,
      colour: '235,238,240',
    });
  }
  fx.shake = Math.max(fx.shake, rough ? .4 : .16);
}

/** Where the sortie ended: orange sparks under dark smoke. */
export function spawnCrashBurst(fx, sim) {
  for (let i = 0; i < 34; i++) {
    const angle = fx.rng() * Math.PI * 2;
    const speed = 4 + fx.rng() * 16;
    const spark = i < 14;
    emit(fx, {
      kind: spark ? 'spark' : 'smoke',
      x: sim.x, y: sim.alt + 1, z: sim.z,
      vx: Math.cos(angle) * speed,
      vy: 3 + fx.rng() * 9,
      vz: Math.sin(angle) * speed,
      life: 0,
      ttl: .8 + fx.rng() * 1.4,
      size: spark ? .6 + fx.rng() : 2.4 + fx.rng() * 2.6,
      colour: spark ? '255,150,70' : '70,72,78',
    });
  }
  fx.shake = 1;
  fx.flash = .7;
  fx.flashColour = '255,120,80';
}

/** Move every particle and decay shake and flash by dt seconds. */
export function updateEffects(fx, dt) {
  for (const p of fx.particles) {
    p.life += dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.z += p.vz * dt;
    if (p.kind === 'spark') {
      p.vy -= 9 * dt;
      p.vx *= 1 - dt * 1.6;
      p.vz *= 1 - dt * 1.6;
    } else if (p.kind === 'smoke') {
      p.vy += 1.6 * dt;
      p.vx *= 1 - dt * 1.1;
      p.vz *= 1 - dt * 1.1;
    }
  }
  fx.particles = fx.particles.filter((p) => p.life < p.ttl);
  fx.shake *= Math.exp(-dt * 5.2);
  if (fx.shake < .004) fx.shake = 0;
  fx.flash *= Math.exp(-dt * 4.4);
  if (fx.flash < .004) fx.flash = 0;
}

/**
 * Run the effects forward in whole fixed steps. Screenshot staging
 * uses this to land on an exact frozen frame.
 */
export function ageEffects(fx, seconds) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) updateEffects(fx, 1 / 60);
}

/**
 * Camera shake for this instant. The jitter hashes the quantised
 * clock, so it feels alive in play yet repeats exactly in a staged
 * frame.
 */
export function shakeOffset(sim) {
  const fx = sim.fx;
  if (!fx || fx.shake <= 0) return { x: 0, y: 0 };
  const tick = Math.floor(sim.time * 28);
  const amp = fx.shake * 15;
  return {
    x: (hashCell(tick, 91) - .5) * 2 * amp,
    y: (hashCell(tick, 57) - .5) * 2 * amp,
  };
}
