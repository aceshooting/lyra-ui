import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraDataViewColumn } from './data-view.class.js';
import '../../lr-data-view.js';

const meta: Meta = {
  title: 'Data Display/Data View',
  component: 'lr-data-view',
  tags: ['autodocs'],
};

export default meta;

const COLUMNS: LyraDataViewColumn[] = [
  { id: 'region', label: 'Region' },
  { id: 'revenue', label: 'Revenue' },
  { id: 'orders', label: 'Orders' },
  { id: 'margin', label: 'Margin %', additive: false },
];

const ROWS = [
  { region: 'North', revenue: 182_400, orders: 1210, margin: 12.5 },
  { region: 'South', revenue: 96_300, orders: 840, margin: -2.1 },
  { region: 'East', revenue: 143_900, orders: 990, margin: 8.4 },
  { region: 'West', revenue: 71_250, orders: 610, margin: 4.2 },
  { region: 'Central', revenue: 38_900, orders: 305, margin: 6.8 },
  { region: 'Islands', revenue: 12_300, orders: 120, margin: 3.3 },
  { region: 'Overseas', revenue: 8_900, orders: 64, margin: 1.9 },
];

export const Default: StoryObj = {
  parameters: { docs: { description: { story: 'Use the download menu for CSV or an Excel workbook (XLSX) in every view. Toggle between the table, bar and pie views. The picker lists the columns the active chart can plot; the margin column is non-additive, so the pie never offers it.' } } },
  render: () => html`<lr-data-view expandable label="Sales by region" .columns=${COLUMNS} .rows=${ROWS} style="max-inline-size: 40rem"></lr-data-view>`,
};

/** Beyond `max-slices`, the smallest regions are grouped into one localized "Others" slice. */
export const PieWithOthers: StoryObj = {
  render: () => html`<lr-data-view label="Revenue share" view="pie" max-slices="4" .columns=${COLUMNS} .rows=${ROWS}
    style="max-inline-size: 40rem"></lr-data-view>`,
};

/** Text-only data offers just the table, so no view toggles render. */
export const TableOnly: StoryObj = {
  render: () => html`<lr-data-view label="Contacts"
    .columns=${[{ id: 'name', label: 'Name' }, { id: 'email', label: 'Email' }]}
    .rows=${[{ name: 'Ada', email: 'ada@example.com' }, { name: 'Lin', email: 'lin@example.com' }]}></lr-data-view>`,
};

/** Exact 320px allocation with the picker, the toggles and a long title. */
export const Narrow320: StoryObj = {
  render: () => html`<lr-data-view label="Quarterly revenue by sales region and channel" view="bar"
    .columns=${COLUMNS} .rows=${ROWS} style="inline-size: 320px; max-inline-size: 100%"></lr-data-view>`,
};

/** Toggles, picker and chart mirror under a right-to-left ancestor. */
export const RightToLeft: StoryObj = {
  render: () => html`<div dir="rtl" lang="ar"><lr-data-view label="المبيعات حسب المنطقة" view="bar"
    .columns=${COLUMNS} .rows=${ROWS} style="max-inline-size: 40rem"></lr-data-view></div>`,
};
