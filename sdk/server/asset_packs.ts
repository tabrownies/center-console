import fs from "node:fs";
import path from "node:path";

const PACKS_DIRECTORY_NAME = "packs";
const PACK_METADATA_FILE_NAME = "pack.json";
const MAXIMUM_PACK_SLUG_LENGTH = 48;
const MAXIMUM_IMAGE_NAME_LENGTH = 48;

const SUPPORTED_IMAGE_EXTENSIONS = new Set([
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
]);

const UPLOAD_MIME_TYPE_TO_EXTENSION: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

export interface AssetPackImage {
  id: string;
  fileName: string;
  name: string;
  src: string;
}

export interface AssetPack {
  id: string;
  name: string;
  imageCount: number;
  images: AssetPackImage[];
}

export interface UploadedPackImage {
  name?: string;
  dataUrl: string;
}

function isSafePathSegment(segment: string): boolean {
  return (
    segment.length > 0 &&
    segment !== "." &&
    segment !== ".." &&
    !segment.startsWith(".") &&
    !segment.includes("/") &&
    !segment.includes("\\") &&
    !segment.includes("\0")
  );
}

function sanitizeSlug(text: string, maximumLength: number): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, maximumLength);
}

function formatDisplayNameFromIdentifier(identifier: string): string {
  return identifier
    .replace(/[-_]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\b\w/g, (character) => character.toUpperCase());
}

function readPackDisplayName(packDirectory: string, packId: string): string {
  const metadataPath = path.join(packDirectory, PACK_METADATA_FILE_NAME);
  if (fs.existsSync(metadataPath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(metadataPath, "utf8")) as {
        name?: unknown;
      };
      if (typeof parsed.name === "string" && parsed.name.trim().length > 0) {
        return parsed.name.trim();
      }
    } catch {
      // Fall back to directory name if pack.json is unreadable
    }
  }
  return formatDisplayNameFromIdentifier(packId) || packId;
}

function readAssetPack(packsRootDirectory: string, packId: string): AssetPack | null {
  if (!isSafePathSegment(packId)) return null;
  const packDirectory = path.join(packsRootDirectory, packId);
  if (!fs.existsSync(packDirectory) || !fs.statSync(packDirectory).isDirectory()) {
    return null;
  }

  const fileEntries = fs.readdirSync(packDirectory, { withFileTypes: true });
  const images: AssetPackImage[] = [];

  for (const entry of fileEntries) {
    if (!entry.isFile() || entry.name.startsWith(".")) continue;
    const extension = path.extname(entry.name).toLowerCase();
    if (!SUPPORTED_IMAGE_EXTENSIONS.has(extension)) continue;

    const baseName = path.basename(entry.name, extension);
    images.push({
      id: `${packId}/${entry.name}`,
      fileName: entry.name,
      name: formatDisplayNameFromIdentifier(baseName) || baseName,
      src: `/assets/${PACKS_DIRECTORY_NAME}/${encodeURIComponent(packId)}/${encodeURIComponent(entry.name)}`,
    });
  }

  images.sort((firstImage, secondImage) =>
    firstImage.fileName.localeCompare(secondImage.fileName, undefined, {
      numeric: true,
    })
  );

  return {
    id: packId,
    name: readPackDisplayName(packDirectory, packId),
    imageCount: images.length,
    images,
  };
}

/** Discover all custom image packs inside `<assetsDirectory>/packs/`. */
export function listAssetPacks(assetsDirectory: string): AssetPack[] {
  const packsRootDirectory = path.join(assetsDirectory, PACKS_DIRECTORY_NAME);
  if (!fs.existsSync(packsRootDirectory)) return [];

  const entries = fs.readdirSync(packsRootDirectory, { withFileTypes: true });
  const packs: AssetPack[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory() || !isSafePathSegment(entry.name)) continue;
    const pack = readAssetPack(packsRootDirectory, entry.name);
    if (pack) {
      packs.push(pack);
    }
  }

  return packs.sort((firstPack, secondPack) =>
    firstPack.name.localeCompare(secondPack.name)
  );
}

/** Create a new empty image pack directory with a `pack.json` metadata file. */
export function createAssetPack(
  assetsDirectory: string,
  displayName: string
): AssetPack {
  const trimmedName = displayName.trim().slice(0, 60);
  if (!trimmedName) {
    throw new Error("Pack name is required");
  }

  const packsRootDirectory = path.join(assetsDirectory, PACKS_DIRECTORY_NAME);
  fs.mkdirSync(packsRootDirectory, { recursive: true });

  const baseSlug =
    sanitizeSlug(trimmedName, MAXIMUM_PACK_SLUG_LENGTH) || "custom-pack";
  let packId = baseSlug;
  let suffix = 2;
  while (fs.existsSync(path.join(packsRootDirectory, packId))) {
    packId = `${baseSlug}-${suffix}`;
    suffix += 1;
  }

  const packDirectory = path.join(packsRootDirectory, packId);
  fs.mkdirSync(packDirectory, { recursive: true });
  fs.writeFileSync(
    path.join(packDirectory, PACK_METADATA_FILE_NAME),
    JSON.stringify({ name: trimmedName }, null, 2) + "\n"
  );

  return {
    id: packId,
    name: trimmedName,
    imageCount: 0,
    images: [],
  };
}

function parseImageDataUrl(
  dataUrl: string
): { extension: string; buffer: Buffer } | null {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(
    dataUrl
  );
  if (!match) return null;

  const mimeType = match[1].toLowerCase();
  const extension = UPLOAD_MIME_TYPE_TO_EXTENSION[mimeType];
  if (!extension) return null;

  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length === 0) return null;

  return { extension, buffer };
}

/** Decode and save uploaded data-URL images into an existing pack directory. */
export function addImagesToAssetPack(
  assetsDirectory: string,
  packId: string,
  uploads: UploadedPackImage[]
): AssetPack | null {
  if (!isSafePathSegment(packId)) return null;
  const packsRootDirectory = path.join(assetsDirectory, PACKS_DIRECTORY_NAME);
  const packDirectory = path.join(packsRootDirectory, packId);
  if (!fs.existsSync(packDirectory) || !fs.statSync(packDirectory).isDirectory()) {
    return null;
  }

  for (const upload of uploads) {
    if (!upload || typeof upload.dataUrl !== "string") continue;
    const parsed = parseImageDataUrl(upload.dataUrl);
    if (!parsed) continue;

    const rawBaseName =
      typeof upload.name === "string"
        ? path.basename(upload.name, path.extname(upload.name))
        : "image";
    const baseSlug =
      sanitizeSlug(rawBaseName, MAXIMUM_IMAGE_NAME_LENGTH) || "image";

    let fileName = `${baseSlug}${parsed.extension}`;
    let counter = 2;
    while (fs.existsSync(path.join(packDirectory, fileName))) {
      fileName = `${baseSlug}-${counter}${parsed.extension}`;
      counter += 1;
    }

    fs.writeFileSync(path.join(packDirectory, fileName), parsed.buffer);
  }

  return readAssetPack(packsRootDirectory, packId);
}

/** Delete a single image file from an existing pack directory. */
export function deleteImageFromAssetPack(
  assetsDirectory: string,
  packId: string,
  fileName: string
): AssetPack | null {
  if (!isSafePathSegment(packId) || !isSafePathSegment(fileName)) return null;
  const packsRootDirectory = path.join(assetsDirectory, PACKS_DIRECTORY_NAME);
  const packDirectory = path.join(packsRootDirectory, packId);
  const imagePath = path.join(packDirectory, fileName);

  if (!fs.existsSync(packDirectory) || !fs.statSync(packDirectory).isDirectory()) {
    return null;
  }

  const extension = path.extname(fileName).toLowerCase();
  if (
    SUPPORTED_IMAGE_EXTENSIONS.has(extension) &&
    fs.existsSync(imagePath) &&
    fs.statSync(imagePath).isFile()
  ) {
    fs.unlinkSync(imagePath);
  }

  return readAssetPack(packsRootDirectory, packId);
}

/** Delete an entire custom pack directory. */
export function deleteAssetPack(
  assetsDirectory: string,
  packId: string
): boolean {
  if (!isSafePathSegment(packId)) return false;
  const packsRootDirectory = path.join(assetsDirectory, PACKS_DIRECTORY_NAME);
  const packDirectory = path.join(packsRootDirectory, packId);
  if (!fs.existsSync(packDirectory) || !fs.statSync(packDirectory).isDirectory()) {
    return false;
  }
  fs.rmSync(packDirectory, { recursive: true, force: true });
  return true;
}
