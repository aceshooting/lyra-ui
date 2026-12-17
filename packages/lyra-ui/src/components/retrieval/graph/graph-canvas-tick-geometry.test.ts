import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { NODE_COUNT_TIMEOUT, type LyraGraph } from '../../../../test/graph-test-support.js';

type Point = { x: number; y: number };
type SceneShape = {
  nodes: Point[];
  nodeLabels: (Point & { text: string })[];
  expandIndicators?: Point[];
  focusHalo?: Point & { r: number };
  hulls: { d: string }[];
  edgeLabels: (Point & { text: string })[];
};
type SimNode = { id: string; x?: number; y?: number };
type Internals = {
  simNodes: SimNode[];
  canvasSurface: { canvasScene?: SceneShape; };
  scene: { simulation?: { stop(): void; on(name: 'tick'): (() => void) | undefined }; };
};

async function settledCanvasGraph(): Promise<{ el: LyraGraph; internals: Internals }> {
  const el = await fixture<LyraGraph>(html`<lr-graph
    renderer="canvas"
    with-edge-labels
    focus-node-id="a"
    width="400"
    height="300"
    style="width:400px;height:300px"
  ></lr-graph>`);
  el.nodes = [
    { id: 'a', label: 'Alpha', expandable: true },
    { id: 'b', label: 'Beta' },
    { id: 'c', label: 'Gamma' },
  ];
  el.edges = [{ source: 'a', target: 'b', label: 'x' }, { source: 'b', target: 'c' }];
  el.communities = [{ id: 'team', memberIds: ['a', 'b', 'c'] }];
  await el.updateComplete;
  const internals = el as unknown as Internals;
  await waitUntil(() => !!el.shadowRoot!.querySelector('canvas'), 'canvas rendered', { timeout: NODE_COUNT_TIMEOUT });
  internals.scene.simulation?.stop();
  await waitUntil(() => !!internals.canvasSurface.canvasScene, 'canvas scene built', { timeout: NODE_COUNT_TIMEOUT });
  return { el, internals };
}

describe('lr-graph canvas renderer: per-tick geometry refresh', () => {
  it('moves every cached scene primitive with its simulated node on a tick without rebuilding the scene', async () => {
    const { internals } = await settledCanvasGraph();
    const scene = internals.canvasSurface.canvasScene!;
    const tick = internals.scene.simulation!.on('tick')!;
    const byId = new Map(internals.simNodes.map((node) => [node.id, node]));
    const placements: Record<string, Point> = { a: { x: 20, y: 30 }, b: { x: 220, y: 30 }, c: { x: 220, y: 230 } };
    for (const [id, point] of Object.entries(placements)) Object.assign(byId.get(id)!, point);
    const hullBefore = scene.hulls[0]!.d;

    tick();

    // The tick updates the cached scene in place.
    expect(internals.canvasSurface.canvasScene).to.equal(scene);
    const nodeIndex = internals.simNodes.findIndex((node) => node.id === 'a');
    expect(scene.nodes[nodeIndex]).to.include({ x: 20, y: 30 });
    const alphaLabel = scene.nodeLabels.find((label) => label.text === 'Alpha')!;
    expect(alphaLabel.y).to.equal(30);
    expect(alphaLabel.x).to.be.greaterThan(20 + 2);
    expect(scene.expandIndicators).to.have.length(1);
    expect(scene.expandIndicators![0]).to.include({ x: 20, y: 30 });
    expect(scene.focusHalo).to.include({ x: 20, y: 30 });
    expect(scene.hulls[0]!.d).to.not.equal(hullBefore);
    // The single-character label fits its 200px edge.
    expect(scene.edgeLabels.map((label) => label.text)).to.deep.equal(['x']);
  });

  it('drops an edge label from the refreshed scene once its edge becomes too short for the text', async () => {
    const { internals } = await settledCanvasGraph();
    const scene = internals.canvasSurface.canvasScene!;
    const byId = new Map(internals.simNodes.map((node) => [node.id, node]));
    Object.assign(byId.get('a')!, { x: 100, y: 100 });
    Object.assign(byId.get('b')!, { x: 100.5, y: 100 });
    internals.scene.simulation!.on('tick')!();
    expect(scene.edgeLabels).to.deep.equal([]);
  });
  it('updates and clears the canvas focus halo when only the focused node changes', async () => {
    const { el, internals } = await settledCanvasGraph();
    const scene = internals.canvasSurface.canvasScene!;
    const alpha = internals.simNodes.find(node => node.id === 'a')!;
    const beta = internals.simNodes.find(node => node.id === 'b')!;
    expect(scene.focusHalo).to.include({ x: alpha.x, y: alpha.y });

    el.focusNodeId = 'b';
    await el.updateComplete;
    expect(internals.canvasSurface.canvasScene === scene).to.equal(true);
    expect(scene.focusHalo).to.include({ x: beta.x, y: beta.y });

    el.focusNodeId = null;
    await el.updateComplete;
    expect(internals.canvasSurface.canvasScene === scene).to.equal(true);
    expect(scene.focusHalo).to.equal(undefined);
  });
});

describe('lr-graph SVG renderer: per-tick geometry refresh', () => {
  it('moves an expandable node and restores its edge label when its edge becomes long enough', async () => {
    const el = await fixture<LyraGraph>(html`<lr-graph with-edge-labels seed="3"
      width="400" height="300" style="width:400px;height:300px"
      .nodes=${[{ id: 'a', label: 'Alpha', expandable: true }, { id: 'b', label: 'Beta' }]}
      .edges=${[{ source: 'a', target: 'b', label: 'Related' }]}
    ></lr-graph>`);
    const root = el.shadowRoot!;
    await waitUntil(() => !!root.querySelector('[part="expand-indicator"]') && !!root.querySelector('[part="link-label"]'),
      'the SVG scene has drawn an indicator and an edge label', { timeout: NODE_COUNT_TIMEOUT });
    const internals = el as unknown as Internals;
    internals.scene.simulation!.stop();
    const tick = internals.scene.simulation!.on('tick')!;
    const byId = new Map(internals.simNodes.map(node => [node.id, node]));
    const indicator = root.querySelector('[part="expand-indicator"]')!;
    const edgeLabel = root.querySelector('[part="link-label"]')!;
    const edge = root.querySelector('[part="link"]')!;
    const hit = root.querySelector('[data-hit-area="link"]')!;

    Object.assign(byId.get('a')!, { x: 100, y: 120 });
    Object.assign(byId.get('b')!, { x: 100.5, y: 120 });
    tick();
    expect(indicator.getAttribute('transform')).to.equal('translate(100,120)');
    expect(edgeLabel.getAttribute('visibility')).to.equal('hidden');

    Object.assign(byId.get('a')!, { x: 30, y: 180 });
    Object.assign(byId.get('b')!, { x: 330, y: 180 });
    tick();
    expect(indicator.getAttribute('transform')).to.equal('translate(30,180)');
    expect(edgeLabel.getAttribute('visibility')).to.equal('visible');
    expect(edgeLabel.textContent).to.equal('Related');
    expect(edgeLabel.getAttribute('x')).to.equal('180');
    for (const coordinate of ['x1', 'y1', 'x2', 'y2']) {
      expect(hit.getAttribute(coordinate)).to.equal(edge.getAttribute(coordinate));
    }
    expect(root.querySelector('[part="link-label"]') === edgeLabel).to.equal(true);
  });
});
