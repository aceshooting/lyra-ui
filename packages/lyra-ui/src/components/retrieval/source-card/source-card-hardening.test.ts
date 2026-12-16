import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-source-card.js';
import '../../lr-source-list.js';
import type { LyraSourceCard } from '../../lr-source-card.js';

describe('lr-source-card event details after attribute removal', () => {
  it('reports string ids and an undefined href once source-id and href are removed', async () => {
    const el = await fixture<LyraSourceCard>(html`<lr-source-card source-id="s1" href="/doc" heading="Doc"
      ><span slot="full">Full</span></lr-source-card
    >`);
    el.removeAttribute('source-id');
    el.removeAttribute('href');
    await el.updateComplete;
    expect(el.sourceId).to.equal('');
    const details: unknown[] = [];
    el.addEventListener('lr-open', (event) => details.push((event as CustomEvent).detail));
    el.addEventListener('lr-toggle', (event) => details.push((event as CustomEvent).detail));
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"]')!.click();
    el.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    expect(details).to.deep.equal([{ sourceId: '', href: undefined }, { itemId: '', expanded: true }]);
  });

  it('keeps a removed-id card toggle contained by its source list', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-source-list expanded
      ><lr-source-card source-id="s1" heading="Doc"><span slot="full">Full</span></lr-source-card
    ></lr-source-list></div>`);
    const list = wrapper.querySelector('lr-source-list')!;
    const card = wrapper.querySelector<LyraSourceCard>('lr-source-card')!;
    card.removeAttribute('source-id');
    await card.updateComplete;
    const seen: { target: string; detail: unknown }[] = [];
    wrapper.addEventListener('lr-toggle', (event) =>
      seen.push({ target: (event.target as Element).localName, detail: (event as CustomEvent).detail }));
    card.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!.click();
    expect(seen).to.deep.equal([{ target: list.localName, detail: { expanded: true, itemId: '' } }]);
  });
});
