import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import '../../lr-graph.js';
import type { LyraGraph } from '../../lr-graph.js';
import { twoFrames } from '../../../../test/frames.js';
import { graphWork } from '../../../../test/graph-test-support.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';

interface Pinned { id: string; fx?: number | null }
interface Links { canvasSurface: { canvasScene?: { links: { dash?: readonly number[]; x2: number }[] } } }

async function placed(graph: LyraGraph, id: string): Promise<LyraGraph> {
  await waitUntil(() => graph.getNodeScreenPosition(id) !== undefined, `${id} is placed`, { timeout: 5000 });
  await graph.updateComplete;
  await twoFrames();
  return graph;
}

function pointer(graph: LyraGraph, type: string, nodeId: string, pointerId: number): void {
  const at = graph.getNodeScreenPosition(nodeId)!;
  const box = graph.getBoundingClientRect();
  graph.shadowRoot!.querySelector('canvas')!.dispatchEvent(new PointerEvent(type, {
    bubbles: true, pointerId, clientX: box.left + at.x, clientY: box.top + at.y,
  }));
}

const presetNodes = [{ id: 'a', label: 'Alpha', x: 0, y: 0 }, { id: 'b', label: 'Beta', x: 200, y: 0 }];

describe('graph records and gestures', () => {
  it('draws a node placed beyond the integer range', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" node-labels="always" min-zoom="1" max-zoom="1"
      .nodes=${[{ id: 'a', label: 'A', x: 2 ** 62, y: 0 }]}></lr-graph>`);
    await placed(graph, 'a');
    expect(graph.getNodePosition('a')!.x).to.equal(2 ** 62);
  });

  it('drops the fields that a replacement record leaves out and keeps its place', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="7"
      .communities=${[{ id: 'c', label: 'Team', memberIds: [] }]}
      .nodes=${[{ id: 'a', label: 'Old', description: 'Old detail', communityId: 'c' }, { id: 'b' }]}></lr-graph>`);
    await placed(graph, 'a');
    const before = graph.getNodePosition('a')!;
    const list = (): string => graph.shadowRoot!.querySelector('[part="data-list"]')!.textContent!;
    expect(list()).to.contain('Old detail');
    graph.nodes = [{ id: 'a', label: 'New' }, { id: 'b' }];
    await graph.updateComplete;
    expect(list()).to.contain('New').and.not.contain('Old detail');
    expect(graphWork(graph).simNodes.find(node => node.id === 'a')).to.not.have.property('communityId');
    const after = graph.getNodePosition('a')!;
    expect(Math.hypot(after.x - before.x, after.y - before.y)).to.be.lessThan(5);
  });

  it('settles a seeded layout at once when a force changes, so hover is not blocked', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="7"
      .nodes=${[{ id: 'a' }, { id: 'b' }]} .edges=${[{ source: 'a', target: 'b' }]}></lr-graph>`);
    await placed(graph, 'a');
    const distance = (): number => {
      const a = graph.getNodePosition('a')!, b = graph.getNodePosition('b')!;
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const before = distance();
    graph.edgeDistance = 300;
    await graph.updateComplete;
    expect(distance()).to.be.greaterThan(before + 50);
    const { simulation } = graphWork(graph).scene as unknown as { simulation: { alpha(): number; alphaMin(): number } };
    expect(simulation.alpha()).to.be.at.most(simulation.alphaMin());
  });

  for (const order of [[1, 2], [2, 1]] as const) {
    it(`releases a dragged node after a second finger, canceled in the order ${order.join(', ')}`, async () => {
      const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="7"
        .nodes=${[{ id: 'a' }, { id: 'b' }]}></lr-graph>`);
      await placed(graph, 'b');
      const pin = (id: string) => (graphWork(graph).simNodes as unknown as Pinned[]).find(node => node.id === id)!.fx ?? null;
      pointer(graph, 'pointerdown', 'a', 1);
      expect(pin('a'), 'the first finger holds its node').to.be.a('number');
      pointer(graph, 'pointerdown', 'b', 2);
      expect(pin('b')).to.equal(null);
      for (const id of order) pointer(graph, 'pointercancel', 'a', id);
      expect([pin('a'), pin('b')]).to.deep.equal([null, null]);
    });
  }

  it('hides the tooltip of a hovered canvas node that is removed', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" .nodes=${presetNodes}></lr-graph>`);
    await placed(graph, 'a');
    const tooltip = graph.shadowRoot!.querySelector<HTMLElement>('[part="tooltip"]')!;
    const left: string[] = [];
    graph.addEventListener('lr-node-leave', event => {
      left.push(event.detail.nodeId);
      expect(tooltip.hidden, 'the tooltip is gone when the event fires').to.equal(true);
    });
    pointer(graph, 'pointermove', 'a', 1);
    await waitUntil(() => !tooltip.hidden);
    graph.nodes = [presetNodes[1]!];
    await graph.updateComplete;
    expect(tooltip.hidden).to.equal(true);
    expect(left).to.deep.equal(['a']);
  });

  it('draws the stub of an edge without a target on the canvas and moves it with its source', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" seed="7" .nodes=${[{ id: 'a' }, { id: 'b' }]}
      .edges=${[{ source: 'a', target: 'b' }, { source: 'a', target: 'missing' }]}></lr-graph>`);
    await placed(graph, 'a');
    const surface = (graph as unknown as Links).canvasSurface;
    await waitUntil(() => surface.canvasScene !== undefined, 'the canvas has a scene');
    const links = () => surface.canvasScene!.links;
    expect(links().map(link => link.dash)).to.deep.equal([undefined, [2, 2]]);
    const work = graphWork(graph);
    const node = work.simNodes.find(({ id }) => id === 'a')!;
    const before = links()[1]!.x2;
    node.x = node.x! + 40;
    work.onTick();
    expect(links()[1]!.x2).to.be.closeTo(before + 40, 0.01);
  });

  it('keeps focus and activation on the record when list rows are reordered', async () => {
    const [a, b] = [{ id: 'a', label: 'Alpha' }, { id: 'b', label: 'Beta' }];
    const graph = await fixture<LyraGraph>(html`<lr-graph view="list" .nodes=${[a, b]}></lr-graph>`);
    const row = (id: string) => graph.shadowRoot!.querySelector<HTMLButtonElement>(`[data-node-id="${id}"]`)!;
    await waitUntil(() => row('a') !== null, 'rows are rendered', { timeout: 5000 });
    const first = row('a');
    await focusByKeyboard(first);
    for (const nodes of [[b, a], [a, b]]) {
      graph.nodes = nodes;
      await graph.updateComplete;
      expect(row('a') === first, 'a row keeps its element').to.equal(true);
      expect(graph.shadowRoot!.activeElement === first, 'and its focus').to.equal(true);
    }
    const activated: string[] = [];
    graph.addEventListener('lr-node-activate', event => activated.push(event.detail.nodeId));
    first.click();
    expect(activated).to.deep.equal(['a']);
  });

  it('reports no camera that the application assigned after a gesture', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${[
      { id: 'a', position: { x: 0, y: 0, z: 80 } }, { id: 'b', position: { x: 40, y: 0, z: -80 } },
    ]}></lr-graph>`);
    const orbit = () => graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="left"]')!;
    await waitUntil(() => orbit() !== null, 'controls are rendered', { timeout: 5000 });
    await twoFrames();
    let changes = 0;
    graph.addEventListener('lr-camera-change', () => { changes++; });
    orbit().click();
    graph.camera = { yaw: 1, pitch: 0, distance: 400, target: { x: 0, y: 0, z: 0 } };
    await graph.updateComplete;
    await twoFrames();
    expect(changes).to.equal(0);
    orbit().click();
    await waitUntil(() => changes === 1, 'the next gesture reports again');
  });
});
