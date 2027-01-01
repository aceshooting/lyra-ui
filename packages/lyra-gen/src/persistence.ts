import { copyDashboardJson, DashboardError } from './dashboard-json.js';
import { jsonEqual, pointerSegment } from './json-admission.js';
import { validateView } from './runtime.js';
import type { JsonObject, JsonValue, LyraGenCatalog, LyraGenView } from './types.js';

/** Portable content only. Identity, grants, routes and credentials belong to the host. */
export interface DashboardDefinition {
  readonly format: 'lyra-dashboard';
  readonly version: 1;
  readonly title: string;
  readonly view: LyraGenView;
  readonly dataSources: readonly DashboardDataReference[];
}
export interface DashboardDataReference {
  readonly id: string;
  readonly source: string;
  readonly parameters?: JsonObject;
}
export interface DashboardInstanceState {
  readonly version: 1;
  readonly values: JsonObject;
}
export interface DashboardContext {
  readonly actorId: string;
  readonly tenantId: string;
  readonly workspaceId: string;
}
export type DashboardOperation = 'create' | 'read' | 'draft' | 'list' | 'update' | 'delete' | 'publish' | 'fork' | 'history' | 'export' | 'data' | 'state';
export interface DashboardMetadata {
  readonly id: string;
  readonly ownerId: string;
  readonly tenantId: string;
  readonly workspaceId: string;
  readonly revision: number;
  readonly publishedRevision?: number;
}
export interface DashboardRevision {
  readonly revision: number;
  readonly definition: DashboardDefinition;
}
/** One entry of `DashboardStore.history()`. */
export interface DashboardHistoryEntry extends DashboardRevision {
  /**
   * Why this revision cannot be opened with the current catalog and policy. Its `definition` is then
   * the stored document as it was written: list it, but do not render it or run its data sources.
   */
  readonly problem?: string;
}
export interface DashboardDocument {
  readonly metadata: DashboardMetadata;
  readonly definition: DashboardDefinition;
}
/** The host must keep publications immutable and CAS writes atomic across all fields. */
export interface DashboardRecord {
  readonly metadata: DashboardMetadata;
  readonly definition: DashboardDefinition;
  readonly history: readonly DashboardRevision[];
  readonly publications: readonly DashboardRevision[];
}
export interface DashboardPage {
  readonly records: readonly DashboardRecord[];
  readonly cursor?: string;
}
export interface DashboardSavedInstance {
  readonly revision: number;
  readonly state: DashboardInstanceState;
}
export interface DashboardWriteResult {
  readonly ok: boolean;
}
/** Implement these on the trusted server, with authenticated context and transactional CAS. */
export interface DashboardHostAdapter {
  read(context: DashboardContext, id: string, operation: DashboardOperation): Promise<DashboardRecord | undefined>;
  list(context: DashboardContext, cursor?: string): Promise<DashboardPage>;
  /** Optional separate storage, scoped by authenticated tenant, workspace, actor and instance. */
  readInstance?(context: DashboardContext, id: string, instanceId: string): Promise<DashboardSavedInstance | undefined>;
  compareAndSwapInstance?(context: DashboardContext, id: string, instanceId: string, expectedRevision: number | null, next: DashboardSavedInstance): Promise<DashboardWriteResult>;
  /** null creates only if absent; numbers compare the current revision, including delete. */
  compareAndSwap(context: DashboardContext, id: string, expectedRevision: number | null, next: DashboardRecord | null, operation: DashboardOperation): Promise<DashboardWriteResult>;
}
export interface DashboardAuthorizationRequest {
  readonly operation: DashboardOperation;
  readonly context: DashboardContext;
  readonly id?: string;
  readonly metadata?: DashboardMetadata;
  readonly source?: string;
}
export interface DashboardStoreOptions {
  readonly adapter: DashboardHostAdapter;
  readonly catalog: LyraGenCatalog;
  /** Rechecked for every access and after asynchronous reads. Never derive grants from content. */
  readonly authorize: (request: DashboardAuthorizationRequest) => boolean | Promise<boolean>;
  readonly createId: () => string;
  /** Explicit admission policy for every saved instance-state key. Omitted means no state. */
  readonly allowState?: (key: string, value: JsonValue, context: DashboardContext) => boolean;
  /** Source parameters are rejected unless the host explicitly permits them. */
  readonly allowSourceParameters?: (reference: DashboardDataReference, context: DashboardContext) => boolean;
  /**
   * Rewrites a definition written for another catalog id or version for the current `catalog`, for
   * example by replacing `view.catalog` when the new version still accepts the old content. Trusted
   * host code: it receives a frozen copy, its result is validated like any definition, and a throw or
   * an invalid result leaves the definition `invalid`. It runs whenever such a definition is opened,
   * published, forked, exported or imported. Stored revisions stay as they were written; the
   * rewritten definition is stored by the next write.
   */
  readonly migrateCatalog?: (definition: JsonObject) => unknown;
  /**
   * Apply each role's trusted `legacy` normalizer to every definition before it is validated, so a
   * dashboard stored in an older shape of a role still opens. It runs after `migrateCatalog`. Stored
   * revisions stay as they were written; the next write stores the current shape.
   */
  readonly legacy?: boolean;
  /**
   * Most superseded draft revisions retained in `history` (default 100, minimum 1). Older entries
   * are dropped when a write appends a new one, except revisions that are publications or the
   * followed publication. Publications are never pruned.
   */
  readonly maxHistory?: number;
}
/** Default for `DashboardStoreOptions.maxHistory`. */
export const DEFAULT_DASHBOARD_MAX_HISTORY = 100;
export { DashboardError };
export class DashboardConflict extends DashboardError {
  readonly expectedRevision: number | null;
  /** The caller's proposal is retained for deliberate conflict resolution. */
  readonly proposed: DashboardDefinition | null;
  constructor(expectedRevision: number | null, proposed: DashboardDefinition | null) {
    super('conflict', 'The dashboard changed. Reload its current revision and resolve the competing edits.');
    this.expectedRevision = expectedRevision;
    this.proposed = proposed;
  }
}

function invalid(message: string): never { throw new DashboardError('invalid', message); }
function object(value: JsonValue): JsonObject {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) invalid('Expected an object.');
  return value as JsonObject;
}
function keys(value: JsonObject, allowed: readonly string[]): void {
  if (Object.keys(value).some(key => !allowed.includes(key))) invalid('Unexpected document field.');
}
function identifier(value: unknown): string {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,127}$/.test(value)) invalid('Invalid identifier.');
  return value;
}

function ownDataProperty(target: object, key: string): unknown {
  const descriptor = Object.getOwnPropertyDescriptor(target, key);
  if (!descriptor || !('value' in descriptor) || !descriptor.enumerable) invalid('Only enumerable data properties are permitted.');
  return descriptor.value;
}

function plainRecord(input: unknown, allowed: readonly string[], ignoreOthers = false): Record<string, unknown> {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) invalid('Expected an object.');
  const prototype: unknown = Object.getPrototypeOf(input);
  if (prototype !== Object.prototype && prototype !== null) invalid('Objects must have a plain prototype.');
  const out: Record<string, unknown> = {};
  for (const key of Reflect.ownKeys(input)) {
    if (typeof key !== 'string' || !allowed.includes(key)) {
      if (ignoreOthers) continue;
      invalid('Unexpected document field.');
    }
    out[key] = ownDataProperty(input, key);
  }
  return out;
}

/** Run an adapter-data inspection; a revoked or throwing proxy becomes an `invalid` error, never a raw exception. */
function inspect<T>(read: () => T): T {
  try { return read(); }
  catch (error) {
    if (error instanceof DashboardError) throw error;
    return invalid('Dashboard record could not be inspected safely.');
  }
}

/** Validate and freeze a dashboard metadata object from an adapter record. */
function validateMetadata(raw: unknown): DashboardMetadata {
  const meta = object(copyDashboardJson(raw));
  keys(meta, ['id', 'ownerId', 'tenantId', 'workspaceId', 'revision', 'publishedRevision']);
  const id = identifier(meta['id']);
  const ownerId = identifier(meta['ownerId']);
  const tenantId = identifier(meta['tenantId']);
  const workspaceId = identifier(meta['workspaceId']);
  const revision = meta['revision'];
  if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) invalid('Invalid dashboard revision.');
  const publishedRevision = meta['publishedRevision'];
  if (publishedRevision !== undefined && (typeof publishedRevision !== 'number' || !Number.isSafeInteger(publishedRevision) || publishedRevision < 1)) invalid('Invalid published revision.');
  return Object.freeze({
    id, ownerId, tenantId, workspaceId, revision,
    ...(publishedRevision === undefined ? {} : { publishedRevision }),
  });
}

/** The metadata of an adapter record, read once as an own data property and copied. */
function copyRecordMetadata(input: unknown): DashboardMetadata {
  return inspect(() => {
    if (input === null || typeof input !== 'object' || Array.isArray(input)) invalid('Expected an object.');
    return validateMetadata(ownDataProperty(input, 'metadata'));
  });
}

/** Validate the record envelope shallowly and snapshot each definition individually so history scales beyond one 4 MB snapshot. */
function copyDashboardRecord(input: unknown): DashboardRecord { return inspect(() => copyDashboardRecordUnchecked(input)); }
function copyDashboardRecordUnchecked(input: unknown): DashboardRecord {
  const envelope = plainRecord(input, ['metadata', 'definition', 'history', 'publications']);
  for (const required of ['metadata', 'definition', 'history', 'publications']) {
    if (!Object.hasOwn(envelope, required)) invalid('Incomplete dashboard record.');
  }
  const seen = new Map<object, JsonValue>();
  const copyDefinition = (raw: unknown): DashboardDefinition => {
    if (raw !== null && typeof raw === 'object') {
      const cached = seen.get(raw);
      if (cached !== undefined) return cached as unknown as DashboardDefinition;
      const copied = copyDashboardJson(raw);
      seen.set(raw, copied);
      return copied as unknown as DashboardDefinition;
    }
    return copyDashboardJson(raw) as unknown as DashboardDefinition;
  };
  const copyRevisions = (raw: unknown): readonly DashboardRevision[] => {
    if (!Array.isArray(raw) || Object.getPrototypeOf(raw) !== Array.prototype || raw.length > 10_000 || Reflect.ownKeys(raw).length !== raw.length + 1) {
      invalid('Invalid revision list.');
    }
    const entries: DashboardRevision[] = [];
    for (let index = 0; index < raw.length; index++) {
      const entry = plainRecord(ownDataProperty(raw, String(index)), ['revision', 'definition']);
      const revision = entry['revision'];
      if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) invalid('Invalid revision entry.');
      entries.push(Object.freeze({ revision, definition: copyDefinition(entry['definition']) }));
    }
    return Object.freeze(entries);
  };
  return Object.freeze({
    metadata: validateMetadata(envelope['metadata']),
    definition: copyDefinition(envelope['definition']),
    history: copyRevisions(envelope['history']),
    publications: copyRevisions(envelope['publications']),
  });
}

/** Validates a definition against the catalog; `legacy` first applies each role's trusted `legacy` normalizer. */
export function validateDashboardDefinition(input: unknown, catalog: LyraGenCatalog, options: { readonly legacy?: boolean } = {}): DashboardDefinition {
  const value = object(copyDashboardJson(input));
  keys(value, ['format', 'version', 'title', 'view', 'dataSources']);
  if (value['format'] !== 'lyra-dashboard' || value['version'] !== 1) invalid('Unsupported dashboard format or version.');
  if (typeof value['title'] !== 'string' || value['title'].length > 512) invalid('Invalid dashboard title.');
  const view = validateView(value['view'], catalog, options.legacy === true ? { legacy: true } : {});
  if (!view.ok) invalid(`Invalid dashboard view: ${view.diagnostics.map(item => item.message).join('; ')}`);
  if (!Array.isArray(value['dataSources']) || value['dataSources'].length > 128) invalid('Invalid data-source references.');
  const ids = new Set<string>();
  const dataSources = value['dataSources'].map(item => {
    const reference = object(item);
    keys(reference, ['id', 'source', 'parameters']);
    const id = identifier(reference['id']);
    const source = identifier(reference['source']);
    if (ids.has(id)) invalid('Duplicate data-source identifier.');
    ids.add(id);
    if (reference['parameters'] !== undefined) return { id, source, parameters: object(reference['parameters']) };
    return { id, source };
  });
  return { format: 'lyra-dashboard', version: 1, title: value['title'], view: view.value, dataSources };
}

export type DashboardUpdatePolicy = { readonly mode: 'follow' } | { readonly mode: 'pin'; readonly revision: number };
export interface DashboardResolved {
  readonly metadata: DashboardMetadata;
  readonly definition: DashboardDefinition;
  readonly selectedRevision: number;
}
export interface DashboardDifference {
  readonly path: string;
  readonly kind: 'added' | 'removed' | 'changed';
  readonly before?: JsonValue;
  readonly after?: JsonValue;
}
/** A key such as `toString` that only one side has must not read the inherited method of the other. */
const ownValue = (source: JsonObject, key: string): JsonValue | undefined => Object.hasOwn(source, key) ? source[key] : undefined;
/** Stable JSON Pointer changes suitable for host rendering as text, never HTML. */
export function diffDashboardDefinitions(before: DashboardDefinition, after: DashboardDefinition): readonly DashboardDifference[] {
  const changes: DashboardDifference[] = [];
  const visit = (left: JsonValue | undefined, right: JsonValue | undefined, path: string): void => {
    if (left !== undefined && right !== undefined && left !== null && right !== null && typeof left === 'object' && typeof right === 'object' && !Array.isArray(left) && !Array.isArray(right)) {
      for (const key of [...new Set([...Object.keys(left), ...Object.keys(right)])].sort()) {
        visit(ownValue(left as JsonObject, key), ownValue(right as JsonObject, key), `${path}/${pointerSegment(key)}`);
      }
      return;
    }
    if (jsonEqual(left, right)) return;
    changes.push({ path, kind: left === undefined ? 'added' : right === undefined ? 'removed' : 'changed', ...(left === undefined ? {} : { before: left }), ...(right === undefined ? {} : { after: right }) });
  };
  visit(copyDashboardJson(before), copyDashboardJson(after), '');
  return changes;
}

/**
 * Copies what a caller submits at once, so later edits of the same object are not saved. A value that
 * is refused is reported only when it is read, after the access check.
 */
function submit(input: unknown): () => JsonValue {
  try {
    const value = copyDashboardJson(input);
    return () => value;
  } catch (error) {
    return () => { throw error; };
  }
}

/** A revision picker can change while the store is reading. Follow still uses the stored publication. */
function capturePolicy(policy: DashboardUpdatePolicy): DashboardUpdatePolicy {
  return policy.mode === 'pin' ? { mode: 'pin', revision: policy.revision } : { mode: 'follow' };
}

/** Portable orchestration. Server-side adapter authorization remains the security boundary. */
export class DashboardStore {
  readonly #options: DashboardStoreOptions;
  readonly #maxHistory: number;
  constructor(options: DashboardStoreOptions) {
    this.#options = options;
    const maxHistory = options.maxHistory ?? DEFAULT_DASHBOARD_MAX_HISTORY;
    if (!Number.isSafeInteger(maxHistory) || maxHistory < 1) invalid('Invalid history retention.');
    this.#maxHistory = maxHistory;
  }
  /** Append a revision, dropping the oldest drafts beyond the bound but never a publication. */
  #appendHistory(history: readonly DashboardRevision[], publications: readonly DashboardRevision[], publishedRevision: number | undefined, entry: DashboardRevision): readonly DashboardRevision[] {
    const next = [...history, entry];
    if (next.length <= this.#maxHistory) return next;
    const pinned = new Set(publications.map(item => item.revision));
    if (publishedRevision !== undefined) pinned.add(publishedRevision);
    const cutoff = next.length - this.#maxHistory;
    return next.filter((item, index) => index >= cutoff || pinned.has(item.revision));
  }

  async #check(context: DashboardContext, operation: DashboardOperation, id?: string, metadata?: DashboardMetadata, source?: string): Promise<void> {
    identifier(context.actorId); identifier(context.tenantId); identifier(context.workspaceId);
    if (metadata !== undefined && (metadata.tenantId !== context.tenantId || metadata.workspaceId !== context.workspaceId || metadata.id !== id)) throw new DashboardError('denied', 'Dashboard access denied.');
    if (!await this.#options.authorize({ context, operation, ...(id === undefined ? {} : { id }), ...(metadata === undefined ? {} : { metadata }), ...(source === undefined ? {} : { source }) })) throw new DashboardError('denied', 'Dashboard access denied.');
  }
  /** The definition in the current catalog's terms; one that names the current catalog is left alone. */
  #migrated(input: unknown): unknown {
    const { catalog, migrateCatalog } = this.#options;
    if (!migrateCatalog) return input;
    const copy = object(copyDashboardJson(input));
    const view = copy['view'];
    const written = view !== null && typeof view === 'object' && !Array.isArray(view) ? (view as JsonObject)['catalog'] as JsonObject | undefined : undefined;
    if (written?.['id'] === catalog.id && written['version'] === catalog.version) return copy;
    try { return migrateCatalog(copy); }
    catch { return invalid('The dashboard could not be migrated to the current catalog.'); }
  }
  #definition(input: unknown, context: DashboardContext): DashboardDefinition {
    const definition = validateDashboardDefinition(this.#migrated(input), this.#options.catalog, { legacy: this.#options.legacy === true });
    for (const reference of definition.dataSources) {
      if (reference['parameters'] && !this.#options.allowSourceParameters?.(reference, context)) invalid('Data-source parameters require explicit host permission.');
    }
    return definition;
  }
  async #read(context: DashboardContext, id: string, operation: DashboardOperation): Promise<DashboardRecord> {
    identifier(id);
    await this.#check(context, operation, id);
    const raw = await this.#options.adapter.read(context, id, operation);
    if (!raw) throw new DashboardError('missing', 'Dashboard is unavailable.');
    const record = copyDashboardRecord(raw);
    await this.#check(context, operation, id, record.metadata);
    return record;
  }
  /** Metadata only, so a record too large to read in full can still be deleted. */
  async #readMetadata(context: DashboardContext, id: string, operation: DashboardOperation): Promise<DashboardMetadata> {
    identifier(id);
    await this.#check(context, operation, id);
    const raw = await this.#options.adapter.read(context, id, operation);
    if (!raw) throw new DashboardError('missing', 'Dashboard is unavailable.');
    const metadata = copyRecordMetadata(raw);
    await this.#check(context, operation, id, metadata);
    return metadata;
  }
  /** Stores a copy of `record` and returns its draft. Nothing after the swap may refuse what was stored. */
  async #save(context: DashboardContext, record: DashboardRecord, id: string, expectedRevision: number | null, operation: DashboardOperation, metadata: DashboardMetadata): Promise<DashboardDocument> {
    const next = copyDashboardRecord(record);
    await this.#write(context, next, id, expectedRevision, operation, metadata);
    return Object.freeze({ metadata: next.metadata, definition: next.definition });
  }
  async #write(context: DashboardContext, next: DashboardRecord | null, id: string, expectedRevision: number | null, operation: DashboardOperation, metadata: DashboardMetadata): Promise<void> {
    await this.#check(context, operation, id, metadata);
    if (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || expectedRevision >= Number.MAX_SAFE_INTEGER)) invalid('Invalid expected revision.');
    const result = await this.#options.adapter.compareAndSwap(context, id, expectedRevision, next, operation);
    if (!result.ok) throw new DashboardConflict(expectedRevision, next?.definition ?? null);
  }
  async create(context: DashboardContext, input: unknown): Promise<DashboardDocument> {
    const submitted = submit(input);
    await this.#check(context, 'create');
    const definition = this.#definition(submitted(), context);
    const id = identifier(this.#options.createId());
    const record: DashboardRecord = { metadata: { id, ownerId: context.actorId, tenantId: context.tenantId, workspaceId: context.workspaceId, revision: 1 }, definition, history: [{ revision: 1, definition }], publications: [] };
    return this.#save(context, record, id, null, 'create', record.metadata);
  }
  async read(context: DashboardContext, id: string): Promise<DashboardDocument> {
    const record = await this.#read(context, id, 'draft');
    return { metadata: record.metadata, definition: this.#definition(record.definition, context) };
  }
  async list(context: DashboardContext, cursor?: string): Promise<{ readonly items: readonly DashboardMetadata[]; readonly cursor?: string }> {
    await this.#check(context, 'list');
    const page = await this.#options.adapter.list(context, cursor);
    await this.#check(context, 'list');
    const checkedPage = inspect(() => {
      // A host's page may carry more, such as a total; only these two fields are read.
      const envelope = plainRecord(page, ['records', 'cursor'], true);
      if (!Object.hasOwn(envelope, 'records')) invalid('Incomplete dashboard page.');
      const rawRecords = envelope['records'];
      if (!Array.isArray(rawRecords) || Object.getPrototypeOf(rawRecords) !== Array.prototype || rawRecords.length > 10_000 || Reflect.ownKeys(rawRecords).length !== rawRecords.length + 1) {
        invalid('Invalid dashboard page records.');
      }
      const records: unknown[] = [];
      for (let index = 0; index < rawRecords.length; index++) records.push(ownDataProperty(rawRecords, String(index)));
      const nextCursor = envelope['cursor'] ?? undefined;
      if (nextCursor !== undefined && typeof nextCursor !== 'string') invalid('Invalid dashboard page cursor.');
      return { records, cursor: nextCursor };
    });
    const items: DashboardMetadata[] = [];
    for (const record of checkedPage.records) {
      // One copy is both authorized and listed, so a getter cannot show the check one record and the caller another.
      const metadata = copyRecordMetadata(record);
      try { await this.#check(context, 'read', metadata.id, metadata); items.push(metadata); }
      catch (error) { if (!(error instanceof DashboardError) || error.code !== 'denied') throw error; }
    }
    return { items, ...(checkedPage.cursor === undefined ? {} : { cursor: checkedPage.cursor }) };
  }
  async update(context: DashboardContext, id: string, expectedRevision: number, input: unknown): Promise<DashboardDocument> {
    const submitted = submit(input);
    const current = await this.#read(context, id, 'update');
    const definition = this.#definition(submitted(), context);
    if (current.metadata.revision !== expectedRevision) throw new DashboardConflict(expectedRevision, definition);
    const revision = expectedRevision + 1;
    const next = { ...current, metadata: { ...current.metadata, revision }, definition, history: this.#appendHistory(current.history, current.publications, current.metadata.publishedRevision, { revision, definition }) };
    return this.#save(context, next, id, expectedRevision, 'update', current.metadata);
  }
  async delete(context: DashboardContext, id: string, expectedRevision: number): Promise<void> {
    const metadata = await this.#readMetadata(context, id, 'delete');
    await this.#write(context, null, id, expectedRevision, 'delete', metadata);
  }
  async publish(context: DashboardContext, id: string, expectedRevision: number): Promise<DashboardDocument> {
    const current = await this.#read(context, id, 'publish');
    const definition = this.#definition(current.definition, context);
    if (current.metadata.revision !== expectedRevision) throw new DashboardConflict(expectedRevision, current.definition);
    const revision = expectedRevision + 1;
    const next: DashboardRecord = { ...current, definition, metadata: { ...current.metadata, revision, publishedRevision: revision }, history: this.#appendHistory(current.history, current.publications, revision, { revision, definition }), publications: [...current.publications, { revision, definition }] };
    return this.#save(context, next, id, expectedRevision, 'publish', current.metadata);
  }
  async resolve(context: DashboardContext, id: string, policy: DashboardUpdatePolicy = { mode: 'follow' }): Promise<DashboardResolved> {
    const selected = capturePolicy(policy);
    const record = await this.#read(context, id, 'read');
    const revision = selected.mode === 'pin' ? selected.revision : record.metadata.publishedRevision;
    const publication = record.publications.find(item => item.revision === revision);
    if (!publication) throw new DashboardError('unpublished', 'The requested publication is unavailable.');
    return { metadata: record.metadata, definition: this.#definition(publication.definition, context), selectedRevision: publication.revision };
  }
  /** Every stored draft revision. One that cannot be opened any more carries its `problem`. */
  async history(context: DashboardContext, id: string): Promise<readonly DashboardHistoryEntry[]> {
    const record = await this.#read(context, id, 'history');
    return record.history.map(({ revision, definition }) => {
      try { return { revision, definition: this.#definition(definition, context) }; }
      catch (error) {
        if (error instanceof DashboardError) return { revision, definition, problem: error.message };
        throw error;
      }
    });
  }
  /** Restoring history creates a new draft; it never mutates or silently republishes history. */
  async undo(context: DashboardContext, id: string, expectedRevision: number, targetRevision: number): Promise<DashboardDocument> {
    const record = await this.#read(context, id, 'history');
    const target = record.history.find(item => item.revision === targetRevision);
    if (!target) throw new DashboardError('missing', 'The requested revision is unavailable.');
    return this.update(context, id, expectedRevision, target.definition);
  }
  /** Rollback changes the followed publication, preserving every immutable published value. */
  async rollback(context: DashboardContext, id: string, expectedRevision: number, publishedRevision: number): Promise<DashboardDocument> {
    const current = await this.#read(context, id, 'publish');
    if (current.metadata.revision !== expectedRevision) throw new DashboardConflict(expectedRevision, current.definition);
    const publication = current.publications.find(item => item.revision === publishedRevision);
    if (!publication) throw new DashboardError('unpublished', 'The requested publication is unavailable.');
    // Followers open it under the current catalog and permissions, so it must pass them now.
    this.#definition(publication.definition, context);
    let { definition } = current;
    // The draft is stored in its current shape, as by every other write. One that cannot be opened any more does not stop a rollback.
    try { definition = this.#definition(definition, context); }
    catch (error) { if (!(error instanceof DashboardError)) throw error; }
    const revision = expectedRevision + 1;
    const next = { ...current, definition, metadata: { ...current.metadata, revision, publishedRevision }, history: this.#appendHistory(current.history, current.publications, publishedRevision, { revision, definition }) };
    return this.#save(context, next, id, expectedRevision, 'publish', current.metadata);
  }
  async fork(context: DashboardContext, id: string, policy: DashboardUpdatePolicy = { mode: 'follow' }): Promise<DashboardDocument> {
    const selected = capturePolicy(policy);
    await this.#read(context, id, 'fork');
    const original = await this.resolve(context, id, selected);
    const surfaceId = identifier(this.#options.createId());
    await this.#check(context, 'fork', id, original.metadata);
    return this.create(context, { ...original.definition, view: { ...original.definition.view, surfaceId, revision: 0 } });
  }
  /** Export requires read and export permissions; no host metadata or instance state is included. */
  async export(context: DashboardContext, id: string, policy: DashboardUpdatePolicy = { mode: 'follow' }): Promise<DashboardDefinition> {
    const selected = capturePolicy(policy);
    await this.#read(context, id, 'export');
    const resolved = await this.resolve(context, id, selected);
    await this.#check(context, 'export', id, resolved.metadata);
    return resolved.definition;
  }
  async import(context: DashboardContext, input: unknown): Promise<DashboardDocument> { return this.create(context, input); }
  async #admitInstanceState(context: DashboardContext, id: string, metadata: DashboardMetadata, input: unknown): Promise<DashboardInstanceState> {
    const state = object(copyDashboardJson(input));
    keys(state, ['version', 'values']);
    if (state['version'] !== 1) invalid('Unsupported instance-state version.');
    const values = object(state['values'] ?? null);
    for (const [key, value] of Object.entries(values)) {
      if (!this.#options.allowState?.(key, value, context)) invalid('Instance state contains a field not permitted by the host.');
    }
    await this.#check(context, 'state', id, metadata);
    return { version: 1, values };
  }
  async instanceState(context: DashboardContext, id: string, input: unknown): Promise<DashboardInstanceState> {
    const submitted = submit(input);
    const record = await this.#read(context, id, 'state');
    return this.#admitInstanceState(context, id, record.metadata, submitted());
  }
  /** Save admitted UI state separately from the shared definition and its publication history. */
  async saveState(context: DashboardContext, id: string, instanceId: string, expectedRevision: number | null, input: unknown): Promise<DashboardSavedInstance> {
    identifier(instanceId);
    if (expectedRevision !== null && (!Number.isSafeInteger(expectedRevision) || expectedRevision < 1 || expectedRevision >= Number.MAX_SAFE_INTEGER)) invalid('Invalid instance revision.');
    const submitted = submit(input);
    const record = await this.#read(context, id, 'state');
    const state = await this.#admitInstanceState(context, id, record.metadata, submitted());
    const adapter = this.#options.adapter;
    if (!adapter.compareAndSwapInstance) invalid('The host has not configured instance-state persistence.');
    const next: DashboardSavedInstance = { revision: (expectedRevision ?? 0) + 1, state };
    await this.#check(context, 'state', id, record.metadata);
    const result = await adapter.compareAndSwapInstance(context, id, instanceId, expectedRevision, next);
    if (!result.ok) throw new DashboardError('conflict', 'The instance state changed. Reload it before saving.');
    return next;
  }
  async loadState(context: DashboardContext, id: string, instanceId: string): Promise<DashboardSavedInstance | undefined> {
    identifier(instanceId);
    const record = await this.#read(context, id, 'state');
    const adapter = this.#options.adapter;
    if (!adapter.readInstance) invalid('The host has not configured instance-state persistence.');
    const saved = await adapter.readInstance(context, id, instanceId);
    await this.#check(context, 'state', id, record.metadata);
    if (!saved) return undefined;
    const savedRecord = inspect(() => plainRecord(saved, ['revision', 'state']));
    if (!Object.hasOwn(savedRecord, 'revision') || !Object.hasOwn(savedRecord, 'state')) invalid('Incomplete saved instance.');
    const revision = savedRecord['revision'];
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 1) invalid('Invalid saved instance revision.');
    return { revision, state: await this.#admitInstanceState(context, id, record.metadata, savedRecord['state']) };
  }
  /** Invoke registered host data code with the current viewer, never stored executable code. */
  async data<T>(context: DashboardContext, id: string, referenceId: string, resolve: (reference: DashboardDataReference, context: DashboardContext) => Promise<T>, policy: DashboardUpdatePolicy = { mode: 'follow' }): Promise<T> {
    const record = await this.resolve(context, id, policy);
    const reference = record.definition.dataSources.find(item => item.id === referenceId);
    if (!reference) throw new DashboardError('missing', 'The data-source reference is unavailable.');
    await this.#check(context, 'data', id, record.metadata, reference['source']);
    const result = await resolve(reference, context);
    await this.#check(context, 'data', id, record.metadata, reference['source']);
    return result;
  }
}
