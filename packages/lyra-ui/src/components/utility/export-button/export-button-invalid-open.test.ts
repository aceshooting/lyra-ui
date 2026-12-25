import { expect, fixture, html } from '@open-wc/testing';
import type { LyraExportButton } from '../../lr-export-button.js';
import '../../lr-export-button.js';

describe('lr-export-button opened without a choice of formats', () => {
  it('closes again at once, both when opened from the start and when opened later', async () => {
    const el = await fixture<LyraExportButton>(html`<lr-export-button open .formats=${[{ format: 'csv' as const }]}></lr-export-button>`);
    await el.updateComplete;
    expect(el.open).to.equal(false);
    el.open = true;
    await el.updateComplete;
    expect(el.open).to.equal(false);
  });
});
