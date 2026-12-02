import { expect, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { dataGrid } from '../../../../test/data-grid.js';
import type { DataGridColumn } from './data-grid-types.js';

interface Row { id: number; name: string }

async function settle(element: { updateComplete: Promise<boolean> }): Promise<void> {
  for (let index = 0; index < 3; index += 1) { await element.updateComplete; await nextFrame(); }
}

it('keeps windowing columns by the real scroll position when the body reports unusable layout extents', async () => {
  const rows: Row[] = Array.from({ length: 40 }, (_, id) => ({ id, name: `Row ${id}` }));
  const columns: DataGridColumn<Row>[] = Array.from({ length: 200 }, (_, id) => ({ id: `c${id}`, width: 120, value: (row: Row) => row.id }));
  const grid = await dataGrid<Row>(html`<lr-data-grid label="Wide" style="width:600px" .columns=${columns} .data=${rows}></lr-data-grid>`);
  await settle(grid);
  const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  const header = (id: string) => grid.shadowRoot!.querySelector(`[part="header-cell"][data-column-id="${id}"]`) !== null;
  expect(header('c100')).to.equal(false);
  Object.defineProperty(body, 'scrollWidth', { configurable: true, get: () => Number.NaN });
  try {
    body.scrollLeft = 12_000;
    body.dispatchEvent(new Event('scroll'));
    await settle(grid);
    await waitUntil(() => header('c100'), 'the column window follows the scroll offset');
  } finally {
    delete (body as unknown as Record<string, unknown>)['scrollWidth'];
  }
});

it('scrolls a hidden virtualized grid to a row without throwing and lands there once shown', async () => {
  const rows: Row[] = Array.from({ length: 200 }, (_, id) => ({ id, name: `Row ${id}` }));
  const host = document.createElement('div');
  host.hidden = true;
  host.style.cssText = 'block-size:240px';
  document.body.append(host);
  try {
    const grid = await dataGrid<Row>(html`<lr-data-grid label="Hidden" row-key="id" style="block-size:240px"
      .columns=${[{ field: 'name', label: 'Name' }]} .data=${rows}></lr-data-grid>`);
    host.append(grid);
    await settle(grid);
    expect(() => grid.scrollToIndex(120, { align: 'center' })).not.to.throw();
    host.hidden = false;
    await settle(grid);
    grid.scrollToIndex(120, { align: 'start' });
    const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    await waitUntil(() => grid.shadowRoot!.querySelector('[data-virtual-item-key="row:number:120"]') !== null, 'row 120 mounts');
    expect(body.scrollTop).to.be.greaterThan(0);
  } finally {
    host.remove();
  }
});

it('re-measures wrapped rows after the visible set changes underneath a measurement pass', async () => {
  const rows: Row[] = Array.from({ length: 300 }, (_, id) => ({
    id,
    name: id % 3 === 0 ? `Wrapped ${id} ${'word '.repeat(40)}` : `Row ${id}`,
  }));
  const grid = await dataGrid<Row>(html`<lr-data-grid label="Varied" row-key="id" style="block-size:260px;inline-size:220px"
    .columns=${[{ field: 'name', label: 'Name' }]} .data=${rows}></lr-data-grid>`);
  await settle(grid);
  const body = grid.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
  body.scrollTop = 900;
  body.dispatchEvent(new Event('scroll'));
  grid.data = rows.filter((row) => row.id % 2 === 0);
  await settle(grid);
  grid.searchTerm = 'Wrapped';
  await settle(grid);
  const visible = grid.getVisibleRows();
  expect(visible.length).to.be.greaterThan(0);
  expect(visible.every((row) => row.name.startsWith('Wrapped'))).to.equal(true);
  grid.searchTerm = '';
  await settle(grid);
  expect(grid.getVisibleRows().length).to.equal(150);
});

it('retains the expanded object-valued group when sorting changes its first member', async () => {
  const members: Row[] = [
    { id: 3, name: 'Zulu' },
    { id: 7, name: 'Oscar' },
    { id: 1, name: 'Alpha' },
  ];
  const groupedColumns: DataGridColumn<Row>[] = [
    { field: 'name', sortable: true },
    {
      id: 'group',
      value: row => row.id === 7 ? row : members,
    },
  ];
  const grid = await dataGrid<Row>(html`
    <lr-data-grid label="People" .data=${members} .columns=${groupedColumns} .groupBy=${'group'} .rowKey=${'id'}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const groups = () => [...root.querySelectorAll<HTMLElement>('[part="group-row"]')];
  expect(groups().map(group => group.querySelector('[part="group-count"]')!.textContent)).to.deep.equal(['2', '1']);
  groups()[0]!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.click();
  await grid.updateComplete;
  const [expandedKey] = grid.expandedRowKeys;
  expect(expandedKey).to.be.a('string');
  expect(groups().map(row => row.getAttribute('aria-expanded'))).to.deep.equal(['true', 'false']);

  grid.sort = [{ id: 'name', desc: false }];
  await grid.updateComplete;
  expect(grid.expandedRowKeys).to.deep.equal([expandedKey]);
  expect(groups().map(row => row.getAttribute('aria-expanded'))).to.deep.equal(['true', 'false']);
  const names = [...root.querySelectorAll('[data-column-id="name"][role="gridcell"]')].map(cell => cell.textContent?.trim());
  expect(names).to.deep.equal(['Alpha', 'Zulu']);
});

it('emits one search change when a clear button is activated twice before render', async () => {
  const members = [{ id: 1, name: 'Ada' }, { id: 2, name: 'Lin' }];
  const grid = await dataGrid<Row>(html`
    <lr-data-grid label="People" with-search .data=${members} .columns=${[{ field: 'name' }]} .searchTerm=${'Ada'}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const input = root.querySelector<HTMLInputElement>('[part="search"]')!;
  const clear = root.querySelector<HTMLButtonElement>('[part="search-clear"]')!;
  const changes: string[] = [];
  grid.addEventListener('lr-search-change', event => changes.push((event as CustomEvent<{ searchTerm: string }>).detail.searchTerm));

  expect(input.value).to.equal('Ada');
  clear.click();
  clear.click();
  await grid.updateComplete;
  expect(changes).to.deep.equal(['']);
  expect(input.value).to.equal('');
  expect(root.querySelector('[part="search-clear"]') === null).to.equal(true);
  expect(root.activeElement === input).to.equal(true);
});

it('toggles only eligible grouped rows with Space while preserving outside selection', async () => {
  const data = [
    { id: 1, name: 'Ada', team: 'A' },
    { id: 2, name: 'Lin', team: 'A' },
    { id: 3, name: 'Sam', team: 'A' },
    { id: 4, name: 'Kim', team: 'B' },
  ];
  const grid = await dataGrid<(typeof data)[number]>(html`
    <lr-data-grid label="People" selectable row-key="id" group-by="team"
      .data=${data} .columns=${[{ field: 'name' }, { field: 'team' }]}
      .selectableRows=${(row: Row) => row.id !== 2} .selectedRowKeys=${[1, 4]}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const group = root.querySelector<HTMLElement>('[part="group-value"]')!;
  const checkbox = group.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  expect(checkbox.indeterminate).to.equal(true);
  await focusByKeyboard(group);
  await sendKeys({ press: 'Space' });
  await grid.updateComplete;
  expect([...grid.selectedRowKeys].sort()).to.deep.equal([1, 3, 4]);
  expect(checkbox.checked).to.equal(true);
  await sendKeys({ press: 'Space' });
  await grid.updateComplete;
  expect(grid.selectedRowKeys).to.deep.equal([4]);
  expect(checkbox.checked).to.equal(false);
});

it('opens only the selected object group when rows have no explicit identities', async () => {
  const editors = { label: 'Editors' };
  const reviewers = { label: 'Reviewers' };
  const rows = [
    { name: 'Zulu', team: editors },
    { name: 'Oscar', team: reviewers },
    { name: 'Alpha', team: editors },
  ];
  const grid = await dataGrid<(typeof rows)[number]>(html`
    <lr-data-grid label="People" group-by="team" .data=${rows}
      .columns=${[{ field: 'name', sortable: true }, { field: 'team' }]}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const groups = () => [...root.querySelectorAll<HTMLElement>('[part="group-row"]')];
  const expanded = () => groups().map(group => group.getAttribute('aria-expanded'));
  const names = () => [...root.querySelectorAll('[data-column-id="name"][role="gridcell"]')].map(cell => cell.textContent?.trim());
  expect(groups().length).to.equal(2);
  groups()[0]!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.click();
  await grid.updateComplete;
  expect(expanded()).to.deep.equal(['true', 'false']);
  expect(names()).to.deep.equal(['Zulu', 'Alpha']);

  grid.sort = [{ id: 'name', desc: false }];
  await grid.updateComplete;
  expect(expanded()).to.deep.equal(['true', 'false']);
  expect(names()).to.deep.equal(['Alpha', 'Zulu']);
});

it('keeps an expanded parent group usable after its nested grouping column is removed', async () => {
  const rows = [
    { id: 1, name: 'Ada', team: 'Editor', region: 'West' },
    { id: 2, name: 'Lin', team: 'Editor', region: 'East' },
  ];
  type Member = (typeof rows)[number];
  const columns: DataGridColumn<Member>[] = [{ field: 'name' }, { field: 'team' }, { field: 'region' }];
  const grid = await dataGrid<Member>(html`
    <lr-data-grid label="People" row-key="id" .groupBy=${['team', 'region']}
      .data=${rows} .columns=${columns}></lr-data-grid>
  `);
  const root = grid.shadowRoot!;
  const groups = () => [...root.querySelectorAll('[part="group-row"]')];
  groups()[0]!.querySelector<HTMLButtonElement>('[part="expand-button"]')!.click();
  await grid.updateComplete;
  expect(groups().map(group => group.getAttribute('aria-level'))).to.deep.equal(['1', '2', '2']);

  grid.columns = columns.slice(0, 2);
  await grid.updateComplete;
  expect(groups().map(group => group.getAttribute('aria-expanded'))).to.deep.equal(['true']);
  const names = [...root.querySelectorAll('[data-column-id="name"][role="gridcell"]')].map(cell => cell.textContent?.trim());
  expect(names).to.deep.equal(['Ada', 'Lin']);
});
