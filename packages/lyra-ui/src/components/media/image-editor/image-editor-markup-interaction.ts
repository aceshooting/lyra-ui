import { clamp } from '../../../internal/numbers.js';
import { resolveCanvasColor } from '../../../internal/canvas-color.js';
import { capturePointer, releasePointer, togglePointerGesture } from '../../../internal/pointer-capture.js';
import { leaseInlineStyleProperty, type InlineStylePropertyLease } from '../../../internal/style-property-lease.js';
import { leaseTabIndex } from '../../../internal/tab-index-lease.js';
import { historyShortcut } from '../../../internal/history-shortcut.js';
import { isHandledOrComposingKey, isRepeatedActivationKey } from '../../../internal/key-guards.js';
import { editorBitmapBox } from './image-editor-bitmap-box.js';
import { getEditorContext } from './image-editor-pixels.js';
import { editorMarkupLineWidth, maxPenPoints, type LyraImageEditorAnnotation, type LyraImageEditorTool } from './image-editor-markup.js';

export interface EditorMarkupOptions {
  readonly tool: LyraImageEditorTool;
  readonly description: string;
  /** Maps source-image pixels to canvas pixels for the bitmap currently on the canvas. */
  readonly matrix: DOMMatrix;
  readonly sourceWidth: number;
  readonly sourceHeight: number;
  readonly canStart?: () => boolean;
  readonly onDraft: (draft: LyraImageEditorAnnotation | undefined) => void;
  readonly onCommit: (annotation: LyraImageEditorAnnotation) => void;
  readonly onHistory: (action: 'undo' | 'redo') => void;
  readonly onRepaint: () => void;
}

/** Ctrl/Cmd+Z undoes; Ctrl/Cmd+Shift+Z and Ctrl+Y redo. */
export const editorHistoryShortcut = historyShortcut;

type Point = readonly [number, number];

/** Draws markup on the plain preview with a pointer or the keyboard. Owns the canvas listeners,
 * focusability and description only while connected, and restores them on disconnect. */
export class EditorMarkupInteraction {
  private canvas?: HTMLCanvasElement;
  private options?: EditorMarkupOptions;
  private pointer?: { id: number; draft: LyraImageEditorAnnotation };
  private keyboardStart?: Point;
  /** The keyboard marker as fractions of the displayed bitmap. */
  private marker = { x: 0.5, y: 0.5 };
  private readonly tabIndexLease = leaseTabIndex();
  private touchActionLease?: InlineStylePropertyLease;
  private cursorLease?: InlineStylePropertyLease;
  private overlayColors?: { light: string; dark: string };
  private previousDescription: string | null = null;
  private appliedDescription = '';

  get drawing(): boolean { return !!this.pointer || !!this.keyboardStart; }

  /** Clears cached keyboard-marker stroke colours so the next overlay draw re-reads tokens. */
  invalidateOverlayColors(): void {
    this.overlayColors = undefined;
  }

  connect(canvas: HTMLCanvasElement, options: EditorMarkupOptions): void {
    if (this.canvas !== canvas) {
      this.disconnect();
      this.canvas = canvas;
      this.previousDescription = canvas.getAttribute('aria-description');
      if (canvas.tabIndex < 0) this.tabIndexLease.set(canvas, 0);
      this.touchActionLease = leaseInlineStyleProperty(canvas, 'touch-action', 'none');
      this.cursorLease = leaseInlineStyleProperty(canvas, 'cursor', 'crosshair');
      canvas.addEventListener('pointerdown', this.down);
      togglePointerGesture(canvas, true, this.move, this.up, this.cancel);
      canvas.addEventListener('keydown', this.key);
      canvas.addEventListener('focus', this.repaint);
      canvas.addEventListener('blur', this.onBlur);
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
    this.overlayColors = undefined;
    if (pointer) releasePointer(canvas, pointer.id);
    canvas.removeEventListener('pointerdown', this.down);
    togglePointerGesture(canvas, false, this.move, this.up, this.cancel);
    canvas.removeEventListener('keydown', this.key);
    canvas.removeEventListener('focus', this.repaint);
    canvas.removeEventListener('blur', this.onBlur);
    this.tabIndexLease.release();
    if (canvas.getAttribute('aria-description') === this.appliedDescription) {
      if (this.previousDescription === null) canvas.removeAttribute('aria-description');
      else canvas.setAttribute('aria-description', this.previousDescription);
    }
    this.touchActionLease?.release();
    this.touchActionLease = undefined;
    this.cursorLease?.release();
    this.cursorLease = undefined;
    this.canvas = undefined;
  }

  /** Paints the keyboard marker over a freshly drawn preview while keyboard focus is on the canvas. */
  drawOverlay(): void {
    const canvas = this.canvas;
    if (!canvas || !this.options || !(this.keyboardStart || canvas.matches(':focus-visible'))) {
      this.overlayColors = undefined;
      return;
    }
    const context = getEditorContext(canvas);
    if (!context) return;
    const x = this.marker.x * canvas.width, y = this.marker.y * canvas.height;
    const size = Math.max(6, Math.min(canvas.width, canvas.height) / 40);
    const { light, dark } = this.overlayColors ?? (this.overlayColors = {
      light: resolveCanvasColor(canvas, 'var(--lr-color-on-strong-overlay)', 'white'),
      dark: resolveCanvasColor(canvas, 'var(--lr-color-overlay-strong)', 'black'),
    });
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

  private readonly onBlur = () => {
    if (!this.keyboardStart) this.overlayColors = undefined;
    this.options?.onRepaint();
  };

  discard(options = this.options): void {
    const pointer = this.pointer;
    this.pointer = undefined;
    this.keyboardStart = undefined;
    if (pointer && this.canvas) releasePointer(this.canvas, pointer.id);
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
    if (this.options.canStart?.() === false) return;
    this.keyboardStart = undefined;
    this.canvas!.focus({ preventScroll: true });
    const draft = this.options.tool === 'pen' ? Object.freeze({ tool: 'pen' as const, points: Object.freeze([start]) }) : this.shape(start, start);
    this.pointer = { id: event.pointerId, draft };
    capturePointer(this.canvas!, event.pointerId);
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
    if (this.canvas) releasePointer(this.canvas, pointer.id);
    const options = this.options;
    if (!options) return;
    options.onDraft(undefined);
    if (this.valid(draft)) options.onCommit(draft);
  };

  /** pointercancel and a lost capture abandon the stroke without committing it. */
  private readonly cancel = (event: PointerEvent) => {
    if (event.pointerId === this.pointer?.id) this.discard();
  };

  /** Commits the shape a first Enter started, as the second Enter does. */
  finishKeyboardShape(): void {
    const options = this.options;
    if (!options || !this.keyboardStart) return;
    const draft = this.shape(this.keyboardStart, this.markerSource());
    this.keyboardStart = undefined;
    options.onDraft(undefined);
    if (this.valid(draft)) options.onCommit(draft);
  }

  private readonly key = (event: KeyboardEvent) => {
    const options = this.options;
    if (!options || isHandledOrComposingKey(event)) return;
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
      // A held key starts or finishes one shape per press, never a run of dots or toggles.
      if (this.pointer || isRepeatedActivationKey(event)) return;
      if (!this.keyboardStart) {
        if (options.canStart?.() === false) return;
        const point = this.markerSource();
        this.keyboardStart = point;
        options.onDraft(this.shape(point, point));
        return;
      }
      this.finishKeyboardShape();
      return;
    }
    const step = event.shiftKey ? 0.1 : 0.01;
    // policy-allow(rtl-arrow-keys): the image bitmap is never mirrored, so arrows move the marker in physical 2-D coordinates.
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
