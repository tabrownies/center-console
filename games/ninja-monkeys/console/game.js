import { createConsoleClient } from "/sdk/console.js";
import {
  CONFIG,
  MAPS,
  NINJA_COLORS,
  getSurfaceAtPoint,
  isTargetInVisionCone,
  pointHitsWall,
  resolveCircleVsWalls,
} from "./config.js";
import { drawZenGarden } from "./render.js";
import { createNinjaAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ArenaMap} ArenaMap
 * @typedef {import("../types.js").BambooLeaf} BambooLeaf
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").Monkey} Monkey
 * @typedef {import("../types.js").NinjaColor} NinjaColor
 * @typedef {import("../types.js").PopBurst} PopBurst
 * @typedef {import("../types.js").RenderedMonkey} RenderedMonkey
 * @typedef {import("../types.js").SandFootprint} SandFootprint
 * @typedef {import("../types.js").Shuriken} Shuriken
 * @typedef {import("../types.js").SmokePoof} SmokePoof
 * @typedef {import("../types.js").StealthZonePhase} StealthZonePhase
 * @typedef {import("../types.js").StealthZoneSnapshot} StealthZoneSnapshot
 * @typedef {import("../types.js").WaterRipple} WaterRipple
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createNinjaAudio(consoleClient.audio);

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
function requireCanvasContext(canvasElement) {
  const renderingContext = canvasElement.getContext("2d");
  if (!renderingContext) {
    throw new Error("2D canvas rendering context is unavailable");
  }
  return renderingContext;
}

const canvas = /** @type {HTMLCanvasElement} */ (requireElement("arena"));
const context = requireCanvasContext(canvas);
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const lobbyPlayersElement = requireElement("lobby-players");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const restartButton = /** @type {HTMLButtonElement} */ (requireElement("restart-button"));
const lobbyOverlay = requireElement("lobby-overlay");
const endOverlay = requireElement("end-overlay");
const matchWinnerTitle = requireElement("match-winner-title");
const matchWinnerSub = requireElement("match-winner-sub");
const roundInfoElement = requireElement("round-info");
const hudScoresElement = requireElement("hud-scores");
const bannerOverlay = requireElement("banner-overlay");
const bannerTitle = requireElement("banner-title");
const bannerSub = requireElement("banner-sub");

qrImage.src = consoleClient.qrCodeUrl;

/** @type {Map<string, NinjaColor>} */
const playerColors = new Map();
let nextColorIdx = 0;

/**
 * @param {string} playerId
 * @returns {NinjaColor}
 */
function getPlayerColor(playerId) {
  let color = playerColors.get(playerId);
  if (!color) {
    color = NINJA_COLORS[nextColorIdx % NINJA_COLORS.length];
    nextColorIdx += 1;
    playerColors.set(playerId, color);
  }
  return color;
}

function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter((id) => Boolean(consoleClient.getPlayerName(id)))
    .slice(0, 8);
}

// Match state
/** @type {GamePhase} */
let phase = "lobby"; // "lobby" | "countdown" | "playing" | "round_end" | "match_end"
/** @type {string[]} */
let activePlayerIds = [];
/** @type {Map<string, number>} */
let wins = new Map();
let roundNumber = 0;
/** @type {ArenaMap} */
let currentMap = MAPS[0];
let countdownTimer = 0;
let lastCountdownNum = -1;
let roundEndTimer = 0;
let roundElapsed = 0;
/**
 * @type {{
 *   phase: StealthZonePhase;
 *   stage: number;
 *   currentX: number;
 *   currentY: number;
 *   currentRadius: number;
 *   startX: number;
 *   startY: number;
 *   startRadius: number;
 *   targetX: number;
 *   targetY: number;
 *   targetRadius: number;
 *   timer: number;
 *   duration: number;
 * } | null}
 */
let stealthZone = null;

// Entities & environmental clues
/** @type {Monkey[]} */
let monkeys = [];
/** @type {Shuriken[]} */
let shurikens = [];
/** @type {WaterRipple[]} */
let ripples = [];
/** @type {SandFootprint[]} */
let footprints = [];
/** @type {BambooLeaf[]} */
let leaves = [];
/** @type {SmokePoof[]} */
let smokePoofs = [];
/** @type {PopBurst[]} */
let popBursts = [];
let screenShake = 0;

/**
 * @param {string} title
 * @param {string} [subtitle]
 */
function showBanner(title, subtitle = "") {
  bannerTitle.textContent = title;
  bannerSub.textContent = subtitle;
  bannerOverlay.style.display = "flex";
}

function hideBanner() {
  bannerOverlay.style.display = "none";
}

function updateLobbyUI() {
  const readyIds = getReadyPlayerIds();
  lobbyPlayersElement.innerHTML = readyIds
    .map((id) => {
      const color = getPlayerColor(id);
      return `<span class="pill" style="border-color: ${color.hood};">${consoleClient.getPlayerName(id)}</span>`;
    })
    .join("");
  startButton.disabled = readyIds.length < 2;

  if (phase === "lobby") {
    const lobbyPlayers = readyIds.map((id) => ({
      name: consoleClient.getPlayerName(id) || id,
      color: getPlayerColor(id).hood,
    }));
    for (const id of readyIds) {
      consoleClient.send(id, { type: "lobby_state", players: lobbyPlayers });
    }
  }
}

function renderHudScores() {
  hudScoresElement.innerHTML = activePlayerIds
    .map((id) => {
      const name = consoleClient.getPlayerName(id) || id;
      const color = getPlayerColor(id);
      const monkey = monkeys.find((m) => m.playerId === id);
      const out = monkey && !monkey.alive;
      const count = wins.get(id) ?? 0;
      const stars = "★".repeat(count) + "☆".repeat(CONFIG.winsToWinMatch - count);
      return `<span class="score-pill ${out ? "out" : ""}" style="border-color: ${color.hood};">
        <span style="color: ${color.light};">${name}</span>
        <span style="color: #fde047;">${stars}</span>
      </span>`;
    })
    .join("");
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} [count]
 * @param {number} [radius]
 */
function spawnSmokePoof(x, y, count = 8, radius = 14) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 16 + Math.random() * 48;
    smokePoofs.push({
      x: x + (Math.random() - 0.5) * 14,
      y: y + (Math.random() - 0.5) * 14,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      startRadius: 6 + Math.random() * 6,
      growRadius: radius,
      age: 0,
      life: 0.48 + Math.random() * 0.28,
      color: i % 3 === 0 ? "#e2e8f0" : "#ffffff",
      outlined: i < 4,
    });
  }
}

/**
 * @param {number} x
 * @param {number} y
 * @param {number} [count]
 */
function spawnBambooLeaves(x, y, count = 4) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 22 + Math.random() * 42;
    leaves.push({
      x: x + (Math.random() - 0.5) * 16,
      y: y + (Math.random() - 0.5) * 16,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 6,
      age: 0,
      life: 0.75 + Math.random() * 0.35,
    });
  }
}

function startMatch() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;

  activePlayerIds = [...readyIds];
  wins = new Map(activePlayerIds.map((id) => [id, 0]));
  roundNumber = 0;
  consoleClient.setQueuePolicy("locked");

  for (const id of consoleClient.getPlayers()) {
    if (!activePlayerIds.includes(id)) {
      consoleClient.send(id, { type: "waiting_next_game" });
    }
  }

  lobbyOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  audio.unlock();
  startNextRound();
}

/**
 * Pick well-spaced random walkable drop locations inside the arena so players
 * start in unpredictable positions every round.
 *
 * @param {number} playerCount
 * @param {ArenaMap} map
 * @returns {Array<{ x: number; y: number }>}
 */
function pickRandomSpawnPositions(playerCount, map) {
  const margin = CONFIG.monkeyRadius + 30;
  const wallClearance = CONFIG.monkeyRadius + 14;
  /** @type {Array<{ x: number; y: number }>} */
  const chosenPositions = [];

  /**
   * @param {number} x
   * @param {number} y
   */
  function isClearOfWalls(x, y) {
    if (
      x < margin ||
      x > CONFIG.width - margin ||
      y < margin ||
      y > CONFIG.height - margin
    ) {
      return false;
    }
    for (const wall of map.walls) {
      if (
        x >= wall.x - wallClearance &&
        x <= wall.x + wall.w + wallClearance &&
        y >= wall.y - wallClearance &&
        y <= wall.y + wall.h + wallClearance
      ) {
        return false;
      }
    }
    return true;
  }

  for (let playerIndex = 0; playerIndex < playerCount; playerIndex++) {
    let placed = null;
    for (const minimumSpacing of [180, 130, 85, 45]) {
      for (let attempt = 0; attempt < 80; attempt++) {
        const candidateX = margin + Math.random() * (CONFIG.width - margin * 2);
        const candidateY = margin + Math.random() * (CONFIG.height - margin * 2);
        if (!isClearOfWalls(candidateX, candidateY)) continue;

        const tooClose = chosenPositions.some(
          (existing) =>
            Math.hypot(candidateX - existing.x, candidateY - existing.y) <
            minimumSpacing
        );
        if (!tooClose) {
          placed = { x: Math.round(candidateX), y: Math.round(candidateY) };
          break;
        }
      }
      if (placed) break;
    }

    if (!placed) {
      const fallback = map.spawns[playerIndex % map.spawns.length];
      placed = { x: fallback.x, y: fallback.y };
    }
    chosenPositions.push(placed);
  }

  return chosenPositions;
}

function startNextRound() {
  roundNumber++;
  currentMap = MAPS[(roundNumber - 1) % MAPS.length];
  const center = { x: CONFIG.width / 2, y: CONFIG.height / 2 };
  const spawnPositions = pickRandomSpawnPositions(
    activePlayerIds.length,
    currentMap
  );

  monkeys = activePlayerIds.map((playerId, index) => {
    const spawn = spawnPositions[index];
    const angleToCenter = Math.atan2(center.y - spawn.y, center.x - spawn.x);
    return {
      playerId,
      name: consoleClient.getPlayerName(playerId) || `Ninja ${index + 1}`,
      color: getPlayerColor(playerId),
      x: spawn.x,
      y: spawn.y,
      aimAngle: angleToCenter,
      alive: true,
      shurikensLeft: CONFIG.maxShurikens,
      reloadTimer: 0,
      throwCooldown: 0,
      isAiming: false,
      clueDistance: 0,
    };
  });

  shurikens = [];
  ripples = [];
  footprints = [];
  leaves = [];
  smokePoofs = [];
  popBursts = [];
  screenShake = 0;
  roundElapsed = 0;
  stealthZone = null;

  phase = "countdown";
  countdownTimer = CONFIG.countdownSeconds;
  lastCountdownNum = -1;
  roundInfoElement.textContent = `ROUND ${roundNumber} · ${currentMap.name.toUpperCase()}`;
  renderHudScores();
  showBanner(
    `SCATTER · ${CONFIG.countdownSeconds}`,
    "Move silently now! Vision & shurikens unlock at 0"
  );
  broadcastControllers();
}

/** @param {Monkey} monkey */
function throwShuriken(monkey) {
  if (!monkey.alive || monkey.throwCooldown > 0 || monkey.shurikensLeft <= 0) return;

  const startX = monkey.x + Math.cos(monkey.aimAngle) * 20;
  const startY = monkey.y + Math.sin(monkey.aimAngle) * 20;
  if (pointHitsWall(startX, startY, currentMap)) return;

  monkey.shurikensLeft--;
  monkey.throwCooldown = CONFIG.throwCooldownSeconds;
  if (monkey.reloadTimer <= 0) {
    monkey.reloadTimer = CONFIG.shurikenReloadSeconds;
  }

  shurikens.push({
    ownerId: monkey.playerId,
    x: startX,
    y: startY,
    vx: Math.cos(monkey.aimAngle) * CONFIG.shurikenSpeed,
    vy: Math.sin(monkey.aimAngle) * CONFIG.shurikenSpeed,
    spin: 0,
    dead: false,
  });
  audio.playShuriken();
}

/**
 * Pick an open target center for the next Stealth Reveal Zone stage.
 * - While shrinking: nests cleanly inside (or mostly inside) the current circle.
 * - Once at minimum radius: shifts across the arena so nobody can camp forever.
 *
 * @param {{ currentX: number; currentY: number; currentRadius: number } | null} previousZone
 * @param {number} nextRadius
 * @returns {{ x: number; y: number }}
 */
function pickNextZoneTarget(previousZone, nextRadius) {
  const marginX = Math.min(200, Math.max(110, nextRadius * 0.6));
  const marginY = Math.min(160, Math.max(95, nextRadius * 0.55));
  const minX = marginX;
  const maxX = CONFIG.width - marginX;
  const minY = marginY;
  const maxY = CONFIG.height - marginY;

  const isShrinkingInside =
    previousZone !== null && nextRadius < previousZone.currentRadius - 5;

  for (let attempt = 0; attempt < 40; attempt++) {
    let candidateX;
    let candidateY;

    if (isShrinkingInside && previousZone) {
      const maxOffset = Math.max(20, (previousZone.currentRadius - nextRadius) * 0.85);
      const angle = Math.random() * Math.PI * 2;
      const distance = Math.sqrt(Math.random()) * maxOffset;
      candidateX = Math.max(
        minX,
        Math.min(maxX, previousZone.currentX + Math.cos(angle) * distance)
      );
      candidateY = Math.max(
        minY,
        Math.min(maxY, previousZone.currentY + Math.sin(angle) * distance)
      );
    } else {
      candidateX = minX + Math.random() * Math.max(1, maxX - minX);
      candidateY = minY + Math.random() * Math.max(1, maxY - minY);
      if (
        previousZone &&
        Math.hypot(
          candidateX - previousZone.currentX,
          candidateY - previousZone.currentY
        ) < 170
      ) {
        continue;
      }
    }

    if (!pointHitsWall(candidateX, candidateY, currentMap)) {
      return { x: Math.round(candidateX), y: Math.round(candidateY) };
    }
  }

  return { x: Math.round(CONFIG.width / 2), y: Math.round(CONFIG.height / 2) };
}

/** @param {number} deltaSeconds */
function updateStealthZone(deltaSeconds) {
  if (!stealthZone) {
    if (roundElapsed < CONFIG.zoneInitialDelaySeconds) return;
    const initialRadius = 680;
    const firstTargetRadius = CONFIG.zoneRadii[0];
    const firstTarget = pickNextZoneTarget(null, firstTargetRadius);
    stealthZone = {
      phase: "holding",
      stage: 0,
      currentX: CONFIG.width / 2,
      currentY: CONFIG.height / 2,
      currentRadius: initialRadius,
      startX: CONFIG.width / 2,
      startY: CONFIG.height / 2,
      startRadius: initialRadius,
      targetX: firstTarget.x,
      targetY: firstTarget.y,
      targetRadius: firstTargetRadius,
      timer: CONFIG.zoneHoldSeconds,
      duration: CONFIG.zoneHoldSeconds,
    };
    return;
  }

  stealthZone.timer = Math.max(0, stealthZone.timer - deltaSeconds);

  if (stealthZone.phase === "holding") {
    if (stealthZone.timer <= 0) {
      stealthZone.phase = "shrinking";
      stealthZone.startX = stealthZone.currentX;
      stealthZone.startY = stealthZone.currentY;
      stealthZone.startRadius = stealthZone.currentRadius;
      stealthZone.timer = CONFIG.zoneShrinkSeconds;
      stealthZone.duration = CONFIG.zoneShrinkSeconds;
    }
    return;
  }

  // Smoothly shrink & shift toward the target ring
  const progress =
    stealthZone.duration > 0
      ? Math.min(1, 1 - stealthZone.timer / stealthZone.duration)
      : 1;
  stealthZone.currentX =
    stealthZone.startX + (stealthZone.targetX - stealthZone.startX) * progress;
  stealthZone.currentY =
    stealthZone.startY + (stealthZone.targetY - stealthZone.startY) * progress;
  stealthZone.currentRadius =
    stealthZone.startRadius +
    (stealthZone.targetRadius - stealthZone.startRadius) * progress;

  if (stealthZone.timer <= 0) {
    stealthZone.currentX = stealthZone.targetX;
    stealthZone.currentY = stealthZone.targetY;
    stealthZone.currentRadius = stealthZone.targetRadius;
    stealthZone.stage += 1;

    const nextRadius =
      CONFIG.zoneRadii[
        Math.min(stealthZone.stage, CONFIG.zoneRadii.length - 1)
      ];
    const nextTarget = pickNextZoneTarget(stealthZone, nextRadius);
    stealthZone.targetX = nextTarget.x;
    stealthZone.targetY = nextTarget.y;
    stealthZone.targetRadius = nextRadius;
    stealthZone.phase = "holding";
    stealthZone.timer = CONFIG.zoneHoldSeconds;
    stealthZone.duration = CONFIG.zoneHoldSeconds;
  }
}

/** @param {Monkey} monkey */
function isMonkeyExposed(monkey) {
  if (!stealthZone || stealthZone.currentRadius >= 675) return false;
  return (
    Math.hypot(
      monkey.x - stealthZone.currentX,
      monkey.y - stealthZone.currentY
    ) > stealthZone.currentRadius
  );
}

/** @returns {StealthZoneSnapshot | null} */
function getStealthZoneSnapshot() {
  if (!stealthZone) return null;
  return {
    phase: stealthZone.phase,
    stage: stealthZone.stage,
    currentX: Math.round(stealthZone.currentX),
    currentY: Math.round(stealthZone.currentY),
    currentRadius: Math.round(stealthZone.currentRadius),
    targetX: Math.round(stealthZone.targetX),
    targetY: Math.round(stealthZone.targetY),
    targetRadius: Math.round(stealthZone.targetRadius),
    secondsLeft: Math.ceil(stealthZone.timer),
  };
}

/**
 * Compute a subtle sideways dodge bonus (up to +0.1x base speed) ONLY along the
 * perpendicular vector moving away from a rival's incoming shuriken path.
 *
 * @param {Monkey} monkey
 * @param {number} moveDirX
 * @param {number} moveDirY
 * @returns {{ x: number; y: number }}
 */
function getShurikenDodgeBoost(monkey, moveDirX, moveDirY) {
  let bestBonusX = 0;
  let bestBonusY = 0;
  let bestAlignment = 0;
  const extraSpeed =
    CONFIG.moveSpeed * (CONFIG.shurikenDodgeSpeedMultiplier - 1);

  for (const shuriken of shurikens) {
    if (shuriken.dead || shuriken.ownerId === monkey.playerId) continue;
    const speed = Math.hypot(shuriken.vx, shuriken.vy);
    if (speed < 1) continue;

    const dirX = shuriken.vx / speed;
    const dirY = shuriken.vy / speed;
    const relX = monkey.x - shuriken.x;
    const relY = monkey.y - shuriken.y;
    const forward = relX * dirX + relY * dirY;
    if (forward < 0 || forward > CONFIG.shurikenThreatLookahead) continue;

    const perpX = -dirY;
    const perpY = dirX;
    const signedPerp = relX * perpX + relY * perpY;
    if (Math.abs(signedPerp) > CONFIG.shurikenThreatHalfWidth) continue;

    // Perpendicular unit vector pointing AWAY from the shuriken's path
    let escapeX = perpX;
    let escapeY = perpY;
    if (signedPerp < -2) {
      escapeX = -perpX;
      escapeY = -perpY;
    } else if (Math.abs(signedPerp) <= 2) {
      // Dead-center on the path: whichever perpendicular side the player is steering toward
      const sideSign = moveDirX * perpX + moveDirY * perpY >= 0 ? 1 : -1;
      escapeX = perpX * sideSign;
      escapeY = perpY * sideSign;
    }

    const awayAlignment = moveDirX * escapeX + moveDirY * escapeY;
    if (awayAlignment > 0.25 && awayAlignment > bestAlignment) {
      bestAlignment = awayAlignment;
      bestBonusX = escapeX * extraSpeed * awayAlignment;
      bestBonusY = escapeY * extraSpeed * awayAlignment;
    }
  }

  return { x: bestBonusX, y: bestBonusY };
}

/** @param {Monkey} monkey */
function popMonkey(monkey) {
  if (!monkey.alive) return;
  monkey.alive = false;
  spawnSmokePoof(monkey.x, monkey.y, 14, 24);
  popBursts.push({ x: monkey.x, y: monkey.y, age: 0, life: 0.72 });
  screenShake = Math.max(screenShake, 8);
  audio.playPop();
  renderHudScores();
}

// ======================== SDK EVENTS ========================

consoleClient.onPlayerJoin((playerId, name) => {
  if (phase !== "lobby") {
    if (activePlayerIds.includes(playerId)) {
      broadcastControllers();
    } else if (name) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }
  updateLobbyUI();
});

consoleClient.onPlayerNameChange((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else if (!activePlayerIds.includes(playerId)) {
    consoleClient.send(playerId, { type: "waiting_next_game" });
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else if (activePlayerIds.includes(playerId)) {
    broadcastControllers();
  }
});

consoleClient.onPlayerLeave(() => {
  if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onButtonDown((playerId, button) => {
  if (phase !== "playing") return;
  const monkey = monkeys.find((m) => m.playerId === playerId);
  if (!monkey || !monkey.alive) return;
  if (button === "a") throwShuriken(monkey);
});

function returnToLobby() {
  audio.stopMusic();
  hideBanner();
  phase = "lobby";
  consoleClient.setQueuePolicy("open");
  activePlayerIds = [];
  monkeys = [];
  endOverlay.classList.add("hidden");
  lobbyOverlay.classList.remove("hidden");
  updateLobbyUI();
}

consoleClient.onMainControllerMessage((payload) => {
  if (!payload || typeof payload !== "object") return;

  if (payload.type === "host_start_match" && (phase === "lobby" || phase === "match_end")) {
    startMatch();
    return;
  }
  if (payload.type === "host_return_lobby" && phase !== "lobby") {
    returnToLobby();
  }
});

consoleClient.onMessage((playerId, payload) => {
  if (!payload || typeof payload !== "object") return;

  if (phase !== "playing") return;
  const monkey = monkeys.find((m) => m.playerId === playerId);
  if (!monkey || !monkey.alive) return;

  if (payload.type === "aim_preview") {
    monkey.isAiming = Boolean(payload.active);
    if (payload.active && typeof payload.angle === "number") {
      monkey.aimAngle = payload.angle;
    }
    return;
  }

  if (payload.type === "throw_shuriken") {
    monkey.isAiming = false;
    if (typeof payload.angle === "number") {
      monkey.aimAngle = payload.angle;
    }
    throwShuriken(monkey);
  }
});

startButton.addEventListener("click", startMatch);
restartButton.addEventListener("click", returnToLobby);

// ======================== SIMULATION LOOP ========================

/** @param {number} deltaSeconds */
function update(deltaSeconds) {
  screenShake = Math.max(0, screenShake - deltaSeconds * 24);

  for (const ripple of ripples) ripple.age += deltaSeconds;
  ripples = ripples.filter((r) => r.age < r.life);

  for (const footprint of footprints) footprint.alpha -= deltaSeconds * 0.24;
  footprints = footprints.filter((f) => f.alpha > 0.03);

  for (const leaf of leaves) {
    leaf.age += deltaSeconds;
    leaf.x += leaf.vx * deltaSeconds;
    leaf.y += leaf.vy * deltaSeconds;
    leaf.vx *= 0.94;
    leaf.vy *= 0.94;
    leaf.rot += leaf.vrot * deltaSeconds;
  }
  leaves = leaves.filter((l) => l.age < l.life);

  for (const poof of smokePoofs) {
    poof.age += deltaSeconds;
    poof.x += poof.vx * deltaSeconds;
    poof.y += poof.vy * deltaSeconds;
    poof.vx *= 0.93;
    poof.vy *= 0.93;
  }
  smokePoofs = smokePoofs.filter((p) => p.age < p.life);

  for (const pop of popBursts) pop.age += deltaSeconds;
  popBursts = popBursts.filter((p) => p.age < p.life);

  if (phase === "countdown") {
    countdownTimer = Math.max(0, countdownTimer - deltaSeconds);
    const num = Math.ceil(countdownTimer);
    if (num > 0 && num !== lastCountdownNum) {
      lastCountdownNum = num;
      showBanner(
        `SCATTER · ${num}`,
        `${currentMap.name} · Move silently now! Vision & shurikens unlock at 0`
      );
      audio.playCountdown(false);
    }
    // 3-second blind scatter: everyone can walk around freely without leaving clues or throwing
    for (const monkey of monkeys) {
      if (!monkey.alive) continue;
      monkey.isAiming = false;
      const move = consoleClient.getStick(monkey.playerId, "left");
      const mag = Math.hypot(move.x, move.y);
      if (mag > 0.14) {
        const clamped = Math.min(1, mag);
        const nx = move.x / mag;
        const ny = move.y / mag;
        monkey.x += nx * clamped * CONFIG.moveSpeed * deltaSeconds;
        monkey.y += ny * clamped * CONFIG.moveSpeed * deltaSeconds;
        resolveCircleVsWalls(monkey, CONFIG.monkeyRadius, currentMap);
        monkey.aimAngle = Math.atan2(ny, nx);
      }
    }
    if (countdownTimer <= 0) {
      phase = "playing";
      hideBanner();
      audio.playCountdown(true);
      audio.startMusic();
      broadcastControllers();
    }
    return;
  }

  if (phase === "round_end") {
    roundEndTimer -= deltaSeconds;
    if (roundEndTimer <= 0) {
      const champion = activePlayerIds.find(
        (id) => (wins.get(id) ?? 0) >= CONFIG.winsToWinMatch
      );
      if (champion) {
        phase = "match_end";
        consoleClient.setQueuePolicy("open");
        audio.stopMusic();
        hideBanner();
        matchWinnerTitle.textContent = `${consoleClient.getPlayerName(champion)} Wins!`;
        matchWinnerSub.textContent = `Grandmaster Ninja Monkey (${CONFIG.winsToWinMatch} round wins)`;
        endOverlay.classList.remove("hidden");
        broadcastControllers();
      } else {
        startNextRound();
      }
    }
    return;
  }

  if (phase !== "playing") return;

  roundElapsed += deltaSeconds;
  updateStealthZone(deltaSeconds);

  // Update Ninja Monkeys
  for (const monkey of monkeys) {
    if (!monkey.alive) continue;
    monkey.throwCooldown = Math.max(0, monkey.throwCooldown - deltaSeconds);

    if (monkey.shurikensLeft < CONFIG.maxShurikens) {
      monkey.reloadTimer -= deltaSeconds;
      if (monkey.reloadTimer <= 0) {
        monkey.shurikensLeft++;
        monkey.reloadTimer =
          monkey.shurikensLeft < CONFIG.maxShurikens
            ? CONFIG.shurikenReloadSeconds
            : 0;
      }
    }

    const prevX = monkey.x;
    const prevY = monkey.y;

    const move = consoleClient.getStick(monkey.playerId, "left");
    const mag = Math.hypot(move.x, move.y);
    if (mag > 0.14) {
      const clamped = Math.min(1, mag);
      const nx = move.x / mag;
      const ny = move.y / mag;
      const dodgeBoost = getShurikenDodgeBoost(monkey, nx, ny);
      monkey.x += (nx * clamped * CONFIG.moveSpeed + dodgeBoost.x) * deltaSeconds;
      monkey.y += (ny * clamped * CONFIG.moveSpeed + dodgeBoost.y) * deltaSeconds;
      resolveCircleVsWalls(monkey, CONFIG.monkeyRadius, currentMap);

      if (!monkey.isAiming) {
        monkey.aimAngle = Math.atan2(ny, nx);
      }
    }

    // Generate environmental clues on the TV when crossing Ponds, Sand, or Bamboo!
    const moved = Math.hypot(monkey.x - prevX, monkey.y - prevY);
    if (moved > 0.2) {
      const moveAngle = Math.atan2(monkey.y - prevY, monkey.x - prevX);
      monkey.clueDistance += moved;
      const surface = getSurfaceAtPoint(monkey.x, monkey.y, currentMap);
      if (surface === "pond" && monkey.clueDistance >= 22) {
        monkey.clueDistance = 0;
        ripples.push({ x: monkey.x, y: monkey.y, age: 0, life: 0.9 });
        if (Math.random() < 0.45) audio.playWaterBloop();
      } else if (surface === "sand" && monkey.clueDistance >= 20) {
        monkey.clueDistance = 0;
        footprints.push({
          x: monkey.x,
          y: monkey.y,
          angle: moveAngle,
          alpha: 1,
        });
      } else if (surface === "bamboo" && monkey.clueDistance >= 24) {
        monkey.clueDistance = 0;
        spawnBambooLeaves(monkey.x, monkey.y, 4);
        if (Math.random() < 0.5) audio.playLeafRustle();
      } else if (surface === "grass" && monkey.clueDistance >= 36) {
        monkey.clueDistance = 0;
      }
    }
  }

  // Update flying Shurikens (substepped)
  for (const shuriken of shurikens) {
    if (shuriken.dead) continue;
    shuriken.spin += deltaSeconds * 24;
    const steps = 3;
    const subDt = deltaSeconds / steps;
    for (let s = 0; s < steps; s++) {
      if (shuriken.dead) break;
      shuriken.x += shuriken.vx * subDt;
      shuriken.y += shuriken.vy * subDt;

      if (pointHitsWall(shuriken.x, shuriken.y, currentMap)) {
        shuriken.dead = true;
        spawnSmokePoof(shuriken.x, shuriken.y, 4, 8);
        break;
      }

      for (const target of monkeys) {
        if (!target.alive || target.playerId === shuriken.ownerId) continue;
        if (
          Math.hypot(shuriken.x - target.x, shuriken.y - target.y) <
          CONFIG.monkeyRadius + CONFIG.shurikenRadius
        ) {
          shuriken.dead = true;
          popMonkey(target);
          break;
        }
      }
    }
  }
  shurikens = shurikens.filter((s) => !s.dead);

  // Check Last Ninja Standing
  const aliveMonkeys = monkeys.filter((m) => m.alive);
  if (aliveMonkeys.length <= 1) {
    phase = "round_end";
    roundEndTimer = CONFIG.roundEndDelaySeconds;
    audio.stopMusic();
    if (aliveMonkeys.length === 1) {
      const winner = aliveMonkeys[0];
      wins.set(winner.playerId, (wins.get(winner.playerId) ?? 0) + 1);
      renderHudScores();
      showBanner(
        `${winner.name} Wins Round ${roundNumber}!`,
        `${wins.get(winner.playerId)} / ${CONFIG.winsToWinMatch} wins`
      );
      audio.playRoundWin();
    } else {
      showBanner("Double POP!", "Mutual ninja takedown!");
    }
    broadcastControllers();
  }
}

function broadcastControllers() {
  const sharedClues = {
    shurikens: shurikens.map((s) => ({
      x: Math.round(s.x),
      y: Math.round(s.y),
      vx: Math.round(s.vx),
      vy: Math.round(s.vy),
      spin: Math.round(s.spin * 10) / 10,
    })),
    ripples: ripples.map((r) => ({ x: Math.round(r.x), y: Math.round(r.y), age: r.age, life: r.life })),
    footprints: footprints.slice(-40).map((f) => ({
      x: Math.round(f.x),
      y: Math.round(f.y),
      angle: Math.round(f.angle * 100) / 100,
      alpha: Math.round(f.alpha * 100) / 100,
    })),
    leaves: leaves.map((l) => ({
      x: Math.round(l.x),
      y: Math.round(l.y),
      rot: Math.round(l.rot * 10) / 10,
      age: l.age,
      life: l.life,
    })),
    smokePoofs: smokePoofs.map((p) => ({
      x: Math.round(p.x),
      y: Math.round(p.y),
      startRadius: p.startRadius,
      growRadius: p.growRadius,
      age: p.age,
      life: p.life,
      color: p.color,
      outlined: p.outlined,
    })),
  };

  const zoneSnapshot = getStealthZoneSnapshot();

  for (const playerId of activePlayerIds) {
    const viewer = monkeys.find((m) => m.playerId === playerId);
    const color = getPlayerColor(playerId);
    const viewerExposed = Boolean(viewer && viewer.alive && isMonkeyExposed(viewer));

    // Asymmetrical vision + Stealth Reveal Zone: show self, rivals in vision cone, AND any rival exposed outside the zone!
    /** @type {RenderedMonkey[]} */
    const visibleMonkeys = [];
    if (viewer) {
      if (viewer.alive) {
        visibleMonkeys.push({
          playerId: viewer.playerId,
          x: Math.round(viewer.x),
          y: Math.round(viewer.y),
          aimAngle: Math.round(viewer.aimAngle * 100) / 100,
          color: viewer.color,
          alive: true,
          exposed: viewerExposed,
        });
        if (phase !== "countdown") {
          for (const other of monkeys) {
            if (!other.alive || other.playerId === viewer.playerId) continue;
            const otherExposed = isMonkeyExposed(other);
            if (
              otherExposed ||
              isTargetInVisionCone(viewer, other.x, other.y, currentMap)
            ) {
              visibleMonkeys.push({
                playerId: other.playerId,
                x: Math.round(other.x),
                y: Math.round(other.y),
                aimAngle: Math.round(other.aimAngle * 100) / 100,
                color: other.color,
                alive: true,
                exposed: otherExposed,
              });
            }
          }
        }
      }
    }

    consoleClient.send(playerId, {
      type: "ninja_state",
      phase,
      name: consoleClient.getPlayerName(playerId) || playerId,
      colorLight: color.light,
      alive: viewer ? viewer.alive : false,
      exposed: viewerExposed,
      shurikensLeft: viewer ? viewer.shurikensLeft : 0,
      maxShurikens: CONFIG.maxShurikens,
      wins: wins.get(playerId) ?? 0,
      winsNeeded: CONFIG.winsToWinMatch,
      mapId: currentMap.id,
      countdownSecondsLeft:
        phase === "countdown" ? Math.max(1, Math.ceil(countdownTimer)) : 0,
      stealthZone: zoneSnapshot,
      viewerMonkey: viewer && viewer.alive
        ? {
            playerId: viewer.playerId,
            x: Math.round(viewer.x),
            y: Math.round(viewer.y),
            aimAngle: Math.round(viewer.aimAngle * 100) / 100,
            alive: true,
          }
        : null,
      visibleMonkeys,
      ...sharedClues,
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

  // On TV: hidden inside the Stealth Zone, REVEALED when stepping outside (or on round_end)!
  const tvMonkeys =
    phase === "round_end"
      ? monkeys.filter((m) => m.alive)
      : monkeys
          .filter((m) => m.alive && isMonkeyExposed(m))
          .map((m) => ({ ...m, exposed: true }));

  drawZenGarden(
    context,
    {
      map: currentMap,
      monkeys: tvMonkeys,
      shurikens,
      ripples,
      footprints,
      leaves,
      smokePoofs,
      popBursts,
      stealthZone: getStealthZoneSnapshot(),
      time: timestamp / 1000,
      shake: screenShake,
    },
    { mode: "tv" }
  );

  syncAccumulator += deltaSeconds;
  if ((phase === "playing" || phase === "countdown") && syncAccumulator >= 0.08) {
    syncAccumulator = 0;
    broadcastControllers();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
