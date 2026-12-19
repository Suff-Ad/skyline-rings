// Everything the pilot touches, gathered into one place.
//
// Keyboard and mouse both feed the same four channels the flight
// model reads: roll, pitch, throttle change and boost. Mouse
// steering only takes over while the pointer is actually moving and
// no steering key is held, so the two styles never fight each
// other. One-shot actions — pause, view changes, mission picks —
// are queued as events for the main loop to consume.

import { clamp } from './random.js';

/**
 * Bind the input tracker to the game canvas.
 * Returns { controls, takeEvents }.
 */
export function createInput(surface) {
  const pressed = new Set();
  const queued = [];
  let pointerX = 0.5;
  let pointerY = 0.5;
  let pointerMovedAt = -10;
  let wheelAccum = 0;

  const swallowKeys = ['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '];

  window.addEventListener('keydown', (evt) => {
    const name = evt.key.toLowerCase();
    if (swallowKeys.includes(name)) evt.preventDefault();
    if (!evt.repeat) queued.push({ type: 'key', key: name });
    pressed.add(name);
  });
  window.addEventListener('keyup', (evt) => {
    pressed.delete(evt.key.toLowerCase());
  });
  window.addEventListener('blur', () => pressed.clear());

  surface.addEventListener('pointermove', (evt) => {
    pointerX = evt.clientX / window.innerWidth;
    pointerY = evt.clientY / window.innerHeight;
    pointerMovedAt = performance.now() / 1000;
  });
  surface.addEventListener('pointerdown', (evt) => {
    queued.push({
      type: 'click',
      x: evt.clientX / window.innerWidth,
      y: evt.clientY / window.innerHeight,
    });
  });
  surface.addEventListener(
    'wheel',
    (evt) => {
      evt.preventDefault();
      wheelAccum += -Math.sign(evt.deltaY) * 0.09;
    },
    { passive: false },
  );

  const anyHeld = (...names) => names.some((name) => pressed.has(name));

  /** Snapshot of the control channels for a single simulation step. */
  function controls() {
    let rollInput = 0;
    let pitchInput = 0;
    if (anyHeld('arrowleft', 'a')) rollInput -= 1;
    if (anyHeld('arrowright', 'd')) rollInput += 1;
    if (anyHeld('arrowup', 'w')) pitchInput += 1;
    if (anyHeld('arrowdown', 's')) pitchInput -= 1;

    // Pointer steering: distance from screen centre becomes bank and
    // climb, with a small dead zone around the middle. It only
    // applies while the pointer moved recently and the keyboard is
    // not steering.
    const pointerFresh = performance.now() / 1000 - pointerMovedAt < 2.5;
    if (pointerFresh && rollInput === 0 && pitchInput === 0) {
      const offsetX = (pointerX - 0.5) * 2;
      const offsetY = (0.5 - pointerY) * 2;
      rollInput = Math.abs(offsetX) > 0.12 ? clamp(offsetX * 1.6, -1, 1) : 0;
      pitchInput = Math.abs(offsetY) > 0.12 ? clamp(offsetY * 1.4, -1, 1) : 0;
    }

    let throttleDelta = 0;
    if (anyHeld('r')) throttleDelta += 0.55;
    if (anyHeld('f')) throttleDelta -= 0.55;
    throttleDelta += wheelAccum * 8;
    wheelAccum = 0;

    return {
      roll: rollInput,
      pitch: pitchInput,
      throttleDelta,
      boost: anyHeld('shift'),
    };
  }

  /** Hand over the queued one-shot events and clear the queue. */
  function takeEvents() {
    const batch = queued.slice();
    queued.length = 0;
    return batch;
  }

  return { controls, takeEvents };
}
