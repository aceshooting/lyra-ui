import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-provenance-panel.js';
import type { LyraProvenancePanel } from './provenance-panel.class.js';

it('registers section children and empty state lazily on first render', async () => {
  for (const tag of ['lr-entity-chip', 'lr-path-strip', 'lr-community-card', 'lr-chunk-inspector', 'lr-empty']) {
    expect(Boolean(customElements.get(tag)), `${tag} not registered on import`).to.equal(false);
  }

  const el = await fixture<LyraProvenancePanel>(
    html`<lr-provenance-panel .provenance=${{ entities: [{ id: 'e1', label: 'Alpha' }] }}></lr-provenance-panel>`
  );
  const Chip = customElements.get('lr-entity-chip');
  expect(Boolean(Chip && el.shadowRoot!.querySelector('lr-entity-chip') instanceof Chip)).to.equal(true);
  for (const tag of ['lr-path-strip', 'lr-community-card', 'lr-chunk-inspector', 'lr-empty']) {
    expect(Boolean(customElements.get(tag)), `${tag} still deferred`).to.equal(false);
  }

  el.provenance = null;
  await el.updateComplete;
  const Empty = customElements.get('lr-empty');
  expect(Boolean(Empty && el.shadowRoot!.querySelector('lr-empty') instanceof Empty)).to.equal(true);
  for (const tag of ['lr-path-strip', 'lr-community-card', 'lr-chunk-inspector']) {
    expect(Boolean(customElements.get(tag)), `${tag} still deferred`).to.equal(false);
  }

  el.provenance = {
    chunks: [{ id: 'c1', text: 'Excerpt', score: 0.9, sourceId: 's1' }],
  };
  await el.updateComplete;
  const Inspector = customElements.get('lr-chunk-inspector');
  expect(Boolean(Inspector && el.shadowRoot!.querySelector('lr-chunk-inspector') instanceof Inspector)).to.equal(true);
  for (const tag of ['lr-path-strip', 'lr-community-card']) {
    expect(Boolean(customElements.get(tag)), `${tag} still deferred`).to.equal(false);
  }
});
