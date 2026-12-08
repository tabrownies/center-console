/**
 * Synthesized tabletop woodblock soundtrack & cartoon SFX.
 * Zero external audio files required.
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 */
export function createTanksAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} */
  let masterGain = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let musicInterval = null;
  let step = 0;

  function ensureContext() {
    const ctx = sdkAudio ? sdkAudio.getContext() : null;
    if (!ctx) return null;
    if (context !== ctx || !masterGain) {
      context = ctx;
      masterGain = context.createGain();
      masterGain.gain.value = 0.42;
      masterGain.connect((sdkAudio ? sdkAudio.getMasterGain() : null) ?? context.destination);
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
   */
  function noise(start, duration, volume, filterType, filterFreq) {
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

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    src.start(start);
    src.stop(start + duration + 0.02);
  }

  // Playful marching woodblock & pizzicato bass loop
  const BASS = [130.81, 0, 196.0, 0, 146.83, 0, 196.0, 0, 164.81, 0, 196.0, 146.83, 130.81, 0, 98.0, 0];
  const MARIMBA = [523.25, 0, 659.25, 587.33, 523.25, 0, 392.0, 0, 440.0, 0, 523.25, 0, 587.33, 523.25, 493.88, 0];

  function tickMusic() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Crisp woodblock tick
    if (step % 2 === 0) {
      tone(step % 4 === 0 ? 880 : 660, now, 0.045, 0.09, "sine", 500);
    }

    const bassFreq = BASS[step % BASS.length];
    if (bassFreq) tone(bassFreq, now, 0.16, 0.2, "triangle");

    const melFreq = MARIMBA[step % MARIMBA.length];
    if (melFreq) tone(melFreq, now, 0.12, 0.11, "sine");

    step = (step + 1) % 16;
  }

  function startMusic() {
    ensureContext();
    if (musicInterval) return;
    step = 0;
    tickMusic();
    musicInterval = setInterval(tickMusic, 210);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  /** @param {import("../types.js").ShellKind} [kind] */
  function playShot(kind = "normal") {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (kind === "fast") {
      tone(520, now, 0.14, 0.36, "sawtooth", 120);
      noise(now, 0.08, 0.24, "highpass", 1800);
    } else if (kind === "ricochet") {
      tone(620, now, 0.11, 0.3, "triangle", 220);
      noise(now, 0.05, 0.16, "bandpass", 2200);
    } else if (kind === "triple") {
      tone(240, now, 0.14, 0.38, "triangle", 65);
      noise(now, 0.08, 0.26, "bandpass", 1100);
    } else {
      tone(290, now, 0.12, 0.34, "triangle", 75);
      noise(now, 0.06, 0.2, "bandpass", 1400);
    }
  }

  function playCrateLand() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(190, now, 0.09, 0.26, "triangle", 95);
    noise(now, 0.05, 0.14, "lowpass", 650);
  }

  function playPowerUp() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(freq, now + i * 0.055, 0.16, 0.24, "triangle");
    });
  }

  function playCrateBreak() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(260, now, 0.1, 0.28, "square", 85);
    noise(now, 0.12, 0.3, "bandpass", 1300);
  }

  function playBounce() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(740, now, 0.07, 0.22, "sine", 420);
  }

  function playMineDrop() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(480, now, 0.08, 0.2, "square", 320);
  }

  // Cartoony "POW!" when a tank gets hit
  function playPow() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(320, now, 0.22, 0.5, "sawtooth", 58);
    noise(now, 0.18, 0.45, "lowpass", 1600);
  }

  // Big "BOOM!" when a bomb detonates
  function playBoom() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(160, now, 0.48, 0.65, "sawtooth", 34);
    noise(now, 0.42, 0.65, "lowpass", 900);
  }

  function playCountdown(go = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(go ? 880 : 523.25, now, go ? 0.26 : 0.12, 0.3, "square");
  }

  function playRoundWin() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(freq, now + i * 0.08, 0.24, 0.25, "triangle");
    });
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playShot,
    playBounce,
    playMineDrop,
    playCrateLand,
    playPowerUp,
    playCrateBreak,
    playPow,
    playBoom,
    playCountdown,
    playRoundWin,
  };
}
