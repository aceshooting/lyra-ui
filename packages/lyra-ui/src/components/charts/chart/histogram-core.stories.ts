import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-histogram-core.js';

const meta: Meta = {
  title: 'Charts/HistogramCore',
  component: 'lr-histogram-core',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'The builtin-only variant of `lr-histogram`. It bins values with the same rules and ' +
          'always renders through the SVG `lr-lite-chart`, so importing it never pulls in the ' +
          'Chart.js chart wrapper. Use it when every histogram on a page would set `renderer="builtin"`.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-histogram-core bins="6" height="16rem" style="inline-size: 22rem" x-label="Response time (ms)" y-label="Requests"
      .values=${[2, 4, 4, 5, 6, 6, 6, 7, 8, 9, 9, 10, 11, 12, 12, 13, 15]}></lr-histogram-core>
  `,
};

export const FixedEdgesAndZones: Story = {
  render: () => html`
    <lr-histogram-core rounded-bars with-data-table label="Light readings" x-label="Illuminance (lux)" y-label="Readings"
      .binEdges=${[0, 20, 60, 100]}
      .binLabelFormatter=${(lower: number, upper: number, inclusive: boolean, index: number) =>
        `${index + 1}: ${lower}–${upper}${inclusive ? ' (incl.)' : ''}`}
      .values=${[1, 5, 12, 25, 33, 41, 58, 61, 77, 99, 100]}
      .zones=${[{ from: 0, color: 'steelblue' }, { from: 60, color: 'darkorange' }]}></lr-histogram-core>
  `,
};

export const StackedCategories: Story = {
  render: () => html`
    <lr-histogram-core bins="3" x-label="Score" y-label="Responses" legend-position="end"
      .categoryColors=${[['Morning', 'steelblue'], ['Afternoon', 'darkorange']]}
      .samples=${[{ value: 0, category: 'Morning' }, { value: 6, category: 'Morning' },
        { value: 4, category: 'Afternoon' }, { value: 6, category: 'Afternoon' }]}></lr-histogram-core>
  `,
};

export const PreparedDistribution: Story = {
  render: () => html`
    <lr-histogram-core with-data-table height="16rem" series-label="Observations"
      .distribution=${{ revision: 'overview', counts: { sourceCount: 1000000, validCount: 999999, invalidCount: 1 }, domain: { min: 0, max: 9 }, edges: [2, 5, 7], binCounts: [300000, 300000], belowCount: 200000, aboveCount: 199999 }}
    ></lr-histogram-core>
  `,
};

/** Narrow allocation, right-to-left reading order and a long series label. */
export const NarrowRtl: Story = {
  name: 'Narrow (320px), RTL',
  render: () => html`
    <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-histogram-core bins="4" legend-position="auto" series-label="Requests grouped by end-to-end completion time"
        .values=${[2, 4, 4, 5, 6, 6, 7, 9, 12, 15]}></lr-histogram-core>
    </div>
  `,
};
