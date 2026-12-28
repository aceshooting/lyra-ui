import { graphWork } from '../../../../test/graph-test-support.js';
import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { LyraGraph } from '../../lr-graph.js';
void LyraGraph;
import { stubIntersectionObserver } from '../../../../test/graph-test-support.js';
import { nextFrame, twoFrames } from '../../../../test/frames.js';
import { countCalls, recordScaleMeasurement } from '../../../../test/scale-budgets.js';

async function graphAtScale(renderer: 'canvas' | 'svg'): Promise<LyraGraph> {
  const graph = await fixture<LyraGraph>(html`<lr-graph renderer=${renderer} width="400" height="300"></lr-graph>`);
  await waitUntil(() => graph.getAttribute('aria-busy') === 'false', 'graph ready', { timeout: 10000 });
  if (renderer === 'svg') (globalThis as { litIssuedWarnings?: Set<string> }).litIssuedWarnings?.add('lr-graph-svg-scale');
  graph.nodes = Array.from({ length: 10000 }, (_, i) => ({ id: `n${i}`, x: i % 100, y: Math.floor(i / 100) }));
  graph.edges = Array.from({ length: 1000 }, (_, i) => ({ id: `e${i}`, source: `n${i}`, target: `n${i + 1}` }));
  await graph.updateComplete;
  graphWork(graph).scene.simulation?.stop();
  return graph;
}

describe('lr-graph measured work', function () {
  this.timeout(60000);
  it('retains position objects during canvas ticks at n=10000', async () => {
    const graph = await graphAtScale('canvas');
    const work = graphWork(graph);
    work.onTick();
    const positions = [...work.scene.lastPositionById.values()];
    const coordinates = countCalls(work.scene, 'linkCoordinates');
    try {
      work.onTick();
      const replacedPositions = [...work.scene.lastPositionById.values()].filter((value, i) => value !== positions[i]).length;
      recordScaleMeasurement('lr-graph', 'n=10000 canvas simulation tick', { geometryCoordinates: coordinates.calls, replacedPositions });
      expect(replacedPositions).to.equal(0);
    } finally { coordinates.restore(); }
  });

  it('updates canvas frame geometry without rebuilding paint at n=10000', async () => {
    const graph = await graphAtScale('canvas');
    const work = graphWork(graph);
    work.canvasSurface.drawCanvas();
    const builds = countCalls(work.canvasSurface, 'buildCanvasScene');
    const styles = countCalls(work.viewport, 'computedStyle');
    try {
      for (let i = 0; i < 3; i++) { work.onTick(); work.canvasSurface.drawCanvas(); }
      recordScaleMeasurement('lr-graph', 'n=10000 three canvas frames', { sceneBuilds: builds.calls, styleReads: styles.calls });
      expect(builds.calls).to.equal(0);
      expect(styles.calls).to.equal(0);
    } finally { builds.restore(); styles.restore(); }
  });

  it('retains canvas scene paint on selection updates at n=10000', async () => {
    const graph = await graphAtScale('canvas');
    const work = graphWork(graph);
    work.canvasSurface.drawCanvas();
    const builds = countCalls(work.canvasSurface, 'buildCanvasScene');
    try {
      graph.selectedNodeIds = ['n1']; graph.minZoom = 0.2; await graph.updateComplete; work.canvasSurface.drawCanvas();
      recordScaleMeasurement('lr-graph', 'n=10000 canvas selection', { sceneBuilds: builds.calls });
      expect(builds.calls).to.equal(0);
    } finally { builds.restore(); }
  });

  it('moves the SVG cursor without evaluating node templates or querying all items at n=10000', async () => {
    const graph = await graphAtScale('svg');
    const work = graphWork(graph);
    const templates = countCalls(work.scene, 'nodeAccessibleText');
    const originalQuery = graph.shadowRoot!.querySelectorAll;
    let itemQueries = 0;
    let sharedQueries = 0;
    graph.shadowRoot!.querySelectorAll = function (...args: Parameters<ShadowRoot['querySelectorAll']>) {
      if (args[0] === '*') sharedQueries++; else itemQueries++;
      return originalQuery.apply(this, args);
    };
    try {
      work.actions.focusGraphItem(1);
      await graph.updateComplete;
      await Promise.resolve();
      recordScaleMeasurement('lr-graph', 'n=10000 SVG cursor move', { nodeTemplates: templates.calls, itemQueries, sharedQueries });
      expect(templates.calls).to.equal(0);
      expect(itemQueries).to.equal(0);
      const nodes = graph.shadowRoot!.querySelectorAll('[part="node"]');
      expect(nodes[0]!.getAttribute('tabindex')).to.equal('-1');
      expect(nodes[1]!.getAttribute('tabindex')).to.equal('0');
      expect(graph.shadowRoot!.activeElement === nodes[1]).to.equal(true);
    } finally { templates.restore(); graph.shadowRoot!.querySelectorAll = originalQuery; }
  });
});

it('indexes community membership without scanning every node per community at n=10000', async function () {
  this.timeout(60000);
  const graph = await graphAtScale('canvas');
  graph.communities = Array.from({ length: 1000 }, (_, i) => ({ id: `c${i}`, memberIds: [`n${i}`] }));
  await graph.updateComplete;
  const work = graphWork(graph);
  work.scene.visibleCommunitiesCache = undefined;
  const filter = work.simNodes.filter;
  let visited = 0;
  Object.defineProperty(work.simNodes, 'filter', { configurable: true, writable: true, value: function (this: unknown[], predicate: (value: unknown, index: number, array: unknown[]) => unknown, receiver?: unknown) {
    return filter.call(this, (value, index, array) => { visited++; return predicate.call(receiver, value, index, array); });
  } });
  try {
    const result = work.scene.visibleCommunities();
    recordScaleMeasurement('lr-graph', 'n=10000 community membership', { visited, communities: result.length });
    expect(visited).to.be.at.most(work.simNodes.length);
    expect(result[0]!.members[0]!.id).to.equal('n0');
  } finally { work.simNodes.filter = filter; }
});

it('stops force work while hidden and resumes an unsettled simulation', async () => {
  const observer = stubIntersectionObserver();
  try {
    const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" .nodes=${[{ id: 'a' }, { id: 'b' }]}></lr-graph>`);
    await waitUntil(() => graph.getAttribute('aria-busy') === 'false', 'graph ready', { timeout: 10000 });
    const simulation = graphWork(graph).scene.simulation!;
    const stops = countCalls(simulation, 'stop');
    const starts = countCalls(simulation, 'restart');
    const instance = observer.instances[0]!;
    const entry = (visible: boolean): IntersectionObserverEntry => ({ isIntersecting: visible, target: graph,
      boundingClientRect: graph.getBoundingClientRect(), intersectionRect: graph.getBoundingClientRect(), rootBounds: null, intersectionRatio: visible ? 1 : 0, time: performance.now() });
    try {
      instance.callback([entry(false)], instance as unknown as IntersectionObserver);
      expect(stops.calls).to.equal(1);
      simulation.alpha(0.3);
      instance.callback([entry(true)], instance as unknown as IntersectionObserver);
      expect(starts.calls).to.equal(1);
    } finally { stops.restore(); starts.restore(); }
  } finally { observer.restore(); }
});

it('retains context-free color resolutions across width changes', async () => {
  const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" .nodes=${[{ id: 'a', color: 'rgb(1, 2, 3)' }]}></lr-graph>`);
  await waitUntil(() => graph.getAttribute('aria-busy') === 'false', 'graph ready', { timeout: 10000 });
  const work = graph as unknown as ReturnType<typeof graphWork> & { scene: { resolvedCssColorCache: Map<string, string> }; };
  work.canvasSurface.drawCanvas();
  const entries = [...work.scene.resolvedCssColorCache].filter(([value]) => value.startsWith('rgb'));
  expect(entries.length).to.be.greaterThan(0);
  work.scene.resolvedCssColorCache.set('var(--responsive-color)', 'rgb(4, 5, 6)');
  graph.width = Number(graph.width) + 10;
  await graph.updateComplete;
  expect(entries.filter(([value]) => work.scene.resolvedCssColorCache.has(value)).length).to.equal(entries.length);
  expect(work.scene.resolvedCssColorCache.has('var(--responsive-color)')).to.equal(false);
});

it('pauses a large force layout while hidden and on hover, settles it under reduced motion, and animates again after each', async function () {
  this.timeout(30_000);
  const observer = stubIntersectionObserver();
  const section = await fixture<HTMLElement>(html`<section></section>`);
  try {
    const graph = document.createElement('lr-graph') as LyraGraph;
    graph.renderer = 'canvas';
    graph.nodes = Array.from({ length: 1500 }, (_, i) => ({ id: `n${i}` }));
    section.append(graph);
    await waitUntil(() => graphWork(graph).simNodes.length === 1500, 'graph ready', { timeout: 10_000 });
    const work = graphWork(graph);
    const where = () => { const node = work.simNodes[7]!; return `${node.x},${node.y}`; };
    const still = async (): Promise<void> => { const at = where(); await twoFrames(); await twoFrames(); expect(where()).to.equal(at); };
    const moves = async (reason: string): Promise<void> => { const at = where(); await waitUntil(() => where() !== at, reason); };
    const intersect = (isIntersecting: boolean) => {
      const instance = observer.instances.find(entry => !entry.disconnected)! as unknown as IntersectionObserver & { callback: IntersectionObserverCallback };
      instance.callback([{ isIntersecting, target: graph } as unknown as IntersectionObserverEntry], instance);
    };

    intersect(false);
    graph.edgeDistance = 60;
    await graph.updateComplete;
    await still();
    intersect(true);
    await moves('visible again');

    graph.edgeDistance = 80;
    await graph.updateComplete;
    section.setAttribute('data-lr-motion', 'reduce');
    await twoFrames();
    await still();
    const { simulation } = work.scene as unknown as { simulation: { alpha(): number; alphaMin(): number } };
    expect(simulation.alpha(), 'nothing is left to animate').to.be.at.most(simulation.alphaMin());
    section.removeAttribute('data-lr-motion');
    await twoFrames();
    graph.edgeDistance = 90;
    await graph.updateComplete;
    await moves('motion allowed again');

    graph.width = Number(graph.width) + 40;
    graph.chargeStrength = -50;
    await graph.updateComplete;
    await moves('new forces');
    graph.chargeStrength = -80;
    await graph.updateComplete;
    section.append(graph);
    await moves('reparented');

    graph.chargeStrength = -60;
    await graph.updateComplete;
    const canvas = graph.shadowRoot!.querySelector('canvas')!;
    const { left, top } = canvas.getBoundingClientRect();
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, bubbles: true, clientX: left + 5, clientY: top + 5 }));
    await moves('hover pause over');
  } finally { observer.restore(); }
});

it('repaints a large canvas graph crisply once wheel zooming settles', async () => {
  const graph = await fixture<LyraGraph>(html`<lr-graph renderer="canvas" layout="preset" width="400" height="300"></lr-graph>`);
  graph.nodes = Array.from({ length: 1200 }, (_, i) => ({ id: `n${i}`, x: (i % 40) * 10, y: Math.floor(i / 40) * 10 }));
  await graph.updateComplete;
  await waitUntil(() => graph.getNodeScreenPosition('n0') !== undefined, 'painted', { timeout: 10_000 });
  await twoFrames();
  const canvas = graph.shadowRoot!.querySelector('canvas')!;
  const { left, top } = canvas.getBoundingClientRect();
  const before = graph.getNodeScreenPosition('n1199')!;
  const settings: Pick<WheelEventInit, 'bubbles' | 'cancelable' | 'clientX' | 'clientY'> = { bubbles: true, cancelable: true, clientX: left + 100, clientY: top + 100 };
  const fill = CanvasRenderingContext2D.prototype.fill;
  let direct = 0;
  CanvasRenderingContext2D.prototype.fill = function (this: CanvasRenderingContext2D, ...args: unknown[]) {
    if (this.canvas === canvas) direct += 1;
    return (fill as (...values: unknown[]) => void).apply(this, args);
  } as typeof fill;
  try {
    for (let i = 0; i < 3; i++) {
      canvas.dispatchEvent(new WheelEvent('wheel', { ...settings, deltaY: -40 }));
      await nextFrame();
    }
    await nextFrame();
    const during = direct;
    await waitUntil(() => direct > during, 'the settled view paints its marks directly');
  } finally { CanvasRenderingContext2D.prototype.fill = fill; }
  expect(graph.getNodeScreenPosition('n1199')!.x).to.be.greaterThan(before.x);
});

it('places preset nodes whose coordinates are missing or malformed on the ring', async () => {
  const graph = await fixture<LyraGraph>(html`<lr-graph layout="preset" width="400" height="300"></lr-graph>`);
  graph.nodes = [
    { id: 'ok', x: 10, y: 20 },
    { id: 'nested', position: { x: 30, y: 40 } },
    { id: 'none', position: null },
    { id: 'text', position: { x: '1', y: 2 } },
  ] as unknown as LyraGraph['nodes'];
  await graph.updateComplete;
  await waitUntil(() => graphWork(graph).simNodes.length === 4, 'graph ready', { timeout: 10_000 });
  const placed = graphWork(graph).simNodes.map(({ id, x, y }) => ({ id, x, y }));
  expect(placed.slice(0, 2)).to.deep.equal([{ id: 'ok', x: 10, y: 20 }, { id: 'nested', x: 30, y: 40 }]);
  const radius = placed.slice(2).map(({ x, y }) => Math.round(Math.hypot(x! - 200, y! - 150)));
  expect(radius).to.deep.equal([105, 105]);
});
