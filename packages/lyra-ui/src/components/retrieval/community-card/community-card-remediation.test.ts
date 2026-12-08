import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { renderedTemplateWhitespace } from '../../../../test/rendered-whitespace.js';
import { setForcedColors } from '../../../../test/wtr-media.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import '../../lr-community-card.js';
import type { LyraCommunity, LyraCommunityCard } from '../../lr-community-card.js';

it('drills from an owned snapshot when the assigned community is mutated in place', async () => {
  const community: LyraCommunity = { id: 'c1', label: 'Group' };
  const el = await fixture<LyraCommunityCard>(html`<lr-community-card .community=${community}></lr-community-card>`);
  community.id = 'mutated';
  const drilled = oneEvent(el, 'lr-drill');
  el.shadowRoot!.querySelector<HTMLButtonElement>('[part="title"] button')!.click();
  expect((await drilled).detail.communityId).to.equal('c1');
  expect(Object.isFrozen(el.community)).to.equal(true);
});

it('falls back from whitespace-only community label, summary and member label', async () => {
  const el = await fixture<LyraCommunityCard>(html`<lr-community-card
    .community=${{ id: 'c1', label: '   ', summary: ' \n ' }}
    .members=${[{ id: 'm1', label: '  ' }]}
  ></lr-community-card>`);
  const root = el.shadowRoot!;
  expect(root.querySelector('[part="title"] button')!.textContent!.trim()).to.equal('Untitled community');
  expect(root.querySelector('[part="drill-button"]')!.getAttribute('aria-label')).to.equal(
    'Explore community: Untitled community'
  );
  expect(root.querySelectorAll('[part="summary"]').length).to.equal(0);
  expect(root.querySelector('[part="member"]')!.textContent!.trim()).to.equal('m1');
});

it('renders no template whitespace inside a white-space preserving ancestor', async () => {
  const wrapper = await fixture<HTMLElement>(html`<div style="white-space: pre-wrap"
    ><lr-community-card
      .community=${{ id: 'c1', label: 'Group', summary: 'Summary', memberCount: 4 }}
      .members=${[{ id: 'm1', label: 'Member' }]}
      max-members="1"
    ></lr-community-card
  ></div>`);
  const el = wrapper.querySelector<LyraCommunityCard>('lr-community-card')!;
  await el.updateComplete;
  // Scoped to this card's own template; composed children are covered by their own contracts.
  expect(renderedTemplateWhitespace(el, { allow: (text) => text.getRootNode() !== el.shadowRoot })).to.deep.equal([]);
});

it('shrinks inside flex parents and lets header actions and member chips wrap', async () => {
  const el = await fixture<LyraCommunityCard>(html`<lr-community-card
    .community=${{ id: 'c1', label: 'Group' }}
    .members=${[{ id: 'm1', label: 'Member' }]}
  ></lr-community-card>`);
  const host = getComputedStyle(el);
  expect([host.minInlineSize, host.maxInlineSize]).to.deep.equal(['0px', '100%']);
  const actions = getComputedStyle(el.shadowRoot!.querySelector('[part="actions"]')!);
  expect([actions.flexWrap, actions.maxInlineSize]).to.deep.equal(['wrap', '100%']);
  expect(getComputedStyle(el.shadowRoot!.querySelector('[part="member"]')!).maxInlineSize).to.equal('100%');
});

it('keeps a pointer cue on member chips under forced colors', async function () {
  const el = await fixture<LyraCommunityCard>(html`<lr-community-card
    .community=${{ id: 'c1', label: 'Group' }}
    .members=${[{ id: 'm1', label: 'Member' }]}
  ></lr-community-card>`);
  const member = el.shadowRoot!.querySelector<HTMLElement>('[part="member"]')!;
  await setForcedColors('active');
  try {
    if (!matchMedia('(forced-colors: active)').matches) this.skip();
    expect(getComputedStyle(member).outlineStyle).to.equal('none');
    await hoverUntilMatched(member, 'pointer reached the member chip');
    await waitUntil(() => getComputedStyle(member).outlineStyle === 'solid', 'hovered member draws a system outline');
  } finally {
    await resetMouse();
    await setForcedColors('none');
  }
});
