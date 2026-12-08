import { createControllerClient } from "/sdk/controller.js";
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

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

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
    showWaiting(
      "Waiting for host to start...",
      `${(message.players ?? []).length} players ready`,
      message.players ?? []
    );
    return;
  }

  if (message.type === "waiting_next_game") {
    showWaiting(
      "Game in progress",
      "You'll be able to join when the next game starts!"
    );
    return;
  }

  if (message.type === "intro") {
    showWaiting(
      "Look at the TV!",
      "Quick rules — Round 1 starts in a moment..."
    );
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
    showView("score");
  }
});
