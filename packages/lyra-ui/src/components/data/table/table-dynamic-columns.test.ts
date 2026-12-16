import { expect, fixture, html } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { REJECTED_ROW_ATTRIBUTE_WARNING } from './table-support.js';
import { captureDevWarnings } from '../../../../test/expected-dev-warnings.js';
import '../../lr-table.js';
import type { LyraTable, TableColumn } from '../../lr-table.js';
import '../../../translations/ar.js';

type Row = { name: string; score: number };
const rows = [{ name: 'First', score: 2 }, { name: 'Second', score: 3 }];
const cols: TableColumn<Row>[] = [
  { key: 'name', label: 'Name', cell: row => row.name, resizable: true },
  { key: 'score', label: 'Score', cell: row => row.score },
];
const mount = () => fixture<LyraTable<Row>>(html`<lr-table caption="Results" .rows=${rows} .columns=${cols}></lr-table>`);

it('places sparse group subtotals under their own visible columns alongside disclosure and row totals', async () => {
  const table = await mount();
  table.groupBy = () => 'All';
  table.expandedContent = row => row.name;
  table.rowTotal = row => row.score;
  table.groupFooter = true;
  await table.updateComplete;
  const root = table.shadowRoot!;
  expect(root.querySelectorAll('[part="group-footer"]').length).to.equal(0);
  table.groupFooter = () => Object.assign(Object.create({ name: 'inherited' }) as Record<string, unknown>, { score: 5 });
  await table.updateComplete;
  const cells = [...root.querySelectorAll('[part="group-footer-cell"]')];
  expect(cells.map(cell => cell.textContent?.trim())).to.deep.equal(['', '', '5', '']);
  expect(cells[0]!.getAttribute('aria-hidden')).to.equal('true');
  expect(cells[2]!.getAttribute('data-col-key')).to.equal('score');
  table.columns = [cols[1]!, cols[0]!];
  await table.updateComplete;
  expect([...root.querySelectorAll('[part="group-footer-cell"]')].map(cell => cell.textContent?.trim())).to.deep.equal(['', '5', '', '']);
});

it('ignores a retired resize handle after the application replaces its column', async () => {
  const table = await mount();
  const handle = table.shadowRoot!.querySelector<HTMLElement>('[part="resize-handle"]')!;
  const requests: string[] = [];
  table.addEventListener('lr-column-resize-request', event => requests.push(event.detail.columnKey));
  table.columns = [cols[1]!];
  await table.updateComplete;
  handle.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  handle.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 14, clientX: 10, bubbles: true }));
  window.dispatchEvent(new PointerEvent('pointermove', { pointerId: 14, clientX: 100 }));
  window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 14 }));
  expect(handle.hasAttribute('data-resizing')).to.equal(false);
  expect(requests).to.deep.equal([]);
  expect(table.shadowRoot!.querySelector('table')!.hasAttribute('data-has-column-widths')).to.equal(false);
});

for (const locale of ['en-US', 'ar-EG']) {
  it(`exposes and clears row-specific validation on transient row-header number editors in ${locale}`, async () => {
    const table = await mount();
    const column: TableColumn<Row> = { key: 'score', label: 'Score', cell: row => row.score, rowHeader: true, editTrigger: 'double-click', editType: 'number',
      editValue: row => row.score, editInvalid: () => 'Score needs review', cellStyle: () => ({ fontWeight: '700' }) };
    table.locale = locale;
    table.columns = [column];
    await table.updateComplete;
    const root = table.shadowRoot!;
    const cell = root.querySelector<HTMLElement>('th[scope="row"]')!;
    expect(cell.tabIndex).to.equal(-1);
    expect(cell.style.fontWeight).to.equal('700');
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await table.updateComplete;
    const editor = cell.querySelector<HTMLElement>('[part="cell-editor"]')!;
    expect(editor.getAttribute('aria-invalid')).to.equal('true');
    const described = editor.getAttribute('aria-describedby');
    expect(editor.getAttribute('error-text') ?? root.getElementById(described!)?.textContent?.trim()).to.equal('Score needs review');
    table.columns = [{ ...column, editInvalid: () => undefined }];
    await table.updateComplete;
    cell.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    await table.updateComplete;
    expect(cell.querySelector('[part="cell-editor"]')?.getAttribute('aria-invalid')).to.equal('false');
  });
}

it('moves focus to the grid when refresh retains rows but neither filter nor headers can receive focus', async () => {
  const table = await mount();
  table.withoutHeaderRow = true;
  table.loadingAppearance = 'refresh';
  table.columns = [{ ...cols[0]!, editTrigger: 'always', editValue: row => row.name }];
  await table.updateComplete;
  const root = table.shadowRoot!;
  const editor = root.querySelector<HTMLInputElement>('[part="cell-editor"]')!;
  await focusByKeyboard(editor);
  table.loading = true;
  await table.updateComplete;
  const grid = root.querySelector<HTMLElement>('[role="grid"]')!;
  expect(root.activeElement === grid).to.equal(true);
  expect(grid.tabIndex).to.equal(-1);
  expect(root.querySelector('tbody')!.inert).to.equal(true);
  table.loading = false;
  await table.updateComplete;
  expect(root.querySelector('tbody')!.inert).to.equal(false);
  await focusByKeyboard(editor);
  expect(root.activeElement === editor).to.equal(true);
});

it('removes previously assigned row attributes when a replacement record cannot be enumerated', async () => {
  const table = await mount();
  table.rowAttributes = () => ({ 'data-project': 'active' });
  await table.updateComplete;
  const painted = table.shadowRoot!.querySelector('tbody tr')!;
  expect(painted.getAttribute('data-project')).to.equal('active');
  const messages = await captureDevWarnings(async () => {
    table.rowAttributes = () => new Proxy({}, { ownKeys() { throw new Error('row unavailable'); } });
    await table.updateComplete;
  }, [REJECTED_ROW_ATTRIBUTE_WARNING]);
  expect(messages).to.have.length(1);
  expect(messages[0]).to.include('rowAttributes');
  expect(painted.hasAttribute('data-project')).to.equal(false);
  expect(painted.hasAttribute('data-row-key')).to.equal(true);
  table.rowAttributes = () => ({ 'aria-current': 'step' });
  await table.updateComplete;
  expect(painted.getAttribute('aria-current')).to.equal('step');
});
