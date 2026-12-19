// Frozen scenes for the entry screenshots.
//
// A URL like ?shot=cover|cockpit|lowpass|title stages a genuine
// flight state — the same course layout and the same physics values
// real play produces — then holds it still for the camera. The
// aliases start/play/end map onto title/cockpit/lowpass. Each scene
// shows the game at a representative moment: banking onto a ring
// with the combo warm, the next gate filling the windscreen, a
// PAPI-lit final approach, and the golden-hour title backdrop.

import { MISSIONS, WORLD } from './config.js';
import { createFlight } from './flight.js';

/** Rebuild the vapour trail behind the plane along its heading. */
function seedTrail(flight, spanSeconds = 2.4) {
  flight.trail = [];
  const metresPerSecond = flight.speed * 0.5144;
  for (let back = spanSeconds; back >= 0; back -= 0.08) {
    flight.trail.push({
      x: flight.x - Math.sin(flight.heading) * metresPerSecond * back,
      z: flight.z - Math.cos(flight.heading) * metresPerSecond * back,
      alt: flight.alt - Math.sin(flight.pitch) * metresPerSecond * back * 0.9,
      t: flight.time - back,
    });
  }
}

/** Mark the opening rings as flown, the way a mid-sortie state looks. */
function markFlown(flight, flownCount, totalScore) {
  flight.rings.forEach((gate, idx) => {
    if (idx < flownCount) gate.passed = true;
  });
  flight.ringIndex = flownCount;
  flight.score = totalScore;
}

/**
 * Build the requested scene. Returns { state, view, screen } for the
 * main loop to draw once and freeze. Anything unrecognised falls
 * back to the cover scene.
 */
export function stageShot(sceneName, seedValue) {
  if (sceneName === 'title' || sceneName === 'start') {
    // Mission 3's golden-hour sky behind the mission cards, banked
    // toward the third ring with the sun low in the east-north-east.
    const flight = createFlight(MISSIONS[2], seedValue);
    flight.heading = -0.07;
    flight.x = 21;
    flight.z = 1921;
    flight.alt = 100;
    flight.roll = -0.44;
    flight.pitch = 0.03;
    flight.speed = 124;
    flight.throttle = 0.7;
    flight.fuel = 81;
    flight.time = 42;
    markFlown(flight, 2, 320);
    flight.combo = 1;
    flight.bestCombo = 1;
    seedTrail(flight);
    return { state: flight, view: 'chase', screen: 'title' };
  }

  const openingMission = MISSIONS[0];
  const flight = createFlight(openingMission, seedValue);

  if (sceneName === 'cockpit' || sceneName === 'play') {
    // From the seat, moments before the fifth ring fills the glass.
    // Combo at three, the last pass still glowing on the panel.
    const gate = flight.rings[4];
    flight.x = gate.x - 8;
    flight.z = gate.z - 88;
    flight.alt = gate.alt - 3;
    flight.heading = Math.atan2(gate.x - flight.x, gate.z - flight.z);
    flight.roll = 0.24;
    flight.pitch = 0.02;
    flight.speed = 131;
    flight.throttle = 0.78;
    flight.fuel = 58;
    flight.time = 97;
    markFlown(flight, 4, 682);
    flight.combo = 3;
    flight.bestCombo = 3;
    flight.scoreParts = { base: 400, centre: 190, combo: 92, landing: 0, time: 0 };
    flight.lastRing = { points: 178, centred: 0.7, combo: 3, at: flight.time - 0.55 };
    flight.fx.flash = 0.25;
    seedTrail(flight);
    return { state: flight, view: 'cockpit', screen: 'play' };
  }

  if (sceneName === 'lowpass' || sceneName === 'end') {
    // On the PAPI slope for landing: two red, two white, checklist
    // green, hangar and windsock beside the strip.
    flight.rings.forEach((gate) => {
      gate.passed = true;
    });
    flight.ringIndex = flight.rings.length;
    flight.score = 1386;
    flight.scoreParts = { base: 800, centre: 392, combo: 194, landing: 0, time: 0 };
    flight.bestCombo = 4;
    flight.x = WORLD.runway.x + 8;
    flight.z = WORLD.runway.z - 170;
    flight.alt = 12.5;
    flight.heading = -0.03;
    flight.roll = 0.05;
    flight.pitch = -0.06;
    flight.speed = 82;
    flight.throttle = 0.32;
    flight.fuel = 21;
    flight.time = 141;
    flight.climbRate = -2.3;
    seedTrail(flight);
    return { state: flight, view: 'chase', screen: 'play' };
  }

  // Cover shot: rolled hard onto the third ring at speed, vapour
  // streaming off the tips, combo warm, traffic crossing the valley
  // and the sun sitting in the top corner of the frame.
  const gate = flight.rings[2];
  flight.heading = 0.32;
  flight.x = gate.x - Math.sin(flight.heading) * 190;
  flight.z = gate.z - Math.cos(flight.heading) * 190;
  flight.alt = gate.alt + 6;
  flight.roll = -0.8;
  flight.pitch = -0.05;
  flight.speed = 147;
  flight.throttle = 0.88;
  flight.fuel = 74;
  flight.time = 57.7;
  markFlown(flight, 2, 339);
  flight.combo = 2;
  flight.bestCombo = 2;
  flight.scoreParts = { base: 200, centre: 103, combo: 36, landing: 0, time: 0 };
  flight.lastRing = { points: 179, centred: 0.92, combo: 2, at: flight.time - 0.5 };
  flight.fx.flash = 0.3;
  seedTrail(flight);
  return { state: flight, view: 'chase', screen: 'play' };
}
