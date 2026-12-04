import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import type { LyraTable } from '@aceshooting/lyra-ui/components/lr-table.js';
import '@aceshooting/lyra-translations/fr.js';
import '@aceshooting/lyra-translations/ar.js';
import { registerLyraLocale } from '@aceshooting/lyra-ui/localization.js';
import { initialCatalog } from '../../src/catalog.js';
import { LyraGenViewElement } from '../../src/gen-view.js';
import type { LyraGenView } from '../../src/types.js';

it('formats typed numeric and ISO columns by inherited en/fr/ar locale while preserving raw snapshots', async () => {
  const rows = [{ c0: -123456789.125, c1: '2024-02-29', c2: '2026-01-01T00:30:00+02:00', c3: '1234.5' }, { c0: null, c1: '2025-02-29', c2: 'not a date', c3: 'unchanged' }];
  const document: LyraGenView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'typed-values', revision: 0, root: { id: 'records', type: 'table', props: { caption: 'Typed values', columns: [
    { key: 'c0', label: 'Number', format: { kind: 'number' } }, { key: 'c1', label: 'Date', format: { kind: 'date', timeZone: 'UTC' } },
    { key: 'c2', label: 'Instant', format: { kind: 'datetime', timeZone: 'UTC' } }, { key: 'c3', label: 'Text' },
  ], rows } } };
  const raw = JSON.stringify(document);
  const parent = await fixture<HTMLElement>(html`<section lang="en"><lr-gen-view .catalog=${initialCatalog} .document=${document}></lr-gen-view></section>`);
  const view = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => view.shadowRoot?.querySelector('lr-table') !== null && view.shadowRoot?.querySelector('lr-table') !== undefined);
  const table = view.shadowRoot!.querySelector<LyraTable>('lr-table')!;
  for (const locale of ['en', 'fr', 'ar']) {
    registerLyraLocale(locale, { tableFilterLabel: locale === 'fr' ? 'Filtrer' : locale === 'ar' ? 'تصفية' : 'Filter', tableFilterPlaceholder: locale === 'fr' ? 'Filtrer' : locale === 'ar' ? 'تصفية' : 'Filter' });
    parent.lang = locale;
    parent.dir = locale === 'ar' ? 'rtl' : 'ltr';
    await waitUntil(() => table.shadowRoot?.querySelector('tbody')?.textContent?.includes(new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(-123456789.125)) ?? false);
    const cells = [...table.shadowRoot!.querySelectorAll('tbody td')].map(cell => cell.textContent?.trim());
    expect(cells[0]).to.equal(new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(-123456789.125));
    expect(cells[1]).to.equal(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date('2024-02-29T00:00:00Z')));
    expect(cells[2]).to.equal(new Intl.DateTimeFormat(locale, { timeZone: 'UTC', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(new Date('2025-12-31T22:30:00Z')));
    expect(cells.slice(3)).to.deep.equal(['1234.5', '', '2025-02-29', 'not a date', 'unchanged']);
    expect(table.rows).to.deep.equal(rows);
    expect(JSON.stringify(document)).to.equal(raw);
    expect(view.document?.root.props?.['rows']).to.deep.equal(rows);
  }
});

it('formats per-row currency and percent columns in the view locale and sorts them by their raw numbers', async () => {
  const rows = [{ c0: 'North', c1: 1000, c2: 'EUR', c3: 0.125 }, { c0: 'South', c1: 200, c2: 'USD', c3: 0.5 }, { c0: 'East', c1: 30, c2: 'JPY', c3: 0.0625 }];
  const document: LyraGenView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'money', revision: 0, root: { id: 'money', type: 'table', props: { caption: 'Revenue', columns: [
    { key: 'c0', label: 'Region' },
    { key: 'c1', label: 'Revenue', sortable: true, format: { kind: 'number', style: 'currency', currencyKey: 'c2' } },
    { key: 'c3', label: 'Share', sortable: true, format: { kind: 'number', style: 'percent', maximumFractionDigits: 1 } },
  ], rows } } };
  const parent = await fixture<HTMLElement>(html`<section lang="en"><lr-gen-view .catalog=${initialCatalog} .document=${document}></lr-gen-view></section>`);
  const view = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => view.shadowRoot?.querySelector('lr-table')?.shadowRoot?.querySelector('tbody td') != null);
  const table = view.shadowRoot!.querySelector<LyraTable>('lr-table')!;
  const column = (index: number) => [...table.shadowRoot!.querySelectorAll('tbody tr')].map(row => row.querySelectorAll('td')[index]?.textContent?.trim());
  for (const locale of ['en', 'fr', 'ar']) {
    parent.lang = locale;
    parent.dir = locale === 'ar' ? 'rtl' : 'ltr';
    const money = (value: number, currency: string) => new Intl.NumberFormat(locale, { style: 'currency', currency }).format(value);
    await waitUntil(() => column(1)[0] === money(1000, 'EUR'), `currency cells follow ${locale}`);
    expect(column(1)).to.deep.equal([money(1000, 'EUR'), money(200, 'USD'), money(30, 'JPY')]);
    expect(column(2)).to.deep.equal([0.125, 0.5, 0.0625].map(value => new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1 }).format(value)));
  }
  expect(table.shadowRoot!.querySelector('tbody td[data-col-key="c1"]')?.getAttribute('data-align')).to.equal('end');
  table.sortKey = 'c1';
  table.sortDir = 'asc';
  await waitUntil(() => column(0).join() === 'East,South,North', 'revenue sorts numerically');
  table.sortKey = 'c3';
  table.sortDir = 'desc';
  await waitUntil(() => column(0).join() === 'South,North,East', 'share sorts numerically');
  expect(table.rows).to.deep.equal(rows);
});

it('reformats number cells on every locale change, including from ar back to en', async () => {
  const rows = [{ c0: 1234567.5, c1: 0.25 }];
  const document: LyraGenView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'switch', revision: 0, root: { id: 'switch', type: 'table', props: { caption: 'Totals', columns: [
    { key: 'c0', label: 'Plain', format: { kind: 'number' } },
    { key: 'c1', label: 'Share', format: { kind: 'number', style: 'percent' } },
  ], rows } } };
  const parent = await fixture<HTMLElement>(html`<section lang="en"><lr-gen-view .catalog=${initialCatalog} .document=${document}></lr-gen-view></section>`);
  const view = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => view.shadowRoot?.querySelector('lr-table')?.shadowRoot?.querySelector('tbody td') != null);
  const table = view.shadowRoot!.querySelector<LyraTable>('lr-table')!;
  const cells = () => [...table.shadowRoot!.querySelectorAll('tbody td')].map(cell => cell.textContent?.trim()).join('|');
  for (const locale of ['en', 'ar', 'en', 'fr', 'ar', 'fr', 'en']) {
    parent.lang = locale;
    parent.dir = locale === 'ar' ? 'rtl' : 'ltr';
    const expected = [new Intl.NumberFormat(locale, { maximumFractionDigits: 3 }).format(1234567.5), new Intl.NumberFormat(locale, { style: 'percent' }).format(0.25)].join('|');
    await waitUntil(() => cells() === expected, `cells follow ${locale}: ${cells()}`, { timeout: 3000 });
  }
});

it('keeps formatted and numeric table columns on one line unless the column says wrap', async () => {
  const document: LyraGenView = { version: '1', catalog: { id: initialCatalog.id, version: initialCatalog.version }, surfaceId: 'wrap', revision: 0, root: { id: 'wrap', type: 'table', props: { caption: 'Countries', columns: [
    { key: 'c0', label: 'Country' }, { key: 'c1', label: 'Population' }, { key: 'c2', label: 'Note', wrap: 'wrap' },
  ], rows: [{ c0: 'Luxembourg and surrounding towns', c1: 1234567, c2: 'A long free text note' }] } } };
  const parent = await fixture<HTMLElement>(html`<section lang="en"><lr-gen-view .catalog=${initialCatalog} .document=${document}></lr-gen-view></section>`);
  const view = parent.querySelector<LyraGenViewElement>('lr-gen-view')!;
  await waitUntil(() => view.shadowRoot?.querySelector('lr-table')?.shadowRoot?.querySelector('tbody td') != null);
  const table = view.shadowRoot!.querySelector<LyraTable>('lr-table')!;
  const wrap = (key: string) => table.shadowRoot!.querySelector(`tbody td[data-col-key="${key}"]`)?.getAttribute('data-wrap') ?? null;
  expect([wrap('c0'), wrap('c1'), wrap('c2')]).to.deep.equal([null, 'nowrap', 'wrap']);
});
