import { expect, fixture, html, nextFrame, waitUntil } from '@open-wc/testing';
import { sinkTexts } from '../../../../test/announcements.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { hoverUntilMatched, resetMouse } from '../../../../test/wtr-mouse.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import { drawPickingScene } from './graph-canvas.js';
import { GraphBuiltin3dEngine, type GraphBuiltin3dFrame } from './graph-builtin-3d-engine.js';
import { admitGraphEngineColumns } from './graph-engine-columns.js';
import { admitGraphNodeRenderer } from './graph-node-renderer.js';
import { normalizeGraphModel, graphLinkIdentity } from './graph-model.js';
import { panGraphCamera, projectSpatialPoint } from './graph-spatial.js';
import { GraphSpatialController } from './graph-spatial-controller.js';
import type { GraphEngineAdapterServices } from './graph-engine-adapter.js';
import { LyraGraph } from '../../lr-graph.js';
import type { LyraGraphCamera, LyraGraphEdge, LyraGraphNode } from './graph-model.js';
import type { LyraGraphSource } from '../../../data-sources.js';
void LyraGraph;

type Spatial = {
  draw(): void;
  hit(x: number, y: number): { id: string } | undefined;
  currentCamera: LyraGraphCamera;
  viewport(): { width: number; height: number };
};
const spatialOf = (graph: LyraGraph) => (graph as unknown as { spatial: Spatial }).spatial;
const camera = (): LyraGraphCamera => ({ yaw: 0, pitch: 0, distance: 300, target: { x: 0, y: 0, z: 0 } });

interface EngineData { readonly nodeCount: number }
function fakeEngine() {
  let host: Engine3dHost | undefined;
  const data: EngineData[] = [], cameras: LyraGraphCamera[] = [], styles: Record<string, unknown>[] = [];
  const positions = new Map<number, unknown>(), fits: (number | undefined)[] = [];
  let disposed = 0;
  const engine: Engine3dInstance & { setAppearance(value: unknown): void } = {
    contract: 1,
    async mount(container, callbacks) { host = callbacks; container.append(container.ownerDocument.createElement('canvas')); },
    setData(value) { data.push(value as EngineData); }, setAppearance() {},
    setStyle(value) { styles.push(value as Record<string, unknown>); }, setState() {}, resize() {},
    setCamera(value) { cameras.push(value as LyraGraphCamera); },
    fit(padding) { fits.push(padding); return { ...camera(), distance: 100 + (data.at(-1)?.nodeCount ?? 0) * 100 }; },
    positionOf(row) { return positions.has(row) ? positions.get(row) as { x: number; y: number; z: number } : { x: row * 20, y: 0, z: 0 }; },
    project(row) { return { x: 40 + row * 50, y: 60 }; }, pick() { return 0; },
    dispose() { disposed++; },
  };
  return { engine, data, cameras, styles, positions, fits, disposed: () => disposed, callbacks: () => host! };
}
function setup(nodes: readonly LyraGraphNode[] = [{ id: 'local-a', position: { x: 10, y: 20, z: 30 } }, { id: 'local-b', position: { x: 50, y: 20, z: 30 } }], gate: () => Promise<void> = async () => {}) {
  const created: ReturnType<typeof fakeEngine>[] = [];
  const services: GraphEngineAdapterServices = { available: () => true, async create() { await gate(); const value = fakeEngine(); created.push(value); return value.engine; } };
  class InjectedSpatial extends GraphSpatialController {
    constructor(...args: ConstructorParameters<typeof GraphSpatialController>) { super(args[0], { ...args[1], engineServices: services }); }
  }
  const graph = document.createElement('lr-graph') as LyraGraph;
  graph.style.cssText = 'display:block;inline-size:360px;block-size:280px'; graph.width = 360; graph.height = 280;
  graph.nodes = nodes;
  graph.engine = 'webgl'; graph.view = '3d';
  (graph as unknown as { loadSpatialController(): Promise<{ GraphSpatialController: typeof GraphSpatialController }> }).loadSpatialController = async () => ({ GraphSpatialController: InjectedSpatial });
  return { graph, created };
}
async function settle(graph: LyraGraph) { await graph.updateComplete; await nextFrame(); await nextFrame(); }
async function mounted(value: ReturnType<typeof setup>) {
  await waitUntil(() => value.created.length > 0 && value.created[0]!.data.length > 0, 'engine mounted with data', { timeout: 3000 });
  await settle(value.graph); return value.created[0]!;
}
function frame(viewport: { width: number; height: number }): GraphBuiltin3dFrame {
  return { world: [], edges: [], camera: camera(), viewport, fittedDistance: 300,
    paint: { nodes: new Map(), edges: new Map(), visibleEdges: new Set(), text: 'rgb(0, 0, 0)', selected: 'rgb(255, 0, 0)', font: 'sans-serif', fontSize: 12, dimmedOpacity: 0.35 },
    selectedNodeIds: [], selectedEdgeIds: [], dimmedNodeIds: [], dimmedEdgeIds: [], focusNodeId: null, withEdgeLabels: false, edgeLabelMinZoom: 0.6 };
}

describe('graph spatial hardening', () => {
  it('renders malformed non-string labels as their ids in the builtin 3D and list views', async () => {
    const throwing = { toString() { throw new Error('label'); } };
    const nodes = [{ id: 'a', label: Symbol('x'), position: { x: -40, y: 0, z: 0 } }, { id: 'b', label: throwing, position: { x: 40, y: 0, z: 0 } }] as unknown as LyraGraphNode[];
    const edges = [{ source: 'a', target: 'b', label: Symbol('edge') }] as unknown as LyraGraphEdge[];
    const communities = [{ id: 'group', label: Symbol('community'), memberIds: ['a'] }] as unknown as never[];
    const graph = await fixture<LyraGraph>(html`<lr-graph view="3d" node-labels="always" with-edge-labels .camera=${camera()} .nodes=${nodes} .edges=${edges} .communities=${communities}></lr-graph>`);
    await graph.updateComplete;
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    const ctx = canvas.getContext('2d')!;
    const original = ctx.fillText, texts: unknown[] = [];
    ctx.fillText = function (text, x, y) { texts.push(text); original.call(this, String(text), x, y); };
    try { expect(() => spatialOf(graph).draw()).not.to.throw(); } finally { ctx.fillText = original; }
    expect(texts.filter(text => typeof text !== 'string')).to.deep.equal([]);
    expect(texts).to.include.members(['a', 'b']);
    graph.view = 'list'; await graph.updateComplete;
    const rows = [...graph.shadowRoot!.querySelectorAll('[part="spatial-list-item"]')].map(row => row.textContent!.trim());
    expect(rows.length).to.equal(4);
    expect(rows.some(text => text.includes('[object') || text.includes('Symbol('))).to.equal(false);
    expect(rows[3]).to.include('group');
  });

  it('clears the whole picking backing store under a downscaled transform', () => {
    const canvas = document.createElement('canvas'); canvas.width = 100; canvas.height = 100;
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.fillStyle = 'rgb(255, 0, 0)'; ctx.fillRect(0, 0, 100, 100);
    ctx.setTransform(0.5, 0, 0, 0.5, 0, 0);
    drawPickingScene(ctx, { k: 1, x: 0, y: 0 }, { hulls: [], links: [], nodes: [] });
    expect(ctx.getImageData(90, 90, 1, 1).data[3]).to.equal(0);
    expect(Array.from(ctx.getTransform().toFloat32Array().slice(0, 1))).to.deep.equal([0.5]);
  });

  it('applies the layout scale to builtin 3D hits, screen positions and Shift-pan', async () => {
    const host = await fixture<HTMLDivElement>(html`<div style="transform: scale(2); transform-origin: 0 0">
      <lr-graph view="3d" style="inline-size: 360px; block-size: 280px" .camera=${camera()} .nodes=${[{ id: 'a', position: { x: 0, y: 0, z: 0 } }, { id: 'b', position: { x: 80, y: 0, z: 0 } }]}></lr-graph></div>`);
    const graph = host.querySelector<LyraGraph>('lr-graph')!;
    await graph.updateComplete; await nextFrame();
    const spatial = spatialOf(graph);
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[part="spatial-canvas"]')!;
    const rect = canvas.getBoundingClientRect(), hostRect = graph.getBoundingClientRect();
    const projected = projectSpatialPoint({ x: 80, y: 0, z: 0 }, spatial.currentCamera, spatial.viewport())!;
    const screen = graph.getNodeScreenPosition('b')!;
    expect(screen.x).to.be.closeTo(rect.left - hostRect.left + projected.x * 2, 0.5);
    expect(screen.y).to.be.closeTo(rect.top - hostRect.top + projected.y * 2, 0.5);
    expect(spatial.hit(rect.left + projected.x * 2, rect.top + projected.y * 2)?.id).to.equal('b');
    const before = spatial.currentCamera;
    const start = { x: rect.left + 10, y: rect.top + 10 };
    canvas.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, button: 0, pointerId: 9, shiftKey: true, clientX: start.x, clientY: start.y }));
    canvas.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 9, shiftKey: true, clientX: start.x + 40, clientY: start.y }));
    canvas.dispatchEvent(new PointerEvent('pointercancel', { bubbles: true, pointerId: 9 }));
    const expected = panGraphCamera(before, 20, 0, spatial.viewport());
    expect(spatial.currentCamera.target.x).to.be.closeTo(expected.target.x, 0.001);
    const bounds = canvas.getBoundingClientRect;
    canvas.getBoundingClientRect = () => new DOMRect(rect.left, rect.top, 0, 0);
    try { expect(spatial.hit(rect.left + projected.x * 2, rect.top + projected.y * 2)).to.equal(undefined); }
    finally { canvas.getBoundingClientRect = bounds; }
  });

  it('auto-fits WebGL after the first non-empty data and queues fit() behind a pending data push', async () => {
    const value = setup([]);
    await fixture(value.graph);
    await waitUntil(() => value.created.length > 0 && value.created[0]!.data.length > 0, 'empty engine mounted', { timeout: 3000 });
    await settle(value.graph);
    const engine = value.created[0]!;
    value.graph.nodes = [{ id: 'a' }, { id: 'b' }]; await settle(value.graph);
    expect(engine.cameras.at(-1)?.distance).to.equal(300);
    value.graph.nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    await value.graph.updateComplete;
    value.graph.fit();
    await settle(value.graph);
    expect(engine.cameras.at(-1)?.distance).to.equal(500);
  });

  it('hands a queued fit to the fallback renderer and lets a later camera supersede it', async () => {
    const wide = [{ id: 'a', position: { x: -4000, y: 0, z: 0 } }, { id: 'b', position: { x: 4000, y: 0, z: 0 } }];
    const value = setup(); await fixture(value.graph); const engine = await mounted(value);
    value.graph.nodes = wide; await value.graph.updateComplete;
    value.graph.fit();
    value.graph.camera = { ...camera(), distance: 777 };
    await settle(value.graph);
    expect(engine.cameras.at(-1)?.distance).to.equal(777);

    const other = setup(); await fixture(other.graph); const lost = await mounted(other);
    const distances: number[] = [];
    other.graph.addEventListener('lr-camera-change', (event) => distances.push(event.detail.camera.distance));
    other.graph.nodes = wide; await other.graph.updateComplete;
    other.graph.fit();
    lost.callbacks().lost('context-lost');
    await settle(other.graph);
    expect(distances.length).to.equal(1);
    expect(distances[0]).to.be.above(4000);
  });

  it('keeps a context-lost WebGL engine out of the builtin fallback path', async () => {
    const value = setup(); await fixture(value.graph); const engine = await mounted(value);
    engine.engine.setCamera = () => { throw new Error('dead context'); };
    (engine.engine as { setGlow?: () => Promise<void> }).setGlow = () => { throw new Error('dead context'); };
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    value.graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="zoom-in"]')!.click();
    value.graph.glow = true;
    await settle(value.graph);
    expect(value.graph.shadowRoot!.querySelectorAll('canvas[part="spatial-canvas"]').length).to.equal(1);
    expect(value.graph.shadowRoot!.querySelectorAll('[part="spatial-list-item"]').length).to.equal(0);
  });

  it('fails closed on hostile column label arrays', () => {
    const base = { ids: ['a'], source: new Uint32Array(), target: new Uint32Array() };
    const hidden = ['x'.repeat(5 * 1024 * 1024)];
    Object.defineProperty(hidden, Symbol.iterator, { value: function* () { /* hide every label */ } });
    expect(admitGraphEngineColumns({ ...base, labels: hidden }).ok).to.equal(false);
    const throwing = new Proxy(['a'], { get(target, key, receiver) { if (key === '0') throw new Error('hostile'); return Reflect.get(target, key, receiver); } });
    expect(() => admitGraphEngineColumns({ ...base, labels: throwing })).not.to.throw();
    expect(admitGraphEngineColumns({ ...base, labels: throwing }).ok).to.equal(false);
    let reads = 0;
    const shifting = new Proxy(['label'], { get(target, key, receiver) { if (key === '0' && ++reads > 1) return 7; return Reflect.get(target, key, receiver); } });
    const result = admitGraphEngineColumns({ ...base, labels: shifting });
    expect(result.ok).to.equal(true);
    if (result.ok) expect([...result.value.columns.labels!]).to.deep.equal(['label']);
  });

  it('honors local reduced motion, direction and device-pixel-ratio changes in WebGL', async () => {
    const resolution: (() => void)[] = [];
    const nativeMatch = window.matchMedia;
    window.matchMedia = (query: string) => {
      const list = nativeMatch.call(window, query);
      if (!query.startsWith('(resolution')) return list;
      const add = list.addEventListener.bind(list);
      // A plain stand-in: MediaQueryList's own accessors cannot be overwritten on a derived object.
      return { matches: list.matches, media: list.media, onchange: null,
        addListener: () => undefined, removeListener: () => undefined, dispatchEvent: () => true,
        addEventListener: (type: string, listener: () => void) => { if (type === 'change') resolution.push(listener); add(type, listener); },
        removeEventListener: list.removeEventListener.bind(list) } as unknown as MediaQueryList;
    };
    try {
      const value = setup();
      const wrapper = await fixture<HTMLDivElement>(html`<div data-lr-motion="reduce" dir="rtl"></div>`);
      wrapper.append(value.graph);
      const engine = await mounted(value);
      expect(engine.styles.at(-1)?.['reducedMotion']).to.equal(true);
      expect(engine.styles.at(-1)?.['direction']).to.equal('rtl');
      expect(resolution.length).to.be.above(0);
      const spatial = spatialOf(value.graph), draw = spatial.draw;
      let draws = 0;
      spatial.draw = function () { draws++; draw.call(this); };
      try {
        await settle(value.graph); draws = 0;
        // Firing re-arms the watcher, which registers a fresh listener: fire only the current ones.
        for (const listener of resolution.splice(0)) listener();
        await settle(value.graph);
        expect(draws).to.be.above(0);
      } finally { spatial.draw = draw; }
    } finally { window.matchMedia = nativeMatch; }
  });

  it('caps the builtin 3D backing store by pixel area', () => {
    const canvas = document.createElement('canvas');
    const engine = new GraphBuiltin3dEngine(canvas, canvas.getContext('2d')!);
    engine.draw(frame({ width: 4500, height: 4500 }));
    expect(canvas.width * canvas.height).to.be.at.most(16_777_216);
    engine.draw(frame({ width: 300, height: 10 }));
    expect(canvas.width).to.be.at.least(300);
    engine.dispose();
  });

  it('admits only finite own engine coordinates when falling back from WebGL', async () => {
    const value = setup(); await fixture(value.graph); const engine = await mounted(value);
    engine.positions.set(0, { x: 5e9, y: Number.NaN, z: 0 });
    engine.positions.set(1, { x: 5e9, y: 1, z: 2 });
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    expect(value.graph.getNodePosition3d('local-a')).to.deep.equal({ x: 10, y: 20, z: 30 });
    expect(value.graph.getNodePosition3d('local-b')).to.deep.equal({ x: 1_000_000, y: 1, z: 2 });
    let reads = 0;
    const value2 = setup(); await fixture(value2.graph); const engine2 = await mounted(value2);
    engine2.positions.set(0, { get x() { reads++; return 1; }, y: 0, z: 0 });
    engine2.callbacks().lost('context-lost'); await settle(value2.graph);
    expect(reads).to.equal(0);
    expect(value2.graph.getNodePosition3d('local-a')).to.deep.equal({ x: 10, y: 20, z: 30 });
  });

  it('admits plain mesh descriptors created in another realm', async () => {
    const frameElement = await fixture<HTMLIFrameElement>(html`<iframe></iframe>`);
    const realm = frameElement.contentWindow! as unknown as typeof globalThis;
    const mesh = new realm.Object() as { positions?: Float32Array; normals?: Float32Array };
    mesh.positions = new realm.Float32Array([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0]);
    mesh.normals = new realm.Float32Array([0, 0, 1]);
    const meshes = await admitGraphNodeRenderer(() => mesh, 1, index => Object.freeze({ id: String(index), index }), () => true, async () => {});
    expect(meshes?.length).to.equal(1);
    expect(meshes?.[0]?.positions.length).to.equal(9);
  });

  it('keeps native search styling, an unclipped spatial focus ring and a source select hover', async () => {
    const summary = { nodes: 1, edges: 0 };
    const row = { key: 'node:a', order: 0, value: { kind: 'node' as const, value: { id: 'a' } } };
    const source: LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }> = { revision: 1, records: { revision: 1,
      query: async () => ({ rows: [row], total: 1, summary }), lookup: async () => [row], locate: async () => 0 },
    scene: async () => ({ nodes: [{ key: 'node:a', value: { id: 'a' }, position: { x: 0, y: 0, z: 0 } }], edges: [], total: summary, coverage: 'neighborhood', worldBounds: null }) };
    const graph = await fixture<LyraGraph>(html`<lr-graph view="list" style="--lr-input-fill: rgb(1, 2, 3)" .graphSource=${source}></lr-graph>`);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[data-source-key]'), 'source rendered');
    const input = graph.shadowRoot!.querySelector<HTMLInputElement>('.native-search-input')!;
    expect(getComputedStyle(input).backgroundColor).to.equal('rgb(1, 2, 3)');
    input.value = 'a'; input.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[part="search-clear"]'), 'clear rendered');
    expect(getComputedStyle(graph.shadowRoot!.querySelector('[part="search-clear"]')!).borderTopWidth).to.equal('0px');
    const select = graph.shadowRoot!.querySelector<HTMLSelectElement>('[part="source-kind"]')!;
    const resting = getComputedStyle(select).backgroundColor;
    await hoverUntilMatched(select, 'source kind select hovered');
    await waitUntil(() => getComputedStyle(select).backgroundColor !== resting, 'select hover fill', { timeout: 1000 });
    await resetMouse();
    const spatial = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${[{ id: 'a' }]}></lr-graph>`);
    await spatial.updateComplete;
    const canvas = spatial.shadowRoot!.querySelector<HTMLElement>('[part="spatial-canvas"]')!;
    await focusByKeyboard(canvas);
    expect(parseFloat(getComputedStyle(canvas).outlineOffset)).to.be.at.most(0);
  });

  it('keeps implicit edges distinct from unrelated implicit and explicit identities', () => {
    const model = normalizeGraphModel([], [
      { id: 'a->b', source: 'x', target: 'y' },
      { source: 'a', target: 'b' },
      { source: 'implicit:a', target: 'b' },
      { source: 'a', target: 'b' },
    ], [], []);
    expect(model.links.length).to.equal(3);
    expect(new Set(model.links.map(graphLinkIdentity)).size).to.equal(3);
    const reversed = normalizeGraphModel([], [
      { source: 'implicit:a', target: 'b' },
      { id: 'a->b', source: 'x', target: 'y' },
      { source: 'a', target: 'b' },
    ], [], []);
    expect(reversed.links.length).to.equal(3);
    expect(new Set(reversed.links.map(graphLinkIdentity)).size).to.equal(3);
  });

  it('joins the fallback reason and outcome through the localized sentence-pair message', async () => {
    const value = setup(); await fixture(value.graph); const engine = await mounted(value);
    value.graph.strings = { sentencePair: '{second} ({first})', engine3dContextLost: 'Lost', engine3dShowingBuiltin: 'Builtin', engine3dShowingList: 'List' };
    await value.graph.updateComplete;
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    await waitUntil(() => sinkTexts('assertive').some(entry => /^(Builtin|List) \(Lost\)$/u.test(entry)), 'the pair template orders the announcement', { timeout: 1000 });
  });

  it('announces custom-node and glow unavailability independently', async () => {
    const graph = await fixture<LyraGraph>(html`<lr-graph view="3d" .nodes=${[{ id: 'a' }]}></lr-graph>`);
    graph.strings = { graphGlowUnavailable: 'Glow off here', graphCustomNodesUnavailable: 'Custom off here' };
    await graph.updateComplete;
    const count = (text: string) => sinkTexts('assertive').filter(entry => entry === text).length;
    graph.nodeRenderer = () => null; await graph.updateComplete;
    await waitUntil(() => count('Custom off here') > 0, 'custom notice announced', { timeout: 1000 });
    const glowBefore = count('Glow off here');
    graph.glow = true; await graph.updateComplete;
    await waitUntil(() => count('Glow off here') === glowBefore + 1, 'glow notice announced', { timeout: 1000 });
    graph.nodeRenderer = undefined; await graph.updateComplete; await nextFrame(); await nextFrame();
    expect(count('Glow off here')).to.equal(glowBefore + 1);
  });

  it('reports no screen position while the 3D surface has no visual box', async () => {
    const value = setup(); const wrapper = await fixture<HTMLDivElement>(html`<div></div>`);
    wrapper.append(value.graph); await mounted(value);
    const builtin = document.createElement('lr-graph') as LyraGraph;
    builtin.view = '3d'; builtin.camera = camera(); builtin.nodes = [{ id: 'local-a', position: { x: 0, y: 0, z: 0 } }];
    wrapper.append(builtin); await builtin.updateComplete; await nextFrame();
    for (const graph of [value.graph, builtin]) {
      const shown = graph.getNodeScreenPosition('local-a')!;
      expect(shown.x).to.be.above(0);
      wrapper.style.transformOrigin = '0 0'; wrapper.style.transform = 'scale(2)';
      expect(graph.getNodeScreenPosition('local-a')!.x).to.be.closeTo(shown.x * 2, 1);
      wrapper.style.transform = 'scale(0)';
      expect(graph.getNodeScreenPosition('local-a')).to.equal(undefined);
      wrapper.style.transform = '';
      const part = graph.shadowRoot!.querySelector<HTMLElement>('[part="spatial-canvas"]')!;
      part.style.display = 'none';
      expect(graph.getNodeScreenPosition('local-a')).to.equal(undefined);
      part.style.display = '';
      expect(graph.getNodeScreenPosition('local-a')!.x).to.be.closeTo(shown.x, 1);
    }
  });

  it('fits the new WebGL scene when the authored camera is cleared together with the data', async () => {
    const value = setup(); value.graph.camera = { ...camera(), distance: 777 };
    await fixture(value.graph); const engine = await mounted(value);
    expect(engine.cameras.at(-1)?.distance).to.equal(777);
    value.graph.camera = undefined;
    value.graph.nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];
    await settle(value.graph);
    expect(engine.cameras.at(-1)?.distance).to.equal(500);

    let open!: () => void; const gate = new Promise<void>(resolve => { open = resolve; });
    const pending = setup(undefined, () => gate); pending.graph.camera = { ...camera(), distance: 777 };
    await fixture(pending.graph); await settle(pending.graph);
    pending.graph.camera = undefined; await settle(pending.graph);
    open();
    expect((await mounted(pending)).cameras.at(-1)?.distance).to.equal(300);
  });

  it('keeps the padding of a column fit() requested before the WebGL engine mounts', async () => {
    let open!: () => void; const gate = new Promise<void>(resolve => { open = resolve; });
    const value = setup([], () => gate);
    value.graph.graphColumns = { ids: ['a', 'b'], source: new Uint32Array([0]), target: new Uint32Array([1]) };
    await fixture(value.graph); await settle(value.graph);
    value.graph.fit({ padding: 37 });
    open();
    const engine = await mounted(value);
    expect(engine.fits.at(-1)).to.equal(37);
  });

  it('releases a context-lost engine that then fails, without another fallback step', async () => {
    const value = setup(); const details: unknown[] = [];
    value.graph.addEventListener('lr-engine-fallback', event => details.push(event.detail));
    await fixture(value.graph); const engine = await mounted(value);
    engine.callbacks().lost('context-lost');
    engine.callbacks().lost('error');
    await settle(value.graph);
    expect(engine.disposed()).to.equal(1);
    expect(details.length).to.equal(1);
    expect((details[0] as { reason: string }).reason).to.equal('context-lost');
    expect(value.graph.shadowRoot!.querySelectorAll('canvas[part="spatial-canvas"]').length).to.equal(1);
    expect(value.graph.shadowRoot!.querySelectorAll('[part="spatial-list-item"]').length).to.equal(0);
  });

  it('drops a glow notice with the engine that caused it', async () => {
    let gate = Promise.resolve();
    const value = setup(undefined, () => gate); value.graph.glow = true;
    await fixture(value.graph); await mounted(value);
    const notice = () => value.graph.shadowRoot!.querySelectorAll('[part="glow-notice"]').length;
    expect(notice(), 'the first engine has no glow').to.equal(1);
    let open!: () => void; gate = new Promise<void>(resolve => { open = resolve; });
    const parent = value.graph.parentElement!;
    value.graph.remove(); parent.append(value.graph); await settle(value.graph);
    expect(value.graph.shadowRoot!.querySelectorAll('[part="loading"]').length, 'the replacement is loading').to.equal(1);
    expect(notice()).to.equal(0);
    open();
  });

  for (const order of ['after', 'just before', 'with an update pending after']) {
    it(`keeps a context-lost engine whose pending glow request is rejected ${order} the loss, and asks again after the restore`, async () => {
      const value = setup(); await fixture(value.graph); const engine = await mounted(value);
      const requests: { enabled: boolean; reject: (reason: Error) => void }[] = [];
      (engine.engine as { setGlow?: (enabled: boolean) => Promise<void> }).setGlow = enabled =>
        new Promise<void>((_resolve, reject) => { requests.push({ enabled, reject }); });
      value.graph.glow = true; await settle(value.graph);
      expect(requests.map(request => request.enabled)).to.deep.equal([true]);
      if (order === 'just before') requests[0]!.reject(new Error('context lost'));
      // An update already queued renders the hidden surface in a different microtask.
      if (order === 'with an update pending after') value.graph.requestUpdate();
      engine.callbacks().lost('context-lost');
      if (order !== 'just before') requests[0]!.reject(new Error('context lost'));
      await settle(value.graph);
      expect(engine.disposed()).to.equal(0);
      engine.callbacks().restored!(); await settle(value.graph);
      expect(value.graph.shadowRoot!.querySelectorAll('[data-webgl-host]:not([hidden])').length).to.equal(1);
      await waitUntil(() => requests.length > 1 && requests.at(-1)!.enabled, 'glow requested again', { timeout: 1000 });
    });
  }

  it('hands camera changes made during a context loss to the restored engine', async () => {
    const value = setup(); await fixture(value.graph); const engine = await mounted(value);
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    const before = engine.cameras.length;
    value.graph.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="zoom-in"]')!.click();
    await settle(value.graph);
    const zoomed = spatialOf(value.graph).currentCamera.distance;
    expect(zoomed).to.be.below(300);
    expect(engine.cameras.length, 'the lost engine is not driven').to.equal(before);
    engine.callbacks().restored!(); await settle(value.graph);
    expect(engine.cameras.at(-1)?.distance).to.be.closeTo(zoomed, 1e-6);
  });

  it('holds no wheel listener on a surface that a context loss hid while focused', async () => {
    const value = setup(); await fixture(value.graph); const engine = await mounted(value);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    const listeners = new Set<unknown>();
    const add = surface.addEventListener.bind(surface), remove = surface.removeEventListener.bind(surface);
    surface.addEventListener = ((type: string, listener: EventListener, options?: AddEventListenerOptions) => {
      if (type === 'wheel') listeners.add(listener); add(type, listener, options);
    }) as typeof surface.addEventListener;
    surface.removeEventListener = ((type: string, listener: EventListener, options?: EventListenerOptions) => {
      if (type === 'wheel') listeners.delete(listener); remove(type, listener, options);
    }) as typeof surface.removeEventListener;
    await focusByKeyboard(surface);
    expect(listeners.size, 'focus arms the wheel').to.equal(1);
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    expect(listeners.size, 'hidden surface').to.equal(0);
    engine.callbacks().restored!(); await settle(value.graph);
    const focused = value.graph.shadowRoot!.activeElement === surface;
    expect(listeners.size, 'restored surface').to.equal(focused ? 1 : 0);
    surface.blur();
    expect(listeners.size, 'blurred surface').to.equal(0);
    await focusByKeyboard(surface);
    expect(listeners.size, 'focus arms the wheel again').to.equal(1);
  });

  it('clears every backing-store pixel of the builtin 3D canvas under fractional and capped scales', () => {
    const own = Object.getOwnPropertyDescriptor(window, 'devicePixelRatio');
    try {
      for (const [ratio, width, height] of [[1.25, 333.3, 217.7], [1.1, 101.7, 99.1], [1.5, 77.77, 33.33], [1.75, 640.4, 480.6], [3, 121.21, 77.1], [1, 4500.5, 4500.5]] as const) {
        Object.defineProperty(window, 'devicePixelRatio', { configurable: true, value: ratio });
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
        const engine = new GraphBuiltin3dEngine(canvas, ctx);
        engine.draw(frame({ width, height }));
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.fillStyle = 'rgb(255, 0, 0)'; ctx.fillRect(0, 0, canvas.width, canvas.height);
        engine.draw(frame({ width, height }));
        for (const [x, y, w, h] of [[0, 0, canvas.width, 1], [0, canvas.height - 1, canvas.width, 1], [0, 0, 1, canvas.height], [canvas.width - 1, 0, 1, canvas.height]] as const) {
          const pixels = ctx.getImageData(x, y, w, h).data;
          let painted = 0;
          for (let index = 3; index < pixels.length; index += 4) if (pixels[index]) painted++;
          expect(painted, `${ratio} ${width}x${height} edge ${x},${y}`).to.equal(0);
        }
        engine.dispose();
      }
    } finally {
      if (own) Object.defineProperty(window, 'devicePixelRatio', own);
      else delete (window as { devicePixelRatio?: number }).devicePixelRatio;
    }
  });

  it('caps the WebGL label overlay by pixel area', async () => {
    const value = setup(); value.graph.style.cssText = 'display:block;inline-size:4600px;block-size:4600px';
    await fixture(value.graph); await mounted(value);
    const labels = value.graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!;
    expect(labels.clientWidth * labels.clientHeight).to.be.above(16_777_216);
    await waitUntil(() => labels.width > 300, 'labels drawn');
    expect(labels.width * labels.height).to.be.at.most(16_777_216);
  });

  it('sizes the source search like a field and keeps native input events inside', async () => {
    const summary = { nodes: 1, edges: 0 };
    const row = { key: 'node:a', order: 0, value: { kind: 'node' as const, value: { id: 'a' } } };
    const source: LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }> = { revision: 1, records: { revision: 1,
      query: async () => ({ rows: [row], total: 1, summary }), lookup: async () => [row], locate: async () => 0 },
    scene: async () => ({ nodes: [], edges: [], total: summary, coverage: 'neighborhood', worldBounds: null }) };
    const graph = await fixture<LyraGraph>(html`<lr-graph view="list" style="--lr-icon-button-size: 41px" .graphSource=${source}></lr-graph>`);
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[data-source-key]'), 'source rendered');
    const input = graph.shadowRoot!.querySelector<HTMLInputElement>('[part="source-search"]')!;
    const style = getComputedStyle(input);
    expect(input.getBoundingClientRect().height).to.be.at.least(41);
    for (const value of [style.paddingTop, style.paddingBottom, style.paddingLeft, style.borderTopLeftRadius]) expect(parseFloat(value)).to.be.above(0);
    expect(parseFloat(style.paddingRight)).to.be.at.least(41);
    const leaked: string[] = [];
    graph.parentElement!.addEventListener('input', event => leaked.push((event.composedPath()[0] as Element).localName));
    input.value = 'a';
    input.dispatchEvent(new InputEvent('input', { bubbles: true, composed: true }));
    graph.shadowRoot!.querySelector('[part="source-kind"]')!.dispatchEvent(new Event('input', { bubbles: true, composed: true }));
    await waitUntil(() => !!graph.shadowRoot!.querySelector('[part="search-clear"]'), 'the search value is still applied');
    expect(leaked).to.deep.equal([]);
  });
});
