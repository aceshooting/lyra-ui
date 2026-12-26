import type { Meta, StoryObj } from '@storybook/web-components-vite';
import { html } from 'lit';
import type {
  LyraGraphCommunity,
  LyraGraphEdge,
  LyraGraphNode,
  LyraGraphNodeMesh,
  LyraGraphNodeRenderer,
  LyraGraph,
  GraphSource,
} from '../../lr-graph.js';
import type { LyraNodeTypeStyle } from '../../../internal/node-type-style.js';
import type { TemplateResult } from 'lit';
import { AsyncDirective } from 'lit/async-directive.js';
import { directive } from 'lit/directive.js';
import { ref } from 'lit/directives/ref.js';
import type { GraphDagDirection } from '@aceshooting/lyra-3d/graph-layout';
import type { LyraSelect } from '../../forms/select/select.class.js';
import '../../lr-graph.js';
import '../../lr-select.js';
import '../../lr-option.js';
import '../../lr-button.js';

const nodes: LyraGraphNode[] = [
  { id: 'a', label: 'A' },
  { id: 'b', label: 'B' },
  { id: 'c', label: 'C' },
  { id: 'd', label: 'D' },
];

const links: LyraGraphEdge[] = [
  { source: 'a', target: 'b' },
  { source: 'a', target: 'c' },
  { source: 'b', target: 'd' },
  { source: 'c', target: 'd' },
];

const relationshipNodes: LyraGraphNode[] = [
  {
    id: 'judgment',
    label: 'Judgment',
    accessibleLabel: 'Judgment, the source document',
    description: 'The decision whose citations are shown.',
    color: 'var(--lr-color-brand)',
  },
  {
    id: 'opinion',
    label: 'Opinion',
    accessibleLabel: 'Advocate General opinion, cited by the judgment',
    description: 'A related legal opinion.',
    color: 'var(--lr-color-success)',
  },
  {
    id: 'regulation',
    label: 'Regulation',
    description: 'The governing regulation.',
  },
];

const relationshipLinks: LyraGraphEdge[] = [
  {
    id: 'judgment-cites-opinion',
    source: 'judgment',
    target: 'opinion',
    label: 'cites',
    accessibleLabel: 'Judgment cites the Advocate General opinion',
    description: 'A directed citation relationship.',
    directed: true,
    color: 'var(--lr-color-brand)',
    width: 2.5,
  },
  {
    id: 'judgment-applies-regulation',
    source: 'judgment',
    target: 'regulation',
    label: 'applies',
    description: 'A dashed directed relationship.',
    directed: true,
    color: 'var(--lr-color-success)',
    dash: [7, 4],
    width: 2,
  },
];

const meta: Meta = {
  title: 'Graph',
  component: 'lr-graph',
  tags: ['autodocs'],
};
export default meta;
type Story = StoryObj;

export const Default: Story = {
  render: () => html`
    <lr-graph
      width="480"
      height="320"
      style="height: 20rem"
      .nodes=${nodes}
      .edges=${links}
    ></lr-graph>
  `,
};

export const DeclarativeFocus: Story = {
  render: () => html`
    <lr-graph
      .nodes=${nodes}
      .edges=${links}
      focus-node-id="b"
      width="480"
      height="320"
      style="height: 20rem"
      seed="42"
    ></lr-graph>
  `,
};

export const NarrowLongContent: Story = {
  name: 'Narrow long content (320px)',
  render: () => html`
    <div style="inline-size: 320px; max-inline-size: 100%;">
      <lr-graph
        aria-label="Long legal and scientific relationship labels in a narrow graph allocation"
        width="320"
        height="320"
        seed="42"
        with-edge-labels
        style="block-size: 20rem"
        .nodes=${[
          {
            id: 'unbroken-source-identifier-that-must-not-expand-the-allocation',
            label:
              'unbroken-source-identifier-that-must-not-expand-the-allocation',
            description:
              'A deliberately long source description used to exercise tooltip wrapping.',
          },
          {
            id: 'target',
            label: 'A target node with a long human-readable label',
            description:
              'A second deliberately long description for narrow tooltip containment.',
          },
        ] satisfies LyraGraphNode[]}
        .edges=${[
          {
            source:
              'unbroken-source-identifier-that-must-not-expand-the-allocation',
            target: 'target',
            label: 'a-very-long-relationship-label-without-natural-breaks',
            directed: true,
          },
        ] satisfies LyraGraphEdge[]}
      ></lr-graph>
    </div>
  `,
};

export const NormalizedLinkWidths: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Link widths are normalized consistently in SVG, canvas paint, and canvas picking: ' +
          'negative values clamp to zero and non-finite values use the 1.5 default. Zero-width ' +
          'links paint no stroke or arrowhead and stay outside keyboard navigation while their ' +
          'topology remains in the accessible summary. Use the arrow keys to move past them.',
      },
    },
  },
  render: () =>
    html`${(['svg', 'canvas'] as const).map(
      (renderer) => html`
        <lr-graph
          renderer=${renderer}
          width="480"
          height="320"
          seed="42"
          style="height: 20rem"
          .nodes=${nodes}
          .edges=${[
            { source: 'a', target: 'd', width: 0, directed: true },
            { source: 'a', target: 'b', width: Number.NaN },
            { source: 'a', target: 'c', width: -4 },
            { source: 'b', target: 'd', width: 2.5 },
          ] satisfies LyraGraphEdge[]}
        ></lr-graph>
      `
    )}`,
};

export const DimmedNeighborhood: Story = {
  name: 'Dimmed non-neighbors (controlled)',
  parameters: {
    docs: {
      description: {
        story:
          'dimmedNodeIds/dimmedEdgeIds are controlled -- the host computes the complement of a ' +
          "hovered node's neighbor set (e.g. from lr-node-enter) and assigns it back. This story " +
          'holds a static example: node "a" and its incident links stay at full opacity; everything ' +
          'else is dimmed via --lr-graph-dimmed-opacity.',
      },
    },
  },
  render: () => html`
    <lr-graph
      .nodes=${nodes}
      .edges=${links}
      .dimmedNodeIds=${['c', 'd']}
      .dimmedEdgeIds=${['b->d', 'c->d']}
      style="--lr-graph-dimmed-opacity: 0.15; width: 100%; height: 400px;"
    ></lr-graph>
  `,
};

export const ClickPosition: Story = {
  render: () => {
    const report = (
      event: CustomEvent<{ nodeId: string; x: number; y: number }>
    ) => {
      const output = (
        event.currentTarget as HTMLElement
      ).parentElement?.querySelector('output');
      if (output)
        output.textContent = `${event.detail.nodeId}: (${event.detail.x.toFixed(
          1
        )}, ${event.detail.y.toFixed(1)})`;
    };
    return html`
      <div>
        <lr-graph
          width="480"
          height="320"
          style="height: 20rem"
          seed="42"
          .nodes=${nodes}
          .edges=${links}
          @lr-node-activate=${report}
        ></lr-graph>
        <output>Click a node to inspect its local position.</output>
      </div>
    `;
  },
};

export const TunedForces: Story = {
  render: () => html`
    <lr-graph
      width="480"
      height="320"
      style="height: 20rem"
      charge-strength="-900"
      edge-distance="200"
      .nodes=${nodes}
      .edges=${links}
    ></lr-graph>
  `,
};

export const BoundedZoom: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Change the mounted graph bounds, then use the wheel to reach the new limits. SVG and canvas both apply the latest minimum and maximum.',
      },
    },
  },
  render: () =>
    html`${(['svg', 'canvas'] as const).map(
      (renderer) => html`
        <div>
          <button
            type="button"
            @click=${(event: Event) => {
              const graph = (
                event.currentTarget as HTMLElement
              ).parentElement!.querySelector<LyraGraph>('lr-graph')!;
              const constrained = graph.maxZoom !== 2;
              graph.minZoom = constrained ? 1 : 0.1;
              graph.maxZoom = constrained ? 2 : 8;
            }}
          >
            Toggle ${renderer} zoom bounds between 1–2 and 0.1–8
          </button>
          <lr-graph
            renderer=${renderer}
            width="480"
            height="320"
            style="height: 20rem"
            min-zoom="1"
            max-zoom="2"
            .nodes=${nodes}
            .edges=${links}
          ></lr-graph>
        </div>
      `
    )}`,
};

export const SeededLayout: Story = {
  render: () => html`
    <p>
      Both graphs below share <code>seed="42"</code> — reload the page or diff a
      screenshot across builds and their node positions are bit-identical,
      unlike the non-seeded <code>Default</code> story above.
    </p>
    <div style="display: flex; gap: 1rem; flex-wrap: wrap">
      <lr-graph
        width="320"
        height="240"
        style="height: 15rem"
        seed="42"
        .nodes=${nodes}
        .edges=${links}
      ></lr-graph>
      <lr-graph
        width="320"
        height="240"
        style="height: 15rem"
        seed="42"
        .nodes=${nodes}
        .edges=${links}
      ></lr-graph>
    </div>
  `,
};

export const DirectedRelationships: Story = {
  render: () => {
    const reportLink = (
      event: CustomEvent<{
        sourceNodeId: string;
        targetNodeId: string;
        edgeId?: string;
      }>
    ) => {
      const output = (
        event.currentTarget as HTMLElement
      ).parentElement?.querySelector('output');
      if (output) {
        output.textContent = `Activated ${
          event.detail.edgeId ?? 'unidentified link'
        }: ${event.detail.sourceNodeId} → ${event.detail.targetNodeId}`;
      }
    };

    return html`
      <div>
        <lr-graph
          aria-label="Legal citation relationships"
          width="520"
          height="320"
          seed="42"
          style="height: 20rem"
          .nodes=${relationshipNodes}
          .edges=${relationshipLinks}
          @lr-edge-activate=${reportLink}
        ></lr-graph>
        <output aria-live="polite"
          >Activate a link to inspect its stable id.</output
        >
      </div>
    `;
  },
};

const typedNodes: LyraGraphNode[] = [
  { id: 'collect', label: 'Collect', type: 'input', communityId: 'pipeline' },
  { id: 'rank', label: 'Rank', type: 'process', communityId: 'pipeline' },
  { id: 'answer', label: 'Answer', type: 'output', communityId: 'response' },
];

const typedLinks: LyraGraphEdge[] = [
  {
    id: 'collect-rank',
    source: 'collect',
    target: 'rank',
    label: 'feeds',
    directed: true,
  },
  {
    id: 'rank-answer',
    source: 'rank',
    target: 'answer',
    label: 'grounds',
    directed: true,
  },
];

const nodeTypes: LyraNodeTypeStyle[] = [
  { id: 'input', label: 'Input', shape: 'circle' },
  { id: 'process', label: 'Processing', shape: 'diamond' },
  { id: 'output', label: 'Output', shape: 'square' },
];

const communities: LyraGraphCommunity[] = [
  {
    id: 'pipeline',
    label: 'Retrieval pipeline',
    memberIds: ['collect', 'rank'],
  },
  { id: 'response', label: 'Response', memberIds: ['answer'] },
];

export const CanvasLayeredCommunities: Story = {
  parameters: {
    docs: {
      description: {
        story:
          'Canvas rendering, deterministic layered layout, node types, community hulls, and controlled multiple selection. The palette button changes inherited graph tokens; the canvas repaints without reassigning its data.',
      },
    },
  },
  render: () => {
    const showHover = (
      event: CustomEvent<{ nodeId?: string; edgeId?: string }>
    ) => {
      const output = (event.currentTarget as HTMLElement)
        .closest('.graph-canvas-demo')
        ?.querySelector('output');
      if (output)
        output.textContent = event.type.endsWith('-leave')
          ? 'Hover a node or link'
          : `Hovered ${event.detail.nodeId ? 'node' : 'link'}: ${
              event.detail.nodeId ?? event.detail.edgeId
            }`;
    };
    const applySelection = (
      event: CustomEvent<{ selectedNodeIds: string[]; selectedEdgeIds: string[] }>
    ) => {
      const graph = event.currentTarget as LyraGraph;
      graph.selectedNodeIds = event.detail.selectedNodeIds;
      graph.selectedEdgeIds = event.detail.selectedEdgeIds;
    };
    const togglePalette = (event: Event) => {
      const graph = (event.currentTarget as HTMLElement)
        .closest('.graph-canvas-demo')
        ?.querySelector('lr-graph') as LyraGraph | null;
      if (!graph) return;
      const alternate = graph.dataset['palette'] !== 'alternate';
      graph.dataset['palette'] = alternate ? 'alternate' : 'default';
      graph.style.setProperty(
        '--lr-graph-node-fill',
        alternate ? 'var(--lr-color-warning)' : 'var(--lr-color-brand)'
      );
      graph.style.setProperty(
        '--lr-graph-edge-color',
        alternate ? 'var(--lr-color-success)' : 'var(--lr-color-border)'
      );
    };

    return html`
      <div class="graph-canvas-demo" style="display:grid;gap:0.75rem">
        <button
          type="button"
          style="justify-self:start"
          @click=${togglePalette}
        >
          Toggle canvas palette
        </button>
        <output>Hover a node or link</output>
        <lr-graph
          label="Layered retrieval pipeline"
          renderer="canvas"
          layout="layered"
          selection-mode="multiple"
          with-edge-labels
          width="520"
          height="320"
          style="height:20rem"
          .nodes=${typedNodes}
          .edges=${typedLinks}
          .nodeTypes=${nodeTypes}
          .communities=${communities}
          .selectedNodeIds=${['rank']}
          @lr-selection-change=${applySelection}
          @lr-node-enter=${showHover}
          @lr-node-leave=${showHover}
          @lr-edge-enter=${showHover}
          @lr-edge-leave=${showHover}
        ></lr-graph>
      </div>
    `;
  },
};

export const ContainerFit: Story = {
  name: 'Fits its container (fit-to="container")',
  parameters: {
    docs: {
      description: {
        story:
          'With `fit-to="container"` the drawing space is the graph\'s own rendered content box ' +
          'rather than the numeric `width`/`height`, so the layout fills a responsive pane and ' +
          're-centres as that pane changes size. Drag the resizable wrapper to watch the drawing ' +
          'follow it; the settled node positions are kept across the resize.',
      },
    },
  },
  render: () => html`
    <div
      style="inline-size: 32rem; max-inline-size: 100%; block-size: 18rem; resize: both; overflow: hidden; border: var(--lr-border-width-thin) solid var(--lr-color-border);"
    >
      <lr-graph
        aria-label="Retrieval relationships filling their allocation"
        fit-to="container"
        seed="42"
        style="block-size: 100%"
        .nodes=${nodes}
        .edges=${links}
      ></lr-graph>
    </div>
  `,
};

export const CanvasKeyboardNavigation: Story = {
  parameters: { docs: { description: { story: 'The screen-reader data list shows 200 entries. Tab to the single virtual cursor, then use arrows, Home or End to reach any of the 300 nodes and 299 links.' } } },
  render: () => html`<lr-graph
    renderer="canvas" layout="layered" label="Document relationships"
    width="520" height="320" style="height:20rem"
    .nodes=${Array.from({ length: 300 }, (_, index) => ({ id: `n${index}`, label: `Document ${index + 1}` }))}
    .edges=${Array.from({ length: 299 }, (_, index) => ({ source: `n${index}`, target: `n${index + 1}` }))}
  ></lr-graph>`,
};

export const SpatialPerspective: Story = {
  parameters: { docs: { description: { story: 'True x/y/z positions with perspective, depth picking and an orbit camera. Drag to orbit; Shift-drag pans. Keyboard controls and the visible List view expose every item. No optional peer is needed.' } } },
  render: () => html`<lr-graph view="3d" label="Spatial relationships" height="520"
    .nodes=${[
      { id: 'core', label: 'Core', position: { x: 0, y: 0, z: 0 }, expandable: true },
      { id: 'near', label: 'Near', position: { x: 80, y: -30, z: 100 } },
      { id: 'far', label: 'Far', position: { x: -80, y: 30, z: -100 } },
      { id: 'above', label: 'Above', position: { x: 0, y: -120, z: -40 } },
    ]}
    .edges=${[
      { source: 'core', target: 'near', directed: true },
      { source: 'core', target: 'far', directed: true },
      { source: 'core', target: 'above', directed: true },
    ]}
  ></lr-graph>`,
};

export const SpatialCurves: Story = {
  parameters: { docs: { description: { story: 'Signed world-space curvature separates parallel directed relationships in 3D. Orbit and fit use the existing controls; the List view preserves every relationship.' } } },
  render: () => html`<lr-graph view="3d" label="Curved relationships" height="520" with-edge-labels
    .camera=${{ yaw: 0.65, pitch: 0.25, distance: 550, target: { x: 0, y: 0, z: 0 } }}
    .nodes=${[
      { id: 'source', label: 'Source', position: { x: -90, y: 0, z: 0 } },
      { id: 'target', label: 'Target', position: { x: 90, y: 0, z: 0 } },
      { id: 'related', label: 'Related', position: { x: 0, y: -100, z: -40 } },
    ]}
    .edges=${[
      { id: 'upper', source: 'source', target: 'target', curvature: 0.45, directed: true, label: 'Supports' },
      { id: 'lower', source: 'source', target: 'target', curvature: -0.45, directed: true, label: 'References', dash: [6, 3] },
      { id: 'straight', source: 'source', target: 'related', directed: true, label: 'Related' },
    ]}
  ></lr-graph>`,
};

export const SpatialNarrow: Story = {
  render: () => html`<div style="inline-size:20rem;max-inline-size:100%"><lr-graph
    view="3d" height="600" aria-label="Graph in a narrow panel"
    .nodes=${nodes.map((node, index) => ({ ...node, label: `Relationship with a long descriptive label ${index + 1}` }))}
    .edges=${links}
  ></lr-graph></div>`,
};

/** In a short host the drawing keeps half the height; the controls scroll in one row above it. */
export const SpatialSmallHost: Story = {
  render: () => html`<lr-graph view="3d" label="Small relationships" style="inline-size:320px;max-inline-size:100%;block-size:240px"
    .nodes=${nodes} .edges=${links}
  ></lr-graph>`,
};

export const VisibleGraphList: Story = {
  render: () => html`<lr-graph view="list" label="All relationships"
    .nodes=${Array.from({ length: 205 }, (_, index) => ({ id: `n${index}`, label: `Document ${index + 1}` }))}
    .edges=${[{ source: 'n0', target: 'n204', label: 'References the final document' }]}
  ></lr-graph>`,
};

/** A host can page a complete catalog while supplying only the current diagram neighborhood. */
export const SourceNavigator: Story = {
  render: () => {
    const count = 10_000;
    const node = (index: number) => ({ id: String(index), label: `Entity ${index + 1}` });
    const row = (index: number) => ({ key: `node:${index}`, order: index, value: { kind: 'node' as const, value: node(index) } });
    const source: GraphSource = {
      revision: 1,
      records: {
        revision: 1,
        query: async ({ query, pageNumber, pageSize }) => {
          const search = query.search.trim().replace(/^entity\s+/i, '');
          const target = Number(search) - 1;
          const filtered = search.length > 0;
          const total = query.kind === 'edges' ? 0 : filtered ? Number.isInteger(target) && target >= 0 && target < count ? 1 : 0 : count;
          const start = (pageNumber - 1) * pageSize;
          const rows = Array.from({ length: Math.max(0, Math.min(pageSize, total - start)) }, (_, offset) => row(filtered ? target : start + offset));
          return { rows, total, summary: { nodes: count, edges: 0 } };
        },
        lookup: async keys => keys.flatMap(key => {
          const index = Number(key.slice(5));
          return key === `node:${index}` && index >= 0 && index < count ? [row(index)] : [];
        }),
        locate: async key => {
          const index = Number(key.slice(5));
          return key === `node:${index}` && index >= 0 && index < count ? index : null;
        },
      },
      scene: async ({ centerKey }) => {
        const index = centerKey ? Number(centerKey.slice(5)) : 0;
        return { nodes: [{ key: `node:${index}`, value: node(index) }], edges: [], total: { nodes: count, edges: 0 }, coverage: 'neighborhood', worldBounds: null };
      },
    };
    return html`<lr-graph view="list" style="height: 30rem" .graphSource=${source}></lr-graph>`;
  },
};


/** The optional companion is downloaded only for this explicit 3D preference. */
export const WebglSpatial: Story = {
  render: () => html`<lr-graph view="3d" engine="webgl" style="height:30rem"
    .nodes=${[{ id: 'a', label: 'First', position: { x: -80, y: 0, z: 40 } }, { id: 'b', label: 'Second', position: { x: 80, y: 0, z: -40 } }]}
    .edges=${[{ id: 'a-b', source: 'a', target: 'b', directed: true, label: 'Connects' }]} with-edge-labels></lr-graph>`,
};

export const WebglTypedColumns: Story = {
  render: () => {
    const count = 12000;
    const ids = Array.from({ length: count }, (_, row) => `node-${row}`);
    const x = new Float32Array(count), y = new Float32Array(count), z = new Float32Array(count), category = new Uint16Array(count);
    for (let row = 0; row < count; row++) { const angle = row * 2.399963229728653; x[row] = Math.cos(angle) * Math.sqrt(row) * 3; y[row] = Math.sin(angle) * Math.sqrt(row) * 3; z[row] = row % 101 - 50; category[row] = row % 3; }
    const source = Uint32Array.from({ length: count - 1 }, (_, row) => row), target = Uint32Array.from(source, (row) => row + 1);
    return html`<lr-graph view="3d" engine="webgl" style="height:30rem" .graphColumns=${{ ids, x, y, z, source, target, category, categories: ['First', 'Second', 'Third'] }}></lr-graph>`;
  },
};


const tetrahedronBody: LyraGraphNodeMesh = (() => {
  const vertices = [[0.5, 0.5, 0.5], [-0.5, -0.5, 0.5], [-0.5, 0.5, -0.5], [0.5, -0.5, -0.5]];
  const positions: number[] = [], normals: number[] = [];
  for (const face of [[0, 1, 2], [0, 3, 1], [0, 2, 3], [1, 3, 2]]) {
    const a = vertices[face[0]!]!, b = vertices[face[1]!]!, c = vertices[face[2]!]!;
    const u = b.map((value, axis) => value - a[axis]!), v = c.map((value, axis) => value - a[axis]!);
    let normal = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!, u[0]! * v[1]! - u[1]! * v[0]!];
    const outward = normal.reduce((sum, value, axis) => sum + value * a[axis]!, 0) > 0;
    positions.push(...a, ...(outward ? b : c), ...(outward ? c : b));
    if (!outward) normal = normal.map(value => -value);
    const length = Math.hypot(...normal); normals.push(...normal.map(value => value / length));
  }
  return { positions: new Float32Array(positions), normals: new Float32Array(normals) };
})();
const tetrahedronRenderer: LyraGraphNodeRenderer = ({ id }) => id === 'standard' ? null : tetrahedronBody;

export const SpatialCustomNodes: Story = {
  parameters: { docs: { description: { story: 'A synchronous nodeRenderer supplies bounded XYZ triangle bodies. Orbit to see face shading and depth. The standard node keeps its ordinary body; List retains every label and action.' } } },
  render: () => html`<lr-graph view="3d" engine="webgl" label="Custom spatial nodes" height="520"
    .nodeRenderer=${tetrahedronRenderer}
    .camera=${{ yaw: 0.5, pitch: 0.25, distance: 260, target: { x: 0, y: 0, z: 0 } }}
    .nodes=${[
      { id: 'first', label: 'First tetrahedron', radius: 24, position: { x: -55, y: 0, z: 20 } },
      { id: 'second', label: 'Second tetrahedron', radius: 24, position: { x: 55, y: 0, z: -20 } },
      { id: 'standard', label: 'Standard body', position: { x: 0, y: -60, z: 0 }, expandable: true },
    ]}
    .edges=${[{ source: 'first', target: 'second', directed: true, curvature: 0.4 }, { source: 'first', target: 'standard' }]}
  ></lr-graph>`,
};

export const SpatialGlow: Story = {
  args: { glow: true },
  argTypes: { glow: { control: 'boolean' } },
  parameters: { docs: { description: { story: 'Glow adds a static soft halo through an optional image-space pass. Toggle the control to compare. Picking and keyboard/List actions stay unchanged; forced colors suppresses the halo.' } } },
  render: (args) => html`<lr-graph view="3d" engine="webgl" label="Spatial graph with optional glow" height="520" .glow=${args['glow'] === true}
    .nodes=${[
      { id: 'a', label: 'Source', position: { x: -60, y: 0, z: 0 } },
      { id: 'b', label: 'Target', position: { x: 60, y: 0, z: 20 } },
      { id: 'c', label: 'Related', position: { x: 0, y: -70, z: -20 } },
    ]}
    .edges=${[{ source: 'a', target: 'b', directed: true, curvature: 0.4 }, { source: 'a', target: 'c' }]}
  ></lr-graph>`,
};

// Directed acyclic layout example: positions computed with the granular lyra-3d helper.
const fixtureNodes: LyraGraphNode[] = [
  { id: 'input', label: 'Input' },
  { id: 'parse', label: 'Parse' },
  { id: 'validate', label: 'Validate' },
  { id: 'build', label: 'Build' },
  { id: 'publish', label: 'Publish' },
];
const fixtureEdges: LyraGraphEdge[] = [
  { id: 'input-parse', source: 'input', target: 'parse', directed: true, label: 'Read' },
  { id: 'input-validate', source: 'input', target: 'validate', directed: true, label: 'Check' },
  { id: 'parse-build', source: 'parse', target: 'build', directed: true, label: 'Compile', curvature: 0.3 },
  { id: 'parse-build-cache', source: 'parse', target: 'build', directed: true, label: 'Cache', curvature: -0.3 },
  { id: 'validate-build', source: 'validate', target: 'build', directed: true, label: 'Approve' },
  { id: 'build-publish', source: 'build', target: 'publish', directed: true, label: 'Ship' },
];
const directions: readonly GraphDagDirection[] = ['x', '-x', 'y', '-y', 'z', '-z'];
type Fixture = 'diamond' | 'empty' | 'cycle';

class DagExampleDirective extends AsyncDirective {
  private graph?: LyraGraph;
  private controller?: AbortController;
  private generation = 0;
  private direction: GraphDagDirection = 'y';
  private fixture: Fixture = 'diamond';
  private nodes: LyraGraphNode[] = fixtureNodes;
  private edges: LyraGraphEdge[] = fixtureEdges;
  private status = 'Preparing directed graph…';
  private ranks = '';

  override render(): TemplateResult {
    return this.template();
  }

  private readonly bindGraph = (element?: Element): void => {
    const graph = element as LyraGraph | undefined;
    if (!graph || graph === this.graph) return;
    this.graph = graph;
    queueMicrotask(() => { if (this.isConnected && graph.isConnected) void this.recompute(); });
  };

  private current(generation: number, controller: AbortController): boolean {
    return this.isConnected && !!this.graph?.isConnected && generation === this.generation && !controller.signal.aborted;
  }

  private async recompute(): Promise<void> {
    this.controller?.abort();
    const controller = new AbortController();
    this.controller = controller;
    const generation = ++this.generation;
    const fixture = this.fixture;
    const direction = this.direction;
    this.status = 'Computing directed graph…';
    this.setValue(this.template());
    try {
      const { layoutGraphDagAsync, GraphDagLayoutError } = await import('@aceshooting/lyra-3d/graph-layout');
      if (!this.current(generation, controller)) return;
      const nodes = fixture === 'empty' ? [] : fixtureNodes;
      const edges = fixture === 'empty' ? [] : fixture === 'cycle'
        ? [...fixtureEdges, { id: 'publish-input', source: 'publish', target: 'input', directed: true }]
        : fixtureEdges;
      const rows = new Map(nodes.map((node, row) => [node.id, row]));
      // These columns stay unchanged while the asynchronous helper borrows them.
      const source = Uint32Array.from(edges, edge => rows.get(edge.source)!);
      const target = Uint32Array.from(edges, edge => rows.get(edge.target)!);
      try {
        const result = await layoutGraphDagAsync({ nodeCount: nodes.length, source, target }, { direction }, { signal: controller.signal });
        if (!this.current(generation, controller)) return;
        this.nodes = nodes.map((node, row) => Object.freeze({ ...node, position: Object.freeze({
          x: result.positions[row * 3]!, y: result.positions[row * 3 + 1]!, z: result.positions[row * 3 + 2]!,
        }) }));
        this.edges = [...edges];
        this.ranks = nodes.map((node, row) => `${node.label}: ${result.ranks[row]}`).join('; ');
        this.status = nodes.length ? `${result.layerCount} layers along ${direction}. Supplied positions stay pinned.` : 'No nodes in this graph. Choose Diamond to restore the example.';
        this.setValue(this.template());
        const graph = this.graph;
        if (!graph) return;
        await graph.updateComplete;
        if (!this.current(generation, controller) || this.graph !== graph) return;
        if (nodes.length) graph.fit();
      } catch (error) {
        if (!this.current(generation, controller)) return;
        this.status = error instanceof GraphDagLayoutError && error.code === 'cyclic-graph'
          ? 'Cycle refused. The previous graph is retained; choose Diamond to recover.'
          : 'Layout unavailable. The previous graph and its List view remain available.';
        this.setValue(this.template());
      }
    } catch {
      if (!this.current(generation, controller)) return;
      this.status = 'Layout helper unavailable. Use the graph’s List view to read the relationships.';
      this.setValue(this.template());
    } finally {
      if (this.controller === controller) this.controller = undefined;
    }
  }

  protected override disconnected(): void {
    ++this.generation;
    this.controller?.abort();
    this.controller = undefined;
  }

  protected override reconnected(): void {
    queueMicrotask(() => { if (this.isConnected && this.graph?.isConnected) void this.recompute(); });
  }

  private readonly changeDirection = (event: Event): void => {
    const value = (event.currentTarget as LyraSelect).value;
    if (typeof value !== 'string' || !directions.includes(value as GraphDagDirection)) return;
    this.direction = value as GraphDagDirection;
    void this.recompute();
  };

  private readonly changeFixture = (event: Event): void => {
    const value = (event.currentTarget as LyraSelect).value;
    if (value !== 'diamond' && value !== 'empty' && value !== 'cycle') return;
    this.fixture = value;
    void this.recompute();
  };

  private template(): TemplateResult {
    return html`
      <section aria-label="Directed acyclic graph example" style="display:grid;gap:var(--lr-space-m);min-inline-size:0">
        <div style="display:flex;flex-wrap:wrap;align-items:end;gap:var(--lr-space-m)">
          <lr-select label="Layer direction" .value=${this.direction} @lr-change=${this.changeDirection}>
            ${directions.map(direction => html`<lr-option value=${direction}>${direction}</lr-option>`)}
          </lr-select>
          <lr-select label="Graph fixture" .value=${this.fixture} @lr-change=${this.changeFixture}>
            <lr-option value="diamond">Diamond</lr-option>
            <lr-option value="empty">Empty graph</lr-option>
            <lr-option value="cycle">Cyclic graph</lr-option>
          </lr-select>
          <lr-button type="button" @click=${() => { void this.recompute(); }}>Recompute</lr-button>
        </div>
        <p role="status">${this.status}</p>
        ${this.nodes.length ? html`<p>Longest-path ranks: ${this.ranks || 'awaiting layout'}</p>` : html`<p>The empty graph has no relationships to display.</p>`}
        <lr-graph ${ref(this.bindGraph)}
          view="3d" label="Directed build pipeline" height="520" with-edge-labels
          style="inline-size:100%;min-inline-size:0"
          .nodes=${this.nodes} .edges=${this.edges}
        ></lr-graph>
      </section>
    `;
  }
}
const dagExample = directive(DagExampleDirective);

export const DirectedAcyclicLayout: StoryObj = {
  name: 'Directed acyclic layout',
  parameters: { docs: { description: { story:
    'Opt into the granular DAG helper to compute owned Float32 xyz positions in stable node-row order. ' +
    'The asynchronous helper cooperatively schedules main-thread work; input columns remain immutable until it settles. ' +
    'Axis changes cancel superseded requests. Cycles preserve the previous accepted graph. ' +
    'The built-in Canvas3D renderer needs no renderer peer; existing Fit and List controls remain available. ' +
    'An optional WebGL renderer can use the same explicit positions. Relayout is an explicit action.'
  } } },
  render: () => html`${dagExample()}`,
};
