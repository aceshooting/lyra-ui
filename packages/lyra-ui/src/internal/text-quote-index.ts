// The occurrence index: case folding, query scanning and the per-content match cache. Kept apart
// from the scope and anchor builders so a view can build selection anchors without loading search.
import { caseFold } from './search-haystack.js';
import {
  incrementalScopeChanges,
  mapExpandedOffset,
  rangeFromOffsets,
  resolvedLimits,
  segmenterFor,
  type TextOffsetMapping,
  type TextQuoteMatch,
  type TextQuoteMatches,
  type TextQuoteScope,
} from './text-quote.js';
import { TEXT_QUOTE_LIMITS, WHITESPACE_CHAR_RE, normalizeQuoteText, type TextQuoteLimits } from './text-selection.js';

/** Occurrence offsets one index may retain across all cached queries (a few full match lists). */
const MAX_CACHED_MATCHES = 4 * TEXT_QUOTE_LIMITS.maxMatches;

/** Resource ceilings for the opt-in bounded fuzzy quote matcher. Every bound is enforced strictly
 *  so hostile inputs cannot trigger quadratic CPU blowup or unbounded allocations.
 * @internal
 */
export const TEXT_QUOTE_FUZZY_LIMITS = Object.freeze({
  /** Maximum folded quote length (UTF-16 code units) eligible for fuzzy fallback. */
  maxQuoteCodeUnits: 256,
  /** Hard ceiling on Levenshtein edit distance even if a caller requests a larger `maxDistance`. */
  maxEditDistance: 16,
  /** Maximum corpus length eligible for a full-corpus Sellers DP pass. */
  maxScanCodeUnits: 65_536,
  /** Maximum dynamic-programming cell evaluations permitted in one fuzzy resolution call. */
  maxWorkCells: 250_000,
  /** Maximum candidate windows admitted during seeded or context-anchored fuzzy resolution. */
  maxSeedCandidates: 64,
  /** Default edit-distance ceiling as a fraction of folded quote length when `maxDistance` is omitted. */
  defaultMaxDistanceRatio: 0.2,
});

/** Options for {@link TextQuoteIndex.resolve} and {@link resolveTextQuote}. */
export interface TextQuoteResolveOptions {
  /** Opt in to bounded approximate matching when exact and case-folded lookup find nothing.
   *  Default `false`. */
  readonly fuzzy?: boolean | undefined;
  /** Maximum Levenshtein edit distance admitted by fuzzy fallback. Clamped to
   *  `TEXT_QUOTE_FUZZY_LIMITS.maxEditDistance` and strictly below the folded quote length. */
  readonly maxDistance?: number | undefined;
}

/** Input anchor accepted by {@link TextQuoteIndex.resolve} and {@link resolveTextQuote}. */
export interface TextQuoteAnchorInput {
  readonly quote: string;
  readonly prefix?: string | undefined;
  readonly suffix?: string | undefined;
  readonly fuzzy?: boolean | undefined;
  readonly maxDistance?: number | undefined;
}

interface FuzzyCandidate {
  readonly start: number;
  readonly end: number;
  readonly distance: number;
  readonly contextScore: number;
}

interface FuzzyDpBuffers {
  prev: Int32Array;
  curr: Int32Array;
  prevStart: Int32Array;
  currStart: Int32Array;
}

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

function resolveMaxFuzzyDistance(quoteLength: number, raw: unknown): number {
  const hardMax = Math.min(TEXT_QUOTE_FUZZY_LIMITS.maxEditDistance, quoteLength - 1);
  if (raw === undefined || raw === null) {
    return Math.min(
      hardMax,
      Math.max(1, Math.floor(quoteLength * TEXT_QUOTE_FUZZY_LIMITS.defaultMaxDistanceRatio)),
    );
  }
  if (typeof raw !== 'number' || Number.isNaN(raw) || raw <= 0) return 0;
  if (!Number.isFinite(raw)) return hardMax;
  return Math.min(hardMax, Math.floor(raw));
}

/** Exact Levenshtein distance between two small strings, returning `maxDist + 1` once exceeded. */
function boundedEditDistance(pattern: string, candidate: string, maxDist: number): number {
  const m = pattern.length;
  const n = candidate.length;
  if (Math.abs(m - n) > maxDist) return maxDist + 1;
  let prev = new Int32Array(m + 1);
  let curr = new Int32Array(m + 1);
  for (let i = 0; i <= m; i++) prev[i] = i;
  for (let j = 1; j <= n; j++) {
    curr[0] = j;
    let rowMin = j;
    const ch = candidate.charCodeAt(j - 1);
    for (let i = 1; i <= m; i++) {
      const sub = prev[i - 1]! + (pattern.charCodeAt(i - 1) === ch ? 0 : 1);
      const del = curr[i - 1]! + 1;
      const ins = prev[i]! + 1;
      const cell = sub <= del ? (sub <= ins ? sub : ins) : (del <= ins ? del : ins);
      curr[i] = cell;
      if (cell < rowMin) rowMin = cell;
    }
    if (rowMin > maxDist) return maxDist + 1;
    const tmp = prev;
    prev = curr;
    curr = tmp;
  }
  return prev[m]!;
}

function trimFuzzyOuterSpaces(
  haystack: string,
  start: number,
  end: number,
  pattern: string,
  distance: number,
): { start: number; end: number; distance: number } {
  let s = start;
  let e = end;
  while (s < e && haystack.charCodeAt(s) === 0x20) s++;
  while (e > s && haystack.charCodeAt(e - 1) === 0x20) e--;
  if (s < e && (s !== start || e !== end)) {
    const trimmedDistance = boundedEditDistance(pattern, haystack.slice(s, e), distance);
    if (trimmedDistance <= distance) {
      return { start: s, end: e, distance: trimmedDistance };
    }
  }
  return { start, end, distance };
}

function isBetterFuzzyCandidate(
  next: FuzzyCandidate,
  current: FuzzyCandidate | null,
  patternLength: number,
): boolean {
  if (!current) return true;
  if (next.distance !== current.distance) return next.distance < current.distance;
  if (next.contextScore !== current.contextScore) return next.contextScore > current.contextScore;
  const nextLenDiff = Math.abs((next.end - next.start) - patternLength);
  const currentLenDiff = Math.abs((current.end - current.start) - patternLength);
  if (nextLenDiff !== currentLenDiff) return nextLenDiff < currentLenDiff;
  return next.start < current.start;
}

function mergeFuzzyWindows(
  rawWindows: Array<[number, number]>,
  maxMergedWidth: number,
): Array<[number, number]> {
  if (rawWindows.length <= 1) return rawWindows;
  rawWindows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const merged: Array<[number, number]> = [rawWindows[0]!];
  for (let i = 1; i < rawWindows.length; i++) {
    const [start, end] = rawWindows[i]!;
    const last = merged[merged.length - 1]!;
    if (start <= last[1] && Math.max(last[1], end) - last[0] <= maxMergedWidth) {
      if (end > last[1]) last[1] = end;
    } else {
      merged.push([start, end]);
    }
  }
  return merged;
}


type FoldedText = TextOffsetMapping;

interface CaseMappingSegment {
  text: string;
  rawStart: number;
  rawEnd: number;
}

function* caseMappingSegments(value: string, locale?: string): Generator<CaseMappingSegment> {
  for (const { segment, index } of segmenterFor(locale).segment(value)) {
    yield { text: segment, rawStart: index, rawEnd: index + segment.length };
  }
}

/** Locale-folds the complete string so contextual Unicode casing is preserved, while retaining a
 * sparse map only for graphemes whose UTF-16 length expands or contracts. Same-length documents
 * need no Segmenter and no per-character offset arrays; the sparse expansion map keeps values such
 * as English `İ` and Lithuanian accent-sensitive `I` aligned with DOM offsets. */
function foldText(value: string, locale?: string): FoldedText {
  const text = caseFold(value, locale);
  if (text.length === value.length) return { text, expansions: new Uint32Array() };

  let expansions = new Uint32Array(Math.min(64, Math.max(1, value.length)) * 4);
  let expansionCount = 0;
  const appendExpansion = (
    rawStart: number,
    rawEnd: number,
    foldedStart: number,
    foldedEnd: number,
  ): void => {
    if (expansionCount * 4 === expansions.length) {
      const nextCapacity = Math.min(value.length, Math.max(1, (expansions.length >> 2) * 2));
      const next = new Uint32Array(nextCapacity * 4);
      next.set(expansions);
      expansions = next;
    }
    const offset = expansionCount * 4;
    expansions[offset] = rawStart;
    expansions[offset + 1] = rawEnd;
    expansions[offset + 2] = foldedStart;
    expansions[offset + 3] = foldedEnd;
    expansionCount++;
  };
  let foldedStart = 0;
  for (const segment of caseMappingSegments(value, locale)) {
    // Length-changing special casing is grapheme-local. Contextual casing such as Greek final
    // sigma changes code points but not UTF-16 length, so it does not need an offset entry.
    const isolatedLength = caseFold(segment.text, locale).length;
    const foldedEnd = segment.rawEnd === value.length
      ? text.length
      : Math.min(text.length, foldedStart + isolatedLength);
    if (foldedEnd - foldedStart !== segment.rawEnd - segment.rawStart) {
      appendExpansion(segment.rawStart, segment.rawEnd, foldedStart, foldedEnd);
    }
    foldedStart = foldedEnd;
  }
  return { text, expansions: expansions.slice(0, expansionCount * 4) };
}

class PackedTextQuoteMatches implements TextQuoteMatches {
  constructor(
    readonly packedOffsets: Uint32Array,
    readonly matchCountExact: boolean,
    readonly scanComplete: boolean,
  ) {}

  get length(): number {
    return this.packedOffsets.length >> 1;
  }

  at(index: number): TextQuoteMatch | undefined {
    if (!Number.isInteger(index) || index < 0 || index >= this.length) return undefined;
    return {
      start: this.packedOffsets[index * 2]!,
      end: this.packedOffsets[index * 2 + 1]!,
    };
  }

  *[Symbol.iterator](): Iterator<TextQuoteMatch> {
    for (let index = 0; index < this.length; index++) yield this.at(index)!;
  }
}

function emptyMatches(matchCountExact: boolean, scanComplete = matchCountExact): TextQuoteMatches {
  return new PackedTextQuoteMatches(new Uint32Array(), matchCountExact, scanComplete);
}

/** An exact, allocation-light empty occurrence collection for viewer state initialization/reset. */
export function emptyTextQuoteMatches(): TextQuoteMatches {
  return emptyMatches(true, true);
}

function scanOccurrences(
  haystack: string,
  needle: string,
  foldedHaystack: FoldedText | undefined,
  maxMatches: number,
  scopeTruncated: boolean,
  startAt = 0,
): TextQuoteMatches {
  // Grown geometrically: most quotes occur a handful of times, and a zero-filled ceiling-sized
  // buffer per uncached scan cost 80 KB each.
  let packed = new Uint32Array(Math.min(maxMatches, 32) * 2);
  let count = 0;
  let scanComplete = true;
  let from = startAt;
  for (;;) {
    const index = haystack.indexOf(needle, from);
    if (index === -1) break;
    if (count >= maxMatches) {
      scanComplete = false;
      break;
    }
    if (count * 2 === packed.length) {
      const grown = new Uint32Array(Math.min(maxMatches, count * 2) * 2);
      grown.set(packed);
      packed = grown;
    }
    if (foldedHaystack) {
      packed[count * 2] = mapExpandedOffset(foldedHaystack, index, true, false);
      packed[count * 2 + 1] = mapExpandedOffset(foldedHaystack, index + needle.length, true, true);
    } else {
      packed[count * 2] = index;
      packed[count * 2 + 1] = index + needle.length;
    }
    count++;
    from = index + 1;
  }
  return new PackedTextQuoteMatches(
    packed.slice(0, count * 2),
    scanComplete && !scopeTruncated,
    scanComplete,
  );
}

export interface TextQuoteWorkBudget {
  remainingCodeUnits: number;
  /** Set only on a refused scan, so an exact fit does not signal lost work. */
  exhausted?: boolean;
}

/** Reusable per-content/per-locale occurrence index. Cached queries allocate packed offsets; a
 * caller supplies a fresh work budget for each logical operation so one paint pass cannot turn
 * N distinct highlights into N full-corpus scans. */
export class TextQuoteIndex {
  private readonly limits: TextQuoteLimits;
  private readonly occurrenceCache = new Map<string, TextQuoteMatches>();
  private cachedMatchCount = 0;
  private foldedScope?: FoldedText;
  private _scanCount = 0;
  scannedCodeUnits = 0;
  private _scope: TextQuoteScope;

  constructor(
    scope: TextQuoteScope,
    readonly locale?: string,
    limitOverrides?: Partial<TextQuoteLimits>,
  ) {
    this._scope = scope;
    this.limits = resolvedLimits(limitOverrides);
  }

  get scope(): TextQuoteScope {
    return this._scope;
  }

  /** Rebinds offset-to-node materialization after a structurally different but semantically
   * identical DOM paint, preserving the folded corpus and occurrence cache. */
  rebindScope(scope: TextQuoteScope): boolean {
    if (scope.text === this._scope.text && scope.truncated === this._scope.truncated) { this._scope = scope; return true; }
    const change = incrementalScopeChanges.get(scope);
    const previous = incrementalScopeChanges.get(this._scope);
    if (!change || change.owner !== previous?.owner || change.stableEnd === 0) return false;
    const stableEnd = Math.min(change.stableEnd, previous!.settledEnd);
    const budget = this.createWorkBudget();
    let foldedEnd = 0;
    if (this.foldedScope) {
      foldedEnd = mapExpandedOffset(this.foldedScope, stableEnd, false, false);
      const suffix = foldText(scope.text.slice(stableEnd), this.locale);
      const expansions = Array.isArray(this.foldedScope.expansions) ? this.foldedScope.expansions : Array.from(this.foldedScope.expansions);
      while (expansions.length && expansions[expansions.length - 4]! >= stableEnd) expansions.length -= 4;
      for (let i = 0; i < suffix.expansions.length; i += 4) expansions.push(
        suffix.expansions[i]! + stableEnd, suffix.expansions[i + 1]! + stableEnd,
        suffix.expansions[i + 2]! + foldedEnd, suffix.expansions[i + 3]! + foldedEnd);
      this.foldedScope = { text: this.foldedScope.text.slice(0, foldedEnd) + suffix.text, expansions };
    }
    this._scope = scope;
    this.cachedMatchCount = 0;
    for (const [key, cached] of this.occurrenceCache) {
      const insensitive = key.startsWith('i:');
      const needle = key.slice(2);
      const folded = insensitive ? this.foldedScope : undefined;
      const haystack = folded?.text ?? scope.text;
      let from = Math.max(0, (insensitive ? foldedEnd : stableEnd) - needle.length + 1);
      if (folded) from = mapExpandedOffset(folded, mapExpandedOffset(folded, from, true, false), false, false);
      if (!cached.scanComplete || !this.consumeWork(budget, haystack.length - from)) { this.occurrenceCache.delete(key); continue; }
      const rawFrom = folded ? mapExpandedOffset(folded, from, true, false) : from;
      let retained = 0, upper = cached.length;
      while (retained < upper) {
        const middle = (retained + upper) >>> 1;
        if (cached.at(middle)!.start < rawFrom) retained = middle + 1; else upper = middle;
      }
      this.scannedCodeUnits += haystack.length - from;
      const suffix = scanOccurrences(haystack, needle, folded, this.limits.maxMatches - retained, scope.truncated, from);
      if (retained === cached.length && suffix.length === 0 && cached.matchCountExact === suffix.matchCountExact) {
        this.cachedMatchCount += cached.length; continue;
      }
      const packed = new Uint32Array((retained + suffix.length) * 2);
      let count = 0;
      for (let i = 0; i < retained; i++) { const match = cached.at(i)!; packed[count++] = match.start; packed[count++] = match.end; }
      for (const match of suffix) { packed[count++] = match.start; packed[count++] = match.end; }
      const merged = new PackedTextQuoteMatches(packed, suffix.matchCountExact, suffix.scanComplete);
      if (this.cachedMatchCount + merged.length > MAX_CACHED_MATCHES) { this.occurrenceCache.delete(key); continue; }
      this.occurrenceCache.set(key, merged); this.cachedMatchCount += merged.length;
    }
    return true;
  }

  get scanCount(): number {
    return this._scanCount;
  }

  createWorkBudget(maxCodeUnits = this.limits.maxSearchWorkCodeUnits): TextQuoteWorkBudget {
    const bounded = Number.isFinite(maxCodeUnits)
      ? Math.min(this.limits.maxSearchWorkCodeUnits, Math.max(0, Math.floor(maxCodeUnits)))
      : this.limits.maxSearchWorkCodeUnits;
    return { remainingCodeUnits: bounded };
  }

  private consumeWork(budget: TextQuoteWorkBudget, amount: number): boolean {
    if (!Number.isFinite(budget.remainingCodeUnits) || budget.remainingCodeUnits < amount) {
      budget.exhausted = true;
      return false;
    }
    budget.remainingCodeUnits -= amount;
    return true;
  }

  /** `undefined` for absent optional text (JSON carries it as `null` as often as omitted), `null`
   * for an unusable value: not a string, or beyond the query ceiling. */
  private boundedQuery(value: unknown): string | null | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value !== 'string' || value.length > this.limits.maxQueryCodeUnits) return null;
    const normalized = normalizeQuoteText(value);
    return normalized.length <= this.limits.maxQueryCodeUnits ? normalized : null;
  }

  private foldedFor(budget: TextQuoteWorkBudget): FoldedText | null {
    if (this.foldedScope) return this.foldedScope;
    if (!this.consumeWork(budget, this.scope.text.length)) return null;
    this.foldedScope = foldText(this.scope.text, this.locale);
    return this.foldedScope;
  }

  /** Least-recently-used: `occurrences()` re-inserts every hit, so iteration order is recency. */
  private cache(key: string, matches: TextQuoteMatches): void {
    if (this.limits.maxCacheEntries === 0) return;
    for (const [oldestKey, oldest] of this.occurrenceCache) {
      if (
        this.occurrenceCache.size < this.limits.maxCacheEntries &&
        this.cachedMatchCount + matches.length <= MAX_CACHED_MATCHES
      ) {
        break;
      }
      this.occurrenceCache.delete(oldestKey);
      this.cachedMatchCount -= oldest.length;
    }
    this.occurrenceCache.set(key, matches);
    this.cachedMatchCount += matches.length;
  }

  private occurrences(
    needle: string,
    caseInsensitive: boolean,
    budget: TextQuoteWorkBudget,
  ): TextQuoteMatches {
    const searchableNeedle = caseInsensitive ? caseFold(needle, this.locale) : needle;
    if (searchableNeedle.length > this.limits.maxQueryCodeUnits) {
      return emptyMatches(false, false);
    }
    const folded = caseInsensitive ? this.foldedFor(budget) ?? undefined : undefined;
    if (caseInsensitive && !folded) return emptyMatches(false, false);
    const haystack = folded?.text ?? this.scope.text;
    const key = `${caseInsensitive ? 'i' : 's'}:${searchableNeedle}`;
    const cached = this.occurrenceCache.get(key);
    if (cached) {
      this.occurrenceCache.delete(key);
      this.occurrenceCache.set(key, cached);
      return cached;
    }
    if (searchableNeedle.length > haystack.length) {
      const result = emptyMatches(!this.scope.truncated, true);
      this.cache(key, result);
      return result;
    }
    if (!this.consumeWork(budget, haystack.length)) return emptyMatches(false, false);
    this._scanCount++;
    this.scannedCodeUnits += haystack.length;
    const result = scanOccurrences(
      haystack,
      searchableNeedle,
      folded,
      this.limits.maxMatches,
      this.scope.truncated,
    );
    this.cache(key, result);
    return result;
  }

  search(query: string, budget = this.createWorkBudget()): TextQuoteMatches {
    const needle = this.boundedQuery(query);
    if (needle === null) return emptyMatches(false, false);
    if (!needle) return emptyMatches(true, true);
    return this.occurrences(needle, true, budget);
  }

  resolve(
    anchor: TextQuoteAnchorInput,
    budget = this.createWorkBudget(),
    options?: TextQuoteResolveOptions,
  ): TextQuoteMatch | null {
    // Anchors are caller data (often deserialized JSON, sometimes accessor-backed): one malformed
    // anchor resolves to nothing rather than throwing out of a whole highlight paint pass.
    let fields: unknown[];
    let fuzzyFlag: unknown;
    let maxDistanceInput: unknown;
    try {
      fields = [anchor.quote, anchor.prefix, anchor.suffix];
      fuzzyFlag = options && 'fuzzy' in options ? options.fuzzy : anchor.fuzzy;
      maxDistanceInput = options && 'maxDistance' in options ? options.maxDistance : anchor.maxDistance;
    } catch {
      return null;
    }
    const quote = this.boundedQuery(fields[0]);
    const prefix = this.boundedQuery(fields[1]);
    const suffix = this.boundedQuery(fields[2]);
    if (!quote || prefix === null || suffix === null) return null;

    let candidates = this.occurrences(quote, false, budget);
    if (candidates.length === 0 && candidates.scanComplete) {
      candidates = this.occurrences(quote, true, budget);
    }
    const first = candidates.at(0);
    if (!first) {
      if (fuzzyFlag === true && candidates.scanComplete) {
        return this.resolveFuzzy(quote, prefix, suffix, maxDistanceInput, budget);
      }
      return null;
    }
    if (!prefix && !suffix) return first;
    // Context is a disambiguator, not a best-effort hint. Returning an admitted prefix candidate
    // when a resource ceiling omitted a later one can silently resolve to the wrong passage.
    if (!candidates.matchCountExact) return null;

    const foldedScope = this.foldedFor(budget);
    if (!foldedScope) return null;
    const foldedPrefix = prefix ? caseFold(prefix, this.locale) : undefined;
    const foldedSuffix = suffix ? caseFold(suffix, this.locale) : undefined;
    let best = first;
    let bestScore = -1;
    for (const candidate of candidates) {
      const foldedStart = mapExpandedOffset(foldedScope, candidate.start, false, false);
      const foldedEnd = mapExpandedOffset(foldedScope, candidate.end, false, true);
      const score = this.scoreFoldedContext(
        foldedScope.text,
        foldedStart,
        foldedEnd,
        foldedPrefix,
        foldedSuffix,
        budget,
      );
      if (score === null) return null;
      if (score > bestScore) {
        bestScore = score;
        best = candidate;
      }
    }
    return best;
  }

  private scoreFoldedContext(
    foldedText: string,
    foldedStart: number,
    foldedEnd: number,
    foldedPrefix: string | undefined,
    foldedSuffix: string | undefined,
    budget: TextQuoteWorkBudget,
  ): number | null {
    const contextWork = (foldedPrefix?.length ?? 0) + (foldedSuffix?.length ?? 0);
    if (contextWork === 0) return 0;
    if (!this.consumeWork(budget, contextWork)) return null;
    let score = 0;
    if (foldedPrefix) {
      let beforeEnd = foldedStart;
      while (beforeEnd > 0 && WHITESPACE_CHAR_RE.test(foldedText[beforeEnd - 1]!)) {
        if (!this.consumeWork(budget, 1)) return null;
        beforeEnd--;
      }
      if (foldedText.endsWith(foldedPrefix, beforeEnd)) score++;
    }
    if (foldedSuffix) {
      let afterStart = foldedEnd;
      while (afterStart < foldedText.length && WHITESPACE_CHAR_RE.test(foldedText[afterStart]!)) {
        if (!this.consumeWork(budget, 1)) return null;
        afterStart++;
      }
      if (foldedText.startsWith(foldedSuffix, afterStart)) score++;
    }
    return score;
  }

  private resolveFuzzy(
    quote: string,
    prefix: string | undefined,
    suffix: string | undefined,
    rawMaxDistance: unknown,
    budget: TextQuoteWorkBudget,
  ): TextQuoteMatch | null {
    // The completed case-insensitive scan that leads here already folded the scope.
    const foldedScope = this.foldedFor(budget)!;
    const haystack = foldedScope.text;
    if (haystack.length === 0) return null;

    const pattern = caseFold(quote, this.locale);
    const m = pattern.length;
    if (m < 2 || m > TEXT_QUOTE_FUZZY_LIMITS.maxQuoteCodeUnits) return null;

    const maxDist = resolveMaxFuzzyDistance(m, rawMaxDistance);
    if (maxDist <= 0) return null;

    const foldedPrefix = prefix ? caseFold(prefix, this.locale) : undefined;
    const foldedSuffix = suffix ? caseFold(suffix, this.locale) : undefined;
    const buffers: FuzzyDpBuffers = {
      prev: new Int32Array(m + 1),
      curr: new Int32Array(m + 1),
      prevStart: new Int32Array(m + 1),
      currStart: new Int32Array(m + 1),
    };
    const state: {
      best: FuzzyCandidate | null;
      bestDistance: number;
      remainingWorkCells: number;
      budgetExhausted: boolean;
    } = {
      best: null,
      bestDistance: maxDist,
      remainingWorkCells: TEXT_QUOTE_FUZZY_LIMITS.maxWorkCells,
      budgetExhausted: false,
    };

    const scanWindow = (windowStart: number, windowEnd: number): void => {
      const n = windowEnd - windowStart;
      const cells = m * n;
      if (cells > state.remainingWorkCells || !this.consumeWork(budget, n)) {
        state.budgetExhausted = true;
        return;
      }
      state.remainingWorkCells -= cells;

      let { prev, curr, prevStart, currStart } = buffers;
      for (let i = 0; i <= m; i++) {
        prev[i] = i;
        prevStart[i] = windowStart;
      }
      for (let offset = 0; offset < n; offset++) {
        const pos = windowStart + offset;
        const ch = haystack.charCodeAt(pos);
        curr[0] = 0;
        currStart[0] = pos + 1;
        for (let i = 1; i <= m; i++) {
          const sub = prev[i - 1]! + (pattern.charCodeAt(i - 1) === ch ? 0 : 1);
          const del = curr[i - 1]! + 1;
          const ins = prev[i]! + 1;
          let cell = sub;
          let start = prevStart[i - 1]!;
          if (del < cell) {
            cell = del;
            start = currStart[i - 1]!;
          }
          if (ins < cell) {
            cell = ins;
            start = prevStart[i]!;
          }
          curr[i] = cell;
          currStart[i] = start;
        }
        const dist = curr[m]!;
        const rawEnd = pos + 1;
        const rawStart = currStart[m]!;
        if (dist <= state.bestDistance && rawStart < rawEnd) {
          const trimmed = trimFuzzyOuterSpaces(haystack, rawStart, rawEnd, pattern, dist);
          if (trimmed.distance <= state.bestDistance && trimmed.start < trimmed.end) {
            const contextScore = this.scoreFoldedContext(
              haystack,
              trimmed.start,
              trimmed.end,
              foldedPrefix,
              foldedSuffix,
              budget,
            );
            if (contextScore === null) {
              state.budgetExhausted = true;
              return;
            }
            const candidate: FuzzyCandidate = {
              start: trimmed.start,
              end: trimmed.end,
              distance: trimmed.distance,
              contextScore,
            };
            if (isBetterFuzzyCandidate(candidate, state.best, m)) {
              state.best = candidate;
              state.bestDistance = candidate.distance;
            }
          }
        }
        const tmpRow = prev;
        prev = curr;
        curr = tmpRow;
        const tmpStart = prevStart;
        prevStart = currStart;
        currStart = tmpStart;
      }
      buffers.prev = prev;
      buffers.curr = curr;
      buffers.prevStart = prevStart;
      buffers.currStart = currStart;
    };

    if (
      haystack.length <= TEXT_QUOTE_FUZZY_LIMITS.maxScanCodeUnits &&
      m * haystack.length <= TEXT_QUOTE_FUZZY_LIMITS.maxWorkCells
    ) {
      scanWindow(0, haystack.length);
    } else {
      const windows = this.collectFuzzySeedWindows(
        haystack,
        pattern,
        maxDist,
        foldedPrefix,
        foldedSuffix,
        budget,
      );
      const maxMergedWidth = Math.max(m + 2 * maxDist + 8, Math.min(2 * m + 4 * maxDist, 1_024));
      for (const [start, end] of mergeFuzzyWindows(windows, maxMergedWidth)) {
        scanWindow(start, end);
        if (state.budgetExhausted) break;
      }
    }

    if (state.budgetExhausted || !state.best) return null;
    let foldedStart = state.best.start;
    let foldedEnd = state.best.end;
    if (
      foldedStart > 0 &&
      isLowSurrogate(haystack.charCodeAt(foldedStart)) &&
      isHighSurrogate(haystack.charCodeAt(foldedStart - 1))
    ) {
      foldedStart--;
    }
    if (
      foldedEnd < haystack.length &&
      foldedEnd > foldedStart &&
      isHighSurrogate(haystack.charCodeAt(foldedEnd - 1)) &&
      isLowSurrogate(haystack.charCodeAt(foldedEnd))
    ) {
      foldedEnd++;
    }
    const start = mapExpandedOffset(foldedScope, foldedStart, true, false);
    const end = mapExpandedOffset(foldedScope, foldedEnd, true, true);
    if (start < 0 || end <= start || end > this.scope.text.length) return null;
    return { start, end };
  }

  private collectFuzzySeedWindows(
    haystack: string,
    pattern: string,
    maxDist: number,
    foldedPrefix: string | undefined,
    foldedSuffix: string | undefined,
    budget: TextQuoteWorkBudget,
  ): Array<[number, number]> {
    const windows: Array<[number, number]> = [];
    const m = pattern.length;
    const cap = TEXT_QUOTE_FUZZY_LIMITS.maxSeedCandidates;
    const pad = maxDist + 4;

    const pushAnchorHits = (needle: string, beforeQuote: boolean, limit: number): void => {
      let from = 0;
      let hits = 0;
      while (hits < limit && windows.length < cap && from < haystack.length) {
        const hit = haystack.indexOf(needle, from);
        const scanned = hit === -1 ? haystack.length - from : hit - from + needle.length;
        if (!this.consumeWork(budget, scanned)) return;
        if (hit === -1) break;
        hits++;
        if (beforeQuote) {
          let anchorStart = hit + needle.length;
          let skipped = 0;
          while (anchorStart < haystack.length && skipped < 8 && WHITESPACE_CHAR_RE.test(haystack[anchorStart]!)) {
            anchorStart++;
            skipped++;
          }
          windows.push([
            Math.max(0, anchorStart - maxDist),
            Math.min(haystack.length, anchorStart + m + pad),
          ]);
        } else {
          let anchorEnd = hit;
          let skipped = 0;
          while (anchorEnd > 0 && skipped < 8 && WHITESPACE_CHAR_RE.test(haystack[anchorEnd - 1]!)) {
            anchorEnd--;
            skipped++;
          }
          windows.push([
            Math.max(0, anchorEnd - m - pad),
            Math.min(haystack.length, anchorEnd + maxDist),
          ]);
        }
        from = hit + 1;
      }
    };

    if (foldedPrefix && foldedPrefix.length >= 2) {
      pushAnchorHits(foldedPrefix, true, Math.ceil(cap / 2));
    }
    if (foldedSuffix && foldedSuffix.length >= 2) {
      pushAnchorHits(foldedSuffix, false, Math.ceil(cap / 2));
    }

    // Pigeonhole exact-chunk seeding: at least one of (maxDist + 1) disjoint slices of `pattern`
    // must appear verbatim inside any match at Levenshtein distance <= maxDist.
    const pieceCount = maxDist + 1;
    const minPieceLength = Math.floor(m / pieceCount);
    if (minPieceLength >= 3 && windows.length < cap) {
      const perPieceCap = Math.max(4, Math.ceil((cap - windows.length) / pieceCount));
      for (let p = 0; p < pieceCount && windows.length < cap; p++) {
        const pieceOffset = Math.floor((p * m) / pieceCount);
        const pieceEnd = p === pieceCount - 1 ? m : Math.floor(((p + 1) * m) / pieceCount);
        const piece = pattern.slice(pieceOffset, pieceEnd);
        let from = 0;
        let hits = 0;
        while (hits < perPieceCap && windows.length < cap && from < haystack.length) {
          const hit = haystack.indexOf(piece, from);
          const scanned = hit === -1 ? haystack.length - from : hit - from + piece.length;
          if (!this.consumeWork(budget, scanned)) return windows;
          if (hit === -1) break;
          hits++;
          const expectedStart = hit - pieceOffset;
          windows.push([
            Math.max(0, expectedStart - maxDist),
            Math.min(haystack.length, expectedStart + m + maxDist),
          ]);
          from = hit + 1;
        }
      }
    }

    return windows;
  }
}

/** The text of a viewer's root and its index. A change of the markup alone, such as the `<mark>` elements
 *  of the fallback highlighter, keeps the folded text and the occurrences found so far. */
export class TextScopeCache {
  scope?: TextQuoteScope | undefined;
  #index?: TextQuoteIndex | undefined;
  /** How often the text was read, had other content, and had other nodes. */
  builds = 0;
  contentGeneration = 0;
  nodeGeneration = 0;

  constructor(
    private readonly build: (root: Element) => TextQuoteScope,
    private readonly locale: () => string,
  ) {}

  get scanCount(): number {
    return this.#index?.scanCount ?? 0;
  }

  /** Forgets the text without counting a change. */
  clear(): void {
    this.scope = undefined;
    this.#index = undefined;
  }

  invalidate(): void {
    this.clear();
    this.contentGeneration++;
    this.nodeGeneration++;
  }

  syncLocale(): void {
    if (this.#index?.locale !== this.locale()) this.#index = undefined;
  }

  /** Reads the text of `root` again and returns whether it is another one. */
  refresh(root: Element): boolean {
    const previous = this.scope;
    const next = this.scope = this.build(root);
    this.builds++;
    this.nodeGeneration++;
    if (!previous || previous.text !== next.text || previous.truncated !== next.truncated) {
      this.#index = undefined;
      this.contentGeneration++;
      return true;
    }
    if (this.#index && !this.#index.rebindScope(next)) this.#index = undefined;
    return false;
  }

  scopeOf(root: Element): TextQuoteScope {
    if (!this.scope) {
      this.scope = this.build(root);
      this.builds++;
    }
    return this.scope;
  }

  indexOf(root: Element): TextQuoteIndex {
    const scope = this.scopeOf(root);
    this.syncLocale();
    if (this.#index?.scope !== scope) this.#index = createTextQuoteIndex(scope, this.locale());
    return this.#index!;
  }
}

export function createTextQuoteIndex(
  scope: TextQuoteScope,
  locale?: string,
  limitOverrides?: Partial<TextQuoteLimits>,
): TextQuoteIndex {
  return new TextQuoteIndex(scope, locale, limitOverrides);
}

/** Resolves within the bounded scope/index. Quotes after a truncated corpus prefix or beyond an
 * occurrence/work ceiling are intentionally unresolved rather than allocating without limit.
 * @internal
 */
export function resolveTextQuote(
  scope: TextQuoteScope,
  anchor: TextQuoteAnchorInput,
  locale?: string,
  options?: TextQuoteResolveOptions,
): Range | null {
  const match = createTextQuoteIndex(scope, locale).resolve(anchor, undefined, options);
  return match ? rangeFromOffsets(scope, match.start, match.end) : null;
}

/** Every retained occurrence of `query` in `scope`, packed as offsets. `matchCountExact=false`
 * makes corpus/match/query/work truncation explicit to search-event callers.
 * @internal
 */
export function findTextQuoteMatches(
  scope: TextQuoteScope,
  query: string,
  locale?: string,
  limitOverrides?: Partial<TextQuoteLimits>,
): TextQuoteMatches {
  return createTextQuoteIndex(scope, locale, limitOverrides).search(query);
}

