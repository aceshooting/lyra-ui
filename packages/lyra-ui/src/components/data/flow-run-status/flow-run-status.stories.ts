import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-flow-canvas.js';
import '../../lr-flow-minimap.js';
import '../../lr-flow-run-status.js';
import type { FlowNode, FlowEdge, FlowRunDecorations } from '../../lr-flow-canvas.js';

const nodes: FlowNode[] = [
  { id: 'fetch', position: { x: 0, y: 0 }, data: { label: 'Fetch data' } },
  { id: 'summarize', position: { x: 240, y: 0 }, data: { label: 'Summarize' } },
  { id: 'notify', position: { x: 480, y: 0 }, data: { label: 'Notify' } },
];
const edges: FlowEdge[] = [
  { id: 'fetch-summarize', source: 'fetch', target: 'summarize' },
  { id: 'summarize-notify', source: 'summarize', target: 'notify' },
];
const decorations: FlowRunDecorations = {
  fetch: { status: 'success', durationMs: 812 },
  summarize: { status: 'running', progress: 40, detail: 'chunk 2 of 5' },
};

const meta: Meta = {
  title: 'Flow Run Status',
  component: 'lr-flow-run-status',
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Decorations are copied into a deeply frozen record bounded to 10,000 keys plus finite nested-data budgets. Reassign the record after changing it.',
      },
    },
  },
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-flow-canvas style="width:100%;height:20rem" .nodes=${nodes} .edges=${edges}>
      <lr-flow-run-status slot="top-end" .decorations=${decorations}></lr-flow-run-status>
    </lr-flow-canvas>
  `,
};

export const HiddenSummary: Story = {
  render: () => html`
    <lr-flow-canvas style="width:100%;height:20rem" .nodes=${nodes} .edges=${edges}>
      <lr-flow-run-status slot="top-end" without-summary .decorations=${decorations}></lr-flow-run-status>
    </lr-flow-canvas>
  `,
};

export const RetintedRunStates: Story = {
  name: 'Retinted run states',
  parameters: {
    docs: {
      description: {
        story:
          'The shared flow-status palette retints node cards, minimap rectangles, and summary counts together without changing the library-wide semantic tokens.',
      },
    },
  },
  render: () => html`
    <lr-flow-canvas
      style="
        width:100%;
        height:20rem;
        --lr-flow-status-running-color: var(--lr-color-danger);
        --lr-flow-status-success-color: var(--lr-color-brand);
      "
      .nodes=${nodes}
      .edges=${edges}
    >
      <lr-flow-run-status slot="top-end" .decorations=${decorations}></lr-flow-run-status>
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>
  `,
};

export const HostDefinedStates: Story = {
  name: 'Host-defined run states',
  parameters: {
    docs: {
      description: {
        story:
          'A decoration can refine its built-in `status` with a `statusVariant` key and a localized `statusLabel`. Each variant counts as its own chip, names the node chip and announcements, and paints from `--lr-flow-status-<variant>-color`, falling back to the built-in status color while unset.',
      },
    },
  },
  render: () => html`
    <lr-flow-canvas
      style="
        width:100%;
        height:20rem;
        --lr-flow-status-skipped-color: var(--lr-color-neutral-fill-loud);
        --lr-flow-status-waiting-color: var(--lr-color-warning);
      "
      .nodes=${nodes}
      .edges=${edges}
    >
      <lr-flow-run-status
        slot="top-end"
        .decorations=${{
          fetch: { status: 'success', statusVariant: 'skipped', statusLabel: 'Skipped' },
          summarize: { status: 'running' },
          notify: { status: 'pending', statusVariant: 'waiting', statusLabel: 'Waiting for approval' },
        } as FlowRunDecorations}
      ></lr-flow-run-status>
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>
  `,
};

export const NarrowAllocation: Story = {
  name: 'Narrow allocation (320px)',
  parameters: { docs: { description: { story: 'The strip wraps onto one extra row at a 320px allocation.' } } },
  render: () => html`
    <div style="inline-size:320px; max-inline-size:100%; block-size:16rem; border:1px dashed var(--lr-color-border);">
      <lr-flow-canvas style="width:100%;height:100%" .nodes=${nodes} .edges=${edges}>
        <lr-flow-run-status slot="top-end" .decorations=${decorations}></lr-flow-run-status>
      </lr-flow-canvas>
    </div>
  `,
};

export const PlainInToolbar: Story = {
  name: 'frame="plain" (embedded in a host toolbar)',
  parameters: {
    docs: {
      description: {
        story:
          'With `frame="plain"` the strip drops its own border/background/shadow so it reads as part of a host toolbar that already draws its own frame, instead of a doubled floating card.',
      },
    },
  },
  render: () => html`
    <div
      style="display:flex; align-items:center; gap:0.75rem; padding:0.5rem 0.75rem; border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); background:var(--lr-color-surface);"
    >
      <strong style="font-size:0.8125rem;">Run</strong>
      <lr-flow-run-status frame="plain" .decorations=${decorations}></lr-flow-run-status>
    </div>
  `,
};
