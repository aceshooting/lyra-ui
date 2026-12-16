import { expect, fixture, html } from '@open-wc/testing';
import { caretClientRect } from './text-caret-rect.js';

it('reports no caret for a control without a box or without a browsing context', async () => {
  const hidden = await fixture<HTMLInputElement>(html`<input style="display: none" value="abc" aria-label="Hidden" />`);
  expect(caretClientRect(hidden) === null).to.equal(true);
  const detached = document.implementation.createHTMLDocument('').createElement('input');
  expect(caretClientRect(detached, 0) === null).to.equal(true);
});

it('clamps unusable indexes to the text and measures the selection start by default', async () => {
  const input = await fixture<HTMLInputElement>(html`<input style="inline-size: 300px; line-height: normal" value="abcdef" aria-label="Code" />`);
  input.setSelectionRange(2, 2);
  const left = (index?: number): number => caretClientRect(input, index)!.left;
  expect(left()).to.equal(left(2));
  expect(left(NaN)).to.equal(left(6));
  expect(left(99)).to.equal(left(6));
  expect(left(-4)).to.equal(left(0));
  expect(left(0)).to.be.lessThan(left(6));
  expect(caretClientRect(input, 0)!.height).to.be.greaterThan(0);
});
