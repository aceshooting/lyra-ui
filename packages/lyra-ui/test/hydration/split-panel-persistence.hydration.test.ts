import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';
import type { LyraSplitPanel } from '../../src/components/lr-split-panel.js';

it('restores a saved percentage during hydration and preserves an explicitly authored position', async () => {
  const key = 'lr-split-panel:hydration-test:position';
  const previous = localStorage.getItem(key);
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, primary: null, value: 64 }));
    const saved = await ssrFixture<LyraSplitPanel>(html`<lr-split-panel storage-key="hydration-test" default-position="35"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    expect(saved.position).to.be.closeTo(64, 0.01);
    expect(saved.shadowRoot!.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).to.equal('64');
    const controlled = await ssrFixture<LyraSplitPanel>(html`<lr-split-panel storage-key="hydration-test" position="50"
      style="inline-size:400px;block-size:100px"></lr-split-panel>`);
    expect(controlled.position).to.equal(50);
  } finally {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  }
});

it('hydrates an unmeasured split from its server default before restoring the saved percentage', async () => {
  const key = 'lr-split-panel:hydration-hidden:position';
  const previous = localStorage.getItem(key);
  try {
    localStorage.setItem(key, JSON.stringify({ version: 1, primary: null, value: 64 }));
    const wrapper = await ssrFixture<HTMLDivElement>(html`<div style="display:none"><lr-split-panel
      storage-key="hydration-hidden" default-position="35" style="inline-size:400px;block-size:100px"></lr-split-panel></div>`);
    const split = wrapper.querySelector<LyraSplitPanel>('lr-split-panel')!;
    expect(split.position).to.be.closeTo(64, 0.01);
    expect(split.shadowRoot!.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).to.equal('64');
  } finally {
    if (previous === null) localStorage.removeItem(key);
    else localStorage.setItem(key, previous);
  }
});
