// Staged scenes for the entry screenshots.
//
// A URL like ?shot=cover|cockpit|lowpass|title builds a genuine
// flight state — identical course layout and physics values to
// real play — then freezes it for the camera. The aliases
// start/play/end map to title/cockpit/lowpass. Each scene catches
// the game at a telling moment: banked onto a ring with the combo
// warm, the next gate filling the windscreen, a PAPI-lit final
// approach, and the golden-hour title backdrop.

import { MISSIONS, WORLD } from './config.js';
import { createFlight } from './flight.js';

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

/**
 * Assemble the requested scene; resolves to { state, view, screen }
 * for the main loop to draw once and hold. Unknown names fall back
 * to the cover scene.
 */
export function stageShot(scene, seed) {
  if (scene === 'title' || scene === 'start') {
    // Mission 3's golden-hour sky behind the mission cards, banked
    // toward the third ring with the sun low in the east-north-east.
    const sim = createFlight(MISSIONS[2], seed);
    sim.heading = -.07; sim.x = 21; sim.z = 1921;
    sim.alt = 1e2; sim.roll = -.44; sim.pitch = .03;
    sim.speed = 124; sim.throttle = .7; sim.fuel = 81;
    sim.time = 42;
    markFlown(sim, 2, 320);
    sim.combo = 1; sim.bestCombo = 1;
    seedTrail(sim);
    return { state: sim, view: 'chase', screen: 'title' };
  }

  const firstMission = MISSIONS[0];
  const sim = createFlight(firstMission, seed);

  if (scene === 'cockpit' || scene === 'play') {
    // From the seat, just before the fifth ring fills the glass.
    // Combo at three, the last pass still glowing on the panel.
    const gate = sim.rings[4];
    sim.x = gate.x - 8; sim.z = gate.z - 88; sim.alt = gate.alt - 3;
    sim.heading = Math.atan2(gate.x - sim.x, gate.z - sim.z);
    sim.roll = .24; sim.pitch = .02; sim.speed = 131;
    sim.throttle = .78; sim.fuel = 58; sim.time = 97;
    markFlown(sim, 4, 682);
    sim.combo = 3; sim.bestCombo = 3;
    sim.scoreParts = { base: 400, centre: 190, combo: 92, landing: 0, time: 0 };
    sim.lastRing = { points: 178, centred: .7, combo: 3, at: sim.time - .55 };
    sim.fx.flash = .25;
    seedTrail(sim);
    return { state: sim, view: 'cockpit', screen: 'play' };
  }

  if (scene === 'lowpass' || scene === 'end') {
    // Riding the PAPI slope to landing: two red, two white,
    // checklist green, hangar and windsock beside the strip.
    for (const gate of sim.rings) gate.passed = true;
    sim.ringIndex = sim.rings.length;
    sim.score = 1386;
    sim.scoreParts = { base: 800, centre: 392, combo: 194, landing: 0, time: 0 };
    sim.bestCombo = 4;
    sim.x = WORLD.runway.x + 8; sim.z = WORLD.runway.z - 170;
    sim.alt = 12.5; sim.heading = -.03; sim.roll = .05;
    sim.pitch = -.06; sim.speed = 82; sim.throttle = .32;
    sim.fuel = 21; sim.time = 141; sim.climbRate = -2.3;
    seedTrail(sim);
    return { state: sim, view: 'chase', screen: 'play' };
  }

  // Cover shot: rolled hard onto the third ring at speed, vapour
  // streaming off the tips, combo warm, traffic crossing the valley
  // and the sun parked in the top corner of the frame.
  const gate = sim.rings[2];
  sim.heading = .32;
  sim.x = gate.x - Math.sin(sim.heading) * 190;
  sim.z = gate.z - Math.cos(sim.heading) * 190;
  sim.alt = gate.alt + 6; sim.roll = -.8; sim.pitch = -.05;
  sim.speed = 147; sim.throttle = .88; sim.fuel = 74;
  sim.time = 57.7;
  markFlown(sim, 2, 339);
  sim.combo = 2; sim.bestCombo = 2;
  sim.scoreParts = { base: 200, centre: 103, combo: 36, landing: 0, time: 0 };
  sim.lastRing = { points: 179, centred: .92, combo: 2, at: sim.time - .5 };
  sim.fx.flash = .3;
  seedTrail(sim);
  return { state: sim, view: 'chase', screen: 'play' };
}
