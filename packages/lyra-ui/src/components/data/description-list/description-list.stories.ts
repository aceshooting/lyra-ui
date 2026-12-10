import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-description-list.js';

const meta: Meta = {
  title: 'Data/Description List',
  component: 'lr-description-list',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

export const Details: Story = {
  render: () => html`
    <lr-description-list style="max-inline-size: 35rem" .items=${[
      { label: 'Location', value: 'North campus' },
      { label: 'Floor area (m²)', value: 5230 },
      { label: 'Available rooms', value: 12 },
      { label: 'Next inspection', value: '15 February' },
    ]}></lr-description-list>
  `,
};

export const ValueHints: Story = {
  render: () => html`
    <lr-description-list
      style="max-inline-size: 35rem; --lr-description-list-value-font-weight: var(--lr-font-weight-semibold)"
      .items=${[
        { label: 'Annual energy', value: '1.2 GWh', align: 'end', hint: '1,234,567 kWh' },
        { label: 'Peak load', value: '4.8 MW', align: 'end', hint: '4,812 kW at 14:05' },
        { label: 'Site', value: 'North campus' },
      ]}
    ></lr-description-list>
  `,
};

export const RichDetails: Story = {
  render: () => html`
    <lr-description-list size="s" style="inline-size: 16rem">
      <dt>Status</dt>
      <dd><strong>Ready for review</strong></dd>
      <dt>Inspection report</dt>
      <dd><a href="#report">View report</a></dd>
    </lr-description-list>
  `,
};

export const WithLeadingIconsAndSwatches: Story = {
  render: () => html`
    <lr-description-list style="max-inline-size: 35rem" .items=${[
      { label: 'Production', value: 1280, icon: 'bolt' },
      { label: 'Consumption', value: 940, swatch: 'var(--lr-color-brand-fill-loud)' },
      { label: 'Export', value: 340, swatch: 'var(--lr-color-success-fill-loud)' },
    ]}></lr-description-list>
  `,
};
