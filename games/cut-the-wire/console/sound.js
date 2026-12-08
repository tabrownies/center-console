/**
 * Comic Exploding-Kittens-style Web Audio sound effects & sneaky suspense soundtrack
 * for "Cut the Wire!".
 */

/** @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio] */
export function createBombAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {AudioBuffer | null} */
  let noiseBuffer = null;
  /** @type {ReturnType<typeof setInterval> | null} */
  let musicInterval = null;
  let musicStep = 0;
  let musicMuted = false;
  let musicUrgent = false;

  // High-tension spy / bomb-defusal minor-key ostinato (D minor + phrygian/tritone tension)
  const N = {
    A1: 55.0, Bb1: 58.27, C2: 65.41, Cs2: 69.3, D2: 73.42, Eb2: 77.78, F2: 87.31, G2: 98.0, Ab2: 103.83, A2: 110.0,
    Bb2: 116.54, C3: 130.81, Cs3: 138.59, D3: 146.83, Eb3: 155.56, F3: 174.61, G3: 196.0, Ab3: 207.65, A3: 220.0,
    Bb3: 233.08, C4: 261.63, Cs4: 277.18, D4: 293.66, Eb4: 311.13, E4: 329.63, F4: 349.23, G4: 392.0, Ab4: 415.3, A4: 440.0,
    Bb4: 466.16, C5: 523.25, D5: 587.33,
  };

  // Driving 16-step dark ticking bassline
  const BASS = [
    N.D2, 0, N.D2, N.F2, N.D2, 0, N.Ab2, 0,
    N.G2, 0, N.F2, 0, N.Eb2, 0, N.Cs2, N.A1,
  ];
  // Eerie staccato suspense strings / spy melody
  const LEAD = [
    N.D4, 0, N.F4, 0, N.Eb4, 0, N.D4, N.A3,
    N.Bb3, 0, N.Ab4, 0, N.G4, N.F4, N.E4, 0,
  ];
  // Low ominous pad root every 8 steps
  const DRONE = [N.D3, 0, 0, 0, 0, 0, 0, 0, N.Bb2, 0, 0, 0, N.A2, 0, 0, 0];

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
      ctx.resume().catch(() => { });
    }
    if (!noiseBuffer && ctx) {
      const len = Math.floor(ctx.sampleRate * 1.2);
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

  function tickMusic() {
    if (musicMuted) return;
    const c = ensureContext();
    if (!c || c.state !== "running") return;

    const now = c.currentTime;
    const s = musicStep;
    const urgentBoost = musicUrgent ? 1.25 : 1.0;

    // 1. Punchy dark synth bass pulse
    const b = BASS[s];
    if (b) {
      const osc = c.createOscillator();
      const filter = c.createBiquadFilter();
      const gain = c.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(b, now);
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(musicUrgent ? 520 : 340, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.16 * urgentBoost, now + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.17);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(getOutput(c));
      osc.start(now);
      osc.stop(now + 0.19);
    }

    // 2. Ominous low tension drone
    const d = DRONE[s];
    if (d) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(d, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.07 * urgentBoost, now + 0.08);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.72);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(now);
      osc.stop(now + 0.75);
    }

    // 3. Staccato sneaky spy pluck
    const p = LEAD[s];
    if (p) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(musicUrgent ? p * 2 : p, now);
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.095 * urgentBoost, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0008, now + 0.14);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(now);
      osc.stop(now + 0.16);
    }

    // 4. Crisp bomb clockwork tick-tock on every 2nd step (every step when urgent!)
    if ((musicUrgent || s % 2 === 0) && noiseBuffer) {
      const isAccent = s % 4 === 0;
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = c.createBiquadFilter();
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(isAccent ? 3200 : 2100, now);
      filter.Q.setValueAtTime(4.5, now);
      const gain = c.createGain();
      gain.gain.setValueAtTime((isAccent ? 0.095 : 0.055) * urgentBoost, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.032);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(getOutput(c));
      src.start(now, 0, 0.04);
    }

    musicStep = (musicStep + 1) % 16;
  }

  function restartMusicLoop() {
    if (musicInterval) {
      clearInterval(musicInterval);
      musicInterval = null;
    }
    const stepMs = musicUrgent ? 140 : 205;
    musicInterval = setInterval(tickMusic, stepMs);
  }

  function startMusic() {
    ensureContext();
    musicUrgent = false;
    if (musicInterval) {
      restartMusicLoop();
      return;
    }
    musicStep = 0;
    tickMusic();
    restartMusicLoop();
  }

  /** @param {boolean} urgent */
  function setMusicUrgent(urgent) {
    const next = Boolean(urgent);
    if (musicUrgent === next) return;
    musicUrgent = next;
    if (musicInterval) {
      restartMusicLoop();
    }
  }

  function stopMusic() {
    musicUrgent = false;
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

  /**
   * Urgent timer tick beep for the final seconds (3, 2, 1) of a player's 10s turn
   * @param {number} secondsLeft
   */
  function playTimerTick(secondsLeft) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const freq = secondsLeft <= 1 ? 1120 : secondsLeft === 2 ? 940 : 780;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.18, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + 0.14);
  }

  /** Playful click when scissors glide to a new wire */
  function playHoverTick() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(620, now);
    osc.frequency.exponentialRampToValueAtTime(840, now + 0.045);
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** Crisp metallic scissor SHING-SNIP + spark zap! */
  function playSnip() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    // Metallic blade scrape/clink
    const blade = c.createOscillator();
    const bladeGain = c.createGain();
    blade.type = "sawtooth";
    blade.frequency.setValueAtTime(1850, now);
    blade.frequency.exponentialRampToValueAtTime(4200, now + 0.045);
    blade.frequency.exponentialRampToValueAtTime(980, now + 0.11);
    bladeGain.gain.setValueAtTime(0.001, now);
    bladeGain.gain.linearRampToValueAtTime(0.22, now + 0.01);
    bladeGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    blade.connect(bladeGain);
    bladeGain.connect(getOutput(c));
    blade.start(now);
    blade.stop(now + 0.13);

    // Crisp snip transient burst
    if (noiseBuffer) {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = c.createBiquadFilter();
      filter.type = "highpass";
      filter.frequency.setValueAtTime(3200, now);
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.28, now + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(getOutput(c));
      src.start(now + 0.03, 0, 0.11);
    }
  }

  /** Tense dramatic heartbeat thump-thump during the suspense wait */
  function playHeartbeat(intensity = 1) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const beats = [
      { t: 0, freq: 72, vol: 0.24 * intensity },
      { t: 0.17, freq: 62, vol: 0.17 * intensity },
    ];
    for (const b of beats) {
      const start = now + b.t;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(b.freq, start);
      osc.frequency.exponentialRampToValueAtTime(34, start + 0.12);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(b.vol, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.15);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(start);
      osc.stop(start + 0.16);
    }
  }

  /** Cheerful "PHEW! SAFE!" green chime */
  function playSafe() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      const start = now + i * 0.06;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.24, start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.28);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(start);
      osc.stop(start + 0.3);
    });
  }

  /**
   * Escalating urgent red countdown alarm beep (3, 2, 1!)
   * @param {number} stepNumber
   */
  function playCountdownBeep(stepNumber) {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    // Higher pitch & more urgent as it counts 3 -> 2 -> 1
    const baseFreq = stepNumber === 3 ? 740 : stepNumber === 2 ? 920 : 1180;

    const osc = c.createOscillator();
    const osc2 = c.createOscillator();
    const gain = c.createGain();
    osc.type = "square";
    osc.frequency.setValueAtTime(baseFreq, now);
    osc2.type = "sawtooth";
    osc2.frequency.setValueAtTime(baseFreq * 1.01, now);

    const filter = c.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(2800, now);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.24, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.32);

    osc.connect(filter);
    osc2.connect(filter);
    filter.connect(gain);
    gain.connect(getOutput(c));
    osc.start(now);
    osc2.start(now);
    osc.stop(now + 0.34);
    osc2.stop(now + 0.34);
  }

  /** MASSIVE comic KABOOM explosion! */
  function playExplosion() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;

    // 1. Sub-bass shockwave boom
    const sub = c.createOscillator();
    const subGain = c.createGain();
    sub.type = "sine";
    sub.frequency.setValueAtTime(140, now);
    sub.frequency.exponentialRampToValueAtTime(24, now + 0.85);
    subGain.gain.setValueAtTime(0.55, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    sub.connect(subGain);
    subGain.connect(getOutput(c));
    sub.start(now);
    sub.stop(now + 1.0);

    // 2. Roaring filtered explosion blast noise
    if (noiseBuffer) {
      const src = c.createBufferSource();
      src.buffer = noiseBuffer;
      const filter = c.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(3800, now);
      filter.frequency.exponentialRampToValueAtTime(240, now + 1.05);
      const gain = c.createGain();
      gain.gain.setValueAtTime(0.48, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(getOutput(c));
      src.start(now, 0, 1.18);
    }

    // 3. Comedic descending cartoon "whistle-splat" tail
    const whistle = c.createOscillator();
    const wGain = c.createGain();
    whistle.type = "triangle";
    whistle.frequency.setValueAtTime(920, now + 0.12);
    whistle.frequency.exponentialRampToValueAtTime(190, now + 0.65);
    wGain.gain.setValueAtTime(0.001, now + 0.12);
    wGain.gain.linearRampToValueAtTime(0.14, now + 0.16);
    wGain.gain.exponentialRampToValueAtTime(0.001, now + 0.68);
    whistle.connect(wGain);
    wGain.connect(getOutput(c));
    whistle.start(now + 0.12);
    whistle.stop(now + 0.7);
  }

  /** Joyful victory celebration fanfare */
  function playVictoryFanfare() {
    const c = ensureContext();
    if (!c) return;
    const now = c.currentTime;
    const melody = [
      { freq: 523.25, t: 0.0, dur: 0.14 },
      { freq: 659.25, t: 0.1, dur: 0.14 },
      { freq: 783.99, t: 0.2, dur: 0.16 },
      { freq: 1046.5, t: 0.32, dur: 0.24 },
      { freq: 783.99, t: 0.54, dur: 0.14 },
      { freq: 1046.5, t: 0.68, dur: 0.85 },
    ];
    for (const m of melody) {
      const start = now + m.t;
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(m.freq, start);
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.linearRampToValueAtTime(0.28, start + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, start + m.dur);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(start);
      osc.stop(start + m.dur + 0.03);
    }
    const chordStart = now + 0.68;
    for (const freq of [261.63, 329.63, 392.0, 523.25, 659.25]) {
      const osc = c.createOscillator();
      const gain = c.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, chordStart);
      gain.gain.setValueAtTime(0.001, chordStart);
      gain.gain.linearRampToValueAtTime(0.1, chordStart + 0.04);
      gain.gain.exponentialRampToValueAtTime(0.001, chordStart + 1.0);
      osc.connect(gain);
      gain.connect(getOutput(c));
      osc.start(chordStart);
      osc.stop(chordStart + 1.05);
    }
  }

  return {
    unlock,
    startMusic,
    setMusicUrgent,
    stopMusic,
    toggleMusicMute,
    isMusicMuted,
    playTimerTick,
    playHoverTick,
    playSnip,
    playHeartbeat,
    playSafe,
    playCountdownBeep,
    playExplosion,
    playVictoryFanfare,
  };
}
