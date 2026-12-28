import { isRuntimeArray } from '../../../internal/object-guards.js';
import { finiteCount } from '../../../internal/numbers.js';

/** Tokens mounted when `max-tokens-visible` is omitted or non-finite. Explicit zero stays unlimited. */
export const IMPLICIT_TOKEN_LIMIT = 200;

/** Keyed view entry for one token in the list. */
export interface TokenEntry {
  readonly token: string;
  readonly index: number;
  readonly key: string;
}

/** Memoized slice for the mounted token window. */
export interface TokenWindowCache {
  readonly entries: readonly TokenEntry[];
  readonly start: number;
  readonly limit: number;
  readonly result: readonly TokenEntry[];
}

/**
 * `delimiter` accepts `null` to keep drafts whole and disable delimiter commit keys,
 * which the default string converter can't express: a missing attribute leaves the property at its
 * declared default, and `delimiter=""` would otherwise reach `''.split('')` and explode a draft into
 * individual characters. Both `delimiter="none"` and `delimiter=""` therefore map to `null`;
 * removing the attribute restores the `,` default.
 */
export const delimiterConverter = {
  fromAttribute: (value: string | null): string | null => {
    if (value === null) return ',';
    return value === '' || value === 'none' ? null : value;
  },
};

/** The single characters (code points, so an astral glyph stays whole) of a `delimiter`, each
 *  one a separator on its own; `null` or empty yields none. */
export function delimiterSet(delimiter: string | null): ReadonlySet<string> {
  return new Set(delimiter ? Array.from(delimiter) : []);
}

/** Splits `text` at every character of the `delimiter` set; `null` or empty keeps `text` whole.
 *  Entries are not trimmed here. */
function splitDelimited(text: string, delimiter: string | null): string[] {
  const separators = delimiterSet(delimiter);
  if (!separators.size) return [text];
  const parts: string[] = [];
  let current = '';
  for (const char of text) {
    if (separators.has(char)) {
      parts.push(current);
      current = '';
    } else current += char;
  }
  parts.push(current);
  return parts;
}

/** Splits an assigned string at every character of the `delimiter` set (comma when none) into
 *  trimmed, non-empty tokens. */
export function parseDelimited(text: string, delimiter: string | null): readonly string[] {
  return Object.freeze(splitDelimited(text, delimiter || ',').map((part) => part.trim()).filter(Boolean));
}

/** Normalizes an untrusted array into a frozen `readonly string[]`, dropping non-strings safely. */
export function normalizeStringArray(value: unknown): readonly string[] {
  if (!isRuntimeArray(value)) return Object.freeze([]);
  try {
    const normalized: string[] = [];
    for (const entry of value) {
      if (typeof entry === 'string') normalized.push(entry);
    }
    return Object.freeze(normalized);
  } catch {
    return Object.freeze([]);
  }
}

/** The `value` attribute holds either a JSON array (the reflected form, used verbatim) or
 *  delimiter-separated text, which the `defaultValue` setter splits on `delimiter` or comma when unset. */
export const stringArrayConverter = {
  fromAttribute: (value: string | null): readonly string[] | string | null => {
    if (value === null) return null;
    try {
      const parsed: unknown = JSON.parse(value);
      if (Array.isArray(parsed)) return normalizeStringArray(parsed);
    } catch {
      // Not JSON: delimiter-separated text.
    }
    return value;
  },
  toAttribute: (value: readonly string[] | null): string | null =>
    value == null ? null : JSON.stringify(value),
};

/** Normalizes `min-tags`/`max-tags` to a whole count >= 0, or `null` when unset/negative/non-finite. */
export function normalizeTagLimit(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0
    ? finiteCount(Math.floor(value))
    : null;
}

/** Normalizes `max-tokens-visible`: `0` means unlimited, `>= 1` truncates, otherwise falls back to default (`null`). */
export function normalizeVisibleTokenLimit(next: number | null): number | null {
  if (typeof next === 'number' && Number.isFinite(next)) {
    if (next === 0) return 0;
    if (next > 0) {
      const truncated = Math.trunc(next);
      return truncated >= 1 ? truncated : null;
    }
  }
  return null;
}

/** Assigns stable per-occurrence keys so duplicate tokens preserve distinct DOM identity in `repeat()`. */
export function buildTokenEntries(values: readonly string[]): TokenEntry[] {
  const occurrences = new Map<string, number>();
  return values.map((token, index) => {
    const count = occurrences.get(token) ?? 0;
    occurrences.set(token, count + 1);
    return { token, index, key: `${token.length}:${token}:${count}` };
  });
}

/** Computes the active visible window of tokens anchored to the current edit or roving index. */
export function resolveVisibleTokenWindow(
  entries: readonly TokenEntry[],
  maxTokensVisible: number,
  anchor: number,
  currentWindowStart: number,
  cache: TokenWindowCache | undefined,
): { readonly entries: readonly TokenEntry[]; readonly windowStart: number; readonly cache: TokenWindowCache | undefined } {
  const limit = finiteCount(maxTokensVisible);
  if (!limit || entries.length <= limit) {
    return { entries, windowStart: currentWindowStart, cache: undefined };
  }
  const lastStart = entries.length - limit;
  let start = Math.min(currentWindowStart, lastStart);
  if (anchor < start || anchor >= start + limit) {
    start = Math.min(Math.floor(anchor / limit) * limit, lastStart);
  }
  if (cache && cache.entries === entries && cache.start === start && cache.limit === limit) {
    return { entries: cache.result, windowStart: start, cache };
  }
  const result = entries.slice(start, start + limit);
  return { entries: result, windowStart: start, cache: { entries, start, limit, result } };
}

/** Resolves the next/previous page start index from the current first visible token index. */
export function computePagedWindowStart(
  firstVisibleIndex: number,
  totalLength: number,
  maxTokensVisible: number,
  direction: -1 | 1,
): number | null {
  const limit = finiteCount(maxTokensVisible);
  if (!limit) return null;
  const index = (direction > 0 ? Math.floor(firstVisibleIndex / limit) + 1 : Math.ceil(firstVisibleIndex / limit) - 1) * limit;
  if (index < 0 || index >= totalLength) return null;
  return index;
}

/** Splits and deduplicates draft candidates against existing values and available capacity. */
export function partitionDraftCandidates(
  draft: string,
  delimiter: string | null,
  existing: readonly string[],
  allowDuplicates: boolean,
  capacity: number,
): { readonly added: string[]; readonly overflow: string[] } {
  const candidates = splitDelimited(draft, delimiter);
  const seen = allowDuplicates ? null : new Set(existing);
  const added: string[] = [];
  const overflow: string[] = [];
  for (const candidate of candidates) {
    const token = candidate.trim();
    if (!token || seen?.has(token)) continue;
    if (added.length >= capacity) {
      overflow.push(token);
      continue;
    }
    seen?.add(token);
    added.push(token);
  }
  return { added, overflow };
}

/** Re-validates candidate tokens against live value/limit state after cancelable request events. */
export function filterLiveAddedTokens(
  added: readonly string[],
  existing: readonly string[],
  allowDuplicates: boolean,
  maxLimit: number | null,
): { readonly live: string[]; readonly rejected: string[] } {
  const live = [...existing];
  const liveSeen = allowDuplicates ? null : new Set(live);
  const rejected: string[] = [];
  for (const token of added) {
    if (liveSeen?.has(token)) continue;
    if (maxLimit !== null && live.length >= maxLimit) {
      rejected.push(token);
      continue;
    }
    liveSeen?.add(token);
    live.push(token);
  }
  return { live, rejected };
}
