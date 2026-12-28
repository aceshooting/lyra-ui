import { expect, html } from '@open-wc/testing';
import { dataGrid } from '../../../../test/data-grid.js';
import type { LyraDataGrid } from '../../lr-data-grid.js';
import { parseTsv, serializeTsv } from './data-grid-clipboard.js';
import { aggregateValues } from './data-grid-grouping.js';
import type { DataGridColumn } from './data-grid-types.js';

interface Item { id: number; alt: number; x: unknown }
const items = (): Item[] => [{ id: 1, alt: 2, x: 'A' }, { id: 2, alt: 1, x: 'B' }];
const COLUMNS: DataGridColumn<Item>[] = [{ field: 'x', label: 'X' }];
const grid = (columns = COLUMNS, data = items()): Promise<LyraDataGrid<Item>> => dataGrid<Item>(html`<lr-data-grid label="Items" row-key="id"
  editable cell-selection .columns=${columns} .data=${data}></lr-data-grid>`);
const values = (el: LyraDataGrid<Item>): unknown[] => el.data.map(row => row.x);
const editor = <T extends HTMLElement>(el: LyraDataGrid<Item>): T => el.shadowRoot!.querySelector<T>('[part="cell-editor"]')!;
const cell = (el: LyraDataGrid<Item>, row = 0): HTMLElement =>
  el.shadowRoot!.querySelector<HTMLElement>(`[role="gridcell"][data-row-position="${row}"][data-column-id="x"]`)!;
async function edit(el: LyraDataGrid<Item>, key: number, text: string): Promise<void> {
  expect(el.startEditing(key, 'x')).to.equal(true);
  await el.updateComplete;
  const control = editor<HTMLInputElement>(el);
  control.value = text;
  control.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('lr-data-grid keeps edits on their own rows', () => {
  it('neither undoes nor commits into the row that got the key after rowKey changed', async () => {
    const el = await grid();
    await edit(el, 1, 'B');
    expect(el.stopEditing()).to.equal(true);
    await el.updateComplete;
    el.rowKey = 'alt';
    await el.updateComplete;
    expect(el.undo()).to.equal(false);
    expect(values(el)).to.deep.equal(['B', 'B']);

    for (const settle of [false, true]) {
      await edit(el, 1, 'draft');
      el.rowKey = el.rowKey === 'alt' ? 'id' : 'alt';
      if (settle) await el.updateComplete;
      el.stopEditing();
      expect(values(el), `settled: ${settle}`).to.deep.equal(['B', 'B']);
      expect(el.editingCell).to.equal(null);
      await el.updateComplete;
    }
  });

  it('never transfers a draft or undo to a duplicate hidden by the original rowKey', async () => {
    for (const settle of [false, true]) {
      const el = await grid(COLUMNS, [{ id: 1, alt: 2, x: 'A' }, { id: 1, alt: 1, x: 'B' }]);
      await edit(el, 1, 'B');
      expect(el.stopEditing()).to.equal(true);
      await el.updateComplete;
      expect(el.canUndo).to.equal(true);
      await edit(el, 1, 'draft');
      el.rowKey = 'alt';
      if (settle) {
        await el.updateComplete;
        expect(el.editingCell).to.equal(null);
      }
      el.stopEditing();
      expect(values(el)).to.deep.equal(['B', 'B']);
      expect(el.undo()).to.equal(false);
      expect(values(el)).to.deep.equal(['B', 'B']);
    }
  });

  it('keeps history and an open editor when an equal rowKey function replaces the last one', async () => {
    const el = await grid();
    el.rowKey = row => row.id;
    await el.updateComplete;
    await edit(el, 1, 'C');
    el.rowKey = row => row.id;
    await el.updateComplete;
    expect(el.editingCell?.rowKey).to.equal(1);
    expect(el.stopEditing()).to.equal(true);
    expect(values(el)).to.deep.equal(['C', 'B']);
    el.rowKey = row => row.id;
    expect(el.undo()).to.equal(true);
    expect(values(el)).to.deep.equal(['A', 'B']);
  });

  it('activates the row that was on screen when a listener replaces the rows during the event', async () => {
    const cases: [string, (el: LyraDataGrid<Item>) => void, unknown[]][] = [
      ['replaced', el => { el.data = [{ id: 7, alt: 7, x: 'new' }]; }, []],
      ['moved', el => { el.data = [...el.data].reverse(); }, ['A', 'A', 'A']],
      ['new keys', el => { el.rowKey = 'alt'; }, []],
    ];
    for (const [name, write, expected] of cases) {
      const el = await grid();
      const seen: unknown[] = [];
      el.addEventListener('lr-cell-click', event => seen.push(event.detail.value));
      el.addEventListener('lr-cell-contextmenu', event => seen.push(event.detail.value));
      for (const type of ['click', 'contextmenu']) {
        el.addEventListener(type, () => write(el), { capture: true, once: true });
        cell(el).dispatchEvent(new MouseEvent(type, { bubbles: true, composed: true, cancelable: true }));
        if (type === 'click') { el.data = items(); el.rowKey = 'id'; }
        await el.updateComplete;
      }
      el.data = items();
      el.rowKey = 'id';
      await el.updateComplete;
      el.addEventListener('dblclick', () => write(el), { capture: true, once: true });
      cell(el).dispatchEvent(new MouseEvent('dblclick', { bubbles: true, composed: true }));
      if (el.editingCell) seen.push(el.data.find(row => row.id === el.editingCell!.rowKey)?.x);
      expect(seen, name).to.deep.equal(expected);
    }
  });
});

const numeric = { value: 1, label: 'Numeric' };
const textChoice = { value: '1', label: 'Text' };
const other = { value: 'other', label: 'Other' };
const selectColumn: DataGridColumn<Item> = {
  field: 'x', label: 'X', editor: 'select', editorOptions: [numeric, textChoice, other],
};

it('never substitutes a same-text option if a listener reorders or removes the chosen option', async () => {
  for (const [editorOptions, expected] of [[[textChoice, numeric, other], '1'], [[numeric, other], 'other']] as const) {
    const el = await grid([selectColumn], [{ id: 1, alt: 1, x: 'other' }]);
    expect(el.startEditing(1, 'x')).to.equal(true);
    await el.updateComplete;
    const select = editor<HTMLSelectElement>(el);
    select.selectedIndex = [...select.options].findIndex(option => option.textContent === 'Text');
    el.shadowRoot!.addEventListener('input', () => {
      el.columns = [{ ...selectColumn, editorOptions }];
    }, { capture: true, once: true });
    select.dispatchEvent(new Event('input', { bubbles: true }));
    await el.updateComplete;
    if (expected === '1') expect(editor<HTMLSelectElement>(el).selectedOptions[0]!.textContent).to.equal('Text');
    expect(el.stopEditing()).to.equal(true);
    expect(values(el)).to.deep.equal([expected]);
  }
});

it('tells select options with the same text apart, and leaves an untouched value alone', async () => {
  const pick = async (el: LyraDataGrid<Item>, label: string | null): Promise<string> => {
    el.startEditing(1, 'x');
    await el.updateComplete;
    const select = editor<HTMLSelectElement>(el);
    const shown = select.selectedOptions[0]!.textContent!;
    if (label !== null) {
      select.selectedIndex = [...select.options].findIndex(option => option.textContent === label);
      select.dispatchEvent(new Event('input', { bubbles: true }));
      await el.updateComplete;
      expect(select.selectedOptions[0]!.textContent).to.equal(label);
    }
    expect(el.stopEditing()).to.equal(true);
    await el.updateComplete;
    return shown;
  };
  const el = await grid([selectColumn], [{ id: 1, alt: 1, x: '1' }]);
  let edits = 0;
  el.addEventListener('lr-cell-edit', () => { edits += 1; });
  expect(await pick(el, null)).to.equal('Text');
  expect(edits).to.equal(0);
  for (const [label, value] of [['Numeric', 1], ['Text', '1'], ['Other', 'other'], ['Text', '1']] as const) {
    await pick(el, label);
    expect(values(el), label).to.deep.equal([value]);
  }
  el.columns = [{ ...selectColumn, parseValue: text => `parsed ${text}` }];
  await el.updateComplete;
  await pick(el, 'Other');
  expect(values(el), 'a column parser still gets the text').to.deep.equal(['parsed other']);
});

it('copies an empty last cell so that a paste writes it', async () => {
  for (const rows of [[['X'], ['']], [['']], [[''], ['']]]) expect(parseTsv(serializeTsv(rows))).to.deep.equal(rows);
  const el = await grid(COLUMNS, [{ id: 1, alt: 1, x: 'old' }, { id: 2, alt: 2, x: 'old' }]);
  el.cellRange = { anchor: { rowKey: 1, columnId: 'x' }, focus: { rowKey: 2, columnId: 'x' } };
  await el.updateComplete;
  expect(el.pasteText(serializeTsv([['X'], ['']]))).to.equal(2);
  expect(values(el)).to.deep.equal(['X', '']);
});

it('adds large and small amounts without collecting rounding errors', () => {
  const big = 9_000_000_000_000_000;
  const cases: [number[], number][] = [
    [[big, 1, -big], 1],
    [[1, big, -big, 1], 2],
    [Array.from({ length: 10 }, () => 0.1), 1],
    [[1e308, 1e308, -1e308], 1e308],
    [[0, -0], 0],
  ];
  for (const [input, sum] of cases) {
    expect(aggregateValues('sum', [], input), `sum of ${input.join()}`).to.equal(sum);
    expect(aggregateValues('mean', [], input), `mean of ${input.join()}`).to.be.closeTo(sum / input.length, Math.abs(sum) * 1e-15);
  }
});
