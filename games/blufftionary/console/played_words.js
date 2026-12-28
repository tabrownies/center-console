/**
 * Persistent played-word tracking for Blufftionary backed by `consoleClient.storage`.
 *
 * @typedef {import("../types.js").WordPrompt} WordPrompt
 * @typedef {{
 *   get(key: string): Promise<unknown>;
 *   set(key: string, value: unknown): Promise<void>;
 * }} AsyncKeyValueStorage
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
 * @param {unknown} rawValue
 * @param {Set<string>} validWordKeys
 * @returns {Set<string>}
 */
function parsePlayedWordKeys(rawValue, validWordKeys) {
  if (!Array.isArray(rawValue)) {
    return new Set();
  }
  /** @type {Set<string>} */
  const restored = new Set();
  for (const item of rawValue) {
    if (typeof item === "string") {
      const key = normalizeWordKey(item);
      if (validWordKeys.has(key)) {
        restored.add(key);
      }
    }
  }
  return restored;
}

/**
 * @param {AsyncKeyValueStorage | null} storage
 * @param {Set<string>} playedWordKeys
 */
function writePlayedWordKeys(storage, playedWordKeys) {
  if (!storage) {
    return;
  }
  try {
    void Promise.resolve(
      storage.set(PLAYED_WORDS_STORAGE_KEY, Array.from(playedWordKeys))
    ).catch(() => {
      // Ignore transient storage errors
    });
  } catch {
    // Ignore synchronous storage errors
  }
}

/**
 * Create a shuffled word deck that keeps an in-memory cache synced with `storage`
 * across sessions, auto-resets once every word has been played, and only persists
 * a word once `markPlayed` is called.
 *
 * @param {readonly WordPrompt[]} words
 * @param {{ storage?: AsyncKeyValueStorage | null; random?: () => number }} [options]
 */
export function createPersistentWordDeck(words, options = {}) {
  const storage = options.storage ?? null;
  const random = options.random ?? Math.random;

  const validWordKeys = new Set(words.map((entry) => normalizeWordKey(entry.word)));
  /** @type {Set<string>} */
  let playedWordKeys = new Set();
  /** @type {WordPrompt[]} */
  let remaining = [];
  let resetGeneration = 0;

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
     * Hydrate the in-memory played-word cache from persistent storage.
     * @returns {Promise<{ playedCount: number; totalCount: number }>}
     */
    async load() {
      if (!storage) {
        return {
          playedCount: playedWordKeys.size,
          totalCount: words.length,
        };
      }
      const generationAtStart = resetGeneration;
      try {
        const storedValue = await storage.get(PLAYED_WORDS_STORAGE_KEY);
        if (generationAtStart !== resetGeneration) {
          return {
            playedCount: playedWordKeys.size,
            totalCount: words.length,
          };
        }
        const restored = parsePlayedWordKeys(storedValue, validWordKeys);
        for (const key of restored) {
          playedWordKeys.add(key);
        }
        if (remaining.length > 0 && restored.size > 0) {
          remaining = remaining.filter(
            (entry) => !playedWordKeys.has(normalizeWordKey(entry.word))
          );
        }
      } catch {
        // Ignore transient storage read failures
      }
      return {
        playedCount: playedWordKeys.size,
        totalCount: words.length,
      };
    },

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
      resetGeneration += 1;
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
