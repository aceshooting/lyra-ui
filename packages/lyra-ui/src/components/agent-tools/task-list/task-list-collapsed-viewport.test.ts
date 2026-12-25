import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import '../../lr-task-list.js';
import type { LyraTaskList, TaskItem } from '../../lr-task-list.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

const items = (count: number): TaskItem[] => Array.from({ length: count }, (_, i) => ({ id: `t${i}`, label: `Task ${i}`, status: 'pending' }));
const rows = (el: LyraTaskList): HTMLElement[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="item"]')];

describe('lr-task-list environment fallbacks', () => {
  it('returns focus to a moved row whose ID needs escaping when CSS.escape is unavailable', async () => {
    const quoted: TaskItem[] = [{ id: 'a"b', label: 'First', status: 'pending' }, { id: 'c', label: 'Second', status: 'pending' }];
    const el = await fixture<LyraTaskList>(html`<lr-task-list reorderable .items=${quoted}></lr-task-list>`);
    el.addEventListener('lr-reorder', () => { el.items = [quoted[1]!, quoted[0]!]; });
    const original = Object.getOwnPropertyDescriptor(CSS, 'escape')!;
    Object.defineProperty(CSS, 'escape', { configurable: true, value: undefined });
    try {
      await focusByKeyboard(rows(el)[0]!);
      rows(el)[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', ctrlKey: true, bubbles: true, composed: true, cancelable: true }));
      await el.updateComplete;
      expect(rows(el).map(row => row.dataset['id'])).to.deep.equal(['c', 'a"b']);
      expect((el.shadowRoot!.activeElement as HTMLElement | null)?.dataset['id']).to.equal('a"b');
    } finally {
      Object.defineProperty(CSS, 'escape', original);
    }
  });

  it('keeps a bounded set of rows while its own scroll box has no height', async () => {
    const el = await fixture<LyraTaskList>(html`<lr-task-list .maxNodes=${5_000}
      style="display: block; block-size: 0; overflow: auto" .items=${items(1_200)}></lr-task-list>`);
    el.dispatchEvent(new Event('scroll'));
    await nextFrame();
    await el.updateComplete;
    expect(rows(el).length).to.be.greaterThan(5);
    expect(rows(el).length).to.be.lessThan(200);
  });

  it('collapses during a pending scroll and shows its rows again when opened', async () => {
    const box = await fixture<HTMLElement>(html`<div style="block-size: 300px; overflow: auto">
      <lr-task-list .maxNodes=${5_000} .items=${items(1_200)}></lr-task-list></div>`);
    const el = box.querySelector('lr-task-list')!;
    await nextFrame();
    box.dispatchEvent(new Event('scroll'));
    el.collapsed = true;
    await nextFrame();
    await el.updateComplete;
    el.collapsed = false;
    await el.updateComplete;
    await waitUntil(() => rows(el).some(row => row.dataset['id'] === 't0'), 'the first task is missing');
  });

  it('renders rows inside a page whose viewport has no height', async () => {
    const frame = document.createElement('iframe');
    frame.style.cssText = 'inline-size: 400px; block-size: 0; border: 0';
    document.body.append(frame);
    try {
      const el = document.createElement('lr-task-list') as LyraTaskList;
      el.maxNodes = 5_000;
      el.items = items(1_200);
      frame.contentDocument!.body.append(el);
      await el.updateComplete;
      expect(frame.contentWindow!.innerHeight).to.equal(0);
      frame.contentWindow!.dispatchEvent(new Event('scroll'));
      await nextFrame();
      await nextFrame();
      await el.updateComplete;
      expect(rows(el).length).to.be.greaterThan(5);
      expect(rows(el).length).to.be.lessThan(200);
    } finally {
      frame.remove();
    }
  });
});
