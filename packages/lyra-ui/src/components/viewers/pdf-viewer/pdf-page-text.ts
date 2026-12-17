import type { LyraAnchor } from '../../../internal/document-anchors.js';
import { buildQuoteAnchor, scopeFromItems, TEXT_QUOTE_LIMITS, type TextQuoteScope } from '../../../internal/text-quote.js';
import { createTextQuoteIndex, type TextQuoteIndex } from '../../../internal/text-quote-index.js';
import { VIEWER_SEARCH_MATCH_LIMIT } from '../viewer-search-limits.js';
import type { PdfPages } from './pdf-page-renderer.js';
import {
  MAX_PDF_TEXT_CHUNKS,
  type PdfTextAccumulator,
  isReadablePdfTextStream,
  appendPdfTextItems,
} from './pdf-text-layer-source.js';

const PAGE_TEXT_CACHE_LIMIT = 64;
const PAGE_SEARCH_INDEX_CACHE_LIMIT = 8;

interface PdfPageTextResult {
  readonly text: string;
  readonly truncated: boolean;
}

interface PdfPageTextCacheEntry {
  promise: Promise<PdfPageTextResult>;
  cancelled: boolean;
  reader?: ReadableStreamDefaultReader<unknown>;
}

export interface PdfPageTextIndex {
  scope: TextQuoteScope;
  index: TextQuoteIndex;
  locale: string;
  sourceText?: string;
  sourceWorkCodeUnits: number;
  container?: HTMLElement;
  mappingDirty?: boolean;
}

/** Raw page reads are shared across queries. A mounted page's index also tracks its live text nodes. */
export class PdfPageText {
  constructor(
    private readonly host: HTMLElement,
    private readonly pages: PdfPages,
  ) {}

  private readonly cache = new Map<number, PdfPageTextCacheEntry>();
  readonly truncated = new Set<number>();
  readonly #rawIndexes = new Map<number, PdfPageTextIndex>();
  private readonly mountedIndexes = new Map<number, PdfPageTextIndex>();
  scopeBuilds = 0;
  /** Retain text across searches beyond the smaller LRU for individual page reads. */
  readonly corpus = new Map<number, PdfPageTextResult>();
  corpusLength = 0;

  clearIndexes(): void {
    this.corpus.clear();
    this.corpusLength = 0;
    this.#rawIndexes.clear();
    this.mountedIndexes.clear();
  }

  invalidate(page: number): void {
    this.mountedIndexes.delete(page);
  }

  markDirty(target: HTMLElement): void {
    for (const cached of this.mountedIndexes.values()) {
      if (cached.container === target) cached.mappingDirty = true;
    }
  }

  selectionAnchor(pageNumber: number, range: Range): LyraAnchor | null {
    const container = this.pages.layers.get(pageNumber);
    if (!container?.contains(range.endContainer)) return null;
    // Unwrapping search marks here would merge the very text nodes `range` and the retained
    // selection point into, collapsing both; the mounted scope already reads through the marks.
    const mounted = this.mountedIndex(pageNumber)!; // the page's text layer is mounted
    const anchor = buildQuoteAnchor(range, mounted.scope);
    return anchor.kind === 'text-quote' ? { ...anchor, page: pageNumber } : anchor;
  }

  pageForNode(node: Node): number | null {
    for (const [pageNumber, container] of this.pages.layers) {
      if (container.contains(node)) return pageNumber;
    }
    return null;
  }

  async getPageText(page: number): Promise<string> {
    const ready = this.pages.currentDocument();
    if (!ready) throw new Error('No PDF document is loaded.');
    const { pageCount } = ready;
    if (!Number.isInteger(page) || page < 1 || page > pageCount) {
      throw new Error(`Page ${page} is out of range (1-${pageCount}).`);
    }
    const cached = this.cache.get(page);
    if (cached) {
      this.cache.delete(page);
      this.cache.set(page, cached); // bump recency (Map iteration order doubles as LRU order)
      return (await cached.promise).text;
    }
    const entry: PdfPageTextCacheEntry = {
      cancelled: false,
      promise: Promise.resolve({ text: '', truncated: false }),
    };
    this.cache.set(page, entry);
    if (this.cache.size > PAGE_TEXT_CACHE_LIMIT) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) this.#evict(oldestKey);
    }
    entry.promise = this.#loadPageText(page, entry);
    void entry.promise.then(
      (result) => {
        // An evicted/replaced promise must never mutate metadata belonging to its successor.
        if (this.cache.get(page) !== entry) return;
        if (result.truncated) this.truncated.add(page);
        else this.truncated.delete(page);
      },
      () => {
        // Conditional identity is essential here: P1 can reject after eviction while a new P2 for
        // the same page is already cached. Unconditionally deleting by page would erase P2 (ABA).
        if (this.cache.get(page) !== entry) return;
        this.cache.delete(page);
        this.truncated.delete(page);
      },
    );
    return (await entry.promise).text;
  }

  #evict(page: number): void {
    const entry = this.cache.get(page);
    if (!entry) return;
    this.cache.delete(page);
    this.truncated.delete(page);
    entry.cancelled = true;
    void entry.reader?.cancel().catch(() => undefined);
  }

  clear(): void {
    for (const entry of this.cache.values()) {
      entry.cancelled = true;
      void entry.reader?.cancel().catch(() => undefined);
    }
    this.cache.clear();
    this.truncated.clear();
    this.clearIndexes();
  }

  async #loadPageText(
    page: number,
    entry: PdfPageTextCacheEntry,
  ): Promise<PdfPageTextResult> {
    const doc = this.pages.currentDocument()?.doc;
    if (!doc) throw new Error('No PDF document is loaded.');
    const pdfPage = await doc.getPage(page);
    const DOMExceptionCtor = this.host.ownerDocument.defaultView?.DOMException ?? DOMException;
    if (entry.cancelled || this.pages.currentDocument()?.doc !== doc) {
      throw new DOMExceptionCtor('Superseded', 'AbortError');
    }
    const accumulator: PdfTextAccumulator = {
      chunks: [],
      length: 0,
      inspectedItems: 0,
      truncated: false,
    };
    const source = pdfPage.streamTextContent?.();
    // getTextContent() would drain the whole stream before we can enforce the page limit.
    if (!isReadablePdfTextStream(source)) throw new Error('PDF text streaming is unavailable.');
    const reader = source.getReader();
    entry.reader = reader;
    let inspectedChunks = 0;
    try {
      while (inspectedChunks++ < MAX_PDF_TEXT_CHUNKS) {
        const result = await reader.read();
        if (entry.cancelled || this.pages.currentDocument()?.doc !== doc) {
          void reader.cancel().catch(() => undefined);
          throw new DOMExceptionCtor('Superseded', 'AbortError');
        }
        if (result.done) break;
        const value = result.value;
        appendPdfTextItems(
          value && typeof value === 'object' && 'items' in value ? value.items : undefined,
          accumulator,
        );
        if (accumulator.truncated) {
          void reader.cancel().catch(() => undefined);
          break;
        }
      }
      if (inspectedChunks > MAX_PDF_TEXT_CHUNKS) {
        accumulator.truncated = true;
        void reader.cancel().catch(() => undefined);
      }
    } finally {
      if (entry.reader === reader) entry.reader = undefined;
      reader.releaseLock();
    }
    if (entry.cancelled || this.pages.currentDocument()?.doc !== doc) {
      throw new DOMExceptionCtor('Superseded', 'AbortError');
    }
    return { text: accumulator.chunks.join(''), truncated: accumulator.truncated };
  }

  rawIndex(
    pageNumber: number,
    raw: string,
    maxCorpusCodeUnits = TEXT_QUOTE_LIMITS.maxCorpusCodeUnits,
    maxNormalizationWorkCodeUnits = TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits,
    truncated = this.truncated.has(pageNumber),
  ): PdfPageTextIndex {
    const fullLimits = maxCorpusCodeUnits === TEXT_QUOTE_LIMITS.maxCorpusCodeUnits
      && maxNormalizationWorkCodeUnits === TEXT_QUOTE_LIMITS.maxNormalizationWorkCodeUnits;
    const cacheable = fullLimits && raw.length <= TEXT_QUOTE_LIMITS.maxNodeCodeUnits;
    const cached = this.#rawIndexes.get(pageNumber);
    if (
      cacheable
      && cached
      && cached.locale === this.pages.locale()
      && cached.sourceText === raw
    ) {
      this.#rawIndexes.delete(pageNumber);
      this.#rawIndexes.set(pageNumber, cached);
      return cached;
    }
    const inspectedRaw = raw.slice(0, Math.min(
      raw.length,
      TEXT_QUOTE_LIMITS.maxNodeCodeUnits,
      maxNormalizationWorkCodeUnits,
    ));
    const element = this.host.ownerDocument.createElement('span');
    element.textContent = inspectedRaw;
    const scope = scopeFromItems([{ text: inspectedRaw, element }], {
      maxCorpusCodeUnits,
      maxNormalizationWorkCodeUnits,
    });
    if (inspectedRaw.length !== raw.length) scope.truncated = true;
    this.scopeBuilds++;
    const locale = this.pages.locale();
    const created: PdfPageTextIndex = {
      scope,
      index: createTextQuoteIndex(scope, locale, { maxMatches: VIEWER_SEARCH_MATCH_LIMIT }),
      locale,
      sourceText: raw.length <= TEXT_QUOTE_LIMITS.maxNodeCodeUnits ? raw : undefined,
      sourceWorkCodeUnits: inspectedRaw.length,
    };
    if (truncated) scope.truncated = true;
    if (cacheable) {
      this.#rawIndexes.set(pageNumber, created);
      if (this.#rawIndexes.size > PAGE_SEARCH_INDEX_CACHE_LIMIT) {
        const oldest = this.#rawIndexes.keys().next().value;
        if (oldest !== undefined) this.#rawIndexes.delete(oldest);
      }
    }
    return created;
  }

  private mountedScope(container: HTMLElement): TextQuoteScope {
    const items: Array<{
      text: string;
      element: HTMLElement;
      node: Text;
      joinBefore: boolean;
    }> = [];
    const doc = container.ownerDocument;
    const showAll = doc.defaultView?.NodeFilter.SHOW_ALL ?? 0xffffffff;
    const textNodeType = doc.defaultView?.Node.TEXT_NODE ?? 3;
    const walker = doc.createTreeWalker(container, showAll);
    const textRunOwners = new WeakMap<Node, HTMLElement | null>();
    textRunOwners.set(container, null);
    let traversed = 0;
    let traversalTruncated = false;
    let previousRun: HTMLElement | null = null;
    let node: Node | null;
    while ((node = walker.nextNode())) {
      traversed++;
      if (traversed > TEXT_QUOTE_LIMITS.maxTraversalNodes) {
        traversalTruncated = true;
        break;
      }
      const parentRun = node.parentNode ? textRunOwners.get(node.parentNode) ?? null : null;
      const run = node.nodeType === 1 && (node as Element).localName === 'span'
        ? parentRun ?? node as HTMLElement
        : parentRun;
      textRunOwners.set(node, run);
      if (node.nodeType !== textNodeType) continue;
      const textNode = node as Text;
      // The walker is rooted at an element, so every text node it yields has an element parent.
      const element = textNode.parentElement!;
      items.push({
        text: textNode.data,
        element,
        node: textNode,
        // Text descendants within one pdf.js run concatenate exactly. A new positioned span needs
        // the synthetic reading-order space that scopeFromItems traditionally supplies.
        joinBefore: items.length === 0 || run !== previousRun,
      });
      previousRun = run;
    }
    const scope = scopeFromItems(items);
    if (traversalTruncated) scope.truncated = true;
    this.scopeBuilds++;
    return scope;
  }

  /** Null only while the page has no mounted text layer. */
  mountedIndex(pageNumber: number): PdfPageTextIndex | null {
    const container = this.pages.layers.get(pageNumber);
    if (!container) return null;
    const cached = this.mountedIndexes.get(pageNumber);
    if (
      cached
      && cached.container === container
      && cached.locale === this.pages.locale()
      && !cached.mappingDirty
    ) return cached;
    const scope = this.mountedScope(container);
    if (
      cached
      && cached.container === container
      && cached.locale === this.pages.locale()
      && cached.index.rebindScope(scope)
    ) {
      cached.scope = scope;
      cached.mappingDirty = false;
      return cached;
    }
    const locale = this.pages.locale();
    const created: PdfPageTextIndex = {
      scope,
      index: createTextQuoteIndex(scope, locale, { maxMatches: VIEWER_SEARCH_MATCH_LIMIT }),
      locale,
      sourceWorkCodeUnits: scope.text.length,
      container,
      mappingDirty: false,
    };
    this.mountedIndexes.set(pageNumber, created);
    return created;
  }

  scanCount(pageNumber: number): number {
    return this.mountedIndexes.get(pageNumber)?.index.scanCount ?? 0;
  }
}
