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

preventMobileZoom([], { doubleClick: true });

/** @type {import("/sdk/controller.js").ControllerClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const controllerClient = createControllerClient();

// Header DOM
const playerDot = requireElement("player-dot");
const playerNameElement = requireElement("player-name");
const scorePill = requireElement("score-pill");

// Views
const lobbyView = requireElement("lobby-view");
const writingView = requireElement("writing-view");
const watchTvView = requireElement("watch-tv-view");
const votingView = requireElement("voting-view");

// Lobby DOM
const lobbyHeadline = requireElement("lobby-headline");
const lobbySubtitle = requireElement("lobby-subtitle");
const renameButton = /** @type {HTMLButtonElement} */ (requireElement("rename-button"));

// Writing DOM
const writingWord = requireElement("writing-word");
const definitionForm = /** @type {HTMLFormElement} */ (requireElement("definition-form"));
const definitionInput = /** @type {HTMLTextAreaElement} */ (requireElement("definition-input"));
const writingError = requireElement("writing-error");
const charCount = requireElement("char-count");
const submitDefinitionButton = /** @type {HTMLButtonElement} */ (requireElement("submit-definition-button"));
const writingSubmittedCard = requireElement("writing-submitted-card");
const writingWaitingText = requireElement("writing-waiting-text");

// Watch TV DOM
const watchBadge = requireElement("watch-badge");
const watchHeadline = requireElement("watch-headline");
const watchSubtitle = requireElement("watch-subtitle");

// Voting DOM
const votingWord = requireElement("voting-word");
const votingActivePanel = requireElement("voting-active-panel");
const votingOptionsList = requireElement("voting-options-list");
const lockVoteButton = /** @type {HTMLButtonElement} */ (requireElement("lock-vote-button"));
const votingLockedCard = requireElement("voting-locked-card");
const votingWaitingText = requireElement("voting-waiting-text");

/** @type {ControllerStateMessage | null} */
let latestState = null;
let lastKnownRoundNumber = 0;
let lastRenderedVotingRound = -1;
/** @type {string | null} */
let selectedOptionId = null;

/**
 * @param {"lobby" | "writing" | "watch" | "voting"} viewName
 */
function showView(viewName) {
  lobbyView.classList.toggle("active", viewName === "lobby");
  writingView.classList.toggle("active", viewName === "writing");
  watchTvView.classList.toggle("active", viewName === "watch");
  votingView.classList.toggle("active", viewName === "voting");
}

function renderVotingChoices() {
  if (!latestState) {
    return;
  }

  votingOptionsList.innerHTML = "";
  for (const option of latestState.votingOptions) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = `vote-choice ${selectedOptionId === option.id ? "selected" : ""}`;
    button.dataset.optionId = option.id;

    const letterSpan = document.createElement("span");
    letterSpan.className = "choice-letter";
    letterSpan.textContent = option.label;

    const textSpan = document.createElement("span");
    textSpan.className = "choice-text";
    textSpan.textContent = option.text;

    button.append(letterSpan, textSpan);
    button.addEventListener("click", () => {
      selectedOptionId = option.id;
      controllerClient.vibrate(15);
      for (const sibling of Array.from(
        votingOptionsList.querySelectorAll(".vote-choice")
      )) {
        sibling.classList.toggle(
          "selected",
          sibling.getAttribute("data-option-id") === selectedOptionId
        );
      }
      lockVoteButton.disabled = false;
    });
    votingOptionsList.append(button);
  }
  lockVoteButton.disabled = selectedOptionId === null;
}

/**
 * @param {ControllerStateMessage} state
 */
function renderState(state) {
  const isFreshWritingRound =
    state.phase === "writing" && state.roundNumber !== lastKnownRoundNumber;
  if (isFreshWritingRound) {
    lastKnownRoundNumber = state.roundNumber;
    definitionInput.value = "";
    charCount.textContent = "0 / 180";
    writingError.textContent = "";
    submitDefinitionButton.disabled = false;
    selectedOptionId = null;
    lastRenderedVotingRound = -1;
  }

  latestState = state;
  playerDot.style.background = state.playerColor;
  playerNameElement.textContent = state.playerName;
  scorePill.textContent = `${state.score} pt${state.score === 1 ? "" : "s"}`;

  if (state.phase === "room_full") {
    showView("lobby");
    lobbyHeadline.textContent = `Room Full (${state.playerCount} / ${state.maximumPlayers})`;
    lobbySubtitle.textContent = `Blufftionary supports up to ${state.maximumPlayers} players. You'll join automatically if a spot opens!`;
    renameButton.style.display = "none";
    return;
  }

  if (state.phase === "lobby") {
    showView("lobby");
    renameButton.style.display = "inline-block";
    lobbyHeadline.textContent = "You're In!";
    const modeLabel =
      state.mode === "target_score"
        ? `First to ${state.targetScore} points`
        : `Most points after ${state.totalRounds} rounds`;
    lobbySubtitle.textContent =
      state.playerCount < 2
        ? "Waiting for at least 1 more player to join..."
        : `${state.playerCount} / ${state.maximumPlayers} ready · ${modeLabel}`;
    return;
  }

  if (state.phase === "writing") {
    showView("writing");
    writingWord.textContent = state.currentWord;

    if (state.hasSubmitted) {
      definitionForm.style.display = "none";
      writingSubmittedCard.style.display = "flex";
      const remaining = Math.max(
        0,
        state.activePlayerCount - state.submittedCount
      );
      writingWaitingText.textContent =
        remaining > 0
          ? `Waiting for ${remaining} more player${remaining === 1 ? "" : "s"} to finish...`
          : "All definitions are in!";
    } else {
      definitionForm.style.display = "flex";
      writingSubmittedCard.style.display = "none";
    }
    return;
  }

  if (state.phase === "reading") {
    showView("watch");
    watchBadge.textContent = state.currentWord;
    watchHeadline.textContent = `Definition ${state.readingIndex + 1} of ${state.readingTotalCount}`;
    watchSubtitle.textContent =
      "Look at the TV and listen closely — voting opens once every definition has been read!";
    return;
  }

  if (state.phase === "voting") {
    showView("voting");
    votingWord.textContent = state.currentWord;

    if (state.hasVoted) {
      votingActivePanel.style.display = "none";
      votingLockedCard.style.display = "flex";
      const remaining = Math.max(0, state.activePlayerCount - state.votedCount);
      votingWaitingText.textContent =
        remaining > 0
          ? `Waiting for ${remaining} more player${remaining === 1 ? "" : "s"} to lock in...`
          : "Everyone is locked in — watch the TV!";
    } else {
      votingActivePanel.style.display = "flex";
      votingLockedCard.style.display = "none";
      if (lastRenderedVotingRound !== state.roundNumber) {
        lastRenderedVotingRound = state.roundNumber;
        selectedOptionId = null;
        renderVotingChoices();
      }
    }
    return;
  }

  if (state.phase === "revealing") {
    showView("watch");
    watchBadge.textContent = "Score Reveal";
    watchHeadline.textContent = "Eyes on the TV!";
    watchSubtitle.textContent =
      state.roundDelta > 0
        ? `You've earned +${state.roundDelta} point${state.roundDelta === 1 ? "" : "s"} so far this round!`
        : "Find out who fell for whose bluff and which definition was real!";
    return;
  }

  if (state.phase === "round_summary") {
    showView("watch");
    watchBadge.textContent = `Round ${state.roundNumber} Complete`;
    watchHeadline.textContent =
      state.roundDelta > 0
        ? `+${state.roundDelta} Point${state.roundDelta === 1 ? "" : "s"}!`
        : "Next Word Coming Up";
    watchSubtitle.textContent = `You have ${state.score} pts (Rank #${state.rank}). Waiting for the host to start the next word.`;
    return;
  }

  if (state.phase === "game_over") {
    showView("watch");
    const didWin = state.winnerIds.includes(state.playerId);
    const isTie = state.winnerIds.length > 1;
    watchBadge.textContent = "Game Over";
    if (didWin) {
      watchHeadline.textContent = isTie ? "You Tied for 1st!" : "You Won!";
    } else {
      watchHeadline.textContent = `${state.winnerNames.join(" & ")} Won!`;
    }
    watchSubtitle.textContent = `Final score: ${state.score} pt${state.score === 1 ? "" : "s"} (Rank #${state.rank}).`;
  }
}

definitionInput.addEventListener("input", () => {
  charCount.textContent = `${definitionInput.value.length} / 180`;
  writingError.textContent = "";
});

// Submit on Enter key (Shift+Enter inserts newline if desired)
definitionInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    definitionForm.requestSubmit();
  }
});

definitionForm.addEventListener("submit", (event) => {
  event.preventDefault();
  if (!latestState || latestState.phase !== "writing" || latestState.hasSubmitted) {
    return;
  }

  const trimmed = definitionInput.value.trim();
  if (!trimmed) {
    writingError.textContent = "Type a definition first!";
    controllerClient.vibrate([30, 30, 30]);
    return;
  }

  submitDefinitionButton.disabled = true;
  controllerClient.vibrate(20);
  controllerClient.send({
    type: "submit_definition",
    definition: trimmed,
  });
});

lockVoteButton.addEventListener("click", () => {
  if (
    !latestState ||
    latestState.phase !== "voting" ||
    latestState.hasVoted ||
    !selectedOptionId
  ) {
    return;
  }
  lockVoteButton.disabled = true;
  controllerClient.vibrate([25, 35, 25]);
  controllerClient.send({
    type: "lock_vote",
    optionId: selectedOptionId,
  });
});

renameButton.addEventListener("click", () => {
  controllerClient.promptName();
});

controllerClient.onMessage((message) => {
  if (message.type === "state") {
    renderState(message);
    if (mainMenuOverlay.style.display === "flex") {
      renderMainMenuActions();
    }
  } else if (message.type === "submission_error") {
    writingError.textContent = message.message;
    submitDefinitionButton.disabled = false;
    controllerClient.vibrate([35, 35, 35]);
  }
});

// ======================== MAIN CONTROLLER MENU ========================

const mainMenuOverlay = document.createElement("div");
Object.assign(mainMenuOverlay.style, {
  position: "fixed",
  inset: "0",
  zIndex: "9999",
  background: "rgba(9, 20, 56, 0.78)",
  display: "none",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px",
});

const mainMenuCard = document.createElement("div");
Object.assign(mainMenuCard.style, {
  width: "100%",
  maxWidth: "340px",
  background: "#ffffff",
  color: "#091438",
  border: "3.5px solid #091438",
  borderRadius: "20px",
  boxShadow: "0 6px 0 #091438",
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
    border: "3px solid #091438",
    boxShadow: "0 3px 0 #091438",
    background: styleOptions.background ?? "#eef5ff",
    color: styleOptions.color ?? "#091438",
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
        "Start Game",
        () => controllerClient.send({ type: "host_action", action: "start_game" }),
        { background: "#ffd43b", disabled: playerCount < 2 }
      )
    );
  } else if (phase === "reading") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Next Definition",
        () => controllerClient.send({ type: "host_action", action: "advance_reading" }),
        { background: "#ffd43b" }
      )
    );
  } else if (phase === "revealing") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Next Reveal",
        () => controllerClient.send({ type: "host_action", action: "advance_reveal" }),
        { background: "#ffd43b" }
      )
    );
  } else if (phase === "round_summary") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Next Word",
        () => controllerClient.send({ type: "host_action", action: "next_round" }),
        { background: "#ffd43b" }
      )
    );
  } else if (phase === "game_over") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Play Again",
        () => controllerClient.send({ type: "host_action", action: "start_game" }),
        { background: "#ffd43b" }
      )
    );
  }

  if (phase !== "lobby" && phase !== "room_full") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Return to Game Lobby",
        () => controllerClient.send({ type: "host_action", action: "return_to_lobby" }),
        { background: "#38bdf8" }
      )
    );
  }

  mainMenuActionsContainer.append(
    createMainMenuButton(
      "Back to Game Launcher",
      () => controllerClient.returnToLauncher(),
      { background: "#ff4d6d", color: "#ffffff" }
    ),
    createMainMenuButton("Close", () => {})
  );
}

mainMenuOverlay.addEventListener("click", (event) => {
  if (event.target === mainMenuOverlay) {
    closeMainMenu();
  }
});

controllerClient.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeMainMenu();
  }
});

mountMainControllerMenuButton({
  controller: controllerClient,
  onOpenMenu: () => {
    renderMainMenuActions();
    mainMenuOverlay.style.display = "flex";
  },
});
