import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { completeStreamingMarkdown, MARKER_ONLY } from './markdown-tail-completion.js';

const piece = fc.constantFrom('word', ' ', '\n', '\n\n', '*', '**', '_', '~~', '`', '```', '[', ']', '(', ')', '!', '<b', '>', '$', '$$', '|', '-', '- ', '1. ', '#', '\\', 'https://a.b/');
const options = fc.record({ gfm: fc.boolean(), math: fc.boolean() });

it('keeps every word of finished blocks and is stable on its own output length', async () => {
  await fc.assert(fc.property(fc.array(piece, { maxLength: 40 }), options, (pieces, flags) => {
    const settled = 'First **block** here.\n\n';
    const source = settled + pieces.join('');
    const shown = completeStreamingMarkdown(source, flags);
    expect(shown.startsWith(settled), 'an earlier block is never touched').to.equal(true);
    // Only closing runs and one escape per address are ever added.
    expect(shown.length).to.be.at.most(source.length * 2 + 1);
  }), propertyRuns());
});

it('returns ordinary prose unchanged', async () => {
  await fc.assert(fc.property(fc.array(fc.stringMatching(/^[a-z]{1,8}[,.;]?$/), { minLength: 1, maxLength: 30 }), options, (words, flags) => {
    const source = words.join(' ');
    expect(completeStreamingMarkdown(source, flags)).to.equal(source);
  }), propertyRuns());
});

it('recognizes the same marker-only lines as the plain form of its pattern', async () => {
  const plain = /^[ \t>]*(?:(?:[-*+]|\d{1,9}[.)])[ \t]+)*(?:\d{1,9}[.)]?|#{1,6}|[-+*_=:|~` \t]+|\[[ xX]?\]?)?[ \t]*$/;
  const mark = fc.constantFrom(...' \t>-*+1.)#_=:|~`[]xXa', '- ', '1. ', '[ ]', '12345678901');
  let matched = 0;
  await fc.assert(fc.property(fc.array(mark, { maxLength: 7 }), (marks) => {
    const line = marks.join('');
    if (plain.test(line)) matched++;
    expect(MARKER_ONLY.test(line), JSON.stringify(line)).to.equal(plain.test(line));
  }), propertyRuns(4000));
  expect(matched).to.be.greaterThan(200);
});
