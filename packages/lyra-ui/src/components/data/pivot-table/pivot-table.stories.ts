import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraPivotConfigDetail, LyraPivotField, LyraPivotMeasure, LyraPivotTable } from './pivot-table.class.js';
import '../../lr-pivot-table.js';
import '../../lr-copy-button.js';

const meta: Meta = {
  title: 'Data Display/Pivot Table',
  component: 'lr-pivot-table',
  tags: ['autodocs'],
};

export default meta;

const fields: LyraPivotField[] = [
  { id: 'region', label: 'Region' },
  { id: 'country', label: 'Country' },
  { id: 'year', label: 'Year', type: 'number' },
  { id: 'quarter', label: 'Quarter' },
  { id: 'product', label: 'Product' },
  { id: 'revenue', label: 'Revenue', type: 'number' },
  { id: 'units', label: 'Units', type: 'number' },
];

const countries = [
  ['Europe', 'France'], ['Europe', 'Germany'], ['Europe', 'Norway'],
  ['Americas', 'Brazil'], ['Americas', 'Canada'], ['Asia', 'Japan'], ['Asia', 'India'],
] as const;
const products = ['Sensors', 'Gateways', 'Licenses'];
const sales = countries.flatMap(([region, country], c) => [2024, 2025].flatMap((year) =>
  ['Q1', 'Q2', 'Q3', 'Q4'].flatMap((quarter, q) => products.map((product, p) => ({
    region, country, year, quarter, product,
    revenue: ((c + 3) * (q + 2) * (p + 1) * 137) % 9000 + 500,
    units: ((c + 1) * (q + 5) * (p + 2)) % 90 + 3,
  })))));

const revenue: LyraPivotMeasure = { id: 'revenue', field: 'revenue', aggregation: 'sum', format: { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 } };
const units: LyraPivotMeasure = { id: 'units', field: 'units', aggregation: 'avg', label: 'Average units' };

export const Default: StoryObj = {
  render: () => html`<lr-pivot-table label="Revenue by region and year" .data=${sales} .fields=${fields}
    .rows=${['region', 'country']} .columns=${['year']} .measures=${[revenue]}></lr-pivot-table>`,
};

export const SubtotalsAndMeasures: StoryObj = {
  render: () => html`<lr-pivot-table label="Revenue and units" .data=${sales} .fields=${fields}
    .rows=${['region', 'country']} .columns=${['year', 'quarter']} .measures=${[revenue, units]}
    .sort=${{ measure: 'revenue', direction: 'desc' }}></lr-pivot-table>`,
};

/** The field builder: drag chips, or use Control/Command with the arrow keys. */
export const WithBuilder: StoryObj = {
  render: () => html`<lr-pivot-table with-builder label="Sales explorer" .data=${sales} .fields=${fields}
    .rows=${['region']} .columns=${['year']} .measures=${[revenue]}></lr-pivot-table>`,
};

/** The host persists each layout change itself: the request is held, then applied once saved. */
export const HostControlled: StoryObj = {
  render: () => {
    const onRequest = (event: CustomEvent<LyraPivotConfigDetail>): void => {
      event.preventDefault();
      const table = event.currentTarget as LyraPivotTable;
      const { rows, columns, measures } = event.detail;
      setTimeout(() => {
        table.rows = rows;
        table.columns = columns;
        table.measures = measures;
      }, 300);
    };
    return html`<lr-pivot-table with-builder label="Saved layout" .data=${sales} .fields=${fields}
      .rows=${['product']} .measures=${[revenue]} @lr-pivot-config-request=${onRequest}></lr-pivot-table>`;
  },
};

/** A copy control composed by the host: the table supplies the TSV. */
export const CopyAndExport: StoryObj = {
  render: () => html`<div style="display: grid; gap: var(--lr-space-s)">
    <lr-copy-button copy-label="Copy table"
      .valueProvider=${() => document.querySelector<LyraPivotTable>('#export-table')!.exportData('tsv')}></lr-copy-button>
    <lr-pivot-table id="export-table" label="Units by product" .data=${sales} .fields=${fields}
      .rows=${['product']} .columns=${['region']} .measures=${[{ id: 'u', field: 'units', aggregation: 'sum' }]}></lr-pivot-table>
  </div>`,
};

export const CappedAndScrolling: StoryObj = {
  render: () => html`<lr-pivot-table label="Capped" max-rendered-rows="6" max-rendered-columns="6"
    style="--lr-pivot-table-max-block-size: 16rem" .data=${sales} .fields=${fields}
    .rows=${['country', 'product']} .columns=${['year', 'quarter']} .measures=${[revenue]}></lr-pivot-table>`,
};

export const RightToLeft: StoryObj = {
  render: () => html`<div dir="rtl" lang="ar"><lr-pivot-table with-builder label="Sales" .data=${sales} .fields=${fields}
    .rows=${['region', 'country']} .columns=${['year']} .measures=${[revenue]}></lr-pivot-table></div>`,
};

export const Narrow: StoryObj = {
  render: () => html`<div style="inline-size: 320px">
    <lr-pivot-table with-builder label="Narrow" .data=${sales} .fields=${fields}
      .rows=${['region', 'country']} .columns=${['year', 'quarter']} .measures=${[revenue, units]}></lr-pivot-table>
  </div>`,
};

export const Empty: StoryObj = {
  render: () => html`<lr-pivot-table label="No data" .fields=${fields} .rows=${['region']}></lr-pivot-table>`,
};
