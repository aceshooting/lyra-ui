import { aTimeout, expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sendKeys } from '@web/test-runner-commands';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { invalidateLyraTheme } from '../../../internal/theme-watcher.js';
import { LyraGraph } from '../../lr-graph.js';
import type { LyraGraphEdge, LyraGraphNode } from '../../lr-graph.js';
import type { LyraGraphSource, LyraGraphRecord, LyraSourceRecord } from '../../../data-sources.js';
void LyraGraph;

type SimNode = { id: string; x?: number; y?: number; fx?: number | null; fy?: number | null };
type Work = {
  simNodes: SimNode[];
  simLinks: { source: SimNode; target: SimNode; label?: string }[];
  onTick(): void;
  loadLibrary: () => Promise<unknown>;
  loadLayeredLayout: () => Promise<unknown>;
  scene: {
    simulation?: { stop(): void };
    resolvedCssColorCache: Map<string, string>;
    linkPaintVisibilityCache: Map<string, boolean>;
    edgeLabelWidthCache: Map<string, number>;
    edgeLabelPosition(link: unknown): { x: number; y: number };
  };
  viewport: {
    canvasCamera: { k: number; x: number; y: number };
    isCameraTweening: boolean;
    zoomedEl?: Element;
    cameraTransitionMs(): number;
  };
  canvasSurface: {
    canvasDragNode?: SimNode;
    canvasPointerId?: number;
    pendingCanvasDrag?: { x: number; y: number };
    pickDirty: boolean;
    stopCanvasDpr?: () => void;
    hitTest(x: number, y: number): unknown;
    drawCanvas(): void;
    flushCanvasDrag(): void;
    nodeAtCanvasPoint(x: number, y: number): SimNode | undefined;
  };
};
const work = (graph: LyraGraph) => graph as unknown as Work;

async function ready(graph: LyraGraph): Promise<void> {
  await waitUntil(() => graph.getAttribute('aria-busy') === 'false' && !!graph.shadowRoot!.querySelector('[part="node"], [part="canvas"], [part="empty"]'),
    'graph ready', { timeout: 10000 });
}

async function readyGraph(template = html`<lr-graph .nodes=${[{ id: 'a' }, { id: 'b' }]}></lr-graph>`): Promise<LyraGraph> {
  const graph = await fixture<LyraGraph>(template);
  await ready(graph);
  return graph;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>(done => { resolve = done; });
  return { promise, resolve };
}

function captureFrames(): { run(now: number): void; restore(): void } {
  const frames = new Map<number, FrameRequestCallback>(); let id = 0;
  const nativeFrame = window.requestAnimationFrame, nativeCancel = window.cancelAnimationFrame;
  window.requestAnimationFrame = callback => { frames.set(++id, callback); return id; };
  window.cancelAnimationFrame = handle => { frames.delete(handle); };
  return {
    run(now) { const pending = [...frames.values()]; frames.clear(); for (const callback of pending) callback(now); },
    restore() { window.requestAnimationFrame = nativeFrame; window.cancelAnimationFrame = nativeCancel; },
  };
}

type Source = LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }>;
type Row = LyraSourceRecord<LyraGraphRecord<LyraGraphNode, LyraGraphEdge & { readonly id: string }>>;
const sourceNode = (id: string, order = 0): Row => ({ key: `node:${id}`, order, value: { kind: 'node', value: { id, label: `Node ${id}` } } });
function graphSource(prefix = 'a', queries: { count: number } = { count: 0 }): Source {
  const summary = { nodes: 1, edges: 1 };
  const edge: Row = { key: `edge:${prefix}-loop`, order: 0, value: { kind: 'edge', value: { id: `${prefix}-loop`, source: prefix, target: prefix } } };
  return { revision: 1, records: { revision: 1,
    query: async request => {
      queries.count++;
      return { rows: [(request as { query?: { kind?: string } }).query?.kind === 'edges' ? edge : sourceNode(prefix)], total: 1, summary };
    },
    lookup: async keys => keys.flatMap(key => key === `node:${prefix}` ? [sourceNode(prefix)] : key === edge.key ? [edge] : []),
    locate: async key => key === `node:${prefix}` || key === edge.key ? 0 : null,
  }, scene: async request => ({
    nodes: request.includeKeys.filter(key => key.startsWith('node:')).map(key => ({ key, value: { id: key.slice(5) }, position: { x: 0, y: 0, z: 0 } })),
    edges: request.includeKeys.filter(key => key === edge.key).map(key => ({ key, value: edge.value.value as LyraGraphEdge & { readonly id: string }, source: `node:${prefix}`, target: `node:${prefix}` })),
    total: summary, coverage: 'neighborhood', worldBounds: null }) };
}

describe('graph component hardening', () => {
  it('normalizes removed and unsupported closed-set attributes and properties', async () => {
    const graph = await readyGraph();
    graph.setAttribute('renderer', 'canvas'); await graph.updateComplete;
    expect(graph.renderer).to.equal('canvas');
    graph.removeAttribute('renderer'); await graph.updateComplete;
    expect(graph.renderer).to.equal('svg');
    await waitUntil(() => graph.shadowRoot!.querySelectorAll('[part="node"]').length === 2, 'svg nodes restored');
    graph.setAttribute('renderer', 'webgl'); expect(graph.renderer).to.equal('svg');
    graph.setAttribute('selection-mode', 'single'); expect(graph.selectionMode).to.equal('single');
    graph.setAttribute('selection-mode', 'bogus'); expect(graph.selectionMode).to.equal('none');
    graph.removeAttribute('selection-mode'); expect(graph.selectionMode).to.equal('none');
    graph.setAttribute('fit-to', 'bogus'); expect(graph.fitTo).to.equal('none');
    graph.removeAttribute('fit-to'); expect(graph.fitTo).to.equal('none');
    graph.setAttribute('node-labels', 'zoom'); expect(graph.nodeLabels).to.equal('zoom');
    graph.setAttribute('node-labels', 'bogus'); expect(graph.nodeLabels).to.equal(undefined);
    const loose = graph as unknown as Record<string, unknown>;
    loose['renderer'] = 7; loose['selectionMode'] = null; loose['fitTo'] = {}; loose['nodeLabels'] = 'sometimes';
    expect([graph.renderer, graph.selectionMode, graph.fitTo, graph.nodeLabels]).to.deep.equal(['svg', 'none', 'none', undefined]);
    await graph.updateComplete;
    const node = graph.shadowRoot!.querySelector('[part="node"]')!;
    expect(node.hasAttribute('aria-pressed')).to.equal(false);
  });

  it('clears a previous source and stops when a replacement source cannot bind', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph view="list" .graphSource=${graphSource('a')}></lr-graph>`);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[data-source-key="node:a"]'), 'first source rendered');
    const invalid = { ...graphSource('b') } as Partial<Source>;
    delete invalid.scene;
    let updates = 0;
    const update = (graph as unknown as { update(changed: unknown): void }).update;
    // A self-sustaining update storm would starve the test's own timers: stop it after a bound.
    (graph as unknown as { update(changed: unknown): void }).update = function (changed) {
      if (++updates === 50) queueMicrotask(() => { graph.graphSource = undefined; });
      update.call(this, changed);
    };
    graph.graphSource = invalid as Source;
    // wait-reason: an update loop must stop on its own; counting updates needs a fixed window.
    await aTimeout(300);
    expect(updates).to.be.below(10);
    expect(graph.shadowRoot!.querySelector('[data-source-key]') === null).to.equal(true);
    expect(graph.sourceTotal).to.equal(null);
    expect(graph.shadowRoot!.textContent).to.include('Graph records could not be loaded.');
  });

  it('keeps an unlabeled SVG edge from moving another edge label on tick', async () => {
    const graph = await readyGraph(html`<lr-graph seed="1" with-edge-labels .nodes=${[{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }]}
      .edges=${[{ source: 'a', target: 'b', label: 'L' }, { source: 'c', target: 'd' }]}></lr-graph>`);
    const state = work(graph);
    state.scene.simulation?.stop();
    const [a, b, c, d] = state.simNodes;
    Object.assign(a!, { x: 0, y: 0 }); Object.assign(b!, { x: 200, y: 0 });
    Object.assign(c!, { x: 0, y: 300 }); Object.assign(d!, { x: 200, y: 300 });
    state.onTick();
    const label = graph.shadowRoot!.querySelector('[part="link-label"]')!;
    const expected = state.scene.edgeLabelPosition(state.simLinks[0]);
    expect(Number(label.getAttribute('x'))).to.be.closeTo(expected.x, 0.001);
    expect(Number(label.getAttribute('y'))).to.be.closeTo(expected.y, 0.001);
  });

  it('does not pan the canvas camera while a node drag owns the pointer', async () => {
    const graph = await readyGraph(html`<lr-graph renderer="canvas" .nodes=${[{ id: 'a' }]}></lr-graph>`);
    const state = work(graph);
    state.scene.simulation?.stop();
    const canvas = graph.shadowRoot!.querySelector('canvas')!;
    const hit = state.canvasSurface.hitTest;
    state.canvasSurface.hitTest = () => ({ kind: 'node', node: state.simNodes[0] });
    const before = { ...state.viewport.canvasCamera };
    try {
      const rect = canvas.getBoundingClientRect();
      const x = rect.left + 20, y = rect.top + 20;
      canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, composed: true, button: 0, pointerId: 41, clientX: x, clientY: y }));
      canvas.dispatchEvent(new MouseEvent('mousedown', { bubbles: true, composed: true, button: 0, clientX: x, clientY: y, view: window }));
      window.dispatchEvent(new MouseEvent('mousemove', { bubbles: true, clientX: x + 80, clientY: y + 40, view: window }));
      window.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, button: 0, clientX: x + 80, clientY: y + 40, view: window }));
      canvas.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, button: 0, pointerId: 41, clientX: x + 80, clientY: y + 40 }));
      expect(state.viewport.canvasCamera).to.deep.equal(before);
    } finally { state.canvasSurface.hitTest = hit; }
  });

  it('starts a rebound canvas from its own zoom state and repaints picking after a backing-store resize', async () => {
    const graph = await readyGraph(html`<lr-graph renderer="canvas" .nodes=${[{ id: 'a' }]}></lr-graph>`);
    const state = work(graph);
    state.viewport.canvasCamera = { k: 3, x: 40, y: 10 };
    graph.renderer = 'svg'; await graph.updateComplete;
    graph.renderer = 'canvas'; await graph.updateComplete;
    await waitUntil(() => !!graph.shadowRoot!.querySelector('canvas'), 'canvas rebound');
    expect(state.viewport.canvasCamera).to.deep.equal({ k: 1, x: 0, y: 0 });
    state.canvasSurface.drawCanvas(); state.canvasSurface.pickDirty = false;
    graph.style.inlineSize = '311px';
    state.canvasSurface.drawCanvas();
    expect(state.canvasSurface.pickDirty).to.equal(true);
  });

  for (const variant of ['seed', 'layered'] as const) it(`offsets dangling stubs without an animated tick (${variant})`, async () => {
    const graph = await readyGraph(variant === 'seed'
      ? html`<lr-graph seed="3" .nodes=${[{ id: 'a' }]} .edges=${[{ source: 'a', target: 'missing' }]}></lr-graph>`
      : html`<lr-graph layout="layered" .nodes=${[{ id: 'a' }]} .edges=${[{ source: 'a', target: 'missing' }]}></lr-graph>`);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[part="link"][data-dangling]'), 'stub rendered');
    const stub = graph.shadowRoot!.querySelector('[part="link"][data-dangling]')!;
    const read = (name: string) => Number(stub.getAttribute(name));
    expect(read('x2') - read('x1')).to.be.closeTo(14, 0.001);
    expect(read('y2') - read('y1')).to.be.closeTo(14, 0.001);
  });

  it('reads the camera transition token in both CSS time units', async () => {
    const graph = await readyGraph();
    graph.style.setProperty('--lr-transition-base', '0.3s ease-out');
    expect(work(graph).viewport.cameraTransitionMs()).to.equal(300);
    graph.style.setProperty('--lr-transition-base', '120ms linear');
    expect(work(graph).viewport.cameraTransitionMs()).to.equal(120);
  });

  it('clamps an early camera frame and settles a fit whose nodes disappear mid-tween', async () => {
    const graph = await readyGraph();
    const svg = graph.shadowRoot!.querySelector('svg')!;
    const frames = captureFrames();
    try {
      const focused = graph.focusNode('a', { zoom: 2 });
      frames.run(performance.now() - 10_000);
      const { zoomTransform } = await import('d3-zoom');
      const k = zoomTransform(svg).k;
      expect(k).to.be.at.least(1); expect(k).to.be.at.most(2);
      frames.run(performance.now() + 10_000);
      expect(await focused).to.equal(true);
      graph.fit();
      graph.nodes = []; await graph.updateComplete;
      expect(() => frames.run(performance.now() + 50)).not.to.throw();
      expect(work(graph).viewport.isCameraTweening).to.equal(false);
    } finally { frames.restore(); }
  });

  it('settles a deferred camera call on an empty graph once the host is measurable', async () => {
    const graph = await readyGraph(html`<lr-graph></lr-graph>`);
    graph.style.display = 'none'; await nextFrame();
    const focused = graph.focusNode('missing');
    graph.style.display = 'block';
    // wait-reason: a deadline for a call that must settle on its own; the race reports a hang.
    const result = await Promise.race([focused, aTimeout(1500).then(() => 'timeout')]);
    expect(result).to.equal(false);
  });

  it('restarts an interrupted layered load on a bare reconnect', async () => {
    const graph = await readyGraph();
    const parent = graph.parentElement!;
    const pending = deferred<never>();
    const state = work(graph);
    const load = state.loadLayeredLayout;
    state.loadLayeredLayout = () => pending.promise;
    // updateComplete waits on the layered load, which this stub never settles.
    graph.layout = 'layered';
    await waitUntil(() => graph.getAttribute('aria-busy') === 'true', 'layered load pending');
    graph.remove();
    state.loadLayeredLayout = load;
    parent.append(graph);
    await waitUntil(() => graph.getAttribute('aria-busy') === 'false', 'layered layout resumes', { timeout: 5000 });
    expect(graph.shadowRoot!.querySelectorAll('[part="node"]').length).to.equal(2);
  });

  it('retires canvas watchers on a renderer switch and drops style caches on reparent and theme change', async () => {
    const graph = await readyGraph(html`<lr-graph renderer="canvas" with-edge-labels .nodes=${[{ id: 'a' }, { id: 'b' }]}
      .edges=${[{ source: 'a', target: 'b', label: 'edge', color: 'var(--edge-paint)' }]}></lr-graph>`);
    const state = work(graph);
    state.canvasSurface.drawCanvas();
    expect(state.scene.resolvedCssColorCache.size).to.be.above(0);
    const other = document.createElement('div');
    other.style.setProperty('--edge-paint', 'rgb(1, 2, 3)');
    graph.parentElement!.append(other);
    other.append(graph);
    expect(state.scene.resolvedCssColorCache.size).to.equal(0);
    expect(state.scene.linkPaintVisibilityCache.size).to.equal(0);
    expect(state.canvasSurface.stopCanvasDpr).to.be.a('function');
    graph.renderer = 'svg'; await graph.updateComplete;
    expect(state.canvasSurface.stopCanvasDpr).to.equal(undefined);
    await waitUntil(() => state.scene.edgeLabelWidthCache.size > 0, 'svg edge labels measured');
    // A re-render may measure again at once, so probe a sentinel width the theme must retire.
    state.scene.edgeLabelWidthCache.set('\u0000stale', 1);
    invalidateLyraTheme();
    await nextFrame();
    expect(state.scene.edgeLabelWidthCache.has('\u0000stale')).to.equal(false);
  });

  it('does not refresh an authoritative source for a same-value engine assignment', async () => {
    const queries = { count: 0 };
    const graph = await fixture<LyraGraph>(html`<lr-graph view="list" .graphSource=${graphSource('a', queries)}></lr-graph>`);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[data-source-key="node:a"]'), 'source rendered');
    const before = queries.count;
    graph.engine = 'builtin';
    await graph.updateComplete; await aTimeout(50);
    expect(queries.count).to.equal(before);
  });

  it('applies the layout scale to canvas drags, double-click fallback and screen positions', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="transform: scale(2); transform-origin: 0 0">
      <lr-graph renderer="canvas" .nodes=${[{ id: 'a' }]} style="inline-size: 400px; block-size: 300px"></lr-graph></div>`);
    const graph = host.querySelector<LyraGraph>('lr-graph')!;
    await ready(graph);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('canvas'), 'canvas');
    const state = work(graph);
    state.scene.simulation?.stop();
    const node = state.simNodes[0]!;
    node.x = 50; node.y = 40;
    state.viewport.canvasCamera = { k: 1, x: 0, y: 0 };
    const canvas = graph.shadowRoot!.querySelector('canvas')!;
    const rect = canvas.getBoundingClientRect(), hostRect = graph.getBoundingClientRect();
    expect(state.canvasSurface.nodeAtCanvasPoint(rect.left + 100, rect.top + 80)?.id).to.equal('a');
    const screen = graph.getNodeScreenPosition('a')!;
    expect(screen.x).to.be.closeTo(rect.left - hostRect.left + 100, 0.5);
    expect(screen.y).to.be.closeTo(rect.top - hostRect.top + 80, 0.5);
    state.canvasSurface.canvasDragNode = node; state.canvasSurface.canvasPointerId = 3;
    state.canvasSurface.pendingCanvasDrag = { x: rect.left + 120, y: rect.top + 60 };
    state.canvasSurface.flushCanvasDrag();
    expect(node.fx).to.be.closeTo(60, 0.5); expect(node.fy).to.be.closeTo(30, 0.5);
    state.canvasSurface.canvasDragNode = undefined; state.canvasSurface.canvasPointerId = undefined; node.fx = null; node.fy = null;
  });

  it('keeps focus in the graph when its focused item leaves', async () => {
    const graph = await readyGraph();
    const first = graph.shadowRoot!.querySelector<SVGElement>('[part="node"]')!;
    await focusByKeyboard(first);
    graph.nodes = []; await graph.updateComplete; await graph.updateComplete;
    expect(graph.shadowRoot!.activeElement?.getAttribute('part')).to.equal('base');
  });

  it('repairs focus when an owned DOM replacement removes the focused item', async () => {
    const graph = await readyGraph(html`<lr-graph .nodes=${[{ id: 'a', type: 'shaped' }, { id: 'b' }]}></lr-graph>`);
    const first = graph.shadowRoot!.querySelector<SVGElement>('[part="node"]')!;
    const tagBefore = first.localName;
    await focusByKeyboard(first);
    graph.nodeTypes = [{ id: 'shaped', label: 'Shaped', shape: 'diamond' }];
    await graph.updateComplete; await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="node"]')!.localName).not.to.equal(tagBefore);
    expect(graph.shadowRoot!.activeElement?.getAttribute('part')).to.equal('node');
  });

  it('restores navigator focus after a source action removes its own button', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph view="list" .graphSource=${graphSource('a')}></lr-graph>`);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[part="source-incident"]'), 'incident action rendered');
    graph.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-incident"]')!.click();
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[part="source-action"]'), 'all-records action rendered');
    const all = graph.shadowRoot!.querySelector<HTMLButtonElement>('[part="source-action"]')!;
    await focusByKeyboard(all);
    all.click();
    await waitUntil(() => !graph.shadowRoot!.querySelector('[part="source-action"]') && !!graph.shadowRoot!.querySelector('[data-source-key]'), 'action removed', { timeout: 4000 });
    await graph.updateComplete; await nextFrame();
    expect(graph.shadowRoot!.activeElement !== null).to.equal(true);
  });

  it('does not steal focus back after an arrow move when focus leaves first', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><button type="button">Outside</button><lr-graph .nodes=${[{ id: 'a' }, { id: 'b' }]}></lr-graph></div>`);
    const graph = host.querySelector<LyraGraph>('lr-graph')!;
    await ready(graph);
    const outside = host.querySelector('button')!;
    const first = graph.shadowRoot!.querySelector<SVGElement>('[part="node"]')!;
    await focusByKeyboard(first);
    first.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    outside.focus();
    await graph.updateComplete; await nextFrame();
    expect(document.activeElement === outside).to.equal(true);
  });

  it('leaves focus on another control of the graph after a pending arrow move', async () => {
    const graph = await readyGraph();
    const nodes = graph.shadowRoot!.querySelectorAll<SVGElement>('[part="node"]');
    await focusByKeyboard(nodes[0]!);
    // A control of the graph itself, like the search field of its source navigator.
    const search = document.createElement('input');
    graph.shadowRoot!.append(search);
    nodes[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, composed: true, cancelable: true }));
    search.focus();
    await graph.updateComplete; await nextFrame();
    expect(graph.shadowRoot!.activeElement === search).to.equal(true);
    search.remove();
  });

  it('keys the double-activation expand gesture by node id', async () => {
    const graph = await readyGraph();
    const expanded: string[] = [];
    graph.addEventListener('lr-node-expand', event => expanded.push((event as CustomEvent<{ nodeId: string }>).detail.nodeId));
    const press = () => graph.shadowRoot!.querySelector('[part="node"]')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, composed: true, cancelable: true }));
    press();
    graph.nodes = [{ id: 'b' }, { id: 'a' }]; await graph.updateComplete;
    const firstId = (work(graph).simNodes[0]!).id;
    press();
    expect(firstId).to.equal('b');
    expect(expanded).to.deep.equal([]);
  });

  it('compares controlled selections canonically without throwing on non-array values', async () => {
    const graph = await readyGraph();
    graph.strings = { graphSelectionCount: 'Selected now {count}' };
    const count = () => sinkTexts('polite').filter(text => text.startsWith('Selected now')).length;
    (graph as unknown as { selectedNodeIds: unknown }).selectedNodeIds = 'ab';
    await graph.updateComplete;
    graph.selectedNodeIds = ['a', 'b'];
    await graph.updateComplete;
    graph.selectedNodeIds = ['a', 'a']; await graph.updateComplete; await aTimeout(50);
    const before = count();
    graph.selectedNodeIds = ['a']; await graph.updateComplete; await aTimeout(50);
    expect(count()).to.equal(before);
  });

  it('announces columns that cannot render in the 2D view and does not stay busy', async () => {
    const graph = document.createElement('lr-graph') as LyraGraph;
    work(graph).loadLibrary = () => new Promise(() => undefined);
    graph.strings = { largeDataInvalid: '{column} blocked here' };
    graph.graphColumns = { ids: ['a'], source: new Uint32Array(), target: new Uint32Array() };
    const before = sinkTexts('assertive').filter(text => text === 'graphColumns blocked here').length;
    await fixture(graph);
    await graph.updateComplete;
    expect(graph.shadowRoot!.querySelector('[part="error"]')?.textContent).to.equal('graphColumns blocked here');
    expect(graph.getAttribute('aria-busy')).to.equal('false');
    await waitUntil(() => sinkTexts('assertive').filter(text => text === 'graphColumns blocked here').length === before + 1, 'blocked columns announced', { timeout: 1000 });
  });

  it('re-resolves relative sizes after a reparent and an inherited font change', async () => {
    const host = await fixture<HTMLDivElement>(html`<div><div id="small" style="font-size: 10px">
      <lr-graph width="30em" height="20em" .nodes=${[{ id: 'a' }]}></lr-graph></div><div id="large" style="font-size: 25px"></div></div>`);
    const graph = host.querySelector<LyraGraph>('lr-graph')!;
    await ready(graph);
    const size = () => [Math.round(graph.getBoundingClientRect().height), graph.shadowRoot!.querySelector('svg')!.getAttribute('viewBox')];
    expect(size()).to.deep.equal([200, '0 0 300 200']);
    const large = host.querySelector<HTMLElement>('#large')!;
    large.append(graph); await graph.updateComplete;
    expect(size()).to.deep.equal([500, '0 0 750 500']);
    large.style.fontSize = '15px';
    invalidateLyraTheme(); await nextFrame(); await graph.updateComplete;
    expect(size()).to.deep.equal([300, '0 0 450 300']);
  });

  for (const read of [false, true]) {
    it(`covers a layered load restarted by a reconnect with the next updateComplete, ${read ? 'also' : 'not'} read before the disconnect`, async () => {
      const graph = await readyGraph();
      const parent = graph.parentElement!, state = work(graph), load = state.loadLayeredLayout;
      state.loadLayeredLayout = () => new Promise(() => undefined);
      graph.layout = 'layered';
      // An earlier read leaves an already settled promise behind, which resolves a microtask sooner.
      if (read) void graph.updateComplete;
      await waitUntil(() => graph.getAttribute('aria-busy') === 'true', 'layered load pending');
      graph.remove();
      const gate = deferred<void>();
      state.loadLayeredLayout = async () => { await gate.promise; return load.call(graph); };
      parent.append(graph);
      let settled = false;
      const complete = graph.updateComplete.then(() => { settled = true; });
      await aTimeout(50);
      expect(settled, 'updateComplete waits for the restarted load').to.equal(false);
      gate.resolve();
      await complete;
      expect(graph.getAttribute('aria-busy')).to.equal('false');
    });
  }

  it('moves the roving cursor inside another component without stealing focus from its siblings', async () => {
    const host = await fixture<HTMLDivElement>(html`<div></div>`);
    const root = host.attachShadow({ mode: 'open' });
    const graph = document.createElement('lr-graph') as LyraGraph;
    graph.nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    const outside = document.createElement('button'); outside.textContent = 'Outside';
    root.append(graph, outside);
    await ready(graph);
    const focused = () => (graph.shadowRoot!.activeElement as SVGElement | null)?.getAttribute('aria-label') ?? null;
    const items = [...graph.shadowRoot!.querySelectorAll<SVGElement>('[part="node"]')];
    const names = items.map(item => item.getAttribute('aria-label'));
    expect(new Set(names).size).to.equal(3);
    await focusByKeyboard(items[0]!);
    await sendKeys({ press: 'ArrowDown' });
    await waitUntil(() => focused() === names[1], 'ArrowDown reaches the second node', { timeout: 1000 });
    await sendKeys({ press: 'End' });
    await waitUntil(() => focused() === names[2], 'End reaches the last node', { timeout: 1000 });
    graph.shadowRoot!.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, composed: true, cancelable: true }));
    outside.focus();
    await graph.updateComplete; await nextFrame();
    expect(root.activeElement === outside).to.equal(true);
  });
});
