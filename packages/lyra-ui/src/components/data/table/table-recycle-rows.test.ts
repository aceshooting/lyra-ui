import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';
import { installTableTestHooks } from '../../../../test/table.js';
installTableTestHooks();

interface Row {
  id: string;
  name: string;
}

const data: Row[] = Array.from({ length: 30 }, (_, index) => ({ id: `r${index}`, name: `Row ${index}` }));

async function table(recycle: boolean): Promise<LyraTable<Row>> {
  return fixture<LyraTable<Row>>(html`<lr-table
    ?recycle-rows=${recycle} selection-mode="multiple" expansion-mode="multiple" page-size="10"
    .columns=${[{ key: 'name', label: 'Name', cell: (row: Row) => html`<b title=${row.id}>${row.name}</b>` }]}
    .rowKey=${(row: Row) => row.id} .expandedContent=${(row: Row) => html`<p>Detail ${row.id}</p>`} .rows=${data}
  ></lr-table>`);
}

const rows = (el: LyraTable<Row>): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
const shown = (el: LyraTable<Row>): string[] => rows(el).map((row) => row.querySelector('b')!.textContent!);
const names = (from: number): string[] => data.slice(from, from + 10).map(({ name }) => name);

async function secondPage(el: LyraTable<Row>): Promise<void> {
  el.page = 2;
  await el.updateComplete;
}

it('creates new row elements for a new page unless recycle-rows is set', async () => {
  const el = await table(false);
  expect(el.recycleRows).to.equal(false);
  const before = new Set(rows(el));
  await secondPage(el);
  expect(shown(el)).to.deep.equal(names(10));
  expect(rows(el).some((row) => before.has(row))).to.equal(false);
});

it('shows the new page in the row elements of the page it replaces with recycle-rows', async () => {
  const el = await table(true);
  const before = rows(el);
  await secondPage(el);
  expect(shown(el)).to.deep.equal(names(10));
  expect(rows(el).every((row, index) => row === before[index])).to.equal(true);
  expect(rows(el)[0]!.querySelector('b')!.title).to.equal('r10');
  await expect(el).to.be.accessible();
});

it('does not carry expansion or selection over to the row that takes the elements', async () => {
  const el = await table(true);
  el.expandedRowKeys = new Set(['r0']);
  el.selectedRowKeys = new Set(['r1']);
  await el.updateComplete;
  expect(el.shadowRoot!.textContent).to.include('Detail r0');
  await secondPage(el);
  expect(shown(el)).to.deep.equal(names(10));
  expect(el.shadowRoot!.textContent).to.not.include('Detail r');
  expect(rows(el).filter((row) => row.getAttribute('aria-selected') === 'true').length).to.equal(0);
  el.page = 1;
  await el.updateComplete;
  expect(rows(el).findIndex((row) => row.getAttribute('aria-selected') === 'true')).to.equal(1);
  expect(el.shadowRoot!.textContent).to.include('Detail r0');
});
