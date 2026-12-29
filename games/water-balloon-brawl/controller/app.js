import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { createVirtualJoystick } from "/sdk/controller/components/joystick.js";
import { escapeHtml } from "/sdk/tools/html.js";
import { MAPS } from "/console/config.js";
import { drawPoolArena } from "/console/render.js";

/**
 * @typedef {import("/sdk/protocol.js").Button} Button
 * @typedef {import("../types.js").BrawlStateMessage} BrawlStateMessage
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").LobbyPlayer} LobbyPlayer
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
const waitStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-start-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);
const playerNameElement = requireElement("player-name");
const balloonPipsElement = requireElement("balloon-pips");
const statusBanner = requireElement("status-banner");
const miniMapCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("minimap")
);
const miniMapCanvasContext = miniMapCanvas.getContext("2d");
if (!miniMapCanvasContext) {
  throw new Error("Could not initialize 2D context for #minimap");
}
const miniMapContext = miniMapCanvasContext;

const moveStick = requireElement("move-stick");
const moveKnob = requireElement("move-knob");
const tossPad = requireElement("toss-pad");
const tossKnob = requireElement("toss-knob");
const poseButton = requireElement("pose-button");
const hostMenuBackdrop = requireElement("host-menu-backdrop");
const hostStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-start-button")
);
const hostLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-lobby-button")
);
const hostLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-launcher-button")
);
const hostCloseButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-close-button")
);

/** @type {GamePhase} */
let currentPhase = "lobby";
let lobbyPlayerCount = 0;

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isMatchEnd = currentPhase === "match_end";
  const startLabel = isMatchEnd ? "Play Again" : "Start Brawl";
  const startDisabled = isLobby && lobbyPlayerCount < 2;

  hostStartButton.classList.toggle("hidden", !isLobby && !isMatchEnd);
  hostStartButton.textContent = startLabel;
  hostStartButton.disabled = startDisabled;
  hostLobbyButton.classList.toggle("hidden", isLobby);

  const showWaitActions = isMainController && (isLobby || isMatchEnd);
  waitHostActions.classList.toggle("hidden", !showWaitActions);
  waitStartButton.textContent = startLabel;
  waitStartButton.disabled = startDisabled;
  mainMenuButton.setVisible(!isLobby);

  if (isLobby) {
    waitTitle.textContent = isMainController
      ? lobbyPlayerCount >= 2
        ? "Ready to Brawl!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    waitSubtitle.textContent =
      lobbyPlayerCount >= 2
        ? `${lobbyPlayerCount} players on deck`
        : `${lobbyPlayerCount} / 2 players needed to start`;
  }
}

function openHostMenu() {
  updateHostControls();
  hostMenuBackdrop.classList.add("open");
}

function closeHostMenu() {
  hostMenuBackdrop.classList.remove("open");
}

const mainMenuButton = mountMainControllerMenuButton({
  controller,
  onOpenMenu: openHostMenu,
});
mainMenuButton.setVisible(false);

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeHostMenu();
  }
  updateHostControls();
});

hostMenuBackdrop.addEventListener("click", (event) => {
  if (event.target === hostMenuBackdrop) {
    closeHostMenu();
  }
});

hostCloseButton.addEventListener("click", closeHostMenu);

hostStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_match" });
  closeHostMenu();
});

hostLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_to_lobby" });
  closeHostMenu();
});

hostLauncherButton.addEventListener("click", () => {
  closeHostMenu();
  controller.returnToLauncher();
});

waitStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_match" });
});

waitLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

/** @param {"wait" | "pad"} name */
function showScreen(name) {
  for (const [key, element] of Object.entries(screens)) {
    element.classList.toggle("active", key === name);
  }
}

/**
 * @param {string} title
 * @param {string} [subtitle]
 * @param {LobbyPlayer[]} [players]
 */
function showWaiting(title, subtitle = "", players = []) {
  waitTitle.textContent = title;
  waitSubtitle.textContent = subtitle;
  lobbyPlayersElement.innerHTML = players
    .map(
      (player) =>
        `<span class="pill" style="border-color: ${player.color};">${escapeHtml(player.name)}</span>`
    )
    .join("");
  showScreen("wait");
}

preventMobileZoom([moveStick, tossPad, poseButton], { doubleClick: true });

createVirtualJoystick({
  base: moveStick,
  knob: moveKnob,
  maximumRadius: 40,
  controller,
  stick: "left",
});

/**
 * @param {HTMLElement} buttonElement
 * @param {Button} buttonName
 */
function wireButton(buttonElement, buttonName) {
  /** @type {number | null} */
  let pointerId = null;
  buttonElement.addEventListener("pointerdown", (event) => {
    if (pointerId !== null) return;
    pointerId = event.pointerId;
    buttonElement.setPointerCapture(event.pointerId);
    buttonElement.classList.add("pressed");
    controller.setButton(buttonName, true);
  });
  /** @param {PointerEvent} event */
  const release = (event) => {
    if (event.pointerId !== pointerId) return;
    pointerId = null;
    buttonElement.classList.remove("pressed");
    controller.setButton(buttonName, false);
  };
  buttonElement.addEventListener("pointerup", release);
  buttonElement.addEventListener("pointercancel", release);
}

wireButton(poseButton, "b");

// Drag-to-Aim + Release-to-Toss pad (quick tap tosses straight ahead; drag back to center cancels!)
const TOSS_MAXIMUM_RADIUS = 38;
const TOSS_DRAG_THRESHOLD = 16;

/** @type {number | null} */
let tossPointerId = null;
/** @type {number | null} */
let tossAimAngle = null;
let didDragAim = false;
let isAimCancelled = false;
let isOnFire = false;

function getDefaultKnobIcon() {
  return isOnFire ? "🔥" : "💧";
}

/**
 * @param {number} clientX
 * @param {number} clientY
 */
function updateTossPad(clientX, clientY) {
  const bounds = tossPad.getBoundingClientRect();
  const deltaX = clientX - (bounds.left + bounds.width / 2);
  const deltaY = clientY - (bounds.top + bounds.height / 2);
  const distance = Math.hypot(deltaX, deltaY);
  const clamped = Math.min(distance, TOSS_MAXIMUM_RADIUS);
  const angle = Math.atan2(deltaY, deltaX);
  const offsetX = distance > 0 ? Math.cos(angle) * clamped : 0;
  const offsetY = distance > 0 ? Math.sin(angle) * clamped : 0;

  tossKnob.style.transform = `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;

  if (distance >= TOSS_DRAG_THRESHOLD) {
    didDragAim = true;
    isAimCancelled = false;
    tossAimAngle = angle;
    tossPad.classList.add("aiming");
    tossPad.classList.remove("cancelling");
    tossKnob.textContent = getDefaultKnobIcon();
  } else if (didDragAim) {
    if (!isAimCancelled) {
      isAimCancelled = true;
      tossPad.classList.remove("aiming");
      tossPad.classList.add("cancelling");
      tossKnob.textContent = "✕";
    }
  }
}

function resetTossPad() {
  tossPointerId = null;
  tossAimAngle = null;
  didDragAim = false;
  isAimCancelled = false;
  tossPad.classList.remove("aiming", "cancelling");
  tossKnob.textContent = getDefaultKnobIcon();
  tossKnob.style.transform = "translate(-50%, -50%)";
}

tossPad.addEventListener("pointerdown", (event) => {
  if (tossPointerId !== null) return;
  tossPointerId = event.pointerId;
  tossAimAngle = null;
  didDragAim = false;
  isAimCancelled = false;
  tossPad.classList.add("aiming");
  try {
    tossPad.setPointerCapture(event.pointerId);
  } catch {
    // Fallback to window listeners
  }
  updateTossPad(event.clientX, event.clientY);
});

window.addEventListener("pointermove", (event) => {
  if (event.pointerId !== tossPointerId) return;
  updateTossPad(event.clientX, event.clientY);
});

/** @param {PointerEvent} event */
function finishTossPad(event) {
  if (event.pointerId !== tossPointerId) return;
  const cancelled = isAimCancelled;
  const finalAngle = didDragAim && tossAimAngle !== null ? tossAimAngle : undefined;
  resetTossPad();
  if (cancelled) return;
  controller.send({ type: "toss_balloon", angle: finalAngle });
}

/** @param {PointerEvent} event */
function cancelTossPad(event) {
  if (event.pointerId !== tossPointerId) return;
  resetTossPad();
}

window.addEventListener("pointerup", finishTossPad);
window.addEventListener("pointercancel", cancelTossPad);

/** @type {BrawlStateMessage | null} */
let latestState = null;
/** @type {Map<string, import("../types.js").MiniMapCharacter>} */
let previousCharactersById = new Map();
let latestStateReceivedAt = 0;
let snapshotIntervalMilliseconds = 45;

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "lobby_state") {
    currentPhase = "lobby";
    lobbyPlayerCount = (message.players ?? []).length;
    showWaiting("", "", message.players ?? []);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "playing";
    updateHostControls();
    showWaiting("Brawl in progress", "Jump in when the next match starts!");
    return;
  }

  if (message.type === "brawl_state") {
    currentPhase = message.phase;
    updateHostControls();
    if (message.phase === "match_end") {
      showWaiting(
        message.wins >= message.winsNeeded ? "🏆 POOLSIDE CHAMPION!" : "Match Over",
        `Final wins: ${message.wins} / ${message.winsNeeded}`
      );
      return;
    }

    if (latestState && latestState.mapId === message.mapId) {
      previousCharactersById = new Map(
        (latestState.characters ?? []).map((character) => [character.id, character])
      );
      const measuredInterval = performance.now() - latestStateReceivedAt;
      if (measuredInterval >= 16 && measuredInterval <= 160) {
        snapshotIntervalMilliseconds =
          snapshotIntervalMilliseconds * 0.6 + measuredInterval * 0.4;
      }
    } else {
      previousCharactersById = new Map();
    }
    latestState = message;
    latestStateReceivedAt = performance.now();
    showScreen("pad");
    playerNameElement.textContent = `${message.name} · ${"★".repeat(message.wins)}`;
    playerNameElement.style.color = message.colorLight || "#fde047";
    screens.pad.classList.toggle("soaked", !message.alive);
    screens.pad.classList.toggle("exposed", Boolean(message.alive && message.exposed));

    isOnFire = Boolean(message.onFire);
    tossPad.classList.toggle("on-fire", isOnFire);
    if (!isAimCancelled) {
      tossKnob.textContent = getDefaultKnobIcon();
    }
    poseButton.classList.toggle("posing", Boolean(message.posing));
    poseButton.textContent = message.posing ? "🥤 ACTING COOL" : "🥤 POSE";

    if (!message.alive) {
      statusBanner.textContent = "SPLASH! YOU GOT SOAKED — NEXT ROUND SOON";
    } else if (message.banner) {
      statusBanner.textContent = message.banner;
    } else if (message.dryCooldown > 0) {
      statusBanner.textContent = `REFILLING BALLOON (${message.dryCooldown}s)...`;
    } else {
      statusBanner.textContent = 'FIND "YOU" BELOW · DRAG TOSS TO AIM (CENTER TO CANCEL)!';
    }

    const total = message.maxBalloons ?? 2;
    const left = message.balloonsLeft ?? 0;
    let pipsHtml = "";
    for (let i = 0; i < total; i++) {
      const classes = ["balloon-pip"];
      if (message.onFire) classes.push("mega");
      if (i >= left) classes.push("empty");
      pipsHtml += `<span class="${classes.join(" ")}"></span>`;
    }
    balloonPipsElement.innerHTML = pipsHtml;
  }
});

/**
 * Interpolate angles cleanly across the -PI / +PI wrap seam.
 * @param {number} fromAngle
 * @param {number} toAngle
 * @param {number} factor
 */
function lerpAngle(fromAngle, toAngle, factor) {
  let delta = toAngle - fromAngle;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  return fromAngle + delta * factor;
}

/** @param {number} timestamp */
function renderMiniMap(timestamp) {
  const state = latestState;
  if (state && screens.pad.classList.contains("active")) {
    const map = MAPS.find((m) => m.id === state.mapId) ?? MAPS[0];
    const activeAimAngle =
      didDragAim && !isAimCancelled && tossAimAngle !== null
        ? tossAimAngle
        : null;

    const elapsedMilliseconds = Math.max(0, timestamp - latestStateReceivedAt);
    const elapsedSeconds = Math.min(0.12, elapsedMilliseconds / 1000);
    const interpolationFactor = Math.min(
      1,
      elapsedMilliseconds / Math.max(20, snapshotIntervalMilliseconds)
    );

    const smoothCharacters = (state.characters ?? []).map((character) => {
      const previous = previousCharactersById.get(character.id);
      if (!previous) return character;
      return {
        ...character,
        x: previous.x + (character.x - previous.x) * interpolationFactor,
        y: previous.y + (character.y - previous.y) * interpolationFactor,
        facing: lerpAngle(previous.facing, character.facing, interpolationFactor),
        walkPhase:
          previous.walkPhase +
          (character.walkPhase - previous.walkPhase) * interpolationFactor,
      };
    });

    const smoothBalloons = (state.balloons ?? []).map((balloon) => {
      const speed = Math.hypot(balloon.vx, balloon.vy);
      return {
        ...balloon,
        x: balloon.x + balloon.vx * elapsedSeconds,
        y: balloon.y + balloon.vy * elapsedSeconds,
        distance: Math.min(
          balloon.maxDistance,
          balloon.distance + speed * elapsedSeconds
        ),
      };
    });

    const smoothSplashes = (state.splashes ?? [])
      .map((splash) => ({ ...splash, age: splash.age + elapsedSeconds }))
      .filter((splash) => splash.age < splash.life);

    const smoothPopups = (state.popups ?? [])
      .map((popup) => ({ ...popup, age: popup.age + elapsedSeconds }))
      .filter((popup) => popup.age < popup.life);

    drawPoolArena(
      miniMapContext,
      {
        map,
        characters: smoothCharacters,
        balloons: smoothBalloons,
        splashes: smoothSplashes,
        puddles: state.puddles ?? [],
        popups: smoothPopups,
        safeRadius: state.safeRadius ?? null,
        umbrellaBlowProgress: state.umbrellaBlowProgress ?? 0,
        time: timestamp / 1000,
      },
      {
        highlightCharacterId: state.myCharacterId,
        isMiniMap: true,
        aimPreviewAngle: activeAimAngle,
        aimPreviewMega: Boolean(state.onFire),
      }
    );
  }
  requestAnimationFrame(renderMiniMap);
}

requestAnimationFrame(renderMiniMap);
