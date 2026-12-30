import type { NavigationIntent, NavigationRequest } from '../../../internal/navigation-intent.js';
import { html, nothing, type TemplateResult } from 'lit';
import { normalizeLabel } from '../../../internal/accessible-name.js';
import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import { scrollToHeadingAnchor, scrollToResolvedRange } from '../../../internal/heading-anchor.js';
import { invalidateLyraLocaleCache } from '../../../internal/localization-runtime.js';
import type { LyraLocaleStrings } from '../../../internal/localization.js';
import { motionScrollBehavior } from '../../../internal/motion.js';
import { revealInOwnScroller } from '../../../internal/reveal-row.js';
import {
  acquireHighlightHandle,
  hitTestHighlightRanges,
  paintHighlightTones,
  paintResolvedHighlights,
  supportsCustomHighlights,
  unwrapTextMark,
  wrapTextRangeInMarks,
  type HighlightHandle,
  type ResolvedHighlightRange,
  type TextMarkPaintBudget,
} from '../../../internal/text-highlights.js';
import { buildQuoteAnchor, rangeFromTextQuoteMatch, rangesFromTextQuoteMatches, scopeFromElement, type TextQuoteMatch, type TextQuoteMatches, type TextQuoteScope } from '../../../internal/text-quote.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { createTextQuoteIndex, emptyTextQuoteMatches, type TextQuoteIndex } from '../../../internal/text-quote-index.js';
import type { LyraSearchChangeDetail } from '../../../internal/text-viewer-target.js';
import { ViewerSearchState } from '../../../internal/viewer-search.js';
import { regionHighlightLabel } from '../region-highlight-layer.js';
import { boundedViewerSearchQuery } from '../viewer-search-limits.js';

const MAX_DOCX_SEARCH_MATCHES = 1_000;
const MAX_DOCX_PAINTED_SEARCH_MATCHES = 200;
const MAX_DOCX_PAINTED_HIGHLIGHTS = 100;

function wrapRangeInSearchMarks(range: Range, part: string, budget: TextMarkPaintBudget): HTMLElement[] {
  return wrapTextRangeInMarks(range, range.startContainer.ownerDocument!, budget, (mark) => mark.setAttribute('part', part));
}

export interface DocxTextRuntimeHost extends HTMLElement {
  readonly highlights: readonly LyraHighlight[];
  activeHighlightId: string | null;
  readonly renderRoot: HTMLElement | DocumentFragment;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

export interface DocxTextRuntimeHooks {
  readonly contentRoot: () => Element | null;
  readonly headingTree: () => readonly { readonly id: string; readonly label: string; readonly level: number }[];
  readonly locale: () => string;
  readonly localize: (
    key: keyof LyraLocaleStrings,
    fallback?: string,
    values?: Record<string, string | number>,
  ) => string;
  readonly emitSearchChange: (detail: LyraSearchChangeDetail) => void;
  readonly emitHighlightActivate: (highlightId: string) => void;
  readonly setResolvedHighlightActions: (highlights: LyraHighlight[], total?: number) => void;
  readonly getResolvedHighlightActions: () => readonly LyraHighlight[];
}

/** Lazy text-quote indexing, search painting, highlight painting, and anchor navigation for `lr-docx-viewer`. */
export class DocxTextRuntime {
  readonly searchState: ViewerSearchState<TextQuoteMatches>;

  /** Lazily acquired the first time a highlight needs painting; released on disconnect. */
  highlightHandle?: HighlightHandle;
  resolvedHighlightRanges: ResolvedHighlightRange[] = [];
  private pendingResolvedHighlightActions: LyraHighlight[] = [];
  private pendingHighlightTotal = 0;
  private reportedHighlightTotal = 0;
  private resolvedHighlightActionSyncPending = false;

  paintedSearchMarks: HTMLElement[] = [];
  private paintedSearchMarksByMatch = new Map<number, HTMLElement[]>();
  private paintedSearchWindowStart = -1;
  private paintedSearchWindowEnd = -1;
  private paintedSearchActiveMatchIndex = -1;
  private paintedSearchMatchesRef?: TextQuoteMatches;

  textIndexCache: { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } | null = null;
  private textIndexMappingDirty = false;

  constructor(
    private readonly host: DocxTextRuntimeHost,
    private readonly hooks: DocxTextRuntimeHooks,
    private readonly navigation: NavigationIntent<Element>,
  ) {
    this.searchState = new ViewerSearchState<TextQuoteMatches>(
      emptyTextQuoteMatches,
      (detail) => this.hooks.emitSearchChange(detail),
      () => this.host.requestUpdate(),
    );
  }

  get searchQuery(): string {
    return this.searchState.query;
  }

  invalidateIndex(resetMappingDirty = false): void {
    this.textIndexCache = null;
    if (resetMappingDirty) this.textIndexMappingDirty = false;
  }

  releaseDetached(): void {
    this.resetResolvedHighlightActions();
    this.highlightHandle?.release();
    this.highlightHandle = undefined;
    this.clearSearchPaint(false);
    this.searchState.reset();
    this.textIndexCache = null;
  }

  resetSearchForContentChange(): void {
    const shouldEmit = this.searchState.dirty;
    this.searchState.reset();
    this.clearSearchPaint(false);
    if (shouldEmit) this.searchState.emit();
  }

  applyAnchor(root: Element, anchor: LyraAnchor): boolean {
    switch (anchor.kind) {
      case 'fragment':
        return scrollToHeadingAnchor(root, this.hooks.headingTree(), anchor.id);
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

  computeSelectionAnchor(root: Element, range: Range): LyraAnchor | null {
    return buildQuoteAnchor(range, this.currentTextIndex(root).scope);
  }

  repaintHighlights(): void {
    if (this.host.highlights.length === 0 && !this.highlightHandle) {
      this.resolvedHighlightRanges = [];
      this.syncResolvedHighlightActions([]);
      return;
    }
    const root = this.hooks.contentRoot();
    const handle = this.highlightHandle ??= acquireHighlightHandle(this.host, this.host.ownerDocument, { part: 'highlight' });
    let total = 0;
    if (root) {
      if (handle.prepareRepaint()) this.textIndexMappingDirty = true;
      this.resolvedHighlightRanges = paintResolvedHighlights({
        handle,
        index: this.currentTextIndex(root).index,
        highlights: this.host.highlights,
        activeHighlightId: this.host.activeHighlightId,
        reportTotal: count => { total = count; },
      });
      if (!supportsCustomHighlights(this.host.ownerDocument)) this.textIndexMappingDirty = true;
    } else {
      this.resolvedHighlightRanges = [];
      handle.prepareRepaint();
      paintHighlightTones(handle, [], null);
    }
    this.syncResolvedHighlightActions(this.resolvedHighlightRanges.map(({ highlight }) => highlight), total);
  }

  updateActiveHighlight(): void {
    let activeRange: Range | null = null;
    if (this.host.activeHighlightId !== null) {
      for (const entry of this.resolvedHighlightRanges) {
        if (entry.highlight.id === this.host.activeHighlightId) activeRange = entry.range;
      }
    }
    if (
      supportsCustomHighlights(this.host.ownerDocument)
      && this.highlightHandle
      && !this.textIndexMappingDirty
      && (
        this.host.highlights.length <= MAX_DOCX_PAINTED_HIGHLIGHTS
        || this.host.activeHighlightId === null
        || activeRange !== null
      )
    ) {
      this.highlightHandle.setActive(activeRange);
    } else {
      this.repaintHighlights();
    }
  }

  private syncResolvedHighlightActions(highlights: LyraHighlight[], total = 0): void {
    this.pendingResolvedHighlightActions = [...new Set(highlights)];
    this.pendingHighlightTotal = total;
    if (this.resolvedHighlightActionSyncPending) return;
    this.resolvedHighlightActionSyncPending = true;
    queueMicrotask(() => {
      this.resolvedHighlightActionSyncPending = false;
      if (!this.host.isConnected) return;
      const next = this.pendingResolvedHighlightActions;
      const current = this.hooks.getResolvedHighlightActions();
      if (
        this.pendingHighlightTotal === this.reportedHighlightTotal
        && next.length === current.length
        && next.every((highlight, index) => highlight === current[index])
      ) return;
      this.reportedHighlightTotal = this.pendingHighlightTotal;
      this.hooks.setResolvedHighlightActions(next, this.reportedHighlightTotal);
    });
  }

  resetResolvedHighlightActions(): void {
    this.resolvedHighlightRanges = [];
    this.pendingResolvedHighlightActions = [];
    this.pendingHighlightTotal = this.reportedHighlightTotal = 0;
    this.hooks.setResolvedHighlightActions([]);
  }

  onContentClick(event: MouseEvent): void {
    const selection = this.host.ownerDocument.defaultView?.getSelection();
    if (selection && !selection.isCollapsed) return;
    const highlightId = hitTestHighlightRanges(this.resolvedHighlightRanges, event.clientX, event.clientY);
    if (highlightId) this.activateHighlight(highlightId);
  }

  private activateHighlight(highlightId: string): void {
    this.host.activeHighlightId = highlightId;
    this.hooks.emitHighlightActivate(highlightId);
  }

  private highlightActionLabel(highlight: LyraHighlight, index: number, total: number): string {
    return regionHighlightLabel(highlight, index, total, this.hooks.locale(),
      (key, values) => this.hooks.localize(key, undefined, values));
  }

  private activateHighlightAction(highlight: LyraHighlight): void {
    const resolved = this.resolvedHighlightRanges.find((entry) => entry.highlight === highlight);
    if (!resolved) return;
    const target =
      resolved.range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
        ? resolved.range.commonAncestorContainer as Element
        : resolved.range.commonAncestorContainer.parentElement;
    if (target && this.navigation.begin().claim()) revealInOwnScroller(target, 'nearest', motionScrollBehavior(this.host, 'auto'));
    this.activateHighlight(highlight.id);
  }

  renderHighlightActions(): TemplateResult | typeof nothing {
    const resolved = new Set(this.hooks.getResolvedHighlightActions());
    const highlights = this.host.highlights.filter(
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
              aria-current=${highlight.id === this.host.activeHighlightId ? 'true' : 'false'}
              @click=${() => this.activateHighlightAction(highlight)}
            >${normalizeLabel(highlight.label) ?? label}</button>
          `;
        })}
      </div>
    `;
  }

  private getTextIndex(root: Element): { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } {
    const locale = this.hooks.locale();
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

  /** `request` ranks the search by its start: a jump made since keeps its place on screen. */
  search(query: string, request: NavigationRequest): number {
    invalidateLyraLocaleCache(this.host);
    if (typeof query !== 'string') query = '';
    this.searchState.query = query;
    if (!boundedViewerSearchQuery(query, this.hooks.locale()).accepted) {
      this.clearSearchPaint();
      this.searchState.publish(undefined, false);
      return 0;
    }
    const root = this.hooks.contentRoot();
    const trimmed = query.trim();
    if (!root || !trimmed) {
      this.clearSearchPaint();
      this.searchState.publish();
      return 0;
    }
    const { index } = this.getTextIndex(root);
    const matches = index.search(trimmed, index.createWorkBudget());
    if (!this.searchState.publish(matches, matches.matchCountExact) || request.withdrawn) return 0;
    this.paintSearchMatches();
    if (this.searchState.activeIndex >= 0 && request.claim()) this.scrollToActiveSearchMatch();
    return matches.length;
  }

  stepSearch(direction: 1 | -1, request: NavigationRequest): boolean {
    if (!this.searchState.step(direction) || request.withdrawn) return false;
    this.paintSearchMatches();
    if (request.claim()) this.scrollToActiveSearchMatch();
    return true;
  }

  clearSearch(): void {
    this.clearSearchPaint();
    this.searchState.clear();
  }

  private scrollToActiveSearchMatch(): void {
    const cached = this.paintedSearchMarksByMatch.get(this.paintedSearchActiveMatchIndex)?.[0];
    const active = cached?.isConnected
      ? cached
      : this.host.renderRoot.querySelector('mark[part~="search-match-active"]') as HTMLElement | null;
    if (active) revealInOwnScroller(active, 'center', motionScrollBehavior(this.host));
  }

  private resetSearchPaintTracking(): void {
    this.paintedSearchMarks = [];
    this.paintedSearchMarksByMatch.clear();
    this.paintedSearchWindowStart = -1;
    this.paintedSearchWindowEnd = -1;
    this.paintedSearchActiveMatchIndex = -1;
    this.paintedSearchMatchesRef = undefined;
  }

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
    if (this.host.highlights.length > 0 && this.hooks.contentRoot()) this.repaintHighlights();
  }

  private arePaintedSearchMarksLive(root: Element): boolean {
    if (this.paintedSearchMarks.length === 0) return false;
    for (let index = 0; index < this.paintedSearchMarks.length; index++) {
      const mark = this.paintedSearchMarks[index]!;
      if (!mark.isConnected || !root.contains(mark)) return false;
    }
    return true;
  }

  private paintSearchMatches(): void {
    const root = this.hooks.contentRoot();
    const totalMatches = this.searchState.matches.length;
    if (!root || totalMatches === 0) {
      const hadMarks = this.paintedSearchMarks.length > 0;
      this.clearSearchPaint(false);
      if (hadMarks) this.repaintHighlightsAfterSearchPaint();
      return;
    }
    const count = Math.min(totalMatches, MAX_DOCX_PAINTED_SEARCH_MATCHES);
    const half = MAX_DOCX_PAINTED_SEARCH_MATCHES >> 1;
    const centre = Math.max(0, this.searchState.activeIndex);
    const start = Math.max(0, Math.min(centre - half, totalMatches - count));
    const end = start + count;
    if (
      this.paintedSearchMatchesRef === this.searchState.matches
      && start === this.paintedSearchWindowStart
      && end === this.paintedSearchWindowEnd
      && this.paintedSearchMarksByMatch.has(centre)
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
    // A single match can span many text nodes. Give the active range first use of the
    // shared paint budget, then wrap the rest from the end of the document as usual.
    const window: Array<{ index: number; match: TextQuoteMatch }> = [
      { index: centre, match: this.searchState.matches.at(centre)! },
    ];
    for (let i = end - 1; i >= start; i--) {
      if (i === centre) continue;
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
    if (marks.length > 0 || hadMarks) this.repaintHighlightsAfterSearchPaint();
  }
}
