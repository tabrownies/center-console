import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
  dialog,
  ipcMain,
  Menu,
  powerSaveBlocker,
  session,
  shell,
  type MenuItemConstructorOptions,
} from "electron";
import QRCode from "qrcode";
import type {
  BugReportPayload,
  ConsoleToHostMessage,
} from "@centerconsole/sdk";
import {
  attachWebSocketTransport,
  createHttpServer,
  createHttpUrl,
  GameCatalog,
  getLocalIPAddress,
  SessionHub,
  type ClientConnection,
} from "@centerconsole/sdk/server";
import { OfflineBugReportQueue } from "./bug_queue.js";
import {
  LibraryManager,
  type StoreGameBundleDownload,
} from "./library_manager.js";
import { ProRelayClient } from "./pro_relay_client.js";

const DEFAULT_LAN_PORT = 3000;
const MINIMUM_LAN_PORT = 1024;
const MAXIMUM_LAN_PORT = 65535;
const AUTO_RELOAD_DEBOUNCE_MILLISECONDS = 250;
const DISCONNECT_GRACE_MILLISECONDS = 8_000;
const DEEP_LINK_PROTOCOL = "centerconsole";
const EXCLUDED_UNPUBLISHED_GAME_IDS = ["match-tap"];
const API_BASE_URL =
  process.env.CENTERCONSOLE_API_URL ?? "https://api.centerconsole.games";
const WEB_APP_BASE_URL =
  process.env.CENTERCONSOLE_WEB_URL ?? "https://centerconsole.games";
// Replace with your live Stripe Payment Link ("Customer chooses what to pay")
const STRIPE_TIP_JAR_URL =
  process.env.CENTERCONSOLE_TIP_URL ??
  "https://buy.stripe.com/centerconsole-pizza";
const RELAY_WEBSOCKET_URL =
  process.env.CENTERCONSOLE_RELAY_URL ?? "wss://relay.centerconsole.games";
const PLAY_WEB_BASE_URL =
  process.env.CENTERCONSOLE_PLAY_URL ?? "https://play.centerconsole.games";
const BUNDLES_CDN_BASE_URL =
  process.env.CENTERCONSOLE_CDN_URL ?? "https://cdn.centerconsole.games/games";

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const desktopRootDirectory = path.resolve(currentDirectory, "..");
const starterGamesDirectory = path.join(desktopRootDirectory, "starter_games");
const applicationIconPath = path.join(
  desktopRootDirectory,
  "assets",
  "icon.png"
);
const rendererIndexFile = path.join(
  desktopRootDirectory,
  "renderer",
  "index.html"
);

interface DesktopAuthSession {
  accessToken: string;
  userId: string;
  email: string;
  displayName: string;
  proActive: boolean;
  ownedGameIds: string[];
}

interface DesktopSettings {
  startInFullscreen: boolean;
  keepDisplayAwake: boolean;
  lanPort: number;
  developerMode: boolean;
  autoReloadSideloadedGames: boolean;
}

const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  startInFullscreen: true,
  keepDisplayAwake: true,
  lanPort: DEFAULT_LAN_PORT,
  developerMode: false,
  autoReloadSideloadedGames: false,
};

let mainWindow: BrowserWindow | null = null;
let connectionMode: "lan" | "pro" = "lan";
let authSession: DesktopAuthSession | null = null;
let desktopSettings: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS };
let powerSaveBlockerId: number | null = null;
let activeGameWatcher: fs.FSWatcher | null = null;
let activeGameReloadTimer: NodeJS.Timeout | null = null;
let pendingDeepLinkUrl: string | null = null;
let isApplicationReady = false;
let activeLibraryManager: LibraryManager | null = null;
let activeCatalog: GameCatalog | null = null;

function normalizeLanPort(value: unknown, fallbackPort: number): number {
  const numericPort = Number(value);
  if (
    Number.isInteger(numericPort) &&
    numericPort >= MINIMUM_LAN_PORT &&
    numericPort <= MAXIMUM_LAN_PORT
  ) {
    return numericPort;
  }
  return fallbackPort;
}

function readDesktopSettings(userDataDirectory: string): DesktopSettings {
  const settingsPath = path.join(userDataDirectory, "settings.json");
  if (!fs.existsSync(settingsPath)) {
    return { ...DEFAULT_DESKTOP_SETTINGS };
  }
  try {
    const parsed = JSON.parse(
      fs.readFileSync(settingsPath, "utf8")
    ) as Partial<DesktopSettings>;
    return {
      startInFullscreen:
        typeof parsed.startInFullscreen === "boolean"
          ? parsed.startInFullscreen
          : DEFAULT_DESKTOP_SETTINGS.startInFullscreen,
      keepDisplayAwake:
        typeof parsed.keepDisplayAwake === "boolean"
          ? parsed.keepDisplayAwake
          : DEFAULT_DESKTOP_SETTINGS.keepDisplayAwake,
      lanPort: normalizeLanPort(
        parsed.lanPort,
        DEFAULT_DESKTOP_SETTINGS.lanPort
      ),
      developerMode:
        typeof parsed.developerMode === "boolean"
          ? parsed.developerMode
          : DEFAULT_DESKTOP_SETTINGS.developerMode,
      autoReloadSideloadedGames:
        typeof parsed.autoReloadSideloadedGames === "boolean"
          ? parsed.autoReloadSideloadedGames
          : DEFAULT_DESKTOP_SETTINGS.autoReloadSideloadedGames,
    };
  } catch {
    return { ...DEFAULT_DESKTOP_SETTINGS };
  }
}

function writeDesktopSettings(
  userDataDirectory: string,
  settings: DesktopSettings
): void {
  const settingsPath = path.join(userDataDirectory, "settings.json");
  fs.mkdirSync(userDataDirectory, { recursive: true });
  fs.writeFileSync(settingsPath, JSON.stringify(settings, null, 2), "utf8");
}

function applyKeepDisplayAwake(enabled: boolean): void {
  if (enabled) {
    if (
      powerSaveBlockerId === null ||
      !powerSaveBlocker.isStarted(powerSaveBlockerId)
    ) {
      powerSaveBlockerId = powerSaveBlocker.start("prevent-display-sleep");
    }
  } else if (powerSaveBlockerId !== null) {
    if (powerSaveBlocker.isStarted(powerSaveBlockerId)) {
      powerSaveBlocker.stop(powerSaveBlockerId);
    }
    powerSaveBlockerId = null;
  }
}

function stopActiveGameWatcher(): void {
  if (activeGameReloadTimer !== null) {
    clearTimeout(activeGameReloadTimer);
    activeGameReloadTimer = null;
  }
  if (activeGameWatcher) {
    try {
      activeGameWatcher.close();
    } catch {
      // ignore close errors
    }
    activeGameWatcher = null;
  }
}

async function installStoreGameById(
  gameId: string,
  libraryManager: LibraryManager,
  catalog: GameCatalog
): Promise<
  | {
      ok: true;
      gameId: string;
      games: ReturnType<GameCatalog["getLauncherGameSummaries"]>;
      installedStoreGames: ReturnType<LibraryManager["getInstalledStoreGames"]>;
    }
  | { ok: false; gameId: string; error: string }
> {
  try {
    const headers: Record<string, string> = {};
    if (authSession?.accessToken) {
      headers.Authorization = `Bearer ${authSession.accessToken}`;
    }
    const response = await fetch(
      `${API_BASE_URL}/store/games/${encodeURIComponent(gameId)}/download`,
      { headers }
    );
    if (!response.ok) {
      return {
        ok: false,
        gameId,
        error: `Download failed (${response.status})`,
      };
    }
    const bundleDownload = (await response.json()) as StoreGameBundleDownload;
    await libraryManager.installBundle(bundleDownload);
    catalog.reload();
    return {
      ok: true,
      gameId,
      games: catalog.getLauncherGameSummaries(),
      installedStoreGames: libraryManager.getInstalledStoreGames(),
    };
  } catch {
    return {
      ok: false,
      gameId,
      error: "Offline — installing games requires an internet connection.",
    };
  }
}

function registerDeepLinkProtocol(): void {
  if (process.defaultApp && process.argv.length >= 2) {
    app.setAsDefaultProtocolClient(DEEP_LINK_PROTOCOL, process.execPath, [
      path.resolve(process.argv[1]),
    ]);
  } else {
    app.setAsDefaultProtocolClient(DEEP_LINK_PROTOCOL);
  }
}

function extractDeepLinkUrlFromArguments(
  commandLineArguments: string[]
): string | null {
  const prefix = `${DEEP_LINK_PROTOCOL}://`;
  return (
    commandLineArguments.find((argument) =>
      argument.toLowerCase().startsWith(prefix)
    ) ?? null
  );
}

async function handleDeepLinkUrl(rawUrl: string): Promise<void> {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(rawUrl);
  } catch {
    return;
  }

  if (parsedUrl.protocol !== `${DEEP_LINK_PROTOCOL}:`) {
    return;
  }

  if (parsedUrl.hostname === "install" || parsedUrl.pathname === "/install") {
    const gameId = parsedUrl.searchParams.get("game")?.trim();
    if (!gameId || !activeLibraryManager || !activeCatalog) {
      return;
    }
    const installResult = await installStoreGameById(
      gameId,
      activeLibraryManager,
      activeCatalog
    );
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("desktop:library-change", installResult);
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
    return;
  }

  if (parsedUrl.hostname !== "auth" && parsedUrl.pathname !== "/auth") {
    return;
  }

  const accessToken = parsedUrl.searchParams.get("token")?.trim();
  if (!accessToken) {
    return;
  }

  try {
    const response = await fetch(`${API_BASE_URL}/auth/me`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!response.ok) {
      return;
    }
    const payload = (await response.json()) as {
      user?: {
        userId?: string;
        email?: string;
        displayName?: string;
        proActive?: boolean;
        ownedGameIds?: string[];
      };
    };
    if (!payload.user?.userId) {
      return;
    }

    const nextSession: DesktopAuthSession = {
      accessToken,
      userId: payload.user.userId,
      email: payload.user.email ?? "",
      displayName: payload.user.displayName ?? payload.user.email ?? "Player",
      proActive: Boolean(payload.user.proActive),
      ownedGameIds: Array.isArray(payload.user.ownedGameIds)
        ? payload.user.ownedGameIds
        : [],
    };
    authSession = nextSession;
    writeAuthSession(app.getPath("userData"), nextSession);

    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("desktop:auth-change", {
        userId: nextSession.userId,
        email: nextSession.email,
        displayName: nextSession.displayName,
        proActive: nextSession.proActive,
        ownedGameIds: nextSession.ownedGameIds,
      });
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  } catch {
    // Ignore transient network errors during OAuth deep-link completion
  }
}

function resolveSdkDirectories(): {
  sdkRootDirectory: string;
  sdkBuildDirectory: string;
  launcherDirectory: string;
} {
  const localWorkspaceSdk = path.resolve(desktopRootDirectory, "../sdk");
  const nodeModulesSdk = path.join(
    desktopRootDirectory,
    "node_modules",
    "@centerconsole",
    "sdk"
  );
  const sdkRootDirectory = fs.existsSync(
    path.join(localWorkspaceSdk, "package.json")
  )
    ? localWorkspaceSdk
    : nodeModulesSdk;

  return {
    sdkRootDirectory,
    sdkBuildDirectory: path.join(sdkRootDirectory, "dist"),
    launcherDirectory: path.join(sdkRootDirectory, "launcher"),
  };
}

function readAuthSession(userDataDirectory: string): DesktopAuthSession | null {
  const sessionPath = path.join(userDataDirectory, "auth_session.json");
  if (!fs.existsSync(sessionPath)) return null;
  try {
    return JSON.parse(fs.readFileSync(sessionPath, "utf8")) as DesktopAuthSession;
  } catch {
    return null;
  }
}

function writeAuthSession(
  userDataDirectory: string,
  session: DesktopAuthSession | null
): void {
  const sessionPath = path.join(userDataDirectory, "auth_session.json");
  if (!session) {
    fs.rmSync(sessionPath, { force: true });
    return;
  }
  fs.writeFileSync(sessionPath, JSON.stringify(session, null, 2), "utf8");
}

function encodeSvgDataUrl(svgMarkup: string): string {
  return `data:image/svg+xml;base64,${Buffer.from(svgMarkup, "utf8").toString("base64")}`;
}

function injectSandboxedCsp(
  html: string,
  baseAssetOrigin: string,
  qrCodeDataUrl: string | null
): string {
  // Enforce strict sandbox CSP: no outbound network, scripts/styles only inline,
  // media/images allowed from local game assets origin.
  const cspMeta = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data: blob: ${baseAssetOrigin}; media-src 'self' data: blob: ${baseAssetOrigin}; font-src 'self' data:; connect-src 'none';" />`;
  const baseTag = `<base href="${baseAssetOrigin}/" />`;
  let output = html;
  if (qrCodeDataUrl) {
    output = output.replace(
      /<html(\s|>)/i,
      (_match, suffix: string) => `<html data-cc-qr-url="${qrCodeDataUrl}"${suffix}`
    );
    output = output.replace(
      /src=["']\/qr\.svg["']/gi,
      () => `src="${qrCodeDataUrl}"`
    );
  }
  if (/<head[^>]*>/i.test(output)) {
    return output.replace(
      /<head([^>]*)>/i,
      (_match, attributes: string) => `<head${attributes}>${cspMeta}${baseTag}`
    );
  }
  return `${cspMeta}${baseTag}${output}`;
}

async function runSilentBackgroundAutoUpdates(
  libraryManager: LibraryManager,
  catalog: GameCatalog
): Promise<void> {
  const installedVersions = libraryManager.getInstalledVersions();
  const installedIds = Object.keys(installedVersions);
  if (installedIds.length === 0) return;

  try {
    const response = await fetch(`${API_BASE_URL}/store/games`);
    if (!response.ok) return;
    const data = (await response.json()) as {
      games?: { id: string; version: string }[];
    };

    for (const remoteGame of data.games ?? []) {
      const localVersion = installedVersions[remoteGame.id];
      if (!localVersion || localVersion === remoteGame.version) continue;

      const headers: Record<string, string> = {};
      if (authSession?.accessToken) {
        headers.Authorization = `Bearer ${authSession.accessToken}`;
      }
      const downloadResponse = await fetch(
        `${API_BASE_URL}/store/games/${encodeURIComponent(remoteGame.id)}/download`,
        { headers }
      );
      if (!downloadResponse.ok) continue;
      const bundleDownload =
        (await downloadResponse.json()) as StoreGameBundleDownload;
      await libraryManager.installBundle(bundleDownload);
      catalog.reload();
    }
  } catch {
    // Offline or unreachable — stay silent, offline play continues uninterrupted.
  }
}

async function bootstrapApplication(): Promise<void> {
  const userDataDirectory = app.getPath("userData");
  authSession = readAuthSession(userDataDirectory);
  desktopSettings = readDesktopSettings(userDataDirectory);
  applyKeepDisplayAwake(desktopSettings.keepDisplayAwake);

  const libraryManager = new LibraryManager(userDataDirectory);
  const bugQueue = new OfflineBugReportQueue(userDataDirectory, API_BASE_URL);
  const { sdkRootDirectory, sdkBuildDirectory, launcherDirectory } =
    resolveSdkDirectories();

  const getCatalogRoots = () => [
    starterGamesDirectory,
    libraryManager.libraryDirectory,
    ...libraryManager.getSideloadedDirectories(),
  ];

  const catalog = new GameCatalog(getCatalogRoots(), {
    excludedGameIds: EXCLUDED_UNPUBLISHED_GAME_IDS,
  });
  activeLibraryManager = libraryManager;
  activeCatalog = catalog;

  const lanPort = process.env.PORT
    ? normalizeLanPort(process.env.PORT, desktopSettings.lanPort)
    : desktopSettings.lanPort;
  const lanJoinUrl = createHttpUrl(getLocalIPAddress(), lanPort);
  const lanQrCodeSvg = await QRCode.toString(lanJoinUrl, {
    type: "svg",
    margin: 1,
  });

  const hub = new SessionHub({
    disconnectGraceMilliseconds: DISCONNECT_GRACE_MILLISECONDS,
    isLauncherLobbyActive: () => catalog.isLauncherLobbyActive(),
    getCurrentGameContext: () => catalog.activeGameId,
    getCurrentGameMaximumPlayers: () =>
      catalog.getActiveGame()?.metadata.maximumPlayers ?? null,
    getLauncherGames: () => catalog.getLauncherGameSummaries(),
    onMainControllerReturnToLauncher: () => {
      catalog.selectGame(null);
      hub.reloadAllPlayers(null);
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("desktop:return-to-lobby");
      }
    },
    onSelectGame: (gameId) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("desktop:select-game-requested", gameId);
      }
    },
  });

  const httpServer = createHttpServer({
    catalog,
    hub,
    joinUrl: lanJoinUrl,
    qrCodeSvg: lanQrCodeSvg,
    sdkRootDirectory,
    sdkBuildDirectory,
    launcherDirectory,
    onBugReport: async (report: BugReportPayload) => {
      await bugQueue.submit(report);
    },
  });

  attachWebSocketTransport(httpServer, hub);

  await new Promise<void>((resolve) => {
    httpServer.listen(lanPort, "0.0.0.0", () => resolve());
  });

  // In-process virtual console connection bridging the Electron renderer to SessionHub
  const rendererConsoleConnection: ClientConnection = {
    isOpen: () => Boolean(mainWindow && !mainWindow.isDestroyed()),
    sendRaw: (serialized) => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      try {
        const parsed = JSON.parse(serialized);
        mainWindow.webContents.send("desktop:host-bridge-to-console", parsed);
      } catch {
        // ignore
      }
    },
    close: () => {
      // managed by Electron window lifecycle
    },
  };

  const proRelayClient = new ProRelayClient({
    relayWebSocketUrl: RELAY_WEBSOCKET_URL,
    playWebBaseUrl: PLAY_WEB_BASE_URL,
    onStateChange: (state) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("desktop:pro-state-change", state);
      }
    },
    onHostMessage: (message) => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.webContents.send("desktop:host-bridge-to-console", message);
      }
    },
  });

  const lanBaseUrl = `http://127.0.0.1:${lanPort}`;

  const isSideloadedGameDirectory = (gameDirectory: string): boolean => {
    const resolvedGameDirectory = path.resolve(gameDirectory);
    return libraryManager.getSideloadedDirectories().some((rootDirectory) => {
      const resolvedRoot = path.resolve(rootDirectory);
      return (
        resolvedGameDirectory === resolvedRoot ||
        resolvedGameDirectory.startsWith(`${resolvedRoot}${path.sep}`)
      );
    });
  };

  const buildActiveGameLaunchPayload = () => {
    const activeGame = catalog.getActiveGame();
    if (!activeGame) {
      return null;
    }
    const rawHtml = fs.readFileSync(activeGame.consoleEntryFile, "utf8");
    const activeQrSvg =
      connectionMode === "pro"
        ? (proRelayClient.getState().qrCodeSvg ?? lanQrCodeSvg)
        : lanQrCodeSvg;
    const qrCodeDataUrl = activeQrSvg ? encodeSvgDataUrl(activeQrSvg) : null;
    const sandboxedConsoleHtml = injectSandboxedCsp(
      rawHtml,
      lanBaseUrl,
      qrCodeDataUrl
    );
    return {
      ok: true,
      activeGameId: activeGame.id,
      gameName: activeGame.metadata.name,
      gameVersion: activeGame.metadata.version ?? "0.1.0",
      gameAccent: activeGame.metadata.launcher?.accent ?? "#38bdf8",
      gameTagline: activeGame.metadata.launcher?.tagline ?? "",
      qrCodeDataUrl,
      sandboxedConsoleHtml,
    };
  };

  const syncActiveGameWatcher = (): void => {
    stopActiveGameWatcher();
    if (!desktopSettings.autoReloadSideloadedGames) {
      return;
    }
    const activeGame = catalog.getActiveGame();
    if (!activeGame || !isSideloadedGameDirectory(activeGame.directory)) {
      return;
    }
    const watchedDirectory = activeGame.directory;
    const scheduleReload = () => {
      if (activeGameReloadTimer !== null) {
        clearTimeout(activeGameReloadTimer);
      }
      activeGameReloadTimer = setTimeout(() => {
        activeGameReloadTimer = null;
        if (!desktopSettings.autoReloadSideloadedGames) return;
        catalog.reload();
        const reloadPayload = buildActiveGameLaunchPayload();
        if (!reloadPayload) return;
        if (connectionMode === "lan") {
          hub.reloadAllPlayers(catalog.activeGameId);
        }
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send(
            "desktop:active-game-reloaded",
            reloadPayload
          );
        }
      }, AUTO_RELOAD_DEBOUNCE_MILLISECONDS);
    };

    try {
      activeGameWatcher = fs.watch(
        watchedDirectory,
        { recursive: true },
        scheduleReload
      );
    } catch {
      try {
        activeGameWatcher = fs.watch(watchedDirectory, scheduleReload);
      } catch {
        activeGameWatcher = null;
      }
    }
  };

  ipcMain.handle("desktop:get-bootstrap-state", () => {
    catalog.reload();
    return {
      appVersion: app.getVersion(),
      webAppBaseUrl: WEB_APP_BASE_URL,
      tipJarUrl: STRIPE_TIP_JAR_URL,
      connectionMode,
      lanPort,
      lanJoinUrl,
      lanQrCodeSvg,
      lanBaseUrl,
      proState: proRelayClient.getState(),
      activeGameId: catalog.activeGameId,
      games: catalog.getLauncherGameSummaries(),
      installedStoreGames: libraryManager.getInstalledStoreGames(),
      settings: desktopSettings,
      players: hub.getConnectedRoster(),
      auth: authSession
        ? {
            userId: authSession.userId,
            email: authSession.email,
            displayName: authSession.displayName,
            proActive: authSession.proActive,
            ownedGameIds: authSession.ownedGameIds,
          }
        : null,
    };
  });

  ipcMain.handle(
    "desktop:select-game",
    (_event, selectedGameId: string | null) => {
      if (!catalog.selectGame(selectedGameId)) {
        return { ok: false, error: "Unknown game" };
      }

      if (connectionMode === "pro") {
        hub.syncGameCapacity();
        const activeGame = catalog.getActiveGame();
        const bundleBaseUrl = activeGame
          ? `${BUNDLES_CDN_BASE_URL}/${encodeURIComponent(activeGame.id)}/${encodeURIComponent(activeGame.metadata.version ?? "0.1.0")}`
          : null;
        proRelayClient.setActiveGame(catalog.activeGameId, bundleBaseUrl);
      } else {
        hub.reloadAllPlayers(catalog.activeGameId);
      }

      syncActiveGameWatcher();

      const launchPayload = buildActiveGameLaunchPayload();
      if (!launchPayload) {
        return { ok: true, activeGameId: null, sandboxedConsoleHtml: null };
      }

      return launchPayload;
    }
  );

  ipcMain.handle("desktop:ping-controllers", async () => {
    if (connectionMode === "pro") {
      proRelayClient.sendToRelay({ kind: "ping_controllers" });
      return { results: [], dispatchedToRelay: true };
    }
    const results = await hub.pingAllControllers();
    return { results, dispatchedToRelay: false };
  });

  ipcMain.handle(
    "desktop:set-connection-mode",
    (_event, nextMode: "lan" | "pro") => {
      if (nextMode === "pro") {
        if (!authSession?.proActive) {
          return {
            ok: false,
            error: "Sign in with a Pro subscription to host remote rooms.",
          };
        }
        connectionMode = "pro";
        proRelayClient.connect(authSession.accessToken);
        return { ok: true, connectionMode };
      }

      proRelayClient.disconnect();
      connectionMode = "lan";
      return { ok: true, connectionMode };
    }
  );

  ipcMain.handle("desktop:sideload-game-directory", async () => {
    if (!mainWindow) return { ok: false };
    const result = await dialog.showOpenDialog(mainWindow, {
      title: "Select a folder containing bundled or source Center Console games",
      properties: ["openDirectory"],
    });
    if (result.canceled || result.filePaths.length === 0) {
      return { ok: false, canceled: true };
    }
    libraryManager.addSideloadRootDirectory(result.filePaths[0]);
    const refreshed = new GameCatalog(getCatalogRoots(), {
      excludedGameIds: EXCLUDED_UNPUBLISHED_GAME_IDS,
    });
    return {
      ok: true,
      directory: result.filePaths[0],
      games: refreshed.getLauncherGameSummaries(),
    };
  });

  ipcMain.handle(
    "desktop:submit-bug-report",
    async (_event, report: BugReportPayload) => {
      return bugQueue.submit(report);
    }
  );

  ipcMain.handle("desktop:fetch-store-catalog", async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/store/games`);
      if (!response.ok) {
        return { ok: false, error: `Store unavailable (${response.status})` };
      }
      const data = await response.json();
      return { ok: true, ...(data as object) };
    } catch {
      return { ok: false, error: "Offline — Store requires an internet connection." };
    }
  });

  ipcMain.handle(
    "desktop:install-store-game",
    async (_event, gameId: string) => {
      return installStoreGameById(gameId, libraryManager, catalog);
    }
  );

  ipcMain.handle("desktop:uninstall-game", (_event, gameId: string) => {
    const removed = libraryManager.uninstallGame(gameId);
    catalog.reload();
    return {
      ok: removed,
      games: catalog.getLauncherGameSummaries(),
      installedStoreGames: libraryManager.getInstalledStoreGames(),
    };
  });

  ipcMain.handle("desktop:get-settings", () => {
    return {
      settings: desktopSettings,
      installedStoreGames: libraryManager.getInstalledStoreGames(),
      libraryDirectory: libraryManager.libraryDirectory,
    };
  });

  ipcMain.handle(
    "desktop:update-settings",
    (_event, partialSettings: Partial<DesktopSettings>) => {
      if (!partialSettings || typeof partialSettings !== "object") {
        return { ok: false, error: "Invalid settings payload" };
      }
      if (
        partialSettings.lanPort !== undefined &&
        (!Number.isInteger(Number(partialSettings.lanPort)) ||
          Number(partialSettings.lanPort) < MINIMUM_LAN_PORT ||
          Number(partialSettings.lanPort) > MAXIMUM_LAN_PORT)
      ) {
        return {
          ok: false,
          error: `LAN port must be a whole number between ${MINIMUM_LAN_PORT} and ${MAXIMUM_LAN_PORT}.`,
        };
      }

      const nextSettings: DesktopSettings = {
        startInFullscreen:
          typeof partialSettings.startInFullscreen === "boolean"
            ? partialSettings.startInFullscreen
            : desktopSettings.startInFullscreen,
        keepDisplayAwake:
          typeof partialSettings.keepDisplayAwake === "boolean"
            ? partialSettings.keepDisplayAwake
            : desktopSettings.keepDisplayAwake,
        lanPort:
          partialSettings.lanPort !== undefined
            ? normalizeLanPort(partialSettings.lanPort, desktopSettings.lanPort)
            : desktopSettings.lanPort,
        developerMode:
          typeof partialSettings.developerMode === "boolean"
            ? partialSettings.developerMode
            : desktopSettings.developerMode,
        autoReloadSideloadedGames:
          typeof partialSettings.autoReloadSideloadedGames === "boolean"
            ? partialSettings.autoReloadSideloadedGames
            : desktopSettings.autoReloadSideloadedGames,
      };

      const fullscreenChanged =
        nextSettings.startInFullscreen !== desktopSettings.startInFullscreen;
      const keepAwakeChanged =
        nextSettings.keepDisplayAwake !== desktopSettings.keepDisplayAwake;
      const autoReloadChanged =
        nextSettings.autoReloadSideloadedGames !==
        desktopSettings.autoReloadSideloadedGames;

      desktopSettings = nextSettings;
      writeDesktopSettings(userDataDirectory, desktopSettings);

      if (fullscreenChanged && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setFullScreen(desktopSettings.startInFullscreen);
      }
      if (keepAwakeChanged) {
        applyKeepDisplayAwake(desktopSettings.keepDisplayAwake);
      }
      if (autoReloadChanged) {
        syncActiveGameWatcher();
      }

      return { ok: true, settings: desktopSettings };
    }
  );

  ipcMain.handle("desktop:open-library-folder", async () => {
    fs.mkdirSync(libraryManager.libraryDirectory, { recursive: true });
    await shell.openPath(libraryManager.libraryDirectory);
    return { ok: true };
  });

  ipcMain.handle("desktop:clear-cache", async () => {
    await session.defaultSession.clearCache();
    bugQueue.clear();
    return { ok: true };
  });

  ipcMain.handle("desktop:open-devtools", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.openDevTools({ mode: "detach" });
    }
    return { ok: true };
  });

  ipcMain.handle("desktop:start-google-sign-in", async () => {
    const signInUrl = `${API_BASE_URL}/auth/google/start?client=desktop`;
    await shell.openExternal(signInUrl);
    return { ok: true, signInUrl };
  });

  ipcMain.handle("desktop:sign-out", () => {
    authSession = null;
    writeAuthSession(userDataDirectory, null);
    proRelayClient.disconnect();
    connectionMode = "lan";
    return { ok: true };
  });

  ipcMain.handle(
    "desktop:game-storage-request",
    (
      _event,
      request: {
        gameId: string;
        operation: "get" | "set" | "delete" | "list";
        key?: string;
        value?: unknown;
      }
    ) => {
      const sanitizedGameId = String(request.gameId || "default")
        .replace(/[^a-zA-Z0-9_-]/g, "_")
        .slice(0, 80);
      const storageDirectory = path.join(userDataDirectory, "game_storage");
      fs.mkdirSync(storageDirectory, { recursive: true });
      const filePath = path.join(storageDirectory, `${sanitizedGameId}.json`);

      let data: Record<string, unknown> = {};
      if (fs.existsSync(filePath)) {
        try {
          data = JSON.parse(fs.readFileSync(filePath, "utf8")) as Record<
            string,
            unknown
          >;
        } catch {
          data = {};
        }
      }

      if (request.operation === "list") {
        return { ok: true, keys: Object.keys(data).sort() };
      }
      if (request.operation === "get") {
        const key = String(request.key ?? "");
        return {
          ok: true,
          value: Object.prototype.hasOwnProperty.call(data, key)
            ? data[key]
            : null,
        };
      }
      if (request.operation === "set") {
        const key = String(request.key ?? "");
        if (!key) return { ok: false, error: "Storage key is required" };
        data[key] = request.value;
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
        return { ok: true };
      }
      if (request.operation === "delete") {
        const key = String(request.key ?? "");
        delete data[key];
        fs.writeFileSync(filePath, JSON.stringify(data, null, 2), "utf8");
        return { ok: true };
      }
      return { ok: false, error: "Unsupported storage operation" };
    }
  );

  ipcMain.handle("desktop:open-external-url", async (_event, url: string) => {
    if (/^https?:\/\//i.test(url)) {
      await shell.openExternal(url);
    }
  });

  ipcMain.on(
    "desktop:console-bridge-to-host",
    (_event, message: ConsoleToHostMessage) => {
      if (connectionMode === "pro") {
        proRelayClient.sendToRelay(message);
      } else {
        hub.handleConsoleMessage(message);
      }
    }
  );

  app.setName("Center Console");

  if (process.platform === "darwin") {
    const menuTemplate: MenuItemConstructorOptions[] = [
      {
        label: "Center Console",
        submenu: [
          {
            label: "About Center Console",
            click: () => {
              void shell.openExternal(WEB_APP_BASE_URL);
            },
          },
          { type: "separator" },
          {
            label: "Settings…",
            accelerator: "Cmd+,",
            click: () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(
                  "desktop:menu-action",
                  "open-settings"
                );
              }
            },
          },
          {
            label: "Ping Controllers",
            accelerator: "Cmd+P",
            click: () => {
              if (mainWindow && !mainWindow.isDestroyed()) {
                mainWindow.webContents.send(
                  "desktop:menu-action",
                  "ping-controllers"
                );
              }
            },
          },
          { type: "separator" },
          { role: "quit", label: "Quit Center Console" },
        ],
      },
      {
        label: "Edit",
        submenu: [
          { role: "undo" },
          { role: "redo" },
          { type: "separator" },
          { role: "cut" },
          { role: "copy" },
          { role: "paste" },
          { role: "selectAll" },
        ],
      },
    ];
    Menu.setApplicationMenu(Menu.buildFromTemplate(menuTemplate));
  } else {
    Menu.setApplicationMenu(null);
  }

  if (process.platform === "darwin" && fs.existsSync(applicationIconPath)) {
    app.dock?.setIcon(applicationIconPath);
  }

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 960,
    minHeight: 640,
    fullscreen: desktopSettings.startInFullscreen,
    autoHideMenuBar: true,
    icon: applicationIconPath,
    title: "Center Console (Beta)",
    webPreferences: {
      preload: path.join(currentDirectory, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.on("closed", () => {
    stopActiveGameWatcher();
  });

  await mainWindow.loadFile(rendererIndexFile);
  hub.connectConsole(rendererConsoleConnection);

  isApplicationReady = true;
  if (pendingDeepLinkUrl) {
    const queuedDeepLinkUrl = pendingDeepLinkUrl;
    pendingDeepLinkUrl = null;
    void handleDeepLinkUrl(queuedDeepLinkUrl);
  }

  // Flush queued offline bug reports & run silent background game updates
  void bugQueue.flush();
  void runSilentBackgroundAutoUpdates(libraryManager, catalog);
  setInterval(() => {
    void bugQueue.flush();
  }, 60_000).unref();
}

registerDeepLinkProtocol();

const initialDeepLinkUrl = extractDeepLinkUrlFromArguments(process.argv);
if (initialDeepLinkUrl) {
  pendingDeepLinkUrl = initialDeepLinkUrl;
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, commandLineArguments) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
    const deepLinkUrl = extractDeepLinkUrlFromArguments(commandLineArguments);
    if (deepLinkUrl) {
      if (isApplicationReady) {
        void handleDeepLinkUrl(deepLinkUrl);
      } else {
        pendingDeepLinkUrl = deepLinkUrl;
      }
    }
  });

  app.on("open-url", (event, deepLinkUrl) => {
    event.preventDefault();
    if (isApplicationReady) {
      void handleDeepLinkUrl(deepLinkUrl);
    } else {
      pendingDeepLinkUrl = deepLinkUrl;
    }
  });

  app.whenReady().then(() => {
    void bootstrapApplication();
  });
}

app.on("before-quit", () => {
  stopActiveGameWatcher();
  applyKeepDisplayAwake(false);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
