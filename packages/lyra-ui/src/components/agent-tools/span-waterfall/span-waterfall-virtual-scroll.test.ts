import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-span-waterfall.js';
import type { LyraSpanWaterfall } from '../../lr-span-waterfall.js';
import type { LyraSpan } from '../trace-tree/span.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const spans = (count: number): LyraSpan[] => Array.from({ length: count }, (_, i) => ({
  id: `s${i}`, name: `Span ${i}`, kind: 'tool', startMs: i, endMs: i + 5, status: 'success',
}));
const bar = (el: LyraSpanWaterfall, id: string): HTMLElement | null =>
  el.shadowRoot!.querySelector<HTMLElement>(`[part="bar"][data-id="${id}"]`);
const rows = (el: LyraSpanWaterfall): number => el.shadowRoot!.querySelectorAll('[part="row"]').length;

describe('lr-span-waterfall virtual rows', () => {
  it('follows a scrolling ancestor, reveals the active span and moves focus to rows not yet mounted', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-span-waterfall .maxNodes=${5_000} .spans=${spans(1_500)}></lr-span-waterfall></div>`);
    const el = scroller.querySelector('lr-span-waterfall')!;
    await nextFrame();
    await el.updateComplete;
    expect(rows(el)).to.be.lessThan(100);
    expect(bar(el, 's1200') === null).to.equal(true);

    scroller.scrollTop = scroller.scrollHeight / 2;
    await waitUntil(() => bar(el, 's750') !== null, 'scrolling did not mount the middle rows');
    expect(rows(el)).to.be.lessThan(100);
    scroller.scrollTop = 0;
    await waitUntil(() => bar(el, 's2') !== null);

    await focusByKeyboard(bar(el, 's0')!);
    await sendKeys({ press: 'End' });
    await waitUntil(() => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'] === 's1499', 'End did not reach the last row');
    await waitUntil(() => bar(el, 's1499')!.getBoundingClientRect().bottom <= scroller.getBoundingClientRect().bottom + 1, 'the last row is out of view');
    await sendKeys({ press: 'Home' });
    await waitUntil(() => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'] === 's0', 'Home did not reach the first row');

    el.activeSpanId = 's900';
    await waitUntil(() => bar(el, 's900')?.getAttribute('aria-current') === 'true', 'the active row was not mounted');
    const row = bar(el, 's900')!.closest('[part="row"]')!;
    expect([row.getAttribute('aria-posinset'), row.getAttribute('aria-setsize')]).to.deep.equal(['901', '1500']);
  });

  it('stays at its place when the active span is outside the shown time range', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto" data-lr-motion="reduce">
      <lr-span-waterfall .maxNodes=${5_000} .spans=${spans(1_500)} .viewStartMs=${0} .viewEndMs=${100}></lr-span-waterfall></div>`);
    const el = scroller.querySelector('lr-span-waterfall')!;
    await nextFrame();
    await el.updateComplete;
    el.activeSpanId = 's900';
    await el.updateComplete;
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(scroller.scrollTop).to.equal(0);
    expect([bar(el, 's0') !== null, bar(el, 's900') === null]).to.deep.equal([true, true]);
    el.activeSpanId = 's60';
    await waitUntil(() => scroller.scrollTop > 0 && bar(el, 's60') !== null, 'the shown active span is not revealed');
  });

  it('stays where the reader scrolled while a row that left the window keeps focus', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-span-waterfall .maxNodes=${5_000} .spans=${spans(1_500)}></lr-span-waterfall></div>`);
    const el = scroller.querySelector('lr-span-waterfall')!;
    await nextFrame();
    await el.updateComplete;
    bar(el, 's0')!.focus({ preventScroll: true });
    await nextFrame();
    scroller.scrollTop = scroller.scrollHeight / 2;
    const target = scroller.scrollTop;
    await waitUntil(() => bar(el, 's5') === null, 'the window did not move');
    for (let frame = 0; frame < 4; frame += 1) await nextFrame();
    expect(scroller.scrollTop).to.be.closeTo(target, 100);
    expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('s0');
  });

  it('follows its own scroll box and drops the window with a short list', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .maxNodes=${5_000}
      style="display: block; block-size: 240px; overflow: auto" .spans=${spans(1_200)}></lr-span-waterfall>`);
    el.scrollTop = el.scrollHeight;
    await waitUntil(() => bar(el, 's1199') !== null);
    expect(rows(el)).to.be.lessThan(100);
    el.spans = spans(20);
    await el.updateComplete;
    expect(rows(el)).to.equal(20);
    el.dispatchEvent(new Event('scroll'));
    el.remove();
    expect(el.isConnected).to.equal(false);
  });

  it('follows the page when no ancestor scrolls', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .maxNodes=${5_000} .spans=${spans(1_200)}></lr-span-waterfall>`);
    const before = window.scrollY;
    try {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      await waitUntil(() => bar(el, 's1190') !== null);
      expect(rows(el)).to.be.lessThan(150);
    } finally {
      window.scrollTo({ top: before, behavior: 'instant' });
    }
  });

  it('drops a scroll still waiting for its frame when removed, and follows its scroll box again afterwards', async () => {
    const el = await fixture<LyraSpanWaterfall>(html`<lr-span-waterfall .maxNodes=${5_000}
      style="display: block; block-size: 240px; overflow: auto" .spans=${spans(1_200)}></lr-span-waterfall>`);
    const parent = el.parentElement!;
    el.dispatchEvent(new Event('scroll'));
    el.remove();
    parent.append(el);
    await el.updateComplete;
    el.scrollTop = el.scrollHeight;
    await waitUntil(() => bar(el, 's1199') !== null, 'scrolling after the move did not mount the last row');
    expect(rows(el)).to.be.lessThan(100);
  });
});

it('fills a scroll box that is tall, already scrolled or resized before any scroll event', async () => {
  const box = await fixture<HTMLElement>(html`<div style="block-size: 2400px; overflow: auto"></div>`);
  const el = document.createElement('lr-span-waterfall') as LyraSpanWaterfall;
  el.maxNodes = 5_000;
  el.spans = spans(1_500);
  box.append(el);
  const filled = (): boolean => {
    const bottom = box.getBoundingClientRect().top + box.clientHeight;
    return [...el.shadowRoot!.querySelectorAll('[part="row"]')].some((row) => row.getBoundingClientRect().bottom >= bottom);
  };
  await waitUntil(filled, 'the tall box is filled');
  box.style.blockSize = '4000px';
  await waitUntil(filled, 'the enlarged box is filled');
});
