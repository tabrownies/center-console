import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  BlufftionaryEngine,
  EnginePhaseValue,
  GameModeValue,
  MAXIMUM_PLAYERS,
  MINIMUM_PLAYERS,
  OPTION_LETTERS,
  PRO_MAXIMUM_PLAYERS,
} from "./engine.js";
import { createPersistentWordDeck } from "./played_words.js";
import { createBlufftionaryAudio } from "./sound.js";
import { OBSCURE_WORDS } from "./words.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GameMode} GameMode
 * @typedef {import("../types.js").RevealBeat} RevealBeat
 */

const PLAYER_COLORS = [
  "#ff4d6d",
  "#ffd43b",
  "#38bdf8",
  "#22c55e",
  "#a855f7",
  "#fb923c",
  "#2dd4bf",
  "#f472b6",
  "#a3e635",
  "#818cf8",
];

const REVEAL_VOTES_BEAT_MILLISECONDS = 4800;
const REVEAL_AUTHOR_BEAT_MILLISECONDS = 6800;
const MAXIMUM_DELTA_SECONDS = 0.1;
const VALID_TARGET_SCORES = new Set([10, 15, 20, 40, 50]);
const VALID_TOTAL_ROUNDS = new Set([3, 4, 5, 6, 8, 10]);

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
const audio = createBlufftionaryAudio(consoleClient.audio);
const wordDeck = createPersistentWordDeck(OBSCURE_WORDS, {
  storage: consoleClient.storage,
});

// Screens
const lobbyScreen = requireElement("lobby-screen");
const playScreen = requireElement("play-screen");
const endScreen = requireElement("end-screen");

// Lobby DOM
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-image"));
const joinUrlLabel = requireElement("join-url-label");
const playedWordsPill = requireElement("played-words-pill");
const resetWordsButton = /** @type {HTMLButtonElement} */ (requireElement("reset-words-button"));
const playerCountPill = requireElement("player-count-pill");
const lobbyPlayersElement = requireElement("lobby-players");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const muteButton = /** @type {HTMLButtonElement} */ (requireElement("mute-button"));
const launcherButton = /** @type {HTMLButtonElement} */ (requireElement("launcher-button"));
const modeChoiceButtons = Array.from(document.querySelectorAll(".mode-choice"));
const targetChoiceButtons = Array.from(document.querySelectorAll(".target-choice"));
const roundsChoiceButtons = Array.from(document.querySelectorAll(".rounds-choice"));
const targetOptionsRow = requireElement("target-options-row");
const roundsOptionsRow = requireElement("rounds-options-row");
const writersMinusButton = /** @type {HTMLButtonElement} */ (requireElement("writers-minus-button"));
const writersPlusButton = /** @type {HTMLButtonElement} */ (requireElement("writers-plus-button"));
const writersValueLabel = requireElement("writers-value-label");
const superPartyHint = requireElement("super-party-hint");

// Play Header DOM
const scoreboardStrip = requireElement("scoreboard-strip");
const roundMetaPill = requireElement("round-meta-pill");
const playLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("play-lobby-button"));
const miniWordBar = requireElement("mini-word-bar");
const miniWordValue = requireElement("mini-word-value");

// Stage Views
const writingStage = requireElement("writing-stage");
const readingStage = requireElement("reading-stage");
const votingStage = requireElement("voting-stage");
const revealStage = requireElement("reveal-stage");
const summaryStage = requireElement("summary-stage");

// Writing DOM
const heroWord = requireElement("hero-word");
const writingProgressPill = requireElement("writing-progress-pill");

// Reading DOM
const readingCard = requireElement("reading-card");
const readingIndexBadge = requireElement("reading-index-badge");
const readingDefinitionText = requireElement("reading-definition-text");
const readingTimerFill = requireElement("reading-timer-fill");
const readingPauseButton = /** @type {HTMLButtonElement} */ (requireElement("reading-pause-button"));
const readingNextButton = /** @type {HTMLButtonElement} */ (requireElement("reading-next-button"));

// Voting DOM
const votingProgressPill = requireElement("voting-progress-pill");
const votingGrid = requireElement("voting-grid");

// Reveal DOM
const revealCard = requireElement("reveal-card");
const revealKicker = requireElement("reveal-kicker");
const revealDefinitionText = requireElement("reveal-definition-text");
const revealVotersRow = requireElement("reveal-voters-row");
const revealVerdictStamp = requireElement("reveal-verdict-stamp");
const revealNextButton = /** @type {HTMLButtonElement} */ (requireElement("reveal-next-button"));

// Summary & End DOM
const summaryRealWord = requireElement("summary-real-word");
const summaryRealDef = requireElement("summary-real-def");
const summaryStandings = requireElement("summary-standings");
const nextRoundButton = /** @type {HTMLButtonElement} */ (requireElement("next-round-button"));
const winnerKicker = requireElement("winner-kicker");
const winnerHeadline = requireElement("winner-headline");
const winnerSub = requireElement("winner-sub");
const finalStandings = requireElement("final-standings");
const playAgainButton = /** @type {HTMLButtonElement} */ (requireElement("play-again-button"));
const endLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("end-lobby-button"));

qrImage.src = consoleClient.qrCodeUrl;

// Session state
/** @type {Map<string, { id: string; name: string; color: string }>} */
const sessionPlayers = new Map();
/** @type {Map<string, { id: string; name: string }>} */
const waitingPlayers = new Map();
let nextColorIndex = 0;

/** @type {GameMode} */
let selectedMode = GameModeValue.TARGET_SCORE;
let selectedTargetScore = 15;
let selectedTotalRounds = 5;
// Number of rotating writer groups (1 = everyone writes each round)
let requestedGroupCount = 1;
let groupCountManuallyAdjusted = false;

function getEffectiveMaximumPlayers() {
  return consoleClient.isProMode() ? PRO_MAXIMUM_PLAYERS : MAXIMUM_PLAYERS;
}

/**
 * @param {number} playerCount
 * @returns {number}
 */
function getMaximumBluffGroupCount(playerCount) {
  if (playerCount < 3) return 1;
  return Math.min(10, Math.max(2, Math.floor(playerCount / 2)));
}

/**
 * @param {number} playerCount
 * @returns {{ groupCount: number; writersPerRound: number | null; maxGroups: number }}
 */
function getEffectiveGroupConfig(playerCount) {
  if (!consoleClient.isProMode()) {
    return { groupCount: 1, writersPerRound: null, maxGroups: 1 };
  }
  const maxGroups = getMaximumBluffGroupCount(playerCount);
  if (!groupCountManuallyAdjusted) {
    requestedGroupCount =
      playerCount > MAXIMUM_PLAYERS
        ? Math.min(maxGroups, Math.max(2, Math.ceil(playerCount / 6)))
        : 1;
  }
  if (playerCount > MAXIMUM_PLAYERS && requestedGroupCount < 2) {
    requestedGroupCount = Math.min(maxGroups, Math.max(2, Math.ceil(playerCount / 6)));
  }
  const groupCount = Math.max(1, Math.min(maxGroups, requestedGroupCount));
  if (groupCount <= 1 || playerCount < 3) {
    return { groupCount: 1, writersPerRound: null, maxGroups };
  }
  const writersPerRound = Math.max(
    2,
    Math.min(10, Math.min(playerCount - 1, Math.ceil(playerCount / groupCount)))
  );
  return { groupCount, writersPerRound, maxGroups };
}

/** @type {BlufftionaryEngine | null} */
let engine = null;
let lastFrameTimestamp = 0;
let lastRenderedReadingIndex = -1;
/** @type {ReturnType<typeof setTimeout> | null} */
let revealAutoTimer = null;
/** @type {Record<string, number>} */
let recentAwardPopByPlayerId = {};

function subscribeToJoinInformation() {
  consoleClient.onJoinInfoChange((joinInformation) => {
    qrImage.src = joinInformation.qrCodeUrl;
    joinUrlLabel.textContent = joinInformation.joinUrl ?? window.location.origin;
  });
}

/**
 * @returns {string}
 */
function pickAvailableColor() {
  const used = new Set(
    Array.from(sessionPlayers.values(), (player) => player.color)
  );
  const available = PLAYER_COLORS.find((color) => !used.has(color));
  if (available) {
    return available;
  }
  const color = PLAYER_COLORS[nextColorIndex % PLAYER_COLORS.length];
  nextColorIndex += 1;
  return color;
}

/**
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

  // Reclaim an existing seat in an active match (e.g. player rejoined after grace timeout)
  const existingEnginePlayer = engine?.findPlayer(playerId);
  if (existingEnginePlayer) {
    waitingPlayers.delete(playerId);
    const restoredRecord = {
      id: playerId,
      name: playerName || existingEnginePlayer.name,
      color: existingEnginePlayer.color,
    };
    sessionPlayers.set(playerId, restoredRecord);
    return restoredRecord;
  }

  if (sessionPlayers.size >= getEffectiveMaximumPlayers()) {
    waitingPlayers.set(playerId, { id: playerId, name: playerName });
    return null;
  }

  waitingPlayers.delete(playerId);
  const record = { id: playerId, name: playerName, color: pickAvailableColor() };
  sessionPlayers.set(playerId, record);
  return record;
}

function promoteWaitingPlayers() {
  const cap = getEffectiveMaximumPlayers();
  while (sessionPlayers.size < cap && waitingPlayers.size > 0) {
    const nextWaiting = waitingPlayers.values().next().value;
    if (!nextWaiting) {
      break;
    }
    waitingPlayers.delete(nextWaiting.id);
    sessionPlayers.set(nextWaiting.id, {
      id: nextWaiting.id,
      name: nextWaiting.name,
      color: pickAvailableColor(),
    });
  }
}

function clearRevealTimer() {
  if (revealAutoTimer) {
    clearTimeout(revealAutoTimer);
    revealAutoTimer = null;
  }
}

/**
 * @param {"lobby" | "play" | "end"} screenName
 */
function showScreen(screenName) {
  lobbyScreen.classList.toggle("active", screenName === "lobby");
  playScreen.classList.toggle("active", screenName === "play");
  endScreen.classList.toggle("active", screenName === "end");
}

function renderLobby() {
  const players = Array.from(sessionPlayers.values());
  const isPro = consoleClient.isProMode();
  const effectiveCap = getEffectiveMaximumPlayers();
  const groupConfig = getEffectiveGroupConfig(players.length);
  const effectiveWriters = groupConfig.writersPerRound;
  const isSubsetMode =
    effectiveWriters !== null && effectiveWriters < players.length;

  if (isSubsetMode && selectedMode !== GameModeValue.FIXED_ROUNDS) {
    setSelectedMode(GameModeValue.FIXED_ROUNDS);
  }

  const targetModeButton = modeChoiceButtons.find(
    (button) => button.getAttribute("data-mode") === GameModeValue.TARGET_SCORE
  );
  if (targetModeButton) {
    /** @type {HTMLButtonElement} */ (targetModeButton).disabled = isSubsetMode;
  }
  for (const button of roundsChoiceButtons) {
    if (button.classList.contains("pro-only-rounds")) {
      /** @type {HTMLElement} */ (button).style.display = isPro ? "" : "none";
    }
  }

  writersValueLabel.textContent = String(groupConfig.groupCount);
  writersMinusButton.disabled =
    !isPro ||
    groupConfig.groupCount <= 1 ||
    (players.length > MAXIMUM_PLAYERS && groupConfig.groupCount <= 2);
  writersPlusButton.disabled =
    !isPro ||
    players.length < 3 ||
    groupConfig.groupCount >= groupConfig.maxGroups;

  if (!isPro) {
    superPartyHint.textContent =
      "Upgrade to Pro for multiple groups & up to 60 players";
  } else if (groupConfig.groupCount > 1) {
    const minSize = Math.floor(players.length / groupConfig.groupCount);
    const maxSize = Math.ceil(players.length / groupConfig.groupCount);
    const sizeText = minSize === maxSize ? `${minSize}` : `${minSize}–${maxSize}`;
    superPartyHint.textContent = `People per group: ${sizeText} · One group writes each round, everyone votes`;
  } else {
    superPartyHint.textContent =
      players.length > 0
        ? `People per group: ${players.length} · Everyone writes`
        : "People per group: —";
  }

  const progress = wordDeck.getProgress();
  playedWordsPill.textContent = `${progress.playedCount} / ${progress.totalCount} played`;
  resetWordsButton.disabled = progress.playedCount === 0;
  playerCountPill.textContent = `${players.length} / ${effectiveCap}`;
  startButton.disabled = players.length < MINIMUM_PLAYERS;

  if (players.length === 0) {
    lobbyPlayersElement.innerHTML =
      '<div class="empty-roster">Waiting for at least 2 players to join...</div>';
    return;
  }

  const visiblePlayers = players.slice(0, 24);
  const overflowBadge =
    players.length > 24
      ? `<div class="lobby-chip"><span>+${players.length - 24} more</span></div>`
      : "";
  lobbyPlayersElement.innerHTML =
    visiblePlayers
      .map(
        (player) => `
          <div class="lobby-chip">
            <span class="color-dot" style="background: ${player.color}"></span>
            <span>${escapeHtml(player.name)}</span>
          </div>
        `
      )
      .join("") + overflowBadge;
}

function renderTopScoreboard() {
  if (!engine) {
    return;
  }

  const snapshot = engine.getSnapshot();
  const submittedSet = new Set(snapshot.submittedPlayerIds);
  const votedSet = new Set(snapshot.votedPlayerIds);
  const activeWriterSet = new Set(snapshot.activeWriterIds ?? []);

  if (snapshot.mode === GameModeValue.TARGET_SCORE) {
    roundMetaPill.textContent = `Round ${snapshot.roundNumber} · First to ${snapshot.targetScore}`;
  } else {
    roundMetaPill.textContent = `Round ${snapshot.roundNumber} / ${snapshot.totalRounds}`;
  }

  const displayedPlayers =
    snapshot.players.length > 12
      ? [...snapshot.players]
          .sort((left, right) => right.score - left.score)
          .slice(0, 10)
      : snapshot.players;

  scoreboardStrip.innerHTML = displayedPlayers
    .map((player) => {
      let statusText = "";
      let isReady = false;
      if (!player.connected) {
        statusText = "Reconnecting...";
      } else if (snapshot.phase === EnginePhaseValue.WRITING) {
        if (!activeWriterSet.has(player.id)) {
          statusText = "Voting soon";
        } else {
          isReady = submittedSet.has(player.id);
          statusText = isReady ? "Ready ✓" : "Writing...";
        }
      } else if (snapshot.phase === EnginePhaseValue.VOTING) {
        isReady = votedSet.has(player.id);
        statusText = isReady ? "Locked ✓" : "Picking...";
      } else if (snapshot.phase === EnginePhaseValue.READING) {
        statusText = "Reading";
      }

      const awardPop = recentAwardPopByPlayerId[player.id] ?? 0;
      const awardBadge =
        awardPop > 0 ? `<span class="score-pop-burst">+${awardPop}</span>` : "";

      return `
        <div class="score-tile ${isReady ? "is-ready" : ""} ${awardPop > 0 ? "is-awarded" : ""}">
          ${awardBadge}
          <div class="score-tile-bar" style="background: ${player.color}"></div>
          <div class="score-tile-name">${escapeHtml(player.name)}</div>
          <div class="score-tile-points">${player.score}</div>
          <div class="score-tile-status">${statusText}</div>
        </div>
      `;
    })
    .join("");
}

function renderActiveStage() {
  if (!engine) {
    return;
  }

  const snapshot = engine.getSnapshot();
  renderTopScoreboard();

  const isMiniWordVisible =
    snapshot.phase === EnginePhaseValue.READING ||
    snapshot.phase === EnginePhaseValue.VOTING ||
    snapshot.phase === EnginePhaseValue.REVEALING;
  miniWordBar.classList.toggle("visible", isMiniWordVisible);
  miniWordValue.textContent = snapshot.currentWord;

  writingStage.classList.toggle(
    "active",
    snapshot.phase === EnginePhaseValue.WRITING
  );
  readingStage.classList.toggle(
    "active",
    snapshot.phase === EnginePhaseValue.READING
  );
  votingStage.classList.toggle(
    "active",
    snapshot.phase === EnginePhaseValue.VOTING
  );
  revealStage.classList.toggle(
    "active",
    snapshot.phase === EnginePhaseValue.REVEALING
  );
  summaryStage.classList.toggle(
    "active",
    snapshot.phase === EnginePhaseValue.ROUND_SUMMARY
  );

  if (snapshot.phase === EnginePhaseValue.WRITING) {
    audio.setMusicMood("thinking");
    heroWord.textContent = snapshot.currentWord;
    const activeWriterSet = new Set(
      snapshot.activeWriterIds ?? snapshot.players.map((player) => player.id)
    );
    const connectedWriters = snapshot.players.filter(
      (player) => player.connected && activeWriterSet.has(player.id)
    );
    const connectedSubmittedCount = connectedWriters.filter((player) =>
      snapshot.submittedPlayerIds.includes(player.id)
    ).length;
    writingProgressPill.textContent = `${connectedSubmittedCount} / ${connectedWriters.length} definitions submitted`;
    return;
  }

  if (snapshot.phase === EnginePhaseValue.READING) {
    audio.setMusicMood("voting");
    const activeOption = snapshot.options[snapshot.readingIndex];
    if (activeOption) {
      readingIndexBadge.textContent = `Definition ${snapshot.readingIndex + 1} of ${snapshot.options.length}`;
      readingDefinitionText.textContent = activeOption.text;
      if (snapshot.readingIndex !== lastRenderedReadingIndex) {
        lastRenderedReadingIndex = snapshot.readingIndex;
        readingCard.classList.remove("pop");
        void readingCard.offsetWidth;
        readingCard.classList.add("pop");
        audio.playCardFlip();
      }
    }
    const percent =
      snapshot.readingTotalSeconds > 0
        ? Math.max(
            0,
            Math.min(
              100,
              (snapshot.readingRemainingSeconds / snapshot.readingTotalSeconds) *
                100
            )
          )
        : 0;
    readingTimerFill.style.width = `${percent.toFixed(1)}%`;
    readingPauseButton.textContent = snapshot.readingPaused ? "Resume" : "Pause";
    readingNextButton.textContent =
      snapshot.readingIndex + 1 < snapshot.options.length
        ? "Next Definition"
        : "Start Voting";
    return;
  }

  if (snapshot.phase === EnginePhaseValue.VOTING) {
    audio.setMusicMood("voting");
    const connectedPlayers = snapshot.players.filter((player) => player.connected);
    const connectedVotedCount = connectedPlayers.filter((player) =>
      snapshot.votedPlayerIds.includes(player.id)
    ).length;
    votingProgressPill.textContent = `${connectedVotedCount} / ${connectedPlayers.length} locked in`;
    votingGrid.classList.toggle("dense", snapshot.options.length >= 7);
    votingGrid.innerHTML = snapshot.options
      .map((option, index) => {
        const letter = OPTION_LETTERS[index] ?? String(index + 1);
        return `
          <div class="vote-option-card">
            <span class="option-letter">${letter}</span>
            <div class="option-body">${escapeHtml(option.text)}</div>
          </div>
        `;
      })
      .join("");
    return;
  }

  if (snapshot.phase === EnginePhaseValue.REVEALING) {
    audio.setMusicMood("suspense");
    const beat = snapshot.revealBeats[snapshot.revealIndex];
    if (!beat) {
      return;
    }
    const isAuthorStage = snapshot.revealStage === "author";

    revealCard.classList.toggle("is-real-revealed", isAuthorStage && beat.isReal);
    revealCard.classList.toggle("is-bluff-revealed", isAuthorStage && !beat.isReal);
    revealDefinitionText.textContent = beat.text;

    if (beat.isReal && !isAuthorStage) {
      revealKicker.textContent =
        beat.voterNames.length > 0
          ? "And the Final Picked Definition..."
          : "Moment of Truth...";
    } else if (beat.isReal && isAuthorStage) {
      revealKicker.textContent = "The Truth Is Out!";
    } else {
      revealKicker.textContent = isAuthorStage
        ? "Busted! That Was a Bluff!"
        : `Picked by ${beat.voterNames.length} Player${beat.voterNames.length === 1 ? "" : "s"}`;
    }

    if (beat.voterNames.length > 0) {
      revealVotersRow.innerHTML = beat.voterIds
        .map((voterId, index) => {
          const voterPlayer = snapshot.players.find(
            (player) => player.id === voterId
          );
          const chipClass = !isAuthorStage
            ? ""
            : beat.isReal
              ? "correct"
              : "fooled";
          const suffix = !isAuthorStage
            ? ""
            : beat.isReal
              ? " +2"
              : " FOOLED!";
          return `
            <span class="voter-slam-chip ${chipClass}">
              <span class="color-dot" style="background: ${voterPlayer?.color ?? "#38bdf8"}"></span>
              <span>${escapeHtml(beat.voterNames[index])}${suffix}</span>
            </span>
          `;
        })
        .join("");
    } else {
      revealVotersRow.innerHTML =
        '<span class="voter-slam-chip">Nobody picked this one!</span>';
    }

    if (!isAuthorStage) {
      revealVerdictStamp.innerHTML = "";
      revealNextButton.textContent = beat.isReal
        ? "Reveal the Truth!"
        : "Reveal Who Wrote It!";
    } else if (beat.isReal) {
      const winnerCount = beat.voterNames.length;
      const summary =
        winnerCount > 0
          ? `THE REAL DEFINITION! (+2 to ${winnerCount})`
          : "THE REAL DEFINITION! (Nobody got it!)";
      revealVerdictStamp.innerHTML = `<span class="stamp-badge real">${escapeHtml(summary)}</span>`;
      revealNextButton.textContent = "See Standings";
    } else {
      const points = beat.voterIds.length;
      revealVerdictStamp.innerHTML = `<span class="stamp-badge bluff">Bluff by ${escapeHtml(beat.authorName ?? "Player")}! +${points} pt${points === 1 ? "" : "s"}</span>`;
      revealNextButton.textContent = "Next Reveal";
    }
    return;
  }

  if (snapshot.phase === EnginePhaseValue.ROUND_SUMMARY) {
    audio.setMusicMood("lobby");
    summaryRealWord.textContent = snapshot.currentWord;
    summaryRealDef.textContent = snapshot.realDefinition;
    renderStandingsInto(summaryStandings, snapshot.players, [], true);
  }
}

/**
 * @param {HTMLElement} container
 * @param {import("../types.js").EnginePlayer[]} players
 * @param {string[]} winnerIds
 * @param {boolean} showRoundDelta
 */
function renderStandingsInto(container, players, winnerIds, showRoundDelta) {
  const sorted = [...players].sort((left, right) => right.score - left.score);
  const winnerSet = new Set(winnerIds);
  container.innerHTML = sorted
    .map((player, index) => {
      const deltaBadge =
        showRoundDelta && player.roundDelta > 0
          ? `<span class="delta-pill">+${player.roundDelta} this round</span>`
          : "";
      return `
        <div class="standing-row ${winnerSet.has(player.id) ? "top-winner" : ""}">
          <div class="standing-left">
            <span class="standing-rank">#${index + 1}</span>
            <span class="color-dot" style="background: ${player.color}"></span>
            <span>${escapeHtml(player.name)}</span>
          </div>
          <div class="standing-right">
            ${deltaBadge}
            <span>${player.score} pts</span>
          </div>
        </div>
      `;
    })
    .join("");
}

function renderGameOver() {
  if (!engine) {
    return;
  }
  consoleClient.setQueuePolicy("open");
  const snapshot = engine.getSnapshot();
  const winners = snapshot.players.filter((player) =>
    snapshot.winnerIds.includes(player.id)
  );
  const isTie = winners.length > 1;
  winnerKicker.textContent = isTie
    ? "It's an Exact Tie!"
    : "Blufftionary Champion";
  winnerHeadline.textContent = winners
    .map((player) => player.name)
    .join(" & ");
  const winningScore = winners[0]?.score ?? 0;
  winnerSub.textContent = `Finished with ${winningScore} point${winningScore === 1 ? "" : "s"} after ${snapshot.roundNumber} round${snapshot.roundNumber === 1 ? "" : "s"}!`;
  renderStandingsInto(finalStandings, snapshot.players, snapshot.winnerIds, false);
  showScreen("end");
}

function scheduleNextRevealStep() {
  clearRevealTimer();
  if (!engine || engine.phase !== EnginePhaseValue.REVEALING) {
    return;
  }
  const delayMilliseconds =
    engine.revealStage === "votes"
      ? REVEAL_VOTES_BEAT_MILLISECONDS
      : REVEAL_AUTHOR_BEAT_MILLISECONDS;

  revealAutoTimer = setTimeout(() => {
    stepRevealForward();
  }, delayMilliseconds);
}

function stepRevealForward() {
  if (!engine || engine.phase !== EnginePhaseValue.REVEALING) {
    return;
  }
  clearRevealTimer();
  const result = engine.advanceReveal();

  if (result.transition === "revealed_author" && result.beat) {
    recentAwardPopByPlayerId = { ...result.beat.pointsAwardedByPlayerId };
    if (result.beat.isReal) {
      wordDeck.markPlayed(engine.currentWord);
      audio.playRealDefinitionReveal(result.beat.voterIds.length > 0);
    } else {
      audio.playBluffReveal();
    }
    renderActiveStage();
    syncAllControllers();
    scheduleNextRevealStep();
    return;
  }

  recentAwardPopByPlayerId = {};

  if (result.transition === "next_beat") {
    audio.playVoterSlam();
    renderActiveStage();
    syncAllControllers();
    scheduleNextRevealStep();
    return;
  }

  if (result.transition === "game_over") {
    audio.setMusicMood("lobby");
    audio.playGameWin();
    renderGameOver();
    syncAllControllers();
    return;
  }

  if (result.transition === "round_summary") {
    renderActiveStage();
    syncAllControllers();
  }
}

/**
 * Send personalized state to a single controller (never leaking self-definition during voting).
 * @param {string} playerId
 */
function syncController(playerId) {
  const wordDeckProgress = wordDeck.getProgress();
  const waitingPlayer = waitingPlayers.get(playerId);
  if (waitingPlayer) {
    consoleClient.send(playerId, {
      type: "state",
      phase: "room_full",
      mode: selectedMode,
      targetScore: selectedTargetScore,
      totalRounds: selectedTotalRounds,
      roundNumber: engine?.roundNumber ?? 0,
      currentWord: "",
      playerId: waitingPlayer.id,
      playerName: waitingPlayer.name,
      playerColor: "#64748b",
      score: 0,
      roundDelta: 0,
      rank: sessionPlayers.size + 1,
      playerCount: sessionPlayers.size,
      maximumPlayers: MAXIMUM_PLAYERS,
      hasSubmitted: false,
      submittedCount: 0,
      activePlayerCount: sessionPlayers.size,
      readingIndex: 0,
      readingTotalCount: 0,
      readingPaused: false,
      playedWordsCount: wordDeckProgress.playedCount,
      totalWordsCount: wordDeckProgress.totalCount,
      votingOptions: [],
      hasVoted: false,
      lockedOptionId: null,
      votedCount: 0,
      winnerIds: [],
      winnerNames: [],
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
      mode: selectedMode,
      targetScore: selectedTargetScore,
      totalRounds: selectedTotalRounds,
      roundNumber: 0,
      currentWord: "",
      playerId: sessionPlayer.id,
      playerName: sessionPlayer.name,
      playerColor: sessionPlayer.color,
      score: 0,
      roundDelta: 0,
      rank: 1,
      playerCount: sessionPlayers.size,
      maximumPlayers: MAXIMUM_PLAYERS,
      hasSubmitted: false,
      submittedCount: 0,
      activePlayerCount: sessionPlayers.size,
      readingIndex: 0,
      readingTotalCount: 0,
      readingPaused: false,
      playedWordsCount: wordDeckProgress.playedCount,
      totalWordsCount: wordDeckProgress.totalCount,
      votingOptions: [],
      hasVoted: false,
      lockedOptionId: null,
      votedCount: 0,
      winnerIds: [],
      winnerNames: [],
    });
    return;
  }

  const snapshot = engine.getSnapshot();
  const enginePlayer = snapshot.players.find((player) => player.id === playerId);
  if (!enginePlayer) {
    consoleClient.send(playerId, {
      type: "state",
      phase: "lobby",
      mode: snapshot.mode,
      targetScore: snapshot.targetScore,
      totalRounds: snapshot.totalRounds,
      roundNumber: snapshot.roundNumber,
      currentWord: snapshot.currentWord,
      playerId: sessionPlayer.id,
      playerName: sessionPlayer.name,
      playerColor: sessionPlayer.color,
      score: 0,
      roundDelta: 0,
      rank: snapshot.players.length + 1,
      playerCount: sessionPlayers.size,
      maximumPlayers: MAXIMUM_PLAYERS,
      hasSubmitted: false,
      submittedCount: snapshot.submittedPlayerIds.length,
      activePlayerCount: snapshot.players.length,
      readingIndex: snapshot.readingIndex,
      readingTotalCount: snapshot.options.length,
      readingPaused: snapshot.readingPaused,
      playedWordsCount: wordDeckProgress.playedCount,
      totalWordsCount: wordDeckProgress.totalCount,
      votingOptions: [],
      hasVoted: false,
      lockedOptionId: null,
      votedCount: snapshot.votedPlayerIds.length,
      winnerIds: [],
      winnerNames: [],
    });
    return;
  }

  const sortedByScore = [...snapshot.players].sort(
    (left, right) => right.score - left.score
  );
  const rank =
    sortedByScore.findIndex((player) => player.id === playerId) + 1 || 1;
  const winnerNames = snapshot.players
    .filter((player) => snapshot.winnerIds.includes(player.id))
    .map((player) => player.name);

  const connectedPlayers = snapshot.players.filter((player) => player.connected);
  const connectedSubmittedCount = connectedPlayers.filter((player) =>
    snapshot.submittedPlayerIds.includes(player.id)
  ).length;
  const connectedVotedCount = connectedPlayers.filter((player) =>
    snapshot.votedPlayerIds.includes(player.id)
  ).length;

  consoleClient.send(playerId, {
    type: "state",
    phase: snapshot.phase,
    mode: snapshot.mode,
    targetScore: snapshot.targetScore,
    totalRounds: snapshot.totalRounds,
    roundNumber: snapshot.roundNumber,
    currentWord: snapshot.currentWord,
    playerId,
    playerName: enginePlayer.name,
    playerColor: enginePlayer.color,
    score: enginePlayer.score,
    roundDelta: enginePlayer.roundDelta,
    rank,
    playerCount: snapshot.players.length,
    maximumPlayers: getEffectiveMaximumPlayers(),
    isActiveWriter: (snapshot.activeWriterIds ?? []).includes(playerId),
    activeWriterCount: snapshot.activeWriterIds?.length ?? snapshot.players.length,
    hasSubmitted: snapshot.submittedPlayerIds.includes(playerId),
    submittedCount: connectedSubmittedCount,
    activePlayerCount: connectedPlayers.length,
    readingIndex: snapshot.readingIndex,
    readingTotalCount: snapshot.options.length,
    readingPaused: snapshot.readingPaused,
    playedWordsCount: wordDeckProgress.playedCount,
    totalWordsCount: wordDeckProgress.totalCount,
    votingOptions:
      snapshot.phase === EnginePhaseValue.VOTING
        ? engine.getVotingOptionsForPlayer(playerId)
        : [],
    hasVoted: snapshot.votedPlayerIds.includes(playerId),
    lockedOptionId: engine.votes.get(playerId) ?? null,
    votedCount: connectedVotedCount,
    winnerIds: snapshot.winnerIds,
    winnerNames,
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

function startNewGame() {
  const effectiveCap = getEffectiveMaximumPlayers();
  const players = Array.from(sessionPlayers.values()).slice(0, effectiveCap);
  if (players.length < MINIMUM_PLAYERS) {
    return;
  }

  const groupConfig = getEffectiveGroupConfig(players.length);
  const effectiveMode =
    groupConfig.groupCount > 1
      ? GameModeValue.FIXED_ROUNDS
      : selectedMode;

  consoleClient.setQueuePolicy("locked");
  clearRevealTimer();
  recentAwardPopByPlayerId = {};
  lastRenderedReadingIndex = -1;

  engine = new BlufftionaryEngine({
    players,
    mode: effectiveMode,
    targetScore: selectedTargetScore,
    totalRounds: selectedTotalRounds,
    maximumPlayers: effectiveCap,
    writerGroupCount: groupConfig.groupCount > 1 ? groupConfig.groupCount : null,
  });
  engine.startRound(wordDeck.next());
  audio.playWordPop();

  showScreen("play");
  renderActiveStage();
  syncAllControllers();
}

function startNextWordRound() {
  if (!engine) {
    return;
  }
  clearRevealTimer();
  recentAwardPopByPlayerId = {};
  lastRenderedReadingIndex = -1;

  engine.startRound(wordDeck.next());
  audio.playWordPop();

  showScreen("play");
  renderActiveStage();
  syncAllControllers();
}

function returnToLobby() {
  clearRevealTimer();
  recentAwardPopByPlayerId = {};
  engine = null;
  promoteWaitingPlayers();
  consoleClient.setQueuePolicy("open");
  audio.setMusicMood("lobby");
  showScreen("lobby");
  renderLobby();
  syncAllControllers();
}

/**
 * 60 FPS frame loop driving the smooth reading progress bar.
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

  if (engine && engine.phase === EnginePhaseValue.READING) {
    const tickResult = engine.tickReading(deltaSeconds);
    if (tickResult.enteredVoting) {
      audio.playVotingOpen();
      renderActiveStage();
      syncAllControllers();
    } else if (tickResult.advancedToNextOption) {
      renderActiveStage();
      syncAllControllers();
    } else {
      const percent =
        engine.readingTotalSeconds > 0
          ? Math.max(
              0,
              Math.min(
                100,
                (engine.readingRemainingSeconds / engine.readingTotalSeconds) *
                  100
              )
            )
          : 0;
      readingTimerFill.style.width = `${percent.toFixed(1)}%`;
    }
  }

  window.requestAnimationFrame(animationLoop);
}

// SDK events
consoleClient.onPlayerJoin((playerId, name) => {
  const existingEnginePlayer = engine?.findPlayer(playerId);
  const displayName =
    name ??
    consoleClient.getPlayerName(playerId) ??
    existingEnginePlayer?.name ??
    `Player ${sessionPlayers.size + 1}`;
  registerOrUpdatePlayer(playerId, displayName);
  if (engine) {
    if (engine.handlePlayerReconnected(playerId, displayName)) {
      renderActiveStage();
      syncAllControllers();
      return;
    }
    syncController(playerId);
    return;
  }
  renderLobby();
  syncController(playerId);
});

consoleClient.onPlayerNameChange((playerId, name) => {
  registerOrUpdatePlayer(playerId, name);
  if (!engine) {
    renderLobby();
  } else {
    renderTopScoreboard();
  }
  syncAllControllers();
});

consoleClient.onPlayerReconnect((playerId) => {
  if (engine && engine.findPlayer(playerId)) {
    const existingName =
      consoleClient.getPlayerName(playerId) ?? engine.findPlayer(playerId)?.name;
    if (existingName) {
      registerOrUpdatePlayer(playerId, existingName);
    }
    engine.handlePlayerReconnected(playerId, existingName);
    renderActiveStage();
    syncAllControllers();
    return;
  }
  if (!engine && !sessionPlayers.has(playerId) && !waitingPlayers.has(playerId)) {
    const existingName =
      consoleClient.getPlayerName(playerId) ??
      `Player ${sessionPlayers.size + 1}`;
    registerOrUpdatePlayer(playerId, existingName);
    renderLobby();
  }
  syncController(playerId);
});

consoleClient.onProModeChange(() => {
  promoteWaitingPlayers();
  if (!engine) {
    renderLobby();
    syncAllControllers();
  }
});

writersMinusButton.addEventListener("click", () => {
  if (!consoleClient.isProMode()) return;
  groupCountManuallyAdjusted = true;
  const minGroups = sessionPlayers.size > MAXIMUM_PLAYERS ? 2 : 1;
  requestedGroupCount = Math.max(minGroups, requestedGroupCount - 1);
  renderLobby();
});

writersPlusButton.addEventListener("click", () => {
  if (!consoleClient.isProMode()) return;
  groupCountManuallyAdjusted = true;
  const maxGroups = getMaximumBluffGroupCount(sessionPlayers.size);
  requestedGroupCount = Math.min(maxGroups, requestedGroupCount + 1);
  renderLobby();
});

consoleClient.onPlayerLeave((playerId) => {
  const wasWaiting = waitingPlayers.delete(playerId);
  if (!wasWaiting) {
    sessionPlayers.delete(playerId);
    if (!engine) {
      promoteWaitingPlayers();
    }
  }

  if (engine) {
    const previousPhase = engine.phase;
    engine.handlePlayerDisconnected(playerId);
    const connectedCount = engine.getConnectedPlayers().length;
    if (connectedCount === 0 || engine.players.length < MINIMUM_PLAYERS) {
      returnToLobby();
      return;
    }
    if (
      previousPhase === EnginePhaseValue.WRITING &&
      engine.phase === EnginePhaseValue.READING
    ) {
      lastRenderedReadingIndex = -1;
    }
    if (
      previousPhase !== EnginePhaseValue.REVEALING &&
      engine.phase === EnginePhaseValue.REVEALING
    ) {
      audio.playVoterSlam();
      recentAwardPopByPlayerId = {};
      scheduleNextRevealStep();
    }
    renderActiveStage();
  } else {
    renderLobby();
  }
  syncAllControllers();
});

consoleClient.onMainControllerMessage((message) => {
  if (message.type !== "host_action") {
    return;
  }
  consoleClient.audio.unlock();
  if (message.action === "start_game") {
    if (!engine || engine.phase === EnginePhaseValue.GAME_OVER) {
      startNewGame();
    }
    return;
  }
  if (message.action === "return_to_lobby") {
    if (engine) {
      returnToLobby();
    }
    return;
  }
  if (message.action === "set_mode") {
    if (!engine) {
      setSelectedMode(message.mode);
    }
    return;
  }
  if (message.action === "set_target_score") {
    if (!engine) {
      setSelectedTargetScore(message.targetScore);
    }
    return;
  }
  if (message.action === "set_total_rounds") {
    if (!engine) {
      setSelectedTotalRounds(message.totalRounds);
    }
    return;
  }
  if (message.action === "reset_words") {
    if (!engine) {
      resetPlayedWords();
    }
    return;
  }
  if (!engine) {
    return;
  }
  if (
    message.action === "next_round" &&
    engine.phase === EnginePhaseValue.ROUND_SUMMARY
  ) {
    startNextWordRound();
  } else if (
    message.action === "advance_reading" &&
    engine.phase === EnginePhaseValue.READING
  ) {
    const result = engine.advanceReading();
    if (result.enteredVoting) {
      audio.playVotingOpen();
    }
    renderActiveStage();
    syncAllControllers();
  } else if (
    message.action === "toggle_reading_pause" &&
    engine.phase === EnginePhaseValue.READING
  ) {
    toggleReadingPause();
  } else if (
    message.action === "advance_reveal" &&
    engine.phase === EnginePhaseValue.REVEALING
  ) {
    stepRevealForward();
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!engine) {
    return;
  }

  if (message.type === "submit_definition") {
    const result = engine.submitDefinition(playerId, message.definition);
    if (!result.ok) {
      const errorText =
        result.reason === "definition_too_long"
          ? "Keep your definition under 180 characters."
          : result.reason === "empty_definition"
            ? "Type a definition first!"
            : "Could not submit right now.";
      consoleClient.send(playerId, {
        type: "submission_error",
        message: errorText,
      });
      return;
    }
    audio.playPlayerSubmitted();
    lastRenderedReadingIndex = -1;
    renderActiveStage();
    syncAllControllers();
    return;
  }

  if (message.type === "lock_vote") {
    const result = engine.lockVote(playerId, message.optionId);
    if (!result.ok) {
      return;
    }
    audio.playVoteLocked();
    if (result.allVoted) {
      audio.playVoterSlam();
      recentAwardPopByPlayerId = {};
      renderActiveStage();
      syncAllControllers();
      scheduleNextRevealStep();
    } else {
      renderActiveStage();
      syncAllControllers();
    }
  }
});

/**
 * @param {string} mode
 */
function setSelectedMode(mode) {
  if (mode !== GameModeValue.TARGET_SCORE && mode !== GameModeValue.FIXED_ROUNDS) {
    return;
  }
  selectedMode = mode;
  for (const candidate of modeChoiceButtons) {
    candidate.classList.toggle(
      "selected",
      candidate.getAttribute("data-mode") === selectedMode
    );
  }
  targetOptionsRow.style.display =
    selectedMode === GameModeValue.TARGET_SCORE ? "flex" : "none";
  roundsOptionsRow.style.display =
    selectedMode === GameModeValue.FIXED_ROUNDS ? "flex" : "none";
  syncAllControllers();
}

/**
 * @param {number} targetScore
 */
function setSelectedTargetScore(targetScore) {
  if (!VALID_TARGET_SCORES.has(targetScore)) {
    return;
  }
  selectedTargetScore = targetScore;
  for (const candidate of targetChoiceButtons) {
    candidate.classList.toggle(
      "selected",
      Number(candidate.getAttribute("data-target")) === selectedTargetScore
    );
  }
  syncAllControllers();
}

/**
 * @param {number} totalRounds
 */
function setSelectedTotalRounds(totalRounds) {
  if (!VALID_TOTAL_ROUNDS.has(totalRounds)) {
    return;
  }
  selectedTotalRounds = totalRounds;
  for (const candidate of roundsChoiceButtons) {
    candidate.classList.toggle(
      "selected",
      Number(candidate.getAttribute("data-rounds")) === selectedTotalRounds
    );
  }
  syncAllControllers();
}

function resetPlayedWords() {
  wordDeck.resetPlayed();
  renderLobby();
  syncAllControllers();
}

function toggleReadingPause() {
  if (!engine || engine.phase !== EnginePhaseValue.READING) {
    return;
  }
  engine.toggleReadingPaused();
  renderActiveStage();
  syncAllControllers();
}

// Mode selector bindings
for (const button of modeChoiceButtons) {
  button.addEventListener("click", () => {
    const mode = button.getAttribute("data-mode");
    if (mode) {
      setSelectedMode(mode);
    }
  });
}

for (const button of targetChoiceButtons) {
  button.addEventListener("click", () => {
    setSelectedTargetScore(Number(button.getAttribute("data-target")));
  });
}

for (const button of roundsChoiceButtons) {
  button.addEventListener("click", () => {
    setSelectedTotalRounds(Number(button.getAttribute("data-rounds")));
  });
}

startButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  startNewGame();
});

nextRoundButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  startNextWordRound();
});

playAgainButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  startNewGame();
});

playLobbyButton.addEventListener("click", returnToLobby);
endLobbyButton.addEventListener("click", returnToLobby);

resetWordsButton.addEventListener("click", () => {
  resetPlayedWords();
});

readingPauseButton.addEventListener("click", () => {
  toggleReadingPause();
});

readingNextButton.addEventListener("click", () => {
  if (!engine || engine.phase !== EnginePhaseValue.READING) {
    return;
  }
  const result = engine.advanceReading();
  if (result.enteredVoting) {
    audio.playVotingOpen();
  }
  renderActiveStage();
  syncAllControllers();
});

revealNextButton.addEventListener("click", () => {
  stepRevealForward();
});

// Convenient keyboard shortcuts on TV (Space / ArrowRight advances reading or reveal)
window.addEventListener("keydown", (event) => {
  if (!engine) {
    return;
  }
  if (event.code === "Space" || event.code === "ArrowRight") {
    if (engine.phase === EnginePhaseValue.READING) {
      event.preventDefault();
      const result = engine.advanceReading();
      if (result.enteredVoting) {
        audio.playVotingOpen();
      }
      renderActiveStage();
      syncAllControllers();
    } else if (engine.phase === EnginePhaseValue.REVEALING) {
      event.preventDefault();
      stepRevealForward();
    } else if (engine.phase === EnginePhaseValue.ROUND_SUMMARY) {
      event.preventDefault();
      startNextWordRound();
    }
  }
});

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
for (const existingPlayerId of consoleClient.getPlayers()) {
  const existingName =
    consoleClient.getPlayerName(existingPlayerId) ??
    `Player ${sessionPlayers.size + 1}`;
  registerOrUpdatePlayer(existingPlayerId, existingName);
}
renderLobby();
syncAllControllers();
void wordDeck.load().then(() => {
  if (!engine) {
    renderLobby();
    syncAllControllers();
  }
});
audio.startMusic("lobby");
window.requestAnimationFrame(animationLoop);
