/**
 * Synthesized playful party SFX for Picture This!.
 * Zero external audio files required.
 *
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 */
export function createPictureThisAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} */
  let masterGain = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let musicInterval = null;
  let step = 0;

  function ensureContext() {
    if (!sdkAudio) return null;
    const ctx = sdkAudio.getContext();
    if (!ctx) return null;
    if (context !== ctx || !masterGain) {
      context = ctx;
      masterGain = context.createGain();
      masterGain.gain.value = 0.42;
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
    gain.gain.linearRampToValueAtTime(volume, start + 0.01);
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
   * @param {BiquadFilterType} filterType
   * @param {number} filterFreq
   * @param {number | null} [endFilterFreq]
   */
  function noise(start, duration, volume, filterType, filterFreq, endFilterFreq = null) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const len = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;

    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, start);
    if (endFilterFreq !== null) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(80, endFilterFreq), start + duration);
    }

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  // Upbeat, quirky pizzicato sketching theme (F major playful bounce)
  const SKETCH_BASS = [
    174.61, 0, 261.63, 0, 196.0, 0, 220.0, 0,
    233.08, 0, 261.63, 0, 174.61, 220.0, 261.63, 0,
  ];
  const SKETCH_PLUCK = [
    523.25, 587.33, 698.46, 0, 659.25, 587.33, 523.25, 0,
    466.16, 523.25, 587.33, 698.46, 880.0, 0, 698.46, 0,
  ];

  function tickMusic() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bassFreq = SKETCH_BASS[step % SKETCH_BASS.length];
    if (bassFreq) {
      tone(bassFreq, now, 0.16, 0.14, "triangle");
    }

    const pluckFreq = SKETCH_PLUCK[step % SKETCH_PLUCK.length];
    if (pluckFreq) {
      tone(pluckFreq, now, 0.13, 0.085, "sine");
    }

    if (step % 2 === 1) {
      noise(now, 0.03, 0.03, "bandpass", 3200);
    }

    step = (step + 1) % 16;
  }

  function startMusic() {
    ensureContext();
    if (musicInterval) return;
    step = 0;
    tickMusic();
    musicInterval = setInterval(tickMusic, 225);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  function playStepStart() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99].forEach((freq, i) => {
      tone(freq, now + i * 0.055, 0.18, 0.2, "triangle");
    });
  }

  function playSubmitPop() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(480, now, 0.08, 0.2, "sine", 780);
  }

  /** @param {boolean} [urgent] */
  function playTimerTick(urgent = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(urgent ? 920 : 680, now, 0.055, urgent ? 0.22 : 0.13, "sine");
  }

  function playTimesUp() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(783.99, now, 0.12, 0.24, "triangle");
    tone(523.25, now + 0.11, 0.22, 0.26, "triangle");
  }

  /**
   * Crisp paper page-flip + fun reveal pop for the Sketchbook Showcase
   * @param {boolean} [isSummary]
   */
  function playPageFlip(isSummary = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    noise(now, 0.11, 0.22, "bandpass", 1800, 3400);
    if (isSummary) {
      // Big ta-da chord on Full Progression!
      [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
        tone(freq, now + 0.07 + i * 0.055, 0.3, 0.22, "triangle");
      });
    } else {
      tone(587.33, now + 0.04, 0.12, 0.18, "triangle", 783.99);
    }
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playStepStart,
    playSubmitPop,
    playTimerTick,
    playTimesUp,
    playPageFlip,
  };
}
