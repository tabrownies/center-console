import fs from "node:fs";
import path from "node:path";
import type { GameMetadata } from "../protocol.js";

const CONSOLE_DIRECTORY_NAME = "console";
const CONTROLLER_DIRECTORY_NAME = "controller";
const ASSETS_DIRECTORY_NAME = "assets";
const METADATA_FILE_NAME = "game.json";
const DEFAULT_MINIMUM_PLAYERS = 2;
const DEFAULT_MAXIMUM_PLAYERS = 8;

export interface InstalledGame {
  id: string;
  directory: string;
  consoleDirectory: string;
  controllerDirectory: string;
  assetsDirectory: string;
  metadata: GameMetadata;
}

function readGameMetadata(gameDirectory: string): GameMetadata {
  let metadata: GameMetadata = { name: path.basename(gameDirectory) };
  const metadataPath = path.join(gameDirectory, METADATA_FILE_NAME);
  if (fs.existsSync(metadataPath)) {
    metadata = {
      ...metadata,
      ...JSON.parse(fs.readFileSync(metadataPath, "utf8")),
    };
  }
  return metadata;
}

function isGameDirectory(directory: string): boolean {
  return (
    fs.existsSync(path.join(directory, CONSOLE_DIRECTORY_NAME)) &&
    fs.existsSync(path.join(directory, CONTROLLER_DIRECTORY_NAME))
  );
}

function discoverGames(gamesRootDirectory: string): InstalledGame[] {
  if (!fs.existsSync(gamesRootDirectory)) return [];
  const entries = fs.readdirSync(gamesRootDirectory, { withFileTypes: true });
  const games: InstalledGame[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory()) continue;
    const directory = path.join(gamesRootDirectory, entry.name);
    if (!isGameDirectory(directory)) continue;
    games.push({
      id: entry.name,
      directory,
      consoleDirectory: path.join(directory, CONSOLE_DIRECTORY_NAME),
      controllerDirectory: path.join(directory, CONTROLLER_DIRECTORY_NAME),
      assetsDirectory: path.join(directory, ASSETS_DIRECTORY_NAME),
      metadata: readGameMetadata(directory),
    });
  }
  return games.sort((firstGame, secondGame) =>
    firstGame.metadata.name.localeCompare(secondGame.metadata.name)
  );
}

export class GameCatalog {
  readonly games: readonly InstalledGame[];
  private currentActiveGameId: string | null = null;

  constructor(gamesRootDirectory: string) {
    this.games = discoverGames(gamesRootDirectory);
  }

  get activeGameId(): string | null {
    return this.currentActiveGameId;
  }

  getActiveGame(): InstalledGame | null {
    if (!this.currentActiveGameId) return null;
    return (
      this.games.find((game) => game.id === this.currentActiveGameId) ?? null
    );
  }

  isLauncherLobbyActive(): boolean {
    return this.currentActiveGameId === null;
  }

  selectGame(selectedGameId: string | null): boolean {
    if (
      selectedGameId !== null &&
      !this.games.some((game) => game.id === selectedGameId)
    ) {
      return false;
    }
    this.currentActiveGameId = selectedGameId;
    return true;
  }

  getLauncherGameSummaries() {
    return this.games.map((game) => ({
      id: game.id,
      name: game.metadata.name,
      minimumPlayers: game.metadata.minimumPlayers ?? DEFAULT_MINIMUM_PLAYERS,
      maximumPlayers: game.metadata.maximumPlayers ?? DEFAULT_MAXIMUM_PLAYERS,
      launcher: game.metadata.launcher,
    }));
  }
}
