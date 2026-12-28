const MUTE_STORAGE_KEY = "centerconsole_muted";

export interface ConsoleAudio {
  getContext(): AudioContext | null;
  getMasterGain(): GainNode | null;
  unlock(): AudioContext | null;
  isMuted(): boolean;
  toggleMute(): boolean;
  onMuteChange(callback: (muted: boolean) => void): () => void;
}

function readSavedMute(): boolean {
  try {
    if (typeof localStorage === "undefined") return false;
    return localStorage.getItem(MUTE_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function writeSavedMute(muted: boolean): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(MUTE_STORAGE_KEY, muted ? "1" : "0");
  } catch {
    // ignore storage errors
  }
}

export function createConsoleAudioManager(): ConsoleAudio {
  let context: AudioContext | null = null;
  let masterGain: GainNode | null = null;
  let muted = readSavedMute();
  const muteListeners = new Set<(muted: boolean) => void>();

  const ensureContext = (): AudioContext | null => {
    if (typeof window === "undefined") return null;
    if (!context) {
      const AudioContextConstructor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioContextConstructor) return null;
      context = new AudioContextConstructor();
      masterGain = context.createGain();
      masterGain.gain.value = muted ? 0 : 1;
      masterGain.connect(context.destination);
    }
    if (context.state === "suspended") {
      context.resume().catch(() => {
        // Browser may require another user gesture
      });
    }
    return context;
  };

  const setMuted = (nextMuted: boolean) => {
    const normalized = Boolean(nextMuted);
    if (muted === normalized) return;
    muted = normalized;
    writeSavedMute(muted);
    if (masterGain) {
      masterGain.gain.value = muted ? 0 : 1;
    }
    muteListeners.forEach((callback) => callback(muted));
  };

  if (typeof document !== "undefined") {
    const autoUnlock = () => {
      ensureContext();
    };
    document.addEventListener("pointerdown", autoUnlock, { passive: true });
    document.addEventListener("keydown", autoUnlock, { passive: true });
    document.addEventListener("touchstart", autoUnlock, { passive: true });
  }

  return {
    getContext: ensureContext,
    getMasterGain: () => {
      ensureContext();
      return masterGain;
    },
    unlock: ensureContext,
    isMuted: () => muted,
    toggleMute: () => {
      setMuted(!muted);
      return muted;
    },
    onMuteChange: (callback) => {
      muteListeners.add(callback);
      return () => muteListeners.delete(callback);
    },
  };
}
