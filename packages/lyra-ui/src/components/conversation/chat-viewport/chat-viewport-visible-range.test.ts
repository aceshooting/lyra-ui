import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames as nextFrame } from '../../../../test/frames.js';
import '../../lr-chat-viewport.js';
import '../../lr-chat-message.js';
import '../../lr-virtual-list.js';
import type { LyraVirtualList } from '../../layout/virtual-list/virtual-list.class.js';
import type { LyraChatViewport } from './chat-viewport.class.js';
import { VisibleRange } from './visible-range.js';

type Range = { start: number; end: number } | null;
const pairs = (seen: readonly Range[]): (number[] | null)[] => seen.map(range => range && [range.start, range.end]);

describe('chat viewport: messages in view', () => {
  it('reports the messages in view at once and when they change, until it is told to stop', async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport .follow=${false} style="block-size:100px;--lr-chat-viewport-padding:0;--lr-chat-viewport-gap:20px">
        ${Array.from({ length: 10 }, () => html`<div style="block-size:40px;flex:none"></div>`)}
        <div hidden></div>
      </lr-chat-viewport>`);
    const scroll = el.shadowRoot!.querySelector<HTMLElement>('[part="scroll"]')!;
    await nextFrame();
    const seen: Range[] = [];
    const stop = el.observeVisibleRange(range => seen.push(range));
    expect(pairs(seen)).to.deep.equal([[0, 1]]);
    for (const [top, range] of [[10, null], [30, [0, 2]], [45, [1, 2]], [10_000, [8, 9]]] as const) {
      seen.length = 0;
      scroll.scrollTop = top;
      await nextFrame();
      expect(pairs(seen), `at ${top}`).to.deep.equal(range ? [[...range]] : []);
    }
    seen.length = 0;
    el.replaceChildren();
    await waitUntil(() => seen.length === 1);
    expect(seen).to.deep.equal([null]);
    stop();
    el.innerHTML = '<div style="block-size:40px;flex:none"></div>';
    await nextFrame();
    expect(seen.length).to.equal(1);
  });

  it('counts the messages inside the one element that wraps them, beside a button', async () => {
    const message = html`<div style="block-size:40px;flex:none"><p style="margin:0">text</p></div>`;
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport .follow=${false} style="block-size:100px;--lr-chat-viewport-padding:0">
        <button type="button" style="block-size:20px;flex:none">Show earlier</button>
        <section><div class="list">${Array.from({ length: 10 }, () => message)}</div></section>
      </lr-chat-viewport>`);
    await nextFrame();
    const seen: Range[] = [];
    el.observeVisibleRange(range => seen.push(range));
    expect(pairs(seen)).to.deep.equal([[0, 1]]);
    expect(el.scrollToMessage(5, { behavior: 'auto' })).to.equal(true);
    await nextFrame();
    expect(pairs(seen).at(-1)).to.deep.equal([5, 7]);
    expect(el.scrollToMessage(10)).to.equal(false);

    // One message alone is not a wrapper.
    const single = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport style="block-size:100px"><lr-chat-message><p>a</p><p>b</p></lr-chat-message></lr-chat-viewport>`);
    expect([single.scrollToMessage(0), single.scrollToMessage(1)]).to.deep.equal([true, false]);
  });

  it('reports the rows of a virtual list', async () => {
    const el = await fixture<LyraChatViewport>(html`
      <lr-chat-viewport .follow=${false} style="block-size:120px">
        <lr-virtual-list row-height="40" .items=${Array.from({ length: 500 }, (_, index) => index)}
          .renderItem=${(item: unknown) => html`${item}`}></lr-virtual-list>
      </lr-chat-viewport>`);
    const list = el.querySelector('lr-virtual-list') as LyraVirtualList;
    await waitUntil(() => list.renderedRows.length > 0);
    await nextFrame();
    const seen: Range[] = [];
    el.observeVisibleRange(range => seen.push(range));
    expect(seen.at(-1)?.start).to.equal(0);
    list.scrollToIndex(300, { align: 'start', behavior: 'auto' });
    await waitUntil(() => seen.at(-1)?.start === 300);
    expect(seen.at(-1)!.end).to.be.within(302, 303);

    list.items = [];
    await waitUntil(() => seen.at(-1) === null, 'an empty list shows nothing');
    list.items = [1, 2];
    await waitUntil(() => seen.at(-1)?.end === 1, 'the rows are back');
  });
});

describe('chat viewport: visible range subscriptions', () => {
  it('stops a subscription even while another observer is receiving the change', () => {
    const ranges = new VisibleRange(() => null);
    const seen: Range[] = [];
    ranges.observe(range => { if (range) stop(); });
    const stop = ranges.observe(range => seen.push(range));
    ranges.set({ start: 1, end: 3 });
    expect(seen).to.deep.equal([null]);
  });

  it('does not keep a callback when its initial call throws before returning a stop function', () => {
    const ranges = new VisibleRange(() => ({ start: 0, end: 2 }));
    const seen: Range[] = [];
    expect(() => ranges.observe(range => {
      seen.push(range);
      if (seen.length === 1) throw new Error('initial call');
    })).to.throw('initial call');
    ranges.set(null);
    expect(pairs(seen)).to.deep.equal([[0, 2]]);
  });

  it('does not deliver an older range after a nested change', () => {
    const ranges = new VisibleRange(() => null);
    const seen: Range[] = [];
    ranges.observe(range => { if (range?.start === 1) ranges.set({ start: 2, end: 4 }); });
    ranges.observe(range => seen.push(range));
    ranges.set({ start: 1, end: 3 });
    expect(pairs(seen)).to.deep.equal([null, [2, 4]]);
  });
});
