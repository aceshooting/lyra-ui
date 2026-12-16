import { expect, fixture, html } from '@open-wc/testing';
import { codeBlockLineAnchor } from './code-block-shared.js';

const body = (): Promise<HTMLElement> => fixture<HTMLElement>(html`<div><i id="before">x</i><p data-line="2">two</p><p data-line="none">bad</p><p data-line="">blank</p><p data-line="1">one</p><p data-line="3">three</p></div>`);
function between(root: HTMLElement, from: string, to: string): Range {
  const range = document.createRange();
  range.setStart(root.querySelector(from)!.firstChild!, 0);
  range.setEnd(root.querySelector(to)!.firstChild!, 2);
  return range;
}

describe('code block line anchors from a selection', () => {
  it('orders lines that the document renders out of order', async () => {
    const root = await body();
    expect(codeBlockLineAnchor(between(root, '[data-line="2"]', '[data-line="1"]'))).to.deep.equal({ kind: 'line-range', start: 1, end: 2 });
  });

  it('covers every numbered line a selection crosses from outside, skipping unnumbered ones', async () => {
    const root = await body();
    expect(codeBlockLineAnchor(between(root, '#before', '[data-line="3"]'))).to.deep.equal({ kind: 'line-range', start: 1, end: 3 });
    expect(codeBlockLineAnchor(between(root, '#before', '[data-line="2"]'))).to.deep.equal({ kind: 'line-range', start: 2, end: 2 });
  });

  it('has no anchor for an empty selection, an unnumbered line or text outside every line', async () => {
    const root = await body();
    const range = between(root, '[data-line="none"]', '[data-line="none"]');
    expect(codeBlockLineAnchor(range)).to.equal(null);
    range.selectNodeContents(root.querySelector('#before')!.firstChild!);
    expect(codeBlockLineAnchor(range)).to.equal(null);
    range.collapse(true);
    expect(codeBlockLineAnchor(range)).to.equal(null);
    const loose = document.createTextNode('loose text');
    range.setStart(loose, 0);
    range.setEnd(loose, 4);
    expect(codeBlockLineAnchor(range)).to.equal(null);
  });
});
