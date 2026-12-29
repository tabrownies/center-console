import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  CONFIG,
  MAPS,
  PLAYER_COLORS,
  getInitialIceState,
  getNextIceState,
  getOuterRadiusAtAngle,
  getSpawnTransform,
  isPointOnIce,
  penguinsPerPlayer,
} from "./config.js";
import { drawArena, drawMapPreview } from "./render.js";
import { createPenguinAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ArenaEffect} ArenaEffect
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").IceChunk} IceChunk
 * @typedef {import("../types.js").MapId} MapId
 * @typedef {import("../types.js").MapSelection} MapSelection
 * @typedef {import("../types.js").Penguin} Penguin
 * @typedef {import("../types.js").PublicArenaState} PublicArenaState
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createPenguinAudio(consoleClient.audio);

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

const canvas = /** @type {HTMLCanvasElement} */ (requireElement("arena"));
const context = requireRenderingContext(canvas);
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const lobbyOverlay = requireElement("lobby-overlay");
const introOverlay = requireElement("intro-overlay");
const endOverlay = requireElement("end-overlay");
const lobbyPlayersElement = requireElement("lobby-players");
const hudPlayersElement = requireElement("hud-players");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const introStartButton = /** @type {HTMLButtonElement} */ (requireElement("intro-start-button"));
const rematchButton = /** @type {HTMLButtonElement} */ (requireElement("rematch-button"));
const backLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("back-lobby-button"));
const launchNowButton = /** @type {HTMLButtonElement} */ (requireElement("launch-now-button"));
const turnBadge = requireElement("turn-badge");
const timerBadge = requireElement("timer-badge");
const launchCountdownElement = requireElement("launch-countdown");
const phaseText = requireElement("phase-text");
const winnerTitle = requireElement("winner-title");
const winnerSubtitle = requireElement("winner-subtitle");
const randomMapButton = /** @type {HTMLButtonElement} */ (requireElement("random-map-button"));
const mapGridElement = requireElement("map-grid");
const mapPickerHintElement = requireElement("map-picker-hint");

qrImage.src = consoleClient.qrCodeUrl;

// Player registry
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
    color = PLAYER_COLORS[nextColorIdx % PLAYER_COLORS.length];
    nextColorIdx += 1;
    playerColors.set(playerId, color);
  }
  return color;
}

function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter((playerId) => Boolean(consoleClient.getPlayerName(playerId)));
}

// Match state
/** @type {GamePhase} */
let phase = "lobby"; // "lobby" | "intro" | "aiming" | "countdown" | "launching" | "breaking" | "ended"
/** @type {string[]} */
let activePlayerIds = [];
let turnNumber = 0;
/** @type {MapSelection} */
let selectedMapId = "random"; // "random" | "classic" | "donut" | "star"
/** @type {MapId} */
let activeMapId = "classic";
/** @type {MapId | null} */
let lastPlayedMapId = null;
let iceRadius = CONFIG.initialIceRadius;
let nextIceRadius = CONFIG.initialIceRadius;
let innerHoleRadius = 0;
let nextInnerHoleRadius = 0;

/** @type {import("../types.js").LobbyMapSummary[]} */
const LOBBY_MAPS = MAPS.map((mapDefinition) => ({
  id: mapDefinition.id,
  name: mapDefinition.name,
}));

/** @param {MapSelection} mapId */
function selectLobbyMap(mapId) {
  const isValidMap =
    mapId === "random" ||
    MAPS.some((mapDefinition) => mapDefinition.id === mapId);
  if (!isValidMap) return;
  selectedMapId = mapId;
  renderMapPicker();
  if (phase === "lobby") {
    updateLobbyUI();
  }
}

function renderMapPicker() {
  randomMapButton.classList.toggle("active", selectedMapId === "random");
  mapGridElement.innerHTML = "";
  for (const mapDefinition of MAPS) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `map-card${selectedMapId === mapDefinition.id ? " active" : ""}`;

    const previewCanvas = document.createElement("canvas");
    previewCanvas.width = 180;
    previewCanvas.height = 180;
    drawMapPreview(previewCanvas, mapDefinition.id);

    const nameLabel = document.createElement("span");
    nameLabel.className = "map-card-name";
    nameLabel.textContent = mapDefinition.name;

    const subLabel = document.createElement("span");
    subLabel.className = "map-card-sub";
    subLabel.textContent = mapDefinition.subtitle;

    card.appendChild(previewCanvas);
    card.appendChild(nameLabel);
    card.appendChild(subLabel);
    card.addEventListener("click", () => {
      selectLobbyMap(mapDefinition.id);
    });
    mapGridElement.appendChild(card);
  }

  if (selectedMapId === "random") {
    mapPickerHintElement.textContent =
      "Picks a random iceberg map (Classic, Donut, or 8-Point Star) each round.";
  } else {
    const picked = MAPS.find((map) => map.id === selectedMapId);
    mapPickerHintElement.textContent = `Locked to ${picked ? picked.name : "selected map"} — ${picked ? picked.subtitle : ""}`;
  }
}

randomMapButton.addEventListener("click", () => {
  selectLobbyMap("random");
});

renderMapPicker();
/** @type {Penguin[]} */
let penguins = [];
/** @type {ArenaEffect[]} */
let splashes = [];
/** @type {ArenaEffect[]} */
let bonks = [];
/** @type {ArenaEffect[]} */
let snowPuffs = [];
/** @type {IceChunk[]} */
let iceChunks = [];
let shakeTime = 0;
let puffAccumulator = 0;
/** @type {Set<string>} */
let lockedPlayers = new Set();
let aimTimer = 0;
let countdownTimer = 0;
let lastCountdownNum = -1;
let arrowFlashTimer = 0;
let launchElapsed = 0;
let breakTimer = 0;
/** @type {string | null} */
let winnerPlayerId = null;

function getAlivePlayerIds() {
  /** @type {Set<string>} */
  const aliveSet = new Set();
  for (const penguin of penguins) {
    if (penguin.alive) aliveSet.add(penguin.playerId);
  }
  return activePlayerIds.filter((id) => aliveSet.has(id));
}

function updateLobbyUI() {
  const readyIds = getReadyPlayerIds();
  lobbyPlayersElement.innerHTML = readyIds
    .map((playerId) => {
      const name = escapeHtml(consoleClient.getPlayerName(playerId));
      const color = getPlayerColor(playerId);
      return `<span class="pill" style="border-color: ${color};">${name}</span>`;
    })
    .join("");

  startButton.disabled = readyIds.length < 2;
  if (phase === "lobby") {
    turnBadge.textContent = `Lobby (${readyIds.length} ready)`;
    const lobbyPlayers = readyIds.map((playerId) => ({
      name: consoleClient.getPlayerName(playerId) ?? "",
      color: getPlayerColor(playerId),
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

function updateHudPlayers() {
  if (phase === "lobby" || phase === "intro") {
    hudPlayersElement.innerHTML = "";
    return;
  }

  hudPlayersElement.innerHTML = activePlayerIds
    .map((playerId) => {
      const name = escapeHtml(consoleClient.getPlayerName(playerId) || playerId);
      const color = getPlayerColor(playerId);
      const aliveCount = penguins.filter(
        (p) => p.playerId === playerId && p.alive
      ).length;
      const isOut = aliveCount === 0;
      const isLocked = phase === "aiming" && lockedPlayers.has(playerId);
      const countLabel = aliveCount > 1 ? ` ×${aliveCount}` : "";
      return `<span class="pill ${isOut ? "out" : ""} ${isLocked ? "locked" : ""}" style="border-color: ${color};">${isLocked ? "✓ " : ""}${name}${countLabel}</span>`;
    })
    .join("");
}

/**
 * @param {boolean} [includeArrows]
 * @param {boolean} [includeSnowPuffs]
 * @returns {PublicArenaState}
 */
function buildPublicArenaState(includeArrows = false, includeSnowPuffs = true) {
  return {
    mapId: activeMapId,
    iceRadius,
    nextIceRadius,
    innerHoleRadius,
    nextInnerHoleRadius,
    splashes,
    bonks,
    snowPuffs: includeSnowPuffs ? snowPuffs : [],
    iceChunks,
    penguins: penguins.map((p) => ({
      id: p.id,
      playerId: p.playerId,
      color: p.color,
      x: Math.round(p.x * 10) / 10,
      y: Math.round(p.y * 10) / 10,
      angle: Math.round(p.angle * 100) / 100,
      alive: p.alive,
      fallProgress: Math.round(p.fallProgress * 100) / 100,
      aim: includeArrows ? p.aim : null,
    })),
  };
}

/** @param {string} playerId */
function sendPlayerState(playerId) {
  if (phase === "lobby") {
    if (consoleClient.getPlayerName(playerId)) {
      updateLobbyUI();
    }
    return;
  }

  if (!activePlayerIds.includes(playerId)) {
    consoleClient.send(playerId, { type: "waiting_next_game" });
    return;
  }

  const name = consoleClient.getPlayerName(playerId) || playerId;
  const color = getPlayerColor(playerId);

  if (phase === "intro") {
    consoleClient.send(playerId, { type: "intro", name, color });
    return;
  }

  const aliveCount = penguins.filter(
    (p) => p.playerId === playerId && p.alive
  ).length;

  consoleClient.send(playerId, {
    type: "game_state",
    phase,
    turnNumber,
    playerId,
    name,
    color,
    aliveCount,
    locked: lockedPlayers.has(playerId),
    winnerName: winnerPlayerId
      ? consoleClient.getPlayerName(winnerPlayerId) || winnerPlayerId
      : null,
    isWinner: winnerPlayerId === playerId,
    arena: buildPublicArenaState(false, false),
  });
}

function broadcastState() {
  for (const playerId of activePlayerIds) {
    sendPlayerState(playerId);
  }
}

// ======================== MATCH FLOW ========================

function openIntro() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;

  activePlayerIds = readyIds.slice(0, 8);
  phase = "intro";
  consoleClient.setQueuePolicy("locked");
  lobbyOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  introOverlay.classList.remove("hidden");
  turnBadge.textContent = "How to Play";
  timerBadge.classList.add("hidden");

  for (const playerId of consoleClient.getPlayers()) {
    if (!activePlayerIds.includes(playerId)) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }
  updateHudPlayers();
  broadcastState();
}

function startRound() {
  if (activePlayerIds.length < 2) return;
  consoleClient.setQueuePolicy("locked");

  if (selectedMapId === "random") {
    const candidates = MAPS.filter((map) => map.id !== lastPlayedMapId);
    const pool = candidates.length > 0 ? candidates : MAPS;
    activeMapId = pool[Math.floor(Math.random() * pool.length)].id;
  } else {
    activeMapId = selectedMapId;
  }
  lastPlayedMapId = activeMapId;

  const perPlayer = penguinsPerPlayer(activePlayerIds.length);
  const initialIce = getInitialIceState(activeMapId);
  iceRadius = initialIce.iceRadius;
  innerHoleRadius = initialIce.innerHoleRadius;
  const nextIce = getNextIceState(activeMapId, iceRadius, innerHoleRadius);
  nextIceRadius = nextIce.nextIceRadius;
  nextInnerHoleRadius = nextIce.nextInnerHoleRadius;

  turnNumber = 0;
  splashes = [];
  bonks = [];
  snowPuffs = [];
  iceChunks = [];
  shakeTime = 0;
  winnerPlayerId = null;

  // Interleave spawns around the ice shape so 2-penguin players start across from each other
  /** @type {Array<{ playerId: string, slot: number }>} */
  const spawnSlots = [];
  for (let slot = 0; slot < perPlayer; slot++) {
    for (const playerId of activePlayerIds) {
      spawnSlots.push({ playerId, slot });
    }
  }

  penguins = spawnSlots.map(({ playerId, slot }, index) => {
    const spawn = getSpawnTransform(
      activeMapId,
      index,
      spawnSlots.length,
      iceRadius,
      innerHoleRadius
    );
    return {
      id: `${playerId}_${slot}`,
      playerId,
      color: getPlayerColor(playerId),
      x: spawn.x,
      y: spawn.y,
      vx: 0,
      vy: 0,
      angle: spawn.angle,
      alive: true,
      fallProgress: 0,
      aim: { dx: 0, dy: 0, power: 0 },
    };
  });

  lobbyOverlay.classList.add("hidden");
  introOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");

  audio.unlock();
  audio.startMusic();
  startAimTurn();
}

function startAimTurn() {
  turnNumber++;
  phase = "aiming";
  aimTimer = CONFIG.aimSeconds;
  lockedPlayers = new Set();

  for (const penguin of penguins) {
    penguin.vx = 0;
    penguin.vy = 0;
    penguin.aim = { dx: 0, dy: 0, power: 0 };
  }

  const activeMap = MAPS.find((map) => map.id === activeMapId);
  turnBadge.textContent = `Turn ${turnNumber} · ${activeMap ? activeMap.name : ""}`;
  timerBadge.classList.remove("hidden");
  launchNowButton.style.display = "inline-block";
  updateAimStatusText();
  updateHudPlayers();
  broadcastState();
}

function updateAimStatusText() {
  const alivePlayers = getAlivePlayerIds();
  const lockedCount = alivePlayers.filter((id) => lockedPlayers.has(id)).length;
  phaseText.textContent = `Secretly aiming on phones · ${lockedCount} / ${alivePlayers.length} locked in`;
}

function startLaunchCountdown() {
  if (phase !== "aiming") return;
  phase = "countdown";
  countdownTimer = CONFIG.launchCountdownSeconds;
  lastCountdownNum = Math.ceil(countdownTimer);
  timerBadge.classList.add("hidden");
  launchNowButton.style.display = "none";
  phaseText.textContent = "Eyes on the TV — launching!";
  launchCountdownElement.textContent = String(lastCountdownNum);
  launchCountdownElement.style.display = "flex";
  audio.playCountdown(false);
  updateHudPlayers();
  broadcastState();
}

function startLaunch() {
  if (phase !== "countdown") return;
  launchCountdownElement.style.display = "none";
  phase = "launching";
  arrowFlashTimer = CONFIG.arrowFlashSeconds;
  launchElapsed = 0;
  phaseText.textContent = "LAUNCH!";
  audio.playCountdown(true);
  audio.playLaunchWhoosh();

  for (const penguin of penguins) {
    if (!penguin.alive) continue;
    const { dx, dy, power } = penguin.aim;
    if (power > CONFIG.minLaunchPower) {
      const mag = Math.hypot(dx, dy) || 1;
      const speed = power * CONFIG.maxLaunchSpeed;
      penguin.vx = (dx / mag) * speed;
      penguin.vy = (dy / mag) * speed;
      penguin.angle = Math.atan2(dy, dx);
    }
  }

  updateHudPlayers();
  broadcastState();
}

function startIceBreak() {
  phase = "breaking";
  breakTimer = CONFIG.breakPauseSeconds;
  const isShrinking =
    nextIceRadius < iceRadius - 0.5 ||
    nextInnerHoleRadius > innerHoleRadius + 0.5;
  phaseText.textContent = isShrinking ? "The ice is cracking!" : "Settling...";
  broadcastState();
}

function finishIceBreak() {
  const center = CONFIG.arenaSize / 2;
  const oldRadius = iceRadius;
  const oldInnerRadius = innerHoleRadius;
  iceRadius = nextIceRadius;
  innerHoleRadius = nextInnerHoleRadius;
  const nextIce = getNextIceState(activeMapId, iceRadius, innerHoleRadius);
  nextIceRadius = nextIce.nextIceRadius;
  nextInnerHoleRadius = nextIce.nextInnerHoleRadius;

  let crackedAny = false;
  // Spawn drifting broken ice chunks around the cracked outer perimeter
  if (iceRadius < oldRadius - 1) {
    crackedAny = true;
    const chunkCount = activeMapId === "star" ? 12 : 10;
    const midRadius = (oldRadius + iceRadius) / 2;
    for (let i = 0; i < chunkCount; i++) {
      const a = (i / chunkCount) * Math.PI * 2 + Math.random() * 0.2;
      const r = getOuterRadiusAtAngle(activeMapId, a, midRadius);
      iceChunks.push({
        x: center + Math.cos(a) * r,
        y: center + Math.sin(a) * r,
        vx: Math.cos(a) * (36 + Math.random() * 28),
        vy: Math.sin(a) * (36 + Math.random() * 28),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 1.8,
        size: 16 + Math.random() * 10,
        progress: 0,
      });
    }
  }

  // Spawn inward chunks when the Frosty Donut hole widens!
  if (innerHoleRadius > oldInnerRadius + 0.5) {
    crackedAny = true;
    const innerChunkCount = 6;
    const midInner = (oldInnerRadius + innerHoleRadius) / 2;
    for (let i = 0; i < innerChunkCount; i++) {
      const a = (i / innerChunkCount) * Math.PI * 2 + Math.random() * 0.25;
      iceChunks.push({
        x: center + Math.cos(a) * midInner,
        y: center + Math.sin(a) * midInner,
        vx: -Math.cos(a) * (20 + Math.random() * 18),
        vy: -Math.sin(a) * (20 + Math.random() * 18),
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 1.8,
        size: 13 + Math.random() * 7,
        progress: 0,
      });
    }
  }

  if (crackedAny) {
    shakeTime = Math.max(shakeTime, 0.16);
    audio.playIceCrack();
  }

  // Any penguin left standing on the broken ice splashes into the ocean!
  for (const penguin of penguins) {
    if (!penguin.alive) continue;
    if (
      !isPointOnIce(
        penguin.x,
        penguin.y,
        activeMapId,
        iceRadius,
        innerHoleRadius
      )
    ) {
      splashPenguin(penguin);
    }
  }

  updateHudPlayers();

  const alivePlayers = getAlivePlayerIds();
  if (alivePlayers.length <= 1) {
    endMatch(alivePlayers[0] ?? null);
  } else {
    startAimTurn();
  }
}

/** @param {Penguin} penguin */
function splashPenguin(penguin) {
  penguin.alive = false;
  penguin.fallProgress = 0;
  penguin.vx *= 0.25;
  penguin.vy *= 0.25;
  splashes.push({ x: penguin.x, y: penguin.y, progress: 0 });
  audio.playSplash();
}

/** @param {string | null} winnerId */
function endMatch(winnerId) {
  phase = "ended";
  consoleClient.setQueuePolicy("open");
  winnerPlayerId = winnerId;
  timerBadge.classList.add("hidden");
  launchNowButton.style.display = "none";
  audio.stopMusic();
  audio.playWin();

  if (winnerId) {
    const name = consoleClient.getPlayerName(winnerId) || winnerId;
    winnerTitle.textContent = `${name} Wins!`;
    winnerTitle.style.color = getPlayerColor(winnerId);
    winnerSubtitle.textContent = `Last penguin standing after ${turnNumber} turn${turnNumber === 1 ? "" : "s"}`;
  } else {
    winnerTitle.textContent = "Everyone Splashed — Draw!";
    winnerTitle.style.color = "#7dd3fc";
    winnerSubtitle.textContent = "Mutual knockout!";
  }

  endOverlay.classList.remove("hidden");
  broadcastState();
}

// ======================== PHYSICS ========================

/**
 * @param {number} deltaSeconds
 * @returns {boolean}
 */
function stepPhysics(deltaSeconds) {
  const center = CONFIG.arenaSize / 2;
  const substeps = 4;
  const subDt = deltaSeconds / substeps;
  const damping = Math.pow(CONFIG.iceFrictionPer60Fps, subDt * 60);
  const minDist = CONFIG.penguinRadius * 2;

  for (let step = 0; step < substeps; step++) {
    // Integrate positions
    for (const penguin of penguins) {
      if (!penguin.alive) continue;
      penguin.x += penguin.vx * subDt;
      penguin.y += penguin.vy * subDt;

      const speed = Math.hypot(penguin.vx, penguin.vy);
      if (speed > 20) {
        penguin.angle = Math.atan2(penguin.vy, penguin.vx);
      }

      penguin.vx *= damping;
      penguin.vy *= damping;

      // Check if penguin slid off the ice edge (or into the center donut hole!)
      if (
        !isPointOnIce(
          penguin.x,
          penguin.y,
          activeMapId,
          iceRadius,
          innerHoleRadius
        )
      ) {
        splashPenguin(penguin);
      }
    }

    // Elastic circle-vs-circle collisions between alive penguins
    for (let i = 0; i < penguins.length; i++) {
      const a = penguins[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < penguins.length; j++) {
        const b = penguins[j];
        if (!b.alive) continue;

        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const distSq = dx * dx + dy * dy;
        if (distSq < minDist * minDist && distSq > 0.0001) {
          const dist = Math.sqrt(distSq);
          const nx = dx / dist;
          const ny = dy / dist;

          // Separate overlap
          const overlap = (minDist - dist) / 2;
          a.x -= nx * overlap;
          a.y -= ny * overlap;
          b.x += nx * overlap;
          b.y += ny * overlap;

          // Elastic impulse along collision normal
          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const velAlongNormal = rvx * nx + rvy * ny;
          if (velAlongNormal < 0) {
            const impulse =
              (-(1 + CONFIG.collisionRestitution) * velAlongNormal) / 2;
            a.vx -= impulse * nx;
            a.vy -= impulse * ny;
            b.vx += impulse * nx;
            b.vy += impulse * ny;

            // Cartoon BONK star + tiny screen shake on solid hits
            if (Math.abs(velAlongNormal) > 90) {
              bonks.push({
                x: (a.x + b.x) / 2,
                y: (a.y + b.y) / 2,
                progress: 0,
              });
              shakeTime = Math.max(shakeTime, 0.14);
              audio.playBonk(Math.min(1.5, Math.abs(velAlongNormal) / 260));
            }
          }
        }
      }
    }
  }

  // Stop very slow penguins cleanly
  let anyMoving = false;
  for (const penguin of penguins) {
    if (!penguin.alive) continue;
    const speed = Math.hypot(penguin.vx, penguin.vy);
    if (speed < CONFIG.stopSpeedThreshold) {
      penguin.vx = 0;
      penguin.vy = 0;
    } else {
      anyMoving = true;
    }
  }

  return anyMoving;
}

// ======================== UI & SDK HANDLERS ========================

function returnToLobby() {
  audio.stopMusic();
  phase = "lobby";
  consoleClient.setQueuePolicy("open");
  activePlayerIds = [];
  penguins = [];
  launchCountdownElement.style.display = "none";
  timerBadge.classList.add("hidden");
  launchNowButton.style.display = "none";
  introOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  lobbyOverlay.classList.remove("hidden");
  updateHudPlayers();
  updateLobbyUI();
}

startButton.addEventListener("click", openIntro);
introStartButton.addEventListener("click", startRound);
rematchButton.addEventListener("click", startRound);
launchNowButton.addEventListener("click", startLaunchCountdown);
backLobbyButton.addEventListener("click", returnToLobby);

consoleClient.onPlayerJoin((playerId) => {
  sendPlayerState(playerId);
  if (phase === "lobby") updateLobbyUI();
});

consoleClient.onPlayerNameChange((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else {
    sendPlayerState(playerId);
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  sendPlayerState(playerId);
});

consoleClient.onPlayerLeave(() => {
  if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onMainControllerMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "host_select_map" && phase === "lobby") {
    selectLobbyMap(message.mapId);
    return;
  }
  if (message.type === "host_start_game") {
    if (phase === "lobby") {
      openIntro();
    } else if (phase === "intro") {
      startRound();
    }
    return;
  }
  if (message.type === "host_launch_now" && phase === "aiming") {
    startLaunchCountdown();
    return;
  }
  if (message.type === "host_play_again" && phase === "ended") {
    startRound();
    return;
  }
  if (message.type === "host_return_lobby" && phase !== "lobby") {
    returnToLobby();
    return;
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!message || typeof message !== "object") return;

  if (
    (message.type === "aim_update" || message.type === "lock_in") &&
    phase === "aiming" &&
    activePlayerIds.includes(playerId)
  ) {
    if (lockedPlayers.has(playerId)) return;

    const aims = message.aims;
    if (aims && typeof aims === "object") {
      for (const penguin of penguins) {
        if (penguin.playerId !== playerId || !penguin.alive) continue;
        const vector = aims[penguin.id];
        if (
          vector &&
          typeof vector.dx === "number" &&
          typeof vector.dy === "number" &&
          typeof vector.power === "number"
        ) {
          penguin.aim = {
            dx: vector.dx,
            dy: vector.dy,
            power: Math.max(0, Math.min(1, vector.power)),
          };
        }
      }
    }

    if (message.type === "lock_in") {
      lockedPlayers.add(playerId);
      audio.playLockIn();
      updateAimStatusText();
      updateHudPlayers();
      sendPlayerState(playerId);

      const alivePlayers = getAlivePlayerIds();
      if (alivePlayers.every((id) => lockedPlayers.has(id))) {
        startLaunchCountdown();
      }
    }
  }
});

// ======================== MAIN LOOP ========================

let lastTimestamp = performance.now();
let syncAccumulator = 0;

/** @param {number} timestamp */
function loop(timestamp) {
  const deltaSeconds = Math.min(0.05, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;
  const timeSeconds = timestamp / 1000;

  // Update splashes, bonk stars, snow puffs, drifting ice chunks & falling penguins
  for (const splash of splashes) splash.progress += deltaSeconds * 1.4;
  splashes = splashes.filter((s) => s.progress < 1);

  for (const bonk of bonks) bonk.progress += deltaSeconds * 2.8;
  bonks = bonks.filter((b) => b.progress < 1);

  for (const puff of snowPuffs) puff.progress += deltaSeconds * 2.1;
  snowPuffs = snowPuffs.filter((p) => p.progress < 1);

  for (const chunk of iceChunks) {
    chunk.x += chunk.vx * deltaSeconds;
    chunk.y += chunk.vy * deltaSeconds;
    chunk.rot += chunk.vrot * deltaSeconds;
    chunk.progress += deltaSeconds * 0.55;
  }
  iceChunks = iceChunks.filter((c) => c.progress < 1);

  shakeTime = Math.max(0, shakeTime - deltaSeconds);

  // Emit subtle snow puffs behind fast-sliding penguins
  if (phase === "launching") {
    puffAccumulator += deltaSeconds;
    if (puffAccumulator >= 0.055) {
      puffAccumulator = 0;
      for (const p of penguins) {
        if (p.alive && Math.hypot(p.vx, p.vy) > 95) {
          snowPuffs.push({
            x: p.x + (Math.random() - 0.5) * 10,
            y: p.y + (Math.random() - 0.5) * 10,
            progress: 0,
          });
        }
      }
    }
  }

  for (const penguin of penguins) {
    if (!penguin.alive && penguin.fallProgress < 1) {
      penguin.fallProgress = Math.min(1, penguin.fallProgress + deltaSeconds * 2.2);
      penguin.x += penguin.vx * deltaSeconds;
      penguin.y += penguin.vy * deltaSeconds;
    }
  }

  if (phase === "aiming") {
    aimTimer = Math.max(0, aimTimer - deltaSeconds);
    timerBadge.textContent = `${Math.ceil(aimTimer)}s`;
    if (aimTimer <= 0) {
      startLaunchCountdown();
    }
  } else if (phase === "countdown") {
    countdownTimer = Math.max(0, countdownTimer - deltaSeconds);
    if (countdownTimer <= 0) {
      startLaunch();
    } else {
      const num = Math.ceil(countdownTimer);
      launchCountdownElement.textContent = String(num);
      if (num !== lastCountdownNum) {
        lastCountdownNum = num;
        audio.playCountdown(false);
      }
    }
  } else if (phase === "launching") {
    arrowFlashTimer = Math.max(0, arrowFlashTimer - deltaSeconds);
    launchElapsed += deltaSeconds;
    const stillMoving = stepPhysics(deltaSeconds);

    syncAccumulator += deltaSeconds;
    if (syncAccumulator >= 0.1) {
      syncAccumulator = 0;
      broadcastState();
    }

    if ((!stillMoving && arrowFlashTimer <= 0) || launchElapsed > 8) {
      startIceBreak();
    }
  } else if (phase === "breaking") {
    breakTimer -= deltaSeconds;
    if (breakTimer <= 0) {
      finishIceBreak();
    }
  }

  const shakeMagnitude = shakeTime > 0 ? shakeTime * 42 : 0;
  const shakeOffset =
    shakeMagnitude > 0
      ? {
          x: (Math.random() - 0.5) * shakeMagnitude,
          y: (Math.random() - 0.5) * shakeMagnitude,
        }
      : { x: 0, y: 0 };

  drawArena(context, buildPublicArenaState(arrowFlashTimer > 0), {
    showAllArrows: arrowFlashTimer > 0,
    time: timeSeconds,
    shakeOffset,
  });

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
