import { nothing, type TemplateResult } from 'lit';
import type { LyraAnchor, LyraHighlight } from '../../../internal/document-anchors.js';
import { trackLazyChildLoad } from '../../../internal/lazy-children.js';
import type { LazyPartFailures } from '../../../internal/lazy-part-failures.js';
import type { ViewerSearchState } from '../../../internal/viewer-search.js';
import type { HighlightLayerItem, LyraHighlightLayer } from '../highlight-layer/highlight-layer.class.js';
import {
  pdfViewportTransform,
  snapshotPdfAnnotations,
  snapshotPdfFormValues,
  type LyraPdfAnnotation,
  type LyraPdfFormValues,
  type LyraPdfRect,
} from './pdf-annotation-model.js';
import type { PdfDrawingController, PdfPageGeometry } from './pdf-annotation-runtime.js';
import type {
  PdfAnnotationRuntime,
  PdfAnnotationsController,
  PdfAnnotationsHooks,
  PdfAnnotationsHost,
  PdfCommentEditorState,
  PdfSignatureRequestState,
} from './pdf-annotations-controller.js';
import type { PdfFormsController, PdfFormsHooks, PdfFormsHost } from './pdf-forms-controller.js';
import type { PdfDocumentApi, PdfPageApi, PdfViewportApi } from './pdf-loader.js';
import type { PdfPages } from './pdf-page-renderer.js';
import type { PdfPageText } from './pdf-page-text.js';
import type { PdfSearch, PdfSearchMatch } from './pdf-search.js';

type PdfSearchModules = {
  readonly text: typeof import('./pdf-page-text.js');
  readonly search: typeof import('./pdf-search.js');
};
type PdfFormsModule = typeof import('./pdf-forms-controller.js');
type PdfAnnotationsModule = typeof import('./pdf-annotations-controller.js');

const EMPTY_ANNOTATIONS: readonly LyraPdfAnnotation[] = Object.freeze([]);
const EMPTY_FORM_VALUES: LyraPdfFormValues = Object.freeze(Object.create(null) as Record<string, never>);
const EMPTY_HIGHLIGHT_MAP = new Map<number, HighlightLayerItem[]>();

const defaultLoaders = {
  text: (): Promise<typeof import('./pdf-page-text.js')> => import('./pdf-page-text.js'),
  search: (): Promise<typeof import('./pdf-search.js')> => import('./pdf-search.js'),
  forms: (): Promise<PdfFormsModule> => import('./pdf-forms-controller.js'),
  annotations: (): Promise<PdfAnnotationsModule> => import('./pdf-annotations-controller.js'),
};
let loaders = defaultLoaders;
let searchModules: PdfSearchModules | undefined;
let searchModulesPromise: Promise<PdfSearchModules> | undefined;
let formsModule: PdfFormsModule | undefined;
let formsModulePromise: Promise<PdfFormsModule> | undefined;
let annotationsModule: PdfAnnotationsModule | undefined;
let annotationsModulePromise: Promise<PdfAnnotationsModule> | undefined;

/** @internal Resets cached lazy modules and optionally overrides dynamic loaders for tests. */
export function setPdfLazyBridgeLoadersForTest(overrides?: Partial<typeof defaultLoaders>): void {
  searchModules = undefined;
  searchModulesPromise = undefined;
  formsModule = undefined;
  formsModulePromise = undefined;
  annotationsModule = undefined;
  annotationsModulePromise = undefined;
  loaders = overrides ? { ...defaultLoaders, ...overrides } : defaultLoaders;
}

function loadPdfSearchModules(): Promise<PdfSearchModules> {
  return (searchModulesPromise ??= Promise.all([
    loaders.text(),
    loaders.search(),
  ]).then(
    ([text, search]) => {
      searchModules = { text, search };
      return searchModules;
    },
    (error: unknown) => {
      searchModulesPromise = undefined;
      throw error;
    },
  ));
}

function loadPdfFormsModule(): Promise<PdfFormsModule> {
  return (formsModulePromise ??= loaders.forms().then(
    (mod) => {
      formsModule = mod;
      return mod;
    },
    (error: unknown) => {
      formsModulePromise = undefined;
      throw error;
    },
  ));
}

function loadPdfAnnotationsModule(): Promise<PdfAnnotationsModule> {
  return (annotationsModulePromise ??= loaders.annotations().then(
    (mod) => {
      annotationsModule = mod;
      return mod;
    },
    (error: unknown) => {
      annotationsModulePromise = undefined;
      throw error;
    },
  ));
}

export interface PdfSearchBridgeHost extends HTMLElement {
  readonly page: number;
  readonly highlights: readonly LyraHighlight[];
  readonly activeHighlightId: string | null;
  readonly updateComplete: Promise<boolean>;
  getPageText(page: number): Promise<string>;
}

/** Lazy host bridge for `PdfPageText` and `PdfSearch` (text-quote indexing, highlights, search). */
export class PdfSearchBridge {
  #text?: PdfPageText;
  #search?: PdfSearch;
  #pending?: Promise<void>;
  #requested = false;
  #anchorGeneration = 0;
  #searchGeneration = 0;
  readonly #layers = new Map<number, LyraHighlightLayer>();
  readonly #layerRefs = new Map<number, (element: Element | undefined) => void>();

  constructor(
    private readonly host: PdfSearchBridgeHost,
    private readonly pages: PdfPages,
    private readonly state: ViewerSearchState<PdfSearchMatch[]>,
    private readonly navigate: (page: number) => void,
    private readonly onHighlightLayerMounted: () => void,
    private readonly failures?: LazyPartFailures,
  ) {}

  #attachSync(): { readonly text: PdfPageText; readonly search: PdfSearch } | undefined {
    if (this.#text && this.#search) return { text: this.#text, search: this.#search };
    if (!searchModules) return undefined;
    const text = new searchModules.text.PdfPageText(this.host, this.pages);
    const search = new searchModules.search.PdfSearch(this.host, this.pages, text, this.state, this.navigate);
    this.#text = text;
    this.#search = search;
    // Another viewer may have loaded the module after this one failed to; the same holds below.
    this.failures?.forget('text');
    for (const [pageNumber, layer] of this.#layers) {
      search.highlightLayerRef(pageNumber)(layer);
    }
    return { text, search };
  }

  /** `requested` marks a load the user or the application waits for, whose repeated failure is said again. */
  #ensureLoaded(requested = false): Promise<void> {
    if (this.#attachSync()) return Promise.resolve();
    if (requested) this.#requested = true;
    if (this.#pending) return this.#pending;
    const work = loadPdfSearchModules().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.#settle(true);
        const attached = this.#attachSync()!;
        if (this.host.isConnected && this.host.highlights.length > 0) {
          attached.search.resolveMountedPageHighlights();
        }
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.#settle(false);
      },
    );
    this.#pending = work;
    return work;
  }

  #settle(loaded: boolean): void {
    this.failures?.settle('text', loaded, this.#requested);
    this.#requested = false;
  }

  prepareTextRuntime(): Promise<void> {
    return this.#ensureLoaded();
  }

  get textController(): PdfPageText | undefined {
    return this.#text;
  }

  get searchController(): PdfSearch | undefined {
    return this.#search;
  }

  get highlights(): Map<number, HighlightLayerItem[]> {
    return this.#search?.highlights ?? EMPTY_HIGHLIGHT_MAP;
  }

  get scopeBuilds(): number {
    return this.#text?.scopeBuilds ?? 0;
  }

  scanCount(pageNumber: number): number {
    return this.#text?.scanCount(pageNumber) ?? 0;
  }

  pageForNode(node: Node): number | null {
    if (this.#text) return this.#text.pageForNode(node);
    for (const [pageNumber, container] of this.pages.layers) {
      if (container.contains(node)) return pageNumber;
    }
    return null;
  }

  selectionAnchor(pageNumber: number, range: Range): LyraAnchor | null {
    const attached = this.#attachSync();
    return attached ? attached.text.selectionAnchor(pageNumber, range) : null;
  }

  getPageText(page: number): Promise<string> {
    const ready = this.#attachSync();
    if (ready) return ready.text.getPageText(page);
    // The request belongs to the document of this call, also when another one opens during the load.
    const doc = this.pages.currentDocument()?.doc;
    if (!doc) return Promise.reject(new Error('No PDF document is loaded.'));
    return this.#ensureLoaded().then(() => {
      if (!this.#text) throw new Error('PDF text engine is unavailable.');
      if (this.pages.currentDocument()?.doc !== doc) {
        throw new (this.host.ownerDocument.defaultView?.DOMException ?? DOMException)('Superseded', 'AbortError');
      }
      return this.#text.getPageText(page);
    });
  }

  cancelAnchor(): void {
    this.#anchorGeneration++;
    this.#search?.cancelAnchor();
  }

  async applyAnchor(anchor: LyraAnchor): Promise<boolean> {
    const generation = this.#anchorGeneration;
    await this.#ensureLoaded(true);
    this.pages.pageRevision(); // a page changed since the last update retires the anchor here
    if (generation !== this.#anchorGeneration || !this.#search) return false;
    return this.#search.applyAnchor(anchor);
  }

  async search(query: string): Promise<number> {
    const generation = this.#searchGeneration;
    const pageRevision = this.pages.pageRevision();
    await this.#ensureLoaded(true);
    return this.#search && generation === this.#searchGeneration ? this.#search.search(query, pageRevision) : 0;
  }

  async stepSearch(direction: 1 | -1): Promise<boolean> {
    if (!this.#search) return false;
    return this.#search.stepSearch(direction);
  }

  resetSearchState(): void {
    this.#searchGeneration++;
    if (this.#search) this.#search.resetSearchState();
    else this.state.reset();
  }

  clearSearchPaint(container?: HTMLElement): void {
    this.#search?.clearSearchPaint(container);
  }

  clearIndexes(): void {
    this.#text?.clearIndexes();
  }

  clearText(): void {
    this.#text?.clear();
  }

  clearHighlights(): void {
    this.#search?.highlights.clear();
  }

  clearResources(): void {
    this.#search?.clearResources();
    this.#layers.clear();
    this.#layerRefs.clear();
  }

  resolveMountedPageHighlights(): void {
    const attached = this.#attachSync();
    if (attached) {
      attached.search.resolveMountedPageHighlights();
      return;
    }
    if (this.host.highlights.length === 0) {
      for (const layer of this.#layers.values()) {
        if (layer.items && layer.items.length > 0) layer.items = [];
      }
      return;
    }
    const work = this.#ensureLoaded();
    trackLazyChildLoad(this.host, work);
  }

  updateActiveHighlight(): void {
    if (this.#search) {
      this.#search.updateActiveHighlight();
      return;
    }
    for (const layer of this.#layers.values()) {
      layer.activeHighlightId = this.host.activeHighlightId;
    }
  }

  resizeHighlights(pageNumber: number, viewport: { width: number; height: number }): void {
    if (this.#search) {
      this.#search.resizeHighlights(pageNumber, viewport);
      return;
    }
    const layer = this.#layers.get(pageNumber);
    if (layer) {
      layer.style.width = `${viewport.width}px`;
      layer.style.height = `${viewport.height}px`;
    }
  }

  releaseHighlights(pageNumber: number): void {
    this.#search?.releaseHighlights(pageNumber);
  }

  invalidateTextLayer(pageNumber: number): void {
    this.#text?.invalidate(pageNumber);
  }

  textLayerReady(pageNumber: number): void {
    const attached = this.#attachSync();
    if (attached) attached.search.textLayerReady(pageNumber);
    else if (this.host.highlights.length > 0) this.resolveMountedPageHighlights();
  }

  hitTest(pageNumber: number, canvas: HTMLCanvasElement, event: MouseEvent): string | undefined {
    return this.#search?.hitTest(pageNumber, canvas, event);
  }

  highlightLayerRef(pageNumber: number): (element: Element | undefined) => void {
    let callback = this.#layerRefs.get(pageNumber);
    if (!callback) {
      callback = (element) => {
        if (!element) {
          this.#layers.delete(pageNumber);
          if (this.#layerRefs.get(pageNumber) === callback) this.#layerRefs.delete(pageNumber);
          this.#search?.highlightLayerRef(pageNumber)(undefined);
          return;
        }
        const layer = element as LyraHighlightLayer;
        this.#layers.set(pageNumber, layer);
        this.onHighlightLayerMounted();
        if (this.#search) {
          this.#search.highlightLayerRef(pageNumber)(element);
          return;
        }
        layer.items = [];
        layer.activeHighlightId = this.host.activeHighlightId;
        const canvas = this.pages.canvases.get(pageNumber);
        if (canvas?.style.width) {
          layer.style.width = canvas.style.width;
          layer.style.height = canvas.style.height;
        }
        if (this.host.highlights.length > 0) {
          trackLazyChildLoad(this.host, this.#ensureLoaded());
        }
      };
      this.#layerRefs.set(pageNumber, callback);
    }
    return callback;
  }
}

/** Lazy host bridge for `PdfFormsController` (AcroForm fields and external PDF link annotations). */
export class PdfFormsBridge {
  #controller?: PdfFormsController;
  #pending?: Promise<void>;
  #formValues: LyraPdfFormValues = EMPTY_FORM_VALUES;
  #formValuesSource: unknown = EMPTY_FORM_VALUES;
  readonly #pageGeometries = new Map<number, PdfPageGeometry>();
  readonly #mountedPages = new Map<number, { page: PdfPageApi; doc: PdfDocumentApi }>();

  constructor(
    private readonly host: PdfFormsHost,
    private readonly hooks: PdfFormsHooks,
    private readonly failures?: LazyPartFailures,
  ) {}

  #attachSync(): PdfFormsController | undefined {
    if (this.#controller) return this.#controller;
    if (!formsModule) return undefined;
    const controller = new formsModule.PdfFormsController(this.host, this.hooks);
    controller.syncInitialState({
      formValues: this.#formValues,
      source: this.#formValuesSource,
      pageGeometries: this.#pageGeometries,
      mountedPages: this.#mountedPages,
    });
    this.#pageGeometries.clear();
    this.#mountedPages.clear();
    this.#controller = controller;
    this.failures?.forget('forms');
    return controller;
  }

  ensureLoaded(): void {
    if (this.#attachSync() || this.#pending) return;
    const work = loadPdfFormsModule().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('forms', true);
        const pages = [...this.#mountedPages.keys()];
        this.#attachSync();
        if (this.host.isConnected && this.host.forms) {
          // Those pages were painted with their form fields, which now have native controls.
          for (const pageNumber of pages) this.hooks.rerenderPage(pageNumber);
          this.hooks.refreshPageRows();
        }
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('forms', false);
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
  }

  get formValues(): LyraPdfFormValues {
    return this.#controller ? this.#controller.formValues : this.#formValues;
  }

  set formValues(value: LyraPdfFormValues) {
    if (this.#controller) {
      this.#controller.formValues = value;
      return;
    }
    if (value === this.#formValues || value === this.#formValuesSource) return;
    const previous = this.#formValues;
    this.#formValuesSource = value;
    this.#formValues = snapshotPdfFormValues(value);
    this.host.requestUpdate('formValues', previous);
  }

  get pageGeometries(): ReadonlyMap<number, PdfPageGeometry> {
    return this.#controller ? this.#controller.pageGeometries : this.#pageGeometries;
  }

  hasNativeFields(pageNumber: number): boolean {
    return this.#controller ? this.#controller.hasNativeFields(pageNumber) : false;
  }

  releasePage(pageNumber: number): void {
    if (this.#controller) {
      this.#controller.releasePage(pageNumber);
      return;
    }
    this.#pageGeometries.delete(pageNumber);
    this.#mountedPages.delete(pageNumber);
  }

  reset(): void {
    if (this.#controller) {
      this.#controller.reset();
      return;
    }
    this.#pageGeometries.clear();
    this.#mountedPages.clear();
  }

  prepareAnnotations(pageNumber: number, page: PdfPageApi, doc: PdfDocumentApi, viewport: PdfViewportApi): void {
    const controller = this.#attachSync();
    if (controller) {
      controller.prepareAnnotations(pageNumber, page, doc, viewport);
      return;
    }
    this.#mountedPages.set(pageNumber, { page, doc });
    const geometry = this.#pageGeometries.get(pageNumber);
    const transform = pdfViewportTransform(viewport);
    if (
      !geometry
      || geometry.width !== viewport.width
      || geometry.height !== viewport.height
      || geometry.transform.some((value, index) => value !== transform[index])
    ) {
      this.#pageGeometries.set(pageNumber, Object.freeze({ transform, width: viewport.width, height: viewport.height }));
      if (this.hooks.annotationRuntime()) this.hooks.refreshPageRows();
    }
    if (this.host.forms || (this.host.links !== 'off' && typeof page.getAnnotations === 'function')) {
      this.ensureLoaded();
    }
  }

  ensureMountedLinks(): void {
    if (this.#controller) {
      this.#controller.ensureMountedLinks();
      return;
    }
    if (this.host.links === 'off') return;
    for (const entry of this.#mountedPages.values()) {
      if (typeof entry.page.getAnnotations === 'function') {
        this.ensureLoaded();
        return;
      }
    }
  }

  renderFormLayer(pageNumber: number): TemplateResult | typeof nothing {
    return this.#controller ? this.#controller.renderFormLayer(pageNumber) : nothing;
  }

  renderLinkLayer(pageNumber: number): TemplateResult | typeof nothing {
    return this.#controller ? this.#controller.renderLinkLayer(pageNumber) : nothing;
  }
}

/** Lazy host bridge for `PdfAnnotationsController`; loads only when annotations or forms are opted in. */
export class PdfAnnotationsBridge {
  #controller?: PdfAnnotationsController;
  #pending?: Promise<void>;
  #annotations: readonly LyraPdfAnnotation[] = EMPTY_ANNOTATIONS;
  #annotationsSource: unknown = EMPTY_ANNOTATIONS;
  #annotationsDropped = 0;
  #pendingAnnotationsChanged = false;
  #mounted = false;
  #lastTextSelection?: Range;
  #commentEditor?: PdfCommentEditorState;
  #commentOpener: HTMLElement | null = null;
  #signatureRequest?: PdfSignatureRequestState;
  #signatureDrawn = false;

  constructor(
    private readonly host: PdfAnnotationsHost,
    private readonly hooks: PdfAnnotationsHooks,
    private readonly failures?: LazyPartFailures,
  ) {}

  static loadDefaultRuntime(): Promise<PdfAnnotationRuntime> {
    return import('./pdf-annotation-runtime.js');
  }

  #needsController(): boolean {
    return this.host.annotate
      || this.host.forms
      || this.#annotations.length > 0
      || this.#annotationsDropped > 0
      || this.#commentEditor !== undefined
      || this.#signatureRequest !== undefined;
  }

  #attachSync(): PdfAnnotationsController | undefined {
    if (this.#controller) return this.#controller;
    if (!annotationsModule) return undefined;
    const controller = new annotationsModule.PdfAnnotationsController(this.host, this.hooks);
    controller.syncInitialState({
      annotations: this.#annotations,
      source: this.#annotationsSource,
      dropped: this.#annotationsDropped,
      mounted: this.#mounted,
      lastTextSelection: this.#lastTextSelection,
      commentEditor: this.#commentEditor,
      commentOpener: this.#commentOpener,
      signatureRequest: this.#signatureRequest,
      signatureDrawn: this.#signatureDrawn,
    });
    this.#annotations = EMPTY_ANNOTATIONS;
    this.#annotationsSource = EMPTY_ANNOTATIONS;
    this.#annotationsDropped = 0;
    this.#lastTextSelection = undefined;
    this.#commentEditor = undefined;
    this.#commentOpener = null;
    this.#signatureRequest = undefined;
    this.#signatureDrawn = false;
    this.#controller = controller;
    this.failures?.forget('annotations');
    return controller;
  }

  ensureLoaded(): void {
    if (!this.#needsController()) return;
    const ready = this.#attachSync();
    if (ready) {
      ready.ensureRuntime();
      return;
    }
    if (this.#pending) return;
    const work = loadPdfAnnotationsModule().then(
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('annotations', true);
        const hadAnnotationsChanged = this.#pendingAnnotationsChanged;
        this.#pendingAnnotationsChanged = false;
        const controller = this.#attachSync()!;
        if (hadAnnotationsChanged) controller.onUpdated(new Map([['annotations', undefined]]));
        else controller.ensureRuntime();
        if (this.host.isConnected) {
          this.host.requestUpdate();
          this.hooks.refreshPageRows();
        }
      },
      () => {
        if (this.#pending === work) this.#pending = undefined;
        this.failures?.settle('annotations', false);
      },
    );
    this.#pending = work;
    trackLazyChildLoad(this.host, work);
  }

  get runtime(): PdfAnnotationRuntime | undefined {
    return this.#controller?.runtime;
  }

  get runtimeState(): 'idle' | 'loading' | 'ready' | 'failed' {
    if (this.#controller) return this.#controller.runtimeState;
    return this.#pending ? 'loading' : 'idle';
  }

  get drawingController(): PdfDrawingController | undefined {
    return this.#controller?.drawingController;
  }

  get annotations(): readonly LyraPdfAnnotation[] {
    return this.#controller ? this.#controller.annotations : this.#annotations;
  }

  set annotations(value: readonly LyraPdfAnnotation[]) {
    if (this.#controller) {
      this.#controller.annotations = value;
      return;
    }
    if (value === this.#annotations || value === this.#annotationsSource) return;
    const previous = this.#annotations;
    const snapshot = snapshotPdfAnnotations(value);
    this.#annotationsSource = value;
    this.#annotations = snapshot.annotations;
    this.#annotationsDropped = snapshot.dropped;
    this.host.requestUpdate('annotations', previous);
  }

  get commentEditor(): PdfCommentEditorState | undefined {
    return this.#controller ? this.#controller.commentEditor : this.#commentEditor;
  }

  set commentEditor(value: PdfCommentEditorState | undefined) {
    if (this.#controller) {
      this.#controller.commentEditor = value;
      return;
    }
    if (this.#commentEditor === value) return;
    this.#commentEditor = value;
    this.host.requestUpdate();
    if (value) this.ensureLoaded();
  }

  get commentOpener(): HTMLElement | null {
    return this.#controller ? this.#controller.commentOpener : this.#commentOpener;
  }

  set commentOpener(value: HTMLElement | null) {
    if (this.#controller) this.#controller.commentOpener = value;
    else this.#commentOpener = value;
  }

  get signatureRequest(): PdfSignatureRequestState | undefined {
    return this.#controller ? this.#controller.signatureRequest : this.#signatureRequest;
  }

  set signatureRequest(value: PdfSignatureRequestState | undefined) {
    if (this.#controller) {
      this.#controller.signatureRequest = value;
      return;
    }
    if (this.#signatureRequest === value) return;
    this.#signatureRequest = value;
    this.host.requestUpdate();
    if (value) this.ensureLoaded();
  }

  get signatureDrawn(): boolean {
    return this.#controller ? this.#controller.signatureDrawn : this.#signatureDrawn;
  }

  set signatureDrawn(value: boolean) {
    if (this.#controller) {
      this.#controller.signatureDrawn = value;
      return;
    }
    if (this.#signatureDrawn === value) return;
    this.#signatureDrawn = value;
    this.host.requestUpdate();
  }

  get lastTextSelection(): Range | undefined {
    return this.#controller ? this.#controller.lastTextSelection : this.#lastTextSelection;
  }

  set lastTextSelection(value: Range | undefined) {
    if (this.#controller) this.#controller.lastTextSelection = value;
    else this.#lastTextSelection = value;
  }

  onWillUpdate(changed: Map<PropertyKey, unknown>): void {
    this.#controller?.onWillUpdate(changed);
  }

  onUpdated(changed: Map<PropertyKey, unknown>): void {
    const controller = this.#attachSync();
    if (controller) {
      controller.onUpdated(changed);
      return;
    }
    if (changed.has('annotations') && this.#annotationsDropped > 0) {
      this.#pendingAnnotationsChanged = true;
    }
    if (this.#needsController()) this.ensureLoaded();
    else this.failures?.forget('annotations');
    this.#mounted = true;
  }

  awaitUpdateComplete(updated: Promise<boolean>): Promise<boolean> {
    return this.#controller ? this.#controller.awaitUpdateComplete(updated) : updated;
  }

  disconnect(): void {
    if (this.#controller) {
      this.#controller.disconnect();
      return;
    }
    this.#signatureRequest = undefined;
    this.#signatureDrawn = false;
  }

  resetDocumentState(): void {
    if (this.#controller) {
      this.#controller.resetDocumentState();
      return;
    }
    this.#lastTextSelection = undefined;
    this.#commentEditor = undefined;
    this.#signatureRequest = undefined;
    this.#signatureDrawn = false;
  }

  handleSelectionRange(range: Range): void {
    if (this.#controller) {
      this.#controller.handleSelectionRange(range);
      return;
    }
    this.#lastTextSelection = range.cloneRange();
  }

  openCommentEditor(target: PdfCommentEditorState): void {
    const controller = this.#attachSync();
    if (controller) {
      controller.openCommentEditor(target);
      return;
    }
    this.#commentEditor = target;
    this.host.requestUpdate();
    this.ensureLoaded();
  }

  openSignatureDialog(page: number, rect: LyraPdfRect, field: string | undefined, opener?: HTMLElement | null): void {
    const controller = this.#attachSync();
    if (controller) {
      controller.openSignatureDialog(page, rect, field, opener);
      return;
    }
    this.#signatureRequest = {
      page,
      rect,
      field,
      opener: opener ?? null,
      mode: field ? 'forms' : 'annotate',
      open: true,
    };
    this.host.requestUpdate();
    this.ensureLoaded();
  }

  cancelSignature(): void {
    if (this.#controller) {
      this.#controller.cancelSignature();
      return;
    }
    this.#signatureRequest = undefined;
    this.#signatureDrawn = false;
    this.host.requestUpdate();
  }

  deleteAnnotation(id: string): boolean {
    return this.#controller ? this.#controller.deleteAnnotation(id) : false;
  }

  undo(): boolean {
    return this.#controller ? this.#controller.undo() : false;
  }

  redo(): boolean {
    return this.#controller ? this.#controller.redo() : false;
  }

  renderAnnotationToolbar(): TemplateResult | typeof nothing {
    return this.#controller ? this.#controller.renderAnnotationToolbar() : nothing;
  }

  renderSignatureDialog(): unknown {
    return this.#controller ? this.#controller.renderSignatureDialog() : nothing;
  }

  readonly onBaseKeydown = (event: KeyboardEvent): void => {
    this.#controller?.onBaseKeydown(event);
  };

  renderPageLayer(pageNumber: number): TemplateResult | typeof nothing {
    return this.#controller ? this.#controller.renderPageLayer(pageNumber) : nothing;
  }

  activateAnnotationAt(pageNumber: number, canvas: HTMLCanvasElement, event: MouseEvent): boolean {
    return this.#controller ? this.#controller.activateAnnotationAt(pageNumber, canvas, event) : false;
  }
}
