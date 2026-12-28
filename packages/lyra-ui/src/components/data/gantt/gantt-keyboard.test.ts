import { expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { GanttMoveDetail, GanttTask } from './gantt.class.js';
import { RESOURCES, TASKS, bar, mountGantt, root, rowIds } from '../../../../test/gantt-fixtures.js';

type Gantt = Awaited<ReturnType<typeof mountGantt>>;
const active = (el: Gantt) => root(el).activeElement as HTMLElement | null;
const activeRow = (el: Gantt) => active(el)?.closest<HTMLElement>('[data-row]')?.dataset['row'];
const activeCol = (el: Gantt) => active(el)?.dataset['col'] ?? (active(el)?.dataset['bar'] !== undefined ? 'bar' : undefined);
async function press(el: Gantt, key: string) {
  await sendKeys({ press: key });
  await el.updateComplete;
  await el.updateComplete;
}
const firstStop = (el: Gantt) => root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!;

describe('<lr-gantt> keyboard', () => {
  it('keeps visible lanes in place and reveals the destination lane of a reassigned bar', async () => {
    const span = { start: '2026-03-02', end: '2026-03-05' };
    const tasks = Array.from({ length: 30 }, (_, i) => ({ id: `b${i}`, title: `Bar ${i}`, resourceId: 'ben', ...span }));
    tasks.push({ id: 'move', title: 'Move', resourceId: 'ana', ...span });
    const el = await mountGantt(html`<lr-gantt view="resources" editable time-zone="UTC" style="block-size: 18rem"
      .tasks=${tasks} .resources=${RESOURCES}></lr-gantt>`);
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    el.scrollToTask('b14');
    await waitUntil(() => body.scrollTop > 100);
    await focusByKeyboard(bar(el, 'b14')!);
    const top = body.scrollTop;
    await press(el, 'ArrowDown');
    expect(active(el)?.dataset['bar']).to.equal('b15');
    expect(body.scrollTop).to.equal(top);
    await focusByKeyboard(bar(el, 'move')!);
    await press(el, ' ');
    await press(el, 'ArrowDown');
    expect(activeRow(el)).to.equal('1');
    expect(bar(el, 'move')!.getBoundingClientRect().bottom).to.be.at.most(body.getBoundingClientRect().bottom + 1);
  });

  it('keeps one tab stop and moves between rows and cells', async () => {
    const el = await mountGantt();
    expect(root(el).querySelectorAll('[data-grid] [tabindex="0"]')).to.have.length(1);
    await focusByKeyboard(firstStop(el));
    expect([activeRow(el), activeCol(el)]).to.deep.equal(['0', '0']);
    await press(el, 'ArrowDown');
    expect(activeRow(el)).to.equal('1');
    await press(el, 'End');
    expect(activeCol(el)).to.equal('bar');
    expect(active(el)!.dataset['bar']).to.equal('spec');
    await press(el, 'Home');
    expect(activeCol(el)).to.equal('0');
    await press(el, 'Control+End');
    expect(activeRow(el)).to.equal('4');
    await press(el, 'Control+Home');
    expect(activeRow(el)).to.equal('0');
    expect(root(el).querySelectorAll('[data-grid] [tabindex="0"]')).to.have.length(1);
  });

  it('collapses and expands a parent from its title and moves to parent and child', async () => {
    const el = await mountGantt();
    await focusByKeyboard(firstStop(el));
    const toggled = oneEvent(el, 'lr-task-toggle');
    await press(el, 'ArrowLeft');
    expect((await toggled).detail.expanded).to.equal(false);
    expect(rowIds(el)).to.deep.equal(['Plan', 'Ship', 'Unscheduled work']);
    await press(el, 'ArrowRight');
    expect(rowIds(el)).to.have.length(5);
    await press(el, 'ArrowRight');
    expect(activeRow(el)).to.equal('1');
    await press(el, 'ArrowLeft');
    expect(activeRow(el)).to.equal('0');
  });

  it('mirrors left and right under RTL', async () => {
    const el = await mountGantt(html`<div dir="rtl"><lr-gantt time-zone="UTC" .tasks=${TASKS}></lr-gantt></div>`);
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowRight');
    expect(rowIds(el)).to.have.length(3);
    await press(el, 'ArrowLeft');
    expect(rowIds(el)).to.have.length(5);
  });

  it('selects with Enter and expands siblings with *', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${[...TASKS.map(task => (task.id === 'plan' ? { ...task, collapsed: true } : task))]}></lr-gantt>`);
    expect(rowIds(el)).to.have.length(3);
    await focusByKeyboard(firstStop(el));
    await press(el, '*');
    expect(rowIds(el)).to.have.length(5);
    const selected = oneEvent(el, 'lr-task-select');
    await press(el, 'Enter');
    expect(((await selected).detail.task as GanttTask).id).to.equal('plan');
    expect(el.selectedKey).to.equal('plan');
    expect(el.selectedId).to.equal('plan');
  });

  it('picks a bar up, moves and resizes it, and requests the change on drop', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'End');
    await press(el, ' ');
    expect(sinkTexts().some(text => text.startsWith('Picked up Write spec'))).to.equal(true);
    await press(el, 'ArrowRight');
    await press(el, 'Shift+ArrowRight');
    expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
    const moved = oneEvent(el, 'lr-task-move-request');
    await press(el, ' ');
    const detail = (await moved).detail as GanttMoveDetail;
    expect(detail.task.id).to.equal('spec');
    expect(detail.startDay).to.equal('2026-03-03');
    expect(detail.endDay).to.equal('2026-03-07');
    expect(detail.start.toISOString()).to.equal('2026-03-03T00:00:00.000Z');
    await el.updateComplete;
    expect(bar(el, 'spec')!.getAttribute('part')).to.contain('bar-pending');
    el.tasks = [...TASKS];
    await el.updateComplete;
    expect(bar(el, 'spec')!.getAttribute('part')).to.not.contain('bar-pending');
  });

  it('changes progress, cancels with Escape and restores a vetoed request', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    el.addEventListener('lr-task-progress-request', event => event.preventDefault());
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'ArrowDown');
    await press(el, 'End');
    await press(el, ' ');
    await press(el, 'Escape');
    expect(bar(el, 'review')!.dataset['preview']).to.equal(undefined);
    await press(el, ' ');
    await press(el, 'Shift+ArrowUp');
    const request = oneEvent(el, 'lr-task-progress-request');
    await press(el, 'Enter');
    const { detail } = await request;
    expect([detail.progress, detail.previousProgress]).to.deep.equal([0.6, 0.5]);
    await el.updateComplete;
    expect(bar(el, 'review')!.getAttribute('part')).to.not.contain('bar-pending');
    await waitUntil(() => sinkTexts().includes('Change cancelled'));
  });

  it('enters a resource cell, walks its bars and reassigns a picked-up bar', async () => {
    const el = await mountGantt(html`<lr-gantt view="resources" editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${[...TASKS, { id: 'extra', title: 'Extra', start: '2026-03-06', end: '2026-03-08', resourceId: 'ana' }]} .resources=${RESOURCES}></lr-gantt>`);
    await focusByKeyboard(firstStop(el));
    await press(el, 'End');
    await press(el, 'Enter');
    expect(active(el)!.dataset['bar']).to.equal('spec');
    await press(el, 'ArrowRight');
    expect(active(el)!.dataset['bar']).to.equal('extra');
    await press(el, 'Escape');
    expect(activeCol(el)).to.equal('1');
    await press(el, 'Enter');
    await press(el, ' ');
    await press(el, 'ArrowDown');
    const moved = oneEvent(el, 'lr-task-move-request');
    await press(el, 'Enter');
    const detail = (await moved).detail as GanttMoveDetail;
    expect([detail.resourceId, detail.previousResourceId]).to.deep.equal(['ben', 'ana']);
    await expect(el).to.be.accessible();
  });

  it('keeps focus on a row scrolled out of the rendered window and repairs focus when its task disappears', async () => {
    const tasks = Array.from({ length: 200 }, (_, index) => ({ id: `t${index}`, title: `Task ${index}`, start: '2026-03-02', end: '2026-03-04' }));
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
    await focusByKeyboard(firstStop(el));
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    body.scrollTo({ top: 3000 });
    const deepest = () => Math.max(...[...root(el).querySelectorAll<HTMLElement>('[data-row]')].map(row => Number(row.dataset['row'])));
    await waitUntil(() => deepest() > 60, 'the window follows the scroll offset', { timeout: 3000 });
    expect(root(el).querySelector('[data-row="0"]') !== null).to.equal(true);
    expect(activeRow(el)).to.equal('0');
    el.tasks = tasks.slice(1);
    await el.updateComplete;
    await waitUntil(() => active(el) !== null);
    expect(root(el).querySelectorAll('[data-grid] [tabindex="0"]')).to.have.length(1);
  });

  it('leaves the focused last row in place while the window scrolls up past it', async () => {
    const tasks = Array.from({ length: 300 }, (_, index) => ({ id: `t${index}`, title: `Task ${index}`, start: '2026-03-02', end: '2026-03-04' }));
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt>`);
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const row = (index: number) => root(el).querySelector<HTMLElement>(`[data-row="${index}"]`);
    const scrollTo = async (top: number, ready: () => boolean): Promise<void> => {
      body.scrollTop = top;
      await waitUntil(ready, 'the window follows the scroll offset', { timeout: 3000 });
      await el.updateComplete;
    };
    await scrollTo(body.scrollHeight, () => row(299) !== null);
    await focusByKeyboard(row(299)!.querySelector<HTMLElement>('[role="rowheader"]')!);
    await el.updateComplete;
    const last = row(299)!;
    const bottom = body.scrollTop;
    let removed: Node[] = [];
    const collect = (records: MutationRecord[]): void => { removed.push(...records.flatMap(record => [...record.removedNodes])); };
    const moves = new MutationObserver(collect);
    moves.observe(last.parentElement!, { childList: true });
    let top = bottom;
    // One jump that leaves part of the window in place.
    while (row(298) !== null) {
      await scrollTo(bottom, () => row(298) !== null);
      moves.takeRecords();
      removed = [];
      top -= last.offsetHeight;
      body.scrollTop = top;
      for (let frame = 0; frame < 2; frame += 1) await new Promise(resolve => requestAnimationFrame(resolve));
      await el.updateComplete;
    }
    expect(row(290) !== null, 'the windows overlap').to.equal(true);
    collect(moves.takeRecords());
    expect(removed.length, 'the window moved').to.be.greaterThan(0);
    expect(removed.includes(last), 'the row moved').to.equal(false);
    expect([activeRow(el), body.scrollTop]).to.deep.equal(['299', top]);
    moves.disconnect();
  });

  it('zooms with + and - inside the grid', async () => {
    const el = await mountGantt();
    await focusByKeyboard(firstStop(el));
    const change = oneEvent(el, 'lr-scale-change');
    await press(el, '-');
    expect((await change).detail).to.deep.equal({ scale: 'week', previousScale: 'day' });
    await press(el, '+');
    expect(el.scale).to.equal('day');
  });

  it('keeps focus on a grabbed bar across resource reassignment and reassigns from unknown resourceId in Unassigned', async () => {
    const el = await mountGantt(html`<lr-gantt view="resources" editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${[
        { id: 'spec', title: 'Write spec', start: '2026-03-02', end: '2026-03-05', resourceId: 'ana' },
        { id: 'orphan', title: 'Orphan', start: '2026-03-06', end: '2026-03-08', resourceId: 'gone' },
      ]} .resources=${RESOURCES}></lr-gantt>`);
    await focusByKeyboard(firstStop(el));
    await press(el, 'End');
    await press(el, 'Enter');
    expect(active(el)!.dataset['bar']).to.equal('spec');
    await press(el, ' ');
    await press(el, 'ArrowDown');
    // Wait past focusCheck timeout(0): focus must stay on the moved bar and preview must not cancel.
    await new Promise(resolve => setTimeout(resolve, 20));
    await el.updateComplete;
    expect(active(el)!.dataset['bar']).to.equal('spec');
    expect(activeRow(el)).to.equal('1');
    expect(bar(el, 'spec')!.dataset['preview']).to.equal('true');
    const moved = oneEvent(el, 'lr-task-move-request');
    await press(el, 'Enter');
    expect(((await moved).detail as GanttMoveDetail).resourceId).to.equal('ben');

    // Now pick up the orphan task (resourceId: 'gone', rendered in Unassigned row 2).
    await press(el, 'Escape');
    await press(el, 'ArrowDown');
    expect(activeRow(el)).to.equal('2');
    await press(el, 'Enter');
    expect(active(el)!.dataset['bar']).to.equal('orphan');
    await press(el, ' ');
    // ArrowDown from Unassigned must stay on Unassigned (never jump to row 0).
    await press(el, 'ArrowDown');
    expect(activeRow(el)).to.equal('2');
    // ArrowUp moves from Unassigned to Ben (row 1).
    await press(el, 'ArrowUp');
    await new Promise(resolve => setTimeout(resolve, 20));
    expect(active(el)!.dataset['bar']).to.equal('orphan');
    expect(activeRow(el)).to.equal('1');
    const reassigned = oneEvent(el, 'lr-task-move-request');
    await press(el, 'Enter');
    const detail = (await reassigned).detail as GanttMoveDetail;
    expect([detail.resourceId, detail.previousResourceId]).to.deep.equal(['ben', 'gone']);
  });

  it('emits both move and progress on combined keyboard drop and keeps only committed fields in pending', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
      .tasks=${TASKS} .resources=${RESOURCES} .columns=${[{ field: 'title' }, { field: 'duration' }, { field: 'resource' }]}></lr-gantt>`);
    const emitted: string[] = [];
    el.addEventListener('lr-task-move-request', () => emitted.push('move'));
    el.addEventListener('lr-task-progress-request', (event) => { emitted.push('progress'); event.preventDefault(); });
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'ArrowDown'); // review: Mar 5-7, 50%
    await press(el, 'End');
    await press(el, ' ');
    await press(el, 'ArrowRight'); // move +1 day
    await press(el, 'Shift+ArrowRight'); // resize +1 day -> 3 days duration
    expect(root(el).querySelector('[data-row="2"] [data-col="1"]')!.textContent!.trim()).to.equal('3 days');
    await press(el, 'Shift+ArrowUp'); // progress -> 60%
    await press(el, 'Enter');
    await el.updateComplete;
    expect(emitted).to.deep.equal(['move', 'progress']);
    // Move was accepted (pending at Mar 6, 3 days), progress was vetoed (stays at 0.5).
    expect(bar(el, 'review')!.style.getPropertyValue('--_lr-gantt-at')).to.equal('5');
    expect(bar(el, 'review')!.style.getPropertyValue('--_lr-gantt-length')).to.equal('3');
    expect(bar(el, 'review')!.style.getPropertyValue('--_lr-gantt-progress')).to.equal('0.5');
    expect(root(el).querySelector('[data-row="2"] [data-col="1"]')!.textContent!.trim()).to.equal('3 days');
  });

  it('repairs focus when a focused bar, splitter, or entire grid disappears', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'End');
    expect(active(el)!.dataset['bar']).to.equal('spec');
    // Remove spec while focused on its bar -> focus repairs inside grid.
    el.tasks = TASKS.filter(task => task.id !== 'spec');
    await el.updateComplete;
    expect(active(el) !== null).to.equal(true);
    expect(Boolean(root(el).querySelector('[data-grid]')!.contains(active(el)!))).to.equal(true);

    // Focus splitter and hide table -> focus repairs onto the grid tab stop.
    const splitter = root(el).querySelector<HTMLElement>('[part="splitter"]')!;
    await focusByKeyboard(splitter);
    expect(active(el)!.getAttribute('part')).to.equal('splitter');
    el.withoutTable = true;
    await el.updateComplete;
    expect(active(el) !== null).to.equal(true);
    expect(Boolean(root(el).querySelector('[data-grid]')!.contains(active(el)!))).to.equal(true);

    // Empty all tasks -> focus repairs onto the toolbar.
    el.tasks = [];
    await el.updateComplete;
    expect(active(el)!.getAttribute('part')).to.equal('today-button');
  });

  it('ignores modified or defaultPrevented Ctrl+Home/End and repeated Space pick-up', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    expect(activeRow(el)).to.equal('1');
    const grid = root(el).querySelector<HTMLElement>('[data-grid]')!;
    // Ctrl+Alt+End and Ctrl+Meta+End must be ignored.
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, altKey: true, bubbles: true, composed: true, cancelable: true }));
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, metaKey: true, bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(activeRow(el)).to.equal('1');
    // Pre-prevented Ctrl+End must be ignored.
    const prevented = new KeyboardEvent('keydown', { key: 'End', ctrlKey: true, bubbles: true, composed: true, cancelable: true });
    prevented.preventDefault();
    grid.dispatchEvent(prevented);
    await el.updateComplete;
    expect(activeRow(el)).to.equal('1');
    // Repeated Space must not pick up a bar.
    await press(el, 'End');
    grid.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', repeat: true, bubbles: true, composed: true, cancelable: true }));
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
  });

  it('skips pending write when listener synchronously assigns tasks', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    el.addEventListener('lr-task-move-request', (event) => {
      const { task, startDay, endDay } = (event as CustomEvent<GanttMoveDetail>).detail;
      el.tasks = el.tasks.map(item => item === task ? { ...item, start: startDay!, end: endDay! } : item);
    });
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'End');
    await press(el, ' ');
    await press(el, 'ArrowRight');
    await sendKeys({ press: ' ' });
    // Before updateComplete even flushes willUpdate, pending must stay empty because tasks changed synchronously.
    expect((el as unknown as { pending: ReadonlyMap<string, unknown> }).pending.size).to.equal(0);
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['pending']).to.equal(undefined);
    expect(bar(el, 'spec')!.style.getPropertyValue('--_lr-gantt-at')).to.equal('2');
  });
});

describe('<lr-gantt> keyboard below the 40rem column breakpoint', () => {
  const shown = (element: Element | null) => Boolean(element && element.getClientRects().length && getComputedStyle(element).display !== 'none');
  const narrowable = (width: string) => mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
    .tasks=${TASKS} .columns=${[{ field: 'title' }, { field: 'start' }, { field: 'progress' }]}></lr-gantt>`, width);
  const stops = (el: Gantt) => [...root(el).querySelectorAll<HTMLElement>('[data-grid] [tabindex="0"]')];
  const afterResize = async (el: Gantt) => {
    await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    await el.updateComplete;
  };

  it('skips the hidden table columns with the arrow keys, Home and End', async () => {
    const el = await narrowable('35rem');
    expect(root(el).querySelectorAll('[data-row="1"] [part="cell"]').length).to.equal(0);
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    expect([activeRow(el), activeCol(el)]).to.deep.equal(['1', '0']);
    for (const key of ['ArrowRight', 'ArrowLeft', 'End', 'Home', 'ArrowRight']) {
      await press(el, key);
      expect(shown(active(el)), key).to.equal(true);
      expect(activeRow(el)).to.equal('1');
    }
    expect(stops(el)).to.have.length(1);
    expect(stops(el).every(shown)).to.equal(true);
  });

  it('moves the tab stop and focus out of a column the allocation hides', async () => {
    const el = await narrowable('60rem');
    const wrapper = el.parentElement!;
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'ArrowRight');
    await press(el, 'ArrowRight');
    expect([activeRow(el), activeCol(el)]).to.deep.equal(['1', '2']);
    wrapper.style.inlineSize = '35rem';
    await waitUntil(() => shown(active(el)) && activeRow(el) === '1', 'focus leaves the hidden column', { timeout: 3000 });
    expect(stops(el)).to.have.length(1);
    expect(stops(el).every(shown)).to.equal(true);
    wrapper.style.inlineSize = '60rem';
    await afterResize(el);
    expect(stops(el)).to.have.length(1);
    expect(stops(el).every(shown)).to.equal(true);
  });

  it('keeps the tab stop visible when an unfocused grid narrows', async () => {
    const el = await narrowable('60rem');
    await focusByKeyboard(firstStop(el));
    await press(el, 'ArrowDown');
    await press(el, 'ArrowRight');
    expect(activeCol(el)).to.equal('1');
    active(el)!.blur();
    el.parentElement!.style.inlineSize = '35rem';
    await afterResize(el);
    await afterResize(el);
    expect(stops(el)).to.have.length(1);
    expect(stops(el).every(shown)).to.equal(true);
    expect(root(el).activeElement === null).to.equal(true);
  });

  for (const [name, stop] of [
    ['disconnects', (el: Gantt) => el.remove()],
    ['turns editing off on', (el: Gantt) => { el.editable = false; }],
  ] as const) {
    it(`requests no progress change when a listener ${name} the chart during a combined drop`, async () => {
      for (const [key, type] of [['ArrowRight', 'lr-task-move-request'], ['Shift+ArrowRight', 'lr-task-resize-request']] as const) {
        const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
        const emitted: string[] = [];
        for (const event of ['lr-task-move-request', 'lr-task-resize-request', 'lr-task-progress-request']) el.addEventListener(event, () => emitted.push(event));
        el.addEventListener(type, () => stop(el));
        await focusByKeyboard(firstStop(el));
        await press(el, 'ArrowDown');
        await press(el, 'ArrowDown');
        await press(el, 'End');
        await press(el, ' ');
        await press(el, key);
        await press(el, 'Shift+ArrowUp');
        await press(el, 'Enter');
        expect(emitted, type).to.deep.equal([type]);
      }
    });
  }
});
