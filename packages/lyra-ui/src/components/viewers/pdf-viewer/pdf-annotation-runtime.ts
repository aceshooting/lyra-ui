/**
 * Annotation and AcroForm runtime for `lr-pdf-viewer`, loaded with a dynamic `import()` only when
 * the viewer has `annotate`, `forms` or annotations to paint. Everything here renders into page rows
 * of the composed `lr-virtual-list`, so it is styled through `::part()` from the viewer and carries
 * its geometry as CSSOM inline styles.
 */
import { html, nothing, svg, type SVGTemplateResult, type TemplateResult } from 'lit';
import { live } from 'lit/directives/live.js';
import { repeat } from 'lit/directives/repeat.js';
import { liveBooleanProperty } from '../../../internal/native-boolean-property.js';
import { styleMap } from '../../../internal/style-map.js';
import { clamp } from '../../../internal/numbers.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { readOwnArrayLength, readOwnDataValue } from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { capturePointer, releasePointer, togglePointerGesture } from '../../../internal/pointer-capture.js';
import {
  PDF_ANNOTATION_LIMITS,
  pdfAnnotationBounds,
  pdfRectToViewportBox,
  pdfToViewportPoint,
  snapshotPdfRect,
  viewportBoxToPdfRect,
  viewportToPdfPoint,
  type LyraPdfAnnotation,
  type LyraPdfAnnotationTool,
  type LyraPdfFormValue,
  type LyraPdfFormValues,
  type LyraPdfPoint,
  type LyraPdfRect,
  type PdfPageGeometry,
} from './pdf-annotation-model.js';

/** CSS for a layer box that sits exactly over the page canvas (the canvas is centred in its row). */
function layerBox(geometry: PdfPageGeometry): Readonly<Record<string, string>> {
  return { width: `${geometry.width}px`, height: `${geometry.height}px` };
}

/** Page content never mirrors, so boxes inside a layer use physical offsets. */
function boxStyle(box: { x: number; y: number; width: number; height: number }): Readonly<Record<string, string>> {
  return { left: `${box.x}px`, top: `${box.y}px`, width: `${box.width}px`, height: `${box.height}px` };
}

function pathData(points: readonly LyraPdfPoint[]): string {
  if (!points.length) return '';
  const [first, ...rest] = points;
  const head = `M${first![0].toFixed(2)} ${first![1].toFixed(2)}`;
  if (!rest.length) return `${head}l0.01 0`;
  return `${head}${rest.map((point) => `L${point[0].toFixed(2)} ${point[1].toFixed(2)}`).join('')}`;
}

function signaturePath(geometry: PdfPageGeometry, rect: LyraPdfRect, strokes: readonly (readonly LyraPdfPoint[])[]): string {
  const [left, bottom, right, top] = rect;
  return strokes.map((stroke) => pathData(stroke.map(([x, y]) =>
    pdfToViewportPoint(geometry.transform, [left + x * (right - left), top - y * (top - bottom)])))).join('');
}

/** Minimum on-screen size, in CSS pixels, of a keyboard focus target around a point annotation. */
const POINT_TARGET_SIZE = 24;
/** The pin radius a note paints with, in CSS pixels. */
const NOTE_RADIUS = 8;

/** Viewport box an annotation's focus target covers. */
export function annotationTargetBox(geometry: PdfPageGeometry, annotation: LyraPdfAnnotation): { x: number; y: number; width: number; height: number } {
  const box = pdfRectToViewportBox(geometry.transform, pdfAnnotationBounds(annotation));
  if (box.width >= POINT_TARGET_SIZE && box.height >= POINT_TARGET_SIZE) return box;
  const width = Math.max(box.width, POINT_TARGET_SIZE), height = Math.max(box.height, POINT_TARGET_SIZE);
  return { x: box.x + box.width / 2 - width / 2, y: box.y + box.height / 2 - height / 2, width, height };
}

/** Topmost annotation whose painted area contains the viewport point, or `undefined`. */
export function hitTestAnnotations(geometry: PdfPageGeometry, annotations: readonly LyraPdfAnnotation[], point: LyraPdfPoint): LyraPdfAnnotation | undefined {
  const inside = (box: { x: number; y: number; width: number; height: number }, slop = 0): boolean =>
    point[0] >= box.x - slop && point[0] <= box.x + box.width + slop && point[1] >= box.y - slop && point[1] <= box.y + box.height + slop;
  for (let index = annotations.length - 1; index >= 0; index--) {
    const annotation = annotations[index]!;
    if (annotation.kind === 'highlight') {
      if (annotation.rects?.some((rect) => inside(pdfRectToViewportBox(geometry.transform, rect)))) return annotation;
      continue;
    }
    if (annotation.kind === 'note') {
      if (inside(annotationTargetBox(geometry, annotation))) return annotation;
      continue;
    }
    if (inside(pdfRectToViewportBox(geometry.transform, pdfAnnotationBounds(annotation)), 4)) return annotation;
  }
  return undefined;
}

/** `annotation` is a snapshot: a highlight carries rects, ink and a signature carry strokes. */
function paintAnnotation(geometry: PdfPageGeometry, annotation: LyraPdfAnnotation, active: boolean): SVGTemplateResult {
  const { transform } = geometry;
  const activePart = active ? ' annotation-active' : '';
  switch (annotation.kind) {
    case 'highlight':
      return svg`${annotation.rects!.map((rect) => {
        const box = pdfRectToViewportBox(transform, rect);
        return svg`<rect part=${`annotation-highlight${activePart}`} x=${box.x} y=${box.y} width=${box.width} height=${box.height}></rect>`;
      })}`;
    case 'rect': {
      const box = pdfRectToViewportBox(transform, annotation.rect!);
      return svg`<rect part=${`annotation-rect${activePart}`} x=${box.x} y=${box.y} width=${box.width} height=${box.height}></rect>`;
    }
    case 'ink':
      return svg`<path part=${`annotation-ink${activePart}`} d=${annotation.strokes!.map((stroke) => pathData(stroke.map((point) => pdfToViewportPoint(transform, point)))).join('')}></path>`;
    case 'note': {
      const [x, y] = pdfToViewportPoint(transform, annotation.point!);
      return svg`<circle part=${`annotation-note${activePart}`} cx=${x} cy=${y} r=${NOTE_RADIUS}></circle>`;
    }
    case 'signature': {
      return svg`<path part=${`annotation-signature${activePart}`} d=${signaturePath(geometry, annotation.rect!, annotation.strokes!)}></path>`;
    }
  }
}

export interface PdfAnnotationLayerContext {
  readonly page: number;
  readonly geometry: PdfPageGeometry;
  /** This page's annotations with their 1-based ordinal across the whole document. */
  readonly annotations: readonly { readonly annotation: LyraPdfAnnotation; readonly ordinal: number }[];
  readonly activeId: string | null;
  /** Id of the page's single roving tab stop. */
  readonly tabStopId: string | null;
  readonly groupLabel: string;
  readonly targetLabel: (annotation: LyraPdfAnnotation, ordinal: number) => string;
  readonly onTargetClick: (annotation: LyraPdfAnnotation, event: MouseEvent) => void;
  readonly onTargetKeydown: (annotation: LyraPdfAnnotation, event: KeyboardEvent) => void;
  readonly onTargetFocus: (annotation: LyraPdfAnnotation) => void;
  /** Present while a drawing tool is active and annotating. */
  readonly surface?: {
    readonly label: string;
    readonly description: string;
    readonly onPointerDown: (event: PointerEvent) => void;
    readonly onKeydown: (event: KeyboardEvent) => void;
    readonly onFocus: (event: FocusEvent) => void;
    readonly onBlur: (event: FocusEvent) => void;
  } | undefined;
}

/** Paint, keyboard targets and (while drawing) the capture surface for one page. */
export function renderAnnotationLayer(context: PdfAnnotationLayerContext): TemplateResult {
  const { geometry } = context;
  const box = layerBox(geometry);
  const paint = context.annotations.length ? html`<svg part="annotation-layer" aria-hidden="true" style=${styleMap(box)}
    viewBox=${`0 0 ${geometry.width} ${geometry.height}`}>${context.annotations.map(({ annotation }) =>
      paintAnnotation(geometry, annotation, annotation.id === context.activeId))}</svg>` : nothing;
  const targets = context.annotations.length ? html`<div part="annotation-targets" role="group" aria-label=${context.groupLabel} style=${styleMap(box)}>${repeat(
    context.annotations,
    (entry) => entry.annotation.id,
    ({ annotation, ordinal }) => {
      const target = annotationTargetBox(geometry, annotation);
      const active = annotation.id === context.activeId;
      // hit-area-exempt: coordinate-pinned annotation focus target sized to the annotation's
      // viewport box (24px minimum for point notes); pointer selection is hit-tested on the page surface.
      return html`<button type="button" part=${active ? 'annotation annotation-active' : 'annotation'}
        data-annotation-id=${annotation.id}
        tabindex=${annotation.id === context.tabStopId ? 0 : -1}
        aria-pressed=${active ? 'true' : 'false'}
        aria-label=${context.targetLabel(annotation, ordinal)}
        aria-description=${annotation.text ? annotation.text : nothing}
        style=${styleMap(boxStyle(target))}
        @click=${(event: MouseEvent) => context.onTargetClick(annotation, event)}
        @keydown=${(event: KeyboardEvent) => context.onTargetKeydown(annotation, event)}
        @focus=${() => context.onTargetFocus(annotation)}></button>`;
    },
  )}</div>` : nothing;
  const surface = context.surface;
  // hit-area-exempt: page-sized drawing capture surface sized to the rendered PDF page via styleMap(layerBox(geometry)), not an icon-sized control.
  // icon-centring-exempt: the child SVG is the full-page coordinate-mapped annotation draft layer, not a centred glyph.
  return html`${paint}${targets}${surface ? html`<div part="annotation-surface" tabindex="0" role="group"
    data-page=${context.page}
    aria-label=${surface.label} aria-description=${surface.description} style=${styleMap(box)}
    @pointerdown=${surface.onPointerDown} @keydown=${surface.onKeydown} @focus=${surface.onFocus} @blur=${surface.onBlur}
    @mousedown=${preventNativeGesture} @dragstart=${preventNativeGesture}
  ><svg part="annotation-draft-layer" aria-hidden="true" viewBox=${`0 0 ${geometry.width} ${geometry.height}`}
    ><path part="annotation-draft" d=""></path><g part="annotation-marker" visibility="hidden"><path d="M-8 0H8M0 -8V8"></path></g></svg></div>` : nothing}`;
}

/** Keeps the engine from starting a text selection or native drag, either of which cancels the pointer. */
function preventNativeGesture(event: Event): void {
  if (event.cancelable) event.preventDefault();
}

// -- drawing -------------------------------------------------------------------------------------

export interface PdfDrawingHost {
  tool(): LyraPdfAnnotationTool;
  geometry(page: number): PdfPageGeometry | undefined;
  commitInk(page: number, stroke: readonly LyraPdfPoint[]): void;
  commitRect(page: number, rect: LyraPdfRect): void;
  placeNote(page: number, point: LyraPdfPoint): void;
  placeSignature(page: number, point: LyraPdfPoint): void;
}

/** Smallest accepted rectangle side and ink spacing, in CSS pixels. */
const MIN_RECT_SIDE = 4;
const INK_SPACING = 1.5;
/** A press that moves less than this many CSS pixels places a note or signature. */
const CLICK_SLOP = 6;

interface Gesture {
  readonly page: number;
  readonly surface: HTMLElement;
  readonly tool: LyraPdfAnnotationTool;
  readonly pointerId: number | null;
  /** Set on every pointer gesture (a non-null `pointerId`); keyboard gestures have none. */
  readonly listenerTarget?: EventTarget;
  /** In PDF user space, which a zoom or refit during the stroke leaves alone. */
  readonly points: LyraPdfPoint[];
}

/**
 * Pointer and keyboard drawing on a page's annotation surface. Drafts paint imperatively into the
 * surface's draft path so a gesture never re-renders the page list; only a finished gesture reaches
 * the host, which turns it into a cancelable create request.
 */
export class PdfDrawingController {
  private gesture?: Gesture;
  /** Keyboard marker as fractions of the page box, shared by every page's surface. */
  private marker = { x: 0.5, y: 0.5 };

  constructor(private readonly host: PdfDrawingHost) {}

  get drawing(): boolean { return this.gesture !== undefined; }

  /** Abandons any gesture without committing it (tool change, document swap, disconnect). */
  reset(): void {
    const gesture = this.gesture;
    this.gesture = undefined;
    if (!gesture) return;
    if (gesture.pointerId !== null) {
      togglePointerGesture(gesture.listenerTarget!, false, this.move, this.up, this.cancel);
      releasePointer(gesture.surface, gesture.pointerId);
    }
    this.paintDraft(gesture.surface, []);
  }

  /** Abandons a keyboard gesture drafted on `surface` once that surface loses focus: its keys can
   *  no longer reach it, and an orphaned draft would block pointer drawing and history. */
  cancelKeyboard(surface: HTMLElement): void {
    if (this.gesture?.pointerId === null && this.gesture.surface === surface) this.reset();
  }

  /** Abandons any gesture on `page`, whose surface is unmounting. */
  cancelForPage(page: number): void {
    if (this.gesture?.page === page) this.reset();
  }

  private viewportPoint(surface: HTMLElement, geometry: PdfPageGeometry, event: PointerEvent): LyraPdfPoint | undefined {
    const box = surface.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return undefined;
    return [
      clamp((event.clientX - box.left) * geometry.width / box.width, 0, geometry.width),
      clamp((event.clientY - box.top) * geometry.height / box.height, 0, geometry.height),
    ];
  }

  readonly down = (event: PointerEvent): void => {
    const surface = event.currentTarget as HTMLElement;
    const page = Number(surface.dataset['page']);
    const tool = this.host.tool();
    if (event.button !== 0 || !event.isPrimary || this.gesture || tool === 'select' || tool === 'highlight') return;
    const geometry = this.host.geometry(page);
    const start = geometry && this.viewportPoint(surface, geometry, event);
    if (!start) return;
    event.preventDefault();
    surface.focus({ preventScroll: true });
    const listenerTarget = capturePointer(surface, event.pointerId) ? surface : surface.ownerDocument;
    this.gesture = { page, surface, tool, listenerTarget, pointerId: event.pointerId, points: [viewportToPdfPoint(geometry.transform, start)] };
    togglePointerGesture(listenerTarget, true, this.move, this.up, this.cancel);
    this.repaint(page);
  };

  private readonly move = (event: PointerEvent): void => {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    // Without capture a mouse released outside the window (or over a frame) never reports its
    // pointerup here; the next move with the primary button up ends the stroke where it was.
    if (gesture.listenerTarget !== gesture.surface && event.pointerType === 'mouse' && (event.buttons & 1) === 0) {
      this.end(gesture);
      return;
    }
    this.track(gesture, event);
  };

  private track(gesture: Gesture, event: PointerEvent): void {
    const geometry = this.host.geometry(gesture.page);
    const next = geometry && this.viewportPoint(gesture.surface, geometry, event);
    if (!next) return;
    if (gesture.tool === 'ink') {
      const last = pdfToViewportPoint(geometry.transform, gesture.points[gesture.points.length - 1]!);
      if (gesture.points.length >= PDF_ANNOTATION_LIMITS.points || Math.hypot(next[0] - last[0], next[1] - last[1]) < INK_SPACING) return;
    } else {
      gesture.points.length = 1;
    }
    gesture.points.push(viewportToPdfPoint(geometry.transform, next));
    this.repaint(gesture.page);
  }

  private readonly up = (event: PointerEvent): void => {
    const gesture = this.gesture;
    if (!gesture || event.pointerId !== gesture.pointerId) return;
    this.track(gesture, event);
    this.end(gesture);
  };

  private end(gesture: Gesture): void {
    this.gesture = undefined;
    togglePointerGesture(gesture.listenerTarget!, false, this.move, this.up, this.cancel);
    releasePointer(gesture.surface, gesture.pointerId!);
    this.paintDraft(gesture.surface, []);
    this.finish(gesture);
  }

  /** pointercancel and a lost capture abandon the gesture without committing it. */
  private readonly cancel = (event: PointerEvent): void => {
    if (this.gesture && event.pointerId === this.gesture.pointerId) this.reset();
  };

  private finish(gesture: Gesture): void {
    const geometry = this.host.geometry(gesture.page);
    if (!geometry || this.host.tool() !== gesture.tool) return;
    const { transform } = geometry;
    const start = gesture.points[0]!;
    const first = pdfToViewportPoint(transform, start);
    const last = pdfToViewportPoint(transform, gesture.points[gesture.points.length - 1]!);
    const moved = Math.hypot(last[0] - first[0], last[1] - first[1]);
    switch (gesture.tool) {
      case 'ink':
        this.host.commitInk(gesture.page, gesture.points.map(roundPoint));
        break;
      case 'rect':
        if (Math.abs(last[0] - first[0]) >= MIN_RECT_SIDE && Math.abs(last[1] - first[1]) >= MIN_RECT_SIDE) {
          this.host.commitRect(gesture.page, roundRect(viewportBoxToPdfRect(transform, first, last)));
        }
        break;
      case 'note':
        if (gesture.pointerId === null || moved <= CLICK_SLOP) this.host.placeNote(gesture.page, roundPoint(start));
        break;
      default: // 'signature', the one drawing tool left
        if (gesture.pointerId === null || moved <= CLICK_SLOP) this.host.placeSignature(gesture.page, roundPoint(start));
        break;
    }
  }

  /** Draws the draft on `page` at the page's present size. */
  repaint(page: number): void {
    const gesture = this.gesture;
    const geometry = this.host.geometry(page);
    if (gesture?.page !== page || !geometry || (gesture.tool !== 'ink' && gesture.tool !== 'rect')) return;
    const points = gesture.points.map((point) => pdfToViewportPoint(geometry.transform, point));
    if (gesture.tool === 'rect' && points.length > 1) {
      const [a, b] = [points[0]!, points[points.length - 1]!];
      points.splice(0, points.length, a, [b[0], a[1]], b, [a[0], b[1]], a);
    }
    this.paintDraft(gesture.surface, points);
  }

  private paintDraft(surface: HTMLElement, points: readonly LyraPdfPoint[]): void {
    surface.querySelector('[part~="annotation-draft"]')?.setAttribute('d', pathData(points));
  }

  /** Shows the keyboard marker while the surface has focus. */
  showMarker(surface: HTMLElement, visible: boolean): void {
    const page = Number(surface.dataset['page']);
    const geometry = this.host.geometry(page);
    const marker = surface.querySelector('[part~="annotation-marker"]');
    if (!marker || !geometry) return;
    marker.setAttribute('visibility', visible ? 'visible' : 'hidden');
    marker.setAttribute('transform', `translate(${(this.marker.x * geometry.width).toFixed(2)} ${(this.marker.y * geometry.height).toFixed(2)})`);
  }

  /** Keyboard drawing: arrows move the marker in physical directions (the page never mirrors),
   *  Shift moves farther, Enter starts and finishes, Escape abandons. Returns whether it handled the key. */
  readonly keydown = (event: KeyboardEvent): boolean => {
    const surface = event.currentTarget as HTMLElement;
    if (shouldIgnoreNavigationKey(event)) return false;
    const page = Number(surface.dataset['page']);
    const geometry = this.host.geometry(page);
    const tool = this.host.tool();
    if (!geometry || tool === 'select' || tool === 'highlight') return false;
    const markerPoint = (): LyraPdfPoint =>
      viewportToPdfPoint(geometry.transform, [this.marker.x * geometry.width, this.marker.y * geometry.height]);
    if (event.key === 'Escape') {
      if (!this.gesture) return false;
      event.preventDefault();
      this.reset();
      return true;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      if (event.repeat) return true;
      const gesture = this.gesture;
      if (gesture && gesture.pointerId !== null) return true;
      if (tool === 'note' || tool === 'signature') {
        this.finish({ page, surface, tool, pointerId: null, points: [markerPoint()] });
        return true;
      }
      if (!gesture) {
        this.gesture = { page, surface, tool, pointerId: null, points: [markerPoint()] };
        this.repaint(page);
        return true;
      }
      if (gesture.tool === 'rect') gesture.points.splice(1, gesture.points.length, markerPoint());
      this.gesture = undefined;
      this.paintDraft(surface, []);
      if (gesture.page === page) this.finish(gesture);
      return true;
    }
    const step = event.shiftKey ? 0.05 : 0.01;
    // policy-allow(rtl-arrow-keys): PDF page coordinates are physical and never mirror under RTL.
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    if (!dx && !dy) return false;
    event.preventDefault();
    this.marker = { x: clamp(this.marker.x + dx, 0, 1), y: clamp(this.marker.y + dy, 0, 1) };
    this.showMarker(surface, true);
    const gesture = this.gesture;
    if (gesture && gesture.pointerId === null && gesture.page === page) {
      if (gesture.tool === 'ink' && gesture.points.length < PDF_ANNOTATION_LIMITS.points) gesture.points.push(markerPoint());
      else if (gesture.tool === 'rect') gesture.points.splice(1, gesture.points.length, markerPoint());
      this.repaint(page);
    }
    return true;
  };
}

function roundCoordinate(value: number): number {
  return Math.round(value * 100) / 100;
}

function roundPoint(point: LyraPdfPoint): LyraPdfPoint {
  return Object.freeze([roundCoordinate(point[0]), roundCoordinate(point[1])] as const);
}

function roundRect(rect: LyraPdfRect): LyraPdfRect {
  return Object.freeze([roundCoordinate(rect[0]), roundCoordinate(rect[1]), roundCoordinate(rect[2]), roundCoordinate(rect[3])] as const);
}

type SelectionBox = { x: number; y: number; width: number; height: number };

/** Group selected text by page, translating client coordinates to the scaled PDF viewport. */
export function selectionBoxes(
  range: Range,
  containers: ReadonlyMap<number, HTMLElement>,
  geometries: ReadonlyMap<number, PdfPageGeometry>,
): Map<number, SelectionBox[]> {
  const boxesByPage = new Map<number, SelectionBox[]>();
  const containerBoxes = [...containers].map(([page, container]) => ({ page, box: container.getBoundingClientRect() }));
  for (const rect of Array.from(range.getClientRects())) {
    if (rect.width < 1 || rect.height < 1) continue;
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    const owner = containerBoxes.find(({ box }) => cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom);
    const geometry = owner && geometries.get(owner.page);
    if (!owner || !geometry || !(owner.box.width > 0 && owner.box.height > 0)) continue;
    const sx = geometry.width / owner.box.width, sy = geometry.height / owner.box.height;
    const boxes = boxesByPage.get(owner.page) ?? [];
    boxes.push({ x: (rect.left - owner.box.left) * sx, y: (rect.top - owner.box.top) * sy, width: rect.width * sx, height: rect.height * sy });
    boxesByPage.set(owner.page, boxes);
  }
  return boxesByPage;
}

/** User-space rects for viewport boxes, rounded to hundredths of a point. */
export function viewportBoxesToPdfRects(geometry: PdfPageGeometry, boxes: readonly SelectionBox[]): LyraPdfRect[] {
  return boxes.slice(0, PDF_ANNOTATION_LIMITS.rects).map((box) =>
    roundRect(viewportBoxToPdfRect(geometry.transform, [box.x, box.y], [box.x + box.width, box.y + box.height])));
}

/** Default signature size, in PDF points, when a signature is placed outside a form field. */
const SIGNATURE_WIDTH = 180;
const SIGNATURE_HEIGHT = 60;

/** A signature-sized user-space rect centred on `point`. */
export function signatureRectAt(point: LyraPdfPoint): LyraPdfRect {
  return roundRect([point[0] - SIGNATURE_WIDTH / 2, point[1] - SIGNATURE_HEIGHT / 2, point[0] + SIGNATURE_WIDTH / 2, point[1] + SIGNATURE_HEIGHT / 2]);
}

// -- AcroForm ------------------------------------------------------------------------------------

export type PdfFormFieldType = 'text' | 'checkbox' | 'radio' | 'choice' | 'signature';

/** One fillable widget read from pdf.js annotation data. Every string is untrusted PDF content. */
export interface PdfFormField {
  /** Stable per-page key generated from the widget's position in the page's annotation list. */
  readonly key: string;
  readonly type: PdfFormFieldType;
  readonly name: string;
  readonly label: string;
  readonly rect: LyraPdfRect;
  readonly readOnly: boolean;
  readonly required: boolean;
  readonly multiline: boolean;
  readonly password: boolean;
  readonly maxLength: number | undefined;
  /** The checkbox's or radio button's on value. */
  readonly onValue: string;
  readonly options: readonly { readonly value: string; readonly label: string }[];
  readonly multiple: boolean;
  readonly combo: boolean;
  /** The value the PDF itself carries for the field. */
  readonly defaultValue: LyraPdfFormValue;
}

export interface PdfFormFieldRead {
  readonly fields: readonly PdfFormField[];
  /** Widgets beyond the per-page limit. */
  readonly omitted: number;
}

const WIDGET_ANNOTATION_TYPE = 20;

function text(value: unknown): string {
  return typeof value === 'string' ? value.slice(0, PDF_ANNOTATION_LIMITS.fieldText) : '';
}

function list(value: unknown, cap: number): unknown[] {
  if (!isRuntimeArray(value)) return [];
  const length = Math.min(readOwnArrayLength(value) ?? 0, cap);
  const items: unknown[] = [];
  for (let index = 0; index < length; index++) items.push(readOwnDataValue(value, index));
  return items;
}

/** Maps pdf.js `getAnnotations()` output to fillable fields, through own data descriptors only.
 *  Hidden widgets, push buttons and malformed records are skipped. */
export function readPdfFormFields(raw: unknown, page: number): PdfFormFieldRead {
  const items = list(raw, PDF_ANNOTATION_LIMITS.formFields * 8);
  const fields: PdfFormField[] = [];
  let omitted = 0;
  items.forEach((item, index) => {
    if (item === null || typeof item !== 'object') return;
    const read = (key: string): unknown => readOwnDataValue(item, key);
    if (read('annotationType') !== WIDGET_ANNOTATION_TYPE || read('hidden') === true || read('pushButton') === true) return;
    const fieldType = read('fieldType');
    let type: PdfFormFieldType;
    if (fieldType === 'Tx') type = 'text';
    else if (fieldType === 'Ch') type = 'choice';
    else if (fieldType === 'Sig') type = 'signature';
    else if (fieldType === 'Btn') {
      if (read('checkBox') === true) type = 'checkbox';
      else if (read('radioButton') === true) type = 'radio';
      else return;
    } else return;
    const rect = snapshotPdfRect(read('rect'));
    if (!rect) return;
    if (fields.length >= PDF_ANNOTATION_LIMITS.formFields) {
      omitted++;
      return;
    }
    const name = text(read('fieldName'));
    const label = text(read('alternativeText')).trim() || name.trim();
    const options = list(read('options'), PDF_ANNOTATION_LIMITS.options).flatMap((option) => {
      if (option === null || typeof option !== 'object') return [];
      const value = readOwnDataValue(option, 'exportValue');
      const display = readOwnDataValue(option, 'displayValue');
      if (typeof value !== 'string') return [];
      return [Object.freeze({ value: text(value), label: typeof display === 'string' ? text(display) : text(value) })];
    });
    const rawValue = read('fieldValue');
    const onValue = text(type === 'radio' ? read('buttonValue') : read('exportValue')) || 'Yes';
    const multiple = type === 'choice' && read('multiSelect') === true;
    let defaultValue: LyraPdfFormValue;
    if (type === 'checkbox') defaultValue = typeof rawValue === 'string' && rawValue !== 'Off' && rawValue === onValue;
    else if (multiple) defaultValue = Object.freeze(list(rawValue, PDF_ANNOTATION_LIMITS.options).filter((value): value is string => typeof value === 'string').map(text));
    else if (isRuntimeArray(rawValue)) defaultValue = text(list(rawValue, 1)[0]);
    else defaultValue = type === 'radio' && rawValue === 'Off' ? '' : text(rawValue);
    const maxLength = read('maxLen');
    fields.push(Object.freeze({
      key: `p${page}-f${index}`,
      type,
      name,
      label,
      rect,
      readOnly: read('readOnly') === true,
      required: read('required') === true,
      multiline: type === 'text' && read('multiLine') === true,
      password: type === 'text' && read('password') === true,
      maxLength: typeof maxLength === 'number' && Number.isSafeInteger(maxLength) && maxLength > 0 ? maxLength : undefined,
      onValue,
      options: Object.freeze(options),
      multiple,
      combo: type === 'choice' && read('combo') === true,
      defaultValue,
    }));
  });
  return { fields: Object.freeze(fields), omitted };
}

export interface PdfFormLayerContext {
  readonly page: number;
  readonly geometry: PdfPageGeometry;
  readonly fields: readonly PdfFormField[];
  readonly omittedNotice: string | null;
  readonly groupLabel: string;
  readonly values: LyraPdfFormValues;
  /** The accessible name for a field (its label, else a localized ordinal). */
  readonly fieldLabel: (field: PdfFormField, ordinal: number) => string;
  readonly signLabel: (label: string) => string;
  /** Generated, document-unique radio group name for a PDF field name. */
  readonly radioGroup: (name: string) => string;
  readonly onValue: (field: PdfFormField, value: LyraPdfFormValue, committed: boolean) => void;
  readonly onSign: (field: PdfFormField, event: Event) => void;
}

function currentValue(context: PdfFormLayerContext, field: PdfFormField): LyraPdfFormValue {
  const name = field.name || field.key;
  return Object.hasOwn(context.values, name) ? context.values[name]! : field.defaultValue;
}

/**
 * Colours of the drop-down list, which paints outside the field: engines do not pass it the field's
 * colours. A list box paints its rows on the field, where the engine marks the selected ones.
 */
const DROP_DOWN_OPTION = { background: 'var(--lr-color-surface)', color: 'var(--lr-color-text)' };

function renderField(context: PdfFormLayerContext, field: PdfFormField, ordinal: number): TemplateResult {
  const box = pdfRectToViewportBox(context.geometry.transform, field.rect);
  const geometry = { ...boxStyle(box), 'font-size': `${Math.max(8, Math.min(box.height * 0.6, 24))}px` };
  const label = context.fieldLabel(field, ordinal);
  const value = currentValue(context, field);
  switch (field.type) {
    case 'signature':
      return html`<button type="button" part="form-field form-field-signature" style=${styleMap(geometry)} ?disabled=${field.readOnly}
        data-field-key=${field.key}
        @click=${(event: Event) => context.onSign(field, event)}>${context.signLabel(label)}</button>`;
    case 'checkbox':
      return html`<input type="checkbox" part="form-field form-field-checkbox" style=${styleMap(geometry)} aria-label=${label}
        data-field-key=${field.key}
        .checked=${liveBooleanProperty(value === true)} ?disabled=${field.readOnly} ?required=${field.required}
        @change=${(event: Event) => context.onValue(field, (event.target as HTMLInputElement).checked, true)}>`;
    case 'radio':
      return html`<input type="radio" part="form-field form-field-radio" style=${styleMap(geometry)} aria-label=${label}
        data-field-key=${field.key}
        name=${context.radioGroup(field.name || field.key)} .value=${field.onValue}
        .checked=${liveBooleanProperty(value === field.onValue)} ?disabled=${field.readOnly} ?required=${field.required}
        @change=${(event: Event) => { if ((event.target as HTMLInputElement).checked) context.onValue(field, field.onValue, true); }}>`;
    case 'choice': {
      const selected = Array.isArray(value) ? value as readonly string[] : [String(value)];
      const commit = (event: Event, committed: boolean): void => {
        const select = event.target as HTMLSelectElement;
        context.onValue(field, field.multiple ? Object.freeze(Array.from(select.selectedOptions, (option) => option.value)) : select.value, committed);
      };
      return html`<select part="form-field form-field-choice" style=${styleMap(geometry)} aria-label=${label}
        data-field-key=${field.key}
        ?multiple=${field.multiple} size=${field.combo ? nothing : Math.max(2, Math.min(4, field.options.length))}
        ?disabled=${field.readOnly} ?required=${field.required}
        @change=${(event: Event) => commit(event, true)}>${field.options.map((option) =>
          html`<option style=${styleMap(field.combo && !field.multiple ? DROP_DOWN_OPTION : {})} .value=${option.value} .selected=${liveBooleanProperty(selected.includes(option.value))}>${option.label}</option>`)}</select>`;
    }
    case 'text':
    default: {
      const textValue = typeof value === 'string' ? value : '';
      const onInput = (event: Event): void => context.onValue(field, (event.target as HTMLInputElement | HTMLTextAreaElement).value, false);
      const onChange = (event: Event): void => context.onValue(field, (event.target as HTMLInputElement | HTMLTextAreaElement).value, true);
      return field.multiline
        ? html`<textarea part="form-field form-field-text" style=${styleMap(geometry)} aria-label=${label} data-field-key=${field.key}
            maxlength=${Math.min(field.maxLength ?? PDF_ANNOTATION_LIMITS.fieldText, PDF_ANNOTATION_LIMITS.fieldText)} ?readonly=${field.readOnly} ?required=${field.required}
            .value=${live(textValue)} @input=${onInput} @change=${onChange}></textarea>`
        : html`<input type=${field.password ? 'password' : 'text'} part="form-field form-field-text" style=${styleMap(geometry)} aria-label=${label}
            data-field-key=${field.key}
            maxlength=${Math.min(field.maxLength ?? PDF_ANNOTATION_LIMITS.fieldText, PDF_ANNOTATION_LIMITS.fieldText)} ?readonly=${field.readOnly} ?required=${field.required}
            .value=${live(textValue)} @input=${onInput} @change=${onChange}>`;
    }
  }
}

/** Native controls over a page's fillable widgets. */
export function renderFormLayer(context: PdfFormLayerContext): TemplateResult | typeof nothing {
  if (!context.fields.length) return nothing;
  return html`<div part="form-layer" role="group" aria-label=${context.groupLabel} style=${styleMap(layerBox(context.geometry))}
    >${context.omittedNotice ? html`<p part="form-limit">${context.omittedNotice}</p>` : nothing}${repeat(
      context.fields, (field) => field.key, (field, index) => renderField(context, field, index + 1))}</div>`;
}
