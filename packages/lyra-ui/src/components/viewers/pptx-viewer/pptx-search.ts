import { textQuoteContextScore, type LyraAnchor } from '../../../internal/document-anchors.js';
import type { NavigationRequest } from '../../../internal/navigation-intent.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { boundedViewerSearchQuery } from '../viewer-search-limits.js';
import type { PptxSearchHighlightHandle, PptxTextSearchResult, PptxViewerAdapter } from './pptx-loader.js';
import { acceptedPptxSearchResults } from './pptx-search-results.js';

export interface PptxSearchHost {
  /** The mounted renderer, also while a new source is about to replace it. */
  viewer(): PptxViewerAdapter | undefined;
  /** The renderer that answers for the current source of a connected viewer. */
  currentViewer(): PptxViewerAdapter | undefined;
  locale(): string;
  /** Starts a navigation request that is newer than every other one. */
  begin(): NavigationRequest;
  /** Calls off the slide of `request` if its move still runs. */
  stay(request: NavigationRequest | undefined): void;
  /** Moves to a slide. Resolves whether `request` is still the newest. */
  show(viewer: PptxViewerAdapter, request: NavigationRequest, index: number, fail: (error: unknown) => void): Promise<boolean>;
  report(cause: unknown, location?: { page: number }): void;
  changed(detail: LyraSearchChangeDetail): void;
}

/** Slide of the quote occurrence best matching its prefix/suffix, or -1. */
export function slideForTextQuote(
  viewer: PptxViewerAdapter,
  anchor: Extract<LyraAnchor, { kind: 'text-quote' }>,
  locale: string,
  report: (cause: unknown) => void,
): number {
  const quote = anchor.quote.trim();
  const bounded = boundedViewerSearchQuery(quote, locale);
  if (!bounded.accepted || !bounded.needle) return -1;
  let matches: PptxTextSearchResult[];
  try {
    matches = acceptedPptxSearchResults(viewer.searchText(quote, { matchCase: false }), viewer.slideCount).matches;
  } catch (cause) {
    report(cause);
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

/** The search of a presentation viewer: its query, matches, active match and highlight. */
export class PptxSearch {
  query = '';
  private locale = '';
  private matches: PptxTextSearchResult[] = [];
  private exact = true;
  private activeIndex = -1;
  private generation = 0;
  /** The request of the last search or step that asked for a slide. */
  private navigation?: NavigationRequest | undefined;
  private highlight?: PptxSearchHighlightHandle | undefined;

  constructor(private readonly host: PptxSearchHost) {}

  get hasState(): boolean {
    return this.query !== '' || this.matches.length > 0 || !this.exact || this.activeIndex !== -1;
  }

  /** Whether the results belong to another locale than `locale`, which counts from now on. */
  changeLocale(locale: string): boolean {
    if (locale === this.locale) return false;
    this.locale = locale;
    return this.query !== '';
  }

  async search(query: string): Promise<number> {
    const { host } = this;
    const request = host.begin();
    const generation = ++this.generation;
    this.endMove();
    const viewer = host.currentViewer();
    this.locale = host.locale();
    const boundedQuery = boundedViewerSearchQuery(query, this.locale);
    this.query = query;
    this.disposeHighlight();
    this.clearPeerHighlights(viewer);
    if (!this.isCurrent(generation, viewer)) return 0;
    if (!viewer || !boundedQuery.accepted || !boundedQuery.needle) {
      this.setMatches([], boundedQuery.accepted);
      this.emitChange();
      return 0;
    }
    try {
      const raw = viewer.searchText(query.trim(), { matchCase: false });
      if (!this.isCurrent(generation, viewer)) return 0;
      const normalized = acceptedPptxSearchResults(raw, viewer.slideCount);
      const count = normalized.matches.length;
      this.setMatches(normalized.matches, normalized.matchCountExact);
      this.emitChange();
      if (count > 0) await this.focusMatch(generation, viewer, request, false);
      return this.isCurrent(generation, viewer) ? count : 0;
    } catch (cause) {
      if (!this.isCurrent(generation, viewer)) return 0;
      this.setMatches([], false);
      host.report(cause);
      if (this.isCurrent(generation, viewer)) this.emitChange();
      return 0;
    }
  }

  /** Moves `delta` matches on, wrapping at both ends. */
  async step(delta: 1 | -1): Promise<boolean> {
    const viewer = this.host.currentViewer();
    if (!viewer || this.matches.length === 0) return false;
    const request = this.host.begin();
    const generation = ++this.generation;
    this.activeIndex = (this.activeIndex + delta + this.matches.length) % this.matches.length;
    this.emitChange();
    await this.focusMatch(generation, viewer, request, true);
    return this.isCurrent(generation, viewer);
  }

  clear(): void {
    const generation = ++this.generation;
    this.endMove();
    this.query = '';
    this.setMatches([], true);
    this.disposeHighlight();
    this.clearPeerHighlights(this.host.viewer());
    if (generation === this.generation) this.emitChange();
  }

  /** Forgets the search of a replaced source, without an event. */
  reset(): void {
    this.generation++;
    this.disposeHighlight();
    try { this.host.viewer()?.clearSearchHighlights(); } catch { /* Source replacement retires this viewer. */ }
    this.query = '';
    this.setMatches([], true);
  }

  emitChange(): void {
    this.host.changed({
      query: this.query,
      matchCount: this.matches.length,
      matchCountExact: this.exact,
      activeIndex: this.activeIndex,
    });
  }

  private setMatches(matches: PptxTextSearchResult[], exact: boolean): void {
    this.matches = matches;
    this.exact = exact;
    this.activeIndex = matches.length > 0 ? 0 : -1;
  }

  private isCurrent(generation: number, viewer: PptxViewerAdapter | undefined): boolean {
    return generation === this.generation && this.host.currentViewer() === viewer;
  }

  /** Calls off the slide of the latest search if its move still runs. Only once: the way back is no search. */
  private endMove(): void {
    const request = this.navigation;
    this.navigation = undefined;
    this.host.stay(request);
  }

  /** Clears renderer highlights; a throwing peer is reported, never allowed to abort the search. */
  private clearPeerHighlights(viewer: PptxViewerAdapter | undefined): void {
    try {
      viewer?.clearSearchHighlights();
    } catch (cause) {
      if (viewer === this.host.viewer()) this.host.report(cause);
    }
  }

  private async focusMatch(
    generation: number,
    viewer: PptxViewerAdapter,
    request: NavigationRequest,
    stepping: boolean,
  ): Promise<void> {
    if (!this.isCurrent(generation, viewer)) return;
    const match = this.matches[this.activeIndex]!;
    const report = (cause: unknown): void => {
      if (this.isCurrent(generation, viewer)) this.host.report(cause, { page: match.slideIndex + 1 });
    };
    try {
      // A new query already cleared the previous result before searching.
      if (stepping) {
        this.disposeHighlight();
        viewer.clearSearchHighlights();
      }
      // The listener of the search event may have chosen another slide, which is newer than this search.
      if (!request.current) return;
      this.endMove();
      this.navigation = request;
      const newest = await this.host.show(viewer, request, match.slideIndex, report);
      // A listener of the slide change may have chosen another slide.
      if (!newest || !request.current || !this.isCurrent(generation, viewer)) return;
      const highlight = await viewer.highlightSearchResult(match, { scrollIntoView: false });
      if (generation !== this.generation || !request.current) {
        highlight?.dispose();
        return;
      }
      this.highlight = highlight ?? undefined;
    } catch (cause) {
      report(cause);
    }
  }

  private disposeHighlight(): void {
    const highlight = this.highlight;
    this.highlight = undefined;
    try { highlight?.dispose(); } catch { /* A retired highlight cannot block its replacement. */ }
  }
}
