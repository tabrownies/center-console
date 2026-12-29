import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  CONFIG,
  PLAYER_COLORS,
  SPECTRUM_PAIRS,
  countWords,
  scoreGuess,
} from "./config.js";
import { drawWheel } from "./wheel.js";
import { createSamePageAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").PlayerGuess} PlayerGuess
 * @typedef {import("../types.js").RoundEntry} RoundEntry
 * @typedef {import("../types.js").ScreenName} ScreenName
 * @typedef {import("../types.js").SpectrumPair} SpectrumPair
 * @typedef {import("../types.js").StandingRow} StandingRow
 * @typedef {import("../types.js").TurnResult} TurnResult
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createSamePageAudio(consoleClient.audio);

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
 * @param {HTMLCanvasElement} canvas
 * @returns {CanvasRenderingContext2D}
 */
function requireCanvasContext(canvas) {
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error(`Unable to create 2D context for canvas #${canvas.id}`);
  }
  return context;
}

const roundBadge = requireElement("round-badge");
const timerBadge = requireElement("timer-badge");
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const lobbyPlayersElement = requireElement("lobby-players");
const startButton = /** @type {HTMLButtonElement} */ (
  requireElement("start-button")
);
const introSkipButton = /** @type {HTMLButtonElement} */ (
  requireElement("intro-skip-button")
);
const writeHeading = requireElement("write-heading");
const writeStatusElement = requireElement("write-status");
const skipWriteButton = /** @type {HTMLButtonElement} */ (
  requireElement("skip-write-button")
);
const clueAuthorElement = requireElement("clue-author");
const clueTextElement = requireElement("clue-text");
const wheelCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("wheel-canvas")
);
const wheelContext = requireCanvasContext(wheelCanvas);
const guessStatusElement = requireElement("guess-status");
const revealResultsElement = requireElement("reveal-results");
const wheelActionButton = /** @type {HTMLButtonElement} */ (
  requireElement("wheel-action-button")
);
const scoresTitle = requireElement("scores-title");
const scoresSubtitle = requireElement("scores-subtitle");
const leaderboardElement = requireElement("leaderboard");
const scoresNextButton = /** @type {HTMLButtonElement} */ (
  requireElement("scores-next-button")
);

/** @type {Record<ScreenName, HTMLElement>} */
const screens = {
  lobby: requireElement("screen-lobby"),
  intro: requireElement("screen-intro"),
  write: requireElement("screen-write"),
  wheel: requireElement("screen-wheel"),
  scores: requireElement("screen-scores"),
};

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

/** @returns {string[]} */
function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter((playerId) => Boolean(consoleClient.getPlayerName(playerId)));
}

// Match state
/** @type {GamePhase} */
let phase = "lobby";
/** @type {string[]} */
let activePlayerIds = [];
/** @type {Map<string, number>} */
let scores = new Map();
/** @type {SpectrumPair[]} */
let spectrumDeck = [];
let currentRound = 0;

// Round data
/** @type {RoundEntry[]} */
let roundEntries = [];
let currentTurnIndex = 0;
/** @type {Map<string, PlayerGuess>} */
let currentGuesses = new Map();
/** @type {TurnResult | null} */
let lastTurnResult = null;

// Timers & reveal animation
let phaseTimer = 0;
let lastTickSecond = -1;
let revealProgress = 0;

/** @param {ScreenName} name */
function showScreen(name) {
  for (const [key, element] of Object.entries(screens)) {
    element.classList.toggle("active", key === name);
  }
}

/**
 * @template T
 * @param {readonly T[]} items
 * @returns {T[]}
 */
function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** @returns {SpectrumPair} */
function drawSpectrumPair() {
  if (spectrumDeck.length === 0) {
    spectrumDeck = shuffle(SPECTRUM_PAIRS);
  }
  const pair = spectrumDeck.pop();
  if (!pair) {
    throw new Error("SPECTRUM_PAIRS is empty");
  }
  return pair;
}

/**
 * @param {number} value
 * @returns {string}
 */
function formatScore(value) {
  return Number.isInteger(value) ? String(value) : value.toFixed(1);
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

  startButton.disabled = readyIds.length < 3;
  if (phase === "lobby") {
    roundBadge.textContent = `Lobby (${readyIds.length} ready)`;
    const lobbyPlayers = readyIds.map((playerId) => ({
      name: consoleClient.getPlayerName(playerId) || playerId,
      color: getPlayerColor(playerId),
    }));
    for (const playerId of readyIds) {
      consoleClient.send(playerId, {
        type: "lobby_state",
        players: lobbyPlayers,
      });
    }
  }
}

/** @param {string} playerId */
function sendPlayerPhaseState(playerId) {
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

  const color = getPlayerColor(playerId);
  const name = consoleClient.getPlayerName(playerId) || playerId;
  const totalScore = scores.get(playerId) ?? 0;

  if (phase === "intro") {
    consoleClient.send(playerId, {
      type: "intro",
      totalScore,
      color,
      name,
    });
    return;
  }

  if (phase === "write") {
    const entry = roundEntries.find((item) => item.playerId === playerId);
    if (!entry) return;
    consoleClient.send(playerId, {
      type: "write_clue",
      round: currentRound,
      totalRounds: CONFIG.totalRounds,
      leftLabel: entry.pair[0],
      rightLabel: entry.pair[1],
      target: entry.target,
      maxWords: CONFIG.maxClueWords,
      submitted: entry.clue !== null,
      clue: entry.clue ?? "",
      totalScore,
      color,
      name,
    });
    return;
  }

  const currentEntry = roundEntries[currentTurnIndex];

  if (phase === "guess" && currentEntry) {
    const isAuthor = currentEntry.playerId === playerId;
    if (isAuthor) {
      consoleClient.send(playerId, {
        type: "watching_own_clue",
        round: currentRound,
        leftLabel: currentEntry.pair[0],
        rightLabel: currentEntry.pair[1],
        target: currentEntry.target,
        clue: currentEntry.clue ?? "",
        totalScore,
        color,
        name,
      });
    } else {
      const existing = currentGuesses.get(playerId);
      consoleClient.send(playerId, {
        type: "guess_clue",
        round: currentRound,
        authorName: consoleClient.getPlayerName(currentEntry.playerId) || "Player",
        authorColor: getPlayerColor(currentEntry.playerId),
        leftLabel: currentEntry.pair[0],
        rightLabel: currentEntry.pair[1],
        clue: currentEntry.clue ?? "",
        guess: existing?.value ?? 50,
        locked: Boolean(existing?.locked),
        totalScore,
        color,
        name,
      });
    }
    return;
  }

  if (phase === "reveal" && currentEntry && lastTurnResult) {
    const isAuthor = currentEntry.playerId === playerId;
    const earned = isAuthor
      ? lastTurnResult.authorPoints
      : (lastTurnResult.guesserScores.get(playerId) ?? 0);
    consoleClient.send(playerId, {
      type: "reveal_result",
      isAuthor,
      earned,
      guesserSum: lastTurnResult.sumPoints,
      guesserCount: lastTurnResult.guesserCount,
      totalScore: scores.get(playerId) ?? 0,
      color,
      name,
    });
    return;
  }

  if (phase === "round_scores" || phase === "final") {
    const sorted = getSortedStandings();
    const rank = sorted.findIndex((row) => row.playerId === playerId) + 1;
    consoleClient.send(playerId, {
      type: "standings",
      isFinal: phase === "final",
      round: currentRound,
      totalRounds: CONFIG.totalRounds,
      rank,
      totalScore: scores.get(playerId) ?? 0,
      color,
      name,
    });
  }
}

function broadcastActiveStates() {
  for (const playerId of activePlayerIds) {
    sendPlayerPhaseState(playerId);
  }
}

// ======================== GAME LIFECYCLE ========================

function startMatch() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 3) return;

  consoleClient.setQueuePolicy("locked");
  activePlayerIds = [...readyIds];
  scores = new Map(activePlayerIds.map((id) => [id, 0]));
  spectrumDeck = shuffle(SPECTRUM_PAIRS);
  currentRound = 0;

  // Tell any connected non-ready phones to wait
  for (const playerId of consoleClient.getPlayers()) {
    if (!activePlayerIds.includes(playerId)) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }

  // Show brief How to Play intro before Round 1 (stays until host clicks Start Round 1)
  audio.unlock();
  audio.startMusic();
  phase = "intro";
  phaseTimer = 0;
  roundBadge.textContent = "How to Play";
  timerBadge.classList.add("hidden");
  showScreen("intro");
  broadcastActiveStates();
}

function startNextRound() {
  currentRound++;
  if (currentRound > CONFIG.totalRounds) {
    showStandings(true);
    return;
  }

  phase = "write";
  phaseTimer = CONFIG.writeSeconds;
  lastTickSecond = -1;
  audio.playPhaseChime();
  roundEntries = shuffle(activePlayerIds).map((playerId) => ({
    playerId,
    pair: drawSpectrumPair(),
    target:
      CONFIG.targetMin +
      Math.floor(Math.random() * (CONFIG.targetMax - CONFIG.targetMin + 1)),
    clue: null,
  }));

  roundBadge.textContent = `Round ${currentRound} of ${CONFIG.totalRounds}`;
  timerBadge.classList.remove("hidden");
  writeHeading.textContent = `Round ${currentRound} — Write Your Clues!`;
  showScreen("write");
  renderWriteStatus();
  broadcastActiveStates();
}

function renderWriteStatus() {
  writeStatusElement.innerHTML = roundEntries
    .map((entry) => {
      const name = escapeHtml(consoleClient.getPlayerName(entry.playerId) || entry.playerId);
      const color = getPlayerColor(entry.playerId);
      const done = entry.clue !== null;
      return `<span class="pill ${done ? "done" : ""}" style="border-color: ${color};">${done ? "✓ " : ""}${name}</span>`;
    })
    .join("");
}

function finishWritePhase() {
  roundEntries = roundEntries.filter((entry) => entry.clue !== null);
  if (roundEntries.length === 0) {
    showStandings(currentRound >= CONFIG.totalRounds);
    return;
  }
  currentTurnIndex = 0;
  startGuessTurn();
}

function startGuessTurn() {
  const entry = roundEntries[currentTurnIndex];
  if (!entry) {
    showStandings(currentRound >= CONFIG.totalRounds);
    return;
  }

  phase = "guess";
  phaseTimer = CONFIG.guessSeconds;
  lastTickSecond = -1;
  revealProgress = 0;
  audio.playPhaseChime();
  currentGuesses = new Map();
  lastTurnResult = null;

  const authorName = consoleClient.getPlayerName(entry.playerId) || entry.playerId;
  const authorColor = getPlayerColor(entry.playerId);

  roundBadge.textContent = `Round ${currentRound}/${CONFIG.totalRounds} · Clue ${currentTurnIndex + 1}/${roundEntries.length}`;
  timerBadge.classList.remove("hidden");
  clueAuthorElement.innerHTML = `<span style="color: ${authorColor};">${escapeHtml(authorName)}</span>'s clue`;
  clueTextElement.textContent = `"${entry.clue}"`;
  revealResultsElement.innerHTML = "";
  wheelActionButton.textContent = "Reveal Now";
  wheelActionButton.className = "secondary";

  showScreen("wheel");
  renderGuessStatus();
  broadcastActiveStates();
}

function getGuessersForCurrentTurn() {
  const entry = roundEntries[currentTurnIndex];
  if (!entry) return [];
  return activePlayerIds.filter((id) => id !== entry.playerId);
}

function renderGuessStatus() {
  const guessers = getGuessersForCurrentTurn();
  const lockedCount = guessers.filter(
    (playerId) => currentGuesses.get(playerId)?.locked
  ).length;
  guessStatusElement.innerHTML = `<span class="subtitle">${lockedCount} / ${guessers.length} guesses locked in</span>`;
}

function startReveal() {
  const entry = roundEntries[currentTurnIndex];
  if (!entry || phase !== "guess") return;

  phase = "reveal";
  phaseTimer = CONFIG.revealSeconds;
  revealProgress = 0;
  timerBadge.classList.remove("hidden");

  const guessers = getGuessersForCurrentTurn();
  /** @type {Map<string, number>} */
  const guesserScores = new Map();
  let sumPoints = 0;

  for (const playerId of guessers) {
    const guessValue = currentGuesses.get(playerId)?.value ?? 50;
    const points = scoreGuess(guessValue, entry.target);
    guesserScores.set(playerId, points);
    sumPoints += points;
    scores.set(playerId, (scores.get(playerId) ?? 0) + points);
  }

  const authorPoints =
    guessers.length > 0
      ? Math.round((sumPoints / guessers.length) * 10) / 10
      : 0;
  scores.set(
    entry.playerId,
    Math.round(((scores.get(entry.playerId) ?? 0) + authorPoints) * 10) / 10
  );

  lastTurnResult = {
    authorPoints,
    guesserScores,
    sumPoints,
    guesserCount: guessers.length,
  };

  guessStatusElement.innerHTML = "";
  revealResultsElement.innerHTML = "";
  const authorName = escapeHtml(
    consoleClient.getPlayerName(entry.playerId) || entry.playerId
  );
  const authorColor = getPlayerColor(entry.playerId);
  clueAuthorElement.innerHTML = `<span style="color: ${authorColor};">${authorName}</span>'s clue <span class="pts-badge pts-avg" style="margin-left: 8px;">+${formatScore(authorPoints)} pts for ${authorName}</span>`;

  const isLastClue = currentTurnIndex >= roundEntries.length - 1;
  wheelActionButton.textContent = isLastClue
    ? currentRound >= CONFIG.totalRounds
      ? "Final Scores"
      : "Round Standings"
    : "Next Clue";
  wheelActionButton.className = "";

  const maxEarned = Math.max(0, ...guesserScores.values());
  audio.playReveal(maxEarned);
  broadcastActiveStates();
}

/** @returns {StandingRow[]} */
function getSortedStandings() {
  return activePlayerIds
    .map((playerId) => ({
      playerId,
      name: consoleClient.getPlayerName(playerId) || playerId,
      color: getPlayerColor(playerId),
      score: scores.get(playerId) ?? 0,
    }))
    .sort((a, b) => b.score - a.score);
}

function advanceAfterReveal() {
  if (phase !== "reveal") return;
  currentTurnIndex++;
  if (currentTurnIndex < roundEntries.length) {
    startGuessTurn();
  } else {
    showStandings(currentRound >= CONFIG.totalRounds);
  }
}

/** @param {boolean} isFinal */
function showStandings(isFinal) {
  phase = isFinal ? "final" : "round_scores";
  if (isFinal) {
    consoleClient.setQueuePolicy("open");
    phaseTimer = 0;
    timerBadge.classList.add("hidden");
  } else {
    phaseTimer = CONFIG.standingsSeconds;
    timerBadge.classList.remove("hidden");
  }

  const sorted = getSortedStandings();
  if (isFinal) {
    const topScore = sorted[0]?.score ?? 0;
    const winners = sorted
      .filter((row) => row.score === topScore)
      .map((row) => row.name);
    roundBadge.textContent = "Final Results";
    scoresTitle.textContent =
      winners.length > 1
        ? `Tie: ${winners.join(" & ")}!`
        : `${winners[0]} Wins!`;
    scoresSubtitle.textContent = `After ${CONFIG.totalRounds} rounds of Same Page`;
    scoresNextButton.textContent = "Play Again";
  } else {
    roundBadge.textContent = `After Round ${currentRound} of ${CONFIG.totalRounds}`;
    scoresTitle.textContent = `Round ${currentRound} Standings`;
    scoresSubtitle.textContent = `${CONFIG.totalRounds - currentRound} round${CONFIG.totalRounds - currentRound === 1 ? "" : "s"} to go`;
    scoresNextButton.textContent = `Start Round ${currentRound + 1}`;
  }

  leaderboardElement.classList.toggle("two-col", sorted.length > 6);
  leaderboardElement.innerHTML = sorted
    .map(
      (row, index) => `
      <div class="leader-row ${index === 0 ? "first" : ""}" style="border-color: ${index === 0 ? "#facc15" : row.color};">
        <span>#${index + 1}</span>
        <span class="leader-name">${escapeHtml(row.name)}</span>
        <span class="leader-score">${formatScore(row.score)} pts</span>
      </div>`
    )
    .join("");

  showScreen("scores");
  if (isFinal) {
    audio.stopMusic();
    audio.playWinFanfare();
  } else {
    audio.playPhaseChime();
  }
  broadcastActiveStates();
}

// ======================== BUTTON HANDLERS ========================

startButton.addEventListener("click", startMatch);

introSkipButton.addEventListener("click", () => {
  if (phase === "intro") startNextRound();
});

skipWriteButton.addEventListener("click", () => {
  if (phase === "write") finishWritePhase();
});

wheelActionButton.addEventListener("click", () => {
  if (phase === "guess") {
    startReveal();
  } else if (phase === "reveal") {
    advanceAfterReveal();
  }
});

function returnToLobby() {
  audio.stopMusic();
  consoleClient.setQueuePolicy("open");
  phase = "lobby";
  phaseTimer = 0;
  activePlayerIds = [];
  roundEntries = [];
  currentGuesses = new Map();
  lastTurnResult = null;
  timerBadge.classList.add("hidden");
  showScreen("lobby");
  updateLobbyUI();
}

scoresNextButton.addEventListener("click", () => {
  if (phase === "round_scores") {
    startNextRound();
  } else if (phase === "final") {
    returnToLobby();
  }
});

// ======================== SDK EVENTS ========================

consoleClient.onPlayerJoin((playerId) => {
  sendPlayerPhaseState(playerId);
  if (phase === "lobby") updateLobbyUI();
});

consoleClient.onPlayerNameChange((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else {
    sendPlayerPhaseState(playerId);
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  sendPlayerPhaseState(playerId);
});

consoleClient.onPlayerLeave(() => {
  if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onMainControllerMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "host_action") {
    if (message.action === "start_game") {
      if (phase === "lobby") {
        startMatch();
      } else if (phase === "final") {
        returnToLobby();
      }
      return;
    }
    if (message.action === "return_to_lobby") {
      if (phase !== "lobby") {
        returnToLobby();
      }
      return;
    }
    if (message.action === "advance_phase") {
      if (phase === "intro") {
        startNextRound();
      } else if (phase === "write") {
        finishWritePhase();
      } else if (phase === "guess") {
        startReveal();
      } else if (phase === "reveal") {
        advanceAfterReveal();
      } else if (phase === "round_scores") {
        startNextRound();
      }
    }
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!message || typeof message !== "object") return;

  if (
    message.type === "submit_clue" &&
    phase === "write" &&
    typeof message.clue === "string"
  ) {
    const entry = roundEntries.find((item) => item.playerId === playerId);
    const cleaned = message.clue.trim().replace(/\s+/g, " ");
    const words = countWords(cleaned);
    if (!entry || words < 1 || words > CONFIG.maxClueWords) return;

    entry.clue = cleaned;
    audio.playLockIn();
    renderWriteStatus();
    sendPlayerPhaseState(playerId);

    if (roundEntries.every((item) => item.clue !== null)) {
      finishWritePhase();
    }
    return;
  }

  if (
    (message.type === "draft_guess" || message.type === "submit_guess") &&
    phase === "guess" &&
    typeof message.value === "number"
  ) {
    const entry = roundEntries[currentTurnIndex];
    if (!entry || entry.playerId === playerId) return;
    if (!activePlayerIds.includes(playerId)) return;

    const clamped = Math.max(0, Math.min(100, message.value));
    const existing = currentGuesses.get(playerId);
    if (existing?.locked) return;

    const locked = message.type === "submit_guess";
    currentGuesses.set(playerId, { value: clamped, locked });

    if (locked) {
      audio.playLockIn();
      renderGuessStatus();
      sendPlayerPhaseState(playerId);
      const guessers = getGuessersForCurrentTurn();
      if (guessers.every((id) => currentGuesses.get(id)?.locked)) {
        startReveal();
      }
    }
  }
});

// ======================== ANIMATION & TIMER LOOP ========================

let lastTimestamp = performance.now();

/** @param {number} timestamp */
function loop(timestamp) {
  const deltaSeconds = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  if (
    phase === "write" ||
    phase === "guess" ||
    phase === "reveal" ||
    phase === "round_scores"
  ) {
    phaseTimer = Math.max(0, phaseTimer - deltaSeconds);
    const secondsLeft = Math.ceil(phaseTimer);
    timerBadge.textContent = `${secondsLeft}s`;
    if (
      (phase === "write" || phase === "guess") &&
      secondsLeft <= 10 &&
      secondsLeft > 0 &&
      secondsLeft !== lastTickSecond
    ) {
      lastTickSecond = secondsLeft;
      audio.playTimerTick(secondsLeft <= 3);
    }
    if (phaseTimer <= 0) {
      if (phase === "write") finishWritePhase();
      else if (phase === "guess") startReveal();
      else if (phase === "reveal") advanceAfterReveal();
      else if (phase === "round_scores") startNextRound();
    }
  }

  if (phase === "guess" || phase === "reveal") {
    const entry = roundEntries[currentTurnIndex];
    if (entry) {
      if (phase === "reveal" && revealProgress < 1) {
        revealProgress = Math.min(1, revealProgress + deltaSeconds / 0.85);
      }
      const easedReveal = 1 - Math.pow(1 - revealProgress, 3);
      const needles =
        phase === "reveal"
          ? getGuessersForCurrentTurn().map((playerId) => {
              const name = consoleClient.getPlayerName(playerId) || playerId;
              const earned = lastTurnResult?.guesserScores.get(playerId) ?? 0;
              return {
                value: currentGuesses.get(playerId)?.value ?? 50,
                color: getPlayerColor(playerId),
                label: earned > 0 ? `${name} +${earned}` : name,
              };
            })
          : [];

      drawWheel(wheelContext, {
        target: entry.target,
        revealProgress: phase === "reveal" ? easedReveal : 0,
        needles,
        leftLabel: entry.pair[0],
        rightLabel: entry.pair[1],
      });
    }
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
