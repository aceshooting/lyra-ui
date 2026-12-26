import { TEXT_QUOTE_LIMITS } from '../../internal/text-selection.js';
import { resolveIntlLocale } from '../../internal/intl-cache.js';

/** Resource ceilings for model-backed searches that cannot use a DOM `TextQuoteIndex` directly. */
export const VIEWER_SEARCH_QUERY_LIMIT = TEXT_QUOTE_LIMITS.maxQueryCodeUnits;
/** @internal */
export const VIEWER_SEARCH_WORK_LIMIT = TEXT_QUOTE_LIMITS.maxSearchWorkCodeUnits;
/** Matches a model-backed search retains (PDF, ebook, XML), the same ceiling as the DOM-text index. */
export const VIEWER_SEARCH_MATCH_LIMIT = TEXT_QUOTE_LIMITS.maxMatches;
/** Host highlights a capped renderer paints at once. */
export const VIEWER_PAINTED_HIGHLIGHT_LIMIT = 100;
/** Pages a paged viewer or page rail admits from a document. */
export const VIEWER_PAGE_COUNT_LIMIT = 100_000;

export interface BoundedViewerSearchQuery {
  needle: string;
  accepted: boolean;
}

export function boundedViewerSearchQuery(
  query: string,
  locale: string,
): BoundedViewerSearchQuery {
  // Queries are caller data; a non-string one searches for nothing instead of throwing.
  if (typeof query !== 'string') return { needle: '', accepted: true };
  if (query.length > VIEWER_SEARCH_QUERY_LIMIT) return { needle: '', accepted: false };
  const needle = query.trim().toLocaleLowerCase(resolveIntlLocale(locale));
  return needle.length <= VIEWER_SEARCH_QUERY_LIMIT
    ? { needle, accepted: true }
    : { needle: '', accepted: false };
}

/** Charges at least one unit per model field so empty-cell/page collections remain bounded too. */
export class ViewerSearchWorkBudget {
  private remaining: number;
  complete = true;

  constructor(maxWork = VIEWER_SEARCH_WORK_LIMIT) {
    this.remaining = Number.isFinite(maxWork)
      ? Math.min(VIEWER_SEARCH_WORK_LIMIT, Math.max(0, Math.floor(maxWork)))
      : VIEWER_SEARCH_WORK_LIMIT;
  }

  includes(value: string, needle: string, locale: string): boolean {
    return this.includesJoined([value], needle, locale);
  }

  /** Charges a validation-only field without copying or locale-folding its contents. */
  consume(value: string): boolean {
    if (this.remaining <= 0) {
      this.complete = false;
      return false;
    }
    const cost = Math.max(1, value.length);
    if (cost > this.remaining) {
      this.remaining = 0;
      this.complete = false;
      return false;
    }
    this.remaining -= cost;
    return true;
  }

  /** Reports whether a complete field can be admitted without mutating the remaining budget. */
  canConsume(value: string): boolean {
    return this.remaining > 0 && Math.max(1, value.length) <= this.remaining;
  }

  /** Prepares one field under the same source/output budget as a search. Reuse the result only
   * for an unchanged source and locale; undefined means folding could not fit the budget. */
  prepare(value: string, locale: string): string | undefined {
    return this.foldJoined([value], locale);
  }

  /** Searches logical concatenation without first joining an attacker-sized string collection. */
  includesJoined(values: Iterable<string>, needle: string, locale: string): boolean {
    return this.foldJoined(values, locale)?.includes(needle) ?? false;
  }

  private foldJoined(values: Iterable<string>, locale: string): string | undefined {
    const chunks: string[] = [];
    let retainedCodeUnits = 0;
    let exhaustedBeforeText = false;
    let asciiOnly = true;
    let inspectedAny = false;
    for (const value of values) {
      inspectedAny = true;
      if (this.remaining <= 0) {
        this.complete = false;
        exhaustedBeforeText = chunks.length === 0;
        break;
      }
      if (value.length === 0) {
        this.remaining--;
        continue;
      }
      const retainedLength = Math.min(value.length, this.remaining);
      const chunk = value.slice(0, retainedLength);
      chunks.push(chunk);
      retainedCodeUnits += retainedLength;
      if (asciiOnly && /[^\x00-\x7f]/u.test(chunk)) asciiOnly = false;
      this.remaining -= retainedLength;
      if (retainedLength !== value.length) {
        this.complete = false;
        break;
      }
    }
    if (!inspectedAny) {
      if (this.remaining <= 0) this.complete = false;
      else this.remaining--;
    }
    // Nothing could be read at all: that is "did not fit", not an empty field.
    if (exhaustedBeforeText) return undefined;
    // Locale lower-casing can expand source text (for example U+0130 becomes two code units in
    // English). Reserve output work before asking the engine to allocate the folded string. ASCII
    // is length-preserving; for non-ASCII input, four output code units per source code unit is a
    // conservative bound above the Unicode full-lowercase mappings implemented by supported
    // engines. Inputs that cannot fit both their source and possible folded output fail closed.
    const maximumFoldedCodeUnits = asciiOnly ? retainedCodeUnits : retainedCodeUnits * 4;
    // The source units are already charged, so the folded output must fit what remains now (empty
    // fields charged one unit each since entry).
    if (maximumFoldedCodeUnits > this.remaining) {
      this.remaining = 0;
      this.complete = false;
      return undefined;
    }
    const folded = chunks.join('').toLocaleLowerCase(resolveIntlLocale(locale));
    if (folded.length > this.remaining) {
      this.remaining = 0;
      this.complete = false;
      return undefined;
    }
    this.remaining -= folded.length;
    return folded;
  }

  get remainingWork(): number {
    return this.remaining;
  }

  get exhausted(): boolean {
    return this.remaining <= 0;
  }
}
