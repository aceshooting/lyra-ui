import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { ref } from 'lit/directives/ref.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { registerForRoot, scopeOf } from '../../../internal/definition-registry.js';
import { tag } from '../../../internal/prefix.js';
import { finiteCount, finiteNumber, finiteRange } from '../../../internal/numbers.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import {
  LyraUserFacingError,
  resolveOwnerFetchTarget,
} from '../../../internal/resource-loader.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import { safeFetchUrlFor } from '../../../internal/safe-url.js';
import type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import {
  DocumentAnchorTargetBase as DocumentAnchorTarget,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import type { LyraHighlightLayerEventMap } from '../highlight-layer/highlight-layer.class.js';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import { createPageNumberSource, PageViewerSnapshotController } from '../../../internal/page-viewer-snapshot.js';
import type {
  LyraPageViewerSnapshot,
  LyraPageViewerStateChangeDetail,
} from '../page-rail/page-rail.class.js';
import type { LyraVirtualList, LyraVirtualListIndexedSource } from '../../layout/virtual-list/virtual-list.class.js';
import { hasExpandedTextSelection } from '../../../internal/text-selection-observer.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { ViewerSourceHostController, type ViewerSourceErrorPayload } from '../../../internal/viewer-source-host.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { onScrollInput } from '../../../internal/scroll-input.js';
import { NavigationIntent, type NavigationRequest } from '../../../internal/navigation-intent.js';
import { VIEWER_PAGE_COUNT_LIMIT } from '../viewer-search-limits.js';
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
  type PdfDocumentOptions,
  type PdfJsApi,
  type PdfLoadingTaskApi,
  type PdfWorkerUrlContext,
} from './pdf-loader.js';
import { styles } from './pdf-viewer.styles.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import { captureFocusedButtonPart } from '../viewer-pager.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { ViewerSearchState } from '../../../internal/viewer-search.js';
import { blankNumberConverter, literalSetConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { collectionSupport } from '../../../internal/collection-snapshot.js';
import { containShadowChildEvents } from '../../../internal/child-event-containment.js';
import { isElementNode } from '../../../internal/dom-guards.js';
import type {
  LyraPdfAnnotation,
  LyraPdfAnnotationTool,
  LyraPdfFormValues,
  LyraPdfRect,
} from './pdf-annotation-model.js';
import type {
  LyraPdfAnnotationChangeDetail,
  LyraPdfAnnotationRequestDetail,
  PdfAnnotationRuntime,
  PdfCommentEditorState,
  PdfSignatureRequestState,
} from './pdf-annotations-controller.js';
import type { LyraPdfFormFieldChangeDetail } from './pdf-forms-controller.js';
import type { PdfOutlineItem } from './pdf-outline.js';
import { OwnedResizeObserver } from '../../../internal/owned-observer.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { holdsActiveItem, requestActiveItemHold } from '../../../internal/active-item-hold.js';
import { awaitLazyChildren, trackLazyChildLoad } from '../../../internal/lazy-children.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { PdfPageRenderer, MIN_ZOOM, MAX_ZOOM, virtualListScrollContainer, type PdfLoadState, type PdfPages } from './pdf-page-renderer.js';
import type { PdfSearchMatch } from './pdf-search.js';
import { PdfAnnotationsBridge, PdfFormsBridge, PdfSearchBridge } from './pdf-lazy-bridges.js';
import { keepPdfToolbarFocus, renderPdfToolbar } from './pdf-toolbar.js';
import { renderHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_cancel, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_loading, LYRA_DEFAULT_pdfViewerCurrentZoom, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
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
export type {
  LyraPdfAnnotationChangeDetail,
  LyraPdfAnnotationRequestDetail,
  LyraPdfAnnotationRequestSource,
} from './pdf-annotations-controller.js';
export type { LyraPdfFormFieldChangeDetail } from './pdf-forms-controller.js';
export type { PdfOutlineItem } from './pdf-outline.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';

export type LyraPdfViewerFit = 'none' | 'width' | 'page';
export type LyraPdfViewerToolbar = 'standard' | 'compact';

const PDF_ANNOTATION_TOOLS: readonly LyraPdfAnnotationTool[] = [
  'select',
  'highlight',
  'ink',
  'rect',
  'note',
  'signature',
];

const FIT_CONVERTER = literalSetConverter<LyraPdfViewerFit>(['none', 'width', 'page'], 'none');
const TOOLBAR_CONVERTER = literalSetConverter<LyraPdfViewerToolbar>(['standard', 'compact'], 'standard');
const ANNOTATION_TOOL_CONVERTER = literalSetConverter<LyraPdfAnnotationTool>(PDF_ANNOTATION_TOOLS, 'select');
const ZOOM_STEP = 0.25;
/** Above an A0 scan at 300 dpi (9,933 by 14,043). */
const MAX_PDF_IMAGE_PIXELS = 160_000_000;
/** 8,192 by 8,192 pixels: four times the largest page canvas, so a picture scaled down to it stays as sharp on its page. */
const MAX_PDF_DECODED_IMAGE_BYTES = 2 ** 28;

export interface LyraPdfViewerEventMap extends LyraAnchorTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-page-change': CustomEvent<{ page: number; pageCount: number }>;
  'lr-zoom-change': CustomEvent<{ zoom: number }>;
  'lr-load': CustomEvent<{ pageCount: number }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-page-viewer-state-change': CustomEvent<LyraPageViewerStateChangeDetail>;
  'lr-annotation-create-request': CustomEvent<LyraPdfAnnotationRequestDetail>;
  'lr-annotation-update-request': CustomEvent<LyraPdfAnnotationRequestDetail>;
  'lr-annotation-delete-request': CustomEvent<LyraPdfAnnotationRequestDetail>;
  'lr-annotation-change': CustomEvent<LyraPdfAnnotationChangeDetail>;
  'lr-annotation-activate': CustomEvent<{ annotationId: string | null }>;
  'lr-form-field-input': CustomEvent<LyraPdfFormFieldChangeDetail>;
  'lr-form-field-change': CustomEvent<LyraPdfFormFieldChangeDetail>;
}

/** Events the internally rendered dialog, signature pad, page list and AcroForm/comment controls
 *  raise. None is this viewer's own; each is contained at its shadow root so an ancestor never
 *  mistakes it for one (the viewer's own handlers on those children still run first). */
const PDF_CHILD_EVENTS = Object.freeze([
  'lr-show', 'lr-after-show', 'lr-initial-focus', 'lr-request-close', 'lr-close-request', 'lr-hide',
  'lr-after-hide', 'lr-close', 'lr-change', 'lr-clear', 'lr-invalid', 'lr-load-more', 'input', 'change',
]);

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
 * External PDF Link annotations render as interactive buttons over their document coordinates and
 * route activations through cancelable `lr-link-activate` according to `links` (`'event'`, `'off'`,
 * or `'native'`).
 * Known capability boundaries: `search()`/text-quote anchors match exact (whitespace- and
 * soft-hyphen-normalized) text only -- there is no fuzzy/approximate mode. Supply `cMapUrl` and
 * `standardFontDataUrl` (validated via `safeFetchUrlFor`) when rendering CJK or non-embedded-font
 * PDFs. A scanned or image-only PDF has no text layer at all, so it has nothing to select or search.
 *
 * **Annotations (`annotate`).** An annotation toolbar offers select, highlight (from a text
 * selection, or the current one through its highlight-selection button), freehand drawing,
 * rectangle, note and signature tools, plus comment, delete, undo and redo. Every user change is a
 * cancelable `lr-annotation-create-request`/`-update-request`/`-delete-request` request: unless a listener calls
 * `preventDefault()` (or assigns `annotations` while handling it), the viewer commits a new frozen
 * array -- it never mutates the array the host assigned -- and fires `lr-annotation-change`.
 *
 * **Forms (`forms`).** AcroForm text, checkbox, radio, choice and signature widgets render as native
 * controls over the page. Field names, values and options are untrusted document text and are only
 * ever rendered as text. `formValues` holds the values assigned or edited, keyed by field name;
 * other fields show the PDF's own value.
 *
 * @customElement lr-pdf-viewer
 * @event lr-link-activate - Cancelable. An external HTTP(S) PDF link annotation was activated.
 *   `detail: { href: string }`. Cancel to veto opening in `'native'` mode.
 * @event lr-render-error - Fired when fetching, parsing, or rendering fails, including synchronous
 *   or rejected text-layer rendering. Text-layer failures are contained without an unhandled
 *   promise rejection.
 * @event lr-viewer-diagnostic - Reports a terminal PDF.js worker configuration failure with the
 *   diagnostic code `pdf-worker-unconfigured`.
 * @event lr-page-change - Fired when the current page changes once the document is ready.
 * @event lr-zoom-change - Fired when the zoom multiplier changes away from its prior applied value.
 * @event lr-load - Fired once the document reaches `ready`. `detail: { pageCount }`.
 * @event lr-highlight-activate - A highlight was activated. `detail: { highlightId }`.
 * @event lr-text-select - A text selection ended inside a page's text layer. `detail: { text,
 *   anchor, rects }`; `anchor` is `null` when the selection spans pages.
 * @event lr-anchor-result - Fired after an `anchor` (or `scrollToAnchor()` call) is applied.
 *   `detail: { found }`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation.
 * @event lr-page-viewer-state-change - Correlated page lifecycle state. `detail.snapshot` is the
 *   same readonly value exposed by `pageViewerSnapshot`; its `identity` changes for every load.
 * @event lr-annotation-create-request - Cancelable request to add `detail.annotation` (`detail.source` is
 *   `user`, `undo` or `redo`; `detail.image` carries a new signature's PNG data URL).
 * @event lr-annotation-update-request - Cancelable request to replace `detail.previous` with
 *   `detail.annotation` (a comment edit, or undo/redo of one).
 * @event lr-annotation-delete-request - Cancelable request to remove `detail.annotation`.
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
 * @csspart page-error - A visible, page-local fallback naming the page that failed.
 * @csspart page-error-visible - A currently visible page-local fallback (also carries
 *   `page-error`).
 * @csspart text-layer - Selectable text positioned over a page canvas.
 * @csspart text-span - One generated text run inside a page's text layer.
 * @csspart search-match - A painted in-document search match.
 * @csspart search-match-active - The currently active search match (also carries `search-match`).
 * @csspart error - Visible ordinary error text, and the notice, above the content, that a part
 *   of the viewer could not be loaded; transitions announce through the shared
 *   document-level assertive region.
 * @csspart spinner - The shared loading treatment; transitions announce through the shared
 *   document-level polite region.
 * @csspart annotation-toolbar - The annotation tool row shown while `annotate` is set.
 * @csspart annotation-tool - One annotation tool or action button.
 * @csspart annotation-tool-pressed - The selected tool (also carries `annotation-tool`).
 * @csspart comment-editor - The comment form shown while writing a note or editing a comment.
 * @csspart annotation-error - The localized notice shown when the annotation or form tools cannot load.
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
 * @csspart link-layer - The per-page overlay hosting external PDF link targets.
 * @csspart pdf-link - One external PDF link annotation button.
 * @csspart limit - Localized notice shown while only the first highlights of the mounted pages are drawn, or while annotations were left out.
 * @cssprop [--lr-pdf-viewer-annotation-highlight-color=var(--lr-color-warning)] - Highlight fill.
 * @cssprop [--lr-pdf-viewer-annotation-ink-color=var(--lr-color-danger)] - Drawing and rectangle stroke.
 * @cssprop [--lr-pdf-viewer-annotation-note-color=var(--lr-color-brand)] - Note pin fill.
 * @cssprop [--lr-pdf-viewer-annotation-signature-color=var(--lr-color-text)] - Signature ink.
 * @cssprop [--lr-pdf-viewer-annotation-active-color=var(--lr-focus-ring-color)] - Outline of the active annotation.
 * @cssprop [--lr-pdf-viewer-form-field-bg=var(--lr-color-brand-quiet)] - Fill of AcroForm controls.
 * @cssprop [--lr-pdf-viewer-height=var(--lr-size-24rem)] - Block size of the virtualized page list. Ignored while `fill` is set.
 * @cssprop [--lr-pdf-viewer-toolbar-bg=var(--lr-color-brand-quiet)] - Background of the `toolbar` part.
 * @cssprop [--lr-pdf-viewer-toolbar-button-hover-bg=var(--lr-color-surface)] - Hover fill of the toolbar buttons.
 * @cssprop --lr-viewer-pager-button-hover-bg - Hover fill and press tint base for the pager buttons.
 * @cssprop [--lr-pdf-viewer-text-selection-bg=var(--lr-color-brand-quiet)] - Background of a native text selection over a `text-span`.
 * @cssprop [--lr-pdf-viewer-search-match-bg=color-mix(in srgb, var(--lr-color-warning) 30%, transparent)] - Background of a painted, non-active search match. It lies over the text, so keep it translucent.
 * @cssprop [--lr-pdf-viewer-search-match-active-bg=color-mix(in srgb, var(--lr-color-warning) 45%, transparent)] - Background of the currently active search match, which also has an outline. Keep it translucent.
 * @status stable
 * @since 4.0.0
 */
export class LyraPdfViewer extends DocumentAnchorTarget(LyraPdfViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    cancel: LYRA_DEFAULT_cancel,
    documentPreviewEmpty: LYRA_DEFAULT_documentPreviewEmpty,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewTypeDocument: LYRA_DEFAULT_documentPreviewTypeDocument,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    loading: LYRA_DEFAULT_loading,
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
    treeLimit: LYRA_DEFAULT_treeLimit,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, srOnly, viewerLoadingStyles];

  protected static override collectionSupport = collectionSupport;

  protected static override readonly immutableEventDetails = Object.freeze([
    'lr-annotation-create-request',
    'lr-annotation-update-request',
    'lr-annotation-delete-request',
    'lr-annotation-change',
    'lr-form-field-input',
    'lr-form-field-change',
  ]);

  protected static override readonly identityEventDetailProperties = Object.freeze({
    // Already the bounded, deeply frozen snapshots the getters return; keep that identity.
    'lr-annotation-change': Object.freeze(['annotations', 'annotation']),
    'lr-annotation-create-request': Object.freeze(['annotation']),
    'lr-annotation-update-request': Object.freeze(['annotation', 'previous']),
    'lr-annotation-delete-request': Object.freeze(['annotation']),
    'lr-form-field-input': Object.freeze(['values', 'value']),
    'lr-form-field-change': Object.freeze(['values', 'value']),
  });

  /** URL to fetch and render as a PDF document. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Local document bytes. A Blob (including File) or ArrayBuffer takes precedence over src. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  get #documentSource(): Blob | ArrayBuffer | string {
    return this.data ?? this.src;
  }

  /** External PDF link policy: `'event'` (default) emits cancelable `lr-link-activate`, `'off'`
   *  keeps PDF links inert, and `'native'` opens uncanceled links in a new tab with
   *  `noopener,noreferrer`. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';
  /** Display name used as the document's accessible label fallback. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** One-based current page, clamped to the loaded document's page count. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** Page zoom multiplier, clamped to the range 0.25–4. */
  @property({ converter: blankNumberConverter(1), reflect: true }) zoom = 1;

  /**
   * Resize zoom to fit the current page's width or whole page. Manual zoom exits fit mode.
   * @default 'none'
   */
  @property({ reflect: true, converter: FIT_CONVERTER }) fit: LyraPdfViewerFit = 'none';

  /**
   * Show text controls or a single row of icon buttons with localized accessible names.
   * @default 'standard'
   */
  @property({ reflect: true, converter: TOOLBAR_CONVERTER }) toolbar: LyraPdfViewerToolbar = 'standard';

  /** A CSS length (e.g. `"30rem"`) overriding `--lr-pdf-viewer-height`. Invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  /** Fills a parent with a definite block size so the page list becomes the single scroller. */
  @property({ type: Boolean, reflect: true }) fill = false;
  /** URL of the `pdfjs-dist` web worker chunk (`pdfjs-dist/build/pdf.worker.min.mjs`). */
  @property({ attribute: 'worker-src', converter: declaredDefaultConverter('') }) workerSrc = '';
  /** Safe-origin URL of the `pdfjs-dist` character-map directory (`cmaps/`) for CJK and non-Latin
   *  PDFs. Validated via `safeFetchUrlFor(this, url)` and forwarded to `pdfjs.getDocument()`
   *  alongside `cMapPacked: true`; unsafe or empty URLs are ignored. */
  @property({ attribute: 'c-map-url', converter: declaredDefaultConverter('') }) cMapUrl = '';
  /** Safe-origin URL of the `pdfjs-dist` standard font data directory (`standard_fonts/`) for PDFs
   *  that omit embedded standard fonts. Validated via `safeFetchUrlFor(this, url)` and forwarded
   *  to `pdfjs.getDocument()`; unsafe or empty URLs are ignored. */
  @property({ attribute: 'standard-font-data-url', converter: declaredDefaultConverter('') }) standardFontDataUrl = '';

  /** Shows the annotation toolbar and lets the user create, comment on, delete, undo and redo annotations. */
  @property({ type: Boolean, reflect: true }) annotate = false;

  /**
   * The active annotation tool while `annotate` is set. An unknown value normalizes to `select`.
   * @default 'select'
   */
  @property({ attribute: 'annotation-tool', reflect: true, converter: ANNOTATION_TOOL_CONVERTER })
  annotationTool: LyraPdfAnnotationTool = 'select';

  /** Id of the active annotation, or `null`. Set by activation; assignable. */
  @property({ attribute: 'active-annotation-id' }) activeAnnotationId: string | null = null;
  /** Renders the document's AcroForm fields as native controls over the pages. */
  @property({ type: Boolean, reflect: true }) forms = false;

  /** Annotations over the document. Assignment stores a validated, deeply frozen copy, clears undo
   *  history and fires nothing. */
  @property({ attribute: false })
  get annotations(): readonly LyraPdfAnnotation[] { return this.annotationsController.annotations; }
  set annotations(value: readonly LyraPdfAnnotation[]) { this.annotationsController.annotations = value; }

  /** AcroForm values keyed by field name. Assignment stores a frozen null-prototype copy and fires nothing. */
  @property({ attribute: false })
  get formValues(): LyraPdfFormValues { return this.formsController.formValues; }
  set formValues(value: LyraPdfFormValues) { this.formsController.formValues = value; }

  /** Anchor kinds this viewer resolves. */
  override readonly anchorKinds = ['page', 'text-quote', 'region'] as const;

  @state() private loadState: PdfLoadState = { kind: 'idle' };
  readonly #pageViewerState = new PageViewerSnapshotController();
  @state() private scrollDrivenPage = false;
  #firstVisiblePage = 1;
  #visiblePages = { start: 1, end: 1 };
  /** The last `page` this viewer took in, from an update or from scrolling. Any other value is a jump. */
  #knownPage = 1;
  /** The last `page` taken into `#navigation`, or set by this viewer itself. */
  #countedPage = 1;
  #anchorRequest?: NavigationRequest;
  /** Whether the reader has used a scroll input since this viewer last moved by itself. */
  #scrollInput = false;
  /** Whether the page this viewer last moved to has come into view. Until then its animated scroll
   *  passes other pages; any later scrolling is the reader's, also without an input event. */
  #arrived = true;
  readonly #navigation = new NavigationIntent<Extract<PdfLoadState, { kind: 'ready' }>>(
    () => this.#currentDocument(), () => this.#noteAssignedPage(),
  );
  /** Set from a jump until the first range change that the list no longer holds the jump against. */
  #jumpHeld = false;
  #viewportWasHidden = false;
  #pendingRevealPage: number | null = null;
  #revealGeneration = 0;
  #lastObservedVisibleStart = 1;
  #observedViewport?: HTMLElement | null;
  #virtualListCache?: LyraVirtualList;
  #scrollContainerCache?: HTMLElement;
  readonly #viewportObserver = new OwnedResizeObserver(this, () => this.#onViewportResize());
  readonly #revealFrame = new OwnedFrame(this);
  private loadLibrary: (workerSrc?: string | null, context?: PdfWorkerUrlContext) => Promise<PdfJsApi | null> = loadPdfJs;
  /** @internal Replaced by tests to observe or fail the lazy annotation runtime. */
  private loadAnnotationRuntime: () => Promise<PdfAnnotationRuntime> = () => PdfAnnotationsBridge.loadDefaultRuntime();
  #loadWorkerSrc = '';
  #loadCMapUrl = '';
  #loadStandardFontDataUrl = '';
  #pendingTransport?: object;
  readonly #sourceHost = new ViewerSourceHostController<Blob | ArrayBuffer | string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.#documentSource,
    isSuperseded: () => this.#loadWorkerSrc !== this.workerSrc
      || this.#loadCMapUrl !== this.cMapUrl
      || this.#loadStandardFontDataUrl !== this.standardFontDataUrl,
    load: (response, token) => this.#parseDocument(response, token),
    onError: (payload, token) => this.#reportLoadError(payload, token),
    onDetached: () => this.#teardownDetachedDocument(),
    retainAcrossMove: () => this.#pendingTransport === undefined,
  });
  #pendingDocument?: { task: PdfLoadingTaskApi; retired: boolean };
  private readonly pageCanvases = new Map<number, HTMLCanvasElement>();
  private readonly textLayerContainers = new Map<number, HTMLElement>();
  private textSelectionCleanup?: () => void;
  #pdfPageSourceCount = -1;
  #pdfPageSource: LyraVirtualListIndexedSource<number> = createPageNumberSource(0);

  private readonly searchState = new ViewerSearchState<PdfSearchMatch[]>(
    () => [],
    (detail) => this.emit('lr-search-change', detail),
    () => this.requestUpdate(),
  );
  #textIndexLocale?: string;
  #pendingSearchResetEvent = false;
  #focusedToolbarPart: string | null = null;

  #bindPages(): PdfPages {
    const viewer = this;
    return {
      canvases: this.pageCanvases,
      layers: this.textLayerContainers,
      textPending: (page) => this.renderer.textPending(page),
      jumpTimeout: () => this.anchorTimeoutMs,
      heightsSettled: () => this.renderer.heightsSettled(),
      get loadState() { return viewer.loadState; },
      currentDocument: this.#currentDocument.bind(this),
      locale: () => this.effectiveLocale,
      navigation: this.#navigation,
      showPage: (page) => this.#showPage(page),
    };
  }

  readonly #pages = this.#bindPages();
  private readonly lazyParts = new LazyPartFailures(this, () => this.#sourceHost.announcements, () => this.localize('agentQuestionFormLoadFailed'),
    () => this.loadState.kind !== 'idle' && this.loadState.kind !== 'error');
  private readonly lazyTools = new LazyPartFailures(this, () => this.#sourceHost.announcements, () => this.localize('pdfViewerAnnotationsUnavailable'));
  // @renderController PdfSearchBridge
  private readonly finder = new PdfSearchBridge(
    this,
    this.#pages,
    this.searchState,
    (page) => {
      this.scrollDrivenPage = false;
      this.#setOwnPage(page);
    },
    () => this.#ensureHighlightLayerChild(),
    this.lazyParts,
  );
  // @renderController PdfFormsBridge
  private readonly formsController = new PdfFormsBridge(this, {
    locale: () => this.effectiveLocale,
    localize: (key, fallback, values) => this.localize(key as keyof LyraLocaleStrings, fallback, values),
    currentDocument: () => this.#currentDocument(),
    annotationRuntime: () => this.annotationsController.runtime,
    refreshPageRows: () => this.#refreshPageRows(),
    rerenderPage: (pageNumber) => {
      const canvas = this.pageCanvases.get(pageNumber);
      if (canvas) void this.renderer.renderPage(pageNumber, canvas);
    },
    announcePolite: (message) => this.#sourceHost.announcements.announcePolite(message),
    openSignatureDialog: (page, rect, field, opener) => this.annotationsController.openSignatureDialog(page, rect, field, opener),
    emitFormField: (committed, detail) => {
      if (committed) this.emit('lr-form-field-change', detail);
      else this.emit('lr-form-field-input', detail);
    },
    emitLinkActivate: (href) => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented,
  }, this.lazyTools);
  // @renderController PdfAnnotationsBridge
  private readonly annotationsController = new PdfAnnotationsBridge(this, {
    locale: () => this.effectiveLocale,
    direction: () => this.effectiveDirection,
    localize: (key, fallback, values) => this.localize(key as keyof LyraLocaleStrings, fallback, values),
    loadState: () => this.loadState,
    currentDocument: () => this.#currentDocument(),
    sourceIdentity: () => ({
      source: this.#documentSource,
      workerSrc: this.workerSrc,
      cMapUrl: this.cMapUrl,
      standardFontDataUrl: this.standardFontDataUrl,
    }),
    pageGeometries: () => this.formsController.pageGeometries,
    textLayerContainers: () => this.textLayerContainers,
    loadRuntime: () => this.loadAnnotationRuntime(),
    refreshPageRows: () => this.#refreshPageRows(),
    rerenderMountedPages: () => this.#rerenderMountedPages(),
    announcePolite: (message) => this.#sourceHost.announcements.announcePolite(message),
    emitRequest: (event, detail, init) => this.emit(event, detail, init),
    emitChange: (detail) => this.emit('lr-annotation-change', detail),
    emitActivate: (annotationId) => this.emit('lr-annotation-activate', { annotationId }),
  }, this.lazyTools);
  // @renderController PdfPageRenderer
  private readonly renderer = new PdfPageRenderer(this, this.#pages, this.finder, {
    loadLibrary: () => this.loadLibrary(this.workerSrc || null, this.#workerUrlContext()),
    prepareAnnotations: (pageNumber, page, doc, viewport) => this.formsController.prepareAnnotations(pageNumber, page, doc, viewport),
    cancelDrawing: (number) => this.annotationsController.drawingController?.cancelForPage(number),
    releaseAnnotations: (number) => this.formsController.releasePage(number),
    hasNativeFields: (number) => this.formsController.hasNativeFields(number),
    onRenderError: (error) => this.emit('lr-render-error', { error }),
    pageFailedText: this.#pageFailedText.bind(this),
    announcePageFailure: (number) => this.#sourceHost.announcements.announcePolite(this.#pageFailedText(number)),
    isScrollDrivenPage: () => this.scrollDrivenPage,
  });

  // Internal controller seams preserved for focused white-box tests.
  protected get pageText() { return this.finder.textController; }
  protected get annotationRuntimeState() { return this.annotationsController.runtimeState; }
  protected get drawingController() { return this.annotationsController.drawingController; }
  protected get commentEditor() { return this.annotationsController.commentEditor; }
  protected set commentEditor(value: PdfCommentEditorState | undefined) { this.annotationsController.commentEditor = value; }
  protected get commentOpener() { return this.annotationsController.commentOpener; }
  protected set commentOpener(value: HTMLElement | null) { this.annotationsController.commentOpener = value; }
  protected get signatureRequest() { return this.annotationsController.signatureRequest; }
  protected set signatureRequest(value: PdfSignatureRequestState | undefined) { this.annotationsController.signatureRequest = value; }
  protected get signatureDrawn() { return this.annotationsController.signatureDrawn; }
  protected set signatureDrawn(value: boolean) { this.annotationsController.signatureDrawn = value; }
  protected get lastTextSelection() { return this.annotationsController.lastTextSelection; }
  protected set lastTextSelection(value: Range | undefined) { this.annotationsController.lastTextSelection = value; }
  protected openCommentEditor(target: PdfCommentEditorState): void { this.annotationsController.openCommentEditor(target); }
  protected openSignatureDialog(page: number, rect: LyraPdfRect, field: string | undefined, opener?: HTMLElement | null): void {
    this.annotationsController.openSignatureDialog(page, rect, field, opener);
  }
  protected cancelSignature = (): void => { this.annotationsController.cancelSignature(); };

  /** Atomic readonly state for page-rail and other page-addressed integrations. */
  get pageViewerSnapshot(): LyraPageViewerSnapshot {
    return this.#pageViewerState.value;
  }
  set pageViewerSnapshot(_value: LyraPageViewerSnapshot) {
    // Deliberate no-op; `pageViewerSnapshot` is always the latest published transaction snapshot.
  }

  #sourceConfigChanged(changed: PropertyValues): boolean {
    return changed.has('data')
      || (this.data == null && changed.has('src'))
      || changed.has('workerSrc')
      || changed.has('cMapUrl')
      || changed.has('standardFontDataUrl');
  }

  protected override willUpdate(changed: PropertyValues): void {
    if (
      (changed.has('data') && (changed.get('data') != null || Boolean(this.src)))
      || (this.data == null && changed.has('src') && changed.get('src'))
    ) this.cancelPendingAnchor();
    super.willUpdate(changed);
    this.#focusedToolbarPart = captureFocusedButtonPart(this);
    // An anchor assigned in this same update has already counted the page and stays.
    this.#noteAssignedPage();
    if (changed.has('page')) this.#setOwnPage(this.#clampPage(this.page));
    if (this.page !== this.#knownPage) this.scrollDrivenPage = false;
    this.#knownPage = this.page;
    if (!this.scrollDrivenPage && (changed.has('page') || changed.has('scrollDrivenPage'))) this.#jumpHeld = true;
    if (changed.has('forms') && this.forms) this.formsController.clearFailedFields();
    if (changed.has('zoom')) {
      this.zoom = finiteRange(this.zoom, 1, MIN_ZOOM, MAX_ZOOM);
      if (changed.get('zoom') !== undefined && this.zoom !== this.renderer.fittedZoom && !changed.has('fit')) {
        this.fit = 'none';
      }
      this.renderer.fittedZoom = undefined;
      this.#rerenderMountedPages();
    }
    this.annotationsController.onWillUpdate(changed);
    if (changed.has('forms') && changed.get('forms') !== undefined && !changed.has('zoom')) this.#rerenderMountedPages();
    if (this.#sourceConfigChanged(changed)) {
      this.#pendingSearchResetEvent ||= this.searchState.dirty;
      this.finder.resetSearchState();
    }
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const focusedPart = this.#focusedToolbarPart;
    this.#focusedToolbarPart = null;
    keepPdfToolbarFocus(this, focusedPart);
    if (changed.has('fit') || changed.has('page') || changed.has('loadState')) {
      this.scheduleAfterUpdate(this.renderer.updateFit, 'pdf-fit');
    }
    const locale = this.effectiveLocale;
    const localeChanged = this.#textIndexLocale !== undefined && this.#textIndexLocale !== locale;
    this.#textIndexLocale = locale;
    if (localeChanged) this.finder.clearIndexes();
    if (localeChanged || changed.has('strings')) {
      this.renderer.refreshFailures();
      this.#refreshPageRows();
    }
    if (this.loadState.kind === 'ready' && this.isConnected) {
      this.#ensureVirtualListChild();
    }
    if (changed.has('loadState') && this.loadState.kind === 'ready' && this.isConnected) {
      const base = this.shadowRoot?.querySelector('[part="base"]');
      if (base) this.bindTextSelection(base);
    }
    if (changed.has('loadState')) this.#syncViewportObserver();
    this.#sourceHost.announceLoad(this.loadState);
    if (this.#sourceConfigChanged(changed)) {
      this.scheduleAfterUpdate(() => { void this.load(); }, 'pdf-load');
      this.finder.clearHighlights();
      this.renderer.failures.clear();
      this.finder.clearText();
      if (this.#pendingSearchResetEvent) {
        this.#pendingSearchResetEvent = false;
        this.searchState.emit();
      }
    }
    if (changed.has('page') && this.loadState.kind === 'ready') {
      this.renderer.scheduleVisibilitySync();
      if (!this.scrollDrivenPage) {
        if (!this.#hasVisibleViewport()) {
          this.#viewportWasHidden = true;
          this.#pendingRevealPage = this.page;
        } else if (this.#pendingRevealPage !== null) {
          this.#revealGeneration += 1;
          this.#revealFrame.cancel();
          this.#pendingRevealPage = null;
        }
      }
      if (changed.get('page') !== this.page && !this.scrollDrivenPage) {
        const numberFormat = getNumberFormat(this.effectiveLocale);
        this.#sourceHost.announcements.announce(
          this.localize('pdfViewerPageOf', undefined, {
            page: numberFormat.format(this.page),
            total: numberFormat.format(this.loadState.pageCount),
          }),
        );
      }
      if (changed.get('page') !== this.page) {
        this.emit('lr-page-change', { page: this.page, pageCount: this.loadState.pageCount });
      }
      this.#publishPageViewerSnapshot('ready', this.loadState.pageCount);
    }
    if (changed.has('zoom') && changed.get('zoom') !== undefined && changed.get('zoom') !== this.zoom) {
      if (this.loadState.kind === 'ready') {
        this.#sourceHost.announcements.announce(this.localize('pdfViewerCurrentZoom', undefined, {
          percent: getNumberFormat(this.effectiveLocale).format(Math.round(this.zoom * 100)),
        }));
      }
      this.emit('lr-zoom-change', { zoom: this.zoom });
    }
    if (changed.has('highlights') || changed.has('activeHighlightId') || localeChanged) {
      this.finder.resolveMountedPageHighlights();
    }
    if (changed.has('activeHighlightId')) this.finder.updateActiveHighlight();
    this.annotationsController.onUpdated(changed);
    if (changed.has('forms') && this.forms) this.formsController.ensureLoaded();
    // Forms and page links share one module.
    if (!this.forms && this.links === 'off') this.lazyTools.forget('forms');
    if (changed.has('links')) this.formsController.ensureMountedLinks();
    if (
      changed.has('annotations') || changed.has('activeAnnotationId') || changed.has('annotate')
      || changed.has('annotationTool') || changed.has('forms') || changed.has('formValues')
      || changed.has('links')
    ) this.#refreshPageRows();
    if (localeChanged && this.searchState.query.trim()) {
      this.scheduleAfterUpdate(() => { void this.search(this.searchState.query); }, 'pdf-search');
    }
  }

  protected override createRenderRoot(): HTMLElement | DocumentFragment {
    const root = super.createRenderRoot();
    containShadowChildEvents(root, PDF_CHILD_EVENTS);
    return root;
  }

  protected override getUpdateComplete(): Promise<boolean> {
    return awaitLazyChildren(this, this.annotationsController.awaitUpdateComplete(super.getUpdateComplete()));
  }

  #ensureVirtualListChild(): void {
    const pending = this.lazyParts.children('pdf-viewer', this.renderRoot, 'pages');
    if (!pending) return;
    trackLazyChildLoad(
      this,
      pending.then(() => {
        if (this.isConnected && this.loadState.kind === 'ready') {
          this.#syncViewportObserver();
          this.renderer.scheduleUpdateFit();
        }
      }),
    );
  }

  #ensureHighlightLayerChild(): void {
    const listRoot = this.#virtualList()?.shadowRoot;
    if (!listRoot) return;
    void this.lazyParts.children('pdf-viewer', listRoot, 'highlights');
  }

  override firstUpdated(changed: PropertyValues): void {
    super.firstUpdated(changed);
    const base = this.shadowRoot?.querySelector('[part="base"]') as HTMLElement | null;
    if (base) this.bindTextSelection(base);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const moved = this.#sourceHost.connect();
    if (this.hasUpdated) {
      const base = this.shadowRoot?.querySelector('[part="base"]') as HTMLElement | null;
      this.renderer.updateFit();
      this.#syncViewportObserver();
      if (base && !this.textSelectionCleanup) this.bindTextSelection(base);
      if (this.#documentSource && (!moved || this.#pendingTransport !== undefined)) {
        this.scheduleAfterUpdate(() => { void this.load(); }, 'pdf-load');
      } else if (this.page > 1 && this.loadState.kind === 'ready' && !this.#viewportWasHidden) {
        // The browser scrolls a moved list back to its top.
        this.#handleViewportReveal();
      }
    }
  }

  override disconnectedCallback(): void {
    this.renderer.disconnectFit();
    this.#resetViewportVisibility();
    this.textSelectionCleanup?.();
    this.textSelectionCleanup = undefined;
    this.annotationsController.disconnect();
    this.#sourceHost.disconnect();
    super.disconnectedCallback();
    this.#sourceHost.scheduleDetach();
  }

  #retireDocumentWork(): void {
    this.finder.cancelAnchor();
    this.renderer.retireDocumentWork();
  }

  #teardownDetachedDocument(): void {
    this.#sourceHost.cancel();
    this.#resetViewportVisibility();
    this.#retirePendingDocument();
    this.finder.resetSearchState();
    this.finder.clearResources();
    this.#pendingSearchResetEvent = false;
    this.#retireDocumentWork();
    this.#resetDocumentOverlays();
    this.renderer.releasePages();
    this.finder.clearText();
    this.#destroyLoadedDoc();
    this.#sourceHost.loadedSource = '';
    this.#virtualListCache = undefined;
    this.#scrollContainerCache = undefined;
    this.loadState = { kind: 'idle' };
    this.#pageViewerState.reset();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.#sourceHost.detached.flush();
    this.#resetViewportVisibility();
    this.renderer.cancelPendingPageMountWaits();
    this.#sourceHost.announcements.adopted();
  }

  #destroyLoadedDoc(): void {
    if (this.loadState.kind === 'ready') this.#destroyDocumentResource(this.loadState.doc);
  }

  #retirePendingDocument(): void {
    const pending = this.#pendingDocument;
    this.#pendingDocument = undefined;
    if (!pending || pending.retired) return;
    pending.retired = true;
    this.#destroyDocumentResource(pending.task);
  }

  #destroyDocumentResource(resource: PdfDocumentApi | PdfLoadingTaskApi): void {
    try {
      void Promise.resolve(resource.destroy?.()).catch(() => {});
    } catch {
      // A broken peer teardown must not prevent replacement or detached-state cleanup.
    }
  }

  #clampPage(value: number): number {
    const pageCount = this.loadState.kind === 'ready' ? this.loadState.pageCount : 1;
    const rounded = Math.round(finiteNumber(value, 1));
    return finiteRange(rounded, 1, 1, pageCount);
  }

  #publishPageViewerSnapshot(
    status: LyraPageViewerSnapshot['status'],
    pageCount: number,
  ): void {
    const snapshot = this.#pageViewerState.publish(
      status,
      this.#clampPage(this.page),
      finiteCount(pageCount, 0, VIEWER_PAGE_COUNT_LIMIT),
    );
    if (!snapshot) return;
    if (this.isConnected) this.emit('lr-page-viewer-state-change', { snapshot });
  }

  #indexedPages(count: number): LyraVirtualListIndexedSource<number> {
    if (count !== this.#pdfPageSourceCount) {
      this.#pdfPageSourceCount = count;
      this.#pdfPageSource = createPageNumberSource(count);
    }
    return this.#pdfPageSource;
  }

  #resetDocumentOverlays(): void {
    this.annotationsController.resetDocumentState();
    this.formsController.reset();
  }

  private async load(): Promise<void> {
    const src = this.#documentSource;
    const workerSrc = this.workerSrc;
    const cMapUrl = this.cMapUrl;
    const standardFontDataUrl = this.standardFontDataUrl;
    this.#loadWorkerSrc = workerSrc;
    this.#loadCMapUrl = cMapUrl;
    this.#loadStandardFontDataUrl = standardFontDataUrl;
    this.#sourceHost.loadedSource = src;
    this.#sourceHost.cancel();
    this.#firstVisiblePage = 1;
    this.#visiblePages = { start: 1, end: 1 };
    this.#resetViewportVisibility();
    this.#retirePendingDocument();
    this.#retireDocumentWork();
    this.#resetDocumentOverlays();
    this.finder.clearText();
    this.#pageViewerState.advance();
    this.#destroyLoadedDoc();
    if (!src) {
      this.loadState = { kind: 'idle' };
      this.#publishPageViewerSnapshot('idle', 0);
      return;
    }
    const transport = {};
    this.#pendingTransport = transport;
    this.loadState = { kind: 'loading' };
    try {
      if (this.data != null || resolveOwnerFetchTarget(this, src)) this.#publishPageViewerSnapshot('loading', 0);
      if (
        this.isConnected
        && src === this.#documentSource
        && workerSrc === this.workerSrc
        && cMapUrl === this.cMapUrl
        && standardFontDataUrl === this.standardFontDataUrl
      ) {
        await this.#sourceHost.begin(this.src, this.data, src);
      }
    } finally {
      if (this.#pendingTransport === transport) this.#pendingTransport = undefined;
    }
  }

  #currentDocument(): Extract<PdfLoadState, { kind: 'ready' }> | undefined {
    return !this.#sourceHost.detached.scheduled
      && this.loadState.kind === 'ready'
      && this.#sourceHost.isSourceCurrent()
      ? this.loadState
      : undefined;
  }

  #isLoadStale(token: ViewerSourceToken): boolean {
    return this.#sourceHost.isSuperseded(token);
  }

  #workerUrlContext(): PdfWorkerUrlContext {
    const view = this.ownerDocument.defaultView;
    return {
      baseURI: this.ownerDocument.baseURI,
      documentLocation: view?.location ?? null,
      URL: view?.URL ?? URL,
    };
  }

  async #parseDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    if (this.#isLoadStale(token)) return;
    const data = await this.#sourceHost.readArrayBuffer(response);
    if (this.#isLoadStale(token)) return;
    const virtualListReady = registerForRoot(this.renderRoot, [tag('virtual-list')], () => import('../../lr-virtual-list.js')).catch((error: unknown) => {
      // The pages of a scope cannot be shown without its own list.
      if (scopeOf(this.renderRoot)) return { error };
      return undefined;
    });
    const pdfjsLib = await this.loadLibrary(this.workerSrc || null, this.#workerUrlContext());
    if (this.#isLoadStale(token)) return;
    if (!pdfjsLib) {
      throw new LyraUserFacingError(
        this.localize('pdfViewerMissingLibrary'),
        (localize) => localize('pdfViewerMissingLibrary'),
      );
    }

    const safeCMapUrl = this.cMapUrl.trim() ? safeFetchUrlFor(this, this.cMapUrl) : null;
    const safeStandardFontDataUrl = this.standardFontDataUrl.trim()
      ? safeFetchUrlFor(this, this.standardFontDataUrl)
      : null;
    const options: PdfDocumentOptions = {
      data,
      maxImageSize: MAX_PDF_IMAGE_PIXELS,
      canvasMaxAreaInBytes: MAX_PDF_DECODED_IMAGE_BYTES,
      ...(safeCMapUrl ? { cMapUrl: safeCMapUrl, cMapPacked: true } : {}),
      ...(safeStandardFontDataUrl ? { standardFontDataUrl: safeStandardFontDataUrl } : {}),
    };

    let task: PdfLoadingTaskApi;
    try {
      task = pdfjsLib.getDocument(options);
    } catch (error) {
      throw pdfWorkerConfigurationFailure(error);
    }
    const pending = { task, retired: false };
    if (this.#isLoadStale(token)) {
      pending.retired = true;
      this.#destroyDocumentResource(pending.task);
    } else {
      this.#pendingDocument = pending;
      this.#pendingTransport = undefined;
    }
    let doc: PdfDocumentApi;
    try {
      doc = await pending.task.promise;
    } catch (error) {
      if (this.#pendingDocument === pending) this.#retirePendingDocument();
      throw pdfWorkerConfigurationFailure(error);
    }
    if (this.#pendingDocument === pending) this.#pendingDocument = undefined;
    if (pending.retired || this.#isLoadStale(token)) {
      if (!pending.retired || !pending.task.destroy) await doc.destroy?.();
      return;
    }
    const pageCount = finiteCount(doc.numPages, 0, VIEWER_PAGE_COUNT_LIMIT);
    if (pageCount < 1 || pageCount !== doc.numPages) {
      await doc.destroy?.();
      throw new LyraUserFacingError(
        this.localize('documentPreviewResourceTooLarge'),
        (localize) => localize('documentPreviewResourceTooLarge'),
      );
    }
    const listFailure = await virtualListReady as { readonly error?: unknown } | undefined;
    if (listFailure?.error && !this.#isLoadStale(token)) {
      await doc.destroy?.();
      throw listFailure.error;
    }
    if (this.#isLoadStale(token)) {
      await doc.destroy?.();
      return;
    }
    this.#setOwnPage(1);
    this.loadState = { kind: 'ready', doc, pageCount };
    this.#publishPageViewerSnapshot('ready', pageCount);
    if (!this.#isLoadStale(token)) this.emit('lr-load', { pageCount });
  }

  #reportLoadError({ failure: error, message, rawError }: ViewerSourceErrorPayload, token: ViewerSourceToken): void {
    const missingWorker = rawError instanceof PdfWorkerConfigurationError;
    this.loadState = { kind: 'error', message };
    this.#publishPageViewerSnapshot('error', 0);
    if (missingWorker && !this.#isLoadStale(token)) {
      this.emit('lr-viewer-diagnostic', {
        diagnostic: {
          code: 'pdf-worker-unconfigured',
          severity: 'error',
          fatal: true,
          source: 'pdfjs-dist',
          cause: rawError.cause,
        },
      });
    }
    if (!this.#isLoadStale(token)) this.emit('lr-render-error', { error: missingWorker ? rawError.cause : error });
  }

  /** Advances to the next page; the page stays clamped to the last page. */
  nextPage(): void { this.#navigation.begin().claim(); this.scrollDrivenPage = false; this.#setPage(this.page + 1); }
  /** Goes back to the previous page; the page stays clamped to the first page. */
  previousPage(): void { this.#navigation.begin().claim(); this.scrollDrivenPage = false; this.#setPage(this.page - 1); }
  /** Increases `zoom` by one step (0.25), clamped to the maximum zoom of 4. */
  zoomIn(): void { this.#setZoom(this.zoom + ZOOM_STEP); }
  /** Decreases `zoom` by one step (0.25), clamped to the minimum zoom of 0.25. */
  zoomOut(): void { this.#setZoom(this.zoom - ZOOM_STEP); }

  /** Sets `page` and resolves once the target page's canvas has mounted inside the virtual list. */
  async goToPage(page: number): Promise<boolean> {
    const ready = this.#currentDocument();
    if (!ready) return false;
    if (!Number.isInteger(page) || page < 1 || page > ready.pageCount) return false;
    this.#navigation.begin().claim();
    return this.#showPage(page);
  }

  constructor() {
    super();
    onScrollInput(this, () => { this.#scrollInput = true; });
  }

  #isInView(page: number): boolean {
    return page >= this.#visiblePages.start && page <= this.#visiblePages.end;
  }

  /** Takes in a page the reader or the application moved to since the last look. */
  #noteAssignedPage(): void {
    if (Object.is(this.page, this.#countedPage)) return;
    this.#countedPage = this.page;
    // A page set before a document is there is replaced by its first page and moves nothing.
    if (this.loadState.kind === 'ready') this.#navigation.begin().claim();
  }

  /** Sets a page nobody outside asked for by number: a jump, a search match, a clamp or a new document. */
  #setOwnPage(page: number): void {
    this.#noteAssignedPage();
    this.#scrollInput = false;
    this.#arrived = this.#isInView(page);
    this.page = this.#countedPage = page;
  }

  async #showPage(page: number): Promise<boolean> {
    const ready = this.#currentDocument();
    if (!ready || page > ready.pageCount) return false;
    if (page === this.page && this.pageCanvases.has(page)) {
      if (!this.#hasVisibleViewport()) {
        this.#viewportWasHidden = true;
        this.#pendingRevealPage = page;
      }
      return true;
    }
    this.scrollDrivenPage = false;
    this.#setOwnPage(page);
    if (!this.#hasVisibleViewport()) {
      this.#viewportWasHidden = true;
      this.#pendingRevealPage = page;
    }
    await this.updateComplete;
    if (!this.isConnected || this.#currentDocument() !== ready) return false;
    return this.renderer.waitForPageMount(page);
  }

  #setPage(value: number): void {
    const next = this.#clampPage(value);
    if (next !== this.page) this.page = next;
  }

  #setZoom(value: number): void {
    this.fit = 'none';
    const next = finiteRange(value, 1, MIN_ZOOM, MAX_ZOOM);
    if (next !== this.zoom) this.zoom = next;
  }

  override async scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    this.#withdrawAnchor();
    this.#anchorRequest = this.#navigation.begin(() => {
      this.#withdrawAnchor();
      this.yieldAnchor();
    });
    return super.scrollToAnchor(target);
  }

  protected override cancelPendingAnchor(): void {
    this.#withdrawAnchor();
    super.cancelPendingAnchor();
  }

  /** Ends the latest jump wherever it waits, so that it moves nothing any more. */
  #withdrawAnchor(): void {
    this.finder.cancelAnchor();
    this.#anchorRequest?.withdraw();
  }

  protected override applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    return this.finder.applyAnchor(anchor, this.#anchorRequest);
  }

  protected override computeSelectionAnchor(range: Range): LyraAnchor | null {
    const pageNumber = this.finder.pageForNode(range.startContainer);
    if (pageNumber == null) return null;
    this.annotationsController.handleSelectionRange(range);
    return this.finder.selectionAnchor(pageNumber, range);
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

  /** Raw reading-order text of one page, independent of DOM materialization. */
  getPageText(page: number): Promise<string> {
    return this.finder.getPageText(page);
  }

  /** Renders `page` into `canvas` at `width` CSS px (default 96), devicePixelRatio-aware. */
  renderPageThumbnail(page: number, canvas: HTMLCanvasElement, options?: { width?: number | undefined }): Promise<boolean> {
    return this.renderer.renderPageThumbnail(page, canvas, options);
  }

  private loadOutlineReader = (): Promise<typeof import('./pdf-outline.js')> => import('./pdf-outline.js');

  /** Maps pdf.js's `getOutline()` tree to `PdfOutlineItem[]`, empty when it cannot be read. */
  async getOutline(): Promise<PdfOutlineItem[]> {
    const doc = this.#currentDocument()?.doc;
    try {
      if (!doc?.getOutline) return [];
      // Start the peer read immediately, in parallel with the lazy mapper.
      const pendingRaw = doc.getOutline().catch(() => null);
      const reader = await this.loadOutlineReader();
      if (this.#currentDocument()?.doc !== doc) return [];
      return await reader.readPdfOutline(doc, () => this.#currentDocument()?.doc === doc, pendingRaw);
    } catch { return []; }
  }

  /** @internal Focused-test seam for one-scope-per-content-generation verification. */
  protected pdfTextScopeBuildCount(): number {
    return this.finder.scopeBuilds;
  }

  /** @internal Focused-test seam for occurrence-index reuse on one mounted page. */
  protected pdfTextQuoteScanCount(pageNumber: number): number {
    return this.finder.scanCount(pageNumber);
  }

  /** Case-insensitive substring search over every page's text. */
  search(query: string): Promise<number> {
    return this.#sourceHost.detached.scheduled ? Promise.resolve(0) : this.finder.search(query);
  }

  /** Advances to the next match, wrapping to the first after the last. */
  async searchNext(): Promise<boolean> {
    return this.finder.stepSearch(1);
  }

  /** Moves to the previous match, wrapping to the last before the first. */
  async searchPrevious(): Promise<boolean> {
    return this.finder.stepSearch(-1);
  }

  /** Clears the query, matches, and painted marks, and resets `lr-search-change`. */
  clearSearch(): void {
    this.finder.resetSearchState();
    this.finder.clearSearchPaint();
    this.searchState.emit();
  }

  /** Requests removal of the annotation with `id`. */
  deleteAnnotation(id: string): boolean {
    return this.annotationsController.deleteAnnotation(id);
  }

  /** Reverts the latest committed annotation change through the matching request event. */
  undo(): boolean {
    return this.annotationsController.undo();
  }

  /** Re-applies the latest undone change through the matching request event. */
  redo(): boolean {
    return this.annotationsController.redo();
  }

  private onPageClick(pageNumber: number, e: MouseEvent): void {
    const canvas = this.pageCanvases.get(pageNumber);
    const selection = canvas?.ownerDocument.defaultView?.getSelection();
    if (selection && !selection.isCollapsed) return;
    const base = this.shadowRoot?.querySelector('[part="base"]');
    if (base && hasExpandedTextSelection(base, this.selectionShadowRoots(base))) return;
    // Form controls, external links, and drawing surfaces own their own clicks.
    const own = e.composedPath().some((node) =>
      isElementNode(node) && /\b(form-layer|link-layer|annotation-surface)\b/.test(node.getAttribute('part') ?? ''));
    if (own) return;
    if (!canvas || this.annotationsController.activateAnnotationAt(pageNumber, canvas, e)) return;
    const highlightId = this.finder.hitTest(pageNumber, canvas, e);
    if (highlightId !== undefined) this.emit('lr-highlight-activate', { highlightId });
  }

  #onHighlightLayerActivate = (event: LyraHighlightLayerEventMap['lr-highlight-activate']): void => {
    event.stopPropagation();
    this.emit('lr-highlight-activate', event.detail);
  };

  #rerenderMountedPages(): void {
    this.renderer.renderMountedPages();
  }

  #virtualList(): LyraVirtualList | null {
    if (this.#virtualListCache?.isConnected) return this.#virtualListCache;
    const list = this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list')) ?? null;
    this.#virtualListCache = list ?? undefined;
    return list;
  }

  readonly #holdShownPage = (list?: Element): void => {
    if (list) requestActiveItemHold(list);
  };

  #scrollContainer(): HTMLElement | null {
    if (this.#scrollContainerCache?.isConnected) return this.#scrollContainerCache;
    const scroller = virtualListScrollContainer(this);
    this.#scrollContainerCache = scroller ?? undefined;
    return scroller;
  }

  #refreshPageRows(): void {
    const list = this.#virtualList();
    // Without its code the list is a plain element; it renders the present rows once it is defined.
    if (typeof list?.requestUpdate === 'function') list.requestUpdate('renderItem');
  }

  #pageFailedText(pageNumber: number): string {
    return this.localize('pdfViewerPageFailed', undefined, {
      page: getNumberFormat(this.effectiveLocale).format(pageNumber),
    });
  }

  #renderPageItem = (pageNumber: unknown): TemplateResult => {
    const number = pageNumber as number;
    return html`<div part="page" @click=${(e: MouseEvent) => this.onPageClick(number, e)}>
      <canvas part="page-canvas" ${ref(this.renderer.pageCanvasRef(number))}></canvas>
      <div part="page-error" hidden></div>
      <lr-highlight-layer
        ${ref(this.finder.highlightLayerRef(number))}
        .strings=${this.strings}
        aria-label=${this.localize('pdfViewerPageHighlights', undefined, { page: getNumberFormat(this.effectiveLocale).format(number) })}
        style=${styleMap({ position: 'absolute', 'inset-block-start': 'var(--lr-space-m)', 'inset-inline-start': '50%', transform: 'translateX(var(--_lr-pdf-viewer-highlight-shift, -50%))' })}
        @lr-highlight-activate=${this.#onHighlightLayerActivate}
      ></lr-highlight-layer>
      <div part="text-layer" ${ref(this.renderer.textLayerContainerRef(number))}></div>
      ${this.formsController.renderLinkLayer(number)}${this.formsController.renderFormLayer(number)}${this.annotationsController.renderPageLayer(number)}
    </div>`;
  };

  #hasVisibleViewport(): boolean {
    const scroller = this.#scrollContainer();
    if (scroller) return scroller.clientHeight > 0 && scroller.clientWidth > 0;
    const list = this.#virtualList();
    if (!list) return false;
    if (list.clientHeight > 0 && list.clientWidth > 0) return true;
    const hostRect = this.getBoundingClientRect();
    return hostRect.height > 0 && hostRect.width > 0;
  }

  #resetViewportVisibility(): void {
    this.#viewportObserver.clear();
    this.#observedViewport = undefined;
    this.#virtualListCache = undefined;
    this.#scrollContainerCache = undefined;
    this.#revealFrame.cancel();
    this.#revealGeneration += 1;
    this.#viewportWasHidden = false;
    this.#pendingRevealPage = null;
    this.#lastObservedVisibleStart = 1;
  }

  #syncViewportObserver(): void {
    const list = this.isConnected && this.loadState.kind === 'ready'
      ? this.#virtualList()
      : undefined;
    if (list !== this.#observedViewport) {
      this.#viewportObserver.clear();
      this.#observedViewport = list;
      if (list) {
        this.#viewportObserver.observe(list);
        const scroller = this.#scrollContainer();
        if (scroller) this.#viewportObserver.observe(scroller);
      }
    }
    if (list && !this.#hasVisibleViewport()) {
      this.#viewportWasHidden = true;
      if (this.#pendingRevealPage === null) this.#pendingRevealPage = this.page;
    }
  }

  #onViewportResize(): void {
    if (this.loadState.kind !== 'ready') return;
    if (!this.#hasVisibleViewport()) {
      this.#viewportWasHidden = true;
      this.#pendingRevealPage = this.page;
      this.#revealGeneration += 1;
      this.#revealFrame.cancel();
      return;
    }
    if (this.#viewportWasHidden) {
      this.#handleViewportReveal();
    }
  }

  #handleViewportReveal(): void {
    const target = this.#clampPage(this.#pendingRevealPage ?? this.page);
    this.#viewportWasHidden = false;
    this.#pendingRevealPage = target;
    this.#lastObservedVisibleStart = target;
    const generation = ++this.#revealGeneration;
    this.#revealFrame.cancel();
    void this.#restorePageAfterReveal(target, generation);
  }

  async #restorePageAfterReveal(target: number, generation: number): Promise<void> {
    const ready = this.#currentDocument();
    if (!ready) return;
    const scrollToTarget = (): boolean => {
      const list = this.#virtualList();
      if (typeof list?.scrollToIndex !== 'function' || !this.#hasVisibleViewport()) return false;
      list.scrollToIndex(target - 1, { align: 'start', behavior: 'instant' });
      return true;
    };
    scrollToTarget();
    await this.updateComplete;
    const list = this.#virtualList();
    if (list) await list.updateComplete;
    if (
      generation !== this.#revealGeneration
      || !this.isConnected
      || this.#currentDocument() !== ready
    ) return;
    if (!this.#hasVisibleViewport()) {
      this.#viewportWasHidden = true;
      this.#pendingRevealPage = target;
      return;
    }
    if (target > 1) scrollToTarget();
    this.#revealFrame.schedule(() => {
      if (target > 1) {
        const scroller = this.#scrollContainer();
        if (scroller && scroller.scrollTop === 0) scrollToTarget();
      }
      this.#revealFrame.schedule(() => {
        if (!this.#hasVisibleViewport()) {
          this.#viewportWasHidden = true;
          this.#pendingRevealPage = target;
          return;
        }
        this.#firstVisiblePage = this.#lastObservedVisibleStart;
        this.#pendingRevealPage = null;
      });
    });
  }

  #onVisibleRangeChanged = (event: CustomEvent<{ start: number; end: number }>): void => {
    event.stopPropagation();
    if (this.loadState.kind !== 'ready') return;
    if (!this.#hasVisibleViewport()) {
      this.#viewportWasHidden = true;
      this.#pendingRevealPage = this.page;
      return;
    }
    if (this.#viewportWasHidden) {
      this.#handleViewportReveal();
      return;
    }
    const next = this.#clampPage(event.detail.start + 1);
    const end = this.#clampPage(event.detail.end + 1);
    this.renderer.setVisibleRange(next, end);
    this.#visiblePages = { start: next, end };
    const arrived = this.#arrived;
    this.#arrived ||= this.#isInView(this.page);
    if (this.#pendingRevealPage !== null) {
      this.#lastObservedVisibleStart = next;
      return;
    }
    // Neither the scroll that serves a jump nor pages that change height around it are the reader's.
    if (this.page !== this.#knownPage || holdsActiveItem(event.currentTarget as Element)) {
      this.#firstVisiblePage = next;
      this.#jumpHeld = true;
      return;
    }
    const released = this.#jumpHeld;
    this.#jumpHeld = false;
    if (!released && next === this.#firstVisiblePage) return;
    this.#firstVisiblePage = next;
    // A jump may stop with its page below the first visible one, and the pages around it may still
    // settle; it stays current while shown, until the reader scrolls.
    const requested = released || (!this.scrollDrivenPage && !this.#scrollInput);
    if (next === this.page || (requested && this.#isInView(this.page))) return;
    this.scrollDrivenPage = true;
    this.page = this.#knownPage = next;
    if (arrived || this.#scrollInput) this.#noteAssignedPage();
    else this.#countedPage = next;
  };

  #stopInternalEvent = (event: Event): void => {
    event.stopPropagation();
  };

  #renderBody(): TemplateResult {
    switch (this.loadState.kind) {
      case 'ready': {
        return html`${renderPdfToolbar({
          page: this.page,
          pageCount: this.loadState.pageCount,
          zoom: this.zoom,
          compact: this.toolbar === 'compact',
          locale: this.effectiveLocale,
          localize: this.localize.bind(this),
          onPrevious: () => this.previousPage(),
          onNext: () => this.nextPage(),
          onZoomOut: () => this.zoomOut(),
          onZoomIn: () => this.zoomIn(),
        })}${this.annotationsController.renderAnnotationToolbar()}${this.annotationsController.renderAnnotationLimit()}${renderHighlightLimit(this, this.finder.highlightsCut?.shown ?? 0, this.finder.highlightsCut?.total ?? 0)}<lr-virtual-list part="pages" exportparts="page:page, page-canvas:page-canvas, page-error:page-error, page-error-visible:page-error-visible, text-layer:text-layer, text-span:text-span, search-match:search-match, search-match-active:search-match-active, annotation-layer:annotation-layer, annotation-highlight:annotation-highlight, annotation-ink:annotation-ink, annotation-rect:annotation-rect, annotation-note:annotation-note, annotation-signature:annotation-signature, annotation-active:annotation-active, annotation-targets:annotation-targets, annotation:annotation, annotation-surface:annotation-surface, annotation-draft:annotation-draft, annotation-marker:annotation-marker, form-layer:form-layer, form-field:form-field, form-field-text:form-field-text, form-field-checkbox:form-field-checkbox, form-field-radio:form-field-radio, form-field-choice:form-field-choice, form-field-signature:form-field-signature, form-limit:form-limit, link-layer:link-layer, pdf-link:pdf-link" .source=${this.#indexedPages(this.loadState.pageCount)} .renderItem=${this.#renderPageItem} ${ref(this.#holdShownPage)} .activeItemId=${this.scrollDrivenPage ? '' : this.page} @lr-visible-range-change=${this.#onVisibleRangeChanged} @lr-virtual-scroll=${this.#stopInternalEvent}></lr-virtual-list>`;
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
      @keydown=${this.annotationsController.onBaseKeydown}
    >${this.lazyParts.render()}${this.lazyTools.render('annotation-error')}${this.#renderBody()}${this.renderAnchorLiveRegion()}${this.annotationsController.renderSignatureDialog()}</div>`;
  }
}

declare global { interface HTMLElementTagNameMap { 'lr-pdf-viewer': LyraPdfViewer; } }
