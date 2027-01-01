import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { CONFIG, DRAW_COLORS, STARTER_PROMPTS } from "/console/config.js";

/**
 * @typedef {import("../types.js").BrushSizeOption} BrushSizeOption
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").ControllerView} ControllerView
 * @typedef {import("../types.js").DrawingPoint} DrawingPoint
 * @typedef {import("../types.js").DrawingStroke} DrawingStroke
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").LobbyPlayerSummary} LobbyPlayerSummary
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

const playerBadge = requireElement("player-badge");
const timerPill = requireElement("timer-pill");
const waitTitle = requireElement("wait-title");
const waitSubtitle = requireElement("wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const waitHostActions = requireElement("wait-host-actions");
const waitPrimaryButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-primary-button")
);
const waitPreviousButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-previous-button")
);
const waitLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-lobby-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);

const promptForm = /** @type {HTMLFormElement} */ (requireElement("prompt-form"));
const promptInput = /** @type {HTMLTextAreaElement} */ (requireElement("prompt-input"));
const randomPromptButton = /** @type {HTMLButtonElement} */ (requireElement("random-prompt-button"));
const promptSubmitButton = /** @type {HTMLButtonElement} */ (requireElement("prompt-submit"));

const drawPromptBanner = requireElement("draw-prompt-banner");
const drawCanvas = /** @type {HTMLCanvasElement} */ (requireElement("draw-canvas"));
const canvasContext = drawCanvas.getContext("2d");
if (!canvasContext) {
  throw new Error("Unable to acquire 2D canvas context");
}
const drawContext = canvasContext;
const colorSwatchesElement = requireElement("color-swatches");
const sizeButton = /** @type {HTMLButtonElement} */ (requireElement("size-button"));
const eraserButton = /** @type {HTMLButtonElement} */ (requireElement("eraser-button"));
const undoButton = /** @type {HTMLButtonElement} */ (requireElement("undo-button"));
const clearButton = /** @type {HTMLButtonElement} */ (requireElement("clear-button"));
const drawDoneButton = /** @type {HTMLButtonElement} */ (requireElement("draw-done-button"));

const guessImage = /** @type {HTMLImageElement} */ (requireElement("guess-image"));
const guessForm = /** @type {HTMLFormElement} */ (requireElement("guess-form"));
const guessInput = /** @type {HTMLInputElement} */ (requireElement("guess-input"));
const guessSubmitButton = /** @type {HTMLButtonElement} */ (requireElement("guess-submit"));

const hostMenuBackdrop = requireElement("host-menu-backdrop");
const hostPrimaryButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-primary-button")
);
const hostPreviousButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-previous-button")
);
const hostLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-lobby-button")
);
const hostLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-launcher-button")
);
const hostCloseButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-close-button")
);

/** @type {GamePhase} */
let currentPhase = "lobby";
let lobbyPlayerCount = 0;

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isIntro = currentPhase === "intro";
  const isShowcase = currentPhase === "showcase";

  hostPreviousButton.classList.toggle("hidden", !isShowcase);
  hostLobbyButton.classList.toggle("hidden", isLobby);
  hostPrimaryButton.classList.remove("hidden");

  if (isLobby) {
    hostPrimaryButton.textContent = "Start Game";
    hostPrimaryButton.disabled = lobbyPlayerCount < 3;
  } else if (isIntro) {
    hostPrimaryButton.textContent = "Let's Go!";
    hostPrimaryButton.disabled = false;
  } else if (currentPhase === "step") {
    hostPrimaryButton.textContent = "Move On (Skip Step)";
    hostPrimaryButton.disabled = false;
  } else {
    hostPrimaryButton.textContent = "Next Page →";
    hostPrimaryButton.disabled = false;
  }

  const showWaitActions = isMainController && (isLobby || isIntro || isShowcase);
  waitHostActions.classList.toggle("hidden", !showWaitActions);
  waitPreviousButton.classList.toggle("hidden", !isShowcase);
  waitLobbyButton.classList.toggle("hidden", !isShowcase);
  waitLauncherButton.classList.toggle("hidden", !isLobby && !isShowcase);
  mainMenuButton.setVisible(!isLobby && !isShowcase);

  if (isLobby) {
    waitPrimaryButton.textContent = "Start Game";
    waitPrimaryButton.disabled = lobbyPlayerCount < 3;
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
    waitPrimaryButton.textContent = "Let's Go!";
    waitPrimaryButton.disabled = false;
  } else if (isShowcase) {
    waitPrimaryButton.textContent = "Next Page →";
    waitPrimaryButton.disabled = false;
  }
}

function openHostMenu() {
  updateHostControls();
  hostMenuBackdrop.classList.add("open");
}

function closeHostMenu() {
  hostMenuBackdrop.classList.remove("open");
}

const mainMenuButton = mountMainControllerMenuButton({
  controller,
  onOpenMenu: openHostMenu,
});
mainMenuButton.setVisible(false);

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) {
    closeHostMenu();
  }
  updateHostControls();
});

hostMenuBackdrop.addEventListener("click", (event) => {
  if (event.target === hostMenuBackdrop) {
    closeHostMenu();
  }
});

hostCloseButton.addEventListener("click", closeHostMenu);

function handlePrimaryHostAction() {
  if (currentPhase === "lobby") {
    controller.sendMainControllerMessage({ type: "host_start_match" });
  } else if (currentPhase === "intro") {
    controller.sendMainControllerMessage({ type: "host_start_first_step" });
  } else if (currentPhase === "step") {
    controller.sendMainControllerMessage({ type: "host_advance_step" });
  } else {
    controller.sendMainControllerMessage({ type: "host_showcase_next" });
  }
}

hostPrimaryButton.addEventListener("click", () => {
  handlePrimaryHostAction();
  if (currentPhase !== "showcase") {
    closeHostMenu();
  }
});

hostPreviousButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_showcase_previous" });
});

hostLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_to_lobby" });
  closeHostMenu();
});

hostLauncherButton.addEventListener("click", () => {
  closeHostMenu();
  controller.returnToLauncher();
});

waitPrimaryButton.addEventListener("click", handlePrimaryHostAction);

waitPreviousButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_showcase_previous" });
});

waitLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_to_lobby" });
});

waitLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

/** @type {Record<ControllerView, HTMLElement>} */
const views = {
  wait: requireElement("view-wait"),
  prompt: requireElement("view-prompt"),
  draw: requireElement("view-draw"),
  guess: requireElement("view-guess"),
};

/** @param {ControllerView} name */
function showView(name) {
  for (const [key, element] of Object.entries(views)) {
    element.classList.toggle("active", key === name);
  }
}

/**
 * @param {string} title
 * @param {string} [subtitle]
 * @param {LobbyPlayerSummary[]} [players]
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

controller.onNameChange((name) => {
  if (name) playerBadge.textContent = name;
});

preventMobileZoom([drawCanvas]);

// ======================== PROMPT VIEW ========================

let promptIdeaIndex = Math.floor(Math.random() * STARTER_PROMPTS.length);
let promptLocked = false;

function refreshPromptState() {
  const hasText = promptInput.value.trim().length > 0;
  promptSubmitButton.disabled = promptLocked || !hasText;
}

promptInput.addEventListener("input", () => {
  refreshPromptState();
  if (!promptLocked) {
    controller.send({ type: "draft_text", text: promptInput.value });
  }
});

randomPromptButton.addEventListener("click", () => {
  if (promptLocked) return;
  const idea = STARTER_PROMPTS[promptIdeaIndex % STARTER_PROMPTS.length];
  promptIdeaIndex =
    (promptIdeaIndex + 1 + Math.floor(Math.random() * 5)) %
    STARTER_PROMPTS.length;
  promptInput.value = idea;
  refreshPromptState();
  controller.send({ type: "draft_text", text: idea });
});

promptForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = promptInput.value.trim();
  if (promptLocked || !text) return;
  promptLocked = true;
  controller.send({ type: "submit_text", text });
  showWaiting("Prompt submitted!", "Waiting for everyone else...");
});

// ======================== DRAWING CANVAS ========================

/** @type {readonly BrushSizeOption[]} */
const BRUSH_SIZES = [
  { label: "S", size: 5 },
  { label: "M", size: 10 },
  { label: "L", size: 20 },
];

/** @type {DrawingStroke[]} */
let strokes = [];
/** @type {DrawingStroke | null} */
let activeStroke = null;
/** @type {number | null} */
let drawingPointerId = null;
let currentColor = DRAW_COLORS[0];
let brushSizeIndex = 1;
let isEraser = false;
let drawingLocked = false;
let currentDrawStepKey = "";

function buildSwatches() {
  colorSwatchesElement.innerHTML = "";
  for (const color of DRAW_COLORS) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "swatch";
    button.style.background = color;
    if (!isEraser && color === currentColor) button.classList.add("active");
    button.addEventListener("click", () => {
      isEraser = false;
      currentColor = color;
      eraserButton.classList.remove("active");
      buildSwatches();
    });
    colorSwatchesElement.appendChild(button);
  }
}

buildSwatches();

sizeButton.addEventListener("click", () => {
  brushSizeIndex = (brushSizeIndex + 1) % BRUSH_SIZES.length;
  sizeButton.textContent = `Size: ${BRUSH_SIZES[brushSizeIndex].label}`;
});

eraserButton.addEventListener("click", () => {
  isEraser = !isEraser;
  eraserButton.classList.toggle("active", isEraser);
  buildSwatches();
});

function redrawCanvas() {
  drawContext.fillStyle = "#ffffff";
  drawContext.fillRect(0, 0, drawCanvas.width, drawCanvas.height);

  for (const stroke of strokes) {
    if (stroke.points.length === 0) continue;
    drawContext.save();
    drawContext.strokeStyle = stroke.color;
    drawContext.fillStyle = stroke.color;
    drawContext.lineWidth = stroke.size;
    drawContext.lineCap = "round";
    drawContext.lineJoin = "round";

    if (stroke.points.length === 1) {
      drawContext.beginPath();
      drawContext.arc(
        stroke.points[0].x,
        stroke.points[0].y,
        stroke.size / 2,
        0,
        Math.PI * 2
      );
      drawContext.fill();
    } else {
      drawContext.beginPath();
      drawContext.moveTo(stroke.points[0].x, stroke.points[0].y);
      for (let i = 1; i < stroke.points.length - 1; i++) {
        const midX = (stroke.points[i].x + stroke.points[i + 1].x) / 2;
        const midY = (stroke.points[i].y + stroke.points[i + 1].y) / 2;
        drawContext.quadraticCurveTo(
          stroke.points[i].x,
          stroke.points[i].y,
          midX,
          midY
        );
      }
      const last = stroke.points[stroke.points.length - 1];
      drawContext.lineTo(last.x, last.y);
      drawContext.stroke();
    }
    drawContext.restore();
  }
}

/** @type {ReturnType<typeof setTimeout> | null} */
let draftDrawingTimer = null;
const DRAFT_DRAWING_DEBOUNCE_MS = 2200;

function cancelPendingDraftDrawing() {
  if (draftDrawingTimer !== null) {
    clearTimeout(draftDrawingTimer);
    draftDrawingTimer = null;
  }
}

function sendDraftDrawing() {
  if (drawingLocked) return;
  cancelPendingDraftDrawing();
  draftDrawingTimer = setTimeout(() => {
    draftDrawingTimer = null;
    if (drawingLocked) return;
    const image = drawCanvas.toDataURL("image/jpeg", 0.78);
    controller.send({ type: "draft_drawing", image });
  }, DRAFT_DRAWING_DEBOUNCE_MS);
}

/** @param {DrawingStroke} stroke */
function drawIncrementalPoint(stroke) {
  const points = stroke.points;
  const count = points.length;
  if (count === 0) return;

  drawContext.save();
  drawContext.strokeStyle = stroke.color;
  drawContext.fillStyle = stroke.color;
  drawContext.lineWidth = stroke.size;
  drawContext.lineCap = "round";
  drawContext.lineJoin = "round";

  if (count === 1) {
    drawContext.beginPath();
    drawContext.arc(points[0].x, points[0].y, stroke.size / 2, 0, Math.PI * 2);
    drawContext.fill();
  } else if (count === 2) {
    drawContext.beginPath();
    drawContext.moveTo(points[0].x, points[0].y);
    drawContext.lineTo(points[1].x, points[1].y);
    drawContext.stroke();
  } else {
    const prev2 = points[count - 3];
    const prev1 = points[count - 2];
    const current = points[count - 1];
    const startX = (prev2.x + prev1.x) / 2;
    const startY = (prev2.y + prev1.y) / 2;
    const endX = (prev1.x + current.x) / 2;
    const endY = (prev1.y + current.y) / 2;
    drawContext.beginPath();
    drawContext.moveTo(startX, startY);
    drawContext.quadraticCurveTo(prev1.x, prev1.y, endX, endY);
    drawContext.stroke();
  }
  drawContext.restore();
}

/**
 * @param {number} clientX
 * @param {number} clientY
 * @returns {DrawingPoint}
 */
function getCanvasPoint(clientX, clientY) {
  const rect = drawCanvas.getBoundingClientRect();
  return {
    x: ((clientX - rect.left) * drawCanvas.width) / rect.width,
    y: ((clientY - rect.top) * drawCanvas.height) / rect.height,
  };
}

drawCanvas.addEventListener("pointerdown", (event) => {
  if (drawingLocked) return;
  drawingPointerId = event.pointerId;
  drawCanvas.setPointerCapture(event.pointerId);
  const point = getCanvasPoint(event.clientX, event.clientY);
  const size = isEraser
    ? BRUSH_SIZES[brushSizeIndex].size * 1.8
    : BRUSH_SIZES[brushSizeIndex].size;
  activeStroke = {
    color: isEraser ? "#ffffff" : currentColor,
    size,
    points: [point],
  };
  strokes.push(activeStroke);
  drawIncrementalPoint(activeStroke);
});

drawCanvas.addEventListener("pointermove", (event) => {
  if (event.pointerId !== drawingPointerId || !activeStroke) return;
  const point = getCanvasPoint(event.clientX, event.clientY);
  const prev = activeStroke.points[activeStroke.points.length - 1];
  if (Math.hypot(point.x - prev.x, point.y - prev.y) >= 2.5) {
    activeStroke.points.push(point);
    drawIncrementalPoint(activeStroke);
  }
});

/** @param {PointerEvent} event */
function finishStroke(event) {
  if (event.pointerId !== drawingPointerId) return;
  if (activeStroke && activeStroke.points.length >= 2) {
    // Draw the final half-segment cleanly to the exact release point
    const points = activeStroke.points;
    const prev = points[points.length - 2];
    const last = points[points.length - 1];
    drawContext.save();
    drawContext.strokeStyle = activeStroke.color;
    drawContext.lineWidth = activeStroke.size;
    drawContext.lineCap = "round";
    drawContext.beginPath();
    drawContext.moveTo((prev.x + last.x) / 2, (prev.y + last.y) / 2);
    drawContext.lineTo(last.x, last.y);
    drawContext.stroke();
    drawContext.restore();
  }
  drawingPointerId = null;
  activeStroke = null;
  sendDraftDrawing();
}

drawCanvas.addEventListener("pointerup", finishStroke);
drawCanvas.addEventListener("pointercancel", finishStroke);

undoButton.addEventListener("click", () => {
  if (drawingLocked || strokes.length === 0) return;
  strokes.pop();
  redrawCanvas();
  sendDraftDrawing();
});

clearButton.addEventListener("click", () => {
  if (drawingLocked || strokes.length === 0) return;
  strokes = [];
  redrawCanvas();
  sendDraftDrawing();
});

drawDoneButton.addEventListener("click", () => {
  if (drawingLocked) return;
  drawingLocked = true;
  cancelPendingDraftDrawing();
  const image = drawCanvas.toDataURL("image/jpeg", 0.78);
  controller.send({ type: "submit_drawing", image });
  showWaiting("Drawing submitted!", "Waiting for everyone else...");
});

// ======================== GUESS VIEW ========================

let guessLocked = false;

guessInput.addEventListener("input", () => {
  guessSubmitButton.disabled = guessLocked || guessInput.value.trim().length === 0;
  if (!guessLocked) {
    controller.send({ type: "draft_text", text: guessInput.value });
  }
});

guessForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = guessInput.value.trim();
  if (guessLocked || !text) return;
  guessLocked = true;
  controller.send({ type: "submit_text", text });
  showWaiting("Guess submitted!", "Waiting for everyone else...");
});

// ======================== SDK EVENTS ========================

/** @param {number | null} secondsLeft */
function setTimerDisplay(secondsLeft) {
  if (typeof secondsLeft === "number" && secondsLeft >= 0) {
    timerPill.textContent = `${secondsLeft}s`;
    timerPill.style.display = "inline-block";
    timerPill.classList.toggle("urgent", secondsLeft <= 10);
  } else {
    timerPill.style.display = "none";
    timerPill.classList.remove("urgent");
  }
}

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "timer_tick") {
    setTimerDisplay(message.secondsLeft);
    return;
  }

  if ("name" in message && message.name) {
    playerBadge.textContent = message.name;
    if (message.color) playerBadge.style.color = message.color;
  }

  if (message.type === "lobby_state") {
    currentPhase = "lobby";
    lobbyPlayerCount = (message.players ?? []).length;
    setTimerDisplay(null);
    showWaiting("", "", message.players ?? []);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "step";
    updateHostControls();
    setTimerDisplay(null);
    showWaiting(
      "Game in progress",
      "You'll be able to join when the next game starts!"
    );
    return;
  }

  if (message.type === "intro") {
    currentPhase = "intro";
    updateHostControls();
    setTimerDisplay(null);
    showWaiting("Look at the TV!", "Quick rules before we start drawing");
    return;
  }

  if (message.type === "step_prompt") {
    currentPhase = "step";
    updateHostControls();
    setTimerDisplay(message.secondsLeft);
    promptLocked = Boolean(message.submitted);
    if (promptLocked) {
      showWaiting("Prompt submitted!", "Waiting for everyone else...");
    } else {
      promptInput.value = message.draftText || "";
      refreshPromptState();
      showView("prompt");
    }
    return;
  }

  if (message.type === "step_draw") {
    currentPhase = "step";
    updateHostControls();
    setTimerDisplay(message.secondsLeft);
    drawingLocked = Boolean(message.submitted);
    if (drawingLocked) {
      showWaiting("Drawing submitted!", "Waiting for everyone else...");
    } else {
      const stepKey = `${message.step}:${message.promptText}`;
      if (stepKey !== currentDrawStepKey) {
        cancelPendingDraftDrawing();
        currentDrawStepKey = stepKey;
        drawCanvas.width = CONFIG.canvasWidth;
        drawCanvas.height = CONFIG.canvasHeight;
        strokes = [];
        isEraser = false;
        eraserButton.classList.remove("active");
        buildSwatches();
        redrawCanvas();
      }
      drawPromptBanner.textContent = `Draw: "${message.promptText}"`;
      showView("draw");
    }
    return;
  }

  if (message.type === "step_guess") {
    currentPhase = "step";
    updateHostControls();
    setTimerDisplay(message.secondsLeft);
    guessLocked = Boolean(message.submitted);
    if (guessLocked) {
      showWaiting("Guess submitted!", "Waiting for everyone else...");
    } else {
      guessImage.src = message.image || "";
      guessInput.value = message.draftText || "";
      guessSubmitButton.disabled = guessInput.value.trim().length === 0;
      showView("guess");
    }
    return;
  }

  if (message.type === "showcase") {
    currentPhase = "showcase";
    updateHostControls();
    setTimerDisplay(null);
    showWaiting(
      "Look at the TV!",
      `Viewing ${message.ownerName}'s sketchbook (${message.bookNumber} of ${message.totalBooks})`
    );
  }
});
