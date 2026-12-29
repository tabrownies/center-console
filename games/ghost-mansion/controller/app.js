import { createControllerClient } from "/sdk/controller.js";
import { createVirtualJoystick } from "/sdk/controller/components/joystick.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { getMap } from "/console/config.js";
import { drawArena } from "/console/render.js";
import { createControllerAudio } from "/console/sound.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").PlayerStatus} PlayerStatus
 */

/** @type {import("/sdk/controller.js").ControllerClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const controller = createControllerClient();
const audio = createControllerAudio();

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

const appElement = requireElement("app");
const proximityGlow = requireElement("proximity-glow");
const roleLabel = requireElement("role-label");
const playerIdLabel = requireElement("player-id");
const mapCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("map-canvas")
);
const mapCanvasContext = mapCanvas.getContext("2d");
if (!mapCanvasContext) {
  throw new Error("Could not initialize 2D context for #map-canvas");
}
const mapContext = mapCanvasContext;
const joystickBase = requireElement("joystick-base");
const joystickKnob = requireElement("joystick-knob");
const actionButton = requireElement("action-button");
const aimJoystickBase = requireElement("aim-joystick-base");
const aimJoystickKnob = requireElement("aim-joystick-knob");
const rightTouchZone = requireElement("right-touch-zone");
const meterLabel = requireElement("meter-label");
const meterFill = requireElement("meter-fill");
const fullscreenButton = document.getElementById("fullscreen-button");
const lobbyWait = requireElement("lobby-wait");
const lobbyWaitTitle = requireElement("lobby-wait-title");
const lobbyWaitSubtitle = requireElement("lobby-wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const lobbyMapsElement = requireElement("lobby-maps");
const lobbyHostActions = requireElement("lobby-host-actions");
const lobbyStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("lobby-start-button")
);
const lobbyRandomGhostButton = /** @type {HTMLButtonElement} */ (
  requireElement("lobby-random-ghost-button")
);
const lobbyLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("lobby-launcher-button")
);
const countdownOverlay = requireElement("countdown-overlay");
const caughtFlash = requireElement("caught-flash");
/** @type {PlayerStatus | null} */
let previousStatus = null;
const controlsElement = requireElement("controls");
const meterWrap = requireElement("meter-wrap");
const leaveLobbyWrap = requireElement("leave-lobby-wrap");
const leaveLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("leave-lobby-button")
);

/** @param {boolean} isWaiting */
function setWaitingUI(isWaiting) {
  controlsElement.style.display = isWaiting ? "none" : "flex";
  meterWrap.style.display = isWaiting ? "none" : "flex";
  leaveLobbyWrap.style.display = isWaiting ? "flex" : "none";
}

leaveLobbyButton.addEventListener("click", () => {
  controller.send({ type: "leave_lobby" });
  controller.promptName();
  resetToWaiting("Enter name to join");
});
const winnerOverlay = requireElement("winner-overlay");
const winnerTitle = requireElement("winner-title");
const winnerSubtitle = requireElement("winner-subtitle");
const winnerHostActions = requireElement("winner-host-actions");
const winnerPlayAgainButton = /** @type {HTMLButtonElement} */ (
  requireElement("winner-play-again-button")
);
const winnerLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("winner-lobby-button")
);
const winnerLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("winner-launcher-button")
);
const mainMenuModal = requireElement("main-menu-modal");
const mainMenuStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("main-menu-start")
);
const mainMenuRandomGhostButton = /** @type {HTMLButtonElement} */ (
  requireElement("main-menu-random-ghost")
);
const mainMenuLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("main-menu-lobby")
);
const mainMenuLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("main-menu-launcher")
);
const mainMenuCloseButton = /** @type {HTMLButtonElement} */ (
  requireElement("main-menu-close")
);

/** @type {import("../types.js").GamePhase} */
let currentPhase = "lobby";
let lobbyPlayerCount = 0;
/** @type {import("../types.js").LobbyPlayer[]} */
let latestLobbyPlayers = [];
/** @type {import("../types.js").LobbyMapOption[]} */
let latestLobbyMaps = [];
let latestSelectedMapId = "random";

function renderLobbyMaps() {
  lobbyMapsElement.innerHTML = "";
  const mapOptions = [
    { id: "random", name: "Random" },
    ...latestLobbyMaps,
  ];
  for (const mapOption of mapOptions) {
    const mapButton = document.createElement("button");
    mapButton.type = "button";
    mapButton.className = "map-pill";
    const isSelected = mapOption.id === latestSelectedMapId;
    mapButton.classList.toggle("selected", isSelected);
    mapButton.setAttribute("aria-pressed", String(isSelected));
    mapButton.textContent = mapOption.name;
    mapButton.addEventListener("click", () => {
      controller.sendMainControllerMessage({
        type: "main_select_map",
        mapId: mapOption.id,
      });
    });
    lobbyMapsElement.appendChild(mapButton);
  }
}

/** @param {import("../types.js").LobbyPlayer[]} players */
function renderLobbyPlayers(players) {
  const canPickGhost =
    controller.isMainController() && currentPhase === "lobby";
  lobbyPlayersElement.innerHTML = "";
  for (const player of players) {
    const element = document.createElement(canPickGhost ? "button" : "span");
    if (element instanceof HTMLButtonElement) {
      element.type = "button";
      element.style.cursor = "pointer";
      element.style.touchAction = "manipulation";
      element.style.color = "#f8fafc";
      element.style.fontFamily = "inherit";
      element.addEventListener("click", () => {
        controller.sendMainControllerMessage({
          type: "main_select_ghost",
          playerId: player.playerId,
        });
      });
    }
    Object.assign(element.style, {
      padding: "6px 13px",
      borderRadius: "999px",
      background: player.isGhost ? "rgba(168, 85, 247, 0.28)" : "#241f38",
      border: `2px solid ${player.color}`,
      fontWeight: "700",
      fontSize: "0.9rem",
    });
    element.textContent = player.isGhost
      ? `👻 Ghost: ${player.name}`
      : player.name;
    lobbyPlayersElement.appendChild(element);
  }
}

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isEnded = currentPhase === "ended";
  const hasEnoughPlayers = lobbyPlayerCount >= 2;
  const startDisabled = isLobby && !hasEnoughPlayers;
  const selectedGhost = latestLobbyPlayers.find((player) => player.isGhost);

  mainMenuStartButton.classList.toggle("hidden", !isLobby && !isEnded);
  mainMenuStartButton.textContent = isEnded ? "Play Again" : "Start Game";
  mainMenuStartButton.disabled = startDisabled;
  mainMenuRandomGhostButton.classList.toggle("hidden", !isLobby);
  mainMenuRandomGhostButton.disabled = startDisabled;
  mainMenuLobbyButton.classList.toggle("hidden", isLobby);

  lobbyHostActions.classList.toggle("hidden", !isMainController || !isLobby);
  lobbyStartButton.disabled = startDisabled;
  lobbyRandomGhostButton.disabled = startDisabled;

  winnerHostActions.classList.toggle("hidden", !isMainController || !isEnded);
  mainMenuButton.setVisible(!isLobby && !isEnded);

  if (isLobby) {
    renderLobbyPlayers(latestLobbyPlayers);
    if (isMainController) {
      renderLobbyMaps();
    }
    lobbyWaitTitle.textContent = isMainController
      ? hasEnoughPlayers
        ? "Ready to Haunt!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    if (!hasEnoughPlayers) {
      lobbyWaitSubtitle.textContent = `${lobbyPlayerCount} / 2 players needed to start`;
    } else if (isMainController) {
      lobbyWaitSubtitle.textContent = selectedGhost
        ? `👻 ${selectedGhost.name} is the Ghost — tap a player to change`
        : "Tap a player below to pick the Ghost (or Random)";
    } else {
      lobbyWaitSubtitle.textContent = selectedGhost
        ? `👻 ${selectedGhost.name} is the Ghost`
        : `${lobbyPlayerCount} players ready`;
    }
  }
}

function openMainMenu() {
  updateHostControls();
  mainMenuModal.classList.remove("hidden");
}

function closeMainMenu() {
  mainMenuModal.classList.add("hidden");
}

const mainMenuButton = mountMainControllerMenuButton({
  controller,
  onOpenMenu: openMainMenu,
});
mainMenuButton.setVisible(false);

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeMainMenu();
  }
  updateHostControls();
});

mainMenuStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_start_game" });
  closeMainMenu();
});

mainMenuRandomGhostButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_random_ghost" });
});

mainMenuLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_return_to_lobby" });
  closeMainMenu();
});

mainMenuLauncherButton.addEventListener("click", () => {
  closeMainMenu();
  controller.returnToLauncher();
});

mainMenuCloseButton.addEventListener("click", closeMainMenu);

mainMenuModal.addEventListener("click", (event) => {
  if (event.target === mainMenuModal) {
    closeMainMenu();
  }
});

lobbyStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_start_game" });
});

lobbyRandomGhostButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_random_ghost" });
});

lobbyLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

winnerPlayAgainButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_start_game" });
});

winnerLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "main_return_to_lobby" });
});

winnerLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

controller.onNameChange((name) => {
  playerIdLabel.textContent = name || "";
});

/** @param {string} labelText */
function resetToWaiting(labelText) {
  roleLabel.textContent = labelText;
  roleLabel.style.color = "#cbd5e1";
  appElement.className = "";
  proximityGlow.style.boxShadow = "inset 0 0 0 0 rgba(168, 85, 247, 0)";
  winnerOverlay.style.display = "none";
}

// Fullscreen toggle (shown on browsers that support it, e.g. Android Chrome)
if (fullscreenButton && document.documentElement?.requestFullscreen) {
  fullscreenButton.style.display = "inline-block";
  fullscreenButton.addEventListener("click", () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
    } else {
      document.exitFullscreen().catch(() => {});
    }
  });
}

// Receive state updates from Console
controller.onMessage((message) => {
  if (message.type === "lobby_state") {
    currentPhase = "lobby";
    latestLobbyPlayers = message.players ?? [];
    latestLobbyMaps = message.maps ?? [];
    latestSelectedMapId = message.selectedMapId ?? "random";
    lobbyPlayerCount = latestLobbyPlayers.length;
    lobbyWait.style.display = "flex";
    setWaitingUI(true);
    resetToWaiting("Lobby");
    updateHostControls();
    return;
  }

  if (message.type === "resume_game") {
    currentPhase = "playing";
    updateHostControls();
    lobbyWait.style.display = "none";
    setWaitingUI(false);
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "playing";
    updateHostControls();
    lobbyWait.style.display = "flex";
    setWaitingUI(true);
    lobbyWaitTitle.textContent = "Game in progress";
    lobbyWaitSubtitle.textContent = "Waiting for next round...";
    lobbyPlayersElement.innerHTML = "";
    resetToWaiting("Game in progress — waiting for next round...");
    return;
  }

  currentPhase = message.phase;
  updateHostControls();
  lobbyWait.style.display = "none";
  setWaitingUI(false);
  if (message.countdown > 0) {
    countdownOverlay.textContent = String(message.countdown);
    countdownOverlay.style.display = "flex";
  } else {
    countdownOverlay.style.display = "none";
  }
  const isGhost = message.role === "ghost";
  roleLabel.textContent = isGhost ? "GHOST" : "SEEKER";
  roleLabel.style.color = isGhost ? "#d8b4fe" : message.color || "#4ade80";
  actionButton.textContent = "CHARGE";
  actionButton.style.display = isGhost ? "flex" : "none";
  aimJoystickBase.style.display = isGhost ? "none" : "flex";
  if (isGhost || message.status === "downed" || message.phase !== "playing") {
    if (aimPointerId !== null) resetAimJoystick();
  }

  meterLabel.textContent = isGhost ? "Health" : "Flashlight";
  meterFill.style.background = isGhost
    ? "linear-gradient(90deg, #a855f7, #f0abfc)"
    : "#fde047";
  meterFill.style.width = `${Math.round((message.meterRatio ?? 1) * 100)}%`;

  // Red on downed/lost, green on win
  appElement.className = "";
  if (message.status === "downed" || message.status === "lost") {
    appElement.classList.add("status-downed");
  } else if (message.status === "won") {
    appElement.classList.add("status-won");
  }

  // Flash "CAUGHT!" across the screen when transitioning to downed
  if (message.status === "downed" && previousStatus !== "downed") {
    caughtFlash.classList.remove("active");
    void caughtFlash.offsetWidth;
    caughtFlash.classList.add("active");
    audio.playCaught();
  }
  previousStatus = message.status;

  // Show winner overlay on all phones when match ends
  if (message.phase === "ended") {
    winnerTitle.textContent =
      message.winner === "seekers"
        ? "Seekers Win!"
        : message.winner === "ghost"
          ? "Ghost Wins!"
          : "Time Up — Draw!";
    winnerSubtitle.textContent =
      message.status === "won"
        ? "You win!"
        : message.status === "lost"
          ? "You lose!"
          : "No winner this round";
    winnerOverlay.style.background =
      message.status === "won"
        ? "rgba(20, 83, 45, 0.85)"
        : message.status === "lost"
          ? "rgba(127, 29, 29, 0.85)"
          : "rgba(13, 11, 20, 0.82)";
    winnerOverlay.style.display = "flex";
  } else {
    winnerOverlay.style.display = "none";
  }

  // Purple proximity glow + dynamic heartbeat on seeker phones
  const proximity = message.proximity ?? 0;
  if (!isGhost && message.phase === "playing" && message.status !== "downed") {
    audio.updateProximity(proximity);
  }
  if (!isGhost && proximity > 0.02) {
    const spread = Math.round(14 + proximity * 55);
    const alpha = (0.2 + proximity * 0.7).toFixed(2);
    proximityGlow.style.boxShadow = `inset 0 0 ${spread}px ${Math.round(spread * 0.45)}px rgba(168, 85, 247, ${alpha})`;
  } else {
    proximityGlow.style.boxShadow = "inset 0 0 0 0 rgba(168, 85, 247, 0)";
  }

  if (message.state) {
    drawArena(mapContext, message.state, {
      showGhostAlways: isGhost,
      level: getMap(message.mapId),
    });
  }
});

preventMobileZoom(
  [joystickBase, rightTouchZone, aimJoystickBase, actionButton],
  { doubleClick: true }
);

// Generous right-side touch zone (handles Seeker aim/light pad OR Ghost charge button
// with independent multi-touch pointerId tracking)
/** @type {number | null} */
let aimPointerId = null;
/** @type {number | null} */
let actionPointerId = null;
let aimOriginX = 0;
let aimOriginY = 0;
const aimDeadzonePx = 18;

function isGhostActionActive() {
  return actionButton.style.display !== "none";
}

/**
 * @param {number} clientX
 * @param {number} clientY
 */
function updateAimJoystick(clientX, clientY) {
  const dx = clientX - aimOriginX;
  const dy = clientY - aimOriginY;
  const distance = Math.hypot(dx, dy);
  const clamped = Math.min(distance, maxRadius);
  const angle = Math.atan2(dy, dx);
  const offsetX = Math.cos(angle) * clamped;
  const offsetY = Math.sin(angle) * clamped;

  if (distance < aimDeadzonePx) {
    aimJoystickKnob.style.transform = "translate(-50%, -50%)";
    controller.setStick("right", 0, 0);
  } else {
    aimJoystickKnob.style.transform = `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;
    controller.setStick("right", offsetX / maxRadius, offsetY / maxRadius);
  }
  controller.setButton("a", true);
}

function resetAimJoystick() {
  aimPointerId = null;
  aimJoystickBase.classList.remove("active");
  aimJoystickKnob.style.transform = "translate(-50%, -50%)";
  controller.setStick("right", 0, 0);
  controller.setButton("a", false);
}

function releaseActionButton() {
  actionPointerId = null;
  actionButton.classList.remove("pressed");
  controller.setButton("a", false);
}

rightTouchZone.addEventListener("pointerdown", (event) => {
  if (isGhostActionActive()) {
    if (actionPointerId !== null) return;
    actionPointerId = event.pointerId;
    rightTouchZone.setPointerCapture(event.pointerId);
    actionButton.classList.add("pressed");
    controller.setButton("a", true);
  } else {
    if (aimPointerId !== null) return;
    aimPointerId = event.pointerId;
    aimOriginX = event.clientX;
    aimOriginY = event.clientY;
    rightTouchZone.setPointerCapture(event.pointerId);
    aimJoystickBase.classList.add("active");
    updateAimJoystick(event.clientX, event.clientY);
  }
});

rightTouchZone.addEventListener("pointermove", (event) => {
  if (event.pointerId === aimPointerId) {
    updateAimJoystick(event.clientX, event.clientY);
  }
});

rightTouchZone.addEventListener("pointerup", (event) => {
  if (event.pointerId === aimPointerId) resetAimJoystick();
  if (event.pointerId === actionPointerId) releaseActionButton();
});

rightTouchZone.addEventListener("pointercancel", (event) => {
  if (event.pointerId === aimPointerId) resetAimJoystick();
  if (event.pointerId === actionPointerId) releaseActionButton();
});

// Virtual joystick (pointer events)
const maxRadius = 42;
createVirtualJoystick({
  base: joystickBase,
  knob: joystickKnob,
  maximumRadius: maxRadius,
  controller,
  stick: "left",
});
