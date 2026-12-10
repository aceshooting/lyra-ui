import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import {
  TextViewerTarget,
  type LyraSearchChangeDetail,
  type LyraTextViewerTargetEventMap,
} from '../../../internal/text-viewer-target.js';
import { LyraUserFacingError, resolveOwnerFetchTarget } from '../../../internal/resource-loader.js';
import { resolveViewerSourceError } from '../../../internal/viewer-failure-message.js';
import { sanitizeCssLength } from '../../../internal/safe-css.js';
import {
  adaptPptxViewer,
  getPptxRenderer,
  type PptxFitMode,
  type PptxSearchHighlightHandle,
  type PptxRendererModule,
  type PptxTextSearchResult,
  type PptxViewerAdapter,
  type PptxViewerAdapterEvent,
} from './pptx-loader.js';
import { assertPptxArchiveWithinLimits } from './pptx-resource-guard.js';
import { styles } from './pptx-viewer.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { ViewerAnnouncementController } from '../viewer-announcements.js';
import { DeferredTeardown } from '../../../internal/deferred-teardown.js';
import { ViewerSourceController, type ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import type { AnchorResultDetail, LyraAnchor, LyraAnchorKind, TextSelectDetail } from '../../../internal/document-anchors.js';
import { textQuoteContextScore } from '../../../internal/document-anchors.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
import { PageViewerSnapshotController } from '../page-rail/page-viewer-snapshot.js';
import type {
  LyraPageViewerSnapshot,
  LyraPageViewerStateChangeDetail,
  PageThumbnailRenderHandle,
} from '../page-rail/page-rail.class.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { renderViewerLoading, viewerLoadingStyles } from '../viewer-loading.js';
import {
  captureFocusedButtonPart,
  keepPagerFocus,
  renderViewerPagerButton,
  viewerPagerStyles,
} from '../viewer-pager.js';
import { viewerFrameStyles } from '../viewer-frame.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { trackScrollRegions } from '../../../internal/scroll-region.js';
import { invalidateLyraLocaleCache } from '../../../internal/localization-runtime.js';
import { boundedViewerSearchQuery, ViewerSearchWorkBudget } from '../viewer-search-limits.js';
import { blankNumberConverter } from '../../../internal/converters.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_loading, LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_pptxViewerFidelityNotice, LYRA_DEFAULT_pptxViewerLabel, LYRA_DEFAULT_pptxViewerMissingLibrary, LYRA_DEFAULT_pptxViewerNextSlide, LYRA_DEFAULT_pptxViewerPreviousSlide, LYRA_DEFAULT_pptxViewerRenderError, LYRA_DEFAULT_pptxViewerSlideOf } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraViewerDiagnostic,
  LyraViewerDiagnosticCode,
  LyraViewerDiagnosticEventDetail,
  LyraViewerDiagnosticSeverity,
} from '../viewer-diagnostics.js';

type PptxPhase = 'idle' | 'loading' | 'mounted' | 'error';
const MAX_PPTX_SEARCH_MATCHES = 10_000;
const MAX_PPTX_THUMBNAIL_WIDTH = 2_048;
const MIN_PPTX_ZOOM = 0.25;
const MAX_PPTX_ZOOM = 4;

/** Scaling baseline for `zoom`: the container width, or the presentation's intrinsic slide size. */
export type LyraPptxViewerFit = 'width' | 'none';

/** Fit mode the renderer understands; any value other than `'none'` keeps the width baseline. */
function rendererFitMode(fit: string): PptxFitMode {
  return fit === 'none' ? 'none' : 'contain';
}

export interface LyraPptxViewerEventMap extends LyraTextViewerTargetEventMap {
  'lr-load': CustomEvent<{ slideCount: number }>;
  'lr-slide-change': CustomEvent<{ index: number; count: number }>;
  'lr-page-change': CustomEvent<{ page: number; pageCount: number }>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-page-viewer-state-change': CustomEvent<LyraPageViewerStateChangeDetail>;
}

class LyraPptxViewerBase extends LyraElement<LyraPptxViewerEventMap> {}

/**
 * Best-effort client-side PPTX viewer with optional `@aiden0z/pptx-renderer`.
 * An always-visible fidelity notice covers unrendered animations, equations, embedded OLE
 * objects, notes, and several advanced effects.
 * Remote bytes and measured ZIP expansion are bounded before renderer parsing. Peers lacking
 * complete, safely bounded ZIP limits fail closed.
 * Slides and thumbnails block external images, picture fills, audio, video, and posters linked
 * by the presentation. Embedded package media remains; linked media is omitted or gets a placeholder.
 * Click-driven hyperlinks are unchanged.
 * `text-quote` searches all slides, preferring `prefix`/`suffix` matches; `page` navigates one-based slides.
 * Lyra assigns no slide fragment IDs. Fragments require exact DOM IDs in mounted renderer output;
 * these IDs are unstable. Use `page`/`goToSlide()` or `text-quote`.
 * Local `data` (a Blob, File, or ArrayBuffer) takes precedence over `src` under the same limits.
 * `fit` picks the scaling baseline and `zoom` multiplies it. Speaker notes are not shown.
 *
 * @customElement lr-pptx-viewer
 * @event lr-load - Fired after a presentation opens. `detail: { slideCount }`.
 * @event lr-page-change - Fired when `page` changes while a presentation is shown, with the
 *   same `detail: { page, pageCount }` shape as `<lr-pdf-viewer>`.
 * @event lr-slide-change - Fired when the active slide changes; the new "Slide X of Y" position is
 *   also announced through the shared polite region (the initial load is not).
 * @event lr-render-error - Fired for terminal fetch/open/render failures and rejected public slide
 *   navigation. Navigation rejection enters the localized error state. Recoverable post-load
 *   slide/node/search events use `lr-viewer-diagnostic` without also posing as terminal errors.
 * @event {CustomEvent<LyraSearchChangeDetail>} lr-search-change - Fired whenever search state
 *   changes, including source-reset and effective-locale re-evaluation. Search accepts at most
 *   4,096 query code units, validates at most 4,000,000 result code
 *   units, and retains at most 10,000 valid matches; `matchCountExact=false` identifies a
 *   ceiling-truncated lower bound. Bubbling, composed, and non-cancelable.
 * @event {CustomEvent<AnchorResultDetail>} lr-anchor-result - Fired after an `anchor` assignment or
 *   `scrollToAnchor()` call is applied. `detail: { found: boolean }`. Bubbling, composed, and
 *   non-cancelable.
 * @event {CustomEvent<TextSelectDetail>} lr-text-select - Fired after a selection ends inside the
 *   rendered presentation. `detail: { text: string; anchor: LyraAnchor | null; rects: DOMRect[] }`.
 *   Bubbling, composed, and non-cancelable.
 * @event lr-viewer-diagnostic - Structured renderer diagnostics for slide/node/search failures.
 *   `detail.diagnostic` includes a stable code, source, cause, `fatal`, and page/node when known.
 * @event lr-page-viewer-state-change - Correlated page lifecycle state for `lr-page-rail` and
 *   other page-addressed integrations. `detail.snapshot` equals `pageViewerSnapshot`.
 * @csspart base - The named viewer region with explicit `aria-busy`.
 * @csspart spinner - The shared loading treatment.
 * @csspart header - The optional presentation-name row.
 * @csspart name - The presentation name.
 * @csspart notice - The persistent fidelity notice.
 * @csspart error - Visible ordinary error text; transitions announce through the shared
 *   document-level assertive region.
 * @csspart nav - Slide navigation controls.
 * @csspart previous-button - Previous-slide button.
 * @csspart previous-icon - Previous-slide icon; mirrors with effective RTL direction.
 * @csspart slide-count - Current slide indicator.
 * @csspart next-button - Next-slide button.
 * @csspart next-icon - Next-slide icon; mirrors with effective RTL direction.
 * @csspart container - The renderer-owned output container.
 * @cssprop [--lr-pptx-viewer-max-height=none] - Maximum block size of the scrollable renderer
 *   output container before it scrolls internally. Also settable via the `max-height` property.
 * @cssprop [--lr-viewer-pager-button-hover-bg=var(--lr-color-brand-quiet)] - Hover fill and press tint base for the pager buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraPptxViewer extends TextViewerTarget(LyraPptxViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    loading: LYRA_DEFAULT_loading,
    pptxViewerFidelityNotice: LYRA_DEFAULT_pptxViewerFidelityNotice,
    pptxViewerLabel: LYRA_DEFAULT_pptxViewerLabel,
    pptxViewerMissingLibrary: LYRA_DEFAULT_pptxViewerMissingLibrary,
    pptxViewerNextSlide: LYRA_DEFAULT_pptxViewerNextSlide,
    pptxViewerPreviousSlide: LYRA_DEFAULT_pptxViewerPreviousSlide,
    pptxViewerRenderError: LYRA_DEFAULT_pptxViewerRenderError,
    pptxViewerSlideOf: LYRA_DEFAULT_pptxViewerSlideOf,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  // `srOnly` keeps the anchor-target mixin's aria-hidden diagnostic mirror from painting as a
  // visible row under the fidelity notice. The spoken copy lives in the document-level sink.
  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerPagerStyles, srOnly, viewerLoadingStyles];

  /** URL of the PPTX file. */
  @property() src = '';
  /** Local presentation bytes. A Blob (including File) or ArrayBuffer takes precedence over src. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  private get documentSource(): Blob | ArrayBuffer | string {
    return this.data ?? this.src;
  }
  /** Optional presentation name. */
  @property() name = '';
  /** Accessible-name override for the viewer region. Omitting it falls back to `name`, then a
   *  localized default; an explicit empty string clears it. */
  @property() label?: string;
  /** One-based current slide for page-addressed integrations; assignments navigate when ready. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** A CSS `max-height` that caps the scrollable renderer output container; invalid values are ignored. */
  @property({ attribute: 'max-height' }) maxHeight = '';
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and the slide `[part="container"]` takes
   * the rest and becomes the single scroller, replacing the `max-height` cap while set. Without it
   * the viewer sits at its content height. Needs a definite parent height: like any percentage,
   * `block-size: 100%` resolves to `auto` against an auto-height parent. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;
  /** Slide zoom multiplier of the `fit` baseline, clamped to the range 0.25–4. A blank or invalid
   *  value restores `1`. Defaults to `1`. */
  @property({ converter: blankNumberConverter(1) }) zoom = 1;
  /** Scaling baseline for `zoom`: `'width'` fits slides to the container width; `'none'` uses the
   *  presentation's intrinsic slide size. Any other value behaves as `'width'`. Defaults to `'width'`. */
  @property() fit: LyraPptxViewerFit = 'width';
  /**
   * Searches the renderer's complete presentation model, including slides that windowed rendering
   * has not mounted. Queries are capped at 4,096 code units, peer output validation at 4,000,000
   * code units, and retained results at 10,000. Navigation uses renderer-owned node overlays;
   * `lr-search-change.detail.matchCountExact=false` identifies a ceiling-truncated lower bound.
   */
  override async search(query: string): Promise<number> {
    // `lang` can change without a Lit property update; validate against a fresh effective locale.
    invalidateLyraLocaleCache(this);
    const generation = ++this.pptxSearchGeneration;
    const viewer = this.viewer;
    const boundedQuery = boundedViewerSearchQuery(query, this.effectiveLocale);
    this.pptxSearchQuery = query;
    this.lastSearchLocale = this.effectiveLocale;
    this.disposeSearchHighlight();
    this.clearPeerSearchHighlights(viewer);
    if (!boundedQuery.accepted) {
      this.pptxSearchMatches = [];
      this.pptxSearchMatchCountExact = false;
      this.pptxSearchActiveIndex = -1;
      this.emitPptxSearchChange();
      return 0;
    }
    if (!viewer || !boundedQuery.needle) {
      this.pptxSearchMatches = [];
      this.pptxSearchMatchCountExact = true;
      this.pptxSearchActiveIndex = -1;
      this.emitPptxSearchChange();
      return 0;
    }
    try {
      const raw = viewer.searchText(query.trim(), { matchCase: false });
      if (generation !== this.pptxSearchGeneration || viewer !== this.viewer) {
        return 0;
      }
      const normalized = this.normalizeSearchResults(raw, viewer.slideCount);
      const count = normalized.matches.length;
      this.pptxSearchMatches = normalized.matches;
      this.pptxSearchMatchCountExact = normalized.matchCountExact;
      this.pptxSearchActiveIndex = count > 0 ? 0 : -1;
      this.emitPptxSearchChange();
      if (this.pptxSearchActiveIndex >= 0) {
        await this.focusPptxSearchMatch(this.pptxSearchActiveIndex, generation, viewer);
      }
      return generation === this.pptxSearchGeneration && viewer === this.viewer ? count : 0;
    } catch (cause) {
      if (generation !== this.pptxSearchGeneration || viewer !== this.viewer) return 0;
      this.pptxSearchMatches = [];
      this.pptxSearchMatchCountExact = false;
      this.pptxSearchActiveIndex = -1;
      this.reportPeerDiagnostic('pptx-search-error', cause);
      this.emitPptxSearchChange();
      return 0;
    }
  }

  override async searchNext(): Promise<boolean> {
    const viewer = this.viewer;
    if (!viewer || this.pptxSearchMatches.length === 0) return false;
    const generation = ++this.pptxSearchGeneration;
    this.pptxSearchActiveIndex = (this.pptxSearchActiveIndex + 1) % this.pptxSearchMatches.length;
    this.emitPptxSearchChange();
    await this.focusPptxSearchMatch(this.pptxSearchActiveIndex, generation, viewer);
    return generation === this.pptxSearchGeneration;
  }

  override async searchPrevious(): Promise<boolean> {
    const viewer = this.viewer;
    if (!viewer || this.pptxSearchMatches.length === 0) return false;
    const generation = ++this.pptxSearchGeneration;
    this.pptxSearchActiveIndex = (
      this.pptxSearchActiveIndex - 1 + this.pptxSearchMatches.length
    ) % this.pptxSearchMatches.length;
    this.emitPptxSearchChange();
    await this.focusPptxSearchMatch(this.pptxSearchActiveIndex, generation, viewer);
    return generation === this.pptxSearchGeneration;
  }

  override clearSearch(): void {
    this.pptxSearchGeneration++;
    this.pptxSearchQuery = '';
    this.pptxSearchMatches = [];
    this.pptxSearchMatchCountExact = true;
    this.pptxSearchActiveIndex = -1;
    this.disposeSearchHighlight();
    this.clearPeerSearchHighlights(this.viewer);
    this.emitPptxSearchChange();
  }

  /** Clears renderer highlights; a throwing peer is reported, never allowed to abort the search. */
  private clearPeerSearchHighlights(viewer: PptxViewerAdapter | undefined): void {
    try {
      viewer?.clearSearchHighlights();
    } catch (cause) {
      if (viewer === this.viewer) this.reportPeerDiagnostic('pptx-search-error', cause);
    }
  }

  @state() private phase: PptxPhase = 'idle';
  /** The renderer is opening into the mounted container; still busy, spinner shown. */
  @state() private opening = false;
  private readonly renderErrorMessage = () => this.localize('pptxViewerRenderError');
  @state() private errorMessage = this.renderErrorMessage;
  @state() private slideCount = 0;
  @state() private currentSlideIndex = 0;
  @query('[part="container"]') private containerEl?: HTMLElement;

  /** @internal Test seam for replacing the optional renderer. */
  loadRenderer: () => Promise<PptxRendererModule | null> = getPptxRenderer;
  private viewer?: PptxViewerAdapter;
  private viewerUnsubscribe?: () => void;
  private generation = 0;
  private loadSrc: Blob | ArrayBuffer | string = '';
  /** The fit mode and zoom percentage the mounted renderer was last given. */
  private appliedView?: { fit: PptxFitMode; zoomPercent: number };
  private readonly source = new ViewerSourceController(this, {
    load: (response, token) => this.openPresentation(response, token),
    onError: (error, token) => {
      if (this.isLoadStale(token)) return;
      const { failure, message } = resolveViewerSourceError(error, this.localize.bind(this));
      this.reportLoadError(failure, message, token);
    },
    // A pending renderer open owns the mounted container, so a same-task move keeps it too.
    retainAcrossMove: () => this.phase !== 'loading',
  });
  private readonly announcements = new ViewerAnnouncementController(this);
  private pptxSearchQuery = '';
  private lastSearchLocale = '';
  private pptxSearchMatches: PptxTextSearchResult[] = [];
  private pendingSearchResetEvent = false;
  private pptxSearchMatchCountExact = true;
  private pptxSearchActiveIndex = -1;
  private pptxSearchGeneration = 0;
  private searchHighlight?: PptxSearchHighlightHandle;
  private readonly pageViewerState = new PageViewerSnapshotController();

  /** Atomic readonly page/count/lifecycle state; `identity` changes for every load transaction. */
  get pageViewerSnapshot(): LyraPageViewerSnapshot {
    return this.pageViewerState.value;
  }
  /** Intentionally inert -- `pageViewerSnapshot` is always the atomic state the last load/slide
   *  transaction published. A getter with no setter throws (in strict-mode module code, which
   *  every consumer runs) the moment anything assigns to it, including a stray
   *  `.pageViewerSnapshot=${x}` template binding; this no-op keeps that assignment harmless
   *  instead of throwing from inside framework internals. */
  set pageViewerSnapshot(_value: LyraPageViewerSnapshot) {
    // Deliberate no-op; see getter doc comment above.
  }

  protected override textContentRoot(): Element | null {
    // Only renderer output is document text; the header, notice, spinner and error are chrome.
    return this.phase === 'mounted' && !this.opening ? this.renderRoot.querySelector('[part="container"]') : null;
  }

  /** Deck-wide `text-quote`, one-based `page`, and `fragment` ids in the mounted output. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['text-quote', 'fragment', 'page'];

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const viewer = this.viewer;
    if (anchor.kind === 'page') {
      const index = anchor.page - 1;
      if (!viewer || !Number.isInteger(anchor.page) || index < 0 || index >= this.slideCount) return false;
      await this.goToSlide(index);
      return viewer === this.viewer && this.currentSlideIndex === index;
    }
    if (anchor.kind === 'text-quote' && viewer) {
      // Only nearby slides are mounted: show the cited slide before resolving the quote.
      const slideIndex = this.slideForTextQuote(viewer, anchor);
      if (slideIndex >= 0 && slideIndex !== this.currentSlideIndex) {
        await this.goToSlide(slideIndex);
        if (viewer !== this.viewer || this.currentSlideIndex !== slideIndex) return false;
        await this.updateComplete;
        if (!this.isConnected || viewer !== this.viewer) return false;
      }
    }
    return this.applyMountedAnchor(anchor);
  }

  /** The mixin's `applyAnchor()`, which its narrowed public type hides from `super`. */
  private applyMountedAnchor(anchor: LyraAnchor): Promise<boolean> {
    const base = Object.getPrototypeOf(LyraPptxViewer.prototype) as {
      applyAnchor(this: LyraPptxViewer, anchorTarget: LyraAnchor): Promise<boolean>;
    };
    return base.applyAnchor.call(this, anchor);
  }

  /** Slide of the quote occurrence best matching its prefix/suffix, or -1. */
  private slideForTextQuote(
    viewer: PptxViewerAdapter,
    anchor: Extract<LyraAnchor, { kind: 'text-quote' }>,
  ): number {
    const quote = anchor.quote.trim();
    const bounded = boundedViewerSearchQuery(quote, this.effectiveLocale);
    if (!bounded.accepted || !bounded.needle) return -1;
    let matches: PptxTextSearchResult[];
    try {
      matches = this.normalizeSearchResults(viewer.searchText(quote, { matchCase: false }), viewer.slideCount).matches;
    } catch (cause) {
      this.reportPeerDiagnostic('pptx-search-error', cause);
      return -1;
    }
    let best: PptxTextSearchResult | undefined;
    let bestScore = -1;
    for (const match of matches) {
      const score = textQuoteContextScore(match.text, match.matchStart, match.matchEnd, anchor.prefix, anchor.suffix);
      if (score > bestScore) {
        best = match;
        bestScore = score;
      }
    }
    return best?.slideIndex ?? -1;
  }

  private readonly onViewerEvent = (event: PptxViewerAdapterEvent): void => {
    if (event.kind === 'slide-change') {
      this.commitSlide(event.index);
      return;
    }
    this.reportPeerDiagnostic(event.code, event.cause, {
      page: event.page,
      nodeId: event.nodeId,
    }, event.fatal);
  };

  /** `part` of the enabled pager button that had focus when the current update started. */
  private focusedPagerPart: string | null = null;

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    const focusedPart = this.focusedPagerPart;
    this.focusedPagerPart = null;
    keepPagerFocus(this, focusedPart);
    this.announcements.transition(
      'load',
      this.phase,
      this.phase === 'error' ? this.errorMessage() : this.localize('loading'),
    );
    const sourceChanged = changed.has('data') || (this.data == null && changed.has('src'));
    if (sourceChanged) this.scheduleAfterUpdate(() => { void this.mount(); });
    if (sourceChanged && this.pendingSearchResetEvent) {
      this.pendingSearchResetEvent = false;
      this.emitPptxSearchChange();
    }
    // Only a committed slide is a page change: a requested page that is still navigating (or
    // whose navigation fails) is announced by commitSlide() once it lands, or never.
    if (
      changed.has('page')
      && this.phase === 'mounted'
      && changed.get('page') !== undefined
      && changed.get('page') !== this.page
      && this.page - 1 === this.currentSlideIndex
    ) this.emit('lr-page-change', { page: this.page, pageCount: this.slideCount });
    if (changed.has('page') && this.viewer && this.page - 1 !== this.currentSlideIndex) {
      const page = this.page;
      this.scheduleAfterUpdate(() => {
        if (this.page === page) void this.goToSlide(page - 1);
      }, 'page-navigation');
    }
    if ((changed.has('zoom') || changed.has('fit')) && this.viewer) {
      this.scheduleAfterUpdate(() => { void this.applyView(); }, 'view');
    }
    const locale = this.effectiveLocale;
    if (locale !== this.lastSearchLocale) {
      const shouldRecompute = this.pptxSearchQuery !== '';
      this.lastSearchLocale = locale;
      if (shouldRecompute) {
        this.scheduleAfterUpdate(() => {
          void this.search(this.pptxSearchQuery);
        }, 'search');
      }
    }
  }

  protected override willUpdate(changed: PropertyValues): void {
    // Replacing a deck retires navigation aimed at it. This runs before the inherited hook applies
    // a declarative anchor assigned in the same update, which must survive.
    if (
      (changed.has('data') && (changed.get('data') != null || Boolean(this.src)))
      || (this.data == null && changed.has('src') && changed.get('src'))
    ) this.cancelPendingAnchor();
    super.willUpdate(changed);
    this.focusedPagerPart = captureFocusedButtonPart(this);
    if (changed.has('zoom')) this.zoom = finiteRange(this.zoom, 1, MIN_PPTX_ZOOM, MAX_PPTX_ZOOM);
    if (changed.has('data') || (this.data == null && changed.has('src'))) {
      this.pendingSearchResetEvent ||= this.hasPptxSearchState();
      this.resetPptxSearchState();
    }
    if (changed.has('page') || changed.has('slideCount')) {
      this.page = finiteInteger(this.page, 1, 1, Math.max(1, this.slideCount));
    }
  }

  private readonly detached = new DeferredTeardown(() => this.releaseDetachedPresentation());
  // The outer region carries the viewer name; the scroll body gets its own name.
  private readonly scrollRegions = trackScrollRegions(this, () => [
    this.containerEl ? { el: this.containerEl, name: this.localize('scrollerLabel') } : null,
  ]);

  override connectedCallback(): void {
    super.connectedCallback();
    this.announcements.connect();
    const moved = this.detached.cancel();
    // After a genuine disconnect updated()'s `src` gate won't fire again, so re-arm the mount.
    if (this.hasUpdated && this.documentSource && (!moved || this.phase === 'loading')) this.scheduleAfterUpdate(() => { void this.mount(); });
  }

  override disconnectedCallback(): void {
    this.announcements.disconnect();
    super.disconnectedCallback();
    this.detached.schedule();
  }

  private releaseDetachedPresentation(): void {
    this.teardown();
    // Reset rather than leaving stale "mounted" state behind: without this,
    // a reconnect that isn't followed by a fresh mount (src unset, or the
    // reconnect races ahead of connectedCallback's remount) would keep
    // rendering the nav/slide controls as if a presentation were still
    // loaded, against a destroyed renderer -- an empty container with
    // live-looking prev/next buttons that silently no-op every click,
    // instead of an empty/idle state.
    this.phase = 'idle';
    this.opening = false;
    this.slideCount = 0;
    this.currentSlideIndex = 0;
    this.page = 1;
    this.pageViewerState.reset();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.detached.flush(); // a move into another document reloads there
    this.announcements.adopted();
  }

  /** The mounted renderer, only while it still belongs to the current source. A `src` or `data`
   *  assigned in the same task has not started mounting yet, so the previous presentation must not answer. */
  private currentViewer(): PptxViewerAdapter | undefined {
    return this.loadSrc === this.documentSource ? this.viewer : undefined;
  }

  /** Brings the mounted renderer to the current `fit`/`zoom`. A missing renderer capability leaves
   *  the presentation as it is; a rejection is a recoverable diagnostic. */
  private async applyView(): Promise<void> {
    const viewer = this.currentViewer();
    const applied = this.appliedView;
    if (!viewer || !applied) return;
    const fit = rendererFitMode(this.fit);
    const zoomPercent = Math.round(this.zoom * 100);
    try {
      if (fit !== applied.fit) {
        applied.fit = fit;
        await viewer.setFitMode?.(fit);
      }
      if (viewer !== this.viewer) return;
      if (zoomPercent !== applied.zoomPercent) {
        applied.zoomPercent = zoomPercent;
        await viewer.setZoom?.(zoomPercent);
      }
    } catch (cause) {
      if (viewer === this.viewer && this.isConnected) this.reportPeerDiagnostic('pptx-slide-render-error', cause, { page: this.currentSlideIndex + 1 });
      return;
    }
    // The re-rendered slides can change overflow without any host update; re-measure the scroller.
    if (viewer === this.viewer) this.scrollRegions.sync();
  }

  /** Navigates to a zero-based slide index. A current renderer rejection is contained, enters the
   * localized error state, and emits `lr-render-error`; invalid or stale navigation, including one
   * issued before a newly assigned `src` has mounted, is a no-op. */
  async goToSlide(index: number): Promise<void> {
    const viewer = this.currentViewer();
    if (!viewer || !Number.isSafeInteger(index) || index < 0 || index >= viewer.slideCount) return;
    const generation = this.generation;
    try {
      await viewer.goToSlide(index);
    } catch (error) {
      // Superseded work is recognised by ownership alone: an AbortError from the current renderer
      // is a failure like any other rejection.
      if (!this.isConnected || generation !== this.generation || viewer !== this.viewer) return;
      this.teardown();
      this.phase = 'error';
      this.slideCount = 0;
      this.currentSlideIndex = 0;
      this.page = 1;
      this.errorMessage = this.renderErrorMessage;
      this.publishPageViewerSnapshot('error', 0);
      this.emit('lr-render-error', { error });
      return;
    }
    if (
      this.isConnected
      && generation === this.generation
      && viewer === this.viewer
      && viewer.currentSlideIndex !== this.currentSlideIndex
    ) {
      this.commitSlide(viewer.currentSlideIndex);
    }
  }

  /** Renders a one-based slide preview into `container`. The caller owns the returned handle.
   *  Resolves `false` for an invalid page or while a newly assigned `src` has not mounted. */
  async renderPageThumbnailToContainer(
    page: number,
    container: HTMLElement,
    options?: { width?: number | undefined },
  ): Promise<PageThumbnailRenderHandle | false> {
    const viewer = this.currentViewer();
    const generation = this.generation;
    const width = options?.width ?? 96;
    if (
      !viewer
      || !Number.isSafeInteger(page)
      || page < 1
      || page > viewer.slideCount
      || !Number.isFinite(width)
      || width <= 0
      || width > MAX_PPTX_THUMBNAIL_WIDTH
    ) return false;
    const previousChildren = [...container.childNodes];
    const restorePreviousChildren = (): void => {
      container.replaceChildren(...previousChildren);
    };
    let handle: ReturnType<PptxViewerAdapter['renderThumbnailToContainer']>;
    try {
      handle = viewer.renderThumbnailToContainer(page - 1, container, { width });
    } catch {
      restorePreviousChildren();
      return false;
    }
    if (!handle) {
      restorePreviousChildren();
      return false;
    }
    const release = (): false => {
      try { handle!.dispose(); } catch { /* The retired preview must not block restoring the target. */ }
      restorePreviousChildren();
      return false;
    };
    try {
      await handle.ready;
    } catch {
      return release();
    }
    if (generation !== this.generation || viewer !== this.viewer || !this.isConnected || !container.isConnected) {
      return release();
    }
    for (const child of previousChildren) {
      if (child.parentNode === container) child.remove();
    }
    return handle;
  }

  private isValidSlideIndex(index: number): boolean {
    return Number.isSafeInteger(index) && index >= 0 && index < this.slideCount;
  }

  private commitSlide(index: number): void {
    if (!this.isValidSlideIndex(index)) return;
    const changed = index !== this.currentSlideIndex;
    // A requested `page` already equals the target, so updated() sees no page change to announce.
    const requested = changed && this.page === index + 1;
    this.currentSlideIndex = index;
    this.page = index + 1;
    this.publishPageViewerSnapshot('ready', this.slideCount);
    if (!changed) return;
    if (requested && this.phase === 'mounted') this.emit('lr-page-change', { page: this.page, pageCount: this.slideCount });
    this.emit('lr-slide-change', { index, count: this.slideCount });
    if (!this.isConnected || !this.currentViewer() || this.page !== index + 1 || this.currentSlideIndex !== index) return;
    // The visible "Slide X of Y" text is not live; speak each accepted transition like pdf-viewer's page.
    const numberFormat = getNumberFormat(this.effectiveLocale);
    this.announcements.announce(this.localize('pptxViewerSlideOf', undefined, {
      current: numberFormat.format(index + 1),
      total: numberFormat.format(this.slideCount),
    }));
  }

  private publishPageViewerSnapshot(
    status: LyraPageViewerSnapshot['status'],
    pageCount: number,
  ): void {
    const snapshot = this.pageViewerState.publish(status, finiteInteger(this.page, 1, 1, Math.max(1, pageCount)), finiteInteger(pageCount, 0, 0, Number.MAX_SAFE_INTEGER));
    if (!snapshot) return;
    if (this.isConnected) this.emit('lr-page-viewer-state-change', { snapshot });
  }

  private teardown(): void {
    const shouldEmitSearchReset = this.hasPptxSearchState();
    this.source.cancel();
    this.generation++;
    const unsubscribe = this.viewerUnsubscribe;
    const viewer = this.viewer;
    this.viewerUnsubscribe = undefined;
    this.viewer = undefined;
    this.appliedView = undefined;
    this.resetPptxSearchState();
    try { unsubscribe?.(); } catch { /* Continue releasing the retired renderer. */ }
    try { viewer?.destroy(); } catch { /* Replacement and disconnect must finish. */ }
    if (shouldEmitSearchReset) this.emitPptxSearchChange();
  }

  private hasPptxSearchState(): boolean {
    return this.pptxSearchQuery !== ''
      || this.pptxSearchMatches.length > 0
      || !this.pptxSearchMatchCountExact
      || this.pptxSearchActiveIndex !== -1;
  }

  private resetPptxSearchState(): void {
    this.pptxSearchGeneration++;
    this.disposeSearchHighlight();
    try { this.viewer?.clearSearchHighlights(); } catch { /* Source replacement retires this viewer. */ }
    this.pptxSearchQuery = '';
    this.pptxSearchMatches = [];
    this.pptxSearchMatchCountExact = true;
    this.pptxSearchActiveIndex = -1;
  }

  private normalizeSearchResults(
    value: unknown,
    slideCount: number,
  ): { matches: PptxTextSearchResult[]; matchCountExact: boolean } {
    if (!Array.isArray(value)) throw new TypeError('PPTX search returned a non-array result.');
    const matches: PptxTextSearchResult[] = [];
    const work = new ViewerSearchWorkBudget();
    let matchCountExact = true;
    for (const candidate of value) {
      if (!work.consume('')) {
        matchCountExact = false;
        break;
      }
      if (!candidate || typeof candidate !== 'object') continue;
      const result = candidate as Partial<PptxTextSearchResult>;
      if (
        !Number.isSafeInteger(result.slideIndex)
        || result.slideIndex! < 0
        || result.slideIndex! >= slideCount
        || typeof result.nodeId !== 'string'
        || typeof result.text !== 'string'
        || !Number.isSafeInteger(result.matchStart)
        || !Number.isSafeInteger(result.matchEnd)
        || result.matchStart! < 0
        || result.matchEnd! < result.matchStart!
        || result.matchEnd! > result.text.length
      ) continue;
      if (!work.consume(result.nodeId) || !work.consume(result.text)) {
        matchCountExact = false;
        break;
      }
      if (matches.length === MAX_PPTX_SEARCH_MATCHES) {
        matchCountExact = false;
        break;
      }
      matches.push(candidate as PptxTextSearchResult);
    }
    return { matches, matchCountExact: matchCountExact && work.complete };
  }

  private async focusPptxSearchMatch(
    index: number,
    generation: number,
    viewer: PptxViewerAdapter,
  ): Promise<void> {
    if (generation !== this.pptxSearchGeneration || viewer !== this.viewer) return;
    const match = this.pptxSearchMatches[index];
    if (!match) return;
    this.disposeSearchHighlight();
    try {
      viewer.clearSearchHighlights();
      await viewer.goToSlide(match.slideIndex);
      if (generation !== this.pptxSearchGeneration || viewer !== this.viewer) return;
      // A peer that navigates without a slidechange still moves the viewer's own slide state.
      if (viewer.currentSlideIndex !== this.currentSlideIndex) this.commitSlide(viewer.currentSlideIndex);
      const highlight = await viewer.highlightSearchResult(match, { scrollIntoView: false });
      if (generation !== this.pptxSearchGeneration || viewer !== this.viewer) {
        highlight?.dispose();
        return;
      }
      this.searchHighlight = highlight ?? undefined;
    } catch (cause) {
      if (generation === this.pptxSearchGeneration && viewer === this.viewer) {
        this.reportPeerDiagnostic('pptx-search-error', cause, { page: match.slideIndex + 1 });
      }
    }
  }

  private disposeSearchHighlight(): void {
    const highlight = this.searchHighlight;
    this.searchHighlight = undefined;
    try { highlight?.dispose(); } catch { /* A retired highlight cannot block its replacement. */ }
  }

  private emitPptxSearchChange(): void {
    this.emit('lr-search-change', {
      query: this.pptxSearchQuery,
      matchCount: this.pptxSearchMatches.length,
      matchCountExact: this.pptxSearchMatchCountExact,
      activeIndex: this.pptxSearchActiveIndex,
    });
  }

  private reportPeerDiagnostic(
    code: 'pptx-slide-render-error' | 'pptx-node-render-error' | 'pptx-search-error',
    cause: unknown,
    location: { page?: number; nodeId?: string } = {},
    fatal = false,
  ): void {
    this.emit('lr-viewer-diagnostic', {
      diagnostic: Object.freeze({
        code,
        severity: 'error',
        fatal,
        source: 'pptx-renderer',
        cause,
        ...location,
      } as const),
    });
    if (!fatal) return;
    this.teardown();
    this.phase = 'error';
    this.slideCount = 0;
    this.currentSlideIndex = 0;
    this.page = 1;
    this.errorMessage = this.renderErrorMessage;
    this.publishPageViewerSnapshot('error', 0);
    this.emit('lr-render-error', { error: cause });
  }

  private async mount(): Promise<void> {
    const src = this.documentSource;
    this.loadSrc = src;
    this.opening = false;
    this.teardown();
    this.pageViewerState.advance();
    this.slideCount = 0;
    this.currentSlideIndex = 0;
    this.page = 1;
    if (!src) {
      this.phase = 'idle';
      this.publishPageViewerSnapshot('idle', 0);
      return;
    }
    this.phase = 'loading';
    if (this.data != null || resolveOwnerFetchTarget(this, src)) this.publishPageViewerSnapshot('loading', 0);
    if (this.isConnected && this.documentSource === src) await this.source.begin(this.src, this.data);
  }

  private isLoadStale(token: ViewerSourceToken): boolean {
    return this.source.isStale(token) || this.loadSrc !== this.documentSource;
  }

  private reportLoadError(error: unknown, message: () => string, token: ViewerSourceToken): void {
    this.phase = 'error';
    this.errorMessage = message;
    this.publishPageViewerSnapshot('error', 0);
    if (!this.isLoadStale(token)) this.emit('lr-render-error', { error });
  }

  private async openPresentation(response: Response, token: ViewerSourceToken): Promise<void> {
    if (this.isLoadStale(token)) return;
    const module = await this.loadRenderer();
    if (this.isLoadStale(token)) return;
    if (!module) {
      const message = () => this.localize('pptxViewerMissingLibrary');
      this.reportLoadError(new LyraUserFacingError(message()), message, token);
      return;
    }
    const buffer = await this.source.readArrayBuffer(response);
    if (this.isLoadStale(token)) return;
    await assertPptxArchiveWithinLimits(buffer, { signal: token.signal });
    if (this.isLoadStale(token)) return;
    // The renderer needs a laid-out container, so mount it now but stay busy until open settles.
    this.phase = 'mounted';
    this.opening = true;
    await this.updateComplete;
    if (this.isLoadStale(token)) return;
    if (!this.containerEl) { this.opening = false; return; }
    // The renderer's own defaults (width fit, 100%) are left implicit, so unset view properties
    // open exactly as before they existed.
    const view = { fit: rendererFitMode(this.fit), zoomPercent: Math.round(this.zoom * 100) };
    try {
      const openedViewer = await module.PptxViewer.open(buffer, this.containerEl, {
        externalMedia: 'block',
        zipLimits: module.RECOMMENDED_ZIP_LIMITS,
        listOptions: { windowed: true },
        ...(view.fit === 'contain' ? {} : { fitMode: view.fit }),
        ...(view.zoomPercent === 100 ? {} : { zoomPercent: view.zoomPercent }),
      });
      const destroyOpened = (): void => {
        const destroy = (openedViewer as { destroy?: unknown } | null | undefined)?.destroy;
        if (typeof destroy !== 'function') return;
        try { destroy.call(openedViewer); } catch { /* Retiring a malformed or superseded peer must not mask the outcome. */ }
      };
      if (this.isLoadStale(token)) { destroyOpened(); return; }
      const viewer = adaptPptxViewer(openedViewer);
      if (!viewer) {
        destroyOpened();
        throw new TypeError('The PPTX renderer did not expose the required viewer capabilities.');
      }
      this.viewer = viewer;
      this.appliedView = view;
      this.viewerUnsubscribe = viewer.subscribe(this.onViewerEvent);
      this.slideCount = viewer.slideCount;
      if (this.isValidSlideIndex(viewer.currentSlideIndex)) {
        this.currentSlideIndex = viewer.currentSlideIndex;
        this.page = viewer.currentSlideIndex + 1;
      }
      this.opening = false;
      // Renderer-mounted slides can overflow without any host update; re-measure the scroller.
      this.scrollRegions.sync();
      this.publishPageViewerSnapshot('ready', viewer.slideCount);
      if (!this.isLoadStale(token)) this.emit('lr-load', { slideCount: viewer.slideCount });
      // A view change made while the renderer was opening applies now.
      if (!this.isLoadStale(token)) void this.applyView();
    } catch (error) {
      if (!this.isLoadStale(token)) this.reportLoadError(error, this.renderErrorMessage, token);
    } finally {
      if (!this.isLoadStale(token)) this.opening = false;
    }
  }

  private renderBody(): TemplateResult | typeof nothing {
    if (this.phase === 'loading') return renderViewerLoading(this.localize('loading'));
    if (this.phase === 'error') return html`<div part="error">${this.errorMessage()}</div>`;
    if (this.phase !== 'mounted') return nothing;
    // One template for both states, so the container the renderer opened into is kept.
    return html`
      ${this.opening ? renderViewerLoading(this.localize('loading')) : nothing}
      <div part="nav" ?hidden=${this.opening || this.slideCount <= 1}>
        ${renderViewerPagerButton('previous', this.localize('pptxViewerPreviousSlide'), this.currentSlideIndex <= 0, () => void this.goToSlide(this.currentSlideIndex - 1))}
        <span part="slide-count">${this.localize('pptxViewerSlideOf', undefined, {
          current: getNumberFormat(this.effectiveLocale).format(this.currentSlideIndex + 1),
          total: getNumberFormat(this.effectiveLocale).format(this.slideCount),
        })}</span>
        ${renderViewerPagerButton('next', this.localize('pptxViewerNextSlide'), this.currentSlideIndex >= this.slideCount - 1, () => void this.goToSlide(this.currentSlideIndex + 1))}
      </div>
      <div part="container"></div>
    `;
  }

  /** Explicit empty `label` clears the name; blank text falls through to `name`, then the default. */
  private regionName(): string {
    if (this.label === '') return '';
    return normalizeLabel(this.label) ?? normalizeLabel(this.name) ?? this.localize('pptxViewerLabel');
  }

  override render(): TemplateResult {
    const maxHeight = sanitizeCssLength(this.maxHeight);
    const ariaLabel = viewerSemanticLabel(this, this.regionName());
    return html`
      <div
        part="base"
        role=${viewerSemanticRole(this, 'region') ?? nothing}
        aria-label=${ariaLabel ?? nothing}
        aria-busy=${this.phase === 'loading' || this.opening ? 'true' : 'false'}
        style=${styleMap(maxHeight ? { '--lr-pptx-viewer-max-height': maxHeight } : {})}
      >
        <div part="header" ?hidden=${!this.name}><span part="name">${this.name}</span></div>
        <p part="notice" role="note">${this.localize('pptxViewerFidelityNotice')}</p>
        ${this.renderBody()}${this.renderAnchorLiveRegion()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-pptx-viewer': LyraPptxViewer; }
}
