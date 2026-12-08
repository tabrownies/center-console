import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import {
  addImagesToAssetPack,
  createAssetPack,
  deleteAssetPack,
  deleteImageFromAssetPack,
  listAssetPacks,
} from "./asset_packs.js";

const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==";

function withTemporaryAssetsDirectory(
  run: (assetsDirectory: string) => void
): void {
  const temporaryDirectory = fs.mkdtempSync(
    path.join(os.tmpdir(), "cc-asset-packs-")
  );
  try {
    run(temporaryDirectory);
  } finally {
    fs.rmSync(temporaryDirectory, { recursive: true, force: true });
  }
}

test("returns empty list when packs directory does not exist", () => {
  withTemporaryAssetsDirectory((assetsDirectory) => {
    assert.deepEqual(listAssetPacks(assetsDirectory), []);
  });
});

test("auto-discovers manually dropped image folders without pack.json", () => {
  withTemporaryAssetsDirectory((assetsDirectory) => {
    const manualPackDirectory = path.join(
      assetsDirectory,
      "packs",
      "family-photos"
    );
    fs.mkdirSync(manualPackDirectory, { recursive: true });
    fs.writeFileSync(
      path.join(manualPackDirectory, "vacation-beach.png"),
      Buffer.from([1, 2, 3])
    );
    fs.writeFileSync(
      path.join(manualPackDirectory, "notes.txt"),
      "ignored non-image file"
    );

    const packs = listAssetPacks(assetsDirectory);
    assert.equal(packs.length, 1);
    assert.equal(packs[0].id, "family-photos");
    assert.equal(packs[0].name, "Family Photos");
    assert.equal(packs[0].imageCount, 1);
    assert.equal(packs[0].images[0].fileName, "vacation-beach.png");
    assert.equal(
      packs[0].images[0].src,
      "/assets/packs/family-photos/vacation-beach.png"
    );
  });
});

test("creates pack, uploads images with collision-safe names, deletes images and packs", () => {
  withTemporaryAssetsDirectory((assetsDirectory) => {
    const createdPack = createAssetPack(assetsDirectory, "Summer Trip");
    assert.equal(createdPack.id, "summer-trip");
    assert.equal(createdPack.name, "Summer Trip");
    assert.equal(createdPack.imageCount, 0);

    const duplicateNamePack = createAssetPack(assetsDirectory, "Summer Trip");
    assert.equal(duplicateNamePack.id, "summer-trip-2");

    const updatedPack = addImagesToAssetPack(assetsDirectory, createdPack.id, [
      { name: "Dog.png", dataUrl: TINY_PNG_DATA_URL },
      { name: "Dog.png", dataUrl: TINY_PNG_DATA_URL },
      {
        name: "vector.svg",
        dataUrl: "data:image/svg+xml;base64,PHN2Zy8+",
      },
      { name: "invalid.png", dataUrl: "not-a-data-url" },
    ]);
    assert.ok(updatedPack);
    assert.equal(updatedPack.imageCount, 2);
    assert.deepEqual(
      updatedPack.images.map((image) => image.fileName).sort(),
      ["dog-2.png", "dog.png"]
    );

    const afterImageDelete = deleteImageFromAssetPack(
      assetsDirectory,
      createdPack.id,
      "dog.png"
    );
    assert.ok(afterImageDelete);
    assert.equal(afterImageDelete.imageCount, 1);
    assert.equal(afterImageDelete.images[0].fileName, "dog-2.png");

    assert.equal(deleteAssetPack(assetsDirectory, createdPack.id), true);
    assert.equal(deleteAssetPack(assetsDirectory, createdPack.id), false);
    assert.equal(listAssetPacks(assetsDirectory).length, 1);
  });
});

test("rejects unsafe path traversal segments", () => {
  withTemporaryAssetsDirectory((assetsDirectory) => {
    assert.equal(
      addImagesToAssetPack(assetsDirectory, "../escape", [
        { name: "evil.png", dataUrl: TINY_PNG_DATA_URL },
      ]),
      null
    );
    assert.equal(
      deleteImageFromAssetPack(assetsDirectory, "pack", "../secret.png"),
      null
    );
    assert.equal(deleteAssetPack(assetsDirectory, "../escape"), false);
  });
});
