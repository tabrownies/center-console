import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { bundleGame } from "../../sdk/dist/tools/bundle_game.js";

const EXCLUDED_GAME_IDS = new Set(["match-tap"]);

const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
const desktopRootDirectory = path.resolve(currentDirectory, "..");
const gamesSourceDirectory = path.resolve(desktopRootDirectory, "../games");
const starterGamesOutputDirectory = path.join(
  desktopRootDirectory,
  "starter_games"
);
const sdkBuildDirectory = path.resolve(desktopRootDirectory, "../sdk/dist");
const bugReporterSourceFile = path.join(
  sdkBuildDirectory,
  "tools",
  "bug_reporter.js"
);
const desktopBugReporterTargetFile = path.join(
  desktopRootDirectory,
  "renderer",
  "bug_reporter.js"
);

if (!fs.existsSync(bugReporterSourceFile)) {
  throw new Error(
    `Compiled SDK bug reporter not found: ${bugReporterSourceFile}`
  );
}
fs.copyFileSync(bugReporterSourceFile, desktopBugReporterTargetFile);
console.log(
  `[starter] Copied bug_reporter.js to ${path.relative(desktopRootDirectory, desktopBugReporterTargetFile)}`
);

fs.rmSync(starterGamesOutputDirectory, { recursive: true, force: true });
fs.mkdirSync(starterGamesOutputDirectory, { recursive: true });

const playableGameIds = fs
  .readdirSync(gamesSourceDirectory, { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !EXCLUDED_GAME_IDS.has(entry.name))
  .map((entry) => entry.name)
  .filter((gameId) => {
    const gameDirectory = path.join(gamesSourceDirectory, gameId);
    return (
      fs.existsSync(path.join(gameDirectory, "console")) &&
      fs.existsSync(path.join(gameDirectory, "controller"))
    );
  })
  .sort();

for (const gameId of playableGameIds) {
  const sourceDirectory = path.join(gamesSourceDirectory, gameId);
  const outputDirectory = path.join(starterGamesOutputDirectory, gameId);
  const result = await bundleGame({
    sourceDirectory,
    outputDirectory,
    sdkBuildDirectory,
    minify: true,
  });
  console.log(
    `[starter] Bundled ${result.gameId} (console: ${Math.round(result.consoleBytes / 1024)} KB, controller: ${Math.round(result.controllerBytes / 1024)} KB, assets: ${result.copiedAssetCount})`
  );
}
console.log(`[starter] Bundled ${playableGameIds.length} games into starter_games/.`);
