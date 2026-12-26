import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import {
  acquireHighlightHandle,
  paintHighlightTones,
  resolveHighlightRanges,
  supportsCustomHighlights,
  type HighlightHandle,
} from '../../../internal/text-highlights.js';
import { buildQuoteAnchor, rangeFromTextQuoteMatch, scopeFromElement, type TextQuoteScope } from '../../../internal/text-quote.js';
import { TEXT_QUOTE_LIMITS } from '../../../internal/text-selection.js';
import { createTextQuoteIndex, type TextQuoteIndex } from '../../../internal/text-quote-index.js';

function boundedFragmentTarget(root: Element, id: string): Element | null {
  if (root.id === id) return root;
  const walker = root.ownerDocument.createTreeWalker(root, 0x1 /* NodeFilter.SHOW_ELEMENT */);
  let inspected = 0;
  while (inspected < TEXT_QUOTE_LIMITS.maxTraversalNodes && walker.nextNode()) {
    inspected++;
    const candidate = walker.currentNode as Element;
    if (candidate.id === id) return candidate;
  }
  return null;
}

export interface PptxTextRuntimeHost extends HTMLElement {
  readonly highlights: readonly LyraHighlight[];
  readonly activeHighlightId: string | null;
  requestUpdate(name?: PropertyKey, oldValue?: unknown): void;
}

/** Lazy mounted-slide anchor, selection, and highlight runtime for `lr-pptx-viewer`. */
export class PptxTextRuntime {
  private observedRoot: Element | null = null;
  private observer?: MutationObserver;
  private observerDocument?: Document;
  private textScope?: TextQuoteScope;
  private textIndex?: TextQuoteIndex;
  private textIndexLocale = '';
  private observedNodeMappingGeneration = 0;
  private highlightHandle?: HighlightHandle;
  private lastPaintRoot: Element | null = null;
  private lastPaintMappingGeneration = -1;
  private lastPaintHighlights?: readonly LyraHighlight[];
  private lastPaintActiveHighlightId: string | null = null;
  private lastPaintHandle?: HighlightHandle;

  constructor(
    private readonly host: PptxTextRuntimeHost,
    private readonly locale: () => string,
  ) {}

  syncRoot(root: Element | null): void {
    if (!this.host.isConnected) {
      this.release();
      return;
    }
    if (root !== this.observedRoot || root?.ownerDocument !== this.observerDocument) {
      this.observer?.disconnect();
      this.observer = undefined;
      this.observerDocument = undefined;
      this.observedRoot = root;
      this.invalidateTextContent();
      if (root) this.observeTextContent(root);
    } else if (root && (this.observer ? this.observer.takeRecords().length > 0 : this.textScope)) {
      this.refreshTextScopeAfterMutation(root);
    }
    if (this.textIndex && this.textIndexLocale !== this.locale()) {
      this.invalidateTextIndex();
    }
    this.paintHighlights(root);
  }

  release(): void {
    this.highlightHandle?.release();
    this.highlightHandle = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.observerDocument = undefined;
    this.observedRoot = null;
    this.invalidateTextContent();
    this.lastPaintRoot = null;
    this.lastPaintHandle = undefined;
  }

  computeSelectionAnchor(root: Element, range: Range): LyraAnchor | null {
    return buildQuoteAnchor(range, this.cachedTextScope(root));
  }

  applyMountedAnchor(root: Element, anchor: LyraAnchor): boolean {
    if (anchor.kind === 'fragment') {
      const target = boundedFragmentTarget(root, anchor.id);
      if (!target) return false;
      target.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
      return true;
    }
    if (anchor.kind !== 'text-quote') return false;
    if (this.highlightHandle?.clearFlash()) this.discardFallbackNodeCache(root);
    const index = this.cachedTextIndex(root);
    const match = index.resolve(anchor, index.createWorkBudget());
    const range = match ? rangeFromTextQuoteMatch(index.scope, match) : null;
    if (!range) return false;
    const target = range.commonAncestorContainer.nodeType === Node.ELEMENT_NODE
      ? range.commonAncestorContainer as Element
      : range.commonAncestorContainer.parentElement;
    target?.scrollIntoView?.({ block: 'nearest', behavior: 'auto' });
    this.highlightHandle?.flash(range);
    this.discardFallbackNodeCache(root);
    return true;
  }

  private observeTextContent(root: Element): void {
    this.observerDocument = root.ownerDocument;
    const Observer = root.ownerDocument.defaultView?.MutationObserver;
    if (!Observer) return;
    this.observer = new Observer((records) => {
      if (records.length === 0 || root !== this.observedRoot) return;
      this.refreshTextScopeAfterMutation(root);
      this.host.requestUpdate();
    });
    this.observer.observe(root, { childList: true, characterData: true, subtree: true });
  }

  private invalidateTextIndex(): void {
    this.textIndex = undefined;
    this.textIndexLocale = '';
  }

  private invalidateTextContent(): void {
    this.textScope = undefined;
    this.invalidateTextIndex();
    this.observedNodeMappingGeneration++;
  }

  private refreshTextScopeAfterMutation(root: Element): void {
    const previous = this.textScope;
    if (
      !previous
      || !this.host.highlights.some((highlight) => highlight.anchor.kind === 'text-quote')
    ) {
      this.invalidateTextContent();
      return;
    }
    const next = scopeFromElement(root);
    this.textScope = next;
    this.observedNodeMappingGeneration++;
    const semanticChange = previous.text !== next.text || previous.truncated !== next.truncated;
    if (semanticChange) {
      this.invalidateTextIndex();
    } else if (this.textIndex && !this.textIndex.rebindScope(next)) {
      this.invalidateTextIndex();
    }
  }

  private drainTextMutations(): void {
    const root = this.observedRoot;
    if (!root || (this.observer?.takeRecords().length ?? 0) === 0) return;
    this.refreshTextScopeAfterMutation(root);
  }

  private cachedTextScope(root: Element): TextQuoteScope {
    if (this.observedRoot === root) this.drainTextMutations();
    if (!this.textScope) this.textScope = scopeFromElement(root);
    return this.textScope;
  }

  private cachedTextIndex(root: Element): TextQuoteIndex {
    const scope = this.cachedTextScope(root);
    const locale = this.locale();
    if (!this.textIndex || this.textIndex.scope !== scope || this.textIndexLocale !== locale) {
      this.textIndex = createTextQuoteIndex(scope, locale);
      this.textIndexLocale = locale;
    }
    return this.textIndex;
  }

  private discardFallbackNodeCache(root: Element | null = this.observedRoot): void {
    if (supportsCustomHighlights(this.host.ownerDocument)) return;
    this.observer?.takeRecords();
    if (!root) {
      this.textScope = undefined;
      this.invalidateTextIndex();
      return;
    }
    const previous = this.textScope;
    const next = scopeFromElement(root);
    this.textScope = next;
    this.observedNodeMappingGeneration++;
    if (!previous || previous.text !== next.text || previous.truncated !== next.truncated) {
      this.invalidateTextIndex();
    } else if (this.textIndex && !this.textIndex.rebindScope(next)) {
      this.invalidateTextIndex();
    }
  }

  private paintHighlights(root: Element | null): void {
    if (!this.host.isConnected || !root) {
      this.highlightHandle?.release();
      this.highlightHandle = undefined;
      return;
    }
    const hasTextHighlight = this.host.highlights.some((highlight) => highlight.anchor.kind === 'text-quote');
    if (!hasTextHighlight && !this.highlightHandle) return;
    this.highlightHandle ??= acquireHighlightHandle(this.host, this.host.ownerDocument, {
      onFallbackUnwrap: () => {
        if (this.host.isConnected) this.discardFallbackNodeCache();
      },
    });
    if (
      this.lastPaintRoot === root
      && this.lastPaintMappingGeneration === this.observedNodeMappingGeneration
      && this.lastPaintHighlights === this.host.highlights
      && this.lastPaintActiveHighlightId === this.host.activeHighlightId
      && this.lastPaintHandle === this.highlightHandle
    ) return;
    if (this.highlightHandle.prepareRepaint()) this.discardFallbackNodeCache(root);
    const resolved = hasTextHighlight
      ? resolveHighlightRanges(this.cachedTextIndex(root), this.host.highlights, this.host.activeHighlightId)
      : { ranges: [], active: null };
    paintHighlightTones(this.highlightHandle, resolved.ranges, resolved.active);
    if (resolved.ranges.length > 0 || resolved.active !== null) this.discardFallbackNodeCache(root);
    this.lastPaintRoot = root;
    this.lastPaintMappingGeneration = this.observedNodeMappingGeneration;
    this.lastPaintHighlights = this.host.highlights;
    this.lastPaintActiveHighlightId = this.host.activeHighlightId;
    this.lastPaintHandle = this.highlightHandle;
  }
}
