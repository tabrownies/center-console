import { openBugReportModal } from "./bug_reporter.js";

const desktop = window.centerConsoleDesktop;

const menuToggleButton = document.getElementById("menu-toggle-button");
const menuDrawer = document.getElementById("menu-drawer");
const playerCountBadge = document.getElementById("player-count-badge");
const settingsButton = document.getElementById("settings-button");
const settingsModalOverlay = document.getElementById("settings-modal-overlay");
const settingsCloseButton = document.getElementById("settings-close-button");
const startFullscreenToggle = document.getElementById("setting-start-fullscreen");
const keepDisplayAwakeToggle = document.getElementById("setting-keep-awake");
const clearCacheButton = document.getElementById("clear-cache-button");
const lanPortInput = document.getElementById("setting-lan-port");
const saveLanPortButton = document.getElementById("save-lan-port-button");
const bugButton = document.getElementById("bug-button");
const tipJarButton = document.getElementById("tip-jar-button");
const modeLanButton = document.getElementById("mode-lan-button");
const modeProButton = document.getElementById("mode-pro-button");
const proAccountSummary = document.getElementById("pro-account-summary");
const proSignInButton = document.getElementById("pro-signin-button");
const proUpgradeButton = document.getElementById("pro-upgrade-button");
const proSignOutButton = document.getElementById("pro-signout-button");
const proRoomCodeBox = document.getElementById("pro-room-code-box");
const proRoomCodeValue = document.getElementById("pro-room-code-value");
const proStatusNote = document.getElementById("pro-status-note");
const joinHeading = document.getElementById("join-heading");
const qrContainer = document.getElementById("qr-container");
const joinUrlElement = document.getElementById("join-url");
const portFallbackNoticeElement = document.getElementById("port-fallback-notice");
const rosterElement = document.getElementById("roster");
const pingButton = document.getElementById("ping-button");
const sectionTitle = document.getElementById("section-title");
const gamesCountElement = document.getElementById("games-count");
const gamesGrid = document.getElementById("games-grid");
const gameStage = document.getElementById("game-stage");
const gameSandboxFrame = document.getElementById("game-sandbox-frame");
const gameLoadingSplash = document.getElementById("game-loading-splash");
const splashCard = document.getElementById("splash-card");
const splashGameTitle = document.getElementById("splash-game-title");
const splashGameTagline = document.getElementById("splash-game-tagline");
const splashCancelButton = document.getElementById("splash-cancel-button");
const statusToast = document.getElementById("status-toast");

const MINIMUM_SPLASH_DURATION_MILLISECONDS = 1_500;
const SPLASH_FALLBACK_TIMEOUT_MILLISECONDS = 3_500;
const STAGE_EXIT_TRANSITION_MILLISECONDS = 280;

let state = null;
let activeGameMeta = null;
let mainControllerPlayerId = null;
let splashShownAtMilliseconds = 0;
let splashRevealTimer = null;
let splashFallbackTimer = null;
let stageHideTimer = null;
const playersById = new Map();
const latencyByPlayerId = new Map();

function showToast(message) {
  statusToast.textContent = message;
  statusToast.style.display = "block";
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    statusToast.style.display = "none";
  }, 3200);
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function getHighestMeasuredLatency() {
  let highest = null;
  for (const playerId of playersById.keys()) {
    const value = latencyByPlayerId.get(playerId);
    if (typeof value === "number" && (highest === null || value > highest)) {
      highest = value;
    }
  }
  return highest;
}

function renderProAccountControls() {
  const mode = state?.sessionMode === "pro" ? "pro" : "lan";
  modeLanButton.classList.toggle("active", mode === "lan");
  modeProButton.classList.toggle("active", mode === "pro");

  const auth = state?.auth;
  if (!auth?.signedIn || !auth.user) {
    proAccountSummary.textContent = "Sign in to host remote Pro rooms.";
    proSignInButton.hidden = false;
    proUpgradeButton.hidden = true;
    proSignOutButton.hidden = true;
    return;
  }

  const label = auth.user.displayName || auth.user.email || "Signed in";
  const badge = auth.user.proActive
    ? auth.user.proOverride
      ? "Pro · Beta"
      : "Pro Active"
    : "Free";
  proAccountSummary.textContent = `${label} (${badge})`;
  proSignInButton.hidden = true;
  proUpgradeButton.hidden = Boolean(auth.user.proActive);
  proSignOutButton.hidden = Boolean(auth.isDevToken);
}

function renderJoinPanel() {
  if (!state) return;
  renderProAccountControls();

  if (state.sessionMode === "pro") {
    const proRoom = state.proRoom;
    if (portFallbackNoticeElement) {
      portFallbackNoticeElement.hidden = true;
    }
    joinHeading.textContent = "Join Pro Room";
    if (proRoom?.roomCode) {
      proRoomCodeBox.hidden = false;
      proRoomCodeValue.textContent = proRoom.roomCode;
      qrContainer.innerHTML = proRoom.qrCodeSvg ?? "";
      joinUrlElement.textContent = "centerconsole.games/play";
    } else {
      proRoomCodeBox.hidden = true;
      const statusHeadline = proRoom?.reconnecting
        ? "Reconnecting…"
        : "Starting Pro Room…";
      const statusDetail = proRoom?.reconnecting
        ? "Restoring your room code"
        : "Connecting to cloud relay";
      qrContainer.innerHTML = `
        <div class="pro-connecting-state" role="status" aria-live="polite">
          <div class="pro-spinner" aria-hidden="true"></div>
          <div class="pro-connecting-title">${statusHeadline}</div>
          <div class="pro-connecting-detail">${statusDetail}</div>
        </div>
      `;
      joinUrlElement.textContent = "centerconsole.games/play";
    }

    if (proRoom?.error) {
      proStatusNote.textContent = proRoom.error;
      proStatusNote.hidden = false;
    } else {
      proStatusNote.hidden = true;
      proStatusNote.textContent = "";
    }
    return;
  }

  proRoomCodeBox.hidden = true;
  proStatusNote.hidden = true;
  proStatusNote.textContent = "";
  joinHeading.textContent = "Scan to Join (LAN)";
  qrContainer.innerHTML = state.lanQrCodeSvg ?? "";
  joinUrlElement.textContent = state.lanJoinUrl ?? "";
  if (state.portFallbackNotice && portFallbackNoticeElement) {
    const { requestedPort, activePort } = state.portFallbackNotice;
    portFallbackNoticeElement.textContent = `Port ${requestedPort} wasn't available — using port ${activePort} instead.`;
    portFallbackNoticeElement.hidden = false;
  } else if (portFallbackNoticeElement) {
    portFallbackNoticeElement.textContent = "";
    portFallbackNoticeElement.hidden = true;
  }
}

function setMenuOpen(open) {
  menuDrawer.classList.toggle("open", open);
  menuToggleButton.classList.toggle("open", open);
  menuToggleButton.setAttribute("aria-expanded", String(open));
}

menuToggleButton.addEventListener("click", (event) => {
  event.stopPropagation();
  setMenuOpen(!menuDrawer.classList.contains("open"));
});

document.addEventListener("click", (event) => {
  if (
    menuDrawer.classList.contains("open") &&
    !menuDrawer.contains(event.target) &&
    event.target !== menuToggleButton
  ) {
    setMenuOpen(false);
  }
});

document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    if (settingsModalOverlay.classList.contains("open")) {
      setSettingsModalOpen(false);
    }
    if (menuDrawer.classList.contains("open")) {
      setMenuOpen(false);
    }
  }
});

function setSettingsModalOpen(open) {
  settingsModalOverlay.classList.toggle("open", open);
  if (open) {
    void refreshSettingsModal();
  }
}

function applySettingsToUi(settings) {
  if (!settings) return;
  startFullscreenToggle.checked = Boolean(settings.startInFullscreen);
  keepDisplayAwakeToggle.checked = Boolean(settings.keepDisplayAwake);
  lanPortInput.value = String(settings.lanPort ?? 3000);
}

async function refreshSettingsModal() {
  const data = await desktop.getSettings();
  if (state && data?.settings) {
    state.settings = data.settings;
  }
  applySettingsToUi(data?.settings ?? state?.settings);
}

function clearDisplayedRoster() {
  playersById.clear();
  latencyByPlayerId.clear();
  mainControllerPlayerId = null;
  renderRoster();
}

function renderRoster() {
  const entries = Array.from(playersById.entries()).filter(([, name]) =>
    Boolean(name)
  );
  playerCountBadge.textContent = `${entries.length} player${entries.length === 1 ? "" : "s"} joined`;
  pingButton.disabled = entries.length === 0;
  if (entries.length === 0) {
    rosterElement.innerHTML = `<span style="color:#78716c;font-weight:700;font-size:0.86rem;">Waiting for phones…</span>`;
  } else {
    rosterElement.innerHTML = entries
      .map(([playerId, name]) => {
        const rtt = latencyByPlayerId.get(playerId);
        let chip = "";
        if (rtt === null) {
          chip = `<span class="latency-chip bad">timeout</span>`;
        } else if (typeof rtt === "number") {
          const level = rtt > 150 ? "bad" : rtt > 75 ? "warn" : "";
          chip = `<span class="latency-chip ${level}">${rtt}ms</span>`;
        }
        return `<span class="pill">${escapeHtml(name)}${chip}</span>`;
      })
      .join("");
  }
  renderLibrary();
}

function renderLibrary() {
  if (!state) return;
  sectionTitle.textContent = "Choose a Game";
  const games = state.games ?? [];
  const playerCount = Array.from(playersById.values()).filter(Boolean).length;
  const highestLatency = getHighestMeasuredLatency();
  gamesCountElement.textContent = `${games.length} installed`;
  gamesGrid.innerHTML = "";

  for (const game of games) {
    const accent = game.launcher?.accent || "#38bdf8";
    const tagline = game.launcher?.tagline || "Party game on Center Console.";
    const ready = playerCount >= game.minimumPlayers;
    const hasLatencyWarning =
      typeof game.maximumLatencyMilliseconds === "number" &&
      highestLatency !== null &&
      highestLatency > game.maximumLatencyMilliseconds;
    const hasProEntitlement = Boolean(
      state?.auth?.signedIn && state?.auth?.user?.proActive
    );
    const effectiveMaximumPlayers =
      hasProEntitlement && typeof game.proMaximumPlayers === "number"
        ? game.proMaximumPlayers
        : game.maximumPlayers;
    const overflowCount =
      typeof effectiveMaximumPlayers === "number" &&
      playerCount > effectiveMaximumPlayers
        ? playerCount - effectiveMaximumPlayers
        : 0;

    const card = document.createElement("button");
    card.type = "button";
    card.className = "game-card";
    card.style.setProperty("--accent", accent);
    card.innerHTML = `
      <div class="cartridge-cap">
        <div class="cartridge-ridges"><span></span><span></span></div>
        <span class="players-tag">${game.minimumPlayers}–${effectiveMaximumPlayers} players</span>
      </div>
      <div class="cartridge-body">
        <div class="game-title">${escapeHtml(game.name)}</div>
        <div class="game-tagline">${escapeHtml(tagline)}</div>
        <div class="game-footer">
          ${hasLatencyWarning ? `<span class="latency-warn-tag">High latency (${highestLatency}ms)</span>` : ""}
          ${overflowCount > 0 ? `<span class="overflow-tag">Max ${effectiveMaximumPlayers} (${overflowCount} wait)</span>` : ""}
          <span class="${ready ? "ready-tag" : "need-tag"}">${ready ? "Play →" : `Needs ${game.minimumPlayers}+`}</span>
        </div>
      </div>
    `;
    card.addEventListener("click", () => launchGame(game.id));
    gamesGrid.appendChild(card);
  }
}

function clearSplashTimers() {
  if (splashRevealTimer !== null) {
    clearTimeout(splashRevealTimer);
    splashRevealTimer = null;
  }
  if (splashFallbackTimer !== null) {
    clearTimeout(splashFallbackTimer);
    splashFallbackTimer = null;
  }
  if (stageHideTimer !== null) {
    clearTimeout(stageHideTimer);
    stageHideTimer = null;
  }
}

function revealLoadedGame() {
  if (splashFallbackTimer !== null) {
    clearTimeout(splashFallbackTimer);
    splashFallbackTimer = null;
  }
  if (splashRevealTimer !== null) {
    return;
  }
  const elapsedMilliseconds = performance.now() - splashShownAtMilliseconds;
  const remainingMilliseconds = Math.max(
    0,
    MINIMUM_SPLASH_DURATION_MILLISECONDS - elapsedMilliseconds
  );

  splashRevealTimer = setTimeout(() => {
    splashRevealTimer = null;
    if (!gameStage.classList.contains("active")) return;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        gameSandboxFrame.classList.add("ready");
        gameLoadingSplash.classList.add("hidden");
      });
    });
  }, remainingMilliseconds);
}

function buildActiveJoinContext() {
  if (!state) {
    return {
      joinUrl: undefined,
      qrCodeDataUrl: activeGameMeta?.qrCodeDataUrl ?? undefined,
    };
  }
  const isPro = state.sessionMode === "pro";
  const joinUrl = isPro ? state.proRoom?.joinUrl : state.lanJoinUrl;
  const svgMarkup = isPro ? state.proRoom?.qrCodeSvg : state.lanQrCodeSvg;
  const qrCodeDataUrl = svgMarkup
    ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`
    : (activeGameMeta?.qrCodeDataUrl ?? undefined);
  return { joinUrl, qrCodeDataUrl };
}

function postContextToGameFrame() {
  if (
    !gameStage.classList.contains("active") ||
    !gameSandboxFrame.contentWindow
  ) {
    return;
  }
  const { joinUrl, qrCodeDataUrl } = buildActiveJoinContext();
  const hasProEntitlement = Boolean(
    state?.auth?.signedIn && state?.auth?.user?.proActive
  );
  gameSandboxFrame.contentWindow.postMessage(
    {
      __ccBridge: true,
      channel: "context",
      gameId: activeGameMeta?.id ?? null,
      gameName: activeGameMeta?.name ?? null,
      gameVersion: activeGameMeta?.version ?? null,
      joinUrl,
      qrCodeDataUrl,
      isProMode: hasProEntitlement,
    },
    "*"
  );
}

async function launchGame(gameId) {
  clearSplashTimers();

  const clickedGame = (state?.games ?? []).find((entry) => entry.id === gameId);
  splashCard.style.setProperty(
    "--splash-accent",
    clickedGame?.launcher?.accent || "#38bdf8"
  );
  splashGameTitle.textContent = clickedGame?.name || "Loading Game…";
  splashGameTagline.textContent =
    clickedGame?.launcher?.tagline || "Getting everything ready…";
  gameSandboxFrame.classList.remove("ready");
  gameLoadingSplash.classList.remove("hidden");
  gameSandboxFrame.srcdoc = "";
  splashShownAtMilliseconds = performance.now();
  gameStage.classList.add("active");

  const result = await desktop.selectGame(gameId);
  if (!result.ok || !result.sandboxedConsoleHtml) {
    gameStage.classList.remove("active");
    showToast(result.error || "Failed to launch game");
    return;
  }
  activeGameMeta = {
    id: result.activeGameId,
    name: result.gameName,
    version: result.gameVersion,
    qrCodeDataUrl: result.qrCodeDataUrl ?? null,
  };
  if (result.mainControllerPlayerId !== undefined) {
    mainControllerPlayerId = result.mainControllerPlayerId ?? null;
  }
  splashCard.style.setProperty(
    "--splash-accent",
    result.gameAccent || clickedGame?.launcher?.accent || "#38bdf8"
  );
  splashGameTitle.textContent = result.gameName || clickedGame?.name || "Loading…";
  if (result.gameTagline) {
    splashGameTagline.textContent = result.gameTagline;
  }
  gameSandboxFrame.srcdoc = result.sandboxedConsoleHtml;

  // Fallback in case a third-party game doesn't post an SDK ready event
  splashFallbackTimer = setTimeout(() => {
    splashFallbackTimer = null;
    revealLoadedGame();
  }, SPLASH_FALLBACK_TIMEOUT_MILLISECONDS);
}

async function returnToLobby() {
  if (!gameStage.classList.contains("active")) return;
  clearSplashTimers();
  gameStage.classList.remove("active");
  activeGameMeta = null;
  await desktop.selectGame(null);

  stageHideTimer = setTimeout(() => {
    stageHideTimer = null;
    if (gameStage.classList.contains("active")) return;
    gameSandboxFrame.classList.remove("ready");
    gameLoadingSplash.classList.remove("hidden");
    gameSandboxFrame.srcdoc = "";
  }, STAGE_EXIT_TRANSITION_MILLISECONDS);
}

splashCancelButton.addEventListener("click", () => {
  void returnToLobby();
});

// Forward postMessage traffic between the sandboxed game iframe and the Electron host
window.addEventListener("message", async (event) => {
  if (event.source !== gameSandboxFrame.contentWindow) return;
  const data = event.data;
  if (!data || data.__ccBridge !== true) return;

  if (data.channel === "console") {
    desktop.sendConsoleBridgeMessage(data.message);
  } else if (data.channel === "storage_request") {
    const response = await desktop.gameStorageRequest({
      gameId: activeGameMeta?.id ?? "default",
      operation: data.operation,
      key: data.key,
      value: data.value,
    });
    gameSandboxFrame.contentWindow?.postMessage(
      {
        __ccBridge: true,
        channel: "storage_response",
        requestId: data.requestId,
        ok: Boolean(response?.ok),
        value: response?.value,
        keys: response?.keys,
        error: response?.error,
      },
      "*"
    );
  } else if (data.channel === "action") {
    if (data.action === "return_to_lobby") {
      void returnToLobby();
    } else if (data.action === "open_bug_report") {
      openDesktopBugDialog(data.payload?.role || "console");
    } else if (data.action === "ready") {
      const players = Array.from(playersById.entries()).map(
        ([playerId, name]) => ({ playerId, name })
      );
      postContextToGameFrame();
      gameSandboxFrame.contentWindow?.postMessage(
        {
          __ccBridge: true,
          channel: "console",
          message: { kind: "players", players },
        },
        "*"
      );
      gameSandboxFrame.contentWindow?.postMessage(
        {
          __ccBridge: true,
          channel: "console",
          message: { kind: "main_controller", playerId: mainControllerPlayerId },
        },
        "*"
      );
      revealLoadedGame();
    }
  }
});

desktop.onHostBridgeMessage((message) => {
  if (message.kind === "return_to_launcher") {
    void returnToLobby();
    return;
  }
  if (message.kind === "players") {
    playersById.clear();
    for (const entry of message.players ?? []) {
      playersById.set(entry.playerId, entry.name);
    }
    renderRoster();
  } else if (message.kind === "player_join") {
    playersById.set(message.playerId, message.name);
    renderRoster();
  } else if (message.kind === "player_name") {
    playersById.set(message.playerId, message.name);
    renderRoster();
  } else if (message.kind === "player_leave") {
    playersById.delete(message.playerId);
    latencyByPlayerId.delete(message.playerId);
    renderRoster();
  } else if (message.kind === "main_controller") {
    mainControllerPlayerId = message.playerId ?? null;
  } else if (message.kind === "latency_results") {
    for (const entry of message.results ?? []) {
      latencyByPlayerId.set(entry.playerId, entry.roundTripMilliseconds);
    }
    renderRoster();
  }

  if (gameStage.classList.contains("active") && gameSandboxFrame.contentWindow) {
    gameSandboxFrame.contentWindow.postMessage(
      { __ccBridge: true, channel: "console", message },
      "*"
    );
  }
});

desktop.onReturnToLobby(() => {
  if (gameStage.classList.contains("active")) {
    void returnToLobby();
  }
});

desktop.onSelectGameRequested((gameId) => {
  if (!gameStage.classList.contains("active") && gameId) {
    void launchGame(gameId);
  }
});

function openDesktopBugDialog(defaultRole = "console") {
  openBugReportModal({
    defaultRole,
    defaultTargetType: activeGameMeta ? "game" : "platform",
    defaultGameId: activeGameMeta?.id ?? state?.games?.[0]?.id ?? null,
    defaultGameName: activeGameMeta?.name ?? null,
    availableGames: (state?.games ?? []).map((game) => ({
      id: game.id,
      name: game.name,
      version: game.version,
    })),
    appVersion: state?.appVersion,
    mode: state?.sessionMode === "pro" ? "pro" : "lan",
    onSubmit: async (payload) => {
      const result = await desktop.submitBugReport(payload);
      showToast(
        result.status === "sent"
          ? "Bug report submitted — thank you!"
          : "Offline: bug report queued and will send when back online."
      );
    },
  });
}

settingsButton.addEventListener("click", () => {
  setMenuOpen(false);
  setSettingsModalOpen(true);
});

settingsCloseButton.addEventListener("click", () => {
  setSettingsModalOpen(false);
});

settingsModalOverlay.addEventListener("click", (event) => {
  if (event.target === settingsModalOverlay) {
    setSettingsModalOpen(false);
  }
});

async function saveSettingsPatch(partialSettings) {
  const result = await desktop.updateSettings(partialSettings);
  if (result?.ok && result.settings) {
    if (state) {
      state.settings = result.settings;
    }
    applySettingsToUi(result.settings);
  } else if (result?.error) {
    showToast(result.error);
    applySettingsToUi(state?.settings);
  }
  return result;
}

startFullscreenToggle.addEventListener("change", () => {
  void saveSettingsPatch({ startInFullscreen: startFullscreenToggle.checked });
});

keepDisplayAwakeToggle.addEventListener("change", () => {
  void saveSettingsPatch({ keepDisplayAwake: keepDisplayAwakeToggle.checked });
});

clearCacheButton.addEventListener("click", async () => {
  await desktop.clearCache();
  showToast("Cache and offline bug queue cleared.");
});

saveLanPortButton.addEventListener("click", async () => {
  const portValue = Number(lanPortInput.value);
  const result = await saveSettingsPatch({ lanPort: portValue });
  if (result?.ok) {
    showToast("LAN port saved — restart app to apply.");
  }
});

bugButton.addEventListener("click", () => {
  setMenuOpen(false);
  openDesktopBugDialog("console");
});

tipJarButton.addEventListener("click", () => {
  setMenuOpen(false);
  void desktop.openTipJar();
});

let switchingSessionMode = false;

modeLanButton.addEventListener("click", async () => {
  if (switchingSessionMode) return;
  switchingSessionMode = true;
  modeLanButton.disabled = true;
  modeProButton.disabled = true;
  try {
    setMenuOpen(false);
    const result = await desktop.setSessionMode("lan");
    if (state && result) {
      const modeChanged = state.sessionMode !== result.sessionMode;
      state.sessionMode = result.sessionMode;
      state.auth = result.auth;
      state.proRoom = result.proRoom;
      if (modeChanged) {
        clearDisplayedRoster();
      }
      renderJoinPanel();
      postContextToGameFrame();
      if (!result.busy) {
        showToast("Switched to Local Wi-Fi (Free) mode.");
      }
    }
  } finally {
    switchingSessionMode = false;
    modeLanButton.disabled = false;
    modeProButton.disabled = false;
  }
});

modeProButton.addEventListener("click", async () => {
  if (switchingSessionMode) return;
  switchingSessionMode = true;
  modeLanButton.disabled = true;
  modeProButton.disabled = true;
  modeProButton.textContent = "Connecting…";
  try {
    const result = await desktop.setSessionMode("pro");
    if (state && result) {
      const modeChanged = state.sessionMode !== result.sessionMode;
      state.sessionMode = result.sessionMode;
      state.auth = result.auth;
      state.proRoom = result.proRoom;
      if (modeChanged) {
        clearDisplayedRoster();
      }
      renderJoinPanel();
      postContextToGameFrame();
    }
    if (!result?.ok) {
      showToast(result?.error || "Could not start Pro Mode.");
    } else if (!result.busy) {
      setMenuOpen(false);
      showToast("Connecting to Pro Mode relay…");
    }
  } finally {
    switchingSessionMode = false;
    modeLanButton.disabled = false;
    modeProButton.disabled = false;
    modeProButton.textContent = "Remote (Pro)";
  }
});

proSignInButton.addEventListener("click", async () => {
  setMenuOpen(false);
  showToast("Opening Google Sign-In in your browser…");
  const result = await desktop.signInWithGoogle();
  if (state && result?.state) {
    state.auth = result.state;
    renderJoinPanel();
  }
  if (result?.ok) {
    showToast("Signed in with Google!");
  } else if (result?.error) {
    showToast(result.error);
  }
});

proUpgradeButton.addEventListener("click", () => {
  setMenuOpen(false);
  void desktop.openProPage();
});

proSignOutButton.addEventListener("click", async () => {
  setMenuOpen(false);
  const result = await desktop.signOutPro();
  if (state && result) {
    const modeChanged = state.sessionMode !== result.sessionMode;
    state.sessionMode = result.sessionMode;
    state.auth = result.auth;
    state.proRoom = result.proRoom;
    if (modeChanged) {
      clearDisplayedRoster();
    }
    renderJoinPanel();
    renderGames();
    postContextToGameFrame();
    showToast("Signed out.");
  }
});

desktop.onProStateChanged((payload) => {
  if (!state || !payload) return;
  const nextSessionMode = payload.sessionMode ?? state.sessionMode;
  const modeChanged = nextSessionMode !== state.sessionMode;
  state.sessionMode = nextSessionMode;
  state.auth = payload.auth ?? state.auth;
  state.proRoom = payload.proRoom ?? state.proRoom;
  if (modeChanged) {
    clearDisplayedRoster();
  }
  renderJoinPanel();
  renderGames();
  postContextToGameFrame();
});

pingButton.addEventListener("click", async () => {
  pingButton.disabled = true;
  pingButton.textContent = "Pinging…";
  try {
    const response = await desktop.pingControllers();
    for (const entry of response.results ?? []) {
      latencyByPlayerId.set(entry.playerId, entry.roundTripMilliseconds);
    }
  } finally {
    pingButton.textContent = "Ping Controllers";
    renderRoster();
  }
});

desktop.onMenuAction((action) => {
  if (action === "open-settings") {
    settingsButton.click();
  } else if (action === "ping-controllers") {
    if (pingButton.disabled) {
      showToast("No controllers connected to ping.");
    } else {
      pingButton.click();
    }
  }
});

// Initialize
state = await desktop.getBootstrapState();
mainControllerPlayerId = state.mainControllerPlayerId ?? null;
applySettingsToUi(state.settings);
for (const player of state.players ?? []) {
  playersById.set(player.playerId, player.name);
}
renderJoinPanel();
renderRoster();
renderLibrary();
if (state.portFallbackNotice) {
  const { requestedPort, activePort } = state.portFallbackNotice;
  showToast(`Port ${requestedPort} wasn't available — using port ${activePort} instead.`);
}
