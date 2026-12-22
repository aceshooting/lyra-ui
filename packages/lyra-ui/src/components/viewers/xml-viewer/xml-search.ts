import { prioritizedHighlightCandidates } from '../../../internal/anchor-target-base.js';
import type { LyraHighlight } from '../../../internal/document-anchors.js';
import {
  boundedViewerSearchQuery,
  VIEWER_PAINTED_HIGHLIGHT_LIMIT,
  VIEWER_SEARCH_MATCH_LIMIT,
  ViewerSearchWorkBudget,
} from '../viewer-search-limits.js';
import { resolvePath, sourcePathKey, type PathResolutionBudget } from './xml-document-parser.js';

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
      if (budget.includes(el.tagName, query, locale)) {
        tagMatches.add(pathKey);
        hit = true;
      }
      for (const attr of el.attributes) {
        if (
          budget.includes(attr.name, query, locale)
          || budget.includes(attr.value, query, locale)
        ) {
          attrMatches.add(attrKey(pathKey, attr.name));
          hit = true;
        }
        if (!budget.complete) break;
      }
      const ownTextParts = function* (): Generator<string> {
        for (const child of el.childNodes) {
          if (child.nodeType === Node.TEXT_NODE) yield (child as Text).data;
        }
      };
      if (budget.complete && budget.includesJoined(ownTextParts(), query, locale)) {
        textMatches.add(pathKey);
        hit = true;
      }
      if (!budget.complete) matchCountExact = false;
      if (hit) {
        if (ordered.length === VIEWER_SEARCH_MATCH_LIMIT) {
          matchCountExact = false;
          tagMatches.delete(pathKey);
          textMatches.delete(pathKey);
          for (const attr of el.attributes) {
            attrMatches.delete(attrKey(pathKey, attr.name));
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
    ancestors.push(pathKey);
    const prefix = pathKey === '[]' ? '[' : `${pathKey.slice(0, -1)},`;
    let index = 0;
    for (let child = el.firstElementChild; child; child = child.nextElementSibling) {
      walk(child, `${prefix}${index++}]`);
    }
    ancestors.pop();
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
