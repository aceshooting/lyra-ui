import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-app-rail-item.js';
import '../../lr-bottom-nav.js';
import type { LyraAppRailItem } from '../../lr-app-rail-item.js';

describe('lr-app-rail-item SSR and hydration resilience', () => {
  it('renders slot="children" cleanly without reading this.children during hydrating render, then reconciles post-hydration', async () => {
    const item = await fixture<LyraAppRailItem>(html`
      <lr-app-rail-item expanded>
        Workspace
        <lr-app-rail-item slot="children">Child A</lr-app-rail-item>
      </lr-app-rail-item>
    `);
    await item.updateComplete;

    const toggle = item.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]');
    const children = item.shadowRoot!.querySelector<HTMLElement>('[part="children"]');
    expect(toggle !== null).to.equal(true);
    expect(children !== null).to.equal(true);
    expect(children!.hidden).to.equal(false);

    // Removing the slotted child unmounts both toggle and children cleanly.
    item.querySelector('[slot="children"]')!.remove();
    await item.updateComplete;
    await Promise.resolve();
    await item.updateComplete;
    expect(item.shadowRoot!.querySelector('[part="toggle"]') === null).to.equal(true);
    expect(item.shadowRoot!.querySelector('[part="children"]') === null).to.equal(true);
  });

  it('projects children inside lr-bottom-nav with stacked meta description reconciled cleanly', async () => {
    const nav = await fixture<HTMLElement>(html`
      <lr-bottom-nav aria-label="Primary">
        <lr-app-rail-item>
          Home
          <span slot="meta">3</span>
        </lr-app-rail-item>
      </lr-bottom-nav>
    `);
    const item = nav.querySelector<LyraAppRailItem>('lr-app-rail-item')!;
    await item.updateComplete;
    const base = item.shadowRoot!.querySelector<HTMLElement>('[part="base"]')!;
    const meta = item.shadowRoot!.querySelector<HTMLElement>('[part="meta"]')!;
    expect(item.stacked).to.equal(true);
    expect(meta.id).to.equal('meta-description');
    expect(base.getAttribute('aria-describedby')).to.equal('meta-description');
  });
});
