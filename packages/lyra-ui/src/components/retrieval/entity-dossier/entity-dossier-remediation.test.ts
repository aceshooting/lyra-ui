import { expect, fixture, html } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-entity-dossier.js';
import type { LyraEntityDossier, LyraEntityDossierConfidence } from '../../lr-entity-dossier.js';
import type { LyraStat } from '../../lr-stat.js';
import type { LyraTabGroup } from '../../lr-tab-group.js';

it('ignores tab events a descendant dispatches and lets its own lr-activate through', async () => {
  const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Entity' }}></lr-entity-dossier>`);
  const shown: string[] = [];
  let activations = 0;
  el.addEventListener('lr-tab-show', (event) => shown.push(String((event as CustomEvent<{ tabId?: string }>).detail.tabId)));
  el.addEventListener('lr-activate', () => activations++);
  const list = el.shadowRoot!.querySelector('[part="neighbor-list"]')!;
  list.dispatchEvent(new CustomEvent('lr-tab-show', { detail: { name: 'chunks' }, bubbles: true, composed: true }));
  list.dispatchEvent(new CustomEvent('lr-activate', { detail: { value: 'chunks' }, bubbles: true, composed: true }));
  await el.updateComplete;
  expect(shown).to.deep.equal(['undefined']);
  expect(activations).to.equal(1);
  expect(el.shadowRoot!.querySelector<LyraTabGroup>('[part="tabs"]')!.active).to.equal('relationships');
  expect(el.shadowRoot!.querySelectorAll('[part="chunk-inspector"]').length).to.equal(0);
  expect(customElements.get('lr-stat')).to.equal(undefined);
});

it('renders the empty state for a blank entity id and omits a non-record confidence', async () => {
  const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier .entity=${{ id: '  ', label: 'Ghost' }}></lr-entity-dossier>`);
  expect(el.shadowRoot!.querySelectorAll('[part="empty"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="tabs"], [part="entity-card"]').length).to.equal(0);
  el.entity = { id: 'e1', label: 'Entity' };
  el.confidence = 'high' as unknown as LyraEntityDossierConfidence;
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="tabs"]').length).to.equal(1);
  expect(el.shadowRoot!.querySelectorAll('[part="confidence"]').length).to.equal(0);
});

it('keeps an absent confidence breakdown stable across dossier renders', async () => {
  const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier
    .entity=${{ id: 'e1', label: 'Entity' }}
    .confidence=${{ label: 'Confidence', value: '92%' }}
  ></lr-entity-dossier>`);
  const stat = el.shadowRoot!.querySelector<LyraStat>('[part="confidence"]')!;
  expect(stat.matches(':defined')).to.equal(true);
  const rows = stat.rows;
  el.communityLabel = 'Group';
  await el.updateComplete;
  expect(Object.is(stat.rows, rows)).to.equal(true);
});

it('shrinks inside flex and grid parents and adds no blank lines in preserved white space', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"
    ><lr-entity-dossier .entity=${{ id: 'e1', label: 'Entity' }}></lr-entity-dossier
  ></div>`);
  const el = wrapper.querySelector<LyraEntityDossier>('lr-entity-dossier')!;
  await el.updateComplete;
  const host = getComputedStyle(el);
  expect([host.minInlineSize, host.maxInlineSize]).to.deep.equal(['0px', '100%']);
  const ownWhitespace = () => renderedTemplateWhitespace(el, { allow: (text) => text.getRootNode() !== el.shadowRoot });
  expect(ownWhitespace()).to.deep.equal([]);
  el.shadowRoot!.querySelector<LyraTabGroup>('[part="tabs"]')!.show('chunks');
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="chunk-inspector"]').length).to.equal(1);
  expect(ownWhitespace()).to.deep.equal([]);
});

it('contains its internal tab strip select request while letting descendant requests propagate', async () => {
  const el = await fixture<LyraEntityDossier>(html`<lr-entity-dossier .entity=${{ id: 'e1', label: 'Entity' }}></lr-entity-dossier>`);
  let leaked = 0;
  el.addEventListener('lr-tab-group-select-request', () => leaked++);
  const chunksTab = el.shadowRoot!.querySelector<HTMLElement>('lr-tab[panel="chunks"]')!;
  chunksTab.click();
  await el.updateComplete;
  expect(leaked).to.equal(0);
  expect(el.shadowRoot!.querySelectorAll('[part="chunk-inspector"]').length).to.equal(1);
  const list = el.shadowRoot!.querySelector('[part="neighbor-list"]')!;
  list.dispatchEvent(new CustomEvent('lr-tab-group-select-request', { detail: { name: 'inner' }, bubbles: true, composed: true }));
  expect(leaked).to.equal(1);
});
