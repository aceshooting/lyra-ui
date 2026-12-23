import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-task-list.js';
import type { LyraTaskList, TaskItem } from '../../lr-task-list.js';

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
