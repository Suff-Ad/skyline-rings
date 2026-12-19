// Pilot input, collected in a single module.
//
// Keyboard and mouse both drive the four channels the flight model
// consumes: roll, pitch, throttle change and boost. Pointer
// steering engages only while the mouse is actually moving and no
// steering key is down, so the two schemes never fight. One-shot
// actions (pause, view switches, mission picks) queue up as events
// for the main loop to drain.

import { clamp } from './random.js';

/**
 * Attach the input tracker to the game canvas.
 * Resolves to { controls, takeEvents }.
 */
export function createInput(canvasEl) {
  const heldKeys = new Set();
  const pending = [];
  let ptrX = .5;
  let ptrY = .5;
  let ptrSeenAt = -10;
  let wheelPool = 0;

  const blockedKeys = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '];

  window.addEventListener('keydown', (ev) => {
    const keyName = ev.key.toLowerCase();
    if (blockedKeys.includes(keyName)) ev.preventDefault();
    if (!ev.repeat) pending.push({ type: 'key', key: keyName });
    heldKeys.add(keyName);
  });
  window.addEventListener('keyup', (ev) => {
    heldKeys.delete(ev.key.toLowerCase());
  });
  window.addEventListener('blur', () => heldKeys.clear());

  canvasEl.addEventListener('pointermove', (ev) => {
    ptrX = ev.clientX / window.innerWidth;
    ptrY = ev.clientY / window.innerHeight;
    ptrSeenAt = performance.now() / 1e3;
  });
  canvasEl.addEventListener('pointerdown', (ev) => {
    pending.push({
      type: 'click',
      x: ev.clientX / window.innerWidth,
      y: ev.clientY / window.innerHeight,
    });
  });
  canvasEl.addEventListener(
    'wheel',
    (ev) => {
      ev.preventDefault();
      wheelPool += -Math.sign(ev.deltaY) * 9e-2;
    },
    { passive: false },
  );

  const isHeld = (...keyNames) => keyNames.some((k) => heldKeys.has(k));

  /** Control channel snapshot for one simulation step. */
  function controls() {
    let rollCmd = 0;
    let pitchCmd = 0;
    if (isHeld('arrowleft', 'a')) rollCmd -= 1;
    if (isHeld('arrowright', 'd')) rollCmd += 1;
    if (isHeld('arrowup', 'w')) pitchCmd += 1;
    if (isHeld('arrowdown', 's')) pitchCmd -= 1;

    // Mouse steering: offset from screen centre maps to bank and
    // climb, with a small dead zone in the middle. Active only
    // while the pointer moved recently and keys are not steering.
    const ptrRecent = performance.now() / 1e3 - ptrSeenAt < 2.5;
    if (ptrRecent && rollCmd === 0 && pitchCmd === 0) {
      const dx = (ptrX - .5) * 2;
      const dy = (.5 - ptrY) * 2;
      rollCmd = Math.abs(dx) > .12 ? clamp(dx * 1.6, -1, 1) : 0;
      pitchCmd = Math.abs(dy) > .12 ? clamp(dy * 1.4, -1, 1) : 0;
    }

    let throttleDelta = 0;
    if (isHeld('r')) throttleDelta += .55;
    if (isHeld('f')) throttleDelta -= .55;
    throttleDelta += wheelPool * 8;
    wheelPool = 0;

    return {
      roll: rollCmd,
      pitch: pitchCmd,
      throttleDelta,
      boost: isHeld('shift'),
    };
  }

  /** Drain the one-shot event queue. */
  function takeEvents() {
    const out = pending.slice();
    pending.length = 0;
    return out;
  }

  return { controls, takeEvents };
}
