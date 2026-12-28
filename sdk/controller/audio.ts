export type ControllerAudioPreset =
  | "tap"
  | "chime"
  | "alert"
  | "success"
  | "error";

export interface ControllerToneOptions {
  frequency: number;
  durationSeconds?: number;
  type?: OscillatorType;
  volume?: number;
  delaySeconds?: number;
}

export interface ControllerAudio {
  unlock(): void;
  isMuted(): boolean;
  setMuted(muted: boolean): void;
  playTone(options: ControllerToneOptions): void;
  playPreset(preset: ControllerAudioPreset): void;
  playUrl(url: string, volume?: number): Promise<void>;
}

/**
 * Private controller-side audio manager for playing cues directly on an individual
 * player's phone (e.g., secret role alerts, private turn chimes, or touch feedback).
 */
export function createControllerAudioManager(): ControllerAudio {
  let audioContext: AudioContext | null = null;
  let muted = false;

  const ensureContext = (): AudioContext | null => {
    if (typeof window === "undefined") return null;
    if (!audioContext) {
      const AudioContextConstructor =
        window.AudioContext ||
        (
          window as unknown as {
            webkitAudioContext?: typeof AudioContext;
          }
        ).webkitAudioContext;
      if (!AudioContextConstructor) return null;
      try {
        audioContext = new AudioContextConstructor();
      } catch {
        return null;
      }
    }
    if (audioContext.state === "suspended") {
      void audioContext.resume().catch(() => {
        // Requires a user gesture
      });
    }
    return audioContext;
  };

  if (typeof window !== "undefined") {
    const unlockOnGesture = () => {
      ensureContext();
    };
    window.addEventListener("pointerdown", unlockOnGesture, {
      once: true,
      passive: true,
    });
    window.addEventListener("touchstart", unlockOnGesture, {
      once: true,
      passive: true,
    });
  }

  const playTone = (options: ControllerToneOptions): void => {
    if (muted) return;
    const context = ensureContext();
    if (!context) return;

    const {
      frequency,
      durationSeconds = 0.12,
      type = "triangle",
      volume = 0.2,
      delaySeconds = 0,
    } = options;

    try {
      const startTime = context.currentTime + Math.max(0, delaySeconds);
      const oscillator = context.createOscillator();
      const gainNode = context.createGain();
      oscillator.type = type;
      oscillator.frequency.setValueAtTime(frequency, startTime);

      gainNode.gain.setValueAtTime(0.0001, startTime);
      gainNode.gain.exponentialRampToValueAtTime(
        Math.max(0.001, Math.min(1, volume)),
        startTime + 0.015
      );
      gainNode.gain.exponentialRampToValueAtTime(
        0.0001,
        startTime + Math.max(0.03, durationSeconds)
      );

      oscillator.connect(gainNode);
      gainNode.connect(context.destination);
      oscillator.start(startTime);
      oscillator.stop(startTime + Math.max(0.035, durationSeconds + 0.01));
    } catch {
      // Ignore Web Audio errors on restricted devices
    }
  };

  const playPreset = (preset: ControllerAudioPreset): void => {
    switch (preset) {
      case "tap":
        playTone({ frequency: 520, durationSeconds: 0.05, type: "sine", volume: 0.14 });
        return;
      case "chime":
        playTone({ frequency: 660, durationSeconds: 0.12, type: "triangle", volume: 0.2 });
        playTone({
          frequency: 880,
          durationSeconds: 0.18,
          type: "triangle",
          volume: 0.2,
          delaySeconds: 0.09,
        });
        return;
      case "alert":
        playTone({ frequency: 740, durationSeconds: 0.11, type: "square", volume: 0.16 });
        playTone({
          frequency: 740,
          durationSeconds: 0.11,
          type: "square",
          volume: 0.16,
          delaySeconds: 0.14,
        });
        return;
      case "success":
        playTone({ frequency: 523.25, durationSeconds: 0.1, type: "triangle", volume: 0.2 });
        playTone({
          frequency: 659.25,
          durationSeconds: 0.1,
          type: "triangle",
          volume: 0.2,
          delaySeconds: 0.08,
        });
        playTone({
          frequency: 783.99,
          durationSeconds: 0.22,
          type: "triangle",
          volume: 0.22,
          delaySeconds: 0.16,
        });
        return;
      case "error":
        playTone({ frequency: 240, durationSeconds: 0.16, type: "sawtooth", volume: 0.16 });
        playTone({
          frequency: 185,
          durationSeconds: 0.22,
          type: "sawtooth",
          volume: 0.16,
          delaySeconds: 0.14,
        });
        return;
    }
  };

  return {
    unlock: () => {
      ensureContext();
    },
    isMuted: () => muted,
    setMuted: (nextMuted: boolean) => {
      muted = Boolean(nextMuted);
    },
    playTone,
    playPreset,
    async playUrl(url: string, volume = 0.8): Promise<void> {
      if (muted || typeof Audio === "undefined") return;
      try {
        const element = new Audio(url);
        element.volume = Math.max(0, Math.min(1, volume));
        await element.play();
      } catch {
        // Autoplay or network restriction
      }
    },
  };
}
