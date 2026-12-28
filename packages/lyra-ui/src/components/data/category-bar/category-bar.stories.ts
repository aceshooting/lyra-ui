import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraCategoryBarValueFormatter } from './category-bar.class.js';
import '../../lr-category-bar.js';

const meta: Meta = {
  title: 'Data Display/Category Bar',
  component: 'lr-category-bar',
  tags: ['autodocs'],
};

export default meta;

export const Default: StoryObj = {
  render: () => html`<lr-category-bar
    label="Credit score"
    marker="72"
    with-labels
    .values=${[40, 30, 20, 10]}
    .variants=${['danger', 'warning', 'brand', 'success']}
    style="max-inline-size: 28rem"
  ></lr-category-bar>`,
};

/** Without a marker the group lists every range; without variants the chart palette applies. */
export const RangesOnly: StoryObj = {
  render: () => html`<lr-category-bar label="Response time budget" .values=${[200, 300, 500]} with-labels style="max-inline-size: 28rem"></lr-category-bar>`,
};

/** At 320px every boundary value shows; below 20rem, as in the second bar, only the two end values do. */
export const Narrow320: StoryObj = {
  render: () => html`${['320px', '17rem'].map((size) => html`<lr-category-bar
    label=${`Credit score at ${size}`}
    marker="55"
    with-labels
    .values=${[10, 20, 30, 40]}
    style=${`inline-size: ${size}; max-inline-size: 100%; margin-block-end: var(--lr-space-l)`}
  ></lr-category-bar>`)}`,
};

export const RightToLeft: StoryObj = {
  render: () => html`<div dir="rtl" lang="ar" style="max-inline-size: 28rem">
    <lr-category-bar label="Credit score" marker="72" with-labels .values=${[40, 30, 30]} .variants=${['danger', 'warning', 'success']}></lr-category-bar>
  </div>`,
};

export const NarrowRanges: StoryObj = {
  render: () => html`<lr-category-bar
    label="Credit score"
    marker="80.5"
    .values=${[80, ...Array<number>(20).fill(1)]}
    style="inline-size: 320px; max-inline-size: 100%"
  ></lr-category-bar>`,
};

/** A host-only `valueFormatter` supplies caller-owned text: hours shown as h:mm. */
export const CustomValueFormatter: StoryObj = {
  render: () => html`<lr-category-bar
    label="Shift length"
    marker="10.5667"
    with-labels
    .values=${[8, 2, 2]}
    .variants=${['success', 'warning', 'danger']}
    .valueFormatter=${(hours: number) => `${Math.floor(hours)}:${String(Math.round((hours % 1) * 60)).padStart(2, '0')}`}
    style="max-inline-size: 28rem"
  ></lr-category-bar>`,
};

/** Whole-number score ranges use an inclusive last score in their accessible description. */
export const InclusiveRangeDescriptions: StoryObj = {
  render: () => {
    const format: LyraCategoryBarValueFormatter = (score, role) => String(role === 'end' ? score - 1 : score);
    return html`<lr-category-bar
      label="Score bands"
      marker="40"
      with-labels
      .values=${[40, 30, 30]}
      .variants=${['danger', 'warning', 'success']}
      .valueFormatter=${format}
      style="max-inline-size: 28rem"
    ></lr-category-bar>`;
  },
};

export const ComparisonMarkers: StoryObj = {
  render: () => html`<lr-category-bar label="Service response time" min="100" with-labels
    .values=${[20, 40, 20]} .variants=${['neutral', 'success', 'neutral']}
    .markers=${[{ value: 128, label: 'Estimate' }, { value: 166, label: 'Measured', variant: 'warning' }]}
    .valueFormatter=${(value: number) => `${value} ms`}></lr-category-bar>`,
};
