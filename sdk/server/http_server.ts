import http from "node:http";
import path from "node:path";
import express, { type RequestHandler } from "express";
import type { GameCatalog } from "./game_catalog.js";
import {
  handlePlayerEventStream,
  handlePlayerPostMessage,
} from "./http_fallback_transport.js";
import type { SessionHub } from "./session_hub.js";

const LAUNCHER_CONSOLE_FILE = "console.html";
const LAUNCHER_CONTROLLER_FILE = "controller.html";
const NOSLEEP_SCRIPT_FILE = "nosleep.min.js";

export interface HttpServerDependencies {
  catalog: GameCatalog;
  hub: SessionHub;
  joinUrl: string;
  qrCodeSvg: string;
  sdkRootDirectory: string;
  sdkBuildDirectory: string;
  launcherDirectory: string;
}

/**
 * Create the CenterConsole HTTP server serving launcher APIs, QR code, SDK modules,
 * active game bundles, and the HTTP fallback transport endpoints.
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
  } = dependencies;

    const application = express();
    application.use(express.json());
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

          // HTTP fallback transport for phones where plain-HTTP WebSockets stall or fail
            application.get("/sse", (request, response) => {
              handlePlayerEventStream(request, response, hub);
            });

              application.post("/api/player/send", (request, response) => {
                handlePlayerPostMessage(request, response, hub);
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
                    const middleware = activeGame
                        ? getStaticMiddleware(activeGame.consoleDirectory)
                        : launcherConsoleMiddleware;
                    middleware(request, response, next);
                  });

                    application.use("/controller", (request, response, next) => {
                      const activeGame = catalog.getActiveGame();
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
