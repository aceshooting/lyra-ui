import { expect, fixture, html, waitUntil } from '@open-wc/testing';
import { nothing, type ReactiveController } from 'lit';
import type { LyraGraphSource } from '../../../data-sources.js';
import type { FlowEditingHost, FlowEditingOptions } from './flow-editing.js';
import {
  FlowEditingBridge,
  FlowListBridge,
  FlowSourceBridge,
  setFlowLazyBridgeLoadersForTest,
} from './flow-lazy-bridges.js';
import type { FlowModelIndex } from './flow-model-index.js';
import type { FlowSourceHost, FlowSourceOptions } from './flow-source-controller.js';
import type { FlowEdge, FlowNode } from './flow-types.js';
import type { FlowViewport } from './flow-viewport.js';

type FlowCanvasSource = LyraGraphSource<FlowNode, FlowEdge>;

function makeSource(revisionValue: () => number | string = () => 1): FlowCanvasSource {
  const row = {
    key: 'node:a',
    order: 0,
    value: { kind: 'node' as const, value: { id: 'a', accessibleLabel: 'Alpha' } },
  };
  return {
    get revision() {
      return revisionValue();
    },
    records: {
      get revision() {
        return revisionValue();
      },
      query: async () => ({ rows: [row], total: 1, summary: { nodes: 1, edges: 0 } }),
      lookup: async () => [row],
      locate: async () => 0,
    },
    scene: async () => ({
      nodes: [{ key: 'node:a', value: { id: 'a', data: { label: 'Alpha' } }, position: { x: 0, y: 0 } }],
      edges: [],
      coverage: 'complete',
      total: { nodes: 1, edges: 0 },
      worldBounds: { x: 0, y: 0, width: 120, height: 60 },
    }),
  };
}

async function createSourceHarness(options: { withRenderRoot?: boolean; source?: FlowCanvasSource } = {}) {
  const el = await fixture<HTMLElement>(html`<div></div>`);
  const controllers: ReactiveController[] = [];
  let invalidations = 0;
  let updates = 0;
  const host = Object.assign(el, {
    graphSource: options.source as FlowCanvasSource | undefined,
    renderRoot: options.withRenderRoot === false ? (undefined as unknown as ParentNode) : el,
    selectedNodeIds: [] as readonly string[],
    selectedEdgeIds: [] as readonly string[],
    sourcePageSize: 10,
    sourceTotal: null as number | null,
    sourcePageNumber: 1,
    updateComplete: Promise.resolve(true),
    requestUpdate(): void { updates += 1; },
    addController(controller: ReactiveController): void { controllers.push(controller); },
    removeController(): void {},
    revealSourceKey: async () => false,
  }) as unknown as FlowSourceHost & { graphSource?: FlowCanvasSource; renderRoot: ParentNode | undefined };
  const opts: FlowSourceOptions = {
    locale: () => 'en',
    localize: (key) => key,
    formatNumber: (value) => String(value),
    acceptPage: (page) => { host.sourcePageNumber = page; },
    bounds: () => ({ x: 0, y: 0, width: 400, height: 300 }),
    invalidate: () => { invalidations += 1; },
    sceneChanged: () => {},
    overviewChanged: () => {},
    activate: () => {},
    nodeText: (node) => node.id,
    edgeText: (edge) => edge.id,
  };
  const bridge = new FlowSourceBridge(host, opts);
  return { host, bridge, getInvalidations: () => invalidations, getUpdates: () => updates };
}

async function createEditingHarness() {
  const el = await fixture<HTMLElement>(html`<div></div>`);
  const host = Object.assign(el, {
    graphSource: undefined as unknown,
    renderRoot: el,
    orientation: 'horizontal' as const,
    connectable: false,
    droppable: false,
    readonly: false,
    nodesDraggable: false,
    updateComplete: Promise.resolve(true),
    requestUpdate(): void {},
    toContentPoint: (x: number, y: number) => ({ x, y }),
  }) as unknown as FlowEditingHost & {
    connectable: boolean;
    droppable: boolean;
    nodesDraggable: boolean;
  };
  const camera = {
    surface: el,
    dragScale: () => ({ scaleX: 1, scaleY: 1 }),
  } as unknown as FlowViewport;
  const model = {
    nodesById: new Map<string, FlowNode>(),
    edgesById: new Map<string, FlowEdge>(),
  } as unknown as FlowModelIndex;
  const opts: FlowEditingOptions = {
    grid: () => 8,
    dragEdges: () => [],
    resolve: (node) => ({
      node,
      x: node.position?.x ?? 0,
      y: node.position?.y ?? 0,
      width: 120,
      height: 60,
    }),
    nodeWrappers: new Map(),
    move: () => {},
    add: () => {},
    connecting: () => {},
    started: () => {},
    cancelled: () => {},
    connect: () => {},
  };
  const bridge = new FlowEditingBridge(host, camera, model, opts);
  return { host, bridge };
}

describe('Flow lazy bridges', () => {
  afterEach(() => {
    setFlowLazyBridgeLoadersForTest();
  });

  it('handles FlowSourceBridge pre-load authority checks, loader rejections, epoch resets, and reveal guards', async () => {
    // Authority checks before source module loads.
    let currentRev: number | 'throw' = 1;
    const revSource = makeSource(() => {
      if (currentRev === 'throw') throw new Error('revision unreadable');
      return currentRev;
    });
    const { host, bridge, getInvalidations } = await createSourceHarness({ source: undefined });

    // No graphSource -> authority reflects ownership only.
    const noSourceAuth = bridge.authority();
    expect(noSourceAuth()).to.equal(true);
    expect(await bridge.reveal('node:a')).to.equal(false);

    // Source whose revision throws immediately -> returns false authority closure.
    currentRev = 'throw';
    host.graphSource = revSource;
    expect(bridge.authority()()).to.equal(false);

    // Valid revision while connected -> tracks revision changes, revision throws, and ownership loss.
    currentRev = 1;
    const liveAuth = bridge.authority();
    expect(liveAuth()).to.equal(true);
    currentRev = 2;
    expect(liveAuth()).to.equal(false);
    currentRev = 'throw';
    expect(liveAuth()).to.equal(false);
    currentRev = 1;
    const ownedThenDetached = bridge.authority();
    expect(ownedThenDetached()).to.equal(true);
    host.remove();
    expect(ownedThenDetached()).to.equal(false);

    // Disconnected when authority() is constructed -> hits !owned() early return.
    expect(bridge.authority()()).to.equal(false);

    // Loader rejection clears pending promise and allows subsequent retry.
    const fresh = await createSourceHarness({ source: makeSource() });
    setFlowLazyBridgeLoadersForTest({
      source: () => Promise.reject(new Error('source chunk failed')),
    });
    fresh.bridge.preload();
    expect(await fresh.bridge.reveal('node:a')).to.equal(false);
    expect(fresh.bridge.controller).to.equal(undefined);

    // Rejection after reset() hits the non-matching pending branch cleanly.
    let rejectSource!: (reason: unknown) => void;
    setFlowLazyBridgeLoadersForTest({
      source: () => new Promise((_, reject) => { rejectSource = reject; }),
    });
    fresh.bridge.preload();
    fresh.bridge.reset();
    rejectSource(new Error('stale rejection'));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(fresh.bridge.controller).to.equal(undefined);

    // Deferred load aborted by epoch reset / disconnect / missing renderRoot.
    const realSourceMod = await import('./flow-source-controller.js');
    let resolveSource!: (mod: typeof realSourceMod) => void;
    setFlowLazyBridgeLoadersForTest({
      source: () => new Promise((resolve) => { resolveSource = resolve; }),
    });
    const staleReveal = fresh.bridge.reveal('node:a');
    fresh.bridge.reset();
    resolveSource(realSourceMod);
    expect(await staleReveal).to.equal(false);

    // Host connected with graphSource but undefined renderRoot -> #attachSync returns undefined after load.
    setFlowLazyBridgeLoadersForTest({
      source: () => Promise.resolve(realSourceMod),
    });
    const noRoot = await createSourceHarness({ withRenderRoot: false, source: makeSource() });
    expect(await noRoot.bridge.reveal('node:a')).to.equal(false);
    expect(noRoot.bridge.controller).to.equal(undefined);

    // Clean recovery loads the controller and invalidates the host.
    setFlowLazyBridgeLoadersForTest();
    const ok = await createSourceHarness({ source: makeSource() });
    ok.bridge.preload();
    await waitUntil(() => ok.bridge.controller !== undefined);
    expect(ok.getInvalidations()).to.be.greaterThan(0);
    expect(getInvalidations()).to.equal(0);
  });

  it('handles FlowEditingBridge loader rejection, pointer-down lazy opt-ins, and recovery', async () => {
    setFlowLazyBridgeLoadersForTest({
      editing: () => Promise.reject(new Error('editing chunk failed')),
    });
    const { host, bridge } = await createEditingHarness();
    const node: FlowNode = { id: 'n1', position: { x: 0, y: 0 } };
    const down = new PointerEvent('pointerdown', { bubbles: true, pointerId: 1 });

    // Pre-load pointer downs stay inert while editing flags are disabled.
    bridge.onNodePointerDown(down, node);
    bridge.onWorldPointerDown(down);
    expect(bridge.controller).to.equal(undefined);

    // Enabling nodesDraggable/connectable triggers lazy ensureReady and handles rejection cleanly.
    host.nodesDraggable = true;
    bridge.onNodePointerDown(down, node);
    expect(await bridge.ensureReady()).to.equal(undefined);
    expect(bridge.controller).to.equal(undefined);

    host.nodesDraggable = false;
    host.connectable = true;
    bridge.onWorldPointerDown(down);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(bridge.controller).to.equal(undefined);

    // Restoring the loader attaches the editing controller cleanly.
    setFlowLazyBridgeLoadersForTest();
    const controller = await bridge.ensureReady();
    expect(controller !== undefined).to.equal(true);
    expect(bridge.controller === controller).to.equal(true);
  });

  it('handles FlowListBridge pre-load defaults, loader failure, disconnect guard, and post-load rendering', async () => {
    const el = await fixture<HTMLElement>(html`<div style="width:240px"></div>`);
    let loadedCalls = 0;
    const bridge = new FlowListBridge(el, () => {}, () => { loadedCalls += 1; });
    const nodes: readonly FlowNode[] = [{ id: 'a', position: { x: 0, y: 0 } }];
    const edges: readonly FlowEdge[] = [];

    // Rejection path + pre-load defaults before listModule is loaded.
    setFlowLazyBridgeLoadersForTest({
      list: () => Promise.reject(new Error('list chunk failed')),
    });
    expect(bridge.isNarrow(true)).to.equal(true);
    expect(bridge.isNarrow(false)).to.equal(false);
    expect(bridge.entries(nodes, edges)).to.have.lengthOf(0);
    expect(bridge.render({
      entries: [],
      label: 'Graph',
      idPrefix: 'p',
      relationText: () => undefined,
      renderNode: () => nothing,
    })).to.equal(nothing);
    bridge.observeAllocation(true);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadedCalls).to.equal(0);

    // Deferred load resolving after disconnect skips onLoaded().
    const realListMod = await import('./flow-list.js');
    let resolveList!: (mod: typeof realListMod) => void;
    setFlowLazyBridgeLoadersForTest({
      list: () => new Promise((resolve) => { resolveList = resolve; }),
    });
    expect(bridge.ensureLoaded()).to.equal(false);
    // Calling ensureLoaded() again while the chunk promise is already in flight returns false without re-fetching.
    expect(bridge.ensureLoaded()).to.equal(false);
    el.remove();
    resolveList(realListMod);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(loadedCalls).to.equal(0);

    // Fresh connected element loads cleanly and delegates entries/isNarrow/render/observeAllocation.
    setFlowLazyBridgeLoadersForTest();
    const el2 = await fixture<HTMLElement>(html`<div style="width:240px"></div>`);
    let loaded2 = 0;
    const bridge2 = new FlowListBridge(el2, () => {}, () => { loaded2 += 1; });
    expect(bridge2.ensureLoaded()).to.equal(false);
    await waitUntil(() => loaded2 === 1);
    expect(bridge2.ensureLoaded()).to.equal(true);
    bridge2.observeAllocation(true);
    expect(bridge2.isNarrow(false)).to.equal(true);
    const listEntries = bridge2.entries(nodes, edges);
    expect(listEntries).to.have.lengthOf(1);
    expect(bridge2.entries(nodes, edges)).to.equal(listEntries);
    const tpl = bridge2.render({
      entries: listEntries,
      label: 'Graph',
      idPrefix: 'p',
      relationText: () => undefined,
      renderNode: (n) => html`<span>${n.id}</span>`,
    });
    expect(tpl !== nothing).to.equal(true);
    bridge2.observeAllocation(false);
  });
});
