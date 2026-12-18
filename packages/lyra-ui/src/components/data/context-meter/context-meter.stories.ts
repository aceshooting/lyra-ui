import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-context-meter.js';
import type { LyraContextMeter, ContextMeterSegment } from '../../lr-context-meter.js';

const meta: Meta = {
  title: 'ContextMeter',
  component: 'lr-context-meter',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

const CONTEXT_SEGMENTS: ContextMeterSegment[] = [
  { label: 'System prompt', value: 1_800, tone: 'neutral' },
  { label: 'Conversation history', value: 42_000, tone: 'brand' },
  { label: 'Tool results', value: 18_500, tone: 'warning' },
  { label: 'Retrieved sources', value: 6_200, tone: 'success' },
];

function withSegments(el: HTMLElement, segments: ContextMeterSegment[]): void {
  (el as LyraContextMeter).segments = segments;
}

export const Bar: Story = {
  render: () => html`<lr-context-meter total="131072" label="128K context window"></lr-context-meter>`,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, CONTEXT_SEGMENTS);
  },
};

/** Untoned segments turn `warning` past 60% and `danger` past 85% of the window. */
export const Thresholds: Story = {
  render: () => html`<lr-context-meter total="100" label="Context window" with-legend
    .thresholds=${[{ at: 0, variant: 'success' }, { at: 60, variant: 'warning' }, { at: 85, variant: 'danger' }]}
    .segments=${[{ label: 'History', value: 52 }, { label: 'Tools', value: 18 }]}></lr-context-meter>`,
};

export const Proportion: Story = {
  render: () => html`<lr-context-meter mode="proportion" label="Crossing types" unit="crossings" with-legend
    .segments=${[
      { label: 'Rail', value: 9, tone: 'brand' },
      { label: 'Road', value: 4, tone: 'warning' },
      { label: 'Other', value: 3, tone: 'neutral' },
    ]}></lr-context-meter>`,
};

export const ArbitraryCategoryColors: Story = {
  render: () => html`<lr-context-meter total="100" label="Release categories"></lr-context-meter>`,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, [
      { label: 'Features', value: 28, color: 'var(--lr-color-brand)' },
      { label: 'Bug fixes', value: 20, color: 'var(--lr-color-danger)' },
      { label: 'Tests', value: 12, color: 'oklch(60% 0.18 145)' },
    ]);
  },
};

export const Ring: Story = {
  render: () => html`
    <lr-context-meter shape="ring" total="131072" label="Context"></lr-context-meter>
  `,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, CONTEXT_SEGMENTS);
  },
};

/** Narrow-allocation and long-content evidence for meters embedded in compact panels. */
export const NarrowLongContent: Story = {
  name: 'Narrow (320px) with long content',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-context-meter
        aria-label="Occupancy of the shared multilingual conversation context window"
        total="131072"
        label="Shared multilingual conversation context-window occupancy"
      ></lr-context-meter>
    </div>
  `,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, CONTEXT_SEGMENTS);
  },
};

export const NearCapacity: Story = {
  name: 'Near capacity (danger tone)',
  render: () => html`<lr-context-meter total="8000" label="8K context window"></lr-context-meter>`,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, [
      { label: 'System prompt', value: 400, tone: 'neutral' },
      { label: 'Conversation history', value: 6_900, tone: 'danger' },
      { label: 'Tools', value: 500, tone: 'warning' },
    ]);
  },
};

export const EmptyState: Story = {
  name: 'Empty (no segments)',
  render: () => html`
    <div class="flex flex-wrap items-center gap-8">
      <lr-context-meter total="131072" label="128K context window"></lr-context-meter>
      <lr-context-meter shape="ring" total="131072" label="Context"></lr-context-meter>
    </div>
  `,
};

export const ZeroTotal: Story = {
  name: 'Zero/unset total',
  render: () => html`<lr-context-meter label="Unknown budget"></lr-context-meter>`,
};

export const TokenBudgetGallery: Story = {
  name: 'Token-budget reuse (generic viz, not model-specific)',
  render: () => html`
    <div class="flex flex-col gap-4" style="max-inline-size: 24rem;">
      <lr-context-meter total="100" label="Daily API token budget"></lr-context-meter>
      <lr-context-meter total="100" label="Per-request budget"></lr-context-meter>
    </div>
  `,
  play: async ({ canvasElement }) => {
    const meters = canvasElement.querySelectorAll('lr-context-meter');
    withSegments(meters[0], [
      { label: 'Used today', value: 62, tone: 'brand' },
      { label: 'Reserved', value: 18, tone: 'neutral' },
    ]);
    withSegments(meters[1], [{ label: 'Used', value: 95, tone: 'danger' }]);
  },
};

export const WithLegend: Story = {
  name: 'With legend (with-legend)',
  parameters: {
    docs: {
      description: {
        story:
          'A visible key for the category colors. Without it the only place a segment label ' +
          'appears is a hover title and the visually-hidden breakdown list, so a sighted user has ' +
          'no way to read the mapping on touch or at a glance.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; gap: 2rem; flex-wrap: wrap; align-items: flex-start;">
      <lr-context-meter
        with-legend
        total="131072"
        label="128K context window"
        style="max-inline-size: 24rem;"
      ></lr-context-meter>
      <lr-context-meter with-legend shape="ring" total="131072" label="128K"></lr-context-meter>
    </div>
  `,
  play: async ({ canvasElement }) => {
    for (const meter of canvasElement.querySelectorAll('lr-context-meter')) {
      withSegments(meter, CONTEXT_SEGMENTS);
    }
  },
};

export const LegendQuantities: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'The legend can carry the numbers it stands for. `legend-display` accepts `label` (the ' +
          'default), `label-value`, `label-percent` and `label-value-percent`; the share is the ' +
          'same clamped ratio the bar paints, so the key can never disagree with the band.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 1.5rem; max-inline-size: 28rem;">
      <lr-context-meter
        with-legend
        legend-display="label-value"
        total="131072"
        label="Value"
        style="--lr-context-meter-legend-gap: 0.5rem 1rem; --lr-context-meter-legend-font-size: 0.875rem;
          --lr-context-meter-legend-color: var(--lr-color-text); --lr-context-meter-legend-swatch-radius: 50%;
          --lr-context-meter-legend-value-font-weight: var(--lr-font-weight-semibold)"
      ></lr-context-meter>
      <lr-context-meter
        with-legend
        legend-display="label-percent"
        total="131072"
        label="Share"
      ></lr-context-meter>
      <lr-context-meter
        with-legend
        legend-display="label-value-percent"
        total="131072"
        label="Both"
      ></lr-context-meter>
    </div>
  `,
  play: async ({ canvasElement }) => {
    for (const meter of canvasElement.querySelectorAll('lr-context-meter')) {
      withSegments(meter, CONTEXT_SEGMENTS);
    }
  },
};

export const InteractiveFilter: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Opt into `interactive` and every band, plus every legend row, becomes a real button ' +
          'emitting the cancelable `lr-segment-activate-request`. Selection is toggled by the component ' +
          'itself unless the request is canceled or a listener sets the selection. ' +
          '`lr-segment-selection-change` reports the committed selection.',
      },
    },
  },
  render: () => html`
    <div style="display: flex; flex-direction: column; gap: 1rem; max-inline-size: 28rem;">
      <lr-context-meter
        interactive
        with-legend
        legend-display="label-value-percent"
        total="131072"
        label="Click a band or a legend row"
      ></lr-context-meter>
      <output id="context-meter-activation" style="font-size: var(--lr-font-size-sm); font-family: var(--lr-font);"
        >No band selected.</output
      >
    </div>
  `,
  play: async ({ canvasElement }) => {
    const meter = canvasElement.querySelector('lr-context-meter')!;
    const output = canvasElement.querySelector('#context-meter-activation')!;
    withSegments(meter, CONTEXT_SEGMENTS);
    meter.addEventListener('lr-segment-selection-change', ({ detail }) => {
      const labels = detail.selectedIndices.map((index) => CONTEXT_SEGMENTS[index]?.label);
      output.textContent = labels.length ? `Selected ${labels.join(', ')}.` : 'No band selected.';
    });
  },
};


export const FilterWithEmptyAndDisabledBands: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'A filter strip over a grid. A band whose `value` is 0 carries the derived ' +
          '`segment-empty`/`legend-item-empty` part tokens and stays actionable, so the consumer ' +
          'decides what an empty bucket means. A `segments` entry that sets `disabled` renders as a ' +
          'genuinely disabled control: no tab stop, no hover affordance, and no ' +
          '`lr-segment-activate-request`. Here the empty bucket is also marked disabled, which is the ' +
          'usual choice when filtering to it would only show an empty table.',
      },
    },
  },
  render: () => html`
    <style>
      .context-meter-empty-demo::part(legend-item-empty) {
        font-style: italic;
      }
    </style>
    <lr-context-meter
      class="context-meter-empty-demo"
      interactive
      with-legend
      legend-display="label-value"
      total="12"
      label="Issues by status"
      style="max-inline-size: 28rem;"
    ></lr-context-meter>
  `,
  play: async ({ canvasElement }) => {
    const meter = canvasElement.querySelector('lr-context-meter')!;
    withSegments(meter, [
      { label: 'Open', value: 7, tone: 'brand' },
      { label: 'In review', value: 5, tone: 'warning' },
      { label: 'Blocked', value: 0, tone: 'danger', disabled: true },
    ]);
  },
};

/** `valueFormatter` formats every token count, including the legend's values. */
export const FormattedCounts: Story = {
  render: () => html`<lr-context-meter total="131072" label="128K context window" with-legend legend-display="label-value"
    .valueFormatter=${(value: number) => `${Math.round(value / 1024)}K`}></lr-context-meter>`,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, CONTEXT_SEGMENTS);
  },
};

/** Pill-style legend filters through the legend-item tokens. */
export const PillLegend: Story = {
  render: () => html`<lr-context-meter total="131072" label="Context window" with-legend interactive
    .selectedIndices=${[0]}
    style="--lr-context-meter-legend-item-padding: var(--lr-space-2xs) var(--lr-space-s); --lr-context-meter-legend-item-radius: var(--lr-radius-pill); --lr-context-meter-legend-item-selected-bg: var(--lr-color-brand-quiet)"></lr-context-meter>`,
  play: async ({ canvasElement }) => {
    withSegments(canvasElement.querySelector('lr-context-meter')!, CONTEXT_SEGMENTS);
  },
};

/** The legend can display very small shares without changing the segments or totals. */
export const FormattedShares: Story = {
  render: () => html`<lr-context-meter mode="proportion" with-legend label="Distribution"
    .segments=${[{ label: 'Rare', value: 1 }, { label: 'Common', value: 199 }]}
    .proportionFormatter=${(share: number, { locale }: { locale: string }) => {
      const percent = new Intl.NumberFormat(locale, { style: 'percent' });
      return share > 0 && share < 0.01 ? `<${percent.format(0.01)}` : percent.format(share);
    }}></lr-context-meter>`,
};
