import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import '../../lr-task-list.js';
import type { LyraTaskList, TaskItem } from '../../lr-task-list.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const items = (count: number): TaskItem[] => Array.from({ length: count }, (_, i) => ({ id: `t${i}`, label: `Task ${i}`, status: 'pending' }));
const item = (el: LyraTaskList, id: string): Element | null => el.shadowRoot!.querySelector(`[part="item"][data-id="${id}"]`);
const mounted = (el: LyraTaskList): number => el.shadowRoot!.querySelectorAll('[part="item"]').length;

describe('lr-task-list virtual rows', () => {
  it('mounts the rows near a scrolling ancestor viewport and restores a short list in full', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-task-list .maxNodes=${5_000} .items=${items(1_500)}></lr-task-list></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    await el.updateComplete;
    expect(mounted(el)).to.be.lessThan(1_000);
    expect(item(el, 't1499') === null).to.equal(true);
    scroller.scrollTop = scroller.scrollHeight;
    await waitUntil(() => item(el, 't1499') !== null, 'scrolling did not mount the last task');
    expect(item(el, 't0') === null).to.equal(true);
    scroller.scrollTop = 0;
    await waitUntil(() => item(el, 't0') !== null);
    el.items = items(5);
    await el.updateComplete;
    expect(mounted(el)).to.equal(5);
  });

  it('fills a tall viewport before any scroll, and follows its size', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 1400px; overflow: auto">
      <lr-task-list .maxNodes=${5_000} .items=${items(1_500)}></lr-task-list></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    const filled = (): boolean => {
      const rows = el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]');
      const beyond = rows[rows.length - 1]!.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom;
      return beyond > 0 && beyond < 300;
    };
    for (const size of [1400, 2400, 240]) {
      scroller.style.blockSize = `${size}px`;
      await twoFrames();
      await waitUntil(filled, `the rows do not fit a viewport of ${size}px`);
    }
    expect(scroller.scrollTop).to.equal(0);
  });

  it('stops listening to the scrolling ancestor when a tree source takes over', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-task-list .maxNodes=${5_000} .items=${items(1_500)}></lr-task-list></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    await el.updateComplete;
    let removed = 0;
    const remove = scroller.removeEventListener.bind(scroller);
    scroller.removeEventListener = (type: string, ...rest: unknown[]) => {
      if (type === 'scroll') removed += 1;
      remove(type, rest[0] as EventListener);
    };
    // Defined but invalid: only `undefined` keeps the items.
    el.treeSource = null as unknown as undefined;
    await el.updateComplete;
    expect(removed).to.equal(1);
  });

  it('follows its own scroll box, and the page when nothing else scrolls', async () => {
    const own = await fixture<LyraTaskList>(html`<lr-task-list .maxNodes=${5_000}
      style="display: block; block-size: 240px; overflow: auto" .items=${items(1_200)}></lr-task-list>`);
    own.scrollTop = own.scrollHeight;
    await waitUntil(() => item(own, 't1199') !== null);
    own.dispatchEvent(new Event('scroll'));
    own.remove();

    const page = await fixture<LyraTaskList>(html`<lr-task-list .maxNodes=${5_000} .items=${items(1_200)}></lr-task-list>`);
    const before = window.scrollY;
    try {
      window.scrollTo({ top: document.documentElement.scrollHeight, behavior: 'instant' });
      await waitUntil(() => item(page, 't1199') !== null);
    } finally {
      window.scrollTo({ top: before, behavior: 'instant' });
    }
  });
});

describe('lr-task-list virtual rows that can be reordered', () => {
  const active = (el: LyraTaskList): string | undefined => (el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id'];
  const stops = (el: LyraTaskList): string[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"][tabindex="0"]')].map((row) => row.dataset['id']!);
  const nested = (count: number): TaskItem[] => items(count).map((task) => ({ ...task, children: [{ id: `${task.id}c`, label: 'Child', status: 'pending' }] }));

  it('keeps the focused row and its tab stop while it is scrolled away', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-task-list reorderable .maxNodes=${5_000} .items=${nested(700)}></lr-task-list></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    await el.updateComplete;
    await focusByKeyboard(item(el, 't1c') as HTMLElement);
    const row = item(el, 't1');
    // The browser may still bring the newly focused row into view.
    await twoFrames();
    scroller.scrollTop = scroller.scrollHeight;
    try {
      await waitUntil(() => item(el, 't699') !== null);
    } catch {
      const ids = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[data-depth="0"]')].map((task) => task.dataset['id']);
      throw new Error(`last task missing at ${scroller.scrollTop} of ${scroller.scrollHeight}: ${ids.slice(0, 3).join()}..${ids.at(-1)}`);
    }
    expect([item(el, 't1') === row, active(el)]).to.deep.equal([true, 't1c']);
    expect(stops(el)).to.deep.equal(['t1c']);
    expect(mounted(el)).to.be.lessThan(200);
    scroller.scrollTop = 0;
    await waitUntil(() => item(el, 't0') !== null && item(el, 't699') === null);
    expect([active(el), stops(el).length]).to.deep.equal(['t1c', 1]);
  });

  it('moves over every task with Home, End and the arrow keys', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-task-list reorderable .maxNodes=${5_000} .items=${items(1_500)}></lr-task-list></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    await el.updateComplete;
    await focusByKeyboard(item(el, 't0') as HTMLElement);
    await sendKeys({ press: 'End' });
    await waitUntil(() => active(el) === 't1499', 'End reaches the last task');
    await sendKeys({ press: 'ArrowUp' });
    await waitUntil(() => active(el) === 't1498');
    await sendKeys({ press: 'Home' });
    await waitUntil(() => active(el) === 't0', 'Home reaches the first task');
    for (let step = 1; step <= 40; step += 1) {
      await sendKeys({ press: 'ArrowDown' });
      await waitUntil(() => active(el) === `t${step}`, `ArrowDown reaches task ${step}`);
    }
    expect(stops(el)).to.deep.equal(['t40']);
  });

  it('keeps the focused row in view while the heights around it are measured', async () => {
    const uneven = items(1_500).map((task, i) => ({ ...task, label: `${task.label}${' and more words'.repeat(i < 700 ? 0 : (i % 5) * 4)}` }));
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; inline-size: 240px; overflow: auto">
      <lr-task-list reorderable .maxNodes=${5_000} .items=${uneven}></lr-task-list></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    await el.updateComplete;
    await focusByKeyboard(item(el, 't0') as HTMLElement);
    for (const [key, id] of [['End', 't1499'], ['Home', 't0'], ['End', 't1499']] as const) {
      await sendKeys({ press: key });
      await waitUntil(() => active(el) === id, `${key} focuses ${id}`);
      for (let frame = 0; frame < 3; frame += 1) await twoFrames();
      const row = item(el, id)!.getBoundingClientRect();
      const port = scroller.getBoundingClientRect();
      expect([active(el), stops(el).join()], key).to.deep.equal([id, id]);
      expect([row.top >= port.top - 1, row.bottom <= port.bottom + 1], `${id} in view`).to.deep.equal([true, true]);
    }
  });

  it('leaves the focus elsewhere when it moved on while the last row waits for its render', async () => {
    const scroller = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-task-list reorderable .maxNodes=${5_000} .items=${items(1_500)}></lr-task-list><input aria-label="Other"></div>`);
    const el = scroller.querySelector('lr-task-list')!;
    const other = scroller.querySelector('input')!;
    await el.updateComplete;
    const first = item(el, 't0') as HTMLElement;
    first.focus();
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true, composed: true, cancelable: true }));
    other.focus({ preventScroll: true });
    expect(item(el, 't1499') === null).to.equal(true);
    await el.updateComplete;
    expect(item(el, 't1499') !== null).to.equal(true);
    await twoFrames();
    expect(document.activeElement === other).to.equal(true);
  });
});
