import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-library.js';
import type { LyraDocumentLibrary } from './document-library.class.js';

it('registers facet and table-cell children lazily only as matching documents appear', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
  expect(Boolean(customElements.get('lr-table'))).to.equal(true);
  expect(Boolean(customElements.get('lr-combobox'))).to.equal(false);
  expect(Boolean(customElements.get('lr-checkbox'))).to.equal(false);
  expect(Boolean(customElements.get('lr-file-icon'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip-group'))).to.equal(false);

  library.documents = [{ id: 'a', name: 'Untagged.pdf', mimeType: 'application/pdf' }];
  await library.updateComplete;
  const tableRoot = library.shadowRoot!.querySelector('[part="table"]')!.shadowRoot!;
  const Checkbox = customElements.get('lr-checkbox');
  const FileIcon = customElements.get('lr-file-icon');
  expect(Boolean(Checkbox && tableRoot.querySelector('lr-checkbox') instanceof Checkbox)).to.equal(true);
  expect(Boolean(FileIcon && tableRoot.querySelector('lr-file-icon') instanceof FileIcon)).to.equal(true);
  expect(Boolean(customElements.get('lr-combobox'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip-group'))).to.equal(false);

  library.documents = [{ id: 'b', name: 'Tagged.pdf', mimeType: 'application/pdf', tags: ['ops'], freshness: 'fresh' }];
  await library.updateComplete;
  const facet = library.shadowRoot!.querySelector('[part="tag-filter"]');
  const Combobox = customElements.get('lr-combobox');
  const Chip = customElements.get('lr-chip');
  const ChipGroup = customElements.get('lr-chip-group');
  expect(Boolean(Combobox && facet instanceof Combobox)).to.equal(true);
  expect(Boolean(Chip && tableRoot.querySelector('lr-chip') instanceof Chip)).to.equal(true);
  expect(Boolean(ChipGroup && tableRoot.querySelector('lr-chip-group') instanceof ChipGroup)).to.equal(true);
});
