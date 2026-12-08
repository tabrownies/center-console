import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import {
  createMockConsole,
  createMockController,
  startTestHost,
} from "../../sdk/dist/testing.js";

const gameDirectory = path.resolve(import.meta.dirname);
const gamesRoot = path.resolve(gameDirectory, "..");

test("Ghost Mansion host serves console, controller, and QR code", async () => {
  const host = await startTestHost(gamesRoot);
  try {
    const sel = await fetch(`http://127.0.0.1:${host.port}/api/launcher/select`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ gameId: "ghost-mansion" }),
    });
    assert.equal(sel.status, 200);

    const consoleResponse = await fetch(host.consoleUrl);
    assert.equal(consoleResponse.status, 200);

    const controllerResponse = await fetch(host.controllerUrl);
    assert.equal(controllerResponse.status, 200);

    const qrResponse = await fetch(`http://127.0.0.1:${host.port}/qr.svg`);
    assert.equal(qrResponse.status, 200);
    const qrBody = await qrResponse.text();
    assert.ok(qrBody.includes("<svg"));
  } finally {
    await host.stop();
  }
});

test("Spoofed controllers connect, stream sticks/buttons, and exchange messages", async () => {
  const host = await startTestHost(gamesRoot);
  const consoleClient = await createMockConsole({ port: host.port });

  const joinedPlayers = [];
  const leftPlayers = [];
  const buttonDownEvents = [];

  consoleClient.onPlayerJoin((playerId) => joinedPlayers.push(playerId));
  consoleClient.onPlayerLeave((playerId) => leftPlayers.push(playerId));
  consoleClient.onButtonDown((playerId, button) =>
    buttonDownEvents.push({ playerId, button })
  );

  const playerOne = await createMockController({
    playerId: "player_1",
    port: host.port,
  });
  const playerTwo = await createMockController({
    playerId: "player_2",
    port: host.port,
  });

  try {
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(joinedPlayers.sort(), ["player_1", "player_2"]);
    assert.equal(consoleClient.getPlayers().length, 2);

    // Stream joystick & flashlight button from player_1
    playerOne.setStick("left", 0.75, -0.5);
    playerOne.setButton("a", true);
    await new Promise((resolve) => setTimeout(resolve, 50));

    assert.deepEqual(consoleClient.getStick("player_1", "left"), {
      x: 0.75,
      y: -0.5,
    });
    assert.equal(consoleClient.isButtonDown("player_1", "a"), true);
    assert.deepEqual(buttonDownEvents, [{ playerId: "player_1", button: "a" }]);

    // Send private state from console to player_2
    const nextMessagePromise = playerTwo.waitForMessage();
    consoleClient.send("player_2", { role: "ghost", phase: "playing" });
    const received = await nextMessagePromise;
    assert.deepEqual(received, { role: "ghost", phase: "playing" });

    // Disconnect player_1 and verify leave event
    await playerOne.close();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.deepEqual(leftPlayers, ["player_1"]);
    assert.deepEqual(consoleClient.getPlayers(), ["player_2"]);
  } finally {
    await playerOne.close();
    await playerTwo.close();
    await consoleClient.close();
    await host.stop();
  }
});
