import { expect, html, oneEvent, waitUntil } from '@open-wc/testing';
import { RESOURCES, TASKS, bar, mountGantt, root } from '../../../../test/gantt-fixtures.js';
import { resetMouse, sendMouse } from '../../../../test/wtr-mouse.js';
import type { GanttMoveDetail, GanttResizeDetail, LyraGantt } from './gantt.class.js';

const editable = (view = 'tasks') => html`<lr-gantt editable view=${view} time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
  .tasks=${TASKS} .resources=${RESOURCES}></lr-gantt>`;
const center = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return { x: Math.round(rect.left + rect.width / 2), y: Math.round(rect.top + rect.height / 2) };
};
const unitPx = (el: LyraGantt) => parseFloat(getComputedStyle(el).fontSize) * 2.5;

function pointer(target: Element, type: string, x: number, y: number) {
  target.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0, clientX: x, clientY: y, isPrimary: true, pointerType: 'mouse' }));
}

describe('<lr-gantt> pointer', () => {
  afterEach(() => resetMouse());

  it('moves a bar by whole days and keeps it pending until new data arrives', async () => {
    const el = await mountGantt(editable());
    const spec = bar(el, 'spec')!;
    const start = center(spec);
    await sendMouse({ type: 'move', position: [start.x, start.y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [start.x + Math.round(unitPx(el) * 2), start.y] });
    await waitUntil(() => bar(el, 'spec')!.dataset['preview'] === 'true');
    const moved = oneEvent(el, 'lr-task-move');
    await sendMouse({ type: 'up' });
    const detail = (await moved).detail as GanttMoveDetail;
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-04', '2026-03-07']);
    expect(detail.previousStart.toISOString()).to.equal('2026-03-02T00:00:00.000Z');
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['pending']).to.equal('true');
    el.tasks = [...TASKS];
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['pending']).to.equal(undefined);
  });

  it('resizes either edge and keeps at least one snap unit', async () => {
    const el = await mountGantt(editable());
    const handle = bar(el, 'spec')!.querySelector('[part="resize-handle-start"]')!;
    const point = center(handle);
    const resized = oneEvent(el, 'lr-task-resize');
    pointer(handle, 'pointerdown', point.x, point.y);
    pointer(handle, 'pointermove', point.x + Math.round(unitPx(el) * 10), point.y);
    pointer(handle, 'pointerup', point.x + Math.round(unitPx(el) * 10), point.y);
    const detail = (await resized).detail as GanttResizeDetail;
    expect(detail.edge).to.equal('start');
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-04', '2026-03-05']);
    const end = bar(el, 'review')!.querySelector('[part="resize-handle-end"]')!;
    const at = center(end);
    const grown = oneEvent(el, 'lr-task-resize');
    pointer(end, 'pointerdown', at.x, at.y);
    pointer(end, 'pointermove', at.x + Math.round(unitPx(el)), at.y);
    pointer(end, 'pointerup', at.x + Math.round(unitPx(el)), at.y);
    expect(((await grown).detail as GanttResizeDetail).endDay).to.equal('2026-03-08');
  });

  it('drags progress and a prevented request restores the original placement', async () => {
    const el = await mountGantt(editable());
    el.addEventListener('lr-task-progress', event => event.preventDefault());
    const handle = bar(el, 'review')!.querySelector('[part="progress-handle"]')!;
    const point = center(handle);
    const request = oneEvent(el, 'lr-task-progress');
    pointer(handle, 'pointerdown', point.x, point.y);
    pointer(handle, 'pointermove', point.x + 20, point.y);
    pointer(handle, 'pointerup', point.x + 20, point.y);
    const { detail } = await request;
    expect(detail.progress).to.be.greaterThan(0.5);
    await el.updateComplete;
    expect(bar(el, 'review')!.dataset['pending']).to.equal(undefined);
  });

  it('reassigns by dragging to another resource row', async () => {
    const el = await mountGantt(editable('resources'));
    const spec = bar(el, 'spec')!;
    const point = center(spec);
    const target = center(root(el).querySelector('[data-row="1"] [part="chart"]')!);
    const moved = oneEvent(el, 'lr-task-move');
    pointer(spec, 'pointerdown', point.x, point.y);
    pointer(spec, 'pointermove', point.x, target.y);
    pointer(spec, 'pointerup', point.x, target.y);
    const detail = (await moved).detail as GanttMoveDetail;
    expect([detail.resourceId, detail.previousResourceId]).to.deep.equal(['ben', 'ana']);
  });

  it('abandons a drag on pointercancel, lost capture, Escape and disconnect without an event', async () => {
    const el = await mountGantt(editable());
    let requests = 0;
    for (const name of ['lr-task-move', 'lr-task-resize', 'lr-task-progress']) el.addEventListener(name, () => { requests += 1; });
    const drag = (end: (spec: HTMLElement, x: number, y: number) => void) => {
      const spec = bar(el, 'spec')!;
      const point = center(spec);
      pointer(spec, 'pointerdown', point.x, point.y);
      pointer(spec, 'pointermove', point.x + 60, point.y);
      end(spec, point.x + 60, point.y);
    };
    drag((spec, x, y) => pointer(spec, 'pointercancel', x, y));
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    drag(() => root(el).querySelector('[data-grid]')!.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: 7, bubbles: true })));
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    drag(spec => spec.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, composed: true })));
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    drag(() => undefined);
    const parent = el.parentElement!;
    el.remove();
    parent.append(el);
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    expect(requests).to.equal(0);
  });

  it('selects on a click without movement and ignores presses when not editable', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}></lr-gantt>`);
    const selected = oneEvent(el, 'lr-task-select');
    bar(el, 'review')!.click();
    expect((await selected).detail.task.id).to.equal('review');
    const spec = bar(el, 'spec')!;
    const point = center(spec);
    pointer(spec, 'pointerdown', point.x, point.y);
    pointer(spec, 'pointermove', point.x + 80, point.y);
    await el.updateComplete;
    expect(spec.dataset['preview']).to.equal(undefined);
  });

  it('autoscrolls while dragging near the chart edge', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-01-01" range-end="2026-12-31" .tasks=${TASKS}></lr-gantt>`, '40rem');
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    const spec = bar(el, 'spec')!;
    spec.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    const point = center(spec);
    const edge = body.getBoundingClientRect().right - 4;
    const before = body.scrollLeft;
    pointer(spec, 'pointerdown', point.x, point.y);
    pointer(spec, 'pointermove', edge, point.y);
    await waitUntil(() => body.scrollLeft > before + 20);
    pointer(spec, 'pointercancel', edge, point.y);
  });

  it('keeps a clear drag-move center on 1-day 40px bars and never lets progress-handle block resize handles at 0% or 100%', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-10" .tasks=${[
      { id: 'zero', title: 'Zero', start: '2026-03-02', end: '2026-03-03', progress: 0 },
      { id: 'half', title: 'Half', start: '2026-03-02', end: '2026-03-03', progress: 0.5 },
      { id: 'full', title: 'Full', start: '2026-03-02', end: '2026-03-03', progress: 1 },
    ]}></lr-gantt>`);
    for (const id of ['zero', 'half', 'full']) {
      const target = bar(el, id)!;
      const mid = center(target);
      const hit = root(el).elementFromPoint(mid.x, mid.y) as HTMLElement | null;
      expect(hit?.dataset['bar'], `center of ${id}`).to.equal(id);
    }
    const zeroStart = bar(el, 'zero')!.querySelector('[part="resize-handle-start"]')!;
    const startPt = center(zeroStart);
    expect((root(el).elementFromPoint(startPt.x, startPt.y) as HTMLElement | null)?.getAttribute('part')).to.equal('resize-handle-start');

    const fullEnd = bar(el, 'full')!.querySelector('[part="resize-handle-end"]')!;
    const endPt = center(fullEnd);
    expect((root(el).elementFromPoint(endPt.x, endPt.y) as HTMLElement | null)?.getAttribute('part')).to.equal('resize-handle-end');

    const halfProgress = bar(el, 'half')!.querySelector('[part="progress-handle"]')!;
    const progPt = center(halfProgress);
    expect((root(el).elementFromPoint(progPt.x, progPt.y) as HTMLElement | null)?.getAttribute('part')).to.equal('progress-handle');

    // Real mouse drag from the center of a 1-day 50% bar triggers lr-task-move.
    const half = bar(el, 'half')!;
    const mid = center(half);
    await sendMouse({ type: 'move', position: [mid.x, mid.y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [mid.x + Math.round(unitPx(el)), mid.y] });
    const moved = oneEvent(el, 'lr-task-move');
    await sendMouse({ type: 'up' });
    expect(((await moved).detail as GanttMoveDetail).startDay).to.equal('2026-03-03');
  });

  it('captures pointer on the persistent grid and pins the dragged row across vertical scroll', async () => {
    const tasks = Array.from({ length: 120 }, (_, index) => ({
      id: `t${index}`, title: `Task ${index}`, start: '2026-03-02', end: '2026-03-05',
    }));
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${tasks}></lr-gantt>`);
    const grid = root(el).querySelector<HTMLElement>('[data-grid]')!;
    let capturedOnGrid = false;
    const origCapture = grid.setPointerCapture?.bind(grid);
    grid.setPointerCapture = ((id: number) => { capturedOnGrid = true; try { origCapture?.(id); } catch { /* synthetic pointer */ } });
    try {
      // Focus row 119 or keep cursor at row 0 while dragging row 1, then scroll far away.
      const row1Bar = bar(el, 't1')!;
      const pt = center(row1Bar);
      pointer(row1Bar, 'pointerdown', pt.x, pt.y);
      expect(capturedOnGrid).to.equal(true);
      pointer(grid, 'pointermove', pt.x + Math.round(unitPx(el)), pt.y);
      await el.updateComplete;
      const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
      body.scrollTop = 2500;
      body.dispatchEvent(new Event('scroll'));
      await waitUntil(() => root(el).querySelector('[data-row="70"]') !== null);
      // Both cursor row 0 and dragged row 1 remain pinned while scrolled to row 70+.
      expect(root(el).querySelector('[data-row="1"]') !== null).to.equal(true);
      const moved = oneEvent(el, 'lr-task-move');
      pointer(grid, 'pointerup', pt.x + Math.round(unitPx(el)), pt.y);
      expect(((await moved).detail as GanttMoveDetail).task.id).to.equal('t1');
    } finally {
      if (origCapture) grid.setPointerCapture = origCapture;
    }
  });

  it('anchors a second drag from a pending placement, clears suppressClick on next turn, and emits lr-table-resize only on change', async () => {
    const el = await mountGantt(editable());
    const spec = bar(el, 'spec')!;
    const pt = center(spec);
    const step = Math.round(unitPx(el));
    // First drag: Mar 2 -> Mar 4 (kept pending because host does not update tasks).
    const first = oneEvent(el, 'lr-task-move');
    pointer(spec, 'pointerdown', pt.x, pt.y);
    pointer(spec, 'pointermove', pt.x + step * 2, pt.y);
    pointer(spec, 'pointerup', pt.x + step * 2, pt.y);
    expect(((await first).detail as GanttMoveDetail).startDay).to.equal('2026-03-04');
    await el.updateComplete;
    // Wait one tick without firing click: suppressClick must clear automatically so next click selects.
    await new Promise(resolve => setTimeout(resolve, 20));
    const selected = oneEvent(el, 'lr-task-select');
    bar(el, 'review')!.click();
    expect((await selected).detail.task.id).to.equal('review');

    // Second drag of pending spec (+1 day from Mar 4 -> Mar 5, not Mar 3).
    const pt2 = center(bar(el, 'spec')!);
    const second = oneEvent(el, 'lr-task-move');
    pointer(bar(el, 'spec')!, 'pointerdown', pt2.x, pt2.y);
    pointer(bar(el, 'spec')!, 'pointermove', pt2.x + step, pt2.y);
    pointer(bar(el, 'spec')!, 'pointerup', pt2.x + step, pt2.y);
    expect(((await second).detail as GanttMoveDetail).startDay).to.equal('2026-03-05');

    // Splitter click without movement must NOT emit lr-table-resize.
    let resizes = 0;
    el.addEventListener('lr-table-resize', () => { resizes += 1; });
    const splitter = root(el).querySelector<HTMLElement>('[part="splitter"]')!;
    const sp = center(splitter);
    pointer(splitter, 'pointerdown', sp.x, sp.y);
    pointer(splitter, 'pointerup', sp.x, sp.y);
    expect(resizes).to.equal(0);
    // Splitter drag with movement DOES emit lr-table-resize.
    pointer(splitter, 'pointerdown', sp.x, sp.y);
    pointer(splitter, 'pointermove', sp.x + 40, sp.y);
    pointer(splitter, 'pointerup', sp.x + 40, sp.y);
    expect(resizes).to.equal(1);
  });

  it('stops autoscroll frames when scroll hits the boundary', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-10" .tasks=${TASKS}></lr-gantt>`, '60rem');
    const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
    // Scroll is already at 0; dragging near the left edge cannot scroll left further.
    expect(body.scrollLeft).to.equal(0);
    const spec = bar(el, 'spec')!;
    const pt = center(spec);
    const leftEdge = body.getBoundingClientRect().left + root(el).querySelector<HTMLElement>('[part="table"]')!.getBoundingClientRect().width + 2;
    let rafCalls = 0;
    const origRaf = window.requestAnimationFrame.bind(window);
    const nextFrame = () => new Promise<void>(resolve => { origRaf(() => resolve()); });
    window.requestAnimationFrame = ((cb: FrameRequestCallback) => { rafCalls += 1; return origRaf(cb); }) as typeof window.requestAnimationFrame;
    try {
      pointer(spec, 'pointerdown', pt.x, pt.y);
      pointer(spec, 'pointermove', leftEdge, pt.y);
      await nextFrame();
      await nextFrame();
      const settledCalls = rafCalls;
      await nextFrame();
      await nextFrame();
      await nextFrame();
      // Once autoscroll detects scrollLeft did not change, it stops scheduling new frames.
      expect(rafCalls).to.equal(settledCalls);
      pointer(spec, 'pointercancel', leftEdge, pt.y);
    } finally {
      window.requestAnimationFrame = origRaf;
    }
  });
});
