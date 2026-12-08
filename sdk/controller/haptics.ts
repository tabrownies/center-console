/**
 * Safely trigger device haptics where supported (Android Chrome/Firefox).
 * Silently no-ops on unsupported browsers such as iOS Safari.
 */
export function vibrate(pattern: number | number[]): void {
  try {
    if (
      typeof navigator !== "undefined" &&
      typeof navigator.vibrate === "function"
    ) {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore unsupported or blocked vibration
  }
}
