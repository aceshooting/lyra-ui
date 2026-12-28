import { snapshotPublicCollection, type CollectionTruncation } from '../../../internal/collection-snapshot.js';
import { literalSetConverter } from '../../../internal/converters.js';
import {
  MISSING_OWN_DATA_DESCRIPTOR,
  UNSAFE_OWN_DATA_DESCRIPTOR,
  getOwnDataDescriptor,
  isPlainDataRecord,
} from '../../../internal/data-descriptors.js';
import { isRuntimeArray } from '../../../internal/object-guards.js';
import { compileSafePattern, type SafePattern } from '../../../internal/safe-pattern.js';

/** Maximum entries retained from a single assignment or paste. */
const MAX_SAFE_ENTRIES = 10_000;
/** Maximum characters inspected from a single serialized or `.env` input string. */
const MAX_TEXT_LENGTH = 512 * 1024;
/** Maximum cached compiled patterns. */
const MAX_COMPILED_PATTERNS = 128;

/** Serialization format for the form-submitted `value` string. */
export type LyraKeyValueValueFormat = 'json' | 'env';

/** Converter and normalizer for the reflected `value-format` attribute. */
export const VALUE_FORMAT_CONVERTER = literalSetConverter<LyraKeyValueValueFormat>(
  ['json', 'env'],
  'json',
);

/** One editable key-value entry managed by `<lr-key-value-input>`. */
export interface LyraKeyValueEntry {
  readonly id?: string;
  readonly key: string;
  readonly value: string;
  readonly enabled?: boolean;
  readonly secret?: boolean;
  readonly description?: string;
  readonly readonly?: boolean;
}

/** Detail payload emitted by `lr-input` and `lr-change`. */
export interface LyraKeyValueChangeDetail {
  readonly entries: readonly LyraKeyValueEntry[];
  readonly value: string;
}

/** Detail payload emitted by `lr-entry-add` and `lr-entry-remove`. */
export interface LyraKeyValueEntryEventDetail {
  readonly entry: LyraKeyValueEntry;
  readonly index: number;
  readonly entries: readonly LyraKeyValueEntry[];
  readonly value: string;
}

/** Typed custom and native events dispatched by `<lr-key-value-input>`. */
export interface LyraKeyValueInputEventMap {
  'lr-input': CustomEvent<LyraKeyValueChangeDetail>;
  'lr-change': CustomEvent<LyraKeyValueChangeDetail>;
  'lr-entry-add': CustomEvent<LyraKeyValueEntryEventDetail>;
  'lr-entry-remove': CustomEvent<LyraKeyValueEntryEventDetail>;
  'lr-invalid': CustomEvent<null>;
  input: InputEvent;
  change: Event;
  focus: FocusEvent;
  blur: FocusEvent;
}

/** Internal normalized row with a guaranteed unique stable `id` and concrete defaults. */
export interface KeyValueRow {
  readonly id: string;
  readonly key: string;
  readonly value: string;
  readonly enabled: boolean;
  readonly secret: boolean;
  readonly description: string;
  readonly readonly: boolean;
}

/** Validation summary across all rows for a render and `ElementInternals` pass. */
export interface KeyValueValidation {
  readonly duplicateRowIds: ReadonlySet<string>;
  readonly patternMismatchRowIds: ReadonlySet<string>;
  readonly firstDuplicateKey: string | null;
  readonly overLimit: boolean;
  readonly hasActiveEntry: boolean;
}

export const EMPTY_ROWS: readonly KeyValueRow[] = Object.freeze([]);
const EMPTY_PUBLIC_ENTRIES: readonly LyraKeyValueEntry[] = Object.freeze([]);

const compiledPatternCache = new Map<string, SafePattern | null>();

/** The text of a value as its one-line field shows it. */
export function shownValue(value: string): string {
  return value.replace(/[\r\n]/g, '');
}

/** Applies an edit of the shown text to `value`. A one-line field drops line breaks, so the ones
 *  beside the text that did not change are taken from `value`. */
export function editShownValue(value: string, typed: string): string {
  const isBreak = (index: number): boolean => value[index] === '\n' || value[index] === '\r';
  let head = 0;
  let from = 0;
  while (head < value.length) {
    if (from < typed.length && value[head] === typed[from]) from += 1;
    else if (!isBreak(head)) break;
    head += 1;
  }
  let tail = value.length;
  let to = typed.length;
  while (tail > head) {
    if (to > from && value[tail - 1] === typed[to - 1]) to -= 1;
    else if (!isBreak(tail - 1)) break;
    tail -= 1;
  }
  // Line breaks at an end that was replaced went with the text there.
  const start = from > 0 ? value.slice(0, head) : '';
  const end = to < typed.length ? value.slice(tail) : '';
  return start + typed.slice(from, to) + end;
}

/** Creates a frozen internal row record. */
export function createKeyValueRow(
  id: string,
  fields: Partial<Omit<KeyValueRow, 'id'>> = {},
): KeyValueRow {
  return Object.freeze({
    id,
    key: fields.key ?? '',
    value: fields.value ?? '',
    enabled: fields.enabled ?? true,
    secret: fields.secret ?? false,
    description: fields.description ?? '',
    readonly: fields.readonly ?? false,
  });
}

/** Projects a single internal row to its frozen public `LyraKeyValueEntry` shape. */
export function toPublicEntry(row: KeyValueRow): LyraKeyValueEntry {
  return Object.freeze({
    id: row.id,
    key: row.key,
    value: row.value,
    enabled: row.enabled,
    secret: row.secret,
    ...(row.description ? { description: row.description } : {}),
    ...(row.readonly ? { readonly: true } : {}),
  });
}

/** Projects all internal rows into a frozen readonly array of frozen `LyraKeyValueEntry` records. */
export function toPublicEntries(rows: readonly KeyValueRow[]): readonly LyraKeyValueEntry[] {
  if (rows.length === 0) return EMPTY_PUBLIC_ENTRIES;
  return Object.freeze(rows.map(toPublicEntry));
}

function readOwnString(record: object, property: string): string | undefined {
  const descriptor = getOwnDataDescriptor(record, property);
  if (
    descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
    descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof descriptor.value !== 'string'
  ) {
    return undefined;
  }
  return descriptor.value;
}

function readOwnBoolean(record: object, property: string): boolean | undefined {
  const descriptor = getOwnDataDescriptor(record, property);
  if (
    descriptor === MISSING_OWN_DATA_DESCRIPTOR ||
    descriptor === UNSAFE_OWN_DATA_DESCRIPTOR ||
    typeof descriptor.value !== 'boolean'
  ) {
    return undefined;
  }
  return descriptor.value;
}

/**
 * Safely detaches and normalizes caller-supplied entries via `snapshotPublicCollection()`.
 * Hostile inputs (revoked Proxies, throwing getters, sparse `Array(1e7)`, cyclic objects,
 * `__proto__` payloads, and malformed items) never throw or hang.
 */
export function snapshotKeyValueEntries(
  input: unknown,
  nextId: () => string,
  limit = MAX_SAFE_ENTRIES,
  view?: Window | null,
  onTruncate?: (loss: CollectionTruncation) => void,
): readonly KeyValueRow[] {
  const boundedLimit = Math.min(Math.max(1, Math.trunc(limit)), MAX_SAFE_ENTRIES);
  // One array position plus all seven public properties per entry.
  const detached = snapshotPublicCollection(input, view, {
    ceilings: { nodes: MAX_SAFE_ENTRIES * 8 },
    onTruncate,
    limits: { entries: boundedLimit, depth: 8 },
  });
  if (!isRuntimeArray(detached)) return EMPTY_ROWS;
  const length = Math.min(detached.length, boundedLimit);
  if (length === 0) return EMPTY_ROWS;

  const rows: KeyValueRow[] = [];
  const reserved = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    const slot = getOwnDataDescriptor(detached, String(index));
    if (slot === MISSING_OWN_DATA_DESCRIPTOR || slot === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    if (!isPlainDataRecord(slot.value)) continue;
    const id = readOwnString(slot.value, 'id')?.trim();
    if (id) reserved.add(id);
  }
  const usedIds = new Set<string>();
  for (let index = 0; index < length; index += 1) {
    const slot = getOwnDataDescriptor(detached, String(index));
    if (slot === MISSING_OWN_DATA_DESCRIPTOR || slot === UNSAFE_OWN_DATA_DESCRIPTOR) continue;
    const item = slot.value;
    if (!isPlainDataRecord(item)) continue;
    const key = readOwnString(item, 'key');
    if (key === undefined) continue;
    const rawValueDesc = getOwnDataDescriptor(item, 'value');
    let value = '';
    if (rawValueDesc !== MISSING_OWN_DATA_DESCRIPTOR && rawValueDesc !== UNSAFE_OWN_DATA_DESCRIPTOR) {
      if (typeof rawValueDesc.value === 'string') {
        value = rawValueDesc.value;
      } else if (rawValueDesc.value !== undefined) {
        continue;
      }
    }
    const rawId = readOwnString(item, 'id')?.trim();
    let id = rawId;
    if (!id || usedIds.has(id)) {
      do { id = nextId(); } while (reserved.has(id) || usedIds.has(id));
    }
    usedIds.add(id);
    rows.push(
      createKeyValueRow(id, {
        key,
        value,
        enabled: readOwnBoolean(item, 'enabled') ?? true,
        secret: readOwnBoolean(item, 'secret') ?? false,
        description: readOwnString(item, 'description') ?? '',
        readonly: readOwnBoolean(item, 'readonly') ?? false,
      }),
    );
  }
  return rows.length === 0 ? EMPTY_ROWS : Object.freeze(rows);
}

/** Escapes a single value for `.env` output when needed. */
function formatEnvValue(value: string): string {
  if (value === '') return '';
  if (/[\s"'#\\=]/.test(value)) {
    const escaped = value
      .replace(/\\/g, '\\\\')
      .replace(/"/g, '\\"')
      .replace(/\n/g, '\\n')
      .replace(/\r/g, '\\r')
      .replace(/\t/g, '\\t');
    return `"${escaped}"`;
  }
  return value;
}

/**
 * Serializes enabled rows with non-empty keys into either a JSON object string (`'json'`) or
 * newline-separated `KEY=VALUE` lines (`'env'`). Returns `''` when no enabled key-value pairs exist.
 */
export function serializeKeyValueEntries(
  rows: readonly KeyValueRow[],
  format: LyraKeyValueValueFormat,
): string {
  const active = rows.filter((row) => row.enabled && row.key.trim().length > 0);
  if (active.length === 0) return '';
  if (format === 'env') {
    return active.map((row) => `${row.key}=${formatEnvValue(row.value)}`).join('\n');
  }
  const record = Object.create(null) as Record<string, string>;
  for (const row of active) {
    Object.defineProperty(record, row.key, {
      value: row.value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return JSON.stringify(record);
}

/** Reads the quoted value at the start of `raw`. `end` is the index after its closing quote, or -1. */
function parseQuotedEnvValue(raw: string): { readonly value: string; readonly end: number } {
  const quote = raw[0];
  let value = '';
  for (let index = 1; index < raw.length; index += 1) {
    const ch = raw[index]!;
    if (quote === '"' && ch === '\\' && index + 1 < raw.length) {
      const next = raw[index + 1]!;
      if (next === 'n') value += '\n';
      else if (next === 'r') value += '\r';
      else if (next === 't') value += '\t';
      else if (next === '"' || next === '\\') value += next;
      else value += `\\${next}`;
      index += 1;
      continue;
    }
    if (ch === quote) return { value, end: index + 1 };
    value += ch;
  }
  return { value, end: -1 };
}

function parseUnquotedEnvValue(raw: string): string {
  let end = raw.length;
  for (let index = 0; index < raw.length; index += 1) {
    if (raw[index] === '#' && index > 0 && (raw[index - 1] === ' ' || raw[index - 1] === '\t')) {
      end = index;
      break;
    }
  }
  return raw.slice(0, end).trimEnd();
}

/**
 * Parses `.env`-formatted text into key-value pairs.
 * Supports `#` comments, optional `export ` prefixes, double-quoted escapes (`\n`, `\r`, `\t`,
 * `\"`, `\\`), verbatim single quotes, and unquoted inline comments preceded by whitespace. A quoted
 * value may span lines when only whitespace or a comment follows its closing quote; otherwise it ends
 * with its line.
 */
export function parseEnvText(
  text: string,
  limit = MAX_SAFE_ENTRIES,
  onTruncate?: (loss: CollectionTruncation) => void,
): readonly { readonly key: string; readonly value: string }[] {
  if (typeof text !== 'string' || text.length === 0) return [];
  const boundedLimit = Math.min(Math.max(1, Math.trunc(limit)), MAX_SAFE_ENTRIES);
  const boundedText = text.length > MAX_TEXT_LENGTH ? text.slice(0, MAX_TEXT_LENGTH) : text;
  const source = boundedText.replace(/\r\n?/g, '\n');
  const lineEnd = (from: number): number => {
    const end = source.indexOf('\n', from);
    return end < 0 ? source.length : end;
  };
  const pairs: { readonly key: string; readonly value: string }[] = [];

  // The entry that the length limit cuts counts as missing.
  let omitted = text.slice(MAX_TEXT_LENGTH).trim() ? 1 : 0;
  for (let next = 0; next < source.length;) {
    const end = lineEnd(next);
    const trimmed = source.slice(next, end).trimStart();
    next = end + 1;
    if (trimmed.length === 0 || trimmed.startsWith('#')) continue;
    const withoutExport = trimmed.replace(/^export[\t ]+/, '');
    const equalsIndex = withoutExport.indexOf('=');
    if (equalsIndex < 0) continue;
    const key = withoutExport.slice(0, equalsIndex).trim();
    if (key.length === 0) continue;

    const valuePart = withoutExport.slice(equalsIndex + 1).replace(/^[\t ]+/, '');
    let value: string;
    if (/^["']/.test(valuePart)) {
      const inLine = parseQuotedEnvValue(valuePart);
      value = inLine.value;
      if (inLine.end < 0) {
        const start = end - valuePart.length;
        const across = parseQuotedEnvValue(source.slice(start));
        const close = start + across.end;
        if (across.end >= 0 && /^\s*(?:#|$)/.test(source.slice(close, lineEnd(close)))) {
          value = across.value;
          next = lineEnd(close) + 1;
        }
      }
    } else {
      value = parseUnquotedEnvValue(valuePart);
    }
    if (pairs.length < boundedLimit) pairs.push(Object.freeze({ key, value }));
    else omitted += 1;
  }

  if (omitted > 0) onTruncate?.({ kept: 'oldest', retained: pairs.length, source: pairs.length + omitted });
  return Object.freeze(pairs);
}

function parseJsonSerializedValue(
  trimmed: string,
  nextId: () => string,
  boundedLimit: number,
  view?: Window | null,
  onTruncate?: (loss: CollectionTruncation) => void,
): readonly KeyValueRow[] | null {
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (isRuntimeArray(parsed)) {
      return snapshotKeyValueEntries(parsed, nextId, boundedLimit, view, onTruncate);
    }
    if (isPlainDataRecord(parsed)) {
      const rows: KeyValueRow[] = [];
      const members = Object.entries(parsed);
      for (const [key, rawVal] of members) {
        if (rows.length >= boundedLimit) break;
        if (typeof rawVal === 'string') {
          rows.push(createKeyValueRow(nextId(), { key, value: rawVal }));
        } else if (typeof rawVal === 'number' && Number.isFinite(rawVal)) {
          rows.push(createKeyValueRow(nextId(), { key, value: String(rawVal) }));
        } else if (typeof rawVal === 'boolean') {
          rows.push(createKeyValueRow(nextId(), { key, value: String(rawVal) }));
        }
      }
      if (rows.length < members.length) onTruncate?.({ kept: 'oldest', retained: rows.length, source: members.length });
      return rows.length === 0 ? EMPTY_ROWS : Object.freeze(rows);
    }
    return EMPTY_ROWS;
  } catch {
    return null;
  }
}

/**
 * Parses a serialized `value` string (JSON object, JSON entry array, or `.env` text) into
 * normalized internal rows.
 */
export function parseSerializedValue(
  raw: string | null | undefined,
  format: LyraKeyValueValueFormat,
  nextId: () => string,
  limit = MAX_SAFE_ENTRIES,
  view?: Window | null,
  onTruncate?: (loss: CollectionTruncation) => void,
): readonly KeyValueRow[] {
  if (typeof raw !== 'string') return EMPTY_ROWS;
  const boundedText = raw.length > MAX_TEXT_LENGTH ? raw.slice(0, MAX_TEXT_LENGTH) : raw;
  const trimmed = boundedText.trim();
  if (trimmed.length === 0) return EMPTY_ROWS;
  const boundedLimit = Math.min(Math.max(1, Math.trunc(limit)), MAX_SAFE_ENTRIES);

  if (format === 'json') {
    const fromJson = parseJsonSerializedValue(trimmed, nextId, boundedLimit, view, onTruncate);
    if (fromJson !== null) return fromJson;
  } else if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    const fromJson = parseJsonSerializedValue(trimmed, nextId, boundedLimit, view, onTruncate);
    if (fromJson !== null) return fromJson;
  }

  const pairs = parseEnvText(raw, boundedLimit, onTruncate);
  if (pairs.length === 0) return EMPTY_ROWS;
  return Object.freeze(pairs.map((pair) => createKeyValueRow(nextId(), pair)));
}

/**
 * Compiles `keyPattern` into a matcher for the complete key whose cost stays proportional to the key,
 * or returns `null` when unset, empty, over-length, unsafe, or syntactically invalid.
 * @internal
 */
export function compileKeyPattern(pattern: string | null | undefined): SafePattern | null {
  if (!pattern) return null;
  if (compiledPatternCache.has(pattern)) {
    return compiledPatternCache.get(pattern)!;
  }
  const compiled = compileSafePattern(pattern, true);
  if (compiledPatternCache.size >= MAX_COMPILED_PATTERNS) {
    const oldest = compiledPatternCache.keys().next().value;
    if (oldest !== undefined) compiledPatternCache.delete(oldest);
  }
  compiledPatternCache.set(pattern, compiled);
  return compiled;
}

/** Evaluates duplicate keys, key pattern mismatches, active-entry presence, and max-entry overflow. */
export function validateKeyValueRows(
  rows: readonly KeyValueRow[],
  options: {
    readonly allowDuplicates: boolean;
    readonly keyPattern: string | null | undefined;
    readonly maxEntries: number;
  },
): KeyValueValidation {
  const duplicateRowIds = new Set<string>();
  const patternMismatchRowIds = new Set<string>();
  const counts = new Map<string, string[]>();
  const compiledPattern = compileKeyPattern(options.keyPattern);
  let hasActiveEntry = false;

  for (const row of rows) {
    if (!row.enabled) continue;
    const trimmedKey = row.key.trim();
    if (trimmedKey.length === 0) continue;
    hasActiveEntry = true;

    if (!options.allowDuplicates) {
      let ids = counts.get(row.key);
      if (!ids) {
        ids = [];
        counts.set(row.key, ids);
      }
      ids.push(row.id);
    }

    if (compiledPattern && !compiledPattern.test(row.key)) {
      patternMismatchRowIds.add(row.id);
    }
  }

  let firstDuplicateKey: string | null = null;
  if (!options.allowDuplicates) {
    for (const [key, ids] of counts) {
      if (ids.length > 1) {
        firstDuplicateKey ??= key;
        for (const id of ids) duplicateRowIds.add(id);
      }
    }
  }

  return Object.freeze({
    duplicateRowIds,
    patternMismatchRowIds,
    firstDuplicateKey,
    overLimit: rows.length > options.maxEntries,
    hasActiveEntry,
  });
}

/** Moves the row at `fromIndex` to `toIndex`, returning a new frozen row list. */
export function reorderKeyValueRows(
  rows: readonly KeyValueRow[],
  fromIndex: number,
  toIndex: number,
): readonly KeyValueRow[] {
  if (
    fromIndex < 0 ||
    fromIndex >= rows.length ||
    toIndex < 0 ||
    toIndex >= rows.length ||
    fromIndex === toIndex
  ) {
    return rows;
  }
  const next = [...rows];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved!);
  return Object.freeze(next);
}
