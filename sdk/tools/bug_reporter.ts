import type {
  BugReportPayload,
  BugReportRole,
  GameToShellBridgeMessage,
} from "../protocol.js";

const MODAL_OVERLAY_ID = "cc-bug-report-modal-overlay";
const MODAL_TITLE_ID = "cc-bug-report-modal-title";
const MAXIMUM_CAPTURED_ERRORS = 20;

const capturedErrors: string[] = [];
let errorCaptureAttached = false;

export interface BugReporterGameOption {
  id: string;
  name: string;
  version?: string;
}

export interface BugReportModalOptions {
  defaultRole?: BugReportRole;
  defaultTargetType?: "game" | "platform";
  defaultGameId?: string | null;
  defaultGameName?: string | null;
  defaultSection?: string | null;
  availableGames?: BugReporterGameOption[];
  appVersion?: string;
  mode?: "lan" | "pro" | "web";
  endpointUrl?: string;
  onSubmit?: (report: BugReportPayload) => Promise<void> | void;
}

const DEFAULT_PLATFORM_SECTION = "Whole Platform";

const ROLE_OPTIONS: { value: BugReportRole; label: string }[] = [
  { value: "console", label: "Console" },
  { value: "controller", label: "Controller" },
  { value: "main_controller", label: "Main Controller" },
];

const MODAL_STYLES = `
#${MODAL_OVERLAY_ID} {
  position: fixed;
  inset: 0;
  z-index: 99999;
  background: rgba(24, 24, 27, 0.58);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: max(14px, env(safe-area-inset-top)) 14px max(14px, env(safe-area-inset-bottom));
  font-family: "Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif;
  box-sizing: border-box;
  text-align: left;
}
#${MODAL_OVERLAY_ID} *,
#${MODAL_OVERLAY_ID} *::before,
#${MODAL_OVERLAY_ID} *::after {
  box-sizing: border-box;
}
#${MODAL_OVERLAY_ID} .cc-bug-dialog {
  width: 100%;
  max-width: 480px;
  max-height: 100%;
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
  background: #fffdf7;
  color: #18181b;
  border: 3px solid #18181b;
  box-shadow: 6px 6px 0 #18181b;
  border-radius: 20px;
  padding: 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}
#${MODAL_OVERLAY_ID} .cc-bug-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
}
#${MODAL_OVERLAY_ID} .cc-bug-title {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 900;
  line-height: 1.2;
  color: #18181b;
}
#${MODAL_OVERLAY_ID} .cc-bug-close {
  width: 36px;
  height: 36px;
  min-width: 36px;
  padding: 0;
  margin: 0;
  border-radius: 10px;
  border: 2.5px solid #18181b;
  box-shadow: 2px 2px 0 #18181b;
  background: #f5efe2;
  color: #18181b;
  font-family: inherit;
  font-size: 1rem;
  font-weight: 900;
  line-height: 1;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  touch-action: manipulation;
  flex-shrink: 0;
}
#${MODAL_OVERLAY_ID} .cc-bug-close:active {
  transform: translate(1px, 1px);
  box-shadow: 1px 1px 0 #18181b;
}
#${MODAL_OVERLAY_ID} .cc-bug-group {
  background: #f5efe2;
  border: 2px solid #e5dccb;
  border-radius: 14px;
  padding: 12px;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
#${MODAL_OVERLAY_ID} .cc-bug-label {
  margin: 0;
  font-size: 0.72rem;
  font-weight: 900;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: #57534e;
  line-height: 1.2;
}
#${MODAL_OVERLAY_ID} .cc-bug-segmented {
  display: grid;
  gap: 8px;
  width: 100%;
}
#${MODAL_OVERLAY_ID} .cc-bug-segmented.columns-3 {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
#${MODAL_OVERLAY_ID} .cc-bug-segmented.columns-2 {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
#${MODAL_OVERLAY_ID} .cc-bug-toggle {
  width: 100%;
  min-width: 0;
  min-height: 38px;
  margin: 0;
  padding: 8px 6px;
  border-radius: 10px;
  border: 2px solid #d6cbb8;
  box-shadow: none;
  background: #fffdf7;
  color: #44403c;
  font-family: inherit;
  font-size: 0.82rem;
  font-weight: 800;
  line-height: 1.2;
  text-align: center;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  touch-action: manipulation;
  transition: transform 80ms ease, box-shadow 80ms ease, background-color 80ms ease;
}
#${MODAL_OVERLAY_ID} .cc-bug-toggle.active {
  border: 2.5px solid #18181b;
  box-shadow: 2px 2px 0 #18181b;
  background: #ffcf56;
  color: #18181b;
  font-weight: 900;
}
#${MODAL_OVERLAY_ID} .cc-bug-toggle:active {
  transform: translate(1px, 1px);
  box-shadow: none;
}
#${MODAL_OVERLAY_ID} .cc-bug-select-wrap {
  position: relative;
  width: 100%;
}
#${MODAL_OVERLAY_ID} .cc-bug-select {
  width: 100%;
  min-height: 44px;
  margin: 0;
  padding: 10px 38px 10px 12px;
  border-radius: 10px;
  border: 2.5px solid #18181b;
  background: #ffffff;
  color: #18181b;
  font-family: inherit;
  font-size: 0.95rem;
  font-weight: 800;
  line-height: 1.3;
  text-align: left;
  appearance: none;
  -webkit-appearance: none;
  cursor: pointer;
  display: block;
}
#${MODAL_OVERLAY_ID} .cc-bug-select:focus,
#${MODAL_OVERLAY_ID} .cc-bug-input:focus,
#${MODAL_OVERLAY_ID} .cc-bug-textarea:focus {
  outline: none;
  box-shadow: 3px 3px 0 #e63946;
}
#${MODAL_OVERLAY_ID} .cc-bug-select-chevron {
  position: absolute;
  right: 12px;
  top: 50%;
  transform: translateY(-50%);
  pointer-events: none;
  color: #18181b;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
#${MODAL_OVERLAY_ID} .cc-bug-fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
}
#${MODAL_OVERLAY_ID} .cc-bug-input,
#${MODAL_OVERLAY_ID} .cc-bug-textarea {
  width: 100%;
  margin: 0;
  padding: 11px 12px;
  border-radius: 10px;
  border: 2.5px solid #18181b;
  background: #ffffff;
  color: #18181b;
  font-family: inherit;
  font-size: 1rem;
  line-height: 1.35;
  text-align: left;
  display: block;
  appearance: none;
  -webkit-appearance: none;
}
#${MODAL_OVERLAY_ID} .cc-bug-input {
  min-height: 44px;
  font-weight: 700;
}
#${MODAL_OVERLAY_ID} .cc-bug-textarea {
  min-height: 96px;
  font-weight: 600;
  resize: vertical;
}
#${MODAL_OVERLAY_ID} .cc-bug-input::placeholder,
#${MODAL_OVERLAY_ID} .cc-bug-textarea::placeholder {
  color: #a8a29e;
  font-weight: 600;
}
#${MODAL_OVERLAY_ID} .cc-bug-status {
  margin: 0;
  font-size: 0.78rem;
  font-weight: 700;
  line-height: 1.35;
  color: #57534e;
}
#${MODAL_OVERLAY_ID} .cc-bug-status.error {
  color: #b91c1c;
  font-weight: 800;
}
#${MODAL_OVERLAY_ID} .cc-bug-status.success {
  color: #15803d;
  font-weight: 800;
}
#${MODAL_OVERLAY_ID} .cc-bug-submit {
  width: 100%;
  min-height: 48px;
  margin: 0;
  padding: 12px 16px;
  border-radius: 12px;
  border: 3px solid #18181b;
  box-shadow: 4px 4px 0 #18181b;
  background: #e63946;
  color: #fffdf7;
  font-family: inherit;
  font-weight: 900;
  font-size: 1rem;
  line-height: 1.2;
  cursor: pointer;
  touch-action: manipulation;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
#${MODAL_OVERLAY_ID} .cc-bug-submit:active {
  transform: translate(2px, 2px);
  box-shadow: 2px 2px 0 #18181b;
}
#${MODAL_OVERLAY_ID} .cc-bug-submit:disabled {
  opacity: 0.65;
  cursor: not-allowed;
}
`;

export function attachBugErrorCapture(): void {
  if (errorCaptureAttached || typeof window === "undefined") return;
  errorCaptureAttached = true;

  const pushError = (entry: string) => {
    capturedErrors.push(`[${new Date().toISOString()}] ${entry}`);
    if (capturedErrors.length > MAXIMUM_CAPTURED_ERRORS) {
      capturedErrors.shift();
    }
  };

  window.addEventListener("error", (event) => {
    pushError(event.message || "Unhandled window error");
  });
  window.addEventListener("unhandledrejection", (event) => {
    const reason =
      event.reason instanceof Error
        ? event.reason.message
        : String(event.reason ?? "Unhandled promise rejection");
    pushError(reason);
  });
}

export function getCapturedErrorLogs(): string[] {
  return [...capturedErrors];
}

function isBridgeIframe(): boolean {
  return (
    typeof window !== "undefined" &&
    window.parent !== null &&
    window.parent !== window &&
    (window.location.protocol === "about:" ||
      document.documentElement?.dataset?.ccBridge === "postmessage")
  );
}

/**
 * Opens the built-in Center Console Beta Bug Filing modal.
 * Auto-selects the current game & device role, with one-click buttons to switch
 * between Console, Controller, Main Controller, or Whole Platform.
 */
export function openBugReportModal(options: BugReportModalOptions = {}): void {
  if (typeof document === "undefined") return;
  attachBugErrorCapture();

  if (isBridgeIframe() && !options.onSubmit) {
    const bridgeMessage: GameToShellBridgeMessage = {
      __ccBridge: true,
      channel: "action",
      action: "open_bug_report",
      payload: {
        role: options.defaultRole ?? "console",
        gameId: options.defaultGameId ?? null,
      },
    };
    window.parent.postMessage(bridgeMessage, "*");
    return;
  }

  document.getElementById(MODAL_OVERLAY_ID)?.remove();

  let selectedRole: BugReportRole = options.defaultRole ?? "console";
  let selectedTargetType: "game" | "platform" =
    options.defaultTargetType ?? (options.defaultGameId ? "game" : "platform");
  let selectedGameId: string | null = options.defaultGameId ?? null;
  let selectedSection: string =
    options.defaultSection ?? DEFAULT_PLATFORM_SECTION;

  const availableGames = [...(options.availableGames ?? [])];
  if (
    selectedGameId &&
    !availableGames.some((game) => game.id === selectedGameId)
  ) {
    availableGames.unshift({
      id: selectedGameId,
      name: options.defaultGameName ?? selectedGameId,
    });
  }

  const overlay = document.createElement("div");
  overlay.id = MODAL_OVERLAY_ID;
  overlay.setAttribute("role", "dialog");
  overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-labelledby", MODAL_TITLE_ID);

  const styleElement = document.createElement("style");
  styleElement.textContent = MODAL_STYLES;
  overlay.appendChild(styleElement);

  const closeModal = () => {
    document.removeEventListener("keydown", handleEscapeKey);
    overlay.remove();
  };

  const handleEscapeKey = (event: KeyboardEvent) => {
    if (event.key === "Escape") {
      closeModal();
    }
  };
  document.addEventListener("keydown", handleEscapeKey);

  const dialog = document.createElement("div");
  dialog.className = "cc-bug-dialog";

  const headerRow = document.createElement("div");
  headerRow.className = "cc-bug-header";

  const heading = document.createElement("h2");
  heading.id = MODAL_TITLE_ID;
  heading.className = "cc-bug-title";
  heading.textContent = "Report a Beta Bug";

  const closeButton = document.createElement("button");
  closeButton.type = "button";
  closeButton.className = "cc-bug-close";
  closeButton.textContent = "✕";
  closeButton.setAttribute("aria-label", "Close bug report modal");
  closeButton.addEventListener("click", closeModal);
  headerRow.append(heading, closeButton);

  // Group 1: Device / Role quick switchers
  const roleGroup = document.createElement("div");
  roleGroup.className = "cc-bug-group";

  const roleLabel = document.createElement("div");
  roleLabel.className = "cc-bug-label";
  roleLabel.textContent = "Where did this happen?";

  const roleRow = document.createElement("div");
  roleRow.className = "cc-bug-segmented columns-3";

  const roleButtons = new Map<BugReportRole, HTMLButtonElement>();
  const syncToggleButton = (button: HTMLButtonElement, active: boolean) => {
    button.className = active ? "cc-bug-toggle active" : "cc-bug-toggle";
    button.setAttribute("aria-pressed", String(active));
  };

  for (const option of ROLE_OPTIONS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = option.label;
    syncToggleButton(button, option.value === selectedRole);
    button.addEventListener("click", () => {
      selectedRole = option.value;
      for (const [roleKey, roleButton] of roleButtons) {
        syncToggleButton(roleButton, roleKey === selectedRole);
      }
    });
    roleButtons.set(option.value, button);
    roleRow.appendChild(button);
  }
  roleGroup.append(roleLabel, roleRow);

  // Group 2: Scope switcher (Specific Game vs Whole Platform) + Selector
  const targetGroup = document.createElement("div");
  targetGroup.className = "cc-bug-group";

  const targetLabel = document.createElement("div");
  targetLabel.className = "cc-bug-label";
  targetLabel.textContent = "What is affected?";

  const targetRow = document.createElement("div");
  targetRow.className = "cc-bug-segmented columns-2";

  const gameTargetButton = document.createElement("button");
  gameTargetButton.type = "button";
  gameTargetButton.textContent = "Specific Game";

  const platformTargetButton = document.createElement("button");
  platformTargetButton.type = "button";
  platformTargetButton.textContent = "Whole Platform";

  const selectWrapper = document.createElement("div");
  selectWrapper.className = "cc-bug-select-wrap";

  const selectorElement = document.createElement("select");
  selectorElement.className = "cc-bug-select";
  selectorElement.setAttribute("aria-label", "Select affected game or section");

  const chevronIcon = document.createElement("span");
  chevronIcon.className = "cc-bug-select-chevron";
  chevronIcon.setAttribute("aria-hidden", "true");
  chevronIcon.innerHTML =
    '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>';

  selectWrapper.append(selectorElement, chevronIcon);

  const syncTargetUi = () => {
    syncToggleButton(gameTargetButton, selectedTargetType === "game");
    syncToggleButton(platformTargetButton, selectedTargetType === "platform");
    selectorElement.innerHTML = "";

    const showGameSelector =
      selectedTargetType === "game" && availableGames.length > 1;
    selectWrapper.style.display = showGameSelector ? "block" : "none";

    if (showGameSelector) {
      for (const game of availableGames) {
        const item = document.createElement("option");
        item.value = game.id;
        item.textContent = game.name;
        if (game.id === selectedGameId) item.selected = true;
        selectorElement.appendChild(item);
      }
      if (!selectedGameId && availableGames[0]) {
        selectedGameId = availableGames[0].id;
      }
    }
  };

  gameTargetButton.addEventListener("click", () => {
    selectedTargetType = "game";
    syncTargetUi();
  });
  platformTargetButton.addEventListener("click", () => {
    selectedTargetType = "platform";
    syncTargetUi();
  });
  selectorElement.addEventListener("change", () => {
    if (selectedTargetType === "game") {
      selectedGameId = selectorElement.value || null;
    } else {
      selectedSection = selectorElement.value;
    }
  });

  targetRow.append(gameTargetButton, platformTargetButton);
  targetGroup.append(targetLabel, targetRow, selectWrapper);
  syncTargetUi();

  // Group 3: Bug details
  const detailsSection = document.createElement("div");
  detailsSection.className = "cc-bug-fields";

  const detailsLabel = document.createElement("div");
  detailsLabel.className = "cc-bug-label";
  detailsLabel.textContent = "Details";

  const titleInput = document.createElement("input");
  titleInput.type = "text";
  titleInput.className = "cc-bug-input";
  titleInput.placeholder = "Short summary (e.g., Joystick stuck after round 2)";
  titleInput.maxLength = 140;

  const descriptionInput = document.createElement("textarea");
  descriptionInput.rows = 4;
  descriptionInput.className = "cc-bug-textarea";
  descriptionInput.placeholder =
    "What happened? Steps to reproduce help a ton.";
  descriptionInput.required = true;

  detailsSection.append(detailsLabel, titleInput, descriptionInput);

  const statusLine = document.createElement("div");
  statusLine.className = "cc-bug-status";
  statusLine.textContent =
    "Auto-attaches app/game version, role, device info, and recent error logs.";

  const submitButton = document.createElement("button");
  submitButton.type = "button";
  submitButton.className = "cc-bug-submit";
  submitButton.textContent = "Submit Bug Report";

  submitButton.addEventListener("click", async () => {
    const description = descriptionInput.value.trim();
    if (!description) {
      statusLine.className = "cc-bug-status error";
      statusLine.textContent =
        "Please describe what went wrong before submitting.";
      return;
    }

    submitButton.disabled = true;
    statusLine.className = "cc-bug-status";
    statusLine.textContent = "Sending bug report…";

    const chosenGame = availableGames.find(
      (game) => game.id === selectedGameId
    );

    const payload: BugReportPayload = {
      targetType: selectedTargetType,
      gameId: selectedTargetType === "game" ? selectedGameId : null,
      gameName:
        selectedTargetType === "game"
          ? (chosenGame?.name ?? options.defaultGameName ?? selectedGameId)
          : null,
      section: selectedTargetType === "platform" ? selectedSection : null,
      role: selectedRole,
      title: titleInput.value.trim() || description.slice(0, 80),
      description,
      diagnostics: {
        appVersion: options.appVersion ?? "0.1.0-beta",
        gameVersion: chosenGame?.version,
        userAgent:
          typeof navigator !== "undefined" ? navigator.userAgent : undefined,
        viewport:
          typeof window !== "undefined"
            ? `${window.innerWidth}x${window.innerHeight}`
            : undefined,
        mode: options.mode ?? "lan",
        recentErrors: getCapturedErrorLogs(),
      },
      createdAtIso: new Date().toISOString(),
    };

    try {
      if (options.onSubmit) {
        await options.onSubmit(payload);
      } else {
        const endpoint = options.endpointUrl ?? "/api/bugs";
        const response = await fetch(endpoint, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        });
        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }
      }
      statusLine.className = "cc-bug-status success";
      statusLine.textContent = "Thanks! Bug report submitted.";
      setTimeout(closeModal, 900);
    } catch (error) {
      submitButton.disabled = false;
      statusLine.className = "cc-bug-status error";
      statusLine.textContent = `Could not submit right now (${error instanceof Error ? error.message : "network error"}).`;
    }
  });

  dialog.append(
    headerRow,
    roleGroup,
    targetGroup,
    detailsSection,
    statusLine,
    submitButton
  );
  overlay.appendChild(dialog);
  overlay.addEventListener("click", (event) => {
    if (event.target === overlay) closeModal();
  });
  document.body.appendChild(overlay);
}
