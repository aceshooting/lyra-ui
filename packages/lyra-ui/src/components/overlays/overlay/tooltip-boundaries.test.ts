import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraTooltip } from './tooltip.class.js';
import '../../lr-tooltip.js';

const popup = (el: LyraTooltip) => el.shadowRoot!.querySelector<HTMLElement>('[part~="popup"]')!;

it('closes an initially open actionable tooltip with Escape', async () => {
  const el = await fixture<LyraTooltip>(html`<lr-tooltip open manual>
    <button slot="trigger">Help</button><button>Content action</button></lr-tooltip>`);
  await waitUntil(() => popup(el).getAttribute('role') === 'dialog', 'actionable content makes the popup a dialog');
  await waitUntil(() => !popup(el).hasAttribute('data-hidden'));
  await sendKeys({ press: 'Escape' });
  await waitUntil(() => !el.open);
});

it('keeps a manual tooltip open while the pointer crosses its bubble', async () => {
  const el = await fixture<LyraTooltip>(html`<lr-tooltip open manual><button slot="trigger">Help</button>Plain help</lr-tooltip>`);
  await waitUntil(() => !popup(el).hasAttribute('data-hidden'));
  for (const type of ['mouseenter', 'mouseleave']) popup(el).dispatchEvent(new MouseEvent(type));
  await el.updateComplete;
  expect(el.open).to.equal(true);
});

it('keeps a click-opened tooltip open when the pointer leaves its bubble', async () => {
  const el = await fixture<LyraTooltip>(html`<lr-tooltip trigger="click" hide-delay="0"><button slot="trigger">Help</button>Plain help</lr-tooltip>`);
  el.querySelector('button')!.click();
  await waitUntil(() => el.open && !popup(el).hasAttribute('data-hidden'));
  popup(el).dispatchEvent(new MouseEvent('mouseenter'));
  popup(el).dispatchEvent(new MouseEvent('mouseleave'));
  // wait-reason: negative assertion, a click-opened tooltip must outlive the zero hide delay
  await new Promise(resolve => setTimeout(resolve, 50));
  expect(el.open).to.equal(true);
});

it('keeps an image-map link actionable when the rest of the content exceeds the text budget', async () => {
  const wrapper = await fixture<HTMLDivElement>(html`<div>
    <img usemap="#tooltip-boundary-map" alt="Plan" width="32" height="32" src="data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==">
    <lr-tooltip manual><button slot="trigger">Help</button></lr-tooltip></div>`);
  const el = wrapper.querySelector('lr-tooltip')!;
  const map = document.createElement('map');
  map.name = 'tooltip-boundary-map';
  // More nodes than one text inspection reads, ahead of the map's only link.
  for (let index = 0; index < 4200; index += 1) map.append(document.createElement('span'));
  const area = Object.assign(document.createElement('area'), { href: '#target', alt: 'Room', shape: 'rect', coords: '0,0,32,32' });
  map.append(area);
  el.append(map);
  el.open = true;
  await waitUntil(() => popup(el).getAttribute('role') === 'dialog', 'the mapped link makes the popup a dialog');
});
