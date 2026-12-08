import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  createMockConsole,
  createMockController,
  startTestHost,
} from "./testing.js";
import { escapeHtml } from "./tools/html.js";

function createFixtureGamesDirectory(): string {
  const rootDirectory = fs.mkdtempSync(path.join(os.tmpdir(), "cc-sdk-test-"));
  const gameDirectory = path.join(rootDirectory, "demo-game");
  fs.mkdirSync(path.join(gameDirectory, "console"), { recursive: true });
  fs.mkdirSync(path.join(gameDirectory, "controller"), { recursive: true });
  fs.writeFileSync(
    path.join(gameDirectory, "game.json"),
    JSON.stringify({
      name: "Demo Game",
      minimumPlayers: 2,
      maximumPlayers: 6,
      launcher: {
        icon: "🎲",
        accent: "#f472b6",
        tagline: "A fixture game for SDK tests.",
      },
    })
  );
  fs.writeFileSync(
    path.join(gameDirectory, "console", "index.html"),
    "<h1>Console</h1>"
  );
  fs.writeFileSync(
    path.join(gameDirectory, "controller", "index.html"),
    "<h1>Controller</h1>"
  );
  return rootDirectory;
}

function waitForEvent<T>(
  subscribe: (callback: (value: T) => void) => () => void,
  predicate: (value: T) => boolean,
  description: string,
  timeoutMilliseconds = 2000
): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      unsubscribe();
      reject(
        new Error(
          `Timed out after ${timeoutMilliseconds}ms waiting for ${description}`
        )
      );
    }, timeoutMilliseconds);

    const unsubscribe = subscribe((value) => {
      if (predicate(value)) {
        clearTimeout(timer);
        unsubscribe();
        resolve(value);
      }
    });
  });
}

test("SDK manages player profiles (name) & game metadata", async () => {
  const gamesRootDirectory = createFixtureGamesDirectory();
  const host = await startTestHost(gamesRootDirectory);
  const consoleClient = await createMockConsole({ port: host.port });

  const firstPlayerJoined = waitForEvent(
    (callback) => consoleClient.onPlayerJoin((playerId) => callback(playerId)),
    (playerId) => playerId === "p_alpha",
    "p_alpha join"
  );
  const secondPlayerJoined = waitForEvent(
    (callback) => consoleClient.onPlayerJoin((playerId) => callback(playerId)),
    (playerId) => playerId === "p_beta",
    "p_beta join"
  );

  const firstPlayer = await createMockController({
    playerId: "p_alpha",
    port: host.port,
  });
  const secondPlayer = await createMockController({
    playerId: "p_beta",
    port: host.port,
  });

  try {
    await Promise.all([firstPlayerJoined, secondPlayerJoined]);

    // Launcher exposes extended game.json metadata & serves nosleep.min.js
    const launcherState = await fetch(
      `http://127.0.0.1:${host.port}/api/launcher`
    ).then((response) => response.json());
    assert.equal(launcherState.games.length, 1);
    assert.equal(launcherState.games[0].minimumPlayers, 2);
    assert.equal(launcherState.games[0].maximumPlayers, 6);
    assert.equal(launcherState.games[0].launcher.icon, "🎲");
    assert.equal(launcherState.games[0].launcher.accent, "#f472b6");
    assert.equal(
      launcherState.games[0].launcher.tagline,
      "A fixture game for SDK tests."
    );

    const noSleepResponse = await fetch(
      `http://127.0.0.1:${host.port}/sdk/nosleep.min.js`
    );
    assert.equal(noSleepResponse.status, 200);

    // Name setting syncs to console
    const firstNameChanged = waitForEvent<{ playerId: string; name: string }>(
      (callback) =>
        consoleClient.onPlayerNameChange((playerId, name) =>
          callback({ playerId, name })
        ),
      (event) => event.playerId === "p_alpha" && event.name === "Alice",
      "p_alpha name change"
    );
    const secondNameChanged = waitForEvent<{ playerId: string; name: string }>(
      (callback) =>
        consoleClient.onPlayerNameChange((playerId, name) =>
          callback({ playerId, name })
        ),
      (event) => event.playerId === "p_beta" && event.name === "Bob",
      "p_beta name change"
    );

    firstPlayer.setName("Alice");
    secondPlayer.setName("Bob");
    await Promise.all([firstNameChanged, secondNameChanged]);
    assert.equal(consoleClient.getPlayerName("p_alpha"), "Alice");
    assert.equal(consoleClient.getPlayerName("p_beta"), "Bob");

    // Player leaves -> removed from active players
    const firstPlayerLeft = waitForEvent(
      (callback) =>
        consoleClient.onPlayerLeave((playerId) => callback(playerId)),
      (playerId) => playerId === "p_alpha",
      "p_alpha leave"
    );
    await firstPlayer.close();
    await firstPlayerLeft;
    assert.deepEqual(consoleClient.getPlayers(), ["p_beta"]);
  } finally {
    await firstPlayer.close();
    await secondPlayer.close();
    await consoleClient.close();
    await host.stop();
    fs.rmSync(gamesRootDirectory, { recursive: true, force: true });
  }
});

test("SDK disconnect grace period emits reconnect and delays player_leave", async () => {
  const gamesRootDirectory = createFixtureGamesDirectory();
  const host = await startTestHost(gamesRootDirectory, undefined, {
    disconnectGraceMilliseconds: 180,
  });
  const consoleClient = await createMockConsole({ port: host.port });

  const events: string[] = [];
  consoleClient.onPlayerJoin((id) => events.push(`join:${id}`));
  consoleClient.onPlayerReconnect((id) => events.push(`reconnect:${id}`));
  consoleClient.onPlayerLeave((id) => events.push(`leave:${id}`));

  const mobilePlayerJoined = waitForEvent(
    (callback) => consoleClient.onPlayerJoin((playerId) => callback(playerId)),
    (playerId) => playerId === "p_mobile",
    "p_mobile join"
  );
  const mobileNameSynced = waitForEvent<{ playerId: string; name: string }>(
    (callback) =>
      consoleClient.onPlayerNameChange((playerId, name) =>
        callback({ playerId, name })
      ),
    (event) => event.playerId === "p_mobile" && event.name === "Sam",
    "p_mobile name sync"
  );

  let mobilePlayer = await createMockController({
    playerId: "p_mobile",
    name: "Sam",
    port: host.port,
  });

  try {
    await Promise.all([mobilePlayerJoined, mobileNameSynced]);
    assert.ok(consoleClient.getPlayers().includes("p_mobile"));

    // Brief disconnect -> reconnect within grace window should NOT fire leave
    await mobilePlayer.close();
    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.ok(consoleClient.getPlayers().includes("p_mobile"));
    assert.ok(!events.includes("leave:p_mobile"));

    const mobilePlayerReconnected = waitForEvent(
      (callback) =>
        consoleClient.onPlayerReconnect((playerId) => callback(playerId)),
      (playerId) => playerId === "p_mobile",
      "p_mobile reconnect"
    );
    mobilePlayer = await createMockController({
      playerId: "p_mobile",
      port: host.port,
    });
    await mobilePlayerReconnected;
    assert.ok(events.includes("reconnect:p_mobile"));
    assert.ok(!events.includes("leave:p_mobile"));
    assert.equal(consoleClient.getPlayerName("p_mobile"), "Sam");

    // Closing and waiting past grace window fires leave
    const mobilePlayerLeft = waitForEvent(
      (callback) =>
        consoleClient.onPlayerLeave((playerId) => callback(playerId)),
      (playerId) => playerId === "p_mobile",
      "p_mobile leave"
    );
    await mobilePlayer.close();
    await mobilePlayerLeft;
    assert.ok(events.includes("leave:p_mobile"));
    assert.ok(!consoleClient.getPlayers().includes("p_mobile"));
  } finally {
    await mobilePlayer.close();
    await consoleClient.close();
    await host.stop();
    fs.rmSync(gamesRootDirectory, { recursive: true, force: true });
  }
});

test("SDK exports escapeHtml and serves console/controller modules", async () => {
  assert.equal(
    escapeHtml(`<script>alert("x" & 'y')</script>`),
    "&lt;script&gt;alert(&quot;x&quot; &amp; &#39;y&#39;)&lt;/script&gt;"
  );

  const gamesRootDirectory = createFixtureGamesDirectory();
  const host = await startTestHost(gamesRootDirectory);
  try {
    const htmlResponse = await fetch(
      `http://127.0.0.1:${host.port}/sdk/tools/html.js`
    );
    assert.equal(htmlResponse.status, 200);
    assert.ok((await htmlResponse.text()).includes("escapeHtml"));

    const touchResponse = await fetch(
      `http://127.0.0.1:${host.port}/sdk/controller/touch.js`
    );
    assert.equal(touchResponse.status, 200);
    assert.ok((await touchResponse.text()).includes("preventMobileZoom"));

    const joystickResponse = await fetch(
      `http://127.0.0.1:${host.port}/sdk/controller/components/joystick.js`
    );
    assert.equal(joystickResponse.status, 200);
    assert.ok(
      (await joystickResponse.text()).includes("createVirtualJoystick")
    );

    const audioResponse = await fetch(
      `http://127.0.0.1:${host.port}/sdk/console/audio.js`
    );
    assert.equal(audioResponse.status, 200);
    assert.ok(
      (await audioResponse.text()).includes("createConsoleAudioManager")
    );
  } finally {
    await host.stop();
    fs.rmSync(gamesRootDirectory, { recursive: true, force: true });
  }
});
