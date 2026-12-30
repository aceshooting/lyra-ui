import { foldCase } from '../../../internal/search-haystack.js';
import type { LyraClipboardWriteFailure, LyraClipboardWriteSuccess } from '../../../internal/clipboard.js';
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
import { compileSafePattern, type SafePattern } from '../../../internal/safe-pattern.js';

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
  /** The search text. */
  readonly query: string;
  /** @deprecated Use `query`. */
  readonly search: string;
  readonly regex: boolean;
  readonly regexError: boolean;
  readonly matchCount: number;
  readonly filteredCount: number;
}

export interface LyraLogCopyDetail extends LyraClipboardWriteSuccess {
  readonly entry: LyraLogEntry;
}

export interface LyraLogCopyErrorDetail extends LyraClipboardWriteFailure {
  readonly entry: LyraLogEntry;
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
  'lr-copy': CustomEvent<LyraLogCopyDetail>;
  'lr-copy-error': CustomEvent<LyraLogCopyErrorDetail>;
  'lr-export-request': CustomEvent<LyraLogExportDetail>;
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
  readonly testPattern: Pick<RegExp, 'test'> | null;
  /** Finds where matches begin when trying every position with `pattern` would take too long. */
  readonly linear?: SafePattern;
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
/** Text of a line that a regular expression reads. A plain search reads the whole line. */
const MAX_SEARCH_LINE_LENGTH = 4_096;
export const DEFAULT_MAX_FIELD_DEPTH = 6;
export const DEFAULT_MAX_FIELD_ROWS = 200;
export const MAX_FIELD_ROWS = 5_000;
export const DEFAULT_MAX_FIELD_LENGTH = 2_000;
export const MAX_FIELD_LENGTH = 100_000;
const MAX_QUANTIFIER_BOUND = 100;
const MAX_UNBOUNDED_QUANTIFIERS = 1;
/**
 * Backtracking a pattern may cost, in tries per start position on a line of
 * `MAX_SEARCH_LINE_LENGTH` characters. Tried at every position, the slowest patterns at this limit
 * would need one to two seconds for one such line; `a+!` needs about 12 ms.
 */
const MAX_REGEX_WORK = 100_000;
/** Above this cost a linear matcher finds the positions, and the pattern itself runs only at those. */
const MAX_NATIVE_REGEX_WORK = 5_000;
/**
 * Time one pass over the log may spend on a regular expression. The work limit above is for one
 * line; ten thousand such lines would stop the page for hours.
 */
export const MAX_REGEX_PASS_MS = 1_000;
/** A line that takes this long to highlight counts against `MAX_REGEX_PASS_MS`. */
const SLOW_LINE_MS = 5;
const slowHighlightMs = new WeakMap<CompiledLogMatcher, number>();
/** Measured cost of one open-ended repeat over a full line, and of going on from each place it can stop. */
const OPEN_ENDED_WORK = 1_024;
const OPEN_ENDED_WAYS = 3_072;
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

/** One group while it is read; the pattern itself is the outermost one. */
interface GroupFrame {
  hasQuantifier: boolean;
  hasAlternation: boolean;
  hasNestedGroup: boolean;
  /** Ways to reach the current position of the current alternative, and the work spent so far. */
  ways: number;
  work: number;
  /** Totals of the finished alternatives. */
  doneWays: number;
  doneWork: number;
  /** Uppercase text of the current alternative and of the finished ones; null once one is not plain text. */
  literal: string | null;
  literals: string[] | null;
  /** The last quantifier, until the next atom shows whether it leaves more than one way open. */
  pending: { readonly choices: number; readonly set: bigint } | null;
}

const newGroupFrame = (): GroupFrame => ({
  hasQuantifier: false,
  hasAlternation: false,
  hasNestedGroup: false,
  ways: 1,
  work: 0,
  doneWays: 0,
  doneWork: 0,
  literal: '',
  literals: [],
  pending: null,
});

// Character sets are bit masks: one bit per ASCII character and one for everything else. A set may
// be too large, never too small, so two sets without a common bit never match the same character.
const OTHER_CHARACTERS = 1n << 128n;
const ANY_CHARACTER = (OTHER_CHARACTERS << 1n) - 1n;

function characterSet(char: string): bigint {
  let set = 0n;
  for (const variant of [char.toLowerCase(), char.toUpperCase()]) {
    const code = variant.length === 1 ? variant.charCodeAt(0) : 128;
    set |= code < 128 ? 1n << BigInt(code) : OTHER_CHARACTERS;
  }
  return set;
}

function characterRange(from: number, to: number): bigint {
  let set = 0n;
  for (let code = from; code <= Math.min(to, 127); code += 1) set |= characterSet(String.fromCharCode(code));
  return to > 127 ? set | OTHER_CHARACTERS : set;
}

const DIGITS = characterRange(48, 57);
const WORD_CHARACTERS = DIGITS | characterRange(65, 90) | characterSet('_');
const SPACES = characterRange(9, 13) | characterSet(' ') | OTHER_CHARACTERS;
const CLASS_ESCAPES: Readonly<Record<string, bigint>> = {
  d: DIGITS,
  D: ANY_CHARACTER ^ DIGITS,
  w: WORD_CHARACTERS,
  W: ANY_CHARACTER ^ WORD_CHARACTERS,
  s: SPACES,
  S: ANY_CHARACTER ^ (SPACES ^ OTHER_CHARACTERS),
  t: characterSet('\t'),
};

/** Reads the escape at `index`. `literal` is set when it stands for one known character. */
function readEscape(pattern: string, index: number): { endIndex: number; set: bigint; literal: string | null } {
  const next = pattern[index + 1]!;
  const known = CLASS_ESCAPES[next];
  if (known !== undefined) return { endIndex: index + 1, set: known, literal: null };
  if (!/[a-z0-9]/i.test(next)) return { endIndex: index + 1, set: characterSet(next), literal: next };
  const digits = next === 'x' ? 2 : next === 'u' ? 4 : 0;
  const coded = digits > 0 && /^[\da-f]+$/i.test(pattern.slice(index + 2, index + 2 + digits).padEnd(digits, '!'));
  return { endIndex: index + 1 + (coded ? digits : next === 'c' ? 1 : 0), set: ANY_CHARACTER, literal: null };
}

/** Reads the character class that opens at `index`, or null when it never closes. */
function readCharacterClass(pattern: string, index: number): { endIndex: number; set: bigint } | null {
  const negated = pattern[index + 1] === '^';
  let set = 0n;
  let exact = true;
  let cursor = index + (negated ? 2 : 1);
  while (cursor < pattern.length && pattern[cursor] !== ']') {
    if (pattern[cursor] === '\\') {
      if (pattern[cursor + 1] === undefined) return null;
      const escape = readEscape(pattern, cursor);
      set |= escape.set;
      exact &&= escape.set !== ANY_CHARACTER;
      // A range that starts or ends with an escape is read as "anything".
      if (pattern[escape.endIndex + 1] === '-' && pattern[escape.endIndex + 2] !== ']') {
        set = ANY_CHARACTER;
        exact = false;
      }
      cursor = escape.endIndex + 1;
      continue;
    }
    const end = pattern[cursor + 2];
    if (pattern[cursor + 1] === '-' && end !== undefined && end !== ']') {
      set |= end === '\\' ? ANY_CHARACTER : characterRange(pattern.charCodeAt(cursor), end.charCodeAt(0));
      if (end === '\\') exact = false;
      cursor += end === '\\' ? 2 : 3;
      continue;
    }
    set |= characterSet(pattern[cursor]!);
    cursor += 1;
  }
  if (cursor >= pattern.length) return null;
  if (!negated) return { endIndex: cursor, set };
  // Only an exact set may be inverted; characters outside ASCII always stay possible.
  return {
    endIndex: cursor,
    set: exact ? (ANY_CHARACTER ^ (set | OTHER_CHARACTERS)) | OTHER_CHARACTERS : ANY_CHARACTER,
  };
}

/**
 * Settles the last quantifier of `frame` when `next` (the characters of the following required atom)
 * is known. `\d{1,3}\.` can only stop where the dot is, so it leaves one way; `\d{1,3}.` leaves three.
 */
function settlePending(frame: GroupFrame, next: bigint, spacing = 1): void {
  if (frame.pending && (frame.pending.set & next) !== 0n) frame.ways *= Math.max(1, frame.pending.choices / spacing);
  frame.pending = null;
}

/** Least distance between two matches of the plain text at `index`: after `.*`, `user=` fits only every fifth place. */
function plainTextSpacing(pattern: string, index: number): number {
  let text = /^[\w \-=:,;"'/@%&#<>]*/.exec(pattern.slice(index))![0];
  if (readQuantifier(pattern, index + text.length)) text = text.slice(0, -1);
  // Searches ignore case, so `aAA` fits at every place of a run of `a`.
  text = text.toUpperCase();
  let period = 1;
  while (period < text.length && !text.startsWith(text.slice(period))) period += 1;
  return period;
}

function finishAlternative(frame: GroupFrame): void {
  settlePending(frame, ANY_CHARACTER);
  frame.doneWays += frame.ways;
  frame.doneWork += frame.work + 1;
  if (frame.literal === null) frame.literals = null;
  else frame.literals?.push(frame.literal);
  frame.ways = 1;
  frame.work = 0;
  frame.literal = '';
}

/** Plain-text alternatives of which none begins another can never both match at one position. */
function alternativesExclude(literals: readonly string[] | null): boolean {
  if (!literals) return false;
  const sorted = [...literals].sort();
  // Every text that starts with `sorted[i]` directly follows it in this order.
  return sorted.every((text, index) => index === 0 || !text.startsWith(sorted[index - 1]!));
}

interface QuantifierToken {
  readonly endIndex: number;
  readonly repeats: boolean;
  readonly unbounded: boolean;
  readonly huge: boolean;
  /** Whether the atom may be left out. */
  readonly optional: boolean;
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
      optional: ch === '*',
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
      optional: true,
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
          optional: min === 0,
          choices: unbounded ? 1 : Math.max(1, max - min + 1),
        };
      }
    }
  }
  return null;
}

/**
 * Linear-time static validator rejecting regex patterns with catastrophic backtracking (ReDoS)
 * structures, lookarounds, backreferences, excessive quantifier bounds, or overlong patterns. What
 * is left is priced: every quantifier and alternation multiplies the ways to reach what follows it,
 * unless the next atom allows only one of them.
 * @internal
 */
export function isSafeRegexPattern(pattern: string): boolean {
  return regexWork(pattern) <= MAX_REGEX_WORK;
}

/** What a pattern may cost, in the unit of `MAX_REGEX_WORK`; endless for one that is never admitted. */
function regexWork(pattern: string): number {
  if (pattern.length === 0 || pattern.length > MAX_REGEX_PATTERN_LENGTH) return Infinity;
  const root = newGroupFrame();
  const stack: GroupFrame[] = [];
  let frame = root;
  let unboundedCount = 0;

  for (let index = 0; index < pattern.length; index += 1) {
    const ch = pattern[index]!;
    let set = ANY_CHARACTER;
    let literal: string | null = null;
    let closed: GroupFrame | null = null;
    if (ch === '\\') {
      const next = pattern[index + 1];
      if (next === undefined) return Infinity;
      if ((next >= '1' && next <= '9') || next === 'k') return Infinity;
      const escape = readEscape(pattern, index);
      index = escape.endIndex;
      if (next === 'b' || next === 'B') {
        frame.literal = null;
        continue;
      }
      ({ set, literal } = escape);
    } else if (ch === '[') {
      const characters = readCharacterClass(pattern, index);
      if (!characters) return Infinity;
      index = characters.endIndex;
      set = characters.set;
    } else if (ch === '(') {
      settlePending(frame, ANY_CHARACTER);
      frame.hasNestedGroup = true;
      frame.literal = null;
      if (pattern[index + 1] === '?') {
        const marker = pattern[index + 2];
        const fourth = pattern[index + 3];
        if (marker === '=' || marker === '!' || (marker === '<' && (fourth === '=' || fourth === '!'))) return Infinity;
        const end = pattern.indexOf(marker === '<' ? '>' : ':', index);
        if (end < 0) return Infinity;
        index = end;
      }
      stack.push(frame);
      frame = newGroupFrame();
      continue;
    } else if (ch === '|') {
      frame.hasAlternation = true;
      finishAlternative(frame);
      continue;
    } else if (ch === '^' || ch === '$') {
      frame.literal = null;
      continue;
    } else if (ch === ')') {
      const parent = stack.pop();
      if (!parent) return Infinity;
      closed = frame;
      frame = parent;
      if (closed.hasQuantifier) frame.hasQuantifier = true;
      if (closed.hasAlternation) frame.hasAlternation = true;
    } else if (ch !== '.') {
      set = characterSet(ch);
      literal = ch;
    }

    const quant = readQuantifier(pattern, index + 1);
    if (closed) {
      if (!quant && !closed.hasAlternation) {
        // `(\d{1,3})\.` reads like `\d{1,3}\.`: the last quantifier stays open.
        frame.work += frame.ways * closed.work;
        frame.ways *= closed.ways;
        frame.pending = closed.pending;
        continue;
      }
      finishAlternative(closed);
      frame.work += frame.ways * closed.doneWork;
      frame.ways *= closed.hasAlternation && alternativesExclude(closed.literals) ? 1 : closed.doneWays;
      if (!quant) continue;
    } else {
      settlePending(frame, quant?.optional ? ANY_CHARACTER : set, literal === ch ? plainTextSpacing(pattern, index) : 1);
      if (!quant) {
        if (literal === null) frame.literal = null;
        else if (frame.literal !== null) frame.literal += literal.toUpperCase();
        continue;
      }
    }

    if (quant.huge) return Infinity;
    if (quant.unbounded) {
      unboundedCount += 1;
      if (unboundedCount > MAX_UNBOUNDED_QUANTIFIERS) return Infinity;
    }
    if (closed && quant.repeats && (closed.hasQuantifier || closed.hasAlternation || closed.hasNestedGroup)) {
      return Infinity;
    }
    frame.literal = null;
    if (quant.repeats || quant.unbounded || quant.choices > 1) frame.hasQuantifier = true;
    frame.work += frame.ways * (quant.unbounded ? OPEN_ENDED_WORK : quant.choices);
    const choices = quant.unbounded ? OPEN_ENDED_WAYS : quant.choices;
    if (choices > 1) frame.pending = { choices, set };
    index = quant.endIndex;
  }

  if (stack.length > 0) return Infinity;
  finishAlternative(root);
  return root.doneWork;
}

/** Rewrites the spellings only patterns without the `u` flag allow, such as `\\-` or `[\\w-.]`. */
function unicodeSource(pattern: string): string {
  let source = '';
  let inClass = false;
  for (let index = 0; index < pattern.length; index += 1) {
    const ch = pattern[index]!;
    if (ch === '\\') {
      const next = pattern[index += 1]!;
      const plain = /[^\w^$\\.*+?()[\]{}|/]|[aeg-mo-qyzAC-RT-VX-Z]/.test(next);
      source += plain ? (inClass && next === '-' ? '\\-' : next) : ch + next;
      // A range cannot start or end with a set of characters.
      if (inClass && /[dDsSwW]/.test(next) && pattern[index + 1] === '-' && pattern[index + 2] !== ']') {
        source += '\\-';
        index += 1;
      }
    } else if (inClass) {
      inClass = ch !== ']';
      source += ch === '-' && /^\\[dDsSwW]/.test(pattern.slice(index + 1)) ? '\\-' : ch;
    } else if (ch === '[') {
      inClass = true;
      source += ch;
    } else if (ch === ']' || ch === '}' || (ch === '{' && !/^\{\d+(?:,\d*)?\}/.test(pattern.slice(index)))) {
      source += `\\${ch}`;
    } else if (ch === '{') {
      const end = pattern.indexOf('}', index);
      source += pattern.slice(index, end + 1);
      index = end;
    } else source += ch;
  }
  return source;
}

/** Matches a regular expression that cannot be used as plain text, and reports that. */
export function literalFallbackMatcher(search: string): CompiledLogMatcher {
  return Object.freeze({
    query: search,
    regex: true,
    regexError: true,
    pattern: null,
    testPattern: null,
    literalLower: foldCase(search),
    active: true,
  });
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
  const literalLower = foldCase(search);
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
  const work = regexWork(search);
  if (work > MAX_REGEX_WORK) return literalFallbackMatcher(search);
  if (work > MAX_NATIVE_REGEX_WORK) {
    const linear = compileSafePattern(unicodeSource(search), false, true);
    if (!linear) return literalFallbackMatcher(search);
    return Object.freeze({
      query: search,
      regex: true,
      regexError: false,
      pattern: new RegExp(linear.native.source, 'iuy'),
      testPattern: linear,
      linear,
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
    return literalFallbackMatcher(search);
  }
}

/** Finds non-overlapping highlight ranges for `matcher` inside `text`, bounded against large lines. */
export function findTextMatches(text: string, matcher: CompiledLogMatcher): readonly TextMatchRange[] {
  if (!matcher.active || !text) return [];
  const ranges: TextMatchRange[] = [];

  if (matcher.pattern) {
    const bounded = boundedSearchSlice(text);
    const spent = slowHighlightMs.get(matcher) ?? 0;
    if (spent > MAX_REGEX_PASS_MS) return ranges;
    const started = performance.now();
    const regex = matcher.pattern;
    const starts = matcher.linear?.starts(bounded);
    const next = (): RegExpExecArray | null => {
      if (starts) regex.lastIndex = starts.indexOf(1, regex.lastIndex);
      return regex.lastIndex < 0 ? null : regex.exec(bounded);
    };
    regex.lastIndex = 0;
    let match: RegExpExecArray | null;
    while (ranges.length < MAX_MATCHES_PER_LINE && (match = next()) !== null) {
      const length = match[0].length;
      if (length === 0) {
        regex.lastIndex += 1;
        if (regex.lastIndex > bounded.length) break;
        continue;
      }
      ranges.push({ start: match.index, end: match.index + length });
    }
    const took = performance.now() - started;
    if (took > SLOW_LINE_MS) slowHighlightMs.set(matcher, spent + took);
    return ranges;
  }

  const needle = matcher.literalLower;
  const haystack = foldCase(text);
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
  return matcher.testPattern
    ? matcher.testPattern.test(boundedSearchSlice(text))
    : foldCase(text).includes(matcher.literalLower);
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
    const messageLower = record.message.length > MAX_SEARCH_LINE_LENGTH
      ? foldCase(record.message) // Too long to keep a second copy.
      : (cache.messageLower ??= foldCase(record.message));
    if (messageLower.includes(needle)) return true;
  }
  if (record.source !== undefined) {
    const sourceLower = (cache.sourceLower ??= foldCase(record.source));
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
export function exportRecordsToJsonl(records: readonly NormalizedLogRecord[], head = 0): string {
  if (records.length === head) return '';
  const lines = new Array<string>(records.length - head);
  for (let index = head; index < records.length; index += 1) {
    lines[index - head] = serializeRecordToJson(records[index]!);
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
