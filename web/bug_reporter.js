const MODAL_OVERLAY_ID = "cc-bug-report-modal-overlay";
const MAXIMUM_CAPTURED_ERRORS = 20;
const capturedErrors = [];
let errorCaptureAttached = false;
const PLATFORM_SECTIONS = [
    "Whole Platform",
    "Launcher / Lobby",
    "Controller Connection (LAN)",
    "Pro Mode / Remote Relay",
    "Store & Downloads",
    "Account & Login",
    "Developer Portal & CLI",
];
const ROLE_OPTIONS = [
    { value: "console", label: "Console" },
    { value: "controller", label: "Controller" },
    { value: "main_controller", label: "Main Controller" },
];
export function attachBugErrorCapture() {
    if (errorCaptureAttached || typeof window === "undefined")
        return;
    errorCaptureAttached = true;
    const pushError = (entry) => {
        capturedErrors.push(`[${new Date().toISOString()}] ${entry}`);
        if (capturedErrors.length > MAXIMUM_CAPTURED_ERRORS) {
            capturedErrors.shift();
        }
    };
    window.addEventListener("error", (event) => {
        pushError(event.message || "Unhandled window error");
    });
    window.addEventListener("unhandledrejection", (event) => {
        const reason = event.reason instanceof Error
            ? event.reason.message
            : String(event.reason ?? "Unhandled promise rejection");
        pushError(reason);
    });
}
export function getCapturedErrorLogs() {
    return [...capturedErrors];
}
function isBridgeIframe() {
    return (typeof window !== "undefined" &&
        window.parent !== null &&
        window.parent !== window &&
        (window.location.protocol === "about:" ||
            document.documentElement?.dataset?.ccBridge === "postmessage"));
}
/**
 * Opens the built-in Center Console Beta Bug Filing modal.
 * Auto-selects the current game & device role, with one-click buttons to switch
 * between Console, Controller, Main Controller, or Whole Platform.
 */
export function openBugReportModal(options = {}) {
    if (typeof document === "undefined")
        return;
    attachBugErrorCapture();
    if (isBridgeIframe() && !options.onSubmit) {
        const bridgeMessage = {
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
    let selectedRole = options.defaultRole ?? "console";
    let selectedTargetType = options.defaultTargetType ?? (options.defaultGameId ? "game" : "platform");
    let selectedGameId = options.defaultGameId ?? null;
    let selectedSection = options.defaultSection ?? PLATFORM_SECTIONS[0];
    const availableGames = options.availableGames ?? [];
    if (selectedGameId &&
        !availableGames.some((game) => game.id === selectedGameId)) {
        availableGames.unshift({
            id: selectedGameId,
            name: options.defaultGameName ?? selectedGameId,
        });
    }
    const overlay = document.createElement("div");
    overlay.id = MODAL_OVERLAY_ID;
    Object.assign(overlay.style, {
        position: "fixed",
        inset: "0",
        zIndex: "99999",
        background: "rgba(24, 24, 27, 0.58)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: "16px",
        fontFamily: '"Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif',
    });
    const dialog = document.createElement("div");
    Object.assign(dialog.style, {
        width: "100%",
        maxWidth: "520px",
        maxHeight: "90vh",
        overflowY: "auto",
        background: "#fffdf7",
        color: "#18181b",
        border: "3px solid #18181b",
        boxShadow: "6px 6px 0 #18181b",
        borderRadius: "20px",
        padding: "22px",
        display: "flex",
        flexDirection: "column",
        gap: "14px",
    });
    const headerRow = document.createElement("div");
    Object.assign(headerRow.style, {
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        gap: "12px",
    });
    const heading = document.createElement("h2");
    heading.textContent = "Report a Beta Bug";
    Object.assign(heading.style, {
        fontSize: "1.25rem",
        fontWeight: "900",
        margin: "0",
    });
    const closeButton = document.createElement("button");
    closeButton.type = "button";
    closeButton.textContent = "✕";
    Object.assign(closeButton.style, {
        width: "34px",
        height: "34px",
        borderRadius: "10px",
        border: "2.5px solid #18181b",
        background: "#f5efe2",
        color: "#18181b",
        fontWeight: "900",
        cursor: "pointer",
    });
    closeButton.addEventListener("click", () => overlay.remove());
    headerRow.append(heading, closeButton);
    // Device / Role quick switchers
    const roleLabel = document.createElement("div");
    roleLabel.textContent = "WHERE DID THIS HAPPEN?";
    Object.assign(roleLabel.style, {
        fontSize: "0.75rem",
        fontWeight: "900",
        letterSpacing: "0.06em",
        color: "#57534e",
    });
    const roleRow = document.createElement("div");
    Object.assign(roleRow.style, {
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
    });
    const roleButtons = new Map();
    const styleToggleButton = (button, active) => {
        Object.assign(button.style, {
            padding: "8px 13px",
            borderRadius: "10px",
            border: "2.5px solid #18181b",
            boxShadow: active ? "2px 2px 0 #18181b" : "none",
            background: active ? "#ffcf56" : "#f5efe2",
            color: "#18181b",
            fontWeight: "900",
            fontSize: "0.84rem",
            cursor: "pointer",
        });
    };
    for (const option of ROLE_OPTIONS) {
        const button = document.createElement("button");
        button.type = "button";
        button.textContent = option.label;
        styleToggleButton(button, option.value === selectedRole);
        button.addEventListener("click", () => {
            selectedRole = option.value;
            for (const [roleKey, roleButton] of roleButtons) {
                styleToggleButton(roleButton, roleKey === selectedRole);
            }
        });
        roleButtons.set(option.value, button);
        roleRow.appendChild(button);
    }
    // Target switcher: Game vs Whole Platform
    const targetRow = document.createElement("div");
    Object.assign(targetRow.style, {
        display: "flex",
        flexWrap: "wrap",
        gap: "8px",
        alignItems: "center",
    });
    const gameTargetButton = document.createElement("button");
    gameTargetButton.type = "button";
    gameTargetButton.textContent = "Specific Game";
    const platformTargetButton = document.createElement("button");
    platformTargetButton.type = "button";
    platformTargetButton.textContent = "Whole Platform";
    const selectorElement = document.createElement("select");
    Object.assign(selectorElement.style, {
        width: "100%",
        padding: "10px 12px",
        borderRadius: "10px",
        border: "2.5px solid #18181b",
        background: "#ffffff",
        color: "#18181b",
        fontWeight: "800",
        fontSize: "0.92rem",
    });
    const syncTargetUi = () => {
        styleToggleButton(gameTargetButton, selectedTargetType === "game");
        styleToggleButton(platformTargetButton, selectedTargetType === "platform");
        selectorElement.innerHTML = "";
        if (selectedTargetType === "game") {
            if (availableGames.length === 0) {
                const fallbackOption = document.createElement("option");
                fallbackOption.value = selectedGameId ?? "";
                fallbackOption.textContent =
                    options.defaultGameName ?? selectedGameId ?? "Current Game";
                selectorElement.appendChild(fallbackOption);
            }
            else {
                for (const game of availableGames) {
                    const item = document.createElement("option");
                    item.value = game.id;
                    item.textContent = game.name;
                    if (game.id === selectedGameId)
                        item.selected = true;
                    selectorElement.appendChild(item);
                }
                if (!selectedGameId && availableGames[0]) {
                    selectedGameId = availableGames[0].id;
                }
            }
        }
        else {
            for (const section of PLATFORM_SECTIONS) {
                const item = document.createElement("option");
                item.value = section;
                item.textContent = section;
                if (section === selectedSection)
                    item.selected = true;
                selectorElement.appendChild(item);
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
        }
        else {
            selectedSection = selectorElement.value;
        }
    });
    targetRow.append(gameTargetButton, platformTargetButton);
    syncTargetUi();
    const titleInput = document.createElement("input");
    titleInput.type = "text";
    titleInput.placeholder = "Short summary (e.g., Joystick stuck after round 2)";
    titleInput.maxLength = 140;
    Object.assign(titleInput.style, {
        width: "100%",
        padding: "11px 12px",
        borderRadius: "10px",
        border: "2.5px solid #18181b",
        background: "#ffffff",
        fontWeight: "700",
        fontSize: "0.94rem",
    });
    const descriptionInput = document.createElement("textarea");
    descriptionInput.rows = 4;
    descriptionInput.placeholder = "What happened? Steps to reproduce help a ton.";
    descriptionInput.required = true;
    Object.assign(descriptionInput.style, {
        width: "100%",
        padding: "11px 12px",
        borderRadius: "10px",
        border: "2.5px solid #18181b",
        background: "#ffffff",
        fontFamily: "inherit",
        fontSize: "0.94rem",
        resize: "vertical",
    });
    const statusLine = document.createElement("div");
    Object.assign(statusLine.style, {
        fontSize: "0.84rem",
        fontWeight: "800",
        color: "#57534e",
    });
    statusLine.textContent =
        "Auto-attaches app/game version, role, device info, and recent error logs.";
    const submitButton = document.createElement("button");
    submitButton.type = "button";
    submitButton.textContent = "Submit Bug Report";
    Object.assign(submitButton.style, {
        width: "100%",
        padding: "12px",
        borderRadius: "12px",
        border: "3px solid #18181b",
        boxShadow: "4px 4px 0 #18181b",
        background: "#e63946",
        color: "#fffdf7",
        fontWeight: "900",
        fontSize: "1rem",
        cursor: "pointer",
    });
    submitButton.addEventListener("click", async () => {
        const description = descriptionInput.value.trim();
        if (!description) {
            statusLine.style.color = "#b91c1c";
            statusLine.textContent = "Please describe what went wrong before submitting.";
            return;
        }
        submitButton.disabled = true;
        statusLine.style.color = "#57534e";
        statusLine.textContent = "Sending bug report…";
        const chosenGame = availableGames.find((game) => game.id === selectedGameId);
        const payload = {
            targetType: selectedTargetType,
            gameId: selectedTargetType === "game" ? selectedGameId : null,
            gameName: selectedTargetType === "game"
                ? (chosenGame?.name ?? options.defaultGameName ?? selectedGameId)
                : null,
            section: selectedTargetType === "platform" ? selectedSection : null,
            role: selectedRole,
            title: titleInput.value.trim() || description.slice(0, 80),
            description,
            diagnostics: {
                appVersion: options.appVersion ?? "0.1.0-beta",
                gameVersion: chosenGame?.version,
                userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
                viewport: typeof window !== "undefined"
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
            }
            else {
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
            statusLine.style.color = "#15803d";
            statusLine.textContent = "Thanks! Bug report submitted.";
            setTimeout(() => overlay.remove(), 900);
        }
        catch (error) {
            submitButton.disabled = false;
            statusLine.style.color = "#b91c1c";
            statusLine.textContent = `Could not submit right now (${error instanceof Error ? error.message : "network error"}).`;
        }
    });
    dialog.append(headerRow, roleLabel, roleRow, targetRow, selectorElement, titleInput, descriptionInput, statusLine, submitButton);
    overlay.appendChild(dialog);
    overlay.addEventListener("click", (event) => {
        if (event.target === overlay)
            overlay.remove();
    });
    document.body.appendChild(overlay);
}
