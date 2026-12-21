import { html } from 'lit';
import type { Meta, StoryObj } from '@storybook/web-components-vite';
import '../../lr-time-strip.js';
import type { TimeStripPositionFormatter } from './time-strip.class.js';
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

/** `without-legend` omits the kind legend when the application explains the periods itself. */
export const WithoutLegend: Story = {
  render: () => html`
    <lr-time-strip label="Equipment activity" max="25" without-legend .segments=${segments} .kinds=${kinds()}></lr-time-strip>
  `,
};

export const ShortDay: Story = {
  render: () => renderStrip(23),
};

export const AutumnClockChange: Story = {
  render: () => {
    // At 02:00 the clock returns to 01:00 in New York. Elapsed hours keep the two instants distinct.
    const midnight = Date.parse('2026-11-01T00:00:00-04:00');
    const clock = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', timeZoneName: 'shortOffset',
    });
    return html`<lr-time-strip min="0" max="25" label="Overnight operations"
      .kinds=${kinds()}
      .segments=${[{ start: 0, end: 6, kind: 'active', label: 'Night shift', shortLabel: '+1:12' },
        { start: 7, end: 16, kind: 'standby', label: 'Day shift' }]}
      band-placement="top" band-label="Off hours"
      .bands=${[{ start: 0, end: 7 }, { start: 23, end: 25 }]}
      .marks=${[{ value: 2, label: 'Clock change' }]}
      .ticks=${[0, 7, 13, 19, 25].map(value => ({ value, label: String(value) }))}
      .positionFormatter=${(hours: number) => clock.format(midnight + hours * 3_600_000)}
    ></lr-time-strip>`;
  },
};

export const NarrowRightToLeft: Story = {
  render: () => html`
    <div dir="rtl" style="inline-size: 320px; max-inline-size: 100%">${renderStrip(25, true)}</div>
  `,
};

export const WholeDayIntervals: Story = {
  render: () => {
    const format = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short' });
    const day = Date.UTC(2026, 6, 1);
    const position: TimeStripPositionFormatter = (value, role) =>
      format.format(day + (value - (role === 'end' ? 1 : 0)) * 86_400_000);
    const periods = [
      { start: 0, end: 4, kind: 'service', label: 'Scheduled service' },
      { start: 5, end: 9, kind: 'service', label: 'Follow-up service' },
    ];
    return html`
      <lr-time-strip min="0" max="9" label="Service dates"
        .segments=${periods} .positionFormatter=${position}
        .ticks=${[{ value: 0, label: '1 Jul' }, { value: 9, label: '10 Jul' }]}></lr-time-strip>
      <lr-time-strip min="0" max="9" label="Service dates with a visually hidden table" table="hidden"
        .segments=${periods} .positionFormatter=${position}></lr-time-strip>
    `;
  },
};

export const CrowdedTicks: Story = {
  render: () => html`
    <div style="inline-size: var(--lr-size-15rem, 15rem); max-inline-size: 100%; overflow: hidden;">
      <lr-time-strip min="0" max="100" label="Equipment service"
        .segments=${[{ start: 5, end: 70, kind: 'active' }]}
        .ticks=${[{ value: 0, label: 'Service began' }, { value: 45, label: 'Scheduled inspection' },
          { value: 58, label: 'Inspection completed' }, { value: 100, label: 'Service ended' }]}
      ></lr-time-strip>
    </div>
  `,
};

export const PackedIntervals: Story = {
  render: () => html`
    <lr-time-strip min="0" max="120" label="Room reservations" lane-mode="pack" mark-label-placement="top"
      .kinds=${[{ kind: 'workshop', label: 'Workshop' }, { kind: 'service', label: 'Service' }]}
      .segments=${[
        { start: 5, end: 70, kind: 'workshop', label: 'Printing workshop' },
        { start: 20, end: 55, kind: 'service', label: 'Equipment delivery' },
        { start: 60, end: 90, kind: 'service', label: 'Equipment testing' },
        { start: 95, end: 115, kind: 'workshop', label: 'Open studio' },
      ]}
      .annotations=${[{ start: 5, end: 90, label: 'Room reserved' }]}
      .marks=${[{ value: 20, label: 'Delivery' }, { value: 30 }, { value: 120, label: 'Closing' }]}
      .ticks=${[0, 60, 120].map(value => ({ value, label: String(value) }))}
      .positionFormatter=${(minutes: number) => `${minutes} min`}
    ></lr-time-strip>
  `,
};

export const SegmentFinishes: Story = {
  parameters: {
    docs: {
      description: {
        story: 'The pale fill has a thin contrasting edge. The patterned segment includes a labeled legend swatch. Enable forced colors in your browser to see the hatch rendered with system colors.',
      },
    },
  },
  render: () => {
    const paleFill = `color-mix(in srgb, ${storyColor('chart1')} 15%, ${storyColor('surface')})`;
    return html`
      <lr-time-strip label="Equipment service"
        .kinds=${[{ kind: 'service', label: 'Service', color: paleFill, edgeColor: storyColor('chart1') }]}
        .segments=${[
          { start: 0, end: 45, kind: 'service', label: 'Scheduled service' },
          { start: 55, end: 100, kind: 'service', label: 'Service extension',
            hatch: { label: 'Extension', color: storyColor('chart1') } },
        ]}
      ></lr-time-strip>
    `;
  },
};

export const Empty: Story = {
  render: () => html`<lr-time-strip label="Equipment activity"></lr-time-strip>`,
};

export const EmptyAxis: Story = {
  render: () => html`<lr-time-strip label="Equipment activity" summary="No activity recorded"
    min="0" max="24" with-empty-axis
    .ticks=${[{ value: 0, label: '00:00' }, { value: 12, label: '12:00' }, { value: 24, label: '24:00' }]}
  ></lr-time-strip>`,
};

export const CenteredDurationLabels: Story = {
  render: () => html`
    <lr-time-strip max="60" label="Studio schedule" style="--lr-time-strip-label-justify: center"
      .kinds=${kinds()}
      .segments=${[{ start: 0, end: 35, kind: 'active', shortLabel: '35 min' },
        { start: 40, end: 60, kind: 'unknown' }]}
      .annotations=${[{ start: 40, end: 60, label: 'On hold' }]}
    ></lr-time-strip>
  `,
};
