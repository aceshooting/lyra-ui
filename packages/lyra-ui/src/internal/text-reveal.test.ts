import { expect, fixture, html } from '@open-wc/testing';
import '../components/lr-include.js';
import type { LyraInclude } from '../components/viewers/include/include.class.js';
import { revealTextRange } from './text-reveal.js';

const lines = (count: number): string => `${'line\n'.repeat(count)}hit`;

function lastWord(element: Element): Range {
  const text = [...element.childNodes].find((node): node is Text => node instanceof Text && node.data.length > 0)!;
  const range = document.createRange();
  range.setStart(text, text.length - 3);
  range.setEnd(text, text.length);
  return range;
}

function expectInside(range: Range, box: { left: number; right: number; top: number; bottom: number }): void {
  const rect = range.getBoundingClientRect();
  expect(rect.top, 'top').to.be.at.least(box.top - 1);
  expect(rect.bottom, 'bottom').to.be.at.most(box.bottom + 1);
  expect(rect.left, 'left').to.be.at.least(box.left - 1);
  expect(rect.right, 'right').to.be.at.most(box.right + 1);
}

describe('revealTextRange', () => {
  afterEach(() => window.scrollTo(0, 0));

  it('scrolls the element that holds the text, and leaves visible text where it is', async () => {
    const pre = await fixture<HTMLElement>(html`<pre style="height: 100px; padding-bottom: 50px; overflow: auto">${lines(100)}</pre>`);
    const range = lastWord(pre);
    revealTextRange(range);
    expectInside(range, pre.getBoundingClientRect());
    pre.scrollTop += 20;
    const before = pre.scrollTop;
    revealTextRange(range);
    expect(pre.scrollTop).to.equal(before);
  });

  for (const overflow of ['auto', 'hidden']) {
    it(`reveals a quote that starts in an overflow: ${overflow} pane and ends outside it`, async () => {
      const el = await fixture<LyraInclude>(html`<lr-include><pre style="height: 100px; overflow: ${overflow}">${'line\n'.repeat(100)}Total <span>due</span></pre>
<p>today</p></lr-include>`);
      const pre = el.querySelector('pre')!;
      expect(await el.scrollToAnchor({ kind: 'text-quote', quote: 'due today' })).to.equal(true);
      const opening = document.createRange();
      opening.selectNodeContents(pre.querySelector('span')!);
      expectInside(opening, pre.getBoundingClientRect());
    });
  }

  it('scrolls every scroller around the text, across a shadow root', async () => {
    const host = await fixture<HTMLElement>(html`<div><pre style="height: 200px; overflow: auto">${lines(100)}</pre></div>`);
    const pre = host.querySelector('pre')!;
    host.attachShadow({ mode: 'open' }).innerHTML =
      '<div style="height: 80px; overflow: auto"><div style="height: 500px"></div><slot></slot></div>';
    const outer = host.shadowRoot!.querySelector('div')!;
    const range = lastWord(pre);
    revealTextRange(range);
    expectInside(range, pre.getBoundingClientRect());
    expectInside(range, outer.getBoundingClientRect());
  });

  it('scrolls sideways in a right-to-left scroller', async () => {
    const pre = await fixture<HTMLElement>(
      html`<pre dir="rtl" style="width: 200px; overflow: auto">${'שלום '.repeat(100)}סוף</pre>`,
    );
    const range = lastWord(pre);
    revealTextRange(range);
    expect(pre.scrollLeft).to.be.below(0);
    expectInside(range, pre.getBoundingClientRect());
  });

  it('keeps the first word of a wide right-to-left quote in view', async () => {
    const pre = await fixture<HTMLElement>(html`<pre dir="rtl" style="width: 200px; overflow: auto"></pre>`);
    const text = document.createTextNode('שלום ' + 'עולם '.repeat(30));
    pre.append(text);
    const quote = document.createRange();
    quote.selectNodeContents(text);
    const first = quote.cloneRange();
    first.setEnd(text, 4);
    for (const left of [0, -pre.scrollWidth]) {
      pre.scrollLeft = left;
      revealTextRange(quote);
      expectInside(first, pre.getBoundingClientRect());
    }
  });

  it('scrolls a form whose controls carry the names of the members it reads', async () => {
    const names = ['scrollTo', 'scrollIntoView', 'scrollLeft', 'scrollTop', 'clientLeft', 'clientTop', 'clientWidth',
      'clientHeight', 'offsetWidth', 'offsetHeight', 'getBoundingClientRect', 'ownerDocument', 'nodeType',
      'parentElement', 'namespaceURI', 'id'];
    const el = await fixture<LyraInclude>(html`<lr-include><form id="terms" style="height: 100px; overflow: auto">
      ${names.map((name) => html`<input name=${name}>`)}<div style="height: 1000px"></div>needle <b>and</b> thread
      <div style="height: 1000px"></div></form></lr-include>`);
    const form = el.querySelector('form')!;
    const native = Element.prototype;
    const box = (): DOMRect => native.getBoundingClientRect.call(form);
    const needle = document.createRange();
    needle.selectNode(form.querySelector('b')!);
    for (const reveal of [
      () => el.search('needle and thread'),
      () => el.scrollToAnchor({ kind: 'text-quote', quote: 'needle and thread' }),
    ]) {
      native.scrollTo.call(form, 0, 0);
      expect(Boolean(await reveal())).to.equal(true);
      expectInside(needle, box());
    }
    expect(await el.scrollToAnchor({ kind: 'fragment', id: 'terms' })).to.equal(true);
  });

  it('scrolls around text in a scrolling SVG element', async () => {
    const page = await fixture<HTMLElement>(html`<div style="height: 100px; overflow: auto"><svg width="300" height="900"
      style="overflow: auto"><text x="0" y="800">hit</text></svg></div>`);
    const range = lastWord(page.querySelector('text')!);
    revealTextRange(range);
    expectInside(range, page.getBoundingClientRect());
  });

  it('scrolls the page to text in an element taller than the window', async () => {
    const pre = await fixture<HTMLElement>(html`<pre>${lines(300)}</pre>`);
    const range = lastWord(pre);
    revealTextRange(range);
    expectInside(range, { left: 0, top: 0, right: innerWidth, bottom: innerHeight });
  });
});
