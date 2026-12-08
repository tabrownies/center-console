/**
 * Pure deck generator, layout packer, and game engine for Match Tap.
 * Zero DOM dependencies so it can be shared between console and Node tests.
 */

/**
 * @typedef {import("../types.js").CardDefinition} CardDefinition
 * @typedef {import("../types.js").CardLayoutItem} CardLayoutItem
 * @typedef {import("../types.js").CatalogImageReference} CatalogImageReference
 * @typedef {import("../types.js").ConsoleCardPayload} ConsoleCardPayload
 * @typedef {import("../types.js").CycleCardResult} CycleCardResult
 * @typedef {import("../types.js").DeckTier} DeckTier
 * @typedef {import("../types.js").GameSummary} GameSummary
 * @typedef {import("../types.js").PlayerCardPayload} PlayerCardPayload
 * @typedef {import("../types.js").SpotGameEngineOptions} SpotGameEngineOptions
 * @typedef {import("../types.js").SpotPlayerState} SpotPlayerState
 * @typedef {import("../types.js").SubmitGuessResult} SubmitGuessResult
 */

// ---------------------------------------------------------------------------
// Finite Field GF(q) arithmetic for prime powers q in {2, 3, 4, 5, 7, 8, 9, 11}
// ---------------------------------------------------------------------------

/** @type {Record<number, { p: number, k: number, irred?: number[] }>} */
const PRIME_POWER_CONFIG = {
  2: { p: 2, k: 1 },
  3: { p: 3, k: 1 },
  4: { p: 2, k: 2, irred: [1, 1, 1] }, // x^2 + x + 1 over GF(2)
  5: { p: 5, k: 1 },
  7: { p: 7, k: 1 },
  8: { p: 2, k: 3, irred: [1, 1, 0, 1] }, // x^3 + x + 1 over GF(2)
  9: { p: 3, k: 2, irred: [1, 0, 1] }, // x^2 + 1 over GF(3)
  11: { p: 11, k: 1 },
};

/** @param {number} q */
function createFiniteField(q) {
  const cfg = PRIME_POWER_CONFIG[q];
  if (!cfg) {
    throw new Error(`Unsupported projective plane order: ${q}`);
  }
  const { p, k, irred } = cfg;
  if (k === 1) {
    return {
      size: q,
      /**
       * @param {number} a
       * @param {number} b
       */
      add: (a, b) => (a + b) % p,
      /**
       * @param {number} a
       * @param {number} b
       */
      mul: (a, b) => (a * b) % p,
    };
  }
  if (!irred) {
    throw new Error(`Missing irreducible polynomial for projective plane order: ${q}`);
  }

  // Represent element 0..q-1 as base-p polynomial digits [c0, c1, ..., c_{k-1}]
  /**
   * @param {number} x
   * @returns {number[]}
   */
  const toPoly = (x) => {
    /** @type {number[]} */
    const coeffs = new Array(k).fill(0);
    let v = x;
    for (let i = 0; i < k; i++) {
      coeffs[i] = v % p;
      v = Math.floor(v / p);
    }
    return coeffs;
  };
  /**
   * @param {number[]} coeffs
   * @returns {number}
   */
  const fromPoly = (coeffs) => {
    let v = 0;
    let mul = 1;
    for (let i = 0; i < k; i++) {
      v += coeffs[i] * mul;
      mul *= p;
    }
    return v;
  };

  /** @type {number[][]} */
  const addTable = Array.from({ length: q }, () => new Array(q).fill(0));
  /** @type {number[][]} */
  const mulTable = Array.from({ length: q }, () => new Array(q).fill(0));

  for (let a = 0; a < q; a++) {
    const pa = toPoly(a);
    for (let b = 0; b < q; b++) {
      const pb = toPoly(b);

      // Polynomial addition mod p
      const sum = new Array(k).fill(0);
      for (let i = 0; i < k; i++) {
        sum[i] = (pa[i] + pb[i]) % p;
      }
      addTable[a][b] = fromPoly(sum);

      // Polynomial multiplication mod (p, irred)
      const prod = new Array(2 * k - 1).fill(0);
      for (let i = 0; i < k; i++) {
        for (let j = 0; j < k; j++) {
          prod[i + j] = (prod[i + j] + pa[i] * pb[j]) % p;
        }
      }
      // Reduce degree >= k using monic irreducible polynomial (irred[k] === 1)
      for (let deg = prod.length - 1; deg >= k; deg--) {
        const factor = prod[deg];
        if (factor === 0) continue;
        for (let j = 0; j <= k; j++) {
          const idx = deg - k + j;
          prod[idx] = (((prod[idx] - factor * irred[j]) % p) + p) % p;
        }
      }
      mulTable[a][b] = fromPoly(prod.slice(0, k));
    }
  }

  return {
    size: q,
    /**
     * @param {number} a
     * @param {number} b
     */
    add: (a, b) => addTable[a][b],
    /**
     * @param {number} a
     * @param {number} b
     */
    mul: (a, b) => mulTable[a][b],
  };
}

/**
 * Generates a finite projective plane of prime-power order `n`.
 * Returns `n^2 + n + 1` cards, each containing `n + 1` symbol indices in `0 .. n^2 + n`.
 * Every pair of distinct cards shares EXACTLY ONE symbol.
 *
 * @param {number} n
 * @returns {number[][]}
 */
export function generateProjectivePlane(n) {
  const field = createFiniteField(n);
  /** @type {number[][]} */
  const cards = [];

  // 1. Line at infinity: symbols 0..n
  const infinityCard = [];
  for (let i = 0; i <= n; i++) {
    infinityCard.push(i);
  }
  cards.push(infinityCard);

  // 2. n vertical lines through symbol 0: [0, n+1 + a*n + b for b=0..n-1]
  for (let a = 0; a < n; a++) {
    const card = [0];
    for (let b = 0; b < n; b++) {
      card.push(n + 1 + a * n + b);
    }
    cards.push(card);
  }

  // 3. n^2 affine lines y = m*x + c through slope symbol (m + 1)
  for (let m = 0; m < n; m++) {
    for (let c = 0; c < n; c++) {
      const card = [m + 1];
      for (let x = 0; x < n; x++) {
        const y = field.add(field.mul(m, x), c);
        card.push(n + 1 + x * n + y);
      }
      cards.push(card);
    }
  }

  return cards;
}

/**
 * Picks the best projective plane order for the available image count.
 * - 57+ images -> order 7 (57 images, 8 per card)
 * - 31..56 images -> order 5 (31 images, 6 per card)
 * - < 31 images -> order 5 (31 images, 6 per card; caller tops up with placeholders)
 *
 * @param {number} imageCount
 * @param {number | null} [preferredOrder]
 * @returns {DeckTier}
 */
export function selectDeckTier(imageCount, preferredOrder = null) {
  if (preferredOrder && PRIME_POWER_CONFIG[preferredOrder]) {
    const needed = preferredOrder * preferredOrder + preferredOrder + 1;
    if (imageCount >= needed) {
      return { order: preferredOrder, needed, symbolsPerCard: preferredOrder + 1 };
    }
  }
  if (imageCount >= 57) {
    return { order: 7, needed: 57, symbolsPerCard: 8 };
  }
  return { order: 5, needed: 31, symbolsPerCard: 6 };
}

/**
 * @template T
 * @param {readonly T[]} array
 * @param {() => number} [rng]
 * @returns {T[]}
 */
export function shuffle(array, rng = Math.random) {
  const copy = [...array];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// ---------------------------------------------------------------------------
// Non-overlapping circular card layout generator
// ---------------------------------------------------------------------------

/**
 * Generates normalized circular layout items:
 * [{ imageId, x, y, r, rot }] inside the unit circle centered at (0.5, 0.5), radius 0.5.
 * Each item is guaranteed to lie within the card circle and not overlap any other item.
 *
 * @param {string[]} imageIds
 * @param {() => number} [rng]
 * @param {{ randomRotation?: boolean }} [options]
 * @returns {CardLayoutItem[]}
 */
export function generateCardLayout(imageIds, rng = Math.random, options = {}) {
  const { randomRotation = true } = options;
  const count = imageIds.length;
  const shuffledIds = shuffle(imageIds, rng);

  // Dramatic icon size variation (~2.3x-2.5x largest to smallest) while keeping
  // even the smallest icon comfortable to tap on a phone screen.
  let baseRadii;
  if (count <= 6) {
    baseRadii = [0.19, 0.158, 0.134, 0.114, 0.096, 0.08].slice(0, count);
  } else if (count === 8) {
    baseRadii = [0.168, 0.144, 0.125, 0.11, 0.098, 0.088, 0.079, 0.072];
  } else {
    const scale = Math.sqrt(8 / count);
    baseRadii = Array.from({ length: count }, (_, i) => {
      const t = i / Math.max(1, count - 1);
      return (0.168 - t * 0.102) * scale;
    });
  }

  // Slight per-card jitter on radii + per-item random angles (0..359 deg)
  const radii = baseRadii.map((r) => r * (0.93 + rng() * 0.12));
  const rotations = shuffledIds.map(() =>
    randomRotation ? Math.floor(rng() * 360) : 0
  );
  const padding = 0.009;
  const maxCardR = 0.476; // dense organic icon packing inside 0.5 radius

  for (let attempt = 0; attempt < 25; attempt++) {
    const shrink = attempt < 8 ? 1 : Math.max(0.76, 1 - (attempt - 7) * 0.02);
    const items = shuffledIds.map((imageId, index) => {
      const r = radii[index] * shrink;
      // Seed positions: first near center-ish, rest around golden angle rings
      let dist;
      let angle;
      if (index === 0) {
        dist = rng() * 0.16;
        angle = rng() * Math.PI * 2;
      } else {
        const frac = index / count;
        dist = 0.14 + frac * (maxCardR - r - 0.14) * (0.72 + rng() * 0.28);
        angle = index * 2.39996 + rng() * 0.7;
      }
      return {
        imageId,
        x: 0.5 + Math.cos(angle) * dist,
        y: 0.5 + Math.sin(angle) * dist,
        r,
        rot: rotations[index],
      };
    });

    // Relax pairwise overlaps + keep inside circle
    for (let iter = 0; iter < 120; iter++) {
      let moved = false;
      for (let i = 0; i < items.length; i++) {
        for (let j = i + 1; j < items.length; j++) {
          const a = items[i];
          const b = items[j];
          let dx = b.x - a.x;
          let dy = b.y - a.y;
          let dist = Math.hypot(dx, dy);
          const minDist = a.r + b.r + padding;
          if (dist < minDist) {
            if (dist < 1e-5) {
              const ang = rng() * Math.PI * 2;
              dx = Math.cos(ang);
              dy = Math.sin(ang);
              dist = 1;
            }
            const push = (minDist - dist) * 0.55;
            const nx = dx / dist;
            const ny = dy / dist;
            a.x -= nx * push;
            a.y -= ny * push;
            b.x += nx * push;
            b.y += ny * push;
            moved = true;
          }
        }
      }

      // Clamp to inner card boundary
      for (const item of items) {
        const dx = item.x - 0.5;
        const dy = item.y - 0.5;
        const dist = Math.hypot(dx, dy);
        const limit = maxCardR - item.r;
        if (dist > limit && dist > 1e-5) {
          item.x = 0.5 + (dx / dist) * limit;
          item.y = 0.5 + (dy / dist) * limit;
          moved = true;
        }
      }

      if (!moved) break;
    }

    // Verify strict non-overlap & containment
    let valid = true;
    for (let i = 0; i < items.length && valid; i++) {
      const a = items[i];
      if (Math.hypot(a.x - 0.5, a.y - 0.5) + a.r > 0.49) {
        valid = false;
        break;
      }
      for (let j = i + 1; j < items.length; j++) {
        const b = items[j];
        if (Math.hypot(b.x - a.x, b.y - a.y) < a.r + b.r + 0.004) {
          valid = false;
          break;
        }
      }
    }

    if (valid) {
      return items.map((item) => ({
        imageId: item.imageId,
        x: Math.round(item.x * 10000) / 10000,
        y: Math.round(item.y * 10000) / 10000,
        r: Math.round(item.r * 10000) / 10000,
        rot: item.rot,
      }));
    }
  }

  // Fallback ring layout (guaranteed valid)
  const fallbackR = Math.min(0.11, 0.34 / Math.max(2, count * 0.5));
  const ringR = 0.46 - fallbackR;
  return shuffledIds.map((imageId, i) => {
    const angle = (i / count) * Math.PI * 2;
    return {
      imageId,
      x: Math.round((0.5 + Math.cos(angle) * ringR) * 10000) / 10000,
      y: Math.round((0.5 + Math.sin(angle) * ringR) * 10000) / 10000,
      r: Math.round(fallbackR * 10000) / 10000,
      rot: rotations[i],
    };
  });
}

// ---------------------------------------------------------------------------
// Match Tap Game Engine (Modes: solo, race, blitz)
// ---------------------------------------------------------------------------

export const WRONG_PENALTY_MS = 2500;
export const BLITZ_CYCLE_DELAY = 4;

export class SpotGameEngine {
  /**
   * @param {SpotGameEngineOptions} options
   */
  constructor(options) {
    this.mode = options.mode;
    this.rng = options.rng ?? Math.random;
    this.randomRotation = options.randomRotation ?? true;
    this.startedAt = options.nowMs ?? Date.now();
    /** @type {number | null} */
    this.endedAt = null;
    this.finished = false;
    this.roundId = 1;

    this.deckSize =
      options.mode === "solo"
        ? Math.max(3, Math.min(12, options.deckSize ?? 6))
        : options.mode === "race"
          ? Math.max(4, Math.min(12, options.deckSize ?? 5))
          : 0;
    this.durationMs = (options.durationSec ?? 60) * 1000;

    // Build projective plane deck from images
    const tier = selectDeckTier(options.images.length, options.preferredOrder);
    if (options.images.length < tier.needed) {
      throw new Error(
        `Need at least ${tier.needed} images for order ${tier.order}, got ${options.images.length}`
      );
    }
    this.order = tier.order;
    this.symbolsPerCard = tier.symbolsPerCard;
    this.selectedImages = shuffle(options.images, this.rng).slice(0, tier.needed);
    /** @type {Map<string, CatalogImageReference>} */
    this.imageById = new Map(this.selectedImages.map((img) => [img.id, img]));

    const rawPlane = generateProjectivePlane(this.order);
    /** @type {CardDefinition[]} */
    this.cards = rawPlane.map((symbolIndices, cardId) => ({
      cardId,
      imageIds: symbolIndices.map((idx) => this.selectedImages[idx].id),
    }));
    this.deckPoolOrder = shuffle(
      this.cards.map((c) => c.cardId),
      this.rng
    );
    this.poolCursor = 0;

    // Determine active players
    const allPlayers = options.players;
    if (allPlayers.length === 0) {
      throw new Error("At least 1 player is required");
    }

    /** @type {string | null} */
    this.soloPlayerId =
      this.mode === "solo"
        ? options.soloPlayerId && allPlayers.some((p) => p.id === options.soloPlayerId)
          ? options.soloPlayerId
          : allPlayers[0].id
        : null;

    /** @type {string[]} */
    this.activePlayerIds =
      this.mode === "solo" && this.soloPlayerId !== null
        ? [this.soloPlayerId]
        : allPlayers.map((p) => p.id);

    // Podium target for Race: top 3 (or min(3, players - 1) for 2-3 players, 1 for 1 player)
    this.raceFinishTarget =
      this.activePlayerIds.length <= 1
        ? 1
        : Math.min(3, this.activePlayerIds.length - 1);

    // Player states
    /** @type {Map<string, SpotPlayerState>} */
    this.players = new Map();
    for (const p of allPlayers) {
      const isActive = this.activePlayerIds.includes(p.id);
      this.players.set(p.id, {
        id: p.id,
        name: p.name,
        color: p.color ?? "#38bdf8",
        isActive,
        activeCardId: null,
        activeLayout: null,
        cardSeq: 0,
        remaining: this.mode === "blitz" ? Infinity : this.deckSize,
        drawnNewCount: 0,
        postponedQueue: [], // cardIds postponed via Cycle (Modes 1 & 2)
        blitzCycleQueue: [], // { cardId, dueAtDraw } for Mode 3
        blitzDrawCount: 0,
        seenOrder: [], // ordered list of cardIds seen by this player
        seenSet: new Set(),
        score: 0,
        lastScoreAt: 0,
        timeline: [{ tMs: 0, score: 0 }],
        splits: [], // Solo mode: [{ imageId, splitMs, elapsedMs }]
        cardShownAt: this.startedAt,
        lockoutUntil: 0,
        finishedAt: null,
        finishPlace: null,
      });
    }

    /** @type {string[]} */
    this.podium = []; // ordered playerIds who finished in Race

    // Deal initial TV card
    this.tvCardId = this._drawRawCardId(new Set());
    this.tvLayout = generateCardLayout(this.cards[this.tvCardId].imageIds, this.rng, {
      randomRotation: this.randomRotation,
    });

    // Deal initial card for every active player
    for (const playerId of this.activePlayerIds) {
      const state = this.players.get(playerId);
      if (!state) continue;
      const cardId = this._pickFreshCardForPlayer(state);
      this._assignActiveCard(state, cardId, this.startedAt);
      state.drawnNewCount = 1;
    }
  }

  /**
   * @param {string | null} [excludePlayerId]
   * @returns {Set<number>}
   */
  _getCurrentlyVisibleCardIds(excludePlayerId = null) {
    /** @type {Set<number>} */
    const visible = new Set();
    if (typeof this.tvCardId === "number") visible.add(this.tvCardId);
    for (const state of this.players.values()) {
      if (state.id === excludePlayerId) continue;
      if (state.activeCardId !== null) visible.add(state.activeCardId);
    }
    return visible;
  }

  /**
   * @param {string} excludePlayerId
   * @returns {Set<number>}
   */
  _getOtherPostponedCardIds(excludePlayerId) {
    /** @type {Set<number>} */
    const postponed = new Set();
    for (const state of this.players.values()) {
      if (state.id === excludePlayerId) continue;
      for (const cid of state.postponedQueue) postponed.add(cid);
      for (const entry of state.blitzCycleQueue) postponed.add(entry.cardId);
    }
    return postponed;
  }

  /**
   * @param {Set<number>} excluded
   * @returns {number}
   */
  _drawRawCardId(excluded) {
    for (let i = 0; i < this.deckPoolOrder.length; i++) {
      const idx = (this.poolCursor + i) % this.deckPoolOrder.length;
      const cid = this.deckPoolOrder[idx];
      if (!excluded.has(cid)) {
        this.poolCursor = (idx + 1) % this.deckPoolOrder.length;
        return cid;
      }
    }
    throw new Error("No available cards in pool");
  }

  /**
   * @param {SpotPlayerState} state
   * @param {Set<number> | null} [extraExcluded]
   * @returns {number}
   */
  _pickFreshCardForPlayer(state, extraExcluded = null) {
    const visible = this._getCurrentlyVisibleCardIds(state.id);
    if (state.activeCardId !== null) visible.add(state.activeCardId);
    if (extraExcluded) {
      for (const id of extraExcluded) visible.add(id);
    }

    const otherPostponed = this._getOtherPostponedCardIds(state.id);

    // Priority 1: Not visible anywhere, not seen by player, not postponed by anyone else
    const strictExcluded = new Set([...visible, ...state.seenSet, ...otherPostponed]);
    if (strictExcluded.size < this.cards.length) {
      return this._drawRawCardId(strictExcluded);
    }

    // Priority 2: Not visible anywhere, not seen by player (allow taking someone else's postponed)
    const unseenExcluded = new Set([...visible, ...state.seenSet]);
    if (unseenExcluded.size < this.cards.length) {
      return this._drawRawCardId(unseenExcluded);
    }

    // Priority 3 (endless Timed Blitz overflow): recycle oldest seen card not currently visible
    for (const oldestId of state.seenOrder) {
      if (!visible.has(oldestId)) {
        return oldestId;
      }
    }

    // Absolute fallback: any card not currently visible
    return this._drawRawCardId(visible);
  }

  /**
   * @param {SpotPlayerState} state
   * @param {number} cardId
   * @param {number} nowMs
   */
  _assignActiveCard(state, cardId, nowMs) {
    state.activeCardId = cardId;
    state.cardSeq += 1;
    state.activeLayout = generateCardLayout(this.cards[cardId].imageIds, this.rng, {
      randomRotation: this.randomRotation,
    });
    state.cardShownAt = nowMs;
    if (!state.seenSet.has(cardId)) {
      state.seenSet.add(cardId);
      state.seenOrder.push(cardId);
    } else {
      // Move to back of seenOrder so oldest-seen recycling stays LRU
      state.seenOrder = state.seenOrder.filter((id) => id !== cardId);
      state.seenOrder.push(cardId);
    }
  }

  /**
   * @param {SpotPlayerState} state
   * @param {number} nowMs
   */
  _drawNextCardForPlayer(state, nowMs) {
    if (this.mode === "blitz") {
      state.blitzDrawCount += 1;
      const visible = this._getCurrentlyVisibleCardIds(state.id);
      // Check if a postponed (cycled) card is due now and not visible on another screen
      const dueIdx = state.blitzCycleQueue.findIndex(
        (entry) => entry.dueAtDraw <= state.blitzDrawCount && !visible.has(entry.cardId)
      );
      if (dueIdx !== -1) {
        const [entry] = state.blitzCycleQueue.splice(dueIdx, 1);
        this._assignActiveCard(state, entry.cardId, nowMs);
        return;
      }
      const nextId = this._pickFreshCardForPlayer(state);
      this._assignActiveCard(state, nextId, nowMs);
      return;
    }

    // Modes 1 & 2 (fixed hand size)
    if (state.drawnNewCount < this.deckSize) {
      const nextId = this._pickFreshCardForPlayer(state);
      state.drawnNewCount += 1;
      this._assignActiveCard(state, nextId, nowMs);
      return;
    }

    // All initial cards have been drawn once -> pull from postponedQueue
    const visible = this._getCurrentlyVisibleCardIds(state.id);
    const availIdx = state.postponedQueue.findIndex((cid) => !visible.has(cid));
    if (availIdx !== -1) {
      const [cid] = state.postponedQueue.splice(availIdx, 1);
      this._assignActiveCard(state, cid, nowMs);
      return;
    }

    // Ultra-rare edge case: every remaining postponed card is currently on TV/another phone.
    // Substitute a fresh unseen card so the player is never deadlocked.
    const fallbackId = this._pickFreshCardForPlayer(state);
    if (state.postponedQueue.length > 0) {
      state.postponedQueue.shift();
    }
    this._assignActiveCard(state, fallbackId, nowMs);
  }

  /**
   * @param {string} playerId
   * @returns {string | null}
   */
  getMatchingImageId(playerId) {
    const state = this.players.get(playerId);
    if (!state || state.activeCardId === null || typeof this.tvCardId !== "number") return null;
    const tvSet = new Set(this.cards[this.tvCardId].imageIds);
    for (const imgId of this.cards[state.activeCardId].imageIds) {
      if (tvSet.has(imgId)) return imgId;
    }
    return null;
  }

  /**
   * @param {string} playerId
   * @param {number} [nowMs]
   * @returns {boolean}
   */
  canCycle(playerId, nowMs = Date.now()) {
    if (this.finished) return false;
    const state = this.players.get(playerId);
    if (!state || !state.isActive || state.activeCardId === null) return false;
    if (state.finishedAt !== null) return false;
    if (nowMs < state.lockoutUntil) return false;
    if (this.mode !== "blitz" && state.remaining <= 1) return false;
    return true;
  }

  /**
   * @param {string} playerId
   * @param {number} [nowMs]
   * @returns {CycleCardResult}
   */
  cycleCard(playerId, nowMs = Date.now()) {
    if (!this.canCycle(playerId, nowMs)) {
      return { status: "ignored" };
    }
    const state = this.players.get(playerId);
    if (!state || state.activeCardId === null) {
      return { status: "ignored" };
    }
    const currentCardId = state.activeCardId;

    if (this.mode === "blitz") {
      state.blitzCycleQueue.push({
        cardId: currentCardId,
        dueAtDraw: state.blitzDrawCount + BLITZ_CYCLE_DELAY,
      });
      state.activeCardId = null;
      this._drawNextCardForPlayer(state, nowMs);
      return {
        status: "cycled",
        card: this.getPlayerCardPayload(playerId),
      };
    }

    // Modes 1 & 2: move current card to the back of this player's deck (postpone, never avoid)
    state.postponedQueue.push(currentCardId);
    state.activeCardId = null;
    this._drawNextCardForPlayer(state, nowMs);

    return {
      status: "cycled",
      card: this.getPlayerCardPayload(playerId),
    };
  }

  /**
   * @param {string} playerId
   * @param {string} imageId
   * @param {number} roundId
   * @param {number} [nowMs]
   * @returns {SubmitGuessResult}
   */
  submitGuess(playerId, imageId, roundId, nowMs = Date.now()) {
    if (this.finished) {
      return { status: "ended" };
    }
    const state = this.players.get(playerId);
    if (!state || !state.isActive || state.activeCardId === null || state.finishedAt !== null) {
      return { status: "ignored" };
    }
    if (nowMs < state.lockoutUntil) {
      return { status: "locked", remainingMs: state.lockoutUntil - nowMs };
    }

    // Check if Blitz timer has expired
    if (this.mode === "blitz" && nowMs - this.startedAt >= this.durationMs) {
      this.endBlitz(this.startedAt + this.durationMs);
      return { status: "ended" };
    }

    const tvSymbols = this.cards[this.tvCardId].imageIds;
    const playerSymbols = this.cards[state.activeCardId].imageIds;
    const isMatch = tvSymbols.includes(imageId) && playerSymbols.includes(imageId);

    // If the tapped image IS the real match with the current TV card, ALWAYS accept it—
    // even if round_sync hadn't arrived on the phone yet (players see the physical TV first!).
    // Only use roundId to forgive non-matching stale taps from the just-finished round.
    if (!isMatch) {
      if (roundId !== this.roundId) {
        return { status: "stale" };
      }
      state.lockoutUntil = nowMs + WRONG_PENALTY_MS;
      return {
        status: "wrong",
        lockoutMs: WRONG_PENALTY_MS,
      };
    }

    // MATCH! Move the player's exact card layout (positions, sizes, rotations) up onto the TV!
    const elapsedMs = Math.max(0, nowMs - this.startedAt);
    const splitMs = Math.max(0, nowMs - state.cardShownAt);
    const matchedCardId = state.activeCardId;
    const matchedLayout = state.activeLayout
      ? state.activeLayout.map((item) => ({ ...item }))
      : generateCardLayout(this.cards[matchedCardId].imageIds, this.rng, {
          randomRotation: this.randomRotation,
        });

    this.roundId += 1;
    this.tvCardId = matchedCardId;
    this.tvLayout = matchedLayout;

    state.score += 1;
    state.lastScoreAt = elapsedMs;
    state.timeline.push({ tMs: elapsedMs, score: state.score });

    if (this.mode === "solo") {
      state.splits.push({ imageId, splitMs, elapsedMs });
      state.remaining -= 1;
      if (state.remaining <= 0) {
        state.activeCardId = null;
        state.activeLayout = null;
        state.finishedAt = elapsedMs;
        state.finishPlace = 1;
        this.podium.push(playerId);
        this.finished = true;
        this.endedAt = nowMs;
      } else {
        state.activeCardId = null;
        this._drawNextCardForPlayer(state, nowMs);
      }
    } else if (this.mode === "race") {
      state.remaining -= 1;
      if (state.remaining <= 0) {
        state.activeCardId = null;
        state.activeLayout = null;
        state.finishedAt = elapsedMs;
        this.podium.push(playerId);
        state.finishPlace = this.podium.length;
        if (this.podium.length >= this.raceFinishTarget) {
          this.finished = true;
          this.endedAt = nowMs;
        }
      } else {
        state.activeCardId = null;
        this._drawNextCardForPlayer(state, nowMs);
      }
    } else {
      // Blitz: endless draw
      state.activeCardId = null;
      this._drawNextCardForPlayer(state, nowMs);
    }

    return {
      status: "match",
      playerId,
      playerName: state.name,
      playerColor: state.color,
      imageId,
      image: this.imageById.get(imageId),
      roundId: this.roundId,
      elapsedMs,
      splitMs,
      playerFinished: state.finishedAt !== null,
      finishPlace: state.finishPlace,
      gameFinished: this.finished,
      tvCard: this.getTvCardPayload(),
    };
  }

  /**
   * @param {number} [nowMs]
   * @returns {GameSummary}
   */
  endBlitz(nowMs = Date.now()) {
    if (this.finished) return this.getSummary();
    this.finished = true;
    this.endedAt = nowMs;
    const finalElapsed = Math.min(this.durationMs, Math.max(0, nowMs - this.startedAt));
    for (const state of this.players.values()) {
      if (!state.isActive) continue;
      const last = state.timeline[state.timeline.length - 1];
      if (!last || last.tMs < finalElapsed) {
        state.timeline.push({ tMs: finalElapsed, score: state.score });
      }
    }
    return this.getSummary();
  }

  /** @returns {ConsoleCardPayload} */
  getTvCardPayload() {
    return {
      roundId: this.roundId,
      cardId: this.tvCardId,
      items: this.tvLayout,
    };
  }

  /**
   * @param {string} playerId
   * @returns {PlayerCardPayload | null}
   */
  getPlayerCardPayload(playerId) {
    const state = this.players.get(playerId);
    if (!state) return null;
    return {
      roundId: this.roundId,
      mode: this.mode,
      isActive: state.isActive,
      cardId: state.activeCardId,
      cardSeq: state.cardSeq,
      items: state.activeLayout,
      remaining: state.remaining === Infinity ? null : state.remaining,
      score: state.score,
      canCycle: this.mode === "blitz" ? state.isActive && !this.finished : state.remaining > 1 && !this.finished,
      finished: state.finishedAt !== null,
      finishPlace: state.finishPlace,
      finishedAt: state.finishedAt,
    };
  }

  /** @returns {SpotPlayerState[]} */
  getStandings() {
    const active = [...this.players.values()].filter((p) => p.isActive);
    if (this.mode === "race") {
      return active.sort((a, b) => {
        if (a.finishPlace !== null && b.finishPlace !== null) {
          return a.finishPlace - b.finishPlace;
        }
        if (a.finishPlace !== null) return -1;
        if (b.finishPlace !== null) return 1;
        if (a.remaining !== b.remaining) return a.remaining - b.remaining;
        return a.lastScoreAt - b.lastScoreAt;
      });
    }
    // Blitz or Solo: highest score first, ties broken by earliest time reaching that score
    return active.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.lastScoreAt - b.lastScoreAt;
    });
  }

  /** @returns {GameSummary} */
  getSummary() {
    const standings = this.getStandings();
    const durationMs =
      this.mode === "blitz"
        ? this.durationMs
        : Math.max(0, (this.endedAt ?? Date.now()) - this.startedAt);

    if (this.mode === "solo") {
      const solo = this.soloPlayerId ? this.players.get(this.soloPlayerId) : undefined;
      if (!solo) {
        throw new Error("Missing solo player state");
      }
      return {
        mode: "solo",
        deckSize: this.deckSize,
        player: {
          id: solo.id,
          name: solo.name,
          color: solo.color,
          totalMs: solo.finishedAt ?? durationMs,
          splits: solo.splits.map((s) => ({
            ...s,
            image: this.imageById.get(s.imageId),
          })),
        },
      };
    }

    if (this.mode === "race") {
      return {
        mode: "race",
        deckSize: this.deckSize,
        durationMs: Math.max(1000, durationMs),
        standings: standings.map((p, index) => ({
          rank: index + 1,
          id: p.id,
          name: p.name,
          color: p.color,
          score: p.score,
          remaining: p.remaining,
          finishedAt: p.finishedAt,
          finishPlace: p.finishPlace,
          timeline: p.timeline,
        })),
      };
    }

    // Blitz
    return {
      mode: "blitz",
      durationMs: this.durationMs,
      standings: standings.map((p, index) => ({
        rank: index + 1,
        id: p.id,
        name: p.name,
        color: p.color,
        score: p.score,
        lastScoreAt: p.lastScoreAt,
        timeline: p.timeline,
      })),
    };
  }
}
