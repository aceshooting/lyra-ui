import type { LyraHighlight } from '../../../internal/document-anchors.js';
import type { LyraElement } from '../../../internal/lyra-element.js';
import type { HighlightHandle, ResolvedHighlightRange } from '../../../internal/text-highlights.js';
import type { TextQuoteIndex } from '../../../internal/text-quote-index.js';
import type { IncrementalTextQuoteScope, TextQuoteScope } from '../../../internal/text-quote.js';
import { loadQuoteRuntime, quoteRuntime, type MarkdownQuoteRuntime } from './markdown-lazy-modules.js';

interface TextQuoteEntry {
  readonly root: Element;
  readonly locale: string;
  scope: TextQuoteScope;
  index?: TextQuoteIndex;
  mappingDirty: boolean;
}

export interface MarkdownQuoteSource {
  contentRoot(): Element | null;
  highlights(): readonly LyraHighlight[];
  activeId(): string | null;
  locale(): string;
  streaming(): boolean;
  /** Whether the content grows block by block, so that its settled text is read once. */
  progressive(): boolean;
  /** First node of the unsettled end of progressive content. */
  unsettled(root: Element): ChildNode | null;
}

/** Finds the quoted passages in rendered Markdown and paints its text highlights. */
export class MarkdownQuoteHighlights {
  /** The painted highlights, for hit tests. */
  ranges: ResolvedHighlightRange[] = [];
  /** The load of the quote code while it runs. */
  loading?: Promise<unknown> | undefined;
  /** How often the text was read. */
  scopeBuilds = 0;
  private handle?: HighlightHandle | undefined;
  private entry?: TextQuoteEntry | undefined;
  private growing?: { root: Element; builder: IncrementalTextQuoteScope } | undefined;
  private repaintTimer?: { view: Window; id: number } | undefined;

  constructor(
    private readonly host: LyraElement,
    private readonly source: MarkdownQuoteSource,
  ) {}

  /** How many quotes were searched in the current text. */
  get scanCount(): number {
    return this.entry?.index?.scanCount ?? 0;
  }

  /** The quote code, or `undefined` until its load has ended; the highlights are painted then. */
  runtime(): MarkdownQuoteRuntime | undefined {
    if (quoteRuntime) return quoteRuntime;
    this.loading ??= loadQuoteRuntime().then(() => {
      this.loading = undefined;
      if (this.host.isConnected && this.source.highlights().length > 0) this.repaint();
    }, () => {
      this.loading = undefined;
    });
    return undefined;
  }

  /** The text changed in place: its nodes are read again, but settled quotes stay known. */
  invalidate(): void {
    if (this.entry) this.entry.mappingDirty = true;
  }

  /** The text was replaced. */
  forget(): void {
    this.entry = undefined;
  }

  release(): void {
    this.ranges = [];
    this.releaseHandle();
    this.forget();
    this.stopGrowing();
    this.cancelRepaint();
  }

  cancelRepaint(): void {
    const timer = this.repaintTimer;
    this.repaintTimer = undefined;
    if (timer) timer.view.clearTimeout(timer.id);
  }

  scheduleRepaint(): void {
    if (this.source.highlights().length === 0 || this.repaintTimer) return;
    const view = this.host.ownerDocument.defaultView;
    if (!view) { this.repaint(); return; }
    const timer = { view, id: 0 };
    timer.id = view.setTimeout(() => {
      this.repaintTimer = undefined;
      if (this.host.isConnected && this.host.ownerDocument.defaultView === view) this.repaint();
    }, 100);
    this.repaintTimer = timer;
  }

  /** The text of the rendered content, read again after a content or locale change. */
  scope(root: Element, runtime: MarkdownQuoteRuntime): TextQuoteScope {
    return this.entryFor(root, runtime).scope;
  }

  /** The occurrence index over the rendered content. */
  index(root: Element, runtime: MarkdownQuoteRuntime): TextQuoteIndex {
    const entry = this.entryFor(root, runtime);
    return entry.index ??= runtime.createTextQuoteIndex(entry.scope, entry.locale);
  }

  repaint(): void {
    this.ranges = [];
    const root = this.source.contentRoot();
    if (!root) return;
    const highlights = this.source.highlights();
    if (highlights.length === 0) {
      this.clearPaint();
      return;
    }
    const runtime = this.runtime();
    if (!runtime) return;
    const { host } = this;
    if (this.source.streaming() && this.source.progressive() && !runtime.supportsCustomHighlights(host.ownerDocument)) {
      this.clearPaint();
      return;
    }
    const handle = this.handle ??= runtime.acquireHighlightHandle(host, host.ownerDocument, { part: 'highlight' });
    if (handle.prepareRepaint()) this.invalidate();
    const index = this.index(root, runtime);
    this.ranges = runtime.paintResolvedHighlights({
      handle,
      highlights,
      activeHighlightId: this.source.activeId(),
      index,
    });
    // Asked again, because painting shows whether the document really takes them.
    if (!runtime.supportsCustomHighlights(host.ownerDocument)) this.invalidate();
  }

  private clearPaint(): void {
    if (this.handle?.prepareRepaint()) this.invalidate();
    this.releaseHandle();
  }

  private releaseHandle(): void {
    this.handle?.release();
    this.handle = undefined;
  }

  private stopGrowing(): void {
    this.growing?.builder.disconnect();
    this.growing = undefined;
  }

  private entryFor(root: Element, runtime: MarkdownQuoteRuntime): TextQuoteEntry {
    const locale = this.source.locale();
    const cached = this.entry;
    if (cached?.root === root && cached.locale === locale && !cached.mappingDirty) return cached;
    let scope: TextQuoteScope;
    if (this.source.progressive()) {
      if (this.growing?.root !== root) {
        this.stopGrowing();
        // At most 2,000 settled groups and the unsettled end, with two Lit markers each, and fixed markers.
        this.growing = { root, builder: new runtime.IncrementalTextQuoteScope(root, { maxTraversalNodes: runtime.TEXT_QUOTE_LIMITS.maxTraversalNodes + 4010 }) };
      }
      scope = this.growing.builder.update(this.source.unsettled(root));
    } else {
      this.stopGrowing();
      scope = runtime.scopeFromElement(root);
    }
    this.scopeBuilds++;
    if (
      cached?.root === root
      && cached.locale === locale
      && (!cached.index || cached.index.rebindScope(scope))
    ) {
      cached.scope = scope;
      cached.mappingDirty = false;
      return cached;
    }
    return this.entry = { root, locale, scope, mappingDirty: false };
  }
}
