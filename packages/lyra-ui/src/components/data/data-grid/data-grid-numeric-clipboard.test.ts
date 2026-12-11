import { expect, html, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { DataGridColumn } from './data-grid-types.js';
import { dataGrid } from '../../../../test/data-grid.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../../translations/ar/data.js';
import '../../../translations/ar/shared.js';
import '../../../translations/fa/data.js';
import '../../../translations/fa/shared.js';
import '../../../translations/de/data.js';
import '../../../translations/de/shared.js';

interface Item {
  id: number;
  qty: number | null;
  raw: number | string;
  tiny: number;
  choice: number | null;
  label: number | string;
}

const columns: DataGridColumn<Item>[] = [
  { field: 'qty', label: 'Quantity', editor: 'number' },
  { field: 'raw', label: 'Raw' },
  { field: 'tiny', label: 'Tiny', editor: 'number' },
  { field: 'choice', label: 'Size', editor: 'select', editorOptions: [{ value: 1.25, label: 'Small' }] },
  { field: 'label', label: 'Label', formatter: () => '-1.5 units' },
];

for (const [locale, decimal] of [['de-DE', ','], ['ar-EG-u-nu-arab', '.'], ['fa-IR', '.']] as const) {
  it(`copies and cuts spreadsheet numbers in ${locale} and pastes them back into number editors`, async () => {
    const rows = [
      { id: 1, qty: -1234.5, raw: -9876.25, tiny: 1.5e-7, choice: 1.25, label: -1.5 },
      { id: 2, qty: 0, raw: 0, tiny: 0, choice: null, label: 'Destination' },
    ];
    const grid = await dataGrid<Item>(html`<lr-data-grid label="Parts" lang=${locale} row-key="id"
      editable cell-selection .columns=${columns} .data=${rows}></lr-data-grid>`);
    const cell = (position: number) => grid.shadowRoot!.querySelector<HTMLElement>(
      `[role="gridcell"][data-row-position="${position}"][data-column-id="qty"]`,
    )!;
    const expected = [`-1234${decimal}5`, `-9876${decimal}25`, `1${decimal}5e-7`, `1${decimal}25`, "'-1.5 units"];
    await focusByKeyboard(cell(0));
    grid.cellRange = { anchor: { rowKey: 1, columnId: 'qty' }, focus: { rowKey: 1, columnId: 'label' } };
    await grid.updateComplete;
    const copies: string[] = [];
    const clipboard = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true, value: { writeText: async (text: string) => { copies.push(text); } },
    });
    try {
      await sendKeys({ press: `${navigator.platform.includes('Mac') ? 'Meta' : 'Control'}+c` });
      await waitUntil(() => copies.length > 0);
      expect(copies).to.deep.equal([expected.join('\t')]);
    } finally {
      if (clipboard) Object.defineProperty(navigator, 'clipboard', clipboard);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
    for (const type of ['copy', 'cut']) {
      const event = new ClipboardEvent(type, { clipboardData: new DataTransfer(), bubbles: true, cancelable: true, composed: true });
      cell(0).dispatchEvent(event);
      expect(event.clipboardData!.getData('text/plain')).to.equal(expected.join('\t'));
      const table = new DOMParser().parseFromString(event.clipboardData!.getData('text/html'), 'text/html');
      expect([...table.querySelectorAll('td')].map((td) => td.textContent)).to.deep.equal(expected);
    }
    expect(grid.data[0]?.qty).to.equal(null);
    grid.cellRange = null;
    await focusByKeyboard(cell(1));
    expect(grid.pasteText(expected.join('\t'))).to.equal(5);
    expect(grid.data[1]?.qty).to.equal(-1234.5);
    expect(grid.data[1]?.tiny).to.equal(1.5e-7);
    expect(grid.data[1]?.raw).to.equal(`-9876${decimal}25`);
    expect(grid.data[1]?.choice).to.equal(1.25);
    expect(grid.data[1]?.label).to.equal('-1.5 units');
    const nativeText = new Intl.NumberFormat(locale).format(-5432.5);
    expect(grid.pasteText(nativeText)).to.equal(1);
    expect(grid.data[1]?.qty).to.equal(-5432.5);
  });
}

for (const other of [{ value: '1,25', label: 'Text' }, { value: 'custom', label: '1,25' }]) {
  it(`round-trips numeric select choices when another choice uses the decimal-comma text as its ${other.value === '1,25' ? 'value' : 'label'}`, async () => {
    const grid = await dataGrid<{ id: number; choice: number | string | null }>(html`<lr-data-grid label="Parts" lang="de-DE" row-key="id" editable cell-selection
      .columns=${[{ field: 'choice', label: 'Size', editor: 'select', editorOptions: [{ value: 1.25, label: 'Small' }, other] }]}
      .data=${[{ id: 1, choice: 1.25 }, { id: 2, choice: null }]}></lr-data-grid>`);
    const cells = grid.shadowRoot!.querySelectorAll<HTMLElement>('[role="gridcell"][data-column-id="choice"]');
    await focusByKeyboard(cells[0]!);
    const copy = new ClipboardEvent('copy', { clipboardData: new DataTransfer(), bubbles: true, cancelable: true, composed: true });
    cells[0]!.dispatchEvent(copy);
    await focusByKeyboard(cells[1]!);
    expect(grid.pasteText(copy.clipboardData!.getData('text/plain'))).to.equal(1);
    expect(grid.data[1]?.choice).to.equal(1.25);
    expect(grid.pasteText('1,25')).to.equal(1);
    expect(grid.data[1]?.choice).to.equal(other.value);
  });
}

it('uses the starting locale for a pasted block when a column parser changes the language', async () => {
  const grid = await dataGrid<{ id: number; label: string; qty: number }>(html`
    <lr-data-grid label="Parts" lang="de-DE" row-key="id" editable
      .data=${[{ id: 1, label: '', qty: 0 }]}></lr-data-grid>`);
  grid.columns = [{
    field: 'label', label: 'Label',
    parseValue: (text) => {
      grid.lang = 'en-US';
      return text;
    },
  }, { field: 'qty', label: 'Quantity', editor: 'number' }];
  await grid.updateComplete;
  await focusByKeyboard(grid.shadowRoot!.querySelector<HTMLElement>('[role="gridcell"]')!);
  expect(grid.pasteText('Bolt\t1,234')).to.equal(2);
  expect(grid.data[0]?.qty).to.equal(1.234);
});
