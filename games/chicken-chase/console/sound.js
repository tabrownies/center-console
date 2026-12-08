/**
 * Synthesized Wild West Web Audio soundtrack & SFX for Chicken Chase 3D.
 * Zero external audio files required.
 *
 * @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio]
 * @returns {import("../types.js").ChaseAudio}
 */
export function createChaseAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {GainNode | null} */
  let masterGain = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let musicInterval = null;
  let musicStep = 0;
  let fastMode = false;

  /** @returns {AudioContext | null} */
  function ensureContext() {
    if (!sdkAudio) return null;
    const ctx = sdkAudio.getContext();
    if (!ctx) return null;
    if (context !== ctx || !masterGain) {
      context = ctx;
      masterGain = context.createGain();
      masterGain.gain.value = 0.45;
      masterGain.connect(sdkAudio.getMasterGain() ?? context.destination);
    }
    return context;
  }

  /**
   * @param {number} freq
   * @param {number} startTime
   * @param {number} duration
   * @param {number} [volume]
   * @param {OscillatorType} [type]
   */
  function playPluck(freq, startTime, duration, volume = 0.22, type = "triangle") {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, startTime);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  /**
   * @param {number} startTime
   * @param {number} duration
   * @param {number} volume
   * @param {BiquadFilterType} filterType
   * @param {number} filterFreq
   */
  function playNoiseBurst(startTime, duration, volume, filterType, filterFreq) {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const bufferSize = Math.max(1, Math.floor(ctx.sampleRate * duration));
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < bufferSize; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    const noise = ctx.createBufferSource();
    noise.buffer = buffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFreq, startTime);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    noise.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    noise.start(startTime);
    noise.stop(startTime + duration + 0.01);
  }

  // Bouncy Wild West Hoedown melody (in G major pentatonic)
  const BASS_PATTERN = [98, 146.83, 98, 146.83, 130.81, 146.83, 98, 146.83];
  const BANJO_PATTERN = [
    392, 440, 493.88, 587.33, 493.88, 440, 392, 329.63,
    392, 493.88, 587.33, 659.25, 587.33, 493.88, 440, 392,
  ];

  function scheduleMusicTick() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Boom-chick bass on even steps
    if (musicStep % 2 === 0) {
      const bassFreq = BASS_PATTERN[(musicStep / 2) % BASS_PATTERN.length];
      playPluck(bassFreq, now, 0.18, 0.24, "triangle");
    } else {
      // Crisp brush/hi-hat chick on off-beats
      playNoiseBurst(now, 0.045, 0.07, "highpass", 4200);
    }

    // Plucky banjo riff
    const banjoFreq = BANJO_PATTERN[musicStep % BANJO_PATTERN.length];
    if (musicStep % 4 !== 3 || Math.random() > 0.35) {
      playPluck(banjoFreq, now, 0.14, 0.14, "sawtooth");
    }

    musicStep = (musicStep + 1) % 32;
  }

  function startMusic(isFast = false) {
    ensureContext();
    if (musicInterval && fastMode === isFast) return;
    stopMusic();
    fastMode = isFast;
    const stepMs = isFast ? 155 : 190; // speeds up for final 30s!
    scheduleMusicTick();
    musicInterval = setInterval(scheduleMusicTick, stepMs);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  // Countdown tick (head start & final 10s)
  function playCountdownTick(urgent = false) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    playPluck(urgent ? 987.77 : 740, now, 0.11, 0.3, "square");
  }

  // Gates drop / chase begins!
  function playGatesOpen() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [392, 493.88, 587.33, 783.99].forEach((freq, i) => {
      playPluck(freq, now + i * 0.06, 0.35, 0.28, "sawtooth");
    });
  }

  // Cowboy "Umph!" tackle / dive sound
  function playDiveUmph() {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;

    // Low vocal "umph" pitch drop
    const osc = ctx.createOscillator();
    const filter = ctx.createBiquadFilter();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(195, now);
    osc.frequency.exponentialRampToValueAtTime(88, now + 0.16);

    filter.type = "bandpass";
    filter.frequency.setValueAtTime(420, now);
    filter.Q.value = 2.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.55, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.22);

    // Dusty boot/belly thud
    playNoiseBurst(now + 0.04, 0.12, 0.24, "lowpass", 480);
  }

  // Golden Chili powerup chime
  function playChiliBoost() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      playPluck(freq, now + i * 0.055, 0.22, 0.26, "triangle");
    });
  }

  // Chicken Flutter Dash burst: quick wing flap + peppy cluck
  function playFlutterDash() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    playNoiseBurst(now, 0.14, 0.28, "bandpass", 1500);
    playNoiseBurst(now + 0.09, 0.12, 0.22, "bandpass", 1900);
    playPluck(520, now + 0.02, 0.1, 0.28, "triangle");
    playPluck(740, now + 0.09, 0.12, 0.25, "triangle");
  }

  // First feather knocked off (3-4 cowboy 2-hit mode): startled squawk + feather poof
  function playFeatherHit() {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;
    playNoiseBurst(now, 0.18, 0.42, "bandpass", 1200);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(640, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.09);
    osc.frequency.exponentialRampToValueAtTime(420, now + 0.26);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.45, now + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    osc.connect(gain);
    gain.connect(masterGain);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  // Chicken win: "Bock! Bock! Ba-GAWK!"
  function playChickenWin() {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const outputGain = masterGain;
    const now = ctx.currentTime;

    /**
     * @param {number} startOffset
     * @param {number} startFreq
     * @param {number} peakFreq
     * @param {number} endFreq
     * @param {number} dur
     */
    const cluck = (startOffset, startFreq, peakFreq, endFreq, dur) => {
      const t = now + startOffset;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();

      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(startFreq, t);
      osc.frequency.exponentialRampToValueAtTime(peakFreq, t + dur * 0.35);
      osc.frequency.exponentialRampToValueAtTime(endFreq, t + dur);

      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1350, t);
      filter.Q.value = 3.2;

      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.55, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + dur);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(outputGain);
      osc.start(t);
      osc.stop(t + dur + 0.03);
    };

    // "Bock!"
    cluck(0.0, 340, 620, 410, 0.14);
    // "Bock!"
    cluck(0.2, 360, 660, 430, 0.14);
    // "Ba-GAWK!!"
    cluck(0.4, 300, 520, 400, 0.1);
    cluck(0.52, 460, 960, 520, 0.34);

    // Quick happy banjo tag
    [392, 493.88, 587.33, 783.99].forEach((freq, i) => {
      playPluck(freq, now + 0.92 + i * 0.08, 0.3, 0.22, "triangle");
    });
  }

  // Cowboys win: Party Popper POP! + confetti crackle + victory fanfare
  function playCowboyWin() {
    const ctx = ensureContext();
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime;

    // Sharp party popper POP!
    playNoiseBurst(now, 0.08, 0.85, "bandpass", 1800);
    const punch = ctx.createOscillator();
    const punchGain = ctx.createGain();
    punch.type = "sine";
    punch.frequency.setValueAtTime(260, now);
    punch.frequency.exponentialRampToValueAtTime(55, now + 0.11);
    punchGain.gain.setValueAtTime(0.7, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    punch.connect(punchGain);
    punchGain.connect(masterGain);
    punch.start(now);
    punch.stop(now + 0.13);

    // Sparkling confetti crackles
    for (let i = 0; i < 8; i++) {
      const t = now + 0.08 + i * 0.045 + Math.random() * 0.03;
      playNoiseBurst(t, 0.03, 0.18, "highpass", 3500 + Math.random() * 2500);
      playPluck(1200 + Math.random() * 1400, t, 0.08, 0.1, "sine");
    }

    // Celebratory Western fanfare
    const notes = [
      [392, 0.24, 0.16],
      [523.25, 0.4, 0.16],
      [659.25, 0.56, 0.16],
      [783.99, 0.72, 0.5],
    ];
    for (const [freq, offset, dur] of notes) {
      playPluck(freq, now + offset, dur, 0.3, "sawtooth");
      playPluck(freq * 0.5, now + offset, dur, 0.22, "triangle");
    }
  }

  return {
    unlock: ensureContext,
    startMusic,
    stopMusic,
    playCountdownTick,
    playGatesOpen,
    playDiveUmph,
    playChiliBoost,
    playFlutterDash,
    playFeatherHit,
    playChickenWin,
    playCowboyWin,
  };
}
