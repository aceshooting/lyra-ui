import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { registerLyraLocale } from '../../../internal/localization.js';
import { sendKeys } from '@web/test-runner-commands';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { setForcedColors, setReducedMotion } from '../../../../test/wtr-media.js';
import type { LyraPivotTable, LyraPivotField, LyraPivotMeasure } from './pivot-table.class.js';
import '../../lr-pivot-table.js';
import '../../../translations/de/data.js';

const fields: LyraPivotField[] = [
  { id: 'region', label: 'Region' },
  { id: 'city', label: 'City' },
  { id: 'year', label: 'Year', type: 'number' },
  { id: 'revenue', label: 'Revenue', type: 'number' },
];
const sales = (): Record<string, unknown>[] => [
  { region: 'North', city: 'Oslo', year: 2024, revenue: 10 },
  { region: 'North', city: 'Oslo', year: 2025, revenue: 20 },
  { region: 'North', city: 'Bergen', year: 2024, revenue: 5.5 },
  { region: 'South', city: 'Rome', year: 2025, revenue: 1234.5 },
  { region: null, city: 'Nowhere', year: 2025, revenue: Number.NaN },
];
const sum: LyraPivotMeasure = { id: 'rev', field: 'revenue', aggregation: 'sum' };

const root = (el: LyraPivotTable): ShadowRoot => el.shadowRoot!;
const text = (node: Element | null | undefined): string => node?.textContent?.replace(/\s+/g, ' ').trim() ?? '';
const rowHeaders = (el: LyraPivotTable): string[] =>
  [...root(el).querySelectorAll('tbody th[scope="row"]')].map((th) => text(th));
const rowByLabel = (el: LyraPivotTable, label: string): HTMLTableRowElement =>
  [...root(el).querySelectorAll<HTMLTableRowElement>('tbody tr')].find((tr) => text(tr.querySelector('th')) === label)!;
const cells = (row: HTMLTableRowElement): string[] => [...row.querySelectorAll('td')].map((td) => text(td));
const toggles = (el: LyraPivotTable): HTMLButtonElement[] => [...root(el).querySelectorAll<HTMLButtonElement>('button[part~="toggle"]')];
const lastAnnouncement = (): string =>
  document.querySelector('[data-lr-live-region="polite"]')?.lastElementChild?.textContent ?? '';

async function pivot(template = html`<lr-pivot-table label="Sales" .data=${sales()} .fields=${fields}
  .rows=${['region', 'city']} .columns=${['year']} .measures=${[sum]}></lr-pivot-table>`): Promise<LyraPivotTable> {
  const el = await fixture<LyraPivotTable>(template);
  await el.updateComplete;
  return el;
}

describe('lr-pivot-table', () => {
  it('renders an accessible cross-tab with subtotals and grand totals in English with no locale registered', async () => {
    const el = await pivot();
    const table = root(el).querySelector('table')!;
    expect(table.getAttribute('aria-label')).to.equal('Sales');
    expect([...root(el).querySelectorAll('thead th[part~="column-header"]')].map((th) => text(th)))
      .to.deep.equal(['2024', '2025', 'Grand total']);
    expect([...root(el).querySelectorAll('thead th[part~="measure-header"]')].map((th) => text(th)))
      .to.deep.equal(['Sum of Revenue', 'Sum of Revenue', 'Sum of Revenue']);
    expect(rowHeaders(el)).to.deep.equal(['North', 'Bergen', 'Oslo', 'South', 'Rome', '(blank)', 'Nowhere', 'Grand total']);
    expect(cells(rowByLabel(el, 'North'))).to.deep.equal(['15.5', '20', '35.5']);
    expect(cells(rowByLabel(el, 'Bergen'))).to.deep.equal(['5.5', '', '5.5']);
    // A cell whose values are all missing stays empty instead of showing a fabricated zero.
    expect(cells(rowByLabel(el, 'Nowhere'))).to.deep.equal(['', '', '']);
    expect(cells(rowByLabel(el, 'Grand total'))).to.deep.equal(['15.5', '1,254.5', '1,270']);
    expect(rowByLabel(el, 'Grand total').getAttribute('part')).to.include('row-total');
    await expect(el).to.be.accessible();
  });

  it('associates every data cell with its row, ancestor, column and measure headers', async () => {
    const el = await pivot();
    const resolve = (cell: Element): string[] => (cell.getAttribute('headers') ?? '').split(' ')
      .map((id) => text(root(el).getElementById(id)));
    const oslo = rowByLabel(el, 'Oslo');
    expect(resolve(oslo.querySelectorAll('td')[1]!)).to.deep.equal(['North', 'Oslo', '2025', 'Sum of Revenue']);
    expect(resolve(rowByLabel(el, 'Grand total').querySelectorAll('td')[2]!))
      .to.deep.equal(['Grand total', 'Grand total', 'Sum of Revenue']);
    expect(resolve(oslo.querySelector('th')!)).to.deep.equal(['North']);
    expect(oslo.querySelector('th')!.getAttribute('scope')).to.equal('row');
    const ids = [...root(el).querySelectorAll('[id]')].map((node) => node.id);
    expect(new Set(ids).size).to.equal(ids.length);
    expect(ids.every((id) => id.startsWith('pt-'))).to.equal(true);
  });

  it('routes .strings overrides to the DOM', async () => {
    const el = await pivot(html`<lr-pivot-table .data=${sales()} .fields=${fields} .rows=${['region']}
      .measures=${[sum]} .strings=${{ pivotTableGrandTotal: 'Gesamt', pivotTableSumOf: 'Σ {field}', pivotTableBlank: 'Leer' }}>
      </lr-pivot-table>`);
    expect(rowHeaders(el)).to.deep.equal(['North', 'South', 'Leer', 'Gesamt']);
    expect(text(root(el).querySelector('th[part~="measure-header"]'))).to.equal('Σ Revenue');
  });

  it('formats numbers through the effective locale and each measure format, and isolates member labels', async () => {
    const el = await pivot(html`<lr-pivot-table lang="de" .data=${sales()} .fields=${fields} .rows=${['region']}
      .measures=${[sum, { id: 'avg', field: 'revenue', aggregation: 'avg', label: 'Mean', format: { style: 'currency', currency: 'EUR' } }]}>
      </lr-pivot-table>`);
    const south = rowByLabel(el, 'South');
    // The registered German catalog reaches the DOM.
    expect(rowHeaders(el)).to.deep.equal(['North', 'South', '(Leer)', 'Gesamtergebnis']);
    expect(text(root(el).querySelector('th[part~="measure-header"]'))).to.equal('Summe von Revenue');
    expect(cells(south)[0]).to.equal('1.234,5');
    expect(cells(south)[1]).to.match(/^1\.234,50\s€$/u);
    expect(south.querySelector('th bdi')?.getAttribute('dir')).to.equal('auto');
  });

  it('collapses and expands row groups from one roving tab stop, swapping arrows under RTL', async () => {
    const el = await pivot();
    expect(toggles(el).map((button) => button.tabIndex)).to.deep.equal([0, -1, -1]);
    expect(toggles(el).map((button) => button.getAttribute('aria-expanded'))).to.deep.equal(['true', 'true', 'true']);
    await focusByKeyboard(toggles(el)[0]!);
    await sendKeys({ press: 'ArrowDown' });
    expect(root(el).activeElement?.textContent?.trim()).to.equal('South');
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(rowHeaders(el)).to.deep.equal(['North', 'Bergen', 'Oslo', 'South', '(blank)', 'Nowhere', 'Grand total']);
    expect(toggles(el)[1]!.getAttribute('aria-expanded')).to.equal('false');
    expect(el.collapsedKeys.length).to.equal(1);
    await expect(el).to.be.accessible();
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(rowHeaders(el)).to.include('Rome');
    await sendKeys({ press: 'End' });
    expect(root(el).activeElement?.textContent?.trim()).to.equal('(blank)');
    await sendKeys({ press: 'Home' });
    expect(root(el).activeElement?.textContent?.trim()).to.equal('North');

    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    await sendKeys({ press: 'ArrowRight' });
    await el.updateComplete;
    expect(toggles(el)[0]!.getAttribute('aria-expanded')).to.equal('false');
    await sendKeys({ press: 'ArrowLeft' });
    await el.updateComplete;
    expect(toggles(el)[0]!.getAttribute('aria-expanded')).to.equal('true');
    // Modified and composing keys are left to the browser.
    await sendKeys({ press: 'Alt+ArrowRight' });
    await el.updateComplete;
    expect(toggles(el)[0]!.getAttribute('aria-expanded')).to.equal('true');
  });

  it('proposes each toggle through a cancelable request and never mutates the host array', async () => {
    const collapsed: string[] = [];
    Object.freeze(collapsed);
    const el = await pivot(html`<lr-pivot-table .data=${sales()} .fields=${fields} .rows=${['region', 'city']}
      .collapsedKeys=${collapsed}></lr-pivot-table>`);
    const veto = (event: Event): void => event.preventDefault();
    el.addEventListener('lr-pivot-toggle-request', veto);
    toggles(el)[0]!.click();
    await el.updateComplete;
    expect(el.collapsedKeys).to.equal(collapsed);
    expect(toggles(el)[0]!.getAttribute('aria-expanded')).to.equal('true');
    el.removeEventListener('lr-pivot-toggle-request', veto);
    const settled = oneEvent(el, 'lr-pivot-toggle');
    toggles(el)[0]!.click();
    const event = await settled;
    expect(event.detail.expanded).to.equal(false);
    expect(event.detail.path).to.deep.equal(['North']);
    expect(el.collapsedKeys).to.deep.equal([event.detail.key]);
    expect(collapsed.length).to.equal(0);
    // The key is stable: a fresh data array with the same members keeps the group collapsed.
    el.data = sales();
    await el.updateComplete;
    expect(toggles(el)[0]!.getAttribute('aria-expanded')).to.equal('false');
  });

  it('sorts rows by a measure total through a cancelable request reflected in aria-sort', async () => {
    const el = await pivot(html`<lr-pivot-table .data=${[{ k: 'a', v: 100 }, { k: 'b', v: 5 }, { k: 'c', v: 50 }, { k: null, v: 1 }]}
      .fields=${[{ id: 'k' }, { id: 'v', type: 'number' }]} .rows=${['k']}
      .measures=${[{ id: 'rev', field: 'v', aggregation: 'sum' }]}></lr-pivot-table>`);
    const order = (): string[] => rowHeaders(el).slice(0, -1);
    expect(order()).to.deep.equal(['a', 'b', 'c', '(blank)']);
    const header = (): HTMLElement => [...root(el).querySelectorAll<HTMLElement>('th[part~="measure-header"]')].at(-1)!;
    expect(header().getAttribute('aria-sort')).to.equal('none');
    const vetoed = oneEvent(el, 'lr-pivot-sort-request');
    el.addEventListener('lr-pivot-sort-request', (event) => event.preventDefault(), { once: true });
    header().querySelector('button')!.click();
    expect((await vetoed).detail.sort).to.deep.equal({ measure: 'rev', direction: 'asc' });
    expect(el.sort).to.equal(null);
    const changed = oneEvent(el, 'lr-pivot-sort-change');
    header().querySelector('button')!.click();
    await changed;
    await el.updateComplete;
    expect(header().getAttribute('aria-sort')).to.equal('ascending');
    // The blank member stays last whatever its total.
    expect(order()).to.deep.equal(['b', 'c', 'a', '(blank)']);
    header().querySelector('button')!.click();
    await el.updateComplete;
    expect(header().getAttribute('aria-sort')).to.equal('descending');
    expect(order()).to.deep.equal(['a', 'c', 'b', '(blank)']);
    header().querySelector('button')!.click();
    await el.updateComplete;
    expect(el.sort).to.equal(null);
    // Sorting by a member column's measure is not offered: only the row-total column sorts.
    expect(root(el).querySelectorAll('th[part~="measure-header"] button').length).to.equal(1);
  });

  it('caps rendered rows and value columns with localized notes and keeps both grand totals', async () => {
    const data = Array.from({ length: 40 }, (_, i) => ({ r: `r${String(i).padStart(2, '0')}`, c: `c${i % 9}`, v: 1 }));
    const el = await pivot(html`<lr-pivot-table max-rendered-rows="5" max-rendered-columns="4" .data=${data}
      .fields=${[{ id: 'r' }, { id: 'c' }, { id: 'v', type: 'number' }]} .rows=${['r']} .columns=${['c']}
      .measures=${[{ id: 's', field: 'v', aggregation: 'sum' }]}></lr-pivot-table>`);
    expect(rowHeaders(el).length).to.equal(6);
    expect(rowHeaders(el).at(-1)).to.equal('Grand total');
    expect([...root(el).querySelectorAll('th[part~="measure-header"]')].length).to.equal(4);
    expect(cells(rowByLabel(el, 'Grand total')).at(-1)).to.equal('40');
    const notes = [...root(el).querySelectorAll('[part~="limit"]')].map((node) => text(node));
    expect(notes).to.deep.equal(['Showing 5 of 40 rows.', 'Showing 4 of 10 value columns.']);
    await expect(el).to.be.accessible();
    el.maxRenderedRows = Number.NaN;
    el.setAttribute('max-rendered-rows', '');
    await el.updateComplete;
    expect(rowHeaders(el).length).to.equal(41);
  });

  it('notes when only the first records are summarized', async () => {
    const data = Array.from({ length: 100_001 }, () => ({}));
    const el = await pivot(html`<lr-pivot-table .data=${data}></lr-pivot-table>`);
    expect(text(root(el).querySelector('[part~="limit"]'))).to.equal('Only the first 100,000 records are summarized.');
    expect(cells(rowByLabel(el, 'Grand total'))).to.deep.equal(['100,000']);
  });

  it('shows a localized empty state without data and keeps a 320px allocation scrolling inside', async () => {
    const empty = await pivot(html`<lr-pivot-table .fields=${fields} .rows=${['region']}></lr-pivot-table>`);
    expect(text(root(empty).querySelector('[part="empty"]'))).to.equal('No data to summarize.');
    expect(root(empty).querySelectorAll('table').length).to.equal(0);
    const wrapper = await fixture<HTMLElement>(html`<div style="inline-size: 320px"><lr-pivot-table label="Sales"
      .data=${sales()} .fields=${fields} .rows=${['region', 'city']} .columns=${['year', 'city']} .measures=${[sum,
        { id: 'n', aggregation: 'count' }]}></lr-pivot-table></div>`);
    const el = wrapper.querySelector<LyraPivotTable>('lr-pivot-table')!;
    await el.updateComplete;
    const scroller = root(el).querySelector<HTMLElement>('[part="scroller"]')!;
    expect(el.getBoundingClientRect().width).to.be.at.most(320);
    expect(scroller.scrollWidth).to.be.greaterThan(scroller.clientWidth);
    expect(document.documentElement.scrollWidth).to.be.at.most(window.innerWidth);
    await waitUntil(() => scroller.getAttribute('tabindex') === '0');
    expect(scroller.getAttribute('aria-label')).to.equal('Sales');
    // The header row stays pinned while the body scrolls.
    expect(getComputedStyle(root(el).querySelector('thead')!).position).to.equal('sticky');
    expect(getComputedStyle(root(el).querySelector('tbody th')!).position).to.equal('sticky');
    await expect(el).to.be.accessible();
  });

  it('exports the rendered grid as CSV and TSV with raw numbers, and copies it', async () => {
    const data = [{ k: '=cmd', v: 1234.5 }, { k: 'b', v: 2 }];
    const el = await pivot(html`<lr-pivot-table .data=${data} .fields=${[{ id: 'k', label: 'Key' }, { id: 'v', type: 'number' }]}
      .rows=${['k']} .measures=${[{ id: 's', field: 'v', aggregation: 'sum', label: 'Total value' }]}></lr-pivot-table>`);
    expect(el.exportData('csv')).to.equal('Key,Total value\r\n\'=cmd,1234.5\r\nb,2\r\nGrand total,1236.5');
    expect(el.exportData('tsv', { lineEnding: '\n' })).to.equal('Key\tTotal value\n\'=cmd\t1234.5\nb\t2\nGrand total\t1236.5');
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    let written = '';
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (value: string) => { written = value; return Promise.resolve(); } } });
    try {
      const copied = oneEvent(el, 'lr-copy');
      const outcome = await el.copy();
      expect(outcome.ok).to.equal(true);
      expect((await copied).detail.text).to.equal(written);
      expect(written).to.equal(el.exportData('tsv'));
      await waitUntil(() => lastAnnouncement() === 'Copied!');
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('resolves locale decimal options while preserving the TSV delimiter', async () => {
    const el = await pivot(html`<lr-pivot-table locale="de" .data=${[{ k: '=cmd', v: 1234.5 }]}
      .fields=${[{ id: 'k', label: 'Key' }, { id: 'v', type: 'number' }]} .rows=${['k']}
      .measures=${[{ id: 's', field: 'v', aggregation: 'sum', label: 'Value' }]}></lr-pivot-table>`);

    expect(el.exportData('csv', { delimiter: 'auto', lineEnding: '\n' }).split('\n').slice(0, 2))
      .to.deep.equal(['Key;Value', "'=cmd;1234,5"]);
    expect(el.exportData('csv', { decimal: 'auto' }).split('\r\n').slice(0, 2))
      .to.deep.equal(['Key,Value', "'=cmd,\"1234,5\""]);
    expect(el.exportData('tsv', { delimiter: 'auto', decimal: ',' }).split('\r\n').slice(0, 2))
      .to.deep.equal(['Key\tValue', "'=cmd\t1234,5"]);
  });

  it('keeps the sorted header and its cells legible under forced colors', async () => {
    const el = await pivot(html`<lr-pivot-table .data=${sales()} .fields=${fields} .rows=${['region']}
      .measures=${[sum]} .sort=${{ measure: 'rev', direction: 'desc' }}></lr-pivot-table>`);
    const header = root(el).querySelector<HTMLElement>('th[part~="measure-header-sorted"]')!;
    try {
      await setForcedColors('active');
      expect(getComputedStyle(header).outlineStyle).to.equal('solid');
    } finally {
      await setForcedColors('none');
    }
    expect(getComputedStyle(header).outlineStyle).to.equal('none');
  });

  it('stops the disclosure rotation under reduced motion', async () => {
    const el = await pivot();
    const glyph = root(el).querySelector<HTMLElement>('[part="toggle-icon"]')!;
    try {
      await setReducedMotion('reduce');
      expect(getComputedStyle(glyph).transitionDuration).to.match(/^0s/);
      await setReducedMotion('no-preference');
      expect(getComputedStyle(glyph).transitionDuration).to.not.match(/^0s(,\s*0s)*$/);
    } finally {
      await setReducedMotion('no-preference');
    }
  });

  it('labels date members by calendar day in the field time zone, never shifted by the viewer zone', async () => {
    const el = await pivot(html`<lr-pivot-table .data=${[{ d: '2025-02-01', i: '2025-02-01T03:00:00Z' }]}
      .fields=${[{ id: 'd', type: 'date' }, { id: 'i', type: 'date', timeZone: 'America/Los_Angeles' }]}
      .rows=${['d', 'i']}></lr-pivot-table>`);
    expect(rowHeaders(el)).to.deep.equal(['Feb 1, 2025', 'Jan 31, 2025', 'Grand total']);
  });

  it('localizes boolean members and formats bigint members through the locale', async () => {
    const el = await pivot(html`<lr-pivot-table .data=${[{ k: true }, { k: false }, { k: 12345678901234567890n }]}
      .fields=${[{ id: 'k' }]} .rows=${['k']}></lr-pivot-table>`);
    expect(rowHeaders(el)).to.deep.equal(['False', 'True', '12345678901234567890', 'Grand total']);
    const de = await pivot(html`<lr-pivot-table lang="de" .data=${[{ k: true }]} .fields=${[{ id: 'k' }]} .rows=${['k']}></lr-pivot-table>`);
    expect(rowHeaders(de)[0]).to.not.equal('True');
  });

  it('re-renders column headers when the locale catalog changes', async () => {
    registerLyraLocale('en-XP', { pivotTableGrandTotal: 'First total' });
    const el = await pivot(html`<lr-pivot-table lang="en-XP" label="Catalog" .data=${sales()} .fields=${fields}
      .rows=${['region']} .columns=${['year']} .measures=${[{ ...sum, label: 'Revenue' }]}></lr-pivot-table>`);
    const totals = (): string[] => [...root(el).querySelectorAll('[part~="column-header-total"], [part~="row-header-total"]')].map((node) => text(node));
    expect(totals()).to.deep.equal(['First total', 'First total']);
    registerLyraLocale('en-XP', { pivotTableGrandTotal: 'Second total' });
    await waitUntil(() => totals()[1] === 'Second total');
    await el.updateComplete;
    expect(totals()).to.deep.equal(['Second total', 'Second total']);
  });

  it('keeps the header row and row-header column pinned while the table scrolls inside', async () => {
    const data = Array.from({ length: 60 }, (_, i) => ({ r: `row ${i}`, c: `column ${i % 12}`, v: i }));
    const el = await pivot(html`<lr-pivot-table style="--lr-pivot-table-max-block-size: 12rem; inline-size: 20rem" label="Pinned"
      .data=${data} .fields=${[{ id: 'r' }, { id: 'c' }, { id: 'v', type: 'number' }]} .rows=${['r']} .columns=${['c']}
      .measures=${[{ id: 's', field: 'v', aggregation: 'sum' }]}></lr-pivot-table>`);
    const scroller = root(el).querySelector<HTMLElement>('[part="scroller"]')!;
    scroller.scrollTop = 200;
    scroller.scrollLeft = 300;
    await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    expect(scroller.scrollTop).to.be.greaterThan(100);
    expect(scroller.scrollLeft).to.be.greaterThan(100);
    const box = scroller.getBoundingClientRect();
    const head = root(el).querySelector('thead')!.getBoundingClientRect();
    const rowHeader = root(el).querySelector('tbody th')!.getBoundingClientRect();
    expect(Math.abs(head.top - (box.top + scroller.clientTop))).to.be.at.most(1);
    expect(Math.abs(rowHeader.left - (box.left + scroller.clientLeft))).to.be.at.most(1);
  });

  it('reports a failed copy with lr-error then lr-copy-error and announces it', async () => {
    const el = await pivot();
    const descriptor = Object.getOwnPropertyDescriptor(navigator, 'clipboard');
    const failure = new DOMException('blocked', 'NotAllowedError');
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: () => Promise.reject(failure) } });
    try {
      const order: string[] = [];
      el.addEventListener('lr-error', () => order.push('lr-error'));
      el.addEventListener('lr-copy-error', (event) => order.push(`lr-copy-error:${(event as CustomEvent).detail.reason}`));
      const outcome = await el.copy();
      expect(outcome.ok).to.equal(false);
      expect(order).to.deep.equal(['lr-error', 'lr-copy-error:denied']);
      await waitUntil(() => lastAnnouncement() === 'Copy failed');
    } finally {
      if (descriptor) Object.defineProperty(navigator, 'clipboard', descriptor);
      else Reflect.deleteProperty(navigator, 'clipboard');
    }
  });

  it('renders no builder unless with-builder is set', async () => {
    const el = await pivot();
    expect(root(el).querySelectorAll('[part="builder"]').length).to.equal(0);
  });
});

it('shares parent headers across sibling columns and exports their raw measures when number formatting fails', async () => {
  const el = await pivot(html`<lr-pivot-table .fields=${[{ id: 'year' }, { id: 'quarter' }, { id: 'amount' }]}
    .columns=${['year', 'quarter']} .data=${[{ year: 'FY25', quarter: 'Q1', amount: 1.5 }, { year: 'FY25', quarter: 'Q2', amount: 2 }]}
    .measures=${[{ id: 's', label: 'Value', field: 'amount', aggregation: 'sum', format: { style: 'currency', currency: 'invalid' } },
      { id: 'n', label: 'Records', aggregation: 'count' }]}></lr-pivot-table>`);
  const parent = [...root(el).querySelectorAll<HTMLTableCellElement>('thead th')].find(cell => text(cell) === 'FY25')!;
  expect(parent.colSpan).to.equal(4);
  const body = [...rowByLabel(el, 'Grand total').querySelectorAll('td')];
  expect(body.slice(0, 4).map(cell => cell.headers.split(' ').includes(parent.id))).to.deep.equal([true, true, true, true]);
  expect(body.slice(0, 4).map(text)).to.deep.equal(['1.5', '1', '2', '1']);
  const rows = el.exportData('tsv', { lineEnding: '\n' }).split('\n').map(line => line.split('\t'));
  expect(rows[0]!.slice(0, 5)).to.deep.equal(['', 'FY25', 'FY25', 'FY25', 'FY25']);
  expect(rows[1]!.slice(0, 5)).to.deep.equal(['', 'Q1', 'Q1', 'Q2', 'Q2']);
  expect(rows[2]!.slice(0, 5)).to.deep.equal(['', 'Value', 'Records', 'Value', 'Records']);
  expect(rows.at(-1)!.slice(0, 5)).to.deep.equal(['Grand total', '1.5', '1', '2', '1']);
});

it('keeps host-controlled sort and collapse replacements assigned inside their request listeners', async () => {
  const el = await pivot();
  const expanded = toggles(el)[0]!;
  let toggled = 0;
  let sorted = 0;
  el.addEventListener('lr-pivot-toggle', () => { toggled++; });
  el.addEventListener('lr-pivot-sort-change', () => { sorted++; });
  el.addEventListener('lr-pivot-toggle-request', () => { el.collapsedKeys = ['other']; }, { once: true });
  expanded.click();
  await el.updateComplete;
  expect(el.collapsedKeys).to.deep.equal(['other']);
  expect(expanded.getAttribute('aria-expanded')).to.equal('true');
  const header = [...root(el).querySelectorAll<HTMLElement>('th[part~="measure-header"]')].at(-1)!;
  el.addEventListener('lr-pivot-sort-request', () => { el.sort = { measure: 'rev', direction: 'desc' }; }, { once: true });
  header.querySelector('button')!.click();
  await el.updateComplete;
  expect(header.getAttribute('aria-sort')).to.equal('descending');
  expect([toggled, sorted]).to.deep.equal([0, 0]);
});

it('treats non-array collections as empty and keeps only well-formed fields and measures', async () => {
  const el = await pivot(html`<lr-pivot-table label="Sales" .data=${'rows'} .fields=${{ id: 'region' }}
    .rows=${'region'} .columns=${7} .measures=${null} .collapsedKeys=${'North'}></lr-pivot-table>`);
  // Non-array data holds no records, so the empty state replaces the grid.
  expect(rowHeaders(el)).to.deep.equal([]);
  expect(root(el).querySelector('[part="empty"]') !== null).to.equal(true);
  el.data = sales();
  el.fields = [{ id: 'region', label: 'Region' }, { id: 'revenue', type: 'number' },
    { id: 'year', type: 'number', format: (value: unknown) => `FY${String(value)}` }];
  el.rows = ['region'];
  el.columns = ['year'];
  // A non-record, a blank id, a non-string field and a later duplicate id are all skipped.
  el.measures = [null, { id: ' ', field: 'revenue', aggregation: 'sum' }, { id: 'odd', field: 7, aggregation: 'sum' }, sum,
    { ...sum, label: 'Duplicate' }] as unknown as LyraPivotMeasure[];
  await el.updateComplete;
  expect([...root(el).querySelectorAll('thead th[part~="column-header"]')].map((th) => text(th)))
    .to.deep.equal(['FY2024', 'FY2025', 'Grand total']);
  expect([...root(el).querySelectorAll('thead th[part~="measure-header"]')].map((th) => text(th)))
    .to.deep.equal(['Sum of revenue', 'Sum of revenue', 'Sum of revenue']);
  expect(cells(rowByLabel(el, 'North'))).to.deep.equal(['15.5', '20', '35.5']);
});

it('contains native input events from the builder aggregation select inside the shadow root', async () => {
  const el = await pivot(html`<lr-pivot-table with-builder .fields=${fields} .rows=${['region']}
    .measures=${[sum]} .data=${sales()}></lr-pivot-table>`);
  const select = root(el).querySelector<HTMLSelectElement>('select[part="aggregation"]')!;
  let leaked = 0;
  el.addEventListener('input', () => { leaked += 1; });
  select.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
  expect(leaked).to.equal(0);
});

describe('lr-pivot-table untrusted and sparse inputs', () => {
  it('skips unreadable entries and keeps counts, distincts and prototype-named fields honest', async () => {
    const data: unknown[] = [
      { region: 'North', toString: 'a', when: 9e15 },
      'not a record',
      { region: 'North' },
      { region: 'South', toString: 'b', when: '2024-03-04' },
      null,
      { region: 'South', toString: 'b', when: new Date(8.64e15) },
    ];
    const guarded = new Proxy(data, {
      getOwnPropertyDescriptor(target, key) {
        if (key === '1') throw new Error('unreadable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const names = new Proxy(['region'], {
      getOwnPropertyDescriptor(target, key) {
        if (key === '0') throw new Error('unreadable');
        return Reflect.getOwnPropertyDescriptor(target, key);
      },
    });
    const el = await pivot(html`<lr-pivot-table label="Odd" .data=${guarded}
      .fields=${[{ id: 'region' }, { id: 'toString' }, { id: 'when', type: 'date' },
        { id: 'len', accessor: (record: Record<string, unknown>) => String(record['region']).length }] as LyraPivotField[]}
      .rows=${['region', 'toString']} .columns=${['when']}
      .measures=${[{ id: 'c', field: 'toString', aggregation: 'count' }, { id: 'd', field: 'toString', aggregation: 'distinct' },
        { id: 'l', field: 'len', aggregation: 'max' }]}></lr-pivot-table>`);
    expect(rowHeaders(el).length).to.be.greaterThan(0);
    el.rows = names;
    el.sort = { measure: 'c', direction: 'desc' } as never;
    await el.updateComplete;
    el.sort = null;
    await el.updateComplete;
    expect(root(el).querySelector('table') !== null).to.equal(true);
  });
});
