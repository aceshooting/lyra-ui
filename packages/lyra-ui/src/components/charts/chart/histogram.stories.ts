import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';

const meta: Meta = {
  title: 'Charts/Histogram',
  component: 'lr-histogram',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  parameters: { docs: { description: { story: 'appendSamples keeps the newest finite samples in its bounded rolling window. Invalid-heavy batches finish in chunks and queued calls retain append order; assigning values or disconnecting cancels unfinished work.' } } },
  render: () => html`
    <lr-histogram
      bins="6"
      height="16rem"
      style="width: 22rem"
      .values=${[2, 4, 4, 5, 6, 6, 6, 7, 8, 9, 9, 10, 11, 12, 12, 13, 15]}
    ></lr-histogram>
  `,
};

/** Narrow-allocation and long-content evidence for histograms embedded in compact panels. */
export const NarrowLongContent: Story = {
  name: 'Narrow (320px) with long content',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-histogram
        aria-label="Distribution of end-to-end request completion times"
        series-label="Requests grouped by end-to-end completion time"
        bins="6"
        height="16rem"
        .values=${[2, 4, 4, 5, 6, 6, 6, 7, 8, 9, 9, 10, 11, 12, 12, 13, 15]}
      ></lr-histogram>
    </div>
  `,
};

/** A host can prepare these exact counts in chunks with prepareLyraHistogram. */
export const PreparedDistribution: Story = {
  parameters: { docs: { description: { story: 'A whole-source distribution retains exact bin counts while reporting below/above-range and invalid observations separately. The plot, accessible table and CSV contain only the displayed bins. Clearing distribution restores the raw values route.' } } },
  render: () => html`
    <lr-histogram with-data-table height="16rem" series-label="Observations"
      .distribution=${{ revision: 'overview', counts: { sourceCount: 1000000, validCount: 999999, invalidCount: 1 }, domain: { min: 0, max: 9 }, edges: [2,5,7], binCounts: [300000,300000], belowCount: 200000, aboveCount: 199999 }}
    ></lr-histogram>
  `,
};

export const BuiltinDataTable: Story = {
  render: () => html`
    <lr-histogram renderer="builtin" data-table-toggle bins="2" label="Response time"
      .values=${[1, 2, 3, 5]}>
      <table slot="data-table">
        <caption>Exact response counts</caption>
        <thead><tr><th scope="col">Response time (ms)</th><th scope="col">Count</th></tr></thead>
        <tbody>
          <tr><th scope="row">1 to under 3</th><td>2</td></tr>
          <tr><th scope="row">3 to 5</th><td>2</td></tr>
        </tbody>
      </table>
    </lr-histogram>
  `,
};

export const BuiltinZones: Story = {
  render: () => html`<lr-histogram renderer="builtin" bins="5" x-label="Response time (ms)" y-label="Requests"
    .values=${[0, 10, 10, 20, 25, 30, 35, 40, 50]}
    .zones=${[{ from: 0, color: 'steelblue' }, { from: 30, color: 'darkorange' }]}></lr-histogram>`,
};

export const StackedCategories: Story = {
  render: () => html`<lr-histogram renderer="builtin" bins="3" x-label="Score" y-label="Responses" with-data-table
    .samples=${[{ value: 0, category: 'Morning' }, { value: 6, category: 'Morning' },
      { value: 4, category: 'Afternoon' }, { value: 6, category: 'Afternoon' }]}></lr-histogram>`,
};

export const FixedCategoryThresholds: Story = {
  render: () => html`<lr-histogram renderer="builtin" rounded-bars with-data-table
    label="Light readings by time of day" x-label="Illuminance (lux)" y-label="Readings"
    .binEdges=${[0, 20, 60, 100]}
    .categoryColors=${[['Morning', 'steelblue'], ['Afternoon', 'darkorange']]}
    .samples=${[{ value: 8, category: 'Morning' }, { value: 20, category: 'Morning' },
      { value: 35, category: 'Afternoon' }, { value: 60, category: 'Afternoon' }]}>
  </lr-histogram>`,
};

export const BuiltinWithoutTooltips: Story = {
  render: () => html`<lr-histogram renderer="builtin" without-tooltip with-data-table bins="3"
    label="Response-time histogram" .values=${[2, 4, 4, 8, 10]}
    .annotations=${[{ value: 3, label: 'Target count' }]}
    .valueFormatter=${(value: number) => `${value} readings`}>
  </lr-histogram>`,
};

export const FormattedBinLabels: Story = {
  render: () => html`<lr-histogram renderer="builtin" with-data-table
    label="Response-time histogram" x-label="Response time (ms)"
    .binEdges=${[0, 20, 60, 100]} .values=${[0, 5, 20, 35, 44, 60, 90, 100]}
    .binLabelFormatter=${(lower: number, upper: number, upperInclusive: boolean) =>
      `[${lower}, ${upper}${upperInclusive ? ']' : ')'}`}>
  </lr-histogram>`,
};

/** Hooks, index-aware labels and an opted-out visible distribution summary. */
export const BuiltinFillHooksWithoutLimitSummary: Story = {
  parameters: { docs: { description: { story: 'The builtin renderer paints its first six series from --fill-color-1 through --fill-color-6. without-limit-summary hides the visible distribution summary; on this renderer it stays available to assistive technology. binLabelFormatter receives the zero-based bin index as its fourth argument.' } } },
  render: () => html`<lr-histogram renderer="builtin" without-limit-summary with-data-table
    label="Invoice amounts" x-label="Amount" y-label="Invoices"
    style="--fill-color-1: var(--lr-color-brand)"
    .binLabelFormatter=${(lower: number, upper: number, upperInclusive: boolean, index: number) =>
      index === 0 ? `Under ${upper}` : `${lower} to ${upperInclusive ? '' : 'under '}${upper}`}
    .distribution=${{ revision: 'amounts', counts: { sourceCount: 1516, validCount: 1000, invalidCount: 516 },
      domain: { min: 12.345, max: 162694.978 }, edges: [0, 50000, 100000, 200000],
      binCounts: [600, 300, 100], belowCount: 0, aboveCount: 0 }}></lr-histogram>`,
};
