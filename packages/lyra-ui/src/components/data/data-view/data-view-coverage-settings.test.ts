import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraDataView, LyraDataViewColumn } from './data-view.class.js';
import type { LyraExportButton } from '../../utility/export-button/export-button.class.js';
import '../../lr-data-view.js';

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

const exporter = (el: LyraDataView) => el.shadowRoot!.querySelector<LyraExportButton>('[part="export"]')!;

/** Replaces anchor activation until the returned restore runs. */
function stubAnchorClick(onClick: (anchor: HTMLAnchorElement) => void): () => void {
  const own = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click');
  Object.defineProperty(HTMLAnchorElement.prototype, 'click', {
    configurable: true,
    value(this: HTMLAnchorElement) { onClick(this); },
  });
  return () => {
    if (own) Object.defineProperty(HTMLAnchorElement.prototype, 'click', own);
    else delete (HTMLAnchorElement.prototype as { click?: unknown }).click;
  };
}

/** Captures the next built-in download without leaving the page. */
async function captureDownload(run: () => unknown): Promise<{ name: string; text: string }> {
  const urls = window.URL;
  const create = urls.createObjectURL;
  let blob: Blob | undefined;
  let name: string | undefined;
  urls.createObjectURL = (value: Blob | MediaSource) => { blob = value as Blob; return 'blob:data-view-settings'; };
  const restoreClick = stubAnchorClick((clicked) => { name = clicked.download; });
  try {
    await run();
    await waitUntil(() => name !== undefined, 'a download started');
  } finally {
    urls.createObjectURL = create;
    restoreClick();
  }
  return { name: name!, text: blob ? await blob.text() : '' };
}

async function menuItem(el: LyraDataView, format: string): Promise<HTMLElement> {
  const button = exporter(el);
  button.open = true;
  await button.updateComplete;
  const item = Array.from(button.shadowRoot!.querySelectorAll<HTMLElement>('[part~="menu-item"]'))
    .find((candidate) => candidate.textContent?.includes(format.toUpperCase()));
  if (!item) throw new Error(`no ${format} menu item`);
  return item;
}

describe('lr-data-view settings', () => {
  it('reads the delimiter attribute case-insensitively and falls back to a comma', async () => {
    const el = await fixture<LyraDataView>(html`<lr-data-view .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    const parsed: string[] = [];
    for (const value of [' ; ', 'AUTO', 'Tab', 'pipe', '\t']) {
      el.setAttribute('delimiter', value);
      parsed.push(el.delimiter);
    }
    el.removeAttribute('delimiter');
    parsed.push(el.delimiter);
    expect(parsed, 'a literal tab character is a tab delimiter').to.deep.equal([';', 'auto', '\t', ',', '\t', ',']);
  });

  it('names downloads "data" when the filename is blank, including a CSV clicked before its render', async () => {
    const el = await fixture<LyraDataView>(html`<lr-data-view filename="  " .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    await el.updateComplete;
    const workbook = await captureDownload(async () => (await menuItem(el, 'xlsx')).click());
    expect(workbook.name).to.equal('data.xlsx');

    const csv = await menuItem(el, 'csv');
    const download = await captureDownload(() => {
      el.rows = [{ region: 'West', sales: 5, visits: 2 }];
      csv.click();
    });
    expect([download.name, download.text]).to.deep.equal(['data.csv', 'Region,Sales,Visits\r\nWest,5,2']);
  });

  it('offers every suitable view when views is cleared to a non-list value', async () => {
    const el = await fixture<LyraDataView>(html`<lr-data-view views="table" .columns=${COLUMNS} .rows=${ROWS}></lr-data-view>`);
    expect(el.availableViews).to.deep.equal(['table']);
    (el as unknown as { views: unknown }).views = null;
    await el.updateComplete;
    expect(el.availableViews).to.deep.equal(['table', 'bar', 'pie']);
  });
});
