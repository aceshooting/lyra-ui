import { expect } from '@open-wc/testing';
import { cacheBounded } from './bounded-cache.js';

it('keeps the newest entries up to the limit, and an entry written again counts as new', () => {
  const cache = new Map<string, number>();
  for (const [key, value, kept] of [
    ['a', 1, 'a'],
    ['b', 2, 'a b'],
    ['a', 3, 'b a'],
    ['c', 4, 'a c'],
  ] as const) {
    cacheBounded(cache, key, value, 2);
    expect([...cache.keys()].join(' '), `after ${key}`).to.equal(kept);
  }
  expect(cache.get('a')).to.equal(3);
});
