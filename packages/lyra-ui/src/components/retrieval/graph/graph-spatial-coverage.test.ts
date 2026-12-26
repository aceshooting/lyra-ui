import { expect, fixture, html, nextFrame, oneEvent, waitUntil } from '@open-wc/testing';
import { focusByKeyboard } from '../../../../test/wtr-focus.js';
import { twoFrames } from '../../../../test/frames.js';
import { sinkTexts } from '../../../../test/announcements.js';
import type { Engine3dHost, Engine3dInstance } from '../../../internal/engine-3d-loader.js';
import type { LyraGraphCamera, LyraGraphNode, LyraGraphPosition } from './graph-model.js';
import type { LyraGraphNodeMesh } from './graph-node-renderer.js';
import { GraphSpatialController } from './graph-spatial-controller.js';
import type { GraphEngineAdapterServices } from './graph-engine-adapter.js';
import { LyraGraph } from '../../lr-graph.js';
void LyraGraph;

const baseCamera = (): LyraGraphCamera => ({
  yaw: 0,
  pitch: 0,
  distance: 320,
  target: { x: 0, y: 0, z: 0 },
});

const simpleMesh = (): LyraGraphNodeMesh => ({
  positions: new Float32Array([0, 0, 0, 0.5, 0, 0, 0, 0.5, 0]),
  normals: new Float32Array([0, 0, 1]),
});

interface MockEngineOptions {
  withFit?: boolean;
  withNodeMeshes?: boolean;
  onSetNodeMeshes?: (rows: readonly (LyraGraphNodeMesh | null)[] | undefined) => void;
  onPositionOf?: (row: number) => LyraGraphPosition | null;
  admitOverride?: () => Promise<never>;
}

function setupMockWebgl(options: MockEngineOptions = {}) {
  let host: Engine3dHost | undefined;
  let canvas: HTMLCanvasElement | undefined;
  let disposals = 0;
  let dataCount = 0;
  const dataLog: unknown[] = [];
  const cameras: LyraGraphCamera[] = [];
  const sizes: [number, number][] = [];
  const screens = new Map<number, { x: number; y: number }>();

  const engine: Engine3dInstance & {
    setAppearance(value: unknown): void;
    setNodeMeshes?: (rows: readonly (LyraGraphNodeMesh | null)[] | undefined) => void;
  } = {
    contract: 1,
    async mount(container, callbacks) {
      host = callbacks;
      canvas = container.ownerDocument.createElement('canvas');
      container.append(canvas);
    },
    setData(value) {
      dataCount++;
      dataLog.push(value);
    },
    setAppearance() {},
    setStyle() {},
    setState() {},
    resize(width, height) {
      sizes.push([width, height]);
    },
    setCamera(value) {
      cameras.push(value as LyraGraphCamera);
    },
    positionOf(row) {
      if (options.onPositionOf) return options.onPositionOf(row);
      return { x: row * 40, y: 0, z: 0 };
    },
    project(row) {
      return screens.get(row) ?? { x: 80 + row * 40, y: 80 };
    },
    pick() {
      return 0;
    },
    dispose() {
      disposals++;
      canvas?.remove();
    },
  };
  if (options.withFit !== false) {
    engine.fit = () => ({ ...baseCamera(), distance: 640 });
  }
  if (options.withNodeMeshes !== false) {
    engine.setNodeMeshes = (rows) => options.onSetNodeMeshes?.(rows);
  }

  const services: GraphEngineAdapterServices = {
    available: () => true,
    create: async () => engine,
  };
  class InjectedSpatial extends GraphSpatialController {
    constructor(...args: ConstructorParameters<typeof GraphSpatialController>) {
      super(args[0], { ...args[1], engineServices: services });
    }
    protected override admitNodeRenderer(
      ...args: Parameters<GraphSpatialController['admitNodeRenderer']>
    ): ReturnType<GraphSpatialController['admitNodeRenderer']> {
      if (options.admitOverride) return options.admitOverride();
      return super.admitNodeRenderer(...args);
    }
  }

  const graph = document.createElement('lr-graph') as LyraGraph;
  graph.style.cssText = 'display:block;inline-size:360px;block-size:260px';
  graph.width = 360;
  graph.height = 260;
  graph.view = '3d';
  graph.engine = 'webgl';
  graph.nodes = [
    { id: 'n1', label: 'Node 1', position: { x: -20, y: 0, z: 0 } },
    { id: 'n2', position: { x: 20, y: 0, z: 0 } },
  ];
  graph.edges = [{ id: 'e1', source: 'n1', target: 'n2' }];
  (
    graph as unknown as {
      loadSpatialController(): Promise<{ GraphSpatialController: typeof GraphSpatialController }>;
    }
  ).loadSpatialController = async () => ({ GraphSpatialController: InjectedSpatial });

  return {
    graph,
    engine,
    dataLog,
    cameras,
    sizes,
    screens,
    dataCount: () => dataCount,
    disposals: () => disposals,
    callbacks: () => host!,
  };
}

async function mountMockWebgl(subject: ReturnType<typeof setupMockWebgl>): Promise<void> {
  await fixture(subject.graph);
  await waitUntil(() => subject.dataCount() > 0 && subject.cameras.length > 0, 'mock webgl mounted', {
    timeout: 3000,
  });
  await subject.graph.updateComplete;
  await nextFrame();
  await nextFrame();
}

describe('graph-spatial-controller WebGL lifecycle and custom-node edge cases', () => {
  it('aborts position snapshotting if positionOf retires the engine during snapshotEnginePositions', async () => {
    let armed = false;
    let mutated = false;
    const subject = setupMockWebgl({
      onPositionOf(row) {
        if (armed && !mutated && row === 0) {
          mutated = true;
          // Removing the host synchronously disconnects and advances engineEpoch mid-snapshot.
          subject.graph.remove();
        }
        return { x: 1, y: 2, z: 3 };
      },
    });
    await mountMockWebgl(subject);
    armed = true;
    subject.callbacks().lost('error');
    expect(mutated).to.equal(true);
    // Because the snapshot aborted on epoch change, authored local position was not overwritten with {1,2,3}.
    expect(subject.graph.getNodePosition3d('n1')).to.deep.equal({ x: -20, y: 0, z: 0 });
  });

  it('drops a queued engine-fallback event if retryEngine advances engineEpoch before delivery', async () => {
    const subject = setupMockWebgl();
    const fallbacks: unknown[] = [];
    subject.graph.addEventListener('lr-engine-fallback', (event) => fallbacks.push(event.detail));
    await mountMockWebgl(subject);

    subject.callbacks().lost('context-lost');
    // Reassigning the same engine synchronously triggers retryEngine() -> closeEngine(), advancing engineEpoch.
    subject.graph.engine = 'webgl';
    await subject.graph.updateComplete;
    await nextFrame();
    expect(fallbacks).to.deep.equal([]);
  });

  it('handles post-mount ancestor hidden fence changes and mounts cleanly when MutationObserver is absent', async () => {
    const wrapper = document.createElement('div');
    const subject = setupMockWebgl();
    wrapper.append(subject.graph);
    await fixture(wrapper);
    await waitUntil(() => subject.dataCount() > 0, 'mounted inside ancestor wrapper', { timeout: 3000 });
    await nextFrame();

    // Hiding the ancestor after mount triggers observeMountedEligibility -> syncVisibility -> resize(0, 0).
    wrapper.hidden = true;
    await waitUntil(() => subject.sizes.at(-1)?.[0] === 0 && subject.sizes.at(-1)?.[1] === 0, 'hidden ancestor suspends surface');
    wrapper.hidden = false;
    await waitUntil(() => (subject.sizes.at(-1)?.[0] ?? 0) > 0, 'unhidden ancestor resumes surface');

    // Mounting when MutationObserver is absent skips ancestor-fence registration without failing.
    const savedMO = Object.getOwnPropertyDescriptor(window, 'MutationObserver');
    Object.defineProperty(window, 'MutationObserver', { configurable: true, value: undefined });
    const subjectNoMO = setupMockWebgl();
    try {
      await mountMockWebgl(subjectNoMO);
      expect(subjectNoMO.dataCount()).to.be.greaterThan(0);
    } finally {
      subjectNoMO.graph.remove();
      if (savedMO) Object.defineProperty(window, 'MutationObserver', savedMO);
      else Reflect.deleteProperty(window, 'MutationObserver');
    }
  });

  it('passes edgeCategories and nodeLabels modes through columnData and falls back to builtin list for columns without WebGL', async () => {
    const subject = setupMockWebgl();
    subject.graph.nodeLabels = 'none';
    subject.graph.graphColumns = {
      ids: ['c0', 'c1'],
      categories: ['alpha', 'beta'],
      category: new Uint16Array([0, 1]),
      edgeCategory: new Uint16Array([1]),
      source: new Uint32Array([0]),
      target: new Uint32Array([1]),
    };
    await mountMockWebgl(subject);
    const firstData = subject.dataLog.at(-1) as { nodeLabels?: string; spatialAppearance?: { edgeColors?: Float32Array } };
    expect(firstData.nodeLabels).to.equal('none');
    expect(firstData.spatialAppearance?.edgeColors?.length).to.equal(4);

    // Column scene with no explicit positions computes deterministic spatialNodePosition in list view.
    subject.graph.view = 'list';
    await subject.graph.updateComplete;
    const pos = subject.graph.getNodePosition3d('c0');
    expect(pos !== undefined && Number.isFinite(pos.x)).to.equal(true);

    // Builtin 3D view with graphColumns triggers unsupported fallback to paginated list.
    const builtinCols = await fixture<LyraGraph>(html`<lr-graph view="3d" engine="builtin"
      style="display:block;inline-size:320px;block-size:220px"
      .graphColumns=${{ ids: ['x0', 'x1'], source: new Uint32Array([0]), target: new Uint32Array([1]) }}
    ></lr-graph>`);
    await waitUntil(() => builtinCols.shadowRoot!.querySelector('[part="spatial-list"]') !== null, 'builtin columns fall back to list');
    expect(builtinCols.shadowRoot!.querySelectorAll('[part="spatial-list-item"]').length).to.equal(3);
  });

  it('falls back to builtin fittedGraphCamera when a WebGL companion omits fit(), and handles custom-node refusal edge cases', async () => {
    // 1. WebGL engine without fit() falls through to builtin fittedGraphCamera on graph.fit().
    const noFit = setupMockWebgl({ withFit: false });
    await mountMockWebgl(noFit);
    const beforeCam = noFit.cameras.length;
    noFit.graph.fit({ padding: 12 });
    await noFit.graph.updateComplete;
    await nextFrame();
    expect(noFit.cameras.length).to.be.greaterThan(beforeCam);
    noFit.graph.remove();

    // 2. Clearing nodeRenderer after an older companion reported meshUnavailable clears the notice.
    const older = setupMockWebgl({ withNodeMeshes: false });
    older.graph.nodeRenderer = () => simpleMesh();
    await mountMockWebgl(older);
    await waitUntil(() => older.graph.shadowRoot!.querySelector('[part="custom-node-notice"]') !== null);
    older.graph.nodeRenderer = undefined;
    await older.graph.updateComplete;
    expect(older.graph.shadowRoot!.querySelector('[part="custom-node-notice"]') === null).to.equal(true);
    older.graph.remove();

    // 3. Companion setNodeMeshes throwing a primitive string or non-budget reason reports { reason: 'invalid' }.
    for (const thrown of ['primitive-refusal', { reason: 'other' }] as const) {
      const refuser = setupMockWebgl({
        onSetNodeMeshes(rows) {
          if (rows) throw thrown;
        },
      });
      const details: unknown[] = [];
      refuser.graph.addEventListener('lr-node-render-error', (e) => details.push(e.detail));
      refuser.graph.nodeRenderer = () => simpleMesh();
      await mountMockWebgl(refuser);
      await waitUntil(() => details.length === 1, 'companion refusal emitted');
      expect(details[0]).to.deep.equal({ reason: 'invalid' });
      refuser.graph.remove();
    }

    // 4. Non-GraphNodeRendererError rejection from admitNodeRenderer reports { reason: 'invalid' }.
    const plainReject = setupMockWebgl({
      admitOverride: () => Promise.reject(new Error('unexpected internal error')),
    });
    const plainDetails: unknown[] = [];
    plainReject.graph.addEventListener('lr-node-render-error', (e) => plainDetails.push(e.detail));
    plainReject.graph.nodeRenderer = () => simpleMesh();
    await mountMockWebgl(plainReject);
    await waitUntil(() => plainDetails.length === 1, 'non-domain rejection emitted as invalid');
    expect(plainDetails[0]).to.deep.equal({ reason: 'invalid' });
    plainReject.graph.remove();

    // 5. Cross-realm GraphNodeRendererError preserves its domain reason and nodeId.
    const frame = document.createElement('iframe');
    document.body.append(frame);
    try {
      const ForeignError = (frame.contentWindow as unknown as { Error: ErrorConstructor }).Error;
      const crossRealmError = Object.assign(new ForeignError('budget exceeded'), {
        name: 'GraphNodeRendererError',
        reason: 'budget' as const,
        nodeId: 'n1',
      });
      expect(crossRealmError instanceof Error).to.equal(false);
      const foreignReject = setupMockWebgl({
        admitOverride: () => Promise.reject(crossRealmError),
      });
      const foreignDetails: unknown[] = [];
      foreignReject.graph.addEventListener('lr-node-render-error', (e) => foreignDetails.push(e.detail));
      foreignReject.graph.nodeRenderer = () => simpleMesh();
      await mountMockWebgl(foreignReject);
      await waitUntil(() => foreignDetails.length === 1, 'cross-realm renderer error preserved');
      expect(foreignDetails[0]).to.deep.equal({ reason: 'budget', nodeId: 'n1' });
      foreignReject.graph.remove();
    } finally {
      frame.remove();
    }
  });

  it('skips out-of-bounds projected labels and paints fallback ids for unlabeled nodes in WebGL', async () => {
    const subject = setupMockWebgl();
    subject.graph.nodeLabels = 'always';
    await mountMockWebgl(subject);
    const surface = subject.graph.shadowRoot!.querySelector<HTMLElement>('[data-webgl-host]')!;
    // Node 0 ('n1') is far outside the viewport; Node 1 ('n2', unlabeled) is centered inside.
    subject.screens.set(0, { x: -700, y: surface.clientHeight * 0.5 });
    subject.screens.set(1, { x: surface.clientWidth * 0.4, y: surface.clientHeight * 0.5 });

    const canvas = subject.graph.shadowRoot!.querySelector<HTMLCanvasElement>('[data-graph-labels]')!;
    const ctx = canvas.getContext('2d')!;
    const original = ctx.fillText;
    const painted: string[] = [];
    ctx.fillText = function (text, x, y, maxWidth) {
      painted.push(text);
      if (maxWidth === undefined) original.call(this, text, x, y);
      else original.call(this, text, x, y, maxWidth);
    };
    try {
      subject.graph.camera = { ...baseCamera(), distance: 325 };
      await waitUntil(() => painted.includes('n2'), 'unlabeled node paints its id');
      expect(painted).to.not.include('Node 1');
    } finally {
      ctx.fillText = original;
    }
  });
});

describe('graph-spatial-controller builtin 3D and list interactions', () => {
  it('falls back to the accessible list with an error notice when the 2D canvas context is unavailable in 3D view', async () => {
    const originalGetContext = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, contextId: string) {
      if (contextId === '2d' && this.getAttribute('part') === 'spatial-canvas') return null;
      return originalGetContext.apply(this, arguments as unknown as Parameters<typeof originalGetContext>);
    } as typeof HTMLCanvasElement.prototype.getContext;
    try {
      const el = await fixture<LyraGraph>(html`<lr-graph view="3d"
        .nodes=${[{ id: 'a', label: 'Alpha' }]}></lr-graph>`);
      await waitUntil(
        () => el.shadowRoot!.querySelector('[part="error"]') !== null &&
          el.shadowRoot!.querySelector('[part="spatial-list"]') !== null,
        'unavailable 2d context falls back to list with error notice'
      );
      expect(el.shadowRoot!.querySelectorAll('[part="spatial-list-item"]').length).to.equal(1);
    } finally {
      HTMLCanvasElement.prototype.getContext = originalGetContext;
    }
  });

  it('supports Shift+drag pan, click node activation, dblclick expansion, pointercancel, pointerleave, focusNode zoom, keyboard controls, and live effect notices', async () => {
    const nodes: LyraGraphNode[] = [
      { id: 'center', label: 'Center', expandable: true, position: { x: 0, y: 0, z: 0 } },
      { id: 'side', label: 'Side', position: { x: 120, y: 0, z: 0 } },
    ];
    const el = await fixture<LyraGraph>(html`<lr-graph view="3d"
      style="display:block;inline-size:360px;block-size:260px"
      width="360" height="260"
      .nodes=${nodes} .camera=${baseCamera()}></lr-graph>`);
    await twoFrames();
    const canvas = el.shadowRoot!.querySelector<HTMLCanvasElement>('canvas[part="spatial-canvas"]')!;
    const rect = canvas.getBoundingClientRect();

    // 1. Shift+drag pans the camera target without orbiting.
    const camBeforePan = baseCamera();
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 1, clientX: rect.left + 40, clientY: rect.top + 40, button: 0, shiftKey: true }));
    const panned = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 1, clientX: rect.left + 90, clientY: rect.top + 65, shiftKey: true }));
    const panCam = (await panned).detail.camera;
    expect(panCam.target.x).to.not.equal(camBeforePan.target.x);
    expect(panCam.yaw).to.equal(camBeforePan.yaw);
    // Interrupt the active drag via pointercancel.
    canvas.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 1 }));

    // 2. Reset camera and click directly on the center node to activate it, then dblclick to expand it.
    el.camera = baseCamera();
    await el.updateComplete;
    await twoFrames();
    const pos = el.getNodeScreenPosition('center')!;
    const hostRect = el.getBoundingClientRect();
    const cx = hostRect.left + pos.x;
    const cy = hostRect.top + pos.y;

    // Hover and pointerleave clear hover cleanly.
    canvas.dispatchEvent(new PointerEvent('pointermove', { pointerId: 2, clientX: cx, clientY: cy }));
    await twoFrames();
    canvas.dispatchEvent(new PointerEvent('pointerleave', { pointerId: 2 }));

    const activated = oneEvent(el, 'lr-node-activate');
    canvas.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 3, clientX: cx, clientY: cy, button: 0 }));
    canvas.dispatchEvent(new PointerEvent('pointerup', { pointerId: 3, clientX: cx, clientY: cy, button: 0 }));
    expect((await activated).detail.nodeId).to.equal('center');

    const expanded = oneEvent(el, 'lr-node-expand');
    canvas.dispatchEvent(new MouseEvent('dblclick', { clientX: cx, clientY: cy, bubbles: true }));
    expect((await expanded).detail.nodeId).to.equal('center');

    // 3. Keyboard Home (fit), '=' (zoom in), Shift+ArrowRight (pan), and RTL ArrowRight (orbit).
    await focusByKeyboard(canvas);
    const fitted = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true }));
    await fitted;

    const eqZoom = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: '=', bubbles: true, cancelable: true }));
    await eqZoom;

    const shiftPan = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, bubbles: true, cancelable: true }));
    await shiftPan;

    el.setAttribute('dir', 'rtl');
    await el.updateComplete;
    const rtlOrbit = oneEvent(el, 'lr-camera-change');
    canvas.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true }));
    await rtlOrbit;

    // 4. focusNode with explicit zoom updates distance cleanly.
    const focusedZoom = oneEvent(el, 'lr-camera-change');
    expect(await el.focusNode('side', { zoom: 2 })).to.equal(true);
    const zoomedCam = (await focusedZoom).detail.camera;
    expect(zoomedCam.target.x).to.equal(120);

    // 5. Toolbar orbit and fit controls work.
    for (const action of ['left', 'up', 'down', 'fit']) {
      const moved = oneEvent(el, 'lr-camera-change');
      el.shadowRoot!.querySelector<HTMLButtonElement>(`[data-spatial-action="${action}"]`)!.click();
      await moved;
    }

    // 6. Enabling glow live in builtin 3D emits the live effectNotice announcement.
    const beforeNotice = sinkTexts('assertive').length;
    el.glow = true;
    await el.updateComplete;
    await waitUntil(() => sinkTexts('assertive').length > beforeNotice, 'live builtin glow notice announced');
    expect(el.shadowRoot!.querySelector('[part="glow-notice"]') !== null).to.equal(true);
  });

  it('fits initial builtin 3D camera after a hidden zero-sized container becomes visible', async () => {
    const wrapper = await fixture<HTMLDivElement>(html`
      <div style="display:none;inline-size:320px;block-size:220px">
        <lr-graph view="3d" style="display:block;inline-size:100%;block-size:100%"
          .nodes=${[{ id: 'a', position: { x: -500, y: 0, z: 0 } }, { id: 'b', position: { x: 500, y: 0, z: 0 } }]}
        ></lr-graph>
      </div>
    `);
    const el = wrapper.querySelector<LyraGraph>('lr-graph')!;
    await el.updateComplete;
    await twoFrames();
    wrapper.style.display = 'block';
    await waitUntil(() => el.getNodeScreenPosition('a') !== undefined, 'visible resize fits initial canvas');
    expect(el.getNodeScreenPosition('b') !== undefined).to.equal(true);
  });

  it('handles list view double-Enter expansion, modifier guards, dblclick expansion, aria-current when selectionMode="none", and next-page pagination', async () => {
    const manyNodes: LyraGraphNode[] = Array.from({ length: 205 }, (_, i) => ({
      id: `item-${i}`,
      label: `Item ${i}`,
    }));
    const el = await fixture<LyraGraph>(html`<lr-graph view="list" selection-mode="none"
      .selectedNodeIds=${['item-0']}
      .nodes=${manyNodes}
      .edges=${[{ id: 'e0', source: 'item-0', target: 'item-1' }]}></lr-graph>`);
    await waitUntil(() => el.shadowRoot!.querySelectorAll('[part="spatial-list-item"]').length === 200);

    const rows = () => [...el.shadowRoot!.querySelectorAll<HTMLButtonElement>('[part="spatial-list-item"]')];
    expect(rows()[0]!.getAttribute('aria-current')).to.equal('true');
    expect(rows()[0]!.hasAttribute('aria-pressed')).to.equal(false);

    // Modifier-guarded and repeated keys do not trigger expansion.
    const expandedIds: string[] = [];
    el.addEventListener('lr-node-expand', (e) => expandedIds.push(e.detail.nodeId));
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', altKey: true, bubbles: true }));
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true }));
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true }));
    expect(expandedIds).to.deep.equal([]);

    // Rapid double-Enter on a node row emits lr-node-expand.
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    rows()[0]!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(expandedIds).to.deep.equal(['item-0']);

    // Double-click on a node row emits lr-node-expand.
    rows()[1]!.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
    expect(expandedIds).to.deep.equal(['item-0', 'item-1']);

    // Clicking 'next' advances to page 2 showing the remaining 5 nodes + 1 edge.
    const nextBtn = el.shadowRoot!.querySelector<HTMLButtonElement>('[data-spatial-action="next"]')!;
    expect(nextBtn.disabled).to.equal(false);
    nextBtn.click();
    await el.updateComplete;
    expect(rows().length).to.equal(6);
    expect(rows()[0]!.getAttribute('data-node-id')).to.equal('item-200');
  });
});

it('buckets companion labels for a dense graph, preferring selected, focused and hovered nodes, and labels edges', async () => {
  const subject = setupMockWebgl({
    onPositionOf: (row) => row === 3 ? null : row === 4 ? { x: 0, y: 0, z: 100_000 } : row === 5 ? { x: 100_000, y: 0, z: 0 }
      : { x: (row % 10) * 8 - 40, y: Math.floor(row / 10) * 8 - 40, z: 0 },
  });
  const graph = subject.graph;
  graph.style.cssText = 'display:block;inline-size:360px;block-size:260px;--lr-color-surface:white';
  graph.nodeLabels = 'always';
  graph.withEdgeLabels = true;
  graph.edgeLabelMinZoom = 0.001;
  graph.nodes = Array.from({ length: 100 }, (_, i) => ({ id: `n${i}`, ...(i % 2 ? { label: `Node ${i}` } : {}),
    radius: 4 + (i % 7), position: { x: (i % 10) * 8 - 40, y: Math.floor(i / 10) * 8 - 40, z: 0 } }));
  graph.edges = [
    { id: 'curve', source: 'n0', target: 'n11', curvature: 0.4, label: 'Curved' },
    { id: 'line', source: 'n0', target: 'n12', label: 'Straight' },
    { id: 'self', source: 'n1', target: 'n1', label: 'Self' },
    { id: 'dangling', source: 'n2', target: 'ghost', label: 'Dangling' },
    { id: 'orphan', source: 'n3', target: 'n4', label: 'Orphan' },
  ];
  graph.selectedNodeIds = ['n50', 'n99'];
  graph.focusNodeId = 'n51';
  graph.dimmedNodeIds = ['n0', 'n1'];
  graph.dimmedEdgeIds = ['line'];
  const drawn: string[] = [];
  const prototype = CanvasRenderingContext2D.prototype;
  const fill = prototype.fillText;
  prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number) {
    drawn.push(text);
    fill.call(this, text, x, y);
  };
  try {
    await mountMockWebgl(subject);
    await waitUntil(() => drawn.includes('Straight'), 'labels are drawn');
  } finally { prototype.fillText = fill; }
  expect(['Node 99', 'Curved', 'Self', 'Dangling'].filter((text) => !drawn.includes(text))).to.deep.equal([]);
  expect(drawn.includes('n4')).to.equal(false);
});

it('caps the labels of a large dense graph per frame and dims the ones outside the emphasis', async () => {
  const at = (row: number) => ({ x: (row % 30) * 26 - 377, y: Math.floor(row / 30) * 26 - 247, z: 0 });
  const subject = setupMockWebgl({ onPositionOf: at });
  const graph = subject.graph;
  graph.style.cssText = 'display:block;inline-size:2400px;block-size:1600px';
  graph.width = 2400;
  graph.height = 1600;
  graph.nodeLabels = 'always';
  graph.camera = { ...baseCamera(), distance: 640 };
  graph.edges = [];
  graph.nodes = Array.from({ length: 600 }, (_, i) => ({ id: `n${i}`, position: at(i) }));
  graph.selectedNodeIds = ['n599'];
  graph.dimmedNodeIds = graph.nodes.slice(0, 300).map((node) => node.id);
  const drawn = new Map<string, number>();
  const prototype = CanvasRenderingContext2D.prototype;
  const fill = prototype.fillText;
  const clear = prototype.clearRect;
  prototype.clearRect = function (this: CanvasRenderingContext2D, ...area: [number, number, number, number]) {
    drawn.clear();
    clear.apply(this, area);
  };
  prototype.fillText = function (this: CanvasRenderingContext2D, text: string, x: number, y: number) {
    drawn.set(text, this.globalAlpha);
    fill.call(this, text, x, y);
  };
  try {
    await mountMockWebgl(subject);
    await waitUntil(() => drawn.has('n599'), 'labels are drawn');
  } finally { prototype.fillText = fill; prototype.clearRect = clear; }
  expect(drawn.size).to.equal(256);
  expect(drawn.get('n599')).to.equal(1);
  expect([...drawn].some(([id, alpha]) => Number(id.slice(1)) < 300 && alpha < 1)).to.equal(true);
});
