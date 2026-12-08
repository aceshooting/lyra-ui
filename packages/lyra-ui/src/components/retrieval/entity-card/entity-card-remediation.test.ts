import { expect, fixture, html } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import '../../lr-entity-card.js';
import type { LyraEntityCard, LyraEntity } from '../../lr-entity-card.js';

it('updates the existing heading level override on attribute changes alone', async () => {
  const el = await fixture<LyraEntityCard>(html`<lr-entity-card
    .entity=${{ id: 'a', label: 'Alpha' }}
  ></lr-entity-card>`);
  const level = () => el.shadowRoot!.querySelector('[role="heading"]')!.getAttribute('aria-level');
  expect(level()).to.equal('3');
  for (const value of ['2', '4', '', null, '1']) {
    if (value === null) el.removeAttribute('aria-level');
    else el.setAttribute('aria-level', value);
    await el.updateComplete;
    expect(level()).to.equal(value || '3');
  }
  el.removeAttribute('aria-level');
  await el.updateComplete;
  expect(level()).to.equal('3');
});

it('ignores non-record properties and falls back from whitespace-only fields', async () => {
  const el = await fixture<LyraEntityCard>(html`<lr-entity-card
    community-label="  "
    .entity=${{
      id: 'a', label: '  ', type: ' ', description: ' \n', communityId: 'c1',
      properties: 'abc' as unknown as LyraEntity['properties'],
    }}
  ></lr-entity-card>`);
  const root = el.shadowRoot!;
  expect(root.querySelector('[part="title"]')!.textContent!.trim()).to.equal('Untitled entity');
  expect(root.querySelector('[part="focus-button"]')!.getAttribute('aria-label')).to.equal(
    'Focus in graph: Untitled entity'
  );
  expect(root.querySelectorAll('[part="type-badge"], [part="description"], [part="property"]').length).to.equal(0);
  expect(root.querySelector('[part="community"] lr-chip')!.textContent!.trim()).to.equal('c1');

  el.entity = { id: 'a', label: 'Alpha', type: 'person', communityId: '  ' };
  el.types = [{ id: 'person', label: '  ' }];
  await el.updateComplete;
  expect(root.querySelector('[part="type-badge"]')!.textContent!.trim()).to.equal('person');
  expect(root.querySelectorAll('[part="community"]').length).to.equal(0);
});

it('omits the empty property wrapper and keeps narrow layouts inside their allocation', async () => {
  const el = await fixture<LyraEntityCard>(html`<lr-entity-card .entity=${{ id: 'a', label: 'Alpha' }}></lr-entity-card>`);
  expect(el.shadowRoot!.querySelectorAll('[part="properties"]').length).to.equal(0);
  const host = getComputedStyle(el);
  expect([host.minInlineSize, host.maxInlineSize]).to.deep.equal(['0px', '100%']);
  const actions = getComputedStyle(el.shadowRoot!.querySelector('[part="actions"]')!);
  expect([actions.flexWrap, actions.maxInlineSize]).to.deep.equal(['wrap', '100%']);
  el.entity = { id: 'a', label: 'Alpha', degree: 2 };
  await el.updateComplete;
  expect(el.shadowRoot!.querySelectorAll('[part="properties"] [part="degree"]').length).to.equal(1);
});

it('adds no blank lines when previewed inside preserved white space', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"
    ><lr-entity-card .entity=${{ id: 'a', label: 'Alpha', description: 'About', degree: 1 }}></lr-entity-card
  ></div>`);
  const el = wrapper.querySelector<LyraEntityCard>('lr-entity-card')!;
  await el.updateComplete;
  expect(renderedTemplateWhitespace(el, { allow: (text) => text.getRootNode() !== el.shadowRoot })).to.deep.equal([]);
});
