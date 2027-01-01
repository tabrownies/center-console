import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  app,
  BrowserWindow,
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
import { ProAuthManager } from "./pro_auth_manager.js";
import { ProRelayAdapter, type ProRoomState } from "./pro_relay_adapter.js";

const DEFAULT_LAN_PORT = 3000;
const MINIMUM_LAN_PORT = 1024;
const MAXIMUM_LAN_PORT = 65535;
const PORT_FALLBACK_ATTEMPTS = 20;
const DISCONNECT_GRACE_MILLISECONDS = 8_000;

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const desktopRootDirectory = path.resolve(currentDirectory, "..");

function loadLocalDevelopmentEnvironment(): void {
  if (app.isPackaged) return;
  const candidateEnvPaths = [
    path.resolve(desktopRootDirectory, "..", ".env"),
    path.join(desktopRootDirectory, ".env"),
  ];
  for (const envPath of candidateEnvPaths) {
    if (!fs.existsSync(envPath)) continue;
    try {
      const content = fs.readFileSync(envPath, "utf8");
      for (const rawLine of content.split(/\r?\n/)) {
        const line = rawLine.trim();
        if (!line || line.startsWith("#")) continue;
        const separatorIndex = line.indexOf("=");
        if (separatorIndex <= 0) continue;
        const key = line.slice(0, separatorIndex).trim();
        if (
          !key.startsWith("CENTERCONSOLE_") &&
          !key.startsWith("PUBLIC_") &&
          key !== "API_BASE_URL" &&
          key !== "WEB_APP_BASE_URL"
        ) {
          continue;
        }
        if (process.env[key] !== undefined) continue;
        let value = line.slice(separatorIndex + 1).trim();
        if (
          (value.startsWith('"') && value.endsWith('"')) ||
          (value.startsWith("'") && value.endsWith("'"))
        ) {
          value = value.slice(1, -1);
        }
        process.env[key] = value;
      }
    } catch {
      // ignore unreadable local .env
    }
  }
}

loadLocalDevelopmentEnvironment();

const API_BASE_URL =
  process.env.CENTERCONSOLE_API_URL ??
  process.env.PUBLIC_API_BASE_URL ??
  process.env.API_BASE_URL ??
  "https://api.centerconsole.games";
const WEB_APP_BASE_URL =
  process.env.CENTERCONSOLE_WEB_URL ??
  process.env.WEB_APP_BASE_URL ??
  "https://centerconsole.games";
const RELAY_WEBSOCKET_URL =
  process.env.CENTERCONSOLE_RELAY_URL ??
  process.env.PUBLIC_RELAY_WEBSOCKET_URL ??
  "wss://relay.centerconsole.games";
const BUNDLES_BASE_URL =
  process.env.CENTERCONSOLE_BUNDLES_URL ??
  process.env.PUBLIC_BUNDLES_BASE_URL ??
  `${WEB_APP_BASE_URL.replace(/\/+$/, "")}/bundles`;
const STRIPE_TIP_JAR_URL =
  process.env.CENTERCONSOLE_TIP_JAR_URL ??
  process.env.PUBLIC_STRIPE_TIP_JAR_URL ??
  "https://donate.stripe.com/8x2fZhdPRdns7CA5XnfAc00";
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

interface DesktopSettings {
  startInFullscreen: boolean;
  keepDisplayAwake: boolean;
  lanPort: number;
}

const DEFAULT_DESKTOP_SETTINGS: DesktopSettings = {
  startInFullscreen: true,
  keepDisplayAwake: true,
  lanPort: DEFAULT_LAN_PORT,
};

let mainWindow: BrowserWindow | null = null;
let desktopSettings: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS };
let powerSaveBlockerId: number | null = null;
let sessionHub: SessionHub | null = null;
let rendererConsoleConnection: ClientConnection | null = null;
let sessionMode: "lan" | "pro" = "lan";
let proRelayAdapter: ProRelayAdapter | null = null;

async function createMainWindow(): Promise<void> {
  const window = new BrowserWindow({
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

  mainWindow = window;

  window.on("closed", () => {
    if (mainWindow === window) {
      mainWindow = null;
    }
    if (sessionHub && rendererConsoleConnection) {
      sessionHub.disconnectConsole(rendererConsoleConnection);
    }
  });

  await window.loadFile(rendererIndexFile);

  if (!window.isDestroyed() && sessionHub && rendererConsoleConnection) {
    sessionHub.connectConsole(rendererConsoleConnection);
  }
}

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

function tryBindPort(candidatePort: number): Promise<number | null> {
  return new Promise((resolve) => {
    const probeServer = net.createServer();
    probeServer.unref();
    probeServer.once("error", () => {
      resolve(null);
    });
    probeServer.listen(candidatePort, "0.0.0.0", () => {
      const boundAddress = probeServer.address();
      const boundPort =
        typeof boundAddress === "object" && boundAddress !== null
          ? boundAddress.port
          : candidatePort;
      probeServer.close(() => resolve(boundPort));
    });
  });
}

async function findAvailableLanPort(preferredPort: number): Promise<number> {
  for (let offset = 0; offset <= PORT_FALLBACK_ATTEMPTS; offset += 1) {
    const candidatePort = preferredPort + offset;
    if (candidatePort > MAXIMUM_LAN_PORT) {
      break;
    }
    const boundPort = await tryBindPort(candidatePort);
    if (boundPort !== null) {
      return boundPort;
    }
  }
  const ephemeralPort = await tryBindPort(0);
  if (ephemeralPort === null) {
    throw new Error(`Unable to find an open local network port starting at ${preferredPort}.`);
  }
  return ephemeralPort;
}

async function bootstrapApplication(): Promise<void> {
  const userDataDirectory = app.getPath("userData");
  desktopSettings = readDesktopSettings(userDataDirectory);
  applyKeepDisplayAwake(desktopSettings.keepDisplayAwake);

  const bugQueue = new OfflineBugReportQueue(userDataDirectory, API_BASE_URL);
  const { sdkRootDirectory, sdkBuildDirectory, launcherDirectory } =
    resolveSdkDirectories();

  const catalog = new GameCatalog([starterGamesDirectory]);

  const preferredLanPort = process.env.PORT
    ? normalizeLanPort(process.env.PORT, desktopSettings.lanPort)
    : desktopSettings.lanPort;

  const proAuthManager = new ProAuthManager(
    userDataDirectory,
    API_BASE_URL,
    process.env.CENTERCONSOLE_PRO_DEV_TOKEN
  );

  const hasProEntitlement = () =>
    Boolean(proAuthManager.getState().user?.proActive);

  const hub = new SessionHub({
    disconnectGraceMilliseconds: DISCONNECT_GRACE_MILLISECONDS,
    isLauncherLobbyActive: () => catalog.isLauncherLobbyActive(),
    getCurrentGameContext: () => catalog.activeGameId,
    getCurrentGameMaximumPlayers: () => {
      const metadata = catalog.getActiveGame()?.metadata;
      if (!metadata) return null;
      if (
        hasProEntitlement() &&
        typeof metadata.proMaximumPlayers === "number"
      ) {
        return metadata.proMaximumPlayers;
      }
      return metadata.maximumPlayers ?? null;
    },
    getLauncherGames: () =>
      catalog.getLauncherGameSummaries().map((game) => ({
        ...game,
        maximumPlayers:
          hasProEntitlement() && typeof game.proMaximumPlayers === "number"
            ? game.proMaximumPlayers
            : game.maximumPlayers,
      })),
    onMainControllerReturnToLauncher: () => {
      catalog.selectGame(null);
      if (sessionMode === "pro") {
        proRelayAdapter?.setActiveGame(null);
      } else {
        hub.reloadAllPlayers(null);
      }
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
  sessionHub = hub;

  let lanPort = preferredLanPort;
  let lanJoinUrl = "";
  let lanQrCodeSvg = "";

  for (let attempt = 0; attempt < 5; attempt += 1) {
    const startSearchPort = attempt === 0 ? preferredLanPort : lanPort + 1;
    lanPort = await findAvailableLanPort(startSearchPort);
    lanJoinUrl = createHttpUrl(getLocalIPAddress(), lanPort);
    lanQrCodeSvg = await QRCode.toString(lanJoinUrl, {
      type: "svg",
      margin: 1,
    });

    const allowLanPlayerConnections = () => sessionMode === "lan";

    const httpServer = createHttpServer({
      catalog,
      hub,
      joinUrl: lanJoinUrl,
      qrCodeSvg: lanQrCodeSvg,
      sdkRootDirectory,
      sdkBuildDirectory,
      launcherDirectory,
      allowPlayerConnections: allowLanPlayerConnections,
      onBugReport: async (report: BugReportPayload) => {
        await bugQueue.submit(report);
      },
    });

    attachWebSocketTransport(httpServer, hub, {
      allowPlayerConnections: allowLanPlayerConnections,
    });

    try {
      await new Promise<void>((resolve, reject) => {
        const handleListenError = (error: NodeJS.ErrnoException) => {
          reject(error);
        };
        httpServer.once("error", handleListenError);
        httpServer.listen(lanPort, "0.0.0.0", () => {
          httpServer.off("error", handleListenError);
          resolve();
        });
      });
      break;
    } catch (error) {
      const errorCode = (error as NodeJS.ErrnoException)?.code;
      if (errorCode === "EADDRINUSE" && attempt < 4) {
        continue;
      }
      throw error;
    }
  }

  const portFallbackNotice =
    lanPort !== preferredLanPort
      ? { requestedPort: preferredLanPort, activePort: lanPort }
      : null;

  if (portFallbackNotice) {
    console.warn(
      `[desktop] Port ${portFallbackNotice.requestedPort} is already in use; using port ${portFallbackNotice.activePort} instead.`
    );
  }

  // In-process virtual console connection bridging the Electron renderer to SessionHub
  rendererConsoleConnection = {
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

  const sendProStateToRenderer = (proRoomState: ProRoomState) => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("desktop:pro-state-changed", {
        sessionMode,
        auth: proAuthManager.getState(),
        proRoom: proRoomState,
      });
    }
  };

  proRelayAdapter = new ProRelayAdapter({
    hub,
    relayWebSocketUrl: RELAY_WEBSOCKET_URL,
    webAppBaseUrl: WEB_APP_BASE_URL,
    bundlesBaseUrl: BUNDLES_BASE_URL,
    onStateChange: (proRoomState) => {
      sendProStateToRenderer(proRoomState);
    },
  });

  const lanBaseUrl = `http://127.0.0.1:${lanPort}`;

  const buildActiveGameLaunchPayload = () => {
    const activeGame = catalog.getActiveGame();
    if (!activeGame) {
      return null;
    }
    const rawHtml = fs.readFileSync(activeGame.consoleEntryFile, "utf8");
    const activeQrSvg =
      sessionMode === "pro"
        ? (proRelayAdapter?.getState().qrCodeSvg ?? null)
        : lanQrCodeSvg;
    const qrCodeDataUrl = activeQrSvg
      ? encodeSvgDataUrl(activeQrSvg)
      : null;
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
      mainControllerPlayerId: hub.getMainControllerPlayerId(),
    };
  };

  ipcMain.handle("desktop:get-bootstrap-state", () => {
    catalog.reload();
    const cachedAuthState = proAuthManager.getState();

    // Refresh live Pro status in the background so the lobby renders immediately (even offline)
    if (cachedAuthState.signedIn) {
      void proAuthManager.refreshAccount().then(() => {
        if (proRelayAdapter) {
          sendProStateToRenderer(proRelayAdapter.getState());
        }
      });
    }

    return {
      appVersion: app.getVersion(),
      sessionMode,
      lanJoinUrl,
      lanQrCodeSvg,
      portFallbackNotice,
      auth: cachedAuthState,
      proRoom: proRelayAdapter?.getState() ?? null,
      games: catalog.getLauncherGameSummaries(),
      settings: desktopSettings,
      players: hub.getConnectedRoster(),
      mainControllerPlayerId: hub.getMainControllerPlayerId(),
    };
  });

  ipcMain.handle(
    "desktop:select-game",
    (_event, selectedGameId: string | null) => {
      const previousGameId = catalog.activeGameId;
      if (!catalog.selectGame(selectedGameId)) {
        return { ok: false, error: "Unknown game" };
      }

      if (catalog.activeGameId !== previousGameId) {
        if (sessionMode === "pro") {
          proRelayAdapter?.setActiveGame(catalog.activeGameId);
        } else {
          hub.reloadAllPlayers(catalog.activeGameId);
        }
      }

      const launchPayload = buildActiveGameLaunchPayload();
      if (!launchPayload) {
        return { ok: true, activeGameId: null, sandboxedConsoleHtml: null };
      }

      return launchPayload;
    }
  );

  let sessionModeSwitchInFlight = false;

  ipcMain.handle("desktop:set-session-mode", async (_event, nextMode: "lan" | "pro") => {
    const normalizedMode = nextMode === "pro" ? "pro" : "lan";
    if (sessionModeSwitchInFlight) {
      return {
        ok: true,
        busy: true,
        sessionMode,
        auth: proAuthManager.getState(),
        proRoom: proRelayAdapter?.getState() ?? null,
      };
    }
    if (normalizedMode === sessionMode) {
      return {
        ok: true,
        sessionMode,
        auth: proAuthManager.getState(),
        proRoom: proRelayAdapter?.getState() ?? null,
      };
    }

    sessionModeSwitchInFlight = true;
    try {
      if (normalizedMode === "pro") {
        const refreshedAuth = await proAuthManager.refreshAccount();
        const token = proAuthManager.getSessionToken();
        if (!refreshedAuth.signedIn || !token) {
          return {
            ok: false,
            error: "Sign in with Google to use Pro Mode.",
            sessionMode,
            auth: refreshedAuth,
            proRoom: proRelayAdapter?.getState() ?? null,
          };
        }
        if (!refreshedAuth.user?.proActive) {
          return {
            ok: false,
            error: "Active Center Console Pro subscription required.",
            sessionMode,
            auth: refreshedAuth,
            proRoom: proRelayAdapter?.getState() ?? null,
          };
        }

        sessionMode = "pro";
        hub.disconnectAllPlayers();
        proRelayAdapter?.setActiveGame(catalog.activeGameId);
        proRelayAdapter?.connect(token);
        sendProStateToRenderer(proRelayAdapter!.getState());
        return {
          ok: true,
          sessionMode,
          auth: refreshedAuth,
          proRoom: proRelayAdapter?.getState() ?? null,
        };
      }

      proRelayAdapter?.disconnect();
      hub.disconnectAllPlayers();
      sessionMode = "lan";
      sendProStateToRenderer(proRelayAdapter!.getState());
      return {
        ok: true,
        sessionMode,
        auth: proAuthManager.getState(),
        proRoom: proRelayAdapter?.getState() ?? null,
      };
    } finally {
      sessionModeSwitchInFlight = false;
    }
  });

  ipcMain.handle("desktop:pro-sign-in", async () => {
    const result = await proAuthManager.signInWithGoogle(() => {
      if (mainWindow && !mainWindow.isDestroyed()) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.focus();
      }
    });
    if (proRelayAdapter) {
      sendProStateToRenderer(proRelayAdapter.getState());
    }
    return {
      ...result,
      sessionMode,
      proRoom: proRelayAdapter?.getState() ?? null,
    };
  });

  ipcMain.handle("desktop:pro-sign-out", () => {
    if (sessionMode === "pro") {
      proRelayAdapter?.disconnect();
      hub.disconnectAllPlayers();
      sessionMode = "lan";
    }
    const authState = proAuthManager.signOut();
    if (proRelayAdapter) {
      sendProStateToRenderer(proRelayAdapter.getState());
    }
    return {
      ok: true,
      sessionMode,
      auth: authState,
      proRoom: proRelayAdapter?.getState() ?? null,
    };
  });

  ipcMain.handle("desktop:open-pro-page", async () => {
    await shell.openExternal(`${WEB_APP_BASE_URL.replace(/\/+$/, "")}/pro`);
    return { ok: true };
  });

  ipcMain.handle("desktop:ping-controllers", async () => {
    const results = await hub.pingAllControllers();
    return { results };
  });

  ipcMain.handle(
    "desktop:submit-bug-report",
    async (_event, report: BugReportPayload) => {
      return bugQueue.submit(report);
    }
  );

  ipcMain.handle("desktop:get-settings", () => {
    return {
      settings: desktopSettings,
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
      };

      const fullscreenChanged =
        nextSettings.startInFullscreen !== desktopSettings.startInFullscreen;
      const keepAwakeChanged =
        nextSettings.keepDisplayAwake !== desktopSettings.keepDisplayAwake;

      desktopSettings = nextSettings;
      writeDesktopSettings(userDataDirectory, desktopSettings);

      if (fullscreenChanged && mainWindow && !mainWindow.isDestroyed()) {
        mainWindow.setFullScreen(desktopSettings.startInFullscreen);
      }
      if (keepAwakeChanged) {
        applyKeepDisplayAwake(desktopSettings.keepDisplayAwake);
      }

      return { ok: true, settings: desktopSettings };
    }
  );

  ipcMain.handle("desktop:clear-cache", async () => {
    await session.defaultSession.clearCache();
    bugQueue.clear();
    return { ok: true };
  });

  ipcMain.handle("desktop:open-tip-jar", async () => {
    await shell.openExternal(STRIPE_TIP_JAR_URL);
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

  ipcMain.on(
    "desktop:console-bridge-to-host",
    (_event, message: ConsoleToHostMessage) => {
      hub.handleConsoleMessage(message);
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
          {
            label: "Buy the Dev a Pizza 🍕",
            click: () => {
              void shell.openExternal(STRIPE_TIP_JAR_URL);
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

  await createMainWindow();

  // Flush queued offline bug reports
  void bugQueue.flush();
  setInterval(() => {
    void bugQueue.flush();
  }, 60_000).unref();
}

const hasSingleInstanceLock = app.requestSingleInstanceLock();
if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    } else if (BrowserWindow.getAllWindows().length === 0 && sessionHub) {
      void createMainWindow();
    }
  });

  app.whenReady().then(async () => {
    await bootstrapApplication();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });
}

app.on("before-quit", () => {
  proRelayAdapter?.disconnect();
  applyKeepDisplayAwake(false);
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
