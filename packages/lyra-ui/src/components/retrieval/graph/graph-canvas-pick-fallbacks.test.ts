import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { twoFrames } from '../../../../test/frames.js';
import { asTestGraph, graphWork, NODE_COUNT_TIMEOUT } from '../../../../test/graph-test-support.js';
import type { LyraGraphEdge, LyraGraphNode } from './graph-model.js';
import type { LyraGraph } from './graph.class.js';
import '../../lr-graph.js';

async function mount(nodes: LyraGraphNode[], edges: LyraGraphEdge[] = [], configure: (el: LyraGraph) => void = () => undefined): Promise<LyraGraph> {
  const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" width="600" height="400" style="width:600px;height:400px"></lr-graph>`);
  configure(el);
  el.nodes = nodes;
  el.edges = edges;
  await el.updateComplete;
  const work = graphWork(el);
  await waitUntil(() => (el.shadowRoot!.querySelector('canvas')?.width ?? 0) > 0 && work.scene.simNodes.length === nodes.length
    && work.canvasSurface.canvasScene, 'graph painted', { timeout: NODE_COUNT_TIMEOUT });
  work.scene.simulation?.stop();
  return el;
}
const id = (index: number): string => `n${index}`;

describe('graph canvas picking and painting fallbacks', () => {
  it('finds nodes and links of a large graph by geometry while its pick canvas is out of date', async () => {
    const count = 700;
    // Links between the first nodes: right to left, upwards, and between two nodes on one spot.
    const edges: LyraGraphEdge[] = [{ id: 'back', source: id(0), target: id(1) }, { id: 'up', source: id(2), target: id(3) }, { id: 'spot', source: id(4), target: id(5) },
      ...Array.from({ length: 400 }, (_, index) => ({ id: `far${index}`, source: id(index + 10), target: id(index + 11) }))];
    const el = await mount(Array.from({ length: count }, (_, index) => ({ id: id(index), label: id(index) })), edges, graph => { graph.nodeLabels = 'none'; graph.seed = 1; });
    const { canvasSurface, scene, viewport } = graphWork(el);
    const places = [[500, 40], [60, 40], [300, 360], [300, 120], [560, 380], [560, 380]] as const;
    scene.simNodes.forEach((node, index) => {
      [node.x, node.y] = places[index] ?? [-5000 - index * 40, -5000];
      Object.assign(node, { radius: 6 });
    });
    scene.syncLastPositions();
    Object.assign(viewport.canvasCamera, { x: 0, y: 0, k: 1 });
    const rect = el.shadowRoot!.querySelector('canvas')!.getBoundingClientRect();
    const at = (x: number, y: number) => {
      canvasSurface.pickDirty = true;
      const hit = canvasSurface.hitTest(rect.left + x, rect.top + y);
      return hit?.kind === 'node' ? hit.node.id : hit?.kind === 'link' ? hit.link.id : hit?.kind;
    };
    expect(at(500, 40)).to.equal(id(0));
    expect(at(280, 41)).to.equal('back');
    expect(at(301, 240)).to.equal('up');
    expect(at(180, 200)).to.equal(undefined);
    expect(at(-20, -20)).to.equal(undefined);
    // Without coordinates a node is drawn, and so found, at the origin.
    scene.simNodes[0]!.x = undefined;
    scene.simNodes[0]!.y = undefined;
    scene.syncLastPositions();
    expect(at(1, 1)).to.equal(id(0));
  });

  it('draws nodes, their labels and the focus ring at the origin until the layout places them', async () => {
    const el = await mount([{ id: 'a', label: 'Alpha', expandable: true } as LyraGraphNode, { id: 'b', label: 'Beta' }], [{ source: 'a', target: 'b' }], graph => {
      graph.nodeLabels = 'always';
      graph.focusNodeId = 'a';
    });
    const { canvasSurface, scene } = graphWork(el);
    const drawn = canvasSurface.canvasScene!;
    const [first, second] = scene.simNodes;
    Object.assign(first!, { x: undefined, y: undefined });
    Object.assign(second!, { x: 70, y: 30 });
    canvasSurface.refreshCanvasGeometry(drawn);
    expect(drawn.nodes.map(({ x, y }) => [x, y])).to.deep.equal([[0, 0], [70, 30]]);
    expect(drawn.nodeLabels.map(({ y }) => y)).to.deep.equal([0, 30]);
    expect(drawn.nodeLabels[0]!.x).to.equal(scene.nodeRadius(first!) + 2);
    if (drawn.focusHalo) expect([drawn.focusHalo.x, drawn.focusHalo.y]).to.deep.equal([0, 0]);
    expect(drawn.expandIndicators!.every(({ x, y }) => x === 0 && y === 0)).to.equal(true);
  });

  it('answers no pointer and schedules no paint after the 2D canvas has given way to the list', async () => {
    const el = await mount([{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]);
    const { canvasSurface } = graphWork(el);
    const rect = el.getBoundingClientRect();
    el.view = 'list';
    await el.updateComplete;
    await twoFrames();
    expect(el.shadowRoot!.querySelector('[part="spatial-list"]') !== null).to.equal(true);
    canvasSurface.scheduleCanvasDraw();
    expect(canvasSurface.canvasDrawFrame.pending).to.equal(false);
    canvasSurface.redrawPickCanvas();
    canvasSurface.bindCanvasZoom();
    canvasSurface.updateCanvasTooltip(undefined, rect.left, rect.top);
    expect(canvasSurface.hitTest(rect.left + 5, rect.top + 5)).to.equal(undefined);
    expect(canvasSurface.nodeAtCanvasPoint(rect.left + 5, rect.top + 5)).to.equal(undefined);
  });

  it('adds the position of a node the layout has only just placed to the ones it keeps', async () => {
    const el = await mount([{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }]);
    const scene = graphWork(el).scene as unknown as { lastPositionRefs: { x: number; y: number }[]; lastPositionById: Map<string, { x: number; y: number }>;
      layoutRevision: number; syncLastPositions(): void };
    const nodes = asTestGraph(el).simNodes;
    Object.assign(nodes[0]!, { x: 12, y: 34 });
    scene.lastPositionRefs.length = 0;
    scene.lastPositionById.delete('a');
    const before = scene.layoutRevision;
    scene.syncLastPositions();
    expect(scene.lastPositionById.get('a')).to.deep.equal({ x: 12, y: 34 });
    expect(scene.lastPositionRefs[0] === scene.lastPositionById.get('a')).to.equal(true);
    expect(scene.layoutRevision).to.equal(before + 1);
  });

  it('settles a large force layout in frames, waits while the pointer hovers, and stops when hidden', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" node-labels="none" width="600" height="400" style="width:600px;height:400px"></lr-graph>`);
    el.nodes = Array.from({ length: 1500 }, (_, index) => ({ id: id(index), label: id(index) }));
    await el.updateComplete;
    const { scene } = graphWork(el);
    await waitUntil(() => scene.simulation && scene.simNodes.length === 1500, 'large layout started', { timeout: NODE_COUNT_TIMEOUT });
    const force = scene as unknown as { pauseLargeForceForHover(): void; resumeLargeForceLoop(): void; stopLargeForceLoop(): void };
    const sim = scene.simulation!;
      force.stopLargeForceLoop();
      sim.alpha(1);
      force.pauseLargeForceForHover();
      force.resumeLargeForceLoop();
      await twoFrames();
      expect(sim.alpha(), 'nothing moves under the pointer').to.equal(1);
      await waitUntil(() => sim.alpha() < 1, 'layout goes on after the pointer rests', { timeout: NODE_COUNT_TIMEOUT });
    force.stopLargeForceLoop();
    sim.alpha(1);
    force.resumeLargeForceLoop();
    el.view = 'list';
    await twoFrames();
    expect(sim.alpha()).to.equal(1);
  });
});
