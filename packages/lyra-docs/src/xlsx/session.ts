import { ownDataRecord } from '../shared/own-data-record.js';
import { isAbortSignal, isSignalAborted, isUint8Array, uint8ArrayByteLength } from '../shared/realm-brands.js';
import { refused, XLSX_LIMITS, type SessionLimits } from './limits.js';
import { readXlsxPackage } from './package-reader.js';
import { readWorkbook } from './workbook-reader.js';
import { WorkbookState, type HistoryStep } from './workbook-state.js';
import { XlsxRefusal, type Cancellation } from './xml-scan.js';
import type {
  XlsxAvailability, XlsxCellAddress, XlsxCellEdit, XlsxCellValue, XlsxCells, XlsxCommand, XlsxEditResult, XlsxOpenOptions, XlsxRange, XlsxRefusalCode,
  XlsxResult, XlsxRevision, XlsxSaveReceipt, XlsxSerializationOptions, XlsxSession, XlsxSheet, XlsxSnapshot, XlsxStatus,
} from './types.js';

const ok = <T>(value: T): XlsxResult<T> => Object.freeze({ ok: true, value });
const refusedEdit = (code: XlsxRefusalCode, index: number | null = null): XlsxEditResult => Object.freeze({ ok: false, code, index });
const enabled: XlsxAvailability = Object.freeze({ enabled: true });
const disabled = (reason: XlsxRefusalCode): XlsxAvailability => Object.freeze({ enabled: false, reason });
/** The code to return for whatever ended an operation; no message of a parser or platform is kept. */
export const codeOf = (error: unknown, fallback: XlsxRefusalCode): XlsxRefusalCode => error instanceof XlsxRefusal ? error.code : fallback;
// Page-unique and unguessable without `crypto.randomUUID()`, which only secure contexts expose.
const randomId = () => Array.from(globalThis.crypto.getRandomValues(new Uint32Array(4)), part => part.toString(36)).join('-');

/** Copies a brand-checked `Uint8Array`, returning null if its backing buffer was detached. */
export function copyUint8Array(bytes: Uint8Array): Uint8Array | null {
  try { return new Uint8Array(bytes); }
  catch { return null; }
}
/** Snapshots indexed own data properties of an edits array without running getters or `Symbol.iterator`. */
function snapshotEdits(edits: unknown): Readonly<{ ok: true; value: readonly XlsxCellEdit[] }> | Readonly<{ ok: false; code: 'invalid-option' | 'resource-limit'; index: number | null }> {
  try {
    if (!Array.isArray(edits)) return { ok: false, code: 'invalid-option', index: null };
    const lengthDescriptor = Object.getOwnPropertyDescriptor(edits, 'length');
    if (!lengthDescriptor || !Object.hasOwn(lengthDescriptor, 'value') || typeof lengthDescriptor.value !== 'number') {
      return { ok: false, code: 'invalid-option', index: null };
    }
    const length = lengthDescriptor.value;
    if (!Number.isSafeInteger(length) || length < 0) return { ok: false, code: 'invalid-option', index: null };
    if (length > XLSX_LIMITS.edits) return { ok: false, code: 'resource-limit', index: null };
    const copy: XlsxCellEdit[] = [];
    for (let index = 0; index < length; index++) {
      const descriptor = Object.getOwnPropertyDescriptor(edits, index);
      if (!descriptor || !Object.hasOwn(descriptor, 'value')) return { ok: false, code: 'invalid-option', index };
      copy.push(descriptor.value as XlsxCellEdit);
    }
    return { ok: true, value: copy };
  } catch {
    return { ok: false, code: 'invalid-option', index: null };
  }
}
/** The canonical form of a locale tag, or null. */
export function normalizeLocale(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try { return Intl.getCanonicalLocales(value)[0] ?? null; }
  catch { return null; }
}
function normalizeRevision(value: unknown): XlsxRevision | null {
  const revision = ownDataRecord(value);
  if (!revision || Object.keys(revision).length !== 2) return null;
  const { documentId, value: number } = revision as { documentId?: unknown; value?: unknown };
  return typeof documentId === 'string' && Number.isSafeInteger(number) ? { documentId, value: number as number } : null;
}
/** Copies options once, so a caller's later changes and getters cannot reach a running operation. */
function operationOptions(value: unknown, allowed: readonly string[]): { signal: AbortSignal | undefined; expectedRevision: XlsxRevision | undefined } | null {
  const options = ownDataRecord(value);
  if (!options || Object.keys(options).some(key => !allowed.includes(key))) return null;
  const { signal, expectedRevision } = options as { signal?: unknown; expectedRevision?: unknown };
  if (signal !== undefined && !isAbortSignal(signal)) return null;
  const revision = expectedRevision === undefined ? undefined : normalizeRevision(expectedRevision);
  return revision === null ? null : { signal, expectedRevision: revision };
}

export class InternalXlsxSession implements XlsxSession {
  private status: XlsxStatus = 'idle';
  private revision: XlsxRevision | null = null;
  private dirty = false;
  private saving = false;
  private error: XlsxRefusalCode | null = null;
  private state: WorkbookState | null = null;
  private receipt: XlsxSaveReceipt | null = null;
  private readonly undoSteps: HistoryStep[] = [];
  private readonly redoSteps: HistoryStep[] = [];
  private readonly listeners = new Set<() => void>();
  private cached: Readonly<XlsxSnapshot>;

  constructor(private readOnly: boolean, private locale: string, private readonly limits: SessionLimits) { this.cached = this.build(); }

  snapshot(): Readonly<XlsxSnapshot> { return this.cached; }
  subscribe(listener: () => void): () => void {
    if (this.status === 'destroyed') return () => {};
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private build(): Readonly<XlsxSnapshot> {
    const { state } = this, source = state?.model.source;
    return Object.freeze({ status: this.status, activity: this.saving ? 'saving' : null, revision: this.revision, dirty: this.dirty, readOnly: this.readOnly,
      readOnlyReason: state?.model.readOnlyReason ?? null, locale: this.locale, kind: source?.kind ?? null, hasMacros: source?.hasMacros ?? false,
      hiddenSheets: state?.hiddenSheets ?? 0,
      commands: Object.freeze({ undo: this.command('undo'), redo: this.command('redo'), save: this.command('save') }),
      error: this.error ? Object.freeze({ code: this.error }) : null });
  }
  private publish(): void {
    const published = this.cached = this.build();
    for (const listener of [...this.listeners]) {
      if (!this.listeners.has(listener)) continue;
      try { listener(); } catch { /* One subscriber's failure must not stop the others or the operation. */ }
      // A change made by a subscriber has already told everyone.
      if (this.cached !== published) break;
    }
  }
  private gate(): XlsxRefusalCode | null {
    return this.status === 'destroyed' ? 'destroyed' : this.state ? null : 'not-ready';
  }
  private saveGate(): XlsxRefusalCode | null { return this.gate() ?? (this.saving ? 'busy' : null); }
  /** Edits stay possible while a save runs, because the save works on a copy of the changes. */
  private editGate(): XlsxRefusalCode | null { return this.gate() ?? (this.readOnly ? 'read-only' : this.state!.model.readOnlyReason); }
  private command(command: XlsxCommand): XlsxAvailability {
    const reason = command === 'save' ? this.saveGate() : this.editGate() ??
      (command === 'undo' ? this.undoSteps.length ? null : 'nothing-to-undo' : this.redoSteps.length ? null : 'nothing-to-redo');
    return reason ? disabled(reason) : enabled;
  }

  async open(bytes: Uint8Array, options: XlsxOpenOptions = {}): Promise<XlsxResult<XlsxRevision>> {
    if (this.status === 'destroyed') return refused('destroyed');
    const checked = operationOptions(options, ['signal']);
    if (!checked || !isUint8Array(bytes)) return refused('invalid-option');
    if (this.status !== 'idle') return refused(this.status === 'opening' ? 'busy' : 'already-open');
    const { signal } = checked;
    if (isSignalAborted(signal)) return refused('aborted');
    // The intrinsic length is what a copy allocates; an own property cannot make it look smaller.
    if (uint8ArrayByteLength(bytes) > this.limits.bytes) return refused('resource-limit');
    const own = copyUint8Array(bytes), destroyed = () => this.snapshot().status === 'destroyed';
    if (!own) return refused('invalid-option');
    const cancellation: Cancellation = { aborted: () => destroyed() || isSignalAborted(signal) };
    this.status = 'opening';
    this.publish();
    if (destroyed()) return refused('destroyed');
    let state: WorkbookState;
    try {
      const source = await readXlsxPackage(own, this.limits.bytes, cancellation);
      state = new WorkbookState(await readWorkbook(source, this.limits, cancellation), this.limits, this.locale);
      if (cancellation.aborted()) throw new XlsxRefusal('aborted');
    } catch (error) {
      if (destroyed()) return refused('destroyed');
      this.status = 'error';
      this.error = codeOf(error, 'open-failed');
      const { error: code } = this;
      this.publish();
      return refused(code);
    }
    // The locale may have changed while the workbook was read.
    state.setLocale(this.locale);
    const revision = Object.freeze({ documentId: randomId(), value: 0 });
    this.state = state; this.revision = revision; this.status = 'ready';
    this.publish();
    return destroyed() ? refused('destroyed') : ok(revision);
  }

  sheets(): XlsxResult<readonly XlsxSheet[]> {
    return this.reading(state => ok(state.sheets()));
  }
  readCells(range: XlsxRange): XlsxResult<XlsxCells> {
    return this.reading(state => {
      const own = ownDataRecord(range) as unknown as XlsxRange | null, cells = own && state.readCells(own, this.readOnly);
      if (!cells) return refused('invalid-option');
      const { sheet, startRow, startColumn, endRow, endColumn } = own;
      return ok(Object.freeze({ revision: this.revision!, range: Object.freeze({ sheet, startRow, startColumn, endRow, endColumn }), cells: Object.freeze(cells) }));
    });
  }
  interpretInput(cell: XlsxCellAddress, text: string): XlsxResult<XlsxCellValue> {
    return this.reading(state => {
      const place = state.locate(cell);
      return place && typeof text === 'string' ? state.interpret(place.sheet, place.row, place.column, text) : refused('invalid-option');
    });
  }
  private reading<T>(read: (state: WorkbookState) => XlsxResult<T>): XlsxResult<T> {
    if (this.status === 'destroyed') return refused('destroyed');
    if (!this.state) return refused('not-ready');
    return Object.freeze(read(this.state));
  }
  can(action: XlsxCommand | XlsxCellAddress): XlsxAvailability {
    if (action === 'undo' || action === 'redo' || action === 'save') return this.command(action);
    const gate = this.editGate();
    if (gate) return disabled(gate);
    const place = this.state!.locate(action);
    const reason = place ? this.state!.refusal(place.sheet, place.row, place.column) : 'invalid-option';
    return reason ? disabled(reason) : enabled;
  }

  setCells(edits: readonly XlsxCellEdit[], options: { readonly expectedRevision?: XlsxRevision } = {}): XlsxEditResult {
    const initialGate = this.editGate();
    if (initialGate) return refusedEdit(initialGate);
    const checked = operationOptions(options, ['expectedRevision']);
    if (!checked) return refusedEdit('invalid-option');
    const snapshot = snapshotEdits(edits);
    if (!snapshot.ok) return refusedEdit(snapshot.code, snapshot.index);
    const gate = this.editGate();
    if (gate) return refusedEdit(gate);
    if (checked.expectedRevision && !this.isCurrent(checked.expectedRevision)) return refusedEdit('stale-revision');
    const prepared = this.state!.prepare(snapshot.value);
    if (!prepared.ok) return refusedEdit(prepared.code, prepared.index);
    if (!prepared.step.length) return Object.freeze({ ok: true, value: Object.freeze({ revision: this.revision!, cells: Object.freeze([]) }) });
    this.redoSteps.length = 0;
    return this.commit(prepared.step, 'forward');
  }
  undo(): XlsxEditResult { return this.travel('undo'); }
  redo(): XlsxEditResult { return this.travel('redo'); }
  private travel(command: 'undo' | 'redo'): XlsxEditResult {
    const { reason } = this.command(command);
    if (reason) return refusedEdit(reason);
    return command === 'undo' ? this.commit(this.undoSteps.pop()!, 'back') : this.commit(this.redoSteps.pop()!, 'forward');
  }
  private commit(step: HistoryStep, direction: 'forward' | 'back'): XlsxEditResult {
    const cells = this.state!.apply(step, direction);
    if (direction === 'back') this.redoSteps.push(step);
    else if (this.undoSteps.push(step) > XLSX_LIMITS.history) this.undoSteps.shift();
    const revision = this.revision = Object.freeze({ documentId: this.revision!.documentId, value: this.revision!.value + 1 });
    this.dirty = true;
    // A receipt for an older revision can never be acknowledged; release its bytes now.
    this.receipt = null;
    this.publish();
    return Object.freeze({ ok: true, value: Object.freeze({ revision, cells }) });
  }
  private isCurrent(revision: XlsxRevision): boolean {
    return revision.documentId === this.revision?.documentId && revision.value === this.revision.value;
  }

  setReadOnly(readOnly: boolean): XlsxResult<void> {
    if (this.status === 'destroyed') return refused('destroyed');
    if (typeof readOnly !== 'boolean') return refused('invalid-option');
    if (readOnly !== this.readOnly) { this.readOnly = readOnly; this.publish(); }
    return ok(undefined);
  }
  setLocale(locale: string): XlsxResult<void> {
    if (this.status === 'destroyed') return refused('destroyed');
    const own = normalizeLocale(locale);
    if (own === null) return refused('invalid-option');
    if (own !== this.locale) { this.locale = own; this.state?.setLocale(own); this.publish(); }
    return ok(undefined);
  }

  async save(options: XlsxSerializationOptions = {}): Promise<XlsxResult<XlsxSaveReceipt>> {
    return this.serialize(options, true);
  }
  async exportBytes(options: XlsxSerializationOptions = {}): Promise<XlsxResult<Uint8Array>> {
    const result = await this.serialize(options, false);
    return result.ok ? ok(result.value.bytes) : result;
  }
  private async serialize(options: XlsxSerializationOptions, keepReceipt: boolean): Promise<XlsxResult<XlsxSaveReceipt>> {
    const gate = this.saveGate();
    if (gate) return refused(gate);
    const checked = operationOptions(options, ['signal', 'expectedRevision']);
    if (!checked) return refused('invalid-option');
    const { signal, expectedRevision } = checked, state = this.state!, revision = this.revision!;
    if (isSignalAborted(signal)) return refused('aborted');
    if (expectedRevision && !this.isCurrent(expectedRevision)) return refused('stale-revision');
    const destroyed = () => this.snapshot().status === 'destroyed', changes = state.pending();
    this.saving = true;
    this.publish();
    if (destroyed()) return refused('destroyed');
    let result: XlsxResult<XlsxSaveReceipt>;
    try {
      const { saveWorkbook } = await import('./workbook-patch.js');
      if (destroyed() || isSignalAborted(signal)) throw new XlsxRefusal(destroyed() ? 'destroyed' : 'aborted');
      const bytes = await saveWorkbook(state.model, changes, { aborted: () => destroyed() || isSignalAborted(signal) });
      result = ok(Object.freeze({ revision, bytes }));
    } catch (error) { result = refused(codeOf(error, 'save-failed')); }
    if (destroyed()) return refused('destroyed');
    this.saving = false;
    // A receipt for a revision that was edited meanwhile can never be acknowledged.
    if (keepReceipt && result.ok && this.isCurrent(revision)) this.receipt = result.value;
    this.publish();
    return destroyed() ? refused('destroyed') : result;
  }
  acknowledgeSaved(receipt: XlsxSaveReceipt): XlsxResult<void> {
    if (this.status === 'destroyed') return refused('destroyed');
    if (!receipt || this.receipt !== receipt || !this.isCurrent(receipt.revision)) return refused('stale-save');
    if (this.dirty) { this.dirty = false; this.publish(); }
    return ok(undefined);
  }
  destroy(): void {
    if (this.status === 'destroyed') return;
    this.status = 'destroyed';
    this.state = null; this.receipt = null; this.error = null; this.saving = false; this.dirty = false;
    this.undoSteps.length = this.redoSteps.length = 0;
    this.publish();
    this.listeners.clear();
  }
}
