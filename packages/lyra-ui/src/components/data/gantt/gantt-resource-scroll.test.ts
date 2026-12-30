import { expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import type { LyraGantt } from './gantt.class.js';
import { mountGantt, root } from '../../../../test/gantt-fixtures.js';

const RESOURCES = Array.from({ length: 40 }, (_, index) => ({ id: `r${index}`, name: `Resource ${index}` }));
const TASKS = RESOURCES.flatMap(({ id }, index) => [2, 88].map((day) => {
  const start = Date.UTC(2026, 2, day, 0, index);
  return { id: `${id}-${day}`, title: `Task ${index} on ${day}`, resourceId: id, start, end: start + 86_400_000 };
}));

const mount = (view: 'tasks' | 'resources') => mountGantt(html`<lr-gantt view=${view} time-zone="UTC" range-start="2026-03-01" range-end="2026-05-31"
  style="block-size: 18rem" .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`, '40rem');
const bodyOf = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[part="body"]')!;
const barIds = (el: LyraGantt) => [...root(el).querySelectorAll<HTMLElement>('[data-bar]')].map((bar) => bar.dataset['bar']);
const frames = async (el: LyraGantt): Promise<void> => {
  for (let index = 0; index < 3; index += 1) await new Promise((resolve) => requestAnimationFrame(resolve));
  await el.updateComplete;
};

/** Scrolls and counts the bar labels that are written for it. */
async function labelsFor(el: LyraGantt, scroll: (body: HTMLElement) => void): Promise<number> {
  const target = el as unknown as { taskLabel(...args: unknown[]): string };
  const original = target.taskLabel;
  let labels = 0;
  target.taskLabel = function (...args) { labels += 1; return original.apply(this, args); };
  const moved = oneEvent(bodyOf(el), 'scroll');
  scroll(bodyOf(el));
  await moved;
  await frames(el);
  target.taskLabel = original;
  return labels;
}

describe('<lr-gantt> resource view scrolling', () => {
  it('writes no bar again for a vertical scroll, and reports the settled range', async () => {
    const el = await mount('resources');
    const range = oneEvent(el, 'lr-range-change');
    expect(await labelsFor(el, (body) => { body.scrollTop = 40; })).to.equal(0);
    expect(bodyOf(el).scrollTop).to.equal(40);
    const { detail } = await range;
    expect(detail.end.getTime()).to.be.greaterThan(detail.start.getTime());
  });

  it('still shows the bars of the dates it is scrolled to', async () => {
    const el = await mount('resources');
    expect(barIds(el)).to.include('r0-2').and.not.include('r0-88');
    expect(await labelsFor(el, (body) => { body.scrollLeft = body.scrollWidth; body.scrollTop = 80; })).to.be.greaterThan(0);
    expect(barIds(el)).to.include('r0-88').and.not.include('r0-2');
  });

  it('renders the rows in view after a change to the task view', async () => {
    const el = await mount('resources');
    await labelsFor(el, (body) => { body.scrollTop = 900; });
    el.view = 'tasks';
    await el.updateComplete;
    const shown = (): boolean => {
      const body = bodyOf(el).getBoundingClientRect();
      const hit = root(el).elementFromPoint(body.left + 20, body.top + body.height * 0.7);
      return Boolean(hit?.closest('[data-row]'));
    };
    expect(bodyOf(el).scrollTop).to.be.greaterThan(500);
    expect(shown(), 'in the first task view render').to.equal(true);
    expect(await labelsFor(el, (body) => { body.scrollTop = 0; })).to.be.greaterThan(0);
    expect(shown()).to.equal(true);
    await waitUntil(() => barIds(el).includes('r0-2'));
  });
});
