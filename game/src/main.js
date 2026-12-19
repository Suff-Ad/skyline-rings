// Skyline Rings — entry point.
//
// This module owns the canvas, the screen state machine (title,
// flying, paused, help, debrief) and the fixed-step loop. Behind
// the title the valley flies itself on autopilot so the mission
// cards sit over a living scene; a ?shot= URL instead stages one
// frozen frame for the entry screenshots.

import { MISSIONS, STEP, WORLD } from './config.js';
import { createAudio } from './audio.js';
import { shakeOffset } from './effects.js';
import {
  createFlight, nextRing, stepFlight,
  EVENT_CRASH, EVENT_LANDED, EVENT_RING, EVENT_RING_MISSED,
} from './flight.js';
import { drawHud } from './hud.js';
import { createInput } from './input.js';
import { drawScene } from './render.js';
import {
  drawCrash, drawHelp, drawLanded, drawPause, drawTitle,
} from './screens.js';
import { stageShot } from './shots.js';
import { clamp } from './random.js';

const canvasEl = document.getElementById('game');
const g2d = canvasEl.getContext('2d');
const statusEl = document.getElementById('status');
const sfx = createAudio();
const pilotInput = createInput(canvasEl);

const params = new URLSearchParams(window.location.search);
const baseSeed = Number(params.get('seed')) || 7;
const shotParam = params.get('shot');

// Screen flow: title | play | pause | help | over.
let mode = 'title';
let pickedMission = 1;
let cameraView = 'chase';
let sim = createFlight(MISSIONS[0], baseSeed);
let overClock = 0;
let demoSeed = baseSeed;
const bestByMission = loadBestScores();

function loadBestScores() {
  try {
    return JSON.parse(window.localStorage.getItem('skyline-rings-best') || '{}');
  } catch {
    return {};
  }
}

function storeBestScore(missionId, score) {
  if (!bestByMission[missionId] || score > bestByMission[missionId]) {
    bestByMission[missionId] = score;
    try {
      window.localStorage.setItem('skyline-rings-best', JSON.stringify(bestByMission));
    } catch {
      // Storage may be unavailable (file://, privacy mode); best
      // scores are only a nicety.
    }
  }
}

/** Match the canvas to the window, capped at 2x for performance. */
function sizeCanvas() {
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  canvasEl.width = Math.round(window.innerWidth * ratio);
  canvasEl.height = Math.round(window.innerHeight * ratio);
}
window.addEventListener('resize', sizeCanvas);
sizeCanvas();

/** Launch a fresh sortie on the currently selected mission. */
function launchSortie() {
  const mission =
    MISSIONS.find((m) => m.id === pickedMission) || MISSIONS[0];
  sim = createFlight(mission, baseSeed + mission.id * 1000 + Math.floor(Math.random() * 0));
  sim.seed = baseSeed;
  mode = 'play';
  overClock = 0;
  statusEl.textContent = `Mission ${mission.id}, ${mission.name}. Fly through the gold ring.`;
}

/**
 * The title-screen autopilot: steer for the next ring (or the
 * runway), hold its altitude, keep a sensible speed. Enough to
 * show the valley off behind the mission cards.
 */
function autopilot(f) {
  const ring = nextRing(f);
  const targetX = ring ? ring.x : WORLD.runway.x;
  const targetZ = ring ? ring.z : WORLD.runway.z + 200;
  const targetAlt = ring ? ring.alt : 26;

  const headingWanted = Math.atan2(targetX - f.x, targetZ - f.z);
  let headingErr = headingWanted - f.heading;
  while (headingErr > Math.PI) headingErr -= Math.PI * 2;
  while (headingErr < -Math.PI) headingErr += Math.PI * 2;

  const roll = clamp(headingErr * 1.5, -.85, .85);
  const altErr = targetAlt - f.alt;
  const pitch = clamp(altErr * .012, -.4, .4);
  const speedWanted = ring ? 116 : 84;
  const throttleDelta = clamp((speedWanted - f.speed) * .02, -.5, .5);
  return { roll, pitch, throttleDelta, boost: false };
}

/** Turn flight events into sounds and the debrief transition. */
function reactToEvents(events) {
  if (events & EVENT_RING) {
    sfx.ringChime(sim.lastRing ? sim.lastRing.centred : .5);
  }
  if (events & EVENT_RING_MISSED) sfx.click();
  if (events & EVENT_CRASH) sfx.crashThud();
  if (events & EVENT_LANDED) sfx.landingHorn();
  if (sim.outcome && mode === 'play') {
    overClock += STEP;
    if (overClock > 1.1) {
      mode = 'over';
      if (sim.outcome === 'landed') storeBestScore(sim.mission.id, sim.score);
    }
  }
}

/** One-shot keys and clicks, handled per screen. */
function handleUi() {
  for (const ev of pilotInput.takeEvents()) {
    if (ev.type === 'click') {
      sfx.start();
      if (mode === 'title') {
        // The mission cards occupy the middle band: a click there
        // picks a mission, a click anywhere else launches.
        if (ev.y > .34 && ev.y < .54) {
          const cardIdx = clamp(Math.floor((ev.x - .06) / .3), 0, 2);
          pickedMission = MISSIONS[cardIdx].id;
          sfx.click();
        } else {
          launchSortie();
        }
      } else if (mode === 'over') {
        launchSortie();
      }
      continue;
    }

    const key = ev.key;
    if (key === 'm') {
      sfx.toggleMute();
      continue;
    }

    if (mode === 'title') {
      if (key === '1' || key === '2' || key === '3') {
        pickedMission = Number(key);
        sfx.click();
      } else if (key === 'enter' || key === ' ') {
        sfx.start();
        launchSortie();
      } else if (key === 'h') {
        mode = 'help';
      }
    } else if (mode === 'play') {
      if (key === 'p' || key === 'escape') {
        mode = 'pause';
      } else if (key === 'c') {
        cameraView = cameraView === 'chase' ? 'cockpit' : 'chase';
        sfx.click();
      } else if (key === 'h') {
        mode = 'help';
      }
    } else if (mode === 'pause') {
      if (key === 'p' || key === 'escape') mode = 'play';
      else if (key === 'r') launchSortie();
      else if (key === 'q') mode = 'title';
    } else if (mode === 'help') {
      if (key === 'h' || key === 'escape') {
        mode =
          sim && sim.time > 0 && !sim.outcome && mode !== 'title' ? 'play' : 'title';
      }
    } else if (mode === 'over') {
      if (key === 'enter' || key === ' ') launchSortie();
      else if (key === 'q') mode = 'title';
    }
  }
}

/** Advance the world by one fixed step, according to the screen. */
function stepWorld() {
  handleUi();
  if (mode === 'title') {
    const events = stepFlight(sim, autopilot(sim), STEP);
    if (sim.outcome || events & EVENT_LANDED) {
      demoSeed += 1;
      sim = createFlight(MISSIONS[0], demoSeed);
    }
  } else if (mode === 'play') {
    reactToEvents(stepFlight(sim, pilotInput.controls(), STEP));
  }
  sfx.update(sim, mode === 'play');
}

/**
 * Draw the frame: the scene under camera shake, the ring flash
 * over it, then steady instruments and whichever overlay is up.
 */
function drawFrame() {
  const shake = shakeOffset(sim);
  g2d.save();
  g2d.translate(shake.x, shake.y);
  drawScene(g2d, sim, cameraView);
  g2d.restore();

  if (sim.fx && sim.fx.flash > 0) {
    g2d.fillStyle = `rgba(${sim.fx.flashColour},${sim.fx.flash * .16})`;
    g2d.fillRect(0, 0, canvasEl.width, canvasEl.height);
  }

  if (mode === 'play' || mode === 'pause' || mode === 'over') {
    drawHud(g2d, sim, cameraView);
  }
  if (mode === 'title') {
    drawTitle(g2d, pickedMission, bestByMission, sim.time);
  } else if (mode === 'pause') {
    drawPause(g2d);
  } else if (mode === 'help') {
    drawHelp(g2d);
  } else if (mode === 'over') {
    if (sim.outcome === 'landed') drawLanded(g2d, sim, bestByMission[sim.mission.id]);
    else drawCrash(g2d, sim);
  }
}

// Screenshot mode: stage one frozen frame and stop. The capture
// tool waits for __shotReady; there is no audio and no loop, so
// the frame is identical every time.
if (shotParam) {
  const staged = stageShot(shotParam, baseSeed);
  sim = staged.state;
  cameraView = staged.view;
  mode = staged.screen;
  drawFrame();
  window.__shotReady = true;
} else {
  let accumulator = 0;
  let lastStamp = performance.now();
  const frame = (now) => {
    accumulator += Math.min(.25, (now - lastStamp) / 1e3);
    lastStamp = now;
    while (accumulator >= STEP) {
      stepWorld();
      accumulator -= STEP;
    }
    drawFrame();
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

// A small handle for automated play-testing: read the state, start
// a sortie, or step the simulation by hand.
window.__skyline = {
  get state() {
    return sim;
  },
  get screen() {
    return mode;
  },
  start: launchSortie,
  stepOnce(controls) {
    return stepFlight(
      sim,
      controls || { roll: 0, pitch: 0, throttleDelta: 0, boost: false },
      STEP,
    );
  },
};
