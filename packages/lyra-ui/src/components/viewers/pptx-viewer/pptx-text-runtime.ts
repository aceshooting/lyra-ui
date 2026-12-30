import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import {
  acquireHighlightHandle,
  paintHighlightTones,
  resolveHighlightRanges,
  supportsCustomHighlights,
  type HighlightHandle,
} from '../../../internal/text-highlights.js';
import { buildQuoteAnchor, rangeFromTextQuoteMatch, scopeFromElement } from '../../../internal/text-quote.js';
import { fragmentTarget, revealElement, revealTextRange } from '../../../internal/text-reveal.js';
import { TextScopeCache } from '../../../internal/text-quote-index.js';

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
  private readonly text: TextScopeCache;
  private highlightHandle?: HighlightHandle;
  private lastPaintRoot: Element | null = null;
  private lastPaintMappingGeneration = -1;
  private lastPaintHighlights?: readonly LyraHighlight[];
  private lastPaintActiveHighlightId: string | null = null;
  private lastPaintHandle?: HighlightHandle;
  private lastPaintLocale = '';

  constructor(
    private readonly host: PptxTextRuntimeHost,
    private readonly locale: () => string,
  ) {
    this.text = new TextScopeCache(scopeFromElement, locale);
  }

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
      this.text.invalidate();
      if (root) this.observeTextContent(root);
    } else if (root && (this.observer ? this.observer.takeRecords().length > 0 : this.text.scope)) {
      this.refreshTextScopeAfterMutation(root);
    }
    this.text.syncLocale();
    this.paintHighlights(root);
  }

  release(): void {
    this.highlightHandle?.release();
    this.highlightHandle = undefined;
    this.observer?.disconnect();
    this.observer = undefined;
    this.observerDocument = undefined;
    this.observedRoot = null;
    this.text.invalidate();
    this.lastPaintRoot = null;
    this.lastPaintHandle = undefined;
  }

  computeSelectionAnchor(root: Element, range: Range): LyraAnchor | null {
    return buildQuoteAnchor(range, this.currentText(root).scopeOf(root));
  }

  applyMountedAnchor(root: Element, anchor: LyraAnchor): boolean {
    if (anchor.kind === 'fragment') {
      const target = fragmentTarget(root, anchor.id);
      revealElement(target);
      return target !== null;
    }
    if (anchor.kind !== 'text-quote') return false;
    if (this.highlightHandle?.clearFlash()) this.discardFallbackNodeCache(root);
    const index = this.currentText(root).indexOf(root);
    const match = index.resolve(anchor, index.createWorkBudget());
    const range = match ? rangeFromTextQuoteMatch(index.scope, match) : null;
    if (!range) return false;
    revealTextRange(range);
    // A quote is marked even while no highlight is set.
    this.acquireHandle().flash(range);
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

  private refreshTextScopeAfterMutation(root: Element): void {
    if (this.text.scope && this.host.highlights.some((highlight) => highlight.anchor.kind === 'text-quote')) this.text.refresh(root);
    else this.text.invalidate();
  }

  /** The text cache after every change that the observer has not reported yet. */
  private currentText(root: Element): TextScopeCache {
    if (this.observedRoot === root && this.observer?.takeRecords().length) this.refreshTextScopeAfterMutation(root);
    return this.text;
  }

  private discardFallbackNodeCache(root: Element | null): void {
    if (supportsCustomHighlights(this.host.ownerDocument)) return;
    this.observer?.takeRecords();
    if (root) this.text.refresh(root);
    else this.text.clear();
  }

  private acquireHandle(): HighlightHandle {
    return this.highlightHandle ??= acquireHighlightHandle(this.host, this.host.ownerDocument, {
      onFallbackUnwrap: () => {
        if (this.host.isConnected) this.discardFallbackNodeCache(this.observedRoot);
      },
    });
  }

  private paintHighlights(root: Element | null): void {
    if (!this.host.isConnected || !root) {
      this.highlightHandle?.release();
      this.highlightHandle = undefined;
      return;
    }
    const hasTextHighlight = this.host.highlights.some((highlight) => highlight.anchor.kind === 'text-quote');
    if (!hasTextHighlight && !this.highlightHandle) return;
    const handle = this.acquireHandle();
    if (
      this.lastPaintRoot === root
      && this.lastPaintMappingGeneration === this.text.nodeGeneration
      && this.lastPaintHighlights === this.host.highlights
      && this.lastPaintActiveHighlightId === this.host.activeHighlightId
      && this.lastPaintHandle === handle
      && this.lastPaintLocale === this.locale()
    ) return;
    if (handle.prepareRepaint()) this.discardFallbackNodeCache(root);
    const resolved = hasTextHighlight
      ? resolveHighlightRanges(this.currentText(root).indexOf(root), this.host.highlights, this.host.activeHighlightId)
      : { ranges: [], active: null };
    paintHighlightTones(handle, resolved.ranges, resolved.active);
    if (resolved.ranges.length > 0 || resolved.active !== null) this.discardFallbackNodeCache(root);
    this.lastPaintRoot = root;
    this.lastPaintMappingGeneration = this.text.nodeGeneration;
    this.lastPaintHighlights = this.host.highlights;
    this.lastPaintActiveHighlightId = this.host.activeHighlightId;
    this.lastPaintHandle = handle;
    this.lastPaintLocale = this.locale();
  }
}
