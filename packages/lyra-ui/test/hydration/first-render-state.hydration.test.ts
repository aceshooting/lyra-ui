import { html, ssrFixture } from '../wtr-ssr-fixture.js';
import { expect } from '@open-wc/testing';

// Browser-only first-render state (light-DOM slot reads, a parent's pushed child state, a
// localStorage restore) must not reach a hydrating first render: Lit adopts the server markup
// without re-checking it, so a value the server could not know stays stale or fails hydration.

interface UpdatingHost extends HTMLElement {
  updateComplete: Promise<boolean>;
}

const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 0));

describe('hydrated first-render state: slotted content', () => {
  it('lr-details with a slotted summary hydrates and drops the fallback summary text', async () => {
    const details = await ssrFixture<UpdatingHost>(html`<lr-details open><span slot="summary">Shipping</span>Ships in two days</lr-details>`);
    const content = details.shadowRoot!.querySelector('.summary-content')!;
    expect([...content.childNodes].filter((node) => node.nodeType === 3).map((node) => node.textContent!.trim()).join('')).to.equal('');
  });

  it('lr-accordion-item with a slotted label hydrates', async () => {
    const accordion = await ssrFixture(html`<lr-accordion>
      <lr-accordion-item><span slot="label">Shipping</span>Ships in two days</lr-accordion-item>
    </lr-accordion>`);
    expect(accordion.querySelector('lr-accordion-item')!.shadowRoot).to.not.equal(null);
  });

  it('lr-stat with slotted start, caption and actions hydrates', async () => {
    const stat = await ssrFixture(html`<lr-stat label="Revenue" value="1200">
      <span slot="start">$</span><span slot="caption">This month</span><button slot="actions">Open</button>
    </lr-stat>`);
    expect(stat.shadowRoot).to.not.equal(null);
  });

  it('lr-source-card with slotted full text hydrates and then offers its show-more toggle', async () => {
    const card = await ssrFixture<UpdatingHost>(html`<lr-source-card heading="Handbook">
      <p slot="excerpt">Short excerpt</p><p slot="full">The complete passage</p>
    </lr-source-card>`);
    await settle();
    await card.updateComplete;
    const toggle = card.shadowRoot!.querySelector<HTMLButtonElement>('[part="toggle"]')!;
    const full = card.shadowRoot!.querySelector<HTMLElement>('[part="full"]')!;
    expect(toggle.getAttribute('aria-controls')).to.equal(full.id);
    toggle.click();
    await card.updateComplete;
    expect(full.hidden).to.equal(false);
    expect(toggle.getAttribute('aria-expanded')).to.equal('true');
  });
});

describe('hydrated first-render state: parent-pushed child state', () => {
  it('lr-stepper with lr-step children hydrates, then numbers its steps', async () => {
    const stepper = await ssrFixture<UpdatingHost>(html`<lr-stepper active="ship">
      <lr-step name="cart">Cart</lr-step>
      <lr-step name="ship">Shipping</lr-step>
      <lr-step name="pay">Payment</lr-step>
    </lr-stepper>`);
    await settle();
    await stepper.updateComplete;
    const steps = [...stepper.querySelectorAll<UpdatingHost>('lr-step')];
    await Promise.all(steps.map((step) => step.updateComplete));
    expect(steps.map((step) => step.shadowRoot!.querySelector('[part="marker"]')!.textContent!.trim())).to.deep.equal(['1', '2', '3']);
    expect(stepper.shadowRoot!.querySelector('[part="summary"]')).to.not.equal(null);
  });

  it('lr-toggle-group hydrates its toggles, then projects one tab stop', async () => {
    const group = await ssrFixture<UpdatingHost>(html`<lr-toggle-group label="Format">
      <lr-toggle value="bold">Bold</lr-toggle>
      <lr-toggle value="italic" pressed>Italic</lr-toggle>
    </lr-toggle-group>`);
    await settle();
    const toggles = [...group.querySelectorAll<UpdatingHost>('lr-toggle')];
    await Promise.all(toggles.map((toggle) => toggle.updateComplete));
    const tabIndexes = toggles.map((toggle) => toggle.shadowRoot!.querySelector('[part~="button"]')!.getAttribute('tabindex'));
    expect(tabIndexes.filter((value) => value === '0')).to.have.length(1);
  });

  it('lr-reorder-list hydrates its items, then disables the boundary moves', async () => {
    const list = await ssrFixture(html`<lr-reorder-list label="Priorities">
      <lr-reorder-item value="a">Alpha</lr-reorder-item>
      <lr-reorder-item value="b">Beta</lr-reorder-item>
    </lr-reorder-list>`);
    await settle();
    const items = [...list.querySelectorAll<UpdatingHost & { atStart: boolean; atEnd: boolean }>('lr-reorder-item')];
    await Promise.all(items.map((item) => item.updateComplete));
    expect(items.map((item) => [item.atStart, item.atEnd])).to.deep.equal([[true, false], [false, true]]);
  });
});

describe('hydrated first-render state: persisted preferences', () => {
  it('lr-widget hydrates its server state, then restores a persisted collapsed preference', async () => {
    const key = 'lr-widget:hydration-first-render';
    localStorage.setItem(key, JSON.stringify({ collapsed: true }));
    try {
      const widget = await ssrFixture<UpdatingHost & { collapsed: boolean }>(
        html`<lr-widget label="Sales" storage-key="hydration-first-render" collapsible>Body</lr-widget>`,
      );
      await settle();
      await widget.updateComplete;
      expect(widget.collapsed).to.equal(true);
      expect(localStorage.getItem(key)).to.equal(JSON.stringify({ collapsed: true }));
    } finally {
      localStorage.removeItem(key);
    }
  });
});
