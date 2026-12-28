import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-diff-view.js';

// The first diff of a page: its virtual list is still loading when the next update runs.
it('updates its highlights before the virtual list has loaded', async () => {
  const el = document.createElement('lr-diff-view');
  // The chunk arrives, or fails, only when the test says so.
  let fail!: (reason: Error) => void;
  const chunk = new Promise<unknown>((_, reject) => { fail = reject; });
  (el as unknown as { loadVirtualList: () => Promise<unknown> }).loadVirtualList = () => chunk;
  el.style.blockSize = '200px';
  el.oldText = Array.from({ length: 400 }, (_, index) => `line ${index}`).join('\n');
  el.newText = Array.from({ length: 400 }, (_, index) => `changed ${index}`).join('\n');
  document.body.append(el);
  try {
    await waitUntil(() => el.shadowRoot?.querySelector('lr-virtual-list'), 'the list is rendered');
    expect(customElements.get('lr-virtual-list') === undefined, 'not loaded yet').to.equal(true);
    const updated = async (): Promise<string> => {
      try {
        await el.updateComplete;
        return 'done';
      } catch (error) {
        return String(error);
      }
    };
    el.highlights = [{ id: 'one', anchor: { kind: 'line-range', start: 2, end: 3 } }];
    const first = updated();
    await waitUntil(() => !el.isUpdatePending, 'the first highlight update runs');
    el.highlights = [];
    const second = updated();
    await waitUntil(() => !el.isUpdatePending, 'the second highlight update runs');
    expect(el.shadowRoot!.querySelector('lr-virtual-list') !== null, 'the list was pending throughout').to.equal(true);
    fail(new Error('offline'));
    expect(await Promise.all([first, second])).to.deep.equal(['done', 'done']);
    expect(el.shadowRoot!.querySelector('lr-virtual-list') === null, 'a failed list gives way to the lines').to.equal(true);
  } finally {
    el.remove();
  }
});

it('shows its lines after a reconnect when the list failed to load while it was away', async () => {
  const el = document.createElement('lr-diff-view');
  let loads = 0;
  let fail!: (reason: Error) => void;
  (el as unknown as { loadVirtualList: () => Promise<unknown> }).loadVirtualList = () => {
    loads++;
    return new Promise((_, reject) => { fail = reject; });
  };
  el.maxHeight = '12rem';
  el.newText = Array.from({ length: 300 }, (_, index) => `line ${index}`).join('\n');
  document.body.append(el);
  try {
    await waitUntil(() => loads === 1 && el.shadowRoot?.querySelector('lr-virtual-list'), 'the list is asked for');
    el.remove();
    fail(new Error('offline'));
    await new Promise((resolve) => { setTimeout(resolve); });
    document.body.append(el);
    await waitUntil(() => loads === 2, 'the list is asked for again');
    fail(new Error('offline'));
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part~="line"]').length >= 300, 'the lines are shown');
  } finally {
    el.remove();
  }
});
