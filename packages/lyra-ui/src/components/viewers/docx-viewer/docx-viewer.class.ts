import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { boundedViewerSearchQuery } from '../viewer-search-limits.js';
import { srOnly } from '../../../internal/a11y.js';
import {
  isResourceLimitError,
  LyraUserFacingError,
} from '../../../internal/resource-loader.js';
import { scrollToHeadingAnchor, scrollToResolvedRange } from '../../../internal/heading-anchor.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { invalidateLyraLocaleCache } from '../../../internal/localization-runtime.js';
import { Slugger } from '../../../internal/slugger.js';
import {
  DocumentAnchorTarget,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target.js';
import { buildQuoteAnchor, rangeFromTextQuoteMatch, rangesFromTextQuoteMatches, scopeFromElement, TEXT_QUOTE_LIMITS, type TextQuoteMatch, type TextQuoteMatches, type TextQuoteScope } from '../../../internal/text-quote.js';
import { createTextQuoteIndex, emptyTextQuoteMatches, type TextQuoteIndex } from '../../../internal/text-quote-index.js';
import {
  acquireHighlightHandle,
  hitTestHighlightRanges,
  paintHighlightTones,
  paintResolvedHighlights,
  supportsCustomHighlights,
  wrapTextRangeInMarks,
  unwrapTextMark,
  type HighlightHandle,
  type ResolvedHighlightRange,
  type TextMarkPaintBudget,
} from '../../../internal/text-highlights.js';
import type {
  LyraAnchor,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import { loadDocxDeps, type DocxDeps } from './docx-loader.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { regionHighlightLabel } from '../region-highlight-layer.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { hasCfbfMagic } from '../../../internal/file-signatures.js';
import { DOCX_ZIP_LIMITS } from '../../../internal/docx-zip-admission.js';
import { assertDocxArchiveWithinLimits } from './docx-resource-guard.js';
import { styles } from './docx-viewer.styles.js';
import { viewerErrorStyles, viewerFrameStyles } from '../viewer-frame.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
export type {
  LyraViewerDiagnostic,
  LyraViewerDiagnosticCode,
  LyraViewerDiagnosticEventDetail,
  LyraViewerDiagnosticSeverity,
} from '../viewer-diagnostics.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { ViewerSourceController, ViewerSourceUrlNotAllowedError, type ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import { ViewerLinks, type LyraViewerLinks } from '../../../internal/viewer-links.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import { sanitizePassiveMarkupFragment } from '../../../internal/passive-markup.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { ViewerSearchState } from '../../../internal/viewer-search.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_scrollerLabel, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewTypeDocument, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_documentViewerMissingSanitizer, LYRA_DEFAULT_docxViewerLabel, LYRA_DEFAULT_docxViewerMissingConverter, LYRA_DEFAULT_loadingDocument } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END


type FetchState =
  | { kind: 'idle' }
  | { kind: 'loading' }
  | { kind: 'loaded'; content: DocumentFragment }
  | { kind: 'error'; message: () => string };

/** One entry of `getHeadingTree()`'s document-ordered outline. Same shape as `<lr-markdown>`'s
 *  own `MarkdownHeadingItem` -- kept as a separate, structurally identical type rather than
 *  importing across component families, matching this library's per-component-family type
 *  boundary. */
export interface DocxHeadingItem {
  id: string;
  label: string;
  level: number;
}

const MAX_DOCX_SEARCH_MATCHES = 1_000;
const MAX_DOCX_PAINTED_SEARCH_MATCHES = 200;
const MAX_DOCX_CONVERSION_MESSAGES = 100;
const LARGE_DOCX_BLOCK_THRESHOLD = 64;
const MAX_DOCX_PAINTED_HIGHLIGHTS = 100;

interface NormalizedDocxConversion {
  readonly value: string;
  /** Opaque peer diagnostics are forwarded, never traversed or rendered by this component. */
  readonly messages: readonly unknown[];
}

/**
 * Admits the converter's one required string and a bounded own-data diagnostic prefix without
 * invoking getters, iterating peer collections, or inspecting a diagnostic's opaque cause.
 */
function normalizeDocxConversion(value: unknown): NormalizedDocxConversion | null {
  if (value === null || (typeof value !== 'object' && typeof value !== 'function')) return null;
  const markup = getOwnDataDescriptor(value, 'value');
  const diagnostics = getOwnDataDescriptor(value, 'messages');
  if (
    markup === MISSING_OWN_DATA_DESCRIPTOR
    || markup === UNSAFE_OWN_DATA_DESCRIPTOR
    || diagnostics === MISSING_OWN_DATA_DESCRIPTOR
    || diagnostics === UNSAFE_OWN_DATA_DESCRIPTOR
    || typeof markup.value !== 'string'
    || !isRuntimeArray(diagnostics.value)
  )
    return null;
  const length = readOwnArrayLength(diagnostics.value);
  if (length === undefined) return null;
  const messages: unknown[] = [];
  const count = Math.min(length, MAX_DOCX_CONVERSION_MESSAGES);
  for (let index = 0; index < count; index += 1) {
    const entry = getOwnDataDescriptor(diagnostics.value, String(index));
    if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    messages.push(entry.value);
  }
  return Object.freeze({ value: markup.value, messages: Object.freeze(messages) });
}

/** Decorates bounded search marks while sharing the fallback painter. Search ranges start in
 *  text nodes, which always have an owner document. */
function wrapRangeInSearchMarks(range: Range, part: string, budget: TextMarkPaintBudget): HTMLElement[] {
  return wrapTextRangeInMarks(range, range.startContainer.ownerDocument!, budget, (mark) => mark.setAttribute('part', part));
}

export interface LyraDocxViewerEventMap extends LyraAnchorTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
}

class LyraDocxViewerBase extends LyraElement<LyraDocxViewerEventMap> {}

/**
 * Renders a DOCX document as sanitized semantic HTML using the optional
 * `mammoth` converter and `dompurify` sanitizer peers. DOCX content is always
 * sanitized; there is no unsanitized rendering mode for uploaded documents.
 * Converted markup then passes through the passive-document profile: anchors, form controls, and
 * custom elements are unwrapped to ordinary text/children where safe, remote navigation/resource
 * attributes are removed, and an `<a>` itself never remains. Images render only inline base64 GIF,
 * JPEG, PNG, or WebP data; same-document SVG fragment references may remain.
 *
 * Also opens Word 97 to 2003 binary documents (`.doc`) with a built-in reader that loads only for
 * that format and needs neither peer. It shows the main text: headings, paragraphs, lists as bullets,
 * simple tables, bold, italic, underline, strikethrough, super- and subscript, and inline
 * pictures, including EMF and WMF drawings. Headers, footers, notes, comments, floating shapes, fonts, colours and hyperlink targets
 * are left out. Encrypted and older files show the load error.
 *
 * Every rendered heading's slug (computed via the shared GitHub-slugger-style `Slugger` -- the same
 * algorithm and shared class `<lr-markdown>` uses, so identical heading text slugs identically
 * across both viewers) is stamped as its `id` and cached into `getHeadingTree()`'s document-ordered
 * outline -- unconditional, unlike `<lr-markdown>`'s opt-in `heading-anchors`, since this
 * component's rendered HTML is always internal (mammoth's own conversion output), never a raw string
 * a consumer might serialize verbatim. Adopts `DocumentAnchorTarget`: `fragment` anchors resolve
 * against that outline, `text-quote` anchors via `internal/text-quote.ts`'s shared scope/resolve
 * helpers; `highlights` re-resolve by quote after every render (never by node identity), so a
 * highlight painted before its quote is in the rendered markup yet simply paints once a later load
 * contains it. At most 100 quotes are painted per pass from a 1,000-entry candidate window;
 * `activeHighlightId` is retained from anywhere in the bounded host snapshot and resolved first.
 * Keyboard-accessible
 * highlight actions are rendered only for quotes that resolved
 * against the currently loaded document, so an action never presents an enabled no-op. Highlight
 * painting uses `internal/text-highlights.ts`'s `acquireHighlightHandle()` --
 * the CSS Custom Highlight API where the browser supports it (no DOM mutation at all), a `<mark>`-wrap
 * fallback otherwise. `search()`/`searchNext()`/`searchPrevious()`/`clearSearch()` do a
 * case-insensitive substring search over the rendered content's text and paint every match as a
 * `<mark part="search-match">` (the active one also carrying `search-match-active`) -- a separate,
 * always-real-DOM-element mechanism from the tone-based highlight painting above, since search needs
 * many simultaneously-visible matches rather than one set of themed spans.
 * A nonempty host `aria-label` makes the host the sole named semantic owner; otherwise the loaded
 * shadow document owns the explicit-empty, `name`, or localized fallback label.
 *
 * @customElement lr-docx-viewer
 * @event lr-link-activate - Cancelable. An external HTTP(S) hyperlink in the document was
 *   activated while `links` is `'event'` or `'native'`. `detail: { href: string }`. Cancel to
 *   veto opening in `'native'` mode.
 * @event lr-render-error - Fired only when loading, conversion, or sanitization fails terminally.
 * @event lr-viewer-diagnostic - Structured non-fatal converter diagnostics. `detail.diagnostic`
 *   has code `docx-conversion-message`, severity, source, and the original peer value as `cause`.
 * @event lr-search-change - Fired whenever the search query, match count, or active match index
 *   changes, including source-reset and effective-locale re-evaluation. `detail: { query,
 *   matchCount, matchCountExact, activeIndex }`. Search accepts at most 4,096 query code units,
 *   scans at most 4,000,000 code units, and retains at most 1,000 matches; a false
 *   `matchCountExact` makes `matchCount` a lower bound after any ceiling is reached.
 * @event lr-highlight-activate - A painted `text-quote` highlight was clicked or its resolved
 *   keyboard action was activated. `detail: { highlightId }`.
 * @event lr-text-select - Fired on selection end inside the rendered content. `detail: { text,
 *   anchor, rects }`; `anchor` is a `text-quote` `LyraAnchor` scoped to the rendered content, or
 *   `null` if the selection couldn't be anchored.
 * @event lr-anchor-result - Fired after an `anchor` property assignment or a `scrollToAnchor()`
 *   call is applied. `detail: { found }`.
 * @csspart base - The root container with explicit `aria-busy` loading state.
 * @csspart body - The scrollable document body.
 * @csspart content - The semantic document content.
 * @csspart error - The error message region.
 * @csspart spinner - The visible tokenized loading treatment and ordinary text label.
 * @csspart highlight - A painted `text-quote` highlight (`<mark>`, `<mark>`-wrap fallback path only).
 * @csspart highlight-actions - Keyboard-accessible actions for the resolved text highlights.
 * @csspart highlight-action - One native highlight activation button.
 * @csspart search-match - A painted in-document search match.
 * @csspart search-match-active - The currently active search match (also carries `search-match`).
 * @cssprop [--lr-docx-viewer-max-height=none] - Maximum block size of the scrollable document body before it scrolls internally. Also settable via the `max-height` property.
 * @cssprop [--lr-docx-viewer-table-header-bg=var(--lr-color-brand-quiet)] - Background of a
 *   rendered document table's header row (`th`), independent of the highlight backgrounds below.
 * @cssprop --lr-docx-viewer-highlight-accent-bg - Accent highlight background.
 * @cssprop --lr-docx-viewer-highlight-success-bg - Success highlight background.
 * @cssprop --lr-docx-viewer-highlight-warning-bg - Warning highlight background.
 * @cssprop --lr-docx-viewer-highlight-danger-bg - Danger highlight background.
 * @cssprop --lr-docx-viewer-highlight-neutral-bg - Neutral highlight background.
 * @cssprop --lr-docx-viewer-highlight-active-bg - Active highlight background.
 * @cssprop --lr-docx-viewer-highlight-active-outline - Active fallback-highlight outline.
 * @cssprop --lr-docx-viewer-search-match-bg - Search-match background.
 * @cssprop --lr-docx-viewer-search-match-active-bg - Active search-match background.
 * @cssprop --lr-docx-viewer-search-match-active-color - Active search-match foreground.
 * @cssprop [--lr-docx-viewer-action-bg=var(--lr-color-surface)] - Resting background of
 *   the keyboard highlight action buttons.
 * @cssprop [--lr-docx-viewer-action-hover-bg=var(--lr-color-surface-raised)] - Hover background
 *   of the keyboard highlight action buttons.
 * @cssprop --lr-docx-viewer-action-active-bg - Pressed background of the keyboard highlight action buttons. Defaults to
 *   the hover background mixed by the press step.
 * @status stable
 * @since 4.0.0
 */
export class LyraDocxViewer extends DocumentAnchorTarget(LyraDocxViewerBase) {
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
    documentViewerMissingSanitizer: LYRA_DEFAULT_documentViewerMissingSanitizer,
    docxViewerLabel: LYRA_DEFAULT_docxViewerLabel,
    docxViewerMissingConverter: LYRA_DEFAULT_docxViewerMissingConverter,
    highlightOfTotal: LYRA_DEFAULT_highlightOfTotal,
    highlightWithLabel: LYRA_DEFAULT_highlightWithLabel,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerErrorStyles, srOnly, viewerLoadingStyles];

  /** URL to fetch and convert as a DOCX document. */
  @property() src = '';
  /** Policy for hyperlinks in converted markup: `'off'` (default) unwraps links passively,
   *  `'event'` emits cancelable `lr-link-activate`, and `'native'` opens uncanceled links in a
   *  new tab with `noopener,noreferrer`. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'off';
  /** Local document bytes. A Blob (including File) or ArrayBuffer takes precedence over src. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  private get documentSource(): Blob | ArrayBuffer | string {
    return this.data ?? this.src;
  }

  /** Accessible name for the rendered document when the host has no `aria-label`. Host
   *  `aria-label` wins by attribute presence, including an empty value. */
  @property() name = '';

  /** A CSS `max-height` that caps the scrollable document body; invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and `[part="body"]` takes
   * the rest and becomes the single scroller, replacing the `max-height` cap while set. Without it
   * the viewer sits at its content height. Needs a definite parent height: like any percentage,
   * `block-size: 100%` resolves to `auto` against an auto-height parent. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;

  /** Anchor kinds this viewer resolves via `scrollToAnchor()`. Readonly. */
  override readonly anchorKinds = ['fragment', 'text-quote'] as const;

  @state() private fetchState: FetchState = { kind: 'idle' };
  private readonly searchState = new ViewerSearchState<TextQuoteMatches>(
    emptyTextQuoteMatches,
    (detail) => this.emit('lr-search-change', detail),
    () => this.requestUpdate(),
  );
  @state() private resolvedHighlightActions: LyraHighlight[] = [];

  private pendingTransport?: object;
  private readonly source = new ViewerSourceController(this, {
    load: (response, token) => this.convertDocument(response, token),
    onError: (error) => {
      if (this.lastLoadSrc !== this.documentSource) return;
      if (error instanceof ViewerSourceUrlNotAllowedError) {
        this.failWithLocalizedMessage(() => this.localize('documentPreviewUrlNotAllowed'));
        return;
      }
      this.fetchState = {
        kind: 'error',
        message: isResourceLimitError(error)
          ? () => this.localize('documentPreviewResourceTooLarge')
          : () => this.localize('documentPreviewFailedToLoad'),
      };
      this.headingTree = [];
      this.emit('lr-render-error', { error });
    },
    retainAcrossMove: () => this.pendingTransport === undefined,
    // Strict admission rejects anything larger, so stop reading the body there.
    maxBytes: DOCX_ZIP_LIMITS.input,
  });
  private lastLoadSrc: Blob | ArrayBuffer | string = '';
  private loadedCaptureLinks = false;
  private readonly documentLinks = new ViewerLinks(
    this,
    () => (this.fetchState.kind === 'loaded' ? this.fetchState : undefined),
    (href) => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented,
  );
  private loadLibrary: () => Promise<DocxDeps> = loadDocxDeps;
  private readonly announcements = new ViewerAnnouncementController(this);

  /** Document-ordered heading outline, cached on every successful load (see `getHeadingTree()`). */
  private headingTree: DocxHeadingItem[] = [];
  /** A genuine disconnect ended the published outline; the reload on reconnect publishes it again. */
  private outlineReleased = false;

  /** Lazily acquired the first time a highlight needs painting; released on disconnect. */
  private highlightHandle?: HighlightHandle;

  /** The most recently resolved `text-quote` highlight ranges, kept for `onContentClick()`'s
   *  coordinate hit-test -- the CSS Custom Highlight API paints ranges without creating any DOM
   *  element to attach a click listener to, so activation is resolved by comparing the click point
   *  against each range's own `getClientRects()` instead, uniformly across both paint paths. */
  private resolvedHighlightRanges: ResolvedHighlightRange[] = [];
  private pendingResolvedHighlightActions: LyraHighlight[] = [];
  private resolvedHighlightActionSyncPending = false;

  private paintedSearchMarks: HTMLElement[] = [];
  private paintedSearchMarksByMatch = new Map<number, HTMLElement[]>();
  private paintedSearchWindowStart = -1;
  private paintedSearchWindowEnd = -1;
  private paintedSearchActiveMatchIndex = -1;
  private paintedSearchMatchesRef?: TextQuoteMatches;
  private largeDocument = false;
  private detachedReloadPending = false;

  /** Bounded normalized corpus plus reusable occurrence cache for the current loaded document. */
  private textIndexCache: { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } | null = null;
  private textIndexMappingDirty = false;
  private textIndexLocale?: string;

  private readonly detached = new DeferredTeardown(() => this.releaseDetachedDocument());
  /** Set when an update ran while detached, so the next connected update re-binds and repaints. */
  private repaintOnReconnect = false;

  private scrollRegionsTracked = false;

  override connectedCallback(): void {
    super.connectedCallback();
    // Registered on first connection; the controller follows later disconnects and reconnects.
    // The outer document owner carries the viewer name; the scroll body gets its own name.
    if (!this.scrollRegionsTracked) {
      this.scrollRegionsTracked = true;
      trackScrollRegions(this, () => {
        const el = this.renderRoot.querySelector<HTMLElement>('[part="body"]');
        return [el && { el, name: this.localize('scrollerLabel'), content: !this.skipsOffscreenBlocks() }];
      });
    }
    this.announcements.connect();
    if (this.repaintOnReconnect) this.requestUpdate();
    const moved = this.detached.cancel();
    if (moved) {
      // The mixin's disconnect released the selection listener; the content itself stayed.
      const root = this.contentRoot();
      if (root) (this as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(root);
      if (this.pendingTransport === undefined) return;
    }
    if (this.hasUpdated && (this.data != null || this.src.trim()) && (this.detachedReloadPending || this.documentSource === this.lastLoadSrc)) {
      this.detachedReloadPending = false;
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
  }

  override disconnectedCallback(): void {
    this.announcements.disconnect();
    super.disconnectedCallback(); // reaches DocumentAnchorTarget's own cleanup (anchor retry, selection binding)
    this.detached.schedule();
  }

  private releaseDetachedDocument(): void {
    this.source.cancel();
    this.resetResolvedHighlightActions();
    this.highlightHandle?.release();
    this.highlightHandle = undefined;
    this.clearSearchPaint(false);
    this.searchState.reset();
    this.outlineReleased = true;
    this.largeDocument = false;
    this.detachedReloadPending = this.lastLoadSrc !== '';
    this.lastLoadSrc = '';
    // The bounded text index is rebuilt on demand, so a detached viewer does not retain it.
    this.textIndexCache = null;
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush(); // a move into another document reloads there
    this.announcements.adopted();
  }

  protected override willUpdate(changed: PropertyValues): void {
    const sourceChanged = changed.has('data') || (this.data == null && changed.has('src'));
    // Replacing or clearing a document retires navigation aimed at it. This runs before the
    // inherited hook applies a declarative anchor assigned in the same update, which must survive.
    if (sourceChanged) {
      const previousData = changed.has('data') ? changed.get('data') as Blob | ArrayBuffer | null | undefined : this.data;
      const previousSrc = changed.has('src') ? changed.get('src') as string | undefined : this.src;
      if (previousData != null || previousSrc) this.cancelPendingAnchor();
    }
    super.willUpdate(changed); // reaches DocumentAnchorTarget's own willUpdate (declarative `anchor`)
    // The outline describes loaded content only: a loading, failed or cleared viewer has none.
    if (changed.has('fetchState') && this.fetchState.kind !== 'loaded') {
      this.headingTree = [];
      this.largeDocument = false;
    }
    if (sourceChanged || changed.has('highlights')) {
      this.resetResolvedHighlightActions();
    }
    if (sourceChanged || changed.has('fetchState')) this.resetSearchForContentChange();
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const linksRequireReload = changed.has('links')
      && (this.links === 'event' || this.links === 'native')
      && !this.loadedCaptureLinks
      && Boolean(this.documentSource);
    if (changed.has('data') || (this.data == null && changed.has('src')) || linksRequireReload) {
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
    // An update flushed after disconnect must not re-bind document-level selection listeners or
    // re-register ranges in the document-global highlight registry; reconnecting repaints.
    if (!this.isConnected) {
      this.repaintOnReconnect = true;
      return;
    }
    const repaintOnReconnect = this.repaintOnReconnect;
    this.repaintOnReconnect = false;
    const locale = this.effectiveLocale;
    const localeChanged = this.textIndexLocale !== undefined && this.textIndexLocale !== locale;
    this.textIndexLocale = locale;
    if (localeChanged) this.textIndexCache = null;
    this.announcements.transition(
      'load',
      this.fetchState.kind,
      this.fetchState.kind === 'error' ? this.fetchState.message() : this.localize('loadingDocument'),
    );
    if (changed.has('fetchState') || repaintOnReconnect) {
      const root = this.contentRoot();
      if (root) (this as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(root);
      this.textIndexCache = null;
      this.textIndexMappingDirty = false;
    }
    const needsFullHighlightRepaint = changed.has('fetchState')
      || changed.has('highlights')
      || (localeChanged && this.highlights.length > 0)
      || repaintOnReconnect;
    if (needsFullHighlightRepaint) {
      this.repaintHighlights();
    } else if (changed.has('activeHighlightId')) {
      let activeRange: Range | null = null;
      if (this.activeHighlightId !== null) {
        for (const entry of this.resolvedHighlightRanges) {
          if (entry.highlight.id === this.activeHighlightId) activeRange = entry.range;
        }
      }
      if (
        supportsCustomHighlights(this.ownerDocument)
        && this.highlightHandle
        && !this.textIndexMappingDirty
        && (
          this.highlights.length <= MAX_DOCX_PAINTED_HIGHLIGHTS
          || this.activeHighlightId === null
          || activeRange !== null
        )
      ) {
        this.highlightHandle.setActive(activeRange);
      } else {
        this.repaintHighlights();
      }
    }
    if (localeChanged && this.searchState.query.trim()) {
      this.scheduleAfterUpdate(() => { void this.search(this.searchState.query); });
    }
  }

  private contentRoot(): Element | null {
    return this.renderRoot.querySelector('[part="content"]');
  }

  private resetSearchForContentChange(): void {
    const shouldEmit = this.searchState.dirty;
    this.searchState.reset();
    // The content itself is being replaced; its highlights are re-resolved once it renders.
    this.clearSearchPaint(false);
    if (shouldEmit) this.searchState.emit();
  }

  private async load(): Promise<void> {
    this.detachedReloadPending = false;
    this.lastLoadSrc = this.documentSource;
    this.headingTree = [];
    if (!this.documentSource) {
      this.source.cancel();
      this.fetchState = { kind: 'idle' };
      return;
    }
    const transport = {};
    this.pendingTransport = transport;
    this.fetchState = { kind: 'loading' };
    try {
      await this.source.begin(this.src, this.data);
    } finally {
      if (this.pendingTransport === transport) this.pendingTransport = undefined;
    }
  }

  private async convertDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const isStale = () => this.source.isStale(token) || this.lastLoadSrc !== this.documentSource;
    if (isStale()) return;
    const arrayBuffer = await this.source.readArrayBuffer(response);
    if (isStale()) return;
    if (hasCfbfMagic(new Uint8Array(arrayBuffer))) {
      const [{ parseDoc }, { buildDocContent }] = await Promise.all([import('./doc-parser.js'), import('./doc-content.js')]);
      if (isStale()) return;
      const { blocks, storedPictures } = parseDoc(arrayBuffer);
      if (storedPictures.length > 0) {
        const { drawStoredPictures } = await import('../../../internal/metafile/office-pictures.js');
        await drawStoredPictures(storedPictures, this.ownerDocument, isStale);
        if (isStale()) return;
      }
      this.pendingTransport = undefined;
      const content = buildDocContent(this.ownerDocument, blocks);
      // The reader keeps no links, so a later `links` change has nothing to reload.
      this.loadedCaptureLinks = true;
      this.fetchState = { kind: 'loaded', content: this.stampHeadings(content) };
      return;
    }
    await assertDocxArchiveWithinLimits(arrayBuffer, undefined, undefined, { signal: token.signal, strictAdmission: true });
    if (isStale()) return;
    const { mammoth, DOMPurify } = await this.loadLibrary();
    if (isStale()) return;
    if (!mammoth) {
      this.failWithLocalizedMessage(() => this.localize('docxViewerMissingConverter'));
      return;
    }
    if (!DOMPurify) {
      this.failWithLocalizedMessage(() => this.localize('documentViewerMissingSanitizer'));
      return;
    }

    this.pendingTransport = undefined;
    const rawConverted = await mammoth.convertToHtml({ arrayBuffer });
    if (isStale()) return;
    const converted = normalizeDocxConversion(rawConverted);
    if (!converted) {
      throw new LyraUserFacingError(this.localize('documentPreviewFailedToLoad'));
    }
    const captureLinks = this.links === 'event' || this.links === 'native';
    const content = sanitizePassiveMarkupFragment(
      DOMPurify,
      converted.value,
      this.ownerDocument,
      'passive-document',
      captureLinks ? { captureLinks: true } : undefined,
    );
    if (isStale()) return;
    this.loadedCaptureLinks = captureLinks;
    this.fetchState = {
      kind: 'loaded',
      content: this.stampHeadings(content),
    };
    for (const cause of converted.messages) {
      // A listener may replace the source or detach the viewer mid-loop.
      if (isStale()) return;
      this.emit('lr-viewer-diagnostic', {
        diagnostic: Object.freeze({
          code: 'docx-conversion-message',
          severity: 'warning',
          fatal: false,
          source: 'mammoth',
          cause,
        } as const),
      });
    }
  }

  private failWithLocalizedMessage(message: () => string): void {
    const error = new LyraUserFacingError(message());
    this.fetchState = { kind: 'error', message };
    this.headingTree = [];
    this.emit('lr-render-error', { error });
  }

  /** Stamp heading ids and collect the outline on the sanitized fragment. */
  private stampHeadings(content: DocumentFragment): DocumentFragment {
    const slugger = new Slugger();
    const tree: DocxHeadingItem[] = [];
    this.largeDocument = content.childElementCount >= LARGE_DOCX_BLOCK_THRESHOLD;
    const walker = this.ownerDocument.createTreeWalker(content, 0x1 /* NodeFilter.SHOW_ELEMENT */);
    let inspected = 0;
    let node: Node | null;
    while (
      inspected < TEXT_QUOTE_LIMITS.maxTraversalNodes
      && (node = walker.nextNode())
    ) {
      inspected++;
      const heading = node as Element;
      const tagName = heading.tagName;
      if (tagName.length !== 2 || tagName.charCodeAt(0) !== 72) continue;
      const level = tagName.charCodeAt(1) - 48;
      if (level < 1 || level > 6) continue;
      const label = heading.textContent.trim();
      const slug = slugger.slug(label);
      if (slug) heading.id = slug;
      tree.push({ id: slug, label, level });
    }
    this.headingTree = tree;
    this.outlineReleased = false;
    return content;
  }

  /** A document-ordered, flattened heading outline -- empty until a document has finished loading,
   *  as soon as its source is replaced, and after a failure or a disconnect. */
  getHeadingTree(): DocxHeadingItem[] {
    return !this.outlineReleased && !this.detached.scheduled && this.lastLoadSrc === this.documentSource ? [...this.headingTree] : [];
  }

  // -- anchor-target: applyAnchor per kind -----------------------------------------------------

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const root = this.contentRoot();
    if (!root) return false;
    switch (anchor.kind) {
      case 'fragment':
        return scrollToHeadingAnchor(root, this.headingTree, anchor.id);
      case 'text-quote':
        return this.applyTextQuoteAnchor(root, anchor);
      default:
        return false;
    }
  }

  private applyTextQuoteAnchor(root: Element, anchor: Extract<LyraAnchor, { kind: 'text-quote' }>): boolean {
    const { scope, index } = this.currentTextIndex(root);
    const match = index.resolve(anchor);
    const range = match ? rangeFromTextQuoteMatch(scope, match) : null;
    if (!range) return false;
    scrollToResolvedRange(root, range);
    return true;
  }

  /** Overrides `DocumentAnchorTarget`'s default (whole render-root) selection scope -- only
   *  `[part="content"]` is a meaningful text-quote scope for this component. */
  protected override computeSelectionAnchor(range: Range): LyraAnchor | null {
    const root = this.contentRoot();
    if (!root) return null;
    return buildQuoteAnchor(range, this.currentTextIndex(root).scope);
  }

  private repaintHighlights(): void {
    // Nothing to paint and nothing painted: acquiring a handle would only register empty state.
    if (this.highlights.length === 0 && !this.highlightHandle) {
      this.resolvedHighlightRanges = [];
      this.syncResolvedHighlightActions([]);
      return;
    }
    const root = this.contentRoot();
    const handle = this.highlightHandle ??= acquireHighlightHandle(this, this.ownerDocument, { part: 'highlight' });
    if (root) {
      if (handle.prepareRepaint()) this.textIndexMappingDirty = true;
      this.resolvedHighlightRanges = paintResolvedHighlights({
        handle,
        index: this.currentTextIndex(root).index,
        highlights: this.highlights,
        activeHighlightId: this.activeHighlightId,
      });
      if (!supportsCustomHighlights(this.ownerDocument)) this.textIndexMappingDirty = true;
    } else {
      this.resolvedHighlightRanges = [];
      handle.prepareRepaint();
      paintHighlightTones(handle, [], null);
    }
    this.syncResolvedHighlightActions(this.resolvedHighlightRanges.map(({ highlight }) => highlight));
  }

  /** Mirrors the synchronous range-resolution result into render state after the current Lit
   * update has finished. Repainting runs from `updated()`, so assigning the state there directly
   * would create a change-in-update warning; coalescing through one microtask also ensures a rapid
   * loading -> loaded transition exposes only the latest document's resolved entries. */
  private syncResolvedHighlightActions(highlights: LyraHighlight[]): void {
    this.pendingResolvedHighlightActions = [...new Set(highlights)];
    if (this.resolvedHighlightActionSyncPending) return;
    this.resolvedHighlightActionSyncPending = true;
    queueMicrotask(() => {
      this.resolvedHighlightActionSyncPending = false;
      if (!this.isConnected) return;
      const next = this.pendingResolvedHighlightActions;
      if (
        next.length === this.resolvedHighlightActions.length
        && next.every((highlight, index) => highlight === this.resolvedHighlightActions[index])
      ) return;
      this.resolvedHighlightActions = next;
    });
  }

  /** Drops both live ranges and render-facing entries before a document can leave the loaded state.
   * This is synchronous so neither a `src` transition nor reconnect can render an old document's
   * enabled action beside idle/loading UI while the next repaint microtask is still pending. */
  private resetResolvedHighlightActions(): void {
    this.resolvedHighlightRanges = [];
    this.pendingResolvedHighlightActions = [];
    this.resolvedHighlightActions = [];
  }

  private onContentClick = (e: MouseEvent): void => {
    const selection = this.ownerDocument.defaultView?.getSelection();
    if (selection && !selection.isCollapsed) return;
    const highlightId = hitTestHighlightRanges(this.resolvedHighlightRanges, e.clientX, e.clientY);
    if (highlightId) this.activateHighlight(highlightId);
  };

  private activateHighlight(highlightId: string): void {
    this.activeHighlightId = highlightId;
    this.emit('lr-highlight-activate', { highlightId });
  }

  private highlightActionLabel(highlight: LyraHighlight, index: number, total: number): string {
    return regionHighlightLabel(highlight, index, total, this.effectiveLocale,
      (key, values) => this.localize(key, undefined, values));
  }

  private activateHighlightAction(highlight: LyraHighlight): void {
    const resolved = this.resolvedHighlightRanges.find((entry) => entry.highlight === highlight);
    if (!resolved) return;
    const target =
      resolved.range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? resolved.range.commonAncestorContainer as Element
        : resolved.range.commonAncestorContainer.parentElement;
    if (target) revealInOwnScroller(target, 'nearest', motionScrollBehavior(this, 'auto'));
    this.activateHighlight(highlight.id);
  }

  private renderHighlightActions(): TemplateResult | typeof nothing {
    const resolved = new Set(this.resolvedHighlightActions);
    const highlights = this.highlights.filter(
      (highlight) => highlight.anchor.kind === 'text-quote' && resolved.has(highlight),
    );
    if (highlights.length === 0) return nothing;
    return html`
      <div part="highlight-actions">
        ${highlights.map((highlight, index) => {
          const label = this.highlightActionLabel(highlight, index, highlights.length);
          return html`
            <button
              part="highlight-action"
              type="button"
              aria-label=${label}
              aria-current=${highlight.id === this.activeHighlightId ? 'true' : 'false'}
              @click=${() => this.activateHighlightAction(highlight)}
            >${normalizeLabel(highlight.label) ?? label}</button>
          `;
        })}
      </div>
    `;
  }

  // -- search ----------------------------------------------------------------------------------------

  private getTextIndex(root: Element): { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } {
    const locale = this.effectiveLocale;
    if (!this.textIndexCache || this.textIndexCache.locale !== locale) {
      const scope = scopeFromElement(root);
      this.textIndexCache = {
        scope,
        index: createTextQuoteIndex(scope, locale, { maxMatches: MAX_DOCX_SEARCH_MATCHES }),
        locale,
      };
      this.textIndexMappingDirty = false;
    }
    return this.textIndexCache;
  }

  /** Rebuilds only the node-bearing scope after fallback `<mark>` writes, preserving occurrence
   * offsets and the folded corpus when the normalized text is unchanged. */
  private currentTextIndex(root: Element): { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } {
    const cached = this.getTextIndex(root);
    if (!this.textIndexMappingDirty) return cached;
    const scope = scopeFromElement(root);
    if (cached.index.rebindScope(scope)) {
      cached.scope = scope;
      this.textIndexMappingDirty = false;
      return cached;
    }
    this.textIndexCache = null;
    this.textIndexMappingDirty = false;
    return this.getTextIndex(root);
  }

  /** Case-insensitive substring search over the rendered content's text (via `getTextIndex()`).
   *  An empty/whitespace-only query, or no loaded content, behaves like `clearSearch()` and resolves
   *  `0`. Queries are limited to 4,096 code units, the indexed corpus to 1,000,000 code units and
   *  20,000 text nodes, and each pass to 4,000,000 scanned code units. Up to 1,000 matches are
   *  retained and a 200-match window is painted (see
   *  `paintSearchMatches()`), with the first one scrolled into view;
   *  `lr-search-change.detail.matchCountExact=false` identifies the resolved return as a lower
   *  bound. */
  async search(query: string): Promise<number> {
    // `lang` is a platform property rather than a Lit property, so it can change between user
    // searches without scheduling a render pass to invalidate LyraElement's per-update locale
    // memo. A search is itself a fresh locale-sensitive operation.
    invalidateLyraLocaleCache(this);
    // Caller data: a non-string query searches for nothing rather than throwing here or later.
    if (typeof query !== 'string') query = '';
    this.searchState.query = query;
    if (!boundedViewerSearchQuery(query, this.effectiveLocale).accepted) {
      this.clearSearchPaint();
      this.searchState.publish(undefined, false);
      return 0;
    }
    const root = this.contentRoot();
    const trimmed = query.trim();
    if (!root || !trimmed) {
      this.clearSearchPaint();
      this.searchState.publish();
      return 0;
    }
    const { index } = this.getTextIndex(root);
    const matches = index.search(trimmed, index.createWorkBudget());
    if (!this.searchState.publish(matches, matches.matchCountExact)) return 0;
    this.paintSearchMatches();
    if (this.searchState.activeIndex >= 0) this.scrollToActiveSearchMatch();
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

  private stepSearch(direction: 1 | -1): boolean {
    if (!this.searchState.step(direction)) return false;
    this.paintSearchMatches();
    this.scrollToActiveSearchMatch();
    return true;
  }

  /** Clears the query, matches, and any painted marks, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    this.clearSearchPaint();
    this.searchState.clear();
  }

  private scrollToActiveSearchMatch(): void {
    const cached = this.paintedSearchMarksByMatch.get(this.paintedSearchActiveMatchIndex)?.[0];
    const active = cached?.isConnected
      ? cached
      : this.renderRoot.querySelector('mark[part~="search-match-active"]') as HTMLElement | null;
    if (active) revealInOwnScroller(active, 'center', motionScrollBehavior(this));
  }

  private resetSearchPaintTracking(): void {
    this.paintedSearchMarks = [];
    this.paintedSearchMarksByMatch.clear();
    this.paintedSearchWindowStart = -1;
    this.paintedSearchWindowEnd = -1;
    this.paintedSearchActiveMatchIndex = -1;
    this.paintedSearchMatchesRef = undefined;
  }

  /** Unwrapping merges and removes text nodes, which collapses any live highlight range bounded
   *  by them, so painted highlights are re-resolved against the restored DOM. */
  private clearSearchPaint(repaint = true): void {
    if (this.paintedSearchMarks.length === 0) {
      this.resetSearchPaintTracking();
      return;
    }
    this.textIndexMappingDirty = true;
    for (const mark of this.paintedSearchMarks) unwrapTextMark(mark);
    this.resetSearchPaintTracking();
    if (repaint) this.repaintHighlightsAfterSearchPaint();
  }

  private repaintHighlightsAfterSearchPaint(): void {
    if (this.highlights.length > 0 && this.contentRoot()) this.repaintHighlights();
  }

  private arePaintedSearchMarksLive(root: Element): boolean {
    if (this.paintedSearchMarks.length === 0) return false;
    for (let index = 0; index < this.paintedSearchMarks.length; index++) {
      const mark = this.paintedSearchMarks[index]!;
      if (!mark.isConnected || !root.contains(mark)) return false;
    }
    return true;
  }

  /** Unwraps any previously-painted marks, then re-derives fresh `Range`s from the stored
   *  `{ start, end }` matches in the active-centred 200-match window against the *current* DOM (`getTextIndex()`, cached per loaded document
   *  rather than rebuilt on every call -- see `textIndexCache`) and wraps each in a `<mark
   *  part="search-match">`. Matches are wrapped in descending offset order deliberately: two
   *  matches sharing one text node would otherwise have the earlier match's stored offset
   *  invalidated by the later match's own `splitText()` calls -- processing highest-offset first
   *  only ever truncates the *end* of a shared node, which never shifts an earlier, not-yet-processed
   *  offset. When stepping within an already-painted window whose marks remain intact, only the
   *  previous and next active match parts flip in O(1) without unwrapping or re-walking the DOM. */
  private paintSearchMatches(): void {
    const root = this.contentRoot();
    const totalMatches = this.searchState.matches.length;
    if (!root || totalMatches === 0) {
      const hadMarks = this.paintedSearchMarks.length > 0;
      this.clearSearchPaint(false);
      if (hadMarks) this.repaintHighlightsAfterSearchPaint();
      return;
    }
    const count = Math.min(totalMatches, MAX_DOCX_PAINTED_SEARCH_MATCHES);
    const half = MAX_DOCX_PAINTED_SEARCH_MATCHES >> 1;
    const centre = this.searchState.activeIndex < 0 ? 0 : this.searchState.activeIndex;
    const start = Math.max(0, Math.min(centre - half, totalMatches - count));
    const end = start + count;
    if (
      this.paintedSearchMatchesRef === this.searchState.matches
      && start === this.paintedSearchWindowStart
      && end === this.paintedSearchWindowEnd
      && this.arePaintedSearchMarksLive(root)
    ) {
      if (this.paintedSearchActiveMatchIndex !== this.searchState.activeIndex) {
        const previousMarks = this.paintedSearchMarksByMatch.get(this.paintedSearchActiveMatchIndex);
        if (previousMarks) {
          for (const mark of previousMarks) mark.setAttribute('part', 'search-match');
        }
        const nextMarks = this.paintedSearchMarksByMatch.get(this.searchState.activeIndex);
        if (nextMarks) {
          for (const mark of nextMarks) mark.setAttribute('part', 'search-match search-match-active');
        }
        this.paintedSearchActiveMatchIndex = this.searchState.activeIndex;
      }
      return;
    }
    const hadMarks = this.paintedSearchMarks.length > 0;
    this.clearSearchPaint(false);
    const { scope } = this.currentTextIndex(root);
    const marks: HTMLElement[] = [];
    const marksByMatch = new Map<number, HTMLElement[]>();
    const budget: TextMarkPaintBudget = {
      traversalNodes: TEXT_QUOTE_LIMITS.maxTraversalNodes,
      codeUnits: TEXT_QUOTE_LIMITS.maxCorpusCodeUnits,
      marks: MAX_DOCX_PAINTED_SEARCH_MATCHES,
    };
    const window: Array<{ index: number; match: TextQuoteMatch }> = [];
    for (let i = end - 1; i >= start; i--) {
      const match = this.searchState.matches.at(i)!;
      window.push({ index: i, match });
    }
    const resolvedRanges = rangesFromTextQuoteMatches(scope, window.map(({ match }) => match));
    const ranges: Array<{ index: number; range: Range }> = [];
    for (let position = 0; position < window.length; position++) {
      const range = resolvedRanges[position];
      if (!range) continue;
      ranges.push({ index: window[position]!.index, range });
    }
    for (const { index, range } of ranges) {
      const part = index === this.searchState.activeIndex ? 'search-match search-match-active' : 'search-match';
      const wrapped = wrapRangeInSearchMarks(range, part, budget);
      if (wrapped.length > 0) {
        marksByMatch.set(index, wrapped);
        marks.push(...wrapped);
      }
    }
    this.paintedSearchMarks = marks;
    this.paintedSearchMarksByMatch = marksByMatch;
    this.paintedSearchWindowStart = start;
    this.paintedSearchWindowEnd = end;
    this.paintedSearchActiveMatchIndex = this.searchState.activeIndex;
    this.paintedSearchMatchesRef = this.searchState.matches;
    if (marks.length > 0) this.textIndexMappingDirty = true;
    // Wrapping moves text nodes into marks, collapsing highlight ranges bounded by them.
    if (marks.length > 0 || hadMarks) this.repaintHighlightsAfterSearchPaint();
  }

  /**
   * Off-screen blocks of a long document skip layout only while `max-height` bounds the body. An
   * unbounded body would change its own height as blocks come into view, which Firefox reports as a
   * ResizeObserver loop to everything that observes the viewer. A percentage may resolve to no bound.
   */
  private skipsOffscreenBlocks(): boolean {
    if (!this.largeDocument || this.fill) return false;
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return maxHeight !== undefined && /\d/u.test(maxHeight) && !maxHeight.includes('%');
  }

  private renderBody(): TemplateResult {
    // Resolved in every state so a host-owned document role never outlives the loaded content.
    const role = viewerSemanticRole(this, this.fetchState.kind === 'loaded' ? 'document' : null);
    switch (this.fetchState.kind) {
      case 'loaded':
        return html`
          <div
            part="content"
            ?data-large-document=${this.skipsOffscreenBlocks()}
            role=${role ?? nothing}
            aria-label=${viewerSemanticLabel(this, normalizeLabel(this.name) ?? this.localize('docxViewerLabel')) ?? nothing}
            ${this.documentLinks.surface('output')}
            @click=${this.onContentClick}
          >
            ${this.fetchState.content}
          </div>
        `;
      case 'loading':
        return renderViewerLoading(this.localize('loadingDocument'));
      case 'error':
        return html`<div part="error">${this.fetchState.message()}</div>`;
      case 'idle':
      default:
        return html`<p class="empty-note">${this.localize('documentPreviewEmpty', undefined, { type: this.localize('documentPreviewTypeDocument') })}</p>`;
    }
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    return html`
      <div
        part="base"
        aria-busy=${this.fetchState.kind === 'loading' ? 'true' : 'false'}
        style=${styleMap(maxHeight ? { '--lr-docx-viewer-max-height': maxHeight } : {})}
      >
        <div part="body">${this.renderBody()}${this.renderHighlightActions()}</div>
        ${this.renderAnchorLiveRegion()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-docx-viewer': LyraDocxViewer;
  }
}
