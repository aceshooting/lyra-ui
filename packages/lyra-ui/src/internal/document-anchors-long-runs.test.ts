import { expect } from '@open-wc/testing';
import { textQuoteContextScore } from './document-anchors.js';

// One unit before or after an even run of surrogate pairs puts the context limit inside a pair.
const run = '\u{1F600}'.repeat(20);

it('keeps final-sigma folding right beside a long unbroken run of astral characters', () => {
  // A word-final capital sigma folds to "ς", one inside a word to "σ".
  const before = `${run}xΑΣ`;
  expect(textQuoteContextScore(`${before}|quote`, before.length, before.length, 'xας', '')).to.equal(1);
  expect(textQuoteContextScore(before, before.length, before.length, 'ας', '')).to.equal(1);
  expect(textQuoteContextScore(before, before.length, before.length, 'ασ', '')).to.equal(0);
  const after = `ΑΣΒx${run}`;
  expect(textQuoteContextScore(after, 0, 0, '', 'ασ')).to.equal(1);
  expect(textQuoteContextScore(`ΑΣΒ${run}`, 0, 0, '', 'ασ')).to.equal(1);
  expect(textQuoteContextScore(after, 0, 0, '', 'ας')).to.equal(0);
});

it('matches a suffix whose length ends inside an astral character of the document', () => {
  expect(textQuoteContextScore('a\u{1F600}b', 0, 0, '', 'a\u{1F600}')).to.equal(1);
  expect(textQuoteContextScore('a\u{1F600}b', 0, 0, '', 'ab')).to.equal(0);
  expect(textQuoteContextScore('b\u{1F600}a', 4, 4, 'ba', '')).to.equal(0);
});
