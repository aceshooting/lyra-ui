import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';

interface Item { id: string; value: unknown }
const columns: TableColumn<Item>[] = [{ key: 'value', label: 'Value', sortable: true, cell: row => row.id, sortValue: row => row.value as string }];
const early = new Date(Date.UTC(2020, 0, 1)), late = new Date(Date.UTC(2024, 0, 1));

async function order(values: Record<string, unknown>, direction: 'asc' | 'desc'): Promise<string[]> {
  const rows = Object.entries(values).map(([id, value]) => ({ id, value }));
  const el = await fixture<LyraTable<Item>>(html`<lr-table aria-label="Mixed" .columns=${columns} .rowKey=${(row: Item) => row.id} .rows=${rows}
    sort-key="value" sort-dir=${direction}></lr-table>`);
  await el.updateComplete;
  return [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')].map(row => row.textContent!.trim());
}

it('orders each kind by its own value in a column that mixes kinds, with missing values last', async () => {
  expect(await order({ ten: 10, nine: 9, none: null, word: 'b', again: 10 }, 'asc')).to.deep.equal(['nine', 'ten', 'again', 'word', 'none']);
  expect(await order({ nine: 9, ten: 10, none: null, gone: undefined, word: 'b' }, 'desc')).to.deep.equal(['word', 'ten', 'nine', 'none', 'gone']);
});

it('compares big integers and dates exactly inside a mixed column', async () => {
  expect(await order({ big: 9007199254740993n, less: 9007199254740992n, same: 9007199254740993n, word: 'z' }, 'asc'))
    .to.deep.equal(['less', 'big', 'same', 'word']);
  const dates = await order({ late, early, same: new Date(late.getTime()), word: 'zzz' }, 'asc');
  expect(dates.indexOf('early')).to.be.lessThan(dates.indexOf('late'));
  expect(dates.indexOf('late')).to.be.lessThan(dates.indexOf('same'));
});
