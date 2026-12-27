import { NavigationIntent } from '../../../internal/navigation-intent.js';
import { nothing, type TemplateResult } from 'lit';
import type { LyraAnchor } from '../../../internal/document-anchors.js';
import type { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import type { HighlightHandle, ResolvedHighlightRange } from '../../../internal/text-highlights.js';
import type { TextQuoteScope } from '../../../internal/text-quote.js';
import type { TextQuoteIndex } from '../../../internal/text-quote-index.js';
import type { DocxTextRuntime, DocxTextRuntimeHooks, DocxTextRuntimeHost } from './docx-text-runtime.js';

type DocxTextRuntimeModule = typeof import('./docx-text-runtime.js');

const EMPTY_RANGES: ResolvedHighlightRange[] = [];
const EMPTY_MARKS: HTMLElement[] = [];

const defaultImportDocxTextRuntime = (): Promise<DocxTextRuntimeModule> => import('./docx-text-runtime.js');
let importDocxTextRuntime = defaultImportDocxTextRuntime;
let runtimeModule: DocxTextRuntimeModule | undefined;
let runtimeModulePromise: Promise<DocxTextRuntimeModule> | undefined;

/** @internal Resets cached runtime state and optionally overrides the dynamic loader for tests. */
export function setDocxTextRuntimeLoaderForTest(loader?: () => Promise<DocxTextRuntimeModule>): void {
  runtimeModule = undefined;
  runtimeModulePromise = undefined;
  importDocxTextRuntime = loader ?? defaultImportDocxTextRuntime;
}

function loadDocxTextRuntime(): Promise<DocxTextRuntimeModule> {
  return (runtimeModulePromise ??= importDocxTextRuntime().then(
    (mod) => {
      runtimeModule = mod;
      return mod;
    },
    (error: unknown) => {
      runtimeModulePromise = undefined;
      throw error;
    },
  ));
}

/** Lazy host bridge for `DocxTextRuntime`; keeps text-quote, search, and highlight machinery out of the eager bundle. */
export class DocxTextBridge {
  #runtime?: DocxTextRuntime;
  #pending?: Promise<DocxTextRuntime | undefined>;
  #requested = false;
  /** Changes when a clear, a content change or a detach retires a search that still waits for the runtime. */
  #searchIntent = 0;
  /** Orders jumps, searches and search steps, which can all wait for the text code. */
  readonly navigation: NavigationIntent<Element>;

  constructor(
    private readonly host: DocxTextRuntimeHost,
    private readonly hooks: DocxTextRuntimeHooks,
    private readonly failures?: LazyPartFailures,
  ) {
    this.navigation = new NavigationIntent(() => hooks.contentRoot() ?? undefined);
  }

  #attachSync(): DocxTextRuntime | undefined {
    if (this.#runtime) return this.#runtime;
    if (!runtimeModule) return undefined;
    this.#runtime = new runtimeModule.DocxTextRuntime(this.host, this.hooks);
    // Another viewer may have loaded the module after this one failed to.
    this.failures?.forget('text');
    return this.#runtime;
  }

  /** `requested` marks a load the user or the application waits for, whose repeated failure is said again. */
  ensureLoaded(requested = false): Promise<DocxTextRuntime | undefined> {
    const ready = this.#attachSync();
    if (ready) return Promise.resolve(ready);
    if (requested) this.#requested = true;
    if (this.#pending) return this.#pending;
    const work = loadDocxTextRuntime().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.#settle(true);
        return this.#attachSync();
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.#settle(false);
        return undefined;
      },
    );
    this.#pending = work;
    return work;
  }

  #settle(loaded: boolean): void {
    this.failures?.settle('text', loaded, this.#requested);
    this.#requested = false;
  }

  get highlightHandle(): HighlightHandle | undefined {
    return this.#runtime?.highlightHandle;
  }

  get resolvedHighlightRanges(): ResolvedHighlightRange[] {
    return this.#runtime?.resolvedHighlightRanges ?? EMPTY_RANGES;
  }

  get paintedSearchMarks(): HTMLElement[] {
    return this.#runtime?.paintedSearchMarks ?? EMPTY_MARKS;
  }

  get textIndexCache(): { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } | null {
    return this.#runtime?.textIndexCache ?? null;
  }

  set textIndexCache(value: { scope: TextQuoteScope; index: TextQuoteIndex; locale: string } | null) {
    if (this.#runtime) this.#runtime.textIndexCache = value;
  }

  get searchQuery(): string {
    return this.#runtime?.searchQuery ?? '';
  }

  invalidateIndex(resetMappingDirty = false): void {
    this.#runtime?.invalidateIndex(resetMappingDirty);
  }

  releaseDetached(): void {
    this.#searchIntent += 1;
    this.#runtime?.releaseDetached();
  }

  resetSearchForContentChange(): void {
    this.#searchIntent += 1;
    this.#runtime?.resetSearchForContentChange();
  }

  resetResolvedHighlightActions(): void {
    if (this.#runtime) this.#runtime.resetResolvedHighlightActions();
    else this.hooks.setResolvedHighlightActions([]);
  }

  async applyAnchor(root: Element, anchor: LyraAnchor, request = this.navigation.begin()): Promise<boolean> {
    const runtime = await this.ensureLoaded(true);
    return runtime !== undefined && request.current && runtime.applyAnchor(root, anchor) && request.claim();
  }

  computeSelectionAnchor(root: Element, range: Range): LyraAnchor | null {
    const runtime = this.#attachSync();
    return runtime ? runtime.computeSelectionAnchor(root, range) : null;
  }

  repaintHighlights(): void {
    const runtime = this.#attachSync();
    if (runtime) {
      runtime.repaintHighlights();
      return;
    }
    if (this.host.highlights.length === 0) {
      if (this.hooks.getResolvedHighlightActions().length > 0) {
        queueMicrotask(() => {
          if (this.host.isConnected && this.host.highlights.length === 0) {
            this.hooks.setResolvedHighlightActions([]);
          }
        });
      }
      return;
    }
    void this.ensureLoaded().then((loaded) => {
      if (loaded && this.host.isConnected) loaded.repaintHighlights();
    });
  }

  updateActiveHighlight(): void {
    const runtime = this.#attachSync();
    if (runtime) runtime.updateActiveHighlight();
    else if (this.host.highlights.length > 0) this.repaintHighlights();
  }

  onContentClick(event: MouseEvent): void {
    this.#runtime?.onContentClick(event);
  }

  renderHighlightActions(): TemplateResult | typeof nothing {
    return this.#runtime ? this.#runtime.renderHighlightActions() : nothing;
  }

  async search(query: string): Promise<number> {
    const intent = this.#searchIntent;
    const request = this.navigation.begin();
    const runtime = await this.ensureLoaded(true);
    return runtime && intent === this.#searchIntent ? runtime.search(query, request) : 0;
  }

  stepSearch(direction: 1 | -1): boolean {
    return this.#runtime ? this.#runtime.stepSearch(direction, this.navigation.begin()) : false;
  }

  clearSearch(): void {
    this.#searchIntent += 1;
    if (this.#runtime) {
      this.#runtime.clearSearch();
      return;
    }
    this.hooks.emitSearchChange({
      query: '',
      matchCount: 0,
      matchCountExact: true,
      activeIndex: -1,
    });
  }
}
