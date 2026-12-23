import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-waterfall-chart.js';
import type { LyraWaterfallStep } from './waterfall-chart-model.js';

const meta: Meta = {
  title: 'Data Display/Waterfall Chart',
  component: 'lr-waterfall-chart',
  tags: ['autodocs'],
};

export default meta;

const PNL_STEPS: readonly LyraWaterfallStep[] = [
  { id: 'opening', label: 'Opening ARR', value: 1200, kind: 'total', note: 'Q1 starting recurring base' },
  { id: 'new-biz', label: 'New logos', value: 420, note: '28 enterprise deals' },
  { id: 'expansion', label: 'Expansion', value: 190, note: 'Seat upgrades' },
  { id: 'gross', label: 'Gross ARR', value: 1810, kind: 'subtotal' },
  { id: 'contraction', label: 'Contraction', value: -110 },
  { id: 'churn', label: 'Churn', value: -165 },
  { id: 'ending', label: 'Ending ARR', value: 1535, kind: 'total', note: '+27.9% net growth' },
];

const SHAP_STEPS: readonly LyraWaterfallStep[] = [
  { id: 'base', label: 'Base score', value: 0.42, kind: 'subtotal' },
  { id: 'tenure', label: 'Account tenure', value: 0.24 },
  { id: 'usage', label: 'Weekly active seats', value: 0.19 },
  { id: 'tickets', label: 'Open escalations', value: -0.31 },
  { id: 'latency', label: 'API p99 latency', value: -0.12 },
  { id: 'prediction', label: 'Final prediction', value: 0.42, kind: 'total' },
];

export const Default: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      label="Quarterly ARR bridge"
      .steps=${PNL_STEPS}
      style="max-inline-size: 46rem"
    ></lr-waterfall-chart>
  `,
};

export const Horizontal: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      orientation="horizontal"
      label="SHAP feature attribution"
      .steps=${SHAP_STEPS}
      .formatValue=${(value: number) => `${value > 0 ? '+' : ''}${value.toFixed(2)}`}
      style="max-inline-size: 42rem"
    ></lr-waterfall-chart>
  `,
};

export const ZeroCrossingVariance: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      label="Net cash variance crossing zero"
      .steps=${[
        { id: 'start', label: 'Opening cash', value: 180, kind: 'total' },
        { id: 'capex', label: 'Equipment purchase', value: -320 },
        { id: 'rebate', label: 'Vendor rebate', value: 75 },
        { id: 'sub', label: 'Mid-quarter', value: -65, kind: 'subtotal' },
        { id: 'inflow', label: 'Customer receipts', value: 210 },
        { id: 'net', label: 'Closing cash', value: 145, kind: 'total' },
      ]}
      style="max-inline-size: 44rem"
    ></lr-waterfall-chart>
  `,
};

export const WithDataTable: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      label="ARR bridge with visible table"
      show-table
      selected-id="expansion"
      .steps=${PNL_STEPS}
      style="max-inline-size: 46rem"
    ></lr-waterfall-chart>
  `,
};

export const CustomCurrencyFormatter: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      label="Budget attribution ($K)"
      .steps=${[
        { id: 'q1', label: 'Budget', value: 500, kind: 'total' },
        { id: 'cloud', label: 'Cloud compute', value: -140, color: 'var(--lr-color-warning)' },
        { id: 'credits', label: 'Reserved credits', value: 65 },
        { id: 'hiring', label: 'Engineering', value: -210 },
        { id: 'rem', label: 'Remaining', value: 215, kind: 'total' },
      ]}
      .formatValue=${(value: number, step?: LyraWaterfallStep) => {
        const prefix = step?.kind === 'delta' && value > 0 ? '+' : '';
        return `${prefix}$${value.toLocaleString('en-US')}K`;
      }}
      style="max-inline-size: 42rem"
    ></lr-waterfall-chart>
  `,
};

export const MinimalBarsOnly: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      label="Minimal waterfall without connectors or value labels"
      show-connectors="false"
      show-values="false"
      .steps=${PNL_STEPS}
      style="max-inline-size: 42rem"
    ></lr-waterfall-chart>
  `,
};

export const Narrow320: StoryObj = {
  render: () => html`
    <lr-waterfall-chart
      label="Revenue bridge in a 320px sidebar"
      style="inline-size: 320px; max-inline-size: 100%"
      .steps=${PNL_STEPS}
    ></lr-waterfall-chart>
  `,
};

export const LocalizedAndRtl: StoryObj = {
  render: () => html`
    <div style="display: grid; gap: 2rem; max-inline-size: 44rem">
      <lr-waterfall-chart
        locale="de-DE"
        label="Umsatzbrücke"
        .steps=${[
          { label: 'Start', value: 1200.5, kind: 'total' },
          { label: 'Wachstum', value: 340.25 },
          { label: 'Abwanderung', value: -185.75 },
          { label: 'Gesamt', value: 1355, kind: 'total' },
        ]}
      ></lr-waterfall-chart>
      <lr-waterfall-chart
        dir="rtl"
        locale="ar"
        label="جسر الإيرادات"
        .steps=${[
          { label: 'الرصيد الافتتاحي', value: 1200, kind: 'total' },
          { label: 'مبيعات جديدة', value: 420 },
          { label: 'تراجع', value: -165 },
          { label: 'الإجمالي', value: 1455, kind: 'total' },
        ]}
      ></lr-waterfall-chart>
    </div>
  `,
};

export const EmptyState: StoryObj = {
  render: () => html`
    <div style="display: grid; gap: 1.5rem; max-inline-size: 36rem">
      <lr-waterfall-chart label="Empty waterfall"></lr-waterfall-chart>
      <lr-waterfall-chart
        label="Custom empty copy"
        empty-label="Add variance steps to inspect cumulative bridge changes."
      ></lr-waterfall-chart>
    </div>
  `,
};
