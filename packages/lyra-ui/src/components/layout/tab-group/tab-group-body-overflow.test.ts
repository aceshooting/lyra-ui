import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-tab-group.js';
import '../../lr-tab.js';
import '../../lr-tab-panel.js';
import type { LyraTabGroup } from './tab-group.class.js';

describe('lr-tab-group body overflow token', () => {
  it('scrolls (auto) by default and follows --lr-tab-group-body-overflow', async () => {
    const el = await fixture<LyraTabGroup>(html`<lr-tab-group style="block-size: 10rem"><lr-tab panel="a">A</lr-tab><lr-tab-panel name="a">One</lr-tab-panel></lr-tab-group>`);
    await el.updateComplete;
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    expect(getComputedStyle(body).overflowY).to.equal('auto');
    el.style.setProperty('--lr-tab-group-body-overflow', 'visible');
    expect(getComputedStyle(body).overflowY).to.equal('visible');
  });
});
