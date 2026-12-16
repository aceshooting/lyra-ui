import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { defineElement, tag } from '../../internal/prefix.js';
import { LyraCountryPicker } from './country-picker/country-picker.class.js';

// Its own page: the pickers must render before anything registers the compact control.
it('adopts a control that registers late only where the picker is still connected', async () => {
  defineElement('country-picker', LyraCountryPicker);
  expect(customElements.get(tag('select'))).to.equal(undefined);
  const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
  const pickers = [0, 1].map(() => {
    const picker = new LyraCountryPicker();
    picker.countries = ['LU', 'FR'];
    picker.value = 'FR';
    picker.setAttribute('aria-describedby', 'late-control-note');
    wrapper.append(picker);
    return picker;
  });
  const note = Object.assign(document.createElement('p'), { id: 'late-control-note', textContent: 'Billing country' });
  wrapper.append(note);
  await Promise.all(pickers.map(picker => picker.updateComplete));
  const [kept, removed] = pickers as [LyraCountryPicker, LyraCountryPicker];
  removed.remove();
  await import('../lr-select.js');
  await import('../lr-option.js');
  const control = (picker: LyraCountryPicker) => picker.shadowRoot!.querySelector<HTMLElement & { value: string }>('lr-select')!;
  await waitUntil(() => control(kept).value === 'FR');
  kept.click();
  await waitUntil(() => control(kept).querySelectorAll('lr-option').length === 2, 'the upgraded control opens');
  wrapper.append(removed);
  await removed.updateComplete;
  removed.click();
  await waitUntil(() => control(removed).querySelectorAll('lr-option').length === 2, 'a reattached picker works too');
});
