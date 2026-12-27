import {
  html,
  nothing,
  type PropertyValues,
  type TemplateResult,
} from 'lit';
import { property, state } from 'lit/decorators.js';
import { keyed } from 'lit/directives/keyed.js';
import { ref } from 'lit/directives/ref.js';
import { DebounceController } from '../../../internal/debounce-controller.js';
import { OwnerAnimationFrameWaiter } from '../../../internal/owner-animation-frame.js';
import { tag } from '../../../internal/prefix.js';
import { LyraElement } from '../../../internal/lyra-element.js';
import { finiteCount, finiteInteger, finiteRange } from '../../../internal/numbers.js';
import { resolveCssLength } from '../../../internal/css-length.js';
import { lengthOrNumberConverter, blankNumberConverter, declaredDefaultConverter } from '../../../internal/converters.js';
import { getNumberFormat } from '../../../internal/intl-cache.js';
import type { LyraHighlight, LyraHighlightTone } from '../../../internal/document-anchors.js';
import type {
  LyraVirtualList,
  LyraVirtualListIndexedSource,
} from '../../layout/virtual-list/virtual-list.class.js';
import { styles } from './page-rail.styles.js';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import { isInertInComposedTree } from '../../../internal/list-navigation.js';
import { shouldIgnoreNavigationKey } from '../../../internal/key-guards.js';
import { activeFocusFromHost, shadowFocusTarget } from '../../../internal/active-element.js';
import { composedContains } from '../../../internal/composed-tree.js';
import { viewerSemanticLabel, viewerSemanticRole } from '../viewer-semantic-owner.js';
import { snapshotLyraHighlights } from '../../../internal/highlight-collection.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';

/** A highlight's own positive-integer `anchor.page`, read without running caller accessors. */
function highlightPage(anchor: unknown): number | undefined {
  if (anchor === null || typeof anchor !== 'object') return undefined;
  // The descriptor read contains a hostile proxy's trap; an accessor-backed page reads as missing.
  const page = readOwnDataValue(anchor, 'page');
  return typeof page === 'number' && Number.isSafeInteger(page) && page >= 1 ? page : undefined;
}
import { createPageNumberSource, type LyraPageViewerStatus, type LyraPageViewerSnapshot } from '../../../internal/page-viewer-snapshot.js';
import { styleMap } from '../../../internal/style-map.js';
import { parentNodeOf } from '../../../internal/safe-dom-read.js';
import { VIEWER_PAGE_COUNT_LIMIT } from '../viewer-search-limits.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: START
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { LYRA_DEFAULT_pageRailLabel, LYRA_DEFAULT_pageRailPage, LYRA_DEFAULT_pageRailPageHighlighted } from '../../../internal/default-strings/viewers.generated.js';
// GENERATED DEFAULT-STRING SLICE IMPORT: END

export { PageViewerSnapshotController } from '../../../internal/page-viewer-snapshot.js';

const DIGIT_BUFFER_MS = 500;
const DEFAULT_ALLOCATION_WIDTH = 320;
const DEFAULT_THUMB_WIDTH = 96;
/** Overlays the loading skeleton on the not-yet-painted preview target instead of beside it. */
const SKELETON_OVERLAY = Object.freeze({ position: 'absolute', inset: '0' });

export type { LyraPageViewerStatus, LyraPageViewerSnapshot } from '../../../internal/page-viewer-snapshot.js';

/** Detail for `lr-page-viewer-state-change`. */
export interface LyraPageViewerStateChangeDetail {
  readonly snapshot: LyraPageViewerSnapshot;
}

/** An externally rendered DOM thumbnail owned by the caller until `dispose()` is invoked. */
export interface PageThumbnailRenderHandle {
  dispose(): void;
}

/** What `<lr-page-rail>` needs from a wired viewer. New page-addressed viewers expose the atomic
 * `pageViewerSnapshot`/`lr-page-viewer-state-change` protocol. The optional snapshot preserves
 * compatibility with older structural sources that emit `lr-load`/`lr-page-change`. A source
 * provides at least one thumbnail method: the canvas method preserves the original PDF contract,
 * while `renderPageThumbnailToContainer()` supports renderer-owned DOM/SVG previews such as PPTX.
 * The rail owns and disposes every handle returned by the container method. */
export interface PageThumbnailSource extends EventTarget {
  page: number;
  readonly pageViewerSnapshot?: LyraPageViewerSnapshot;
  renderPageThumbnail?(page: number, canvas: HTMLCanvasElement, options?: { width?: number }): Promise<boolean>;
  renderPageThumbnailToContainer?(
    page: number,
    container: HTMLElement,
    options?: { width?: number },
  ): Promise<PageThumbnailRenderHandle | false>;
}

export interface LyraPageRailEventMap {
  'lr-page-select': CustomEvent<{ page: number }>;
}

type ThumbnailState = 'pending' | 'ready' | 'unavailable';

/**
 * `<lr-page-rail>` — a virtualized vertical thumbnail rail for page-addressed documents, with
 * per-page highlight heat markers. Two modes: **wired** (`viewer`/`for` supply a live
 * `PageThumbnailSource`, e.g. `lr-pdf-viewer` -- thumbnails render lazily as rows materialize, and
 * the rail tracks page/count from the viewer's own events) and **mediated** (`page-count`/`page` are
 * host-bound directly, rows render a placeholder glyph -- still a fully functional pager). In wired
 * mode the viewer's `page` is the single source of truth.
 * Unmodified digit keys provide page-number type-ahead; Alt/Ctrl/Meta-modified digits remain
 * available to browser and application shortcuts and never alter the page.
 *
 * @customElement lr-page-rail
 * @event lr-page-select - A page row was activated (click, or Enter/Space on a focused row) or a
 *   page number was typed.
 *   `detail: { page }`. In wired mode the rail also sets `viewer.page` itself.
 * @csspart base - The rail.
 * @csspart pages - The embedded `lr-virtual-list`.
 * @csspart page - One page button.
 * @csspart page-current - The page button for the current `page` (also carries `page`).
 * @csspart thumbnail - The thumbnail canvas/DOM-preview wrapper.
 * @csspart thumbnail-target - The canvas or renderer-owned DOM-preview target.
 * @csspart page-number - The visible page number.
 * @csspart page-number-current - Additional part on `page-number` for the current `page`.
 * @csspart heat - The heat-marker cluster.
 * @csspart heat-dot - One tone-colored heat marker (or the `+n` overflow marker).
 * @csspart heat-dot-accent - An accent-tone heat marker (also carries `heat-dot`).
 * @csspart heat-dot-success - A success-tone heat marker (also carries `heat-dot`).
 * @csspart heat-dot-warning - A warning-tone heat marker (also carries `heat-dot`).
 * @csspart heat-dot-danger - A danger-tone heat marker (also carries `heat-dot`).
 * @csspart heat-dot-neutral - A neutral-tone heat marker (also carries `heat-dot`).
 * @csspart heat-dot-overflow - The `+n` overflow marker (also carries `heat-dot`).
 * @csspart heat-dot-overflow-current - Additional part on `heat-dot-overflow` for the current `page`.
 * @cssprop [--lr-page-rail-height=var(--lr-size-24rem)] - Block size of the virtualized rail.
 * @cssprop [--lr-page-rail-current-bg=var(--lr-color-brand-quiet)] - Background of the
 *   `[part="page-current"]` button for the current `page`.
 * @cssprop [--lr-page-rail-heat-accent-color=var(--lr-color-brand)] - Background of an
 *   accent-tone (the default tone) `[part="heat-dot"]` marker.
 * @cssprop [--lr-page-rail-heat-success-color=var(--lr-color-success)] - Background of a
 *   success-tone `[part="heat-dot-success"]` marker.
 * @cssprop [--lr-page-rail-heat-warning-color=var(--lr-color-warning)] - Background of a
 *   warning-tone `[part="heat-dot-warning"]` marker.
 * @cssprop [--lr-page-rail-heat-danger-color=var(--lr-color-danger)] - Background of a
 *   danger-tone `[part="heat-dot-danger"]` marker.
 * @cssprop [--lr-page-rail-heat-neutral-color=var(--lr-color-text-quiet)] - Background of a
 *   neutral-tone `[part="heat-dot-neutral"]` marker.
 * @status stable
 * @since 4.0.0
 */
export class LyraPageRail extends LyraElement<LyraPageRailEventMap> {
  // GENERATED DEFAULT-STRING SLICE: START
  /** @internal */
  protected static override readonly defaultStrings: Readonly<LyraLocaleStrings> = {
    ...super.defaultStrings,
    pageRailLabel: LYRA_DEFAULT_pageRailLabel,
    pageRailPage: LYRA_DEFAULT_pageRailPage,
    pageRailPageHighlighted: LYRA_DEFAULT_pageRailPageHighlighted,
  };
  // GENERATED DEFAULT-STRING SLICE: END

  static override styles = [LyraElement.styles, styles];

  /** Page-thumbnail source wired directly by property; takes precedence over `for`, and `null` (the default) leaves the rail in mediated mode unless `for` resolves. */
  @property({ attribute: false }) viewer: PageThumbnailSource | null = null;
  /** Id of a `PageThumbnailSource` in the same root, the label/`htmlFor`-style alternative to
   *  `viewer`. */
  @property({ converter: declaredDefaultConverter('') }) for = '';
  /** Mediated-mode page count. Ignored while a viewer is wired (`viewer` or a resolved `for`). */
  @property({ converter: blankNumberConverter(0), attribute: 'page-count' }) pageCount = 0;
  /** Current page: auto-tracked in wired mode, host-bound in mediated mode. */
  @property({ converter: blankNumberConverter(1), reflect: true }) page = 1;
  private _highlights: readonly LyraHighlight[] = snapshotLyraHighlights([]);
  private _highlightsSource?: readonly LyraHighlight[];
  /** Per-page heat-marker highlights. IDs are trimmed and must be nonempty; the first record for
   * an ID is retained and blank or later duplicate records are ignored. */
  @property({ attribute: false })
  get highlights(): readonly LyraHighlight[] { return this._highlights; }
  set highlights(value: readonly LyraHighlight[]) {
    if (value === this._highlightsSource || value === this._highlights) return;
    const previous = this._highlights;
    this._highlightsSource = value;
    this._highlights = snapshotLyraHighlights(value);
    this.requestUpdate('highlights', previous);
  }
  /** Heat-marker tones per page, rebuilt when `highlights` changes. */
  private pageTones = new Map<number, LyraHighlightTone[]>();
  /** Thumbnail width, clamped to the container (320px-safe): a number of CSS pixels, or a CSS
   *  length (`px`, `rem`, `em`, `vw`, `vh`, or `%` of the rail's width) resolved to pixels when a
   *  thumbnail renders -- `rem` against the document root, `em` against this element. A numeric
   *  attribute value parses to a number; an unresolvable value falls back to the default. */
  @property({ attribute: 'thumb-width', converter: lengthOrNumberConverter(96) })
  thumbWidth: number | string = 96;
  /** Overrides the computed accessible name. */
  @property({ converter: declaredDefaultConverter('') }) label = '';

  @state() private resolvedPageCount = 0;
  @state() private thumbnailStates = new Map<number, ThumbnailState>();
  /** Read only through `safeThumbWidth`; a change that alters it invalidates the thumbnails. */
  private allocationWidth = DEFAULT_ALLOCATION_WIDTH;
  private localeDigits?: { locale: string | undefined; digits: readonly string[] };

  private readonly thumbnailRowRefs = new Map<number, (el: Element | undefined) => void>();
  private readonly thumbnailRefs = new Map<number, (el: Element | undefined) => void>();
  private readonly thumbnailTargets = new Map<number, HTMLElement>();
  private readonly thumbnailHandles = new Map<number, PageThumbnailRenderHandle>();
  private boundViewer: PageThumbnailSource | null = null;
  private digitBuffer = '';
  /** The digit buffer's reset debounce. Every digit restarts it, so "1" then "2" jumps to page 12
   *  rather than page 2; the buffer clears only once the quiet window passes. Scheduled on -- and
   *  cancelled through -- the realm this rail lives in at the time, so one adopted into another
   *  document neither leaves a task behind on the old realm nor loses the ability to cancel the
   *  new one. */
  private readonly digitBufferReset = new DebounceController<void>(
    DIGIT_BUFFER_MS,
    () => {
      this.digitBuffer = '';
    },
    () => this.ownerDocument?.defaultView ?? null,
  );
  private thumbnailGeneration = 0;
  private resizeObserver?: ResizeObserver;
  private targetObserver?: MutationObserver;
  private readonly ownerFrames = new OwnerAnimationFrameWaiter(this);
  private pendingFocusPage: number | null = null;
  private focusRepairPending = false;
  private focusRepairGeneration = 0;
  private pageSourceCount = -1;
  private pageSource: LyraVirtualListIndexedSource<number> = createPageNumberSource(0);
  private viewerSnapshotIdentity?: number;
  private viewerSnapshotStatus?: LyraPageViewerStatus;

  private readonly onViewerLoad = (e: Event): void => {
    if (this.viewerSnapshotStatus !== undefined || this.boundViewer?.pageViewerSnapshot) return;
    this.resolvedPageCount = finiteCount(
      (e as CustomEvent<{ pageCount: number }>).detail?.pageCount ?? 0,
      0,
      VIEWER_PAGE_COUNT_LIMIT,
    );
    // `lr-load` describes a fresh document even when the source object and page count are unchanged.
    // Replace each canvas so older peer work can finish only into detached render targets.
    this.invalidateThumbnails();
  };

  private readonly onViewerPageChange = (e: Event): void => {
    if (this.viewerSnapshotStatus !== undefined || this.boundViewer?.pageViewerSnapshot) return;
    const page = (e as CustomEvent<{ page?: unknown } | null | undefined>).detail?.page;
    this.page = finiteInteger(typeof page === 'number' ? page : Number.NaN, this.page, 1);
  };

  private readonly onViewerStateChange = (event: Event): void => {
    const viewer = this.boundViewer;
    if (!viewer || event.target !== viewer) return;
    const eventSnapshot = (event as CustomEvent<LyraPageViewerStateChangeDetail>).detail?.snapshot;
    // Read the source's current snapshot first. A delayed/replayed event must not regress the rail
    // to an older document identity after the source has already committed a replacement.
    this.applyViewerSnapshot(viewer.pageViewerSnapshot ?? eventSnapshot);
  };

  @state() private rovingPage: number | null = null;

  protected override willUpdate(changed: PropertyValues): void {
    super.willUpdate(changed);
    if (changed.has('page') && !changed.has('rovingPage')) this.rovingPage = null;
    // Checked here (pre-render), not in updated(): invalidateThumbnails() writes the reactive
    // `thumbnailStates`, and updated() is a post-render hook, so doing it there scheduled a whole
    // extra Lit update cycle after this one already committed.
    if (changed.has('thumbWidth') && changed.get('thumbWidth') !== undefined) this.invalidateThumbnails();
    if (changed.has('highlights')) {
      this.pageTones = new Map();
      for (const { anchor, tone = 'accent' } of this.highlights) {
        const page = highlightPage(anchor);
        if (page === undefined) continue;
        const tones = this.pageTones.get(page) ?? [];
        tones.push(tone);
        this.pageTones.set(page, tones);
      }
    }
    if (changed.has('pageCount') || changed.has('resolvedPageCount')) {
      const list = this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
      const focused = list ? shadowFocusTarget(list) : null;
      const focusedRowIndex = focused?.closest('[data-row-index]')?.getAttribute('data-row-index');
      const focusedIndex = focusedRowIndex == null
        ? -1
        : finiteInteger(Number(focusedRowIndex), -1, -1);
      const nextCount = this.effectivePageCount();
      if (nextCount <= 0) {
        if (this.focusRepairPending) {
          this.pendingFocusPage = null;
          this.focusRepairPending = false;
          this.focusRepairGeneration++;
        }
      } else if (focusedIndex >= nextCount || this.focusRepairPending) {
        this.pendingFocusPage = nextCount;
        this.focusRepairPending = true;
        this.focusRepairGeneration++;
      }
    }
    if (!this.hasUpdated || changed.has('viewer') || changed.has('for')) {
      this.resolveViewer();
      this.observeForTarget();
    }
  }

  override connectedCallback(): void {
    super.connectedCallback();
    const ResizeObserverCtor = this.ownerDocument?.defaultView?.ResizeObserver;
    if (ResizeObserverCtor) {
      this.resizeObserver = new ResizeObserverCtor((entries) => {
        const width = finiteRange(
          entries.at(-1)?.contentRect.width ?? DEFAULT_ALLOCATION_WIDTH,
          DEFAULT_ALLOCATION_WIDTH,
          0,
        );
        const thumbnailWidth = this.safeThumbWidth;
        this.allocationWidth = width;
        if (this.safeThumbWidth !== thumbnailWidth) this.invalidateThumbnails();
      });
      this.resizeObserver.observe(this);
    }
    // disconnectedCallback unbinds the wired viewer on every disconnect, but willUpdate only
    // rebinds on the first update or when `viewer`/`for` themselves change -- a bare reconnect
    // (e.g. a reparent) schedules no update and changes neither property, so rebind here or the
    // rail stays permanently unbound (page tracking stops; wired mode renders an empty rail).
    if (this.hasUpdated) this.resolveViewer();
    this.observeForTarget();
  }

  override disconnectedCallback(): void {
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.targetObserver?.disconnect();
    this.targetObserver = undefined;
    this.unbindViewer();
    this.thumbnailGeneration++;
    this.disposeThumbnailHandles();
    this.ownerFrames.cancel();
    this.resetDigitBuffer();
    this.pendingFocusPage = null;
    this.rovingPage = null;
    this.focusRepairPending = false;
    this.focusRepairGeneration++;
    super.disconnectedCallback();
  }

  override adoptedCallback(): void {
    super.adoptedCallback();
    this.resizeObserver?.disconnect();
    this.resizeObserver = undefined;
    this.targetObserver?.disconnect();
    this.targetObserver = undefined;
    this.ownerFrames.cancel();
    this.resetDigitBuffer();
    this.pendingFocusPage = null;
    this.rovingPage = null;
    this.focusRepairPending = false;
    this.focusRepairGeneration++;
    this.unbindViewer();
    this.resolvedPageCount = 0;
    this.invalidateThumbnails();
  }

  private resolveViewer(): void {
    const next = this.viewer ?? this.lookupFor();
    if (next === this.boundViewer) return;
    this.unbindViewer();
    this.resolvedPageCount = 0;
    this.invalidateThumbnails();
    this.boundViewer = next;
    if (!next) return;
    // An element resolved by id can acquire the snapshot API when it upgrades in place.
    next.addEventListener('lr-page-viewer-state-change', this.onViewerStateChange);
    const snapshot = next.pageViewerSnapshot;
    if (snapshot) {
      this.applyViewerSnapshot(snapshot);
    } else {
      this.page = finiteInteger(next.page, finiteInteger(this.page, 1, 1), 1);
      next.addEventListener('lr-load', this.onViewerLoad);
      next.addEventListener('lr-page-change', this.onViewerPageChange);
    }
  }

  private observeForTarget(): void {
    this.targetObserver?.disconnect();
    this.targetObserver = undefined;
    const MutationObserverCtor = this.ownerDocument?.defaultView?.MutationObserver;
    if (!this.isConnected || this.viewer || !this.for || !MutationObserverCtor) return;
    const observer = new MutationObserverCtor(() => {
      this.resolveViewer();
      if (target || this.boundViewer) this.observeForTarget();
    });
    this.targetObserver = observer;
    const target = this.boundViewer as Element | null;
    if (target) {
      observer.observe(target, { attributeFilter: ['id'] });
      // Removing or moving any ancestor can change the binding, including a move within this root.
      for (let ancestor = parentNodeOf(target); ancestor; ancestor = parentNodeOf(ancestor)) {
        observer.observe(ancestor, { childList: true });
      }
    } else {
      observer.observe(this.getRootNode(), { attributeFilter: ['id'], childList: true, subtree: true });
    }
  }

  private unbindViewer(): void {
    this.boundViewer?.removeEventListener('lr-load', this.onViewerLoad);
    this.boundViewer?.removeEventListener('lr-page-change', this.onViewerPageChange);
    this.boundViewer?.removeEventListener('lr-page-viewer-state-change', this.onViewerStateChange);
    this.boundViewer = null;
    this.viewerSnapshotIdentity = undefined;
    this.viewerSnapshotStatus = undefined;
  }

  private applyViewerSnapshot(snapshot: LyraPageViewerSnapshot | undefined): void {
    if (!snapshot) return;
    const ready = snapshot.status === 'ready';
    const nextCount = ready
      ? finiteCount(snapshot.pageCount, 0, VIEWER_PAGE_COUNT_LIMIT)
      : 0;
    const nextPage = finiteInteger(snapshot.page, 1, 1, Math.max(1, nextCount));
    const previousCount = this.resolvedPageCount;
    const documentChanged = this.viewerSnapshotIdentity !== snapshot.identity;
    const statusChanged = this.viewerSnapshotStatus !== snapshot.status;
    this.viewerSnapshotIdentity = snapshot.identity;
    this.viewerSnapshotStatus = snapshot.status;
    this.resolvedPageCount = nextCount;
    this.page = nextPage;
    // Identity/status changes are meaningful even when the page count is unchanged: loading and
    // replacement must detach every old canvas so stale peer work cannot paint the new document.
    if (documentChanged || statusChanged || previousCount !== nextCount) {
      this.invalidateThumbnails();
    }
  }

  private lookupFor(): PageThumbnailSource | null {
    if (!this.for) return null;
    const root = this.getRootNode() as Document | ShadowRoot;
    return (root.getElementById?.(this.for) as unknown as PageThumbnailSource | null) ?? null;
  }

  /** `pageCount` normalized to a finite, non-negative integer before `effectivePageCount()`'s
   *  mediated-mode fallback and every page-bounds/indexed-source calculation derived from it. */
  private get safePageCount(): number {
    return finiteCount(this.pageCount, 0, VIEWER_PAGE_COUNT_LIMIT);
  }

  /** `page` normalized to a finite integer clamped into `[1, effectivePageCount()]` (or held at the
   *  `1` default while no page count is known yet) -- guards `renderPageItem()`'s `aria-current`
   *  comparison and the `lr-virtual-list` `active-item-id` binding from an out-of-range/NaN value, e.g.
   *  a consumer setting a stale mediated-mode `page` before also updating `page-count`. */
  private get safePage(): number {
    const count = this.effectivePageCount();
    return finiteInteger(this.page, 1, 1, Math.max(1, count));
  }

  /** Page button currently holding the rail's roving `tabindex="0"`. */
  private get effectiveRovingPage(): number {
    const count = this.effectivePageCount();
    if (count <= 0) return 1;
    return this.rovingPage === null
      ? this.safePage
      : finiteInteger(this.rovingPage, this.safePage, 1, count);
  }

  /** `thumbWidth` resolved to CSS pixels and normalized to a finite, non-negative width before it
   *  reaches `renderPageThumbnail()`'s `{ width }` option -- an invalid attribute value would
   *  otherwise ask a wired viewer to rasterize a `NaN`/negative-width thumbnail. */
  private get safeThumbWidth(): number {
    const allocation = finiteRange(this.allocationWidth, DEFAULT_ALLOCATION_WIDTH, 0);
    const thumbWidth = resolveCssLength(this.thumbWidth, { host: this, percentBase: allocation });
    return Math.min(finiteRange(thumbWidth ?? Number.NaN, DEFAULT_THUMB_WIDTH, 0), allocation);
  }

  private effectivePageCount(): number {
    return this.boundViewer ? this.resolvedPageCount : this.safePageCount;
  }

  private indexedPages(count: number): LyraVirtualListIndexedSource<number> {
    if (count !== this.pageSourceCount) {
      this.pageSourceCount = count;
      this.pageSource = createPageNumberSource(count);
    }
    return this.pageSource;
  }

  // A failure removes its canvas but keeps the row's fallback. Retire cached state only when
  // that row leaves the window, so switching to the fallback never starts a retry loop.
  private thumbnailRowRef(pageNumber: number): (el: Element | undefined) => void {
    let callback = this.thumbnailRowRefs.get(pageNumber);
    if (!callback) {
      callback = (element) => {
        if (element) {
          this.thumbnailRowRefs.set(pageNumber, callback!);
          return;
        }
        if (this.thumbnailRowRefs.get(pageNumber) !== callback) return;
        this.thumbnailRowRefs.delete(pageNumber);
        this.thumbnailRefs.delete(pageNumber);
        this.thumbnailTargets.delete(pageNumber);
        this.disposeThumbnailHandle(pageNumber);
        this.thumbnailStates.delete(pageNumber);
      };
      this.thumbnailRowRefs.set(pageNumber, callback);
    }
    return callback;
  }

  private thumbnailRef(pageNumber: number): (el: Element | undefined) => void {
    let cb = this.thumbnailRefs.get(pageNumber);
    if (!cb) {
      let mounted: HTMLElement | undefined;
      cb = (el) => {
        if (!el) {
          if (this.thumbnailTargets.get(pageNumber) === mounted) {
            this.thumbnailTargets.delete(pageNumber);
            this.disposeThumbnailHandle(pageNumber);
          }
          mounted = undefined;
          return;
        }
        mounted = el as HTMLElement;
        this.thumbnailRefs.set(pageNumber, cb!);
        this.thumbnailTargets.set(pageNumber, mounted);
        void this.loadThumbnail(pageNumber, mounted);
      };
      this.thumbnailRefs.set(pageNumber, cb);
    }
    return cb;
  }

  protected override updated(changed: PropertyValues): void {
    super.updated(changed);
    // The stable renderItem reads rail state (page, highlights, thumbnails, strings, locale), so
    // every rail update repaints the list's bounded live window.
    this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'))?.requestUpdate();
    const pendingFocusPage = this.pendingFocusPage;
    this.pendingFocusPage = null;
    if (pendingFocusPage !== null) {
      void this.focusVirtualPage(pendingFocusPage, this.focusRepairGeneration);
    }
  }

  private renderedPageButton(list: LyraVirtualList, index: number): HTMLButtonElement | null {
    const row = list.renderedRows.find(
      (candidate) => finiteInteger(Number(candidate.dataset['rowIndex']), -1, -1) === index,
    );
    return row?.querySelector<HTMLButtonElement>('[part~="page"]') ?? null;
  }

  private isCurrentFocusRepair(list: LyraVirtualList, generation: number): boolean {
    return this.isConnected
      && generation === this.focusRepairGeneration
      && this.shadowRoot?.querySelector(tag('virtual-list')) === list;
  }

  private focusRepairIndex(pageNumber: number): number | null {
    const count = this.effectivePageCount();
    // A page that a shorter document no longer has is no target: focus stays where it is.
    if (count <= 0 || pageNumber > count) return null;
    return finiteInteger(pageNumber, count, 1, count) - 1;
  }

  private finishFocusRepair(generation: number): void {
    if (generation === this.focusRepairGeneration) this.focusRepairPending = false;
  }

  /** Whether another control took the focus while a page was being revealed. */
  private focusLeftRail(): boolean {
    const active = activeFocusFromHost(this);
    return !!active && active !== this.ownerDocument.body && !composedContains(this, active);
  }

  /** The target page is gone: the tab stop and the view go back to the page that kept the focus. */
  private abandonReveal(list: LyraVirtualList, generation: number): void {
    const row = shadowFocusTarget(list)?.closest('[data-row-index]')?.getAttribute('data-row-index');
    const count = this.effectivePageCount();
    const page = row == null ? this.safePage : finiteInteger(Number(row) + 1, this.safePage, 1, Math.max(1, count));
    this.rovingPage = page;
    if (count > 0) list.scrollToIndex(page - 1, { align: 'auto', behavior: 'instant' });
    this.finishFocusRepair(generation);
  }

  private async focusVirtualPage(pageNumber: number, generation: number): Promise<void> {
    const list = this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    if (!list) {
      this.finishFocusRepair(generation);
      return;
    }
    await list.updateComplete;
    if (!this.isCurrentFocusRepair(list, generation)) return;

    let index = this.focusRepairIndex(pageNumber);
    if (index === null) {
      this.abandonReveal(list, generation);
      return;
    }
    if (this.focusLeftRail()) {
      // The page holds the tab stop, so it has to be rendered.
      list.scrollToIndex(index, { align: 'auto', behavior: 'instant' });
      this.finishFocusRepair(generation);
      return;
    }
    let button = this.renderedPageButton(list, index);
    if (button) {
      button.focus();
      // The focused row stays mounted wherever an earlier move scrolled to.
      list.scrollToIndex(index, { align: 'auto', behavior: 'instant' });
      this.finishFocusRepair(generation);
      return;
    }

    list.scrollToIndex(index, { align: 'auto', behavior: 'instant' });
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!(await this.ownerFrames.wait())) return;
      await list.updateComplete;
      if (!this.isCurrentFocusRepair(list, generation)) return;
      index = this.focusRepairIndex(pageNumber);
      if (index === null) {
        this.abandonReveal(list, generation);
        return;
      }
      if (this.focusLeftRail()) break;
      button = this.renderedPageButton(list, index);
      if (button) {
        button.focus();
        this.finishFocusRepair(generation);
        return;
      }
    }
    this.finishFocusRepair(generation);
  }

  private invalidateThumbnails(): void {
    this.thumbnailGeneration++;
    this.disposeThumbnailHandles();
    this.thumbnailStates = new Map();
    // A generation change must remount the current bounded thumbnail window even when count is
    // unchanged. Force a fresh indexed-source identity, never a count-sized item array.
    this.pageSourceCount = -1;
  }

  /** Releases a peer-owned preview. A throwing peer must not abort the rail's own cleanup. */
  private releaseHandle(handle: PageThumbnailRenderHandle | undefined): void {
    try {
      handle?.dispose();
    } catch {
      // The preview is already detached from rail state; the peer owns its failure.
    }
  }

  private disposeThumbnailHandle(pageNumber: number): void {
    const handle = this.thumbnailHandles.get(pageNumber);
    this.thumbnailHandles.delete(pageNumber);
    this.releaseHandle(handle);
  }

  private disposeThumbnailHandles(): void {
    const handles = [...this.thumbnailHandles.values()];
    this.thumbnailHandles.clear();
    for (const handle of handles) this.releaseHandle(handle);
  }

  private async loadThumbnail(pageNumber: number, target: HTMLElement): Promise<void> {
    const viewer = this.boundViewer;
    if (!viewer) return;
    const generation = this.thumbnailGeneration;
    const width = this.safeThumbWidth;
    this.disposeThumbnailHandle(pageNumber);
    this.thumbnailStates.set(pageNumber, 'pending');
    this.requestUpdate();
    let ok: boolean;
    let handle: PageThumbnailRenderHandle | undefined;
    try {
      if (viewer.renderPageThumbnailToContainer && target.localName !== 'canvas') {
        const result = await viewer.renderPageThumbnailToContainer(pageNumber, target, { width });
        ok = result !== false;
        handle = result === false ? undefined : result;
      } else if (viewer.renderPageThumbnail && target.localName === 'canvas') {
        ok = await viewer.renderPageThumbnail(pageNumber, target as HTMLCanvasElement, { width });
      } else {
        ok = false;
      }
    } catch {
      // A rejected thumbnail render (decode error, detached target, resource exhaustion, ...) is
      // otherwise an unhandled rejection that leaves this page's skeleton spinning forever.
      ok = false;
    }
    if (
      generation !== this.thumbnailGeneration ||
      viewer !== this.boundViewer ||
      width !== this.safeThumbWidth ||
      this.thumbnailTargets.get(pageNumber) !== target
    ) {
      this.releaseHandle(handle);
      return;
    }
    if (handle) this.thumbnailHandles.set(pageNumber, handle);
    this.thumbnailStates.set(pageNumber, ok ? 'ready' : 'unavailable');
    this.requestUpdate();
  }

  private onPageActivate(pageNumber: number): void {
    if (this.boundViewer) this.boundViewer.page = pageNumber;
    this.emit('lr-page-select', { page: pageNumber });
  }

  /** Discards an armed buffer reset. `cancel()`, never `dispose()`: `resetDigitBuffer()` runs on
   *  disconnect, which here may be a re-parent, and a disposed controller would refuse every
   *  later digit's reset for good. */
  private cancelDigitTimer(): void {
    this.digitBufferReset.cancel();
  }

  private resetDigitBuffer(): void {
    this.cancelDigitTimer();
    this.digitBuffer = '';
  }

  /** The ten digits the effective locale displays page numbers in, cached per locale. */
  private digitsForLocale(): readonly string[] {
    const locale = this.effectiveLocale;
    if (this.localeDigits?.locale !== locale) {
      const format = getNumberFormat(locale);
      this.localeDigits = { locale, digits: Array.from({ length: 10 }, (_unused, value) => format.format(value)) };
    }
    return this.localeDigits.digits;
  }

  /** Moves focus between page rows, scrolling an unmounted target row into the window first. */
  private moveFocus(e: KeyboardEvent): boolean {
    const count = this.effectivePageCount();
    const list = this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    if (count <= 0 || !list) return false;
    const row = shadowFocusTarget(list)?.closest('[data-row-index]')?.getAttribute('data-row-index');
    if (row == null) return false;
    const index = finiteInteger(Number(row), 0, 0, count - 1);
    const step = e.key === 'PageDown' || e.key === 'PageUp' ? this.visibleRowCount(list) : 1;
    const target = e.key === 'Home' ? 0
      : e.key === 'End' ? count - 1
        : Math.min(count - 1, Math.max(0, index + (e.key === 'ArrowDown' || e.key === 'PageDown' ? step : -step)));
    this.rovingPage = target + 1;
    this.revealPage(target + 1);
    return true;
  }

  /** Rows that fit the rail's viewport: the PageUp/PageDown step, at least one. */
  private visibleRowCount(list: LyraVirtualList): number {
    const row = shadowFocusTarget(list)?.closest('[data-row-index]');
    const rowHeight = row?.getBoundingClientRect().height ?? 0;
    const viewport = list.getBoundingClientRect().height;
    return rowHeight > 0 && viewport > 0 ? Math.max(1, Math.floor(viewport / rowHeight)) : 1;
  }

  private revealPage(pageNumber: number): void {
    // A new generation supersedes any in-flight repair, so the latest keyboard move wins.
    this.focusRepairGeneration++;
    void this.focusVirtualPage(pageNumber, this.focusRepairGeneration);
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (shouldIgnoreNavigationKey(e) || isInertInComposedTree(this)) return;
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Home' || e.key === 'End'
      || e.key === 'PageDown' || e.key === 'PageUp') {
      if (e.shiftKey) return;
      if (this.moveFocus(e)) e.preventDefault();
      return;
    }
    if (e.key.length !== 1) return;
    // ASCII digits, or the digits the effective locale displays page numbers in.
    const digit = /^[0-9]$/.test(e.key) ? Number(e.key) : this.digitsForLocale().indexOf(e.key);
    if (digit < 0) return;
    const count = this.effectivePageCount();
    let buffer = this.digitBuffer + digit;
    // An impossible prefix restarts the buffer at this digit, like native type-ahead.
    if (Number(buffer) > count) buffer = String(digit);
    this.digitBuffer = buffer;
    const target = Number(buffer);
    this.cancelDigitTimer();
    // A realm-less rail arms nothing and drops the buffer immediately; `target` is already read.
    if (this.ownerDocument?.defaultView) this.digitBufferReset.push(undefined);
    else this.digitBuffer = '';
    if (target >= 1 && target <= count) {
      this.rovingPage = target;
      if (this.boundViewer) this.onPageActivate(target);
      else {
        this.page = target;
        this.emit('lr-page-select', { page: target });
      }
      // Only move focus that is already on a row; a typed jump from elsewhere just changes the page.
      const list = this.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
      if (list && shadowFocusTarget(list)?.closest('[data-row-index]')) this.revealPage(target);
    }
  };

  private renderPageItem = (pageNumber: unknown): TemplateResult => {
    const number = pageNumber as number;
    const numberFormat = getNumberFormat(this.effectiveLocale);
    const tones = this.pageTones.get(number) ?? [];
    const count = tones.length;
    const thumbState = this.thumbnailStates.get(number);
    const name =
      count === 0
        ? this.localize('pageRailPage', undefined, { page: numberFormat.format(number) })
        : this.localize('pageRailPageHighlighted', undefined, {
            page: numberFormat.format(number),
            count: numberFormat.format(count),
            pluralCount: count,
          });
    const shownTones = tones.slice(0, 3);
    const overflow = tones.length - shownTones.length;
    const isCurrent = this.safePage === number;
    const isTabStop = this.effectiveRovingPage === number;
    return html`
      <button
        part=${isCurrent ? 'page page-current' : 'page'}
        type="button"
        tabindex=${isTabStop ? '0' : '-1'}
        aria-label=${name}
        aria-current=${isCurrent ? 'true' : 'false'}
        @focus=${() => { this.rovingPage = number; }}
        @click=${() => this.onPageActivate(number)}
      >
        <span part="thumbnail" ${ref(this.thumbnailRowRef(number))}>
          ${this.boundViewer
            ? thumbState === 'unavailable'
              ? html`<lr-file-icon decorative .strings=${this.strings}></lr-file-icon>`
              : html`${keyed(
                  `${this.thumbnailGeneration}:${number}`,
                  this.boundViewer.renderPageThumbnailToContainer
                    ? html`<div part="thumbnail-target" aria-hidden="true" ${ref(this.thumbnailRef(number))}></div>`
                    : html`<canvas part="thumbnail-target" aria-hidden="true" ${ref(this.thumbnailRef(number))}></canvas>`,
                )}${thumbState !== 'ready' ? html`<lr-skeleton shape="rect" .announce=${false} aria-hidden="true"
                  style=${styleMap(SKELETON_OVERLAY)}></lr-skeleton>` : nothing}`
            : html`<lr-file-icon decorative .strings=${this.strings}></lr-file-icon>`}
        </span>
        <span part=${isCurrent ? 'page-number page-number-current' : 'page-number'} aria-hidden="true">${numberFormat.format(number)}</span>
        ${count > 0
          ? html`<span part="heat" aria-hidden="true">
              ${shownTones.map((tone) => html`<span part="heat-dot heat-dot-${tone}" data-tone=${tone}></span>`)}
              ${overflow > 0 ? html`<span part=${isCurrent ? 'heat-dot heat-dot-overflow heat-dot-overflow-current' : 'heat-dot heat-dot-overflow'} data-overflow="true">${getNumberFormat(this.effectiveLocale, { signDisplay: 'always' }).format(overflow)}</span>` : nothing}
            </span>`
          : nothing}
      </button>
    `;
  };

  private stopVirtualListEvent(event: Event): void {
    event.stopPropagation();
  }

  override render(): TemplateResult {
    const count = this.effectivePageCount();
    return html`
      <div
        part="base"
        role=${viewerSemanticRole(this, count > 0 ? 'navigation' : null) ?? nothing}
        @keydown=${this.onKeyDown}
        aria-label=${count > 0
          ? viewerSemanticLabel(this, normalizeLabel(this.label) ?? this.localize('pageRailLabel')) ?? nothing
          : nothing}
      >
        <lr-virtual-list
          part="pages"
          exportparts="page:page, page-current:page-current, thumbnail:thumbnail, thumbnail-target:thumbnail-target, page-number:page-number, page-number-current:page-number-current, heat:heat, heat-dot:heat-dot, heat-dot-accent:heat-dot-accent, heat-dot-success:heat-dot-success, heat-dot-warning:heat-dot-warning, heat-dot-danger:heat-dot-danger, heat-dot-neutral:heat-dot-neutral, heat-dot-overflow:heat-dot-overflow, heat-dot-overflow-current:heat-dot-overflow-current"
          .source=${this.indexedPages(count)}
          .renderItem=${this.renderPageItem}
          .activeItemId=${this.safePage}
          @lr-visible-range-change=${this.stopVirtualListEvent}
          @lr-virtual-scroll=${this.stopVirtualListEvent}
          @lr-load-more=${this.stopVirtualListEvent}
        ></lr-virtual-list>
      </div>
    `;
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'lr-page-rail': LyraPageRail;
  }
}
