// Every sound in Skyline Rings is synthesised live with WebAudio.
//
// There is a propeller hum that tracks throttle and airspeed, a
// two-note chime when a ring is threaded, a low thud for the ground
// arriving all at once, a little fanfare for a greaser landing, and
// soft clicks for the menus. Nothing exists until the first user
// gesture creates the context, and M mutes the lot.

/**
 * Build the audio engine. `start()` has to run inside a user
 * gesture, as browsers require.
 */
export function createAudio() {
  let audioCtx = null;
  let propOsc = null;
  let propGain = null;
  let silenced = false;

  function start() {
    if (audioCtx) {
      if (audioCtx.state === 'suspended') audioCtx.resume();
      return;
    }
    const Ctor = window.AudioContext || window.webkitAudioContext;
    if (!Ctor) return;
    audioCtx = new Ctor();

    // The engine voice: a low sawtooth with a softer triangle an
    // octave under it, both pushed through one lowpass filter.
    propOsc = audioCtx.createOscillator();
    propOsc.type = 'sawtooth';
    propOsc.frequency.value = 55;

    const under = audioCtx.createOscillator();
    under.type = 'triangle';
    under.frequency.value = 28;

    const smoothing = audioCtx.createBiquadFilter();
    smoothing.type = 'lowpass';
    smoothing.frequency.value = 420;

    propGain = audioCtx.createGain();
    propGain.gain.value = 0;

    propOsc.connect(smoothing);
    under.connect(smoothing);
    smoothing.connect(propGain);
    propGain.connect(audioCtx.destination);
    propOsc.start();
    under.start();
  }

  /** Track the flight: pitch and loudness follow power and speed. */
  function update(flight, airborne) {
    if (!audioCtx || !propOsc) return;
    const moment = audioCtx.currentTime;
    const wantedGain =
      silenced || !airborne
        ? 0
        : flight.engineOut
          ? 0.008
          : 0.028 + flight.throttle * 0.05;
    propGain.gain.setTargetAtTime(wantedGain, moment, 0.12);
    const wantedFreq = flight.engineOut
      ? 24
      : 42 + flight.throttle * 46 + flight.speed * 0.12;
    propOsc.frequency.setTargetAtTime(wantedFreq, moment, 0.1);
  }

  // One short enveloped tone — the building block for every jingle.
  function blip({ shape, freq, at, peak, rise, fall, length }) {
    const voice = audioCtx.createOscillator();
    voice.type = shape;
    voice.frequency.value = freq;
    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.0001, at);
    env.gain.exponentialRampToValueAtTime(peak, at + rise);
    env.gain.exponentialRampToValueAtTime(0.0001, at + fall);
    voice.connect(env);
    env.connect(audioCtx.destination);
    voice.start(at);
    voice.stop(at + length);
  }

  /** Two rising notes for a ring; brighter when it was centred. */
  function ringChime(centredAmount) {
    if (!audioCtx || silenced) return;
    const moment = audioCtx.currentTime;
    const pair = centredAmount > 0.72 ? [880, 1318] : [740, 988];
    pair.forEach((tone, idx) => {
      blip({
        shape: 'sine',
        freq: tone,
        at: moment + idx * 0.09,
        peak: 0.16,
        rise: 0.02,
        fall: 0.42,
        length: 0.45,
      });
    });
  }

  /** The ground, arriving all at once. */
  function crashThud() {
    if (!audioCtx || silenced) return;
    const moment = audioCtx.currentTime;
    const voice = audioCtx.createOscillator();
    voice.type = 'sine';
    voice.frequency.setValueAtTime(120, moment);
    voice.frequency.exponentialRampToValueAtTime(34, moment + 0.5);
    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.3, moment);
    env.gain.exponentialRampToValueAtTime(0.0001, moment + 0.55);
    voice.connect(env);
    env.connect(audioCtx.destination);
    voice.start(moment);
    voice.stop(moment + 0.6);
  }

  /** A soft mechanical tick for menus and switches. */
  function click() {
    if (!audioCtx || silenced) return;
    const moment = audioCtx.currentTime;
    const voice = audioCtx.createOscillator();
    voice.type = 'square';
    voice.frequency.value = 620;
    const env = audioCtx.createGain();
    env.gain.setValueAtTime(0.05, moment);
    env.gain.exponentialRampToValueAtTime(0.0001, moment + 0.07);
    voice.connect(env);
    env.connect(audioCtx.destination);
    voice.start(moment);
    voice.stop(moment + 0.08);
  }

  /** Three rising notes to celebrate a greaser. */
  function landingHorn() {
    if (!audioCtx || silenced) return;
    const moment = audioCtx.currentTime;
    [523, 659, 784].forEach((tone, idx) => {
      blip({
        shape: 'triangle',
        freq: tone,
        at: moment + idx * 0.11,
        peak: 0.12,
        rise: 0.03,
        fall: 0.5,
        length: 0.55,
      });
    });
  }

  function toggleMute() {
    silenced = !silenced;
    return silenced;
  }

  return { start, update, ringChime, crashThud, click, landingHorn, toggleMute };
}
