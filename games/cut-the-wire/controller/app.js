import { createControllerClient } from "/sdk/controller.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";

/**
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").PickControllerState} PickControllerState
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

// DOM
const statusView = requireElement("status-view");
const statusCard = requireElement("status-card");
const statusPill = requireElement("status-pill");
const statusEmoji = requireElement("status-emoji");
const statusTitle = requireElement("status-title");
const statusSub = requireElement("status-sub");
const crowdVoteBox = requireElement("crowd-vote-box");
const crowdWiresGrid = requireElement("crowd-wires-grid");
const changeNameBtn = /** @type {HTMLButtonElement} */ (requireElement("change-name-btn"));
const statusHostActions = requireElement("status-host-actions");
const statusStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("status-start-button")
);
const statusLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("status-lobby-button")
);
const statusLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("status-launcher-button")
);

const pickView = requireElement("pick-view");
const pickHeaderSub = requireElement("pick-header-sub");
const pickAvatar = requireElement("pick-avatar");
const pickTimerEl = requireElement("pick-timer");
const pickTimerBarEl = requireElement("pick-timer-bar");
const wiresGrid = requireElement("wires-grid");
const cutButton = /** @type {HTMLButtonElement} */ (requireElement("cut-button"));

const hostMenuBackdrop = requireElement("host-menu-backdrop");
const hostStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("host-start-button")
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

/** @type {ConsoleToControllerMessage["screen"]} */
let currentScreen = "lobby";
let lobbyPlayerCount = 0;

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentScreen === "lobby";
  const isEnded = currentScreen === "ended";
  const startLabel = isEnded ? "Play Again!" : "Arm the Bomb!";
  const startDisabled = isLobby && lobbyPlayerCount < 2;

  hostStartButton.classList.toggle("hidden", !isLobby && !isEnded);
  hostStartButton.textContent = startLabel;
  hostStartButton.disabled = startDisabled;
  hostLobbyButton.classList.toggle("hidden", isLobby);

  const showStatusHostActions = isMainController && (isLobby || isEnded);
  statusHostActions.classList.toggle("hidden", !showStatusHostActions);
  statusStartButton.textContent = startLabel;
  statusStartButton.disabled = startDisabled;
  statusLobbyButton.classList.toggle("hidden", !isEnded);
  mainMenuButton.setVisible(!isLobby && !isEnded);

  if (isLobby) {
    statusTitle.textContent = isMainController
      ? lobbyPlayerCount >= 2
        ? "Ready to Arm!"
        : "Waiting for Players…"
      : "In Bomb Squad!";
    statusSub.textContent =
      lobbyPlayerCount < 2
        ? `${lobbyPlayerCount} / 2 players needed to start`
        : isMainController
          ? `${lobbyPlayerCount} players in the bomb squad`
          : `${lobbyPlayerCount} players joined — waiting for host to arm the bomb!`;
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

hostStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_game" });
  closeHostMenu();
});

hostLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_to_lobby" });
  closeHostMenu();
});

hostLauncherButton.addEventListener("click", () => {
  closeHostMenu();
  controller.returnToLauncher();
});

statusStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_game" });
});

statusLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_to_lobby" });
});

statusLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

let playerName = "";
/** @type {PickControllerState | null} */
let currentPickState = null;
/** @type {string | null} */
let selectedWireId = null;
let localTurnDeadline = 0;
let localTurnDurationMs = 10000;
/** @type {ReturnType<typeof setInterval> | null} */
let pickTimerInterval = null;
/** @type {number | null} */
let lastPickWarnSec = null;

function stopPickTimer() {
  if (pickTimerInterval !== null) {
    clearInterval(pickTimerInterval);
    pickTimerInterval = null;
  }
  localTurnDeadline = 0;
  lastPickWarnSec = null;
}

function updatePickTimerUI() {
  if (!localTurnDeadline) return;
  const remainingMs = Math.max(0, localTurnDeadline - Date.now());
  const secs = Math.ceil(remainingMs / 1000);
  const pct = Math.max(0, Math.min(100, (remainingMs / localTurnDurationMs) * 100));
  const isUrgent = secs <= 3;
  const isWarn = secs <= 5 && !isUrgent;

  pickTimerEl.textContent = `${secs}s`;
  pickTimerEl.classList.toggle("warn", isWarn);
  pickTimerEl.classList.toggle("urgent", isUrgent);
  pickTimerBarEl.style.width = `${pct}%`;
  pickTimerBarEl.classList.toggle("urgent", isUrgent);

  if (secs >= 1 && secs <= 3 && lastPickWarnSec !== secs) {
    lastPickWarnSec = secs;
    controller.vibrate(22);
  }
}

/** @param {PickControllerState} state */
function syncPickTimer(state) {
  localTurnDurationMs = state.turnDurationMs || 10000;
  const rem = typeof state.turnRemainingMs === "number" ? state.turnRemainingMs : localTurnDurationMs;
  localTurnDeadline = Date.now() + rem;
  updatePickTimerUI();
  if (pickTimerInterval === null) {
    pickTimerInterval = setInterval(updatePickTimerUI, 100);
  }
}

// ---------------- Views ----------------

/** @param {"status" | "pick"} view */
function showView(view) {
  statusView.classList.toggle("hidden", view !== "status");
  pickView.classList.toggle("hidden", view !== "pick");
}

function renderCrowdVoteControls(state) {
  const showCrowd =
    Boolean(state.crowdVoteEnabled) &&
    state.visualStage === "picking" &&
    Array.isArray(state.wires) &&
    state.wires.length > 0;
  crowdVoteBox.classList.toggle("hidden", !showCrowd);
  if (!showCrowd) {
    crowdWiresGrid.innerHTML = "";
    return;
  }
  crowdWiresGrid.innerHTML = "";
  for (const w of state.wires) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "crowd-wire-btn";
    button.style.background = w.hex;
    button.style.color =
      w.key === "yellow" || w.key === "cyan" ? "#18181b" : "#ffffff";
    if (w.cut) {
      button.disabled = true;
      button.textContent = `✂️ ${w.name}`;
    } else {
      const isPicked = state.myCrowdVoteWireId === w.id;
      if (isPicked) button.classList.add("selected");
      button.textContent = isPicked ? `📣 ${w.name} ✓` : w.name;
      button.addEventListener("click", () => {
        controller.vibrate(15);
        controller.send({ type: "crowd_vote", wireId: w.id });
      });
    }
    crowdWiresGrid.appendChild(button);
  }
}

/**
 * @param {{
 *   pill: string,
 *   emoji: string,
 *   title: string,
 *   sub: string,
 *   mood?: string,
 *   showChangeName?: boolean,
 * }} options
 */
function setStatus({ pill, emoji, title, sub, mood = "", showChangeName = false }) {
  statusCard.className = `status-card${mood ? ` mood-${mood}` : ""}`;
  statusPill.textContent = pill;
  statusEmoji.textContent = emoji;
  statusTitle.textContent = title;
  statusSub.textContent = sub;
  changeNameBtn.style.display = showChangeName ? "inline-block" : "none";
  crowdVoteBox.classList.add("hidden");
  showView("status");
}

// ---------------- Wire Picker UI ----------------

/** @param {PickControllerState} state */
function renderPickView(state) {
  currentPickState = state;
  // Preserve selection if still uncut; otherwise clear
  const stillValid = state.wires.some((w) => w.id === selectedWireId && !w.cut);
  if (!stillValid) {
    selectedWireId = state.selectedWireId ?? null;
  }

  const isTeamVote = Boolean(state.isTeamVote);
  pickAvatar.textContent = state.avatar || "🕶️";
  pickHeaderSub.textContent = isTeamVote
    ? `${state.teamName || "Your Team"} · Vote a wire! Plurality cuts (${state.teamVoteCount ?? 0}/${state.teamSize ?? 1} voted)`
    : `Select a wire below and click "Cut the Wire"!`;
  syncPickTimer(state);

  wiresGrid.innerHTML = "";
  for (const w of state.wires) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "wire-btn";
    btn.style.background = w.hex;
    btn.style.color = w.key === "yellow" || w.key === "cyan" ? "#18181b" : "#ffffff";

    if (w.cut) {
      btn.classList.add("cut");
      btn.disabled = true;
      btn.innerHTML = `<span>✂️ ${w.name}</span>`;
    } else {
      const isSelected = w.id === selectedWireId;
      if (isSelected) btn.classList.add("selected");
      btn.innerHTML = isSelected
        ? `<span>${w.name}</span><span class="wire-selected-tag">${isTeamVote ? "🗳️ VOTED" : "✂️ AIMED"}</span>`
        : `<span>${w.name}</span>`;

      btn.addEventListener("click", () => {
        selectedWireId = w.id;
        controller.vibrate(18);
        if (isTeamVote) {
          controller.send({ type: "vote_wire", wireId: w.id });
        } else {
          controller.send({ type: "hover_wire", wireId: w.id });
        }
        if (currentPickState) {
          renderPickView(currentPickState);
        }
      });
    }

    wiresGrid.appendChild(btn);
  }

  const chosen = state.wires.find((w) => w.id === selectedWireId && !w.cut);
  if (isTeamVote) {
    cutButton.disabled = true;
    cutButton.classList.toggle("ready", Boolean(chosen));
    cutButton.textContent = chosen
      ? `🗳️ Voted ${chosen.name.toUpperCase()} (${state.teamVoteCount ?? 0}/${state.teamSize ?? 1} team votes)`
      : "Tap a wire above to cast your team vote!";
  } else if (chosen) {
    cutButton.disabled = false;
    cutButton.classList.add("ready");
    cutButton.textContent = `✂️ CUT THE WIRE! (${chosen.name.toUpperCase()})`;
  } else {
    cutButton.disabled = true;
    cutButton.classList.remove("ready");
    cutButton.textContent = "Select a wire above, then Cut the Wire";
  }

  showView("pick");
}

cutButton.addEventListener("click", () => {
  if (!currentPickState || !selectedWireId) return;
  const chosen = currentPickState.wires.find((w) => w.id === selectedWireId && !w.cut);
  if (!chosen) return;

  cutButton.disabled = true;
  controller.vibrate([35, 25, 60]);
  controller.send({ type: "cut_wire", wireId: chosen.id });
});

// ---------------- State Rendering ----------------

/** @param {ConsoleToControllerMessage} state */
function applyState(state) {
  currentScreen = state.screen;
  if (state.screen === "lobby") {
    lobbyPlayerCount = state.playerCount ?? 0;
  }

  if (state.name) {
    playerName = state.name;
  }

  if (state.screen === "lobby") {
    stopPickTimer();
    selectedWireId = null;
    currentPickState = null;
    setStatus({
      pill: `${state.avatar || "🕶️"} ${playerName || "Joined"}`,
      emoji: "💣",
      title: "",
      sub: "",
      showChangeName: true,
    });
    updateHostControls();
    return;
  }

  updateHostControls();

  if (state.screen === "pick") {
    const justBecameMyTurn = pickView.classList.contains("hidden");
    if (justBecameMyTurn) {
      selectedWireId = state.selectedWireId ?? null;
      controller.vibrate([40, 30, 40]);
    }
    renderPickView(state);
    return;
  }

  stopPickTimer();
  selectedWireId = null;
  currentPickState = null;

  if (state.screen === "watch") {
    const stage = state.visualStage;
    const actor = state.isMyTurn ? "You" : state.currentPlayerName || "Someone";
    if (stage === "snipping" || stage === "suspense") {
      setStatus({
        pill: `${state.avatar || "🕶️"} ${playerName}`,
        emoji: "😬",
        title: "Hold Your Breath…",
        sub: `${state.isMyTurn ? "You" : state.lastCutPlayerName} snipped the ${(state.lastCutWireName || "").toUpperCase()} wire…`,
      });
    } else if (stage === "safe") {
      if (state.isMyTurn) controller.vibrate(50);
      setStatus({
        pill: `${state.avatar || "🕶️"} ${playerName}`,
        emoji: "😮‍💨",
        title: "SAFE!! PHEW!",
        sub: `The ${(state.lastCutWireName || "").toUpperCase()} wire was a dud!`,
        mood: "safe",
      });
    } else if (stage === "countdown") {
      controller.vibrate(70);
      setStatus({
        pill: `${state.avatar || "🕶️"} ${playerName}`,
        emoji: "🚨",
        title: `${state.countdownVal ?? ""}…`,
        sub: state.isMyTurn ? "RUN FOR COVER!!" : `${state.lastCutPlayerName} hit the live wire!`,
        mood: "danger",
      });
    } else if (stage === "boom") {
      controller.vibrate([150, 50, 220]);
      setStatus({
        pill: `${state.avatar || "🕶️"} ${playerName}`,
        emoji: "💥",
        title: "KABOOM!!",
        sub: state.isMyTurn
          ? "You got blasted!"
          : `${state.lastCutPlayerName} got blasted!`,
        mood: "danger",
      });
    } else {
      const hoverHint = state.hoveredWireName
        ? `Eyeing the ${state.hoveredWireName.toUpperCase()} wire…`
        : "Choosing which wire to snip…";
      setStatus({
        pill: `${state.avatar || "🕶️"} ${playerName}`,
        emoji: state.currentPlayerAvatar || "👀",
        title: `${actor}'s Turn`,
        sub: hoverHint,
      });
      renderCrowdVoteControls(state);
    }
    return;
  }

  if (state.screen === "eliminated") {
    setStatus({
      pill: "💥 Eliminated",
      emoji: "😵",
      title: "You Got Blasted!",
      sub: `Survived ${state.cutsSurvived ?? 0} cut${state.cutsSurvived === 1 ? "" : "s"} — watching ${state.currentPlayerName || "the survivors"} sweat!`,
      mood: "eliminated",
    });
    renderCrowdVoteControls(state);
    return;
  }

  if (state.screen === "spectator") {
    setStatus({
      pill: `${state.avatar || "👀"} ${playerName || "Spectator"}`,
      emoji: "👀",
      title: state.title || "Bomb Already Armed!",
      sub: state.subtitle || "You'll join next game!",
    });
    return;
  }

  if (state.screen === "ended") {
    if (state.isWinner) controller.vibrate([60, 40, 120]);
    setStatus({
      pill: state.isWinner ? "👑 Champion!" : `#${state.myRank ?? ""} Finish`,
      emoji: state.isWinner ? "🏆" : "💥",
      title: state.isWinner ? "YOU SURVIVED!" : `${state.winnerName} Wins!`,
      sub: state.isWinner
        ? `Master defuser — ${state.myCuts ?? 0} safe cuts!`
        : `You survived ${state.myCuts ?? 0} cut${state.myCuts === 1 ? "" : "s"}. Check the TV!`,
      mood: state.isWinner ? "winner" : "",
    });
  }
}

// ---------------- Name Entry & Connection ----------------

controller.onNameChange((name) => {
  if (name) {
    playerName = name;
  }
});

changeNameBtn.addEventListener("click", () => {
  controller.promptName();
});

controller.onConnectionChange((connected) => {
  if (!connected) stopPickTimer();
});

controller.onConsoleChange((connected) => {
  if (!connected) stopPickTimer();
});

controller.onMessage((payload) => {
  if (!payload || typeof payload !== "object") return;

  if (payload.type === "state") {
    applyState(payload);
  }
});
