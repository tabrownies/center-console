/**
 * Shared matching-card DOM renderer used by both the TV console and phone controller.
 * Pure display renderer — interaction is handled via a single permanent delegated
 * listener on the card container so re-rendered cards can never lose click handlers.
 */

/**
 * @typedef {import("../types.js").CatalogImageReference} CatalogImageReference
 * @typedef {import("../types.js").RenderableCardItem} RenderableCardItem
 */

/**
 * Renders a circular white matching card into `container`.
 *
 * @param {HTMLElement} container - A square element (positioned relative, border-radius: 50%, background: #fff).
 * @param {RenderableCardItem[]} items
 * @param {Map<string, CatalogImageReference>} imageById
 * @param {{
 *   interactive?: boolean,
 *   highlightImageId?: string | null,
 * }} [options]
 */
export function renderCard(container, items, imageById, options = {}) {
  const { interactive = false, highlightImageId = null } = options;

  container.innerHTML = "";
  if (!items || items.length === 0) return;

  const fragment = document.createDocumentFragment();

  for (const item of items) {
    /** @type {CatalogImageReference | null} */
    const imgMeta =
      imageById.get(item.imageId) ??
      (item.src ? { id: item.imageId, src: item.src } : null);
    if (!imgMeta || !imgMeta.src) continue;

    /** @type {HTMLButtonElement | HTMLDivElement} */
    let slot;
    if (interactive) {
      const buttonElement = document.createElement("button");
      buttonElement.type = "button";
      slot = buttonElement;
    } else {
      slot = document.createElement("div");
    }
    slot.className = "spot-item";
    if (interactive) slot.classList.add("interactive");
    if (highlightImageId && item.imageId === highlightImageId) {
      slot.classList.add("matched-pop");
    }
    slot.dataset.imageId = item.imageId;

    // Position & diameter as percentages of the square card container
    const diameterPct = item.r * 2 * 100;
    slot.style.left = `${item.x * 100}%`;
    slot.style.top = `${item.y * 100}%`;
    slot.style.width = `${diameterPct}%`;
    slot.style.height = `${diameterPct}%`;
    slot.style.setProperty("--item-rot", `${item.rot ?? 0}deg`);

    const img = document.createElement("img");
    img.src = imgMeta.src;
    img.alt = imgMeta.name ?? item.imageId;
    img.draggable = false;
    img.decoding = "sync";
    slot.appendChild(img);

    fragment.appendChild(slot);
  }

  container.appendChild(fragment);
}
