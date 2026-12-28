import type { LyraPageSource, LyraCursorSource, LyraSourceRecord } from '../../../data-sources.js';
import { literalSetConverter } from '../../../internal/converters.js';
import { readDateEpochMs } from '../../../internal/dom-guards.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { cursorQueryText } from './document-library-cursor.js';
import type { LibraryDocument, LibraryDocumentFreshness, LibraryDocumentSortKey } from './document-library-types.js';
export type { LibraryDocument, LibraryDocumentFreshness } from './document-library-types.js';
import type { LyraEventDetailSnapshot } from '../../../internal/lyra-element.js';
import {
  getOwnDataDescriptor,
  readOwnArrayLength,
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
} from '../../../internal/data-descriptors.js';
import type { TableSortDirection } from '../table/table.class.js';

export const DOCUMENT_LIBRARY_SORT_KEY = literalSetConverter<LibraryDocumentSortKey>(
  ['name', 'version', 'owner', 'freshness', 'updatedAt'],
  'name',
);

export const DOCUMENT_LIBRARY_SORT_DIR = literalSetConverter<TableSortDirection>(
  ['asc', 'desc'],
  'asc',
);

/** Full-source document query; tags use AND semantics and filter receives folded search text. */
export interface DocumentLibrarySourceQuery {
  readonly searchTerm: string;
  readonly tagFilter: readonly string[];
  readonly sortKey: LibraryDocumentSortKey;
  readonly sortDir: 'asc' | 'desc';
  /** The host's `filter` override, or `undefined` for the default match. */
  readonly filter: ((document: LibraryDocument, query: string) => boolean) | undefined;
}
export type DocumentLibrarySource = LyraPageSource<LibraryDocument, DocumentLibrarySourceQuery>;
/** Unknown-total document batches; the provider owns the complete query. */
export type DocumentLibraryCursorSource = LyraCursorSource<LibraryDocument, DocumentLibrarySourceQuery>;
export interface DocumentLibraryQueryChangeDetail {
  /** The search text. */
  readonly query: string;
  /** @deprecated Use `query`. */
  readonly searchTerm: string;
  readonly tags: readonly string[];
}

export interface DocumentLibraryFilterChangeDetail {
  /** The search text. */
  readonly query: string;
  /** @deprecated Use `query`. */
  readonly searchTerm: string;
  readonly tags: readonly string[];
  readonly matchCount: number;
}
export interface DocumentLibrarySortRequestDetail {
  readonly phase: 'request';
  readonly sortKey: LibraryDocumentSortKey;
  readonly sortDir: TableSortDirection;
}
export interface DocumentLibrarySortCommitDetail {
  readonly phase: 'commit';
  readonly sortKey: LibraryDocumentSortKey;
  readonly sortDir: TableSortDirection;
}
/** Canonical request/commit sort transaction detail. */
export type DocumentLibrarySortDetail =
  | DocumentLibrarySortRequestDetail
  | DocumentLibrarySortCommitDetail;
export interface DocumentLibrarySelectionChangeDetail {
  readonly selectedRowKeys?: readonly string[];
  readonly documentIds: readonly string[];
}
export interface DocumentLibraryOpenDetail {
  readonly documentId: string;
}

export interface LyraDocumentLibraryEventMap {
  'lr-query-change': CustomEvent<LyraEventDetailSnapshot<DocumentLibraryQueryChangeDetail>>;
  'lr-filter-change': CustomEvent<LyraEventDetailSnapshot<DocumentLibraryFilterChangeDetail>>;
  'lr-sort-request': CustomEvent<DocumentLibrarySortRequestDetail>;
  'lr-sort': CustomEvent<DocumentLibrarySortCommitDetail>;
  'lr-selection-change': CustomEvent<LyraEventDetailSnapshot<DocumentLibrarySelectionChangeDetail>>;
  'lr-open': CustomEvent<DocumentLibraryOpenDetail>;
  /** Cancelable retry proposal. The default action clears the parent and nested table error. */
  'lr-retry-request': CustomEvent<null>;
}

export function cursorQuery(value: DocumentLibrarySourceQuery, current: () => boolean): DocumentLibrarySourceQuery {
  const { searchTerm, tagFilter } = cursorQueryText(value.searchTerm, value.tagFilter, current);
  if (!['name', 'version', 'owner', 'freshness', 'updatedAt'].includes(value.sortKey) ||
    (value.sortDir !== 'asc' && value.sortDir !== 'desc') || (value.filter !== undefined && typeof value.filter !== 'function')) throw new TypeError('Invalid cursor query');
  return Object.freeze({ searchTerm, tagFilter, sortKey: value.sortKey, sortDir: value.sortDir, filter: value.filter });
}

export const FRESHNESS_RANK: Record<LibraryDocumentFreshness, number> = {
  fresh: 0,
  aging: 1,
  stale: 2,
};
export const MAX_LIBRARY_COLLECTION_ENTRIES = 10_000;
export const MAX_TAG_FACETS = 500;

/** Whether a provider still accepts these ids: their text shares one budget. */
export function fitsSelectionText(ids: readonly string[]): boolean {
  return ids.reduce((units, id) => units + id.length, 0) <= 2_000_000;
}
export const documentKey = (document: LibraryDocument): string => document.id;
const INVALID_DOCUMENT_DATE = Symbol('invalid-document-date');
export const FRESHNESS_TONE: Record<
  LibraryDocumentFreshness,
  'success' | 'warning' | 'danger'
> = {
  fresh: 'success',
  aging: 'warning',
  stale: 'danger',
};

function projectLibraryStringArray(value: unknown): readonly string[] | undefined {
  try {
    if (!Array.isArray(value)) return undefined;
    const length = readOwnArrayLength(value);
    if (length === undefined) return undefined;
    const limit = Math.min(length, MAX_LIBRARY_COLLECTION_ENTRIES);
    const tags: string[] = new Array(limit);
    for (let index = 0; index < limit; index += 1) {
      const entry = getOwnDataDescriptor(value, index);
      if (
        entry === MISSING_OWN_DATA_DESCRIPTOR ||
        entry === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof entry.value !== 'string'
      )
        return undefined;
      tags[index] = entry.value;
    }
    return Object.freeze(tags);
  } catch {
    return undefined;
  }
}

function projectLibraryDate(value: unknown): Date | string | typeof INVALID_DOCUMENT_DATE {
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return new Date(value);
  const epoch = readDateEpochMs(value);
  return epoch === undefined ? INVALID_DOCUMENT_DATE : new Date(epoch);
}

function projectLibraryDocument(candidate: unknown): LibraryDocument | undefined {
  try {
    if (
      candidate === null ||
      typeof candidate !== 'object' ||
      Array.isArray(candidate)
    )
      return undefined;
    const id = getOwnDataDescriptor(candidate, 'id');
    if (
      id === MISSING_OWN_DATA_DESCRIPTOR ||
      id === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof id.value !== 'string' ||
      id.value.trim().length === 0
    )
      return undefined;
    const name = getOwnDataDescriptor(candidate, 'name');
    if (
      name === MISSING_OWN_DATA_DESCRIPTOR ||
      name === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof name.value !== 'string'
    )
      return undefined;

    const mimeType = getOwnDataDescriptor(candidate, 'mimeType');
    const uri = getOwnDataDescriptor(candidate, 'uri');
    const version = getOwnDataDescriptor(candidate, 'version');
    const tags = getOwnDataDescriptor(candidate, 'tags');
    const owner = getOwnDataDescriptor(candidate, 'owner');
    const updatedAt = getOwnDataDescriptor(candidate, 'updatedAt');
    const freshness = getOwnDataDescriptor(candidate, 'freshness');
    if (
      mimeType === UNSAFE_OWN_DATA_DESCRIPTOR ||
      uri === UNSAFE_OWN_DATA_DESCRIPTOR ||
      version === UNSAFE_OWN_DATA_DESCRIPTOR ||
      tags === UNSAFE_OWN_DATA_DESCRIPTOR ||
      owner === UNSAFE_OWN_DATA_DESCRIPTOR ||
      updatedAt === UNSAFE_OWN_DATA_DESCRIPTOR ||
      freshness === UNSAFE_OWN_DATA_DESCRIPTOR
    )
      return undefined;

    const mimeTypeValue = mimeType === MISSING_OWN_DATA_DESCRIPTOR ? undefined : mimeType.value;
    const uriValue = uri === MISSING_OWN_DATA_DESCRIPTOR ? undefined : uri.value;
    const versionValue = version === MISSING_OWN_DATA_DESCRIPTOR ? undefined : version.value;
    const ownerValue = owner === MISSING_OWN_DATA_DESCRIPTOR ? undefined : owner.value;
    const freshnessValue = freshness === MISSING_OWN_DATA_DESCRIPTOR ? undefined : freshness.value;
    if (
      (mimeTypeValue !== undefined && typeof mimeTypeValue !== 'string') ||
      (uriValue !== undefined && typeof uriValue !== 'string') ||
      (versionValue !== undefined && typeof versionValue !== 'string') ||
      (ownerValue !== undefined && typeof ownerValue !== 'string') ||
      (freshnessValue !== undefined &&
        freshnessValue !== 'fresh' &&
        freshnessValue !== 'aging' &&
        freshnessValue !== 'stale')
    )
      return undefined;

    const tagsValue = tags === MISSING_OWN_DATA_DESCRIPTOR ? undefined : tags.value;
    const tagValues = tagsValue === undefined ? undefined : projectLibraryStringArray(tagsValue);
    if (tagsValue !== undefined && !tagValues) return undefined;
    const updatedAtValue = updatedAt === MISSING_OWN_DATA_DESCRIPTOR || updatedAt.value === undefined
      ? undefined
      : projectLibraryDate(updatedAt.value);
    if (updatedAtValue === INVALID_DOCUMENT_DATE) return undefined;

    const doc: {
      id: string;
      name: string;
      mimeType?: string;
      uri?: string;
      version?: string;
      tags?: readonly string[];
      owner?: string;
      updatedAt?: Date | string;
      freshness?: LibraryDocumentFreshness;
    } = { id: id.value, name: name.value };
    if (mimeTypeValue !== undefined) doc.mimeType = mimeTypeValue;
    if (uriValue !== undefined) doc.uri = uriValue;
    if (versionValue !== undefined) doc.version = versionValue;
    if (tagValues !== undefined) doc.tags = tagValues;
    if (ownerValue !== undefined) doc.owner = ownerValue;
    if (updatedAtValue !== undefined) doc.updatedAt = updatedAtValue;
    if (freshnessValue !== undefined) doc.freshness = freshnessValue;
    return Object.freeze(doc);
  } catch {
    return undefined;
  }
}

/** Validates and projects one provider record value under a caller-supplied liveness guard. */
export function projectSourceValue(
  key: string,
  raw: unknown,
  isCurrent: () => boolean,
): { value: LibraryDocument; textUnits: number } {
  const assertCurrent = (): void => {
    if (!isCurrent()) throw new TypeError('Obsolete source record');
  };
  const descriptorOf = (target: object, prop: PropertyKey) => {
    assertCurrent();
    const descriptor = getOwnDataDescriptor(target, prop);
    assertCurrent();
    return descriptor;
  };
  assertCurrent();
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw))
    throw new TypeError('Invalid source document');
  const snapshot: Record<string, unknown> = {};
  for (const field of ['id', 'name', 'mimeType', 'uri', 'version', 'tags', 'owner', 'updatedAt', 'freshness']) {
    const descriptor = descriptorOf(raw, field);
    if (descriptor === UNSAFE_OWN_DATA_DESCRIPTOR) throw new TypeError('Invalid source document');
    if (descriptor !== MISSING_OWN_DATA_DESCRIPTOR) snapshot[field] = descriptor.value;
  }
  if (snapshot['tags'] !== undefined) {
    if (!Array.isArray(snapshot['tags'])) throw new TypeError('Invalid source document tags');
    const rawTags = snapshot['tags'];
    const length = descriptorOf(rawTags, 'length');
    if (
      length === MISSING_OWN_DATA_DESCRIPTOR ||
      length === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof length.value !== 'number' ||
      !Number.isSafeInteger(length.value) ||
      length.value < 0 ||
      length.value > MAX_TAG_FACETS
    )
      throw new RangeError('Invalid source document tags');
    const tags: string[] = [];
    for (let index = 0; index < length.value; index += 1) {
      const descriptor = descriptorOf(rawTags, String(index));
      if (
        descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
        descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
        typeof descriptor.value !== 'string'
      )
        throw new TypeError('Invalid source document tag');
      tags.push(descriptor.value);
    }
    snapshot['tags'] = tags;
  }
  const value = projectLibraryDocument(snapshot);
  assertCurrent();
  if (!value || value.id !== key || (value.tags?.length ?? 0) > MAX_TAG_FACETS)
    throw new TypeError('Invalid source document');
  let units = 0;
  for (const text of [
    value.id,
    value.name,
    value.owner,
    value.mimeType,
    value.uri,
    value.version,
    typeof value.updatedAt === 'string' ? value.updatedAt : undefined,
    ...(value.tags ?? []),
  ]) {
    if (text !== undefined) {
      units += text.length;
      if (text.length > 65_536 || units > 65_536) throw new RangeError('Source document too large');
    }
  }
  assertCurrent();
  return { value, textUnits: units };
}

export function projectSourceDocument(
  record: LyraSourceRecord<unknown>,
  isCurrent: () => boolean,
): LyraSourceRecord<LibraryDocument> {
  const projected = projectSourceValue(record.key, record.value, isCurrent);
  return { key: record.key, order: record.order, value: projected.value };
}

/** Snapshots at most `documentLimit` own document entries, deduplicating by first-wins `id`. */
export function snapshotLibraryDocuments(
  documents: unknown,
  documentLimit: number,
): { rows: readonly LibraryDocument[]; omitted: number } {
  const rows: LibraryDocument[] = [];
  const seen = new Set<string>();
  let length = 0;
  try {
    if (Array.isArray(documents)) length = readOwnArrayLength(documents) ?? 0;
    const limit = Math.min(length, documentLimit);
    for (let index = 0; index < limit; index += 1) {
      const entry = getOwnDataDescriptor(documents as object, index);
      if (entry === MISSING_OWN_DATA_DESCRIPTOR || entry === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
      const document = projectLibraryDocument(entry.value);
      if (!document || seen.has(document.id)) continue;
      seen.add(document.id);
      rows.push(document);
    }
  } catch {
    // Revoked arrays cannot supply a length.
  }
  return { rows: Object.freeze(rows), omitted: length - rows.length };
}

/** At most the first 10,000 unique string ids, skipping non-string, sparse, and accessor entries. */
export function snapshotLibraryIds(ids: unknown): readonly string[] {
  const snapshot: string[] = [];
  const seen = new Set<string>();
  if (!isRuntimeArray(ids)) return Object.freeze(snapshot);
  const length = readOwnArrayLength(ids);
  if (length === undefined) return Object.freeze(snapshot);
  const limit = Math.min(length, MAX_LIBRARY_COLLECTION_ENTRIES * 2);
  for (let index = 0; index < limit; index += 1) {
    const entry = getOwnDataDescriptor(ids, index);
    if (
      entry === MISSING_OWN_DATA_DESCRIPTOR ||
      entry === UNSAFE_OWN_DATA_DESCRIPTOR ||
      typeof entry.value !== 'string' ||
      seen.has(entry.value)
    )
      continue;
    seen.add(entry.value);
    snapshot.push(entry.value);
    if (snapshot.length >= MAX_LIBRARY_COLLECTION_ENTRIES) break;
  }
  return Object.freeze(snapshot);
}

