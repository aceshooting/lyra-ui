import { expect } from '@open-wc/testing';
import { occurrenceKeys } from './render-keys.js';

describe('occurrenceKeys', () => {
  it('keeps first identities verbatim and suffixes later duplicates', () => {
    const keys = occurrenceKeys(['a', 'b', 'a', 'a'], (value) => value);
    expect(keys.slice(0, 2)).to.deep.equal(['a', 'b']);
    expect(new Set(keys).size).to.equal(4);
    expect(occurrenceKeys([], String)).to.deep.equal([]);
  });

  it('produces unique keys even when input identities contain NUL suffixes', () => {
    const afterDuplicates = occurrenceKeys(['a', 'a', 'a\u00001'], (value) => value);
    expect(afterDuplicates.length).to.equal(3);
    expect(new Set(afterDuplicates).size).to.equal(3);

    const beforeDuplicates = occurrenceKeys(['a\u00001', 'a', 'a'], (value) => value);
    expect(beforeDuplicates.length).to.equal(3);
    expect(new Set(beforeDuplicates).size).to.equal(3);

    const chain = occurrenceKeys(['a\u00001', 'a\u00002', 'a', 'a', 'a'], (value) => value);
    expect(chain.length).to.equal(5);
    expect(new Set(chain).size).to.equal(5);
  });
});
