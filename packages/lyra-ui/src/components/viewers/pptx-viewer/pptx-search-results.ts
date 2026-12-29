import { ViewerSearchWorkBudget } from '../viewer-search-limits.js';
import type { PptxTextSearchResult } from './pptx-loader.js';

const MAX_PPTX_SEARCH_MATCHES = 10_000;

/** The well-formed matches among those that the renderer reports, up to the limits of a viewer search. */
export function acceptedPptxSearchResults(
  value: unknown,
  slideCount: number,
): { matches: PptxTextSearchResult[]; matchCountExact: boolean } {
  if (!Array.isArray(value)) throw new TypeError('PPTX search returned a non-array result.');
  const matches: PptxTextSearchResult[] = [];
  const work = new ViewerSearchWorkBudget();
  let matchCountExact = true;
  for (const candidate of value) {
    if (!work.consume('')) {
      matchCountExact = false;
      break;
    }
    if (!candidate || typeof candidate !== 'object') continue;
    const result = candidate as Partial<PptxTextSearchResult>;
    if (
      !Number.isSafeInteger(result.slideIndex)
      || result.slideIndex! < 0
      || result.slideIndex! >= slideCount
      || typeof result.nodeId !== 'string'
      || typeof result.text !== 'string'
      || !Number.isSafeInteger(result.matchStart)
      || !Number.isSafeInteger(result.matchEnd)
      || result.matchStart! < 0
      || result.matchEnd! < result.matchStart!
      || result.matchEnd! > result.text.length
    ) continue;
    if (!work.consume(result.nodeId) || !work.consume(result.text)) {
      matchCountExact = false;
      break;
    }
    if (matches.length === MAX_PPTX_SEARCH_MATCHES) {
      matchCountExact = false;
      break;
    }
    matches.push(candidate as PptxTextSearchResult);
  }
  return { matches, matchCountExact: matchCountExact && work.complete };
}
