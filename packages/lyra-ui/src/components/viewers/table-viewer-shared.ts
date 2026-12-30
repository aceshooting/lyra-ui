import { cacheBounded } from '../../internal/bounded-cache.js';
import { literalSetConverter } from '../../internal/converters.js';
import { revealInOwnScroller } from '../../internal/reveal-row.js';
import { bdi } from '../../internal/bidi.js';
import { normalizeLabel } from '../../internal/accessible-name.js';
import type { LyraTabularSource, LyraWorkbookSource, LyraTabularColumn, LyraSourceCell, LyraTabularHit, LyraWorkbookHit, LyraSourceSearchResult } from '../../data-sources.js';
import { sourceFailure } from '../../internal/source-page-controller.js';
import { SourceRequestController, sourceCount, sourceRevision, type SourceRequestLease } from '../../internal/source-request-controller.js';
import { LyraResourceLimitError, isResourceLimitError } from '../../internal/resource-loader.js';
import type { LyraVirtualList, LyraVirtualListRange } from '../layout/virtual-list/virtual-list.class.js';
import type { LyraAnchor } from '../../internal/document-anchors.js';
import { ThemeWatcher } from '../../internal/theme-watcher.js';
import { tag } from '../../internal/prefix.js';
import { resolveCssTokenLength } from '../../internal/css-token-length.js';
import { styleMap, type StyleInfo } from '../../internal/style-map.js';
import { html, nothing, type ReactiveController, type PropertyValues, type ReactiveControllerHost, type TemplateResult } from 'lit';
import { parseCellRange, type ParsedCellRange } from '../../internal/cell-range.js';
import { prioritizedHighlightCandidates } from '../../internal/anchor-target-base.js';
import { motionScrollBehavior } from '../../internal/motion.js';
import { OwnerAnimationFrameWaiter } from '../../internal/owner-animation-frame.js';
import type { LyraSearchChangeDetail } from '../../internal/text-viewer-target.js';
import { ViewerSearchState } from '../../internal/viewer-search.js';
import { DeferredTeardown } from '../../internal/deferred-teardown.js';
import type { LyraHighlight } from '../../internal/document-anchors.js';
import { getPlainNumberFormat } from '../../internal/intl-cache.js';
import { ViewerAnnouncementController } from './viewer-announcements.js';
import { boundedViewerSearchQuery, ViewerSearchWorkBudget } from './viewer-search-limits.js';
import { readOwnDataValue } from '../../internal/data-descriptors.js';

/** A caller anchor's `cell-range` fields, read as own data so an accessor cannot throw into an
 *  update or answer differently on each read; `undefined` for any other or malformed anchor. */
function ownCellRangeAnchor(anchor: unknown): { range: string; sheet?: string } | undefined {
  if (anchor === null || typeof anchor !== 'object') return undefined;
  // Each descriptor read contains a hostile proxy's trap, so nothing here can throw.
  if (readOwnDataValue(anchor, 'kind') !== 'cell-range') return undefined;
  const range = readOwnDataValue(anchor, 'range');
  const sheet = readOwnDataValue(anchor, 'sheet');
  if (typeof range !== 'string' || (sheet !== undefined && typeof sheet !== 'string')) return undefined;
  return sheet === undefined ? { range } : { range, sheet };
}

export type TableViewerScrollMode = 'self' | 'page';
export const tableViewerScrollMode = literalSetConverter<TableViewerScrollMode>(['self', 'page'], 'self');

const MAX_TABLE_SEARCH_MATCHES = 1_000;

/** @internal Runs a bounded cell search; `scan` calls `visit(text, match)` per cell in order and stops when it returns false. */
export function collectTableSearchMatches<M>(
  query: string,
  locale: string,
  enabled: boolean,
  scan: (visit: (text: string, match: M) => boolean) => void,
): { matches: M[]; exact: boolean } {
  const bounded = boundedViewerSearchQuery(query, locale);
  const matches: M[] = [];
  let exact = bounded.accepted;
  if (bounded.accepted && bounded.needle && enabled) {
    const budget = new ViewerSearchWorkBudget();
    scan((text, match) => {
      if (budget.includes(text, bounded.needle, locale)) {
        if (matches.length === MAX_TABLE_SEARCH_MATCHES) { exact = false; return false; }
        matches.push(match);
      }
      if (!budget.complete) { exact = false; return false; }
      return true;
    });
  }
  return { matches, exact };
}

interface CellHighlightRange {
  parsed: { startRow: number; endRow: number; startCol: number; endCol: number };
  sheet?: string;
}

/** @internal */
export function tableHighlightsForRow<T extends CellHighlightRange>(
  highlights: readonly T[], rawRow: number, sheet?: string,
): T[] {
  if (!highlights.length) return highlights as T[];
  return highlights.filter((entry) =>
    (sheet === undefined || entry.sheet === undefined || entry.sheet === sheet)
    && rawRow - 1 >= entry.parsed.startRow
    && rawRow - 1 <= entry.parsed.endRow);
}

/** @internal */
export function tableHighlightsForColumn<T extends CellHighlightRange>(highlights: readonly T[], col: number): T[] {
  if (!highlights.length) return highlights as T[];
  return highlights.filter((entry) => col >= entry.parsed.startCol && col <= entry.parsed.endCol);
}

/** Coordinates virtualized table scrolling with the host's current document realm. */
export class TableViewerScrollController {
  private readonly frames: OwnerAnimationFrameWaiter;
  private generation = 0;

  constructor(
    private readonly host: HTMLElement,
    private readonly ownsScroll?: () => boolean,
  ) {
    this.frames = new OwnerAnimationFrameWaiter(host);
  }

  cancel(): void { this.generation++; this.frames.cancel(); }

  async scrollColumnIntoView(list: HTMLElement & { updateComplete?: Promise<unknown> } | null, col: number): Promise<void> {
    this.frames.cancel();
    const generation = ++this.generation;
    const ownerDocument = this.host.ownerDocument;
    const isCurrent = () => generation === this.generation &&
      this.host.ownerDocument === ownerDocument && list?.isConnected === true;
    if (list?.updateComplete) await list.updateComplete;
    if (!list || !isCurrent()) return;
    if (!(await this.frames.wait()) || !isCurrent()) return;
    const row = list.shadowRoot?.querySelector('[part="row"][aria-current="true"]');
    this.reveal(row?.querySelector(`[aria-colindex="${col + 1}"]`) as HTMLElement | undefined);
  }

  /** A table that scrolls itself has shown its column and row already; otherwise the page moves. */
  reveal(target: HTMLElement | undefined): void {
    if (!target || this.ownsScroll?.()) return;
    revealInOwnScroller(target, 'nearest', motionScrollBehavior(this.host));
  }
}

/** One `highlights` entry resolved against a parsed grid; `sheet` is set only by sheet-aware viewers. */
export interface ResolvedCellHighlight {
  highlight: LyraHighlight;
  parsed: ParsedCellRange;
  sheet?: string;
}

export interface TableViewerHost extends ReactiveControllerHost, HTMLElement {
  src: string;
  readonly dataSource?: unknown;
  readonly hasUpdated: boolean;
}

/** The element-side operations the controller cannot reach (protected members) or that differ per viewer. */
export interface TableViewerHooks<M> {
  repaint(): void;
  emitSearch(detail: LyraSearchChangeDetail): void;
  emitActivate(highlightId: string): void;
  localize(key: string, fallback?: string, values?: Record<string, string | number>): string;
  locale(): string;
  schedule(callback: () => void, key?: string): void;
  /** `limitsOnly`: the source is the same and only an admission limit changed. */
  load(limitsOnly?: boolean): Promise<void>;
  /** Runs the viewer's own `search()` again (locale change). */
  research(query: string): Promise<number>;
  /** Scrolls one match into view, while `current` holds. */
  jump(match: M, current: () => boolean): Promise<unknown>;
  /** Drops pending work on a genuine disconnect or adoption. */
  teardown(): void;
  pageScroll?(): boolean;
  /** Input property names a higher-precedence input currently supersedes (for example `src` while
   *  owned rows are set). A change to one of them changes nothing: search, columns and the
   *  displayed document stay, without another `lr-load`. */
  supersededInputs?(): readonly string[];
}

/** The rendered column range for `count` columns: the visible inline range plus a small overscan,
 *  at most `limit` columns. Rendering and page-scroll checks share it so they never disagree. */
function columnRange(count: number, limit: number, offset: number, allocation: number, width: number): { start: number; end: number } {
  const start = Math.min(Math.max(0, count - 1), Math.max(0, Math.floor(offset / width) - 2));
  const end = Math.min(count, start + Math.max(1, limit), Math.max(start + 1, Math.ceil((offset + allocation) / width) + 4));
  return { start, end };
}

/** Lifecycle, search state, highlights and scrolling shared by the csv, dataset and spreadsheet viewers. */
export class TableViewerController<M extends { row: number; col: number }> {
  readonly search: ViewerSearchState<M[]>;
  readonly announcements: ViewerAnnouncementController;
  readonly scroll: TableViewerScrollController;
  highlights: ResolvedCellHighlight[] = [];
  /** The virtualized body row last scrolled into view -- bound to `<lr-virtual-list>`'s `active-item-id`. */
  activeRowKey: number | '' = '';
  lastLoadSrc = '';
  private readonly sources = new WeakMap<readonly unknown[], { count: number; itemAt(index: number): unknown; keyAt(index: number): number; indexOfKey(key: string | number): number }>();
  indexedSource(rows: readonly unknown[]): { count: number; itemAt(index: number): unknown; keyAt(index: number): number; indexOfKey(key: string | number): number } | undefined {
    if (rows.length <= 10000) return undefined;
    let source = this.sources.get(rows);
    if (!source) {
      source = Object.freeze({ count: rows.length, itemAt: (index: number) => rows[index], keyAt: (index: number) => index, indexOfKey: (key: string | number) => typeof key === 'number' ? key : -1 });
      this.sources.set(rows, source);
    }
    return source;
  }
  private readonly rowHighlights = new Map<string, ResolvedCellHighlight[]>();
  private readonly columnHighlights = new WeakMap<ResolvedCellHighlight[], Map<number, ResolvedCellHighlight[]>>();
  private readonly windows = new Map<unknown, { start: number; end: number; count: number; width: number; limit: number; offset: number; columns: number[]; style: StyleInfo }>();
  private readonly renderers = new Map<unknown, { inputs: readonly unknown[]; render: (row: unknown, index: number) => TemplateResult }>();
  private resize?: ResizeObserver;
  /** The header row whose height the scrollport keeps free. */
  private header: HTMLElement | null = null;
  private pageView?: Window;
  private pageScrollFrame?: number;
  private geometryWidth?: number;
  private rowHeightPx?: number;
  private pageRtl?: boolean;
  private geometryAllocation?: number;
  private pageOffset = 0;
  private forcedPageOffset?: number;
  /** The column window made since the last update, whose scrollport has not been read yet. */
  private newWindow?: { readonly key: unknown } | undefined;
  private readonly flushPageScroll = (): void => {
    this.pageScrollFrame = undefined;
    if (!this.hooks.pageScroll?.()) return;
    const view = this.pageView ?? this.host.ownerDocument.defaultView;
    if (!view) return;
    const rect = this.host.getBoundingClientRect();
    const rtl = this.pageRtl ?? (view.getComputedStyle(this.host).direction === 'rtl');
    this.pageRtl = rtl;
    const leading = rtl ? view.innerWidth - rect.right : rect.left;
    const allocation = Math.max(0, view.innerWidth - Math.max(0, leading));
    const offset = Math.max(0, -leading);
    const allocationChanged = this.geometryAllocation !== allocation;
    this.geometryAllocation = allocation;
    this.pageOffset = offset;
    this.forcedPageOffset = undefined;
    if (this.windows.size === 0) return;
    const width = this.geometryWidth;
    if (width === undefined) {
      this.hooks.repaint();
      return;
    }
    let windowChanged = false;
    for (const current of this.windows.values()) {
      const { start, end } = columnRange(current.count, current.limit, offset, allocation, width);
      if (start !== current.start || end !== current.end) {
        windowChanged = true;
        break;
      }
    }
    if (windowChanged || (allocationChanged && this.windows.size > 0 && offset !== 0)) {
      this.hooks.repaint();
    }
  };
  private readonly onPageScroll = (): void => {
    if (!this.hooks.pageScroll?.()) return;
    const view = this.pageView;
    if (!view || this.host.ownerDocument.hidden || typeof view.requestAnimationFrame !== 'function') {
      this.flushPageScroll();
      return;
    }
    if (this.pageScrollFrame !== undefined) return;
    this.pageScrollFrame = view.requestAnimationFrame(this.flushPageScroll);
  };
  private readonly onPageResize = (): void => {
    if (!this.hooks.pageScroll?.()) return;
    this.invalidateGeometry();
    this.forcedPageOffset = undefined;
    this.hooks.repaint();
  };
  private lastLocale = '';
  private pendingResetEvent = false;
  private readonly detached: DeferredTeardown;
  private searchRetired = false;
  /** Set by a search or step until the next update, which may bring content assigned in the same task. */
  private searchedSinceUpdate = false;
  private searchCorpus?: {
    source: unknown;
    locale: string;
    fields: { text: string | undefined; match: M }[];
    exact: boolean;
  };

  constructor(private readonly host: TableViewerHost, private readonly hooks: TableViewerHooks<M>) {
    this.search = new ViewerSearchState<M[]>(() => [], (detail) => hooks.emitSearch(detail), () => hooks.repaint());
    this.announcements = new ViewerAnnouncementController(host);
    this.scroll = new TableViewerScrollController(host, () => {
      const scroller = this.scroller();
      return !!scroller && (scroller.scrollWidth > scroller.clientWidth || scroller.scrollHeight > scroller.clientHeight);
    });
    // A same-task DOM move keeps the loaded table; a genuine disconnect cancels pending work.
    this.detached = new DeferredTeardown(() => { hooks.teardown(); this.scroll.cancel(); });
  }

  /** The element that scrolls the header and the rows on both axes; null while the page does. */
  private scroller(): HTMLElement | null {
    const root = this.host.shadowRoot;
    if (this.hooks.pageScroll?.() || !root) return null;
    return root.querySelector<HTMLElement>('[part="sheet"]') ?? root.querySelector<HTMLElement>('[part="body"]');
  }

  invalidateGeometry(): void {
    this.geometryWidth = undefined;
    this.rowHeightPx = undefined;
    this.pageRtl = undefined;
  }

  /** Everything a render reads from {@link ensureGeometry}; undefined while nothing is measured. */
  private geometryKey(): string | undefined {
    if (this.geometryWidth === undefined || this.rowHeightPx === undefined) return undefined;
    return [this.geometryWidth, this.rowHeightPx, this.geometryAllocation, this.pageOffset, this.pageRtl].join();
  }

  private syncPageListeners(): void {
    const active = Boolean(this.hooks.pageScroll?.()) && this.host.isConnected;
    const view = active ? (this.host.ownerDocument?.defaultView ?? undefined) : undefined;
    if (this.pageView === view) return;
    this.detachPageListeners();
    if (!view) return;
    this.pageView = view;
    view.addEventListener('scroll', this.onPageScroll, { passive: true });
    view.addEventListener('resize', this.onPageResize, { passive: true });
  }

  private detachPageListeners(): void {
    if (this.pageScrollFrame !== undefined && this.pageView) {
      this.pageView.cancelAnimationFrame(this.pageScrollFrame);
      this.pageScrollFrame = undefined;
    }
    this.pageView?.removeEventListener('scroll', this.onPageScroll);
    this.pageView?.removeEventListener('resize', this.onPageResize);
    this.pageView = undefined;
  }

  /** After `super.connectedCallback()`. */
  connected(): void {
    this.announcements.connect();
    this.invalidateGeometry();
    // Even a same-task move can reset a scrollport without sending a scroll event.
    if (this.windows.size) {
      this.windows.clear();
      this.hooks.repaint();
    }
    const Resize = this.host.ownerDocument.defaultView?.ResizeObserver;
    if (Resize && !this.resize) {
      this.resize = new Resize((entries) => {
        if (entries.some(({ target }) => target === this.header)) this.clearHeader();
        if (entries.every(({ target }) => target !== this.host)) return;
        const rendered = this.geometryKey();
        this.invalidateGeometry();
        // Without a geometry no render depends on the size.
        if (rendered === undefined) return;
        this.ensureGeometry();
        if (this.geometryKey() !== rendered) this.hooks.repaint();
      });
      this.resize.observe(this.host);
    }
    this.syncPageListeners();
    if (this.detached.cancel()) return;
    if (this.host.hasUpdated) {
      this.hooks.schedule(() => { void this.hooks.load(); });
    }
  }

  /** Before `super.disconnectedCallback()`. */
  disconnecting(): void {
    this.announcements.disconnect();
    this.resize?.disconnect();
    this.resize = undefined;
    this.header = null;
    this.detachPageListeners();
  }

  /** After `super.disconnectedCallback()`. */
  disconnected(): void {
    this.detached.schedule();
  }

  /** After `super.adoptedCallback()`. */
  adopted(): void {
    this.detached.flush();
    this.disconnecting();
    if (this.host.isConnected) this.connected();
    this.scroll.cancel();
    this.announcements.adopted();
  }

  /** After `super.willUpdate()`; `sheets` keeps sheet-qualified highlights for a multi-sheet viewer. */
  willUpdate(changed: PropertyValues, highlights: readonly LyraHighlight[], activeHighlightId: string | null, sheets: boolean, state?: { kind: string }): void {
    if (changed.has('scrollMode')) {
      this.invalidateGeometry();
      this.syncPageListeners();
    }
    if (changed.has('scrollMode') || changed.has('fetchState')) this.forcedPageOffset = undefined;
    // Column offsets belong to the scrollport that reported them.
    if (changed.has('scrollMode') || changed.has('activeSheetIndex')) this.windows.clear();
    if (changed.has('fetchState')) { this.invalidateGeometry(); this.scroll.cancel(); this.renderers.clear(); this.windows.clear(); this.rowHighlights.clear(); }
    if (state && changed.has('fetchState')) this.retireSearchContent(state);
    // A data source takes search over from the legacy inputs: their query and corpus retire too.
    if (this.contentChanged(changed)) {
      this.invalidateGeometry();
      this.searchCorpus = undefined;
      this.renderers.clear();
      this.windows.clear();
      this.activeRowKey = '';
      const { query } = this.search;
      // Content that arrives in the task of a search counts before it: the query runs again on it.
      const kept = this.searchedSinceUpdate && query !== '' && this.host.dataSource === undefined
        && ['src', 'rows', 'table', 'workbook'].some(key => this.reloads(changed, key));
      this.pendingResetEvent ||= kept ? this.search.matches.length > 0 : this.search.dirty;
      this.search.reset();
      if (kept) {
        this.search.query = query;
        this.searchRetired = true;
      }
    }
    this.searchedSinceUpdate = false;
    if (changed.has('highlights') || changed.has('activeHighlightId')) {
      this.rowHighlights.clear();
      this.highlights = prioritizedHighlightCandidates(highlights, activeHighlightId).flatMap((highlight) => {
        const anchor = ownCellRangeAnchor(highlight.anchor);
        if (!anchor || (!sheets && anchor.sheet)) return [];
        const parsed = parseCellRange(anchor.range);
        if (!parsed) return [];
        return [sheets ? { highlight, parsed, sheet: anchor.sheet ?? parsed.sheet } : { highlight, parsed }];
      });
    }
  }

  /** After `super.updated()`. */
  updated(changed: PropertyValues, state: { kind: string; message?: () => string }): void {
    this.announcements.transition(
      'load',
      state.kind,
      state.message?.() ?? this.hooks.localize('loadingDocument'),
    );
    const sourceChanged = this.contentChanged(changed);
    if (sourceChanged || ['maxRows', 'maxColumns', 'maxBytes'].some(key => changed.has(key))) {
      this.hooks.schedule(() => { void this.hooks.load(!sourceChanged); });
    }
    if (this.newWindow) this.hooks.schedule(() => this.placeNewWindow(), 'columns');
    const list = this.host.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    if (list) list.scrollElement = this.pageView ?? this.scroller() ?? undefined;
    this.watchHeader();
    if (this.pendingResetEvent) {
      this.pendingResetEvent = false;
      this.search.emit();
    }
    const locale = this.hooks.locale();
    if (locale !== this.lastLocale) {
      this.lastLocale = locale;
      if (this.search.query) this.hooks.schedule(() => { void this.hooks.research(this.search.query); }, 'search');
    }
  }

  /** Matches and indexed text describe one loaded state. The query outlives a failed or released
   *  one, for `replaySearch()` to run against the content that loads next. */
  private retireSearchContent(state: { kind: string }): void {
    if (this.searchCorpus?.source !== state) this.searchCorpus = undefined;
    if (state.kind === 'loaded' || !this.search.matches.length) return;
    this.searchRetired = true;
    this.pendingResetEvent ||= this.host.isConnected;
    this.search.matches = [];
    this.search.exact = true;
    this.search.activeIndex = -1;
  }

  /** Searches host-supplied content again once it loads after its matches were retired. */
  replaySearch(): void {
    if (!this.searchRetired || !this.search.query) return;
    const { revision } = this.search;
    this.hooks.schedule(() => {
      // An `lr-load` listener may have searched or cleared the new content already.
      if (revision === this.search.revision) void this.hooks.research(this.search.query);
    }, 'search');
  }

  /** Whether other content is shown now; an input that another one supersedes changes nothing. */
  private contentChanged(changed: PropertyValues): boolean {
    return ['dataSource', 'src', 'rows', 'table', 'workbook'].some(key => this.reloads(changed, key));
  }

  private reloads(changed: PropertyValues, key: string): boolean {
    return changed.has(key) && this.hooks.supersededInputs?.().includes(key) !== true;
  }

  setActiveRow(key: number | ''): void {
    this.activeRowKey = key;
    this.hooks.repaint();
  }

  /** `rawRow` is 1-based, including the header row -- the addressing every `cell-range` anchor uses. */
  highlightsForRow(rawRow: number, sheet?: string): ResolvedCellHighlight[] {
    if (!this.highlights.length) return this.highlights;
    const key = `${sheet ?? ''}:${rawRow}`;
    let result = this.rowHighlights.get(key);
    if (!result) cacheBounded(this.rowHighlights, key, result = tableHighlightsForRow(this.highlights, rawRow, sheet));
    return result;
  }

  renderCell(
    text: string,
    colIndex: number,
    rowHighlights: ResolvedCellHighlight[],
    role: 'cell' | 'columnheader',
    part: 'cell' | 'header-cell',
    colorVar: string,
    activeHighlightId: string | null,
    columnCount: number,
    /** Column the ranges count for the first grid column. */
    startCol = 0,
  ): TemplateResult {
    // The frame already draws the table's inline-end edge, so the last column drops its divider.
    const place: StyleInfo = colIndex === columnCount - 1 ? { 'grid-column': `${colIndex + 1}`, '--_lr-table-column-divider': '0' } : { 'grid-column': `${colIndex + 1}` };
    if (!rowHighlights.length) return html`<div part=${part} role=${role} aria-colindex=${colIndex + 1} style=${styleMap(place)}>${bdi(text)}</div>`;
    let byColumn = this.columnHighlights.get(rowHighlights);
    if (!byColumn) { byColumn = new Map(); this.columnHighlights.set(rowHighlights, byColumn); }
    let colHighlights = byColumn.get(colIndex + startCol);
    if (!colHighlights) { colHighlights = tableHighlightsForColumn(rowHighlights, colIndex + startCol); byColumn.set(colIndex + startCol, colHighlights); }
    if (!colHighlights.length) return html`<div part=${part} role=${role} aria-colindex=${colIndex + 1} style=${styleMap(place)}>${bdi(text)}</div>`;
    const active = colHighlights.find((entry) => entry.highlight.id === activeHighlightId);
    const primary = active ?? colHighlights[0]!;
    const highlightLabel = normalizeLabel(primary.highlight.label);
    const accessibleLabel = highlightLabel
      ? this.hooks.localize('cellHighlightWithLabel', undefined, { value: text, label: highlightLabel })
      : this.hooks.localize('highlightWithLabel', undefined, { label: text });
    // The outer cell keeps its table role; the nested native button carries activation.
    return html`<div
      part="${part} cell-highlight"
      role=${role}
      aria-colindex=${colIndex + 1}
      ?data-active=${!!active}
      style=${styleMap(active ? { ...place, [colorVar]: 'var(--lr-color-warning, var(--lr-color-brand))' } : place)}
    >
      <button
        part="cell-highlight-action"
        type="button"
        aria-label=${accessibleLabel}
        @click=${() => this.hooks.emitActivate(primary.highlight.id)}
      >
        ${bdi(text)}
      </button>
    </div>`;
  }


  /** Afterwards the width, row height and allocation are all set. */
  private ensureGeometry(): void {
    if (this.geometryWidth !== undefined && this.rowHeightPx !== undefined) return;
    const view = this.host.ownerDocument.defaultView;
    const style = view?.getComputedStyle(this.host);
    const widthToken = style?.getPropertyValue('--lr-size-8rem').trim() || '8rem';
    const heightToken = style?.getPropertyValue('--lr-size-3rem').trim() || '3rem';
    // An unresolvable token keeps the 8rem default width, so the column window stays bounded.
    this.geometryWidth = Math.max(1, resolveCssTokenLength(widthToken, { host: this.host }) ?? 128);
    this.rowHeightPx = Math.max(1, resolveCssTokenLength(heightToken, { host: this.host }) ?? 48);
    if (this.hooks.pageScroll?.() && view) {
      const rect = this.host.getBoundingClientRect();
      const rtl = style?.direction === 'rtl';
      this.pageRtl = rtl;
      const leading = rtl ? view.innerWidth - rect.right : rect.left;
      this.geometryAllocation = Math.max(0, view.innerWidth - Math.max(0, leading));
      this.pageOffset = Math.max(0, -leading);
    } else {
      this.pageRtl = style ? style.direction === 'rtl' : undefined;
      this.geometryAllocation = this.host.clientWidth;
    }
  }

  rowHeight(): number {
    this.ensureGeometry();
    return this.rowHeightPx!;
  }

  /** Shared geometry bounds both header and body work to the visible inline range. */
  columnWindow(key: unknown, count: number, limit = count): { columns: number[]; style: StyleInfo } {
    this.ensureGeometry();
    const width = this.geometryWidth!;
    const allocation = this.geometryAllocation!;
    let window = this.windows.get(key);
    const offset = this.hooks.pageScroll?.() ? this.forcedPageOffset ?? this.pageOffset : window?.offset ?? 0;
    const { start, end } = columnRange(count, limit, offset, allocation, width);
    if (!window) this.newWindow = { key };
    if (!window || window.count !== count || window.width !== width || window.limit !== limit || window.start !== start || window.end !== end) {
      window = { start, end, count, width, limit, offset, columns: Array.from({ length: end - start }, (_, index) => start + index), style: count > 0
        ? { 'grid-template-columns': `repeat(${count},minmax(var(--lr-size-8rem),1fr))`, 'min-inline-size': `calc(${count} * var(--lr-size-8rem))` }
        // `repeat(0, ...)` is invalid CSS; a table without columns has no tracks.
        : { 'grid-template-columns': 'none', 'min-inline-size': '0' } };
      this.windows.set(key, window);
    }
    return window;
  }

  /** For a table that is about to render in another scrollport. */
  forgetColumns(key: unknown): void { this.windows.delete(key); }

  /** A window starts at the first column, but new content can be shown in a scrollport that stays scrolled. */
  private placeNewWindow(): void {
    const key = this.newWindow?.key;
    this.newWindow = undefined;
    const scroller = this.scroller();
    if (!scroller) return;
    this.scrollColumns(key, scroller);
  }

  /** The first observation of a new header reports its height, so no update has to measure it. */
  private watchHeader(): void {
    if (!this.resize) return;
    const header = this.scroller()?.querySelector<HTMLElement>('[part="header-row"]') ?? null;
    if (header === this.header) return;
    if (this.header) this.resize.unobserve(this.header);
    this.header = header;
    if (header) this.resize.observe(header);
    else this.clearHeader();
  }

  /** The list keeps this distance free, so a row never stops under the sticky header. */
  private clearHeader(scroller = this.scroller()): void {
    if (!scroller) return;
    const header = scroller.querySelector<HTMLElement>('[part="header-row"]');
    scroller.style.scrollPaddingBlockStart = `${header?.offsetHeight ?? 0}px`;
  }

  scrollColumns(key: unknown, target: HTMLElement): void {
    this.setColumnOffset(key, Math.abs(target.scrollLeft));
  }

  private setColumnOffset(key: unknown, offset: number): void {
    const window = this.windows.get(key);
    if (!window || window.offset === offset) return;
    window.offset = offset;
    const previous = window.columns;
    const next = this.columnWindow(key, window.count, window.limit);
    if (next.columns !== previous) this.hooks.repaint();
  }

  async showColumn(key: unknown, col: number, scroller: HTMLElement | null): Promise<void> {
    const window = this.windows.get(key);
    if (!window || !scroller) return;
    const start = col * window.width;
    if (this.hooks.pageScroll?.()) {
      if (col >= window.start && col < window.end) return;
      this.forcedPageOffset = start;
      this.setColumnOffset(key, start);
    } else {
      this.clearHeader(scroller);
      const left = Math.abs(scroller.scrollLeft);
      const next = Math.min(start, Math.max(left, start + window.width - scroller.clientWidth));
      const rtl = this.host.ownerDocument.defaultView?.getComputedStyle(this.host).direction === 'rtl';
      if (next !== left) scroller.scrollLeft = rtl ? -next : next;
      this.scrollColumns(key, scroller);
    }
    await this.host.updateComplete;
  }

  /** Changes renderer identity only when its cell output can change. */
  rowRenderer(key: unknown, inputs: readonly unknown[], render: (row: unknown, index: number) => TemplateResult): (row: unknown, index: number) => TemplateResult {
    const dependencies = [...inputs, this.highlights, this.hooks.locale(), this.hooks.localize('highlightWithLabel'), this.hooks.localize('cellHighlightWithLabel')];
    const existing = this.renderers.get(key);
    if (existing && dependencies.length === existing.inputs.length && dependencies.every((value, index) => value === existing.inputs[index])) return existing.render;
    const rows = new Map<number, { row: unknown; result: TemplateResult }>();
    const memo = (row: unknown, index: number): TemplateResult => {
      const existing = rows.get(index);
      if (existing && existing.row === row) return existing.result;
      const result = render(row, index);
      cacheBounded(rows, index, { row, result });
      return result;
    };
    this.renderers.set(key, { inputs: dependencies, render: memo });
    return memo;
  }

  /** Scrolls a header cell into view; resolves whether it exists. */
  revealCell(target: HTMLElement | undefined): boolean {
    this.scroll.reveal(target);
    return !!target;
  }

  scrollColumnIntoView(root: ParentNode, selector: string, col: number): Promise<void> {
    return this.scroll.scrollColumnIntoView(root.querySelector(selector) as (HTMLElement & { updateComplete?: Promise<unknown> }) | null, col);
  }

  /** Stores the query, collects bounded matches via `scan`, publishes them and jumps to the first. */
  async runSearch(
    query: string,
    loaded: boolean,
    scan: (visit: (text: string, match: M) => boolean) => void,
    source: unknown = scan,
  ): Promise<number> {
    // The published query is always a string; anything else is an empty search.
    query = typeof query === 'string' ? query : '';
    this.search.query = query;
    this.searchRetired = false;
    this.searchedSinceUpdate = true;
    const locale = this.hooks.locale();
    this.lastLocale = locale;
    const bounded = boundedViewerSearchQuery(query, locale);
    const matches: M[] = [];
    let exact = bounded.accepted;
    if (loaded && bounded.accepted && bounded.needle) {
      let corpus = this.searchCorpus;
      if (!corpus || corpus.source !== source || corpus.locale !== locale) {
        const budget = new ViewerSearchWorkBudget();
        const fields: { text: string | undefined; match: M }[] = [];
        scan((text, match) => {
          fields.push({ text: budget.prepare(text, locale), match });
          return budget.complete;
        });
        corpus = { source, locale, fields, exact: budget.complete };
        this.searchCorpus = corpus;
      }
      exact = corpus.exact;
      for (const field of corpus.fields) {
        if (!field.text?.includes(bounded.needle)) continue;
        if (matches.length === MAX_TABLE_SEARCH_MATCHES) { exact = false; break; }
        matches.push(field.match);
      }
    }
    if (!this.search.publish(matches, exact)) return 0;
    if (matches.length > 0) await this.jumpTo(matches[0]!);
    return matches.length;
  }

  async step(direction: 1 | -1): Promise<boolean> {
    this.searchedSinceUpdate = true;
    if (!this.search.step(direction)) return false;
    return (await this.jumpTo(this.search.matches[this.search.activeIndex]!)) !== false;
  }

  /** The jump ends with its search: replaced content, a clear and a newer search change the revision. */
  private jumpTo(match: M): Promise<unknown> {
    const { revision } = this.search;
    return this.hooks.jump(match, () => revision === this.search.revision);
  }

  clearSearch(): void {
    this.activeRowKey = '';
    this.search.clear();
  }
}

interface SourceSheet { readonly key: string; readonly name: string; readonly data: LyraTabularSource }
interface CellRectangle {
  readonly key: string;
  readonly channel: 'cells0' | 'cells1';
  readonly row: number;
  readonly rows: number;
  readonly column: number;
  readonly columns: number;
  readonly lease: SourceRequestLease;
  readonly source: LyraTabularSource;
  readonly promise: Promise<boolean>;
  settle(value: boolean): void;
  state: 'queued' | 'loading' | 'ready';
  values?: readonly (readonly string[])[];
  units: number;
}
/** Finite message vocabulary forwarded by the table source adapters. */
export const TABLE_VIEWER_SOURCE_MESSAGE_KEYS = {
  documentPreviewResourceTooLarge: 'documentPreviewResourceTooLarge',
  documentPreviewFailedToLoad: 'documentPreviewFailedToLoad',
  noData: 'noData',
  loadingDocument: 'loadingDocument',
  sourceSearchUnavailable: 'sourceSearchUnavailable',
} as const;

interface TabularSourceHooks {
  source(): LyraTabularSource | LyraWorkbookSource | undefined;
  cancelAnchor(): void;
  /** Ends the running jump for a search or another sheet; it then reports `found: false`. */
  yieldAnchor(): void;
  /** Gives a search or step that starts now its place in the order among anchor jumps. */
  beginSearch(): void;
  /** Lets the newest search or step move the table, unless a later jump already has. */
  claimForSearch(): boolean;
  readonly workbook: boolean;
  /** Renders the sheet tabs with `content` (the active sheet's table) inside the active panel. */
  renderSheetTabs?(names: readonly string[], active: number, select: (index: number) => void, content: TemplateResult): TemplateResult;
  header(): boolean;
  columnLimit(): number;
  locale(): string;
  localize(key: keyof typeof TABLE_VIEWER_SOURCE_MESSAGE_KEYS): string;
  repaint(): void;
  error(error: unknown): void;
  emitSearch(detail: LyraSearchChangeDetail): void;
  format?(value: LyraSourceCell): string;
  label(rows: number): string;
  colorVar: string;
  headerPart: 'cell' | 'header-cell';
  activeHighlight(): string | null;
  pageScroll?(): boolean;
  scrollContainer?(): HTMLElement | null;
}
type SourceTableChrome = Pick<TableViewerController<{ row: number; col: number }>, 'announcements' | 'columnWindow' | 'forgetColumns' | 'scrollColumns' | 'showColumn' | 'highlightsForRow' | 'renderCell' | 'rowRenderer' | 'revealCell' | 'invalidateGeometry' | 'rowHeight'>;

/** @internal */
export function formatTabularSourceCell(value: LyraSourceCell, locale: string): string {
  if (value == null) return '';
  if (typeof value === 'number' && Number.isFinite(value)) {
    return getPlainNumberFormat(locale, { maximumFractionDigits: 20 }).format(value);
  }
  return String(value);
}

/** Bounded rectangular access for the three scalar table viewers; logical rows remain indexed. */
export class TableViewerSourceController implements ReactiveController {
  private readonly authority: SourceRequestController<'cells0' | 'cells1' | 'search' | 'reveal'>;
  readonly searchState: ViewerSearchState<Array<{ sheetIndex: number; row: number; col: number }>>;
  private bound?: LyraTabularSource | LyraWorkbookSource;
  private revision?: string | number;
  private locale = '';
  private limit = 0;
  private dirty = true;
  private bindingIntent = 0;
  private sheetIntent = 0;
  private theme?: ThemeWatcher;
  private sheets: readonly SourceSheet[] = [];
  private sheetIndex = 0;
  private sheet?: SourceSheet;
  private sheetRevision?: string | number;
  private rows = 0;
  private columns = 0;
  private slots: CellRectangle[] = [];
  private physicalReads = 0;
  private epoch = 0;
  private paint = 0;
  private firstRow = 0;
  private visibleRows = 0;
  /** A reveal's target row while the list has not yet scrolled to it, plus the latest range the
   *  list reported in the meantime. A list mounted for a newly selected sheet first reports its
   *  initial rows; honoring that would drop the reveal's window and read it again afterwards. */
  private revealWindow: { row: number; range?: { row: number; visible: number } } | undefined;
  private windowIntent = 0;
  private activeRow: number | '' = '';
  private windowColumns: readonly number[] = [];
  private labels: readonly LyraTabularColumn[] = [];
  private columnStart = 0;
  private labelUnits = 0;
  private failure?: unknown;
  private loaded = false;
  private pendingPaint = false;
  private sourceRows = this.makeRows();
  private searchable = false;
  private searchRunning = false;
  private queuedSearch?: () => Promise<void>;
  private searchIntent = 0;

  constructor(private readonly host: TableViewerHost, private readonly chrome: SourceTableChrome, private readonly hooks: TabularSourceHooks) {
    this.searchState = new ViewerSearchState(() => [], detail => hooks.emitSearch(detail), () => hooks.repaint());
    this.authority = new SourceRequestController(host, { channels: ['cells0', 'cells1', 'search', 'reveal'], onReset: () => this.reset() });
    host.addController(this);
  }

  get enabled(): boolean { return this.hooks.source() !== undefined; }
  get busy(): boolean { return this.enabled && !this.failure && this.slots.some(slot => slot.state !== 'ready'); }
  private makeRows() {
    return { count: this.rows, itemAt: (index: number) => index, keyAt: (index: number) => index,
      indexOfKey: (key: string | number) => typeof key === 'number' && Number.isSafeInteger(key) && key >= 0 && key < this.rows ? key : -1 };
  }
  private notify(): void {
    if (this.pendingPaint) return;
    this.pendingPaint = true;
    const document = this.host.ownerDocument;
    queueMicrotask(() => { this.pendingPaint = false; if (this.host.isConnected && this.host.ownerDocument === document) this.hooks.repaint(); });
  }
  private reset(): void {
    this.epoch++;
    this.searchIntent++;
    this.dirty = true;
    for (const slot of this.slots) slot.settle(false);
    this.slots = [];
    this.windowColumns = [];
    this.labels = [];
    this.labelUnits = 0;
    this.failure = undefined;
    this.loaded = false;
    this.firstRow = 0; this.visibleRows = 0; this.revealWindow = undefined;
    this.paint++;
    this.queuedSearch = undefined;
    this.notify();
  }
  /** Called synchronously for assignment, same-source rebind and public unnamed refresh. */
  refresh(): void {
    this.bindingIntent++;
    // A jump asked before the first source waits for it.
    if (this.bound !== undefined) this.hooks.cancelAnchor();
    this.authority.refresh();
  }
  hostConnected(): void { this.dirty = true; this.notify(); }
  hostDisconnected(): void { this.dirty = true; }
  adopted(): void { this.hooks.cancelAnchor(); this.authority.adopted(); }

  update(): void {
    const source = this.hooks.source();
    const intent = this.bindingIntent;
    const locale = this.hooks.locale();
    const limit = this.hooks.columnLimit();
    if (source === this.bound && this.failure && !this.dirty && locale === this.locale && limit === this.limit) return;
    try {
      const revision = source === undefined ? undefined : sourceRevision(source.revision);
      if (source === this.bound && revision === this.revision && locale === this.locale && limit === this.limit && !this.dirty) return;
      if (source !== this.hooks.source() || intent !== this.bindingIntent) return;
      if (source === this.bound && revision !== this.revision) this.hooks.cancelAnchor();
      this.authority.setSource(source, revision);
      if (source !== this.hooks.source() || intent !== this.bindingIntent) return;
      if (source === this.bound && revision === this.revision && (locale !== this.locale || limit !== this.limit)) this.authority.refresh();
      const epoch = this.epoch;
      const openSheet = source === this.bound && revision === this.revision ? this.sheet?.key : undefined;
      this.bound = source; this.revision = revision; this.locale = locale; this.limit = limit;
      this.dirty = false; this.failure = undefined; this.firstRow = 0; this.revealWindow = undefined; this.activeRow = '';
      if (this.searchState.dirty) this.searchState.clear();
      if (source === undefined) {
        if (this.theme) { this.theme.hostDisconnected(); this.host.removeController(this.theme); this.theme = undefined; }
        this.sheets = []; this.sheet = undefined; return;
      }
      this.theme ??= new ThemeWatcher(this.host, () => { this.chrome.invalidateGeometry(); this.notify(); });
      let sheets: SourceSheet[];
      if (this.hooks.workbook) {
        const raw = (source as LyraWorkbookSource).sheets;
        if (!Array.isArray(raw)) throw new TypeError('Invalid source sheets');
        if (raw.length > 256) throw new LyraResourceLimitError();
        const keys = new Set<string>(), names = new Set<string>();
        sheets = [];
        for (let index = 0; index < raw.length; index++) {
          // Each descriptor field is read once, so an accessor cannot answer validation and use differently.
          const entry: unknown = raw[index];
          if (!entry || typeof entry !== 'object') throw new TypeError('Invalid source sheet');
          const { key, name, data } = entry as { key: unknown; name: unknown; data: unknown };
          if (typeof key !== 'string' || !key || typeof name !== 'string' || !name || keys.has(key) || names.has(name)) throw new TypeError('Invalid source sheet');
          if (key.length > 65536 || name.length > 65536) throw new LyraResourceLimitError();
          keys.add(key); names.add(name);
          sheets.push(Object.freeze({ key, name, data: data as LyraTabularSource }));
        }
      } else sheets = [{ key: '', name: '', data: source as LyraTabularSource }];
      if (!this.current(epoch)) return;
      // The tabs bring a panel with its own scrollport, and take it away again.
      if ((sheets.length > 1) !== (this.sheets.length > 1)) this.chrome.forgetColumns(this);
      this.sheets = Object.freeze(sheets);
      this.selectSheet(Math.max(0, sheets.findIndex(sheet => sheet.key === openSheet)));
    } catch (error) {
      if (this.hooks.source() !== source) return;
      this.bound = source; this.locale = locale; this.limit = limit; this.dirty = false;
      this.fail(error);
    }
  }

  private failureMessage(error: unknown): string {
    return this.hooks.localize(isResourceLimitError(error) ? 'documentPreviewResourceTooLarge' : 'documentPreviewFailedToLoad');
  }
  private current(epoch: number): boolean { return epoch === this.epoch && this.hooks.source() === this.bound && this.host.isConnected; }
  private fail(error: unknown): void {
    error = sourceFailure(error);
    if (this.failure === error) return;
    this.failure = error;
    this.chrome.forgetColumns(this);
    if (this.host.hasUpdated) {
      this.chrome.announcements.announceAssertive(this.failureMessage(error));
    }
    this.hooks.error(error);
    this.notify();
  }
  private selectSheet(index: number): boolean {
    const intent = ++this.sheetIntent, epoch = this.epoch;
    const current = () => intent === this.sheetIntent && this.current(epoch);
    for (const channel of ['cells0', 'cells1', 'reveal'] as const) {
      this.authority.invalidate(channel);
      if (!current()) return false;
    }
    for (const slot of this.slots) slot.settle(false);
    this.slots = []; this.windowColumns = []; this.labels = []; this.labelUnits = 0;
    this.firstRow = 0; this.visibleRows = 0; this.revealWindow = undefined; this.activeRow = '';
    // Switching sheets or returning from an empty sheet mounts a new scrollport.
    if (index !== this.sheetIndex || !this.columns) this.chrome.forgetColumns(this);
    this.sheetIndex = index;
    this.sheet = this.sheets[index]; this.paint++;
    if (!this.sheet) { this.rows = this.columns = 0; this.sourceRows = this.makeRows(); return true; }
    const data = this.sheet.data;
    try {
      const revision = sourceRevision(data.revision); if (!current()) return false;
      const rows = sourceCount(data.rowCount); if (!current()) return false;
      const columns = sourceCount(data.columnCount); if (!current()) return false;
      if (rows >= Number.MAX_SAFE_INTEGER || columns > this.limit) throw new LyraResourceLimitError();
      const columnAt = data.columnAt; if (!current()) return false;
      const cellAt = data.cellAt; if (!current()) return false;
      const readCells = data.readCells; if (!current()) return false;
      if (typeof columnAt !== 'function' || (typeof cellAt === 'function') === (typeof readCells === 'function')) throw new TypeError('Invalid cell source');
      // Read once per binding: a repaint runs no provider code that could replace what it paints.
      const search = this.hooks.workbook ? (this.bound as LyraWorkbookSource).search : data.search; if (!current()) return false;
      this.searchable = typeof search === 'function';
      this.sheetRevision = revision; this.rows = rows; this.columns = columns;
      this.sourceRows = this.makeRows(); this.loaded = true;
      this.host.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'))?.scrollToIndex(0, { align: 'start', behavior: 'auto' });
      return current();
    } catch (error) {
      if (current()) throw error;
      return false;
    }
  }

  private scalar(value: unknown): string {
    if (value !== undefined && value !== null && typeof value !== 'string' && typeof value !== 'boolean' && (typeof value !== 'number' || !Number.isFinite(value))) throw new TypeError('Invalid source cell');
    const text = this.hooks.format ? this.hooks.format(value as LyraSourceCell) : formatTabularSourceCell(value as LyraSourceCell, this.hooks.locale());
    if (text.length > 65536) throw new LyraResourceLimitError();
    return text;
  }
  private prepareColumns(columns: readonly number[]): void {
    if (this.windowColumns === columns || !this.sheet) return;
    // Host-level window caches are cleared on geometry or state changes that leave this sheet's
    // contiguous range intact; keep the labels already read instead of reading every header again.
    if (columns.length && columns.length === this.windowColumns.length && columns[0] === this.windowColumns[0]) {
      this.windowColumns = columns;
      return;
    }
    const epoch = this.epoch, sheet = this.sheet, intent = this.sheetIntent;
    const current = () => this.current(epoch) && this.sheet === sheet && this.sheetIntent === intent;
    const labels: LyraTabularColumn[] = [];
    let units = 0;
    for (const index of columns) {
      const column = sheet.data.columnAt(index);
      if (!current()) return;
      if (!column) throw new TypeError('Invalid source column');
      const key = column.key; if (!current()) return;
      const label = column.label; if (!current()) return;
      if (typeof key !== 'string' || !key || typeof label !== 'string') throw new TypeError('Invalid source column');
      if (key.length > 65536 || label.length > 65536) throw new LyraResourceLimitError();
      units += key.length + label.length;
      if (units > 2000000) throw new LyraResourceLimitError();
      labels.push(Object.freeze({ key, label }));
    }
    this.labels = labels; this.labelUnits = units; this.windowColumns = columns; this.columnStart = columns[0] ?? 0;
    this.paint++;
    this.requestWindow();
  }
  private requestWindow(): void {
    if (!this.sheet || !this.loaded || !this.windowColumns.length || !this.rows || this.failure) return;
    const epoch = this.epoch, intent = ++this.windowIntent;
    const maximum = Math.min(500, Math.floor(10000 / this.windowColumns.length));
    const first = Math.min(this.firstRow, this.rows - 1);
    const demand = Math.min(this.rows - first, this.visibleRows + 12);
    const block = Math.min(maximum, Math.max(64, demand));
    if (demand > maximum * 2) { this.fail(new LyraResourceLimitError()); return; }
    const aligned = Math.floor(first / block) * block;
    const row = first - aligned + demand <= block * 2 ? aligned : first;
    const starts = row + block < this.rows ? [row, row + block] : [row];
    const keys = starts.map(start => `${this.sheetIndex}:${start}:${block}:${this.columnStart}:${this.windowColumns.length}`);
    const previous = this.slots;
    this.slots = previous.filter(slot => keys.includes(slot.key));
    for (const slot of previous) if (!this.slots.includes(slot)) {
      slot.settle(false); this.authority.invalidate(slot.channel);
      if (!this.current(epoch) || intent !== this.windowIntent) return;
    }
    for (let index = 0; index < starts.length; index++) {
      if (this.slots.some(slot => slot.key === keys[index])) continue;
      const channel = this.slots.some(slot => slot.channel === 'cells0') ? 'cells1' : 'cells0';
      const lease = this.authority.begin(channel, this.locale);
      if (!lease || !this.current(epoch) || intent !== this.windowIntent) return;
      let settle!: (value: boolean) => void;
      const promise = new Promise<boolean>(resolve => { settle = resolve; });
      const slot: CellRectangle = { key: keys[index]!, channel, row: starts[index]!, rows: Math.min(block, this.rows - starts[index]!), column: this.columnStart,
        columns: this.windowColumns.length, lease, source: this.sheet.data, promise, settle, state: 'queued', units: 0 };
      lease.context.signal.addEventListener('abort', () => slot.settle(false), { once: true });
      this.slots.push(slot);
    }
    this.paint++;
    queueMicrotask(() => this.pump());
  }
  private pump(): void {
    while (this.physicalReads < 2) {
      const slot = this.slots.find(value => value.state === 'queued' && value.lease.isCurrent());
      if (!slot) return;
      slot.state = 'loading'; this.physicalReads++;
      void this.read(slot);
    }
  }
  private async read(slot: CellRectangle): Promise<void> {
    try {
      const source = slot.source;
      const result = source.readCells
        ? await source.readCells(Object.freeze({ ...slot.lease.context, revision: this.sheetRevision!, row: slot.row, rowCount: slot.rows, column: slot.column, columnCount: slot.columns }))
        : undefined;
      if (!slot.lease.isCurrent() || !this.slots.includes(slot)) return;
      if (result !== undefined && (!Array.isArray(result) || result.length !== slot.rows)) throw new TypeError('Invalid source rectangle');
      const values: string[][] = [];
      let units = this.labelUnits + this.slots.reduce((sum, other) => sum + (other === slot ? 0 : other.units), 0);
      const initialUnits = units;
      for (let row = 0; row < slot.rows; row++) {
        const input = result?.[row];
        if (result !== undefined && (!Array.isArray(input) || input.length !== slot.columns)) throw new TypeError('Invalid source rectangle row');
        const cells: string[] = [];
        for (let col = 0; col < slot.columns; col++) {
          const value = result !== undefined ? input![col] : source.cellAt!(slot.row + row, slot.column + col);
          if (!slot.lease.isCurrent() || !this.slots.includes(slot)) return;
          const text = this.scalar(value); units += text.length;
          if (units > 2000000) throw new LyraResourceLimitError();
          cells.push(text);
        }
        values.push(cells);
      }
      slot.values = values; slot.units = units - initialUnits; slot.state = 'ready'; slot.settle(true); this.paint++; this.notify();
    } catch (error) { if (slot.lease.isCurrent() && this.slots.includes(slot)) this.fail(error); slot.settle(false); }
    finally { this.physicalReads--; this.pump(); }
  }

  scrollColumns(target: HTMLElement): void { this.chrome.scrollColumns(this, target); }

  private onRange = (event: CustomEvent<LyraVirtualListRange>): void => {
    event.stopPropagation();
    if (!this.loaded || (event.currentTarget as LyraVirtualList).source !== this.sourceRows) return;
    const start = Math.min(this.rows, event.detail.start);
    const row = Math.max(0, start - 6);
    const visible = Math.max(0, Math.min(this.rows, event.detail.end) - start);
    const reveal = this.revealWindow;
    if (reveal) {
      if (reveal.row < start || reveal.row >= Math.max(start + 1, event.detail.end)) { reveal.range = { row, visible }; return; }
      this.revealWindow = undefined;
    }
    if (row === this.firstRow && visible === this.visibleRows) return;
    this.visibleRows = visible; this.firstRow = row; this.requestWindow(); this.notify();
  };
  private row(index: number, style: StyleInfo, height: number): TemplateResult {
    const slot = this.slots.find(value => index >= value.row && index < value.row + value.rows && value.state === 'ready');
    const rawRow = index + 1 + Number(this.hooks.header());
    const highlights = this.chrome.highlightsForRow(rawRow, this.hooks.workbook ? this.sheet?.name : undefined);
    return html`<div part="data-row" role="presentation" style=${styleMap({ ...style, height: `${height}px`, overflow: 'hidden' })}>
      ${this.windowColumns.map((column, position) => this.chrome.renderCell(slot?.values?.[index - slot.row]?.[position] ?? '', column, highlights,
        'cell', 'cell', this.hooks.colorVar, this.hooks.activeHighlight(), this.columns))}
    </div>`;
  }
  /** `content` under the tabs of a workbook with several sheets. */
  private withSheetTabs(content: TemplateResult): TemplateResult {
    if (!this.hooks.workbook || this.sheets.length < 2) return content;
    return this.hooks.renderSheetTabs?.(this.sheets.map(sheet => sheet.name), this.sheetIndex, index => {
      if (Number.isInteger(index) && index >= 0 && index < this.sheets.length && index !== this.sheetIndex) {
        this.hooks.yieldAnchor();
        try { if (this.selectSheet(index)) this.notify(); } catch (error) { this.fail(error); }
      }
    }, content) ?? content;
  }
  render(): TemplateResult {
    if (this.failure) return html`<div part="error">${this.failureMessage(this.failure)}</div>`;
    const empty = html`<p class="empty-note">${this.hooks.localize('noData')}</p>`;
    if (!this.loaded || !this.sheet) return empty;
    if (!this.columns) return this.withSheetTabs(empty);
    const epoch = this.epoch, intent = this.sheetIntent;
    const current = () => this.current(epoch) && this.sheetIntent === intent;
    try {
      const window = this.chrome.columnWindow(this, this.columns, 100);
      this.prepareColumns(window.columns);
      if (!current()) return html``;
      if (this.failure) return html`<div part="error">${this.failureMessage(this.failure)}</div>`;
      const height = this.chrome.rowHeight();
      const header = this.hooks.header();
      const content = html`
        ${this.busy ? html`<p part="spinner" class="empty-note">${this.hooks.localize('loadingDocument')}</p>` : nothing}
        ${!this.searchable ? html`<p part="search-status" class="empty-note">${this.hooks.localize('sourceSearchUnavailable')}</p>` : nothing}
        <div part=${this.hooks.headerPart === 'header-cell' ? 'table' : 'sheet'} role="table" aria-label=${this.hooks.workbook ? normalizeLabel(this.sheet.name) ?? this.hooks.label(this.rows) : this.hooks.label(this.rows)} aria-rowcount=${this.rows + Number(header)} aria-colcount=${this.columns}
          @scroll=${(event: Event) => { this.chrome.scrollColumns(this, event.currentTarget as HTMLElement); }}>
          ${header ? html`<div part="header-row" role="row" aria-rowindex="1" style=${styleMap(window.style)}>${this.labels.map((column, index) => this.chrome.renderCell(column.label, this.columnStart + index,
            this.chrome.highlightsForRow(1, this.hooks.workbook ? this.sheet?.name : undefined), 'columnheader', this.hooks.headerPart, this.hooks.colorVar, this.hooks.activeHighlight(), this.columns))}</div>` : nothing}
          <lr-virtual-list part=${this.hooks.headerPart === 'header-cell' ? nothing : 'rows'} style=${styleMap({ 'min-inline-size': window.style['min-inline-size'] })} exportparts="data-row:data-row, cell:cell, cell-highlight:cell-highlight, cell-highlight-action:cell-highlight-action"
            .source=${this.sourceRows} .rowHeight=${height} .renderItem=${this.chrome.rowRenderer(this, [this.paint, window.columns, height, header, this.hooks.activeHighlight()], (_row, index) => this.row(index, window.style, height))}
            .activeItemId=${this.activeRow} item-role="row" .rowIndexOffset=${Number(header)}
            @lr-visible-range-change=${this.onRange} @lr-virtual-scroll=${(event: Event) => event.stopPropagation()} @lr-load-more=${(event: Event) => event.stopPropagation()}
          ></lr-virtual-list>
        </div>`;
      return this.withSheetTabs(content);
    } catch (error) {
      if (!current()) return html``;
      this.fail(error);
      return html`<div part="error">${this.failureMessage(error)}</div>`;
    }
  }

  async revealAnchor(target: LyraAnchor, wanted: () => boolean): Promise<boolean> {
    const anchor = ownCellRangeAnchor(target);
    if (!anchor) return false;
    const range = parseCellRange(anchor.range);
    if (!range) return false;
    const name = anchor.sheet ?? range.sheet;
    if (!this.hooks.workbook && name) return false;
    const index = name ? this.sheets.findIndex(sheet => sheet.name === name) : this.sheetIndex;
    return this.reveal(index, range.startRow - Number(this.hooks.header()), range.startCol, wanted);
  }
  private async reveal(sheetIndex: number, row: number, column: number, wanted = (): boolean => true): Promise<boolean> {
    if (this.failure || sheetIndex < 0 || sheetIndex >= this.sheets.length) return false;
    if (sheetIndex !== this.sheetIndex) { try { if (!this.selectSheet(sheetIndex)) return false; this.notify(); } catch (error) { this.fail(error); return false; } }
    if (!Number.isSafeInteger(row) || row < (this.hooks.header() ? -1 : 0) || row >= this.rows || !Number.isSafeInteger(column) || column < 0 || column >= this.columns) return false;
    if (!wanted()) return false;
    const lease = this.authority.begin('reveal', this.locale);
    if (!lease) return false;
    const isCurrent = (): boolean => lease.isCurrent() && wanted();
    // Render the selected sheet now: a microtask-deferred repaint would let the awaits below settle
    // against the outgoing sheet's DOM.
    this.hooks.repaint();
    await this.host.updateComplete;
    if (!isCurrent()) return false;
    await this.chrome.showColumn(this, column, this.hooks.scrollContainer?.() ?? this.host.shadowRoot?.querySelector('[part="sheet"]') ?? null);
    if (!isCurrent()) return false;
    if (row < 0) return this.chrome.revealCell(this.host.shadowRoot?.querySelector(`[part="header-row"] [aria-colindex="${column + 1}"]`) as HTMLElement | undefined);
    const previousRow = this.firstRow, sheet = this.sheet, epoch = this.epoch;
    const pending: { row: number; range?: { row: number; visible: number } } = { row };
    this.revealWindow = pending;
    this.firstRow = row; this.activeRow = row; this.requestWindow(); this.hooks.repaint();
    // Until the list scrolls, its range events still describe the old rows; a reveal retired in
    // between must hand the window back to them or the visible rows stay blank.
    const abandon = (): false => {
      const deferred = pending.range;
      if (this.revealWindow === pending) this.revealWindow = undefined;
      if (this.firstRow === row && this.sheet === sheet && this.current(epoch)) {
        if (deferred) { this.firstRow = deferred.row; this.visibleRows = deferred.visible; } else this.firstRow = previousRow;
        this.requestWindow(); this.notify();
      }
      return false;
    };
    await this.host.updateComplete;
    if (!isCurrent()) return abandon();
    const list = this.host.shadowRoot?.querySelector<LyraVirtualList>(tag('virtual-list'));
    if (!list) return abandon();
    list.scrollToIndex(row, { align: 'start', behavior: 'auto' });
    await list.updateComplete;
    // The list has scrolled; from here its range events describe the revealed rows.
    if (this.revealWindow === pending) this.revealWindow = undefined;
    if (!isCurrent()) return false;
    const slot = this.slots.find(value => row >= value.row && row < value.row + value.rows && column >= value.column && column < value.column + value.columns);
    if (!slot || !(await slot.promise) || !isCurrent()) return false;
    await this.host.updateComplete; await list.updateComplete;
    if (!isCurrent()) return false;
    const target = list.shadowRoot?.querySelector(`[data-row-index="${row}"] [aria-colindex="${column + 1}"]`) as HTMLElement | undefined;
    return this.chrome.revealCell(target) && isCurrent();
  }

  private beginSearchChange(keepJump = false): number | undefined {
    const intent = ++this.searchIntent;
    if (!keepJump) this.hooks.yieldAnchor();
    // Abort callbacks can synchronously start a newer search or clear operation.
    for (const channel of ['search', 'reveal'] as const) {
      if (intent !== this.searchIntent) return undefined;
      this.authority.invalidate(channel);
    }
    return intent === this.searchIntent ? intent : undefined;
  }

  async search(query: string): Promise<number> {
    // A source assigned in the same task is bound before the search reads it.
    this.update();
    const intent = this.beginSearchChange();
    if (intent === undefined) return 0;
    this.hooks.beginSearch();
    query = typeof query === 'string' ? query : '';
    this.searchState.query = query;
    const bounded = boundedViewerSearchQuery(query, this.locale);
    if (!bounded.needle || !bounded.accepted) { this.searchState.publish([], bounded.accepted); return 0; }
    const source = this.bound;
    const search = this.hooks.workbook ? (source as LyraWorkbookSource | undefined)?.search : this.sheet?.data.search;
    if (intent !== this.searchIntent) return 0;
    if (!source || !search || this.failure) { this.searchState.publish([], false); return 0; }
    const lease = this.authority.begin('search', this.locale);
    if (!lease) return 0;
    return new Promise<number>(resolve => {
      lease.context.signal.addEventListener('abort', () => resolve(0), { once: true });
      const run = async (): Promise<void> => {
        if (!lease.isCurrent()) { resolve(0); return; }
        this.searchRunning = true;
        try {
          const result = await (search as (request: object) => Promise<LyraSourceSearchResult<LyraTabularHit | LyraWorkbookHit>>).call(source, Object.freeze({ ...lease.context, query, limit: MAX_TABLE_SEARCH_MATCHES }));
          if (!lease.isCurrent()) return;
          if (!result || !Array.isArray(result.hits) || result.hits.length > MAX_TABLE_SEARCH_MATCHES || typeof result.exhaustive !== 'boolean' || (result.total !== null && sourceCount(result.total) < result.hits.length)) throw new TypeError('Invalid source search result');
          if (result.exhaustive && result.total !== null && result.total !== result.hits.length) throw new TypeError('Inconsistent source search total');
          let exact = result.exhaustive;
          const hits: Array<{ sheetIndex: number; row: number; col: number }> = [];
          for (const hit of result.hits) {
            const index = this.hooks.workbook ? this.sheets.findIndex(sheet => sheet.key === (hit as LyraWorkbookHit).sheetKey) : 0;
            if (index < 0 || !Number.isSafeInteger(hit.row) || hit.row < -1 || !Number.isSafeInteger(hit.column) || hit.column < 0) throw new TypeError('Invalid source search hit');
            const data = this.sheets[index]!.data;
            if (hit.row >= sourceCount(data.rowCount) || hit.column >= sourceCount(data.columnCount) || hit.column >= this.limit) throw new TypeError('Source search hit is out of bounds');
            if (!lease.isCurrent()) return;
            if (hit.row === -1 && !this.hooks.header()) { exact = false; continue; }
            hits.push({ sheetIndex: index, row: hit.row, col: hit.column });
          }
          if (!lease.isCurrent()) return;
          if (!this.searchState.publish(hits, exact) || !lease.isCurrent()) { resolve(0); return; }
          if (hits.length && this.hooks.claimForSearch()) await this.reveal(hits[0]!.sheetIndex, hits[0]!.row, hits[0]!.col);
          if (lease.isCurrent()) resolve(hits.length);
        } catch (error) { if (lease.isCurrent()) { this.fail(error); this.searchState.publish([], false); resolve(0); } }
        finally {
          // A superseded run settles too; a settled promise ignores this.
          resolve(0);
          this.searchRunning = false; const next = this.queuedSearch; this.queuedSearch = undefined; if (next) void next();
        }
      };
      if (this.searchRunning) this.queuedSearch = run; else void run();
    });
  }
  async step(direction: 1 | -1): Promise<boolean> {
    const intent = this.searchIntent;
    if (!this.searchState.step(direction) || intent !== this.searchIntent) return false;
    const hit = this.searchState.matches[this.searchState.activeIndex]!;
    return this.hooks.claimForSearch() && this.reveal(hit.sheetIndex, hit.row, hit.col);
  }
  /** With `keepJump`, a running anchor jump tries again in the changed table. */
  clearSearch(keepJump = false): void {
    if (this.beginSearchChange(keepJump) === undefined) return;
    this.activeRow = ''; this.searchState.clear(); this.notify();
  }
}
