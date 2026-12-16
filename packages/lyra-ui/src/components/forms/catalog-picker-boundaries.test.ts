import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraCountryPicker } from './country-picker/country-picker.class.js';
import type { LyraSelect } from './select/select.class.js';
import '../lr-country-picker.js';
import '../lr-checkbox.js';
import '../lr-details.js';

const select = (picker: LyraCountryPicker) => picker.shadowRoot!.querySelector<LyraSelect<false>>('lr-select')!;

async function mount(content = html``): Promise<LyraCountryPicker> {
  const picker = await fixture<LyraCountryPicker>(html`<lr-country-picker label="Country" lang="en" .countries=${['LU', 'FR']} value="LU">${content}</lr-country-picker>`);
  await picker.updateComplete;
  await select(picker).updateComplete;
  return picker;
}

it('leaves the events of controls in its hint slot to their own listeners', async () => {
  const picker = await mount(html`<div slot="hint"><lr-details summary="Why?">Shipping rules</lr-details><lr-checkbox>Remember</lr-checkbox></div>`);
  const seen: string[] = [];
  for (const type of ['lr-show', 'lr-change-request', 'lr-change']) {
    picker.addEventListener(type, event => seen.push(`${type}:${(event.target as Element).localName}`));
  }
  picker.querySelector('lr-details')!.open = true;
  await waitUntil(() => seen.includes('lr-show:lr-details'));
  picker.querySelector('lr-checkbox')!.click();
  await waitUntil(() => seen.includes('lr-change:lr-checkbox'));
  expect(picker.value).to.equal('LU');
  // Opening the hint's disclosure is not opening the picker, so its options stay unmounted.
  expect(select(picker).querySelectorAll('lr-option')).to.have.length(1);
});

it('returns to the inherited positioning when an explicit strategy is cleared', async () => {
  const picker = await mount();
  const inherited = select(picker).positioningStrategy;
  picker.positioningStrategy = 'fixed';
  await picker.updateComplete;
  expect(select(picker).positioningStrategy).to.equal('fixed');
  picker.positioningStrategy = undefined;
  await picker.updateComplete;
  expect(select(picker).positioningStrategy ?? 'absolute').to.equal(inherited ?? 'absolute');
});

it('keeps its value in a document without a window and opens again on return', async () => {
  const picker = await mount();
  const home = picker.parentElement!;
  const windowless = document.implementation.createHTMLDocument('Windowless');
  windowless.body.append(windowless.adoptNode(picker));
  picker.value = 'FR';
  await picker.updateComplete;
  expect(picker.value).to.equal('FR');
  home.append(document.adoptNode(picker));
  await picker.updateComplete;
  picker.click();
  await waitUntil(() => select(picker).querySelectorAll('lr-option').length === 2);
  expect(select(picker).value).to.equal('FR');
});
