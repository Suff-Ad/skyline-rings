// Sparks, smoke and shockwaves: the celebratory layer.
//
// Everything here is a small emitter system. Each spawn call drops
// a handful of particles (and sometimes an expanding shockwave
// ring) into two pools owned by the fx state; updateEffects ages
// them on the simulation clock. Randomness comes from a generator
// seeded with the sortie, so a replayed flight bursts in exactly
// the same shapes. The renderer only reads the pools — positions
// are world coordinates, colours are named by kind.

import { makeRng } from './random.js';

/**
 * How each particle kind behaves while it lives: how hard gravity
 * pulls, how fast it grows, how quickly it fades. The painter keys
 * its colours off the same kind names.
 */
export const PARTICLE_KINDS = {
  spark: { gravity: -6, grow: 0.4, drag: 0.6 },
  ember: { gravity: -3, grow: 0.2, drag: 0.8 },
  puff: { gravity: 1.6, grow: 2.6, drag: 1.4 },
  smoke: { gravity: 2.4, grow: 3.4, drag: 1.1 },
  debris: { gravity: -22, grow: 0, drag: 0.25 },
};

/** A fresh effects state for a sortie. */
export function createEffects(seed) {
  return {
    particles: [],
    waves: [],
    shake: 0,
    flash: 0,
    rng: makeRng(seed * 97 + 1237),
  };
}

function emit(fx, kind, x, z, alt, vx, vz, valt, life, size) {
  fx.particles.push({
    kind, x, z, alt, vx, vz, valt,
    age: 0, life, size,
    spin: fx.rng() * Math.PI * 2,
  });
}

/**
 * A ring threaded: a gold-and-teal burst in the plane of the gate,
 * brighter and denser the closer to the middle the pass was, plus
 * one shockwave that races out to the rim.
 */
export function spawnRingBurst(fx, ring, centred) {
  const count = 16 + Math.round(centred * 22);
  for (let i = 0; i < count; i += 1) {
    const a = fx.rng() * Math.PI * 2;
    const speed = 6 + fx.rng() * 15;
    emit(
      fx,
      fx.rng() < 0.62 ? 'spark' : 'ember',
      ring.x, ring.z, ring.alt,
      Math.cos(a) * speed,
      (fx.rng() - 0.5) * 5,
      Math.sin(a) * speed,
      0.55 + fx.rng() * 0.75,
      0.9 + fx.rng() * 1.5,
    );
  }
  fx.waves.push({
    x: ring.x, z: ring.z, alt: ring.alt,
    age: 0, life: 0.55, maxRadius: ring.radius * 1.25,
    tone: centred >= 0.6 ? 'gold' : 'teal',
  });
  fx.flash = Math.max(fx.flash, 0.22 + centred * 0.3);
}

/** A ring missed: a grey sigh of puffs drifting off the rim. */
export function spawnMissPuff(fx, ring) {
  for (let i = 0; i < 9; i += 1) {
    const a = fx.rng() * Math.PI * 2;
    emit(
      fx, 'puff',
      ring.x + Math.cos(a) * ring.radius * 0.7,
      ring.z,
      ring.alt + Math.sin(a) * ring.radius * 0.7,
      Math.cos(a) * 3, (fx.rng() - 0.5) * 3, Math.sin(a) * 3 + 1.5,
      0.8 + fx.rng() * 0.7,
      2.2 + fx.rng() * 2.4,
    );
  }
}

/** Touchdown: tyre smoke kicked backward, heavier on a rough one. */
export function spawnTouchdownSmoke(fx, sim, rough) {
  const count = rough ? 22 : 12;
  const backX = -Math.sin(sim.heading);
  const backZ = -Math.cos(sim.heading);
  for (let i = 0; i < count; i += 1) {
    const side = (fx.rng() - 0.5) * 5;
    emit(
      fx, 'smoke',
      sim.x + Math.cos(sim.heading) * side,
      sim.z - Math.sin(sim.heading) * side,
      sim.alt + 0.6,
      backX * (5 + fx.rng() * 7) + (fx.rng() - 0.5) * 3,
      backZ * (5 + fx.rng() * 7) + (fx.rng() - 0.5) * 3,
      1 + fx.rng() * 2.4,
      0.9 + fx.rng() * 1.1,
      1.6 + fx.rng() * 2.2,
    );
  }
  fx.shake = Math.max(fx.shake, rough ? 0.5 : 0.22);
}

/** A crash: debris, embers and a hard shake. */
export function spawnCrashBurst(fx, sim) {
  for (let i = 0; i < 30; i += 1) {
    const a = fx.rng() * Math.PI * 2;
    const speed = 4 + fx.rng() * 17;
    emit(
      fx,
      i % 3 === 0 ? 'debris' : 'ember',
      sim.x, sim.z, sim.alt + 1,
      Math.cos(a) * speed, Math.sin(a) * speed, 5 + fx.rng() * 13,
      0.8 + fx.rng() * 1.4,
      1 + fx.rng() * 2,
    );
  }
  for (let i = 0; i < 10; i += 1) {
    emit(
      fx, 'smoke', sim.x, sim.z, sim.alt + 2,
      (fx.rng() - 0.5) * 6, (fx.rng() - 0.5) * 6, 3 + fx.rng() * 4,
      1.6 + fx.rng() * 1.6,
      2.6 + fx.rng() * 3,
    );
  }
  fx.shake = Math.max(fx.shake, 0.85);
  fx.flash = Math.max(fx.flash, 0.4);
}

/**
 * Age every particle and shockwave by dt; shake and flash bleed
 * away exponentially so a single event never rattles forever.
 */
export function updateEffects(fx, dt) {
  const alive = [];
  for (const p of fx.particles) {
    p.age += dt;
    if (p.age >= p.life) continue;
    const behaviour = PARTICLE_KINDS[p.kind] || PARTICLE_KINDS.spark;
    const damp = Math.max(0, 1 - behaviour.drag * dt);
    p.vx *= damp;
    p.vz *= damp;
    p.valt = p.valt * damp + behaviour.gravity * dt;
    p.x += p.vx * dt;
    p.z += p.vz * dt;
    p.alt = Math.max(0.3, p.alt + p.valt * dt);
    p.size += behaviour.grow * dt;
    alive.push(p);
  }
  fx.particles = alive;
  fx.waves = fx.waves.filter((w) => {
    w.age += dt;
    return w.age < w.life;
  });
  fx.shake *= Math.exp(-dt * 5.2);
  if (fx.shake < 0.004) fx.shake = 0;
  fx.flash *= Math.exp(-dt * 3.4);
  if (fx.flash < 0.004) fx.flash = 0;
}
