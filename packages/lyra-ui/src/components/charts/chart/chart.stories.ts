import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import { tag } from '../../../internal/prefix.js';
import { createSeriesColorScale, seriesPalette, type LyraChart, type LyraChartAnnotation, type LyraChartSeries } from '../../lr-chart.js';

const meta: Meta = {
  title: 'Charts/Chart',
  component: 'lr-chart',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const RankedSeriesColors: Story = {
  render: () => {
    const scale = createSeriesColorScale(['Search', 'Referral', 'Direct', 'Email'], { maxNamed: 2 });
    const filtered = ['Referral', 'Email', 'Direct'];
    const totals = new Map<string, number>();
    for (const key of filtered) {
      const group = scale.fold(key);
      totals.set(group, (totals.get(group) ?? 0) + 1);
    }
    const keys = [...totals.keys()];
    return html`<lr-chart type="doughnut" label="Visits by source" legend-mode="datum"
      .labels=${keys.map(key => key === scale.otherKey ? 'Other' : key)}
      .datasets=${[{ label: 'Visits', data: [...totals.values()], color: keys.map(scale.colorOf) }]}></lr-chart>`;
  },
};

export const SliceFormatterShares: Story = {
  render: () => {
    const percent = new Intl.NumberFormat('en', { style: 'percent' });
    const formatter: NonNullable<LyraChart['formatter']> = ({ surface, value, percentage }) =>
      (surface === 'tooltip' || surface === 'table') && percentage !== undefined
        ? `${value} (${percent.format(percentage)})` : String(value);
    return html`<lr-chart type="doughnut" locale="en" label="Visits by source" with-data-table
      .labels=${['Search', 'Referral']} .datasets=${[{ label: 'Visits', data: [60, 40] }]}
      .formatter=${formatter}></lr-chart>`;
  },
};

export const CategoryLegends: Story = {
  parameters: {
    docs: { description: { story: 'Radial category legends show one toggle per slice label. This example keeps labels compact while tooltips retain currency formatting. Each category toggle affects the matching slice in both rings; hiddenDatums can be persisted by the application.' } },
  },
  render: () => html`
    <lr-chart type="doughnut" legend-mode="datum" legend-display="label" legend-position="bottom"
      height="18rem" style="inline-size:24rem;max-inline-size:100%"
      .labels=${['Subscriptions', 'Services', 'Other revenue']}
      .datasets=${[
        { label: 'Current', data: [50, 30, 20] },
        { label: 'Previous', data: [40, 35, 25] },
      ]}
      .valueFormatter=${(value: number) => `$${value}`}
    ></lr-chart>
  `,
};

export const CombinedValueAndShareLegend: Story = {
  parameters: {
    docs: { description: { story: '`legend-display="value-percentage"` appends both a formatted value and its share of the represented total to each legend entry, as `label: value (percentage)`. The `valueFormatter` here only formats the value half; the percentage is always a locale percentage of the absolute represented legend total.' } },
  },
  render: () => html`
    <lr-chart type="doughnut" legend-mode="datum" legend-display="value-percentage" legend-position="bottom"
      height="18rem" style="inline-size:24rem;max-inline-size:100%"
      .labels=${['Subscriptions', 'Services', 'Other revenue']}
      .datasets=${[{ label: 'Current', data: [50, 30, 20] }]}
      .valueFormatter=${(value: number) => `$${value}`}
    ></lr-chart>
  `,
};

/** Click a legend item to hide its dataset; hidden items retain a line-through state and part hook. */
export const Default: Story = {
  render: () => {
    const series: LyraChartSeries[] = [{ label: 'Revenue', data: [12, 19, 14, 22] }];
    return html`
      <lr-chart
        type="bar"
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
      ></lr-chart>
    `;
  },
};

/**
 * `hiddenDatasets` is the complete controlled legend snapshot. The first series' proposal is
 * vetoed below; toggling the second series emits the accepted commit with its next canonical
 * snapshot, which a production host can persist and assign on a later render.
 */
export const ControlledLegendVisibility: Story = {
  render: () => {
    const series: LyraChartSeries[] = [
      { label: 'Revenue (vetoed)', data: [12, 19, 14, 22] },
      { label: 'Costs (initially hidden)', data: [7, 11, 9, 13] },
    ];
    return html`
      <lr-chart
        type="bar"
        height="16rem"
        style="inline-size: 26rem; max-inline-size: 100%;"
        .hiddenDatasets=${[1]}
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        @lr-legend-visibility-change-request=${(
          event: CustomEvent<{ datasetIndex: number }>,
        ) => {
          if (event.detail.datasetIndex === 0) event.preventDefault();
        }}
        @lr-legend-visibility-change=${(event: CustomEvent) =>
          console.info('Committed legend visibility', event.detail)}
      ></lr-chart>
    `;
  },
};

export const RankedCategoryVisibility: Story = {
  parameters: { docs: { description: { story:
    'Hide a category, then reverse the order. The hidden slice follows its stable key across both rings.' } } },
  render: () => {
    const rows = [
      { key: 'a', label: 'Hardware', current: 8, previous: 5 },
      { key: 'b', label: 'Services', current: 6, previous: 7 },
      { key: 'c', label: 'Licenses', current: 4, previous: 3 },
    ];
    const datasets = () => [
      { label: 'Current', data: rows.map(row => row.current) },
      { label: 'Previous', data: rows.map(row => row.previous) },
    ];
    return html`<div>
      <button type="button" @click=${(event: Event) => {
        const chart = (event.currentTarget as HTMLButtonElement).parentElement!.querySelector<LyraChart>(tag('chart'))!;
        rows.reverse();
        chart.datumKeys = rows.map(row => row.key);
        chart.labels = rows.map(row => row.label);
        chart.datasets = datasets();
      }}>Reverse order</button>
      <lr-chart type="doughnut" height="18rem" .datumKeys=${rows.map(row => row.key)}
        .hiddenDatumKeys=${['c']} .labels=${rows.map(row => row.label)} .datasets=${datasets()}></lr-chart>
    </div>`;
  },
};

/** Capture a lazy chart from a control above the scroll viewport. */
export const ExportBeforeScrolling: Story = {
  render: () => html`<section>
    <button type="button" @click=${async (event: Event) => {
      const section = (event.currentTarget as HTMLButtonElement).closest('section')!;
      const chart = section.querySelector<LyraChart>(tag('chart'))!;
      const preview = section.querySelector('img')!;
      preview.src = await chart.snapshotPng({ width: 480, height: 180 });
      preview.hidden = false;
    }}>Preview PNG</button>
    <img hidden width="480" height="180" alt="Exported quarterly orders chart">
    <div style="max-block-size:12rem;overflow:auto">
      <div style="block-size:16rem">Scroll to view the chart.</div>
      <lr-chart without-legend .labels=${['Q1', 'Q2', 'Q3']}
        .datasets=${[{ label: 'Orders', data: [25, 50, 35] }]}></lr-chart>
    </div>
  </section>`,
};

export const PreMountSeriesPalette: Story = {
  name: 'Pre-mount series palette',
  parameters: {
    docs: {
      description: {
        story:
          '`seriesPalette(scope?)` resolves the theme ramp before a chart element exists, so application code can build its LyraChartSeries array and chart-adjacent UI from the same colors.',
      },
    },
  },
  render: () => {
    const palette = seriesPalette(document.documentElement);
    const series: LyraChartSeries[] = [
      { label: 'Revenue', data: [12, 19, 14, 22], color: palette[0] },
      { label: 'Costs', data: [7, 11, 9, 13], color: palette[1] },
    ];
    return html`
      <lr-chart
        type="line"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
      ></lr-chart>
    `;
  },
};

export const DoughnutCenterAndAutoLegend: Story = {
  name: 'Doughnut center overlay with auto legend',
  render: () => html`
    <lr-doughnut-chart
      type="doughnut"
      height="18rem"
      style="inline-size: 24rem; max-inline-size: 100%;"
      legend-position="auto"
      .labels=${['Completed', 'Remaining']}
      .datasets=${[{ label: 'Work', data: [72, 28], color: ['var(--lr-color-success)', 'var(--lr-color-border)'] }]}
    >
      <strong slot="center">72%</strong>
    </lr-doughnut-chart>
  `,
};

export const FormattedValues: Story = {
  render: () => html`
    <lr-chart
      type="bar"
      with-data-table
      .formatter=${({ value, surface }: { value: number; surface: string }) =>
        surface === 'legend' ? `$${value.toFixed(0)} total` : `$${value.toFixed(2)}`}
      .labels=${['Q1', 'Q2', 'Q3']}
      .datasets=${[{ label: 'Revenue', data: [1200, 1900, 1400] }]}
    ></lr-chart>
  `,
};

/** Narrow-allocation and long-content evidence for charts embedded in panels and dialogs. */
export const NarrowLongContent: Story = {
  name: 'Narrow RTL (320px) with long content',
  render: () => {
    const series: LyraChartSeries[] = [
      { label: 'Revenue from subscriptions and professional services', data: [12, 19, 14, 22] },
    ];
    return html`
      <div style="inline-size: 320px; max-inline-size: 100%;">
        <lr-chart
          dir="rtl"
          aria-label="Quarterly revenue from subscriptions and professional services"
          type="bar"
          height="16rem"
          legend-position="start"
          .labels=${['First quarter', 'Second quarter', 'Third quarter', 'Fourth quarter']}
          .datasets=${series}
        ></lr-chart>
      </div>
    `;
  },
};

/**
 * The `config` property is the raw Chart.js passthrough escape hatch — it is
 * deep-merged over the `LyraChartSeries`-generated config, so a nested key like
 * `options.plugins.title` can be set without discarding the rest of the
 * generated config the `type`/`labels`/`datasets` attributes produce.
 */
export const ConfigPassthrough: Story = {
  render: () => {
    const series: LyraChartSeries[] = [{ label: 'Revenue', data: [12, 19, 14, 22] }];
    return html`
      <lr-chart
        type="bar"
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        .config=${{
          options: { plugins: { title: { display: true, text: 'Quarterly revenue' } } },
        }}
      ></lr-chart>
    `;
  },
};

/** The unnamed slot accepts the documented JSON-only Chart.js configuration script. */
export const JsonConfigSlot: Story = {
  name: 'Default JSON config slot',
  render: () => html`
    <lr-chart
      label="Quarterly revenue"
      description="Revenue for the last four quarters"
      without-animation
      style="inline-size: 22rem; max-inline-size: 100%;"
    >
      <script type="application/json">
        {"type":"bar","data":{"labels":["Q1","Q2","Q3","Q4"],"datasets":[{"label":"Revenue","data":[12,19,14,22]}]}}
      </script>
    </lr-chart>
  `,
};

/** The public simplified controls compose without replacing the raw `config` escape hatch. */
export const PublicControls: Story = {
  render: () => html`
    <lr-chart
      label="Revenue by quarter"
      description="Horizontal bars from zero to twenty-five"
      type="bar"
      grid="x"
      index-axis="y"
      legend-position="end"
      min="0"
      max="25"
      stacked
      without-animation
      without-tooltip
      style="inline-size: 22rem; max-inline-size: 100%;"
      .plugins=${[{ id: 'story-plugin' }]}
      .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
      .datasets=${[
        { label: 'Subscriptions', data: [8, 12, 10, 15] },
        { label: 'Services', data: [4, 7, 4, 7] },
      ]}
    ></lr-chart>
  `,
};

/**
 * An explicit `config.data` array is the effective model for every surface: canvas, wrapping
 * legend, generated table, accessible summary, `appendData()`, and CSV export all stay aligned.
 */
export const ConfigDataAsEffectiveModel: Story = {
  render: () => html`
    <lr-chart
      type="bar"
      with-data-table
      height="16rem"
      style="inline-size: 22rem; max-inline-size: 100%;"
      .labels=${['Ignored simplified label']}
      .datasets=${[{ label: 'Ignored simplified series', data: [0] }]}
      .config=${{
        data: {
          labels: ['Q1', 'Q2', 'Q3'],
          datasets: [{ label: 'Configured revenue', data: [12, 19, 14] }],
        },
      }}
    ></lr-chart>
  `,
};

/** `index-axis="y"` is Chart.js's own `indexAxis: 'y'`, flipping bars onto a horizontal axis. */
export const Horizontal: Story = {
  render: () => {
    const series: LyraChartSeries[] = [{ label: 'Revenue', data: [12, 19, 14, 22] }];
    return html`
      <lr-chart
        type="bar"
        index-axis="y"
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        .valueFormatter=${(value: number) => `$${value}`}
      ></lr-chart>
    `;
  },
};

/** `stacked` stacks every dataset sharing an axis on top of each other instead of side by side. */
export const Stacked: Story = {
  render: () => {
    const series: LyraChartSeries[] = [
      { label: 'Product A', data: [12, 19, 14, 22] },
      { label: 'Product B', data: [8, 11, 9, 15] },
    ];
    return html`
      <lr-chart
        type="bar"
        stacked
        stack-totals
        with-data-table
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
      ></lr-chart>
    `;
  },
};

/**
 * The `--lr-chart-grid-color`/`-tick-color`/`-tick-font-size`/`-tooltip-bg`/`-tooltip-color`
 * custom properties retheme Chart.js's canvas-drawn chrome. Chart.js can't
 * consume `var()` directly, so those values are resolved via
 * `getComputedStyle` once per draw. `--lr-chart-legend-color` styles the
 * wrapping DOM legend directly; its series swatches use the same computed
 * public series colors as the canvas.
 */
export const ThemedTokens: Story = {
  render: () => {
    const series: LyraChartSeries[] = [{ label: 'Revenue', data: [12, 19, 14, 22] }];
    return html`
      <lr-chart
        type="bar"
        height="16rem"
        style="
          width: 22rem;
          --lr-chart-grid-color: var(--lr-color-danger);
          --lr-chart-tick-color: var(--lr-color-danger);
          --lr-chart-tick-font-size: var(--lr-font-size-sm);
          --lr-chart-legend-color: var(--lr-color-danger);
          --lr-chart-tooltip-bg: var(--lr-color-surface);
          --lr-chart-tooltip-color: var(--lr-color-danger);
        "
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        .tooltipFooterFormatter=${() => 'Quarterly revenue'}
      ></lr-chart>
    `;
  },
};

/** The public height token remains authoritative; the `height` property only supplies a fallback. */
export const PublicHeightTokenPrecedence: Story = {
  render: () => html`
    <lr-chart
      type="bar"
      height="20rem"
      style="inline-size: 22rem; --lr-chart-height: 12rem;"
      .labels=${['Q1', 'Q2', 'Q3']}
      .datasets=${[{ label: 'Revenue', data: [12, 19, 14] }]}
    ></lr-chart>
  `,
};

/**
 * Hover and press the legend, generated-table values, and reset-zoom button after zooming. Each
 * surface has its own state hooks, so retheming one does not repaint the other two. If the optional
 * zoom peer is unavailable, this remains a usable chart and exposes the documented localized
 * nonfatal feature warning instead of failing the core canvas.
 */
export const IndependentControlStateHooks: Story = {
  render: () => html`
    <lr-chart
      type="bar"
      zoomable
      with-data-table
      height="16rem"
      style="
        inline-size: 22rem;
        --lr-chart-legend-item-hover-bg: var(--lr-color-success-quiet);
        --lr-chart-legend-item-active-bg: var(--lr-color-success);
        --lr-chart-data-table-button-hover-bg: var(--lr-color-warning-quiet);
        --lr-chart-data-table-button-active-bg: var(--lr-color-warning);
        --lr-chart-reset-zoom-button-hover-bg: var(--lr-color-danger-quiet);
        --lr-chart-reset-zoom-button-active-bg: var(--lr-color-danger);
      "
      .labels=${['Q1', 'Q2', 'Q3']}
      .datasets=${[{ label: 'Revenue', data: [12, 19, 14] }]}
    ></lr-chart>
  `,
};

/** Every mirrored geometry/color hook is scoped to one chart and backed by Lyra tokens. */
export const PublicCssHooks: Story = {
  render: () => html`
    <lr-chart
      type="line"
      area
      label="Themeable chart hooks"
      height="16rem"
      style="
        inline-size: 22rem;
        max-inline-size: 100%;
        --border-color-1: var(--lr-color-brand);
        --border-color-2: var(--lr-color-success);
        --border-color-3: var(--lr-color-warning);
        --border-color-4: var(--lr-color-danger);
        --border-color-5: var(--lr-color-text);
        --border-color-6: var(--lr-color-text-quiet);
        --fill-color-1: var(--lr-color-brand-quiet);
        --fill-color-2: var(--lr-color-success-quiet);
        --fill-color-3: var(--lr-color-warning-quiet);
        --fill-color-4: var(--lr-color-danger-quiet);
        --fill-color-5: var(--lr-color-surface-raised);
        --fill-color-6: var(--lr-color-surface);
        --border-radius: var(--lr-radius);
        --border-width: var(--lr-border-width-thin);
        --grid-border-width: var(--lr-border-width-medium);
        --grid-color: var(--lr-color-border);
        --line-border-width: var(--lr-border-width-thick);
        --point-radius: var(--lr-space-xs);
      "
      .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
      .datasets=${[
        { label: 'Revenue', data: [12, 19, 14, 22] },
        { label: 'Costs', data: [7, 11, 9, 13] },
      ]}
    ></lr-chart>
  `,
};

/**
 * `lr-point-activate` fires whenever a click lands on (or nearest,
 * intersect-only) a data point/segment. The focused canvas exposes the same
 * points through Arrow/Home/End navigation and Enter/Space activation.
 * `refreshTheme()` forces a redraw so an out-of-band theme change (e.g. a
 * host-level dark-mode toggle that doesn't touch any `lr-chart` property)
 * is picked up immediately, rather than waiting for the next reactive update.
 */
export const PointClickAndRefreshTheme: Story = {
  render: () => {
    const series: LyraChartSeries[] = [{ label: 'Revenue', data: [12, 19, 14, 22] }];
    return html`
      <lr-chart
        type="bar"
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        @lr-point-activate=${(e: CustomEvent) => console.log('lr-point-activate', e.detail)}
      ></lr-chart>
      <button
        type="button"
        @click=${(e: Event) => {
          const chart = (e.target as HTMLElement).previousElementSibling as HTMLElement & {
            refreshTheme(): void;
          };
          chart.refreshTheme();
        }}
      >
        refreshTheme()
      </button>
    `;
  },
};

/**
 * Supplying the accessibility-table slot replaces the generated table. It is the application escape
 * hatch for a complete, paginated, or virtualized alternative when the built-in 1,000-record sample
 * is insufficient.
 */
export const CustomDataTable: Story = {
  render: () => html`
    <lr-chart
      type="bar"
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Revenue', data: [12, 19] }]}
    >
      <table slot="data-table">
        <caption>Quarterly revenue</caption>
        <thead><tr><th>Quarter</th><th>Revenue</th></tr></thead>
        <tbody><tr><th>Q1</th><td>12</td></tr><tr><th>Q2</th><td>19</td></tr></tbody>
      </table>
    </lr-chart>
  `,
};

export const DataTableDisclosure: Story = {
  name: 'Data table disclosure',
  parameters: {
    docs: {
      description: {
        story:
          '`with-data-table` is all-or-nothing: the accessible table is either permanently screen-reader-only or permanently visible. `data-table-toggle` adds a disclosure button so a sighted reader can pull up the numbers behind the chart on demand. The table stays in the DOM either way, so assistive technology never loses it, and `with-data-table` becomes the initial state rather than the whole behavior.',
      },
    },
  },
  render: () => html`
    <style>
      .revenue-disclosure::part(data-table-button) { font-weight: var(--lr-font-weight-semibold); }
    </style>
    <lr-chart
      class="revenue-disclosure"
      data-table-toggle
      type="bar"
      .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
      .datasets=${[{ label: 'Revenue', data: [12, 19, 14, 22] }]}
      style="max-inline-size: 32rem;"
    ></lr-chart>
  `,
};

const annotationCanarySeries: LyraChartSeries[] = [
  { label: 'Response latency (ms)', data: [18, 32, 55, 82] },
];

const annotationCanaryAnnotations: LyraChartAnnotation[] = [
  { value: 60, label: 'Service target: 60 ms', tone: 'success' },
  { from: 0, to: 24, label: 'Fast response band', tone: 'neutral' },
];

/** Deterministic annotation data with a visible data table and expected-threshold statement. */
export const AnnotationsCanary: Story = {
  name: 'Annotations canary',
  render: () => html`
    <div style="inline-size: 22rem; max-inline-size: 100%;">
      <lr-chart
        aria-label="Response latency annotations"
        type="line"
        height="16rem"
        without-animation
        with-data-table
        .labels=${['Baseline', 'Warning', 'Elevated', 'Breach']}
        .datasets=${annotationCanarySeries}
        .annotations=${annotationCanaryAnnotations}
      ></lr-chart>
      <p>The 60 ms target and 0–24 ms band use outlined labels so the plot stays visible around each glyph.</p>
    </div>
  `,
};

/** Hover the canvas to see the public hover-outline color on the rendered canvas surface. */
export const HoverOutlineToken: Story = {
  name: 'Hover outline token',
  render: () => html`
    <lr-chart
      aria-label="Hover outline token demonstration"
      type="line"
      height="16rem"
      style="inline-size: 22rem; max-inline-size: 100%; --lr-chart-canvas-hover-outline-color: var(--lr-color-success); --lr-chart-canvas-hover-outline-width: var(--lr-border-width-thick);"
      .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
      .datasets=${[{ label: 'Revenue', data: [12, 19, 14, 22] }]}
    ></lr-chart>
  `,
};

/** Sampling keeps each segment's source starting-point index in the repeating palette. */
export const SampledSegmentPalette: Story = {
  render: () => {
    const labels = Array.from({ length: 1001 }, (_, index) => String(index));
    const palette = seriesPalette(document.documentElement);
    return html`
      <lr-chart
        type="line" height="16rem" without-animation
        style="inline-size: 32rem; max-inline-size: 100%;"
        .labels=${labels}
        .datasets=${[{ label: 'Signal', data: labels.map((_, index) => index % 20), segmentColors: palette.slice(0, 3) }]}
      ></lr-chart>
    `;
  },
};

/** Scroll to the chart to let its first visibility decision construct the canvas peer. */
export const DrawWhenVisible: Story = {
  render: () => html`
    <div style="block-size: 20rem; overflow: auto;">
      <p style="block-size: 24rem;">Scroll down to reveal the chart.</p>
      <lr-chart
        type="bar" height="16rem"
        style="inline-size: 26rem; max-inline-size: 100%;"
        .labels=${['Q1', 'Q2']}
        .datasets=${[{ label: 'Revenue', data: [30, 60] }]}
      ></lr-chart>
    </div>
  `,
};

export const CompactTableAndZoom: Story = {
  parameters: {
    docs: { description: { story: 'The size scale controls plot density. with-data-table exposes the numbers, without-zero-baseline follows their range, and zoomable enables wheel, drag and pinch exploration. Point activation uses lr-point-activate for pointer and keyboard input.' } },
  },
  render: () => html`
    <lr-chart type="line" size="s" with-data-table without-zero-baseline zoomable
      aria-label="Quarterly revenue" height="12rem"
      style="inline-size:24rem;max-inline-size:100%;--lr-chart-tooltip-color:var(--lr-color-brand)"
      .labels=${['Q1', 'Q2', 'Q3']}
      .datasets=${[{ label: 'Revenue', data: [90, 95, 100] }]}
    ></lr-chart>
  `,
};

export const SynchronizedCategories: Story = {
  parameters: {
    docs: { description: { story: 'Charts sharing sync-group show their own values for the exact active category label. Hover a bar or navigate a focused chart with arrows, Home and End. Category order and series count can differ.' } },
  },
  render: () => html`
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:var(--lr-space-l);max-inline-size:60rem">
      <lr-chart sync-group="quarterly" type="bar" height="16rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${[{ label: 'Revenue', data: [12, 19, 14, 22] }]}
      ></lr-chart>
      <lr-chart sync-group="quarterly" type="line" height="16rem"
        .labels=${['Q4', 'Q3', 'Q2', 'Q1']}
        .datasets=${[{ label: 'Subscriptions', data: [40, 30, 37, 26] }, { label: 'Services', data: [20, 12, 18, 10] }]}
      ></lr-chart>
    </div>
  `,
};

export const BoundedExtrema: Story = {
  parameters: {
    docs: { description: { story: 'max-records lowers the 1,000-record ceiling. The plot also adapts its sample to the allocated width, keeping endpoints and bucket extremes. The summary and CSV export retain every admitted input; inputs above 10,000 entries show a separate limit notice.' } },
  },
  render: () => html`<lr-chart type="line" max-records="120" without-animation
    style="inline-size:100%;max-inline-size:40rem"
    .labels=${Array.from({ length: 10_000 }, (_, index) => String(index))}
    .datasets=${[{ label: 'Signal', data: Array.from({ length: 10_000 }, (_, index) => index === 123 ? 200 : Math.sin(index / 30)) }]}
  ></lr-chart>`,
};

/** The host supplies a bounded overview with complete source counts/domain and exact lookup. */
export const PreparedOverview: Story = {
  parameters: { docs: { description: { story: 'This bounded overview represents one million source positions. Its table and CSV are summaries; original indices remain attached to source-selection events. Click Reveal to read one original position without allocating the source array.' } } },
  render: () => {
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: 'example',
      series: [{ id: 'signal', label: 'Signal', counts: { sourceCount: 1000000, validCount: 1000000, invalidCount: 0 },
        xDomain: { min: 0, max: 999999 }, yDomain: { min: 0, max: 99 },
        samples: [0, 99, 500000, 999999].map((sourceIndex, index) => ({ x: sourceIndex, y: sourceIndex % 100, sourceIndex, breakBefore: index === 0 })) }],
      getPoint: ref => ({ x: ref.sourceIndex, y: ref.sourceIndex % 100 }),
    };
    return html`<div>
      <lr-chart type="line" with-data-table without-animation .preparedData=${prepared}></lr-chart>
      <button @click=${(event: Event) => {
        const chart = (event.currentTarget as HTMLElement).parentElement?.querySelector<LyraChart>(tag('chart'));
        void chart?.revealSourcePoint({ seriesId: 'signal', sourceIndex: 765432 });
      }}>Reveal source position 765432</button>
    </div>`;
  },
};

/** A `type: 'band'` series fills a per-category lower/upper range beneath the median line. */
export const RangeBand: Story = {
  name: 'Range band (percentile envelope)',
  render: () => {
    const series: LyraChartSeries[] = [
      { label: 'p10–p90', type: 'band', lower: [8, 9, 11, 10, 12, 13], upper: [14, 16, 18, 17, 19, 21] },
      { label: 'Median', data: [11, 12, 14, 13, 15, 17] },
    ];
    return html`<lr-chart type="line" style="width: 28rem; --lr-chart-band-opacity: 0.25"
      .labels=${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']} .datasets=${series}></lr-chart>`;
  },
};

/** Nested bands with their own `bandOpacity`, and a dash-dot target line from a custom `dash` pattern. */
export const BandOpacityAndDashPattern: Story = {
  name: 'Per-band opacity and dash pattern',
  render: () => {
    const series: LyraChartSeries[] = [
      { label: 'p10–p90', type: 'band', lower: [8, 9, 11, 10, 12, 13], upper: [14, 16, 18, 17, 19, 21], bandOpacity: 0.15 },
      { label: 'p25–p75', type: 'band', lower: [10, 11, 13, 12, 14, 15], upper: [12, 14, 16, 15, 17, 19], bandOpacity: 0.4 },
      { label: 'Median', data: [11, 12, 14, 13, 15, 17] },
      { label: 'Target', data: [13, 13, 13, 13, 13, 13], dash: [8, 3, 2, 3] },
    ];
    return html`<lr-chart type="line" style="width: 28rem"
      .labels=${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']} .datasets=${series}></lr-chart>`;
  },
};

/** Dense legend layout through the shared legend tokens instead of `::part()` rules. */
export const DenseLegendTokens: Story = {
  render: () => {
    const series: LyraChartSeries[] = [
      { label: 'North', data: [4, 6, 5] }, { label: 'South', data: [3, 5, 7] }, { label: 'East', data: [6, 4, 3] },
    ];
    return html`<lr-chart type="bar" style="
        width: 22rem;
        --lr-chart-legend-gap: var(--lr-space-2xs);
        --lr-chart-legend-padding: 0;
        --lr-chart-legend-font-size: var(--lr-font-size-xs);
        --lr-chart-legend-item-padding: 0 var(--lr-space-2xs);
        --lr-chart-legend-swatch-size: var(--lr-space-xs);
        --lr-chart-legend-swatch-radius: var(--lr-radius-pill);
      " .labels=${['Q1', 'Q2', 'Q3']} .datasets=${series}></lr-chart>`;
  },
};

export const ZoomIntoDailyCategories: Story = {
  render: () => {
    const labels = Array.from({ length: 365 }, (_, index) => `Day ${index + 1}`);
    const datasets = Array.from({ length: 8 }, (_, series) => ({
      label: `Station ${series + 1}`,
      data: labels.map((_day, index) => 10 + Math.round(8 * Math.sin(index / 10 + series))),
    }));
    return html`<lr-chart type="bar" label="Daily station observations" stacked zoomable
      data-table-toggle .labels=${labels} .datasets=${datasets}></lr-chart>`;
  },
};

export const FullCategoryResolution: Story = {
  render: () => {
    const data = Array.from({ length: 1_200 }, (_, index) => 12 + Math.round(8 * Math.sin(index / 20)));
    return html`<lr-chart label="Hourly counts" type="line" sampling="none" max-records="30" data-table-toggle
      .labels=${data.map((_value, index) => String(index))} .datasets=${[{ label: 'Count', data }]}></lr-chart>`;
  },
};

export const ThemedRawScatter: Story = {
  render: () => html`<lr-chart label="Scatter observations" type="scatter" .config=${{
    data: { datasets: [{ label: 'Observations', data: [{ x: 1, y: 3 }, { x: 2, y: 5 }],
      pointBackgroundColor: ['var(--lr-color-brand)', 'var(--lr-color-danger)'],
      pointBorderColor: 'var(--lr-color-text)', pointRadius: 6 }] },
  }}></lr-chart>`,
};

export const ZoomPercentageRange: Story = {
  render: () => html`<lr-chart type="line" label="Utilization" zoomable zoom-axis="xy"
    .zoomLimits=${{ y: { min: 0, max: 100 } }}
    .labels=${['Monday', 'Tuesday', 'Wednesday', 'Thursday']}
    .datasets=${[{ label: 'Percentage', data: [25, 50, 90, 60] }]}></lr-chart>`,
};
