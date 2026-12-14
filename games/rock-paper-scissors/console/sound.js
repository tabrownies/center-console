/**
 * Pure Web Audio API synthesizer for Rock Paper Scissors.
 * Zero external asset files — routed through Center Console's `consoleClient.audio`.
 */

export function createSoundManager(consoleAudio) {
  let musicEnabled = true;
  let musicTimer = null;
  let musicStep = 0;
  let musicDucked = false;

  function getAudioNodes() {
    const context = consoleAudio.getContext();
    const masterGain = consoleAudio.getMasterGain();
    if (!context || !masterGain) return null;
    return { context, masterGain };
  }

  function playTone({
    frequency,
    endFrequency = frequency,
    duration = 0.14,
    type = "triangle",
    volume = 0.22,
    delay = 0,
  }) {
    const nodes = getAudioNodes();
    if (!nodes) return;
    const { context, masterGain } = nodes;
    const startTime = context.currentTime + delay;

    const oscillator = context.createOscillator();
    const gainNode = context.createGain();

    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, startTime);
    if (endFrequency !== frequency) {
      oscillator.frequency.exponentialRampToValueAtTime(
        Math.max(20, endFrequency),
        startTime + duration
      );
    }

    gainNode.gain.setValueAtTime(0.0001, startTime);
    gainNode.gain.linearRampToValueAtTime(volume, startTime + 0.012);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    oscillator.connect(gainNode);
    gainNode.connect(masterGain);

    oscillator.start(startTime);
    oscillator.stop(startTime + duration + 0.02);
  }

  function playNoiseBurst({
    duration = 0.12,
    volume = 0.18,
    filterFrequency = 1200,
    filterType = "bandpass",
    delay = 0,
  }) {
    const nodes = getAudioNodes();
    if (!nodes) return;
    const { context, masterGain } = nodes;
    const startTime = context.currentTime + delay;
    const bufferSize = Math.max(1, Math.floor(context.sampleRate * duration));
    const noiseBuffer = context.createBuffer(1, bufferSize, context.sampleRate);
    const channelData = noiseBuffer.getChannelData(0);
    for (let index = 0; index < bufferSize; index += 1) {
      channelData[index] = Math.random() * 2 - 1;
    }

    const noiseSource = context.createBufferSource();
    noiseSource.buffer = noiseBuffer;

    const filter = context.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(filterFrequency, startTime);

    const gainNode = context.createGain();
    gainNode.gain.setValueAtTime(volume, startTime);
    gainNode.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    noiseSource.connect(filter);
    filter.connect(gainNode);
    gainNode.connect(masterGain);

    noiseSource.start(startTime);
    noiseSource.stop(startTime + duration + 0.02);
  }

  function playRevealBeat(stepIndex, totalSteps, lizardSpockEnabled = false) {
    const isFinalBeat = stepIndex === totalSteps - 1;

    if (lizardSpockEnabled) {
      const frequencies = [261.63, 293.66, 329.63, 392.0, 523.25];
      const baseFrequency =
        frequencies[Math.min(stepIndex, frequencies.length - 1)];
      if (isFinalBeat) {
        playTone({ frequency: baseFrequency, duration: 0.34, type: "sawtooth", volume: 0.2 });
        playTone({ frequency: baseFrequency * 1.25, duration: 0.34, type: "triangle", volume: 0.18 });
        playTone({ frequency: baseFrequency * 1.5, duration: 0.38, type: "sine", volume: 0.2 });
        playNoiseBurst({ duration: 0.16, volume: 0.16, filterFrequency: 3200, filterType: "highpass" });
      } else {
        playTone({ frequency: baseFrequency, endFrequency: baseFrequency * 0.92, duration: 0.12, type: "triangle", volume: 0.24 });
        playTone({ frequency: 110, endFrequency: 65, duration: 0.09, type: "sine", volume: 0.24 });
      }
      return;
    }

    const frequencies = [261.63, 329.63, 392.0, 523.25];
    const baseFrequency =
      frequencies[Math.min(stepIndex, frequencies.length - 1)];
    if (isFinalBeat) {
      playTone({ frequency: baseFrequency, duration: 0.32, type: "sawtooth", volume: 0.2 });
      playTone({ frequency: baseFrequency * 1.25, duration: 0.32, type: "triangle", volume: 0.2 });
      playTone({ frequency: 130.81, endFrequency: 60, duration: 0.24, type: "sine", volume: 0.3 });
      playNoiseBurst({ duration: 0.18, volume: 0.18, filterFrequency: 2400, filterType: "highpass" });
    } else {
      playTone({ frequency: baseFrequency, duration: 0.12, type: "triangle", volume: 0.25 });
      playTone({ frequency: 120, endFrequency: 72, duration: 0.1, type: "sine", volume: 0.25 });
    }
  }

  function playKnockoutSound(animation) {
    switch (animation) {
      case "crush":
        playTone({ frequency: 150, endFrequency: 42, duration: 0.26, type: "sine", volume: 0.36 });
        playNoiseBurst({ duration: 0.18, volume: 0.26, filterFrequency: 520, filterType: "lowpass" });
        return;

      case "wrap":
        playNoiseBurst({ duration: 0.16, volume: 0.22, filterFrequency: 1800, filterType: "bandpass" });
        playTone({ frequency: 340, endFrequency: 520, duration: 0.12, type: "triangle", volume: 0.16, delay: 0.06 });
        return;

      case "snip":
        playNoiseBurst({ duration: 0.07, volume: 0.24, filterFrequency: 4800, filterType: "highpass" });
        playTone({ frequency: 1480, endFrequency: 920, duration: 0.09, type: "square", volume: 0.12 });
        playTone({ frequency: 1960, endFrequency: 1120, duration: 0.08, type: "triangle", volume: 0.12, delay: 0.05 });
        return;

      case "chomp":
        playTone({ frequency: 260, endFrequency: 95, duration: 0.1, type: "sawtooth", volume: 0.22 });
        playNoiseBurst({ duration: 0.09, volume: 0.22, filterFrequency: 900, filterType: "bandpass", delay: 0.06 });
        playTone({ frequency: 220, endFrequency: 80, duration: 0.1, type: "sawtooth", volume: 0.2, delay: 0.1 });
        return;

      case "poison":
        playTone({ frequency: 520, endFrequency: 240, duration: 0.26, type: "sine", volume: 0.2 });
        playTone({ frequency: 660, endFrequency: 310, duration: 0.22, type: "triangle", volume: 0.14, delay: 0.06 });
        playNoiseBurst({ duration: 0.24, volume: 0.15, filterFrequency: 2600, filterType: "bandpass" });
        return;

      case "disprove":
        playTone({ frequency: 190, endFrequency: 95, duration: 0.14, type: "square", volume: 0.22 });
        playNoiseBurst({ duration: 0.09, volume: 0.2, filterFrequency: 700, filterType: "lowpass" });
        playTone({ frequency: 440, duration: 0.12, type: "triangle", volume: 0.15, delay: 0.08 });
        return;

      case "vaporize":
        playTone({ frequency: 1180, endFrequency: 160, duration: 0.3, type: "sawtooth", volume: 0.2 });
        playTone({ frequency: 880, endFrequency: 110, duration: 0.28, type: "sine", volume: 0.18, delay: 0.03 });
        return;

      case "clash":
      default:
        playTone({ frequency: 580, endFrequency: 460, duration: 0.16, type: "triangle", volume: 0.2 });
        playTone({ frequency: 640, endFrequency: 500, duration: 0.16, type: "square", volume: 0.12, delay: 0.03 });
    }
  }

  function playComputerLockedSound() {
    playTone({ frequency: 210, endFrequency: 130, duration: 0.09, type: "square", volume: 0.16 });
    playTone({ frequency: 420, duration: 0.08, type: "triangle", volume: 0.18, delay: 0.07 });
  }

  function playPlayerLockedSound() {
    playTone({ frequency: 520, endFrequency: 660, duration: 0.06, type: "triangle", volume: 0.09 });
  }

  function playEasterEggClickSound(clickCount) {
    const notes = [330, 392, 493.88, 587.33, 783.99];
    const frequency = notes[Math.min(clickCount - 1, notes.length - 1)] ?? 330;
    playTone({ frequency, endFrequency: frequency * 1.12, duration: 0.13, type: "triangle", volume: 0.24 });
  }

  function playEasterEggUnlockSound() {
    const arpeggio = [392, 493.88, 587.33, 783.99, 1046.5];
    arpeggio.forEach((frequency, index) => {
      playTone({
        frequency,
        duration: 0.24,
        type: index === arpeggio.length - 1 ? "sawtooth" : "triangle",
        volume: 0.2,
        delay: index * 0.07,
      });
    });
  }

  function playSpotlightBellSound() {
    playTone({ frequency: 880, duration: 0.45, type: "sine", volume: 0.26 });
    playTone({ frequency: 1320, duration: 0.4, type: "triangle", volume: 0.18 });
    playTone({ frequency: 1760, duration: 0.32, type: "sine", volume: 0.12 });
  }

  function playVictoryFanfare() {
    const notes = [523.25, 659.25, 783.99, 1046.5, 783.99, 1046.5];
    const delays = [0, 0.1, 0.2, 0.32, 0.46, 0.56];
    notes.forEach((frequency, index) => {
      playTone({
        frequency,
        duration: index === notes.length - 1 ? 0.55 : 0.16,
        type: "triangle",
        volume: 0.22,
        delay: delays[index],
      });
    });
  }

  function startBackgroundGroove() {
    if (musicTimer !== null) return;
    const bassPattern = [130.81, 0, 146.83, 0, 164.81, 0, 196.0, 164.81];
    musicTimer = setInterval(() => {
      if (!musicEnabled || musicDucked || consoleAudio.isMuted()) return;
      const note = bassPattern[musicStep % bassPattern.length];
      if (note > 0) {
        playTone({ frequency: note, duration: 0.13, type: "triangle", volume: 0.065 });
      }
      if (musicStep % 2 === 1) {
        playNoiseBurst({ duration: 0.03, volume: 0.025, filterFrequency: 5200, filterType: "highpass" });
      }
      musicStep += 1;
    }, 240);
  }

  function setMusicDucked(ducked) {
    musicDucked = Boolean(ducked);
  }

  function toggleMusic() {
    musicEnabled = !musicEnabled;
    return musicEnabled;
  }

  function isMusicEnabled() {
    return musicEnabled;
  }

  return {
    playRevealBeat,
    playKnockoutSound,
    playComputerLockedSound,
    playPlayerLockedSound,
    playEasterEggClickSound,
    playEasterEggUnlockSound,
    playSpotlightBellSound,
    playVictoryFanfare,
    startBackgroundGroove,
    setMusicDucked,
    toggleMusic,
    isMusicEnabled,
  };
}
