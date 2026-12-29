import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  DEFAULT_WIN_SCORE,
  EnginePhaseValue,
  LastWordEngine,
  MAXIMUM_PLAYERS,
} from "./engine.js";
import { createPromptDeck } from "./prompts.js";
import { createLastWordAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").ChallengeOutcome} ChallengeOutcome
 * @typedef {import("../types.js").EnginePlayer} EnginePlayer
 * @typedef {import("../types.js").ScreenPhase} ScreenPhase
 */

const PLAYER_COLORS = [
  "#e84848",
  "#f27427",
  "#eab308",
  "#14b8a6",
  "#38bdf8",
  "#84cc16",
  "#f43f5e",
  "#a855f7",
  "#fb923c",
  "#2dd4bf",
  "#818cf8",
  "#ec4899",
];

const MINIMUM_PLAYERS = 2;
const ALLOWED_WIN_SCORES = [15, 20, 25];
const CONTROLLER_SYNC_INTERVAL_MILLISECONDS = 220;
const MAXIMUM_DELTA_SECONDS = 0.1;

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

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createLastWordAudio(consoleClient.audio);
const promptDeck = createPromptDeck();

// Screens
const lobbyScreen = requireElement("lobby-screen");
const playScreen = requireElement("play-screen");
const endScreen = requireElement("end-screen");
const challengeOverlay = requireElement("challenge-overlay");
const verdictToast = requireElement("verdict-toast");

// Lobby DOM
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-image"));
const joinUrlLabel = requireElement("join-url-label");
const playerCountBadge = requireElement("player-count-badge");
const lobbyPlayersElement = requireElement("lobby-players");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const muteButton = /** @type {HTMLButtonElement} */ (requireElement("mute-button"));
const launcherButton = /** @type {HTMLButtonElement} */ (requireElement("launcher-button"));
const goalButtons = Array.from(document.querySelectorAll(".goal-option"));

// Play DOM
const roundPill = requireElement("round-pill");
const categoryText = requireElement("category-text");
const skipCategoryButton = /** @type {HTMLButtonElement} */ (requireElement("skip-category-button"));
const playLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("play-lobby-button"));
const answerSpotlight = requireElement("answer-spotlight");
const latestWordText = requireElement("latest-word-text");
const lockoutBadge = requireElement("lockout-badge");
const holderPill = requireElement("holder-pill");
const holderDot = requireElement("holder-dot");
const holderName = requireElement("holder-name");
const finishTag = requireElement("finish-tag");
const barsRow = requireElement("bars-row");
const historyChips = requireElement("history-chips");

// Challenge Modal DOM
const challengeQuestionText = requireElement("challenge-question-text");
const challengeWordDisplay = requireElement("challenge-word-display");
const challengeMeta = requireElement("challenge-meta");
const challengeVotesPill = requireElement("challenge-votes-pill");
const challengeTimerPill = requireElement("challenge-timer-pill");

// Round Over DOM
const winnerNameElement = requireElement("winner-name");
const winnerSubtitleElement = requireElement("winner-subtitle");
const standingsCard = requireElement("standings-card");
const nextRoundButton = /** @type {HTMLButtonElement} */ (requireElement("next-round-button"));
const endLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("end-lobby-button"));

qrImage.src = consoleClient.qrCodeUrl;

// Persistent session state
/** @type {Map<string, { id: string; name: string; color: string; roundWins: number }>} */
const sessionPlayers = new Map();
/** @type {Map<string, { id: string; name: string }>} */
const waitingPlayers = new Map();
let nextColorIndex = 0;
let selectedWinScore = DEFAULT_WIN_SCORE;
let roundCounter = 0;
/** @type {LastWordEngine | null} */
let engine = null;
/** @type {Map<string, { column: HTMLElement; fill: HTMLElement; scoreBadge: HTMLElement; deltaTag: HTMLElement; winsMeta: HTMLElement }>} */
let barElementsByPlayerId = new Map();
let lastRenderedWordId = 0;
let lastRenderedHistoryLength = -1;
let lastFrameTimestamp = 0;
let lastControllerSyncTimestamp = 0;
let lastDangerWholeSecond = -1;
let lastLockoutWholeSecond = -1;
/** @type {ReturnType<typeof setTimeout> | null} */
let verdictToastTimer = null;

/**
 * Subscribe to join URL and QR code updates from the SDK.
 */
function subscribeToJoinInformation() {
  consoleClient.onJoinInfoChange((joinInformation) => {
    qrImage.src = joinInformation.qrCodeUrl;
    joinUrlLabel.textContent = joinInformation.joinUrl ?? window.location.origin;
  });
}

/**
 * Pick an unused player color when available so all 12 seats stay visually distinct.
 * @returns {string}
 */
function pickAvailablePlayerColor() {
  const usedColors = new Set(
    Array.from(sessionPlayers.values(), (player) => player.color)
  );
  const unusedColor = PLAYER_COLORS.find((color) => !usedColors.has(color));
  if (unusedColor) {
    return unusedColor;
  }
  const color = PLAYER_COLORS[nextColorIndex % PLAYER_COLORS.length];
  nextColorIndex += 1;
  return color;
}

/**
 * Register or update a connected player, enforcing the 12-player maximum.
 * Overflow players (13+) are placed in `waitingPlayers` until a seat opens.
 * @param {string} playerId
 * @param {string} playerName
 */
function registerOrUpdatePlayer(playerId, playerName) {
  const existing = sessionPlayers.get(playerId);
  if (existing) {
    existing.name = playerName;
    if (engine) {
      const enginePlayer = engine.findPlayer(playerId);
      if (enginePlayer) {
        enginePlayer.name = playerName;
      }
    }
    return existing;
  }

  if (sessionPlayers.size >= MAXIMUM_PLAYERS) {
    waitingPlayers.set(playerId, { id: playerId, name: playerName });
    return null;
  }

  waitingPlayers.delete(playerId);
  const color = pickAvailablePlayerColor();
  const record = { id: playerId, name: playerName, color, roundWins: 0 };
  sessionPlayers.set(playerId, record);
  return record;
}

/**
 * Promote waiting overflow players into open seats whenever the roster drops below 12.
 */
function promoteWaitingPlayers() {
  while (sessionPlayers.size < MAXIMUM_PLAYERS && waitingPlayers.size > 0) {
    const nextWaiting = waitingPlayers.values().next().value;
    if (!nextWaiting) {
      break;
    }
    waitingPlayers.delete(nextWaiting.id);
    const color = pickAvailablePlayerColor();
    sessionPlayers.set(nextWaiting.id, {
      id: nextWaiting.id,
      name: nextWaiting.name,
      color,
      roundWins: 0,
    });
  }
}

/**
 * @param {"lobby" | "play" | "end"} activeScreenName
 */
function showScreen(activeScreenName) {
  lobbyScreen.classList.toggle("active", activeScreenName === "lobby");
  playScreen.classList.toggle("active", activeScreenName === "play");
  endScreen.classList.toggle("active", activeScreenName === "end");
}

function renderLobby() {
  const players = Array.from(sessionPlayers.values());
  playerCountBadge.textContent = `${players.length} / ${MAXIMUM_PLAYERS}`;
  startButton.disabled = players.length < MINIMUM_PLAYERS;

  if (players.length === 0) {
    lobbyPlayersElement.innerHTML =
      '<div class="empty-roster">Waiting for at least 2 players to join...</div>';
    return;
  }

  lobbyPlayersElement.innerHTML = players
    .map((player) => {
      const winsTag =
        player.roundWins > 0
          ? `<span class="player-wins-tag">${player.roundWins}W</span>`
          : "";
      return `
        <div class="player-chip">
          <span class="player-dot" style="background: ${player.color}"></span>
          <span>${escapeHtml(player.name)}</span>
          ${winsTag}
        </div>
      `;
    })
    .join("");
}

/**
 * Build the vertical bar columns once at the start of each round so 60 FPS
 * animation only updates CSS heights and text nodes without rebuilding DOM.
 */
function buildBarGraphDom() {
  barsRow.innerHTML = "";
  barElementsByPlayerId = new Map();
  if (!engine) {
    return;
  }

  finishTag.textContent = `Goal: ${engine.winScore} pts`;

  for (const player of engine.players) {
    const column = document.createElement("div");
    column.className = "bar-column";

    const track = document.createElement("div");
    track.className = "bar-track";

    const scoreBadge = document.createElement("div");
    scoreBadge.className = "bar-score-badge";
    scoreBadge.textContent = "0.0";

    const fill = document.createElement("div");
    fill.className = "bar-fill";
    fill.style.background = player.color;

    const deltaTag = document.createElement("div");
    deltaTag.className = "bar-delta-tag";
    deltaTag.textContent = "";

    track.append(scoreBadge, fill, deltaTag);

    const footer = document.createElement("div");
    footer.className = "bar-footer";

    const nameElement = document.createElement("div");
    nameElement.className = "bar-player-name";
    nameElement.textContent = player.name;

    const winsMeta = document.createElement("div");
    winsMeta.className = "bar-wins-meta";
    winsMeta.textContent =
      player.roundWins > 0
        ? `${player.roundWins} win${player.roundWins === 1 ? "" : "s"}`
        : "";

    footer.append(nameElement, winsMeta);
    column.append(track, footer);
    barsRow.append(column);

    barElementsByPlayerId.set(player.id, {
      column,
      fill,
      scoreBadge,
      deltaTag,
      winsMeta,
    });
  }
}

/**
 * @param {string} message
 * @param {"valid" | "rejected"} variant
 */
function showVerdictToast(message, variant) {
  if (verdictToastTimer) {
    clearTimeout(verdictToastTimer);
  }
  verdictToast.textContent = message;
  verdictToast.className = `verdict-toast ${variant} visible`;
  verdictToastTimer = setTimeout(() => {
    verdictToast.classList.remove("visible");
  }, 3200);
}

/**
 * @param {ChallengeOutcome} outcome
 */
function handleChallengeResolved(outcome) {
  if (outcome.isValid) {
    audio.playChallengeValid();
    showVerdictToast(
      `"${outcome.wordText}" COUNTS! ${outcome.bonusHolderName} gets 5 locked seconds!`,
      "valid"
    );
  } else {
    audio.playChallengeRejected();
    if (outcome.bonusHolderName) {
      showVerdictToast(
        `"${outcome.wordText}" REJECTED! Scores reset — ${outcome.bonusHolderName} gets 5s!`,
        "rejected"
      );
    } else {
      showVerdictToast(
        `"${outcome.wordText}" REJECTED! Scores reset — floor is open!`,
        "rejected"
      );
    }
  }
  lastRenderedWordId = -1;
  lastRenderedHistoryLength = -1;
  renderPlayState();
  syncAllControllers();
}

function renderPlayState() {
  if (!engine) {
    return;
  }

  const snapshot = engine.getSnapshot();
  roundPill.textContent = `Round ${snapshot.roundNumber}`;
  categoryText.textContent = snapshot.category;

  // Latest Answer spotlight
  const currentWord = snapshot.currentWord;
  if (currentWord) {
    const holderPlayer = snapshot.players.find(
      (player) => player.id === currentWord.playerId
    );
    latestWordText.textContent = currentWord.text;
    latestWordText.classList.remove("waiting");
    if (currentWord.id !== lastRenderedWordId) {
      lastRenderedWordId = currentWord.id;
      latestWordText.classList.remove("pop");
      void latestWordText.offsetWidth;
      latestWordText.classList.add("pop");
    }

    holderPill.style.display = "inline-flex";
    holderDot.style.background = holderPlayer?.color ?? "#18181b";
    holderName.textContent = currentWord.playerName;
  } else {
    latestWordText.textContent = "Waiting for the first answer...";
    latestWordText.classList.add("waiting");
    holderPill.style.display = "none";
    lastRenderedWordId = 0;
  }

  // Lockout banner
  const hasLockout = snapshot.lockoutRemainingSeconds > 0;
  answerSpotlight.classList.toggle("locked-mode", hasLockout);
  lockoutBadge.classList.toggle("visible", hasLockout);
  if (hasLockout) {
    lockoutBadge.textContent = `LOCKED · ${snapshot.lockoutRemainingSeconds.toFixed(1)}s`;
  }

  // Update vertical bars smoothly
  const drainRate = 1 / Math.max(1, snapshot.players.length - 1);
  const drainLabel = `-${drainRate >= 0.99 ? "1" : drainRate.toFixed(2)}/s`;
  const activeHolderId = currentWord ? currentWord.playerId : null;

  for (const player of snapshot.players) {
    const elements = barElementsByPlayerId.get(player.id);
    if (!elements) {
      continue;
    }
    const percent = Math.max(
      0,
      Math.min(100, (player.score / snapshot.winScore) * 100)
    );
    const isHolder =
      activeHolderId === player.id && snapshot.phase === EnginePhaseValue.PLAYING;
    const isDraining =
      activeHolderId !== null &&
      activeHolderId !== player.id &&
      player.score > 0.01 &&
      snapshot.phase === EnginePhaseValue.PLAYING;
    const isDanger =
      isHolder && player.score >= snapshot.winScore * (2 / 3);

    const isLockedHolder =
      isHolder && snapshot.lockoutHolderId === player.id && hasLockout;

    elements.fill.style.height = `${percent.toFixed(2)}%`;
    elements.scoreBadge.textContent = player.score.toFixed(1);
    elements.column.classList.toggle("is-holder", isHolder);
    elements.column.classList.toggle("is-locked", isLockedHolder);
    elements.column.classList.toggle("is-draining", isDraining);
    elements.column.classList.toggle("is-danger", isDanger);

    if (isHolder) {
      elements.deltaTag.textContent = hasLockout ? "LOCKED +1/s" : "+1/s";
    } else if (isDraining) {
      elements.deltaTag.textContent = drainLabel;
    } else {
      elements.deltaTag.textContent = "";
    }
  }

  // Used words strip (newest first, skip the live current word since it's in the spotlight)
  if (snapshot.wordHistory.length !== lastRenderedHistoryLength) {
    lastRenderedHistoryLength = snapshot.wordHistory.length;
    const previousWords = snapshot.wordHistory
      .filter((entry) => !currentWord || entry.id !== currentWord.id)
      .slice(-10)
      .reverse();

    if (previousWords.length === 0) {
      historyChips.innerHTML =
        '<span style="color: var(--cream-muted); font-size: 0.85rem; font-weight: 700;">No prior answers yet</span>';
    } else {
      historyChips.innerHTML = previousWords
        .map(
          (entry) =>
            `<span class="history-chip">${escapeHtml(entry.text)}</span>`
        )
        .join("");
    }
  }

  // Challenge Vote Modal
  const challenge = snapshot.activeChallenge;
  const isVoting = snapshot.phase === EnginePhaseValue.VOTING && challenge !== null;
  challengeOverlay.classList.toggle("active", isVoting);
  if (isVoting && challenge) {
    const votesCastCount = Object.keys(challenge.votes).length;
    challengeQuestionText.textContent = snapshot.category;
    challengeWordDisplay.textContent = `"${challenge.wordEntry.text}"`;
    challengeMeta.textContent = `Submitted by ${challenge.wordEntry.playerName} · Called by ${challenge.challengerName}`;
    challengeVotesPill.textContent = `Votes: ${votesCastCount} / ${challenge.eligibleVoterIds.length}`;
    challengeTimerPill.textContent = `${Math.ceil(challenge.remainingSeconds)}s left`;
  }
}

function renderRoundOver() {
  if (!engine) {
    return;
  }
  consoleClient.setQueuePolicy("open");

  const snapshot = engine.getSnapshot();
  // Persist updated round win counts back to sessionPlayers
  for (const player of snapshot.players) {
    const sessionPlayer = sessionPlayers.get(player.id);
    if (sessionPlayer) {
      sessionPlayer.roundWins = player.roundWins;
    }
  }

  const winner = snapshot.players.find(
    (player) => player.id === snapshot.winnerId
  );
  winnerNameElement.textContent = winner ? winner.name : "Winner!";
  winnerSubtitleElement.textContent = snapshot.currentWord
    ? `Held "${snapshot.currentWord.text}" for "${snapshot.category}"!`
    : `Won Round ${snapshot.roundNumber}!`;

  const sortedPlayers = [...snapshot.players].sort((left, right) => {
    if (right.score !== left.score) {
      return right.score - left.score;
    }
    return right.roundWins - left.roundWins;
  });

  standingsCard.innerHTML = sortedPlayers
    .map((player, index) => {
      return `
        <div class="standings-row">
          <div class="standings-left">
            <span class="standings-rank">#${index + 1}</span>
            <span class="player-dot" style="background: ${player.color}"></span>
            <span>${escapeHtml(player.name)}</span>
          </div>
          <div class="standings-right">
            <span>${player.score.toFixed(1)} / ${snapshot.winScore} pts</span>
            <span class="player-wins-tag">${player.roundWins} win${player.roundWins === 1 ? "" : "s"}</span>
          </div>
        </div>
      `;
    })
    .join("");

  challengeOverlay.classList.remove("active");
  showScreen("end");
  renderLobby();
}

/**
 * Send personalized state to a single controller.
 * @param {string} playerId
 */
function syncController(playerId) {
  const waitingPlayer = waitingPlayers.get(playerId);
  if (waitingPlayer) {
    consoleClient.send(playerId, {
      type: "state",
      phase: "room_full",
      roundNumber: roundCounter,
      category: "",
      winScore: selectedWinScore,
      playerId: waitingPlayer.id,
      playerName: waitingPlayer.name,
      playerColor: "#64748b",
      score: 0,
      roundWins: 0,
      rank: sessionPlayers.size + 1,
      playerCount: sessionPlayers.size,
      maximumPlayers: MAXIMUM_PLAYERS,
      isCurrentHolder: false,
      currentWord: null,
      usedNormalizedWords: [],
      rejectedNormalizedWords: [],
      lockoutHolderId: null,
      lockoutHolderName: null,
      lockoutRemainingSeconds: 0,
      challenge: null,
      lastOutcome: null,
      winnerId: null,
      winnerName: null,
    });
    return;
  }

  const sessionPlayer = sessionPlayers.get(playerId);
  if (!sessionPlayer) {
    return;
  }

  if (!engine) {
    consoleClient.send(playerId, {
      type: "state",
      phase: "lobby",
      roundNumber: roundCounter,
      category: "",
      winScore: selectedWinScore,
      playerId: sessionPlayer.id,
      playerName: sessionPlayer.name,
      playerColor: sessionPlayer.color,
      score: 0,
      roundWins: sessionPlayer.roundWins,
      rank: 1,
      playerCount: sessionPlayers.size,
      maximumPlayers: MAXIMUM_PLAYERS,
      isCurrentHolder: false,
      currentWord: null,
      usedNormalizedWords: [],
      rejectedNormalizedWords: [],
      lockoutHolderId: null,
      lockoutHolderName: null,
      lockoutRemainingSeconds: 0,
      challenge: null,
      lastOutcome: null,
      winnerId: null,
      winnerName: null,
    });
    return;
  }

  const snapshot = engine.getSnapshot();
  const enginePlayer = snapshot.players.find((player) => player.id === playerId);
  if (!enginePlayer) {
    consoleClient.send(playerId, {
      type: "state",
      phase: "lobby",
      roundNumber: snapshot.roundNumber,
      category: snapshot.category,
      winScore: snapshot.winScore,
      playerId: sessionPlayer.id,
      playerName: sessionPlayer.name,
      playerColor: sessionPlayer.color,
      score: 0,
      roundWins: sessionPlayer.roundWins,
      rank: snapshot.players.length + 1,
      playerCount: sessionPlayers.size,
      maximumPlayers: MAXIMUM_PLAYERS,
      isCurrentHolder: false,
      currentWord: null,
      usedNormalizedWords: [],
      rejectedNormalizedWords: [],
      lockoutHolderId: null,
      lockoutHolderName: null,
      lockoutRemainingSeconds: 0,
      challenge: null,
      lastOutcome: null,
      winnerId: null,
      winnerName: null,
    });
    return;
  }
  const sortedByScore = [...snapshot.players].sort(
    (left, right) => right.score - left.score
  );
  const rank =
    sortedByScore.findIndex((player) => player.id === playerId) + 1 ||
    snapshot.players.length;

  const lockoutHolder = snapshot.lockoutHolderId
    ? snapshot.players.find((player) => player.id === snapshot.lockoutHolderId)
    : null;
  const winner = snapshot.winnerId
    ? snapshot.players.find((player) => player.id === snapshot.winnerId)
    : null;

  const activeChallenge = snapshot.activeChallenge;
  const challengePayload = activeChallenge
    ? {
        wordId: activeChallenge.wordEntry.id,
        wordText: activeChallenge.wordEntry.text,
        wordPlayerId: activeChallenge.wordEntry.playerId,
        wordPlayerName: activeChallenge.wordEntry.playerName,
        challengerId: activeChallenge.challengerId,
        challengerName: activeChallenge.challengerName,
        canVote: activeChallenge.eligibleVoterIds.includes(playerId),
        hasVoted: Object.prototype.hasOwnProperty.call(
          activeChallenge.votes,
          playerId
        ),
        myVote: Object.prototype.hasOwnProperty.call(
          activeChallenge.votes,
          playerId
        )
          ? activeChallenge.votes[playerId]
          : null,
        votesCastCount: Object.keys(activeChallenge.votes).length,
        eligibleVoterCount: activeChallenge.eligibleVoterIds.length,
        remainingSeconds: activeChallenge.remainingSeconds,
      }
    : null;

  /** @type {ScreenPhase} */
  const screenPhase =
    snapshot.phase === EnginePhaseValue.VOTING
      ? "voting"
      : snapshot.phase === EnginePhaseValue.ROUND_OVER
        ? "round_over"
        : "playing";

  consoleClient.send(playerId, {
    type: "state",
    phase: screenPhase,
    roundNumber: snapshot.roundNumber,
    category: snapshot.category,
    winScore: snapshot.winScore,
    playerId,
    playerName: enginePlayer?.name ?? sessionPlayer.name,
    playerColor: enginePlayer?.color ?? sessionPlayer.color,
    score: enginePlayer?.score ?? 0,
    roundWins: enginePlayer?.roundWins ?? sessionPlayer.roundWins,
    rank,
    playerCount: snapshot.players.length,
    maximumPlayers: MAXIMUM_PLAYERS,
    isCurrentHolder: snapshot.currentWord?.playerId === playerId,
    currentWord: snapshot.currentWord,
    usedNormalizedWords: snapshot.usedNormalizedWords,
    rejectedNormalizedWords: snapshot.rejectedNormalizedWords,
    lockoutHolderId: snapshot.lockoutHolderId,
    lockoutHolderName: lockoutHolder?.name ?? null,
    lockoutRemainingSeconds: snapshot.lockoutRemainingSeconds,
    challenge: challengePayload,
    lastOutcome: snapshot.lastChallengeOutcome,
    winnerId: snapshot.winnerId,
    winnerName: winner?.name ?? null,
  });
}

function syncAllControllers() {
  for (const playerId of sessionPlayers.keys()) {
    syncController(playerId);
  }
  for (const playerId of waitingPlayers.keys()) {
    syncController(playerId);
  }
}

function startNewRound() {
  const players = Array.from(sessionPlayers.values()).slice(0, MAXIMUM_PLAYERS);
  if (players.length < MINIMUM_PLAYERS) {
    return;
  }

  consoleClient.setQueuePolicy("locked");
  roundCounter += 1;
  const category = promptDeck.next();
  engine = new LastWordEngine({
    players,
    category,
    roundNumber: roundCounter,
    winScore: selectedWinScore,
  });

  lastRenderedWordId = 0;
  lastRenderedHistoryLength = -1;
  lastDangerWholeSecond = -1;
  lastLockoutWholeSecond = -1;

  buildBarGraphDom();
  showScreen("play");
  renderPlayState();
  syncAllControllers();
}

function returnToLobby() {
  engine = null;
  consoleClient.setQueuePolicy("open");
  challengeOverlay.classList.remove("active");
  showScreen("lobby");
  renderLobby();
  syncAllControllers();
}

/**
 * Friendly rejection feedback sent back to the submitting phone.
 * @param {string | undefined} reason
 * @returns {string}
 */
function describeRejectionReason(reason) {
  switch (reason) {
    case "duplicate_word":
      return "Already used this round!";
    case "rejected_word":
      return "That word was already voted out!";
    case "already_holder":
      return "You already hold the Last Word!";
    case "locked_out":
      return "Wait for the 5-second lockout to finish!";
    case "word_too_long":
      return "Keep answers under 48 characters.";
    case "empty_word":
      return "Type a word first!";
    default:
      return "Could not submit right now.";
  }
}

// Simulation loop (60 FPS smooth bars)
/**
 * @param {number} timestamp
 */
function animationLoop(timestamp) {
  if (lastFrameTimestamp === 0) {
    lastFrameTimestamp = timestamp;
  }
  const deltaSeconds = Math.min(
    MAXIMUM_DELTA_SECONDS,
    Math.max(0, (timestamp - lastFrameTimestamp) / 1000)
  );
  lastFrameTimestamp = timestamp;

  if (engine && engine.phase !== EnginePhaseValue.ROUND_OVER) {
    const tickResult = engine.tick(deltaSeconds);

    if (tickResult.challengeTimedOutOutcome) {
      handleChallengeResolved(tickResult.challengeTimedOutOutcome);
    } else if (tickResult.winnerId) {
      audio.playRoundWin();
      renderPlayState();
      renderRoundOver();
      syncAllControllers();
    } else {
      // Subtle lockout countdown pip & near-victory tension tick
      if (engine.lockoutRemainingSeconds > 0) {
        const currentWholeSecond = Math.ceil(engine.lockoutRemainingSeconds);
        if (currentWholeSecond !== lastLockoutWholeSecond) {
          lastLockoutWholeSecond = currentWholeSecond;
          audio.playLockoutTick();
        }
      } else {
        lastLockoutWholeSecond = -1;
      }

      if (engine.phase === EnginePhaseValue.PLAYING && engine.currentWord) {
        const holder = engine.findPlayer(engine.currentWord.playerId);
        if (holder && holder.score >= engine.winScore * (2 / 3)) {
          const wholeScore = Math.floor(holder.score);
          if (wholeScore !== lastDangerWholeSecond) {
            lastDangerWholeSecond = wholeScore;
            audio.playDangerTick(holder.score >= engine.winScore - 3);
          }
        }
      }

      renderPlayState();

      if (
        timestamp - lastControllerSyncTimestamp >=
        CONTROLLER_SYNC_INTERVAL_MILLISECONDS
      ) {
        lastControllerSyncTimestamp = timestamp;
        syncAllControllers();
      }
    }
  }

  window.requestAnimationFrame(animationLoop);
}

// SDK events
consoleClient.onPlayerJoin((playerId, name) => {
  const displayName =
    name ?? consoleClient.getPlayerName(playerId) ?? `Player ${sessionPlayers.size + 1}`;
  registerOrUpdatePlayer(playerId, displayName);
  if (!engine) {
    renderLobby();
  }
  syncController(playerId);
});

consoleClient.onPlayerNameChange((playerId, name) => {
  registerOrUpdatePlayer(playerId, name);
  if (!engine) {
    renderLobby();
  } else {
    const barColumn = barElementsByPlayerId.get(playerId)?.column;
    const nameLabel = barColumn?.querySelector(".bar-player-name");
    if (nameLabel) {
      nameLabel.textContent = name;
    }
    renderPlayState();
  }
  syncAllControllers();
});

consoleClient.onPlayerReconnect((playerId) => {
  syncController(playerId);
});

consoleClient.onPlayerLeave((playerId) => {
  const wasWaiting = waitingPlayers.delete(playerId);
  if (!wasWaiting) {
    sessionPlayers.delete(playerId);
    promoteWaitingPlayers();
  }
  if (engine) {
    const resolvedOutcome = engine.handlePlayerDisconnected(playerId);
    if (resolvedOutcome) {
      handleChallengeResolved(resolvedOutcome);
    }
  } else {
    renderLobby();
  }
  syncAllControllers();
});

/**
 * @param {number} goalValue
 */
function setSelectedWinScore(goalValue) {
  if (!ALLOWED_WIN_SCORES.includes(goalValue)) {
    return;
  }
  selectedWinScore = goalValue;
  for (const candidate of goalButtons) {
    candidate.classList.toggle(
      "selected",
      Number(candidate.getAttribute("data-goal")) === goalValue
    );
  }
  syncAllControllers();
}

consoleClient.onMainControllerMessage((message) => {
  if (message.type !== "host_action") {
    return;
  }
  consoleClient.audio.unlock();
  if (message.action === "set_goal") {
    if (!engine) {
      setSelectedWinScore(Number(message.goal));
    }
    return;
  }
  if (message.action === "start_round") {
    if (!engine || engine.phase === EnginePhaseValue.ROUND_OVER) {
      startNewRound();
    }
    return;
  }
  if (
    message.action === "new_category" ||
    message.action === "skip_category"
  ) {
    if (engine) {
      startNewRound();
    }
    return;
  }
  if (message.action === "return_to_lobby") {
    if (engine) {
      returnToLobby();
    }
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!engine) {
    return;
  }

  if (message.type === "submit_word") {
    const result = engine.submitWord(playerId, message.word);
    if (!result.ok) {
      consoleClient.send(playerId, {
        type: "word_rejected",
        reason: result.reason ?? "invalid",
        message: describeRejectionReason(result.reason),
      });
      return;
    }
    audio.playWordAccepted();
    lastDangerWholeSecond = -1;
    renderPlayState();
    syncAllControllers();
    return;
  }

  if (message.type === "call_word") {
    const result = engine.callWord(playerId, message.wordId);
    if (!result.ok) {
      return;
    }
    audio.playChallengeCalled();
    renderPlayState();
    syncAllControllers();
    return;
  }

  if (message.type === "cast_vote") {
    const result = engine.castVote(playerId, message.counts);
    if (!result.ok) {
      return;
    }
    audio.playVoteCast();
    if (result.resolved && result.outcome) {
      handleChallengeResolved(result.outcome);
    } else {
      renderPlayState();
      syncAllControllers();
    }
  }
});

// UI bindings
for (const button of goalButtons) {
  button.addEventListener("click", () => {
    const goalValue = Number(button.getAttribute("data-goal"));
    setSelectedWinScore(goalValue);
  });
}

startButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  startNewRound();
});

nextRoundButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  startNewRound();
});

skipCategoryButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  startNewRound();
});

playLobbyButton.addEventListener("click", returnToLobby);
endLobbyButton.addEventListener("click", returnToLobby);

muteButton.textContent = consoleClient.audio.isMuted()
  ? "Sound: Off"
  : "Sound: On";
consoleClient.audio.onMuteChange((isMuted) => {
  muteButton.textContent = isMuted ? "Sound: Off" : "Sound: On";
});
muteButton.addEventListener("click", () => {
  consoleClient.audio.toggleMute();
});

launcherButton.addEventListener("click", () => {
  void consoleClient.returnToLobby();
});

subscribeToJoinInformation();
renderLobby();
window.requestAnimationFrame(animationLoop);
