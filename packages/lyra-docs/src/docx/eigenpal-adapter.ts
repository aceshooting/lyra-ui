import type { DocxEditorConfig, DocxEditorInstance, SelectionPin } from '@docx-editor.dev/core';
import { isDocxImageAction, isDocxTableAction, normalizeDocxAction } from './commands.js';
import { hasDocxFragmentAttribute, sanitizeClipboardHtml, sanitizeClipboardHtmlSync } from './clipboard-sanitize.js';
import { DOCX_FRAGMENT_LIMITS } from './document-operations.js';
import { captureImageIntent, copyImage, qualifyImageCommand } from './eigenpal-images.js';
import { selectImageTarget } from './eigenpal-image-navigation.js';
import { qualifyImageLayout } from './eigenpal-image-layout.js';
import type { ImageCopy, ImageIntent } from './eigenpal-images.js';
import { tableAvailability, tableContext } from './eigenpal-table-context.js';
import { loadDocxEngine } from './engine-loader.js';
import { createEigenpalEditing, eigenpalCommand } from './eigenpal-editing.js';
import { createDocxInsertions } from './eigenpal-insertions.js';
import { createDocumentInspection } from './eigenpal-document-inspection.js';
import type { DocxBatchPlanStep } from './eigenpal-batch.js';
import { isDocxReviewAction, normalizeDocxReviewAction } from './review-types.js';
import { chartPlacements, type DocxChartPlacement } from './eigenpal-charts.js';
import type { DocxEngineModule } from './engine-loader.js';
import type { DocxEngineBatchResult, DocxEngineEvent, DocxEnginePort, DocxEngineImageInsertion, DocxEngineImageReplacement } from './engine-port.js';
import type { DocxRefusalCode, DocxResult, DocxSelection, DocxSessionOptions, DocxSource } from './types.js';

let tableQualifyMod: typeof import('./eigenpal-tables.js') | null = null;
const loadTableQualify = (): Promise<typeof import('./eigenpal-tables.js')> =>
  tableQualifyMod ? Promise.resolve(tableQualifyMod) : import('./eigenpal-tables.js').then(mod => (tableQualifyMod = mod));

/** The containing shadow root reports the editor child even when its host owns document focus. */
function mountFocus(mount: HTMLElement): Element | null {
  const root = mount.getRootNode?.() as Document | ShadowRoot | undefined;
  return root && 'activeElement' in root ? root.activeElement : mount.ownerDocument.activeElement;
}

/** Raster decode without `convertPreserved`, so Windows metafiles stay unparsed placeholders. */
const rasterDecodePort = (view: Window | null): NonNullable<DocxEditorConfig['imageDecodePort']> => ({
  async decode(bytes, type, limits) {
    const bitmap = await view!.createImageBitmap(new Blob([new Uint8Array(bytes)], { type }), { imageOrientation: 'from-image' });
    try {
      if (!(bitmap.width > 0 && bitmap.height > 0 && bitmap.width * bitmap.height <= limits.maxPixels)) throw new Error('Image limits');
      return Object.freeze({ pixelWidth: bitmap.width, pixelHeight: bitmap.height, dpiX: 96, dpiY: 96 });
    } finally { bitmap.close(); }
  },
});

/** The engine owns only this child, so teardown never removes later host-authored siblings. */
export async function openEigenpalDocument(
  options: DocxSessionOptions,
  source: DocxSource,
  operation: { readOnly: boolean; signal: AbortSignal },
  owned: () => boolean,
  loadEngine: () => Promise<DocxEngineModule> = loadDocxEngine,
  checkOwned: () => boolean = owned,
): Promise<DocxResult<DocxEnginePort>> {
  let module: DocxEngineModule;
  let previewMod: typeof import('./edit-preview.js') | null = null;
  let blockMoveMod: typeof import('./eigenpal-block-move.js') | null = null;
  let reviewMod: typeof import('./eigenpal-review.js') | null = null;
  try {
    [module, previewMod, blockMoveMod, reviewMod] = await Promise.all([
      loadEngine(),
      operation.readOnly ? null : import('./edit-preview.js'),
      operation.readOnly ? null : import('./eigenpal-block-move.js'),
      import('./eigenpal-review.js'),
    ]);
  } catch { return { ok: false, code: operation.signal.aborted ? 'aborted' : 'engine-unavailable' }; }
  if (operation.signal.aborted) return { ok: false, code: 'aborted' };
  if (!owned()) return { ok: false, code: 'invalid-mount' };

  const mount = options.mount.ownerDocument.createElement('div');
  mount.className = 'docx-editor docx-paginated-surface';
  // Paper is a document canvas, independent of the application's chrome theme.
  mount.style.setProperty('--doc-page-bg', 'white');
  mount.style.setProperty('--doc-page-bg-rendered', 'white');
  mount.style.setProperty('--doc-page-text', 'black');
  mount.style.setProperty('--doc-caret', 'black');
  mount.style.colorScheme = 'light';
  // Engine overlays are positioned from this element's padding edge, so page spacing lives on the viewport.
  Object.assign(mount.style, { minInlineSize: 'min-content' });
  mount.setAttribute('data-lr-docx-surface', '');
  mount.inert = true;
  const viewport = options.mount.ownerDocument.createElement('div');
  viewport.className = 'docx-editor docx-editor__scroll-container';
  viewport.setAttribute('data-lr-docx-viewport', '');
  viewport.tabIndex = 0;
  Object.assign(viewport.style, { position: 'relative', display: 'block', overflow: 'auto', minInlineSize: '0', maxInlineSize: '100%',
    blockSize: '100%', paddingBlock: 'var(--lr-space-l, 1.5rem)', background: 'var(--lr-docx-editor-viewport-bg, var(--lr-color-neutral-fill-quiet, #f5f5f5))',
    boxSizing: 'border-box', maxBlockSize: 'var(--lr-docx-editor-document-max-block-size, var(--lr-size-30rem, 30rem))' });
  viewport.append(mount);
  options.mount.append(viewport);
  let editor: DocxEditorInstance | null = null;
  let destroyed = false;
  let fault = false;
  let composing = false;
  let chartCache: { surface: object; revision: number; value: readonly DocxChartPlacement[] } | null = null;
  let cachedSelectedImage: { id: string; element: HTMLElement } | null = null;
  let compositionVersion = 0;
  let saving = false;
  let executingGuarded = false;
  /** Whether a save, a command or an insertion holds the document; an insertion may have moved the selection for itself. */
  const writing = (): boolean => saving || executingGuarded || insertions.inserting();
  let insertionOwner: object | null = null;
  let releaseInsertion: (() => void) | null = null;
  let nativeSettling = false;
  const nativeInputEvents = new Set<Event>();
  let nativeDispatchOverflow = false;
  const nativeDispatching = () => {
    for (const event of nativeInputEvents) if (event.eventPhase === Event.NONE) nativeInputEvents.delete(event);
    return nativeDispatchOverflow || nativeInputEvents.size > 0;
  };
  let nativeSettlementVersion = 0;
  let nativeSettlementTimer: ReturnType<typeof setTimeout> | undefined;
  const clearNativeSettlement = () => {
    nativeSettling = false;
    nativeInputEvents.clear();
    nativeDispatchOverflow = false;
    nativeSettlementVersion++;
    clearTimeout(nativeSettlementTimer);
    nativeSettlementTimer = undefined;
  };
  let suppressSelection = 0;
  let muteSelection = 0;
  let selectionEpoch = 0;
  let pendingState = false;
  let ready = false;
  let inspected: ReturnType<DocxEnginePort['inspect']> | null = null;
  const listeners = new Set<(event: DocxEngineEvent) => void>();
  const releases: (() => void)[] = [];
  let image: ImageCopy | null = null;
  const pins = new Map<object, { pin: SelectionPin; image: ImageIntent | null; epoch: number; position: SelectionPosition | null }>();
  /** Focus moving to a control may re-report an unchanged selection, so a retained one is compared by position, not by event. */
  const pinnedSelection = (token: object, active: DocxEditorInstance) => {
    const retained = pins.get(token);
    return !!retained && sameSelection(retained.position, selectionPosition(active));
  };
  const current = () => {
    if (!editor || destroyed || fault) throw new Error('Engine unavailable');
    return editor;
  };
  const emit = (event: DocxEngineEvent) => {
    if (!destroyed) for (const listener of [...listeners]) listener(event);
  };
  const refreshState = () => {
    pendingState = false;
    emit('state');
  };
  const refreshAfterChange = () => {
    if (pendingState) return;
    pendingState = true;
    queueMicrotask(() => { if (pendingState) refreshState(); });
  };
  type ResourceRefresh = {
    editor: DocxEditorInstance; generation: number; epoch: number; revision: number; id: string;
    version: number; attempts: number;
  };
  let resourceRefresh: ResourceRefresh | null = null;
  let resourceTimer: ReturnType<typeof setTimeout> | undefined;
  const clearResourceRefresh = () => {
    clearTimeout(resourceTimer);
    resourceTimer = undefined;
    resourceRefresh = null;
  };
  const sameResourceOwner = (token: ResourceRefresh) => !destroyed && !fault && owned() &&
    editor === token.editor && editor.mountGeneration === token.generation && selectionEpoch === token.epoch &&
    editor.surface?.session.packageRevision() === token.revision && image?.id === token.id;
  const scheduleResourceRefresh = () => {
    const token = resourceRefresh;
    if (!token || resourceTimer !== undefined || token.attempts >= 12) return;
    // Resource repaint advances public stateVersion without necessarily emitting a
    // selection event. Bound this owned maintenance to one pending image/version.
    resourceTimer = setTimeout(() => {
      resourceTimer = undefined;
      if (resourceRefresh !== token) return;
      if (!sameResourceOwner(token)) { clearResourceRefresh(); return; }
      token.attempts++;
      if (!nativeDispatching() && !nativeSettling && !composing && !saving && !executingGuarded) {
        const version = token.editor.stateVersion();
        if (!sameResourceOwner(token)) { clearResourceRefresh(); return; }
        if (version !== token.version) {
          token.version = version;
          refreshState();
        }
      }
      if (resourceRefresh === token) scheduleResourceRefresh();
    }, Math.min(16 * 2 ** token.attempts, 1000));
  };
  const trackResourceRefresh = (active: DocxEditorInstance, pending: boolean, id: string | undefined) => {
    if (!pending || !id || !active.surface || destroyed || fault || !owned()) {
      clearResourceRefresh(); return;
    }
    const revision = active.surface.session.packageRevision();
    if (!resourceRefresh || !sameResourceOwner(resourceRefresh)) {
      clearResourceRefresh();
      resourceRefresh = { editor: active, generation: active.mountGeneration, epoch: selectionEpoch,
        revision, id, version: active.stateVersion(), attempts: 0 };
    }
    // Keep an exhausted token: ordinary inspections cannot renew its timer budget.
    scheduleResourceRefresh();
  };
  const editing = createEigenpalEditing(current, action => {
    // Unsettled native input has not reached the document model, so match offsets may be stale.
    if (writing() || nativeSettling || nativeDispatching()) return { ok: false, code: 'busy' };
    muteSelection++;
    let result: DocxResult<void>;
    try { result = action(); }
    finally { muteSelection--; }
    if (result.ok) {
      const epoch = ++selectionEpoch;
      emit('user-selection');
      if (epoch !== selectionEpoch) return { ok: false, code: 'stale-selection' };
    }
    return result;
  }, () => {
    if (destroyed) return { ok: false, code: 'destroyed' };
    if (fault) return { ok: false, code: 'engine-failed' };
    if (writing() || nativeSettling || nativeDispatching()) return { ok: false, code: 'busy' };
    if (composing) return { ok: false, code: 'composing' };
    if (operation.readOnly) return { ok: false, code: 'read-only' };
    if (!owned()) return { ok: false, code: 'destroyed' };
    return { ok: true, value: undefined };
  });
  const documentReadiness = (): DocxResult<void> => {
    if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
    if (fault) return { ok: false, code: 'engine-failed' };
    if (writing() || nativeSettling || nativeDispatching()) return { ok: false, code: 'busy' };
    if (composing) return { ok: false, code: 'composing' };
    return { ok: true, value: undefined };
  };
  let reviewGuard: (() => DocxResult<void>) | null = null;
  const navigateDocument = (action: () => DocxResult<void>): DocxResult<void> => {
    const ready = documentReadiness();
    if (!ready.ok) return ready;
    const active = current(), surface = active.surface;
    if (!surface) return { ok: false, code: 'unsupported' };
    const session = surface.session, generation = active.mountGeneration, revision = session.packageRevision();
    const guard = (): DocxResult<void> => {
      if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
      if (fault) return { ok: false, code: 'engine-failed' };
      if (composing) return { ok: false, code: 'composing' };
      if (editor !== active || active.surface !== surface || surface.session !== session ||
        active.mountGeneration !== generation || session.packageRevision() !== revision) return { ok: false, code: 'stale-revision' };
      return { ok: true, value: undefined };
    };
    executingGuarded = true;
    muteSelection++;
    reviewGuard = guard;
    let result: DocxResult<void>;
    try {
      result = guard();
      if (result.ok) result = action();
      if (result.ok) result = guard();
    } finally { reviewGuard = null; muteSelection--; executingGuarded = false; }
    if (result.ok) {
      const epoch = ++selectionEpoch;
      emit('user-selection');
      if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
      if (epoch !== selectionEpoch) return { ok: false, code: 'stale-selection' };
    }
    return result;
  };
  const inspection = createDocumentInspection(current, navigateDocument);
  const review = module.review && reviewMod ? reviewMod.createEigenpalReview(current, {
    navigate: navigateDocument,
    mutate: action => reviewGuard ? action() : { ok: false, code: 'busy' },
    guard: () => reviewGuard?.() ?? documentReadiness(),
  }, module.review) : null;
  const destroy = () => {
    if (destroyed) return;
    destroyed = true;
    releaseInsertion?.();
    clearNativeSettlement();
    clearResourceRefresh();
    mount.inert = true;
    for (const release of releases.splice(0)) {
      try { release(); } catch { /* Finish releasing independent resources. */ }
    }
    listeners.clear();
    pins.clear();
    inspected = null;
    image = null;
    chartCache = null;
    cachedSelectedImage = null;
    editing.dispose();
    inspection.dispose();
    review?.dispose();
    const previous = editor;
    editor = null;
    try { previous?.destroy(); }
    finally { viewport.remove(); }
  };
  const listen = (name: string, listener: EventListener, capture = false) => {
    mount.addEventListener(name, listener, capture);
    releases.push(() => mount.removeEventListener(name, listener, capture));
  };
  const blockedInput: EventListener = event => {
    if (!saving && !executingGuarded && listeners.size > 0) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };
  for (const name of ['beforeinput', 'input', 'keydown', 'keyup', 'paste', 'cut', 'drop', 'dragstart',
    'pointerdown', 'pointerup', 'pointermove', 'click', 'dblclick', 'compositionstart']) {
    listen(name, blockedInput, true);
  }
  const insertions = createDocxInsertions({
    surface: () => destroyed || fault || !owned() ? null : editor?.surface ?? null,
    quiet: () => destroyed || fault || !owned() || !(saving || executingGuarded || composing || nativeSettling || nativeDispatching()),
    prepare: command => module.prepareCommandFeatures(command),
    paragraphText: module.paragraphText,
    silently(action) {
      muteSelection++;
      try { action(); }
      finally { muteSelection--; }
    },
  });
  /** The engine replaces this promise whenever it queues input; it never rejects. */
  let settledInput: Promise<void> | null = null;
  const engineInput = (): Promise<void> | null =>
    (editor?.surface as { preparedInputSettled?: () => Promise<void> } | null | undefined)?.preparedInputSettled?.() ?? null;
  let watchedInput: Promise<void> | null = null;
  /** The input that the engine has not inserted yet. */
  const waitingInput = (): Promise<void> | null => {
    const queued = engineInput();
    if (!queued || queued === settledInput) return null;
    if (queued !== watchedInput) {
      watchedInput = queued;
      void queued.then(() => { if (watchedInput === queued) settledInput = queued; });
    }
    return queued;
  };
  const dispatchSanitizedHtml = (plain: string, html: string): void => {
    let incomplete = false;
    const leftOut = (): void => { incomplete = true; };
    insertions.add(plain, hasDocxFragmentAttribute(html) ? sanitizeClipboardHtml(html, operation.signal, undefined, leftOut)
      : Promise.resolve(html ? sanitizeClipboardHtmlSync(html, false, undefined, null, leftOut) : null));
    void insertions.pending()?.then(() => { if (incomplete) emit('content-left-out'); });
  };
  listen('paste', event => {
    if (event.defaultPrevented || destroyed || fault || operation.readOnly || saving || executingGuarded || listeners.size === 0) return;
    const clipboard = (event as ClipboardEvent).clipboardData;
    if (!clipboard) return;
    const plain = clipboard.getData('text/plain') ?? '';
    const html = clipboard.getData('text/html') ?? '';
    // The engine inserts plain text itself, unless content that was pasted before it still waits.
    if (!html && !(plain && insertions.pending())) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    dispatchSanitizedHtml(plain, html);
  }, true);
  listen('beforeinput', event => {
    if (destroyed) return;
    nativeSettling = true;
    nativeDispatching();
    if (nativeInputEvents.size < 64) nativeInputEvents.add(event);
    else nativeDispatchOverflow = true;
    const version = ++nativeSettlementVersion;
    clearTimeout(nativeSettlementTimer);
    // Two task boundaries put release behind the core text timer even when native
    // event dispatch performs a microtask checkpoint between listener callbacks.
    nativeSettlementTimer = setTimeout(() => {
      if (destroyed || version !== nativeSettlementVersion) return;
      nativeSettlementTimer = setTimeout(() => {
        if (destroyed || version !== nativeSettlementVersion) return;
        clearNativeSettlement();
        if (owned() && !destroyed && !saving && !executingGuarded && !fault) refreshState();
      }, 0);
    }, 0);
  }, true);
  listen('compositionstart', () => {
    composing = true;
    compositionVersion++;
    emit('composition');
  }, true);
  const endComposition = () => {
    const version = compositionVersion;
    // The engine processes the final composition event before the facade permits save.
    queueMicrotask(() => {
      if (destroyed || version !== compositionVersion || !composing) return;
      composing = false;
      emit('composition');
    });
  };
  listen('compositionend', endComposition, true);
  // Browsers commit a composition when focus leaves, but some skip compositionend; never stay
  // composing (and refuse every command) after focus has left the document.
  listen('focusout', event => {
    const next = (event as FocusEvent).relatedTarget;
    if (composing && !(next && typeof next === 'object' && mount.contains(next as Node))) endComposition();
  }, true);

  try {
    editor = module.createDocxEditor({ container: mount, fonts: [], mode: operation.readOnly ? 'view' : 'edit',
      zoomMode: { type: 'fixed' }, locale: options.locale, translate: options.translate,
      ...(module.review && reviewMod ? { modules: [reviewMod.createLyraReviewModule(module.review)] } : {}),
      imageDecodePort: rasterDecodePort(options.mount.ownerDocument.defaultView) });
    releases.push(editor.on('change', change => {
      if (ready && !change.source) {
        insertions.documentChanged();
        void waitingInput();
        editing.invalidateSearch();
        inspection.invalidate();
        review?.invalidate();
        // The core commits before finalizing selection formatting. Record the revision
        // now, then read derived state after command dispatch or native input settles.
        refreshAfterChange();
        emit('change');
      }
    }));
    releases.push(editor.on('selectionChange', () => {
      if (muteSelection) return;
      selectionEpoch++;
      const inside = mount.contains(mountFocus(mount));
      emit(suppressSelection ? 'state' : inside ? 'user-selection' : 'focus-selection');
    }));
    // The engine reports a drop with its position after clearing the drop caret and before inserting anything.
    releases.push(editor.on('drop', ({ event, position }) => {
      if (destroyed || fault || operation.readOnly || saving || executingGuarded || listeners.size === 0) return;
      const native = event as DragEvent, transfer = native.dataTransfer, surface = editor?.surface;
      const html = transfer?.getData('text/html') ?? '';
      if (!transfer || !html) return;
      if (!hasDocxFragmentAttribute(html) && !insertions.pending() && sanitizeClipboardHtmlSync(html) === html) return;
      native.preventDefault();
      if (!surface) return;
      const point = { paragraphId: position.paragraphId, offset: position.offset };
      surface.setSelection({ anchor: point, head: { ...point } });
      editor?.focus();
      dispatchSanitizedHtml(transfer.getData('text/plain') ?? '', html);
    }));
    releases.push(editor.on('error', () => { fault = true; clearResourceRefresh(); emit('state'); }));
    editor.load(source.kind === 'blank' ? 'blank' : source.bytes);
    const loaded = await waitForReadiness(editor, operation.signal, owned, () => fault);
    if (!loaded.ok) { destroy(); return loaded; }
    if (operation.signal.aborted) { destroy(); return { ok: false, code: 'aborted' }; }
    if (!owned()) { destroy(); return { ok: false, code: 'invalid-mount' }; }
    ready = true;
    settledInput = engineInput();

    const beginImageInsertion = (): DocxResult<DocxEngineImageInsertion> => {
      if (destroyed || !checkOwned()) return { ok: false, code: 'destroyed' };
      if (fault) return { ok: false, code: 'engine-failed' };
      if (writing() || nativeDispatching()) return { ok: false, code: 'busy' };
      if (composing) return { ok: false, code: 'composing' };
      if (operation.readOnly) return { ok: false, code: 'read-only' };
      const dependencies = module.imageInsertion;
      if (!dependencies) return { ok: false, code: 'unsupported' };
      const owner = {}, active = current(), epoch = selectionEpoch, composition = compositionVersion;
      let terminal = false, executed = false;
      const release = () => {
        if (terminal) return;
        terminal = true;
        if (insertionOwner === owner) {
          insertionOwner = null; releaseInsertion = null; executingGuarded = false;
        }
      };
      insertionOwner = owner; releaseInsertion = release; executingGuarded = true;
      try {
        const generation = active.mountGeneration, surface = active.surface;
        if (!surface) { release(); return { ok: false, code: 'unsupported' }; }
        const session = surface.session, pkg = session.currentPackage(), revision = session.packageRevision(), part = session.part();
        const state = surface.state(), target = { paragraphId: state.selection.anchor.paragraphId, offset: state.selection.anchor.offset };
        const validate = (retainedSelection?: object): DocxResult<void> => {
          const scalar = (): DocxResult<void> => {
            if (destroyed || !checkOwned()) return { ok: false, code: 'destroyed' };
            if (fault) return { ok: false, code: 'engine-failed' };
            if (terminal || insertionOwner !== owner || editor !== active || active.mountGeneration !== generation ||
                active.surface !== surface || surface.session !== session || selectionEpoch !== epoch ||
                compositionVersion !== composition) return { ok: false, code: 'stale-selection' };
            if (composing) return { ok: false, code: 'composing' };
            return { ok: true, value: undefined };
          };
          const before = scalar(); if (!before.ok) return before;
          const currentPackage = session.currentPackage(), currentRevision = session.packageRevision(), currentPart = session.part();
          const currentState = surface.state(), scope = surface.storyScope(), drawing = surface.drawingSelectionIntent();
          const after = scalar(); if (!after.ok) return after;
          if (currentPackage !== pkg || currentRevision !== revision || currentPart !== part) return { ok: false, code: 'stale-revision' };
          if (scope.kind !== 'body' || currentState.cellSelection || drawing.kind !== 'none' ||
              currentState.selection.anchor.paragraphId !== target.paragraphId || currentState.selection.head.paragraphId !== target.paragraphId ||
              currentState.selection.anchor.offset !== target.offset || currentState.selection.head.offset !== target.offset ||
              !Number.isSafeInteger(target.offset) || target.offset < 0 || part !== pkg.parts.get(pkg.mainDocumentPart)) {
            return { ok: false, code: 'unsupported' };
          }
          if (retainedSelection !== undefined && pins.get(retainedSelection)?.epoch !== epoch) return { ok: false, code: 'stale-selection' };
          return { ok: true, value: undefined };
        };
        const captured = validate();
        if (!captured.ok) { release(); return captured; }
        return { ok: true, value: {
          validate, release,
          async execute(source, request) {
            if (executed) return { ok: false, code: 'stale-selection' };
            executed = true;
            const valid = (): DocxResult<void> => {
              const local = validate(request.retainedSelection);
              return local.ok ? request.validateOriginal() : local;
            };
            try {
              const original = valid(); if (!original.ok) return original;
              if (request.signal.aborted) return { ok: false, code: 'aborted' };
              surface.flushPendingInput();
              clearNativeSettlement();
              const settled = valid(); if (!settled.ok) return settled;
              const [, { preflightImageInsertion }] = await Promise.all([
                module.prepareFeatures(['drawings']),
                import('./eigenpal-image-insertion.js'),
              ]);
              const ready = valid(); if (!ready.ok) return ready;
              if (request.signal.aborted) return { ok: false, code: 'aborted' };
              const decodePort = surface.imageDecodePort();
              const decoding = valid(); if (!decoding.ok) return decoding;
              const candidate = await preflightImageInsertion(pkg, target, source, dependencies, decodePort, valid, request.signal);
              if (!candidate.ok) return candidate;
              const prepared = valid(); if (!prepared.ok) return prepared;
              if (request.signal.aborted) return { ok: false, code: 'aborted' };
              const armed = request.armCommit(); if (!armed.ok) return armed;
              const result = await surface.insertImage({ ...target, bytes: source.bytes, mime: source.metadata.mimeType,
                widthPoints: source.widthPoints, heightPoints: source.heightPoints, title: source.title, description: source.description,
                expectedPackageRevision: revision, commitGuard: () => valid().ok });
              // A committed change is already latched by the facade. Its new revision
              // and caret are expected and cannot turn success into a stale refusal.
              if (result.ok && result.change) return { ok: true, value: undefined };
              const refused = valid(); if (!refused.ok) return refused;
              return { ok: false, code: !result.ok && result.reason === 'resource-limit' ? 'resource-limit' :
                !result.ok && result.reason === 'invalidArgs' && result.detail === 'invalid-image' ? 'invalid-document' : 'engine-failed' };
            } catch {
              const refused = valid();
              return refused.ok ? { ok: false, code: 'engine-failed' } : refused;
            }
          }
        } };
      } catch {
        release();
        return { ok: false, code: destroyed || !checkOwned() ? 'destroyed' : 'engine-failed' };
      }
    };

    const beginImageReplacement = (): DocxResult<DocxEngineImageReplacement> => {
      if (destroyed || !checkOwned()) return { ok: false, code: 'destroyed' };
      if (fault) return { ok: false, code: 'engine-failed' };
      if (writing() || nativeDispatching()) return { ok: false, code: 'busy' };
      if (composing) return { ok: false, code: 'composing' };
      if (operation.readOnly) return { ok: false, code: 'read-only' };
      if (!image) return { ok: false, code: 'no-selection' };
      if (!image.description.ok) return image.description;
      if (!image.supported || !module.imageInsertion) return { ok: false, code: 'unsupported' };
      const dependencies = module.imageInsertion;
      const owner = {}, active = current(), epoch = selectionEpoch, composition = compositionVersion;
      const intent = captureImageIntent(active, image), surface = active.surface;
      if (!intent || !surface || !intent.valid()) return { ok: false, code: 'stale-selection' };
      const generation = active.mountGeneration, session = surface.session;
      const pkg = session.currentPackage(), revision = session.packageRevision(), part = session.part();
      let terminal = false, executed = false;
      const release = () => {
        if (terminal) return;
        terminal = true;
        if (insertionOwner === owner) {
          insertionOwner = null; releaseInsertion = null; executingGuarded = false;
        }
      };
      insertionOwner = owner; releaseInsertion = release; executingGuarded = true;
      const validate = (retainedSelection?: object): DocxResult<void> => {
        const scalar = (): DocxResult<void> => {
          if (destroyed || !checkOwned()) return { ok: false, code: 'destroyed' };
          if (fault) return { ok: false, code: 'engine-failed' };
          if (terminal || insertionOwner !== owner || editor !== active || active.surface !== surface ||
            active.mountGeneration !== generation || surface.session !== session || selectionEpoch !== epoch ||
            compositionVersion !== composition) return { ok: false, code: 'stale-selection' };
          if (composing) return { ok: false, code: 'composing' };
          return { ok: true, value: undefined };
        };
        const before = scalar(); if (!before.ok) return before;
        if (session.currentPackage() !== pkg || session.packageRevision() !== revision || session.part() !== part)
          return { ok: false, code: 'stale-revision' };
        if (!intent.valid()) return { ok: false, code: 'stale-selection' };
        if (retainedSelection !== undefined) {
          const retained = pins.get(retainedSelection);
          if (!retained || retained.epoch !== epoch || retained.image?.id !== intent.id || !retained.image.valid())
            return { ok: false, code: 'stale-selection' };
        }
        return scalar();
      };
      try {
        const captured = validate(); if (!captured.ok) { release(); return captured; }
        return { ok: true, value: {
          validate, release,
          async execute(source, request) {
            if (executed) return { ok: false, code: 'stale-selection' };
            executed = true;
            const valid = (): DocxResult<void> => {
              const local = validate(request.retainedSelection);
              return local.ok ? request.validateOriginal() : local;
            };
            try {
              const original = valid(); if (!original.ok) return original;
              if (request.signal.aborted) return { ok: false, code: 'aborted' };
              surface.flushPendingInput(); clearNativeSettlement();
              const settled = valid(); if (!settled.ok) return settled;
              const [, { preflightImageReplacement }] = await Promise.all([
                module.prepareFeatures(['drawings']),
                import('./eigenpal-image-replacement.js'),
              ]);
              const ready = valid(); if (!ready.ok) return ready;
              if (request.signal.aborted) return { ok: false, code: 'aborted' };
              const decodePort = surface.imageDecodePort();
              const decoding = valid(); if (!decoding.ok) return decoding;
              const candidate = await preflightImageReplacement(pkg, { drawingId: intent.id, paragraphId: intent.paragraphId },
                source, dependencies, decodePort, valid, request.signal);
              if (!candidate.ok) return candidate;
              const prepared = valid(); if (!prepared.ok) return prepared;
              if (request.signal.aborted) return { ok: false, code: 'aborted' };
              const armed = request.armCommit(); if (!armed.ok) return armed;
              const result = await surface.replaceImage(intent.id, source.bytes, source.metadata.mimeType,
                { expectedPackageRevision: revision, commitGuard: () => valid().ok });
              if (result.ok && result.change) return { ok: true, value: undefined };
              const refused = valid(); if (!refused.ok) return refused;
              return { ok: false, code: !result.ok && result.reason === 'resource-limit' ? 'resource-limit' :
                !result.ok && result.reason === 'invalidArgs' && result.detail === 'invalid-image' ? 'invalid-document' : 'engine-failed' };
            } catch {
              const refused = valid(); return refused.ok ? { ok: false, code: 'engine-failed' } : refused;
            }
          },
        } };
      } catch {
        release(); return { ok: false, code: destroyed || !checkOwned() ? 'destroyed' : 'engine-failed' };
      }
    };

    const port: DocxEnginePort = {
      inspect() {
        // Layout-derived public getters flush pending text. Keep the last copied
        // context during dispatch/queued input; the owned release refreshes it.
        if (nativeSettling && inspected) {
          const state = current().surface?.state();
          const selection: DocxSelection['kind'] = !state ? 'none' : state.cellSelection || inspected.selection === 'other' ? 'other' :
            state.selection.anchor.paragraphId === state.selection.head.paragraphId &&
            state.selection.anchor.offset === state.selection.head.offset ? 'caret' : 'text';
          return { ...inspected, selection, composing };
        }
        const snapshot = current().snapshot();
        if (snapshot.parseError) throw new Error('Engine failed');
        const selection: DocxSelection['kind'] = snapshot.image ? 'other' : !snapshot.selection ? 'none' :
          snapshot.selectionCollapsed ? 'caret' : 'text';
        image = copyImage(snapshot.image);
        trackResourceRefresh(current(), snapshot.image?.resourceStatus === 'pending', image?.id);
        const table = tableContext(current());
        if (table && !operation.readOnly && !tableQualifyMod) loadTableQualify().catch(() => { /* The command loads it again. */ });
        inspected = { selection, composing, formatting: editing.formatting(), table, image: image?.context ?? null, imageReady: image?.supported ?? false };
        return inspected;
      },
      subscribe(listener) {
        listeners.add(listener);
        // The facade is now listening to committed changes before native input can begin.
        mount.inert = false;
        return () => {
          listeners.delete(listener);
          if (listeners.size === 0) mount.inert = true;
        };
      },
      beginImageInsertion: module.imageInsertion ? beginImageInsertion : undefined,
      beginImageReplacement: module.imageInsertion ? beginImageReplacement : undefined,
      outline() {
        const ready = documentReadiness();
        return ready.ok ? inspection.outline() : ready;
      },
      inspectDocument() {
        const ready = documentReadiness();
        return ready.ok ? inspection.inspectDocument() : ready;
      },
      selectionBlock() {
        const ready = documentReadiness();
        if (!ready.ok) return ready;
        return module.tableReaders ? inspection.selectionBlock(module.tableReaders) : { ok: false, code: 'unsupported' };
      },
      paragraphIndexes: () => inspection.paragraphIndexes(),
      selectDocumentTarget: token => inspection.select(token),
      fragment(request) {
        const ready = documentReadiness();
        return ready.ok ? inspection.fragment(request) : ready;
      },
      async executeBatch(steps, control) {
        const refuse = (code: DocxRefusalCode, step: number | null = null): DocxEngineBatchResult =>
          ({ ok: false, code, step, rolledBack: false });
        if (destroyed || !owned()) return refuse('destroyed');
        if (fault) return refuse('engine-failed');
        if (writing() || nativeDispatching()) return refuse('busy');
        if (composing) return refuse('composing');
        if (operation.readOnly) return refuse('read-only');
        const active = current(), surface = active.surface;
        if (!surface) return refuse('unsupported');
        const session = surface.session, generation = active.mountGeneration, revision = session.packageRevision();
        const pkg = session.currentPackage();
        const plan: DocxBatchPlanStep[] = [];
        let move: ReturnType<typeof import('./eigenpal-block-move.js').prepareBlockMove> | undefined;
        for (const [index, step] of steps.entries()) {
          if (typeof step.edit !== 'string' && step.edit.type === 'move-blocks') {
            if (steps.length !== 1 || step.target || !blockMoveMod) return refuse('unsupported', index);
            move = blockMoveMod.prepareBlockMove(pkg, step.edit);
            if (!move.ok) return refuse(move.code, index);
            continue;
          }
          const paragraphId = step.target ? inspection.resolve(step.target) : null;
          if (step.target && paragraphId === null) return refuse('stale-selection', index);
          if (typeof step.edit !== 'string' && step.edit.type === 'paragraph-style' && !editing.hasParagraphStyle(step.edit.styleId))
            return refuse('invalid-option', index);
          plan.push({ command: eigenpalCommand(step.edit), paragraphId });
        }
        const facade = (): DocxResult<void> => {
          if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
          if (fault) return { ok: false, code: 'engine-failed' };
          if (composing) return { ok: false, code: 'composing' };
          return editor === active ? control.validate() : { ok: false, code: 'stale-revision' };
        };
        const unchanged = (): DocxResult<void> => {
          const valid = facade();
          if (!valid.ok) return valid;
          return active.surface !== surface || surface.session !== session || active.mountGeneration !== generation ||
            session.packageRevision() !== revision || session.currentPackage() !== pkg ? { ok: false, code: 'stale-revision' } : valid;
        };
        executingGuarded = true;
        suppressSelection++;
        try {
          surface.flushPendingInput();
          clearNativeSettlement();
          refreshState();
          let ready = unchanged();
          if (!ready.ok) return refuse(ready.code);
          // Every await precedes the first write; the batch itself runs synchronously.
          // Nothing is written yet, so a download that fails refuses the batch and leaves the document open.
          let runEigenpalBatch: typeof import('./eigenpal-batch.js').runEigenpalBatch | undefined;
          try {
            for (const step of plan) {
              await module.prepareCommandFeatures(step.command);
              ready = unchanged();
              if (!ready.ok) return refuse(ready.code);
            }
            if (!move) ({ runEigenpalBatch } = await import('./eigenpal-batch.js'));
          } catch { return refuse('unsupported'); }
          if (move?.ok) {
            if (!move.value) return { ok: true };
            if (surface.editingMode() !== 'edit') return refuse('unsupported', 0);
            const armed = control.arm();
            if (!armed.ok) return refuse(armed.code);
            const { scrollTop, scrollLeft } = viewport;
            try {
              return blockMoveMod!.runBlockMove(active, move.value, unchanged, facade);
            } finally {
              // The session inspects and publishes once after the batch; drop the queued change refresh.
              pendingState = false;
              if (owned() && editor === active) {
                viewport.scrollTop = scrollTop;
                viewport.scrollLeft = scrollLeft;
              }
            }
          }
          if (!runEigenpalBatch) return refuse('unsupported');
          ready = unchanged();
          if (!ready.ok) return refuse(ready.code);
          const state = surface.state();
          const selection = plan.some(step => step.paragraphId !== null) && !state.cellSelection ?
            { anchor: { ...state.selection.anchor }, head: { ...state.selection.head } } : null;
          const armed = control.arm();
          if (!armed.ok) return refuse(armed.code);
          const run = runEigenpalBatch(active, plan, facade, () => surface.session.currentPackage(), selection);
          if (run.fault) {
            // The document may hold part of the batch; fail closed instead of offering further edits.
            fault = true;
            clearResourceRefresh();
            emit('state');
          }
          // The session inspects and publishes once after the batch; drop the queued change refresh.
          pendingState = false;
          return run.result;
        } finally { suppressSelection--; executingGuarded = false; }
      },
      previewBatch(revision, steps) {
        const ready = documentReadiness();
        if (!ready.ok) return { ok: false, code: ready.code, step: null };
        if (operation.readOnly) return { ok: false, code: 'read-only', step: null };
        const active = current(), surface = active.surface;
        if (!surface || !previewMod || !blockMoveMod) return { ok: false, code: 'unsupported', step: null };
        const pkg = surface.session.currentPackage();
        return previewMod.buildEditPreview(revision, steps, {
          selectionState: () => {
            const currentFormatting = editing.formatting();
            const blockResult = module.tableReaders ? inspection.selectionBlock(module.tableReaders) : null;
            const blockIndex = blockResult?.ok ? blockResult.value : null;
            const excerpts = blockIndex !== null ? inspection.blockExcerpts(blockIndex, blockIndex + 1) : null;
            const excerpt = excerpts?.ok ? excerpts.value[0]?.excerpt ?? '' : '';
            const toggleState = (command: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript') => {
              const availability = editing.can(command);
              return availability.active === undefined ? null : availability.active;
            };
            return {
              blockIndex,
              excerpt,
              paragraphStyleId: currentFormatting.paragraphStyleId,
              alignment: currentFormatting.alignment,
              lineSpacing: null,
              fontFamily: currentFormatting.fontFamily,
              fontSizePoints: currentFormatting.fontSizePoints,
              textColor: currentFormatting.color,
              highlight: null,
              toggles: {
                bold: toggleState('bold'),
                italic: toggleState('italic'),
                underline: toggleState('underline'),
                strikethrough: toggleState('strikethrough'),
                superscript: toggleState('superscript'),
                subscript: toggleState('subscript'),
              },
            };
          },
          paragraphState: target => inspection.paragraphSummary(target),
          hasParagraphStyle: styleId => editing.hasParagraphStyle(styleId),
          canApplySelection: edit => editing.can(edit),
          previewMoveBlocks: move => {
            const prepared = blockMoveMod!.prepareBlockMove(pkg, move);
            if (!prepared.ok) return prepared;
            // The same refusal as applying it: a move cannot be recorded as a suggestion.
            if (prepared.value && surface.editingMode() !== 'edit') return { ok: false, code: 'unsupported' };
            const { before } = prepared;
            const left = Math.min(move.start, before);
            const right = Math.max(move.end, before);
            const span = right - left;
            if (span <= DOCX_FRAGMENT_LIMITS.blocks) {
              const excerpts = inspection.blockExcerpts(left, right);
              if (!excerpts.ok) return excerpts;
              const beforeBlocks = excerpts.value;
              if (!prepared.value) {
                return { ok: true, value: { moved: false, beforeBlocks, afterBlocks: beforeBlocks } };
              }
              const middle = before < move.start ? move.start - left : move.end - left;
              const afterBlocks = [...beforeBlocks.slice(middle), ...beforeBlocks.slice(0, middle)];
              return { ok: true, value: { moved: true, beforeBlocks, afterBlocks } };
            }
            const middle = before < move.start ? move.start : move.end;
            const headSpan = middle - left;
            const tailSpan = right - middle;
            const half = Math.floor(DOCX_FRAGMENT_LIMITS.blocks / 2);
            const headLimit = headSpan <= half ? headSpan : Math.max(half, DOCX_FRAGMENT_LIMITS.blocks - Math.min(tailSpan, half));
            const tailLimit = Math.max(2, DOCX_FRAGMENT_LIMITS.blocks - headLimit);
            const sampleSlice = (from: number, to: number, limit: number) => {
              const count = to - from;
              if (count <= limit) return inspection.blockExcerpts(from, to);
              const leading = Math.ceil(limit / 2);
              const trailing = Math.max(1, limit - leading);
              const head = inspection.blockExcerpts(from, from + leading);
              if (!head.ok) return head;
              const tail = inspection.blockExcerpts(to - trailing, to);
              if (!tail.ok) return tail;
              const omitted = count - leading - trailing;
              const marker = Object.freeze({ index: -1, kind: 'ellipsis' as const, excerpt: `… (${omitted} blocks omitted)` });
              return { ok: true as const, value: Object.freeze([...head.value, marker, ...tail.value]) };
            };
            const headSample = sampleSlice(left, middle, headLimit);
            if (!headSample.ok) return headSample;
            const tailSample = sampleSlice(middle, right, tailLimit);
            if (!tailSample.ok) return tailSample;
            const beforeBlocks = Object.freeze([...headSample.value, ...tailSample.value]);
            if (!prepared.value) {
              return { ok: true, value: { moved: false, beforeBlocks, afterBlocks: beforeBlocks } };
            }
            const afterBlocks = Object.freeze([...tailSample.value, ...headSample.value]);
            return { ok: true, value: { moved: true, beforeBlocks, afterBlocks } };
          },
        });
      },
      review() {
        const ready = documentReadiness();
        return !ready.ok ? ready : review ? { ok: true, value: review.query() } : { ok: false, code: 'unsupported' };
      },
      selectReviewItem(token) {
        const ready = documentReadiness();
        return !ready.ok ? ready : review ? review.navigate(token) : { ok: false, code: 'unsupported' };
      },
      canReview(action, token) {
        const ready = documentReadiness();
        if (!ready.ok) return { enabled: false, reason: ready.code };
        if (operation.readOnly) return { enabled: false, reason: 'read-only' };
        if (action.type === 'add-comment') {
          const state = current().surface?.state();
          if (!state || state.cellSelection || state.selection.anchor.paragraphId === state.selection.head.paragraphId &&
            state.selection.anchor.offset === state.selection.head.offset) return { enabled: false, reason: 'no-selection' };
        }
        return review?.can(action, token) ?? { enabled: false, reason: 'unsupported' };
      },
      async executeReview(action, target, retainedSelection, validateSettled) {
        const normalized = normalizeDocxReviewAction(action);
        if (!normalized.ok) return normalized;
        action = normalized.value;
        if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
        if (fault) return { ok: false, code: 'engine-failed' };
        if (writing() || nativeDispatching()) return { ok: false, code: 'busy' };
        if (composing) return { ok: false, code: 'composing' };
        if (operation.readOnly) return { ok: false, code: 'read-only' };
        if (!review || !validateSettled) return { ok: false, code: 'unsupported' };
        const active = current(), surface = active.surface;
        if (!surface) return { ok: false, code: 'unsupported' };
        const session = surface.session, generation = active.mountGeneration, revision = session.packageRevision();
        const pkg = session.currentPackage(), epoch = selectionEpoch;
        if (retainedSelection && pins.get(retainedSelection)?.epoch !== epoch) return { ok: false, code: 'stale-selection' };
        const validate = (): DocxResult<void> => {
          if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
          if (fault) return { ok: false, code: 'engine-failed' };
          if (composing) return { ok: false, code: 'composing' };
          if (editor !== active || active.surface !== surface || surface.session !== session ||
            active.mountGeneration !== generation || session.packageRevision() !== revision || session.currentPackage() !== pkg)
            return { ok: false, code: 'stale-revision' };
          // Tracking changes document policy; the core may announce selection while setting its author.
          if (action.type !== 'track-changes' && (selectionEpoch !== epoch || retainedSelection && pins.get(retainedSelection)?.epoch !== epoch))
            return { ok: false, code: 'stale-selection' };
          return validateSettled();
        };
        executingGuarded = true;
        suppressSelection++;
        reviewGuard = validate;
        try {
          surface.flushPendingInput();
          clearNativeSettlement();
          refreshState();
          const settled = validate();
          if (!settled.ok) return settled;
          if (action.type === 'add-comment') {
            const state = surface.state();
            if (state.cellSelection || state.selection.anchor.paragraphId === state.selection.head.paragraphId &&
              state.selection.anchor.offset === state.selection.head.offset) return { ok: false, code: 'no-selection' };
          }
          await module.prepareFeatures(['comments']);
          const prepared = validate();
          if (!prepared.ok) return prepared;
          const capability = review.can(action, target);
          const after = validate();
          if (!after.ok) return after;
          if (!capability.enabled) return { ok: false, code: capability.reason ?? 'unsupported' };
          let result: DocxResult<void>;
          switch (action.type) {
            case 'add-comment': result = review.addComment(action.text, action.author); break;
            case 'reply-comment': result = target ? review.reply(target, action.text, action.author) : { ok: false, code: 'stale-revision' }; break;
            case 'review-decision': result = target ? review.decide(target, action.decision) : { ok: false, code: 'stale-revision' }; break;
            case 'track-changes': result = review.setTracking(action.enabled, action.author); break;
          }
          if (!destroyed) refreshState();
          return result;
        } finally { reviewGuard = null; suppressSelection--; executingGuarded = false; }
      },
      imageDescription() {
        if (destroyed) return { ok: false, code: 'destroyed' };
        if (nativeSettling || saving || executingGuarded) return { ok: false, code: 'busy' };
        if (composing) return { ok: false, code: 'composing' };
        return image?.description ?? { ok: false, code: 'no-selection' };
      },
      can(command) {
        if (isDocxReviewAction(command)) return { enabled: false, reason: 'unsupported' };
        if (isDocxImageAction(command)) {
          if (nativeSettling || saving || executingGuarded) return { enabled: false, reason: 'busy' };
          if (!image) return { enabled: false, reason: 'no-selection' };
          return !image.description.ok ? { enabled: false, reason: image.description.code } :
            image.supported ? { enabled: true } : { enabled: false, reason: 'unsupported' };
        }
        if (isDocxTableAction(command)) return tableAvailability(current(), command, inspected?.table ?? null);
        return nativeSettling ? { enabled: false, reason: 'busy' } : editing.can(command);
      },
      async execute(command, token, validateSettled) {
        const normalized = normalizeDocxAction(command);
        if (!normalized.ok) return normalized;
        command = normalized.value;
        if (isDocxReviewAction(command)) return { ok: false, code: 'unsupported' };
        if (nativeDispatching()) return { ok: false, code: 'busy' };
        const editReadiness = (): DocxResult<void> => {
          if (writing()) return { ok: false, code: 'busy' };
          if (composing) return { ok: false, code: 'composing' };
          if (operation.readOnly) return { ok: false, code: 'read-only' };
          if (!owned() || destroyed) return { ok: false, code: 'destroyed' };
          return { ok: true, value: undefined };
        };
        const guardedSettlement = (): DocxResult<void> => {
          if (!owned() || destroyed) return { ok: false, code: 'destroyed' };
          if (fault) return { ok: false, code: 'engine-failed' };
          if (composing) return { ok: false, code: 'composing' };
          return validateSettled?.() ?? { ok: false, code: 'unsupported' };
        };
        if (isDocxImageAction(command)) {
          const ready = editReadiness();
          if (!ready.ok) return ready;
          if (!validateSettled) return { ok: false, code: 'unsupported' };
          const active = current(), epoch = selectionEpoch;
          const retained = token ? pins.get(token) : undefined;
          if (token && (!retained || retained.epoch !== epoch || !retained.image?.valid())) return { ok: false, code: 'stale-selection' };
          const intent = retained?.image ?? captureImageIntent(active, image);
          if (!intent) return { ok: false, code: image ? 'stale-selection' : 'no-selection' };
          if (!image) return { ok: false, code: 'no-selection' };
          if (!image.description.ok) return image.description;
          if (!image.supported) return { ok: false, code: 'unsupported' };
          executingGuarded = true;
          suppressSelection++;
          const validate = (): DocxResult<void> => {
            const facade = guardedSettlement();
            if (!facade.ok) return facade;
            if (editor !== active || epoch !== selectionEpoch || !intent.valid() || (token && !pins.has(token))) return { ok: false, code: 'stale-selection' };
            if (!image?.supported) return { ok: false, code: 'unsupported' };
            if (!image.description.ok) return image.description;
            return { ok: true, value: undefined };
          };
          try {
            active.surface!.flushPendingInput();
            clearNativeSettlement();
            refreshState();
            const settled = validate();
            if (!settled.ok) return settled;
            await module.prepareFeatures(['drawings']);
            const prepared = validate();
            if (!prepared.ok) return prepared;
            const qualified = qualifyImageCommand(active, intent, command);
            if (!qualified.ok) return qualified;
            const before = validate();
            if (!before.ok) return before;
            if (qualified.value.unchanged) return { ok: true, value: undefined };
            const capable = active.can(qualified.value.command);
            const after = validate();
            if (!after.ok) return after;
            if (!capable.ok) return { ok: false, code: 'unsupported' };
            const result = active.exec(qualified.value.command);
            if (!destroyed) refreshState();
            return result.ok ? { ok: true, value: undefined } : { ok: false, code: 'unsupported' };
          } finally { suppressSelection--; executingGuarded = false; }
        }
        if (isDocxTableAction(command)) {
          const ready = editReadiness();
          if (!ready.ok) return ready;
          if (!module.tableReaders || !validateSettled) return { ok: false, code: 'unsupported' };
          if (token && !pinnedSelection(token, current())) return { ok: false, code: 'stale-selection' };
          executingGuarded = true;
          suppressSelection++;
          try {
            const active = current(), surface = active.surface;
            if (!surface) return { ok: false, code: 'unsupported' };
            const before = selectionPosition(active);
            // Capture listeners suspend input without inert/blur or a mode/layout change.
            surface.flushPendingInput();
            clearNativeSettlement();
            refreshState();
            // Flushing input can start a composition, fault or tear the engine down; qualify nothing then.
            const settled = guardedSettlement();
            if (!settled.ok) return settled;
            // Pending text may advance the caret inside its paragraph; a caret in another one may be another cell or table.
            const after = selectionPosition(active);
            if (editor !== active || before?.anchor !== after?.anchor || before?.head !== after?.head ||
              before?.cells !== after?.cells) return { ok: false, code: 'stale-selection' };
            const epoch = selectionEpoch;
            const qualifyTableCommand = tableQualifyMod?.qualifyTableCommand ?? (await loadTableQualify()).qualifyTableCommand;
            if (!owned() || destroyed) return { ok: false, code: 'destroyed' };
            if (fault) return { ok: false, code: 'engine-failed' };
            if (composing) return { ok: false, code: 'composing' };
            if (editor !== active || epoch !== selectionEpoch || (token && !pins.has(token))) return { ok: false, code: 'stale-selection' };
            const qualified = qualifyTableCommand(active, module.tableReaders, command);
            if (!qualified.ok) return qualified;
            const validate = (): DocxResult<void> => {
              const facade = guardedSettlement();
              if (!facade.ok) return facade;
              if (editor !== active || epoch !== selectionEpoch || !qualified.value.valid() ||
                (token && !pins.has(token))) return { ok: false, code: 'stale-selection' };
              return { ok: true, value: undefined };
            };
            const ready = validate();
            if (!ready.ok) return ready;
            if (qualified.value.unchanged) return { ok: true, value: undefined };
            await module.prepareFeatures(['tables']);
            const prepared = validate();
            if (!prepared.ok) return prepared;
            let result;
            if (qualified.value.command) {
              const capable = active.can(qualified.value.command);
              const accepted = validate();
              if (!accepted.ok) return accepted;
              if (!capable.ok) return { ok: false, code: 'unsupported' };
              result = active.exec(qualified.value.command);
            } else {
              result = surface.applyTableCommandPlan(qualified.value.plan);
            }
            if (!destroyed) refreshState();
            return result.ok ? { ok: true, value: undefined } : { ok: false, code: 'unsupported' };
          } finally { suppressSelection--; executingGuarded = false; }
        }
        const ready = editReadiness();
        if (!ready.ok) return ready;
        if (!validateSettled) return { ok: false, code: 'unsupported' };
        if (token && !pinnedSelection(token, current())) return { ok: false, code: 'stale-selection' };
        const active = current(), surface = active.surface, epoch = selectionEpoch;
        if (!surface) return { ok: false, code: 'unsupported' };
        const session = surface.session, generation = active.mountGeneration, revision = session.packageRevision();
        const pkg = session.currentPackage();
        const validate = (): DocxResult<void> => {
          const facade = guardedSettlement();
          if (!facade.ok) return facade;
          if (editor !== active || active.surface !== surface || surface.session !== session ||
              active.mountGeneration !== generation || session.packageRevision() !== revision || session.currentPackage() !== pkg)
            return { ok: false, code: 'stale-revision' };
          if (epoch !== selectionEpoch || token && !pins.has(token)) return { ok: false, code: 'stale-selection' };
          return { ok: true, value: undefined };
        };
        executingGuarded = true;
        suppressSelection++;
        try {
          surface.flushPendingInput();
          clearNativeSettlement();
          refreshState();
          const settled = validate();
          if (!settled.ok) return settled;
          const preparedCommand = eigenpalCommand(command);
          await module.prepareCommandFeatures(preparedCommand);
          const prepared = validate();
          if (!prepared.ok) return prepared;
          const result = active.exec(preparedCommand);
          if (!destroyed) refreshState();
          return result.ok ? { ok: true, value: undefined } : { ok: false, code: 'unsupported' };
        } finally { suppressSelection--; executingGuarded = false; }
      },
      selectImage(direction) {
        if (direction !== 'next' && direction !== 'previous') return { ok: false, code: 'invalid-option' };
        if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
        if (fault) return { ok: false, code: 'engine-failed' };
        if (writing() || nativeSettling || nativeDispatching()) return { ok: false, code: 'busy' };
        if (composing) return { ok: false, code: 'composing' };
        const active = current(), surface = active.surface, epoch = selectionEpoch;
        if (!surface) return { ok: false, code: 'unsupported' };
        const session = surface.session, generation = active.mountGeneration, revision = session.packageRevision();
        const validateOwner = (expectedEpoch: number): DocxResult<void> => {
          if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
          if (fault) return { ok: false, code: 'engine-failed' };
          if (composing) return { ok: false, code: 'composing' };
          if (editor !== active || active.surface !== surface || surface.session !== session ||
            active.mountGeneration !== generation || session.packageRevision() !== revision || selectionEpoch !== expectedEpoch)
            return { ok: false, code: 'stale-selection' };
          return { ok: true, value: undefined };
        };
        const original = captureImageIntent(active, image);
        const readSelection = () => {
          const state = surface.state(), drawing = surface.drawingSelectionIntent();
          return [state.selection.anchor.paragraphId, state.selection.anchor.offset,
            state.selection.head.paragraphId, state.selection.head.offset, drawing.kind,
            'drawingNodeId' in drawing ? drawing.drawingNodeId : null,
            state.cellSelection !== null, surface.storyScope().kind] as const;
        };
        const initialSelection = readSelection();
        executingGuarded = true;
        suppressSelection++;
        try {
          const target = selectImageTarget(active, image?.id ?? null, direction);
          const afterTarget = validateOwner(epoch);
          if (!afterTarget.ok) return afterTarget;
          if (!target.ok) return target;
          if (target.value.unchanged) return original?.valid() && original.paragraphId === target.value.paragraphId ?
            { ok: true, value: undefined } : { ok: false, code: 'stale-selection' };
          const published = surface.publishedLayout();
          const layout: DocxResult<void> = published.revision === revision ? qualifyImageLayout(published, target.value) :
            { ok: false, code: 'unsupported' };
          const beforeSelection = readSelection();
          const afterLayout = validateOwner(epoch);
          if (!afterLayout.ok) return afterLayout;
          if (beforeSelection.some((value, index) => value !== initialSelection[index])) {
            return { ok: false, code: 'stale-selection' };
          }
          if (!layout.ok) return layout;
          let selected;
          muteSelection++;
          try { selected = surface.selectDrawing(target.value.drawingId, target.value.paragraphId); }
          finally { muteSelection--; }
          if (!selected) {
            if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
            if (editor !== active || active.surface !== surface || surface.session !== session || active.mountGeneration !== generation) {
              return { ok: false, code: 'stale-selection' };
            }
            const actualSelection = readSelection();
            if (destroyed || !owned()) return { ok: false, code: 'destroyed' };
            if (editor !== active || active.surface !== surface || surface.session !== session || active.mountGeneration !== generation) {
              return { ok: false, code: 'stale-selection' };
            }
            if (session.packageRevision() !== revision || selectionEpoch !== epoch ||
              actualSelection.some((value, index) => value !== beforeSelection[index])) {
              clearResourceRefresh(); selectionEpoch++;
              emit('user-selection');
            }
            return { ok: false, code: fault ? 'engine-failed' : 'unsupported' };
          }
          const selectedPosition = { ...surface.state().selection.anchor };
          const validateSelected = (expectedEpoch: number): DocxResult<void> => {
            const owner = validateOwner(expectedEpoch);
            if (!owner.ok) return owner;
            const state = surface.state(), drawing = surface.drawingSelectionIntent();
            if (surface.storyScope().kind !== 'body' || state.cellSelection !== null ||
              state.selection.anchor.paragraphId !== target.value.paragraphId ||
              state.selection.head.paragraphId !== target.value.paragraphId ||
              state.selection.anchor.offset !== selectedPosition.offset ||
              state.selection.head.offset !== selectedPosition.offset ||
              !('drawingNodeId' in drawing) || drawing.drawingNodeId !== target.value.drawingId) {
              return { ok: false, code: 'stale-selection' };
            }
            return { ok: true, value: undefined };
          };
          const afterSelection = validateSelected(epoch);
          if (!afterSelection.ok) return afterSelection;
          clearResourceRefresh();
          const selectedEpoch = ++selectionEpoch;
          emit('user-selection');
          const beforeReveal = validateSelected(selectedEpoch);
          if (!beforeReveal.ok) return beforeReveal;
          surface.revealPosition(selectedPosition);
          const beforeFocus = validateSelected(selectedEpoch);
          if (!beforeFocus.ok) return beforeFocus;
          active.focus();
          return validateSelected(selectedEpoch);
        } finally { suppressSelection--; executingGuarded = false; }
      },
      refreshTableLabels(labels) {
        if (destroyed || saving || executingGuarded || nativeSettling || !owned()) return false;
        const { insertRowBelow, insertColumnRight } = labels;
        current().setTableInteractionLabel(key => key === 'table.insertRowBelow' ? insertRowBelow : insertColumnRight);
        return true;
      },
      charts() {
        if (destroyed || !owned()) return [];
        const surface = current().surface;
        if (!surface) return [];
        const revision = surface.session.packageRevision();
        if (chartCache?.surface === surface && chartCache.revision === revision) return chartCache.value;
        const value = chartPlacements(surface.session.currentPackage());
        chartCache = { surface, revision, value };
        return value;
      },
      setZoom(zoom) {
        if (destroyed || !owned()) return false;
        const active = current();
        return (zoom === 'fit'
          ? active.setZoomMode({ type: 'fit', fit: 'pageWidth', minZoom: 0.25, maxZoom: 1 })
          : active.setZoom(zoom)).ok;
      },
      selectedImageElement() {
        if (destroyed || saving || executingGuarded || !image?.supported || !owned()) return null;
        if (cachedSelectedImage && cachedSelectedImage.id === image.id &&
            mount.contains(cachedSelectedImage.element) &&
            cachedSelectedImage.element.getAttribute('data-drawing-node-id') === image.id) {
          return cachedSelectedImage.element;
        }
        for (const node of mount.querySelectorAll('[data-drawing-node-id]'))
          if (node.getAttribute('data-drawing-node-id') === image.id) {
            // The mount may live in another frame; brand-check against its own realm's constructor.
            const HtmlElement = node.ownerDocument?.defaultView?.HTMLElement;
            if (HtmlElement && node instanceof HtmlElement) {
              cachedSelectedImage = { id: image.id, element: node };
              return node;
            }
            return null;
          }
        cachedSelectedImage = null;
        return null;
      },
      paragraphStyles: editing.paragraphStyles,
      fontFamilies: editing.fontFamilies,
      find(query, options) {
        if (writing() || nativeSettling || nativeDispatching()) return { ok: false, code: 'busy' };
        return editing.find(query, options);
      },
      selectMatch: editing.selectMatch,
      replaceMatch(token, text) {
        const result = editing.replaceMatch(token, text);
        if (pendingState) refreshState();
        return result;
      },
      focus() {
        suppressSelection++;
        try { if (!current().focus().ok) throw new Error('Focus refused'); }
        finally { suppressSelection--; }
      },
      retainSelection() {
        const active = current(), epoch = selectionEpoch, intent = captureImageIntent(active, image);
        const pin = active.retainSelection();
        if (!pin) throw new Error('No selection');
        if (destroyed || editor !== active || epoch !== selectionEpoch || (intent && !intent.valid())) {
          if (!destroyed) active.releaseSelection(pin);
          throw new Error('Selection changed');
        }
        const token = {};
        pins.set(token, { pin, image: intent, epoch, position: selectionPosition(active) });
        return token;
      },
      releaseSelection(token) {
        const pin = pins.get(token);
        pins.delete(token);
        if (pin && editor && !destroyed) editor.releaseSelection(pin.pin);
      },
      pendingInput() {
        const own = insertions.pending();
        if (own) return own;
        // Plain text, dropped content and notes that the engine inserts itself wait for each other there.
        return destroyed ? null : waitingInput();
      },
      takeLostInput: insertions.takeLost,
      async save(signal) {
        if (signal.aborted || composing || saving || executingGuarded || insertions.pending()) throw new Error('Save unavailable');
        const document = mount.ownerDocument;
        const hadFocus = mount.contains(mountFocus(mount));
        const wasInert = mount.inert;
        saving = true;
        // The engine's save finalizes pending native input itself; its state refresh waits until the save has ended.
        const unsettled = nativeSettling;
        clearNativeSettlement();
        mount.inert = true;
        try {
          // The pinned engine's public save finalizes pending edits, serializes under
          // its synchronous write barrier, and returns independent snapshot bytes.
          // Suspending this owned surface also blocks input while pending edits settle;
          // changing editing mode would unnecessarily repaint all document pages.
          const bytes = await current().save();
          if (signal.aborted || destroyed) throw new Error('Save aborted');
          return new Uint8Array(bytes);
        } finally {
          try {
            if (!destroyed) {
              mount.inert = wasInert;
              // Suspending input can drop native focus; a user-selected outside
              // control keeps its focus, while a lost editor caret regains its input host.
              if (hadFocus && document.activeElement === document.body) {
                suppressSelection++;
                try { if (!fault) current().focus(); }
                finally { suppressSelection--; }
              }
            }
          }
          finally {
            saving = false;
            if (unsettled && !destroyed && !fault && owned()) refreshState();
          }
        }
      },
      destroy,
    };
    return { ok: true, value: port };
  } catch {
    destroy();
    return { ok: false, code: operation.signal.aborted ? 'aborted' : 'open-failed' };
  }
}

interface SelectionPosition {
  readonly anchor: string; readonly anchorOffset: number; readonly head: string; readonly headOffset: number; readonly cells: string;
}
/** A copied semantic selection: paragraph ids, offsets and the selected cells. */
function selectionPosition(editor: DocxEditorInstance): SelectionPosition | null {
  const state = editor.surface?.state();
  if (!state) return null;
  const { anchor, head } = state.selection;
  return { anchor: anchor.paragraphId, anchorOffset: anchor.offset, head: head.paragraphId, headOffset: head.offset,
    cells: state.cellSelection?.cellIds.join('\n') ?? '' };
}
function sameSelection(a: SelectionPosition | null, b: SelectionPosition | null): boolean {
  return a?.anchor === b?.anchor && a?.anchorOffset === b?.anchorOffset && a?.head === b?.head && a?.headOffset === b?.headOffset && a?.cells === b?.cells;
}

/** How long an open may go without visible progress before it fails. */
const OPEN_STALL_LIMIT = 30_000;
/** Fallback readiness probe; engine events wake the check sooner. */
const OPEN_PROBE_INTERVAL = 250;

/**
 * Settles once the engine reports painted pages, a failure, a cancellation or a lost mount. Engine
 * events wake the check; a coarse timer covers an open that paints without one. The deadline is a
 * stall limit, not a total: it restarts whenever the engine moves (an event, or a change in its
 * loading phase or page count) and whenever the page could not run timers on schedule (a busy main
 * thread or a background tab), so a large document on a slow device is not failed while it opens.
 */
function waitForReadiness(
  editor: DocxEditorInstance, signal: AbortSignal, owned: () => boolean, failed: () => boolean,
): Promise<DocxResult<void>> {
  return new Promise(resolve => {
    let finished = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let dueAt = 0;
    let progress = '';
    const releases: Array<() => void> = [];
    const unsubscribe = (release: () => void) => {
      try { release(); } catch { /* a listener left behind only wakes a check that has already settled */ }
    };
    let deadline = Date.now() + OPEN_STALL_LIMIT;
    const finish = (result: DocxResult<void>) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', evaluate);
      for (const release of releases.splice(0)) unsubscribe(release);
      resolve(result);
    };
    const moved = () => { deadline = Date.now() + OPEN_STALL_LIMIT; };
    function evaluate() {
      if (finished) return;
      clearTimeout(timer);
      if (signal.aborted) { finish({ ok: false, code: 'aborted' }); return; }
      if (!owned()) { finish({ ok: false, code: 'invalid-mount' }); return; }
      try {
        const snapshot = editor.snapshot();
        if (failed() || snapshot.parseError) { finish({ ok: false, code: 'invalid-document' }); return; }
        if (!snapshot.isLoading && !snapshot.isOpening && snapshot.page.total > 0) {
          finish({ ok: true, value: undefined }); return;
        }
        const phase = `${snapshot.isLoading}:${snapshot.isOpening ?? false}:${snapshot.page.total}`;
        if (phase !== progress) { progress = phase; moved(); }
      } catch { finish({ ok: false, code: 'open-failed' }); return; }
      if (Date.now() >= deadline) { finish({ ok: false, code: 'open-failed' }); return; }
      dueAt = Date.now() + OPEN_PROBE_INTERVAL;
      timer = setTimeout(probe, OPEN_PROBE_INTERVAL);
    }
    const probe = () => {
      // A timer that fired well past its due time means the page was busy or throttled, not idle.
      const lateBy = Date.now() - dueAt;
      if (lateBy > OPEN_PROBE_INTERVAL) deadline += lateBy;
      evaluate();
    };
    // An engine event is progress; it also settles the open without waiting for the probe.
    const check = () => { moved(); evaluate(); };
    for (const event of ['selectionChange', 'change', 'diagnostic', 'error'] as const) {
      if (finished) break;
      const release = editor.on(event, check);
      // An engine may replay its state while subscribing, settling the open before this returns.
      if (finished) unsubscribe(release);
      else releases.push(release);
    }
    if (finished) return;
    signal.addEventListener('abort', evaluate, { once: true });
    evaluate();
  });
}
