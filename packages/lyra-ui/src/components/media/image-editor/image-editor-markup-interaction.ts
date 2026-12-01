import { clamp } from '../../../internal/numbers.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';
import { getEditorContext } from './image-editor-pixels.js';
import { editorMarkupLineWidth, type LyraImageEditorAnnotation, type LyraImageEditorTool } from './image-editor-markup.js';

export interface EditorMarkupOptions {
  readonly tool: LyraImageEditorTool;
  readonly description: string;
  /** Maps source-image pixels to canvas pixels for the bitmap currently on the canvas. */
  readonly matrix: DOMMatrix;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly onDraft: (draft: LyraImageEditorAnnotation | undefined) => void;
  readonly onCommit: (annotation: LyraImageEditorAnnotation) => void;
  readonly onHistory: (action: 'undo' | 'redo') => void;
  readonly onRepaint: () => void;
}

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl+Y redo. */
export function editorHistoryShortcut(event: KeyboardEvent): 'undo' | 'redo' | undefined {
  if (event.defaultPrevented || event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey)) return undefined;
  const key = event.key.toLowerCase();
  if (key === 'z') return event.shiftKey ? 'redo' : 'undo';
  return key === 'y' && !event.shiftKey ? 'redo' : undefined;
}

type Point = readonly [number, number];
const maxPenPoints = 4096;

/** Draws markup on the plain preview with a pointer or the keyboard. Owns the canvas listeners,
 * focusability and description only while connected, and restores them on disconnect. */
export class EditorMarkupInteraction {
  private canvas?: HTMLCanvasElement;
  private options?: EditorMarkupOptions;
  private pointer?: { id: number; draft: LyraImageEditorAnnotation };
  private keyboardStart?: Point;
  /** The keyboard marker as fractions of the displayed bitmap. */
  private marker = { x: 0.5, y: 0.5 };
  private previousTab: string | null = null;
  private previousDescription: string | null = null;
  private appliedDescription = '';
  private previousTouch = '';
  private previousTouchPriority = '';
  private previousCursor = '';
  private previousCursorPriority = '';

  get drawing(): boolean { return !!this.pointer || !!this.keyboardStart; }

  connect(canvas: HTMLCanvasElement, options: EditorMarkupOptions): void {
    if (this.canvas !== canvas) {
      this.disconnect();
      this.canvas = canvas;
      this.previousTab = canvas.getAttribute('tabindex');
      this.previousDescription = canvas.getAttribute('aria-description');
      this.previousTouch = canvas.style.getPropertyValue('touch-action');
      this.previousTouchPriority = canvas.style.getPropertyPriority('touch-action');
      this.previousCursor = canvas.style.getPropertyValue('cursor');
      this.previousCursorPriority = canvas.style.getPropertyPriority('cursor');
      if (canvas.tabIndex < 0) canvas.tabIndex = 0;
      canvas.style.setProperty('touch-action', 'none');
      canvas.style.setProperty('cursor', 'crosshair');
      canvas.addEventListener('pointerdown', this.down);
      canvas.addEventListener('pointermove', this.move);
      canvas.addEventListener('pointerup', this.up);
      canvas.addEventListener('pointercancel', this.cancel);
      canvas.addEventListener('lostpointercapture', this.cancel);
      canvas.addEventListener('keydown', this.key);
      canvas.addEventListener('focus', this.repaint);
      canvas.addEventListener('blur', this.repaint);
    } else if (this.options && this.options.tool !== options.tool) {
      this.discard(options);
    }
    this.options = options;
    this.appliedDescription = [this.previousDescription, options.description].filter(Boolean).join(' ');
    if (canvas.getAttribute('aria-description') !== this.appliedDescription) canvas.setAttribute('aria-description', this.appliedDescription);
  }

  disconnect(): void {
    const canvas = this.canvas;
    if (!canvas) return;
    const pointer = this.pointer;
    this.pointer = undefined;
    this.keyboardStart = undefined;
    this.options = undefined;
    if (pointer && canvas.hasPointerCapture(pointer.id)) canvas.releasePointerCapture(pointer.id);
    canvas.removeEventListener('pointerdown', this.down);
    canvas.removeEventListener('pointermove', this.move);
    canvas.removeEventListener('pointerup', this.up);
    canvas.removeEventListener('pointercancel', this.cancel);
    canvas.removeEventListener('lostpointercapture', this.cancel);
    canvas.removeEventListener('keydown', this.key);
    canvas.removeEventListener('focus', this.repaint);
    canvas.removeEventListener('blur', this.repaint);
    if (canvas.getAttribute('tabindex') === '0') {
      if (this.previousTab === null) canvas.removeAttribute('tabindex');
      else canvas.setAttribute('tabindex', this.previousTab);
    }
    if (canvas.getAttribute('aria-description') === this.appliedDescription) {
      if (this.previousDescription === null) canvas.removeAttribute('aria-description');
      else canvas.setAttribute('aria-description', this.previousDescription);
    }
    const restore = (name: string, value: string, priority: string, applied: string) => {
      if (canvas.style.getPropertyValue(name) !== applied) return;
      if (value) canvas.style.setProperty(name, value, priority);
      else canvas.style.removeProperty(name);
    };
    restore('touch-action', this.previousTouch, this.previousTouchPriority, 'none');
    restore('cursor', this.previousCursor, this.previousCursorPriority, 'crosshair');
    this.canvas = undefined;
  }

  /** Paints the keyboard marker over a freshly drawn preview while keyboard focus is on the canvas. */
  drawOverlay(): void {
    const canvas = this.canvas;
    if (!canvas || !this.options || !(this.keyboardStart || canvas.matches(':focus-visible'))) return;
    const context = getEditorContext(canvas);
    if (!context) return;
    const x = this.marker.x * canvas.width, y = this.marker.y * canvas.height;
    const size = Math.max(6, Math.min(canvas.width, canvas.height) / 40);
    const light = resolveCanvasColor(canvas, 'var(--lr-color-on-strong-overlay)', 'white');
    const dark = resolveCanvasColor(canvas, 'var(--lr-color-overlay-strong)', 'black');
    context.save();
    context.resetTransform();
    context.beginPath();
    context.moveTo(x - size, y); context.lineTo(x + size, y);
    context.moveTo(x, y - size); context.lineTo(x, y + size);
    context.strokeStyle = dark; context.lineWidth = 3; context.stroke();
    context.strokeStyle = light; context.lineWidth = 1; context.stroke();
    context.restore();
  }

  private readonly repaint = () => { this.options?.onRepaint(); };

  private discard(options = this.options): void {
    const pointer = this.pointer;
    this.pointer = undefined;
    this.keyboardStart = undefined;
    if (pointer && this.canvas?.hasPointerCapture(pointer.id)) this.canvas.releasePointerCapture(pointer.id);
    options?.onDraft(undefined);
  }

  private source(canvasX: number, canvasY: number): Point {
    const { matrix, sourceWidth, sourceHeight } = this.options!;
    const point = matrix.inverse().transformPoint({ x: canvasX, y: canvasY });
    return [clamp(point.x, 0, sourceWidth), clamp(point.y, 0, sourceHeight)];
  }

  private pointerSource(event: PointerEvent): Point | undefined {
    const canvas = this.canvas!;
    const box = editorBitmapBox(canvas);
    if (!box.width || !box.height) return undefined;
    return this.source((event.clientX - box.x) * canvas.width / box.width, (event.clientY - box.y) * canvas.height / box.height);
  }

  private markerSource(): Point {
    const canvas = this.canvas!;
    return this.source(this.marker.x * canvas.width, this.marker.y * canvas.height);
  }

  private shape(start: Point, end: Point): LyraImageEditorAnnotation {
    return Object.freeze({ tool: this.options!.tool, points: Object.freeze([start, end]) });
  }

  private valid(draft: LyraImageEditorAnnotation): boolean {
    if (draft.tool === 'pen') return draft.points.length > 0;
    const [[x0, y0], [x1, y1]] = [draft.points[0]!, draft.points[draft.points.length - 1]!];
    return Math.hypot(x1 - x0, y1 - y0) >= 1;
  }

  private readonly down = (event: PointerEvent) => {
    if (event.button !== 0 || !event.isPrimary || this.pointer || !this.options) return;
    const start = this.pointerSource(event);
    if (!start) return;
    event.preventDefault();
    this.keyboardStart = undefined;
    this.canvas!.focus({ preventScroll: true });
    const draft = this.options.tool === 'pen' ? Object.freeze({ tool: 'pen' as const, points: Object.freeze([start]) }) : this.shape(start, start);
    this.pointer = { id: event.pointerId, draft };
    try { this.canvas!.setPointerCapture(event.pointerId); } catch { /* Native pointer capture may already have ended. */ }
    this.options.onDraft(draft);
  };

  private readonly move = (event: PointerEvent) => {
    const pointer = this.pointer;
    if (!pointer || event.pointerId !== pointer.id || !this.options) return;
    const next = this.pointerSource(event);
    if (!next) return;
    const points = pointer.draft.points;
    if (pointer.draft.tool === 'pen') {
      const [lastX, lastY] = points[points.length - 1]!;
      const spacing = editorMarkupLineWidth(this.options.sourceWidth, this.options.sourceHeight) / 2;
      if (points.length >= maxPenPoints || Math.hypot(next[0] - lastX, next[1] - lastY) < spacing) return;
      pointer.draft = Object.freeze({ tool: 'pen', points: Object.freeze([...points, next]) });
    } else {
      pointer.draft = this.shape(points[0]!, next);
    }
    this.options.onDraft(pointer.draft);
  };

  private readonly up = (event: PointerEvent) => {
    const pointer = this.pointer;
    if (!pointer || event.pointerId !== pointer.id) return;
    this.move(event);
    const draft = this.pointer?.draft ?? pointer.draft;
    this.pointer = undefined;
    if (this.canvas?.hasPointerCapture(pointer.id)) this.canvas.releasePointerCapture(pointer.id);
    const options = this.options;
    if (!options) return;
    options.onDraft(undefined);
    if (this.valid(draft)) options.onCommit(draft);
  };

  /** pointercancel and a lost capture abandon the stroke without committing it. */
  private readonly cancel = (event: PointerEvent) => {
    if (event.pointerId === this.pointer?.id) this.discard();
  };

  private readonly key = (event: KeyboardEvent) => {
    const options = this.options;
    if (!options || event.defaultPrevented || event.isComposing) return;
    const history = editorHistoryShortcut(event);
    if (history) {
      event.preventDefault();
      if (!this.drawing) options.onHistory(history);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === 'Escape') {
      if (!this.drawing) return;
      event.preventDefault();
      event.stopPropagation();
      this.discard();
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (this.pointer) return;
      const point = this.markerSource();
      if (!this.keyboardStart) {
        this.keyboardStart = point;
        options.onDraft(this.shape(point, point));
        return;
      }
      const draft = this.shape(this.keyboardStart, point);
      this.keyboardStart = undefined;
      options.onDraft(undefined);
      if (this.valid(draft)) options.onCommit(draft);
      return;
    }
    // The bitmap is never mirrored, so arrows move the marker in physical directions.
    const step = event.shiftKey ? 0.1 : 0.01;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return;
    event.preventDefault();
    event.stopPropagation();
    this.marker = { x: clamp(this.marker.x + dx, 0, 1), y: clamp(this.marker.y + dy, 0, 1) };
    if (this.keyboardStart && !this.pointer) options.onDraft(this.shape(this.keyboardStart, this.markerSource()));
    else options.onRepaint();
  };
}
