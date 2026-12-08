/**
 * Synthesized game-show SFX & stingers for Same Page.
 * Zero external audio files required.
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 */
export function createSamePageAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} */
  let masterGain = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let musicInterval = null;
  let step = 0;

  /** @returns {AudioContext | null} */
  function ensureContext() {
    const ctx = sdkAudio ? sdkAudio.getContext() : null;
    if (!ctx) return null;
    if (context !== ctx || !masterGain) {
      context = ctx;
      masterGain = context.createGain();
      masterGain.gain.value = 0.42;
      masterGain.connect(sdkAudio?.getMasterGain() ?? context.destination);
    }
    return context;
  }

  /**
   * @param {number} freq
   * @param {number} start
   * @param {number} duration
   * @param {number} [volume]
   * @param {OscillatorType} [type]
   * @param {number | null} [endFreq]
   */
  function tone(freq, start, duration, volume = 0.2, type = "triangle", endFreq = null) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), start + duration);
    }

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.02);
  }

  /**
   * @param {number} start
   * @param {number} duration
   * @param {number} volume
   */
  function brushNoise(start, duration, volume) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(5200, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  // Chill game-show lounge groove (Cmaj7 -> Am7 -> Dm7 -> G7)
  const LOUNGE_BASS = [
    130.81, 0, 0, 196.0, 110.0, 0, 0, 164.81,
    146.83, 0, 0, 220.0, 98.0, 0, 146.83, 0,
  ];
  const LOUNGE_CHORDS = [
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [220.0, 261.63, 329.63, 392.0],  // Am7
    [293.66, 349.23, 440.0, 523.25], // Dm7
    [246.94, 293.66, 349.23, 392.0], // G7
  ];
  const LOUNGE_MELODY = [
    659.25, 0, 587.33, 523.25, 0, 493.88, 523.25, 0,
    587.33, 0, 659.25, 587.33, 493.88, 0, 392.0, 0,
  ];

  function tickMusic() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Warm electric-piano chord pad every 4 steps
    if (step % 4 === 0) {
      const chord = LOUNGE_CHORDS[Math.floor(step / 4) % LOUNGE_CHORDS.length];
      for (const freq of chord) {
        tone(freq, now, 0.95, 0.045, "sine");
      }
    }

    // Soft walking lounge bass
    const bassFreq = LOUNGE_BASS[step % LOUNGE_BASS.length];
    if (bassFreq) {
      tone(bassFreq, now, 0.28, 0.14, "triangle");
    }

    // Subtle vibraphone-style top notes
    const melodyFreq = LOUNGE_MELODY[step % LOUNGE_MELODY.length];
    if (melodyFreq) {
      tone(melodyFreq, now, 0.22, 0.06, "sine");
    }

    // Gentle jazz brush on off-beats
    if (step % 2 === 1) {
      brushNoise(now, 0.04, 0.025);
    }

    step = (step + 1) % 16;
  }

  function startMusic() {
    ensureContext();
    if (musicInterval) return;
    step = 0;
    tickMusic();
    musicInterval = setInterval(tickMusic, 290);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  function playLockIn() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(659.25, now, 0.09, 0.2, "sine");
    tone(987.77, now + 0.06, 0.14, 0.2, "triangle");
  }

  /** @param {boolean} [urgent] */
  function playTimerTick(urgent = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(urgent ? 880 : 660, now, 0.06, urgent ? 0.2 : 0.12, "sine");
  }

  function playPhaseChime() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 554.37, 659.25].forEach((freq, i) => {
      tone(freq, now + i * 0.06, 0.2, 0.18, "triangle");
    });
  }

  // Wheel screen opens with a crisp rising slide + outcome stinger based on top score!
  /** @param {number} maxEarned */
  function playReveal(maxEarned) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Rising curtain swoosh
    tone(280, now, 0.42, 0.16, "sine", 740);

    if (maxEarned >= 4) {
      // Bullseye! Bright game-show sparkle fanfare
      [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((freq, i) => {
        tone(freq, now + 0.44 + i * 0.065, 0.3, 0.24, "triangle");
      });
    } else if (maxEarned >= 2) {
      // Nice hit chord
      [440, 554.37, 659.25].forEach((freq, i) => {
        tone(freq, now + 0.44 + i * 0.06, 0.28, 0.22, "triangle");
      });
    } else {
      // Playful low womp-womp when nobody scored
      tone(311.13, now + 0.44, 0.24, 0.24, "sawtooth", 277.18);
      tone(261.63, now + 0.7, 0.36, 0.24, "sawtooth", 207.65);
    }
  }

  function playWinFanfare() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [
      [523.25, 0.0, 0.16],
      [659.25, 0.14, 0.16],
      [783.99, 0.28, 0.16],
      [1046.5, 0.42, 0.55],
    ];
    for (const [freq, offset, dur] of notes) {
      tone(freq, now + offset, dur, 0.26, "triangle");
      tone(freq * 0.5, now + offset, dur, 0.16, "sine");
    }
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playLockIn,
    playTimerTick,
    playPhaseChime,
    playReveal,
    playWinFanfare,
  };
}
