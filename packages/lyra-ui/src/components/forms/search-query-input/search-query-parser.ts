import { foldCase } from '../../../internal/search-haystack.js';
import { snapshotPublicCollection } from '../../../internal/collection-snapshot.js';
import { finiteInteger } from '../../../internal/numbers.js';

/** Supported facet comparison operators in `<lr-search-query-input>`. */
export type LyraSearchOperator = ':' | '!=' | '>' | '>=' | '<' | '<=';

/** Runtime ordered list of every supported search query operator. */
export const LYRA_SEARCH_OPERATORS: readonly LyraSearchOperator[] = Object.freeze([
  ':',
  '!=',
  '>',
  '>=',
  '<',
  '<=',
]);

const OPERATOR_SET: ReadonlySet<string> = new Set(LYRA_SEARCH_OPERATORS);

/** An autocomplete value option belonging to a {@linkcode LyraSearchFacet}. */
export interface LyraSearchFacetOption {
  readonly value: string;
  readonly label?: string;
  readonly description?: string;
}

/** A searchable facet schema powering autocomplete and structured token parsing. */
export interface LyraSearchFacet {
  readonly key: string;
  readonly label?: string;
  readonly description?: string;
  readonly operators?: readonly LyraSearchOperator[];
  readonly options?: readonly LyraSearchFacetOption[];
  readonly negated?: boolean;
}

/** A parsed facet or free-text token within a search query. */
export type LyraSearchQueryToken =
  | {
      readonly kind: 'facet';
      readonly key: string;
      readonly operator: LyraSearchOperator;
      readonly value: string;
      readonly negated: boolean;
      readonly raw: string;
    }
  | {
      readonly kind: 'text';
      readonly value: string;
      readonly raw: string;
    };

/** A facet-only query token rendered as a removable chip. */
export type LyraSearchFacetToken = Extract<LyraSearchQueryToken, { readonly kind: 'facet' }>;

/** A contextual suggestion row presented in the autocomplete listbox. */
export type LyraSearchSuggestion =
  | {
      readonly id: string;
      readonly kind: 'facet';
      readonly key: string;
      readonly label: string;
      readonly description?: string;
      readonly negated: boolean;
      readonly insertText: string;
    }
  | {
      readonly id: string;
      readonly kind: 'operator';
      readonly key: string;
      readonly operator: LyraSearchOperator;
      readonly negated: boolean;
      readonly label: string;
      readonly description?: string;
      readonly insertText: string;
    }
  | {
      readonly id: string;
      readonly kind: 'option';
      readonly key: string;
      readonly operator: LyraSearchOperator;
      readonly negated: boolean;
      readonly value: string;
      readonly label: string;
      readonly description?: string;
      readonly rawToken: string;
    };

/** Default upper bound on parsed tokens per query. */
export const DEFAULT_MAX_SEARCH_TOKENS = 50;
/** Hard upper bound on parsed tokens to keep parsing and DOM work bounded. */
export const MAX_ALLOWED_SEARCH_TOKENS = 1000;
const MAX_FACETS = 250;
const MAX_FACET_OPTIONS = 250;
const MAX_FACET_SNAPSHOT_NODES = 20_000;
const MAX_QUERY_SCAN_CHARS = 32_768;
const MAX_SUGGESTIONS = 50;

const EMPTY_FACETS: readonly LyraSearchFacet[] = Object.freeze([]);
const EMPTY_TOKENS: readonly LyraSearchQueryToken[] = Object.freeze([]);

/** Normalizes `maxTokens` into a safe positive integer within `[1, 1000]`. */
export function normalizeMaxSearchTokens(value: number | null | undefined): number {
  if (typeof value !== 'number') return DEFAULT_MAX_SEARCH_TOKENS;
  return finiteInteger(value, DEFAULT_MAX_SEARCH_TOKENS, 1, MAX_ALLOWED_SEARCH_TOKENS);
}

function isWhitespaceCode(code: number): boolean {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 12;
}

function isAsciiLetterOrUnderscore(code: number): boolean {
  return (code >= 65 && code <= 90) || (code >= 97 && code <= 122) || code === 95;
}

function isFacetKeyChar(code: number): boolean {
  return (
    isAsciiLetterOrUnderscore(code) ||
    (code >= 48 && code <= 57) ||
    code === 45 || // '-'
    code === 46 // '.'
  );
}

function isValidFacetKey(key: string): boolean {
  if (key.length === 0 || key.length > 128) return false;
  if (!isAsciiLetterOrUnderscore(key.charCodeAt(0))) return false;
  for (let i = 1; i < key.length; i += 1) {
    if (!isFacetKeyChar(key.charCodeAt(i))) return false;
  }
  return true;
}

function isSearchOperator(value: unknown): value is LyraSearchOperator {
  return typeof value === 'string' && OPERATOR_SET.has(value);
}

/**
 * Safely detaches and normalizes caller-supplied facet definitions through the shared bounded
 * collection boundary. Revoked proxies, throwing getters, sparse arrays, cyclic objects, and
 * prototype-polluting keys never throw or hang.
 */
export function sanitizeSearchFacets(
  raw: unknown,
  view?: Window | null,
): readonly LyraSearchFacet[] {
  if (raw == null) return EMPTY_FACETS;
  const snapshot = snapshotPublicCollection(raw, view, {
    limits: { entries: MAX_FACETS, nodes: MAX_FACET_SNAPSHOT_NODES, depth: 6 },
    nestedArrayPrefix: true,
  });
  if (!Array.isArray(snapshot) || snapshot.length === 0) return EMPTY_FACETS;

  const seenKeys = new Set<string>();
  const result: LyraSearchFacet[] = [];
  for (let i = 0; i < snapshot.length && result.length < MAX_FACETS; i += 1) {
    const entry = snapshot[i] as Record<string, unknown> | null | undefined;
    if (!entry || typeof entry !== 'object') continue;
    const rawKey = typeof entry['key'] === 'string' ? entry['key'].trim() : '';
    if (!isValidFacetKey(rawKey) || seenKeys.has(rawKey)) continue;
    seenKeys.add(rawKey);

    const rawLabel = entry['label'];
    const label = typeof rawLabel === 'string' && rawLabel.trim() ? rawLabel : undefined;
    const rawDescription = entry['description'];
    const description =
      typeof rawDescription === 'string' && rawDescription.trim() ? rawDescription : undefined;
    const rawNegated = entry['negated'];
    const negated = typeof rawNegated === 'boolean' ? rawNegated : undefined;

    let operators: readonly LyraSearchOperator[] | undefined;
    const rawOperators = entry['operators'];
    if (Array.isArray(rawOperators)) {
      const uniqueOps: LyraSearchOperator[] = [];
      for (const op of rawOperators) {
        if (isSearchOperator(op) && !uniqueOps.includes(op)) uniqueOps.push(op);
      }
      if (uniqueOps.length > 0) operators = Object.freeze(uniqueOps);
    }

    let options: readonly LyraSearchFacetOption[] | undefined;
    const rawOptions = entry['options'];
    if (Array.isArray(rawOptions)) {
      const seenValues = new Set<string>();
      const normalizedOptions: LyraSearchFacetOption[] = [];
      for (
        let j = 0;
        j < rawOptions.length && normalizedOptions.length < MAX_FACET_OPTIONS;
        j += 1
      ) {
        const opt = rawOptions[j] as Record<string, unknown> | null | undefined;
        if (!opt || typeof opt !== 'object') continue;
        const optValue = opt['value'];
        if (typeof optValue !== 'string' || seenValues.has(optValue)) continue;
        seenValues.add(optValue);
        const rawOptLabel = opt['label'];
        const optLabel =
          typeof rawOptLabel === 'string' && rawOptLabel.trim() ? rawOptLabel : undefined;
        const rawOptDesc = opt['description'];
        const optDescription =
          typeof rawOptDesc === 'string' && rawOptDesc.trim() ? rawOptDesc : undefined;
        normalizedOptions.push(
          Object.freeze({
            value: optValue,
            ...(optLabel !== undefined ? { label: optLabel } : {}),
            ...(optDescription !== undefined ? { description: optDescription } : {}),
          }),
        );
      }
      if (normalizedOptions.length > 0) options = Object.freeze(normalizedOptions);
    }

    result.push(
      Object.freeze({
        key: rawKey,
        ...(label !== undefined ? { label } : {}),
        ...(description !== undefined ? { description } : {}),
        ...(operators !== undefined ? { operators } : {}),
        ...(options !== undefined ? { options } : {}),
        ...(negated !== undefined ? { negated } : {}),
      }),
    );
  }

  return result.length > 0 ? Object.freeze(result) : EMPTY_FACETS;
}

interface FacetLookup {
  readonly exact: Map<string, LyraSearchFacet>;
  readonly lower: Map<string, LyraSearchFacet>;
}

function buildFacetLookup(facets: readonly LyraSearchFacet[]): FacetLookup {
  const exact = new Map<string, LyraSearchFacet>();
  const lower = new Map<string, LyraSearchFacet>();
  for (const facet of facets) {
    exact.set(facet.key, facet);
    const keyLower = facet.key.toLowerCase();
    if (!lower.has(keyLower)) lower.set(keyLower, facet);
  }
  return { exact, lower };
}

function findFacet(lookup: FacetLookup, key: string): LyraSearchFacet | undefined {
  return lookup.exact.get(key) ?? lookup.lower.get(key.toLowerCase());
}

function readQuotedSegment(
  source: string,
  quoteIndex: number,
  end: number,
): { readonly value: string; readonly nextIndex: number } {
  let out = '';
  let i = quoteIndex + 1;
  while (i < end) {
    const ch = source[i]!;
    if (ch === '\\' && i + 1 < end) {
      out += source[i + 1]!;
      i += 2;
      continue;
    }
    if (ch === '"') {
      return { value: out, nextIndex: i + 1 };
    }
    out += ch;
    i += 1;
  }
  return { value: out, nextIndex: end };
}

function readUnquotedSegment(source: string, start: number, end: number): number {
  let i = start;
  while (i < end && !isWhitespaceCode(source.charCodeAt(i))) {
    if (source[i] === '"') {
      i = readQuotedSegment(source, i, end).nextIndex;
      continue;
    }
    i += 1;
  }
  return i;
}

function matchComparisonOperator(source: string, index: number, end: number): LyraSearchOperator | null {
  if (index >= end) return null;
  const first = source[index]!;
  const second = index + 1 < end ? source[index + 1]! : '';
  if (first === '>' && second === '=') return '>=';
  if (first === '<' && second === '=') return '<=';
  if (first === '!' && second === '=') return '!=';
  if (first === '>') return '>';
  if (first === '<') return '<';
  return null;
}

function allowsOperator(facet: LyraSearchFacet | undefined, operator: LyraSearchOperator): boolean {
  if (!facet?.operators || facet.operators.length === 0) return true;
  return facet.operators.includes(operator);
}

function escapeQuoted(value: string): string {
  let out = '"';
  for (let i = 0; i < value.length; i += 1) {
    const ch = value[i]!;
    if (ch === '\\' || ch === '"') out += '\\';
    out += ch;
  }
  out += '"';
  return out;
}

function containsWhitespaceOrQuoteOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (isWhitespaceCode(code) || code === 34 || code === 92) return true;
  }
  return false;
}

function startsWithOperatorPrefix(value: string): boolean {
  return (
    value.startsWith('>') ||
    value.startsWith('<') ||
    value.startsWith('!=') ||
    value.startsWith('//')
  );
}

/** Formats a single facet token into its canonical query string representation. */
export function formatFacetToken(
  token: Pick<LyraSearchFacetToken, 'key' | 'operator' | 'value' | 'negated'>,
): string {
  const prefix = token.negated ? '-' : '';
  const opSuffix = token.operator === ':' ? '' : token.operator;
  const needsQuotes =
    token.value.length === 0 ||
    containsWhitespaceOrQuoteOrBackslash(token.value) ||
    (token.operator === ':' && startsWithOperatorPrefix(token.value)) ||
    ((token.operator === '<' || token.operator === '>') && token.value.startsWith('='));
  const formattedValue = needsQuotes ? escapeQuoted(token.value) : token.value;
  return `${prefix}${token.key}:${opSuffix}${formattedValue}`;
}

/**
 * Pure, deterministic, single-pass scanner that parses a search query string into facet and
 * free-text tokens. Bounded by `maxTokens` and character scan ceiling with no backtracking regex.
 */
export function parseSearchQuery(
  raw: string,
  facets?: readonly LyraSearchFacet[],
  maxTokens: number = DEFAULT_MAX_SEARCH_TOKENS,
): readonly LyraSearchQueryToken[] {
  return scanSearchQuery(raw, facets, maxTokens).tokens;
}

/** {@linkcode parseSearchQuery} that also reports whether `raw` holds text the tokens leave out. */
export function scanSearchQuery(
  raw: string,
  facets?: readonly LyraSearchFacet[],
  maxTokens: number = DEFAULT_MAX_SEARCH_TOKENS,
): { readonly tokens: readonly LyraSearchQueryToken[]; readonly overflow: boolean } {
  if (typeof raw !== 'string' || raw.length === 0) return { tokens: EMPTY_TOKENS, overflow: false };
  const limit = normalizeMaxSearchTokens(maxTokens);
  const safeFacets = facets != null ? sanitizeSearchFacets(facets) : EMPTY_FACETS;
  const lookup = buildFacetLookup(safeFacets);
  const end = Math.min(raw.length, MAX_QUERY_SCAN_CHARS);
  const tokens: LyraSearchQueryToken[] = [];

  let i = 0;
  while (i < end && tokens.length < limit) {
    while (i < end && isWhitespaceCode(raw.charCodeAt(i))) i += 1;
    if (i >= end) break;

    const tokenStart = i;
    if (raw[i] === '"') {
      const quoted = readQuotedSegment(raw, i, end);
      tokens.push(
        Object.freeze({
          kind: 'text',
          value: quoted.value,
          raw: raw.slice(tokenStart, quoted.nextIndex),
        }),
      );
      i = quoted.nextIndex;
      continue;
    }

    let pos = i;
    let negated = false;
    if (raw[pos] === '-') {
      negated = true;
      pos += 1;
    }

    const keyStart = pos;
    if (pos < end && isAsciiLetterOrUnderscore(raw.charCodeAt(pos))) {
      pos += 1;
      while (pos < end && isFacetKeyChar(raw.charCodeAt(pos))) pos += 1;
    }

    const candidateKey = raw.slice(keyStart, pos);
    const facet = candidateKey.length > 0 ? findFacet(lookup, candidateKey) : undefined;
    const negationAllowed = !negated || facet?.negated !== false;
    let parsedFacet: LyraSearchFacetToken | undefined;

    // A key that is too long to be one is text, so that serializing the tokens keeps it.
    if (isValidFacetKey(candidateKey) && negationAllowed && pos < end) {
      let operator: LyraSearchOperator | null = null;
      let valueStart = -1;

      if (raw[pos] === ':') {
        const afterColon = pos + 1;
        const isUrlProtocol =
          raw.slice(afterColon, afterColon + 2) === '//' && facet === undefined;
        if (!isUrlProtocol && afterColon < end && !isWhitespaceCode(raw.charCodeAt(afterColon))) {
          const explicitOp =
            raw[afterColon] === '"' ? null : matchComparisonOperator(raw, afterColon, end);
          if (explicitOp && allowsOperator(facet, explicitOp)) {
            const afterOp = afterColon + explicitOp.length;
            if (afterOp < end && !isWhitespaceCode(raw.charCodeAt(afterOp))) {
              operator = explicitOp;
              valueStart = afterOp;
            }
          }
          if (operator === null && allowsOperator(facet, ':')) {
            operator = ':';
            valueStart = afterColon;
          }
        }
      } else {
        const directOp = matchComparisonOperator(raw, pos, end);
        if (directOp && allowsOperator(facet, directOp)) {
          const afterOp = pos + directOp.length;
          if (afterOp < end && !isWhitespaceCode(raw.charCodeAt(afterOp))) {
            operator = directOp;
            valueStart = afterOp;
          }
        }
      }

      if (operator !== null && valueStart >= 0) {
        let value: string;
        let nextIndex: number;
        if (raw[valueStart] === '"') {
          const quoted = readQuotedSegment(raw, valueStart, end);
          value = quoted.value;
          nextIndex = quoted.nextIndex;
        } else {
          nextIndex = readUnquotedSegment(raw, valueStart, end);
          value = raw.slice(valueStart, nextIndex);
        }
        parsedFacet = Object.freeze({
          kind: 'facet',
          key: facet ? facet.key : candidateKey,
          operator,
          value,
          negated,
          raw: raw.slice(tokenStart, nextIndex),
        });
        i = nextIndex;
      }
    }

    if (parsedFacet) {
      tokens.push(parsedFacet);
      continue;
    }

    const nextIndex = readUnquotedSegment(raw, tokenStart, end);
    const word = raw.slice(tokenStart, nextIndex);
    tokens.push(
      Object.freeze({
        kind: 'text',
        value: word,
        raw: word,
      }),
    );
    i = nextIndex;
  }

  while (i < raw.length && isWhitespaceCode(raw.charCodeAt(i))) i += 1;
  return { tokens: tokens.length > 0 ? Object.freeze(tokens) : EMPTY_TOKENS, overflow: i < raw.length };
}

function serializeTextTokenValue(value: string): string {
  if (value.length === 0 || containsWhitespaceOrQuoteOrBackslash(value)) {
    return escapeQuoted(value);
  }
  const probe = parseSearchQuery(value, EMPTY_FACETS, 2);
  if (probe.length === 1 && probe[0]!.kind === 'text' && probe[0]!.value === value) {
    return value;
  }
  return escapeQuoted(value);
}

/**
 * Serializes a list of search query tokens into a canonical query string that round-trips
 * deterministically through {@linkcode parseSearchQuery}.
 */
export function serializeSearchQuery(tokens: readonly LyraSearchQueryToken[]): string {
  if (tokens == null) return '';
  const snapshot = snapshotPublicCollection(tokens, undefined, {
    limits: {
      entries: MAX_ALLOWED_SEARCH_TOKENS,
      nodes: MAX_ALLOWED_SEARCH_TOKENS * 16,
      depth: 4,
    },
  });
  if (!Array.isArray(snapshot) || snapshot.length === 0) return '';
  const parts: string[] = [];
  for (let i = 0; i < snapshot.length; i += 1) {
    const token = snapshot[i] as Record<string, unknown> | null | undefined;
    if (!token || typeof token !== 'object') continue;
    const kind = token['kind'];
    const rawValue = token['value'];
    const value =
      typeof rawValue === 'string'
        ? rawValue
        : typeof rawValue === 'number' || typeof rawValue === 'boolean'
          ? String(rawValue)
          : '';
    if (kind === 'facet') {
      const key = token['key'];
      const operator = token['operator'];
      if (typeof key !== 'string' || !isValidFacetKey(key) || !isSearchOperator(operator)) {
        continue;
      }
      parts.push(
        formatFacetToken({
          key,
          operator,
          value,
          negated: Boolean(token['negated']),
        }),
      );
    } else if (kind === 'text') {
      parts.push(serializeTextTokenValue(value));
    }
  }
  return parts.join(' ');
}

/**
 * Safely detaches and normalizes a caller-supplied `tokens` array through the shared collection
 * snapshot boundary, guaranteeing frozen canonical tokens bounded by `maxTokens`.
 */
export function normalizeSearchQueryTokens(
  raw: unknown,
  facets: readonly LyraSearchFacet[],
  maxTokens: number,
  view?: Window | null,
): readonly LyraSearchQueryToken[] {
  if (raw == null) return EMPTY_TOKENS;
  const limit = normalizeMaxSearchTokens(maxTokens);
  const snapshot = snapshotPublicCollection(raw, view, {
    limits: { entries: limit, nodes: limit * 16, depth: 4 },
  });
  if (!Array.isArray(snapshot) || snapshot.length === 0) return EMPTY_TOKENS;

  const lookup = buildFacetLookup(facets);
  const normalized: LyraSearchQueryToken[] = [];
  for (let i = 0; i < snapshot.length && normalized.length < limit; i += 1) {
    const entry = snapshot[i] as Record<string, unknown> | null | undefined;
    if (!entry || typeof entry !== 'object') continue;
    if (entry['kind'] === 'facet') {
      const rawKeyVal = entry['key'];
      const rawKey = typeof rawKeyVal === 'string' ? rawKeyVal.trim() : '';
      if (!isValidFacetKey(rawKey)) continue;
      const facet = findFacet(lookup, rawKey);
      const rawOp = entry['operator'];
      const operator: LyraSearchOperator = isSearchOperator(rawOp) ? rawOp : ':';
      const rawVal = entry['value'];
      const value = typeof rawVal === 'string' ? rawVal : '';
      const negated = Boolean(entry['negated']) && facet?.negated !== false;
      const key = facet ? facet.key : rawKey;
      const formatted = formatFacetToken({ key, operator, value, negated });
      normalized.push(
        Object.freeze({
          kind: 'facet',
          key,
          operator,
          value,
          negated,
          raw: formatted,
        }),
      );
    } else if (entry['kind'] === 'text') {
      const rawVal = entry['value'];
      const value = typeof rawVal === 'string' ? rawVal : '';
      const formatted = serializeTextTokenValue(value);
      normalized.push(
        Object.freeze({
          kind: 'text',
          value,
          raw: formatted,
        }),
      );
    }
  }

  return normalized.length > 0 ? Object.freeze(normalized) : EMPTY_TOKENS;
}

/** Splits a parsed token stream into chip-rendered facet tokens and free-text draft text. */
export function splitTokensToChipsAndDraft(tokens: readonly LyraSearchQueryToken[]): {
  readonly committed: readonly LyraSearchFacetToken[];
  readonly draft: string;
} {
  const committed: LyraSearchFacetToken[] = [];
  const textTokens: LyraSearchQueryToken[] = [];
  for (const token of tokens) {
    if (token.kind === 'facet') committed.push(token);
    else textTokens.push(token);
  }
  return {
    committed: committed.length > 0 ? Object.freeze(committed) : EMPTY_TOKENS as readonly LyraSearchFacetToken[],
    draft: serializeSearchQuery(textTokens),
  };
}

/** Finds the active trailing segment of an editable draft string, respecting quotes. */
export function extractActiveDraftSegment(draft: string): {
  readonly prefix: string;
  readonly active: string;
} {
  if (draft.length === 0) return { prefix: '', active: '' };
  let inQuotes = false;
  let lastSeparatorEnd = 0;
  for (let i = 0; i < draft.length; i += 1) {
    const ch = draft[i]!;
    if (inQuotes) {
      if (ch === '\\' && i + 1 < draft.length) {
        i += 1;
        continue;
      }
      if (ch === '"') inQuotes = false;
    } else if (ch === '"') {
      inQuotes = true;
    } else if (isWhitespaceCode(draft.charCodeAt(i))) {
      lastSeparatorEnd = i + 1;
    }
  }
  return {
    prefix: draft.slice(0, lastSeparatorEnd),
    active: draft.slice(lastSeparatorEnd),
  };
}

/**
 * Promotes completed facet tokens from the editable draft into committed chips while keeping
 * free-text terms and any still-being-typed trailing segment in the draft.
 */
export function extractCommittedFacetsFromDraft(
  draft: string,
  facets: readonly LyraSearchFacet[],
  remainingCapacity: number,
  commitTrailing: boolean,
): {
  readonly promoted: readonly LyraSearchFacetToken[];
  readonly remainingDraft: string;
  readonly hitLimit: boolean;
} {
  if (draft.length === 0) {
    return { promoted: [], remainingDraft: '', hitLimit: false };
  }

  let prefixToScan = draft;
  let trailing = '';
  let trailingSep = '';
  if (!commitTrailing) {
    const split = extractActiveDraftSegment(draft);
    if (split.prefix.length === 0) {
      return { promoted: [], remainingDraft: draft, hitLimit: false };
    }
    prefixToScan = split.prefix;
    trailing = split.active;
    if (prefixToScan.length > 0 && isWhitespaceCode(prefixToScan.charCodeAt(prefixToScan.length - 1))) {
      trailingSep = ' ';
    }
  }

  const parsed = parseSearchQuery(prefixToScan, facets, MAX_ALLOWED_SEARCH_TOKENS);
  if (parsed.length === 0) {
    return { promoted: [], remainingDraft: commitTrailing ? '' : draft, hitLimit: false };
  }

  const promoted: LyraSearchFacetToken[] = [];
  const keptText: string[] = [];
  let capacity = Math.max(0, remainingCapacity);
  let hitLimit = false;

  for (const token of parsed) {
    if (token.kind === 'facet') {
      if (capacity > 0) {
        promoted.push(token);
        capacity -= 1;
      } else {
        hitLimit = true;
        keptText.push(token.raw);
      }
    } else {
      keptText.push(token.raw);
    }
  }

  const keptBase = keptText.join(' ');
  let remainingDraft: string;
  if (commitTrailing) {
    remainingDraft = keptBase;
  } else if (keptBase && trailing) {
    remainingDraft = `${keptBase} ${trailing}`;
  } else if (keptBase) {
    remainingDraft = `${keptBase}${trailingSep}`;
  } else {
    remainingDraft = trailing;
  }

  return { promoted, remainingDraft, hitLimit };
}

/**
 * Builds contextual autocomplete suggestions for the current draft input:
 * - Before a facet delimiter (`:` or operator): suggests matching configured `facets`.
 * - After a facet delimiter (`key:` or `key:op`): suggests configured operators (when empty value)
 *   and matching `options` for that facet.
 */
export function buildSearchSuggestions(
  draft: string,
  facets: readonly LyraSearchFacet[],
  idPrefix: string,
): readonly LyraSearchSuggestion[] {
  if (facets.length === 0) return [];
  const { active } = extractActiveDraftSegment(draft);
  const lookup = buildFacetLookup(facets);

  let pos = 0;
  let negated = false;
  if (active.startsWith('-')) {
    negated = true;
    pos = 1;
  }

  const keyStart = pos;
  while (pos < active.length && isFacetKeyChar(active.charCodeAt(pos))) pos += 1;
  const candidateKey = active.slice(keyStart, pos);

  // Check if the user has already entered a delimiter (`:` or comparison operator). Any other
  // character (such as the `ş` of a label) belongs to the term that is matched against the facets.
  const hasDelimiter =
    active[pos] === ':' || matchComparisonOperator(active, pos, active.length) !== null;
  if (candidateKey.length > 0 && hasDelimiter) {
    const facet = findFacet(lookup, candidateKey);
    if (!facet || (negated && facet.negated === false)) return [];

    let operator: LyraSearchOperator | null = null;
    let valueDraft = '';
    if (active[pos] === ':') {
      const afterColon = pos + 1;
      const explicitOp =
        active[afterColon] === '"' ? null : matchComparisonOperator(active, afterColon, active.length);
      if (explicitOp && allowsOperator(facet, explicitOp)) {
        operator = explicitOp;
        valueDraft = active.slice(afterColon + explicitOp.length);
      } else {
        operator = ':';
        valueDraft = active.slice(afterColon);
      }
    } else {
      const directOp = matchComparisonOperator(active, pos, active.length);
      if (directOp && allowsOperator(facet, directOp)) {
        operator = directOp;
        valueDraft = active.slice(pos + directOp.length);
      }
    }

    if (operator !== null) {
      const suggestions: LyraSearchSuggestion[] = [];
      const cleanNeedle = foldCase(valueDraft.startsWith('"') ? valueDraft.slice(1) : valueDraft);
      const prefix = negated ? '-' : '';

      // Offer configured comparison operators when positioned right after `key:`.
      if (operator === ':' && valueDraft.length === 0 && facet.operators) {
        for (const op of facet.operators) {
          if (op === ':' || suggestions.length >= MAX_SUGGESTIONS) continue;
          const insertText = `${prefix}${facet.key}:${op}`;
          suggestions.push({
            id: `${idPrefix}-opt-${suggestions.length}`,
            kind: 'operator',
            key: facet.key,
            operator: op,
            negated,
            label: insertText,
            ...(facet.description !== undefined ? { description: facet.description } : {}),
            insertText,
          });
        }
      }

      if (facet.options) {
        for (const option of facet.options) {
          if (suggestions.length >= MAX_SUGGESTIONS) break;
          const label = option.label ?? option.value;
          const matches =
            cleanNeedle.length === 0 ||
            foldCase(option.value).includes(cleanNeedle) ||
            foldCase(label).includes(cleanNeedle) ||
            foldCase(option.description ?? '').includes(cleanNeedle);
          if (!matches) continue;
          suggestions.push({
            id: `${idPrefix}-opt-${suggestions.length}`,
            kind: 'option',
            key: facet.key,
            operator,
            negated,
            value: option.value,
            label,
            ...(option.description !== undefined ? { description: option.description } : {}),
            rawToken: formatFacetToken({
              key: facet.key,
              operator,
              value: option.value,
              negated,
            }),
          });
        }
      }

      return suggestions;
    }
  }

  // Otherwise suggest matching facets for a new term.
  const needle = foldCase(negated ? active.slice(1) : active);
  const prefixMatches: LyraSearchFacet[] = [];
  const substringMatches: LyraSearchFacet[] = [];

  for (const facet of facets) {
    if (negated && facet.negated === false) continue;
    const keyLower = foldCase(facet.key);
    const labelLower = foldCase(facet.label ?? '');
    const descLower = foldCase(facet.description ?? '');
    if (needle.length === 0 || keyLower.startsWith(needle) || labelLower.startsWith(needle)) {
      prefixMatches.push(facet);
    } else if (
      keyLower.includes(needle) ||
      labelLower.includes(needle) ||
      descLower.includes(needle)
    ) {
      substringMatches.push(facet);
    }
  }

  const ordered = [...prefixMatches, ...substringMatches];
  const suggestions: LyraSearchSuggestion[] = [];
  const prefix = negated ? '-' : '';
  for (const facet of ordered) {
    if (suggestions.length >= MAX_SUGGESTIONS) break;
    suggestions.push({
      id: `${idPrefix}-opt-${suggestions.length}`,
      kind: 'facet',
      key: facet.key,
      label: facet.label ?? facet.key,
      ...(facet.description !== undefined ? { description: facet.description } : {}),
      negated,
      insertText: `${prefix}${facet.key}:`,
    });
  }
  return suggestions;
}
