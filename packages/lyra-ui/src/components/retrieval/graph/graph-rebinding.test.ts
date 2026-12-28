import { expectDevWarning } from '../../../../test/expected-dev-warnings.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraGraph } from '../../lr-graph.js';
import { asTestGraph, graphWork, type GraphSimulationNode } from '../../../../test/graph-test-support.js';

const nodeTypes = [
  { id: 'person', label: 'Person' },
  { id: 'place', label: 'Place' },
];
const nodes = [
  { id: 'a', label: 'Alpha', type: 'person' },
  { id: 'b', label: 'Beta', type: 'place' },
];
const edges = [{ id: 'ab', source: 'a', target: 'b' }];

async function forceGraph(renderer: 'svg' | 'canvas'): Promise<LyraGraph> {
  const graph = await fixture<LyraGraph>(html`
    <lr-graph
      renderer=${renderer}
      width="400"
      height="300"
      style="width:400px;height:300px"
      .nodes=${nodes}
      .edges=${edges}
      .nodeTypes=${nodeTypes}
    ></lr-graph>
  `);
  await waitUntil(() => graph.getNodePosition('b') != null, 'graph positioned', {
    timeout: 5000,
  });
  graphWork(graph).scene.simulation?.stop();
  return graph;
}

function liveNode(graph: LyraGraph, id: string): GraphSimulationNode {
  return asTestGraph(graph).simNodes.find((node) => node.id === id)!;
}

describe('lr-graph rebinding and rebuilds', () => {
  it('keeps the preset viewport across data and filter changes after the initial fit', async () => {
    const graph = await forceGraph('canvas');
    graph.layout = 'preset';
    graph.nodes = nodes.map((node, i) => ({ ...node, x: 1000 + i * 900, y: 2000 }));
    await graph.updateComplete;
    const { viewport } = graphWork(graph);
    expect(viewport.canvasCamera.k).to.be.lessThan(1);
    await graph.focusNode('a', { zoom: 2 });
    const camera = { ...viewport.canvasCamera };
    expect(camera.k).to.equal(2);
    graph.edges = [];
    await graph.updateComplete;
    expect(viewport.canvasCamera).to.deep.equal(camera);
    graph.nodes = [...graph.nodes, { id: 'c', x: 3000, y: 2000 }];
    await graph.updateComplete;
    expect(viewport.canvasCamera).to.deep.equal(camera);
    graph.hiddenTypes = ['place'];
    await graph.updateComplete;
    expect(viewport.canvasCamera).to.deep.equal(camera);
  });

  for (const kind of ['node', 'link'] as const) {
    it(`keeps SVG ${kind} hover on the same item on reorder and ends it on removal`, async () => {
      const graph = await forceGraph('svg');
      graph.edges = [...edges, { id: 'ba', source: 'b', target: 'a' }];
      await graph.updateComplete;
      const parts = () => graph.shadowRoot!.querySelectorAll(`[part="${kind}"]`);
      const first = parts()[0]!;
      const leaves: string[] = [];
      graph.addEventListener('lr-node-leave', e => leaves.push(e.detail.nodeId));
      graph.addEventListener('lr-edge-leave', e => leaves.push(e.detail.edgeId!));
      first.dispatchEvent(new MouseEvent('mouseenter'));
      graph.nodes = [...nodes].reverse();
      graph.edges = [...graph.edges].reverse();
      await graph.updateComplete;
      expect([...parts()].map(el => el.hasAttribute('data-hovered'))).to.deep.equal([false, true]);
      expect(leaves).to.deep.equal([]);
      first.dispatchEvent(new MouseEvent('mouseleave'));
      const id = kind === 'node' ? 'a' : 'ab';
      expect(leaves).to.deep.equal([id]);
      first.dispatchEvent(new MouseEvent('mouseenter'));
      graph.hiddenTypes = ['person'];
      await graph.updateComplete;
      expect(first.hasAttribute('data-hovered')).to.equal(false);
      expect(leaves).to.deep.equal([id, id]);
    });
  }

  it('ends SVG edge hover when an edge loses its hit area and allows hover again on restore', async () => {
    const graph = await forceGraph('svg');
    const link = () => graph.shadowRoot!.querySelector('[part="link"]')!;
    const events: string[] = [];
    graph.addEventListener('lr-edge-enter', e => events.push(`enter ${e.detail.edgeId}`));
    graph.addEventListener('lr-edge-leave', e => events.push(`leave ${e.detail.edgeId}`));
    link().dispatchEvent(new MouseEvent('mouseenter'));
    graph.edges = [{ ...edges[0]!, width: 0 }];
    await graph.updateComplete;
    expect(link().hasAttribute('data-hovered')).to.equal(false);
    expect(events).to.deep.equal(['enter ab', 'leave ab']);
    graph.edges = edges;
    await graph.updateComplete;
    link().dispatchEvent(new MouseEvent('mouseenter'));
    expect(events).to.deep.equal(['enter ab', 'leave ab', 'enter ab']);
  });

  for (const [title, quick] of [
    ['paints a dragged SVG node while a large force layout is settled', false],
    ['retains a large SVG drag released before the next tick', true],
  ] as const) {
    it(title, async () => {
      expectDevWarning('lr-graph-svg-scale');
      const graph = await forceGraph('svg');
      graph.nodes = [...nodes, ...Array.from({ length: 1498 }, (_, i) => ({ id: String(i) }))];
      await graph.updateComplete;
      const { scene } = graphWork(graph);
      scene.stopLargeForceLoop();
      scene.simulation!.alpha(0);
      const element = graph.shadowRoot!.querySelector('[part="node"]')!;
      const before = element.getAttribute('cx');
      const mouse = (type: string, clientX: number) => new MouseEvent(type, {
        bubbles: true, cancelable: true, view: window, clientX, clientY: 100,
      });
      let target: number | null | undefined;
      element.dispatchEvent(mouse('mousedown', 100));
      try {
        window.dispatchEvent(mouse('mousemove', 150));
        target = liveNode(graph, 'a').fx;
        expect(target).to.be.a('number');
        expect(String(target)).to.not.equal(before);
        if (!quick) await waitUntil(() => element.getAttribute('cx') === String(target), 'node follows the pointer before release');
      } finally {
        window.dispatchEvent(mouse('mouseup', 150));
      }
      expect(element.getAttribute('cx')).to.equal(String(target));
      expect(graph.getNodePosition('a')?.x).to.equal(target);
      expect(liveNode(graph, 'a').fx).to.equal(null);
    });
  }

  it('keeps the running layout when hiddenTypes is re-bound with the same ids', async () => {
    const graph = await forceGraph('svg');
    graph.hiddenTypes = ['place'];
    await graph.updateComplete;
    const internals = graphWork(graph);
    const simulation = internals.scene.simulation;
    expect(simulation).to.not.equal(undefined);
    graph.hiddenTypes = ['place'];
    await graph.updateComplete;
    expect(internals.scene.simulation === simulation, 'same simulation').to.equal(true);
    graph.hiddenTypes = [];
    await graph.updateComplete;
    expect(internals.scene.simulation === simulation, 'a real change rebuilds').to.equal(false);
  });

  it('draws SVG nodes where a restored layout puts them after they were moved', async () => {
    const graph = await forceGraph('svg');
    const saved = nodes.map((node, i) => ({ ...node, x: 50 + i * 100, y: 60 }));
    const drawn = () => [...graph.shadowRoot!.querySelectorAll('[part="node"]')].map((el) => Number(el.getAttribute('cx')));
    graph.layout = 'preset';
    graph.nodes = saved;
    await graph.updateComplete;
    expect(drawn()).to.deep.equal([50, 150]);
    // A drag or a tick writes to the elements only.
    const { scene, svgSurface } = graphWork(graph);
    scene.simNodes[0]!.x = 300;
    svgSurface.tick();
    expect(drawn()).to.deep.equal([300, 150]);
    graph.nodes = saved.map((node) => ({ ...node }));
    await graph.updateComplete;
    expect(graph.getNodePosition('a')?.x).to.equal(50);
    expect(drawn()).to.deep.equal([50, 150]);
  });

  it('closes the hover of a node that a rebuild removes, in both renderers', async () => {
    for (const renderer of ['svg', 'canvas'] as const) {
      const graph = await forceGraph(renderer);
      const leaves: string[] = [];
      graph.addEventListener('lr-node-leave', (event) =>
        leaves.push((event as CustomEvent<{ nodeId: string }>).detail.nodeId)
      );
      if (renderer === 'svg')
        graph.shadowRoot!.querySelectorAll('[part="node"]')[1]!.dispatchEvent(new MouseEvent('mouseenter'));
      else graphWork(graph).actions.canvasHover = { kind: 'node', id: 'b' };
      graph.hiddenTypes = ['place'];
      await graph.updateComplete;
      expect(leaves, renderer).to.deep.equal(['b']);
    }
  });

  it('keeps a canvas node drag on the node across a rebuild and releases it afterwards', async () => {
    const graph = await forceGraph('canvas');
    const internals = graphWork(graph);
    const target = liveNode(graph, 'a');
    target.x = 100;
    target.y = 100;
    internals.canvasSurface.pickDirty = true;
    const canvas = graph.shadowRoot!.querySelector('canvas')!;
    const nativeSet = canvas.setPointerCapture;
    const nativeRelease = canvas.releasePointerCapture;
    canvas.setPointerCapture = () => undefined;
    canvas.releasePointerCapture = () => undefined;
    try {
      const rect = canvas.getBoundingClientRect();
      const point = (dx: number, dy: number) => ({
        bubbles: true,
        pointerId: 7,
        clientX: rect.left + 100 + dx,
        clientY: rect.top + 100 + dy,
      });
      canvas.dispatchEvent(new PointerEvent('pointerdown', point(0, 0)));
      expect(target.fx).to.equal(100);
      graph.nodes = [...nodes, { id: 'c', label: 'Gamma', type: 'person' }];
      await graph.updateComplete;
      graphWork(graph).scene.simulation?.stop();
      const rebuilt = liveNode(graph, 'a');
      expect(rebuilt === target, 'rebuild replaced the node').to.equal(false);
      canvas.dispatchEvent(new PointerEvent('pointermove', point(30, 20)));
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
      expect(rebuilt.fx).to.be.closeTo(130, 0.001);
      expect(rebuilt.fy).to.be.closeTo(120, 0.001);
      canvas.dispatchEvent(new PointerEvent('pointerup', point(30, 20)));
      expect(rebuilt.fx).to.equal(null);
      expect(rebuilt.fy).to.equal(null);
    } finally {
      canvas.setPointerCapture = nativeSet;
      canvas.releasePointerCapture = nativeRelease;
    }
  });

  it('keeps an SVG node drag on the node across a rebuild and releases it afterwards', async () => {
    const graph = await forceGraph('svg');
    const element = graph.shadowRoot!.querySelectorAll<SVGElement>('[part="node"]')[0]!;
    const rect = element.getBoundingClientRect();
    const at = (dx: number) => ({
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      clientX: rect.left + rect.width / 2 + dx,
      clientY: rect.top + rect.height / 2,
    });
    element.dispatchEvent(new MouseEvent('mousedown', at(0)));
    try {
      graph.nodes = [...nodes, { id: 'c', label: 'Gamma', type: 'person' }];
      await graph.updateComplete;
      graphWork(graph).scene.simulation?.stop();
      const rebuilt = liveNode(graph, 'a');
      const pinned = rebuilt.fx;
      window.dispatchEvent(new MouseEvent('mousemove', at(25)));
      expect(rebuilt.fx).to.not.equal(pinned);
    } finally {
      window.dispatchEvent(new MouseEvent('mouseup', at(25)));
    }
    const released = liveNode(graph, 'a');
    expect(released.fx).to.equal(null);
    expect(released.fy).to.equal(null);
  });
});
