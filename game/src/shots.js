// Staged scenes for the entry screenshots.
//
// A URL like ?shot=cover|cockpit|landing|canyon builds a genuine
// flight state — identical course layout and physics values to
// real play — then freezes it for the camera. The aliases
// play/end/start map to cockpit/landing/canyon. Each scene catches
// the game at a telling moment: banked hard into a ring that fills
// the frame, the next gate looming through the windscreen, the
// touchdown flare over the big 36 with tyre smoke just blooming,
// and a golden-hour canyon run at a small ring between the hills.

import { MISSIONS, WORLD } from './config.js';
import { createFlight } from './flight.js';
import { spawnRingBurst, spawnTouchdownSmoke } from './effects.js';

/** Lay the vapour trail out behind the aircraft along its heading. */
function seedTrail(sim, span = 2.4) {
  sim.trail = [];
  const mps = sim.speed * .5144;
  for (let ago = span; ago >= 0; ago -= .08) {
    sim.trail.push({
      x: sim.x - Math.sin(sim.heading) * mps * ago,
      z: sim.z - Math.cos(sim.heading) * mps * ago,
      alt: sim.alt - Math.sin(sim.pitch) * mps * ago * .9,
      t: sim.time - ago,
    });
  }
}

/** Flag the opening rings as flown, like a mid-sortie snapshot. */
function markFlown(sim, count, score) {
  for (let i = 0; i < sim.rings.length; i++) {
    if (i < count) sim.rings[i].passed = true;
  }
  sim.ringIndex = count;
  sim.score = score;
}

/** Age freshly spawned particles so a frozen burst reads mid-bloom. */
function ageParticles(sim, seconds) {
  for (const p of sim.fx.particles) {
    p.age = seconds;
    p.x += p.vx * seconds;
    p.z += p.vz * seconds;
    p.alt += p.valt * seconds;
  }
  for (const w of sim.fx.waves) w.age = seconds;
}

/**
 * Assemble the requested scene; resolves to { state, view, screen }
 * for the main loop to draw once and hold. Unknown names fall back
 * to the cover scene.
 */
export function stageShot(scene, seed) {
  if (scene === 'canyon' || scene === 'start') {
    // Canyon Rush at golden hour: rolled onto the second small
    // ring, low between the rim hills, turbines ahead-left and
    // the low sun burning through the haze.
    const sim = createFlight(MISSIONS[2], seed);
    const gate = sim.rings[3];
    sim.x = gate.x - 6; sim.z = gate.z - 62; sim.alt = gate.alt - 5;
    sim.heading = Math.atan2(gate.x - sim.x, gate.z - sim.z);
    sim.roll = .52; sim.pitch = -.05; sim.speed = 141;
    sim.throttle = .85; sim.fuel = 74; sim.time = 71;
    markFlown(sim, 3, 518);
    sim.combo = 2; sim.bestCombo = 2;
    sim.scoreParts = { base: 300, centre: 158, combo: 60, landing: 0, time: 0 };
    sim.lastRing = { points: 179, centred: .88, combo: 2, at: sim.time - .42 };
    spawnRingBurst(sim.fx, sim.rings[2], .88);
    ageParticles(sim, .2);
    sim.fx.flash = .3;
    seedTrail(sim);
    return { state: sim, view: 'chase', screen: 'play' };
  }

  const firstMission = MISSIONS[0];
  const sim = createFlight(firstMission, seed);

  if (scene === 'cockpit' || scene === 'play') {
    // From the seat, the fifth ring close enough to fill the
    // glass, combo at four and the last pass still glowing.
    const gate = sim.rings[4];
    sim.x = gate.x - 6; sim.z = gate.z - 92; sim.alt = gate.alt - 1;
    sim.heading = Math.atan2(gate.x - sim.x, gate.z - sim.z);
    sim.roll = .2; sim.pitch = .02; sim.speed = 134;
    sim.throttle = .8; sim.fuel = 55; sim.time = 98;
    markFlown(sim, 4, 701);
    sim.combo = 4; sim.bestCombo = 4;
    sim.scoreParts = { base: 400, centre: 201, combo: 100, landing: 0, time: 0 };
    sim.lastRing = { points: 184, centred: .81, combo: 4, at: sim.time - .4 };
    sim.fx.flash = .3;
    seedTrail(sim);
    return { state: sim, view: 'cockpit', screen: 'play' };
  }

  if (scene === 'landing' || scene === 'end') {
    // The touchdown flare on runway 36: nose up over the big
    // numerals, PAPI two white two red, checklist green and the
    // first tyre smoke blooming behind the wheels.
    for (const gate of sim.rings) gate.passed = true;
    sim.ringIndex = sim.rings.length;
    sim.score = 1412;
    sim.scoreParts = { base: 800, centre: 408, combo: 204, landing: 0, time: 0 };
    sim.bestCombo = 5;
    sim.x = WORLD.runway.x - 9; sim.z = WORLD.runway.z + 46;
    sim.alt = 4; sim.heading = .05; sim.roll = .03;
    sim.pitch = .06; sim.speed = 76; sim.throttle = .16;
    sim.fuel = 19; sim.time = 146; sim.climbRate = -1.4;
    spawnTouchdownSmoke(sim.fx, sim, false);
    ageParticles(sim, .45);
    sim.fx.shake = .05;
    seedTrail(sim, 1.1);
    return { state: sim, view: 'chase', screen: 'play' };
  }

  // Cover shot: banked hard, forty metres short of the third ring
  // with the gate filling the frame, vapour streaming off the
  // tips, combo popup fresh and the sun parked in the top corner.
  const gate = sim.rings[2];
  sim.x = gate.x - 9; sim.z = gate.z - 50; sim.alt = gate.alt + 1;
  sim.heading = Math.atan2(gate.x - sim.x, gate.z - sim.z);
  sim.roll = -.72; sim.pitch = -.1;
  sim.speed = 149; sim.throttle = .9; sim.fuel = 71;
  sim.time = 57.7;
  markFlown(sim, 2, 356);
  sim.combo = 3; sim.bestCombo = 3;
  sim.scoreParts = { base: 200, centre: 112, combo: 44, landing: 0, time: 0 };
  sim.lastRing = { points: 182, centred: .94, combo: 3, at: sim.time - .38 };
  sim.fx.flash = .34;
  seedTrail(sim);
  return { state: sim, view: 'chase', screen: 'play' };
}
