interface WakeLockSentinelLike {
  addEventListener(type: "release", listener: () => void): void;
}

interface NoSleepLike {
  isEnabled?: boolean;
  enable(): Promise<void>;
}

export interface KeepScreenAwakeOptions {
  /** Automatically request wake lock on first pointer/touch gesture and re-acquire on visibilitychange. Defaults to true. */
  autoAttach?: boolean;
}

let sharedNoSleepLoading: Promise<void> | null = null;

function ensureNoSleepLoaded(): Promise<void> {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return Promise.resolve();
  }
  const browserWindow = window as unknown as {
    NoSleep?: new () => NoSleepLike;
  };
  if (browserWindow.NoSleep) return Promise.resolve();
  if (sharedNoSleepLoading) return sharedNoSleepLoading;

  sharedNoSleepLoading = new Promise<void>((resolve) => {
    const script = document.createElement("script");
    script.src = "/sdk/nosleep.min.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => resolve();
    (document.head ?? document.documentElement).appendChild(script);
  });
  return sharedNoSleepLoading;
}

/**
 * Keep a mobile screen awake using the Screen Wake Lock API, falling back to
 * `/sdk/nosleep.min.js` on plain HTTP / older iOS Safari.
 */
export function keepScreenAwake(options: KeepScreenAwakeOptions = {}): void {
  const autoAttach = options.autoAttach ?? true;
  if (!autoAttach || typeof window === "undefined") return;

  let wakeLock: WakeLockSentinelLike | null = null;
  let noSleepInstance: NoSleepLike | null = null;

  const keepAwake = async (): Promise<void> => {
    if (typeof navigator === "undefined") return;
    const browserNavigator = navigator as unknown as {
      wakeLock?: { request(type: "screen"): Promise<WakeLockSentinelLike> };
    };
    if (browserNavigator.wakeLock && !wakeLock) {
      try {
        wakeLock = await browserNavigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => {
          wakeLock = null;
        });
        return;
      } catch {
        // Fall through to NoSleep video fallback (e.g. plain HTTP LAN on iOS Safari)
      }
    }
    if (!wakeLock) {
      await ensureNoSleepLoaded();
      if (typeof window === "undefined") return;
      const browserWindow = window as unknown as {
        NoSleep?: new () => NoSleepLike;
      };
      if (browserWindow.NoSleep && !noSleepInstance) {
        noSleepInstance = new browserWindow.NoSleep();
      }
      if (noSleepInstance && !noSleepInstance.isEnabled) {
        try {
          await noSleepInstance.enable();
        } catch {
          // Will retry on next user gesture
        }
      }
    }
  };

  const onGesture = () => {
    void keepAwake();
  };
  const onVisibilityChange = () => {
    if (
      typeof document !== "undefined" &&
      document.visibilityState === "visible"
    ) {
      void keepAwake();
    }
  };

  window.addEventListener("touchstart", onGesture, { passive: true });
  window.addEventListener("pointerdown", onGesture, { passive: true });
  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }
}
