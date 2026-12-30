import { expect, fixture, html, oneEvent, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import type { LyraLiteChart } from '../../charts/chart/lite-chart.class.js';
import type { LyraSelect } from '../../forms/select/select.class.js';
import type { LyraExportButton } from '../../utility/export-button/export-button.class.js';
import type { LyraDataView, LyraDataViewColumn } from './data-view.class.js';
import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import '../../lr-data-view.js';

const COLUMNS: LyraDataViewColumn[] = [{ id: 'region' }, { id: 'sales' }, { id: 'visits' }];
const ROWS = [{ region: 'North', sales: 12, visits: 3 }, { region: 'South', sales: 30, visits: 1 }];

async function mount(view = 'bar', columns = COLUMNS): Promise<LyraDataView> {
  const el = await fixture<LyraDataView>(html`<lr-data-view view=${view} .columns=${columns} .rows=${ROWS}></lr-data-view>`);
  await el.updateComplete;
  return el;
}
const find = <T extends HTMLElement>(el: LyraDataView, part: string) => el.shadowRoot!.querySelector<T>(`[part="${part}"]`)!;

/** Opens a control first, so the test can change the component and press the stale entry in one task. */
async function openedOption(el: LyraDataView, value: string): Promise<HTMLElement> {
  const picker = find<LyraSelect>(el, 'column-picker');
  picker.open = true;
  await picker.updateComplete;
  return [...picker.shadowRoot!.querySelectorAll<HTMLElement>('[part="option"]')].find(option => option.dataset['value'] === value)!;
}
async function openedFormat(el: LyraDataView, label: string): Promise<HTMLElement> {
  const button = find<LyraExportButton>(el, 'export');
  button.open = true;
  await button.updateComplete;
  return [...button.shadowRoot!.querySelectorAll<HTMLElement>('[part~="menu-item"]')].find(item => item.textContent!.includes(label))!;
}
/** Counts downloads without leaving the page. */
async function withDownloads(run: (count: () => number) => Promise<void>): Promise<void> {
  let count = 0;
  const own = Object.getOwnPropertyDescriptor(HTMLAnchorElement.prototype, 'click');
  Object.defineProperty(HTMLAnchorElement.prototype, 'click', { configurable: true, value: () => { count += 1; } });
  try {
    await run(() => count);
  } finally {
    if (own) Object.defineProperty(HTMLAnchorElement.prototype, 'click', own);
    else delete (HTMLAnchorElement.prototype as { click?: unknown }).click;
  }
}

describe('<lr-data-view> stale controls', () => {
  it('resolves the value column for every view', async () => {
    const el = await mount('table');
    expect(el.resolvedValueColumn).to.equal('sales');
    for (const view of ['bar', 'pie'] as const) {
      el.view = view;
      el.valueColumn = 'visits';
      expect(el.resolvedValueColumn, view).to.equal('visits');
    }
  });

  it('labels the picker options of unlabelled columns by id in the bar and pie views', async () => {
    const el = await mount('pie');
    expect([...find(el, 'column-picker').querySelectorAll('lr-option')].map(option => option.textContent)).to.deep.equal(['sales', 'visits']);
  });

  it('ignores the open chart picker after switching to the table in the same task', async () => {
    const el = await mount();
    const events: string[] = [];
    for (const name of ['lr-data-view-column-change-request', 'lr-data-view-column-change']) {
      el.addEventListener(name, () => { events.push(name); });
    }
    const option = await openedOption(el, 'visits');
    el.view = 'table';
    option.click();
    await el.updateComplete;
    expect([events, el.valueColumn, el.resolvedValueColumn]).to.deep.equal([[], null, 'sales']);
  });

  it('ignores a column picked from an option the new data no longer offers', async () => {
    const el = await mount();
    const requests: string[] = [];
    el.addEventListener('lr-data-view-column-change-request', () => { requests.push('request'); });
    const option = await openedOption(el, 'visits');
    el.columns = COLUMNS.slice(0, 2);
    option.click();
    await el.updateComplete;
    expect([requests, el.valueColumn, el.resolvedValueColumn]).to.deep.equal([[], null, 'sales']);
  });

  it('ignores an image format picked after the view changed to the table', async () => {
    await withDownloads(async (count) => {
      const el = await mount();
      const requests: string[] = [];
      el.addEventListener('lr-export-request', () => { requests.push('request'); });
      const item = await openedFormat(el, 'SVG');
      el.view = 'table';
      item.click();
      await el.updateComplete;
      await twoFrames();
      expect([requests, count()]).to.deep.equal([[], 0]);
    });
  });

  for (const pending of [true, false]) {
    it(`drops an image export when the view changes ${pending ? 'during its pending update' : 'while its chart settles'}`, async () => {
      await withDownloads(async (count) => {
        const el = await mount();
        const outcomes: string[] = [];
        for (const name of ['lr-export-complete', 'lr-export-error']) el.addEventListener(name, () => { outcomes.push(name); });
        el.addEventListener('lr-export-request', () => {
          if (pending) el.sublabel = 'Updated';
          queueMicrotask(() => { el.view = 'pie'; });
        });
        (await openedFormat(el, 'SVG')).click();
        await el.updateComplete;
        await twoFrames();
        expect([outcomes, count(), el.activeView]).to.deep.equal([[], 0, 'pie']);
      });
    });
  }

  it('reports an export error when the chart produces no SVG', async () => {
    await withDownloads(async (count) => {
      const el = await mount();
      const chart = find<LyraLiteChart>(el, 'chart');
      Object.defineProperty(chart, 'exportStandaloneSvg', { configurable: true, value: () => '' });
      const failed = oneEvent(el, 'lr-export-error');
      (await openedFormat(el, 'SVG')).click();
      expect([(await failed).detail.format, count()]).to.deep.equal(['svg', 0]);
    });
  });

  it('formats chart values with the column format and falls back to the value when it throws', async () => {
    const format = (value: unknown) => {
      if (value === 30) throw new Error('format');
      return `${String(value)} units`;
    };
    const el = await mount('bar', [COLUMNS[0]!, { id: 'sales', format }]);
    const chart = find<LyraLiteChart>(el, 'chart');
    await chart.updateComplete;
    await waitUntil(() => chart.shadowRoot!.querySelectorAll('[part~="bar"]').length > 0);
    const names = [...chart.shadowRoot!.querySelectorAll('[part~="bar"]')].map(bar => bar.getAttribute('aria-label') ?? bar.textContent ?? '');
    expect(names).to.have.length(2);
    expect(names[0]).to.contain('12 units');
    expect(names[1]).to.contain('30').and.not.to.contain('units');
  });
  it('changes the pie value column through the picker', async () => {
    const el = await mount('pie');
    const changed = oneEvent(el, 'lr-data-view-column-change');
    (await openedOption(el, 'visits')).click();
    expect((await changed).detail).to.deep.equal({ column: 'visits', previousColumn: 'sales' });
    expect(el.resolvedValueColumn).to.equal('visits');
  });

  it('ignores a change request that an option inside the picker dispatches itself', async () => {
    const el = await mount();
    const requests: string[] = [];
    el.addEventListener('lr-data-view-column-change-request', () => { requests.push('request'); });
    const option = find<LyraSelect>(el, 'column-picker').querySelector('lr-option[value="visits"]')!;
    option.dispatchEvent(new CustomEvent('lr-change-request', { bubbles: true, composed: true, cancelable: true, detail: { value: 'visits' } }));
    await el.updateComplete;
    expect([requests, el.resolvedValueColumn]).to.deep.equal([[], 'sales']);
  });

  it('preserves visited view elements across view switches and drops inactive part attributes', async () => {
    const el = await mount('table');
    const firstTable = find<HTMLElement>(el, 'table');
    expect(el.shadowRoot!.querySelector('[part="chart"]') === null).to.equal(true);

    el.view = 'bar';
    await el.updateComplete;
    const firstBar = find<LyraLiteChart>(el, 'chart');
    expect(el.shadowRoot!.querySelector('[part="table"]') === null).to.equal(true);
    expect(firstTable.hidden).to.equal(true);

    el.view = 'pie';
    await el.updateComplete;
    const firstPie = find<LyraLiteChart>(el, 'chart');
    expect(firstPie !== firstBar).to.equal(true);
    expect(firstBar.hidden).to.equal(true);

    el.view = 'table';
    await el.updateComplete;
    expect(find<HTMLElement>(el, 'table') === firstTable).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="chart"]') === null).to.equal(true);

    el.view = 'bar';
    await el.updateComplete;
    expect(find<LyraLiteChart>(el, 'chart') === firstBar).to.equal(true);
    await expect(el).to.be.accessible();
  });

  it('switches between already-mounted views without slotchange churn or redundant direction reads', async () => {
    const wrapper = await fixture<HTMLDivElement>(
      html`<div style="inline-size: 640px"><lr-data-view .columns=${COLUMNS} .rows=${ROWS}></lr-data-view></div>`,
    );
    const el = wrapper.querySelector<LyraDataView>('lr-data-view')!;
    await el.updateComplete;
    // Visit every view once so table, bar, and pie are mounted and measured.
    for (const view of ['bar', 'pie', 'table'] as const) {
      el.view = view;
      await el.updateComplete;
      await twoFrames();
    }

    const widgetRoot = el.shadowRoot!.querySelector<HTMLElement>('[part~="base"]')!.shadowRoot!;
    const charts = [...el.shadowRoot!.querySelectorAll<LyraLiteChart>('lr-lite-chart')];
    const table = el.shadowRoot!.querySelector<HTMLElement>('lr-table')!;
    const watched = new Set<Element>([...charts, table]);
    let slotChanges = 0;
    let hostDirectionStyleReads = 0;
    const onSlotChange = () => { slotChanges += 1; };
    widgetRoot.addEventListener('slotchange', onSlotChange, true);
    const originalGcs = window.getComputedStyle;
    window.getComputedStyle = ((target: Element, pseudo?: string | null) => {
      if (watched.has(target)) hostDirectionStyleReads += 1;
      return originalGcs.call(window, target, pseudo);
    }) as typeof window.getComputedStyle;
    try {
      for (const view of ['bar', 'pie', 'table', 'bar', 'pie', 'table'] as const) {
        el.view = view;
        await el.updateComplete;
        await twoFrames();
      }
    } finally {
      widgetRoot.removeEventListener('slotchange', onSlotChange, true);
      window.getComputedStyle = originalGcs;
    }
    expect(slotChanges, 'switching between already-mounted views must not fire widget slotchange').to.equal(0);
    expect(hostDirectionStyleReads, 'switching between already-mounted views must not force getComputedStyle on preserved view hosts').to.equal(0);

    // Live ancestor dir changes still propagate cleanly to the active view.
    el.view = 'bar';
    await el.updateComplete;
    wrapper.dir = 'rtl';
    await waitUntil(() => (find(el, 'chart') as unknown as { effectiveDirection: string }).effectiveDirection === 'rtl', 'chart received live RTL direction');
  });

  it('preserves the chart value-column picker across view switches while closing it and dropping its part when hidden', async () => {
    const el = await mount('bar');
    const barPicker = find<LyraSelect>(el, 'column-picker');
    barPicker.open = true;
    await barPicker.updateComplete;
    expect(barPicker.open).to.equal(true);

    el.view = 'table';
    await el.updateComplete;
    expect(el.shadowRoot!.querySelector('[part="column-picker"]') === null, 'table view exposes no column-picker part').to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="toolbar"]') === null, 'table view exposes no toolbar part').to.equal(true);
    expect(barPicker.hidden).to.equal(true);
    expect(barPicker.open, 'switching away closes an open picker').to.equal(false);

    el.view = 'bar';
    await el.updateComplete;
    expect(find<LyraSelect>(el, 'column-picker') === barPicker, 'returning to bar view reuses the same lr-select instance').to.equal(true);
    expect(barPicker.hidden).to.equal(false);
  });
});

it('says when rows or columns beyond their limit are left out', async () => {
  const columns = [{ id: 'region' }, { id: 'sales' }];
  const rows = [{ region: 'North', sales: 1 }];
  const el = await fixture<LyraDataView>(html`<lr-data-view view="bar" .columns=${columns} .rows=${rows}></lr-data-view>`);
  const notices = async () => {
    await el.updateComplete;
    return [...el.shadowRoot!.querySelectorAll('[part="limit"][role="note"]')].map((note) => note.textContent);
  };
  expect(await notices()).to.deep.equal([]);
  // Repeated ids and empty rows keep the drawn view small.
  el.columns = [...columns, ...Array.from({ length: 999 }, () => ({ id: 'region' }))];
  expect(await notices()).to.deep.equal(['Columns: only the first 1,000 of 1,001 entries are retained.']);
  el.columns = columns;
  expectDevWarning('lyra-collection-truncated:lr-data-view:rows');
  expectDevWarning('lyra-collection-truncated:lr-data-view:columns');
  el.rows = [...rows, ...Array.from({ length: 10_000 }, () => ({}))];
  expect(await notices()).to.deep.equal(['Rows: only the first 10,000 of 10,001 entries are retained.']);
  el.columns = Array.from({ length: 10_001 }, () => ({ id: 'region' }));
  expect(await notices(), 'one for each').to.deep.equal([
    'Rows: only the first 10,000 of 10,001 entries are retained.', 'Columns: only the first 1,000 of 10,001 entries are retained.']);
  el.strings = { knowledgeBaseAdminInputLimit: 'Some entries were omitted.' };
  expect(await notices()).to.deep.equal(['Some entries were omitted.']);
  el.strings = {};
  el.columns = columns;
  el.rows = rows;
  expect(await notices()).to.deep.equal([]);
  // A plain text table.
  el.view = 'table';
  el.columns = [{ id: 'region' }];
  el.rows = Array.from({ length: 10_001 }, (_, index) => ({ region: `Region ${index}` }));
  expect(await notices()).to.deep.equal(['Rows: only the first 10,000 of 10,001 entries are retained.']);
});
