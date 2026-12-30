import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import '../../lr-box-plot.js';
import type { LyraBoxPlot, LyraBoxPlotSummary } from '../../lr-box-plot.js';
import { resolveLyraLocale } from '../../../localization.js';
import { registerBoxPlotTestLocaleFallbacks } from './fixtures/chart-test-setup.js';
import { rearmDevWarnings } from '../../../../test/expected-dev-warnings.js';
import { politeTexts, mediaQueryList } from '../../../../test/box-plot-fixtures.js';

beforeEach(() => rearmDevWarnings('lr-chart-peer:'));

registerBoxPlotTestLocaleFallbacks();

describe('box-plot family-contract regressions', () => {
  it('drops dataset entries without array data while retaining a valid rendered sibling', async () => {
    const datasets = [
      null,
      undefined,
      { label: 'Missing data' },
      { label: 'Null data', data: null },
      {
        label: 'Latency',
        data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }],
      },
    ] as unknown as LyraBoxPlot['datasets'];
    const el = (await fixture(html`<lr-box-plot
      with-data-table
      .labels=${['North']}
      .datasets=${datasets}
    ></lr-box-plot>`)) as LyraBoxPlot;

    await waitUntil(() => (el as any).chart != null, 'valid sibling series never rendered', {
      timeout: 5000,
    });

    expect(el.datasets.map((series) => series.label)).to.deep.equal(['Latency']);
    expect(el.shadowRoot!.querySelector('canvas')).to.exist;
    expect(el.shadowRoot!.querySelector('[part="data-table"]')!.textContent).to.contain('Latency');
    await expect(el).to.be.accessible();
  });

  it('clones valid summaries for the peer and rejects non-monotonic five-number data', async () => {
    const source = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.datasets = [{
      label: 'S',
      data: [source, { min: 5, q1: 4, median: 3, q3: 2, max: 1 }],
    }];
    const config = (el as unknown as { buildConfig(): any }).buildConfig();
    expect(config.data.datasets[0].data[0]).to.deep.equal(source);
    expect(config.data.datasets[0].data[0]).to.not.equal(source);
    expect(config.data.datasets[0].data[1]).to.equal(null);
    config.data.datasets[0].data[0].whiskerMin = -1;
    expect((source as { whiskerMin?: number }).whiskerMin).to.equal(undefined);
  });

  it('formats CSV summaries and emits the normalized box event before the legacy event', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A'];
    el.datasets = [{ label: 'S', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    el.formatter = ({ value, surface }) => `${surface}:${value}`;
    expect(el.exportData('csv')).to.contain('export:3');
    expect(
      (el as unknown as { boxPlotDescription(): string }).boxPlotDescription()
    ).to.contain('spoken:3');
    const order: string[] = [];
    let detail: unknown;
    el.addEventListener('lr-datum-activate', (event) => {
      order.push('datum');
      detail = (event as CustomEvent).detail;
    });
    (el as unknown as { activateBox(value: unknown): void }).activateBox({
      datasetIndex: 0,
      index: 0,
      label: 'A',
      value: { min: 1, q1: 2, median: 3, q3: 4, max: 5 },
    });
    expect(order).to.deep.equal(['datum']);
    expect(detail).to.deep.include({ kind: 'box', datasetIndex: 0, index: 0 });
  });

  it('formats the tooltip label callback through a per-instance formatter, and skips it for an invalid point', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.formatter = ({ value, surface }) => `${surface}:${value}`;
    el.datasets = [{ label: 'Series', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    await el.updateComplete;
    const label = (el as unknown as { buildConfig(): any }).buildConfig().options.plugins.tooltip
      .callbacks.label as (context: { dataset?: { label?: unknown }; raw?: unknown }) => string[] | undefined;
    expect(typeof label).to.equal('function');
    const statistics = ['Min: tooltip:1', 'Q1: tooltip:2', 'Median: tooltip:3', 'Q3: tooltip:4', 'Max: tooltip:5'];
    expect(
      label({ dataset: { label: 'Series' }, raw: { min: 1, q1: 2, median: 3, q3: 4, max: 5 } }),
    ).to.deep.equal(['Series', ...statistics]);
    expect(
      label({ dataset: { label: '' }, raw: { min: 1, q1: 2, median: 3, q3: 4, max: 5 } }),
    ).to.deep.equal(statistics);
    expect(label({ dataset: { label: 'Series' }, raw: null })).to.equal(undefined);
    expect(
      label({ dataset: { label: 'Series' }, raw: { min: 5, q1: 4, median: 3, q3: 2, max: 1 } }),
    ).to.equal(undefined);
  });

  it('identifies the series, category and scale behind a tooltip value', async () => {
    const seen: Array<Record<string, unknown>> = [];
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['First', 'Second'];
    el.datasets = [
      { label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] },
      {
        label: 'Cost',
        data: [
          null as unknown as LyraBoxPlotSummary,
          { min: 6, q1: 7, median: 8, q3: 9, max: 10 },
        ],
      },
    ];
    el.formatter = (context) => {
      seen.push({ ...context });
      return String(context.value);
    };
    await el.updateComplete;
    const label = (el as unknown as { buildConfig(): any }).buildConfig().options.plugins.tooltip
      .callbacks.label as (context: unknown) => string | undefined;
    label({
      dataset: { label: 'Cost' },
      datasetIndex: 1,
      dataIndex: 1,
      raw: { min: 6, q1: 7, median: 8, q3: 9, max: 10 },
    });

    const tooltip = seen.filter((context) => context['surface'] === 'tooltip');
    expect(tooltip.map((context) => context['statistic']), 'the tooltip formats all five statistics')
      .to.deep.equal(['min', 'q1', 'median', 'q3', 'max']);
    for (const context of tooltip) {
      expect(context['datasetIndex'], 'the hovered dataset reaches the formatter').to.equal(1);
      expect(context['index'], 'so does the hovered category index').to.equal(1);
      expect(context['label'], 'so does the category label').to.equal('Second');
      expect(context['seriesLabel'], 'so does the series label').to.equal('Cost');
      expect(context['axis'], 'and names the scale it is plotted on').to.equal('y');
    }
  });

  it('names the value scale on every axis tick it formats', async () => {
    const seen: Array<Record<string, unknown>> = [];
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    el.formatter = (context) => {
      seen.push({ ...context });
      return String(context.value);
    };
    await el.updateComplete;
    const ticks = (el as unknown as { buildConfig(): any }).buildConfig().options.scales.y.ticks;
    ticks.callback(4);
    const tick = seen.find((context) => context['surface'] === 'tick');
    expect(tick?.['axis'], 'a value tick names its scale').to.equal('y');
  });

  it('uses the legacy value formatter when the structured formatter is absent', () => {
    const el = document.createElement('lr-box-plot') as LyraBoxPlot;
    el.valueFormatter = (value, context) => `${context}:${value}`;
    el.labels = ['A'];
    el.datasets = [{ label: 'Series', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];

    expect(el.exportData('csv')).to.contain('table:3');
    const callback = (el as any).buildConfig().options.plugins.tooltip.callbacks.label;
    expect(callback({ raw: { min: 1, q1: 2, median: 3, q3: 4, max: 5 } })).to.deep.equal(
      ['Min: tooltip:1', 'Q1: tooltip:2', 'Median: tooltip:3', 'Q3: tooltip:4', 'Max: tooltip:5']
    );
  });

  it('passes all five statistics through structured table, spoken, and export metadata', async () => {
    const contexts: Array<Record<string, unknown>> = [];
    const point = { min: 1, q1: 2, median: 3, q3: 4, max: 5 };
    const el = (await fixture(html`<lr-box-plot with-data-table></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['Cohort A'];
    el.datasets = [{ label: 'Latency', data: [point] }];
    el.formatter = (context) => {
      contexts.push({ ...context });
      return `${context.surface}:${context.statistic ?? 'value'}:${context.value}`;
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'box plot never initialized');

    const tableText = el.shadowRoot!.querySelector('[part="data-table"]')!.textContent ?? '';
    for (const statistic of ['min', 'q1', 'median', 'q3', 'max']) {
      expect(tableText).to.contain(`table:${statistic}:`);
    }
    expect(el.exportData('csv')).to.contain('export:median:3');

    (
      el as unknown as { activateBox: (datum: unknown) => void }
    ).activateBox({ datasetIndex: 0, index: 0, label: 'Cohort A', value: point });
    await el.updateComplete;
    const spoken = el.shadowRoot!.querySelector('p[aria-hidden="true"]')?.textContent ?? '';
    for (const statistic of ['min', 'q1', 'median', 'q3', 'max']) {
      expect(spoken).to.contain(`spoken:${statistic}:`);
      expect(contexts.some((context) =>
        context['datasetIndex'] === 0 &&
        context['index'] === 0 &&
        context['label'] === 'Cohort A' &&
        context['seriesLabel'] === 'Latency' &&
        context['statistic'] === statistic,
      )).to.be.true;
    }
  });

  it('labels the spoken median range with median formatter metadata', () => {
    const contexts: Array<{ value: number; statistic?: string; index?: number }> = [];
    const axes: (string | undefined)[] = [];
    const el = document.createElement('lr-box-plot') as LyraBoxPlot;
    el.labels = ['First', 'Last'];
    el.datasets = [{
      label: 'Latency',
      data: [
        { min: -20, q1: 1, median: 3, q3: 5, max: 90 },
        { min: -40, q1: 4, median: 9, q3: 12, max: 120 },
      ],
    }];
    el.formatter = (context) => {
      contexts.push({ value: context.value, statistic: context.statistic, index: context.index });
      axes.push(context.axis);
      return `${context.statistic}:${context.value}`;
    };

    expect((el as unknown as { boxPlotDescription(): string }).boxPlotDescription()).to.contain(
      'median:3',
    );
    expect(contexts).to.deep.equal([
      { value: 3, statistic: 'median', index: 0 },
      { value: 9, statistic: 'median', index: 1 },
    ]);
    expect(
      axes,
      'every spoken summary value names the scale it was measured on',
    ).to.deep.equal(['y', 'y']);
  });
});

describe('box-plot robustness regressions', () => {
  it('suppresses the generated fallback table when custom data-table content is supplied', async () => {
    const el = (await fixture(html`
      <lr-box-plot>
        <table slot="data-table"><tbody><tr><td>Custom distributions</td></tr></tbody></table>
      </lr-box-plot>
    `)) as LyraBoxPlot;
    el.datasets = [{ label: 'x', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    await aTimeout(0);

    expect(el.shadowRoot!.querySelectorAll('[part="data-table"] > table')).to.have.length(0);
  });

  it('locale-formats summary counts, row ordinals, and every generated table number', async () => {
    const el = (await fixture(html`<lr-box-plot locale="ar-EG"></lr-box-plot>`)) as LyraBoxPlot;
    el.datasets = [
      {
        label: 'Latency',
        data: [{ min: 1000, q1: 1100, median: 1234.5, q3: 1300, max: 1400 }],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    const formatter = new Intl.NumberFormat(resolveLyraLocale(el));
    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect(table.querySelector('tbody th')?.textContent).to.contain(formatter.format(1));
    expect([...table.querySelectorAll('tbody td')].map((cell) => cell.textContent?.trim())).to.deep.equal([
      'Latency',
      formatter.format(1000),
      formatter.format(1100),
      formatter.format(1234.5),
      formatter.format(1300),
      formatter.format(1400),
    ]);
    expect(el.shadowRoot!.querySelector('[part="description"]')?.textContent).to.contain(
      formatter.format(1),
    );
  });

  it('allows component string overrides to reach its generated summary and caption', async () => {
    const el = (await fixture(html`
      <lr-box-plot
        .strings=${{
          boxPlotSummaryWithData: 'Distributions: {summaries}',
          boxPlotData: 'Distribution table',
        }}
      ></lr-box-plot>
    `)) as LyraBoxPlot;
    el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    expect(el.shadowRoot!.querySelector('[part="description"]')?.textContent).to.contain(
      'Distributions:',
    );
    expect(el.shadowRoot!.querySelector('caption')?.textContent).to.equal('Distribution table');
  });

  it('drops malformed five-number points without poisoning valid summaries or table cells', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['Broken', 'Valid'];
    el.datasets = [
      {
        label: 'Latency',
        data: [
          { min: 1, q1: 2, median: NaN, q3: 4, max: 5 },
          { min: 10, q1: 20, median: 30, q3: 40, max: 50 },
        ],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    const text = el.shadowRoot!.textContent ?? '';
    expect(text).to.not.contain('NaN');
    expect(el.shadowRoot!.querySelectorAll('tbody tr')).to.have.length(1);
    expect(el.shadowRoot!.querySelector('tbody th')?.textContent).to.equal('Valid');
    const configured = (el as any).buildConfig().data.datasets[0].data;
    expect(configured[0]).to.equal(null);
    expect(configured[1]).to.include({ min: 10, q1: 20, median: 30, q3: 40, max: 50 });
  });

  it('does not recreate a detached chart from an already scheduled update', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.datasets = [{ label: 'x', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    el.datasets = [{ label: 'x', data: [{ min: 2, q1: 3, median: 4, q3: 5, max: 6 }] }];
    el.remove();
    await el.updateComplete;
    expect((el as unknown as { chart?: unknown }).chart === undefined).to.equal(true);
  });

  it('automatically refreshes canvas colors after an ancestor theme mutation', async () => {
    const wrapper = await fixture<HTMLElement>(html`<div><lr-box-plot></lr-box-plot></div>`);
    const el = wrapper.querySelector('lr-box-plot') as LyraBoxPlot;
    el.datasets = [{ label: 'x', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    let refreshes = 0;
    const refreshTheme = el.refreshTheme.bind(el);
    el.refreshTheme = () => {
      refreshes++;
      refreshTheme();
    };
    wrapper.setAttribute('data-lr-theme-scope', '');
    wrapper.style.setProperty('--lr-theme-color-surface-default', 'rgb(31, 41, 51)');
    await aTimeout(0);

    expect(refreshes).to.equal(1);
    expect((el as any).chart.options.plugins.tooltip.backgroundColor).to.equal(
      'rgb(31, 41, 51)',
    );
  });

  it('materializes caller-supplied box colors before handing them to canvas', async () => {
    const el = (await fixture(html`
      <lr-box-plot style="--box-color: rgb(12, 34, 56)"></lr-box-plot>
    `)) as LyraBoxPlot;
    el.datasets = [
      {
        label: 'Latency',
        color: 'var(--box-color)',
        data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    const dataset = (el as any).buildConfig().data.datasets[0];
    expect(dataset.borderColor).to.equal('rgb(12, 34, 56)');
    expect(dataset.medianColor).to.equal('rgb(12, 34, 56)');
    expect(dataset.backgroundColor).to.be.a('string').and.not.contain('var(').and.not.equal('rgb(12, 34, 56)');
    expect(dataset.backgroundColor).to.contain('0.28');
  });

  it('renders a visually distinct median line inside the box fill across light and dark themes', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) =>
      mediaQueryList(query, query === '(prefers-reduced-motion: reduce)');
    try {
      for (const theme of ['light', 'dark'] as const) {
        const el = (await fixture(html`
          <lr-box-plot data-lr-theme=${theme} style="inline-size:320px;block-size:240px"></lr-box-plot>
        `)) as LyraBoxPlot;
        el.labels = ['K=2'];
        el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
        await el.updateComplete;
        await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
        const chart = (el as any).chart;
        const canvas = el.shadowRoot!.querySelector('canvas')!;
        const ctx = canvas.getContext('2d')!;
        const scaleX = canvas.width / chart.width;
        const scaleY = canvas.height / chart.height;
        const box = chart.getDatasetMeta(0).data[0];
        const centerX = Math.round(box.x * scaleX);
        const medianY = Math.round(box.median * scaleY);
        const fillY = Math.round(((box.q1 + box.median) / 2) * scaleY);
        const medianPixel = [...ctx.getImageData(centerX, medianY, 1, 1).data];
        const fillPixel = [...ctx.getImageData(centerX, fillY, 1, 1).data];
        expect(medianPixel[3], `${theme}: median pixel is painted`).to.be.greaterThan(0);
        expect(fillPixel[3], `${theme}: box interior pixel is painted`).to.be.greaterThan(0);
        expect(medianPixel, `${theme}: median line contrasts with box interior`).to.not.deep.equal(fillPixel);
      }
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('paints visible pixels for a degenerate min===max five-number summary', async () => {
    const originalMatchMedia = window.matchMedia;
    window.matchMedia = (query: string) =>
      mediaQueryList(query, query === '(prefers-reduced-motion: reduce)');
    try {
      const el = (await fixture(html`
        <lr-box-plot style="inline-size:320px;block-size:200px"></lr-box-plot>
      `)) as LyraBoxPlot;
      el.labels = ['A'];
      el.datasets = [
        { label: 'Flat', data: [{ min: 5, q1: 5, median: 5, q3: 5, max: 5 }] },
      ];
      await el.updateComplete;
      await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
      const canvas = el.shadowRoot!.querySelector('canvas')!;
      const pixels = canvas.getContext('2d')!.getImageData(0, 0, canvas.width, canvas.height).data;
      expect(
        pixels.some((value, index) => index % 4 === 3 && value > 0),
        'a zero-IQR box/whisker still paints visible pixels instead of collapsing to nothing',
      ).to.equal(true);
    } finally {
      window.matchMedia = originalMatchMedia;
    }
  });

  it('styles its public peer-load error as an error state', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    await (el as any).onBoxPlotPluginLoaded(null);
    await el.updateComplete;

    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    const computed = getComputedStyle(error);
    expect(computed.paddingTop).to.not.equal('0px');
    expect(computed.textAlign).to.equal('center');
  });
});

describe('box-plot context and flow', () => {
  it('redraws for live inherited lang and dir changes without another reactive property change', async () => {
    const wrapper = await fixture(html`<div lang="en-US" dir="ltr"><lr-box-plot></lr-box-plot></div>`);
    const el = wrapper.querySelector('lr-box-plot') as LyraBoxPlot;
    el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    expect((el as any).chart.options.locale).to.equal('en-US');
    expect((el as any).chart.options.scales.y.position).to.equal('left');

    wrapper.setAttribute('lang', 'de-DE');
    wrapper.setAttribute('dir', 'rtl');
    await aTimeout(0);
    await el.updateComplete;

    expect((el as any).chart.options.locale).to.equal('de-DE');
    expect((el as any).chart.options.scales.y.position).to.equal('right');
  });

  it('keeps its visible table and a long wrapping legend in normal document flow', async () => {
    const wrapper = await fixture(html`
      <div style="inline-size: 256px">
        <lr-box-plot with-data-table with-legend></lr-box-plot>
        <div id="after">After box plot</div>
      </div>
    `);
    const el = wrapper.querySelector('lr-box-plot') as LyraBoxPlot;
    el.labels = ['A'];
    el.datasets = [{
      label: 'A deliberately long translated latency distribution label that must remain visible',
      data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }],
    }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    await aTimeout(0);

    const table = el.shadowRoot!.querySelector('[part="data-table"] table') as HTMLTableElement;
    const legendItem = el.shadowRoot!.querySelector('[part~="legend-item"]') as HTMLElement;
    const after = wrapper.querySelector('#after') as HTMLElement;
    expect((legendItem) != null).to.equal(true);
    expect(legendItem.textContent).to.contain('must remain visible');
    expect(legendItem.getBoundingClientRect().right).to.be.at.most(
      el.getBoundingClientRect().right + 0.5,
    );
    expect(table.getBoundingClientRect().bottom).to.be.at.most(
      el.getBoundingClientRect().bottom + 0.5,
    );
    expect(after.getBoundingClientRect().top).to.be.at.least(
      el.getBoundingClientRect().bottom - 0.5,
    );
    expect((el as any).buildConfig().options.plugins.legend.display).to.equal(false);

    legendItem.click();
    await el.updateComplete;
    const hiddenLegendItem = el.shadowRoot!.querySelector<HTMLElement>('[part~="legend-item"]')!;
    expect((el as any).chart.isDatasetVisible(0)).to.equal(false);
    expect(hiddenLegendItem.getAttribute('aria-pressed')).to.equal('false');
    expect(hiddenLegendItem.part.contains('legend-item-hidden')).to.be.true;
    expect(getComputedStyle(hiddenLegendItem).textDecorationLine).to.contain('line-through');
  });

  it('re-resolves a public box color for the DOM legend on theme refresh', async () => {
    const el = (await fixture(html`
      <lr-box-plot with-legend style="--box-color: rgb(10, 20, 30)"></lr-box-plot>
    `)) as LyraBoxPlot;
    el.datasets = [{
      label: 'Latency',
      color: 'var(--box-color)',
      data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }],
    }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    let swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.backgroundColor).to.equal('rgb(10, 20, 30)');

    el.style.setProperty('--box-color', 'rgb(40, 50, 60)');
    el.refreshTheme();
    await el.updateComplete;
    swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.backgroundColor).to.equal('rgb(40, 50, 60)');
  });

  it('wraps long peer-load errors and skips theme redraw while off-screen', async () => {
    const el = (await fixture(html`<lr-box-plot style="inline-size: 180px"></lr-box-plot>`)) as LyraBoxPlot;
    el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    el.strings = {
      boxPlotMissingLibrary:
        'A deliberately long translated dependency error that must wrap safely',
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });
    const chart = (el as any).chart;
    const data = chart.data;

    (el as any).visible = false;
    el.refreshTheme();
    expect(chart.data).to.equal(data);

    (el as any).loading = false;
    (el as any).loadFailed = true;
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(getComputedStyle(error).overflowWrap).to.equal('anywhere');
    expect(error.scrollWidth).to.be.at.most(error.clientWidth);
  });
});

describe('per-box interactivity', () => {
  const twoSeries = () => [
    {
      label: 'Latency',
      data: [
        { min: 1, q1: 2, median: 3, q3: 4, max: 5 },
        { min: 2, q1: 3, median: 4, q3: 5, max: 6 },
      ],
    },
    {
      label: 'Throughput',
      data: [
        { min: 10, q1: 20, median: 30, q3: 40, max: 50 },
        { min: 11, q1: 21, median: 31, q3: 41, max: 51 },
      ],
    },
  ];

  it('exposes the canvas as a keyboard-navigable surface', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('tabindex')).to.equal('0');
    expect(canvas.getAttribute('role')).to.equal('application');
  });

  it('announces the focused box summary and walks boxes with Arrow/Home/End', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect(politeTexts(), 'mounting must not announce an initial box').to.deep.equal([]);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    const first = politeTexts().at(-1) ?? '';
    expect(first).to.contain('Latency');
    expect(first).to.contain('A');
    expect(first, 'the five-number summary is the whole point of a box').to.contain('3');

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().at(-1)).to.not.equal(first);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().at(-1)).to.contain('Throughput');

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().at(-1)).to.equal(first);
  });

  it('emits lr-datum-activate carrying the five-number summary on keyboard activation', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;

    const details: unknown[] = [];
    el.addEventListener('lr-datum-activate', (event) => details.push((event as CustomEvent).detail));
    for (const init of [{ key: 'ArrowRight', altKey: true }, { key: ' ', ctrlKey: true },
      { key: 'Enter', metaKey: true }, { key: 'Enter', isComposing: true }, { key: 'End', keyCode: 229 }]) {
      const key = new KeyboardEvent('keydown', { ...init, bubbles: true, cancelable: true });
      canvas.dispatchEvent(key);
      expect(key.defaultPrevented).to.equal(false);
    }
    expect(details).to.have.length(0);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(details).to.deep.equal([
      {
        kind: 'box',
        datasetIndex: 0,
        index: 0,
        label: 'A',
        value: { min: 1, q1: 2, median: 3, q3: 4, max: 5 },
      },
    ]);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    expect((details[1] as { index: number }).index).to.equal(1);
  });

  it('ignores a legend click when capture swaps the series before the button handles it', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot with-legend .labels=${['A', 'B']} .datasets=${twoSeries()}></lr-box-plot>`);
    const first = () => el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="legend-item"]');
    await waitUntil(() => !!first());
    let requests = 0;
    el.addEventListener('lr-legend-visibility-change-request', () => requests++);
    el.addEventListener('click', () => { el.datasets = twoSeries().reverse(); }, { capture: true, once: true });
    first()!.click();
    await el.updateComplete;
    expect(requests).to.equal(0);
    expect(el.hiddenDatasets).to.equal(undefined);
    expect(first()!.textContent).to.include(twoSeries()[1]!.label);
    first()!.click();
    await el.updateComplete;
    expect(requests).to.equal(1);
    expect(el.hiddenDatasets).to.deep.equal([0]);
  });

  it('activates replacement boxes with Enter and Space only after they are drawn', async () => {
    const el = await fixture<LyraBoxPlot>(html`<lr-box-plot .labels=${['A', 'B']} .datasets=${twoSeries()}></lr-box-plot>`);
    await waitUntil(() => (el as unknown as { chart?: unknown }).chart != null, 'initial boxes drawn');
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    const medians: number[] = [];
    el.addEventListener('lr-datum-activate', (event) => medians.push((event as CustomEvent).detail.value.median));
    el.datasets = twoSeries().reverse();
    for (const key of ['Enter', ' ']) canvas.dispatchEvent(new KeyboardEvent('keydown', { key }));
    expect(medians, 'replacement boxes are not drawn yet').to.deep.equal([]);
    await el.updateComplete;
    for (const key of ['Enter', ' ']) canvas.dispatchEvent(new KeyboardEvent('keydown', { key }));
    expect(medians).to.deep.equal([30, 30]);
  });

  it('emits lr-datum-activate from the wired pointer handler and stays silent on a miss', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const chart = (el as any).chart;
    const original = chart.getElementsAtEventForMode;
    // Stub the mode-specific lookup rather than synthesizing real canvas hit-testing geometry.
    chart.getElementsAtEventForMode = (
      _event: unknown,
      mode: string,
      options: unknown,
      useFinalPosition: unknown,
    ) => {
      expect(mode).to.equal('nearest');
      expect(options).to.deep.equal({ intersect: true });
      expect(useFinalPosition).to.equal(true);
      return [{ datasetIndex: 1, index: 1 }];
    };
    try {
      const onClick = (el as any).buildConfig().options.onClick;
      const details: unknown[] = [];
      el.addEventListener('lr-datum-activate', (event) => details.push((event as CustomEvent).detail));
      onClick({}, [], chart);
      expect(details).to.deep.equal([
        {
          kind: 'box',
          datasetIndex: 1,
          index: 1,
          label: 'B',
          value: { min: 11, q1: 21, median: 31, q3: 41, max: 51 },
        },
      ]);

      chart.getElementsAtEventForMode = () => [];
      onClick({}, [], chart);
      expect(details).to.have.lengthOf(1);
    } finally {
      chart.getElementsAtEventForMode = original;
    }
  });

  it('keeps the keyboard cursor inside the data after the box count shrinks', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;

    el.datasets = [{ label: 'Latency', data: [{ min: 1, q1: 2, median: 3, q3: 4, max: 5 }] }];
    el.labels = ['A'];
    await el.updateComplete;

    const details: unknown[] = [];
    el.addEventListener('lr-datum-activate', (event) => details.push((event as CustomEvent).detail));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(details).to.deep.equal([
      { kind: 'box', datasetIndex: 0, index: 0, label: 'A', value: { min: 1, q1: 2, median: 3, q3: 4, max: 5 } },
    ]);
  });

  it('ignores focus and keydown when there are no addressable boxes', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, undefined, { timeout: 5000 });

    expect(politeTexts()).to.deep.equal([]);
    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    expect(politeTexts()).to.deep.equal([]);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts()).to.deep.equal([]);
    expect((el as any).keyboardDatumIndex).to.equal(0);
  });

  it('supports ArrowDown/ArrowUp as forward/backward aliases and ignores an unrecognized key', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    const first = politeTexts().at(-1) ?? '';

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    await el.updateComplete;
    const second = politeTexts().at(-1) ?? '';
    expect(second, 'ArrowDown must move forward, like ArrowRight').to.not.equal(first);

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().at(-1), 'ArrowUp must move backward, like ArrowLeft').to.equal(first);

    const countBeforeIgnoredKey = politeTexts().length;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().length, 'an unrecognized key must not change the announcement').to.equal(
      countBeforeIgnoredKey,
    );
  });

  it('swaps Arrow key forward/backward semantics under RTL', async () => {
    const wrapper = await fixture(html`<div dir="rtl"><lr-box-plot></lr-box-plot></div>`);
    const el = wrapper.querySelector('lr-box-plot') as LyraBoxPlot;
    el.labels = ['A', 'B'];
    el.datasets = twoSeries();
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    const first = politeTexts().at(-1) ?? '';

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    await el.updateComplete;
    const second = politeTexts().at(-1) ?? '';
    expect(second, 'ArrowLeft must move forward under RTL, mirroring ArrowRight under LTR').to.not.equal(
      first,
    );

    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().at(-1), 'ArrowRight must move backward under RTL').to.equal(first);
  });

  it('falls back to a localized point-index label when a box has no corresponding labels entry', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A'];
    el.datasets = [
      {
        label: 'Latency',
        data: [
          { min: 1, q1: 2, median: 3, q3: 4, max: 5 },
          { min: 2, q1: 3, median: 4, q3: 5, max: 6 },
        ],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'End', bubbles: true }));
    await el.updateComplete;
    expect(politeTexts().at(-1) ?? '').to.contain('Point 2');
  });

  it('skips a non-monotonic point when walking boxes with the keyboard, and excludes it from the total count', async () => {
    const el = (await fixture(html`<lr-box-plot></lr-box-plot>`)) as LyraBoxPlot;
    el.labels = ['A', 'B', 'C'];
    el.datasets = [
      {
        label: 'Latency',
        data: [
          { min: 1, q1: 2, median: 3, q3: 4, max: 5 },
          { min: 5, q1: 4, median: 3, q3: 2, max: 1 },
          { min: 2, q1: 3, median: 4, q3: 5, max: 6 },
        ],
      },
    ];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    expect(politeTexts().at(-1) ?? '', 'only the 2 valid points are addressable').to.contain('of 2');

    const details: unknown[] = [];
    el.addEventListener('lr-datum-activate', (event) => details.push((event as CustomEvent).detail));
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
    await el.updateComplete;
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(
      (details[0] as { index: number }).index,
      'the invalid middle point must be skipped entirely, landing on the third data point',
    ).to.equal(2);
  });
});
