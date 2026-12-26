import { expect, waitUntil } from '@open-wc/testing';
import '../../lr-diff-view.js';

// The first diff of a page: its virtual list is still loading when the next update runs.
it('updates its highlights before the virtual list has loaded', async () => {
  const el = document.createElement('lr-diff-view');
  // A failed chunk keeps the list undefined for as long as the test needs.
  (el as unknown as { loadVirtualList: () => Promise<unknown> }).loadVirtualList = () => Promise.reject(new Error('offline'));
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
    expect(await updated()).to.equal('done');
    el.highlights = [];
    expect(await updated()).to.equal('done');
  } finally {
    el.remove();
  }
});
