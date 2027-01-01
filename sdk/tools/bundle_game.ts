import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as esbuild from "esbuild";
import type { GameMetadata } from "../protocol.js";

const CONSOLE_DIRECTORY_NAME = "console";
const CONTROLLER_DIRECTORY_NAME = "controller";
const ASSETS_DIRECTORY_NAME = "assets";
const METADATA_FILE_NAME = "game.json";
const DEFAULT_VERSION = "0.1.0";
const DEFAULT_MINIMUM_PLAYERS = 2;
const DEFAULT_MAXIMUM_PLAYERS = 8;

export interface BundleGameOptions {
  sourceDirectory: string;
  outputDirectory: string;
  sdkBuildDirectory?: string;
  minify?: boolean;
}

export interface BundleGameResult {
  gameId: string;
  outputDirectory: string;
  consoleHtmlPath: string;
  controllerHtmlPath: string;
  manifestPath: string;
  copiedAssetCount: number;
  consoleBytes: number;
  controllerBytes: number;
}

function resolveDefaultSdkBuildDirectory(): string {
  const currentDirectory = path.dirname(fileURLToPath(import.meta.url));
  const candidateInDist = path.resolve(currentDirectory, "..");
  if (fs.existsSync(path.join(candidateInDist, "console.js"))) {
    return candidateInDist;
  }
  return path.resolve(currentDirectory, "../dist");
}

function copyDirectoryRecursive(
  sourceDirectory: string,
  destinationDirectory: string
): number {
  if (!fs.existsSync(sourceDirectory)) return 0;
  fs.mkdirSync(destinationDirectory, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(sourceDirectory, { withFileTypes: true })) {
    const sourcePath = path.join(sourceDirectory, entry.name);
    const destinationPath = path.join(destinationDirectory, entry.name);
    if (entry.isDirectory()) {
      count += copyDirectoryRecursive(sourcePath, destinationPath);
    } else if (entry.isFile()) {
      fs.copyFileSync(sourcePath, destinationPath);
      count += 1;
    }
  }
  return count;
}

function createSdkResolverPlugin(
  sdkBuildDirectory: string,
  gameSourceDirectory: string
): esbuild.Plugin {
  return {
    name: "centerconsole-sdk-resolver",
    setup(build) {
      build.onResolve({ filter: /^\/sdk\// }, (arguments_) => {
        const relativePath = arguments_.path.replace(/^\/sdk\//, "");
        return { path: path.join(sdkBuildDirectory, relativePath) };
      });
      build.onResolve({ filter: /^\/console\// }, (arguments_) => {
        const relativePath = arguments_.path.replace(/^\/console\//, "");
        return {
          path: path.join(
            gameSourceDirectory,
            CONSOLE_DIRECTORY_NAME,
            relativePath
          ),
        };
      });
      build.onResolve({ filter: /^\/controller\// }, (arguments_) => {
        const relativePath = arguments_.path.replace(/^\/controller\//, "");
        return {
          path: path.join(
            gameSourceDirectory,
            CONTROLLER_DIRECTORY_NAME,
            relativePath
          ),
        };
      });
      build.onResolve({ filter: /^\/assets\// }, (arguments_) => {
        const relativePath = arguments_.path.replace(/^\/assets\//, "");
        return {
          path: path.join(
            gameSourceDirectory,
            ASSETS_DIRECTORY_NAME,
            relativePath
          ),
        };
      });
    },
  };
}

async function bundleHtmlSurface(
  surfaceDirectory: string,
  gameSourceDirectory: string,
  sdkBuildDirectory: string,
  minify: boolean
): Promise<string> {
  const htmlPath = path.join(surfaceDirectory, "index.html");
  if (!fs.existsSync(htmlPath)) {
    throw new Error(`Missing required entry file: ${htmlPath}`);
  }

  let html = fs.readFileSync(htmlPath, "utf8");

  // Ensure the sandboxed postMessage bridge marker is present on <html>
  if (!/data-cc-bridge\s*=/.test(html)) {
    html = html.replace(/<html(\s|>)/i, '<html data-cc-bridge="postmessage"$1');
  }

  // Inline local <link rel="stylesheet" href="..."> tags
  const stylesheetMatches = Array.from(
    html.matchAll(
      /<link\b[^>]*rel=["']stylesheet["'][^>]*href=["']([^"']+)["'][^>]*\/?>/gi
    )
  );
  for (const match of stylesheetMatches) {
    const href = match[1];
    if (!href || /^https?:\/\//i.test(href) || href.startsWith("/assets/")) {
      continue;
    }
    const cssPath = path.resolve(surfaceDirectory, href);
    if (!fs.existsSync(cssPath)) continue;
    const rawCss = fs.readFileSync(cssPath, "utf8");
    const transformed = await esbuild.transform(rawCss, {
      loader: "css",
      minify,
    });
    html = html.replace(match[0], () => `<style>${transformed.code}</style>`);
  }

  // Bundle and inline local <script type="module" src="..."> tags
  const moduleScriptMatches = Array.from(
    html.matchAll(
      /<script\b[^>]*type=["']module["'][^>]*src=["']([^"']+)["'][^>]*>\s*<\/script>/gi
    )
  );
  for (const match of moduleScriptMatches) {
    const sourceAttribute = match[1];
    if (!sourceAttribute || /^https?:\/\//i.test(sourceAttribute)) continue;
    const entryPath = sourceAttribute.startsWith("/sdk/")
      ? path.join(sdkBuildDirectory, sourceAttribute.replace(/^\/sdk\//, ""))
      : path.resolve(surfaceDirectory, sourceAttribute);

    const built = await esbuild.build({
      entryPoints: [entryPath],
      bundle: true,
      format: "esm",
      minify,
      write: false,
      target: ["es2022"],
      plugins: [createSdkResolverPlugin(sdkBuildDirectory, gameSourceDirectory)],
      external: ["/assets/*"],
    });

    const bundledCode = built.outputFiles[0]?.text ?? "";
    const safeCode = bundledCode.replace(/<\/script>/gi, "<\\/script>");
    html = html.replace(
      match[0],
      () => `<script type="module">${safeCode}</script>`
    );
  }

  // Also bundle any inline <script type="module"> blocks that import /sdk/* or local files
  const inlineModuleMatches = Array.from(
    html.matchAll(/<script\b[^>]*type=["']module["'][^>]*>([\s\S]*?)<\/script>/gi)
  );
  for (const match of inlineModuleMatches) {
    const inlineSource = match[1];
    if (
      !inlineSource ||
      (!inlineSource.includes("/sdk/") && !/from\s+["']\.\.?\//.test(inlineSource))
    ) {
      continue;
    }
    const built = await esbuild.build({
      stdin: {
        contents: inlineSource,
        resolveDir: surfaceDirectory,
        loader: "js",
      },
      bundle: true,
      format: "esm",
      minify,
      write: false,
      target: ["es2022"],
      plugins: [createSdkResolverPlugin(sdkBuildDirectory, gameSourceDirectory)],
      external: ["/assets/*"],
    });
    const bundledCode = built.outputFiles[0]?.text ?? "";
    const safeCode = bundledCode.replace(/<\/script>/gi, "<\\/script>");
    html = html.replace(
      match[0],
      () => `<script type="module">${safeCode}</script>`
    );
  }

  return html;
}

/**
 * Bundle a Center Console game directory into a normalized, distributable bundle:
 * - `game.json`
 * - `console.html` (single inlined HTML with bundled SDK)
 * - `controller.html` (single inlined HTML with bundled SDK)
 * - `assets/` (external images & audio)
 */
export async function bundleGame(
  options: BundleGameOptions
): Promise<BundleGameResult> {
  const sourceDirectory = path.resolve(options.sourceDirectory);
  const outputDirectory = path.resolve(options.outputDirectory);
  const sdkBuildDirectory = path.resolve(
    options.sdkBuildDirectory ?? resolveDefaultSdkBuildDirectory()
  );
  const minify = options.minify ?? true;
  const gameId = path.basename(sourceDirectory);

  const consoleDirectory = path.join(sourceDirectory, CONSOLE_DIRECTORY_NAME);
  const controllerDirectory = path.join(
    sourceDirectory,
    CONTROLLER_DIRECTORY_NAME
  );
  if (!fs.existsSync(consoleDirectory) || !fs.existsSync(controllerDirectory)) {
    throw new Error(
      `Game directory "${sourceDirectory}" must contain both console/ and controller/ subdirectories.`
    );
  }

  const metadataPath = path.join(sourceDirectory, METADATA_FILE_NAME);
  const rawMetadata: Partial<GameMetadata> = fs.existsSync(metadataPath)
    ? JSON.parse(fs.readFileSync(metadataPath, "utf8"))
    : {};

  const normalizedManifest: GameMetadata & { id: string } = {
    id: gameId,
    name: rawMetadata.name ?? gameId,
    version: rawMetadata.version ?? DEFAULT_VERSION,
    minimumPlayers: rawMetadata.minimumPlayers ?? DEFAULT_MINIMUM_PLAYERS,
    maximumPlayers: rawMetadata.maximumPlayers ?? DEFAULT_MAXIMUM_PLAYERS,
    ...(typeof rawMetadata.proMaximumPlayers === "number"
      ? { proMaximumPlayers: rawMetadata.proMaximumPlayers }
      : {}),
    ...(typeof rawMetadata.maximumLatencyMilliseconds === "number"
      ? { maximumLatencyMilliseconds: rawMetadata.maximumLatencyMilliseconds }
      : {}),
    ...(rawMetadata.launcher ? { launcher: rawMetadata.launcher } : {}),
  };

  const [consoleHtml, controllerHtml] = await Promise.all([
    bundleHtmlSurface(
      consoleDirectory,
      sourceDirectory,
      sdkBuildDirectory,
      minify
    ),
    bundleHtmlSurface(
      controllerDirectory,
      sourceDirectory,
      sdkBuildDirectory,
      minify
    ),
  ]);

  fs.mkdirSync(outputDirectory, { recursive: true });
  const consoleHtmlPath = path.join(outputDirectory, "console.html");
  const controllerHtmlPath = path.join(outputDirectory, "controller.html");
  const manifestPath = path.join(outputDirectory, METADATA_FILE_NAME);

  fs.writeFileSync(consoleHtmlPath, consoleHtml, "utf8");
  fs.writeFileSync(controllerHtmlPath, controllerHtml, "utf8");
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify(normalizedManifest, null, 2)}\n`,
    "utf8"
  );

  const copiedAssetCount = copyDirectoryRecursive(
    path.join(sourceDirectory, ASSETS_DIRECTORY_NAME),
    path.join(outputDirectory, ASSETS_DIRECTORY_NAME)
  );

  return {
    gameId,
    outputDirectory,
    consoleHtmlPath,
    controllerHtmlPath,
    manifestPath,
    copiedAssetCount,
    consoleBytes: Buffer.byteLength(consoleHtml, "utf8"),
    controllerBytes: Buffer.byteLength(controllerHtml, "utf8"),
  };
}

// CLI entrypoint: `tsx tools/bundle_game.ts <sourceGameDir> <outputDir>`
const invokedAsMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (invokedAsMain) {
  const sourceArgument = process.argv[2];
  const outputArgument = process.argv[3];
  if (!sourceArgument || !outputArgument) {
    console.error(
      "Usage: npm run bundle -- <sourceGameDirectory> <outputBundleDirectory>"
    );
    process.exit(1);
  }
  const result = await bundleGame({
    sourceDirectory: sourceArgument,
    outputDirectory: outputArgument,
  });
  console.log(
    `Bundled ${result.gameId} -> ${result.outputDirectory} (console: ${Math.round(result.consoleBytes / 1024)} KB, controller: ${Math.round(result.controllerBytes / 1024)} KB, assets: ${result.copiedAssetCount})`
  );
}
