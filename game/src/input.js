// Hands on the controls: keyboard, mouse and wheel folded into
// the one control object the flight model understands.
//
// Held keys and mouse position produce the continuous axes
// (roll, pitch, throttle rate, boost); discrete presses — Enter,
// pause, cockpit, mute, help, mission picks — queue up as named
// actions for the main loop to consume once each.

import { clamp } from './random.js';

const KEY_ACTIONS = {
  Enter: 'enter',
  NumpadEnter: 'enter',
  Escape: 'escape',
  KeyP: 'pause',
  KeyC: 'cockpit',
  KeyM: 'mute',
  KeyH: 'help',
  Digit1: 'mission1',
  Digit2: 'mission2',
  Digit3: 'mission3',
};

export function createInput(canvas) {
  const held = new Set();
  const pressedQueue = [];
  let mouseX = 0.5;
  let mouseY = 0.5;
  let mouseActive = false;
  let wheelAccum = 0;

  window.addEventListener('keydown', (event) => {
    if (event.repeat) {
      if (KEY_ACTIONS[event.code] || event.code.startsWith('Arrow')) event.preventDefault();
      return;
    }
    held.add(event.code);
    const action = KEY_ACTIONS[event.code];
    if (action) pressedQueue.push(action);
    if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());

  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouseX = clamp((event.clientX - rect.left) / rect.width, 0, 1);
    mouseY = clamp((event.clientY - rect.top) / rect.height, 0, 1);
    mouseActive = true;
  });
  canvas.addEventListener('mouseleave', () => {
    mouseActive = false;
  });
  canvas.addEventListener('wheel', (event) => {
    wheelAccum += event.deltaY < 0 ? 0.55 : -0.55;
    event.preventDefault();
  }, { passive: false });
  canvas.addEventListener('mousedown', () => pressedQueue.push('enter'));

  const down = (...codes) => codes.some((c) => held.has(c));

  return {
    /** Continuous flight controls for this tick. */
    poll() {
      let roll = 0;
      let pitch = 0;
      if (down('ArrowLeft', 'KeyA')) roll -= 1;
      if (down('ArrowRight', 'KeyD')) roll += 1;
      if (down('ArrowUp', 'KeyW')) pitch += 1;
      if (down('ArrowDown', 'KeyS')) pitch -= 1;
      if (roll === 0 && pitch === 0 && mouseActive) {
        // Mouse steer: offset from the glass centre, with a dead zone.
        const dx = (mouseX - 0.5) * 2;
        const dy = (0.5 - mouseY) * 2;
        roll = Math.abs(dx) > 0.12 ? clamp(dx * 1.25, -1, 1) : 0;
        pitch = Math.abs(dy) > 0.12 ? clamp(dy * 1.25, -1, 1) : 0;
      }
      let throttleDelta = 0;
      if (down('KeyR')) throttleDelta += 0.6;
      if (down('KeyF')) throttleDelta -= 0.6;
      throttleDelta += wheelAccum;
      wheelAccum = 0;
      return {
        roll,
        pitch,
        throttleDelta: clamp(throttleDelta, -1.2, 1.2),
        boost: down('ShiftLeft', 'ShiftRight'),
      };
    },

    /** Drain the discrete actions pressed since the last call. */
    consumePressed() {
      return pressedQueue.splice(0, pressedQueue.length);
    },
  };
}
