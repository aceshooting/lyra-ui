// Smooth scrolls to a row far away, over rows whose heights the list learns only on the way.
import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import type { LitElement } from 'lit';
import type { LyraSpan } from '../components/agent-tools/trace-tree/span.js';
import type { LyraSpanWaterfall } from '../components/lr-span-waterfall.js';
import type { LyraTraceTree } from '../components/lr-trace-tree.js';
import '../components/lr-span-waterfall.js';
import '../components/lr-task-list.js';
import '../components/lr-trace-tree.js';

const wait = (milliseconds: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, milliseconds));
const spans: LyraSpan[] = Array.from({ length: 1_500 }, (_, i) => ({
  id: `s${i}`, name: `Span ${i}${' and more words'.repeat(i > 50 && i < 650 ? 6 : 0)}`, kind: 'tool', startMs: i, endMs: i + 5, status: 'success',
}));

for (const name of ['lr-trace-tree', 'lr-span-waterfall'] as const) {
  describe(`${name} over rows of different heights`, () => {
    const mount = async (): Promise<{ scroller: HTMLElement; el: LyraTraceTree | LyraSpanWaterfall }> => {
      const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; inline-size: 300px; overflow: auto; --lr-trace-tree-name-white-space: normal">${
        name === 'lr-trace-tree' ? html`<lr-trace-tree .maxNodes=${5_000} .spans=${spans}></lr-trace-tree>`
          : html`<lr-span-waterfall .maxNodes=${5_000} .spans=${spans}></lr-span-waterfall>`}</div>`);
      const el = scroller.querySelector<LyraTraceTree | LyraSpanWaterfall>(name)!;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      return { scroller, el };
    };

    it('ends a smooth scroll with the active row in view', async () => {
      const { scroller, el } = await mount();
      el.activeSpanId = 's700';
      await waitUntil(() => scroller.scrollTop > 200, 'the scroll is under way', { interval: 5 });
      let last = -1;
      // wait-reason: the end of the smooth scroll and the correction after it have no common event.
      while (last !== scroller.scrollTop) { last = scroller.scrollTop; await wait(400); }
      const row = el.shadowRoot!.querySelector('[data-id="s700"]')?.closest('[part="row"]')?.getBoundingClientRect();
      const view = scroller.getBoundingClientRect();
      expect([(row?.top ?? -Infinity) >= view.top - 1, (row?.bottom ?? Infinity) <= view.bottom + 1], `${row?.top}-${row?.bottom} in ${view.top}-${view.bottom}`)
        .to.deep.equal([true, true]);
    });

    it('stays where the reader stopped a smooth scroll', async () => {
      const { scroller, el } = await mount();
      el.activeSpanId = 's700';
      await waitUntil(() => scroller.scrollTop > 200, 'the scroll is under way', { interval: 5 });
      scroller.dispatchEvent(new WheelEvent('wheel', { deltaY: -10 }));
      scroller.scrollTo({ top: 100, behavior: 'instant' });
      // wait-reason: a correction would come 150 ms after the last scroll.
      await wait(500);
      // Chromium can add one step of the replaced scroll. The span is thousands of pixels away.
      expect(scroller.scrollTop).to.be.lessThan(1000);
    });
  });
}

describe('rows that mount in front of the ones in view', () => {
  const words = (index: number): string => ' and more words'.repeat((index * 7) % 6);
  const long = spans.map((span, index) => ({ ...span, name: `Span ${index}${words(index)}` }));
  const tasks = spans.map(({ id }, index) => ({ id, label: `Task ${index}${words(index)}`, status: 'pending' as const }));
  for (const [name, selector, template] of [
    ['lr-trace-tree', '[part="row"]', () => html`<lr-trace-tree .maxNodes=${5_000} .spans=${long}></lr-trace-tree>`],
    ['lr-span-waterfall', '[part="row"]', () => html`<lr-span-waterfall .maxNodes=${5_000} .spans=${long}></lr-span-waterfall>`],
    ['lr-task-list', '[part="item"]', () => html`<lr-task-list .maxNodes=${5_000} .items=${tasks}></lr-task-list>`],
  ] as const) {
    it(`do not move them while the reader scrolls up in ${name}`, async () => {
      const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; inline-size: 260px; overflow: auto; --lr-trace-tree-name-white-space: normal">${template()}</div>`);
      const { shadowRoot } = scroller.querySelector(name)!;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      scroller.scrollTop = scroller.scrollHeight;
      for (let frame = 0; frame < 20; frame += 1) await nextFrame();
      const top = scroller.getBoundingClientRect().top;
      for (let step = 0; step < 40; step += 1) {
        const row = [...shadowRoot!.querySelectorAll(selector)].find((candidate) => candidate.getBoundingClientRect().bottom > top + 1)!;
        const before = row.getBoundingClientRect().top;
        scroller.scrollTop -= 100;
        for (let frame = 0; frame < 3; frame += 1) await nextFrame();
        expect(row.getBoundingClientRect().top - before, `step ${step}`).to.be.closeTo(100, 1.5);
      }
    });
  }
});

describe('the place of the window', () => {
  const equal = spans.map((span, index) => ({ ...span, name: `Span ${index}` }));
  const tasks = equal.map(({ id, name }) => ({ id, label: name, status: 'pending' as const }));
  const mount = async (template: unknown, height = 300): Promise<{ scroller: HTMLElement; el: LitElement; rows: () => DOMRect[] }> => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: ${height}px; inline-size: 300px; overflow: auto">${template}</div>`);
    const el = scroller.firstElementChild as LitElement;
    for (let frame = 0; frame < 6; frame += 1) await nextFrame();
    const rows = (): DOMRect[] => [...el.shadowRoot!.querySelectorAll('[part="row"], [part="item"]')].map((row) => row.getBoundingClientRect());
    return { scroller, el, rows };
  };

  it('fills the viewport when only the list is scaled', async () => {
    const { scroller, el, rows } = await mount(html`<lr-task-list .maxNodes=${5_000} .items=${tasks}></lr-task-list>`, 1000);
    el.style.transform = 'scale(0.5)';
    el.style.transformOrigin = 'top left';
    scroller.scrollTop = 4000;
    for (let frame = 0; frame < 6; frame += 1) await nextFrame();
    const view = scroller.getBoundingClientRect();
    expect(Math.max(...rows().map(({ bottom }) => bottom))).to.be.at.least(view.bottom);
  });

  for (const [name, template] of [
    ['lr-trace-tree', html`<lr-trace-tree .maxNodes=${5_000} .spans=${equal}></lr-trace-tree>`],
    ['lr-span-waterfall', html`<lr-span-waterfall .maxNodes=${5_000} .spans=${equal}></lr-span-waterfall>`],
  ] as const) {
    it(`stays in view when the active row of ${name} is in view already`, async () => {
      const { scroller, el, rows } = await mount(template, 1200);
      scroller.scrollTop = 4000;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      const view = scroller.getBoundingClientRect();
      const shown = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-id]')].filter((row) => row.getBoundingClientRect().top > view.top + 5);
      (el as LyraTraceTree | LyraSpanWaterfall).activeSpanId = shown[1]!.dataset['id']!;
      // wait-reason: the end of a smooth scroll that moves nothing is judged 150 ms later, without an event.
      await wait(500);
      expect(scroller.scrollTop, 'the scroll position').to.equal(4000);
      expect(Math.min(...rows().map(({ top }) => top)), 'the first row').to.be.at.most(view.top);
      expect(Math.max(...rows().map(({ bottom }) => bottom)), 'the last row').to.be.at.least(view.bottom);
    });
  }

  for (const [name, template] of [
    ['lr-trace-tree', html`<lr-trace-tree .maxNodes=${5_000} .spans=${equal}></lr-trace-tree>`],
    ['lr-span-waterfall', html`<lr-span-waterfall .maxNodes=${5_000} .spans=${equal}></lr-span-waterfall>`],
    ['lr-task-list', html`<lr-task-list .maxNodes=${5_000} .items=${tasks}></lr-task-list>`],
  ] as const) {
    it(`keeps rows of ${name} in view inside a scaled scroller`, async () => {
      const { scroller, rows } = await mount(template);
      scroller.style.transform = 'scale(0.5)';
      scroller.style.transformOrigin = 'top left';
      scroller.scrollTop = 4000;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      const view = scroller.getBoundingClientRect();
      expect(rows().some((row) => row.bottom > view.top && row.top < view.bottom)).to.equal(true);
    });

    it(`follows a scroll that comes while ${name} mounts other rows`, async () => {
      const { scroller, el } = await mount(template);
      scroller.scrollTop = 4000;
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      let scrolls = 0;
      el.addController({ hostUpdate: () => { if (scrolls++ === 0) scroller.scrollTop += 100; } });
      // So near that rows from before stay mounted.
      scroller.scrollTop = 4200;
      await waitUntil(() => scrolls > 0, 'other rows are mounted');
      for (let frame = 0; frame < 6; frame += 1) await nextFrame();
      expect(scroller.scrollTop).to.be.closeTo(4300, 1);
    });
  }
});
