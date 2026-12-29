import { createControllerClient } from "/sdk/controller.js";
import { createVirtualJoystick } from "/sdk/controller/components/joystick.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { escapeHtml } from "/sdk/tools/html.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").LobbyMapOption} LobbyMapOption
 * @typedef {import("../types.js").LobbyPlayerSummary} LobbyPlayerSummary
 * @typedef {import("../types.js").MapPoolSize} MapPoolSize
 */

/** @type {import("/sdk/controller.js").ControllerClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const controller = createControllerClient();

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function requireElement(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element #${id}`);
  }
  return element;
}

const screens = {
  wait: requireElement("screen-wait"),
  pad: requireElement("screen-pad"),
};

const waitTitle = requireElement("wait-title");
const waitSubtitle = requireElement("wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const waitHostActions = requireElement("wait-host-actions");
const hostLobbySettings = requireElement("host-lobby-settings");
const hostModePvpButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-mode-pvp-button")
);
const hostModeCampaignButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-mode-campaign-button")
);
const hostPvpSettings = requireElement("host-pvp-settings");
const hostCampaignSettings = requireElement("host-campaign-settings");
const hostPoolSmallButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-pool-small-button")
);
const hostPoolLargeButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-pool-large-button")
);
const hostPvpPowerupsButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-pvp-powerups-button")
);
const hostMapPillsElement = requireElement("host-map-pills");
const hostMissionDecreaseTenButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-mission-decrease-ten-button")
);
const hostMissionDecreaseOneButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-mission-decrease-one-button")
);
const hostMissionLabel = requireElement("host-mission-label");
const hostMissionIncreaseOneButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-mission-increase-one-button")
);
const hostMissionIncreaseTenButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-mission-increase-ten-button")
);
const hostCampaignPowerupsButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-campaign-powerups-button")
);
const waitStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-start-button")
);
const waitRetryButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-retry-button")
);
const waitLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-lobby-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);

const tankNameElement = requireElement("tank-name");
const shellPipsElement = requireElement("shell-pips");
const minePipsElement = requireElement("mine-pips");
const statusBanner = requireElement("status-banner");

const driveStick = requireElement("drive-stick");
const driveKnob = requireElement("drive-knob");
const aimStick = requireElement("aim-stick");
const aimKnob = requireElement("aim-knob");
const aimLabel = requireElement("aim-label");
const bombButton = requireElement("bomb-button");

/** @param {"wait" | "pad"} name */
function showScreen(name) {
  for (const [key, element] of Object.entries(screens)) {
    element.classList.toggle("active", key === name);
  }
}

/**
 * @param {string} title
 * @param {string} [subtitle]
 * @param {LobbyPlayerSummary[]} [players]
 */
function showWaiting(title, subtitle = "", players = []) {
  waitTitle.textContent = title;
  waitSubtitle.textContent = subtitle;
  lobbyPlayersElement.innerHTML = players
    .map(
      (p) =>
        `<span class="pill" style="border-color: ${p.color};">${escapeHtml(p.name)}</span>`
    )
    .join("");
  showScreen("wait");
}

preventMobileZoom([driveStick, aimStick, bombButton], { doubleClick: true });

// ======================== DRIVE JOYSTICK ========================

let consoleSupportsDragAim = false;

createVirtualJoystick({
  base: driveStick,
  knob: driveKnob,
  maximumRadius: 42,
  controller,
  stick: "left",
});

// ======================== DRAG AIM & FIRE STICK ========================

function pulseAimFeedback(ms = 14) {
  aimStick.classList.add("fired");
  setTimeout(() => aimStick.classList.remove("fired"), 110);
  controller.vibrate(ms);
}

/** @type {ReturnType<typeof setTimeout> | null} */
let fallbackFireTimer = null;
function triggerFallbackFire() {
  if (fallbackFireTimer !== null) {
    clearTimeout(fallbackFireTimer);
    controller.setButton("a", false);
  }
  controller.setButton("a", true);
  fallbackFireTimer = setTimeout(() => {
    fallbackFireTimer = null;
    controller.setButton("a", false);
  }, 50);
}

/**
 * @param {HTMLElement} baseEl
 * @param {HTMLElement} knobEl
 * @param {HTMLElement} labelEl
 */
function wireAimFireStick(baseEl, knobEl, labelEl) {
  /** @type {number | null} */
  let pointerId = null;
  let anchorX = 0;
  let anchorY = 0;
  let downTime = 0;
  let hasDraggedOut = false;
  let armed = false;
  /** @type {number | null} */
  let lastAngle = null;
  const maxRadius = 48;
  const cancelRadius = 12;

  /**
   * @param {string} text
   * @param {string} [mode]
   */
  function setLabel(text, mode = "") {
    labelEl.textContent = text;
    labelEl.classList.toggle("armed", mode === "armed");
    labelEl.classList.toggle("canceling", mode === "canceling");
  }

  function reset() {
    pointerId = null;
    hasDraggedOut = false;
    armed = false;
    lastAngle = null;
    knobEl.style.transform = "translate(-50%, -50%)";
    knobEl.textContent = "⊕";
    baseEl.classList.remove("armed", "canceling");
    setLabel("Aim & Fire");
    controller.setStick("right", 0, 0);
  }

  /**
   * @param {number} clientX
   * @param {number} clientY
   */
  function update(clientX, clientY) {
    const dx = clientX - anchorX;
    const dy = clientY - anchorY;
    const dist = Math.hypot(dx, dy);
    const clamped = Math.min(dist, maxRadius);
    const angle = Math.atan2(dy, dx);
    const ox = dist > 0.001 ? Math.cos(angle) * clamped : 0;
    const oy = dist > 0.001 ? Math.sin(angle) * clamped : 0;
    knobEl.style.transform = `translate(calc(-50% + ${ox}px), calc(-50% + ${oy}px))`;

    if (dist >= cancelRadius) {
      hasDraggedOut = true;
      armed = true;
      lastAngle = angle;
      knobEl.textContent = "⊕";
      baseEl.classList.add("armed");
      baseEl.classList.remove("canceling");
      setLabel("Release to Fire", "armed");
      // Always stream magnitude >= 0.45 while armed so TV aim sightline stays locked on
      const normMag = Math.max(0.45, clamped / maxRadius);
      controller.setStick("right", Math.cos(angle) * normMag, Math.sin(angle) * normMag);
    } else {
      armed = false;
      if (hasDraggedOut) {
        knobEl.textContent = "✕";
        baseEl.classList.remove("armed");
        baseEl.classList.add("canceling");
        setLabel("Release to Cancel", "canceling");
        controller.setStick("right", 0, 0);
      }
    }
  }

  baseEl.addEventListener("pointerdown", (event) => {
    if (pointerId !== null) return;
    pointerId = event.pointerId;
    anchorX = event.clientX;
    anchorY = event.clientY;
    downTime = performance.now();
    hasDraggedOut = false;
    armed = false;
    lastAngle = null;
    try {
      baseEl.setPointerCapture(event.pointerId);
    } catch {
      // fallback to window listeners
    }
  });

  window.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointerId) return;
    update(event.clientX, event.clientY);
  });

  /**
   * @param {PointerEvent} event
   * @param {boolean} isCancel
   */
  function finishAim(event, isCancel) {
    if (event.pointerId !== pointerId) return;
    const heldMs = performance.now() - downTime;
    const fireAngle = lastAngle;
    const shouldQuickFire = !isCancel && !hasDraggedOut && heldMs < 350;

    if (armed && fireAngle !== null) {
      if (consoleSupportsDragAim) {
        reset();
        controller.send({ type: "aim_fire", angle: fireAngle });
      } else {
        // Backwards-compatible fallback if the TV console tab hasn't been refreshed yet
        triggerFallbackFire();
        reset();
      }
      pulseAimFeedback(15);
    } else if (shouldQuickFire) {
      reset();
      if (consoleSupportsDragAim) {
        controller.send({ type: "quick_fire" });
      } else {
        triggerFallbackFire();
      }
      pulseAimFeedback(12);
    } else {
      reset();
    }
  }

  window.addEventListener("pointerup", (event) => finishAim(event, false));
  window.addEventListener("pointercancel", (event) => finishAim(event, true));
}

wireAimFireStick(aimStick, aimKnob, aimLabel);

// ======================== BOMB BUTTON ========================

/**
 * @param {HTMLElement} buttonEl
 * @param {import("/sdk/protocol.js").Button} buttonName
 */
function wireButton(buttonEl, buttonName) {
  /** @type {number | null} */
  let pointerId = null;
  buttonEl.addEventListener("pointerdown", (event) => {
    if (pointerId !== null) return;
    pointerId = event.pointerId;
    try {
      buttonEl.setPointerCapture(event.pointerId);
    } catch {
      // fallback to window listeners
    }
    buttonEl.classList.add("pressed");
    controller.setButton(buttonName, true);
  });
  /** @param {PointerEvent} event */
  function release(event) {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    buttonEl.classList.remove("pressed");
    controller.setButton(buttonName, false);
  }
  window.addEventListener("pointerup", release);
  window.addEventListener("pointercancel", release);
}

wireButton(bombButton, "b");

// ======================== SDK EVENTS ========================

/**
 * @param {HTMLElement} container
 * @param {number} filled
 * @param {number} total
 * @param {string} className
 */
function renderPips(container, filled, total, className) {
  let html = "";
  for (let i = 0; i < total; i++) {
    html += `<span class="${className} ${i >= filled ? "empty" : ""}"></span>`;
  }
  container.innerHTML = html;
}

/** @type {import("../types.js").GamePhase} */
let currentPhase = "lobby";
/** @type {import("../types.js").GameMode} */
let currentMode = "pvp";
/** @type {MapPoolSize} */
let currentMapPool = "small";
let currentSelectedMapId = "random";
/** @type {LobbyMapOption[]} */
let currentMapOptions = [];
let currentPowerupsEnabled = true;
let currentCampaignStartMission = 1;
let maximumCampaignMission = 100;
let currentCampaignWon = false;
let lobbyPlayerCount = 0;

function renderHostLobbySettings() {
  const isCampaign = currentMode === "campaign";
  hostModePvpButton.classList.toggle("active", !isCampaign);
  hostModeCampaignButton.classList.toggle("active", isCampaign);
  hostPvpSettings.classList.toggle("hidden", isCampaign);
  hostCampaignSettings.classList.toggle("hidden", !isCampaign);

  const powerupsLabel = currentPowerupsEnabled
    ? "🪂 Power-Ups: ON"
    : "🪂 Power-Ups: OFF";

  if (!isCampaign) {
    hostPoolSmallButton.classList.toggle("active", currentMapPool === "small");
    hostPoolLargeButton.classList.toggle("active", currentMapPool === "large");
    hostPvpPowerupsButton.classList.toggle("toggle-on", currentPowerupsEnabled);
    hostPvpPowerupsButton.textContent = powerupsLabel;

    hostMapPillsElement.innerHTML = "";

    const randomButton = document.createElement("button");
    randomButton.type = "button";
    randomButton.className = `host-map-pill${
      currentSelectedMapId === "random" ? " random-active" : ""
    }`;
    randomButton.textContent = "🎲 Random";
    randomButton.addEventListener("click", () => {
      controller.sendMainControllerMessage({ type: "host_select_map", mapId: "random" });
    });
    hostMapPillsElement.appendChild(randomButton);

    for (const mapOption of currentMapOptions) {
      const mapButton = document.createElement("button");
      mapButton.type = "button";
      mapButton.className = `host-map-pill${
        currentSelectedMapId === mapOption.id ? " active" : ""
      }`;
      mapButton.textContent = mapOption.name;
      mapButton.addEventListener("click", () => {
        controller.sendMainControllerMessage({ type: "host_select_map", mapId: mapOption.id });
      });
      hostMapPillsElement.appendChild(mapButton);
    }
  } else {
    hostMissionLabel.textContent = `Mission ${currentCampaignStartMission} / ${maximumCampaignMission}`;
    hostMissionDecreaseTenButton.disabled = currentCampaignStartMission <= 1;
    hostMissionDecreaseOneButton.disabled = currentCampaignStartMission <= 1;
    hostMissionIncreaseOneButton.disabled =
      currentCampaignStartMission >= maximumCampaignMission;
    hostMissionIncreaseTenButton.disabled =
      currentCampaignStartMission >= maximumCampaignMission;
    hostCampaignPowerupsButton.classList.toggle(
      "toggle-on",
      currentPowerupsEnabled
    );
    hostCampaignPowerupsButton.textContent = powerupsLabel;
  }
}

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isMatchEnd = currentPhase === "match_end";
  const minimumPlayers = currentMode === "campaign" ? 1 : 2;
  const startLabel =
    currentMode === "campaign" ? "▶ Start Campaign" : "▶ Start Battle";

  mainMenuButton.setVisible(!(isLobby || isMatchEnd));

  const showWaitActions = isMainController && (isLobby || isMatchEnd);
  waitHostActions.classList.toggle("hidden", !showWaitActions);
  hostLobbySettings.classList.toggle("hidden", !(isMainController && isLobby));

  if (isMainController && isLobby) {
    renderHostLobbySettings();
  }

  waitStartButton.classList.toggle("hidden", !isLobby);
  waitStartButton.textContent = startLabel;
  waitStartButton.disabled = lobbyPlayerCount < minimumPlayers;

  const showRetry = isMatchEnd && currentMode === "campaign" && !currentCampaignWon;
  waitRetryButton.classList.toggle("hidden", !showRetry);
  waitLobbyButton.classList.toggle("hidden", !isMatchEnd);

  if (isLobby) {
    waitTitle.textContent = isMainController
      ? lobbyPlayerCount >= minimumPlayers
        ? currentMode === "campaign"
          ? "Ready for Campaign!"
          : "Ready for Battle!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    waitSubtitle.textContent =
      lobbyPlayerCount >= minimumPlayers
        ? `${lobbyPlayerCount} tank${lobbyPlayerCount === 1 ? "" : "s"} ready`
        : `${lobbyPlayerCount} / ${minimumPlayers} tanks needed to start`;
  }
}

/** @returns {HTMLDivElement} */
function createHostMenuModal() {
  const backdrop = document.createElement("div");
  Object.assign(backdrop.style, {
    position: "fixed",
    inset: "0",
    zIndex: "10000",
    display: "none",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px",
    background: "rgba(31, 20, 12, 0.82)",
    backdropFilter: "blur(4px)",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    width: "100%",
    maxWidth: "320px",
    background: "#3d2817",
    border: "3px solid #18181b",
    borderRadius: "16px",
    boxShadow: "5px 5px 0 #18181b",
    padding: "18px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    textAlign: "center",
  });

  const heading = document.createElement("div");
  heading.textContent = "Host Menu";
  Object.assign(heading.style, {
    fontSize: "1.15rem",
    fontWeight: "900",
    color: "#fde047",
    marginBottom: "4px",
  });

  const actionContainer = document.createElement("div");
  Object.assign(actionContainer.style, {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  });

  panel.appendChild(heading);
  panel.appendChild(actionContainer);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      backdrop.style.display = "none";
    }
  });

  return backdrop;
}

const hostMenuBackdrop = createHostMenuModal();

function closeHostMenu() {
  hostMenuBackdrop.style.display = "none";
}

/**
 * @param {string} label
 * @param {string} background
 * @param {string} color
 * @param {() => void} onClick
 * @returns {HTMLButtonElement}
 */
function createHostMenuButton(label, background, color, onClick) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  Object.assign(button.style, {
    width: "100%",
    padding: "12px 16px",
    borderRadius: "10px",
    border: "2.5px solid #18181b",
    boxShadow: "3px 3px 0 #18181b",
    background,
    color,
    fontSize: "0.98rem",
    fontWeight: "900",
    cursor: "pointer",
    touchAction: "manipulation",
  });
  button.addEventListener("click", () => {
    closeHostMenu();
    onClick();
  });
  return button;
}

function openHostMenu() {
  const actionContainer = hostMenuBackdrop.firstElementChild?.lastElementChild;
  if (!actionContainer) return;
  actionContainer.innerHTML = "";

  if (currentPhase === "lobby") {
    const minimumPlayers = currentMode === "campaign" ? 1 : 2;
    const startButton = createHostMenuButton(
      currentMode === "campaign" ? "▶ Start Campaign" : "▶ Start Battle",
      "#f59e0b",
      "#1c1917",
      () => {
        controller.sendMainControllerMessage({ type: "host_start_match" });
      }
    );
    startButton.disabled = lobbyPlayerCount < minimumPlayers;
    if (startButton.disabled) {
      startButton.style.opacity = "0.45";
    }
    actionContainer.appendChild(startButton);
  } else {
    if (
      currentPhase === "match_end" &&
      currentMode === "campaign" &&
      !currentCampaignWon
    ) {
      actionContainer.appendChild(
        createHostMenuButton("↻ Retry Mission", "#f59e0b", "#1c1917", () => {
          controller.sendMainControllerMessage({ type: "host_retry_campaign" });
        })
      );
    }
    actionContainer.appendChild(
      createHostMenuButton("↩ Return to Game Lobby", "#d97706", "#1c1917", () => {
        controller.sendMainControllerMessage({ type: "host_return_lobby" });
      })
    );
  }

  actionContainer.appendChild(
    createHostMenuButton("🏠 Back to Game Launcher", "#ef4444", "#ffffff", () => {
      controller.returnToLauncher();
    })
  );
  actionContainer.appendChild(
    createHostMenuButton("Close", "#2b1d12", "#fef3c7", () => {})
  );

  hostMenuBackdrop.style.display = "flex";
}

const mainMenuButton = mountMainControllerMenuButton({
  controller,
  onOpenMenu: openHostMenu,
});
mainMenuButton.setVisible(false);

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) closeHostMenu();
  updateHostControls();
});

hostModePvpButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_set_mode", mode: "pvp" });
});

hostModeCampaignButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_set_mode", mode: "campaign" });
});

hostPoolSmallButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_set_map_pool", mapPool: "small" });
});

hostPoolLargeButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_set_map_pool", mapPool: "large" });
});

hostPvpPowerupsButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_toggle_powerups" });
});

hostCampaignPowerupsButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_toggle_powerups" });
});

/** @param {number} missionDelta */
function stepCampaignMission(missionDelta) {
  const targetMission = Math.max(
    1,
    Math.min(maximumCampaignMission, currentCampaignStartMission + missionDelta)
  );
  controller.sendMainControllerMessage({
    type: "host_set_campaign_mission",
    mission: targetMission,
  });
}

hostMissionDecreaseTenButton.addEventListener("click", () => {
  stepCampaignMission(-10);
});

hostMissionDecreaseOneButton.addEventListener("click", () => {
  stepCampaignMission(-1);
});

hostMissionIncreaseOneButton.addEventListener("click", () => {
  stepCampaignMission(1);
});

hostMissionIncreaseTenButton.addEventListener("click", () => {
  stepCampaignMission(10);
});

waitStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_match" });
});

waitRetryButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_retry_campaign" });
});

waitLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_lobby" });
});

waitLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "lobby_state") {
    currentPhase = "lobby";
    if (message.mode) {
      currentMode = message.mode;
    }
    if (message.mapPool) {
      currentMapPool = message.mapPool;
    }
    if (typeof message.selectedMapId === "string") {
      currentSelectedMapId = message.selectedMapId;
    }
    if (Array.isArray(message.maps)) {
      currentMapOptions = message.maps;
    }
    if (typeof message.powerupsEnabled === "boolean") {
      currentPowerupsEnabled = message.powerupsEnabled;
    }
    if (
      typeof message.campaignStartMission === "number" &&
      Number.isFinite(message.campaignStartMission)
    ) {
      currentCampaignStartMission = message.campaignStartMission;
    }
    if (
      typeof message.maxCampaignMission === "number" &&
      Number.isFinite(message.maxCampaignMission)
    ) {
      maximumCampaignMission = message.maxCampaignMission;
    }
    const readyPlayers = message.players ?? [];
    lobbyPlayerCount = readyPlayers.length;
    showWaiting("", "", readyPlayers);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "playing";
    updateHostControls();
    showWaiting("Battle in progress", "You can join when the next match starts!");
    return;
  }

  if (message.type === "tank_state") {
    currentPhase = message.phase;
    currentMode = message.mode;
    currentCampaignWon = Boolean(message.campaignWon);
    updateHostControls();
    if (message.dragAim) consoleSupportsDragAim = true;
    if (message.phase === "match_end") {
      if (message.mode === "campaign") {
        showWaiting(
          message.campaignWon ? "🏆 Campaign Complete!" : "Campaign Over",
          message.campaignSummary || `Reached Mission ${message.mission}`
        );
      } else {
        showWaiting(
          message.wins >= message.winsNeeded ? "🏆 Champion!" : "Match Over",
          `Final wins: ${message.wins} / ${message.winsNeeded}`
        );
      }
      return;
    }

    showScreen("pad");
    tankNameElement.textContent =
      message.mode === "campaign"
        ? `${message.name} · M${message.mission} · ${"♥".repeat(Math.max(0, message.lives ?? 0))}`
        : `${message.name} · ${"★".repeat(message.wins)}`;
    tankNameElement.style.color = message.colorLight || "#fde047";
    screens.pad.classList.toggle("knocked-out", !message.alive);

    if (!message.alive) {
      statusBanner.classList.remove("powerup-active");
      statusBanner.style.backgroundColor = "transparent";
      statusBanner.style.borderColor = "transparent";
      statusBanner.textContent =
        message.mode === "campaign"
          ? message.solo
            ? message.lives > 0
              ? "POW! Mission failed — retrying soon!"
              : "POW! Out of lives!"
            : "POW! Respawning if your squad clears the mission!"
          : "POW! Knocked out — wait for next round";
    } else if (message.powerUp) {
      statusBanner.classList.add("powerup-active");
      statusBanner.style.backgroundColor = message.powerUp.color;
      statusBanner.style.borderColor = "#fef08a";
      statusBanner.textContent = `${message.powerUp.label} · ${message.powerUp.remaining}s`;
    } else {
      statusBanner.classList.remove("powerup-active");
      statusBanner.style.backgroundColor = "transparent";
      statusBanner.style.borderColor = "transparent";
      statusBanner.textContent = "Drag AIM & release to fire · Center cancels · Tap = Auto-Fire";
    }

    const maxAmmo = message.maxAmmo ?? 5;
    renderPips(
      shellPipsElement,
      message.ammoLeft ?? 0,
      maxAmmo,
      maxAmmo > 5 ? "shell-pip compact" : "shell-pip"
    );
    renderPips(
      minePipsElement,
      message.minesLeft ?? 0,
      message.maxMines ?? 2,
      "mine-pip"
    );
  }
});
