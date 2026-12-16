import { expect, html, waitUntil } from '@open-wc/testing';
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
});
