import { capturePointer, isDragDistance, releasePointer } from './pointer-capture.js';

export interface PointerDragPress {
  readonly pointerId: number;
  readonly x: number;
  readonly y: number;
  /** Takes the pointer once the press is a drag. */
  readonly element: HTMLElement;
  moved: boolean;
}

/**
 * One press of one pointer that becomes a drag after a short distance. Capture waits for that
 * distance: a captured press sends its click to the capturing element, never to the pressed one.
 */
export class PointerDragSession<T extends PointerDragPress> {
  press?: T;

  /** `drag` follows the pointer: on every move of a drag, and once more where it is released. */
  constructor(private readonly drag: (press: T, event: PointerEvent) => void) {}

  owns(event: PointerEvent): boolean {
    return this.press?.pointerId === event.pointerId;
  }

  /** Returns whether the pointer moved a drag. */
  move(event: PointerEvent): boolean {
    const { press } = this;
    if (!press || !this.owns(event)) return false;
    if (!press.moved) {
      if (!isDragDistance(event.clientX - press.x, event.clientY - press.y)) return false;
      press.moved = true;
      capturePointer(press.element, press.pointerId);
    }
    this.drag(press, event);
    return true;
  }

  /** A press that leaves before the drag distance keeps its pointer, so its release is never missed. */
  leave(event: PointerEvent): void {
    const { press } = this;
    if (press && this.owns(event) && press.element === event.currentTarget) capturePointer(press.element, press.pointerId);
  }

  /** Ends the press at the place of its release and returns it. */
  release(event: PointerEvent): T | undefined {
    const { press } = this;
    if (!press || !this.owns(event)) return undefined;
    if (press.moved) this.drag(press, event);
    this.end();
    return press;
  }

  end(): void {
    const { press } = this;
    // Cleared first: releasing dispatches lostpointercapture, which would cancel a live press.
    this.press = undefined;
    if (press) releasePointer(press.element, press.pointerId);
  }
}
