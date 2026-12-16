import { expect } from '@open-wc/testing';
import { nearestHeadingLevel, parseHeadingLevels } from './rich-text-schema.js';

it('falls back to the default heading levels when none is readable', () => {
  expect(['4 2 2', 'h1 9', '', null].map(parseHeadingLevels)).to.deep.equal([[2, 4], [2, 3], [2, 3], [2, 3]]);
});

it('maps a heading to the nearest allowed level, deeper on a tie', () => {
  expect([1, 3, 6].map(level => nearestHeadingLevel(level, [2, 4]))).to.deep.equal([2, 4, 4]);
  expect(nearestHeadingLevel(5, [4, 2])).to.equal(4);
  expect(nearestHeadingLevel(5, [])).to.equal(2);
});
