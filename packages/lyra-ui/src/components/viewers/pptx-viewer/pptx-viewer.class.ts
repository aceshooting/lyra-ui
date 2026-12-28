import { announceAfterMount, LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import type { LyraViewerLinks, ViewerLinks } from '../../../internal/viewer-links.js';
export type { LyraViewerLinks } from '../../../internal/viewer-links.js';
import { html, nothing, type PropertyValues, type TemplateResult } from 'lit';
import { property, query, state } from 'lit/decorators.js';
import { styleMap } from '../../../internal/style-map.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { srOnly } from '../../../internal/a11y.styles.js';
import { finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { DocumentAnchorTargetBase } from '../../../internal/anchor-target-base.js';
import type {
  LyraSearchChangeDetail,
  LyraTextViewerTargetEventMap,
} from '../../../internal/text-viewer-target.js';
import { DEFAULT_MAX_RESOURCE_BYTES, LyraUserFacingError, resolveMaxResourceBytes, resolveOwnerFetchTarget } from '../../../internal/resource-loader.js';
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
import { PPT_EXTENSIONS, PPT_MIME_TYPE, PPTX_EXTENSIONS, PPTX_MIME_TYPE } from './ppt-format.js';
import { hasCfbfMagic, hasFormatHint } from '../../../internal/file-signatures.js';
import { styles } from './pptx-viewer.styles.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import { ViewerSourceHostController } from '../../../internal/viewer-source-host.js';
import type { ViewerSourceToken } from '../../../internal/viewer-source-controller.js';
import type { AnchorResultDetail, LyraAnchor, LyraAnchorKind, TextSelectDetail } from '../../../internal/document-anchors.js';
import { textQuoteContextScore } from '../../../internal/document-anchors.js';
import type { LyraViewerDiagnosticEventDetail } from '../viewer-diagnostics.js';
import { PageViewerSnapshotController } from '../../../internal/page-viewer-snapshot.js';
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
import { blankNumberConverter, declaredDefaultConverter, optionalStringConverter } from '../../../internal/converters.js';
import { installDeprecatedAliases, type LyraDeprecatedAliases } from '../../../internal/deprecated-aliases.js';
import { canExitFullscreen, canFullscreenInRealm, rejectNotSupported } from '../../../internal/media-controller.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { keyEventOwnedByInnerControl } from '../../../internal/hotkey.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { OwnedFrame } from '../../../internal/owned-timer.js';
import { onScrollInput } from '../../../internal/scroll-input.js';
import { AnchorIntent, NavigationIntent, type NavigationRequest } from '../../../internal/navigation-intent.js';
import { PptxSlideDriver } from './pptx-slide-driver.js';
import type { PptxTextRuntime } from './pptx-text-runtime.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_agentQuestionFormLoadFailed, LYRA_DEFAULT_anchorJumped, LYRA_DEFAULT_anchorJumpedToPage, LYRA_DEFAULT_anchorNotFound, LYRA_DEFAULT_loading, LYRA_DEFAULT_scrollerLabel } from '../../../internal/default-strings/shared.generated.js';
import { LYRA_DEFAULT_documentPreviewFailedToLoad, LYRA_DEFAULT_documentPreviewResourceTooLarge, LYRA_DEFAULT_documentPreviewUrlNotAllowed, LYRA_DEFAULT_loadingDocument, LYRA_DEFAULT_pptxViewerFidelityNotice, LYRA_DEFAULT_pptxViewerLabel, LYRA_DEFAULT_pptxViewerMissingLibrary, LYRA_DEFAULT_pptxViewerNextSlide, LYRA_DEFAULT_pptxViewerNoNotes, LYRA_DEFAULT_pptxViewerNotesLabel, LYRA_DEFAULT_pptxViewerNotesUnavailable, LYRA_DEFAULT_pptxViewerPreviousSlide, LYRA_DEFAULT_pptxViewerRenderError, LYRA_DEFAULT_pptxViewerShapeLink, LYRA_DEFAULT_pptxViewerSlideOf } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export type {
  LyraViewerDiagnostic,
  LyraViewerDiagnosticCode,
  LyraViewerDiagnosticEventDetail,
  LyraViewerDiagnosticSeverity,
} from '../viewer-diagnostics.js';

type PptxPhase = 'idle' | 'loading' | 'mounted' | 'error';
type PptxNotesStatus = 'idle' | 'loading' | 'ready' | 'unavailable';
const FULLSCREEN_UNAVAILABLE = 'Fullscreen is unavailable for this presentation.';
const MAX_PPTX_SEARCH_MATCHES = 10_000;
const MAX_PPTX_THUMBNAIL_WIDTH = 2_048;
const MAX_CONCURRENT_PPTX_THUMBNAILS = 4;
const MIN_PPTX_ZOOM = 0.25;
const MAX_PPTX_ZOOM = 4;

/** Scaling baseline for `zoom`: the container width, or the presentation's intrinsic slide size. */
export type LyraPptxViewerFit = 'width' | 'none';

/** Fit mode the renderer understands; any value other than `'none'` keeps the width baseline. */
function rendererFitMode(fit: string): PptxFitMode {
  return fit === 'none' ? 'none' : 'contain';
}

export interface LyraPptxViewerEventMap extends LyraTextViewerTargetEventMap {
  'lr-link-activate': CustomEvent<{ href: string }>;
  'lr-load': CustomEvent<{ slideCount: number }>;
  'lr-slide-change': CustomEvent<{ index: number; count: number }>;
  'lr-page-change': CustomEvent<{ page: number; pageCount: number }>;
  'lr-render-error': CustomEvent<{ error: unknown }>;
  'lr-search-change': CustomEvent<LyraSearchChangeDetail>;
  'lr-anchor-result': CustomEvent<AnchorResultDetail>;
  'lr-text-select': CustomEvent<TextSelectDetail>;
  'lr-viewer-diagnostic': CustomEvent<LyraViewerDiagnosticEventDetail>;
  'lr-page-viewer-state-change': CustomEvent<LyraPageViewerStateChangeDetail>;
  'lr-fullscreen-change': CustomEvent<{ fullscreen: boolean }>;
}

class LyraPptxViewerBase extends LyraElement<LyraPptxViewerEventMap> {}

/**
 * Best-effort client-side PPTX viewer with optional `@aiden0z/pptx-renderer`.
 * An always-visible fidelity notice covers unrendered animations, equations, embedded OLE
 * objects, and several advanced effects.
 * Remote bytes and measured ZIP expansion are bounded before renderer parsing. Peers lacking
 * complete, safely bounded ZIP limits fail closed.
 * PowerPoint 97 to 2003 files (`.ppt`, `.pps`, `.pot`) open in a built-in reader that loads only for
 * that format and needs no peer. It shows one slide at a time with text boxes and pictures
 * at their position; master artwork, headers, footers, fills, lines, animation and speaker notes are
 * left out. Encrypted and older files show the load error.
 * EMF and WMF pictures of either format are drawn by a built-in reader, loaded only when there are any.
 * Slides and thumbnails block external images, picture fills, audio, video, and posters linked
 * by the presentation. Embedded package media remains; linked media is omitted or gets a placeholder.
 * Hyperlinks require host handling by default. Thumbnails are passive.
 * `text-quote` searches all slides, preferring `prefix`/`suffix` matches; `page` navigates one-based slides.
 * Lyra assigns no slide fragment IDs. Fragments require exact DOM IDs in mounted renderer output;
 * these IDs are unstable. Use `page`/`goToSlide()` or `text-quote`.
 * Local `data` (a Blob, File, or ArrayBuffer) takes precedence over `src` under the same limits.
 * `fit` picks the scaling baseline and `zoom` multiplies it.
 * `with-notes` shows the current slide's speaker notes as plain text below the slides;
 * `getSlideNotes()` reads them without showing them. Notes are read only when first needed.
 * The host presents fullscreen through `requestFullscreen()`; while fullscreen, ArrowRight and
 * ArrowLeft (swapped under right-to-left direction, as the pager mirrors), PageDown and PageUp,
 * Home and End change slides, and Escape exits. Style it with `lr-pptx-viewer:fullscreen`. Focus
 * moves into the viewer when presenting starts and returns to the previously focused element when
 * it ends, or stays on the viewer when that element is gone.
 *
 * @customElement lr-pptx-viewer
 * @event lr-link-activate - Cancelable. A document link was activated. `detail: { href: string }`
 *   contains the resolved HTTP(S) destination. Cancel to veto opening in native mode.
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
 * @event lr-fullscreen-change - Fired after the viewer becomes or stops being the fullscreen element,
 *   including the browser's own exit, another element taking fullscreen over it, and removal from
 *   the document; the removal notification reaches only listeners on the element itself.
 *   `detail: { fullscreen: boolean }`. Bubbling, composed, and non-cancelable.
 * @csspart base - The named viewer region with explicit `aria-busy`.
 * @csspart spinner - The shared loading treatment.
 * @csspart header - The optional presentation-name row.
 * @csspart name - The presentation name.
 * @csspart notice - The persistent fidelity notice.
 * @csspart error - Visible ordinary error text, and the notice, above the content, that a part
 *   of the viewer could not be loaded; transitions announce through the shared
 *   document-level assertive region.
 * @csspart nav - Slide navigation controls.
 * @csspart previous-button - Previous-slide button.
 * @csspart previous-icon - Previous-slide icon; mirrors with effective RTL direction.
 * @csspart slide-count - Current slide indicator.
 * @csspart next-button - Next-slide button.
 * @csspart next-icon - Next-slide icon; mirrors with effective RTL direction.
 * @csspart container - The renderer-owned output container.
 * @csspart notes - With `with-notes`, the speaker-notes region below the slides, named by its label.
 *   It scrolls past `--lr-pptx-viewer-notes-max-height` and is `aria-busy` while notes are read.
 * @csspart notes-label - The visible "Speaker notes" label naming the notes region.
 * @csspart notes-text - The current slide's notes as plain text, with its line breaks kept.
 * @csspart notes-empty - Shown instead of `notes-text` when the current slide has no notes.
 * @csspart notes-unavailable - Shown instead of `notes-text` when the slide's notes could not be read.
 * @cssprop [--lr-pptx-viewer-max-height=none] - Maximum block size of the scrollable renderer
 *   output container before it scrolls internally. Also settable via the `max-height` property.
 * @cssprop [--lr-pptx-viewer-notes-max-height=var(--lr-size-10rem)] - Maximum block size of
 *   `[part="notes"]` before it scrolls internally.
 * @cssprop [--lr-viewer-pager-button-hover-bg=var(--lr-color-brand-quiet)] - Hover fill and press tint base for the pager buttons.
 * @status stable
 * @since 4.0.0
 */
export class LyraPptxViewer extends DocumentAnchorTargetBase(LyraPptxViewerBase) {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    agentQuestionFormLoadFailed: LYRA_DEFAULT_agentQuestionFormLoadFailed,
    anchorJumped: LYRA_DEFAULT_anchorJumped,
    anchorJumpedToPage: LYRA_DEFAULT_anchorJumpedToPage,
    anchorNotFound: LYRA_DEFAULT_anchorNotFound,
    documentPreviewFailedToLoad: LYRA_DEFAULT_documentPreviewFailedToLoad,
    documentPreviewResourceTooLarge: LYRA_DEFAULT_documentPreviewResourceTooLarge,
    documentPreviewUrlNotAllowed: LYRA_DEFAULT_documentPreviewUrlNotAllowed,
    loading: LYRA_DEFAULT_loading,
    loadingDocument: LYRA_DEFAULT_loadingDocument,
    pptxViewerFidelityNotice: LYRA_DEFAULT_pptxViewerFidelityNotice,
    pptxViewerLabel: LYRA_DEFAULT_pptxViewerLabel,
    pptxViewerMissingLibrary: LYRA_DEFAULT_pptxViewerMissingLibrary,
    pptxViewerNextSlide: LYRA_DEFAULT_pptxViewerNextSlide,
    pptxViewerNoNotes: LYRA_DEFAULT_pptxViewerNoNotes,
    pptxViewerNotesLabel: LYRA_DEFAULT_pptxViewerNotesLabel,
    pptxViewerNotesUnavailable: LYRA_DEFAULT_pptxViewerNotesUnavailable,
    pptxViewerPreviousSlide: LYRA_DEFAULT_pptxViewerPreviousSlide,
    pptxViewerRenderError: LYRA_DEFAULT_pptxViewerRenderError,
    pptxViewerShapeLink: LYRA_DEFAULT_pptxViewerShapeLink,
    pptxViewerSlideOf: LYRA_DEFAULT_pptxViewerSlideOf,
    scrollerLabel: LYRA_DEFAULT_scrollerLabel,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  // `srOnly` keeps the anchor-target mixin's aria-hidden diagnostic mirror from painting as a
  // visible row under the fidelity notice. The spoken copy lives in the document-level sink.
  static override styles = [LyraElement.styles, styles, viewerFrameStyles, viewerPagerStyles, srOnly, viewerLoadingStyles];

  static { installDeprecatedAliases(); }
  protected static override deprecatedAliases: LyraDeprecatedAliases = {
    showNotes: 'withNotes',
  };

  /** URL of the PPTX file. */
  @property({ converter: declaredDefaultConverter('') }) src = '';

  /** Maximum source bytes; defaults to 25 MiB and can be raised to 250 MiB.
   * @default 26214400 */
  // numeric-guard-exempt: resolveMaxResourceBytes bounds the byte budget before reading.
  @property({ converter: blankNumberConverter(DEFAULT_MAX_RESOURCE_BYTES), attribute: 'max-bytes' }) maxBytes: number = DEFAULT_MAX_RESOURCE_BYTES;

  /** Document links emit only (`event`, default), are inert (`off`), or open in a new tab
   * after an uncanceled activation (`native`). */
  @property({ useDefault: true }) links: LyraViewerLinks = 'event';

  private documentLinks?: ViewerLinks;
  private disableThumbnailLinksFn?: (root: HTMLElement) => void;
  private textRuntime?: PptxTextRuntime;
  private textRuntimePromise?: Promise<PptxTextRuntime | undefined>;
  private selectionRoot: Element | null = null;
  private selectionRootDocument?: Document;

  private async ensureViewerLinks(): Promise<{
    readonly documentLinks: ViewerLinks;
    readonly disableThumbnailLinks: (root: HTMLElement) => void;
  }> {
    if (this.documentLinks && this.disableThumbnailLinksFn) {
      return { documentLinks: this.documentLinks, disableThumbnailLinks: this.disableThumbnailLinksFn };
    }
    const { ViewerLinks, disableThumbnailLinks } = await import('../../../internal/viewer-links.js');
    this.disableThumbnailLinksFn ??= disableThumbnailLinks;
    this.documentLinks ??= new ViewerLinks(this, () => this.currentViewer(), href =>
      !this.emit('lr-link-activate', { href }, { cancelable: true }).defaultPrevented);
    return { documentLinks: this.documentLinks, disableThumbnailLinks: this.disableThumbnailLinksFn };
  }

  /** @internal Test seam for replacing the speaker-note reader's module loader. */
  loadNotesReader: () => Promise<typeof import('./pptx-notes.js')> = () => import('./pptx-notes.js');
  /** @internal Test seam for replacing the text runtime module loader. */
  loadTextRuntime: () => Promise<typeof import('./pptx-text-runtime.js')> = () => import('./pptx-text-runtime.js');

  private readonly lazyParts = new LazyPartFailures(this, () => this.sourceHost.announcements, () => this.localize('agentQuestionFormLoadFailed'));

  private ensureTextRuntime(requested = false): Promise<PptxTextRuntime | undefined> {
    if (this.textRuntime) return Promise.resolve(this.textRuntime);
    if (this.textRuntimePromise) return this.textRuntimePromise;
    const work = this.loadTextRuntime().then(
      ({ PptxTextRuntime }) => {
        if (this.textRuntimePromise === work) this.textRuntimePromise = undefined;
        this.lazyParts.settle('text', true);
        this.textRuntime ??= new PptxTextRuntime(this, () => this.effectiveLocale);
        return this.textRuntime;
      },
      () => {
        if (this.textRuntimePromise === work) this.textRuntimePromise = undefined;
        this.lazyParts.settle('text', false, requested);
        return undefined;
      },
    );
    this.textRuntimePromise = work;
    return work;
  }
  /** Local presentation bytes. A Blob (including File) or ArrayBuffer takes precedence over src. */
  @property({ attribute: false }) data: Blob | ArrayBuffer | null = null;

  private get documentSource(): Blob | ArrayBuffer | string {
    return this.data ?? this.src;
  }
  /** Optional presentation name. */
  @property({ converter: declaredDefaultConverter('') }) name = '';
  /** Accessible-name override for the viewer region. Omitting it falls back to `name`, then a
   *  localized default; an explicit empty string clears it. */
  @property({ converter: optionalStringConverter }) label?: string;
  /** One-based current slide for page-addressed integrations; assignments navigate when ready. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  /** A CSS `max-height` that caps the scrollable renderer output container; invalid values are ignored. */
  @property({ attribute: 'max-height', converter: declaredDefaultConverter('') }) maxHeight = '';
  /** Shows the current slide's speaker notes as plain text in `[part="notes"]` below the slides,
   *  following slide changes. A slide without notes shows a localized empty state; notes that
   *  cannot be read within the archive limits show a localized unavailable state, never an error.
   *  Until notes are first read, the viewer keeps a reference to the opened archive bytes; it is
   *  released once they are read or the presentation is replaced. Defaults to `false`. */
  @property({ type: Boolean, attribute: 'with-notes', reflect: true }) withNotes = false;
  /**
   * Shows the current slide's speaker notes below the slides.
   * @deprecated Use `with-notes` (`withNotes`) instead.
   */
  @property({ type: Boolean, attribute: 'show-notes' }) showNotes = false;
  /**
   * Fills a parent with a definite block size (a dialog body, a sized flex column, a grid cell):
   * the host takes `block-size: 100%`, the other rows keep their own height, and the slide `[part="container"]` takes
   * the rest and becomes the single scroller, replacing the `max-height` cap while set. Without it
   * the viewer sits at its content height. Needs a definite parent height: like any percentage,
   * `block-size: 100%` resolves to `auto` against an auto-height parent. Defaults to `false`.
   */
  @property({ type: Boolean, reflect: true }) fill = false;
  /** Slide zoom multiplier of the `fit` baseline, clamped to the range 0.25–4 (also when written
   *  between updates). A blank or invalid value restores `1`. A rejected renderer view change is
   *  retried by the next one. Defaults to `1`. */
  @property({ converter: blankNumberConverter(1) }) zoom = 1;
  /** Scaling baseline for `zoom`: `'width'` fits slides to the container width; `'none'` uses the
   *  presentation's intrinsic slide size. Any other value behaves as `'width'`. Defaults to `'width'`. */
  @property({ converter: declaredDefaultConverter('width') }) fit: LyraPptxViewerFit = 'width';
  /**
   * Searches the renderer's complete presentation model, including slides that windowed rendering
   * has not mounted. Queries are capped at 4,096 code units, peer output validation at 4,000,000
   * code units, and retained results at 10,000. Navigation uses renderer-owned node overlays;
   * `lr-search-change.detail.matchCountExact=false` identifies a ceiling-truncated lower bound.
   * Resolves `0` without querying the outgoing deck after a same-task `src`/`data` change or
   * while a presentation is still opening (before `lr-load`), and without events on a detached viewer.
   */
  async search(query: string): Promise<number> {
    // `lang` can change without a Lit property update; validate against a fresh effective locale.
    invalidateLyraLocaleCache(this);
    // A detached viewer neither searches nor reports; its deck is being retired.
    if (!this.isConnected) return 0;
    const request = this.navigation.begin();
    const generation = ++this.pptxSearchGeneration;
    this.endSearchMove();
    const viewer = this.currentViewer();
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
      if (generation !== this.pptxSearchGeneration || !this.isCurrentViewer(viewer)) {
        return 0;
      }
      const normalized = this.normalizeSearchResults(raw, viewer.slideCount);
      const count = normalized.matches.length;
      this.pptxSearchMatches = normalized.matches;
      this.pptxSearchMatchCountExact = normalized.matchCountExact;
      this.pptxSearchActiveIndex = count > 0 ? 0 : -1;
      this.emitPptxSearchChange();
      if (this.pptxSearchActiveIndex >= 0) {
        await this.focusPptxSearchMatch(this.pptxSearchActiveIndex, generation, viewer, request);
      }
      return generation === this.pptxSearchGeneration && this.isCurrentViewer(viewer) ? count : 0;
    } catch (cause) {
      if (generation !== this.pptxSearchGeneration || !this.isCurrentViewer(viewer)) return 0;
      this.pptxSearchMatches = [];
      this.pptxSearchMatchCountExact = false;
      this.pptxSearchActiveIndex = -1;
      this.reportPeerDiagnostic('pptx-search-error', cause);
      this.emitPptxSearchChange();
      return 0;
    }
  }

  /** Advances to the next search match, wrapping to the first after the last. Resolves `false` when no matches are available or the presentation changes mid-navigation. */
  async searchNext(): Promise<boolean> {
    const viewer = this.isConnected ? this.currentViewer() : undefined;
    if (!viewer || this.pptxSearchMatches.length === 0) return false;
    const request = this.navigation.begin();
    const generation = ++this.pptxSearchGeneration;
    this.pptxSearchActiveIndex = (this.pptxSearchActiveIndex + 1) % this.pptxSearchMatches.length;
    this.emitPptxSearchChange();
    await this.focusPptxSearchMatch(this.pptxSearchActiveIndex, generation, viewer, request);
    return generation === this.pptxSearchGeneration && this.isCurrentViewer(viewer);
  }

  /** Moves to the previous search match, wrapping to the last before the first. Resolves `false` when no matches are available or the presentation changes mid-navigation. */
  async searchPrevious(): Promise<boolean> {
    const viewer = this.isConnected ? this.currentViewer() : undefined;
    if (!viewer || this.pptxSearchMatches.length === 0) return false;
    const request = this.navigation.begin();
    const generation = ++this.pptxSearchGeneration;
    this.pptxSearchActiveIndex = (
      this.pptxSearchActiveIndex - 1 + this.pptxSearchMatches.length
    ) % this.pptxSearchMatches.length;
    this.emitPptxSearchChange();
    await this.focusPptxSearchMatch(this.pptxSearchActiveIndex, generation, viewer, request);
    return generation === this.pptxSearchGeneration && this.isCurrentViewer(viewer);
  }

  /** Clears the active search query, matches, and slide highlights, then emits a reset `lr-search-change`. */
  clearSearch(): void {
    this.pptxSearchGeneration++;
    this.endSearchMove();
    this.pptxSearchQuery = '';
    this.pptxSearchMatches = [];
    this.pptxSearchMatchCountExact = true;
    this.pptxSearchActiveIndex = -1;
    this.disposeSearchHighlight();
    this.clearPeerSearchHighlights(this.viewer);
    this.emitPptxSearchChange();
  }

  /** Calls off the slide of the latest search if its move still runs. Only once: the way back is no search. */
  private endSearchMove(): void {
    const request = this.searchNavigation;
    this.searchNavigation = undefined;
    this.slides.stay(request);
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
  @query('[part="notes"]') private notesEl?: HTMLElement;
  @query('[part="base"]') private baseEl?: HTMLElement;
  @state() private notesStatus: PptxNotesStatus = 'idle';
  /** Notes per renderer slide index once read; `null` entries could not be read. */
  private slideNotes: readonly (string | null)[] = [];
  /** The opened archive, kept only until its notes are read. */
  private notesSource?: ArrayBuffer;
  private notesTask?: Promise<void>;
  private notesAbort?: AbortController;
  /** Whether this host is the fullscreen element. */
  @state() private presenting = false;
  /** Focus outside the viewer when presenting began, returned to when it ends. */
  private presenterReturnFocus?: Element | null;
  /** After presenting ends with nowhere to return focus, `base` stays focusable until focus leaves. */
  @state() private retainBaseFocus = false;
  /** The document observed while presenting, so a nested fullscreen change is noticed too. */
  private presenterDocument?: Document;

  /** @internal Test seam for replacing the optional renderer. */
  loadRenderer: () => Promise<PptxRendererModule | null> = getPptxRenderer;
  private viewer?: PptxViewerAdapter;
  private viewerUnsubscribe?: () => void;
  private generation = 0;
  /** The fit mode and zoom percentage the mounted renderer was last given. */
  private appliedView?: { fit: PptxFitMode; zoomPercent: number };
  private readonly sourceHost = new ViewerSourceHostController<Blob | ArrayBuffer | string>(this, {
    localize: this.localize.bind(this),
    initialSource: '',
    currentSource: () => this.documentSource,
    load: (response, token) => this.openPresentation(response, token),
    onError: ({ failure, message }, token) => {
      this.reportLoadError(failure, message, token);
    },
    onDetached: () => this.releaseDetachedPresentation(),
    maxBytes: () => resolveMaxResourceBytes(this.maxBytes),
    // A pending renderer open owns the mounted container, so a same-task move keeps it too.
    retainAcrossMove: () => this.phase !== 'loading',
  });
  private pptxSearchQuery = '';
  private lastSearchLocale = '';
  private pptxSearchMatches: PptxTextSearchResult[] = [];
  private pendingSearchResetEvent = false;
  private pptxSearchMatchCountExact = true;
  private pptxSearchActiveIndex = -1;
  private pptxSearchGeneration = 0;
  /** The request of the last search or step that asked for a slide. */
  private searchNavigation?: NavigationRequest;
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

  protected textContentRoot(): Element | null {
    // Only renderer output is document text; the header, notice, spinner and error are chrome.
    return this.phase === 'mounted' && !this.opening ? this.renderRoot.querySelector('[part="container"]') : null;
  }

  protected override computeSelectionAnchor(range: Range): LyraAnchor | null {
    const root = this.textContentRoot();
    return root && this.textRuntime ? this.textRuntime.computeSelectionAnchor(root, range) : null;
  }

  /** Deck-wide `text-quote`, one-based `page`, and `fragment` ids in the mounted output. */
  override readonly anchorKinds: readonly LyraAnchorKind[] = ['text-quote', 'fragment', 'page'];

  protected override async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    // A `src`/`data` assigned in this task has retired the mounted deck before its teardown runs.
    const viewer = this.isConnected ? this.currentViewer() : undefined;
    if (!viewer) return false;
    const request = this.anchors.request ?? this.anchors.begin();
    if (anchor.kind === 'page') {
      const index = anchor.page - 1;
      if (!Number.isInteger(anchor.page) || index < 0 || index >= this.slideCount) return false;
      return await this.navigateToSlide(index, request) && this.isCurrentViewer(viewer) && this.currentSlideIndex === index;
    }
    if (anchor.kind === 'text-quote') {
      // Only nearby slides are mounted: show the cited slide before resolving the quote.
      const slideIndex = this.slideForTextQuote(viewer, anchor);
      if (slideIndex >= 0 && slideIndex !== this.currentSlideIndex) {
        if (!await this.navigateToSlide(slideIndex, request) || !this.isCurrentViewer(viewer) || this.currentSlideIndex !== slideIndex) return false;
        await this.updateComplete;
        if (!request.current) return false; // also after a newer jump or a cleared anchor
      }
    }
    return await this.applyMountedAnchor(anchor, viewer, request) && this.isCurrentViewer(viewer);
  }

  /** Resolves `fragment` and `text-quote` anchors against the mounted slide output. */
  private async applyMountedAnchor(
    anchor: LyraAnchor,
    viewer: PptxViewerAdapter,
    request: NavigationRequest,
  ): Promise<boolean> {
    if (!this.textContentRoot()) return false;
    const anchorGeneration = this.anchorGeneration;
    const runtime = await this.ensureTextRuntime(true);
    const liveRoot = this.textContentRoot();
    // A newer slide, jump or deck may have taken over while the text code was loading.
    if (
      !runtime || !liveRoot || !this.isCurrentViewer(viewer)
      || !request.current || anchorGeneration !== this.anchorGeneration
    ) return false;
    runtime.syncRoot(liveRoot);
    if (!runtime.applyMountedAnchor(liveRoot, anchor)) return false;
    this.scrollInput = false;
    return this.slides.hold(viewer, request);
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
      const viewer = this.currentViewer();
      if (!viewer) return; // the renderer of a replaced document
      // Repeating the shown slide moves nothing and keeps what belongs to it, such as a search highlight.
      if (
        this.slides.isReaderScroll(viewer, event.index, this.scrollInput)
        && event.index !== this.currentSlideIndex
      ) {
        this.slides.hold(viewer, this.navigation.begin(), event.index);
      }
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
    this.keepSlidePagerFocus(focusedPart);
    this.sourceHost.announceLoad({ kind: this.phase, message: this.errorMessage }, 'loading');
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
      && this.currentViewer()
      && changed.get('page') !== undefined
      && changed.get('page') !== this.page
      && this.page - 1 === this.currentSlideIndex
    ) this.emit('lr-page-change', { page: this.page, pageCount: this.slideCount });
    const assigned = this.assignedPage;
    if (assigned) {
      this.assignedPage = undefined;
      this.scheduleAfterUpdate(() => {
        // A search or slide requested since the assignment is newer.
        if (assigned.request.current) void this.navigateToSlide(assigned.index, assigned.request);
      }, 'page-navigation');
    }
    const retryNotes = changed.has('currentSlideIndex') && this.notesStatus === 'unavailable' && !this.notesTask && this.notesSource;
    if ((changed.has('withNotes') || retryNotes) && this.withNotes && this.phase === 'mounted' && !this.opening) {
      this.scheduleAfterUpdate(() => { void this.loadNotes(); }, 'notes');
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
    if (this.isConnected) {
      const root = this.textContentRoot();
      if (root !== this.selectionRoot || root?.ownerDocument !== this.selectionRootDocument) {
        this.unbindTextSelection();
        this.selectionRoot = root;
        this.selectionRootDocument = root?.ownerDocument;
        if (root) this.bindTextSelection(root);
      }
      if (this.textRuntime) {
        this.textRuntime.syncRoot(root);
      } else if (root && this.highlights.some((highlight) => highlight.anchor.kind === 'text-quote')) {
        void this.ensureTextRuntime().then((runtime) => {
          if (runtime && this.isConnected) runtime.syncRoot(this.textContentRoot());
        });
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
    // A page the application assigns is newer than a pending jump; an anchor assigned with it stays.
    this.takeInAssignments();
    super.willUpdate(changed);
    this.anchors.settle();
    this.focusedPagerPart = captureFocusedButtonPart(this);
    if (changed.has('zoom')) this.zoom = finiteRange(this.zoom, 1, MIN_PPTX_ZOOM, MAX_PPTX_ZOOM);
    if (changed.has('data') || (this.data == null && changed.has('src'))) {
      this.pendingSearchResetEvent ||= this.hasPptxSearchState();
      this.resetPptxSearchState();
    }
    if (changed.has('page') || changed.has('slideCount')) {
      this.setOwnPage(this.clampedPage());
    }
  }

  private readonly scrollSyncFrame = new OwnedFrame(this);
  // The outer region carries the viewer name; the scroll body gets its own name.
  private readonly scrollRegions = trackScrollRegions(this, () => [
    this.containerEl ? { el: this.containerEl, name: this.localize('scrollerLabel') } : null,
    // The notes region is already named by its visible label; it only needs a stop while it scrolls.
    this.notesEl ? { el: this.notesEl, role: false } : null,
  ]);

  private scheduleScrollRegionsSync(): void {
    this.scrollSyncFrame.schedule(() => {
      if (this.isConnected) this.scrollRegions.sync();
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const moved = this.sourceHost.connect();
    this.addEventListener('fullscreenchange', this.onFullscreenChange);
    // A move ends fullscreen without notifying this element.
    this.syncPresenting();
    if (this.hasUpdated) this.requestUpdate();
    // After a genuine disconnect updated()'s `src` gate won't fire again, so re-arm the mount.
    if (this.hasUpdated && this.documentSource && (!moved || this.phase === 'loading')) this.scheduleAfterUpdate(() => { void this.mount(); });
  }

  override disconnectedCallback(): void {
    this.scrollSyncFrame.cancel();
    this.sourceHost.disconnect();
    this.removeEventListener('fullscreenchange', this.onFullscreenChange);
    // Removal ends fullscreen; the platform then notifies the document, not this element.
    this.syncPresenting();
    this.retainBaseFocus = false;
    this.textRuntime?.release();
    this.selectionRoot = null;
    this.selectionRootDocument = undefined;
    super.disconnectedCallback();
    this.sourceHost.scheduleDetach();
  }

  private releaseDetachedPresentation(): void {
    this.teardown();
    this.observePresenterDocument(false);
    this.presenterReturnFocus = undefined;
    this.sourceHost.loadedSource = '';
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
    this.setOwnPage(1);
    this.pageViewerState.reset();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.sourceHost.adopted(); // a move into another document reloads there
  }

  /** The mounted renderer, only while it still belongs to the current source. A `src` or `data`
   *  assigned in the same task has not started mounting yet, so the previous presentation must not answer. */
  private currentViewer(): PptxViewerAdapter | undefined {
    return this.sourceHost.isSourceCurrent() ? this.viewer : undefined;
  }

  /** Whether `viewer` still answers for this connected host's current source. */
  private isCurrentViewer(viewer: PptxViewerAdapter): boolean {
    return this.isConnected && this.currentViewer() === viewer;
  }

  /** The renderer view for the current `fit`/`zoom`. `zoom` is clamped here too: a write made
   *  since the last update (from an `lr-load` listener, say) has not passed `willUpdate()` yet. */
  private resolvedView(): { fit: PptxFitMode; zoomPercent: number } {
    return {
      fit: rendererFitMode(this.fit),
      zoomPercent: Math.round(finiteRange(this.zoom, 1, MIN_PPTX_ZOOM, MAX_PPTX_ZOOM) * 100),
    };
  }

  /** The renderer a view is being applied to. Another renderer never waits for it. */
  private viewApplyingTo?: PptxViewerAdapter;
  private viewRequested = false;

  /** Brings the mounted renderer to the current `fit`/`zoom`. A missing renderer capability leaves
   *  the presentation as it is; a rejection is a recoverable diagnostic, and the rejected value is
   *  retried by the next view change. Calls are serialized: one arriving while another awaits the
   *  renderer is folded into a follow-up pass against the then-current view. */
  private async applyView(): Promise<void> {
    const viewer = this.currentViewer();
    if (!viewer) return;
    if (this.viewApplyingTo === viewer) {
      this.viewRequested = true;
      return;
    }
    this.viewApplyingTo = viewer;
    try {
      do {
        this.viewRequested = false;
        await this.applyViewOnce(viewer);
      } while (this.viewApplyingTo === viewer && this.viewRequested && this.isCurrentViewer(viewer));
    } finally {
      if (this.viewApplyingTo === viewer) this.viewApplyingTo = undefined;
    }
  }

  private async applyViewOnce(viewer: PptxViewerAdapter): Promise<void> {
    const applied = this.appliedView!;
    const { fit, zoomPercent } = this.resolvedView();
    try {
      if (fit !== applied.fit) {
        await viewer.setFitMode?.(fit);
        if (!this.isCurrentViewer(viewer)) return;
        applied.fit = fit;
      }
      if (zoomPercent !== applied.zoomPercent) {
        await viewer.setZoom?.(zoomPercent);
        if (!this.isCurrentViewer(viewer)) return;
        applied.zoomPercent = zoomPercent;
      }
    } catch (cause) {
      if (this.isCurrentViewer(viewer)) this.reportPeerDiagnostic('pptx-slide-render-error', cause, { page: this.currentSlideIndex + 1 });
      return;
    }
    // The re-rendered slides can change overflow without any host update; coalesce the layout read.
    if (this.isCurrentViewer(viewer)) this.scheduleScrollRegionsSync();
  }

  /** Navigates to a zero-based slide index. A current renderer rejection is contained, enters the
   * localized error state, and emits `lr-render-error`; invalid or stale navigation, including one
   * issued before a newly assigned `src` has mounted, is a no-op. */
  async goToSlide(index: number): Promise<void> {
    const viewer = this.currentViewer();
    if (!viewer || !Number.isSafeInteger(index) || index < 0 || index >= viewer.slideCount) return;
    await this.navigateToSlide(index, this.navigation.begin());
  }

  override scrollToAnchor(target: LyraAnchor | string): Promise<boolean> {
    this.anchors.jump(this.anchorAssignment === undefined);
    return super.scrollToAnchor(target);
  }

  protected override replaceAnchor(): void {
    this.anchors.end();
    super.replaceAnchor();
  }

  private readonly anchors = new AnchorIntent<LyraAnchor | string>(
    () => this.navigation, () => this.anchor, () => this.replaceAnchor(),
  );

  /** Ranks what the application assigned since the last look; an anchor comes after a page. */
  private takeInAssignments(): void {
    // A page that was taken in just now does not replace the anchor assigned with it.
    if (this.anchors.takeIn(() => this.noteAssignedPage())) this.anchorAssignment = 'waiting';
  }

  /** The last `page` this viewer set itself or has taken in from the application. */
  private notedPage = 1;
  /** An application `page` whose navigation starts after the coming update. */
  private assignedPage?: { readonly request: NavigationRequest; readonly index: number };

  /** Takes in a `page` the application assigned: it retires jumps and searches that started earlier. */
  private noteAssignedPage(): void {
    const page = this.clampedPage();
    if (page === this.notedPage) return;
    this.notedPage = page;
    const viewer = this.currentViewer();
    if (!viewer) return;
    const index = page - 1;
    const request = this.navigation.begin();
    // The slide a request is still moving to is asked for again: this newer request must outlive that one.
    const shown = !this.assignedPage && this.slides.pendingIndex(viewer) === undefined && index === this.currentSlideIndex;
    if (shown) this.slides.hold(viewer, request);
    else if (request.claim()) this.assignedPage = { request, index };
  }

  private clampedPage(): number {
    return finiteInteger(this.page, 1, 1, Math.max(1, this.slideCount));
  }

  private setOwnPage(page: number): void {
    this.page = this.notedPage = page;
  }

  /** Orders the page property, methods, controls, jumps, searches and the reader's scrolling. */
  private readonly navigation = new NavigationIntent<PptxViewerAdapter>(
    () => this.currentViewer(), () => this.takeInAssignments(),
  );
  private readonly slides = new PptxSlideDriver(
    (viewer) => this.isCurrentViewer(viewer), () => this.slideScrollOptions(),
  );
  /** Whether the reader has used a scroll input since this viewer last asked for a slide. */
  private scrollInput = false;

  constructor() {
    super();
    onScrollInput(this, () => { this.scrollInput = true; });
  }

  /** `goToSlide()` for a jump or a page assignment. Resolves whether it is still the newest request. */
  private async navigateToSlide(index: number, request: NavigationRequest): Promise<boolean> {
    const viewer = this.currentViewer();
    if (!viewer || !Number.isSafeInteger(index) || index < 0 || index >= viewer.slideCount) return false;
    this.scrollInput = false;
    const newest = await this.slides.drive(viewer, request, index, this.failSlide);
    this.commitRendererSlide(viewer);
    return newest;
  }

  /** The renderer could not show the newest requested slide. An `AbortError` is no exception: a
   *  superseded request is recognised by its rank alone and never gets here. */
  private readonly failSlide = (error: unknown): void => {
    this.teardown();
    this.phase = 'error';
    this.slideCount = 0;
    this.currentSlideIndex = 0;
    this.setOwnPage(1);
    this.errorMessage = this.renderErrorMessage;
    this.publishPageViewerSnapshot('error', 0);
    this.emit('lr-render-error', { error });
  };

  /** A peer that navigates without a slidechange still moves the viewer's own slide state. */
  private commitRendererSlide(viewer: PptxViewerAdapter): void {
    if (this.isCurrentViewer(viewer) && viewer.currentSlideIndex !== this.currentSlideIndex) {
      this.commitSlide(viewer.currentSlideIndex);
    }
  }

  /** How a list layout scrolls to a slide: animated, or instantly under reduced motion. */
  private slideScrollOptions(): ScrollIntoViewOptions {
    return { behavior: motionScrollBehavior(this), block: 'center' };
  }

  /**
   * Resolves the plain-text speaker notes of a zero-based slide, defaulting to the current one:
   * `''` when the slide has no notes, and `null` for an invalid index, before a presentation has
   * mounted, or when the notes cannot be read within the archive limits. The first call reads every
   * slide's notes; later calls answer from that read. The text is untrusted presentation content.
   */
  async getSlideNotes(index: number = this.currentSlideIndex): Promise<string | null> {
    const viewer = this.currentViewer();
    if (!viewer || !Number.isSafeInteger(index) || index < 0 || index >= viewer.slideCount) return null;
    await this.loadNotes();
    if (viewer !== this.currentViewer() || this.notesStatus !== 'ready') return null;
    return this.slideNotes[index] ?? null;
  }

  /** Reads every slide's notes once per opened presentation; a failure is the unavailable state. */
  private loadNotes(): Promise<void> {
    if (this.notesTask) return this.notesTask;
    const viewer = this.currentViewer();
    const source = this.notesSource;
    if (!viewer) return Promise.resolve();
    if (!source) {
      if (this.notesStatus === 'idle') this.notesStatus = 'unavailable';
      return Promise.resolve();
    }
    const abort = new AbortController();
    this.notesAbort = abort;
    this.notesStatus = 'loading';
    const task = (async () => {
      let notes: (string | null)[] | null = null;
      const reader = await this.loadNotesReader().catch(() => null);
      if (!reader) {
        if (abort.signal.aborted || viewer !== this.currentViewer()) return;
        // The notes were never read: the next request tries again.
        this.notesTask = undefined;
        this.notesStatus = 'unavailable';
        announceAfterMount(this, this.sourceHost.announcements, () => this.localize('pptxViewerNotesUnavailable'),
          () => this.notesStatus === 'unavailable');
        return;
      }
      try {
        const { alignPptxSpeakerNotes, readPptxSpeakerNotes } = reader;
        if (abort.signal.aborted || viewer !== this.currentViewer()) return;
        notes = alignPptxSpeakerNotes(
          await readPptxSpeakerNotes(source, { signal: abort.signal, ownerDocument: this.ownerDocument }),
          viewer.slidePaths?.() ?? null,
          viewer.slideCount,
        );
      } catch {
        notes = null;
      }
      // A source assigned meanwhile retires these notes even before its mount tears the viewer down.
      if (abort.signal.aborted || viewer !== this.currentViewer()) return;
      this.notesSource = undefined;
      this.slideNotes = notes ?? [];
      this.notesStatus = notes ? 'ready' : 'unavailable';
    })();
    this.notesTask = task;
    return task;
  }

  private resetNotes(): void {
    this.notesAbort?.abort();
    this.notesAbort = undefined;
    this.notesTask = undefined;
    this.notesSource = undefined;
    this.slideNotes = [];
    this.notesStatus = 'idle';
  }

  /** Whether the Fullscreen API is available to present this viewer: the element is connected,
   *  the platform supports element fullscreen, and the document allows it. */
  canRequestFullscreen(): boolean {
    return this.isConnected && canFullscreenInRealm(this.ownerDocument);
  }

  /**
   * Presents the viewer fullscreen. Rejects with a `NotSupportedError` `DOMException` when the
   * Fullscreen API is unavailable or disallowed (see `canRequestFullscreen()`); otherwise behaves
   * as the platform request, which needs a user gesture.
   */
  override requestFullscreen(options?: FullscreenOptions): Promise<void> {
    if (!this.canRequestFullscreen()) return rejectNotSupported(this, FULLSCREEN_UNAVAILABLE);
    return super.requestFullscreen(options);
  }

  /** Leaves fullscreen when this viewer is the fullscreen element; otherwise resolves unchanged. */
  exitFullscreen(): Promise<void> {
    if (!this.isFullscreenElement()) return Promise.resolve();
    if (!canExitFullscreen(this.ownerDocument)) return rejectNotSupported(this, FULLSCREEN_UNAVAILABLE);
    return this.ownerDocument.exitFullscreen();
  }

  private isFullscreenElement(): boolean {
    if (!this.isConnected) return false;
    try {
      // The outer root also reports this host when a shadow descendant is fullscreen.
      return (this.getRootNode() as Document | ShadowRoot).fullscreenElement === this &&
        !this.shadowRoot?.fullscreenElement;
    } catch {
      return false;
    }
  }

  private readonly onFullscreenChange = (): void => {
    this.syncPresenting();
  };

  /** While presenting, document-level changes (another element taking or leaving fullscreen)
   *  are observed too; the listener lives exactly as long as the presenting state. */
  private observePresenterDocument(observe: boolean): void {
    this.presenterDocument?.removeEventListener('fullscreenchange', this.onFullscreenChange);
    this.presenterDocument = observe ? this.ownerDocument : undefined;
    this.presenterDocument?.addEventListener('fullscreenchange', this.onFullscreenChange);
  }

  private syncPresenting(): void {
    const next = this.isFullscreenElement();
    if (next === this.presenting) return;
    this.presenting = next;
    this.observePresenterDocument(next);
    if (next) this.retainBaseFocus = false;
    const returnFocus = this.presenterReturnFocus;
    this.presenterReturnFocus = undefined;
    const origin = next && !shadowFocusTarget(this) ? activeFocusFromHost(this) : undefined;
    if (origin !== undefined) this.presenterReturnFocus = origin;
    this.emit('lr-fullscreen-change', { fullscreen: next });
    if (origin !== undefined) {
      // Keys reach the presenter handler only from focus inside the viewer. Focus a listener or
      // the user moved meanwhile is theirs.
      void this.updateComplete.then(() => {
        if (this.presenting && !shadowFocusTarget(this) && activeFocusFromHost(this) === origin) {
          this.baseEl?.focus({ preventScroll: true });
        }
      });
    } else if (!next && this.isConnected && this.baseEl && shadowFocusTarget(this) === this.baseEl) {
      if (returnFocus?.isConnected) (returnFocus as HTMLElement).focus?.({ preventScroll: true });
      // With nowhere else to go, focus stays on the viewer instead of falling to the body.
      if (shadowFocusTarget(this) === this.baseEl) this.retainBaseFocus = true;
    }
  }

  /** Keeps focus on the paired slide button, or on the viewer region when neither can take it (a
   *  deck replaced by a one-slide deck, or a pager removed by a load). The region stays a
   *  programmatic stop only while it holds that focus. */
  private keepSlidePagerFocus(focusedPart: string | null): void {
    const base = focusedPart === null ? undefined : this.baseEl;
    const prepared = base !== undefined && !base.hasAttribute('tabindex');
    if (prepared) base.tabIndex = -1;
    keepPagerFocus(this, focusedPart, undefined, base ?? null);
    if (!prepared) return;
    if (shadowFocusTarget(this) !== base) {
      base.removeAttribute('tabindex');
      return;
    }
    base.addEventListener('focusout', () => {
      // A presenting or retaining viewer owns the stop through its own binding by then.
      if (!this.presenting && !this.retainBaseFocus) base.removeAttribute('tabindex');
    }, { once: true });
  }

  private readonly onBaseFocusOut = (event: FocusEvent): void => {
    if (this.retainBaseFocus && !this.presenting && event.composedPath()[0] === this.baseEl) this.retainBaseFocus = false;
  };

  /** Presenter keys while fullscreen; editing and widget descendants keep their own keys. */
  private readonly onPresenterKeydown = (event: KeyboardEvent): void => {
    if (!this.presenting || shouldIgnoreNavigationKey(event)) return;
    if (keyEventOwnedByInnerControl(event, { container: this })) return;
    if (event.key === 'Escape') {
      event.preventDefault();
      void this.exitFullscreen().catch(() => undefined);
      return;
    }
    const current = this.currentSlideIndex;
    const step = this.effectiveDirection === 'rtl' ? -1 : 1;
    const targets: Readonly<Record<string, number>> = {
      PageDown: current + 1,
      PageUp: current - 1,
      ArrowRight: current + step,
      ArrowLeft: current - step,
      Home: 0,
      End: this.slideCount - 1,
    };
    if (!Object.hasOwn(targets, event.key) || !this.currentViewer() || this.slideCount === 0) return;
    event.preventDefault();
    const index = Math.min(Math.max(targets[event.key]!, 0), this.slideCount - 1);
    if (index !== current) void this.goToSlide(index);
  };

  /** Renders a one-based slide preview into `container`. The caller owns the returned handle.
   *  Resolves `false` for an invalid page or while a newly assigned `src` has not mounted. Only the
   *  latest call for a container commits or restores it; an earlier call settling later resolves
   *  `false` and disposes only its own preview. Concurrent renders are bounded so 100-slide rails
   *  materialize lazily and cancel superseded offscreen requests before touching the renderer. */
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
    const request = ++this.thumbnailRequestGeneration;
    this.thumbnailRequests.set(container, request);
    const superseded = (): boolean => this.thumbnailRequests.get(container) !== request;
    const isStale = (): boolean =>
      superseded() || generation !== this.generation || viewer !== this.viewer || !this.isConnected || !container.isConnected;
    while (this.activeThumbnailRenders >= MAX_CONCURRENT_PPTX_THUMBNAILS) {
      await new Promise<void>((resolve) => {
        this.thumbnailQueue.push(resolve);
      });
      if (isStale()) {
        this.wakeNextThumbnail();
        return false;
      }
    }
    this.activeThumbnailRenders++;
    // The unfinished preview of a superseded call is no content to go back to.
    for (const child of [...container.childNodes]) {
      if (this.unfinishedThumbnails.has(child)) child.remove();
    }
    const previousChildren = [...container.childNodes];
    const previousChildSet = previousChildren.length > 0 ? new Set<ChildNode>(previousChildren) : null;
    const restorePreviousChildren = (): void => {
      if (!superseded()) container.replaceChildren(...previousChildren);
    };
    let handle: ReturnType<PptxViewerAdapter['renderThumbnailToContainer']>;
    try {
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
      const preview = [...container.childNodes].filter((child) => !previousChildSet?.has(child));
      for (const child of preview) this.unfinishedThumbnails.add(child);
      const release = (): false => {
        try { handle!.dispose(); } catch { /* The retired preview must not block restoring the target. */ }
        restorePreviousChildren();
        return false;
      };
      try {
        const disableThumb = this.disableThumbnailLinksFn!;
        const disableLinks = (): void => {
          for (const child of container.children) {
            if (!previousChildSet?.has(child) && child.matches('[data-pptx-thumbnail]')) disableThumb(child as HTMLElement);
          }
        };
        disableLinks();
        await handle.ready;
        disableLinks();
      } catch {
        return release();
      }
      if (isStale()) {
        return release();
      }
      for (const child of previousChildren) {
        if (child.parentNode === container) child.remove();
      }
      for (const child of preview) this.unfinishedThumbnails.delete(child);
      return handle;
    } finally {
      this.activeThumbnailRenders--;
      this.wakeNextThumbnail();
    }
  }

  private thumbnailRequestGeneration = 0;
  private readonly thumbnailRequests = new WeakMap<HTMLElement, number>();
  private readonly unfinishedThumbnails = new WeakSet<ChildNode>();
  private activeThumbnailRenders = 0;
  private readonly thumbnailQueue: Array<() => void> = [];

  private wakeNextThumbnail(): void {
    if (this.activeThumbnailRenders < MAX_CONCURRENT_PPTX_THUMBNAILS) {
      const next = this.thumbnailQueue.shift();
      if (next) next();
    }
  }

  private flushThumbnailQueue(): void {
    while (this.thumbnailQueue.length > 0) {
      const resolve = this.thumbnailQueue.shift();
      if (resolve) resolve();
    }
  }

  private isValidSlideIndex(index: number): boolean {
    return Number.isSafeInteger(index) && index >= 0 && index < this.slideCount;
  }

  private commitSlide(index: number): void {
    if (!this.isValidSlideIndex(index)) return;
    this.takeInAssignments(); // a page assigned in this task is still requested below
    const viewer = this.viewer;
    const page = index + 1;
    const pageCount = this.slideCount;
    // Each event can make a listener choose another slide or replace the presentation.
    const shown = (): boolean => this.currentViewer() === viewer && this.currentSlideIndex === index;
    const changed = index !== this.currentSlideIndex;
    // A requested `page` already equals the target, so updated() sees no page change to announce.
    const requested = changed && this.page === page;
    this.currentSlideIndex = index;
    this.setOwnPage(page);
    this.publishPageViewerSnapshot('ready', pageCount);
    if (!changed || !shown()) return;
    if (requested && this.phase === 'mounted') this.emit('lr-page-change', { page, pageCount });
    if (!shown()) return;
    this.emit('lr-slide-change', { index, count: pageCount });
    if (!this.isConnected || !this.currentViewer() || this.page !== page || !shown()) return;
    // The visible "Slide X of Y" text is not live; speak each accepted transition like pdf-viewer's page.
    const numberFormat = getNumberFormat(this.effectiveLocale);
    this.sourceHost.announcements.announce(this.localize('pptxViewerSlideOf', undefined, {
      current: numberFormat.format(page),
      total: numberFormat.format(pageCount),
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
    this.scrollSyncFrame.cancel();
    this.sourceHost.cancel();
    this.generation++;
    this.flushThumbnailQueue();
    const unsubscribe = this.viewerUnsubscribe;
    const viewer = this.viewer;
    this.viewerUnsubscribe = undefined;
    this.viewer = undefined;
    this.slides.release();
    this.appliedView = undefined;
    this.viewApplyingTo = undefined;
    this.viewRequested = false;
    this.resetNotes();
    this.resetPptxSearchState();
    try { unsubscribe?.(); } catch { /* Continue releasing the retired renderer. */ }
    this.documentLinks?.resetPresentation();
    try { viewer?.destroy(); } catch { /* Replacement and disconnect must finish. */ }
    this.containerEl?.replaceChildren();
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
    request: NavigationRequest,
  ): Promise<void> {
    if (generation !== this.pptxSearchGeneration || !this.isCurrentViewer(viewer)) return;
    const match = this.pptxSearchMatches[index]!;
    const report = (cause: unknown): void => {
      if (generation === this.pptxSearchGeneration && this.isCurrentViewer(viewer)) {
        this.reportPeerDiagnostic('pptx-search-error', cause, { page: match.slideIndex + 1 });
      }
    };
    this.disposeSearchHighlight();
    try {
      viewer.clearSearchHighlights();
      // The listener of the search event may have chosen another slide, which is newer than this search.
      if (!request.current) return;
      this.scrollInput = false;
      this.endSearchMove();
      this.searchNavigation = request;
      const newest = await this.slides.drive(viewer, request, match.slideIndex, report);
      this.commitRendererSlide(viewer);
      // A listener of the slide change may have chosen another slide.
      if (!newest || !request.current || generation !== this.pptxSearchGeneration || !this.isCurrentViewer(viewer)) return;
      const highlight = await viewer.highlightSearchResult(match, { scrollIntoView: false });
      if (generation !== this.pptxSearchGeneration || !request.current) {
        highlight?.dispose();
        return;
      }
      this.searchHighlight = highlight ?? undefined;
    } catch (cause) {
      report(cause);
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
    this.setOwnPage(1);
    this.errorMessage = this.renderErrorMessage;
    this.publishPageViewerSnapshot('error', 0);
    this.emit('lr-render-error', { error: cause });
  }

  private async mount(): Promise<void> {
    const src = this.documentSource;
    this.sourceHost.loadedSource = src;
    this.opening = false;
    this.teardown();
    this.pageViewerState.advance();
    this.slideCount = 0;
    this.currentSlideIndex = 0;
    this.setOwnPage(1);
    if (!src) {
      this.phase = 'idle';
      this.publishPageViewerSnapshot('idle', 0);
      return;
    }
    this.phase = 'loading';
    if (this.data != null || resolveOwnerFetchTarget(this, src)) this.publishPageViewerSnapshot('loading', 0);
    if (this.isConnected && this.documentSource === src) await this.sourceHost.begin(this.src, this.data, src);
  }

  private isLoadStale(token: ViewerSourceToken): boolean {
    return this.sourceHost.isSuperseded(token);
  }

  private reportLoadError(error: unknown, message: () => string, token: ViewerSourceToken): void {
    this.phase = 'error';
    this.errorMessage = message;
    this.publishPageViewerSnapshot('error', 0);
    if (!this.isLoadStale(token)) this.emit('lr-render-error', { error });
  }

  private async openPresentation(response: Response, token: ViewerSourceToken): Promise<void> {
    if (this.isLoadStale(token)) return;
    // A binary presentation needs no peer, so the bytes are read before the renderer is requested
    // unless the source is announced as a package and not also as a binary presentation.
    let buffer: ArrayBuffer | undefined;
    if (
      this.data != null
      || hasFormatHint(response, this.src, this.name, PPT_EXTENSIONS, [PPT_MIME_TYPE])
      || !hasFormatHint(response, this.src, this.name, PPTX_EXTENSIONS, [PPTX_MIME_TYPE])
    ) {
      buffer = await this.sourceHost.readArrayBuffer(response);
      if (this.isLoadStale(token)) return;
      if (hasCfbfMagic(new Uint8Array(buffer))) return this.openBinaryPresentation(buffer, token);
    }
    const [module, { assertPptxArchiveWithinLimits, pptxMetafileEntries }, links] = await Promise.all([
      this.loadRenderer(),
      import('./pptx-resource-guard.js'),
      this.ensureViewerLinks(),
    ]);
    if (this.isLoadStale(token)) return;
    if (!module) {
      const message = () => this.localize('pptxViewerMissingLibrary');
      this.reportLoadError(new LyraUserFacingError(message()), message, token);
      return;
    }
    if (!buffer) {
      buffer = await this.sourceHost.readArrayBuffer(response);
      if (this.isLoadStale(token)) return;
      if (hasCfbfMagic(new Uint8Array(buffer))) return this.openBinaryPresentation(buffer, token);
    }
    const source = buffer;
    await assertPptxArchiveWithinLimits(source, { signal: token.signal });
    if (this.isLoadStale(token)) return;
    const metafiles = pptxMetafileEntries(source);
    let shown = source;
    if (metafiles) {
      const { drawPptxMetafiles } = await import('./pptx-metafiles.js');
      shown = await drawPptxMetafiles(
        source, metafiles, this.ownerDocument, module.RECOMMENDED_ZIP_LIMITS, () => this.isLoadStale(token), token.signal,
      );
      if (this.isLoadStale(token)) return;
    }
    await this.mountPresentation(source, token, async (container, view) => {
      const openedViewer = await module.PptxViewer.open(shown, container, {
        externalMedia: 'block',
        lazyMedia: true,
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
      if (this.isLoadStale(token)) { destroyOpened(); return null; }
      const viewer = adaptPptxViewer(openedViewer);
      if (!viewer) {
        destroyOpened();
        throw new TypeError('The PPTX renderer did not expose the required viewer capabilities.');
      }
      links.documentLinks.guardPresentation(openedViewer, index => { void this.goToSlide(index); });
      return viewer;
    });
  }

  /** Opens a PowerPoint 97 to 2003 file with the built-in reader, loaded for this format only. */
  private async openBinaryPresentation(buffer: ArrayBuffer, token: ViewerSourceToken): Promise<void> {
    const [{ parsePpt }, { mountPptDeck }] = await Promise.all([
      import('./ppt-parser.js'),
      import('./ppt-presentation.js'),
      this.ensureViewerLinks(),
    ]);
    if (this.isLoadStale(token)) return;
    const deck = parsePpt(buffer);
    if (deck.storedPictures.length > 0) {
      const { drawStoredPictures } = await import('../../../internal/metafile/office-pictures.js');
      await drawStoredPictures(deck.storedPictures, this.ownerDocument, () => this.isLoadStale(token));
      if (this.isLoadStale(token)) return;
    }
    await this.mountPresentation(undefined, token, (container, view) => mountPptDeck(deck, container, view));
  }

  /** Opens a presentation into the container; `open` resolves `null` when its load went stale. */
  private async mountPresentation(
    buffer: ArrayBuffer | undefined,
    token: ViewerSourceToken,
    open: (
      container: HTMLElement,
      view: { fit: PptxFitMode; zoomPercent: number },
    ) => PptxViewerAdapter | Promise<PptxViewerAdapter | null>,
  ): Promise<void> {
    // The renderer needs a laid-out container, so mount it now but stay busy until open settles.
    const textRuntimeReady = this.ensureTextRuntime();
    this.phase = 'mounted';
    this.opening = true;
    await this.updateComplete;
    if (this.isLoadStale(token)) return;
    if (!this.containerEl) { this.opening = false; return; }
    // The renderer's own defaults (width fit, 100%) are left implicit.
    const view = this.resolvedView();
    try {
      const [viewer] = await Promise.all([open(this.containerEl, view), textRuntimeReady]);
      if (!viewer) return;
      if (this.isLoadStale(token)) { viewer.destroy(); return; }
      this.viewer = viewer;
      this.notesSource = buffer;
      this.appliedView = view;
      this.viewerUnsubscribe = viewer.subscribe(this.onViewerEvent);
      this.slideCount = viewer.slideCount;
      if (this.isValidSlideIndex(viewer.currentSlideIndex)) {
        this.currentSlideIndex = viewer.currentSlideIndex;
        this.setOwnPage(viewer.currentSlideIndex + 1);
      }
      this.opening = false;
      // Renderer-mounted slides can overflow without any host update; coalesce the layout read.
      this.scheduleScrollRegionsSync();
      this.publishPageViewerSnapshot('ready', viewer.slideCount);
      if (!this.isLoadStale(token)) this.emit('lr-load', { slideCount: viewer.slideCount });
      // A view change made while the renderer was opening applies now.
      if (!this.isLoadStale(token)) void this.applyView();
      if (!this.isLoadStale(token) && this.withNotes) void this.loadNotes();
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
      <div part="container" ${this.documentLinks!.surface('slides', this.localize('pptxViewerShapeLink'))}></div>
      ${this.renderNotes()}
    `;
  }

  private renderNotes(): TemplateResult | typeof nothing {
    if (!this.withNotes || this.opening) return nothing;
    const status = this.notesStatus;
    const text = status === 'ready' ? this.slideNotes[this.currentSlideIndex] ?? null : undefined;
    let body: TemplateResult | typeof nothing = nothing;
    if (status === 'unavailable' || text === null) {
      body = html`<p part="notes-unavailable">${this.localize('pptxViewerNotesUnavailable')}</p>`;
    } else if (text === '') {
      body = html`<p part="notes-empty">${this.localize('pptxViewerNoNotes')}</p>`;
    } else if (text !== undefined) {
      body = html`<p part="notes-text">${text}</p>`;
    }
    return html`<div
      part="notes"
      role="region"
      aria-labelledby="notes-label"
      aria-busy=${status === 'ready' || status === 'unavailable' ? 'false' : 'true'}
    ><div part="notes-label" id="notes-label">${this.localize('pptxViewerNotesLabel')}</div>${body}</div>`;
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
        tabindex=${this.presenting || this.retainBaseFocus ? '-1' : nothing}
        @keydown=${this.onPresenterKeydown}
        @focusout=${this.onBaseFocusOut}
        style=${styleMap(maxHeight ? { '--lr-pptx-viewer-max-height': maxHeight } : {})}
      >
        <div part="header" ?hidden=${!this.name}><span part="name">${this.name}</span></div>
        <p part="notice" role="note">${this.localize('pptxViewerFidelityNotice')}</p>
        ${this.lazyParts.render()}${this.renderBody()}${this.renderAnchorLiveRegion()}
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap { 'lr-pptx-viewer': LyraPptxViewer; }
}
