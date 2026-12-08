/**
 * Synthesized 90s poolside arcade soundtrack & juicy splash SFX.
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 */
export function createBrawlAudio(sdkAudio) {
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
    if (!ctx || !sdkAudio) return null;
    if (context !== ctx || !masterGain) {
      context = ctx;
      masterGain = context.createGain();
      masterGain.gain.value = 0.4;
      masterGain.connect(sdkAudio.getMasterGain() ?? context.destination);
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
  function tone(freq, start, duration, volume = 0.2, type = "sawtooth", endFreq = null) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(25, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(start);
    osc.stop(start + duration + 0.03);
  }

  /**
   * @param {number} start
   * @param {number} duration
   * @param {number} volume
   * @param {BiquadFilterType} filterType
   * @param {number} filterFreq
   */
  function noise(start, duration, volume, filterType, filterFreq) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const length = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, start);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    source.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    source.start(start);
    source.stop(start + duration + 0.03);
  }

  // 8-bar (128-step, ~22s) breezy poolside funk progression across 4 harmonic sections
  // Bars 0–3: Am7 -> Dm7 -> G7 -> Cmaj7 | Bars 4–7: Fmaj7 -> Em7 -> Dm7 -> E7 (turnaround)
  const BAR_CHORDS = [
    [220.0, 261.63, 329.63, 392.0], // Am7
    [293.66, 349.23, 440.0, 523.25], // Dm7
    [196.0, 246.94, 293.66, 349.23], // G7
    [261.63, 329.63, 392.0, 493.88], // Cmaj7
    [174.61, 220.0, 261.63, 329.63], // Fmaj7
    [164.81, 196.0, 246.94, 293.66], // Em7
    [146.83, 174.61, 220.0, 261.63], // Dm7
    [164.81, 207.65, 246.94, 329.63], // E7 turnaround
  ];

  const BAR_BASS_PATTERNS = [
    [110.0, 0, 110.0, 0, 130.81, 0, 146.83, 0, 110.0, 0, 0, 130.81, 164.81, 0, 146.83, 0], // Am7
    [146.83, 0, 146.83, 0, 174.61, 0, 196.0, 0, 146.83, 0, 130.81, 0, 110.0, 0, 130.81, 0], // Dm7
    [98.0, 0, 98.0, 0, 123.47, 0, 146.83, 0, 98.0, 0, 110.0, 0, 123.47, 0, 146.83, 0], // G7
    [130.81, 0, 0, 130.81, 164.81, 0, 196.0, 0, 130.81, 0, 196.0, 0, 164.81, 0, 146.83, 0], // Cmaj7
    [87.31, 0, 87.31, 0, 110.0, 0, 130.81, 0, 87.31, 0, 130.81, 0, 110.0, 0, 98.0, 0], // Fmaj7
    [82.41, 0, 82.41, 0, 98.0, 0, 123.47, 0, 82.41, 0, 123.47, 0, 110.0, 0, 98.0, 0], // Em7
    [73.42, 0, 146.83, 0, 130.81, 0, 110.0, 0, 146.83, 0, 0, 130.81, 110.0, 0, 98.0, 0], // Dm7
    [82.41, 0, 123.47, 0, 164.81, 0, 146.83, 0, 123.47, 0, 103.83, 0, 98.0, 103.83, 123.47, 0], // E7 fill
  ];

  // Playful marimba/synth lead phrases (sparse so the groove breathes!)
  const BAR_MELODIES = [
    [0, 0, 659.25, 0, 0, 523.25, 587.33, 0, 659.25, 0, 0, 0, 523.25, 0, 440.0, 0],
    [0, 0, 587.33, 0, 659.25, 0, 698.46, 0, 659.25, 0, 587.33, 0, 523.25, 0, 0, 0],
    [0, 0, 587.33, 0, 0, 493.88, 523.25, 0, 587.33, 0, 659.25, 0, 587.33, 0, 493.88, 0],
    [523.25, 0, 0, 659.25, 0, 0, 783.99, 0, 659.25, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 698.46, 0, 659.25, 0, 523.25, 0, 587.33, 0, 0, 523.25, 440.0, 0, 0, 0],
    [0, 0, 659.25, 0, 587.33, 0, 493.88, 0, 523.25, 0, 587.33, 0, 493.88, 0, 0, 0],
    [587.33, 0, 0, 523.25, 440.0, 0, 523.25, 0, 587.33, 0, 659.25, 0, 698.46, 0, 0, 0],
    [659.25, 0, 587.33, 0, 523.25, 0, 493.88, 0, 415.3, 0, 493.88, 0, 659.25, 0, 0, 0],
  ];

  let cycleCount = 0;

  function tickMusic() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bar = Math.floor(step / 16) % BAR_CHORDS.length;
    const beatStep = step % 16;

    // Warm slap-bass foundation
    const bassFreq = BAR_BASS_PATTERNS[bar][beatStep];
    if (bassFreq) {
      tone(bassFreq, now, 0.16, 0.2, "triangle", bassFreq * 0.985);
      tone(bassFreq * 2, now, 0.08, 0.05, "sawtooth");
    }

    // Soft electric-piano chord stabs on syncopated offbeats (alternating density each cycle)
    const isChordHit =
      beatStep === 0 ||
      beatStep === 6 ||
      (beatStep === 11 && bar % 2 === 1) ||
      (beatStep === 14 && bar === 7);
    if (isChordHit) {
      const chord = BAR_CHORDS[bar];
      const chordDuration = beatStep === 0 ? 0.34 : 0.18;
      for (const freq of chord) {
        tone(freq, now, chordDuration, 0.042, "sine");
      }
    }

    // Kick, crisp snare/rim, and breezy poolside shaker hi-hats
    if (beatStep === 0 || beatStep === 8 || (beatStep === 10 && bar % 2 === 1)) {
      tone(100, now, 0.09, 0.24, "sine", 42);
    }
    if (beatStep === 4 || beatStep === 12) {
      noise(now, 0.075, 0.12, "bandpass", 1500);
      tone(190, now, 0.05, 0.08, "triangle", 110);
    }
    if (beatStep % 2 === 1) {
      noise(now, 0.032, beatStep % 4 === 3 ? 0.065 : 0.04, "highpass", 5200);
    }
    // Playful snare fill at the end of bar 7
    if (bar === 7 && (beatStep === 13 || beatStep === 14 || beatStep === 15)) {
      noise(now, 0.05, 0.11, "bandpass", 1800 + (beatStep - 13) * 350);
    }

    // Lead melody plays on odd cycles (leaving breathing room on alternating cycles)
    const playLead = cycleCount % 2 === 0 || bar >= 4;
    if (playLead) {
      const melodyFreq = BAR_MELODIES[bar][beatStep];
      if (melodyFreq) {
        tone(melodyFreq, now, 0.17, 0.085, "triangle");
      }
    }

    step += 1;
    if (step >= 128) {
      step = 0;
      cycleCount += 1;
    }
  }

  function startMusic() {
    ensureContext();
    if (musicInterval) return;
    step = 0;
    cycleCount = 0;
    tickMusic();
    musicInterval = setInterval(tickMusic, 175);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  /** @param {boolean} [isMega] */
  function playThrow(isMega = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(isMega ? 260 : 380, now, 0.15, 0.26, "triangle", isMega ? 680 : 620);
    noise(now, 0.07, 0.14, "bandpass", 1600);
  }

  /** @param {boolean} [isElimination] */
  function playSplash(isElimination = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    noise(now, isElimination ? 0.34 : 0.18, isElimination ? 0.55 : 0.3, "bandpass", 1200);
    tone(isElimination ? 460 : 320, now, 0.16, 0.3, "sine", 110);
    if (isElimination) {
      // Punchy arcade sting!
      [523.25, 659.25, 783.99].forEach((freq, i) => {
        tone(freq, now + 0.06 + i * 0.05, 0.18, 0.22, "sawtooth");
      });
    }
  }

  function playBrick() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(220, now, 0.12, 0.34, "square", 130);
    tone(155, now + 0.09, 0.18, 0.32, "square", 95);
  }

  function playOnFire() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(freq, now + i * 0.055, 0.22, 0.24, "sawtooth");
    });
  }

  function playWhistle() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(2650, now, 0.38, 0.22, "sine", 2820);
    tone(2720, now + 0.04, 0.32, 0.12, "triangle", 2580);
  }

  function playWindGust() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    noise(now, 0.9, 0.24, "bandpass", 650);
    noise(now + 0.18, 0.85, 0.2, "bandpass", 1100);
    tone(220, now, 0.75, 0.08, "sine", 420);
  }

  /** @param {boolean} [go] */
  function playCountdown(go = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(go ? 880 : 440, now, go ? 0.26 : 0.12, 0.28, "square");
  }

  function playRoundWin() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(freq, now + i * 0.08, 0.26, 0.26, "sawtooth");
    });
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playThrow,
    playSplash,
    playBrick,
    playOnFire,
    playWhistle,
    playWindGust,
    playCountdown,
    playRoundWin,
  };
}
