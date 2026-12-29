import { openBugReportModal } from "./bug_reporter.js";

const desktop = window.centerConsoleDesktop;

const menuToggleButton = document.getElementById("menu-toggle-button");
const menuDrawer = document.getElementById("menu-drawer");
const playerCountBadge = document.getElementById("player-count-badge");
const storeExternalButton = document.getElementById("store-external-button");
const settingsButton = document.getElementById("settings-button");
const settingsModalOverlay = document.getElementById("settings-modal-overlay");
const settingsCloseButton = document.getElementById("settings-close-button");
const startFullscreenToggle = document.getElementById("setting-start-fullscreen");
const keepDisplayAwakeToggle = document.getElementById("setting-keep-awake");
const installedStoreGamesList = document.getElementById(
  "installed-store-games-list"
);
const openLibraryFolderButton = document.getElementById(
  "open-library-folder-button"
);
const clearCacheButton = document.getElementById("clear-cache-button");
const lanPortInput = document.getElementById("setting-lan-port");
const saveLanPortButton = document.getElementById("save-lan-port-button");
const developerModeToggle = document.getElementById("developer-mode-toggle");
const autoReloadToggle = document.getElementById("setting-auto-reload");
const openDevToolsButton = document.getElementById("open-devtools-button");
const developerMenuSection = document.getElementById("developer-menu-section");
const sideloadButton = document.getElementById("sideload-button");
const bugButton = document.getElementById("bug-button");
const tipJarButton = document.getElementById("tip-jar-button");
const authButton = document.getElementById("auth-button");
const modeLanButton = document.getElementById("mode-lan");
const modeProButton = document.getElementById("mode-pro");
const joinHeading = document.getElementById("join-heading");
const qrContainer = document.getElementById("qr-container");
const roomCodeBadge = document.getElementById("room-code-badge");
const joinUrlElement = document.getElementById("join-url");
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

function renderJoinPanel() {
  if (!state) return;
  const isPro = state.connectionMode === "pro";
  modeLanButton.classList.toggle("active", !isPro);
  modeProButton.classList.toggle("active", isPro);

  if (isPro) {
    joinHeading.textContent = "Pro Remote Room";
    const proState = state.proState;
    qrContainer.innerHTML = proState?.qrCodeSvg ?? "<span>Connecting…</span>";
    if (proState?.roomCode) {
      roomCodeBadge.style.display = "inline-block";
      roomCodeBadge.textContent = proState.roomCode;
    } else {
      roomCodeBadge.style.display = "none";
    }
    joinUrlElement.textContent =
      proState?.joinUrl ?? proState?.error ?? "Connecting to Pro relay…";
  } else {
    joinHeading.textContent = "Scan to Join (LAN)";
    qrContainer.innerHTML = state.lanQrCodeSvg ?? "";
    roomCodeBadge.style.display = "none";
    joinUrlElement.textContent = state.lanJoinUrl ?? "";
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
  developerModeToggle.checked = Boolean(settings.developerMode);
  autoReloadToggle.checked = Boolean(settings.autoReloadSideloadedGames);
  developerMenuSection.style.display = settings.developerMode ? "" : "none";
}

function renderInstalledStoreGames(installedGames) {
  const games = Array.isArray(installedGames) ? installedGames : [];
  installedStoreGamesList.innerHTML = "";

  if (games.length === 0) {
    installedStoreGamesList.innerHTML = `<div class="settings-toggle-description">No Store games downloaded yet. All 12 Beta games are pre-installed.</div>`;
    return;
  }

  for (const game of games) {
    const row = document.createElement("div");
    row.className = "settings-installed-item";
    row.innerHTML = `
      <span>${escapeHtml(game.name)} <span style="color:#57534e;font-weight:700;">v${escapeHtml(game.version || "0.1.0")}</span></span>
      <button type="button" class="settings-small-button danger">Uninstall</button>
    `;
    const uninstallButton = row.querySelector("button");
    uninstallButton?.addEventListener("click", async () => {
      const result = await desktop.uninstallGame(game.id);
      if (result.ok && state) {
        state.games = result.games;
        state.installedStoreGames = result.installedStoreGames ?? [];
        renderLibrary();
        renderInstalledStoreGames(state.installedStoreGames);
        showToast(`Uninstalled ${game.name}.`);
      } else {
        showToast(`Could not uninstall ${game.name}.`);
      }
    });
    installedStoreGamesList.appendChild(row);
  }
}

async function refreshSettingsModal() {
  const data = await desktop.getSettings();
  if (state && data?.settings) {
    state.settings = data.settings;
    state.installedStoreGames = data.installedStoreGames ?? [];
  }
  applySettingsToUi(data?.settings ?? state?.settings);
  renderInstalledStoreGames(
    data?.installedStoreGames ?? state?.installedStoreGames ?? []
  );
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
    const overflowCount =
      typeof game.maximumPlayers === "number" &&
      playerCount > game.maximumPlayers
        ? playerCount - game.maximumPlayers
        : 0;

    const card = document.createElement("button");
    card.type = "button";
    card.className = "game-card";
    card.style.setProperty("--accent", accent);
    card.innerHTML = `
      <div class="cartridge-cap">
        <div class="cartridge-ridges"><span></span><span></span></div>
        <span class="players-tag">${game.minimumPlayers}–${game.maximumPlayers} players</span>
      </div>
      <div class="cartridge-body">
        <div class="game-title">${escapeHtml(game.name)}</div>
        <div class="game-tagline">${escapeHtml(tagline)}</div>
        <div class="game-footer">
          ${hasLatencyWarning ? `<span class="latency-warn-tag">High latency (${highestLatency}ms)</span>` : ""}
          ${overflowCount > 0 ? `<span class="overflow-tag">Max ${game.maximumPlayers} (${overflowCount} wait)</span>` : ""}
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
  const isPro = state.connectionMode === "pro";
  const joinUrl = isPro ? state.proState?.joinUrl : state.lanJoinUrl;
  const svgMarkup = isPro ? state.proState?.qrCodeSvg : state.lanQrCodeSvg;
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
  gameSandboxFrame.contentWindow.postMessage(
    {
      __ccBridge: true,
      channel: "context",
      gameId: activeGameMeta?.id ?? null,
      gameName: activeGameMeta?.name ?? null,
      gameVersion: activeGameMeta?.version ?? null,
      joinUrl,
      qrCodeDataUrl,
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

desktop.onProStateChange((proState) => {
  if (state) {
    state.proState = proState;
    renderJoinPanel();
    postContextToGameFrame();
  }
});

desktop.onAuthChange((auth) => {
  if (!state) return;
  state.auth = auth;
  if (auth) {
    authButton.textContent = `${auth.displayName} (Sign out)`;
    showToast(`Signed in as ${auth.displayName}!`);
  } else {
    authButton.textContent = "Sign in with Google";
  }
});

desktop.onLibraryChange((update) => {
  if (!state || !update) return;
  if (update.ok && Array.isArray(update.games)) {
    state.games = update.games;
    if (Array.isArray(update.installedStoreGames)) {
      state.installedStoreGames = update.installedStoreGames;
      renderInstalledStoreGames(state.installedStoreGames);
    }
    renderLibrary();
    showToast(`Installed ${update.gameId}!`);
  } else if (update.error) {
    showToast(update.error);
  }
});

desktop.onActiveGameReloaded((payload) => {
  if (
    !gameStage.classList.contains("active") ||
    !payload?.sandboxedConsoleHtml
  ) {
    return;
  }
  activeGameMeta = {
    id: payload.activeGameId,
    name: payload.gameName,
    version: payload.gameVersion,
    qrCodeDataUrl: payload.qrCodeDataUrl ?? null,
  };
  gameSandboxFrame.srcdoc = payload.sandboxedConsoleHtml;
  showToast(`Reloaded ${payload.gameName || "sideloaded game"}!`);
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
    mode: state?.connectionMode ?? "lan",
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

storeExternalButton.addEventListener("click", () => {
  const baseUrl = (state?.webAppBaseUrl || "https://centerconsole.games").replace(
    /\/+$/,
    ""
  );
  void desktop.openExternalUrl(`${baseUrl}/#store`);
});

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

openLibraryFolderButton.addEventListener("click", () => {
  void desktop.openLibraryFolder();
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

developerModeToggle.addEventListener("change", () => {
  void saveSettingsPatch({ developerMode: developerModeToggle.checked });
});

autoReloadToggle.addEventListener("change", () => {
  void saveSettingsPatch({
    autoReloadSideloadedGames: autoReloadToggle.checked,
  });
});

openDevToolsButton.addEventListener("click", () => {
  void desktop.openDevTools();
});

sideloadButton.addEventListener("click", async () => {
  setMenuOpen(false);
  const result = await desktop.sideloadGameDirectory();
  if (result.ok) {
    state.games = result.games;
    renderLibrary();
    showToast("Sideloaded game folder!");
  }
});

bugButton.addEventListener("click", () => {
  setMenuOpen(false);
  openDesktopBugDialog("console");
});

tipJarButton?.addEventListener("click", () => {
  setMenuOpen(false);
  const tipUrl =
    state?.tipJarUrl || "https://buy.stripe.com/centerconsole-pizza";
  void desktop.openExternalUrl(tipUrl);
});

authButton.addEventListener("click", async () => {
  setMenuOpen(false);
  if (state?.auth) {
    await desktop.signOut();
    state.auth = null;
    authButton.textContent = "Sign in with Google";
    showToast("Signed out.");
  } else {
    await desktop.startGoogleSignIn();
    showToast("Finish signing in with Google in your browser.");
  }
});

modeLanButton.addEventListener("click", async () => {
  const result = await desktop.setConnectionMode("lan");
  if (result.ok) {
    state.connectionMode = "lan";
    renderJoinPanel();
    postContextToGameFrame();
  }
});

modeProButton.addEventListener("click", async () => {
  const result = await desktop.setConnectionMode("pro");
  if (!result.ok) {
    showToast(result.error);
    return;
  }
  state.connectionMode = "pro";
  renderJoinPanel();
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
applySettingsToUi(state.settings);
renderInstalledStoreGames(state.installedStoreGames);
for (const player of state.players ?? []) {
  playersById.set(player.playerId, player.name);
}
if (state.auth) {
  authButton.textContent = `${state.auth.displayName} (Sign out)`;
}
renderJoinPanel();
renderRoster();
renderLibrary();
