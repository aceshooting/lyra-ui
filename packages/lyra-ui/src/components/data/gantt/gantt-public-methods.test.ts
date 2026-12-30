import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { holdFrames } from '../../../../test/frames.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { RESOURCES, TASKS, bar, mountGantt, root, rowIds } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { GanttTask, LyraGantt } from './gantt.class.js';

const DAY = 86_400_000;
const body = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[part="body"]')!;
const cells = (el: LyraGantt, row: number) => [...root(el).querySelectorAll(`[data-row="${row}"] [part="cell"]`)].map(cell => cell.textContent!.trim());
const settle = async (el: LyraGantt) => { await el.updateComplete; await Promise.resolve(); await el.updateComplete; };
const series = (count: number): GanttTask[] => Array.from({ length: count }, (_, index) => ({
  id: `t${index}`, title: `Task ${index}`, start: Date.UTC(2026, 2, 1 + index), end: Date.UTC(2026, 2, 3 + index),
}));

describe('<lr-gantt> public methods', () => {
  it('uses the live scroll offsets when a hidden, filtered chart is shown again', async () => {
    const tasks = series(200);
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
    const firstTick = () => root(el).querySelector('[part="tick"]')!.textContent;
    const start = firstTick();
    body(el).scrollTo({ top: 5000, left: 2500 });
    await waitUntil(() => bar(el, 't1') === null && firstTick() !== start);
    el.style.display = 'none';
    el.tasks = [];
    await el.updateComplete;
    el.tasks = tasks;
    await el.updateComplete;
    el.style.display = '';
    await waitUntil(() => bar(el, 't1') !== null && firstTick() === start);
    expect([body(el).scrollTop, body(el).scrollLeft]).to.deep.equal([0, 0]);
  });

  it('honors commands sent with the new tasks before the next render', async () => {
    const el = await mountGantt();
    for (const id of ['collapse', 'expand', 'jump']) {
      el.tasks = [
        { id, title: 'Group', collapsed: id !== 'collapse' },
        { id: 'target', title: 'Target', parent: id, start: '2026-03-03', end: '2026-03-06' },
      ];
      if (id === 'collapse') el.collapseAll();
      else if (id === 'expand') el.expandAll();
      else el.scrollToTask('target');
      await settle(el);
      expect(rowIds(el), id).to.deep.equal(id === 'collapse' ? ['Group'] : ['Group', 'Target']);
    }
  });

  it('centers explicit date and task jumps before the first measurement frame', async () => {
    const tasks = [{ id: 'initial', title: 'Initial', start: '2026-03-01' }, { id: 'target', title: 'Target', start: '2026-07-01' }];
    for (const method of ['date', 'task']) {
      const release = holdFrames();
      try {
        const el = await fixture<LyraGantt>(html`<lr-gantt time-zone="UTC" scale="week" data-lr-motion="reduce" style="inline-size: 30rem"
          range-start="2026-01-01" range-end="2026-12-31" selected-key="initial" .tasks=${tasks}></lr-gantt>`);
        const settled = oneEvent(el, 'lr-range-change');
        if (method === 'date') el.scrollToDate('2026-07-01', { align: 'center' });
        else el.scrollToTask('target');
        const { start, end } = (await settled).detail;
        expect(body(el).scrollLeft, method).to.be.greaterThan(0);
        expect(Math.abs((start.getTime() + end.getTime()) / 2 - Date.UTC(2026, 6, 1)), method).to.be.lessThan(DAY);
      } finally { release(); }
    }
  });

  it('collapses and expands every parent', async () => {
    const el = await mountGantt();
    el.collapseAll();
    await el.updateComplete;
    expect(rowIds(el)).to.deep.equal(['Plan', 'Ship', 'Unscheduled work']);
    expect(root(el).querySelector('[data-row="0"]')!.getAttribute('aria-expanded')).to.equal('false');
    el.expandAll();
    await el.updateComplete;
    expect(rowIds(el)).to.have.length(5);
    expect(root(el).querySelector('[data-row="0"]')!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('carries out the methods called before the first render', async () => {
    const el = document.createElement('lr-gantt');
    el.timeZone = 'UTC';
    el.tasks = [{ ...TASKS[0]!, collapsed: true }, ...TASKS.slice(1)];
    el.expandAll();
    el.collapseAll();
    el.scrollToDate('2026-03-05');
    el.scrollToTask('spec');
    const host = (await mountGantt()).parentElement!;
    host.append(el);
    await el.updateComplete;
    // Everything was collapsed, and the last call opened the parent of its task again.
    expect(rowIds(el)).to.deep.equal(['Plan', 'Write spec', 'Review', 'Ship', 'Unscheduled work']);
  });

  it('expands collapsed ancestors and scrolls the row into view in both directions', async () => {
    const tasks = [...series(60), { id: 'group', title: 'Group', collapsed: true },
      { id: 'child', title: 'Child', parent: 'group', start: '2026-04-01', end: '2026-04-03' }];
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
    el.scrollToTask('child');
    await waitUntil(() => body(el).scrollTop > 100);
    await waitUntil(() => bar(el, 'child') !== null);
    expect(bar(el, 'child')!.getBoundingClientRect().top).to.be.lessThan(body(el).getBoundingClientRect().bottom);
    el.scrollToTask('t0');
    await waitUntil(() => body(el).scrollTop === 0);
  });

  it('leaves the scroll position alone for unknown tasks, removed tasks and unreadable dates', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${series(60)}></lr-gantt>`);
    el.scrollToTask('missing');
    el.scrollToDate('someday');
    el.tasks = series(60);
    el.scrollToTask('t50');
    el.tasks = series(40);
    await settle(el);
    expect([body(el).scrollTop, body(el).scrollLeft]).to.deep.equal([0, 0]);
  });

  it('scrolls to a date given as a day, an instant or a Date, at the start or the center', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-01-01" range-end="2026-12-31" .tasks=${TASKS}></lr-gantt>`);
    const left = async (value: string | number | Date, align?: 'start' | 'center') => {
      body(el).scrollTo({ left: 0, behavior: 'instant' });
      const settled = oneEvent(el, 'lr-range-change');
      el.scrollToDate(value, align ? { align } : undefined);
      return (await settled).detail;
    };
    const day = await left('2026-05-01');
    expect(Math.abs(day.start.getTime() - Date.UTC(2026, 4, 1))).to.be.lessThan(DAY / 2);
    const instant = await left(new Date(Date.UTC(2026, 7, 1)), 'center');
    expect(Math.abs((instant.start.getTime() + instant.end.getTime()) / 2 - Date.UTC(2026, 7, 1))).to.be.lessThan(DAY);
  });

  it('scrolls to a task in the resource view and ignores one that has no row there', async () => {
    const resources = Array.from({ length: 60 }, (_, index) => ({ id: `r${index}`, name: `R${index}` }));
    const tasks = [...TASKS, { id: 'last', title: 'Last', start: '2026-03-03', end: '2026-03-05', resourceId: 'r55' }];
    const el = await mountGantt(html`<lr-gantt view="resources" time-zone="UTC" .tasks=${tasks} .resources=${resources}></lr-gantt>`);
    el.scrollToTask('plan');
    await settle(el);
    expect(body(el).scrollTop).to.equal(0);
    el.scrollToTask('last');
    await waitUntil(() => body(el).scrollTop > 100);
    const row = bar(el, 'last')!.getBoundingClientRect();
    expect(row.bottom).to.be.lessThan(body(el).getBoundingClientRect().bottom + 1);
  });
});

describe('<lr-gantt> caller data', () => {
  it('treats collections that are not arrays as empty', async () => {
    const el = await mountGantt();
    el.dependencies = null as unknown as [];
    el.columns = 'title' as unknown as [];
    await el.updateComplete;
    expect(root(el).querySelector('[part="dependencies"]') === null).to.equal(true);
    expect(root(el).querySelectorAll('[part="column-header"]').length).to.be.greaterThan(1);
    el.view = 'resources';
    el.resources = null as unknown as [];
    await el.updateComplete;
    expect(rowIds(el)).to.deep.equal(['Unassigned']);
    el.tasks = undefined as unknown as [];
    await el.updateComplete;
    expect(root(el).querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('shows every field, with day and hour durations and a resource without a name by its id', async () => {
    const fields = ['resource', 'duration', 'progress', 'start', 'end', 'title'] as const;
    const tasks = [
      { id: 'days', title: 'Days', start: '2026-03-02', end: '2026-03-05', resourceId: 'ana', progress: 0.25 },
      { id: 'hours', title: 'Hours', start: '2026-03-02T08:00', end: '2026-03-02T14:00', resourceId: 'nameless' },
      { id: 'ghost', title: 'Ghost', start: '2026-03-02', end: '2026-03-03', resourceId: 'unknown' },
      { id: 'free', title: 'Free', start: '2026-03-02', end: '2026-03-03' },
      { id: 'later', title: 'Later', start: 'soon' },
    ];
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}
      .resources=${[null, { name: 'No id' }, { id: 'nameless' }, RESOURCES[0], { id: 'ana', name: 'Second Ana' }]}
      .columns=${fields.map(field => ({ field }))}></lr-gantt>`, '90rem');
    expect([...root(el).querySelectorAll('[part="column-header"]')].map(header => header.textContent!.trim()))
      .to.deep.equal(['Task', 'Resource', 'Duration', 'Progress', 'Start', 'End']);
    expect(cells(el, 0)).to.deep.equal(['Ana', '3 days', '25%', 'Mar 2, 2026', 'Mar 4, 2026']);
    expect(cells(el, 1).slice(0, 2)).to.deep.equal(['nameless', '6 hr']);
    expect(cells(el, 2)[0]).to.equal('unknown');
    expect(cells(el, 3)[0]).to.equal('');
    expect(cells(el, 4)).to.deep.equal(['', '', '', 'Not scheduled', '']);
    el.columns = [];
    await el.updateComplete;
    expect(root(el).querySelector('[part="column-header"]')!.textContent!.trim()).to.equal('Task');
  });

  it('describes a dependency on an unscheduled task without drawing or flagging it', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${TASKS} .dependencies=${[{ from: 'spec', to: 'later' }]}></lr-gantt>`);
    expect(root(el).getElementById(bar(el, 'spec')!.getAttribute('aria-describedby')!)!.textContent).to.equal('Blocks Unscheduled work, finish to start');
    expect(root(el).querySelector('[part="dependencies"]') === null).to.equal(true);
    el.withoutDependencies = true;
    await el.updateComplete;
    expect(bar(el, 'spec')!.hasAttribute('aria-describedby')).to.equal(false);
  });

  it('prefers a task text color over the derived one and drops an unsafe color', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${[
      { id: 'own', title: 'Own', start: '2026-03-02', end: '2026-03-05', color: '#000000', textColor: '#ff0000' },
      { id: 'bad', title: 'Bad', start: '2026-03-02', end: '2026-03-05', color: 'red; inset: 0', textColor: 'url(x)' },
    ]}></lr-gantt>`);
    expect(bar(el, 'own')!.style.getPropertyValue('--_lr-gantt-ink')).to.equal('#ff0000');
    expect(bar(el, 'bad')!.style.getPropertyValue('--_lr-gantt-fill')).to.equal('');
    expect(bar(el, 'bad')!.style.getPropertyValue('--_lr-gantt-ink')).to.equal('');
  });

  it('keeps a usable range when the start lies after every task', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2027-01-04" .tasks=${TASKS}></lr-gantt>`);
    for (const scale of ['day', 'month'] as const) {
      el.scale = scale;
      await el.updateComplete;
      expect(Number(root(el).querySelector<HTMLElement>('.frame')!.style.getPropertyValue('--_lr-gantt-units')), scale).to.be.closeTo(1, 0.05);
      expect(root(el).querySelector('[part="timescale"] .sr-only')!.textContent, scale).to.contain('2027');
    }
    el.rangeStart = null as unknown as string;
    await el.updateComplete;
    expect(root(el).querySelector('[part="timescale"] .sr-only')!.textContent).to.contain('2026');
  });

  it('warns once that tasks nested deeper than 32 levels were attached at level 32', async () => {
    const tasks = Array.from({ length: 34 }, (_, index) => ({ id: `n${index}`, title: `N${index}`, start: '2026-03-02', end: '2026-03-03', ...(index ? { parent: `n${index - 1}` } : {}) }));
    let el!: LyraGantt;
    const warnings = await captureDevWarnings(async () => {
      el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
      el.tasks = [...tasks];
      await el.updateComplete;
    }, ['lr-gantt:depth']);
    expect(warnings).to.have.length(1);
    expect(warnings[0]).to.contain('2 task(s) nested deeper than 32 levels');
    expect(Math.max(...[...root(el).querySelectorAll('[aria-level]')].map(row => Number(row.getAttribute('aria-level'))))).to.be.at.most(32);
  });

  it('reports times without a day for a timed task and orders equal starts by record', async () => {
    const timed = (id: string) => ({ id, title: id, start: '2026-03-02T08:00', end: '2026-03-02T14:00', resourceId: 'ana', critical: true });
    const el = await mountGantt(html`<lr-gantt view="resources" editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${[timed('b'), timed('a')]} .resources=${RESOURCES}></lr-gantt>`);
    const press = async (key: string) => {
      (root(el).activeElement ?? cell).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, composed: true, cancelable: true }));
      await settle(el);
    };
    const cell = root(el).querySelector<HTMLElement>('[data-row="0"] [data-col="1"]')!;
    await focusByKeyboard(cell);
    await press('Enter');
    expect((root(el).activeElement as HTMLElement).dataset['bar']).to.equal('b');
    expect(bar(el, 'b')!.getAttribute('part')).to.equal('bar bar-critical');
    await press(' ');
    await press('ArrowRight');
    const moved = oneEvent(el, 'lr-task-move-request');
    await press(' ');
    const { detail } = await moved;
    expect(['startDay' in detail, detail.start.getTime() - detail.previousStart.getTime()]).to.deep.equal([false, DAY / 24]);
  });

  it('reports the whole range when the table covers the chart', async () => {
    const el = await mountGantt(html`<lr-gantt table-inline-size="80rem" time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    const range = oneEvent(el, 'lr-range-change');
    body(el).dispatchEvent(new Event('scroll'));
    const { detail } = await range;
    expect([detail.start.toISOString(), detail.end.toISOString()]).to.deep.equal(['2026-03-01T00:00:00.000Z', '2026-03-15T00:00:00.000Z']);
  });

  it('moves the resource view tab stop to the timeline when the table is hidden', async () => {
    const el = await mountGantt(html`<lr-gantt view="resources" time-zone="UTC" .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`, '18rem');
    expect(root(el).querySelector('[part="row-header"][tabindex]') === null).to.equal(true);
    expect(root(el).querySelector('[data-grid] [tabindex="0"]')!.getAttribute('part')).to.equal('chart');
  });

  it('measures a chart that was mounted hidden once it is shown', async () => {
    const el = await mountGantt(html`<lr-gantt style="display: none" time-zone="UTC" .tasks=${TASKS}></lr-gantt>`);
    el.style.display = '';
    await waitUntil(() => Number(root(el).querySelector('[part="splitter"]')!.getAttribute('aria-valuenow')) > 0);
    expect(root(el).querySelectorAll('[part="column-header"]').length).to.be.greaterThan(1);
  });

  it('survives its tasks being cleared while a scroll is settling', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${series(60)}></lr-gantt>`);
    body(el).dispatchEvent(new Event('scroll'));
    el.tasks = [];
    const { detail } = await oneEvent(el, 'lr-range-change');
    expect(detail.end.getTime()).to.be.greaterThan(detail.start.getTime());
    expect(root(el).querySelector('[part="empty"]') !== null).to.equal(true);
    expect(sinkTexts().includes('Change cancelled')).to.equal(false);
  });
});

it('scrolls to a bar in a later lane of a tall resource row', async () => {
  const tasks = Array.from({ length: 40 }, (_, index) => ({ id: `b${index}`, title: `Bar ${index}`, start: '2026-03-02', end: '2026-03-05', resourceId: 'ana' }));
  const el = await mountGantt(html`<lr-gantt view="resources" style="block-size: 18rem" time-zone="UTC" .tasks=${tasks} .resources=${RESOURCES}></lr-gantt>`);
  el.scrollToTask('b39');
  await waitUntil(() => body(el).scrollTop > 100);
  await settle(el);
  const target = bar(el, 'b39')!.getBoundingClientRect();
  const frame = body(el).getBoundingClientRect();
  expect(target.top).to.be.greaterThan(frame.top);
  expect(target.bottom).to.be.lessThan(frame.bottom + 1);
});

it('keeps a date jump that follows a task jump in the same step', async () => {
  const tasks = [{ id: 'january', title: 'January', start: '2026-01-05', end: '2026-01-08' }];
  const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-01-01" range-end="2026-12-31" .tasks=${tasks}></lr-gantt>`);
  const settled = oneEvent(el, 'lr-range-change');
  el.scrollToTask('january');
  el.scrollToDate('2026-06-01');
  const { start } = (await settled).detail;
  expect(Math.abs(start.getTime() - Date.UTC(2026, 5, 1))).to.be.lessThan(DAY);
});
