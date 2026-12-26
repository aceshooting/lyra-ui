import { fixture, expect, html } from '@open-wc/testing';
import '../../lr-table.js';
import type { LyraTable } from '../../lr-table.js';
import { TableRowSlots } from './table-view.js';
import { installTableTestHooks } from '../../../../test/table.js';
installTableTestHooks();

interface Row {
  id: string;
  name: string;
}

const data: Row[] = Array.from({ length: 30 }, (_, index) => ({ id: `r${index}`, name: `Row ${index}` }));

type Cell = (row: Row) => unknown;
const boldName: Cell = (row) => html`<b title=${row.id}>${row.name}</b>`;

async function table(options: Partial<LyraTable<Row>> = {}, cell: Cell = boldName): Promise<LyraTable<Row>> {
  const el = await fixture<LyraTable<Row>>(html`<lr-table
    aria-label="Rows" selection-mode="multiple" expansion-mode="multiple" page-size="10"
    .columns=${[{ key: 'name', label: 'Name', cell }]}
    .rowKey=${(row: Row) => row.id} .expandedContent=${(row: Row) => html`<p>Detail ${row.id}</p>`} .rows=${data}
  ></lr-table>`);
  Object.assign(el, options);
  await el.updateComplete;
  return el;
}

const rows = (el: LyraTable<Row>): HTMLElement[] =>
  [...el.shadowRoot!.querySelectorAll<HTMLElement>('tbody tr[data-row-key]')];
const shown = (el: LyraTable<Row>): string[] => rows(el).map((row) => row.querySelector('b')!.textContent!);
const names = (from: number): string[] => data.slice(from, from + 10).map(({ name }) => name);

/** Shows the second page and returns the indexes of the first page's rows whose elements it reuses. */
async function secondPage(el: LyraTable<Row>): Promise<number[]> {
  const before = rows(el);
  el.page = 2;
  await el.updateComplete;
  expect(rows(el).map((row) => row.dataset['rowKey']!.includes('r1'))).to.deep.equal(Array(10).fill(true));
  const after = new Set(rows(el));
  return before.flatMap((row, index) => (after.has(row) ? [index] : []));
}
const all = Array.from({ length: 10 }, (_, index) => index);

it('shows the new page in the row elements of the page it replaces', async () => {
  const el = await table();
  expect(el.withoutRowReuse).to.equal(false);
  const before = rows(el);
  expect(await secondPage(el)).to.deep.equal(all);
  expect(shown(el)).to.deep.equal(names(10));
  expect(rows(el).every((row, index) => row === before[index])).to.equal(true);
  expect(rows(el)[0]!.querySelector('b')!.title).to.equal('r10');
  await expect(el).to.be.accessible();
});

it('creates new row elements for a new page with without-row-reuse', async () => {
  const el = await table();
  el.setAttribute('without-row-reuse', '');
  el.recycleRows = true;
  await el.updateComplete;
  expect(await secondPage(el)).to.deep.equal([]);
  expect(shown(el)).to.deep.equal(names(10));
});

for (const [content, cell] of [
  ['custom elements', (row: Row) => html`<x-row-state .value=${row.id}></x-row-state>`],
  ['images', () => html`<img alt="" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" />`],
] as const) {
  it(`reuses rows with ${content} only with recycle-rows`, async () => {
    expect(await secondPage(await table({}, cell))).to.deep.equal([]);
    expect(await secondPage(await table({ recycleRows: true }, cell))).to.deep.equal(all);
  });
}

it('never hands over a row that was edited, opened, or whose detail panel or group header was used', async () => {
  const el = await table({
    expandedRowKeys: ['r4'],
    expandedContent: () => html`<details><summary>More</summary>Text</details>`,
    groupBy: (row) => (Number(row.id.slice(1)) < 6 ? 'a' : 'b'),
    groupLabel: (key) => html`<button type="button">${key}</button>`,
  }, (row) => html`<input aria-label=${row.name} value=${row.name} />`);
  const input = rows(el)[2]!.querySelector('input')!;
  input.value = 'draft';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  el.shadowRoot!.querySelector<HTMLElement>('summary')!.click();
  el.shadowRoot!.querySelectorAll<HTMLElement>('[part="group-cell"] button')[1]!.click();
  expect(await secondPage(el)).to.deep.equal([0, 1, 3, 5, 7, 8, 9]);
  expect(rows(el).map((row) => row.querySelector('input')!.value)).to.deep.equal(names(10));
});

it('keeps a row element the application asked for on its own record', async () => {
  const el = await table();
  const held = el.rowElement('r3')!;
  el.cellElement('r5', 'name');
  expect(await secondPage(el)).to.deep.equal([0, 1, 2, 4, 6, 7, 8, 9]);
  expect(held.dataset['rowKey']).to.equal('string:r3');
  expect(held.textContent).to.contain('Row 3');
});

it('shows each row its own value in always-on editors after resetEditors()', async () => {
  const el = await table({ columns: [{ key: 'name', label: 'Name', cell: (row) => row.name, editTrigger: 'always' }] });
  el.resetEditors();
  await secondPage(el);
  expect(rows(el).map((row) => row.querySelector('input')!.value)).to.deep.equal(names(10));
});

it('does not carry expansion or selection over to the row that takes the elements', async () => {
  const el = await table();
  el.expandedRowKeys = ['r0'];
  el.selectedRowKeys = ['r1'];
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

it('buckets reusable slots by expanded state so expanded rows do not hand off to collapsed rows', async () => {
  const el = await table({ expandedRowKeys: ['r0'] });
  const before = rows(el);
  expect(await secondPage(el)).to.deep.equal([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  expect(rows(el).includes(before[0]!)).to.equal(false);

  // When an entering row is also expanded, the expanded slot matches its bucket and can be reused.
  el.page = 1;
  el.expandedRowKeys = ['r0', 'r10'];
  await el.updateComplete;
  const page1 = rows(el);
  expect(await secondPage(el)).to.deep.equal(all);
  expect(rows(el)[0] === page1[0]).to.equal(true);
});

it('never hands over a row whose cell was scrolled or currently holds focus', async () => {
  const el = await table({}, (row) => html`
    <div class="scroller" style="height: 24px; overflow: auto">
      <div style="height: 120px"><b>${row.name}</b></div>
    </div>
    <button type="button">Act ${row.id}</button>
  `);
  const scroller = rows(el)[2]!.querySelector<HTMLElement>('.scroller')!;
  scroller.scrollTop = 40;
  scroller.dispatchEvent(new Event('scroll'));

  const button = rows(el)[5]!.querySelector<HTMLButtonElement>('button')!;
  button.focus();
  expect(el.shadowRoot!.activeElement === button).to.equal(true);

  // Also verify live-focus protection even when no focusin event was captured before the transition.
  const freshSlots = new TableRowSlots(el);
  const page1Entries = data.slice(0, 10).map((row, index) => ({ row, index, key: row.id, token: `string:${row.id}` }));
  const page2Entries = data.slice(10, 20).map((row, index) => ({ row, index, key: row.id, token: `string:${row.id}` }));
  const initialSlots = freshSlots.assign(page1Entries, new Set(), new Set(), () => true);
  const focusedSlotId = initialSlots.get('r5');
  const nextSlots = freshSlots.assign(page2Entries, new Set(), new Set(), () => true);
  expect([...nextSlots.values()]).to.not.include(focusedSlotId);

  const reused = await secondPage(el);
  expect(reused).to.not.include(2);
  expect(reused).to.not.include(5);
  expect(rows(el)[2]!.querySelector<HTMLElement>('.scroller')!.scrollTop).to.equal(0);
});

it('skips row-slot reuse checks while rendering skeleton or error branches', async () => {
  const el = await table();
  let walks = 0;
  // The reuse check walks the live element collection of the body.
  const original = Element.prototype.getElementsByTagName;
  Element.prototype.getElementsByTagName = function (this: Element, name: string) {
    if (this.localName === 'tbody' && this.getRootNode() === el.shadowRoot) walks += 1;
    return original.call(this, name);
  } as typeof original;
  try {

    el.loadingAppearance = 'skeleton';
    el.loading = true;
    await el.updateComplete;
    el.loading = false;
    el.error = true;
    await el.updateComplete;
    expect(walks, 'a body without rows is never walked').to.equal(0);
    el.error = false;
    await el.updateComplete;
    el.page = 2;
    await el.updateComplete;
    expect(walks, 'the counter sees the walk of an ordinary page change').to.be.greaterThan(0);
  } finally {
    Element.prototype.getElementsByTagName = original;
  }
});
