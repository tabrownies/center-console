import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {Extract<ConsoleToControllerMessage, { type: "state" }>} ControllerStateMessage
 */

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
 * Normalize text for instant client-side duplicate detection (trim, collapse spaces, lowercase).
 * @param {string} rawWord
 * @returns {string}
 */
function normalizeWord(rawWord) {
  return String(rawWord ?? "")
    .trim()
    .replace(/\s+/g, " ")
    .toLowerCase();
}

preventMobileZoom([], { doubleClick: true });

/** @type {import("/sdk/controller.js").ControllerClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const controllerClient = createControllerClient();

// Header DOM
const playerDot = requireElement("player-dot");
const playerNameElement = requireElement("player-name");
const scorePill = requireElement("score-pill");

// Views
const lobbyView = requireElement("lobby-view");
const playView = requireElement("play-view");
const votingView = requireElement("voting-view");
const endView = requireElement("end-view");

// Lobby DOM
const lobbyHeadline = requireElement("lobby-headline");
const lobbySubtitle = requireElement("lobby-subtitle");
const renameButton = /** @type {HTMLButtonElement} */ (requireElement("rename-button"));
const lobbyHostActions = requireElement("lobby-host-actions");
const lobbyStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("lobby-start-button")
);
const lobbyLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("lobby-launcher-button")
);
const lobbyGoalButtons = /** @type {HTMLButtonElement[]} */ (
  Array.from(document.querySelectorAll(".goal-pill"))
);

// Play DOM
const playCategory = requireElement("play-category");
const latestBar = requireElement("latest-bar");
const latestWordElement = requireElement("latest-word");
const latestHolderElement = requireElement("latest-holder");
const wordForm = /** @type {HTMLFormElement} */ (requireElement("word-form"));
const wordInput = /** @type {HTMLInputElement} */ (requireElement("word-input"));
const feedbackLine = requireElement("feedback-line");
const submitButton = /** @type {HTMLButtonElement} */ (requireElement("submit-button"));
const callButton = /** @type {HTMLButtonElement} */ (requireElement("call-button"));

// Voting DOM
const voteCategory = requireElement("vote-category");
const voteWord = requireElement("vote-word");
const voteMeta = requireElement("vote-meta");
const voteButtons = requireElement("vote-buttons");
const voteYesButton = /** @type {HTMLButtonElement} */ (requireElement("vote-yes-button"));
const voteNoButton = /** @type {HTMLButtonElement} */ (requireElement("vote-no-button"));
const voteStatusBox = requireElement("vote-status-box");

// End DOM
const endHeadline = requireElement("end-headline");
const endSubtitle = requireElement("end-subtitle");
const endHostActions = requireElement("end-host-actions");
const endNextRoundButton = /** @type {HTMLButtonElement} */ (
  requireElement("end-next-round-button")
);
const endLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("end-lobby-button")
);
const endLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("end-launcher-button")
);

/** @type {ControllerStateMessage | null} */
let latestState = null;
let lastKnownRoundNumber = 0;
/** @type {ReturnType<typeof setTimeout> | null} */
let feedbackClearTimer = null;

/**
 * @param {string} message
 * @param {{ shake?: boolean; info?: boolean }} [options]
 */
function showFeedback(message, options = {}) {
  if (feedbackClearTimer) {
    clearTimeout(feedbackClearTimer);
  }
  feedbackLine.textContent = message;
  feedbackLine.classList.toggle("info", Boolean(options.info));

  if (options.shake) {
    wordForm.classList.remove("shake");
    void wordForm.offsetWidth;
    wordForm.classList.add("shake");
    controllerClient.vibrate([35, 35, 35]);
  }

  feedbackClearTimer = setTimeout(() => {
    feedbackLine.textContent = "";
    feedbackLine.classList.remove("info");
  }, 2400);
}

/**
 * @param {"lobby" | "room_full" | "playing" | "voting" | "round_over"} phase
 */
function showView(phase) {
  lobbyView.classList.toggle("active", phase === "lobby" || phase === "room_full");
  playView.classList.toggle("active", phase === "playing");
  votingView.classList.toggle("active", phase === "voting");
  endView.classList.toggle("active", phase === "round_over");
}

function updateHostControls() {
  const isMainController = controllerClient.isMainController();
  const phase = latestState?.phase ?? "lobby";
  const playerCount = latestState?.playerCount ?? 0;
  const maximumPlayers = latestState?.maximumPlayers ?? 8;
  const winScore = latestState?.winScore ?? 15;
  const isLobby = phase === "lobby";
  const isRoundOver = phase === "round_over";
  const hasEnoughPlayers = playerCount >= 2;

  lobbyHostActions.classList.toggle("hidden", !isMainController || !isLobby);
  lobbyStartButton.disabled = !hasEnoughPlayers;
  for (const goalButton of lobbyGoalButtons) {
    const isSelected = Number(goalButton.dataset.goal) === winScore;
    goalButton.classList.toggle("selected", isSelected);
    goalButton.setAttribute("aria-pressed", String(isSelected));
  }

  endHostActions.classList.toggle("hidden", !isMainController || !isRoundOver);
  mainMenuButton.setVisible(!isLobby && !isRoundOver);

  if (isLobby && latestState) {
    if (isMainController) {
      lobbyHeadline.textContent = hasEnoughPlayers
        ? "Ready to Play!"
        : "Waiting for Players...";
      lobbySubtitle.textContent = hasEnoughPlayers
        ? `${playerCount} / ${maximumPlayers} players ready · First to ${winScore} pts wins!`
        : `${playerCount} / 2 players needed to start`;
    } else {
      lobbyHeadline.textContent = "You're In!";
      lobbySubtitle.textContent = hasEnoughPlayers
        ? `Waiting for host to start · ${playerCount} / ${maximumPlayers} players ready`
        : "Waiting for at least 1 more player to join...";
    }
  }
}

/**
 * @param {ControllerStateMessage} state
 */
function renderState(state) {
  const isNewRound =
    state.phase === "playing" && state.roundNumber !== lastKnownRoundNumber;
  if (isNewRound) {
    lastKnownRoundNumber = state.roundNumber;
    wordInput.value = "";
    feedbackLine.textContent = "";
  }

  latestState = state;
  playerDot.style.background = state.playerColor;
  playerNameElement.textContent = state.playerName;
  scorePill.textContent = `${state.score.toFixed(1)} / ${state.winScore}`;

  showView(state.phase);
  updateHostControls();

  if (state.phase === "room_full") {
    lobbyHeadline.textContent = `Room Full (${state.playerCount} / ${state.maximumPlayers})`;
    lobbySubtitle.textContent = `Last Word supports up to ${state.maximumPlayers} players. You'll automatically join if a spot opens!`;
    return;
  }

  if (state.phase === "lobby") {
    return;
  }

  if (state.phase === "playing") {
    playCategory.textContent = state.category;

    const currentWord = state.currentWord;
    const isLockedOut = state.lockoutRemainingSeconds > 0;
    latestBar.classList.toggle("holding", state.isCurrentHolder && !isLockedOut);
    latestBar.classList.toggle("locked", isLockedOut);

    if (currentWord) {
      latestWordElement.textContent = currentWord.text;
      if (isLockedOut) {
        latestHolderElement.textContent = `${state.lockoutHolderName ?? currentWord.playerName} · Locked ${Math.ceil(state.lockoutRemainingSeconds)}s`;
      } else {
        latestHolderElement.textContent = state.isCurrentHolder
          ? "You (+1/s)"
          : `${currentWord.playerName} (+1/s)`;
      }
    } else {
      latestWordElement.textContent = "No answers yet — be first!";
      latestHolderElement.textContent = "";
    }

    // Input ALWAYS stays editable during lockout & holding so players can pre-type!
    wordInput.disabled = false;
    if (isLockedOut) {
      wordInput.placeholder = "Pre-type your next word...";
      submitButton.disabled = true;
      submitButton.textContent = `Locked · ${Math.ceil(state.lockoutRemainingSeconds)}s`;
    } else if (state.isCurrentHolder) {
      wordInput.placeholder = "You hold the bar! Pre-type a backup...";
      submitButton.disabled = true;
      submitButton.textContent = "You Hold the Last Word!";
    } else {
      wordInput.placeholder = "Type an answer...";
      submitButton.disabled = false;
      submitButton.textContent = "Submit Word";
    }

    // Labeled Call button bound to exact currentWord.id
    const canCallCurrentWord =
      currentWord !== null &&
      !state.isCurrentHolder &&
      !currentWord.verified &&
      !isLockedOut;

    callButton.disabled = !canCallCurrentWord;
    if (!currentWord) {
      callButton.textContent = "Call Word";
    } else if (state.isCurrentHolder) {
      callButton.textContent = `Your Word: "${currentWord.text}"`;
    } else if (currentWord.verified) {
      callButton.textContent = `"${currentWord.text}" Already Verified`;
    } else {
      callButton.textContent = `Call "${currentWord.text}"`;
    }
    return;
  }

  if (state.phase === "voting" && state.challenge) {
    const challenge = state.challenge;
    voteCategory.textContent = state.category;
    voteWord.textContent = `"${challenge.wordText}"`;
    voteMeta.textContent = `By ${challenge.wordPlayerName} · Called by ${challenge.challengerName} · ${Math.ceil(challenge.remainingSeconds)}s`;

    if (!challenge.canVote) {
      voteButtons.style.display = "none";
      voteStatusBox.style.display = "block";
      voteStatusBox.textContent = `The room is judging your word... (${challenge.votesCastCount}/${challenge.eligibleVoterCount} votes in)`;
    } else if (challenge.hasVoted) {
      voteButtons.style.display = "none";
      voteStatusBox.style.display = "block";
      const label = challenge.myVote ? "Counts!" : "No Way!";
      voteStatusBox.textContent = `You voted "${label}" · Waiting for others (${challenge.votesCastCount}/${challenge.eligibleVoterCount})`;
    } else {
      voteButtons.style.display = "grid";
      voteStatusBox.style.display = "none";
      voteYesButton.disabled = false;
      voteNoButton.disabled = false;
    }
    return;
  }

  if (state.phase === "round_over") {
    const didWin = state.winnerId === state.playerId;
    endHeadline.textContent = didWin
      ? "You Won the Round!"
      : `${state.winnerName ?? "Someone"} Won!`;
    endSubtitle.textContent = didWin
      ? `You held the Last Word to ${state.winScore} points!`
      : `You finished with ${state.score.toFixed(1)} pts · Next round starts soon.`;
  }
}

wordForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!latestState || latestState.phase !== "playing") {
    return;
  }

  if (latestState.lockoutRemainingSeconds > 0) {
    showFeedback(
      `Locked for ${Math.ceil(latestState.lockoutRemainingSeconds)}s — keep typing and submit when unlocked!`,
      { info: true }
    );
    return;
  }

  if (latestState.isCurrentHolder) {
    showFeedback("You already hold the Last Word!", { info: true });
    return;
  }

  const rawWord = wordInput.value;
  const normalized = normalizeWord(rawWord);
  if (!normalized) {
    showFeedback("Type a word first!", { shake: true });
    return;
  }

  // Reject duplicates immediately on the controller (case-insensitive)
  if (latestState.usedNormalizedWords.includes(normalized)) {
    showFeedback(`"${rawWord.trim()}" was already used!`, { shake: true });
    return;
  }

  if (latestState.rejectedNormalizedWords.includes(normalized)) {
    showFeedback(`"${rawWord.trim()}" was already voted out!`, { shake: true });
    return;
  }

  controllerClient.send({
    type: "submit_word",
    word: rawWord.trim(),
  });
  controllerClient.vibrate(20);
  wordInput.value = "";
  feedbackLine.textContent = "";
});

callButton.addEventListener("click", () => {
  if (!latestState || latestState.phase !== "playing" || !latestState.currentWord) {
    return;
  }
  if (latestState.isCurrentHolder || latestState.lockoutRemainingSeconds > 0) {
    return;
  }
  controllerClient.vibrate([30, 40, 30]);
  controllerClient.send({
    type: "call_word",
    wordId: latestState.currentWord.id,
  });
});

voteYesButton.addEventListener("click", () => {
  voteYesButton.disabled = true;
  voteNoButton.disabled = true;
  controllerClient.vibrate(25);
  controllerClient.send({ type: "cast_vote", counts: true });
});

voteNoButton.addEventListener("click", () => {
  voteYesButton.disabled = true;
  voteNoButton.disabled = true;
  controllerClient.vibrate(25);
  controllerClient.send({ type: "cast_vote", counts: false });
});

renameButton.addEventListener("click", () => {
  controllerClient.promptName();
});

for (const goalButton of lobbyGoalButtons) {
  goalButton.addEventListener("click", () => {
    const goalValue = Number(goalButton.dataset.goal);
    if (goalValue !== 15 && goalValue !== 20 && goalValue !== 25) {
      return;
    }
    controllerClient.vibrate(15);
    controllerClient.sendMainControllerMessage({
      type: "host_action",
      action: "set_goal",
      goal: goalValue,
    });
  });
}

lobbyStartButton.addEventListener("click", () => {
  controllerClient.vibrate(15);
  controllerClient.sendMainControllerMessage({
    type: "host_action",
    action: "start_round",
  });
});

lobbyLauncherButton.addEventListener("click", () => {
  controllerClient.vibrate(15);
  controllerClient.returnToLauncher();
});

endNextRoundButton.addEventListener("click", () => {
  controllerClient.vibrate(15);
  controllerClient.sendMainControllerMessage({
    type: "host_action",
    action: "start_round",
  });
});

endLobbyButton.addEventListener("click", () => {
  controllerClient.vibrate(15);
  controllerClient.sendMainControllerMessage({
    type: "host_action",
    action: "return_to_lobby",
  });
});

endLauncherButton.addEventListener("click", () => {
  controllerClient.vibrate(15);
  controllerClient.returnToLauncher();
});

// ======================== MAIN CONTROLLER MENU ========================

const mainMenuOverlay = document.createElement("div");
Object.assign(mainMenuOverlay.style, {
  position: "fixed",
  inset: "0",
  zIndex: "9999",
  background: "rgba(24, 24, 27, 0.78)",
  display: "none",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px",
});

const mainMenuCard = document.createElement("div");
Object.assign(mainMenuCard.style, {
  width: "100%",
  maxWidth: "340px",
  background: "#fff8eb",
  color: "#18181b",
  border: "3.5px solid #18181b",
  borderRadius: "20px",
  boxShadow: "0 6px 0 #18181b",
  padding: "20px",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
  textAlign: "center",
});

const mainMenuTitle = document.createElement("h2");
mainMenuTitle.textContent = "Host Menu";
Object.assign(mainMenuTitle.style, {
  fontSize: "1.25rem",
  fontWeight: "950",
  textTransform: "uppercase",
  marginBottom: "4px",
});

const mainMenuActionsContainer = document.createElement("div");
Object.assign(mainMenuActionsContainer.style, {
  display: "flex",
  flexDirection: "column",
  gap: "10px",
});

mainMenuCard.append(mainMenuTitle, mainMenuActionsContainer);
mainMenuOverlay.append(mainMenuCard);
document.body.append(mainMenuOverlay);

function closeMainMenu() {
  mainMenuOverlay.style.display = "none";
}

/**
 * @param {string} label
 * @param {() => void} onClick
 * @param {{ background?: string; color?: string; disabled?: boolean }} [styleOptions]
 */
function createMainMenuButton(label, onClick, styleOptions = {}) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.disabled = Boolean(styleOptions.disabled);
  Object.assign(button.style, {
    width: "100%",
    padding: "12px 16px",
    borderRadius: "14px",
    border: "3px solid #18181b",
    boxShadow: "0 3px 0 #18181b",
    background: styleOptions.background ?? "#f4ebd9",
    color: styleOptions.color ?? "#18181b",
    fontSize: "1rem",
    fontWeight: "900",
    cursor: button.disabled ? "not-allowed" : "pointer",
    opacity: button.disabled ? "0.45" : "1",
    touchAction: "manipulation",
  });
  button.addEventListener("click", () => {
    controllerClient.vibrate(15);
    onClick();
    closeMainMenu();
  });
  return button;
}

function renderMainMenuActions() {
  mainMenuActionsContainer.innerHTML = "";
  const phase = latestState?.phase ?? "lobby";
  const playerCount = latestState?.playerCount ?? 0;

  if (phase === "lobby") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Start Round",
        () =>
          controllerClient.sendMainControllerMessage({
            type: "host_action",
            action: "start_round",
          }),
        { background: "#ffcf56", disabled: playerCount < 2 }
      )
    );
  } else if (phase === "playing" || phase === "voting") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Skip Category",
        () =>
          controllerClient.sendMainControllerMessage({
            type: "host_action",
            action: "skip_category",
          }),
        { background: "#ffcf56" }
      )
    );
  } else if (phase === "round_over") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Next Round",
        () =>
          controllerClient.sendMainControllerMessage({
            type: "host_action",
            action: "start_round",
          }),
        { background: "#ffcf56" }
      )
    );
  }

  if (phase !== "lobby" && phase !== "room_full") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Return to Game Lobby",
        () =>
          controllerClient.sendMainControllerMessage({
            type: "host_action",
            action: "return_to_lobby",
          }),
        { background: "#38bdf8" }
      )
    );
  }

  mainMenuActionsContainer.append(
    createMainMenuButton(
      "Back to Game Launcher",
      () => controllerClient.returnToLauncher(),
      { background: "#e63946", color: "#ffffff" }
    ),
    createMainMenuButton("Close", () => {})
  );
}

mainMenuOverlay.addEventListener("click", (event) => {
  if (event.target === mainMenuOverlay) {
    closeMainMenu();
  }
});

const mainMenuButton = mountMainControllerMenuButton({
  controller: controllerClient,
  onOpenMenu: () => {
    renderMainMenuActions();
    mainMenuOverlay.style.display = "flex";
  },
});
mainMenuButton.setVisible(false);

controllerClient.onMessage((message) => {
  if (message.type === "state") {
    renderState(message);
    if (mainMenuOverlay.style.display === "flex") {
      renderMainMenuActions();
    }
  } else if (message.type === "word_rejected") {
    showFeedback(message.message, { shake: true });
  }
});

controllerClient.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeMainMenu();
  }
  updateHostControls();
});
