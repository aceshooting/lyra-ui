import { expect } from '@open-wc/testing';
import { localeDatePatterns } from './date-input-patterns.js';

describe('date-input-patterns LRU cache', () => {
  it('evicts only the oldest cold locale past capacity while keeping hot compiled patterns cached', () => {
    const hotLocale = 'en-US-x-hot-pattern';
    const coldLocale = 'en-US-x-cold-pattern-0';
    const hotFirst = localeDatePatterns(hotLocale);
    const coldFirst = localeDatePatterns(coldLocale);

    for (let i = 1; i < 70; i += 1) {
      localeDatePatterns(`en-US-x-cold-pattern-${i}`);
      if (i % 16 === 0) expect(localeDatePatterns(hotLocale)).to.equal(hotFirst);
    }

    expect(localeDatePatterns(hotLocale), 'hot locale pattern stayed cached').to.equal(hotFirst);
    expect(localeDatePatterns(coldLocale), 'oldest cold locale pattern was evicted').to.not.equal(coldFirst);
  });
});
