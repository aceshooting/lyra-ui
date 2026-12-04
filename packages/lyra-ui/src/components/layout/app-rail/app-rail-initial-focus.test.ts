import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraAppRail } from './app-rail.class.js';
import '../../lr-app-rail.js';

function deepActive(): Element | null {
  let active = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

describe('lr-app-rail mobile drawer initial focus', () => {
  it('focuses the first navigation item, not the relocated toggle, when opened programmatically', async () => {
    const rail = await fixture<LyraAppRail>(html`
      <lr-app-rail mobile-breakpoint="99999px" style="--lr-transition-base:0ms">
        <button type="button" id="home">Home</button>
        <button type="button" id="search">Search</button>
      </lr-app-rail>
    `);
    await waitUntil(() => rail.mode === 'mobile', 'the rail reaches its mobile mode');
    (document.activeElement as HTMLElement | null)?.blur();
    rail.open = true;
    await rail.updateComplete;
    await waitUntil(() => deepActive()?.id === 'home', `focus went to ${deepActive()?.localName ?? 'nothing'}`);
    const toggle = rail.shadowRoot!.querySelector('[part="toggle"]');
    expect(deepActive() === toggle).to.equal(false);
  });

  it('falls back to the panel itself when the drawer holds nothing focusable but its toggle', async () => {
    const rail = await fixture<LyraAppRail>(html`
      <lr-app-rail mobile-breakpoint="99999px" style="--lr-transition-base:0ms"><span>No actions</span></lr-app-rail>
    `);
    await waitUntil(() => rail.mode === 'mobile', 'the rail reaches its mobile mode');
    (document.activeElement as HTMLElement | null)?.blur();
    rail.open = true;
    await rail.updateComplete;
    const panel = rail.shadowRoot!.querySelector('[part="panel"]');
    await waitUntil(() => deepActive() === panel, `focus went to ${deepActive()?.localName ?? 'nothing'}`);
  });
});
