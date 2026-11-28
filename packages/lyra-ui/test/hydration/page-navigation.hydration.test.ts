import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect, waitUntil } from '@open-wc/testing';

// The server cannot read light DOM, so its markup keeps the navigation landmark; the hydrated
// browser resolves the navigation slots and withdraws the landmark only when they are empty.

interface UpdatingHost extends HTMLElement {
  updateComplete: Promise<boolean>;
}

// The skip link's href carries a per-instance generated fragment id, so a separate client render
// never matches it textually.
const options = { skipClientRenderComparison: 'per-instance generated skip-target id in the skip link href' };

const navigation = (page: HTMLElement): HTMLElement =>
  page.shadowRoot!.querySelector<HTMLElement>('[part~="navigation"]')!;

describe('hydrated lr-page navigation landmark', () => {
  it('withdraws the landmark after hydration when no navigation slot has content', async () => {
    const page = await ssrFixture<UpdatingHost>(html`<lr-page><strong slot="header">Lyra</strong><p>Main</p></lr-page>`, options);
    await waitUntil(() => navigation(page).getAttribute('role') === 'presentation', 'the empty navigation kept its landmark');
    expect(navigation(page).hasAttribute('aria-label')).to.equal(false);
  });

  it('keeps the named landmark after hydration when navigation has content', async () => {
    const page = await ssrFixture<UpdatingHost>(html`<lr-page><a slot="navigation" href="#main">Overview</a><p>Main</p></lr-page>`, options);
    await page.updateComplete;
    expect(navigation(page).hasAttribute('role')).to.equal(false);
    expect(navigation(page).getAttribute('aria-label')).to.equal('Navigation');
  });
});
