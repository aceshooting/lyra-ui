import { unzipSync, strFromU8 } from 'fflate';
import { workbookWriter, writeWorkbook } from './data-view-workbook.js';
import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import type { LyraDataView, LyraDataViewColumn } from './data-view.class.js';
import type { LyraLiteChart } from '../../charts/chart/lite-chart.class.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraExportButton } from '../../utility/export-button/export-button.class.js';
import type { LyraWidget } from '../../layout/widget/widget.class.js';
import { chooseOption } from '../../../testing/interaction-drivers.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import '../../lr-data-view.js';
import '../../../translations/de.js';

const COLUMNS: LyraDataViewColumn[] = [
  { id: 'region', label: 'Region' },
  { id: 'sales', label: 'Sales' },
  { id: 'visits', label: 'Visits' },
];
const ROWS = Object.freeze([
  Object.freeze({ region: 'North', sales: 1234.5, visits: 3 }),
  Object.freeze({ region: 'South', sales: 300, visits: 1 }),
  Object.freeze({ region: 'East', sales: 200, visits: 8 }),
]);

async function mount(
  template = html`<lr-data-view label="Sales by region" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`,
): Promise<LyraDataView> {
  const el = await fixture<LyraDataView>(template);
  await el.updateComplete;
  return el;
}

const widget = (el: LyraDataView) => el.shadowRoot!.querySelector<LyraWidget>('[part~="base"]')!;
const toggles = (el: LyraDataView) =>
  Array.from(widget(el).shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="view-toggle"]'));
const toggle = (el: LyraDataView, view: string) =>
  toggles(el).find((button) => button.dataset['viewId'] === view)!;
const chart = (el: LyraDataView) => el.shadowRoot!.querySelector<LyraLiteChart>('[part="chart"]');
const picker = (el: LyraDataView) => el.shadowRoot!.querySelector<LyraSelect>('[part="column-picker"]');
const exporter = (el: LyraDataView) => el.shadowRoot!.querySelector<LyraExportButton>('[part="export"]');
const formatIds = (el: LyraDataView) =>
  (exporter(el)?.formats ?? []).map((format) => (typeof format === 'string' ? format : format.formatId));
const announced = () =>
  Array.from(document.querySelectorAll('[data-lr-live-region]'), (region) => region.textContent ?? '').join(' ');

async function showView(el: LyraDataView, view: 'table' | 'bar' | 'pie'): Promise<void> {
  toggle(el, view).click();
  await el.updateComplete;
}

/** Replaces anchor activation (inherited from HTMLElement) until the returned restore runs. */
function stubAnchorClick(onClick: (anchor: HTMLAnchorElement) => void): () => void {
  const own = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click');
  Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
    configurable: true,
    value(this: HTMLAnchorElement) {
      onClick(this);
    },
  });
  return () => {
    if (own) Object.defineProperty(HTMLAnchorElement.prototype, 'click', own);
    else delete (HTMLAnchorElement.prototype as { click?: unknown }).click;
  };
}

/** Captures the next built-in download without leaving the page. */
async function captureDownload(run: () => unknown | Promise<unknown>): Promise<{ name: string; href: string; text: string; blob?: Blob }> {
  const urls = window.URL;
  const create = urls.createObjectURL;
  let blob: Blob | undefined;
  let anchor: { name: string; href: string } | undefined;
  urls.createObjectURL = (value: Blob | MediaSource) => {
    blob = value as Blob;
    return 'blob:data-view-test';
  };
  const restoreClick = stubAnchorClick((clicked) => {
    anchor = { name: clicked.download, href: clicked.getAttribute('href') ?? '' };
  });
  try {
    await run();
    await waitUntil(() => anchor !== undefined, 'a download started');
  } finally {
    urls.createObjectURL = create;
    restoreClick();
  }
  return { ...anchor!, blob, text: blob ? await blob.text() : '' };
}

async function chooseFormat(el: LyraDataView, format: string): Promise<void> {
  const button = exporter(el)!;
  button.open = true;
  await button.updateComplete;
  const item = Array.from(button.shadowRoot!.querySelectorAll<HTMLElement>('[part~="menu-item"]'))
    .find((candidate) => candidate.textContent?.includes(format.toUpperCase()));
  if (!item) throw new Error(`no ${format} menu item`);
  item.click();
}

describe('<lr-data-view>', () => {

  it('keeps the most recent row source when a reactive array replaces itself during binding', async () => {
    const el = await mount();
    const replacement = [{ region: 'Replacement', sales: 3, visits: 6 }];
    const previous = new Proxy([{ region: 'Previous', sales: 1, visits: 2 }], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.rows = replacement;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.rows = previous;
    await el.updateComplete;
    const table = el.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
    const cells = Array.from(table.shadowRoot!.querySelectorAll('[part~="row"] [part~="cell"]'), cell => cell.textContent?.trim());
    expect(cells).to.include('Replacement');
    expect(cells).not.to.include('Previous');
    const retained = el.rows;
    el.rows = replacement;
    expect(el.rows === retained).to.equal(true);
  });
  it('shows every column and row in the table view by default, accessibly', async () => {
    const el = await mount();
    const table = el.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
    expect(table.localName).to.equal('lr-table');
    await waitUntil(() => table.shadowRoot?.querySelectorAll('[part~="row"]').length === 3, 'rows rendered');
    const headers = Array.from(table.shadowRoot!.querySelectorAll('[part~="header-cell"]'), (cell) => cell.textContent?.trim());
    expect(headers).to.deep.equal(['Region', 'Sales', 'Visits']);
    expect(el.activeView).to.equal('table');
    expect(el.availableViews).to.deep.equal(['table', 'bar', 'pie']);
    expect(el.numericColumns).to.deep.equal(['sales', 'visits']);
    await expect(el).to.be.accessible();
  });

  it('names the icon-only toggles in English and marks the pressed view', async () => {
    const el = await mount();
    expect(toggles(el).map((button) => button.getAttribute('aria-label'))).to.deep.equal(['Table', 'Bar chart', 'Pie chart']);
    expect(toggles(el).map((button) => button.getAttribute('aria-pressed'))).to.deep.equal(['true', 'false', 'false']);
    expect(toggle(el, 'table').textContent?.trim()).to.equal('');
  });

  it('localizes the toggle names, the picker label and Others through strings', async () => {
    const rows = Array.from({ length: 6 }, (_, index) => ({ region: `r${index}`, sales: index + 1, visits: 1 }));
    const el = await mount(html`<lr-data-view view="pie" max-slices="3" .columns=${COLUMNS} .rows=${rows}
      .strings=${{ dataViewTable: 'Tableau', dataViewOthers: 'Autres', dataViewValueColumn: 'Valeur' }}></lr-data-view>`);
    expect(toggle(el, 'table').getAttribute('aria-label')).to.equal('Tableau');
    expect(chart(el)!.labels.at(-1)).to.equal('Autres');
    expect(picker(el)!.label).to.equal('Valeur');
  });

  it('renders no toggles while only the table suits the data', async () => {
    const el = await mount(html`<lr-data-view .columns=${[{ id: 'name' }, { id: 'note' }]}
      .rows=${[{ name: 'a', note: 'x' }]}></lr-data-view>`);
    expect(el.availableViews).to.deep.equal(['table']);
    expect(toggles(el)).to.have.length(0);
  });

  it('offers only the table for empty rows and a single-row dataset charts its one category', async () => {
    const el = await mount(html`<lr-data-view .columns=${COLUMNS} .rows=${[]}></lr-data-view>`);
    expect(el.availableViews).to.deep.equal(['table']);
    el.rows = [{ region: 'Only', sales: 4, visits: 2 }];
    el.view = 'bar';
    await el.updateComplete;
    expect(el.activeView).to.equal('bar');
    expect(chart(el)!.labels).to.deep.equal(['Only']);
    expect(chart(el)!.datasets[0]!.data).to.deep.equal([4]);
  });

  it('switches view from a keyboard-activated toggle, keeps focus on it and announces the change', async () => {
    const el = await mount();
    const requests: unknown[] = [];
    const changes: unknown[] = [];
    el.addEventListener('lr-data-view-change-request', (event) => requests.push((event as CustomEvent).detail));
    el.addEventListener('lr-data-view-change', (event) => changes.push((event as CustomEvent).detail));
    const bar = toggle(el, 'bar');
    await focusByKeyboard(bar);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;
    expect(requests).to.deep.equal([{ view: 'bar', previousView: 'table' }]);
    expect(changes).to.deep.equal([{ view: 'bar', previousView: 'table' }]);
    expect(el.view).to.equal('bar');
    expect(el.getAttribute('view')).to.equal('bar');
    expect(chart(el)!.type).to.equal('bar');
    expect(toggle(el, 'bar').getAttribute('aria-pressed')).to.equal('true');
    expect(widget(el).shadowRoot!.activeElement?.getAttribute('data-view-id')).to.equal('bar');
    await waitUntil(() => announced().includes('Showing Bar chart'), 'view change announced');
  });

  it('keeps the current view when the request is vetoed', async () => {
    const el = await mount();
    let changed = 0;
    el.addEventListener('lr-data-view-change-request', (event) => event.preventDefault());
    el.addEventListener('lr-data-view-change', () => changed++);
    await showView(el, 'pie');
    expect(el.view).to.equal('table');
    expect(changed).to.equal(0);
    expect(toggle(el, 'table').getAttribute('aria-pressed')).to.equal('true');
    expect(chart(el) === null).to.equal(true);
  });

  it('lets a listener that assigns the view or column during the request decide the outcome', async () => {
    const el = await mount();
    let changes = 0;
    el.addEventListener('lr-data-view-change', () => changes++);
    el.addEventListener('lr-data-view-column-change', () => changes++);
    el.addEventListener('lr-data-view-change-request', () => { el.view = 'pie'; }, { once: true });
    await showView(el, 'bar');
    expect(el.view).to.equal('pie');
    el.addEventListener('lr-data-view-column-change-request', () => { el.valueColumn = 'sales'; }, { once: true });
    await chooseOption(picker(el)!, 'visits');
    await el.updateComplete;
    expect(el.valueColumn).to.equal('sales');
    expect(picker(el)!.value).to.equal('sales');
    expect(changes).to.equal(0);
  });

  it('keeps internal widget, picker and export events inside the component', async () => {
    const el = await mount();
    const leaked: string[] = [];
    for (const type of ['lr-widget-view-change-request', 'lr-widget-view-change', 'lr-activate', 'lr-change-request',
      'lr-change', 'lr-input', 'change', 'input', 'lr-show', 'lr-hide']) {
      el.addEventListener(type, () => leaked.push(type));
    }
    await showView(el, 'bar');
    await chooseOption(picker(el)!, 'visits');
    await el.updateComplete;
    expect(leaked).to.deep.equal([]);
  });

  it('applies a programmatic view silently and falls back to the table while the data does not suit it', async () => {
    const el = await mount();
    let events = 0;
    el.addEventListener('lr-data-view-change', () => events++);
    el.view = 'pie';
    await el.updateComplete;
    expect(chart(el)!.type).to.equal('pie');
    el.rows = [{ region: 'a', sales: -1, visits: -2 }];
    await el.updateComplete;
    expect(el.view).to.equal('pie');
    expect(el.activeView).to.equal('table');
    expect(el.availableViews).to.deep.equal(['table', 'bar']);
    el.rows = ROWS;
    await el.updateComplete;
    expect(el.activeView).to.equal('pie');
    expect(events).to.equal(0);
  });

  it('honours the views subset', async () => {
    const el = await mount(html`<lr-data-view views="table pie" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    expect(el.availableViews).to.deep.equal(['table', 'pie']);
    expect(toggles(el).map((button) => button.dataset['viewId'])).to.deep.equal(['table', 'pie']);
    el.view = 'bar';
    await el.updateComplete;
    expect(el.activeView).to.equal('table');
  });

  it('skips NaN and missing values in charts and groups the pie tail into Others', async () => {
    const rows = [
      ...Array.from({ length: 8 }, (_, index) => ({ region: `r${index}`, sales: (index + 1) * 10, visits: 1 })),
      { region: 'nan', sales: Number.NaN, visits: 1 },
      { region: 'gap', sales: null, visits: 1 },
    ];
    const el = await mount(html`<lr-data-view view="pie" max-slices="4" .columns=${[{ id: 'region' }, { id: 'sales', type: 'number' }]} .rows=${rows}></lr-data-view>`);
    expect(chart(el)!.labels).to.deep.equal(['r7', 'r6', 'r5', 'Others']);
    expect(chart(el)!.datasets[0]!.data).to.deep.equal([80, 70, 60, 150]);
    el.view = 'bar';
    await el.updateComplete;
    expect(chart(el)!.labels).to.have.length(8);
    expect(chart(el)!.labels).to.not.include('nan');
  });

  it('is accessible in the bar and pie views', async () => {
    const el = await mount();
    for (const view of ['bar', 'pie'] as const) {
      await showView(el, view);
      expect(chart(el)!.type).to.equal(view);
      await waitUntil(() => chart(el)!.shadowRoot?.querySelector('svg') !== null, `${view} plot rendered`);
      expect(chart(el)!.getAttribute('aria-label')).to.equal(`Sales by region — ${view === 'bar' ? 'Bar chart' : 'Pie chart'}`);
      await expect(el).to.be.accessible();
    }
  });

  it('picks the value column through a cancelable request and lists only columns the view can chart', async () => {
    const rows = [{ region: 'a', sales: 5, visits: 2, delta: -3 }, { region: 'b', sales: 7, visits: 1, delta: 4 }];
    const columns = [...COLUMNS, { id: 'delta', label: 'Delta' }];
    const el = await mount(html`<lr-data-view view="bar" .columns=${columns} .rows=${rows}></lr-data-view>`);
    const options = () => Array.from(picker(el)!.querySelectorAll('[value]'), (option) => option.getAttribute('value'));
    expect(options()).to.deep.equal(['sales', 'visits', 'delta']);
    expect(picker(el)!.value).to.equal('sales');
    const vetoed = (event: Event) => event.preventDefault();
    el.addEventListener('lr-data-view-column-change-request', vetoed);
    await chooseOption(picker(el)!, 'delta');
    await el.updateComplete;
    expect(el.valueColumn).to.equal(null);
    expect(chart(el)!.datasets[0]!.label).to.equal('Sales');
    el.removeEventListener('lr-data-view-column-change-request', vetoed);
    picker(el)!.open = false;
    await picker(el)!.updateComplete;
    const change = oneEvent(el, 'lr-data-view-column-change');
    await chooseOption(picker(el)!, 'delta');
    expect((await change).detail).to.deep.equal({ column: 'delta', previousColumn: 'sales' });
    await el.updateComplete;
    expect(el.valueColumn).to.equal('delta');
    expect(chart(el)!.datasets[0]!.data).to.deep.equal([-3, 4]);
    await showView(el, 'pie');
    expect(options()).to.deep.equal(['sales', 'visits']);
    expect(chart(el)!.datasets[0]!.label).to.equal('Sales');
    await showView(el, 'bar');
    expect(el.resolvedValueColumn).to.equal('delta');
    expect(chart(el)!.datasets[0]!.data).to.deep.equal([-3, 4]);
  });

  it('hides the picker for a single numeric column', async () => {
    const el = await mount(html`<lr-data-view view="bar" .columns=${COLUMNS.slice(0, 2)} .rows=${ROWS}></lr-data-view>`);
    expect(picker(el) === null).to.equal(true);
  });

  it('offers data formats in every view and image formats for charts', async () => {
    const el = await mount();
    expect(formatIds(el)).to.deep.equal(['csv', 'xlsx']);
    await showView(el, 'bar');
    expect(formatIds(el)).to.deep.equal(['csv', 'xlsx', 'svg', 'png']);
    el.withoutExport = true;
    await el.updateComplete;
    expect(exporter(el) === null).to.equal(true);
  });

  it('downloads the raw values of every column as CSV from the table view', async () => {
    const el = await mount(html`<lr-data-view filename="sales" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    const requested = oneEvent(el, 'lr-export-request');
    const complete = oneEvent(el, 'lr-export-complete');
    const download = await captureDownload(() => chooseFormat(el, 'csv'));
    expect((await requested).detail).to.deep.equal({ format: 'csv', view: 'table' });
    expect((await complete).detail).to.deep.equal({ format: 'csv' });
    expect(download.name).to.equal('sales.csv');
    expect(download.text).to.equal('Region,Sales,Visits\r\nNorth,1234.5,3\r\nSouth,300,1\r\nEast,200,8');
  });

  it('writes typed worksheet cells and literal formula-like text in a real XLSX package', async () => {
    const columns = ['=Header', 'Number', 'Boolean', 'Empty', 'Infinite'].map(id => ({ id }));
    const rows = [{ '=Header': '=1+2', Number: -12.5, Boolean: false, Empty: null, Infinite: Infinity }];
    const el = await mount(html`<lr-data-view lang="de" filename="report" .columns=${columns} .rows=${rows}></lr-data-view>`);
    const done = oneEvent(el, 'lr-export-complete');
    const download = await captureDownload(() => chooseFormat(el, 'xlsx'));
    expect((await done).detail.format).to.equal('xlsx');
    expect(download.name).to.equal('report.xlsx');
    expect(download.blob?.type).to.equal('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    const files = unzipSync(new Uint8Array(await download.blob!.arrayBuffer()));
    expect(Object.keys(files)).to.include.members(['[Content_Types].xml', 'xl/workbook.xml', 'xl/worksheets/sheet1.xml']);
    const sheet = new DOMParser().parseFromString(strFromU8(files['xl/worksheets/sheet1.xml']!), 'application/xml');
    const cell = (address: string) => sheet.querySelector(`c[r="${address}"]`);
    expect(cell('A1')?.textContent).to.equal('=Header');
    expect(cell('A2')?.textContent).to.equal('=1+2');
    expect(cell('A2')?.getAttribute('t')).to.equal('str');
    expect(sheet.querySelectorAll('f').length).to.equal(0);
    expect(cell('B2')?.textContent).to.equal('-12.5');
    expect(cell('C2')?.getAttribute('t')).to.equal('b');
    expect(cell('C2')?.textContent).to.equal('0');
    expect(cell('D2') === null && cell('E2') === null).to.equal(true);
  });

  it('exports Date cells as ISO 8601 text in CSV and XLSX', async () => {
    const rows = [{ item: 'Audit', at: new Date(Date.UTC(2026, 0, 5, 8, 30)) }, { item: 'Draft', at: new Date(NaN) }];
    const el = await mount(html`<lr-data-view .columns=${[{ id: 'item' }, { id: 'at' }]} .rows=${rows}></lr-data-view>`);
    const csv = await captureDownload(() => chooseFormat(el, 'csv'));
    expect(csv.text).to.equal('item,at\r\nAudit,2026-01-05T08:30:00.000Z\r\nDraft,');
    const done = oneEvent(el, 'lr-export-complete');
    const workbook = await captureDownload(() => chooseFormat(el, 'xlsx'));
    await done;
    const files = unzipSync(new Uint8Array(await workbook.blob!.arrayBuffer()));
    const sheet = new DOMParser().parseFromString(strFromU8(files['xl/worksheets/sheet1.xml']!), 'application/xml');
    expect(sheet.querySelector('c[r="B2"]')?.textContent).to.equal('2026-01-05T08:30:00.000Z');
  });

  it('rejects oversized workbooks before serializing or silently dropping cells', () => {
    let calls = 0;
    const unexpected = () => { calls++; throw new Error('writer called'); };
    const writer = { write: unexpected, utils: { aoa_to_sheet: unexpected, book_new: unexpected, book_append_sheet: unexpected } };
    expect(() => writeWorkbook(writer, Array<string>(100).fill('X'), 2500, unexpected)).to.throw(RangeError);
    expect(() => writeWorkbook(writer, ['X'], 1, () => 'x'.repeat(32_768))).to.throw(RangeError);
    const long = 'x'.repeat(32_000);
    expect(() => writeWorkbook(writer, ['X'], 125, () => long)).to.throw(RangeError);
    expect(calls).to.equal(0);
  });

  it('reports an unavailable writer and skips loading on a veto', async () => {
    const el = await mount();
    let loads = 0;
    workbookWriter.override(async () => { loads++; return {}; });
    try {
      el.addEventListener('lr-export-request', event => event.preventDefault(), { once: true });
      await chooseFormat(el, 'xlsx');
      expect(loads).to.equal(0);
      const error = oneEvent(el, 'lr-export-error');
      await chooseFormat(el, 'xlsx');
      expect((await error).detail.format).to.equal('xlsx');
      expect(loads).to.equal(1);
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('span[slot=actions]')?.textContent).to.equal('Export failed');
    } finally { workbookWriter.override(); }
  });

  it('a reentrant CSV request supersedes the pending workbook request', async () => {
    const el = await mount();
    let loads = 0;
    workbookWriter.override(async () => { loads++; return {}; });
    const formats: string[] = [];
    el.addEventListener('lr-export-request', event => {
      formats.push(event.detail.format);
      if (event.detail.format === 'xlsx') {
        exporter(el)!.dispatchEvent(new CustomEvent('lr-export-request', {
          detail: { format: 'csv' }, bubbles: true, composed: true, cancelable: true,
        }));
      }
    });
    try {
      await chooseFormat(el, 'xlsx');
      expect(formats).to.deep.equal(['xlsx', 'csv']);
      expect(loads).to.equal(0);
    } finally { workbookWriter.override(); }
  });

  it('drops a delayed workbook when the active view changes', async () => {
    const el = await mount();
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    let started = false;
    workbookWriter.override(async () => { started = true; await pending; return import('xlsx'); });
    let downloads = 0;
    const restore = stubAnchorClick(() => { downloads++; });
    try {
      await chooseFormat(el, 'xlsx');
      await waitUntil(() => started, 'the writer was requested');
      await showView(el, 'bar');
      release();
      await workbookWriter.get();
      expect(downloads).to.equal(0);
    } finally { release(); workbookWriter.override(); restore(); }
  });

  it('cancels a download from lr-export-request', async () => {
    const el = await mount();
    expect(exporter(el)?.localName).to.equal('lr-export-button');
    el.addEventListener('lr-export-request', (event) => event.preventDefault());
    let started = false;
    const restore = stubAnchorClick(() => { started = true; });
    try {
      await chooseFormat(el, 'csv');
      await el.updateComplete;
    } finally {
      restore();
    }
    expect(started).to.equal(false);
  });

  it('uses the host accessible name for the table and plotted chart', async () => {
    const el = await mount();
    el.setAttribute('aria-label', 'Regional breakdown');
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="table"]')?.getAttribute('aria-label')).to.equal('Regional breakdown');
    await showView(el, 'bar');
    expect(chart(el)!.getAttribute('aria-label')).to.equal('Regional breakdown — Bar chart');
  });

  it('abandons a user view change if its listener removes the proposed data', async () => {
    const el = await mount();
    let changes = 0;
    el.addEventListener('lr-data-view-change', () => { changes++; });
    el.addEventListener('lr-data-view-change-request', () => { el.rows = []; }, { once: true });
    toggle(el, 'bar').click();
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(el.view).to.equal('table');
  });

  it('restores the requested chart after a views restriction is removed', async () => {
    const el = await mount();
    el.view = 'pie';
    el.setAttribute('views', 'table');
    await el.updateComplete;
    expect(el.activeView).to.equal('table');
    el.removeAttribute('views');
    await el.updateComplete;
    expect(el.activeView).to.equal('pie');
  });

  it('repairs keyboard focus when the value picker disappears', async () => {
    const el = await mount();
    await showView(el, 'bar');
    const trigger = picker(el)!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    await focusByKeyboard(trigger);
    el.columns = COLUMNS.slice(0, 2);
    await el.updateComplete;
    await waitUntil(() => widget(el).shadowRoot!.activeElement === toggle(el, 'bar'), 'the selected toggle receives focus');
  });

  it('moves focus from the picker to the remaining view when every header control disappears', async () => {
    const el = await mount(html`<lr-data-view view="bar" without-export .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    const trigger = picker(el)!.shadowRoot!.querySelector<HTMLElement>('[part="trigger"]')!;
    await focusByKeyboard(trigger);
    el.rows = [{ region: 'North', sales: null, visits: null }];
    await el.updateComplete;
    expect(el.activeView).to.equal('table');
    const view = el.shadowRoot!.querySelector<HTMLElement>('[part="view"]')!;
    await waitUntil(() => el.shadowRoot!.activeElement === view, 'the remaining view receives focus');
    expect(view.tabIndex).to.equal(-1);
  });

  for (const method of ['text', 'download'] as const) {
    it(`keeps CSV columns, rows and formatting together during cell conversion (${method})`, async () => {
      let replace: (() => void) | undefined;
      const label = { toString() { replace?.(); return 'North'; } };
      const el = await mount(html`<lr-data-view lang="de" delimiter="auto" .columns=${COLUMNS}
        .rows=${[{ region: label, sales: 3.5, visits: 4 }]}></lr-data-view>`);
      const options = { delimiter: 'auto', lineEnding: '\r\n' };
      replace = () => {
        replace = undefined;
        el.columns = [{ id: 'next', label: 'Next' }];
        el.rows = [{ next: 'Later' }];
        el.lang = 'en';
        options.lineEnding = '\n';
      };
      const csv = method === 'text' ? el.exportData('csv', options) :
        (await captureDownload(() => chooseFormat(el, 'csv'))).text;
      expect(csv).to.equal('Region;Sales;Visits\r\nNorth;3,5;4');
      expect(el.exportData('csv')).to.equal('Next\r\nLater');
    });
  }

  it('downloads the current model when a click precedes its pending render', async () => {
    const el = await mount();
    const button = exporter(el)!;
    button.open = true;
    await button.updateComplete;
    const trigger = button.shadowRoot!.querySelector<HTMLElement>('[part~="menu-item"]')!;
    const download = await captureDownload(() => {
      el.columns = [{ id: 'value', label: 'Value' }, { id: 'count', label: 'Count' }];
      el.rows = [{ value: 'North', count: 2 }];
      el.delimiter = ';';
      el.filename = 'counts';
      trigger.click();
    });
    expect(download.text).to.equal('Value;Count\r\nNorth;2');
    expect(download.name).to.equal('counts.csv');
  });

  it('keeps label markup as text and treats unprintable labels as missing', async () => {
    const label = '<img alt="Region">';
    const el = await mount(html`<lr-data-view view="bar" .columns=${COLUMNS}
      .rows=${[{ region: label, sales: 2 }, { region: Object.create(null), sales: 3 }]}></lr-data-view>`);
    expect(chart(el)!.labels).to.deep.equal([label, '']);
    expect(chart(el)!.shadowRoot!.querySelector('img') === null).to.equal(true);
    expect(el.exportData('csv')).to.include('\r\n,3,');
  });

  it('honors the chart height token and an explicit height', async () => {
    const el = await mount();
    el.style.setProperty('--lr-data-view-chart-height', '236px');
    await showView(el, 'bar');
    expect(getComputedStyle(chart(el)!).height).to.equal('236px');
    el.chartHeight = '175px';
    await el.updateComplete;
    expect(getComputedStyle(chart(el)!).height).to.equal('175px');
  });

  it('exports only own data fields and never invokes an accessor', async () => {
    let reads = 0;
    const row = Object.create({ inherited: 'Prototype' }) as Record<string, unknown>;
    Object.defineProperty(row, 'accessor', { get() { reads++; return 'Accessor'; } });
    row['name'] = 'North';
    const columns = [{ id: 'name' }, { id: 'inherited' }, { id: 'accessor' }];
    const el = await mount(html`<lr-data-view .columns=${columns} .rows=${[row]}></lr-data-view>`);
    const csv = 'name,inherited,accessor\r\nNorth,,';
    expect(el.exportData('csv')).to.equal(csv);
    const download = await captureDownload(() => chooseFormat(el, 'csv'));
    expect(download.text).to.equal(csv);
    expect(reads).to.equal(0);
  });

  for (const outcome of ['ready', 'failed'] as const) {
    it(`ignores a ${outcome} PNG snapshot after its source data changes`, async () => {
      const el = await mount();
      await showView(el, 'bar');
      const originalChart = chart(el)!;
      let finish!: (value: string) => void;
      let fail!: (error: Error) => void;
      let capturing = false;
      const snapshot = new Promise<string>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      });
      const exportData = originalChart.exportData;
      const snapshotPng = originalChart.snapshotPng;
      const outcomes: string[] = [];
      let downloads = 0;
      const restore = stubAnchorClick(() => { downloads++; });
      el.addEventListener('lr-export-complete', event => outcomes.push(event.type));
      el.addEventListener('lr-export-error', event => outcomes.push(event.type));
      try {
        originalChart.exportData = () => '';
        originalChart.snapshotPng = () => { capturing = true; return snapshot; };
        await chooseFormat(el, 'png');
        await waitUntil(() => capturing, 'the chart started the PNG snapshot');
        el.rows = [{ region: 'West', sales: 7, visits: 2 }];
        await el.updateComplete;
        if (outcome === 'ready') finish('data:image/png;base64,iVBORw0KGgo=');
        else fail(new Error('Previous snapshot canceled'));
        await snapshot.catch(() => undefined);
        expect(downloads).to.equal(0);
        expect(outcomes).to.deep.equal([]);
        expect(chart(el)!.labels).to.deep.equal(['West']);
      } finally {
        finish('');
        originalChart.exportData = exportData;
        originalChart.snapshotPng = snapshotPng;
        restore();
      }
    });
  }

  it('discards an image export if its request listener replaces the active view', async () => {
    const el = await mount();
    await showView(el, 'bar');
    let downloads = 0;
    const restore = stubAnchorClick(() => { downloads++; });
    try {
      el.addEventListener('lr-export-request', () => { el.view = 'pie'; }, { once: true });
      await chooseFormat(el, 'svg');
      await el.updateComplete;
      expect(downloads).to.equal(0);
      el.view = 'table';
      expect(el.exportData('svg')).to.equal('');
    } finally { restore(); }
  });

  it('reports one CSV download error and lets the user retry with the chosen delimiter', async () => {
    const el = await mount();
    el.setAttribute('delimiter', 'tab');
    el.filename = ' ';
    await el.updateComplete;
    const failure = new Error('Download unavailable');
    const errors: unknown[] = [];
    const completed: string[] = [];
    el.addEventListener('lr-export-error', event => errors.push(event.detail));
    el.addEventListener('lr-export-complete', event => completed.push(event.detail.format));
    const restore = stubAnchorClick(() => { throw failure; });
    try {
      await chooseFormat(el, 'csv');
      expect(errors).to.deep.equal([{ format: 'csv', error: failure }]);
      expect(completed).to.deep.equal([]);
      await waitUntil(() => announced().includes('Export failed'), 'download failure announced');
    } finally { restore(); }
    const saved = await captureDownload(() => chooseFormat(el, 'csv'));
    expect(saved.name).to.equal('data.csv');
    expect(saved.text.split('\r\n').slice(0, 2)).to.deep.equal(['Region\tSales\tVisits', 'North\t1234.5\t3']);
    expect(completed).to.deep.equal(['csv']);
    expect(errors).to.have.length(1);
  });

  it('keeps the previous value column when its requested replacement no longer fits the data', async () => {
    const el = await mount();
    await showView(el, 'bar');
    const pickerBefore = picker(el)!;
    let changes = 0;
    el.addEventListener('lr-data-view-column-change', () => { changes++; });
    el.addEventListener('lr-data-view-column-change-request', () => {
      el.columns = COLUMNS.filter(column => column.id !== 'visits');
    }, { once: true });
    await chooseOption(pickerBefore, 'visits');
    await el.updateComplete;
    expect(changes).to.equal(0);
    expect(el.valueColumn).to.equal(null);
    expect(el.resolvedValueColumn).to.equal('sales');
    expect(chart(el)!.datasets[0]!.data).to.deep.equal([1234.5, 300, 200]);
    expect(picker(el) === null).to.equal(true);
  });

  it('announces view changes in the new document after adoption', async () => {
    const el = await mount();
    el.strings = { dataViewViewChanged: 'Adopted panel now shows {view}' };
    const frame = await fixture<HTMLIFrameElement>(html`<iframe title="Data panel"></iframe>`);
    const destination = frame.contentDocument!;
    try {
      destination.body.append(destination.adoptNode(el));
      await el.updateComplete;
      await showView(el, 'bar');
      await waitUntil(() => Array.from(destination.querySelectorAll('[data-lr-live-region]'))
        .some(region => region.textContent?.includes('Adopted panel now shows Bar chart')), 'view announced in the new document');
      expect(el.activeView).to.equal('bar');
      expect(announced()).to.not.include('Adopted panel now shows');
    } finally { el.remove(); }
  });

  it('uses the effective locale for automatic CSV delimiters and decimal marks', async () => {
    const el = await mount(html`<lr-data-view lang="de" delimiter="auto" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    const csv = el.exportData('csv', { delimiter: 'auto' });
    expect(csv).to.include('North;1234,5;3');
    const download = await captureDownload(() => chooseFormat(el, 'csv'));
    expect(download.text).to.equal(csv);
    expect(el.exportData('csv', { delimiter: ';', decimal: '.' })).to.include('North;1234.5;3');
  });

  it('downloads a PNG rendered by the active chart', async () => {
    const el = await mount();
    await showView(el, 'bar');
    const download = await captureDownload(() => chooseFormat(el, 'png'));
    expect(download.name).to.equal('data.png');
    expect(download.href.startsWith('data:image/png;base64,iVBORw0KGgo')).to.equal(true);
  });

  it('forwards additional header actions and custom empty content after mount', async () => {
    const el = await mount(html`<lr-data-view label="Sales" without-export></lr-data-view>`);
    const action = document.createElement('button');
    action.slot = 'actions';
    action.textContent = 'Print';
    const empty = document.createElement('span');
    empty.slot = 'empty';
    empty.textContent = 'Nothing recorded';
    el.append(action, empty);
    await waitUntil(() => action.getBoundingClientRect().width > 0 && empty.getBoundingClientRect().width > 0);
    expect(el.shadowRoot!.querySelector('[part~="empty"]') !== null).to.equal(true);
    el.columns = COLUMNS;
    el.rows = ROWS;
    await el.updateComplete;
    expect(empty.getBoundingClientRect().width).to.equal(0);
    expect(action.getBoundingClientRect().width).to.be.greaterThan(0);
  });

  it('offers the fullscreen control when expandable and keeps the selected view', async () => {
    const el = await mount();
    const control = () => widget(el).shadowRoot!.querySelector<HTMLButtonElement>('[part="fullscreen-button"]');
    expect(control() === null).to.equal(true);
    el.setAttribute('expandable', '');
    await showView(el, 'bar');
    expect(control() !== null).to.equal(true);
    control()!.click();
    await widget(el).updateComplete;
    expect(widget(el).fullscreen).to.equal(true);
    expect(el.activeView).to.equal('bar');
    control()!.click();
    await widget(el).updateComplete;
    expect(widget(el).fullscreen).to.equal(false);
  });

  it('downloads the active chart as SVG', async () => {
    const el = await mount();
    await showView(el, 'bar');
    await waitUntil(() => chart(el)!.shadowRoot?.querySelector('[part="bar"]') != null, 'bars rendered');
    await chart(el)!.updateComplete;
    const download = await captureDownload(() => chooseFormat(el, 'svg'));
    expect(download.name).to.equal('data.svg');
    expect(download.text.startsWith('<svg')).to.equal(true);
    // The saved file is the standalone form: no token reference survives and the bar paint is concrete.
    expect(download.text.includes('var(')).to.equal(false);
    expect(download.text).to.equal(el.exportData('svg', { standalone: true }));
    const bar = chart(el)!.shadowRoot!.querySelector('[part="bar"]')!;
    const parsed = new DOMParser().parseFromString(download.text, 'image/svg+xml');
    expect(parsed.querySelector('[part="bar"]')!.getAttribute('fill')).to.equal(getComputedStyle(bar).fill);
  });

  it('still exports the visible chart after a move in the document', async () => {
    const el = await mount();
    await showView(el, 'bar');
    await waitUntil(() => chart(el)!.shadowRoot?.querySelector('[part="bar"]') != null, 'bars rendered');
    await chart(el)!.updateComplete;
    const next = document.createElement('div');
    el.parentElement!.append(next);
    next.append(el);
    await el.updateComplete;
    await waitUntil(() => chart(el)?.shadowRoot?.querySelector('[part="bar"]') != null, 'the chart is still shown');
    await chart(el)!.updateComplete;
    expect(el.exportData('svg').startsWith('<svg')).to.equal(true);
  });

  it('returns standalone SVG from exportData(\'svg\') by default and raw markup when standalone is false', async () => {
    const el = await mount();
    await showView(el, 'bar');
    await waitUntil(() => chart(el)!.shadowRoot?.querySelector('[part="bar"]') != null, 'bars rendered');
    await chart(el)!.updateComplete;
    const standalone = el.exportData('svg');
    expect(standalone).to.equal(chart(el)!.exportStandaloneSvg());
    expect(standalone.includes('var(')).to.equal(false);
    expect(el.exportData('svg', { standalone: true })).to.equal(standalone);
    const raw = el.exportData('svg', { standalone: false });
    expect(raw).to.equal(chart(el)!.exportData('svg', { standalone: false }));
    expect(raw.includes('var(')).to.equal(true);
  });

  it('downloads the chart PNG data URL and fails closed when the chart returns no PNG', async () => {
    const el = await mount();
    await showView(el, 'pie');
    const target = chart(el)!;
    const original = target.exportData;
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    try {
      (target as unknown as { exportData: (format: string) => string }).exportData = (format) => (format === 'png' ? png : '');
      const download = await captureDownload(() => chooseFormat(el, 'png'));
      expect(download).to.include({ name: 'data.png', href: png });
      (target as unknown as { exportData: (format: string) => string }).exportData = () => 'label,Sales\r\nNorth,1';
      const failed = oneEvent(el, 'lr-export-error');
      await chooseFormat(el, 'png');
      expect((await failed).detail.format).to.equal('png');
      await waitUntil(() => announced().includes('Export failed'), 'failure announced');
    } finally {
      target.exportData = original;
    }
  });

  it('exports CSV text from exportData() with the given delimiter and never mutates host rows', async () => {
    const el = await mount();
    expect(el.exportData('csv', { delimiter: ';' })).to.equal('Region;Sales;Visits\r\nNorth;1234.5;3\r\nSouth;300;1\r\nEast;200;8');
    expect(el.exportData('svg')).to.equal('');
    expect(ROWS[0]).to.deep.equal({ region: 'North', sales: 1234.5, visits: 3 });
  });

  it('formats table numbers in the effective locale and keeps a caller format', async () => {
    const columns = [{ id: 'region' }, { id: 'sales', format: (value: unknown) => `€${String(value)}` }, { id: 'visits' }];
    const el = await mount(html`<lr-data-view lang="de" .columns=${columns}
      .rows=${[{ region: 'a', sales: 5, visits: 1234.5 }]}></lr-data-view>`);
    const table = el.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
    await waitUntil(() => table.shadowRoot?.querySelector('[part~="row"]'), 'row rendered');
    const cells = Array.from(table.shadowRoot!.querySelectorAll('[part~="row"] [part~="cell"]'), (cell) => cell.textContent?.trim());
    expect(cells).to.deep.equal(['a', '€5', '1.234,5']);
  });

  it('mirrors the toggle order under RTL', async () => {
    const el = await mount(html`<div dir="rtl"><lr-data-view .columns=${COLUMNS} .rows=${ROWS}></lr-data-view></div>`)
      .then(() => document.querySelector<LyraDataView>('div[dir="rtl"] lr-data-view')!);
    await el.updateComplete;
    const [table, bar] = toggles(el).map((button) => button.getBoundingClientRect());
    expect(table!.left).to.be.greaterThan(bar!.left);
  });

  it('fits a 320px allocation with the picker and every toggle', async () => {
    const holder = await fixture<HTMLDivElement>(html`<div style="inline-size: 320px">
      <lr-data-view view="bar" label="A long analytics panel title" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>
    </div>`);
    const el = holder.querySelector<LyraDataView>('lr-data-view')!;
    await el.updateComplete;
    expect(picker(el)).to.not.equal(null);
    const host = el.getBoundingClientRect();
    for (const part of [picker(el)!, chart(el)!, ...toggles(el)]) {
      const box = part.getBoundingClientRect();
      expect(box.left >= host.left - 1 && box.right <= host.right + 1, part.localName).to.equal(true);
    }
    expect(el.scrollWidth).to.be.at.most(el.clientWidth + 1);
  });

  it('ignores view requests from slotted lr-widget children in empty and actions slots', async () => {
    const emptyHost = await mount(html`
      <lr-data-view .columns=${COLUMNS} .rows=${[]}>
        <lr-widget
          slot="empty"
          .activeViewId=${'bar'}
          .views=${[{ viewId: 'bar', label: 'Inner bar' }, { viewId: 'pie', label: 'Inner pie' }]}
        ></lr-widget>
      </lr-data-view>
    `);
    const outerRequests: string[] = [];
    emptyHost.addEventListener('lr-data-view-change-request', () => outerRequests.push('empty'));
    const emptyWidget = emptyHost.querySelector<LyraWidget>('lr-widget[slot="empty"]')!;
    await emptyWidget.updateComplete;
    const emptyPie = Array.from(emptyWidget.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="view-toggle"]'))
      .find((button) => button.dataset['viewId'] === 'pie')!;
    emptyPie.click();
    await emptyWidget.updateComplete;
    await emptyHost.updateComplete;
    expect(emptyWidget.activeViewId).to.equal('pie');
    expect(emptyHost.view).to.equal('table');
    expect(outerRequests).to.deep.equal([]);

    const actionsHost = await mount(html`
      <lr-data-view .columns=${COLUMNS} .rows=${ROWS}>
        <lr-widget
          slot="actions"
          .activeViewId=${'table'}
          .views=${[{ viewId: 'table', label: 'A' }, { viewId: 'bar', label: 'B' }]}
        ></lr-widget>
      </lr-data-view>
    `);
    actionsHost.addEventListener('lr-data-view-change-request', () => outerRequests.push('actions'));
    const actionWidget = actionsHost.querySelector<LyraWidget>('lr-widget[slot="actions"]')!;
    await actionWidget.updateComplete;
    const actionBar = Array.from(actionWidget.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="view-toggle"]'))
      .find((button) => button.dataset['viewId'] === 'bar')!;
    actionBar.click();
    await actionWidget.updateComplete;
    await actionsHost.updateComplete;
    expect(actionWidget.activeViewId).to.equal('bar');
    expect(actionsHost.view).to.equal('table');
    expect(outerRequests).to.deep.equal([]);
  });

  it('forwards default English strings and .strings overrides to all composed children', async () => {
    const emptyEl = await mount(html`<lr-data-view .columns=${COLUMNS} .rows=${[]}></lr-data-view>`);
    const emptyTable = () => emptyEl.shadowRoot!.querySelector<HTMLElement & { updateComplete: Promise<boolean> }>('[part="table"]')!;
    await emptyTable().updateComplete;
    expect(emptyTable().shadowRoot!.querySelector('lr-empty')!.getAttribute('heading')).to.equal('No data');
    expect(exporter(emptyEl)!.shadowRoot!.querySelector('[part="menu"]')!.getAttribute('aria-label')).to.equal('Download format');

    emptyEl.strings = {
      noData: 'CUSTOM-NO-DATA',
      exportFormatMenuLabel: 'CUSTOM-MENU[{label}]',
      widgetViewGroup: 'CUSTOM-VIEWS',
      exportFailed: 'CUSTOM-EXPORT-FAILED',
    };
    await emptyEl.updateComplete;
    await emptyTable().updateComplete;
    await exporter(emptyEl)!.updateComplete;
    expect(emptyTable().shadowRoot!.querySelector('lr-empty')!.getAttribute('heading')).to.equal('CUSTOM-NO-DATA');
    expect(exporter(emptyEl)!.shadowRoot!.querySelector('[part="menu"]')!.getAttribute('aria-label')).to.equal('CUSTOM-MENU[Download]');

    const el = await mount();
    await widget(el).updateComplete;
    expect(widget(el).shadowRoot!.querySelector('[part="view-toggles"]')!.getAttribute('aria-label')).to.equal('Panel view');
    el.strings = {
      widgetViewGroup: 'CUSTOM-VIEWS',
      exportFormatMenuLabel: 'CUSTOM-MENU[{label}]',
      exportFailed: 'CUSTOM-EXPORT-FAILED',
      noData: 'CUSTOM-NO-DATA',
    };
    await el.updateComplete;
    await widget(el).updateComplete;
    await exporter(el)!.updateComplete;
    expect(widget(el).shadowRoot!.querySelector('[part="view-toggles"]')!.getAttribute('aria-label')).to.equal('CUSTOM-VIEWS');
    expect(exporter(el)!.shadowRoot!.querySelector('[part="menu"]')!.getAttribute('aria-label')).to.equal('CUSTOM-MENU[Download]');

    await showView(el, 'bar');
    await picker(el)!.updateComplete;
    await chart(el)!.updateComplete;
    expect(picker(el)!.strings['noData']).to.equal('CUSTOM-NO-DATA');
    expect(chart(el)!.strings['noData']).to.equal('CUSTOM-NO-DATA');

    const target = chart(el)!;
    const original = target.exportData;
    try {
      (target as unknown as { exportData: () => string }).exportData = () => 'not-a-png';
      const failed = oneEvent(el, 'lr-export-error');
      await chooseFormat(el, 'png');
      await failed;
      await el.updateComplete;
      expect(widget(el).textContent).to.include('CUSTOM-EXPORT-FAILED');
      await waitUntil(() => announced().includes('CUSTOM-EXPORT-FAILED'), 'custom export failure was not announced');
    } finally {
      target.exportData = original;
    }
  });

  it('repairs invalid view attributes on mount and after mount while preserving same-value listener control', async () => {
    const initial = await mount(html`<lr-data-view view="invalid" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    expect(initial.view).to.equal('table');
    expect(initial.getAttribute('view')).to.equal('table');

    initial.setAttribute('view', 'invalid');
    await initial.updateComplete;
    expect(initial.view).to.equal('table');
    expect(initial.getAttribute('view')).to.equal('table');

    initial.view = 'bar';
    await initial.updateComplete;
    initial.setAttribute('view', 'unknown');
    await initial.updateComplete;
    expect(initial.view).to.equal('table');
    expect(initial.getAttribute('view')).to.equal('table');

    initial.addEventListener('lr-data-view-change-request', () => {
      initial.view = 'table';
    }, { once: true });
    toggle(initial, 'bar').click();
    await initial.updateComplete;
    expect(initial.view).to.equal('table');
  });

  it('snapshots and normalizes views safely from attributes, arrays, getters, and hostile proxies', async () => {
    const el = await mount();
    const raw = ['pie', 'bogus', 'bar', 'pie'];
    el.views = raw as unknown as LyraDataView['views'];
    raw.push('table');
    await el.updateComplete;
    expect(el.views).to.deep.equal(['bar', 'pie']);
    expect(Object.isFrozen(el.views)).to.equal(true);
    expect(el.availableViews).to.deep.equal(['table', 'bar', 'pie']);

    const same = ['bar'] as const;
    el.views = same;
    await el.updateComplete;
    el.views = same;
    expect(el.isUpdatePending).to.equal(false);

    let getterReads = 0;
    const withGetter: unknown[] = ['pie'];
    Object.defineProperty(withGetter, 1, {
      enumerable: true,
      get() {
        getterReads += 1;
        return 'bar';
      },
    });
    el.views = withGetter as unknown as LyraDataView['views'];
    await el.updateComplete;
    expect(getterReads).to.equal(0);
    expect(el.views).to.deep.equal(['pie']);

    const hostile = new Proxy([], {
      get() { throw new Error('proxy get'); },
      getOwnPropertyDescriptor() { throw new Error('proxy descriptor'); },
    });
    el.views = hostile as unknown as LyraDataView['views'];
    await el.updateComplete;
    expect(el.views).to.deep.equal(['table', 'bar', 'pie']);

    const replacement: LyraDataView['views'] = ['bar'];
    const reentrant = new Proxy(['pie'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') el.views = replacement;
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    el.views = reentrant as unknown as LyraDataView['views'];
    await el.updateComplete;
    expect(el.views).to.deep.equal(['bar']);
  });

  it('formats and end-aligns table numbers on all-numeric datasets without changing numericColumns', async () => {
    const el = await mount(html`
      <lr-data-view
        lang="de"
        .columns=${[{ id: 'year', label: 'Year' }, { id: 'sales', label: 'Sales' }]}
        .rows=${[{ year: 2024, sales: 1234.5 }]}
      ></lr-data-view>
    `);
    expect(el.numericColumns).to.deep.equal([]);
    expect(el.availableViews).to.deep.equal(['table']);
    const table = el.shadowRoot!.querySelector<HTMLElement>('[part="table"]')!;
    await waitUntil(() => table.shadowRoot?.querySelector('[part~="row"]'), 'row rendered');
    const cells = Array.from(table.shadowRoot!.querySelectorAll<HTMLElement>('[part~="row"] [part~="cell"]'));
    expect(cells.map((cell) => cell.textContent?.trim())).to.deep.equal(['2.024', '1.234,5']);
    expect(cells.map((cell) => cell.getAttribute('data-align'))).to.deep.equal(['end', 'end']);
  });

  it('awaits a pending host update before SVG and PNG export and fails PNG in an ownerless document', async () => {
    const el = await mount();
    await showView(el, 'bar');
    await waitUntil(() => chart(el)!.shadowRoot?.querySelector('[part="bar"]') != null, 'bars rendered');
    await chart(el)!.updateComplete;

    const svgDownload = await captureDownload(async () => {
      const button = exporter(el)!;
      button.open = true;
      await button.updateComplete;
      const svgItem = Array.from(button.shadowRoot!.querySelectorAll<HTMLElement>('[part~="menu-item"]'))
        .find((candidate) => candidate.textContent?.includes('SVG'))!;
      el.rows = [{ region: 'PendingUpdate', sales: 999, visits: 4 }];
      expect(el.isUpdatePending).to.equal(true);
      svgItem.click();
    });
    expect(svgDownload.name).to.equal('data.svg');
    expect(svgDownload.text).to.include('PendingUpdate');

    await showView(el, 'pie');
    await waitUntil(() => chart(el) !== null, 'pie chart rendered');
    const target = chart(el)!;
    await target.updateComplete;
    const originalExport = target.exportData;
    const png = 'data:image/png;base64,iVBORw0KGgo=';
    try {
      (target as unknown as { exportData: (format: string) => string }).exportData = (format) => (format === 'png' ? png : '');
      const pngDownload = await captureDownload(async () => {
        const button = exporter(el)!;
        button.open = true;
        await button.updateComplete;
        const pngItem = Array.from(button.shadowRoot!.querySelectorAll<HTMLElement>('[part~="menu-item"]'))
          .find((candidate) => candidate.textContent?.includes('PNG'))!;
        el.rows = [{ region: 'PendingPng', sales: 42, visits: 1 }];
        expect(el.isUpdatePending).to.equal(true);
        pngItem.click();
      });
      expect(pngDownload).to.include({ name: 'data.png', href: png });

      const inertDocument = document.implementation.createHTMLDocument('ownerless');
      let completed = false;
      el.addEventListener('lr-export-complete', () => { completed = true; });
      inertDocument.body.append(inertDocument.adoptNode(el));
      const failed = oneEvent(el, 'lr-export-error');
      const pngItem = Array.from(exporter(el)!.shadowRoot!.querySelectorAll<HTMLElement>('[part~="menu-item"]'))
        .find((candidate) => candidate.textContent?.includes('PNG'))!;
      pngItem.click();
      const errorEvent = (await failed) as CustomEvent<{ readonly format: string }>;
      expect(errorEvent.detail.format).to.equal('png');
      expect(completed).to.equal(false);
    } finally {
      target.exportData = originalExport;
      if (el.ownerDocument !== document) document.adoptNode(el);
      el.remove();
    }
  });

  it('uses locale-formatted fallback numbers in chartFormatter when column.format returns undefined and updates on live lang switch', async () => {
    const columns = [
      { id: 'region', label: 'Region' },
      {
        id: 'sales',
        label: 'Sales',
        format: (value: unknown) => (Number(value) > 2000 ? `${String(value)} EUR` : undefined),
      },
    ];
    const el = await mount(html`
      <lr-data-view
        lang="de-DE"
        view="bar"
        .columns=${columns}
        .rows=${[{ region: 'North', sales: 1234.5 }]}
      ></lr-data-view>
    `);
    const target = chart(el)!;
    await target.updateComplete;
    const formatDe = target.formatter;
    expect(typeof formatDe).to.equal('function');
    expect(formatDe!({ value: 1234.5, surface: 'tooltip' })).to.equal('1.234,5');
    expect(formatDe!({ value: 3000, surface: 'tooltip' })).to.equal('3000 EUR');

    el.lang = 'en-US';
    await el.updateComplete;
    await target.updateComplete;
    const formatEn = target.formatter;
    expect(formatEn !== formatDe).to.equal(true);
    expect(formatEn!({ value: 1234.5, surface: 'tooltip' })).to.equal('1,234.5');
  });
});

describe('<lr-data-view> events from inside its own controls', () => {
  it('ignores bubbled events whose target is a descendant of a composed control', async () => {
    const el = await mount();
    const heard: string[] = [];
    for (const name of ['lr-export-request', 'lr-export-complete', 'lr-export-error']) el.addEventListener(name, () => heard.push(name));
    const child = document.createElement('span');
    exporter(el)!.append(child);
    for (const name of ['lr-export-request', 'lr-export-complete', 'lr-export-error']) {
      child.dispatchEvent(new CustomEvent(name, { bubbles: true, detail: { format: 'csv', error: 'x' } }));
    }
    child.remove();
    expect(heard).to.deep.equal([]);
  });

  it('keeps charting while cycling through more value columns than it caches', async () => {
    const ids = Array.from({ length: 15 }, (_, index) => `m${index}`);
    const columns: LyraDataViewColumn[] = [{ id: 'region', label: 'Region' },
      ...ids.map((id) => ({ id, label: id, type: 'number' as const }))];
    const rows = [Object.freeze({ region: 'North', ...Object.fromEntries(ids.map((id, index) => [id, index + 1])) })];
    const el = await mount(html`<lr-data-view label="Wide" .columns=${columns} .rows=${rows}></lr-data-view>`);
    await showView(el, 'bar');
    for (const id of ids) {
      el.valueColumn = id;
      await el.updateComplete;
    }
    expect(chart(el) !== null).to.equal(true);
  });

  it('labels bars through the column format and leaves missing or non-finite labels blank', async () => {
    const rows = ['North', null, Number.NaN, 7].map((region) => ({ region, sales: 5 }));
    const columns: LyraDataViewColumn[] = [{ id: 'region', type: 'text' }, { id: 'sales', type: 'number' }];
    const el = await mount(html`<lr-data-view label="Labels" .columns=${columns} .rows=${rows}></lr-data-view>`);
    await showView(el, 'bar');
    expect(chart(el)!.labels).to.deep.equal(['North', '', '', '7']);
    el.columns = [{ id: 'region', type: 'text', format: (value: unknown) => `<${String(value)}>` }, columns[1]!];
    await el.updateComplete;
    expect(chart(el)!.labels!.slice(0, 2)).to.deep.equal(['<North>', '']);
  });

  it('preserves an in-flight async export and prior exportFailed state when lr-export-request is prevented', async () => {
    const el = await mount();
    // Establish a visible exportFailed notice first.
    workbookWriter.override(async () => ({}));
    try {
      const firstError = oneEvent(el, 'lr-export-error');
      await chooseFormat(el, 'xlsx');
      await firstError;
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('span[slot=actions]')?.textContent).to.equal('Export failed');

      // A prevented request leaves the view's own failure notice intact and closes the menu.
      el.addEventListener('lr-export-request', (event) => event.preventDefault(), { once: true });
      await chooseFormat(el, 'csv');
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('span[slot=actions]')?.textContent).to.equal('Export failed');
      expect(exporter(el)!.open).to.equal(false);

      // Start an in-flight async XLSX export, then veto a second request while it is pending.
      let release!: () => void;
      const pending = new Promise<void>((resolve) => { release = resolve; });
      let started = false;
      workbookWriter.override(async () => {
        started = true;
        await pending;
        return import('xlsx');
      });
      const complete = oneEvent(el, 'lr-export-complete');
      let downloads = 0;
      const restore = stubAnchorClick(() => { downloads += 1; });
      try {
        await chooseFormat(el, 'xlsx');
        await waitUntil(() => started, 'workbook export started');
        el.addEventListener('lr-export-request', (event) => event.preventDefault(), { once: true });
        await chooseFormat(el, 'csv');
        release();
        const event = await complete;
        expect(event.detail).to.deep.equal({ format: 'xlsx' });
        expect(downloads).to.equal(1);
      } finally {
        restore();
      }
    } finally {
      workbookWriter.override();
    }
  });
});
