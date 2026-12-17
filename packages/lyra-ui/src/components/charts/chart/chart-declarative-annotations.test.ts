import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { testLegendVisibilityEvents } from '../../../../test/chart-legend-visibility.js';
import { fixture, expect, html, waitUntil, aTimeout } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import '../../lr-chart.js';
import '../../lr-doughnut-chart.js';
import { LyraChart, type LyraChartAnnotation } from '../../lr-chart.js';
import { expectStaleAttribute } from '../../../../test/expected-stale-attributes.js';
import { resolveLyraLocale } from '../../../localization.js';
import { expectLocaleFallback } from '../../../../test/expected-locale-fallbacks.js';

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

describe("scaleType: logarithmic value axis", () => {
  const scalesOf = (el: LyraChart) =>
    (el as unknown as {
      buildScales: (
        type: string,
        theme: unknown,
        style: unknown
      ) => Record<string, { type?: string; beginAtZero?: boolean }>;
    }).buildScales(
      "line",
      { tick: "#000", grid: "#eee" },
      { gridBorderWidth: 1 }
    );

  it("defaults the value axis to linear, leaving the categorical axis alone", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    const scales = scalesOf(el);
    expect(el.scaleType, "unset default").to.equal("linear");
    expect(scales["y"]?.type, "value axis").to.equal("linear");
    expect(scales["x"]?.type, "categorical axis is untouched").to.equal("category");
  });

  it("switches the value axis to a logarithmic scale", async () => {
    // Without LogarithmicScale registered, Chart.js rejects the type at construction, so this was
    // unreachable even through the raw `config` passthrough.
    const el = (await fixture(
      html`<lr-chart scale-type="logarithmic"></lr-chart>`
    )) as LyraChart;
    await el.updateComplete;
    const scales = scalesOf(el);
    expect(el.scaleType).to.equal("logarithmic");
    expect(scales["y"]?.type, "value axis goes log").to.equal("logarithmic");
    expect(scales["x"]?.type, "the categorical axis stays categorical").to.equal("category");
  });

  it('updates an already-mounted value axis when only scaleType changes', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 'values', data: [1, 100] }];
    await el.updateComplete;
    await waitUntil(() => (el as any).chart?.scales?.y != null);
    const chart = (el as any).chart;
    expect(chart.scales.y.type).to.equal('linear');
    const originalUpdate = chart.update.bind(chart);
    let updateCalls = 0;
    chart.update = (...args: unknown[]) => {
      updateCalls += 1;
      return originalUpdate(...args);
    };

    try {
      el.scaleType = 'logarithmic';
      await el.updateComplete;
      expect(updateCalls).to.be.greaterThan(0);
      expect(chart.scales.y.type).to.equal('logarithmic');
    } finally {
      chart.update = originalUpdate;
    }
  });

  it("suppresses beginAtZero on a logarithmic axis, which cannot place zero", async () => {
    const linear = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await linear.updateComplete;
    expect(scalesOf(linear)["y"]?.beginAtZero, "linear forwards it").to.equal(true);

    const log = (await fixture(
      html`<lr-chart scale-type="logarithmic"></lr-chart>`
    )) as LyraChart;
    await log.updateComplete;
    expect(
      scalesOf(log)["y"]?.beginAtZero,
      "log(0) is -Infinity, so the bound is not forwarded"
    ).to.equal(undefined);
  });

  it("renders a dataset spanning several orders of magnitude on a log axis", async () => {
    const el = (await fixture(
      html`<lr-chart scale-type="logarithmic"></lr-chart>`
    )) as LyraChart;
    el.labels = ["a", "b", "c", "d"];
    el.datasets = [{ label: "latency", data: [1, 100, 10_000, 1_000_000] }];
    await el.updateComplete;
    await aTimeout(0);
    expect(
      el.shadowRoot!.querySelector("canvas"),
      "the chart constructs rather than throwing on an unregistered scale type"
    ).to.exist;
  });
});

describe("declarative annotations", () => {
  const configOf = (el: LyraChart) =>
    (el as unknown as { buildConfig: () => Record<string, unknown> }).buildConfig();

  const annotationsOf = (el: LyraChart) => {
    const options = configOf(el)["options"] as
      | { plugins?: { annotation?: { annotations?: Record<string, Record<string, unknown>> } } }
      | undefined;
    return options?.plugins?.annotation?.annotations;
  };

  it("emits no annotation options at all when none are set", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    await el.updateComplete;
    expect(el.annotations, "unset default").to.deep.equal([]);
    expect(annotationsOf(el), "a chart without annotations carries no annotation config").to.equal(
      undefined
    );
  });

  it("maps a single value to a reference line on its axis", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [{ axis: "y", value: 80, label: "SLO", tone: "warning" }];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    const entries = Object.values(annotationsOf(el)!);
    expect(entries).to.have.length(1);
    expect(entries[0]!["type"]).to.equal("line");
    expect(entries[0]!["scaleID"]).to.equal("y");
    expect(entries[0]!["value"]).to.equal(80);
    expect(entries[0]!["borderColor"], "tone resolves to a canvas-ready colour").to.be.a("string");
  });

  it("maps a from/to pair to a shaded band bounded on its own axis only", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [{ axis: "x", from: 2, to: 5, label: "Recession" }];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    const entry = Object.values(annotationsOf(el)!)[0]!;
    expect(entry["type"]).to.equal("box");
    expect(entry["xMin"]).to.equal(2);
    expect(entry["xMax"]).to.equal(5);
    expect(entry["yMin"], "unbounded on the other axis, so it spans the plot").to.equal(undefined);
  });

  it("normalizes a reversed range instead of dropping it", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [{ axis: "y", from: 9, to: 3 }];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    const entry = Object.values(annotationsOf(el)!)[0]!;
    expect(entry["yMin"]).to.equal(3);
    expect(entry["yMax"]).to.equal(9);
  });

  it("drops entries that specify neither a finite value nor a finite range", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.annotations = [
      { axis: "y", label: "no coordinates" },
      { axis: "y", value: Number.NaN },
      { axis: "y", from: 1 },
      { axis: "y", value: 5 },
    ] as unknown as readonly LyraChartAnnotation[];
    await el.updateComplete;
    await waitUntil(() => annotationsOf(el) !== undefined, "annotation peer loads", {
      timeout: 4000,
    });
    expect(
      Object.values(annotationsOf(el)!),
      "only the one usable entry survives"
    ).to.have.length(1);
  });

  it("includes labelled annotations in the accessible description", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a", "b"];
    el.datasets = [{ label: "s", data: [1, 2] }];
    el.annotations = [{ axis: "y", value: 80, label: "SLO threshold" }];
    await el.updateComplete;
    await aTimeout(0);
    const description = el.shadowRoot!.querySelector('[part="description"]')!.textContent ?? "";
    expect(
      description,
      "the annotation's meaning reaches assistive tech, not just the canvas"
    ).to.contain("SLO threshold");
  });

  it("leaves a chart that sets no annotations completely unaffected", async () => {
    // The reported concern was Chart.js's page-wide singleton registry. This plugin is registered
    // globally (it has to be -- registration installs its element defaults), but unlike
    // chartjs-plugin-datalabels it draws nothing without annotation options, so a neighbouring
    // chart must be observably untouched.
    const annotated = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    annotated.annotations = [{ axis: "y", value: 10 }];
    await annotated.updateComplete;
    await waitUntil(() => annotationsOf(annotated) !== undefined, "peer loads", { timeout: 4000 });

    const plain = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    plain.labels = ["a", "b"];
    plain.datasets = [{ label: "s", data: [1, 2] }];
    await plain.updateComplete;
    await aTimeout(0);
    expect(
      annotationsOf(plain),
      "a chart setting no annotations carries no annotation options"
    ).to.equal(undefined);
    const plainPlugins = configOf(plain)["plugins"] as unknown[] | undefined;
    expect(plainPlugins ?? [], "and gains no inline plugin entry").to.have.length(0);
    expect(
      plain.shadowRoot!.querySelector("canvas"),
      "and still renders normally"
    ).to.exist;
  });

  it('removes live annotation paint when only annotations is cleared', async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ['a', 'b'];
    el.datasets = [{ label: 'values', data: [1, 2] }];
    el.annotations = [{ axis: 'y', value: 1, label: 'threshold' }];
    await el.updateComplete;
    const liveAnnotationCount = (): number =>
      Object.keys((el as any).chart?.options?.plugins?.annotation?.annotations ?? {}).length;
    await waitUntil(() => liveAnnotationCount() === 1, 'live annotation paint loads', {
      timeout: 4000,
    });
    const chart = (el as any).chart;
    const originalUpdate = chart.update.bind(chart);
    let updateCalls = 0;
    chart.update = (...args: unknown[]) => {
      updateCalls += 1;
      return originalUpdate(...args);
    };

    try {
      el.annotations = [];
      await el.updateComplete;
      expect(updateCalls).to.be.greaterThan(0);
      expect(liveAnnotationCount()).to.equal(0);
    } finally {
      chart.update = originalUpdate;
    }
  });
});

describe("formatter surfaces: export and spoken", () => {
  it("routes CSV cells through the 'export' surface, as lr-lite-chart already did", async () => {
    const seen: string[] = [];
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a", "b"];
    el.datasets = [{ label: "s", data: [1000, 2000] }];
    el.formatter = ({ value, surface }) => {
      seen.push(surface as string);
      return surface === "export" ? `${value} kg` : String(value);
    };
    await el.updateComplete;
    await aTimeout(0);

    const csv = el.exportData("csv");
    expect(seen, "the export surface actually reaches the formatter").to.include("export");
    expect(csv, "and its return value reaches the cell").to.contain("1000 kg");
  });

  it("leaves CSV cells as raw numbers when no formatter is installed", async () => {
    // A spreadsheet must still parse the default output, so the export surface must not introduce
    // locale grouping of its own.
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a"];
    el.datasets = [{ label: "s", data: [1000] }];
    await el.updateComplete;
    await aTimeout(0);
    expect(el.exportData("csv"), "unchanged default").to.contain("1000");
    expect(el.exportData("csv"), "no thousands separator introduced").to.not.contain("1,000");
  });

  it("routes the live announcement through the 'spoken' surface", async () => {
    const seen: string[] = [];
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a", "b"];
    el.datasets = [{ label: "s", data: [5, 6] }];
    el.formatter = ({ value, surface }) => {
      seen.push(surface as string);
      return surface === "spoken" ? `${value} degrees` : String(value);
    };
    await el.updateComplete;
    await aTimeout(0);

    const spoken = (
      el as unknown as { datumDisplayValue: (value: unknown) => string }
    ).datumDisplayValue(5);
    expect(seen, "the spoken surface actually reaches the formatter").to.include("spoken");
    expect(spoken, "and its return value is what gets announced").to.equal("5 degrees");
  });

  it("still announces the locale number format when no formatter is installed", async () => {
    const el = (await fixture(html`<lr-chart></lr-chart>`)) as LyraChart;
    el.labels = ["a"];
    el.datasets = [{ label: "s", data: [1234] }];
    await el.updateComplete;
    await aTimeout(0);
    const spoken = (
      el as unknown as { datumDisplayValue: (value: unknown) => string }
    ).datumDisplayValue(1234);
    expect(spoken, "unchanged default").to.equal(
      new Intl.NumberFormat(resolveLyraLocale(el)).format(1234)
    );
  });

  it('passes complete structured table and spoken metadata for scalar and bubble values', async () => {
    const contexts: Array<Record<string, unknown>> = [];
    const el = (await fixture(html`<lr-chart with-data-table></lr-chart>`)) as LyraChart;
    el.labels = ['Q1'];
    el.datasets = [
      { label: 'Revenue', data: [7, 9] },
      { label: 'Requests', points: [{ x: 1, y: 2, r: 3, label: 'Named request' }] },
    ];
    el.formatter = (context) => {
      contexts.push({ ...context });
      return `${context.surface}:${context.statistic ?? 'value'}:${context.value}`;
    };
    await el.updateComplete;
    await waitUntil(() => (el as any).chart != null, 'chart.js never initialized');

    const tableText = el.shadowRoot!.querySelector('[part="data-table"]')!.textContent ?? '';
    expect(tableText).to.contain('table:value:7');
    expect(tableText).to.contain('table:x:1');
    expect(tableText).to.contain('table:y:2');
    expect(tableText).to.contain('table:r:3');

    const point = { x: 1, y: 2, r: 3, label: 'Named request' };
    const announcement = (
      el as unknown as {
        datumAnnouncement: (datum: unknown, position: number, total: number) => string;
        chartDescription: () => string;
      }
    ).datumAnnouncement({ datasetIndex: 1, index: 0, label: 'Named request', value: point }, 0, 1);
    expect(announcement).to.contain('spoken:x:1');
    expect(announcement).to.contain('spoken:y:2');
    expect(announcement).to.contain('spoken:r:3');
    expect((el as unknown as { chartDescription: () => string }).chartDescription()).to.contain(
      'spoken:min:7',
    );
    expect((el as unknown as { chartDescription: () => string }).chartDescription()).to.contain(
      'spoken:max:9',
    );

    expect(contexts.some((context) =>
      context['surface'] === 'table' &&
      context['datasetIndex'] === 0 &&
      context['index'] === 0 &&
      context['label'] === 'Q1' &&
      context['seriesLabel'] === 'Revenue',
    )).to.be.true;
    expect(contexts.some((context) =>
      context['surface'] === 'spoken' &&
      context['datasetIndex'] === 1 &&
      context['index'] === 0 &&
      context['label'] === 'Named request' &&
      context['seriesLabel'] === 'Requests' &&
      context['statistic'] === 'r',
    )).to.be.true;
    expect(contexts.some((context) =>
      context['surface'] === 'spoken' &&
      context['datasetIndex'] === 0 &&
      context['seriesLabel'] === 'Revenue' &&
      context['statistic'] === 'min',
    )).to.be.true;
    expect(contexts.some((context) =>
      context['surface'] === 'spoken' &&
      context['datasetIndex'] === 0 &&
      context['seriesLabel'] === 'Revenue' &&
      context['statistic'] === 'max',
    )).to.be.true;
  });
});

describe('data-table disclosure', () => {
  async function chartWith(markup: unknown): Promise<LyraChart> {
    const el = (await fixture(markup as never)) as LyraChart;
    el.labels = ['Q1', 'Q2', 'Q3'];
    el.datasets = [{ label: 'Revenue', data: [1, 2, 3] }];
    await el.updateComplete;
    return el;
  }

  function toggleButton(el: LyraChart): HTMLButtonElement | null {
    return el.shadowRoot!.querySelector<HTMLButtonElement>('[part~="data-table-toggle"]');
  }

  function tableWrapper(el: LyraChart): HTMLElement {
    return el.shadowRoot!.querySelector<HTMLElement>('[part~="data-table"]')!;
  }

  it('renders no toggle at all while the property is unset', async () => {
    const collapsed = await chartWith(html`<lr-chart></lr-chart>`);
    expect(toggleButton(collapsed) === null, 'opt-in only').to.be.true;
    expect(tableWrapper(collapsed).hasAttribute('data-visually-hidden')).to.be.true;

    const shown = await chartWith(html`<lr-chart with-data-table></lr-chart>`);
    expect(
      toggleButton(shown) === null,
      'still opt-in when the table is already visible',
    ).to.be.true;
    expect(tableWrapper(shown).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('renders a labelled, wired disclosure button when opted in', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    const button = toggleButton(el)!;

    expect(button, 'the disclosure renders').to.exist;
    expect(button.textContent?.trim(), 'localized, not hard-coded').to.not.equal('');
    expect(button.getAttribute('aria-expanded')).to.equal('false');
    expect(button.getAttribute('aria-controls')).to.equal(tableWrapper(el).id);
    expect(tableWrapper(el).id, 'the wrapper carries a real id').to.not.equal('');
  });

  it('keeps a short localized disclosure label at the token hit-area width', async () => {
    const el = await chartWith(html`<lr-chart
      data-table-toggle
      style="--lr-icon-button-size: 64px"
      .strings=${{ chartData: 'i' }}
    ></lr-chart>`);
    const button = toggleButton(el);

    expect(button !== null, 'the disclosure renders').to.equal(true);
    if (!button) throw new Error('Expected a data-table disclosure button');
    expect(button.textContent?.trim()).to.equal('i');
    button.style.justifySelf = 'start';
    expect(button.getBoundingClientRect().width).to.be.at.least(64);
  });

  it('reveals the table on activation and keeps it in the DOM throughout', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    const button = toggleButton(el)!;
    expect(el.shadowRoot!.querySelector('table'), 'present while collapsed').to.exist;
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.true;

    button.click();
    await el.updateComplete;

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
    expect(el.shadowRoot!.querySelector('table'), 'never left the DOM').to.exist;

    toggleButton(el)!.click();
    await el.updateComplete;
    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('false');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.true;
  });

  it('synchronizes a slotted data alternative with the disclosure, including native keyboard activation', async () => {
    const el = await chartWith(html`
      <lr-chart data-table-toggle>
        <table slot="data-table">
          <caption>Custom chart data</caption>
          <thead><tr><th scope="col">Metric</th></tr></thead>
          <tbody><tr><td>Revenue</td></tr></tbody>
        </table>
      </lr-chart>
    `);
    const button = toggleButton(el)!;
    const wrapper = tableWrapper(el);
    const customTable = el.querySelector('table')!;

    expect(wrapper.hasAttribute('data-visually-hidden')).to.be.true;
    expect(customTable.getAttribute('slot')).to.equal('data-table');
    expect(wrapper.getBoundingClientRect().height).to.equal(1);

    await focusByKeyboard(button);
    await sendKeys({ press: 'Enter' });
    await el.updateComplete;

    expect(button.getAttribute('aria-expanded')).to.equal('true');
    expect(wrapper.hasAttribute('data-visually-hidden')).to.be.false;
    expect(wrapper.getBoundingClientRect().height).to.be.greaterThan(1);
  });

  it('starts expanded when with-data-table is set alongside the toggle', async () => {
    const el = await chartWith(html`<lr-chart with-data-table data-table-toggle></lr-chart>`);

    expect(toggleButton(el)!.getAttribute('aria-expanded')).to.equal('true');
    expect(tableWrapper(el).hasAttribute('data-visually-hidden')).to.be.false;
  });

  it('keeps the disclosure immediately above the table when expansion makes the table visible', async () => {
    const el = await chartWith(html`<lr-chart with-data-table data-table-toggle></lr-chart>`);
    const buttonRect = toggleButton(el)!.getBoundingClientRect();
    const tableRect = tableWrapper(el).getBoundingClientRect();

    expect(
      buttonRect.bottom,
      'the auto-placed toggle must not move below its explicitly placed table'
    ).to.be.at.most(tableRect.top + 1);
  });

  it('gives the generated cell buttons a tab stop only while the table is visible', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    const cellButton = (): HTMLButtonElement =>
      el.shadowRoot!.querySelector<HTMLButtonElement>('table td button')!;
    expect(cellButton().getAttribute('tabindex')).to.equal('-1');

    toggleButton(el)!.click();
    await el.updateComplete;
    expect(cellButton().getAttribute('tabindex')).to.equal('0');
  });

  it('is accessible collapsed and expanded', async () => {
    const el = await chartWith(html`<lr-chart data-table-toggle></lr-chart>`);
    await expect(el).to.be.accessible();

    toggleButton(el)!.click();
    await el.updateComplete;
    await expect(el).to.be.accessible();
  });
});
