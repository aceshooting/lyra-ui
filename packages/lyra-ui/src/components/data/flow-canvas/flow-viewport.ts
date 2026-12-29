import { listenUntilPointerEnd } from '../../../internal/document-pointer.js';
import { layoutScale } from '../../../internal/layout-scale.js';
import type { FitBounds } from '../../../internal/fit-transform.js';
import { isRtl } from '../../../internal/rtl.js';
import { isNativeTopLayerElement } from '../../../internal/fixed-containing-block.js';
import { wheelPanDelta, wheelZoomDelta, wheelZoomFactor } from '../../../internal/wheel-zoom.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import { capturePointer, isReleasedMouse, releasePointer } from '../../../internal/pointer-capture.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { clamp, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import type { LyraSourceBounds } from '../../../data-sources.js';
import type { LyraOrientation } from '../../../internal/shared-unions.js';

const KEYBOARD_PAN_STEP = 32;
/** Room left around the graph where a locked canvas stops panning, as in its framing. */
const LOCKED_PAN_MARGIN = 24;

export interface OwnedAnimationFrame {
  handle: number;
  owner: Window;
}

/** Viewport geometry for pointer and framing math (see `measure()`). */
export interface ViewportMeasure { left: number; top: number; width: number; height: number; scaleX: number; scaleY: number }

/** Only a primary-button press (and only the first finger of a multi-touch) starts a canvas
 *  gesture; a secondary or middle press keeps its own meaning, such as a context menu. */
export function isPrimaryPress(event: PointerEvent): boolean {
  return event.button === 0 && !(event.pointerType === 'touch' && !event.isPrimary);
}

// A top-layer descendant (such as a node's menu) keeps its own wheel and pointer gestures.
export function isFromTopLayerSurface(e: Event, boundary: EventTarget | null | undefined): boolean {
  for (const entry of e.composedPath()) {
    if (entry === boundary) break;
    if (
      isElementNode(entry) &&
      (entry.hasAttribute('data-lr-top-layer') || isNativeTopLayerElement(entry))
    ) {
      return true;
    }
  }
  return false;
}

interface ViewportHost extends HTMLElement {
  readonly orientation: LyraOrientation;
  readonly readonly: boolean;
  readonly cooperativeGestures: boolean;
  readonly panWhileReadonly: boolean;
  zoomIn(): void;
  zoomOut(): void;
  resetZoom(): void;
}

interface ViewportOptions {
  bounds(): { min: number; max: number };
  /** The extent a locked canvas may pan over. */
  content(): FitBounds | undefined;
  transformed(invalidate: boolean): void;
  scheduleChange(): void;
  requestFrame(callback: FrameRequestCallback): OwnedAnimationFrame | null;
  cancelDrag(): void;
  /** A pan or a zoom step is about to change the view. */
  moved(): void;
}

/** Owns the world transform, pan capture and the frame-scoped wheel measurement. */
export class FlowViewport {
  constructor(private readonly host: ViewportHost, private readonly options: ViewportOptions) {}

  view?: Window;

  panX = 0;
  panY = 0;
  zoom = 1;
  surface?: HTMLElement;
  #worldEl?: HTMLElement | null;
  #backgroundEl?: HTMLElement | null;
  #edgesEl?: SVGElement | null;
  #wheelMeasure: { rect: ViewportMeasure; rtl: boolean } | null = null;
  #wheelMeasureRaf: OwnedAnimationFrame | null = null;
  #pan?: {
    pointerId: number;
    target: HTMLElement;
    stopListening?: (() => void) | undefined;
    startClientX: number;
    startClientY: number;
    startPanX: number;
    startPanY: number;
    rtlFlip: number;
    scaleX: number;
    scaleY: number;
  };

  attach(surface: HTMLElement, world: HTMLElement | null): void {
    this.surface = surface;
    this.#worldEl = world;
    this.#backgroundEl = surface.querySelector<HTMLElement>('[part="background"]');
    this.#edgesEl = world?.querySelector<SVGElement>('[part="edges"]');
    surface.addEventListener('wheel', this.#onWheel, { passive: false });
    surface.addEventListener('keydown', this.#onKeyDown);
  }

  get sized(): boolean {
    return !!this.surface?.clientWidth && !!this.surface.clientHeight;
  }

  cancelWheelFrame(): void {
    const frame = this.#wheelMeasureRaf;
    if (frame == null) return;
    this.#wheelMeasure = null;
    frame.owner.cancelAnimationFrame(frame.handle);
    this.#wheelMeasureRaf = null;
  }

  snapshot(): Readonly<{ x: number; y: number; zoom: number }> {
    return Object.freeze({ x: this.panX, y: this.panY, zoom: this.zoom });
  }

  setViewport(next: { x: number; y: number; zoom: number }): void {
    this.panX = finiteNumber(next.x, this.panX);
    this.panY = finiteNumber(next.y, this.panY);
    this.zoom = this.clampZoom(next.zoom);
    this.applyWorldTransform();
  }

  frame(x: number, y: number, zoom: number): void {
    this.panX = x;
    this.panY = y;
    this.zoom = zoom;
    this.applyWorldTransform();
    this.options.scheduleChange();
  }

  reveal(x: number, y: number): void {
    if (!this.surface) return;
    const width = this.surface.clientWidth, height = this.surface.clientHeight;
    if (!width || !height) return;
    if (x * this.zoom + this.panX < 0 || x * this.zoom + this.panX > width ||
      y * this.zoom + this.panY < 0 || y * this.zoom + this.panY > height) {
      this.frame(width / 2 - x * this.zoom, height / 2 - y * this.zoom, this.zoom);
    }
  }

  sourceViewportBounds(): LyraSourceBounds {
    const rect = this.measure() ?? { width: this.host.clientWidth, height: this.host.clientHeight };
    const bound = (value: number) => clamp(value, -1_000_000, 1_000_000);
    const x = bound(-this.panX / this.zoom), y = bound(-this.panY / this.zoom);
    return Object.freeze({ x, y, width: Math.max(0, bound((rect.width - this.panX) / this.zoom) - x), height: Math.max(0, bound((rect.height - this.panY) / this.zoom) - y) });
  }

  contentPoint(clientX: number, clientY: number, rect: ViewportMeasure, rtl?: boolean): { x: number; y: number } {
    const { x, y } = this.#localPoint(clientX, clientY, rect, rtl);
    return { x: (x - this.panX) / this.zoom, y: (y - this.panY) / this.zoom };
  }

  clampZoom(z: number): number {
    const { min, max } = this.options.bounds();
    return finiteRange(z, 1, min, max);
  }

  applyWorldTransform(invalidateViewport = true): void {
    if (this.#worldEl) this.#worldEl.style.transform = `translate(${this.panX}px, ${this.panY}px) scale(${this.zoom})`;
    // These variables inherit, so each is set on the one element that reads it. On the viewport or
    // the world, every pan step would restyle all mounted cards.
    this.#edgesEl?.style.setProperty('--_lr-flow-zoom', String(this.zoom));
    // The dotted background is a viewport-sized sibling of the world, not a fixed-size child of
    // it: it follows pan and zoom through these variables, so it covers the viewport at any pan
    // distance and at the minimum zoom.
    const background = this.#backgroundEl?.style;
    background?.setProperty('--_lr-flow-pan-x', `${this.panX}px`);
    background?.setProperty('--_lr-flow-pan-y', `${this.panY}px`);
    background?.setProperty('--_lr-flow-background-zoom', String(this.zoom));
    this.options.transformed(invalidateViewport);
  }

  zoomAtCenter(nextZoom: number): void {
    const rect = this.measure();
    this.#zoomAtPoint(rect ? rect.width / 2 : 0, rect ? rect.height / 2 : 0, nextZoom);
  }

  /** Keeps the content point currently under `(localX, localY)` stationary on screen while zooming
   *  -- `localX`/`localY` are already pre-mirror world-local coordinates (see `localPoint()`). */
  #zoomAtPoint(localX: number, localY: number, nextZoom: number): void {
    const clamped = this.clampZoom(nextZoom);
    if (clamped === this.zoom) return;
    this.options.moved();
    const contentX = (localX - this.panX) / this.zoom;
    const contentY = (localY - this.panY) / this.zoom;
    this.frame(localX - contentX * clamped, localY - contentY * clamped, clamped);
  }

  /** Undo the world layer's inline-axis mirror before pointer and zoom math. */
  #localPoint(clientX: number, clientY: number, rect: ViewportMeasure, rtl = isRtl(this.host)): { x: number; y: number } {
    const x = (clientX - rect.left) / rect.scaleX;
    return {
      x: this.host.orientation === 'horizontal' && rtl ? rect.width - x : x,
      y: (clientY - rect.top) / rect.scaleY,
    };
  }

  /** -1 when horizontal RTL mirrors the canvas, else 1. Resolve it once per gesture: isRtl() reads
   *  getComputedStyle, too costly per pointermove. */
  rtlFlip(): 1 | -1 {
    return this.host.orientation === 'horizontal' && isRtl(this.host) ? -1 : 1;
  }

  dragScale(): { scaleX: number; scaleY: number } {
    const { x, y } = this.surface ? layoutScale(this.surface) : { x: 1, y: 1 };
    return { scaleX: x, scaleY: y };
  }

  /** The viewport's visual origin with its size in layout pixels and the accumulated ancestor
   *  scale, so pointer and framing math stays in the world transform's own (layout) units under a
   *  scaled or zoomed ancestor. */
  measure(): ViewportMeasure | undefined {
    const viewport = this.surface;
    if (!viewport) return undefined;
    const box = viewport.getBoundingClientRect();
    const { x, y } = layoutScale(viewport);
    return { left: box.left, top: box.top, width: box.width / x, height: box.height / y, scaleX: x, scaleY: y };
  }

  get #panLocked(): boolean {
    return this.host.readonly && !this.host.panWhileReadonly;
  }

  /** Pans to a position; a locked canvas stops at the ends of the graph. Returns whether it moved. */
  #panTo(x: number, y: number): boolean {
    let [nextX, nextY] = [x, y];
    if (this.host.readonly) {
      const content = this.options.content();
      const surface = this.surface;
      if (!content || !surface) return false;
      const stop = (next: number, current: number, min: number, max: number, size: number): number => {
        const start = LOCKED_PAN_MARGIN - min * this.zoom;
        const end = size - LOCKED_PAN_MARGIN - max * this.zoom;
        return end >= start ? current : clamp(next, Math.min(end, current), Math.max(start, current));
      };
      nextX = stop(x, this.panX, content.minX, content.maxX, surface.clientWidth);
      nextY = stop(y, this.panY, content.minY, content.maxY, surface.clientHeight);
    }
    if (nextX === this.panX && nextY === this.panY) return false;
    this.options.moved();
    this.frame(nextX, nextY, this.zoom);
    return true;
  }

  /** The wheel scrolls a locked canvas; at an end, and vertically with cooperative gestures, the page. */
  #wheelPan(e: WheelEvent): void {
    if (e.ctrlKey || e.metaKey) return;
    const { x, y } = wheelPanDelta(e, this.surface!.clientWidth, this.surface!.clientHeight);
    const down = this.host.cooperativeGestures ? 0 : y;
    if (this.#panTo(this.panX - x * this.rtlFlip(), this.panY - down)) e.preventDefault();
  }

  #onWheel = (e: WheelEvent): void => {
    if (this.#panLocked || !this.surface) return;
    if (isFromTopLayerSurface(e, this.surface)) return;
    if (this.host.readonly) {
      this.#wheelPan(e);
      return;
    }
    // A trackpad pinch arrives as Ctrl+wheel, so it keeps zooming.
    if (this.host.cooperativeGestures && !e.ctrlKey && !e.metaKey) return;
    // A horizontal swipe carries no zoom and stays with the page.
    const delta = wheelZoomDelta(e, this.surface.clientHeight);
    if (delta === 0) return;
    e.preventDefault();
    // Reuse the rect and direction within each wheel frame to avoid forced layout.
    if (!this.#wheelMeasure) {
      this.#wheelMeasure = { rect: this.measure()!, rtl: isRtl(this.host) };
      this.#wheelMeasureRaf = this.options.requestFrame(() => {
        this.#wheelMeasure = null;
        this.#wheelMeasureRaf = null;
      });
    }
    const { rect, rtl } = this.#wheelMeasure;
    const { x, y } = this.#localPoint(e.clientX, e.clientY, rect, rtl);
    this.#zoomAtPoint(x, y, this.zoom * wheelZoomFactor(delta));
  };

  /** Captures the pointer and listens until it ends. An uncaptured drag also ends when the window blurs.
   *  Without `capture` the press can still become a click of its real target. */
  listenForDrag(
    target: HTMLElement,
    pointerId: number,
    onMove: (event: Event) => void,
    onEnd: (event: PointerEvent) => void,
    capture = true,
  ): (() => void) | undefined {
    const captured = capture && capturePointer(target, pointerId);
    return this.view && listenUntilPointerEnd(this.view, onEnd, {
      // Slotted content may stop the release from bubbling.
      capture: 'end',
      lostCapture: true,
      extra: { pointermove: onMove, ...(captured ? {} : { blur: this.#onUncapturedBlur }) },
    });
  }

  startPan = (e: PointerEvent): void => {
    if (this.#panLocked || !isPrimaryPress(e)) return;
    if (isFromTopLayerSurface(e, this.surface)) return;
    this.endPan(false);
    const target = e.target as HTMLElement;
    this.#pan = {
      pointerId: e.pointerId,
      target,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startPanX: this.panX,
      startPanY: this.panY,
      rtlFlip: this.rtlFlip(),
      ...this.dragScale(),
    };
    const stopListening = this.listenForDrag(target, e.pointerId, this.#movePan, this.#finishPan);
    this.surface?.setAttribute('data-panning', '');
    this.#pan.stopListening = stopListening;
  };

  /** Without capture the release may never arrive once the window loses focus, so the pan or node
   *  drag is abandoned there instead of following the pointer after it returns. */
  #onUncapturedBlur = (event: Event): void => {
    if (event.target !== this.view) return;
    this.endPan(true);
    this.options.cancelDrag();
  };

  #movePan = (event: Event): void => {
    const e = event as PointerEvent;
    const drag = this.#pan;
    if (!drag || e.pointerId !== drag.pointerId) return;
    if (this.#panLocked || isReleasedMouse(e)) {
      this.endPan(true);
      return;
    }
    // Panning tracks the pointer's *physical* direction, so under the RTL ancestor mirror the
    // stored panX delta must be negated to still visually follow the cursor.
    this.#panTo(
      drag.startPanX + ((e.clientX - drag.startClientX) * drag.rtlFlip) / drag.scaleX,
      drag.startPanY + (e.clientY - drag.startClientY) / drag.scaleY,
    );
  };

  #finishPan = (e: PointerEvent): void => {
    if (!this.#pan || e.pointerId !== this.#pan.pointerId) return;
    this.endPan(this.#panLocked || e.type !== 'pointerup');
  };

  endPan(rollback: boolean): void {
    const drag = this.#pan;
    if (!drag) return;
    this.#pan = undefined;
    this.surface?.removeAttribute('data-panning');
    drag.stopListening?.();
    releasePointer(drag.target, drag.pointerId);
    if (rollback && (this.panX !== drag.startPanX || this.panY !== drag.startPanY)) {
      this.frame(drag.startPanX, drag.startPanY, this.zoom);
    }
  }

  #onKeyDown = (e: KeyboardEvent): void => {
    // Roving node/edge navigation is bound on each item individually and stops propagation, so
    // this only ever fires when the viewport region itself has focus.
    if (e.target !== this.surface || this.#panLocked || shouldIgnoreNavigationKey(e)) return;
    if (this.host.readonly && !e.key.startsWith('Arrow')) return;
    if (e.key === '+' || e.key === '=') {
      e.preventDefault();
      this.host.zoomIn();
    } else if (e.key === '-' || e.key === '_') {
      e.preventDefault();
      this.host.zoomOut();
    } else if (e.key === '0') {
      e.preventDefault();
      this.host.resetZoom();
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      // Physical pan follows the same mirror as a background drag.
      const step = KEYBOARD_PAN_STEP * this.rtlFlip();
      this.#panBy(e.key === 'ArrowLeft' ? step : -step, 0);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.#panBy(0, e.key === 'ArrowUp' ? KEYBOARD_PAN_STEP : -KEYBOARD_PAN_STEP);
    }
  };

  #panBy(dx: number, dy: number): void {
    this.#panTo(this.panX + dx, this.panY + dy);
  }
}
