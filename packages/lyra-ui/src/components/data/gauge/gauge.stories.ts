import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';

const meta: Meta = {
  title: 'Gauge',
  component: 'lr-gauge',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Radial: Story = {
  render: () => html`<lr-gauge value="72" max="100" label="CPU"></lr-gauge>`,
};

export const Linear: Story = {
  render: () => html`
    <div style="display: grid; gap: 1rem">
      <lr-gauge shape="linear" value="40" max="100" label="Disk"></lr-gauge>
      <lr-gauge shape="linear" style="inline-size: 110px" value="40" max="100" label="Disk"></lr-gauge>
      <lr-gauge shape="linear" style="inline-size: 320px" value="40" max="100" label="Disk"></lr-gauge>
    </div>
  `,
};

export const LinearReferenceMarks: Story = {
  name: 'Linear threshold ticks and targets',
  render: () => html`
    <div style="display: grid; gap: 1rem">
      <lr-gauge
        shape="linear"
        label="Days off"
        value="14"
        max="24"
        show-thresholds
        target="17"
        target-kind="floor"
        .thresholds=${[
          { at: 0, variant: 'danger' },
          { at: 12, variant: 'warning' },
          { at: 17, variant: 'success' },
        ]}
      ></lr-gauge>
      <lr-gauge
        dir="rtl"
        shape="linear"
        label="Hours"
        value="44"
        max="60"
        show-thresholds
        target="48"
        target-kind="ceiling"
        .thresholds=${[
          { at: 40, variant: 'warning' },
          { at: 50, variant: 'danger' },
        ]}
      ></lr-gauge>
    </div>
  `,
};

export const Ring: Story = {
  render: () => html`
    <div style="display: flex; gap: 2rem; align-items: center; flex-wrap: wrap">
      <lr-gauge shape="ring" value="72" max="100" label="Score"></lr-gauge>
      <lr-gauge
        shape="ring"
        value="84"
        max="100"
        label="Coverage"
        style="--lr-gauge-fill: var(--lr-color-success)"
      ></lr-gauge>
    </div>
  `,
};

export const RingWithLongLabels: Story = {
  render: () => html`
    <div style="display: flex; flex-wrap: wrap; align-items: center; gap: 1rem">
      <lr-gauge shape="ring" value="72" lang="de" label="Wärmeübertragungsleistung"
        style="inline-size: 154px"></lr-gauge>
      <lr-gauge shape="ring" value="62" lang="ar" dir="rtl" label="استهلاك الطاقة الكهرومائية"
        style="inline-size: 160px"></lr-gauge>
      <lr-gauge shape="ring" value="84" lang="de" label="Wärmeübertragungsleistung"
        style="inline-size: 260px; font-size: 24px"></lr-gauge>
    </div>
  `,
};

export const WithValueText: Story = {
  render: () => html`<lr-gauge value="72" max="100" label="Temp" .valueText=${'72°F'}></lr-gauge>`,
};

export const Uncertain: Story = {
  render: () => html`
    <div style="display: flex; gap: 1rem; align-items: center; flex-wrap: wrap">
      ${(['radial', 'ring', 'linear'] as const).map((shape) => html`
        <lr-gauge shape=${shape} label="Load" value="78" value-text="78%" uncertain
          .thresholds=${[{ at: 70, variant: 'warning' }]}></lr-gauge>
      `)}
    </div>
  `,
};

export const AuthoredRoleAndLongText: Story = {
  render: () => html`
    <lr-gauge
      role="progressbar"
      value="72"
      max="100"
      label="Deployment readiness across every production region"
      value-text="Seventy-two percent and improving"
    ></lr-gauge>
  `,
};

export const NonzeroMin: Story = {
  render: () => html`<lr-gauge value="18" min="-20" max="40" label="Outdoor Temp"></lr-gauge>`,
};

export const LabelRemoval: Story = {
  render: () => html`
    <div>
      <button type="button" @click=${(event: Event) => (event.currentTarget as HTMLElement).parentElement!.querySelectorAll('lr-gauge').forEach((gauge) => gauge.removeAttribute('label'))}>Remove labels</button>
      ${['radial', 'linear', 'ring'].map((shape) => html`<lr-gauge shape=${shape} label="CPU" value="42"></lr-gauge>`)}
    </div>
  `,
};

export const SizeTiers: Story = {
  name: 'Size tiers',
  render: () => html`
    <div style="display: flex; gap: 1rem; align-items: flex-end; flex-wrap: wrap">
      ${(['2xs', 'xs', 's', 'm', 'l', 'xl'] as const).map(
        (size) => html`<lr-gauge size=${size} value="72" max="100" label=${size}></lr-gauge>`,
      )}
      <lr-gauge size="large" value="72" max="100" label="large"></lr-gauge>
    </div>
  `,
};

export const Variant: Story = {
  render: () => html`
    <div style="display: flex; gap: 1rem; align-items: flex-end; flex-wrap: wrap">
      ${(['neutral', 'brand', 'success', 'warning', 'danger'] as const).map(
        (variant) => html`<lr-gauge variant=${variant} value="72" max="100" label=${variant}></lr-gauge>`,
      )}
    </div>
  `,
};

export const ValueThresholds: Story = {
  name: 'Value-derived thresholds',
  render: () => html`
    <div style="display: flex; gap: 2rem; align-items: flex-end; flex-wrap: wrap">
      <div style="display: flex; gap: 1rem; align-items: flex-end">
        ${[10, 75, 95].map(
          (value) => html`<lr-gauge
            value=${value}
            max="100"
            label="CPU"
            .thresholds=${[
              { at: 0, variant: 'success' },
              { at: 70, variant: 'warning' },
              { at: 90, variant: 'danger' },
            ]}
          ></lr-gauge>`,
        )}
      </div>
      <div style="display: flex; gap: 1rem; align-items: flex-end">
        ${[10, 30, 80].map(
          (value) => html`<lr-gauge
            value=${value}
            max="100"
            label="Battery"
            .thresholds=${[
              { at: 0, variant: 'danger' },
              { at: 20, variant: 'warning' },
              { at: 50, variant: 'success' },
            ]}
          ></lr-gauge>`,
        )}
      </div>
    </div>
  `,
};

export const CompactLinearMeter: Story = {
  name: 'Compact linear meter (dense row)',
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 0.375rem; max-inline-size: 16rem">
      ${[
        { label: 'Team A', value: 42 },
        { label: 'Team B', value: 84 },
        { label: 'Team C', value: 100 },
      ].map(
        (row) => html`
          <div style="display: flex; align-items: center; gap: 0.5rem">
            <span style="inline-size: 4rem">${row.label}</span>
            <lr-gauge
              shape="linear"
              size="xs"
              without-value
              value=${row.value}
              max="100"
              aria-label=${row.label}
              .thresholds=${[
                { at: 0, variant: 'neutral' },
                { at: 80, variant: 'warning' },
                { at: 100, variant: 'danger' },
              ]}
            ></lr-gauge>
            <span>${row.value}%</span>
          </div>
        `,
      )}
    </div>
  `,
};
