import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import './lr-compare-panel.js';
import './lr-tab-group.js';
import './lr-tab.js';
import './lr-tab-panel.js';

const token = '--lr-transition-interactive: opacity 2s';

it('lr-compare-panel vote buttons follow --lr-transition-interactive', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-compare-panel style=${token}><span slot="a">One</span><span slot="b">Two</span></lr-compare-panel>`);
  await waitUntil(() => el.shadowRoot!.querySelector('[part="vote-button"]') !== null, 'vote buttons render');
  const button = el.shadowRoot!.querySelector<HTMLElement>('[part="vote-button"]')!;
  expect([getComputedStyle(button).transitionProperty, getComputedStyle(button).transitionDuration]).to.deep.equal(['opacity', '2s']);
});

it('lr-tab-group tabs and scroll buttons follow --lr-transition-interactive', async () => {
  const el = await fixture<HTMLElement & { updateComplete: Promise<unknown> }>(html`<lr-tab-group style=${`${token}; inline-size: 6rem`}>
    ${Array.from({ length: 8 }, (_, index) => html`<lr-tab panel=${`p${index}`}>Tab number ${index}</lr-tab><lr-tab-panel name=${`p${index}`}>${index}</lr-tab-panel>`)}
  </lr-tab-group>`);
  await el.updateComplete;
  await waitUntil(() => el.shadowRoot!.querySelector('[part="tab"]') !== null, 'tabs render');
  const nodes = [el.shadowRoot!.querySelector<HTMLElement>('[part="tab"]')!, ...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="scroll-button"]')];
  for (const node of nodes) {
    expect([getComputedStyle(node).transitionProperty, getComputedStyle(node).transitionDuration], node.getAttribute('part') ?? '').to.deep.equal(['opacity', '2s']);
  }
});
