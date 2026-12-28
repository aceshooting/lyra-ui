import type { JsonObject, JsonValue } from './types.js';
import { admitJson as admitBoundedJson, resolveHostDataLimits } from './json-admission.js';
import { snapshotJson } from './schema.js';
import { readPointer } from './references.js';

export interface DashboardQueryContext {
  readonly viewerId: string;
  readonly tenantId: string;
  /** Host changes this value whenever the viewer's grants change. */
  readonly authorizationRevision: string;
}
export interface DashboardSourceRecord { readonly id: string; readonly label: string; readonly updatedAt: number }
export interface DashboardQueryResult {
  readonly data: JsonValue;
  readonly sources?: readonly DashboardSourceRecord[];
  /** JSON Pointer in data to a source record id. Unresolved values remain unverified. */
  readonly lineage?: Readonly<Record<string, string>>;
  readonly partial?: boolean;
  readonly sampled?: boolean;
  readonly aggregation?: string;
}
export interface DashboardQueryDefinition {
  readonly authorize: (context: DashboardQueryContext, parameters: JsonObject) => boolean | Promise<boolean>;
  readonly execute: (parameters: JsonObject, context: DashboardQueryContext, signal: AbortSignal) => Promise<DashboardQueryResult>;
  readonly maxBytes: number;
  /** Most array items a result may hold, counted over all its arrays. One array still ends at 10,000 items and a result at 100,000 JSON values. */
  readonly maxRows: number;
}

/** Semantic names resolve only to host callbacks; documents never carry URLs or credentials. */
export class HostQueryRegistry {
  private readonly definitions = new Map<string, DashboardQueryDefinition>();
  private readonly listeners = new Set<(id: string) => void>();
  register(id: string, definition: DashboardQueryDefinition): () => void {
    if (!/^[a-zA-Z][\w.-]{0,127}$/.test(id) || this.definitions.has(id)) throw new Error('Invalid or duplicate query name');
    if (!Number.isSafeInteger(definition.maxBytes) || definition.maxBytes < 1 || !Number.isSafeInteger(definition.maxRows) || definition.maxRows < 1) throw new Error('Invalid query limits');
    const registered = Object.freeze({ ...definition });
    this.definitions.set(id, registered);
    return () => {
      if (this.definitions.get(id) !== registered) return;
      this.definitions.delete(id);
      for (const listener of this.listeners) listener(id);
    };
  }
  get(id: string): DashboardQueryDefinition | undefined { return this.definitions.get(id); }
  onRevoke(listener: (id: string) => void): () => void {
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
}

export type DashboardDataStatus = 'idle' | 'loading' | 'ready' | 'empty' | 'partial' | 'error' | 'cancelled' | 'denied';
export interface DashboardDataSnapshot {
  readonly status: DashboardDataStatus;
  readonly result?: DashboardQueryResult;
  readonly receivedAt?: number;
  readonly stale: boolean;
  readonly error?: 'query-failed' | 'invalid-result' | 'access-denied';
}

function admitJson<T>(value: T, maxBytes: number): T {
  const admitted = snapshotJson(value, resolveHostDataLimits({ maxBytes }));
  if (!admitted.ok) throw new Error('Invalid bounded JSON');
  return admitted.value as T;
}
function admitJsonWithBytes<T>(value: T, maxBytes: number): { readonly value: T; readonly bytes: number } | undefined {
  const admitted = admitBoundedJson(value, resolveHostDataLimits({ maxBytes }));
  return admitted.result.ok ? { value: admitted.result.value as T, bytes: admitted.bytes } : undefined;
}
function validResult(value: DashboardQueryResult, maxRows: number): boolean {
  if (!value || typeof value !== 'object' || Array.isArray(value) || !Object.hasOwn(value, 'data') || Object.keys(value).some(key => !['data', 'sources', 'lineage', 'partial', 'sampled', 'aggregation'].includes(key))) return false;
  if ((value.sources !== undefined && !Array.isArray(value.sources)) || (value.lineage !== undefined && (value.lineage === null || typeof value.lineage !== 'object' || Array.isArray(value.lineage))) || (value.partial !== undefined && typeof value.partial !== 'boolean') || (value.sampled !== undefined && typeof value.sampled !== 'boolean') || (value.aggregation !== undefined && typeof value.aggregation !== 'string')) return false;
  let rows = 0;
  const pending: JsonValue[] = [value.data];
  while (pending.length) {
    const item = pending.pop()!;
    if (Array.isArray(item)) {
      rows += item.length;
      if (rows > maxRows) return false;
      for (let index = 0; index < item.length; index++) pending.push(item[index]!);
    } else if (item !== null && typeof item === 'object') for (const child of Object.values(item)) pending.push(child);
  }
  const ids = new Set<string>();
  for (const source of value.sources ?? []) {
    if (!source || Object.keys(source).some(key => !['id', 'label', 'updatedAt'].includes(key)) || typeof source.id !== 'string' || typeof source.label !== 'string' || !Number.isFinite(source.updatedAt) || ids.has(source.id)) return false;
    ids.add(source.id);
  }
  return Object.entries(value.lineage ?? {}).every(([path, id]) => (path === '' || path.startsWith('/')) && typeof id === 'string');
}

/** Request generations, authorization checks and explicit revocation guard every result commit. */
export class LiveDataController {
  private context: DashboardQueryContext;
  private generation = 0;
  private active?: AbortController;
  private activeQuery?: string;
  private disposed = false;
  private current: DashboardDataSnapshot = { status: 'idle', stale: true };
  private exposed?: DashboardDataSnapshot;
  private readonly listeners = new Set<(snapshot: DashboardDataSnapshot) => void>();
  private readonly offRevoke: () => void;
  constructor(private readonly registry: HostQueryRegistry, context: DashboardQueryContext, private readonly now: () => number = Date.now, private readonly staleAfterMs = 30000) {
    if (!Number.isFinite(staleAfterMs) || staleAfterMs < 0) throw new Error('Invalid freshness limit');
    this.context = Object.freeze({ ...context });
    this.offRevoke = registry.onRevoke(id => { if (id === this.activeQuery) this.revoke(); });
  }
  get snapshot(): DashboardDataSnapshot {
    const stale = this.current.stale || this.current.receivedAt === undefined || this.now() - this.current.receivedAt >= this.staleAfterMs;
    // The result inside `current` is admitted (deep-frozen) JSON, so a shallow frozen copy is safe to share.
    if (this.exposed?.stale !== stale) this.exposed = Object.freeze({ ...this.current, stale });
    return this.exposed!;
  }
  subscribe(listener: (snapshot: DashboardDataSnapshot) => void): () => void {
    if (this.disposed) throw new Error('Controller disposed');
    this.listeners.add(listener);
    return () => { this.listeners.delete(listener); };
  }
  private commit(snapshot: DashboardDataSnapshot): void {
    if (this.disposed) return;
    const committed = Object.freeze(snapshot);
    this.current = committed;
    this.exposed = undefined;
    const shared = this.snapshot;
    for (const listener of [...this.listeners]) {
      // A listener that commits again has already told everyone the newer state.
      if (this.disposed || this.current !== committed) break;
      if (this.listeners.has(listener)) listener(shared);
    }
  }
  setContext(context: DashboardQueryContext): void {
    if (this.disposed) return;
    this.context = Object.freeze({ ...context });
    this.activeQuery = undefined;
    this.replace({ status: 'idle', stale: true });
  }
  /** Ends the running request. Returns whether its abort listeners started nothing newer. */
  private invalidate(): boolean {
    const generation = ++this.generation;
    const replaced = this.active;
    this.active = undefined;
    replaced?.abort();
    return this.generation === generation;
  }
  /** Drops the data shown so far before anything can read it again, then reports `snapshot`. */
  private replace(snapshot: DashboardDataSnapshot): void {
    this.current = Object.freeze(snapshot);
    this.exposed = undefined;
    if (this.invalidate()) this.commit(snapshot);
  }
  cancel(): void {
    if (this.invalidate()) this.commit({ ...this.current, status: 'cancelled', stale: true });
  }
  revoke(): void {
    if (!this.disposed) this.replace({ status: 'denied', stale: true, error: 'access-denied' });
  }
  async refresh(query: string, parameters: JsonObject = {}): Promise<DashboardDataSnapshot> {
    if (this.disposed) throw new Error('Controller disposed');
    if (!this.invalidate()) return this.snapshot;
    const generation = this.generation;
    this.commit({ ...this.current, status: 'cancelled', stale: true });
    if (this.disposed || this.generation !== generation) return this.snapshot;
    // A new semantic source cannot inherit data from the preceding source.
    if (this.activeQuery !== query) { this.current = { status: 'idle', stale: true }; this.exposed = undefined; }
    this.activeQuery = query;
    const context = this.context;
    const controller = new AbortController();
    this.active = controller;
    const definition = this.registry.get(query);
    const isCurrent = () => !this.disposed && !controller.signal.aborted && this.generation === generation && this.registry.get(query) === definition;
    if (!definition) { this.revoke(); return this.snapshot; }
    let safeParameters: JsonObject;
    try { safeParameters = admitJson(parameters, definition.maxBytes); }
    catch { this.commit({ ...this.current, status: 'error', stale: true, error: 'invalid-result' }); return this.snapshot; }
    this.commit({ ...this.current, status: 'loading', stale: true, error: undefined });
    if (!isCurrent()) return this.snapshot;
    try {
      const authorized = await definition.authorize(context, safeParameters);
      if (!isCurrent()) return this.snapshot;
      if (!authorized) { this.revoke(); return this.snapshot; }
      const result = await definition.execute(safeParameters, context, controller.signal);
      if (!isCurrent()) return this.snapshot;
      const stillAuthorized = await definition.authorize(context, safeParameters);
      if (!isCurrent()) return this.snapshot;
      if (!stillAuthorized) { this.revoke(); return this.snapshot; }
      let safeResult: DashboardQueryResult;
      try {
        safeResult = admitJson(result, definition.maxBytes);
        if (!validResult(safeResult, definition.maxRows)) throw new Error('Invalid result');
      } catch {
        this.commit({ ...this.current, status: 'error', stale: true, error: 'invalid-result' });
        return this.snapshot;
      }
      this.commit({ status: safeResult.partial ? 'partial' : Array.isArray(safeResult.data) && safeResult.data.length === 0 ? 'empty' : 'ready', result: safeResult, receivedAt: this.now(), stale: Boolean(safeResult.partial) });
    } catch {
      if (isCurrent()) this.commit({ ...this.current, status: 'error', stale: true, error: 'query-failed' });
    }
    return this.snapshot;
  }
  dispose(): void {
    this.disposed = true;
    this.invalidate();
    this.current = { status: 'idle', stale: true };
    this.exposed = undefined;
    this.listeners.clear();
    this.offRevoke();
  }
}

export interface GroundedDashboardValue { readonly verified: boolean; readonly source?: DashboardSourceRecord }
export function resolveDashboardLineage(result: DashboardQueryResult, pointer: string): GroundedDashboardValue {
  const admitted = snapshotJson(result, resolveHostDataLimits());
  if (!admitted.ok) return { verified: false };
  result = admitted.value as unknown as DashboardQueryResult;
  if (!validResult(result, 100_000)) return { verified: false };
  if (!readPointer(result.data, pointer).ok) return { verified: false };
  const sourceId = result.lineage?.[pointer];
  const source = result.sources?.find(record => record.id === sourceId);
  return source ? { verified: true, source: { ...source } } : { verified: false };
}

export type DashboardOverflowPolicy = 'reject' | 'drop-oldest' | 'drop-newest';
export interface DashboardQueueOptions { readonly maxItems: number; readonly maxBytes: number; readonly batchSize: number; readonly overflow: DashboardOverflowPolicy }
/** Pull-based batches provide backpressure without starting timers or retaining consumer callbacks. */
export class DashboardDataQueue<T extends JsonValue> {
  private items: ({ value: T; bytes: number } | undefined)[] = [];
  private head = 0;
  private retainedBytes = 0;
  private droppedCount = 0;
  private closed = false;
  private readonly options: DashboardQueueOptions;
  constructor(options: DashboardQueueOptions) {
    if (![options.maxItems, options.maxBytes, options.batchSize].every(value => Number.isSafeInteger(value) && value > 0) || !['reject', 'drop-oldest', 'drop-newest'].includes(options.overflow)) throw new Error('Invalid queue limits');
    this.options = { ...options };
  }
  get metrics(): { readonly items: number; readonly bytes: number; readonly dropped: number } { return { items: this.items.length - this.head, bytes: this.retainedBytes, dropped: this.droppedCount }; }
  /** Takes the oldest item out, so the queue no longer refers to it. */
  private shift(): { value: T; bytes: number } {
    const item = this.items[this.head]!;
    this.items[this.head++] = undefined;
    this.retainedBytes -= item.bytes;
    return item;
  }
  private compact(): void {
    if (this.head >= 64 && this.head * 2 >= this.items.length) {
      this.items = this.items.slice(this.head);
      this.head = 0;
    } else if (this.head === this.items.length) {
      this.items.length = 0;
      this.head = 0;
    }
  }
  push(value: T): boolean {
    if (this.closed) return false;
    const admitted = admitJsonWithBytes(value, this.options.maxBytes);
    if (!admitted || admitted.bytes > this.options.maxBytes) { this.droppedCount++; return false; }
    const { value: snapshot, bytes } = admitted;
    const full = () => (this.items.length - this.head) >= this.options.maxItems || this.retainedBytes + bytes > this.options.maxBytes;
    if (full() && this.options.overflow !== 'drop-oldest') { this.droppedCount++; return false; }
    while (full()) { this.shift(); this.droppedCount++; }
    this.items.push({ value: snapshot, bytes });
    this.retainedBytes += bytes;
    this.compact();
    return true;
  }
  takeBatch(): readonly T[] {
    const count = Math.min(this.items.length - this.head, this.options.batchSize);
    if (count === 0) return [];
    const batch: T[] = new Array(count);
    for (let index = 0; index < count; index++) batch[index] = this.shift().value;
    this.compact();
    return batch;
  }
  dispose(): void { this.closed = true; this.items.length = 0; this.head = 0; this.retainedBytes = 0; }
}
