import { expect, html, fixture, nextFrame } from '@open-wc/testing';
import '../../lr-span-waterfall.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';
import type { LyraSpan } from '../trace-tree/span.js';

const spans = (count: number): LyraSpan[] => Array.from({ length: count }, (_, i) => ({
  id: `s${i}`, name: `Span ${i}`, kind: 'tool', startMs: i, endMs: i + 5, status: 'success',
}));
const rows = (el: LyraSpanWaterfall): number => el.shadowRoot!.querySelectorAll('[part="row"]').length;

it('keeps a bounded set of rows on a page whose viewport has no height', async () => {
  const frame = await fixture<HTMLIFrameElement>(html`<iframe style="inline-size: 400px; block-size: 0; border: 0"></iframe>`);
  const el = document.createElement('lr-span-waterfall') as LyraSpanWaterfall;
  el.maxNodes = 5_000;
  el.spans = spans(1_200);
  frame.contentDocument!.body.append(el);
  await el.updateComplete;
  expect(frame.contentWindow!.innerHeight).to.equal(0);
  frame.contentWindow!.dispatchEvent(new Event('scroll'));
  await nextFrame();
  await nextFrame();
  await el.updateComplete;
  expect(rows(el)).to.be.greaterThan(5);
  expect(rows(el)).to.be.lessThan(100);
  el.remove();
});
