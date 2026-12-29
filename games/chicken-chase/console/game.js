import * as THREE from "/console/lib/three.module.js";
import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  CHICKEN_SPAWNS,
  CONFIG,
  CORRAL_GATES,
  COWBOY_COLORS,
  COWBOY_SPAWNS,
  MAPS,
  getMapById,
  getRadarHeat,
  getZoneName,
} from "./config.js";
import {
  createChickenMesh,
  createChiliMesh,
  createCowboyMesh,
  createMapScene,
  drawMapPreview,
  updateConveyorAnimations,
} from "./world.js";
import { createChaseAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ChickenState} ChickenState
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").ConveyorStrip} ConveyorStrip
 * @typedef {import("../types.js").CowboyMeshGroup} CowboyMeshGroup
 * @typedef {import("../types.js").CowboyState} CowboyState
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").GateMeshEntry} GateMeshEntry
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").MatchWinner} MatchWinner
 * @typedef {import("../types.js").ViewportRectangle} ViewportRectangle
 * @typedef {import("../types.js").WorldPoint} WorldPoint
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createChaseAudio(consoleClient.audio);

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

const canvas = /** @type {HTMLCanvasElement} */ (requireElement("three-canvas"));
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const playerListElement = requireElement("player-list");
const randomChickenButton = /** @type {HTMLButtonElement} */ (
  requireElement("random-chicken-button")
);
const randomMapButton = /** @type {HTMLButtonElement} */ (
  requireElement("random-map-button")
);
const mapGridElement = requireElement("map-grid");
const mapPickerHintElement = requireElement("map-picker-hint");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const restartButton = /** @type {HTMLButtonElement} */ (
  requireElement("restart-button")
);
const lobbyOverlay = requireElement("lobby-overlay");
const endOverlay = requireElement("end-overlay");
const winnerTitle = requireElement("winner-title");
const winnerSubtitle = requireElement("winner-subtitle");
const topHud = requireElement("top-hud");
const hudPhase = requireElement("hud-phase");
const hudFeathers = requireElement("hud-feathers");
const hudTimer = requireElement("hud-timer");
const viewportLabels = requireElement("viewport-labels");
const divH = requireElement("div-h");
const divV = requireElement("div-v");

qrImage.src = consoleClient.qrCodeUrl;

// Three.js renderer + shared ranch scene
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
let currentPixelRatio = 0;

function syncRendererSize(cowboyCount = 0) {
  const maxRatio = cowboyCount >= 3 ? 1.25 : 2;
  const targetRatio = Math.min(window.devicePixelRatio || 1, maxRatio);
  if (targetRatio !== currentPixelRatio) {
    currentPixelRatio = targetRatio;
    renderer.setPixelRatio(targetRatio);
  }
  renderer.setSize(window.innerWidth, window.innerHeight, false);
}

syncRendererSize(0);

let currentMap = MAPS[0];
let selectedMapId = "random";
/** @type {string | null} */
let lastPlayedMapId = null;

const lobbyCamera = new THREE.PerspectiveCamera(
  52,
  window.innerWidth / window.innerHeight,
  0.5,
  160
);
const cowboyCameras = [0, 1, 2, 3].map(
  () => new THREE.PerspectiveCamera(56, 1, 0.5, 130)
);

const chickenMesh = createChickenMesh();
chickenMesh.visible = false;

const chiliMesh = createChiliMesh();
chiliMesh.visible = false;

/** @type {CowboyMeshGroup[]} */
const cowboyMeshes = [];

const initialScene = createMapScene(MAPS[0]);
/** @type {THREE.Scene} */
let scene = initialScene.scene;
/** @type {GateMeshEntry[]} */
let gateMeshes = initialScene.gateMeshes;
/** @type {ConveyorStrip[]} */
let conveyorStrips = initialScene.conveyorStrips;
scene.add(chickenMesh);
scene.add(chiliMesh);

/** @param {MapDefinition} map */
function loadMapScene(map) {
  currentMap = map;
  const built = createMapScene(map);
  scene = built.scene;
  gateMeshes = built.gateMeshes;
  conveyorStrips = built.conveyorStrips;
  scene.add(chickenMesh);
  scene.add(chiliMesh);
  cowboyMeshes.length = 0;
}

/** @type {import("../types.js").LobbyMapSummary[]} */
const LOBBY_MAPS = MAPS.map((mapDefinition) => ({
  id: mapDefinition.id,
  name: mapDefinition.name,
}));

/** @param {string} mapId */
function selectLobbyMap(mapId) {
  if (mapId === "random") {
    selectedMapId = "random";
    renderMapPicker();
    if (phase === "lobby") {
      updateLobbyUI();
    }
    return;
  }

  const matchedMap = MAPS.find((mapDefinition) => mapDefinition.id === mapId);
  if (!matchedMap) return;
  selectedMapId = matchedMap.id;
  loadMapScene(matchedMap);
  renderMapPicker();
  if (phase === "lobby") {
    updateLobbyUI();
  }
}

function renderMapPicker() {
  randomMapButton.classList.toggle("active", selectedMapId === "random");
  mapGridElement.innerHTML = "";
  for (const map of MAPS) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `map-card${selectedMapId === map.id ? " active" : ""}`;

    const preview = document.createElement("canvas");
    preview.width = 132;
    preview.height = 132;
    drawMapPreview(preview, map);

    const name = document.createElement("span");
    name.className = "map-card-name";
    name.textContent = map.name;

    const sub = document.createElement("span");
    sub.className = "map-card-sub";
    sub.textContent = map.subtitle;

    card.appendChild(preview);
    card.appendChild(name);
    card.appendChild(sub);
    card.addEventListener("click", () => {
      selectLobbyMap(map.id);
    });
    mapGridElement.appendChild(card);
  }

  if (selectedMapId === "random") {
    mapPickerHintElement.textContent =
      "Picks a random map each match from all 5 arenas. Click any map to preview!";
  } else {
    const picked = getMapById(selectedMapId);
    mapPickerHintElement.textContent = `Selected: ${picked.name} — ${picked.subtitle}`;
  }
}

randomMapButton.addEventListener("click", () => {
  selectLobbyMap("random");
});

renderMapPicker();

window.addEventListener("resize", () => syncRendererSize(cowboys.length));

// Lobby state
/** @type {string | null} */
let selectedChickenId = null;

function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter((playerId) => Boolean(consoleClient.getPlayerName(playerId)))
    .slice(0, 5);
}

// Match state
/** @type {GamePhase} */
let phase = "lobby";
/** @type {MatchWinner | null} */
let winner = null;
let caughtByName = "";
let headStartTimer = 0;
let roundTimer = CONFIG.roundSeconds;
let gateOpenProgress = 0;

/** @type {ChickenState | null} */
let chicken = null;
/** @type {CowboyState[]} */
let cowboys = [];
/** @type {WorldPoint | null} */
let chili = null;
let chiliSpawnTimer = CONFIG.chiliFirstSpawnSeconds;
let radarPulseTimer = 0;
let alertBannerText = "";
let alertBannerTimer = 0;
let lastViewportLabelsHtml = "";

function updateLobbyUI() {
  const readyIds = getReadyPlayerIds();
  if (selectedChickenId && !readyIds.includes(selectedChickenId)) {
    selectedChickenId = null;
  }

  playerListElement.innerHTML = "";
  for (const playerId of readyIds) {
    const name = consoleClient.getPlayerName(playerId) ?? "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pill";
    const isChicken = playerId === selectedChickenId;
    button.textContent = isChicken ? `🐔 Chicken: ${name}` : name;
    if (isChicken) button.classList.add("selected-chicken");
    button.addEventListener("click", () => {
      selectedChickenId = playerId;
      updateLobbyUI();
    });
    playerListElement.appendChild(button);
  }

  randomChickenButton.disabled = readyIds.length < 2;
  startButton.disabled = readyIds.length < 2 || !selectedChickenId;

  if (phase === "lobby") {
    const lobbyPlayers = readyIds.map((playerId) => ({
      playerId,
      name: consoleClient.getPlayerName(playerId) ?? "",
      isChicken: playerId === selectedChickenId,
    }));
    for (const playerId of readyIds) {
      consoleClient.send(playerId, {
        type: "lobby_state",
        players: lobbyPlayers,
        selectedMapId,
        maps: LOBBY_MAPS,
      });
    }
  }
}

/**
 * @param {string} playerId
 * @returns {boolean}
 */
function isPlayerInMatch(playerId) {
  return (
    Boolean(chicken && chicken.playerId === playerId) ||
    cowboys.some((cowboy) => cowboy.playerId === playerId)
  );
}

consoleClient.onPlayerJoin((playerId, name) => {
  if (phase === "headstart" || phase === "playing") {
    if (isPlayerInMatch(playerId)) {
      consoleClient.send(playerId, { type: "resume_game" });
    } else if (name) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }
  updateLobbyUI();
});

consoleClient.onPlayerNameChange((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else if (!isPlayerInMatch(playerId)) {
    consoleClient.send(playerId, { type: "waiting_next_game" });
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  if ((phase === "headstart" || phase === "playing") && isPlayerInMatch(playerId)) {
    consoleClient.send(playerId, { type: "resume_game" });
  } else if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onPlayerLeave(() => {
  if (phase === "lobby") {
    updateLobbyUI();
  }
});

randomChickenButton.addEventListener("click", () => {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;
  selectedChickenId = readyIds[Math.floor(Math.random() * readyIds.length)];
  updateLobbyUI();
});

function clearCowboyMeshes() {
  for (const mesh of cowboyMeshes) {
    scene.remove(mesh);
  }
  cowboyMeshes.length = 0;
}

function startMatch() {
  const readyIds = getReadyPlayerIds();
  if (
    readyIds.length < 2 ||
    !selectedChickenId ||
    !readyIds.includes(selectedChickenId)
  ) {
    return;
  }

  clearCowboyMeshes();

  // Resolve map for this match (random rotates cleanly across all 5 arenas)
  let nextMap;
  if (selectedMapId === "random") {
    const candidates = MAPS.filter((map) => map.id !== lastPlayedMapId);
    const pool = candidates.length > 0 ? candidates : MAPS;
    nextMap = pool[Math.floor(Math.random() * pool.length)];
  } else {
    nextMap = getMapById(selectedMapId);
  }
  lastPlayedMapId = nextMap.id;
  loadMapScene(nextMap);

  const cowboyIds = readyIds
    .filter((id) => id !== selectedChickenId)
    .slice(0, 4);
  const maxFeathers = cowboyIds.length >= 3 ? 2 : 1;

  const chickenSpawn =
    CHICKEN_SPAWNS[Math.floor(Math.random() * CHICKEN_SPAWNS.length)];
  chicken = {
    playerId: selectedChickenId,
    name: consoleClient.getPlayerName(selectedChickenId) || "Chicken",
    x: chickenSpawn.x,
    z: chickenSpawn.z,
    angle: 0,
    boostTimer: 0,
    flutterCooldown: 0,
    feathers: maxFeathers,
    maxFeathers,
    invulnTimer: 0,
    animTime: 0,
  };
  chickenMesh.visible = true;

  const initialCowboyAngles = [Math.PI, Math.PI / 2, -Math.PI / 2, 0];
  cowboys = cowboyIds.map((playerId, index) => {
    const color = COWBOY_COLORS[index % COWBOY_COLORS.length];
    const spawn = COWBOY_SPAWNS[index % COWBOY_SPAWNS.length];
    const startAngle = initialCowboyAngles[index % initialCowboyAngles.length];
    const mesh = createCowboyMesh(color.num);
    scene.add(mesh);
    cowboyMeshes.push(mesh);
    return {
      playerId,
      name: consoleClient.getPlayerName(playerId) || `Cowboy ${index + 1}`,
      colorName: color.name,
      colorHex: color.hex,
      colorNum: color.num,
      x: spawn.x,
      z: spawn.z,
      angle: startAngle,
      cameraAngle: startAngle,
      camX: spawn.x - Math.sin(startAngle) * 10.5,
      camY: 6.2,
      camZ: spawn.z - Math.cos(startAngle) * 10.5,
      diveTimer: 0,
      recoverTimer: 0,
      diveDirX: Math.sin(startAngle),
      diveDirZ: Math.cos(startAngle),
      radarHeat: { label: "📡 SCANNING...", color: "#cbd5e1" },
      animTime: 0,
      mesh,
    };
  });

  chili = null;
  chiliMesh.visible = false;
  chiliSpawnTimer = CONFIG.chiliFirstSpawnSeconds;
  radarPulseTimer = 0;
  alertBannerText = "";
  alertBannerTimer = 0;
  lastViewportLabelsHtml = "";

  headStartTimer = CONFIG.headStartSeconds;
  roundTimer =
    CONFIG.roundSecondsByCowboys[cowboys.length] ?? CONFIG.roundSeconds;
  gateOpenProgress = 0;
  winner = null;
  caughtByName = "";
  phase = "headstart";
  consoleClient.setQueuePolicy("locked");

  lobbyOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  topHud.style.display = "flex";
  syncRendererSize(cowboys.length);
  hudFeathers.style.display = maxFeathers > 1 ? "inline" : "none";
  hudFeathers.textContent = "🪶".repeat(maxFeathers);
  lastHeadStartBeep = -1;
  lastRoundBeep = -1;
  audio.unlock();
  audio.startMusic(false);
  broadcastControllers();
}

/**
 * @param {MatchWinner} matchWinner
 * @param {string} [catcherName]
 */
function endMatch(matchWinner, catcherName = "") {
  phase = "ended";
  consoleClient.setQueuePolicy("open");
  winner = matchWinner;
  caughtByName = catcherName;
  topHud.style.display = "none";
  viewportLabels.innerHTML = "";
  lastViewportLabelsHtml = "";
  divH.style.display = "none";
  divV.style.display = "none";
  audio.stopMusic();

  const chickenName = chicken ? chicken.name : "The Chicken";
  if (matchWinner === "cowboys") {
    winnerTitle.textContent = "Cowboys Win!";
    winnerSubtitle.textContent = `${catcherName} tackled ${chickenName}!`;
    audio.playCowboyWin();
  } else {
    winnerTitle.textContent = "The Chicken Escaped!";
    winnerSubtitle.textContent = `${chickenName} survived the entire ranch chase!`;
    audio.playChickenWin();
  }
  endOverlay.classList.remove("hidden");
  broadcastControllers();
}

function returnToLobby() {
  audio.stopMusic();
  phase = "lobby";
  consoleClient.setQueuePolicy("open");
  selectedChickenId = null;
  chicken = null;
  cowboys = [];
  chili = null;
  gateOpenProgress = 0;
  chickenMesh.visible = false;
  chiliMesh.visible = false;
  clearCowboyMeshes();
  for (const gate of gateMeshes) {
    gate.mesh.position.y = gate.height / 2;
  }
  topHud.style.display = "none";
  viewportLabels.innerHTML = "";
  lastViewportLabelsHtml = "";
  divH.style.display = "none";
  divV.style.display = "none";
  endOverlay.classList.add("hidden");
  lobbyOverlay.classList.remove("hidden");
  syncRendererSize(0);
  updateLobbyUI();
}

startButton.addEventListener("click", startMatch);
restartButton.addEventListener("click", returnToLobby);

consoleClient.onMainControllerMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "host_select_chicken" && phase === "lobby") {
    const readyIds = getReadyPlayerIds();
    if (readyIds.includes(message.playerId)) {
      selectedChickenId = message.playerId;
      updateLobbyUI();
    }
    return;
  }

  if (message.type === "host_random_chicken" && phase === "lobby") {
    const readyIds = getReadyPlayerIds();
    if (readyIds.length < 2) return;
    selectedChickenId = readyIds[Math.floor(Math.random() * readyIds.length)];
    updateLobbyUI();
    return;
  }

  if (message.type === "host_select_map" && phase === "lobby") {
    selectLobbyMap(message.mapId);
    return;
  }

  if (message.type === "host_start_match" && phase === "lobby") {
    const readyIds = getReadyPlayerIds();
    if (readyIds.length < 2) return;
    if (!selectedChickenId || !readyIds.includes(selectedChickenId)) {
      selectedChickenId = readyIds[Math.floor(Math.random() * readyIds.length)];
    }
    startMatch();
    return;
  }

  if (message.type === "host_return_lobby" && phase !== "lobby") {
    returnToLobby();
  }
});

/**
 * @param {number} angle
 * @returns {number}
 */
function wrapAngle(angle) {
  let diff = angle;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

/**
 * @param {number} from
 * @param {number} to
 * @param {number} maxStepRad
 * @param {number} smoothFactor
 * @returns {number}
 */
function stepAngleTowards(from, to, maxStepRad, smoothFactor) {
  const diff = wrapAngle(to - from);
  const desiredStep = diff * smoothFactor;
  const clampedStep = Math.max(-maxStepRad, Math.min(maxStepRad, desiredStep));
  return from + clampedStep;
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} z
 * @param {number} [padding]
 * @returns {boolean}
 */
function isRayBlockedAt(x, y, z, padding = 0.55) {
  for (const box of currentMap.obstacles) {
    if (box.h + 0.45 < y) continue;
    if (
      x >= box.x - box.w / 2 - padding &&
      x <= box.x + box.w / 2 + padding &&
      z >= box.z - box.d / 2 - padding &&
      z <= box.z + box.d / 2 + padding
    ) {
      return true;
    }
  }
  return false;
}

/**
 * @param {CowboyState} cowboy
 * @returns {{ x: number, y: number, z: number }}
 */
function computeChaseCameraTarget(cowboy) {
  const idealDistance = 10.5;
  const baseHeight = 6.2;
  const lookHeight = 1.6;
  const backX = -Math.sin(cowboy.cameraAngle);
  const backZ = -Math.cos(cowboy.cameraAngle);

  // Only pull in if an obstacle is actually tall enough to block the 3D camera ray
  let clearFraction = 1;
  const samples = 10;
  for (let i = 2; i <= samples; i++) {
    const fraction = i / samples;
    const testX = cowboy.x + backX * idealDistance * fraction;
    const testZ = cowboy.z + backZ * idealDistance * fraction;
    const testY = lookHeight + (baseHeight - lookHeight) * fraction;
    if (isRayBlockedAt(testX, testY, testZ, 0.5)) {
      clearFraction = Math.max(0.45, (i - 1) / samples);
      break;
    }
  }

  const dist = idealDistance * clearFraction;
  const limit = CONFIG.arenaHalfSize - 1.2;
  const unclampedX = cowboy.x + backX * dist;
  const unclampedZ = cowboy.z + backZ * dist;
  const targetX = Math.max(-limit, Math.min(limit, unclampedX));
  const targetZ = Math.max(-limit, Math.min(limit, unclampedZ));

  // Preserve consistent behind-the-shoulder pitch angle (never jump top-down!)
  const actualDist = Math.hypot(targetX - cowboy.x, targetZ - cowboy.z);
  const pitchFraction = Math.max(0.45, Math.min(1, actualDist / idealDistance));
  const targetY = lookHeight + (baseHeight - lookHeight) * pitchFraction;
  return { x: targetX, y: targetY, z: targetZ };
}

// ======================== PHYSICS & COLLISIONS ========================

/**
 * @param {WorldPoint} entity
 * @param {number} deltaX
 * @param {number} deltaZ
 * @param {boolean} includeCorralGates
 */
function moveEntityWithObstacles(entity, deltaX, deltaZ, includeCorralGates) {
  const radius = CONFIG.playerRadius;
  entity.x += deltaX;
  entity.z += deltaZ;

  const boxes = includeCorralGates
    ? [...currentMap.obstacles, ...CORRAL_GATES]
    : currentMap.obstacles;

  for (let pass = 0; pass < 4; pass++) {
    for (const box of boxes) {
      const minX = box.x - box.w / 2;
      const maxX = box.x + box.w / 2;
      const minZ = box.z - box.d / 2;
      const maxZ = box.z + box.d / 2;

      const closestX = Math.max(minX, Math.min(entity.x, maxX));
      const closestZ = Math.max(minZ, Math.min(entity.z, maxZ));
      const dx = entity.x - closestX;
      const dz = entity.z - closestZ;
      const distSq = dx * dx + dz * dz;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          entity.x += (dx / dist) * push;
          entity.z += (dz / dist) * push;
        } else {
          entity.x += radius;
        }
      }
    }
  }
}

/**
 * @param {WorldPoint} entity
 * @param {number} deltaSeconds
 * @param {boolean} includeCorralGates
 */
function applyConveyorPush(entity, deltaSeconds, includeCorralGates) {
  for (const belt of currentMap.conveyors ?? []) {
    if (
      Math.abs(entity.x - belt.x) <= belt.w / 2 &&
      Math.abs(entity.z - belt.z) <= belt.d / 2
    ) {
      moveEntityWithObstacles(
        entity,
        belt.dirX * belt.speed * deltaSeconds,
        belt.dirZ * belt.speed * deltaSeconds,
        includeCorralGates
      );
      return;
    }
  }
}

consoleClient.onButtonDown((playerId, button) => {
  if (phase !== "playing" || button !== "a") return;

  // Chicken Flutter Dash!
  if (chicken && chicken.playerId === playerId) {
    if (chicken.flutterCooldown > 0) return;
    chicken.boostTimer = Math.max(chicken.boostTimer, CONFIG.flutterDuration);
    chicken.flutterCooldown = CONFIG.flutterCooldown;
    audio.playFlutterDash();
    return;
  }

  const cowboy = cowboys.find((c) => c.playerId === playerId);
  if (!cowboy || cowboy.diveTimer > 0 || cowboy.recoverTimer > 0) return;

  cowboy.diveTimer = CONFIG.diveDuration;
  cowboy.diveDirX = Math.sin(cowboy.angle);
  cowboy.diveDirZ = Math.cos(cowboy.angle);
  audio.playDiveUmph();
});

let lastHeadStartBeep = -1;
let lastRoundBeep = -1;

/** @param {number} deltaSeconds */
function updateSimulation(deltaSeconds) {
  if ((phase !== "headstart" && phase !== "playing") || !chicken) return;

  // Head start vs main chase timer
  if (phase === "headstart") {
    headStartTimer = Math.max(0, headStartTimer - deltaSeconds);
    const sec = Math.ceil(headStartTimer);
    hudPhase.textContent = `HEAD START · ${sec}s`;
    if (sec <= 5 && sec > 0 && sec !== lastHeadStartBeep) {
      lastHeadStartBeep = sec;
      audio.playCountdownTick(sec <= 3);
    }
    if (headStartTimer <= 0) {
      phase = "playing";
      audio.playGatesOpen();
    }
  } else {
    gateOpenProgress = Math.min(1, gateOpenProgress + deltaSeconds * 2.5);
    roundTimer = Math.max(0, roundTimer - deltaSeconds);
    if (alertBannerTimer > 0) {
      alertBannerTimer = Math.max(0, alertBannerTimer - deltaSeconds);
      hudPhase.textContent = alertBannerText;
    } else {
      hudPhase.textContent = "CATCH THE CHICKEN!";
    }
    if (roundTimer <= 30) {
      audio.startMusic(true); // faster tempo in final 30s!
    }
    const sec = Math.ceil(roundTimer);
    if (sec <= 10 && sec > 0 && sec !== lastRoundBeep) {
      lastRoundBeep = sec;
      audio.playCountdownTick(true);
    }
    if (roundTimer <= 0) {
      endMatch("chicken");
      return;
    }

    // Pulsed Hot/Warm/Cold radar every 3 seconds
    radarPulseTimer -= deltaSeconds;
    if (radarPulseTimer <= 0) {
      radarPulseTimer = CONFIG.radarPulseSeconds;
      for (const cowboy of cowboys) {
        const yards = Math.round(
          Math.hypot(cowboy.x - chicken.x, cowboy.z - chicken.z)
        );
        cowboy.radarHeat = getRadarHeat(yards);
      }
    }
  }

  const minutes = Math.floor(roundTimer / 60);
  const seconds = Math.floor(roundTimer % 60);
  hudTimer.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  // Animate corral gates dropping into the ground
  for (const gate of gateMeshes) {
    gate.mesh.position.y = gate.height / 2 - gateOpenProgress * (gate.height + 0.2);
  }

  // Update Chicken movement (can run during head start AND playing!)
  if (chicken.boostTimer > 0) {
    chicken.boostTimer = Math.max(0, chicken.boostTimer - deltaSeconds);
  }
  if (chicken.flutterCooldown > 0) {
    chicken.flutterCooldown = Math.max(0, chicken.flutterCooldown - deltaSeconds);
  }
  if (chicken.invulnTimer > 0) {
    chicken.invulnTimer = Math.max(0, chicken.invulnTimer - deltaSeconds);
  }
  const chickenStick = consoleClient.getStick(chicken.playerId, "left");
  const chickenMag = Math.hypot(chickenStick.x, chickenStick.y);
  if (chickenMag > 0.12) {
    const clamped = Math.min(1, chickenMag);
    const normX = chickenStick.x / chickenMag;
    const normZ = chickenStick.y / chickenMag; // Stick down = +Z (South), Up = -Z (North)
    const speed =
      chicken.boostTimer > 0 ? CONFIG.chickenBoostSpeed : CONFIG.chickenSpeed;
    moveEntityWithObstacles(
      chicken,
      normX * clamped * speed * deltaSeconds,
      normZ * clamped * speed * deltaSeconds,
      phase === "headstart"
    );
    chicken.angle = Math.atan2(normX, normZ);
    chicken.animTime += deltaSeconds * (chicken.boostTimer > 0 ? 18 : 12);
  }
  applyConveyorPush(chicken, deltaSeconds, phase === "headstart");

  // Golden Chili pickup
  if (phase === "playing") {
    if (!chili) {
      chiliSpawnTimer -= deltaSeconds;
      if (chiliSpawnTimer <= 0) {
        const spawns = currentMap.chiliSpawns;
        const spot = spawns[Math.floor(Math.random() * spawns.length)];
        chili = { x: spot.x, z: spot.z };
        chiliMesh.position.set(chili.x, 0, chili.z);
        chiliMesh.visible = true;
      }
    } else {
      chiliMesh.rotation.y += deltaSeconds * 2.5;
      if (Math.hypot(chicken.x - chili.x, chicken.z - chili.z) < 2.2) {
        chicken.boostTimer = CONFIG.chiliBoostDuration;
        chili = null;
        chiliMesh.visible = false;
        chiliSpawnTimer = CONFIG.chiliRespawnSeconds;
        audio.playChiliBoost();
      }
    }
  }

  // Update Cowboys
  for (const cowboy of cowboys) {
    if (cowboy.diveTimer > 0) {
      cowboy.diveTimer = Math.max(0, cowboy.diveTimer - deltaSeconds);
      moveEntityWithObstacles(
        cowboy,
        cowboy.diveDirX * CONFIG.diveSpeed * deltaSeconds,
        cowboy.diveDirZ * CONFIG.diveSpeed * deltaSeconds,
        phase === "headstart"
      );
      if (cowboy.diveTimer <= 0) {
        cowboy.recoverTimer = CONFIG.diveRecoverDuration;
      }
    } else if (cowboy.recoverTimer > 0) {
      cowboy.recoverTimer = Math.max(0, cowboy.recoverTimer - deltaSeconds);
    } else {
      const stick = consoleClient.getStick(cowboy.playerId, "left");
      const mag = Math.hypot(stick.x, stick.y);
      if (mag > 0.12) {
        const clamped = Math.min(1, mag);
        // Camera-relative movement: Up on stick = forward along camera view, Right = camera right
        const forwardInput = -stick.y / mag;
        const rightInput = stick.x / mag;
        const camForwardX = Math.sin(cowboy.cameraAngle);
        const camForwardZ = Math.cos(cowboy.cameraAngle);
        const camRightX = -Math.cos(cowboy.cameraAngle);
        const camRightZ = Math.sin(cowboy.cameraAngle);
        const normX = camForwardX * forwardInput + camRightX * rightInput;
        const normZ = camForwardZ * forwardInput + camRightZ * rightInput;

        moveEntityWithObstacles(
          cowboy,
          normX * clamped * CONFIG.cowboySpeed * deltaSeconds,
          normZ * clamped * CONFIG.cowboySpeed * deltaSeconds,
          phase === "headstart"
        );
        cowboy.angle = Math.atan2(normX, normZ);
        cowboy.animTime += deltaSeconds * 11;

        // Gently swing chase camera behind Cowboy with a capped max turn rate (no sharp-turn whip!)
        if (stick.y <= 0.65 || Math.abs(stick.x) >= 0.25) {
          const maxTurnRate = stick.y > 0.2 ? 1.45 : 1.85; // rad/sec cap
          cowboy.cameraAngle = stepAngleTowards(
            cowboy.cameraAngle,
            cowboy.angle,
            maxTurnRate * deltaSeconds,
            Math.min(1, deltaSeconds * 1.9)
          );
        }
      }
    }

    applyConveyorPush(cowboy, deltaSeconds, phase === "headstart");

    // Smoothly track chase camera position
    const camTarget = computeChaseCameraTarget(cowboy);
    const camBlend = Math.min(1, deltaSeconds * 5.5);
    cowboy.camX += (camTarget.x - cowboy.camX) * camBlend;
    cowboy.camY += (camTarget.y - cowboy.camY) * camBlend;
    cowboy.camZ += (camTarget.z - cowboy.camZ) * camBlend;

    // Check catch!
    if (phase === "playing" && chicken.invulnTimer <= 0) {
      const catchDist =
        cowboy.diveTimer > 0 ? CONFIG.diveCatchDistance : CONFIG.catchDistance;
      if (Math.hypot(cowboy.x - chicken.x, cowboy.z - chicken.z) < catchDist) {
        if (chicken.feathers > 1) {
          chicken.feathers--;
          chicken.invulnTimer = CONFIG.chickenHitInvulnSeconds;
          chicken.boostTimer = Math.max(
            chicken.boostTimer,
            CONFIG.chickenHitBoostSeconds
          );
          hudFeathers.textContent = "🪶".repeat(chicken.feathers);
          alertBannerText = `🪶 FEATHER HIT! 1 LEFT!`;
          alertBannerTimer = 2.5;
          audio.playFeatherHit();
        } else {
          endMatch("cowboys", cowboy.name);
          return;
        }
      }
    }
  }

  // Sync Three.js meshes
  chickenMesh.visible =
    chicken.invulnTimer <= 0 || Math.floor(chicken.invulnTimer * 12) % 2 === 0;
  chickenMesh.position.set(
    chicken.x,
    Math.abs(Math.sin(chicken.animTime)) * 0.25,
    chicken.z
  );
  chickenMesh.rotation.y = chicken.angle;
  const wingFlap = Math.sin(chicken.animTime * 1.6) * 0.65;
  chickenMesh.userData.leftWing.rotation.z = wingFlap;
  chickenMesh.userData.rightWing.rotation.z = -wingFlap;
  chickenMesh.userData.boostRing.visible = chicken.boostTimer > 0;

  for (const cowboy of cowboys) {
    cowboy.mesh.position.set(cowboy.x, 0, cowboy.z);
    cowboy.mesh.rotation.y = cowboy.angle;
    // Superman belly-flop lean during dive & recovery!
    if (cowboy.diveTimer > 0) {
      cowboy.mesh.rotation.x = 0.85;
      cowboy.mesh.position.y = 0.55;
    } else if (cowboy.recoverTimer > 0) {
      cowboy.mesh.rotation.x = 0.45 * (cowboy.recoverTimer / CONFIG.diveRecoverDuration);
    } else {
      cowboy.mesh.rotation.x = 0;
    }
    const stride = Math.sin(cowboy.animTime) * 0.45;
    cowboy.mesh.userData.leftLeg.rotation.x = stride;
    cowboy.mesh.userData.rightLeg.rotation.x = -stride;
  }
}

// ======================== SPLIT-SCREEN RENDERER ========================

/**
 * @param {number} count
 * @param {number} width
 * @param {number} height
 * @returns {ViewportRectangle[]}
 */
function getViewports(count, width, height) {
  if (count <= 1) {
    return [{ x: 0, y: 0, w: width, h: height, topCss: 14, leftCss: 14 }];
  }
  if (count === 2) {
    const halfW = Math.floor(width / 2);
    return [
      { x: 0, y: 0, w: halfW, h: height, topCss: 14, leftCss: 14 },
      { x: halfW, y: 0, w: width - halfW, h: height, topCss: 14, leftCss: halfW + 14 },
    ];
  }
  const halfW = Math.floor(width / 2);
  const halfH = Math.floor(height / 2);
  // Note: WebGL y=0 is bottom-left!
  return [
    { x: 0, y: halfH, w: halfW, h: height - halfH, topCss: 14, leftCss: 14 },
    { x: halfW, y: halfH, w: width - halfW, h: height - halfH, topCss: 14, leftCss: halfW + 14 },
    { x: 0, y: 0, w: halfW, h: halfH, topCss: halfH + 14, leftCss: 14 },
    { x: halfW, y: 0, w: width - halfW, h: halfH, topCss: halfH + 14, leftCss: halfW + 14 },
  ];
}

/** @param {number} timestamp */
function renderTV(timestamp) {
  const width = window.innerWidth;
  const height = window.innerHeight;

  if (phase === "lobby" || phase === "ended" || cowboys.length === 0) {
    // Slow scenic orbit of the 3D ranch behind the lobby/end overlay
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, width, height);
    const orbitAngle = timestamp * 0.00018;
    lobbyCamera.aspect = width / height;
    lobbyCamera.updateProjectionMatrix();
    lobbyCamera.position.set(
      Math.cos(orbitAngle) * 44,
      28,
      Math.sin(orbitAngle) * 44
    );
    lobbyCamera.lookAt(0, 1, 0);
    renderer.render(scene, lobbyCamera);
    return;
  }

  const count = cowboys.length;
  divV.style.display = count >= 2 ? "block" : "none";
  divH.style.display = count >= 3 ? "block" : "none";

  const viewports = getViewports(count, width, height);
  renderer.setScissorTest(true);

  const labelHtml = [];
  for (let i = 0; i < count; i++) {
    const cowboy = cowboys[i];
    const vp = viewports[i];
    const cam = cowboyCameras[i];

    // Behind-the-chaser 3D follow camera (hiding works symmetrically on all sides of obstacles!)
    cam.aspect = vp.w / vp.h;
    cam.updateProjectionMatrix();
    cam.position.set(cowboy.camX, cowboy.camY, cowboy.camZ);
    cam.lookAt(
      cowboy.x + Math.sin(cowboy.cameraAngle) * 5.0,
      1.6,
      cowboy.z + Math.cos(cowboy.cameraAngle) * 5.0
    );

    renderer.setViewport(vp.x, vp.y, vp.w, vp.h);
    renderer.setScissor(vp.x, vp.y, vp.w, vp.h);
    renderer.render(scene, cam);

    const zone = getZoneName(cowboy.x, cowboy.z, currentMap);
    const radarText =
      phase === "headstart" ? "HEAD START" : cowboy.radarHeat.label;
    const radarColor =
      phase === "headstart" ? "#fde047" : cowboy.radarHeat.color;
    labelHtml.push(
      `<div class="vp-badge" style="top: ${vp.topCss}px; left: ${vp.leftCss}px; border-color: ${cowboy.colorHex};">
        <span style="color: ${cowboy.colorHex};">${escapeHtml(cowboy.name)}</span>
        <span>${zone}</span>
        <span class="vp-dist" style="color: ${radarColor};">${radarText}</span>
      </div>`
    );
  }
  const nextLabelsHtml = labelHtml.join("");
  if (nextLabelsHtml !== lastViewportLabelsHtml) {
    lastViewportLabelsHtml = nextLabelsHtml;
    viewportLabels.innerHTML = nextLabelsHtml;
  }
}

// ======================== SYNC TO CONTROLLERS ========================

function broadcastControllers() {
  if (!chicken) return;

  const snapshot = {
    mapId: currentMap.id,
    chicken: {
      x: chicken.x,
      z: chicken.z,
      angle: chicken.angle,
      boostTimer: chicken.boostTimer,
      invulnTimer: chicken.invulnTimer,
      animTime: chicken.animTime,
    },
    cowboys: cowboys.map((c) => ({
      x: c.x,
      z: c.z,
      angle: c.angle,
      colorHex: c.colorHex,
      colorNum: c.colorNum,
      diveTimer: c.diveTimer,
      recoverTimer: c.recoverTimer,
      animTime: c.animTime,
    })),
    chili,
    gateOpenProgress,
  };

  consoleClient.send(chicken.playerId, {
    type: "game_state",
    role: "chicken",
    phase,
    winner,
    caughtByName,
    headStartTimer: Math.ceil(headStartTimer),
    roundTimer: Math.ceil(roundTimer),
    zone: getZoneName(chicken.x, chicken.z, currentMap),
    feathers: chicken.feathers,
    maxFeathers: chicken.maxFeathers,
    flutterCooldown: Math.ceil(chicken.flutterCooldown),
    state: snapshot,
  });

  for (const cowboy of cowboys) {
    consoleClient.send(cowboy.playerId, {
      type: "game_state",
      role: "cowboy",
      phase,
      winner,
      caughtByName,
      headStartTimer: Math.ceil(headStartTimer),
      roundTimer: Math.ceil(roundTimer),
      colorHex: cowboy.colorHex,
      colorName: cowboy.colorName,
      zone: getZoneName(cowboy.x, cowboy.z, currentMap),
      radarLabel: cowboy.radarHeat.label,
      radarColor: cowboy.radarHeat.color,
      diving: cowboy.diveTimer > 0,
      recovering: cowboy.recoverTimer > 0,
    });
  }
}

let lastTimestamp = performance.now();
let syncAccumulator = 0;

/** @param {number} timestamp */
function loop(timestamp) {
  const deltaSeconds = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  updateConveyorAnimations(conveyorStrips, deltaSeconds);
  updateSimulation(deltaSeconds);
  renderTV(timestamp);

  syncAccumulator += deltaSeconds;
  if ((phase === "headstart" || phase === "playing") && syncAccumulator >= 0.05) {
    syncAccumulator = 0;
    broadcastControllers();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
