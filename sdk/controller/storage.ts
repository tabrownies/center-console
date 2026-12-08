const PLAYER_ID_STORAGE_KEY = "centerconsole_player_id";
const PLAYER_NAME_STORAGE_KEY = "centerconsole_player_name";
const PREFER_FALLBACK_STORAGE_KEY = "centerconsole_prefer_sse";

export const MAXIMUM_PLAYER_NAME_LENGTH = 20;

  export function readSavedPlayerId(): string | null {
    for (const getStorage of [() => localStorage, () => sessionStorage]) {
      try {
        const existing = getStorage().getItem(PLAYER_ID_STORAGE_KEY);
        if (existing) return existing;
      } catch {
        // Try next storage fallback (e.g. strict Private Browsing)
      }
    }
    return null;
  }

  export function writeSavedPlayerId(playerId: string): void {
    for (const getStorage of [() => localStorage, () => sessionStorage]) {
      try {
        getStorage().setItem(PLAYER_ID_STORAGE_KEY, playerId);
        return;
      } catch {
        // Try next storage fallback (e.g. strict Private Browsing)
      }
    }
  }

  export function readSavedPlayerName(): string {
    for (const getStorage of [() => localStorage, () => sessionStorage]) {
      try {
        const value = getStorage().getItem(PLAYER_NAME_STORAGE_KEY);
        if (value) return value.trim().slice(0, MAXIMUM_PLAYER_NAME_LENGTH);
      } catch {
        // Ignore storage access errors
      }
    }
    return "";
  }

  export function writeSavedPlayerName(name: string): void {
    for (const getStorage of [() => localStorage, () => sessionStorage]) {
      try {
        getStorage().setItem(PLAYER_NAME_STORAGE_KEY, name);
      } catch {
        // Ignore storage access errors
      }
    }
  }

  export function readPreferFallbackTransport(): boolean {
    try {
      return sessionStorage.getItem(PREFER_FALLBACK_STORAGE_KEY) === "1";
    } catch {
      return false;
    }
  }

  export function writePreferFallbackTransport(): void {
    try {
      sessionStorage.setItem(PREFER_FALLBACK_STORAGE_KEY, "1");
    } catch {
      // Ignore storage access errors
    }
  }
