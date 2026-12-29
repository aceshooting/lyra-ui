import { declaredDefaultConverter } from '../../../internal/converters.js';
import { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import {
  LyraUserFacingError,
} from '../../../internal/resource-loader.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import {
  getOwnDataDescriptor,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  readOwnArrayLength,
} from '../../../internal/data-descriptors.js';
import { Slugger } from '../../../internal/slugger.js';
import {
  DocumentAnchorTargetBase as DocumentAnchorTarget,
  type LyraAnchorTargetEventMap,
} from '../../../internal/anchor-target-base.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import type {
  LyraAnchor,
  LyraHighlight,
} from '../../../internal/document-anchors.js';
import { loadDocxDeps, type DocxDeps } from './docx-loader.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { hasCfbfMagic } from '../../../internal/file-signatures.js';
import { styles } from './docx-viewer.styles.js';
import { viewerErrorStyles, viewerFrameStyles } from '../viewer-frame.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
export type {
  LyraViewerDiagnostic,
  LyraViewerDiagnosticCode,
  LyraViewerDiagnosticEventDetail,
  LyraViewerDiagnosticSeverity,
} from '../viewer-diagnostics.js';
import { NavigationIntent, type NavigationRequest } from '../../../internal/navigation-intent.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import type { LyraViewerLinks, ViewerLinks } from '../../../internal/viewer-links.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { DocxTextBridge } from './docx-lazy-bridge.js';
import { renderPaintedHighlightLimit } from '../../../internal/highlight-limit-notice.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_documentPreviewEmpty, LYRA_DEFAULT_highlightOfTotal, LYRA_DEFAULT_highlightWithLabel, LYRA_DEFAULT_imageViewerHighlightsLimited, LYRA_DEFAULT_loading, LYRA_DEFAULT_scrollerLabel, LYRA_DEFAULT_treeLimit, LYRA_DEFAULT_viewerSearchActiveMatch, LYRA_DEFAULT_viewerSearchMatchCount, LYRA_DEFAULT_viewerSearchNoMatches } from '../../../internal/default-strings/shared.generated.js';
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

/** Matches `DOCX_ZIP_LIMITS.input` (16 MiB) so transport caps stay enforced without eager ZIP guard imports. */
const DOCX_MAX_INPUT_BYTES = 16 * 1024 * 1024;
const MAX_DOCX_CONVERSION_MESSAGES = 100;
const LARGE_DOCX_BLOCK_THRESHOLD = 64;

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
 * @csspart error - The error message region, and the notice, above the content, that a part of the viewer could not be loaded.
 * @csspart spinner - The visible tokenized loading treatment and ordinary text label.
 * @csspart highlight - A painted `text-quote` highlight (`<mark>`, `<mark>`-wrap fallback path only).
 * @csspart highlight-actions - Keyboard-accessible actions for the resolved text highlights.
 * @csspart highlight-action - One native highlight activation button.
 * @csspart search-match - A painted in-document search match.
 * @csspart search-match-active - The currently active search match (also carries `search-match`).
 * @csspart limit - Localized notice shown while only the first highlights are drawn.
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
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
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
    imageViewerHighlightsLimited: LYRA_DEFAULT_imageViewerHighlightsLimited,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
    treeLimit: LYRA_DEFAULT_treeLimit,
    viewerSearchActiveMatch: LYRA_DEFAULT_viewerSearchActiveMatch,
    viewerSearchMatchCount: LYRA_DEFAULT_viewerSearchMatchCount,
    viewerSearchNoMatches: LYRA_DEFAULT_viewerSearchNoMatches,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerErrorStyles, srOnly, viewerLoadingStyles];

  /** URL to fetch and convert as a DOCX document. */
  @property({ converter: declaredDefaultConverter('') }) src = '';
  /** Policy for hyperlinks in converted markup: `'event'` (default) neutralizes links and emits
   *  cancelable `lr-link-activate`, `'off'` unwraps links passively, and `'native'` opens
   *  uncanceled links in a new tab with `noopener,noreferrer`. */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';
  /** Local document bytes. A Blob (including File) or ArrayBuffer takes precedence over src. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  private get documentSource(): Blob | ArrayBuffer | string {
    return this.data ?? this.src;
  }

  /** Accessible name for the rendered document when the host has no `aria-label`. Host
   *  `aria-label` wins by attribute presence, including an empty value. */
  @property({ converter: declaredDefaultConverter('') }) name = '';

  /** A CSS `max-height` that caps the scrollable document body; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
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
  @state() private resolvedHighlightActions: LyraHighlight[] = [];
  private readonly lazyParts = new LazyPartFailures(this, () => this.sourceHost.announcements, () => this.localize('agentQuestionFormLoadFailed'),
    () => this.fetchState.kind !== 'idle' && this.fetchState.kind !== 'error');
  /** Orders everything that moves the document. One that waits for its replacement is not moved any more. */
  private readonly navigation = new NavigationIntent<Element>(
    () => (this.isConnected && !this.sourceHost.isSourceCurrent() ? undefined : this.contentRoot() ?? undefined),
    () => this.takeInAnchor(),
  );
  // @renderController DocxTextBridge
  private readonly textRuntime = new DocxTextBridge(this, {
    contentRoot: () => this.contentRoot(),
    headingTree: () => this.headingTree,
    locale: () => this.effectiveLocale,
    localize: (key, fallback, values) => this.localize(key, fallback, values),
    emitSearchChange: (detail) => this.emit('lr-search-change', detail),
    emitHighlightActivate: (highlightId) => this.emit('lr-highlight-activate', { highlightId }),
    setResolvedHighlightActions: (highlights) => { this.resolvedHighlightActions = highlights; },
    getResolvedHighlightActions: () => this.resolvedHighlightActions,
  }, this.lazyParts, this.navigation);

  private pendingTransport?: object;
  private readonly sourceHost = new ViewerSourceHostController<Blob | ArrayBuffer | string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.documentSource,
    load: (response, token) => this.convertDocument(response, token),
    onError: ({ failure, message }) => {
      this.fetchState = { kind: 'error', message };
      this.headingTree = [];
      this.emit('lr-render-error', { error: failure });
    },
    onDetached: () => this.releaseDetachedDocument(),
    retainAcrossMove: () => this.pendingTransport === undefined,
    // Strict admission rejects anything larger, so stop reading the body there.
    maxBytes: DOCX_MAX_INPUT_BYTES,
  });
  private loadedCaptureLinks = false;
  private documentLinks?: ViewerLinks;
  private loadLibrary: () => Promise<DocxDeps> = loadDocxDeps;

  /** Document-ordered heading outline, cached on every successful load (see `getHeadingTree()`). */
  private headingTree: DocxHeadingItem[] = [];
  /** A genuine disconnect ended the published outline; the reload on reconnect publishes it again. */
  private outlineReleased = false;
  private largeDocument = false;
  private detachedReloadPending = false;
  private textIndexLocale?: string;

  // Internal seams preserved for focused white-box tests.
  protected get highlightHandle() { return this.textRuntime.highlightHandle; }
  protected get resolvedHighlightRanges() { return this.textRuntime.resolvedHighlightRanges; }
  protected get paintedSearchMarks() { return this.textRuntime.paintedSearchMarks; }
  protected get textIndexCache() { return this.textRuntime.textIndexCache; }
  protected set textIndexCache(value) { this.textRuntime.textIndexCache = value; }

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
    const moved = this.sourceHost.connect();
    if (this.repaintOnReconnect) this.requestUpdate();
    if (moved) {
      // The mixin's disconnect released the selection listener; the content itself stayed.
      const root = this.contentRoot();
      if (root) (this as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(root);
      if (this.pendingTransport === undefined) return;
    }
    if (this.hasUpdated && (this.data != null || this.src.trim()) && (this.detachedReloadPending || this.sourceHost.isSourceCurrent())) {
      this.detachedReloadPending = false;
      this.scheduleAfterUpdate(() => { void this.load(); });
    }
  }

  override disconnectedCallback(): void {
    this.sourceHost.disconnect();
    super.disconnectedCallback(); // reaches DocumentAnchorTarget's own cleanup (anchor retry, selection binding)
    this.sourceHost.scheduleDetach();
  }

  private releaseDetachedDocument(): void {
    this.sourceHost.cancel();
    this.textRuntime.releaseDetached();
    this.outlineReleased = true;
    this.largeDocument = false;
    this.detachedReloadPending = this.sourceHost.loadedSource !== '';
    this.sourceHost.loadedSource = '';
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sourceHost.adopted(); // a move into another document reloads there
  }

  protected override willUpdate(changed: PropertyValues): void {
    const sourceChanged = changed.has('data') || (this.data == null && changed.has('src'));
    this.takeInAnchor();
    // Replacing or clearing a document retires navigation aimed at it. This runs before the
    // inherited hook applies a declarative anchor assigned in the same update, which must survive.
    if (sourceChanged) {
      const previousData = changed.has('data') ? changed.get('data') as Blob | ArrayBuffer | null | undefined : this.data;
      const previousSrc = changed.has('src') ? changed.get('src') as string | undefined : this.src;
      if (previousData != null || previousSrc) this.cancelPendingAnchor();
    }
    const assigned = this.assignedAnchor;
    this.assignedAnchor = undefined;
    if (assigned?.withdrawn) {
      // A later request already took over, so the inherited hook must not apply the assignment now.
      changed = new Map(changed);
      changed.delete('anchor');
    } else {
      this.applyingAnchor = assigned;
    }
    super.willUpdate(changed); // reaches DocumentAnchorTarget's own willUpdate (declarative `anchor`)
    this.applyingAnchor = undefined;
    // The outline describes loaded content only: a loading, failed or cleared viewer has none.
    if (changed.has('fetchState') && this.fetchState.kind !== 'loaded') {
      this.headingTree = [];
      this.largeDocument = false;
    }
    if (sourceChanged || changed.has('highlights')) {
      this.textRuntime.resetResolvedHighlightActions();
    }
    if (sourceChanged || changed.has('fetchState')) this.textRuntime.resetSearchForContentChange();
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
    if (localeChanged) this.textRuntime.invalidateIndex();
    this.sourceHost.announceLoad(this.fetchState);
    if (changed.has('fetchState') || repaintOnReconnect) {
      const root = this.contentRoot();
      if (root) (this as unknown as { bindTextSelection(root: Element): void }).bindTextSelection(root);
      this.textRuntime.invalidateIndex(true);
    }
    const needsFullHighlightRepaint = changed.has('fetchState')
      || changed.has('highlights')
      || (localeChanged && this.highlights.length > 0)
      || repaintOnReconnect;
    if (needsFullHighlightRepaint) {
      this.textRuntime.repaintHighlights();
    } else if (changed.has('activeHighlightId')) {
      this.textRuntime.updateActiveHighlight();
    }
    if (localeChanged && this.textRuntime.searchQuery.trim()) {
      this.scheduleAfterUpdate(() => { this.textRuntime.repeatSearch(); });
    }
  }

  private contentRoot(): Element | null {
    return this.renderRoot?.querySelector('[part="content"]') ?? null;
  }

  private async load(): Promise<void> {
    this.detachedReloadPending = false;
    const source = this.documentSource;
    this.sourceHost.loadedSource = source;
    this.headingTree = [];
    if (!source) {
      this.sourceHost.cancel();
      this.fetchState = { kind: 'idle' };
      return;
    }
    const transport = {};
    this.pendingTransport = transport;
    this.fetchState = { kind: 'loading' };
    try {
      await this.sourceHost.begin(this.src, this.data, source);
    } finally {
      if (this.pendingTransport === transport) this.pendingTransport = undefined;
    }
  }

  private async convertDocument(response: Response, token: ViewerSourceToken): Promise<void> {
    const isStale = () => this.sourceHost.isSuperseded(token);
    if (isStale()) return;
    const arrayBuffer = await this.sourceHost.readArrayBuffer(response);
    if (isStale()) return;
    if (hasCfbfMagic(new Uint8Array(arrayBuffer))) {
      const [{ parseDoc }, { buildDocContent }] = await Promise.all([
        import('./doc-parser.js'),
        import('./doc-content.js'),
        this.textRuntime.ensureLoaded(),
      ]);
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
    const [{ assertDocxArchiveWithinLimits }, { boundedDocxConversion }, { sanitizePassiveMarkupFragment }, { ViewerLinks }] = await Promise.all([
      import('./docx-resource-guard.js'),
      import('./docx-conversion-limits.js'),
      import('../../../internal/passive-markup.js'),
      import('../../../internal/viewer-links.js'),
      this.textRuntime.ensureLoaded(),
    ]);
    if (isStale()) return;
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
    const conversion = boundedDocxConversion(mammoth.images);
    const rawConverted = await mammoth.convertToHtml({ arrayBuffer }, conversion.options);
    if (isStale()) return;
    conversion.assertWithinLimits();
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
    this.documentLinks ??= new ViewerLinks(
      this,
      () => (this.fetchState.kind === 'loaded' && this.sourceHost.isSourceCurrent() ? this.fetchState : undefined),
      (href) => !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented,
    );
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
      if (!/^H[1-6]$/.test(heading.tagName)) continue;
      const level = Number(heading.tagName[1]);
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
    return !this.outlineReleased && !this.sourceHost.detached.scheduled && this.sourceHost.isSourceCurrent() ? [...this.headingTree] : [];
  }

  // -- anchor-target: applyAnchor per kind -----------------------------------------------------

  /** The latest jump, from `scrollToAnchor()` or from `anchor`, where `null` counts as one too. */
  private anchorRequest?: NavigationRequest;
  /** The last `anchor` value that has its place in the order of requests. */
  private notedAnchor: LyraAnchor | string | null = null;
  /** The request of an `anchor` assignment that waits for the next update. */
  private assignedAnchor?: NavigationRequest;
  /** The same request while that update applies it. */
  private applyingAnchor?: NavigationRequest;

  /** An assigned `anchor` ranks from its assignment, not from the later update that applies it. */
  private takeInAnchor(): void {
    if (this.anchor === this.notedAnchor) return;
    this.notedAnchor = this.anchor;
    this.assignedAnchor = this.beginAnchor();
  }

  private beginAnchor(): NavigationRequest {
    this.takeInAnchor();
    this.anchorRequest?.withdraw();
    return (this.anchorRequest = this.navigation.begin(() => this.replaceAnchor()));
  }

  protected override replaceAnchor(): void {
    this.anchorRequest?.withdraw();
    super.replaceAnchor();
  }

  /** Unlike a newer request, this leaves an assignment that waits for its update to be applied. */
  protected override cancelPendingAnchor(): void {
    this.assignedAnchor = undefined;
    this.anchorRequest?.withdraw();
    super.cancelPendingAnchor();
  }

  override scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    if (this.applyingAnchor) this.applyingAnchor = undefined;
    else this.beginAnchor();
    return super.scrollToAnchor(target);
  }

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const root = this.contentRoot();
    // An assignment that waits for its update has replaced the jump that asks here.
    if (!root || this.assignedAnchor) return false;
    return this.textRuntime.applyAnchor(root, anchor, this.anchorRequest);
  }

  /** Overrides `DocumentAnchorTarget`'s default (whole render-root) selection scope -- only
   *  `[part="content"]` is a meaningful text-quote scope for this component. */
  protected override computeSelectionAnchor(range: Range): LyraAnchor | null {
    const root = this.contentRoot();
    if (!root) return null;
    return this.textRuntime.computeSelectionAnchor(root, range);
  }

  private onContentClick = (e: MouseEvent): void => {
    this.textRuntime.onContentClick(e);
  };

  /** Case-insensitive substring search over the rendered content's text.
   *  An empty/whitespace-only query, or no loaded content, behaves like `clearSearch()` and resolves
   *  `0`. Queries are limited to 4,096 code units, the indexed corpus to 1,000,000 code units and
   *  20,000 text nodes, and each pass to 4,000,000 scanned code units. Up to 1,000 matches are
   *  retained and a 200-match window is painted, with the first one scrolled into view;
   *  `lr-search-change.detail.matchCountExact=false` identifies the resolved return as a lower
   *  bound. */
  async search(query: string): Promise<number> {
    return this.textRuntime.search(query);
  }

  /** Advances to the next match, wrapping to the first after the last. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchNext(): Promise<boolean> {
    return this.textRuntime.stepSearch(1);
  }

  /** Moves to the previous match, wrapping to the last before the first. Resolves `false` (no-op)
   *  when there are no matches. */
  async searchPrevious(): Promise<boolean> {
    return this.textRuntime.stepSearch(-1);
  }

  /** Clears the query, matches, and any painted marks, and resets `lr-search-change` to a
   *  0-match/no-active-index state. */
  clearSearch(): void {
    this.textRuntime.clearSearch();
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
            ${this.documentLinks?.surface('output') ?? nothing}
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
        ${this.lazyParts.render()}<div part="body">${this.renderBody()}${this.textRuntime.renderHighlightActions()}</div>
        ${this.fetchState.kind === 'loaded' ? renderPaintedHighlightLimit(this, this.resolvedHighlightActions.length, 'text-quote') : nothing}${this.renderAnchorLiveRegion()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-docx-viewer': LyraDocxViewer;
  }
}
