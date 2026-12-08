/**
 * Crisp Web Audio procedural sound effects & upbeat party background music for Match Tap.
 */

/** @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio] */
export function createSpotAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {AudioBuffer | null} */
  let noiseBuffer = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let musicInterval = null;
  let musicStep = 0;
  let fastMode = false;
  let musicMuted = false;

  // Note frequencies (Hz)
  const N = {
    E2: 82.41, F2: 87.31, G2: 98.0, A2: 110.0, B2: 123.47,
    C3: 130.81, D3: 146.83, E3: 164.81, F3: 174.61, G3: 196.0, A3: 220.0, B3: 246.94,
    C4: 261.63, D4: 293.66, E4: 329.63, F4: 349.23, G4: 392.0, A4: 440.0, B4: 493.88,
    C5: 523.25, D5: 587.33, E5: 659.25, F5: 698.46, G5: 783.99, A5: 880.0,
  };

  // 32-step (4-bar, 8th-note) cheerful game-show loop in C major: C -> Am -> F -> G7
  const BASS = [
    // Bar 1: C
    N.C3, 0, N.G2, 0, N.C3, 0, N.E3, N.G3,
    // Bar 2: Am
    N.A2, 0, N.E2, 0, N.A2, 0, N.C3, N.E3,
    // Bar 3: F
    N.F2, 0, N.C3, 0, N.F2, 0, N.A2, N.C3,
    // Bar 4: G7
    N.G2, 0, N.D3, 0, N.G2, N.A2, N.B2, N.D3,
  ];

  // Playful, syncopated marimba/kalimba melody
  const MELODY = [
    // Bar 1: C
    N.E5, 0, N.G5, N.E5, 0, N.C5, N.D5, N.E5,
    // Bar 2: Am
    N.C5, 0, N.E5, N.C5, 0, N.A4, N.C5, N.D5,
    // Bar 3: F
    N.F5, 0, N.E5, N.C5, 0, N.A4, N.C5, N.F5,
    // Bar 4: G7
    N.D5, 0, N.B4, N.D5, N.G5, 0, N.F5, N.D5,
  ];

  // Soft off-beat chord comps (on beats 2 and 4 of each bar)
  /** @type {Record<number, number[]>} */
  const CHORDS = {
    2: [N.C4, N.E4, N.G4],
    6: [N.C4, N.E4, N.G4],
    10: [N.A3, N.C4, N.E4],
    14: [N.A3, N.C4, N.E4],
    18: [N.F3, N.A3, N.C4],
    22: [N.F3, N.A3, N.C4],
    26: [N.G3, N.B3, N.F4],
    30: [N.G3, N.B3, N.F4],
  };

  function ensureContext() {
    if (typeof window === "undefined") return null;
    ctx = sdkAudio ? sdkAudio.getContext() : ctx;
    if (!ctx) {
      const AudioCtx =
        window.AudioContext ||
        /** @type {{ webkitAudioContext?: typeof AudioContext }} */ (
          /** @type {unknown} */ (window)
        ).webkitAudioContext;
      if (!AudioCtx) return null;
      ctx = new AudioCtx();
    }
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (!noiseBuffer && ctx) {
      const len = Math.floor(ctx.sampleRate * 0.06);
      noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) {
        data[i] = Math.random() * 2 - 1;
      }
    }
    return ctx;
  }

  /**
   * @param {AudioContext} c
   * @returns {AudioNode}
   */
  const getOutput = (c) => (sdkAudio ? sdkAudio.getMasterGain() : null) ?? c.destination;

  function unlock() {
    ensureContext();
  }

  // --- Music Synth Voices ---

  /**
   * @param {AudioContext} c
   * @param {number} freq
   * @param {number} now
   * @param {number} dur
   */
  function playBassNote(c, freq, now, dur) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  /**
   * @param {AudioContext} c
   * @param {number} freq
   * @param {number} now
   * @param {number} dur
   */
  function playMarimbaNote(c, freq, now, dur) {
    // Warm marimba-like pluck: fundamental sine + soft 2nd harmonic blip
    const osc1 = c.createOscillator();
    const osc2 = c.createOscillator();
    const gain1 = c.createGain();
    const gain2 = c.createGain();

    osc1.type = "sine";
    osc1.frequency.setValueAtTime(freq, now);
    gain1.gain.setValueAtTime(0.001, now);
    gain1.gain.linearRampToValueAtTime(0.075, now + 0.006);
    gain1.gain.exponentialRampToValueAtTime(0.0008, now + dur);

    osc2.type = "triangle";
    osc2.frequency.setValueAtTime(freq * 2, now);
    gain2.gain.setValueAtTime(0.001, now);
    gain2.gain.linearRampToValueAtTime(0.022, now + 0.004);
    gain2.gain.exponentialRampToValueAtTime(0.0008, now + dur * 0.45);

    osc1.connect(gain1);
    osc2.connect(gain2);
    gain1.connect(getOutput(c));
    gain2.connect(getOutput(c));

    osc1.start(now);
    osc2.start(now);
    osc1.stop(now + dur + 0.02);
    osc2.stop(now + dur * 0.5 + 0.02);
  }

  /**
   * @param {AudioContext} c
   * @param {number[]} freqs
   * @param {number} now
   * @param {number} dur
   */
  function playChordStab(c, freqs, now, dur) {
    for (const f of freqs) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(f, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.028, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + dur);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(now);
      osc.stop(now + dur + 0.02);
    }
  }

  /**
   * @param {AudioContext} c
   * @param {number} now
   */
  function playKick(c, now) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(125, now);
    osc.frequency.exponentialRampToValueAtTime(44, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /**
   * @param {AudioContext} c
   * @param {number} now
   * @param {boolean} [accented]
   */
  function playShaker(c, now, accented = false) {
    if (!noiseBuffer) return;
    const src = c.createBufferSource();
    src.buffer = noiseBuffer;
    const filter = c.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(5200, now);
    const gain = c.createGain();
    gain.gain.setValueAtTime(accented ? 0.032 : 0.018, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(getOutput(c));
    src.start(now);
    src.stop(now + 0.05);
  }

  function tickMusic() {
    if (musicMuted) return;
    const c = ensureContext();
    if (!c || c.state !== "running") return;

    const now = c.currentTime;
    const s = musicStep;
    const stepDur = fastMode ? 0.14 : 0.18;

    const bassFreq = BASS[s];
    if (bassFreq) playBassNote(c, bassFreq, now, stepDur * 1.15);

    const melFreq = MELODY[s];
    if (melFreq) playMarimbaNote(c, melFreq, now, stepDur * 1.25);

    const chord = CHORDS[s];
    if (chord) playChordStab(c, chord, now, stepDur * 0.9);

    // Kick on beats 1 and 3 (steps 0, 4, 8, 12, ...), crisp shaker on off-beats
    if (s % 4 === 0) {
      playKick(c, now);
    } else if (s % 2 === 1) {
      playShaker(c, now, s % 4 === 3);
    }

    musicStep = (musicStep + 1) % 32;
  }

  function startMusic(isFast = false) {
    ensureContext();
    if (musicInterval && fastMode === isFast) return;
    const preserveStep = Boolean(musicInterval);
    stopMusic();
    fastMode = isFast;
    if (!preserveStep) musicStep = 0;
    const stepMs = isFast ? 150 : 190;
    tickMusic();
    musicInterval = setInterval(tickMusic, stepMs);
  }

  function stopMusic() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
  }

  function toggleMusicMute() {
    musicMuted = !musicMuted;
    return musicMuted;
  }

  function isMusicMuted() {
    return musicMuted;
  }

  // --- Sound Effects ---

  /** Loud, bright, unmistakable bell DING! when someone finds a match */
  function playDing() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    const partials = [
      { freq: 1046.5, gain: 0.42, decay: 0.55 }, // C6
      { freq: 1567.98, gain: 0.28, decay: 0.42 }, // G6
      { freq: 2093.0, gain: 0.22, decay: 0.32 }, // C7
      { freq: 3135.96, gain: 0.1, decay: 0.18 }, // G7 shimmer
    ];

    for (const p of partials) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(p.freq, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(p.gain, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + p.decay);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(now);
      osc.stop(now + p.decay + 0.02);
    }
  }

  /** Countdown pip (isGo=true for GO!) */
  function playCountdown(isGo = false) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(isGo ? 880 : 520, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(isGo ? 0.35 : 0.24, now + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isGo ? 0.35 : 0.16));
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + (isGo ? 0.38 : 0.18));
  }

  /** Soft low buzz for wrong tap */
  function playWrong() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(160, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.22);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.25);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + 0.28);
  }

  /** Subtle click/tick for roulette selection */
  function playTick() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(680, now);
    gain.gain.setValueAtTime(0.16, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Urgent last-5-seconds clock tick */
  function playUrgentTick() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(920, now);
    gain.gain.setValueAtTime(0.1, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + 0.08);
  }

  /** Big joyful victory celebration fanfare + sparkle chord + light applause swell */
  function playFanfare() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    // 1. Triumphant game-show melody: C5 - E5 - G5 - C6 (pause) G5 - C6!
    const melody = [
      { freq: 523.25, t: 0.0, dur: 0.14, gain: 0.24 },
      { freq: 659.25, t: 0.1, dur: 0.14, gain: 0.26 },
      { freq: 783.99, t: 0.2, dur: 0.16, gain: 0.28 },
      { freq: 1046.5, t: 0.32, dur: 0.26, gain: 0.32 },
      { freq: 783.99, t: 0.56, dur: 0.14, gain: 0.24 },
      { freq: 1046.5, t: 0.7, dur: 0.85, gain: 0.34 },
    ];

    for (const note of melody) {
      const start = now + note.t;
      const osc = c.createOscillator();
      const harm = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(note.freq, start);
      harm.type = "sine";
      harm.frequency.setValueAtTime(note.freq * 2, start);

      const harmGain = c.createGain();
      harmGain.gain.setValueAtTime(0.28, start);

      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(note.gain, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + note.dur);

      osc.connect(gain);
      harm.connect(harmGain);
      harmGain.connect(gain);
      gain.connect(getOutput(c));

      osc.start(start);
      harm.start(start);
      osc.stop(start + note.dur + 0.03);
      harm.stop(start + note.dur + 0.03);
    }

    // 2. Rich triumphant final C-major chord swell (C4 + E4 + G4 + C5 + E5) at t = 0.70s
    const chordStart = now + 0.7;
    const chordFreqs = [261.63, 329.63, 392.0, 523.25, 659.25];
    for (const freq of chordFreqs) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, chordStart);
      gain.gain.setValueAtTime(0.001, chordStart);
      gain.gain.linearRampToValueAtTime(0.11, chordStart + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.0008, chordStart + 1.05);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(chordStart);
      osc.stop(chordStart + 1.1);
    }

    // 3. Sparkling high bell cascade (E6 - G6 - C7)
    const sparkles = [
      { freq: 1318.51, t: 0.78 },
      { freq: 1567.98, t: 0.9 },
      { freq: 2093.0, t: 1.02 },
    ];
    for (const sp of sparkles) {
      const start = now + sp.t;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(sp.freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.16, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0008, start + 0.45);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(start);
      osc.stop(start + 0.48);
    }

    // 4. Festive crowd/confetti applause bursts (bandpass-filtered noise claps)
    const clapCount = 14;
    for (let i = 0; i < clapCount; i++) {
      if (!noiseBuffer) break;
      const start = now + 0.72 + i * 0.07 + Math.random() * 0.03;
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(1400 + Math.random() * 1400, start);
      filter.Q.setValueAtTime(1.4, start);
      const gain = c.createGain();
      const env = Math.sin(((i + 1) / (clapCount + 1)) * Math.PI);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.055 * env, start + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.055);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(getOutput(c));
      src.start(start);
      src.stop(start + 0.06);
    }
  }

  return {
    unlock,
    startMusic,
    stopMusic,
    toggleMusicMute,
    isMusicMuted,
    playDing,
    playCountdown,
    playWrong,
    playTick,
    playUrgentTick,
    playFanfare,
  };
}
