import { expect, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../test/announcements.js';
import { focusByKeyboard } from '../../test/wtr-focus.js';
import { LyraLiteChart } from '../components/charts/chart/lite-chart.class.js';
import { LyraBranchPicker } from '../components/conversation/branch-picker/branch-picker.class.js';
import { LyraThreadList } from '../components/conversation/thread-list/thread-list.class.js';
import { LyraReorderItem } from '../components/layout/reorder-list/reorder-item.class.js';
import { LyraReorderList } from '../components/layout/reorder-list/reorder-list.class.js';
import { createScopedRegistry, supportsScopedRegistries, type LyraScopedAcceptedConstructor } from '../utilities/scoped-registry.js';

/** Mounts `name` in a registry without `lr-live-region` and waits for `text` in the shared sink. */
async function announces<T extends HTMLElement & { updateComplete: Promise<unknown> }>(
  definitions: Readonly<Record<string, LyraScopedAcceptedConstructor>>, name: string, props: Partial<T>, text: RegExp,
  act: (el: T) => void | Promise<void>, fill?: (el: T, create: (tag: string) => HTMLElement) => void,
): Promise<void> {
  const registry = createScopedRegistry(definitions);
  const el = registry.createElement(name) as unknown as T;
  const report = console.error;
  const errors: string[] = [];
  // A development build may name the missing part. Nothing else may be reported.
  console.error = (...args: unknown[]) => void errors.push(args.map(String).join(' '));
  try {
    Object.assign(el, props);
    fill?.(el, (tag) => registry.createElement(tag));
    document.body.append(el);
    await el.updateComplete;
    await act(el);
    await el.updateComplete;
    await waitUntil(() => sinkTexts().some((message) => text.test(message)), `the announcement is missing in ${JSON.stringify(sinkTexts())}`);
    expect(errors.filter((error) => !error.includes('needs <lr-live-region>'))).to.deep.equal([]);
  } finally {
    console.error = report;
    el.remove();
  }
}

describe('announcements in a scoped registry without lr-live-region', () => {
  before(function () { if (!supportsScopedRegistries()) this.skip(); });

  it('lr-branch-picker', () => announces<LyraBranchPicker>({ 'lr-branch-picker': LyraBranchPicker }, 'lr-branch-picker',
    { count: 3 }, /2.*3/, (el) => { el.index = 1; }));

  it('lr-thread-list', () => announces<LyraThreadList>({ 'lr-thread-list': LyraThreadList }, 'lr-thread-list',
    { searchable: true, threads: [{ id: 'a', title: 'Quarterly review' }, { id: 'b', title: 'Notes' }] }, /1/, (el) => {
      const input = el.shadowRoot!.querySelector<HTMLInputElement>('[part="search-input"]')!;
      input.value = 'Quarterly';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }));

  it('lr-lite-chart', () => announces<LyraLiteChart>({ 'lr-lite-chart': LyraLiteChart }, 'lr-lite-chart',
    { labels: ['North', 'South'], datasets: [{ label: 'Revenue', data: [1, 2] }] }, /North/, async (el) => {
      await waitUntil(() => el.shadowRoot!.querySelector('[part="bar"]') !== null, 'the bars render');
      await focusByKeyboard(el.shadowRoot!.querySelector<SVGGraphicsElement>('[part="bar"]')!);
    }));

  it('lr-reorder-list', () => announces<LyraReorderList>({ 'lr-reorder-list': LyraReorderList, 'lr-reorder-item': LyraReorderItem }, 'lr-reorder-list',
    {}, /pending/i, async (el) => {
      el.addEventListener('lr-reorder-request', (event) => event.preventDefault());
      const item = el.querySelector<LyraReorderItem>('lr-reorder-item')!;
      await item.updateComplete;
      item.shadowRoot!.querySelector<HTMLElement>('[part~="move-down-button"]')!.click();
    }, (el, create) => {
      for (const value of ['a', 'b']) {
        const item = create('lr-reorder-item') as LyraReorderItem;
        item.value = value;
        item.textContent = value;
        el.append(item);
      }
    }));
});
