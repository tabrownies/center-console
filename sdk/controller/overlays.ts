import { MAXIMUM_PLAYER_NAME_LENGTH } from "./storage.js";

const CONNECTION_BANNER_ID = "cc-connection-banner";
const NAME_OVERLAY_ID = "cc-name-overlay";

export interface ConnectionBannerState {
  hostConnected: boolean;
  everHostConnected: boolean;
  consoleConnected: boolean;
}

export interface ConnectionStatusBanner {
  update(state: ConnectionBannerState): void;
}

/**
 * Floating top pill shown on game controllers when disconnected from the host or TV.
 */
export function createConnectionStatusBanner(
  enabled: boolean
): ConnectionStatusBanner {
  let bannerElement: HTMLDivElement | null = null;

  return {
    update({ hostConnected, everHostConnected, consoleConnected }) {
      if (!enabled || typeof document === "undefined") return;

      let text = "";
      if (!hostConnected && everHostConnected) {
        text = "Reconnecting to TV…";
      } else if (hostConnected && !consoleConnected) {
        text = "TV disconnected — waiting for host…";
      }

      if (!text) {
        if (bannerElement) bannerElement.style.display = "none";
        return;
      }

      if (!bannerElement) {
        document.getElementById(CONNECTION_BANNER_ID)?.remove();
        bannerElement = document.createElement("div");
        bannerElement.id = CONNECTION_BANNER_ID;
        Object.assign(bannerElement.style, {
          position: "fixed",
          top: "max(10px, env(safe-area-inset-top))",
          left: "50%",
          transform: "translateX(-50%)",
          zIndex: "9999",
          maxWidth: "calc(100vw - 24px)",
          padding: "8px 16px",
          borderRadius: "999px",
          background: "rgba(15, 23, 42, 0.92)",
          border: "1.5px solid rgba(250, 204, 21, 0.65)",
          color: "#fde047",
          fontFamily: "system-ui, -apple-system, sans-serif",
          fontSize: "0.85rem",
          fontWeight: "800",
          textAlign: "center",
          boxShadow: "0 8px 24px rgba(0, 0, 0, 0.45)",
          backdropFilter: "blur(6px)",
          pointerEvents: "none",
        });

        const appendBanner = () => {
          if (bannerElement && !bannerElement.isConnected && document.body) {
            document.body.appendChild(bannerElement);
          }
        };
        if (document.body) {
          appendBanner();
        } else {
          document.addEventListener("DOMContentLoaded", appendBanner, {
            once: true,
          });
        }
      }

      bannerElement.textContent = text;
      bannerElement.style.display = "block";
    },
  };
}

export interface NamePromptOverlayDependencies {
  enabled: boolean;
  getDefaultName: () => string;
  onSubmit: (name: string) => void;
}

export interface NamePromptOverlay {
  show(prefill?: string): void;
  hide(): void;
}

/**
 * Full-screen name-entry modal shown automatically when a controller joins without a saved name.
 */
export function createNamePromptOverlay(
  dependencies: NamePromptOverlayDependencies
): NamePromptOverlay {
  const { enabled, getDefaultName, onSubmit } = dependencies;
  let overlayElement: HTMLDivElement | null = null;
  let inputElement: HTMLInputElement | null = null;

  const ensureMounted = () => {
    if (!enabled || typeof document === "undefined") return false;
    if (!overlayElement) {
      document.getElementById(NAME_OVERLAY_ID)?.remove();

      overlayElement = document.createElement("div");
      overlayElement.id = NAME_OVERLAY_ID;
      Object.assign(overlayElement.style, {
        position: "fixed",
        inset: "0",
        zIndex: "10000",
        display: "none",
        alignItems: "center",
        justifyContent: "center",
        padding: "20px",
        background:
          "radial-gradient(circle at top, rgba(23, 30, 54, 0.97) 0%, rgba(9, 12, 22, 0.98) 70%)",
        color: "#f8fafc",
        fontFamily: "system-ui, -apple-system, sans-serif",
        backdropFilter: "blur(8px)",
      });

      const form = document.createElement("form");
      Object.assign(form.style, {
        width: "100%",
        maxWidth: "380px",
        background: "#171e31",
        border: "1.5px solid #334155",
        borderRadius: "18px",
        padding: "24px 20px",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
        textAlign: "center",
        boxShadow: "0 20px 50px rgba(0, 0, 0, 0.55)",
      });

      const heading = document.createElement("h2");
      heading.textContent = "Enter Your Name";
      Object.assign(heading.style, {
        margin: "0",
        fontSize: "1.45rem",
        fontWeight: "900",
        color: "#f8fafc",
      });

      const subtitle = document.createElement("p");
      subtitle.textContent = "Your name stays with you as you switch games.";
      Object.assign(subtitle.style, {
        margin: "0",
        fontSize: "0.92rem",
        color: "#94a3b8",
      });

      inputElement = document.createElement("input");
      inputElement.type = "text";
      inputElement.maxLength = MAXIMUM_PLAYER_NAME_LENGTH;
      inputElement.placeholder = "Your name";
      inputElement.autocomplete = "off";
      inputElement.required = true;
      Object.assign(inputElement.style, {
        width: "100%",
        boxSizing: "border-box",
        padding: "14px",
        borderRadius: "10px",
        border: "2px solid #334155",
        background: "#090c16",
        color: "#f8fafc",
        fontSize: "1.05rem",
        fontWeight: "700",
        outline: "none",
      });
      inputElement.addEventListener("focus", () => {
        if (inputElement) inputElement.style.borderColor = "#38bdf8";
      });
      inputElement.addEventListener("blur", () => {
        if (inputElement) inputElement.style.borderColor = "#334155";
      });

      const submitButton = document.createElement("button");
      submitButton.type = "submit";
      submitButton.textContent = "Join Game";
      Object.assign(submitButton.style, {
        width: "100%",
        padding: "14px",
        borderRadius: "10px",
        border: "none",
        background: "#38bdf8",
        color: "#090c16",
        fontSize: "1.05rem",
        fontWeight: "800",
        cursor: "pointer",
        touchAction: "manipulation",
      });

      form.append(heading, subtitle, inputElement, submitButton);
      overlayElement.appendChild(form);

      form.addEventListener("submit", (event) => {
        event.preventDefault();
        const trimmed = (inputElement?.value ?? "")
          .trim()
          .slice(0, MAXIMUM_PLAYER_NAME_LENGTH);
        if (!trimmed) return;
        onSubmit(trimmed);
      });
    }

    const mount = () => {
      if (overlayElement && !overlayElement.isConnected && document.body) {
        document.body.appendChild(overlayElement);
      }
    };
    if (document.body) {
      mount();
    } else {
      document.addEventListener("DOMContentLoaded", mount, { once: true });
    }
    return true;
  };

  return {
    show(prefill) {
      if (!ensureMounted() || !overlayElement || !inputElement) return;
      const value = prefill ?? getDefaultName();
      if (value) inputElement.value = value;
      overlayElement.style.display = "flex";
    },
    hide() {
      if (overlayElement) overlayElement.style.display = "none";
    },
  };
}
