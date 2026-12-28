import type { ConsoleAudio } from "./audio.js";
import type { GameToShellBridgeMessage } from "../protocol.js";
import { openBugReportModal } from "../tools/bug_reporter.js";

const CONTROLS_CONTAINER_ID = "cc-console-controls";
const MUTE_BUTTON_ID = "cc-mute-button";
const LAUNCHER_BACK_BUTTON_ID = "cc-launcher-back-button";
const BUG_BUTTON_ID = "cc-bug-report-button";

export interface ConsoleOverlayOptions {
  bridgeMode?: boolean;
}

function styleOverlayPill(button: HTMLButtonElement): void {
  Object.assign(button.style, {
    padding: "8px 14px",
    borderRadius: "999px",
    border: "2.5px solid #18181b",
    boxShadow: "2.5px 2.5px 0 #18181b",
    background: "#fffdf7",
    color: "#18181b",
    fontFamily: '"Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif',
    fontSize: "0.86rem",
    fontWeight: "900",
    cursor: "pointer",
    opacity: "0.9",
    transition: "opacity 150ms ease, transform 110ms ease",
  });
  button.addEventListener("mouseenter", () => {
    button.style.opacity = "1";
  });
  button.addEventListener("mouseleave", () => {
    button.style.opacity = "0.9";
  });
}

function getOrCreateControlsContainer(): HTMLElement {
  const existing = document.getElementById(CONTROLS_CONTAINER_ID);
  if (existing) return existing;

  const container = document.createElement("div");
  container.id = CONTROLS_CONTAINER_ID;
  Object.assign(container.style, {
    position: "fixed",
    bottom: "14px",
    left: "16px",
    zIndex: "9999",
    display: "flex",
    alignItems: "center",
    gap: "8px",
  });

  const appendContainer = () => {
    if (!container.isConnected && document.body) {
      document.body.appendChild(container);
    }
  };
  if (document.body) {
    appendContainer();
  } else {
    document.addEventListener("DOMContentLoaded", appendContainer, {
      once: true,
    });
  }

  return container;
}

/**
 * Mount the floating bottom-left TV overlay controls (`← Games`, `🔊`/`🔇` mute, and `Bug` report)
 * on every active game's console page (skipped on the launcher page itself).
 */
export function mountConsoleOverlayControls(
  audio: ConsoleAudio,
  options: ConsoleOverlayOptions = {}
): void {
  if (typeof document === "undefined") return;
  const isLauncherPage =
    document.documentElement?.dataset?.ccPage === "launcher";
  if (isLauncherPage) return;

  const bridgeMode = Boolean(options.bridgeMode);
  const container = getOrCreateControlsContainer();

  if (!document.getElementById(LAUNCHER_BACK_BUTTON_ID)) {
    const backButton = document.createElement("button");
    backButton.id = LAUNCHER_BACK_BUTTON_ID;
    backButton.type = "button";
    backButton.textContent = "← Games";
    styleOverlayPill(backButton);
    backButton.addEventListener("click", async () => {
      backButton.disabled = true;
      if (bridgeMode && typeof window !== "undefined" && window.parent) {
        const message: GameToShellBridgeMessage = {
          __ccBridge: true,
          channel: "action",
          action: "return_to_lobby",
        };
        window.parent.postMessage(message, "*");
        return;
      }
      if (typeof fetch !== "undefined") {
        await fetch("/api/launcher/select", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ gameId: null }),
        });
        location.reload();
      }
    });
    container.appendChild(backButton);
  }

  if (!document.getElementById(MUTE_BUTTON_ID)) {
    const muteButton = document.createElement("button");
    muteButton.id = MUTE_BUTTON_ID;
    muteButton.type = "button";
    muteButton.title = "Toggle sound";
    const syncLabel = (muted: boolean) => {
      muteButton.textContent = muted ? "🔇" : "🔊";
      muteButton.setAttribute(
        "aria-label",
        muted ? "Unmute sound" : "Mute sound"
      );
    };
    syncLabel(audio.isMuted());
    styleOverlayPill(muteButton);
    muteButton.addEventListener("click", () => {
      audio.unlock();
      audio.toggleMute();
    });
    audio.onMuteChange(syncLabel);
    container.appendChild(muteButton);
  }

  if (!document.getElementById(BUG_BUTTON_ID)) {
    const bugButton = document.createElement("button");
    bugButton.id = BUG_BUTTON_ID;
    bugButton.type = "button";
    bugButton.textContent = "Report Bug";
    bugButton.title = "File a Beta bug report";
    styleOverlayPill(bugButton);
    bugButton.style.background = "#ffcf56";
    bugButton.addEventListener("click", () => {
      if (bridgeMode && typeof window !== "undefined" && window.parent) {
        const message: GameToShellBridgeMessage = {
          __ccBridge: true,
          channel: "action",
          action: "open_bug_report",
          payload: { role: "console" },
        };
        window.parent.postMessage(message, "*");
        return;
      }
      openBugReportModal({ defaultRole: "console" });
    });
    container.appendChild(bugButton);
  }
}
