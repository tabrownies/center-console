import http from "node:http";
import path from "node:path";
import express, { type RequestHandler } from "express";
import {
  addImagesToAssetPack,
  createAssetPack,
  deleteAssetPack,
  deleteImageFromAssetPack,
  listAssetPacks,
  type UploadedPackImage,
} from "./asset_packs.js";
import type { BugReportPayload } from "../protocol.js";
import type { GameCatalog } from "./game_catalog.js";
import {
  handlePlayerEventStream,
  handlePlayerPostMessage,
} from "./http_fallback_transport.js";
import type { SessionHub } from "./session_hub.js";

const LAUNCHER_CONSOLE_FILE = "console.html";
const LAUNCHER_CONTROLLER_FILE = "controller.html";
const LAUNCHER_FAVICON_PNG_FILE = "favicon.png";
const LAUNCHER_FAVICON_SVG_FILE = "favicon.svg";
const NOSLEEP_SCRIPT_FILE = "nosleep.min.js";
const MAXIMUM_JSON_BODY_SIZE = "25mb";
const LOCALHOST_REMOTE_ADDRESSES = new Set([
  "127.0.0.1",
  "::1",
  "::ffff:127.0.0.1",
]);

const requireLocalhostRequest: RequestHandler = (request, response, next) => {
  const remoteAddress = request.socket.remoteAddress ?? "";
  if (!LOCALHOST_REMOTE_ADDRESSES.has(remoteAddress)) {
    response
      .status(403)
      .json({ error: "Asset pack changes are only allowed from localhost" });
    return;
  }
  next();
};

export interface HttpServerDependencies {
  catalog: GameCatalog;
  hub: SessionHub;
  joinUrl: string;
  qrCodeSvg: string;
  sdkRootDirectory: string;
  sdkBuildDirectory: string;
  launcherDirectory: string;
  allowPlayerConnections?: () => boolean;
  onBugReport?: (report: BugReportPayload) => Promise<void> | void;
}

/**
 * Create the CenterConsole HTTP server serving launcher APIs, QR code, SDK modules,
 * active game bundles, custom asset packs, and the HTTP fallback transport endpoints.
 */
export function createHttpServer(
  dependencies: HttpServerDependencies
): http.Server {
  const {
    catalog,
    hub,
    joinUrl,
    qrCodeSvg,
    sdkRootDirectory,
    sdkBuildDirectory,
    launcherDirectory,
    allowPlayerConnections,
    onBugReport,
  } = dependencies;

  const application = express();
  application.use(express.json({ limit: MAXIMUM_JSON_BODY_SIZE }));
  application.use((_request, response, next) => {
    response.setHeader("Cache-Control", "no-store");
    next();
  });

  // Redirect root to controller & serve join QR code
  application.get("/", (_request, response) =>
    response.redirect("/controller/")
  );
  application.get("/qr.svg", (_request, response) => {
    response.type("image/svg+xml").send(qrCodeSvg);
  });
  application.get("/favicon.png", (_request, response) => {
    response.type("image/png");
    response.sendFile(path.join(launcherDirectory, LAUNCHER_FAVICON_PNG_FILE));
  });
  application.get("/favicon.svg", (_request, response) => {
    response.type("image/svg+xml");
    response.sendFile(path.join(launcherDirectory, LAUNCHER_FAVICON_SVG_FILE));
  });
  application.get("/favicon.ico", (_request, response) => {
    response.redirect(302, "/favicon.png");
  });

  // Launcher API
  application.get("/api/launcher", (_request, response) => {
    response.json({
      activeGameId: catalog.activeGameId,
      joinUrl,
      games: catalog.getLauncherGameSummaries(),
      players: hub.getConnectedRoster(),
    });
  });

  application.post("/api/launcher/select", (request, response) => {
    const selectedGameId =
      typeof request.body?.gameId === "string" ? request.body.gameId : null;
    if (!catalog.selectGame(selectedGameId)) {
      response.status(404).send("Unknown game");
      return;
    }

    // Reload every connected phone into the selected game (or back to launcher)
    hub.reloadAllPlayers(catalog.activeGameId);
    response.json({ activeGameId: catalog.activeGameId });
  });

  // On-demand controller latency ping tool
  application.post("/api/launcher/ping", async (_request, response) => {
    const results = await hub.pingAllControllers();
    response.json({ results });
  });

  // Built-in Beta bug report submission endpoint
  application.post("/api/bugs", async (request, response) => {
    const body = request.body as Partial<BugReportPayload> | undefined;
    if (!body || typeof body.description !== "string" || !body.description.trim()) {
      response.status(400).json({ error: "Bug description is required" });
      return;
    }

    const report: BugReportPayload = {
      targetType: body.targetType === "platform" ? "platform" : "game",
      gameId: typeof body.gameId === "string" ? body.gameId : catalog.activeGameId,
      gameName: typeof body.gameName === "string" ? body.gameName : null,
      section: typeof body.section === "string" ? body.section : null,
      role:
        body.role === "console" ||
        body.role === "controller" ||
        body.role === "main_controller"
          ? body.role
          : "console",
      title:
        typeof body.title === "string" && body.title.trim()
          ? body.title.trim().slice(0, 140)
          : body.description.trim().slice(0, 80),
      description: body.description.trim().slice(0, 4000),
      diagnostics: body.diagnostics,
      createdAtIso: body.createdAtIso ?? new Date().toISOString(),
    };

    try {
      if (onBugReport) {
        await onBugReport(report);
      }
      response.status(201).json({ submitted: true, report });
    } catch (error) {
      response.status(500).json({
        error:
          error instanceof Error ? error.message : "Failed to submit bug report",
      });
    }
  });

  // Active-game custom image pack API (persisted in <activeGame>/assets/packs/)
  application.get("/api/assets/packs", (_request, response) => {
    const activeGame = catalog.getActiveGame();
    if (!activeGame) {
      response.status(404).json({ error: "No active game selected" });
      return;
    }
    response.json({ packs: listAssetPacks(activeGame.assetsDirectory) });
  });

  application.post(
    "/api/assets/packs",
    requireLocalhostRequest,
    (request, response) => {
      const activeGame = catalog.getActiveGame();
      if (!activeGame) {
        response.status(404).json({ error: "No active game selected" });
        return;
      }
      const name =
        typeof request.body?.name === "string" ? request.body.name : "";
      if (!name.trim()) {
        response.status(400).json({ error: "Pack name is required" });
        return;
      }
      const createdPack = createAssetPack(activeGame.assetsDirectory, name);
      response.status(201).json({ pack: createdPack });
    }
  );

  application.post(
    "/api/assets/packs/:packId/images",
    requireLocalhostRequest,
    (request, response) => {
      const activeGame = catalog.getActiveGame();
      if (!activeGame) {
        response.status(404).json({ error: "No active game selected" });
        return;
      }
      const uploads = Array.isArray(request.body?.images)
        ? (request.body.images as UploadedPackImage[])
        : [];
      const updatedPack = addImagesToAssetPack(
        activeGame.assetsDirectory,
        request.params.packId,
        uploads
      );
      if (!updatedPack) {
        response.status(404).json({ error: "Pack not found" });
        return;
      }
      response.json({ pack: updatedPack });
    }
  );

  application.delete(
    "/api/assets/packs/:packId/images/:fileName",
    requireLocalhostRequest,
    (request, response) => {
      const activeGame = catalog.getActiveGame();
      if (!activeGame) {
        response.status(404).json({ error: "No active game selected" });
        return;
      }
      const updatedPack = deleteImageFromAssetPack(
        activeGame.assetsDirectory,
        request.params.packId,
        request.params.fileName
      );
      if (!updatedPack) {
        response.status(404).json({ error: "Pack not found" });
        return;
      }
      response.json({ pack: updatedPack });
    }
  );

  application.delete(
    "/api/assets/packs/:packId",
    requireLocalhostRequest,
    (request, response) => {
      const activeGame = catalog.getActiveGame();
      if (!activeGame) {
        response.status(404).json({ error: "No active game selected" });
        return;
      }
      if (!deleteAssetPack(activeGame.assetsDirectory, request.params.packId)) {
        response.status(404).json({ error: "Pack not found" });
        return;
      }
      response.json({ deleted: true });
    }
  );

  // HTTP fallback transport for phones where plain-HTTP WebSockets stall or fail
  const fallbackTransportOptions = { allowPlayerConnections };
  application.get("/sse", (request, response) => {
    handlePlayerEventStream(request, response, hub, fallbackTransportOptions);
  });

  application.post("/api/player/send", (request, response) => {
    handlePlayerPostMessage(request, response, hub, fallbackTransportOptions);
  });

  // SDK modules & vendored scripts
  application.get("/sdk/nosleep.min.js", (_request, response) => {
    response.sendFile(path.join(sdkRootDirectory, NOSLEEP_SCRIPT_FILE));
  });
  application.use("/sdk", express.static(sdkBuildDirectory));

  // Cached static middleware for active game (or launcher) console, controller, and assets
  const staticMiddlewareCache = new Map<string, RequestHandler>();
  function getStaticMiddleware(directory: string): RequestHandler {
    let middleware = staticMiddlewareCache.get(directory);
    if (!middleware) {
      middleware = express.static(directory);
      staticMiddlewareCache.set(directory, middleware);
    }
    return middleware;
  }

  const launcherConsoleMiddleware = express.static(launcherDirectory, {
    index: LAUNCHER_CONSOLE_FILE,
  });
  const launcherControllerMiddleware = express.static(launcherDirectory, {
    index: LAUNCHER_CONTROLLER_FILE,
  });

  application.use("/console", (request, response, next) => {
    const activeGame = catalog.getActiveGame();
    if (activeGame?.format === "bundled") {
      if (request.path === "/" || request.path === "/index.html") {
        response.sendFile(activeGame.consoleEntryFile);
        return;
      }
    }
    const middleware = activeGame
      ? getStaticMiddleware(activeGame.consoleDirectory)
      : launcherConsoleMiddleware;
    middleware(request, response, next);
  });

  application.use("/controller", (request, response, next) => {
    const activeGame = catalog.getActiveGame();
    if (activeGame?.format === "bundled") {
      if (request.path === "/" || request.path === "/index.html") {
        response.sendFile(activeGame.controllerEntryFile);
        return;
      }
    }
    const middleware = activeGame
      ? getStaticMiddleware(activeGame.controllerDirectory)
      : launcherControllerMiddleware;
    middleware(request, response, next);
  });

  application.use("/assets", (request, response, next) => {
    const activeGame = catalog.getActiveGame();
    if (!activeGame) {
      next();
      return;
    }
    getStaticMiddleware(activeGame.assetsDirectory)(request, response, next);
  });

  return http.createServer(application);
}
