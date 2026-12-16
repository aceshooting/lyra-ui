import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { keyed } from 'lit/directives/keyed.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { tag } from '../../../internal/prefix.js';
import { invalidateLyraLocaleCache } from '../../../internal/localization-runtime.js';
import { finiteCount, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { resolveBoundedCanvasAllocation, type BoundedCanvasAllocation } from '../../../internal/canvas.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import {
  isPdfRenderCancellation,
  LyraUserFacingError,
  resolveOwnerFetchTarget,
} from '../../../internal/resource-loader.js';
import { resolveViewerSourceError } from '../../../internal/viewer-failure-message.js';
import { srOnly } from '../../../internal/a11y.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { sanitizeCssLength, sanitizePercentRect } from '../../../internal/safe-css.js';
import {
  DocumentAnchorTargetBase as DocumentAnchorTarget,
  prioritizedHighlightCandidates,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import {
  normalizeQuoteText,
  scopeFromItems,
  buildQuoteAnchor,
  rangeFromTextQuoteMatch,
  rangesFromTextQuoteMatches,
  TEXT_QUOTE_LIMITS,
  type TextQuoteMatch,
  type TextQuoteScope,
} from '../../../internal/text-quote.js';
import { createTextQuoteIndex, type TextQuoteIndex, type TextQuoteWorkBudget } from '../../../internal/text-quote-index.js';
import type { LyraHighlightLayer, HighlightLayerItem, LyraHighlightLayerEventMap } from '../highlight-layer/highlight-layer.class.js';
import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import { createPageNumberSource, PageViewerSnapshotController } from '../page-rail/page-viewer-snapshot.js';
import type {
  LyraPageViewerSnapshot,
  LyraPageViewerStateChangeDetail,
} from '../page-rail/page-rail.class.js';
import type { LyraVirtualList, LyraVirtualListIndexedSource } from '../../layout/virtual-list/virtual-list.class.js';
import { hasExpandedTextSelection } from '../../../internal/text-selection-observer.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { deepActiveElementIn, shadowFocusTarget } from '../../../internal/active-element.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { ViewerSourceController, type ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { boundedViewerSearchQuery, VIEWER_SEARCH_MATCH_LIMIT, VIEWER_PAINTED_HIGHLIGHT_LIMIT, VIEWER_PAGE_COUNT_LIMIT } from '../viewer-search-limits.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
export type {
  LyraViewerDiagnostic,
  LyraViewerDiagnosticCode,
  LyraViewerDiagnosticEventDetail,
  LyraViewerDiagnosticSeverity,
} from '../viewer-diagnostics.js';
import {
  loadPdfJs,
  PdfWorkerConfigurationError,
  pdfWorkerConfigurationFailure,
  type PdfDocumentApi,
  type PdfJsApi,
  type PdfLoadingTaskApi,
  type PdfOutlineEntryApi,
  type PdfPageApi,
  type PdfViewportApi,
  type PdfWorkerUrlContext,
} from './pdf-loader.js';
import { styles } from './pdf-viewer.styles.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import { captureFocusedButtonPart, keepPagerFocus } from '../viewer-pager.js';
import { chevronIcon, minusIcon, plusIcon } from '../../../internal/icons.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { ViewerSearchState } from '../../../internal/viewer-search.js';
import { wrapTextRangeInMarks, unwrapTextMark, type TextMarkPaintBudget } from '../../../internal/text-highlights.js';
import { blankNumberConverter } from '../../../internal/converters.js';
import { requestThenCommit } from '../../../internal/request-commit.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { markVetoGuardWrite, VetoWriteGuard } from '../../../internal/veto-write-guard.js';
import { awaitLazyChildren, ensureLazyChildren } from '../../../internal/lazy-children.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { isElementNode, isHtmlElement } from '../../../internal/dom-guards.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { historyShortcut } from '../../../internal/history-shortcut.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { resolveListMove, shouldIgnoreNavigationKey } from '../../../internal/list-navigation.js';
import { cancelDeferredFocusReturn, scheduleDeferredFocusReturn } from '../../../internal/deferred-focus-return.js';
import {
  createPdfAnnotationId,
  isPdfAnnotationTool,
  PDF_ANNOTATION_LIMITS,
  pdfViewportTransform,
  snapshotPdfAnnotation,
  snapshotPdfAnnotations,
  snapshotPdfFormValues,
  type LyraPdfAnnotation,
  type LyraPdfAnnotationKind,
  type LyraPdfAnnotationTool,
  type LyraPdfFormValue,
  type LyraPdfFormValues,
  type LyraPdfPoint,
  type LyraPdfRect,
} from './pdf-annotation-model.js';
import type { PdfDrawingController, PdfFormField, PdfFormFieldRead, PdfPageGeometry } from './pdf-annotation-runtime.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_cancel, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_pdfViewerCurrentZoom, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_pdfViewerAnnotationAdded, LYRA_DEFAULT_pdfViewerAnnotationHighlight, LYRA_DEFAULT_pdfViewerAnnotationInk, LYRA_DEFAULT_pdfViewerAnnotationLimit, LYRA_DEFAULT_pdfViewerAnnotationName, LYRA_DEFAULT_pdfViewerAnnotationNote, LYRA_DEFAULT_pdfViewerAnnotationRect, LYRA_DEFAULT_pdfViewerAnnotationRedone, LYRA_DEFAULT_pdfViewerAnnotationRemoved, LYRA_DEFAULT_pdfViewerAnnotationSignature, LYRA_DEFAULT_pdfViewerAnnotationTools, LYRA_DEFAULT_pdfViewerAnnotationUndone, LYRA_DEFAULT_pdfViewerAnnotationUpdated, LYRA_DEFAULT_pdfViewerAnnotationsOnPage, LYRA_DEFAULT_pdfViewerAnnotationsUnavailable, LYRA_DEFAULT_pdfViewerComment, LYRA_DEFAULT_pdfViewerDeleteAnnotation, LYRA_DEFAULT_pdfViewerDrawingInstructions, LYRA_DEFAULT_pdfViewerDrawingSurface, LYRA_DEFAULT_pdfViewerEditComment, LYRA_DEFAULT_pdfViewerFormFieldLimit, LYRA_DEFAULT_pdfViewerFormFieldUnnamed, LYRA_DEFAULT_pdfViewerFormFieldsOnPage, LYRA_DEFAULT_pdfViewerHighlightSelection, LYRA_DEFAULT_pdfViewerLabel, LYRA_DEFAULT_pdfViewerMissingLibrary, LYRA_DEFAULT_pdfViewerNextPage, LYRA_DEFAULT_pdfViewerNoTextSelected, LYRA_DEFAULT_pdfViewerPageFailed, LYRA_DEFAULT_pdfViewerPageHighlights, LYRA_DEFAULT_pdfViewerPageOf, LYRA_DEFAULT_pdfViewerPlaceSignature, LYRA_DEFAULT_pdfViewerPreviousPage, LYRA_DEFAULT_pdfViewerRedo, LYRA_DEFAULT_pdfViewerSaveComment, LYRA_DEFAULT_pdfViewerSignField, LYRA_DEFAULT_pdfViewerSignatureDialog, LYRA_DEFAULT_pdfViewerToolSelect, LYRA_DEFAULT_pdfViewerUndo, LYRA_DEFAULT_pdfViewerZoomIn, LYRA_DEFAULT_pdfViewerZoomOut } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraPdfAnnotation,
  LyraPdfAnnotationKind,
  LyraPdfAnnotationTool,
  LyraPdfFormValue,
  LyraPdfFormValues,
  LyraPdfPoint,
  LyraPdfRect,
} from './pdf-annotation-model.js';

export type LyraPdfViewerFit = 'none' | 'width' | 'page';
export type LyraPdfViewerToolbar = 'standard' | 'compact';

const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.25;
/** Quiet period without visible-range progress after which a page-mount wait gives up. */
const PAGE_MOUNT_IDLE_MS = 500;
/** Absolute ceiling for a page-mount wait, however long the scroll keeps progressing. */
const PAGE_MOUNT_MAX_MS = 10000;
// Canvas backing-store ceilings (iOS Safari's per-canvas area); bigger pages render at lower resolution.
const MAX_PDF_CANVAS_PIXELS = 16_777_216;
const MAX_PDF_CANVAS_DIMENSION = 16_384;
/** The control that takes keyboard focus when a focused toolbar button disables itself. */
const TOOLBAR_FOCUS_TWINS = new Map([
  ['previous-button', 'next-button'],
  ['next-button', 'previous-button'],
  ['zoom-out-button', 'zoom-in-button'],
  ['zoom-in-button', 'zoom-out-button'],
]);
const PAGE_TEXT_CACHE_LIMIT = 64;
const PAGE_SEARCH_INDEX_CACHE_LIMIT = 8;
const DEFAULT_THUMBNAIL_WIDTH = 96;
const MAX_THUMBNAIL_WIDTH = 2048;
const MAX_PAINTED_SEARCH_MATCHES = 200;
const MAX_PAINTED_SEARCH_MARKS = 200;
const MAX_HIGHLIGHT_RESOLUTION_ATTEMPTS = 1_000;
const MAX_HIGHLIGHT_RECTS = 1_000;
const MAX_SEARCH_PAGES = 1_000;
const MAX_OUTLINE_ITEMS = 10_000;
const MAX_OUTLINE_DEPTH = 100;
const MAX_PDF_TEXT_CHUNKS = TEXT_QUOTE_LIMITS.maxNodes;

interface PdfHighlightPaintBudget {
  readonly work: TextQuoteWorkBudget;
  remainingResolutionAttempts: number;
  remainingItems: number;
  remainingRects: number;
}

interface PdfPageTextResult {
  readonly text: string;
  readonly truncated: boolean;
}

interface PdfPageTextCacheEntry {
  promise: Promise<PdfPageTextResult>;
  cancelled: boolean;
  reader?: ReadableStreamDefaultReader<unknown>;
}

interface PdfTextAccumulator {
  readonly chunks: string[];
  length: number;
  inspectedItems: number;
  truncated: boolean;
}

interface PdfTextLayerBudget {
  remainingItems: number;
  remainingCodeUnits: number;
}

function isReadablePdfTextStream(value: unknown): value is ReadableStream<unknown> {
  return (typeof value === 'object' || typeof value === 'function')
    && value !== null
    && 'getReader' in value
    && typeof value.getReader === 'function';
}

/** Appends one peer chunk without enumerating or retaining anything beyond the page ceilings. */
function appendPdfTextItems(items: unknown, accumulator: PdfTextAccumulator): void {
  if (!Array.isArray(items)) return;
  for (let index = 0; index < items.length; index++) {
    if (accumulator.inspectedItems >= TEXT_QUOTE_LIMITS.maxNodes) {
      accumulator.truncated = true;
      return;
    }
    accumulator.inspectedItems++;
    const item = items[index];
    const value = item && typeof item === 'object' && 'str' in item && typeof item.str === 'string'
      ? item.str
      : '';
    const separator = item && typeof item === 'object' && 'hasEOL' in item && item.hasEOL === true
      ? '\n'
      : ' ';
    const remaining = TEXT_QUOTE_LIMITS.maxNodeCodeUnits - accumulator.length;
    const retained = value.slice(0, remaining);
    accumulator.chunks.push(retained);
    accumulator.length += retained.length;
    if (retained.length !== value.length) {
      accumulator.truncated = true;
      return;
    }
    if (accumulator.length >= TEXT_QUOTE_LIMITS.maxNodeCodeUnits) {
      accumulator.truncated = true;
      return;
    }
    accumulator.chunks.push(separator);
    accumulator.length++;
  }
}

function boundedPdfTextLayerChunk(
  value: unknown,
  budget: PdfTextLayerBudget,
): { readonly value: unknown; readonly exhausted: boolean } {
  if (!value || typeof value !== 'object' || !('items' in value) || !Array.isArray(value.items)) {
    return { value, exhausted: false };
  }
  const source = value as {
    readonly items: unknown[];
    readonly styles?: unknown;
    readonly lang?: unknown;
  };
  const items: unknown[] = [];
  let inspected = 0;
  while (
    inspected < source.items.length
    && budget.remainingItems > 0
    && budget.remainingCodeUnits > 0
  ) {
    const item = source.items[inspected++]!;
    if (!item || typeof item !== 'object') {
      items.push(item);
      budget.remainingItems--;
      continue;
    }
    const text = 'str' in item && typeof item.str === 'string' ? item.str : undefined;
    if (text !== undefined && text.length > budget.remainingCodeUnits) {
      const retained = text.slice(0, budget.remainingCodeUnits);
      if (retained) {
        const record = item as Record<string, unknown>;
        items.push({
          str: retained,
          dir: record['dir'],
          width: record['width'],
          height: record['height'],
          transform: record['transform'],
          fontName: record['fontName'],
          hasEOL: record['hasEOL'],
        });
        budget.remainingItems--;
      }
      budget.remainingCodeUnits = 0;
      break;
    }
    items.push(item);
    budget.remainingItems--;
    if (text !== undefined) budget.remainingCodeUnits -= text.length;
  }
  const styles: Record<string, unknown> = Object.create(null) as Record<string, unknown>;
  if (source.styles && typeof source.styles === 'object') {
    const sourceStyles = source.styles as Record<string, unknown>;
    // PDF.js merges every chunk into one document-wide cache with `Object.assign`, and that cache
    // is the only place a later chunk's items can look their font up. Two opposite failures both
    // abort the rest of the page's text layer, and this loop has to avoid BOTH:
    //
    //   - Copying a key whose value is `undefined` overwrites a good entry an earlier chunk
    //     contributed, so the next lookup of that font reads `undefined.vertical` and throws.
    //   - Copying only the fonts THIS chunk's retained items use drops any style PDF.js announces
    //     ahead of the items that need it. It does not re-send that style on the later chunk, so
    //     the lookup throws in exactly the same way. This was the residual half, reopened after
    //     10.0.0 fixed only the first: measured on a real 9-page document as 4 affected pages,
    //     4 throws, and 101 of 271 spans orphaned.
    //
    // So: copy every own entry the chunk actually carries, and skip only `undefined`. Falsy-but-
    // defined values (`null`, `0`, `''`) are legitimate styles and must survive. `Object.entries`
    // enumerates own properties only, so an inherited `constructor`/`toString` stays unreachable
    // through a document-supplied font name.
    for (const [fontName, style] of Object.entries(sourceStyles)) {
      if (style !== undefined) styles[fontName] = style;
    }
  }
  return {
    value: { items, styles, lang: source.lang },
    exhausted: inspected < source.items.length
      || budget.remainingItems <= 0
      || budget.remainingCodeUnits <= 0,
  };
}

function singleChunkPdfTextStream(value?: unknown): ReadableStream<unknown> {
  return new ReadableStream<unknown>({
    start(controller) {
      if (value !== undefined) controller.enqueue(value);
      controller.close();
    },
  });
}

/** Wraps PDF.js's peer stream so its TextLayer never receives more DOM-producing input than Lyra
 * can subsequently index. A direct legacy `{ items }` stand-in is synchronously clipped first;
 * every other non-stream/opaque value becomes an empty stream and therefore fails closed. */
function boundedPdfTextLayerSource(source: unknown): unknown {
  const budget: PdfTextLayerBudget = {
    remainingItems: TEXT_QUOTE_LIMITS.maxNodes,
    remainingCodeUnits: TEXT_QUOTE_LIMITS.maxNodeCodeUnits,
  };
  if (typeof ReadableStream === 'undefined') return undefined;
  if (!isReadablePdfTextStream(source)) {
    const bounded = boundedPdfTextLayerChunk(source, budget);
    const hasBoundedItems = bounded.value
      && typeof bounded.value === 'object'
      && 'items' in bounded.value
      && Array.isArray(bounded.value.items);
    return singleChunkPdfTextStream(hasBoundedItems ? bounded.value : undefined);
  }
  const reader = source.getReader();
  let chunks = 0;
  let closed = false;
  return new ReadableStream<unknown>({
    async pull(controller): Promise<void> {
      if (closed) return;
      try {
        const result = await reader.read();
        if (result.done) {
          closed = true;
          controller.close();
          return;
        }
        chunks++;
        const bounded = boundedPdfTextLayerChunk(result.value, budget);
        controller.enqueue(bounded.value);
        if (bounded.exhausted || chunks >= MAX_PDF_TEXT_CHUNKS) {
          closed = true;
          void reader.cancel().catch(() => undefined);
          controller.close();
        }
      } catch (error) {
        closed = true;
        controller.error(error);
      }
    },
    cancel(reason): Promise<void> {
      closed = true;
      return reader.cancel(reason).then(() => undefined, () => undefined);
    },
  });
}

/** Clamps a candidate zoom multiplier to `[MIN_ZOOM, MAX_ZOOM]`, defaulting non-finite/`NaN` input
 *  to `1` (100%) rather than letting it reach the PDF.js viewport scale unsanitized. */
function clampZoom(value: number): number {
  return finiteRange(value, 1, MIN_ZOOM, MAX_ZOOM);
}

/** devicePixelRatio-aware backing store for a page/thumbnail viewport, within the canvas ceilings. */
function boundedPdfCanvas(
  canvas: HTMLCanvasElement,
  viewport: { width: number; height: number },
): Readonly<BoundedCanvasAllocation> {
  return resolveBoundedCanvasAllocation({
    cssWidth: viewport.width,
    cssHeight: viewport.height,
    desiredScale: canvas.ownerDocument.defaultView?.devicePixelRatio || 1,
    maxDimension: MAX_PDF_CANVAS_DIMENSION,
    maxPixels: MAX_PDF_CANVAS_PIXELS,
  });
}

/** Search ranges start in a mounted text layer's text nodes, which always have an owner document. */
function wrapPdfSearchRange(range: Range, part: string, budget: TextMarkPaintBudget): HTMLElement[] {
  return wrapTextRangeInMarks(range, range.startContainer.ownerDocument!, budget, (mark) => mark.setAttribute('part', part));
}

type PdfLoadState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'ready'; doc: PdfDocumentApi; pageCount: number }
  | { kind: 'error'; message: () => string };

/** One entry of a PDF's table of contents, as returned by `getOutline()`. `page` is a 1-based page
 *  number; it's omitted when the entry's destination couldn't be resolved to a page. */
export interface PdfOutlineItem {
  title: string;
  page?: number;
  children?: PdfOutlineItem[];
}

/** One `search()` match in the shared normalized text-quote coordinate space. */
interface PdfSearchMatch {
  page: number;
  start: number;
  length: number;
}

interface PdfPageTextIndex {
  scope: TextQuoteScope;
  index: TextQuoteIndex;
  locale: string;
  sourceText?: string;
  sourceWorkCodeUnits: number;
  container?: HTMLElement;
  mappingDirty?: boolean;
}

export interface LyraPdfViewerEventMap extends LyraAnchorTargetEventMap {
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-page-change': CustomEvent<{ page: number; pageCount: number }>;
  'lr-zoom-change': CustomEvent<{ zoom: number }>;
  'lr-load': CustomEvent<{ pageCount: number }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-page-viewer-state-change': CustomEvent<LyraPageViewerStateChangeDetail>;
  'lr-annotation-create': CustomEvent<LyraPdfAnnotationRequestDetail>;
  'lr-annotation-update': CustomEvent<LyraPdfAnnotationRequestDetail>;
  'lr-annotation-delete': CustomEvent<LyraPdfAnnotationRequestDetail>;
  'lr-annotation-change': CustomEvent<LyraPdfAnnotationChangeDetail>;
  'lr-annotation-activate': CustomEvent<{ annotationId: string | null }>;
  'lr-form-field-input': CustomEvent<LyraPdfFormFieldChangeDetail>;
  'lr-form-field-change': CustomEvent<LyraPdfFormFieldChangeDetail>;
}

/** What produced an annotation request: a user gesture, `undo()` or `redo()`. */
export type LyraPdfAnnotationRequestSource = 'user' | 'undo' | 'redo';

/** Detail of the cancelable `lr-annotation-create`/`-update`/`-delete` requests. */
export interface LyraPdfAnnotationRequestDetail {
  /** The annotation to add, its replacement, or the annotation to remove. */
  readonly annotation: LyraPdfAnnotation;
  /** The annotation an update replaces. */
  readonly previous?: LyraPdfAnnotation | undefined;
  readonly source: LyraPdfAnnotationRequestSource;
  /** For a new signature: the pad's PNG data URL (black ink, transparent), for host-side export. */
  readonly image?: string | undefined;
}

/** Detail of `lr-annotation-change`: the complete frozen array after the committed change. */
export interface LyraPdfAnnotationChangeDetail {
  readonly annotations: readonly LyraPdfAnnotation[];
  readonly action: 'create' | 'update' | 'delete';
  readonly annotation: LyraPdfAnnotation;
  readonly source: LyraPdfAnnotationRequestSource;
}

/** Detail of `lr-form-field-input`/`lr-form-field-change`. */
export interface LyraPdfFormFieldChangeDetail {
  /** The PDF field name (untrusted document text). */
  readonly name: string;
  readonly value: LyraPdfFormValue;
  /** Every assigned or edited value after this change. */
  readonly values: LyraPdfFormValues;
}

type PdfAnnotationOperation =
  | { readonly action: 'create'; readonly index?: number; readonly annotation: LyraPdfAnnotation }
  | { readonly action: 'delete'; readonly index?: number; readonly annotation: LyraPdfAnnotation }
  | { readonly action: 'update'; readonly annotation: LyraPdfAnnotation; readonly previous: LyraPdfAnnotation };

type PdfAnnotationRuntime = typeof import('./pdf-annotation-runtime.js');

/** Drops a retired page canvas's bitmap now: engines with a per-process canvas memory ceiling
 *  (WebKit) otherwise keep up to 64 MiB per page pinned until the element is collected. */
function releaseCanvasBackingStore(canvas: HTMLCanvasElement): void {
  canvas.width = 0;
  canvas.height = 0;
}

/** Events the internally rendered dialog, signature pad, page list and AcroForm/comment controls
 *  raise. None is this viewer's own; each is contained at its shadow root so an ancestor never
 *  mistakes it for one (the viewer's own handlers on those children still run first). */
const PDF_CHILD_EVENTS = Object.freeze([
  'lr-show', 'lr-after-show', 'lr-initial-focus', 'lr-request-close', 'lr-close-request', 'lr-hide',
  'lr-after-hide', 'lr-close', 'lr-change', 'lr-clear', 'lr-invalid', 'lr-load-more', 'input', 'change',
]);

const PDF_SIGNATURE_CHILDREN = {
  dialog: () => import('../../lr-dialog.js'),
  'signature-pad': () => import('../../lr-signature-pad.js'),
};

const ANNOTATION_TOOLS: readonly LyraPdfAnnotationTool[] = ['select', 'highlight', 'ink', 'rect', 'note', 'signature'];
const ANNOTATION_KIND_KEYS = {
  highlight: 'pdfViewerAnnotationHighlight',
  ink: 'pdfViewerAnnotationInk',
  rect: 'pdfViewerAnnotationRect',
  note: 'pdfViewerAnnotationNote',
  signature: 'pdfViewerAnnotationSignature',
} as const;

function inverseOperation(operation: PdfAnnotationOperation): PdfAnnotationOperation {
  switch (operation.action) {
    case 'create': return { action: 'delete', annotation: operation.annotation };
    case 'delete': return { action: 'create', index: operation.index, annotation: operation.annotation };
    case 'update': return { action: 'update', annotation: operation.previous, previous: operation.annotation };
  }
}

class LyraPdfViewerBase extends LyraElement<LyraPdfViewerEventMap> {}

/**
 * Fetches PDF bytes and renders their pages with the optional `pdfjs-dist` peer. Pages are composed
 * through `lr-virtual-list`, while a PDF.js text layer keeps rendered text selectable and copyable.
 * Adopts `DocumentAnchorTarget`: `page`, `text-quote`, and `region` anchors resolve; highlights paint
 * via one `<lr-highlight-layer>` per page, stacked beneath the text layer (canvas -> highlights ->
 * text layer) so starting a text selection over a cited passage keeps working. Pointer activation of
 * a highlight is hit-tested at the page-wrapper level (`onPageClick`) since the text layer sitting on
 * top intercepts most direct pointer events; keyboard activation reaches the highlight layer's own
 * roving-tabindex rects directly, since z-stacking doesn't affect tab order. Accepted residual: a
 * click that ends a text-selection drag over a highlighted passage never activates it (the
 * selection-in-progress check in `onPageClick` exists precisely to distinguish that case from a
 * genuine activation click).
 * The composed virtual-list lifecycle is an implementation detail: visible-range changes update
 * `page`, while raw `lr-visible-range-change` and `lr-virtual-scroll` events stay contained.
 * Known capability boundaries: `search()`/text-quote anchors match exact (whitespace- and
 * soft-hyphen-normalized) text only -- there is no fuzzy/approximate mode (see `internal/
 * text-quote.ts`'s own doc comment for the exact normalization rules). Non-Latin cMap-encoded fonts
 * get no special handling beyond whatever `pdfjs-dist` resolves on its own. A scanned or
 * image-only PDF has no text layer at all, so it has nothing to select or search.
 *
 * **Annotations (`annotate`).** An annotation toolbar offers select, highlight (from a text
 * selection, or the current one through its highlight-selection button), freehand drawing,
 * rectangle, note and signature tools, plus comment, delete, undo and redo. Every user change is a
 * cancelable `lr-annotation-create`/`-update`/`-delete` request: unless a listener calls
 * `preventDefault()` (or assigns `annotations` while handling it), the viewer commits a new frozen
 * array -- it never mutates the array the host assigned -- and fires `lr-annotation-change`. A
 * host that owns the data prevents the request and assigns `annotations` itself. Coordinates are PDF
 * user space on a 1-based `page`, so annotations keep their place across zoom, fit, the page's own
 * rotation and reloads. Undo history holds the last 100 committed changes and is cleared by
 * assigning `annotations` and by loading another document. Drawing tools cover the page with a
 * capture surface; the select and highlight tools leave text and form fields reachable. On the
 * keyboard, each page's annotations form one tab stop that stays on the target focused last (a
 * newly assigned `activeAnnotationId` moves it): arrows move between them (Left/Right swap
 * under RTL), Enter or Space activates, Delete or Backspace requests deletion (focus moves to a
 * neighbour unless it already went elsewhere) and Escape clears the active one; on a drawing
 * surface the arrows move a marker (the page itself never mirrors), Enter
 * starts and finishes and Escape cancels, as does leaving the surface. Ctrl/Cmd+Z undoes and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y
 * redoes unless a text field has focus. At most 1,000 annotations are kept; malformed or excess
 * entries are dropped with a polite notice.
 *
 * **Forms (`forms`).** AcroForm text, checkbox, radio, choice and signature widgets render as native
 * controls over the page. Field names, values and options are untrusted document text and are only
 * ever rendered as text. `formValues` holds the values assigned or edited, keyed by field name;
 * other fields show the PDF's own value. A signature field (or the signature tool) opens a dialog
 * with `<lr-signature-pad>`; placing creates a `signature` annotation through the same create
 * request, whose detail also carries the PNG for export. The signature is an image of a drawn
 * mark, not a cryptographic signature. At most 500 fields per page are shown. A comment editor or
 * signature dialog closed while focus is elsewhere leaves that focus alone. Events raised by the
 * internal dialog, signature pad and native field controls (`input`, `change`, `lr-show`,
 * `lr-after-hide`, `lr-change` and the like) stay inside the viewer; the viewer reports its own
 * `lr-form-field-*` and `lr-annotation-*` events. `strings` overrides reach the dialog, the pad and
 * each page's highlight layer.
 *
 * Nothing is written back into the PDF bytes. To save, the host applies the data itself: form
 * values through pdf.js `annotationStorage` and `saveDocument()`, annotations and signature strokes
 * through a PDF writer such as `pdf-lib`. The viewer includes the data model for synchronous
 * annotation and form-value snapshots. It loads the drawing and form runtime when `annotate`
 * or `forms` is enabled or the annotations list is populated. Opening the signature dialog
 * loads `<lr-dialog>` and `<lr-signature-pad>`.
 *
 * @customElement lr-pdf-viewer
 * @event lr-render-error - Fired when fetching, parsing, or rendering fails, including synchronous
 *   or rejected text-layer rendering. Text-layer failures are contained without an unhandled
 *   promise rejection.
 * @event lr-viewer-diagnostic - Reports a terminal PDF.js worker configuration failure with the
 *   diagnostic code `pdf-worker-unconfigured`.
 * @event lr-page-change - Fired when the current page changes, but only once the document is
 *   ready -- a page set while the document is still loading is reflected in the viewer snapshot
 *   rather than announced, so a late subscriber reads it instead of missing it. This is a state
 *   broadcast, not a user-intent signal: unlike `<lr-pagination>` (which never mutates its own
 *   `page`, so its same-named event is a request the host applies) this viewer owns `page`, and
 *   scroll-driven crossings change it with no consumer action at all. Every accepted transition is
 *   therefore announced the same way -- scrolling, `nextPage()`/`previousPage()`/`goToPage()`,
 *   anchor resolution, a load resetting to page 1, and a plain `viewer.page = n` assignment
 *   included. A write that clamps or rounds back onto the page already showing changed nothing and
 *   is silent.
 * @event lr-zoom-change - Fired when the zoom multiplier changes, on the same state-broadcast
 *   contract as `lr-page-change`: a programmatic `zoom` write announces exactly like a toolbar
 *   click. Not fired for the initial value, only for a transition away from it, and not for a
 *   write that clamps back onto the zoom already applied. While the document is ready the applied
 *   percentage is also announced politely.
 * @event lr-load - Fired once the document reaches `ready`. `detail: { pageCount }`.
 * @event lr-highlight-activate - A highlight was activated. `detail: { highlightId }`.
 * @event lr-text-select - A text selection ended inside a page's text layer. `detail: { text,
 *   anchor, rects }`; `anchor` is `null` when the selection spans pages.
 * @event lr-anchor-result - Fired after an `anchor` (or `scrollToAnchor()` call) is applied.
 *   `detail: { found }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation. `detail: { query,
 *   matchCount, matchCountExact, activeIndex }`. Search accepts at most 4,096 query code units,
 *   scans at most 1,000 pages/1,000,000 corpus code units/4,000,000 search code units, and retains
 *   at most 10,000 matches; a false `matchCountExact` makes `matchCount` a lower bound (including
 *   when a page could not be read or any ceiling is reached).
 * @event lr-page-viewer-state-change - Correlated page lifecycle state. `detail.snapshot` is the
 *   same readonly value exposed by `pageViewerSnapshot`; its `identity` changes for every load.
 * @event lr-annotation-create - Cancelable request to add `detail.annotation` (`detail.source` is
 *   `user`, `undo` or `redo`; `detail.image` carries a new signature's PNG data URL).
 * @event lr-annotation-update - Cancelable request to replace `detail.previous` with
 *   `detail.annotation` (a comment edit, or undo/redo of one).
 * @event lr-annotation-delete - Cancelable request to remove `detail.annotation`.
 * @event lr-annotation-change - A request was committed. `detail: { annotations, action,
 *   annotation, source }`; `annotations` is the new frozen array, also returned by `annotations`.
 * @event lr-annotation-activate - An annotation was activated by pointer or keyboard, or the active
 *   one was cleared (`annotationId: null`). `activeAnnotationId` follows it.
 * @event lr-form-field-input - A form field's value is being edited. `detail: { name, value,
 *   values }`.
 * @event lr-form-field-change - A form field's value was committed. `detail: { name, value, values }`.
 * @csspart base - The named root viewer container with explicit `aria-busy`.
 * @csspart toolbar - Pagination and zoom controls.
 * @csspart previous-button - The previous-page button.
 * @csspart next-button - The next-page button.
 * @csspart zoom-out-button - The zoom-out button.
 * @csspart zoom-in-button - The zoom-in button.
 * @csspart page-indicator - The current page text.
 * @csspart zoom-indicator - The current zoom percentage.
 * @csspart pages - The virtualized page list.
 * @csspart page - One rendered page wrapper.
 * @csspart page-canvas - The canvas a page's content is painted onto.
 * @csspart page-error - A visible, page-local fallback naming the page that failed (announced once per
 *   page and document) without invalidating the rest of the document.
 * @csspart page-error-visible - A currently visible page-local fallback (also carries
 *   `page-error`).
 * @csspart text-layer - Selectable text positioned over a page canvas.
 * @csspart text-span - One generated text run inside a page's text layer.
 * @csspart search-match - A painted in-document search match.
 * @csspart search-match-active - The currently active search match (also carries `search-match`).
 * @csspart error - Visible ordinary error text; transitions announce through the shared
 *   document-level assertive region.
 * @csspart spinner - The shared loading treatment; transitions announce through the shared
 *   document-level polite region.
 * @csspart annotation-toolbar - The annotation tool row shown while `annotate` is set.
 * @csspart annotation-tool - One annotation tool or action button.
 * @csspart annotation-tool-pressed - The selected tool (also carries `annotation-tool`).
 * @csspart comment-editor - The comment form shown while writing a note or editing a comment.
 * @csspart annotation-error - The localized notice shown when the annotation tools cannot load.
 * @csspart annotation-layer - The SVG painting a page's annotations.
 * @csspart annotation-highlight - One painted highlight rectangle.
 * @csspart annotation-ink - One painted drawing.
 * @csspart annotation-rect - One painted rectangle.
 * @csspart annotation-note - One painted note pin.
 * @csspart annotation-signature - One painted signature.
 * @csspart annotation-active - Added to the painted shapes of the active annotation.
 * @csspart annotation-targets - The per-page group of annotation focus targets.
 * @csspart annotation - One annotation's transparent keyboard focus target.
 * @csspart annotation-surface - The capture surface a drawing tool lays over a page.
 * @csspart annotation-draft - The in-progress drawing or rectangle.
 * @csspart annotation-marker - The keyboard drawing marker.
 * @csspart form-layer - The per-page group of AcroForm controls.
 * @csspart form-field - One AcroForm control; also carries `form-field-text`, `form-field-checkbox`,
 *   `form-field-radio`, `form-field-choice` or `form-field-signature`.
 * @csspart form-limit - The notice shown when a page has more fields than are rendered.
 * @cssprop [--lr-pdf-viewer-annotation-highlight-color=var(--lr-color-warning)] - Highlight fill.
 * @cssprop [--lr-pdf-viewer-annotation-ink-color=var(--lr-color-danger)] - Drawing and rectangle stroke.
 * @cssprop [--lr-pdf-viewer-annotation-note-color=var(--lr-color-brand)] - Note pin fill.
 * @cssprop [--lr-pdf-viewer-annotation-signature-color=var(--lr-color-text)] - Signature ink.
 * @cssprop [--lr-pdf-viewer-annotation-active-color=var(--lr-focus-ring-color)] - Outline of the active annotation.
 * @cssprop [--lr-pdf-viewer-form-field-bg=var(--lr-color-brand-quiet)] - Fill of AcroForm controls.
 * @cssprop [--lr-pdf-viewer-height=var(--lr-size-24rem)] - Block size of the virtualized page list. Ignored while `fill` is set.
 *   Also settable via the `max-height` property, which sets this fixed height (not a cap).
 * @cssprop [--lr-pdf-viewer-toolbar-bg=var(--lr-color-brand-quiet)] - Background of the `toolbar`
 *   part, independent of the shared `--lr-color-brand-quiet` token.
 * @cssprop [--lr-pdf-viewer-toolbar-button-hover-bg=var(--lr-color-surface)] - Hover fill of the
 *   toolbar buttons. Defaults to the surface fill rather than the toolbar's own tint so the hover
 *   state is actually visible against it.
 * @cssprop --lr-viewer-pager-button-hover-bg - Hover fill and press tint base for the pager buttons.
 * @cssprop [--lr-pdf-viewer-text-selection-bg=var(--lr-color-brand-quiet)] - Background of a
 *   native text selection over a `text-span`, independent of the shared `--lr-color-brand-quiet`
 *   token.
 * @cssprop [--lr-pdf-viewer-search-match-bg=var(--lr-color-warning-quiet)] - Background of a
 *   painted, non-active search match.
 * @cssprop [--lr-pdf-viewer-search-match-active-bg=var(--lr-color-warning)] - Background of the
 *   currently active search match.
 * @status stable
 * @since 4.0.0
 */
export class LyraPdfViewer extends DocumentAnchorTarget(LyraPdfViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    cancel: LYRA_DEFAULT_cancel,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    pdfViewerAnnotationAdded: LYRA_DEFAULT_pdfViewerAnnotationAdded,
    pdfViewerAnnotationHighlight: LYRA_DEFAULT_pdfViewerAnnotationHighlight,
    pdfViewerAnnotationInk: LYRA_DEFAULT_pdfViewerAnnotationInk,
    pdfViewerAnnotationLimit: LYRA_DEFAULT_pdfViewerAnnotationLimit,
    pdfViewerAnnotationName: LYRA_DEFAULT_pdfViewerAnnotationName,
    pdfViewerAnnotationNote: LYRA_DEFAULT_pdfViewerAnnotationNote,
    pdfViewerAnnotationRect: LYRA_DEFAULT_pdfViewerAnnotationRect,
    pdfViewerAnnotationRedone: LYRA_DEFAULT_pdfViewerAnnotationRedone,
    pdfViewerAnnotationRemoved: LYRA_DEFAULT_pdfViewerAnnotationRemoved,
    pdfViewerAnnotationSignature: LYRA_DEFAULT_pdfViewerAnnotationSignature,
    pdfViewerAnnotationTools: LYRA_DEFAULT_pdfViewerAnnotationTools,
    pdfViewerAnnotationUndone: LYRA_DEFAULT_pdfViewerAnnotationUndone,
    pdfViewerAnnotationUpdated: LYRA_DEFAULT_pdfViewerAnnotationUpdated,
    pdfViewerAnnotationsOnPage: LYRA_DEFAULT_pdfViewerAnnotationsOnPage,
    pdfViewerAnnotationsUnavailable: LYRA_DEFAULT_pdfViewerAnnotationsUnavailable,
    pdfViewerComment: LYRA_DEFAULT_pdfViewerComment,
    pdfViewerCurrentZoom: LYRA_DEFAULT_pdfViewerCurrentZoom,
    pdfViewerDeleteAnnotation: LYRA_DEFAULT_pdfViewerDeleteAnnotation,
    pdfViewerDrawingInstructions: LYRA_DEFAULT_pdfViewerDrawingInstructions,
    pdfViewerDrawingSurface: LYRA_DEFAULT_pdfViewerDrawingSurface,
    pdfViewerEditComment: LYRA_DEFAULT_pdfViewerEditComment,
    pdfViewerFormFieldLimit: LYRA_DEFAULT_pdfViewerFormFieldLimit,
    pdfViewerFormFieldUnnamed: LYRA_DEFAULT_pdfViewerFormFieldUnnamed,
    pdfViewerFormFieldsOnPage: LYRA_DEFAULT_pdfViewerFormFieldsOnPage,
    pdfViewerHighlightSelection: LYRA_DEFAULT_pdfViewerHighlightSelection,
    pdfViewerLabel: LYRA_DEFAULT_pdfViewerLabel,
    pdfViewerMissingLibrary: LYRA_DEFAULT_pdfViewerMissingLibrary,
    pdfViewerNextPage: LYRA_DEFAULT_pdfViewerNextPage,
    pdfViewerNoTextSelected: LYRA_DEFAULT_pdfViewerNoTextSelected,
    pdfViewerPageFailed: LYRA_DEFAULT_pdfViewerPageFailed,
    pdfViewerPageHighlights: LYRA_DEFAULT_pdfViewerPageHighlights,
    pdfViewerPageOf: LYRA_DEFAULT_pdfViewerPageOf,
    pdfViewerPlaceSignature: LYRA_DEFAULT_pdfViewerPlaceSignature,
    pdfViewerPreviousPage: LYRA_DEFAULT_pdfViewerPreviousPage,
    pdfViewerRedo: LYRA_DEFAULT_pdfViewerRedo,
    pdfViewerSaveComment: LYRA_DEFAULT_pdfViewerSaveComment,
    pdfViewerSignField: LYRA_DEFAULT_pdfViewerSignField,
    pdfViewerSignatureDialog: LYRA_DEFAULT_pdfViewerSignatureDialog,
    pdfViewerToolSelect: LYRA_DEFAULT_pdfViewerToolSelect,
    pdfViewerUndo: LYRA_DEFAULT_pdfViewerUndo,
    pdfViewerZoomIn: LYRA_DEFAULT_pdfViewerZoomIn,
    pdfViewerZoomOut: LYRA_DEFAULT_pdfViewerZoomOut,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, srOnly, viewerLoadingStyles];

  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-annotation-create',
    'lr-annotation-update',
    'lr-annotation-delete',
    'lr-annotation-change',
    'lr-form-field-input',
    'lr-form-field-change',
  ]);

  protected static override readonly identityEventDetailProperties = Object.freeze({
    // Already the bounded, deeply frozen snapshots the getters return; keep that identity.
    'lr-annotation-change': Object.freeze(['annotations', 'annotation']),
    'lr-annotation-create': Object.freeze(['annotation']),
    'lr-annotation-update': Object.freeze(['annotation', 'previous']),
    'lr-annotation-delete': Object.freeze(['annotation']),
    'lr-form-field-input': Object.freeze(['values', 'value']),
    'lr-form-field-change': Object.freeze(['values', 'value']),
  });

  /** URL to fetch and render as a PDF document. */
  @property() src = '';
  /** Local document bytes. A Blob (including File) or ArrayBuffer takes precedence over src. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  private get documentSource(): Blob | ArrayBuffer | string {
    return this.data ?? this.src;
  }
  /** Display name used as the document's accessible label fallback. */
  @property() name = '';
  /** One-based current page, clamped to the loaded document's page count. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** Page zoom multiplier, clamped to the range 0.25–4. */
  @property({ converter: blankNumberConverter(1), reflect: true }) zoom = 1;
  /** Resize zoom to fit the current page's width or whole page. Manual zoom exits fit mode. */
  @property({ reflect: true }) fit: LyraPdfViewerFit = 'none';
  /** Show text controls or a single row of icon buttons with localized tooltips. */
  @property({ reflect: true }) toolbar: LyraPdfViewerToolbar = 'standard';

  private readonly renderedPages = new WeakMap<HTMLCanvasElement, PdfPageApi>();
  private fitObserver?: ResizeObserver;
  private fitViewport?: HTMLElement;
  private fittedZoom?: number;

  /** A CSS length (e.g. `"30rem"`); once set, overrides `--lr-pdf-viewer-height` -- the block size
   *  of the virtualized page list -- declaratively, the same `max-height` attribute
   *  `<lr-notebook-viewer>`/`<lr-svg-viewer>`/`<lr-xml-viewer>` expose, rather than requiring a
   *  consumer to set the differently-named CSS custom property inline. Unlike those siblings it
   *  sets a fixed height, not a cap. Invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the toolbar keeps its own height, and the virtualized page
   * list takes the rest and becomes the single scroller. It replaces the fixed
   * `--lr-pdf-viewer-height` / `max-height` page-list size while set. Without it the page list keeps
   * that fixed size and the viewer sits at its content height. Needs a definite parent height:
   * like any percentage, `block-size: 100%` resolves to `auto` against an auto-height parent.
   */
  @property({ type: Boolean, reflect: true }) fill = false;
  /** URL of the `pdfjs-dist` web worker chunk (`pdfjs-dist/build/pdf.worker.min.mjs`) as emitted by
   *  the consuming application's own bundler. PDF.js rejects every `getDocument()` call with
   *  `No "GlobalWorkerOptions.workerSrc" specified.` until a worker is configured, and a bare package
   *  specifier cannot be resolved from inside this library at runtime (there is no import map for it
   *  in a bundled app, and joining it to Lyra's own module URL points into Lyra's dist tree, where no
   *  worker exists), so a bundled application supplies the URL here. Document-relative values resolve
   *  against the document base; only `http:`, `https:`, `blob:`, `file:` and URLs on the app's own
   *  custom-scheme origin are accepted and anything else is ignored.
   *
   *  `GlobalWorkerOptions` is PDF.js's process-wide singleton, so this is applied only while that
   *  singleton is still unset: a worker the application configured itself is never overwritten, and
   *  when two viewers carry different values only the first one to load PDF.js takes effect for the
   *  whole page. Changing `workerSrc` retries the current document and gives an unconfigured
   *  singleton another chance to resolve the worker URL.
   *  The equivalent escape hatch, and the right choice for an application that wants one explicit
   *  worker for every viewer, is to import `pdfjs-dist` and set `GlobalWorkerOptions.workerSrc`
   *  directly during startup. */
  @property({ attribute: 'worker-src' }) workerSrc = '';

  /** Shows the annotation toolbar and lets the user create, comment on, delete, undo and redo
   *  annotations. Existing `annotations` paint and stay keyboard-activatable without it. */
  @property({ type: Boolean, reflect: true }) annotate = false;
  /** The active annotation tool while `annotate` is set. An unknown value acts as `select`. */
  @property({ attribute: 'annotation-tool', reflect: true }) annotationTool: LyraPdfAnnotationTool = 'select';
  /** Id of the active annotation, or `null`. Set by activation; assignable. */
  @property({ attribute: 'active-annotation-id' }) activeAnnotationId: string | null = null;
  /** Renders the document's AcroForm fields as native controls over the pages. */
  @property({ type: Boolean, reflect: true }) forms = false;

  private _annotations: readonly LyraPdfAnnotation[] = Object.freeze([]);
  private annotationsSource: unknown = this._annotations;
  private annotationsDropped = 0;
  private annotationsMounted = false;
  private readonly annotationGuard = new VetoWriteGuard();
  /** Annotations over the document (see the class description for the model). Assignment stores a
   *  validated, deeply frozen copy, clears undo history and fires nothing; assigning the same array
   *  again, or the getter's own value, is a no-op. Entries with a malformed shape, a duplicate id or
   *  beyond the first 1,000 are dropped. Annotations on pages past the end of the loaded document
   *  are kept but not painted. */
  @property({ attribute: false })
  get annotations(): readonly LyraPdfAnnotation[] { return this._annotations; }
  set annotations(value: readonly LyraPdfAnnotation[]) {
    markVetoGuardWrite(this.annotationGuard);
    if (value === this._annotations || value === this.annotationsSource) return;
    const previous = this._annotations;
    const snapshot = snapshotPdfAnnotations(value);
    this.annotationsSource = value;
    this._annotations = snapshot.annotations;
    this.annotationsDropped = snapshot.dropped;
    this.annotationHistory = [];
    this.annotationHistoryIndex = 0;
    this.requestUpdate('annotations', previous);
  }

  private _formValues: LyraPdfFormValues = snapshotPdfFormValues(null);
  private formValuesSource: unknown = this._formValues;
  /** AcroForm values keyed by field name: `string` for text and single choices (a radio group's
   *  selected on-value, `''` for none), `boolean` for checkboxes, a string list for multi-selects.
   *  Holds every assigned value plus every user edit; fields absent from it show the PDF's own
   *  value. Assignment stores a frozen null-prototype copy and fires nothing. */
  @property({ attribute: false })
  get formValues(): LyraPdfFormValues { return this._formValues; }
  set formValues(value: LyraPdfFormValues) {
    if (value === this._formValues || value === this.formValuesSource) return;
    const previous = this._formValues;
    this.formValuesSource = value;
    this._formValues = snapshotPdfFormValues(value);
    this.requestUpdate('formValues', previous);
  }

  /** Not reactive: loading starts from `updated()`; settling requests its own update. */
  private annotationRuntimeState: 'idle' | 'loading' | 'ready' | 'failed' = 'idle';
  private annotationRuntime?: PdfAnnotationRuntime;
  private drawingController?: PdfDrawingController;
  private annotationHistory: PdfAnnotationOperation[] = [];
  private annotationHistoryIndex = 0;
  private readonly pageGeometries = new Map<number, PdfPageGeometry>();
  private readonly pageFormFields = new Map<number, PdfFormFieldRead | 'failed'>();
  private readonly radioGroups = new Map<string, string>();
  private radioGroupDocument = 0;
  @state() private commentEditor?: { readonly page: number; readonly point: LyraPdfPoint } | { readonly id: string };
  @state() private signatureRequest?: {
    readonly page: number;
    readonly rect: LyraPdfRect;
    readonly field?: string | undefined;
    readonly opener: HTMLElement | null;
    readonly mode: 'annotate' | 'forms';
    open: boolean;
  };
  @state() private signatureDrawn = false;
  /** Identifies one signature request's dialog and pad, so a later request never inherits the
   *  previous one's strokes and a retired dialog's late events never settle the current request. */
  private signatureSession = 0;
  /** Whether the current session's dialog has started showing; one dismissed before that never
   *  hides, so its request is settled directly instead of waiting for `lr-after-hide`. */
  @state() private annotationToolbarStop = 0;
  private focusedAnnotationId: string | null = null;
  private lastTextSelection?: Range;

  /** Anchor kinds this viewer resolves. `page` and page-addressed `region` anchors require an
   * integer within the loaded document's range; unlike the public `page` property, anchors are
   * rejected rather than clamped. */
  override readonly anchorKinds = ['page', 'text-quote', 'region'] as const;

  @state() private loadState: PdfLoadState = { kind: 'idle' };
  private readonly pageViewerState = new PageViewerSnapshotController();
  /** True while `page` was last set by the user scrolling the page list rather than by
   *  `nextPage()`/`previousPage()`/an explicit `page` assignment. `renderBody()` withholds
   *  `activeItemId` in that case so `<lr-virtual-list>` doesn't `scrollActiveIntoView()` back to a
   *  page boundary on every scroll-driven page crossing, fighting the user's own scroll. */
  @state() private scrollDrivenPage = false;
  private firstVisiblePage = 1;
  private loadLibrary: (workerSrc?: string | null, context?: PdfWorkerUrlContext) => Promise<PdfJsApi | null> = loadPdfJs;
  private loadSrc: Blob | ArrayBuffer | string = '';
  private loadWorkerSrc = '';
  private pendingTransport?: object;
  private readonly source = new ViewerSourceController(this, {
    load: (response, token) => this.parseDocument(response, token),
    onError: (error, token) => this.reportLoadError(error, token),
    retainAcrossMove: () => this.pendingTransport === undefined,
  });
  private pendingDocument?: { task: PdfLoadingTaskApi; retired: boolean };
  private readonly pageCanvases = new Map<number, HTMLCanvasElement>();
  private readonly pageRenderTasks = new Map<number, { cancel(): void }>();
  private readonly pageRenderVersions = new Map<number, number>();
  private pageRenderGeneration = 0;
  private readonly pageCanvasRefs = new Map<number, (canvas: Element | undefined) => void>();
  private readonly textLayerContainers = new Map<number, HTMLElement>();
  private readonly textLayerContainerRefs = new Map<number, (element: Element | undefined) => void>();
  private readonly textLayers = new Map<number, { cancel(): void }>();
  private readonly textLayerReadyPromises = new Map<number, Promise<void>>();
  private readonly pageTextCache = new Map<number, PdfPageTextCacheEntry>();
  private readonly pageTextTruncated = new Set<number>();
  private readonly pageSearchIndexes = new Map<number, PdfPageTextIndex>();
  private readonly failedPageFallbacks = new Map<number, HTMLElement>();
  /** Page numbers whose current-document failure has already been announced. */
  private readonly announcedPageFailures = new Set<number>();
  /** Raw page text kept for search across queries; getPageText()'s own 64-page cache is not. */
  private readonly searchCorpus = new Map<number, { readonly text: string; readonly truncated: boolean }>();
  private searchCorpusCodeUnits = 0;
  private readonly mountedPageTextIndexes = new Map<number, PdfPageTextIndex>();
  private pdfTextScopeBuilds = 0;
  private readonly thumbnailRenderTasks = new Map<HTMLCanvasElement, { cancel(): void }>();
  private readonly thumbnailRenderVersions = new Map<HTMLCanvasElement, number>();
  private thumbnailRenderGeneration = 0;
  private readonly pageHighlightItems = new Map<number, HighlightLayerItem[]>();
  private readonly pageHighlightLayerElements = new Map<number, LyraHighlightLayer>();
  private readonly highlightLayerRefs = new Map<number, (element: Element | undefined) => void>();
  private textSelectionCleanup?: () => void;
  private readonly pendingPageMountWaitCancels = new Set<() => void>();
  private pdfPageSourceCount = -1;
  private pdfPageSource: LyraVirtualListIndexedSource<number> = createPageNumberSource(0);

  private readonly searchState = new ViewerSearchState<PdfSearchMatch[]>(
    () => [],
    (detail) => this.emit('lr-search-change', detail),
    () => this.requestUpdate(),
  );
  private get searchMatches(): PdfSearchMatch[] { return this.searchState.matches; }
  private set searchMatches(matches: PdfSearchMatch[]) { this.searchState.matches = matches; }
  private get searchActiveIndex(): number { return this.searchState.activeIndex; }
  private set searchActiveIndex(index: number) { this.searchState.activeIndex = index; }
  private searchGeneration = 0;
  private textIndexLocale?: string;
  private pendingSearchResetEvent = false;
  private anchorOperationGeneration = 0;
  private readonly announcements = new ViewerAnnouncementController(this);

  /**
   * Atomic readonly state for page-rail and other page-addressed integrations. Unlike the legacy
   * `lr-load`/`lr-page-change` pair, a late subscriber can read this immediately, and `identity`
   * distinguishes same-count document replacements.
   */
  get pageViewerSnapshot(): LyraPageViewerSnapshot {
    return this.pageViewerState.value;
  }
  /** Intentionally inert -- `pageViewerSnapshot` is always the atomic state the last load/page
   *  transaction published. A getter with no setter throws (in strict-mode module code, which
   *  every consumer runs) the moment anything assigns to it, including a stray
   *  `.pageViewerSnapshot=${x}` template binding; this no-op keeps that assignment harmless
   *  instead of throwing from inside framework internals. */
  set pageViewerSnapshot(_value: LyraPageViewerSnapshot) {
    // Deliberate no-op; see getter doc comment above.
  }

  /** `part` of the enabled toolbar button that had focus when the current update started. */
  private focusedToolbarPart: string | null = null;

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing a document retires navigation aimed at it. This runs before the inherited hook
    // applies a declarative anchor assigned in the same update, which must survive.
    if (
      (changed.has('data') && (changed.get('data') != null || Boolean(this.src)))
      || (this.data == null && changed.has('src') && changed.get('src'))
    ) this.cancelPendingAnchor();
    super.willUpdate(changed); // reaches DocumentAnchorTarget's own willUpdate (declarative `anchor`)
    this.focusedToolbarPart = captureFocusedButtonPart(this);
    if (changed.has('page')) this.page = this.clampPage(this.page);
    if (changed.has('page') && !changed.has('scrollDrivenPage')) this.scrollDrivenPage = false;
    if (changed.has('zoom')) {
      this.zoom = clampZoom(this.zoom);
      if (changed.get('zoom') !== undefined && this.zoom !== this.fittedZoom && !changed.has('fit')) {
        this.fit = 'none';
      }
      this.fittedZoom = undefined;
      for (const [pageNumber, canvas] of this.pageCanvases) void this.renderPage(pageNumber, canvas);
    }
    if (changed.has('activeAnnotationId') && this.activeAnnotationId !== null) {
      this.focusedAnnotationId = this.activeAnnotationId;
    }
    if (changed.has('annotate') || changed.has('annotationTool') || changed.has('forms')) {
      this.drawingController?.reset();
      if (!this.annotate && this.commentEditor) this.closeCommentEditor();
      if (this.signatureRequest && !this[this.signatureRequest.mode]) this.cancelSignature();
      if (this.annotationRuntimeState === 'failed') this.annotationRuntimeState = 'idle';
    }
    // Widget appearances are painted only while no native control covers them.
    if (changed.has('forms') && changed.get('forms') !== undefined && !changed.has('zoom')) this.rerenderMountedPages();
    if (changed.has('data') || (this.data == null && changed.has('src')) || changed.has('workerSrc')) {
      // Search match page/offset coordinates are only meaningful for the document they were found
      // in. Reset here (rather than after rendering) so the state belongs to this update; the
      // canonical empty search event is emitted from updated() when there was public state to clear.
      this.pendingSearchResetEvent ||= this.searchState.dirty;
      // Painted marks are torn down with the old page DOM. Reassigning these @state() fields here
      // folds the reset into this update instead of scheduling a follow-up render.
      this.resetSearchState();
    }
  }

  /** Keeps focus on the toolbar's paired control, or on the viewer region when neither pager nor
   *  zoom twin can take it (a one-page document, or a toolbar replaced by a load). The region is a
   *  programmatic stop only while it holds that focus. */
  private keepToolbarFocus(focusedPart: string | null): void {
    const base = focusedPart === null ? null : this.shadowRoot?.querySelector<HTMLElement>('[part="base"]') ?? null;
    const prepared = base !== null && !base.hasAttribute('tabindex');
    if (prepared) base.tabIndex = -1;
    keepPagerFocus(this, focusedPart, TOOLBAR_FOCUS_TWINS, base);
    if (!prepared) return;
    if (shadowFocusTarget(this) === base) {
      base.addEventListener('focusout', () => base.removeAttribute('tabindex'), { once: true });
    } else {
      base.removeAttribute('tabindex');
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const focusedPart = this.focusedToolbarPart;
    this.focusedToolbarPart = null;
    this.keepToolbarFocus(focusedPart);
    if (changed.has('fit') || changed.has('page') || changed.has('loadState')) {
      this.scheduleAfterUpdate(this.updateFit, 'pdf-fit');
    }
    const locale = this.effectiveLocale;
    const localeChanged = this.textIndexLocale !== undefined && this.textIndexLocale !== locale;
    this.textIndexLocale = locale;
    if (localeChanged) {
      this.pageSearchIndexes.clear();
      this.mountedPageTextIndexes.clear();
      this.searchCorpus.clear();
      this.searchCorpusCodeUnits = 0;
    }
    if (localeChanged || changed.has('strings')) {
      for (const [pageNumber, fallback] of this.failedPageFallbacks) {
        fallback.textContent = this.pageFailedText(pageNumber);
      }
      // Rows come from a stable renderItem, so the list repaints localized row names only on request.
      this.refreshPageRows();
    }
    if (changed.has('loadState') && this.loadState.kind === 'ready' && this.isConnected) {
      // The page list (and its shadow root) exists only once ready; observe selections there too.
      const base = this.shadowRoot?.querySelector<HTMLElement>('[part="base"]');
      if (base) this.bindTextSelection(base);
    }
    this.announcements.transition(
      'load',
      this.loadState.kind,
      this.loadState.kind === 'error' ? this.loadState.message() : this.localize('loadingDocument'),
    );
    if (changed.has('data') || (this.data == null && changed.has('src')) || changed.has('workerSrc')) {
      this.scheduleAfterUpdate(() => {
        void this.load();
      }, 'pdf-load');
      this.pageHighlightItems.clear();
      this.announcedPageFailures.clear();
      // getPageText() caches by page number alone -- without clearing it here, a page-1 lookup
      // from the previous document would still resolve to a cache hit, silently returning stale
      // text (and misdirecting any in-flight text-quote anchor scan) once the new document loads.
      this.clearPageTextCache();
      this.pageSearchIndexes.clear();
      this.mountedPageTextIndexes.clear();
      if (this.pendingSearchResetEvent) {
        this.pendingSearchResetEvent = false;
        this.searchState.emit();
      }
    }
    // Deliberately diffed here rather than emitted from each navigation path: this viewer owns
    // `page`/`zoom`, so both events are state broadcasts covering every accepted transition --
    // scroll-driven crossings, toolbar/method navigation, anchor resolution, and a bare `page = n`
    // assignment alike. `willUpdate()` clamps out-of-range writes, though, and `changed.get()`
    // holds the value from before the write, so comparing against it drops a write that clamped or
    // rounded straight back onto the value already showing -- a "change" event for no change. The
    // snapshot channel already dedupes that way inside publishPageViewerSnapshot(); this keeps the
    // event channel honest about the same thing.
    if (changed.has('page') && this.loadState.kind === 'ready') {
      if (changed.get('page') !== this.page && !this.scrollDrivenPage) {
        const numberFormat = getNumberFormat(this.effectiveLocale);
        this.announcements.announce(
          this.localize('pdfViewerPageOf', undefined, {
            page: numberFormat.format(this.page),
            total: numberFormat.format(this.loadState.pageCount),
          }),
        );
      }
      if (changed.get('page') !== this.page) {
        this.emit('lr-page-change', { page: this.page, pageCount: this.loadState.pageCount });
      }
      this.publishPageViewerSnapshot('ready', this.loadState.pageCount);
    }
    if (
      changed.has('zoom')
      && changed.get('zoom') !== undefined
      && changed.get('zoom') !== this.zoom
    ) {
      // The zoom indicator is not live; speak the applied percentage like the page indicator.
      if (this.loadState.kind === 'ready') {
        this.announcements.announce(this.localize('pdfViewerCurrentZoom', undefined, {
          percent: getNumberFormat(this.effectiveLocale).format(Math.round(this.zoom * 100)),
        }));
      }
      this.emit('lr-zoom-change', { zoom: this.zoom });
    }
    if (changed.has('highlights') || changed.has('activeHighlightId') || localeChanged) {
      this.resolveMountedPageHighlights();
    }
    if (changed.has('activeHighlightId')) {
      for (const layer of this.pageHighlightLayerElements.values()) {
        layer.activeHighlightId = this.activeHighlightId;
      }
    }
    this.ensureAnnotationRuntime();
    if (
      changed.has('annotations') || changed.has('activeAnnotationId') || changed.has('annotate')
      || changed.has('annotationTool') || changed.has('forms') || changed.has('formValues')
    ) this.refreshPageRows();
    // Not on the mounting update: a page that renders with bad data must not speak on load.
    if (changed.has('annotations') && this.annotationsDropped > 0 && this.isConnected && this.annotationsMounted) {
      this.announcements.announcePolite(this.localize('pdfViewerAnnotationLimit', undefined, {
        count: getNumberFormat(this.effectiveLocale).format(PDF_ANNOTATION_LIMITS.annotations),
      }));
    }
    if (changed.has('annotations')) this.annotationsDropped = 0;
    if (this.signatureRequest) ensureLazyChildren(this, PDF_SIGNATURE_CHILDREN);
    this.annotationsMounted = true;
    if (localeChanged && this.searchState.query.trim()) {
      this.scheduleAfterUpdate(() => { void this.search(this.searchState.query); }, 'pdf-search');
    }
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, PDF_CHILD_EVENTS);
    return root;
  }

  /** Also settles once a lazily registered signature dialog and pad have rendered. Only a
   *  signature request loads them, so other updates keep the plain update timing. */
  protected override getUpdateComplete(): Promise<boolean> {
    const updated = super.getUpdateComplete();
    return this.signatureRequest ? awaitLazyChildren(this, updated) : updated;
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    const base = this.shadowRoot?.querySelector('[part="base"]') as HTMLElement | null;
    if (base) this.bindTextSelection(base);
  }

  private readonly detached = new DeferredTeardown(() => this.teardownDetachedDocument());

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    const moved = this.detached.cancel();
    if (this.hasUpdated) {
      const base = this.shadowRoot?.querySelector('[part="base"]') as HTMLElement | null;
      this.updateFit();
      if (base && !this.textSelectionCleanup) this.bindTextSelection(base);
      if (this.documentSource && (!moved || this.pendingTransport !== undefined)) this.scheduleAfterUpdate(() => { void this.load(); }, 'pdf-load');
    }
  }

  override disconnectedCallback(): void {
    this.fitObserver?.disconnect();
    // A reconnect, possibly into another realm, builds a fresh observer from its own window.
    this.fitObserver = undefined;
    this.fitViewport = undefined;
    this.textSelectionCleanup?.();
    this.textSelectionCleanup = undefined;
    // An in-progress stroke cannot survive losing its pointer capture and listeners.
    this.drawingController?.reset();
    this.signatureRequest = undefined;
    this.signatureDrawn = false;
    cancelDeferredFocusReturn(this);
    this.announcements.disconnect();
    super.disconnectedCallback();
    this.detached.schedule();
  }

  /** Stops every render, text-layer, thumbnail and navigation task of the outgoing document. */
  private retireDocumentWork(): void {
    this.anchorOperationGeneration++;
    this.cancelPendingPageMountWaits();
    for (const task of this.pageRenderTasks.values()) task.cancel();
    for (const layer of this.textLayers.values()) layer.cancel();
    for (const task of this.thumbnailRenderTasks.values()) task.cancel();
    this.pageRenderTasks.clear();
    this.pageRenderVersions.clear();
    this.textLayers.clear();
    this.textLayerReadyPromises.clear();
    this.thumbnailRenderTasks.clear();
    this.thumbnailRenderVersions.clear();
  }

  private teardownDetachedDocument(): void {
    this.source.cancel();
    this.retirePendingDocument();
    this.resetSearchState();
    this.pendingSearchResetEvent = false;
    this.retireDocumentWork();
    this.resetAnnotationDocumentState();
    for (const canvas of this.pageCanvases.values()) releaseCanvasBackingStore(canvas);
    this.pageCanvases.clear();
    this.failedPageFallbacks.clear();
    this.textLayerContainers.clear();
    this.textLayerReadyPromises.clear();
    this.clearPageTextCache();
    this.pageSearchIndexes.clear();
    this.mountedPageTextIndexes.clear();
    this.thumbnailRenderTasks.clear();
    this.thumbnailRenderVersions.clear();
    this.destroyLoadedDoc();
    this.loadState = { kind: 'idle' };
    this.pageViewerState.reset();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush(); // a move into another document reloads there
    this.cancelPendingPageMountWaits();
    this.announcements.adopted();
  }

  private cancelPendingPageMountWaits(): void {
    for (const cancel of [...this.pendingPageMountWaitCancels]) cancel();
  }

  /** Releases the current PDF.js document's worker and buffered pages before replacing or dropping
   *  `loadState` -- `PDFDocumentProxy` is not garbage-collected on its own; every `src` change and
   *  every disconnect must explicitly `destroy()` the previous document or it (and its worker) leaks. */
  private destroyLoadedDoc(): void {
    if (this.loadState.kind === 'ready') this.destroyDocumentResource(this.loadState.doc);
  }

  private retirePendingDocument(): void {
    const pending = this.pendingDocument;
    this.pendingDocument = undefined;
    if (!pending || pending.retired) return;
    pending.retired = true;
    this.destroyDocumentResource(pending.task);
  }

  private destroyDocumentResource(resource: PdfDocumentApi | PdfLoadingTaskApi): void {
    try {
      void Promise.resolve(resource.destroy?.()).catch(() => {});
    } catch {
      // A broken peer teardown must not prevent replacement or detached-state cleanup.
    }
  }

  /** Clamps a candidate page number to `[1, pageCount]` (or `[1, 1]` before a document is loaded),
   *  rounding a fractional page to the nearest whole page and defaulting a non-finite/`NaN` page
   *  to `1` rather than letting it reach the virtualized page list unsanitized. */
  private clampPage(value: number): number {
    const pageCount = this.loadState.kind === 'ready' ? this.loadState.pageCount : 1;
    const rounded = Math.round(finiteNumber(value, 1));
    return finiteRange(rounded, 1, 1, pageCount);
  }

  private publishPageViewerSnapshot(
    status: LyraPageViewerSnapshot['status'],
    pageCount: number,
  ): void {
    const snapshot = this.pageViewerState.publish(status, this.clampPage(this.page), finiteCount(pageCount, 0, VIEWER_PAGE_COUNT_LIMIT));
    if (!snapshot) return;
    if (this.isConnected) this.emit('lr-page-viewer-state-change', { snapshot });
  }

  private indexedPages(count: number): LyraVirtualListIndexedSource<number> {
    if (count !== this.pdfPageSourceCount) {
      this.pdfPageSourceCount = count;
      this.pdfPageSource = createPageNumberSource(count);
    }
    return this.pdfPageSource;
  }

  private async load(): Promise<void> {
    const src = this.documentSource;
    const workerSrc = this.workerSrc;
    this.loadWorkerSrc = workerSrc;
    this.loadSrc = src;
    this.source.cancel();
    this.firstVisiblePage = 1;
    this.retirePendingDocument();
    this.retireDocumentWork();
    this.resetAnnotationDocumentState();
    this.pageViewerState.advance();
    this.destroyLoadedDoc();
    if (!src) {
      this.loadState = { kind: 'idle' };
      this.publishPageViewerSnapshot('idle', 0);
      return;
    }
    const transport = {};
    this.pendingTransport = transport;
    this.loadState = { kind: 'loading' };
    try {
      if (this.data != null || resolveOwnerFetchTarget(this, src)) this.publishPageViewerSnapshot('loading', 0);
      if (this.isConnected && src === this.documentSource && workerSrc === this.workerSrc) await this.source.begin(this.src, this.data);
    } finally {
      if (this.pendingTransport === transport) this.pendingTransport = undefined;
    }
  }

  /** The loaded document, only while it still belongs to the current
   *  `src`. A `src` assigned in the same task as a document query has not started loading yet, and a
   *  viewer removed in that task has not been torn down yet; neither may answer from the old document. */
  private currentDocument(): Extract<PdfLoadState, { kind: 'ready' }> | undefined {
    return !this.detached.scheduled && this.loadState.kind === 'ready' && this.loadSrc === this.documentSource && this.loadWorkerSrc === this.workerSrc ? this.loadState : undefined;
  }

  private isLoadStale(token: ViewerSourceToken): boolean {
    return this.source.isStale(token) || this.loadSrc !== this.documentSource || this.loadWorkerSrc !== this.workerSrc;
  }

  private workerUrlContext(): PdfWorkerUrlContext {
    const view = this.ownerDocument.defaultView;
    return {
      baseURI: this.ownerDocument.baseURI,
      documentLocation: view?.location ?? null,
      URL: view?.URL ?? URL,
    };
  }

  private async parseDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    if (this.isLoadStale(token)) return;
    const data = await this.source.readArrayBuffer(response);
    if (this.isLoadStale(token)) return;
    const pdfjsLib = await this.loadLibrary(this.workerSrc || null, this.workerUrlContext());
    if (this.isLoadStale(token)) return;
    if (!pdfjsLib) {
      throw new LyraUserFacingError(this.localize('pdfViewerMissingLibrary'), localize => localize('pdfViewerMissingLibrary'));
    }

    let task: PdfLoadingTaskApi;
    try {
      task = pdfjsLib.getDocument({ data });
    } catch (error) {
      throw pdfWorkerConfigurationFailure(error);
    }
    const pending = { task, retired: false };
    if (this.isLoadStale(token)) {
      pending.retired = true;
      this.destroyDocumentResource(pending.task);
    } else {
      this.pendingDocument = pending;
      this.pendingTransport = undefined;
    }
    let doc: PdfDocumentApi;
    try {
      doc = await pending.task.promise;
    } catch (error) {
      if (this.pendingDocument === pending) this.retirePendingDocument();
      throw pdfWorkerConfigurationFailure(error);
    }
    if (this.pendingDocument === pending) this.pendingDocument = undefined;
    if (pending.retired || this.isLoadStale(token)) {
      if (!pending.retired || !pending.task.destroy) await doc.destroy?.();
      return;
    }
    const pageCount = finiteCount(doc.numPages, 0, VIEWER_PAGE_COUNT_LIMIT);
    if (pageCount < 1 || pageCount !== doc.numPages) {
      await doc.destroy?.();
      throw new LyraUserFacingError(this.localize('documentPreviewResourceTooLarge'), localize => localize('documentPreviewResourceTooLarge'));
    }
    this.page = 1;
    this.loadState = { kind: 'ready', doc, pageCount };
    this.publishPageViewerSnapshot('ready', pageCount);
    if (!this.isLoadStale(token)) this.emit('lr-load', { pageCount });
  }

  private reportLoadError(cause: unknown, token: ViewerSourceToken): void {
    if (this.isLoadStale(token)) return;
    const missingWorker = cause instanceof PdfWorkerConfigurationError;
    const { failure: error, message } = resolveViewerSourceError(cause, this.localize.bind(this));
    this.loadState = { kind: 'error', message };
    this.publishPageViewerSnapshot('error', 0);
    if (missingWorker && !this.isLoadStale(token)) {
      this.emit('lr-viewer-diagnostic', {
        diagnostic: { code: 'pdf-worker-unconfigured', severity: 'error', fatal: true, source: 'pdfjs-dist', cause: cause.cause },
      });
    }
    if (!this.isLoadStale(token)) this.emit('lr-render-error', { error: missingWorker ? cause.cause : error });
  }

  /** Advances to the next page; the page stays clamped to the last page. */
  nextPage(): void { this.scrollDrivenPage = false; this.setPage(this.page + 1); }
  /** Goes back to the previous page; the page stays clamped to the first page. */
  previousPage(): void { this.scrollDrivenPage = false; this.setPage(this.page - 1); }
  /** Increases `zoom` by one step (0.25), clamped to the maximum zoom of 4. */
  zoomIn(): void { this.setZoom(this.zoom + ZOOM_STEP); }
  /** Decreases `zoom` by one step (0.25), clamped to the minimum zoom of 0.25. */
  zoomOut(): void { this.setZoom(this.zoom - ZOOM_STEP); }

  /** Sets `page` and resolves once the target page's canvas has actually mounted inside the
   *  virtualized list (bounded by a timeout, so a page that somehow never mounts can't hang this
   *  promise forever; the wait ends after a quiet period with no scroll progress, so a long smooth
   *  scroll through a large document still resolves `true`). Resolves `false` without changing `page` for an out-of-range value, or while
   *  a newly assigned `src` has not finished loading. */
  async goToPage(page: number): Promise<boolean> {
    const ready = this.currentDocument();
    if (!ready) return false;
    if (!Number.isInteger(page) || page < 1 || page > ready.pageCount) return false;
    if (page === this.page && this.pageCanvases.has(page)) return true;
    this.scrollDrivenPage = false;
    this.page = page;
    await this.updateComplete;
    if (!this.isConnected || this.currentDocument() !== ready) return false;
    return this.waitForPageMount(page);
  }

  private waitForPageMount(page: number): Promise<boolean> {
    if (this.pageCanvases.has(page)) return Promise.resolve(true);
    const list = this.shadowRoot?.querySelector(tag('virtual-list'));
    const view = this.ownerDocument.defaultView;
    if (!list || !view) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      let timeoutId: number | undefined;
      let hardTimeoutId: number | undefined;
      let cancel!: () => void;
      const finish = (mounted: boolean): void => {
        if (settled) return;
        settled = true;
        list.removeEventListener('lr-visible-range-change', onRange as EventListener);
        if (timeoutId !== undefined) view.clearTimeout(timeoutId);
        if (hardTimeoutId !== undefined) view.clearTimeout(hardTimeoutId);
        this.pendingPageMountWaitCancels.delete(cancel);
        resolve(mounted);
      };
      const onRange = (): void => {
        if (this.pageCanvases.has(page)) finish(true);
        else armIdle();
      };
      cancel = () => finish(false);
      this.pendingPageMountWaitCancels.add(cancel);
      list.addEventListener('lr-visible-range-change', onRange as EventListener);
      const armIdle = (): void => {
        if (timeoutId !== undefined) view.clearTimeout(timeoutId);
        timeoutId = view.setTimeout(() => finish(false), PAGE_MOUNT_IDLE_MS);
      };
      armIdle();
      hardTimeoutId = view.setTimeout(() => finish(false), PAGE_MOUNT_MAX_MS);
    });
  }

  private setPage(value: number): void {
    const next = this.clampPage(value);
    if (next !== this.page) this.page = next;
  }

  private updateFit = (): void => {
    const fitting = this.fit === 'width' || this.fit === 'page';
    const viewport = this.isConnected && fitting && this.loadState.kind === 'ready'
      ? this.virtualListScrollContainer() ?? undefined : undefined;
    if (viewport !== this.fitViewport) {
      this.fitObserver?.disconnect();
      this.fitViewport = viewport;
      if (viewport) {
        const ResizeObserverCtor = this.ownerDocument.defaultView?.ResizeObserver;
        this.fitObserver ??= ResizeObserverCtor ? new ResizeObserverCtor(this.updateFit) : undefined;
        this.fitObserver?.observe(viewport);
      }
    }
    if (!viewport || !viewport.clientWidth) return;
    const canvas = this.pageCanvases.get(this.page);
    const page = canvas && this.renderedPages.get(canvas);
    if (!page || !canvas?.parentElement) return;
    const original = page.getViewport({ scale: 1 });
    if (!(original.width > 0 && original.height > 0)) return;
    const style = (this.ownerDocument.defaultView ?? globalThis).getComputedStyle(canvas.parentElement);
    const width = viewport.clientWidth - parseFloat(style.paddingInlineStart) - parseFloat(style.paddingInlineEnd);
    let scale = width / original.width;
    if (this.fit === 'page') {
      const height = viewport.clientHeight - parseFloat(style.paddingBlockStart) - parseFloat(style.paddingBlockEnd);
      scale = Math.min(scale, height / original.height);
    }
    if (!Number.isFinite(scale) || scale <= 0) return;
    const next = clampZoom(scale);
    if (next !== this.zoom) {
      this.fittedZoom = next;
      this.zoom = next;
    }
  };

  private setZoom(value: number): void {
    this.fit = 'none';
    const next = clampZoom(value);
    if (next !== this.zoom) this.zoom = next;
  }

  // -- anchor-target: applyAnchor per kind ---------------------------------------------------------

  override async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    this.anchorOperationGeneration++;
    return super.scrollToAnchor(target);
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const ready = this.isConnected ? this.currentDocument() : undefined;
    if (!ready) return false;
    const doc = ready.doc;
    const operation = this.anchorOperationGeneration;
    switch (anchor.kind) {
      case 'page': {
        if (
          !Number.isInteger(anchor.page)
          || anchor.page < 1
          || anchor.page > ready.pageCount
          || !this.isCurrentAnchorOperation(operation, doc)
        ) return false;
        if (this.page !== anchor.page) {
          this.scrollDrivenPage = false;
          this.page = anchor.page;
        }
        await this.updateComplete;
        return this.isCurrentAnchorOperation(operation, doc) && this.pageCanvases.has(anchor.page);
      }
      case 'text-quote':
        return this.applyTextQuoteAnchor(anchor, operation, doc);
      case 'region':
        return this.applyRegionAnchor(anchor, operation, doc);
      default:
        return false;
    }
  }

  private isCurrentAnchorOperation(operation: number, doc: PdfDocumentApi): boolean {
    // The current source, not merely a ready state: a source assigned in this task has retired
    // `doc` before the update that starts its replacement runs.
    return (
      operation === this.anchorOperationGeneration
      && this.isConnected
      && this.currentDocument()?.doc === doc
    );
  }

  private *pageSearchOrder(hint: number | undefined, pageCount: number): Generator<number> {
    if (hint == null) {
      for (let page = 1; page <= pageCount; page++) yield page;
      return;
    }
    const clampedHint = Math.min(pageCount, Math.max(1, Math.round(hint)));
    yield clampedHint;
    for (let delta = 1; delta < pageCount; delta++) {
      if (clampedHint - delta >= 1) yield clampedHint - delta;
      if (clampedHint + delta <= pageCount) yield clampedHint + delta;
    }
  }

  private async applyTextQuoteAnchor(
    anchor: Extract<LyraAnchor, { kind: 'text-quote' }>,
    operation: number,
    doc: PdfDocumentApi,
  ): Promise<boolean> {
    if (!this.isCurrentAnchorOperation(operation, doc) || this.loadState.kind !== 'ready') return false;
    if (
      anchor.quote.length > TEXT_QUOTE_LIMITS.maxQueryCodeUnits
      || (anchor.prefix?.length ?? 0) > TEXT_QUOTE_LIMITS.maxQueryCodeUnits
      || (anchor.suffix?.length ?? 0) > TEXT_QUOTE_LIMITS.maxQueryCodeUnits
    ) return false;
    const quote = normalizeQuoteText(anchor.quote);
    if (!quote) return false;
    const order = this.pageSearchOrder(anchor.page, this.loadState.pageCount);
    let matchedPage: number | undefined;
    let inspectedPages = 0;
    let remainingCorpus = TEXT_QUOTE_LIMITS.maxCorpusCodeUnits;
    let remainingNormalizationWork = TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits;
    const workBudget: TextQuoteWorkBudget = {
      remainingCodeUnits: TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits,
    };
    for (const pageNumber of order) {
      if (
        inspectedPages++ >= MAX_SEARCH_PAGES
        || remainingCorpus <= 0
        || remainingNormalizationWork <= 0
        || workBudget.remainingCodeUnits <= 0
      ) break;
      // A page whose text layer is already mounted (the current page, or one a prior search
      // already visited) reflects exactly what's on screen -- reuse that index instead of an
      // independent raw re-extraction through the peer stream. This avoids a redundant
      // `streamTextContent()` read (which can be arbitrarily slow, or on a page whose stream the
      // peer never resumes, never resolve at all) for text this component has already indexed.
      let pageIndex = this.mountedPageTextIndex(pageNumber);
      if (!pageIndex) {
        let text: string;
        try {
          text = await this.getPageText(pageNumber);
        } catch {
          continue;
        }
        if (!this.isCurrentAnchorOperation(operation, doc)) return false;
        pageIndex = this.rawPageTextIndex(
          pageNumber,
          text,
          Math.min(remainingCorpus, TEXT_QUOTE_LIMITS.maxCorpusCodeUnits),
          Math.min(remainingNormalizationWork, TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits),
        );
        remainingCorpus -= pageIndex.scope.text.length;
        remainingNormalizationWork -= pageIndex.sourceWorkCodeUnits;
      }
      if (!this.isCurrentAnchorOperation(operation, doc)) return false;
      if (pageIndex.index.resolve(anchor, workBudget)) {
        matchedPage = pageNumber;
        break;
      }
      if (pageIndex.scope.truncated) break;
    }
    if (matchedPage == null) return false;

    if (!this.isCurrentAnchorOperation(operation, doc)) return false;
    if (this.page !== matchedPage) {
      this.scrollDrivenPage = false;
      this.page = matchedPage;
    }
    await this.updateComplete;
    if (!this.isCurrentAnchorOperation(operation, doc) || !this.pageCanvases.has(matchedPage)) return false;
    await this.textLayerReadyPromises.get(matchedPage);
    if (!this.isCurrentAnchorOperation(operation, doc)) return false;

    const range = this.resolveQuoteRangeOnPage(matchedPage, anchor);
    if (!range) return false;
    if (!this.isCurrentAnchorOperation(operation, doc)) return false;
    this.scrollRangeIntoView(range);
    return true;
  }

  private resolveQuoteRangeOnPage(pageNumber: number, anchor: { quote: string; prefix?: string; suffix?: string }): Range | null {
    const container = this.textLayerContainers.get(pageNumber);
    if (!container) return null;
    // Painted search marks only split text nodes; the mounted scope indexes the text inside them,
    // so resolution leaves them (and any live selection range) untouched.
    const mounted = this.mountedPageTextIndex(pageNumber)!; // the page's text layer is mounted
    const match = mounted.index.resolve(anchor);
    return match ? rangeFromTextQuoteMatch(mounted.scope, match) : null;
  }

  private async applyRegionAnchor(
    anchor: Extract<LyraAnchor, { kind: 'region' }>,
    operation: number,
    doc: PdfDocumentApi,
  ): Promise<boolean> {
    const rect = sanitizePercentRect(anchor.rect);
    if (
      !rect
      ||
      this.loadState.kind !== 'ready'
      || anchor.page == null
      || !Number.isInteger(anchor.page)
      || anchor.page < 1
      || anchor.page > this.loadState.pageCount
      || !this.isCurrentAnchorOperation(operation, doc)
    ) return false;
    if (this.page !== anchor.page) {
      this.scrollDrivenPage = false;
      this.page = anchor.page;
    }
    await this.updateComplete;
    if (!this.isCurrentAnchorOperation(operation, doc)) return false;
    const canvas = this.pageCanvases.get(anchor.page);
    if (!canvas) return false;
    if (!this.isCurrentAnchorOperation(operation, doc)) return false;
    this.scrollPercentRectIntoView(canvas, rect);
    return true;
  }

  private virtualListScrollContainer(): HTMLElement | null {
    return (
      (this.shadowRoot?.querySelector(tag('virtual-list'))?.shadowRoot?.querySelector('[part="base"]') as HTMLElement | null) ?? null
    );
  }

  private scrollRangeIntoView(range: Range): void {
    const rect = range.getClientRects()[0];
    const scrollContainer = this.virtualListScrollContainer();
    if (!rect || !scrollContainer) return;
    const containerRect = scrollContainer.getBoundingClientRect();
    const offset = rect.top - containerRect.top - containerRect.height / 2 + rect.height / 2;
    scrollContainer.scrollBy({
      top: offset,
      behavior: motionScrollBehavior(this),
    });
  }

  private scrollPercentRectIntoView(pageEl: HTMLElement, rect: { x: number; y: number; width: number; height: number }): void {
    const scrollContainer = this.virtualListScrollContainer();
    if (!scrollContainer) return;
    const pageRect = pageEl.getBoundingClientRect();
    const containerRect = scrollContainer.getBoundingClientRect();
    const targetY = pageRect.top + (rect.y / 100) * pageRect.height;
    const offset = targetY - containerRect.top - containerRect.height / 2;
    scrollContainer.scrollBy({
      top: offset,
      behavior: motionScrollBehavior(this),
    });
  }

  // -- anchor-target: selection -> anchor ------------------------------------------------------------

  protected override computeSelectionAnchor(range: Range): LyraAnchor | null {
    const pageNumber = this.pageForNode(range.startContainer);
    if (pageNumber == null) return null;
    // The selection observer reports each finished selection once; a highlight spans every page it covers.
    this.lastTextSelection = range.cloneRange();
    if (this.effectiveAnnotationTool === 'highlight') this.highlightRange(range, range.toString());
    const container = this.textLayerContainers.get(pageNumber);
    if (!container?.contains(range.endContainer)) return null;
    // Unwrapping search marks here would merge the very text nodes `range` and the retained
    // selection point into, collapsing both; the mounted scope already reads through the marks.
    const mounted = this.mountedPageTextIndex(pageNumber)!; // the page's text layer is mounted
    const anchor = buildQuoteAnchor(range, mounted.scope);
    return anchor.kind === 'text-quote' ? { ...anchor, page: pageNumber } : anchor;
  }

  private pageForNode(node: Node): number | null {
    for (const [pageNumber, container] of this.textLayerContainers) {
      if (container.contains(node)) return pageNumber;
    }
    return null;
  }

  protected override selectionShadowRoots(contentRoot: Element): ShadowRoot[] {
    const roots = super.selectionShadowRoots(contentRoot);
    const nested = this.shadowRoot?.querySelector(tag('virtual-list'))?.shadowRoot;
    if (nested && !roots.includes(nested)) roots.push(nested);
    return roots;
  }

  protected override bindTextSelection(contentRoot: Element): void {
    super.bindTextSelection(contentRoot);
    this.textSelectionCleanup = () => this.unbindTextSelection();
  }

  // -- text/thumbnail exposure -------------------------------------------------------------------------

  /** Raw reading-order text of one page, independent of DOM materialization. Rejects on no loaded
   *  document (including the previous one while a newly assigned `src` loads) or an out-of-range page. Per-page LRU cache (64 pages) with shared in-flight promises.
   *  Deliberately no `getDocumentText()` -- callers loop pages. */
  async getPageText(page: number): Promise<string> {
    const ready = this.currentDocument();
    if (!ready) throw new Error('No PDF document is loaded.');
    const { pageCount } = ready;
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      throw new Error(`Page ${page} is out of range (1-${pageCount}).`);
    }
    const cached = this.pageTextCache.get(page);
    if (cached) {
      this.pageTextCache.delete(page);
      this.pageTextCache.set(page, cached); // bump recency (Map iteration order doubles as LRU order)
      return (await cached.promise).text;
    }
    const entry: PdfPageTextCacheEntry = {
      cancelled: false,
      promise: Promise.resolve({ text: '', truncated: false }),
    };
    this.pageTextCache.set(page, entry);
    if (this.pageTextCache.size > PAGE_TEXT_CACHE_LIMIT) {
      const oldestKey = this.pageTextCache.keys().next().value;
      if (oldestKey !== undefined) this.evictPageTextCacheEntry(oldestKey);
    }
    entry.promise = this.loadPageText(page, entry);
    void entry.promise.then(
      (result) => {
        // An evicted/replaced promise must never mutate metadata belonging to its successor.
        if (this.pageTextCache.get(page) !== entry) return;
        if (result.truncated) this.pageTextTruncated.add(page);
        else this.pageTextTruncated.delete(page);
      },
      () => {
        // Conditional identity is essential here: P1 can reject after eviction while a new P2 for
        // the same page is already cached. Unconditionally deleting by page would erase P2 (ABA).
        if (this.pageTextCache.get(page) !== entry) return;
        this.pageTextCache.delete(page);
        this.pageTextTruncated.delete(page);
      },
    );
    return (await entry.promise).text;
  }

  private evictPageTextCacheEntry(page: number): void {
    const entry = this.pageTextCache.get(page);
    if (!entry) return;
    this.pageTextCache.delete(page);
    this.pageTextTruncated.delete(page);
    entry.cancelled = true;
    void entry.reader?.cancel().catch(() => undefined);
  }

  private clearPageTextCache(): void {
    for (const entry of this.pageTextCache.values()) {
      entry.cancelled = true;
      void entry.reader?.cancel().catch(() => undefined);
    }
    this.pageTextCache.clear();
    this.pageTextTruncated.clear();
    this.searchCorpus.clear();
    this.searchCorpusCodeUnits = 0;
  }

  private async loadPageText(
    page: number,
    entry: PdfPageTextCacheEntry,
  ): Promise<PdfPageTextResult> {
    const doc = this.currentDocument()?.doc;
    if (!doc) throw new Error('No PDF document is loaded.');
    const pdfPage = await doc.getPage(page);
    const DOMExceptionCtor = this.ownerDocument.defaultView?.DOMException ?? DOMException;
    if (entry.cancelled || this.currentDocument()?.doc !== doc) {
      throw new DOMExceptionCtor('Superseded', 'AbortError');
    }
    const accumulator: PdfTextAccumulator = {
      chunks: [],
      length: 0,
      inspectedItems: 0,
      truncated: false,
    };
    const source = pdfPage.streamTextContent?.();
    // The pinned pdfjs-dist peer guarantees `streamTextContent()`. Refuse a non-stream capability
    // rather than falling back to getTextContent(), whose implementation drains and materializes an
    // unbounded items array before Lyra can enforce its page ceiling.
    if (!isReadablePdfTextStream(source)) throw new Error('PDF text streaming is unavailable.');
    const reader = source.getReader();
    entry.reader = reader;
    let inspectedChunks = 0;
    try {
      while (inspectedChunks++ < MAX_PDF_TEXT_CHUNKS) {
        const result = await reader.read();
        if (entry.cancelled || this.currentDocument()?.doc !== doc) {
          void reader.cancel().catch(() => undefined);
          throw new DOMExceptionCtor('Superseded', 'AbortError');
        }
        if (result.done) break;
        const value = result.value;
        appendPdfTextItems(
          value && typeof value === 'object' && 'items' in value ? value.items : undefined,
          accumulator,
        );
        if (accumulator.truncated) {
          void reader.cancel().catch(() => undefined);
          break;
        }
      }
      if (inspectedChunks > MAX_PDF_TEXT_CHUNKS) {
        accumulator.truncated = true;
        void reader.cancel().catch(() => undefined);
      }
    } finally {
      if (entry.reader === reader) entry.reader = undefined;
      reader.releaseLock();
    }
    if (entry.cancelled || this.currentDocument()?.doc !== doc) {
      throw new DOMExceptionCtor('Superseded', 'AbortError');
    }
    return { text: accumulator.chunks.join(''), truncated: accumulator.truncated };
  }

  /** Renders `page` into `canvas` at `width` CSS px (default 96), devicePixelRatio-aware. Cancels a
   *  prior in-flight render for the same canvas. Resolves `false` when not ready or out of range, or
   *  when a newly assigned source retires the document before the render finishes.
   *  Caller owns the canvas -- no bitmap transfer, no hidden cache. */
  async renderPageThumbnail(page: number, canvas: HTMLCanvasElement, options?: { width?: number | undefined }): Promise<boolean> {
    const ready = this.currentDocument();
    if (!ready) return false;
    const { pageCount } = ready;
    if (!Number.isInteger(page) || page < 1 || page > pageCount) return false;
    const width = options?.width ?? DEFAULT_THUMBNAIL_WIDTH;
    if (!Number.isFinite(width) || width <= 0 || width > MAX_THUMBNAIL_WIDTH) return false;
    this.thumbnailRenderTasks.get(canvas)?.cancel();
    this.thumbnailRenderTasks.delete(canvas);
    const version = ++this.thumbnailRenderGeneration;
    this.thumbnailRenderVersions.set(canvas, version);
    const doc = ready.doc;
    let renderTask: { promise: Promise<void>; cancel(): void } | undefined;
    try {
      const pdfPage = await doc.getPage(page);
      if (
        this.currentDocument()?.doc !== doc ||
        this.thumbnailRenderVersions.get(canvas) !== version
      ) return false;
      const unscaledViewport = pdfPage.getViewport({ scale: 1 });
      if (!Number.isFinite(unscaledViewport.width) || unscaledViewport.width <= 0) return false;
      const scale = width / unscaledViewport.width;
      const viewport = pdfPage.getViewport({ scale });
      const allocation = boundedPdfCanvas(canvas, viewport);
      canvas.width = allocation.pixelWidth;
      canvas.height = allocation.pixelHeight;
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const context = canvas.getContext('2d');
      if (!context) return false;
      context.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
      renderTask = pdfPage.render({ canvasContext: context, viewport });
      this.thumbnailRenderTasks.set(canvas, renderTask);
      await renderTask.promise;
      return this.thumbnailRenderTasks.get(canvas) === renderTask &&
        this.thumbnailRenderVersions.get(canvas) === version &&
        this.currentDocument()?.doc === doc;
    } catch (error) {
      if (isPdfRenderCancellation(error)) return false;
      throw error;
    } finally {
      if (renderTask && this.thumbnailRenderTasks.get(canvas) === renderTask) {
        this.thumbnailRenderTasks.delete(canvas);
      }
      if (this.thumbnailRenderVersions.get(canvas) === version) {
        this.thumbnailRenderVersions.delete(canvas);
      }
    }
  }

  // -- outline ---------------------------------------------------------------------------------------

  /** Maps pdf.js's own `getOutline()` tree to `PdfOutlineItem[]`, resolving each entry's
   *  destination to a 1-based page number best-effort -- an unresolvable destination keeps its
   *  `title`/`children` with `page` omitted rather than dropping the entry. Peer output is capped at
   *  10,000 unique entries and 100 levels; cycles are ignored. `[]` for a document with no outline,
   *  before one is loaded, or once a newly assigned source retires the document it was read from. */
  async getOutline(): Promise<PdfOutlineItem[]> {
    const doc = this.currentDocument()?.doc;
    if (!doc) return [];
    if (!doc.getOutline) return [];
    const raw = await doc.getOutline();
    if (!Array.isArray(raw) || this.currentDocument()?.doc !== doc) return [];
    const result = await this.mapOutlineItems(
      doc,
      raw,
      1,
      new WeakSet<object>(),
      { count: 0 },
    );
    return this.currentDocument()?.doc === doc ? result : [];
  }

  private async mapOutlineItems(
    doc: PdfDocumentApi,
    rawItems: PdfOutlineEntryApi[],
    depth: number,
    seen: WeakSet<object>,
    budget: { count: number },
  ): Promise<PdfOutlineItem[]> {
    if (depth > MAX_OUTLINE_DEPTH || budget.count >= MAX_OUTLINE_ITEMS) return [];
    const mapped: PdfOutlineItem[] = [];
    for (const rawItem of rawItems) {
      if (budget.count >= MAX_OUTLINE_ITEMS) break;
      if (
        !rawItem
        || typeof rawItem !== 'object'
        || seen.has(rawItem as object)
      ) continue;
      seen.add(rawItem as object);
      budget.count++;
      const page = await this.resolveOutlineDestPage(doc, rawItem.dest);
      if (this.currentDocument()?.doc !== doc) return [];
      const rawChildren = Array.isArray(rawItem.items) ? rawItem.items : [];
      const children = depth < MAX_OUTLINE_DEPTH
        ? await this.mapOutlineItems(doc, rawChildren, depth + 1, seen, budget)
        : [];
      mapped.push({
        title: String(rawItem.title ?? ''),
        ...(page !== undefined ? { page } : {}),
        ...(children.length > 0 ? { children } : {}),
      });
    }
    return mapped;
  }

  private async resolveOutlineDestPage(
    doc: PdfDocumentApi,
    dest: unknown,
  ): Promise<number | undefined> {
    if (!dest) return undefined;
    try {
      const explicitDest = typeof dest === 'string' ? await doc.getDestination(dest) : dest;
      const ref = Array.isArray(explicitDest) ? explicitDest[0] : undefined;
      if (ref == null) return undefined;
      const pageIndex = typeof ref === 'number' ? ref : await doc.getPageIndex(ref);
      return Number.isInteger(pageIndex) && pageIndex >= 0 && pageIndex < doc.numPages
        ? pageIndex + 1
        : undefined;
    } catch {
      return undefined;
    }
  }

  // -- search ----------------------------------------------------------------------------------------

  private createRawPageTextIndex(
    raw: string,
    maxCorpusCodeUnits = TEXT_QUOTE_LIMITS.maxCorpusCodeUnits,
    maxNormalizationWorkCodeUnits = TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits,
  ): PdfPageTextIndex {
    const inspectedRaw = raw.slice(0, Math.min(
      raw.length,
      TEXT_QUOTE_LIMITS.maxNodeCodeUnits,
      maxNormalizationWorkCodeUnits,
    ));
    const element = this.ownerDocument.createElement('span');
    element.textContent = inspectedRaw;
    const scope = scopeFromItems([{ text: inspectedRaw, element }], {
      maxCorpusCodeUnits,
      maxNormalizationWorkCodeUnits,
    });
    if (inspectedRaw.length !== raw.length) scope.truncated = true;
    this.pdfTextScopeBuilds++;
    return {
      scope,
      index: createTextQuoteIndex(scope, this.effectiveLocale, { maxMatches: VIEWER_SEARCH_MATCH_LIMIT }),
      locale: this.effectiveLocale,
      sourceText: raw.length <= TEXT_QUOTE_LIMITS.maxNodeCodeUnits ? raw : undefined,
      sourceWorkCodeUnits: Math.min(
        raw.length,
        TEXT_QUOTE_LIMITS.maxNodeCodeUnits,
        maxNormalizationWorkCodeUnits,
      ),
    };
  }

  private rawPageTextIndex(
    pageNumber: number,
    raw: string,
    maxCorpusCodeUnits = TEXT_QUOTE_LIMITS.maxCorpusCodeUnits,
    maxNormalizationWorkCodeUnits = TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits,
    truncated = this.pageTextTruncated.has(pageNumber),
  ): PdfPageTextIndex {
    const fullLimits = maxCorpusCodeUnits === TEXT_QUOTE_LIMITS.maxCorpusCodeUnits
      && maxNormalizationWorkCodeUnits === TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits;
    const cacheable = fullLimits && raw.length <= TEXT_QUOTE_LIMITS.maxNodeCodeUnits;
    const cached = this.pageSearchIndexes.get(pageNumber);
    if (
      cacheable
      && cached
      && cached.locale === this.effectiveLocale
      && cached.sourceText === raw
    ) {
      this.pageSearchIndexes.delete(pageNumber);
      this.pageSearchIndexes.set(pageNumber, cached);
      return cached;
    }
    const created = this.createRawPageTextIndex(raw, maxCorpusCodeUnits, maxNormalizationWorkCodeUnits);
    if (truncated) created.scope.truncated = true;
    if (cacheable) {
      this.pageSearchIndexes.set(pageNumber, created);
      if (this.pageSearchIndexes.size > PAGE_SEARCH_INDEX_CACHE_LIMIT) {
        const oldest = this.pageSearchIndexes.keys().next().value;
        if (oldest !== undefined) this.pageSearchIndexes.delete(oldest);
      }
    }
    return created;
  }

  private buildMountedPageScope(container: HTMLElement): TextQuoteScope {
    const items: Array<{
      text: string;
      element: HTMLElement;
      node: Text;
      joinBefore: boolean;
    }> = [];
    const doc = container.ownerDocument;
    const showAll = doc.defaultView?.NodeFilter.SHOW_ALL ?? 0xffffffff;
    const textNodeType = doc.defaultView?.Node.TEXT_NODE ?? 3;
    const walker = doc.createTreeWalker(container, showAll);
    const textRunOwners = new WeakMap<Node, HTMLElement | null>();
    textRunOwners.set(container, null);
    let traversed = 0;
    let traversalTruncated = false;
    let previousRun: HTMLElement | null = null;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      traversed++;
      if (traversed > TEXT_QUOTE_LIMITS.maxTraversalNodes) {
        traversalTruncated = true;
        break;
      }
      const parentRun = node.parentNode ? textRunOwners.get(node.parentNode) ?? null : null;
      const run = node.nodeType === 1 && (node as Element).localName === 'span'
        ? parentRun ?? node as HTMLElement
        : parentRun;
      textRunOwners.set(node, run);
      if (node.nodeType !== textNodeType) continue;
      const textNode = node as Text;
      // The walker is rooted at an element, so every text node it yields has an element parent.
      const element = textNode.parentElement!;
      items.push({
        text: textNode.data,
        element,
        node: textNode,
        // Text descendants within one pdf.js run concatenate exactly. A new positioned span needs
        // the synthetic reading-order space that scopeFromItems traditionally supplies.
        joinBefore: items.length === 0 || run !== previousRun,
      });
      previousRun = run;
    }
    const scope = scopeFromItems(items);
    if (traversalTruncated) scope.truncated = true;
    this.pdfTextScopeBuilds++;
    return scope;
  }

  /** Null only while the page has no mounted text layer. */
  private mountedPageTextIndex(pageNumber: number): PdfPageTextIndex | null {
    const container = this.textLayerContainers.get(pageNumber);
    if (!container) return null;
    const cached = this.mountedPageTextIndexes.get(pageNumber);
    if (
      cached
      && cached.container === container
      && cached.locale === this.effectiveLocale
      && !cached.mappingDirty
    ) return cached;
    const scope = this.buildMountedPageScope(container);
    if (
      cached
      && cached.container === container
      && cached.locale === this.effectiveLocale
      && cached.index.rebindScope(scope)
    ) {
      cached.scope = scope;
      cached.mappingDirty = false;
      return cached;
    }
    const created: PdfPageTextIndex = {
      scope,
      index: createTextQuoteIndex(scope, this.effectiveLocale, { maxMatches: VIEWER_SEARCH_MATCH_LIMIT }),
      locale: this.effectiveLocale,
      sourceWorkCodeUnits: scope.text.length,
      container,
      mappingDirty: false,
    };
    this.mountedPageTextIndexes.set(pageNumber, created);
    return created;
  }

  /** @internal Focused-test seam for one-scope-per-content-generation verification. */
  protected pdfTextScopeBuildCount(): number {
    return this.pdfTextScopeBuilds;
  }

  /** @internal Focused-test seam for occurrence-index reuse on one mounted page. */
  protected pdfTextQuoteScanCount(pageNumber: number): number {
    return this.mountedPageTextIndexes.get(pageNumber)?.index.scanCount ?? 0;
  }

  /** Case-insensitive substring search over every page's text (via `getPageText()`). Matches use
   *  the shared bounded text-quote index's normalized coordinate space, never touching
   *  `highlights` -- painting is a self-contained overlay
   *  scoped to search only (see `paintSearchMatches()`). An empty/whitespace-only query behaves like
   *  `clearSearch()` and resolves `0`. Queries are capped at 4,096 code units, a pass at 1,000
   *  pages/1,000,000 corpus code units/4,000,000 search code units, and retained matches at 10,000;
   *  `lr-search-change.detail.matchCountExact=false` identifies that return as a lower bound. A
   *  `src`/`data`/`workerSrc` assigned before or during the scan retires the document it started on:
   *  the call then resolves `0` without publishing results for it. */
  async search(query: string): Promise<number> {
    // A removed viewer keeps its loaded state until its teardown runs, but answers for nothing.
    if (this.detached.scheduled) return 0;
    // `lang` can change without a Lit property update; validate against a fresh effective locale
    // before the unloaded/empty branches so locale-fold expansion still reports inexact rejection.
    invalidateLyraLocaleCache(this);
    const generation = ++this.searchGeneration;
    this.searchState.query = query;
    this.clearSearchPaint();
    if (!boundedViewerSearchQuery(query, this.effectiveLocale).accepted) {
      this.searchState.publish(undefined, false);
      return 0;
    }
    const trimmedQuery = query.trim();
    // A `src`/`data`/`workerSrc` assigned in this task retires the loaded document before its
    // update runs; the outgoing document must not answer, nor its remembered page text.
    const ready = this.currentDocument();
    if (!ready || !trimmedQuery) {
      this.searchState.publish();
      return 0;
    }
    const stale = (): boolean => this.currentDocument() !== ready;
    const { pageCount } = ready;
    const matches: PdfSearchMatch[] = [];
    let matchCountExact = true;
    let remainingCorpus = TEXT_QUOTE_LIMITS.maxCorpusCodeUnits;
    let remainingNormalizationWork = TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits;
    const searchBudget: TextQuoteWorkBudget = {
      remainingCodeUnits: TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits,
    };
    const inspectedPages = Math.min(pageCount, MAX_SEARCH_PAGES);
    if (pageCount > inspectedPages) matchCountExact = false;
    for (let page = 1; page <= inspectedPages; page++) {
      if (generation !== this.searchGeneration) return this.searchMatches.length;
      if (stale()) return 0;
      if (remainingCorpus <= 0 || remainingNormalizationWork <= 0 || searchBudget.remainingCodeUnits <= 0) {
        matchCountExact = false;
        break;
      }
      let raw: string;
      let pageTruncated: boolean;
      const remembered = this.searchCorpus.get(page);
      if (remembered) {
        raw = remembered.text;
        pageTruncated = remembered.truncated;
      } else {
        try {
          raw = await this.getPageText(page);
        } catch {
          matchCountExact = false;
          continue;
        }
        pageTruncated = this.pageTextTruncated.has(page);
        // A replacement document empties the corpus; late text of the old one must not refill it.
        if (
          !stale() && generation === this.searchGeneration
          && this.searchCorpusCodeUnits + raw.length <= TEXT_QUOTE_LIMITS.maxCorpusCodeUnits
        ) {
          this.searchCorpus.set(page, { text: raw, truncated: pageTruncated });
          this.searchCorpusCodeUnits += raw.length;
        }
      }
      if (generation !== this.searchGeneration) return this.searchMatches.length;
      if (stale()) return 0;
      const fullPageFits = raw.length <= remainingNormalizationWork;
      const pageIndex = this.rawPageTextIndex(
        page,
        raw,
        Math.min(remainingCorpus, TEXT_QUOTE_LIMITS.maxCorpusCodeUnits),
        Math.min(remainingNormalizationWork, TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits),
        pageTruncated,
      );
      remainingCorpus -= pageIndex.scope.text.length;
      remainingNormalizationWork -= pageIndex.sourceWorkCodeUnits;
      const pageMatches = pageIndex.index.search(trimmedQuery, searchBudget);
      if (!pageMatches.matchCountExact) matchCountExact = false;
      const retainedBeforePage = matches.length;
      for (const match of pageMatches) {
        if (matches.length >= VIEWER_SEARCH_MATCH_LIMIT) {
          matchCountExact = false;
          break;
        }
        matches.push({ page, start: match.start, length: match.end - match.start });
      }
      if (matches.length >= VIEWER_SEARCH_MATCH_LIMIT && pageMatches.length > 0) {
        // Keep scanning only while the exact boundary remains plausible. A retained match beyond
        // the global cap proves the public count is a lower bound immediately.
        const retainedOnPage = matches.length - retainedBeforePage;
        if (pageMatches.length > retainedOnPage) {
          matchCountExact = false;
          break;
        }
      }
      if (!fullPageFits || pageIndex.scope.truncated || !pageMatches.scanComplete) {
        matchCountExact = false;
        break;
      }
    }
    if (generation !== this.searchGeneration) return this.searchMatches.length;
    if (stale()) return 0;
    if (!this.searchState.publish(matches, matchCountExact)) return 0;
    if (this.searchActiveIndex >= 0) await this.focusSearchMatch(this.searchActiveIndex);
    return matches.length;
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchNext(): Promise<boolean> {
    return this.stepSearch(1);
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    return this.stepSearch(-1);
  }

  private async stepSearch(direction: 1 | -1): Promise<boolean> {
    const ready = this.currentDocument();
    if (!ready || !this.searchState.step(direction)) return false;
    await this.focusSearchMatch(this.searchActiveIndex);
    return this.currentDocument() === ready;
  }

  /** Clears the query, matches, and any painted marks, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    this.resetSearchState();
    this.clearSearchPaint();
    this.searchState.emit();
  }

  private resetSearchState(): void {
    this.searchGeneration++;
    this.searchState.reset();
  }

  private async focusSearchMatch(index: number): Promise<void> {
    const match = this.searchMatches[index];
    if (!match) return;
    const generation = this.searchGeneration;
    const ready = this.currentDocument();
    const current = (): boolean => generation === this.searchGeneration && this.currentDocument() === ready;
    if (!(await this.goToPage(match.page)) || !current()) return;
    // Wait for an in-flight text-layer render for the target page, if any, so the very first paint
    // attempt lands on real content instead of an empty container -- the renderTextLayer() hook below
    // re-paints anyway once ready, but this avoids a needless empty-container round-trip.
    await this.textLayerReadyPromises.get(match.page);
    if (current()) this.repaintMountedSearchPages(match.page);
  }

  /** Repaints every mounted page around the active match: the previous active mark may sit on
   *  another mounted page, and the shared mark budget must go to the active page first. */
  private repaintMountedSearchPages(priority: number): void {
    this.clearSearchPaint();
    const pages = this.searchMatchPages();
    if (pages.has(priority)) this.paintSearchMatches(priority);
    for (const page of this.textLayerContainers.keys()) {
      if (page !== priority && pages.has(page)) this.paintSearchMatches(page);
    }
  }

  /** Unwraps every painted `<mark part="search-match">` back into plain text, across every mounted
   *  page's text-layer container (or just `container` when given, for a single-page repaint). */
  private clearSearchPaint(container?: HTMLElement): void {
    const containers: Iterable<HTMLElement> = container ? [container] : this.textLayerContainers.values();
    for (const target of containers) {
      target.querySelectorAll('mark[part~="search-match"]').forEach((mark) => {
        unwrapTextMark(mark as HTMLElement);
      });
      for (const cached of this.mountedPageTextIndexes.values()) {
        if (cached.container === target) cached.mappingDirty = true;
      }
    }
  }

  /** Resolves a bounded active-centred window against the mounted page's shared text scope and
   *  wraps each search match's normalized-offset range in a
   *  `<mark part="search-match">` (`search-match-active` added for the current match). A page whose
   *  text layer hasn't mounted yet (out of the virtualized render window) is silently skipped --
   *  painting resumes the next time that page's text layer finishes rendering, via the hook in
   *  `renderTextLayer()`. */
  private paintSearchMatches(page: number): void {
    const container = this.textLayerContainers.get(page);
    if (!container) return;
    this.clearSearchPaint(container);
    const count = Math.min(this.searchMatches.length, MAX_PAINTED_SEARCH_MATCHES);
    const half = MAX_PAINTED_SEARCH_MATCHES >> 1;
    const centre = this.searchActiveIndex < 0 ? 0 : this.searchActiveIndex;
    const start = Math.max(0, Math.min(centre - half, this.searchMatches.length - count));
    const pageMatches: Array<{ match: PdfSearchMatch; matchIndex: number }> = [];
    for (let matchIndex = start; matchIndex < start + count; matchIndex++) {
      const match = this.searchMatches[matchIndex];
      if (match?.page === page) pageMatches.push({ match, matchIndex });
    }
    if (pageMatches.length === 0) return;
    const active = pageMatches.find(({ matchIndex }) => matchIndex === this.searchActiveIndex);
    const nonOverlapping: typeof pageMatches = [];
    for (const candidate of active
      ? [active, ...pageMatches.filter((entry) => entry !== active)]
      : pageMatches) {
      const candidateEnd = candidate.match.start + candidate.match.length;
      if (nonOverlapping.some(({ match }) =>
        candidate.match.start < match.start + match.length && match.start < candidateEnd)) continue;
      nonOverlapping.push(candidate);
    }
    const mounted = this.mountedPageTextIndex(page)!; // the page's text layer is mounted
    const materialized = rangesFromTextQuoteMatches(
      mounted.scope,
      nonOverlapping.map(({ match }) => ({
        start: match.start,
        end: match.start + match.length,
      })),
    );
    const ranges: Array<{ matchIndex: number; match: PdfSearchMatch; range: Range }> = [];
    for (let position = 0; position < nonOverlapping.length; position++) {
      const { match, matchIndex } = nonOverlapping[position]!;
      const range = materialized[position];
      if (range) ranges.push({ matchIndex, match, range });
    }
    ranges.sort((a, b) => b.match.start - a.match.start);
    const budget: TextMarkPaintBudget = {
      traversalNodes: TEXT_QUOTE_LIMITS.maxTraversalNodes,
      codeUnits: TEXT_QUOTE_LIMITS.maxCorpusCodeUnits,
      marks: this.remainingSearchMarkBudget(container),
    };
    let painted = false;
    for (const { matchIndex, range } of ranges) {
      const part = matchIndex === this.searchActiveIndex
        ? 'search-match search-match-active'
        : 'search-match';
      if (wrapPdfSearchRange(range, part, budget).length > 0) painted = true;
    }
    if (painted) mounted.mappingDirty = true;
  }

  private remainingSearchMarkBudget(except: HTMLElement): number {
    let remaining = MAX_PAINTED_SEARCH_MARKS;
    for (const container of this.textLayerContainers.values()) {
      if (container === except) continue;
      const count = container.querySelectorAll('mark[part~="search-match"]').length;
      remaining -= Math.min(remaining, count);
      if (remaining <= 0) return 0;
    }
    return remaining;
  }

  // -- highlight painting --------------------------------------------------------------------------------

  private highlightResolutionQueued = false;

  /** Coalesces the highlight re-resolution of pages whose text layers mount in the same task. */
  private scheduleMountedHighlightResolution(): void {
    if (this.highlightResolutionQueued) return;
    this.highlightResolutionQueued = true;
    queueMicrotask(() => {
      this.highlightResolutionQueued = false;
      if (this.isConnected) this.resolveMountedPageHighlights();
    });
  }

  private matchPagesCache?: { matches: readonly PdfSearchMatch[]; pages: ReadonlySet<number> };

  /** Pages holding at least one search match, derived once per match list. */
  private searchMatchPages(): ReadonlySet<number> {
    const matches = this.searchMatches;
    if (this.matchPagesCache?.matches !== matches) {
      this.matchPagesCache = { matches, pages: new Set(matches.map((match) => match.page)) };
    }
    return this.matchPagesCache.pages;
  }

  private resolveMountedPageHighlights(): void {
    const candidates = prioritizedHighlightCandidates(this.highlights, this.activeHighlightId);
    const pages = [...this.pageCanvases.keys()]
      .filter((pageNumber) => this.textLayerContainers.has(pageNumber))
      .sort((left, right) => left - right);
    const active = this.activeHighlightId
      ? candidates.find((highlight) => highlight.id === this.activeHighlightId)
      : undefined;
    const activePage = active?.anchor.kind === 'page'
      ? active.anchor.page
      : active?.anchor.kind === 'region'
        ? active.anchor.page ?? this.page
        : active?.anchor.kind === 'text-quote'
          ? active.anchor.page
          : undefined;
    if (activePage !== undefined) {
      pages.sort((left, right) =>
        Number(right === activePage) - Number(left === activePage));
    }
    for (const layer of this.pageHighlightLayerElements.values()) layer.items = [];
    this.pageHighlightItems.clear();
    const results = new Map<number, HighlightLayerItem[]>();
    for (const pageNumber of pages) results.set(pageNumber, []);
    const textIndexes = new Map<number, PdfPageTextIndex>();
    const searchPaintPages = new Set<number>();
    const budget: PdfHighlightPaintBudget = {
      work: { remainingCodeUnits: TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits },
      remainingResolutionAttempts: MAX_HIGHLIGHT_RESOLUTION_ATTEMPTS,
      remainingItems: VIEWER_PAINTED_HIGHLIGHT_LIMIT,
      remainingRects: MAX_HIGHLIGHT_RECTS,
    };
    interface ResolutionOption {
      pageNumber: number;
      pageRect: DOMRect;
      textIndex?: PdfPageTextIndex;
      match?: TextQuoteMatch;
      range?: Range | null;
    }
    const plans: Array<{ highlight: LyraHighlight; options: ResolutionOption[] }> = [];
    const textOptionsByPage = new Map<number, ResolutionOption[]>();
    const pageRects = new Map<number, DOMRect>();
    for (const highlight of candidates) {
      const options: ResolutionOption[] = [];
      for (const pageNumber of this.mountedPagesForHighlight(highlight.anchor, pages)) {
        const container = this.textLayerContainers.get(pageNumber);
        const canvas = this.pageCanvases.get(pageNumber);
        if (!container || !canvas || this.loadState.kind !== 'ready') continue;
        let pageRect = pageRects.get(pageNumber);
        if (!pageRect) {
          pageRect = canvas.getBoundingClientRect();
          pageRects.set(pageNumber, pageRect);
        }
        if (highlight.anchor.kind === 'text-quote') {
          if (budget.remainingResolutionAttempts <= 0) break;
          if (!textIndexes.has(pageNumber)) {
            if (container.querySelector('mark[part~="search-match"]')) {
              searchPaintPages.add(pageNumber);
              this.clearSearchPaint(container);
            }
            textIndexes.set(pageNumber, this.mountedPageTextIndex(pageNumber)!); // container checked above
          }
          const textIndex = textIndexes.get(pageNumber)!;
          budget.remainingResolutionAttempts--;
          const match = textIndex.index.resolve(highlight.anchor, budget.work);
          if (!match) continue;
          const option = { pageNumber, pageRect, textIndex, match };
          options.push(option);
          const pageOptions = textOptionsByPage.get(pageNumber) ?? [];
          pageOptions.push(option);
          textOptionsByPage.set(pageNumber, pageOptions);
          continue;
        }
        options.push({ pageNumber, pageRect });
      }
      plans.push({ highlight, options });
    }
    // Scope provenance can include a full one-million-code-unit snapshot. Validate it once per
    // mounted page, then materialize every admitted candidate for that page as one synchronous
    // batch instead of multiplying the comparison by the 1,000-candidate admission ceiling.
    for (const [pageNumber, options] of textOptionsByPage) {
      const textIndex = textIndexes.get(pageNumber)!; // every planned page indexed its text above
      const ranges = rangesFromTextQuoteMatches(
        textIndex.scope,
        options.map(({ match }) => match),
      );
      for (let position = 0; position < options.length; position++) {
        options[position]!.range = ranges[position] ?? null;
      }
    }
    candidateLoop: for (const { highlight, options } of plans) {
      if (budget.remainingItems <= 0 || budget.remainingRects <= 0) break;
      for (const { pageNumber, pageRect, range } of options) {
        const rects = this.resolveHighlightRectsForPage(
          highlight.anchor,
          pageNumber,
          pageRect,
          budget,
          range,
        );
        if (rects.length === 0) continue;
        results.get(pageNumber)!.push({
          id: highlight.id,
          rects,
          label: highlight.label,
          tone: highlight.tone,
        });
        budget.remainingItems--;
        // One host highlight is one globally admitted item. A page-less quote searches mounted
        // pages in order and stops at its first exact resolution instead of consuming one slot per
        // page or letting page-one ordinary work starve the active candidate's later page.
        continue candidateLoop;
      }
    }
    for (const [pageNumber, pageItems] of results) {
      this.pageHighlightItems.set(pageNumber, pageItems);
      const layer = this.pageHighlightLayerElements.get(pageNumber);
      if (layer) layer.items = pageItems;
    }
    const searchPage = this.activeSearchPage();
    if (searchPage !== undefined && searchPaintPages.has(searchPage)) this.repaintMountedSearchPages(searchPage);
    else for (const pageNumber of searchPaintPages) this.paintSearchMatches(pageNumber);
  }

  private activeSearchPage(): number | undefined {
    return this.searchMatches[this.searchActiveIndex]?.page;
  }

  private *mountedPagesForHighlight(
    anchor: LyraAnchor,
    mountedPages: readonly number[],
  ): Generator<number> {
    const addressedPage = anchor.kind === 'page'
      ? anchor.page
      : anchor.kind === 'region'
        ? anchor.page ?? this.page
        : anchor.kind === 'text-quote'
          ? anchor.page
          : undefined;
    if (addressedPage !== undefined) {
      if (mountedPages.includes(addressedPage)) yield addressedPage;
      return;
    }
    if (anchor.kind === 'text-quote') {
      for (const pageNumber of mountedPages) yield pageNumber;
    }
  }

  private resolveHighlightRectsForPage(
    anchor: LyraAnchor,
    pageNumber: number,
    pageRect: DOMRect,
    budget: PdfHighlightPaintBudget,
    range?: Range | null,
  ): { x: number; y: number; width: number; height: number }[] {
    if (anchor.kind === 'page' && anchor.page === pageNumber) {
      if (budget.remainingRects <= 0) return [];
      budget.remainingRects--;
      return [{ x: 0, y: 0, width: 100, height: 100 }];
    }
    if (anchor.kind === 'region' && (anchor.page ?? pageNumber) === pageNumber) {
      const rect = sanitizePercentRect(anchor.rect);
      if (!rect || budget.remainingRects <= 0) return [];
      budget.remainingRects--;
      return [rect];
    }
    if (
      anchor.kind === 'text-quote'
      && range
      && (anchor.page == null || anchor.page === pageNumber)
    ) {
      if (!(pageRect.width > 0) || !(pageRect.height > 0)) return [];
      const rects: { x: number; y: number; width: number; height: number }[] = [];
      for (const rect of range.getClientRects()) {
        // Enumerate at most one past the remaining ceiling so a logical highlight is either exact
        // or omitted; never return a visually misleading prefix of its rectangles.
        if (rects.length >= budget.remainingRects) return [];
        rects.push({
          x: ((rect.left - pageRect.left) / pageRect.width) * 100,
          y: ((rect.top - pageRect.top) / pageRect.height) * 100,
          width: (rect.width / pageRect.width) * 100,
          height: (rect.height / pageRect.height) * 100,
        });
      }
      budget.remainingRects -= rects.length;
      return rects;
    }
    return [];
  }

  private highlightLayerRef(pageNumber: number): (element: Element | undefined) => void {
    let callback = this.highlightLayerRefs.get(pageNumber);
    if (!callback) {
      callback = (element) => {
        if (!element) {
          this.pageHighlightLayerElements.delete(pageNumber);
          this.pageHighlightItems.delete(pageNumber);
          this.highlightLayerRefs.delete(pageNumber);
          return;
        }
        const layer = element as LyraHighlightLayer;
        this.pageHighlightLayerElements.set(pageNumber, layer);
        layer.items = this.pageHighlightItems.get(pageNumber) ?? [];
        layer.activeHighlightId = this.activeHighlightId;
        const canvas = this.pageCanvases.get(pageNumber);
        if (canvas?.style.width) {
          layer.style.width = canvas.style.width;
          layer.style.height = canvas.style.height;
        }
      };
      this.highlightLayerRefs.set(pageNumber, callback);
    }
    return callback;
  }

  /** Pointer-activation hit-test for a page's painted highlights -- see the class doc for why this
   *  exists instead of relying on the highlight layer's own click handling. */
  private onPageClick(pageNumber: number, e: MouseEvent): void {
    const canvas = this.pageCanvases.get(pageNumber);
    const selection = canvas?.ownerDocument.defaultView?.getSelection();
    if (selection && !selection.isCollapsed) return;
    // Text runs live in the page list's shadow root, where the document selection alone can read
    // as collapsed (WebKit) during an active drag-selection.
    const base = this.shadowRoot?.querySelector('[part="base"]');
    if (base && hasExpandedTextSelection(base, this.selectionShadowRoots(base))) return;
    // Form controls and a drawing surface own their own clicks.
    const own = e.composedPath().some((node) => isElementNode(node) && /\b(form-layer|annotation-surface)\b/.test(node.getAttribute('part') ?? ''));
    if (own) return;
    if (canvas && this.activateAnnotationAt(pageNumber, canvas, e)) return;
    const items = this.pageHighlightItems.get(pageNumber);
    if (!canvas || !items || items.length === 0) return;
    const pageRect = canvas.getBoundingClientRect();
    if (!(pageRect.width > 0 && pageRect.height > 0)) return;
    const xPct = ((e.clientX - pageRect.left) / pageRect.width) * 100;
    const yPct = ((e.clientY - pageRect.top) / pageRect.height) * 100;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i];
      if (!item) continue; // safe: counted loop over items — never undefined in-bounds
      const hit = item.rects.some(
        (rect) => xPct >= rect.x && xPct <= rect.x + rect.width && yPct >= rect.y && yPct <= rect.y + rect.height,
      );
      if (hit) {
        this.emit('lr-highlight-activate', { highlightId: item.id });
        return;
      }
    }
  }

  /** `<lr-highlight-layer>`'s own `lr-highlight-activate` (bubbles + composed by default -- see
   *  `LyraElement.emit()`) fires directly on it for a click that lands squarely on its own
   *  rect-target (rare -- the text layer sitting on top normally intercepts a direct pointer click
   *  first, see `onPageClick`'s class-doc rationale) and for Enter/Space keyboard activation, which
   *  reaches the layer's own roving-tabindex rects directly since z-stacking doesn't affect tab
   *  order. Left unstopped, that raw event keeps bubbling right past this viewer under the very same
   *  public event name `onPageClick` above also emits -- reaching any consumer listening on
   *  `<lr-pdf-viewer>` as an undocumented duplicate. Stop it here and re-emit the viewer's own single
   *  copy instead, so exactly one `lr-highlight-activate` -- always originating from the viewer
   *  itself -- reaches consumers regardless of activation path. */
  private onHighlightLayerActivate = (event: LyraHighlightLayerEventMap['lr-highlight-activate']): void => {
    event.stopPropagation();
    this.emit('lr-highlight-activate', event.detail);
  };

  // -- annotations and forms --------------------------------------------------------------------------

  /** The tool in effect: `select` unless annotating with a known tool. */
  private get effectiveAnnotationTool(): LyraPdfAnnotationTool {
    return this.annotate && isPdfAnnotationTool(this.annotationTool) ? this.annotationTool : 'select';
  }

  private get drawingToolActive(): boolean {
    const tool = this.effectiveAnnotationTool;
    return tool !== 'select' && tool !== 'highlight';
  }

  /** @internal Replaced by tests to observe or fail the lazy annotation runtime. */
  private loadAnnotationRuntime: () => Promise<PdfAnnotationRuntime> = () => import('./pdf-annotation-runtime.js');

  private ensureAnnotationRuntime(): void {
    if (!(this.annotate || this.forms || this._annotations.length > 0)) return;
    if (this.annotationRuntimeState !== 'idle') return;
    this.annotationRuntimeState = 'loading';
    let attempt: Promise<PdfAnnotationRuntime>;
    try {
      attempt = Promise.resolve(this.loadAnnotationRuntime());
    } catch (error) {
      attempt = Promise.reject(error);
    }
    void attempt.then((runtime) => {
      if (typeof runtime?.renderAnnotationLayer !== 'function' || typeof runtime.PdfDrawingController !== 'function') {
        throw new TypeError('Invalid annotation runtime.');
      }
      this.annotationRuntime = runtime;
      this.drawingController = new runtime.PdfDrawingController({
        tool: () => this.annotate ? this.effectiveAnnotationTool : 'select',
        geometry: (page) => this.currentDocument() ? this.pageGeometries.get(page) : undefined,
        commitInk: (page, stroke) => this.createAnnotation({ kind: 'ink', page, strokes: [stroke] }),
        commitRect: (page, rect) => this.createAnnotation({ kind: 'rect', page, rect }),
        placeNote: (page, point) => this.openCommentEditor({ page, point }),
        placeSignature: (page, point) => this.openSignatureDialog(page, runtime.signatureRectAt(point), undefined),
      });
      this.annotationRuntimeState = 'ready';
      if (this.forms) this.rerenderMountedPages();
      this.requestUpdate();
      this.refreshPageRows();
    }).catch(() => {
      this.annotationRuntimeState = 'failed';
      this.requestUpdate();
      if (this.isConnected && (this.annotate || this.forms || this._annotations.length)) {
        this.announcements.announcePolite(this.localize('pdfViewerAnnotationsUnavailable'));
      }
    });
  }

  private rerenderMountedPages(): void {
    for (const [pageNumber, canvas] of this.pageCanvases) void this.renderPage(pageNumber, canvas);
  }

  /** Page rows render through `lr-virtual-list`'s stable `renderItem`, so they repaint only on request.
   *  The request names `renderItem`: an unnamed one says the source changed and drops every measured
   *  page height, which stacks the pages over each other until they are measured again. */
  private refreshPageRows(): void {
    this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'))?.requestUpdate('renderItem');
  }

  /** Drops every per-document annotation and form artifact; host data (`annotations`,
   *  `formValues`) is kept, undo history is not, since it describes the previous document. */
  private resetAnnotationDocumentState(): void {
    this.drawingController?.reset();
    this.pageGeometries.clear();
    this.pageFormFields.clear();
    this.radioGroups.clear();
    this.radioGroupDocument++;
    this.annotationHistory = [];
    this.annotationHistoryIndex = 0;
    this.lastTextSelection = undefined;
    this.commentEditor = undefined;
    this.closeSignatureRequest();
  }

  private annotationsOnPage(page: number): readonly LyraPdfAnnotation[] {
    return this._annotations.filter((annotation) => annotation.page === page);
  }

  private annotationKindLabel(kind: LyraPdfAnnotationKind): string {
    return this.localize(ANNOTATION_KIND_KEYS[kind]);
  }

  private createAnnotation(fields: Omit<LyraPdfAnnotation, 'id'>, image?: string): boolean {
    const annotation = snapshotPdfAnnotation({ ...fields, id: createPdfAnnotationId() });
    return annotation ? this.requestAnnotation({ action: 'create', annotation }, 'user', image) : false;
  }

  /** Requests removal of the annotation with `id`. Returns whether the viewer committed it (`false`
   *  for an unknown id or a prevented `lr-annotation-delete`). */
  deleteAnnotation(id: string): boolean {
    const annotation = this._annotations.find((candidate) => candidate.id === id);
    return annotation ? this.requestAnnotation({ action: 'delete', annotation }, 'user') : false;
  }

  /** Reverts the latest committed annotation change through the matching request event. Returns
   *  whether it was committed; `false` with nothing to undo or when the request was prevented. */
  undo(): boolean {
    const operation = this.annotationHistory[this.annotationHistoryIndex - 1];
    return operation ? this.requestAnnotation(inverseOperation(operation), 'undo') : false;
  }

  /** Re-applies the latest undone change through the matching request event. */
  redo(): boolean {
    const operation = this.annotationHistory[this.annotationHistoryIndex];
    return operation ? this.requestAnnotation(operation, 'redo') : false;
  }

  private requestAnnotation(operation: PdfAnnotationOperation, source: LyraPdfAnnotationRequestSource, image?: string): boolean {
    let committed = false;
    const documentSource = this.documentSource;
    const workerSrc = this.workerSrc;
    const commit = (): void => {
      if (documentSource === this.documentSource && workerSrc === this.workerSrc) {
        committed = this.commitAnnotation(operation, source);
      }
    };
    const guard = this.annotationGuard;
    switch (operation.action) {
      case 'create':
        requestThenCommit({
          requestDetail: Object.freeze(image ? { annotation: operation.annotation, source, image } : { annotation: operation.annotation, source }),
          emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-annotation-create', detail, init),
          commit,
          guard,
        });
        break;
      case 'update':
        requestThenCommit({
          requestDetail: Object.freeze({ annotation: operation.annotation, previous: operation.previous, source }),
          emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-annotation-update', detail, init),
          commit,
          guard,
        });
        break;
      case 'delete':
        requestThenCommit({
          requestDetail: Object.freeze({ annotation: operation.annotation, source }),
          emitRequest: (detail, init: { cancelable: true }) => this.emit('lr-annotation-delete', detail, init),
          commit,
          guard,
        });
        break;
    }
    return committed;
  }

  private commitAnnotation(operation: PdfAnnotationOperation, source: LyraPdfAnnotationRequestSource): boolean {
    const current = this._annotations;
    const index = current.findIndex((annotation) => annotation.id === operation.annotation.id);
    let next: readonly LyraPdfAnnotation[];
    if (operation.action === 'create') {
      if (index >= 0) return false;
      if (current.length >= PDF_ANNOTATION_LIMITS.annotations) {
        if (this.isConnected) {
          this.announcements.announcePolite(this.localize('pdfViewerAnnotationLimit', undefined, {
            count: getNumberFormat(this.effectiveLocale).format(PDF_ANNOTATION_LIMITS.annotations),
          }));
        }
        return false;
      }
      const inserted = [...current];
      inserted.splice(operation.index ?? current.length, 0, operation.annotation);
      next = Object.freeze(inserted);
    } else {
      if (index < 0) return false;
      next = operation.action === 'delete'
        ? Object.freeze(current.filter((_, at) => at !== index))
        : Object.freeze(current.map((annotation, at) => at === index ? operation.annotation : annotation));
    }
    this._annotations = next;
    this.annotationsSource = next;
    this.requestUpdate('annotations', current);
    if (source === 'user') {
      const history = this.annotationHistory.slice(0, this.annotationHistoryIndex);
      history.push(operation.action === 'delete' ? { ...operation, index } : operation);
      this.annotationHistory = history.slice(-PDF_ANNOTATION_LIMITS.history);
      this.annotationHistoryIndex = this.annotationHistory.length;
    } else if (source === 'undo') {
      this.annotationHistoryIndex = Math.max(0, this.annotationHistoryIndex - 1);
    } else {
      this.annotationHistoryIndex = Math.min(this.annotationHistory.length, this.annotationHistoryIndex + 1);
    }
    const clearsActive = operation.action === 'delete' && this.activeAnnotationId === operation.annotation.id;
    if (clearsActive) this.activeAnnotationId = null;
    this.emit('lr-annotation-change', Object.freeze({ annotations: next, action: operation.action, annotation: operation.annotation, source }));
    if (clearsActive) this.emit('lr-annotation-activate', { annotationId: null });
    if (this.isConnected) {
      const key = source === 'undo' ? 'pdfViewerAnnotationUndone'
        : source === 'redo' ? 'pdfViewerAnnotationRedone'
          : operation.action === 'create' ? 'pdfViewerAnnotationAdded'
            : operation.action === 'delete' ? 'pdfViewerAnnotationRemoved' : 'pdfViewerAnnotationUpdated';
      this.announcements.announcePolite(this.localize(key));
    }
    this.refreshPageRows();
    return true;
  }

  private activateAnnotation(id: string | null): void {
    this.activeAnnotationId = id;
    if (id !== null) this.focusedAnnotationId = id;
    this.emit('lr-annotation-activate', { annotationId: id });
  }

  // highlight -----------------------------------------------------------------------------------------

  /** Turns a text-layer range into one highlight per page it covers. */
  private highlightRange(range: Range, text: string): boolean {
    const runtime = this.annotationRuntime;
    if (!runtime || range.collapsed) return false;
    const boxesByPage = new Map<number, { x: number; y: number; width: number; height: number }[]>();
    const containerBoxes = [...this.textLayerContainers].map(([page, container]) => ({ page, box: container.getBoundingClientRect() }));
    for (const rect of Array.from(range.getClientRects())) {
      if (rect.width < 1 || rect.height < 1) continue;
      const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
      const owner = containerBoxes.find(({ box }) => cx >= box.left && cx <= box.right && cy >= box.top && cy <= box.bottom);
      const geometry = owner && this.pageGeometries.get(owner.page);
      if (!owner || !geometry || !(owner.box.width > 0 && owner.box.height > 0)) continue;
      const sx = geometry.width / owner.box.width, sy = geometry.height / owner.box.height;
      const boxes = boxesByPage.get(owner.page) ?? [];
      boxes.push({ x: (rect.left - owner.box.left) * sx, y: (rect.top - owner.box.top) * sy, width: rect.width * sx, height: rect.height * sy });
      boxesByPage.set(owner.page, boxes);
    }
    let created = false;
    for (const [page, boxes] of boxesByPage) {
      const geometry = this.pageGeometries.get(page)!;
      created = this.createAnnotation({ kind: 'highlight', page, rects: runtime.viewportBoxesToPdfRects(geometry, boxes), text: text.trim() }) || created;
    }
    return created;
  }

  private highlightCurrentSelection = (): void => {
    const range = this.lastTextSelection;
    if (!range || range.collapsed || !this.highlightRange(range, range.toString())) {
      this.announcements.announcePolite(this.localize('pdfViewerNoTextSelected'));
    }
  };

  // comments --------------------------------------------------------------------------------------------

  private commentOpener: HTMLElement | null = null;
  /** Bumped by every open and close, so only the latest one's deferred focus step runs. */
  private commentEditorGeneration = 0;

  private commentEditorElement(): HTMLElement | null {
    return this.shadowRoot?.querySelector<HTMLElement>('[part="comment-editor"]') ?? null;
  }

  private openCommentEditor(target: { page: number; point: LyraPdfPoint } | { id: string }): void {
    if (!this.annotate || !this.currentDocument()) return;
    const active = deepActiveElementIn(this.ownerDocument);
    const editor = this.commentEditorElement();
    // Reopening from inside an open editor keeps the control that first opened it.
    if (!(editor && isElementNode(active) && composedContains(editor, active))) {
      this.commentOpener = isHtmlElement(active) ? active : null;
    }
    this.commentEditor = target;
    const generation = ++this.commentEditorGeneration;
    void this.updateComplete.then(() => {
      if (!this.isConnected || generation !== this.commentEditorGeneration || !this.commentEditor) return;
      this.shadowRoot?.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea')?.focus();
    });
  }

  /** Closes the editor; focus returns to its opener only when the editor itself held focus and
   *  nothing else has taken it by the time the editor is gone. */
  private closeCommentEditor(): void {
    const editor = this.commentEditorElement();
    const active = deepActiveElementIn(this.ownerDocument);
    const hadFocus = Boolean(editor && isElementNode(active) && composedContains(editor, active));
    this.commentEditor = undefined;
    const opener = this.commentOpener;
    this.commentOpener = null;
    const generation = ++this.commentEditorGeneration;
    if (!hadFocus) return;
    void this.updateComplete.then(() => {
      if (!this.isConnected || generation !== this.commentEditorGeneration || this.commentEditor) return;
      const now = deepActiveElementIn(this.ownerDocument);
      if (now && now !== this.ownerDocument.body && !composedContains(this, now)) return;
      if (opener?.isConnected) opener.focus();
      else this.focusAnnotationToolbar();
    });
  }

  private saveComment = (): void => {
    const editor = this.commentEditor;
    const value = this.shadowRoot?.querySelector<HTMLTextAreaElement>('[part="comment-editor"] textarea')?.value ?? '';
    if (!editor || !this.annotate || !this.currentDocument()) return;
    if ('id' in editor) {
      const previous = this._annotations.find((annotation) => annotation.id === editor.id);
      const annotation = previous && snapshotPdfAnnotation({ ...previous, text: value || undefined });
      if (previous && annotation) this.requestAnnotation({ action: 'update', annotation, previous }, 'user');
    } else {
      this.createAnnotation({ kind: 'note', page: editor.page, point: editor.point, text: value });
    }
    this.closeCommentEditor();
  };

  private onCommentKeydown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape' || shouldIgnoreNavigationKey(event)) return;
    event.preventDefault();
    this.closeCommentEditor();
  };

  // signatures ------------------------------------------------------------------------------------------

  private openSignatureDialog(page: number, rect: LyraPdfRect, field: string | undefined, opener?: HTMLElement | null): void {
    const mode = opener ? 'forms' : 'annotate';
    if (this.signatureRequest?.open || !this[mode] || !this.currentDocument()) return;
    const active = opener ?? deepActiveElementIn(this.ownerDocument);
    cancelDeferredFocusReturn(this);
    this.signatureSession++;
    this.signatureDrawn = false;
    this.signatureRequest = { page, rect, field, mode, opener: isHtmlElement(active) ? active : null, open: true };
  }

  private onSignatureChange = (event: Event): void => {
    const pad = event.target as { strokes?: readonly unknown[] } | null;
    this.signatureDrawn = (pad?.strokes?.length ?? 0) > 0;
  };

  private placeSignature = (): void => {
    const request = this.signatureRequest;
    const pad = this.shadowRoot?.querySelector(tag('signature-pad')) as { strokes?: readonly (readonly LyraPdfPoint[])[]; value?: string } | null;
    const strokes = pad?.strokes ?? [];
    if (!request?.open || !this[request.mode] || !this.currentDocument() || !strokes.length) return;
    const image = typeof pad?.value === 'string' && pad.value.startsWith('data:image/png;base64,') ? pad.value : undefined;
    this.createAnnotation({ kind: 'signature', page: request.page, rect: request.rect, strokes, field: request.field }, image);
    this.closeSignatureRequest();
  };

  private cancelSignature = (): void => {
    this.closeSignatureRequest();
  };

  /** Closes the open request's dialog. A dialog that has not rendered open (its lazy module is
   *  still loading) will never report `lr-after-hide`, so that request is settled here; nothing
   *  moved focus into it, so there is no focus to return. */
  private closeSignatureRequest(): void {
    const request = this.signatureRequest;
    if (!request?.open) return;
    // The dialog's own state: one rendered initially open reports no `lr-show`.
    const dialog = this.shadowRoot?.querySelector(tag('dialog')) as (HTMLElement & { open?: boolean; hasUpdated?: boolean }) | null;
    if (dialog?.hasUpdated && dialog.open) {
      this.signatureRequest = { ...request, open: false };
      return;
    }
    this.signatureRequest = undefined;
    this.signatureDrawn = false;
  }

  /** A dismissal the dialog accepted itself (Escape, its close button) ends the request at once:
   *  its buttons stay rendered, but place nothing, while the exit plays. */
  private onSignatureDialogClose(event: Event, session: number): void {
    if (event.target !== event.currentTarget || session !== this.signatureSession || !this.signatureRequest?.open) return;
    this.signatureRequest = { ...this.signatureRequest, open: false };
  }

  private onSignatureDialogAfterHide(event: Event, session: number): void {
    if (event.target !== event.currentTarget || session !== this.signatureSession) return;
    const request = this.signatureRequest;
    this.signatureRequest = undefined;
    this.signatureDrawn = false;
    scheduleDeferredFocusReturn({
      host: this,
      candidates: () => [request?.opener, this.annotationToolbarButtons()[0], this.shadowRoot?.querySelector<HTMLElement>('[part="base"]')],
      stranded: (active) => active === this || this.shadowRoot?.contains(active) === true || active === this.ownerDocument.body,
    });
  }

  // toolbar ---------------------------------------------------------------------------------------------

  private annotationToolbarButtons(): HTMLElement[] {
    return Array.from(this.renderRoot.querySelectorAll<HTMLElement>('[part~="annotation-tool"]'));
  }

  private focusAnnotationToolbar(): void {
    const buttons = this.annotationToolbarButtons();
    (buttons[this.annotationToolbarStop] ?? buttons[0] ?? this.shadowRoot?.querySelector<HTMLElement>('[part="base"]'))?.focus();
  }

  private onAnnotationToolbarKeydown = (event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const buttons = this.annotationToolbarButtons();
    const current = buttons.indexOf(event.target as HTMLElement);
    if (current < 0) return;
    const next = resolveListMove(event, { count: buttons.length, current, orientation: 'horizontal', direction: this.effectiveDirection });
    if (next === null) return;
    event.preventDefault();
    this.annotationToolbarStop = next;
    buttons[next]?.focus();
  };

  private selectAnnotationTool(tool: LyraPdfAnnotationTool, index: number): void {
    this.annotationToolbarStop = index;
    if (this.annotationTool !== tool) this.annotationTool = tool;
  }

  private renderAnnotationToolbar(): TemplateResult | typeof nothing {
    if (this.loadState.kind !== 'ready') return nothing;
    if (this.annotationRuntimeState === 'failed' && (this.annotate || this.forms || this._annotations.length)) {
      return html`<p part="annotation-error">${this.localize('pdfViewerAnnotationsUnavailable')}</p>`;
    }
    if (!this.annotate) return nothing;
    const tool = this.effectiveAnnotationTool;
    const active = this.activeAnnotationId === null ? undefined : this._annotations.find((annotation) => annotation.id === this.activeAnnotationId);
    const ready = this.annotationRuntimeState === 'ready';
    const items: { label: string; pressed?: boolean; disabled: boolean; run: () => void }[] = ANNOTATION_TOOLS.map((candidate, index) => ({
      label: candidate === 'select' ? this.localize('pdfViewerToolSelect') : this.annotationKindLabel(candidate),
      pressed: candidate === tool,
      disabled: false,
      run: () => this.selectAnnotationTool(candidate, index),
    }));
    items.push(
      { label: this.localize('pdfViewerHighlightSelection'), disabled: !ready, run: this.highlightCurrentSelection },
      // A disabled item never runs, so these two run only with an active annotation.
      { label: this.localize('pdfViewerEditComment'), disabled: !active, run: () => this.openCommentEditor({ id: active!.id }) },
      { label: this.localize('pdfViewerDeleteAnnotation'), disabled: !active, run: () => this.deleteAnnotation(active!.id) },
      { label: this.localize('pdfViewerUndo'), disabled: this.annotationHistoryIndex <= 0, run: () => { this.undo(); } },
      { label: this.localize('pdfViewerRedo'), disabled: this.annotationHistoryIndex >= this.annotationHistory.length, run: () => { this.redo(); } },
    );
    const stop = Math.min(this.annotationToolbarStop, items.length - 1);
    return html`<div part="annotation-toolbar" role="toolbar" aria-label=${this.localize('pdfViewerAnnotationTools')} @keydown=${this.onAnnotationToolbarKeydown}>${items.map((item, index) => html`<button
      type="button"
      part=${item.pressed ? 'annotation-tool annotation-tool-pressed' : 'annotation-tool'}
      tabindex=${index === stop ? 0 : -1}
      aria-pressed=${item.pressed === undefined ? nothing : item.pressed ? 'true' : 'false'}
      aria-disabled=${item.disabled ? 'true' : 'false'}
      @click=${() => { this.annotationToolbarStop = index; if (!item.disabled) item.run(); }}
    >${item.label}</button>`)}</div>${this.renderCommentEditor()}`;
  }

  private renderCommentEditor(): TemplateResult | typeof nothing {
    const editor = this.commentEditor;
    if (!editor) return nothing;
    const initial = 'id' in editor ? this._annotations.find((annotation) => annotation.id === editor.id)?.text ?? '' : '';
    return html`<div part="comment-editor">
      <label>${this.localize('pdfViewerComment')}<textarea maxlength=${PDF_ANNOTATION_LIMITS.text} .value=${initial} @keydown=${this.onCommentKeydown}></textarea></label>
      <button type="button" @click=${this.saveComment}>${this.localize('pdfViewerSaveComment')}</button>
      <button type="button" @click=${() => this.closeCommentEditor()}>${this.localize('cancel')}</button>
    </div>`;
  }

  private renderSignatureDialog(): unknown {
    const request = this.signatureRequest;
    if (!request) return nothing;
    const session = this.signatureSession;
    return keyed(session, html`<lr-dialog ?open=${request.open} label=${this.localize('pdfViewerSignatureDialog')} with-footer
      .strings=${this.strings}
      @lr-close=${(event: Event) => this.onSignatureDialogClose(event, session)}
      @lr-after-hide=${(event: Event) => this.onSignatureDialogAfterHide(event, session)}>
      <lr-signature-pad label=${this.localize('pdfViewerAnnotationSignature')} .strings=${this.strings} @lr-change=${this.onSignatureChange}></lr-signature-pad>
      <div slot="footer" class="signature-actions">
        <button type="button" @click=${this.cancelSignature}>${this.localize('cancel')}</button>
        <button type="button" data-action="place-signature" aria-disabled=${this.signatureDrawn ? 'false' : 'true'} @click=${this.placeSignature}>${this.localize('pdfViewerPlaceSignature')}</button>
      </div>
    </lr-dialog>`);
  }

  private onBaseKeydown = (event: KeyboardEvent): void => {
    const action = historyShortcut(event);
    if (!action || !this.annotate || this.signatureRequest || this.commentEditor) return;
    if (keyEventOwnedByInnerControl(event, { container: event.currentTarget as Element })) return;
    event.preventDefault();
    if (this.drawingController?.drawing) return;
    if (action === 'undo') this.undo();
    else this.redo();
  };

  // per-page layers ---------------------------------------------------------------------------------

  /** `target` is the focused annotation button handling a key, so it is rendered in its list. */
  private deleteWithFocusRepair(annotation: LyraPdfAnnotation, target: HTMLElement): void {
    const siblings = Array.from(target.parentNode!.querySelectorAll<HTMLElement>('[part~="annotation"]'));
    const index = siblings.indexOf(target);
    const neighbour = (siblings[index + 1] ?? siblings[index - 1])?.dataset['annotationId'] ?? null;
    if (!this.deleteAnnotation(annotation.id)) return;
    this.focusedAnnotationId = neighbour;
    const list = this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    void Promise.resolve(list?.updateComplete).then(() => {
      if (!this.isConnected) return;
      // Focus the user or host already moved elsewhere is theirs; only stranded focus is repaired.
      const active = deepActiveElementIn(this.ownerDocument);
      if (active && active !== this.ownerDocument.body && !composedContains(this, active)) return;
      const next = neighbour === null
        ? undefined
        : Array.from(list?.shadowRoot?.querySelectorAll<HTMLElement>('[part~="annotation"]') ?? [])
          .find((candidate) => candidate.dataset['annotationId'] === neighbour);
      if (next) next.focus();
      else this.focusAnnotationToolbar();
    });
  }

  private onAnnotationTargetKeydown = (annotation: LyraPdfAnnotation, event: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(event)) return;
    const target = event.currentTarget as HTMLElement;
    if ((event.key === 'Delete' || event.key === 'Backspace') && this.annotate) {
      event.preventDefault();
      this.deleteWithFocusRepair(annotation, target);
      return;
    }
    if (event.key === 'Escape') {
      if (this.activeAnnotationId === null) return;
      event.preventDefault();
      this.activateAnnotation(null);
      return;
    }
    const buttons = Array.from(target.parentNode!.querySelectorAll<HTMLElement>('[part~="annotation"]'));
    const next = resolveListMove(event, { count: buttons.length, current: buttons.indexOf(target), orientation: 'both', direction: this.effectiveDirection });
    if (next === null) return;
    event.preventDefault();
    buttons[next]?.focus();
  };

  private onSurfaceKeydown = (event: KeyboardEvent): void => {
    this.drawingController?.keydown(event);
  };

  private onSurfaceFocus = (event: FocusEvent): void => {
    const surface = event.currentTarget as HTMLElement;
    this.drawingController?.showMarker(surface, surface.matches(':focus-visible'));
  };

  private onSurfaceBlur = (event: FocusEvent): void => {
    const surface = event.currentTarget as HTMLElement;
    this.drawingController?.showMarker(surface, false);
    this.drawingController?.cancelKeyboard(surface);
  };

  private radioGroup = (name: string): string => {
    let group = this.radioGroups.get(name);
    if (!group) {
      group = `pdf-radio-${this.radioGroupDocument}-${this.radioGroups.size}`;
      this.radioGroups.set(name, group);
    }
    return group;
  };

  private onFormValue = (field: PdfFormField, value: LyraPdfFormValue, committed: boolean): void => {
    const name = field.name || field.key;
    const values = Object.assign(Object.create(null) as Record<string, LyraPdfFormValue>, this._formValues);
    values[name] = typeof value === 'string' ? value.slice(0, PDF_ANNOTATION_LIMITS.fieldText) : value;
    const previous = this._formValues;
    this._formValues = Object.freeze(values);
    this.formValuesSource = this._formValues;
    this.requestUpdate('formValues', previous);
    const detail = Object.freeze({ name, value: values[name], values: this._formValues });
    if (committed) this.emit('lr-form-field-change', detail);
    else this.emit('lr-form-field-input', detail);
    if (field.type === 'radio' || field.type === 'checkbox') this.refreshPageRows();
  };

  private async loadPageFormFields(pageNumber: number, page: PdfPageApi, doc: PdfDocumentApi): Promise<void> {
    const runtime = this.annotationRuntime;
    if (!runtime || this.pageFormFields.has(pageNumber)) return;
    const pending = { fields: Object.freeze([]), omitted: 0 };
    this.pageFormFields.set(pageNumber, pending);
    let read: PdfFormFieldRead | 'failed';
    try {
      read = typeof page.getAnnotations === 'function'
        ? runtime.readPdfFormFields(await page.getAnnotations({ intent: 'display' }), pageNumber)
        : 'failed';
    } catch {
      read = 'failed';
    }
    if (this.currentDocument()?.doc !== doc || this.pageFormFields.get(pageNumber) !== pending) return;
    this.pageFormFields.set(pageNumber, read);
    if (read === 'failed') {
      if (this.forms && this.isConnected) {
        this.announcements.announcePolite(this.localize('pdfViewerAnnotationsUnavailable'));
        const canvas = this.pageCanvases.get(pageNumber);
        if (canvas) void this.renderPage(pageNumber, canvas);
      }
    }
    if (read === 'failed' || read.fields.length || read.omitted) this.refreshPageRows();
  }

  private renderPageAnnotations(pageNumber: number): TemplateResult | typeof nothing {
    const runtime = this.annotationRuntime;
    const geometry = this.pageGeometries.get(pageNumber);
    if (!runtime || !geometry) return nothing;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const page = numberFormat.format(pageNumber);
    const formRead = this.forms ? this.pageFormFields.get(pageNumber) : undefined;
    const formLayer = formRead === 'failed'
      ? html`<p part="form-limit">${this.localize('pdfViewerAnnotationsUnavailable')}</p>`
      : formRead ? runtime.renderFormLayer({
      page: pageNumber,
      geometry,
      fields: formRead.fields,
      omittedNotice: formRead.omitted ? this.localize('pdfViewerFormFieldLimit', undefined, {
        count: numberFormat.format(PDF_ANNOTATION_LIMITS.formFields), page,
      }) : null,
      groupLabel: this.localize('pdfViewerFormFieldsOnPage', undefined, { page }),
      values: this._formValues,
      fieldLabel: (field, ordinal) => field.label || this.localize('pdfViewerFormFieldUnnamed', undefined, { index: numberFormat.format(ordinal) }),
      signLabel: (label) => this.localize('pdfViewerSignField', undefined, { field: label }),
      radioGroup: this.radioGroup,
      onValue: (field, value, committed) => {
        if (this.forms && this.currentDocument() && this.pageFormFields.get(pageNumber) === formRead) {
          this.onFormValue(field, value, committed);
        }
      },
      onSign: (field, event) => this.openSignatureDialog(pageNumber, field.rect, field.name || undefined, event.currentTarget as HTMLElement),
    }) : nothing;
    const annotations = this.annotationsOnPage(pageNumber);
    const drawing = this.annotate && this.drawingToolActive && this.drawingController !== undefined;
    const onPage = (id: string | null): boolean => id !== null && annotations.some((annotation) => annotation.id === id);
    // The roving stop is the target focused last; a host-assigned `activeAnnotationId` moves it
    // (see willUpdate()), but a later arrow move is not overridden by an unchanged active id.
    const tabStopId = onPage(this.focusedAnnotationId) ? this.focusedAnnotationId
      : onPage(this.activeAnnotationId) ? this.activeAnnotationId : annotations[0]?.id ?? null;
    const controller = this.drawingController;
    const layer = !annotations.length && !drawing ? nothing : runtime.renderAnnotationLayer({
      page: pageNumber,
      geometry,
      annotations: annotations.map((annotation, index) => ({ annotation, ordinal: index + 1 })),
      activeId: this.activeAnnotationId,
      tabStopId,
      groupLabel: this.localize('pdfViewerAnnotationsOnPage', undefined, { page }),
      targetLabel: (annotation, ordinal) => this.localize('pdfViewerAnnotationName', undefined, {
        kind: this.annotationKindLabel(annotation.kind), index: numberFormat.format(ordinal), page,
      }),
      onTargetClick: (annotation, event) => { if (event.detail <= 1) this.activateAnnotation(annotation.id); },
      onTargetKeydown: this.onAnnotationTargetKeydown,
      onTargetFocus: (annotation) => {
        if (this.focusedAnnotationId === annotation.id) return;
        this.focusedAnnotationId = annotation.id;
        // Rows repaint only on request; move the single tab stop to the focused target now.
        this.refreshPageRows();
      },
      surface: drawing && controller ? {
        label: this.localize('pdfViewerDrawingSurface', undefined, { page }),
        description: this.localize('pdfViewerDrawingInstructions'),
        onPointerDown: controller.down,
        onKeydown: this.onSurfaceKeydown,
        onFocus: this.onSurfaceFocus,
        onBlur: this.onSurfaceBlur,
      } : undefined,
    });
    // One template call site whether or not annotations exist, so adding the first one never
    // re-creates (and blurs) the form controls rendered before it.
    return html`${formLayer}${layer}`;
  }

  /** Pointer selection of an annotation, hit-tested at the page level like highlights (the text
   *  layer sits above the paint). Returns whether it activated one. */
  private activateAnnotationAt(pageNumber: number, canvas: HTMLCanvasElement, event: MouseEvent): boolean {
    const runtime = this.annotationRuntime;
    const geometry = this.pageGeometries.get(pageNumber);
    const annotations = this.annotationsOnPage(pageNumber);
    if (!runtime || !geometry || !annotations.length || event.detail > 1) return false;
    const box = canvas.getBoundingClientRect();
    if (!(box.width > 0 && box.height > 0)) return false;
    const hit = runtime.hitTestAnnotations(geometry, annotations, [
      (event.clientX - box.left) * geometry.width / box.width,
      (event.clientY - box.top) * geometry.height / box.height,
    ]);
    if (!hit) return false;
    this.activateAnnotation(hit.id);
    return true;
  }

  // -- rendering --------------------------------------------------------------------------------------------

  private renderToolbar(): TemplateResult {
    if (this.loadState.kind !== 'ready') return html``;
    const { pageCount } = this.loadState;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const compact = this.toolbar === 'compact';
    const formattedZoom = numberFormat.format(Math.round(this.zoom * 100));
    return html`<div part="toolbar">
      <button type="button" part="previous-button" data-action="previous" ?disabled=${this.page <= 1} aria-label=${compact ? this.localize('pdfViewerPreviousPage') : nothing} @click=${this.previousPage}>${compact ? html`<span class="toolbar-icon previous-icon" aria-hidden="true">${chevronIcon()}</span>` : this.localize('pdfViewerPreviousPage')}</button>
      <span part="page-indicator">${this.localize('pdfViewerPageOf', undefined, {
        page: numberFormat.format(this.page),
        total: numberFormat.format(pageCount),
      })}</span>
      <button type="button" part="next-button" data-action="next" ?disabled=${this.page >= pageCount} aria-label=${compact ? this.localize('pdfViewerNextPage') : nothing} @click=${this.nextPage}>${compact ? html`<span class="toolbar-icon next-icon" aria-hidden="true">${chevronIcon()}</span>` : this.localize('pdfViewerNextPage')}</button>
      <button type="button" part="zoom-out-button" data-action="zoom-out" ?disabled=${this.zoom <= MIN_ZOOM} aria-label=${compact ? this.localize('pdfViewerZoomOut') : nothing} @click=${this.zoomOut}>${compact ? html`<span class="toolbar-icon" aria-hidden="true">${minusIcon()}</span>` : this.localize('pdfViewerZoomOut')}</button>
      <span part="zoom-indicator">${this.localize('pdfViewerCurrentZoom', undefined, { percent: formattedZoom })}</span>
      <button type="button" part="zoom-in-button" data-action="zoom-in" ?disabled=${this.zoom >= MAX_ZOOM} aria-label=${compact ? this.localize('pdfViewerZoomIn') : nothing} @click=${this.zoomIn}>${compact ? html`<span class="toolbar-icon" aria-hidden="true">${plusIcon()}</span>` : this.localize('pdfViewerZoomIn')}</button>
    </div>`;
  }

  private async renderPage(pageNumber: number, canvas: HTMLCanvasElement): Promise<void> {
    if (this.loadState.kind !== 'ready') return;
    const version = ++this.pageRenderGeneration;
    this.pageRenderVersions.set(pageNumber, version);
    const doc = this.loadState.doc;
    const zoom = this.zoom;
    let renderTask: { promise: Promise<void>; cancel(): void } | undefined;
    this.setPageError(canvas, pageNumber, false);
    this.pageRenderTasks.get(pageNumber)?.cancel();
    this.pageRenderTasks.delete(pageNumber);
    this.textLayers.get(pageNumber)?.cancel();
    this.textLayers.delete(pageNumber);
    try {
      const page = await doc.getPage(pageNumber);
      if (
        this.loadState.kind !== 'ready' ||
        this.loadState.doc !== doc ||
        this.pageRenderVersions.get(pageNumber) !== version ||
        this.pageCanvases.get(pageNumber) !== canvas
      ) return;
      this.renderedPages.set(canvas, page);
      if (this.fit !== 'none' && pageNumber === this.page) {
        this.updateFit();
        if (zoom !== this.zoom) return;
      }
      const viewport = page.getViewport({ scale: zoom });
      const allocation = boundedPdfCanvas(canvas, viewport);
      canvas.width = allocation.pixelWidth;
      canvas.height = allocation.pixelHeight;
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      const container = this.textLayerContainers.get(pageNumber);
      if (container) {
        container.style.width = `${viewport.width}px`;
        container.style.height = `${viewport.height}px`;
        container.style.setProperty('--total-scale-factor', String(zoom));
      }
      const geometry = this.pageGeometries.get(pageNumber);
      const transform = pdfViewportTransform(viewport);
      if (!geometry || geometry.width !== viewport.width || geometry.height !== viewport.height
        || geometry.transform.some((value, index) => value !== transform[index])) {
        this.pageGeometries.set(pageNumber, Object.freeze({ transform, width: viewport.width, height: viewport.height }));
        if (this.annotationRuntime) this.refreshPageRows();
      }
      if (this.forms && this.annotationRuntime) void this.loadPageFormFields(pageNumber, page, doc);
      const highlightLayerEl = this.pageHighlightLayerElements.get(pageNumber);
      if (highlightLayerEl) {
        highlightLayerEl.style.width = `${viewport.width}px`;
        highlightLayerEl.style.height = `${viewport.height}px`;
      }
      const canvasContext = canvas.getContext('2d');
      if (!canvasContext) throw new Error('Canvas 2D context is unavailable.');
      canvasContext.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
      // AnnotationMode.ENABLE_FORMS: widget appearances stay off the canvas under native controls.
      const nativeFields = this.forms && this.annotationRuntime && this.pageFormFields.get(pageNumber) !== 'failed';
      renderTask = page.render(nativeFields ? { canvasContext, viewport, annotationMode: 2 } : { canvasContext, viewport });
      this.pageRenderTasks.set(pageNumber, renderTask);
      void this.renderTextLayer(pageNumber, page, viewport, version).catch((error: unknown) => {
        if (
          this.isConnected
          && this.loadState.kind === 'ready'
          && this.loadState.doc === doc
          && this.pageRenderVersions.get(pageNumber) === version
          && this.pageCanvases.get(pageNumber) === canvas
        ) this.emit('lr-render-error', { error });
      });
      await renderTask.promise;
      if (
        !this.isConnected
        || this.loadState.kind !== 'ready'
        || this.loadState.doc !== doc
        || this.pageRenderVersions.get(pageNumber) !== version
        || this.pageCanvases.get(pageNumber) !== canvas
      ) return;
      this.setPageError(canvas, pageNumber, false);
      this.announcedPageFailures.delete(pageNumber);
    } catch (error) {
      if (
        this.isConnected
        && this.loadState.kind === 'ready'
        && this.loadState.doc === doc
        && this.pageRenderVersions.get(pageNumber) === version
        && this.pageCanvases.get(pageNumber) === canvas
      ) {
        this.setPageError(canvas, pageNumber, true);
        // Announce a page's failure once; re-renders of the same failing page (zoom, scrolling it
        // back into view) keep the visible note without repeating the announcement.
        if (!this.announcedPageFailures.has(pageNumber)) {
          this.announcedPageFailures.add(pageNumber);
          this.announcements.announcePolite(this.pageFailedText(pageNumber));
        }
        this.emit('lr-render-error', { error });
      }
    } finally {
      if (renderTask && this.pageRenderTasks.get(pageNumber) === renderTask) {
        this.pageRenderTasks.delete(pageNumber);
      }
    }
  }

  private pageFailedText(pageNumber: number): string {
    return this.localize('pdfViewerPageFailed', undefined, {
      page: getNumberFormat(this.effectiveLocale).format(pageNumber),
    });
  }

  private setPageError(canvas: HTMLCanvasElement, pageNumber: number, failed: boolean): void {
    const fallback = canvas.parentElement?.querySelector<HTMLElement>('[part~="page-error"]');
    if (!fallback) return;
    fallback.setAttribute('part', failed ? 'page-error page-error-visible' : 'page-error');
    fallback.hidden = !failed;
    fallback.dataset['page'] = String(failed ? pageNumber : 0);
    fallback.textContent = failed ? this.pageFailedText(pageNumber) : '';
    if (failed) this.failedPageFallbacks.set(pageNumber, fallback);
    else this.failedPageFallbacks.delete(pageNumber);
  }

  private async renderTextLayer(
    pageNumber: number,
    page: PdfPageApi,
    viewport: PdfViewportApi,
    version: number,
  ): Promise<void> {
    const container = this.textLayerContainers.get(pageNumber);
    if (!container || !page.streamTextContent || this.loadState.kind !== 'ready') return;
    const doc = this.loadState.doc;
    const pdfjsLib = await this.loadLibrary(this.workerSrc || null, this.workerUrlContext());
    if (
      !pdfjsLib ||
      !pdfjsLib.TextLayer ||
      !this.isConnected ||
      this.loadState.kind !== 'ready' ||
      this.loadState.doc !== doc ||
      this.pageRenderVersions.get(pageNumber) !== version ||
      this.textLayerContainers.get(pageNumber) !== container
    ) return;
    this.mountedPageTextIndexes.delete(pageNumber);
    container.replaceChildren();
    const textLayer = new pdfjsLib.TextLayer({
      textContentSource: boundedPdfTextLayerSource(page.streamTextContent()),
      container,
      viewport,
    });
    this.textLayers.set(pageNumber, textLayer);
    const current = (): boolean => this.isConnected
      && this.textLayers.get(pageNumber) === textLayer
      && this.pageRenderVersions.get(pageNumber) === version;
    const renderPromise = textLayer.render().catch((error: unknown) => {
      if (current()) this.emit('lr-render-error', { error });
    });
    this.textLayerReadyPromises.set(pageNumber, renderPromise);
    await renderPromise;
    if (current()) {
      this.markTextRunParts(container);
      this.scheduleMountedHighlightResolution();
      // A page that mounts (or remounts, e.g. after a zoom change re-renders every visible page) while
      // it already has search matches needs its marks painted here too -- focusSearchMatch() only
      // paints the page it just navigated to, not every page that might scroll into view afterward.
      // Pages finish in any order, so the active match's page reclaims the mark budget when it does.
      if (pageNumber === this.activeSearchPage()) this.repaintMountedSearchPages(pageNumber);
      else if (this.searchMatchPages().has(pageNumber)) this.paintSearchMatches(pageNumber);
    }
  }

  /** Names every text run PDF.js just generated as a `text-span` part. The runs are created
   *  imperatively by `TextLayer.render()`, and they land inside `<lr-virtual-list>`'s shadow root
   *  along with the rest of the page item -- so the stylesheet reaches them through
   *  `lr-virtual-list::part(text-span)`, which cannot be written as a descendant of the
   *  `text-layer` part. Naming them also makes each run reachable from a consumer's own
   *  `lr-pdf-viewer::part(text-span)` rule. */
  private markTextRunParts(container: HTMLElement): void {
    const doc = container.ownerDocument;
    const walker = doc.createTreeWalker(container, doc.defaultView?.NodeFilter.SHOW_ELEMENT ?? 1);
    let visited = 0;
    let node: Node | null;
    while (visited++ < TEXT_QUOTE_LIMITS.maxTraversalNodes && (node = walker.nextNode())) {
      const run = node as HTMLElement;
      if (run.localName === 'span' || run.localName === 'br') run.setAttribute('part', 'text-span');
    }
  }

  private pageCanvasRef(pageNumber: number): (element: Element | undefined) => void {
    let callback = this.pageCanvasRefs.get(pageNumber);
    if (!callback) {
      callback = (element: Element | undefined): void => {
        if (!element) {
          // Global render generations make deletion itself an invalidation: a later remount can
          // never reuse an old call's token, so this per-page map need not retain every seen page.
          this.pageRenderVersions.delete(pageNumber);
          const canvas = this.pageCanvases.get(pageNumber);
          this.pageCanvases.delete(pageNumber);
          this.drawingController?.cancelForPage(pageNumber);
          this.failedPageFallbacks.delete(pageNumber);
          this.pageRenderTasks.get(pageNumber)?.cancel();
          this.pageRenderTasks.delete(pageNumber);
          if (canvas) releaseCanvasBackingStore(canvas);
          this.pageHighlightItems.delete(pageNumber);
          this.pageGeometries.delete(pageNumber);
          this.pageFormFields.delete(pageNumber);
          this.pageCanvasRefs.delete(pageNumber);
          return;
        }
        this.pageCanvases.set(pageNumber, element as HTMLCanvasElement);
        void this.renderPage(pageNumber, element as HTMLCanvasElement);
      };
      this.pageCanvasRefs.set(pageNumber, callback);
    }
    return callback;
  }

  private textLayerContainerRef(pageNumber: number): (element: Element | undefined) => void {
    let callback = this.textLayerContainerRefs.get(pageNumber);
    if (!callback) {
      callback = (element: Element | undefined): void => {
        if (!element) {
          this.textLayerContainers.delete(pageNumber);
          this.mountedPageTextIndexes.delete(pageNumber);
          this.textLayers.get(pageNumber)?.cancel();
          this.textLayers.delete(pageNumber);
          this.textLayerReadyPromises.delete(pageNumber);
          this.pageHighlightItems.delete(pageNumber);
          this.textLayerContainerRefs.delete(pageNumber);
          return;
        }
        this.textLayerContainers.set(pageNumber, element as HTMLElement);
      };
      this.textLayerContainerRefs.set(pageNumber, callback);
    }
    return callback;
  }

  private renderPageItem = (pageNumber: unknown): TemplateResult => {
    const number = pageNumber as number;
    return html`<div part="page" @click=${(e: MouseEvent) => this.onPageClick(number, e)}>
      <canvas part="page-canvas" ${ref(this.pageCanvasRef(number))}></canvas>
      <div part="page-error" hidden></div>
      <lr-highlight-layer
        ${ref(this.highlightLayerRef(number))}
        .strings=${this.strings}
        aria-label=${this.localize('pdfViewerPageHighlights', undefined, { page: getNumberFormat(this.effectiveLocale).format(number) })}
        style=${styleMap({ position: 'absolute', 'inset-block-start': 'var(--lr-space-m)', 'inset-inline-start': '50%', transform: 'translateX(var(--_lr-pdf-viewer-highlight-shift, -50%))' })}
        @lr-highlight-activate=${this.onHighlightLayerActivate}
      ></lr-highlight-layer>
      <div part="text-layer" ${ref(this.textLayerContainerRef(number))}></div>
      ${this.renderPageAnnotations(number)}
    </div>`;
  };

  private onVisibleRangeChanged = (event: CustomEvent<{ start: number }>): void => {
    event.stopPropagation();
    if (this.loadState.kind !== 'ready') return;
    const next = this.clampPage(event.detail.start + 1);
    // Measurement and viewport changes can move only the range's end. They must not undo a
    // selected page while navigation or a same-task DOM move is still settling.
    if (next === this.firstVisiblePage) return;
    this.firstVisiblePage = next;
    if (next === this.page) return;
    this.scrollDrivenPage = true;
    this.page = next;
  };

  private stopInternalEvent = (event: Event): void => {
    event.stopPropagation();
  };

  private renderBody(): TemplateResult {
    switch (this.loadState.kind) {
      case 'ready': {
        return html`${this.renderToolbar()}${this.renderAnnotationToolbar()}<lr-virtual-list part="pages" exportparts="page:page, page-canvas:page-canvas, page-error:page-error, page-error-visible:page-error-visible, text-layer:text-layer, text-span:text-span, search-match:search-match, search-match-active:search-match-active, annotation-layer:annotation-layer, annotation-highlight:annotation-highlight, annotation-ink:annotation-ink, annotation-rect:annotation-rect, annotation-note:annotation-note, annotation-signature:annotation-signature, annotation-active:annotation-active, annotation-targets:annotation-targets, annotation:annotation, annotation-surface:annotation-surface, annotation-draft:annotation-draft, annotation-marker:annotation-marker, form-layer:form-layer, form-field:form-field, form-field-text:form-field-text, form-field-checkbox:form-field-checkbox, form-field-radio:form-field-radio, form-field-choice:form-field-choice, form-field-signature:form-field-signature, form-limit:form-limit" .source=${this.indexedPages(this.loadState.pageCount)} .renderItem=${this.renderPageItem} .activeItemId=${this.scrollDrivenPage ? '' : this.page} @lr-visible-range-change=${this.onVisibleRangeChanged} @lr-virtual-scroll=${this.stopInternalEvent}></lr-virtual-list>`;
      }
      case 'loading': return renderViewerLoading(this.localize('loadingDocument'));
      case 'error': return html`<div part="error">${this.loadState.message()}</div>`;
      case 'idle': default: return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`;
    }
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`<div
      part="base"
      role=${viewerSemanticRole(this, 'region') ?? nothing}
      aria-busy=${this.loadState.kind === 'loading' ? 'true' : 'false'}
      style=${styleMap(maxHeight ? { '--lr-pdf-viewer-height': maxHeight } : {})}
      aria-label=${viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('pdfViewerLabel')) ?? nothing}
      @keydown=${this.onBaseKeydown}
    >${this.renderBody()}${this.renderAnchorLiveRegion()}${this.renderSignatureDialog()}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-pdf-viewer': LyraPdfViewer; } }
