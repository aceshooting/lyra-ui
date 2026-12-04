import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraStat } from './stat.class.js';
import { narrowStoryFrames } from '../../../../../../.storybook/narrow-story.js';

const meta: Meta = {
  title: 'Stat',
  component: 'lr-stat',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Breakdown rows are copied into a frozen snapshot bounded to 10,000 entries. Reassign rows after changing the source collection.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Gallery: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Revenue" value="12.4" unit="k€" delta-percent="3.2" variant="success"></lr-stat>
      <lr-stat label="Active agents" value="17" variant="brand"></lr-stat>
      <lr-stat label="Errors" value="128" delta-percent="-5.1" variant="danger"></lr-stat>
      <lr-stat label="Pending Reviews" value="42" delta-percent="8.6" variant="warning"></lr-stat>
      <lr-stat label="Sessions" value="9,204"></lr-stat>
      <lr-stat label="Uptime" value="99.98" unit="%" caption="Last 30 days">
        <svg slot="start" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="9"></circle>
        </svg>
      </lr-stat>
      <lr-stat label="Latency" value="182" unit="ms" delta-percent="14" good-direction="down">
        <span slot="caption">Median over <strong>1,000</strong> requests</span>
      </lr-stat>
    </div>
  `,
};

/** `truncate` keeps a long value on one ellipsized line; `--lr-stat-align: center` centres the tile. */
export const TruncatedCentred: Story = {
  render: () => html`
    <lr-stat truncate label="Top customer" value="Northwind Trading Company Ltd" style="inline-size: 12rem; --lr-stat-align: center"></lr-stat>
  `,
};

export const StartAndCaptionSlots: Story = {
  name: 'Leading icons and rich captions',
  parameters: {
    docs: {
      description: {
        story:
          'Use the start slot for a leading icon and the caption slot for rich supporting text. A slotted caption takes precedence over the caption attribute.',
      },
    },
  },
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Canonical start" value="128">
        <span slot="start" aria-hidden="true">◆</span>
      </lr-stat>
      <lr-stat label="Rich caption" value="42" caption="Attribute caption">
        <span slot="start" aria-hidden="true">◇</span>
        <strong slot="caption">Last 30 days</strong>
      </lr-stat>
    </div>
  `,
};

export const RetintedVariants: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Headline variant colors are independently themeable without changing the trend-pill or shared semantic colors.',
      },
    },
  },
  render: () => html`
    <div
      class="flex flex-wrap gap-4"
      style="
        --lr-stat-value-brand-color: var(--lr-color-success);
        --lr-stat-value-success-color: var(--lr-color-brand);
        --lr-stat-value-warning-color: var(--lr-color-danger);
        --lr-stat-value-danger-color: var(--lr-color-warning);
      "
    >
      <lr-stat label="Running" value="17" variant="brand"></lr-stat>
      <lr-stat label="Passed" value="128" variant="success"></lr-stat>
      <lr-stat label="Waiting" value="42" variant="warning"></lr-stat>
      <lr-stat label="Failed" value="3" variant="danger"></lr-stat>
    </div>
  `,
};

export const SparkAndBreakdown: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Revenue" value="12.4" unit="k€" delta-percent="3.2" variant="success" caption="Last 30 days">
        <lr-sparkline slot="spark" mark="line" .values=${[4, 6, 5, 8, 7, 9, 12, 10, 13, 12.4]}></lr-sparkline>
      </lr-stat>
      <lr-stat label="Sessions" value="9,204" caption="By channel">
        <lr-sparkline slot="spark" mark="bar" .values=${[3, 5, 4, 6, 8, 7, 9]}></lr-sparkline>
      </lr-stat>
    </div>
  `,
};

export const BreakdownRows: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Sessions" value="9,204" caption="By channel"></lr-stat>
    </div>
  `,
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector('lr-stat') as LyraStat;
    el.rows = [
      { label: 'Direct', value: '64%' },
      { label: 'Referral', value: '21%' },
      { label: 'Other', value: '15%' },
    ];
  },
};

export const BreakdownRowsWithExactValue: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Usage" value="12.5K" exact-value="12,480" caption="By model, this billing cycle"
        style="--lr-stat-value-hover-color: var(--lr-color-brand)"></lr-stat>
    </div>
  `,
  play: async ({ canvasElement }) => {
    const el = canvasElement.querySelector('lr-stat') as LyraStat;
    el.rows = [
      { label: 'Sonnet tokens', value: '8.4K', exactValue: '8,412 tokens' },
      { label: 'Haiku tokens', value: '3.1K', exactValue: '3,068 tokens' },
      { label: 'Cache reads', value: '980' },
    ];
  },
};

export const Emphasis: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Revenue" value="12.4" unit="k€" delta-percent="3.2" emphasis></lr-stat>
      <lr-stat label="Errors" value="128" delta-percent="-5.1" variant="danger" emphasis></lr-stat>
    </div>
  `,
};

export const RetintedEmphasis: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The emphasis edge and neutral headline have separate hooks; the adjacent brand variant keeps its own independent value hook.',
      },
    },
  },
  render: () => html`
    <div
      class="flex flex-wrap gap-4"
      style="--lr-stat-emphasis-border-color: var(--lr-color-warning); --lr-stat-emphasis-value-color: var(--lr-color-success); --lr-stat-value-brand-color: var(--lr-color-danger)"
    >
      <lr-stat label="Emphasized" value="12.4" emphasis></lr-stat>
      <lr-stat label="Brand variant" value="17" variant="brand"></lr-stat>
    </div>
  `,
};

export const LinkedKpi: Story = {
  render: () => html`
    <lr-stat
      label="Memories"
      value="128"
      caption="Open the memory inventory"
      href="?path=/story/stat--linked-kpi"
    ></lr-stat>
  `,
};

export const ThemedLinkedKpi: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Linked-card hover and press paint use inherited component hooks. Hover and press this tile to see the independent border, shadow, and background values.',
      },
    },
  },
  render: () => html`
    <div
      style="--lr-stat-link-hover-border-color: var(--lr-color-warning); --lr-stat-link-hover-shadow: var(--lr-shadow-m); --lr-stat-link-active-border-color: var(--lr-color-danger); --lr-stat-link-active-bg: var(--lr-color-danger-quiet)"
    >
      <lr-stat
        label="Memories"
        value="128"
        caption="Hover or press this themed link"
        href="?path=/story/stat--themed-linked-kpi"
      ></lr-stat>
    </div>
  `,
};

export const LinkedKpiWithAction: Story = {
  render: () => html`
    <lr-stat
      aria-label="Open revenue details"
      label="Revenue"
      value="12.4"
      unit="k€"
      href="?path=/story/stat--linked-kpi-with-action"
    >
      <button slot="caption" type="button">Compare periods</button>
    </lr-stat>
  `,
};

export const Frame: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat label="Revenue" value="12.4" unit="k€" delta-percent="3.2" caption="Last 30 days"></lr-stat>
      <lr-stat frame="plain" label="Revenue" value="12.4" unit="k€" delta-percent="3.2" caption="Last 30 days"></lr-stat>
      <lr-stat
        frame="plain"
        label="Memories"
        value="128"
        caption="Hover or tab to me — a plain link underlines its value instead of shifting a border it no longer has"
        href="?path=/story/stat--frame"
      ></lr-stat>
    </div>
  `,
};

export const Orientation: Story = {
  render: () => html`
    <div class="flex flex-col gap-4">
      <lr-stat
        orientation="horizontal"
        label="Checks"
        value="87"
        unit="/100"
        delta-percent="4.2"
        caption="42 of 48 clean"
      ></lr-stat>
      <!-- The acceptance shape: chrome-less, single baseline row, no label box. -->
      <lr-stat frame="plain" orientation="horizontal" value="87" unit="/100" caption="42 of 48 clean"></lr-stat>
      <!-- rows/spark have no place on a text baseline: they stay stacked below the row. -->
      <lr-stat
        orientation="horizontal"
        label="Sessions"
        value="9,204"
        caption="By channel"
        .rows=${[
          { label: 'Direct', value: '64%' },
          { label: 'Referral', value: '21%' },
          { label: 'Other', value: '15%' },
        ]}
      >
        <lr-sparkline slot="spark" mark="bar" .values=${[3, 5, 4, 6, 8, 7, 9]}></lr-sparkline>
      </lr-stat>
    </div>
  `,
};

export const ExactValueSubProseCompact: Story = {
  render: () => html`
    <div class="flex flex-wrap gap-4">
      <lr-stat
        label="Revenue"
        value="$1.2K"
        exact-value="$1,204.37"
        sub="vs. last week"
        caption="Updated 2h ago"
        delta-percent="3.2"
        variant="success"
      ></lr-stat>
      <lr-stat label="Status" prose value="Waiting for the next sync…"></lr-stat>
      <lr-stat label="Sessions" value="9,204" sub="+312 today" size="s"></lr-stat>
    </div>
  `,
};

export const NarrowLongContent: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Paired LTR/RTL allocations at the default 20rem (320px) contract with long localized and unbroken content.',
      },
    },
  },
  render: () =>
    narrowStoryFrames((direction) => {
      const rtl = direction === 'rtl';
      return html`
        <lr-stat
          orientation="horizontal"
          label=${rtl
            ? 'إجمالي عمليات التحقق المكتملة لهذا الإصدار'
            : 'Gesamte abgeschlossene Prüfungen dieser Version'}
          value="987654321"
          unit=${rtl ? 'عملية' : 'Prüfungen'}
          caption=${rtl
            ? 'مرجعغيرقابلللالتفافللتأكدمنبقاءالمحتوىداخلالمساحة'
            : 'NichtUmbrechbareReferenzZurPrüfungDerSchmalenZuordnung'}
          .rows=${[
            {
              label: rtl
                ? 'التحقق من إمكانية الوصول باستخدام تسمية طويلة'
                : 'Barrierefreiheitsprüfung mit langem Namen',
              value: '124567',
            },
            {
              label: rtl ? 'اختبارات التكامل متعددة المحركات' : 'Engineübergreifende Integrationstests',
              value: '863087',
            },
          ]}
        ></lr-stat>
      `;
    }),
};

/** Passive slotted copy keeps modified-link behavior while the nested button owns its action. */
export const ModifiedLinkAndOptionalCopy: Story = {
  render: () => html`<div>
    <button type="button" @click=${(event: Event) => {
      const stat = (event.currentTarget as HTMLElement).parentElement!.querySelector('lr-stat')!;
      stat.removeAttribute('caption');
      stat.removeAttribute('sub');
    }}>Remove optional copy</button>
    <lr-stat label="Documents" value="42" href="https://example.com/documents" caption="Inventory" sub="Recently updated">
      <span slot="caption">Open document details</span>
      <button type="button" slot="sub">Independent action</button>
    </lr-stat>
  </div>`,
};

export const RestingBackgroundToken: Story = {
  name: 'Retinting the resting tile',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-stat-bg` is the resting companion to the existing `--lr-stat-padding`/`--lr-stat-gap` levers and to a linked card\'s pressed `--lr-stat-link-active-bg`, whose default now mixes from it — so one override retints both, and a themed dashboard no longer needs a `::part(base)` rule or an app-wide `--lr-color-surface` change. `frame="plain"` still drops the fill entirely.',
      },
    },
  },
  render: () => html`
    <div class="flex flex-wrap gap-4" style="--lr-stat-bg: var(--lr-color-brand-quiet)">
      <lr-stat label="Revenue" value="12.4" unit="k€"></lr-stat>
      <lr-stat label="Documents" value="42" href="https://example.com/documents"></lr-stat>
    </div>
  `,
};

/** Typography and icon-chip tokens restyle a tile without part selectors; `fill` lines tiles up. */
export const ThemedEqualHeightTiles: Story = {
  name: 'Themed tiles of equal height',
  render: () => html`
    <div
      style="display: grid; grid-template-columns: repeat(auto-fit, minmax(12rem, 1fr)); gap: var(--lr-space-m);
        --lr-stat-label-text-transform: none; --lr-stat-label-letter-spacing: normal;
        --lr-stat-label-font-size: var(--lr-font-size-sm); --lr-stat-value-font-size: var(--lr-font-size-xl);
        --lr-stat-value-font-weight: var(--lr-font-weight-semibold); --lr-stat-caption-font-size: var(--lr-font-size-xs);
        --lr-stat-icon-bg: var(--lr-color-brand-quiet); --lr-stat-icon-color: var(--lr-color-brand);
        --lr-stat-icon-padding: var(--lr-space-xs); --lr-stat-icon-radius: var(--lr-radius);
        --lr-stat-icon-box-size: var(--lr-size-2-5rem); --lr-stat-value-letter-spacing: var(--lr-size-0-04em);
        --lr-stat-rows-gap: var(--lr-space-2xs)"
    >
      <lr-stat fill label="Revenue" value="12.4" unit="k€" delta-percent="3.2" caption="Last 30 days">
        <svg slot="start" viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">
          <path d="M3 17l6-6 4 4 8-8" />
        </svg>
      </lr-stat>
      <lr-stat fill label="Sessions" value="9,204" caption="Compared with the previous period"
        .rows=${[{ label: 'Web', value: '6,120' }, { label: 'Mobile', value: '3,084' }]}
      ></lr-stat>
      <lr-stat fill label="Uptime" value="99.98" unit="%" caption="Rolling window"></lr-stat>
    </div>
  `,
};

/** `loading` shows a size-stable skeleton in place of the value and marks the tile busy. */
export const Loading: Story = {
  render: () => html`<div style="display:grid; grid-template-columns:repeat(2, 12rem); gap:var(--lr-space-m)">
    <lr-stat label="Revenue" value="1,234" unit="EUR" caption="Last 30 days" loading></lr-stat>
    <lr-stat label="Revenue" value="1,234" unit="EUR" caption="Last 30 days"></lr-stat>
  </div>`,
};

export const UnitAndSupportingText: Story = {
  render: () => html`
    <lr-stat label="Completion rate" value="94.2" unit="%" delta-percent="5"
      .rows=${[{ label: 'Previous', value: '89.7%' }]}
      style="--lr-stat-unit-font-family: var(--lr-font-mono); --lr-stat-sub-color: var(--lr-color-text-quiet); --lr-stat-sub-font-size: var(--lr-font-size-xs); --lr-stat-spark-margin: var(--lr-space-xs) 0; --lr-stat-value-row-gap: 0; --lr-stat-unit-font-weight: var(--lr-font-weight-bold); --lr-stat-trend-radius: var(--lr-radius-pill); --lr-stat-trend-padding: var(--lr-space-2xs) var(--lr-space-s); --lr-stat-shadow: var(--lr-shadow-s); --lr-stat-row-value-font-family: var(--lr-font-mono)">
      <span slot="sub">Last 30 days</span>
      <lr-sparkline slot="spark" label="Completion rate trend" .values=${[81, 85, 84, 89, 92, 94.2]}></lr-sparkline>
    </lr-stat>
  `,
};
