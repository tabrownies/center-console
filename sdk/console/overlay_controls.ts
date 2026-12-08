import type { ConsoleAudio } from "./audio.js";

const CONTROLS_CONTAINER_ID = "cc-console-controls";
const MUTE_BUTTON_ID = "cc-mute-button";
const LAUNCHER_BACK_BUTTON_ID = "cc-launcher-back-button";

function styleOverlayPill(button: HTMLButtonElement): void {
  Object.assign(button.style, {
    padding: "8px 14px",
    borderRadius: "999px",
    border: "1.5px solid rgba(255, 255, 255, 0.25)",
    background: "rgba(15, 23, 42, 0.78)",
    color: "#f8fafc",
    fontFamily: "system-ui, -apple-system, sans-serif",
    fontSize: "0.9rem",
    fontWeight: "700",
    cursor: "pointer",
    backdropFilter: "blur(6px)",
    opacity: "0.78",
    transition: "opacity 150ms ease, transform 150ms ease",
  });
  button.addEventListener("mouseenter", () => {
    button.style.opacity = "1";
  });
  button.addEventListener("mouseleave", () => {
    button.style.opacity = "0.78";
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
 * Mount the floating bottom-left TV overlay controls (`← Games` and `🔊`/`🔇` mute toggle)
 * on every active game's console page (skipped on the launcher page itself).
 */
export function mountConsoleOverlayControls(audio: ConsoleAudio): void {
  if (typeof document === "undefined") return;
  const isLauncherPage =
    document.documentElement?.dataset?.ccPage === "launcher";
  if (isLauncherPage) return;

  const container = getOrCreateControlsContainer();

  if (
    typeof fetch !== "undefined" &&
    !document.getElementById(LAUNCHER_BACK_BUTTON_ID)
  ) {
    const backButton = document.createElement("button");
    backButton.id = LAUNCHER_BACK_BUTTON_ID;
    backButton.type = "button";
    backButton.textContent = "← Games";
    styleOverlayPill(backButton);
    backButton.addEventListener("click", async () => {
      backButton.disabled = true;
      await fetch("/api/launcher/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId: null }),
      });
      location.reload();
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
}
