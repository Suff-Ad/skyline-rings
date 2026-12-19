// Skyline Rings — the conductor.
//
// One fixed-step loop drives everything: input is polled, the
// flight model advances in STEP-sized ticks, events become sound,
// and the renderer paints the result. Screens form a small state
// machine (title → briefing → flying → debrief, with pause and
// help as overlays). A ?shot= URL instead stages one frozen scene
// from shots.js and raises __shotReady for the screenshot harness;
// window.__skyline exposes a tiny probe handle for automated
// play checks.

import { MISSIONS, STEP } from './config.js';
import { createFlight, stepFlight } from './flight.js';
import { updateEffects } from './effects.js';
import { drawScene } from './render.js';
import { drawHud } from './hud.js';
import { drawBrief, drawDebrief, drawHelp, drawPause, drawTitle } from './screens.js';
import { createInput } from './input.js';
import { createAudio } from './audio.js';
import { stageShot } from './shots.js';

const canvas = document.getElementById('stage');
const ctx = canvas.getContext('2d');
const input = createInput(canvas);
const audio = createAudio();

const params = new URLSearchParams(window.location.search);
const seed = Number(params.get('seed')) || 11;
const shotName = params.get('shot');

let screen = 'title';
let returnScreen = 'title';
let selected = 0;
let view = 'chase';
let sim = null;
let outcomeTimer = 0;

/** The golden-hour backdrop that idles behind the title cards. */
function makeBackdrop() {
  const demo = createFlight(MISSIONS[2], seed);
  const gate = demo.rings[2];
  demo.heading = 0.18;
  demo.x = gate.x - Math.sin(demo.heading) * 240;
  demo.z = gate.z - Math.cos(demo.heading) * 240;
  demo.alt = gate.alt + 9;
  demo.roll = -0.42;
  demo.pitch = 0.03;
  demo.speed = 122;
  demo.throttle = 0.7;
  demo.fuel = 81;
  demo.time = 42;
  demo.rings[0].passed = true;
  demo.rings[1].passed = true;
  demo.ringIndex = 2;
  demo.score = 320;
  demo.combo = 1;
  demo.bestCombo = 1;
  demo.trail = [];
  const mps = demo.speed * 0.5144;
  for (let ago = 2.4; ago >= 0; ago -= 0.08) {
    demo.trail.push({
      x: demo.x - Math.sin(demo.heading) * mps * ago,
      z: demo.z - Math.cos(demo.heading) * mps * ago,
      alt: demo.alt - Math.sin(demo.pitch) * mps * ago * 0.9,
      t: demo.time - ago,
    });
  }
  return demo;
}

const backdrop = makeBackdrop();

function startSortie(missionIndex) {
  sim = createFlight(MISSIONS[missionIndex], seed);
  view = 'chase';
  outcomeTimer = 0;
  screen = 'play';
}

function handleActions(actions) {
  for (const action of actions) {
    audio.unlock();
    if (action === 'mute') {
      audio.toggleMute();
      continue;
    }
    if (screen === 'title') {
      if (action === 'mission1') selected = 0;
      else if (action === 'mission2') selected = 1;
      else if (action === 'mission3') selected = 2;
      else if (action === 'enter') screen = 'brief';
      else if (action === 'help') {
        returnScreen = 'title';
        screen = 'help';
      }
    } else if (screen === 'brief') {
      if (action === 'enter') startSortie(selected);
      else if (action === 'escape') screen = 'title';
    } else if (screen === 'play') {
      if (action === 'pause') screen = 'pause';
      else if (action === 'cockpit') view = view === 'chase' ? 'cockpit' : 'chase';
      else if (action === 'help') {
        returnScreen = 'play';
        screen = 'help';
      }
    } else if (screen === 'pause') {
      if (action === 'pause' || action === 'enter') screen = 'play';
      else if (action === 'escape') screen = 'title';
      else if (action === 'help') {
        returnScreen = 'pause';
        screen = 'help';
      }
    } else if (screen === 'debrief') {
      if (action === 'enter' || action === 'escape') screen = 'title';
    } else if (screen === 'help') {
      if (action === 'help' || action === 'escape' || action === 'enter') screen = returnScreen;
    }
  }
}

function tick() {
  handleActions(input.consumePressed());
  if (screen === 'title' || screen === 'brief') {
    backdrop.time += STEP;
    return;
  }
  if (screen !== 'play' || !sim) return;
  if (sim.outcome) {
    updateEffects(sim.fx, STEP);
    outcomeTimer += STEP;
    if (outcomeTimer > 1.15) screen = 'debrief';
    return;
  }
  const events = stepFlight(sim, input.poll(), STEP);
  audio.handleEvents(events, sim);
}

function draw() {
  if (screen === 'title') {
    drawScene(ctx, backdrop, 'title');
    drawTitle(ctx, selected);
  } else if (screen === 'brief') {
    drawScene(ctx, backdrop, 'title');
    drawBrief(ctx, MISSIONS[selected]);
  } else if (screen === 'help') {
    if (returnScreen === 'title') {
      drawScene(ctx, backdrop, 'title');
      drawTitle(ctx, selected);
    } else if (sim) {
      drawScene(ctx, sim, view);
      drawHud(ctx, sim, view);
    }
    drawHelp(ctx);
  } else if (sim) {
    drawScene(ctx, sim, view);
    if (screen === 'play' || screen === 'pause') drawHud(ctx, sim, view);
    if (screen === 'pause') drawPause(ctx);
    if (screen === 'debrief') drawDebrief(ctx, sim);
  }
}

// Probe handle for automated play checks and screenshot tooling.
window.__skyline = {
  start() {
    startSortie(selected);
  },
  stepOnce(ctl) {
    if (!sim) startSortie(selected);
    const events = stepFlight(sim, ctl, STEP);
    audio.handleEvents(events, sim);
  },
  get state() {
    return sim;
  },
  get screen() {
    return screen;
  },
};

if (shotName) {
  // Staged screenshot: freeze one genuine scene and signal readiness.
  const staged = stageShot(shotName, seed);
  sim = staged.state;
  view = staged.view;
  screen = staged.screen;
  const paintShot = () => {
    drawScene(ctx, sim, screen === 'title' ? 'title' : view);
    if (screen === 'title') drawTitle(ctx, 2);
    else drawHud(ctx, sim, view);
    window.__shotReady = true;
  };
  requestAnimationFrame(paintShot);
} else {
  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    const elapsed = Math.min(now - last, 120) / 1000;
    last = now;
    accumulator += elapsed;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      tick();
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 5) accumulator = 0;
    if (sim) audio.update(sim, screen === 'play');
    draw();
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
