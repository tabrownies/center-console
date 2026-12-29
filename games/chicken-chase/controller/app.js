import * as THREE from "/console/lib/three.module.js";
import { createControllerClient } from "/sdk/controller.js";
import { createVirtualJoystick } from "/sdk/controller/components/joystick.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { getMapById } from "/console/config.js";
import {
  createChickenMesh,
  createChiliMesh,
  createCowboyMesh,
  createMapScene,
  drawMiniMap,
  updateConveyorAnimations,
} from "/console/world.js";

/**
 * @typedef {import("../types.js").ChickenSnapshot} ChickenSnapshot
 * @typedef {import("../types.js").ChickenThreeContext} ChickenThreeContext
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerScreenName} ControllerScreenName
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").CowboyMeshGroup} CowboyMeshGroup
 * @typedef {import("../types.js").LobbyMapSummary} LobbyMapSummary
 * @typedef {import("../types.js").LobbyPlayerSummary} LobbyPlayerSummary
 * @typedef {import("../types.js").MatchSnapshot} MatchSnapshot
 * @typedef {import("../types.js").SmoothCowboyState} SmoothCowboyState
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
  chicken: requireElement("screen-chicken"),
  cowboy: requireElement("screen-cowboy"),
};

const waitTitle = requireElement("wait-title");
const waitSubtitle = requireElement("wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const waitHostActions = requireElement("wait-host-actions");
const waitMapPicker = requireElement("wait-map-picker");
const waitMapPills = requireElement("wait-map-pills");
const waitStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-start-button")
);
const waitRandomChickenButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-random-chicken-button")
);
const waitLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-lobby-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);

const chickenCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("chicken-3d")
);
const chickenStatus = requireElement("chicken-status");
const chickenZone = requireElement("chicken-zone");
const miniMapCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("chicken-minimap")
);
const miniMapContext = miniMapCanvas.getContext("2d");
if (!miniMapContext) {
  throw new Error("Missing 2D canvas context for #chicken-minimap");
}

const cowboyRole = requireElement("cowboy-role");
const cowboyTimer = requireElement("cowboy-timer");
const cowboyYards = requireElement("cowboy-yards");
const cowboyZone = requireElement("cowboy-zone");

const controlsBar = requireElement("controls-bar");
const joystickBase = requireElement("joystick-base");
const joystickKnob = requireElement("joystick-knob");
const rightTouchZone = requireElement("right-touch-zone");
const diveButton = requireElement("dive-button");

/** @param {ControllerScreenName} name */
function showScreen(name) {
  for (const [key, element] of Object.entries(screens)) {
    element.classList.toggle("active", key === name);
  }
}

/** @param {LobbyPlayerSummary[]} players */
function renderLobbyPlayers(players) {
  const canPickChicken =
    controller.isMainController() && currentPhase === "lobby";
  lobbyPlayersElement.innerHTML = "";
  for (const player of players) {
    const element = document.createElement(canPickChicken ? "button" : "span");
    if (element instanceof HTMLButtonElement) {
      element.type = "button";
      element.style.cursor = "pointer";
      element.style.touchAction = "manipulation";
      element.style.color = "inherit";
      element.style.fontFamily = "inherit";
      element.addEventListener("click", () => {
        controller.sendMainControllerMessage({
          type: "host_select_chicken",
          playerId: player.playerId,
        });
      });
    }
    element.className = "pill";
    element.style.borderColor = player.isChicken ? "#fde047" : "#475569";
    if (player.isChicken) {
      element.style.background = "rgba(250, 204, 21, 0.22)";
    }
    element.textContent = player.isChicken
      ? `🐔 ${player.name}`
      : player.name;
    lobbyPlayersElement.appendChild(element);
  }
}

/**
 * @param {string} title
 * @param {string} [subtitle]
 * @param {LobbyPlayerSummary[]} [players]
 */
function showWaiting(title, subtitle = "", players = []) {
  controlsBar.style.display = "none";
  waitTitle.textContent = title;
  waitSubtitle.textContent = subtitle;
  renderLobbyPlayers(players);
  showScreen("wait");
}

preventMobileZoom([joystickBase, rightTouchZone, chickenCanvas]);

// Lazy-initialized Three.js renderer for the Chicken's phone
/** @type {ChickenThreeContext | null} */
let chickenThree = null;
/** @type {MatchSnapshot | null} */
let latestChickenState = null;
/** @type {ChickenSnapshot | null} */
let smoothChicken = null;
/** @type {Map<number, SmoothCowboyState>} */
const smoothCowboys = new Map();

/**
 * @param {string} [mapId]
 * @returns {ChickenThreeContext}
 */
function ensureChickenThree(mapId = "ranch") {
  const resolvedMap = getMapById(mapId);
  if (chickenThree && chickenThree.mapId === resolvedMap.id) {
    return chickenThree;
  }

  /** @type {THREE.WebGLRenderer} */
  let renderer;
  /** @type {THREE.PerspectiveCamera} */
  let camera;
  if (chickenThree) {
    renderer = chickenThree.renderer;
    camera = chickenThree.camera;
    smoothCowboys.clear();
  } else {
    renderer = new THREE.WebGLRenderer({
      canvas: chickenCanvas,
      antialias: true,
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    renderer.setSize(window.innerWidth, window.innerHeight, false);

    camera = new THREE.PerspectiveCamera(
      58,
      window.innerWidth / window.innerHeight,
      0.5,
      130
    );

    window.addEventListener("resize", () => {
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
    });
  }

  const { scene, gateMeshes, conveyorStrips } = createMapScene(resolvedMap);

  const chickenMesh = createChickenMesh();
  scene.add(chickenMesh);

  const chiliMesh = createChiliMesh();
  chiliMesh.visible = false;
  scene.add(chiliMesh);

  /** @type {Map<number, CowboyMeshGroup>} */
  const cowboyMeshes = new Map();

  chickenThree = {
    mapId: resolvedMap.id,
    renderer,
    scene,
    camera,
    gateMeshes,
    conveyorStrips,
    chickenMesh,
    chiliMesh,
    cowboyMeshes,
  };
  return chickenThree;
}

/**
 * @param {number} from
 * @param {number} to
 * @param {number} factor
 * @returns {number}
 */
function lerpAngle(from, to, factor) {
  let diff = to - from;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return from + diff * factor;
}

/**
 * @param {MatchSnapshot} state
 * @param {number} deltaSeconds
 */
function renderChicken3D(state, deltaSeconds) {
  const three = ensureChickenThree(state.mapId);
  const {
    renderer,
    scene,
    camera,
    gateMeshes,
    conveyorStrips,
    chickenMesh,
    chiliMesh,
    cowboyMeshes,
  } = three;

  updateConveyorAnimations(conveyorStrips, deltaSeconds);

  const blend = Math.min(1, deltaSeconds * 16);

  for (const gate of gateMeshes) {
    gate.mesh.position.y =
      gate.height / 2 - (state.gateOpenProgress ?? 0) * (gate.height + 0.2);
  }

  const targetChicken = state.chicken;
  if (
    !smoothChicken ||
    Math.hypot(targetChicken.x - smoothChicken.x, targetChicken.z - smoothChicken.z) > 8
  ) {
    smoothChicken = { ...targetChicken };
  } else {
    smoothChicken.x += (targetChicken.x - smoothChicken.x) * blend;
    smoothChicken.z += (targetChicken.z - smoothChicken.z) * blend;
    smoothChicken.angle = lerpAngle(smoothChicken.angle, targetChicken.angle, blend);
    smoothChicken.animTime = targetChicken.animTime;
    smoothChicken.boostTimer = targetChicken.boostTimer;
  }

  chickenMesh.position.set(
    smoothChicken.x,
    Math.abs(Math.sin(smoothChicken.animTime)) * 0.25,
    smoothChicken.z
  );
  chickenMesh.rotation.y = smoothChicken.angle;
  const flap = Math.sin(smoothChicken.animTime * 1.6) * 0.65;
  chickenMesh.userData.leftWing.rotation.z = flap;
  chickenMesh.userData.rightWing.rotation.z = -flap;
  chickenMesh.userData.boostRing.visible = smoothChicken.boostTimer > 0;
  chickenMesh.visible =
    (targetChicken.invulnTimer ?? 0) <= 0 ||
    Math.floor(targetChicken.invulnTimer * 12) % 2 === 0;

  if (state.chili) {
    chiliMesh.visible = true;
    chiliMesh.position.set(state.chili.x, 0, state.chili.z);
    chiliMesh.rotation.y += deltaSeconds * 2.5;
  } else {
    chiliMesh.visible = false;
  }

  // Sync cowboy meshes with smooth interpolation
  state.cowboys.forEach((cowboy, index) => {
    let mesh = cowboyMeshes.get(index);
    if (!mesh) {
      mesh = createCowboyMesh(cowboy.colorNum);
      scene.add(mesh);
      cowboyMeshes.set(index, mesh);
    }
    let smooth = smoothCowboys.get(index);
    if (!smooth || Math.hypot(cowboy.x - smooth.x, cowboy.z - smooth.z) > 8) {
      smooth = { x: cowboy.x, z: cowboy.z, angle: cowboy.angle };
      smoothCowboys.set(index, smooth);
    } else {
      smooth.x += (cowboy.x - smooth.x) * blend;
      smooth.z += (cowboy.z - smooth.z) * blend;
      smooth.angle = lerpAngle(smooth.angle, cowboy.angle, blend);
    }
    mesh.visible = true;
    mesh.position.set(smooth.x, cowboy.diveTimer > 0 ? 0.55 : 0, smooth.z);
    mesh.rotation.y = smooth.angle;
    mesh.rotation.x = cowboy.diveTimer > 0 ? 0.85 : 0;
  });
  for (const [index, mesh] of cowboyMeshes.entries()) {
    if (index >= state.cowboys.length) mesh.visible = false;
  }

  // Angled fixed-North 3D camera following the Chicken
  const aspect = window.innerWidth / window.innerHeight;
  if (Math.abs(camera.aspect - aspect) > 0.001) {
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
  }
  camera.position.set(smoothChicken.x, 14.5, smoothChicken.z + 15.5);
  camera.lookAt(smoothChicken.x, 1.0, smoothChicken.z - 2.0);
  renderer.render(scene, camera);
}

let lastChickenFrameAt = performance.now();
/** @param {number} timestamp */
function chickenRenderLoop(timestamp) {
  const deltaSeconds = Math.min(0.05, (timestamp - lastChickenFrameAt) / 1000);
  lastChickenFrameAt = timestamp;
  if (latestChickenState && screens.chicken.classList.contains("active")) {
    renderChicken3D(latestChickenState, deltaSeconds);
  }
  requestAnimationFrame(chickenRenderLoop);
}
requestAnimationFrame(chickenRenderLoop);

// ======================== JOYSTICK & DIVE BUTTON ========================

/** @type {number | null} */
let divePointerId = null;

createVirtualJoystick({
  base: joystickBase,
  knob: joystickKnob,
  maximumRadius: 40,
  controller,
  stick: "left",
});

rightTouchZone.addEventListener("pointerdown", (event) => {
  if (rightTouchZone.style.visibility === "hidden" || divePointerId !== null)
    return;
  divePointerId = event.pointerId;
  rightTouchZone.setPointerCapture(event.pointerId);
  diveButton.classList.add("pressed");
  controller.setButton("a", true);
});
/** @param {PointerEvent} event */
function releaseDive(event) {
  if (event.pointerId !== divePointerId) return;
  divePointerId = null;
  diveButton.classList.remove("pressed");
  controller.setButton("a", false);
}
rightTouchZone.addEventListener("pointerup", releaseDive);
rightTouchZone.addEventListener("pointercancel", releaseDive);

// ======================== SDK EVENTS ========================

/**
 * @param {number} totalSeconds
 * @returns {string}
 */
function formatClock(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = totalSeconds % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

/** @type {"lobby" | import("../types.js").GamePhase} */
let currentPhase = "lobby";
let lobbyPlayerCount = 0;
/** @type {LobbyPlayerSummary[]} */
let latestLobbyPlayers = [];
let selectedMapId = "random";
/** @type {LobbyMapSummary[]} */
let lobbyMaps = [];

function renderLobbyMapPicker() {
  const showMapPicker = controller.isMainController() && currentPhase === "lobby";
  waitMapPicker.classList.toggle("hidden", !showMapPicker);
  if (!showMapPicker) return;

  waitMapPills.innerHTML = "";
  /** @type {Array<{ id: string, label: string }>} */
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
      controller.sendMainControllerMessage({
        type: "host_select_map",
        mapId: mapOption.id,
      });
    });
    waitMapPills.appendChild(optionButton);
  }
}

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isEnded = currentPhase === "ended";
  const hasEnoughPlayers = lobbyPlayerCount >= 2;
  const selectedChicken = latestLobbyPlayers.find((player) => player.isChicken);

  const showWaitActions = isMainController && (isLobby || isEnded);
  waitHostActions.classList.toggle("hidden", !showWaitActions);
  renderLobbyMapPicker();
  waitStartButton.classList.toggle("hidden", !isLobby);
  waitStartButton.disabled = !hasEnoughPlayers;
  waitRandomChickenButton.classList.toggle("hidden", !isLobby);
  waitRandomChickenButton.disabled = !hasEnoughPlayers;
  waitLobbyButton.classList.toggle("hidden", !isEnded);
  mainMenuButton.setVisible(!isLobby && !isEnded);

  if (isLobby) {
    renderLobbyPlayers(latestLobbyPlayers);
    waitTitle.textContent = isMainController
      ? hasEnoughPlayers
        ? "Ready to Chase!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    if (!hasEnoughPlayers) {
      waitSubtitle.textContent = `${lobbyPlayerCount} / 2 players needed to start`;
    } else if (isMainController) {
      waitSubtitle.textContent = selectedChicken
        ? `🐔 ${selectedChicken.name} is the Chicken — tap a player to change`
        : "Tap a player below to pick the Chicken (or Random)";
    } else {
      waitSubtitle.textContent = selectedChicken
        ? `🐔 ${selectedChicken.name} is the Chicken`
        : `${lobbyPlayerCount} players ready`;
    }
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
    background: "rgba(15, 23, 42, 0.78)",
    backdropFilter: "blur(4px)",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    width: "100%",
    maxWidth: "320px",
    background: "#1e293b",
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
 * @param {boolean} [disabled]
 * @returns {HTMLButtonElement}
 */
function createHostMenuButton(label, background, color, onClick, disabled = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.disabled = disabled;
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
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? "0.45" : "1",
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
    const startDisabled = lobbyPlayerCount < 2;
    actionContainer.appendChild(
      createHostMenuButton(
        "▶ Start Chase",
        "#f59e0b",
        "#0f172a",
        () => {
          controller.sendMainControllerMessage({ type: "host_start_match" });
        },
        startDisabled
      )
    );
    actionContainer.appendChild(
      createHostMenuButton(
        "🎲 Random Chicken",
        "#334155",
        "#f8fafc",
        () => {
          controller.sendMainControllerMessage({ type: "host_random_chicken" });
        },
        startDisabled
      )
    );
  } else {
    actionContainer.appendChild(
      createHostMenuButton("↩ Return to Game Lobby", "#f59e0b", "#0f172a", () => {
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
    createHostMenuButton("Close", "#0f172a", "#cbd5e1", () => {})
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
  controller.sendMainControllerMessage({ type: "host_start_match" });
});

waitRandomChickenButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_random_chicken" });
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
    latestLobbyPlayers = message.players ?? [];
    lobbyPlayerCount = latestLobbyPlayers.length;
    selectedMapId = message.selectedMapId ?? "random";
    lobbyMaps = message.maps ?? [];
    showWaiting("", "", latestLobbyPlayers);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "playing";
    updateHostControls();
    showWaiting("Chase in progress", "You can join the next round!");
    return;
  }

  if (message.type === "game_state") {
    currentPhase = message.phase;
    updateHostControls();
    if (message.phase === "ended") {
      const won =
        (message.role === "chicken" && message.winner === "chicken") ||
        (message.role === "cowboy" && message.winner === "cowboys");
      showWaiting(
        won ? "You Win!" : "You Lose!",
        message.winner === "cowboys"
          ? `${message.caughtByName} tackled the Chicken!`
          : "The Chicken escaped the ranch!"
      );
      return;
    }

    controlsBar.style.display = "flex";

    if (message.role === "chicken") {
      rightTouchZone.style.visibility = "visible";
      const dashCooldown = message.flutterCooldown ?? 0;
      const canDash = message.phase === "playing" && dashCooldown <= 0;
      diveButton.classList.toggle("dash-ready", canDash);
      diveButton.classList.toggle("dash-cooldown", !canDash);
      diveButton.textContent =
        message.phase === "headstart"
          ? "DASH"
          : dashCooldown > 0
            ? `🪶 ${dashCooldown}s`
            : "🪶 DASH!";

      showScreen("chicken");
      const featherBadge =
        (message.maxFeathers ?? 1) > 1
          ? ` · ${"🪶".repeat(message.feathers ?? 0)}`
          : "";
      if (message.phase === "headstart") {
        chickenStatus.textContent = `🐔 HEAD START: ${message.headStartTimer}s${featherBadge}`;
      } else if (message.state?.chicken?.boostTimer > 0) {
        chickenStatus.textContent = `⚡ BOOST! · ${formatClock(message.roundTimer)}${featherBadge}`;
      } else {
        chickenStatus.textContent = `🐔 SURVIVE · ${formatClock(message.roundTimer)}${featherBadge}`;
      }
      chickenZone.textContent = message.zone || "";
      if (message.state) {
        latestChickenState = message.state;
        drawMiniMap(miniMapContext, message.state, getMapById(message.state.mapId));
      }
    } else {
      rightTouchZone.style.visibility = "visible";
      diveButton.classList.remove("dash-ready", "dash-cooldown");
      diveButton.textContent = "DIVE!";
      showScreen("cowboy");
      screens.cowboy.style.background = `radial-gradient(circle at top, ${message.colorHex}44 0%, #0f172a 70%)`;
      cowboyRole.textContent = `🤠 ${message.colorName} Cowboy`;
      cowboyRole.style.color = message.colorHex;
      cowboyTimer.textContent =
        message.phase === "headstart"
          ? `Gates open in ${message.headStartTimer}s`
          : formatClock(message.roundTimer);
      cowboyYards.textContent =
        message.phase === "headstart"
          ? "GET READY!"
          : message.radarLabel || "📡 SCANNING...";
      cowboyYards.style.color =
        message.phase === "headstart"
          ? "#fde047"
          : message.radarColor || "#fde047";
      cowboyZone.textContent = `${message.zone} · Look at the TV!`;
    }
  }
});
