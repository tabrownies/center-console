import { createConsoleClient } from "/sdk/console.js";
import { CONFIG, MAPS, SEEKER_COLORS, castRay, getMap } from "./config.js";
import { drawArena } from "./render.js";
import { createConsoleAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").DangerZone} DangerZone
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").GhostState} GhostState
 * @typedef {import("../types.js").MapDefinition} MapDefinition
 * @typedef {import("../types.js").MatchWinner} MatchWinner
 * @typedef {import("../types.js").PlayerStatus} PlayerStatus
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").RenderState} RenderState
 * @typedef {import("../types.js").SeekerState} SeekerState
 * @typedef {import("../types.js").Wall} Wall
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createConsoleAudio(consoleClient.audio);
let lastCountdownBeep = 0;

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

const stageElement = requireElement("stage");
const canvas = /** @type {HTMLCanvasElement} */ (requireElement("arena"));
const canvasContext = canvas.getContext("2d");
if (!canvasContext) {
  throw new Error("Could not initialize 2D context for #arena");
}
const context = canvasContext;
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const playerListElement = requireElement("player-list");
const mapListElement = requireElement("map-list");
const randomGhostButton = /** @type {HTMLButtonElement} */ (
  requireElement("random-ghost-button")
);
const chooseMapButton = /** @type {HTMLButtonElement} */ (
  requireElement("choose-map-button")
);
const backToLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("back-to-lobby-button")
);
const startButton = /** @type {HTMLButtonElement} */ (
  requireElement("start-button")
);
const restartButton = /** @type {HTMLButtonElement} */ (
  requireElement("restart-button")
);
const lobbyOverlay = requireElement("lobby-overlay");
const mapOverlay = requireElement("map-overlay");
const countdownOverlay = requireElement("countdown-overlay");
const endOverlay = requireElement("end-overlay");
const winnerTitle = requireElement("winner-title");
const awardsGrid = requireElement("awards-grid");
const timerElement = requireElement("timer");
const hudPlayersElement = requireElement("hud-players");
const statusText = requireElement("status-text");

qrImage.src = consoleClient.qrCodeUrl;

/** @type {GamePhase} */
let phase = "lobby"; // "lobby" | "countdown" | "playing" | "ended"
/** @type {MatchWinner | null} */
let winner = null; // "seekers" | "ghost" | "draw" | null
let countdownTimer = 0;
let timeRemaining = CONFIG.roundSeconds;
let lightningCooldown = CONFIG.lightningIntervalSeconds;
let lightningTimer = 0;

/** @type {Set<string>} */
const leftLobbyIds = new Set();
/** @type {string | null} */
let selectedGhostId = null;
/** @type {string | null} */
let selectedMapId = null;

function getCurrentMap() {
  return getMap(selectedMapId ?? MAPS[0].id);
}

function applyMapLayout() {
  const currentMap = getCurrentMap();
  const ratio = currentMap.width / currentMap.height;
  stageElement.style.aspectRatio = `${currentMap.width} / ${currentMap.height}`;
  stageElement.style.setProperty("--stage-ratio", String(ratio));
}

/**
 * @param {HTMLCanvasElement} previewCanvas
 * @param {MapDefinition} map
 */
function drawMapThumbnail(previewCanvas, map) {
  const previewContext = previewCanvas.getContext("2d");
  if (!previewContext) return;
  const scaleX = previewCanvas.width / map.width;
  const scaleY = previewCanvas.height / map.height;

  previewContext.fillStyle = "#161421";
  previewContext.fillRect(0, 0, previewCanvas.width, previewCanvas.height);

  previewContext.fillStyle = "#4c436e";
  for (const wall of map.walls) {
    previewContext.fillRect(
      wall.x * scaleX,
      wall.y * scaleY,
      Math.max(1.5, wall.width * scaleX),
      Math.max(1.5, wall.height * scaleY)
    );
  }
  for (const circle of map.circles ?? []) {
    previewContext.beginPath();
    previewContext.arc(
      circle.x * scaleX,
      circle.y * scaleY,
      Math.max(2, circle.radius * Math.min(scaleX, scaleY)),
      0,
      Math.PI * 2
    );
    previewContext.fill();
  }
}

/**
 * @param {number} playerCount
 * @returns {MapDefinition[]}
 */
function getCandidateMaps(playerCount) {
  const targetRange = playerCount >= 6 ? "6–9P" : "2–5P";
  return MAPS.filter((map) => map.playerRange === targetRange);
}

function renderMapSelector() {
  const candidateMaps = getCandidateMaps(getReadyPlayerIds().length);

  mapListElement.innerHTML = "";
  for (const map of candidateMaps) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = "map-card";
    if (map.id === selectedMapId) card.classList.add("selected");

    const title = document.createElement("div");
    title.className = "map-card-title";
    title.textContent = map.name;

    const preview = document.createElement("canvas");
    preview.className = "map-preview";
    const isVertical = map.height > map.width;
    preview.width = isVertical ? 140 : 210;
    preview.height = isVertical ? 158 : 118;
    drawMapThumbnail(preview, map);

    card.appendChild(title);
    card.appendChild(preview);
    card.addEventListener("click", () => {
      selectedMapId = map.id;
      applyMapLayout();
      renderMapSelector();
      startButton.disabled = false;
      updateLobbyUI();
    });
    mapListElement.appendChild(card);
  }

  startButton.disabled = !candidateMaps.some((map) => map.id === selectedMapId);
}

applyMapLayout();

/** @type {Map<string, string>} */
const playerColors = new Map();
let nextColorIdx = 0;

/**
 * @param {string} playerId
 * @returns {string}
 */
function getPlayerColor(playerId) {
  let color = playerColors.get(playerId);
  if (!color) {
    color = SEEKER_COLORS[nextColorIdx % SEEKER_COLORS.length];
    nextColorIdx += 1;
    playerColors.set(playerId, color);
  }
  return color;
}

/** @type {GhostState | null} */
let ghost = null;
/** @type {SeekerState[]} */
let seekers = [];
/** @type {DangerZone[]} */
let dangerZones = [];

function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter(
      (playerId) =>
        !leftLobbyIds.has(playerId) &&
        Boolean(consoleClient.getPlayerName(playerId))
    );
}

function updateLobbyUI() {
  const connectedIds = consoleClient.getPlayers();
  if (selectedGhostId && !connectedIds.includes(selectedGhostId)) {
    selectedGhostId = null;
  }

  const readyIds = getReadyPlayerIds();
  playerListElement.innerHTML = "";
  for (const playerId of readyIds) {
    const name = consoleClient.getPlayerName(playerId) ?? "";
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pill";
    const isGhost = playerId === selectedGhostId;
    const color = isGhost ? "#a855f7" : getPlayerColor(playerId);
    button.textContent = isGhost ? `Ghost: ${name}` : name;
    button.style.borderColor = color;
    button.style.borderWidth = "2px";
    if (isGhost) button.classList.add("selected-ghost");
    button.addEventListener("click", () => {
      selectedGhostId = playerId;
      updateLobbyUI();
    });
    playerListElement.appendChild(button);
  }

  randomGhostButton.disabled = readyIds.length < 2;
  chooseMapButton.disabled =
    readyIds.length < 2 ||
    !selectedGhostId ||
    !readyIds.includes(selectedGhostId);

  if (phase === "lobby") {
    const candidateMaps = getCandidateMaps(readyIds.length);
    if (
      selectedMapId &&
      !candidateMaps.some((map) => map.id === selectedMapId)
    ) {
      selectedMapId = null;
    }

    statusText.textContent = `Lobby (${readyIds.length} ready)`;
    const lobbyPlayers = readyIds.map((playerId) => {
      const isGhost = playerId === selectedGhostId;
      return {
        playerId,
        name: consoleClient.getPlayerName(playerId) ?? "",
        color: isGhost ? "#a855f7" : getPlayerColor(playerId),
        isGhost,
      };
    });
    const lobbyMaps = candidateMaps.map((map) => ({
      id: map.id,
      name: map.name,
    }));
    for (const playerId of readyIds) {
      consoleClient.send(playerId, {
        type: "lobby_state",
        players: lobbyPlayers,
        selectedMapId: selectedMapId ?? "random",
        maps: lobbyMaps,
      });
    }
  }
}

/** @param {string} playerId */
function isPlayerInActiveMatch(playerId) {
  return (
    (ghost && ghost.playerId === playerId) ||
    seekers.some((seeker) => seeker.playerId === playerId)
  );
}

consoleClient.onPlayerJoin((playerId, name) => {
  leftLobbyIds.delete(playerId);
  if (phase === "playing") {
    if (isPlayerInActiveMatch(playerId)) {
      consoleClient.send(playerId, { type: "resume_game" });
    } else if (name) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }
  updateLobbyUI();
});

consoleClient.onPlayerNameChange((playerId) => {
  leftLobbyIds.delete(playerId);
  updateLobbyUI();
  if (phase === "playing" && !isPlayerInActiveMatch(playerId)) {
    consoleClient.send(playerId, { type: "waiting_next_game" });
  }
});

function returnToLobby() {
  audio.stopAllLoops();
  phase = "lobby";
  selectedGhostId = null;
  consoleClient.setQueuePolicy("open");
  countdownOverlay.style.display = "none";
  mapOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  lobbyOverlay.classList.remove("hidden");
  updateLobbyUI();
}

function startMatchFromMainController() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;

  if (!selectedGhostId || !readyIds.includes(selectedGhostId)) {
    selectedGhostId = readyIds[Math.floor(Math.random() * readyIds.length)];
  }

  const candidateMaps = getCandidateMaps(readyIds.length);
  if (!candidateMaps.some((map) => map.id === selectedMapId)) {
    const randomMap =
      candidateMaps[Math.floor(Math.random() * candidateMaps.length)] ?? MAPS[0];
    selectedMapId = randomMap.id;
    applyMapLayout();
  }

  startMatch();
}

consoleClient.onMessage((playerId, message) => {
  if (!message) return;

  if (message.type === "leave_lobby") {
    if (phase === "lobby") {
      leftLobbyIds.add(playerId);
      if (selectedGhostId === playerId) {
        selectedGhostId = null;
      }
      updateLobbyUI();
    }
  }
});

consoleClient.onMainControllerMessage((message) => {
  if (!message) return;

  if (message.type === "main_select_ghost") {
    if (phase !== "lobby") return;
    const readyIds = getReadyPlayerIds();
    if (readyIds.includes(message.playerId)) {
      selectedGhostId = message.playerId;
      updateLobbyUI();
    }
    return;
  }

  if (message.type === "main_select_map") {
    if (phase !== "lobby") return;
    const candidateMaps = getCandidateMaps(getReadyPlayerIds().length);
    if (message.mapId === "random") {
      selectedMapId = null;
    } else if (candidateMaps.some((map) => map.id === message.mapId)) {
      selectedMapId = message.mapId;
      applyMapLayout();
    } else {
      return;
    }
    if (!mapOverlay.classList.contains("hidden")) {
      renderMapSelector();
    }
    updateLobbyUI();
    return;
  }

  if (message.type === "main_random_ghost") {
    if (phase !== "lobby") return;
    const readyIds = getReadyPlayerIds();
    if (readyIds.length < 2) return;
    selectedGhostId = readyIds[Math.floor(Math.random() * readyIds.length)];
    updateLobbyUI();
    return;
  }

  if (message.type === "main_start_game") {
    if (phase === "lobby" || phase === "ended") {
      startMatchFromMainController();
    }
    return;
  }

  if (message.type === "main_return_to_lobby") {
    returnToLobby();
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  if (phase === "playing" && isPlayerInActiveMatch(playerId)) {
    consoleClient.send(playerId, { type: "resume_game" });
  } else if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onPlayerLeave((playerId) => {
  leftLobbyIds.delete(playerId);
  if (phase === "lobby") {
    if (selectedGhostId === playerId) {
      selectedGhostId = null;
    }
    updateLobbyUI();
  }
});

randomGhostButton.addEventListener("click", () => {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;
  selectedGhostId = readyIds[Math.floor(Math.random() * readyIds.length)];
  updateLobbyUI();
});

chooseMapButton.addEventListener("click", () => {
  const candidateMaps = getCandidateMaps(getReadyPlayerIds().length);
  if (
    selectedMapId &&
    !candidateMaps.some((map) => map.id === selectedMapId)
  ) {
    selectedMapId = null;
  }
  lobbyOverlay.classList.add("hidden");
  mapOverlay.classList.remove("hidden");
  renderMapSelector();
  updateLobbyUI();
});

backToLobbyButton.addEventListener("click", () => {
  mapOverlay.classList.add("hidden");
  lobbyOverlay.classList.remove("hidden");
  updateLobbyUI();
});

function startMatch() {
  const playerIds = getReadyPlayerIds();
  if (playerIds.length < 2 || !selectedGhostId || !playerIds.includes(selectedGhostId)) {
    return;
  }

  const currentMap = getCurrentMap();
  const ghostPlayerId = selectedGhostId;
  const ghostSpawn =
    currentMap.ghostSpawns[
    Math.floor(Math.random() * currentMap.ghostSpawns.length)
    ];

  ghost = {
    playerId: ghostPlayerId,
    x: ghostSpawn.x,
    y: ghostSpawn.y,
    hp: CONFIG.ghostMaxHp,
    visible: false,
    beingBurned: false,
    escapeBoostTimer: 0,
    touchRevealTimer: 0,
    chargeTime: 0,
    chargeReady: false,
    distanceTraveled: 0,
  };

  seekers = playerIds
    .filter((id) => id !== ghostPlayerId)
    .map((playerId, index) => {
      const spawn =
        currentMap.seekerSpawns[index % currentMap.seekerSpawns.length];
      return {
        playerId,
        color: getPlayerColor(playerId),
        x: spawn.x,
        y: spawn.y,
        angle: -Math.PI / 2,
        battery: CONFIG.flashlightMaxSeconds,
        flashlightOn: false,
        minOnTimer: 0,
        rechargeLockout: 0,
        downed: false,
        reviveProgress: 0,
        invulnerableTimer: 0,
        damageDealt: 0,
        revives: 0,
        reviveSecondsGiven: 0,
        distanceTraveled: 0,
      };
    });

  dangerZones = [];
  timeRemaining = CONFIG.roundSeconds;
  countdownTimer = CONFIG.countdownSeconds;
  lightningCooldown = CONFIG.lightningIntervalSeconds;
  lightningTimer = 0;
  winner = null;
  phase = "countdown";
  consoleClient.setQueuePolicy("locked");

  lobbyOverlay.classList.add("hidden");
  mapOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  countdownOverlay.textContent = String(Math.ceil(countdownTimer));
  countdownOverlay.style.display = "flex";
  statusText.textContent = "Get ready...";
  audio.unlock();
  lastCountdownBeep = Math.ceil(countdownTimer);
  audio.playCountdown(lastCountdownBeep);
  broadcastStateToControllers();
}

function renderAwards() {
  /** @type {Array<{ label: string, player: string, color: string, stat: string }>} */
  const awards = [];
  /** @param {string} playerId */
  const nameOf = (playerId) => consoleClient.getPlayerName(playerId) || playerId;

  // 1. Top Ghost Buster (most damage dealt to the ghost)
  if (seekers.length > 0) {
    const topBuster = [...seekers].sort(
      (a, b) => b.damageDealt - a.damageDealt
    )[0];
    if (topBuster && topBuster.damageDealt > 0) {
      awards.push({
        label: "Top Ghost Buster",
        player: nameOf(topBuster.playerId),
        color: topBuster.color,
        stat: `${Math.round(topBuster.damageDealt)} ghost HP burned`,
      });
    }
  }

  // 2. Medic (most revives, tiebroken by revive light shone)
  if (seekers.length > 0) {
    const topMedic = [...seekers].sort(
      (a, b) =>
        b.revives - a.revives || b.reviveSecondsGiven - a.reviveSecondsGiven
    )[0];
    if (
      topMedic &&
      (topMedic.revives > 0 || topMedic.reviveSecondsGiven >= 0.5)
    ) {
      const stat =
        topMedic.revives > 0
          ? `${topMedic.revives} ${topMedic.revives === 1 ? "revive" : "revives"}`
          : `${topMedic.reviveSecondsGiven.toFixed(1)}s healing light`;
      awards.push({
        label: "Medic",
        player: nameOf(topMedic.playerId),
        color: topMedic.color,
        stat,
      });
    }
  }

  // 3. Furthest Traveler (across all players: seekers + ghost)
  const allTravelers = [
    ...seekers.map((seeker) => ({
      playerId: seeker.playerId,
      color: seeker.color,
      distance: seeker.distanceTraveled,
    })),
    ...(ghost
      ? [
          {
            playerId: ghost.playerId,
            color: "#a855f7",
            distance: ghost.distanceTraveled,
          },
        ]
      : []),
  ];
  const topTraveler = allTravelers.sort((a, b) => b.distance - a.distance)[0];
  if (topTraveler && topTraveler.distance > 0) {
    awards.push({
      label: "Furthest Traveler",
      player: nameOf(topTraveler.playerId),
      color: topTraveler.color,
      stat: `${Math.max(1, Math.round(topTraveler.distance / 16))} steps`,
    });
  }

  awardsGrid.innerHTML = awards
    .map(
      (award) => `
      <div class="award-card" style="border-color: ${award.color};">
        <div class="award-label">${award.label}</div>
        <div class="award-player" style="color: ${award.color};">${award.player}</div>
        <div class="award-stat">${award.stat}</div>
      </div>`
    )
    .join("");
}

/** @param {MatchWinner} matchWinner */
function endMatch(matchWinner) {
  phase = "ended";
  winner = matchWinner;
  consoleClient.setQueuePolicy("open");
  audio.stopAllLoops();
  audio.playWin(matchWinner);
  if (matchWinner === "seekers") {
    winnerTitle.textContent = "Seekers Win!";
  } else if (matchWinner === "ghost") {
    winnerTitle.textContent = "Ghost Wins!";
  } else {
    winnerTitle.textContent = "Time Up — Draw!";
  }
  renderAwards();
  endOverlay.classList.remove("hidden");
  statusText.textContent = winnerTitle.textContent;
  broadcastStateToControllers();
}

startButton.addEventListener("click", startMatch);
restartButton.addEventListener("click", returnToLobby);

/**
 * @param {Point} entity
 * @param {number} deltaX
 * @param {number} deltaY
 */
function moveWithWalls(entity, deltaX, deltaY) {
  const radius = CONFIG.collisionRadius ?? CONFIG.playerRadius;
  entity.x += deltaX;
  entity.y += deltaY;

  // Smooth circle-vs-AABB & circle-vs-circle push-out so players glide around corners
  const currentMap = getCurrentMap();
  const walls = currentMap.walls;
  const circles = currentMap.circles ?? [];
  for (let pass = 0; pass < 4; pass++) {
    for (const wall of walls) {
      const closestX = Math.max(
        wall.x,
        Math.min(entity.x, wall.x + wall.width)
      );
      const closestY = Math.max(
        wall.y,
        Math.min(entity.y, wall.y + wall.height)
      );
      const dx = entity.x - closestX;
      const dy = entity.y - closestY;
      const distSq = dx * dx + dy * dy;

      if (distSq < radius * radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = radius - dist;
          entity.x += (dx / dist) * push;
          entity.y += (dy / dist) * push;
        } else {
          // Center is inside wall: push out along nearest edge
          const overlapLeft = entity.x - wall.x;
          const overlapRight = wall.x + wall.width - entity.x;
          const overlapTop = entity.y - wall.y;
          const overlapBottom = wall.y + wall.height - entity.y;
          const minOverlap = Math.min(
            overlapLeft,
            overlapRight,
            overlapTop,
            overlapBottom
          );
          if (minOverlap === overlapLeft) entity.x = wall.x - radius;
          else if (minOverlap === overlapRight)
            entity.x = wall.x + wall.width + radius;
          else if (minOverlap === overlapTop) entity.y = wall.y - radius;
          else entity.y = wall.y + wall.height + radius;
        }
      }
    }

    for (const circle of circles) {
      const dx = entity.x - circle.x;
      const dy = entity.y - circle.y;
      const minDist = radius + circle.radius;
      const distSq = dx * dx + dy * dy;
      if (distSq < minDist * minDist) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.0001) {
          const push = minDist - dist;
          entity.x += (dx / dist) * push;
          entity.y += (dy / dist) * push;
        } else {
          entity.x += minDist;
        }
      }
    }
  }
}

/**
 * @param {number} cx
 * @param {number} cy
 * @param {number} radius
 * @param {Wall} rect
 * @returns {boolean}
 */
function circleIntersectsRect(cx, cy, radius, rect) {
  const closestX = Math.max(rect.x, Math.min(cx, rect.x + rect.width));
  const closestY = Math.max(rect.y, Math.min(cy, rect.y + rect.height));
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy < radius * radius;
}

/**
 * @param {SeekerState} seeker
 * @param {number} targetX
 * @param {number} targetY
 * @returns {boolean}
 */
function isTargetInFlashlight(seeker, targetX, targetY) {
  if (!seeker.flashlightOn || seeker.downed) return false;
  const dx = targetX - seeker.x;
  const dy = targetY - seeker.y;
  const distance = Math.hypot(dx, dy);
  if (distance > CONFIG.flashlightRange + CONFIG.playerRadius) return false;

  const angleToTarget = Math.atan2(dy, dx);
  let angleDiff = angleToTarget - seeker.angle;
  while (angleDiff > Math.PI) angleDiff -= Math.PI * 2;
  while (angleDiff < -Math.PI) angleDiff += Math.PI * 2;

  const angularPadding = Math.asin(
    Math.min(1, CONFIG.playerRadius / Math.max(1, distance))
  );
  if (Math.abs(angleDiff) > CONFIG.flashlightHalfAngleRad + angularPadding) {
    return false;
  }

  // Verify line of sight (not blocked by a wall)
  const ray = castRay(
    seeker.x,
    seeker.y,
    angleToTarget,
    distance,
    getCurrentMap()
  );
  return ray.distance >= distance - CONFIG.playerRadius;
}

/** @param {number} deltaSeconds */
function update(deltaSeconds) {
  if (phase === "countdown") {
    countdownTimer = Math.max(0, countdownTimer - deltaSeconds);
    if (countdownTimer <= 0) {
      phase = "playing";
      countdownOverlay.style.display = "none";
      statusText.textContent = "Hunt in progress";
      audio.playMatchStart();
      audio.setAmbient(true);
    } else {
      const currentTick = Math.ceil(countdownTimer);
      countdownOverlay.textContent = String(currentTick);
      if (currentTick !== lastCountdownBeep) {
        lastCountdownBeep = currentTick;
        audio.playCountdown(currentTick);
      }
    }
    return;
  }

  if (phase !== "playing" || !ghost) return;

  // Timer
  timeRemaining = Math.max(0, timeRemaining - deltaSeconds);
  if (timeRemaining <= 0) {
    endMatch("draw");
    return;
  }

  // Periodic lightning flash
  lightningCooldown -= deltaSeconds;
  if (lightningCooldown <= 0) {
    lightningTimer = CONFIG.lightningDurationSeconds;
    lightningCooldown = CONFIG.lightningIntervalSeconds;
  }
  if (lightningTimer > 0) {
    lightningTimer = Math.max(0, lightningTimer - deltaSeconds);
  }

  // Update Seekers
  for (const seeker of seekers) {
    if (seeker.invulnerableTimer > 0) {
      seeker.invulnerableTimer = Math.max(
        0,
        seeker.invulnerableTimer - deltaSeconds
      );
    }

    if (seeker.downed) {
      seeker.flashlightOn = false;
      continue;
    }

    const stick = consoleClient.getStick(seeker.playerId, "left");
    const aimStick = consoleClient.getStick(seeker.playerId, "right");
    const aimMagnitude = Math.hypot(aimStick.x, aimStick.y);
    const aimTugged = aimMagnitude > 0.35;
    const buttonHeld =
      consoleClient.isButtonDown(seeker.playerId, "a") || aimTugged;

    const magnitude = Math.hypot(stick.x, stick.y);
    if (magnitude > 0.12) {
      const clamped = Math.min(1, magnitude);
      const normX = stick.x / magnitude;
      const normY = stick.y / magnitude;
      // Face walking direction unless actively tugging the right stick to aim
      if (!aimTugged) {
        seeker.angle = Math.atan2(normY, normX);
      }
      const prevX = seeker.x;
      const prevY = seeker.y;
      moveWithWalls(
        seeker,
        normX * clamped * CONFIG.seekerSpeed * deltaSeconds,
        normY * clamped * CONFIG.seekerSpeed * deltaSeconds
      );
      seeker.distanceTraveled += Math.hypot(seeker.x - prevX, seeker.y - prevY);
    }

    if (aimTugged) {
      seeker.angle = Math.atan2(aimStick.y, aimStick.x);
    }

    if (buttonHeld && !seeker.flashlightOn && seeker.battery > 0.05) {
      seeker.flashlightOn = true;
      seeker.minOnTimer = CONFIG.flashlightMinOnSeconds;
      audio.playFlashlight(true);
    }

    if (seeker.rechargeLockout > 0) {
      seeker.rechargeLockout = Math.max(
        0,
        seeker.rechargeLockout - deltaSeconds
      );
    }

    if (seeker.flashlightOn) {
      seeker.minOnTimer = Math.max(0, seeker.minOnTimer - deltaSeconds);
      seeker.battery = Math.max(0, seeker.battery - deltaSeconds);
      if (seeker.battery <= 0 || (!buttonHeld && seeker.minOnTimer <= 0)) {
        seeker.flashlightOn = false;
        audio.playFlashlight(false);
      }
    } else if (seeker.rechargeLockout <= 0) {
      seeker.battery = Math.min(
        CONFIG.flashlightMaxSeconds,
        seeker.battery + deltaSeconds * CONFIG.flashlightRechargeRate
      );
    }
  }

  // Update Ghost movement (ghost cannot move while charging)
  const ghostCharging = consoleClient.isButtonDown(ghost.playerId, "a");
  const ghostStick = consoleClient.getStick(ghost.playerId, "left");
  const ghostMag = Math.hypot(ghostStick.x, ghostStick.y);
  if (!ghostCharging && ghostMag > 0.12) {
    const clamped = Math.min(1, ghostMag);
    const speed = ghost.beingBurned
      ? CONFIG.ghostSpeed * CONFIG.ghostHurtSpeedMultiplier
      : ghost.escapeBoostTimer > 0
        ? CONFIG.ghostSpeed * CONFIG.ghostEscapeSpeedMultiplier
        : CONFIG.ghostSpeed;
    const prevX = ghost.x;
    const prevY = ghost.y;
    moveWithWalls(
      ghost,
      (ghostStick.x / ghostMag) * clamped * speed * deltaSeconds,
      (ghostStick.y / ghostMag) * clamped * speed * deltaSeconds
    );
    ghost.distanceTraveled += Math.hypot(ghost.x - prevX, ghost.y - prevY);
  }

  // Check if Ghost is being burned by any flashlight (after both sides move)
  let burners = 0;
  for (const seeker of seekers) {
    if (isTargetInFlashlight(seeker, ghost.x, ghost.y)) {
      burners++;
      seeker.damageDealt += CONFIG.ghostDamagePerSecond * deltaSeconds;
    }
  }
  const wasBeingBurned = ghost.beingBurned;
  ghost.beingBurned = burners > 0;
  audio.setBurning(ghost.beingBurned);
  if (burners > 0) {
    ghost.escapeBoostTimer = 0;
    ghost.hp = Math.max(
      0,
      ghost.hp - burners * CONFIG.ghostDamagePerSecond * deltaSeconds
    );
    if (ghost.hp <= 0) {
      endMatch("seekers");
      return;
    }
  } else if (wasBeingBurned) {
    ghost.escapeBoostTimer = CONFIG.ghostEscapeBoostSeconds;
  } else if (ghost.escapeBoostTimer > 0) {
    ghost.escapeBoostTimer = Math.max(0, ghost.escapeBoostTimer - deltaSeconds);
  }

  // Ghost touch attack (disabled while being burned OR while yellow/escaping)
  if (ghost.touchRevealTimer > 0) {
    ghost.touchRevealTimer = Math.max(0, ghost.touchRevealTimer - deltaSeconds);
  }
  if (!ghost.beingBurned && ghost.escapeBoostTimer <= 0) {
    for (const seeker of seekers) {
      if (seeker.downed || seeker.invulnerableTimer > 0) continue;
      const distance = Math.hypot(seeker.x - ghost.x, seeker.y - ghost.y);
      if (distance < CONFIG.playerRadius * 2) {
        seeker.downed = true;
        seeker.flashlightOn = false;
        seeker.reviveProgress = 0;
        ghost.touchRevealTimer = CONFIG.ghostTouchRevealSeconds;
        audio.playCaught();
      }
    }
  }

  // Ghost charge-up attack:
  // Hold button for 7.5s to fully charge (visible to everyone).
  // Release when fully charged to spawn escape zones around every active seeker.
  // Seekers have 3.5s to leave the zone or lose all their flashlight battery.
  if (ghostCharging) {
    ghost.chargeTime = Math.min(
      CONFIG.ghostChargeSeconds,
      ghost.chargeTime + deltaSeconds
    );
    ghost.chargeReady = ghost.chargeTime >= CONFIG.ghostChargeSeconds;
  } else {
    if (ghost.chargeReady) {
      dangerZones = seekers.map((seeker) => ({
        x: seeker.x,
        y: seeker.y,
        stage: "warning",
        timeRemaining: CONFIG.dangerZoneEscapeSeconds,
        progress: 0,
      }));
      audio.playZoneSpawn();
    } else if (ghost.chargeTime > 0.15) {
      audio.playChargeCancel();
    }
    ghost.chargeTime = 0;
    ghost.chargeReady = false;
  }
  audio.setCharging(
    ghost.chargeTime / CONFIG.ghostChargeSeconds,
    ghost.chargeReady
  );

  // Update danger zones:
  // 1) warning (3.5s): ring expands to edge
  // 2) active (2s): hazardous — drains battery & locks recharge for 3s
  // 3) clearing (0.35s): harmless shockwave fade showing area is safe
  if (dangerZones.length > 0) {
    /** @type {DangerZone[]} */
    const remainingZones = [];
    let zoneActivatedThisFrame = false;
    let drainedThisFrame = false;
    for (const zone of dangerZones) {
      zone.timeRemaining -= deltaSeconds;

      if (zone.stage === "warning") {
        zone.progress = Math.min(
          1,
          1 - zone.timeRemaining / CONFIG.dangerZoneEscapeSeconds
        );
        if (zone.timeRemaining <= 0) {
          zone.stage = "active";
          zone.timeRemaining = CONFIG.dangerZoneActiveSeconds;
          zone.progress = 0;
          zoneActivatedThisFrame = true;
        }
        remainingZones.push(zone);
      } else if (zone.stage === "active") {
        zone.progress = Math.min(
          1,
          1 - zone.timeRemaining / CONFIG.dangerZoneActiveSeconds
        );
        for (const seeker of seekers) {
          if (
            Math.hypot(seeker.x - zone.x, seeker.y - zone.y) <=
            CONFIG.dangerZoneRadius
          ) {
            if (seeker.battery > 0.05) drainedThisFrame = true;
            seeker.battery = 0;
            seeker.flashlightOn = false;
            seeker.minOnTimer = 0;
            seeker.rechargeLockout = CONFIG.flashlightDrainLockoutSeconds;
          }
        }
        if (zone.timeRemaining <= 0) {
          zone.stage = "clearing";
          zone.timeRemaining = CONFIG.dangerZoneClearSeconds;
          zone.progress = 0;
        }
        remainingZones.push(zone);
      } else if (zone.stage === "clearing") {
        zone.progress = Math.min(
          1,
          1 - zone.timeRemaining / CONFIG.dangerZoneClearSeconds
        );
        if (zone.timeRemaining > 0) {
          remainingZones.push(zone);
        }
      }
    }
    if (zoneActivatedThisFrame) audio.playZoneActivate();
    if (drainedThisFrame) audio.playBatteryDrain();
    dangerZones = remainingZones;
  }

  // Ghost visibility on Console
  ghost.visible =
    ghost.beingBurned ||
    ghost.escapeBoostTimer > 0 ||
    ghost.touchRevealTimer > 0 ||
    ghost.chargeTime > 0 ||
    lightningTimer > 0;

  // Reviving downed teammates with flashlights
  for (const downedSeeker of seekers) {
    if (!downedSeeker.downed) continue;
    /** @type {SeekerState[]} */
    const activeRevivers = [];
    for (const other of seekers) {
      if (other.playerId === downedSeeker.playerId) continue;
      if (isTargetInFlashlight(other, downedSeeker.x, downedSeeker.y)) {
        activeRevivers.push(other);
        other.reviveSecondsGiven += deltaSeconds;
      }
    }
    if (activeRevivers.length > 0) {
      downedSeeker.reviveProgress +=
        (activeRevivers.length * deltaSeconds) / CONFIG.reviveSeconds;
      if (downedSeeker.reviveProgress >= 1) {
        downedSeeker.downed = false;
        downedSeeker.reviveProgress = 0;
        downedSeeker.invulnerableTimer = CONFIG.reviveInvulnerabilitySeconds;
        audio.playRevive();
        for (const reviver of activeRevivers) {
          reviver.revives++;
          reviver.invulnerableTimer = Math.max(
            reviver.invulnerableTimer,
            CONFIG.reviveInvulnerabilitySeconds
          );
        }
      }
    } else if (downedSeeker.reviveProgress > 0) {
      downedSeeker.reviveProgress = Math.max(
        0,
        downedSeeker.reviveProgress -
        (deltaSeconds * CONFIG.reviveDecayRate) / CONFIG.reviveSeconds
      );
    }
  }

  // Check if all seekers are downed
  if (seekers.length > 0 && seekers.every((seeker) => seeker.downed)) {
    endMatch("ghost");
  }
}

/**
 * @param {boolean} includeHiddenGhost
 * @returns {RenderState}
 */
function buildRenderState(includeHiddenGhost) {
  return {
    seekers,
    dangerZones,
    lightningAlpha: lightningTimer / CONFIG.lightningDurationSeconds,
    ghost:
      ghost && (includeHiddenGhost || ghost.visible)
        ? {
          x: ghost.x,
          y: ghost.y,
          visible: ghost.visible,
          beingBurned: ghost.beingBurned || ghost.escapeBoostTimer > 0,
          chargeProgress: ghost.chargeTime / CONFIG.ghostChargeSeconds,
          chargeReady: ghost.chargeReady,
        }
        : null,
  };
}

function broadcastStateToControllers() {
  if (!ghost) return;

  // Send full map (with ghost) to the Ghost's phone
  consoleClient.send(ghost.playerId, {
    role: "ghost",
    mapId: selectedMapId,
    phase,
    countdown: phase === "countdown" ? Math.ceil(countdownTimer) : 0,
    winner,
    status:
      phase === "ended"
        ? winner === "ghost"
          ? "won"
          : winner === "draw"
            ? "draw"
            : "lost"
        : "playing",
    proximity: 0,
    meterRatio: ghost.hp / CONFIG.ghostMaxHp,
    state: buildRenderState(true),
  });

  // Send map (without hidden ghost) + proximity glow to each Seeker's phone
  const seekerState = buildRenderState(false);
  for (const seeker of seekers) {
    const distance = Math.hypot(seeker.x - ghost.x, seeker.y - ghost.y);
    const proximity = seeker.downed
      ? 0
      : Math.max(0, 1 - distance / CONFIG.proximityMaxDistance);

    /** @type {PlayerStatus} */
    let status = seeker.downed ? "downed" : "playing";
    if (phase === "ended") {
      status =
        winner === "seekers" ? "won" : winner === "draw" ? "draw" : "lost";
    }

    consoleClient.send(seeker.playerId, {
      role: "seeker",
      mapId: selectedMapId,
      phase,
      countdown: phase === "countdown" ? Math.ceil(countdownTimer) : 0,
      winner,
      status,
      proximity,
      meterRatio: seeker.battery / CONFIG.flashlightMaxSeconds,
      color: seeker.color,
      state: seekerState,
    });
  }
}

let lastTimestamp = performance.now();
let syncAccumulator = 0;

/** @param {number} timestamp */
function loop(timestamp) {
  const deltaSeconds = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  update(deltaSeconds);

  // Update HUD
  const minutes = Math.floor(timeRemaining / 60);
  const seconds = Math.floor(timeRemaining % 60);
  timerElement.textContent = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;

  if (phase === "playing" && seekers.length > 0) {
    hudPlayersElement.innerHTML = seekers
      .map((seeker) => {
        const name = consoleClient.getPlayerName(seeker.playerId) || seeker.playerId;
        const border = seeker.downed ? "#ef4444" : seeker.color;
        const opacity = seeker.downed ? "0.45" : "1";
        const decoration = seeker.downed ? "line-through" : "none";
        return `<span class="pill" style="border: 2px solid ${border}; opacity: ${opacity}; text-decoration: ${decoration}; padding: 3px 10px; font-size: 0.85rem;">${name}</span>`;
      })
      .join("");
  } else {
    hudPlayersElement.innerHTML = "";
  }

  // Render Console canvas
  drawArena(context, buildRenderState(false), {
    showGhostAlways: false,
    level: getCurrentMap(),
  });

  // Sync controllers at ~20Hz
  syncAccumulator += deltaSeconds;
  if ((phase === "playing" || phase === "countdown") && syncAccumulator >= 0.05) {
    syncAccumulator = 0;
    broadcastStateToControllers();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
