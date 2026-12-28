import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import '../../lr-flow-canvas.js';
import '../../lr-flow-minimap.js';
import type { FlowNode, FlowEdge } from '../../lr-flow-canvas.js';

const nodes: FlowNode[] = [
  { id: 'fetch', position: { x: 0, y: 0 }, data: { label: 'Fetch data' } },
  { id: 'summarize', position: { x: 240, y: 0 }, data: { label: 'Summarize' } },
  { id: 'notify', position: { x: 480, y: 240 }, data: { label: 'Notify' } },
];
const edges: FlowEdge[] = [
  { id: 'fetch-summarize', source: 'fetch', target: 'summarize' },
  { id: 'summarize-notify', source: 'summarize', target: 'notify' },
];

const meta: Meta = {
  title: 'Flow Minimap',
  component: 'lr-flow-minimap',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-flow-canvas style="width:100%;height:24rem" .nodes=${nodes} .edges=${edges}>
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>
  `,
};

export const PlainInPanel: Story = {
  name: 'frame="plain" (inside a host panel)',
  parameters: {
    docs: {
      description: {
        story:
          'With `frame="plain"` the minimap drops its border, background and corner radius, so it sits flush in a host panel that already draws a surface instead of doubling the frame. The map hover/click affordances and viewport rect are unchanged.',
      },
    },
  },
  render: () => html`
    <div
      style="display:inline-block; padding:0.5rem; border:1px solid var(--lr-color-border); border-radius:var(--lr-radius); background:var(--lr-color-surface);"
    >
      <lr-flow-canvas id="plain-canvas" style="width:24rem;height:16rem" .nodes=${nodes} .edges=${edges}>
        <lr-flow-minimap slot="bottom-end" frame="plain"></lr-flow-minimap>
      </lr-flow-canvas>
    </div>
  `,
};

export const ExternalPlacement: Story = {
  render: () => html`
    <div style="display:flex;flex-direction:column;gap:0.5rem">
      <lr-flow-canvas id="wf-ext" style="width:100%;height:20rem" .nodes=${nodes} .edges=${edges}></lr-flow-canvas>
      <lr-flow-minimap for="wf-ext"></lr-flow-minimap>
    </div>
  `,
};

export const CanceledDragKeepsMapClick: Story = {
  name: 'Canceled drag keeps the next map click',
  parameters: {
    docs: {
      description: {
        story:
          'If a touch-scroll takeover cancels a viewport drag, the next genuine map click still recenters the canvas. Only the browser-synthesized click after a completed pointerup is consumed.',
      },
    },
  },
  render: () => html`
    <lr-flow-canvas style="width:100%;height:24rem" .nodes=${nodes} .edges=${edges}>
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>
  `,
};

export const InteractionAnnouncements: Story = {
  name: 'Viewport interaction announcements',
  parameters: {
    docs: {
      description: {
        story:
          'Keyboard navigation, click-to-center, wheel zoom, and a completed viewport drag all announce the applied viewport through the shared polite sink. Dense wheel updates follow the canvas snapshot cadence, and a drag announces its final position once.',
      },
    },
  },
  render: () => html`
    <lr-flow-canvas style="width:100%;height:24rem" .nodes=${nodes} .edges=${edges}>
      <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
    </lr-flow-canvas>
  `,
};

export const RetintedRunStates: Story = {
  name: 'Retinted run states',
  parameters: {
    docs: {
      description: {
        story:
          'Each execution-state rectangle has its own component-scoped color hook; the shared semantic palette remains unchanged. --lr-flow-minimap-viewport-color retints the visible-area rectangle independently of every node status color.',
      },
    },
  },
  render: () => html`
    <lr-flow-canvas
      style="width:100%;height:20rem"
      .nodes=${nodes}
      .edges=${edges}
      .decorations=${{
        fetch: { status: 'success' },
        summarize: { status: 'running' },
        notify: { status: 'denied' },
      }}
    >
      <lr-flow-minimap
        slot="bottom-end"
        style="
          --lr-flow-status-running-color: var(--lr-color-danger);
          --lr-flow-status-success-color: var(--lr-color-brand);
          --lr-flow-status-denied-color: var(--lr-color-success);
          --lr-flow-minimap-viewport-color: var(--lr-color-warning);
        "
      ></lr-flow-minimap>
    </lr-flow-canvas>
  `,
};

export const NarrowAllocation: Story = {
  name: 'Narrow allocation (320px)',
  parameters: {
    docs: {
      description: { story: 'Corner overlay slots stack rather than overlap at a 320px canvas allocation.' },
    },
  },
  render: () => html`
    <div style="inline-size:320px; max-inline-size:100%; block-size:16rem; border:1px dashed var(--lr-color-border);">
      <lr-flow-canvas style="width:100%;height:100%" .nodes=${nodes} .edges=${edges}>
        <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
      </lr-flow-canvas>
    </div>
  `,
};

const sprawlingNodes: FlowNode[] = [
  { id: 'start', position: { x: 0, y: 0 }, data: { label: 'Start' } },
  { id: 'far', position: { x: 6000, y: 4200 }, data: { label: 'Far' } },
];

export const HugeCanvasViewportFloor: Story = {
  name: 'Huge canvas (viewport-rect floor)',
  parameters: {
    docs: {
      description: {
        story:
          'Node bounds far larger than the visible viewport. Both maps paint the ' +
          'viewport rectangle at its true, near-invisible size. In the first, its transparent drag target ' +
          'is floored at --lr-flow-minimap-viewport-min-size; the second opts out with 0. Tab to each map ' +
          'to see the target.',
      },
    },
  },
  render: () => html`
    <div style="display:flex; gap:1rem; flex-wrap:wrap;">
      <lr-flow-canvas style="width:24rem;height:16rem" .nodes=${sprawlingNodes}>
        <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
      </lr-flow-canvas>
      <lr-flow-canvas
        style="width:24rem;height:16rem;--lr-flow-minimap-viewport-min-size:0"
        .nodes=${sprawlingNodes}
      >
        <lr-flow-minimap slot="bottom-end"></lr-flow-minimap>
      </lr-flow-canvas>
    </div>
  `,
};


export const SourceOverview: Story = {
  name: 'Source aggregate overview',
  parameters: { docs: { description: { story: 'Source mode shows provider aggregate bins within exact global bounds. The viewport remains interactive; a missing overview displays an unavailable message.' } } },
  render: () => {
    const world = { x: -1000, y: -500, width: 2000, height: 1000 };
    const values: FlowNode[] = Array.from({ length: 4 }, (_, index) => ({ id: String(index), position: { x: -800 + index * 400, y: -200 + index * 100 }, data: { label: `Step ${index + 1}` } }));
    const row = (value: FlowNode) => ({ key: `node:${value.id}`, order: Number(value.id), value: { kind: 'node' as const, value } });
    const source: import('../../../data-sources.js').LyraGraphSource<FlowNode, FlowEdge> = {
      revision: 1,
      records: {
        revision: 1,
        query: async ({ query, pageNumber, pageSize }) => {
          const matches = query.kind === 'nodes' ? values.filter(value => !query.search || value.id.includes(query.search)) : [];
          return { rows: matches.slice((pageNumber - 1) * pageSize, pageNumber * pageSize).map(row), total: matches.length, summary: { nodes: 4, edges: 0 } };
        },
        lookup: async keys => values.filter(value => keys.includes(`node:${value.id}`)).map(row),
        locate: async (key, query) => {
          const index = query.kind === 'nodes' ? values.filter(value => !query.search || value.id.includes(query.search)).findIndex(value => `node:${value.id}` === key) : -1;
          return index < 0 ? null : index;
        },
      },
      scene: async () => ({ nodes: values.map(value => ({ key: `node:${value.id}`, value, position: value.position! })), edges: [], total: { nodes: 4, edges: 0 }, coverage: 'complete', worldBounds: world }),
      overview: async () => ({ bounds: world, bins: [
        { bounds: { x: -1000, y: -500, width: 1000, height: 1000 }, count: 2 },
        { bounds: { x: 0, y: -500, width: 1000, height: 1000 }, count: 2 },
      ] }),
    };
    return html`<lr-flow-canvas style="width:100%;height:24rem" .graphSource=${source}><lr-flow-minimap slot="bottom-end"></lr-flow-minimap></lr-flow-canvas>`;
  },
};
