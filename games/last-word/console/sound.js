/**
 * 1970s Studio Game Show Web Audio synthesizer for Last Word.
 * @param {import("/sdk/console/audio.js").ConsoleAudio} consoleAudio
 */
export function createLastWordAudio(consoleAudio) {
  /**
   * @param {number} frequency
   * @param {number} durationSeconds
   * @param {{
   *   type?: OscillatorType;
   *   volume?: number;
   *   startOffset?: number;
   *   slideTo?: number;
   *   attackSeconds?: number;
   *   lowpassFrequency?: number;
   * }} [options]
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
    const attackSeconds = options.attackSeconds ?? 0.012;
    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.exponentialRampToValueAtTime(
      peakVolume,
      startTime + attackSeconds
    );
    gainNode.gain.exponentialRampToValueAtTime(
      0.0001,
      startTime + durationSeconds
    );

    if (typeof options.lowpassFrequency === "number") {
      const filter = context.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.setValueAtTime(options.lowpassFrequency, startTime);
      oscillator.connect(filter);
      filter.connect(gainNode);
    } else {
      oscillator.connect(gainNode);
    }

    gainNode.connect(masterGain);
    oscillator.start(startTime);
    oscillator.stop(startTime + durationSeconds + 0.03);
  }

  return {
    // Classic bright studio bell ding on each new answer
    playWordAccepted() {
      playTone(880, 0.22, { type: "sine", volume: 0.16, attackSeconds: 0.004 });
      playTone(1760, 0.16, { type: "triangle", volume: 0.08, attackSeconds: 0.004 });
      playTone(1318.5, 0.18, {
        type: "sine",
        volume: 0.1,
        startOffset: 0.045,
        attackSeconds: 0.004,
      });
    },
    // Dramatic studio klaxon double-tone when a word is called
    playChallengeCalled() {
      playTone(587.33, 0.14, {
        type: "sawtooth",
        volume: 0.12,
        lowpassFrequency: 1800,
      });
      playTone(880, 0.14, {
        type: "triangle",
        volume: 0.1,
        startOffset: 0.12,
      });
      playTone(587.33, 0.24, {
        type: "sawtooth",
        volume: 0.13,
        startOffset: 0.24,
        lowpassFrequency: 1600,
      });
    },
    // Tactile podium button chime when a vote arrives
    playVoteCast() {
      playTone(660, 0.07, { type: "triangle", volume: 0.09, attackSeconds: 0.005 });
    },
    // Upbeat 1970s game-show organ/bell chime when the word counts
    playChallengeValid() {
      const notes = [523.25, 659.25, 783.99, 1046.5];
      notes.forEach((frequency, index) => {
        playTone(frequency, index === notes.length - 1 ? 0.36 : 0.14, {
          type: "triangle",
          volume: 0.16,
          startOffset: index * 0.075,
        });
        playTone(frequency * 2, index === notes.length - 1 ? 0.28 : 0.1, {
          type: "sine",
          volume: 0.06,
          startOffset: index * 0.075,
        });
      });
    },
    // Iconic low analog game-show wrong-answer buzzer ("BZZZT!")
    playChallengeRejected() {
      playTone(116, 0.42, {
        type: "sawtooth",
        volume: 0.15,
        lowpassFrequency: 640,
        slideTo: 108,
      });
      playTone(122, 0.42, {
        type: "square",
        volume: 0.1,
        lowpassFrequency: 560,
        slideTo: 112,
      });
    },
    // Crisp quiz-show studio clock tick past 10 points
    playDangerTick(urgent = false) {
      playTone(urgent ? 1120 : 880, 0.045, {
        type: "triangle",
        volume: urgent ? 0.1 : 0.065,
        attackSeconds: 0.003,
      });
    },
    // Warm brass pip during the 5-second lockout countdown
    playLockoutTick() {
      playTone(740, 0.055, { type: "sine", volume: 0.08, attackSeconds: 0.004 });
    },
    // Jubilant 1970s brass/organ game-show win fanfare
    playRoundWin() {
      const melody = [
        { frequency: 523.25, offset: 0, duration: 0.14 },
        { frequency: 659.25, offset: 0.1, duration: 0.14 },
        { frequency: 783.99, offset: 0.2, duration: 0.16 },
        { frequency: 1046.5, offset: 0.32, duration: 0.52 },
      ];
      for (const note of melody) {
        playTone(note.frequency, note.duration, {
          type: "sawtooth",
          volume: 0.11,
          startOffset: note.offset,
          lowpassFrequency: 2100,
        });
        playTone(note.frequency * 2, note.duration * 0.85, {
          type: "triangle",
          volume: 0.09,
          startOffset: note.offset,
        });
      }
      // Warm brass harmony on final hit
      playTone(659.25, 0.5, {
        type: "triangle",
        volume: 0.1,
        startOffset: 0.32,
      });
      playTone(783.99, 0.5, {
        type: "triangle",
        volume: 0.1,
        startOffset: 0.32,
      });
    },
  };
}
