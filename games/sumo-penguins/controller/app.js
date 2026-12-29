import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { CONFIG, dragRatioToPower } from "/console/config.js";
import { drawArena } from "/console/render.js";

/**
 * @typedef {import("../types.js").AimVector} AimVector
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GameStateControllerMessage} GameStateControllerMessage
 * @typedef {import("../types.js").LobbyMapSummary} LobbyMapSummary
 * @typedef {import("../types.js").LobbyPlayer} LobbyPlayer
 * @typedef {import("../types.js").MapSelection} MapSelection
 * @typedef {import("../types.js").Vector2D} Vector2D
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

/**
 * @param {HTMLCanvasElement} canvasElement
 * @returns {CanvasRenderingContext2D}
 */
function requireRenderingContext(canvasElement) {
  const renderingContext = canvasElement.getContext("2d");
  if (!renderingContext) {
    throw new Error("Missing 2D canvas rendering context");
  }
  return renderingContext;
}

const playerBadge = requireElement("player-badge");
const waitTitle = requireElement("wait-title");
const waitSubtitle = requireElement("wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const waitHostActions = requireElement("wait-host-actions");
const waitMapPicker = requireElement("wait-map-picker");
const waitMapPills = requireElement("wait-map-pills");
const waitStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-start-button")
);
const waitLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-lobby-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);
const statusBanner = requireElement("status-banner");
const arenaCanvas = /** @type {HTMLCanvasElement} */ (requireElement("arena-canvas"));
const arenaContext = requireRenderingContext(arenaCanvas);
const lockButton = /** @type {HTMLButtonElement} */ (requireElement("lock-button"));
const endedHostActions = requireElement("ended-host-actions");
const endedPlayAgainButton = /** @type {HTMLButtonElement} */ (
  requireElement("ended-play-again-button")
);
const endedLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("ended-lobby-button")
);
const endedLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("ended-launcher-button")
);

const views = {
  wait: requireElement("view-wait"),
  play: requireElement("view-play"),
};

/** @param {"wait" | "play"} name */
function showView(name) {
  for (const [key, element] of Object.entries(views)) {
    element.classList.toggle("active", key === name);
  }
}

controller.onNameChange((name) => {
  if (name) playerBadge.textContent = name;
});

preventMobileZoom([arenaCanvas]);

// ======================== SLINGSHOT AIMING ========================

/** @type {GameStateControllerMessage | null} */
let latestState = null;
let lastTurnNumber = 0;
/** @type {Map<string, AimVector>} */
const localAims = new Map(); // penguinId -> { dx, dy, power }
/** @type {Set<string>} */
const touchedThisRound = new Set();

/** @type {number | null} */
let activePointerId = null;
/** @type {string | null} */
let draggingPenguinId = null;
/** @type {Vector2D | null} */
let dragOrigin = null; // Relative touch-down anchor so 0% starts right where your thumb lands!
let lastDraftSentAt = 0;

/**
 * @param {number} clientX
 * @param {number} clientY
 * @returns {Vector2D}
 */
function canvasPoint(clientX, clientY) {
  const rect = arenaCanvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) / rect.width) * CONFIG.arenaSize,
    y: ((clientY - rect.top) / rect.height) * CONFIG.arenaSize,
  };
}

function getMyAlivePenguins() {
  if (!latestState?.arena?.penguins) return [];
  const currentPlayerId = latestState.playerId;
  return latestState.arena.penguins.filter(
    (p) => p.playerId === currentPlayerId && p.alive
  );
}

/** @returns {Record<string, AimVector>} */
function serializeAims() {
  /** @type {Record<string, AimVector>} */
  const result = {};
  for (const [id, vec] of localAims.entries()) {
    result[id] = vec;
  }
  return result;
}

function updateStatusBanner() {
  if (!latestState) return;
  const { phase, aliveCount, locked, winnerName, isWinner } = latestState;

  if (phase === "ended") {
    statusBanner.textContent = winnerName
      ? isWinner
        ? "You Won!"
        : `${winnerName} Wins!`
      : "Everyone Splashed — Draw!";
    lockButton.style.display = "none";
    return;
  }

  if (aliveCount === 0) {
    statusBanner.textContent = "Splashed! Watching the rest of the round...";
    lockButton.style.display = "none";
    return;
  }

  if (phase === "aiming") {
    lockButton.style.display = "block";
    lockButton.disabled = locked;
    lockButton.textContent = locked ? "Locked In ✓" : "Lock In Aim";

    if (locked) {
      statusBanner.textContent = "Locked in! Waiting for other players...";
    } else if (draggingPenguinId) {
      const currentPower = localAims.get(draggingPenguinId)?.power ?? 0;
      const pct = Math.round(currentPower * 100);
      if (currentPower <= CONFIG.minLaunchPower) {
        statusBanner.textContent = "Stay put · Pull back gently for a small nudge";
      } else if (pct <= 22) {
        statusBanner.textContent = `Power: ${pct}% · Tiny nudge`;
      } else if (pct >= 95) {
        statusBanner.textContent = `Power: ${pct}% · FULL SEND!`;
      } else {
        statusBanner.textContent = `Power: ${pct}% · Dotted ring shows landing spot`;
      }
    } else if (aliveCount > 1) {
      let aimedCount = 0;
      for (const p of getMyAlivePenguins()) {
        if ((localAims.get(p.id)?.power ?? 0) > CONFIG.minLaunchPower) {
          aimedCount++;
        }
      }
      statusBanner.textContent = `Touch a penguin & pull back gently (${aimedCount}/${aliveCount})`;
    } else {
      statusBanner.textContent = "Touch your penguin & pull back gently to aim!";
    }
    return;
  }

  lockButton.style.display = "none";
  statusBanner.textContent =
    phase === "countdown"
      ? "Look at the TV — launching in 3, 2, 1!"
      : phase === "launching"
        ? "Watch the TV!"
        : "Ice is cracking!";
}

arenaCanvas.addEventListener("pointerdown", (event) => {
  if (!latestState || latestState.phase !== "aiming" || latestState.locked) {
    return;
  }
  const point = canvasPoint(event.clientX, event.clientY);
  const myPenguins = getMyAlivePenguins();
  if (myPenguins.length === 0) return;

  // Find closest of my penguins within a generous 95px touch radius
  let best = null;
  let bestDist = 95;
  for (const p of myPenguins) {
    const dist = Math.hypot(point.x - p.x, point.y - p.y);
    if (dist < bestDist) {
      bestDist = dist;
      best = p;
    }
  }
  if (!best) return;

  activePointerId = event.pointerId;
  draggingPenguinId = best.id;
  dragOrigin = point;
  touchedThisRound.add(best.id);
  arenaCanvas.setPointerCapture(event.pointerId);
  updateDrag(event.clientX, event.clientY);
});

/**
 * @param {number} clientX
 * @param {number} clientY
 */
function updateDrag(clientX, clientY) {
  if (!draggingPenguinId || !dragOrigin || !latestState) return;
  const penguin = getMyAlivePenguins().find((p) => p.id === draggingPenguinId);
  if (!penguin) return;

  const point = canvasPoint(clientX, clientY);
  // Relative slingshot: 0% starts at touch-down point so fine nudges never jump!
  const pullX = dragOrigin.x - point.x;
  const pullY = dragOrigin.y - point.y;
  const pullDist = Math.hypot(pullX, pullY);
  const rawRatio = Math.min(1, pullDist / CONFIG.maxDragDistance);
  const power = dragRatioToPower(rawRatio);

  if (power <= CONFIG.minLaunchPower || pullDist < 0.001) {
    localAims.set(penguin.id, { dx: 0, dy: 0, power: 0 });
  } else {
    localAims.set(penguin.id, {
      dx: pullX / pullDist,
      dy: pullY / pullDist,
      power,
    });
  }

  updateStatusBanner();

  const now = performance.now();
  if (now - lastDraftSentAt > 60) {
    lastDraftSentAt = now;
    controller.send({ type: "aim_update", aims: serializeAims() });
  }
}

arenaCanvas.addEventListener("pointermove", (event) => {
  if (event.pointerId === activePointerId) {
    updateDrag(event.clientX, event.clientY);
  }
});

/** @param {PointerEvent} event */
function endDrag(event) {
  if (event.pointerId === activePointerId) {
    activePointerId = null;
    draggingPenguinId = null;
    dragOrigin = null;
    updateStatusBanner();
    controller.send({ type: "aim_update", aims: serializeAims() });
  }
}
arenaCanvas.addEventListener("pointerup", endDrag);
arenaCanvas.addEventListener("pointercancel", endDrag);

lockButton.addEventListener("click", () => {
  if (!latestState || latestState.phase !== "aiming" || latestState.locked) {
    return;
  }
  latestState.locked = true;
  updateStatusBanner();
  controller.send({ type: "lock_in", aims: serializeAims() });
});

// ======================== CONNECTION & MESSAGES ========================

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
      (p) =>
        `<span class="pill" style="border-color: ${p.color};">${p.name}</span>`
    )
    .join("");
  showView("wait");
}

/** @type {import("../types.js").GamePhase} */
let currentPhase = "lobby";
let lobbyPlayerCount = 0;
/** @type {MapSelection} */
let selectedMapId = "random";
/** @type {LobbyMapSummary[]} */
let lobbyMaps = [];

function renderLobbyMapPicker() {
  const showMapPicker = controller.isMainController() && currentPhase === "lobby";
  waitMapPicker.classList.toggle("hidden", !showMapPicker);
  if (!showMapPicker) return;

  waitMapPills.innerHTML = "";
  /** @type {Array<{ id: MapSelection, label: string }>} */
  const mapOptions = [
    { id: "random", label: "🎲 Random" },
    ...lobbyMaps.map((mapDefinition) => ({
      id: mapDefinition.id,
      label: mapDefinition.name,
    })),
  ];

  for (const mapOption of mapOptions) {
    const optionButton = document.createElement("button");
    optionButton.type = "button";
    optionButton.className = `map-pill${selectedMapId === mapOption.id ? " active" : ""}`;
    optionButton.textContent = mapOption.label;
    optionButton.addEventListener("click", () => {
      selectedMapId = mapOption.id;
      renderLobbyMapPicker();
      controller.sendMainControllerMessage({ type: "host_select_map", mapId: mapOption.id });
    });
    waitMapPills.appendChild(optionButton);
  }
}

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isIntro = currentPhase === "intro";
  const isEnded = currentPhase === "ended";
  const minimumPlayers = 2;

  mainMenuButton.setVisible(!(isLobby || isIntro || isEnded));

  const showWaitActions = isMainController && (isLobby || isIntro);
  waitHostActions.classList.toggle("hidden", !showWaitActions);
  renderLobbyMapPicker();
  waitStartButton.textContent = isIntro ? "▶ Start Round" : "▶ Start Game";
  waitStartButton.disabled = isLobby && lobbyPlayerCount < minimumPlayers;
  waitLobbyButton.classList.toggle("hidden", !isIntro);

  endedHostActions.classList.toggle("hidden", !(isMainController && isEnded));

  if (isLobby) {
    waitTitle.textContent = isMainController
      ? lobbyPlayerCount >= minimumPlayers
        ? "Ready to Rumble!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    waitSubtitle.textContent =
      lobbyPlayerCount >= minimumPlayers
        ? `${lobbyPlayerCount} players ready`
        : `${lobbyPlayerCount} / ${minimumPlayers} players needed to start`;
  } else if (isIntro) {
    waitTitle.textContent = "Look at the TV!";
    waitSubtitle.textContent = isMainController
      ? "Start the round when everyone is ready!"
      : "Quick rules before the ice battle begins...";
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
    background: "rgba(7, 25, 48, 0.82)",
    backdropFilter: "blur(4px)",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    width: "100%",
    maxWidth: "320px",
    background: "#0f294a",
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
    color: "#7dd3fc",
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
    const startButton = createHostMenuButton(
      "▶ Start Game",
      "#38bdf8",
      "#071930",
      () => {
        controller.sendMainControllerMessage({ type: "host_start_game" });
      }
    );
    startButton.disabled = lobbyPlayerCount < 2;
    actionContainer.appendChild(startButton);
  } else if (currentPhase === "intro") {
    actionContainer.appendChild(
      createHostMenuButton("▶ Start Round", "#38bdf8", "#071930", () => {
        controller.sendMainControllerMessage({ type: "host_start_game" });
      })
    );
    actionContainer.appendChild(
      createHostMenuButton("↩ Return to Game Lobby", "#1e3a5f", "#e0f2fe", () => {
        controller.sendMainControllerMessage({ type: "host_return_lobby" });
      })
    );
  } else {
    if (currentPhase === "aiming") {
      actionContainer.appendChild(
        createHostMenuButton("🚀 Launch Now", "#38bdf8", "#071930", () => {
          controller.sendMainControllerMessage({ type: "host_launch_now" });
        })
      );
    } else if (currentPhase === "ended") {
      actionContainer.appendChild(
        createHostMenuButton("▶ Play Again", "#38bdf8", "#071930", () => {
          controller.sendMainControllerMessage({ type: "host_play_again" });
        })
      );
    }
    actionContainer.appendChild(
      createHostMenuButton("↩ Return to Game Lobby", "#1e3a5f", "#e0f2fe", () => {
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
    createHostMenuButton("Close", "#071930", "#bae6fd", () => {})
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

waitStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_game" });
});

waitLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_lobby" });
});

waitLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

endedPlayAgainButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_play_again" });
});

endedLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_lobby" });
});

endedLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

  if ("name" in message && message.name) {
    playerBadge.textContent = message.name;
    if ("color" in message && message.color) {
      playerBadge.style.color = message.color;
      arenaCanvas.style.borderColor = message.color;
      arenaCanvas.style.borderWidth = "3px";
    }
  }

  if (message.type === "lobby_state") {
    currentPhase = "lobby";
    lobbyPlayerCount = (message.players ?? []).length;
    selectedMapId = message.selectedMapId ?? "random";
    lobbyMaps = message.maps ?? [];
    showWaiting("", "", message.players ?? []);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "aiming";
    updateHostControls();
    showWaiting(
      "Round in progress",
      "You can join once the current round finishes!"
    );
    return;
  }

  if (message.type === "intro") {
    currentPhase = "intro";
    showWaiting("Look at the TV!", "Quick rules before the ice battle begins...");
    updateHostControls();
    return;
  }

  if (message.type === "game_state") {
    currentPhase = message.phase;
    updateHostControls();
    if (message.phase === "ended") {
      lastTurnNumber = 0;
    } else if (message.turnNumber !== lastTurnNumber) {
      if (message.turnNumber === 1) {
        touchedThisRound.clear();
      }
      lastTurnNumber = message.turnNumber;
      localAims.clear();
    }
    latestState = message;
    updateStatusBanner();
    showView("play");
  }
});

// ======================== RENDER LOOP ========================

/** @param {number} timestamp */
function renderLoop(timestamp) {
  if (latestState?.arena && views.play.classList.contains("active")) {
    drawArena(arenaContext, latestState.arena, {
      ownerPlayerId: latestState.playerId,
      localAims: latestState.phase === "aiming" ? localAims : null,
      touchedPenguinIds: touchedThisRound,
      showAllArrows: false,
      time: timestamp / 1000,
    });
  }
  requestAnimationFrame(renderLoop);
}

requestAnimationFrame(renderLoop);
