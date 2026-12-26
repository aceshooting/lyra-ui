import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-trace-tree.js';
import type { LyraTraceTree } from '../../lr-trace-tree.js';
import { projectLyraSpans } from '../../../internal/trace-span.js';
import type { LyraSpan } from './span.js';

const spans = (count: number): LyraSpan[] => Array.from({ length: count }, (_, index) => ({
  id: `s${index}`, name: `Span ${index}`, kind: 'tool', status: 'success', startMs: index * 10, endMs: index * 10 + 8,
}));
const rows = (el: LyraTraceTree): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"]')];
const tabStops = (el: LyraTraceTree) => rows(el).filter(entry => entry.tabIndex === 0).map(entry => entry.dataset['id']);

describe('lr-trace-tree window edges', () => {
  it('returns to rows that exist when a long trace scrolled to its end gets shorter', async () => {
    const box = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-trace-tree .maxNodes=${5_000} .spans=${spans(3_000)}></lr-trace-tree></div>`);
    const el = box.querySelector('lr-trace-tree')!;
    await nextFrame();
    const last = () => Number(rows(el).at(-1)?.dataset['id']?.slice(1));
    await waitUntil(() => { box.scrollTop = box.scrollHeight; return last() > 1_100; }, 'the window did not follow the scroll');
    el.spans = spans(1_100);
    await el.updateComplete;
    await waitUntil(() => last() <= 1_099, 'the shorter trace shows no last span');
    expect(rows(el).length).to.be.lessThan(200);
  });

  for (const place of ['scroll box', 'page'] as const) {
    it(`keeps a bounded set of rows in a ${place} without height`, async () => {
      const frame = document.createElement('iframe');
      frame.style.cssText = `inline-size: 400px; block-size: ${place === 'page' ? 0 : 200}px; border: 0`;
      document.body.append(frame);
      try {
        const owner = frame.contentDocument!;
        const el = document.createElement('lr-trace-tree') as LyraTraceTree;
        el.maxNodes = 5_000;
        el.spans = spans(1_200);
        const box = owner.createElement('div');
        if (place === 'scroll box') box.style.cssText = 'block-size: 0; overflow: auto';
        owner.body.append(box);
        box.append(el);
        await el.updateComplete;
        (place === 'page' ? frame.contentWindow! : box).dispatchEvent(new Event('scroll'));
        await nextFrame();
        await nextFrame();
        await el.updateComplete;
        expect(rows(el).length).to.be.greaterThan(5);
        expect(rows(el).length).to.be.lessThan(200);
      } finally {
        frame.remove();
      }
    });
  }

  it('moves its tab stop to a visible row when the focused span is hidden', async () => {
    const list = spans(3);
    const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${[list[0]!, { ...list[1]!, parentId: 's0' }, { ...list[2]!, kind: 'llm' }]} active-span-id="s2"></lr-trace-tree>`);
    expect(tabStops(el)).to.deep.equal(['s2']);
    el.hiddenKinds = ['llm'];
    await el.updateComplete;
    expect(tabStops(el)).to.deep.equal(['s0']);
  });
});

it('hands the tab stop to the collapsed ancestor when a refresh hides the focused span', async () => {
  const nested = (): LyraSpan[] => spans(4).map((span, index) => index === 1 || index === 2 ? { ...span, parentId: `s${index - 1}` } : span);
  const el = await fixture<LyraTraceTree>(html`<lr-trace-tree .spans=${nested()} active-span-id="s2"></lr-trace-tree>`);
  expect(tabStops(el)).to.deep.equal(['s2']);
  el.shadowRoot!.querySelector<HTMLElement>('[data-id="s0"] [part="toggle"]')!.click();
  await el.updateComplete;
  expect(rows(el).map(row => row.dataset['id'])).to.deep.equal(['s0', 's3']);
  expect(tabStops(el)).to.deep.equal(['s0']);
});

it('renders an unloaded span list as an empty trace', () => {
  expect(projectLyraSpans(null as unknown as LyraSpan[]).spans.length).to.equal(0);
});
