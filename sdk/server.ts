import fs from "node:fs";
import path from "node:path";
import QRCode from "qrcode";
import { createHttpUrl, getLocalIPAddress } from "./tools/network.js";
import { GameCatalog } from "./server/game_catalog.js";
import { SessionHub } from "./server/session_hub.js";
import { createHttpServer } from "./server/http_server.js";
import { attachWebSocketTransport } from "./server/websocket_transport.js";

const DEFAULT_PORT = 3000;
const DEFAULT_DISCONNECT_GRACE_MILLISECONDS = 8_000;

const sdkRootDirectory = fs.existsSync(
  path.join(import.meta.dirname, "package.json")
)
  ? import.meta.dirname
  : path.resolve(import.meta.dirname, "..");

const sdkBuildDirectory = path.join(sdkRootDirectory, "dist");
const launcherDirectory = path.join(sdkRootDirectory, "launcher");

const gamesDirectoryArgument =
  process.argv[2] ?? path.resolve(sdkRootDirectory, "../games");
const gamesRootDirectory = path.resolve(gamesDirectoryArgument);
const port = Number(process.env.PORT ?? DEFAULT_PORT);
const disconnectGraceMilliseconds = Math.max(
  0,
  Number(
    process.env.DISCONNECT_GRACE_MILLISECONDS ??
      DEFAULT_DISCONNECT_GRACE_MILLISECONDS
  )
);

const catalog = new GameCatalog(gamesRootDirectory);

const joinUrl = createHttpUrl(getLocalIPAddress(), port);
const qrCodeSvg = await QRCode.toString(joinUrl, { type: "svg", margin: 1 });

const hub = new SessionHub({
  disconnectGraceMilliseconds,
  isLauncherLobbyActive: () => catalog.isLauncherLobbyActive(),
  getCurrentGameContext: () => catalog.activeGameId,
  getCurrentGameMaximumPlayers: () =>
    catalog.getActiveGame()?.metadata.maximumPlayers ?? null,
  getLauncherGames: () => catalog.getLauncherGameSummaries(),
  onMainControllerReturnToLauncher: () => {
    catalog.selectGame(null);
    hub.reloadAllPlayers(null);
  },
  onSelectGame: (gameId) => {
    if (catalog.selectGame(gameId)) {
      hub.reloadAllPlayers(catalog.activeGameId);
    }
  },
});

const server = createHttpServer({
  catalog,
  hub,
  joinUrl,
  qrCodeSvg,
  sdkRootDirectory,
  sdkBuildDirectory,
  launcherDirectory,
});

attachWebSocketTransport(server, hub);

server.listen(port, "0.0.0.0", () => {
  const gameSummary =
    catalog.games.length === 0
      ? "no games installed yet"
      : `${catalog.games.length} games: ${catalog.games.map((game) => game.metadata.name).join(", ")}`;
  console.log(`\nCenterConsole Launcher (${gameSummary})`);
  console.log(`  Console:    http://localhost:${port}/console/`);
  console.log(`  Controller: ${joinUrl}`);
  console.log(`  QR SVG:     http://localhost:${port}/qr.svg\n`);
});
