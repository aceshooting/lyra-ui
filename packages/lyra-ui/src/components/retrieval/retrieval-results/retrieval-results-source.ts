import type { RetrievalChunk } from '../../../ai/types.js';
import type { LyraPageResult, LyraPageSource, LyraSourceRecord } from '../../../data-sources.js';
import { readOwnDataValue } from '../../../internal/data-descriptors.js';
import { readOwnSourceField } from '../../../internal/source-page-controller.js';
import { sourcePageStart } from '../../../internal/source-paging.js';
import { projectRetrievalChunk } from './retrieval-results-model.js';

/** Copies a provider record into a checked chunk; a malformed or oversized one throws. */
export function projectSourceChunk(record: LyraSourceRecord<unknown>, isCurrent: () => boolean): LyraSourceRecord<RetrievalChunk> {
  let units = 0;
  // An accessor-backed field fails the record closed instead of reading as absent.
  const read = (input: object, key: string): unknown => readOwnSourceField(input, key, isCurrent);
  const fields = (input: unknown, keys: readonly string[]): Record<string, unknown> => {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('Invalid source chunk');
    const copy: Record<string, unknown> = {};
    for (const key of keys) {
      const value = read(input, key);
      if (typeof value === 'string') {
        units += value.length;
        if (value.length > 65_536 || units > 65_536) throw new RangeError('Source chunk text too large');
      }
      if (value !== undefined) copy[key] = value;
    }
    return copy;
  };
  const raw = fields(record.value, ['id', 'text', 'score', 'metadata', 'rank', 'queryId', 'stage', 'traceId', 'scores']);
  raw['source'] = fields(read(record.value as object, 'source'), ['id', 'name', 'mimeType', 'uri', 'version']);
  const locator = read(record.value as object, 'locator');
  if (locator !== undefined) {
    const projected = fields(locator, ['kind', 'page', 'quote', 'prefix', 'suffix', 'id', 'start', 'end', 'sheet', 'range', 'cfi']);
    for (const key of ['kind', 'quote', 'prefix', 'suffix', 'id', 'sheet', 'range', 'cfi']) {
      if (projected[key] !== undefined && typeof projected[key] !== 'string') throw new TypeError('Invalid source locator text');
    }
    for (const key of ['page', 'start', 'end']) {
      if (projected[key] !== undefined && (typeof projected[key] !== 'number' || !Number.isFinite(projected[key]))) throw new TypeError('Invalid source locator number');
    }
    const rect = read(locator as object, 'rect');
    if (rect !== undefined) {
      const coordinates = fields(rect, ['x', 'y', 'width', 'height']);
      for (const key of ['x', 'y', 'width', 'height']) {
        if (typeof coordinates[key] !== 'number' || !Number.isFinite(coordinates[key])) throw new TypeError('Invalid source locator rectangle');
      }
      projected['rect'] = coordinates;
    }
    const path = read(locator as object, 'path');
    if (path !== undefined) {
      if (!Array.isArray(path)) throw new TypeError('Invalid source locator path');
      const length = read(path, 'length');
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0 || length > 500) throw new RangeError('Source locator path too large');
      projected['path'] = Array.from({ length }, (_, index) => {
        const value = read(path, String(index));
        if (typeof value !== 'string' && typeof value !== 'number') throw new TypeError('Invalid source locator path');
        if (typeof value === 'string') { units += value.length; if (units > 65_536) throw new RangeError('Source chunk text too large'); }
        return value;
      });
    }
    raw['locator'] = projected;
  }
  const scores = raw['scores'];
  if (scores && typeof scores === 'object' && !Array.isArray(scores)) raw['scores'] = fields(scores, ['dense', 'sparse', 'rerank', 'final']);
  const value = projectRetrievalChunk(raw);
  if (!isCurrent()) throw new Error('Obsolete source chunk');
  if (!value) throw new TypeError('Invalid source chunk');
  return { key: record.key, order: record.order, value };
}

/** Throws unless the page has canonical identities and groups that cover each of its rows. */
export function validateSourcePage(
  result: LyraPageResult<RetrievalChunk>,
  query: { readonly withoutDedupe: boolean; readonly grouping: string },
  pageNumber: number,
  pageSize: number,
): void {
  if (!query.withoutDedupe && result.rows.some(record => record.key !== record.value.id)) throw new TypeError('Invalid canonical source identity');
  if (query.grouping === 'none') { if (result.groups?.length) throw new TypeError('Unexpected source groups'); return; }
  if (!result.groups) throw new TypeError('Missing source groups');
  if (!result.rows.length) return;
  // The page the provider answered, which an out-of-range retry moves before it is published.
  const start = sourcePageStart(pageNumber, pageSize);
  const end = start + result.rows.length;
  let covered = start; let previousEnd = -1;
  for (const group of result.groups) {
    if (group.startIndex < previousEnd || Math.max(start, group.startIndex) !== covered) throw new TypeError('Invalid source group coverage');
    previousEnd = group.startIndex + group.itemCount;
    covered = Math.min(end, previousEnd);
  }
  if (covered !== end) throw new TypeError('Incomplete source groups');
}

/** The provider of a results list, whose lookups must answer with canonical identities. */
export function canonicalSource<Query>(source: LyraPageSource<RetrievalChunk, Query>): LyraPageSource<RetrievalChunk, Query> {
  if (!source || typeof source.query !== 'function' || typeof source.lookup !== 'function' || typeof source.locate !== 'function') throw new TypeError('Invalid source');
  return {
    revision: source.revision,
    query: request => source.query(request),
    locate: (key, query, context) => source.locate(key, query, context),
    lookup: async (keys, context) => {
      const records = await source.lookup(keys, context);
      if (!Array.isArray(records) || records.length > 500) throw new TypeError('Invalid canonical lookup');
      for (let index = 0; index < records.length; index++) {
        const record = readOwnDataValue(records, String(index));
        const key = readOwnDataValue(record as object, 'key');
        const value = readOwnDataValue(record as object, 'value');
        if (key !== readOwnDataValue(value as object, 'id')) throw new TypeError('Invalid canonical lookup identity');
      }
      return records;
    },
  };
}
