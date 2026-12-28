import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-dossier.js';
import type { LyraEntityDossier } from './entity-dossier.class.js';
import { registrationsDuring } from '../../../../test/registrations-during.js';

describe('lr-entity-dossier sub-tag registration', () => {
  it('has what every entity shows, and loads the confidence stat on first use', async () => {
    let el!: LyraEntityDossier;
    expect(await registrationsDuring(async () => {
      el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier without-focus .entity=${{ id: 'e1', label: 'Ada Lovelace' }}
        .neighbors=${[{ relation: 'knows', direction: 'out', node: { id: 'e2', label: 'Charles Babbage' } }]}></lr-entity-dossier>`);
      await el.updateComplete;
    }), 'a populated view').to.deep.equal([]);
    for (const tagName of ['lr-entity-card', 'lr-neighbor-list', 'lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined'), tagName).to.equal(true);
    }
    for (const tagName of ['lr-chunk-inspector', 'lr-provenance-panel', 'lr-stat']) {
      expect(customElements.get(tagName), `${tagName} stays deferred until visited or set`).to.equal(undefined);
    }

    expect(await registrationsDuring(async () => {
      el.confidence = { label: 'Confidence', value: '90%' };
      await el.updateComplete;
    }), 'a confidence').to.deep.equal(['lr-stat']);
  });
});
