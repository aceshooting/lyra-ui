import { expect, fixture, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import { installTableTestHooks } from '../../../../test/table.js';

installTableTestHooks();

function onRead<Value>(source: readonly Value[], key: string, callback: () => void): readonly Value[] {
  let pending = true;
  const observe = (property: PropertyKey) => {
    if (pending && property === key) {
      pending = false;
      callback();
    }
  };
  return new Proxy(source, {
    get(target, property, receiver) {
      observe(property);
      return Reflect.get(target, property, receiver);
    },
    getOwnPropertyDescriptor(target, property) {
      observe(property);
      return Reflect.getOwnPropertyDescriptor(target, property);
    },
  });
}

function bodyText(table: LyraTable<number>): string[] {
  return Array.from(table.shadowRoot!.querySelectorAll('tbody td'), (cell) => cell.textContent!.trim());
}

async function mount(): Promise<LyraTable<number>> {
  return fixture<LyraTable<number>>(html`<lr-table caption="Reactive data"></lr-table>`);
}

const valueColumn: TableColumn<number> = { key: 'value', label: 'Value', cell: (row) => row };

it('renders the newest column definitions when reading an earlier collection rebinds the table', async () => {
  const table = await mount();
  table.rows = [7];
  const next = [{ key: 'current', label: 'Current value', cell: (value: number) => value * 10 }];
  table.columns = onRead([{ key: 'retired', label: 'Retired value', cell: (value) => value }], '0', () => {
    table.columns = next;
  });
  await table.updateComplete;
  expect(table.columns.map(({ key }) => key)).to.deep.equal(['current']);
  expect(table.shadowRoot!.querySelector('thead th')?.textContent?.trim()).to.equal('Current value');
  expect(bodyText(table)).to.deep.equal(['70']);
  const retained = table.columns;
  table.columns = next;
  table.columns = retained;
  expect(table.columns === retained).to.equal(true);
});

it('keeps the newest rows, truncation and source identity when reading an earlier collection calls its setter', async () => {
  const table = await mount();
  table.columns = [valueColumn];
  table.maxRows = 1;
  const next = [20, 30, 40];
  table.rows = onRead([9], '0', () => { table.rows = next; });
  await table.updateComplete;
  expect(table.rows).to.deep.equal([20]);
  expect(table.rowsTruncated).to.equal(true);
  expect(bodyText(table)).to.deep.equal(['20']);
  const retained = table.rows;
  table.rows = next;
  table.rows = retained;
  expect(table.rows === retained).to.equal(true);

  table.maxRows = 3;
  await table.updateComplete;
  expect(table.rowsTruncated).to.equal(false);
  expect(bodyText(table)).to.deep.equal(['20', '30', '40']);
});

it('retires a maxRows re-admission when an inspected row supplies a new source', async () => {
  const table = await mount();
  table.columns = [valueColumn];
  table.maxRows = 1;
  const next = [20, 30, 40];
  table.rows = onRead([8, 9], '1', () => { table.rows = next; });
  await table.updateComplete;
  expect(bodyText(table)).to.deep.equal(['8']);

  table.maxRows = 2;
  await table.updateComplete;
  expect(bodyText(table)).to.deep.equal(['20', '30']);
  expect(table.rowsTruncated).to.equal(true);
  table.maxRows = 3;
  await table.updateComplete;
  expect(bodyText(table)).to.deep.equal(['20', '30', '40']);
  expect(table.rowsTruncated).to.equal(false);
});

it('honors a new maxRows published while reading the newly bound source', async () => {
  const table = await mount();
  table.columns = [valueColumn];
  table.maxRows = 1;
  table.rows = onRead([10, 20, 30], '0', () => { table.maxRows = 2; });
  await table.updateComplete;
  expect(table.maxRows).to.equal(2);
  expect(table.rows).to.deep.equal([10, 20]);
  expect(bodyText(table)).to.deep.equal(['10', '20']);
  expect(table.rowsTruncated).to.equal(true);
});
