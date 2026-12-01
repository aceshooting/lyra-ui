import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraSpan } from '../trace-tree/span.js';

const spans: LyraSpan[] = [
  { id: 'root', name: 'Plan trip', kind: 'agent', startMs: 0, endMs: 820, status: 'success' },
  { id: 'search', parentId: 'root', name: 'web_search', kind: 'tool', startMs: 20, endMs: 260, status: 'success' },
  { id: 'llm', parentId: 'root', name: 'gpt-turbo', kind: 'llm', startMs: 270, endMs: 640, status: 'success' },
  { id: 'retrieve', parentId: 'llm', name: 'vector_lookup', kind: 'retriever', startMs: 300, endMs: 340, status: 'success' },
  { id: 'draft', parentId: 'root', name: 'draft_itinerary', kind: 'tool', startMs: 650, status: 'running' },
];

const edgeClampSpans: LyraSpan[] = [
  {
    id: 'first-edge',
    name: 'أول هدف عند بداية المسار الزمني',
    kind: 'tool',
    startMs: 0,
    endMs: 1,
    status: 'success',
  },
  {
    id: 'last-edge',
    name: 'آخر هدف عند نهاية المسار الزمني',
    kind: 'tool',
    startMs: 999,
    endMs: 1000,
    status: 'success',
  },
];

const meta: Meta = {
  title: 'Observability/Span Waterfall',
  component: 'lr-span-waterfall',
  tags: ['autodocs'],
  parameters: { docs: { description: { component: 'Span views omit whitespace-only IDs and preserve every nonblank business ID exactly, including surrounding whitespace. The first valid admitted duplicate continues to win. Every interactive span bar retains the shared icon-button target in both axes while the painted width follows its duration.' } } },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`<lr-span-waterfall style="max-width: 40rem" .spans=${spans}></lr-span-waterfall>`,
};

export const IncompleteSpan: Story = {
  render: () => html`<lr-span-waterfall
    style="max-width: 40rem"
    .spans=${spans.map((span) => (span.status === 'running' ? { ...span, endMs: 700, status: 'incomplete' as const } : span))}
  ></lr-span-waterfall>`,
};

export const HiddenAxis: Story = {
  render: () => html`<lr-span-waterfall style="max-width: 40rem" .spans=${spans} without-axis></lr-span-waterfall>`,
};

export const BrushedWithTimeRange: Story = {
  render: () => {
    let vs = 0;
    let ve = 820;
    const getWaterfall = () =>
      document.getElementById('brushed-waterfall') as HTMLElement & { viewStartMs: number; viewEndMs: number };
    return html`
      <div style="display:flex; flex-direction:column; gap:0.75rem; max-width:40rem">
        <lr-time-range
          min="0"
          max="820"
          .start=${vs}
          .end=${ve}
          @lr-input=${(e: CustomEvent<{ start: number; end: number }>) => {
            vs = e.detail.start;
            ve = e.detail.end;
            const el = getWaterfall();
            el.viewStartMs = vs;
            el.viewEndMs = ve;
          }}
        ></lr-time-range>
        <lr-span-waterfall id="brushed-waterfall" .spans=${spans} .viewStartMs=${vs} .viewEndMs=${ve}></lr-span-waterfall>
      </div>
    `;
  },
};

export const Empty: Story = {
  render: () => html`<lr-span-waterfall style="max-width: 40rem"></lr-span-waterfall>`,
};

/** 320px container — rows stack to two lines (name above bar) below 480px. */
export const Narrow: Story = {
  render: () => html`<lr-span-waterfall style="max-width: 320px" .spans=${spans}></lr-span-waterfall>`,
};

/** Both interactive target floors begin or end exactly at the constrained 320px track edges. */
export const NarrowEdgeClamp: Story = {
  name: 'Narrow edge clamp',
  render: () => html`
    <div dir="rtl" lang="ar" style="inline-size: 320px; max-inline-size: 100%;">
      <lr-span-waterfall
        .spans=${edgeClampSpans}
        .viewStartMs=${0}
        .viewEndMs=${1000}
      ></lr-span-waterfall>
    </div>
  `,
};

export const RetintedActiveRow: Story = {
  name: 'Retinted active row',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-span-waterfall-row-active-bg` recolors the active (`activeSpanId`) row on its own. `::part(row)[data-active]` is invalid CSS, so without this property the active row could only be restyled by overriding the library-wide `--lr-color-brand-quiet` token. Unset, it renders exactly as before.',
      },
    },
  },
  render: () =>
    html`<lr-span-waterfall
      style="max-width: 40rem; --lr-span-waterfall-row-active-bg: var(--lr-color-success-quiet)"
      .spans=${spans}
      .activeSpanId=${'llm'}
    ></lr-span-waterfall>`,
};

export const RetintedStatuses: Story = {
  name: 'Retinted status bars',
  parameters: { docs: { description: { story: 'Enable forced colors to see the running span in system-color stripes and the pending span with a dashed outline.' } } },
  render: () => html`
    <lr-span-waterfall
      style="
        max-width: 40rem;
        --lr-span-waterfall-success-color: rebeccapurple;
        --lr-span-waterfall-running-color: darkorange;
        --lr-span-waterfall-running-stripe-color: papayawhip;
      "
      .spans=${[...spans, { id: 'save', name: 'Save itinerary', kind: 'tool', startMs: 760, status: 'pending' }]}
    ></lr-span-waterfall>
  `,
};

export const InputLimit: Story = {
  render: () => html`<lr-span-waterfall .spans=${Array.from({ length: 10001 }, (_, index) => ({
    id: `span-${index}`, name: `Span ${index + 1}`, kind: 'tool', status: 'success', startMs: index, endMs: index + 1,
  }))}></lr-span-waterfall>`,
};

export const MillionSource: Story = {
  render: () => {
    const count = 1_000_000;
    const source: import('./span-waterfall.class.js').TraceTreeSource = {
      revision: 1,
      async project(request) {
        return { state: 'all-spans', total: count, summary: { startMs: 0, endMs: count },
          rows: { count, keyAt: index => `span${index}`, indexOfKey: (key: string | number) => Number(String(key).slice(4)),
            itemAt: index => ({ key: `span${index}`, value: { id: `span${index}`, name: `Span ${index + 1}`,
              kind: 'tool', status: 'success', startMs: index, endMs: index + 1 },
              parentKey: null, level: 1, position: index + 1, setSize: count, childCount: 0, expanded: false, selected: false }),
          }, ...(request.action.type === 'reveal' ? { focusIndex: Number(request.action.key.slice(4)) } : {}),
        };
      },
    };
    return html`<lr-span-waterfall label="Million-span timeline" .treeSource=${source}></lr-span-waterfall>`;
  },
};

export const CompactFrame: Story = {
  render: () => html`<lr-span-waterfall frame="card" size="s" max-nodes="3" .spans=${spans}></lr-span-waterfall>`,
};
