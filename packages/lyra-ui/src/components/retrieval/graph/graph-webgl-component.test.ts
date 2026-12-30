import { expect, fixture, nextFrame, waitUntil } from '@open-wc/testing';
import { holdFrames } from '../../../../test/frames.js';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import type { LyraGraphSource } from '../../../data-sources.js';
import { projectSpatialPoint } from './graph-spatial.js';
import { GraphSpatialController } from './graph-spatial-controller.js';
import type { GraphEngineAdapterServices } from './graph-engine-adapter.js';
import { LyraGraph } from '../../lr-graph.js';
import type { LyraGraphCamera, LyraGraphEdge, LyraGraphNode } from './graph-model.js';
void LyraGraph;

const camera = (): LyraGraphCamera => ({ yaw: 0, pitch: 0, distance: 500, target: { x: 0, y: 0, z: 0 } });
interface Data { readonly spatialAppearance?: { readonly dimmedOpacity?: number; readonly edgeCurvatures?: Float32Array }; readonly nodeCount: number; readonly labels?: readonly string[]; readonly positions?: Float32Array; readonly source: Uint32Array; readonly target: Uint32Array }
function deferred() { let resolve!: () => void; const promise = new Promise<void>((done) => { resolve = done; }); return { promise, resolve }; }
function fakeEngine(gate?: Promise<void>) {
  let host: Engine3dHost | undefined, canvas: HTMLCanvasElement | undefined, disposals = 0;
  const data: Data[] = [], appearances: unknown[] = [], cameras: LyraGraphCamera[] = [];
  const screens = new Map<number, { x: number; y: number }>();
  const states: { selected?: ReadonlySet<number> }[] = [];
  const positions = new Map<number, { x: number; y: number; z: number }>();
  const engine: Engine3dInstance & { setAppearance(value: unknown): void } = {
    contract: 1,
    async mount(container, callbacks) { host = callbacks; canvas = container.ownerDocument.createElement('canvas'); container.append(canvas); if (gate) await gate; },
    setData(value) { data.push(value as Data); }, setAppearance(value) { appearances.push(value); },
    setStyle() {}, setState(value) { states.push(value); }, resize() {},
    setCamera(value) { cameras.push(value as LyraGraphCamera); },
    fit() { return { ...camera(), distance: 800 }; },
    positionOf(row) { const moved = positions.get(row); if (moved) return moved; const values = data.at(-1)?.positions; return values ? { x: values[row * 3]!, y: values[row * 3 + 1]!, z: values[row * 3 + 2]! } : { x: row * 20, y: 0, z: 0 }; },
    project(row) { return screens.get(row) ?? { x: 40 + row * 50, y: 60 }; }, pick() { return 0; },
    dispose() { disposals++; canvas?.remove(); },
  };
  return { engine, data, appearances, cameras, positions, screens, states, callbacks: () => host!, disposals: () => disposals };
}
function setup(options: { available?: boolean; gate?: Promise<void>; remountGate?: Promise<void>; firstMountOnly?: boolean; configure?: (engine: ReturnType<typeof fakeEngine>['engine']) => void } = {}) {
  let probes = 0, loads = 0;
  const created: ReturnType<typeof fakeEngine>[] = [];
  const services: GraphEngineAdapterServices = { available() { probes++; return options.available ?? true; }, async create() {
    loads++;
    const value = fakeEngine(options.firstMountOnly && loads > 1 ? undefined : (loads > 1 && options.remountGate) || options.gate);
    options.configure?.(value.engine);
    created.push(value);
    return value.engine;
  } };
  class InjectedSpatial extends GraphSpatialController {
    constructor(...args: ConstructorParameters<typeof GraphSpatialController>) { super(args[0], { ...args[1], engineServices: services }); }
  }
  const graph = document.createElement('lr-graph') as LyraGraph;
  graph.style.cssText = 'display:block;inline-size:360px;block-size:280px'; graph.width = 360; graph.height = 280;
  graph.nodes = [{ id: 'local-a', position: { x: 10, y: 20, z: 30 } }, { id: 'local-b', position: { x: 50, y: 20, z: 30 } }];
  graph.edges = [{ id: 'local-edge', source: 'local-a', target: 'local-b' }];
  (graph as unknown as { loadSpatialController(): Promise<{ GraphSpatialController: typeof GraphSpatialController }> }).loadSpatialController = async () => ({ GraphSpatialController: InjectedSpatial });
  return { graph, created, probes: () => probes, loads: () => loads };
}
async function settle(graph: LyraGraph) { await graph.updateComplete; await nextFrame(); await nextFrame(); }
async function mounted(value: ReturnType<typeof setup>) {
  await waitUntil(() => value.created.length > 0 && value.created[0]!.data.length > 0, 'eligible graph engine mounted and received data', { timeout: 3000 });
  await settle(value.graph); return value.created[0]!;
}
const listRows = (graph: LyraGraph) => [...graph.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="spatial-list-item"]')];
const control = (graph: LyraGraph, action: string) => graph.shadowRoot!.querySelector<HTMLButtonElement>(`[data-spatial-action="${action}"]`)!;
function source(): LyraGraphSource<LyraGraphNode, LyraGraphEdge & { readonly id: string }> {
  const row = { key: 'node:remote', order: 0, value: { kind: 'node' as const, value: { id: 'remote', label: 'Remote authoritative node' } } };
  return { revision: 1, records: { revision: 1, query: async () => ({ rows: [row], total: 1, summary: { nodes: 1, edges: 0 } }),
    lookup: async (keys) => keys.includes(row.key) ? [row] : [], locate: async (key) => key === row.key ? 0 : null },
    scene: async (request) => ({ nodes: request.includeKeys.length && !request.includeKeys.includes(row.key) ? [] : [{ key: row.key, value: row.value.value, position: { x: 0, y: 0, z: 0 } }], edges: [], total: { nodes: 1, edges: 0 }, coverage: 'neighborhood', worldBounds: null }) };
}

describe('graph optional engine component integration', () => {
  it('keeps the last drawn rows while glow skips frames and accepts new rows only after a draw', async () => {
    const glow = deferred();
    let revision = -1, loading = false;
    let drawn: ((revision: number) => void) | undefined;
    const value = setup({ configure(engine) {
      const setData = engine.setData.bind(engine);
      Object.assign(engine, {
        [Symbol.for('@aceshooting/lyra-3d/graph.onDraw')](notify: (revision: number) => void) { drawn = notify; },
        setData(data: unknown, next: number) { setData(data, next); revision = next; },
        setGlow(enabled: boolean) { loading = enabled; return enabled ? glow.promise : Promise.resolve(); },
      });
    } });
    const graph = value.graph;
    graph.engine = 'webgl'; graph.view = '3d'; graph.edges = [];
    graph.nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
    await fixture(graph);
    const engine = await mounted(value);
    const seen: string[] = [];
    graph.addEventListener('lr-node-activate', event => seen.push(event.detail.nodeId));
    const click = (row: number) => engine.callbacks().pick(row, { ctrl: false, shift: false, double: false });
    click(0);
    const beforeFirstDraw = seen.splice(0);
    drawn?.(revision);
    click(0);
    expect(seen.splice(0)).to.deep.equal(['a']);

    graph.glow = true;
    await waitUntil(() => loading, 'glow setup begins');
    const previous = revision;
    graph.nodes = [{ id: 'b' }, { id: 'a' }, { id: 'c' }];
    await waitUntil(() => revision > previous, 'the engine receives the reordered rows');
    await settle(graph);
    click(0); click(2);
    const duringLoad = seen.splice(0);
    glow.resolve();
    await settle(graph);
    click(0);
    const afterLoad = seen.splice(0);
    drawn?.(revision);
    click(0);
    expect({ beforeFirstDraw, duringLoad, afterLoad, afterDraw: seen }).to.deep.equal({
      beforeFirstDraw: [], duringLoad: ['c'], afterLoad: [], afterDraw: ['b'],
    });
  });

  for (const columns of [false, true]) {
    it(`takes an engine click for a ${columns ? 'column' : 'object'} node only when its canvas shows that node`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.edges = [];
      const show = (...ids: string[]): void => {
        if (columns) value.graph.graphColumns = { ids, source: new Uint32Array(), target: new Uint32Array() };
        else value.graph.nodes = ids.map((id) => ({ id }));
      };
      show('a', 'b');
      await fixture(value.graph); const engine = await mounted(value); await settle(value.graph);
      const seen: string[] = []; value.graph.addEventListener('lr-node-activate', (event) => seen.push(event.detail.nodeId));
      const click = (): void => { for (const row of [0, 1]) engine.callbacks().pick(row, { ctrl: false, shift: false, double: false }); };
      const setData = engine.engine.setData.bind(engine.engine);
      // The engine has the new rows, and its canvas shows them a frame later.
      engine.engine.setData = (...input) => { setData(...input); queueMicrotask(click); };
      for (const [ids, expected] of [[['a', 'b'], ['a', 'b']], [['b', 'a'], []], [['b', 'c'], ['b']]] as const) {
        const pushes = engine.data.length;
        show(...ids);
        await waitUntil(() => engine.data.length > pushes, 'the engine has the new rows');
        await settle(value.graph);
        expect(seen.splice(0), ids.join()).to.deep.equal(expected);
      }
      click();
      expect(seen).to.deep.equal(['b', 'c']);
    });
  }

  for (const columns of [false, true]) {
    it(`takes an engine click for ${columns ? 'a column' : 'an object'} edge that has another number after a new node`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      const show = (...ids: string[]): void => {
        if (columns) value.graph.graphColumns = { ids, source: new Uint32Array([0]), target: new Uint32Array([1]) };
        else value.graph.nodes = ids.map((id) => ({ id }));
      };
      if (!columns) value.graph.edges = [{ id: 'a-b', source: 'a', target: 'b' }];
      show('a', 'b');
      await fixture(value.graph); const engine = await mounted(value); await settle(value.graph);
      const seen: string[] = [];
      value.graph.addEventListener('lr-edge-activate', (event) => seen.push(`${event.detail.sourceNodeId}-${event.detail.targetNodeId}`));
      value.graph.addEventListener('lr-node-activate', (event) => seen.push(event.detail.nodeId));
      const click = (row: number): void => engine.callbacks().pick(row, { ctrl: false, shift: false, double: false });
      const setData = engine.engine.setData.bind(engine.engine);
      // The engine counts in the new rows, and its canvas shows them a frame later.
      engine.engine.setData = (...input) => { setData(...input); queueMicrotask(() => { click(3); click(2); }); };
      const pushes = engine.data.length;
      show('a', 'b', 'c');
      await waitUntil(() => engine.data.length > pushes, 'the engine has the new rows');
      await settle(value.graph);
      expect(seen.splice(0)).to.deep.equal(['a-b']);
      click(2);
      expect(seen).to.deep.equal(['c']);
    });
  }

  for (const columns of [false, true]) {
    it(`takes an engine click for ${columns ? 'a column' : 'an object'} edge only when its canvas shows the same ends`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      const connect = (source: number, target: number): void => {
        const ids = ['a', 'b'];
        if (columns) value.graph.graphColumns = { ids, source: new Uint32Array([source]), target: new Uint32Array([target]) };
        else value.graph.edges = [{ id: 'link', source: ids[source]!, target: ids[target]! }];
      };
      value.graph.nodes = [{ id: 'a' }, { id: 'b' }];
      connect(0, 1);
      await fixture(value.graph); const engine = await mounted(value); await settle(value.graph);
      const seen: string[] = [];
      value.graph.addEventListener('lr-edge-activate', (event) => seen.push(`${event.detail.sourceNodeId}-${event.detail.targetNodeId}`));
      const click = (): void => engine.callbacks().pick(2, { ctrl: false, shift: false, double: false });
      click();
      expect(seen.splice(0)).to.deep.equal(['a-b']);
      const setData = engine.engine.setData.bind(engine.engine);
      // The engine has the reversed edge under the same id, and its canvas shows it a frame later.
      engine.engine.setData = (...input) => { setData(...input); queueMicrotask(click); };
      const pushes = engine.data.length;
      connect(1, 0);
      await waitUntil(() => engine.data.length > pushes, 'the engine has the reversed edge');
      await settle(value.graph);
      expect(seen.splice(0)).to.deep.equal([]);
      click();
      expect(seen).to.deep.equal(['b-a']);
    });
  }

  for (const id of ['a', 'b']) {
    const title = id === 'a' ? 'lets go of replaced rows while its engine is hidden' : 'loads only the new WebGL rows on reveal';
    it(title, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.edges = [];
      value.graph.nodes = [{ id: 'a' }];
      await fixture(value.graph); const engine = await mounted(value); await settle(value.graph);
      const seen: string[] = []; value.graph.addEventListener('lr-node-activate', (event) => seen.push(event.detail.nodeId));
      const click = (target = engine): string[] => { target.callbacks().pick(0, { ctrl: false, shift: false, double: false }); return seen.splice(0); };
      expect(click()).to.deep.equal(['a']);
      const pushes = engine.data.length;
      value.graph.style.display = 'none';
      await settle(value.graph);
      expect(engine.disposals()).to.equal(0);
      value.graph.style.display = 'block';
      await settle(value.graph);
      expect(value.loads(), 'unchanged data reuses the mounted engine').to.equal(1);
      expect(click()).to.deep.equal(['a']);
      value.graph.style.display = 'none';
      await settle(value.graph);
      value.graph.nodes = [{ id, position: { x: 25, y: 0, z: 0 } }];
      await settle(value.graph);
      expect(engine.data.length).to.equal(pushes);
      expect(engine.disposals(), 'the previous engine releases its scene while hidden').to.equal(1);
      expect(value.loads(), 'replacement waits until visible').to.equal(1);
      expect(click()).to.deep.equal([]);
      value.graph.style.display = 'block';
      await waitUntil(() => value.created[1]?.data.length, 'the replacement engine has the new rows', { timeout: 3000 });
      await settle(value.graph);
      const current = value.created[1]!;
      expect(current.data.at(-1)?.positions?.[0]).to.equal(25);
      expect(click(), 'the retired engine stays silent').to.deep.equal([]);
      expect(click(current)).to.deep.equal([id]);
    });
  }

  const replaceInBackground = async (lost: boolean) => {
    const value = setup(), graph = value.graph;
    graph.engine = 'webgl'; graph.view = '3d'; graph.edges = [];
    graph.nodes = [{ id: 'a' }];
    await fixture(graph);
    const engine = await mounted(value), pushes = engine.data.length;
    if (lost) {
      engine.callbacks().lost('context-lost');
      await waitUntil(() => graph.shadowRoot!.querySelector('[data-webgl-host][hidden]') !== null, 'the builtin renderer takes over');
      await settle(graph);
    }
    const doc = graph.ownerDocument;
    const visibility = Object.getOwnPropertyDescriptor(doc, 'visibilityState');
    const hidden = Object.getOwnPropertyDescriptor(doc, 'hidden');
    const release = holdFrames();
    try {
      Object.defineProperty(doc, 'visibilityState', { configurable: true, value: 'hidden' });
      Object.defineProperty(doc, 'hidden', { configurable: true, value: true });
      doc.dispatchEvent(new Event('visibilitychange'));
      expect(engine.disposals()).to.equal(0);
      graph.nodes = [{ id: 'b' }];
      if (lost) graph.camera = { ...camera(), yaw: 0.6 };
      await graph.updateComplete;
      expect(engine.disposals()).to.equal(1);
      expect(engine.data.length).to.equal(pushes);
      expect(value.loads()).to.equal(1);
    } finally {
      if (visibility) Object.defineProperty(doc, 'visibilityState', visibility); else Reflect.deleteProperty(doc, 'visibilityState');
      if (hidden) Object.defineProperty(doc, 'hidden', hidden); else Reflect.deleteProperty(doc, 'hidden');
      try { doc.dispatchEvent(new Event('visibilitychange')); } finally { release(); }
    }
    await waitUntil(() => value.created[1]?.data.length, 'returning to the tab loads the replacement', { timeout: 3000 });
    await settle(graph);
    if (lost) {
      engine.callbacks().restored?.();
      engine.callbacks().camera({ ...camera(), yaw: 2 });
      await settle(graph);
      expect(value.loads()).to.equal(2);
      expect(graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!.hidden).to.equal(false);
      expect(value.created[1]!.cameras.at(-1)?.yaw).to.be.closeTo(0.6, 0.001);
    }
    const seen: string[] = [];
    graph.addEventListener('lr-node-activate', event => seen.push(event.detail.nodeId));
    value.created[1]!.callbacks().pick(0, { ctrl: false, shift: false, double: false });
    expect(seen).to.deep.equal(['b']);
  };

  it('gives a replacement engine that mounted in a background tab the camera with its first data', async () => {
    const remount = deferred();
    const value = setup({ remountGate: remount.promise }), graph = value.graph;
    graph.engine = 'webgl'; graph.view = '3d'; graph.edges = [];
    graph.nodes = [{ id: 'a' }];
    graph.camera = { ...camera(), yaw: 0.6 };
    await fixture(graph);
    await mounted(value);
    const doc = graph.ownerDocument;
    const saved = (['visibilityState', 'hidden'] as const).map((name) => [name, Object.getOwnPropertyDescriptor(doc, name)] as const);
    const show = (visible: boolean) => {
      Object.defineProperty(doc, 'visibilityState', { configurable: true, value: visible ? 'visible' : 'hidden' });
      Object.defineProperty(doc, 'hidden', { configurable: true, value: !visible });
      doc.dispatchEvent(new Event('visibilitychange'));
    };
    try {
      show(false);
      graph.nodes = [{ id: 'b' }];
      await graph.updateComplete;
      show(true);
      await waitUntil(() => value.created[1]?.callbacks(), 'the replacement engine starts to mount', { timeout: 3000 });
      show(false);
      remount.resolve();
      await settle(graph);
      expect(value.created[1]!.data.length, 'no data while hidden').to.equal(0);
      show(true);
      await waitUntil(() => value.created[1]!.data.length, 'the first data on reveal', { timeout: 3000 });
      await settle(graph);
      expect(value.created[1]!.cameras.map(({ yaw }) => yaw)).to.deep.equal([0.6]);
      expect(value.loads()).to.equal(2);
    } finally {
      for (const [name, descriptor] of saved) {
        if (descriptor) Object.defineProperty(doc, name, descriptor); else Reflect.deleteProperty(doc, name);
      }
      doc.dispatchEvent(new Event('visibilitychange'));
    }
  });

  it('retires old WebGL data in a background tab while the graph still intersects', () => replaceInBackground(false));
  it('reopens WebGL with the current camera after a background replacement retires a lost context',
    () => replaceInBackground(true));

  it('keeps filtered curvature through typed appearance refresh and list fallback', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    const edgeCurvature = new Float32Array([0.25, -2]);
    value.graph.graphColumns = { ids: ['hidden', 'a', 'b'], category: new Uint16Array([0, 1, 1]), categories: ['hide', 'keep'],
      source: new Uint32Array([0, 1]), target: new Uint32Array([1, 2]), edgeCurvature };
    value.graph.hiddenTypes = ['hide'];
    await fixture(value.graph); const engine = await mounted(value);
    expect(Array.from(engine.data.at(-1)!.spatialAppearance?.edgeCurvatures ?? [])).to.deep.equal([-1]);
    const dataCount = engine.data.length;
    value.graph.nodeLabels = 'always'; await settle(value.graph);
    const appearance = engine.appearances.at(-1) as Pick<Data, 'spatialAppearance'> | undefined;
    expect(Array.from(appearance?.spatialAppearance?.edgeCurvatures ?? [])).to.deep.equal([-1]);
    expect(engine.data.length).to.equal(dataCount);
    expect(Array.from(edgeCurvature)).to.deep.equal([0.25, -2]);
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    expect(listRows(value.graph).length).to.equal(3);
    const activated: (string | undefined)[] = [];
    value.graph.addEventListener('lr-edge-activate', event => activated.push(event.detail.edgeId));
    listRows(value.graph)[2]!.click();
    expect(activated).to.deep.equal(['column-edge-1']);
  });

  it('resolves the shared dimmed opacity token for typed column rendering', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    value.graph.style.setProperty('--lr-graph-dimmed-opacity', '0.17');
    value.graph.graphColumns = { ids: ['column-a'], x: new Float32Array([0]), source: new Uint32Array(), target: new Uint32Array() };
    value.graph.dimmedNodeIds = ['column-a'];
    await fixture(value.graph); const engine = await mounted(value);
    expect(engine.data.at(-1)!.spatialAppearance!.dimmedOpacity).to.equal(0.17);
  });

  it('keeps unset and invalid engine preferences on builtin without probing or creating a companion', async () => {
    const value = setup(); value.graph.view = '3d'; await fixture(value.graph); await settle(value.graph);
    expect(value.graph.engine).to.equal('builtin'); expect(value.probes()).to.equal(0); expect(value.loads()).to.equal(0);
    value.graph.setAttribute('engine', 'invalid'); await settle(value.graph);
    expect(value.graph.engine).to.equal('builtin'); expect(value.loads()).to.equal(0);
    (value.graph as unknown as { engine: unknown }).engine = null; await settle(value.graph);
    expect(value.graph.engine).to.equal('builtin'); expect(value.loads()).to.equal(0);
  });

  it('does not create a companion for list, 2D or authoritative source views', async () => {
    const list = setup(); list.graph.engine = 'webgl'; list.graph.view = 'list'; await fixture(list.graph); await settle(list.graph); expect(list.loads()).to.equal(0);
    const flat = setup(); flat.graph.engine = 'webgl'; flat.graph.view = '2d';
    (flat.graph as unknown as { connect2d(): void }).connect2d = () => undefined;
    await fixture(flat.graph); await settle(flat.graph); expect(flat.loads()).to.equal(0);
    const remote = setup(); remote.graph.engine = 'webgl'; remote.graph.view = '3d'; remote.graph.graphSource = source();
    remote.graph.graphColumns = { ids: ['column-only'], source: new Uint32Array(), target: new Uint32Array() };
    await fixture(remote.graph); await waitUntil(() => !!remote.graph.shadowRoot!.querySelector('[data-source-key]'));
    await settle(remote.graph); expect(remote.loads()).to.equal(0);
    expect(await remote.graph.focusNode('column-only')).to.equal(false);
    expect(await remote.graph.focusNode('remote')).to.equal(true);
  });

  it('delays explicit WebGL creation until the actual surface becomes visible', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.style.display = 'none';
    await fixture(value.graph); await settle(value.graph); expect(value.loads()).to.equal(0);
    value.graph.style.display = 'block'; await mounted(value); expect(value.loads()).to.equal(1);
  });

  it('uses the latest surface visibility when hidden and visible intersections arrive together', async () => {
    const Original = window.IntersectionObserver;
    const value = setup();
    value.graph.engine = 'webgl';
    value.graph.view = '3d';
    value.graph.style.display = 'none';
    let sawHidden = false;
    window.IntersectionObserver = class extends Original {
      constructor(callback: IntersectionObserverCallback, options?: IntersectionObserverInit) {
        const pending: IntersectionObserverEntry[] = [];
        super((entries, observer) => {
          if (!entries[0]?.target.hasAttribute('data-webgl-host')) {
            callback(entries, observer);
            return;
          }
          pending.push(...entries);
          if (pending.at(-1)?.isIntersecting) callback(pending.splice(0), observer);
          else sawHidden = true;
        }, options);
      }
    };
    try {
      await fixture(value.graph);
      await waitUntil(() => sawHidden, 'native observer reported the hidden surface');
      expect(value.probes()).to.equal(0);
      expect(value.loads()).to.equal(0);
      value.graph.style.display = 'block';
      const engine = await mounted(value);
      expect(value.loads()).to.equal(1);
      expect(engine.data.at(-1)!.nodeCount).to.equal(2);
    } finally {
      value.graph.remove();
      window.IntersectionObserver = Original;
    }
  });

  for (const scope of ['host', 'ancestor'] as const) {
    for (const fence of ['aria-hidden', 'inert', 'hidden', 'visibility'] as const) {
      it(`keeps ${scope} ${fence} graphs cold and admits them after the author fence clears`, async () => {
        const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
        const wrapper = document.createElement('div'); wrapper.append(value.graph);
        const target = scope === 'host' ? value.graph : wrapper;
        if (fence === 'visibility') target.style.visibility = 'hidden';
        else target.setAttribute(fence, fence === 'aria-hidden' ? 'true' : '');
        await fixture(wrapper); await settle(value.graph);
        expect(value.probes(), 'hidden graph must not probe WebGL').to.equal(0);
        expect(value.loads(), 'hidden graph must not import the companion').to.equal(0);
        if (fence === 'visibility') target.style.removeProperty('visibility');
        else target.removeAttribute(fence);
        await mounted(value);
        expect(value.probes()).to.equal(1); expect(value.loads()).to.equal(1);
      });
    }
  }

  it('gives columns precedence and reaches the final row through bounded list pages', async () => {
    const value = setup(); value.graph.view = 'list';
    value.graph.graphColumns = { ids: Array.from({ length: 10001 }, (_, row) => `column-${row}`), source: new Uint32Array([0]), target: new Uint32Array([10000]) };
    await fixture(value.graph); await settle(value.graph);
    expect(listRows(value.graph).length).to.equal(200); expect(listRows(value.graph)[0]!.textContent).to.include('column-0');
    expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined);
    expect(await value.graph.focusNode('column-10000')).to.equal(true); await settle(value.graph);
    expect(listRows(value.graph).length).to.equal(2); expect(listRows(value.graph)[0]!.textContent).to.include('column-10000'); expect(value.loads()).to.equal(0);
    control(value.graph, 'previous').click(); await settle(value.graph); expect(listRows(value.graph).length).to.equal(200);
  });

  it('clears the active topology for invalid columns and retires the existing engine', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    value.graph.graphColumns = { ids: ['column-a'], x: new Float32Array([5]), source: new Uint32Array(), target: new Uint32Array() };
    await fixture(value.graph); const engine = await mounted(value);
    value.graph.graphColumns = { ids: ['duplicate', 'duplicate'], source: new Uint32Array(), target: new Uint32Array() };
    await settle(value.graph);
    expect(value.graph.shadowRoot!.querySelectorAll('[part="error"]').length).to.equal(1);
    expect(value.graph.shadowRoot!.querySelectorAll('[data-webgl-host]').length).to.equal(0);
    expect(value.graph.getNodePosition3d('column-a')).to.equal(undefined); expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined);
    expect(engine.disposals()).to.equal(1);
  });

  it('preserves builtin camera bounds while admitting wider explicit WebGL cameras', async () => {
    const value = setup(); value.graph.view = '3d'; value.graph.camera = { ...camera(), distance: 1e12, target: { x: 5e6, y: 0, z: 0 } };
    expect(value.graph.camera!.distance).to.equal(1e7); expect(value.graph.camera!.target.x).to.equal(1e6);
    value.graph.engine = 'webgl'; value.graph.camera = { ...camera(), distance: 1e12, target: { x: 5e6, y: 0, z: 0 } };
    await fixture(value.graph); const engine = await mounted(value);
    expect(engine.cameras.at(-1)!.distance).to.equal(1e12); expect(engine.cameras.at(-1)!.target.x).to.equal(5e6);
  });

  it('projects fake engine identity through public getters and preserves silent authored camera writes', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; const activated: unknown[] = [], cameras: unknown[] = [], expanded: unknown[] = [];
    value.graph.addEventListener('lr-node-activate', (event) => activated.push(event.detail)); value.graph.addEventListener('lr-camera-change', (event) => cameras.push(event.detail));
    value.graph.addEventListener('lr-node-expand', (event) => expanded.push(event.detail));
    await fixture(value.graph); const engine = await mounted(value);
    value.graph.camera = { ...camera(), yaw: 0.4 }; await settle(value.graph); expect(cameras.length).to.equal(0);
    engine.callbacks().pick(0, { ctrl: true, shift: false, double: false });
    expect(activated[0]).to.deep.equal({ nodeId: 'local-a', x: 10, y: 20, z: 30 });
    engine.callbacks().pick(1, { ctrl: false, shift: false, double: true }); expect(expanded[0]).to.deep.equal({ nodeId: 'local-b' });
    engine.callbacks().camera({ ...camera(), yaw: 0.8 }); await settle(value.graph); expect(cameras.length).to.equal(1);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    const bounds = surface.getBoundingClientRect(), host = value.graph.getBoundingClientRect();
    expect(value.graph.getNodeScreenPosition('local-a')).to.deep.equal({ x: bounds.left - host.left + 40, y: bounds.top - host.top + 60 });
  });

  for (const failure of ['throw', 'nonfinite x', 'nonfinite y', 'accessor', 'missing x', 'missing y', 'string x', 'string y', 'null', 'missing method'] as const) {
    it(`omits a ${failure} peer projection without exposing an invalid screen anchor and recovers on the next read`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      await fixture(value.graph); const engine = await mounted(value), original = engine.engine.project!;
      let reads = 0;
      const unavailable = Object.defineProperty({ y: 60 }, 'x', { get() { reads++; return 40; } });
      engine.engine.project = () => {
        if (failure === 'throw') throw new Error('Peer projection unavailable');
        if (failure === 'null') return null;
        if (failure === 'missing x') return { y: 60 } as { x: number; y: number };
        if (failure === 'missing y') return { x: 40 } as { x: number; y: number };
        if (failure === 'string x') return { x: '40', y: 60 } as unknown as { x: number; y: number };
        if (failure === 'string y') return { x: 40, y: '60' } as unknown as { x: number; y: number };
        if (failure === 'nonfinite x') return { x: Number.NaN, y: 60 };
        if (failure === 'nonfinite y') return { x: 40, y: Number.POSITIVE_INFINITY };
        return unavailable as { x: number; y: number };
      };
      if (failure === 'missing method') engine.engine.project = undefined;
      try {
        expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined);
        expect(reads).to.equal(0);
      } finally { engine.engine.project = original; }
      const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
      const bounds = surface.getBoundingClientRect(), host = value.graph.getBoundingClientRect();
      expect(value.graph.getNodeScreenPosition('local-a')).to.deep.equal({ x: bounds.left - host.left + 40, y: bounds.top - host.top + 60 });
      expect(engine.disposals()).to.equal(0);
    });
  }

  for (const stage of ['projection', 'x descriptor', 'y descriptor', 'surface bounds', 'host bounds'] as const) {
    for (const replacement of ['list view', 'local data', 'disconnect'] as const) {
      it(`drops a screen anchor when ${stage} replaces its ${replacement}`, async () => {
        const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
        await fixture(value.graph); const engine = await mounted(value);
        const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
        const project = engine.engine.project!, surfaceRect = surface.getBoundingClientRect, hostRect = value.graph.getBoundingClientRect;
        let retired = false;
        const retire = () => {
          if (retired) return;
          retired = true;
          if (replacement === 'list view') value.graph.view = 'list';
          else if (replacement === 'local data') value.graph.nodes = [{ id: 'replacement', position: { x: 0, y: 0, z: 0 } }];
          else value.graph.remove();
        };
        try {
          if (stage === 'projection') engine.engine.project = row => { retire(); return project.call(engine.engine, row); };
          else if (stage === 'x descriptor' || stage === 'y descriptor') engine.engine.project = row => new Proxy(project.call(engine.engine, row)!, {
            getOwnPropertyDescriptor(target, key) {
              if (key === (stage === 'x descriptor' ? 'x' : 'y')) retire();
              return Reflect.getOwnPropertyDescriptor(target, key);
            },
          });
          else if (stage === 'surface bounds') surface.getBoundingClientRect = () => { retire(); return surfaceRect.call(surface); };
          else value.graph.getBoundingClientRect = () => { retire(); return hostRect.call(value.graph); };
          expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined);
          expect(retired).to.equal(true);
        } finally {
          engine.engine.project = project; surface.getBoundingClientRect = surfaceRect; value.graph.getBoundingClientRect = hostRect;
        }
        await settle(value.graph);
        expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined);
      });
    }
  }

  it('projects filtered column rows by their current identity and rejects a column replacement during the query', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    value.graph.graphColumns = { ids: ['hidden', 'visible'], category: new Uint16Array([0, 1]), categories: ['hide', 'keep'],
      source: new Uint32Array(), target: new Uint32Array() };
    value.graph.hiddenTypes = ['hide'];
    await fixture(value.graph); const engine = await mounted(value), project = engine.engine.project!;
    const rows: number[] = [];
    engine.engine.project = row => { rows.push(row); return project.call(engine.engine, row); };
    expect(value.graph.getNodeScreenPosition('hidden')).to.equal(undefined);
    expect(value.graph.getNodeScreenPosition('missing')).to.equal(undefined);
    const screen = value.graph.getNodeScreenPosition('visible');
    expect(Number.isFinite(screen?.x) && Number.isFinite(screen?.y)).to.equal(true);
    expect(rows).to.deep.equal([0]);
    engine.engine.project = row => {
      value.graph.graphColumns = { ids: ['replacement'], source: new Uint32Array(), target: new Uint32Array() };
      return project.call(engine.engine, row);
    };
    try { expect(value.graph.getNodeScreenPosition('visible')).to.equal(undefined); }
    finally { engine.engine.project = project; }
    await settle(value.graph);
    expect(value.graph.getNodeScreenPosition('visible')).to.equal(undefined);
    expect(value.graph.getNodeScreenPosition('replacement') !== undefined).to.equal(true);
  });

  for (const [invalidBounds, axis] of [['surface', 'x'], ['surface', 'y'], ['host', 'x'], ['host', 'y']] as const) {
    it(`omits an anchor with nonfinite ${invalidBounds} ${axis} layout coordinates and recovers after layout`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      await fixture(value.graph); await mounted(value);
      const target = invalidBounds === 'surface' ? value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')! : value.graph;
      const bounds = target.getBoundingClientRect;
      target.getBoundingClientRect = () => new DOMRect(axis === 'x' ? Infinity : 0, axis === 'y' ? Infinity : 0, 360, 280);
      try { expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined); }
      finally { target.getBoundingClientRect = bounds; }
      const point = value.graph.getNodeScreenPosition('local-a');
      expect(Number.isFinite(point?.x) && Number.isFinite(point?.y)).to.equal(true);
    });
  }

  it('rechecks projection ownership after reading native rectangle coordinates', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    await fixture(value.graph); await mounted(value);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    const bounds = surface.getBoundingClientRect, rectangle = bounds.call(surface);
    let reads = 0;
    Object.defineProperty(rectangle, 'left', { get() { reads++; value.graph.view = 'list'; return 0; } });
    surface.getBoundingClientRect = () => rectangle;
    try { expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined); expect(reads).to.equal(1); }
    finally { surface.getBoundingClientRect = bounds; }
    await settle(value.graph);
    expect(listRows(value.graph).length).to.equal(3);
  });

  for (const change of ['filter', 'engine', 'source'] as const) {
    it(`rejects a peer screen anchor when projection changes the ${change} authority`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      value.graph.nodes = value.graph.nodes.map(node => ({ ...node, type: 'hide' }));
      await fixture(value.graph); const engine = await mounted(value), project = engine.engine.project!;
      engine.engine.project = row => {
        if (change === 'filter') value.graph.hiddenTypes = ['hide'];
        else if (change === 'engine') value.graph.engine = 'builtin';
        else value.graph.graphSource = source();
        return project.call(engine.engine, row);
      };
      try { expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined); }
      finally { engine.engine.project = project; }
      await settle(value.graph);
      if (change === 'engine') expect(value.graph.getNodeScreenPosition('local-a') !== undefined).to.equal(true);
      else expect(value.graph.getNodeScreenPosition('local-a')).to.equal(undefined);
    });
  }

  for (const failure of ['throw', 'missing x', 'missing y', 'missing z', 'string y', 'nonfinite x', 'nonfinite y', 'nonfinite z', 'accessor'] as const) {
    it(`omits a ${failure} peer world position and recovers without retiring the engine`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
      let reads = 0;
      engine.engine.positionOf = () => {
        if (failure === 'throw') throw new Error('World position unavailable');
        const point: Record<string, unknown> = { x: 10, y: 20, z: 30 };
        if (failure.startsWith('missing ')) delete point[failure.slice(8)];
        else if (failure === 'string y') point['y'] = '20';
        else if (failure.startsWith('nonfinite ')) point[failure.slice(10)] = Infinity;
        else Object.defineProperty(point, 'x', { get() { reads++; return 10; } });
        return point as unknown as { x: number; y: number; z: number };
      };
      try {
        expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined);
        expect(value.graph.getNodePosition('local-a')).to.equal(undefined);
        expect(reads).to.equal(0);
      } finally { engine.engine.positionOf = original; }
      const point = value.graph.getNodePosition3d('local-a');
      expect(point).to.deep.equal({ x: 10, y: 20, z: 30 }); expect(Object.isFrozen(point)).to.equal(true);
      expect(engine.disposals()).to.equal(0);
    });
  }

  it('copies only world coordinates without evaluating unrelated renderer metadata', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
    let reads = 0;
    const point = Object.defineProperty({ x: 41, y: 42, z: 43 }, 'metadata', {
      enumerable: true, get() { reads++; throw new Error('Private renderer metadata'); },
    });
    engine.engine.positionOf = () => point;
    try {
      const returned = value.graph.getNodePosition3d('local-a');
      expect(returned).to.deep.equal({ x: 41, y: 42, z: 43 }); expect(reads).to.equal(0);
      expect(returned === point).to.equal(false); expect(Object.isFrozen(returned)).to.equal(true);
      point.x = 99; expect(returned?.x).to.equal(41);
    } finally { engine.engine.positionOf = original; }
  });

  for (const replacement of ['2d view', 'local data', 'disconnect'] as const) {
    it(`rejects a world position when its peer query replaces ${replacement}`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
      engine.engine.positionOf = row => {
        if (replacement === '2d view') value.graph.view = '2d';
        else if (replacement === 'local data') value.graph.nodes = [{ id: 'replacement', position: { x: 3, y: 4, z: 5 } }];
        else value.graph.remove();
        return original.call(engine.engine, row);
      };
      try { expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined); }
      finally { engine.engine.positionOf = original; }
      await settle(value.graph);
      if (replacement !== 'disconnect') expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined);
    });
  }

  for (const data of ['local', 'columns'] as const) {
    for (const response of ['null', 'missing method'] as const) {
      it(`keeps the authored ${data} world position when the optional query has a ${response} response`, async () => {
        const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
        if (data === 'columns') value.graph.graphColumns = { ids: ['local-a'], x: new Float32Array([10]),
          y: new Float32Array([20]), z: new Float32Array([30]), source: new Uint32Array(), target: new Uint32Array() };
        await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
        engine.engine.positionOf = response === 'null' ? () => null : undefined;
        try {
          const point = value.graph.getNodePosition3d('local-a');
          expect(point).to.deep.equal({ x: 10, y: 20, z: 30 }); expect(Object.isFrozen(point)).to.equal(true);
          expect(value.graph.getNodePosition3d('unknown')).to.equal(undefined);
        } finally { engine.engine.positionOf = original; }
      });
    }
  }

  for (const axis of ['x', 'y', 'z'] as const) {
    it(`drops a world position when its ${axis} descriptor changes the current node filter`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      value.graph.nodes = value.graph.nodes.map(node => ({ ...node, type: 'filtered' }));
      await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
      const reads: PropertyKey[] = [];
      engine.engine.positionOf = row => new Proxy(original.call(engine.engine, row)!, {
        getOwnPropertyDescriptor(target, key) {
          reads.push(key); if (key === axis) value.graph.hiddenTypes = ['filtered'];
          return Reflect.getOwnPropertyDescriptor(target, key);
        },
      });
      try {
        expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined);
        expect(reads).to.deep.equal(['x', 'y', 'z'].slice(0, ['x', 'y', 'z'].indexOf(axis) + 1));
      } finally { engine.engine.positionOf = original; }
      await settle(value.graph); expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined);
    });
  }

  for (const failure of ['throw', 'nonfinite', 'removed node'] as const) {
    it(`declines camera focus on a ${failure} world result without publishing a camera change`, async () => {
      const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
      await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
      const cameraCount = engine.cameras.length; let changes = 0;
      value.graph.addEventListener('lr-camera-change', () => changes++);
      engine.engine.positionOf = () => {
        if (failure === 'throw') throw new Error('Position unavailable during focus');
        if (failure === 'nonfinite') return { x: 10, y: 20, z: NaN };
        value.graph.nodes = []; return { x: 10, y: 20, z: 30 };
      };
      try {
        expect(await value.graph.focusNode('local-a')).to.equal(false);
        expect(changes).to.equal(0); expect(engine.cameras.length).to.equal(cameraCount);
      } finally { engine.engine.positionOf = original; }
    });
  }

  it('reads authored world positions immediately in list view without querying the retiring renderer', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    await fixture(value.graph); const engine = await mounted(value), original = engine.engine.positionOf!;
    let reads = 0; engine.engine.positionOf = () => { reads++; return { x: 90, y: 91, z: 92 }; };
    value.graph.view = 'list';
    try {
      expect(value.graph.getNodePosition3d('local-a')).to.deep.equal({ x: 10, y: 20, z: 30 });
      expect(reads).to.equal(0);
    } finally { engine.engine.positionOf = original; }
    await settle(value.graph); expect(listRows(value.graph).length).to.equal(3);
  });

  it('keeps relative toolbar zoom and focused wheel zoom in the component control plane', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; await fixture(value.graph); const engine = await mounted(value);
    const changes: LyraGraphCamera[] = []; value.graph.addEventListener('lr-camera-change', (event) => changes.push(event.detail.camera));
    const initial = engine.cameras.at(-1)!.distance; control(value.graph, 'zoom-in').click(); await settle(value.graph);
    expect(engine.cameras.at(-1)!.distance).to.be.lessThan(initial); expect(changes.length).to.equal(1);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    await focusByKeyboard(control(value.graph, 'zoom-in'));
    const unfocusedDistance = engine.cameras.at(-1)!.distance;
    const unfocusedWheel = new WheelEvent('wheel', { deltaY: -80, bubbles: true, cancelable: true });
    surface.dispatchEvent(unfocusedWheel);
    await settle(value.graph);
    expect(unfocusedWheel.defaultPrevented).to.equal(false);
    expect(engine.cameras.at(-1)!.distance).to.equal(unfocusedDistance);
    expect(changes.length).to.equal(1);
    await focusByKeyboard(surface);
    const before = engine.cameras.at(-1)!.distance;
    const wheel = new WheelEvent('wheel', { deltaY: -80, bubbles: true, cancelable: true }); surface.dispatchEvent(wheel); await settle(value.graph);
    expect(wheel.defaultPrevented).to.equal(true); expect(engine.cameras.at(-1)!.distance).to.be.lessThan(before); expect(changes.length).to.equal(2);
  });

  it('does not replace topology or discard live positions on label or selection updates', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; await fixture(value.graph); const engine = await mounted(value);
    const replacements = engine.data.length; engine.positions.set(0, { x: 123, y: 45, z: 67 });
    value.graph.nodeLabels = 'always'; value.graph.selectedNodeIds = ['local-a']; await settle(value.graph);
    expect(engine.data.length).to.equal(replacements); expect(value.graph.getNodePosition3d('local-a')).to.deep.equal({ x: 123, y: 45, z: 67 });
  });

  it('retires a disconnected pending mount once and rejects obsolete host callbacks', async () => {
    const gate = deferred(); const value = setup({ gate: gate.promise }); value.graph.engine = 'webgl'; value.graph.view = '3d';
    let activations = 0; value.graph.addEventListener('lr-node-activate', () => activations++);
    try {
      await fixture(value.graph); await waitUntil(() => value.created.length > 0 && !!value.created[0]!.callbacks());
      const engine = value.created[0]!; value.graph.remove(); gate.resolve(); await nextFrame();
      expect(engine.disposals()).to.equal(1); engine.callbacks().pick(0, { ctrl: false, shift: false, double: false }); expect(activations).to.equal(0);
    } finally { gate.resolve(); value.graph.remove(); }
  });

  it('keeps the replacement world and camera when a retired companion finishes mounting', async () => {
    const gate = deferred();
    const value = setup({ gate: gate.promise, firstMountOnly: true });
    const { graph } = value;
    graph.engine = 'webgl'; graph.view = '3d'; graph.selectionMode = 'multiple';
    const activations: string[] = [], selections: (readonly string[])[] = [], cameraChanges: LyraGraphCamera[] = [];
    graph.addEventListener('lr-node-activate', event => activations.push(event.detail.nodeId));
    graph.addEventListener('lr-selection-change', event => selections.push(event.detail.selectedNodeIds));
    graph.addEventListener('lr-camera-change', event => cameraChanges.push(event.detail.camera));
    const modifiers = { ctrl: false, shift: false, double: false };
    try {
      await fixture(graph);
      await waitUntil(() => value.created.length === 1 && !!value.created[0]!.callbacks(), 'the first mount is pending');
      const retired = value.created[0]!;
      graph.engine = 'builtin';
      graph.nodes = [{ id: 'replacement', position: { x: 7, y: 8, z: 9 } }];
      graph.edges = [];
      await settle(graph);
      graph.engine = 'webgl';
      await waitUntil(() => value.created.length === 2 && value.created[1]!.data.length > 0, 'replacement renderer receives the new scene');
      const current = value.created[1]!;
      expect(await graph.focusNode('replacement')).to.equal(true);
      await settle(graph);
      const cameraBefore = cameraChanges.length;
      gate.resolve();
      await settle(graph);
      retired.callbacks().pick(0, modifiers);
      retired.callbacks().camera({ ...camera(), yaw: 2 });
      await settle(graph);
      expect(retired.disposals()).to.equal(1);
      expect(retired.data.length).to.equal(0);
      expect(current.disposals()).to.equal(0);
      expect(cameraChanges).to.have.lengthOf(cameraBefore);
      expect(current.cameras.at(-1)?.target).to.deep.equal({ x: 7, y: 8, z: 9 });
      expect(activations).to.deep.equal([]);
      expect(selections).to.deep.equal([]);
      expect(graph.getNodePosition3d('local-a')).to.equal(undefined);
      current.callbacks().pick(0, modifiers);
      expect(activations).to.deep.equal(['replacement']);
      expect(selections).to.deep.equal([['replacement']]);
    } finally { gate.resolve(); graph.remove(); }
  });

  it('withholds an edge label while the companion has no live source position and restores it afterward', async () => {
    const value = setup(); const { graph } = value;
    graph.engine = 'webgl'; graph.view = '3d'; graph.camera = camera();
    graph.nodeLabels = 'none'; graph.withEdgeLabels = true; graph.edgeLabelMinZoom = 0.001;
    graph.edges = [{ id: 'local-edge', source: 'local-a', target: 'local-b', label: 'Relationship' }];
    await fixture(graph);
    const engine = await mounted(value);
    const canvas = graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!;
    const context = canvas.getContext('2d')!;
    const fillText = context.fillText;
    const position = engine.engine.positionOf!;
    const labels: string[] = [];
    context.fillText = (...args) => { labels.push(args[0]); fillText.apply(context, args); };
    try {
      graph.camera = { ...camera(), yaw: 0.1 };
      await waitUntil(() => labels.includes('Relationship'), 'the active edge has a visible label');
      labels.length = 0;
      engine.engine.positionOf = row => row === 0 ? null : position.call(engine.engine, row);
      graph.camera = { ...camera(), yaw: 0.2 };
      await settle(graph);
      expect(engine.cameras.at(-1)?.yaw).to.be.closeTo(0.2, 0.001);
      expect(labels).to.deep.equal([]);
      expect(graph.getNodePosition3d('local-a')).to.deep.equal({ x: 10, y: 20, z: 30 });
      engine.engine.positionOf = position;
      graph.camera = { ...camera(), yaw: 0.3 };
      await waitUntil(() => labels.includes('Relationship'), 'live source geometry returns');
      expect(engine.disposals()).to.equal(0);
    } finally { context.fillText = fillText; engine.engine.positionOf = position; }
  });

  it('leaves horizontal wheel scrolling to the page on the focused WebGL surface', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    await fixture(value.graph);
    const engine = await mounted(value);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    await focusByKeyboard(surface);
    const cameraCount = engine.cameras.length;
    const horizontal = new WheelEvent('wheel', { deltaX: 24, deltaMode: WheelEvent.DOM_DELTA_LINE, bubbles: true, cancelable: true });
    surface.dispatchEvent(horizontal);
    await settle(value.graph);
    expect(horizontal.defaultPrevented).to.equal(false);
    expect(engine.cameras).to.have.lengthOf(cameraCount);
    const vertical = new WheelEvent('wheel', { deltaY: -1, deltaMode: WheelEvent.DOM_DELTA_PAGE, bubbles: true, cancelable: true });
    surface.dispatchEvent(vertical);
    await settle(value.graph);
    expect(vertical.defaultPrevented).to.equal(true);
    expect(engine.cameras).to.have.lengthOf(cameraCount + 1);
    expect(engine.cameras.at(-1)!.distance).to.be.lessThan(engine.cameras[cameraCount - 1]!.distance);
  });

  it('moves focus from the list to the visible 3D canvas after WebGL fallback', async () => {
    const { graph } = setup({ available: false });
    graph.engine = 'webgl';
    graph.view = '3d';
    await fixture(graph);
    const root = graph.shadowRoot!;
    await waitUntil(() => root.querySelector('[data-webgl-host][hidden]') !== null, 'WebGL fell back');
    graph.view = 'list';
    await graph.updateComplete;
    await focusByKeyboard(listRows(graph)[0]!);
    graph.view = '3d';
    await graph.updateComplete;
    expect(root.activeElement?.matches('canvas[part="spatial-canvas"]')).to.equal(true);
  });

  it('reports unsupported fallback without loading and keeps context-loss callbacks inactive until restore', async () => {
    const unsupported = setup({ available: false }); unsupported.graph.engine = 'webgl'; unsupported.graph.view = '3d';
    const descents: unknown[] = []; unsupported.graph.addEventListener('lr-engine-fallback', (event) => descents.push(event.detail));
    await fixture(unsupported.graph); await waitUntil(() => descents.length > 0);
    expect(unsupported.loads()).to.equal(0); expect(descents[0]).to.deep.equal({ from: 'webgl', to: 'builtin', reason: 'unsupported' });
    expect(unsupported.graph.shadowRoot!.querySelectorAll('[part="engine-notice"]').length).to.equal(1);
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; await fixture(value.graph); const engine = await mounted(value);
    let cameraEvents = 0; value.graph.addEventListener('lr-camera-change', () => cameraEvents++);
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    engine.callbacks().camera({ ...camera(), yaw: 2 }); await settle(value.graph); expect(cameraEvents).to.equal(0);
    engine.callbacks().restored?.(); await settle(value.graph); expect(value.loads()).to.equal(1);
    expect(value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!.hidden).to.equal(false);
  });

  it('retries a fresh engine after disconnecting a graph that lost its context', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    await fixture(value.graph); const first = await mounted(value);
    first.callbacks().lost('context-lost'); await settle(value.graph);
    const parent = value.graph.parentElement!; value.graph.remove(); await nextFrame(); parent.append(value.graph);
    await waitUntil(() => value.created.length === 2 && value.created[1]!.data.length > 0, 'reconnected graph receives a fresh engine');
    await settle(value.graph); expect(first.disposals()).to.equal(1); expect(value.loads()).to.equal(2);
    let activations = 0; value.graph.addEventListener('lr-node-activate', () => activations++);
    first.callbacks().pick(0, { ctrl: false, shift: false, double: false }); expect(activations).to.equal(0);
    value.created[1]!.callbacks().pick(0, { ctrl: false, shift: false, double: false }); expect(activations).to.equal(1);
    expect(value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!.hidden).to.equal(false);
  });

  it('copies live local positions into the builtin fallback projection', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.camera = camera();
    await fixture(value.graph); const engine = await mounted(value);
    const moved = { x: 123, y: 45, z: 67 }; engine.positions.set(0, moved);
    engine.callbacks().lost('context-lost'); await settle(value.graph);
    expect(value.graph.getNodePosition3d('local-a')).to.deep.equal(moved);
    const canvas = value.graph.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]')!;
    const bounds = canvas.getBoundingClientRect(), host = value.graph.getBoundingClientRect();
    const expected = projectSpatialPoint(moved, camera(), { width: bounds.width, height: bounds.height })!;
    const actual = value.graph.getNodeScreenPosition('local-a')!;
    expect(actual.x).to.be.closeTo(bounds.left - host.left + expected.x, 0.01);
    expect(actual.y).to.be.closeTo(bounds.top - host.top + expected.y, 0.01);
  });

  it('clears the local label overlay when columns take renderer authority', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.nodeLabels = 'always';
    await fixture(value.graph); const engine = await mounted(value);
    const canvas = value.graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!;
    const ctx = canvas.getContext('2d')!; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#ff0000'; ctx.fillRect(0, 0, 4, 4);
    expect(ctx.getImageData(1, 1, 1, 1).data[3]).to.equal(255);
    value.graph.graphColumns = { ids: ['column-a', 'column-b'], source: new Uint32Array(), target: new Uint32Array() };
    await settle(value.graph);
    expect(engine.data.at(-1)!.labels).to.deep.equal(['column-a', 'column-b']);
    const active = value.graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!;
    expect(active.getContext('2d')!.getImageData(1, 1, 1, 1).data[3]).to.equal(0);
  });

  it('refreshes local labels even when the engine captures and stops a pointer move', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.nodeLabels = 'always';
    await fixture(value.graph); const engine = await mounted(value);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    const target = surface.querySelector<HTMLCanvasElement>('canvas:not([data-graph-labels])')!;
    const ctx = surface.querySelector<HTMLCanvasElement>('[data-graph-labels]')!.getContext('2d')!;
    const original = ctx.fillText, labels: { text: string; x: number; y: number }[] = [];
    ctx.fillText = function(text, x, y, maxWidth) { labels.push({ text, x, y }); if (maxWidth === undefined) original.call(this, text, x, y); else original.call(this, text, x, y, maxWidth); };
    try {
      expect(surface.clientWidth, 'label surface width').to.be.greaterThan(0);
      expect(surface.clientHeight, 'label surface height').to.be.greaterThan(0);
      const initial = { x: surface.clientWidth * 0.2, y: surface.clientHeight * 0.5 };
      const moved = { x: surface.clientWidth * 0.6, y: initial.y };
      engine.screens.set(0, initial);
      value.graph.camera = camera();
      await settle(value.graph);
      const baseline = labels.find((label) => label.text === 'local-a' && label.y === initial.y);
      expect(baseline !== undefined, 'initial in-bounds label painted').to.equal(true);
      labels.length = 0;
      let intercepted = false;
      target.addEventListener('pointermove', (event) => { intercepted = true; engine.screens.set(0, moved); event.stopImmediatePropagation(); }, { capture: true, once: true });
      const bounds = surface.getBoundingClientRect();
      target.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, pointerId: 1, clientX: bounds.left + moved.x, clientY: bounds.top + moved.y }));
      await settle(value.graph);
      expect(intercepted).to.equal(true);
      expect(labels.some((label) => label.text === 'local-a' && label.y === moved.y && label.x > moved.x && label.x > baseline!.x)).to.equal(true);
    } finally { ctx.fillText = original; }
  });

  it('maps filtered selection and picks by original identity and rejects picks before replacement applies', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    value.graph.graphColumns = { ids: ['a', 'b', 'c', 'd'], x: new Float32Array([1, 2, 3, 4]),
      categories: ['keep', 'hide'], category: new Uint16Array([0, 1, 0, 1]),
      source: new Uint32Array([0, 1, 1, 2]), target: new Uint32Array([2, 0, 3, 0]) };
    value.graph.hiddenTypes = ['hide']; value.graph.selectedNodeIds = ['c']; value.graph.selectedEdgeIds = ['column-edge-3'];
    const nodes: unknown[] = [], edges: unknown[] = [];
    value.graph.addEventListener('lr-node-activate', (event) => nodes.push(event.detail));
    value.graph.addEventListener('lr-edge-activate', (event) => edges.push(event.detail));
    await fixture(value.graph); const engine = await mounted(value);
    expect([...engine.data.at(-1)!.source]).to.deep.equal([0, 1]); expect([...engine.data.at(-1)!.target]).to.deep.equal([1, 0]);
    expect([...engine.states.at(-1)!.selected!]).to.deep.equal([1, 3]);
    engine.callbacks().pick(1, { ctrl: false, shift: false, double: false });
    engine.callbacks().pick(3, { ctrl: false, shift: false, double: false });
    expect(nodes[0]).to.deep.equal({ nodeId: 'c', x: 3, y: 0, z: 0 });
    expect(edges[0]).to.deep.equal({ sourceNodeId: 'c', targetNodeId: 'a', edgeId: 'column-edge-3' });
    value.graph.hiddenTypes = ['keep']; await value.graph.updateComplete;
    engine.callbacks().pick(0, { ctrl: false, shift: false, double: false }); expect(nodes.length).to.equal(1);
    await settle(value.graph); expect(engine.data.at(-1)!.nodeCount).to.equal(2);
    expect([...engine.data.at(-1)!.source]).to.deep.equal([0]); expect([...engine.states.at(-1)!.selected!]).to.deep.equal([]);
    engine.callbacks().pick(0, { ctrl: false, shift: false, double: false });
    expect((nodes.at(-1) as { nodeId: string }).nodeId).to.equal('b');
  });

  it('revokes engine activation when an authoritative source replaces local data', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; await fixture(value.graph); const engine = await mounted(value);
    let activated = 0; value.graph.addEventListener('lr-node-activate', () => activated++);
    value.graph.graphSource = source(); await settle(value.graph);
    expect(engine.disposals()).to.equal(1); engine.callbacks().pick(0, { ctrl: false, shift: false, double: false }); expect(activated).to.equal(0);
    expect(value.graph.getNodePosition3d('local-a')).to.equal(undefined); expect(await value.graph.focusNode('remote')).to.equal(true);
  });
});

it('pans the WebGL camera through keyboard input without orbiting and reverses horizontal pan in RTL', async () => {
  const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.camera = camera();
  await fixture(value.graph); const engine = await mounted(value);
  const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
  await focusByKeyboard(surface);
  const initial = engine.cameras.at(-1)!;
  surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
  await settle(value.graph);
  const right = engine.cameras.at(-1)!;
  expect(right.target.x).to.be.lessThan(initial.target.x);
  expect(right.target.y).to.equal(initial.target.y); expect(right.target.z).to.equal(initial.target.z);
  expect([right.yaw, right.pitch, right.distance]).to.deep.equal([initial.yaw, initial.pitch, initial.distance]);
  surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', shiftKey: true, bubbles: true, cancelable: true }));
  await settle(value.graph);
  expect(engine.cameras.at(-1)!.target.x).to.be.closeTo(initial.target.x, 1e-8);
  value.graph.setAttribute('dir', 'rtl'); await settle(value.graph);
  surface.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
  await settle(value.graph);
  expect(engine.cameras.at(-1)!.target.x).to.be.greaterThan(initial.target.x);
});

it('places WebGL edge labels from live endpoints and stops drawing labels when disabled', async () => {
  const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d'; value.graph.camera = camera();
  value.graph.nodeLabels = 'none'; value.graph.withEdgeLabels = true; value.graph.edgeLabelMinZoom = 0.001;
  value.graph.edges = [{ id: 'span', source: 'local-a', target: 'local-b', label: 'Span' }, { id: 'loop', source: 'local-a', target: 'local-a', label: 'Loop' }];
  await fixture(value.graph); const engine = await mounted(value);
  const ctx = value.graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!.getContext('2d')!;
  const original = ctx.fillText, labels: { text: string; x: number; y: number; alpha: number }[] = [];
  ctx.fillText = function(text, x, y, maxWidth) { labels.push({ text, x, y, alpha: this.globalAlpha }); if (maxWidth === undefined) original.call(this, text, x, y); else original.call(this, text, x, y, maxWidth); };
  try {
    engine.positions.set(0, { x: -20, y: 0, z: 0 }); engine.positions.set(1, { x: 20, y: 0, z: 0 });
    value.graph.camera = camera(); await settle(value.graph);
    const span = labels.find(label => label.text === 'Span'), loop = labels.find(label => label.text === 'Loop');
    expect(span !== undefined).to.equal(true); expect(loop !== undefined).to.equal(true);
    expect(loop!.y).to.be.lessThan(span!.y);
    labels.length = 0; engine.positions.set(1, { x: 120, y: 0, z: 0 });
    value.graph.dimmedEdgeIds = ['span']; await settle(value.graph);
    const moved = labels.find(label => label.text === 'Span');
    expect(moved !== undefined).to.equal(true); expect(moved!.x).to.be.greaterThan(span!.x);
    expect(moved!.alpha).to.be.lessThan(1); expect(ctx.globalAlpha).to.equal(1);
    labels.length = 0; value.graph.withEdgeLabels = false; await settle(value.graph);
    expect(labels.length).to.equal(0); expect(engine.disposals()).to.equal(0);
  } finally { ctx.fillText = original; }
});

it('places curved WebGL labels at the world curve midpoint after live endpoint movement', async () => {
  const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
  const view = { ...camera(), yaw: 0.6 }; value.graph.camera = view;
  value.graph.nodeLabels = 'none'; value.graph.withEdgeLabels = true; value.graph.edgeLabelMinZoom = 0.001;
  value.graph.edges = [{ id: 'curve', source: 'local-a', target: 'local-b', curvature: 0.5, label: 'Curve' }];
  await fixture(value.graph); const engine = await mounted(value);
  const canvas = value.graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!;
  const ctx = canvas.getContext('2d')!, original = ctx.fillText;
  const labels: { x: number; y: number }[] = [];
  ctx.fillText = function(text, x, y) { if (text === 'Curve') labels.push({ x, y }); original.call(this, text, x, y); };
  try {
    engine.positions.set(0, { x: 0, y: 0, z: 0 }); engine.positions.set(1, { x: 100, y: 0, z: 0 });
    value.graph.camera = { ...view }; await settle(value.graph);
    const surface = value.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    const expected = projectSpatialPoint({ x: 50, y: 0, z: 50 }, view, { width: surface.clientWidth, height: surface.clientHeight })!;
    expect(labels.length).to.be.greaterThan(0);
    expect(labels.at(-1)!.x).to.be.closeTo(expected.x, 1e-6);
    expect(engine.disposals()).to.equal(0);
  } finally { ctx.fillText = original; }
});

it('mounts and retires the visible WebGL surface when IntersectionObserver is unavailable', async () => {
  const descriptor = Object.getOwnPropertyDescriptor(window, 'IntersectionObserver');
  const value = setup();
  try {
    Object.defineProperty(window, 'IntersectionObserver', { configurable: true, writable: true, value: undefined });
    value.graph.engine = 'webgl'; value.graph.view = '3d';
    await fixture(value.graph); const engine = await mounted(value);
    expect(engine.data.at(-1)!.nodeCount).to.equal(2);
    value.graph.remove(); await nextFrame();
    expect(engine.disposals()).to.equal(1);
    const count = engine.cameras.length; value.graph.camera = { ...camera(), distance: 700 }; await settle(value.graph);
    expect(engine.cameras.length).to.equal(count);
  } finally {
    value.graph.remove();
    if (descriptor) Object.defineProperty(window, 'IntersectionObserver', descriptor);
    else Reflect.deleteProperty(window, 'IntersectionObserver');
  }
});

describe('graph optional engine lifecycle edges', () => {
  it('stops waiting for an unhidden surface once the view leaves 3d', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    const wrapper = document.createElement('div'); wrapper.hidden = true; wrapper.append(value.graph);
    await fixture(wrapper); await settle(value.graph);
    expect(value.loads(), 'the hidden graph stays cold').to.equal(0);

    value.graph.view = 'list'; await settle(value.graph);
    wrapper.hidden = false; await settle(value.graph);

    expect(value.loads(), 'a list view never creates a WebGL companion when the fence clears').to.equal(0);
    expect(value.graph.shadowRoot!.querySelector('[data-webgl-host]') === null).to.equal(true);
  });

  it('reports a lost context once and ignores a repeated loss while on the fallback', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    const descents: unknown[] = []; value.graph.addEventListener('lr-engine-fallback', (event) => descents.push(event.detail));
    await fixture(value.graph); const engine = await mounted(value);

    engine.callbacks().lost('context-lost'); await settle(value.graph);
    engine.callbacks().lost('context-lost'); await settle(value.graph);

    expect(descents).to.deep.equal([{ from: 'webgl', to: 'builtin', reason: 'context-lost' }]);
  });

  it('drops a pending fallback notice when the graph leaves the document before it is delivered', async () => {
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    const descents: unknown[] = []; value.graph.addEventListener('lr-engine-fallback', (event) => descents.push(event.detail));
    await fixture(value.graph); const engine = await mounted(value);

    engine.callbacks().lost('context-lost');
    value.graph.remove();
    await settle(value.graph); await nextFrame();

    expect(descents).to.deep.equal([]);
  });

  it('falls back with an error when a label color cannot be resolved through a canvas', async () => {
    const original = HTMLCanvasElement.prototype.getContext;
    const value = setup(); value.graph.engine = 'webgl'; value.graph.view = '3d';
    const descents: { reason: string }[] = []; value.graph.addEventListener('lr-engine-fallback', (event) => descents.push(event.detail));
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, ...args: unknown[]) {
      // The 1x1 scratch canvas resolves CSS colors for the engine; labels use a separate canvas.
      if (this.width === 1 && this.height === 1) return null;
      return (original as (...rest: unknown[]) => unknown).apply(this, args);
    } as typeof HTMLCanvasElement.prototype.getContext;
    try {
      await fixture(value.graph);
      await waitUntil(() => descents.length > 0, 'the unusable color canvas retires the engine', { timeout: 3000 });

      expect(descents[0]!.reason).to.equal('error');
      expect(value.graph.shadowRoot!.querySelectorAll('canvas[part="spatial-canvas"]').length).to.equal(1);
      expect(value.graph.shadowRoot!.textContent).not.to.include('Color canvas unavailable');
    } finally {
      HTMLCanvasElement.prototype.getContext = original;
    }
  });
});
