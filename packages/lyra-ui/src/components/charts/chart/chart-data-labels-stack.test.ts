import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { seriesPalette, LyraChart } from '../../lr-chart.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';
import { announcementTexts } from '../../../../test/chart-fixtures.js';

// Locale formatting and RTL fixtures deliberately retain the unregistered English messages.
expectLocaleFallback('de-DE', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'loading',
]);

expectLocaleFallback('ar', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartSummary',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendIncreasing',
  'chartTypeBar',
  'chartValueLabel',
  'liteChartMarkSummary',
  'loading',
]);

expectLocaleFallback('ar-EG', [
  'chartLegend',
  'chart',
  'chartCategory',
  'chartData',
  'chartPointLabel',
  'chartSummary',
  'chartSummaryEmpty',
  'chartSummarySeparator',
  'chartSummaryWithData',
  'chartTrendFlat',
  'chartTypeBar',
  'loading',
]);

// Unsupported-attribute regression tests below deliberately author these; see the helper.
expectStaleAttribute('lr-chart', 'horizontal');

expectStaleAttribute('lr-chart', 'annotations');

testLegendVisibilityEvents('chart', async (controlledHidden = false) => {
  const element = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
  element.labels = ['A'];
  element.datasets = [{ label: 'Revenue', data: [1] }];
  element.hiddenDatasets = controlledHidden ? [0] : undefined;
  await element.updateComplete;
  return element;
});

describe('chart robustness regressions', () => {
  it('lets a focused canvas activate the same datum detail as pointer input', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'bar';
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('tabindex')).to.equal('0');
    const details: unknown[] = [];
    el.addEventListener('lr-point-activate', (event) => details.push((event as CustomEvent).detail));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

    expect(details).to.deep.equal([{ datasetIndex: 0, index: 1, label: 'B', value: 20 }]);
  });

  it('renders activation controls in the generated data table with the documented datum detail', async () => {
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const activation = el.shadowRoot!.querySelector('[part="data-table"] tbody button') as HTMLButtonElement;
    expect(activation?.textContent?.trim()).to.equal('10');
    let detail: unknown;
    el.addEventListener('lr-point-activate', (event) => (detail = (event as CustomEvent).detail), {
      once: true,
    });
    activation.click();
    expect(detail).to.deep.equal({ datasetIndex: 0, index: 0, label: 'A', value: 10 });
  });

  it('suppresses the generated fallback table when custom data-table content is supplied', async () => {
    const el = (await fixture(html`
      <lr-chart>
        <table slot="data-table"><tbody><tr><td>Custom table</td></tr></tbody></table>
      </lr-chart>
    `)) as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    await aTimeout(0);

    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] > table')).to.have.length(0);
    expect(el.querySelectorAll('table[slot="data-table"]')).to.have.length(1);
  });

it('caps the generated table at 1,000 endpoint-preserving records and announces the sampling alternative', async () => {
    const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
    const el = (await fixture(html`<lr-chart
      with-data-table
      .strings=${{ chartDataSampled: 'Sampled records; use a custom table.' }}
    ></lr-chart>`)) as LyraChart;
    el.labels = labels;
    el.datasets = [{ label: 'Revenue', data: labels.map((_, index) => index) }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const rows = [...el.shadowRoot!.querySelectorAll('[part="data-table"] tbody tr')];
    expect(rows.length).to.be.at.most(1000);
    expect(rows.length).to.be.greaterThan(2);
    expect(rows[0]!.querySelector('th')?.textContent).to.equal('C0');
    expect(rows.at(-1)!.querySelector('th')?.textContent).to.equal('C1000');
    expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain(
      'Sampled records',
  );
});

it('names the sampled plot, not a generated table, when a custom data table is slotted', async () => {
  const labels = Array.from({ length: 1001 }, (_, index) => `C${index}`);
  const el = (await fixture(html`<lr-chart
    .strings=${{ chartPlotSampled: 'Sampled plot; the table lists all data.' }}
  ><table slot="data-table"><tbody><tr><td>Custom table</td></tr></tbody></table></lr-chart>`)) as LyraChart;
  el.labels = labels;
  el.datasets = [{ label: 'Revenue', data: labels.map((_, index) => index) }];
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null);

  expect(el.shadowRoot!.querySelector('[part="data-truncation"]')?.textContent).to.contain('Sampled plot');
});

it('keeps initial sampling silent and announces only a later transition into sampling', async () => {
  // The preceding integration test proves real high-cardinality data reaches the sampling notice.
  // A controllable predicate isolates its mount-versus-transition announcement lifecycle here.
  let sampled = true;
  const el = document.createElement('lr-chart') as LyraChart;
  (el as any).generatedDataIsSampled = () => sampled;
  el.strings = { chartDataSampled: 'Sampled records; use a custom table.' };
  el.labels = ['C0'];
  el.datasets = [{ label: 'Series 0', data: [0] }];
  el.withoutAnimation = true;
  el.withoutLegend = true;
  const mount = await fixture(html`<div></div>`);
  mount.append(el);
  await el.updateComplete;
  await waitUntil(() => (el as any).chart != null, 'chart never became ready', { timeout: 5_000 });

  expect(announcementTexts()).to.deep.equal([]);

  sampled = false;
  el.requestUpdate();
  await el.updateComplete;
  sampled = true;
  el.requestUpdate();
  await el.updateComplete;

  expect(announcementTexts()).to.deep.equal(['Sampled records; use a custom table.']);
});

it('locale-formats generated table values, row ordinals, and summary counts', async () => {
    const el = (await fixture(html`<lr-chart locale="ar-EG" with-data-table></lr-chart>`)) as LyraChart;
    el.labels = [];
    el.datasets = [{ label: 'Revenue', data: [1234.5] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const formatter = new Intl.NumberFormat(resolveLyraLocale(el));
    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect(table.querySelector('tbody th')?.textContent).to.contain(formatter.format(1));
    expect(table.querySelector('tbody td')?.textContent).to.equal(formatter.format(1234.5));
    expect(el.shadowRoot!.querySelector('[part="description"]')?.textContent).to.contain(
      formatter.format(1),
    );
  });

  it('formats generated data-table cells through valueFormatter with table context', async () => {
    const contexts: string[] = [];
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [{ label: 'Revenue', data: [1234.5] }];
    el.valueFormatter = (value, context) => {
      contexts.push(context);
      return `${context}:€${value.toFixed(2)}`;
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect(
      el.shadowRoot!.querySelector('[part="data-table"] tbody td')?.textContent?.trim(),
    ).to.equal('table:€1234.50');
    expect(contexts).to.include('table');
  });

  it('routes the spoken surface (description and keyboard announcement) through valueFormatter', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'Revenue', data: [1234.5] }];
    el.valueFormatter = (value, context) => `${context}:€${value.toFixed(2)}`;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect((el as any).chartDescription()).to.contain('table:€1234.50');

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    expect((el as any).keyboardDatumAnnouncement).to.contain('table:€1234.50');
  });

  it('adds formatted totals to the accessible table when stacked and stackTotals are enabled', async () => {
    const el = (await fixture(html`
      <lr-chart
        type="bar"
        stacked
        stack-totals
        with-data-table
        .strings=${{ chartTotal: 'Gesamt' }}
      ></lr-chart>
    `)) as LyraChart;
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'Product', data: [10, null] },
      { label: 'Services', data: [20, null] },
    ];
    el.valueFormatter = (value, context) => `${context}:${value}`;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      'Category',
      'Product',
      'Services',
      'Gesamt',
    ]);
    expect([...table.querySelectorAll('tbody tr')].map((row) =>
      [...row.querySelectorAll('td')].map((cell) => cell.textContent?.trim()),
    )).to.deep.equal([
      ['table:10', 'table:20', 'table:30'],
      ['No data', 'No data', 'No data'],
    ]);
  });

  it('renders distinct, labelled accessible totals for primary and secondary-axis stacks', async () => {
    const el = (await fixture(html`
      <lr-chart
        type="line"
        stacked
        stack-totals
        with-data-table
        y-label="Revenue"
        y2-label="Duration"
        .strings=${{ chartAxisTotal: '{axis} sum' }}
      ></lr-chart>
    `)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Product', data: [10] },
      { label: 'Services', data: [20] },
      { label: 'Runtime', data: [5], axis: 'y2' },
      { label: 'Queue', data: [7], axis: 'y2' },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect([...table.querySelectorAll('thead th')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      'Category',
      'Product',
      'Services',
      'Runtime',
      'Queue',
      'Revenue sum',
      'Duration sum',
    ]);
    expect([...table.querySelectorAll('tbody td')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      '10',
      '20',
      '5',
      '7',
      '30',
      '12',
    ]);
  });

  it('does not add a total column when stackTotals is unset or the chart is not stacked', async () => {
    const el = (await fixture(html`<lr-chart type="bar" with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Product', data: [10] },
      { label: 'Services', data: [20] },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] thead th')).to.have.length(3);

    el.stackTotals = true;
    await el.updateComplete;
    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] thead th')).to.have.length(3);
  });

  it('lets string overrides replace fixed legend and tooltip punctuation', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.strings = { chartValueLabel: '{label} equals {value}' };
    el.valueFormatter = (value, context) => `${context}-${value}`;
    el.config = { data: { datasets: [{ label: 'Revenue', data: [10, 20] }] } };

    expect(
      (el as any).tooltipLabel({
        parsed: { y: 20 },
        dataset: { label: 'Revenue' },
      }),
    ).to.equal('Revenue equals tooltip-20');
    const labels = (el as any).legendLabels({});
    expect(labels[0].text).to.equal('Revenue equals legend-30');
  });

  it('materializes CSS expressions for every caller-supplied canvas color route', async () => {
    const el = (await fixture(html`
      <lr-chart
        style="
          --series-color: rgb(10, 20, 30);
          --slice-color: rgb(40, 50, 60);
          --point-color: rgb(70, 80, 90);
          --segment-color: rgb(100, 110, 120);
        "
      ></lr-chart>
    `)) as LyraChart;
    el.datasets = [
      {
        label: 'Revenue',
        data: [1, 2],
        color: ['var(--series-color)', 'var(--slice-color)'],
        pointColors: ['var(--point-color)'],
        segmentColors: ['var(--segment-color)'],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const dataset = (el as any).buildConfig().data.datasets[0];
    expect(dataset.backgroundColor).to.deep.equal(['rgb(10, 20, 30)', 'rgb(40, 50, 60)']);
    expect(dataset.borderColor).to.deep.equal(['rgb(10, 20, 30)', 'rgb(40, 50, 60)']);
    expect(dataset.pointBackgroundColor).to.deep.equal(['rgb(70, 80, 90)']);
    expect(dataset.segment.borderColor({ p0DataIndex: 0 })).to.equal('rgb(100, 110, 120)');
  });

  it('does not confuse a legitimate sentinel-like canvas color with an invalid expression', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1], color: 'rgb(1, 2, 3)' }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect((el as any).buildConfig().data.datasets[0].borderColor).to.equal('rgb(1, 2, 3)');
  });

  it('materializes currentColor and falls back from unresolved canvas variables', async () => {
    const el = (await fixture(html`
      <lr-chart style="color: rgb(21, 31, 41)"></lr-chart>
    `)) as LyraChart;
    el.datasets = [
      { label: 'Current', data: [1], color: 'currentColor' },
      { label: 'Missing', data: [2], color: 'var(--missing-series-color)' },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const datasets = (el as any).buildConfig().data.datasets;
    expect(datasets[0].borderColor).to.equal('rgb(21, 31, 41)');
    expect(datasets[1].borderColor).to.equal(seriesPalette(el)[1]);
  });

  it('materializes color-mix expressions before handing them to canvas', async () => {
    const el = (await fixture(html`
      <lr-chart
        style="
          --mix-start: rgb(255, 0, 0);
          --mix-end: rgb(0, 0, 255);
        "
      ></lr-chart>
    `)) as LyraChart;
    el.datasets = [
      {
        label: 'Mixed',
        data: [1],
        color: 'color-mix(in srgb, var(--mix-start) 50%, var(--mix-end))',
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const color = (el as any).buildConfig().data.datasets[0].borderColor as string;
    expect(color).to.not.match(/(?:color-mix|var)\(/);
    expect(CSS.supports('color', color)).to.be.true;
  });
});

describe('data labels and stack totals', () => {
  it('leaves the datalabels plugin display disabled when data-labels is unset (additive-guarantee)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    const config = (el as any).buildConfig();
    // Keep an unset chart explicitly disabled even if a consumer independently
    // registers chartjs-plugin-datalabels globally.
    expect(config.options.plugins.datalabels.display).to.equal(false);
  });

  it('enables the datalabels plugin display when data-labels is set', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    const config = (el as any).buildConfig();
    expect(config.options.plugins.datalabels.display).to.not.equal(false);
    expect(config.options.plugins.datalabels.textStrokeWidth).to.be.greaterThan(0);
    expect(config.options.plugins.datalabels.textStrokeColor).to.be.a('string');
  });

  it('reflects the data-labels attribute to the dataLabels property', async () => {
    const el = (await fixture(html`<lr-chart data-labels></lr-chart>`)) as LyraChart;
    expect((el as unknown as { dataLabels: boolean }).dataLabels).to.equal(true);
  });

  it('keeps visual stack totals inactive until the chart is actually stacked', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Product', data: [10] },
      { label: 'Services', data: [20] },
    ];
    el.stackTotals = true;

    let datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(false);

    el.stacked = true;
    datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(true);
  });

  it('computes null-aware per-category stack totals', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1', 'Q2', 'Q3'];
    el.datasets = [
      { label: 'A', data: [10, null as unknown as number, 5] },
      { label: 'B', data: [20, 30, null as unknown as number] },
    ];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    // Per-category totals across datasets on the same axis, skipping nulls:
    // Q1 = 10+20 = 30, Q2 = 0+30 = 30, Q3 = 5+0 = 5.
    const totals = (el as any).computeStackTotals('y');
    expect(totals).to.deep.equal([30, 30, 5]);
  });

  it('returns no total for a category whose every value is null', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'A', data: [10, null as unknown as number] },
      { label: 'B', data: [20, null as unknown as number] },
    ];
    (el as unknown as { stacked: boolean }).stacked = true;
    (el as unknown as { stackTotals: boolean }).stackTotals = true;
    const totals = (el as any).computeStackTotals('y');
    // Q1 = 30; Q2 all-null -> null (no total drawn), not 0.
    expect(totals[0]).to.equal(30);
    expect(totals[1]).to.equal(null);
  });

  it('builds a chart with the data-labels plugin registered per-instance without disturbing a sibling chart', async () => {
    // A labelled chart and a plain chart on the same page. Per-instance
    // registration means the plugin attaches ONLY to the labelled one; a global
    // registration would attach to (and crash the next update of) the plain one.
    const pair = await fixture<HTMLElement>(html`<div style="display:flex;width:640px;max-width:100%;height:240px">
      <lr-chart data-labels type="bar" style="width:50%;height:240px"></lr-chart>
      <lr-chart type="bar" style="width:50%;height:240px"></lr-chart>
    </div>`);
    const labelled = pair.querySelector<LyraChart>('lr-chart[data-labels]')!;
    labelled.labels = ['Jan', 'Feb'];
    labelled.datasets = [{ label: 'Revenue', data: [10, 20] }];
    const plain = pair.querySelector<LyraChart>('lr-chart:not([data-labels])')!;
    plain.labels = ['Jan', 'Feb'];
    plain.datasets = [{ label: 'Cost', data: [5, 8] }];

    await labelled.updateComplete;
    await plain.updateComplete;
    await waitUntil(() => (labelled as any).chart != null, 'labelled chart never initialized', {
      timeout: 5000,
    });
    await waitUntil(() => (plain as any).chart != null, 'plain chart never initialized', {
      timeout: 5000,
    });
    // The labelled chart's per-instance plugin is present; the plain chart's
    // config carries no plugins array (so the plugin never touches it).
    await waitUntil(() => (labelled as any).dataLabelsPlugin != null, 'plugin never loaded', {
      timeout: 5000,
    });
    expect((labelled as any).buildConfig().plugins).to.be.an('array').with.lengthOf(1);
    expect((plain as any).buildConfig().plugins).to.equal(undefined);

    // The plugin must be attached to the LIVE chart, not merely present in the
    // config: chart.js reads config.plugins only at construction, so a plugin
    // that resolved after the chart was first built has to force a rebuild.
    // isPluginEnabled() reflects what the live instance actually registered.
    await waitUntil(
      () => (labelled as any).chart?.isPluginEnabled?.('datalabels') === true,
      'data-labels plugin never attached to the live chart',
      { timeout: 5000 },
    );
    expect((plain as any).chart.isPluginEnabled('datalabels')).to.equal(false);

    // Force a redraw of the plain chart — a globally-registered datalabels would
    // throw here in its beforeUpdate hook. Per-instance registration keeps it safe.
    plain.datasets = [{ label: 'Cost', data: [6, 9] }];
    await plain.updateComplete;
    // Boolean projection, not `.to.exist` on the live instance -- see the primitive-projection
    // note above.
    expect((plain as any).chart != null).to.be.true;
  });

  it('attaches the data-labels plugin to the live chart when turned on after first render', async () => {
    // Turn-on-after-connect: the chart is built plain, then data-labels flips on.
    // The plugin resolves after construction, so applyDataLabelsPlugin() must
    // rebuild the chart for it to attach (chart.update() can't add a plugin).
    const el = (await fixture(html`<lr-chart type="bar"></lr-chart>`)) as LyraChart;
    el.labels = ['Jan', 'Feb'];
    el.datasets = [{ label: 'Revenue', data: [10, 20] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'chart never initialized', { timeout: 5000 });
    expect((el as any).chart.isPluginEnabled('datalabels')).to.equal(false);

    (el as unknown as { dataLabels: boolean }).dataLabels = true;
    await el.updateComplete;
    await waitUntil(
      () => (el as any).chart?.isPluginEnabled?.('datalabels') === true,
      'data-labels plugin never attached after turn-on',
      { timeout: 5000 },
    );
  });
});

describe('per-series stack groups and per-axis stacking', () => {
  it('leaves stacking unchanged across x/y/y2 when stackedAxes is left unset (legacy `stacked` alone)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.stacked = true;
    el.labels = ['A'];
    el.datasets = [
      { label: 'primary', data: [1] },
      { label: 'secondary', data: [2], axis: 'y2' },
    ];
    const config = (el as any).buildConfig();
    expect(config.options.scales.x.stacked).to.equal(true);
    expect(config.options.scales.y.stacked).to.equal(true);
    expect(config.options.scales.y2.stacked).to.equal(true);
  });

  it('lets stackedAxes keep a secondary-axis overlay unstacked while the primary axis stays stacked', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.stacked = true;
    el.stackedAxes = { y2: false };
    el.labels = ['A', 'B'];
    el.datasets = [
      { label: 'primary bars', data: [1, 2] },
      { label: 'overlay line', data: [3, 4], axis: 'y2' },
    ];
    const config = (el as any).buildConfig();
    expect(config.options.scales.x.stacked, 'x mirrors the primary y resolution').to.equal(true);
    expect(config.options.scales.y.stacked).to.equal(true);
    expect(config.options.scales.y2.stacked).to.equal(false);
  });

  it('lets stackedAxes turn stacking on for one axis while chart-wide `stacked` stays false', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stackedAxes = { y: true };
    el.labels = ['A', 'B'];
    el.datasets = [{ label: 'x', data: [1, 2] }];
    const config = (el as any).buildConfig();
    expect(config.options.scales.x.stacked).to.equal(true);
    expect(config.options.scales.y.stacked).to.equal(true);
  });

  it('carries a series\' `stack` group id onto its Chart.js dataset, omitting the key when unset', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.labels = ['A'];
    el.datasets = [
      { label: 'a', data: [1], stack: 'group-a' },
      { label: 'b', data: [2] },
    ];
    const config = (el as any).buildConfig();
    expect(config.data.datasets[0].stack).to.equal('group-a');
    expect('stack' in config.data.datasets[1]).to.equal(false);
  });

  it('computes independent per-category totals for two stack groups sharing one axis', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.labels = ['Q1', 'Q2'];
    el.datasets = [
      { label: 'a1', data: [1, 2], stack: 'a' },
      { label: 'a2', data: [10, 20], stack: 'a' },
      { label: 'b1', data: [100, 200], stack: 'b' },
    ];
    expect((el as any).computeStackTotals('y', 'a')).to.deep.equal([11, 22]);
    expect((el as any).computeStackTotals('y', 'b')).to.deep.equal([100, 200]);
  });

  it('keeps an omitted computeStackTotals group argument scoped to ungrouped series, unchanged from before `stack` existed', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'ungrouped-1', data: [5] },
      { label: 'ungrouped-2', data: [7] },
      { label: 'grouped', data: [1000], stack: 'other' },
    ];
    expect((el as any).computeStackTotals('y')).to.deep.equal([12]);
  });

  it('draws a canvas stack total above only the topmost dataset of each stack group', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.stacked = true;
    el.stackTotals = true;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'a1', data: [1], stack: 'a' },
      { label: 'a2', data: [2], stack: 'a' },
      { label: 'b1', data: [10], stack: 'b' },
    ];
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 0, dataIndex: 0 })).to.equal(false);
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(true);
    expect(datalabels.display({ datasetIndex: 2, dataIndex: 0 })).to.equal(true);
    expect(datalabels.formatter(3, { datasetIndex: 1, dataIndex: 0 })).to.equal('3');
    expect(datalabels.formatter(10, { datasetIndex: 2, dataIndex: 0 })).to.equal('10');
  });

  it('never draws a stack total for a series on an axis stackedAxes leaves unstacked', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'line';
    el.stacked = true;
    el.stackTotals = true;
    el.stackedAxes = { y2: false };
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'primary', data: [1] },
      { label: 'overlay', data: [99], axis: 'y2' },
    ];
    const datalabels = (el as any).buildConfig().options.plugins.datalabels;
    expect(datalabels.display({ datasetIndex: 1, dataIndex: 0 })).to.equal(false);
  });
});

describe('tooltip title/footer formatters', () => {
  it('adds no tooltip callbacks object at all when nothing opts in (matches pre-feature behavior)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    const tooltipOptions = (el as any).buildConfig().options.plugins.tooltip;
    expect('callbacks' in tooltipOptions).to.equal(false);
  });

  it('leaves the label callback out when only tooltipTitleFormatter is set (no formatter/valueFormatter)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.tooltipTitleFormatter = () => 'Title';
    const callbacks = (el as any).buildConfig().options.plugins.tooltip.callbacks;
    expect(callbacks.label).to.equal(undefined);
    expect(callbacks.title).to.be.a('function');
    expect(callbacks.footer).to.equal(undefined);
  });

  it('runs tooltipTitleFormatter once per tooltip against every hovered item', () => {
    const seenLengths: number[] = [];
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Revenue', data: [10] },
      { label: 'Cost', data: [4] },
    ];
    el.tooltipTitleFormatter = (items) => {
      seenLengths.push(items.length);
      return items.map((item) => item.seriesLabel).join(' & ');
    };
    const config = (el as any).buildConfig();
    const items = [
      { datasetIndex: 0, dataIndex: 0, parsed: { y: 10 }, raw: { y: 10 }, dataset: { label: 'Revenue' } },
      { datasetIndex: 1, dataIndex: 0, parsed: { y: 4 }, raw: { y: 4 }, dataset: { label: 'Cost' } },
    ];
    const title = config.options.plugins.tooltip.callbacks.title(items);
    expect(title).to.equal('Revenue & Cost');
    expect(seenLengths).to.deep.equal([2]);
  });

  it('runs tooltipFooterFormatter against every hovered item, e.g. a category total', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Revenue', data: [10] },
      { label: 'Cost', data: [4] },
    ];
    el.tooltipFooterFormatter = (items) =>
      `Total: ${items.reduce((sum, item) => sum + item.value, 0)}`;
    const config = (el as any).buildConfig();
    const items = [
      { datasetIndex: 0, dataIndex: 0, parsed: { y: 10 }, raw: { y: 10 }, dataset: { label: 'Revenue' } },
      { datasetIndex: 1, dataIndex: 0, parsed: { y: 4 }, raw: { y: 4 }, dataset: { label: 'Cost' } },
    ];
    const footer = config.options.plugins.tooltip.callbacks.footer(items);
    expect(footer).to.equal('Total: 14');
  });

  it('never calls tooltipFooterFormatter when no hovered item resolves a numeric value', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.type = 'bar';
    el.labels = ['Q1'];
    el.datasets = [{ label: 'Revenue', data: [10] }];
    let calls = 0;
    el.tooltipFooterFormatter = () => {
      calls += 1;
      return 'unreachable';
    };
    const config = (el as any).buildConfig();
    const footer = config.options.plugins.tooltip.callbacks.footer([
      { datasetIndex: 0, dataIndex: 0, parsed: {}, raw: {}, dataset: { label: 'Revenue' } },
    ]);
    expect(calls).to.equal(0);
    expect(footer).to.equal(undefined);
  });
});
