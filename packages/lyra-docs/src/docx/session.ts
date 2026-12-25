import type { DocxReviewAction, DocxReviewReport } from './review-types.js';
import { isDocxReviewAction } from './review-types.js';
import type { DocxOutline, DocxDocumentInspection, DocxFragment, DocxFragmentRequest, DocxSelectionBlock } from './document-inspection-types.js';
import { DOCX_FRAGMENT_LIMITS, batchRefusal, normalizeDocxBatch, normalizeDocxRevision, normalizeFragmentRequest } from './document-operations.js';
import { buildEditPreview, type DocxEditPreviewResult, type PreviewPlanStep } from './edit-preview.js';
import type { DocxChartPlacement } from './eigenpal-charts.js';
import type { DocxEngineBatchResult, DocxEngineEvent, DocxEnginePort, DocxEngineImageOperation, DocxMountOwnership, DocxSessionPort, DocxTableLabels } from './engine-port.js';
import { normalizeImageInsertion, normalizeImageReplacement, imageInsertionAborted, listenImageInsertionAbort } from './image-insertion-input.js';
import { DOCX_LIMITS, isDocxImageAction, isDocxTableAction, normalizeDocxAction, normalizeDocxReplacement, normalizeDocxSearch } from './commands.js';
import { ownDataRecord } from '../shared/own-data-record.js';
import { isAbortSignal, isUint8Array } from '../shared/realm-brands.js';
import type {
  DocxAction, DocxBatchOptions, DocxBatchResult, DocxBatchStep, DocxCommand, DocxCommandAvailability, DocxRefusalCode, DocxResult, DocxRevision,
  DocxSaveReceipt, DocxSerializationOptions, DocxSelection, DocxSelectionLease, DocxSession,
  DocxSessionOptions, DocxSnapshot, DocxSource, DocxStatus, DocxFormatting,
  DocxParagraphStyles, DocxFontFamilies, DocxSearchResults, DocxTableAction, DocxTableContext, DocxImageAction, DocxImageContext, DocxImageDescription, DocxImageDirection,
  DocxImageSource, DocxInsertImageOptions
} from './types.js';

const commands: readonly DocxCommand[] = ['bold', 'italic', 'underline', 'strikethrough', 'superscript', 'subscript', 'undo', 'redo'];
// The input cap equals the export cap, so every package this session saves can be reopened.
const maxInputBytes = DOCX_LIMITS.inputBytes;
const maxExportBytes = DOCX_LIMITS.inputBytes;
const emptyFormatting: Readonly<DocxFormatting> = Object.freeze({ paragraphStyleId: null, alignment: null,
  fontFamily: null, fontSizePoints: null, color: null, bulletList: false, numberedList: false });
const ok = <T>(value: T): DocxResult<T> => Object.freeze({ ok: true, value });
const refused = <T = never>(code: DocxRefusalCode): DocxResult<T> => Object.freeze({ ok: false, code });
const disabled = (reason: DocxRefusalCode): DocxCommandAvailability => Object.freeze({ enabled: false, reason });
// Page-unique and unguessable without `crypto.randomUUID()`, which only secure contexts expose.
const randomId = () => Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-');
function safely(action: (() => void) | null | undefined) {
  try { action?.(); } catch { /* Continue releasing independently owned handles. */ }
}
function equalRevision(a: DocxRevision | null | undefined, b: DocxRevision | null | undefined) {
  return !!a && !!b && a.documentId === b.documentId && a.value === b.value;
}
function searchRevisionOptions(value: unknown, allowSelection = false): DocxResult<{ expectedRevision?: DocxRevision; selection?: DocxSelectionLease }> {
  try {
    const options = ownDataRecord(value);
    if (!options || Object.keys(options).some(key => key !== 'expectedRevision' && !(allowSelection && key === 'selection'))) return refused('invalid-option');
    if (options['selection'] !== undefined && (!options['selection'] || typeof options['selection'] !== 'object')) return refused('invalid-option');
    const selection = options['selection'] === undefined ? {} : { selection: options['selection'] as DocxSelectionLease };
    if (options['expectedRevision'] === undefined) return ok(selection);
    const revision = normalizeDocxRevision(options['expectedRevision']);
    return revision ? ok({ expectedRevision: revision, ...selection }) : refused('invalid-option');
  } catch { return refused('invalid-option'); }
}
const nativeAborted = typeof AbortSignal === 'function' ? Object.getOwnPropertyDescriptor(AbortSignal.prototype, 'aborted')!.get! : null;
const nativeListen = EventTarget.prototype.addEventListener, nativeUnlisten = EventTarget.prototype.removeEventListener;
/** An abort signal observed only through the platform's own accessors, so no caller code runs while the session changes state. */
interface OperationSignal { readonly aborted: () => boolean; listen(onAbort: () => void): () => void }
function operationSignal(signal: AbortSignal): OperationSignal {
  return {
    aborted: () => Reflect.apply(nativeAborted!, signal, []) as boolean,
    listen(onAbort) {
      Reflect.apply(nativeListen, signal, ['abort', onAbort, { once: true }]);
      return () => { Reflect.apply(nativeUnlisten, signal, ['abort', onAbort]); };
    },
  };
}
/** Snapshot an operation's options once, refusing malformed options or a malformed revision before any state changes.
 * A signal is any realm's `AbortSignal`; its own properties are never read, so a signal-like object is refused. */
function operationOptions(value: unknown, allowRevision: boolean): DocxResult<{ signal?: OperationSignal; expectedRevision?: DocxRevision }> {
  try {
    if (value === undefined) return ok({});
    const options = ownDataRecord(value);
    if (!options || Object.keys(options).some(key => key !== 'signal' && !(allowRevision && key === 'expectedRevision'))) {
      return refused('invalid-option');
    }
    const signal = options['signal'], revision = allowRevision ? options['expectedRevision'] : undefined;
    if (signal !== undefined && !isAbortSignal(signal)) return refused('invalid-option');
    const expectedRevision = revision === undefined ? undefined : normalizeDocxRevision(revision);
    if (expectedRevision === null) return refused('invalid-option');
    return ok({ ...(signal === undefined ? {} : { signal: operationSignal(signal) }), ...(expectedRevision ? { expectedRevision } : {}) });
  } catch { return refused('invalid-option'); }
}
const typedLength = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(Uint8Array.prototype) as object, 'byteLength')!.get!;
interface Operation {
  kind: 'saving' | 'inserting-image' | 'replacing-image';
  controller: AbortController;
  interruption: Promise<DocxResult<never>>;
  termination: Promise<DocxResult<never>>;
  interrupt(code: DocxRefusalCode): void;
  cleanup(): void;
}
interface ImageOperationState {
  operation: Operation;
  engine: DocxEnginePort;
  armed: boolean;
  committed: DocxRevision | null;
}
interface DocumentTarget {
  readonly token: object;
  readonly revision: DocxRevision;
}
interface RetainedSelection {
  lease: DocxSelectionLease;
  token: object;
  revision: DocxRevision;
}

/** Internal constructor; neither the port nor this factory is a package export. */
export function createInternalDocxSession(options: DocxSessionOptions, port: DocxSessionPort): DocxResult<DocxSession> {
  let mount: HTMLElement;
  let readOnly: boolean;
  try {
    if (!options || typeof options !== 'object') return refused('invalid-option');
    const rawMount = options.mount;
    const rawReadOnly = options.readOnly;
    if (typeof rawMount !== 'object' || rawMount === null ||
        (rawReadOnly !== undefined && typeof rawReadOnly !== 'boolean')) return refused('invalid-option');
    mount = rawMount;
    readOnly = rawReadOnly ?? false;
  } catch {
    return refused('invalid-option');
  }
  let session: InternalDocxSession | null = null;
  let lost = false;
  let claimed: DocxMountOwnership | null = null;
  try {
    const claim = port.claimMount(mount, () => { lost = true; session?.destroy(); });
    if (!claim.ok) return claim;
    claimed = claim.value;
    if (lost || !claim.value.valid()) {
      safely(() => claim.value.release());
      return refused('invalid-mount');
    }
    session = new InternalDocxSession(readOnly, port, claim.value);
    return ok(session);
  } catch { safely(() => claimed?.release()); return refused('invalid-mount'); }
}

/** Component-only localization bridge; deliberately absent from the public package barrels. */
export function refreshInternalDocxTableLabels(session: DocxSession, labels: DocxTableLabels): boolean {
  return session instanceof InternalDocxSession && session.refreshTableLabels(labels);
}

/** Component-only chart bridge; absent from the public package barrels. */
export function internalDocxCharts(session: DocxSession | null): readonly DocxChartPlacement[] {
  return session instanceof InternalDocxSession ? session.charts() : [];
}

/** Component-only zoom bridge; absent from the public package barrels. */
export function setInternalDocxZoom(session: DocxSession | null, zoom: number | 'fit'): boolean {
  return session instanceof InternalDocxSession && session.setZoom(zoom);
}

/** Component-only painted-image bridge for resize handles; absent from the public package barrels. */
export function internalDocxSelectedImageElement(session: DocxSession | null): HTMLElement | null {
  return session instanceof InternalDocxSession ? session.selectedImageElement() : null;
}

/** Component-only bridge for annotating painted body paragraphs. */
export function internalDocxParagraphIndexes(session: DocxSession): ReadonlyMap<string, number> | null {
  return session instanceof InternalDocxSession ? session.paragraphIndexes() : null;
}

/** Component-only bridge checking whether a retained selection lease is still active in the session. */
export function internalDocxLeaseActive(session: DocxSession | null, lease: DocxSelectionLease | null): boolean {
  return session instanceof InternalDocxSession ? session.leaseActive(lease) : true;
}

class InternalDocxSession implements DocxSession {
  private status: DocxStatus = 'idle';
  private revision: DocxRevision | null = null;
  private dirty = false;
  private composing = false;
  private selectionKind: DocxSelection['kind'] = 'none';
  private selectionVersion = 0;
  private formatting = emptyFormatting;
  private table: Readonly<DocxTableContext> | null = null;
  private image: Readonly<DocxImageContext> | null = null;
  private commandOwner: object | null = null;
  private searchVersion = 0;
  private readonly matches = new Map<string, { token: object; revision: DocxRevision }>();
  private readonly outlineTargets = new Map<string, DocumentTarget>();
  private readonly diagnosticTargets = new Map<string, DocumentTarget>();
  private readonly reviewTargets = new Map<string, DocumentTarget>();
  private readonly fragmentTargets = new Map<string, DocumentTarget>();
  /** Committed engine changes observed while a batch owns the document; they become one revision. */
  private batch: { armed: boolean; changes: number } | null = null;
  private imageReady = false;
  private publishedImageReady = false;
  private error: DocxRefusalCode | null = null;
  private engine: DocxEnginePort | null = null;
  private unsubscribeEngine: (() => void) | null = null;
  private operation: Operation | null = null;
  private imageOperation: ImageOperationState | null = null;
  private lease: RetainedSelection | null = null;
  private receipt: DocxSaveReceipt | null = null;
  private readonly destroyedEngines = new WeakSet<DocxEnginePort>();
  private readonly listeners = new Set<() => void>();
  private cached!: Readonly<DocxSnapshot>;

  constructor(
    private readonly readOnly: boolean,
    private port: DocxSessionPort | null,
    private ownership: DocxMountOwnership | null
  ) { this.publish(); }

  refreshTableLabels(labels: DocxTableLabels): boolean {
    if (this.gate() || !this.engine) return false;
    try { return this.engine.refreshTableLabels?.(Object.freeze({ ...labels })) ?? false; }
    catch { return false; }
  }
  charts(): readonly DocxChartPlacement[] {
    if (!this.owned() || this.status !== 'ready' || !this.engine) return [];
    try { return this.engine.charts?.() ?? []; }
    catch { return []; }
  }
  setZoom(zoom: number | 'fit'): boolean {
    if (!this.owned() || this.status !== 'ready' || !this.engine) return false;
    if (zoom !== 'fit' && !(Number.isFinite(zoom) && zoom >= 0.25 && zoom <= 4)) return false;
    try { return this.engine.setZoom?.(zoom) ?? false; }
    catch { return false; }
  }
  paragraphIndexes(): ReadonlyMap<string, number> | null {
    if (!this.owned() || this.status !== 'ready') return null;
    return this.engine?.paragraphIndexes?.() ?? null;
  }
  leaseActive(lease: DocxSelectionLease | null): boolean {
    return lease !== null && this.lease?.lease === lease;
  }
  selectedImageElement(): HTMLElement | null {
    if (this.gate() || !this.engine || !this.image || !this.imageReady) return null;
    try { return this.engine.selectedImageElement?.() ?? null; }
    catch { return null; }
  }
  snapshot() { return this.cached; }
  canInsertImage(): DocxCommandAvailability {
    if (this.status === 'destroyed') return disabled('destroyed');
    if (this.operation || this.commandOwner) return disabled('busy');
    if (this.status !== 'ready' || !this.engine) return disabled('not-ready');
    if (this.composing) return disabled('composing');
    if (this.readOnly) return disabled('read-only');
    if (this.selectionKind !== 'caret' || !this.engine.beginImageInsertion) return disabled('unsupported');
    return Object.freeze({ enabled: true });
  }
  canReplaceImage(): DocxCommandAvailability {
    if (this.status === 'destroyed') return disabled('destroyed');
    if (this.operation || this.commandOwner) return disabled('busy');
    if (this.status !== 'ready' || !this.engine) return disabled('not-ready');
    if (this.composing) return disabled('composing');
    if (this.readOnly) return disabled('read-only');
    if (!this.image) return disabled('no-selection');
    if (!this.imageReady || !this.engine.beginImageReplacement) return disabled('unsupported');
    return Object.freeze({ enabled: true });
  }
  insertImage(source: DocxImageSource, options: DocxInsertImageOptions = {}): Promise<DocxResult<DocxRevision>> {
    return this.applyImage(source, options, 'inserting-image', () => this.canInsertImage(),
      engine => engine.beginImageInsertion!(), normalizeImageInsertion);
  }
  replaceImage(bytes: Uint8Array, options: DocxInsertImageOptions = {}): Promise<DocxResult<DocxRevision>> {
    return this.applyImage(bytes, options, 'replacing-image', () => this.canReplaceImage(),
      engine => engine.beginImageReplacement!(), normalizeImageReplacement);
  }
  private async applyImage<T>(source: unknown, options: DocxInsertImageOptions,
    kind: 'inserting-image' | 'replacing-image', availability: () => DocxCommandAvailability,
    capture: (engine: DocxEnginePort) => DocxResult<DocxEngineImageOperation<T>>,
    normalize: (source: unknown, options: unknown, validate: () => DocxResult<void>,
      accept: (options: Readonly<DocxInsertImageOptions>) => DocxResult<void>) => DocxResult<{ readonly source: T }>
  ): Promise<DocxResult<DocxRevision>> {
    const gate = this.gate(); if (gate) return refused(gate);
    const available = availability(); if (!available.enabled) return refused(available.reason ?? 'unsupported');
    const engine = this.engine!, revision = this.revision!, selection = this.selectionVersion, entryLease = this.lease;
    const operation = this.begin(undefined, kind);
    const state: ImageOperationState = { operation, engine, armed: false, committed: null };
    this.imageOperation = state;
    let handle: DocxEngineImageOperation<T> | null = null, supplied = false, optionsAccepted = false;
    let removeAbort: (() => void) | null = null, released = false;
    const initialCleanup = operation.cleanup;
    operation.cleanup = () => {
      if (released) return;
      released = true;
      safely(removeAbort); safely(initialCleanup); safely(() => handle?.release());
      if (supplied && this.lease === entryLease) this.releaseLease();
      if (this.imageOperation === state) this.imageOperation = null;
    };
    const validate = (): DocxResult<void> => {
      if (this.status === 'destroyed') return refused('destroyed');
      if (this.ownership?.check && !this.ownership.check()) return refused('destroyed');
      if (this.status !== 'ready' || this.engine !== engine) return refused(this.error ?? 'stale-revision');
      if (this.operation !== operation || released) return refused('busy');
      if (this.revision !== revision) return refused('stale-revision');
      if (this.composing) return refused('composing');
      if (selection !== this.selectionVersion || ((!optionsAccepted || supplied) && this.lease !== entryLease)) return refused('stale-selection');
      if (!state.armed && operation.controller.signal.aborted) return refused('aborted');
      return handle?.validate(supplied ? entryLease?.token : undefined) ?? ok(undefined);
    };
    const finish = (result: DocxResult<DocxRevision>): DocxResult<DocxRevision> => {
      this.end(operation);
      this.publish();
      return state.committed ? ok(state.committed) : result;
    };
    try {
      const captured = capture(engine);
      if (!captured.ok) return finish(captured);
      handle = captured.value;
      if (released) safely(() => handle?.release());
      const original = validate(); if (!original.ok) return finish(original);
      const normalized = normalize(source, options, validate, checked => {
        if (checked.expectedRevision && !equalRevision(checked.expectedRevision, revision)) return refused('stale-revision');
        const requested = checked.selection !== undefined;
        if (requested && (!entryLease || checked.selection !== entryLease.lease || !equalRevision(entryLease.revision, revision))) return refused('stale-selection');
        supplied = requested;
        optionsAccepted = true;
        if (checked.signal) {
          removeAbort = listenImageInsertionAbort(checked.signal, () => { if (!state.armed) operation.controller.abort(); });
          if (imageInsertionAborted(checked.signal)) operation.controller.abort();
        }
        return validate();
      });
      if (!normalized.ok) return finish(normalized);
      this.publish();
      const published = validate(); if (!published.ok) return finish(published);
      const task = handle.execute(normalized.value.source, {
        ...(supplied ? { retainedSelection: entryLease!.token } : {}), signal: operation.controller.signal,
        validateOriginal: validate,
        armCommit: () => {
          const valid = validate(); if (!valid.ok) return valid;
          if (state.armed) return refused('busy');
          state.armed = true;
          return ok(undefined);
        }
      }).catch(() => refused('engine-failed'));
      const result = await Promise.race([task, operation.termination]);
      if (state.committed) return finish(ok(state.committed));
      const current = validate();
      if (!current.ok) return finish(current);
      if (result.ok) { this.failEngine(); return finish(refused('engine-failed')); }
      return finish(result);
    } catch {
      if (state.committed) return finish(ok(state.committed));
      const current = validate();
      return finish(current.ok ? refused('engine-failed') : current);
    }
  }
  subscribe(listener: () => void) {
    if (this.status === 'destroyed') return () => {};
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private owned() {
    if (this.ownership) {
      try { if (!this.ownership.valid()) this.destroy(); }
      catch { this.destroy(); }
    }
    return this.status !== 'destroyed';
  }
  private gate(): DocxRefusalCode | null {
    if (!this.owned()) return 'destroyed';
    if (this.operation || this.commandOwner) return 'busy';
    if (this.status !== 'ready') return 'not-ready';
    return null;
  }
  private availability(command: DocxAction): DocxCommandAvailability {
    if (this.status === 'destroyed') return disabled('destroyed');
    if (this.operation || this.commandOwner) return disabled('busy');
    if (this.status !== 'ready' || !this.engine) return disabled('not-ready');
    if (this.composing) return disabled('composing');
    if (this.readOnly) return disabled('read-only');
    if (isDocxTableAction(command) && this.selectionKind !== 'caret') return disabled('unsupported');
    try {
      const engine = this.engine;
      const reviewTarget = isDocxReviewAction(command) && 'id' in command ? this.documentTarget(this.reviewTargets, command.id) : null;
      if (reviewTarget && !reviewTarget.ok) return disabled(reviewTarget.code);
      const result = isDocxReviewAction(command) ?
        engine.canReview?.(command, reviewTarget?.ok ? reviewTarget.value.token : undefined) ?? disabled('unsupported') : engine.can(command);
      if (this.engine !== engine || this.status !== 'ready') return disabled(this.completionFailure() ?? 'not-ready');
      if (this.operation || this.commandOwner) return disabled('busy');
      if (this.composing) return disabled('composing');
      if (!result.enabled) return disabled(result.reason ?? 'unsupported');
      return Object.freeze({ enabled: true,
        ...((command === 'undo' || command === 'redo' || result.active === undefined) ? {} : { active: result.active }) });
    } catch { return disabled(this.completionFailure() ?? 'unsupported'); }
  }
  can(command: DocxAction) {
    const normalized = normalizeDocxAction(command);
    if (!normalized.ok) return disabled(normalized.code);
    this.owned();
    return this.availability(normalized.value);
  }
  private publish() {
    const previous = this.cached;
    const available = Object.fromEntries(commands.map(command => [command, this.availability(command)])) as Record<DocxCommand, DocxCommandAvailability>;
    // An engine capability hook may have caused a nested terminal publication.
    if (this.cached !== previous) return;
    const activity = this.status === 'ready' && this.operation ? this.operation.kind : null;
    if (previous && previous.status === this.status && previous.activity === activity &&
        previous.revision === this.revision && previous.dirty === this.dirty && previous.composing === this.composing &&
        previous.formatting === this.formatting && previous.table === this.table && previous.image === this.image &&
        this.publishedImageReady === this.imageReady &&
        previous.selection.kind === this.selectionKind && previous.selection.version === this.selectionVersion &&
        previous.error?.code === (this.error ?? undefined) && commands.every(command => {
          const a = previous.commands[command], b = available[command];
          return a.enabled === b.enabled && a.reason === b.reason && a.active === b.active;
        })) return;
    this.cached = Object.freeze({ status: this.status, activity, revision: this.revision, dirty: this.dirty,
      readOnly: this.readOnly, composing: this.composing,
      formatting: this.formatting, table: this.table, image: this.image,
      selection: Object.freeze({ version: this.selectionVersion, kind: this.selectionKind }),
      commands: Object.freeze(available), error: this.error ? Object.freeze({ code: this.error }) : null });
    this.publishedImageReady = this.imageReady;
    const published = this.cached;
    for (const listener of [...this.listeners]) {
      if (!this.listeners.has(listener)) continue;
      try { listener(); } catch { safely(() => this.port?.subscriberFailed?.()); }
      // A reentrant transition has already notified its own subscriber snapshot.
      if (this.cached !== published) break;
    }
  }
  private begin(signal?: OperationSignal, kind: Operation['kind'] = 'saving'): Operation {
    const controller = new AbortController();
    let interrupt!: (code: DocxRefusalCode) => void;
    const interruption = new Promise<DocxResult<never>>(resolve => { interrupt = code => resolve(refused(code)); });
    let terminate!: (code: DocxRefusalCode) => void;
    const termination = new Promise<DocxResult<never>>(resolve => { terminate = code => resolve(refused(code)); });
    const aborted = () => { controller.abort(); interrupt('aborted'); };
    const unlisten = signal?.listen(aborted);
    const operation = { kind, controller, interruption, termination,
      interrupt: (code: DocxRefusalCode) => { interrupt(code); if (code !== 'aborted') terminate(code); },
      cleanup: () => { unlisten?.(); } };
    this.operation = operation;
    return operation;
  }
  private end(operation: Operation) {
    // Release ownership first: a failing cleanup must never leave the session busy.
    if (this.operation === operation) this.operation = null;
    safely(() => operation.cleanup());
  }
  private current(operation: Operation) { return this.operation === operation; }
  private destroyed() { return this.status === 'destroyed'; }
  private completionFailure(): DocxRefusalCode | null {
    if (this.destroyed()) return 'destroyed';
    return this.status === 'error' ? this.error ?? 'engine-failed' : null;
  }
  private disposeEngine(engine: DocxEnginePort) {
    if (this.destroyedEngines.has(engine)) return;
    this.destroyedEngines.add(engine);
    safely(() => engine.destroy());
  }
  private releaseLease() {
    const lease = this.lease;
    this.lease = null;
    if (lease && this.engine) safely(() => this.engine?.releaseSelection(lease.token));
  }
  private cleanupEngine() {
    this.clearSearch();
    this.clearTargets();
    this.formatting = emptyFormatting;
    this.table = null; this.image = null; this.imageReady = false;
    this.releaseLease();
    const off = this.unsubscribeEngine;
    this.unsubscribeEngine = null;
    safely(off);
    const engine = this.engine;
    this.engine = null;
    if (engine) this.disposeEngine(engine);
    const ownership = this.ownership;
    this.ownership = null;
    safely(() => ownership?.release());
    this.receipt = null;
  }
  private failOpen(operation: Operation, code: DocxRefusalCode) {
    if (this.destroyed()) return refused<DocxRevision>('destroyed');
    this.end(operation);
    this.status = 'error'; this.error = code;
    this.cleanupEngine(); this.port = null;
    this.publish();
    return this.destroyed() ? refused<DocxRevision>('destroyed') : refused<DocxRevision>(code);
  }
  async open(source: DocxSource, options: { signal?: AbortSignal } = {}): Promise<DocxResult<DocxRevision>> {
    if (!this.owned()) return refused('destroyed');
    if (this.operation) return refused('busy');
    if (this.status !== 'idle') return refused('already-open');
    const checked = operationOptions(options, false);
    if (!checked.ok) return checked;
    const { signal } = checked.value;
    if (signal?.aborted()) return refused('aborted');
    // Read the caller's source once, so a getter cannot pass the size check and then supply other bytes.
    let copy: DocxSource;
    try {
      const kind = source?.kind;
      const bytes: unknown = kind === 'docx' ? (source as { bytes?: unknown }).bytes : undefined;
      if (kind === 'blank') copy = { kind: 'blank' };
      else if (kind === 'docx' && isUint8Array(bytes)) {
        // The intrinsic length is what a copy allocates; an own `byteLength` property cannot shrink it.
        if ((Reflect.apply(typedLength, bytes, []) as number) > maxInputBytes) return refused('resource-limit');
        copy = { kind: 'docx', bytes: new Uint8Array(bytes) };
      } else return refused('invalid-option');
    } catch { return refused('invalid-option'); }
    // Reading the caller's source may have run caller code that destroyed or reused this session.
    if (!this.owned()) return refused('destroyed');
    if (this.operation) return refused('busy');
    if (this.status !== 'idle') return refused('already-open');
    const operation = this.begin(signal);
    this.status = 'opening'; this.publish();
    if (!this.owned() || !this.current(operation)) return refused('destroyed');
    if (operation.controller.signal.aborted) return this.failOpen(operation, 'aborted');
    let incoming: Promise<DocxResult<DocxEnginePort>>;
    try {
      incoming = this.port!.open(copy, { readOnly: this.readOnly, signal: operation.controller.signal });
    } catch { return this.failOpen(operation, 'open-failed'); }
    const guarded = incoming.then(result => {
      if (!this.current(operation) || operation.controller.signal.aborted || !this.owned()) {
        if (result.ok) this.disposeEngine(result.value);
        return refused<DocxEnginePort>(this.status === 'destroyed' ? 'destroyed' : 'aborted');
      }
      return result;
    }, () => refused<DocxEnginePort>('open-failed'));
    const result = await Promise.race([guarded, operation.interruption]);
    if (!this.owned() || !this.current(operation)) {
      if (result.ok) this.disposeEngine(result.value);
      return refused('destroyed');
    }
    if (operation.controller.signal.aborted) {
      if (result.ok) this.disposeEngine(result.value);
      return this.failOpen(operation, 'aborted');
    }
    if (!result.ok) return this.failOpen(operation, result.code);
    const engine = result.value;
    this.engine = engine;
    try {
      const off = engine.subscribe(event => this.engineEvent(engine, event));
      if (!this.owned() || !this.current(operation)) { safely(off); return refused('destroyed'); }
      this.unsubscribeEngine = off;
      if (operation.controller.signal.aborted) return this.failOpen(operation, 'aborted');
      const state = engine.inspect();
      if (!this.owned() || !this.current(operation)) return refused('destroyed');
      if (operation.controller.signal.aborted) return this.failOpen(operation, 'aborted');
      this.selectionKind = state.selection; this.composing = state.composing;
      this.updateFormatting(state.formatting);
      this.updateTable(state.table ?? null);
      this.updateImage(state.image ?? null, state.imageReady ?? false);
      this.revision = Object.freeze({ documentId: randomId(), value: 0 });
    } catch { return this.failOpen(operation, 'open-failed'); }
    this.end(operation);
    // A fresh blank document has nothing to lose; it becomes dirty on its first committed change.
    this.dirty = false;
    this.status = 'ready'; this.publish();
    const failure = this.completionFailure();
    return failure ? refused(failure) : ok(this.revision!);
  }
  private engineEvent(emitter: DocxEnginePort, event: DocxEngineEvent) {
    if (this.status !== 'ready' || this.engine !== emitter) return;
    if (this.batch?.armed) {
      // An armed batch publishes once, after it commits or reverts; a mid-batch snapshot would pair
      // mutated content with the previous revision, dirty flag and save receipt.
      if (event === 'change') this.batch.changes++;
      return;
    }
    // Record the committed change even when its subsequent inspection fails.
    if (event === 'change') {
      this.revision = Object.freeze({ documentId: this.revision!.documentId, value: this.revision!.value + 1 });
      this.dirty = true;
      // A receipt for an older revision can never be acknowledged; release its bytes now.
      this.receipt = null;
      const insertion = this.imageOperation;
      if (insertion?.armed && insertion.engine === emitter && insertion.operation === this.operation && !insertion.committed) {
        insertion.committed = this.revision;
      }
      this.clearSearch();
    }
    if (!this.owned()) return;
    // A composition that revokes a retained selection changes it, even when the caret kind is unchanged.
    const revoked = event === 'composition' && this.lease !== null;
    if (event === 'change' || event === 'user-selection' || event === 'composition') this.releaseLease();
    if (!this.owned() || !this.engine || this.status !== 'ready') return;
    let state;
    try { state = this.engine.inspect(); }
    catch { this.failEngine(); return; }
    if (!this.owned() || this.status !== 'ready') return;
    if (event === 'user-selection' || revoked || state.selection !== this.selectionKind) this.selectionVersion++;
    this.selectionKind = state.selection; this.composing = state.composing;
    this.updateFormatting(state.formatting);
      this.updateTable(state.table ?? null);
      this.updateImage(state.image ?? null, state.imageReady ?? false);
    this.publish();
  }
  private failEngine() {
    if (this.destroyed()) return;
    this.status = 'error'; this.error = 'engine-failed';
    const operation = this.operation;
    this.operation = null;
    operation?.interrupt('engine-failed');
    operation?.controller.abort();
    safely(() => operation?.cleanup());
    this.cleanupEngine(); this.port = null;
    this.composing = false; this.selectionKind = 'none';
    this.publish();
  }
  retainSelection(): DocxResult<DocxSelectionLease> {
    const gate = this.gate();
    if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    if (this.selectionKind === 'none') return refused('no-selection');
    this.releaseLease();
    const invalid = this.completionFailure() ?? this.gate();
    if (invalid) return refused(invalid);
    const engine = this.engine!;
    const revision = this.revision!;
    const selectionVersion = this.selectionVersion;
    try {
      const token = engine.retainSelection();
      const failure = this.completionFailure() ?? this.gate() ??
        (this.composing ? 'composing' : null) ??
        ((!equalRevision(revision, this.revision) || selectionVersion !== this.selectionVersion) ? 'stale-selection' : null);
      if (failure || this.engine !== engine) {
        safely(() => engine.releaseSelection(token));
        return refused(this.completionFailure() ?? failure ?? 'stale-selection');
      }
      const lease: DocxSelectionLease = Object.freeze({ release: () => {
        if (this.lease?.lease === lease) this.releaseLease();
      } });
      this.lease = { lease, token, revision };
      return ok(lease);
    } catch { return refused(this.completionFailure() ?? 'no-selection'); }
  }
  async execute(command: DocxAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease } = {}): Promise<DocxResult<DocxRevision>> {
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image') return refused('busy');
    const entryRevision = this.revision, entrySelection = this.selectionVersion;
    const checkedOptions = searchRevisionOptions(options, true);
    if (!checkedOptions.ok) return checkedOptions;
    options = checkedOptions.value;
    const checkedAction = normalizeDocxAction(command);
    if (!checkedAction.ok) return checkedAction;
    command = checkedAction.value;
    const initialSnapshot = this.cached;
    let result: DocxResult<DocxRevision>;
    try {
      const reflected = isDocxReviewAction(command) && entryRevision ? this.completionFailure() ??
        (!equalRevision(entryRevision, this.revision) ? 'stale-revision' : entrySelection !== this.selectionVersion ? 'stale-selection' : null) : null;
      result = reflected ? refused(reflected) : await this.executeCommand(command, options);
    } catch { result = refused(this.completionFailure() ?? 'unsupported'); }
    if (options.selection && this.lease?.lease === options.selection) this.releaseLease();
    this.owned();
    const failure = this.completionFailure();
    return failure && this.cached !== initialSnapshot ? refused(failure) : result.ok ? ok(this.revision!) : result;
  }
  /** `command` is already normalized by `execute()`. */
  private async executeCommand(command: DocxAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease }): Promise<DocxResult<DocxRevision>> {
    const gate = this.gate();
    if (gate) return refused(gate);
    if (options.expectedRevision && !equalRevision(options.expectedRevision, this.revision)) return refused('stale-revision');
    const supplied = options.selection;
    if (supplied && (this.lease?.lease !== supplied || !equalRevision(this.lease.revision, this.revision))) return refused('stale-selection');
    if (isDocxReviewAction(command)) return this.executeReview(command, options);
    if (isDocxImageAction(command)) return this.executeImage(command, options);
    if (isDocxTableAction(command)) return this.executeTable(command, options);
    const before = this.revision;
    const available = this.availability(command);
    if (!available.enabled) return refused(available.reason ?? 'unsupported');
    if (!equalRevision(before, this.revision)) return refused('stale-revision');
    if (supplied && this.lease?.lease !== supplied) return refused('stale-selection');
    const engine = this.engine!, owner = {}, revision = this.revision, selection = this.selectionVersion;
    const retained = supplied ? this.lease!.token : undefined;
    this.commandOwner = owner;
    const validate = (): DocxResult<void> => {
      if (!this.owned()) return refused('destroyed');
      const failure = this.completionFailure(); if (failure) return refused(failure);
      if (this.commandOwner !== owner || this.engine !== engine || this.operation) return refused('busy');
      if (!equalRevision(revision, this.revision)) return refused('stale-revision');
      if (this.composing) return refused('composing');
      if (selection !== this.selectionVersion || supplied && this.lease?.lease !== supplied) return refused('stale-selection');
      return ok(undefined);
    };
    try {
      const result = await engine.execute(command, retained, validate);
      return result.ok ? ok(this.revision!) : result;
    } finally { if (this.commandOwner === owner) this.commandOwner = null; this.publish(); }
  }
  private async executeReview(command: DocxReviewAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease }): Promise<DocxResult<DocxRevision>> {
    if (this.composing) return refused('composing');
    if (this.readOnly) return refused('read-only');
    const target = 'id' in command ? this.documentTarget(this.reviewTargets, command.id, options.expectedRevision) : null;
    if (target && !target.ok) return target;
    const engine = this.engine!, revision = this.revision!, selection = this.selectionVersion;
    if (!engine.executeReview) return refused('unsupported');
    const owner = {}, supplied = options.selection, retained = supplied ? this.lease!.token : undefined;
    this.commandOwner = owner;
    const validate = (): DocxResult<void> => {
      if (!this.owned()) return refused('destroyed');
      const failure = this.completionFailure(); if (failure) return refused(failure);
      if (this.commandOwner !== owner || this.engine !== engine || this.operation) return refused('busy');
      if (!equalRevision(revision, this.revision)) return refused('stale-revision');
      if (this.composing) return refused('composing');
      if (command.type !== 'track-changes' && (selection !== this.selectionVersion || (supplied && this.lease?.lease !== supplied))) return refused('stale-selection');
      return ok(undefined);
    };
    try {
      const result = await engine.executeReview(command, target?.ok ? target.value.token : undefined, retained, validate);
      return result.ok ? ok(this.revision!) : result;
    } finally { if (this.commandOwner === owner) this.commandOwner = null; this.publish(); }
  }
  private async executeTable(command: DocxTableAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease }): Promise<DocxResult<DocxRevision>> {
    if (this.composing) return refused('composing');
    if (this.readOnly) return refused('read-only');
    const engine = this.engine!, owner = {}, supplied = options.selection;
    this.commandOwner = owner;
    let settledRevision: DocxRevision | null = null;
    let settledSelection = 0;
    const validate = (): DocxResult<void> => {
      if (!this.owned()) return refused('destroyed');
      const failure = this.completionFailure();
      if (failure) return refused(failure);
      if (this.commandOwner !== owner || this.engine !== engine || this.operation) return refused('busy');
      if (this.composing) return refused('composing');
      if (this.selectionKind !== 'caret') return refused(settledRevision ? 'stale-selection' : 'unsupported');
      if (options.expectedRevision && !equalRevision(options.expectedRevision, this.revision)) return refused('stale-revision');
      if (supplied && (this.lease?.lease !== supplied || !equalRevision(this.lease.revision, this.revision))) return refused('stale-selection');
      if (settledRevision && !equalRevision(settledRevision, this.revision)) return refused('stale-revision');
      if (settledRevision && settledSelection !== this.selectionVersion) return refused('stale-selection');
      settledRevision = this.revision;
      settledSelection = this.selectionVersion;
      return ok(undefined);
    };
    try {
      const result = await engine.execute(command, supplied ? this.lease!.token : undefined, validate);
      return result.ok ? ok(this.revision!) : result;
    } finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      this.publish();
    }
  }
  private async executeImage(command: DocxImageAction, options: { expectedRevision?: DocxRevision; selection?: DocxSelectionLease }): Promise<DocxResult<DocxRevision>> {
    if (this.composing) return refused('composing');
    if (this.readOnly) return refused('read-only');
    if (!this.image) return refused('no-selection');
    const engine = this.engine!, owner = {}, supplied = options.selection;
    const revision = this.revision, selection = this.selectionVersion;
    const token = supplied ? this.lease!.token : undefined;
    this.commandOwner = owner;
    const validate = (): DocxResult<void> => {
      if (!this.owned()) return refused('destroyed');
      const failure = this.completionFailure();
      if (failure) return refused(failure);
      if (this.commandOwner !== owner || this.engine !== engine || this.operation) return refused('busy');
      if (this.composing) return refused('composing');
      if (!equalRevision(revision, this.revision)) return refused('stale-revision');
      if (selection !== this.selectionVersion || !this.image ||
        (supplied && this.lease?.lease !== supplied)) return refused('stale-selection');
      return ok(undefined);
    };
    try {
      const result = await engine.execute(command, token, validate);
      return result.ok ? ok(this.revision!) : result;
    } finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      this.publish();
    }
  }
  imageDescription(): DocxResult<Readonly<DocxImageDescription>> {
    const gate = this.gate();
    if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    const engine = this.engine!, revision = this.revision, selection = this.selectionVersion;
    try {
      const result = engine.imageDescription?.() ?? refused('unsupported');
      const failure = this.completionFailure() ?? this.gate();
      if (failure) return refused(failure);
      if (engine !== this.engine || !equalRevision(revision, this.revision) || selection !== this.selectionVersion) return refused('stale-selection');
      return result.ok ? ok(Object.freeze({ title: result.value.title, description: result.value.description })) : result;
    } catch { return refused(this.completionFailure() ?? 'unsupported'); }
  }
  private updateImage(value: Readonly<DocxImageContext> | null, ready: boolean) {
    this.imageReady = !!value && ready;
    if (value && this.image && value.widthPoints === this.image.widthPoints && value.heightPoints === this.image.heightPoints) return;
    this.image = value ? Object.freeze({ widthPoints: value.widthPoints, heightPoints: value.heightPoints }) : null;
  }
  private updateTable(value: Readonly<DocxTableContext> | null) {
    if (value && this.table && value.rows === this.table.rows && value.columns === this.table.columns &&
      value.rowIndex === this.table.rowIndex && value.columnIndex === this.table.columnIndex) return;
    this.table = value ? Object.freeze({ ...value }) : null;
  }
  private updateFormatting(value: Readonly<DocxFormatting>) {
    if ((Object.keys(emptyFormatting) as (keyof DocxFormatting)[]).every(key => this.formatting[key] === value[key])) return;
    this.formatting = Object.freeze({ ...value });
  }
  private clearSearch() { this.searchVersion++; this.matches.clear(); }
  private clearTargets() {
    this.outlineTargets.clear(); this.diagnosticTargets.clear(); this.reviewTargets.clear(); this.fragmentTargets.clear();
  }
  private readFailure(engine: DocxEnginePort, revision: DocxRevision): DocxRefusalCode | null {
    const failure = this.completionFailure() ?? this.gate();
    if (failure) return failure;
    if (this.engine !== engine || !equalRevision(revision, this.revision)) return 'stale-revision';
    return null;
  }
  private catalog<T>(read: (engine: DocxEnginePort) => T): DocxResult<T> {
    const gate = this.gate();
    if (gate) return refused(gate);
    const engine = this.engine!, revision = this.revision!;
    try {
      const result = read(engine);
      const failure = this.readFailure(engine, revision);
      return failure ? refused(failure) : ok(result);
    } catch { return refused(this.completionFailure() ?? 'unsupported'); }
  }
  paragraphStyles(): DocxResult<DocxParagraphStyles> { return this.catalog(engine => engine.paragraphStyles()); }
  fontFamilies(): DocxResult<DocxFontFamilies> { return this.catalog(engine => engine.fontFamilies()); }
  find(query: string, options: { matchCase?: boolean; wholeWord?: boolean; limit?: number } = {}): DocxResult<DocxSearchResults> {
    const gate = this.gate();
    if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    const normalized = normalizeDocxSearch(query, options);
    if (!normalized.ok) return normalized;
    this.clearSearch();
    const generation = this.searchVersion, engine = this.engine!, revision = this.revision!;
    try {
      const result = engine.find(normalized.value.query, normalized.value);
      const failure = this.readFailure(engine, revision);
      if (failure) return refused(failure);
      if ('ok' in result) return refused(result.code);
      if (generation !== this.searchVersion) return refused('stale-search');
      const matches = result.matches.map(match => {
        const id = randomId();
        this.matches.set(id, { token: match.token, revision });
        return Object.freeze({ id, text: match.text, before: match.before, after: match.after });
      });
      return ok(Object.freeze({ revision, matches: Object.freeze(matches), truncated: result.truncated }));
    } catch { return refused(this.completionFailure() ?? 'unsupported'); }
  }
  /** Queries hold a synchronous owner so engine callbacks cannot retarget a report. */
  private documentQuery<T>(read: (engine: DocxEnginePort, revision: DocxRevision) => DocxResult<T>): DocxResult<T> {
    const gate = this.gate(); if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    const engine = this.engine!, revision = this.revision!, selection = this.selectionVersion, owner = {}, snapshot = this.cached;
    this.commandOwner = owner;
    let result: DocxResult<T>;
    try { result = read(engine, revision); }
    catch { result = refused(this.completionFailure() ?? 'unsupported'); }
    finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      if (this.status === 'destroyed' || this.status === 'error') this.clearTargets();
      // A pure query does not publish or poll capabilities. Restore only a native
      // event's transient busy snapshot after releasing synchronous ownership.
      if (this.cached !== snapshot) this.publish();
    }
    const failure = this.readFailure(engine, revision); if (failure) return refused(failure);
    if (this.composing) return refused('composing');
    if (selection !== this.selectionVersion || this.cached !== snapshot) return refused('stale-selection');
    return result;
  }
  outline(): DocxResult<DocxOutline> {
    return this.documentQuery((engine, revision) => {
      this.outlineTargets.clear();
      const report = engine.outline?.() ?? refused('unsupported');
      if (!report.ok) return report;
      const items = report.value.items.map(item => {
        const id = randomId();
        this.outlineTargets.set(id, { token: item.token, revision });
        return Object.freeze({ id, blockIndex: item.blockIndex, level: item.level, text: item.text, textTruncated: item.textTruncated });
      });
      return ok(Object.freeze({ revision, items: Object.freeze(items), truncated: report.value.truncated }));
    });
  }
  selectionBlock(options: { expectedRevision?: DocxRevision } = {}): DocxResult<DocxSelectionBlock> {
    return this.documentQuery((engine, revision) => {
      const checked = searchRevisionOptions(options);
      if (!checked.ok) return checked;
      if (checked.value.expectedRevision && !equalRevision(checked.value.expectedRevision, revision)) return refused('stale-revision');
      const location = this.selectionKind === 'none' ? ok(null) : engine.selectionBlock?.() ?? refused('unsupported');
      return location.ok ? ok(Object.freeze({ revision, index: location.value })) : location;
    });
  }
  inspectDocument(): DocxResult<DocxDocumentInspection> {
    return this.documentQuery((engine, revision) => {
      this.diagnosticTargets.clear();
      const report = engine.inspectDocument?.() ?? refused('unsupported');
      if (!report.ok) return report;
      const diagnostics = report.value.diagnostics.map(item => {
        const locationId = item.token ? randomId() : null;
        if (locationId) this.diagnosticTargets.set(locationId, { token: item.token!, revision });
        return Object.freeze({ rule: item.rule, data: Object.freeze({ ...item.data }), locationId });
      });
      const capabilities = report.value.capabilities.map(item => Object.freeze({
        code: item.code, count: item.count, preserved: item.preserved, renderable: item.renderable,
        editable: item.editable, refused: item.refused
      }));
      return ok(Object.freeze({ revision, scope: report.value.scope, diagnostics: Object.freeze(diagnostics),
        capabilities: Object.freeze(capabilities), truncated: report.value.truncated }));
    });
  }
  review(): DocxResult<DocxReviewReport> {
    return this.documentQuery((engine, revision) => {
      this.reviewTargets.clear();
      const report = engine.review?.() ?? refused('unsupported');
      if (!report.ok) return report;
      const ids = new Map(report.value.items.map(item => [item.token, randomId()]));
      const items = report.value.items.map(item => {
        const id = ids.get(item.token)!;
        this.reviewTargets.set(id, { token: item.token, revision });
        const parentId = item.parentToken ? ids.get(item.parentToken) : undefined;
        return Object.freeze({ id, kind: item.kind, text: item.text, author: item.author,
          ...(item.date === undefined ? {} : { date: item.date }),
          ...(item.resolved === undefined ? {} : { resolved: item.resolved }),
          ...(parentId === undefined ? {} : { parentId }),
          readOnly: item.readOnly, orphaned: item.orphaned, navigable: item.navigable });
      });
      return ok(Object.freeze({ revision, items: Object.freeze(items), truncated: report.value.truncated,
        hasUnsupported: report.value.hasUnsupported, trackingSupported: report.value.trackingSupported,
        enabled: report.value.enabled, author: report.value.author }));
    });
  }
  private documentTarget(targets: Map<string, DocumentTarget>, id: string, expectedRevision?: DocxRevision): DocxResult<DocumentTarget> {
    const gate = this.gate(); if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    if (expectedRevision && !equalRevision(expectedRevision, this.revision)) return refused('stale-revision');
    if (typeof id !== 'string') return refused('invalid-option');
    const target = targets.get(id);
    if (!target) return refused('stale-selection');
    return equalRevision(target.revision, this.revision) ? ok(target) : refused('stale-revision');
  }
  private selectDocumentTarget(targets: Map<string, DocumentTarget>, id: string,
    options: { expectedRevision?: DocxRevision }, review = false): DocxResult<void> {
    const gate = this.gate(); if (gate) return refused(gate);
    const checked = searchRevisionOptions(options); if (!checked.ok) return checked;
    const target = this.documentTarget(targets, id, checked.value.expectedRevision); if (!target.ok) return target;
    const engine = this.engine!, revision = this.revision!, owner = {};
    this.commandOwner = owner;
    let result: DocxResult<void>;
    try {
      this.releaseLease();
      if (!this.owned()) return refused('destroyed');
      const failure = this.completionFailure(); if (failure) return refused(failure);
      if (this.engine !== engine || !equalRevision(revision, this.revision)) return refused('stale-revision');
      if (this.composing) return refused('composing');
      result = (review ? engine.selectReviewItem?.(target.value.token) : engine.selectDocumentTarget?.(target.value.token)) ?? refused('unsupported');
      if (!this.owned()) return refused('destroyed');
      const after = this.completionFailure(); if (after) return refused(after);
      if (this.engine !== engine || !equalRevision(revision, this.revision)) return refused('stale-revision');
      if (this.composing) return refused('composing');
    } catch { result = refused(this.completionFailure() ?? 'unsupported'); }
    finally { if (this.commandOwner === owner) this.commandOwner = null; this.publish(); }
    const failure = this.readFailure(engine, revision); if (failure) return refused(failure);
    return this.composing ? refused('composing') : result;
  }
  selectOutlineItem(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    return this.selectDocumentTarget(this.outlineTargets, id, options);
  }
  readFragment(request: DocxFragmentRequest = {}): DocxResult<DocxFragment> {
    const normalized = normalizeFragmentRequest(request);
    if (!normalized.ok) return normalized;
    const { start, outlineItemId, maxBlocks, maxText, expectedRevision } = normalized.value;
    const gate = this.gate(); if (gate) return refused(gate);
    if (expectedRevision && !equalRevision(expectedRevision, this.revision)) return refused('stale-revision');
    let token: object | undefined;
    if (outlineItemId !== undefined) {
      const target = this.documentTarget(this.outlineTargets, outlineItemId);
      if (!target.ok) return target;
      token = target.value.token;
    }
    return this.documentQuery((engine, revision) => {
      const report = engine.fragment?.({ ...(token ? { token } : { start }), maxBlocks, maxText }) ?? refused('unsupported');
      if (!report.ok) return report;
      for (const [id, target] of this.fragmentTargets) if (!equalRevision(target.revision, revision)) this.fragmentTargets.delete(id);
      if (this.fragmentTargets.size + report.value.blocks.length > DOCX_FRAGMENT_LIMITS.ids) this.fragmentTargets.clear();
      const blocks = report.value.blocks.map(block => {
        const id = block.token ? randomId() : null;
        if (id) this.fragmentTargets.set(id, { token: block.token!, revision });
        return Object.freeze({ id, index: block.index, kind: block.kind, styleId: block.styleId, headingLevel: block.headingLevel,
          text: block.text, textTruncated: block.textTruncated });
      });
      return ok(Object.freeze({ revision, start: report.value.start, blockCount: report.value.blockCount, next: report.value.next,
        truncated: report.value.truncated, blocks: Object.freeze(blocks) }));
    });
  }
  selectFragmentBlock(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    return this.selectDocumentTarget(this.fragmentTargets, id, options);
  }
  async applyEdits(steps: readonly DocxBatchStep[], options: DocxBatchOptions): Promise<DocxBatchResult> {
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image') return batchRefusal('busy');
    const normalized = normalizeDocxBatch(steps, options);
    if (!normalized.ok) return normalized;
    const gate = this.gate(); if (gate) return batchRefusal(gate);
    if (this.composing) return batchRefusal('composing');
    if (this.readOnly) return batchRefusal('read-only');
    const { expectedRevision } = normalized.value;
    if (!equalRevision(expectedRevision, this.revision)) return batchRefusal('stale-revision');
    const plan: { edit: DocxBatchStep['edit']; target?: object }[] = [];
    for (const [index, step] of normalized.value.steps.entries()) {
      if (step.target === undefined) { plan.push({ edit: step.edit }); continue; }
      const target = this.documentTarget(this.fragmentTargets, step.target, expectedRevision);
      if (!target.ok) return batchRefusal(target.code, index);
      plan.push({ edit: step.edit, target: target.value.token });
    }
    const engine = this.engine!;
    if (!engine.executeBatch) return batchRefusal('unsupported');
    // The batch moves the caret; a retained host selection no longer describes it.
    this.releaseLease();
    const before = this.completionFailure() ?? this.gate() ?? (this.composing ? 'composing' : null) ??
      (!equalRevision(expectedRevision, this.revision) || this.engine !== engine ? 'stale-revision' : null);
    if (before) return batchRefusal(before);
    const owner = {}, revision = this.revision!, batch = { armed: false, changes: 0 };
    this.commandOwner = owner;
    this.batch = batch;
    const validate = (): DocxResult<void> => {
      if (!this.owned()) return refused('destroyed');
      const failure = this.completionFailure(); if (failure) return refused(failure);
      if (this.commandOwner !== owner || this.batch !== batch || this.engine !== engine || this.operation) return refused('busy');
      if (!equalRevision(revision, this.revision)) return refused('stale-revision');
      return this.composing ? refused('composing') : ok(undefined);
    };
    let result: DocxEngineBatchResult;
    const arm = (): DocxResult<void> => {
      const valid = validate();
      if (valid.ok) batch.armed = true;
      return valid;
    };
    try { result = await engine.executeBatch(plan, { validate, arm }); }
    catch { result = { ok: false, code: 'engine-failed', step: null, rolledBack: false }; }
    finally {
      if (this.batch === batch) this.batch = null;
      if (this.commandOwner === owner) this.commandOwner = null;
    }
    if (!this.owned()) return batchRefusal('destroyed');
    // Changes without a commit or a verified revert leave the document state unknown.
    if (!this.completionFailure() && ((!result.ok && result.code === 'engine-failed') || (!result.ok && !result.rolledBack && batch.changes > 0))) this.failEngine();
    const failure = this.completionFailure();
    if (failure) { this.publish(); return batchRefusal(failure, result.ok ? null : result.step); }
    const committed = result.ok && batch.changes > 0;
    if (committed) {
      this.revision = Object.freeze({ documentId: revision.documentId, value: revision.value + 1 });
      this.dirty = true;
      this.receipt = null;
    }
    if (batch.changes > 0) {
      // Writes and reverts both invalidate engine addresses; a revert keeps the revision because content is unchanged.
      this.clearSearch(); this.clearTargets(); this.selectionVersion++;
    }
    try {
      const state = engine.inspect();
      this.selectionKind = state.selection; this.composing = state.composing;
      this.updateFormatting(state.formatting);
      this.updateTable(state.table ?? null);
      this.updateImage(state.image ?? null, state.imageReady ?? false);
    } catch { this.failEngine(); }
    this.publish();
    const settled = this.completionFailure();
    if (settled) return batchRefusal(settled, result.ok ? null : result.step);
    return result.ok ? Object.freeze({ ok: true, value: this.revision! }) : batchRefusal(result.code, result.step);
  }
  previewEdits(steps: readonly DocxBatchStep[], options: DocxBatchOptions): DocxEditPreviewResult {
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image') return batchRefusal('busy');
    const normalized = normalizeDocxBatch(steps, options);
    if (!normalized.ok) return normalized;
    const gate = this.gate(); if (gate) return batchRefusal(gate);
    if (this.composing) return batchRefusal('composing');
    if (this.readOnly) return batchRefusal('read-only');
    const { expectedRevision } = normalized.value;
    if (!equalRevision(expectedRevision, this.revision)) return batchRefusal('stale-revision');
    const plan: PreviewPlanStep[] = [];
    for (const [index, step] of normalized.value.steps.entries()) {
      if (step.target === undefined) { plan.push({ edit: step.edit }); continue; }
      const target = this.documentTarget(this.fragmentTargets, step.target, expectedRevision);
      if (!target.ok) return batchRefusal(target.code, index);
      plan.push({ edit: step.edit, target: target.value.token, targetId: step.target });
    }
    const engine = this.engine!, revision = this.revision!, selection = this.selectionVersion, owner = {}, snapshot = this.cached;
    this.commandOwner = owner;
    let result: DocxEditPreviewResult;
    try {
      if (engine.previewBatch) {
        result = engine.previewBatch(revision, plan);
      } else {
        let cachedStyles: DocxParagraphStyles | null | undefined;
        const styles = () => {
          if (cachedStyles === undefined) {
            try { cachedStyles = engine.paragraphStyles(); }
            catch { cachedStyles = null; }
          }
          return cachedStyles;
        };
        result = buildEditPreview(revision, plan, {
          selectionState: () => {
            const blockResult = this.selectionKind === 'none' ? null : engine.selectionBlock?.() ?? null;
            const blockIndex = blockResult?.ok ? blockResult.value : null;
            const fragment = blockIndex !== null ? engine.fragment?.({ start: blockIndex, maxBlocks: 1, maxText: 256 }) : null;
            const excerpt = fragment?.ok ? fragment.value.blocks[0]?.text ?? '' : '';
            const toggleState = (command: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'superscript' | 'subscript') => {
              const availability = snapshot.commands[command];
              return availability.active === undefined ? null : availability.active;
            };
            return {
              blockIndex,
              excerpt,
              paragraphStyleId: this.formatting.paragraphStyleId,
              alignment: this.formatting.alignment,
              lineSpacing: null,
              fontFamily: this.formatting.fontFamily,
              fontSizePoints: this.formatting.fontSizePoints,
              textColor: this.formatting.color,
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
          paragraphState: token => {
            const report = engine.fragment?.({ token, maxBlocks: 1, maxText: 256 });
            if (!report) return ok({ blockIndex: null, excerpt: '', paragraphStyleId: null, alignment: null, lineSpacing: null });
            if (!report.ok) return report;
            const block = report.value.blocks[0];
            if (!block) return refused('stale-selection');
            return ok({
              blockIndex: block.index,
              excerpt: block.text,
              paragraphStyleId: block.styleId,
              alignment: null,
              lineSpacing: null,
            });
          },
          hasParagraphStyle: styleId => {
            const catalog = styles();
            if (!catalog || (!catalog.items.length && !catalog.truncated)) return true;
            return catalog.items.some(item => item.id === styleId);
          },
          canApplySelection: edit => {
            if (this.selectionKind === 'none') return disabled('no-selection');
            return engine.can(edit);
          },
          previewMoveBlocks: () => refused('unsupported'),
        });
      }
    } catch {
      result = batchRefusal(this.completionFailure() ?? 'unsupported');
    } finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      if (this.status === 'destroyed' || this.status === 'error') this.clearTargets();
      if (this.cached !== snapshot) this.publish();
    }
    const failure = this.readFailure(engine, revision);
    if (failure) return batchRefusal(failure);
    if (this.composing) return batchRefusal('composing');
    if (selection !== this.selectionVersion || this.cached !== snapshot) return batchRefusal('stale-selection');
    return result;
  }
  selectDiagnostic(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    return this.selectDocumentTarget(this.diagnosticTargets, id, options);
  }
  selectReviewItem(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    return this.selectDocumentTarget(this.reviewTargets, id, options, true);
  }
  private searched(id: string, expectedRevision?: DocxRevision): DocxResult<{ token: object; revision: DocxRevision }> {
    const gate = this.gate();
    if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    if (expectedRevision && !equalRevision(expectedRevision, this.revision)) return refused('stale-revision');
    if (typeof id !== 'string') return refused('invalid-option');
    const match = this.matches.get(id);
    return match && equalRevision(match.revision, this.revision) ? ok(match) : refused('stale-search');
  }
  selectImage(direction: DocxImageDirection): DocxResult<void> {
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image') return refused('busy');
    if (direction !== 'next' && direction !== 'previous') return refused('invalid-option');
    const gate = this.gate();
    if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    const engine = this.engine!, revision = this.revision!, owner = {};
    if (!engine.selectImage) return refused('unsupported');
    this.commandOwner = owner;
    try {
      const result = engine.selectImage(direction);
      const failure = this.completionFailure();
      if (failure) return refused(failure);
      if (!this.owned()) return refused('destroyed');
      if (this.engine !== engine || !equalRevision(revision, this.revision)) return refused('stale-revision');
      if (this.composing) return refused('composing');
      return result;
    } catch { return refused(this.completionFailure() ?? 'unsupported'); }
    finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      this.publish();
    }
  }
  selectMatch(id: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<void> {
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image') return refused('busy');
    const normalized = searchRevisionOptions(options);
    if (!normalized.ok) return normalized;
    const match = this.searched(id, normalized.value.expectedRevision);
    if (!match.ok) return match;
    const engine = this.engine!;
    this.releaseLease();
    const before = this.readFailure(engine, match.value.revision);
    if (before) return refused(before);
    const retained = this.searched(id, normalized.value.expectedRevision);
    if (!retained.ok) return retained;
    const owner = {};
    this.commandOwner = owner;
    let result: DocxResult<void>;
    try {
      result = engine.selectMatch(match.value.token);
      if (!this.owned()) result = refused('destroyed');
      else {
        const after = this.completionFailure();
        if (after) result = refused(after);
        else if (this.engine !== engine || !equalRevision(match.value.revision, this.revision)) result = refused('stale-revision');
        else if (this.composing) result = refused('composing');
      }
    } catch { result = refused(this.completionFailure() ?? 'unsupported'); }
    finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      this.publish();
    }
    const failure = this.readFailure(engine, match.value.revision);
    if (failure) return refused(failure);
    return this.composing ? refused('composing') : result;
  }
  replaceMatch(id: string, text: string, options: { expectedRevision?: DocxRevision } = {}): DocxResult<DocxRevision> {
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image') return refused('busy');
    const checkedOptions = searchRevisionOptions(options);
    if (!checkedOptions.ok) return checkedOptions;
    const match = this.searched(id, checkedOptions.value.expectedRevision);
    if (!match.ok) return match;
    if (this.readOnly) return refused('read-only');
    const normalized = normalizeDocxReplacement(text);
    if (!normalized.ok) return normalized;
    const engine = this.engine!;
    this.releaseLease();
    const before = this.readFailure(engine, match.value.revision);
    if (before) return refused(before);
    const retained = this.searched(id, checkedOptions.value.expectedRevision);
    if (!retained.ok) return retained;
    const owner = {};
    this.commandOwner = owner;
    let result: DocxResult<void>;
    let committed: DocxRevision | null = null;
    try {
      result = engine.replaceMatch(match.value.token, normalized.value);
      this.owned();
      const after = this.completionFailure();
      if (after) result = refused(after);
      else if (result.ok) committed = this.revision;
    } catch { result = refused(this.completionFailure() ?? 'unsupported'); }
    finally {
      if (this.commandOwner === owner) this.commandOwner = null;
      this.publish();
    }
    this.owned();
    const failure = this.completionFailure();
    return failure ? refused(failure) : committed ? ok(committed) : result.ok ? ok(this.revision!) : result;
  }
  focus(): DocxResult<void> {
    const gate = this.gate();
    if (gate) return refused(gate);
    try {
      this.engine!.focus(); this.owned();
      const failure = this.completionFailure();
      return failure ? refused(failure) : ok(undefined);
    } catch { return refused(this.completionFailure() ?? 'unsupported'); }
  }
  save(options: DocxSerializationOptions = {}): Promise<DocxResult<DocxSaveReceipt>> {
    return this.serialize(options, 'save');
  }
  async exportBytes(options: DocxSerializationOptions = {}): Promise<DocxResult<Uint8Array>> {
    const result = await this.serialize(options, 'export');
    return result.ok ? ok(result.value.bytes) : result;
  }
  private async serialize(options: DocxSerializationOptions, purpose: 'save' | 'export'): Promise<DocxResult<DocxSaveReceipt>> {
    const gate = this.gate();
    if (gate) return refused(gate);
    if (this.composing) return refused('composing');
    const checked = operationOptions(options, true);
    if (!checked.ok) return checked;
    const { signal, expectedRevision } = checked.value;
    if (signal?.aborted()) return refused('aborted');
    const regate = this.gate();
    if (regate) return refused(regate);
    if (expectedRevision && !equalRevision(expectedRevision, this.revision)) return refused('stale-revision');
    if (purpose === 'save') this.receipt = null;
    const revision = this.revision!;
    const operation = this.begin(signal);
    this.publish();
    if (!this.owned() || this.operation !== operation) return refused(this.completionFailure() ?? 'destroyed');
    if (operation.controller.signal.aborted) {
      this.end(operation); this.publish();
      return refused(this.completionFailure() ?? 'aborted');
    }
    // Caller cancellation keeps busy until the port has released its barrier.
    // Destruction is terminal and can settle promptly without enabling more work.
    let result: DocxResult<Uint8Array>;
    try {
      // A save that destruction already outran may still reject; that late rejection is settled here.
      result = await Promise.race([this.engine!.save(operation.controller.signal).then(ok, () => refused<Uint8Array>('save-failed')), operation.termination]);
    } catch { result = refused('save-failed'); }
    if (!this.owned() || this.operation !== operation) return refused(this.completionFailure() ?? 'destroyed');
    if (operation.controller.signal.aborted) result = refused('aborted');
    else if (!equalRevision(revision, this.revision)) result = refused('stale-revision');
    else if (result.ok && (!isUint8Array(result.value) || result.value.byteLength > maxExportBytes)) result = refused('resource-limit');
    this.end(operation);
    if (!result.ok) { this.publish(); const failure = this.completionFailure(); return failure ? refused(failure) : result; }
    const receipt = Object.freeze({ revision, bytes: new Uint8Array(result.value) });
    if (purpose === 'save') this.receipt = receipt;
    this.publish();
    const failure = this.completionFailure();
    return failure ? refused(failure) : ok(receipt);
  }
  acknowledgeSaved(receipt: DocxSaveReceipt): DocxResult<void> {
    if (!this.owned()) return refused('destroyed');
    if (this.operation?.kind === 'inserting-image' || this.operation?.kind === 'replacing-image' || this.batch) return refused('busy');
    if (!receipt || this.receipt !== receipt || !equalRevision(receipt.revision, this.revision)) return refused('stale-save');
    this.dirty = false;
    this.publish();
    const failure = this.completionFailure();
    return failure ? refused(failure) : ok(undefined);
  }
  destroy() {
    if (this.status === 'destroyed') return;
    this.status = 'destroyed';
    const operation = this.operation;
    this.operation = null;
    operation?.interrupt('destroyed');
    operation?.controller.abort();
    safely(() => operation?.cleanup());
    this.cleanupEngine(); this.port = null;
    this.composing = false; this.selectionKind = 'none'; this.error = null;
    this.publish();
    this.listeners.clear();
  }
}
