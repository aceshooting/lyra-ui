import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-period-picker.js';
import type { LyraPeriodLabelFormatter } from '../../lr-period-picker.js';

const meta: Meta = {
  title: 'Forms & Inputs/Period Picker',
  component: 'lr-period-picker',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-period-picker value="month:2026-11"></lr-period-picker>`,
};

export const Bounded: Story = {
  parameters: {
    docs: {
      description: {
        story:
          '`min` and `max` disable the steps and picker periods outside the data; All time resolves to the same bounds.',
      },
    },
  },
  render: () =>
    html`<lr-period-picker value="month:2026-11" min="2025-03-15" max="2026-12-31"></lr-period-picker>`,
};

export const WeekToDate: Story = {
  render: () => html`<lr-period-picker
    value="week:2026-11-30"
    first-day-of-week="mon"
    with-week-numbers
    to-date
    today="2026-12-02"
  ></lr-period-picker>`,
};

export const YearToDate: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A year to date reports 1 Jan to today. Monthly, Weekly, Daily and Custom range open on the period holding that reported end, so Custom range starts as an applicable 1 Jan to today range.',
      },
    },
  },
  render: () => html`<lr-period-picker
    value="year:2026"
    granularities="year month custom"
    to-date
    today="2026-11-20"
    max="2026-11-20"
  ></lr-period-picker>`,
};

export const LocalizedCustomDates: Story = {
  render: () => html`<lr-period-picker
    locale="en-GB"
    value="custom:2026-03-01/2026-03-10"
    .strings=${{ rangeStart: 'From', rangeEnd: 'To', periodPickerCustom: 'Choose a custom reporting period' }}
    style="--lr-period-picker-popup-max-inline-size: 38rem"
  ></lr-period-picker>`,
};

export const SubsetAndCustomRange: Story = {
  render: () =>
    html`<lr-period-picker granularities="month custom all" .strings=${{ rangeStart: 'From', rangeEnd: 'To' }} value="custom:2026-01-05/2026-03-01"></lr-period-picker>`,
};

const quarterLabel: LyraPeriodLabelFormatter = (period, defaultLabel) =>
  period.granularity === 'month' ? `${defaultLabel} (Q${Math.ceil(Number(period.start?.slice(5, 7)) / 3)})` : defaultLabel;

export const FormattedLabel: Story = {
  render: () => html`<lr-period-picker value="month:2026-11" .formatLabel=${quarterLabel}></lr-period-picker>`,
};

export const RightToLeft: Story = {
  render: () => html`<div dir="rtl" lang="ar"><lr-period-picker value="month:2026-11"></lr-period-picker></div>`,
};

export const Narrow: Story = {
  render: () => html`<div style="inline-size: 320px">
    <lr-period-picker value="custom:2026-01-05/2026-03-01"></lr-period-picker>
  </div>`,
};


export const WithoutSteps: Story = {
  render: () => html`<lr-period-picker without-steps value="month:2026-11"></lr-period-picker>`,
};

export const CompactToolbar: Story = {
  render: () => html`<div style="inline-size: 320px">
    <lr-period-picker
      value="custom:2026-01-05/2026-03-01"
      style="--lr-period-picker-trigger-font-size: 0.8rem; --lr-period-picker-trigger-font-weight: 500; --lr-period-picker-control-min-block-size: 2rem; --lr-period-picker-label-white-space: normal; --lr-period-picker-label-line-height: 1.2"
    ></lr-period-picker>
  </div>`,
};
