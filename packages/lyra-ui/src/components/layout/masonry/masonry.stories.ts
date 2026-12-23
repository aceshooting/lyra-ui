import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-masonry.js';

const SAMPLE_ITEMS = [
  { title: 'Solar Array Overview', body: 'Peak output reached 4.2 MW across sector north.', lines: 1 },
  {
    title: 'Inverter Diagnostics',
    body: 'Thermal telemetry stayed well within nominal operating envelopes during midday peak load. Automated balancing shifted 14% of reactive demand to bay B without manual intervention.',
    lines: 4,
  },
  { title: 'Grid Frequency', body: '50.01 Hz nominal across all three interconnects.', lines: 2 },
  {
    title: 'Maintenance Log',
    body: 'Scheduled panel inspection completed for rows 1 through 18. Optical sensors calibrated and dust accumulation cleared.',
    lines: 3,
  },
  { title: 'Storage Reserve', body: '87% state of charge.', lines: 1 },
  {
    title: 'Weather Forecast',
    body: 'Clear sky index predicted above 0.92 through 17:00 local time, followed by light coastal cloud cover after sunset. Overnight wind generation expected to offset evening draw.',
    lines: 4,
  },
  { title: 'Substation Telemetry', body: 'Bus voltage steady at 33.1 kV.', lines: 1 },
  {
    title: 'Dispatch Summary',
    body: 'Day-ahead schedule cleared at 99.4% accuracy with zero curtailment intervals recorded.',
    lines: 2,
  },
];

function renderCards() {
  return SAMPLE_ITEMS.map(
    (item) => html`
      <article
        style="padding: var(--lr-space-m); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); background: var(--lr-color-surface);"
      >
        <h3 style="margin: 0 0 var(--lr-space-xs); font-size: var(--lr-font-size-m);">${item.title}</h3>
        <p style="margin: 0; color: var(--lr-color-text-quiet); font-size: var(--lr-font-size-sm);">${item.body}</p>
      </article>
    `,
  );
}

const meta: Meta = {
  title: 'Layout/Masonry',
  component: 'lr-masonry',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Responsive auto-column masonry (`columns="auto"`, `min-column-width="240"`) placing variable-height cards shortest-column-first.',
      },
    },
  },
  render: () => html`
    <lr-masonry label="Operations overview">
      ${renderCards()}
    </lr-masonry>
  `,
};

export const FixedColumns: Story = {
  parameters: {
    docs: {
      description: {
        story: 'Pins a fixed 3-column grid regardless of container width.',
      },
    },
  },
  render: () => html`
    <lr-masonry columns="3" gap="var(--lr-space-l)" label="Three-column gallery">
      ${renderCards()}
    </lr-masonry>
  `,
};

export const BalancedVsSequential: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Compare shortest-column-first (`packing="balanced"`) with strict DOM round-robin order (`packing="sequential"`).',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-xl);">
      <section>
        <h2 style="margin: 0 0 var(--lr-space-s); font-size: var(--lr-font-size-lg);">Balanced (default)</h2>
        <lr-masonry columns="3" packing="balanced">
          ${renderCards()}
        </lr-masonry>
      </section>
      <section>
        <h2 style="margin: 0 0 var(--lr-space-s); font-size: var(--lr-font-size-lg);">Sequential</h2>
        <lr-masonry columns="3" packing="sequential">
          ${renderCards()}
        </lr-masonry>
      </section>
    </div>
  `,
};

export const NarrowContainer: Story = {
  name: 'Narrow container LTR/RTL (320px)',
  parameters: {
    docs: {
      description: {
        story:
          'At 320px, auto columns collapse cleanly to a single column and wrap long unbroken tokens in both LTR and RTL.',
      },
    },
  },
  render: () => html`
    <div style="display: grid; gap: var(--lr-space-l);">
      ${(['ltr', 'rtl'] as const).map(
        (direction) => html`
          <div dir=${direction} style="inline-size: 320px; max-inline-size: 100%;">
            <lr-masonry label=${direction === 'rtl' ? 'بطاقات مرنة' : 'Narrow masonry'}>
              <article
                style="padding: var(--lr-space-m); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); background: var(--lr-color-surface);"
              >
                ${direction === 'rtl'
                  ? 'بطاقةمرنةطويلةجداًبدونأيفرصةللفصلالتلقائيداخلمساحةضيقة'
                  : 'InternationalizedMasonryCardHeadingWithoutAnyNaturalBreakOpportunity'}
              </article>
              <article
                style="padding: var(--lr-space-m); border: var(--lr-border-width-thin) solid var(--lr-color-border); border-radius: var(--lr-radius); background: var(--lr-color-surface);"
              >
                ${direction === 'rtl' ? 'بطاقة ثانية في العمود' : 'Second stacked card'}
              </article>
            </lr-masonry>
          </div>
        `,
      )}
    </div>
  `,
};
