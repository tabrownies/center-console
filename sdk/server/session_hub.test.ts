import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { WebSocket } from "ws";
import { GameCatalog } from "./game_catalog.js";
import { createHttpServer } from "./http_server.js";
import {
  MODE_SWITCHED_CLOSE_CODE,
  MODE_SWITCHED_CLOSE_REASON,
  SessionHub,
  type ClientConnection,
} from "./session_hub.js";
import { attachWebSocketTransport } from "./websocket_transport.js";

function createFakeConnection() {
  let open = true;
  const sentMessages: Array<Record<string, unknown>> = [];
  const closeCalls: Array<{ code?: number; reason?: string }> = [];

  const connection: ClientConnection = {
    isOpen: () => open,
    sendRaw: (serialized: string) => {
      if (open) {
        sentMessages.push(JSON.parse(serialized) as Record<string, unknown>);
      }
    },
    close: (code?: number, reason?: string) => {
      open = false;
      closeCalls.push({ code, reason });
    },
  };

  return { connection, sentMessages, closeCalls };
}

test("SessionHub.disconnectAllPlayers clears players, names, queue, and closes with mode_switched", () => {
  let launcherActive = true;
  const hub = new SessionHub({
    disconnectGraceMilliseconds: 5_000,
    isLauncherLobbyActive: () => launcherActive,
    getCurrentGameContext: () => null,
    getCurrentGameMaximumPlayers: () => 2,
  });

  const consoleClient = createFakeConnection();
  hub.connectConsole(consoleClient.connection);

  const playerOne = createFakeConnection();
  const playerTwo = createFakeConnection();
  const playerThreeQueued = createFakeConnection();

  hub.connectPlayer("p_one", playerOne.connection);
  hub.handlePlayerMessage("p_one", { kind: "set_name", name: "Alice" });
  hub.connectPlayer("p_two", playerTwo.connection);
  hub.handlePlayerMessage("p_two", { kind: "set_name", name: "Bob" });
  hub.connectPlayer("p_three", playerThreeQueued.connection);
  hub.handlePlayerMessage("p_three", { kind: "set_name", name: "Charlie" });

  assert.equal(hub.getConnectedRoster().length, 2);
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_three"]);
  assert.equal(hub.getMainControllerPlayerId(), "p_one");

  hub.disconnectAllPlayers();

  assert.equal(hub.getConnectedRoster().length, 0);
  assert.deepEqual(hub.getQueuedPlayerIds(), []);
  assert.equal(hub.getMainControllerPlayerId(), null);

  assert.deepEqual(playerOne.closeCalls, [
    { code: MODE_SWITCHED_CLOSE_CODE, reason: MODE_SWITCHED_CLOSE_REASON },
  ]);
  assert.deepEqual(playerTwo.closeCalls, [
    { code: MODE_SWITCHED_CLOSE_CODE, reason: MODE_SWITCHED_CLOSE_REASON },
  ]);
  assert.deepEqual(playerThreeQueued.closeCalls, [
    { code: MODE_SWITCHED_CLOSE_CODE, reason: MODE_SWITCHED_CLOSE_REASON },
  ]);

  const leaveMessages = consoleClient.sentMessages.filter(
    (message) => message.kind === "player_leave"
  );
  assert.deepEqual(
    leaveMessages.map((message) => message.playerId).sort(),
    ["p_one", "p_two"]
  );

  // Reconnecting with the same playerId after disconnectAllPlayers must NOT carry over the cleared name
  launcherActive = false;
  const rejoiningPlayer = createFakeConnection();
  hub.connectPlayer("p_one", rejoiningPlayer.connection);
  const profileMessage = rejoiningPlayer.sentMessages.find(
    (message) => message.kind === "player_profile"
  );
  assert.deepEqual(profileMessage, { kind: "player_profile", name: null });
});

test("allowPlayerConnections rejects LAN WebSocket and HTTP fallback player connections with 4001 / 409", async () => {
  const gamesRootDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "cc-hub-mode-test-")
  );
  const catalog = new GameCatalog(gamesRootDirectory);
  const hub = new SessionHub({
    disconnectGraceMilliseconds: 0,
    isLauncherLobbyActive: () => true,
    getCurrentGameContext: () => null,
  });

  let allowPlayers = true;
  const server = createHttpServer({
    catalog,
    hub,
    joinUrl: "http://127.0.0.1:0",
    qrCodeSvg: "<svg></svg>",
    sdkRootDirectory: path.resolve(import.meta.dirname, ".."),
    sdkBuildDirectory: path.resolve(import.meta.dirname, "..", "dist"),
    launcherDirectory: path.resolve(import.meta.dirname, "..", "launcher"),
    allowPlayerConnections: () => allowPlayers,
  });
  const websocketServer = attachWebSocketTransport(server, hub, {
    allowPlayerConnections: () => allowPlayers,
  });

  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;

  try {
    // 1. While allowed, a player WebSocket connects and registers
    const connectedSocket = new WebSocket(
      `ws://127.0.0.1:${port}/ws?role=player&id=p_lan`
    );
    await new Promise<void>((resolve, reject) => {
      connectedSocket.once("open", () => resolve());
      connectedSocket.once("error", reject);
    });
    connectedSocket.send(JSON.stringify({ kind: "set_name", name: "Dana" }));
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(hub.getConnectedRoster().length, 1);

    // 2. Switch mode: disallow LAN players and disconnect everyone
    const existingSocketClosed = new Promise<{ code: number; reason: string }>(
      (resolve) => {
        connectedSocket.once("close", (code, reasonBuffer) => {
          resolve({ code, reason: reasonBuffer.toString("utf8") });
        });
      }
    );

    allowPlayers = false;
    hub.disconnectAllPlayers();

    const closedDetails = await existingSocketClosed;
    assert.equal(closedDetails.code, MODE_SWITCHED_CLOSE_CODE);
    assert.equal(closedDetails.reason, MODE_SWITCHED_CLOSE_REASON);
    assert.equal(hub.getConnectedRoster().length, 0);

    // 3. New LAN WebSocket player connection is immediately rejected with 4001 / mode_switched
    const rejectedSocket = new WebSocket(
      `ws://127.0.0.1:${port}/ws?role=player&id=p_rejoin`
    );
    const rejectedDetails = await new Promise<{ code: number; reason: string }>(
      (resolve, reject) => {
        rejectedSocket.once("close", (code, reasonBuffer) => {
          resolve({ code, reason: reasonBuffer.toString("utf8") });
        });
        rejectedSocket.once("error", reject);
      }
    );
    assert.equal(rejectedDetails.code, MODE_SWITCHED_CLOSE_CODE);
    assert.equal(rejectedDetails.reason, MODE_SWITCHED_CLOSE_REASON);
    assert.equal(hub.getConnectedRoster().length, 0);

    // 4. HTTP fallback SSE and POST endpoints return HTTP 409 { error: "mode_switched" }
    const sseResponse = await fetch(`http://127.0.0.1:${port}/sse?id=p_rejoin`);
    assert.equal(sseResponse.status, 409);
    assert.deepEqual(await sseResponse.json(), {
      error: MODE_SWITCHED_CLOSE_REASON,
    });

    const postResponse = await fetch(
      `http://127.0.0.1:${port}/api/player/send`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          playerId: "p_rejoin",
          message: { kind: "ping" },
        }),
      }
    );
    assert.equal(postResponse.status, 409);
    assert.deepEqual(await postResponse.json(), {
      error: MODE_SWITCHED_CLOSE_REASON,
    });
  } finally {
    await new Promise<void>((resolve) => websocketServer.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(gamesRootDirectory, { recursive: true, force: true });
  }
});
