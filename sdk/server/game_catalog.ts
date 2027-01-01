import fs from "node:fs";
import path from "node:path";
import type { GameMetadata } from "../protocol.js";

const CONSOLE_DIRECTORY_NAME = "console";
const CONTROLLER_DIRECTORY_NAME = "controller";
const CONSOLE_BUNDLE_FILE_NAME = "console.html";
const CONTROLLER_BUNDLE_FILE_NAME = "controller.html";
const ASSETS_DIRECTORY_NAME = "assets";
const METADATA_FILE_NAME = "game.json";
const DEFAULT_MINIMUM_PLAYERS = 2;
const DEFAULT_MAXIMUM_PLAYERS = 8;
const DEFAULT_GAME_VERSION = "0.1.0";

export type GamePackagingFormat = "directory" | "bundled";

export interface InstalledGame {
  id: string;
  format: GamePackagingFormat;
  directory: string;
  consoleDirectory: string;
  controllerDirectory: string;
  consoleEntryFile: string;
  controllerEntryFile: string;
  assetsDirectory: string;
  metadata: GameMetadata;
}

export interface GameCatalogOptions {
  excludedGameIds?: Iterable<string>;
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

function detectGameFormat(directory: string): GamePackagingFormat | null {
  const hasBundledFiles =
    fs.existsSync(path.join(directory, CONSOLE_BUNDLE_FILE_NAME)) &&
    fs.existsSync(path.join(directory, CONTROLLER_BUNDLE_FILE_NAME));
  if (hasBundledFiles) return "bundled";

  const hasSourceDirectories =
    fs.existsSync(path.join(directory, CONSOLE_DIRECTORY_NAME)) &&
    fs.existsSync(path.join(directory, CONTROLLER_DIRECTORY_NAME));
  if (hasSourceDirectories) return "directory";

  return null;
}

function discoverGames(
  gamesRootDirectories: string[],
  excludedGameIds: Set<string>
): InstalledGame[] {
  const byId = new Map<string, InstalledGame>();

  for (const gamesRootDirectory of gamesRootDirectories) {
    if (!fs.existsSync(gamesRootDirectory)) continue;
    const entries = fs.readdirSync(gamesRootDirectory, { withFileTypes: true });
    for (const entry of entries) {
      if (!entry.isDirectory()) continue;
      if (excludedGameIds.has(entry.name)) continue;

      const directory = path.join(gamesRootDirectory, entry.name);
      const format = detectGameFormat(directory);
      if (!format) continue;

      const isBundled = format === "bundled";
      byId.set(entry.name, {
        id: entry.name,
        format,
        directory,
        consoleDirectory: isBundled
          ? directory
          : path.join(directory, CONSOLE_DIRECTORY_NAME),
        controllerDirectory: isBundled
          ? directory
          : path.join(directory, CONTROLLER_DIRECTORY_NAME),
        consoleEntryFile: isBundled
          ? path.join(directory, CONSOLE_BUNDLE_FILE_NAME)
          : path.join(directory, CONSOLE_DIRECTORY_NAME, "index.html"),
        controllerEntryFile: isBundled
          ? path.join(directory, CONTROLLER_BUNDLE_FILE_NAME)
          : path.join(directory, CONTROLLER_DIRECTORY_NAME, "index.html"),
        assetsDirectory: path.join(directory, ASSETS_DIRECTORY_NAME),
        metadata: readGameMetadata(directory),
      });
    }
  }

  return Array.from(byId.values()).sort((firstGame, secondGame) =>
    firstGame.metadata.name.localeCompare(secondGame.metadata.name)
  );
}

export class GameCatalog {
  private readonly gamesRootDirectories: string[];
  private readonly excludedGameIds: Set<string>;
  private discoveredGames: InstalledGame[];
  private currentActiveGameId: string | null = null;

  constructor(
    gamesRootDirectory: string | string[],
    options: GameCatalogOptions = {}
  ) {
    this.gamesRootDirectories = Array.isArray(gamesRootDirectory)
      ? gamesRootDirectory
      : [gamesRootDirectory];
    this.excludedGameIds = new Set(options.excludedGameIds ?? []);
    this.discoveredGames = discoverGames(
      this.gamesRootDirectories,
      this.excludedGameIds
    );
  }

  get games(): readonly InstalledGame[] {
    return this.discoveredGames;
  }

  get activeGameId(): string | null {
    return this.currentActiveGameId;
  }

  reload(): readonly InstalledGame[] {
    this.discoveredGames = discoverGames(
      this.gamesRootDirectories,
      this.excludedGameIds
    );
    if (
      this.currentActiveGameId &&
      !this.discoveredGames.some((game) => game.id === this.currentActiveGameId)
    ) {
      this.currentActiveGameId = null;
    }
    return this.discoveredGames;
  }

  getActiveGame(): InstalledGame | null {
    if (!this.currentActiveGameId) return null;
    return (
      this.discoveredGames.find(
        (game) => game.id === this.currentActiveGameId
      ) ?? null
    );
  }

  isLauncherLobbyActive(): boolean {
    return this.currentActiveGameId === null;
  }

  selectGame(selectedGameId: string | null): boolean {
    if (
      selectedGameId !== null &&
      !this.discoveredGames.some((game) => game.id === selectedGameId)
    ) {
      return false;
    }
    this.currentActiveGameId = selectedGameId;
    return true;
  }

  getLauncherGameSummaries() {
    return this.discoveredGames.map((game) => ({
      id: game.id,
      name: game.metadata.name,
      version: game.metadata.version ?? DEFAULT_GAME_VERSION,
      format: game.format,
      minimumPlayers: game.metadata.minimumPlayers ?? DEFAULT_MINIMUM_PLAYERS,
      maximumPlayers: game.metadata.maximumPlayers ?? DEFAULT_MAXIMUM_PLAYERS,
      ...(typeof game.metadata.proMaximumPlayers === "number"
        ? { proMaximumPlayers: game.metadata.proMaximumPlayers }
        : {}),
      maximumLatencyMilliseconds: game.metadata.maximumLatencyMilliseconds,
      launcher: game.metadata.launcher,
    }));
  }
}
