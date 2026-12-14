/**
 * Lobby Image Pack Picker & Interactive Image Pack Upload Wizard for Match Tap.
 * Talks to the host's `/api/assets/packs` endpoints and resizes uploaded photos
 * client-side to crisp 256×256 transparent PNGs so phones preload them instantly.
 */

import { DEFAULT_ICONS } from "./default_icons.js";

/**
 * @typedef {import("../types.js").AssetPack} AssetPack
 * @typedef {import("../types.js").CatalogImage} CatalogImage
 */

const EASY_DECK_REQUIRED_IMAGES = 31;
const CLASSIC_DECK_REQUIRED_IMAGES = 57;
const MAXIMUM_UPLOAD_DIMENSION = 256;
const UPLOAD_BATCH_SIZE = 10;
const SELECTED_PACK_STORAGE_KEY = "match_tap_selected_pack_id";
export const DEFAULT_PACK_ID = "default";

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
function requireElement(id) {
  const element = document.getElementById(id);
  if (!element) {
    throw new Error(`Missing required element #${id}`);
  }
  return element;
}

/**
 * Convert and resize any uploaded image file (PNG, JPG, WebP, GIF, SVG) into a
 * compact 256×256 PNG (preserving transparency) and discard the original file.
 *
 * @param {File} file
 * @returns {Promise<{ name: string, dataUrl: string }>}
 */
async function prepareImageUpload(file) {
  const objectUrl = URL.createObjectURL(file);
  try {
    /** @type {HTMLImageElement} */
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error(`Could not decode ${file.name}`));
      element.src = objectUrl;
    });

    const sourceWidth = image.naturalWidth || image.width || MAXIMUM_UPLOAD_DIMENSION;
    const sourceHeight = image.naturalHeight || image.height || MAXIMUM_UPLOAD_DIMENSION;
    const scale = Math.min(
      1,
      MAXIMUM_UPLOAD_DIMENSION / Math.max(sourceWidth, sourceHeight)
    );
    const targetWidth = Math.max(1, Math.round(sourceWidth * scale));
    const targetHeight = Math.max(1, Math.round(sourceHeight * scale));

    const canvas = document.createElement("canvas");
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const context = canvas.getContext("2d");
    if (!context) {
      throw new Error("Canvas 2D context unavailable");
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    context.drawImage(image, 0, 0, targetWidth, targetHeight);

    const dataUrl = canvas.toDataURL("image/png");
    const baseName = file.name.replace(/\.[^.]+$/, "") || "image";
    return { name: `${baseName}.png`, dataUrl };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * @returns {string}
 */
function readSavedPackId() {
  try {
    return localStorage.getItem(SELECTED_PACK_STORAGE_KEY) || DEFAULT_PACK_ID;
  } catch {
    return DEFAULT_PACK_ID;
  }
}

/**
 * @param {string} packId
 */
function writeSavedPackId(packId) {
  try {
    localStorage.setItem(SELECTED_PACK_STORAGE_KEY, packId);
  } catch {
    // Ignore storage errors
  }
}

/**
 * @param {{
 *   onSelectionChange: (selection: {
 *     packId: string,
 *     packName: string,
 *     customImages: CatalogImage[],
 *   }) => void,
 * }} callbacks
 */
export function createPackWizard(callbacks) {
  const openWizardButton = /** @type {HTMLButtonElement} */ (
    requireElement("open-pack-wizard-button")
  );
  const packPillsContainer = requireElement("pack-pills");
  const packStatusNote = requireElement("pack-status-note");

  const backdrop = requireElement("pack-wizard-backdrop");
  const closeButton = /** @type {HTMLButtonElement} */ (
    requireElement("wizard-close-button")
  );
  const refreshButton = /** @type {HTMLButtonElement} */ (
    requireElement("wizard-refresh-button")
  );
  const createForm = /** @type {HTMLFormElement} */ (
    requireElement("wizard-create-form")
  );
  const packNameInput = /** @type {HTMLInputElement} */ (
    requireElement("wizard-pack-name-input")
  );
  const packListElement = requireElement("wizard-pack-list");
  const emptySelectionElement = requireElement("wizard-empty-selection");
  const editorElement = requireElement("wizard-editor");
  const activePackNameElement = requireElement("wizard-active-pack-name");
  const deletePackButton = /** @type {HTMLButtonElement} */ (
    requireElement("wizard-delete-pack-button")
  );
  const countLabelElement = requireElement("wizard-count-label");
  const readinessLabelElement = requireElement("wizard-readiness-label");
  const progressFillElement = requireElement("wizard-progress-fill");
  const easyBadgeElement = requireElement("wizard-badge-easy");
  const classicBadgeElement = requireElement("wizard-badge-classic");
  const dropzoneElement = requireElement("wizard-dropzone");
  const fileInput = /** @type {HTMLInputElement} */ (
    requireElement("wizard-file-input")
  );
  const uploadStatusElement = requireElement("wizard-upload-status");
  const thumbnailsElement = requireElement("wizard-thumbs");
  const usePackButton = /** @type {HTMLButtonElement} */ (
    requireElement("wizard-use-pack-button")
  );

  /** @type {AssetPack[]} */
  let customPacks = [];
  let selectedPackId = readSavedPackId();
  /** @type {string | null} */
  let editingPackId = null;
  let isUploading = false;

  /**
   * @param {string} packId
   * @returns {AssetPack | null}
   */
  function findPack(packId) {
    return customPacks.find((pack) => pack.id === packId) ?? null;
  }

  function emitSelection() {
    const selectedPack =
      selectedPackId === DEFAULT_PACK_ID ? null : findPack(selectedPackId);

    if (!selectedPack) {
      selectedPackId = DEFAULT_PACK_ID;
      writeSavedPackId(DEFAULT_PACK_ID);
      callbacks.onSelectionChange({
        packId: DEFAULT_PACK_ID,
        packName: "Default Icons",
        customImages: [],
      });
      return;
    }

    /** @type {CatalogImage[]} */
    const customImages = selectedPack.images.map((image) => ({
      id: image.id,
      name: image.name,
      src: image.src,
      isPlaceholder: false,
    }));

    callbacks.onSelectionChange({
      packId: selectedPack.id,
      packName: selectedPack.name,
      customImages,
    });
  }

  function renderLobbyPackBar() {
    packPillsContainer.innerHTML = "";

    const defaultPill = document.createElement("button");
    defaultPill.type = "button";
    defaultPill.className = `pack-pill${selectedPackId === DEFAULT_PACK_ID ? " active" : ""}`;
    defaultPill.innerHTML = `<span>Default Icons</span><span class="pack-pill-count">${DEFAULT_ICONS.length}</span>`;
    defaultPill.addEventListener("click", () => {
      selectedPackId = DEFAULT_PACK_ID;
      writeSavedPackId(DEFAULT_PACK_ID);
      renderLobbyPackBar();
      emitSelection();
    });
    packPillsContainer.appendChild(defaultPill);

    for (const pack of customPacks) {
      const pill = document.createElement("button");
      pill.type = "button";
      pill.className = `pack-pill${selectedPackId === pack.id ? " active" : ""}`;

      const nameSpan = document.createElement("span");
      nameSpan.textContent = pack.name;
      const countSpan = document.createElement("span");
      countSpan.className = "pack-pill-count";
      countSpan.textContent = String(pack.imageCount);

      pill.appendChild(nameSpan);
      pill.appendChild(countSpan);
      pill.addEventListener("click", () => {
        selectedPackId = pack.id;
        writeSavedPackId(pack.id);
        renderLobbyPackBar();
        emitSelection();
      });
      packPillsContainer.appendChild(pill);
    }
  }

  /**
   * @param {number} requiredImages
   */
  function updateLobbyPackStatus(requiredImages) {
    const selectedPack =
      selectedPackId === DEFAULT_PACK_ID ? null : findPack(selectedPackId);
    if (!selectedPack) {
      packStatusNote.textContent = `Using ${requiredImages} built-in default icons (ready to play!).`;
      return;
    }
    if (selectedPack.imageCount >= requiredImages) {
      packStatusNote.textContent = `Using ${requiredImages} photos from "${selectedPack.name}" (${selectedPack.imageCount} available).`;
      return;
    }
    const topUpCount = requiredImages - selectedPack.imageCount;
    packStatusNote.textContent = `Using ${selectedPack.imageCount} photos from "${selectedPack.name}" + ${topUpCount} default icons to fill the ${requiredImages}-image deck.`;
  }

  function renderWizard() {
    packListElement.innerHTML = "";

    const defaultItem = document.createElement("button");
    defaultItem.type = "button";
    defaultItem.className = `wizard-pack-item${editingPackId === DEFAULT_PACK_ID ? " active" : ""}`;
    defaultItem.innerHTML = `<span>Default Icons</span><span class="pack-pill-count">${DEFAULT_ICONS.length}</span>`;
    defaultItem.addEventListener("click", () => {
      editingPackId = DEFAULT_PACK_ID;
      uploadStatusElement.textContent = "";
      renderWizard();
    });
    packListElement.appendChild(defaultItem);

    for (const pack of customPacks) {
      const item = document.createElement("button");
      item.type = "button";
      item.className = `wizard-pack-item${editingPackId === pack.id ? " active" : ""}`;
      const label = document.createElement("span");
      label.textContent = pack.name;
      const count = document.createElement("span");
      count.className = "pack-pill-count";
      count.textContent = String(pack.imageCount);
      item.appendChild(label);
      item.appendChild(count);
      item.addEventListener("click", () => {
        editingPackId = pack.id;
        uploadStatusElement.textContent = "";
        renderWizard();
      });
      packListElement.appendChild(item);
    }

    if (editingPackId === DEFAULT_PACK_ID) {
      emptySelectionElement.style.display = "none";
      editorElement.style.display = "flex";
      activePackNameElement.textContent = "Default Icons (Built-in)";
      deletePackButton.style.display = "none";
      dropzoneElement.style.display = "none";
      usePackButton.disabled = false;
      usePackButton.textContent = "Use Default Icons";

      countLabelElement.textContent = `${DEFAULT_ICONS.length} / ${CLASSIC_DECK_REQUIRED_IMAGES} icons`;
      readinessLabelElement.textContent = "Full Classic (8/card) deck ready!";
      readinessLabelElement.style.color = "#86efac";
      progressFillElement.style.width = "100%";
      easyBadgeElement.classList.add("reached");
      classicBadgeElement.classList.add("reached");

      thumbnailsElement.innerHTML = "";
      for (const icon of DEFAULT_ICONS) {
        const thumb = document.createElement("div");
        thumb.className = "wizard-thumb";
        const image = document.createElement("img");
        image.src = icon.src;
        image.alt = icon.name;
        image.title = icon.name;
        thumb.appendChild(image);
        thumbnailsElement.appendChild(thumb);
      }
      return;
    }

    const activePack = editingPackId ? findPack(editingPackId) : null;
    if (!activePack) {
      emptySelectionElement.style.display = "block";
      editorElement.style.display = "none";
      usePackButton.disabled = true;
      usePackButton.textContent = "Use This Pack";
      return;
    }

    emptySelectionElement.style.display = "none";
    editorElement.style.display = "flex";
    deletePackButton.style.display = "inline-block";
    dropzoneElement.style.display = "flex";
    activePackNameElement.textContent = activePack.name;
    usePackButton.disabled = isUploading;
    usePackButton.textContent = `Use "${activePack.name}"`;

    const count = activePack.imageCount;
    const progressPercent = Math.min(
      100,
      Math.round((count / CLASSIC_DECK_REQUIRED_IMAGES) * 100)
    );
    countLabelElement.textContent = `${count} / ${CLASSIC_DECK_REQUIRED_IMAGES} images`;
    progressFillElement.style.width = `${progressPercent}%`;

    easyBadgeElement.classList.toggle("reached", count >= EASY_DECK_REQUIRED_IMAGES);
    classicBadgeElement.classList.toggle(
      "reached",
      count >= CLASSIC_DECK_REQUIRED_IMAGES
    );

    if (count >= CLASSIC_DECK_REQUIRED_IMAGES) {
      readinessLabelElement.textContent = "Full Classic (8/card) deck ready!";
      readinessLabelElement.style.color = "#86efac";
    } else if (count >= EASY_DECK_REQUIRED_IMAGES) {
      const remainingForClassic = CLASSIC_DECK_REQUIRED_IMAGES - count;
      readinessLabelElement.textContent = `Ready for Easy (6/card)! Add ${remainingForClassic} more for Classic (8/card).`;
      readinessLabelElement.style.color = "#38bdf8";
    } else {
      const remainingForEasy = EASY_DECK_REQUIRED_IMAGES - count;
      readinessLabelElement.textContent = `Add ${remainingForEasy} more for a full Easy (6/card) pack (or play now with default top-up).`;
      readinessLabelElement.style.color = "#facc15";
    }

    thumbnailsElement.innerHTML = "";
    for (const image of activePack.images) {
      const thumb = document.createElement("div");
      thumb.className = "wizard-thumb";

      const imageElement = document.createElement("img");
      imageElement.src = image.src;
      imageElement.alt = image.name;
      imageElement.title = image.name;

      const removeButton = document.createElement("button");
      removeButton.type = "button";
      removeButton.className = "wizard-thumb-remove";
      removeButton.textContent = "×";
      removeButton.title = `Remove ${image.name}`;
      removeButton.addEventListener("click", async () => {
        await deleteImage(activePack.id, image.fileName);
      });

      thumb.appendChild(imageElement);
      thumb.appendChild(removeButton);
      thumbnailsElement.appendChild(thumb);
    }
  }

  /**
   * @param {AssetPack} updatedPack
   */
  function upsertLocalPack(updatedPack) {
    const existingIndex = customPacks.findIndex((pack) => pack.id === updatedPack.id);
    if (existingIndex >= 0) {
      customPacks[existingIndex] = updatedPack;
    } else {
      customPacks.push(updatedPack);
      customPacks.sort((firstPack, secondPack) =>
        firstPack.name.localeCompare(secondPack.name)
      );
    }
  }

  async function refreshPacks(shouldEmitSelection = true) {
    try {
      const response = await fetch("/api/assets/packs", { cache: "no-store" });
      if (response.ok) {
        const data = await response.json();
        customPacks = Array.isArray(data.packs) ? data.packs : [];
      } else {
        customPacks = [];
      }
    } catch {
      customPacks = [];
    }

    if (
      selectedPackId !== DEFAULT_PACK_ID &&
      !findPack(selectedPackId)
    ) {
      selectedPackId = DEFAULT_PACK_ID;
      writeSavedPackId(DEFAULT_PACK_ID);
    }

    if (
      editingPackId &&
      editingPackId !== DEFAULT_PACK_ID &&
      !findPack(editingPackId)
    ) {
      editingPackId = customPacks[0]?.id ?? DEFAULT_PACK_ID;
    }

    renderLobbyPackBar();
    renderWizard();
    if (shouldEmitSelection) {
      emitSelection();
    }
  }

  /**
   * @param {FileList | File[]} fileList
   */
  async function uploadFilesToActivePack(fileList) {
    if (!editingPackId || editingPackId === DEFAULT_PACK_ID || isUploading) {
      return;
    }
    const imageFiles = Array.from(fileList).filter((file) =>
      file.type.startsWith("image/")
    );
    if (imageFiles.length === 0) {
      uploadStatusElement.textContent = "Please choose image files (PNG, JPG, WebP, GIF, or SVG).";
      return;
    }

    isUploading = true;
    usePackButton.disabled = true;
    let uploadedCount = 0;
    const totalCount = imageFiles.length;

    try {
      for (let start = 0; start < imageFiles.length; start += UPLOAD_BATCH_SIZE) {
        const batch = imageFiles.slice(start, start + UPLOAD_BATCH_SIZE);
        uploadStatusElement.textContent = `Resizing & uploading ${uploadedCount + 1}–${Math.min(start + batch.length, totalCount)} of ${totalCount}…`;

        const prepared = [];
        for (const file of batch) {
          try {
            prepared.push(await prepareImageUpload(file));
          } catch {
            // Skip unreadable image files
          }
        }

        if (prepared.length === 0) continue;

        const response = await fetch(
          `/api/assets/packs/${encodeURIComponent(editingPackId)}/images`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ images: prepared }),
          }
        );

        if (!response.ok) {
          throw new Error(`Upload failed (${response.status})`);
        }
        const data = await response.json();
        if (data.pack) {
          upsertLocalPack(data.pack);
        }
        uploadedCount += prepared.length;
        renderLobbyPackBar();
        renderWizard();
      }

      uploadStatusElement.textContent = `Uploaded ${uploadedCount} image${uploadedCount === 1 ? "" : "s"}!`;
      if (selectedPackId === editingPackId) {
        emitSelection();
      }
    } catch (error) {
      uploadStatusElement.textContent =
        error instanceof Error ? error.message : "Upload failed.";
    } finally {
      isUploading = false;
      fileInput.value = "";
      renderWizard();
    }
  }

  /**
   * @param {string} packId
   * @param {string} fileName
   */
  async function deleteImage(packId, fileName) {
    try {
      const response = await fetch(
        `/api/assets/packs/${encodeURIComponent(packId)}/images/${encodeURIComponent(fileName)}`,
        { method: "DELETE" }
      );
      if (!response.ok) return;
      const data = await response.json();
      if (data.pack) {
        upsertLocalPack(data.pack);
        renderLobbyPackBar();
        renderWizard();
        if (selectedPackId === packId) {
          emitSelection();
        }
      }
    } catch {
      // Ignore transient errors
    }
  }

  createForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const name = packNameInput.value.trim();
    if (!name) return;

    try {
      const response = await fetch("/api/assets/packs", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name }),
      });
      if (!response.ok) {
        uploadStatusElement.textContent = "Could not create pack.";
        return;
      }
      const data = await response.json();
      if (data.pack) {
        upsertLocalPack(data.pack);
        editingPackId = data.pack.id;
        packNameInput.value = "";
        uploadStatusElement.textContent = `Created "${data.pack.name}" — now drop or browse images below!`;
        renderLobbyPackBar();
        renderWizard();
      }
    } catch {
      uploadStatusElement.textContent = "Could not create pack.";
    }
  });

  deletePackButton.addEventListener("click", async () => {
    if (!editingPackId || editingPackId === DEFAULT_PACK_ID) return;
    const pack = findPack(editingPackId);
    if (!pack) return;
    if (!window.confirm(`Delete custom pack "${pack.name}" and its ${pack.imageCount} images?`)) {
      return;
    }

    try {
      const response = await fetch(
        `/api/assets/packs/${encodeURIComponent(pack.id)}`,
        { method: "DELETE" }
      );
      if (!response.ok) return;
      customPacks = customPacks.filter((entry) => entry.id !== pack.id);
      if (selectedPackId === pack.id) {
        selectedPackId = DEFAULT_PACK_ID;
        writeSavedPackId(DEFAULT_PACK_ID);
        emitSelection();
      }
      editingPackId = customPacks[0]?.id ?? DEFAULT_PACK_ID;
      uploadStatusElement.textContent = "";
      renderLobbyPackBar();
      renderWizard();
    } catch {
      // Ignore transient errors
    }
  });

  fileInput.addEventListener("change", () => {
    if (fileInput.files && fileInput.files.length > 0) {
      void uploadFilesToActivePack(fileInput.files);
    }
  });

  dropzoneElement.addEventListener("dragover", (event) => {
    event.preventDefault();
    dropzoneElement.classList.add("dragging");
  });

  dropzoneElement.addEventListener("dragleave", () => {
    dropzoneElement.classList.remove("dragging");
  });

  dropzoneElement.addEventListener("drop", (event) => {
    event.preventDefault();
    dropzoneElement.classList.remove("dragging");
    if (event.dataTransfer?.files && event.dataTransfer.files.length > 0) {
      void uploadFilesToActivePack(event.dataTransfer.files);
    }
  });

  openWizardButton.addEventListener("click", () => {
    editingPackId =
      selectedPackId !== DEFAULT_PACK_ID && findPack(selectedPackId)
        ? selectedPackId
        : (customPacks[0]?.id ?? DEFAULT_PACK_ID);
    uploadStatusElement.textContent = "";
    backdrop.classList.remove("hidden");
    void refreshPacks(false);
  });

  closeButton.addEventListener("click", () => {
    backdrop.classList.add("hidden");
  });

  backdrop.addEventListener("click", (event) => {
    if (event.target === backdrop) {
      backdrop.classList.add("hidden");
    }
  });

  refreshButton.addEventListener("click", () => {
    uploadStatusElement.textContent = "Refreshed packs from disk.";
    void refreshPacks(true);
  });

  usePackButton.addEventListener("click", () => {
    if (!editingPackId) return;
    selectedPackId = editingPackId;
    writeSavedPackId(selectedPackId);
    backdrop.classList.add("hidden");
    renderLobbyPackBar();
    emitSelection();
  });

  return {
    loadPacks: () => refreshPacks(true),
    updateLobbyPackStatus,
  };
}
