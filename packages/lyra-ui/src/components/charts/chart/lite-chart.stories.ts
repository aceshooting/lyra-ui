import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraLiteChart } from './lite-chart.class.js';
import type { LyraLiteChartCategoryActivateDetail, LyraLiteChartSeries, LyraLiteChartTableCellFormatter } from '../../../lyra.js';

const meta: Meta = {
  title: 'Charts/LiteChart',
  component: 'lr-lite-chart',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Labels, datasets, nested series data, and selected indices are bounded clone-owned frozen snapshots; create and reassign a new collection after changes.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

/** Zero-dependency alternative to `lr-chart` — plain SVG/DOM, no `chart.js` peer dep. */
export const Default: Story = {
  render: () => {
    const series: LyraLiteChartSeries[] = [{ label: 'Revenue', data: [12, 19, 14, 22] }];
    return html`
      <lr-lite-chart
        type="bar"
        height="16rem"
        style="width: 22rem"
        with-legend
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
      ></lr-lite-chart>
    `;
  },
};

/** Narrow-allocation and long-content evidence for the dependency-free chart. */
export const NarrowLongContent: Story = {
  name: 'Narrow (320px) with long content',
  render: () => {
    const series: LyraLiteChartSeries[] = [
      { label: 'Revenue from subscriptions and professional services', data: [12, 19, 14, 22] },
    ];
    return html`
      <div style="inline-size: 320px; max-inline-size: 100%;">
        <lr-lite-chart
          aria-label="Quarterly revenue from subscriptions and professional services"
          type="bar"
          height="16rem"
          with-legend
          max-labels="4"
          .labels=${['First quarter', 'Second quarter', 'Third quarter', 'Fourth quarter']}
          .datasets=${series}
        ></lr-lite-chart>
      </div>
    `;
  },
};

export const SelectCategory: Story = {
  render: () => html`<lr-lite-chart label="Orders by quarter" stacked bar-interaction="category"
    height="12rem" with-legend .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
    .datasets=${[{ label: 'Retail', data: [2, 54, 25, 30] }, { label: 'Wholesale', data: [1, 32, 15, 20] }]}
    .categoryText=${(label: string) => `Orders for ${label}`}
    @lr-category-activate=${(event: CustomEvent<LyraLiteChartCategoryActivateDetail>) => {
      const chart = event.currentTarget as LyraLiteChart;
      const index = event.detail.index;
      chart.selectedIndices = chart.selectedIndices.includes(index) ? [] : [index];
    }}></lr-lite-chart>`,
};

export const GroupedBars: Story = {
  render: () => {
    const series: LyraLiteChartSeries[] = [
      { label: 'This year', data: [12, 19, 14, 22] },
      { label: 'Last year', data: [9, 15, 11, 18] },
    ];
    return html`
      <lr-lite-chart
        type="bar"
        height="16rem"
        style="width: 24rem"
        with-legend
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
      ></lr-lite-chart>
    `;
  },
};

/** `stacked` sums each category's bars into one segmented bar instead of grouping them side by side. */
export const StackedBars: Story = {
  render: () => {
    const series: LyraLiteChartSeries[] = [
      { label: 'Docs', data: [4, 6, 3, 8] },
      { label: 'Bugs', data: [3, 2, 5, 4] },
      { label: 'Features', data: [5, 7, 6, 3] },
    ];
    return html`
      <lr-lite-chart
        type="bar"
        stacked
        height="16rem"
        style="width: 24rem"
        with-legend
        x-label="Week"
        y-label="Commits"
        .labels=${['W1', 'W2', 'W3', 'W4']}
        .datasets=${series}
      ></lr-lite-chart>
    `;
  },
};

/** The hidden data table can format independently of axis ticks and opt into stacked totals. */
export const AccessibleTableFormattingAndTotals: Story = {
  name: 'Accessible table formatting and totals',
  render: () => {
    const series: LyraLiteChartSeries[] = [
      { label: 'Product', data: [1204.37, 1890.5, 1420.1] },
      { label: 'Services', data: [804.1, 920.25, 1010.75] },
    ];
    const tableCellFormatter: LyraLiteChartTableCellFormatter = (value, context) =>
      `${context.kind === 'total' ? 'Σ ' : ''}$${value.toFixed(2)}`;
    return html`
      <style>
        .table-demo::part(data-table) {
          position: static;
          inline-size: auto;
          block-size: auto;
          margin-block-start: var(--lr-space-m);
          overflow: visible;
          clip: auto;
          white-space: normal;
        }
      </style>
      <lr-lite-chart
        class="table-demo"
        type="bar"
        stacked
        table-totals
        height="16rem"
        style="width: 28rem; max-width: 100%;"
        .labels=${['Q1', 'Q2', 'Q3']}
        .datasets=${series}
        .tableCellFormatter=${tableCellFormatter}
      ></lr-lite-chart>
    `;
  },
};

/**
 * A slotted data table replaces the bounded generated alternative. Application code can provide a
 * complete, paginated, or virtualized table when the chart's sampled 1,000-record fallback is not
 * sufficient.
 */
export const CustomDataTable: Story = {
  render: () => html`
    <lr-lite-chart
      type="bar"
      height="16rem"
      style="inline-size: 24rem; max-inline-size: 100%;"
      .labels=${['Q1', 'Q2']}
      .datasets=${[{ label: 'Revenue', data: [12, 19] }]}
    >
      <table slot="data-table">
        <caption>Quarterly revenue</caption>
        <thead><tr><th>Quarter</th><th>Revenue</th></tr></thead>
        <tbody><tr><th>Q1</th><td>12</td></tr><tr><th>Q2</th><td>19</td></tr></tbody>
      </table>
    </lr-lite-chart>
  `,
};

export const Line: Story = {
  render: () => {
    const series: LyraLiteChartSeries[] = [
      { label: 'CPU', data: [20, 35, 42, 30, 55] },
      { label: 'Memory', data: [40, 38, 45, 60, 58] },
    ];
    return html`
      <lr-lite-chart
        type="line"
        height="16rem"
        style="width: 24rem"
        with-legend
        .labels=${['00:00', '00:05', '00:10', '00:15', '00:20']}
        .datasets=${series}
      ></lr-lite-chart>
    `;
  },
};

/** Clicking (or Enter/Space on a focused) bar/point fires `lr-datum-activate`, same detail shape as `lr-chart`'s. */
export const ClickToFilter: Story = {
  render: () => {
    const series: LyraLiteChartSeries[] = [{ label: 'Runs', data: [12, 19, 14, 22] }];
    return html`
      <lr-lite-chart
        type="bar"
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        @lr-datum-activate=${(e: CustomEvent) => alert(JSON.stringify(e.detail))}
      ></lr-lite-chart>
    `;
  },
};

/** Controlled selection is exposed visually and as explicit pressed state on every data mark. */
export const SelectedLinePoint: Story = {
  render: () => html`
    <lr-lite-chart
      type="line"
      with-legend
      legend-position="start"
      height="16rem"
      style="
        width: 22rem;
        --lr-lite-chart-selected-outline-color: var(--lr-color-success);
        --lr-lite-chart-selected-outline-width: var(--lr-border-width-thick);
      "
      .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
      .datasets=${[{ label: 'Runs', data: [12, 19, 14, 22] }]}
      .selectedIndices=${[1]}
    ></lr-lite-chart>
  `,
};

/** `tickFormat` customizes y-axis tick labels (e.g. currency) instead of the built-in nice-number formatter. */
export const CurrencyTickFormat: Story = {
  render: () => {
    const series: LyraLiteChartSeries[] = [{ label: 'Revenue', data: [1204.37, 1890.5, 1420.1, 2260.75] }];
    return html`
      <lr-lite-chart
        type="bar"
        height="16rem"
        style="width: 22rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${series}
        .tickFormat=${(v: number) => `$${v.toFixed(2)}`}
      ></lr-lite-chart>
    `;
  },
};

/** Automatic axis sizing grows the value gutter for localized currency and thins category labels
 *  from the chart's measured allocation. Both remain opt-in; numeric values still pin either
 *  surface exactly. */
export const AutomaticAxisSizing: Story = {
  name: 'Automatic axis sizing',
  render: () => {
    const labels = Array.from({ length: 18 }, (_, index) =>
      `2026-08-${String(index + 1).padStart(2, '0')}`,
    );
    const currency = new Intl.NumberFormat('de-DE', {
      style: 'currency',
      currency: 'EUR',
      minimumFractionDigits: 2,
    });
    const series: LyraLiteChartSeries[] = [
      {
        label: 'Umsatz',
        data: labels.map((_, index) => 1200 + ((index * 1379) % 8500)),
      },
    ];
    return html`
      <lr-lite-chart
        type="bar"
        value-axis-gutter="auto"
        max-labels="auto"
        height="16rem"
        style="inline-size: 24rem; max-inline-size: 100%;"
        .labels=${labels}
        .datasets=${series}
        .tickFormat=${(value: number) => currency.format(value)}
      ></lr-lite-chart>
    `;
  },
};

/** Formatted labels are bidi-isolated: inside `dir="rtl"` the number-first `MiB/s` ticks, the
 *  `9:00 AM` categories, the legend value and the table cells keep their own left-to-right order,
 *  while the value axis stays at the logical start (right) and the categories stay chronological. */
export const RightToLeftFormattedLabels: Story = {
  name: 'Right-to-left formatted labels',
  render: () => {
    const rate = (value: number) => `${value} MiB/s`;
    const series: LyraLiteChartSeries[] = [
      { label: 'Upload', data: [1.2, 2.4, 3.6, 2.8] },
      { label: 'Download', data: [2.1, 3.3, 4.2, 3.9] },
    ];
    return html`
      <div dir="rtl" style="inline-size: 26rem; max-inline-size: 100%;">
        <lr-lite-chart
          type="line"
          value-axis-gutter="auto"
          with-legend
          with-data-table
          height="16rem"
          .labels=${['9:00 AM', '10:00 AM', '11:00 AM', '12:00 PM']}
          .datasets=${series}
          .tickFormat=${rate}
          .tableCellFormatter=${rate}
          .legendText=${(_label: string, index: number) =>
            rate(series[index]!.data.reduce<number>((sum, value) => sum + (value ?? 0), 0))}
        ></lr-lite-chart>
      </div>
    `;
  },
};

/** `layout="scroll"` gives every bar a fixed `bar-width` instead of squeezing them into the host
 *  width -- with a long category list the plot overflows the (deliberately narrow) host, which
 *  scrolls horizontally to reveal the rest, instead of cramming 40 skinny bars into one view. Its
 *  plot content width is bounded to 1,000,000px even for hostile inputs. */
export const ScrollLayout: Story = {
  render: () => {
    const labels = Array.from({ length: 40 }, (_, i) => `Day ${i + 1}`);
    const series: LyraLiteChartSeries[] = [{ label: 'Signups', data: labels.map((_, i) => 10 + ((i * 7) % 40)) }];
    return html`
      <lr-lite-chart
        type="bar"
        layout="scroll"
        bar-width="28"
        height="16rem"
        style="width: 24rem"
        x-label="Day"
        y-label="Signups"
        .labels=${labels}
        .datasets=${series}
      ></lr-lite-chart>
    `;
  },
};

/**
 * `barX` resolves once per rendered category. Its finite x-origin is shared by the category's bars
 * and label; an invalid return would use normal slot placement instead of leaking invalid SVG
 * geometry.
 */
export const SharedBarXAlignment: Story = {
  render: () => {
    const labels = ['Week 1', 'Week 2', 'Week 3', 'Week 4'];
    return html`
      <lr-lite-chart
        type="bar"
        layout="scroll"
        bar-width="48"
        height="16rem"
        style="inline-size: 24rem; max-inline-size: 100%;"
        .labels=${labels}
        .datasets=${[{ label: 'Deployments', data: [5, 8, 6, 11] }]}
        .barX=${(index: number) => 48 + index * 48}
      ></lr-lite-chart>
    `;
  },
};

/**
 * `barSlotWidth` fixes the per-category pitch in the default `layout="fit"` -- here 14px, as a
 * heatmap's week-column pitch might be -- so bars can line up with an external grid without the
 * plot overflowing or scrolling. A month name every few weeks, with the other ticks blanked by
 * `axisLabelText`, grows into its empty neighbors' room instead of ellipsizing to one 14px slot.
 */
export const FixedSlotPitch: Story = {
  render: () => {
    const labels = Array.from({ length: 17 }, (_, index) => `Week ${index + 40}`);
    const months: Readonly<Record<number, string>> = { 0: 'Oct', 5: 'Nov', 9: 'Dec', 13: 'Jan' };
    return html`
      <lr-lite-chart
        type="bar"
        height="12rem"
        style="inline-size: 24rem; max-inline-size: 100%;"
        bar-slot-width="14"
        .labels=${labels}
        .datasets=${[{ label: 'Commits', data: labels.map((_, index) => ((index * 7) % 11) + 2) }]}
        .axisLabelText=${(_label: string, index: number) => months[index] ?? null}
      ></lr-lite-chart>
    `;
  },
};

/** `maxLabels` thins out which x-axis category labels render text (bars themselves always still
 *  render) once there are more categories than that -- selecting from any bounded record sample,
 *  always keeping its first and last label, and spreading the rest roughly evenly, so a long
 *  category list stays legible in `layout="fit"` instead of the axis text overlapping into an
 *  unreadable smear. */
export const LabelDecimation: Story = {
  render: () => {
    const labels = Array.from({ length: 24 }, (_, i) => `Week ${i + 1}`);
    const series: LyraLiteChartSeries[] = [{ label: 'Throughput', data: labels.map((_, i) => 20 + ((i * 11) % 30)) }];
    return html`
      <lr-lite-chart
        type="bar"
        max-labels="6"
        height="16rem"
        style="width: 26rem"
        x-label="Week"
        y-label="Throughput"
        .labels=${labels}
        .datasets=${series}
      ></lr-lite-chart>
    `;
  },
};

const logarithmicScaleCanarySeries: LyraLiteChartSeries[] = [
  { label: 'End-to-end latency (ms)', data: [1, 10, 100, 1000] },
];

/** Positive decade-spaced values make the logarithmic spacing and the visible table deterministic. */
export const LogarithmicScaleCanary: Story = {
  name: 'Logarithmic scale canary',
  render: () => html`
    <div style="inline-size: 22rem; max-inline-size: 100%;">
      <lr-lite-chart
        aria-label="Logarithmic end-to-end latency"
        type="bar"
        scale-type="logarithmic"
        height="16rem"
        with-legend
        with-data-table
        x-label="Scenario"
        y-label="Latency in milliseconds, logarithmic scale"
        .labels=${['1 ms', '10 ms', '100 ms', '1,000 ms']}
        .datasets=${logarithmicScaleCanarySeries}
      ></lr-lite-chart>
      <p>Expected: each bar represents one tenfold latency increase.</p>
    </div>
  `,
};

/** Dense groups keep visible, nonoverlapping bars within the remaining category width. */
export const ManyGroupedSeries: Story = {
  render: () => html`
    <lr-lite-chart
      type="bar" height="16rem" bar-gap-ratio="0.8" with-data-table
      style="inline-size: 32rem; max-inline-size: 100%;"
      .labels=${['Current', 'Previous']}
      .datasets=${Array.from({ length: 12 }, (_, index) => ({ label: `Series ${index + 1}`, data: [index + 1, 12 - index] }))}
    ></lr-lite-chart>
  `,
};

/** Each positive total is mapped onto the log axis once, then divided by raw segment share. */
export const LogarithmicStacks: Story = {
  render: () => html`
    <lr-lite-chart
      type="bar" scale-type="logarithmic" stacked with-legend with-data-table height="16rem"
      style="inline-size: 26rem; max-inline-size: 100%;"
      .labels=${['Small total', 'Large total']}
      .datasets=${[{ label: 'First', data: [1, 10] }, { label: 'Second', data: [1, 30] }]}
    ></lr-lite-chart>
  `,
};

/** A display-only category-axis label, so ticks can line up with a real boundary instead of an even stride. */
export const BoundaryAlignedAxisLabels: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`axisLabelText` overrides one category tick\'s rendered text, and returning `null` ' +
          'renders no tick there at all — here, only the first day of each week is labelled. ' +
          '`labels` stays authoritative for the accessible table, the per-mark title and ' +
          'accessible name, the announcement and the CSV export, so a blanked tick is still a ' +
          'named category everywhere a reader or a spreadsheet needs it.',
      },
    },
  },
  render: () => {
    const labels = Array.from({ length: 21 }, (_, day) => `Day ${day + 1}`);
    const series: LyraLiteChartSeries[] = [
      { label: 'Runs', data: labels.map((_, day) => 8 + ((day * 5) % 11)) },
    ];
    return html`<lr-lite-chart
      type="bar"
      style="inline-size:var(--lr-size-38rem);max-inline-size:100%"
      label="Runs per day"
      .labels=${labels}
      .datasets=${series}
      .axisLabelText=${(_label: string, index: number) =>
        index % 7 === 0 ? `Week ${index / 7 + 1}` : null}
    ></lr-lite-chart>`;
  },
};

/** A compact bar strip with neither axis: the category band collapses so the bars fill the height. */
export const AxislessBarStrip: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`without-value-axis` drops the value axis and `axes="none"` hides the category axis, ' +
          'releasing its label band, so the stacked bars reach the bottom edge. Returning `null` ' +
          'from `axisLabelText` for every tick collapses the band the same way.',
      },
    },
  },
  render: () => {
    const labels = Array.from({ length: 26 }, (_, week) => `Week ${week + 1}`);
    const series: LyraLiteChartSeries[] = [
      { label: 'Solar', data: labels.map((_, week) => 3 + ((week * 7) % 9)) },
      { label: 'Grid', data: labels.map((_, week) => 2 + ((week * 5) % 6)) },
    ];
    return html`<lr-lite-chart
      type="bar" stacked without-value-axis axes="none" height="76px"
      style="inline-size:var(--lr-size-38rem);max-inline-size:100%"
      label="Weekly energy"
      .labels=${labels}
      .datasets=${series}
    ></lr-lite-chart>`;
  },
};


export const NamedLegendAndTable: Story = {
  parameters: {
    docs: { description: { story: 'The native host aria-label names the SVG. with-legend opts into its series visibility buttons, with-data-table reveals the numbers, and without-zero-baseline lets the value axis follow their range.' } },
  },
  render: () => html`
    <lr-lite-chart with-legend with-data-table without-zero-baseline
      aria-label="Quarterly revenue" height="12rem" style="inline-size:24rem;max-inline-size:100%"
      .labels=${['Q1', 'Q2', 'Q3']}
      .datasets=${[{ label: 'Revenue', data: [90, 95, 100] }]}
    ></lr-lite-chart>
  `,
};

export const CompactTableToggle: Story = {
  render: () => html`
    <lr-lite-chart data-table-toggle aria-label="Quarterly revenue"
      style="--lr-chart-data-table-toggle-inline-size:fit-content;--lr-chart-data-table-toggle-justify:end"
      .labels=${['Q1', 'Q2', 'Q3']} .datasets=${[{ label: 'Revenue', data: [90, 95, 100] }]}
    ></lr-lite-chart>
  `,
};

export const ToggleStackedSeries: Story = {
  render: () => html`<lr-lite-chart with-legend stacked with-data-table table-totals label="Travel distance by day"
    y-label="Kilometers" .labels=${['Monday', 'Tuesday', 'Wednesday']}
    .datasets=${[{ label: 'Flights', data: [870, 0, 1240] }, { label: 'Walking', data: [5, 8, 6] },
      { label: 'Cycling', data: [12, 18, 9] }]}></lr-lite-chart>`,
};

export const AlignedLineAndBar: Story = {
  render: () => html`<div>
    <lr-lite-chart type="line" sync-group="monthly" label="Monthly targets" height="10rem"
      .labels=${['January', 'February', 'March']} .datasets=${[{ label: 'Target', data: [8, 10, 9] }]}></lr-lite-chart>
    <lr-lite-chart sync-group="monthly" label="Monthly totals" height="10rem"
      .labels=${['January', 'February', 'March']} .datasets=${[{ label: 'Total', data: [6, 11, 7] }]}></lr-lite-chart>
  </div>`,
};

export const SynchronizedMixedRenderers: Story = {
  parameters: {
    docs: { description: { story: 'SVG and canvas charts sharing sync-group coordinate by exact category label, including across shadow roots. Each tooltip uses its chart\'s own series, values and formatter. Recipient charts keep their focus and selection.' } },
  },
  render: () => html`
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,20rem),1fr));gap:var(--lr-space-l);max-inline-size:60rem">
      <lr-lite-chart sync-group="mixed-quarterly" height="16rem"
        .labels=${['Q1', 'Q2', 'Q3', 'Q4']}
        .datasets=${[{ label: 'Revenue', data: [12, 19, 14, 22] }]}
      ></lr-lite-chart>
      <lr-chart sync-group="mixed-quarterly" type="line" height="16rem"
        .labels=${['Q4', 'Q3', 'Q2', 'Q1']}
        .datasets=${[{ label: 'Subscriptions', data: [40, 30, 37, 26] }, { label: 'Services', data: [20, 12, 18, 10] }]}
      ></lr-chart>
    </div>
  `,
};

/** Reduce the shared SVG and accessible-data budget without losing an interior peak. */
export const SampledRecords: Story = {
  render: () => {
    const data = Array.from({ length: 2_000 }, (_, index) => 10 + Math.sin(index / 20));
    data[937] = 100;
    return html`<lr-lite-chart type="line" max-records="80" style="inline-size: 30rem"
      label="Sampled measurements" .labels=${data.map((_, index) => String(index))}
      .datasets=${[{ label: 'Measurement', data }]}></lr-lite-chart>`;
  },
};

/** A bounded overview retains original source positions without storing the full source in the view. */
export const PreparedOverview: Story = {
  render: () => {
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: 'overview',
      series: [{ id: 'signal', label: 'Signal', counts: { sourceCount: 1000000, validCount: 1000000, invalidCount: 0 },
        xDomain: { min: 0, max: 999999 }, yDomain: { min: 0, max: 99 },
        samples: [0, 99, 500000, 999999].map(sourceIndex => ({ x: sourceIndex, y: sourceIndex % 100, sourceIndex, breakBefore: sourceIndex === 0 })),
      }],
      getPoint: ref => ({ x: ref.sourceIndex, y: ref.sourceIndex % 100 }),
    };
    return html`<lr-lite-chart type="line" with-data-table with-legend .preparedData=${prepared}></lr-lite-chart>`;
  },
};

/** Shade one season behind the bars and place the reporting-period label above the plot. */
export const CategoryBands: Story = {
  render: () => html`
    <lr-lite-chart label="Trail visits" .labels=${['April', 'May', 'June', 'July']}
      .datasets=${[{ label: 'Visits', data: [8, 12, 19, 21], color: 'teal', colors: ['coral'] }]}
      .categoryBands=${[
        { start: 'April', end: 'May', label: 'Spring', placement: 'strip', fill: 'var(--lr-color-text)' },
        { start: 2, end: 3, label: 'Peak season', labelVisible: false, accessibleLabel: 'Peak season counts',
          edge: 'dashed', fill: 'none' },
      ]}
      .annotations=${[{ axis: 'x', value: 3, label: 'End of reporting period' }]}>
    </lr-lite-chart>
  `,
};

/** Keep a short label readable at the edge of a dense monthly chart. */
export const CategoryBandAtPlotEdge: Story = {
  render: () => html`
    <lr-lite-chart lang="fr" label="Visites mensuelles" style="max-inline-size: 20rem"
      .labels=${['Jan', 'Fév', 'Mars', 'Avril', 'Mai', 'Juin', 'Juil', 'Août', 'Sept', 'Oct', 'Nov', 'Déc']}
      .datasets=${[{ label: 'Visites', data: [16, 18, 21, 28, 27, 23, 31, 32, 27, 21, 18, 8] }]}
      .categoryBands=${[{ start: 'Déc', end: 'Déc', label: 'en cours', placement: 'strip' }]}>
    </lr-lite-chart>
  `,
};

export const MissingMonthlyObservations: Story = {
  render: () => html`
    <lr-lite-chart null-style="gap-mark" with-data-table skip-zero
      .labels=${['January', 'February', 'March']}
      .missingCategories=${['February']}
      .datasets=${[{ label: 'Walkers', data: [5, null, 0] }, { label: 'Riders', data: [null, null, 3] }]}>
    </lr-lite-chart>`,
};

export const PartOfWhole: Story = {
  render: () => html`<lr-lite-chart type="doughnut" label="Requests by channel" height="16rem"
    with-legend data-table-toggle
    .labels=${['Web', 'Email', 'Phone', 'Chat']}
    .datasets=${[{ label: 'Requests', data: [42, 31, 18, 9], colors: ['var(--lr-color-brand)'] }]}>
    <strong slot="center">100 requests</strong>
  </lr-lite-chart>`,
};

export const IrregularCalendarSeries: Story = {
  render: () => {
    const dates = ['2024-01-01', '2024-01-03', '2024-02-01', '2024-03-01'].map(date => Date.parse(date));
    const samples = dates.map((x, sourceIndex) => ({ x, y: [3, 5, 2, 8][sourceIndex]!, sourceIndex, breakBefore: sourceIndex === 0 }));
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: '1', getPoint: ref => {
        const sample = samples[ref.sourceIndex];
        return sample ? { x: sample.x, y: sample.y + (ref.seriesId === 'upper' ? 3 : 0) } : null;
      },
      series: [{ id: 'signal', label: 'Signal', counts: { validCount: 4, invalidCount: 0, sourceCount: 4 },
        xDomain: { min: dates[0]!, max: dates[3]! }, yDomain: { min: 2, max: 8 }, samples },
        { id: 'upper', label: 'Upper bound', counts: { validCount: 4, invalidCount: 0, sourceCount: 4 },
          xDomain: { min: dates[0]!, max: dates[3]! }, yDomain: { min: 5, max: 11 },
          samples: samples.map(point => ({ ...point, y: point.y + 3 })) }],
    };
    return html`<lr-lite-chart label="Signal over time" type="line" time-axis="month"
      style="--lr-lite-chart-point-radius: 2px; --lr-lite-chart-point-active-radius: 6px"
      .timeComparison=${{ bands: [{ lower: 'signal', upper: 'upper', label: 'Expected range' }],
        series: { upper: { dash: true, tolerance: 86_400_000 } } }}
      .preparedData=${prepared}></lr-lite-chart>`;
  },
};

export const BoundOnlyPercentileBand: Story = {
  render: () => {
    const dates = ['2024-01-01', '2024-01-15', '2024-02-01', '2024-03-01'].map(date => Date.parse(date));
    const lines = { median: [5, 6, 4, 7], p10: [3, 4, 2, 5], p90: [8, 9, 7, 10] };
    const domain = { min: dates[0]!, max: dates[3]! };
    const series = (Object.keys(lines) as (keyof typeof lines)[]).map(id => {
      const ys = lines[id];
      return { id, label: id === 'median' ? 'Median' : id.toUpperCase(), counts: { validCount: 4, invalidCount: 0, sourceCount: 4 },
        xDomain: domain, yDomain: { min: Math.min(...ys), max: Math.max(...ys) },
        samples: dates.map((x, sourceIndex) => ({ x, y: ys[sourceIndex]!, sourceIndex, breakBefore: sourceIndex === 0 })) };
    });
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: '1', series,
      getPoint: ref => {
        const ys = lines[ref.seriesId as keyof typeof lines];
        const x = dates[ref.sourceIndex];
        return ys && x !== undefined ? { x, y: ys[ref.sourceIndex]! } : null;
      },
    };
    return html`<lr-lite-chart label="Fleet output" type="line" time-axis="month" with-legend
      .timeComparison=${{ bands: [{ lower: 'p10', upper: 'p90', label: 'P10 to P90 range' }],
        series: { p10: { boundOnly: true }, p90: { boundOnly: true } } }}
      .preparedData=${prepared}></lr-lite-chart>`;
  },
};

/** Day ticks at local midnights in `time-zone`, spanning a daylight-saving change. */
export const ZonedCalendarTicks: Story = {
  render: () => {
    const start = Date.UTC(2024, 2, 8, 5);
    const samples = Array.from({ length: 16 }, (_, sourceIndex) => ({ x: start + sourceIndex * 6 * 3_600_000,
      y: [4, 6, 9, 5][sourceIndex % 4]!, sourceIndex, breakBefore: sourceIndex === 0 }));
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: '1', getPoint: ref => samples[ref.sourceIndex] ?? null,
      series: [{ id: 'load', label: 'Load', counts: { validCount: 16, invalidCount: 0, sourceCount: 16 },
        xDomain: { min: samples[0]!.x, max: samples[15]!.x }, yDomain: { min: 4, max: 9 }, samples }],
    };
    return html`<lr-lite-chart label="Load, New York time" type="line" time-axis="day" time-zone="America/New_York"
      .preparedData=${prepared}></lr-lite-chart>`;
  },
};

/** `loading` holds the chart's height with a decorative skeleton and marks it busy. */
export const Loading: StoryObj = {
  render: () => html`<lr-lite-chart height="200px" loading></lr-lite-chart>`,
};

/** Twelve prepared series: the palette cycles after eight, and `seriesColors` assigns any series a color. */
export const ManyPreparedSeriesColors: Story = {
  render: () => {
    const dates = ['2024-01-01', '2024-02-01', '2024-03-01'].map(date => Date.parse(date));
    const series = Array.from({ length: 12 }, (_, index) => ({ id: index === 0 ? 'fleet' : `station-${index}`,
      label: index === 0 ? 'Fleet' : `Station ${index}`, counts: { validCount: 3, invalidCount: 0, sourceCount: 3 },
      xDomain: { min: dates[0]!, max: dates[2]! }, yDomain: { min: index, max: index + 2 },
      samples: dates.map((x, sourceIndex) => ({ x, y: index + sourceIndex, sourceIndex, breakBefore: sourceIndex === 0 })) }));
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: '1', series,
      getPoint: ref => {
        const entry = series.find(item => item.id === ref.seriesId)?.samples[ref.sourceIndex];
        return entry ? { x: entry.x, y: entry.y } : null;
      },
    };
    return html`<lr-lite-chart label="Fleet and stations" type="line" time-axis="month" with-legend
      .seriesColors=${[['fleet', 'var(--lr-color-text)'], ['station-11', 'color-mix(in srgb, var(--lr-chart-color-1) 50%, transparent)']]}
      .preparedData=${prepared}></lr-lite-chart>`;
  },
};

/** A 96-station comparison: each thin trace has 12 points split by one null gap, so the summary
 *  needs 96 x 13 + 2 = 1,250 entries. `max-records` raises the 1,000 default (up to 5,000). */
export const LargeFleetComparison: Story = {
  render: () => {
    const length = 12;
    const series = Array.from({ length: 96 }, (_, station) => ({
      id: `station-${station}`, label: `Station ${station + 1}`,
      counts: { sourceCount: length + 1, validCount: length, invalidCount: 1 },
      xDomain: { min: 0, max: length }, yDomain: { min: 0, max: 100 },
      samples: Array.from({ length }, (_, index) => {
        const sourceIndex = index < length / 2 ? index : index + 1;
        const y = 40 + 30 * Math.sin((station * 7 + sourceIndex) / 4) * ((station % 9) / 9);
        return { x: sourceIndex, y: Math.max(0, Math.min(100, y)), sourceIndex, breakBefore: index === 0 || index === length / 2 };
      }),
    }));
    const prepared: import('../../../utilities/data-preparation.js').LyraPreparedSeriesData = {
      kind: 'series', revision: 'fleet', series,
      getPoint: ref => {
        const entry = series.find(item => item.id === ref.seriesId)?.samples.find(sample => sample.sourceIndex === ref.sourceIndex);
        return entry ? { x: entry.x, y: entry.y } : null;
      },
    };
    const muted = 'color-mix(in srgb, var(--lr-color-text) 25%, transparent)';
    return html`<lr-lite-chart label="Station output comparison" type="line" max-records="2000"
      .seriesColors=${series.map(item => [item.id, muted] as [string, string])}
      .preparedData=${prepared}></lr-lite-chart>`;
  },
};

/** Drag across the plot, or Shift+arrows then Enter from a focused point, to zoom the category axis.
 *  Double-click, Escape or the reset control restore the full range. */
export const DragToZoom: Story = {
  render: () => {
    const labels = Array.from({ length: 48 }, (_, hour) => `${String(hour % 24).padStart(2, '0')}:00${hour < 24 ? '' : ' +1'}`);
    const intake = labels.map((_, hour) => Math.round(8 + 6 * Math.sin(hour / 4) + (hour === 30 ? 24 : 0)));
    const resolved = intake.map((value, hour) => Math.max(0, value - 2 - (hour % 3)));
    return html`<lr-lite-chart zoomable type="line" label="Intake and resolutions" with-legend height="16rem"
      .labels=${labels} .datasets=${[{ label: 'Intake', data: intake }, { label: 'Resolved', data: resolved }]}></lr-lite-chart>`;
  },
};

/** A live range control: the overview strip's sliders, Shift+drag or the edge arrows move the
 *  window, Escape or the reset control return to the newest 24 hours, and `follow-latest` keeps a
 *  window at the newest hour sliding as data streams in. */
export const OverviewRangeControl: Story = {
  render: () => {
    const labels = Array.from({ length: 96 }, (_, hour) => `Day ${Math.floor(hour / 24) + 1} ${String(hour % 24).padStart(2, '0')}:00`);
    const load = labels.map((_, hour) => Math.round(40 + 25 * Math.sin(hour / 5) + (hour % 7)));
    return html`<lr-lite-chart zoomable with-overview follow-latest type="line" label="Grid load" height="16rem"
      .defaultWindow=${{ last: 24 }} .labels=${labels} .datasets=${[{ label: 'Load', data: load }]}></lr-lite-chart>`;
  },
};

/** A year of hourly buckets (8,760) behind a 30-day resting window: a zoomable chart admits the
 *  whole history, the overview reaches either end, the sampled window shows a quiet zoom hint, and
 *  the reset control sits in its own row above the plot. */
export const LongHistory: Story = {
  render: () => {
    const labels = Array.from({ length: 8_760 }, (_, hour) => `Day ${Math.floor(hour / 24) + 1} ${String(hour % 24).padStart(2, '0')}:00`);
    const demand = labels.map((_, hour) => Math.round(50 + 20 * Math.sin(hour / 12) + 10 * Math.sin(hour / 700)));
    const supply = labels.map((_, hour) => Math.round(55 + 15 * Math.cos(hour / 15)));
    return html`<lr-lite-chart zoomable with-overview follow-latest type="line" label="Demand and supply" with-legend height="16rem"
      .defaultWindow=${{ last: 720 }} .labels=${labels}
      .datasets=${[{ label: 'Demand', data: demand }, { label: 'Supply', data: supply }]}></lr-lite-chart>`;
  },
};

/** `snapshotPng()` draws the rendered SVG plot, its legend and the resolved theme into a PNG on a
 *  detached canvas; `exportData('png')` returns the current view synchronously. */
export const ExportPng: Story = {
  render: () => html`<section>
    <button type="button" @click=${async (event: Event) => {
      const section = (event.currentTarget as HTMLButtonElement).closest('section')!;
      const chart = section.querySelector<LyraLiteChart>('[data-export-source]')!;
      const preview = section.querySelector('img')!;
      preview.src = await chart.snapshotPng({ width: 480, height: 200, includeLegend: true, background: 'var(--lr-color-surface)' });
      preview.hidden = false;
    }}>Preview PNG</button>
    <lr-lite-chart data-export-source type="bar" with-legend height="12rem" style="inline-size: 24rem"
      .labels=${['Q1', 'Q2', 'Q3']} .datasets=${[{ label: 'Orders', data: [25, 50, 35] }, { label: 'Returns', data: [4, 6, 3] }]}></lr-lite-chart>
    <img hidden alt="Exported quarterly orders and returns chart">
  </section>`,
};

/** `exportStandaloneSvg()` writes the live colors and fonts into the markup, so the image below
 *  renders the themed chart with no component CSS in scope. The raw markup of
 *  `exportData('svg', { standalone: false })` keeps token references that only resolve inside the component. */
export const ExportStandaloneSvg: Story = {
  render: () => html`<section>
    <button type="button" @click=${async (event: Event) => {
      const section = (event.currentTarget as HTMLButtonElement).closest('section')!;
      const chart = section.querySelector<LyraLiteChart>('[data-export-source]')!;
      const preview = section.querySelector('img')!;
      await chart.updateComplete;
      const markup = chart.exportStandaloneSvg();
      if (!markup) return;
      const url = URL.createObjectURL(new Blob([markup], { type: 'image/svg+xml' }));
      preview.addEventListener('load', () => URL.revokeObjectURL(url), { once: true });
      preview.src = url;
      preview.hidden = false;
    }}>Preview standalone SVG</button>
    <lr-lite-chart data-export-source type="bar" height="12rem"
      style="inline-size: 24rem; --lr-chart-color-1: var(--lr-color-danger); --lr-chart-grid-color: var(--lr-color-brand-quiet)"
      .labels=${['Alpha', 'Beta']} .datasets=${[{ label: 'Score', data: [1, 2] }]}></lr-lite-chart>
    <img hidden alt="Exported standalone score chart">
  </section>`,
};
