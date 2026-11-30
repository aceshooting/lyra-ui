import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-time-strip.js';
import { storyColor } from '../../../../../../.storybook/theme-contract.js';

const meta: Meta = {
  title: 'Time Strip',
  component: 'lr-time-strip',
  tags: ['autodocs'],
};

export default meta;
type Story = StoryObj;

const segments = [
  { start: 0, end: 4, kind: 'active', label: 'Night operation' },
  { start: 5, end: 8, kind: 'standby', label: 'Morning standby' },
  { start: 8, end: 11, kind: 'unknown', label: 'Telemetry interrupted' },
  { start: 13, end: 22, kind: 'active', label: 'Afternoon operation' },
  { start: 22, end: 25, kind: 'standby', label: 'Evening standby' },
];

const kinds = () => [
  { kind: 'active', label: 'Operating', color: storyColor('chart1') },
  { kind: 'standby', label: 'Standby', color: storyColor('chart2'), height: 0.45, style: 'outline' },
  { kind: 'unknown', label: 'No telemetry', color: storyColor('chart3'), style: 'pattern' },
];

const edges = [{ start: 13, end: 15, label: '+1:12' }];

function renderStrip(max: number, longLabels = false) {
  return html`
    <lr-time-strip
      label="Equipment activity"
      min="0"
      .max=${max}
      .segments=${segments}
      .kinds=${longLabels ? kinds().map(kind => ({
        ...kind, label: `${kind.label} during the monitored period`,
      })) : kinds()}
      .edges=${edges}
      .ticks=${[{ value: 0, label: 'Start' }, { value: 12, label: 'Midday' }, { value: max, label: 'End' }]}
    ></lr-time-strip>
  `;
}

export const Default: Story = {
  render: () => renderStrip(25),
};

export const ShortDay: Story = {
  render: () => renderStrip(23),
};

export const NarrowRightToLeft: Story = {
  render: () => html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%">${renderStrip(25, true)}</div>
  `,
};

export const Empty: Story = {
  render: () => html`<lr-time-strip label="Equipment activity"></lr-time-strip>`,
};
