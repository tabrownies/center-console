/**
 * Energetic electric-blue party-show Web Audio synthesizer + multi-mood
 * studio background music for Blufftionary.
 *
 * @typedef {"lobby" | "thinking" | "voting" | "suspense"} MusicMood
 * @param {import("/sdk/console/audio.js").ConsoleAudio} consoleAudio
 */
export function createBlufftionaryAudio(consoleAudio) {
  /** @type {Record<string, number>} */
  const NOTE_FREQUENCIES = {
    C2: 65.41,
    D2: 73.42,
    E2: 82.41,
    F2: 87.31,
    G2: 98.0,
    A2: 110.0,
    Bb2: 116.54,
    B2: 123.47,
    C3: 130.81,
    D3: 146.83,
    Eb3: 155.56,
    E3: 164.81,
    F3: 174.61,
    Fs3: 185.0,
    G3: 196.0,
    Ab3: 207.65,
    A3: 220.0,
    Bb3: 233.08,
    B3: 246.94,
    C4: 261.63,
    D4: 293.66,
    Eb4: 311.13,
    E4: 329.63,
    F4: 349.23,
    Fs4: 369.99,
    G4: 392.0,
    Ab4: 415.3,
    A4: 440.0,
    Bb4: 466.16,
    B4: 493.88,
    C5: 523.25,
    D5: 587.33,
    Eb5: 622.25,
    E5: 659.25,
    F5: 698.46,
    G5: 783.99,
    A5: 880.0,
  };

  /** @type {AudioBuffer | null} */
  let cachedNoiseBuffer = null;

  /**
   * @param {AudioContext} context
   * @returns {AudioBuffer}
   */
  function getNoiseBuffer(context) {
    if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === context.sampleRate) {
      return cachedNoiseBuffer;
    }
    const sampleLength = Math.floor(context.sampleRate * 0.25);
    const buffer = context.createBuffer(1, sampleLength, context.sampleRate);
    const channelData = buffer.getChannelData(0);
    for (let index = 0; index < sampleLength; index += 1) {
      channelData[index] = Math.random() * 2 - 1;
    }
    cachedNoiseBuffer = buffer;
    return buffer;
  }

  /**
   * @param {number} frequency
   * @param {number} durationSeconds
   * @param {{ type?: OscillatorType; volume?: number; startOffset?: number; slideTo?: number; attackSeconds?: number; filterFrequency?: number }} [options]
   */
  function playTone(frequency, durationSeconds, options = {}) {
    const context = consoleAudio.getContext();
    const masterGain = consoleAudio.getMasterGain();
    if (!context || !masterGain || consoleAudio.isMuted()) {
      return;
    }

    const startTime = context.currentTime + (options.startOffset ?? 0);
    const oscillator = context.createOscillator();
    const gainNode = context.createGain();
    oscillator.type = options.type ?? "triangle";
    oscillator.frequency.setValueAtTime(frequency, startTime);
    if (typeof options.slideTo === "number") {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(40, options.slideTo),
        startTime + durationSeconds
      );
    }

    const peakVolume = options.volume ?? 0.16;
    const attackSeconds = options.attackSeconds ?? 0.015;
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.exponentialRampToValueAtTime(
      peakVolume,
      startTime + attackSeconds
    );
    gainNode.gain.exponentialRampToValueAtTime(
      0.0001,
      startTime + durationSeconds
    );

    if (typeof options.filterFrequency === "number") {
      const filterNode = context.createBiquadFilter();
      filterNode.type = "lowpass";
      filterNode.frequency.setValueAtTime(options.filterFrequency, startTime);
      oscillator.connect(filterNode);
      filterNode.connect(gainNode);
    } else {
      oscillator.connect(gainNode);
    }

    gainNode.connect(masterGain);
    oscillator.start(startTime);
    oscillator.stop(startTime + durationSeconds + 0.03);
  }

  /**
   * Soft brushed percussion tick for the background groove.
   * @param {number} durationSeconds
   * @param {number} volume
   * @param {number} highpassFrequency
   */
  function playBrushedPercussion(durationSeconds, volume, highpassFrequency) {
    const context = consoleAudio.getContext();
    const masterGain = consoleAudio.getMasterGain();
    if (!context || !masterGain || consoleAudio.isMuted()) {
      return;
    }

    const startTime = context.currentTime;
    const source = context.createBufferSource();
    source.buffer = getNoiseBuffer(context);

    const filter = context.createBiquadFilter();
    filter.type = "highpass";
    filter.frequency.setValueAtTime(highpassFrequency, startTime);

    const gainNode = context.createGain();
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.exponentialRampToValueAtTime(volume, startTime + 0.004);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + durationSeconds);

    source.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(masterGain);
    source.start(startTime);
    source.stop(startTime + durationSeconds + 0.02);
  }

  /**
   * Play a warm electric-piano chord pad.
   * @param {string[]} noteNames
   * @param {number} durationSeconds
   * @param {number} volume
   */
  function playChord(noteNames, durationSeconds, volume) {
    for (const noteName of noteNames) {
      const frequency = NOTE_FREQUENCIES[noteName];
      if (!frequency) continue;
      playTone(frequency, durationSeconds, {
        type: "triangle",
        volume,
        attackSeconds: 0.025,
        filterFrequency: 1400,
      });
    }
  }

  // 8-bar (64 eighth-note steps) bouncy thinking-funk progression
  const THINKING_CHORDS = [
    ["F3", "A3", "C4", "E4"], // Bar 1: Fmaj7
    ["G3", "B3", "D4", "E4"], // Bar 2: G6
    ["E3", "G3", "B3", "D4"], // Bar 3: Em7
    ["A3", "C4", "E4", "G4"], // Bar 4: Am7
    ["D3", "F3", "A3", "C4"], // Bar 5: Dm7
    ["G3", "B3", "D4", "F4"], // Bar 6: G7
    ["C3", "E3", "G3", "B3"], // Bar 7: Cmaj7
    ["C3", "E3", "G3", "A3"], // Bar 8: C6
  ];

  const THINKING_BASS = [
    "F2", null, null, "C3", null, "F2", null, "A2",
    "G2", null, null, "D3", null, "G2", null, "B2",
    "E2", null, null, "B2", null, "E2", null, "G2",
    "A2", null, null, "E3", null, "A2", "G2", null,
    "D2", null, null, "A2", null, "D2", null, "F2",
    "G2", null, null, "D3", null, "B2", null, "G2",
    "C2", null, null, "G2", null, "C3", null, "E2",
    "C2", null, "E2", null, "G2", null, "A2", null,
  ];

  // Sparse, playful marimba melody across all 8 bars so it breathes and never drones
  const THINKING_MELODY = [
    "A4", null, "C5", null, null, "E5", null, null,
    "D5", null, "B4", null, "G4", null, null, null,
    "B4", null, "D5", null, null, "G4", null, null,
    "E5", null, "C5", null, "A4", null, null, null,
    "F4", null, "A4", null, "C5", null, "E5", null,
    "D5", null, null, "B4", "G4", null, "F4", null,
    "E4", null, "G4", null, "B4", null, "D5", null,
    "C5", null, null, null, "G4", null, null, null,
  ];

  // 8-bar upbeat quirky game-show groove for reading & voting
  const VOTING_CHORDS = [
    ["C3", "E3", "G3", "Bb3"], // Bar 1: C7
    ["C3", "E3", "G3", "A3"],  // Bar 2: C6
    ["F3", "A3", "C4", "Eb4"], // Bar 3: F7
    ["F3", "A3", "C4", "D4"],  // Bar 4: F6
    ["G3", "B3", "D4", "F4"],  // Bar 5: G7
    ["F3", "A3", "C4", "Eb4"], // Bar 6: F7
    ["C3", "E3", "G3", "Bb3"], // Bar 7: C7
    ["G3", "B3", "D4", "F4"],  // Bar 8: G7 turnaround
  ];

  const VOTING_BASS = [
    "C2", null, "E2", null, "G2", null, "A2", null,
    "C2", null, "G2", null, "Bb2", null, "A2", "G2",
    "F2", null, "A2", null, "C3", null, "D3", null,
    "F2", null, "C3", null, "Eb3", null, "D3", "C3",
    "G2", null, "B2", null, "D3", null, "F3", null,
    "F2", null, "A2", null, "C3", null, "A2", null,
    "C2", null, "E2", null, "G2", null, "A2", "Bb2",
    "G2", null, "D3", null, "B2", null, "G2", null,
  ];

  const VOTING_MELODY = [
    "G4", null, "E4", "G4", null, "Bb4", null, null,
    "A4", null, "G4", null, "E4", null, null, null,
    "C5", null, "A4", "C5", null, "Eb5", null, null,
    "D5", null, "C5", null, "A4", null, null, null,
    "D5", null, "B4", null, "G4", null, "F4", null,
    "C5", null, "A4", null, "F4", null, null, null,
    "E4", "G4", null, "C5", null, "Bb4", "A4", null,
    "G4", null, "B4", null, "D5", null, null, null,
  ];

  /** @type {MusicMood} */
  let currentMood = "lobby";
  let isMusicRunning = false;
  let stepIndex = 0;
  /** @type {ReturnType<typeof setTimeout> | null} */
  let musicTimer = null;

  function getStepDurationMilliseconds() {
    if (currentMood === "voting") {
      return 250; // ~120 BPM eighth-notes
    }
    if (currentMood === "suspense") {
      return 285; // ~105 BPM eighth-notes
    }
    return 275; // ~109 BPM eighth-notes for lobby & thinking
  }

  function playMusicStep() {
    const context = consoleAudio.getContext();
    if (!context || context.state !== "running" || consoleAudio.isMuted()) {
      return;
    }

    const barIndex = Math.floor(stepIndex / 8) % 8;
    const stepInBar = stepIndex % 8;

    if (currentMood === "suspense") {
      // Gentle dramatic bass pulse + crisp hi-hat shimmer during reveals
      if (stepInBar === 0 || stepInBar === 4) {
        const bassNote = barIndex % 2 === 0 ? "C2" : "G2";
        playTone(NOTE_FREQUENCIES[bassNote], 0.24, {
          type: "triangle",
          volume: 0.055,
          filterFrequency: 420,
        });
      }
      if (stepInBar === 2 || stepInBar === 6) {
        playBrushedPercussion(0.035, 0.022, 6500);
      }
      if (stepInBar === 0 && barIndex % 2 === 0) {
        playChord(["C3", "Eb3", "G3"], 0.9, 0.018);
      }
      return;
    }

    if (currentMood === "voting") {
      // Upbeat studio quiz-show groove
      const bassName = VOTING_BASS[stepIndex % VOTING_BASS.length];
      if (bassName) {
        playTone(NOTE_FREQUENCIES[bassName], 0.21, {
          type: "triangle",
          volume: 0.055,
          filterFrequency: 520,
        });
      }

      // Syncopated chord comping
      if (stepInBar === 0 || stepInBar === 3 || stepInBar === 6) {
        playChord(VOTING_CHORDS[barIndex], 0.24, 0.02);
      }

      // Playful bell melody
      const melodyName = VOTING_MELODY[stepIndex % VOTING_MELODY.length];
      if (melodyName) {
        playTone(NOTE_FREQUENCIES[melodyName], 0.22, {
          type: "sine",
          volume: 0.038,
          attackSeconds: 0.008,
        });
      }

      // Crisp off-beat brushed hat + subtle rim
      if (stepInBar % 2 === 1) {
        playBrushedPercussion(0.03, 0.02, 7200);
      } else if (stepInBar === 2 || stepInBar === 6) {
        playBrushedPercussion(0.05, 0.025, 3200);
      }
      return;
    }

    // "lobby" and "thinking" — warm, bouncy electric-piano groove
    const isLobby = currentMood === "lobby";
    const moodGainScale = isLobby ? 0.8 : 1.0;

    const bassName = THINKING_BASS[stepIndex % THINKING_BASS.length];
    if (bassName) {
      playTone(NOTE_FREQUENCIES[bassName], 0.28, {
        type: "triangle",
        volume: 0.052 * moodGainScale,
        filterFrequency: 460,
      });
    }

    if (stepInBar === 0 || stepInBar === 5) {
      playChord(
        THINKING_CHORDS[barIndex],
        stepInBar === 0 ? 0.72 : 0.34,
        0.021 * moodGainScale
      );
    }

    // Play melody during thinking (and softer every other cycle in lobby)
    const melodyName = THINKING_MELODY[stepIndex % THINKING_MELODY.length];
    if (melodyName && (!isLobby || stepIndex % 128 < 64)) {
      playTone(NOTE_FREQUENCIES[melodyName], 0.26, {
        type: "sine",
        volume: 0.036 * moodGainScale,
        attackSeconds: 0.01,
      });
    }

    if (stepInBar === 2 || stepInBar === 6) {
      playBrushedPercussion(0.035, 0.018 * moodGainScale, 6800);
    }
  }

  function scheduleNextStep() {
    if (!isMusicRunning) {
      return;
    }
    playMusicStep();
    stepIndex = (stepIndex + 1) % 128;
    musicTimer = setTimeout(scheduleNextStep, getStepDurationMilliseconds());
  }

  /**
   * @param {MusicMood} [mood]
   */
  function startMusic(mood) {
    if (mood) {
      currentMood = mood;
    }
    if (isMusicRunning) {
      return;
    }
    isMusicRunning = true;
    stepIndex = 0;
    scheduleNextStep();
  }

  /**
   * @param {MusicMood} mood
   */
  function setMusicMood(mood) {
    if (currentMood === mood && isMusicRunning) {
      return;
    }
    currentMood = mood;
    if (!isMusicRunning) {
      startMusic(mood);
    }
  }

  function stopMusic() {
    isMusicRunning = false;
    if (musicTimer) {
      clearTimeout(musicTimer);
      musicTimer = null;
    }
  }

  return {
    startMusic,
    setMusicMood,
    stopMusic,
    playWordPop() {
      playTone(330, 0.1, { type: "triangle", volume: 0.16, slideTo: 523.25 });
      playTone(659.25, 0.18, { type: "triangle", volume: 0.18, startOffset: 0.08 });
    },
    playPlayerSubmitted() {
      playTone(587.33, 0.07, { type: "sine", volume: 0.11, slideTo: 783.99 });
    },
    playCardFlip() {
      playTone(440, 0.09, { type: "triangle", volume: 0.13, slideTo: 554.37 });
    },
    playVotingOpen() {
      playTone(440, 0.1, { type: "triangle", volume: 0.15 });
      playTone(554.37, 0.1, { type: "triangle", volume: 0.15, startOffset: 0.08 });
      playTone(659.25, 0.16, { type: "triangle", volume: 0.16, startOffset: 0.16 });
    },
    playVoteLocked() {
      playTone(698.46, 0.06, { type: "sine", volume: 0.11 });
    },
    playVoterSlam() {
      playTone(220, 0.09, { type: "sawtooth", volume: 0.11, slideTo: 150 });
      playTone(523.25, 0.08, { type: "triangle", volume: 0.13, startOffset: 0.04 });
    },
    playBluffReveal() {
      // Playful comedic "gotcha!" sting
      playTone(392, 0.1, { type: "sawtooth", volume: 0.12 });
      playTone(493.88, 0.1, { type: "sawtooth", volume: 0.12, startOffset: 0.09 });
      playTone(587.33, 0.18, { type: "triangle", volume: 0.16, startOffset: 0.18 });
      playTone(783.99, 0.2, { type: "triangle", volume: 0.16, startOffset: 0.27 });
    },
    /** @param {boolean} anyoneGuessedRight */
    playRealDefinitionReveal(anyoneGuessedRight) {
      if (anyoneGuessedRight) {
        const chord = [523.25, 659.25, 783.99, 1046.5];
        chord.forEach((note, index) => {
          playTone(note, 0.34, {
            type: "triangle",
            volume: 0.16,
            startOffset: index * 0.06,
          });
        });
      } else {
        playTone(349.23, 0.16, { type: "sawtooth", volume: 0.12, slideTo: 293.66 });
        playTone(261.63, 0.28, {
          type: "sawtooth",
          volume: 0.12,
          startOffset: 0.16,
          slideTo: 196,
        });
      }
    },
    playGameWin() {
      const fanfare = [523.25, 659.25, 783.99, 659.25, 1046.5];
      fanfare.forEach((note, index) => {
        playTone(note, index === fanfare.length - 1 ? 0.5 : 0.13, {
          type: "triangle",
          volume: 0.18,
          startOffset: index * 0.11,
        });
      });
    },
  };
}
