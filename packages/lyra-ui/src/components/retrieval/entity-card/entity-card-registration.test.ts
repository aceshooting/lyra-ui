import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-card.js';
import type { LyraEntityCard } from './entity-card.class.js';

describe('lr-entity-card lazy sub-tag registration', () => {
  it('registers each optional child only when its branch first renders', async () => {
    const el = await fixture<LyraEntityCard>(
      html`<lr-entity-card without-focus-button .entity=${{ id: 'e1', label: 'Minimal' }}></lr-entity-card>`,
    );
    for (const tagName of ['lr-empty', 'lr-badge', 'lr-button', 'lr-result-field', 'lr-chip']) {
      expect(customElements.get(tagName), `${tagName} stays undefined for minimal card`).to.equal(undefined);
    }

    el.withoutFocusButton = false;
    await el.updateComplete;
    expect(customElements.get('lr-button')).to.not.equal(undefined);
    expect(customElements.get('lr-badge')).to.equal(undefined);

    el.entity = {
      id: 'e1',
      label: 'Full',
      type: 'person',
      properties: { role: 'Researcher' },
      communityId: 'c-1',
    };
    await el.updateComplete;
    for (const tagName of ['lr-badge', 'lr-result-field', 'lr-chip']) {
      expect(customElements.get(tagName), `${tagName} upgrades on first use`).to.not.equal(undefined);
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined')).to.equal(true);
    }
    expect(customElements.get('lr-empty')).to.equal(undefined);

    el.entity = null;
    await el.updateComplete;
    expect(customElements.get('lr-empty')).to.not.equal(undefined);
  });
});
