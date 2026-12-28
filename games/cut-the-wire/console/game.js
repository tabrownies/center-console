import { createConsoleClient } from "/sdk/console.js";
import { escapeHtml } from "/sdk/tools/html.js";
import { CutTheWireEngine } from "./engine.js";
import { createBombAudio } from "./sound.js";

/**
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").CutWireSuccessResult} CutWireSuccessResult
 * @typedef {import("../types.js").EnginePlayer} EnginePlayer
 * @typedef {import("../types.js").GameOverOutcome} GameOverOutcome
 * @typedef {import("../types.js").GamePhase} GamePhase
 * @typedef {import("../types.js").VisualStage} VisualStage
 * @typedef {import("../types.js").Wire} Wire
 */

/** @type {import("/sdk/console.js").ConsoleClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const consoleClient = createConsoleClient();
const audio = createBombAudio(consoleClient.audio);

// Identical suspense timing whether SAFE or BOOM so nobody can tell early!
const TURN_TIMER_MS = 10000;
const SNIP_ANIM_MS = 460;
const SUSPENSE_WAIT_MS = 2200;
const SAFE_REVEAL_MS = 1450;
const COUNTDOWN_STEP_MS = 900;
const BOOM_KABOOM_MS = 1050;
const BOOM_VICTIM_MS = 1850;

const SQUAD_AVATARS = ["🕶️", "🪖", "🤓", "🤠", "🥸", "🧐", "😎", "🤖", "🤡", "🧑‍🔧"];
const SQUAD_COLORS = [
  "#ef4444",
  "#3b82f6",
  "#22c55e",
  "#f59e0b",
  "#a855f7",
  "#06b6d4",
  "#ec4899",
  "#84cc16",
  "#f97316",
  "#14b8a6",
  "#6366f1",
  "#eab308",
];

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
const lobbyScreen = requireElement("lobby-screen");
const playScreen = requireElement("play-screen");
const endScreen = requireElement("end-screen");

const qrImg = /** @type {HTMLImageElement} */ (requireElement("qr-img"));
const playerCountLabel = requireElement("player-count-label");
const lobbyPlayersEl = requireElement("lobby-players");
const lobbyStatusEl = requireElement("lobby-status");
const startButton = /** @type {HTMLButtonElement} */ (requireElement("start-button"));

const roundTagEl = requireElement("round-tag");
const turnBannerEl = requireElement("turn-banner");
const turnAvatarEl = requireElement("turn-avatar");
const turnHeadlineEl = requireElement("turn-headline");
const turnSubEl = requireElement("turn-sub");
const turnTimerPillEl = requireElement("turn-timer-pill");
const instructionStripEl = requireElement("instruction-strip");
const abortButton = /** @type {HTMLButtonElement} */ (requireElement("abort-button"));
const musicToggleButtons = Array.from(document.querySelectorAll(".music-toggle-btn"));

const stageCardEl = requireElement("stage-card");
const bombSvg = requireElement("bomb-svg");
const wiresLayer = requireElement("wires-layer");
const terminalLabels = requireElement("terminal-labels");
const scissorsRig = requireElement("scissors-rig");
const snipSparks = requireElement("snip-sparks");
const lcdBg = requireElement("lcd-bg");
const lcdText = requireElement("lcd-text");
const bombLed = requireElement("bomb-led");
const gaugeNeedle = requireElement("gauge-needle");
const comicBurstEl = requireElement("comic-burst");
const comicBurstBadge = requireElement("comic-burst-badge");
const kaboomOverlay = requireElement("kaboom-overlay");
const victimCallout = requireElement("victim-callout");
const victimHeadline = requireElement("victim-headline");
const victimSub = requireElement("victim-sub");
const playerStripEl = requireElement("player-strip");

const winnerHeading = requireElement("winner-heading");
const winnerSub = requireElement("winner-sub");
const standingsGrid = requireElement("standings-grid");
const playAgainButton = /** @type {HTMLButtonElement} */ (requireElement("play-again-button"));
const endLobbyButton = /** @type {HTMLButtonElement} */ (requireElement("end-lobby-button"));

qrImg.src = consoleClient.qrCodeUrl;

// State
/** @type {GamePhase} */
let phase = "lobby";
/** @type {VisualStage} */
let visualStage = "picking";
/** @type {number | null} */
let countdownVal = null;
/** @type {Wire | null} */
let lastCutWire = null;
/** @type {EnginePlayer | null} */
let lastCutPlayer = null;
/** @type {CutTheWireEngine | null} */
let engine = null;
/** @type {Array<ReturnType<typeof setTimeout>>} */
let timers = [];
let turnDeadline = 0;
/** @type {ReturnType<typeof setInterval> | null} */
let turnTimerInterval = null;
/** @type {number | null} */
let lastUrgentBeepSec = null;

/** @type {Map<string, { color: string, avatar: string }>} */
const playerMeta = new Map();
let nextMetaIdx = 0;

/**
 * @param {string} playerId
 * @returns {{ color: string, avatar: string }}
 */
function getPlayerMeta(playerId) {
  let meta = playerMeta.get(playerId);
  if (!meta) {
    const i = nextMetaIdx++;
    meta = {
      color: SQUAD_COLORS[i % SQUAD_COLORS.length],
      avatar: SQUAD_AVATARS[i % SQUAD_AVATARS.length],
    };
    playerMeta.set(playerId, meta);
  }
  return meta;
}

function getReadyPlayerIds() {
  return consoleClient
    .getPlayers()
    .filter((id) => Boolean(consoleClient.getPlayerName(id)));
}

/**
 * @param {() => void} fn
 * @param {number} ms
 */
function schedule(fn, ms) {
  const id = setTimeout(() => {
    timers = timers.filter((t) => t !== id);
    fn();
  }, ms);
  timers.push(id);
  return id;
}

function stopTurnTimer() {
  if (turnTimerInterval !== null) {
    clearInterval(turnTimerInterval);
    turnTimerInterval = null;
  }
  turnDeadline = 0;
  lastUrgentBeepSec = null;
  audio.setMusicUrgent(false);
}

function clearAllTimers() {
  stopTurnTimer();
  for (const id of timers) clearTimeout(id);
  timers = [];
}

function getTurnRemainingMs() {
  if (!turnDeadline) return TURN_TIMER_MS;
  return Math.max(0, turnDeadline - Date.now());
}

function updateTurnTimerVisuals() {
  if (phase !== "playing" || visualStage !== "picking" || !engine) {
    turnTimerPillEl.classList.add("hidden");
    turnTimerPillEl.classList.remove("warn", "urgent");
    instructionStripEl.classList.add("hidden");
    instructionStripEl.classList.remove("urgent");
    return;
  }

  const remainingMs = getTurnRemainingMs();
  const secs = Math.ceil(remainingMs / 1000);
  const clampedSecs = Math.max(0, secs);
  const isUrgent = clampedSecs <= 3;
  const isWarn = clampedSecs <= 5 && !isUrgent;

  turnTimerPillEl.classList.remove("hidden");
  turnTimerPillEl.textContent = `⏱ ${clampedSecs}s`;
  turnTimerPillEl.classList.toggle("warn", isWarn);
  turnTimerPillEl.classList.toggle("urgent", isUrgent);

  instructionStripEl.classList.remove("hidden");
  instructionStripEl.classList.toggle("urgent", isUrgent);
  const hoveredWireId = engine.hoveredWireId;
  const hovered = engine.wires.find((w) => w.id === hoveredWireId && !w.cut);
  instructionStripEl.textContent = hovered
    ? `✂️ ${hovered.name.toUpperCase()} selected — click "Cut the Wire" before time runs out!`
    : `✂️ Select a wire on your phone and click "Cut the Wire"!`;

  // Live countdown right on the pipe bomb's digital LCD!
  const lcdDisplay = `00:${String(clampedSecs).padStart(2, "0")}`;
  if (isUrgent) {
    setLcd(lcdDisplay, "#7f1d1d", "#fecaca", 38);
    setPipeIndicator("#ef4444", 55 + (3 - clampedSecs) * 14);
  } else if (isWarn) {
    setLcd(lcdDisplay, "#291509", "#fb923c", 38);
    setPipeIndicator("#f97316", 20 + (5 - clampedSecs) * 14);
  } else {
    setLcd(lcdDisplay, "#09090b", "#facc15", 38);
    setPipeIndicator(hovered ? "#f97316" : "#facc15", hovered ? 12 : -18);
  }

  audio.setMusicUrgent(isUrgent);

  if (clampedSecs >= 1 && clampedSecs <= 3 && lastUrgentBeepSec !== clampedSecs) {
    lastUrgentBeepSec = clampedSecs;
    audio.playTimerTick(clampedSecs);
  }
}

function handleTurnTimeout() {
  if (phase !== "playing" || visualStage !== "picking" || !engine) return;
  const currentId = engine.getCurrentPlayerId();
  if (!currentId) return;
  const uncut = engine.wires.filter((w) => !w.cut);
  if (uncut.length === 0) return;

  // Auto-cut hovered wire if aimed, otherwise a random uncut wire!
  const hoveredWireId = engine.hoveredWireId;
  const aimed = uncut.find((w) => w.id === hoveredWireId);
  const chosen = aimed ?? uncut[Math.floor(Math.random() * uncut.length)];
  const res = engine.cutWire(currentId, chosen.id);
  if (res.status === "cut") {
    runCutSequence(res, true);
  }
}

function startTurnTimer() {
  stopTurnTimer();
  turnDeadline = Date.now() + TURN_TIMER_MS;
  lastUrgentBeepSec = null;
  updateTurnTimerVisuals();
  turnTimerInterval = setInterval(() => {
    if (phase !== "playing" || visualStage !== "picking" || !engine) {
      stopTurnTimer();
      return;
    }
    updateTurnTimerVisuals();
    if (getTurnRemainingMs() <= 0) {
      stopTurnTimer();
      handleTurnTimeout();
    }
  }, 150);
}

/** @param {GamePhase} target */
function showScreen(target) {
  lobbyScreen.classList.toggle("hidden", target !== "lobby");
  playScreen.classList.toggle("hidden", target !== "playing");
  endScreen.classList.toggle("hidden", target !== "ended");
}

// ---------------- Lobby UI ----------------

function updateLobbyUI() {
  const connected = consoleClient.getPlayers();
  const readyIds = getReadyPlayerIds();
  const pendingIds = connected.filter((id) => !consoleClient.getPlayerName(id));

  playerCountLabel.textContent = `${readyIds.length} / 10 joined`;
  lobbyPlayersEl.innerHTML = "";

  if (readyIds.length === 0 && pendingIds.length === 0) {
    lobbyPlayersEl.innerHTML = `<span style="color:#78716c;font-style:italic;font-weight:700;">Waiting for bomb squad to scan the QR code…</span>`;
  } else {
    for (const id of readyIds) {
      const meta = getPlayerMeta(id);
      const pill = document.createElement("div");
      pill.className = "lobby-pill";
      pill.style.borderColor = "#18181b";
      pill.innerHTML = `<span>${meta.avatar}</span><span>${escapeHtml(consoleClient.getPlayerName(id))}</span>`;
      lobbyPlayersEl.appendChild(pill);
    }
    for (const id of pendingIds) {
      const meta = getPlayerMeta(id);
      const pill = document.createElement("div");
      pill.className = "lobby-pill";
      pill.style.opacity = "0.55";
      pill.innerHTML = `<span>${meta.avatar}</span><span>Joining…</span>`;
      lobbyPlayersEl.appendChild(pill);
    }
  }

  const canStart = readyIds.length >= 2;
  startButton.disabled = !canStart;
  lobbyStatusEl.textContent = canStart
    ? `${readyIds.length} players ready — arm the bomb!`
    : `Need at least 2 players to start (${readyIds.length}/2)`;

  if (phase === "lobby") {
    pushAllControllerStates();
  }
}

// ---------------- Bomb & Wire SVG Rendering ----------------

const SVG_NS = "http://www.w3.org/2000/svg";

/**
 * @param {string} tag
 * @param {Record<string, string | number>} [attrs]
 */
function svgEl(tag, attrs = {}) {
  const el = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs)) {
    el.setAttribute(k, String(v));
  }
  return el;
}

/**
 * @param {number} index
 * @param {number} total
 */
function getWireGeometry(index, total) {
  const leftX = 426;
  const rightX = 696;
  const leftSpan = Math.min(212, Math.max(120, (total - 1) * 34));
  const rightSpan = Math.min(276, Math.max(150, (total - 1) * 44));
  const frac = total === 1 ? 0.5 : index / (total - 1);

  const y1 = 243 - leftSpan / 2 + frac * leftSpan;
  const y2 = 230 - rightSpan / 2 + frac * rightSpan;
  const midX = (leftX + rightX) / 2;
  // Playful comic sag/wave unique to each wire
  const sag = (index % 2 === 0 ? 1 : -1) * 14 + (frac - 0.5) * 18;
  const midY = (y1 + y2) / 2 + sag;

  return { leftX, y1, rightX, y2, midX, midY };
}

/**
 * @param {string} ledHex
 * @param {number} gaugeDeg
 */
function setPipeIndicator(ledHex, gaugeDeg) {
  bombLed.setAttribute("fill", ledHex);
  gaugeNeedle.style.transform = `rotate(${gaugeDeg}deg)`;
}

/**
 * @param {string} text
 * @param {string} bgHex
 * @param {string} textHex
 * @param {number} [fontSize]
 */
function setLcd(text, bgHex, textHex, fontSize = 34) {
  lcdBg.setAttribute("fill", bgHex);
  lcdText.setAttribute("fill", textHex);
  lcdText.setAttribute("font-size", String(fontSize));
  lcdText.textContent = text;
}

function renderWiresAndScissors() {
  if (!engine) return;
  wiresLayer.innerHTML = "";
  terminalLabels.innerHTML = "";

  const wires = engine.wires;
  const total = wires.length;
  /** @type {ReturnType<typeof getWireGeometry> | null} */
  let hoveredGeom = null;

  for (let idx = 0; idx < wires.length; idx++) {
    const w = wires[idx];
    const g = getWireGeometry(idx, total);
    const isHovered = w.id === engine.hoveredWireId;
    if (isHovered) hoveredGeom = g;

    const wireGroup = svgEl("g", {
      class: isHovered && !w.cut ? "wire-hovered" : "",
    });

    // Left socket on bomb + right socket on terminal
    wireGroup.appendChild(
      svgEl("circle", {
        cx: g.leftX,
        cy: g.y1,
        r: 9,
        fill: "#d4d4d8",
        stroke: "#18181b",
        "stroke-width": 4,
      })
    );
    wireGroup.appendChild(
      svgEl("circle", {
        cx: g.rightX,
        cy: g.y2,
        r: 9,
        fill: "#d4d4d8",
        stroke: "#18181b",
        "stroke-width": 4,
      })
    );

    if (!w.cut) {
      const pathD = `M ${g.leftX} ${g.y1} Q ${g.midX} ${g.midY} ${g.rightX} ${g.y2}`;
      // Thick black ink outline
      wireGroup.appendChild(
        svgEl("path", {
          d: pathD,
          fill: "none",
          stroke: "#18181b",
          "stroke-width": isHovered ? 24 : 20,
          "stroke-linecap": "round",
        })
      );
      // Vibrant colored insulation
      wireGroup.appendChild(
        svgEl("path", {
          d: pathD,
          fill: "none",
          stroke: w.hex,
          "stroke-width": isHovered ? 15 : 12,
          "stroke-linecap": "round",
        })
      );
      // Crisp comic highlight streak
      wireGroup.appendChild(
        svgEl("path", {
          d: pathD,
          fill: "none",
          stroke: w.light,
          "stroke-width": 3.5,
          "stroke-linecap": "round",
          "stroke-dasharray": "18 14",
          opacity: "0.75",
        })
      );
    } else {
      // Split into two dangling, curled cut ends with exposed copper tips!
      const leftEndX = g.midX - 36;
      const leftEndY = g.midY + 26;
      const rightEndX = g.midX + 36;
      const rightEndY = g.midY + 28;

      const leftPath = `M ${g.leftX} ${g.y1} Q ${g.leftX + 68} ${g.y1 + 6} ${leftEndX} ${leftEndY}`;
      const rightPath = `M ${g.rightX} ${g.y2} Q ${g.rightX - 68} ${g.y2 + 6} ${rightEndX} ${rightEndY}`;

      for (const d of [leftPath, rightPath]) {
        wireGroup.appendChild(
          svgEl("path", {
            d,
            fill: "none",
            stroke: "#18181b",
            "stroke-width": 17,
            "stroke-linecap": "round",
            opacity: "0.75",
          })
        );
        wireGroup.appendChild(
          svgEl("path", {
            d,
            fill: "none",
            stroke: w.dark,
            "stroke-width": 10,
            "stroke-linecap": "round",
            opacity: "0.75",
          })
        );
      }

      // Exposed copper wire tips
      wireGroup.appendChild(
        svgEl("circle", {
          cx: leftEndX,
          cy: leftEndY,
          r: 5,
          fill: "#fbbf24",
          stroke: "#18181b",
          "stroke-width": 2.5,
        })
      );
      wireGroup.appendChild(
        svgEl("circle", {
          cx: rightEndX,
          cy: rightEndY,
          r: 5,
          fill: "#fbbf24",
          stroke: "#18181b",
          "stroke-width": 2.5,
        })
      );
    }

    wiresLayer.appendChild(wireGroup);

    // Terminal color tag badge on right box
    const badgeY = g.y2 - 14;
    const badge = svgEl("g", { opacity: w.cut ? "0.45" : "1" });
    badge.appendChild(
      svgEl("rect", {
        x: 716,
        y: badgeY,
        width: 112,
        height: 28,
        rx: 9,
        fill: w.cut ? "#3f3f46" : w.hex,
        stroke: "#18181b",
        "stroke-width": 3,
      })
    );
    const labelText = svgEl("text", {
      x: 772,
      y: badgeY + 19,
      "text-anchor": "middle",
      "font-size": "14",
      "font-weight": "900",
      fill: w.cut ? "#a1a1aa" : w.key === "yellow" || w.key === "cyan" ? "#18181b" : "#ffffff",
      "text-decoration": w.cut ? "line-through" : "none",
    });
    labelText.textContent = w.cut ? `✂ ${w.name.toUpperCase()}` : w.name.toUpperCase();
    badge.appendChild(labelText);
    terminalLabels.appendChild(badge);
  }

  // Position scissors smoothly on hovered wire (or hide when idle)
  if (hoveredGeom && (visualStage === "picking" || visualStage === "snipping")) {
    scissorsRig.style.opacity = "1";
    // Compute exact quadratic Bezier midpoint at t=0.5: 0.25*P0 + 0.5*P1 + 0.25*P2
    const cutX = 0.25 * hoveredGeom.leftX + 0.5 * hoveredGeom.midX + 0.25 * hoveredGeom.rightX;
    const cutY = 0.25 * hoveredGeom.y1 + 0.5 * hoveredGeom.midY + 0.25 * hoveredGeom.y2;
    scissorsRig.style.transform = `translate(${cutX}px, ${cutY}px) rotate(-32deg)`;
    snipSparks.setAttribute("transform", `translate(${cutX}, ${cutY})`);
  } else {
    scissorsRig.style.opacity = "0";
  }
}

function renderPlayerStrip() {
  if (!engine) return;
  playerStripEl.innerHTML = "";
  const currentId = engine.getCurrentPlayerId();

  for (const id of engine.turnOrder) {
    const p = engine.players.get(id);
    if (!p) continue;

    const card = document.createElement("div");
    card.className = "seat-card";
    const isCurrent = p.alive && id === currentId;
    if (isCurrent) card.classList.add("active-turn");
    if (!p.alive) card.classList.add("eliminated");

    if (isCurrent) {
      const pointer = document.createElement("div");
      pointer.className = "turn-pointer";
      pointer.textContent = "✂️ UP NOW!";
      card.appendChild(pointer);
    }

    const avatar = document.createElement("div");
    avatar.className = "seat-avatar";
    avatar.textContent = p.alive ? p.avatar : "😵";

    const name = document.createElement("div");
    name.className = "seat-name";
    name.textContent = p.name;

    const meta = document.createElement("div");
    meta.className = "seat-meta";
    meta.textContent = p.alive
      ? `${p.cutsSurvived} cut${p.cutsSurvived === 1 ? "" : "s"}`
      : "💥 BLASTED";

    card.appendChild(avatar);
    card.appendChild(name);
    card.appendChild(meta);
    playerStripEl.appendChild(card);
  }
}

function updateTurnBanner() {
  if (!engine) return;
  const current = engine.getCurrentPlayer();
  roundTagEl.textContent = `💣 Bomb #${engine.roundNumber} • ${engine.wires.filter((w) => !w.cut).length} wires left`;

  turnBannerEl.className = "";
  stageCardEl.className = "";
  bombSvg.setAttribute("class", "");
  playScreen.classList.remove("shake-mild", "shake-hard", "shake-boom");

  if (visualStage === "picking" && current) {
    const hoveredWireId = engine.hoveredWireId;
    const hovered = engine.wires.find((w) => w.id === hoveredWireId);
    turnAvatarEl.textContent = current.avatar;
    turnHeadlineEl.textContent = `${current.name}'s Turn!`;
    turnSubEl.textContent = hovered
      ? `Aiming at ${hovered.name.toUpperCase()} — click "Cut the Wire"!`
      : `Select a wire on your phone and click "Cut the Wire"!`;
    scissorsRig.classList.add("open");
    scissorsRig.classList.remove("snipped");
    updateTurnTimerVisuals();
  } else {
    turnTimerPillEl.classList.add("hidden");
    instructionStripEl.classList.add("hidden");
    if (visualStage === "snipping" && lastCutPlayer && lastCutWire) {
      turnBannerEl.classList.add("state-suspense");
      turnAvatarEl.textContent = "✂️";
      turnHeadlineEl.textContent = `SNIP!! ${lastCutPlayer.name} cut ${lastCutWire.name.toUpperCase()}!`;
      turnSubEl.textContent = "Hold your breath…";
      setPipeIndicator("#f97316", 28);
      setLcd("• • •", "#09090b", "#fbbf24", 36);
      scissorsRig.classList.remove("open");
      scissorsRig.classList.add("snipped");
    } else if (visualStage === "suspense" && lastCutPlayer && lastCutWire) {
      turnBannerEl.classList.add("state-suspense");
      bombSvg.setAttribute("class", "bomb-suspense");
      turnAvatarEl.textContent = "😬";
      turnHeadlineEl.textContent = `${lastCutPlayer.name} cut ${lastCutWire.name.toUpperCase()}…`;
      turnSubEl.textContent = "Waiting for the bomb…";
      setPipeIndicator("#f97316", 44);
      setLcd("• • •", "#1c1917", "#fbbf24", 36);
    } else if (visualStage === "safe" && lastCutPlayer) {
      const isDefused = engine.wires.filter((w) => !w.cut).length <= 1;
      turnBannerEl.classList.add("state-safe");
      stageCardEl.classList.add("flash-safe");
      turnAvatarEl.textContent = isDefused ? "🎉" : "😮‍💨";
      turnHeadlineEl.textContent = isDefused
        ? `BOMB DEFUSED! ${lastCutPlayer.name} nailed it!`
        : `SAFE!! ${lastCutPlayer.name} survives!`;
      turnSubEl.textContent = isDefused
        ? "Only the live wire left — dropping in a fresh bomb!"
        : `The ${lastCutWire?.name.toUpperCase() ?? ""} wire was a dud!`;
      setPipeIndicator("#22c55e", -58);
      setLcd(isDefused ? "DEFUSED!" : "SAFE ✓", "#14532d", "#4ade80", isDefused ? 28 : 34);
    } else if (visualStage === "countdown" && lastCutPlayer) {
      turnBannerEl.classList.add("state-countdown");
      stageCardEl.classList.add("flash-danger");
      bombSvg.setAttribute("class", `bomb-count-${countdownVal}`);
      playScreen.classList.add(countdownVal === 1 ? "shake-hard" : "shake-mild");
      turnAvatarEl.textContent = "🚨";
      turnHeadlineEl.textContent = `UH OH, ${lastCutPlayer.name}!!`;
      turnSubEl.textContent = `DETONATING IN ${countdownVal}…`;
      setPipeIndicator("#ef4444", countdownVal === 3 ? 62 : countdownVal === 2 ? 78 : 92);
      setLcd(String(countdownVal), "#7f1d1d", "#fecaca", 52);
    } else if (visualStage === "boom" && lastCutPlayer) {
      turnBannerEl.classList.add("state-boom");
      stageCardEl.classList.add("flash-danger");
      playScreen.classList.add("shake-boom");
      turnAvatarEl.textContent = "💥";
      turnHeadlineEl.textContent = `KABOOM!! ${lastCutPlayer.name} IS OUT!`;
      turnSubEl.textContent = `The ${lastCutWire?.name.toUpperCase() ?? ""} wire was LIVE!`;
      setPipeIndicator("#ef4444", 98);
      setLcd("BOOM!", "#991b1b", "#ffffff", 36);
    }
  }
}

/**
 * @param {string} text
 * @param {string} variant
 */
function showComicBurst(text, variant) {
  comicBurstBadge.textContent = text;
  comicBurstBadge.className = `burst-badge ${variant}`;
  comicBurstEl.classList.add("show");
}

function hideComicBurst() {
  comicBurstEl.classList.remove("show");
}

// ---------------- Controller State Sync ----------------

/**
 * @param {string} playerId
 * @returns {ConsoleToControllerMessage}
 */
function buildControllerState(playerId) {
  const name = consoleClient.getPlayerName(playerId) ?? "";
  const meta = getPlayerMeta(playerId);

  if (phase === "lobby") {
    return {
      type: "state",
      screen: "lobby",
      name,
      avatar: meta.avatar,
      playerCount: getReadyPlayerIds().length,
    };
  }

  if (phase === "ended" && engine) {
    const standings = engine.getStandings();
    const winner = standings[0];
    const me = standings.find((s) => s.id === playerId);
    return {
      type: "state",
      screen: "ended",
      name,
      avatar: meta.avatar,
      isWinner: winner?.id === playerId,
      winnerName: winner?.name ?? "Winner",
      myRank: me?.rank ?? null,
      myCuts: me?.cutsSurvived ?? 0,
    };
  }

  // Playing
  const p = engine?.players.get(playerId);
  if (!engine || !p) {
    return {
      type: "state",
      screen: "spectator",
      name,
      avatar: meta.avatar,
      title: "Bomb Already Armed!",
      subtitle: "You'll join automatically next game.",
    };
  }

  const current = engine.getCurrentPlayer();
  const isMyTurn = p.alive && current?.id === playerId;
  const hoveredWireId = engine.hoveredWireId;
  const hoveredWire = engine.wires.find((w) => w.id === hoveredWireId);

  if (!p.alive) {
    return {
      type: "state",
      screen: "eliminated",
      name: p.name,
      avatar: p.avatar,
      cutsSurvived: p.cutsSurvived,
      currentPlayerName: current?.name ?? "",
      visualStage,
      countdownVal,
    };
  }

  if (isMyTurn && visualStage === "picking") {
    return {
      type: "state",
      screen: "pick",
      name: p.name,
      avatar: p.avatar,
      roundNumber: engine.roundNumber,
      wires: engine.getPublicWires(),
      selectedWireId: engine.hoveredWireId,
      cutsSurvived: p.cutsSurvived,
      turnDurationMs: TURN_TIMER_MS,
      turnRemainingMs: getTurnRemainingMs(),
    };
  }

  return {
    type: "state",
    screen: "watch",
    name: p.name,
    avatar: p.avatar,
    isMyTurn,
    currentPlayerName: current?.name ?? "",
    currentPlayerAvatar: current?.avatar ?? "🕶️",
    hoveredWireName: hoveredWire?.name ?? null,
    hoveredWireHex: hoveredWire?.hex ?? null,
    lastCutWireName: lastCutWire?.name ?? null,
    lastCutPlayerName: lastCutPlayer?.name ?? null,
    visualStage,
    countdownVal,
  };
}

/** @param {string} playerId */
function pushControllerState(playerId) {
  if (phase === "lobby" && !consoleClient.getPlayerName(playerId)) return;
  consoleClient.send(playerId, buildControllerState(playerId));
}

function pushAllControllerStates() {
  const ids = new Set(consoleClient.getPlayers());
  if (engine) {
    for (const id of engine.players.keys()) ids.add(id);
  }
  for (const id of ids) {
    pushControllerState(id);
  }
}

// ---------------- Game Flow & Suspense Sequence ----------------

function startGame() {
  audio.unlock();
  clearAllTimers();
  const readyIds = getReadyPlayerIds();
  if (readyIds.length < 2) return;

  const players = readyIds.map((id) => {
    const meta = getPlayerMeta(id);
    return {
      id,
      name: consoleClient.getPlayerName(id) ?? "Player",
      color: meta.color,
      avatar: meta.avatar,
    };
  });

  engine = new CutTheWireEngine({ players });
  consoleClient.setQueuePolicy("locked");
  phase = "playing";
  visualStage = "picking";
  countdownVal = null;
  lastCutWire = null;
  lastCutPlayer = null;

  hideComicBurst();
  kaboomOverlay.classList.remove("show");
  victimCallout.classList.remove("show");
  showScreen("playing");

  renderWiresAndScissors();
  renderPlayerStrip();
  startTurnTimer();
  updateTurnBanner();
  pushAllControllerStates();
  audio.startMusic();
}

/**
 * @param {CutWireSuccessResult} cutResult
 * @param {boolean} [wasTimeout]
 */
function runCutSequence(cutResult, wasTimeout = false) {
  clearAllTimers();
  audio.stopMusic();

  lastCutPlayer = cutResult.player ?? null;
  lastCutWire = cutResult.wire;

  // 1. SNIP! animation (blades snap shut, sparks fly, wire splits)
  visualStage = "snipping";
  updateTurnBanner();
  renderWiresAndScissors();
  snipSparks.style.opacity = "1";
  showComicBurst(wasTimeout ? "TIME'S UP! SNIP!" : "SNIP!", "burst-snip");
  audio.playSnip();
  pushAllControllerStates();

  schedule(() => {
    snipSparks.style.opacity = "0";
    hideComicBurst();
  }, 340);

  // 2. IDENTICAL 2.2s SUSPENSE WAIT (whether SAFE or BOOM!)
  schedule(() => {
    visualStage = "suspense";
    updateTurnBanner();
    renderWiresAndScissors();
    pushAllControllerStates();

    // Heartbeat thumps during suspense
    audio.playHeartbeat(0.95);
    schedule(() => audio.playHeartbeat(1.1), 720);
    schedule(() => audio.playHeartbeat(1.3), 1440);
  }, SNIP_ANIM_MS);

  // 3. REVEAL AFTER IDENTICAL WAIT!
  schedule(() => {
    if (!cutResult.isBoom) {
      // SAFE!! Green LCD screen + relief chime, wire stays cut!
      const isDefused = cutResult.remainingUncut <= 1;
      visualStage = "safe";
      updateTurnBanner();
      showComicBurst(isDefused ? "BOMB DEFUSED!" : "PHEW! SAFE!", "burst-safe");
      audio.playSafe();
      pushAllControllerStates();

      schedule(() => {
        if (!engine) return;
        hideComicBurst();
        engine.completeResolution();
        visualStage = "picking";
        lastCutWire = null;
        lastCutPlayer = null;
        renderWiresAndScissors();
        renderPlayerStrip();
        startTurnTimer();
        updateTurnBanner();
        pushAllControllerStates();
        audio.startMusic();
      }, isDefused ? SAFE_REVEAL_MS + 450 : SAFE_REVEAL_MS);
    } else {
      // LIVE WIRE!! Start frantic 3... 2... 1... countdown!
      runCountdownThenBoom();
    }
  }, SNIP_ANIM_MS + SUSPENSE_WAIT_MS);
}

function runCountdownThenBoom() {
  const steps = [3, 2, 1];
  steps.forEach((num, idx) => {
    schedule(() => {
      visualStage = "countdown";
      countdownVal = num;
      updateTurnBanner();
      audio.playCountdownBeep(num);
      pushAllControllerStates();
    }, idx * COUNTDOWN_STEP_MS);
  });

  // KABOOM!! First the giant explosion, then pop up the super-readable "<player> GOT BLASTED!" card!
  schedule(() => {
    visualStage = "boom";
    countdownVal = null;
    updateTurnBanner();
    kaboomOverlay.classList.add("show");
    audio.playExplosion();
    pushAllControllerStates();

    // Pop up clean high-contrast victim card right after the initial KABOOM peak
    schedule(() => {
      kaboomOverlay.classList.remove("show");
      victimHeadline.textContent = `${lastCutPlayer?.name ?? "PLAYER"} GOT BLASTED!`;
      victimSub.textContent = `The ${(lastCutWire?.name ?? "").toUpperCase()} wire was LIVE!`;
      victimCallout.classList.add("show");
    }, BOOM_KABOOM_MS);

    schedule(() => {
      if (!engine) return;
      victimCallout.classList.remove("show");
      const outcome = engine.completeResolution();

      if (outcome.status === "game_over") {
        finishGame(outcome);
      } else {
        // Drop in a fresh bomb for the surviving players!
        visualStage = "picking";
        lastCutWire = null;
        lastCutPlayer = null;
        renderWiresAndScissors();
        renderPlayerStrip();
        startTurnTimer();
        updateTurnBanner();
        pushAllControllerStates();
        audio.startMusic();
      }
    }, BOOM_KABOOM_MS + BOOM_VICTIM_MS);
  }, steps.length * COUNTDOWN_STEP_MS);
}

/** @param {GameOverOutcome} outcome */
function finishGame(outcome) {
  clearAllTimers();
  audio.stopMusic();
  consoleClient.setQueuePolicy("open");
  phase = "ended";
  visualStage = "picking";
  playScreen.classList.remove("shake-mild", "shake-hard", "shake-boom");
  showScreen("ended");
  audio.playVictoryFanfare();

  const winner = outcome.winner;
  winnerHeading.textContent = `${winner?.avatar ?? "🕶️"} ${winner?.name ?? "Survivor"} WINS!`;
  winnerSub.textContent = `Last survivor standing • ${winner?.cutsSurvived ?? 0} safe cut${winner?.cutsSurvived === 1 ? "" : "s"}!`;

  standingsGrid.innerHTML = "";
  const medals = ["🥇", "🥈", "🥉"];
  for (const s of outcome.standings) {
    const chip = document.createElement("div");
    chip.className = `standing-chip${s.rank === 1 ? " winner" : ""}`;
    const left = `${medals[s.rank - 1] ?? `#${s.rank}`} ${s.avatar} ${escapeHtml(s.name)}`;
    const right = s.alive
      ? `👑 ${s.cutsSurvived} cuts`
      : `💥 Bomb #${s.eliminatedRound}`;
    chip.innerHTML = `<span>${left}</span><span style="font-size:0.86rem;color:#57534e">${right}</span>`;
    standingsGrid.appendChild(chip);
  }

  pushAllControllerStates();
}

function returnToLobby() {
  clearAllTimers();
  audio.stopMusic();
  consoleClient.setQueuePolicy("open");
  engine = null;
  phase = "lobby";
  visualStage = "picking";
  countdownVal = null;
  lastCutWire = null;
  lastCutPlayer = null;
  hideComicBurst();
  kaboomOverlay.classList.remove("show");
  victimCallout.classList.remove("show");
  playScreen.classList.remove("shake-mild", "shake-hard", "shake-boom");
  showScreen("lobby");
  updateLobbyUI();
}

// ---------------- Console Events ----------------

startButton.addEventListener("click", () => startGame());
abortButton.addEventListener("click", () => returnToLobby());
endLobbyButton.addEventListener("click", () => returnToLobby());
playAgainButton.addEventListener("click", () => startGame());

function syncMusicButtons() {
  const muted = audio.isMusicMuted();
  for (const btn of musicToggleButtons) {
    btn.textContent = muted ? "🔇 Music: Off" : "🎵 Music: On";
  }
}
for (const btn of musicToggleButtons) {
  btn.addEventListener("click", () => {
    audio.unlock();
    audio.toggleMusicMute();
    syncMusicButtons();
  });
}

consoleClient.onPlayerJoin((playerId, name) => {
  getPlayerMeta(playerId);

  if (phase === "lobby") {
    updateLobbyUI();
  } else if (name || (engine && engine.players.has(playerId))) {
    pushControllerState(playerId);
  }
});

consoleClient.onPlayerNameChange((playerId) => {
  getPlayerMeta(playerId);
  if (phase === "lobby") {
    updateLobbyUI();
  } else {
    pushControllerState(playerId);
  }
});

consoleClient.onPlayerReconnect((playerId) => {
  if (phase === "lobby") {
    updateLobbyUI();
  } else {
    pushControllerState(playerId);
  }
});

consoleClient.onPlayerLeave(() => {
  if (phase === "lobby") updateLobbyUI();
});

consoleClient.onMessage((playerId, payload) => {
  if (!payload || typeof payload !== "object") return;

  if (payload.type === "host_start_game") {
    if (playerId !== consoleClient.getMainControllerId()) return;
    if (phase === "lobby") {
      startGame();
    } else if (phase === "ended") {
      if (getReadyPlayerIds().length >= 2) {
        startGame();
      } else {
        returnToLobby();
      }
    }
    return;
  }

  if (payload.type === "host_return_to_lobby") {
    if (playerId !== consoleClient.getMainControllerId()) return;
    if (phase !== "lobby") {
      returnToLobby();
    }
    return;
  }

  if (phase !== "playing" || !engine) return;

  if (payload.type === "hover_wire" && typeof payload.wireId === "string") {
    const res = engine.hoverWire(playerId, payload.wireId);
    if (res.status === "hovered") {
      audio.playHoverTick();
      renderWiresAndScissors();
      updateTurnBanner();
      pushAllControllerStates();
    }
    return;
  }

  if (payload.type === "cut_wire" && typeof payload.wireId === "string") {
    const res = engine.cutWire(playerId, payload.wireId);
    if (res.status === "cut") {
      runCutSequence(res);
    } else {
      pushControllerState(playerId);
    }
  }
});

// Boot
showScreen("lobby");
updateLobbyUI();
