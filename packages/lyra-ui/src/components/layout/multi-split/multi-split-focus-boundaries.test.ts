import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-multi-split.js';
import type { LyraMultiSplit } from './multi-split.class.js';

const total = (el: LyraMultiSplit) => [...el.children].reduce((sum, panel) => sum + panel.getBoundingClientRect().width, 0);

it('moves focus from a collapsing pane to the control that reopens it', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <button id="split-boundary-trigger" type="button">Details</button>
    <lr-multi-split collapse="end" for="split-boundary-trigger" style="inline-size: 800px; block-size: 120px">
      <div>Main</div><div><button type="button">Inside</button></div>
    </lr-multi-split></div>`);
  const split = wrapper.querySelector('lr-multi-split')!;
  await waitUntil(() => split.collapseState === 'wide');
  split.querySelector('button')!.focus();
  split.style.inlineSize = '300px';
  await waitUntil(() => split.collapseState === 'floating');
  await waitUntil(() => document.activeElement?.id === 'split-boundary-trigger');
  expect(split.querySelector('button')!.getClientRects().length, 'the pane is hidden').to.equal(0);
});

it('fits its panels beside a divider restyled to content-box sizing', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <style>.content-box::part(divider) { box-sizing: content-box; inline-size: 10px; padding-inline: 5px; }</style>
    <lr-multi-split class="content-box" style="inline-size: 400px; block-size: 100px"><div>One</div><div>Two</div></lr-multi-split></div>`);
  const split = wrapper.querySelector('lr-multi-split')!;
  await split.updateComplete;
  const divider = split.shadowRoot!.querySelector('[part="divider"]')!;
  await waitUntil(() => Math.abs(total(split) + divider.getBoundingClientRect().width - 400) < 1.5, 'panels and divider fill the split exactly');
  expect(divider.getBoundingClientRect().width).to.be.closeTo(20, 0.5);
});
