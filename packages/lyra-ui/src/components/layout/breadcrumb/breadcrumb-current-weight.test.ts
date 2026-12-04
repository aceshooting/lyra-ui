import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-breadcrumb-item.js';
import type { LyraBreadcrumbItem } from './breadcrumb-item.class.js';

describe('lr-breadcrumb-item current weight token', () => {
  it('keeps semibold by default and follows --lr-breadcrumb-current-font-weight', async () => {
    const el = await fixture<LyraBreadcrumbItem>(html`<lr-breadcrumb-item current>Now</lr-breadcrumb-item>`);
    const base = el.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const dflt = getComputedStyle(base).fontWeight;
    expect(Number(dflt) >= 600).to.equal(true);
    el.style.setProperty('--lr-breadcrumb-current-font-weight', '300');
    expect(getComputedStyle(base).fontWeight).to.equal('300');
  });
});
