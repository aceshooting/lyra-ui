import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { formatElementLabel, normalizeLabelText } from './element-picker-label.js';

const whitespace = fc.constantFrom(' ', '\n', '\t', ' ', '  ');
const text = fc.array(fc.oneof(fc.string({ unit: 'grapheme', maxLength: 6 }), whitespace), { maxLength: 30 })
  .map((parts) => parts.join(''));

describe('element picker label properties', () => {
  it('normalizes to a trimmed, single-spaced string of at most max code points', async () => {
    await fc.assert(fc.property(text, fc.integer({ min: 1, max: 60 }), (input, max) => {
      const output = normalizeLabelText(input, max);
      const collapsed = input.replace(/\s+/gu, ' ').trim();
      expect(Array.from(output).length, 'length').to.be.at.most(max);
      expect(output, 'trimmed').to.equal(output.trim());
      expect(/\s{2}/u.test(output), 'single spaces').to.equal(false);
      if (Array.from(collapsed).length <= max) {
        expect(output, 'short text is kept whole').to.equal(collapsed);
      } else {
        expect(output.endsWith('…'), 'cut text ends with an ellipsis').to.equal(true);
        expect(collapsed.startsWith(output.slice(0, -1)), 'cut text is a prefix').to.equal(true);
      }
      expect(normalizeLabelText(output, max), 'idempotent').to.equal(output);
    }), propertyRuns());
  });

  it('never splits a surrogate pair', async () => {
    const lone = /[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/u;
    const astral = fc.array(fc.constantFrom('a', ' ', '\u{1f600}', '\u{1d4b3}'), { maxLength: 40 }).map((parts) => parts.join(''));
    await fc.assert(fc.property(astral, fc.integer({ min: 1, max: 20 }), (input, max) => {
      expect(lone.test(normalizeLabelText(input, max)), 'lone surrogate').to.equal(false);
    }), propertyRuns());
  });

  it('formats as the lowercase tag, then quoted text when there is any', async () => {
    await fc.assert(fc.property(fc.stringMatching(/^[a-z][a-z0-9-]{0,12}$/), text, (tag, input) => {
      const label = formatElementLabel({ tag: tag.toUpperCase(), text: input });
      const normalized = normalizeLabelText(input);
      expect(label, 'label').to.equal(normalized ? `${tag} "${normalized}"` : tag);
    }), propertyRuns());
  });

  it('yields nothing for a non-positive or non-finite max', () => {
    expect(normalizeLabelText('abc', 0)).to.equal('');
    expect(normalizeLabelText('abc', Number.NaN)).to.equal('');
    expect(normalizeLabelText('  a   b  ', 10)).to.equal('a b');
    expect(normalizeLabelText('abcdef', 4)).to.equal('abc…');
  });
});
