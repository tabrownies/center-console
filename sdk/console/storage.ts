import type {
  GameToShellBridgeMessage,
  ShellToGameBridgeMessage,
} from "../protocol.js";

const STORAGE_REQUEST_TIMEOUT_MILLISECONDS = 3_000;

export interface ConsoleGameStorage {
  get<T = unknown>(key: string): Promise<T | null>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  list(): Promise<string[]>;
}

export interface ConsoleGameStorageOptions {
  bridgeMode: boolean;
  getGameId: () => string;
  postToShell: (message: GameToShellBridgeMessage) => void;
}

/**
 * Create a scoped per-game persistent key-value store.
 * - In Electron sandboxed iframe mode (`bridgeMode: true`), operations are routed over
 *   `postMessage` to the Electron host and stored under `userData/game_storage/<gameId>.json`.
 * - In browser/LAN standalone mode, keys are isolated in `localStorage` by game ID
 *   (falling back to an in-memory map if `localStorage` is unavailable).
 */
export function createConsoleGameStorage(
  options: ConsoleGameStorageOptions
): ConsoleGameStorage {
  const { bridgeMode, getGameId, postToShell } = options;
  const memoryFallback = new Map<string, string>();
  const pendingRequests = new Map<
    string,
    {
      resolve: (response: {
        ok: boolean;
        value?: unknown;
        keys?: string[];
        error?: string;
      }) => void;
      timer: ReturnType<typeof setTimeout>;
    }
  >();
  let requestSequence = 0;

  if (bridgeMode && typeof window !== "undefined") {
    window.addEventListener("message", (event) => {
      const data = event.data as ShellToGameBridgeMessage | undefined;
      if (
        !data ||
        data.__ccBridge !== true ||
        data.channel !== "storage_response"
      ) {
        return;
      }
      const pending = pendingRequests.get(data.requestId);
      if (!pending) return;
      clearTimeout(pending.timer);
      pendingRequests.delete(data.requestId);
      pending.resolve({
        ok: data.ok,
        value: data.value,
        keys: data.keys,
        error: data.error,
      });
    });
  }

  const storagePrefix = () =>
    `centerconsole_game_storage_${getGameId() || "default"}:`;

  const requestFromShell = (
    operation: "get" | "set" | "delete" | "list",
    key?: string,
    value?: unknown
  ): Promise<{
    ok: boolean;
    value?: unknown;
    keys?: string[];
    error?: string;
  }> => {
    const requestId = `storage_${++requestSequence}_${Date.now()}`;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        pendingRequests.delete(requestId);
        resolve({ ok: false, error: "Storage request timed out" });
      }, STORAGE_REQUEST_TIMEOUT_MILLISECONDS);
      pendingRequests.set(requestId, { resolve, timer });
      postToShell({
        __ccBridge: true,
        channel: "storage_request",
        requestId,
        operation,
        key,
        value,
      });
    });
  };

  return {
    async get<T = unknown>(key: string): Promise<T | null> {
      if (bridgeMode) {
        const response = await requestFromShell("get", key);
        if (!response.ok || response.value === undefined) return null;
        return response.value as T;
      }
      const scopedKey = `${storagePrefix()}${key}`;
      try {
        const raw =
          typeof localStorage !== "undefined"
            ? localStorage.getItem(scopedKey)
            : (memoryFallback.get(scopedKey) ?? null);
        return raw === null ? null : (JSON.parse(raw) as T);
      } catch {
        const raw = memoryFallback.get(scopedKey) ?? null;
        return raw === null ? null : (JSON.parse(raw) as T);
      }
    },

    async set(key: string, value: unknown): Promise<void> {
      if (bridgeMode) {
        await requestFromShell("set", key, value);
        return;
      }
      const scopedKey = `${storagePrefix()}${key}`;
      const serialized = JSON.stringify(value);
      memoryFallback.set(scopedKey, serialized);
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.setItem(scopedKey, serialized);
        }
      } catch {
        // Fallback already populated
      }
    },

    async delete(key: string): Promise<void> {
      if (bridgeMode) {
        await requestFromShell("delete", key);
        return;
      }
      const scopedKey = `${storagePrefix()}${key}`;
      memoryFallback.delete(scopedKey);
      try {
        if (typeof localStorage !== "undefined") {
          localStorage.removeItem(scopedKey);
        }
      } catch {
        // ignore
      }
    },

    async list(): Promise<string[]> {
      if (bridgeMode) {
        const response = await requestFromShell("list");
        return response.ok && Array.isArray(response.keys) ? response.keys : [];
      }
      const prefix = storagePrefix();
      const keys = new Set<string>();
      for (const key of memoryFallback.keys()) {
        if (key.startsWith(prefix)) keys.add(key.slice(prefix.length));
      }
      try {
        if (typeof localStorage !== "undefined") {
          for (let index = 0; index < localStorage.length; index += 1) {
            const key = localStorage.key(index);
            if (key && key.startsWith(prefix)) {
              keys.add(key.slice(prefix.length));
            }
          }
        }
      } catch {
        // ignore
      }
      return Array.from(keys).sort();
    },
  };
}
