import { createControllerClient } from "/sdk/controller.js";
import { preventMobileZoom } from "/sdk/controller/touch.js";
import { createVirtualJoystick } from "/sdk/controller/components/joystick.js";
import { mountMainControllerMenuButton } from "/sdk/controller/main_menu_button.js";
import { escapeHtml } from "/sdk/tools/html.js";
import { MAPS } from "/console/config.js";
import { drawZenGarden } from "/console/render.js";

/**
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").LobbyPlayerSummary} LobbyPlayerSummary
 * @typedef {import("../types.js").NinjaStateMessage} NinjaStateMessage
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

const screens = {
  wait: requireElement("screen-wait"),
  pad: requireElement("screen-pad"),
};

const waitTitle = requireElement("wait-title");
const waitSubtitle = requireElement("wait-subtitle");
const lobbyPlayersElement = requireElement("lobby-players");
const waitHostActions = requireElement("wait-host-actions");
const waitStartButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-start-button")
);
const waitLobbyButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-lobby-button")
);
const waitLauncherButton = /** @type {HTMLButtonElement} */ (
  requireElement("wait-launcher-button")
);
const playerNameElement = requireElement("player-name");
const shurikenPipsElement = requireElement("shuriken-pips");
const statusBanner = requireElement("status-banner");
const visionCanvas = /** @type {HTMLCanvasElement} */ (
  requireElement("vision-canvas")
);
const visionContext = /** @type {CanvasRenderingContext2D} */ (
  visionCanvas.getContext("2d")
);
const moveStick = requireElement("move-stick");
const moveKnob = requireElement("move-knob");
const throwPad = requireElement("throw-pad");
const throwKnob = requireElement("throw-knob");

/** @param {"wait" | "pad"} name */
function showScreen(name) {
  for (const [key, element] of Object.entries(screens)) {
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
        `<span class="pill" style="border-color: ${player.color};">${escapeHtml(player.name)}</span>`
    )
    .join("");
  showScreen("wait");
}

preventMobileZoom([moveStick, throwPad], {
  doubleClick: true,
});

// Left stick: move monkey (automatically faces direction of movement when not aiming)
createVirtualJoystick({
  base: moveStick,
  knob: moveKnob,
  maximumRadius: 40,
  controller,
  stick: "left",
});

// Right pad: Drag-to-Aim + Release-to-Throw (quick tap throws straight ahead; drag back to center to cancel!)
const THROW_MAXIMUM_RADIUS = 38;
const THROW_DRAG_THRESHOLD = 16;
const AIM_PREVIEW_THROTTLE_MILLISECONDS = 45;

/** @type {number | null} */
let throwPointerId = null;
/** @type {number | null} */
let throwAimAngle = null;
let didDragAim = false;
let isAimCancelled = false;
let lastAimPreviewSentAt = 0;

/**
 * @param {number} clientX
 * @param {number} clientY
 */
function updateThrowPad(clientX, clientY) {
  const bounds = throwPad.getBoundingClientRect();
  const deltaX = clientX - (bounds.left + bounds.width / 2);
  const deltaY = clientY - (bounds.top + bounds.height / 2);
  const distance = Math.hypot(deltaX, deltaY);
  const clamped = Math.min(distance, THROW_MAXIMUM_RADIUS);
  const angle = Math.atan2(deltaY, deltaX);
  const offsetX = distance > 0 ? Math.cos(angle) * clamped : 0;
  const offsetY = distance > 0 ? Math.sin(angle) * clamped : 0;

  throwKnob.style.transform = `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;

  if (distance >= THROW_DRAG_THRESHOLD) {
    didDragAim = true;
    isAimCancelled = false;
    throwAimAngle = angle;
    throwPad.classList.add("aiming");
    throwPad.classList.remove("cancelling");
    throwKnob.textContent = "✦";

    const now = performance.now();
    if (now - lastAimPreviewSentAt >= AIM_PREVIEW_THROTTLE_MILLISECONDS) {
      lastAimPreviewSentAt = now;
      controller.send({ type: "aim_preview", active: true, angle });
    }
  } else if (didDragAim) {
    // Dragged out to aim, then brought back to center -> cancel throw!
    if (!isAimCancelled) {
      isAimCancelled = true;
      throwPad.classList.remove("aiming");
      throwPad.classList.add("cancelling");
      throwKnob.textContent = "✕";
      controller.send({ type: "aim_preview", active: false });
    }
  }
}

function resetThrowPad() {
  throwPointerId = null;
  throwAimAngle = null;
  didDragAim = false;
  isAimCancelled = false;
  throwPad.classList.remove("aiming", "cancelling");
  throwKnob.textContent = "✦";
  throwKnob.style.transform = "translate(-50%, -50%)";
}

throwPad.addEventListener("pointerdown", (event) => {
  if (throwPointerId !== null) return;
  if (latestState?.phase === "countdown") return;
  throwPointerId = event.pointerId;
  throwAimAngle = null;
  didDragAim = false;
  isAimCancelled = false;
  throwPad.classList.add("aiming");
  try {
    throwPad.setPointerCapture(event.pointerId);
  } catch {
    // Fallback to window listeners
  }
  updateThrowPad(event.clientX, event.clientY);
});

window.addEventListener("pointermove", (event) => {
  if (event.pointerId !== throwPointerId) return;
  updateThrowPad(event.clientX, event.clientY);
});

/** @param {PointerEvent} event */
function finishThrowPad(event) {
  if (event.pointerId !== throwPointerId) return;
  const cancelled = isAimCancelled;
  const finalAngle = didDragAim && throwAimAngle !== null ? throwAimAngle : undefined;
  resetThrowPad();
  if (cancelled) {
    controller.send({ type: "aim_preview", active: false });
    return;
  }
  controller.send({ type: "throw_shuriken", angle: finalAngle });
}

/** @param {PointerEvent} event */
function cancelThrowPad(event) {
  if (event.pointerId !== throwPointerId) return;
  resetThrowPad();
  controller.send({ type: "aim_preview", active: false });
}

window.addEventListener("pointerup", finishThrowPad);
window.addEventListener("pointercancel", cancelThrowPad);

/** @type {NinjaStateMessage | null} */
let latestState = null;
/** @type {import("../types.js").GamePhase} */
let currentPhase = "lobby";
let lobbyPlayerCount = 0;

function updateHostControls() {
  const isMainController = controller.isMainController();
  const isLobby = currentPhase === "lobby";
  const isMatchEnd = currentPhase === "match_end";
  const hasEnoughPlayers = lobbyPlayerCount >= 2;
  const startLabel = isMatchEnd ? "Play Again" : "Start Duel";
  const startDisabled = isLobby && !hasEnoughPlayers;

  const showWaitActions = isMainController && (isLobby || isMatchEnd);
  waitHostActions.classList.toggle("hidden", !showWaitActions);
  waitStartButton.textContent = startLabel;
  waitStartButton.disabled = startDisabled;
  waitLobbyButton.classList.toggle("hidden", !isMatchEnd);
  mainMenuButton.setVisible(!isLobby && !isMatchEnd);

  if (isLobby) {
    waitTitle.textContent = isMainController
      ? hasEnoughPlayers
        ? "Ready to Duel!"
        : "Waiting for players..."
      : "Waiting for host to start...";
    waitSubtitle.textContent = hasEnoughPlayers
      ? `${lobbyPlayerCount} ninja monkeys ready`
      : `${lobbyPlayerCount} / 2 ninja monkeys needed to start`;
  }
}

/** @returns {HTMLDivElement} */
function createHostMenuModal() {
  const backdrop = document.createElement("div");
  Object.assign(backdrop.style, {
    position: "fixed",
    inset: "0",
    zIndex: "10000",
    display: "none",
    alignItems: "center",
    justifyContent: "center",
    padding: "20px",
    background: "rgba(5, 46, 22, 0.82)",
    backdropFilter: "blur(4px)",
  });

  const panel = document.createElement("div");
  Object.assign(panel.style, {
    width: "100%",
    maxWidth: "320px",
    background: "#14532d",
    border: "3px solid #18181b",
    borderRadius: "16px",
    boxShadow: "5px 5px 0 #18181b",
    padding: "18px",
    display: "flex",
    flexDirection: "column",
    gap: "10px",
    textAlign: "center",
  });

  const heading = document.createElement("div");
  heading.textContent = "Host Menu";
  Object.assign(heading.style, {
    fontSize: "1.15rem",
    fontWeight: "900",
    color: "#fef08a",
    marginBottom: "4px",
  });

  const actionContainer = document.createElement("div");
  Object.assign(actionContainer.style, {
    display: "flex",
    flexDirection: "column",
    gap: "10px",
  });

  panel.appendChild(heading);
  panel.appendChild(actionContainer);
  backdrop.appendChild(panel);
  document.body.appendChild(backdrop);

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      backdrop.style.display = "none";
    }
  });

  return backdrop;
}

const hostMenuBackdrop = createHostMenuModal();

function closeHostMenu() {
  hostMenuBackdrop.style.display = "none";
}

/**
 * @param {string} label
 * @param {string} background
 * @param {string} color
 * @param {() => void} onClick
 * @param {boolean} [disabled]
 * @returns {HTMLButtonElement}
 */
function createHostMenuButton(label, background, color, onClick, disabled = false) {
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = label;
  button.disabled = disabled;
  Object.assign(button.style, {
    width: "100%",
    padding: "12px 16px",
    borderRadius: "10px",
    border: "2.5px solid #18181b",
    boxShadow: "3px 3px 0 #18181b",
    background,
    color,
    fontSize: "0.98rem",
    fontWeight: "900",
    cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? "0.45" : "1",
    touchAction: "manipulation",
  });
  button.addEventListener("click", () => {
    closeHostMenu();
    onClick();
  });
  return button;
}

function openHostMenu() {
  const actionContainer = hostMenuBackdrop.firstElementChild?.lastElementChild;
  if (!actionContainer) return;
  actionContainer.innerHTML = "";

  if (currentPhase === "lobby") {
    actionContainer.appendChild(
      createHostMenuButton(
        "▶ Start Duel",
        "#facc15",
        "#1c1917",
        () => {
          controller.sendMainControllerMessage({ type: "host_start_match" });
        },
        lobbyPlayerCount < 2
      )
    );
  } else {
    if (currentPhase === "match_end") {
      actionContainer.appendChild(
        createHostMenuButton("▶ Play Again", "#facc15", "#1c1917", () => {
          controller.sendMainControllerMessage({ type: "host_start_match" });
        })
      );
    }
    actionContainer.appendChild(
      createHostMenuButton("↩ Return to Game Lobby", "#22c55e", "#052e16", () => {
        controller.sendMainControllerMessage({ type: "host_return_lobby" });
      })
    );
  }

  actionContainer.appendChild(
    createHostMenuButton("🏠 Back to Game Launcher", "#ef4444", "#ffffff", () => {
      controller.returnToLauncher();
    })
  );
  actionContainer.appendChild(
    createHostMenuButton("Close", "#052e16", "#dcfce7", () => {})
  );

  hostMenuBackdrop.style.display = "flex";
}

const mainMenuButton = mountMainControllerMenuButton({
  controller,
  onOpenMenu: openHostMenu,
});
mainMenuButton.setVisible(false);

controller.onMainControllerChange((isMainController) => {
  if (!isMainController) closeHostMenu();
  updateHostControls();
});

waitStartButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_start_match" });
});

waitLobbyButton.addEventListener("click", () => {
  controller.sendMainControllerMessage({ type: "host_return_lobby" });
});

waitLauncherButton.addEventListener("click", () => {
  controller.returnToLauncher();
});

controller.onMessage((message) => {
  if (!message || typeof message !== "object") return;

  if (message.type === "lobby_state") {
    currentPhase = "lobby";
    lobbyPlayerCount = (message.players ?? []).length;
    showWaiting("", "", message.players ?? []);
    updateHostControls();
    return;
  }

  if (message.type === "waiting_next_game") {
    currentPhase = "playing";
    updateHostControls();
    showWaiting("Duel in progress", "Join when the next match starts!");
    return;
  }

  if (message.type === "ninja_state") {
    currentPhase = message.phase;
    updateHostControls();
    if (message.phase === "match_end") {
      showWaiting(
        message.wins >= message.winsNeeded ? "🏆 GRANDMASTER NINJA!" : "Match Over",
        `Final wins: ${message.wins} / ${message.winsNeeded}`
      );
      return;
    }

    latestState = message;
    showScreen("pad");
    playerNameElement.textContent = `${message.name} · ${"★".repeat(message.wins)}`;
    playerNameElement.style.color = message.colorLight || "#fef08a";
    screens.pad.classList.toggle("popped", !message.alive);
    screens.pad.classList.toggle("exposed", Boolean(message.alive && message.exposed));

    const spottedRivals = (message.visibleMonkeys ?? []).filter(
      (m) => m.playerId !== message.viewerMonkey?.playerId
    ).length;

    statusBanner.classList.toggle("alert", Boolean(message.alive && message.exposed));

    if (!message.alive) {
      statusBanner.textContent = "POP! Watch the TV clues for next round";
    } else if (message.phase === "countdown") {
      if (throwPointerId !== null) {
        resetThrowPad();
      }
      const seconds = message.countdownSecondsLeft ?? 3;
      statusBanner.textContent = `SCATTER (${seconds}s)! Move freely — no vision or shurikens yet`;
    } else if (message.exposed) {
      statusBanner.textContent = "EXPOSED! Get inside the Stealth Ring!";
    } else if (spottedRivals > 0) {
      statusBanner.textContent = `👀 ${spottedRivals} RIVAL VISIBLE — DRAG THROW TO AIM!`;
    } else if (message.stealthZone?.phase === "shrinking") {
      statusBanner.textContent = "Stealth Ring shrinking toward the dashed circle!";
    } else if (message.stealthZone?.phase === "holding") {
      statusBanner.textContent = `Next ring closes in ${message.stealthZone.secondsLeft}s — move to the dashed circle!`;
    } else {
      statusBanner.textContent = "Tap Throw to fire · Drag Throw to sweep vision & aim!";
    }

    throwPad.style.opacity = message.phase === "countdown" ? "0.38" : "";

    const total = message.maxShurikens ?? 3;
    const left = message.shurikensLeft ?? 0;
    let pipsHtml = "";
    for (let i = 0; i < total; i++) {
      pipsHtml += `<span class="shuriken-pip ${i >= left ? "empty" : ""}"></span>`;
    }
    shurikenPipsElement.innerHTML = pipsHtml;
  }
});

/** @param {number} timestamp */
function renderVision(timestamp) {
  const state = latestState;
  if (state && screens.pad.classList.contains("active")) {
    const map = MAPS.find((m) => m.id === state.mapId) ?? MAPS[0];
    const isScattering = state.phase === "countdown";
    // Show live local drag-aim angle on the phone vision cone immediately (0ms latency!)
    const viewerMonkey =
      state.viewerMonkey &&
      !isScattering &&
      didDragAim &&
      !isAimCancelled &&
      throwAimAngle !== null
        ? { ...state.viewerMonkey, aimAngle: throwAimAngle }
        : state.viewerMonkey;

    drawZenGarden(
      visionContext,
      {
        map,
        monkeys: state.visibleMonkeys ?? [],
        shurikens: state.shurikens ?? [],
        ripples: state.ripples ?? [],
        footprints: state.footprints ?? [],
        leaves: state.leaves ?? [],
        smokePoofs: state.smokePoofs ?? [],
        stealthZone: state.stealthZone ?? null,
        time: timestamp / 1000,
      },
      {
        mode: "phone",
        viewerMonkey,
        showVisionCone: !isScattering,
      }
    );
  }
  requestAnimationFrame(renderVision);
}

requestAnimationFrame(renderVision);
