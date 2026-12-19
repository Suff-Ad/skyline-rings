// All sound in Skyline Rings is synthesised live with WebAudio.
//
// A propeller hum tracks throttle and airspeed, a two-note chime
// marks a threaded ring, a low thud covers the ground arriving all
// at once, a little fanfare celebrates a greaser landing, and soft
// clicks tick through the menus. Nothing exists until the first
// user gesture creates the context, and M mutes the lot.

/**
 * Build the audio engine. `start()` must run inside a user
 * gesture, as browsers require.
 */
export function createAudio() {
  let ctx = null;
  let engineOsc = null;
  let engineGain = null;
  let muted = false;

  function start() {
    if (ctx) {
      if (ctx.state === 'suspended') ctx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    ctx = new Ctor();

    // Engine voice: a low sawtooth with a softer triangle an
    // octave beneath it, both through one lowpass filter.
    engineOsc = ctx.createOscillator();
    engineOsc.type = 'sawtooth';
    engineOsc.frequency.value = 55;

    const subOsc = ctx.createOscillator();
    subOsc.type = 'triangle';
    subOsc.frequency.value = 28;

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.value = 420;

    engineGain = ctx.createGain();
    engineGain.gain.value = 0;

    engineOsc.connect(lowpass);
    subOsc.connect(lowpass);
    lowpass.connect(engineGain);
    engineGain.connect(ctx.destination);
    engineOsc.start();
    subOsc.start();
  }

  /** Follow the flight: pitch and loudness track power and speed. */
  function update(sim, airborne) {
    if (!ctx || !engineOsc) return;
    const now = ctx.currentTime;
    let gainTarget;
    if (muted || !airborne) gainTarget = 0;
    else if (sim.engineOut) gainTarget = .008;
    else gainTarget = .028 + sim.throttle * .05;
    engineGain.gain.setTargetAtTime(gainTarget, now, .12);
    const freqTarget = sim.engineOut
      ? 24
      : 42 + sim.throttle * 46 + sim.speed * .12;
    engineOsc.frequency.setTargetAtTime(freqTarget, now, .1);
  }

  // One short enveloped tone — the brick every jingle is built from.
  function tone({ wave, hz, startAt, peak, attack, decay, dur }) {
    const osc = ctx.createOscillator();
    osc.type = wave;
    osc.frequency.value = hz;
    const env = ctx.createGain();
    env.gain.setValueAtTime(1e-4, startAt);
    env.gain.exponentialRampToValueAtTime(peak, startAt + attack);
    env.gain.exponentialRampToValueAtTime(1e-4, startAt + decay);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(startAt);
    osc.stop(startAt + dur);
  }

  /** Two rising notes for a ring; brighter when it was centred. */
  function ringChime(centred) {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const notes = centred > .72 ? [880, 1318] : [740, 988];
    for (let i = 0; i < notes.length; i++) {
      tone({
        wave: 'sine', hz: notes[i],
        startAt: now + i * .09, peak: .16,
        attack: .02, decay: .42, dur: .45,
      });
    }
  }

  /** The ground, arriving all at once. */
  function crashThud() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(120, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + .5);
    const env = ctx.createGain();
    env.gain.setValueAtTime(.3, now);
    env.gain.exponentialRampToValueAtTime(1e-4, now + .55);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + .6);
  }

  /** A soft mechanical tick for menus and switches. */
  function click() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = 620;
    const env = ctx.createGain();
    env.gain.setValueAtTime(.05, now);
    env.gain.exponentialRampToValueAtTime(1e-4, now + .07);
    osc.connect(env);
    env.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + .08);
  }

  /** Three rising notes to celebrate a greaser. */
  function landingHorn() {
    if (!ctx || muted) return;
    const now = ctx.currentTime;
    const notes = [523, 659, 784];
    for (let i = 0; i < notes.length; i++) {
      tone({
        wave: 'triangle', hz: notes[i],
        startAt: now + i * .11, peak: .12,
        attack: .03, decay: .5, dur: .55,
      });
    }
  }

  function toggleMute() {
    muted = !muted;
    return muted;
  }

  return { start, update, ringChime, crashThud, click, landingHorn, toggleMute };
}
