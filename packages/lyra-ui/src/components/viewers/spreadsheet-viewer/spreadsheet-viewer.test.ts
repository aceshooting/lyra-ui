import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTabularSource } from '../../../data-sources.js';
import '../../lr-spreadsheet-viewer.js';
import type { LyraSpreadsheetViewer } from '../../lr-spreadsheet-viewer.js';
import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { buffer, fetchBuffer, GRID_WORKBOOK } from '../../../../test/spreadsheet-viewer-fixtures.js';

// Numeric formatting and case-folding need these locales; their UI text is fixture data.
for (const locale of ['ar', 'tr', 'de']) {
  registerLyraLocale(locale, LYRA_DEFAULT_STRINGS);
}

it('validates maxHeight before assigning the base custom property', async () => {
  const el = await fixture<LyraSpreadsheetViewer>(
    html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`
  );
  el.maxHeight = '10rem;position:fixed';
  await el.updateComplete;
  const base = el.shadowRoot!.querySelector('[part="base"]') as HTMLElement;
  expect(base.style.position).to.equal('');
  expect(
    base.style.getPropertyValue('--lr-spreadsheet-viewer-max-height')
  ).to.equal('');
  el.maxHeight = 'calc(10rem + 2px)';
  await el.updateComplete;
  expect(
    base.style.getPropertyValue('--lr-spreadsheet-viewer-max-height')
  ).to.equal('calc(10rem + 2px)');
});

// -- Document-renderer registry entry ---------------------------------------

const XLSX_MIME =
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

it('registers the same renderer under both spreadsheet MIME types', async () => {
  const { getDefaultDocumentRendererRegistry } = await import(
    '../document-viewer/registry.js'
  );
  const registry = getDefaultDocumentRendererRegistry();
  const xlsx = registry.get(XLSX_MIME);
  const xls = registry.get('application/vnd.ms-excel');
  expect(xlsx, 'importing lr-spreadsheet-viewer.js registers the renderer').to
    .exist;
  expect(xls, 'both MIME types share one definition').to.equal(xlsx);

  expect(
    xlsx!.matches!({
      name: 'Budget.XLSX',
      mimeType: XLSX_MIME,
      src: 'https://example.test/a.xlsx',
    })
  ).to.be.true;
  expect(
    xlsx!.matches!({
      name: 'legacy.xls',
      mimeType: 'application/vnd.ms-excel',
      src: 'https://example.test/a.xls',
    })
  ).to.be.true;
  expect(
    xlsx!.matches!({
      name: 'notes.csv',
      mimeType: 'text/csv',
      src: 'https://example.test/a.csv',
    })
  ).to.be.false;
  expect(xlsx!.capabilities).to.deep.equal({
    anchors: ['cell-range'],
    search: true,
    textSelect: false,
  });

  const host = (await fixture(
    html`<div>
      ${xlsx!.render!({
        name: 'a.xlsx',
        mimeType: XLSX_MIME,
        src: 'https://example.test/a.xlsx',
      })}
    </div>`
  )) as HTMLElement;
  const viewer = host.querySelector(
    'lr-spreadsheet-viewer'
  ) as LyraSpreadsheetViewer;
  expect(viewer).to.exist;
  expect(viewer.name).to.equal('a.xlsx');
  expect(viewer.anchor).to.be.null;
  expect(viewer.highlights).to.deep.equal([]);
});

it('keeps a stable items reference and keyFunction on the composed lr-virtual-list across an unrelated re-render', async () => {
  const el = (await fixture(
    html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`
  )) as LyraSpreadsheetViewer;
  const restore = fetchBuffer(
    buffer({
      Sheet1: [
        ['Name', 'Qty'],
        ['Widget', 12],
        ['Gadget', 5],
      ],
    })
  );
  try {
    el.src = 'https://example.test/book.xlsx';
    await waitUntil(
      () => el.shadowRoot!.querySelector('lr-virtual-list') !== null
    );
    const virtual = el.shadowRoot!.querySelector('lr-virtual-list') as HTMLElement & {
      items: unknown;
      keyFunction: unknown;
    };
    const items = virtual.items;
    const keyFunction = virtual.keyFunction;
    expect(items, 'items should be populated').to.not.be.undefined;

    // An unrelated reactive property must not rebind fresh array/closure references, or the
    // composed lr-virtual-list clears its measured row heights and recomputes every offset even
    // though the sheet's row data never changed.
    el.maxHeight = '400px';
    await el.updateComplete;

    expect(virtual.items, 'items reference').to.equal(items);
    expect(virtual.keyFunction, 'keyFunction reference').to.equal(keyFunction);
  } finally {
    restore();
  }
});

it("contains the composed lr-tab-group's lr-activate on a real repeat pick of the active sheet tab", async () => {
  const el = (await fixture(
    html`<lr-spreadsheet-viewer></lr-spreadsheet-viewer>`
  )) as LyraSpreadsheetViewer;
  const restore = fetchBuffer(
    buffer({ Inventory: [['Name'], ['Widget']], Summary: [['Total'], [12]] })
  );
  try {
    el.src = 'https://example.test/book.xlsx';
    await waitUntil(() => el.shadowRoot!.querySelector('lr-tab-group') !== null);
    const tabs = el.shadowRoot!.querySelector('lr-tab-group')!;
    await (tabs as HTMLElement & { updateComplete: Promise<boolean> }).updateComplete;
    const activeTab = tabs.shadowRoot!.querySelector<HTMLElement>(
      '[part="tab"][aria-selected="true"]'
    );
    expect(activeTab?.getAttribute('data-slot')).to.equal('sheet-0');
    let escaped = 0;
    const listener = (): void => {
      escaped++;
    };
    document.addEventListener('lr-activate', listener);
    try {
      activeTab!.click();
      await el.updateComplete;
    } finally {
      document.removeEventListener('lr-activate', listener);
    }
    expect(
      escaped,
      "this viewer owns its own event surface; the child's raw event never escapes"
    ).to.equal(0);
  } finally {
    restore();
  }
});

it('declines a cell jump whose viewer is detached while switching sheets and jumps again after reconnection', async () => {
  const restore = fetchBuffer(buffer({ First: GRID_WORKBOOK.Sheet1, Second: [['Key'], ['Value']] }));
  try {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer src="https://example.test/book.xlsx"></lr-spreadsheet-viewer>`);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    Object.assign(el, { anchorTimeoutMs: 20, anchorRetryIntervalMs: 2 });
    const parent = el.parentNode!;
    // The new tab panel the jump renders detaches the viewer before the jump resumes from that update.
    const observer = new MutationObserver(() => { if (el.isConnected) el.remove(); });
    observer.observe(el.shadowRoot!, { subtree: true, childList: true, attributes: true });
    const anchor = { kind: 'cell-range' as const, sheet: 'Second', range: 'A2' };
    try {
      expect(await el.scrollToAnchor(anchor)).to.equal(false);
    } finally { observer.disconnect(); }
    expect(el.isConnected).to.equal(false);
    parent.appendChild(el);
    await waitUntil(() => el.shadowRoot!.querySelector('lr-virtual-list') !== null);
    expect(await el.scrollToAnchor(anchor)).to.equal(true);
  } finally {
    restore();
  }
});

it('renders and searches small General numbers without rounding to zero', async () => {
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer lang="en"></lr-spreadsheet-viewer>`);
  const restore = fetchBuffer(buffer({ Sheet1: [['Rate'], [0.000042]] }));
  try {
    el.src = '/rates.xlsx';
    const cell = () => el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelector('[part~="cell"]');
    await waitUntil(() => !!cell());
    expect(cell()!.textContent).to.equal('0.000042');
    expect(await el.search('0.000042')).to.equal(1);
  } finally { restore(); }
});

it('opens a replacement workbook on its first sheet for an unqualified cell range', async () => {
  const sheets = [{ name: 'First', rows: [['First header'], ['One']] }, { name: 'Second', rows: [['Second header'], ['Two']] }];
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer .workbook=${{ sheets }}></lr-spreadsheet-viewer>`);
  await waitUntil(() => !!el.shadowRoot?.querySelector('[part="tabs"]'));
  expect(await el.scrollToAnchor({ kind: 'cell-range', sheet: 'Second', range: 'A2' })).to.equal(true);
  el.workbook = { sheets: [sheets[0]!] };
  await el.updateComplete;
  expect(await el.scrollToAnchor({ kind: 'cell-range', range: 'A2' })).to.equal(true);
});

it('renders General numbers at full precision and non-finite numbers as blank cells', async () => {
  const rows = [['Value'], [1.234567], [123456.789012], [Number.NaN], [Number.POSITIVE_INFINITY], [0.1 + 0.2], [-2.5e-20]];
  const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer lang="en" .workbook=${{ sheets: [{ name: 'S', rows }] }}></lr-spreadsheet-viewer>`);
  const cells = () => [...el.shadowRoot!.querySelector('lr-virtual-list')?.shadowRoot?.querySelectorAll('[part~="cell"]') ?? []].map((node) => node.textContent);
  await waitUntil(() => cells().length >= 6);
  expect(cells()).to.deep.equal(['1.234567', '123456.789012', '', '', '0.3', '-2.5E-20']);
  expect(await el.search('1.234567')).to.equal(1);
  expect(await el.search('Infinity')).to.equal(0);
});

it('keeps sheet-tab selection requests internal and forwards .strings to both sheet tab groups', async () => {
  const sheet = (label: string): LyraTabularSource => ({ revision: 1, rowCount: 1, columnCount: 1, columnAt: () => ({ key: 'a', label }), cellAt: () => label });
  const strings = { tabGroupMore: 'Autres' };
  for (const content of [
    html`<lr-spreadsheet-viewer .strings=${strings} .workbook=${{ sheets: [{ name: 'One', rows: [['A'], ['1']] }, { name: 'Two', rows: [['B'], ['2']] }] }}></lr-spreadsheet-viewer>`,
    html`<lr-spreadsheet-viewer .strings=${strings} .dataSource=${{ revision: 1, sheets: [{ key: 'one', name: 'One', data: sheet('A') }, { key: 'two', name: 'Two', data: sheet('B') }] }}></lr-spreadsheet-viewer>`,
  ]) {
    const el = await fixture<LyraSpreadsheetViewer>(content);
    const tabs = () => el.shadowRoot!.querySelector('lr-tab-group');
    await waitUntil(() => tabs()?.querySelectorAll('lr-tab').length === 2);
    expect((tabs() as unknown as { strings: unknown }).strings).to.deep.equal(strings);
    let leaked = 0;
    el.addEventListener('lr-tab-group-select-request', () => leaked++);
    await (tabs() as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    (tabs()!.shadowRoot!.querySelectorAll<HTMLElement>('[part="tab"]')[1]!).click();
    await waitUntil(() => String((tabs() as unknown as { active: unknown }).active).endsWith('-1'), 'second sheet shown');
    expect(leaked).to.equal(0);
  }
});

it('returns to the first sheet when a reload yields fewer sheets than the active index', async () => {
  let restore = fetchBuffer(buffer({ One: [['A'], [1]], Two: [['B'], [2]], Three: [['C'], [3]] }));
  try {
    const el = await fixture<LyraSpreadsheetViewer>(html`<lr-spreadsheet-viewer src="/book.xlsx"></lr-spreadsheet-viewer>`);
    const tabs = () => el.shadowRoot!.querySelector('lr-tab-group');
    await waitUntil(() => tabs()?.querySelectorAll('lr-tab').length === 3);
    await (tabs() as unknown as { updateComplete: Promise<unknown> }).updateComplete;
    (tabs()!.shadowRoot!.querySelectorAll<HTMLElement>('[part="tab"]')[2]!).click();
    await waitUntil(() => (tabs() as unknown as { active: unknown }).active === 'sheet-2');
    restore();
    restore = fetchBuffer(buffer({ One: [['A'], [1]], Two: [['B'], [2]] }));
    el.src = '/book-2.xlsx';
    await waitUntil(() => tabs()?.querySelectorAll('lr-tab').length === 2);
    await waitUntil(() => el.shadowRoot!.querySelector('[part="sheet"]') !== null, 'a sheet stays rendered');
    expect((tabs() as unknown as { active: unknown }).active).to.equal('sheet-0');
  } finally { restore(); }
});
