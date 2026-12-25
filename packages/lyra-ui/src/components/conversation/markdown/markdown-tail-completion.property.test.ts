import { expect } from '@open-wc/testing';
import * as fc from 'fast-check';
import { propertyRuns } from '../../../../test/property-options.js';
import { completeStreamingMarkdown } from './markdown-tail-completion.js';

const piece = fc.constantFrom('word', ' ', '\n', '\n\n', '*', '**', '_', '~~', '`', '```', '[', ']', '(', ')', '!', '<b', '>', '$', '$$', '|', '-', '- ', '1. ', '#', '\\', 'https://a.b/');
const options = fc.record({ gfm: fc.boolean(), math: fc.boolean() });

it('keeps every word of finished blocks and is stable on its own output length', () => {
  fc.assert(fc.property(fc.array(piece, { maxLength: 40 }), options, (pieces, flags) => {
    const settled = 'First **block** here.\n\n';
    const source = settled + pieces.join('');
    const shown = completeStreamingMarkdown(source, flags);
    expect(shown.startsWith(settled), 'an earlier block is never touched').to.equal(true);
    // Only closing runs and one escape per address are ever added.
    expect(shown.length).to.be.at.most(source.length * 2 + 1);
  }), propertyRuns());
});

it('returns ordinary prose unchanged', () => {
  fc.assert(fc.property(fc.array(fc.stringMatching(/^[a-z]{1,8}[,.;]?$/), { minLength: 1, maxLength: 30 }), options, (words, flags) => {
    const source = words.join(' ');
    expect(completeStreamingMarkdown(source, flags)).to.equal(source);
  }), propertyRuns());
});
