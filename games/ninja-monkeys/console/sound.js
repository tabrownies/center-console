/**
 * Synthesized cartoon zen marimba groove, crisp shuriken fwips,
 * water ripples, bamboo rustles, smoke poofs, and the iconic snappy POP!
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 */
export function createNinjaAudio(sdkAudio) {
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
  function tone(freq, start, duration, volume = 0.2, type = "triangle", endFreq = null) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, start);
    if (endFreq !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), start + duration);
    }
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(volume, start + 0.008);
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

  // Playful pentatonic marimba + bouncy bass
  const BASS = [146.83, 0, 220, 0, 164.81, 0, 220, 0, 130.81, 0, 196, 0, 146.83, 0, 164.81, 0];
  const MELODY = [587.33, 0, 659.25, 783.99, 880, 0, 659.25, 0, 523.25, 587.33, 659.25, 0, 587.33, 440, 523.25, 0];

  function tickMusic() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bassFreq = BASS[step % BASS.length];
    if (bassFreq) tone(bassFreq, now, 0.16, 0.18, "triangle");

    if (step % 2 === 0) tone(step % 4 === 0 ? 960 : 720, now, 0.035, 0.07, "sine", 540);
    const melFreq = MELODY[step % MELODY.length];
    if (melFreq) tone(melFreq, now, 0.13, 0.13, "sine");
    step = (step + 1) % 16;
  }

  function startMusic() {
    ensureContext();
    if (musicInterval) return;
    step = 0;
    tickMusic();
    musicInterval = setInterval(tickMusic, 200);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  function playShuriken() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(1350, now, 0.09, 0.2, "triangle", 480);
    noise(now, 0.07, 0.22, "highpass", 2400);
  }

  // Snappy POP! + ninja smoke burst
  function playPop() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(780, now, 0.07, 0.48, "sine", 190);
    noise(now + 0.02, 0.14, 0.32, "bandpass", 1500);
  }

  function playWaterBloop() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    tone(360, now, 0.08, 0.12, "sine", 620);
  }

  function playLeafRustle() {
    const ctx = ensureContext();
    if (!ctx) return;
    noise(ctx.currentTime, 0.08, 0.1, "highpass", 3000);
  }

  /** @param {boolean} [go] */
  function playCountdown(go = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    tone(go ? 880 : 523.25, ctx.currentTime, go ? 0.24 : 0.12, 0.28, "triangle");
  }

  function playRoundWin() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [587.33, 783.99, 880, 1174.66].forEach((freq, i) => {
      tone(freq, now + i * 0.08, 0.24, 0.24, "triangle");
    });
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playShuriken,
    playPop,
    playWaterBloop,
    playLeafRustle,
    playCountdown,
    playRoundWin,
  };
}
