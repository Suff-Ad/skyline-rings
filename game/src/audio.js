// Sound without files: a little WebAudio synth in the cockpit.
//
// The engine is two oscillators through a low-pass filter whose
// pitch and growl follow throttle and airspeed; events (ring,
// miss, touchdown, crash, stall) trigger short synthesized
// figures. The context is created lazily on the first user gesture
// and every call is guarded, so headless screenshot runs and
// muted browsers simply stay silent.

import { EVENT_CRASH, EVENT_FUEL_OUT, EVENT_LANDED, EVENT_RING, EVENT_RING_MISSED, EVENT_STALL } from './flight.js';

export function createAudio() {
  let ctx = null;
  let master = null;
  let engineOsc = null;
  let engineSub = null;
  let engineGain = null;
  let engineFilter = null;
  let muted = false;
  let stallBeepAt = 0;

  function ensure() {
    if (ctx) return true;
    try {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.55;
      master.connect(ctx.destination);

      engineFilter = ctx.createBiquadFilter();
      engineFilter.type = 'lowpass';
      engineFilter.frequency.value = 420;
      engineGain = ctx.createGain();
      engineGain.gain.value = 0;
      engineOsc = ctx.createOscillator();
      engineOsc.type = 'sawtooth';
      engineOsc.frequency.value = 70;
      engineSub = ctx.createOscillator();
      engineSub.type = 'triangle';
      engineSub.frequency.value = 35;
      const subGain = ctx.createGain();
      subGain.gain.value = 0.6;
      engineOsc.connect(engineFilter);
      engineSub.connect(subGain);
      subGain.connect(engineFilter);
      engineFilter.connect(engineGain);
      engineGain.connect(master);
      engineOsc.start();
      engineSub.start();
      return true;
    } catch {
      ctx = null;
      return false;
    }
  }

  function tone(freq, at, dur, type = 'sine', gain = 0.16, slideTo = null) {
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, at);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), at + dur);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(gain, at + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0008, at + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(at);
    osc.stop(at + dur + 0.05);
  }

  function noiseBurst(at, dur, gain = 0.3, cutoff = 900) {
    if (!ctx) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
    const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let seedBits = 22222;
    for (let i = 0; i < len; i += 1) {
      seedBits = (Math.imul(seedBits, 1103515245) + 12345) | 0;
      data[i] = (((seedBits >>> 9) & 0xffff) / 0x8000 - 1) * (1 - i / len);
    }
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = cutoff;
    const g = ctx.createGain();
    g.gain.value = gain;
    src.connect(filter);
    filter.connect(g);
    g.connect(master);
    src.start(at);
  }

  return {
    /** Call from a user gesture (Enter / click) to unlock audio. */
    unlock() {
      if (ensure() && ctx.state === 'suspended') ctx.resume().catch(() => {});
    },

    toggleMute() {
      muted = !muted;
      if (master) master.gain.value = muted ? 0 : 0.55;
      return muted;
    },

    get muted() {
      return muted;
    },

    /** Continuous engine note from the flight state. */
    update(sim, flying) {
      if (!ctx || !engineOsc) return;
      const t = ctx.currentTime;
      if (!flying || sim.engineOut || sim.outcome) {
        engineGain.gain.setTargetAtTime(sim.outcome === 'landed' ? 0.02 : 0, t, 0.2);
        return;
      }
      const freq = 52 + sim.throttle * 74 + sim.speed * 0.16;
      engineOsc.frequency.setTargetAtTime(freq, t, 0.08);
      engineSub.frequency.setTargetAtTime(freq / 2, t, 0.08);
      engineFilter.frequency.setTargetAtTime(300 + sim.throttle * 620, t, 0.1);
      engineGain.gain.setTargetAtTime(0.05 + sim.throttle * 0.075, t, 0.12);
      if (sim.stalled && t > stallBeepAt) {
        tone(880, t, 0.09, 'square', 0.05);
        stallBeepAt = t + 0.34;
      }
    },

    /** One-shot sounds for the stepFlight event bitmask. */
    handleEvents(events, sim) {
      if (!ctx || !events) return;
      const t = ctx.currentTime;
      if (events & EVENT_RING) {
        const lift = 1 + sim.combo * 0.06;
        tone(660 * lift, t, 0.16, 'sine', 0.17);
        tone(990 * lift, t + 0.07, 0.22, 'sine', 0.15);
        if (sim.combo >= 3) tone(1320 * lift, t + 0.14, 0.26, 'sine', 0.12);
      }
      if (events & EVENT_RING_MISSED) {
        tone(220, t, 0.24, 'triangle', 0.14, 150);
      }
      if (events & EVENT_STALL) {
        tone(880, t, 0.1, 'square', 0.06);
        tone(880, t + 0.16, 0.1, 'square', 0.06);
      }
      if (events & EVENT_FUEL_OUT) {
        tone(140, t, 0.5, 'sawtooth', 0.1, 55);
        noiseBurst(t, 0.3, 0.08, 500);
      }
      if (events & EVENT_LANDED) {
        noiseBurst(t, 0.22, 0.16, 700);
        tone(523, t + 0.05, 0.3, 'sine', 0.15);
        tone(659, t + 0.16, 0.3, 'sine', 0.15);
        tone(784, t + 0.27, 0.45, 'sine', 0.16);
      }
      if (events & EVENT_CRASH) {
        noiseBurst(t, 0.55, 0.4, 1100);
        tone(120, t, 0.6, 'sine', 0.3, 38);
        tone(90, t + 0.08, 0.7, 'triangle', 0.2, 30);
      }
    },
  };
}
