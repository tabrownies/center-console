import type { Stick } from "../../protocol.js";

export interface VirtualJoystickOptions {
  base: HTMLElement;
  knob: HTMLElement;
  maximumRadius?: number;
  deadzone?: number;
  controller?: { setStick(stick: Stick, x: number, y: number): void };
  stick?: Stick;
  onChange?: (x: number, y: number) => void;
}

/**
 * Wire a multi-touch pointer-tracked virtual joystick onto a base + knob element pair.
 */
export function createVirtualJoystick(options: VirtualJoystickOptions): void {
  const {
    base,
    knob,
    maximumRadius = 42,
    deadzone = 0,
    controller,
    stick = "left",
    onChange,
  } = options;

  let pointerId: number | null = null;

  const emit = (x: number, y: number) => {
    controller?.setStick(stick, x, y);
    onChange?.(x, y);
  };

  const update = (clientX: number, clientY: number) => {
    const bounds = base.getBoundingClientRect();
    const deltaX = clientX - (bounds.left + bounds.width / 2);
    const deltaY = clientY - (bounds.top + bounds.height / 2);
    const distance = Math.hypot(deltaX, deltaY);
    if (distance < deadzone) {
      knob.style.transform = "translate(-50%, -50%)";
      emit(0, 0);
      return;
    }
    const clamped = Math.min(distance, maximumRadius);
    const angle = Math.atan2(deltaY, deltaX);
    const offsetX = Math.cos(angle) * clamped;
    const offsetY = Math.sin(angle) * clamped;
    knob.style.transform = `translate(calc(-50% + ${offsetX}px), calc(-50% + ${offsetY}px))`;
    emit(offsetX / maximumRadius, offsetY / maximumRadius);
  };

  const reset = () => {
    pointerId = null;
    knob.style.transform = "translate(-50%, -50%)";
    emit(0, 0);
  };

  const onPointerDown = (event: PointerEvent) => {
    if (pointerId !== null) return;
    pointerId = event.pointerId;
    try {
      base.setPointerCapture(event.pointerId);
    } catch {
      // Fallback to window listeners
    }
    update(event.clientX, event.clientY);
  };

  const onPointerMove = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    update(event.clientX, event.clientY);
  };

  const onPointerRelease = (event: PointerEvent) => {
    if (event.pointerId !== pointerId) return;
    reset();
  };

  base.addEventListener("pointerdown", onPointerDown);
  if (typeof window !== "undefined") {
    window.addEventListener("pointermove", onPointerMove);
    window.addEventListener("pointerup", onPointerRelease);
    window.addEventListener("pointercancel", onPointerRelease);
  }
}
