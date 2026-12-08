import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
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
} from './pdf-loader.js';
import { styles } from './pdf-viewer.styles.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { ViewerSearchState } from '../../../internal/viewer-search.js';
import { wrapTextRangeInMarks, unwrapTextMark, type TextMarkPaintBudget } from '../../../internal/text-highlights.js';
import { shadowFocusTarget } from '../../../internal/active-element.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_pdfViewerCurrentZoom, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_pdfViewerLabel, LYRA_DEFAULT_pdfViewerMissingLibrary, LYRA_DEFAULT_pdfViewerNextPage, LYRA_DEFAULT_pdfViewerPageFailed, LYRA_DEFAULT_pdfViewerPageHighlights, LYRA_DEFAULT_pdfViewerPageOf, LYRA_DEFAULT_pdfViewerPreviousPage, LYRA_DEFAULT_pdfViewerZoomIn, LYRA_DEFAULT_pdfViewerZoomOut } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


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

function wrapPdfSearchRange(range: Range, part: string, budget: TextMarkPaintBudget): HTMLElement[] {
  const doc = range.startContainer.ownerDocument;
  return doc ? wrapTextRangeInMarks(range, doc, budget, (mark) => mark.setAttribute('part', part)) : [];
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
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    pdfViewerCurrentZoom: LYRA_DEFAULT_pdfViewerCurrentZoom,
    pdfViewerLabel: LYRA_DEFAULT_pdfViewerLabel,
    pdfViewerMissingLibrary: LYRA_DEFAULT_pdfViewerMissingLibrary,
    pdfViewerNextPage: LYRA_DEFAULT_pdfViewerNextPage,
    pdfViewerPageFailed: LYRA_DEFAULT_pdfViewerPageFailed,
    pdfViewerPageHighlights: LYRA_DEFAULT_pdfViewerPageHighlights,
    pdfViewerPageOf: LYRA_DEFAULT_pdfViewerPageOf,
    pdfViewerPreviousPage: LYRA_DEFAULT_pdfViewerPreviousPage,
    pdfViewerZoomIn: LYRA_DEFAULT_pdfViewerZoomIn,
    pdfViewerZoomOut: LYRA_DEFAULT_pdfViewerZoomOut,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, srOnly, viewerLoadingStyles];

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
  private loadLibrary: (workerSrc?: string | null) => Promise<PdfJsApi | null> = loadPdfJs;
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

  /** Moves focus to the opposite control when the focused toolbar button disabled itself. */
  private keepToolbarFocus(): void {
    const part = this.focusedToolbarPart;
    this.focusedToolbarPart = null;
    const twin = part === null ? undefined : TOOLBAR_FOCUS_TWINS.get(part);
    const root = this.shadowRoot;
    if (!twin || !root) return;
    if (!root.querySelector<HTMLButtonElement>(`[part="${part}"]`)?.disabled) return;
    root.querySelector<HTMLButtonElement>(`[part="${twin}"]:not(:disabled)`)?.focus();
  }

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing a document retires navigation aimed at it. This runs before the inherited hook
    // applies a declarative anchor assigned in the same update, which must survive.
    if (
      (changed.has('data') && changed.get('data') != null)
      || (this.data == null && changed.has('src') && changed.get('src'))
    ) this.cancelPendingAnchor();
    super.willUpdate(changed); // reaches DocumentAnchorTarget's own willUpdate (declarative `anchor`)
    const active = shadowFocusTarget(this);
    this.focusedToolbarPart = active?.localName === 'button' && !(active as HTMLButtonElement).disabled
      ? active.getAttribute('part')
      : null;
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

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    this.keepToolbarFocus();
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
      this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'))?.requestUpdate();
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
    if (localeChanged && this.searchState.query.trim()) {
      this.scheduleAfterUpdate(() => { void this.search(this.searchState.query); }, 'pdf-search');
    }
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

  /** The loaded document, only while it still belongs to the current `src`. A `src` assigned in
   *  the same task as a document query has not started loading yet, so the previous document must
   *  not answer for it. */
  private currentDocument(): Extract<PdfLoadState, { kind: 'ready' }> | undefined {
    return this.loadState.kind === 'ready' && this.loadSrc === this.documentSource && this.loadWorkerSrc === this.workerSrc ? this.loadState : undefined;
  }

  private isLoadStale(token: ViewerSourceToken): boolean {
    return this.source.isStale(token) || this.loadSrc !== this.documentSource || this.loadWorkerSrc !== this.workerSrc;
  }

  private async parseDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    if (this.isLoadStale(token)) return;
    const data = await this.source.readArrayBuffer(response);
    if (this.isLoadStale(token)) return;
    const pdfjsLib = await this.loadLibrary(this.workerSrc || null);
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
    if (this.loadState.kind !== 'ready') return false;
    const doc = this.loadState.doc;
    const operation = this.anchorOperationGeneration;
    switch (anchor.kind) {
      case 'page': {
        if (
          !Number.isInteger(anchor.page)
          || anchor.page < 1
          || anchor.page > this.loadState.pageCount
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
    return (
      operation === this.anchorOperationGeneration
      && this.loadState.kind === 'ready'
      && this.loadState.doc === doc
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
    if (container.querySelector('mark[part~="search-match"]')) this.clearSearchPaint(container);
    const mounted = this.mountedPageTextIndex(pageNumber);
    if (!mounted) return null;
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
    const container = this.textLayerContainers.get(pageNumber);
    if (!container?.contains(range.endContainer)) return null;
    if (container.querySelector('mark[part~="search-match"]')) this.clearSearchPaint(container);
    const mounted = this.mountedPageTextIndex(pageNumber);
    if (!mounted) return null;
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
    if (this.loadState.kind !== 'ready') throw new Error('No PDF document is loaded.');
    const doc = this.loadState.doc;
    const pdfPage = await doc.getPage(page);
    const DOMExceptionCtor = this.ownerDocument.defaultView?.DOMException ?? DOMException;
    if (entry.cancelled || this.loadState.kind !== 'ready' || this.loadState.doc !== doc) {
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
        if (entry.cancelled || this.loadState.kind !== 'ready' || this.loadState.doc !== doc) {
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
    if (entry.cancelled || this.loadState.kind !== 'ready' || this.loadState.doc !== doc) {
      throw new DOMExceptionCtor('Superseded', 'AbortError');
    }
    return { text: accumulator.chunks.join(''), truncated: accumulator.truncated };
  }

  /** Renders `page` into `canvas` at `width` CSS px (default 96), devicePixelRatio-aware. Cancels a
   *  prior in-flight render for the same canvas. Resolves `false` when not ready or out of range.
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
        this.loadState.kind !== 'ready' ||
        this.loadState.doc !== doc ||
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
        this.loadState.kind === 'ready' && this.loadState.doc === doc;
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
   *  10,000 unique entries and 100 levels; cycles are ignored. `[]` for a document with no outline
   *  or before one is loaded. */
  async getOutline(): Promise<PdfOutlineItem[]> {
    const doc = this.currentDocument()?.doc;
    if (!doc) return [];
    if (!doc.getOutline) return [];
    const raw = await doc.getOutline();
    if (
      !Array.isArray(raw)
      || this.loadState.kind !== 'ready'
      || this.loadState.doc !== doc
    ) return [];
    const result = await this.mapOutlineItems(
      doc,
      raw,
      1,
      new WeakSet<object>(),
      { count: 0 },
    );
    return this.loadState.kind === 'ready' && this.loadState.doc === doc ? result : [];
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
      if (this.loadState.kind !== 'ready' || this.loadState.doc !== doc) return [];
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
      const element = textNode.parentElement ?? container;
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

  private mountedPageTextIndex(pageNumber: number, forceMappingRefresh = false): PdfPageTextIndex | null {
    const container = this.textLayerContainers.get(pageNumber);
    if (!container) return null;
    const cached = this.mountedPageTextIndexes.get(pageNumber);
    if (
      cached
      && cached.container === container
      && cached.locale === this.effectiveLocale
      && !cached.mappingDirty
      && !forceMappingRefresh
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
   *  `lr-search-change.detail.matchCountExact=false` identifies that return as a lower bound. */
  async search(query: string): Promise<number> {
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
    if (this.loadState.kind !== 'ready' || !trimmedQuery) {
      this.searchState.publish();
      return 0;
    }
    const { pageCount } = this.loadState;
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
        if (
          generation === this.searchGeneration
          && this.searchCorpusCodeUnits + raw.length <= TEXT_QUOTE_LIMITS.maxCorpusCodeUnits
        ) {
          this.searchCorpus.set(page, { text: raw, truncated: pageTruncated });
          this.searchCorpusCodeUnits += raw.length;
        }
      }
      if (generation !== this.searchGeneration) return this.searchMatches.length;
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
    if (!this.searchState.publish(matches, matchCountExact)) return 0;
    if (this.searchActiveIndex >= 0) await this.focusSearchMatch(this.searchActiveIndex);
    return matches.length;
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchNext(): Promise<boolean> {
    if (!this.searchState.step(1)) return false;
    await this.focusSearchMatch(this.searchActiveIndex);
    return true;
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    if (!this.searchState.step(-1)) return false;
    await this.focusSearchMatch(this.searchActiveIndex);
    return true;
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
    if (current()) this.paintSearchMatches(match.page);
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
    const mounted = this.mountedPageTextIndex(page);
    if (!mounted) return;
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
      const range = materialized[position] ?? null;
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
    const textIndexes = new Map<number, PdfPageTextIndex | null>();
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
        let textIndex: PdfPageTextIndex | undefined;
        if (highlight.anchor.kind === 'text-quote') {
          if (budget.remainingResolutionAttempts <= 0) break;
          if (!textIndexes.has(pageNumber)) {
            if (container.querySelector('mark[part~="search-match"]')) {
              searchPaintPages.add(pageNumber);
              this.clearSearchPaint(container);
            }
            textIndexes.set(pageNumber, this.mountedPageTextIndex(pageNumber));
          }
          textIndex = textIndexes.get(pageNumber) ?? undefined;
          if (!textIndex) continue;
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
      const textIndex = textIndexes.get(pageNumber);
      if (!textIndex) continue;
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
    for (const pageNumber of searchPaintPages) this.paintSearchMatches(pageNumber);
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

  // -- rendering --------------------------------------------------------------------------------------------

  private renderToolbar(): TemplateResult {
    if (this.loadState.kind !== 'ready') return html``;
    const { pageCount } = this.loadState;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const compact = this.toolbar === 'compact';
    const formattedZoom = numberFormat.format(Math.round(this.zoom * 100));
    return html`<div part="toolbar">
      <button type="button" part="previous-button" data-action="previous" ?disabled=${this.page <= 1} aria-label=${compact ? this.localize('pdfViewerPreviousPage') : nothing} title=${compact ? this.localize('pdfViewerPreviousPage') : nothing} @click=${this.previousPage}>${compact ? html`<span aria-hidden="true">‹</span>` : this.localize('pdfViewerPreviousPage')}</button>
      <span part="page-indicator">${this.localize('pdfViewerPageOf', undefined, {
        page: numberFormat.format(this.page),
        total: numberFormat.format(pageCount),
      })}</span>
      <button type="button" part="next-button" data-action="next" ?disabled=${this.page >= pageCount} aria-label=${compact ? this.localize('pdfViewerNextPage') : nothing} title=${compact ? this.localize('pdfViewerNextPage') : nothing} @click=${this.nextPage}>${compact ? html`<span aria-hidden="true">›</span>` : this.localize('pdfViewerNextPage')}</button>
      <button type="button" part="zoom-out-button" data-action="zoom-out" ?disabled=${this.zoom <= MIN_ZOOM} aria-label=${compact ? this.localize('pdfViewerZoomOut') : nothing} title=${compact ? this.localize('pdfViewerZoomOut') : nothing} @click=${this.zoomOut}>${compact ? html`<span aria-hidden="true">−</span>` : this.localize('pdfViewerZoomOut')}</button>
      <span part="zoom-indicator">${this.localize('pdfViewerCurrentZoom', undefined, { percent: formattedZoom })}</span>
      <button type="button" part="zoom-in-button" data-action="zoom-in" ?disabled=${this.zoom >= MAX_ZOOM} aria-label=${compact ? this.localize('pdfViewerZoomIn') : nothing} title=${compact ? this.localize('pdfViewerZoomIn') : nothing} @click=${this.zoomIn}>${compact ? html`<span aria-hidden="true">+</span>` : this.localize('pdfViewerZoomIn')}</button>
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
      const highlightLayerEl = this.pageHighlightLayerElements.get(pageNumber);
      if (highlightLayerEl) {
        highlightLayerEl.style.width = `${viewport.width}px`;
        highlightLayerEl.style.height = `${viewport.height}px`;
      }
      const canvasContext = canvas.getContext('2d');
      if (!canvasContext) throw new Error('Canvas 2D context is unavailable.');
      canvasContext.setTransform(allocation.scaleX, 0, 0, allocation.scaleY, 0, 0);
      renderTask = page.render({ canvasContext, viewport });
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
    const pdfjsLib = await this.loadLibrary(this.workerSrc || null);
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
      if (this.searchMatchPages().has(pageNumber)) this.paintSearchMatches(pageNumber);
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
          this.pageCanvases.delete(pageNumber);
          this.failedPageFallbacks.delete(pageNumber);
          this.pageRenderTasks.get(pageNumber)?.cancel();
          this.pageRenderTasks.delete(pageNumber);
          this.pageHighlightItems.delete(pageNumber);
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
    const highlightTransform = this.effectiveDirection === 'rtl' ? '50%' : '-50%';
    return html`<div part="page" @click=${(e: MouseEvent) => this.onPageClick(number, e)}>
      <canvas part="page-canvas" ${ref(this.pageCanvasRef(number))}></canvas>
      <div part="page-error" hidden></div>
      <lr-highlight-layer
        ${ref(this.highlightLayerRef(number))}
        aria-label=${this.localize('pdfViewerPageHighlights', undefined, { page: getNumberFormat(this.effectiveLocale).format(number) })}
        style=${styleMap({ position: 'absolute', 'inset-block-start': 'var(--lr-space-m)', 'inset-inline-start': '50%', transform: `translateX(${highlightTransform})` })}
        @lr-highlight-activate=${this.onHighlightLayerActivate}
      ></lr-highlight-layer>
      <div part="text-layer" ${ref(this.textLayerContainerRef(number))}></div>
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
        return html`${this.renderToolbar()}<lr-virtual-list part="pages" exportparts="page:page, page-canvas:page-canvas, page-error:page-error, page-error-visible:page-error-visible, text-layer:text-layer, text-span:text-span, search-match:search-match, search-match-active:search-match-active" .source=${this.indexedPages(this.loadState.pageCount)} .renderItem=${this.renderPageItem} .activeItemId=${this.scrollDrivenPage ? '' : this.page} @lr-visible-range-change=${this.onVisibleRangeChanged} @lr-virtual-scroll=${this.stopInternalEvent}></lr-virtual-list>`;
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
    >${this.renderBody()}${this.renderAnchorLiveRegion()}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-pdf-viewer': LyraPdfViewer; } }
