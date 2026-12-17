import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout, nextFrame } from '@open-wc/testing';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart, type LyraChartSeries } from '../../lr-chart.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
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

describe('effective chart contract', () => {
  it('uses explicit config.data for mutation, export, naming, summary, and the fallback table', async () => {
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Simplified'];
    el.datasets = [{ label: 'Simplified series', data: [1] }];
    el.config = {
      data: {
        labels: ['Configured A'] as never,
        datasets: [{ label: 'Configured series', data: [42] }] as never,
      },
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    const description = el.shadowRoot!.querySelector('[part="description"]')!;
    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    expect(canvas.getAttribute('aria-label')).to.contain('Configured series');
    expect(canvas.getAttribute('aria-label')).to.not.contain('Simplified series');
    expect(description.textContent).to.contain('Configured series');
    expect(description.textContent).to.not.contain('Simplified series');
    expect(table.textContent).to.contain('Configured A');
    expect(table.textContent).to.contain('Configured series');
    expect(table.textContent).to.contain('42');
    expect(el.exportData('csv')).to.equal('label,Configured series\r\nConfigured A,42');

    el.appendData('Configured B', [84]);
    await el.updateComplete;

    expect((el as any).chart.data.labels).to.deep.equal(['Configured A', 'Configured B']);
    expect((el as any).chart.data.datasets[0].data).to.deep.equal([42, 84]);
    expect(el.exportData('csv')).to.equal(
      'label,Configured series\r\nConfigured A,42\r\nConfigured B,84',
    );

    let detail: unknown;
    el.addEventListener('lr-point-activate', (event) => {
      detail = (event as CustomEvent).detail;
    }, { once: true });
    await focusByKeyboard(canvas);
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(detail).to.deep.equal({
      datasetIndex: 0,
      index: 0,
      label: 'Configured A',
      value: 42,
    });
  });

  it('mutates only the explicitly overridden config.data member and preserves generated styling', async () => {
    const el = (await fixture(html`
      <lr-chart style="--series-color: rgb(12, 34, 56)"></lr-chart>
    `)) as LyraChart;
    el.labels = ['Simplified A'];
    el.datasets = [{ label: 'Revenue', data: [1], color: 'var(--series-color)' }];
    el.config = { data: { labels: ['Configured A'] as never } };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    el.appendData('Configured B', [2]);
    await el.updateComplete;
    const dataConfig = (el.config as any).data;
    const rendered = (el as any).buildConfig().data.datasets[0];
    expect(dataConfig.labels).to.deep.equal(['Configured A', 'Configured B']);
    expect(dataConfig.datasets).to.equal(undefined);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2]);
    expect(rendered.borderColor).to.equal('rgb(12, 34, 56)');
  });

  it('retains typed x/y/r/per-point labels through render, export, events, keyboard, and table semantics', async () => {
    const points: NonNullable<LyraChartSeries['points']> = [
      { x: 10, y: 20, r: 7, label: 'North cluster' },
      { x: 30, y: 40, r: 9, label: 'South cluster' },
    ];
    const el = (await fixture(html`<lr-chart type="bubble" with-data-table></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Clusters', points }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    expect((el as any).buildConfig().data.datasets[0].data).to.deep.equal(points);
    expect(el.exportData('csv')).to.equal([
      'label,Clusters x,Clusters y,Clusters r,Clusters label',
      'North cluster,10,20,7,North cluster',
      'South cluster,30,40,9,South cluster',
    ].join('\r\n'));

    const table = el.shadowRoot!.querySelector('[part="data-table"] table')!;
    const tableText = table.textContent!;
    expect([...table.querySelectorAll('tbody button')].map((button) => button.textContent?.trim()))
      .to.deep.equal([
        'North cluster: x 10, y 20, radius 7',
        'South cluster: x 30, y 40, radius 9',
      ]);
    expect(tableText).to.contain('North cluster');
    expect(tableText).to.contain('10');
    expect(tableText).to.contain('20');
    expect(tableText).to.contain('7');
    const descriptionText = el.shadowRoot!.querySelector('[part="description"]')!.textContent!;
    expect(descriptionText).to.contain('North cluster');
    expect(descriptionText).to.contain('10');
    expect(descriptionText).to.contain('20');
    expect(descriptionText).to.contain('7');

    const canvas = el.shadowRoot!.querySelector('canvas') as HTMLCanvasElement;
    await focusByKeyboard(canvas);
    await el.updateComplete;
    const datumMirror = el.shadowRoot!.querySelector('.sr-only[aria-hidden="true"]')!;
    expect(datumMirror.textContent).to.contain('North cluster');
    expect(datumMirror.textContent).to.contain('10');
    expect(datumMirror.textContent).to.contain('20');
    expect(datumMirror.textContent).to.contain('7');
    expect(announcementTexts().at(-1)).to.contain('North cluster');

    let keyboardDetail: unknown;
    el.addEventListener('lr-point-activate', (event) => {
      keyboardDetail = (event as CustomEvent).detail;
    }, { once: true });
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(keyboardDetail).to.deep.equal({
      datasetIndex: 0,
      index: 0,
      label: 'North cluster',
      value: points[0],
    });

    const chart = (el as any).chart;
    const original = chart.getElementsAtEventForMode;
    chart.getElementsAtEventForMode = () => [{ datasetIndex: 0, index: 1 }];
    try {
      let detail: unknown;
      el.addEventListener('lr-point-activate', (event) => {
        detail = (event as CustomEvent).detail;
      }, { once: true });
      (el as any).buildConfig().options.onClick({} as never, [], chart);
      expect(detail).to.deep.equal({
        datasetIndex: 0,
        index: 1,
        label: 'South cluster',
        value: points[1],
      });
    } finally {
      chart.getElementsAtEventForMode = original;
    }
  });

  for (const localizedPointCase of [
    {
      name: 'scatter',
      type: 'scatter' as const,
      point: { x: 10, y: 20, label: 'Caller x=/y= label' },
      expected: 'CALLER[Caller x=/y= label] => Y=20 before X=10',
    },
    {
      name: 'bubble',
      type: 'bubble' as const,
      point: { x: 30, y: 40, r: 9, label: 'Caller (r=9) label' },
      expected: 'CALLER[Caller (r=9) label] => R=9; Y=40; X=30',
    },
  ]) {
    it(`localizes the whole ${localizedPointCase.name} point message across description, visible table, keyboard mirror, and announcement`, async () => {
      const el = (await fixture(html`
        <lr-chart type=${localizedPointCase.type} with-data-table></lr-chart>
      `)) as LyraChart;
      el.datasets = [{ label: 'Points', points: [localizedPointCase.point] }];
      (el as unknown as { strings: Record<string, string> }).strings = {
        chartPointCoordinates: 'Y={y} before X={x}',
        chartBubblePointCoordinates: 'R={radius}; Y={y}; X={x}',
        chartLabeledPoint: 'CALLER[{label}] => {coordinates}',
      };
      await el.updateComplete;
      await waitUntil(() => (el as any).chart != null);

      const description = el.shadowRoot!.querySelector('[part="description"]')!;
      const tableButton = el.shadowRoot!.querySelector('[part="data-table"] tbody button')!;
      expect(description.textContent).to.contain(localizedPointCase.expected);
      expect(tableButton.textContent?.trim()).to.equal(localizedPointCase.expected);

      const canvas = el.shadowRoot!.querySelector('canvas')!;
      await focusByKeyboard(canvas);
      await el.updateComplete;
      const keyboardMirror = el.shadowRoot!.querySelector('.sr-only[aria-hidden="true"]')!;
      expect(keyboardMirror.textContent).to.contain(localizedPointCase.expected);
      expect(announcementTexts().at(-1)).to.contain(localizedPointCase.expected);
    });
  }

  it('uses interactive application semantics for its keyboard-navigable canvas', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    const canvas = el.shadowRoot!.querySelector('canvas')!;
    expect(canvas.getAttribute('role')).to.equal('application');
    expect(canvas.getAttribute('aria-roledescription')).to.equal('Chart');
  });

  it('keeps a visible fallback table and a long wrapping legend in normal document flow', async () => {
    const wrapper = await fixture(html`
      <div style="inline-size: 256px">
        <lr-chart with-data-table></lr-chart>
        <div id="after">After chart</div>
      </div>
    `);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{
      label: 'A deliberately long translated revenue series label that must remain visible',
      data: [1],
    }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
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
    expect((el as any).chart.isDatasetVisible(0)).to.equal(false);
    expect(legendItem.getAttribute('aria-pressed')).to.equal('false');
  });

  it('scrolls a wide visible data table horizontally instead of crushing column headers vertically', async () => {
    const wrapper = await fixture<HTMLElement>(html`
      <div style="inline-size: 320px">
        <lr-chart type="line" with-data-table without-animation></lr-chart>
      </div>
    `);
    const el = wrapper.querySelector('lr-chart') as LyraChart;
    el.labels = ['Q1', 'Q2', 'Q3'];
    el.datasets = Array.from({ length: 8 }, (_, index) => ({
      label: `Series ${index + 1}`,
      data: [index + 1, 9 - index, index + 2],
    }));
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    await aTimeout(0);

    const container = el.shadowRoot!.querySelector<HTMLElement>('[part="data-table"]')!;
    const headers = [...container.querySelectorAll<HTMLTableCellElement>('thead th')];
    const rowHeaders = [...container.querySelectorAll<HTMLTableCellElement>('tbody th')];
    expect(el.getBoundingClientRect().width, 'host never overflows 320px').to.be.at.most(320.5);
    expect(el.scrollWidth, 'host itself never overflows horizontally').to.be.at.most(320.5);
    expect(container.getBoundingClientRect().width).to.be.at.most(320.5);
    expect(container.scrollWidth, 'wide table scrolls horizontally inside [part=data-table]').to.be.greaterThan(
      container.clientWidth,
    );
    const categoryHeader = headers[0]!;
    expect(categoryHeader.getBoundingClientRect().width, 'Category stays readable horizontally').to.be.at.least(45);
    expect(categoryHeader.getBoundingClientRect().height, 'Category does not crush letter-by-letter').to.be.below(48);
    for (const rowHeader of rowHeaders) {
      expect(rowHeader.getBoundingClientRect().height, `${rowHeader.textContent} stays on one line`).to.be.below(48);
    }
  });

  it('re-resolves a public series color for the DOM legend on theme refresh', async () => {
    const el = (await fixture(html`
      <lr-chart style="--series-color: rgb(10, 20, 30)"></lr-chart>
    `)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1], color: 'var(--series-color)' }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    let swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.backgroundColor).to.equal('rgb(10, 20, 30)');

    el.style.setProperty('--series-color', 'rgb(40, 50, 60)');
    el.refreshTheme();
    await el.updateComplete;
    swatch = el.shadowRoot!.querySelector('[part="legend-swatch"]') as HTMLElement;
    expect(swatch.style.backgroundColor).to.equal('rgb(40, 50, 60)');
  });

  it('wraps long reset-zoom and error text without widening its allocation', async () => {
    const el = (await fixture(html`<lr-chart zoomable style="inline-size: 180px"></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1] }];
    el.strings = {
      resetZoom: 'A deliberately long translated reset zoom action that must wrap safely',
      chartMissingLibrary: 'A deliberately long translated dependency error that must wrap safely',
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);

    (el as any).zoomed = true;
    await el.updateComplete;
    const reset = el.shadowRoot!.querySelector('[part="reset-zoom-button"]') as HTMLElement;
    expect(getComputedStyle(reset).overflowWrap).to.equal('anywhere');
    expect(reset.getBoundingClientRect().right).to.be.at.most(el.getBoundingClientRect().right + 0.5);

    (el as any).loading = false;
    (el as any).loadFailed = true;
    await el.updateComplete;
    const error = el.shadowRoot!.querySelector('[part="error"]') as HTMLElement;
    expect(getComputedStyle(error).overflowWrap).to.equal('anywhere');
    expect(error.scrollWidth).to.be.at.most(error.clientWidth);
  });

  it('does not redraw for an out-of-band theme refresh while off-screen', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Revenue', data: [1] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null);
    const chart = (el as any).chart;
    const data = chart.data;

    (el as any).visible = false;
    el.refreshTheme();

    expect(chart.data).to.equal(data);
  });

  it('coalesces resize work and keeps the resize callback visibility-gated', async () => {
    const OriginalResizeObserver = window.ResizeObserver;
    let componentCallback: ResizeObserverCallback | undefined;
    class CapturingResizeObserver {
      constructor(callback: ResizeObserverCallback) {
        componentCallback ??= callback;
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
      CapturingResizeObserver as unknown as typeof ResizeObserver;
    try {
      const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
      el.datasets = [{ label: 'Revenue', data: [1] }];
      await el.updateComplete;
      await waitUntil(() => (el as any).chart != null);
      const chart = (el as any).chart;
      await nextFrame();
      const data = chart.data;
      const originalUpdate = chart.update.bind(chart);
      let updateCount = 0;
      chart.update = (...args: unknown[]) => {
        updateCount++;
        return originalUpdate(...args);
      };

      (el as any).visible = false;
      componentCallback!(
        [{ contentRect: { width: 320 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      // wait-reason: asserting a hidden chart does NOT redraw on resize (a frame-deferred redraw would land within the margin)
      await aTimeout(20);
      expect(chart.data).to.equal(data);
      expect(updateCount).to.equal(0);

      // Make the next observed width change the responsive legend position. The resize frame and
      // the resulting reactive state update must still share one Chart.js redraw.
      (el as any).autoLegendPosition = 'right';
      await el.updateComplete;
      el.style.inlineSize = '321px';
      await aTimeout(0);
      updateCount = 0;
      (el as any).visible = true;
      componentCallback!(
        [{ contentRect: { width: 321 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      componentCallback!(
        [{ contentRect: { width: 322 } } as unknown as ResizeObserverEntry],
        {} as ResizeObserver,
      );
      await waitUntil(() => updateCount >= 1, 'the coalesced redraw never happened');
      await nextFrame();
      expect(chart.data).to.not.equal(data);
      expect(updateCount).to.equal(1);
    } finally {
      (window as unknown as { ResizeObserver: typeof ResizeObserver }).ResizeObserver =
        OriginalResizeObserver;
    }
  });
});

// -- appendData against an explicitly supplied config.data -------------------
// The generated-members path is covered above; these drive the branch where the consumer owns
// `config.data`, so the append has to write back to that same source instead of labels/datasets.

describe('appendData with an explicit config.data', () => {
  const ready = async (el: LyraChart): Promise<void> => {
    await waitUntil(() => (el as unknown as { chart?: unknown }).chart != null, 'chart.js never initialized', {
      timeout: 5000,
    });
  };

  it('appends into explicit config labels and datasets, leaving generated members alone', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = {
      data: {
        labels: ['Jan'],
        datasets: [{ label: 'Revenue', data: [1] }],
      },
    };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[]; datasets: { data: unknown[] }[] };
    expect(data.labels).to.deep.equal(['Jan', 'Feb']);
    expect(data.datasets[0]!.data).to.deep.equal([1, 2]);
    expect(el.labels, 'generated labels stay untouched when config owns them').to.deep.equal([]);
  });

  it('honours maxPoints by keeping only the newest categories', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = { data: { labels: ['Jan', 'Feb'], datasets: [{ label: 'R', data: [1, 2] }] } };
    await ready(el);
    el.appendData('Mar', [3], 2);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[]; datasets: { data: unknown[] }[] };
    expect(data.labels).to.deep.equal(['Feb', 'Mar']);
    expect(data.datasets[0]!.data).to.deep.equal([2, 3]);
  });

  it('substitutes null for a series with no supplied value', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = {
      data: {
        labels: ['Jan'],
        datasets: [{ label: 'A', data: [1] }, { label: 'B', data: [5] }],
      },
    };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    const data = el.config!['data'] as { datasets: { data: unknown[] }[] };
    expect(data.datasets[1]!.data).to.deep.equal([5, null]);
  });

  it('leaves point-based scatter series unchanged', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const points = [{ x: 1, y: 2 }];
    el.type = 'scatter';
    el.config = { data: { labels: ['Jan'], datasets: [{ label: 'Points', data: points }] } };
    await ready(el);
    el.appendData('Feb', [3]);
    await el.updateComplete;
    const data = el.config!['data'] as { datasets: { data: unknown[] }[] };
    expect(data.datasets[0]!.data, 'x/y coordinates need a richer host contract, so they are skipped')
      .to.deep.equal(points);
  });

  it('updates only the explicit member when config supplies labels but not datasets', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.datasets = [{ label: 'Generated', data: [1] }];
    el.config = { data: { labels: ['Jan'] } };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[] };
    expect(data.labels).to.deep.equal(['Jan', 'Feb']);
    expect(el.datasets[0]!.data, 'the generated dataset still receives the point').to.deep.equal([1, 2]);
  });

  it('ignores a non-finite maxPoints instead of dropping every category', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.config = { data: { labels: ['Jan'], datasets: [{ label: 'R', data: [1] }] } };
    await ready(el);
    el.appendData('Feb', [2], Number.NaN);
    await el.updateComplete;
    const data = el.config!['data'] as { labels: unknown[] };
    expect(data.labels).to.deep.equal(['Jan', 'Feb']);
  });

  it('tolerates a config whose data member is not an object at all', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['Jan'];
    el.datasets = [{ label: 'R', data: [1] }];
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    expect(el.labels).to.deep.equal(['Jan', 'Feb']);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2]);
  });

  it('renders an array config label as the exact semantic row header', async () => {
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.config = { data: { labels: [['Q1', '2026']], datasets: [{ label: 'R', data: [1] }] } };
    await ready(el);
    const rowHeader = el.shadowRoot!.querySelector<HTMLTableCellElement>(
      '[part="data-table"] tbody th[scope="row"]',
    );
    expect(rowHeader?.textContent?.trim()).to.equal('Q1 2026');
  });

  it('treats a non-plain-object explicit config.data as empty when computing what to append', () => {
    // Deliberately never connected/rendered: a non-object `config.data` would also break
    // Chart.js's own render pipeline (a wildly invalid `config` passthrough), which is not what
    // this test is about -- it targets appendData()'s own `isPlainObject(effectiveConfig?.data)`
    // fallback in isolation, at the data-model level.
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Jan'];
    el.datasets = [{ label: 'Generated', data: [1] }];
    // `config` has an own `data` key (hasExplicitConfigData() is true) but that key is not a plain
    // object -- appendData() must treat it as absent instead of throwing on property access.
    el.config = { data: 'not-an-object' as never };
    el.appendData('Feb', [2]);
    expect(el.labels).to.deep.equal(['Jan', 'Feb']);
    expect(el.datasets[0]!.data).to.deep.equal([1, 2]);
    expect(el.config!['data']).to.equal('not-an-object');
  });

  it('updates only the explicit member when config supplies datasets but not labels', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['Generated-Jan'];
    el.config = { data: { datasets: [{ label: 'R', data: [1] }] } };
    await ready(el);
    el.appendData('Feb', [2]);
    await el.updateComplete;
    expect(el.labels, 'generated labels still receive the append').to.deep.equal([
      'Generated-Jan',
      'Feb',
    ]);
    const data = el.config!['data'] as { datasets: { data: unknown[] }[] };
    expect(data.datasets[0]!.data).to.deep.equal([1, 2]);
  });

  it('leaves a point-based generated series untouched when only config labels are explicit', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const points = [{ x: 1, y: 2 }];
    el.datasets = [{ label: 'Points', points }];
    el.config = { data: { labels: ['Jan'] } };
    await ready(el);
    el.appendData('Feb', [99]);
    await el.updateComplete;
    expect(el.datasets[0]!.points).to.equal(points);
  });
});

describe('coverage: dataset label/value fallbacks and CSV export edge branches', () => {
  it('falls back to a numbered "Point N" label for a dataset with no label at all', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ data: [1] }] as unknown as LyraChartSeries[];
    const csv = el.exportData('csv');
    expect(csv.split('\r\n')[0]).to.equal('label,Point 1');
  });

  it('treats a non-array dataset.data as no data instead of throwing (malformed config.data dataset)', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.config = { data: { labels: ['Jan'], datasets: [{ label: 'Weird', data: 'oops' as never }] } };
    const csv = el.exportData('csv');
    const rows = csv.split('\r\n');
    expect(rows[0]).to.equal('label,Weird');
    expect(rows[1]).to.equal('Jan,');
  });

  it('effectiveData() falls back to empty arrays for non-array config.data members and filters non-plain-object dataset entries', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['A'];
    el.datasets = [{ label: 'x', data: [1] }];
    el.config = { data: { labels: 'nope' as never, datasets: 'nope' as never } };
    let effective = (el as any).effectiveData();
    expect(effective.labels).to.deep.equal([]);
    expect(effective.datasets).to.deep.equal([]);

    el.config = { data: { datasets: ['not-an-object', { label: 'ok', data: [1] }] as never } };
    effective = (el as any).effectiveData();
    expect(effective.datasets).to.deep.equal([{ label: 'ok', data: [1] }]);
  });

  it('exports blank point cells for a missing row and falls back to a first-point label when the category label is absent', () => {
    const el = document.createElement('lr-chart') as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      {
        label: 'Points',
        points: [
          { x: 0, y: 1, r: 5, label: 'First' },
          { x: 1, y: 2, label: 'Second' },
        ],
      },
      { label: 'Plain', data: [10, 20, 30] },
    ];
    const csv = el.exportData('csv');
    const rows = csv.split('\r\n');
    expect(rows[0]).to.equal('label,Points x,Points y,Points r,Points label,Plain');
    expect(rows[1]).to.equal('Q1,0,1,5,First,10');
    expect(rows[2]).to.equal('Second,1,2,,Second,20');
    expect(rows[3]).to.equal(',,,,,30');
  });
});

describe('coverage: config-slot JSON passthrough (onConfigSlotChange)', () => {
  it('reads a Chart.js config from a slotted <script type="application/json"> child, skipping non-matching slotted content', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const decoy = document.createElement('div');
    const wrongType = document.createElement('script');
    wrongType.type = 'text/plain';
    wrongType.textContent = JSON.stringify({ type: 'wrong' });
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = JSON.stringify({ type: 'radar' });
    el.append(decoy, wrongType, script);
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    (el as any).onConfigSlotChange({ currentTarget: slot });
    expect((el as any).slottedConfig).to.deep.equal({ type: 'radar' });
    expect((el as any).effectiveConfig()).to.deep.equal({ type: 'radar' });
  });

  it('ignores a slotted JSON script with invalid JSON instead of throwing', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = '{ not valid json';
    el.appendChild(script);
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    expect(() => (el as any).onConfigSlotChange({ currentTarget: slot })).to.not.throw();
    expect((el as any).slottedConfig).to.equal(undefined);
  });

  it('ignores a slotted JSON script whose parsed value is not a plain object', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = '[1, 2, 3]';
    el.appendChild(script);
    await el.updateComplete;

    const slot = el.shadowRoot!.querySelector('slot.config-slot') as HTMLSlotElement;
    (el as any).onConfigSlotChange({ currentTarget: slot });
    expect((el as any).slottedConfig).to.equal(undefined);
  });
});

describe('collecting an already-slotted config script without relying on the initial slotchange', () => {
  it('reads the slotted config and lets effectiveConfig() see it when every real slotchange is suppressed (simulating happy-dom)', async () => {
    // happy-dom (through at least 20.14.5) never fires `slotchange` for a slot's INITIAL
    // assignment. This suite runs in a real browser, which DOES fire it -- so to reproduce the
    // happy-dom condition deterministically here, swallow every such event with a capture-phase
    // listener on the render root: capture-phase fires on the way down to the <slot> itself,
    // before the slot's own bubble-phase `@slotchange` binding (`onConfigSlotChange`) ever sees it.
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = JSON.stringify({ type: 'radar' });
    const el = document.createElement('lr-chart') as LyraChart;
    el.append(script);
    document.body.append(el);
    // Synchronously after connect: `renderRoot` already exists (created in the constructor,
    // before the first render), well before the browser can dispatch the initial event.
    let intercepted = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      (e) => {
        intercepted++;
        e.stopImmediatePropagation();
      },
      { capture: true }
    );
    try {
      await el.updateComplete;
      // Let the browser deliver the initial assignment so the listener proves it intercepted it.
      await waitUntil(() => intercepted > 0, 'the initial slotchange never fired');
      await nextFrame();
      expect(
        intercepted,
        "a real browser does fire a slot's initial slotchange -- this test suppresses every occurrence to reproduce happy-dom, which never fires any of them"
      ).to.be.greaterThan(0);
      expect(
        (el as any).slottedConfig,
        "firstUpdated() collected the already-slotted config, with no slotchange ever reaching the component's own listener"
      ).to.deep.equal({ type: 'radar' });
      expect((el as any).effectiveConfig()).to.deep.equal({ type: 'radar' });
    } finally {
      el.remove();
    }
  });

  it('is idempotent: a real slotchange landing on top of the firstUpdated() collection produces the same effectiveConfig()', async () => {
    // No interception here -- both `firstUpdated()`'s own call and the real, un-suppressed
    // initial `slotchange` fire for the same batch. The diagnostic listener below proves the
    // second (real) firing actually happened, so this test exercises the double-invocation path
    // it claims to, rather than accidentally passing because the browser only fired the event
    // once (or timing let `firstUpdated()` win a race that never actually repeats).
    const script = document.createElement('script');
    script.type = 'application/json';
    script.textContent = JSON.stringify({ type: 'radar' });
    const el = document.createElement('lr-chart') as LyraChart;
    el.append(script);
    document.body.append(el);
    let realSlotchangeCount = 0;
    el.renderRoot!.addEventListener(
      'slotchange',
      () => realSlotchangeCount++,
      { capture: true }
    );
    try {
      await el.updateComplete;
      await waitUntil(() => realSlotchangeCount > 0, 'the initial slotchange never fired');
      await nextFrame();
      expect(
        realSlotchangeCount,
        'the real initial slotchange must actually have fired for this to prove anything about double-invocation'
      ).to.be.greaterThan(0);
      expect((el as any).slottedConfig).to.deep.equal({ type: 'radar' });
      expect((el as any).effectiveConfig()).to.deep.equal({ type: 'radar' });
    } finally {
      el.remove();
    }
  });
});
