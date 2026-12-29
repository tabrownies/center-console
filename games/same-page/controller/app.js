import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { CONFIG, countWords } from "/console/config.js";
import { drawWheel, pointToValue } from "/console/wheel.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").ControllerViewName} ControllerViewName
 * @typedef {import("../types.js").GuessWheelState} GuessWheelState
 * @typedef {import("../types.js").LobbyPlayer} LobbyPlayer
 */

/** @type {import("/sdk/controller.js").ControllerClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const controller = createControllerClient();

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

const playerBadge = requireElement("player-badge");
const scoreFooter = requireElement("score-footer");
const scoreFooterValue = requireElement("score-footer-value");
const waitTitle = requireElement("wait-title");
const waitSubtitle = requireElement("wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const waitHostActions = requireElement("wait-host-actions");
const waitPrimaryButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-primary-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);
const writeWheelCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("write-wheel")
);
const writeWheelContext = requireCanvasContext(writeWheelCanvas);
const clueForm = /** @type {HTMLFormElement} */ (requireElement("clue-form"));
const clueInput = /** @type {HTMLInputElement} */ (requireElement("clue-input"));
const wordCountElement = requireElement("word-count");
const clueSubmitButton = /** @type {HTMLButtonElement} */ (
  requireElement("clue-submit")
);
const guessAuthorElement = requireElement("guess-author");
const guessClueElement = requireElement("guess-clue");
const guessWheelCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("guess-wheel")
);
const guessWheelContext = requireCanvasContext(guessWheelCanvas);
const lockGuessButton = /** @type {HTMLButtonElement} */ (
  requireElement("lock-guess-button")
);
const ownClueElement = requireElement("own-clue");
const ownWheelCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("own-wheel")
);
const ownWheelContext = requireCanvasContext(ownWheelCanvas);
const scoreHeading = requireElement("score-heading");
const scoreBig = requireElement("score-big");
const scoreDetail = requireElement("score-detail");
const scoreHostActions = requireElement("score-host-actions");
const scorePlayAgainButton = /** @type {HTMLButtonElement} */ (
  requireElement("score-play-again-button")
);
const scoreLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("score-launcher-button")
);

/** @type {Record<ControllerViewName, HTMLElement>} */
const views = {
  wait: requireElement("view-wait"),
  write: requireElement("view-write"),
  guess: requireElement("view-guess"),
  own: requireElement("view-own"),
  score: requireElement("view-score"),
};

/** @param {ControllerViewName} name */
function showView(name) {
  for (const [key, element] of Object.entries(views)) {
    element.classList.toggle("active", key === name);
  }
}

controller.onNameChange((name) => {
  if (name) playerBadge.textContent = name;
});

preventMobileZoom([guessWheelCanvas]);

// ======================== CLUE INPUT ========================

let currentWriteMaxWords = CONFIG.maxClueWords;
let clueSubmitted = false;

function refreshClueValidity() {
  const words = countWords(clueInput.value);
  wordCountElement.textContent = `${words} / ${currentWriteMaxWords} words`;
  const over = words > currentWriteMaxWords;
  wordCountElement.classList.toggle("over", over);
  clueSubmitButton.disabled = clueSubmitted || words < 1 || over;
}

clueInput.addEventListener("input", refreshClueValidity);

clueForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const cleaned = clueInput.value.trim().replace(/\s+/g, " ");
  const words = countWords(cleaned);
  if (clueSubmitted || words < 1 || words > currentWriteMaxWords) return;
  clueSubmitted = true;
  clueInput.disabled = true;
  clueSubmitButton.disabled = true;
  clueSubmitButton.textContent = "Submitted ✓";
  controller.send({ type: "submit_clue", clue: cleaned });
});

// ======================== INTERACTIVE GUESS WHEEL ========================

/** @type {GuessWheelState} */
let guessState = {
  leftLabel: "",
  rightLabel: "",
  value: 50,
  locked: false,
  color: "#ef4444",
};

function renderGuessWheel() {
  drawWheel(guessWheelContext, {
    target: null,
    revealProgress: 0,
    leftLabel: guessState.leftLabel,
    rightLabel: guessState.rightLabel,
    needles: [
      {
        value: guessState.value,
        color: guessState.color,
        highlight: true,
      },
    ],
  });
}

/** @type {number | null} */
let draggingPointerId = null;
let lastDraftSentAt = 0;

/**
 * @param {number} clientX
 * @param {number} clientY
 */
function updateGuessFromPointer(clientX, clientY) {
  if (guessState.locked) return;
  guessState.value = pointToValue(guessWheelCanvas, clientX, clientY);
  renderGuessWheel();
  const now = performance.now();
  if (now - lastDraftSentAt > 60) {
    lastDraftSentAt = now;
    controller.send({ type: "draft_guess", value: guessState.value });
  }
}

guessWheelCanvas.addEventListener("pointerdown", (event) => {
  if (guessState.locked) return;
  draggingPointerId = event.pointerId;
  guessWheelCanvas.setPointerCapture(event.pointerId);
  updateGuessFromPointer(event.clientX, event.clientY);
});

guessWheelCanvas.addEventListener("pointermove", (event) => {
  if (event.pointerId === draggingPointerId) {
    updateGuessFromPointer(event.clientX, event.clientY);
  }
});

/** @param {PointerEvent} event */
function stopDragging(event) {
  if (event.pointerId === draggingPointerId) {
    draggingPointerId = null;
    if (!guessState.locked) {
      controller.send({ type: "draft_guess", value: guessState.value });
    }
  }
}
guessWheelCanvas.addEventListener("pointerup", stopDragging);
guessWheelCanvas.addEventListener("pointercancel", stopDragging);

lockGuessButton.addEventListener("click", () => {
  if (guessState.locked) return;
  guessState.locked = true;
  lockGuessButton.disabled = true;
  lockGuessButton.textContent = "Locked In ✓";
  controller.send({ type: "submit_guess", value: guessState.value });
});

// ======================== CONNECTION & MESSAGES ========================

/**
 * @param {string} title
 * @param {string} [subtitle]
 * @param {LobbyPlayer[]} [players]
 */
function showWaiting(title, subtitle = "", players = []) {
  waitTitle.textContent = title;
  waitSubtitle.textContent = subtitle;
  lobbyPlayersElement.innerHTML = players
    .map(
      (player) =>
        `<span class="pill" style="border-color: ${player.color};">${player.name}</span>`
    )
    .join("");
  showView("wait");
}

/** @type {ConsoleToControllerMessage["type"]} */
let latestMessageType = "lobby_state";
let lobbyPlayerCount = 0;
let latestStandingsIsFinal = false;

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = latestMessageType === "lobby_state";
  const isIntro = latestMessageType === "intro";
  const isFinalStandings =
    latestMessageType === "standings" && latestStandingsIsFinal;

  mainMenuButton.setVisible(!(isLobby || isFinalStandings));

  waitHostActions.classList.toggle(
    "hidden",
    !(isMainController && (isLobby || isIntro))
  );
  if (isLobby) {
    waitPrimaryButton.textContent = "Start Game";
    waitPrimaryButton.disabled = lobbyPlayerCount < 3;
    waitLauncherButton.classList.remove("hidden");
    waitTitle.textContent = isMainController
      ? lobbyPlayerCount >= 3
        ? "Ready to Play!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    waitSubtitle.textContent =
      lobbyPlayerCount >= 3
        ? `${lobbyPlayerCount} players ready`
        : `${lobbyPlayerCount} / 3 players needed to start`;
  } else if (isIntro) {
    waitPrimaryButton.textContent = "Start Round 1";
    waitPrimaryButton.disabled = false;
    waitLauncherButton.classList.add("hidden");
  }

  scoreHostActions.classList.toggle(
    "hidden",
    !(isMainController && isFinalStandings)
  );
}

waitPrimaryButton.addEventListener("click", () => {
  controller.vibrate(15);
  if (latestMessageType === "lobby_state") {
    controller.sendMainControllerMessage({ type: "host_action", action: "start_game" });
  } else if (latestMessageType === "intro") {
    controller.sendMainControllerMessage({ type: "host_action", action: "advance_phase" });
  }
});

waitLauncherButton.addEventListener("click", () => {
  controller.vibrate(15);
  controller.returnToLauncher();
});

scorePlayAgainButton.addEventListener("click", () => {
  controller.vibrate(15);
  controller.sendMainControllerMessage({ type: "host_action", action: "return_to_lobby" });
});

scoreLauncherButton.addEventListener("click", () => {
  controller.vibrate(15);
  controller.returnToLauncher();
});

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;
  latestMessageType = message.type;
  if (message.type === "lobby_state") {
    lobbyPlayerCount = (message.players ?? []).length;
  } else if (message.type === "standings") {
    latestStandingsIsFinal = Boolean(message.isFinal);
  }
  if (mainMenuOverlay.style.display === "flex") {
    renderMainMenuActions();
  }

  if ("name" in message && message.name) {
    playerBadge.textContent = message.name;
    if ("color" in message && message.color) {
      playerBadge.style.color = message.color;
    }
  }

  if ("totalScore" in message && typeof message.totalScore === "number") {
    const formattedScore = Number.isInteger(message.totalScore)
      ? String(message.totalScore)
      : message.totalScore.toFixed(1);
    scoreFooterValue.textContent = `${formattedScore} pts`;
    scoreFooter.style.display = "flex";
  } else {
    scoreFooter.style.display = "none";
  }

  if (message.type === "lobby_state") {
    showWaiting("", "", message.players ?? []);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    showWaiting(
      "Game in progress",
      "You'll be able to join when the next game starts!"
    );
    updateHostControls();
    return;
  }

  if (message.type === "intro") {
    showWaiting(
      "Look at the TV!",
      "Quick rules — Round 1 starts in a moment..."
    );
    updateHostControls();
    return;
  }

  if (message.type === "write_clue") {
    currentWriteMaxWords = message.maxWords ?? CONFIG.maxClueWords;
    clueSubmitted = Boolean(message.submitted);
    clueInput.value = message.clue || "";
    clueInput.disabled = clueSubmitted;
    clueSubmitButton.textContent = clueSubmitted
      ? "Submitted ✓"
      : "Submit Clue";
    refreshClueValidity();

    drawWheel(writeWheelContext, {
      target: message.target,
      revealProgress: 1,
      leftLabel: message.leftLabel,
      rightLabel: message.rightLabel,
    });
    updateHostControls();
    showView("write");
    return;
  }

  if (message.type === "guess_clue") {
    guessState = {
      leftLabel: message.leftLabel,
      rightLabel: message.rightLabel,
      value: message.guess ?? 50,
      locked: Boolean(message.locked),
      color: message.color || "#ef4444",
    };
    guessAuthorElement.innerHTML = `<span style="color: ${message.authorColor || "#facc15"};">${message.authorName}</span>'s clue`;
    guessClueElement.textContent = `"${message.clue}"`;
    lockGuessButton.disabled = guessState.locked;
    lockGuessButton.textContent = guessState.locked
      ? "Locked In ✓"
      : "Lock In Guess";
    renderGuessWheel();
    updateHostControls();
    showView("guess");
    return;
  }

  if (message.type === "watching_own_clue") {
    ownClueElement.textContent = `"${message.clue}"`;
    drawWheel(ownWheelContext, {
      target: message.target,
      revealProgress: 1,
      leftLabel: message.leftLabel,
      rightLabel: message.rightLabel,
    });
    updateHostControls();
    showView("own");
    return;
  }

  if (message.type === "reveal_result") {
    const formatted = Number.isInteger(message.earned)
      ? String(message.earned)
      : message.earned.toFixed(1);
    const totalFormatted = Number.isInteger(message.totalScore)
      ? String(message.totalScore)
      : message.totalScore.toFixed(1);
    scoreHeading.textContent = message.isAuthor
      ? "Points for Your Clue"
      : message.earned === 4
        ? "Bullseye!"
        : message.earned === 3
          ? "So Close!"
          : message.earned === 2
            ? "On the Board!"
            : "Missed!";
    scoreBig.textContent = `+${formatted}`;
    scoreBig.style.color = message.isAuthor
      ? "#facc15"
      : message.earned === 4
        ? "#facc15"
        : message.earned === 3
          ? "#38bdf8"
          : message.earned === 2
            ? "#fb923c"
            : "#94a3b8";
    scoreDetail.textContent = message.isAuthor
      ? `Average of everyone's guesses (${message.guesserSum} pts ÷ ${message.guesserCount} ${message.guesserCount === 1 ? "player" : "players"}) · Total: ${totalFormatted} pts`
      : `Total score: ${totalFormatted} pts`;
    updateHostControls();
    showView("score");
    return;
  }

  if (message.type === "standings") {
    const totalFormatted = Number.isInteger(message.totalScore)
      ? String(message.totalScore)
      : message.totalScore.toFixed(1);
    scoreHeading.textContent = message.isFinal
      ? "Final Standing"
      : `After Round ${message.round}`;
    scoreBig.textContent = `#${message.rank}`;
    scoreBig.style.color = "#facc15";
    scoreDetail.textContent = `${totalFormatted} total points`;
    updateHostControls();
    showView("score");
  }
});

// ======================== MAIN CONTROLLER MENU ========================

const mainMenuOverlay = document.createElement("div");
Object.assign(mainMenuOverlay.style, {
  position: "fixed",
  inset: "0",
  zIndex: "9999",
  background: "rgba(11, 15, 28, 0.82)",
  display: "none",
  alignItems: "center",
  justifyContent: "center",
  padding: "20px",
});

const mainMenuCard = document.createElement("div");
Object.assign(mainMenuCard.style, {
  width: "100%",
  maxWidth: "340px",
  background: "#171e31",
  color: "#f8fafc",
  border: "3px solid #facc15",
  borderRadius: "18px",
  boxShadow: "0 6px 0 #090d16",
  padding: "20px",
  display: "flex",
  flexDirection: "column",
  gap: "10px",
  textAlign: "center",
});

const mainMenuTitle = document.createElement("h2");
mainMenuTitle.textContent = "Host Menu";
Object.assign(mainMenuTitle.style, {
  fontSize: "1.2rem",
  fontWeight: "900",
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  color: "#facc15",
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
    borderRadius: "12px",
    border: "2.5px solid #090d16",
    boxShadow: "0 3px 0 #090d16",
    background: styleOptions.background ?? "#334155",
    color: styleOptions.color ?? "#f8fafc",
    fontSize: "1rem",
    fontWeight: "800",
    cursor: button.disabled ? "not-allowed" : "pointer",
    opacity: button.disabled ? "0.45" : "1",
    touchAction: "manipulation",
  });
  button.addEventListener("click", () => {
    controller.vibrate(15);
    onClick();
    closeMainMenu();
  });
  return button;
}

function renderMainMenuActions() {
  mainMenuActionsContainer.innerHTML = "";

  if (latestMessageType === "lobby_state") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Start Game",
        () =>
          controller.sendMainControllerMessage({
            type: "host_action",
            action: "start_game",
          }),
        {
          background: "#facc15",
          color: "#0f172a",
          disabled: lobbyPlayerCount < 3,
        }
      )
    );
  } else if (latestMessageType === "intro") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Start Round 1",
        () =>
          controller.sendMainControllerMessage({
            type: "host_action",
            action: "advance_phase",
          }),
        { background: "#facc15", color: "#0f172a" }
      )
    );
  } else if (latestMessageType === "write_clue") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Move On",
        () =>
          controller.sendMainControllerMessage({
            type: "host_action",
            action: "advance_phase",
          }),
        { background: "#facc15", color: "#0f172a" }
      )
    );
  } else if (
    latestMessageType === "guess_clue" ||
    latestMessageType === "watching_own_clue"
  ) {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Reveal Now",
        () =>
          controller.sendMainControllerMessage({
            type: "host_action",
            action: "advance_phase",
          }),
        { background: "#facc15", color: "#0f172a" }
      )
    );
  } else if (latestMessageType === "reveal_result") {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Next Clue",
        () =>
          controller.sendMainControllerMessage({
            type: "host_action",
            action: "advance_phase",
          }),
        { background: "#facc15", color: "#0f172a" }
      )
    );
  } else if (latestMessageType === "standings") {
    if (latestStandingsIsFinal) {
      mainMenuActionsContainer.append(
        createMainMenuButton(
          "Play Again",
          () =>
            controller.sendMainControllerMessage({
              type: "host_action",
              action: "return_to_lobby",
            }),
          { background: "#facc15", color: "#0f172a" }
        )
      );
    } else {
      mainMenuActionsContainer.append(
        createMainMenuButton(
          "Next Round",
          () =>
            controller.sendMainControllerMessage({
              type: "host_action",
              action: "advance_phase",
            }),
          { background: "#facc15", color: "#0f172a" }
        )
      );
    }
  }

  if (
    latestMessageType !== "lobby_state" &&
    latestMessageType !== "waiting_next_game"
  ) {
    mainMenuActionsContainer.append(
      createMainMenuButton(
        "Return to Game Lobby",
        () =>
          controller.sendMainControllerMessage({
            type: "host_action",
            action: "return_to_lobby",
          }),
        { background: "#38bdf8", color: "#0f172a" }
      )
    );
  }

  mainMenuActionsContainer.append(
    createMainMenuButton(
      "Back to Game Launcher",
      () => controller.returnToLauncher(),
      { background: "#ef4444", color: "#ffffff" }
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
  controller,
  onOpenMenu: () => {
    renderMainMenuActions();
    mainMenuOverlay.style.display = "flex";
  },
});
mainMenuButton.setVisible(false);

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeMainMenu();
  }
  updateHostControls();
});
