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
    const moved = oneEvent(el, 'lr-task-move-request');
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
    const resized = oneEvent(el, 'lr-task-resize-request');
    pointer(handle, 'pointerdown', point.x, point.y);
    pointer(handle, 'pointermove', point.x + Math.round(unitPx(el) * 10), point.y);
    pointer(handle, 'pointerup', point.x + Math.round(unitPx(el) * 10), point.y);
    const detail = (await resized).detail as GanttResizeDetail;
    expect(detail.edge).to.equal('start');
    expect([detail.startDay, detail.endDay]).to.deep.equal(['2026-03-04', '2026-03-05']);
    const end = bar(el, 'review')!.querySelector('[part="resize-handle-end"]')!;
    const at = center(end);
    const grown = oneEvent(el, 'lr-task-resize-request');
    pointer(end, 'pointerdown', at.x, at.y);
    pointer(end, 'pointermove', at.x + Math.round(unitPx(el)), at.y);
    pointer(end, 'pointerup', at.x + Math.round(unitPx(el)), at.y);
    expect(((await grown).detail as GanttResizeDetail).endDay).to.equal('2026-03-08');
  });

  it('drags progress and a prevented request restores the original placement', async () => {
    const el = await mountGantt(editable());
    el.addEventListener('lr-task-progress-request', event => event.preventDefault());
    const handle = bar(el, 'review')!.querySelector('[part="progress-handle"]')!;
    const point = center(handle);
    const request = oneEvent(el, 'lr-task-progress-request');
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
    const moved = oneEvent(el, 'lr-task-move-request');
    pointer(spec, 'pointerdown', point.x, point.y);
    pointer(spec, 'pointermove', point.x, target.y);
    pointer(spec, 'pointerup', point.x, target.y);
    const detail = (await moved).detail as GanttMoveDetail;
    expect([detail.resourceId, detail.previousResourceId]).to.deep.equal(['ben', 'ana']);
  });

  for (const view of ['tasks', 'resources']) {
    it(`drops a bar of the ${view} view where the pointer is released, not where it last moved`, async () => {
      const el = await mountGantt(editable(view));
      const spec = bar(el, 'spec')!;
      const point = center(spec);
      const row = view === 'resources' ? center(root(el).querySelector('[data-row="1"] [part="chart"]')!).y : point.y;
      const moved = oneEvent(el, 'lr-task-move-request');
      pointer(spec, 'pointerdown', point.x, point.y);
      pointer(spec, 'pointermove', point.x + Math.round(unitPx(el)), point.y);
      pointer(spec, 'pointerup', point.x + Math.round(unitPx(el) * 3), row);
      const detail = (await moved).detail as GanttMoveDetail;
      expect(detail.startDay).to.equal('2026-03-05');
      if (view === 'resources') expect(detail.resourceId).to.equal('ben');
    });
  }

  it('abandons a drag on pointercancel, lost capture, Escape and disconnect without an event', async () => {
    const el = await mountGantt(editable());
    let requests = 0;
    for (const name of ['lr-task-move-request', 'lr-task-resize-request', 'lr-task-progress-request']) el.addEventListener(name, () => { requests += 1; });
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

  it('selects a bar with a real mouse click while editable', async () => {
    const el = await mountGantt(editable());
    const selected: string[] = [];
    el.addEventListener('lr-task-select', event => selected.push(event.detail.task.id!));
    for (const id of ['spec', 'review']) {
      const at = center(bar(el, id)!);
      await sendMouse({ type: 'click', position: [at.x, at.y] });
      await el.updateComplete;
    }
    expect(selected).to.deep.equal(['spec', 'review']);
  });

  it('ends a press that leaves the chart before it became a drag, so the next click still selects', async () => {
    const el = await mountGantt(editable());
    const selected: string[] = [];
    el.addEventListener('lr-task-select', event => selected.push(event.detail.task.id!));
    const at = center(bar(el, 'spec')!);
    const outside = center(root(el).querySelector('[part~="today-button"]')!);
    await sendMouse({ type: 'move', position: [at.x, at.y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [outside.x, outside.y] });
    await sendMouse({ type: 'up' });
    await sendMouse({ type: 'move', position: [at.x + 60, at.y] });
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.equal(undefined);
    await sendMouse({ type: 'click', position: [at.x, at.y] });
    await waitUntil(() => selected.length === 1, 'the click selects');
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

    // Real mouse drag from the center of a 1-day 50% bar triggers lr-task-move-request.
    const half = bar(el, 'half')!;
    const mid = center(half);
    await sendMouse({ type: 'move', position: [mid.x, mid.y] });
    await sendMouse({ type: 'down' });
    await sendMouse({ type: 'move', position: [mid.x + Math.round(unitPx(el)), mid.y] });
    const moved = oneEvent(el, 'lr-task-move-request');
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
      expect(capturedOnGrid, 'a press is not a drag yet').to.equal(false);
      pointer(grid, 'pointermove', pt.x + Math.round(unitPx(el)), pt.y);
      expect(capturedOnGrid).to.equal(true);
      await el.updateComplete;
      const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
      body.scrollTop = 2500;
      body.dispatchEvent(new Event('scroll'));
      await waitUntil(() => root(el).querySelector('[data-row="70"]') !== null);
      // Both cursor row 0 and dragged row 1 remain pinned while scrolled to row 70+.
      expect(root(el).querySelector('[data-row="1"]') !== null).to.equal(true);
      const moved = oneEvent(el, 'lr-task-move-request');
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
    const first = oneEvent(el, 'lr-task-move-request');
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
    const second = oneEvent(el, 'lr-task-move-request');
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

  it('drags after adoption into an iframe and re-derives bar foregrounds in the new document', async () => {
    const frame = document.createElement('iframe');
    frame.style.inlineSize = '64rem';
    frame.style.blockSize = '40rem';
    document.body.append(frame);
    const rootStyle = document.documentElement.style;
    const previousOnBrand = rootStyle.getPropertyValue('--lr-color-on-brand');
    // A light on-brand token cannot reach 4.5:1 on a white fill here; the frame's dark one can.
    rootStyle.setProperty('--lr-color-on-brand', '#ffffff');
    try {
      const colored = TASKS.map(task => task.id === 'review' ? { ...task, color: '#ffffff' } : task);
      const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
        .tasks=${colored} .resources=${RESOURCES}></lr-gantt>`);
      const ink = () => bar(el, 'review')!.style.getPropertyValue('--_lr-gantt-ink');
      expect(ink()).to.not.equal('var(--lr-color-on-brand)');

      const frameDocument = frame.contentDocument!;
      frameDocument.documentElement.style.setProperty('--lr-color-on-brand', '#000000');
      frameDocument.body.style.margin = '0';
      frameDocument.body.append(el);
      await el.updateComplete;
      await new Promise(resolve => frame.contentWindow!.requestAnimationFrame(resolve));
      await el.updateComplete;
      expect(ink()).to.equal('var(--lr-color-on-brand)');

      const handle = bar(el, 'review')!.querySelector('[part="resize-handle-end"]')!;
      const at = center(handle);
      const step = Math.round(parseFloat(frame.contentWindow!.getComputedStyle(el).fontSize) * 2.5);
      const fire = (type: string, x: number) => handle.dispatchEvent(new frame.contentWindow!.PointerEvent(type, {
        bubbles: true, composed: true, cancelable: true, pointerId: 7, button: 0, clientX: x, clientY: at.y, isPrimary: true, pointerType: 'mouse',
      }));
      const grown = oneEvent(el, 'lr-task-resize-request');
      fire('pointerdown', at.x);
      fire('pointermove', at.x + step);
      fire('pointerup', at.x + step);
      expect(((await grown).detail as GanttResizeDetail).endDay).to.equal('2026-03-08');
      el.remove();
    } finally {
      if (previousOnBrand) rootStyle.setProperty('--lr-color-on-brand', previousOnBrand);
      else rootStyle.removeProperty('--lr-color-on-brand');
      frame.remove();
    }
  });

  for (const dir of ['ltr', 'rtl'] as const) {
    it(`leaves every drag handle a 24px target at 0%, 50% and 100% (${dir})`, async () => {
      const el = await mountGantt(html`<lr-gantt dir=${dir} editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-10" .tasks=${[
        { id: 'zero', title: 'Zero', start: '2026-03-03', end: '2026-03-04', progress: 0 },
        { id: 'half', title: 'Half', start: '2026-03-03', end: '2026-03-04', progress: 0.5 },
        { id: 'full', title: 'Full', start: '2026-03-03', end: '2026-03-04', progress: 1 },
        { id: 'wide', title: 'Wide', start: '2026-03-04', end: '2026-03-07', progress: 1 },
        { id: 'last', title: 'Last', start: '2026-03-03', end: '2026-03-06', progress: 0 },
      ]}></lr-gantt>`);
      const step = 2;
      for (const id of ['zero', 'half', 'full', 'wide', 'last']) {
        const target = bar(el, id)!;
        const box = target.getBoundingClientRect();
        const hits = new Map<string, { count: number; left: number; right: number; top: number; bottom: number }>();
        for (let x = box.left - 31; x < box.right + 32; x += step) {
          for (let y = box.top - 15; y < box.bottom + 32; y += step) {
            const hit = root(el).elementFromPoint(x, y) as HTMLElement | null;
            const name = hit?.dataset['handle'];
            if (!hit || !name || hit.parentElement?.dataset['bar'] !== id) continue;
            const seen = hits.get(name) ?? { count: 0, left: x, right: x, top: y, bottom: y };
            hits.set(name, {
              count: seen.count + 1, left: Math.min(seen.left, x), right: Math.max(seen.right, x), top: Math.min(seen.top, y), bottom: Math.max(seen.bottom, y),
            });
          }
        }
        for (const name of ['start', 'end', 'progress']) {
          const area = hits.get(name);
          const label = `${name} handle of ${id}`;
          expect(area !== undefined, label).to.equal(true);
          // Sampled every 2px, so a full 24px span holds at least eleven samples.
          expect(area!.right - area!.left, `${label} inline`).to.be.at.least(24 - 2 * step);
          expect(area!.bottom - area!.top, `${label} block`).to.be.at.least(24 - 2 * step);
          expect(area!.count, `${label} unobstructed samples`).to.be.at.least(11 * 11);
        }
        const mid = center(target);
        expect((root(el).elementFromPoint(mid.x, mid.y) as HTMLElement | null)?.dataset['bar'], `center of ${id}`).to.equal(id);
      }
      // The last row's handles do not make a fitting chart scroll.
      const body = root(el).querySelector<HTMLElement>('[part="body"]')!;
      expect(body.scrollHeight).to.be.at.most(body.clientHeight);
    });

    it(`drags progress from 0% and from 100% with a real pointer (${dir})`, async () => {
      const el = await mountGantt(html`<lr-gantt dir=${dir} editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-10" .tasks=${[
        { id: 'zero', title: 'Zero', start: '2026-03-03', end: '2026-03-06', progress: 0 },
        { id: 'full', title: 'Full', start: '2026-03-03', end: '2026-03-06', progress: 1 },
      ]}></lr-gantt>`);
      const requests: string[] = [];
      for (const name of ['lr-task-move-request', 'lr-task-resize-request', 'lr-task-progress-request']) el.addEventListener(name, () => requests.push(name));
      for (const [id, from, sign] of [['zero', 0, 1], ['full', 1, -1]] as const) {
        const at = center(bar(el, id)!.querySelector('[part="progress-handle"]')!);
        const dx = Math.round(unitPx(el)) * sign * (dir === 'rtl' ? -1 : 1);
        await sendMouse({ type: 'move', position: [at.x, at.y] });
        await sendMouse({ type: 'down' });
        await sendMouse({ type: 'move', position: [at.x + dx, at.y] });
        await waitUntil(() => bar(el, id)!.dataset['preview'] === 'true');
        await sendMouse({ type: 'up' });
        await el.updateComplete;
        const progress = Number(bar(el, id)!.style.getPropertyValue('--_lr-gantt-progress'));
        expect(progress, id).to.be.closeTo(from + sign / 3, 0.03);
      }
      expect(requests).to.deep.equal(['lr-task-progress-request', 'lr-task-progress-request']);
    });
  }

  it('re-derives bar foregrounds after a move into another theme, also when it rendered while detached', async () => {
    const scope = document.createElement('div');
    const colored = [{ id: 'review', title: 'Review', start: '2026-03-05', end: '2026-03-07', color: '#ffffff' }];
    const el = await mountGantt(html`<div style="--lr-theme-color-on-brand: #ffffff; --lr-color-on-brand: #ffffff"><lr-gantt time-zone="UTC"
      range-start="2026-03-01" range-end="2026-03-15" .tasks=${colored}></lr-gantt></div>`);
    const home = el.parentElement!;
    scope.style.setProperty('--lr-theme-color-on-brand', '#000000');
    scope.style.setProperty('--lr-color-on-brand', '#000000');
    home.parentElement!.append(scope);
    const ink = () => bar(el, 'review')!.style.getPropertyValue('--_lr-gantt-ink');
    expect(ink()).to.not.equal('var(--lr-color-on-brand)');
    scope.append(el);
    await el.updateComplete;
    expect(ink(), 'moved in one step').to.equal('var(--lr-color-on-brand)');

    el.remove();
    await el.updateComplete;
    home.append(el);
    await el.updateComplete;
    expect(ink(), 'detached, rendered, then attached').to.not.equal('var(--lr-color-on-brand)');

    // Colors first rendered while detached have nothing to resolve against until the move.
    el.remove();
    el.tasks = [{ ...colored[0]!, color: '#fefefe' }];
    await el.updateComplete;
    scope.append(el);
    await el.updateComplete;
    expect(ink(), 'new color while detached').to.equal('var(--lr-color-on-brand)');
  });

  it('re-derives bar foregrounds when a detached chart is adopted into another document', async () => {
    const frame = document.createElement('iframe');
    frame.style.inlineSize = '64rem';
    document.body.append(frame);
    try {
      const el = await mountGantt(html`<div style="--lr-theme-color-on-brand: #ffffff; --lr-color-on-brand: #ffffff"><lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15"
        .tasks=${[{ id: 'review', title: 'Review', start: '2026-03-05', end: '2026-03-07', color: '#ffffff' }]}></lr-gantt></div>`);
      const ink = () => bar(el, 'review')!.style.getPropertyValue('--_lr-gantt-ink');
      expect(ink()).to.not.equal('var(--lr-color-on-brand)');
      el.remove();
      await el.updateComplete;
      const target = frame.contentDocument!;
      target.documentElement.style.setProperty('--lr-theme-color-on-brand', '#000000');
      target.documentElement.style.setProperty('--lr-color-on-brand', '#000000');
      target.body.append(el);
      await el.updateComplete;
      expect(ink()).to.equal('var(--lr-color-on-brand)');
      el.remove();
    } finally {
      frame.remove();
    }
  });
});

for (const [name, change] of [
  ['editing ends', (el: LyraGantt) => { el.editable = false; }],
  ['the view changes', (el: LyraGantt) => { el.view = 'resources'; }],
] as const) {
  it(`drops a press that has not moved yet when ${name}`, async () => {
    const el = await mountGantt(editable());
    let requests = 0;
    el.addEventListener('lr-task-move-request', () => { requests++; });
    const point = center(bar(el, 'spec')!);
    pointer(bar(el, 'spec')!, 'pointerdown', point.x, point.y);
    change(el);
    await el.updateComplete;
    const x = point.x + Math.round(unitPx(el) * 2);
    pointer(bar(el, 'spec')!, 'pointermove', x, point.y);
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview']).to.not.equal('true');
    pointer(bar(el, 'spec')!, 'pointerup', x, point.y);
    expect(requests).to.equal(0);
  });
}

it('requests no change when a listener ends editing during the drop itself', async () => {
  for (const drop of ['pointerup', 'keydown'] as const) {
    const el = await mountGantt(editable());
    let requests = 0;
    el.addEventListener('lr-task-move-request', () => { requests++; });
    const target = bar(el, 'spec')!;
    const point = center(target);
    const key = (name: string) => target.dispatchEvent(new KeyboardEvent('keydown', { key: name, bubbles: true, composed: true, cancelable: true }));
    if (drop === 'pointerup') {
      pointer(target, 'pointerdown', point.x, point.y);
      pointer(target, 'pointermove', point.x + Math.round(unitPx(el) * 2), point.y);
    } else {
      target.focus();
      key(' ');
      key('ArrowRight');
    }
    await el.updateComplete;
    expect(bar(el, 'spec')!.dataset['preview'], drop).to.equal('true');
    el.addEventListener(drop, () => { el.editable = false; }, { capture: true, once: true });
    if (drop === 'pointerup') pointer(target, 'pointerup', point.x + Math.round(unitPx(el) * 2), point.y);
    else key('Enter');
    await el.updateComplete;
    expect(requests, drop).to.equal(0);
    expect(bar(el, 'spec')!.dataset['preview'], drop).to.not.equal('true');
  }
});
