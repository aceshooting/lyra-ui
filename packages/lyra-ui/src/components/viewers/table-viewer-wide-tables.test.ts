import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../test/frames.js';
import { flattenedParentElement } from '../../internal/composed-tree.js';
import type { LyraTabularSource } from '../../data-sources.js';
import '../lr-csv-viewer.js';
import '../lr-dataset-viewer.js';
import '../lr-spreadsheet-viewer.js';
import type { LyraCsvViewer } from '../lr-csv-viewer.js';
import type { LyraDatasetViewer } from '../lr-dataset-viewer.js';
import type { LyraSpreadsheetViewer } from '../lr-spreadsheet-viewer.js';

type Viewer = LyraCsvViewer | LyraDatasetViewer | LyraSpreadsheetViewer;

const fields = Array.from({ length: 80 }, (_, column) => `Field ${column + 1}`);
const body = Array.from({ length: 100 }, (_, row) => fields.map((_field, column) => `${row}/${column + 1}`));
const matrix = [fields, ...body];
const sheets = [{ name: 'Values', rows: matrix }];
const table = { fields, rows: body.map((row) => Object.fromEntries(fields.map((field, column) => [field, row[column]!]))) };
const source: LyraTabularSource = {
  revision: 1, rowCount: body.length, columnCount: fields.length,
  columnAt: (column) => ({ key: String(column), label: fields[column]! }),
  cellAt: (row, column) => body[row]![column]!,
};
const workbookSource = { revision: 1, sheets: [{ key: 'a', name: 'Values', data: source }] };

for (const [name, content] of [
  ['CSV', html`<lr-csv-viewer .rows=${matrix}></lr-csv-viewer>`],
  ['right-to-left CSV', html`<lr-csv-viewer dir="rtl" .rows=${matrix}></lr-csv-viewer>`],
  ['headerless CSV', html`<lr-csv-viewer without-header-row .rows=${matrix}></lr-csv-viewer>`],
  ['provider-backed CSV', html`<lr-csv-viewer .dataSource=${source}></lr-csv-viewer>`],
  ['spreadsheet', html`<lr-spreadsheet-viewer .workbook=${{ sheets }}></lr-spreadsheet-viewer>`],
  ['provider-backed spreadsheet', html`<lr-spreadsheet-viewer .dataSource=${workbookSource}></lr-spreadsheet-viewer>`],
  ['dataset', html`<lr-dataset-viewer .table=${table}></lr-dataset-viewer>`],
  ['provider-backed dataset', html`<lr-dataset-viewer .dataSource=${source}></lr-dataset-viewer>`],
] as const) {
  it(`keeps the rows of a wide ${name} in view and under their headers when it scrolls sideways`, async () => {
    const el = await fixture<Viewer>(html`<div style="inline-size: 320px">${content}</div>`)
      .then((stage) => stage.firstElementChild as Viewer);
    const root = el.shadowRoot!;
    const scroller = () => root.querySelector<HTMLElement>('[part="sheet"]') ?? root.querySelector<HTMLElement>('[part="body"]')!;
    const columnOf = (cell: Element): number => Number(cell.getAttribute('aria-colindex'));
    /** The cells a reader sees: those found at their own centre, inside the scrollport. */
    const seen = (): HTMLElement[] => {
      const rows = root.querySelector('lr-virtual-list')?.shadowRoot;
      if (!rows) return [];
      const port = scroller().getBoundingClientRect();
      return [...rows.querySelectorAll<HTMLElement>('[role="cell"]')].filter((cell) => {
        const box = cell.getBoundingClientRect();
        const x = (box.left + box.right) / 2, y = (box.top + box.bottom) / 2;
        return x > port.left && x < port.right && y > port.top && y < port.bottom
          && root.elementFromPoint(x, y)?.closest('[part="header-row"]') == null
          && rows.elementFromPoint(x, y)?.closest('[role="cell"]') === cell;
      });
    };
    const rowsShowing = (column: number): number => seen().filter((cell) => columnOf(cell) === column).length;
    const expectAligned = (): void => {
      for (const cell of seen()) {
        const header = root.querySelector(`[part="header-row"] [aria-colindex="${columnOf(cell)}"]`);
        if (header) expect(cell.getBoundingClientRect().left).to.be.closeTo(header.getBoundingClientRect().left, 1);
      }
    };

    await waitUntil(() => rowsShowing(2) > 2, 'the first columns');
    // Column 4 is rendered ahead of time but lies outside the scrollport.
    expect(await el.scrollToAnchor({ kind: 'cell-range', range: 'D3' })).to.equal(true);
    await waitUntil(() => rowsShowing(4) > 2, 'the column of the anchor');
    expectAligned();

    // One element scrolls both axes, so both scrollbars stay at the edges of the viewer.
    const port = scroller(), list = root.querySelector('lr-virtual-list')!, box = list.shadowRoot!.querySelector('[part="base"]')!;
    expect(port.clientWidth).to.be.at.most(320);
    expect(port.scrollHeight).to.be.greaterThan(port.clientHeight);
    expect(box.scrollHeight).to.be.at.most(box.clientHeight + 1);

    // A jump stops where the sticky header does not cover the row, below as well as above.
    // The smooth scroll alone takes about a second, and the row gets its exact place after it.
    for (const row of [90, 20]) {
      expect(await el.scrollToAnchor({ kind: 'cell-range', range: `D${row}` })).to.equal(true);
      const target = () => seen().find((cell) => cell.textContent?.trim() === `${row - 2}/4`);
      await waitUntil(() => {
        const header = root.querySelector('[part="header-row"]')?.getBoundingClientRect();
        const cell = target()?.getBoundingClientRect(), view = port.getBoundingClientRect();
        return cell && cell.top >= (header?.bottom ?? view.top) - 1 && cell.bottom <= view.bottom + 1;
      }, `row ${row} in full view`, { timeout: 4000 });
      expectAligned();
    }

    scroller().scrollLeft = (el.dir === 'rtl' ? -1 : 1) * 60 * 128;
    await waitUntil(() => rowsShowing(62) > 2, 'the columns further along');
    expectAligned();
  });
}

const short = [['Name'], ['One'], ['Two']];
const shortSource: LyraTabularSource = {
  revision: 1, rowCount: 2, columnCount: 1, columnAt: () => ({ key: '0', label: 'Name' }), cellAt: (row) => short[row + 1]![0]!,
};
/** The scroll area with its settled rows. */
const sheetOf = async (el: Viewer): Promise<HTMLElement> => {
  const sheet = () => el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]');
  await waitUntil(() => sheet()?.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[role="cell"]'), 'the rows');
  // The tab group is loaded on demand and lays its panel out only then.
  const tabs = el.shadowRoot!.querySelector('lr-tab-group');
  await waitUntil(() => !tabs || tabs.shadowRoot?.querySelector('[part="panel"]:not([hidden])'), 'the tabs');
  await twoFrames();
  return sheet()!;
};
/** Every element around the rows that could be scrolled, across shadow roots. */
const scrollers = (from: Element, el: Element): string[] => {
  const found: string[] = [];
  for (let node: Element | null = from; node && node !== el; node = flattenedParentElement(node)) {
    const { overflowX, overflowY } = getComputedStyle(node);
    if ((/auto|scroll/.test(overflowY) && node.scrollHeight > node.clientHeight + 1)
      || (/auto|scroll/.test(overflowX) && node.scrollWidth > node.clientWidth + 1)) found.push(node.getAttribute('part') ?? node.localName);
  }
  return found;
};

for (const [name, tall, small] of [
  ['workbook', { workbook: { sheets: [sheets[0]!, { name: 'More', rows: matrix }] } }, { workbook: { sheets: [{ name: 'A', rows: short }, { name: 'B', rows: short }] } }],
  ['provider-backed workbook',
    { dataSource: { revision: 1, sheets: [workbookSource.sheets[0]!, { key: 'b', name: 'More', data: source }] } },
    { dataSource: { revision: 1, sheets: [{ key: 'a', name: 'A', data: shortSource }, { key: 'b', name: 'B', data: shortSource }] } }],
] as const) {
  it(`scrolls a height-limited ${name} with several sheets in one place, down to its last row`, async () => {
    const stage = await fixture<HTMLElement>(html`<div style="inline-size: 320px"><lr-spreadsheet-viewer max-height="240px"></lr-spreadsheet-viewer></div>`);
    const el = stage.firstElementChild as LyraSpreadsheetViewer;
    Object.assign(el, tall);
    const sheet = await sheetOf(el);
    const body = el.shadowRoot!.querySelector<HTMLElement>('[part="body"]')!;
    const inside = (): void => {
      const box = sheet.getBoundingClientRect(), outer = body.getBoundingClientRect();
      expect(outer.height).to.be.at.most(241);
      expect(box.bottom).to.be.at.most(outer.bottom + 1);
      expect(box.height).to.be.greaterThan(100);
      expect(scrollers(sheet, el)).to.deep.equal(['sheet']);
    };
    inside();
    sheet.scrollTop = sheet.scrollHeight;
    const last = () => [...sheet.querySelector('lr-virtual-list')!.shadowRoot!.querySelectorAll('[role="cell"]')]
      .find((cell) => cell.textContent?.trim() === '99/1')?.getBoundingClientRect();
    await waitUntil(() => {
      const row = last();
      return row && row.bottom <= sheet.getBoundingClientRect().top + sheet.clientTop + sheet.clientHeight + 1;
    }, 'the last row above the scrollbar');
    inside();

    Object.assign(el, small);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="sheet"]')?.getAttribute('aria-colcount') === '1');
    expect((await sheetOf(el)).scrollHeight, 'a short table').to.be.lessThan(200);
    expect(body.getBoundingClientRect().height, 'keeps its own height').to.be.lessThan(239);
    expect(scrollers(await sheetOf(el), el)).to.deep.equal([]);
  });
}

for (const [name, viewer, tall, small] of [
  ['CSV', 'csv', { rows: matrix }, { rows: short }],
  ['provider-backed CSV', 'csv', { dataSource: source }, { dataSource: shortSource }],
  ['spreadsheet', 'spreadsheet', { workbook: { sheets } }, { workbook: { sheets: [{ name: 'A', rows: short }] } }],
] as const) {
  it(`is a tab stop only while a ${name} table can be scrolled`, async () => {
    const el = await fixture<Viewer>(viewer === 'csv' ? html`<lr-csv-viewer></lr-csv-viewer>` : html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`);
    Object.assign(el, small);
    const sheet = await sheetOf(el);
    expect(sheet.hasAttribute('tabindex'), 'nothing to scroll').to.equal(false);

    Object.assign(el, tall);
    const current = () => el.shadowRoot!.querySelector<HTMLElement>('[part="sheet"]')!;
    await waitUntil(() => current().getAttribute('tabindex') === '0', 'the table scrolls');
    expect(current().getAttribute('role')).to.equal('table');
    expect(current().getAttribute('aria-label')).to.be.a('string').and.not.equal('');

    el.scrollMode = 'page';
    await waitUntil(() => !current().hasAttribute('tabindex'), 'the page scrolls');
  });
}

for (const [name, content] of [
  ['CSV', { rows: matrix }],
  ['provider-backed CSV', { dataSource: source }],
] as const) {
  it(`keeps the height of the header free that a ${name} table has now`, async () => {
    const el = await fixture<LyraCsvViewer>(html`<lr-csv-viewer without-header-row></lr-csv-viewer>`);
    Object.assign(el, content);
    const padding = async () => parseFloat(getComputedStyle(await sheetOf(el)).scrollPaddingBlockStart) || 0;
    const header = () => el.shadowRoot!.querySelector<HTMLElement>('[part="header-row"]');
    expect(await padding()).to.equal(0);

    el.withoutHeaderRow = false;
    await waitUntil(async () => header() && await padding() === header()!.offsetHeight, 'the new header');
    const before = await padding();
    expect(before).to.be.greaterThan(0);

    el.style.setProperty('--lr-font-size-sm', '2.5rem');
    await waitUntil(async () => header()!.offsetHeight > before && await padding() === header()!.offsetHeight, 'the taller header');

    el.withoutHeaderRow = true;
    await waitUntil(async () => !header() && await padding() === 0, 'no header');
  });
}
