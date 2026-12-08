/**
 * Zero-dependency Web Audio synthesizer for Ghost Mansion.
 * Handles both Console (TV) sound effects and Seeker Phone proximity heartbeat.
 */

/**
 * @typedef {import("../types.js").MatchWinner} MatchWinner
 */

/** @returns {AudioContext | null} */
function createAudioContext() {
  const AudioCtx =
    window.AudioContext ||
    /** @type {{ webkitAudioContext?: typeof AudioContext }} */ (
      /** @type {unknown} */ (window)
    ).webkitAudioContext;
  if (!AudioCtx) return null;
  return new AudioCtx();
}

/**
 * @param {AudioContext} context
 * @param {number} [durationSeconds]
 * @returns {AudioBuffer}
 */
function createNoiseBuffer(context, durationSeconds = 1.5) {
  const sampleCount = Math.floor(context.sampleRate * durationSeconds);
  const buffer = context.createBuffer(1, sampleCount, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buffer;
}

/** @param {import("/sdk/console/audio.js").ConsoleAudio} [sdkAudio] */
export function createConsoleAudio(sdkAudio) {
  /** @type {AudioContext | null} */
  let context = null;
  /** @type {AudioBuffer | null} */
  let noiseBuffer = null;

  // Continuous loop handles
  /** @type {{ wind: AudioBufferSourceNode, windLfo: OscillatorNode, master: GainNode, motifInterval: ReturnType<typeof setInterval> } | null} */
  let ambientNodes = null;
  /** @type {{ noise: AudioBufferSourceNode, wail: OscillatorNode, tremolo: OscillatorNode, master: GainNode } | null} */
  let burnNodes = null;
  /** @type {{ osc: OscillatorNode, master: GainNode } | null} */
  let chargeNodes = null;

  function ensureContext() {
    context = sdkAudio ? sdkAudio.getContext() : context;
    if (!context) {
      context = createAudioContext();
    }
    if (context && !noiseBuffer) {
      noiseBuffer = createNoiseBuffer(context, 2.0);
    }
    if (context && context.state === "suspended") {
      context.resume().catch(() => { });
    }
    return context;
  }

  /**
   * @param {AudioContext} ctx
   * @returns {AudioNode}
   */
  const getOutput = (ctx) =>
    (sdkAudio ? sdkAudio.getMasterGain() : null) ?? ctx.destination;

  function unlock() {
    ensureContext();
  }

  /**
   * @param {number} freqStart
   * @param {number} freqEnd
   * @param {number} duration
   * @param {OscillatorType} [type]
   * @param {number} [volume]
   * @param {number} [delay]
   */
  function playTone(
    freqStart,
    freqEnd,
    duration,
    type = "sine",
    volume = 0.2,
    delay = 0
  ) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freqStart, now);
    if (freqEnd !== freqStart) {
      osc.frequency.exponentialRampToValueAtTime(
        Math.max(20, freqEnd),
        now + duration
      );
    }
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain);
    gain.connect(getOutput(ctx));
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  /** @param {number} number */
  function playCountdown(number) {
    const pitch = number === 1 ? 660 : number === 2 ? 550 : 440;
    playTone(pitch, pitch, 0.14, "triangle", 0.22);
  }

  function playMatchStart() {
    playTone(220, 110, 0.7, "sawtooth", 0.16);
    playTone(523.25, 783.99, 0.35, "triangle", 0.22);
    playTone(880, 880, 0.4, "sine", 0.18, 0.08);
  }

  /** @param {boolean} on */
  function playFlashlight(on) {
    const ctx = ensureContext();
    if (!ctx || !noiseBuffer) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.setValueAtTime(on ? 2400 : 1400, now);
    filter.Q.setValueAtTime(4, now);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.18, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(getOutput(ctx));
    source.start(now);
    source.stop(now + 0.05);
  }

  function playCaught() {
    // Classic wobbly theremin ghost shriek ("oooOOO-AAH!") + scare sting
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Vibrato LFO for spooky ghostly wobble
    const vibrato = ctx.createOscillator();
    const vibratoGain = ctx.createGain();
    vibrato.frequency.setValueAtTime(13, now);
    vibratoGain.gain.setValueAtTime(42, now);

    // Main ghostly voice (bandpass-filtered sawtooth for vocal formant feel)
    const voice = ctx.createOscillator();
    voice.type = "sawtooth";
    voice.frequency.setValueAtTime(340, now);
    voice.frequency.exponentialRampToValueAtTime(760, now + 0.14);
    voice.frequency.exponentialRampToValueAtTime(260, now + 0.58);

    const formant = ctx.createBiquadFilter();
    formant.type = "bandpass";
    formant.frequency.setValueAtTime(950, now);
    formant.frequency.exponentialRampToValueAtTime(1600, now + 0.16);
    formant.frequency.exponentialRampToValueAtTime(600, now + 0.58);
    formant.Q.setValueAtTime(3.2, now);

    const voiceGain = ctx.createGain();
    voiceGain.gain.setValueAtTime(0.0001, now);
    voiceGain.gain.linearRampToValueAtTime(0.28, now + 0.04);
    voiceGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);

    vibrato.connect(vibratoGain);
    vibratoGain.connect(voice.frequency);
    voice.connect(formant);
    formant.connect(voiceGain);
    voiceGain.connect(getOutput(ctx));

    vibrato.start(now);
    voice.start(now);
    vibrato.stop(now + 0.62);
    voice.stop(now + 0.62);

    // Subtle horror chord hit underneath
    playTone(155.56, 146.83, 0.35, "triangle", 0.18, 0.02);
    playTone(220, 207.65, 0.35, "triangle", 0.14, 0.02);
  }

  function playRevive() {
    // Warm ascending sparkle arpeggio
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, i) => {
      playTone(freq, freq, 0.22, "triangle", 0.18, i * 0.075);
    });
  }

  /**
   * @param {{
   *   snapFreq?: number,
   *   rumbleFreq?: number,
   *   snapVolume?: number,
   *   rumbleVolume?: number,
   *   rumbleDuration?: number,
   * }} options
   */
  function playThunderCrack({
    snapFreq = 4200,
    rumbleFreq = 260,
    snapVolume = 0.45,
    rumbleVolume = 0.4,
    rumbleDuration = 1.1,
  }) {
    const ctx = ensureContext();
    if (!ctx || !noiseBuffer) return;
    const now = ctx.currentTime;

    // 1. Sharp lightning snap/crack
    const snap = ctx.createBufferSource();
    snap.buffer = noiseBuffer;
    const snapFilter = ctx.createBiquadFilter();
    snapFilter.type = "bandpass";
    snapFilter.frequency.setValueAtTime(snapFreq, now);
    snapFilter.frequency.exponentialRampToValueAtTime(600, now + 0.14);
    snapFilter.Q.setValueAtTime(1.4, now);
    const snapGain = ctx.createGain();
    snapGain.gain.setValueAtTime(snapVolume, now);
    snapGain.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    snap.connect(snapFilter);
    snapFilter.connect(snapGain);
    snapGain.connect(getOutput(ctx));
    snap.start(now);
    snap.stop(now + 0.18);

    // 2. Rolling thunder rumble tail
    const rumble = ctx.createBufferSource();
    rumble.buffer = noiseBuffer;
    const rumbleFilter = ctx.createBiquadFilter();
    rumbleFilter.type = "lowpass";
    rumbleFilter.frequency.setValueAtTime(rumbleFreq, now + 0.03);
    rumbleFilter.frequency.exponentialRampToValueAtTime(
      55,
      now + rumbleDuration
    );
    const rumbleGain = ctx.createGain();
    rumbleGain.gain.setValueAtTime(0.001, now);
    rumbleGain.gain.linearRampToValueAtTime(rumbleVolume, now + 0.04);
    rumbleGain.gain.exponentialRampToValueAtTime(
      rumbleVolume * 0.45,
      now + rumbleDuration * 0.45
    );
    rumbleGain.gain.exponentialRampToValueAtTime(0.001, now + rumbleDuration);
    rumble.connect(rumbleFilter);
    rumbleFilter.connect(rumbleGain);
    rumbleGain.connect(getOutput(ctx));
    rumble.start(now);
    rumble.stop(now + rumbleDuration + 0.05);
  }

  function playZoneSpawn() {
    // Crisp high lightning crack when the ghost releases the charge
    playThunderCrack({
      snapFreq: 5200,
      rumbleFreq: 380,
      snapVolume: 0.48,
      rumbleVolume: 0.32,
      rumbleDuration: 0.75,
    });
  }

  function playChargeCancel() {
    // Soft power-down fizzle if ghost releases before fully charged
    playTone(260, 110, 0.18, "triangle", 0.12);
  }

  function playZoneActivate() {
    // Massive close-range thunderclap boom when the zones become deadly
    playThunderCrack({
      snapFreq: 3400,
      rumbleFreq: 240,
      snapVolume: 0.65,
      rumbleVolume: 0.58,
      rumbleDuration: 1.4,
    });
    // Extra deep sub-bass punch right on impact
    playTone(110, 28, 0.38, "sine", 0.45);
  }

  function playBatteryDrain() {
    // Quick electrical power-down zap
    playTone(720, 120, 0.26, "square", 0.14);
    playTone(480, 90, 0.22, "sawtooth", 0.12, 0.06);
  }

  function playThunder() {
    const ctx = ensureContext();
    if (!ctx || !noiseBuffer) return;
    const now = ctx.currentTime;
    const source = ctx.createBufferSource();
    source.buffer = noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(320, now);
    filter.frequency.exponentialRampToValueAtTime(70, now + 0.9);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.01, now);
    gain.gain.linearRampToValueAtTime(0.28, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
    source.connect(filter);
    filter.connect(gain);
    gain.connect(getOutput(ctx));
    source.start(now);
    source.stop(now + 1.0);
  }

  /** @param {MatchWinner} winner */
  function playWin(winner) {
    if (winner === "seekers") {
      // Heroic victory fanfare
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((freq, i) => {
        playTone(
          freq,
          freq,
          i === notes.length - 1 ? 0.65 : 0.2,
          "triangle",
          0.22,
          i * 0.11
        );
      });
    } else if (winner === "ghost") {
      // Sinister descending spooky organ / laugh
      const notes = [440, 415.3, 392, 349.23, 277.18];
      notes.forEach((freq, i) => {
        playTone(
          freq,
          freq * 0.96,
          i === notes.length - 1 ? 0.7 : 0.18,
          "sawtooth",
          0.16,
          i * 0.12
        );
      });
    } else {
      playTone(392, 330, 0.4, "triangle", 0.18);
      playTone(330, 261.63, 0.5, "triangle", 0.18, 0.25);
    }
  }

  // Haunted mansion ambience: soft drafty night wind + sparse creepy music-box notes
  /** @param {boolean} active */
  function setAmbient(active) {
    if (active && !ambientNodes) {
      const ctx = ensureContext();
      if (!ctx || !noiseBuffer) return;
      const now = ctx.currentTime;

      // Soft howling night wind
      const wind = ctx.createBufferSource();
      wind.buffer = noiseBuffer;
      wind.loop = true;

      const windFilter = ctx.createBiquadFilter();
      windFilter.type = "bandpass";
      windFilter.frequency.setValueAtTime(340, now);
      windFilter.Q.setValueAtTime(4.5, now);

      const windLfo = ctx.createOscillator();
      const windLfoGain = ctx.createGain();
      windLfo.type = "sine";
      windLfo.frequency.setValueAtTime(0.14, now);
      windLfoGain.gain.setValueAtTime(160, now);
      windLfo.connect(windLfoGain);
      windLfoGain.connect(windFilter.frequency);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(0.055, now + 1.4);

      wind.connect(windFilter);
      windFilter.connect(master);
      master.connect(getOutput(ctx));

      wind.start(now);
      windLfo.start(now);

      // Cohesive low-register D-diminished / harmonic-minor phrases (all in B3–G#4)
      // Same hypnotic 7-even-notes + 1-rest pulse as the original motif (~55s full cycle)
      const phrases = [
        // 1. Original motif (D4 F4 G#4 F4 C#4 E4 D4)
        { bass: 146.83, notes: [293.66, 349.23, 415.3, 349.23, 277.18, 329.63, 293.66, 0] },
        // 2. Chromatic tritone lean (D4 Eb4 G#4 G4 F4 C#4 D4)
        { bass: 146.83, notes: [293.66, 311.13, 415.3, 392.0, 349.23, 277.18, 293.66, 0] },
        // 3. Low diminished sway (D4 F4 B3 C#4 E4 G4 F4)
        { bass: 138.59, notes: [293.66, 349.23, 246.94, 277.18, 329.63, 392.0, 349.23, 0] },
        // 4. Slow descending creep (G#4 G4 F4 E4 C#4 E4 D4)
        { bass: 146.83, notes: [415.3, 392.0, 349.23, 329.63, 277.18, 329.63, 293.66, 0] },
        // 5. Close dissonant neighbor (C#4 D4 F4 E4 G#4 F4 E4)
        { bass: 110.0, notes: [277.18, 293.66, 349.23, 329.63, 415.3, 349.23, 329.63, 0] },
        // 6. Low brooding cadence (F4 E4 C#4 B3 C#4 E4 D4)
        { bass: 146.83, notes: [349.23, 329.63, 277.18, 246.94, 277.18, 329.63, 293.66, 0] },
      ];

      let phraseIndex = 0;
      let noteIndex = 0;

      const motifInterval = setInterval(() => {
        if (!ambientNodes || !context) return;
        const phrase = phrases[phraseIndex];

        // Soft low bass tone on beat 1 of each phrase
        if (noteIndex === 0 && phrase.bass) {
          playTone(phrase.bass, phrase.bass * 0.994, 2.4, "sine", 0.022);
        }

        const note = phrase.notes[noteIndex];
        noteIndex++;
        if (note > 0) {
          playTone(note, note * 0.995, 0.88, "sine", 0.035);
          playTone(note * 2, note * 1.99, 0.45, "triangle", 0.013, 0.02);
        }

        if (noteIndex >= phrase.notes.length) {
          noteIndex = 0;
          phraseIndex = (phraseIndex + 1) % phrases.length;
        }
      }, 1150);

      ambientNodes = { wind, windLfo, master, motifInterval };
    } else if (!active && ambientNodes) {
      const ctx = context;
      const nodes = ambientNodes;
      ambientNodes = null;
      clearInterval(nodes.motifInterval);
      if (ctx) {
        const now = ctx.currentTime;
        nodes.master.gain.cancelScheduledValues(now);
        nodes.master.gain.linearRampToValueAtTime(0.0001, now + 0.4);
        setTimeout(() => {
          try {
            nodes.wind.stop();
            nodes.windLfo.stop();
          } catch {
            // ignore
          }
        }, 450);
      }
    }
  }

  // Continuous ghost burning panic wail + light sizzle
  /** @param {boolean} active */
  function setBurning(active) {
    if (active && !burnNodes) {
      const ctx = ensureContext();
      if (!ctx || !noiseBuffer) return;
      const now = ctx.currentTime;

      // Soft electrical sizzle
      const noise = ctx.createBufferSource();
      noise.buffer = noiseBuffer;
      noise.loop = true;

      const noiseFilter = ctx.createBiquadFilter();
      noiseFilter.type = "highpass";
      noiseFilter.frequency.setValueAtTime(3200, now);

      const noiseGain = ctx.createGain();
      noiseGain.gain.setValueAtTime(0.045, now);

      // Quivering ghost shriek voice
      const wail = ctx.createOscillator();
      wail.type = "triangle";
      wail.frequency.setValueAtTime(590, now);

      const tremolo = ctx.createOscillator();
      const tremoloGain = ctx.createGain();
      tremolo.frequency.setValueAtTime(16, now);
      tremoloGain.gain.setValueAtTime(65, now);
      tremolo.connect(tremoloGain);
      tremoloGain.connect(wail.frequency);

      const wailGain = ctx.createGain();
      wailGain.gain.setValueAtTime(0.11, now);

      const master = ctx.createGain();
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(1.0, now + 0.07);

      noise.connect(noiseFilter);
      noiseFilter.connect(noiseGain);
      noiseGain.connect(master);

      wail.connect(wailGain);
      wailGain.connect(master);
      master.connect(getOutput(ctx));

      noise.start(now);
      wail.start(now);
      tremolo.start(now);
      burnNodes = { noise, wail, tremolo, master };
    } else if (!active && burnNodes) {
      const ctx = context;
      const nodes = burnNodes;
      burnNodes = null;
      if (ctx) {
        const now = ctx.currentTime;
        nodes.master.gain.cancelScheduledValues(now);
        nodes.master.gain.linearRampToValueAtTime(0.0001, now + 0.1);
        setTimeout(() => {
          try {
            nodes.noise.stop();
            nodes.wail.stop();
            nodes.tremolo.stop();
          } catch {
            // ignore
          }
        }, 120);
      }
    }
  }

  // Continuous ghost charge-up hum (pitch rises with progress 0..1)
  /**
   * @param {number} progress
   * @param {boolean} ready
   */
  function setCharging(progress, ready) {
    const active = progress > 0;
    if (active && !chargeNodes) {
      const ctx = ensureContext();
      if (!ctx) return;
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const master = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(140, now);
      master.gain.setValueAtTime(0.0001, now);
      master.gain.linearRampToValueAtTime(0.12, now + 0.1);
      osc.connect(master);
      master.connect(getOutput(ctx));
      osc.start(now);
      chargeNodes = { osc, master };
    } else if (active && chargeNodes && context) {
      const targetFreq = ready ? 520 : 140 + progress * 340;
      chargeNodes.osc.frequency.setTargetAtTime(
        targetFreq,
        context.currentTime,
        0.05
      );
    } else if (!active && chargeNodes) {
      const ctx = context;
      const nodes = chargeNodes;
      chargeNodes = null;
      if (ctx) {
        const now = ctx.currentTime;
        nodes.master.gain.cancelScheduledValues(now);
        nodes.master.gain.linearRampToValueAtTime(0.0001, now + 0.1);
        setTimeout(() => {
          try {
            nodes.osc.stop();
          } catch {
            // ignore
          }
        }, 120);
      }
    }
  }

  function stopAllLoops() {
    setAmbient(false);
    setBurning(false);
    setCharging(0, false);
  }

  return {
    unlock,
    playCountdown,
    playMatchStart,
    playFlashlight,
    playCaught,
    playRevive,
    playZoneSpawn,
    playChargeCancel,
    playZoneActivate,
    playBatteryDrain,
    playThunder,
    playWin,
    setAmbient,
    setBurning,
    setCharging,
    stopAllLoops,
  };
}

/**
 * Lightweight phone audio for Seekers (dynamic proximity heartbeat + caught sting).
 */
export function createControllerAudio() {
  /** @type {AudioContext | null} */
  let context = null;
  let lastHeartbeatAt = 0;
  /**
   * @param {AudioContext} ctx
   * @returns {AudioNode}
   */
  const getOutput = (ctx) => ctx.destination;

  function ensureContext() {
    if (!context) {
      context = createAudioContext();
    }
    if (context && context.state === "suspended") {
      context.resume().catch(() => { });
    }
    return context;
  }

  window.addEventListener("pointerdown", ensureContext, { passive: true });
  window.addEventListener("touchstart", ensureContext, { passive: true });

  /**
   * @param {number} volume
   * @param {number} [delay]
   */
  function playThump(volume, delay = 0) {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(92, now);
    osc.frequency.exponentialRampToValueAtTime(38, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(volume, now + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
    osc.connect(gain);
    gain.connect(getOutput(ctx));
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /** @param {number} proximity */
  function updateProximity(proximity) {
    if (proximity <= 0.06) return;
    const now = performance.now();
    // Beat interval speeds up from 1100ms (far) to 320ms (right next to you)
    const intervalMs = 1100 - proximity * 780;
    if (now - lastHeartbeatAt >= intervalMs) {
      lastHeartbeatAt = now;
      const volume = Math.min(0.45, 0.08 + proximity * 0.34);
      playThump(volume, 0);
      playThump(volume * 0.65, 0.15);
    }
  }

  function playCaught() {
    const ctx = ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sawtooth";
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(140, now + 0.35);
    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.38);
    osc.connect(gain);
    gain.connect(getOutput(ctx));
    osc.start(now);
    osc.stop(now + 0.4);
  }

  return {
    unlock: ensureContext,
    updateProximity,
    playCaught,
  };
}
