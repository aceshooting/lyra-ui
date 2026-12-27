import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { expectLocaleFallback } from '../../../test/expected-locale-fallbacks.js';
import { CatalogPickerController } from '../../internal/catalog-picker.js';
import type { LyraCombobox } from './combobox/combobox.class.js';
import '../lr-country-picker.js';
import '../lr-currency-picker.js';
import '../lr-time-zone-picker.js';

expectLocaleFallback('tr', ['select', 'clear', 'noMatches', 'comboboxOptionsCount', 'loading', 'moreOptions', 'fieldRequired', 'listbox', 'options']);

interface SearchablePicker extends HTMLElement {
  searchable: boolean;
  readonly input: HTMLInputElement | null;
  readonly updateComplete: Promise<boolean>;
}

async function search(tag: string, lang: string, query: string): Promise<string[]> {
  const scope = await fixture<HTMLElement>(html`<div lang=${lang}></div>`);
  const picker = document.createElement(tag) as SearchablePicker;
  picker.setAttribute('aria-label', tag);
  picker.searchable = true;
  scope.append(picker);
  await waitUntil(() => picker.input !== null, 'the filter field is there');
  const combobox = picker.shadowRoot!.querySelector<LyraCombobox>('lr-combobox')!;
  combobox.open = true;
  await combobox.updateComplete;
  picker.input!.value = query;
  picker.input!.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true, data: query }));
  await picker.updateComplete;
  await combobox.updateComplete;
  return [...combobox.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')].map((row) => row.dataset['value'] ?? '');
}

describe('catalog pickers in Turkish', () => {
  for (const [tag, query, code] of [
    ['lr-time-zone-picker', 'istanbul', 'Europe/Istanbul'],
    ['lr-time-zone-picker', 'Istanbul', 'Europe/Istanbul'],
    ['lr-currency-picker', 'inr', 'INR'],
    ['lr-currency-picker', 'usd', 'USD'],
    ['lr-country-picker', 'iq', 'IQ'],
  ] as const) {
    it(`<${tag}> finds ${code} for "${query}"`, async () => {
      expect(await search(tag, 'tr', query)).to.include(code);
    });
  }

  it('finds model identifiers written with a capital I', () => {
    const host = document.createElement('div') as never;
    const picker = new CatalogPickerController<{ id: string; label: string }>(host, {
      catalog: () => [{ id: 'GPT-IMAGE', label: 'Görsel' }, { id: 'text', label: 'Metin' }],
      allowCustom: () => true,
      isReadonly: () => false,
      locale: () => 'tr',
      searchableFields: (entry) => [entry.id, entry.label],
      emitInput: () => {}, emitChange: () => {}, onValueChange: () => {}, onDefaultValueChange: () => {}, onStateChange: () => {},
    });
    picker.setQuery('image');
    expect(picker.filteredEntries.map((entry) => entry.id)).to.deep.equal(['GPT-IMAGE']);
  });
});
