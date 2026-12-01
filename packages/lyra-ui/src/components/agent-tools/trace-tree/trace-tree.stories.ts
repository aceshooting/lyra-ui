import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type { LyraSpan } from './span.js';

const spans: LyraSpan[] = [
  { id: 'root', name: 'Plan trip', kind: 'agent', startMs: 0, endMs: 820, status: 'success' },
  {
    id: 'search',
    parentId: 'root',
    name: 'web_search',
    kind: 'tool',
    startMs: 20,
    endMs: 260,
    status: 'success',
    tokensIn: 18,
    tokensOut: 512,
    costText: '$0.0031',
    detail: 'Searching flights to Lisbon',
  },
  {
    id: 'llm',
    parentId: 'root',
    name: 'gpt-turbo',
    kind: 'llm',
    startMs: 270,
    endMs: 640,
    status: 'success',
    tokensIn: 640,
    tokensOut: 210,
    costText: '$0.0142',
  },
  { id: 'retrieve', parentId: 'llm', name: 'vector_lookup', kind: 'retriever', startMs: 300, endMs: 340, status: 'success' },
  { id: 'draft', parentId: 'root', name: 'draft_itinerary', kind: 'tool', startMs: 650, status: 'running' },
];

const meta: Meta = {
  title: 'Observability/Trace Tree',
  component: 'lr-trace-tree',
  parameters: { docs: { description: { component: 'Span views omit whitespace-only IDs and preserve every nonblank business ID exactly, including surrounding whitespace. The first valid admitted duplicate continues to win.' } } },
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  parameters: { docs: { description: { story: 'The running span uses stripes in its timing bar, including when forced colors are active.' } } },
  render: () => html`<lr-trace-tree style="max-width: 40rem" .spans=${spans}></lr-trace-tree>`,
};

export const IncompleteSpan: Story = {
  render: () => html`<lr-trace-tree
    style="max-width: 40rem"
    .spans=${spans.map((span) => (span.status === 'running' ? { ...span, endMs: 700, status: 'incomplete' as const } : span))}
  ></lr-trace-tree>`,
};

export const WithTokensAndCost: Story = {
  render: () => html`<lr-trace-tree style="max-width: 46rem" .spans=${spans} with-tokens with-cost></lr-trace-tree>`,
};

export const SyncedWithSelection: Story = {
  render: () => {
    let selected = 'llm';
    const getEl = () => document.getElementById('synced-trace-tree') as HTMLElement & { activeSpanId: string | null };
    return html`
      <lr-trace-tree
        id="synced-trace-tree"
        style="max-width: 40rem"
        .spans=${spans}
        active-span-id=${selected}
        @lr-span-select=${(e: CustomEvent<{ spanId: string }>) => {
          selected = e.detail.spanId;
          getEl().activeSpanId = selected;
        }}
      ></lr-trace-tree>
    `;
  },
};

export const ActiveBeyondProjection: Story = {
  name: 'Active path beyond the projection boundary',
  parameters: {
    docs: {
      description: {
        story:
          'The controlled active span and its parent remain mounted and current even when both arrive after 500 ordinary rows.',
      },
    },
  },
  render: () => html`
    <lr-trace-tree
      style="max-width: 40rem"
      .spans=${[
        ...Array.from({ length: 500 }, (_, index): LyraSpan => ({
          id: `ordinary-${index}`,
          name: `Ordinary ${index + 1}`,
          kind: 'tool',
          startMs: index,
          endMs: index + 1,
          status: 'success',
        })),
        { id: 'late-parent', name: 'Late parent', kind: 'agent', startMs: 501, status: 'running' },
        {
          id: 'late-active',
          parentId: 'late-parent',
          name: 'Late active tool',
          kind: 'tool',
          startMs: 502,
          status: 'running',
        },
      ]}
      .activeSpanId=${'late-active'}
    ></lr-trace-tree>
  `,
};

export const Empty: Story = {
  render: () => html`<lr-trace-tree style="max-width: 40rem"></lr-trace-tree>`,
};

/** 320px container — tokens/cost hide first, then the duration bar. */
export const Narrow: Story = {
  render: () => html`<lr-trace-tree style="max-width: 320px" .spans=${spans} with-tokens with-cost></lr-trace-tree>`,
};

export const RetintedActiveRow: Story = {
  name: 'Retinted active row',
  parameters: {
    docs: {
      description: {
        story:
          '`--lr-trace-tree-row-active-bg` recolors the active (`activeSpanId`) row on its own. `::part(row)[data-active]` is invalid CSS, so without this property the active row could only be restyled by overriding the library-wide `--lr-color-brand-quiet` token. The active row is more than a tint: its secondary text (`detail`, `duration`, `tokens-in`, `tokens-out`, `cost`, and the `pending` status label) rises to full-strength `--lr-color-text`, and its semantic status labels are mixed 25% toward that text color, so everything on the row clears the WCAG AA 4.5:1 floor against the tint. That makes `--lr-trace-tree-row-active-bg` and `--lr-trace-tree-row-active-color` a pair, set together here: the defaults assume the active background stays on the same side of the lightness midpoint as the ambient surface, so a tint that crosses it — a loud fill in light mode — needs the matching text color set too, and its status-label tones re-checked against the new tint.',
      },
    },
  },
  render: () =>
    html`<lr-trace-tree
      style="max-width: 40rem; --lr-trace-tree-row-active-bg: var(--lr-color-success-quiet); --lr-trace-tree-row-active-color: var(--lr-color-text)"
      .spans=${spans}
      active-span-id="llm"
    ></lr-trace-tree>`,
};

/** Raise the bounded projection budget while retaining the default when max-nodes is omitted. */
export const RaisedNodeLimit: Story = {
  render: () => html`<lr-trace-tree label="Larger collection" max-nodes="1000"
    .spans=${Array.from({length:600},(_,index)=>({id:String(index),name:`Span ${index + 1}`,kind:'tool',status:'success',startMs:index,endMs:index+1}))}></lr-trace-tree>`,
};

/** The provider creates only requested rows; no million-element backing array is needed. */
export const MillionSource: Story = {
  render: () => {
    const count = 1_000_000;
    const source: import('./trace-tree.class.js').TraceTreeSource = {
      revision: 1,
      async project(request) {
        return {
          state: 'all-spans', total: count, summary: { startMs: 0, endMs: count },
          rows: {
            count, keyAt: index => `span${index}`, indexOfKey: (key: string | number) => Number(String(key).slice(4)),
            itemAt: index => ({
              key: `span${index}`, value: { id: `span${index}`, name: `Span ${index + 1}`, kind: 'tool',
                status: 'success', startMs: index, endMs: index + 1 },
              parentKey: null, level: 1, position: index + 1, setSize: count, childCount: 0,
              expanded: false, selected: false,
            }),
          },
          ...(request.action.type === 'reveal' ? { focusIndex: Number(request.action.key.slice(4)) } : {}),
        };
      },
    };
    return html`<lr-trace-tree label="Million spans" .treeSource=${source}></lr-trace-tree>`;
  },
};

export const CompactFrame: Story = {
  render: () => html`<lr-trace-tree frame="card" size="s" aria-label="Trace details" .spans=${spans}></lr-trace-tree>`,
};
