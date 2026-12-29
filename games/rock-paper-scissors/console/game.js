import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import {
  renderBattleAnimationMarkup,
  renderThrowSvg,
  THROW_METADATA,
} from "/assets/artwork.js";
import {
  CHOICE_LABELS,
  EarlyRoundPacing,
  EliminationRule,
  EngineStage,
  FinalsFormat,
  GameMode,
  getRevealBeatWords,
  MatchStatus,
  nextPowerOfTwo,
  TournamentEngine,
  VsComputerEngine,
} from "./engine.js";
import { createSoundManager } from "./sound.js";

const consoleClient = createConsoleClient();
const soundManager = createSoundManager(consoleClient.audio);

const PICK_TIMEOUT_SECONDS = 10;
const PER_MATCH_ROUND_TIMEOUT_SECONDS = 14;
const REVEAL_BEAT_STEP_MILLISECONDS = 420;
const FAST_MATCH_BEAT_STEP_MILLISECONDS = 320;

const EASTER_EGG_SHOUTS = ["ROCK!", "PAPER!", "SCISSORS!", "LIZARD!", "SPOCK!!"];

// ================= DOM REFERENCES =================

const lobbyScreen = document.getElementById("lobby-screen");
const vsComputerScreen = document.getElementById("vs-computer-screen");
const tournamentScreen = document.getElementById("tournament-screen");
const championScreen = document.getElementById("champion-screen");

const gameTitleButton = document.getElementById("game-title");
const titleShoutBubble = document.getElementById("title-shout-bubble");
const easterEggBadge = document.getElementById("easter-egg-badge");
const musicToggleButton = document.getElementById("music-toggle-button");

const qrImage = document.getElementById("qr-image");
const lobbyPlayerCount = document.getElementById("lobby-player-count");
const lobbyRoster = document.getElementById("lobby-roster");
const lobbyStatusText = document.getElementById("lobby-status-text");
const startGameButton = document.getElementById("start-game-button");

const modeSelector = document.getElementById("mode-selector");
const vsComputerOptionsPanel = document.getElementById("vs-computer-options");
const tournamentOptionsPanel = document.getElementById("tournament-options");
const eliminationSelector = document.getElementById("elimination-selector");
const pacingSelector = document.getElementById("pacing-selector");
const finalsSelector = document.getElementById("finals-selector");
const bracketPreviewCopy = document.getElementById("bracket-preview-copy");

// Vs. Computer DOM
const cpuRoundTag = document.getElementById("cpu-round-tag");
const cpuRuleTag = document.getElementById("cpu-rule-tag");
const cpuSurvivorCounter = document.getElementById("cpu-survivor-counter");
const cpuLockedTag = document.getElementById("cpu-locked-tag");
const cpuTimerPill = document.getElementById("cpu-timer-pill");
const cpuLobbyButton = document.getElementById("cpu-lobby-button");
const cpuLockedStamp = document.getElementById("cpu-locked-stamp");
const cpuThrowDisplay = document.getElementById("cpu-throw-display");
const cpuOutcomeBanner = document.getElementById("cpu-outcome-banner");
const cpuMatchupStrip = document.getElementById("cpu-matchup-strip");
const cpuCrowdGrid = document.getElementById("cpu-crowd-grid");

// Tournament DOM
const tournamentRoundTag = document.getElementById("tournament-round-tag");
const tournamentPacingTag = document.getElementById("tournament-pacing-tag");
const tournamentProgressCounter = document.getElementById("tournament-progress-counter");
const tournamentTimerPill = document.getElementById("tournament-timer-pill");
const tournamentLobbyButton = document.getElementById("tournament-lobby-button");
const tournamentBoardView = document.getElementById("tournament-board-view");
const tournamentRoundBanner = document.getElementById("tournament-round-banner");
const tournamentMatchGrid = document.getElementById("tournament-match-grid");

// Spotlight DOM
const tournamentSpotlightView = document.getElementById("tournament-spotlight-view");
const spotlightMatchTitle = document.getElementById("spotlight-match-title");
const spotlightSeriesTag = document.getElementById("spotlight-series-tag");
const spotlightLeftFighter = document.getElementById("spotlight-left-fighter");
const spotlightLeftName = document.getElementById("spotlight-left-name");
const spotlightLeftPips = document.getElementById("spotlight-left-pips");
const spotlightLeftStatus = document.getElementById("spotlight-left-status");
const spotlightRightFighter = document.getElementById("spotlight-right-fighter");
const spotlightRightName = document.getElementById("spotlight-right-name");
const spotlightRightPips = document.getElementById("spotlight-right-pips");
const spotlightRightStatus = document.getElementById("spotlight-right-status");
const spotlightVsCrest = document.getElementById("spotlight-vs-crest");
const spotlightBattleStage = document.getElementById("spotlight-battle-stage");
const spotlightBracketRibbon = document.getElementById("spotlight-bracket-ribbon");

// Champion DOM
const championNameElement = document.getElementById("champion-name");
const championSubtitleElement = document.getElementById("champion-subtitle");
const championFinalBattle = document.getElementById("champion-final-battle");
const playAgainButton = document.getElementById("play-again-button");
const championLobbyButton = document.getElementById("champion-lobby-button");

// Reveal overlay DOM
const revealBeatOverlay = document.getElementById("reveal-beat-overlay");
const revealBeatWord = document.getElementById("reveal-beat-word");

// ================= STATE =================

let selectedMode = GameMode.VS_COMPUTER;
let selectedEliminationRule = EliminationRule.LOSERS_ONLY;
let selectedEarlyRoundPacing = EarlyRoundPacing.SYNCED;
let selectedFinalsFormat = FinalsFormat.BEST_OF_3_FINAL;

let lizardSpockEnabled = false;
let titleClickCount = 0;
let shoutHideTimer = null;

let currentScreen = "lobby"; // "lobby" | "playing" | "champion"
let activeEngine = null;
let sessionToken = 0;
let roundCountdownTimer = null;
let roundCountdownRemainingSeconds = 0;
let isRevealInProgress = false;
const inFlightMatchIds = new Set();
const animatedMatchResolutions = new Map();

qrImage.src = consoleClient.qrCodeUrl;

// ================= HELPERS =================

function delay(milliseconds) {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

function getConnectedNamedPlayers() {
  return consoleClient
    .getPlayers()
    .map((playerId) => ({
      id: playerId,
      name: consoleClient.getPlayerName(playerId),
    }))
    .filter((player) => Boolean(player.name));
}

function clearRoundTimer() {
  if (roundCountdownTimer !== null) {
    clearInterval(roundCountdownTimer);
    roundCountdownTimer = null;
  }
}

function startRoundTimer(durationSeconds, timerElement, onExpire) {
  clearRoundTimer();
  roundCountdownRemainingSeconds = durationSeconds;
  updateTimerDisplay(timerElement, roundCountdownRemainingSeconds);
  const capturedToken = sessionToken;

  roundCountdownTimer = setInterval(() => {
    if (capturedToken !== sessionToken) {
      clearRoundTimer();
      return;
    }
    roundCountdownRemainingSeconds -= 1;
    updateTimerDisplay(timerElement, Math.max(0, roundCountdownRemainingSeconds));
    if (roundCountdownRemainingSeconds <= 0) {
      clearRoundTimer();
      onExpire();
    }
  }, 1000);
}

function updateTimerDisplay(timerElement, seconds) {
  timerElement.textContent = `${seconds}s`;
  timerElement.classList.toggle("urgent", seconds <= 3);
}

function showOnlyScreen(targetScreen) {
  lobbyScreen.classList.toggle("hidden", targetScreen !== lobbyScreen);
  vsComputerScreen.classList.toggle("hidden", targetScreen !== vsComputerScreen);
  tournamentScreen.classList.toggle("hidden", targetScreen !== tournamentScreen);
  championScreen.classList.toggle("hidden", targetScreen !== championScreen);
}

function applyDensityClass(element, count, mediumThreshold, highThreshold) {
  element.classList.toggle(
    "density-medium",
    count > mediumThreshold && count <= highThreshold
  );
  element.classList.toggle("density-high", count > highThreshold);
}

function setActivePill(container, dataAttribute, selectedValue) {
  for (const button of container.querySelectorAll(".option-pill")) {
    button.classList.toggle(
      "active",
      button.getAttribute(dataAttribute) === selectedValue
    );
  }
}

// ================= EASTER EGG TITLE =================

function setLizardSpockMode(enabled) {
  lizardSpockEnabled = enabled;
  document.body.classList.toggle("lizard-spock-active", enabled);
  gameTitleButton.textContent = enabled
    ? "ROCK PAPER SCISSORS LIZARD SPOCK"
    : "ROCK PAPER SCISSORS";
  easterEggBadge.classList.toggle("hidden", !enabled);
  if (!enabled) {
    titleClickCount = 0;
  }
  broadcastLobbyState();
}

function triggerTitleShout(shoutText) {
  gameTitleButton.classList.remove("yelling");
  void gameTitleButton.offsetWidth;
  gameTitleButton.classList.add("yelling");

  titleShoutBubble.textContent = shoutText;
  titleShoutBubble.classList.remove("hidden");
  titleShoutBubble.style.animation = "none";
  void titleShoutBubble.offsetWidth;
  titleShoutBubble.style.animation = "";

  if (shoutHideTimer !== null) {
    clearTimeout(shoutHideTimer);
  }
  shoutHideTimer = setTimeout(() => {
    titleShoutBubble.classList.add("hidden");
    shoutHideTimer = null;
  }, 1100);
}

function handleEasterEggTitleTap() {
  consoleClient.audio.unlock();
  if (lizardSpockEnabled) {
    triggerTitleShout("SPOCK!!");
    soundManager.playEasterEggClickSound(5);
    return;
  }
  titleClickCount = Math.min(5, titleClickCount + 1);
  const shoutWord = EASTER_EGG_SHOUTS[titleClickCount - 1];
  triggerTitleShout(shoutWord);

  if (titleClickCount >= 5) {
    soundManager.playEasterEggUnlockSound();
    setLizardSpockMode(true);
  } else {
    soundManager.playEasterEggClickSound(titleClickCount);
  }
}

function handleEasterEggDisable() {
  consoleClient.audio.unlock();
  setLizardSpockMode(false);
  triggerTitleShout("CLASSIC RPS!");
}

gameTitleButton.addEventListener("click", handleEasterEggTitleTap);

easterEggBadge.addEventListener("click", handleEasterEggDisable);

// ================= LOBBY RENDERING & CONTROLS =================

function broadcastLobbyState() {
  if (currentScreen !== "lobby") return;
  consoleClient.broadcast({
    type: "lobby",
    mode: selectedMode,
    eliminationRule: selectedEliminationRule,
    earlyRoundPacing: selectedEarlyRoundPacing,
    finalsFormat: selectedFinalsFormat,
    lizardSpockEnabled,
    playerCount: getConnectedNamedPlayers().length,
  });
}

function renderLobby() {
  const players = getConnectedNamedPlayers();
  lobbyPlayerCount.textContent = `${players.length} / 128 Joined`;

  applyDensityClass(lobbyRoster, players.length, 16, 48);

  if (players.length === 0) {
    lobbyRoster.innerHTML =
      '<div class="roster-empty">Waiting for challengers to scan in...</div>';
  } else {
    lobbyRoster.innerHTML = players
      .map(
        (player) =>
          `<span class="roster-chip">${escapeHtml(player.name)}</span>`
      )
      .join("");
  }

  vsComputerOptionsPanel.classList.toggle(
    "hidden",
    selectedMode !== GameMode.VS_COMPUTER
  );
  tournamentOptionsPanel.classList.toggle(
    "hidden",
    selectedMode !== GameMode.TOURNAMENT
  );

  if (selectedMode === GameMode.TOURNAMENT) {
    if (players.length >= 2) {
      const bracketSize = nextPowerOfTwo(Math.min(players.length, 128));
      const botCount = bracketSize - Math.min(players.length, 128);
      bracketPreviewCopy.textContent =
        botCount === 0
          ? `${bracketSize}-player bracket ready (no bots needed). Zooms into Center Stage at the Semifinals!`
          : `${players.length} players + ${botCount} bot${botCount === 1 ? "" : "s"} = ${bracketSize}-player bracket (no bot vs. bot in Round 1). Zooms into Center Stage at the Semifinals!`;
    } else {
      bracketPreviewCopy.textContent =
        "Bracket automatically pads to a power of 2 with bots (never bot vs. bot in Round 1) and zooms into Center Stage starting at the Semifinals!";
    }
  }

  const canStart = players.length >= 2 && players.length <= 128;
  startGameButton.disabled = !canStart;

  if (players.length < 2) {
    lobbyStatusText.textContent = "Need at least 2 players to start!";
  } else if (players.length > 128) {
    lobbyStatusText.textContent = "Maximum 128 players supported!";
  } else {
    lobbyStatusText.textContent = `${players.length} challengers ready for battle!`;
  }

  broadcastLobbyState();
}

modeSelector.addEventListener("click", (event) => {
  const button = event.target.closest(".option-pill");
  if (!button) return;
  selectedMode = button.dataset.mode;
  setActivePill(modeSelector, "data-mode", selectedMode);
  renderLobby();
});

eliminationSelector.addEventListener("click", (event) => {
  const button = event.target.closest(".option-pill");
  if (!button) return;
  selectedEliminationRule = button.dataset.rule;
  setActivePill(eliminationSelector, "data-rule", selectedEliminationRule);
  broadcastLobbyState();
});

pacingSelector.addEventListener("click", (event) => {
  const button = event.target.closest(".option-pill");
  if (!button) return;
  selectedEarlyRoundPacing = button.dataset.pacing;
  setActivePill(pacingSelector, "data-pacing", selectedEarlyRoundPacing);
  broadcastLobbyState();
});

finalsSelector.addEventListener("click", (event) => {
  const button = event.target.closest(".option-pill");
  if (!button) return;
  selectedFinalsFormat = button.dataset.finals;
  setActivePill(finalsSelector, "data-finals", selectedFinalsFormat);
  broadcastLobbyState();
});

musicToggleButton.addEventListener("click", () => {
  consoleClient.audio.unlock();
  const enabled = soundManager.toggleMusic();
  musicToggleButton.textContent = enabled ? "Music: On" : "Music: Off";
});

function returnToLobby() {
  sessionToken += 1;
  clearRoundTimer();
  isRevealInProgress = false;
  inFlightMatchIds.clear();
  animatedMatchResolutions.clear();
  activeEngine = null;
  currentScreen = "lobby";
  consoleClient.setQueuePolicy("open");
  soundManager.setMusicDucked(false);
  revealBeatOverlay.classList.add("hidden");
  showOnlyScreen(lobbyScreen);
  renderLobby();
}

cpuLobbyButton.addEventListener("click", returnToLobby);
tournamentLobbyButton.addEventListener("click", returnToLobby);
championLobbyButton.addEventListener("click", returnToLobby);

// ================= GLOBAL REVEAL BEAT =================

async function runRoomWideRevealBeat(capturedToken) {
  const beatWords = getRevealBeatWords(lizardSpockEnabled);
  soundManager.setMusicDucked(true);
  revealBeatOverlay.classList.remove("hidden");

  for (let stepIndex = 0; stepIndex < beatWords.length; stepIndex += 1) {
    if (capturedToken !== sessionToken) {
      revealBeatOverlay.classList.add("hidden");
      soundManager.setMusicDucked(false);
      return false;
    }

    const word = beatWords[stepIndex];
    const isFinalBeat = stepIndex === beatWords.length - 1;

    revealBeatWord.textContent = word;
    revealBeatWord.classList.toggle("final-beat", isFinalBeat);
    revealBeatWord.style.animation = "none";
    void revealBeatWord.offsetWidth;
    revealBeatWord.style.animation = "";

    soundManager.playRevealBeat(stepIndex, beatWords.length, lizardSpockEnabled);
    consoleClient.broadcast({
      type: "reveal_beat",
      word,
      stepIndex,
      totalSteps: beatWords.length,
      isFinalBeat,
    });

    await delay(isFinalBeat ? 460 : REVEAL_BEAT_STEP_MILLISECONDS);
  }

  revealBeatOverlay.classList.add("hidden");
  soundManager.setMusicDucked(false);
  return capturedToken === sessionToken;
}

// ================= MODE 1: VS COMPUTER =================

function startVsComputerGame(players) {
  activeEngine = new VsComputerEngine({
    players,
    eliminationRule: selectedEliminationRule,
    lizardSpockEnabled,
  });
  currentScreen = "playing";
  showOnlyScreen(vsComputerScreen);
  soundManager.startBackgroundGroove();
  beginVsComputerRound();
}

function renderVsComputerCrowd(roundSummary = null) {
  const allPlayers = activeEngine.getAllPlayers();
  applyDensityClass(cpuCrowdGrid, allPlayers.length, 20, 48);

  cpuCrowdGrid.innerHTML = allPlayers
    .map((player) => {
      let stateClass = "";
      let statusLabel = "CHOOSING";
      let iconHtml = "";

      if (roundSummary && roundSummary.resultsByPlayerId[player.id]) {
        const result = roundSummary.resultsByPlayerId[player.id];
        iconHtml = `<div class="crowd-tile-icon">${renderThrowSvg(result.playerChoice)}</div>`;
        if (result.eliminated) {
          stateClass = "just-eliminated";
          statusLabel = "OUT!";
        } else if (result.status === "won") {
          stateClass = "won";
          statusLabel = "SAFE!";
        } else if (result.status === "tied") {
          stateClass = "tied";
          statusLabel =
            roundSummary.outcome === "redo_wipeout" ? "REDO!" : "TIE - SAFE";
        } else {
          stateClass = "tied";
          statusLabel = "REDO!";
        }
      } else if (!player.alive) {
        stateClass = "eliminated";
        statusLabel = `OUT R${player.eliminatedOnRound}`;
      } else if (player.currentChoice !== null) {
        stateClass = "locked";
        statusLabel = "LOCKED";
      }

      return `
        <div class="crowd-tile ${stateClass}">
          <div class="crowd-tile-name">${escapeHtml(player.name)}</div>
          ${iconHtml}
          <div class="crowd-tile-status">${statusLabel}</div>
        </div>
      `;
    })
    .join("");
}

function updateVsComputerHeader() {
  const alivePlayers = activeEngine.getAlivePlayers();
  cpuRoundTag.textContent = `ROUND ${activeEngine.roundNumber}`;
  cpuRuleTag.textContent =
    activeEngine.eliminationRule === EliminationRule.LOSERS_ONLY
      ? "ONLY LOSERS OUT"
      : "LOSERS & TIES OUT";
  cpuSurvivorCounter.textContent = String(alivePlayers.length);
  cpuLockedTag.textContent = `${activeEngine.getLockedCount()} / ${alivePlayers.length} LOCKED`;
}

function beginVsComputerRound() {
  const capturedToken = sessionToken;
  isRevealInProgress = false;

  updateVsComputerHeader();
  cpuLockedStamp.textContent = "CPU LOCKED IN";
  cpuLockedStamp.classList.remove("revealed");
  cpuThrowDisplay.innerHTML = `
    <div class="cpu-vault-box">
      <div class="cpu-vault-q">?</div>
      <div>LOCKED</div>
    </div>
  `;
  cpuOutcomeBanner.classList.add("hidden");
  cpuMatchupStrip.classList.add("hidden");

  soundManager.playComputerLockedSound();
  renderVsComputerCrowd(null);

  const availableChoices = activeEngine.getAvailableChoices();
  const deadlineMilliseconds = Date.now() + PICK_TIMEOUT_SECONDS * 1000;

  for (const player of activeEngine.getAllPlayers()) {
    if (player.alive) {
      consoleClient.send(player.id, {
        type: "pick",
        mode: GameMode.VS_COMPUTER,
        roundLabel: `Round ${activeEngine.roundNumber}`,
        opponentName: "The Computer",
        computerLocked: true,
        availableChoices,
        lizardSpockEnabled,
        deadlineMilliseconds,
      });
    } else {
      consoleClient.send(player.id, {
        type: "spectating",
        headline: "Eliminated",
        subtitle: `Watching Round ${activeEngine.roundNumber} (${activeEngine.getAlivePlayers().length} survivors left)`,
      });
    }
  }

  startRoundTimer(PICK_TIMEOUT_SECONDS, cpuTimerPill, () => {
    if (capturedToken !== sessionToken || isRevealInProgress) return;
    void runVsComputerReveal();
  });
}

async function runVsComputerReveal() {
  if (isRevealInProgress || !activeEngine) return;
  isRevealInProgress = true;
  clearRoundTimer();
  const capturedToken = sessionToken;

  const beatCompleted = await runRoomWideRevealBeat(capturedToken);
  if (!beatCompleted || !activeEngine) return;

  const summary = activeEngine.resolveRound();
  const cpuMetadata = THROW_METADATA[summary.computerChoice];

  cpuLockedStamp.textContent = `CPU THREW ${cpuMetadata.label.toUpperCase()}!`;
  cpuLockedStamp.classList.add("revealed");
  cpuThrowDisplay.innerHTML = renderThrowSvg(summary.computerChoice);

  const soundAnimation =
    summary.eliminatedIds.length > 0
      ? "crush"
      : summary.outcome === "redo_wipeout"
        ? "clash"
        : "wrap";
  soundManager.playKnockoutSound(soundAnimation);

  cpuOutcomeBanner.classList.remove("hidden");
  if (summary.outcome === "champion") {
    cpuOutcomeBanner.textContent = `${summary.champion.name} IS THE LAST ONE STANDING!`;
  } else if (summary.outcome === "redo_wipeout") {
    cpuOutcomeBanner.textContent = "TOTAL WIPEOUT — EVERYONE STAYS IN! REDO!";
  } else if (summary.outcome === "redo_no_eliminations") {
    cpuOutcomeBanner.textContent = "EVERYONE SURVIVED — THROW AGAIN!";
  } else {
    cpuOutcomeBanner.textContent = `${summary.eliminatedIds.length} KNOCKED OUT • ${summary.survivorIds.length} SURVIVE!`;
  }

  // Show compact breakdown of winning vs losing matchups against the CPU
  const matchupTallies = new Map();
  for (const entry of Object.values(summary.resultsByPlayerId)) {
    const key = `${entry.playerChoice}_${entry.status}`;
    const existing = matchupTallies.get(key) ?? {
      choice: entry.playerChoice,
      status: entry.status,
      headline: entry.matchup.headline,
      count: 0,
    };
    existing.count += 1;
    matchupTallies.set(key, existing);
  }
  cpuMatchupStrip.innerHTML = Array.from(matchupTallies.values())
    .sort((first, second) => second.count - first.count)
    .slice(0, 4)
    .map((item) => {
      const pillClass = item.status === "won" ? "win" : item.status === "lost" ? "loss" : "";
      return `
        <div class="cpu-matchup-pill ${pillClass}">
          <span>${CHOICE_LABELS[item.choice]} (${item.count})</span>
          <span>${item.status === "tied" ? "TIED" : item.headline}</span>
        </div>
      `;
    })
    .join("");
  cpuMatchupStrip.classList.remove("hidden");

  updateVsComputerHeader();
  renderVsComputerCrowd(summary);

  // Send every alive player their animated battle result on their phone
  for (const entry of Object.values(summary.resultsByPlayerId)) {
    const didWin = entry.status === "won";
    const isTie = entry.status === "tied";
    consoleClient.send(entry.playerId, {
      type: "match_result",
      didAdvance: !entry.eliminated,
      isRedo:
        summary.outcome === "redo_wipeout" ||
        summary.outcome === "redo_no_eliminations",
      winningChoice: entry.matchup.winningChoice,
      losingChoice: entry.matchup.losingChoice,
      animation: entry.matchup.animation,
      headline:
        summary.outcome === "redo_wipeout"
          ? "WIPEOUT REDO!"
          : entry.eliminated
            ? "KNOCKED OUT!"
            : didWin
              ? entry.matchup.headline
              : isTie
                ? "TIE — SAFE!"
                : "SAFE!",
      summary: `${entry.matchup.summary} (CPU threw ${CHOICE_LABELS[summary.computerChoice]})`,
    });
  }

  await delay(2700);
  if (capturedToken !== sessionToken || !activeEngine) return;

  if (summary.outcome === "champion") {
    const winningEntry = summary.resultsByPlayerId[summary.champion.id];
    showChampionScreen({
      championName: summary.champion.name,
      subtitle: `Outlasted ${activeEngine.getAllPlayers().length - 1} challengers in ${summary.roundNumber} round${summary.roundNumber === 1 ? "" : "s"}!`,
      finalBattle: winningEntry
        ? {
            winningChoice: winningEntry.matchup.winningChoice,
            losingChoice: winningEntry.matchup.losingChoice,
            animation: winningEntry.matchup.animation,
            headline: winningEntry.matchup.headline,
            summary: winningEntry.matchup.summary,
          }
        : null,
    });
    return;
  }

  activeEngine.startNextRound();
  beginVsComputerRound();
}

// ================= MODE 2: TOURNAMENT =================

function startTournamentGame(players) {
  activeEngine = new TournamentEngine({
    players,
    earlyRoundPacing: selectedEarlyRoundPacing,
    finalsFormat: selectedFinalsFormat,
    lizardSpockEnabled,
  });
  animatedMatchResolutions.clear();
  inFlightMatchIds.clear();
  currentScreen = "playing";
  showOnlyScreen(tournamentScreen);
  soundManager.startBackgroundGroove();
  beginTournamentRound();
}

function updateTournamentHeader() {
  const roundMatches = activeEngine.getCurrentRoundMatches();
  const decidedCount = roundMatches.filter(
    (match) => match.status === MatchStatus.DECIDED
  ).length;

  tournamentRoundTag.textContent = activeEngine.getCurrentRoundName().toUpperCase();
  if (activeEngine.isSpotlightRound()) {
    tournamentPacingTag.textContent = "CENTER STAGE SPOTLIGHT";
  } else {
    tournamentPacingTag.textContent =
      activeEngine.earlyRoundPacing === EarlyRoundPacing.SYNCED
        ? "SYNCED ROUNDS"
        : "FAST PER-MATCH";
  }
  tournamentProgressCounter.textContent = `${decidedCount} / ${roundMatches.length}`;
}

function renderTournamentMatchBoard() {
  const roundMatches = activeEngine.getCurrentRoundMatches();
  applyDensityClass(tournamentMatchGrid, roundMatches.length, 8, 20);

  tournamentMatchGrid.innerHTML = roundMatches
    .map((match) => {
      const resolution = animatedMatchResolutions.get(match.id) ?? match.lastResolution;
      const isDecided = match.status === MatchStatus.DECIDED;
      const isTieRedo = !isDecided && resolution && resolution.winnerSide === "tie";
      const cardClass = isDecided ? "decided" : isTieRedo ? "tie-redo" : "";

      const firstWinner = isDecided && match.winner?.id === match.firstContestant.id;
      const secondWinner = isDecided && match.winner?.id === match.secondContestant.id;

      const renderRow = (contestant, isLocked, isWinner, isLoser) => `
        <div class="match-contestant-row ${isWinner ? "winner" : isLoser ? "loser" : ""}">
          <div class="contestant-name-wrap">
            <span class="contestant-name">${escapeHtml(contestant.name)}</span>
            ${contestant.isBot ? '<span class="bot-badge">CPU</span>' : ""}
          </div>
          ${
            isDecided
              ? `<span>${isWinner ? "WIN" : "OUT"}</span>`
              : `<span class="lock-pip ${isLocked ? "locked" : ""}"></span>`
          }
        </div>
      `;

      const battleMarkup = resolution
        ? renderBattleAnimationMarkup({
            winningChoice: resolution.winningChoice,
            losingChoice: resolution.losingChoice,
            animation: resolution.animation,
            headline: isTieRedo ? "CLASH! RE-THROW" : resolution.headline,
            summary: resolution.summary,
            compact: true,
          })
        : "";

      return `
        <div class="match-card ${cardClass}">
          <div class="match-card-header">
            <span>Match ${match.matchIndex + 1}</span>
            <span>${isDecided ? "ADVANCES" : isTieRedo ? "TIEBREAKER" : "LIVE"}</span>
          </div>
          ${renderRow(
            match.firstContestant,
            match.firstChoice !== null,
            firstWinner,
            secondWinner
          )}
          ${renderRow(
            match.secondContestant,
            match.secondChoice !== null,
            secondWinner,
            firstWinner
          )}
          ${battleMarkup}
        </div>
      `;
    })
    .join("");
}

function renderSpotlightRibbon() {
  const roundMatches = activeEngine.getCurrentRoundMatches();
  const roundLabel =
    roundMatches.length === 2 ? "Semifinal" : "Grand Final";

  spotlightBracketRibbon.innerHTML = roundMatches
    .map((match, index) => {
      const isActive =
        index === activeEngine.activeSpotlightMatchIndex &&
        match.status !== MatchStatus.DECIDED;
      const isDecided = match.status === MatchStatus.DECIDED;
      const title =
        roundMatches.length === 2 ? `${roundLabel} ${index + 1}` : roundLabel;
      const summary = isDecided
        ? `${escapeHtml(match.winner.name)} advances`
        : `${escapeHtml(match.firstContestant.name)} vs ${escapeHtml(match.secondContestant.name)}`;
      return `
        <div class="ribbon-match-chip ${isActive ? "active" : isDecided ? "decided" : ""}">
          ${title}: ${summary}
        </div>
      `;
    })
    .join("");
}

function renderSeriesPips(element, wins, winsNeeded) {
  if (winsNeeded <= 1) {
    element.innerHTML = "";
    return;
  }
  element.innerHTML = Array.from({ length: winsNeeded }, (_, index) => {
    const wonClass = index < wins ? "won" : "";
    return `<span class="series-pip ${wonClass}"></span>`;
  }).join("");
}

function renderSpotlightView(resolution = null) {
  const match = activeEngine.getActiveSpotlightMatch();
  if (!match) return;

  const roundMatches = activeEngine.getCurrentRoundMatches();
  spotlightMatchTitle.textContent =
    roundMatches.length === 2
      ? `SEMIFINAL ${activeEngine.activeSpotlightMatchIndex + 1}`
      : "GRAND FINAL";
  spotlightSeriesTag.textContent =
    match.bestOf > 1 ? `BEST OF ${match.bestOf}` : "SUDDEN DEATH";

  spotlightLeftName.textContent = match.firstContestant.isBot
    ? `${match.firstContestant.name} (CPU)`
    : match.firstContestant.name;
  spotlightRightName.textContent = match.secondContestant.isBot
    ? `${match.secondContestant.name} (CPU)`
    : match.secondContestant.name;

  renderSeriesPips(spotlightLeftPips, match.firstWins, match.winsNeeded);
  renderSeriesPips(spotlightRightPips, match.secondWins, match.winsNeeded);

  spotlightLeftFighter.classList.remove("winner-highlight", "loser-dim");
  spotlightRightFighter.classList.remove("winner-highlight", "loser-dim");

  if (resolution) {
    spotlightVsCrest.classList.add("hidden");
    spotlightBattleStage.classList.remove("hidden");
    spotlightBattleStage.innerHTML = renderBattleAnimationMarkup({
      winningChoice: resolution.winningChoice,
      losingChoice: resolution.losingChoice,
      animation: resolution.animation,
      headline: resolution.headline,
      summary: resolution.summary,
      compact: false,
    });

    spotlightLeftStatus.textContent = CHOICE_LABELS[resolution.firstChoice];
    spotlightRightStatus.textContent = CHOICE_LABELS[resolution.secondChoice];
    spotlightLeftStatus.classList.add("locked");
    spotlightRightStatus.classList.add("locked");

    if (resolution.winnerSide === "first") {
      spotlightLeftFighter.classList.add("winner-highlight");
      spotlightRightFighter.classList.add("loser-dim");
    } else if (resolution.winnerSide === "second") {
      spotlightRightFighter.classList.add("winner-highlight");
      spotlightLeftFighter.classList.add("loser-dim");
    }
  } else {
    spotlightVsCrest.classList.remove("hidden");
    spotlightBattleStage.classList.add("hidden");

    const firstLocked = match.firstChoice !== null;
    const secondLocked = match.secondChoice !== null;
    spotlightLeftStatus.textContent = firstLocked
      ? match.firstContestant.isBot
        ? "CPU LOCKED IN"
        : "LOCKED IN"
      : "CHOOSING...";
    spotlightRightStatus.textContent = secondLocked
      ? match.secondContestant.isBot
        ? "CPU LOCKED IN"
        : "LOCKED IN"
      : "CHOOSING...";
    spotlightLeftStatus.classList.toggle("locked", firstLocked);
    spotlightRightStatus.classList.toggle("locked", secondLocked);
  }

  renderSpotlightRibbon();
}

function sendPickPromptForMatch(match, deadlineMilliseconds) {
  const availableChoices = activeEngine.getAvailableChoices();
  const pairs = [
    [match.firstContestant, match.secondContestant, match.firstChoice],
    [match.secondContestant, match.firstContestant, match.secondChoice],
  ];

  for (const [contestant, opponent, existingChoice] of pairs) {
    if (contestant.isBot) continue;
    if (existingChoice !== null) continue;
    consoleClient.send(contestant.id, {
      type: "pick",
      mode: GameMode.TOURNAMENT,
      roundLabel:
        match.bestOf > 1
          ? `${match.roundName} (Best of ${match.bestOf})`
          : match.roundName,
      opponentName: opponent.isBot ? `${opponent.name} (CPU)` : opponent.name,
      computerLocked: opponent.isBot,
      availableChoices,
      lizardSpockEnabled,
      deadlineMilliseconds,
    });
  }
}

function notifyTournamentSpectators(headline, subtitle) {
  const activePlayerIds = new Set();
  for (const match of activeEngine.getActiveMatches()) {
    if (!match.firstContestant.isBot) activePlayerIds.add(match.firstContestant.id);
    if (!match.secondContestant.isBot) activePlayerIds.add(match.secondContestant.id);
  }

  const advancingIds = new Set(
    activeEngine
      .getCurrentRoundMatches()
      .filter((match) => match.status === MatchStatus.DECIDED && match.winner)
      .map((match) => match.winner.id)
  );

  for (const contestant of activeEngine.contestants.values()) {
    if (contestant.isBot || activePlayerIds.has(contestant.id)) continue;
    const isWaitingNextRound = advancingIds.has(contestant.id);
    consoleClient.send(contestant.id, {
      type: "spectating",
      headline: isWaitingNextRound ? "You Advanced!" : headline,
      subtitle: isWaitingNextRound
        ? `Waiting for ${activeEngine.getCurrentRoundName()} to finish...`
        : subtitle,
    });
  }
}

function sendMatchResolutionToParticipants(resolution) {
  const pairs = [
    [resolution.firstContestant, resolution.secondContestant, "first"],
    [resolution.secondContestant, resolution.firstContestant, "second"],
  ];

  for (const [contestant, opponent, side] of pairs) {
    if (contestant.isBot) continue;
    const isTie = resolution.winnerSide === "tie";
    const wonThrow = resolution.winnerSide === side;
    const isMatchWinner =
      resolution.matchDecided && resolution.matchWinner?.id === contestant.id;

    let headline = resolution.headline;
    if (isTie) {
      headline = "CLASH — RE-THROW!";
    } else if (resolution.matchDecided) {
      headline = isMatchWinner ? "YOU ADVANCE!" : "KNOCKED OUT!";
    } else {
      headline = wonThrow ? "POINT SCORED!" : "OPPONENT SCORED!";
    }

    consoleClient.send(contestant.id, {
      type: "match_result",
      didAdvance: isMatchWinner || !resolution.matchDecided,
      isRedo: isTie,
      winningChoice: resolution.winningChoice,
      losingChoice: resolution.losingChoice,
      animation: resolution.animation,
      headline,
      summary: `${resolution.summary} vs ${opponent.name}`,
    });
  }
}

function beginTournamentRound() {
  const capturedToken = sessionToken;
  isRevealInProgress = false;
  inFlightMatchIds.clear();
  animatedMatchResolutions.clear();

  // Auto-resolve any bot-vs-bot matches that can occur in Round 2+
  const botResolutions = activeEngine.resolveAnyReadyBotOnlyMatches();
  for (const resolution of botResolutions) {
    animatedMatchResolutions.set(resolution.matchId, resolution);
  }

  updateTournamentHeader();

  if (activeEngine.isCurrentRoundFinished()) {
    void completeTournamentRound(capturedToken);
    return;
  }

  if (activeEngine.isSpotlightRound()) {
    tournamentBoardView.classList.add("hidden");
    tournamentSpotlightView.classList.remove("hidden");
    soundManager.playSpotlightBellSound();
    beginSpotlightThrow();
    return;
  }

  tournamentSpotlightView.classList.add("hidden");
  tournamentBoardView.classList.remove("hidden");
  beginEarlyTournamentPicking();
}

function beginEarlyTournamentPicking() {
  const capturedToken = sessionToken;
  const activeMatches = activeEngine.getActiveMatches();
  const isPerMatch = activeEngine.earlyRoundPacing === EarlyRoundPacing.PER_MATCH;
  const timeoutSeconds = isPerMatch
    ? PER_MATCH_ROUND_TIMEOUT_SECONDS
    : PICK_TIMEOUT_SECONDS;
  const deadlineMilliseconds = Date.now() + timeoutSeconds * 1000;

  tournamentRoundBanner.textContent = isPerMatch
    ? `${activeEngine.getCurrentRoundName()} — Matches resolve live as soon as both players lock in!`
    : `${activeEngine.getCurrentRoundName()} — Lock in your throw for the room-wide reveal!`;

  updateTournamentHeader();
  renderTournamentMatchBoard();

  for (const match of activeMatches) {
    sendPickPromptForMatch(match, deadlineMilliseconds);
  }
  notifyTournamentSpectators(
    `Watching ${activeEngine.getCurrentRoundName()}`,
    "Cheer on the remaining challengers!"
  );

  startRoundTimer(timeoutSeconds, tournamentTimerPill, () => {
    if (capturedToken !== sessionToken) return;
    if (isPerMatch) {
      void forceResolveRemainingPerMatchRound(capturedToken);
    } else {
      void runSyncedTournamentBatchReveal();
    }
  });
}

async function runSyncedTournamentBatchReveal() {
  if (isRevealInProgress || !activeEngine) return;
  isRevealInProgress = true;
  clearRoundTimer();
  const capturedToken = sessionToken;

  const beatCompleted = await runRoomWideRevealBeat(capturedToken);
  if (!beatCompleted || !activeEngine) return;

  const batch = activeEngine.resolveAllActiveMatches();
  for (const resolution of batch.resolutions) {
    animatedMatchResolutions.set(resolution.matchId, resolution);
    sendMatchResolutionToParticipants(resolution);
  }

  const firstDecisive = batch.resolutions.find(
    (resolution) => resolution.winnerSide !== "tie"
  );
  soundManager.playKnockoutSound(firstDecisive?.animation ?? "clash");

  updateTournamentHeader();
  renderTournamentMatchBoard();

  const tiedCount = batch.resolutions.filter(
    (resolution) => resolution.winnerSide === "tie"
  ).length;
  tournamentRoundBanner.textContent = batch.roundFinished
    ? `${activeEngine.getCurrentRoundName()} complete! Advancing winners...`
    : `${tiedCount} tied match${tiedCount === 1 ? "" : "es"} — quick tiebreaker coming up!`;

  await delay(2500);
  if (capturedToken !== sessionToken || !activeEngine) return;

  isRevealInProgress = false;
  if (batch.roundFinished) {
    await completeTournamentRound(capturedToken);
  } else {
    beginEarlyTournamentPicking();
  }
}

async function runSingleMatchPerMatchReveal(match) {
  if (inFlightMatchIds.has(match.id) || match.status === MatchStatus.DECIDED) {
    return;
  }
  inFlightMatchIds.add(match.id);
  const capturedToken = sessionToken;

  const beatWords = getRevealBeatWords(lizardSpockEnabled);
  const humanIds = [match.firstContestant, match.secondContestant]
    .filter((contestant) => !contestant.isBot)
    .map((contestant) => contestant.id);

  // Run a crisp reveal beat on the two fighters' phones
  for (let stepIndex = 0; stepIndex < beatWords.length; stepIndex += 1) {
    if (capturedToken !== sessionToken || !activeEngine) {
      inFlightMatchIds.delete(match.id);
      return;
    }
    const word = beatWords[stepIndex];
    const isFinalBeat = stepIndex === beatWords.length - 1;
    for (const humanId of humanIds) {
      consoleClient.send(humanId, {
        type: "reveal_beat",
        word,
        stepIndex,
        totalSteps: beatWords.length,
        isFinalBeat,
      });
    }
    await delay(isFinalBeat ? 360 : FAST_MATCH_BEAT_STEP_MILLISECONDS);
  }

  if (capturedToken !== sessionToken || !activeEngine) {
    inFlightMatchIds.delete(match.id);
    return;
  }

  const resolution = activeEngine.resolveMatch(match.id);
  inFlightMatchIds.delete(match.id);
  if (!resolution) return;

  animatedMatchResolutions.set(match.id, resolution);
  soundManager.playKnockoutSound(resolution.animation);
  sendMatchResolutionToParticipants(resolution);
  updateTournamentHeader();
  renderTournamentMatchBoard();

  if (!resolution.matchDecided) {
    // Tied! Re-prompt just these two players after showing the clash animation
    await delay(1500);
    if (capturedToken !== sessionToken || !activeEngine) return;
    if (match.status !== MatchStatus.DECIDED) {
      const deadlineMilliseconds =
        Date.now() + Math.max(5, roundCountdownRemainingSeconds) * 1000;
      sendPickPromptForMatch(match, deadlineMilliseconds);
    }
    return;
  }

  if (activeEngine.isCurrentRoundFinished() && inFlightMatchIds.size === 0) {
    clearRoundTimer();
    tournamentRoundBanner.textContent = `${activeEngine.getCurrentRoundName()} complete! Advancing winners...`;
    await delay(1600);
    if (capturedToken !== sessionToken || !activeEngine) return;
    await completeTournamentRound(capturedToken);
  }
}

async function forceResolveRemainingPerMatchRound(capturedToken) {
  if (!activeEngine) return;
  const remaining = activeEngine
    .getActiveMatches()
    .filter((match) => !inFlightMatchIds.has(match.id));
  await Promise.all(
    remaining.map((match) => runSingleMatchPerMatchReveal(match))
  );
  if (capturedToken !== sessionToken || !activeEngine) return;

  if (!activeEngine.isCurrentRoundFinished()) {
    // Any ties from the forced timeout get another quick sudden-death timer
    beginEarlyTournamentPicking();
  }
}

function beginSpotlightThrow() {
  const capturedToken = sessionToken;
  isRevealInProgress = false;

  const match = activeEngine.getActiveSpotlightMatch();
  if (!match) {
    void completeTournamentRound(capturedToken);
    return;
  }

  // If a bot-vs-bot match somehow reached spotlight, resolve it right away
  if (match.firstContestant.isBot && match.secondContestant.isBot) {
    void runSpotlightReveal();
    return;
  }

  updateTournamentHeader();
  renderSpotlightView(null);

  const deadlineMilliseconds = Date.now() + PICK_TIMEOUT_SECONDS * 1000;
  sendPickPromptForMatch(match, deadlineMilliseconds);

  notifyTournamentSpectators(
    `CENTER STAGE: ${activeEngine.getCurrentRoundName().toUpperCase()}`,
    `${match.firstContestant.name} vs ${match.secondContestant.name}`
  );

  startRoundTimer(PICK_TIMEOUT_SECONDS, tournamentTimerPill, () => {
    if (capturedToken !== sessionToken || isRevealInProgress) return;
    void runSpotlightReveal();
  });
}

async function runSpotlightReveal() {
  if (isRevealInProgress || !activeEngine) return;
  isRevealInProgress = true;
  clearRoundTimer();
  const capturedToken = sessionToken;

  const match = activeEngine.getActiveSpotlightMatch();
  if (!match) return;

  const beatCompleted = await runRoomWideRevealBeat(capturedToken);
  if (!beatCompleted || !activeEngine) return;

  const resolution = activeEngine.resolveMatch(match.id);
  if (!resolution) return;

  soundManager.playKnockoutSound(resolution.animation);
  updateTournamentHeader();
  renderSpotlightView(resolution);
  sendMatchResolutionToParticipants(resolution);

  // Also broadcast the spotlight knockout animation to every spectator phone!
  const fighterIds = new Set([
    resolution.firstContestant.id,
    resolution.secondContestant.id,
  ]);
  for (const contestant of activeEngine.contestants.values()) {
    if (contestant.isBot || fighterIds.has(contestant.id)) continue;
    consoleClient.send(contestant.id, {
      type: "spectator_result",
      winningChoice: resolution.winningChoice,
      losingChoice: resolution.losingChoice,
      animation: resolution.animation,
      headline: resolution.headline,
      summary: `${resolution.firstContestant.name} vs ${resolution.secondContestant.name}: ${resolution.summary}`,
    });
  }

  await delay(2800);
  if (capturedToken !== sessionToken || !activeEngine) return;

  isRevealInProgress = false;

  if (activeEngine.stage === EngineStage.GAME_OVER) {
    showChampionScreen({
      championName: activeEngine.champion.name,
      subtitle: `${activeEngine.bracketSize}-Player Tournament Champion!`,
      finalBattle: {
        winningChoice: resolution.winningChoice,
        losingChoice: resolution.losingChoice,
        animation: resolution.animation,
        headline: resolution.headline,
        summary: resolution.summary,
      },
    });
    return;
  }

  if (activeEngine.isCurrentRoundFinished()) {
    await completeTournamentRound(capturedToken);
  } else {
    beginSpotlightThrow();
  }
}

async function completeTournamentRound(capturedToken) {
  if (!activeEngine || capturedToken !== sessionToken) return;
  const result = activeEngine.advanceToNextRound();
  if (result.gameOver && result.champion) {
    showChampionScreen({
      championName: result.champion.name,
      subtitle: `${activeEngine.bracketSize}-Player Tournament Champion!`,
      finalBattle: null,
    });
    return;
  }
  if (result.advanced) {
    beginTournamentRound();
  }
}

// ================= CHAMPION SCREEN =================

function showChampionScreen({ championName, subtitle, finalBattle }) {
  clearRoundTimer();
  currentScreen = "champion";
  consoleClient.setQueuePolicy("open");
  soundManager.setMusicDucked(false);
  soundManager.playVictoryFanfare();

  championNameElement.textContent = championName;
  championSubtitleElement.textContent = subtitle;
  championFinalBattle.innerHTML = finalBattle
    ? renderBattleAnimationMarkup({
        winningChoice: finalBattle.winningChoice,
        losingChoice: finalBattle.losingChoice,
        animation: finalBattle.animation,
        headline: finalBattle.headline,
        summary: finalBattle.summary,
        compact: false,
      })
    : "";

  showOnlyScreen(championScreen);
  consoleClient.broadcast({
    type: "champion",
    championName,
    subtitle,
  });
}

// ================= START & PLAY AGAIN =================

function startGame() {
  const players = getConnectedNamedPlayers();
  if (players.length < 2 || players.length > 128) return;

  consoleClient.audio.unlock();
  sessionToken += 1;
  clearRoundTimer();
  isRevealInProgress = false;
  consoleClient.setQueuePolicy("locked");

  if (selectedMode === GameMode.VS_COMPUTER) {
    startVsComputerGame(players);
  } else {
    startTournamentGame(players);
  }
}

startGameButton.addEventListener("click", startGame);
playAgainButton.addEventListener("click", startGame);

// ================= SDK EVENT HOOKS =================

function syncLateJoiner(playerId) {
  if (currentScreen === "lobby") {
    renderLobby();
    return;
  }
  if (currentScreen === "champion") {
    consoleClient.send(playerId, {
      type: "champion",
      championName: championNameElement.textContent,
      subtitle: championSubtitleElement.textContent,
    });
    return;
  }
  if (!activeEngine) return;

  if (activeEngine.mode === GameMode.VS_COMPUTER) {
    const player = activeEngine.players.get(playerId);
    if (!player || !player.alive) {
      consoleClient.send(playerId, {
        type: "spectating",
        headline: "Match in Progress",
        subtitle: "Watch the TV — you'll join next game!",
      });
    } else if (player.currentChoice === null && !isRevealInProgress) {
      consoleClient.send(playerId, {
        type: "pick",
        mode: GameMode.VS_COMPUTER,
        roundLabel: `Round ${activeEngine.roundNumber}`,
        opponentName: "The Computer",
        computerLocked: true,
        availableChoices: activeEngine.getAvailableChoices(),
        lizardSpockEnabled,
        deadlineMilliseconds:
          Date.now() + Math.max(1, roundCountdownRemainingSeconds) * 1000,
      });
    }
    return;
  }

  const activeMatch = activeEngine.findPlayerActiveMatch(playerId);
  if (activeMatch && !isRevealInProgress) {
    sendPickPromptForMatch(
      activeMatch,
      Date.now() + Math.max(1, roundCountdownRemainingSeconds) * 1000
    );
  } else {
    consoleClient.send(playerId, {
      type: "spectating",
      headline: `Watching ${activeEngine.getCurrentRoundName()}`,
      subtitle: "Look at the TV for the live showdown!",
    });
  }
}

consoleClient.onPlayerJoin((playerId) => {
  if (currentScreen === "lobby") {
    renderLobby();
  } else {
    syncLateJoiner(playerId);
  }
});

consoleClient.onPlayerNameChange((playerId) => {
  if (currentScreen === "lobby") {
    renderLobby();
  } else {
    syncLateJoiner(playerId);
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  syncLateJoiner(playerId);
});

consoleClient.onPlayerLeave(() => {
  if (currentScreen === "lobby") {
    renderLobby();
  }
});

consoleClient.onMainControllerMessage((payload) => {
  if (!payload || typeof payload !== "object") {
    return;
  }

  if (payload.type === "main_start_game") {
    if (currentScreen === "lobby") {
      startGame();
    }
    return;
  }
  if (payload.type === "main_play_again") {
    if (currentScreen === "champion") {
      const players = getConnectedNamedPlayers();
      if (players.length < 2 || players.length > 128) {
        returnToLobby();
      } else {
        startGame();
      }
    }
    return;
  }
  if (payload.type === "main_set_mode") {
    if (
      currentScreen === "lobby" &&
      (payload.mode === GameMode.VS_COMPUTER ||
        payload.mode === GameMode.TOURNAMENT)
    ) {
      selectedMode = payload.mode;
      setActivePill(modeSelector, "data-mode", selectedMode);
      renderLobby();
    }
    return;
  }
  if (payload.type === "main_set_elimination_rule") {
    if (
      currentScreen === "lobby" &&
      (payload.eliminationRule === EliminationRule.LOSERS_ONLY ||
        payload.eliminationRule === EliminationRule.LOSERS_AND_TIES)
    ) {
      selectedEliminationRule = payload.eliminationRule;
      setActivePill(
        eliminationSelector,
        "data-rule",
        selectedEliminationRule
      );
      broadcastLobbyState();
    }
    return;
  }
  if (payload.type === "main_set_pacing") {
    if (
      currentScreen === "lobby" &&
      (payload.earlyRoundPacing === EarlyRoundPacing.SYNCED ||
        payload.earlyRoundPacing === EarlyRoundPacing.PER_MATCH)
    ) {
      selectedEarlyRoundPacing = payload.earlyRoundPacing;
      setActivePill(pacingSelector, "data-pacing", selectedEarlyRoundPacing);
      broadcastLobbyState();
    }
    return;
  }
  if (payload.type === "main_set_finals_format") {
    if (
      currentScreen === "lobby" &&
      (payload.finalsFormat === FinalsFormat.BEST_OF_1 ||
        payload.finalsFormat === FinalsFormat.BEST_OF_3_FINAL ||
        payload.finalsFormat === FinalsFormat.BEST_OF_3_SEMIS_AND_FINAL)
    ) {
      selectedFinalsFormat = payload.finalsFormat;
      setActivePill(finalsSelector, "data-finals", selectedFinalsFormat);
      broadcastLobbyState();
    }
    return;
  }
  if (payload.type === "main_easter_egg_tap") {
    if (currentScreen === "lobby") {
      if (lizardSpockEnabled) {
        handleEasterEggDisable();
      } else {
        handleEasterEggTitleTap();
      }
    }
    return;
  }
  if (payload.type === "main_return_to_lobby") {
    returnToLobby();
  }
});

consoleClient.onMessage((playerId, payload) => {
  if (!payload || typeof payload !== "object") {
    return;
  }

  if (payload.type !== "throw" || !activeEngine || currentScreen !== "playing") {
    return;
  }

  if (activeEngine.mode === GameMode.VS_COMPUTER) {
    if (isRevealInProgress) return;
    const submission = activeEngine.submitChoice(playerId, payload.choice);
    if (!submission.accepted) return;

    soundManager.playPlayerLockedSound();
    updateVsComputerHeader();
    renderVsComputerCrowd(null);

    if (submission.allLockedIn) {
      void runVsComputerReveal();
    }
    return;
  }

  // Tournament mode
  if (activeEngine.isSpotlightRound()) {
    if (isRevealInProgress) return;
    const submission = activeEngine.submitChoice(playerId, payload.choice);
    if (!submission.accepted) return;

    soundManager.playPlayerLockedSound();
    renderSpotlightView(null);

    if (submission.matchReady) {
      void runSpotlightReveal();
    }
    return;
  }

  // Early rounds
  const submission = activeEngine.submitChoice(playerId, payload.choice);
  if (!submission.accepted) return;

  soundManager.playPlayerLockedSound();
  updateTournamentHeader();
  renderTournamentMatchBoard();

  if (activeEngine.earlyRoundPacing === EarlyRoundPacing.PER_MATCH) {
    if (submission.matchReady) {
      void runSingleMatchPerMatchReveal(submission.match);
    }
  } else if (submission.allActiveMatchesReady && !isRevealInProgress) {
    void runSyncedTournamentBatchReveal();
  }
});

renderLobby();
