import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { RESOURCES, TASKS, bar, mountGantt, root } from '../../../../test/gantt-fixtures.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraGantt } from './gantt.class.js';

const body = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[part="body"]')!;
const active = (el: LyraGantt) => root(el).activeElement as HTMLElement | null;
const stop = (el: LyraGantt) => root(el).querySelector<HTMLElement>('[data-grid] [tabindex="0"]')!;
const chart = html`<lr-gantt time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS} .resources=${RESOURCES}
  .dependencies=${[{ from: 'spec', to: 'review' }]}></lr-gantt>`;

/** Replaces a window global for one test body and restores it afterwards. */
async function withGlobal(name: 'ResizeObserver' | 'matchMedia', value: unknown, run: () => Promise<void>): Promise<void> {
  const original = Object.getOwnPropertyDescriptor(window, name);
  Object.defineProperty(window, name, { configurable: true, writable: true, value });
  try {
    await run();
  } finally {
    if (original) Object.defineProperty(window, name, original);
    else Reflect.deleteProperty(window, name);
  }
}

describe('<lr-gantt> environment edges', () => {
  it('fills a taller body after a move to a place of the same width', async () => {
    const tasks = Array.from({ length: 100 }, (_, index) => ({ id: `t${index}`, label: `Task ${index}`, start: '2026-03-02', end: '2026-03-04' }));
    const pair = await fixture<HTMLElement>(html`<div>
      <div style="inline-size:60rem;--lr-gantt-body-max-block-size:180px"><lr-gantt time-zone="UTC" .tasks=${tasks}></lr-gantt></div>
      <div style="inline-size:60rem;--lr-gantt-body-max-block-size:576px"></div>
    </div>`);
    const el = pair.querySelector<LyraGantt>('lr-gantt')!;
    await waitUntil(() => body(el).clientHeight > 0 && root(el).querySelectorAll('[data-row]').length < 16);
    pair.lastElementChild!.append(el);
    await waitUntil(() => root(el).querySelectorAll('[data-row]').length >= 16, 'the taller body stayed partly blank');
  });

  it('measures its own box without ResizeObserver, also when mounted hidden', async () => {
    await withGlobal('ResizeObserver', undefined, async () => {
      const el = await mountGantt(chart, '15rem');
      await waitUntil(() => stop(el).getAttribute('part') !== 'row-header', 'a 15rem allocation hides the table');
      expect(root(el).querySelector('[part="row-header"][tabindex]') === null).to.equal(true);
      const hidden = await mountGantt(html`<lr-gantt style="display: none" time-zone="UTC" .tasks=${TASKS}></lr-gantt>`);
      expect(root(hidden).querySelectorAll('[data-row]').length).to.be.greaterThan(0);
    });
  });

  it('reads the content rectangle of a resize entry without a box size', async () => {
    class EntryWithoutBoxSize {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element): void {
        queueMicrotask(() => this.callback([{ target, contentRect: { width: 250 } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver));
      }
      unobserve(): void {}
      disconnect(): void {}
    }
    await withGlobal('ResizeObserver', EntryWithoutBoxSize, async () => {
      const el = await mountGantt(chart, '60rem');
      await waitUntil(() => root(el).querySelector('[part="row-header"][tabindex]') === null, 'a reported 250px box hides the table');
    });
  });

  it('scrolls without animation when the window cannot answer a media query', async () => {
    const el = await mountGantt(chart, '30rem');
    await withGlobal('matchMedia', undefined, async () => {
      el.scrollToDate('2026-03-12');
      expect(body(el).scrollLeft).to.be.greaterThan(0);
    });
  });

  it('ignores a date whose wall time lies past the last representable day', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="Pacific/Kiritimati" .tasks=${TASKS}></lr-gantt>`, '30rem');
    body(el).scrollLeft = 0;
    el.scrollToDate(8_640_000_000_000_000);
    expect(body(el).scrollLeft).to.equal(0);
  });

  it('names resources in the table when the resource list is not an array', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" .tasks=${TASKS} .resources=${'ana' as unknown as []}
      .columns=${[{ field: 'title' }, { field: 'resource' }]}></lr-gantt>`);
    const cell = root(el).querySelector('[data-row="1"] [part="cell"]')!;
    expect(cell.textContent!.trim()).to.equal('ana');
  });

  it('zooms from the toolbar while there are no tasks', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC"></lr-gantt>`);
    root(el).querySelector<HTMLButtonElement>('[part="zoom-out-button"]')!.click();
    await el.updateComplete;
    expect(el.scale).to.equal('week');
    expect(root(el).querySelector('[part="empty"]') !== null).to.equal(true);
  });

  it('moves focus from the zoom-out button to the grid when it reaches the coarsest scale', async () => {
    const el = await mountGantt(html`<lr-gantt time-zone="UTC" scale="quarter" .tasks=${TASKS}></lr-gantt>`);
    const zoomOut = root(el).querySelector<HTMLButtonElement>('[part="zoom-out-button"]')!;
    await focusByKeyboard(zoomOut);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect([el.scale, zoomOut.disabled]).to.deep.equal(['year', true]);
    await waitUntil(() => active(el)?.dataset['col'] !== undefined, 'focus lands on the grid tab stop');
  });

  it('leaves focus where the user moved it before an arrow key settled', async () => {
    const el = await mountGantt(chart);
    await focusByKeyboard(stop(el));
    const today = root(el).querySelector<HTMLElement>('[part="today-button"]')!;
    stop(el).dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    today.focus();
    await el.updateComplete;
    await el.updateComplete;
    expect(active(el)?.getAttribute('part')).to.equal('today-button');
    expect(stop(el).closest<HTMLElement>('[data-row]')!.dataset['row']).to.equal('1');
  });

  it('keeps the tab stop when focus reaches grid content that is not a cell', async () => {
    const el = await mountGantt(chart);
    const before = stop(el);
    const focusIn = (target: Element) => target.dispatchEvent(new FocusEvent('focusin', { bubbles: true, composed: true }));
    focusIn(root(el).querySelector('[data-row="2"]')!);
    focusIn(root(el).querySelector('[part~="dependency"] line')!);
    await el.updateComplete;
    expect(stop(el) === before).to.equal(true);
  });

  it('starts no drag from a dependency connector', async () => {
    const el = await mountGantt(html`<lr-gantt editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-15" .tasks=${TASKS}
      .dependencies=${[{ from: 'spec', to: 'review' }]}></lr-gantt>`);
    const line = root(el).querySelector('[part~="dependency"] line')!;
    const rect = line.getBoundingClientRect();
    const at = (type: string, dx: number) => line.dispatchEvent(new PointerEvent(type, { bubbles: true, composed: true, pointerId: 5, button: 0, clientX: rect.left + dx, clientY: rect.top, pointerType: 'mouse' }));
    at('pointerdown', 0);
    at('pointermove', 80);
    await el.updateComplete;
    expect(root(el).querySelector('[data-preview]') === null).to.equal(true);
    expect(bar(el, 'spec')!.dataset['pending']).to.equal(undefined);
  });

  it('keeps virtualization, scrollToDate, range emission, and pointer drags accurate under CSS transform scale', async () => {
    const manyTasks = Array.from({ length: 80 }, (_, index) => ({
      id: `scaled-${index}`,
      title: `Task ${index}`,
      start: '2026-03-02',
      end: '2026-03-05',
    }));
    const host = await fixture<HTMLDivElement>(html`
      <div>
        <div style="inline-size: 60rem">
          <lr-gantt id="plain" editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-31" .tasks=${manyTasks}></lr-gantt>
        </div>
        <div style="inline-size: 60rem; transform: scale(0.5); transform-origin: 0 0">
          <lr-gantt id="scaled" editable time-zone="UTC" range-start="2026-03-01" range-end="2026-03-31" .tasks=${manyTasks}></lr-gantt>
        </div>
      </div>
    `);
    const plain = host.querySelector<LyraGantt>('#plain')!;
    const scaled = host.querySelector<LyraGantt>('#scaled')!;
    const settle = () => new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
    await plain.updateComplete;
    await scaled.updateComplete;
    await settle();
    await plain.updateComplete;
    await scaled.updateComplete;

    // 1. scrollToDate matches unscaled layout scrollLeft (not 2x skewed by scaled unit probe).
    plain.scrollToDate('2026-03-16');
    scaled.scrollToDate('2026-03-16');
    expect(body(scaled).scrollLeft).to.be.closeTo(body(plain).scrollLeft, 4);

    // 2. Virtualized rows stay mounted at scrolled offset instead of blanking out under scale(0.5).
    const scaledBody = body(scaled);
    scaledBody.scrollTop = 1000;
    scaledBody.dispatchEvent(new Event('scroll'));
    await settle();
    await scaled.updateComplete;
    const mountedIndices = [...root(scaled).querySelectorAll<HTMLElement>('[data-row]')].map((r) => Number(r.dataset['row']));
    expect(mountedIndices.some((i) => i >= 20 && i <= 35)).to.equal(true);

    // 3. Emitted range span matches unscaled span width (not 2x widened).
    const plainRange = oneEvent(plain, 'lr-range-change');
    const scaledRange = oneEvent(scaled, 'lr-range-change');
    body(plain).dispatchEvent(new Event('scroll'));
    scaledBody.dispatchEvent(new Event('scroll'));
    const [pr, sr] = await Promise.all([plainRange, scaledRange]);
    const plainSpanMs = pr.detail.end.getTime() - pr.detail.start.getTime();
    const scaledSpanMs = sr.detail.end.getTime() - sr.detail.start.getTime();
    expect(scaledSpanMs).to.be.closeTo(plainSpanMs, 86_400_000);

    // 4. Dragging a bar by 1 visually scaled unit moves by 1 full layout day (not half).
    scaledBody.scrollTop = 0;
    scaledBody.scrollLeft = 0;
    scaledBody.dispatchEvent(new Event('scroll'));
    await settle();
    await scaled.updateComplete;
    const firstBar = bar(scaled, 'scaled-0')!;
    const barRect = firstBar.getBoundingClientRect();
    const grid = root(scaled).querySelector<HTMLElement>('[data-grid]')!;
    grid.setPointerCapture = () => {};
    grid.hasPointerCapture = () => true;
    grid.releasePointerCapture = () => {};
    const moved = oneEvent(scaled, 'lr-task-move-request');
    const unitVisualPx = barRect.width / 3;
    firstBar.dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, composed: true, pointerId: 7, button: 0, pointerType: 'mouse',
      clientX: barRect.left + barRect.width / 2, clientY: barRect.top + barRect.height / 2,
    }));
    grid.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, composed: true, pointerId: 7, button: 0, pointerType: 'mouse',
      clientX: barRect.left + barRect.width / 2 + unitVisualPx * 2, clientY: barRect.top + barRect.height / 2,
    }));
    grid.dispatchEvent(new PointerEvent('pointerup', {
      bubbles: true, composed: true, pointerId: 7, button: 0, pointerType: 'mouse',
      clientX: barRect.left + barRect.width / 2 + unitVisualPx * 2, clientY: barRect.top + barRect.height / 2,
    }));
    const moveEv = await moved;
    const deltaDays = Math.round((moveEv.detail.start.getTime() - moveEv.detail.previousStart.getTime()) / 86_400_000);
    expect(deltaDays).to.equal(2);
  });

  it('seeds now on render #1 so browser mounts settle in at most two renders and re-measures on block resize', async () => {
    const now = Date.now();
    const wrap = document.createElement('div');
    wrap.style.inlineSize = '60rem';
    wrap.style.blockSize = '240px';
    document.body.append(wrap);
    const el = document.createElement('lr-gantt') as LyraGantt;
    el.timeZone = 'UTC';
    el.tasks = Array.from({ length: 24 }, (_, index) => ({
      id: `current-${index}`,
      title: `Current ${index}`,
      start: now - 5 * 86_400_000,
      end: now + 5 * 86_400_000,
    }));
    el.style.setProperty('--lr-gantt-body-max-block-size', '180px');
    let renders = 0;
    const origRender = el.render.bind(el);
    el.render = () => {
      renders += 1;
      return origRender();
    };
    try {
      wrap.append(el);
      await el.updateComplete;
      // Today marker is already present on render #1 (no separate microtask now render).
      expect(root(el).querySelector('[part="today-marker"]') !== null).to.equal(true);
      expect(renders).to.equal(1);

      await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
      await el.updateComplete;
      expect(renders).to.be.at.most(2);

      // Vertical resize triggers re-measurement and updates mounted row count cleanly.
      const beforeBlock = body(el).clientHeight;
      el.style.setProperty('--lr-gantt-body-max-block-size', '360px');
      await waitUntil(() => body(el).clientHeight > beforeBlock + 80, 'vertical resize did not update body');
    } finally {
      el.render = origRender;
      wrap.remove();
    }
  });
});
