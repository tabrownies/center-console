/**
 * Persistent played-word tracking for Blufftionary backed by browser localStorage.
 *
 * @typedef {import("../types.js").WordPrompt} WordPrompt
 * @typedef {{ getItem(key: string): string | null; setItem(key: string, value: string): void }} KeyValueStorage
 */

export const PLAYED_WORDS_STORAGE_KEY = "blufftionary_played_words";

/**
 * @param {string} word
 * @returns {string}
 */
function normalizeWordKey(word) {
  return String(word ?? "").trim().toLowerCase();
}

/**
 * Safely read browser localStorage when available.
 * @returns {KeyValueStorage | null}
 */
export function getDefaultStorage() {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Ignore restricted storage environments
  }
  return null;
}

/**
 * @param {KeyValueStorage | null} storage
 * @param {Set<string>} validWordKeys
 * @returns {Set<string>}
 */
function readPlayedWordKeys(storage, validWordKeys) {
  if (!storage) {
    return new Set();
  }
  try {
    const raw = storage.getItem(PLAYED_WORDS_STORAGE_KEY);
    if (!raw) {
      return new Set();
    }
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return new Set();
    }
    /** @type {Set<string>} */
    const restored = new Set();
    for (const item of parsed) {
      if (typeof item === "string") {
        const key = normalizeWordKey(item);
        if (validWordKeys.has(key)) {
          restored.add(key);
        }
      }
    }
    return restored;
  } catch {
    return new Set();
  }
}

/**
 * @param {KeyValueStorage | null} storage
 * @param {Set<string>} playedWordKeys
 */
function writePlayedWordKeys(storage, playedWordKeys) {
  if (!storage) {
    return;
  }
  try {
    storage.setItem(
      PLAYED_WORDS_STORAGE_KEY,
      JSON.stringify(Array.from(playedWordKeys))
    );
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Create a shuffled word deck that remembers played words in `storage` across sessions,
 * auto-resets once every word has been played, and only persists a word once `markPlayed` is called.
 *
 * @param {readonly WordPrompt[]} words
 * @param {{ storage?: KeyValueStorage | null; random?: () => number }} [options]
 */
export function createPersistentWordDeck(words, options = {}) {
  const storage =
    options.storage === undefined ? getDefaultStorage() : options.storage;
  const random = options.random ?? Math.random;

  const validWordKeys = new Set(words.map((entry) => normalizeWordKey(entry.word)));
  let playedWordKeys = readPlayedWordKeys(storage, validWordKeys);
  /** @type {WordPrompt[]} */
  let remaining = [];

  /**
   * @param {WordPrompt[]} list
   */
  function shuffleInPlace(list) {
    for (let index = list.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(random() * (index + 1));
      const temporary = list[index];
      list[index] = list[swapIndex];
      list[swapIndex] = temporary;
    }
  }

  function refillFromUnplayed() {
    let candidates = words.filter(
      (entry) => !playedWordKeys.has(normalizeWordKey(entry.word))
    );
    if (candidates.length === 0) {
      // Every word has been played — start a fresh full cycle!
      playedWordKeys = new Set();
      writePlayedWordKeys(storage, playedWordKeys);
      candidates = [...words];
    }
    shuffleInPlace(candidates);
    remaining = candidates;
  }

  return {
    /**
     * Draw the next unplayed word without marking it played yet.
     * @returns {WordPrompt}
     */
    next() {
      if (remaining.length === 0) {
        refillFromUnplayed();
      }
      return /** @type {WordPrompt} */ (remaining.pop());
    },

    /**
     * Persist a word as played (called once its real definition is revealed).
     * @param {string} word
     */
    markPlayed(word) {
      const key = normalizeWordKey(word);
      if (!validWordKeys.has(key)) {
        return;
      }
      playedWordKeys.add(key);
      remaining = remaining.filter(
        (entry) => normalizeWordKey(entry.word) !== key
      );
      writePlayedWordKeys(storage, playedWordKeys);
    },

    /**
     * Clear all played-word history so the full word bank is fresh again.
     */
    resetPlayed() {
      playedWordKeys = new Set();
      remaining = [];
      writePlayedWordKeys(storage, playedWordKeys);
    },

    /**
     * Return how many words have been played out of the full bank.
     */
    getProgress() {
      return {
        playedCount: playedWordKeys.size,
        totalCount: words.length,
      };
    },
  };
}
