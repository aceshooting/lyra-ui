import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-knowledge-base.js';
import type { KnowledgeSource, LyraKnowledgeBase } from './knowledge-base.class.js';

describe('lr-knowledge-base lazy sub-tag registration', () => {
  it('defers toolbar, summary, and row-cell custom elements until their branches render', async () => {
    const kb = await fixture<LyraKnowledgeBase>(
      html`<lr-knowledge-base without-create></lr-knowledge-base>`,
    );
    for (const tagName of ['lr-button', 'lr-stat', 'lr-badge', 'lr-dropdown', 'lr-menu', 'lr-menu-item']) {
      expect(customElements.get(tagName), `${tagName} stays undefined when empty without create`).to.equal(undefined);
    }

    kb.withoutCreate = false;
    await kb.updateComplete;
    expect(customElements.get('lr-button')).to.not.equal(undefined);
    for (const tagName of ['lr-stat', 'lr-badge', 'lr-dropdown', 'lr-menu', 'lr-menu-item']) {
      expect(customElements.get(tagName), `${tagName} stays undefined with zero rows`).to.equal(undefined);
    }

    const row: KnowledgeSource = {
      id: 'src-1',
      name: 'Handbook',
      syncStatus: 'synced',
      indexingHealth: 'healthy',
      permission: 'owner',
      documentCount: 42,
    };
    kb.sources = [row];
    await kb.updateComplete;

    for (const tagName of ['lr-stat', 'lr-badge', 'lr-dropdown', 'lr-menu', 'lr-menu-item']) {
      expect(customElements.get(tagName), `${tagName} upgrades when rows render`).to.not.equal(undefined);
    }

    const table = kb.shadowRoot!.querySelector('lr-table')!;
    const dropdown = table.shadowRoot!.querySelector<HTMLElement & { open: boolean }>('lr-dropdown')!;
    expect(dropdown.matches(':defined')).to.equal(true);
    const trigger = dropdown.querySelector<HTMLButtonElement>('[part="actions-trigger"]')!;
    trigger.click();
    await kb.updateComplete;
    expect(dropdown.open).to.equal(true);
    expect(dropdown.querySelectorAll('lr-menu-item').length).to.equal(3);
  });
});
