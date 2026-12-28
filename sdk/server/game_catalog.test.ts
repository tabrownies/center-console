import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { GameCatalog } from "./game_catalog.js";

function withTemporaryDirectory(run: (rootDirectory: string) => void): void {
  const rootDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "cc-game-catalog-")
  );
  try {
    run(rootDirectory);
  } finally {
    fs.rmSync(rootDirectory, { recursive: true, force: true });
  }
}

function createGameDirectory(
  gamesRootDirectory: string,
  id: string,
  metadata?: Record<string, unknown>
): string {
  const gameDirectory = path.join(gamesRootDirectory, id);
  fs.mkdirSync(path.join(gameDirectory, "console"), { recursive: true });
  fs.mkdirSync(path.join(gameDirectory, "controller"), { recursive: true });
  if (metadata !== undefined) {
    fs.writeFileSync(
      path.join(gameDirectory, "game.json"),
      JSON.stringify(metadata, null, 2)
    );
  }
  return gameDirectory;
}

test("returns empty catalog when games root directory does not exist", () => {
  const missingDirectory = path.join(os.tmpdir(), `cc-missing-${Date.now()}`);
  const catalog = new GameCatalog(missingDirectory);

  assert.deepEqual(catalog.games, []);
  assert.equal(catalog.activeGameId, null);
  assert.equal(catalog.getActiveGame(), null);
  assert.equal(catalog.isLauncherLobbyActive(), true);
  assert.deepEqual(catalog.getLauncherGameSummaries(), []);
});

test("discovers valid game directories, ignores non-games, and sorts by display name", () => {
  withTemporaryDirectory((rootDirectory) => {
    // Non-game files and incomplete directories should be skipped
    fs.writeFileSync(path.join(rootDirectory, "README.md"), "not a game");
    fs.mkdirSync(path.join(rootDirectory, "console-only", "console"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(rootDirectory, "controller-only", "controller"), {
      recursive: true,
    });
    fs.mkdirSync(path.join(rootDirectory, "empty-folder"), { recursive: true });

    // Valid games with folder names out of display-name order
    const alphaGameDirectory = createGameDirectory(rootDirectory, "z-folder", {
      name: "Alpha Game",
    });
    const zebraGameDirectory = createGameDirectory(rootDirectory, "a-folder", {
      name: "Zebra Game",
    });
    const middleGameDirectory = createGameDirectory(
      rootDirectory,
      "middle-game"
    );

    const catalog = new GameCatalog(rootDirectory);

    assert.deepEqual(
      catalog.games.map((game) => ({
        id: game.id,
        name: game.metadata.name,
        directory: game.directory,
      })),
      [
        {
          id: "z-folder",
          name: "Alpha Game",
          directory: alphaGameDirectory,
        },
        {
          id: "middle-game",
          name: "middle-game",
          directory: middleGameDirectory,
        },
        {
          id: "a-folder",
          name: "Zebra Game",
          directory: zebraGameDirectory,
        },
      ]
    );
  });
});

test("falls back to directory name when game.json omits name", () => {
  withTemporaryDirectory((rootDirectory) => {
    createGameDirectory(rootDirectory, "partial-game", { minimumPlayers: 3 });

    const catalog = new GameCatalog(rootDirectory);

    assert.equal(catalog.games.length, 1);
    assert.equal(catalog.games[0].metadata.name, "partial-game");
    assert.equal(catalog.games[0].metadata.minimumPlayers, 3);
  });
});

test("selectGame updates active game, rejects unknown ids, and returns to launcher on null", () => {
  withTemporaryDirectory((rootDirectory) => {
    const tanksDirectory = createGameDirectory(rootDirectory, "tanks", {
      name: "Tabletop Tanks",
    });
    createGameDirectory(rootDirectory, "ghost-mansion", {
      name: "Ghost Mansion",
    });

    const catalog = new GameCatalog(rootDirectory);

    assert.equal(catalog.activeGameId, null);
    assert.equal(catalog.getActiveGame(), null);
    assert.equal(catalog.isLauncherLobbyActive(), true);

    // Selecting a known game activates it
    assert.equal(catalog.selectGame("tanks"), true);
    assert.equal(catalog.activeGameId, "tanks");
    assert.equal(catalog.isLauncherLobbyActive(), false);
    assert.deepEqual(catalog.getActiveGame(), {
      id: "tanks",
      format: "directory",
      directory: tanksDirectory,
      consoleDirectory: path.join(tanksDirectory, "console"),
      controllerDirectory: path.join(tanksDirectory, "controller"),
      consoleEntryFile: path.join(tanksDirectory, "console", "index.html"),
      controllerEntryFile: path.join(
        tanksDirectory,
        "controller",
        "index.html"
      ),
      assetsDirectory: path.join(tanksDirectory, "assets"),
      metadata: { name: "Tabletop Tanks" },
    });

    // Selecting an unknown game returns false without changing current selection
    assert.equal(catalog.selectGame("unknown-game"), false);
    assert.equal(catalog.activeGameId, "tanks");
    assert.equal(catalog.isLauncherLobbyActive(), false);

    // Selecting null returns to the launcher lobby
    assert.equal(catalog.selectGame(null), true);
    assert.equal(catalog.activeGameId, null);
    assert.equal(catalog.getActiveGame(), null);
    assert.equal(catalog.isLauncherLobbyActive(), true);
  });
});

test("getLauncherGameSummaries includes launcher metadata and applies player count defaults", () => {
  withTemporaryDirectory((rootDirectory) => {
    createGameDirectory(rootDirectory, "minimal");
    createGameDirectory(rootDirectory, "full", {
      name: "Full Game",
      minimumPlayers: 1,
      maximumPlayers: 12,
      launcher: {
        icon: "🎲",
        accent: "#f472b6",
        tagline: "All metadata populated.",
      },
    });

    const catalog = new GameCatalog(rootDirectory);

    assert.deepEqual(catalog.getLauncherGameSummaries(), [
      {
        id: "full",
        name: "Full Game",
        version: "0.1.0",
        format: "directory",
        minimumPlayers: 1,
        maximumPlayers: 12,
        maximumLatencyMilliseconds: undefined,
        launcher: {
          icon: "🎲",
          accent: "#f472b6",
          tagline: "All metadata populated.",
        },
      },
      {
        id: "minimal",
        name: "minimal",
        version: "0.1.0",
        format: "directory",
        minimumPlayers: 2,
        maximumPlayers: 8,
        maximumLatencyMilliseconds: undefined,
        launcher: undefined,
      },
    ]);
  });
});

test("discovers bundled games and respects excludedGameIds", () => {
  withTemporaryDirectory((rootDirectory) => {
    const bundledDirectory = path.join(rootDirectory, "bundled-game");
    fs.mkdirSync(bundledDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(bundledDirectory, "console.html"),
      "<html></html>"
    );
    fs.writeFileSync(
      path.join(bundledDirectory, "controller.html"),
      "<html></html>"
    );
    fs.writeFileSync(
      path.join(bundledDirectory, "game.json"),
      JSON.stringify({
        name: "Bundled Game",
        version: "1.2.0",
        maximumLatencyMilliseconds: 90,
      })
    );
    createGameDirectory(rootDirectory, "match-tap", { name: "Match Tap" });

    const catalog = new GameCatalog(rootDirectory, {
      excludedGameIds: ["match-tap"],
    });
    assert.equal(catalog.games.length, 1);
    assert.equal(catalog.games[0].id, "bundled-game");
    assert.equal(catalog.games[0].format, "bundled");
    assert.equal(
      catalog.getLauncherGameSummaries()[0].maximumLatencyMilliseconds,
      90
    );
  });
});
