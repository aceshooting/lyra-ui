import { prioritizedHighlightCandidates } from '../../../internal/anchor-target-base.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import { resolveIntlLocale } from '../../../internal/intl-cache.js';
import {
  boundedViewerSearchQuery,
  VIEWER_PAINTED_HIGHLIGHT_LIMIT,
  VIEWER_SEARCH_MATCH_LIMIT,
  ViewerSearchWorkBudget,
} from '../viewer-search-limits.js';
import { resolvePath, sourcePathKey, type PathResolutionBudget } from './xml-document-parser.js';

function isAsciiText(text: string): boolean {
  for (let i = 0; i < text.length; i += 1) {
    if (text.charCodeAt(i) > 0x7f) return false;
  }
  return true;
}

function isAsciiLowerSafeLocale(locale: string): boolean {
  const resolved = resolveIntlLocale(locale);
  const primary = resolved.slice(0, 2).toLowerCase();
  const third = resolved.charCodeAt(2);
  return !((primary === 'tr' || primary === 'az') && (Number.isNaN(third) || third === 45));
}

function budgetIncludesFast(
  budget: ViewerSearchWorkBudget,
  value: string,
  needle: string,
  locale: string,
  asciiSafe: boolean,
  cache?: Map<string, boolean>,
): boolean {
  if (asciiSafe) {
    const len = value.length;
    if (len === 0) {
      budget.consume('');
      return false;
    }
    if (budget.remainingWork >= len * 2) {
      if (cache) {
        const cached = cache.get(value);
        if (cached !== undefined) {
          budget.consume(value);
          budget.consume(value);
          return cached;
        }
      }
      if (isAsciiText(value)) {
        budget.consume(value);
        budget.consume(value);
        const hit = value.toLowerCase().includes(needle);
        if (cache && cache.size < 4096) cache.set(value, hit);
        return hit;
      }
    }
  }
  return budget.includes(value, needle, locale);
}

/** Composite key for `attrMatches`/`activeAttr` bookkeeping. */
export function attrKey(pathKey: string, attrName: string): string {
  return `${pathKey}\u0000${attrName}`;
}

export interface SearchState {
  matches: Set<string>;
  tagMatches: Set<string>;
  attrMatches: Set<string>;
  textMatches: Set<string>;
  forceExpand: Set<string>;
  paths: Set<string>;
  ordered: string[];
  matchCountExact: boolean;
}

export interface ResolvedXmlHighlight {
  highlight: LyraHighlight;
  index: number;
  total: number;
}

export const EMPTY_SEARCH: SearchState = {
  matches: new Set(),
  tagMatches: new Set(),
  attrMatches: new Set(),
  textMatches: new Set(),
  forceExpand: new Set(),
  paths: new Set(),
  ordered: [],
  matchCountExact: true,
};

/** Walks the parsed XML document once for tag, attribute, and own-text matches plus override-pruning paths. */
export function computeXmlSearch(
  doc: Document,
  searchQuery: string,
  locale: string,
  tracksPaths: boolean,
): SearchState {
  const boundedQuery = boundedViewerSearchQuery(searchQuery, locale);
  const query = boundedQuery.needle;
  if (!query && !tracksPaths && boundedQuery.accepted) return EMPTY_SEARCH;
  const budget = new ViewerSearchWorkBudget();
  const asciiSafe = isAsciiLowerSafeLocale(locale);
  const tagCache = asciiSafe ? new Map<string, boolean>() : undefined;
  const attrNameCache = asciiSafe ? new Map<string, boolean>() : undefined;
  const matches = new Set<string>();
  const tagMatches = new Set<string>();
  const attrMatches = new Set<string>();
  const textMatches = new Set<string>();
  const forceExpand = new Set<string>();
  const paths = new Set<string>();
  const ordered: string[] = [];
  let matchCountExact = boundedQuery.accepted;

  const ancestors: string[] = [];
  const walk = (el: Element, pathKey: string): void => {
    if (!tracksPaths && !(query && matchCountExact)) return;
    if (tracksPaths) paths.add(pathKey);
    if (query && matchCountExact) {
      let hit = false;
      if (budgetIncludesFast(budget, el.tagName, query, locale, asciiSafe, tagCache)) {
        tagMatches.add(pathKey);
        hit = true;
      }
      const hasAttrs = el.hasAttributes();
      const attrs = hasAttrs ? el.attributes : null;
      if (attrs) {
        for (let i = 0, len = attrs.length; i < len; i += 1) {
          const attr = attrs[i]!;
          if (
            budgetIncludesFast(budget, attr.name, query, locale, asciiSafe, attrNameCache)
            || budgetIncludesFast(budget, attr.value, query, locale, asciiSafe)
          ) {
            attrMatches.add(attrKey(pathKey, attr.name));
            hit = true;
          }
          if (!budget.complete) break;
        }
      }
      if (budget.complete) {
        let firstText: string | undefined;
        let extraTexts: string[] | undefined;
        for (let child = el.firstChild; child; child = child.nextSibling) {
          if (child.nodeType !== Node.TEXT_NODE) continue;
          const data = (child as Text).data;
          if (firstText === undefined) firstText = data;
          else {
            if (!extraTexts) extraTexts = [firstText];
            extraTexts.push(data);
          }
        }
        let textMatched = false;
        if (firstText === undefined) {
          budget.consume('');
        } else if (extraTexts === undefined) {
          textMatched = budgetIncludesFast(budget, firstText, query, locale, asciiSafe);
        } else {
          textMatched = budget.includesJoined(extraTexts, query, locale);
        }
        if (textMatched) {
          textMatches.add(pathKey);
          hit = true;
        }
      }
      if (!budget.complete) matchCountExact = false;
      if (hit) {
        if (ordered.length === VIEWER_SEARCH_MATCH_LIMIT) {
          matchCountExact = false;
          tagMatches.delete(pathKey);
          textMatches.delete(pathKey);
          if (attrs) {
            for (let i = 0, len = attrs.length; i < len; i += 1) {
              attrMatches.delete(attrKey(pathKey, attrs[i]!.name));
            }
          }
        } else {
          matches.add(pathKey);
          ordered.push(pathKey);
          forceExpand.add(pathKey);
          for (let i = ancestors.length - 1; i >= 0; i--) {
            const ancestor = ancestors[i]!;
            if (forceExpand.has(ancestor)) break;
            forceExpand.add(ancestor);
          }
        }
      }
    }
    let child = el.firstElementChild;
    if (child) {
      ancestors.push(pathKey);
      const prefix = pathKey === '[]' ? '[' : `${pathKey.slice(0, -1)},`;
      let index = 0;
      for (; child; child = child.nextElementSibling) {
        walk(child, `${prefix}${index++}]`);
      }
      ancestors.pop();
    }
  };

  if (doc.documentElement) walk(doc.documentElement, '[]');
  return { matches, tagMatches, attrMatches, textMatches, forceExpand, paths, ordered, matchCountExact };
}

/** Resolves `node-path` highlights for either source mode or a loaded XML document. */
export function resolveXmlHighlights(options: {
  readonly sourceMode: boolean;
  readonly root: Element | null;
  readonly highlights: readonly LyraHighlight[];
  readonly activeHighlightId: string | null;
  readonly maxNodes: number;
}): Map<string, ResolvedXmlHighlight> {
  const byPath = new Map<string, ResolvedXmlHighlight>();
  const candidates = prioritizedHighlightCandidates(options.highlights, options.activeHighlightId);
  if (options.sourceMode) {
    const admitted: Array<{ highlight: LyraHighlight; key: string }> = [];
    for (const highlight of candidates) {
      const key = highlight.anchor.kind === 'node-path' ? sourcePathKey(highlight.anchor.path) : undefined;
      if (key !== undefined) admitted.push({ highlight, key });
      if (admitted.length >= VIEWER_PAINTED_HIGHLIGHT_LIMIT) break;
    }
    admitted.forEach(({ highlight, key }, index) => {
      if (!byPath.has(key)) byPath.set(key, { highlight, index, total: admitted.length });
    });
    return byPath;
  }
  if (!options.root) return byPath;
  const resolved: Array<{ highlight: LyraHighlight; pathKey: string }> = [];
  const resolutionBudget: PathResolutionBudget = { remaining: options.maxNodes };
  for (const highlight of candidates) {
    if (highlight.anchor.kind !== 'node-path') continue;
    if (!resolvePath(options.root, highlight.anchor.path, resolutionBudget)) continue;
    resolved.push({
      highlight,
      pathKey: JSON.stringify(highlight.anchor.path.filter((s): s is number => typeof s === 'number')),
    });
    if (resolved.length >= VIEWER_PAINTED_HIGHLIGHT_LIMIT) break;
  }
  resolved.forEach(({ highlight, pathKey }, index) => {
    if (!byPath.has(pathKey)) byPath.set(pathKey, { highlight, index, total: resolved.length });
  });
  return byPath;
}
