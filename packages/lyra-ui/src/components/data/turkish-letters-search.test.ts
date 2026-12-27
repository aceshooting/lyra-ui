import { expect } from '@open-wc/testing';
import { buildSearchSuggestions, sanitizeSearchFacets } from '../forms/search-query-input/search-query-parser.js';
import { buildFlameTree, buildFlameZoomView } from './flame-graph/flame-graph-model.js';
import { compileLogMatcher, findTextMatches, matchesLogRecord, normalizeLogEntry } from './log-viewer/log-viewer-model.js';

const CASES = [['İstanbul', 'istanbul'], ['Iğdır', 'ığdır'], ['INFO', 'info'], ['Ankara', 'ankara']] as const;

describe('search with Turkish letters', () => {
  for (const [name, query] of CASES) {
    it(`finds and marks "${name}" for "${query}" in logs`, () => {
      const matcher = compileLogMatcher(query, false);
      const record = normalizeLogEntry({ message: `İlk ${name} kaydı` }, 0)!;
      expect(matchesLogRecord(record, new Set(), matcher)).to.equal(true);
      const [range] = findTextMatches(record.message, matcher);
      expect(record.message.slice(range!.start, range!.end)).to.equal(name);
    });

    it(`finds "${name}" for "${query}" in a flame graph`, () => {
      const { tree } = buildFlameTree({ id: 'root', name: 'main', value: 2, children: [{ id: 'hit', name, value: 1 }] });
      expect(buildFlameZoomView(tree!, undefined, query).matchCount).to.equal(1);
    });

    it(`suggests the facet option and the facet "${name}" for "${query}"`, () => {
      const facets = sanitizeSearchFacets([{ key: 'city', options: [{ value: name }] }, { key: 'other', label: name }]);
      expect(buildSearchSuggestions(`city:${query}`, facets, 'id').map((row) => 'value' in row ? row.value : row.kind)).to.deep.equal([name]);
      expect(buildSearchSuggestions(query, facets, 'id').map((row) => row.key)).to.include('other');
    });
  }
});
