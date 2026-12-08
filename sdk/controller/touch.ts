export interface PreventMobileZoomOptions {
  /** Also block double-click zoom on the document. Defaults to false. */
  doubleClick?: boolean;
}

/**
 * Prevent iOS Safari pinch/gesture zoom (and optionally double-tap zoom)
 * plus non-passive `touchstart` on interactive control elements.
 */
export function preventMobileZoom(
  touchElements: Iterable<EventTarget | null | undefined> = [],
  options: PreventMobileZoomOptions = {}
): void {
  if (typeof document === "undefined") return;
  const prevent = (event: Event) => event.preventDefault();
  const elements = Array.from(touchElements).filter(
    (element): element is EventTarget => Boolean(element)
  );

  document.addEventListener("gesturestart", prevent);
  if (options.doubleClick) {
    document.addEventListener("dblclick", prevent);
  }
  for (const element of elements) {
    element.addEventListener("touchstart", prevent, { passive: false });
  }
}
