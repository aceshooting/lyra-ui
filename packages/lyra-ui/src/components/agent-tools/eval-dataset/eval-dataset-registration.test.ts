import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-eval-dataset.js';
import type { LyraEvalDataset } from './eval-dataset.class.js';

it('registers search and tag-filter children lazily when first rendered', async () => {
  const dataset = await fixture<LyraEvalDataset>(html`<lr-eval-dataset
    .examples=${[{ id: 'e1', input: 'hello', expectedOutput: 'world' }]}
  ></lr-eval-dataset>`);
  expect(Boolean(customElements.get('lr-input'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip-group'))).to.equal(false);

  dataset.searchable = true;
  await dataset.updateComplete;
  const field = dataset.shadowRoot!.querySelector('[part="search-input"]');
  const Input = customElements.get('lr-input');
  expect(Boolean(Input && field instanceof Input)).to.equal(true);
  expect(Boolean(customElements.get('lr-chip'))).to.equal(false);
  expect(Boolean(customElements.get('lr-chip-group'))).to.equal(false);

  dataset.examples = [{ id: 'e2', input: 'hi', tags: ['safety'] }];
  await dataset.updateComplete;
  const Chip = customElements.get('lr-chip');
  const ChipGroup = customElements.get('lr-chip-group');
  expect(Boolean(Chip && dataset.shadowRoot!.querySelector('lr-chip') instanceof Chip)).to.equal(true);
  expect(Boolean(ChipGroup && dataset.shadowRoot!.querySelector('lr-chip-group') instanceof ChipGroup)).to.equal(true);
});
