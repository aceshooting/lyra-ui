import { expect, html, waitUntil } from '@open-wc/testing';
import { columns, dataGrid, rows, type Person } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { LyraDataGrid } from './data-grid.class.js';
import type { DataGridColumn } from './data-grid-types.js';

const people = (): Promise<LyraDataGrid<Person>> => dataGrid<Person>(html`<lr-data-grid
  label="People" row-key="id" selectable resizable .columns=${columns} .data=${rows}></lr-data-grid>`);
const header = (grid: LyraDataGrid<Person>, id: string): HTMLElement =>
  grid.shadowRoot!.querySelector<HTMLElement>(`[role="columnheader"][data-column-id="${id}"]`)!;

describe('lr-data-grid untrusted selections', () => {
  it('keeps the rows read before an entry that throws, and none when the length cannot be read', async () => {
    const grid = await people();
    const throwing = [rows[0]!, rows[1]!, rows[2]!];
    Object.defineProperty(throwing, '1', { get() { throw new Error('row unavailable'); } });
    grid.selectedRows = throwing;
    expect(grid.selectedRows.map(row => row.id)).to.deep.equal([1]);
    grid.selectedRows = new Proxy([rows[2]!], { getOwnPropertyDescriptor(target, key) {
      if (key === 'length') throw new Error('length unavailable');
      return Reflect.getOwnPropertyDescriptor(target, key);
    } });
    expect(grid.selectedRows).to.deep.equal([]);
    grid.selectedRows = [rows[2]!];
    expect(grid.selectedRows.map(row => row.id)).to.deep.equal([3]);
  });
});

describe('lr-data-grid selections assigned while one is read', () => {
  it('keeps the selection a row accessor assigned over the one being read', async () => {
    const grid = await people();
    const reentrant = [rows[0]!, rows[1]!];
    Object.defineProperty(reentrant, '1', { get() { grid.selectedRows = [rows[2]!]; return rows[1]; } });
    grid.selectedRows = reentrant;
    expect(grid.selectedRows.map(row => row.id)).to.deep.equal([3]);
  });
});

describe('lr-data-grid interactions with changing columns', () => {
  it('sizes only the columns that are rendered', async () => {
    const grid = await people();
    const sized = (): string[] => Object.keys(grid.getState().widths ?? {});
    grid.columns = [...columns, { field: 'id', label: 'Id' }];
    grid.autoSizeColumns();
    expect(sized().sort()).to.deep.equal(['name', 'score', 'team']);
    const empty = await dataGrid<Person>(html`<lr-data-grid label="Empty" .columns=${[]} .data=${rows}></lr-data-grid>`);
    expect(() => empty.autoSizeColumns()).not.to.throw();
    expect(Object.keys(empty.getState().widths ?? {})).to.deep.equal([]);
  });

  it('returns focus to the grid when a focused filter panel or column menu is withdrawn', async () => {
    const grid = await people();
    grid.withColumnMenu = true;
    await grid.updateComplete;
    for (const [part, withdraw] of [
      ['filter-button', () => { grid.columns = columns.map(column => ({ ...column, filterable: false })); }],
      ['column-menu-button', () => { grid.withColumnMenu = false; }],
    ] as const) {
      const button = header(grid, 'team').querySelector<HTMLButtonElement>(`[part="${part}"]`)!;
      await focusByKeyboard(button);
      button.click();
      await grid.updateComplete;
      await waitUntil(() => button.getAttribute('aria-expanded') === 'true', `${part} opens`);
      button.focus();
      withdraw();
      await waitUntil(() => grid.shadowRoot!.activeElement?.getAttribute('role') === 'columnheader', `${part} focus returns`);
    }
  });

  it('proposes no width for a modified arrow key and none for a resize that never moved', async () => {
    const grid = await people();
    const proposals: number[] = [];
    grid.addEventListener('lr-column-resize-request', event => { proposals.push(event.detail.width); });
    const handle = header(grid, 'name').querySelector<HTMLElement>('[part="resize-handle"]')!;
    const press = (init: KeyboardEventInit): boolean => handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true, ...init }));
    press({ ctrlKey: true });
    expect(proposals).to.deep.equal([]);
    press({});
    expect(proposals).to.have.length(1);
    const pointer = (type: string, clientX: number): void => {
      handle.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, pointerId: 7, button: 0, buttons: type === 'pointerdown' ? 1 : 0, clientX }));
    };
    await grid.updateComplete;
    const before = { ...grid.getState().widths };
    pointer('pointerdown', 100);
    pointer('pointercancel', 100);
    expect(grid.getState().widths).to.deep.equal(before);
    pointer('pointerdown', 100);
    pointer('pointermove', 160);
    expect(grid.getState().widths).not.to.deep.equal(before);
    pointer('pointercancel', 160);
    await grid.updateComplete;
    expect(grid.getState().widths).to.deep.equal(before);
    expect(proposals).to.have.length(1);
  });

  it('leaves activation inside a nested grid to that grid', async () => {
    const nested: DataGridColumn<Person>[] = [{ id: 'nested', label: 'Nested', value: row => row.id, formatter: () =>
      html`<lr-data-grid label="Inner" row-key="id" .columns=${[columns[0]]} .data=${[rows[0]]}></lr-data-grid>` }, columns[1]!];
    const grid = await dataGrid<Person>(html`<lr-data-grid label="Outer" row-key="id" .columns=${nested} .data=${[rows[1]!]}></lr-data-grid>`);
    const inner = grid.shadowRoot!.querySelector<LyraDataGrid<Person>>('lr-data-grid')!;
    await inner.updateComplete;
    await waitUntil(() => inner.shadowRoot!.querySelector('[data-row-position][data-column-id]') !== null);
    const outerClicks: unknown[] = [], innerClicks: unknown[] = [];
    grid.addEventListener('lr-cell-click', event => { if (event.detail.row === rows[1]) outerClicks.push(event.detail.row); });
    inner.addEventListener('lr-cell-click', event => { innerClicks.push(event.detail.row); });
    inner.shadowRoot!.querySelector<HTMLElement>('[data-row-position][data-column-id]')!.click();
    expect(innerClicks).to.have.length(1);
    expect(outerClicks).to.have.length(0);
    grid.shadowRoot!.querySelector<HTMLElement>('[data-row-position][data-column-id="team"]')!.click();
    expect(outerClicks).to.have.length(1);
  });
});
