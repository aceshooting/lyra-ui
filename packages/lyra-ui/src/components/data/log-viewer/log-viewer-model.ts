import type { LyraCopyErrorReason } from '../../../internal/clipboard.js';
import { getCollectionDateTime } from '../../../internal/collection-snapshot.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  isPlainDataRecord,
  readOwnDataValue,
} from '../../../internal/data-descriptors.js';
import { getDateTimeFormat } from '../../../internal/intl-cache.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';

export const LOG_LEVELS = Object.freeze([
  'trace',
  'debug',
  'info',
  'warn',
  'error',
  'fatal',
] as const);

export type LyraLogLevel = (typeof LOG_LEVELS)[number];

export interface LyraLogEntry {
  readonly id?: string;
  readonly timestamp?: string | number | Date;
  /** Severity. An entry without a recognized level is shown, copied and exported without one. */
  readonly level?: LyraLogLevel;
  readonly source?: string;
  readonly message: string;
  /** Short remark shown in the row itself, such as `2 fields withheld`. */
  readonly note?: string;
  readonly fields?: Readonly<Record<string, unknown>>;
}

/** What a row's timestamp shows: the time of day, or the date as well. */
export type LyraLogTimestampFormat = 'time' | 'datetime';

export interface LyraLogSelectDetail {
  readonly entry: LyraLogEntry;
  readonly index: number;
  readonly expanded: boolean;
}

export interface LyraLogFollowChangeDetail {
  readonly following: boolean;
}

export interface LyraLogFilterChangeDetail {
  readonly levels: readonly LyraLogLevel[];
  readonly search: string;
  readonly regex: boolean;
  readonly regexError: boolean;
  readonly matchCount: number;
  readonly filteredCount: number;
}

export interface LyraLogCopyDetail {
  readonly ok: boolean;
  readonly entry: LyraLogEntry;
  readonly text: string;
  readonly reason?: LyraCopyErrorReason;
}

export interface LyraLogExportDetail {
  readonly format: 'jsonl';
  readonly count: number;
  readonly content: string;
}

export interface LyraLogViewerEventMap {
  'lr-log-select': CustomEvent<LyraLogSelectDetail>;
  'lr-follow-change': CustomEvent<LyraLogFollowChangeDetail>;
  'lr-filter-change': CustomEvent<LyraLogFilterChangeDetail>;
  'lr-log-copy': CustomEvent<LyraLogCopyDetail>;
  'lr-log-export': CustomEvent<LyraLogExportDetail>;
}

export interface NormalizedLogRecord {
  readonly key: string;
  readonly sequence: number;
  readonly entry: LyraLogEntry;
  readonly level: LyraLogLevel | undefined;
  readonly timestampMs: number | undefined;
  readonly rawTimestamp: string | undefined;
  readonly source: string | undefined;
  readonly message: string;
  readonly note: string | undefined;
  readonly fields: Readonly<Record<string, unknown>> | undefined;
  readonly hasFields: boolean;
}

export interface CompiledLogMatcher {
  readonly query: string;
  readonly regex: boolean;
  readonly regexError: boolean;
  readonly pattern: RegExp | null;
  readonly testPattern: RegExp | null;
  readonly literalLower: string;
  readonly active: boolean;
}

export interface TextMatchRange {
  readonly start: number;
  readonly end: number;
}

type LogFieldValueKind =
  | 'string'
  | 'number'
  | 'boolean'
  | 'null'
  | 'undefined'
  | 'date'
  | 'object'
  | 'array'
  | 'circular'
  | 'truncated';

interface LogFieldRow {
  readonly key: string;
  readonly path: string;
  readonly depth: number;
  readonly valueText: string;
  readonly valueKind: LogFieldValueKind;
  /** Characters shown and present, when a string was cut. */
  readonly cut?: { readonly shown: number; readonly total: number };
}

export interface ExtractedFieldTree {
  readonly rows: readonly LogFieldRow[];
  readonly truncated: boolean;
}

export const DEFAULT_MAX_ENTRIES = 10_000;
export const MAX_RETAINED_ENTRIES = 10_000;
export const SNAPSHOT_NODE_CEILING = MAX_RETAINED_ENTRIES * 16;
export const SNAPSHOT_DEPTH_LIMIT = 16;
const MAX_REGEX_PATTERN_LENGTH = 256;
/** @internal */
export const MAX_MATCHES_PER_LINE = 64;
const MAX_SEARCH_LINE_LENGTH = 4_096;
export const DEFAULT_MAX_FIELD_DEPTH = 6;
export const DEFAULT_MAX_FIELD_ROWS = 200;
export const MAX_FIELD_ROWS = 5_000;
export const DEFAULT_MAX_FIELD_LENGTH = 2_000;
export const MAX_FIELD_LENGTH = 100_000;
const MAX_QUANTIFIER_BOUND = 100;
const MAX_UNBOUNDED_QUANTIFIERS = 1;
const MAX_BOUNDED_QUANTIFIER_CHOICES = 10_000;
const MAX_JSON_DEPTH = 12;

const LOG_LEVEL_SET: ReadonlySet<string> = new Set(LOG_LEVELS);

export type LogViewerStringKey =
  | 'logViewerLabel'
  | 'logViewerToolbar'
  | 'logViewerEntries'
  | 'logViewerSearchPlaceholder'
  | 'logViewerRegex'
  | 'logViewerRegexInvalid'
  | 'logViewerLevelFilters'
  | 'logViewerLevelTrace'
  | 'logViewerLevelDebug'
  | 'logViewerLevelInfo'
  | 'logViewerLevelWarn'
  | 'logViewerLevelError'
  | 'logViewerLevelFatal'
  | 'logViewerWrap'
  | 'logViewerFollow'
  | 'logViewerFollowPaused'
  | 'logViewerFollowResumed'
  | 'logViewerExport'
  | 'logViewerEmpty'
  | 'logViewerNoMatches'
  | 'logViewerPreviousMatch'
  | 'logViewerNextMatch'
  | 'logViewerCopyEntry'
  | 'logViewerFieldKey'
  | 'logViewerFieldValue'
  | 'logViewerFieldsTruncated'
  | 'logViewerValueTruncated'
  | 'logViewerCircular'
  | 'logViewerLimit'
  | 'logViewerEntryDetails'
  | 'logViewerDetailExpanded'
  | 'logViewerDetailCollapsed';

/** Creates a zero-initialized count map across all six log severity levels. */
export function createLevelCounts(): Record<LyraLogLevel, number> {
  return { trace: 0, debug: 0, info: 0, warn: 0, error: 0, fatal: 0 };
}

/** Normalizes caller-supplied level filters into a canonical deduplicated readonly list. */
export function normalizeLogLevels(raw: unknown): readonly LyraLogLevel[] {
  if (!isRuntimeArray(raw)) return Object.freeze([]);
  const seen = new Set<LyraLogLevel>();
  for (let index = 0; index < raw.length; index += 1) {
    const value: unknown = raw[index];
    if (typeof value === 'string' && LOG_LEVEL_SET.has(value)) {
      seen.add(value as LyraLogLevel);
    }
  }
  const ordered = LOG_LEVELS.filter((level) => seen.has(level));
  return Object.freeze(ordered);
}

function hasOwnEnumerableDataProperty(record: object): boolean {
  for (const key in record) {
    const desc = getOwnDataDescriptor(record, key);
    if (desc !== MISSING_OWN_DATA_DESCRIPTOR && desc !== UNSAFE_OWN_DATA_DESCRIPTOR && desc.enumerable) {
      return true;
    }
  }
  return false;
}

const MAX_DATE_EPOCH_MS = 8.64e15;

function isValidEpochMs(value: number): boolean {
  return Number.isFinite(value) && Math.abs(value) <= MAX_DATE_EPOCH_MS;
}

/** Normalizes one already-snapshotted log entry candidate into a frozen internal record. */
export function normalizeLogEntry(raw: unknown, sequence: number): NormalizedLogRecord | null {
  if (!isPlainDataRecord(raw)) return null;
  const rawMessage = readOwnDataValue(raw, 'message');
  if (typeof rawMessage !== 'string') return null;

  const rawId = readOwnDataValue(raw, 'id');
  const id = typeof rawId === 'string' && rawId.trim().length > 0 ? rawId : undefined;

  const rawLevel = readOwnDataValue(raw, 'level');
  const level =
    typeof rawLevel === 'string' && LOG_LEVEL_SET.has(rawLevel) ? (rawLevel as LyraLogLevel) : undefined;

  const rawSource = readOwnDataValue(raw, 'source');
  const source = typeof rawSource === 'string' && rawSource.length > 0 ? rawSource : undefined;

  const rawNote = readOwnDataValue(raw, 'note');
  const note = typeof rawNote === 'string' && rawNote.trim().length > 0 ? rawNote.trim() : undefined;

  const rawTs = readOwnDataValue(raw, 'timestamp');
  let timestampMs: number | undefined;
  let rawTimestamp: string | undefined;
  let timestampValue: string | number | Date | undefined;
  if (typeof rawTs === 'number' && isValidEpochMs(rawTs)) {
    timestampMs = rawTs;
    timestampValue = rawTs;
  } else if (typeof rawTs === 'string' && rawTs.trim().length > 0) {
    rawTimestamp = rawTs;
    timestampValue = rawTs;
    const parsed = Date.parse(rawTs);
    if (isValidEpochMs(parsed)) timestampMs = parsed;
  } else if (rawTs !== null && typeof rawTs === 'object') {
    const time = getCollectionDateTime(rawTs);
    if (time !== undefined && isValidEpochMs(time)) {
      timestampMs = time;
      timestampValue = rawTs as Date;
    }
  }

  const rawFields = readOwnDataValue(raw, 'fields');
  const fields =
    rawFields !== null && typeof rawFields === 'object' && isPlainDataRecord(rawFields)
      ? (rawFields as Readonly<Record<string, unknown>>)
      : undefined;
  const hasFields = fields !== undefined && hasOwnEnumerableDataProperty(fields);

  const entryObj: Record<string, unknown> = { message: rawMessage };
  if (level !== undefined) entryObj['level'] = level;
  if (id !== undefined) entryObj['id'] = id;
  if (timestampValue !== undefined) entryObj['timestamp'] = timestampValue;
  if (source !== undefined) entryObj['source'] = source;
  if (note !== undefined) entryObj['note'] = note;
  if (fields !== undefined) entryObj['fields'] = fields;
  const entry = Object.freeze(entryObj) as unknown as LyraLogEntry;

  return Object.freeze({
    key: `log-${sequence}`,
    sequence,
    entry,
    level,
    timestampMs,
    rawTimestamp,
    source,
    message: rawMessage,
    note,
    fields,
    hasFields,
  });
}

interface GroupFrame {
  hasQuantifier: boolean;
  hasAlternation: boolean;
  hasNestedGroup: boolean;
}

interface QuantifierToken {
  readonly endIndex: number;
  readonly repeats: boolean;
  readonly unbounded: boolean;
  readonly huge: boolean;
  readonly choices: number;
}

function readQuantifier(pattern: string, index: number): QuantifierToken | null {
  const ch = pattern[index];
  if (ch === '*' || ch === '+') {
    const lazy = pattern[index + 1] === '?';
    return {
      endIndex: index + (lazy ? 1 : 0),
      repeats: true,
      unbounded: true,
      huge: false,
      choices: 1,
    };
  }
  if (ch === '?') {
    const lazy = pattern[index + 1] === '?';
    return {
      endIndex: index + (lazy ? 1 : 0),
      repeats: false,
      unbounded: false,
      huge: false,
      choices: 2,
    };
  }
  if (ch === '{') {
    const close = pattern.indexOf('}', index + 1);
    if (close > index + 1) {
      const body = pattern.slice(index + 1, close);
      const match = /^(\d+)(?:,(\d*))?$/.exec(body);
      if (match) {
        const min = Number(match[1]);
        const hasComma = match[2] !== undefined;
        const max = hasComma ? (match[2] === '' ? Number.POSITIVE_INFINITY : Number(match[2])) : min;
        const lazy = pattern[close + 1] === '?';
        const unbounded = !Number.isFinite(max);
        return {
          endIndex: close + (lazy ? 1 : 0),
          repeats: max > 1,
          unbounded,
          huge: min > MAX_QUANTIFIER_BOUND || (Number.isFinite(max) && max > MAX_QUANTIFIER_BOUND),
          choices: unbounded ? 1 : Math.max(1, max - min + 1),
        };
      }
    }
  }
  return null;
}

/**
 * Linear-time static validator rejecting regex patterns with catastrophic backtracking (ReDoS)
 * structures, lookarounds, backreferences, excessive quantifier bounds, or overlong patterns.
 * @internal
 */
export function isSafeRegexPattern(pattern: string): boolean {
  if (pattern.length === 0 || pattern.length > MAX_REGEX_PATTERN_LENGTH) return false;
  const stack: GroupFrame[] = [];
  let inCharClass = false;
  let lastAtomWasGroup = false;
  let lastClosedGroup: GroupFrame | null = null;
  let unboundedCount = 0;
  let boundedChoices = 1;

  for (let index = 0; index < pattern.length; index += 1) {
    const ch = pattern[index]!;
    if (ch === '\\') {
      const next = pattern[index + 1];
      if (next === undefined) return false;
      if (!inCharClass && ((next >= '1' && next <= '9') || next === 'k')) return false;
      index += 1;
      lastAtomWasGroup = false;
      lastClosedGroup = null;
      continue;
    }
    if (inCharClass) {
      if (ch === ']') {
        inCharClass = false;
        lastAtomWasGroup = false;
        lastClosedGroup = null;
      }
      continue;
    }
    if (ch === '[') {
      inCharClass = true;
      lastAtomWasGroup = false;
      lastClosedGroup = null;
      continue;
    }
    if (ch === '(') {
      if (pattern[index + 1] === '?') {
        const marker = pattern[index + 2];
        if (marker === '=' || marker === '!' || marker === '<') {
          const fourth = pattern[index + 3];
          if (marker !== '<' || fourth === '=' || fourth === '!') return false;
        }
      }
      if (stack.length > 0) stack[stack.length - 1]!.hasNestedGroup = true;
      stack.push({ hasQuantifier: false, hasAlternation: false, hasNestedGroup: false });
      lastAtomWasGroup = false;
      lastClosedGroup = null;
      continue;
    }
    if (ch === ')') {
      const closed = stack.pop();
      if (!closed) return false;
      if (stack.length > 0) {
        const parent = stack[stack.length - 1]!;
        if (closed.hasQuantifier) parent.hasQuantifier = true;
        if (closed.hasAlternation) parent.hasAlternation = true;
      }
      lastAtomWasGroup = true;
      lastClosedGroup = closed;
      continue;
    }
    if (ch === '|') {
      if (stack.length > 0) stack[stack.length - 1]!.hasAlternation = true;
      lastAtomWasGroup = false;
      lastClosedGroup = null;
      continue;
    }

    const quant = readQuantifier(pattern, index);
    if (quant) {
      if (quant.huge) return false;
      if (quant.unbounded) {
        unboundedCount += 1;
        if (unboundedCount > MAX_UNBOUNDED_QUANTIFIERS) return false;
      } else if (quant.choices > 1) {
        boundedChoices *= quant.choices;
        if (boundedChoices > MAX_BOUNDED_QUANTIFIER_CHOICES) return false;
      }
      if (
        lastAtomWasGroup &&
        lastClosedGroup &&
        quant.repeats &&
        (lastClosedGroup.hasQuantifier || lastClosedGroup.hasAlternation || lastClosedGroup.hasNestedGroup)
      ) {
        return false;
      }
      if (stack.length > 0 && (quant.repeats || quant.unbounded || quant.choices > 1)) {
        stack[stack.length - 1]!.hasQuantifier = true;
      }
      index = quant.endIndex;
      lastAtomWasGroup = false;
      lastClosedGroup = null;
      continue;
    }

    lastAtomWasGroup = false;
    lastClosedGroup = null;
  }

  return !inCharClass && stack.length === 0;
}

/** Compiles a search query into a literal or safe regex matcher, failing closed on bad/unsafe regex. */
export function compileLogMatcher(search: string, useRegex: boolean): CompiledLogMatcher {
  if (!search) {
    return Object.freeze({
      query: '',
      regex: useRegex,
      regexError: false,
      pattern: null,
      testPattern: null,
      literalLower: '',
      active: false,
    });
  }
  const literalLower = search.toLowerCase();
  if (!useRegex) {
    return Object.freeze({
      query: search,
      regex: false,
      regexError: false,
      pattern: null,
      testPattern: null,
      literalLower,
      active: true,
    });
  }
  if (!isSafeRegexPattern(search)) {
    return Object.freeze({
      query: search,
      regex: true,
      regexError: true,
      pattern: null,
      testPattern: null,
      literalLower,
      active: true,
    });
  }
  try {
    const pattern = new RegExp(search, 'gi');
    const testPattern = new RegExp(search, 'i');
    return Object.freeze({
      query: search,
      regex: true,
      regexError: false,
      pattern,
      testPattern,
      literalLower,
      active: true,
    });
  } catch {
    return Object.freeze({
      query: search,
      regex: true,
      regexError: true,
      pattern: null,
      testPattern: null,
      literalLower,
      active: true,
    });
  }
}

/** Finds non-overlapping highlight ranges for `matcher` inside `text`, bounded against large lines. */
export function findTextMatches(text: string, matcher: CompiledLogMatcher): readonly TextMatchRange[] {
  if (!matcher.active || !text) return [];
  const bounded = text.length > MAX_SEARCH_LINE_LENGTH ? text.slice(0, MAX_SEARCH_LINE_LENGTH) : text;
  const ranges: TextMatchRange[] = [];

  if (matcher.pattern) {
    const regex = matcher.pattern;
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = regex.exec(bounded)) !== null && ranges.length < MAX_MATCHES_PER_LINE) {
      const length = match[0].length;
      if (length === 0) {
        regex.lastIndex += 1;
        if (regex.lastIndex > bounded.length) break;
        continue;
      }
      ranges.push({ start: match.index, end: match.index + length });
    }
    return ranges;
  }

  const needle = matcher.literalLower;
  const haystack = bounded.toLowerCase();
  let cursor = 0;
  while (cursor < haystack.length && ranges.length < MAX_MATCHES_PER_LINE) {
    const found = haystack.indexOf(needle, cursor);
    if (found < 0) break;
    ranges.push({ start: found, end: found + needle.length });
    cursor = found + needle.length;
  }
  return ranges;
}

interface RecordDerivedCache {
  messageLower?: string;
  sourceLower?: string;
  formatter?: Intl.DateTimeFormat;
  formattedTimestamp?: string;
}

const recordDerivedCache = new WeakMap<NormalizedLogRecord, RecordDerivedCache>();

function getDerivedCache(record: NormalizedLogRecord): RecordDerivedCache {
  let cache = recordDerivedCache.get(record);
  if (!cache) {
    cache = {};
    recordDerivedCache.set(record, cache);
  }
  return cache;
}

function boundedSearchSlice(text: string): string {
  return text.length > MAX_SEARCH_LINE_LENGTH ? text.slice(0, MAX_SEARCH_LINE_LENGTH) : text;
}

/** @internal Whether `text` matches `matcher`. */
export function textMatchesQuery(text: string, matcher: CompiledLogMatcher): boolean {
  if (!matcher.active) return true;
  if (!text) return false;
  const bounded = boundedSearchSlice(text);
  if (matcher.testPattern) {
    return matcher.testPattern.test(bounded);
  }
  return bounded.toLowerCase().includes(matcher.literalLower);
}

/** Whether a normalized log record passes both level filtering and search query matching. A record
 *  without a level passes only while no level is selected. */
export function matchesLogRecord(
  record: NormalizedLogRecord,
  activeLevels: ReadonlySet<LyraLogLevel>,
  matcher: CompiledLogMatcher,
): boolean {
  if (activeLevels.size > 0 && (record.level === undefined || !activeLevels.has(record.level))) return false;
  if (!matcher.active) return true;
  if (matcher.testPattern) {
    const regex = matcher.testPattern;
    if (record.message && regex.test(boundedSearchSlice(record.message))) return true;
    return record.source !== undefined && regex.test(boundedSearchSlice(record.source));
  }
  const needle = matcher.literalLower;
  const cache = getDerivedCache(record);
  if (record.message) {
    const messageLower = (cache.messageLower ??= boundedSearchSlice(record.message).toLowerCase());
    if (messageLower.includes(needle)) return true;
  }
  if (record.source !== undefined) {
    const sourceLower = (cache.sourceLower ??= boundedSearchSlice(record.source).toLowerCase());
    return sourceLower.includes(needle);
  }
  return false;
}

const LOG_TIME_OPTIONS: Intl.DateTimeFormatOptions = Object.freeze({
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  fractionalSecondDigits: 3,
  hour12: false,
});
const LOG_DATETIME_OPTIONS: Intl.DateTimeFormatOptions = Object.freeze({
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  ...LOG_TIME_OPTIONS,
});

/** Resolves the shared memoized log timestamp formatter for `locale`. */
export function getLogTimestampFormatter(
  locale: string,
  format: LyraLogTimestampFormat = 'time',
): Intl.DateTimeFormat {
  return getDateTimeFormat(locale, format === 'datetime' ? LOG_DATETIME_OPTIONS : LOG_TIME_OPTIONS);
}

/** Formats a log entry's timestamp once per formatter; one that is no date is shown as given. */
export function formatLogTimestamp(record: NormalizedLogRecord, formatter: Intl.DateTimeFormat): string {
  if (record.timestampMs !== undefined) {
    const cache = getDerivedCache(record);
    if (cache.formatter === formatter && cache.formattedTimestamp !== undefined) {
      return cache.formattedTimestamp;
    }
    const formatted = formatter.format(record.timestampMs);
    cache.formatter = formatter;
    cache.formattedTimestamp = formatted;
    return formatted;
  }
  return record.rawTimestamp ?? '';
}

function stringRow(value: string, maxLength: number): Pick<LogFieldRow, 'valueText' | 'valueKind' | 'cut'> {
  if (value.length <= maxLength) return { valueText: value, valueKind: 'string' };
  // Never cut between the two halves of a surrogate pair.
  const last = value.charCodeAt(maxLength - 1);
  const shown = maxLength > 1 && last >= 0xd800 && last <= 0xdbff ? maxLength - 1 : maxLength;
  return { valueText: `${value.slice(0, shown)}…`, valueKind: 'string', cut: { shown, total: value.length } };
}

/** Extracts a flat, cycle-safe, depth-capped table of rows from an entry's `fields` object. */
export function extractFieldRows(
  fields: Readonly<Record<string, unknown>> | undefined,
  circularLabel: string,
  maxStringLength = DEFAULT_MAX_FIELD_LENGTH,
  maxDepth = DEFAULT_MAX_FIELD_DEPTH,
  maxRows = DEFAULT_MAX_FIELD_ROWS,
): ExtractedFieldTree {
  if (!fields) return { rows: [], truncated: false };
  const rows: LogFieldRow[] = [];
  let truncated = false;
  let full = false;
  const ancestors = new WeakSet<object>();

  const walkRecord = (container: object, prefix: string, depth: number): void => {
    if (full || ancestors.has(container)) return;
    ancestors.add(container);

    const isArray = Array.isArray(container);
    const keys: readonly string[] = isArray
      ? Array.from({ length: Math.min(container.length, maxRows + 1) }, (_, i) => String(i))
      : Object.keys(container);

    for (let index = 0; index < keys.length; index += 1) {
      if (rows.length >= maxRows) {
        full = truncated = true;
        break;
      }
      const key = keys[index]!;
      const desc = getOwnDataDescriptor(container, key);
      if (desc === MISSING_OWN_DATA_DESCRIPTOR || desc === UNSAFE_OWN_DATA_DESCRIPTOR || !desc.enumerable) {
        continue;
      }
      const displayKey = isArray ? `[${key}]` : key;
      const path = prefix ? `${prefix}.${displayKey}` : displayKey;
      const value = desc.value;

      if (value === null) {
        rows.push({ key: displayKey, path, depth, valueText: 'null', valueKind: 'null' });
      } else if (value === undefined) {
        rows.push({ key: displayKey, path, depth, valueText: 'undefined', valueKind: 'undefined' });
      } else if (typeof value === 'boolean') {
        rows.push({ key: displayKey, path, depth, valueText: value ? 'true' : 'false', valueKind: 'boolean' });
      } else if (typeof value === 'number') {
        rows.push({ key: displayKey, path, depth, valueText: String(value), valueKind: 'number' });
      } else if (typeof value === 'bigint') {
        rows.push({ key: displayKey, path, depth, valueText: `${value}n`, valueKind: 'number' });
      } else if (typeof value === 'string') {
        rows.push({ key: displayKey, path, depth, ...stringRow(value, maxStringLength) });
      } else if (typeof value === 'object') {
        const dateTime = getCollectionDateTime(value);
        if (dateTime !== undefined) {
          const text = Number.isFinite(dateTime) ? new Date(dateTime).toISOString() : 'Invalid Date';
          rows.push({ key: displayKey, path, depth, valueText: text, valueKind: 'date' });
          continue;
        }
        if (ancestors.has(value)) {
          rows.push({ key: displayKey, path, depth, valueText: circularLabel, valueKind: 'circular' });
          continue;
        }
        const nestedIsArray = Array.isArray(value);
        if (depth >= maxDepth) {
          rows.push({
            key: displayKey,
            path,
            depth,
            valueText: nestedIsArray ? '[…]' : '{…}',
            valueKind: 'truncated',
          });
          truncated = true;
          continue;
        }
        if (nestedIsArray) {
          if (value.length === 0) {
            rows.push({ key: displayKey, path, depth, valueText: '[]', valueKind: 'array' });
          } else {
            rows.push({ key: displayKey, path, depth, valueText: `[${value.length}]`, valueKind: 'array' });
            walkRecord(value, path, depth + 1);
          }
        } else {
          const childKeys = Object.keys(value);
          if (childKeys.length === 0) {
            rows.push({ key: displayKey, path, depth, valueText: '{}', valueKind: 'object' });
          } else {
            rows.push({ key: displayKey, path, depth, valueText: `{${childKeys.length}}`, valueKind: 'object' });
            walkRecord(value, path, depth + 1);
          }
        }
      }
    }

    ancestors.delete(container);
  };

  walkRecord(fields, '', 0);
  return { rows, truncated };
}

function toJsonSafeValue(value: unknown, ancestors: WeakSet<object>, depth: number): unknown {
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
  if (typeof value === 'number') return Number.isFinite(value) ? value : String(value);
  if (typeof value === 'bigint') return value.toString();
  if (value === undefined || typeof value !== 'object') return undefined;

  const dateTime = getCollectionDateTime(value);
  if (dateTime !== undefined) return Number.isFinite(dateTime) ? new Date(dateTime).toISOString() : null;
  if (ancestors.has(value)) return '[Circular]';
  if (depth >= MAX_JSON_DEPTH) return '[MaxDepth]';

  ancestors.add(value);
  try {
    if (Array.isArray(value)) {
      const out: unknown[] = [];
      for (let index = 0; index < value.length; index += 1) {
        const desc = getOwnDataDescriptor(value, String(index));
        const item =
          desc === MISSING_OWN_DATA_DESCRIPTOR || desc === UNSAFE_OWN_DATA_DESCRIPTOR
            ? null
            : toJsonSafeValue(desc.value, ancestors, depth + 1);
        out.push(item === undefined ? null : item);
      }
      return out;
    }
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value)) {
      const desc = getOwnDataDescriptor(value, key);
      if (desc === MISSING_OWN_DATA_DESCRIPTOR || desc === UNSAFE_OWN_DATA_DESCRIPTOR || !desc.enumerable) {
        continue;
      }
      const next = toJsonSafeValue(desc.value, ancestors, depth + 1);
      if (next !== undefined) {
        if (key === '__proto__' || key in Object.prototype) {
          Object.defineProperty(out, key, { value: next, enumerable: true, writable: true, configurable: true });
        } else {
          out[key] = next;
        }
      }
    }
    return out;
  } finally {
    ancestors.delete(value);
  }
}

/** Serializes one normalized log record to a single-line JSON string (cycle- and depth-safe). */
function serializeRecordToJson(record: NormalizedLogRecord): string {
  const ancestors = new WeakSet<object>();
  const payload: Record<string, unknown> = {};
  if (record.entry.id !== undefined) payload['id'] = record.entry.id;
  if (record.timestampMs !== undefined) {
    payload['timestamp'] = new Date(record.timestampMs).toISOString();
  } else if (record.rawTimestamp !== undefined) {
    payload['timestamp'] = record.rawTimestamp;
  }
  if (record.level !== undefined) payload['level'] = record.level;
  if (record.source !== undefined) payload['source'] = record.source;
  payload['message'] = record.message;
  if (record.note !== undefined) payload['note'] = record.note;
  if (record.fields !== undefined) {
    payload['fields'] = toJsonSafeValue(record.fields, ancestors, 0);
  }
  return JSON.stringify(payload);
}

/** Serializes filtered log records into newline-delimited JSON (JSONL). */
export function exportRecordsToJsonl(records: readonly NormalizedLogRecord[]): string {
  if (records.length === 0) return '';
  const lines = new Array<string>(records.length);
  for (let index = 0; index < records.length; index += 1) {
    lines[index] = serializeRecordToJson(records[index]!);
  }
  return lines.join('\n');
}

/** Formats a single log entry for plain-text clipboard copy. */
export function formatLogEntryCopyText(record: NormalizedLogRecord, formatter: Intl.DateTimeFormat): string {
  const parts: string[] = [];
  const ts = formatLogTimestamp(record, formatter);
  if (ts) parts.push(ts);
  if (record.level) parts.push(record.level.toUpperCase());
  if (record.source) parts.push(`[${record.source}]`);
  parts.push(record.message);
  if (record.note) parts.push(`(${record.note})`);
  let text = parts.join(' ');
  if (record.hasFields && record.fields) {
    const ancestors = new WeakSet<object>();
    const safeFields = toJsonSafeValue(record.fields, ancestors, 0);
    text += `\n${JSON.stringify(safeFields, null, 2)}`;
  }
  return text;
}
