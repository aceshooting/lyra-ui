import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { TemplateResult } from 'lit';
import { twoFrames } from '../../../test/frames.js';
import type { LyraSpanWaterfall } from './span-waterfall/span-waterfall.class.js';
import type { LyraTaskList } from './task-list/task-list.class.js';
import type { LyraSpan } from './trace-tree/span.js';
import type { LyraTraceTree } from './trace-tree/trace-tree.class.js';
import '../lr-kanban.js';
import '../lr-span-waterfall.js';
import '../lr-task-list.js';
import '../lr-trace-tree.js';

const LONG = 'A name that needs several lines in a narrow place, but only one in a wide one';
const spans: LyraSpan[] = Array.from({ length: 1_500 }, (_, index) => ({
  id: `r${index}`, name: `${index} ${LONG}`, kind: 'tool', status: 'success', startMs: index, endMs: index + 5, detail: LONG,
}));
const tasks = spans.map(({ id, name }) => ({ id, label: name, status: 'pending' as const }));
const cards = spans.map(({ id, name }) => ({ id, label: name, column: 'todo' }));

const VIEWS: readonly (readonly [string, TemplateResult])[] = [
  ['trace tree', html`<lr-trace-tree max-nodes="2000" .spans=${spans}></lr-trace-tree>`],
  ['span waterfall', html`<lr-span-waterfall max-nodes="2000" .spans=${spans}></lr-span-waterfall>`],
  ['task list', html`<lr-task-list max-nodes="2000" .items=${tasks}></lr-task-list>`],
  ['kanban column', html`<lr-kanban virtualize-threshold="50" .columns=${[{ id: 'todo', label: 'To do' }]} .cards=${cards}
    style="--lr-kanban-cell-max-block-size: 400px"></lr-kanban>`],
];

interface Mounted { el: HTMLElement; scroller: HTMLElement; rows: () => HTMLElement[] }

async function mount(view: TemplateResult, width: number, scrolled = 0): Promise<Mounted> {
  const stage = await fixture<HTMLElement>(html`<div style="block-size: 400px; inline-size: ${width}px; overflow: auto; overflow-anchor: none"><div style="block-size: 90000px"></div></div>`);
  stage.scrollTop = scrolled;
  const holder = await fixture<HTMLElement>(html`<div>${view}</div>`);
  const el = holder.firstElementChild as HTMLElement;
  stage.prepend(el);
  if (!scrolled) stage.lastElementChild!.remove();
  const rows = () => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="row"], [part="item"][data-depth="0"], [data-card-id]')];
  await waitUntil(() => rows().length > 0);
  await twoFrames();
  return { el, scroller: el.shadowRoot!.querySelector<HTMLElement>('.windowed') ?? stage, rows };
}

/** The largest part of the scrollport that shows no row. */
function blank({ scroller, rows }: Mounted): number {
  const port = scroller.getBoundingClientRect();
  let covered = port.top;
  let largest = 0;
  for (const row of rows()) {
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom <= port.top || top >= port.bottom) continue;
    largest = Math.max(largest, top - covered);
    covered = Math.max(covered, bottom);
  }
  return Math.max(largest, port.bottom - covered);
}

for (const [name, view] of VIEWS) {
  describe(`the rows of a long ${name}`, () => {
    const expectFilled = async (mounted: Mounted): Promise<void> => {
      for (const part of [0.25, 0.6, 0.1]) {
        mounted.scroller.scrollTop = mounted.scroller.scrollHeight * part;
        await waitUntil(() => blank(mounted) < 24, `nothing but a gap at ${part}`);
        await twoFrames();
        expect(blank(mounted), `at ${part}`).to.be.lessThan(24);
      }
    };

    it('fill the view below a much higher first row', async () => {
      const mounted = await mount(view, 700);
      const sheet = document.createElement('style');
      sheet.textContent = `:is([part="row"], [part="item"], [data-card-id]) { min-block-size: 80px }
        :is([part="row"], [part="item"], [data-card-id]):is([data-id="r0"], [data-row-id="r0"], [data-card-id="r0"]) { min-block-size: 300px }`;
      mounted.el.shadowRoot!.append(sheet);
      (mounted.el as unknown as { requestUpdate(): void }).requestUpdate();
      await twoFrames();
      const [first, second, third] = mounted.rows();
      expect(first!.offsetHeight, 'the first row is higher').to.be.at.least(300);
      const range = 300 + 1_499 * (third!.offsetTop - second!.offsetTop);
      expect(mounted.scroller.scrollHeight, 'the scroll range').to.be.closeTo(range, range * 0.05);
      await expectFilled(mounted);
    });

    it('fill the view after the kept first row grew while it was scrolled away', async () => {
      const mounted = await mount(view, 700);
      if (name === 'task list') (mounted.el as LyraTaskList).reorderable = true;
      await twoFrames();
      mounted.scroller.scrollTop = mounted.scroller.scrollHeight / 2;
      const visible = (): boolean => blank(mounted) < 24;
      await waitUntil(visible, 'nothing but a gap');
      const kept = mounted.rows()[0]!;
      expect(kept.getBoundingClientRect().bottom, 'the first row is out of view').to.be.lessThan(mounted.scroller.getBoundingClientRect().top - 1_000);
      kept.style.minBlockSize = '1000px';
      await twoFrames();
      await waitUntil(visible, 'a gap after the first row grew');
      expect(mounted.rows()[0] === kept).to.equal(true);
    });

    it('fill the view after they became lower in a wider place', async () => {
      const mounted = await mount(view, 260);
      const narrow = mounted.rows()[1]!.offsetHeight;
      (mounted.el.parentElement!).style.inlineSize = '1100px';
      await twoFrames();
      expect(mounted.rows()[1]!.offsetHeight, 'the rows became lower').to.be.lessThan(narrow);
      await twoFrames();
      await expectFilled(mounted);
      const { scroller } = mounted;
      const typical = mounted.rows()[3]!.offsetTop - mounted.rows()[2]!.offsetTop;
      expect(scroller.scrollHeight, 'the scroll range').to.be.closeTo(1_500 * typical, 1_500 * typical * 0.1);
    });

    if (name !== 'kanban column') {
      const setRows = (el: HTMLElement, count: number): void => {
        if (name === 'task list') (el as LyraTaskList).items = tasks.slice(0, count);
        else (el as LyraTraceTree | LyraSpanWaterfall).spans = spans.slice(0, count);
      };
      const expectStart = async (mounted: Mounted, atMount: number): Promise<void> => {
        await twoFrames();
        expect(mounted.scroller.scrollTop).to.equal(0);
        // A heading above the rows is not a gap.
        expect(blank(mounted), 'the part without rows').to.be.closeTo(atMount, 2);
      };

      it('start at the top after the list was short', async () => {
        const mounted = await mount(view, 700);
        const atMount = blank(mounted);
        mounted.scroller.scrollTop = 20_000;
        await waitUntil(() => blank(mounted) < 24, 'nothing but a gap');
        setRows(mounted.el, 3);
        await twoFrames();
        mounted.scroller.scrollTop = 0;
        await twoFrames();
        setRows(mounted.el, 1_500);
        await expectStart(mounted, atMount);
      });

      it('start at the top after the list was removed and inserted again', async () => {
        const mounted = await mount(view, 700);
        const atMount = blank(mounted);
        mounted.scroller.scrollTop = 20_000;
        await waitUntil(() => blank(mounted) < 24, 'nothing but a gap');
        const { el, scroller } = mounted;
        el.remove();
        await twoFrames();
        scroller.scrollTop = 0;
        scroller.prepend(el);
        await expectStart(mounted, atMount);
      });

      if (name !== 'task list') {
        it('show the active row of the update that makes the list long', async () => {
          const mounted = await mount(view, 700);
          mounted.el.dataset['lrMotion'] = 'reduce';
          setRows(mounted.el, 3);
          await twoFrames();
          setRows(mounted.el, 1_500);
          (mounted.el as LyraTraceTree | LyraSpanWaterfall).activeSpanId = 'r900';
          await waitUntil(() => {
            const row = mounted.el.shadowRoot!.querySelector('[data-id="r900"]')?.getBoundingClientRect();
            const port = mounted.scroller.getBoundingClientRect();
            return row !== undefined && row.top >= port.top - 1 && row.bottom <= port.bottom + 1 && blank(mounted) < 24;
          }, 'the active row in a filled view');
        });

        for (const [motion, behavior] of [['full', 'smooth'], ['reduce', 'instant']] as const) {
          it(`scrolls once and ${behavior} to a distant active row with ${motion} motion`, async () => {
            const mounted = await mount(view, 700);
            mounted.el.dataset['lrMotion'] = motion;
            const calls: unknown[] = [];
            const own = Element.prototype.scrollIntoView;
            Element.prototype.scrollIntoView = function (this: Element, options) { calls.push([this.getAttribute('data-id'), options]); };
            try {
              (mounted.el as LyraTraceTree | LyraSpanWaterfall).activeSpanId = 'r900';
              await waitUntil(() => calls.length > 0, 'no scroll to the active row');
              await twoFrames();
            } finally {
              Element.prototype.scrollIntoView = own;
            }
            expect(calls).to.deep.equal([['r900', { block: 'nearest', behavior }]]);
          });
        }
      }

      it('fill the view of a place that was scrolled before', async () => {
        const mounted = await mount(view, 700, 20_000);
        await waitUntil(() => blank(mounted) < 24, 'nothing but a gap');
      });
    }
  });
}
