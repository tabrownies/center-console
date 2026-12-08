/**
 * Synthesized playful arctic soundtrack & cartoon SFX for SUMO Penguins.
 * Zero external audio files required.
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 */
export function createPenguinAudio(sdkAudio) {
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
      masterGain.gain.value = 0.44;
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
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFilterFreq), start + duration);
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

  // Cheerful icy marimba & bouncy tuba-like arctic waddle groove
  const BASS = [174.61, 0, 261.63, 0, 196.0, 0, 261.63, 0, 220.0, 0, 261.63, 196.0, 174.61, 0, 130.81, 0];
  const GLOCK = [698.46, 0, 880.0, 783.99, 698.46, 0, 523.25, 0, 587.33, 698.46, 783.99, 0, 880.0, 783.99, 659.25, 0];

  function tickMusic() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    const bassFreq = BASS[step % BASS.length];
    if (bassFreq) tone(bassFreq, now, 0.16, 0.16, "triangle");

    const bellFreq = GLOCK[step % GLOCK.length];
    if (bellFreq) tone(bellFreq, now, 0.14, 0.09, "sine");

    if (step % 4 === 2) {
      noise(now, 0.035, 0.04, "highpass", 4800);
    }
    step = (step + 1) % 16;
  }

  function startMusic() {
    ensureContext();
    if (musicInterval) return;
    step = 0;
    tickMusic();
    musicInterval = setInterval(tickMusic, 220);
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
    tone(587.33, now, 0.08, 0.22, "triangle");
    tone(880, now + 0.06, 0.11, 0.22, "sine");
  }

  /** @param {boolean} [go] */
  function playCountdown(go = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(go ? 1046.5 : 587.33, now, go ? 0.24 : 0.12, 0.28, "triangle");
  }

  function playLaunchWhoosh() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    noise(now, 0.28, 0.32, "bandpass", 600, 2400);
    tone(220, now, 0.2, 0.24, "sine", 540);
  }

  let lastBonkTime = 0;
  /** @param {number} [intensity] */
  function playBonk(intensity = 1) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    if (now - lastBonkTime < 0.045) return;
    lastBonkTime = now;
    const vol = Math.min(0.55, 0.26 + intensity * 0.2);
    tone(320 + intensity * 80, now, 0.14, vol, "triangle", 110);
    tone(660, now + 0.01, 0.08, vol * 0.55, "sine", 420);
  }

  function playSplash() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(420, now, 0.16, 0.3, "sine", 130);
    noise(now + 0.02, 0.32, 0.42, "bandpass", 1500, 480);
  }

  function playIceCrack() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    noise(now, 0.16, 0.4, "highpass", 1800, 600);
    noise(now + 0.09, 0.2, 0.34, "bandpass", 950, 320);
    tone(180, now, 0.22, 0.28, "sawtooth", 68);
  }

  function playWin() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      tone(freq, now + i * 0.09, 0.28, 0.28, "triangle");
    });
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playLockIn,
    playCountdown,
    playLaunchWhoosh,
    playBonk,
    playSplash,
    playIceCrack,
    playWin,
  };
}
