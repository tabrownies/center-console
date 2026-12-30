import assert from "node:assert/strict";
import test from "node:test";
import { SessionHub, type ClientConnection } from "./server/session_hub.js";
import { createConsoleGameStorage } from "./console/storage.js";
import { buildDevSimulatorHtml } from "./tools/dev_simulator.js";

function createMockConnection() {
  const sent: unknown[] = [];
  let open = true;
  const connection: ClientConnection = {
    isOpen: () => open,
    sendRaw: (serialized: string) => {
      sent.push(JSON.parse(serialized));
    },
    close: () => {
      open = false;
    },
  };
  return { connection, sent };
}

test("SessionHub assigns Main Controller to first player, fails over on leave, and authorizes return_to_launcher", () => {
  const launcherReturns: string[] = [];
  const hub = new SessionHub({
    disconnectGraceMilliseconds: 0,
    isLauncherLobbyActive: () => false,
    getCurrentGameContext: () => "water-balloon-brawl",
    onMainControllerReturnToLauncher: (playerId) => {
      launcherReturns.push(playerId);
    },
  });

  const consoleMock = createMockConnection();
  const playerOne = createMockConnection();
  const playerTwo = createMockConnection();

  hub.connectConsole(consoleMock.connection);
  hub.connectPlayer("p_one", playerOne.connection);
  hub.connectPlayer("p_two", playerTwo.connection);

  assert.equal(hub.getMainControllerPlayerId(), "p_one");

  // Non-main controller cannot trigger return_to_launcher
  hub.handlePlayerMessage("p_two", { kind: "return_to_launcher" });
  assert.deepEqual(launcherReturns, []);

  // Main controller can trigger return_to_launcher
  hub.handlePlayerMessage("p_one", { kind: "return_to_launcher" });
  assert.deepEqual(launcherReturns, ["p_one"]);

  // Disconnecting player one transfers Main Controller to player two
  hub.disconnectPlayer("p_one", playerOne.connection);
  assert.equal(hub.getMainControllerPlayerId(), "p_two");

  // Now player two is authorized
  hub.handlePlayerMessage("p_two", { kind: "return_to_launcher" });
  assert.deepEqual(launcherReturns, ["p_one", "p_two"]);
});

test("SessionHub enforces Main Controller authorization on main_controller_message", () => {
  const hub = new SessionHub({
    disconnectGraceMilliseconds: 0,
    isLauncherLobbyActive: () => false,
    getCurrentGameContext: () => "sumo-penguins",
  });

  const consoleMock = createMockConnection();
  const playerOne = createMockConnection();
  const playerTwo = createMockConnection();

  hub.connectConsole(consoleMock.connection);
  hub.connectPlayer("p_one", playerOne.connection);
  hub.connectPlayer("p_two", playerTwo.connection);

  // Non-main controller message is dropped
  hub.handlePlayerMessage("p_two", {
    kind: "main_controller_message",
    payload: { type: "host_start_game" },
  });
  const forwardedBefore = consoleMock.sent.filter(
    (entry) => (entry as { kind?: string }).kind === "main_controller_message"
  );
  assert.deepEqual(forwardedBefore, []);

  // Main controller message is forwarded with playerId
  hub.handlePlayerMessage("p_one", {
    kind: "main_controller_message",
    payload: { type: "host_start_game" },
  });
  const forwardedAfter = consoleMock.sent.filter(
    (entry) => (entry as { kind?: string }).kind === "main_controller_message"
  );
  assert.deepEqual(forwardedAfter, [
    {
      kind: "main_controller_message",
      playerId: "p_one",
      payload: { type: "host_start_game" },
    },
  ]);

  // After failover, player two is authorized
  hub.disconnectPlayer("p_one", playerOne.connection);
  hub.handlePlayerMessage("p_two", {
    kind: "main_controller_message",
    payload: { type: "host_select_map", mapId: "iceberg" },
  });
  const forwardedAfterFailover = consoleMock.sent.filter(
    (entry) => (entry as { kind?: string }).kind === "main_controller_message"
  );
  assert.equal(forwardedAfterFailover.length, 2);
  assert.deepEqual(forwardedAfterFailover[1], {
    kind: "main_controller_message",
    playerId: "p_two",
    payload: { type: "host_select_map", mapId: "iceberg" },
  });
});

test("createConsoleGameStorage isolates keys per game in fallback mode", async () => {
  let activeGameId = "cut-the-wire";
  const storage = createConsoleGameStorage({
    bridgeMode: false,
    getGameId: () => activeGameId,
    postToShell: () => {},
  });

  await storage.set("highScore", 420);
  assert.equal(await storage.get<number>("highScore"), 420);
  assert.deepEqual(await storage.list(), ["highScore"]);

  activeGameId = "picture-this";
  assert.equal(await storage.get<number>("highScore"), null);
  await storage.set("rounds", 5);
  assert.deepEqual(await storage.list(), ["rounds"]);

  await storage.delete("rounds");
  assert.deepEqual(await storage.list(), []);
});

test("buildDevSimulatorHtml includes Beta header and game options", () => {
  const html = buildDevSimulatorHtml([
    { id: "water-balloon-brawl", name: "Water Balloon Brawl" },
  ]);
  assert.match(html, /BETA/);
  assert.match(html, /Water Balloon Brawl/);
  assert.match(html, /Simulated Latency/);
});

test("SessionHub FIFO overflow queue queues overflow players, promotes on leave, and clears on return to launcher", () => {
  let maximumPlayers: number | null = 2;
  let activeGameId: string | null = "chicken-chase";
  const selectedGames: string[] = [];

  const hub = new SessionHub({
    disconnectGraceMilliseconds: 0,
    isLauncherLobbyActive: () => activeGameId === null,
    getCurrentGameContext: () => activeGameId,
    getCurrentGameMaximumPlayers: () => maximumPlayers,
    onSelectGame: (gameId) => {
      selectedGames.push(gameId);
    },
  });

  const consoleMock = createMockConnection();
  const playerOne = createMockConnection();
  const playerTwo = createMockConnection();
  const playerThree = createMockConnection();
  const playerFour = createMockConnection();

  hub.connectConsole(consoleMock.connection);
  hub.connectPlayer("p_one", playerOne.connection);
  hub.connectPlayer("p_two", playerTwo.connection);
  hub.connectPlayer("p_three", playerThree.connection);
  hub.connectPlayer("p_four", playerFour.connection);

  // Players 3 and 4 are queued in FIFO order and NOT emitted as player_join
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_three", "p_four"]);
  const joinEvents = consoleMock.sent.filter(
    (entry) => (entry as { kind?: string }).kind === "player_join"
  ) as { playerId: string }[];
  assert.deepEqual(
    joinEvents.map((entry) => entry.playerId),
    ["p_one", "p_two"]
  );

  const playerThreeQueueMessages = playerThree.sent.filter(
    (entry) => (entry as { kind?: string }).kind === "queue_status"
  ) as { queued: boolean; position?: number; totalQueued?: number }[];
  assert.equal(playerThreeQueueMessages.at(-1)?.queued, true);
  assert.equal(playerThreeQueueMessages.at(-1)?.position, 1);
  assert.equal(playerThreeQueueMessages.at(-1)?.totalQueued, 2);

  // When player two leaves, player three is promoted automatically and player four moves to #1
  hub.disconnectPlayer("p_two", playerTwo.connection);
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_four"]);

  const playerThreeLatestQueue = playerThree.sent
    .filter((entry) => (entry as { kind?: string }).kind === "queue_status")
    .at(-1) as { queued: boolean };
  assert.equal(playerThreeLatestQueue.queued, false);

  const playerFourLatestQueue = playerFour.sent
    .filter((entry) => (entry as { kind?: string }).kind === "queue_status")
    .at(-1) as { queued: boolean; position?: number };
  assert.equal(playerFourLatestQueue.queued, true);
  assert.equal(playerFourLatestQueue.position, 1);

  const joinEventsAfterPromote = consoleMock.sent.filter(
    (entry) => (entry as { kind?: string }).kind === "player_join"
  ) as { playerId: string }[];
  assert.deepEqual(
    joinEventsAfterPromote.map((entry) => entry.playerId),
    ["p_one", "p_two", "p_three"]
  );

  // Returning to launcher promotes all remaining queued players back to active
  activeGameId = null;
  maximumPlayers = null;
  hub.syncGameCapacity();
  assert.deepEqual(hub.getQueuedPlayerIds(), []);

  const playerFourUnqueued = playerFour.sent
    .filter((entry) => (entry as { kind?: string }).kind === "queue_status")
    .at(-1) as { queued: boolean };
  assert.equal(playerFourUnqueued.queued, false);

  // Main Controller can select a game from the launcher; non-main cannot
  hub.handlePlayerMessage("p_three", {
    kind: "launcher_select_game",
    gameId: "tanks",
  });
  assert.deepEqual(selectedGames, []);

  hub.handlePlayerMessage("p_one", {
    kind: "launcher_select_game",
    gameId: "tanks",
  });
  assert.deepEqual(selectedGames, ["tanks"]);
});

test("SessionHub setQueuePolicy locked reserves disconnected seats and open promotes queued players", () => {
  const hub = new SessionHub({
    disconnectGraceMilliseconds: 0,
    isLauncherLobbyActive: () => false,
    getCurrentGameContext: () => "water-balloon-brawl",
    getCurrentGameMaximumPlayers: () => 2,
  });

  const consoleMock = createMockConnection();
  const playerOne = createMockConnection();
  const playerTwo = createMockConnection();
  const playerThree = createMockConnection();
  const playerFour = createMockConnection();

  hub.connectConsole(consoleMock.connection);
  hub.connectPlayer("p_one", playerOne.connection);
  hub.connectPlayer("p_two", playerTwo.connection);
  hub.connectPlayer("p_three", playerThree.connection);

  // Lock queue during active match
  hub.handleConsoleMessage({ kind: "set_queue_policy", policy: "locked" });
  assert.equal(hub.getQueuePolicy(), "locked");

  // Player two disconnects past grace: seat is reserved, player three is NOT promoted
  hub.disconnectPlayer("p_two", playerTwo.connection);
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_three"]);

  // A brand new player four must still be queued (cannot steal player two's reserved seat)
  hub.connectPlayer("p_four", playerFour.connection);
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_three", "p_four"]);

  // Player two reconnects and reclaims their reserved active seat directly
  const playerTwoReconnect = createMockConnection();
  hub.connectPlayer("p_two", playerTwoReconnect.connection);
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_three", "p_four"]);
  const playerTwoQueueStatus = playerTwoReconnect.sent
    .filter((entry) => (entry as { kind?: string }).kind === "queue_status")
    .at(-1) as { queued: boolean };
  assert.equal(playerTwoQueueStatus.queued, false);
  const latestJoinEvent = consoleMock.sent
    .filter((entry) => (entry as { kind?: string }).kind === "player_join")
    .at(-1) as { playerId: string };
  assert.equal(latestJoinEvent.playerId, "p_two");

  // Player two disconnects again while locked, then console opens queue -> player three promoted!
  hub.disconnectPlayer("p_two", playerTwoReconnect.connection);
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_three", "p_four"]);

  hub.handleConsoleMessage({ kind: "set_queue_policy", policy: "open" });
  assert.equal(hub.getQueuePolicy(), "open");
  assert.deepEqual(hub.getQueuedPlayerIds(), ["p_four"]);

  const playerThreePromoted = playerThree.sent
    .filter((entry) => (entry as { kind?: string }).kind === "queue_status")
    .at(-1) as { queued: boolean };
  assert.equal(playerThreePromoted.queued, false);

  const playerFourUpdated = playerFour.sent
    .filter((entry) => (entry as { kind?: string }).kind === "queue_status")
    .at(-1) as { queued: boolean; position?: number };
  assert.equal(playerFourUpdated.queued, true);
  assert.equal(playerFourUpdated.position, 1);
});

test("SessionHub controller_ready resyncs player state without dropping connection and disconnectAllPlayers clears session", () => {
  let activeGameId: string | null = "blufftionary";
  const hub = new SessionHub({
    disconnectGraceMilliseconds: 5_000,
    isLauncherLobbyActive: () => activeGameId === null,
    getCurrentGameContext: () => activeGameId,
    getCurrentGameMaximumPlayers: () => 8,
  });

  const consoleMock = createMockConnection();
  hub.connectConsole(consoleMock.connection);

  const playerMock = createMockConnection();
  hub.connectPlayer("p_remote", playerMock.connection);
  hub.handlePlayerMessage(
    "p_remote",
    { kind: "set_name", name: "Alice" },
    playerMock.connection
  );

  playerMock.sent.length = 0;
  consoleMock.sent.length = 0;

  // Simulate Pro controller shell swapping iframes without closing WebSocket
  hub.handlePlayerMessage(
    "p_remote",
    { kind: "controller_ready" },
    playerMock.connection
  );

  const sentKinds = playerMock.sent.map(
    (entry) => (entry as { kind?: string }).kind
  );
  assert.ok(sentKinds.includes("game_context"));
  assert.ok(sentKinds.includes("player_profile"));
  assert.ok(sentKinds.includes("console_status"));
  assert.ok(sentKinds.includes("queue_status"));
  assert.ok(sentKinds.includes("main_controller"));

  const consoleReconnect = consoleMock.sent.find(
    (entry) =>
      (entry as { kind?: string; playerId?: string }).kind ===
        "player_reconnect" &&
      (entry as { playerId?: string }).playerId === "p_remote"
  );
  assert.ok(
    consoleReconnect,
    "controller_ready should trigger player_reconnect so console replays state sync"
  );

  // Switching transport mode disconnects all players cleanly
  consoleMock.sent.length = 0;
  hub.disconnectAllPlayers();
  assert.equal(playerMock.connection.isOpen(), false);
  assert.equal(hub.getMainControllerPlayerId(), null);
  assert.ok(
    consoleMock.sent.some(
      (entry) =>
        (entry as { kind?: string; playerId?: string }).kind ===
          "player_leave" &&
        (entry as { playerId?: string }).playerId === "p_remote"
    )
  );
});
