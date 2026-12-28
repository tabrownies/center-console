import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import QRCode from "qrcode";
import { createHttpUrl, getLocalIPAddress } from "./network.js";
import { GameCatalog } from "../server/game_catalog.js";
import { SessionHub } from "../server/session_hub.js";
import { createHttpServer } from "../server/http_server.js";
import { attachWebSocketTransport } from "../server/websocket_transport.js";

const DEFAULT_SIMULATOR_PORT = 3010;
const DEFAULT_DISCONNECT_GRACE_MILLISECONDS = 4_000;

export function buildDevSimulatorHtml(
  initialGames: Array<{ id: string; name: string }>
): string {
  const gameOptions = [
    `<option value="">Launcher Lobby</option>`,
    ...initialGames.map(
      (game) =>
        `<option value="${game.id.replace(/"/g, "&quot;")}">${game.name.replace(/</g, "&lt;")}</option>`
    ),
  ].join("");

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Center Console — Multi-Phone Dev Simulator (Beta)</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      background-color: #f5efe2;
      background-image: radial-gradient(#ddd2bc 1.25px, transparent 1.25px);
      background-size: 20px 20px;
      color: #18181b;
      font-family: "Avenir Next", ui-rounded, system-ui, -apple-system, sans-serif;
      height: 100vh;
      display: flex;
      flex-direction: column;
      overflow: hidden;
    }
    header {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 20px;
      background: #fffdf7;
      border-bottom: 3px solid #18181b;
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 6px 14px;
      background: #e63946;
      color: #fffdf7;
      border: 3px solid #18181b;
      box-shadow: 3px 3px 0 #18181b;
      border-radius: 10px;
      font-weight: 900;
      font-size: 1rem;
    }
    .beta-pill {
      padding: 2px 7px;
      border-radius: 999px;
      background: #ffcf56;
      color: #18181b;
      border: 2px solid #18181b;
      font-size: 0.7rem;
      font-weight: 900;
      letter-spacing: 0.06em;
    }
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: 10px;
    }
    select, button {
      padding: 7px 12px;
      border-radius: 10px;
      border: 2.5px solid #18181b;
      box-shadow: 2.5px 2.5px 0 #18181b;
      background: #fffdf7;
      color: #18181b;
      font-weight: 800;
      font-size: 0.85rem;
      cursor: pointer;
    }
    button.primary { background: #ffcf56; }
    button.danger { background: #fecaca; color: #7f1d1d; }
    .latency-control {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      padding: 5px 12px;
      background: #fff3c4;
      border: 2.5px solid #18181b;
      border-radius: 10px;
      font-size: 0.82rem;
      font-weight: 800;
    }
    .workspace {
      flex: 1;
      display: grid;
      grid-template-columns: minmax(0, 1.45fr) minmax(360px, 1fr);
      gap: 14px;
      padding: 14px;
      min-height: 0;
    }
    .panel {
      background: #fffdf7;
      border: 3px solid #18181b;
      box-shadow: 5px 5px 0 #18181b;
      border-radius: 16px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      min-height: 0;
    }
    .panel-header {
      padding: 8px 14px;
      background: #f5efe2;
      border-bottom: 2.5px solid #18181b;
      display: flex;
      align-items: center;
      justify-content: space-between;
      font-weight: 900;
      font-size: 0.84rem;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .console-frame {
      flex: 1;
      width: 100%;
      border: none;
      background: #18181b;
    }
    .phones-grid {
      flex: 1;
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      padding: 12px;
      overflow-y: auto;
      min-height: 0;
    }
    .phone-card {
      background: #fffdf7;
      border: 3px solid #18181b;
      box-shadow: 4px 4px 0 #18181b;
      border-radius: 18px;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      min-height: 360px;
    }
    .phone-bar {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 6px;
      padding: 6px 10px;
      background: #ffcf56;
      border-bottom: 2.5px solid #18181b;
      font-size: 0.78rem;
      font-weight: 900;
    }
    .phone-bar.offline { background: #e5dccb; }
    .phone-bar button {
      padding: 3px 8px;
      font-size: 0.72rem;
      box-shadow: 1.5px 1.5px 0 #18181b;
    }
    .phone-frame {
      flex: 1;
      width: 100%;
      border: none;
      background: #f5efe2;
    }
    .phone-offline-placeholder {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 18px;
      text-align: center;
      color: #57534e;
      font-weight: 700;
      font-size: 0.88rem;
    }
  </style>
</head>
<body>
  <header>
    <div class="brand">
      <span>Center Console Dev Simulator</span>
      <span class="beta-pill">BETA</span>
    </div>
    <div class="toolbar">
      <select id="game-select" aria-label="Active game">${gameOptions}</select>
      <button id="add-phone" class="primary" type="button">+ Add Phone</button>
      <button id="remove-phone" type="button">- Remove Phone</button>
      <label class="latency-control">
        <span>Simulated Latency: <strong id="latency-value">0ms</strong></span>
        <input id="latency-slider" type="range" min="0" max="400" step="25" value="0" />
      </label>
      <button id="ping-button" type="button">Ping Controllers</button>
      <span id="ping-summary" style="font-size: 0.8rem; font-weight: 800; color: #57534e;"></span>
    </div>
  </header>

  <main class="workspace">
    <section class="panel">
      <div class="panel-header">
        <span>TV Console</span>
        <button id="reload-console" type="button" style="padding: 3px 9px; font-size: 0.74rem;">Reload TV</button>
      </div>
      <iframe id="console-frame" class="console-frame" src="/console/"></iframe>
    </section>

    <section class="panel">
      <div class="panel-header">
        <span>Simulated Phones (<span id="phone-count">2</span>)</span>
        <span style="font-size: 0.74rem; color: #57534e;">Test reconnect &amp; Main Controller failover</span>
      </div>
      <div id="phones-grid" class="phones-grid"></div>
    </section>
  </main>

  <script>
    const consoleFrame = document.getElementById("console-frame");
    const phonesGrid = document.getElementById("phones-grid");
    const phoneCountLabel = document.getElementById("phone-count");
    const gameSelect = document.getElementById("game-select");
    const latencySlider = document.getElementById("latency-slider");
    const latencyValue = document.getElementById("latency-value");
    const pingSummary = document.getElementById("ping-summary");

    let phones = [
      { id: 1, online: true },
      { id: 2, online: true },
    ];
    let nextPhoneId = 3;

    function renderPhones() {
      phoneCountLabel.textContent = String(phones.length);
      phonesGrid.innerHTML = "";
      for (const phone of phones) {
        const card = document.createElement("div");
        card.className = "phone-card";

        const bar = document.createElement("div");
        bar.className = "phone-bar" + (phone.online ? "" : " offline");
        bar.innerHTML = \`<span>Phone #\${phone.id} (\${phone.online ? "Online" : "Disconnected"})</span>\`;

        const toggleButton = document.createElement("button");
        toggleButton.type = "button";
        toggleButton.textContent = phone.online ? "Disconnect" : "Reconnect";
        toggleButton.addEventListener("click", () => {
          phone.online = !phone.online;
          renderPhones();
        });
        bar.appendChild(toggleButton);
        card.appendChild(bar);

        if (phone.online) {
          const iframe = document.createElement("iframe");
          iframe.className = "phone-frame";
          iframe.src = \`/controller/?simPlayer=\${phone.id}&t=\${Date.now()}\`;
          card.appendChild(iframe);
        } else {
          const placeholder = document.createElement("div");
          placeholder.className = "phone-offline-placeholder";
          placeholder.innerHTML = "<div>Phone disconnected.</div><div>Click Reconnect to test automatic state replay &amp; Main Controller handoff.</div>";
          card.appendChild(placeholder);
        }

        phonesGrid.appendChild(card);
      }
    }

    document.getElementById("add-phone").addEventListener("click", () => {
      if (phones.length >= 4) return;
      phones.push({ id: nextPhoneId++, online: true });
      renderPhones();
    });

    document.getElementById("remove-phone").addEventListener("click", () => {
      if (phones.length <= 1) return;
      phones.pop();
      renderPhones();
    });

    document.getElementById("reload-console").addEventListener("click", () => {
      consoleFrame.src = "/console/?t=" + Date.now();
    });

    gameSelect.addEventListener("change", async () => {
      const gameId = gameSelect.value || null;
      await fetch("/api/launcher/select", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gameId }),
      });
      consoleFrame.src = "/console/?t=" + Date.now();
    });

    latencySlider.addEventListener("input", async () => {
      const milliseconds = Number(latencySlider.value);
      latencyValue.textContent = milliseconds + "ms";
      await fetch("/api/dev/latency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ latencyMilliseconds: milliseconds }),
      });
    });

    document.getElementById("ping-button").addEventListener("click", async () => {
      pingSummary.textContent = "Pinging...";
      const response = await fetch("/api/launcher/ping", { method: "POST" });
      const data = await response.json();
      const results = data.results || [];
      if (results.length === 0) {
        pingSummary.textContent = "No controllers connected";
        return;
      }
      pingSummary.textContent = results
        .map((entry) => \`\${entry.name || entry.playerId}: \${entry.roundTripMilliseconds ?? "timeout"}ms\`)
        .join(" · ");
    });

    renderPhones();
  </script>
</body>
</html>`;
}

export async function startDevSimulatorServer(options?: {
  gamesRootDirectory?: string;
  port?: number;
}) {
  const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
  const sdkRootDirectory = fs.existsSync(
    path.join(currentDirectory, "..", "package.json")
  )
    ? path.resolve(currentDirectory, "..")
    : path.resolve(currentDirectory, "..", "..");

  const sdkBuildDirectory = path.join(sdkRootDirectory, "dist");
  const launcherDirectory = path.join(sdkRootDirectory, "launcher");
  const gamesRootDirectory = path.resolve(
    options?.gamesRootDirectory ??
      process.argv[2] ??
      path.resolve(sdkRootDirectory, "../games")
  );
  const port = options?.port ?? Number(process.env.PORT ?? DEFAULT_SIMULATOR_PORT);

  let simulatedLatencyMilliseconds = 0;

  const catalog = new GameCatalog(gamesRootDirectory, {
    excludedGameIds: ["match-tap"],
  });
  const joinUrl = createHttpUrl(getLocalIPAddress(), port);
  const qrCodeSvg = await QRCode.toString(joinUrl, { type: "svg", margin: 1 });

  const hub = new SessionHub({
    disconnectGraceMilliseconds: DEFAULT_DISCONNECT_GRACE_MILLISECONDS,
    isLauncherLobbyActive: () => catalog.isLauncherLobbyActive(),
    getCurrentGameContext: () => catalog.activeGameId,
    onMainControllerReturnToLauncher: () => {
      catalog.selectGame(null);
      hub.reloadAllPlayers(null);
    },
  });

  // Wrap handlePlayerMessage to inject optional simulated one-way latency in dev mode
  const originalHandlePlayerMessage = hub.handlePlayerMessage.bind(hub);
  hub.handlePlayerMessage = (playerId, message, connection) => {
    if (simulatedLatencyMilliseconds <= 0) {
      originalHandlePlayerMessage(playerId, message, connection);
      return;
    }
    setTimeout(() => {
      originalHandlePlayerMessage(playerId, message, connection);
    }, simulatedLatencyMilliseconds);
  };

  const server = createHttpServer({
    catalog,
    hub,
    joinUrl,
    qrCodeSvg,
    sdkRootDirectory,
    sdkBuildDirectory,
    launcherDirectory,
  });

  // Intercept /dev and /api/dev/latency before Express's default handlers
  const existingListeners = server.listeners("request").slice();
  server.removeAllListeners("request");
  server.on("request", (request, response) => {
    const requestUrl = request.url ?? "/";
    if (request.method === "GET" && (requestUrl === "/dev" || requestUrl === "/dev/")) {
      const html = buildDevSimulatorHtml(
        catalog.getLauncherGameSummaries().map((game) => ({
          id: game.id,
          name: game.name,
        }))
      );
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store",
      });
      response.end(html);
      return;
    }

    if (request.method === "POST" && requestUrl === "/api/dev/latency") {
      let body = "";
      request.on("data", (chunk) => {
        body += String(chunk);
      });
      request.on("end", () => {
        try {
          const parsed = JSON.parse(body || "{}") as {
            latencyMilliseconds?: number;
          };
          simulatedLatencyMilliseconds = Math.max(
            0,
            Math.min(2_000, Number(parsed.latencyMilliseconds ?? 0))
          );
        } catch {
          simulatedLatencyMilliseconds = 0;
        }
        response.writeHead(200, { "Content-Type": "application/json" });
        response.end(
          JSON.stringify({ latencyMilliseconds: simulatedLatencyMilliseconds })
        );
      });
      return;
    }

    for (const listener of existingListeners) {
      (listener as (req: typeof request, res: typeof response) => void)(
        request,
        response
      );
    }
  });

  attachWebSocketTransport(server, hub);

  await new Promise<void>((resolve) => {
    server.listen(port, "0.0.0.0", () => resolve());
  });

  console.log(`\nCenter Console Multi-Phone Dev Simulator (Beta)`);
  console.log(`  Simulator UI: http://localhost:${port}/dev/`);
  console.log(`  Console TV:   http://localhost:${port}/console/`);
  console.log(`  Real Phones:  ${joinUrl}\n`);

  return { server, hub, catalog, port };
}

const isExecutedDirectly =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isExecutedDirectly) {
  void startDevSimulatorServer();
}
