import { LYRA_DEFAULT_STRINGS, registerLyraLocale } from '../../../internal/localization.js';
import { renderedChartTextBox as renderedBox } from '../../../../test/chart-rendered-box.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-box-plot.js';
import type { LyraBoxPlot, LyraBoxPlotSummary } from '../../lr-box-plot.js';
import { recordInlineStyleWrites } from '../../../../test/inline-style-writes.js';
import { loadBoxPlotAndRegister } from './box-plot.class.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { fakeChartModule, fakeBoxPlotModule } from '../../../../test/box-plot-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-chart-peer:'));

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'chartLegend',
  'boxPlot',
  'boxPlotData',
  'boxPlotMax',
  'boxPlotMedian',
  'boxPlotMin',
  'boxPlotQ1',
  'boxPlotQ3',
  'boxPlotSeriesSummary',
  'boxPlotSummaryEmpty',
  'boxPlotSummaryWithData',
  'chartCategory',
  'chartPointLabel',
  'chartSeriesLabel',
  'chartSummarySeparator',
  'chartTrendFlat',
  'chartTrendIncreasing',
  'loading',
]);

expectLocaleFallback('ar-EG', [
  'chartLegend',
  'boxPlot',
  'boxPlotData',
  'boxPlotMax',
  'boxPlotMedian',
  'boxPlotMin',
  'boxPlotQ1',
  'boxPlotQ3',
  'boxPlotSeriesSummary',
  'boxPlotSummaryEmpty',
  'boxPlotSummaryWithData',
  'chartCategory',
  'chartPointLabel',
  'chartSeriesLabel',
  'chartSummarySeparator',
  'chartTrendFlat',
  'loading',
]);

testLegendVisibilityEvents('box-plot', async (controlledHidden = false) => {
  const element = (await fixture(html`<lr-box-plot with-legend></lr-box-plot>`)) as LyraBoxPlot;
  element.labels = ['A'];
  element.datasets = [{ label: 'Range', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
  element.hiddenDatasets = controlledHidden ? [0] : undefined;
  await element.updateComplete;
  return element;
});

describe('bounded box-plot fallback paths', () => {
  const point = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };

  for (const locale of ['en-US', 'de-DE', 'ar-EG']) {
    it(`preserves default CSV summary precision and string guards under ${locale}`, () => {
      const el = document.createElement('lr-box-plot') as LyraBoxPlot;
      el.locale = locale;
      el.labels = ['+category', 'invalid', 'non-finite'];
      el.datasets = [{ label: '=series', data: [
        { min: -1.23456789, q1: -0.0004, median: 0.000123456, q3: 1.23456789, max: 1234.56789 },
        { min: 5, q1: 4, median: 3, q3: 2, max: 1 },
        { min: 1, q1: 2, median: 3, q3: 4, max: Infinity },
      ] }];
      expect(el.exportData('csv')).to.equal([
        'category,series,min,q1,median,q3,max',
        "'+category,'=series,-1.23456789,-0.0004,0.000123456,1.23456789,1234.56789",
      ].join('\r\n'));
    });
  }

  it('preserves explicit export formatter precedence, empty strings, and formula guards', () => {
    const el = document.createElement('lr-box-plot') as LyraBoxPlot;
    el.labels = ['A'];
    el.datasets = [{ label: 'Series', data: [point] }];
    el.valueFormatter = (value, context) => `+${context}:${value}`;
    el.formatter = context => context.statistic === 'median' ? '' : `=${context.surface}:${context.value}`;
    expect(el.exportData('csv').split('\r\n')[1]).to.equal(
      "A,Series,'=export:1,'=export:2,,'=export:4,'=export:5",
    );
    el.formatter = undefined;
    expect(el.exportData('csv').split('\r\n')[1]).to.equal(
      "A,Series,'+table:1,'+table:2,'+table:3,'+table:4,'+table:5",
    );
    el.valueFormatter = () => '';
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('A,Series,,,,,');
  });

  it('exports both absent and present PNG snapshots and skips invalid CSV summaries', () => {
    const el = document.createElement('lr-box-plot') as LyraBoxPlot;
    el.labels = [];
    el.datasets = [
      {
        label: 'Series, quoted',
        data: [point, { min: 5, q1: 4, median: 3, q3: 2, max: 1 }],
      },
    ];
    expect(el.exportData('png')).to.equal('');
    expect(el.exportData('csv').split('\r\n')).to.have.length(2);
    expect(el.exportData('csv')).to.contain('"Series, quoted"');

    (el as unknown as { chart: { toBase64Image(): string } }).chart = {
      toBase64Image: () => 'data:image/png;base64,box',
    };
    expect(el.exportData('png')).to.equal('data:image/png;base64,box');
  });

  it('covers empty palettes, absent summaries, misses, and invalid legend indexes', () => {
    const el = document.createElement('lr-box-plot') as LyraBoxPlot;
    el.datasets = [{ label: '', data: [point] }];
    expect((el as unknown as {
      seriesColor(index: number, palette: string[]): string;
    }).seriesColor(0, [])).to.equal('transparent');

    const spoken = (el as unknown as {
      boxAnnouncement(
        datum: { datasetIndex: number; index: number; value: null },
        position: number,
        total: number,
      ): string;
    }).boxAnnouncement({ datasetIndex: 99, index: 4, value: null }, 0, 1);
    expect(spoken).to.contain('Series');

    const events: unknown[] = [];
    el.addEventListener('lr-point-activate', (event) => events.push((event as CustomEvent).detail));
    const hit = (indexes: unknown[]) => ({
      getElementsAtEventForMode: () => indexes,
    });
    (el as unknown as {
      handlePointClick(event: unknown, chart: unknown): void;
    }).handlePointClick({}, hit([]));
    (el as unknown as {
      handlePointClick(event: unknown, chart: unknown): void;
    }).handlePointClick({}, hit([{ datasetIndex: 99, index: 99 }]));
    expect(events).to.have.length(0);

    expect(() => (el as unknown as { toggleDataset(index: number): void }).toggleDataset(0)).to.not
      .throw();
    (el as unknown as { chart: unknown }).chart = {
      data: { datasets: [{}] },
      update: () => undefined,
      setDatasetVisibility: () => undefined,
    };
    expect(() => (el as unknown as { toggleDataset(index: number): void }).toggleDataset(-1)).to.not
      .throw();
    expect(() => (el as unknown as { toggleDataset(index: number): void }).toggleDataset(1)).to.not
      .throw();

    const invalid = document.createElement('lr-box-plot') as LyraBoxPlot;
    invalid.datasets = [
      { label: 'Broken', data: [{ min: 5, q1: 4, median: 3, q3: 2, max: 1 }] },
    ];
    const invalidEvents: unknown[] = [];
    invalid.addEventListener('lr-point-activate', (event) => {
      invalidEvents.push((event as CustomEvent).detail);
    });
    (invalid as unknown as {
      handlePointClick(event: unknown, chart: unknown): void;
    }).handlePointClick({}, hit([{ datasetIndex: 0, index: 0 }]));
    expect(invalidEvents, 'a detached box plot cannot activate a datum').to.deep.equal([]);
  });

  it('handles missing Chart.js metadata and source-index fallbacks when applying visibility', () => {
    const el = document.createElement('lr-box-plot') as LyraBoxPlot;
    expect((el as unknown as { applyDatasetVisibility(): boolean }).applyDatasetVisibility()).to.be
      .false;

    let visibility: [number, boolean] | undefined;
    (el as unknown as { chart: unknown }).chart = {
      data: { datasets: [{}] },
      getDatasetMeta: () => undefined,
      setDatasetVisibility: (index: number, visible: boolean) => {
        visibility = [index, visible];
      },
    };
    expect((el as unknown as { applyDatasetVisibility(): boolean }).applyDatasetVisibility()).to.be
      .true;
    el.datasets = [{ label: 'A', data: [point] }];
    el.hiddenDatasets = [0];
    expect((el as unknown as { applyDatasetVisibility(): boolean }).applyDatasetVisibility()).to.be
      .true;
    expect(visibility).to.deep.equal([0, false]);
  });

  it('reports peer registration failures without retaining a malformed load', async () => {
    const registrationError = new Error('box registration failed');
    const chart = fakeChartModule(() => {
      throw registrationError;
    });
    const originalWarn = console.warn;
    const warnings: unknown[][] = [];
    console.warn = (...args: unknown[]) => warnings.push(args);
    try {
      expect(
        await loadBoxPlotAndRegister(
          () => Promise.resolve(chart),
          () => Promise.resolve(fakeBoxPlotModule()),
        ),
      ).to.equal(null);
      expect(warnings.flat()).to.contain(registrationError);
    } finally {
      console.warn = originalWarn;
    }
  });
});

describe('data-table disclosure', () => {
  async function boxPlotWith(markup: unknown): Promise<LyraBoxPlot> {
    const el = (await fixture(markup as never)) as LyraBoxPlot;
    el.labels = ['K=2', 'K=3'];
    el.datasets = [
      {
        label: 'Loss',
        data: [
          { min: 1, q1: 2, median: 3, q3: 4, max: 5 },
          { min: 2, q1: 3, median: 4, q3: 5, max: 6 },
        ],
      },
    ];
    await el.updateComplete;
    return el;
  }

  function toggleButton(el: LyraBoxPlot): HTMLButtonElement | null {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="data-table-toggle"]');
  }

  function tableWrapper(el: LyraBoxPlot): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part~="data-table"]')!;
  }

  it('renders no toggle at all while the property is unset', async () => {
    const collapsed = await boxPlotWith(html`<lr-box-plot></lr-box-plot>`);
    expect(toggleButton(collapsed) === null, 'opt-in only').to.be.true;
    expect(tableWrapper(collapsed).hasAttribute('data-visually-hidden')).to.be.true;

    const shown = await boxPlotWith(html`<lr-box-plot with-data-table></lr-box-plot>`);
    expect(
      toggleButton(shown) === null,
      'still opt-in when the table is already visible',
    ).to.be.true;
    expect(tableWrapper(shown).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('renders a labelled, wired disclosure button when opted in', async () => {
    const el = await boxPlotWith(html`<lr-box-plot data-table-toggle></lr-box-plot>`);
    const button = toggleButton(el)!;

    expect(button, 'the disclosure renders').to.exist;
    expect(button.textContent?.trim(), 'localized, not hard-coded').to.not.equal('');
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(button.getAttribute('aria-controls')).to.equal(tableWrapper(el).id);
    expect(tableWrapper(el).id, 'the wrapper carries a real id').to.not.equal('');
  });

  it('keeps a short localized disclosure label at the token hit-area width', async () => {
    const el = await boxPlotWith(html`<lr-box-plot
      data-table-toggle
      style="--lr-icon-button-size: 64px"
      .strings=${{ boxPlotData: 'i' }}
    ></lr-box-plot>`);
    const button = toggleButton(el);

    expect(button !== null, 'the disclosure renders').to.equal(true);
    if (!button) throw new Error('Expected a data-table disclosure button');
    expect(button.textContent?.trim()).to.equal('i');
    button.style.justifySelf = 'start';
    expect(button.getBoundingClientRect().width).to.be.at.least(64);
  });

  it('reveals the table on activation and keeps it in the DOM throughout', async () => {
    const el = await boxPlotWith(html`<lr-box-plot data-table-toggle></lr-box-plot>`);
    expect(el.shadowRoot!.querySelector('table'), 'present while collapsed').to.exist;
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.true;

    toggleButton(el)!.click();
    await el.updateComplete;

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(el.shadowRoot!.querySelector('table'), 'never left the DOM').to.exist;

    toggleButton(el)!.click();
    await el.updateComplete;
    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('false');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
  });

  it('synchronizes a slotted data table with the same live disclosure state', async () => {
    const el = await boxPlotWith(html`
      <lr-box-plot data-table-toggle>
        <table slot="data-table">
          <caption>Custom distributions</caption>
          <tbody><tr><td>Loss</td></tr></tbody>
        </table>
      </lr-box-plot>
    `);
    const custom = el.querySelector<HTMLTableElement>('table[slot="data-table"]')!;
    const wrapper = tableWrapper(el);

    expect(wrapper.hasAttribute('data-visually-hidden')).to.be.true;
    expect(wrapper.getBoundingClientRect().height).to.equal(1);
    expect(custom.textContent).to.contain('Loss');

    toggleButton(el)!.click();
    await el.updateComplete;

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper.hasAttribute('data-visually-hidden')).to.be.false;
    expect(wrapper.getBoundingClientRect().height).to.be.greaterThan(1);
  });

  it('starts expanded when with-data-table is set alongside the toggle', async () => {
    const el = await boxPlotWith(html`<lr-box-plot with-data-table data-table-toggle></lr-box-plot>`);

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('is accessible collapsed and expanded', async () => {
    const el = await boxPlotWith(html`<lr-box-plot data-table-toggle></lr-box-plot>`);
    await expect(el).to.be.accessible();

    toggleButton(el)!.click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});

describe('bidi isolation of formatted labels', () => {
  const LRE = '\u202a';
  const PDF = '\u202c';
  const BIDI_CONTROLS = /[\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069]/;
  const summary = (median: number): LyraBoxPlotSummary => ({
    min: median - 2, q1: median - 1, median, q3: median + 1, max: median + 2,
  });



  type Runtime = {
    scales: Record<string, { position: string; ticks: { label: unknown }[] }>;
    config: { plugins?: unknown[] };
  };

  it('embeds number-first ticks on an RTL canvas and isolates table cells, leaving CSV and names clean', async () => {
    const el = (await fixture(html`<lr-box-plot
      dir="rtl"
      with-data-table
      style="inline-size: 480px"
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[{ label: 'Latency', data: [summary(10), summary(20)] }]}
      .formatter=${({ value }: { value: number }) => `${value} ms`}
    ></lr-box-plot>`)) as LyraBoxPlot;
    await waitUntil(() => (el as any).chart != null, 'box plot never initialized', { timeout: 5000 });
    const chart = (el as unknown as { chart: Runtime }).chart;
    expect(chart.scales['y']!.position, 'the value axis stays at the logical start').to.equal('right');
    const valueTicks = chart.scales['y']!.ticks.map((tick) => String(tick.label));
    expect(valueTicks.length).to.be.greaterThan(1);
    for (const label of valueTicks) {
      expect(label.startsWith(LRE) && label.endsWith(PDF), label).to.equal(true);
    }
    expect(chart.scales['x']!.ticks.map((tick) => tick.label)).to.deep.equal([
      `${LRE}9:00 AM${PDF}`,
      `${LRE}10:00 AM${PDF}`,
    ]);

    await el.updateComplete;
    const firstRow = el.shadowRoot!.querySelector('table tbody tr')!;
    const cells = [...firstRow.querySelectorAll('td')].slice(1);
    expect(cells.map((cell) => cell.textContent)).to.deep.equal(['8 ms', '9 ms', '10 ms', '11 ms', '12 ms']);
    for (const cell of cells) {
      const text = cell.textContent ?? '';
      expect(renderedBox(cell, text.split(' ')[0]!).left, `cell "${text}"`).to.be.below(renderedBox(cell, 'ms').left);
    }
    const header = firstRow.querySelector('th')!;
    expect(renderedBox(header, '9:00').left, 'row header').to.be.below(renderedBox(header, 'AM').left);
    expect(BIDI_CONTROLS.test(el.shadowRoot!.textContent ?? ''), 'rendered DOM text').to.equal(false);
    expect(BIDI_CONTROLS.test(el.exportData('csv')), 'CSV export').to.equal(false);
  });

  it('keeps LTR tick strings exactly as formatted', async () => {
    const el = (await fixture(html`<lr-box-plot
      .labels=${['9:00 AM', '10:00 AM']}
      .datasets=${[{ label: 'Latency', data: [summary(10), summary(20)] }]}
      .formatter=${({ value }: { value: number }) => `${value} ms`}
    ></lr-box-plot>`)) as LyraBoxPlot;
    await waitUntil(() => (el as any).chart != null, 'box plot never initialized', { timeout: 5000 });
    const chart = (el as unknown as { chart: Runtime }).chart;
    expect(chart.scales['y']!.position).to.equal('left');
    expect(chart.scales['x']!.ticks.map((tick) => tick.label)).to.deep.equal(['9:00 AM', '10:00 AM']);
    for (const tick of chart.scales['y']!.ticks) {
      expect(BIDI_CONTROLS.test(String(tick.label)), String(tick.label)).to.equal(false);
    }
  });

  it('isolates the drawn tooltip lines on an RTL canvas', async () => {
    const el = (await fixture(html`<lr-box-plot
      dir="rtl"
      .labels=${['9:00 AM']}
      .datasets=${[{ label: 'Latency', data: [summary(10)] }]}
      .formatter=${({ value }: { value: number }) => `${value} ms`}
    ></lr-box-plot>`)) as LyraBoxPlot;
    await waitUntil(() => (el as any).chart != null, 'box plot never initialized', { timeout: 5000 });
    const chart = (el as unknown as {
      chart: {
        tooltip: {
          setActiveElements(active: { datasetIndex: number; index: number }[], position: { x: number; y: number }): void;
          title: string[];
          body: { lines: string[] }[];
        };
        draw(): void;
      };
    }).chart;
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index: 0 }], { x: 10, y: 10 });
    chart.draw();
    await waitUntil(() => chart.tooltip.title[0]?.startsWith(LRE), 'the tooltip title was never isolated');
    expect(chart.tooltip.title).to.deep.equal([`${LRE}9:00 AM${PDF}`]);
    expect(chart.tooltip.body[0]!.lines).to.deep.equal([
      `${LRE}Latency${PDF}`,
      `${LRE}Min: 8 ms${PDF}`,
      `${LRE}Q1: 9 ms${PDF}`,
      `${LRE}Median: 10 ms${PDF}`,
      `${LRE}Q3: 11 ms${PDF}`,
      `${LRE}Max: 12 ms${PDF}`,
    ]);
  });

  it('embeds a number-first tooltip value after an Arabic-script statistic name on an RTL canvas', async () => {
    const el = (await fixture(html`<lr-box-plot
      dir="rtl"
      .labels=${['أ']}
      .datasets=${[{ label: 'زمن', data: [summary(10)] }]}
      .strings=${{ boxPlotMin: 'أدنى', boxPlotQ1: 'ر١', boxPlotMedian: 'وسيط', boxPlotQ3: 'ر٣', boxPlotMax: 'أقصى' }}
      .formatter=${({ value }: { value: number }) => `${value} ms`}
    ></lr-box-plot>`)) as LyraBoxPlot;
    await waitUntil(() => (el as any).chart != null, 'box plot never initialized', { timeout: 5000 });
    const chart = (el as unknown as {
      chart: {
        tooltip: {
          setActiveElements(active: { datasetIndex: number; index: number }[], position: { x: number; y: number }): void;
          title: string[];
          body: { lines: string[] }[];
        };
        draw(): void;
      };
    }).chart;
    chart.tooltip.setActiveElements([{ datasetIndex: 0, index: 0 }], { x: 10, y: 10 });
    chart.draw();
    await waitUntil(() => chart.tooltip.body.length > 0, 'the tooltip never built its body');
    chart.draw();
    expect(chart.tooltip.title).to.deep.equal(['أ']);
    // Each line reads RTL from its name, so only the value is embedded.
    expect(chart.tooltip.body[0]!.lines).to.deep.equal([
      'زمن',
      `أدنى: ${LRE}8 ms${PDF}`,
      `ر١: ${LRE}9 ms${PDF}`,
      `وسيط: ${LRE}10 ms${PDF}`,
      `ر٣: ${LRE}11 ms${PDF}`,
      `أقصى: ${LRE}12 ms${PDF}`,
    ]);
    const line = document.createElement('div');
    line.dir = 'rtl';
    line.style.cssText = 'font: 16px sans-serif; white-space: pre; inline-size: max-content;';
    line.textContent = chart.tooltip.body[0]!.lines[3]!;
    document.body.append(line);
    try {
      expect(renderedBox(line, '10').left, 'number before unit').to.be.below(renderedBox(line, 'ms').left);
    } finally {
      line.remove();
    }
  });
});

describe('lr-box-plot style-src CSP', () => {
  it('paints legend swatches without inline style attribute writes (style-src CSP)', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot with-legend .labels=${['North']}></lr-box-plot>`);
    const first = { label: 'Latency', color: 'rgb(10, 20, 30)', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] };
    el.datasets = [first];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    // A second series renders a brand-new swatch, so its first style commit happens while recorded.
    const writes = await recordInlineStyleWrites(async () => {
      el.datasets = [first, { ...first, label: 'Throughput', color: 'rgb(40, 50, 60)' }];
      await el.updateComplete;
      await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="legend-swatch"]').length === 2);
    });
    expect(writes).to.deep.equal([]);
    const swatches = [...el.shadowRoot!.querySelectorAll<HTMLElement>('[part="legend-swatch"]')];
    expect(swatches.map((swatch) => swatch.style.backgroundColor !== '')).to.deep.equal([true, true]);
    expect(swatches.map((swatch) => getComputedStyle(swatch).backgroundColor === 'rgba(0, 0, 0, 0)')).to.deep.equal([false, false]);
  });
});

describe('csv decimal mark', () => {
  // A private-use tag: formats like fr-FR without replacing the real fr-FR catalog for later tests.
  before(() => registerLyraLocale('fr-FR-x-boxcsv', { ...LYRA_DEFAULT_STRINGS }));

  it('writes the fr-FR decimal comma on request and keeps the established point by default', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot lang="fr-FR-x-boxcsv"></lr-box-plot>`);
    el.labels = ['A'];
    el.datasets = [{ label: 'S', data: [{ min: -1.5, q1: 2, median: 3.25, q3: 4, max: 1234.5 }] }];
    expect(el.exportData('csv').split('\r\n')[1]).to.equal('A,S,-1.5,2,3.25,4,1234.5');
    expect(el.exportData('csv', { delimiter: 'auto' }).split('\r\n')[1]).to.equal('A;S;-1,5;2;3,25;4;1234,5');
  });
});

describe('context updates and peer-failure recovery', () => {
  it('clears cached description and data-table rows on context updates', async () => {
    // A private-use tag: formats like fr-FR without replacing the real fr-FR catalog for later tests.
    registerLyraLocale('fr-FR-x-boxdesc', { ...LYRA_DEFAULT_STRINGS });
    try {
      const wrapper = await fixture<HTMLDivElement>(html`<div lang="en-US">
        <lr-box-plot
          with-data-table
          .labels=${['North']}
          .datasets=${[{ label: '', data: [{ min: 1000, q1: 1100, median: 1234.5, q3: 1300, max: 1400 }] }]}
        ></lr-box-plot>
      </div>`);
      const el = wrapper.querySelector('lr-box-plot') as LyraBoxPlot;
      await waitUntil(() => (el as unknown as { chart?: unknown }).chart !== undefined, 'box plot initialized', { timeout: 5000 });
      await el.updateComplete;
      expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('1,234.5');
      expect(el.shadowRoot!.querySelector('[part="description"]')!.textContent).to.contain('1,234.5');

      wrapper.setAttribute('lang', 'fr-FR-x-boxdesc');
      await waitUntil(
        () => (el.shadowRoot!.querySelector('[part="data-table"]')?.textContent ?? '').includes('234,5'),
        'data-table rows refreshed after ancestor lang change',
      );
      expect(el.shadowRoot!.querySelector('[part="description"]')!.textContent).to.contain('234,5');

      registerLyraLocale('fr-FR-x-boxdesc', {
        ...LYRA_DEFAULT_STRINGS,
        boxPlotSummaryWithData: 'Boîte: {summaries}',
        chartSeriesLabel: 'Série personnalisée',
      });
      await waitUntil(
        () => (el.shadowRoot!.querySelector('[part="description"]')?.textContent ?? '').includes('Boîte:'),
        'description memo cleared after locale catalog update',
      );
      expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('Série personnalisée');
    } finally {
      registerLyraLocale('fr-FR-x-boxdesc', { ...LYRA_DEFAULT_STRINGS });
    }
  });

  it('draws the canvas chart when reconnecting after a peer load failure', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot
      .labels=${['Batch']}
      .datasets=${[{ label: 'Volume', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }]}
    ></lr-box-plot>`);
    const runtime = el as unknown as {
      chart?: unknown;
      loadFailed: boolean;
      onBoxPlotPluginLoaded(mod: null): Promise<void>;
    };
    await waitUntil(() => runtime.chart !== undefined, 'initial box plot initialized', { timeout: 5000 });

    await runtime.onBoxPlotPluginLoaded(null);
    await el.updateComplete;
    expect(runtime.loadFailed).to.equal(true);
    expect(runtime.chart === undefined).to.equal(true);
    expect(el.shadowRoot!.querySelector('canvas') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('[part="error"]') !== null).to.equal(true);

    const parent = el.parentElement!;
    el.remove();
    await aTimeout(0);
    parent.append(el);
    await waitUntil(() => runtime.chart !== undefined, 'reconnected box plot drew after loadFailed recovery', { timeout: 5000 });
    await el.updateComplete;
    expect(runtime.loadFailed).to.equal(false);
    expect(el.shadowRoot!.querySelector('[part="error"]') === null).to.equal(true);
    expect(el.shadowRoot!.querySelector('canvas') !== null).to.equal(true);
  });
});
