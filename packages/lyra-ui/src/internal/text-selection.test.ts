import { expect, fixture, html } from '@open-wc/testing';
import * as quote from './text-quote.js';
import {
  TEXT_SELECTION_RECT_LIMIT,
  boundedSelectionRects,
  boundedRangeText,
  boundedSelectionText,
  rangeTraversalBounds,
  normalizeQuoteText,
} from './text-selection.js';

describe('text-selection', () => {
  it('is not re-exported by the text-quote barrel', () => {
    expect('boundedSelectionText' in quote).to.equal(false);
    expect('boundedSelectionRects' in quote).to.equal(false);
    expect('normalizeQuoteText' in quote).to.equal(false);
    expect('TEXT_SELECTION_RECT_LIMIT' in quote).to.equal(false);
    expect('TEXT_QUOTE_LIMITS' in quote).to.equal(false);
    expect(TEXT_SELECTION_RECT_LIMIT).to.be.greaterThan(0);
    expect(normalizeQuoteText('  a\u00adb  ')).to.equal('ab');
  });

  it('reads normalized, bounded text across elements and copies finite rects', async () => {
    const root = await fixture<HTMLDivElement>(html`<div><p>Alpha   beta</p><p>foot&shy;ball <b>delta</b></p></div>`);
    const range = document.createRange();
    range.selectNodeContents(root);
    expect(boundedSelectionText(range)).to.equal('Alpha betafootball delta');
    expect(boundedSelectionText(range, 5)).to.equal('Alpha');
    expect(boundedSelectionText(range, 0)).to.equal('');
    expect(boundedSelectionText(range, Number.NaN)).to.equal('Alpha betafootball delta');
    const text = root.querySelector('p')!.firstChild!;
    const inner = document.createRange();
    inner.setStart(text, 2);
    inner.setEnd(text, 9);
    expect(boundedSelectionText(inner)).to.equal('pha b');
    const rects = boundedSelectionRects(range);
    expect(rects.length).to.be.greaterThan(0);
    expect(Object.isFrozen(rects) && Object.isFrozen(rects[0])).to.equal(true);
    expect(boundedSelectionRects(range, 1).length).to.equal(1);
    expect(boundedSelectionRects(range, Number.POSITIVE_INFINITY).length).to.equal(rects.length);
  });

  it('keeps the limit when normalization lengthens the text, without half a surrogate pair', () => {
    const range = document.createRange();
    const text = document.createTextNode(`${'q'.repeat(4_095)}\u0344`);
    range.selectNodeContents(text);
    expect(boundedSelectionText(range)).to.equal(`${'q'.repeat(4_095)}\u0308`);
    text.data = `${'q'.repeat(4_095)}\u{1f600}`;
    range.selectNodeContents(text);
    expect(boundedSelectionText(range)).to.equal('q'.repeat(4_095));
  });

  it('starts at range start and stops past range end instead of walking unrelated common-ancestor siblings', () => {
    const root = document.createElement('div');
    const makeBlocks = (ch: string): DocumentFragment => {
      const fragment = document.createDocumentFragment();
      for (let group = 0; group < 105; group++) {
        const paragraph = document.createElement('p');
        for (let index = 0; index < 200; index++) paragraph.append(document.createTextNode(ch));
        fragment.append(paragraph);
      }
      return fragment;
    };
    const start = document.createTextNode('hello ');
    const mid = document.createElement('b');
    mid.textContent = 'target';
    const end = document.createTextNode(' world');
    root.append(makeBlocks('b'), start, mid, end, makeBlocks('a'));

    const range = document.createRange();
    range.setStart(start, 2);
    range.setEnd(end, 4);
    const originalIntersects = range.intersectsNode.bind(range);
    let checks = 0;
    range.intersectsNode = (node) => {
      checks += 1;
      return originalIntersects(node);
    };

    expect(boundedSelectionText(range)).to.equal('llo target wor');
    expect(checks).to.equal(3);
  });

  it('handles element-boundary start/end offsets including end-of-element and start-of-element edges', async () => {
    const root = await fixture<HTMLDivElement>(html`<div><section id="a"><span>skip-a</span></section><p>keep</p><section id="b"><span>skip-b</span></section></div>`);
    const first = root.querySelector('#a')!;
    const second = root.querySelector('#b')!;
    const range = document.createRange();
    range.setStart(first, first.childNodes.length);
    range.setEnd(second, 0);
    expect(boundedSelectionText(range)).to.equal('keep');

    const childSlice = document.createRange();
    childSlice.setStart(root, 1);
    childSlice.setEnd(root, 2);
    expect(boundedSelectionText(childSlice)).to.equal('keep');

    const collapsed = document.createRange();
    collapsed.setStart(root, 1);
    collapsed.setEnd(root, 1);
    expect(boundedSelectionText(collapsed)).to.equal('');
  });
});

it('gives a collapsed range no traversal bounds', () => {
  const range = document.createRange();
  range.selectNodeContents(document.body);
  range.collapse(true);
  expect(rangeTraversalBounds(range).start === null && rangeTraversalBounds(range).stop === null).to.equal(true);
  expect(boundedRangeText(range, 10)).to.equal('');
});
