import type { NavigationRequest } from '../../../internal/navigation-intent.js';
import { invalidateLyraLocaleCache } from '../../../internal/localization-runtime.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { sanitizePercentRect, type SafePercentRect } from '../../../internal/safe-css.js';
import { prioritizedHighlightCandidates } from '../../../internal/anchor-target-base.js';
import { rangeFromTextQuoteMatch, rangesFromTextQuoteMatches, type TextQuoteMatch } from '../../../internal/text-quote.js';
import { normalizeQuoteText, TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import type { TextQuoteWorkBudget } from '../../../internal/text-quote-index.js';
import type { LyraHighlightLayer, HighlightLayerItem } from '../highlight-layer/highlight-layer.class.js';
import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import { boundedViewerSearchQuery, VIEWER_SEARCH_MATCH_LIMIT, VIEWER_PAINTED_HIGHLIGHT_LIMIT } from '../viewer-search-limits.js';
import type { ViewerSearchState } from '../../../internal/viewer-search.js';
import { wrapTextRangeInMarks, unwrapTextMark, type TextMarkPaintBudget } from '../../../internal/text-highlights.js';
import type { PdfDocumentApi } from './pdf-loader.js';
import type { PdfPageText, PdfPageTextIndex } from './pdf-page-text.js';
import { virtualListScrollContainer, type PdfPages } from './pdf-page-renderer.js';
import { PdfPageRefs } from './pdf-page-refs.js';

const MAX_PAINTED_SEARCH_MATCHES = 200;
const MAX_PAINTED_SEARCH_MARKS = 200;
const MAX_HIGHLIGHT_RESOLUTION_ATTEMPTS = 1_000;
const MAX_HIGHLIGHT_RECTS = 1_000;
const MAX_SEARCH_PAGES = 1_000;

interface PdfHighlightPaintBudget {
  readonly work: TextQuoteWorkBudget;
  remainingResolutionAttempts: number;
  remainingItems: number;
  remainingRects: number;
}

/** One `search()` match in the shared normalized text-quote coordinate space. */
export interface PdfSearchMatch {
  page: number;
  start: number;
  length: number;
}

/** Search ranges start in a mounted text layer's text nodes, which always have an owner document. */
function wrapPdfSearchRange(range: Range, part: string, budget: TextMarkPaintBudget): HTMLElement[] {
  return wrapTextRangeInMarks(range, range.startContainer.ownerDocument!, budget, (mark) => mark.setAttribute('part', part));
}

interface SearchHost extends HTMLElement {
  readonly page: number;
  readonly highlights: readonly LyraHighlight[];
  readonly activeHighlightId: string | null;
  readonly updateComplete: Promise<boolean>;
  requestUpdate(): void;
  getPageText(page: number): Promise<string>;
}

/** Coordinates navigation and painting against the same normalized text and mounted page surfaces. */
export class PdfSearch {
  constructor(
    private readonly host: SearchHost,
    private readonly pages: PdfPages,
    private readonly text: PdfPageText,
    private readonly state: ViewerSearchState<PdfSearchMatch[]>,
    private readonly navigate: (page: number) => void,
  ) {}

  readonly highlights = new Map<number, HighlightLayerItem[]>();
  /** The counts of the last pass on the mounted pages, while a limit ended it early. */
  highlightsCut?: { readonly shown: number; readonly total: number } | undefined;
  readonly #layers = new Map<number, LyraHighlightLayer>();
  #generation = 0;
  private anchorGeneration = 0;

  cancelAnchor(): void {
    this.anchorGeneration++;
  }

  async applyAnchor(anchor: LyraAnchor, request = this.pages.navigation.begin()): Promise<boolean> {
    const ready = this.host.isConnected ? this.pages.currentDocument() : undefined;
    if (!ready) return false;
    const doc = ready.doc;
    const operation = this.anchorGeneration;
    switch (anchor.kind) {
      case 'page': {
        if (
          !Number.isInteger(anchor.page)
          || anchor.page < 1
          || anchor.page > ready.pageCount
          || !this.#isCurrentAnchor(operation, doc, request)
          || !request.claim()
        ) return false;
        if (this.host.page !== anchor.page) this.navigate(anchor.page);
        await this.host.updateComplete;
        return this.#isCurrentAnchor(operation, doc, request) && this.pages.canvases.has(anchor.page);
      }
      case 'text-quote':
        return this.applyTextQuoteAnchor(anchor, operation, doc, ready.pageCount, request);
      case 'region':
        return this.#applyRegionAnchor(anchor, operation, doc, request);
      default:
        return false;
    }
  }

  #isCurrentAnchor(operation: number, doc: PdfDocumentApi, request: NavigationRequest): boolean {
    // The current source, not merely a ready state: a source assigned in this task has retired
    // `doc` before the update that starts its replacement runs.
    return (
      request.current
      && operation === this.anchorGeneration
      && this.host.isConnected
      && this.pages.currentDocument()?.doc === doc
    );
  }

  *#pageSearchOrder(hint: number | undefined, pageCount: number): Generator<number> {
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
    pageCount: number,
    request = this.pages.navigation.begin(),
  ): Promise<boolean> {
    if (
      anchor.quote.length > TEXT_QUOTE_LIMITS.maxQueryCodeUnits
      || (anchor.prefix?.length ?? 0) > TEXT_QUOTE_LIMITS.maxQueryCodeUnits
      || (anchor.suffix?.length ?? 0) > TEXT_QUOTE_LIMITS.maxQueryCodeUnits
    ) return false;
    const quote = normalizeQuoteText(anchor.quote);
    if (!quote) return false;
    const order = this.#pageSearchOrder(anchor.page, pageCount);
    let matchedPage: number | undefined;
    let inspectedPages = 0;
    let remainingCorpus = TEXT_QUOTE_LIMITS.maxCorpusCodeUnits;
    let remainingNormalizationWork = TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits;
    const workBudget: TextQuoteWorkBudget = {
      remainingCodeUnits: TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits,
    };
    const current = (): boolean => this.#isCurrentAnchor(operation, doc, request);
    // All pages share half of the time, because the text of a page may never arrive. The other half is
    // for looking again, also at a page that became ready while the scan waited for another one.
    const scanUntil = Date.now() + this.pages.jumpTimeout() / 2;
    const late: number[] = [];
    for (const pageNumber of order) {
      if (
        inspectedPages++ >= MAX_SEARCH_PAGES
        || remainingCorpus <= 0
        || remainingNormalizationWork <= 0
        || workBudget.remainingCodeUnits <= 0
      ) break;
      // Prefer the visible text. A second peer stream may never resume.
      let pageIndex = this.text.mountedIndex(pageNumber);
      if (!pageIndex) {
        let text: string;
        try {
          text = await this.host.getPageText(pageNumber);
        } catch {
          if (!this.#isCurrentAnchor(operation, doc, request)) return false;
          continue;
        }
        if (!this.#isCurrentAnchor(operation, doc, request)) return false;
        pageIndex = this.text.rawIndex(
          pageNumber,
          text,
          remainingCorpus,
          remainingNormalizationWork,
        );
        remainingCorpus -= pageIndex.scope.text.length;
        remainingNormalizationWork -= pageIndex.sourceWorkCodeUnits;
      }
      if (!this.#isCurrentAnchor(operation, doc, request)) return false;
      let found = pageIndex.index.resolve(anchor, workBudget) !== null;
      if (!found && this.pages.textPending(pageNumber)) {
        // The quote can still arrive with the text of this page, which comes before the others.
        await this.#waitWhile(() => this.pages.textPending(pageNumber), current, scanUntil);
        if (!current()) return false;
        pageIndex = this.text.mountedIndex(pageNumber) ?? pageIndex;
        found = pageIndex.index.resolve(anchor, workBudget) !== null;
        if (!found && this.pages.textPending(pageNumber)) late.push(pageNumber);
      }
      if (found) {
        matchedPage = pageNumber;
        break;
      }
      if (pageIndex.scope.truncated) break;
    }
    // A page left behind without its text can have it by now. It is nearer than any match found after it.
    matchedPage = late.find((page) => !this.pages.textPending(page)
      && this.text.mountedIndex(page)?.index.resolve(anchor, workBudget)) ?? matchedPage;
    if (matchedPage == null || !request.claim()) return false;

    const target = matchedPage;
    if (this.host.page !== target) this.navigate(target);
    await this.host.updateComplete;
    await this.#waitWhile(
      () => !this.pages.canvases.has(target) || this.pages.textPending(target), current, Date.now() + this.pages.jumpTimeout(),
    );
    if (!current() || !this.pages.canvases.has(target)) return false;
    await this.pages.heightsSettled();
    if (!current()) return false;

    const range = this.#resolveQuoteRangeOnPage(target, anchor);
    if (!range) return false;
    const rect = range.getClientRects()[0];
    if (rect) this.#centerAt(rect.top, rect.height / 2);
    return true;
  }

  /** Resolves once `pending` is false or the time is up, or when the jump is called off. */
  async #waitWhile(pending: () => boolean, current: () => boolean, deadline: number): Promise<void> {
    while (pending() && current() && Date.now() < deadline) {
      const view = this.host.ownerDocument.defaultView;
      if (!view) return;
      await new Promise<void>((resolve) => { view.setTimeout(resolve, 20); });
    }
  }

  #resolveQuoteRangeOnPage(pageNumber: number, anchor: { quote: string; prefix?: string; suffix?: string }): Range | null {
    const container = this.pages.layers.get(pageNumber);
    if (!container) return null;
    // Painted search marks only split text nodes; the mounted scope indexes the text inside them,
    // so resolution leaves them (and any live selection range) untouched.
    const mounted = this.text.mountedIndex(pageNumber)!; // the page's text layer is mounted
    const match = mounted.index.resolve(anchor);
    return match ? rangeFromTextQuoteMatch(mounted.scope, match) : null;
  }

  async #applyRegionAnchor(
    anchor: Extract<LyraAnchor, { kind: 'region' }>,
    operation: number,
    doc: PdfDocumentApi,
    request: NavigationRequest,
  ): Promise<boolean> {
    const rect = sanitizePercentRect(anchor.rect);
    if (
      !rect
      ||
      this.pages.loadState.kind !== 'ready'
      || anchor.page == null
      || !Number.isInteger(anchor.page)
      || anchor.page < 1
      || anchor.page > this.pages.loadState.pageCount
      || !this.#isCurrentAnchor(operation, doc, request)
      || !request.claim()
    ) return false;
    if (this.host.page !== anchor.page) this.navigate(anchor.page);
    await this.host.updateComplete;
    if (!this.#isCurrentAnchor(operation, doc, request) || !this.pages.canvases.has(anchor.page)) return false;
    await this.pages.heightsSettled();
    if (!this.#isCurrentAnchor(operation, doc, request)) return false;
    const canvas = this.pages.canvases.get(anchor.page);
    if (!canvas) return false;
    const viewport = virtualListScrollContainer(this.host);
    if (viewport) {
      const box = canvas.getBoundingClientRect();
      this.#centerAt(box.top + (rect.y / 100) * box.height, 0, viewport);
    }
    return true;
  }

  #centerAt(top: number, offset: number, viewport = virtualListScrollContainer(this.host)): void {
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    viewport.scrollBy({
      top: top - rect.top - rect.height / 2 + offset,
      behavior: motionScrollBehavior(this.host),
    });
  }

  /** `request` ranks the search by its start: a page requested since stays on screen. */
  async search(query: string, request = this.pages.navigation.begin()): Promise<number> {
    // `lang` can change without a Lit property update; validate against a fresh effective locale
    // before the unloaded/empty branches so locale-fold expansion still reports inexact rejection.
    invalidateLyraLocaleCache(this.host);
    const generation = ++this.#generation;
    if (query !== this.state.query && this.state.dirty) this.state.reset();
    this.state.query = query;
    this.clearSearchPaint();
    if (!boundedViewerSearchQuery(query, this.pages.locale()).accepted) {
      this.state.publish(undefined, false);
      return 0;
    }
    const trimmedQuery = query.trim();
    // A `src`/`data`/`workerSrc` assigned in this task retires the loaded document before its
    // update runs; the outgoing document must not answer, nor its remembered page text.
    const ready = this.pages.currentDocument();
    if (!ready || !trimmedQuery) {
      this.state.publish();
      return 0;
    }
    const stale = (): boolean => this.pages.currentDocument() !== ready;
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
      if (stale()) return 0;
      if (generation !== this.#generation) return this.state.matches.length;
      if (remainingCorpus <= 0 || remainingNormalizationWork <= 0 || searchBudget.remainingCodeUnits <= 0) {
        matchCountExact = false;
        break;
      }
      let raw: string;
      let pageTruncated: boolean;
      const remembered = this.text.corpus.get(page);
      if (remembered) {
        raw = remembered.text;
        pageTruncated = remembered.truncated;
      } else {
        try {
          raw = await this.host.getPageText(page);
        } catch {
          matchCountExact = false;
          continue;
        }
        pageTruncated = this.text.truncated.has(page);
        // A replacement document empties the corpus; late text of the old one must not refill it.
        if (
          !stale() && generation === this.#generation
          && this.text.corpusLength + raw.length <= TEXT_QUOTE_LIMITS.maxCorpusCodeUnits
        ) {
          this.text.corpus.set(page, { text: raw, truncated: pageTruncated });
          this.text.corpusLength += raw.length;
        }
      }
      if (stale()) return 0;
      if (generation !== this.#generation) return this.state.matches.length;
      const fullPageFits = raw.length <= remainingNormalizationWork;
      const pageIndex = this.text.rawIndex(
        page,
        raw,
        remainingCorpus,
        remainingNormalizationWork,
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
    if (stale()) return 0;
    if (generation !== this.#generation) return this.state.matches.length;
    if (!this.state.publish(matches, matchCountExact)) return 0;
    if (this.state.activeIndex >= 0) {
      await this.focusSearchMatch(this.state.activeIndex, request);
    }
    return matches.length;
  }

  async stepSearch(direction: 1 | -1): Promise<boolean> {
    const ready = this.pages.currentDocument();
    const request = this.pages.navigation.begin();
    if (!ready || !this.state.step(direction)) return false;
    await this.focusSearchMatch(this.state.activeIndex, request);
    return this.pages.currentDocument() === ready;
  }

  resetSearchState(): void {
    this.#generation++;
    this.#matchPagesCache = undefined;
    this.state.reset();
  }

  clearHighlights(): void {
    this.highlights.clear();
    this.#setHighlightsCut(0, 0);
  }

  clearResources(): void {
    this.clearHighlights();
    this.#layers.clear();
    this.#layerRefs.clear();
    this.#matchPagesCache = undefined;
  }

  private async focusSearchMatch(index: number, request: NavigationRequest): Promise<void> {
    const match = this.state.matches[index];
    if (!match) return;
    if (!request.claim()) {
      // A page chosen since the search started, also by a listener of its event, stays on screen.
      if (request.owned) this.#repaintMountedSearchPages(match.page);
      return;
    }
    const generation = this.#generation;
    const ready = this.pages.currentDocument();
    const current = (): boolean => generation === this.#generation && this.pages.currentDocument() === ready;
    if (!(await this.pages.showPage(match.page)) || !current()) return;
    // The canvas mounts before the text layer starts. Follow the current render even if zoom replaces it.
    await this.#waitWhile(
      () => this.pages.textPending(match.page), () => current() && request.current, Date.now() + this.pages.jumpTimeout(),
    );
    if (!current() || this.pages.textPending(match.page)) return;
    this.#repaintMountedSearchPages(match.page);
    const active = (): DOMRect | undefined =>
      this.pages.layers.get(match.page)?.querySelector('mark[part~="search-match-active"]')?.getClientRects()[0];
    if (!request.current || !active()) return;
    await this.pages.heightsSettled();
    if (!current() || !request.current) return;
    const viewport = virtualListScrollContainer(this.host);
    const rect = active();
    if (!viewport || !rect) return;
    const box = viewport.getBoundingClientRect();
    if (rect.top < box.top || rect.bottom > box.bottom) this.#centerAt(rect.top, rect.height / 2, viewport);
    // Replaces a smooth scroll to an earlier match, which would carry this one out of view.
    else viewport.scrollTo({ top: viewport.scrollTop, behavior: motionScrollBehavior(this.host) });
  }

  /** Repaints every mounted page around the active match: the previous active mark may sit on
   *  another mounted page, and the shared mark budget must go to the active page first. */
  #repaintMountedSearchPages(priority: number): void {
    this.clearSearchPaint();
    const pages = this.#searchMatchPages();
    if (pages.has(priority)) this.paintSearchMatches(priority);
    for (const page of this.pages.layers.keys()) {
      if (page !== priority && pages.has(page)) this.paintSearchMatches(page);
    }
  }

  /** Unwraps every painted `<mark part="search-match">` back into plain text, across every mounted
   *  page's text-layer container (or just `container` when given, for a single-page repaint). */
  clearSearchPaint(container?: HTMLElement): void {
    const containers: Iterable<HTMLElement> = container ? [container] : this.pages.layers.values();
    for (const target of containers) {
      const marks = target.querySelectorAll('mark[part~="search-match"]');
      if (marks.length === 0) {
        if (container) this.text.markDirty(target);
        continue;
      }
      marks.forEach((mark) => {
        unwrapTextMark(mark as HTMLElement);
      });
      this.text.markDirty(target);
    }
  }

  /** Paint a bounded window around the active match. Unmounted pages wait for textLayerReady. */
  private paintSearchMatches(page: number): void {
    const container = this.pages.layers.get(page);
    if (!container) return;
    this.clearSearchPaint(container);
    const count = Math.min(this.state.matches.length, MAX_PAINTED_SEARCH_MATCHES);
    const half = MAX_PAINTED_SEARCH_MATCHES >> 1;
    const centre = Math.max(0, this.state.activeIndex);
    const start = Math.max(0, Math.min(centre - half, this.state.matches.length - count));
    const pageMatches: Array<{ match: PdfSearchMatch; matchIndex: number }> = [];
    for (let matchIndex = start; matchIndex < start + count; matchIndex++) {
      const match = this.state.matches[matchIndex];
      if (match?.page === page) pageMatches.push({ match, matchIndex });
    }
    if (pageMatches.length === 0) return;
    const active = pageMatches.find(({ matchIndex }) => matchIndex === this.state.activeIndex);
    const nonOverlapping: typeof pageMatches = [];
    for (const candidate of active
      ? [active, ...pageMatches.filter((entry) => entry !== active)]
      : pageMatches) {
      const candidateEnd = candidate.match.start + candidate.match.length;
      if (nonOverlapping.some(({ match }) =>
        candidate.match.start < match.start + match.length && match.start < candidateEnd)) continue;
      nonOverlapping.push(candidate);
    }
    const mounted = this.text.mountedIndex(page)!; // the page's text layer is mounted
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
    // Reserve the shared mark budget for the active match, even on a page of split runs.
    ranges.sort((a, b) => Number(b.matchIndex === centre) - Number(a.matchIndex === centre)
      || b.match.start - a.match.start);
    const budget: TextMarkPaintBudget = {
      traversalNodes: TEXT_QUOTE_LIMITS.maxTraversalNodes,
      codeUnits: TEXT_QUOTE_LIMITS.maxCorpusCodeUnits,
      marks: this.#remainingSearchMarkBudget(container),
    };
    let painted = false;
    for (const { matchIndex, range } of ranges) {
      const part = matchIndex === this.state.activeIndex
        ? 'search-match search-match-active'
        : 'search-match';
      if (wrapPdfSearchRange(range, part, budget).length > 0) painted = true;
    }
    if (painted) mounted.mappingDirty = true;
  }

  #remainingSearchMarkBudget(except: HTMLElement): number {
    let remaining = MAX_PAINTED_SEARCH_MARKS;
    for (const container of this.pages.layers.values()) {
      if (container === except) continue;
      const count = container.querySelectorAll('mark[part~="search-match"]').length;
      remaining -= Math.min(remaining, count);
      if (remaining <= 0) return 0;
    }
    return remaining;
  }

  invalidateTextLayer(pageNumber: number): void {
    this.text.invalidate(pageNumber);
  }

  textLayerReady(pageNumber: number): void {
    // A jump may have read the layer while it was still empty.
    this.text.invalidate(pageNumber);
    this.#scheduleMountedHighlightResolution();
    // Layers may finish in any order. The active page reclaims the shared budget when ready.
    if (pageNumber === this.#activeSearchPage()) this.#repaintMountedSearchPages(pageNumber);
    else if (this.#searchMatchPages().has(pageNumber)) this.paintSearchMatches(pageNumber);
  }

  #highlightResolutionQueued = false;

  /** Coalesces the highlight re-resolution of pages whose text layers mount in the same task. */
  #scheduleMountedHighlightResolution(): void {
    if (this.#highlightResolutionQueued) return;
    this.#highlightResolutionQueued = true;
    queueMicrotask(() => {
      this.#highlightResolutionQueued = false;
      if (this.host.isConnected) this.resolveMountedPageHighlights();
    });
  }

  #matchPagesCache?: { matches: readonly PdfSearchMatch[]; pages: ReadonlySet<number> };

  /** Pages holding at least one search match, derived once per match list. */
  #searchMatchPages(): ReadonlySet<number> {
    const matches = this.state.matches;
    if (this.#matchPagesCache?.matches !== matches) {
      this.#matchPagesCache = { matches, pages: new Set(matches.map((match) => match.page)) };
    }
    return this.#matchPagesCache.pages;
  }

  resolveMountedPageHighlights(): void {
    let incomplete = false;
    const candidates = prioritizedHighlightCandidates(this.host.highlights, this.host.activeHighlightId, kind => {
      if (kind === 'region' || kind === 'page' || kind === 'text-quote') incomplete = true;
    });
    if (candidates.length === 0) {
      for (const layer of this.#layers.values()) {
        if (layer.items.length > 0) layer.items = [];
      }
      if (this.highlights.size > 0) this.highlights.clear();
      this.#setHighlightsCut(0, 0);
      return;
    }
    const active = candidates[0]!.id === this.host.activeHighlightId ? candidates[0] : undefined;
    const activePage = active && this.#highlightPage(active.anchor);
    const pages = [...this.pages.canvases.keys()]
      .filter((pageNumber) => this.pages.layers.has(pageNumber))
      .sort((left, right) => Number(right === activePage) - Number(left === activePage) || left - right);
    this.highlights.clear();
    for (const pageNumber of pages) this.highlights.set(pageNumber, []);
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
      region?: SafePercentRect;
      match?: TextQuoteMatch;
      range?: Range | null;
    }
    const plans: Array<{ highlight: LyraHighlight; options: ResolutionOption[] }> = [];
    const textOptionsByPage = new Map<number, ResolutionOption[]>();
    const pageRects = new Map<number, DOMRect>();
    for (const highlight of candidates) {
      const options: ResolutionOption[] = [];
      for (const pageNumber of this.mountedPagesForHighlight(highlight.anchor, pages)) {
        const container = this.pages.layers.get(pageNumber);
        const canvas = this.pages.canvases.get(pageNumber);
        if (!container || !canvas || this.pages.loadState.kind !== 'ready') continue;
        let pageRect = pageRects.get(pageNumber);
        if (!pageRect) {
          pageRect = canvas.getBoundingClientRect();
          pageRects.set(pageNumber, pageRect);
        }
        if (highlight.anchor.kind === 'text-quote') {
          if (budget.remainingResolutionAttempts <= 0) {
            if (!options.length) incomplete = true;
            break;
          }
          if (!textIndexes.has(pageNumber)) {
            if (container.querySelector('mark[part~="search-match"]')) {
              searchPaintPages.add(pageNumber);
              this.clearSearchPaint(container);
            }
            textIndexes.set(pageNumber, this.text.mountedIndex(pageNumber)!); // container checked above
          }
          const textIndex = textIndexes.get(pageNumber)!;
          budget.remainingResolutionAttempts--;
          const match = textIndex.index.resolve(highlight.anchor, budget.work);
          if (!match) continue;
          const option = { pageNumber, pageRect, match };
          options.push(option);
          const pageOptions = textOptionsByPage.get(pageNumber) ?? [];
          pageOptions.push(option);
          textOptionsByPage.set(pageNumber, pageOptions);
          continue;
        }
        if (highlight.anchor.kind === 'region') {
          const region = sanitizePercentRect(highlight.anchor.rect);
          if (region) options.push({ pageNumber, pageRect, region });
        } else options.push({ pageNumber, pageRect });
      }
      if (budget.work.exhausted && !options.length) incomplete = true;
      budget.work.exhausted = false;
      plans.push({ highlight, options });
    }
    // Validate the potentially million-unit scope once per page, then materialize matches in bulk.
    for (const [pageNumber, options] of textOptionsByPage) {
      const textIndex = textIndexes.get(pageNumber)!; // every planned page indexed its text above
      const ranges = rangesFromTextQuoteMatches(
        textIndex.scope,
        options.map(({ match }) => match),
      );
      for (let position = 0; position < options.length; position++) {
        options[position]!.range = ranges[position]!;
      }
    }
    let omitted = 0;
    // The active entry gets first claim on the budget, but painting and hit tests keep caller order.
    let pending: { items: HighlightLayerItem[]; item: HighlightLayerItem; index: number } | undefined;
    candidateLoop: for (let index = 0; index < plans.length; index++) {
      if (pending && index > pending.index) {
        pending.items.push(pending.item);
        pending = undefined;
      }
      const { highlight, options } = plans[index]!;
      let cut = false;
      for (const { pageNumber, pageRect, range, region } of options) {
        if (highlight.anchor.kind === 'text-quote' && (!range || !(pageRect.width > 0 && pageRect.height > 0))) continue;
        if (budget.remainingItems <= 0 || budget.remainingRects <= 0) { cut = true; break; }
        const rects = this.resolveHighlightRectsForPage(
          highlight.anchor,
          pageNumber,
          pageRect,
          budget,
          range,
          region,
        );
        if (!rects) { cut = true; continue; }
        if (rects.length === 0) continue;
        const { id, label, tone } = highlight;
        const items = this.highlights.get(pageNumber)!;
        const item = { id, label, tone, rects };
        if (highlight === active) pending = { items, item, index: this.host.highlights.indexOf(active) };
        else items.push(item);
        budget.remainingItems--;
        // Admit each highlight once, including quotes that could match multiple pages.
        continue candidateLoop;
      }
      // Another page may still have fit the same quote. Count only one cut per unpainted entry.
      if (cut) omitted++;
    }
    const shown = VIEWER_PAINTED_HIGHLIGHT_LIMIT - budget.remainingItems;
    this.#setHighlightsCut(shown, incomplete && pages.length ? Infinity : shown + omitted);
    if (pending) pending.items.push(pending.item);
    for (const [pageNumber, layer] of this.#layers) {
      const items = this.highlights.get(pageNumber);
      if (items?.length || layer.items.length) layer.items = items ?? [];
    }
    const searchPage = this.#activeSearchPage();
    if (searchPage !== undefined && searchPaintPages.has(searchPage)) this.#repaintMountedSearchPages(searchPage);
    else for (const pageNumber of searchPaintPages) this.paintSearchMatches(pageNumber);
  }

  #setHighlightsCut(shown: number, total: number): void {
    const next = total > shown ? { shown, total } : undefined;
    if (next?.shown === this.highlightsCut?.shown && next?.total === this.highlightsCut?.total) return;
    this.highlightsCut = next;
    // The pass runs at the end of an update; the notice needs the next one.
    queueMicrotask(() => this.host.requestUpdate());
  }

  #activeSearchPage(): number | undefined {
    return this.state.matches[this.state.activeIndex]?.page;
  }

  #highlightPage(anchor: LyraAnchor): number | undefined {
    if (anchor.kind === 'region') return anchor.page ?? this.host.page;
    if (anchor.kind === 'page' || anchor.kind === 'text-quote') return anchor.page;
    return undefined;
  }

  private *mountedPagesForHighlight(
    anchor: LyraAnchor,
    mountedPages: readonly number[],
  ): Generator<number> {
    const addressedPage = this.#highlightPage(anchor);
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
    region?: SafePercentRect,
  ): SafePercentRect[] | null {
    if (anchor.kind === 'page' && anchor.page === pageNumber) {
      if (budget.remainingRects <= 0) return [];
      budget.remainingRects--;
      return [{ x: 0, y: 0, width: 100, height: 100 }];
    }
    if (anchor.kind === 'region' && (anchor.page ?? pageNumber) === pageNumber) {
      const rect = region ?? sanitizePercentRect(anchor.rect);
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
        if (rects.length >= budget.remainingRects) return null;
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

  releaseHighlights(pageNumber: number): void {
    this.highlights.delete(pageNumber);
    if (this.highlights.size === 0) this.#setHighlightsCut(0, 0);
  }

  updateActiveHighlight(): void {
    for (const layer of this.#layers.values()) {
      layer.activeHighlightId = this.host.activeHighlightId;
    }
  }

  resizeHighlights(pageNumber: number, viewport: { width: number; height: number }): void {
    const highlightLayerEl = this.#layers.get(pageNumber);
    if (highlightLayerEl) {
      highlightLayerEl.style.width = `${viewport.width}px`;
      highlightLayerEl.style.height = `${viewport.height}px`;
    }
  }

  hitTest(pageNumber: number, canvas: HTMLCanvasElement, e: MouseEvent): string | undefined {
    const items = this.highlights.get(pageNumber);
    if (!items || items.length === 0) return undefined;
    const pageRect = canvas.getBoundingClientRect();
    if (!(pageRect.width > 0 && pageRect.height > 0)) return undefined;
    const xPct = ((e.clientX - pageRect.left) / pageRect.width) * 100;
    const yPct = ((e.clientY - pageRect.top) / pageRect.height) * 100;
    for (let i = items.length - 1; i >= 0; i--) {
      const item = items[i]!;
      const hit = item.rects.some(
        (rect) => xPct >= rect.x && xPct <= rect.x + rect.width && yPct >= rect.y && yPct <= rect.y + rect.height,
      );
      if (hit) return item.id;
    }
    return undefined;
  }

  readonly #layerRefs = new PdfPageRefs(
    (pageNumber, element) => {
      const layer = element as LyraHighlightLayer;
      this.#layers.set(pageNumber, layer);
      layer.items = this.highlights.get(pageNumber) ?? [];
      layer.activeHighlightId = this.host.activeHighlightId;
      const canvas = this.pages.canvases.get(pageNumber);
      if (canvas?.style.width) {
        layer.style.width = canvas.style.width;
        layer.style.height = canvas.style.height;
      }
    },
    (pageNumber) => {
      this.#layers.delete(pageNumber);
      this.highlights.delete(pageNumber);
    },
  );

  highlightLayerRef(pageNumber: number): (element: Element | undefined) => void {
    return this.#layerRefs.for(pageNumber);
  }
}
