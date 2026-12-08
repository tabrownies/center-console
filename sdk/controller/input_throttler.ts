import type { Button, StandardInput, Stick } from "../protocol.js";

const STICK_THROTTLE_MILLISECONDS = 33; // ~30Hz cap per stick to avoid 120Hz Wi-Fi flooding
const STICK_EPSILON = 0.015;

interface StickThrottleState {
  lastSentX: number;
  lastSentY: number;
  lastSentAt: number;
  pendingX: number;
  pendingY: number;
  flushTimer: ReturnType<typeof setTimeout> | null;
}

export interface InputThrottler {
  setStick(stick: Stick, x: number, y: number): void;
  setButton(button: Button, down: boolean): void;
  reset(): void;
}

/**
 * Deduplicate button presses and throttle continuous joystick updates (~30Hz)
 * while guaranteeing immediate delivery of neutral (0, 0) releases.
 */
export function createInputThrottler(
  sendStandardInput: (input: StandardInput) => void
): InputThrottler {
  const lastSentButtons = new Map<Button, boolean>();
  const stickStates = new Map<Stick, StickThrottleState>();

  const sendStickNow = (
    stick: Stick,
    x: number,
    y: number,
    now: number,
    state: StickThrottleState
  ) => {
    const roundedX = Math.round(x * 1000) / 1000;
    const roundedY = Math.round(y * 1000) / 1000;
    state.lastSentX = roundedX;
    state.lastSentY = roundedY;
    state.lastSentAt = now;
    sendStandardInput({
      __cc: "stick",
      stick,
      x: roundedX,
      y: roundedY,
    });
  };

  return {
    setStick(stick, x, y) {
      let state = stickStates.get(stick);
      if (!state) {
        state = {
          lastSentX: 0,
          lastSentY: 0,
          lastSentAt: 0,
          pendingX: 0,
          pendingY: 0,
          flushTimer: null,
        };
        stickStates.set(stick, state);
      }

      const now = performance.now();
      const isNeutral = x === 0 && y === 0;
      const wasNeutral = state.lastSentX === 0 && state.lastSentY === 0;
      const deltaX = Math.abs(x - state.lastSentX);
      const deltaY = Math.abs(y - state.lastSentY);

      if (isNeutral) {
        if (state.flushTimer !== null) {
          clearTimeout(state.flushTimer);
          state.flushTimer = null;
        }
        if (!wasNeutral || state.lastSentAt === 0) {
          sendStickNow(stick, 0, 0, now, state);
        }
        return;
      }

      if (!wasNeutral && deltaX < STICK_EPSILON && deltaY < STICK_EPSILON) {
        return;
      }

      const elapsed = now - state.lastSentAt;
      if (wasNeutral || elapsed >= STICK_THROTTLE_MILLISECONDS) {
        if (state.flushTimer !== null) {
          clearTimeout(state.flushTimer);
          state.flushTimer = null;
        }
        sendStickNow(stick, x, y, now, state);
      } else {
        state.pendingX = x;
        state.pendingY = y;
        if (state.flushTimer === null) {
          const capturedState = state;
          capturedState.flushTimer = setTimeout(() => {
            capturedState.flushTimer = null;
            sendStickNow(
              stick,
              capturedState.pendingX,
              capturedState.pendingY,
              performance.now(),
              capturedState
            );
          }, STICK_THROTTLE_MILLISECONDS - elapsed);
        }
      }
    },

    setButton(button, down) {
      if (lastSentButtons.get(button) === down) return;
      lastSentButtons.set(button, down);
      sendStandardInput({ __cc: "button", button, down });
    },

    reset() {
      lastSentButtons.clear();
      for (const state of stickStates.values()) {
        if (state.flushTimer !== null) {
          clearTimeout(state.flushTimer);
          state.flushTimer = null;
        }
      }
      stickStates.clear();
    },
  };
}
