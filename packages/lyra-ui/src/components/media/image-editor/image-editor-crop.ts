import { editorBitmapBox } from './image-editor-bitmap-box.js';
import { editorImageGeometry, getEditorContext, releaseEditorCanvas, renderEditorImage, type AdjustedImage, type EditorCropRect, type EditorSettings } from './image-editor-pixels.js';
import { clamp } from '../../../internal/numbers.js';
import { isHandledOrComposingKey } from '../../../internal/key-guards.js';
import type { EditorMarkup } from './image-editor-markup.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { capturePointer, releasePointer, togglePointerGesture } from '../../../internal/pointer-capture.js';
import { leaseInlineStyleProperty, type InlineStylePropertyLease } from '../../../internal/style-property-lease.js';
import { leaseTabIndex } from '../../../internal/tab-index-lease.js';

/** Fractions of the full oriented image, measured from its physical top-left corner. */
export type { EditorCropRect } from './image-editor-pixels.js';
interface CropOptions {
  readonly rect: EditorCropRect;
  /** Fixed width/height in normalized image space. Omit for a free crop. */
  readonly ratio?: number | undefined;
  readonly minWidth: number;
  readonly minHeight: number;
  readonly description: string;
  readonly onChange: (rect: EditorCropRect) => void;
  readonly onResize?: (() => void) | undefined;
  readonly onDragEnd?: () => void;
}
type Direction = -1 | 0 | 1;
interface Handle { readonly x: Direction; readonly y: Direction }
const handles: readonly Handle[] = [
  { x: -1, y: -1 }, { x: 1, y: -1 }, { x: -1, y: 1 }, { x: 1, y: 1 },
  { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 0 }, { x: 1, y: 0 },
];
const move: Handle = { x: 0, y: 0 };

function available(start: number, length: number, direction: Direction): number {
  if (direction < 0) return start + length;
  if (direction > 0) return 1 - start;
  const center = start + length / 2;
  return 2 * Math.min(center, 1 - center);
}
function position(start: number, oldLength: number, newLength: number, direction: Direction): number {
  return clamp(start + (oldLength - newLength) * (1 - direction) / 2, 0, 1 - newLength);
}

/** @internal */
export function changeCrop(rect: EditorCropRect, handle: Handle, dx: number, dy: number,
  options: Pick<CropOptions, 'ratio' | 'minWidth' | 'minHeight'>): EditorCropRect {
  if (!handle.x && !handle.y) return { ...rect, x: clamp(rect.x + dx, 0, 1 - rect.width), y: clamp(rect.y + dy, 0, 1 - rect.height) };
  const maxWidth = available(rect.x, rect.width, handle.x);
  const maxHeight = available(rect.y, rect.height, handle.y);
  let width = rect.width + handle.x * dx;
  let height = rect.height + handle.y * dy;
  const ratio = options.ratio;
  if (ratio && Number.isFinite(ratio) && ratio > 0) {
    // Project corner drags onto the fixed-ratio diagonal; single-edge drags resize about the other axis' center.
    if (!handle.x) width = height * ratio;
    else if (handle.y) width = rect.width + (dx * handle.x + dy * handle.y / ratio) / (1 + 1 / ratio ** 2);
    const limit = Math.min(maxWidth, maxHeight * ratio);
    width = clamp(width, Math.min(limit, Math.max(options.minWidth, options.minHeight * ratio)), limit);
    height = width / ratio;
  } else {
    width = clamp(width, Math.min(options.minWidth, maxWidth), maxWidth);
    height = clamp(height, Math.min(options.minHeight, maxHeight), maxHeight);
  }
  return { x: position(rect.x, rect.width, width, handle.x), y: position(rect.y, rect.height, height, handle.y), width, height };
}

interface Drag {
  id: number; x: number; y: number; handle: Handle; rect: EditorCropRect; surface?: HTMLCanvasElement;
  /** Overlay colours resolved once per drag instead of on every frame. */
  colors?: { light: string; dark: string };
}
const dragPreviewEdge = 768;

/** Paints the crop over a freshly rendered full-frame preview and owns interactions only while enabled. */
export class EditorCropInteraction {
  private canvas?: HTMLCanvasElement;
  private options?: CropOptions;
  private drag?: Drag;
  private resizeObserver?: ResizeObserver;
  private previewSize?: { width: number; height: number };
  private readonly tabIndexLease = leaseTabIndex();
  private touchActionLease?: InlineStylePropertyLease;
  private previousDescription: string | null = null;
  private appliedDescription = '';

  /** Whether a pointer drag of the crop is in progress. */
  get dragging(): boolean { return !!this.drag; }

  connect(canvas: HTMLCanvasElement, options: CropOptions): void {
    if (this.canvas !== canvas) {
      this.disconnect();
      this.canvas = canvas;
      this.previousDescription = canvas.getAttribute('aria-description');
      if (canvas.tabIndex < 0) this.tabIndexLease.set(canvas, 0);
      this.touchActionLease = leaseInlineStyleProperty(canvas, 'touch-action', 'none');
      canvas.addEventListener('pointerdown', this.down);
      togglePointerGesture(canvas, true, this.pointerMove, this.up, this.cancel);
      canvas.addEventListener('keydown', this.key);
    }
    this.options = options;
    this.observePreview(canvas);
    this.appliedDescription = [this.previousDescription, options.description].filter(Boolean).join(' ');
    if (canvas.getAttribute('aria-description') !== this.appliedDescription) canvas.setAttribute('aria-description', this.appliedDescription);
  }

  private observePreview(canvas: HTMLCanvasElement): void {
    if (!this.options?.onResize) {
      this.resizeObserver?.disconnect();
      this.resizeObserver = undefined;
      return;
    }
    const Observer = canvas.ownerDocument.defaultView?.ResizeObserver;
    if (this.resizeObserver || !Observer) return;
    this.previewSize = editorBitmapBox(canvas);
    const observer = new Observer(() => {
      if (this.resizeObserver !== observer) return;
      const size = editorBitmapBox(canvas);
      const previous = this.previewSize;
      this.previewSize = size;
      if (size.width && size.height && (size.width !== previous?.width || size.height !== previous?.height)) {
        this.options?.onResize?.();
      }
    });
    this.resizeObserver = observer;
    observer.observe(canvas);
  }

  disconnect(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    this.options = undefined;
    this.endDrag();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.previewSize = undefined;
    canvas.removeEventListener('pointerdown', this.down);
    togglePointerGesture(canvas, false, this.pointerMove, this.up, this.cancel);
    canvas.removeEventListener('keydown', this.key);
    this.tabIndexLease.release();
    if (canvas.getAttribute('aria-description') === this.appliedDescription) {
      if (this.previousDescription === null) canvas.removeAttribute('aria-description');
      else canvas.setAttribute('aria-description', this.previousDescription);
    }
    this.touchActionLease?.release();
    this.touchActionLease = undefined;
    this.canvas = undefined;
  }

  /** Keep the displayed bitmap and all handle geometry at their configured size.
   * Only adjusted pixels need a smaller working surface during a pointer drag. */
  drawPhoto(canvas: HTMLCanvasElement, image: HTMLImageElement, settings: EditorSettings, edge: number, rect: EditorCropRect,
    markup?: EditorMarkup, adjusted?: AdjustedImage): void {
    const fullFrame = { ...settings, aspect: 0, cropScale: 100 };
    const drag = this.canvas === canvas ? this.drag : undefined;
    if (!drag || Math.min(edge, Math.max(image.naturalWidth, image.naturalHeight)) <= dragPreviewEdge ||
      !Object.values(settings.adjustments).some(value => value !== 0)) {
      renderEditorImage(canvas, image, fullFrame, edge, rect, markup, adjusted);
      return;
    }
    drag.surface ??= canvas.ownerDocument.createElement('canvas');
    renderEditorImage(drag.surface, image, fullFrame, dragPreviewEdge, rect, markup, adjusted);
    const { width, height } = editorImageGeometry(image.naturalWidth, image.naturalHeight, fullFrame, edge);
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const context = getEditorContext(canvas);
    if (!context) throw new Error('Image canvas is unavailable');
    context.clearRect(0, 0, width, height);
    context.drawImage(drag.surface, 0, 0, width, height);
  }

  draw(): void {
    const canvas = this.canvas;
    if (!canvas || !this.options) return;
    const ctx = getEditorContext(canvas);
    if (!ctx) return;
    const box = editorBitmapBox(canvas);
    // A bitmap assignment may itself resize an intrinsically sized canvas. This draw already
    // accounts for that layout when the observer subsequently delivers the new content box.
    this.previewSize = box;
    if (!box.width || !box.height) return;
    const rect = this.options.rect;
    const x = rect.x * box.width, y = rect.y * box.height;
    const w = rect.width * box.width, h = rect.height * box.height;
    const resolve = () => ({ light: resolveCanvasColor(canvas, 'var(--lr-color-on-strong-overlay)', 'white'),
      dark: resolveCanvasColor(canvas, 'var(--lr-color-overlay-strong)', 'black') });
    const { light, dark } = this.drag ? (this.drag.colors ??= resolve()) : resolve();
    ctx.save();
    ctx.setTransform(canvas.width / box.width, 0, 0, canvas.height / box.height, 0, 0);
    ctx.fillStyle = dark;
    ctx.globalAlpha = .45;
    ctx.fillRect(0, 0, box.width, y);
    ctx.fillRect(0, y + h, box.width, box.height - y - h);
    ctx.fillRect(0, y, x, h);
    ctx.fillRect(x + w, y, box.width - x - w, h);
    ctx.globalAlpha = 1;
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    for (const fraction of [1 / 3, 2 / 3]) {
      ctx.moveTo(x + w * fraction, y); ctx.lineTo(x + w * fraction, y + h);
      ctx.moveTo(x, y + h * fraction); ctx.lineTo(x + w, y + h * fraction);
    }
    ctx.strokeStyle = dark; ctx.lineWidth = 3; ctx.stroke();
    ctx.strokeStyle = light; ctx.lineWidth = 1; ctx.stroke();
    for (const handle of handles) {
      const hx = x + w * (handle.x + 1) / 2, hy = y + h * (handle.y + 1) / 2;
      ctx.fillStyle = dark; ctx.fillRect(hx - 4, hy - 4, 8, 8);
      ctx.fillStyle = light; ctx.fillRect(hx - 3, hy - 3, 6, 6);
    }
    ctx.restore();
  }

  private point(event: PointerEvent) {
    const box = editorBitmapBox(this.canvas!);
    if (!box.width || !box.height) return undefined;
    return { x: (event.clientX - box.x) / box.width, y: (event.clientY - box.y) / box.height, box };
  }
  private readonly down = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || this.drag) return;
    const point = this.point(event);
    if (!point) return;
    const { rect } = this.options!;
    let handle: Handle | undefined;
    let closest = 12 ** 2;
    for (const candidate of handles) {
      const x = rect.x + rect.width * (candidate.x + 1) / 2;
      const y = rect.y + rect.height * (candidate.y + 1) / 2;
      const distance = ((point.x - x) * point.box.width) ** 2 + ((point.y - y) * point.box.height) ** 2;
      if (distance <= closest) { closest = distance; handle = candidate; }
    }
    if (!handle && point.x >= rect.x && point.x <= rect.x + rect.width &&
        point.y >= rect.y && point.y <= rect.y + rect.height) handle = move;
    if (!handle) return;
    event.preventDefault();
    this.canvas!.focus({ preventScroll: true });
    this.drag = { id: event.pointerId, x: point.x, y: point.y, rect, handle };
    capturePointer(this.canvas!, event.pointerId);
  };
  private readonly pointerMove = (event: PointerEvent) => {
    const drag = this.drag;
    if (!drag || event.pointerId !== drag.id) return;
    const point = this.point(event);
    if (point) this.change(drag.rect, drag.handle, point.x - drag.x, point.y - drag.y);
  };
  private readonly up = (event: PointerEvent) => {
    if (event.pointerId !== this.drag?.id) return;
    this.pointerMove(event);
    this.endDrag();
  };
  private readonly cancel = (event: PointerEvent) => { if (event.pointerId === this.drag?.id) this.endDrag(); };
  private endDrag(): void {
    const drag = this.drag;
    this.drag = undefined;
    if (drag && this.canvas) releasePointer(this.canvas, drag.id);
    if (drag?.surface) {
      releaseEditorCanvas(drag.surface);
      this.options?.onDragEnd?.();
    }
  }
  private change(rect: EditorCropRect, handle: Handle, dx: number, dy: number): void {
    const options = this.options!;
    const next = changeCrop(rect, handle, dx, dy, options);
    const previous = options.rect;
    if (next.x === previous.x && next.y === previous.y && next.width === previous.width && next.height === previous.height) return;
    this.options = { ...options, rect: next };
    options.onChange(next);
  }
  private readonly key = (event: KeyboardEvent) => {
    if (event.altKey || event.ctrlKey || event.metaKey || isHandledOrComposingKey(event)) return;
    // policy-allow(rtl-arrow-keys): crop geometry is in physical 2-D image coordinates; the image never mirrors under RTL.
    const dx = event.key === 'ArrowLeft' ? -.01 : event.key === 'ArrowRight' ? .01 : 0;
    const dy = event.key === 'ArrowUp' ? -.01 : event.key === 'ArrowDown' ? .01 : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    event.stopPropagation();
    const handle: Handle = event.shiftKey ? { x: dx ? 1 : 0, y: dy ? 1 : 0 } : move;
    this.change(this.options!.rect, handle, dx, dy);
  };
}
