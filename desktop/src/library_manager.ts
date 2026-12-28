import fs from "node:fs";
import path from "node:path";

export interface StoreGameBundleDownload {
  gameId: string;
  version: string;
  manifestUrl: string;
  consoleHtmlUrl: string;
  controllerHtmlUrl: string;
  assetFiles?: { relativePath: string; downloadUrl: string }[];
}

export interface SideloadedGameEntry {
  id: string;
  directory: string;
}

/**
 * Manages the local Electron game library (userData/library/), sideloaded dev folders,
 * and silent background updates for installed Store games.
 */
export class LibraryManager {
  readonly libraryDirectory: string;
  private readonly sideloadsFilePath: string;

  constructor(userDataDirectory: string) {
    this.libraryDirectory = path.join(userDataDirectory, "library");
    this.sideloadsFilePath = path.join(userDataDirectory, "sideloads.json");
    fs.mkdirSync(this.libraryDirectory, { recursive: true });
  }

  getSideloadedDirectories(): string[] {
    if (!fs.existsSync(this.sideloadsFilePath)) return [];
    try {
      const parsed = JSON.parse(
        fs.readFileSync(this.sideloadsFilePath, "utf8")
      );
      if (!Array.isArray(parsed)) return [];
      return parsed.filter(
        (directory): directory is string =>
          typeof directory === "string" && fs.existsSync(directory)
      );
    } catch {
      return [];
    }
  }

  addSideloadRootDirectory(directory: string): void {
    const resolved = path.resolve(directory);
    const current = new Set(this.getSideloadedDirectories());
    current.add(resolved);
    fs.writeFileSync(
      this.sideloadsFilePath,
      JSON.stringify(Array.from(current), null, 2),
      "utf8"
    );
  }

  async installBundle(download: StoreGameBundleDownload): Promise<string> {
    const safeGameId = download.gameId.replace(/[^a-z0-9-_]/gi, "");
    if (!safeGameId) {
      throw new Error("Invalid game id");
    }

    const temporaryDirectory = path.join(
      this.libraryDirectory,
      `.staging-${safeGameId}-${Date.now()}`
    );
    const targetDirectory = path.join(this.libraryDirectory, safeGameId);

    fs.mkdirSync(temporaryDirectory, { recursive: true });
    try {
      const [manifestResponse, consoleResponse, controllerResponse] =
        await Promise.all([
          fetch(download.manifestUrl),
          fetch(download.consoleHtmlUrl),
          fetch(download.controllerHtmlUrl),
        ]);

      if (!manifestResponse.ok || !consoleResponse.ok || !controllerResponse.ok) {
        throw new Error("Failed to download game bundle files from S3");
      }

      fs.writeFileSync(
        path.join(temporaryDirectory, "game.json"),
        await manifestResponse.text(),
        "utf8"
      );
      fs.writeFileSync(
        path.join(temporaryDirectory, "console.html"),
        await consoleResponse.text(),
        "utf8"
      );
      fs.writeFileSync(
        path.join(temporaryDirectory, "controller.html"),
        await controllerResponse.text(),
        "utf8"
      );

      for (const asset of download.assetFiles ?? []) {
        const sanitizedRelative = asset.relativePath
          .replace(/^\/+/, "")
          .replace(/\.\./g, "");
        const assetDestination = path.join(
          temporaryDirectory,
          "assets",
          sanitizedRelative
        );
        fs.mkdirSync(path.dirname(assetDestination), { recursive: true });
        const assetResponse = await fetch(asset.downloadUrl);
        if (!assetResponse.ok) {
          throw new Error(`Failed to download asset ${sanitizedRelative}`);
        }
        const bytes = Buffer.from(await assetResponse.arrayBuffer());
        fs.writeFileSync(assetDestination, bytes);
      }

      fs.rmSync(targetDirectory, { recursive: true, force: true });
      fs.renameSync(temporaryDirectory, targetDirectory);
      return targetDirectory;
    } catch (error) {
      fs.rmSync(temporaryDirectory, { recursive: true, force: true });
      throw error;
    }
  }

  uninstallGame(gameId: string): boolean {
    const safeGameId = gameId.replace(/[^a-z0-9-_]/gi, "");
    const targetDirectory = path.join(this.libraryDirectory, safeGameId);
    if (!fs.existsSync(targetDirectory)) return false;
    fs.rmSync(targetDirectory, { recursive: true, force: true });
    return true;
  }

  getInstalledVersions(): Record<string, string> {
    const versions: Record<string, string> = {};
    if (!fs.existsSync(this.libraryDirectory)) return versions;
    for (const entry of fs.readdirSync(this.libraryDirectory, {
      withFileTypes: true,
    })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const manifestPath = path.join(
        this.libraryDirectory,
        entry.name,
        "game.json"
      );
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        versions[entry.name] =
          typeof parsed.version === "string" ? parsed.version : "0.1.0";
      } catch {
        // ignore corrupt manifest
      }
    }
    return versions;
  }

  getInstalledStoreGames(): { id: string; name: string; version: string }[] {
    const games: { id: string; name: string; version: string }[] = [];
    if (!fs.existsSync(this.libraryDirectory)) return games;
    for (const entry of fs.readdirSync(this.libraryDirectory, {
      withFileTypes: true,
    })) {
      if (!entry.isDirectory() || entry.name.startsWith(".")) continue;
      const manifestPath = path.join(
        this.libraryDirectory,
        entry.name,
        "game.json"
      );
      if (!fs.existsSync(manifestPath)) continue;
      try {
        const parsed = JSON.parse(fs.readFileSync(manifestPath, "utf8")) as {
          name?: string;
          version?: string;
        };
        games.push({
          id: entry.name,
          name: typeof parsed.name === "string" ? parsed.name : entry.name,
          version: typeof parsed.version === "string" ? parsed.version : "0.1.0",
        });
      } catch {
        // ignore corrupt manifest
      }
    }
    return games.sort((first, second) => first.name.localeCompare(second.name));
  }
}
