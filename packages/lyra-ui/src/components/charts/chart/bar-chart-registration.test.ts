import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-bar-chart.js';
import type { LyraBarChart } from './bar-chart.class.js';

describe('lr-bar-chart registration isolation', () => {
  it('does not register lr-chart and still upgrades lr-skeleton lazily on initial loading render', async () => {
    expect(customElements.get('lr-bar-chart') !== undefined).to.equal(true);
    expect(customElements.get('lr-chart') === undefined).to.equal(true);
    expect(customElements.get('lr-skeleton') === undefined).to.equal(true);

    const el = await fixture<LyraBarChart>(html`<lr-bar-chart></lr-bar-chart>`);
    await el.updateComplete;

    expect(customElements.get('lr-skeleton') !== undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('lr-skeleton')?.matches(':defined')).to.equal(true);
    expect(customElements.get('lr-chart') === undefined).to.equal(true);
  });
});
