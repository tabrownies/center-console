import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import { CONFIG, PLAYER_COLORS } from "./config.js";
import {
  getBookIndexForPlayerInGroups,
  getMaximumGroupCount,
  getRecommendedGroupCount,
  splitPlayersIntoGroups,
} from "./groups.js";
import { createPictureThisAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").Sketchbook} Sketchbook
 * @typedef {import("../types.js").StepKind} StepKind
 * @typedef {import("../types.js").StepSubmission} StepSubmission
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createPictureThisAudio(consoleClient.audio);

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

const phaseBadge = requireElement("phase-badge");
const timerBadge = requireElement("timer-badge");
const qrImage = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const lobbySubtitle = requireElement("lobby-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const superPartyPanel = requireElement("super-party-panel");
const groupMinusButton = /** @type {HTMLButtonElement} */ (requireElement("group-minus-button"));
const groupPlusButton = /** @type {HTMLButtonElement} */ (requireElement("group-plus-button"));
const groupCountLabel = requireElement("group-count-label");
const groupSummaryElement = requireElement("group-summary");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));
const introNextButton = /** @type {HTMLButtonElement} */ (requireElement("intro-next-button"));
const stepHeading = requireElement("step-heading");
const stepSubtitle = requireElement("step-subtitle");
const stepStatusElement = requireElement("step-status");
const stepSkipButton = /** @type {HTMLButtonElement} */ (requireElement("step-skip-button"));
const showcaseGroupBar = requireElement("showcase-group-bar");
const showcaseTitle = requireElement("showcase-title");
const showcaseStage = requireElement("showcase-stage");
const showcaseTrail = requireElement("showcase-trail");
const showcasePrevButton = /** @type {HTMLButtonElement} */ (requireElement("showcase-prev-button"));
const showcaseNextButton = /** @type {HTMLButtonElement} */ (requireElement("showcase-next-button"));

/** @type {Record<GamePhase, HTMLElement>} */
const screens = {
  lobby: requireElement("screen-lobby"),
  intro: requireElement("screen-intro"),
  step: requireElement("screen-step"),
  showcase: requireElement("screen-showcase"),
};

qrImage.src = consoleClient.qrCodeUrl;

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
    .filter((playerId) => Boolean(consoleClient.getPlayerName(playerId)));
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

/** @param {GamePhase} name */
function showScreen(name) {
  for (const [key, element] of Object.entries(screens)) {
    element.classList.toggle("active", key === name);
  }
}

// Match state
/** @type {GamePhase} */
let phase = "lobby";
/** @type {string[]} */
let activePlayerIds = [];
/** @type {{ groups: string[][]; totalSteps: number; groupOffsets: number[]; playerPlacement: Map<string, { groupIndex: number; indexInGroup: number }> }} */
let groupLayout = splitPlayersIntoGroups([], 1);
let requestedGroupCount = 1;
let groupCountManuallyAdjusted = false;
/** @type {Sketchbook[]} */
let books = [];
let currentStep = 0; // 0 = prompt, odd = draw, even = guess
let totalSteps = 0; // synchronized steps per group
/** @type {Map<string, StepSubmission>} */
let stepSubmissions = new Map();
let phaseTimer = 0;

// Showcase cursor
let showcaseBookIndex = 0;
let showcasePageIndex = 0;

/** @returns {StepKind} */
function getCurrentStepKind() {
  if (currentStep === 0) return "prompt";
  return currentStep % 2 === 1 ? "draw" : "guess";
}

/**
 * @param {string} playerId
 * @param {number} [step]
 * @returns {number}
 */
function getBookIndexForPlayer(playerId, step = currentStep) {
  return getBookIndexForPlayerInGroups(playerId, step, groupLayout);
}

/**
 * @param {number} readyCount
 * @returns {number}
 */
function getEffectiveGroupCount(readyCount) {
  if (!consoleClient.isProMode()) return 1;
  const maxGroups = getMaximumGroupCount(readyCount);
  if (!groupCountManuallyAdjusted) {
    requestedGroupCount = getRecommendedGroupCount(readyCount);
  }
  requestedGroupCount = Math.max(1, Math.min(maxGroups, requestedGroupCount));
  return requestedGroupCount;
}

function updateLobbyUI() {
  const readyIds = getReadyPlayerIds();
  const isPro = consoleClient.isProMode();
  const maxPlayers = isPro ? 60 : 12;
  lobbySubtitle.textContent = `Scan to join on your phone in portrait mode (3–${maxPlayers} players)`;

  if (readyIds.length > 24) {
    const previewPills = readyIds
      .slice(0, 20)
      .map((playerId) => {
        const name = escapeHtml(consoleClient.getPlayerName(playerId));
        const color = getPlayerColor(playerId);
        return `<span class="pill" style="border-color: ${color};">${name}</span>`;
      })
      .join("");
    lobbyPlayersElement.innerHTML = `${previewPills}<span class="pill">+${readyIds.length - 20} more</span>`;
  } else {
    lobbyPlayersElement.innerHTML = readyIds
      .map((playerId) => {
        const name = escapeHtml(consoleClient.getPlayerName(playerId));
        const color = getPlayerColor(playerId);
        return `<span class="pill" style="border-color: ${color};">${name}</span>`;
      })
      .join("");
  }

  const maxGroups = getMaximumGroupCount(readyIds.length);
  const effectiveGroups = getEffectiveGroupCount(readyIds.length);
  superPartyPanel.classList.toggle("locked", !isPro);
  groupCountLabel.textContent = String(effectiveGroups);
  groupMinusButton.disabled = !isPro || effectiveGroups <= 1;
  groupPlusButton.disabled = !isPro || effectiveGroups >= maxGroups;

  if (!isPro) {
    groupSummaryElement.textContent =
      "Upgrade to Pro to split into groups & play with up to 60 players";
  } else if (readyIds.length < 3) {
    groupSummaryElement.textContent = "People per group: — (need 3+ players)";
  } else {
    const preview = splitPlayersIntoGroups(readyIds, effectiveGroups);
    const minSize = Math.min(...preview.groups.map((group) => group.length));
    const maxSize = Math.max(...preview.groups.map((group) => group.length));
    const sizeText =
      minSize === maxSize ? `${minSize}` : `${minSize}–${maxSize}`;
    groupSummaryElement.textContent = `People per group: ${sizeText} · ${preview.totalSteps} steps`;
  }

  startButton.disabled = readyIds.length < 3;
  if (phase === "lobby") {
    phaseBadge.textContent = `Lobby (${readyIds.length} ready)`;
    const lobbyPlayers = readyIds.slice(0, 30).map((playerId) => ({
      name: consoleClient.getPlayerName(playerId) ?? "",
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

  const name = consoleClient.getPlayerName(playerId) || playerId;
  const color = getPlayerColor(playerId);

  if (phase === "intro") {
    consoleClient.send(playerId, { type: "intro", name, color });
    return;
  }

  if (phase === "step") {
    const kind = getCurrentStepKind();
    const submission = stepSubmissions.get(playerId);
    const bookIndex = getBookIndexForPlayer(playerId);
    const book = books[bookIndex];
    const previousPage = book.pages[book.pages.length - 1];

    const secondsLeft = Math.ceil(phaseTimer);
    if (kind === "prompt") {
      consoleClient.send(playerId, {
        type: "step_prompt",
        step: currentStep + 1,
        totalSteps,
        secondsLeft,
        submitted: Boolean(submission?.submitted),
        draftText: submission?.text ?? "",
        name,
        color,
      });
    } else if (kind === "draw") {
      consoleClient.send(playerId, {
        type: "step_draw",
        step: currentStep + 1,
        totalSteps,
        secondsLeft,
        promptText:
          (previousPage && previousPage.kind !== "draw" ? previousPage.text : "") ||
          "(mystery prompt)",
        submitted: Boolean(submission?.submitted),
        name,
        color,
      });
    } else {
      consoleClient.send(playerId, {
        type: "step_guess",
        step: currentStep + 1,
        totalSteps,
        secondsLeft,
        image: previousPage && previousPage.kind === "draw" ? previousPage.image : "",
        submitted: Boolean(submission?.submitted),
        draftText: submission?.text ?? "",
        name,
        color,
      });
    }
    return;
  }

  if (phase === "showcase") {
    const book = books[showcaseBookIndex];
    const ownerName =
      (book ? consoleClient.getPlayerName(book.ownerId) : undefined) || "Player";
    consoleClient.send(playerId, {
      type: "showcase",
      ownerName,
      bookNumber: showcaseBookIndex + 1,
      totalBooks: books.length,
      name,
      color,
    });
  }
}

function broadcastActiveStates() {
  for (const playerId of activePlayerIds) {
    sendPlayerPhaseState(playerId);
  }
}

// ======================== MATCH FLOW ========================

function startMatch() {
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 3) return;

  const effectiveGroups = getEffectiveGroupCount(readyIds.length);
  activePlayerIds = shuffle(readyIds);
  groupLayout = splitPlayersIntoGroups(activePlayerIds, effectiveGroups);
  totalSteps = groupLayout.totalSteps;
  books = [];
  groupLayout.groups.forEach((groupMembers, groupIndex) => {
    for (const ownerId of groupMembers) {
      books.push({
        ownerId,
        groupIndex,
        pages: [],
      });
    }
  });
  currentStep = 0;

  for (const playerId of consoleClient.getPlayers()) {
    if (!activePlayerIds.includes(playerId)) {
      consoleClient.send(playerId, { type: "waiting_next_game" });
    }
  }

  audio.unlock();
  consoleClient.setQueuePolicy("locked");
  phase = "intro";
  phaseTimer = 0;
  phaseBadge.textContent = "How to Play";
  timerBadge.classList.add("hidden");
  showScreen("intro");
  broadcastActiveStates();
}

/** @param {number} stepIndex */
function startStep(stepIndex) {
  currentStep = stepIndex;
  if (currentStep >= totalSteps) {
    startShowcase();
    return;
  }

  phase = "step";
  stepSubmissions = new Map();
  const kind = getCurrentStepKind();

  if (kind === "prompt") {
    phaseTimer = CONFIG.promptSeconds;
    stepHeading.textContent = "Write a Secret Prompt!";
    stepSubtitle.textContent =
      "Type something funny to draw—or tap Random Idea on your phone";
  } else if (kind === "draw") {
    phaseTimer = CONFIG.drawSeconds;
    stepHeading.textContent = "Time to Draw!";
    stepSubtitle.textContent = "Sketch the prompt shown on your phone";
  } else {
    phaseTimer = CONFIG.guessSeconds;
    stepHeading.textContent = "What Is That?!";
    stepSubtitle.textContent = "Type your best guess for the drawing on your phone";
  }

  phaseBadge.textContent = `Step ${currentStep + 1} of ${totalSteps}`;
  timerBadge.classList.remove("hidden");
  showScreen("step");
  audio.startMusic();
  audio.playStepStart();
  renderStepStatus();
  broadcastActiveStates();
}

function renderStepStatus() {
  const totalSubmitted = activePlayerIds.filter((playerId) =>
    Boolean(stepSubmissions.get(playerId)?.submitted)
  ).length;

  if (groupLayout.groups.length > 1 || activePlayerIds.length > 16) {
    const cards = groupLayout.groups
      .map((groupMembers, groupIndex) => {
        const doneCount = groupMembers.filter((playerId) =>
          Boolean(stepSubmissions.get(playerId)?.submitted)
        ).length;
        const allDone = doneCount === groupMembers.length;
        return `
          <div class="group-progress-card ${allDone ? "done" : ""}">
            <div class="group-progress-title">Group ${groupIndex + 1}</div>
            <div class="group-progress-count">${doneCount} / ${groupMembers.length}${allDone ? " ✓" : ""}</div>
          </div>
        `;
      })
      .join("");
    stepStatusElement.innerHTML = `<div class="group-progress-grid">${cards}</div>`;
    phaseBadge.textContent = `Step ${currentStep + 1} of ${totalSteps} · ${totalSubmitted}/${activePlayerIds.length} done`;
    return;
  }

  stepStatusElement.innerHTML = activePlayerIds
    .map((playerId) => {
      const name = escapeHtml(consoleClient.getPlayerName(playerId) || playerId);
      const color = getPlayerColor(playerId);
      const done = Boolean(stepSubmissions.get(playerId)?.submitted);
      return `<span class="pill ${done ? "done" : ""}" style="border-color: ${color};">${done ? "✓ " : ""}${name}</span>`;
    })
    .join("");
}

function commitStepAndAdvance() {
  if (phase !== "step") return;
  const kind = getCurrentStepKind();

  for (const playerId of activePlayerIds) {
    const bookIndex = getBookIndexForPlayer(playerId);
    const book = books[bookIndex];
    const submission = stepSubmissions.get(playerId);

    if (kind === "prompt" || kind === "guess") {
      const text =
        submission?.text?.trim() ||
        (kind === "prompt" ? "A mysterious blank page" : "No clue 🤷");
      book.pages.push({ kind, authorId: playerId, text });
    } else {
      book.pages.push({
        kind: "draw",
        authorId: playerId,
        image: submission?.image || "",
      });
    }
  }

  startStep(currentStep + 1);
}

// ======================== SHOWCASE ========================

function startShowcase() {
  phase = "showcase";
  phaseTimer = 0;
  timerBadge.classList.add("hidden");
  showcaseBookIndex = 0;
  showcasePageIndex = 0;
  showScreen("showcase");
  audio.stopMusic();
  audio.playPageFlip(false);
  renderShowcase();
  broadcastActiveStates();
}

function renderShowcase() {
  const book = books[showcaseBookIndex];
  if (!book) return;

  const ownerName = escapeHtml(consoleClient.getPlayerName(book.ownerId) || book.ownerId);
  const ownerColor = getPlayerColor(book.ownerId);
  const isSummaryView = showcasePageIndex === book.pages.length;

  if (groupLayout.groups.length > 1) {
    const groupStart = groupLayout.groupOffsets[book.groupIndex] ?? 0;
    const groupSize = groupLayout.groups[book.groupIndex]?.length ?? 1;
    const bookInGroup = showcaseBookIndex - groupStart + 1;
    phaseBadge.textContent = `Group ${book.groupIndex + 1} · Book ${bookInGroup}/${groupSize} (${showcaseBookIndex + 1}/${books.length})`;
    showcaseGroupBar.classList.remove("hidden");
    showcaseGroupBar.innerHTML = groupLayout.groups
      .map(
        (_, groupIndex) =>
          `<button type="button" class="showcase-group-tab ${groupIndex === book.groupIndex ? "active" : ""}" data-group-index="${groupIndex}">Group ${groupIndex + 1}</button>`
      )
      .join("");
  } else {
    phaseBadge.textContent = `Sketchbook ${showcaseBookIndex + 1} of ${books.length}`;
    showcaseGroupBar.classList.add("hidden");
    showcaseGroupBar.innerHTML = "";
  }

  if (isSummaryView) {
    showcaseTitle.innerHTML = `<span style="color: ${ownerColor};">${ownerName}</span>'s Full Progression`;
    /** @type {string[]} */
    const cards = [];
    for (let i = 0; i < book.pages.length; i++) {
      const item = book.pages[i];
      const authorName = escapeHtml(
        consoleClient.getPlayerName(item.authorId) || item.authorId
      );
      const authorColor = getPlayerColor(item.authorId);
      if (i > 0) cards.push(`<span class="trail-arrow">→</span>`);

      if (item.kind === "draw") {
        const body = item.image
          ? `<img class="prog-drawing" src="${item.image}" alt="Drawing by ${authorName}" />`
          : `<div class="prog-text" style="color: #94a3b8;">(Blank)</div>`;
        cards.push(`
          <div class="prog-item" style="border-color: ${authorColor};">
            <div class="prog-author" style="color: ${authorColor};">${authorName}</div>
            ${body}
          </div>
        `);
      } else {
        const tag = item.kind === "prompt" ? "Prompt" : "Guess";
        cards.push(`
          <div class="prog-item" style="border-color: ${authorColor};">
            <div class="prog-author">${tag} · <span style="color: ${authorColor};">${authorName}</span></div>
            <div class="prog-text">"${escapeHtml(item.text)}"</div>
          </div>
        `);
      }
    }
    showcaseStage.innerHTML = `<div class="progression-grid">${cards.join("")}</div>`;
    showcaseTrail.innerHTML = "";
  } else {
    const page = book.pages[showcasePageIndex];
    showcaseTitle.innerHTML = `<span style="color: ${ownerColor};">${ownerName}</span>'s Sketchbook`;

    const authorName = escapeHtml(
      consoleClient.getPlayerName(page.authorId) || page.authorId
    );
    const authorColor = getPlayerColor(page.authorId);

    if (page.kind === "draw") {
      const imgHtml = page.image
        ? `<img class="showcase-drawing" src="${page.image}" alt="Drawing by ${authorName}" />`
        : `<div class="showcase-quote" style="color: #94a3b8;">(Blank canvas)</div>`;
      showcaseStage.innerHTML = `
        <div class="showcase-card">
          <div class="showcase-author">Drawn by <span style="color: ${authorColor};">${authorName}</span></div>
          ${imgHtml}
        </div>
      `;
    } else {
      const roleText =
        page.kind === "prompt" ? "Original Prompt by" : "Guessed by";
      showcaseStage.innerHTML = `
        <div class="showcase-card">
          <div class="showcase-author">${roleText} <span style="color: ${authorColor};">${authorName}</span></div>
          <div class="showcase-quote">"${escapeHtml(page.text)}"</div>
        </div>
      `;
    }

    // Revealed trail for the current sketchbook
    /** @type {string[]} */
    const trailParts = [];
    for (let i = 0; i <= showcasePageIndex; i++) {
      const item = book.pages[i];
      if (i > 0) trailParts.push(`<span class="trail-arrow">→</span>`);
      if (item.kind === "draw") {
        trailParts.push(
          item.image
            ? `<img class="trail-thumb" src="${item.image}" alt="Step ${i + 1}" />`
            : `<span class="trail-chip">(blank)</span>`
        );
      } else {
        trailParts.push(
          `<span class="trail-chip" style="border-color: ${getPlayerColor(item.authorId)};">${escapeHtml(item.text)}</span>`
        );
      }
    }
    showcaseTrail.innerHTML = trailParts.join("");
  }

  const isFirst = showcaseBookIndex === 0 && showcasePageIndex === 0;
  const isLastPageBeforeSummary = showcasePageIndex === book.pages.length - 1;
  const isLastBook = showcaseBookIndex >= books.length - 1;

  showcasePrevButton.disabled = isFirst;
  if (isSummaryView && isLastBook) {
    showcaseNextButton.textContent = "Play Again";
  } else if (isSummaryView) {
    showcaseNextButton.textContent = "Next Sketchbook →";
  } else if (isLastPageBeforeSummary) {
    showcaseNextButton.textContent = "See Full Progression →";
  } else {
    showcaseNextButton.textContent = "Next Page →";
  }
}

function returnToLobby() {
  audio.stopMusic();
  consoleClient.setQueuePolicy("open");
  phase = "lobby";
  phaseTimer = 0;
  activePlayerIds = [];
  books = [];
  stepSubmissions = new Map();
  timerBadge.classList.add("hidden");
  showScreen("lobby");
  updateLobbyUI();
}

function advanceShowcase() {
  if (phase !== "showcase") return;
  const book = books[showcaseBookIndex];
  if (showcasePageIndex < book.pages.length) {
    showcasePageIndex++;
    audio.playPageFlip(showcasePageIndex === book.pages.length);
    renderShowcase();
  } else if (showcaseBookIndex < books.length - 1) {
    showcaseBookIndex++;
    showcasePageIndex = 0;
    audio.playPageFlip(false);
    renderShowcase();
    broadcastActiveStates();
  } else {
    returnToLobby();
  }
}

function rewindShowcase() {
  if (phase !== "showcase") return;
  if (showcasePageIndex > 0) {
    showcasePageIndex--;
    audio.playPageFlip(false);
    renderShowcase();
  } else if (showcaseBookIndex > 0) {
    showcaseBookIndex--;
    showcasePageIndex = books[showcaseBookIndex].pages.length;
    audio.playPageFlip(false);
    renderShowcase();
    broadcastActiveStates();
  }
}

// ======================== CONTROLS ========================

startButton.addEventListener("click", startMatch);
groupMinusButton.addEventListener("click", () => {
  if (!consoleClient.isProMode()) return;
  groupCountManuallyAdjusted = true;
  requestedGroupCount = Math.max(1, requestedGroupCount - 1);
  updateLobbyUI();
});
groupPlusButton.addEventListener("click", () => {
  if (!consoleClient.isProMode()) return;
  const maxGroups = getMaximumGroupCount(getReadyPlayerIds().length);
  groupCountManuallyAdjusted = true;
  requestedGroupCount = Math.min(maxGroups, requestedGroupCount + 1);
  updateLobbyUI();
});
showcaseGroupBar.addEventListener("click", (event) => {
  if (phase !== "showcase") return;
  const target = /** @type {HTMLElement | null} */ (event.target);
  const button = target?.closest("[data-group-index]");
  if (!button) return;
  const groupIndex = Number(button.getAttribute("data-group-index"));
  const targetOffset = groupLayout.groupOffsets[groupIndex];
  if (typeof targetOffset === "number" && books[targetOffset]) {
    showcaseBookIndex = targetOffset;
    showcasePageIndex = 0;
    audio.playPageFlip(false);
    renderShowcase();
    broadcastActiveStates();
  }
});
introNextButton.addEventListener("click", () => {
  if (phase === "intro") startStep(0);
});
stepSkipButton.addEventListener("click", commitStepAndAdvance);
showcaseNextButton.addEventListener("click", advanceShowcase);
showcasePrevButton.addEventListener("click", rewindShowcase);

window.addEventListener("keydown", (event) => {
  if (phase !== "showcase") return;
  if (event.key === "ArrowRight" || event.key === " ") {
    event.preventDefault();
    advanceShowcase();
  } else if (event.key === "ArrowLeft") {
    event.preventDefault();
    rewindShowcase();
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

consoleClient.onProModeChange(() => {
  if (phase === "lobby") {
    updateLobbyUI();
  }
});

consoleClient.onMainControllerMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "host_start_match") {
    if (phase === "lobby") {
      startMatch();
    }
    return;
  }

  if (message.type === "host_start_first_step") {
    if (phase === "intro") {
      startStep(0);
    }
    return;
  }

  if (message.type === "host_advance_step") {
    if (phase === "step") {
      commitStepAndAdvance();
    }
    return;
  }

  if (message.type === "host_showcase_next") {
    if (phase === "showcase") {
      advanceShowcase();
    }
    return;
  }

  if (message.type === "host_showcase_previous") {
    if (phase === "showcase") {
      rewindShowcase();
    }
    return;
  }

  if (message.type === "host_return_to_lobby") {
    if (phase !== "lobby") {
      returnToLobby();
    }
  }
});

consoleClient.onMessage((playerId, message) => {
  if (!message || typeof message !== "object") return;

  if (phase !== "step" || !activePlayerIds.includes(playerId)) return;

  const existing = stepSubmissions.get(playerId);
  if (existing?.submitted) return;

  const kind = getCurrentStepKind();

  if (
    (message.type === "draft_text" || message.type === "submit_text") &&
    (kind === "prompt" || kind === "guess") &&
    typeof message.text === "string"
  ) {
    const cleaned = message.text.trim().slice(0, 90);
    const submitted = message.type === "submit_text" && cleaned.length > 0;
    stepSubmissions.set(playerId, { submitted, text: cleaned });
    if (submitted) {
      audio.playSubmitPop();
      renderStepStatus();
      sendPlayerPhaseState(playerId);
      if (activePlayerIds.every((id) => stepSubmissions.get(id)?.submitted)) {
        commitStepAndAdvance();
      }
    }
    return;
  }

  if (
    (message.type === "draft_drawing" || message.type === "submit_drawing") &&
    kind === "draw" &&
    typeof message.image === "string"
  ) {
    const submitted = message.type === "submit_drawing";
    stepSubmissions.set(playerId, { submitted, image: message.image });
    if (submitted) {
      audio.playSubmitPop();
      renderStepStatus();
      sendPlayerPhaseState(playerId);
      if (activePlayerIds.every((id) => stepSubmissions.get(id)?.submitted)) {
        commitStepAndAdvance();
      }
    }
  }
});

// ======================== TIMER LOOP ========================

let lastTimestamp = performance.now();
let lastBroadcastSecond = -1;

/** @param {number} timestamp */
function loop(timestamp) {
  const deltaSeconds = Math.min(0.1, (timestamp - lastTimestamp) / 1000);
  lastTimestamp = timestamp;

  if (phase === "step") {
    phaseTimer = Math.max(0, phaseTimer - deltaSeconds);
    const secondsLeft = Math.ceil(phaseTimer);
    timerBadge.textContent = `${secondsLeft}s`;
    if (secondsLeft !== lastBroadcastSecond) {
      lastBroadcastSecond = secondsLeft;
      if (secondsLeft <= 10 && secondsLeft > 0) {
        audio.playTimerTick(secondsLeft <= 3);
      }
      for (const playerId of activePlayerIds) {
        consoleClient.send(playerId, { type: "timer_tick", secondsLeft });
      }
    }
    if (phaseTimer <= 0) {
      lastBroadcastSecond = -1;
      audio.playTimesUp();
      commitStepAndAdvance();
    }
  } else {
    lastBroadcastSecond = -1;
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
