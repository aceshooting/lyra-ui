import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-entity-dossier.js';
import type { LyraEntityDossier } from './entity-dossier.class.js';

describe('lr-entity-dossier lazy sub-tag registration', () => {
  it('registers only lr-empty while entity is null and upgrades the dossier tree once populated', async () => {
    const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier></lr-entity-dossier>`);
    expect(customElements.get('lr-empty')).to.not.equal(undefined);
    for (const tagName of [
      'lr-entity-card',
      'lr-neighbor-list',
      'lr-tab-group',
      'lr-tab',
      'lr-tab-panel',
      'lr-chunk-inspector',
      'lr-provenance-panel',
      'lr-stat',
    ]) {
      expect(customElements.get(tagName), `${tagName} stays undefined without an entity`).to.equal(undefined);
    }

    el.entity = { id: 'e1', label: 'Ada Lovelace' };
    await el.updateComplete;

    for (const tagName of ['lr-entity-card', 'lr-neighbor-list', 'lr-tab-group', 'lr-tab', 'lr-tab-panel']) {
      expect(customElements.get(tagName), `${tagName} upgrades once entity is set`).to.not.equal(undefined);
      expect(el.shadowRoot!.querySelector(tagName)?.matches(':defined')).to.equal(true);
    }
    for (const tagName of ['lr-chunk-inspector', 'lr-provenance-panel', 'lr-stat']) {
      expect(customElements.get(tagName), `${tagName} stays deferred until visited or set`).to.equal(undefined);
    }
  });
});
