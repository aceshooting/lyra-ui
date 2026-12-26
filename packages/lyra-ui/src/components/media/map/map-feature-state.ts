import { isPlainDataRecord } from '../../../internal/data-descriptors.js';
import type {
  LyraMapFeatureIdentifier,
  LyraMapFeatureState,
  LyraMapFeatureStateValue,
} from '../../../internal/maplibre-loader.js';

export type { LyraMapFeatureIdentifier, LyraMapFeatureState, LyraMapFeatureStateValue };
export interface MapFeatureStateStoreOptions { readonly maxEntries?: number; }
const DEFAULT_MAX_ENTRIES = 24_576;
export interface MapFeatureStateRetirement { readonly target: LyraMapFeatureIdentifier; readonly keys: readonly string[]; }
export interface MapFeatureStatePeer {
  getSource(id: string): unknown;
  setFeatureState(target: LyraMapFeatureIdentifier, state: LyraMapFeatureState): unknown;
  removeFeatureState(target: LyraMapFeatureIdentifier, key: string): unknown;
}
export type MapFeatureStateIssue = 'invalid-input' | 'unknown-source' | 'limit' | 'reentrant' | 'cancelled' | 'disposed' | 'missing-source' | 'peer-error';
export interface MapFeatureStateResult { readonly accepted: boolean; readonly code?: MapFeatureStateIssue; }
export interface MapFeatureStateReplayResult extends MapFeatureStateResult {
  readonly applied: number;
  readonly diagnostics: readonly { readonly code: MapFeatureStateIssue; readonly target?: LyraMapFeatureIdentifier }[];
}
const badKey = (key: string) => key === '__proto__' || key === 'constructor' || key === 'prototype';
const name = (value: unknown): value is string => typeof value === 'string' && value.trim().length > 0 && value.length <= 1024;
function own(input: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(input, key);
  if (!descriptor || !Object.hasOwn(descriptor, 'value')) throw new TypeError('Expected own data');
  return descriptor.value;
}
function record(input: unknown, maximum: number): readonly string[] {
  if (!isPlainDataRecord(input)) throw new TypeError('Expected plain data');
  const keys = Reflect.ownKeys(input);
  if (keys.length > maximum || keys.some((key) => typeof key !== 'string' || badKey(key))) throw new TypeError('Invalid data keys');
  return keys as string[];
}
function targetOf(input: unknown): LyraMapFeatureIdentifier {
  const keys = record(input, 3); if (keys.some((key) => !['source', 'sourceLayer', 'id'].includes(key))) throw new TypeError('Invalid feature identity');
  const source = own(input as object, 'source'), id = own(input as object, 'id');
  const sourceLayer = keys.includes('sourceLayer') ? own(input as object, 'sourceLayer') : undefined;
  if (!name(source) || !(typeof id === 'string' && id.length <= 1024 || typeof id === 'number' && Number.isFinite(id)) || (keys.includes('sourceLayer') && !name(sourceLayer))) throw new TypeError('Invalid feature identity');
  return Object.freeze(sourceLayer === undefined ? { source, id } : { source, sourceLayer: sourceLayer as string, id });
}
const keyOf = (target: LyraMapFeatureIdentifier) => JSON.stringify([target.source, target.sourceLayer ?? null, target.id]);
function stateOf(input: unknown): { state: LyraMapFeatureState; nodes: number; text: number } {
  let nodes = 0; const active = new WeakSet<object>();
  const visit = (value: unknown, depth: number): LyraMapFeatureStateValue => {
    if (++nodes > 1024 || depth > 8) throw new RangeError('State limit');
    if (value === null || typeof value === 'boolean') return value;
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.length <= 4096) return value;
    if (typeof value !== 'object' || value === null || active.has(value)) throw new TypeError('Invalid state value');
    active.add(value);
    let result: LyraMapFeatureStateValue;
    if (Array.isArray(value)) {
      const length = own(value, 'length'); if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > 256) throw new RangeError('State array limit');
      if (Reflect.ownKeys(value).length !== length + 1) throw new TypeError('Invalid state array');
      const rows: LyraMapFeatureStateValue[] = []; for (let index = 0; index < length; index++) rows.push(visit(own(value, String(index)), depth + 1));
      result = Object.freeze(rows);
    } else {
      const keys = record(value, 64); const row: Record<string, LyraMapFeatureStateValue> = {};
      for (const key of keys) { if (!key.length || key.length > 256) throw new TypeError('Invalid state key'); row[key] = visit(own(value, key), depth + 1); }
      result = Object.freeze(row);
    }
    active.delete(value); return result;
  };
  record(input, 64); const state = visit(input, 0) as LyraMapFeatureState;
  return { state, nodes, text: JSON.stringify(state).length };
}
interface Entry { readonly target: LyraMapFeatureIdentifier; readonly state: LyraMapFeatureState; readonly removed: ReadonlySet<string>; readonly nodes: number; readonly text: number; dirty: boolean; }
/** The retained text an entry charges: its state, its key and its pending removal names. */
const entryText = (key: string, entry: Entry): number => {
  let removed = 0; for (const name of entry.removed) removed += name.length;
  return entry.text + key.length + removed;
};
const result = (code?: MapFeatureStateIssue): MapFeatureStateResult => Object.freeze(code ? { accepted: false, code } : { accepted: true });

/**
 * Bounded desired feature state owned by one map component. Writes merge own JSON data; get reads
 * retained state, not arbitrary peer mutations. Explicit replay applies changes after sources are
 * ready. The owner supplies stable logical source identity across style swaps and changes it when
 * replacing a dataset. Removal touches only owned keys, preserving unrelated peer state.
 */
export class MapFeatureStateStore {
  readonly #maxEntries: number;
  constructor(options?: MapFeatureStateStoreOptions) {
    const requested = options?.maxEntries;
    this.#maxEntries = typeof requested === 'number' && Number.isSafeInteger(requested) && requested > 0
      ? requested
      : DEFAULT_MAX_ENTRIES;
  }
  #sources = new Map<string, unknown>();
  #entries = new Map<string, Entry>();
  #dirty = new Set<string>();
  // Running totals over `entries`, so a write is checked in O(1) instead of rescanning every entry.
  #totalNodes = 0;
  #totalText = 0;
  #put(key: string, entry: Entry): void {
    // Replaced in place, never re-inserted, so a loop over `entries` keeps its order and visits once.
    const old = this.#entries.get(key);
    if (old) { this.#totalNodes -= old.nodes; this.#totalText -= entryText(key, old); }
    this.#entries.set(key, entry); this.#totalNodes += entry.nodes; this.#totalText += entryText(key, entry);
    if (entry.dirty) this.#dirty.add(key); else this.#dirty.delete(key);
  }
  #drop(key: string): void {
    const old = this.#entries.get(key)!;
    this.#entries.delete(key); this.#dirty.delete(key); this.#totalNodes -= old.nodes; this.#totalText -= entryText(key, old);
  }
  #clearEntries(): void { this.#entries.clear(); this.#dirty.clear(); this.#totalNodes = 0; this.#totalText = 0; }
  #epoch = 0;
  #busy = false;
  #disposed = false;
  #peer?: MapFeatureStatePeer;
  #generation: unknown;
  #run(action: (current: () => boolean) => MapFeatureStateResult): MapFeatureStateResult {
    if (this.#disposed) return result('disposed'); if (this.#busy) return result('reentrant');
    this.#busy = true; const epoch = this.#epoch; const current = () => !this.#disposed && epoch === this.#epoch;
    try { return action(current); } catch { return result(current() ? 'invalid-input' : 'cancelled'); } finally { this.#busy = false; }
  }
  /** Atomically replace logical sources. Removed or changed identities discard their state. */
  setSources(input: unknown): MapFeatureStateResult {
    return this.#run((current) => {
      if (!Array.isArray(input)) return result('invalid-input');
      const length = own(input, 'length'); if (typeof length !== 'number' || length > 256 || !Number.isSafeInteger(length) || length < 0) return result('limit');
      const next = new Map<string, unknown>();
      for (let index = 0; index < length; index++) {
        const value = own(input, String(index)), keys = record(value, 2);
        if (keys.length !== 2 || !keys.includes('source') || !keys.includes('identity')) return result('invalid-input');
        const source = own(value as object, 'source'), identity = own(value as object, 'identity');
        if (!name(source) || identity === undefined || next.has(source)) return result('invalid-input'); next.set(source, identity);
      }
      if (!current()) return result('cancelled');
      for (const [key, entry] of this.#entries) if (!next.has(entry.target.source) || !Object.is(next.get(entry.target.source), this.#sources.get(entry.target.source))) this.#drop(key);
      this.#sources = next; return result();
    });
  }
  #retain(target: LyraMapFeatureIdentifier, key: string, state: LyraMapFeatureState, removed: ReadonlySet<string>,
    validated?: ReturnType<typeof stateOf>): MapFeatureStateResult {
    const snapshot = validated ?? stateOf(state);
    if (new Set([...Object.keys(state), ...removed]).size > 64) return result('limit');
    const entry: Entry = { target, ...snapshot, removed, dirty: true };
    const old = this.#entries.get(key);
    const nodes = this.#totalNodes - (old?.nodes ?? 0) + entry.nodes;
    const text = this.#totalText - (old ? entryText(key, old) : 0) + entryText(key, entry);
    if ((!old && this.#entries.size >= this.#maxEntries) || nodes > 65536 || text > 1024 * 1024) return result('limit');
    this.#put(key, entry); return result();
  }
  set(input: unknown, patch: unknown): MapFeatureStateResult {
    return this.#run((current) => {
      const target = targetOf(input), snapshot = stateOf(patch);
      if (!current()) return result('cancelled'); if (!this.#sources.has(target.source)) return result('unknown-source');
      const key = keyOf(target);
      const old = this.#entries.get(key), state = { ...old?.state, ...snapshot.state }, removed = new Set(old?.removed);
      for (const prop of Object.keys(snapshot.state)) removed.delete(prop);
      if (!Object.keys(state).length && !removed.size) return result();
      // A first write retains the patch as validated; a merge revalidates the combined state.
      return this.#retain(target, key, state, removed, old ? undefined : snapshot);
    });
  }
  get(input: unknown): LyraMapFeatureState | undefined {
    let value: LyraMapFeatureState | undefined;
    this.#run((current) => { const target = targetOf(input); if (!current()) return result('cancelled'); const state = this.#entries.get(keyOf(target))?.state; if (state && Object.keys(state).length) value = state; return result(); });
    return value;
  }
  /** Fast O(1) presence check by precomputed key, avoiding descriptor validation and serialization. */
  hasStateKey(key: string): boolean {
    const state = this.#entries.get(key)?.state;
    return Boolean(state && Object.keys(state).length);
  }
  /** Marks every retained entry for one logical source dirty for the next replay without re-validating. */
  dirtySource(source: string): void {
    for (const [key, entry] of this.#entries) {
      if (entry.target.source === source && !entry.dirty) {
        entry.dirty = true;
        this.#dirty.add(key);
      }
    }
  }
  remove(input: unknown, property?: string): MapFeatureStateResult {
    return this.#run((current) => {
      const target = targetOf(input); if (property !== undefined && (typeof property !== 'string' || !property.length || property.length > 256 || badKey(property))) return result('invalid-input');
      if (!current()) return result('cancelled');
      const key = keyOf(target);
      const old = this.#entries.get(key); if (!old) return result();
      const state = { ...old.state }, removed = new Set(old.removed);
      for (const prop of property === undefined ? Object.keys(state) : [property]) if (Object.hasOwn(state, prop)) { delete state[prop]; removed.add(prop); }
      return this.#retain(target, key, state, removed);
    });
  }
  /** Snapshot owned keys and pending removals before retiring a logical source. */
  sourceRetirements(source: string): readonly MapFeatureStateRetirement[] {
    const retired: MapFeatureStateRetirement[] = [];
    for (const entry of this.#entries.values()) if (entry.target.source === source) {
      retired.push(Object.freeze({ target: entry.target, keys: Object.freeze([...new Set([...Object.keys(entry.state), ...entry.removed])]) }));
    }
    return Object.freeze(retired);
  }
  /** Call before the peer removes or replaces a source, including replacement under the same ID. */
  invalidateSource(source: string): void { this.#epoch++; this.#sources.delete(source); for (const [key, entry] of this.#entries) if (entry.target.source === source) this.#drop(key); }
  /** Cancel current replay on style/disconnection changes while retaining logical desired state. */
  cancel(): void { this.#epoch++; }
  dispose(): void { this.cancel(); this.#disposed = true; this.#peer = undefined; this.#generation = undefined; this.#clearEntries(); this.#sources.clear(); }
  replay(peer: MapFeatureStatePeer, generation: unknown, signal?: AbortSignal): MapFeatureStateReplayResult {
    let applied = 0; const diagnostics: { code: MapFeatureStateIssue; target?: LyraMapFeatureIdentifier }[] = [];
    const outcome = this.#run((valid) => {
      const current = () => valid() && !signal?.aborted;
      if (!current()) return result('cancelled');
      const getSource = own(peer, 'getSource'), setState = own(peer, 'setFeatureState'), removeState = own(peer, 'removeFeatureState');
      if (!current()) return result('cancelled');
      if (typeof getSource !== 'function' || typeof setState !== 'function' || typeof removeState !== 'function') return result('invalid-input');
      if (this.#peer !== peer || !Object.is(this.#generation, generation)) {
        this.#peer = peer; this.#generation = generation;
        for (const [key, entry] of this.#entries) {
          if (!Object.keys(entry.state).length) this.#drop(key);
          else this.#put(key, { ...entry, removed: new Set(), dirty: true });
        }
      }
      for (const key of [...this.#dirty]) {
        if (!current()) return result('cancelled');
        const entry = this.#entries.get(key);
        if (!entry || !entry.dirty) continue;
        try {
          const exists = getSource.call(peer, entry.target.source); if (!current()) return result('cancelled');
          if (!exists) { diagnostics.push({ code: 'missing-source', target: entry.target }); continue; }
          for (const property of entry.removed) { removeState.call(peer, entry.target, property); if (!current()) return result('cancelled'); }
          if (Object.keys(entry.state).length) { setState.call(peer, entry.target, entry.state); if (!current()) return result('cancelled'); }
          if (!Object.keys(entry.state).length) this.#drop(key); else this.#put(key, { ...entry, removed: new Set(), dirty: false });
          applied++;
        } catch { if (!current()) return result('cancelled'); diagnostics.push({ code: 'peer-error', target: entry.target }); }
      }
      return result();
    });
    if (outcome.code) diagnostics.push({ code: outcome.code });
    return Object.freeze({ ...outcome, applied, diagnostics: Object.freeze(diagnostics.map((entry) => Object.freeze(entry))) });
  }
}
