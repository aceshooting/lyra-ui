import { expect, html } from '@open-wc/testing';
import { dataGrid } from '../../../../test/data-grid.js';
import { sortRowIndices } from './data-grid-processing.js';
import type { DataGridColumn } from './data-grid-types.js';

const COUNT = 2000;

it('reads the keys of the mounted rows only when an editable grid is sorted and filtered', async () => {
  let keyReads = 0;
  const data = Array.from({ length: COUNT }, (_, index) => ({
    get id() { keyReads += 1; return `row-${index}`; },
    name: `Name ${index}`,
    score: (index * 37) % COUNT,
  }));
  const el = await dataGrid<(typeof data)[number]>(html`<lr-data-grid
    label="Scores" editable selectable="multiple" row-key="id"
    style="display: block; block-size: 300px; --max-height: 300px"
    .columns=${[{ field: 'name', label: 'Name' }, { field: 'score', label: 'Score' }]}
    .data=${data}
  ></lr-data-grid>`);
  const mounted = (): string[] => [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"][data-visible-index]')]
    .sort((left, right) => Number(left.dataset['visibleIndex']) - Number(right.dataset['visibleIndex']))
    .map((row) => row.querySelector('[data-column-id="score"]')!.textContent!.trim());
  expect(mounted().length).to.be.within(1, 100);
  keyReads = 0;
  el.sort = [{ id: 'score', desc: true }];
  await el.updateComplete;
  expect(mounted().slice(0, 3)).to.deep.equal(['1999', '1998', '1997']);
  el.filters = [{ id: 'name', value: 'Name 1' }];
  await el.updateComplete;
  expect(keyReads).to.be.below(COUNT / 2);
  expect(el.shadowRoot!.querySelector<HTMLInputElement>('[part="select-all-checkbox"]')!.disabled).to.equal(false);
});

it('orders several plain columns exactly as the general comparison does', () => {
  const rows = Array.from({ length: 700 }, (_, index) => ({
    region: ['EMEA', 'amer', 'AMER', 'apac'][(index * 7) % 4]!,
    rate: ((index * 53) % 40) / 4 - 5,
    name: `Node ${(index * 31) % 90}`,
    mixed: index % 9 === 0 ? undefined : index % 50,
  }));
  type Row = (typeof rows)[number];
  const fields = ['region', 'rate', 'name', 'mixed'] as const;
  const plain: DataGridColumn<Row>[] = fields.map((field) => ({ field }));
  const general: DataGridColumn<Row>[] = fields.map((field) => ({ id: field, value: (row) => row[field] }));
  for (const sorting of [
    [{ id: 'region', desc: false }, { id: 'rate', desc: true }],
    [{ id: 'name', desc: true }, { id: 'region', desc: true }, { id: 'rate', desc: false }],
    [{ id: 'mixed', desc: true }, { id: 'region', desc: false }],
    [{ id: 'region', desc: true }, { id: 'mixed', desc: false }],
  ]) {
    expect([...sortRowIndices(rows, undefined, plain, sorting, 'en')])
      .to.deep.equal([...sortRowIndices(rows, undefined, general, sorting, 'en')]);
  }
});
