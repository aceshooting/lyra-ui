import { expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { RESOURCES, TASKS, bar, mountGantt, root, rowIds } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { GanttTask, LyraGantt } from './gantt.class.js';

const chart = (options: { view?: string; tasks?: readonly GanttTask[]; dir?: string; editable?: boolean } = {}) => html`<div dir=${options.dir ?? 'ltr'}><lr-gantt
  ?editable=${options.editable ?? true} view=${options.view ?? 'tasks'} time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
  .tasks=${options.tasks ?? TASKS} .resources=${RESOURCES}></lr-gantt></div>`;
const active = (el: LyraGantt) => root(el).activeElement as HTMLElement;
const cell = (el: LyraGantt, row: number, col = 0) => root(el).querySelector<HTMLElement>(`[data-row="${row}"] [data-col="${col}"]`)!;
const splitterOf = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[part="splitter"]')!;
const bodyOf = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[part="body"]')!;
const at = (el: LyraGantt, id: string) => bar(el, id)!.style.getPropertyValue('--_lr-gantt-at');
const length = (el: LyraGantt, id: string) => bar(el, id)!.style.getPropertyValue('--_lr-gantt-length');

async function key(el: LyraGantt, name: string, init: KeyboardEventInit = {}): Promise<KeyboardEvent> {
  const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true, ...init });
  active(el).dispatchEvent(event);
  await el.updateComplete;
  await el.updateComplete;
  return event;
}
/** Records every request and selection event of a chart. */
function record(el: LyraGantt): string[] {
  const log: string[] = [];
  for (const name of ['lr-task-move-request', 'lr-task-resize-request', 'lr-task-progress-request', 'lr-task-select', 'lr-table-resize', 'lr-scale-change']) el.addEventListener(name, () => { log.push(name); });
  return log;
}
async function grab(el: LyraGantt, id: string) {
  await focusByKeyboard(bar(el, id)!);
  await el.updateComplete;
  await key(el, ' ');
  expect(bar(el, id)!.dataset['preview'], id).to.equal('true');
}
function pointer(target: Element, type: string, x: number, y: number, init: PointerEventInit = {}) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 9, button: 0, clientX: x, clientY: y, isPrimary: true, pointerType: 'mouse', ...init }));
}
const center = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
};

describe('<lr-gantt> keyboard edges', () => {
  it('moves by rows and pages and stops at both ends', async () => {
    const tasks = Array.from({ length: 60 }, (_, index) => ({ id: `t${index}`, title: `Task ${index}`, start: '2026-03-02', end: '2026-03-04' }));
    const el = await mountGantt(chart({ tasks }));
    await focusByKeyboard(cell(el, 0));
    const row = () => Number(active(el).closest<HTMLElement>('[data-row]')!.dataset['row']);
    await key(el, 'ArrowUp');
    expect(row()).to.equal(0);
    await key(el, 'PageDown');
    const page = row();
    expect(page).to.be.greaterThan(3);
    await key(el, 'ArrowUp');
    expect(row()).to.equal(page - 1);
    await key(el, 'PageUp');
    expect(row()).to.equal(0);
    await key(el, 'End', { ctrlKey: true });
    expect(row()).to.equal(59);
    await key(el, 'PageDown');
    expect(row()).to.equal(59);
  });

  it('expands only the siblings of a nested row with *', async () => {
    const leaf = (id: string, parent: string) => ({ id, title: id, parent, start: '2026-03-02', end: '2026-03-03' });
    const el = await mountGantt(chart({ tasks: [
      { id: 'top', title: 'top' }, { id: 'a', title: 'a', parent: 'top', collapsed: true }, leaf('a1', 'a'),
      { id: 'b', title: 'b', parent: 'top', collapsed: true }, leaf('b1', 'b'),
      { id: 'other', title: 'other', collapsed: true }, leaf('o1', 'other'),
    ] }));
    const toggled: unknown[] = [];
    el.addEventListener('lr-task-toggle', ({ detail }) => { toggled.push([detail.task.id, detail.expanded]); });
    await focusByKeyboard(cell(el, 1));
    await key(el, '*');
    expect(rowIds(el)).to.deep.equal(['top', 'a', 'a1', 'b', 'b1', 'other']);
    expect(toggled).to.deep.equal([['a', true], ['b', true]]);
    await key(el, '*');
    expect(toggled, 'nothing left to expand').to.have.length(2);
  });

  it('leaves repeated Enter, Space outside an editable bar and unknown keys alone', async () => {
    const el = await mountGantt(chart({ editable: false }));
    const log = record(el);
    await focusByKeyboard(cell(el, 1));
    await key(el, 'Enter', { repeat: true });
    expect((await key(el, ' ')).defaultPrevented).to.equal(false);
    expect((await key(el, 'q')).defaultPrevented).to.equal(false);
    expect(log).to.deep.equal([]);
    el.editable = true;
    await el.updateComplete;
    // The timeline cell of a task without a date holds no bar to pick up.
    await focusByKeyboard(cell(el, 4, root(el).querySelectorAll('[part="column-header"]').length));
    await key(el, ' ');
    expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
  });

  it('stops zooming at the finest scale and zooms from a row without a date', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    await focusByKeyboard(cell(el, 4));
    await key(el, '+');
    expect(el.scale).to.equal('hour');
    await key(el, '+');
    expect([el.scale, log]).to.deep.equal(['hour', ['lr-scale-change']]);
    el.view = 'resources';
    await el.updateComplete;
    await focusByKeyboard(cell(el, 0));
    await key(el, '-');
    expect(el.scale).to.equal('day');
  });

  it('scrolls to the current day with T', async () => {
    const now = Date.now();
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${[{ id: 'long', title: 'Long', start: now - 200 * 86_400_000, end: now + 200 * 86_400_000 }]}></lr-gantt>`);
    await focusByKeyboard(cell(el, 0));
    const todayInView = () => {
      const marker = center(root(el).querySelector('[part="today-marker"]')!).x;
      const box = bodyOf(el).getBoundingClientRect();
      return marker > box.left && marker < box.right;
    };
    for (const name of ['t', 'T']) {
      bodyOf(el).scrollTo({ left: 0, behavior: 'instant' });
      expect(todayInView()).to.equal(false);
      await key(el, name);
      await waitUntil(todayInView, `${name} did not scroll to today`, { timeout: 3000 });
    }
  });

  it('walks a resource cell by time and lane, selects with Enter and keeps its ends', async () => {
    const extra = (id: string, start: string, end: string) => ({ id, title: id, start, end, resourceId: 'ana' });
    const el = await mountGantt(chart({ view: 'resources', tasks: [...TASKS, extra('low', '2026-03-03', '2026-03-05'), extra('late', '2026-03-08', '2026-03-10')] }));
    const id = () => active(el).dataset['bar'];
    await focusByKeyboard(cell(el, 0, 1));
    await key(el, 'F2');
    expect(id()).to.equal('spec');
    await key(el, 'ArrowLeft');
    await key(el, 'ArrowUp');
    expect(id()).to.equal('spec');
    await key(el, 'ArrowDown');
    expect(id()).to.equal('low');
    await key(el, 'ArrowUp');
    expect(id()).to.equal('spec');
    await key(el, 'ArrowRight');
    await key(el, 'ArrowRight');
    expect(id()).to.equal('late');
    const selected = oneEvent(el, 'lr-task-select');
    await key(el, 'Enter');
    expect((await selected).detail.task.id).to.equal('late');
    expect(bar(el, 'late')!.getAttribute('aria-pressed')).to.equal('true');
    expect((await key(el, 'q')).defaultPrevented).to.equal(false);
    el.editable = false;
    await key(el, ' ');
    expect(bar(el, 'late')!.dataset['preview']).to.equal(undefined);
  });

  it('drops an unchanged bar without a request and ignores a held drop key', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    await grab(el, 'spec');
    await key(el, 'q');
    await key(el, 'Enter', { repeat: true });
    expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
    const { x, y } = center(bar(el, 'spec')!);
    pointer(bar(el, 'spec')!, 'pointerdown', x, y);
    pointer(bar(el, 'spec')!, 'pointerup', x, y);
    bar(el, 'spec')!.click();
    await key(el, ' ');
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    expect(log).to.deep.equal([]);
  });

  it('only moves a picked-up milestone or summary, and mirrors the arrows under RTL', async () => {
    for (const [dir, forward] of [['ltr', 'ArrowRight'], ['rtl', 'ArrowLeft']] as const) {
      const el = await mountGantt(chart({ dir }));
      for (const id of ['ship', 'plan']) {
        const [start, size] = [Number(at(el, id)), length(el, id)];
        await grab(el, id);
        await key(el, forward, { shiftKey: true });
        await key(el, 'ArrowUp', { shiftKey: true });
        await key(el, 'ArrowUp');
        expect([Number(at(el, id)), length(el, id)], `${dir} ${id}`).to.deep.equal([start, size]);
        await key(el, forward);
        expect([Number(at(el, id)), length(el, id)], `${dir} ${id}`).to.deep.equal([start + 1, size]);
        await key(el, 'Escape');
        expect(Number(at(el, id)), `${dir} ${id}`).to.equal(start);
      }
    }
  });

  it('reassigns an unassigned bar upward and keeps it at the last resource', async () => {
    const el = await mountGantt(chart({ view: 'resources' }));
    await focusByKeyboard(cell(el, 2, 1));
    await key(el, 'Enter');
    await key(el, ' ');
    await key(el, 'ArrowDown');
    const row = () => bar(el, 'ship')!.closest<HTMLElement>('[data-row]')!.dataset['row'];
    expect(row()).to.equal('2');
    await key(el, 'ArrowUp');
    expect(row()).to.equal('1');
    const moved = oneEvent(el, 'lr-task-move-request');
    await key(el, 'Enter');
    const { detail } = await moved;
    expect([detail.resourceId, detail.previousResourceId]).to.deep.equal(['ben', undefined]);
  });

  it('abandons a picked-up bar when focus leaves it, the view changes or editing ends', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    await grab(el, 'spec');
    await key(el, 'ArrowRight');
    await focusByKeyboard(root(el).querySelector<HTMLElement>('[part="today-button"]')!);
    await waitUntil(() => bar(el, 'spec')!.dataset['preview'] === undefined);
    expect(sinkTexts()).to.include('Change cancelled');
    await grab(el, 'spec');
    el.editable = false;
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    el.editable = true;
    await el.updateComplete;
    await grab(el, 'spec');
    el.view = 'resources';
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    expect(log).to.deep.equal([]);
  });

  it('releases a picked-up bar that a collapsed parent hides, but keeps it across a scale change', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    await grab(el, 'spec');
    el.scale = 'week';
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
    el.collapseAll();
    await el.updateComplete;
    expect(sinkTexts()).to.include('Change cancelled');
    el.expandAll();
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    bar(el, 'spec')!.click();
    expect(log).to.deep.equal(['lr-task-select']);
  });

  it('follows a picked-up task into new data and cancels when it loses its dates', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    await grab(el, 'spec');
    await key(el, 'ArrowRight');
    const replacement = { ...TASKS[1]!, title: 'Renamed' };
    el.tasks = TASKS.map(task => (task.id === 'spec' ? replacement : task));
    await el.updateComplete;
    const moved = oneEvent(el, 'lr-task-move-request');
    await key(el, 'Enter');
    expect((await moved).detail.task === replacement).to.equal(true);
    await grab(el, 'review');
    await key(el, 'ArrowRight');
    el.tasks = TASKS.map(task => (task.id === 'review' ? { ...task, start: 'soon' } : task));
    await el.updateComplete;
    expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
    expect(sinkTexts()).to.include('Change cancelled');
    expect(log).to.deep.equal(['lr-task-move-request']);
  });

  it('requests nothing for an untouched pick-up of a task new data moved, and carries a move over it', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const reschedule = async (start: string, end: string) => {
      el.tasks = TASKS.map(task => (task.id === 'spec' ? { ...task, start, end } : task));
      await el.updateComplete;
    };
    await grab(el, 'spec');
    await reschedule('2026-03-04', '2026-03-07');
    expect(at(el, 'spec'), 'shows the refreshed dates').to.equal('3');
    await key(el, ' ');
    expect(log).to.deep.equal([]);
    await grab(el, 'spec');
    await key(el, 'ArrowRight');
    await reschedule('2026-03-06', '2026-03-08');
    const moved = oneEvent(el, 'lr-task-move-request');
    await key(el, 'Enter');
    const { detail } = await moved;
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-07', '2026-03-09']);
  });

  it('acts on the focused task or bar after rows are inserted above it', async () => {
    const el = await mountGantt(chart());
    await focusByKeyboard(cell(el, 1));
    el.tasks = [{ id: 'new', title: 'New', start: '2026-03-02', end: '2026-03-03' }, ...TASKS];
    await el.updateComplete;
    const selected = oneEvent(el, 'lr-task-select');
    await key(el, 'Enter');
    expect(((await selected).detail.task as GanttTask).id).to.equal('spec');
    await key(el, 'ArrowDown');
    expect(active(el).closest<HTMLElement>('[data-row]')!.dataset['row']).to.equal('3');

    const byResource = await mountGantt(chart({ view: 'resources' }));
    await focusByKeyboard(bar(byResource, 'review')!);
    byResource.resources = [{ id: 'new', name: 'New' }, ...RESOURCES];
    await byResource.updateComplete;
    await key(byResource, ' ');
    expect(bar(byResource, 'review')!.dataset['preview']).to.equal('true');
  });

  it('cancels a drop whose task was removed just before it', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    await grab(el, 'spec');
    await key(el, 'ArrowRight');
    el.tasks = TASKS.filter(task => task.id !== 'spec');
    await key(el, 'Enter');
    expect(log).to.deep.equal([]);
    expect(sinkTexts()).to.include('Change cancelled');
    expect(bar(el, 'spec') === null).to.equal(true);
  });
});

describe('<lr-gantt> pointer edges', () => {
  it('ignores secondary buttons, touch, empty cells, small movement and other pointers', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const spec = bar(el, 'spec')!;
    const { x, y } = center(spec);
    const attempt = (target: Element, down: PointerEventInit = {}, dx = 60, move: PointerEventInit = down) => {
      pointer(target, 'pointerdown', x, y, down);
      pointer(target, 'pointermove', x + dx, y, move);
      pointer(target, 'pointerup', x + dx, y, move);
      pointer(target, 'pointercancel', x, y, down);
    };
    attempt(spec, { button: 2 });
    attempt(spec, { pointerType: 'touch' });
    attempt(root(el).querySelector('[data-row="4"] [part="chart"]')!);
    attempt(spec, {}, 2);
    attempt(spec, {}, 60, { pointerId: 10 });
    await el.updateComplete;
    expect(log).to.deep.equal([]);
    expect(root(el).querySelector('[data-preview], [data-pending]') === null).to.equal(true);
  });

  it('requests nothing for a bar dragged back to where it started', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const spec = bar(el, 'spec')!;
    const { x, y } = center(spec);
    pointer(spec, 'pointerdown', x, y);
    pointer(spec, 'pointermove', x + 80, y);
    await el.updateComplete;
    expect(Number(at(el, 'spec'))).to.equal(3);
    pointer(spec, 'pointermove', x, y);
    pointer(spec, 'pointerup', x, y);
    await el.updateComplete;
    expect([at(el, 'spec'), spec.dataset['preview'], spec.dataset['pending'], log]).to.deep.equal(['1', undefined, undefined, []]);
  });

  it('follows a dragged task into new data and cancels when it disappears', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const { x, y } = center(bar(el, 'spec')!);
    const replacement = { ...TASKS[1]!, title: 'Renamed' };
    pointer(bar(el, 'spec')!, 'pointerdown', x, y);
    pointer(bar(el, 'spec')!, 'pointermove', x + 40, y);
    el.tasks = TASKS.map(task => (task.id === 'spec' ? replacement : task));
    await el.updateComplete;
    pointer(bar(el, 'spec')!, 'pointermove', x + 80, y);
    const moved = oneEvent(el, 'lr-task-move-request');
    pointer(bar(el, 'spec')!, 'pointerup', x + 80, y);
    const { detail } = await moved;
    expect([detail.task === replacement, detail.startDay]).to.deep.equal([true, '2026-03-04']);
    const review = center(bar(el, 'review')!);
    pointer(bar(el, 'review')!, 'pointerdown', review.x, review.y);
    pointer(bar(el, 'review')!, 'pointermove', review.x + 60, review.y);
    el.tasks = TASKS.filter(task => task.id !== 'review');
    await el.updateComplete;
    const grid = root(el).querySelector('[data-grid]')!;
    pointer(grid, 'pointermove', review.x + 90, review.y);
    pointer(grid, 'pointerup', review.x + 90, review.y);
    expect(log).to.deep.equal(['lr-task-move-request']);
    expect(sinkTexts()).to.include('Change cancelled');
  });

  const layoutChanges: [string, (el: LyraGantt) => void, (el: LyraGantt) => void][] = [
    ['scale', el => { el.scale = 'week'; }, el => { el.scale = 'day'; }],
    ['range', el => { el.rangeStart = '2026-02-20'; }, el => { el.rangeStart = '2026-03-01'; }],
    ['first weekday', el => { el.firstDayOfWeek = 'mon'; }, el => { el.firstDayOfWeek = 'sun'; }],
    ['table', el => { el.withoutTable = true; }, el => { el.withoutTable = false; }],
    ['direction', el => { el.dir = 'rtl'; }, el => { el.dir = 'ltr'; }],
    ['collapsed parent', el => el.collapseAll(), el => el.expandAll()],
  ];
  for (const [name, change, undo] of layoutChanges) {
    it(`ends a bar drag without a request when the ${name} changes`, async () => {
      const el = await mountGantt(chart());
      el.firstDayOfWeek = 'sun';
      await el.updateComplete;
      const log = record(el);
      const grid = root(el).querySelector('[data-grid]')!;
      const from = center(bar(el, 'spec')!);
      pointer(bar(el, 'spec')!, 'pointerdown', from.x, from.y);
      pointer(grid, 'pointermove', from.x + 80, from.y);
      await el.updateComplete;
      expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
      change(el);
      await el.updateComplete;
      expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
      pointer(grid, 'pointermove', from.x + 160, from.y, { buttons: 0 });
      pointer(grid, 'pointerup', from.x + 160, from.y);
      expect(log).to.deep.equal([]);
      undo(el);
      await el.updateComplete;
      await waitUntil(() => bar(el, 'spec') !== null);
      const again = center(bar(el, 'spec')!);
      pointer(bar(el, 'spec')!, 'pointerdown', again.x, again.y);
      pointer(grid, 'pointermove', again.x + 80, again.y);
      pointer(grid, 'pointerup', again.x + 80, again.y);
      expect(log).to.deep.equal(['lr-task-move-request']);
    });
  }

  it('keeps a progress drag over new data until the bar changes its length', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const handle = bar(el, 'review')!.querySelector('[part="progress-handle"]')!;
    const { x, y } = center(handle);
    pointer(handle, 'pointerdown', x, y);
    pointer(handle, 'pointermove', x + 20, y);
    el.tasks = TASKS.map(task => ({ ...task }));
    el.resources = [...RESOURCES];
    await el.updateComplete;
    expect(bar(el, 'review')!.dataset['preview']).to.equal('true');
    el.tasks = TASKS.map(task => (task.id === 'review' ? { ...task, end: '2026-03-12' } : task));
    await el.updateComplete;
    expect(bar(el, 'review')!.dataset['preview']).to.equal(undefined);
    pointer(root(el).querySelector('[data-grid]')!, 'pointerup', x + 20, y);
    expect(log).to.deep.equal([]);
  });

  it('starts no drag on a bar whose task is already gone, and moves one that just became a milestone', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const spec = bar(el, 'spec')!;
    const point = center(spec);
    el.tasks = TASKS.filter(task => task.id !== 'spec');
    pointer(spec, 'pointerdown', point.x, point.y);
    pointer(root(el).querySelector('[data-grid]')!, 'pointermove', point.x + 60, point.y);
    await el.updateComplete;
    expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
    const handle = bar(el, 'review')!.querySelector('[part="resize-handle-end"]')!;
    const end = center(handle);
    el.tasks = TASKS.map(task => (task.id === 'review' ? { ...task, milestone: true } : task));
    pointer(handle, 'pointerdown', end.x, end.y);
    await el.updateComplete;
    const grid = root(el).querySelector('[data-grid]')!;
    pointer(grid, 'pointermove', end.x + 40, end.y);
    pointer(grid, 'pointerup', end.x + 40, end.y);
    expect(log).to.deep.equal(['lr-task-move-request']);
  });

  it('keeps the resource when a bar is dropped below the last row', async () => {
    const el = await mountGantt(chart({ view: 'resources' }));
    const spec = bar(el, 'spec')!;
    const { x, y } = center(spec);
    const below = root(el).querySelector('[part="rows"]')!.getBoundingClientRect().bottom + 40;
    const moved = oneEvent(el, 'lr-task-move-request');
    pointer(spec, 'pointerdown', x, y);
    pointer(spec, 'pointermove', x + 40, below);
    pointer(spec, 'pointerup', x + 40, below);
    const { detail } = await moved;
    expect([detail.startDay, 'resourceId' in detail]).to.deep.equal(['2026-03-03', false]);
  });

  it('carries a drag over data that moved the task, without another pointer move', async () => {
    const el = await mountGantt(chart());
    const { x, y } = center(bar(el, 'spec')!);
    pointer(bar(el, 'spec')!, 'pointerdown', x, y);
    pointer(bar(el, 'spec')!, 'pointermove', x + 40, y);
    await el.updateComplete;
    el.tasks = TASKS.map(task => (task.id === 'spec' ? { ...task, start: '2026-03-04', end: '2026-03-07' } : task));
    await el.updateComplete;
    const moved = oneEvent(el, 'lr-task-move-request');
    pointer(bar(el, 'spec')!, 'pointerup', x + 40, y);
    expect((await moved).detail.startDay).to.equal('2026-03-05');
  });

  it('scrolls down and back up while a bar is dragged near an edge', async () => {
    const tasks = Array.from({ length: 80 }, (_, index) => ({ id: `t${index}`, title: `Task ${index}`, start: '2026-03-05', end: '2026-03-08' }));
    const el = await mountGantt(chart({ tasks }));
    const first = bar(el, 't0')!;
    const { x, y } = center(first);
    const rect = bodyOf(el).getBoundingClientRect();
    pointer(first, 'pointerdown', x, y);
    pointer(first, 'pointermove', x, rect.bottom - 4);
    await waitUntil(() => bodyOf(el).scrollTop > 60);
    // New data replaces the gesture's task, so the frame scheduled for the old one stops.
    el.tasks = [...tasks];
    await el.updateComplete;
    for (let frame = 0; frame < 2; frame += 1) await new Promise(resolve => requestAnimationFrame(resolve));
    const scrolled = bodyOf(el).scrollTop;
    const grid = root(el).querySelector('[data-grid]')!;
    pointer(grid, 'pointermove', x, rect.top + 4);
    await waitUntil(() => bodyOf(el).scrollTop < scrolled);
    pointer(grid, 'pointermove', x, rect.top + rect.height / 2);
    pointer(root(el).querySelector('[data-grid]')!, 'pointercancel', x, y);
    await el.updateComplete;
    expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
  });
});

describe('<lr-gantt> wheel zoom edges', () => {
  it('accumulates small deltas into one step in either direction and ignores a sideways wheel', async () => {
    for (const dir of ['ltr', 'rtl']) {
      const el = await mountGantt(chart({ dir }));
      const log = record(el);
      const rect = bodyOf(el).getBoundingClientRect();
      const wheel = (init: WheelEventInit) => {
        const event = new WheelEvent('wheel', { ctrlKey: true, bubbles: true, cancelable: true, clientX: rect.left + rect.width / 2, clientY: rect.top + 60, ...init });
        bodyOf(el).dispatchEvent(event);
        return event.defaultPrevented;
      };
      expect(wheel({ deltaX: 40 }), dir).to.equal(false);
      expect(wheel({ deltaY: 10 }), dir).to.equal(true);
      expect(el.scale, dir).to.equal('day');
      for (let index = 0; index < 20 && el.scale === 'day'; index += 1) wheel({ deltaY: 10 });
      expect([el.scale, log], dir).to.deep.equal(['week', ['lr-scale-change']]);
      await el.updateComplete;
    }
  });
});

describe('<lr-gantt> table splitter', () => {
  it('resizes by keyboard within its bounds and reports each change once', async () => {
    for (const [dir, grow, shrink] of [['ltr', 'ArrowRight', 'ArrowLeft'], ['rtl', 'ArrowLeft', 'ArrowRight']] as const) {
      const el = await mountGantt(chart({ dir }));
      const sizes: string[] = [];
      el.addEventListener('lr-table-resize', event => { sizes.push(event.detail.inlineSize); });
      const splitter = splitterOf(el);
      const press = async (name: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true, ...init });
        splitter.dispatchEvent(event);
        await el.updateComplete;
        await el.updateComplete;
        return event.defaultPrevented;
      };
      await focusByKeyboard(splitter);
      const initial = Number(splitter.getAttribute('aria-valuenow'));
      expect(await press(grow), dir).to.equal(true);
      expect(Number(splitter.getAttribute('aria-valuenow')), dir).to.equal(initial + 16);
      await press(shrink);
      expect(Number(splitter.getAttribute('aria-valuenow')), dir).to.equal(initial);
      await press('Home');
      expect(splitter.getAttribute('aria-valuenow'), dir).to.equal(splitter.getAttribute('aria-valuemin'));
      await press('Home');
      await press('End');
      expect(splitter.getAttribute('aria-valuenow'), dir).to.equal(splitter.getAttribute('aria-valuemax'));
      expect(await press('End', { ctrlKey: true }), dir).to.equal(false);
      expect(await press('q'), dir).to.equal(false);
      expect(sizes, dir).to.have.length(4);
      expect(sizes[3], dir).to.equal(el.tableInlineSize);
      expect(root(el).activeElement?.getAttribute('part'), dir).to.equal('splitter');
    }
  });

  const interruptions: [string, (el: LyraGantt) => void, (el: LyraGantt) => void][] = [
    ['the table goes', el => { el.withoutTable = true; }, el => { el.withoutTable = false; }],
    ['the tasks go', el => { el.tasks = []; }, el => { el.tasks = TASKS; }],
    ['the direction changes', el => { el.dir = 'rtl'; }, el => { el.dir = 'ltr'; }],
    ['the browser cancels the pointer', () => pointer(document.body, 'pointercancel', 0, 0), () => {}],
    ['the splitter loses the pointer', el => pointer(splitterOf(el), 'lostpointercapture', 0, 0), () => {}],
  ];
  for (const [name, change, undo] of interruptions) {
    it(`ends a splitter drag without an event when ${name}`, async () => {
      const el = await mountGantt(chart());
      const log = record(el);
      const from = center(splitterOf(el));
      pointer(splitterOf(el), 'pointerdown', from.x, from.y);
      pointer(document.body, 'pointermove', from.x + 40, from.y);
      expect(el.tableInlineSize).to.not.equal('');
      change(el);
      await el.updateComplete;
      expect(el.tableInlineSize).to.equal('');
      pointer(document.body, 'pointermove', from.x + 80, from.y, { buttons: 0 });
      pointer(document.body, 'pointerup', from.x + 80, from.y);
      expect([el.tableInlineSize, log]).to.deep.equal(['', []]);
      undo(el);
      await el.updateComplete;
      const again = center(splitterOf(el));
      pointer(splitterOf(el), 'pointerdown', again.x, again.y);
      pointer(document.body, 'pointermove', again.x + 40, again.y);
      el.tasks = [...TASKS];
      await el.updateComplete;
      const width = parseFloat(el.tableInlineSize);
      pointer(document.body, 'pointermove', again.x + 60, again.y);
      expect(parseFloat(el.tableInlineSize)).to.equal(width + 20);
      pointer(document.body, 'pointerup', again.x + 60, again.y);
      expect(log).to.deep.equal(['lr-table-resize']);
    });
  }

  for (const [name, change] of [interruptions[0]!, interruptions[2]!]) {
    it(`drops a splitter drag that is released in the same task in which ${name}`, async () => {
      const el = await mountGantt(chart());
      const log = record(el);
      const { x, y } = center(splitterOf(el));
      pointer(splitterOf(el), 'pointerdown', x, y);
      pointer(document.body, 'pointermove', x + 40, y);
      change(el);
      pointer(document.body, 'pointerup', x + 40, y);
      await el.updateComplete;
      expect([el.tableInlineSize, log]).to.deep.equal(['', []]);
    });
  }

  it('keeps a splitter drag while an app writes earlier widths back', async () => {
    const el = await mountGantt(chart());
    const sizes: string[] = [];
    el.addEventListener('lr-table-resize', event => sizes.push(event.detail.inlineSize));
    const { x, y } = center(splitterOf(el));
    const initial = Number(splitterOf(el).getAttribute('aria-valuenow'));
    pointer(splitterOf(el), 'pointerdown', x, y);
    for (const step of [20, 40]) {
      pointer(document.body, 'pointermove', x + step, y);
      el.tableInlineSize = '200px';
      await el.updateComplete;
    }
    pointer(document.body, 'pointerup', x + 40, y);
    expect([sizes, el.tableInlineSize]).to.deep.equal([[`${initial + 40}px`], `${initial + 40}px`]);
  });

  it('widens toward the chart under RTL and ignores a secondary button', async () => {
    const el = await mountGantt(chart({ dir: 'rtl' }));
    const splitter = splitterOf(el);
    const { x, y } = center(splitter);
    const initial = Number(splitter.getAttribute('aria-valuenow'));
    pointer(splitter, 'pointerdown', x, y, { button: 2 });
    pointer(splitter, 'pointermove', x - 50, y, { button: 2 });
    pointer(splitter, 'pointerup', x - 50, y, { button: 2 });
    expect(el.tableInlineSize).to.equal('');
    const resized = oneEvent(el, 'lr-table-resize');
    pointer(splitter, 'pointerdown', x, y);
    pointer(splitter, 'pointermove', x - 50, y);
    pointer(splitter, 'pointerup', x - 50, y);
    expect((await resized).detail.inlineSize).to.equal(`${initial + 50}px`);
  });
});

describe('<lr-gantt> stray input', () => {
  it('ignores a repeated dependency list, a splitter move without a press and keys on an empty chart', async () => {
    const dependencies = [{ from: 'spec', to: 'review' }];
    const el = await mountGantt(chart());
    el.dependencies = dependencies;
    el.dependencies = el.dependencies;
    await el.updateComplete;
    const log = record(el);
    for (const type of ['pointermove', 'pointerup', 'pointercancel']) {
      splitterOf(el).dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 9, clientX: 40 }));
    }
    expect(log).to.deep.equal([]);
    el.style.display = 'none';
    await el.updateComplete;
    el.style.display = '';
    await focusByKeyboard(cell(el, 0));
    const target = active(el);
    el.tasks = [];
    target.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(rowIds(el)).to.deep.equal([]);
  });

  it('ends a splitter drag with the first pointer released', async () => {
    const el = await mountGantt(chart());
    const log = record(el);
    const splitter = splitterOf(el);
    const from = center(splitter);
    pointer(splitter, 'pointerdown', from.x, from.y, { pointerId: 21 });
    pointer(splitter, 'pointerdown', from.x, from.y, { pointerId: 22 });
    pointer(splitter, 'pointermove', from.x + 40, from.y, { pointerId: 21 });
    pointer(splitter, 'pointerup', from.x + 40, from.y, { pointerId: 21 });
    const width = el.tableInlineSize;
    pointer(splitter, 'pointermove', from.x + 90, from.y, { pointerId: 22 });
    pointer(splitter, 'pointerup', from.x + 90, from.y, { pointerId: 22 });
    expect(el.tableInlineSize).to.equal(width);
    expect(log).to.deep.equal(['lr-table-resize']);
  });

  it('drops a focused resource bar when the host clears the chart', async () => {
    const el = await mountGantt(chart({ view: 'resources' }));
    await focusByKeyboard(bar(el, 'spec')!);
    await el.updateComplete;
    el.tasks = [];
    el.resources = [];
    await key(el, 'Enter');
    expect(root(el).querySelectorAll('[part="empty"]').length).to.equal(1);
  });
});
