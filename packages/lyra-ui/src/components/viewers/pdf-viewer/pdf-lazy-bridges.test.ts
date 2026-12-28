import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { NavigationIntent } from '../../../internal/navigation-intent.js';
import { nothing, type ReactiveController } from 'lit';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { ViewerSearchState } from '../../../internal/viewer-search.js';
import type { LyraHighlightLayer } from '../highlight-layer/highlight-layer.class.js';
import type { LyraPdfAnnotation, LyraPdfAnnotationTool } from './pdf-annotation-model.js';
import type {
  PdfAnnotationsHooks,
  PdfAnnotationsHost,
  PdfCommentEditorState,
  PdfSignatureRequestState,
} from './pdf-annotations-controller.js';
import type { PdfFormsHooks, PdfFormsHost } from './pdf-forms-controller.js';
import {
  PdfAnnotationsBridge,
  PdfFormsBridge,
  PdfSearchBridge,
  setPdfLazyBridgeLoadersForTest,
  type PdfSearchBridgeHost,
} from './pdf-lazy-bridges.js';
import type { PdfDocumentApi, PdfPageApi, PdfViewportApi } from './pdf-loader.js';
import type { PdfLoadState, PdfPages } from './pdf-page-renderer.js';
import type { PdfSearchMatch } from './pdf-search.js';

function createMockViewport(width = 200, height = 300): PdfViewportApi {
  return { width, height, scale: 1, transform: [1, 0, 0, -1, 0, height] };
}

function createMockDoc(withAnnotations = true): { doc: PdfDocumentApi; page: PdfPageApi } {
  const page: PdfPageApi = {
    getViewport: () => createMockViewport(),
    render: () => ({ promise: Promise.resolve(), cancel() {} }),
    getTextContent: async () => ({ items: [] }),
    streamTextContent: () => new ReadableStream({
      start(controller) {
        controller.enqueue({ items: [{ str: 'alpha needle beta', hasEOL: false }] });
        controller.close();
      },
    }),
    ...(withAnnotations ? { getAnnotations: async () => [] } : {}),
  };
  const doc: PdfDocumentApi = {
    numPages: 1,
    getPage: async () => page,
    getDestination: async () => null,
    getPageIndex: async () => 0,
  };
  return { doc, page };
}

async function createSearchHarness() {
  const el = await fixture<HTMLElement>(html`<div></div>`);
  const { doc } = createMockDoc();
  const loadState: PdfLoadState = { kind: 'ready', doc, pageCount: 1 };
  const canvases = new Map<number, HTMLCanvasElement>();
  const layers = new Map<number, HTMLElement>();
  const ready = new Map<number, Promise<void>>();
  const pages: PdfPages = {
    canvases,
    layers,
    ready,
    textPending: () => false,
    jumpTimeout: () => 0,
    heightsSettled: async () => {},
    loadState,
    currentDocument: () => loadState,
    locale: () => 'en',
    navigation: new NavigationIntent(() => loadState),
    showPage: async () => true,
  };
  const state = new ViewerSearchState<PdfSearchMatch[]>(() => [], () => {}, () => {});
  let bridge!: PdfSearchBridge;
  const host = Object.assign(el, {
    page: 1,
    highlights: [] as readonly LyraHighlight[],
    activeHighlightId: null as string | null,
    updateComplete: Promise.resolve(true),
    getPageText: (pageNumber: number) => bridge.getPageText(pageNumber),
  }) as PdfSearchBridgeHost & { highlights: readonly LyraHighlight[]; activeHighlightId: string | null };
  let mountedCallbacks = 0;
  bridge = new PdfSearchBridge(host, pages, state, () => {}, () => { mountedCallbacks++; });
  return { host, pages, state, bridge, getMountedCallbacks: () => mountedCallbacks };
}

async function createFormsHarness() {
  const el = await fixture<HTMLElement>(html`<div></div>`);
  const controllers: ReactiveController[] = [];
  let updates = 0;
  const host = Object.assign(el, {
    forms: false,
    links: 'off' as 'off' | 'event' | 'native',
    requestUpdate(): void { updates++; },
    addController(controller: ReactiveController): void { controllers.push(controller); },
  }) as PdfFormsHost & { forms: boolean; links: 'off' | 'event' | 'native' };
  const { doc, page } = createMockDoc(true);
  const readyState: Extract<PdfLoadState, { kind: 'ready' }> = { kind: 'ready', doc, pageCount: 1 };
  let refreshed = 0;
  const hooks: PdfFormsHooks = {
    locale: () => 'en',
    localize: (key) => key,
    currentDocument: () => readyState,
    annotationRuntime: () => undefined,
    refreshPageRows: () => { refreshed++; },
    rerenderPage: () => {},
    announcePolite: () => {},
    openSignatureDialog: () => {},
    emitFormField: () => {},
    emitLinkActivate: () => true,
  };
  const bridge = new PdfFormsBridge(host, hooks);
  return { host, hooks, bridge, doc, page, getUpdates: () => updates, getRefreshed: () => refreshed };
}

async function createAnnotationsHarness() {
  const el = await fixture<HTMLElement>(html`<div></div>`);
  const controllers: ReactiveController[] = [];
  let updates = 0;
  let refreshed = 0;
  const host = Object.assign(el, {
    annotate: false,
    annotationTool: 'select' as LyraPdfAnnotationTool,
    activeAnnotationId: null as string | null,
    forms: false,
    strings: {},
    updateComplete: Promise.resolve(true),
    renderRoot: el,
    requestUpdate(): void { updates++; },
    addController(controller: ReactiveController): void { controllers.push(controller); },
  }) as PdfAnnotationsHost & { annotate: boolean; forms: boolean };
  const loadState: PdfLoadState = { kind: 'idle' };
  const hooks: PdfAnnotationsHooks = {
    locale: () => 'en',
    direction: () => 'ltr',
    localize: (key) => key,
    loadState: () => loadState,
    currentDocument: () => undefined,
    sourceIdentity: () => ({ source: '', workerSrc: '', cMapUrl: '', standardFontDataUrl: '' }),
    pageGeometries: () => new Map(),
    textLayerContainers: () => new Map(),
    loadRuntime: () => PdfAnnotationsBridge.loadDefaultRuntime(),
    refreshPageRows: () => { refreshed++; },
    rerenderMountedPages: () => {},
    announcePolite: () => {},
    emitRequest: (event, detail, init) => new CustomEvent(event, { detail, cancelable: init.cancelable }),
    emitChange: () => {},
    emitActivate: () => {},
  };
  const bridge = new PdfAnnotationsBridge(host, hooks);
  return { host, hooks, bridge, getUpdates: () => updates, getRefreshed: () => refreshed };
}

describe('PDF lazy bridges', () => {
  afterEach(() => {
    setPdfLazyBridgeLoadersForTest();
  });

  it('covers PdfSearchBridge pre-load defaults, highlight layer staging, load failures, and post-load attachment', async () => {
    setPdfLazyBridgeLoadersForTest();
    const { host, pages, bridge, getMountedCallbacks } = await createSearchHarness();

    const textLayer = await fixture<HTMLElement>(html`<div><span>alpha needle beta</span></div>`);
    const spanText = textLayer.querySelector('span')!.firstChild!;
    pages.layers.set(1, textLayer);

    // Pre-load getters, node lookup, selection, and stepSearch.
    expect(bridge.textController).to.equal(undefined);
    expect(bridge.searchController).to.equal(undefined);
    expect(bridge.highlights.size).to.equal(0);
    expect(bridge.scopeBuilds).to.equal(0);
    expect(bridge.scanCount(1)).to.equal(0);
    expect(bridge.pageForNode(spanText)).to.equal(1);
    expect(bridge.pageForNode(document.body)).to.equal(null);
    const range = document.createRange();
    range.selectNodeContents(spanText);
    expect(bridge.selectionAnchor(1, range)).to.equal(null);
    expect(await bridge.stepSearch(1)).to.equal(false);

    // Pre-load highlight layer staging copies canvas dimensions and manages items/activeId.
    const canvas = document.createElement('canvas');
    canvas.style.width = '200px';
    canvas.style.height = '300px';
    pages.canvases.set(1, canvas);
    const layer = document.createElement('div') as unknown as LyraHighlightLayer;
    bridge.highlightLayerRef(1)(layer);
    expect(getMountedCallbacks()).to.equal(1);
    expect(layer.style.width).to.equal('200px');
    expect(layer.style.height).to.equal('300px');

    host.activeHighlightId = 'h-active';
    bridge.updateActiveHighlight();
    expect(layer.activeHighlightId).to.equal('h-active');

    layer.items = [{ id: 'stale', rects: [] }] as unknown as LyraHighlightLayer['items'];
    bridge.resolveMountedPageHighlights();
    expect(layer.items.length).to.equal(0);
    // Calling again with already-empty items takes the false branch cleanly.
    bridge.resolveMountedPageHighlights();

    // textLayerReady without highlights stays unloaded.
    bridge.textLayerReady(1);
    expect(bridge.searchController).to.equal(undefined);

    // Loader failure paths: getPageText rejects, applyAnchor returns false, search returns 0.
    setPdfLazyBridgeLoadersForTest({
      search: () => Promise.reject(new Error('search chunk missing')),
    });
    const textError = await bridge.getPageText(1).then(() => '', (error: Error) => error.message);
    expect(textError).to.equal('PDF text engine is unavailable.');
    expect(await bridge.applyAnchor({ kind: 'page', page: 1 })).to.equal(false);
    expect(await bridge.search('needle')).to.equal(0);

    // Deferred load cancelled mid-flight causes applyAnchor to return false even after load succeeds.
    let releaseSearch!: (mod: typeof import('./pdf-search.js')) => void;
    setPdfLazyBridgeLoadersForTest({
      search: () => new Promise((resolve) => { releaseSearch = resolve; }),
    });
    const pendingAnchor = bridge.applyAnchor({ kind: 'page', page: 1 });
    bridge.cancelAnchor();
    releaseSearch(await import('./pdf-search.js'));
    expect(await pendingAnchor).to.equal(false);

    // Reset cache and verify highlights on mount and textLayerReady trigger lazy load and resolve.
    setPdfLazyBridgeLoadersForTest();
    const second = await createSearchHarness();
    second.pages.canvases.set(1, canvas);
    second.pages.layers.set(1, textLayer);
    second.host.highlights = [{ id: 'h1', anchor: { kind: 'page', page: 1 } }];
    const layer2 = document.createElement('div') as unknown as LyraHighlightLayer;
    second.bridge.highlightLayerRef(1)(layer2);
    await waitUntil(() => second.bridge.searchController !== undefined);
    expect(second.bridge.highlights.size).to.be.greaterThan(0);

    setPdfLazyBridgeLoadersForTest();
    const third = await createSearchHarness();
    third.host.highlights = [{ id: 'h2', anchor: { kind: 'page', page: 1 } }];
    third.bridge.textLayerReady(1);
    await waitUntil(() => third.bridge.searchController !== undefined);
    third.bridge.clearResources();
  });

  it('rejects a page text request when another document opened while the text code loaded', async () => {
    let release!: (mod: typeof import('./pdf-search.js')) => void;
    setPdfLazyBridgeLoadersForTest({ search: () => new Promise((resolve) => { release = resolve; }) });
    const { pages, bridge } = await createSearchHarness();
    let current: PdfLoadState = pages.loadState;
    Object.defineProperty(pages, 'currentDocument', { value: () => (current.kind === 'ready' ? current : undefined) });
    const request = bridge.getPageText(1).then(() => 'resolved', (error: Error) => error.name);
    current = { kind: 'ready', doc: createMockDoc().doc, pageCount: 1 };
    release(await import('./pdf-search.js'));
    expect(await request).to.equal('AbortError');

    current = { kind: 'idle' } as PdfLoadState;
    setPdfLazyBridgeLoadersForTest();
    const { pages: empty, bridge: unused } = await createSearchHarness();
    Object.defineProperty(empty, 'currentDocument', { value: () => undefined });
    expect(await unused.getPageText(1).then(() => '', (error: Error) => error.message)).to.equal('No PDF document is loaded.');
  });

  it('drops a search that was cleared before the search code answered', async () => {
    let release!: (mod: typeof import('./pdf-search.js')) => void;
    setPdfLazyBridgeLoadersForTest({ search: () => new Promise((resolve) => { release = resolve; }) });
    const { state, bridge } = await createSearchHarness();
    const downloading = bridge.search('needle');
    bridge.resetSearchState();
    release(await import('./pdf-search.js'));
    expect(await downloading).to.equal(0);
    expect(state.query).to.equal('');

    const attached = bridge.search('needle');
    bridge.resetSearchState();
    expect(await attached).to.equal(0);
    expect(state.query).to.equal('');
    void bridge.search('needle');
    await waitUntil(() => state.query === 'needle', 'a later search still runs');
  });

  it('covers PdfFormsBridge pre-load formValues deduplication, link discovery, and loader failure recovery', async () => {
    setPdfLazyBridgeLoadersForTest({
      forms: () => Promise.reject(new Error('forms chunk missing')),
    });
    const { host, bridge, doc, page, getUpdates, getRefreshed } = await createFormsHarness();

    const initialValues = { fieldA: 'one' };
    bridge.formValues = initialValues;
    expect(getUpdates()).to.equal(1);
    // Assigning the same source reference or the frozen snapshot reference is a no-op.
    bridge.formValues = initialValues;
    bridge.formValues = bridge.formValues;
    expect(getUpdates()).to.equal(1);
    expect(bridge.formValues['fieldA']).to.equal('one');

    // Mount a page with links='off' so forms bridge stays unloaded.
    const pageWithoutAnnotations: PdfPageApi = {
      getViewport: () => createMockViewport(),
      render: () => ({ promise: Promise.resolve(), cancel() {} }),
      getTextContent: async () => ({ items: [] }),
    };
    bridge.prepareAnnotations(1, pageWithoutAnnotations, doc, createMockViewport());
    bridge.ensureMountedLinks();
    host.links = 'event';
    // Page without getAnnotations does not load the forms module.
    bridge.ensureMountedLinks();

    // Mount a page with getAnnotations -> triggers ensureLoaded, which fails and clears pending.
    bridge.prepareAnnotations(2, page, doc, createMockViewport());
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.hasNativeFields(2)).to.equal(false);

    // Restore loader and verify ensureMountedLinks loads the controller and refreshes when forms=true.
    setPdfLazyBridgeLoadersForTest();
    host.forms = true;
    bridge.ensureMountedLinks();
    await waitUntil(() => getRefreshed() >= 1);
    expect(bridge.renderFormLayer(2)).to.equal(nothing);
    bridge.reset();
  });

  it('paints pages mounted before the form code again, so their fields are not drawn twice', async () => {
    let release!: (mod: typeof import('./pdf-forms-controller.js')) => void;
    setPdfLazyBridgeLoadersForTest({ forms: () => new Promise((resolve) => { release = resolve; }) });
    const { host, bridge, doc, page, hooks } = await createFormsHarness();
    const painted: number[] = [];
    Object.assign(hooks, { rerenderPage: (pageNumber: number) => { painted.push(pageNumber); } });
    host.forms = true;
    bridge.prepareAnnotations(2, page, doc, createMockViewport());
    bridge.ensureLoaded();
    expect(painted).to.deep.equal([]);
    release(await import('./pdf-forms-controller.js'));
    await waitUntil(() => painted.length > 0);
    expect(painted).to.deep.equal([2]);
  });

  it('keeps edits and undo history when the drawing UI loads', async () => {
    const { host, bridge } = await createAnnotationsHarness();
    host.annotate = true;
    bridge.annotations = [{ id: 'a', kind: 'note', page: 1, point: [10, 10] }];
    bridge.ensureLoaded();
    expect(bridge.deleteAnnotation('a')).to.equal(true);
    await waitUntil(() => bridge.runtime !== undefined);
    expect(bridge.undo()).to.equal(true);
    expect(bridge.annotations.map(entry => entry.id)).to.deep.equal(['a']);
  });

  it('covers PdfAnnotationsBridge pre-load accessors, dialogs, load failures, and post-load delegation', async () => {
    setPdfLazyBridgeLoadersForTest({
      annotations: () => Promise.reject(new Error('annotations chunk missing')),
    });
    const { host, bridge, getUpdates } = await createAnnotationsHarness();

    // Unneeded ensureLoaded returns early without changing state.
    bridge.ensureLoaded();
    expect(bridge.runtimeState).to.equal('idle');
    expect(bridge.deleteAnnotation('a')).to.equal(false);
    expect(bridge.undo()).to.equal(false);
    expect(bridge.redo()).to.equal(false);
    expect(bridge.renderAnnotationToolbar()).to.equal(nothing);
    expect(bridge.renderSignatureDialog()).to.equal(nothing);
    expect(bridge.renderPageLayer(1)).to.equal(nothing);

    // Pre-load commentEditor, commentOpener, signatureRequest, signatureDrawn, lastTextSelection.
    expect(bridge.commentEditor).to.equal(undefined);
    bridge.commentEditor = undefined;
    const updatesBeforeComment = getUpdates();
    const commentState: PdfCommentEditorState = { page: 1, point: [10, 20] };
    bridge.commentEditor = commentState;
    expect(getUpdates()).to.equal(updatesBeforeComment + 1);
    expect(bridge.commentEditor && 'page' in bridge.commentEditor ? bridge.commentEditor.page : 0).to.equal(1);
    // Clearing commentEditor back to undefined before controller attaches takes the !value branch.
    bridge.commentEditor = undefined;
    expect(bridge.commentEditor).to.equal(undefined);

    const opener = document.createElement('button');
    expect(bridge.commentOpener === null).to.equal(true);
    bridge.commentOpener = opener;
    expect(bridge.commentOpener === opener).to.equal(true);

    expect(bridge.signatureRequest).to.equal(undefined);
    bridge.signatureRequest = undefined;
    const sigState: PdfSignatureRequestState = {
      page: 1,
      rect: [0, 0, 100, 40],
      field: 'sig1',
      opener,
      mode: 'forms',
      open: true,
    };
    bridge.signatureRequest = sigState;
    expect(bridge.signatureRequest?.field).to.equal('sig1');
    bridge.signatureRequest = undefined;

    expect(bridge.signatureDrawn).to.equal(false);
    bridge.signatureDrawn = false;
    bridge.signatureDrawn = true;
    expect(bridge.signatureDrawn).to.equal(true);

    const range = document.createRange();
    expect(bridge.lastTextSelection).to.equal(undefined);
    bridge.lastTextSelection = range;
    expect(bridge.lastTextSelection === range).to.equal(true);

    // Pre-load openCommentEditor, openSignatureDialog (both modes), and cancelSignature.
    const readComment = (): PdfCommentEditorState | undefined => bridge.commentEditor;
    const readSignature = (): PdfSignatureRequestState | undefined => bridge.signatureRequest;
    bridge.openCommentEditor({ id: 'a1' });
    const openedComment = readComment();
    expect(openedComment && 'id' in openedComment ? openedComment.id : '').to.equal('a1');
    bridge.openSignatureDialog(1, [0, 0, 80, 30], 'sigField', opener);
    expect(readSignature()?.mode).to.equal('forms');
    bridge.openSignatureDialog(1, [0, 0, 80, 30], undefined);
    expect(readSignature()?.mode).to.equal('annotate');
    expect(readSignature()?.opener === null).to.equal(true);
    bridge.cancelSignature();
    expect(readSignature()).to.equal(undefined);
    expect(bridge.signatureDrawn).to.equal(false);

    // Let failed loader settle so runtimeState returns to idle.
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.runtimeState).to.equal('idle');

    // Deferred load exposes 'loading' runtimeState while pending, then attaches controller.
    let releaseAnnotations!: (mod: typeof import('./pdf-annotations-controller.js')) => void;
    setPdfLazyBridgeLoadersForTest({
      annotations: () => new Promise((resolve) => { releaseAnnotations = resolve; }),
    });
    host.annotate = true;
    bridge.ensureLoaded();
    expect(bridge.runtimeState).to.equal('loading');
    releaseAnnotations(await import('./pdf-annotations-controller.js'));
    await waitUntil(() => bridge.runtimeState === 'ready' || bridge.runtimeState === 'loading');
    await waitUntil(() => bridge.runtime !== undefined);

    // Calling ensureLoaded again when already attached hits the sync fast-path.
    bridge.ensureLoaded();
    // Post-load setters and getters delegate to the attached controller.
    bridge.commentOpener = opener;
    expect(bridge.commentOpener === opener).to.equal(true);
    bridge.lastTextSelection = range;
    expect(bridge.lastTextSelection === range).to.equal(true);
    bridge.signatureDrawn = true;
    expect(bridge.signatureDrawn).to.equal(true);
    const sampleAnnotations: readonly LyraPdfAnnotation[] = [];
    bridge.annotations = sampleAnnotations;
    expect(bridge.annotations.length).to.equal(0);
    bridge.disconnect();
  });
});
