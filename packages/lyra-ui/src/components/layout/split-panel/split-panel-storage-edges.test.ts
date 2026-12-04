import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-split-panel.js';
import type { LyraSplitPanel } from '../../lr-split-panel.js';

describe('lr-split-panel persisted position edges', () => {
  const name = 'split-panel-storage-edges';
  const key = `lr-split-panel:${name}:position`;
  let previous: string | null;
  beforeEach(() => { previous = localStorage.getItem(key); });
  afterEach(() => {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  });

  for (const stored of ['null', '42', '"30"', 'true'] as const) {
    it(`falls back to default-position for a stored non-record JSON value ${stored}`, async () => {
      localStorage.setItem(key, stored);
      const split = await fixture<LyraSplitPanel>(html`<lr-split-panel storage-key=${name} default-position="30"
        style="inline-size:400px;block-size:100px"></lr-split-panel>`);
      expect(split.position).to.equal(30);
      expect(localStorage.getItem(key), 'restoring must not rewrite the stored value').to.equal(stored);
    });
  }
});
