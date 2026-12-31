import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-document-library.js';
import type { LyraDocumentLibrary } from './document-library.class.js';

it('registers cell tags statically and defers only the tag facet combobox until tags appear', async () => {
  const library = await fixture<LyraDocumentLibrary>(html`<lr-document-library></lr-document-library>`);
  for (const tagName of ['lr-table', 'lr-input', 'lr-checkbox', 'lr-file-icon', 'lr-chip', 'lr-chip-group']) {
    expect(customElements.get(tagName) !== undefined, `${tagName} registers statically`).to.equal(true);
  }
  expect(customElements.get('lr-combobox') === undefined, 'lr-combobox stays undefined initially').to.equal(true);

  library.documents = [{ id: 'a', name: 'Untagged.pdf', mimeType: 'application/pdf' }];
  await library.updateComplete;
  const tableRoot = library.shadowRoot!.querySelector('[part="table"]')!.shadowRoot!;
  const Checkbox = customElements.get('lr-checkbox')!;
  const FileIcon = customElements.get('lr-file-icon')!;
  expect(tableRoot.querySelector('lr-checkbox') instanceof Checkbox).to.equal(true);
  expect(tableRoot.querySelector('lr-file-icon') instanceof FileIcon).to.equal(true);
  expect(customElements.get('lr-combobox') === undefined, 'lr-combobox stays undefined without tags').to.equal(true);

  library.documents = [{ id: 'b', name: 'Tagged.pdf', mimeType: 'application/pdf', tags: ['ops'], freshness: 'fresh' }];
  await library.updateComplete;
  const facet = library.shadowRoot!.querySelector('[part="tag-filter"]');
  const Combobox = customElements.get('lr-combobox')!;
  const Chip = customElements.get('lr-chip')!;
  const ChipGroup = customElements.get('lr-chip-group')!;
  expect(Boolean(Combobox && facet instanceof Combobox)).to.equal(true);
  expect(tableRoot.querySelector('lr-chip') instanceof Chip).to.equal(true);
  expect(tableRoot.querySelector('lr-chip-group') instanceof ChipGroup).to.equal(true);
});
