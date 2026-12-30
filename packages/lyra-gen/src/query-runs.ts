import { validateAdmittedValue } from './json-admission.js';
import { own } from './json-bytes.js';
import { readPointer } from './references.js';
import { snapshotJson, validateSchema } from './schema.js';
import type { JsonValue, LyraGenCatalog, LyraGenDataQuery, LyraGenLimits, LyraGenNode, LyraGenQueryDefinition, LyraGenView } from './types.js';

/** One host data query run; resolve with bounded JSON data. Respect `signal`: superseded runs are aborted. */
export interface LyraGenQueryRequest {
  readonly surfaceId: string;
  /** The node that asked first. Nodes with the same query and parameters share this request. */
  readonly nodeId: string;
  readonly name: string;
  readonly params: JsonValue;
  readonly signal: AbortSignal;
}
export type LyraGenQueryProvider = (request: LyraGenQueryRequest) => unknown;

type QueryStatus = 'pending' | 'ready' | 'error';
/** One provider call, shared by every node that asks the same query with the same parameters. */
export interface QueryCall { readonly controller: AbortController; status: QueryStatus; value?: JsonValue; users: number }

/** What one node shows of its call: the result, or the node's own previous result on the same surface until there is one. */
class QueryRun {
  constructor(readonly key: string, readonly surfaceId: string, readonly call: QueryCall, private readonly kept: JsonValue | undefined) { call.users++; }
  get status(): QueryStatus { return this.call.status; }
  get value(): JsonValue | undefined { return this.call.status === 'ready' ? this.call.value : this.kept; }
  get ended(): boolean { return this.call.controller.signal.aborted; }
  /** Stop using the call; it is aborted once no node uses it. */
  release(): void { if (--this.call.users === 0) this.call.controller.abort(); }
}

/** What a preparation read of one node's query. */
export interface QueryReading { readonly run: QueryRun; readonly status: QueryStatus; readonly value: JsonValue | undefined }

/** Ids of the nodes whose query reads differently in `after`. */
export function changedQueries(before: ReadonlyMap<string, QueryReading>, after: ReadonlyMap<string, QueryReading>): ReadonlySet<string> {
  const changed = new Set<string>();
  for (const [nodeId, reading] of after) {
    const previous = before.get(nodeId);
    if (previous?.run !== reading.run || previous.status !== reading.status || previous.value !== reading.value) changed.add(nodeId);
  }
  for (const nodeId of before.keys()) if (!after.has(nodeId)) changed.add(nodeId);
  return changed;
}

/** JSON text that is the same for the same parameters, in whatever order their members come. */
const sharingKey = (params: JsonValue): string => JSON.stringify(params, (_key, value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(key => [key, (value as Record<string, unknown>)[key]])) : value);

interface QueryRequest { readonly key: string; readonly name: string; readonly params: JsonValue }
interface QueryRequestCache {
  readonly definition: LyraGenQueryDefinition;
  readonly limits: Readonly<LyraGenLimits>;
  readonly surfaceId: string;
  readonly reads: readonly (JsonValue | undefined)[];
  readonly request: QueryRequest | undefined;
}

/** The data queries of one view: a provider call per distinct query and parameters, and which nodes use it. */
export class QueryRuns {
  readonly #runs = new Map<string, QueryRun>();
  readonly #requests = new WeakMap<LyraGenDataQuery, QueryRequestCache>();

  /** `resultLimits` bounds an arriving result; `settled` hears of each call that succeeded or failed. */
  constructor(private readonly resultLimits: () => Readonly<LyraGenLimits>, private readonly settled: (call: QueryCall) => void) {}

  get(nodeId: string): QueryRun | undefined { return this.#runs.get(nodeId); }

  read(): ReadonlyMap<string, QueryReading> {
    return new Map(Array.from(this.#runs, ([nodeId, run]) => [nodeId, { run, status: run.status, value: run.value }]));
  }

  /** End every call and forget its result. */
  stop(): void {
    for (const run of this.#runs.values()) run.release();
    this.#runs.clear();
  }

  /** Ask failed queries again at the next `sync()`. */
  retryFailed(): void {
    for (const run of this.#runs.values()) if (run.status === 'error') run.call.controller.abort();
  }

  /** End the calls of every other surface and start none. */
  keepSurface(surfaceId: string | undefined): void {
    for (const [nodeId, run] of this.#runs) if (run.surfaceId !== surfaceId) { run.release(); this.#runs.delete(nodeId); }
  }

  /** Start, keep or end calls, so that every query node of `view` has the one its parameters ask for. */
  sync(view: LyraGenView | undefined, values: JsonValue, catalog: LyraGenCatalog, limits: Readonly<LyraGenLimits>, provider: LyraGenQueryProvider | undefined): void {
    const wanted = new Map<string, QueryRequest>();
    const visit = (node: LyraGenNode): void => {
      const request = node.dataQuery && this.#request(node.dataQuery, view!.surfaceId, values, catalog, limits);
      if (request) wanted.set(node.id, request);
      node.children?.forEach(visit);
    };
    if (view && provider) visit(view.root);
    const calls = new Map<string, QueryCall>();
    const retired: QueryRun[] = [];
    for (const [nodeId, run] of this.#runs) {
      if (!run.ended) calls.set(run.key, run.call);
      if (!wanted.has(nodeId)) { retired.push(run); this.#runs.delete(nodeId); }
    }
    // A new user of a failed call retries it for everyone.
    for (const [nodeId, { key }] of wanted) {
      if (calls.get(key)?.status === 'error' && this.#runs.get(nodeId)?.key !== key) calls.delete(key);
    }
    for (const [nodeId, request] of wanted) {
      const previous = this.#runs.get(nodeId);
      let call = calls.get(request.key);
      if (call && previous?.call === call) continue;
      if (!call) calls.set(request.key, call = this.#call(provider!, { surfaceId: view!.surfaceId, nodeId, name: request.name, params: request.params }, own(catalog.queries, request.name)!));
      // Another surface may use the same node id; its result is never shown here.
      const kept = previous?.surfaceId === view!.surfaceId ? previous.value : undefined;
      if (previous) retired.push(previous);
      this.#runs.set(nodeId, new QueryRun(request.key, view!.surfaceId, call, kept));
    }
    // A call can move to another panel in the same update. Attach new users before releasing old ones.
    for (const run of retired) run.release();
  }

  #call(provider: LyraGenQueryProvider, request: Omit<LyraGenQueryRequest, 'signal'>, definition: LyraGenQueryDefinition): QueryCall {
    const controller = new AbortController();
    const { signal } = controller;
    const call: QueryCall = { controller, status: 'pending', users: 0 };
    void Promise.resolve().then(() => signal.aborted ? undefined : provider({ ...request, signal })).then(result => {
      if (signal.aborted) return;
      const bounds = this.resultLimits();
      const admitted = snapshotJson(result, bounds);
      if (!admitted.ok || (definition.result && validateAdmittedValue(admitted.value, definition.result, bounds))) throw new Error('Invalid query result.');
      call.value = admitted.value;
      return 'ready' as const;
    }).catch(() => 'error' as const).then(status => {
      if (!status || signal.aborted) return;
      call.status = status;
      this.settled(call);
    });
    return call;
  }

  /** The serialized key is computed once per query and distinct parameter reads. */
  #request(query: LyraGenDataQuery, surfaceId: string, values: JsonValue, catalog: LyraGenCatalog, limits: Readonly<LyraGenLimits>): QueryRequest | undefined {
    const definition = own(catalog.queries, query.name);
    if (!definition) return undefined;
    const names = Object.keys(query.paramReads ?? {});
    const reads = Object.values(query.paramReads ?? {}).map(pointer => { const value = readPointer(values, pointer); return value.ok ? value.value : undefined; });
    const cached = this.#requests.get(query);
    if (cached && cached.definition === definition && cached.limits === limits && cached.surfaceId === surfaceId && cached.reads.length === reads.length && cached.reads.every((value, index) => Object.is(value, reads[index]))) return cached.request;
    const params: Record<string, JsonValue> = { ...query.params };
    names.forEach((name, index) => { const value = reads[index]; if (value !== undefined) params[name] = value; });
    const checked = validateSchema(params, definition.params, limits);
    const request = checked.ok ? { key: `${surfaceId}\u0000${query.name}\u0000${sharingKey(checked.value)}`, name: query.name, params: checked.value } : undefined;
    this.#requests.set(query, { definition, limits, surfaceId, reads, request });
    return request;
  }
}
