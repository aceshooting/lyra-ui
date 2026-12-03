import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-app-rail.js';
import type { LyraAppRail } from '../../lr-app-rail.js';

const token = '--lr-app-rail-inline-footprint';

it('publishes the allocated width through resize, collapse and mobile, only while opted in', async () => {
  const parent = await fixture<HTMLElement>(html`<section style="display:flex">
    <lr-app-rail force-mode="full" resizable style="--lr-transition-base:0s"></lr-app-rail>
  </section>`);
  const rail = parent.querySelector<LyraAppRail>('lr-app-rail')!;
  const published = () => parseFloat(parent.style.getPropertyValue(token));
  expect(parent.style.getPropertyValue(token)).to.equal('');
  rail.publishFootprint = true;
  rail.railWidth = 272;
  await waitUntil(() => Math.abs(published() - 272) < 2);
  rail.railWidth = 320;
  await waitUntil(() => Math.abs(published() - 320) < 2);
  rail.forceMode = 'icon-only';
  await waitUntil(() => published() < 150 && Math.abs(rail.getBoundingClientRect().width - published()) < 1);
  rail.mobileBreakpoint = '9999px';
  rail.forceMode = 'auto';
  await waitUntil(() => rail.mode === 'mobile' && published() === 0);
  rail.open = true;
  await rail.updateComplete;
  expect(published()).to.equal(0);
  rail.publishFootprint = false;
  await rail.updateComplete;
  expect(parent.style.getPropertyValue(token)).to.equal('');
});

it('restores previous owners and the latest author value across replacement and removal', async () => {
  const scope = await fixture<HTMLElement>(html`<section style="display:flex">
    <lr-app-rail force-mode="full" publish-footprint></lr-app-rail>
  </section>`);
  const first = scope.querySelector<LyraAppRail>('lr-app-rail')!;
  await waitUntil(() => parseFloat(scope.style.getPropertyValue(token)) > 0);
  const oldWidth = scope.style.getPropertyValue(token);
  const second = document.createElement('lr-app-rail');
  second.forceMode = 'icon-only';
  second.publishFootprint = true;
  scope.append(second);
  await waitUntil(() => parseFloat(scope.style.getPropertyValue(token)) < parseFloat(oldWidth));
  second.remove();
  expect(scope.style.getPropertyValue(token)).to.equal(oldWidth);
  scope.style.setProperty(token, '17px', 'important');
  first.remove();
  expect(scope.style.getPropertyValue(token)).to.equal('17px');
  expect(scope.style.getPropertyPriority(token)).to.equal('important');
});

it('publishes direct shadow children to their shadow host and releases that scope when moved', async () => {
  const outer = await fixture<HTMLElement>(html`<section><div></div></section>`);
  const host = outer.querySelector('div')!;
  const shadow = host.attachShadow({ mode: 'open' });
  const rail = document.createElement('lr-app-rail');
  rail.publishFootprint = true;
  shadow.append(rail);
  await waitUntil(() => host.style.getPropertyValue(token) !== '');
  outer.append(rail);
  await waitUntil(() => outer.style.getPropertyValue(token) !== '');
  expect(host.style.getPropertyValue(token)).to.equal('');
});
