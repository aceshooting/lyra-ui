import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { setReducedMotion } from '../../../../test/wtr-media.js';
import '../../lr-step.js';

it('exposes an accessible standalone step in a list', async () => {
  const list = await fixture<HTMLOListElement>(html`
    <ol><lr-step name="payment" completed>Payment<span slot="description">Invoice sent</span></lr-step></ol>
  `);
  const step = list.querySelector('lr-step')!;
  expect(step.getAttribute('role')).to.equal('listitem');
  await expect(step).to.be.accessible();
  await expect(list).to.be.accessible();
});

it('cancels a standalone step’s spinner and attention animation in a reduced-motion scope', async () => {
  await setReducedMotion('no-preference');
  const list = await fixture<HTMLOListElement>(html`
    <ol><lr-step name="payment" attention="pulse" loading>Payment</lr-step></ol>
  `);
  const step = list.querySelector('lr-step')!;
  const marker = step.shadowRoot!.querySelector('[part="marker"]')!;
  const spinner = step.shadowRoot!.querySelector('[part="spinner"]')!;
  expect(getComputedStyle(marker).animationName).to.equal('lr-step-pulse');
  expect(getComputedStyle(spinner).animationName).to.equal('lr-step-spin');
  list.setAttribute('data-lr-motion', 'reduce');
  await waitUntil(() => getComputedStyle(marker).animationName === 'none', 'attention stops inside the scope');
  expect(getComputedStyle(spinner).animationName).to.equal('none');
  list.setAttribute('data-lr-motion', 'system');
  await waitUntil(() => getComputedStyle(marker).animationName === 'lr-step-pulse', 'attention resumes under system');
  expect(getComputedStyle(spinner).animationName).to.equal('lr-step-spin');
});
