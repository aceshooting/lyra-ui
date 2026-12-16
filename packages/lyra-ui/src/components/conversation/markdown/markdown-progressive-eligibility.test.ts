import { expect } from '@open-wc/testing';
import { markdownHtmlBalanced, markdownProgressiveEligible } from './markdown-progressive.js';

type Parser = Parameters<typeof markdownProgressiveEligible>[0];
const withExtensions = (extensions: unknown): Parser =>
  ({ Lexer: class {}, parser: () => '', walkTokens: () => {}, defaults: { extensions } }) as unknown as Parser;

it('refuses incremental rendering for either kind of block extension', () => {
  expect(markdownProgressiveEligible(withExtensions({ block: [() => {}] }), true)).to.equal(false);
  expect(markdownProgressiveEligible(withExtensions({ startBlock: [() => {}] }), true)).to.equal(false);
});

it('closes self-closing tags only where the markup language allows them', () => {
  for (const balanced of ['<svg><path d="M0 0"/></svg>', '<svg/>', '<math><mspace/></math>', '<math/>', '<p><br/></p>']) {
    expect(markdownHtmlBalanced(balanced), balanced).to.equal(true);
  }
  for (const open of ['<div/>', '<svg><path></svg>']) expect(markdownHtmlBalanced(open), open).to.equal(false);
});
