import { createControllerClient } from "/sdk/controller.js";
import { renderCard } from "/console/card.js";
import { createSpotAudio } from "/console/sound.js";

/**
 * @typedef {import("../types.js").CatalogImageReference} CatalogImageReference
 * @typedef {import("../types.js").ConsoleToControllerMessage} ConsoleToControllerMessage
 * @typedef {import("../types.js").ControllerStateMessage} ControllerStateMessage
 * @typedef {import("../types.js").ControllerToConsoleMessage} ControllerToConsoleMessage
 * @typedef {import("../types.js").EnrichedCardLayoutItem} EnrichedCardLayoutItem
 */

/** @type {import("/sdk/controller.js").ControllerClient<ControllerToConsoleMessage, ConsoleToControllerMessage>} */
const controller = createControllerClient();
const audio = createSpotAudio();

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
const statusBadge = requireElement("status-badge");
const statusTitle = requireElement("status-title");
const statusSubtitle = requireElement("status-subtitle");
const preloadBox = requireElement("preload-box");
const preloadBarFill = requireElement("preload-bar-fill");
const preloadLabel = requireElement("preload-label");
const changeNameBtn = /** @type {HTMLButtonElement} */ (requireElement("change-name-btn"));

const playView = requireElement("play-view");
const phoneCardEl = requireElement("phone-card");
const cycleButton = /** @type {HTMLButtonElement} */ (requireElement("cycle-button"));
const cycleText = requireElement("cycle-text");
const cycleCount = requireElement("cycle-count");

const blackoutOverlay = requireElement("blackout-overlay");
const blackoutCountdown = requireElement("blackout-countdown");
const matchFlash = requireElement("match-flash");
const phoneFoundBanner = requireElement("phone-found-banner");
const phoneFoundPlayer = requireElement("phone-found-player");
const phoneFoundVerb = requireElement("phone-found-verb");
const phoneFoundImg = /** @type {HTMLImageElement} */ (requireElement("phone-found-img"));

let playerName = "";

// Authoritative snapshot from console (single source of truth)
/** @type {ControllerStateMessage | null} */
let currentState = null;
/** @type {string | null} */
let renderedCardKey = null; // `${gameId}:${cardId}` so unchanged cards never flicker DOM
let lockoutUntil = 0;
/** @type {number | null} */
let lockoutRaf = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let lockoutTimeout = null;
let lastTapAt = 0;

// Preloaded image cache (keep Image refs in memory so no-store never refetches)
/** @type {Map<string, CatalogImageReference>} */
const imageById = new Map();
/** @type {Map<string, HTMLImageElement>} */
const preloadedImages = new Map();
let preloadVersion = 0;

// ---------------- Views ----------------

/** @param {"status" | "play"} name */
function showView(name) {
  statusView.classList.toggle("hidden", name !== "status");
  playView.classList.toggle("hidden", name !== "play");
}

/**
 * @param {string} badge
 * @param {string} title
 * @param {string} subtitle
 * @param {boolean} [showPreload]
 */
function setStatus(badge, title, subtitle, showPreload = false) {
  statusBadge.textContent = badge;
  statusTitle.textContent = title;
  statusSubtitle.textContent = subtitle;
  preloadBox.style.display = showPreload ? "flex" : "none";
  changeNameBtn.style.display = showPreload && playerName ? "inline-block" : "none";
  showView("status");
}

window.addEventListener(
  "pointerdown",
  () => {
    audio.unlock();
  },
  { passive: true }
);

// ---------------- Image Preloading ----------------

/** @param {Array<{ id: string, src: string }>} images */
async function preloadCatalog(images) {
  const version = ++preloadVersion;
  const total = images.length;
  let loaded = 0;

  imageById.clear();
  for (const img of images) {
    imageById.set(img.id, img);
  }

  const updateProgress = () => {
    if (version !== preloadVersion) return;
    const pct = total > 0 ? Math.round((loaded / total) * 100) : 100;
    preloadBarFill.style.width = `${pct}%`;
    const ready = loaded >= total;
    preloadLabel.textContent = ready
      ? `✓ ${total} / ${total} photos preloaded & ready!`
      : `Preloading photos… ${loaded} / ${total}`;
    controller.send({ type: "preload_progress", loaded, total, ready });
  };

  updateProgress();

  const CONCURRENCY = 6;
  let cursor = 0;

  async function worker() {
    while (cursor < images.length && version === preloadVersion) {
      const entry = images[cursor++];
      const existing = preloadedImages.get(entry.src);
      if (existing && existing.complete && existing.naturalWidth > 0) {
        loaded += 1;
        updateProgress();
        continue;
      }

      await new Promise((resolve) => {
        const el = new Image();
        el.decoding = "async";
        el.onload = () => {
          preloadedImages.set(entry.src, el);
          if (typeof el.decode === "function") {
            el.decode().catch(() => { }).finally(() => resolve(undefined));
          } else {
            resolve(undefined);
          }
        };
        el.onerror = () => resolve(undefined);
        el.src = entry.src;
      });

      loaded += 1;
      updateProgress();
    }
  }

  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, images.length) }, worker));
}

// ---------------- Blackout Lockout ----------------

/** @param {number} lockoutMs */
function startBlackout(lockoutMs) {
  const safeMs = Math.max(200, Number(lockoutMs) || 2500);
  lockoutUntil = Date.now() + safeMs;
  blackoutOverlay.classList.add("active");
  audio.playWrong();
  controller.vibrate([90, 40, 90]);

  if (lockoutRaf) cancelAnimationFrame(lockoutRaf);
  if (lockoutTimeout) clearTimeout(lockoutTimeout);
  lockoutTimeout = setTimeout(() => clearBlackout(), safeMs + 150);

  const tick = () => {
    const remaining = lockoutUntil - Date.now();
    if (remaining <= 0) {
      clearBlackout();
      return;
    }
    blackoutCountdown.textContent = `${(remaining / 1000).toFixed(1)}s`;
    lockoutRaf = requestAnimationFrame(tick);
  };
  tick();
}

function clearBlackout() {
  lockoutUntil = 0;
  if (lockoutRaf) {
    cancelAnimationFrame(lockoutRaf);
    lockoutRaf = null;
  }
  if (lockoutTimeout) {
    clearTimeout(lockoutTimeout);
    lockoutTimeout = null;
  }
  blackoutOverlay.classList.remove("active");
}

const SELF_PRAISE = ["Good job!", "Nice!", "Nice catch!", "Good find!"];
let lastPraiseIndex = -1;
/** @type {ReturnType<typeof setTimeout> | null} */
let phoneFoundTimer = null;

  function pickSelfPraise() {
    let idx = Math.floor(Math.random() * SELF_PRAISE.length);
    if (idx === lastPraiseIndex) {
      idx = (idx + 1) % SELF_PRAISE.length;
    }
    lastPraiseIndex = idx;
    return SELF_PRAISE[idx];
  }

  /**
   * @param {string} playerId
   * @param {string} name
   * @param {string} color
   * @param {string} imageId
   * @param {string} fallbackSrc
   */
  function showPhoneFoundBanner(playerId, name, color, imageId, fallbackSrc) {
    if (!phoneFoundBanner) return;
    const src = imageById.get(imageId)?.src || fallbackSrc || "";
    const isMe = Boolean(playerId && playerId === controller.playerId);

    if (isMe) {
      phoneFoundPlayer.textContent = pickSelfPraise();
      phoneFoundPlayer.style.color = "#4ade80";
      phoneFoundBanner.style.borderColor = "#4ade80";
      if (phoneFoundVerb) phoneFoundVerb.style.display = "none";
    } else {
      phoneFoundPlayer.textContent = name || "Someone";
      phoneFoundPlayer.style.color = color || "#38bdf8";
      phoneFoundBanner.style.borderColor = color || "#38bdf8";
      if (phoneFoundVerb) phoneFoundVerb.style.display = "inline";
    }

    if (src) {
      phoneFoundImg.src = src;
    }
    phoneFoundBanner.classList.add("visible");
    if (phoneFoundTimer) clearTimeout(phoneFoundTimer);
    phoneFoundTimer = setTimeout(() => {
      phoneFoundBanner.classList.remove("visible");
      phoneFoundTimer = null;
    }, 1350);
  }

  function hidePhoneFoundBanner() {
    if (phoneFoundTimer) {
      clearTimeout(phoneFoundTimer);
      phoneFoundTimer = null;
    }
    phoneFoundBanner?.classList.remove("visible");
  }

  function clearCardDom() {
    renderedCardKey = null;
    phoneCardEl.innerHTML = "";
    matchFlash.classList.remove("show");
  }

  // ---------------- Single Authoritative State Renderer ----------------

  /** @param {ControllerStateMessage} state */
  function applyState(state) {
    currentState = state;

    if (state.name) {
      playerName = state.name;
    }

    if (state.screen === "lobby") {
      clearBlackout();
      clearCardDom();
      hidePhoneFoundBanner();
      setStatus(
        playerName || "Connected",
        "In Lobby",
        state.subtitle || "Waiting for host to start the game…",
        true
      );
      return;
    }

    if (state.screen === "countdown") {
      clearBlackout();
      clearCardDom();
      hidePhoneFoundBanner();
      setStatus(playerName || "Ready", "Get Ready!", state.subtitle || "Look at the TV!", false);
      return;
    }

    if (state.screen === "spectator") {
      clearBlackout();
      clearCardDom();
      setStatus(
        playerName || "Spectator",
        state.title || "Spectating",
        state.subtitle || "Watch the TV!",
        false
      );
      return;
    }

    if (state.screen === "finished") {
      clearBlackout();
      clearCardDom();
      setStatus(
        playerName || "Finished",
        state.title || "Finished!",
        state.subtitle || "Waiting for the round to finish.",
        false
      );
      return;
    }

    if (state.screen === "ended") {
      clearBlackout();
      clearCardDom();
      setStatus(
        playerName || "Done",
        state.title || "Round Over!",
        state.subtitle || "Check the TV for the full results!",
        false
      );
      return;
    }

    if (state.screen === "play") {
      showView("play");

      // Wrong-tap blackout from console
      if (typeof state.lockoutMs === "number" && state.lockoutMs > 0) {
        startBlackout(state.lockoutMs);
      }

      // Celebratory green flash when THIS player just scored
      if (state.justScored) {
        matchFlash.classList.add("show");
        setTimeout(() => matchFlash.classList.remove("show"), 260);
        controller.vibrate(35);
      }

      // Only rebuild #phone-card DOM when the card actually changed (zero flicker on other players' matches!)
      const nextCardKey = `${state.gameId}:${state.cardId}:${state.cardSeq ?? 0}`;
      if (nextCardKey !== renderedCardKey) {
        renderedCardKey = nextCardKey;
        renderCard(phoneCardEl, state.items, imageById, { interactive: true });
      }

      // Update Cycle button
      cycleButton.disabled = !state.canCycle;
      if (state.mode === "blitz") {
        cycleText.textContent = "↻ Cycle";
        cycleCount.textContent = `${state.score ?? 0} found`;
      } else if (state.remaining !== null && state.remaining <= 1) {
        cycleText.textContent = "Last card!";
        cycleCount.textContent = "1 left";
      } else {
        cycleText.textContent = "↻ Cycle";
        cycleCount.textContent = `${state.remaining} left`;
      }
    }
  }

  // ---------------- Permanent Delegated Tap Handler ----------------

  /** @param {PointerEvent} event */
  function handleCardTap(event) {
    if (!currentState || currentState.screen !== "play") return;
    if (Date.now() < lockoutUntil) return;

    // Dedupe rapid double-fire across touch/pointer
    const now = performance.now();
    if (now - lastTapAt < 90) return;

    /** @type {string | null} */
    let imageId = null;
    /** @type {Element | null} */
    let tappedEl = null;

    const targetElement = event.target instanceof Element ? event.target : null;
    const slot = targetElement ? targetElement.closest(".spot-item") : null;
    if (slot instanceof HTMLElement && phoneCardEl.contains(slot)) {
      imageId = slot.dataset.imageId ?? null;
      tappedEl = slot;
    } else if (currentState.items && currentState.items.length > 0) {
      // Forgiving near-miss snap (1.28x radius) for small or skinny rotated icons
      const rect = phoneCardEl.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const nx = (event.clientX - rect.left) / rect.width;
        const ny = (event.clientY - rect.top) / rect.height;
        /** @type {EnrichedCardLayoutItem | null} */
        let best = null;
        let bestRatio = Infinity;
        for (const item of currentState.items) {
          const ratio = Math.hypot(nx - item.x, ny - item.y) / item.r;
          if (ratio <= 1.28 && ratio < bestRatio) {
            bestRatio = ratio;
            best = item;
          }
        }
        if (best) {
          imageId = best.imageId;
          tappedEl = phoneCardEl.querySelector(`.spot-item[data-image-id="${CSS.escape(imageId)}"]`);
        }
      }
    }

    if (!imageId) return;

    lastTapAt = now;
    event.preventDefault();

    if (tappedEl) {
      const activeTappedElement = tappedEl;
      activeTappedElement.classList.add("tapped");
      setTimeout(() => activeTappedElement.classList.remove("tapped"), 160);
    }

    controller.send({
      type: "guess",
      imageId,
      roundId: currentState.roundId,
    });
  }

  phoneCardEl.addEventListener("pointerdown", handleCardTap);

  function triggerCycle() {
    if (!currentState || currentState.screen !== "play") return;
    if (!currentState.canCycle) return;
    if (Date.now() < lockoutUntil) return;
    controller.vibrate(20);
    controller.send({ type: "cycle" });
  }

  cycleButton.addEventListener("click", triggerCycle);

  // ---------------- Name Entry & Connection ----------------

  controller.onNameChange((name) => {
    if (name) {
      playerName = name;
      audio.unlock();
    }
  });

  changeNameBtn.addEventListener("click", () => {
    controller.promptName();
  });

  controller.onConnectionChange((connected) => {
    if (!connected) {
      clearBlackout();
    }
  });

  controller.onConsoleChange((connected) => {
    if (!connected) {
      clearBlackout();
      clearCardDom();
    }
  });

  controller.onMessage((payload) => {
    if (!payload || typeof payload !== "object") return;

    if (payload.type === "catalog" && Array.isArray(payload.images)) {
      preloadCatalog(payload.images);
      return;
    }

    if (payload.type === "found_flash") {
      showPhoneFoundBanner(
        payload.playerId,
        payload.playerName,
        payload.playerColor,
        payload.imageId,
        payload.imageSrc
      );
      return;
    }

    if (payload.type === "state") {
      applyState(payload);
    }
  });
