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
  createFlight,
  nextRing,
  stepFlight,
  EVENT_CRASH,
  EVENT_LANDED,
  EVENT_RING,
  EVENT_RING_MISSED,
} from './flight.js';
import { drawHud } from './hud.js';
import { createInput } from './input.js';
import { drawScene } from './render.js';
import {
  drawCrash,
  drawHelp,
  drawLanded,
  drawPause,
  drawTitle,
} from './screens.js';
import { stageShot } from './shots.js';
import { clamp } from './random.js';

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const audio = createAudio();
const input = createInput(canvas);

const query = new URLSearchParams(window.location.search);
const seed = Number(query.get('seed')) || 7;
const shotName = query.get('shot');

// Screen flow: title | play | pause | help | over.
let screen = 'title';
let selectedMission = 1;
let view = 'chase';
let state = createFlight(MISSIONS[0], seed);
let overTimer = 0;
let demoSeed = seed;
const bestScores = readBestScores();

function readBestScores() {
  try {
    return JSON.parse(window.localStorage.getItem('skyline-rings-best') || '{}');
  } catch {
    return {};
  }
}

function rememberBestScore(missionId, score) {
  if (!bestScores[missionId] || score > bestScores[missionId]) {
    bestScores[missionId] = score;
    try {
      window.localStorage.setItem(
        'skyline-rings-best',
        JSON.stringify(bestScores),
      );
    } catch {
      // Storage may be unavailable (file://, privacy mode); best
      // scores are only a nicety.
    }
  }
}

/** Match the canvas to the window, capped at 2x for performance. */
function fitCanvas() {
  const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.round(window.innerWidth * pixelRatio);
  canvas.height = Math.round(window.innerHeight * pixelRatio);
}
window.addEventListener('resize', fitCanvas);
fitCanvas();

/** Launch a fresh sortie on the currently selected mission. */
function startSortie() {
  const mission =
    MISSIONS.find((candidate) => candidate.id === selectedMission) ||
    MISSIONS[0];
  state = createFlight(
    mission,
    seed + mission.id * 1000 + Math.floor(Math.random() * 0),
  );
  state.seed = seed;
  screen = 'play';
  overTimer = 0;
  statusLine.textContent = `Mission ${mission.id}, ${mission.name}. Fly through the gold ring.`;
}

/**
 * The title-screen autopilot: steer for the next ring (or the
 * runway), hold its altitude, keep a sensible speed. Enough to
 * show the valley off behind the mission cards.
 */
function autopilotControls(flight) {
  const gate = nextRing(flight);
  const targetX = gate ? gate.x : WORLD.runway.x;
  const targetZ = gate ? gate.z : WORLD.runway.z + 200;
  const targetAlt = gate ? gate.alt : 26;

  const wantedHeading = Math.atan2(targetX - flight.x, targetZ - flight.z);
  let headingError = wantedHeading - flight.heading;
  while (headingError > Math.PI) headingError -= Math.PI * 2;
  while (headingError < -Math.PI) headingError += Math.PI * 2;

  const roll = clamp(headingError * 1.5, -0.85, 0.85);
  const altitudeError = targetAlt - flight.alt;
  const pitch = clamp(altitudeError * 0.012, -0.4, 0.4);
  const wantedSpeed = gate ? 116 : 84;
  const throttleDelta = clamp((wantedSpeed - flight.speed) * 0.02, -0.5, 0.5);
  return { roll, pitch, throttleDelta, boost: false };
}

/** Turn flight events into sounds and the debrief transition. */
function reactToFlightEvents(events) {
  if (events & EVENT_RING) {
    audio.ringChime(state.lastRing ? state.lastRing.centred : 0.5);
  }
  if (events & EVENT_RING_MISSED) audio.click();
  if (events & EVENT_CRASH) audio.crashThud();
  if (events & EVENT_LANDED) audio.landingHorn();
  if (state.outcome && screen === 'play') {
    overTimer += STEP;
    if (overTimer > 1.1) {
      screen = 'over';
      if (state.outcome === 'landed') {
        rememberBestScore(state.mission.id, state.score);
      }
    }
  }
}

/** One-shot keys and clicks, handled per screen. */
function handleUiEvents() {
  for (const uiEvent of input.takeEvents()) {
    if (uiEvent.type === 'click') {
      audio.start();
      if (screen === 'title') {
        // The mission cards occupy the middle band: a click there
        // picks a mission, a click anywhere else launches.
        if (uiEvent.y > 0.34 && uiEvent.y < 0.54) {
          const cardIndex = clamp(Math.floor((uiEvent.x - 0.06) / 0.3), 0, 2);
          selectedMission = MISSIONS[cardIndex].id;
          audio.click();
        } else {
          startSortie();
        }
      } else if (screen === 'over') {
        startSortie();
      }
      continue;
    }

    const key = uiEvent.key;
    if (key === 'm') {
      audio.toggleMute();
      continue;
    }

    if (screen === 'title') {
      if (key === '1' || key === '2' || key === '3') {
        selectedMission = Number(key);
        audio.click();
      } else if (key === 'enter' || key === ' ') {
        audio.start();
        startSortie();
      } else if (key === 'h') {
        screen = 'help';
      }
    } else if (screen === 'play') {
      if (key === 'p' || key === 'escape') {
        screen = 'pause';
      } else if (key === 'c') {
        view = view === 'chase' ? 'cockpit' : 'chase';
        audio.click();
      } else if (key === 'h') {
        screen = 'help';
      }
    } else if (screen === 'pause') {
      if (key === 'p' || key === 'escape') screen = 'play';
      else if (key === 'r') startSortie();
      else if (key === 'q') screen = 'title';
    } else if (screen === 'help') {
      if (key === 'h' || key === 'escape') {
        screen =
          state && state.time > 0 && !state.outcome && screen !== 'title'
            ? 'play'
            : 'title';
      }
    } else if (screen === 'over') {
      if (key === 'enter' || key === ' ') startSortie();
      else if (key === 'q') screen = 'title';
    }
  }
}

/** Advance the world by one fixed step, according to the screen. */
function simulateStep() {
  handleUiEvents();
  if (screen === 'title') {
    const events = stepFlight(state, autopilotControls(state), STEP);
    if (state.outcome || events & EVENT_LANDED) {
      demoSeed += 1;
      state = createFlight(MISSIONS[0], demoSeed);
    }
  } else if (screen === 'play') {
    reactToFlightEvents(stepFlight(state, input.controls(), STEP));
  }
  audio.update(state, screen === 'play');
}

/**
 * Draw the frame: the scene under camera shake, the ring flash
 * over it, then steady instruments and whichever overlay is up.
 */
function renderFrame() {
  const shake = shakeOffset(state);
  ctx.save();
  ctx.translate(shake.x, shake.y);
  drawScene(ctx, state, view);
  ctx.restore();

  if (state.fx && state.fx.flash > 0) {
    ctx.fillStyle = `rgba(${state.fx.flashColour},${state.fx.flash * 0.16})`;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  if (screen === 'play' || screen === 'pause' || screen === 'over') {
    drawHud(ctx, state, view);
  }
  if (screen === 'title') {
    drawTitle(ctx, selectedMission, bestScores, state.time);
  } else if (screen === 'pause') {
    drawPause(ctx);
  } else if (screen === 'help') {
    drawHelp(ctx);
  } else if (screen === 'over') {
    if (state.outcome === 'landed') {
      drawLanded(ctx, state, bestScores[state.mission.id]);
    } else {
      drawCrash(ctx, state);
    }
  }
}

// Screenshot mode: stage one frozen frame and stop. The capture
// tool waits for __shotReady; there is no audio and no loop, so
// the frame is identical every time.
if (shotName) {
  const staged = stageShot(shotName, seed);
  state = staged.state;
  view = staged.view;
  screen = staged.screen;
  renderFrame();
  window.__shotReady = true;
} else {
  let accumulator = 0;
  let lastTimestamp = performance.now();
  const frame = (now) => {
    accumulator += Math.min(0.25, (now - lastTimestamp) / 1000);
    lastTimestamp = now;
    while (accumulator >= STEP) {
      simulateStep();
      accumulator -= STEP;
    }
    renderFrame();
    window.requestAnimationFrame(frame);
  };
  window.requestAnimationFrame(frame);
}

// A small handle for automated play-testing: read the state, start
// a sortie, or step the simulation by hand.
window.__skyline = {
  get state() {
    return state;
  },
  get screen() {
    return screen;
  },
  start: startSortie,
  stepOnce(controls) {
    return stepFlight(
      state,
      controls || { roll: 0, pitch: 0, throttleDelta: 0, boost: false },
      STEP,
    );
  },
};
