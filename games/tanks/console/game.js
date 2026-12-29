import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  CONFIG,
  POWER_UPS,
  POWER_UP_IDS,
  SMALL_MAPS,
  LARGE_MAPS,
  TANK_COLORS,
  parseMap,
} from "./config.js";
import {
  CAMPAIGN_CONFIG,
  ENEMY_TYPES,
  getCampaignMission,
  updateEnemyTanks,
} from "./campaign.js";
import { drawTabletop, drawMapPreview } from "./render.js";
import { createTanksAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").BurstOptions} BurstOptions
 * @typedef {import("../types.js").CampaignOutcome} CampaignOutcome
 * @typedef {import("../types.js").ComicBurst} ComicBurst
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").EnemyTank} EnemyTank
 * @typedef {import("../types.js").EnemyTypeId} EnemyTypeId
 * @typedef {import("../types.js").GameMode} GameMode
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").MapPoolSize} MapPoolSize
 * @typedef {import("../types.js").MapTile} MapTile
 * @typedef {import("../types.js").Mine} Mine
 * @typedef {import("../types.js").NamedTankColor} NamedTankColor
 * @typedef {import("../types.js").ParsedMap} ParsedMap
 * @typedef {import("../types.js").PlayerTank} PlayerTank
 * @typedef {import("../types.js").Point} Point
 * @typedef {import("../types.js").PowerUpCrate} PowerUpCrate
 * @typedef {import("../types.js").Shell} Shell
 * @typedef {import("../types.js").SmokePuff} SmokePuff
 * @typedef {import("../types.js").Tank} Tank
 * @typedef {import("../types.js").TreadTrack} TreadTrack
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createTanksAudio(consoleClient.audio);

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

const boardWrap = requireElement("board-wrap");
const canvas = /** @type {HTMLCanvasElement} */ (requireElement("arena"));
const canvasContext = canvas.getContext("2d");
if (!canvasContext) {
  throw new Error("Missing 2D canvas context");
}
const context = canvasContext;
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const lobbyPlayersElement = requireElement("lobby-players");
const lobbySubtitle = requireElement("lobby-subtitle");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const restartButton = /** @type {HTMLButtonElement} */ (requireElement("restart-button"));
const retryCampaignButton = /** @type {HTMLButtonElement} */ (requireElement("retry-campaign-button"));
const lobbyOverlay = requireElement("lobby-overlay");
const endOverlay = requireElement("end-overlay");
const matchWinnerTitle = requireElement("match-winner-title");
const matchWinnerSub = requireElement("match-winner-sub");
const roundInfoElement = requireElement("round-info");
const hudScoresElement = requireElement("hud-scores");
const bannerOverlay = requireElement("banner-overlay");
const bannerTitle = requireElement("banner-title");
const bannerSub = requireElement("banner-sub");
const modePvpButton = /** @type {HTMLButtonElement} */ (requireElement("mode-pvp-button"));
const modeCampaignButton = /** @type {HTMLButtonElement} */ (requireElement("mode-campaign-button"));
const pvpPanel = requireElement("pvp-panel");
const campaignPanel = requireElement("campaign-panel");
const poolSmallButton = /** @type {HTMLButtonElement} */ (requireElement("pool-small-button"));
const poolLargeButton = /** @type {HTMLButtonElement} */ (requireElement("pool-large-button"));
const powerupsToggleButton = /** @type {HTMLButtonElement} */ (requireElement("powerups-toggle-button"));
const campaignPowerupsButton = /** @type {HTMLButtonElement} */ (requireElement("campaign-powerups-button"));
const randomMapButton = /** @type {HTMLButtonElement} */ (requireElement("random-map-button"));
const mapGridElement = requireElement("map-grid");
const mapPickerHintElement = requireElement("map-picker-hint");
const missionPrev10Button = /** @type {HTMLButtonElement} */ (requireElement("mission-prev10-button"));
const missionPrevButton = /** @type {HTMLButtonElement} */ (requireElement("mission-prev-button"));
const missionNextButton = /** @type {HTMLButtonElement} */ (requireElement("mission-next-button"));
const missionNext10Button = /** @type {HTMLButtonElement} */ (requireElement("mission-next10-button"));
const missionLabelElement = requireElement("mission-label");
const campaignPreviewCanvas = /** @type {HTMLCanvasElement} */ (requireElement("campaign-preview-canvas"));
const campaignChapterTitle = requireElement("campaign-chapter-title");
const campaignEnemyPills = requireElement("campaign-enemy-pills");
const campaignJumpRow = requireElement("campaign-jump-row");
const campaignBestNote = requireElement("campaign-best-note");

qrImage.src = consoleClient.qrCodeUrl;

// Lobby player registry — assign colors from tabletop tank palette
/** @type {Map<string, NamedTankColor>} */
const playerColors = new Map();
let nextColorIdx = 0;

/**
 * @param {string} playerId
 * @returns {NamedTankColor}
 */
function getPlayerColor(playerId) {
  let color = playerColors.get(playerId);
  if (!color) {
    color = TANK_COLORS[nextColorIdx % TANK_COLORS.length];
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

// Match & Campaign state
/** @type {GameMode} */
let gameMode = "pvp"; // "pvp" | "campaign"
/** @type {GamePhase} */
let phase = "lobby"; // "lobby" | "countdown" | "playing" | "round_end" | "match_end"
/** @type {string[]} */
let activePlayerIds = [];
/** @type {Map<string, number>} */
let wins = new Map();
let roundNumber = 0;
/** @type {MapPoolSize} */
let selectedPool = "small"; // "small" (2-4P) | "large" (5-8P)
let manualPoolOverride = false;
let pvpPowerUpsEnabled = true;
let campaignPowerUpsEnabled = false;
let selectedMapId = "random"; // "random" or a specific map id in selectedPool
/** @type {string | null} */
let lastPlayedMapId = null;
/** @type {ParsedMap} */
let currentMap = parseMap(SMALL_MAPS[0]);
let countdownTimer = 0;
let lastCountdownNum = -1;
let roundEndTimer = 0;

// 100-Level Campaign state
const CAMPAIGN_BEST_KEY = "tanks_campaign_best_mission";
let bestClearedMission = 0;
let campaignStartMission = 1;
let campaignMission = 1;
let campaignLives = CAMPAIGN_CONFIG.startingLives;
let campaignMissionsCleared = 0;
let campaignEnemiesDestroyed = 0;
/** @type {CampaignOutcome} */
let campaignLastOutcome = "cleared"; // "cleared" | "failed"
let campaignWon = false;

function isPowerUpsEnabled() {
  return gameMode === "campaign" ? campaignPowerUpsEnabled : pvpPowerUpsEnabled;
}

function getActiveMapPool() {
  return selectedPool === "large" ? LARGE_MAPS : SMALL_MAPS;
}

/** @param {number} level */
function setCampaignStartMission(level) {
  campaignStartMission = Math.max(
    1,
    Math.min(CAMPAIGN_CONFIG.totalMissions, Math.round(level))
  );
  if (gameMode === "campaign") {
    startButton.textContent = `Start Mission ${campaignStartMission}`;
  }
  renderCampaignPicker();
  broadcastLobbyState();
}

/** @param {GameMode} nextMode */
function setGameMode(nextMode) {
  if (nextMode !== "pvp" && nextMode !== "campaign") return;
  gameMode = nextMode;
  renderModeUI();
  updateLobbyUI();
}

/** @param {MapPoolSize} nextMapPool */
function setMapPool(nextMapPool) {
  if (nextMapPool !== "small" && nextMapPool !== "large") return;
  manualPoolOverride = true;
  if (selectedPool !== nextMapPool) {
    selectedPool = nextMapPool;
    selectedMapId = "random";
  }
  renderMapPicker();
  broadcastLobbyState();
}

/** @param {string} nextMapId */
function selectMap(nextMapId) {
  if (nextMapId === "random") {
    selectedMapId = "random";
  } else {
    const activePool = getActiveMapPool();
    const matchingMap = activePool.find((map) => map.id === nextMapId);
    if (!matchingMap) return;
    selectedMapId = matchingMap.id;
  }
  renderMapPicker();
  broadcastLobbyState();
}

function togglePowerups() {
  if (gameMode === "campaign") {
    campaignPowerUpsEnabled = !campaignPowerUpsEnabled;
    renderCampaignPicker();
  } else {
    pvpPowerUpsEnabled = !pvpPowerUpsEnabled;
    renderMapPicker();
  }
  broadcastLobbyState();
}

function renderCampaignPicker() {
  const mission = getCampaignMission(campaignStartMission);
  missionLabelElement.textContent = `Mission ${mission.level} / ${CAMPAIGN_CONFIG.totalMissions}`;
  campaignChapterTitle.textContent = `${mission.chapter} · ${mission.name}`;
  campaignPowerupsButton.classList.toggle("active", campaignPowerUpsEnabled);
  campaignPowerupsButton.textContent = campaignPowerUpsEnabled
    ? "🪂 Power-Ups: ON"
    : "🪂 Power-Ups: OFF";

  drawMapPreview(campaignPreviewCanvas, mission.map);

  // Tally enemy archetypes for mission intel
  /** @type {Map<EnemyTypeId, number>} */
  const counts = new Map();
  for (const typeId of mission.enemyRoster) {
    counts.set(typeId, (counts.get(typeId) ?? 0) + 1);
  }
  campaignEnemyPills.innerHTML = Array.from(counts.entries())
    .map(([typeId, count]) => {
      const spec = ENEMY_TYPES[typeId];
      return `<span class="enemy-intel-pill" style="border-color: ${spec.light};">
        <span class="enemy-swatch" style="background: ${spec.body};"></span>
        <span>${count}× ${spec.name}</span>
      </span>`;
    })
    .join("");

  const bestLabel =
    bestClearedMission > 0
      ? `Best cleared: Mission ${bestClearedMission} · `
      : "";
  campaignBestNote.textContent = `${bestLabel}Solo / Co-op (1–4P) · 3 shared ♥ · +1 ♥ every 5 clears`;

  const checkpoints = [1, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  campaignJumpRow.innerHTML = "";
  for (const cp of checkpoints) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `jump-chip${campaignStartMission === cp ? " active" : ""}`;
    btn.textContent = `M${cp}`;
    btn.addEventListener("click", () => setCampaignStartMission(cp));
    campaignJumpRow.appendChild(btn);
  }
}

function renderModeUI() {
  const isCampaign = gameMode === "campaign";
  modePvpButton.classList.toggle("active", !isCampaign);
  modeCampaignButton.classList.toggle("active", isCampaign);
  pvpPanel.classList.toggle("hidden", isCampaign);
  campaignPanel.classList.toggle("hidden", !isCampaign);
  startButton.textContent = isCampaign
    ? `Start Mission ${campaignStartMission}`
    : "Start Battle";
  lobbySubtitle.textContent = isCampaign
    ? "1–4 Player Solo / Co-Op · 100 Tabletop Tank Missions · 3 Shared Lives!"
    : "Scan to join (2–8 players) · First to 5 round wins!";
  if (isCampaign) renderCampaignPicker();
  else renderMapPicker();
}

function renderMapPicker() {
  const pool = getActiveMapPool();
  poolSmallButton.classList.toggle("active", selectedPool === "small");
  poolLargeButton.classList.toggle("active", selectedPool === "large");
  randomMapButton.classList.toggle("active", selectedMapId === "random");
  powerupsToggleButton.classList.toggle("active", pvpPowerUpsEnabled);
  powerupsToggleButton.textContent = pvpPowerUpsEnabled
    ? "🪂 Power-Ups: ON"
    : "🪂 Power-Ups: OFF";

  mapGridElement.innerHTML = "";
  for (const mapDefinition of pool) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `map-card${selectedMapId === mapDefinition.id ? " active" : ""}`;

    const previewCanvas = document.createElement("canvas");
    previewCanvas.width = 196;
    previewCanvas.height = 120;
    drawMapPreview(previewCanvas, mapDefinition);

    const nameLabel = document.createElement("span");
    nameLabel.className = "map-card-name";
    nameLabel.textContent = mapDefinition.name;

    card.appendChild(previewCanvas);
    card.appendChild(nameLabel);
    card.addEventListener("click", () => {
      selectMap(mapDefinition.id);
    });
    mapGridElement.appendChild(card);
  }

  const poolLabel =
    selectedPool === "large"
      ? "Large 5–8P maps (49×30, 3× area)"
      : "Small 2–4P maps (28×17)";
  if (selectedMapId === "random") {
    mapPickerHintElement.textContent = `Picking a random map each round from the 6 ${poolLabel}.`;
  } else {
    const picked = pool.find((map) => map.id === selectedMapId);
    mapPickerHintElement.textContent = `Locked to ${picked ? picked.name : "selected map"} · ${poolLabel}.`;
  }
}

poolSmallButton.addEventListener("click", () => {
  setMapPool("small");
});

poolLargeButton.addEventListener("click", () => {
  setMapPool("large");
});

randomMapButton.addEventListener("click", () => {
  selectMap("random");
});

powerupsToggleButton.addEventListener("click", () => {
  pvpPowerUpsEnabled = !pvpPowerUpsEnabled;
  renderMapPicker();
  broadcastLobbyState();
});

campaignPowerupsButton.addEventListener("click", () => {
  campaignPowerUpsEnabled = !campaignPowerUpsEnabled;
  renderCampaignPicker();
  broadcastLobbyState();
});

modePvpButton.addEventListener("click", () => {
  setGameMode("pvp");
});

modeCampaignButton.addEventListener("click", () => {
  setGameMode("campaign");
});

missionPrev10Button.addEventListener("click", () => {
  setCampaignStartMission(campaignStartMission - 10);
});
missionPrevButton.addEventListener("click", () => {
  setCampaignStartMission(campaignStartMission - 1);
});
missionNextButton.addEventListener("click", () => {
  setCampaignStartMission(campaignStartMission + 1);
});
missionNext10Button.addEventListener("click", () => {
  setCampaignStartMission(campaignStartMission + 10);
});

renderModeUI();

void consoleClient.storage
  .get(CAMPAIGN_BEST_KEY)
  .then((storedBest) => {
    const parsedBest = Number(storedBest);
    if (Number.isFinite(parsedBest) && parsedBest > bestClearedMission) {
      bestClearedMission = Math.min(
        CAMPAIGN_CONFIG.totalMissions,
        Math.floor(parsedBest)
      );
      if (phase === "lobby" && gameMode === "campaign") {
        renderCampaignPicker();
      }
    }
  })
  .catch(() => {
    // ignore storage read errors
  });

// Active round entities
/** @type {Tank[]} */
let tanks = [];
/** @type {Shell[]} */
let shells = [];
/** @type {Mine[]} */
let mines = [];
/** @type {PowerUpCrate[]} */
let crates = [];
let crateSpawnTimer = 0;
/** @type {TreadTrack[]} */
let tracks = [];
/** @type {SmokePuff[]} */
let puffs = [];
/** @type {ComicBurst[]} */
let bursts = [];
let screenShake = 0;

function broadcastLobbyState() {
  if (phase !== "lobby") return;
  const readyPlayerIds = getReadyPlayerIds();
  const lobbyPlayers = readyPlayerIds.map((playerId) => ({
    name: consoleClient.getPlayerName(playerId) || playerId,
    color: getPlayerColor(playerId).body,
  }));
  const activePoolMaps = getActiveMapPool().map((mapDefinition) => ({
    id: mapDefinition.id,
    name: mapDefinition.name,
  }));
  for (const playerId of readyPlayerIds) {
    consoleClient.send(playerId, {
      type: "lobby_state",
      players: lobbyPlayers,
      mode: gameMode,
      mapPool: selectedPool,
      selectedMapId,
      maps: activePoolMaps,
      powerupsEnabled: isPowerUpsEnabled(),
      campaignStartMission,
      maxCampaignMission: CAMPAIGN_CONFIG.totalMissions,
    });
  }
}

function updateLobbyUI() {
  const readyIds = getReadyPlayerIds();
  lobbyPlayersElement.innerHTML = readyIds
    .map((playerId) => {
      const name = consoleClient.getPlayerName(playerId);
      const color = getPlayerColor(playerId);
      return `<span class="pill" style="border-color: ${color.body};">${escapeHtml(name)}</span>`;
    })
    .join("");
  const minPlayers = gameMode === "campaign" ? 1 : 2;
  startButton.disabled = readyIds.length < minPlayers;

  if (phase === "lobby") {
    if (!manualPoolOverride) {
      const autoPool = readyIds.length >= 5 ? "large" : "small";
      if (autoPool !== selectedPool) {
        selectedPool = autoPool;
        selectedMapId = "random";
        renderMapPicker();
      }
    }
    broadcastLobbyState();
  }
}

function renderHudScores() {
  if (gameMode === "campaign") {
    const aliveEnemies = tanks.filter((t) => t.isEnemy && t.alive).length;
    const playerPills = activePlayerIds
      .map((id) => {
        const name = consoleClient.getPlayerName(id) || id;
        const color = getPlayerColor(id);
        const tank = tanks.find((t) => t.playerId === id);
        const out = tank && !tank.alive;
        return `<span class="score-pill ${out ? "out" : ""}" style="border-color: ${color.body};">
          <span style="color: ${color.light};">${escapeHtml(name)}</span>
        </span>`;
      })
      .join("");
    const hearts = "♥".repeat(Math.max(0, campaignLives));
    hudScoresElement.innerHTML = `${playerPills}
      <span class="score-pill" style="border-color: #ef4444; color: #fca5a5;">${hearts || "0 ♥"}</span>
      <span class="score-pill" style="border-color: #f59e0b; color: #fde047;">🎯 ${aliveEnemies} Enemy${aliveEnemies === 1 ? "" : "s"}</span>`;
    return;
  }

  hudScoresElement.innerHTML = activePlayerIds
    .map((id) => {
      const name = consoleClient.getPlayerName(id) || id;
      const color = getPlayerColor(id);
      const tank = tanks.find((t) => t.playerId === id);
      const out = tank && !tank.alive;
      const count = wins.get(id) ?? 0;
      const stars = "★".repeat(count) + "☆".repeat(CONFIG.winsToWinMatch - count);
      return `<span class="score-pill ${out ? "out" : ""}" style="border-color: ${color.body};">
        <span style="color: ${color.light};">${escapeHtml(name)}</span>
        <span style="color: #fde047;">${stars}</span>
      </span>`;
    })
    .join("");
}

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

function startMatch() {
  const readyIds = getReadyPlayerIds();
  const minPlayers = gameMode === "campaign" ? 1 : 2;
  if (readyIds.length < minPlayers) return;

  activePlayerIds =
    gameMode === "campaign"
      ? readyIds.slice(0, CAMPAIGN_CONFIG.maxPlayers)
      : [...readyIds];
  wins = new Map(activePlayerIds.map((id) => [id, 0]));
  roundNumber = 0;
  consoleClient.setQueuePolicy("locked");

  if (gameMode === "campaign") {
    campaignMission = campaignStartMission;
    campaignLives = CAMPAIGN_CONFIG.startingLives;
    campaignMissionsCleared = 0;
    campaignEnemiesDestroyed = 0;
    campaignWon = false;
  }

  for (const id of consoleClient.getPlayers()) {
    if (!activePlayerIds.includes(id)) {
      consoleClient.send(id, { type: "waiting_next_game" });
    }
  }

  lobbyOverlay.classList.add("hidden");
  endOverlay.classList.add("hidden");
  retryCampaignButton.style.display = "none";
  audio.unlock();
  startNextRound();
}

function startNextRound() {
  roundNumber++;

  if (gameMode === "campaign") {
    const mission = getCampaignMission(campaignMission);
    currentMap = mission.map;
    boardWrap.style.aspectRatio = `${currentMap.cols} / ${currentMap.rows}`;
    boardWrap.style.setProperty(
      "--board-ratio",
      String(currentMap.cols / currentMap.rows)
    );

    const center = { x: currentMap.width / 2, y: currentMap.height / 2 };
    /** @type {PlayerTank[]} */
    const playerTanks = activePlayerIds.map((playerId, index) => {
      const spawn = mission.playerSpawns[index % mission.playerSpawns.length];
      const angleToCenter = Math.atan2(center.y - spawn.y, center.x - spawn.x);
      return {
        playerId,
        isEnemy: false,
        name: consoleClient.getPlayerName(playerId) || `P${index + 1}`,
        color: getPlayerColor(playerId),
        x: spawn.x,
        y: spawn.y,
        bodyAngle: angleToCenter,
        turretAngle: angleToCenter,
        isAiming: false,
        alive: true,
        fireCooldown: 0,
        mineCooldown: 0,
        trackDistance: 0,
        powerUp: null,
      };
    });

    /** @type {EnemyTank[]} */
    const enemyTanks = mission.enemyRoster.map((typeId, index) => {
      const spec = ENEMY_TYPES[typeId] || ENEMY_TYPES.brown;
      const spawn = mission.enemySpawns[index % mission.enemySpawns.length];
      const angleToPlayers = Math.atan2(center.y - spawn.y, center.x - spawn.x);
      return {
        playerId: `enemy_${campaignMission}_${index}`,
        isEnemy: true,
        enemyType: spec.id,
        invisible: spec.invisible,
        revealTimer: 0,
        name: spec.name,
        color: { body: spec.body, dark: spec.dark, light: spec.light },
        x: spawn.x,
        y: spawn.y,
        bodyAngle: angleToPlayers,
        turretAngle: angleToPlayers,
        alive: true,
        fireCooldown: 0.7 + Math.random() * 0.6,
        mineCooldown: 1.5 + Math.random() * 1.5,
        trackDistance: 0,
        powerUp: null,
        aiMoveAngle: angleToPlayers,
        aiMoveTimer: 0.4 + Math.random() * 0.8,
        aiAimTimer: 0.35 + Math.random() * 0.45,
        aiMineThinkTimer: 2.0 + Math.random() * 2.5,
        aiDesiredAim: angleToPlayers,
        aiHasShot: false,
      };
    });

    tanks = [...playerTanks, ...enemyTanks];
    shells = [];
    mines = [];
    crates = [];
    crateSpawnTimer = CONFIG.powerUpFirstDropSeconds;
    tracks = [];
    puffs = [];
    bursts = [];
    screenShake = 0;

    phase = "countdown";
    countdownTimer = CONFIG.countdownSeconds;
    lastCountdownNum = -1;
    roundInfoElement.textContent = `Mission ${mission.level}/100 · ${mission.chapter}`;
    renderHudScores();
    showBanner(
      `MISSION ${mission.level}`,
      `${mission.name} · ${enemyTanks.length} Enemy Tank${enemyTanks.length === 1 ? "" : "s"}`
    );
    broadcastControllers();
    return;
  }

  const pool = getActiveMapPool();
  let mapDefinition;
  if (selectedMapId === "random") {
    const candidates = pool.filter((map) => map.id !== lastPlayedMapId);
    const choices = candidates.length > 0 ? candidates : pool;
    mapDefinition = choices[Math.floor(Math.random() * choices.length)];
  } else {
    mapDefinition = pool.find((map) => map.id === selectedMapId) || pool[0];
  }
  lastPlayedMapId = mapDefinition.id;
  currentMap = parseMap(mapDefinition);
  boardWrap.style.aspectRatio = `${currentMap.cols} / ${currentMap.rows}`;
  boardWrap.style.setProperty(
    "--board-ratio",
    String(currentMap.cols / currentMap.rows)
  );

  const center = { x: currentMap.width / 2, y: currentMap.height / 2 };
  tanks = activePlayerIds.map((playerId, index) => {
    const spawn = currentMap.spawns[index % currentMap.spawns.length];
    const angleToCenter = Math.atan2(center.y - spawn.y, center.x - spawn.x);
    return {
      playerId,
      isEnemy: false,
      name: consoleClient.getPlayerName(playerId) || `P${index + 1}`,
      color: getPlayerColor(playerId),
      x: spawn.x,
      y: spawn.y,
      bodyAngle: angleToCenter,
      turretAngle: angleToCenter,
      isAiming: false,
      alive: true,
      fireCooldown: 0,
      mineCooldown: 0,
      trackDistance: 0,
      powerUp: null,
    };
  });

  shells = [];
  mines = [];
  crates = [];
  crateSpawnTimer = CONFIG.powerUpFirstDropSeconds;
  tracks = [];
  puffs = [];
  bursts = [];
  screenShake = 0;

  phase = "countdown";
  countdownTimer = CONFIG.countdownSeconds;
  lastCountdownNum = -1;
  roundInfoElement.textContent = `Round ${roundNumber} · ${currentMap.name}`;
  renderHudScores();
  showBanner(String(CONFIG.countdownSeconds), currentMap.name);
  broadcastControllers();
}

// ======================== COMBAT & EFFECTS ========================

/**
 * @param {number} x
 * @param {number} y
 * @param {number} count
 * @param {string} [color]
 * @param {number} [grow]
 */
function spawnPuffs(x, y, count, color = "#f5f5f4", grow = 16) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 15 + Math.random() * 55;
    puffs.push({
      x: x + (Math.random() - 0.5) * 10,
      y: y + (Math.random() - 0.5) * 10,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      startRadius: 5 + Math.random() * 5,
      growRadius: grow,
      age: 0,
      life: 0.35 + Math.random() * 0.3,
      color,
    });
  }
}

/**
 * @param {number} x
 * @param {number} y
 * @param {string} word
 * @param {BurstOptions} [options]
 */
function spawnBurst(x, y, word, options = {}) {
  bursts.push({
    x,
    y,
    word,
    fill: options.fill || null,
    compact: Boolean(options.compact),
    tilt: (Math.random() - 0.5) * 0.36,
    age: 0,
    life: options.life ?? (word === "BOOM!" ? 0.95 : 0.8),
  });
  const shakeAmount = options.shake ?? (word === "BOOM!" ? 12 : 7);
  screenShake = Math.max(screenShake, shakeAmount);
}

/**
 * @param {Tank | undefined} tank
 * @returns {number}
 */
function getMaxShellsForTank(tank) {
  if (tank?.isEnemy) {
    return (ENEMY_TYPES[tank.enemyType] || ENEMY_TYPES.brown).maxShells;
  }
  return tank?.powerUp?.type === "triple"
    ? CONFIG.tripleShotMaxShells
    : CONFIG.maxShellsPerTank;
}

function spawnParachuteCrate() {
  const tileSize = CONFIG.tileSize;
  /** @type {Set<string>} */
  const blockedCells = new Set();
  for (const tile of currentMap.tiles) {
    if (tile.alive) blockedCells.add(`${tile.col},${tile.row}`);
  }

  /** @type {Point[]} */
  const openCandidates = [];
  /** @type {Point[]} */
  const fallbackCandidates = [];
  for (let row = 2; row < currentMap.rows - 2; row++) {
    for (let col = 2; col < currentMap.cols - 2; col++) {
      if (blockedCells.has(`${col},${row}`)) continue;
      const centerX = col * tileSize + tileSize / 2;
      const centerY = row * tileSize + tileSize / 2;
      const tooCloseToCrate = crates.some(
        (crate) => !crate.destroyed && Math.hypot(crate.x - centerX, crate.y - centerY) < 90
      );
      if (tooCloseToCrate) continue;
      fallbackCandidates.push({ x: centerX, y: centerY });
      const tooCloseToTank = tanks.some(
        (tank) => tank.alive && Math.hypot(tank.x - centerX, tank.y - centerY) < 75
      );
      if (!tooCloseToTank) {
        openCandidates.push({ x: centerX, y: centerY });
      }
    }
  }

  const pool = openCandidates.length > 0 ? openCandidates : fallbackCandidates;
  if (pool.length === 0) return;
  const spot = pool[Math.floor(Math.random() * pool.length)];
  crates.push({
    x: spot.x,
    y: spot.y,
    altitude: 1,
    swayPhase: Math.random() * Math.PI * 2,
    age: 0,
    landed: false,
    destroyed: false,
  });
}

/**
 * @param {PowerUpCrate} crate
 * @param {boolean} [showDeniedBurst]
 */
function destroyCrate(crate, showDeniedBurst = true) {
  if (crate.destroyed) return;
  crate.destroyed = true;
  spawnPuffs(crate.x, crate.y, 10, "#c29263", 18);
  spawnPuffs(crate.x, crate.y, 6, "#fde68a", 12);
  if (showDeniedBurst) {
    spawnBurst(crate.x, crate.y, "DENIED!", {
      fill: "#b45309",
      compact: true,
      shake: 4,
      life: 0.72,
    });
  }
  audio.playCrateBreak();
}

/** @param {Tank} tank */
function killTank(tank) {
  if (!tank.alive) return;
  tank.alive = false;
  tank.isAiming = false;
  tank.powerUp = null;
  if (tank.isEnemy) {
    campaignEnemiesDestroyed++;
  }
  spawnPuffs(tank.x, tank.y, 12, "#fef08a", 24);
  spawnPuffs(tank.x, tank.y, 8, "#78716c", 20);
  spawnBurst(tank.x, tank.y, "POW!");
  audio.playPow();
  renderHudScores();
}

/** @param {Mine} mine */
function detonateMine(mine) {
  if (mine.exploded) return;
  mine.exploded = true;

  spawnPuffs(mine.x, mine.y, 18, "#fb923c", 34);
  spawnPuffs(mine.x, mine.y, 12, "#44403c", 28);
  spawnBurst(mine.x, mine.y, "BOOM!");
  audio.playBoom();

  // Destroy cracked cork blocks in blast radius
  for (const tile of currentMap.tiles) {
    if (!tile.alive || tile.kind !== "cork") continue;
    const cx = tile.x + tile.size / 2;
    const cy = tile.y + tile.size / 2;
    if (Math.hypot(cx - mine.x, cy - mine.y) <= CONFIG.mineBlastRadius + 16) {
      tile.alive = false;
      spawnPuffs(cx, cy, 6, "#c29263", 18);
    }
  }

  // Chain-detonate nearby mines
  for (const other of mines) {
    if (other.exploded || other === mine) continue;
    if (Math.hypot(other.x - mine.x, other.y - mine.y) <= CONFIG.mineBlastRadius) {
      detonateMine(other);
    }
  }

  // Destroy landed power-up crates in blast radius
  for (const crate of crates) {
    if (!crate.landed || crate.destroyed) continue;
    if (Math.hypot(crate.x - mine.x, crate.y - mine.y) <= CONFIG.mineBlastRadius + 16) {
      destroyCrate(crate, false);
    }
  }

  // Destroy tanks in blast radius
  for (const tank of tanks) {
    if (!tank.alive) continue;
    if (
      Math.hypot(tank.x - mine.x, tank.y - mine.y) <=
      CONFIG.mineBlastRadius + CONFIG.tankRadius * 0.5
    ) {
      killTank(tank);
    }
  }
}

/** @param {Tank} tank */
function fireShell(tank) {
  if (!tank.alive || tank.fireCooldown > 0) return;
  const maxShells = getMaxShellsForTank(tank);
  const activeShells = shells.filter((s) => s.ownerId === tank.playerId).length;
  const slotsLeft = maxShells - activeShells;
  if (slotsLeft <= 0) return;

  const enemySpec = tank.isEnemy
    ? ENEMY_TYPES[tank.enemyType] || ENEMY_TYPES.brown
    : null;
  const powerType = enemySpec
    ? enemySpec.shellKind
    : tank.powerUp
      ? tank.powerUp.type
      : "normal";
  const baseShellSpeed =
    currentMap.size === "large"
      ? CONFIG.shellSpeed * CONFIG.largeShellSpeedMultiplier
      : CONFIG.shellSpeed;
  const shellSpeed = enemySpec
    ? baseShellSpeed * enemySpec.shellSpeedMult
    : powerType === "fast"
      ? baseShellSpeed * CONFIG.fastShellSpeedMultiplier
      : baseShellSpeed;
  const maxBounces = enemySpec
    ? enemySpec.maxBounces
    : powerType === "ricochet"
      ? CONFIG.ricochetMaxBounces
      : CONFIG.maxShellBounces;

  const angleOffsets =
    !enemySpec && powerType === "triple"
      ? [0, -CONFIG.tripleShotSpreadRadians, CONFIG.tripleShotSpreadRadians].slice(
          0,
          slotsLeft
        )
      : [0];

  const muzzleDist = CONFIG.tankRadius + 10;
  let firedAny = false;
  for (const offset of angleOffsets) {
    const angle = tank.turretAngle + offset;
    const x = tank.x + Math.cos(angle) * muzzleDist;
    const y = tank.y + Math.sin(angle) * muzzleDist;
    // Prevent firing directly inside a wall
    if (pointHitsTile(x, y)) continue;

    shells.push({
      ownerId: tank.playerId,
      kind: powerType,
      x,
      y,
      vx: Math.cos(angle) * shellSpeed,
      vy: Math.sin(angle) * shellSpeed,
      bounces: 0,
      maxBounces,
      age: 0,
    });
    spawnPuffs(x, y, powerType === "fast" ? 5 : 3, powerType === "fast" ? "#fed7aa" : "#f5f5f4", 10);
    firedAny = true;
  }

  if (!firedAny) return;
  tank.fireCooldown = enemySpec
    ? enemySpec.fireCooldown
    : CONFIG.fireCooldownSeconds;
  audio.playShot(powerType);
}

/** @param {Tank} tank */
function dropMine(tank) {
  if (!tank.alive || tank.mineCooldown > 0) return;
  const maxMines = tank.isEnemy
    ? (ENEMY_TYPES[tank.enemyType] || ENEMY_TYPES.brown).maxMines
    : CONFIG.maxMinesPerTank;
  if (maxMines <= 0) return;
  const activeMines = mines.filter((m) => m.ownerId === tank.playerId).length;
  if (activeMines >= maxMines) return;

  mines.push({
    ownerId: tank.playerId,
    x: tank.x,
    y: tank.y,
    age: 0,
    armed: false,
    fuseRemaining: CONFIG.mineFuseSeconds,
    exploded: false,
  });
  tank.mineCooldown = CONFIG.mineCooldownSeconds;
  audio.playMineDrop();
}

// ======================== COLLISIONS ========================

/**
 * @param {number} x
 * @param {number} y
 * @returns {MapTile | null}
 */
function pointHitsTile(x, y) {
  const col = Math.floor(x / CONFIG.tileSize);
  const row = Math.floor(y / CONFIG.tileSize);
  if (row < 0 || row >= currentMap.rows || col < 0 || col >= currentMap.cols) {
    return null;
  }
  const tile = currentMap.tileGrid[row][col];
  return tile && tile.alive ? tile : null;
}

/**
 * @param {Point} entity
 * @param {number} radius
 */
function resolveCircleVsTiles(entity, radius) {
  for (let pass = 0; pass < 4; pass++) {
    for (const tile of currentMap.tiles) {
      if (!tile.alive) continue;
      const closestX = Math.max(tile.x, Math.min(entity.x, tile.x + tile.size));
      const closestY = Math.max(tile.y, Math.min(entity.y, tile.y + tile.size));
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
          entity.x += radius;
        }
      }
    }
  }
}

/**
 * @param {number} ax
 * @param {number} ay
 * @param {number} bx
 * @param {number} by
 * @returns {boolean}
 */
function hasLineOfSight(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  const dist = Math.hypot(dx, dy);
  if (dist < 1) return true;
  const step = 12;
  const steps = Math.floor(dist / step);
  for (let i = 1; i < steps; i++) {
    const t = (i * step) / dist;
    if (pointHitsTile(ax + dx * t, ay + dy * t)) return false;
  }
  return true;
}

/**
 * @param {Tank} tank
 * @returns {number}
 */
function findAutoAimAngle(tank) {
  let closestTarget = null;
  let closestDist = Infinity;

  for (const other of tanks) {
    if (!other.alive || other === tank) continue;
    if (gameMode === "campaign") {
      if (!other.isEnemy) continue;
      // Never leak hidden invisible ninja tanks via auto-aim
      if (other.invisible && !(other.revealTimer > 0)) continue;
    }
    const dist = Math.hypot(other.x - tank.x, other.y - tank.y);
    if (dist < closestDist && hasLineOfSight(tank.x, tank.y, other.x, other.y)) {
      closestDist = dist;
      closestTarget = other;
    }
  }

  if (closestTarget) {
    return Math.atan2(closestTarget.y - tank.y, closestTarget.x - tank.x);
  }
  return tank.turretAngle;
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
  const tank = tanks.find((t) => t.playerId === playerId);
  if (!tank || !tank.alive) return;
  if (button === "a") fireShell(tank);
  if (button === "b") dropMine(tank);
});

function retryCampaignMission() {
  if (gameMode !== "campaign") return;
  consoleClient.setQueuePolicy("locked");
  campaignLives = CAMPAIGN_CONFIG.startingLives;
  campaignWon = false;
  endOverlay.classList.add("hidden");
  retryCampaignButton.style.display = "none";
  audio.unlock();
  startNextRound();
}

function returnToLobby() {
  audio.stopMusic();
  hideBanner();
  phase = "lobby";
  consoleClient.setQueuePolicy("open");
  activePlayerIds = [];
  tanks = [];
  manualPoolOverride = false;
  endOverlay.classList.add("hidden");
  retryCampaignButton.style.display = "none";
  lobbyOverlay.classList.remove("hidden");
  updateLobbyUI();
  renderModeUI();
}

consoleClient.onMainControllerMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (phase === "lobby") {
    if (message.type === "host_start_match") {
      startMatch();
      return;
    }
    if (message.type === "host_set_mode") {
      setGameMode(message.mode);
      return;
    }
    if (message.type === "host_set_map_pool") {
      setMapPool(message.mapPool);
      return;
    }
    if (
      message.type === "host_select_map" &&
      typeof message.mapId === "string"
    ) {
      selectMap(message.mapId);
      return;
    }
    if (message.type === "host_toggle_powerups") {
      togglePowerups();
      return;
    }
    if (
      message.type === "host_set_campaign_mission" &&
      typeof message.mission === "number" &&
      Number.isFinite(message.mission)
    ) {
      setCampaignStartMission(message.mission);
      return;
    }
  }
  if (
    message.type === "host_retry_campaign" &&
    phase === "match_end" &&
    gameMode === "campaign" &&
    !campaignWon
  ) {
    retryCampaignMission();
    return;
  }
  if (message.type === "host_return_lobby" && phase !== "lobby") {
    returnToLobby();
    return;
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!message || typeof message !== "object") return;

  // Drag-and-release fire at exact release angle
  if (
    message.type === "aim_fire" &&
    typeof message.angle === "number" &&
    Number.isFinite(message.angle)
  ) {
    const tank = tanks.find((t) => t.playerId === playerId);
    if (tank && tank.alive) {
      tank.turretAngle = message.angle;
      tank.isAiming = false;
      if (phase === "playing") {
        fireShell(tank);
      }
    }
    return;
  }

  // Quick-tap auto-fire (targets closest visible opponent, else barrel direction)
  if (message.type === "quick_fire" && phase === "playing") {
    const tank = tanks.find((t) => t.playerId === playerId);
    if (tank && tank.alive) {
      tank.turretAngle = findAutoAimAngle(tank);
      tank.isAiming = false;
      fireShell(tank);
    }
    return;
  }

  // Tapping the aim stick snaps barrel straight forward along tank's driving angle
  if (message.type === "snap_aim" && (phase === "playing" || phase === "countdown")) {
    const tank = tanks.find((t) => t.playerId === playerId);
    if (tank && tank.alive) {
      tank.turretAngle = tank.bodyAngle;
    }
  }
});

startButton.addEventListener("click", startMatch);
retryCampaignButton.addEventListener("click", retryCampaignMission);
restartButton.addEventListener("click", returnToLobby);

// ======================== SIMULATION LOOP ========================

/** @param {number} deltaSeconds */
function update(deltaSeconds) {
  screenShake = Math.max(0, screenShake - deltaSeconds * 28);

  // Fade tread marks, smoke puffs, and POW/BOOM bursts even during round_end
  for (const track of tracks) track.alpha -= deltaSeconds * 0.14;
  tracks = tracks.filter((t) => t.alpha > 0.02);

  for (const puff of puffs) {
    puff.age += deltaSeconds;
    puff.x += puff.vx * deltaSeconds;
    puff.y += puff.vy * deltaSeconds;
    puff.vx *= 0.94;
    puff.vy *= 0.94;
  }
  puffs = puffs.filter((p) => p.age < p.life);

  for (const burst of bursts) burst.age += deltaSeconds;
  bursts = bursts.filter((b) => b.age < b.life);

  if (phase === "countdown") {
    countdownTimer = Math.max(0, countdownTimer - deltaSeconds);
    const num = Math.ceil(countdownTimer);
    if (num > 0 && num !== lastCountdownNum) {
      lastCountdownNum = num;
      showBanner(String(num), currentMap.name);
      audio.playCountdown(false);
    }
    // Allow aiming turret during countdown (human players only)
    for (const tank of tanks) {
      if (tank.isEnemy) continue;
      const aim = consoleClient.getStick(tank.playerId, "right");
      if (Math.hypot(aim.x, aim.y) > 0.18) {
        tank.turretAngle = Math.atan2(aim.y, aim.x);
        tank.isAiming = true;
      } else {
        tank.isAiming = false;
      }
    }
    if (countdownTimer <= 0) {
      phase = "playing";
      hideBanner();
      audio.playCountdown(true);
      audio.startMusic();
    }
    return;
  }

  if (phase === "round_end") {
    roundEndTimer -= deltaSeconds;
    if (roundEndTimer <= 0) {
      if (gameMode === "campaign") {
        if (campaignLastOutcome === "cleared") {
          if (campaignMission >= CAMPAIGN_CONFIG.totalMissions) {
            phase = "match_end";
            consoleClient.setQueuePolicy("open");
            campaignWon = true;
            audio.stopMusic();
            hideBanner();
            matchWinnerTitle.textContent = "🏆 Campaign Complete!";
            matchWinnerSub.textContent = `All 100 Missions Cleared · ${campaignEnemiesDestroyed} Enemy Tanks Destroyed!`;
            retryCampaignButton.style.display = "none";
            endOverlay.classList.remove("hidden");
            broadcastControllers();
          } else {
            campaignMission++;
            startNextRound();
          }
        } else if (campaignLives <= 0) {
          phase = "match_end";
          consoleClient.setQueuePolicy("open");
          campaignWon = false;
          audio.stopMusic();
          hideBanner();
          matchWinnerTitle.textContent = "Game Over";
          matchWinnerSub.textContent = `Reached Mission ${campaignMission} / 100 · ${campaignEnemiesDestroyed} Enemy Tanks Destroyed`;
          retryCampaignButton.textContent = `Retry Mission ${campaignMission}`;
          retryCampaignButton.style.display = "inline-block";
          endOverlay.classList.remove("hidden");
          broadcastControllers();
        } else {
          startNextRound();
        }
        return;
      }

      const champion = activePlayerIds.find(
        (id) => (wins.get(id) ?? 0) >= CONFIG.winsToWinMatch
      );
      if (champion) {
        phase = "match_end";
        consoleClient.setQueuePolicy("open");
        audio.stopMusic();
        hideBanner();
        matchWinnerTitle.textContent = `${consoleClient.getPlayerName(champion)} Wins!`;
        matchWinnerSub.textContent = `Tabletop Tanks Champion (${CONFIG.winsToWinMatch} round wins)`;
        retryCampaignButton.style.display = "none";
        endOverlay.classList.remove("hidden");
        broadcastControllers();
      } else {
        startNextRound();
      }
    }
    return;
  }

  if (phase !== "playing") return;

  // Update Tanks (cooldowns + human controls)
  const tankSpeed =
    currentMap.size === "large"
      ? CONFIG.tankSpeed * CONFIG.largeTankSpeedMultiplier
      : CONFIG.tankSpeed;
  for (const tank of tanks) {
    if (!tank.alive) continue;
    tank.fireCooldown = Math.max(0, tank.fireCooldown - deltaSeconds);
    tank.mineCooldown = Math.max(0, tank.mineCooldown - deltaSeconds);
    if (tank.powerUp) {
      tank.powerUp.remaining -= deltaSeconds;
      if (tank.powerUp.remaining <= 0) {
        tank.powerUp = null;
      }
    }

    if (tank.isEnemy) continue;

    const drive = consoleClient.getStick(tank.playerId, "left");
    const driveMag = Math.hypot(drive.x, drive.y);
    if (driveMag > 0.14) {
      const clamped = Math.min(1, driveMag);
      const normX = drive.x / driveMag;
      const normY = drive.y / driveMag;
      const prevX = tank.x;
      const prevY = tank.y;
      tank.x += normX * clamped * tankSpeed * deltaSeconds;
      tank.y += normY * clamped * tankSpeed * deltaSeconds;
      resolveCircleVsTiles(tank, CONFIG.tankRadius);

      const moved = Math.hypot(tank.x - prevX, tank.y - prevY);
      if (moved > 0.2) {
        tank.bodyAngle = Math.atan2(normY, normX);
        tank.trackDistance += moved;
        if (tank.trackDistance >= 14) {
          tank.trackDistance = 0;
          tracks.push({
            x: tank.x,
            y: tank.y,
            angle: tank.bodyAngle,
            alpha: 1,
          });
        }
      }
    }

    const aim = consoleClient.getStick(tank.playerId, "right");
    if (Math.hypot(aim.x, aim.y) > 0.18) {
      tank.turretAngle = Math.atan2(aim.y, aim.x);
      tank.isAiming = true;
    } else {
      tank.isAiming = false;
    }
  }

  // Update AI Enemy Tanks (Campaign mode)
  if (gameMode === "campaign") {
    updateEnemyTanks(deltaSeconds, {
      tanks,
      shells,
      mines,
      pointHitsTile,
      resolveCircleVsTiles,
      fireShell,
      dropMine,
      tracks,
    });
  }

  // Tank-vs-Tank gentle separation
  for (let i = 0; i < tanks.length; i++) {
    for (let j = i + 1; j < tanks.length; j++) {
      const a = tanks[i];
      const b = tanks[j];
      if (!a.alive || !b.alive) continue;
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const minDist = CONFIG.tankRadius * 2;
      const dist = Math.hypot(dx, dy);
      if (dist > 0.001 && dist < minDist) {
        const push = (minDist - dist) / 2;
        a.x -= (dx / dist) * push;
        a.y -= (dy / dist) * push;
        b.x += (dx / dist) * push;
        b.y += (dy / dist) * push;
        resolveCircleVsTiles(a, CONFIG.tankRadius);
        resolveCircleVsTiles(b, CONFIG.tankRadius);
      }
    }
  }

  // Update Mystery Parachute Power-Up Crates
  if (isPowerUpsEnabled()) {
    const maxCrates =
      currentMap.size === "large" ? CONFIG.maxCratesLarge : CONFIG.maxCratesSmall;
    const activeCrateCount = crates.filter((crate) => !crate.destroyed).length;
    if (activeCrateCount < maxCrates) {
      crateSpawnTimer -= deltaSeconds;
      if (crateSpawnTimer <= 0) {
        spawnParachuteCrate();
        crateSpawnTimer = CONFIG.powerUpDropIntervalSeconds;
      }
    }

    for (const crate of crates) {
      if (crate.destroyed) continue;
      crate.age += deltaSeconds;
      if (!crate.landed) {
        crate.swayPhase += deltaSeconds * 4.2;
        crate.altitude -= deltaSeconds / CONFIG.powerUpParachuteSeconds;
        if (crate.altitude <= 0) {
          crate.altitude = 0;
          crate.landed = true;
          spawnPuffs(crate.x, crate.y, 6, "#fde68a", 12);
          audio.playCrateLand();
        }
        continue;
      }

      // Drive over landed crate to reveal & claim mystery 15s power-up (players only)
      for (const tank of tanks) {
        if (!tank.alive || tank.isEnemy) continue;
        if (
          Math.hypot(tank.x - crate.x, tank.y - crate.y) <
          CONFIG.tankRadius + CONFIG.powerUpRadius
        ) {
          const pickedType =
            POWER_UP_IDS[Math.floor(Math.random() * POWER_UP_IDS.length)];
          const powerMeta = POWER_UPS[pickedType];
          tank.powerUp = {
            type: pickedType,
            remaining: CONFIG.powerUpDurationSeconds,
          };
          crate.destroyed = true;
          spawnPuffs(crate.x, crate.y, 10, powerMeta.light, 18);
          spawnBurst(crate.x, crate.y, powerMeta.burstWord, {
            fill: powerMeta.color,
            compact: true,
            shake: 3,
            life: 0.9,
          });
          audio.playPowerUp();
          break;
        }
      }
    }
  }

  // Update Shells (substepped for fast shells, ricochets, crate denial, bullet-vs-mine, bullet-vs-tank)
  for (const shell of shells) {
    if (shell.dead) continue;
    shell.age += deltaSeconds;

    const totalMove = Math.hypot(shell.vx, shell.vy) * deltaSeconds;
    const steps = Math.max(1, Math.ceil(totalMove / 8));
    const stepDelta = deltaSeconds / steps;

    for (let stepIndex = 0; stepIndex < steps; stepIndex++) {
      if (shell.dead) break;
      const nextX = shell.x + shell.vx * stepDelta;
      const nextY = shell.y + shell.vy * stepDelta;
      const hitX = pointHitsTile(nextX, shell.y);
      const hitY = pointHitsTile(shell.x, nextY);

      if (hitX || hitY) {
        const limit = shell.maxBounces ?? CONFIG.maxShellBounces;
        if (shell.bounces < limit) {
          if (hitX) shell.vx = -shell.vx;
          if (hitY) shell.vy = -shell.vy;
          shell.bounces++;
          spawnPuffs(
            shell.x,
            shell.y,
            3,
            shell.kind === "ricochet" ? "#67e8f9" : "#fde68a",
            8
          );
          audio.playBounce();
        } else {
          shell.dead = true;
          spawnPuffs(shell.x, shell.y, 5, "#d6d3d1", 12);
          break;
        }
      } else {
        shell.x = nextX;
        shell.y = nextY;
      }

      // Shell vs Landed Mystery Crates (shoot to deny!)
      for (const crate of crates) {
        if (!crate.landed || crate.destroyed) continue;
        if (
          Math.hypot(shell.x - crate.x, shell.y - crate.y) <
          CONFIG.powerUpRadius + CONFIG.shellRadius
        ) {
          shell.dead = true;
          destroyCrate(crate, true);
          break;
        }
      }
      if (shell.dead) break;

      // Shell vs Mines
      for (const mine of mines) {
        if (mine.exploded) continue;
        if (Math.hypot(shell.x - mine.x, shell.y - mine.y) < 14) {
          shell.dead = true;
          detonateMine(mine);
          break;
        }
      }
      if (shell.dead) break;

      // Shell vs Tanks (own bounced shell can hit you!)
      for (const tank of tanks) {
        if (!tank.alive) continue;
        if (
          tank.playerId === shell.ownerId &&
          shell.bounces === 0 &&
          shell.age < 0.18
        ) {
          continue;
        }
        if (
          Math.hypot(shell.x - tank.x, shell.y - tank.y) <
          CONFIG.tankRadius + CONFIG.shellRadius
        ) {
          shell.dead = true;
          killTank(tank);
          break;
        }
      }
    }

    // Smoke / sparkle trail
    const trailChance = shell.kind === "fast" ? 0.85 : shell.kind === "ricochet" ? 0.55 : 0.35;
    if (!shell.dead && Math.random() < trailChance) {
      const trailColor =
        shell.kind === "fast"
          ? "rgba(251, 146, 60, 0.78)"
          : shell.kind === "ricochet"
            ? "rgba(103, 232, 249, 0.8)"
            : shell.kind === "triple"
              ? "rgba(216, 180, 254, 0.75)"
              : "rgba(255,255,255,0.7)";
      puffs.push({
        x: shell.x,
        y: shell.y,
        vx: 0,
        vy: 0,
        startRadius: shell.kind === "fast" ? 3.5 : 2.5,
        growRadius: shell.kind === "fast" ? 7 : 5,
        age: 0,
        life: 0.25,
        color: trailColor,
      });
    }
  }

  // Shell vs Shell mid-air clashing!
  for (let i = 0; i < shells.length; i++) {
    for (let j = i + 1; j < shells.length; j++) {
      const a = shells[i];
      const b = shells[j];
      if (a.dead || b.dead) continue;
      // Don't let a tank's own freshly-fired triple-shot fan collide with itself at the barrel
      if (
        a.ownerId === b.ownerId &&
        a.bounces === 0 &&
        b.bounces === 0 &&
        Math.max(a.age, b.age) < 0.25
      ) {
        continue;
      }
      if (Math.hypot(a.x - b.x, a.y - b.y) < CONFIG.shellRadius * 2.4) {
        a.dead = true;
        b.dead = true;
        spawnPuffs((a.x + b.x) / 2, (a.y + b.y) / 2, 6, "#fef08a", 12);
        audio.playBounce();
      }
    }
  }
  shells = shells.filter((s) => !s.dead);
  crates = crates.filter((c) => !c.destroyed);

  // Update Mines
  for (const mine of mines) {
    if (mine.exploded) continue;
    mine.age += deltaSeconds;
    mine.fuseRemaining -= deltaSeconds;
    if (mine.age >= CONFIG.mineArmSeconds) mine.armed = true;

    if (mine.fuseRemaining <= 0) {
      detonateMine(mine);
      continue;
    }

    if (mine.armed) {
      for (const tank of tanks) {
        if (!tank.alive) continue;
        // Don't instantly blow up owner until they've moved slightly or after 1.6s
        if (tank.playerId === mine.ownerId && mine.age < 1.8) continue;
        if (Math.hypot(tank.x - mine.x, tank.y - mine.y) < CONFIG.mineTriggerRadius) {
          detonateMine(mine);
          break;
        }
      }
    }
  }
  mines = mines.filter((m) => !m.exploded);

  // Check Round / Mission End
  if (gameMode === "campaign") {
    const alivePlayers = tanks.filter((t) => !t.isEnemy && t.alive);
    const aliveEnemies = tanks.filter((t) => t.isEnemy && t.alive);
    if (aliveEnemies.length === 0) {
      phase = "round_end";
      roundEndTimer = CONFIG.roundEndDelaySeconds;
      campaignLastOutcome = "cleared";
      campaignMissionsCleared++;
      audio.stopMusic();

      if (campaignMission > bestClearedMission) {
        bestClearedMission = campaignMission;
        void consoleClient.storage
          .set(CAMPAIGN_BEST_KEY, bestClearedMission)
          .catch(() => {
            // ignore storage write errors
          });
      }

      let bonusNote = "";
      if (
        campaignMissionsCleared % CAMPAIGN_CONFIG.bonusLifeEveryMissions === 0 &&
        campaignLives < CAMPAIGN_CONFIG.maxLives
      ) {
        campaignLives++;
        bonusNote = " · +1 Bonus ♥!";
      }
      renderHudScores();
      showBanner(
        `MISSION ${campaignMission} CLEAR!`,
        campaignMission >= CAMPAIGN_CONFIG.totalMissions
          ? "All 100 Missions Conquered!"
          : `Next up: Mission ${campaignMission + 1}${bonusNote}`
      );
      audio.playRoundWin();
      broadcastControllers();
    } else if (alivePlayers.length === 0) {
      phase = "round_end";
      roundEndTimer = CONFIG.roundEndDelaySeconds;
      campaignLastOutcome = "failed";
      campaignLives = Math.max(0, campaignLives - 1);
      audio.stopMusic();
      renderHudScores();
      showBanner(
        "MISSION FAILED",
        campaignLives > 0
          ? `${"♥".repeat(campaignLives)} remaining — retrying Mission ${campaignMission}`
          : "Out of lives!"
      );
      broadcastControllers();
    }
    return;
  }

  // PvP: Check Last Tank Standing
  const aliveTanks = tanks.filter((t) => t.alive);
  if (aliveTanks.length <= 1) {
    phase = "round_end";
    roundEndTimer = CONFIG.roundEndDelaySeconds;
    audio.stopMusic();
    if (aliveTanks.length === 1) {
      const winnerTank = aliveTanks[0];
      wins.set(winnerTank.playerId, (wins.get(winnerTank.playerId) ?? 0) + 1);
      renderHudScores();
      showBanner(
        `${winnerTank.name} Wins Round ${roundNumber}!`,
        `${wins.get(winnerTank.playerId)} / ${CONFIG.winsToWinMatch} wins`
      );
      audio.playRoundWin();
    } else {
      showBanner("Draw!", "Everyone blew up!");
    }
    broadcastControllers();
  }
}

function broadcastControllers() {
  for (const playerId of activePlayerIds) {
    const tank = tanks.find((t) => t.playerId === playerId);
    const activeShells = shells.filter((s) => s.ownerId === playerId).length;
    const activeMines = mines.filter((m) => m.ownerId === playerId).length;
    const color = getPlayerColor(playerId);

    const maxAmmo = getMaxShellsForTank(tank);
    const powerMeta = tank?.powerUp ? POWER_UPS[tank.powerUp.type] : null;

    consoleClient.send(playerId, {
      type: "tank_state",
      dragAim: true,
      mode: gameMode,
      solo: activePlayerIds.length === 1,
      phase,
      mission: campaignMission,
      lives: campaignLives,
      campaignWon,
      campaignSummary: `Reached Mission ${campaignMission}/100 · ${campaignEnemiesDestroyed} enemies destroyed`,
      name: consoleClient.getPlayerName(playerId) || playerId,
      colorBody: color.body,
      colorLight: color.light,
      alive: tank ? tank.alive : false,
      ammoLeft: Math.max(0, maxAmmo - activeShells),
      maxAmmo,
      minesLeft: Math.max(0, CONFIG.maxMinesPerTank - activeMines),
      maxMines: CONFIG.maxMinesPerTank,
      powerUp:
        tank && tank.alive && tank.powerUp && powerMeta
          ? {
              type: tank.powerUp.type,
              label: powerMeta.shortLabel,
              color: powerMeta.color,
              remaining: Math.max(1, Math.ceil(tank.powerUp.remaining)),
            }
          : null,
      wins: wins.get(playerId) ?? 0,
      winsNeeded: CONFIG.winsToWinMatch,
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

  drawTabletop(context, {
    mode: gameMode,
    map: currentMap,
    tanks,
    shells,
    mines,
    crates,
    tracks,
    puffs,
    bursts,
    shake: screenShake,
  });

  syncAccumulator += deltaSeconds;
  if ((phase === "playing" || phase === "countdown") && syncAccumulator >= 0.1) {
    syncAccumulator = 0;
    broadcastControllers();
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
