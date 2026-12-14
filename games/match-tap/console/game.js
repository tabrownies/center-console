import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import { SpotGameEngine, selectDeckTier } from "./deck.js";
import { getDefaultIcons } from "./default_icons.js";
import { createPackWizard } from "./pack_wizard.js";
import { renderCard } from "./card.js";
import { createSpotAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").CatalogImage} CatalogImage
 * @typedef {import("../types.js").CatalogImageReference} CatalogImageReference
 * @typedef {import("../types.js").CatalogMessage} CatalogMessage
 * @typedef {import("../types.js").ConsoleCardPayload} ConsoleCardPayload
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerStateMessage} ControllerStateMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GameMode} GameMode
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").GameSummary} GameSummary
 * @typedef {import("../types.js").PlayerPreloadState} PlayerPreloadState
 * @typedef {import("../types.js").SessionHighScoreEntry} SessionHighScoreEntry
 * @typedef {import("../types.js").StandingGraphEntry} StandingGraphEntry
 * @typedef {import("../types.js").TimelinePoint} TimelinePoint
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createSpotAudio(consoleClient.audio);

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

// DOM refs
const lobbyScreen = requireElement("lobby-screen");
const playScreen = requireElement("play-screen");
const endScreen = requireElement("end-screen");
const countdownOverlay = requireElement("countdown-overlay");
const countdownSubtitle = requireElement("countdown-subtitle");
const countdownNumber = requireElement("countdown-number");

const qrImg = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const playerCountLabel = requireElement("player-count-label");
const playerListEl = requireElement("player-list");
const modeCards = /** @type {HTMLButtonElement[]} */ (
  Array.from(document.querySelectorAll(".mode-card"))
);
const modeConfigEl = requireElement("mode-config");
const lobbyHighscoresEl = requireElement("lobby-highscores");
const lobbyHsListEl = requireElement("lobby-hs-list");
const startStatusEl = requireElement("start-status");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));

const hudModeEl = requireElement("hud-mode");
const timerDisplayEl = requireElement("timer-display");
const abortButton = /** @type {HTMLButtonElement} */ (requireElement("abort-button"));
const musicToggleButtons = /** @type {HTMLButtonElement[]} */ (
  Array.from(document.querySelectorAll(".music-toggle-btn"))
);
const tvCardEl = requireElement("tv-card");
const foundBannerEl = requireElement("found-banner");
const foundPlayerEl = requireElement("found-player");
const foundImgEl = /** @type {HTMLImageElement} */ (requireElement("found-img"));
const standingsTitleEl = requireElement("standings-title");
const standingsSubEl = requireElement("standings-sub");
const liveStandingsEl = requireElement("live-standings");

const endTitleEl = requireElement("end-title");
const endSubtitleEl = requireElement("end-subtitle");
const endContentEl = requireElement("end-content");
const playAgainButton = /** @type {HTMLButtonElement} */ (requireElement("play-again-button"));
const endLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("end-lobby-button"));

qrImg.src = consoleClient.qrCodeUrl;

// State
/** @type {GamePhase} */
let phase = "lobby"; // "lobby" | "countdown" | "playing" | "ended"
/** @type {GameMode} */
let selectedMode = "race"; // "solo" | "race" | "blitz"
let selectedOrder = 7; // 7 -> 8/card (57 images), 5 -> 6/card (31 images, easier)
let randomRotation = true; // true -> classic scrambled angles (0..360), false -> upright
let soloDeckSize = 6; // 3..12
let raceDeckSize = 5; // 4..12
let blitzDurationSec = 60; // 30 | 45 | 60 | 90
/** @type {string | null} */
let selectedSoloPlayerId = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let rouletteTimer = null;

/** @type {Map<string, PlayerPreloadState>} */
const playerPreloadState = new Map(); // playerId -> { loaded, total, ready }

// Image catalog (real scaled images + auto placeholder top-up if fewer than tier.needed)
/** @type {CatalogImage[]} */
let realImagesList = [];
/** @type {CatalogImage[]} */
let catalogImages = [];
let realImageCount = 0;
let placeholderCount = 0;
/** @type {Map<string, CatalogImage>} */
let imageById = new Map();

// Session high scores (persisted in memory for the session)
// Keyed by e.g. "solo:6" or "race:5" -> array of { name, color, timeMs, achievedAt }
/** @type {Map<string, SessionHighScoreEntry[]>} */
const sessionHighScores = new Map();

// Active round state
/** @type {SpotGameEngine | null} */
let engine = null;
let gameId = 0;
/** @type {GameSummary | null} */
let lastSummary = null;
let countdownLabel = "";
/** @type {number | null} */
let rafId = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let countdownTimerId = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let foundBannerTimerId = null;
/** @type {number | null} */
let lastUrgentSecond = null;
/** @type {string | null} */
let lastScoredPlayerId = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let lastScoredClearTimer = null;

// ---------------- Helpers ----------------

const PLAYER_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#a855f7",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#14b8a6",
  "#6366f1",
  "#eab308",
];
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
    .filter((id) => Boolean(consoleClient.getPlayerName(id)));
}

/**
 * @param {number} ms
 * @param {boolean} [showMinutes]
 */
function formatTimeMs(ms, showMinutes = false) {
  const safe = Math.max(0, ms);
  const totalTenths = Math.floor(safe / 100);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  if (showMinutes || mins > 0) {
    return `${mins}:${String(secs).padStart(2, "0")}.${tenths}`;
  }
  return `${secs}.${tenths}s`;
}

/** @param {number} ms */
function formatSplitMs(ms) {
  return `${(Math.max(0, ms) / 1000).toFixed(2)}s`;
}

/** @param {"lobby" | "playing" | "ended"} target */
function showScreen(target) {
  lobbyScreen.classList.toggle("hidden", target !== "lobby");
  playScreen.classList.toggle("hidden", target !== "playing");
  endScreen.classList.toggle("hidden", target !== "ended");
}

/**
 * @param {string} key
 * @param {SessionHighScoreEntry} entry
 */
function recordHighScore(key, entry) {
  const list = sessionHighScores.get(key) ?? [];
  list.push(entry);
  list.sort((a, b) => a.timeMs - b.timeMs);
  sessionHighScores.set(key, list.slice(0, 5));
}

// ---------------- Image Catalog & Pack Wizard ----------------

/** @type {ReturnType<typeof createPackWizard> | null} */
let packWizard = null;

function rebuildCatalogForOrder(shouldBroadcast = true) {
  const needed = selectedOrder * selectedOrder + selectedOrder + 1;
  realImageCount = realImagesList.length;

  const selectedCustomImages = realImagesList.slice(0, needed);
  const existingIds = new Set(selectedCustomImages.map((image) => image.id));
  const neededDefaultIcons = Math.max(0, needed - selectedCustomImages.length);
  const defaultIcons = getDefaultIcons(neededDefaultIcons, existingIds);

  placeholderCount = defaultIcons.length;
  catalogImages = [...selectedCustomImages, ...defaultIcons];
  imageById = new Map(catalogImages.map((image) => [image.id, image]));

  packWizard?.updateLobbyPackStatus(needed);

  // Preload on console TV immediately too
  for (const image of catalogImages) {
    const element = new Image();
    element.src = image.src;
  }

  if (shouldBroadcast) {
    broadcastCatalog();
  }
}

async function loadImageCatalog() {
  packWizard = createPackWizard({
    onSelectionChange: ({ customImages }) => {
      realImagesList = customImages;
      rebuildCatalogForOrder(true);
      updateLobbyUI();
    },
  });

  selectedOrder = 7;
  rebuildCatalogForOrder(false);
  await packWizard.loadPacks();
}

/** @returns {CatalogMessage} */
function getCatalogPayload() {
  return {
    type: "catalog",
    images: catalogImages.map((img) => ({ id: img.id, src: img.src })),
  };
}

function broadcastCatalog() {
  if (catalogImages.length === 0) return;
  consoleClient.broadcast(getCatalogPayload());
}

/** @param {string} playerId */
function sendCatalogTo(playerId) {
  if (catalogImages.length === 0) return;
  consoleClient.send(playerId, getCatalogPayload());
}

// ---------------- Lobby UI ----------------

function renderModeConfig() {
  modeCards.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === selectedMode);
  });

  modeConfigEl.innerHTML = "";

  if (selectedMode === "solo") {
    const readyIds = getReadyPlayerIds();
    const label = document.createElement("div");
    label.className = "panel-title";
    label.innerHTML = `<span>Solo Deck Size (3–12 cards)</span><span>${soloDeckSize} cards</span>`;
    modeConfigEl.appendChild(label);

    const pills = document.createElement("div");
    pills.className = "option-row";
    for (let n = 3; n <= 12; n++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `opt-pill${n === soloDeckSize ? " active" : ""}`;
      btn.textContent = String(n);
      btn.addEventListener("click", () => {
        soloDeckSize = n;
        renderModeConfig();
        renderLobbyHighScores();
      });
      pills.appendChild(btn);
    }
    modeConfigEl.appendChild(pills);

    const pickRow = document.createElement("div");
    pickRow.className = "solo-pick-row";
    const pickedName = selectedSoloPlayerId ? consoleClient.getPlayerName(selectedSoloPlayerId) : null;
    const pickText = document.createElement("div");
    pickText.style.fontWeight = "700";
    pickText.style.fontSize = "0.95rem";
    pickText.innerHTML = pickedName
      ? `Hot seat: <span style="color:#38bdf8">${escapeHtml(pickedName)}</span>`
      : `Click a player on the left or pick randomly`;

    const randBtn = document.createElement("button");
    randBtn.type = "button";
    randBtn.className = "btn-secondary";
    randBtn.textContent = "🎲 Pick Random";
    randBtn.disabled = readyIds.length === 0;
    randBtn.addEventListener("click", () => runSoloRoulette());

    pickRow.appendChild(pickText);
    pickRow.appendChild(randBtn);
    modeConfigEl.appendChild(pickRow);
  } else if (selectedMode === "race") {
    const label = document.createElement("div");
    label.className = "panel-title";
    label.innerHTML = `<span>Cards Per Player (4–12)</span><span>Top 3 finish</span>`;
    modeConfigEl.appendChild(label);

    const pills = document.createElement("div");
    pills.className = "option-row";
    for (let n = 4; n <= 12; n++) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `opt-pill${n === raceDeckSize ? " active" : ""}`;
      btn.textContent = String(n);
      btn.addEventListener("click", () => {
        raceDeckSize = n;
        renderModeConfig();
        renderLobbyHighScores();
      });
      pills.appendChild(btn);
    }
    modeConfigEl.appendChild(pills);
  } else {
    const label = document.createElement("div");
    label.className = "panel-title";
    label.innerHTML = `<span>Round Timer</span><span>Endless draws + progress graph</span>`;
    modeConfigEl.appendChild(label);

    const pills = document.createElement("div");
    pills.className = "option-row";
    /** @type {Array<[number, string]>} */
    const durations = [
      [30, "30 sec"],
      [45, "45 sec"],
      [60, "1 min"],
      [90, "1 min 30s"],
    ];
    for (const [sec, text] of durations) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `opt-pill${sec === blitzDurationSec ? " active" : ""}`;
      btn.textContent = text;
      btn.addEventListener("click", () => {
        blitzDurationSec = sec;
        renderModeConfig();
      });
      pills.appendChild(btn);
    }
    modeConfigEl.appendChild(pills);
  }

  // Shared Difficulty controls: Card Density (8/card Classic vs 6/card Easy) + Icon Rotation
  const diffDivider = document.createElement("div");
  diffDivider.style.borderTop = "1px solid rgba(148, 163, 184, 0.16)";
  diffDivider.style.paddingTop = "10px";
  diffDivider.style.marginTop = "2px";
  diffDivider.style.display = "flex";
  diffDivider.style.flexWrap = "wrap";
  diffDivider.style.alignItems = "center";
  diffDivider.style.justifyContent = "space-between";
  diffDivider.style.gap = "10px";

  const densityGroup = document.createElement("div");
  densityGroup.className = "option-row";
  const densityLabel = document.createElement("span");
  densityLabel.style.fontSize = "0.82rem";
  densityLabel.style.fontWeight = "800";
  densityLabel.style.color = "#94a3b8";
  densityLabel.style.textTransform = "uppercase";
  densityLabel.textContent = "Card:";
  densityGroup.appendChild(densityLabel);

  /** @type {Array<[number, string]>} */
  const densityOptions = [
    [7, "8 / card (Classic)"],
    [5, "6 / card (Easy)"],
  ];
  for (const [ord, text] of densityOptions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `opt-pill${selectedOrder === ord ? " active" : ""}`;
    btn.style.padding = "6px 11px";
    btn.style.fontSize = "0.86rem";
    btn.textContent = text;
    btn.addEventListener("click", () => {
      if (selectedOrder === ord) return;
      selectedOrder = ord;
      rebuildCatalogForOrder(true);
      updateLobbyUI();
    });
    densityGroup.appendChild(btn);
  }

  const rotGroup = document.createElement("div");
  rotGroup.className = "option-row";
  const rotLabel = document.createElement("span");
  rotLabel.style.fontSize = "0.82rem";
  rotLabel.style.fontWeight = "800";
  rotLabel.style.color = "#94a3b8";
  rotLabel.style.textTransform = "uppercase";
  rotLabel.textContent = "Angles:";
  rotGroup.appendChild(rotLabel);

  /** @type {Array<[boolean, string]>} */
  const rotationOptions = [
    [true, "Scrambled"],
    [false, "Upright"],
  ];
  for (const [val, text] of rotationOptions) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `opt-pill${randomRotation === val ? " active" : ""}`;
    btn.style.padding = "6px 11px";
    btn.style.fontSize = "0.86rem";
    btn.textContent = text;
    btn.addEventListener("click", () => {
      randomRotation = val;
      renderModeConfig();
    });
    rotGroup.appendChild(btn);
  }

  diffDivider.appendChild(densityGroup);
  diffDivider.appendChild(rotGroup);
  modeConfigEl.appendChild(diffDivider);
}

function renderLobbyHighScores() {
  const key =
    selectedMode === "solo"
      ? `solo:${soloDeckSize}`
      : selectedMode === "race"
        ? `race:${raceDeckSize}`
        : null;
  const scores = key ? sessionHighScores.get(key) : null;
  if (!scores || scores.length === 0) {
    lobbyHighscoresEl.style.display = "none";
    return;
  }
  lobbyHighscoresEl.style.display = "block";
  lobbyHsListEl.innerHTML = "";
  scores.slice(0, 3).forEach((entry, i) => {
    const chip = document.createElement("div");
    chip.className = "hs-chip";
    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : "🥉";
    chip.innerHTML = `${medal} ${escapeHtml(entry.name)} <strong>${formatSplitMs(entry.timeMs)}</strong>`;
    lobbyHsListEl.appendChild(chip);
  });
}

function updateLobbyUI() {
  const connectedIds = consoleClient.getPlayers();
  const readyIds = getReadyPlayerIds();
  const pendingIds = connectedIds.filter((id) => !consoleClient.getPlayerName(id));
  if (selectedSoloPlayerId && !readyIds.includes(selectedSoloPlayerId)) {
    selectedSoloPlayerId = null;
  }
  if (selectedMode === "solo" && !selectedSoloPlayerId && readyIds.length === 1) {
    selectedSoloPlayerId = readyIds[0];
  }

  playerCountLabel.textContent = `${readyIds.length} / 12 joined`;
  playerListEl.innerHTML = "";

  if (readyIds.length === 0 && pendingIds.length === 0) {
    const hint = document.createElement("span");
    hint.className = "empty-hint";
    hint.textContent = "Waiting for players to scan and enter their name…";
    playerListEl.appendChild(hint);
  } else {
    for (const playerId of readyIds) {
      const name = consoleClient.getPlayerName(playerId) ?? "";
      const color = getPlayerColor(playerId);
      const preload = playerPreloadState.get(playerId);

      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = "player-pill";
      pill.dataset.playerId = playerId;
      if (selectedMode === "solo") {
        pill.classList.add("selectable");
        if (playerId === selectedSoloPlayerId) pill.classList.add("selected");
      }

      const dot = document.createElement("span");
      dot.className = "color-dot";
      dot.style.background = color;

      const label = document.createElement("span");
      label.textContent =
        selectedMode === "solo" && playerId === selectedSoloPlayerId
          ? `⚡ ${name}`
          : name;

      const tag = document.createElement("span");
      tag.className = `preload-tag${preload?.ready ? " done" : ""}`;
      if (preload?.ready) {
        tag.textContent = "✓ Ready";
      } else if (preload && preload.total > 0) {
        tag.textContent = `${Math.round((preload.loaded / preload.total) * 100)}%`;
      } else {
        tag.textContent = "Loading…";
      }

      pill.appendChild(dot);
      pill.appendChild(label);
      pill.appendChild(tag);

      pill.addEventListener("click", () => {
        if (selectedMode === "solo") {
          selectedSoloPlayerId = playerId;
          updateLobbyUI();
        }
      });

      playerListEl.appendChild(pill);
    }

    for (const pendingId of pendingIds) {
      const pill = document.createElement("div");
      pill.className = "player-pill";
      pill.style.opacity = "0.65";
      pill.innerHTML = `<span class="color-dot" style="background:${getPlayerColor(pendingId)}"></span><span>Joining…</span>`;
      playerListEl.appendChild(pill);
    }
  }

  renderModeConfig();
  renderLobbyHighScores();

  // Start button readiness
  const minNeeded = selectedMode === "solo" ? 1 : 2;
  const allPreloaded =
    readyIds.length > 0 &&
    readyIds.every((id) => playerPreloadState.get(id)?.ready);

  const canStart =
    catalogImages.length >= 31 &&
    readyIds.length >= minNeeded &&
    (selectedMode !== "solo" || Boolean(selectedSoloPlayerId));

  startButton.disabled = !canStart;

  if (readyIds.length < minNeeded) {
    startStatusEl.textContent =
      minNeeded === 1
        ? "Waiting for at least 1 player to join…"
        : `Need at least ${minNeeded} players for ${selectedMode === "race" ? "Card Race" : "Timed Blitz"}`;
  } else if (selectedMode === "solo" && !selectedSoloPlayerId) {
    startStatusEl.textContent = "Pick a player (or hit Pick Random) for Solo Speed!";
  } else if (!allPreloaded) {
    startStatusEl.textContent = "Waiting for phones to finish preloading images (or start now)";
  } else {
    startStatusEl.textContent = "All phones preloaded & ready!";
  }

  // Push authoritative lobby state to all named phones
  if (phase === "lobby") {
    pushAllPlayerStates();
  }
}

function runSoloRoulette() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length === 0) return;
  audio.unlock();
  if (rouletteTimer) {
    clearTimeout(rouletteTimer);
    rouletteTimer = null;
  }

  if (readyIds.length === 1) {
    selectedSoloPlayerId = readyIds[0];
    audio.playDing();
    updateLobbyUI();
    return;
  }

  const targetId = readyIds[Math.floor(Math.random() * readyIds.length)];
  const totalSteps = 12 + Math.floor(Math.random() * 6);
  let step = 0;

  const tick = () => {
    const isFinal = step >= totalSteps;
    const currentId = isFinal
      ? targetId
      : readyIds[step % readyIds.length];

    const pills = playerListEl.querySelectorAll(".player-pill");
    pills.forEach((p) => {
      if (p instanceof HTMLElement) {
        p.classList.toggle("roulette-lit", p.dataset.playerId === currentId);
      }
    });

    if (isFinal) {
      selectedSoloPlayerId = targetId;
      audio.playDing();
      rouletteTimer = setTimeout(() => {
        rouletteTimer = null;
        updateLobbyUI();
      }, 280);
      return;
    }

    audio.playTick();
    step += 1;
    const delay = 65 + step * 16;
    rouletteTimer = setTimeout(tick, delay);
  };

  tick();
}

modeCards.forEach((btn) => {
  btn.addEventListener("click", () => {
    audio.unlock();
    const mode = btn.dataset.mode;
    if (mode !== "solo" && mode !== "race" && mode !== "blitz") return;
    selectedMode = mode;
    if (selectedMode === "solo" && !selectedSoloPlayerId) {
      const readyIds = getReadyPlayerIds();
      if (readyIds.length > 0) selectedSoloPlayerId = readyIds[0];
    }
    updateLobbyUI();
  });
});

// ---------------- Game Flow ----------------

function startGameWithCountdown() {
  if (phase === "countdown") return;
  if (countdownTimerId) {
    clearTimeout(countdownTimerId);
    countdownTimerId = null;
  }
  audio.unlock();
  const readyIds = getReadyPlayerIds();
  if (readyIds.length === 0 || catalogImages.length < 31) return;

  if (selectedMode === "solo" && !selectedSoloPlayerId) {
    selectedSoloPlayerId = readyIds[0];
  }

  phase = "countdown";
  lastSummary = null;
  tvCardEl.innerHTML = "";
  showScreen("playing");
  countdownOverlay.classList.remove("hidden");

  const modeLabel =
    selectedMode === "solo"
      ? `⚡ ${(selectedSoloPlayerId ? consoleClient.getPlayerName(selectedSoloPlayerId) : null) ?? "Player"}'s Speed Round (${soloDeckSize} cards)`
      : selectedMode === "race"
        ? `🏁 Card Race — ${raceDeckSize} cards each`
        : `⏱️ Timed Blitz — ${blitzDurationSec} seconds`;
  countdownLabel = modeLabel;
  countdownSubtitle.textContent = modeLabel;

  pushAllPlayerStates();

  let count = 3;
  const stepCountdown = () => {
    if (phase !== "countdown") return;
    countdownNumber.textContent = count > 0 ? String(count) : "GO!";
    countdownNumber.style.animation = "none";
    void countdownNumber.offsetWidth;
    countdownNumber.style.animation = "popIn 220ms ease-out";

    audio.playCountdown(count === 0);

    if (count === 0) {
      countdownTimerId = setTimeout(() => {
        countdownOverlay.classList.add("hidden");
        beginPlaying();
      }, 360);
      return;
    }

    count -= 1;
    countdownTimerId = setTimeout(stepCountdown, 750);
  };

  stepCountdown();
}

function beginPlaying() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length === 0) {
    returnToLobby();
    return;
  }

  const players = readyIds.map((id) => ({
    id,
    name: consoleClient.getPlayerName(id) ?? "",
    color: getPlayerColor(id),
  }));

  const nowMs = Date.now();
  engine = new SpotGameEngine({
    mode: selectedMode,
    images: catalogImages,
    players,
    deckSize: selectedMode === "solo" ? soloDeckSize : raceDeckSize,
    durationSec: blitzDurationSec,
    soloPlayerId: selectedSoloPlayerId,
    preferredOrder: selectedOrder,
    randomRotation,
    nowMs,
  });

  gameId += 1;
  phase = "playing";
  lastSummary = null;
  lastUrgentSecond = null;
  lastScoredPlayerId = null;
  foundBannerEl.classList.remove("visible");

  hudModeEl.textContent =
    selectedMode === "solo"
      ? `⚡ Solo Speed (${soloDeckSize})`
      : selectedMode === "race"
        ? `🏁 Card Race (${raceDeckSize})`
        : `⏱️ Timed Blitz (${blitzDurationSec}s)`;

  standingsTitleEl.textContent =
    selectedMode === "solo"
      ? "Hot Seat"
      : selectedMode === "race"
        ? "Cards Left"
        : "Cards Found";

  standingsSubEl.textContent =
    selectedMode === "race"
      ? `Top ${engine.raceFinishTarget} finish`
      : "";

  renderTvCard(engine.getTvCardPayload(), false);
  renderLiveStandings();

  // Push full initial play/spectator state to every connected phone
  pushAllPlayerStates();
  audio.startMusic(false);

  if (rafId) cancelAnimationFrame(rafId);
  rafId = requestAnimationFrame(tickLoop);
}

// ---------------- Single Authoritative Phone State Builder ----------------

/**
 * @param {string} playerId
 * @param {{ justScored?: boolean, lockoutMs?: number }} [opts]
 * @returns {ControllerStateMessage}
 */
function buildPlayerState(playerId, opts = {}) {
  const name = consoleClient.getPlayerName(playerId) ?? "";

  if (phase === "lobby") {
    const modeNames = {
      solo: "Solo Speed Round",
      race: "Card Race",
      blitz: "Timed Blitz",
    };
    return {
      type: "state",
      screen: "lobby",
      name,
      mode: selectedMode,
      subtitle: `Mode: ${modeNames[selectedMode] ?? "Match Tap"} • ${getReadyPlayerIds().length} players ready`,
    };
  }

  if (phase === "countdown") {
    return {
      type: "state",
      screen: "countdown",
      name,
      mode: selectedMode,
      subtitle: countdownLabel || "Look at the TV!",
    };
  }

  if (phase === "ended") {
    let title = "Round Over!";
    let subtitle = "Check the TV for the full results!";
    if (lastSummary?.mode === "solo") {
      title = `${lastSummary.player.name} finished!`;
      subtitle = `Time: ${(lastSummary.player.totalMs / 1000).toFixed(2)}s — check the TV for splits!`;
    } else if (lastSummary?.standings) {
      const top = lastSummary.standings.slice(0, 3);
      const me = top.find((p) => p.id === playerId);
      if (me) {
        title =
          me.rank === 1
            ? "🥇 You won!"
            : me.rank === 2
              ? "🥈 2nd Place!"
              : "🥉 3rd Place!";
      }
    }
    return {
      type: "state",
      screen: "ended",
      name,
      mode: selectedMode,
      title,
      subtitle,
    };
  }

  // phase === "playing"
  if (!engine || !engine.players.has(playerId)) {
    return {
      type: "state",
      screen: "spectator",
      name,
      mode: selectedMode,
      title: "Game in progress",
      subtitle: "You'll join automatically next round!",
    };
  }

  const payload = engine.getPlayerCardPayload(playerId);
  if (!payload || !payload.isActive) {
    const soloState = engine.soloPlayerId ? engine.players.get(engine.soloPlayerId) : undefined;
    const cleared =
      soloState && typeof soloState.remaining === "number"
        ? `${engine.deckSize - soloState.remaining} / ${engine.deckSize} cards cleared`
        : "Watch the TV!";
    return {
      type: "state",
      screen: "spectator",
      name,
      mode: engine.mode,
      title: `Watching ${soloState?.name ?? "Player"}`,
      subtitle: cleared,
    };
  }

  if (payload.finished) {
    const medal =
      payload.finishPlace === 1
        ? "🥇 1st Place!"
        : payload.finishPlace === 2
          ? "🥈 2nd Place!"
          : payload.finishPlace === 3
            ? "🥉 3rd Place!"
            : "Finished!";
    const timeStr =
      typeof payload.finishedAt === "number"
        ? `Cleared in ${(payload.finishedAt / 1000).toFixed(2)}s`
        : "Nice job!";
    return {
      type: "state",
      screen: "finished",
      name,
      mode: engine.mode,
      title: medal,
      subtitle: `${timeStr} — waiting for the round to finish.`,
    };
  }

  const enrichedItems = payload.items
    ? payload.items.map((item) => ({
        ...item,
        src: imageById.get(item.imageId)?.src ?? "",
      }))
    : [];

  return {
    type: "state",
    screen: "play",
    name,
    gameId,
    roundId: engine.roundId,
    mode: engine.mode,
    cardId: payload.cardId,
    cardSeq: payload.cardSeq,
    items: enrichedItems,
    remaining: payload.remaining,
    score: payload.score,
    canCycle: payload.canCycle,
    justScored: Boolean(opts.justScored),
    lockoutMs: opts.lockoutMs ?? 0,
  };
}

/**
 * @param {string} playerId
 * @param {{ justScored?: boolean, lockoutMs?: number }} [opts]
 */
function pushPlayerState(playerId, opts = {}) {
  // Only push lobby state once the player has a name
  if (phase === "lobby" && !consoleClient.getPlayerName(playerId)) return;
  consoleClient.send(playerId, buildPlayerState(playerId, opts));
}

/** @param {{ justScoredId?: string }} [opts] */
function pushAllPlayerStates(opts = {}) {
  const targets = new Set(consoleClient.getPlayers());
  if (engine) {
    for (const id of engine.players.keys()) targets.add(id);
  }
  for (const id of targets) {
    pushPlayerState(id, {
      justScored: opts.justScoredId === id,
    });
  }
}

/**
 * @param {ConsoleCardPayload} tvPayload
 * @param {boolean} [animate]
 */
function renderTvCard(tvPayload, animate = true) {
  renderCard(tvCardEl, tvPayload.items, imageById, { interactive: false });
  if (animate) {
    tvCardEl.classList.remove("card-swap");
    void tvCardEl.offsetWidth;
    tvCardEl.classList.add("card-swap");
  }
}

/**
 * @param {string} playerName
 * @param {string} playerColor
 * @param {CatalogImageReference | undefined} image
 */
function showFoundBanner(playerName, playerColor, image) {
  foundPlayerEl.textContent = playerName;
  foundPlayerEl.style.color = playerColor;
  foundBannerEl.style.borderColor = playerColor;
  if (image) {
    foundImgEl.src = image.src;
    foundImgEl.alt = image.name ?? image.id;
  }
  foundBannerEl.classList.add("visible");

  if (foundBannerTimerId) clearTimeout(foundBannerTimerId);
  foundBannerTimerId = setTimeout(() => {
    foundBannerEl.classList.remove("visible");
  }, 1500);
}

function renderLiveStandings() {
  if (!engine) return;
  const standings = engine.getStandings();
  liveStandingsEl.innerHTML = "";

  for (const p of standings) {
    const row = document.createElement("div");
    row.className = "standing-row";
    if (p.finishPlace !== null) row.classList.add("finished");
    if (p.id === lastScoredPlayerId) row.classList.add("just-scored");

    const left = document.createElement("div");
    left.className = "standing-left";

    const dot = document.createElement("span");
    dot.className = "color-dot";
    dot.style.background = p.color;

    const name = document.createElement("span");
    name.className = "standing-name";
    name.textContent = p.name;

    left.appendChild(dot);
    left.appendChild(name);

    const metric = document.createElement("span");
    metric.className = "standing-metric";
    if (engine.mode === "blitz") {
      metric.textContent = `${p.score}`;
    } else if (p.finishPlace !== null) {
      const medal =
        p.finishPlace === 1 ? "🥇" : p.finishPlace === 2 ? "🥈" : "🥉";
      metric.textContent = `${medal} ${formatSplitMs(p.finishedAt ?? 0)}`;
    } else {
      metric.textContent = `${p.remaining} left`;
    }

    row.appendChild(left);
    row.appendChild(metric);
    liveStandingsEl.appendChild(row);
  }
}

function tickLoop() {
  if (phase !== "playing" || !engine) return;

  const now = Date.now();
  const elapsed = Math.max(0, now - engine.startedAt);

  if (engine.mode === "blitz") {
    const remaining = Math.max(0, engine.durationMs - elapsed);
    timerDisplayEl.textContent = formatTimeMs(remaining, remaining >= 60000);
    if (remaining <= 10000 && remaining > 0) {
      audio.startMusic(true); // Speed up music for final 10 seconds!
    }
    const isUrgent = remaining <= 5000 && remaining > 0;
    timerDisplayEl.classList.toggle("urgent", isUrgent);

    if (isUrgent) {
      const secCeil = Math.ceil(remaining / 1000);
      if (secCeil !== lastUrgentSecond) {
        lastUrgentSecond = secCeil;
        audio.playUrgentTick();
      }
    }

    if (remaining <= 0) {
      finishGame(engine.endBlitz(now));
      return;
    }
  } else {
    timerDisplayEl.classList.remove("urgent");
    timerDisplayEl.textContent = formatTimeMs(elapsed, true);
  }

  rafId = requestAnimationFrame(tickLoop);
}

// ---------------- End Screen & Line Graph ----------------

/** @param {GameSummary} summary */
function finishGame(summary) {
  phase = "ended";
  audio.stopMusic();
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (foundBannerTimerId) {
    clearTimeout(foundBannerTimerId);
    foundBannerTimerId = null;
  }
  foundBannerEl.classList.remove("visible");
  tvCardEl.innerHTML = "";
  audio.playFanfare();
  showScreen("ended");

  // Record session high scores for Solo & Race
  const newlyRecordedKey =
    summary.mode === "solo"
      ? `solo:${summary.deckSize}`
      : summary.mode === "race"
        ? `race:${summary.deckSize}`
        : null;

  /** @type {number | null} */
  let newRecordTimestamp = null;
  if (summary.mode === "solo" && newlyRecordedKey) {
    newRecordTimestamp = Date.now();
    recordHighScore(newlyRecordedKey, {
      name: summary.player.name,
      color: summary.player.color,
      timeMs: summary.player.totalMs,
      achievedAt: newRecordTimestamp,
    });
  } else if (summary.mode === "race" && newlyRecordedKey) {
    newRecordTimestamp = Date.now();
    for (const s of summary.standings) {
      if (s.finishedAt !== null) {
        recordHighScore(newlyRecordedKey, {
          name: s.name,
          color: s.color,
          timeMs: s.finishedAt,
          achievedAt: newRecordTimestamp,
        });
      }
    }
  }

  lastSummary = summary;
  // Push clean ended state to every connected phone
  pushAllPlayerStates();

  renderEndScreen(summary, newlyRecordedKey, newRecordTimestamp);
}

/**
 * @param {GameSummary} summary
 * @param {string | null} hsKey
 * @param {number | null} newRecordTimestamp
 */
function renderEndScreen(summary, hsKey, newRecordTimestamp) {
  endContentEl.innerHTML = "";

  if (summary.mode === "solo") {
    const { player, deckSize } = summary;
    endTitleEl.textContent = `⚡ ${player.name}'s Speed Round`;
    endSubtitleEl.textContent = `${deckSize} cards cleared`;

    const splits = player.splits;
    const avgMs =
      splits.length > 0
        ? splits.reduce((acc, s) => acc + s.splitMs, 0) / splits.length
        : 0;
    const minSplit = splits.length > 0 ? Math.min(...splits.map((s) => s.splitMs)) : 0;
    const maxSplit = splits.length > 0 ? Math.max(...splits.map((s) => s.splitMs)) : 0;

    const hero = document.createElement("div");
    hero.className = "solo-hero";
    hero.innerHTML = `
      <div class="solo-big-time">${formatSplitMs(player.totalMs)}</div>
      <div class="solo-meta">
        Average: <strong>${formatSplitMs(avgMs)}</strong> / card
        &nbsp;•&nbsp; Fastest: <strong style="color:#86efac">${formatSplitMs(minSplit)}</strong>
        &nbsp;•&nbsp; Slowest: <strong style="color:#fdba74">${formatSplitMs(maxSplit)}</strong>
      </div>
    `;
    endContentEl.appendChild(hero);

    const grid = document.createElement("div");
    grid.className = "splits-grid";
    splits.forEach((s, idx) => {
      const tile = document.createElement("div");
      tile.className = "split-tile";
      const isFastest = splits.length > 1 && s.splitMs === minSplit;
      const isSlowest = splits.length > 1 && s.splitMs === maxSplit && maxSplit !== minSplit;
      if (isFastest) tile.classList.add("fastest");
      if (isSlowest) tile.classList.add("slowest");

      const badgeText = isFastest
        ? "⚡ Fastest"
        : isSlowest
          ? "🐢 Slowest"
          : `Card #${idx + 1}`;

      tile.innerHTML = `
        <div class="split-img"><img src="${s.image?.src ?? ""}" alt="" /></div>
        <div class="split-time">${formatSplitMs(s.splitMs)}</div>
        <div class="split-badge">${badgeText}</div>
      `;
      grid.appendChild(tile);
    });
    endContentEl.appendChild(grid);

    appendHighScoresPanel(hsKey, `🏆 Session Best — ${deckSize} Cards (Solo)`, newRecordTimestamp);
  } else if (summary.mode === "race") {
    endTitleEl.textContent = "🏁 Card Race Results";
    endSubtitleEl.textContent = `${summary.deckSize} cards per player`;

    appendPodium(summary.standings.slice(0, 3), "race");

    const graphPanel = document.createElement("div");
    graphPanel.className = "graph-panel";
    graphPanel.innerHTML = `
      <div class="panel-title"><span>Cards Left Over Time</span><span>Top 3 highlighted</span></div>
      <canvas id="blitz-chart"></canvas>
      <div id="chart-legend" class="chart-legend"></div>
    `;
    endContentEl.appendChild(graphPanel);

    requestAnimationFrame(() => {
      const chartCanvas = document.getElementById("blitz-chart");
      const legendEl = document.getElementById("chart-legend");
      if (chartCanvas instanceof HTMLCanvasElement) {
        drawProgressLineGraph(chartCanvas, summary.standings, summary.durationMs, {
          direction: "down",
          deckSize: summary.deckSize,
        });
      }
      if (legendEl) {
        legendEl.innerHTML = "";
        for (const s of summary.standings) {
          const item = document.createElement("div");
          item.className = "legend-item";
          const suffix =
            s.finishedAt !== null ? formatSplitMs(s.finishedAt) : `${s.remaining} left`;
          item.innerHTML = `
            <span class="legend-swatch" style="background:${s.color};height:${s.rank <= 3 ? 5 : 3}px"></span>
            <span>#${s.rank} ${escapeHtml(s.name)} (${suffix})</span>
          `;
          legendEl.appendChild(item);
        }
      }
    });

    appendHighScoresPanel(
      hsKey,
      `🏆 Session Fastest Clears — ${summary.deckSize} Cards (Race)`,
      newRecordTimestamp
    );
  } else {
    // Timed Blitz
    endTitleEl.textContent = "⏱️ Timed Blitz Results";
    endSubtitleEl.textContent = `${Math.round(summary.durationMs / 1000)} seconds — cards found over time`;

    appendPodium(summary.standings.slice(0, 3), "blitz");

    const graphPanel = document.createElement("div");
    graphPanel.className = "graph-panel";
    graphPanel.innerHTML = `
      <div class="panel-title"><span>Cards Found Over Time</span><span>Top 3 highlighted</span></div>
      <canvas id="blitz-chart"></canvas>
      <div id="chart-legend" class="chart-legend"></div>
    `;
    endContentEl.appendChild(graphPanel);

    requestAnimationFrame(() => {
      const chartCanvas = document.getElementById("blitz-chart");
      const legendEl = document.getElementById("chart-legend");
      if (chartCanvas instanceof HTMLCanvasElement) {
        drawProgressLineGraph(chartCanvas, summary.standings, summary.durationMs, {
          direction: "up",
        });
      }
      if (legendEl) {
        legendEl.innerHTML = "";
        for (const s of summary.standings) {
          const item = document.createElement("div");
          item.className = "legend-item";
          item.innerHTML = `
            <span class="legend-swatch" style="background:${s.color};height:${s.rank <= 3 ? 5 : 3}px"></span>
            <span>#${s.rank} ${escapeHtml(s.name)} (${s.score})</span>
          `;
          legendEl.appendChild(item);
        }
      }
    });
  }
}

/**
 * @param {StandingGraphEntry[]} topThree
 * @param {"race" | "blitz"} mode
 */
function appendPodium(topThree, mode) {
  const podium = document.createElement("div");
  podium.className = "podium-grid";
  const medals = ["🥇", "🥈", "🥉"];
  topThree.forEach((p, i) => {
    const card = document.createElement("div");
    card.className = `podium-card place-${i + 1}`;
    const statText =
      mode === "race"
        ? typeof p.finishedAt === "number"
          ? formatSplitMs(p.finishedAt)
          : `${p.remaining ?? 0} left`
        : `${p.score} card${p.score === 1 ? "" : "s"}`;
    card.innerHTML = `
      <div class="podium-medal">${medals[i] ?? ""}</div>
      <div>
        <div class="podium-name" style="color:${p.color}">${escapeHtml(p.name)}</div>
        <div class="podium-stat">${statText}</div>
      </div>
    `;
    podium.appendChild(card);
  });
  endContentEl.appendChild(podium);
}

/**
 * @param {string | null} hsKey
 * @param {string} title
 * @param {number | null} newRecordTimestamp
 */
function appendHighScoresPanel(hsKey, title, newRecordTimestamp) {
  const scores = hsKey ? sessionHighScores.get(hsKey) : null;
  if (!scores || scores.length === 0) return;

  const panel = document.createElement("div");
  panel.className = "hs-table-panel";
  panel.innerHTML = `<div class="panel-title"><span>${escapeHtml(title)}</span></div>`;

  const rows = document.createElement("div");
  rows.className = "hs-rows";
  scores.forEach((entry, i) => {
    const r = document.createElement("div");
    r.className = `hs-row${entry.achievedAt === newRecordTimestamp ? " is-new" : ""}`;
    const medal = i === 0 ? "🥇" : i === 1 ? "🥈" : i === 2 ? "🥉" : `#${i + 1}`;
    r.innerHTML = `
      <span>${medal} ${escapeHtml(entry.name)}</span>
      <span style="color:#facc15">${formatSplitMs(entry.timeMs)}</span>
    `;
    rows.appendChild(r);
  });
  panel.appendChild(rows);
  endContentEl.appendChild(panel);
}

/**
 * @param {HTMLCanvasElement} canvas
 * @param {StandingGraphEntry[]} standings
 * @param {number} durationMs
 * @param {{ direction?: "up" | "down", deckSize?: number }} [options]
 */
function drawProgressLineGraph(canvas, standings, durationMs, options = {}) {
  const { direction = "up", deckSize = 5 } = options;
  const isDown = direction === "down";
  const safeDurationMs = Math.max(1000, durationMs || 1000);

  const dpr = window.devicePixelRatio || 1;
  const rect = canvas.getBoundingClientRect();
  const width = Math.max(400, rect.width);
  const height = Math.max(220, rect.height);
  canvas.width = Math.round(width * dpr);
  canvas.height = Math.round(height * dpr);

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.scale(dpr, dpr);

  const padLeft = 48;
  const padRight = 165;
  const padTop = 22;
  const padBottom = 36;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const maxVal = isDown
    ? Math.max(1, deckSize)
    : Math.max(3, ...standings.map((s) => s.score));
  /** @param {TimelinePoint} pt */
  const valueOfPoint = (pt) => (isDown ? Math.max(0, deckSize - pt.score) : pt.score);
  /** @param {number} tMs */
  const xForTime = (tMs) => padLeft + (Math.min(safeDurationMs, tMs) / safeDurationMs) * plotW;
  /** @param {number} val */
  const yForValue = (val) => padTop + plotH - (val / maxVal) * plotH;

  // Gridlines
  ctx.strokeStyle = "rgba(148, 163, 184, 0.16)";
  ctx.lineWidth = 1;
  ctx.fillStyle = "#94a3b8";
  ctx.font = "600 12px system-ui, -apple-system, sans-serif";

  const yStep = maxVal <= 6 ? 1 : maxVal <= 12 ? 2 : Math.ceil(maxVal / 6);
  for (let val = 0; val <= maxVal; val += yStep) {
    const y = yForValue(val);
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(String(val), padLeft - 10, y);
  }
  if (maxVal % yStep !== 0) {
    const y = yForValue(maxVal);
    ctx.beginPath();
    ctx.moveTo(padLeft, y);
    ctx.lineTo(padLeft + plotW, y);
    ctx.stroke();
    ctx.textAlign = "right";
    ctx.textBaseline = "middle";
    ctx.fillText(String(maxVal), padLeft - 10, y);
  }

  const secTotal = Math.max(1, Math.ceil(safeDurationMs / 1000));
  const tickEvery =
    secTotal <= 12
      ? 2
      : secTotal <= 30
        ? 5
        : secTotal <= 60
          ? 10
          : secTotal <= 120
            ? 15
            : 30;
  for (let s = 0; s <= secTotal; s += tickEvery) {
    const x = xForTime(s * 1000);
    ctx.beginPath();
    ctx.moveTo(x, padTop);
    ctx.lineTo(x, padTop + plotH);
    ctx.stroke();
    ctx.textAlign = "center";
    ctx.textBaseline = "top";
    ctx.fillText(`${s}s`, x, padTop + plotH + 10);
  }

  // Draw bottom ranks first so Top 3 sit cleanly on top
  const drawOrder = [...standings].reverse();
  for (const player of drawOrder) {
    const isTop3 = player.rank <= 3;
    const pts = player.timeline;
    if (!pts || pts.length === 0) continue;

    ctx.save();
    ctx.strokeStyle = player.color;
    ctx.globalAlpha = isTop3 ? 1 : 0.45;
    ctx.lineWidth = isTop3 ? 4 : 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (isTop3) {
      ctx.shadowColor = player.color;
      ctx.shadowBlur = 10;
    }

    // Step-after curve (flat until next match, then crisp step up or down)
    ctx.beginPath();
    ctx.moveTo(xForTime(pts[0].tMs), yForValue(valueOfPoint(pts[0])));
    for (let i = 1; i < pts.length; i++) {
      const prevY = yForValue(valueOfPoint(pts[i - 1]));
      const nextX = xForTime(pts[i].tMs);
      const nextY = yForValue(valueOfPoint(pts[i]));
      ctx.lineTo(nextX, prevY);
      ctx.lineTo(nextX, nextY);
    }
    const endT =
      isDown && typeof player.finishedAt === "number" ? player.finishedAt : safeDurationMs;
    const endVal = valueOfPoint(pts[pts.length - 1]);
    ctx.lineTo(xForTime(endT), yForValue(endVal));
    ctx.stroke();

    // Score dots for Top 3
    if (isTop3) {
      ctx.fillStyle = player.color;
      for (let i = 1; i < pts.length; i++) {
        if (pts[i].score > pts[i - 1].score) {
          const isFinishDot = isDown && valueOfPoint(pts[i]) === 0;
          ctx.beginPath();
          ctx.arc(
            xForTime(pts[i].tMs),
            yForValue(valueOfPoint(pts[i])),
            isFinishDot ? 5.5 : 4.2,
            0,
            Math.PI * 2
          );
          ctx.fill();
        }
      }
    }
    ctx.restore();
  }

  // De-overlapped right-edge labels for Top 3 (or all if <= 5 players)
  const labelPlayers = standings.slice(0, standings.length <= 5 ? standings.length : 3);
  const labelItems = labelPlayers
    .map((p) => ({
      player: p,
      y: yForValue(isDown ? (p.remaining ?? 0) : p.score),
    }))
    .sort((a, b) => a.y - b.y || a.player.rank - b.player.rank);

  const minGap = 20;
  const minY = padTop + 8;
  const maxY = padTop + plotH - 8;
  for (let i = 1; i < labelItems.length; i++) {
    if (labelItems[i].y - labelItems[i - 1].y < minGap) {
      labelItems[i].y = labelItems[i - 1].y + minGap;
    }
  }
  // If labels pushed past the bottom (common when Top 3 all finish at 0), shift cleanly upward
  if (labelItems.length > 0 && labelItems[labelItems.length - 1].y > maxY) {
    labelItems[labelItems.length - 1].y = maxY;
    for (let i = labelItems.length - 2; i >= 0; i--) {
      if (labelItems[i + 1].y - labelItems[i].y < minGap) {
        labelItems[i].y = labelItems[i + 1].y - minGap;
      }
    }
  }

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  for (const item of labelItems) {
    const { player, y } = item;
    const medal =
      player.rank === 1 ? "🥇" : player.rank === 2 ? "🥈" : player.rank === 3 ? "🥉" : `#${player.rank}`;
    ctx.font = player.rank <= 3
      ? "800 13px system-ui, -apple-system, sans-serif"
      : "600 12px system-ui, -apple-system, sans-serif";
    ctx.fillStyle = player.color;
    const clampedY = Math.max(minY, Math.min(maxY, y));
    const statLabel = isDown
      ? typeof player.finishedAt === "number"
        ? formatSplitMs(player.finishedAt)
        : `${player.remaining ?? 0} left`
      : String(player.score);
    ctx.fillText(`${medal} ${player.name} (${statLabel})`, padLeft + plotW + 10, clampedY);
  }
}

function returnToLobby() {
  audio.stopMusic();
  if (rafId) cancelAnimationFrame(rafId);
  if (countdownTimerId) clearTimeout(countdownTimerId);
  if (foundBannerTimerId) clearTimeout(foundBannerTimerId);
  rafId = null;
  countdownTimerId = null;
  engine = null;
  phase = "lobby";
  countdownOverlay.classList.add("hidden");
  foundBannerEl.classList.remove("visible");
  showScreen("lobby");
  updateLobbyUI();
}

// ---------------- Console Events ----------------

startButton.addEventListener("click", () => startGameWithCountdown());
abortButton.addEventListener("click", () => returnToLobby());
endLobbyButton.addEventListener("click", () => returnToLobby());
playAgainButton.addEventListener("click", () => startGameWithCountdown());

function syncMusicToggleButtons() {
  const muted = audio.isMusicMuted();
  for (const btn of musicToggleButtons) {
    btn.textContent = muted ? "🔇 Music: Off" : "🎵 Music: On";
  }
}

for (const btn of musicToggleButtons) {
  btn.addEventListener("click", () => {
    audio.unlock();
    audio.toggleMusicMute();
    syncMusicToggleButtons();
  });
}

consoleClient.onPlayerJoin((playerId, name) => {
  getPlayerColor(playerId);
  sendCatalogTo(playerId);

  if (phase === "lobby") {
    updateLobbyUI();
  } else if (name || (engine && engine.players.has(playerId))) {
    pushPlayerState(playerId);
  }
});

consoleClient.onPlayerNameChange((playerId) => {
  getPlayerColor(playerId);
  sendCatalogTo(playerId);
  if (phase === "lobby") {
    updateLobbyUI();
  } else {
    pushPlayerState(playerId);
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  sendCatalogTo(playerId);
  if (phase === "lobby") {
    updateLobbyUI();
  } else {
    pushPlayerState(playerId);
  }
});

consoleClient.onPlayerLeave((playerId) => {
  playerPreloadState.delete(playerId);
  if (selectedSoloPlayerId === playerId) {
    selectedSoloPlayerId = null;
  }
  if (phase === "lobby") updateLobbyUI();
});

consoleClient.onMessage((playerId, payload) => {
  if (!payload || typeof payload !== "object") return;

  if (payload.type === "preload_progress") {
    playerPreloadState.set(playerId, {
      loaded: Number(payload.loaded) || 0,
      total: Number(payload.total) || 0,
      ready: Boolean(payload.ready),
    });
    if (phase === "lobby") updateLobbyUI();
    return;
  }

  if (phase !== "playing" || !engine) {
    if (payload.type === "guess" || payload.type === "cycle") {
      pushPlayerState(playerId);
    }
    return;
  }

  if (payload.type === "guess") {
    const result = engine.submitGuess(
      playerId,
      payload.imageId,
      payload.roundId,
      Date.now()
    );

    if (result.status === "wrong") {
      pushPlayerState(playerId, { lockoutMs: result.lockoutMs });
      return;
    }

    if (result.status === "locked") {
      pushPlayerState(playerId, { lockoutMs: result.remainingMs ?? 1000 });
      return;
    }

    if (result.status === "stale" || result.status === "ignored") {
      pushPlayerState(playerId);
      return;
    }

    if (result.status === "match") {
      audio.playDing();
      lastScoredPlayerId = playerId;
      if (lastScoredClearTimer) clearTimeout(lastScoredClearTimer);
      lastScoredClearTimer = setTimeout(() => {
        lastScoredPlayerId = null;
        renderLiveStandings();
      }, 650);

      showFoundBanner(result.playerName, result.playerColor, result.image);
      consoleClient.broadcast({
        type: "found_flash",
        playerId: result.playerId,
        playerName: result.playerName,
        playerColor: result.playerColor,
        imageId: result.imageId,
        imageSrc: result.image?.src ?? "",
      });
      renderTvCard(result.tvCard, true);
      renderLiveStandings();

      if (result.gameFinished) {
        finishGame(engine.getSummary());
        return;
      }

      // Speed up music when anyone is down to their final card in Solo or Race!
      if (engine.mode !== "blitz") {
        const someoneOnLastCard = [...engine.players.values()].some(
          (p) => p.isActive && p.finishedAt === null && p.remaining === 1
        );
        if (someoneOnLastCard) {
          audio.startMusic(true);
        }
      }

      // One authoritative snapshot to every phone: scorer gets new card, others sync roundId with 0 DOM flicker
      pushAllPlayerStates({ justScoredId: playerId });
      return;
    }

    if (result.status === "ended") {
      finishGame(engine.getSummary());
    }
    return;
  }

  if (payload.type === "cycle") {
    engine.cycleCard(playerId, Date.now());
    pushPlayerState(playerId);
  }
});

// Boot
showScreen("lobby");
renderModeConfig();
loadImageCatalog();
